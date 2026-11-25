import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { randomInt } from 'crypto';
import { BizCore, T } from './core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

const TYPE_HU: Record<string, string> = { PERSONAL: 'Személyi kölcsön', AUTO: 'Autóhitel', MORTGAGE: 'Lakáshitel', BUSINESS: 'Vállalkozási hitel' };
const MONTH_MS = 30 * 86400000;

/**
 * NEMESIS Bank 2.0. A hitel a bank saját tartalékából folyósítódik (BANK_RESERVE → adós). Pénzteremtés csak akkor,
 * ha a tulajdonos explicit keretet ad (bank_credit_creation_limit), és ilyenkor külön, auditált CREDIT_CREATION tétel keletkezik.
 * Törlesztés: tőkerész → tartalék, kamat → a bank bevételi számlája. Késedelem: türelmi idő után késedelmi díj; ismételt elmaradásnál nemteljesítés, fedezet lefoglalása.
 */
@Injectable()
export class BankService {
  constructor(private k: BizCore) {}
  private get db() { return this.k.db; }

  async bank(code = 'NNB', t?: T) {
    const b = await (t || this.db).selectFrom('banks').selectAll().where('code', '=', code).executeTakeFirst();
    if (!b) throw notFound('BANK_NOT_FOUND', 'Nincs ilyen bank.');
    return b;
  }
  async products() {
    return { items: (await this.db.selectFrom('loan_products').selectAll().where('active', '=', true).orderBy('type').execute()).map((p) => ({ ...p, typeHu: TYPE_HU[p.type] })) };
  }
  /** Annuitásos havi törlesztőrészlet egész NFt-ben (felfelé kerekítve). */
  static installment(principal: bigint, rateBps: number, months: number) {
    if (rateBps === 0) return (principal + BigInt(months) - 1n) / BigInt(months);
    const r = rateBps / 10000 / 12, n = months;
    const a = (Number(principal) * r) / (1 - Math.pow(1 + r, -n));
    return BigInt(Math.ceil(a));
  }

  /** Hitelbírálat: pontszám 0–1000 (jövedelem, meglévő adósság, késedelmek, ügyfélkor, fedezet). */
  async score(t: T, who: { charId?: string; businessId?: string }, amount: bigint, installment: bigint) {
    const reasons: string[] = []; let s = 500;
    if (who.charId) {
      const inc = await sql<{ n: string }>`SELECT COALESCE(SUM(net),0)::text AS n FROM payslips WHERE character_id=${who.charId} AND created_at > now() - interval '30 days'`.execute(t);
      const monthly = BigInt(inc.rows[0].n);
      if (monthly > 0n) { s += 100; if (installment * 3n <= monthly) s += 120; else if (installment * 2n <= monthly) s += 60; else { s -= 80; reasons.push('A törlesztőrészlet magas a havi jövedelemhez képest.'); } }
      else { s -= 60; reasons.push('Nincs igazolt munkajövedelem az elmúlt 30 napban.'); }
      const age = await t.selectFrom('characters').select('created_at').where('id', '=', who.charId).executeTakeFirstOrThrow();
      if (Date.now() - new Date(age.created_at).getTime() > 14 * 86400000) s += 40;
      const bal = await sql<{ b: string }>`SELECT COALESCE(SUM(balance),0)::text AS b FROM ledger_accounts WHERE owner_type='CHARACTER' AND owner_id=${who.charId}`.execute(t);
      if (BigInt(bal.rows[0].b) * 5n >= amount) s += 80;
    } else {
      const b = await this.k.business(who.businessId!, t);
      const fin = await sql<{ inc: string }>`SELECT COALESCE(SUM(p.amount),0)::text AS inc FROM postings p JOIN journal_entries e ON e.id=p.entry_id WHERE p.account_id=${b.account_id} AND p.amount>0 AND e.type IN ('RETAIL','SHIPPING_PAYOUT','PROCUREMENT','WHOLESALE') AND e.created_at > now() - interval '30 days'`.execute(t);
      const rev = BigInt(fin.rows[0].inc);
      if (rev > 0n) { s += 120; if (installment * 4n <= rev) s += 100; } else { s -= 40; reasons.push('Nincs igazolt árbevétel az elmúlt 30 napban.'); }
      if (BigInt(b.capital) * 2n >= amount) s += 60;
    }
    const where = who.charId ? sql`borrower_character_id=${who.charId}` : sql`borrower_business_id=${who.businessId}`;
    const debt = await sql<{ o: string; d: string }>`SELECT COALESCE(SUM(outstanding),0)::text AS o, COUNT(*) FILTER (WHERE status IN ('DEFAULTED','WRITTEN_OFF'))::text AS d FROM loans WHERE ${where}`.execute(t);
    if (+debt.rows[0].d > 0) { s -= 300; reasons.push('Korábbi nemteljesített hitel.'); }
    if (BigInt(debt.rows[0].o) > 0n) { s -= 50; reasons.push('Meglévő hiteltartozás.'); }
    const late = await sql<{ n: string }>`SELECT COUNT(*)::text AS n FROM loan_installments i JOIN loans l ON l.id=i.loan_id WHERE ${where} AND i.status='LATE'`.execute(t);
    if (+late.rows[0].n > 0) { s -= 40 * Math.min(5, +late.rows[0].n); reasons.push('Késedelmes törlesztések.'); }
    return { score: Math.max(0, Math.min(1000, s)), reasons };
  }

  /** Hitelkérelem – azonnali bírálat; jóváhagyáskor folyósítás és törlesztési ütemterv. */
  async apply(u: AuthUser, d: { characterId: string; productCode: string; amount: string; termMonths: number; businessId?: string; collateralId?: string; idempotencyKey: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.dbs.tx(async (t) => {
      const key = `loan:${c.id}:${d.idempotencyKey}`;
      await this.k.keyLock(t, key);
      const prev = await t.selectFrom('loans').select(['public_id', 'status']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, approved: true, loan: prev.public_id };
      const p = await t.selectFrom('loan_products').selectAll().where('code', '=', d.productCode).where('active', '=', true).executeTakeFirst();
      if (!p) throw notFound('PRODUCT_NOT_FOUND', 'Nincs ilyen hiteltermék.');
      const amount = BigInt(d.amount);
      if (amount < BigInt(p.min_amount) || amount > BigInt(p.max_amount)) throw bad('AMOUNT_RANGE', `Az összeg ${p.min_amount}–${p.max_amount} NFt lehet.`);
      if (!Number.isInteger(d.termMonths) || d.termMonths < 1 || d.termMonths > p.max_term_months) throw bad('TERM_RANGE', `A futamidő 1–${p.max_term_months} hónap.`);
      let businessId: string | null = null;
      if (p.type === 'BUSINESS') { if (!d.businessId) throw bad('BUSINESS_REQUIRED', 'Vállalkozási hitelhez add meg a céget.'); const { b } = await this.k.managed(u, d.characterId, d.businessId, t); businessId = b.id; }
      else if (d.businessId) throw bad('PERSONAL_ONLY', 'Ez a hiteltermék magánszemélyeknek szól.');
      // fedezet
      let colType: string | null = null, colId: string | null = null;
      if (p.collateral !== 'NONE') {
        if (!d.collateralId) throw bad('COLLATERAL_REQUIRED', p.collateral === 'VEHICLE' ? 'Autóhitelhez fedezetként add meg a járművet.' : 'Lakáshitelhez fedezetként add meg az ingatlant.');
        let value = 0n;
        if (p.collateral === 'VEHICLE') {
          const v = await t.selectFrom('vehicles as v').innerJoin('vehicle_models as m', 'm.code', 'v.model_code').select(['v.id', 'v.owner_character_id', 'v.status', 'm.price', 'v.condition_pct', 'v.mileage_km']).where('v.id', '=', d.collateralId).forUpdate().executeTakeFirst();
          if (!v || v.owner_character_id !== c.id || v.status !== 'ACTIVE') throw forbidden('NOT_OWNER', 'A fedezet nem a te járműved.');
          value = this.k.assets.vehicleValue(BigInt(v.price), v.condition_pct, BigInt(v.mileage_km)); colId = v.id;
        } else {
          const pr = await t.selectFrom('properties').select(['id', 'owner_character_id', 'list_price']).where((eb) => eb.or([eb(sql`id::text`, '=', d.collateralId!), eb('public_id', '=', d.collateralId!.toUpperCase())])).forUpdate().executeTakeFirst();
          if (!pr || pr.owner_character_id !== c.id) throw forbidden('NOT_OWNER', 'A fedezet nem a te ingatlanod.');
          value = BigInt(pr.list_price); colId = pr.id;
        }
        colType = p.collateral;
        if (await t.selectFrom('loans').select('id').where('collateral_type', '=', colType).where('collateral_id', '=', colId).where('status', '=', 'ACTIVE').executeTakeFirst()) throw conflict('COLLATERAL_USED', 'Ez a vagyontárgy már egy másik hitel fedezete.');
        if (amount * 10000n > value * BigInt(p.max_ltv_bps)) throw bad('LTV', `A hitel legfeljebb a fedezet értékének ${p.max_ltv_bps / 100}%-a lehet (${(value * BigInt(p.max_ltv_bps)) / 10000n} NFt).`);
      }
      const inst = BankService.installment(amount, p.rate_bps, d.termMonths);
      const sc = await this.score(t, businessId ? { businessId } : { charId: c.id }, amount, inst);
      const approved = sc.score >= p.min_score;
      if (!approved) {
        await t.insertInto('loan_applications').values({ product_code: p.code, character_id: c.id, business_id: businessId, amount: amount.toString(), term_months: d.termMonths, score: sc.score, decision: 'REJECTED', reasons: JSON.stringify(sc.reasons) }).execute();
        return { ok: true, approved: false, score: sc.score, minScore: p.min_score, reasons: sc.reasons };
      }
      // likviditás: minimális tartalék és kintlévőségi arány
      const bank = await t.selectFrom('banks').selectAll().where('id', '=', p.bank_id).forUpdate().executeTakeFirstOrThrow();
      const reserve = await this.k.balance(bank.reserve_account_id, t);
      const out = BigInt((await sql<{ o: string }>`SELECT COALESCE(SUM(outstanding),0)::text AS o FROM loans WHERE bank_id=${bank.id} AND status='ACTIVE'`.execute(t)).rows[0].o);
      let created = 0n;
      if (reserve - amount < BigInt(bank.min_reserve)) {
        const limit = await this.k.settings.big('bank_credit_creation_limit');
        const createdSoFar = BigInt((await sql<{ s: string }>`SELECT COALESCE(SUM(p.amount),0)::text AS s FROM postings p JOIN journal_entries e ON e.id=p.entry_id WHERE e.type='CREDIT_CREATION' AND p.account_id=${bank.reserve_account_id}`.execute(t)).rows[0].s);
        const need = BigInt(bank.min_reserve) + amount - reserve;
        if (createdSoFar + need > limit) throw conflict('BANK_LIQUIDITY', 'A bank jelenleg nem tud ekkora hitelt folyósítani (likviditási szabály). Próbáld kisebb összeggel később.');
        const iss = await t.selectFrom('ledger_accounts').select('id').where('kind', '=', 'ISSUANCE').where('owner_id', 'is', null).executeTakeFirstOrThrow();
        await this.k.post({ idempotencyKey: `credit-creation:${key}`, type: 'CREDIT_CREATION', reason: `Hitelből történő pénzteremtés (keret: ${limit} NFt)`, actorUserId: u.id, lines: [{ accountId: iss.id, amount: -need }, { accountId: bank.reserve_account_id, amount: need }] }, t);
        await this.k.audit.log('bank.credit_creation', { actor: u.id, targetType: 'bank', targetId: bank.code, data: { amount: need, limit } }, t);
        created = need;
      }
      if ((out + amount) * 10000n > (reserve + created + out) * BigInt(bank.max_exposure_bps)) throw conflict('BANK_EXPOSURE', 'A bank kintlévőségi korlátja miatt a hitel most nem folyósítható.');
      const publicId = await this.k.seqId(t, 'loan_seq', 'HIT');
      const to = businessId ? (await this.k.business(businessId, t)).account_id : (await this.k.charAccount(t, c.id, 'CHECKING')).id;
      const e = await this.k.post({ idempotencyKey: key, type: 'LOAN_DISBURSE', reason: `Hitelfolyósítás – ${TYPE_HU[p.type]} ${publicId}`, actorUserId: u.id, actorCharacterId: c.id, metadata: { loan: publicId },
        lines: [{ accountId: bank.reserve_account_id, amount: -amount }, { accountId: to, amount }] }, t);
      const loan = await t.insertInto('loans').values({ public_id: publicId, product_code: p.code, bank_id: bank.id, borrower_character_id: businessId ? null : c.id, borrower_business_id: businessId, principal: amount.toString(),
        rate_bps: p.rate_bps, term_months: d.termMonths, installment: inst.toString(), outstanding: amount.toString(), collateral_type: colType, collateral_id: colId, score: sc.score, disburse_entry_id: e.id, idempotency_key: key })
        .returning('id').executeTakeFirstOrThrow();
      // ütemterv: annuitás, utolsó részletben a maradék
      let rest = amount; const r = p.rate_bps / 10000 / 12;
      for (let i = 1; i <= d.termMonths; i++) {
        const interest = BigInt(Math.round(Number(rest) * r));
        let principal = inst - interest; if (i === d.termMonths || principal > rest) principal = rest;
        rest -= principal;
        const due = new Date(Date.now() + i * MONTH_MS);
        await t.insertInto('loan_installments').values({ loan_id: loan.id, seq: i, due_at: due, principal: principal.toString(), interest: interest.toString() }).execute();
        await t.insertInto('scheduled_events').values({ kind: 'LOAN_INSTALLMENT', run_at: due, payload: JSON.stringify({ loanId: loan.id, seq: i }), idem_key: `loan-inst:${loan.id}:${i}` }).execute();
      }
      await t.insertInto('loan_applications').values({ product_code: p.code, character_id: c.id, business_id: businessId, amount: amount.toString(), term_months: d.termMonths, score: sc.score, decision: 'APPROVED', reasons: JSON.stringify(sc.reasons), loan_id: loan.id }).execute();
      await this.k.audit.log('bank.loan', { actor: u.id, targetType: 'loan', targetId: publicId, data: { amount, product: p.code, score: sc.score, created } }, t);
      return { ok: true, approved: true, replayed: false, loan: publicId, installment: inst.toString(), score: sc.score, creditCreated: created.toString() };
    });
  }

  /** Egy törlesztőrészlet beszedése (adós fizet vagy ütemezett esemény). Idempotens: részletenként egyetlen főkönyvi tétel. */
  async collect(loanId: string, seq: number, actorUserId: string | null, manual = false) {
    return this.k.dbs.tx(async (t) => {
      const loan = await t.selectFrom('loans').selectAll().where('id', '=', loanId).forUpdate().executeTakeFirst();
      if (!loan || !['ACTIVE', 'DEFAULTED'].includes(loan.status)) return { skipped: 'loan-closed' };
      const i = await t.selectFrom('loan_installments').selectAll().where('loan_id', '=', loanId).where('seq', '=', seq).forUpdate().executeTakeFirst();
      if (!i || i.status === 'PAID' || i.status === 'WRITTEN_OFF') return { skipped: i?.status || 'missing' };
      const bank = await t.selectFrom('banks').selectAll().where('id', '=', loan.bank_id).executeTakeFirstOrThrow();
      const product = await t.selectFrom('loan_products').selectAll().where('code', '=', loan.product_code).executeTakeFirstOrThrow();
      const from = loan.borrower_business_id ? (await this.k.business(loan.borrower_business_id, t)).account_id : (await this.k.charAccount(t, loan.borrower_character_id, 'CHECKING')).id;
      const grace = await this.k.settings.int('loan_grace_days');
      const overdue = Date.now() > new Date(i.due_at).getTime() + grace * 86400000;
      let late = BigInt(i.late_fee);
      if (overdue && late === 0n) late = (BigInt(i.principal) + BigInt(i.interest)) * BigInt(product.late_fee_bps) / 10000n;
      const due = BigInt(i.principal) + BigInt(i.interest) + late;
      const bal = await this.k.balance(from, t);
      if (bal < due) {
        if (manual) throw bad('INSUFFICIENT_FUNDS', `Nincs fedezet a ${due} NFt-s részletre.`);
        if (i.status === 'DUE') {
          await t.updateTable('loan_installments').set({ status: 'LATE', late_fee: late.toString() }).where('id', '=', i.id).execute();
          const missed = loan.missed_count + 1;
          await t.updateTable('loans').set({ missed_count: missed }).where('id', '=', loan.id).execute();
          // újrapróbálás a türelmi idő után
          await t.insertInto('scheduled_events').values({ kind: 'LOAN_INSTALLMENT', run_at: new Date(Date.now() + Math.max(1, grace) * 86400000), payload: JSON.stringify({ loanId, seq }), idem_key: `loan-inst:${loanId}:${seq}:retry:${missed}` })
            .onConflict((oc) => oc.column('idem_key').doNothing()).execute();
          if (missed >= (await this.k.settings.int('loan_default_after_missed'))) await this.defaultLoan(t, loan, actorUserId);
        }
        return { paid: false, late: true };
      }
      const e = await this.k.post({ idempotencyKey: `loan-pay:${loan.id}:${seq}`, type: 'LOAN_REPAY', reason: `Hiteltörlesztés – ${loan.public_id} ${seq}. részlet${late > 0n ? ' (késedelmi díjjal)' : ''}`, actorUserId,
        lines: [{ accountId: from, amount: -due }, { accountId: bank.reserve_account_id, amount: BigInt(i.principal) }, { accountId: bank.income_account_id, amount: BigInt(i.interest) + late }].filter((l) => l.amount !== 0n) }, t);
      await t.updateTable('loan_installments').set({ status: 'PAID', paid_at: new Date(), late_fee: late.toString(), entry_id: e.id }).where('id', '=', i.id).execute();
      const outstanding = BigInt(loan.outstanding) - BigInt(i.principal);
      await t.updateTable('loans').set({ outstanding: outstanding.toString(), status: outstanding <= 0n ? 'PAID' : loan.status, closed_at: outstanding <= 0n ? new Date() : null }).where('id', '=', loan.id).execute();
      return { paid: true, amount: due.toString(), outstanding: outstanding.toString() };
    });
  }
  /** Előtörlesztés / esedékes részlet kézi befizetése: a legrégebbi nyitott részlet. */
  async payNext(u: AuthUser, loanPublicId: string, d: { characterId: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const loan = await this.db.selectFrom('loans').selectAll().where('public_id', '=', loanPublicId.toUpperCase()).executeTakeFirst();
    if (!loan) throw notFound('LOAN_NOT_FOUND', 'Nincs ilyen hitel.');
    if (loan.borrower_character_id !== c.id) { if (!loan.borrower_business_id) throw forbidden('NOT_YOURS', 'Ez nem a te hiteled.'); await this.k.managed(u, d.characterId, loan.borrower_business_id); }
    const i = await this.db.selectFrom('loan_installments').select('seq').where('loan_id', '=', loan.id).where('status', 'in', ['DUE', 'LATE']).orderBy('seq').executeTakeFirst();
    if (!i) throw conflict('NOTHING_DUE', 'Nincs nyitott részlet.');
    return this.collect(loan.id, i.seq, u.id, true);
  }
  /** Nemteljesítés: a fedezet lefoglalása (jármű → lefoglalt; ingatlan → állami tulajdon, eladásra), a fennmaradó tőke leírása a bank tartaléka terhére nem kell (már folyósítva) – csak állapot. */
  private async defaultLoan(t: T, loan: any, actor: string | null) {
    await t.updateTable('loans').set({ status: 'DEFAULTED' }).where('id', '=', loan.id).execute();
    if (loan.collateral_type === 'VEHICLE') await t.updateTable('vehicles').set({ status: 'IMPOUNDED' }).where('id', '=', loan.collateral_id).execute();
    if (loan.collateral_type === 'PROPERTY') {
      const p = await t.selectFrom('properties').select(['id', 'owner_character_id']).where('id', '=', loan.collateral_id).executeTakeFirst();
      if (p?.owner_character_id) {
        await t.updateTable('properties').set({ owner_character_id: null, for_sale: true }).where('id', '=', p.id).execute();
        await this.k.assets.ownership(t, { assetType: 'PROPERTY', assetId: p.id, from: p.owner_character_id, to: null, kind: 'ADMIN', actor, note: `Végrehajtás – ${loan.public_id}` });
      }
    }
    await this.k.audit.log('bank.default', { actor, targetType: 'loan', targetId: loan.public_id, data: { collateral: loan.collateral_type } }, t);
  }

  async mine(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const loans = await this.db.selectFrom('loans as l').innerJoin('loan_products as p', 'p.code', 'l.product_code').leftJoin('businesses as b', 'b.id', 'l.borrower_business_id')
      .select(['l.id', 'l.public_id', 'l.principal', 'l.outstanding', 'l.installment', 'l.rate_bps', 'l.term_months', 'l.status', 'l.created_at', 'l.missed_count', 'l.collateral_type', 'p.name as product', 'p.type', 'b.name as business'])
      .where((eb) => eb.or([eb('l.borrower_character_id', '=', c.id), eb('l.borrower_business_id', 'in', this.db.selectFrom('business_members').select('business_id').where('character_id', '=', c.id).where('is_manager', '=', true))]))
      .orderBy('l.created_at', 'desc').execute();
    const ids = loans.map((l) => l.id);
    const inst = ids.length ? await this.db.selectFrom('loan_installments').selectAll().where('loan_id', 'in', ids).orderBy('seq').execute() : [];
    const card = await this.db.selectFrom('bank_cards').selectAll().where('character_id', '=', c.id).where('status', '!=', 'CANCELLED').executeTakeFirst();
    const apps = await this.db.selectFrom('loan_applications').select(['product_code', 'amount', 'score', 'decision', 'reasons', 'created_at']).where('character_id', '=', c.id).orderBy('created_at', 'desc').limit(10).execute();
    return { loans: loans.map((l) => ({ ...l, typeHu: TYPE_HU[l.type], schedule: inst.filter((i) => i.loan_id === l.id) })), card, applications: apps };
  }
  async preview(d: { productCode: string; amount: string; termMonths: number }) {
    const p = await this.db.selectFrom('loan_products').selectAll().where('code', '=', d.productCode).executeTakeFirst();
    if (!p) throw notFound('PRODUCT_NOT_FOUND', 'Nincs ilyen hiteltermék.');
    const inst = BankService.installment(BigInt(d.amount), p.rate_bps, d.termMonths);
    return { installment: inst.toString(), total: (inst * BigInt(d.termMonths)).toString(), rateBps: p.rate_bps };
  }

  // ---------- bankkártya ----------
  async issueCard(u: AuthUser, d: { characterId: string }) {
    const c = await this.k.myChar(u, d.characterId); const b = await this.bank();
    const last4 = String(randomInt(0, 10000)).padStart(4, '0');
    try {
      const r = await this.db.insertInto('bank_cards').values({ character_id: c.id, bank_id: b.id, last4, masked: `4917 •••• •••• ${last4}` }).returning(['id', 'masked']).executeTakeFirstOrThrow();
      return { ok: true, card: r };
    } catch (e: any) { if (e?.code === '23505') throw conflict('CARD_EXISTS', 'Már van bankkártyád.'); throw e; }
  }
  async updateCard(u: AuthUser, d: { characterId: string; status?: 'ACTIVE' | 'BLOCKED' | 'CANCELLED'; dailyLimit?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const card = await this.db.selectFrom('bank_cards').selectAll().where('character_id', '=', c.id).where('status', '!=', 'CANCELLED').executeTakeFirst();
    if (!card) throw notFound('NO_CARD', 'Nincs bankkártyád.');
    const set: any = {};
    if (d.status) set.status = d.status;
    if (d.dailyLimit) { const l = BigInt(d.dailyLimit); if (l < 1000n || l > 50_000_000n) throw bad('BAD_LIMIT', 'A napi limit 1 000 és 50 000 000 NFt között lehet.'); set.daily_limit = l.toString(); }
    await this.db.updateTable('bank_cards').set(set).where('id', '=', card.id).execute();
    return { ok: true };
  }

  // ---------- tulajdonosi: tőkeemelés, mérleg ----------
  async capitalize(u: AuthUser, d: { amount: string; reason: string; idempotencyKey: string; bankCode?: string }) {
    const b = await this.bank(d.bankCode || 'NNB'); const tre = await this.k.sys('TREASURY');
    const amt = BigInt(d.amount);
    const r = await this.k.post({ idempotencyKey: `bank-cap:${d.idempotencyKey}`, type: 'BANK_CAPITAL', reason: `Banki tőkeemelés az Államkincstárból – ${d.reason}`.slice(0, 200), actorUserId: u.id,
      lines: [{ accountId: tre.id, amount: -amt }, { accountId: b.reserve_account_id, amount: amt }] });
    await this.k.audit.log('bank.capital', { actor: u.id, targetType: 'bank', targetId: b.code, data: { amount: amt, reason: d.reason } });
    return { ok: true, replayed: r.replayed };
  }
  async balanceSheet() {
    const banks = await this.db.selectFrom('banks as b').innerJoin('ledger_accounts as r', 'r.id', 'b.reserve_account_id').innerJoin('ledger_accounts as i', 'i.id', 'b.income_account_id')
      .select(['b.id', 'b.code', 'b.name', 'b.min_reserve', 'b.max_exposure_bps', 'b.status', 'b.reserve_account_id', 'r.balance as reserve', 'i.balance as income']).execute();
    const out = [];
    for (const b of banks) {
      const s = (await sql<any>`SELECT COALESCE(SUM(outstanding) FILTER (WHERE status='ACTIVE'),0)::text AS active, COALESCE(SUM(outstanding) FILTER (WHERE status='DEFAULTED'),0)::text AS defaulted,
        COUNT(*) FILTER (WHERE status='ACTIVE')::int AS n FROM loans WHERE bank_id=${b.id}`.execute(this.db)).rows[0];
      const created = (await sql<{ s: string }>`SELECT COALESCE(SUM(p.amount),0)::text AS s FROM postings p JOIN journal_entries e ON e.id=p.entry_id WHERE e.type='CREDIT_CREATION' AND p.account_id=${b.reserve_account_id} AND p.amount>0`.execute(this.db)).rows[0].s;
      out.push({ ...b, loansActive: s.active, loansDefaulted: s.defaulted, loanCount: s.n, totalAssets: (BigInt(b.reserve) + BigInt(s.active)).toString(), creditCreated: created });
    }
    return { banks: out };
  }
  async updateBank(u: AuthUser, code: string, d: { minReserve?: string; maxExposureBps?: number; reason: string }) {
    const b = await this.bank(code); const set: any = {};
    if (d.minReserve !== undefined) set.min_reserve = BigInt(d.minReserve).toString();
    if (d.maxExposureBps !== undefined) set.max_exposure_bps = d.maxExposureBps;
    await this.db.updateTable('banks').set(set).where('id', '=', b.id).execute();
    await this.k.audit.log('bank.rules', { actor: u.id, targetType: 'bank', targetId: code, data: { ...d } });
    return { ok: true };
  }
}
