import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BizCore } from './core';
import { AuthUser } from '../common/auth.decorators';
import { bad, notFound } from '../common/errors';

/** Kiadási / bevételi kategóriák a főkönyvi tételtípusokból (Államkincstár + NAV számlák forgalma). */
export const BUDGET_MAP: Record<string, { cat: string; dir: 'IN' | 'OUT' }> = {
  TAX: { cat: 'Ingatlan-, gépjármű- és vállalkozási adó', dir: 'IN' }, PAYROLL: { cat: 'SZJA és járulékok', dir: 'IN' }, STATE_SALARY: { cat: 'Állami bérek', dir: 'OUT' },
  RETAIL: { cat: 'Áfa (kiskereskedelem)', dir: 'IN' }, IMPORT: { cat: 'Nyersanyag-értékesítés (import) és áfa', dir: 'IN' }, SHIPPING_PAYOUT: { cat: 'Áfa (nagykereskedelem)', dir: 'IN' },
  PRODUCTION: { cat: 'Energia- és üzemi díjak', dir: 'IN' }, FEE: { cat: 'Díjak, engedélyek, illetékek', dir: 'IN' }, CAPITAL: { cat: 'Díjak, engedélyek, illetékek', dir: 'IN' },
  PURCHASE: { cat: 'Állami értékesítés (járművek, ingatlanok, bolt)', dir: 'IN' }, UTILITY: { cat: 'Közüzemi díjak', dir: 'IN' }, INSURANCE: { cat: 'Biztosítási díjak', dir: 'IN' },
  RENT: { cat: 'Telephely-bérleti díjak', dir: 'IN' }, SALE: { cat: 'Piactéri díjak', dir: 'IN' }, TRANSFER: { cat: 'Átutalási illeték', dir: 'IN' }, FINE: { cat: 'Bírságok', dir: 'IN' }, CHARGE: { cat: 'Bírságok', dir: 'IN' },
  STARTER_GRANT: { cat: 'Induló támogatások', dir: 'OUT' }, GRANT: { cat: 'Támogatások', dir: 'OUT' }, SUBSIDY: { cat: 'Támogatások', dir: 'OUT' }, PROCUREMENT: { cat: 'Állami beszerzések', dir: 'OUT' },
  INTEREST: { cat: 'Megtakarítási kamatok', dir: 'OUT' }, BANK_CAPITAL: { cat: 'Banki tőkeemelés', dir: 'OUT' }, MINT: { cat: 'Pénzkibocsátás (Központi Bank)', dir: 'IN' },
};

/** Állami gazdaság: vállalkozási adó, telephely-bérleti díjak, költségvetés, beszerzések, támogatások, bírságok – mind a főkönyvön. */
@Injectable()
export class GovService {
  constructor(private k: BizCore) {}
  private get db() { return this.k.db; }

  /** Vállalkozási (nyereség)adó egy időszakra: a működési eredmény (bevétel – működési kiadás) pozitív része × kulcs. Idempotens cégenként és időszakonként. */
  async businessTax(period: string, actorUserId: string | null) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw bad('BAD_PERIOD', 'Időszak: ÉÉÉÉ-HH.');
    const rate = await this.k.bps('business_tax_bps');
    const from = new Date(`${period}-01T00:00:00Z`), to = new Date(from); to.setUTCMonth(to.getUTCMonth() + 1);
    const tax = await this.k.sys('TAX_REVENUE');
    const bs = await this.db.selectFrom('businesses').select(['id', 'public_id', 'name', 'account_id']).where('status', '=', 'ACTIVE').execute();
    let charged = 0, total = 0n; const arrears: any[] = [], skipped: any[] = [];
    for (const b of bs) {
      const r = (await sql<any>`SELECT
        COALESCE(SUM(p.amount) FILTER (WHERE p.amount>0 AND e.type IN ('RETAIL','SHIPPING_PAYOUT','PROCUREMENT','WHOLESALE','SUBSIDY')),0)::text AS inc,
        COALESCE(SUM(-p.amount) FILTER (WHERE p.amount<0 AND e.type IN ('PAYROLL','IMPORT','PRODUCTION','SHIPPING_ESCROW','SHIPPING_PAYOUT','RENT','FEE','LATE_FEE','LOAN_REPAY','UTILITY')),0)::text AS exp
        FROM postings p JOIN journal_entries e ON e.id=p.entry_id WHERE p.account_id=${b.account_id} AND e.created_at >= ${from} AND e.created_at < ${to}`.execute(this.db)).rows[0];
      const profit = BigInt(r.inc) - BigInt(r.exp);
      const amount = profit > 0n ? (profit * rate) / 10000n : 0n;
      if (amount <= 0n) { skipped.push({ business: b.public_id, profit: profit.toString() }); continue; }
      if ((await sql`SELECT 1 FROM tax_debts WHERE ref_key = ${`biztax:${period}:${b.id}`}`.execute(this.db)).rows.length) continue;
      try {
        const e = await this.k.post({ idempotencyKey: `biztax:${period}:${b.id}`, type: 'TAX', reason: `Vállalkozási adó ${period} – ${b.name}`.slice(0, 200), actorUserId, metadata: { period, profit: profit.toString() },
          lines: [{ accountId: b.account_id, amount: -amount }, { accountId: tax.id, amount }] });
        if (!e.replayed) { charged++; total += amount; }
      } catch (e: any) {
        arrears.push({ business: b.public_id, amount: amount.toString(), error: e?.response?.code || e.message });
        await sql`INSERT INTO tax_debts(public_id, business_id, kind, period, amount, ref_key) VALUES (gov_next_id('ADO'), ${b.id}, 'VALLALKOZASI_ADO', ${period}, ${amount.toString()}::bigint, ${`biztax:${period}:${b.id}`})
          ON CONFLICT (ref_key) DO NOTHING`.execute(this.db).catch(() => null);
      }
    }
    return { ok: true, period, charged, total: total.toString(), arrears, noProfit: skipped.length };
  }

  /** Telephely-bérleti díjak beszedése (állami helyszínek) – havonta, idempotensen. */
  async siteRents(period: string) {
    const tre = await this.k.sys('TREASURY');
    const rows = await this.db.selectFrom('business_sites as s').innerJoin('businesses as b', 'b.id', 's.business_id').select(['s.id', 's.name', 's.monthly_rent', 'b.account_id', 'b.name as bname'])
      .where('s.active', '=', true).where('s.monthly_rent', '>', '0').where('b.status', '=', 'ACTIVE').execute();
    let ok = 0; const fail: any[] = [];
    for (const r of rows) {
      try { await this.k.post({ idempotencyKey: `siterent:${period}:${r.id}`, type: 'RENT', reason: `Telephely bérleti díja ${period} – ${r.bname}, ${r.name}`.slice(0, 200), lines: [{ accountId: r.account_id, amount: -BigInt(r.monthly_rent) }, { accountId: tre.id, amount: BigInt(r.monthly_rent) }] }); ok++; }
      catch (e: any) { fail.push({ site: r.id, error: e?.response?.code || e.message }); }
    }
    return { charged: ok, arrears: fail };
  }

  /** Állami beszerzés vagy támogatás egy vállalkozásnak (Államkincstár → cég), indoklással. */
  async payBusiness(u: AuthUser, d: { kind: 'PROCUREMENT' | 'SUBSIDY'; businessId: string; amount: string; description: string; reason: string; idempotencyKey: string }) {
    const b = await this.k.business(d.businessId);
    if (b.status !== 'ACTIVE') throw bad('BUSINESS_INACTIVE', 'A vállalkozás nem aktív.');
    return this.k.dbs.tx(async (t) => {
      const tre = await this.k.sys('TREASURY', t); const amt = BigInt(d.amount);
      const publicId = await this.k.seqId(t, 'procurement_seq', 'ALB');
      const e = await this.k.post({ idempotencyKey: `gov-pay:${d.idempotencyKey}`, type: d.kind, reason: `${d.kind === 'SUBSIDY' ? 'Állami támogatás' : 'Állami beszerzés'} ${publicId} – ${d.description}`.slice(0, 200), actorUserId: u.id,
        lines: [{ accountId: tre.id, amount: -amt }, { accountId: b.account_id, amount: amt }] }, t);
      if (e.replayed) return { ok: true, replayed: true };
      await t.insertInto('state_procurements').values({ public_id: publicId, business_id: b.id, description: d.description, amount: amt.toString(), kind: d.kind, entry_id: e.id, reason: d.reason, created_by: u.id }).execute();
      await this.k.audit.log(`gov.${d.kind.toLowerCase()}`, { actor: u.id, targetType: 'business', targetId: b.public_id, data: { amount: amt, reason: d.reason } }, t);
      return { ok: true, publicId };
    });
  }
  /** Bírság vállalkozásnak vagy karakternek (NAV-hoz). */
  async fine(u: AuthUser, d: { businessId?: string; characterId?: string; amount: string; reason: string; idempotencyKey: string }) {
    const tax = await this.k.sys('TAX_REVENUE'); const amt = BigInt(d.amount);
    let from: string, target: string;
    if (d.businessId) { const b = await this.k.business(d.businessId); from = b.account_id; target = b.public_id; }
    else if (d.characterId) { const c = await this.k.assets.charByPublic(d.characterId); from = (await this.k.charAccount(undefined, c.id, 'CHECKING')).id; target = c.public_id; }
    else throw bad('TARGET', 'Adj meg céget vagy karaktert.');
    const r = await this.k.post({ idempotencyKey: `fine:${d.idempotencyKey}`, type: 'FINE', reason: `Bírság – ${d.reason}`.slice(0, 200), actorUserId: u.id, lines: [{ accountId: from, amount: -amt }, { accountId: tax.id, amount: amt }] });
    await this.k.audit.log('gov.fine', { actor: u.id, targetType: d.businessId ? 'business' : 'character', targetId: target, data: { amount: amt, reason: d.reason } });
    return { ok: true, replayed: r.replayed };
  }

  async setBudget(u: AuthUser, d: { period: string; category: string; direction: 'IN' | 'OUT'; planned: string; reason: string }) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(d.period)) throw bad('BAD_PERIOD', 'Időszak: ÉÉÉÉ-HH.');
    await this.db.insertInto('state_budget').values({ period: d.period, category: d.category, direction: d.direction, planned: BigInt(d.planned).toString(), updated_by: u.id })
      .onConflict((oc) => oc.columns(['period', 'category']).doUpdateSet({ planned: BigInt(d.planned).toString(), direction: d.direction, updated_by: u.id, updated_at: new Date() })).execute();
    await this.k.audit.log('gov.budget', { actor: u.id, targetType: 'budget', targetId: `${d.period}:${d.category}`, data: d });
    return { ok: true };
  }
  /** Költségvetési kimutatás: terv vs. tény (Államkincstár és NAV számlák tényleges forgalma típusonként). */
  async budget(period: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw bad('BAD_PERIOD', 'Időszak: ÉÉÉÉ-HH.');
    const from = new Date(`${period}-01T00:00:00Z`), to = new Date(from); to.setUTCMonth(to.getUTCMonth() + 1);
    const r = await sql<any>`SELECT e.type, SUM(p.amount)::text AS net FROM postings p JOIN journal_entries e ON e.id=p.entry_id JOIN ledger_accounts a ON a.id=p.account_id
      WHERE a.owner_id IS NULL AND a.kind IN ('TREASURY','TAX_REVENUE') AND e.created_at >= ${from} AND e.created_at < ${to} GROUP BY e.type`.execute(this.db);
    const actual = new Map<string, { cat: string; dir: string; amount: bigint }>();
    for (const x of r.rows) {
      const m = BUDGET_MAP[x.type] || { cat: `Egyéb (${x.type})`, dir: BigInt(x.net) >= 0n ? 'IN' : 'OUT' };
      const key = m.cat; const cur = actual.get(key) || { cat: m.cat, dir: m.dir, amount: 0n };
      cur.amount += BigInt(x.net); actual.set(key, cur);
    }
    const plan = await this.db.selectFrom('state_budget').selectAll().where('period', '=', period).execute();
    const cats = new Set([...actual.keys(), ...plan.map((p) => p.category)]);
    const lines = [...cats].map((c) => { const a = actual.get(c); const p = plan.find((x) => x.category === c);
      const amt = a ? (a.amount < 0n ? -a.amount : a.amount) : 0n;
      return { category: c, direction: p?.direction || a?.dir || 'IN', planned: p?.planned || null, actual: amt.toString() }; });
    const inc = lines.filter((l) => l.direction === 'IN').reduce((s, l) => s + BigInt(l.actual), 0n), out = lines.filter((l) => l.direction === 'OUT').reduce((s, l) => s + BigInt(l.actual), 0n);
    return { period, lines: lines.sort((a, b) => (a.direction === b.direction ? a.category.localeCompare(b.category) : a.direction === 'IN' ? -1 : 1)), totalIncome: inc.toString(), totalExpense: out.toString(), balance: (inc - out).toString() };
  }
  async procurements() { return { items: await this.db.selectFrom('state_procurements as p').innerJoin('businesses as b', 'b.id', 'p.business_id').select(['p.public_id', 'p.kind', 'p.description', 'p.amount', 'p.reason', 'p.created_at', 'b.name', 'b.public_id as business']).orderBy('p.created_at', 'desc').limit(100).execute() }; }

  /** Egy karakter adózási áttekintése: levont SZJA és járulék, fizetett áfa (vásárlásokban), ingatlan- és gépjárműadó. */
  async myTaxes(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const pay = (await sql<any>`SELECT COALESCE(SUM(gross),0)::text AS gross, COALESCE(SUM(income_tax),0)::text AS it, COALESCE(SUM(employee_contrib),0)::text AS ee, COALESCE(SUM(net),0)::text AS net FROM payslips WHERE character_id=${c.id}`.execute(this.db)).rows[0];
    const vat = (await sql<any>`SELECT COALESCE(SUM(vat),0)::text AS v FROM sales_receipts WHERE buyer_character_id=${c.id}`.execute(this.db)).rows[0].v;
    const taxes = await sql<any>`SELECT e.created_at, e.reason, -p.amount AS amount FROM postings p JOIN journal_entries e ON e.id=p.entry_id JOIN ledger_accounts a ON a.id=p.account_id
      WHERE a.owner_type='CHARACTER' AND a.owner_id=${c.id} AND e.type IN ('TAX','FINE','CHARGE') AND p.amount<0 ORDER BY e.created_at DESC LIMIT 50`.execute(this.db);
    return { payroll: pay, vatPaid: vat, assetTaxes: taxes.rows.map((x: any) => ({ ...x, amount: String(x.amount) })),
      rates: { incomeTaxBps: await this.k.settings.int('income_tax_bps'), employeeContribBps: await this.k.settings.int('employee_contrib_bps'), vatBps: await this.k.settings.int('vat_bps'),
        propertyTaxBps: await this.k.settings.int('property_tax_bps'), vehicleTaxBps: await this.k.settings.int('vehicle_tax_bps'), businessTaxBps: await this.k.settings.int('business_tax_bps') } };
  }
  async businessCount() { return this.db.selectFrom('businesses').select((eb) => eb.fn.countAll<string>().as('n')).where('status', '=', 'ACTIVE').executeTakeFirstOrThrow(); }
  async businessesAdmin(q?: string) {
    let qb = this.db.selectFrom('businesses as b').innerJoin('ledger_accounts as a', 'a.id', 'b.account_id').select(['b.id', 'b.public_id', 'b.name', 'b.legal_form', 'b.status', 'b.tax_number', 'b.capital', 'b.created_at', 'a.balance', 'a.frozen',
      (eb) => eb.selectFrom('employment_contracts as e').select((x) => x.fn.countAll<string>().as('n')).whereRef('e.business_id', '=', 'b.id').where('e.status', '=', 'ACTIVE').as('employees')]).orderBy('b.created_at', 'desc').limit(200);
    if (q) qb = qb.where(sql`lower(b.name)`, 'like', `%${q.toLowerCase()}%`);
    return { items: await qb.execute() };
  }
  async setBusinessStatus(u: AuthUser, id: string, status: 'ACTIVE' | 'SUSPENDED', reason: string) {
    const b = await this.k.business(id);
    if (b.status === 'DISSOLVED') throw notFound('DISSOLVED', 'Megszüntetett cég.');
    await this.db.updateTable('businesses').set({ status }).where('id', '=', b.id).execute();
    await this.k.audit.log('business.status', { actor: u.id, targetType: 'business', targetId: b.public_id, data: { status, reason } });
    return { ok: true };
  }
}
