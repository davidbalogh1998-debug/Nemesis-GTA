import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { sql, Transaction } from 'kysely';
import { DbService } from '../db/db.service';
import { DB } from '../db/types';
import { LedgerService } from './ledger.service';
import { AuditService } from '../common/audit.service';
import { bad, forbidden, notFound } from '../common/errors';
import { digits, fmtNft } from '../common/util';
import { config } from '../config/config';
import { AuthUser } from '../common/auth.decorators';
import { can } from '../common/roles';
import { SettingsService } from '../common/settings.service';
import { DEV_MINT_PATTERN } from './devmoney.guard';

type Kind = 'CASH' | 'CHECKING' | 'SAVINGS';
const KIND_HU: Record<string, string> = { CASH: 'Készpénz', CHECKING: 'Bankszámla', SAVINGS: 'Megtakarítás', BUSINESS: 'Vállalkozási számla', TREASURY: 'Államkincstár', ISSUANCE: 'Központi Bank', TAX_REVENUE: 'Adóbevétel' };

@Injectable()
export class EconomyService {
  private log = new Logger('Economy');
  constructor(private dbs: DbService, private ledger: LedgerService, private audit: AuditService, private settings: SettingsService) {}
  private get db() { return this.dbs.db; }

  async systemAccount(kind: 'ISSUANCE' | 'TREASURY' | 'TAX_REVENUE', t?: Transaction<DB>) {
    return (t || this.db).selectFrom('ledger_accounts').selectAll().where('owner_id', 'is', null).where('kind', '=', kind).executeTakeFirstOrThrow();
  }
  async createCharacterAccounts(t: Transaction<DB>, characterId: string, name: string) {
    const rows = [];
    for (const kind of ['CASH', 'CHECKING', 'SAVINGS'] as Kind[]) {
      const seq = (await sql<{ n: string }>`SELECT nextval('ledger_account_seq')::text AS n`.execute(t)).rows[0].n;
      rows.push({ number: `NFT-${seq.padStart(4, '0')}-${digits(4)}-${digits(4)}`, owner_type: 'CHARACTER' as const, owner_id: characterId, kind, name: `${name} – ${KIND_HU[kind]}` });
    }
    return t.insertInto('ledger_accounts').values(rows).returning(['id', 'kind']).execute();
  }
  /** Induló pénz az Államkincstárból (nem pénzkibocsátás!). Ha a kincstár üres, a karakter pénz nélkül indul. */
  async starterGrant(t: Transaction<DB>, characterId: string, actorUserId: string) {
    const tre = await this.systemAccount('TREASURY', t);
    const accs = await t.selectFrom('ledger_accounts').select(['id', 'kind']).where('owner_type', '=', 'CHARACTER').where('owner_id', '=', characterId).execute();
    const cash = accs.find((a) => a.kind === 'CASH')!.id, chk = accs.find((a) => a.kind === 'CHECKING')!.id;
    const sCash = await this.settings.big('starting_cash'), sBank = await this.settings.big('starting_bank');
    const total = sCash + sBank;
    if (total === 0n) return null;
    const fresh = await sql<{ balance: string }>`SELECT balance FROM ledger_accounts WHERE id = ${tre.id}`.execute(t);
    if (BigInt(fresh.rows[0].balance) < total) { this.log.warn('Az Államkincstárban nincs fedezet az induló pénzre.'); return null; }
    return this.ledger.post({ idempotencyKey: `starter:${characterId}`, type: 'STARTER_GRANT', reason: 'Induló támogatás új állampolgárnak', actorUserId,
      actorCharacterId: characterId, lines: [{ accountId: tre.id, amount: -total }, { accountId: cash, amount: sCash }, { accountId: chk, amount: sBank }].filter((l) => l.amount !== 0n) }, t);
  }

  /** A karakter a felhasználóé és aktív? */
  async ownedCharacter(u: AuthUser, publicIdOrId: string, requireActive = true) {
    const c = await this.db.selectFrom('characters').select(['id', 'public_id', 'user_id', 'status', 'first_name', 'last_name'])
      .where((eb) => eb.or([eb('public_id', '=', publicIdOrId), eb(sql`id::text`, '=', publicIdOrId)])).executeTakeFirst();
    if (!c) throw notFound('CHARACTER_NOT_FOUND', 'Nincs ilyen karakter.');
    if (c.user_id !== u.id && !can(u.role, 'economy.read_all')) throw forbidden('NOT_OWNER', 'Ez nem a te karaktered.');
    if (requireActive && c.status !== 'ACTIVE') throw forbidden('CHARACTER_INACTIVE', 'A karakter nem aktív.');
    return c;
  }
  private async charAccounts(characterId: string) {
    const rows = await this.db.selectFrom('ledger_accounts').select(['id', 'number', 'kind', 'name', 'balance', 'frozen']).where('owner_type', '=', 'CHARACTER').where('owner_id', '=', characterId).execute();
    const by = Object.fromEntries(rows.map((r) => [r.kind, r]));
    return { rows, by };
  }

  async summary(u: AuthUser, cid: string) {
    const c = await this.ownedCharacter(u, cid, false);
    const { rows } = await this.charAccounts(c.id);
    const total = rows.reduce((s, r) => s + BigInt(r.balance), 0n);
    return { characterId: c.public_id, accounts: rows.map((r) => ({ id: r.id, number: r.number, kind: r.kind, name: KIND_HU[r.kind], balance: r.balance, frozen: r.frozen })), total: total.toString(),
      savingsRateBps: await this.settings.int('savings_rate_bps'), transferTaxBps: await this.settings.int('transfer_tax_bps') };
  }

  async history(u: AuthUser, cid: string, q: { kind?: string; limit?: number; before?: string; type?: 'in' | 'out' }) {
    const c = await this.ownedCharacter(u, cid, false);
    const { rows } = await this.charAccounts(c.id);
    const accIds = rows.filter((r) => !q.kind || r.kind === q.kind).map((r) => r.id);
    if (!accIds.length) return { items: [], next: null };
    const limit = Math.min(Math.max(q.limit || 30, 1), 100);
    // CORE 10.1: számlánkénti top-N az (account_id, id DESC) indexen, majd összefésülés. A korábbi `account_id IN (…) ORDER BY id DESC`
    // a postings_pkey visszafelé olvasását választotta, ami kevés tételű (új) számlánál a teljes tábla bejárását jelentette (~2 s).
    const before = q.before ? sql`AND p.id < ${String(q.before)}::bigint` : sql``;
    const dir = q.type === 'in' ? sql`AND p.amount > 0` : q.type === 'out' ? sql`AND p.amount < 0` : sql``;
    const ids = (await sql<{ id: string }>`SELECT x.id FROM unnest(${accIds}::uuid[]) AS acc(id)
      CROSS JOIN LATERAL (SELECT p.id FROM postings p WHERE p.account_id = acc.id ${before} ${dir} ORDER BY p.id DESC LIMIT ${limit + 1}) x
      ORDER BY x.id DESC LIMIT ${limit + 1}`.execute(this.db)).rows.map((r) => r.id);
    const items = ids.length ? await this.db.selectFrom('postings').innerJoin('journal_entries as e', 'e.id', 'postings.entry_id').innerJoin('ledger_accounts as a', 'a.id', 'postings.account_id')
      .select(['postings.id', 'postings.amount', 'postings.balance_after', 'postings.entry_id', 'e.type', 'e.reason', 'e.created_at', 'e.metadata', 'a.kind'])
      .where('postings.id', 'in', ids).orderBy('postings.id', 'desc').execute() : [];
    const page = items.slice(0, limit);
    // ellenfél megnevezése: a tétel többi sora, ami nem a karakter saját számlája
    const entryIds = [...new Set(page.map((p) => p.entry_id))];
    const others = entryIds.length ? await this.db.selectFrom('postings').innerJoin('ledger_accounts as a', 'a.id', 'postings.account_id')
      .leftJoin('characters as ch', (j) => j.onRef('ch.id', '=', 'a.owner_id').on('a.owner_type', '=', 'CHARACTER'))
      .select(['postings.entry_id', 'a.owner_type', 'a.kind', 'a.owner_id', 'ch.first_name', 'ch.last_name', 'ch.public_id'])
      .where('postings.entry_id', 'in', entryIds).where('a.owner_id', 'is distinct from', c.id).execute() : [];
    // ellenfélnek a másik szereplő (karakter, cég) számít, nem a mellékes rendszer-számla (pl. NAV az utalási illetéknél) –
    // determinisztikus választás, a lekérdezés sorrendjétől függetlenül
    const rank = (t: string) => (t === 'CHARACTER' ? 0 : t === 'BUSINESS' ? 1 : 2);
    const cp = new Map<string, string>(); const cpRank = new Map<string, number>();
    for (const o of others) {
      const r = rank(o.owner_type);
      if (cp.has(o.entry_id) && cpRank.get(o.entry_id)! <= r) continue;
      cp.set(o.entry_id, o.owner_type === 'CHARACTER' ? `${o.last_name} ${o.first_name} (${o.public_id})` : KIND_HU[o.kind] || o.kind); cpRank.set(o.entry_id, r);
    }
    return {
      items: page.map((p) => ({ id: p.id, entryId: p.entry_id, type: p.type, reason: p.reason, amount: p.amount, balanceAfter: p.balance_after, account: p.kind, counterparty: cp.get(p.entry_id) || 'Saját számla', createdAt: p.created_at, reference: (p.metadata as any)?.reference || null })),
      next: items.length > limit ? page[page.length - 1].id : null,
    };
  }

  private async taxOf(amount: bigint) { return (amount * (await this.settings.big('transfer_tax_bps'))) / 10000n; }

  async transfer(u: AuthUser, cid: string, d: { to: string; amount: bigint; reference?: string; idempotencyKey: string; from?: 'CHECKING' }) {
    const c = await this.ownedCharacter(u, cid);
    const maxT = await this.settings.big('max_single_transfer');
    if (d.amount > maxT) throw bad('LIMIT', `Egy utalás legfeljebb ${fmtNft(maxT)} lehet.`);
    const { by } = await this.charAccounts(c.id);
    const from = by[d.from || 'CHECKING'];
    const to = d.to.trim().toUpperCase();
    let target: { id: string; label: string } | undefined;
    if (/^NB-\d{4,8}$/.test(to)) {
      const rc = await this.db.selectFrom('characters').innerJoin('ledger_accounts as a', (j) => j.onRef('a.owner_id', '=', 'characters.id').on('a.kind', '=', 'CHECKING'))
        .select(['a.id', 'characters.first_name', 'characters.last_name', 'characters.status', 'characters.public_id']).where('characters.public_id', '=', to).executeTakeFirst();
      if (!rc || rc.status === 'ARCHIVED' || rc.status === 'DECEASED') throw notFound('RECIPIENT_NOT_FOUND', 'Nincs ilyen aktív címzett.');
      target = { id: rc.id, label: `${rc.last_name} ${rc.first_name} (${rc.public_id})` };
    } else if (/^NFT-\d{4,}-\d{4}-\d{4}$/.test(to)) {
      const a = await this.db.selectFrom('ledger_accounts').select(['id', 'name', 'owner_type', 'kind']).where('number', '=', to).executeTakeFirst();
      if (!a || a.owner_type === 'SYSTEM' || a.kind === 'TAX_REVENUE') throw notFound('RECIPIENT_NOT_FOUND', 'Nincs ilyen számlaszám.');
      target = { id: a.id, label: a.name };
    } else throw bad('RECIPIENT_FORMAT', 'Add meg a címzett azonosítóját (pl. NB-48219) vagy számlaszámát (NFT-…).');
    if (target.id === from.id) throw bad('SELF_TRANSFER', 'Ugyanarra a számlára nem utalhatsz.');
    const tax = await this.taxOf(d.amount);
    const taxAcc = tax > 0n ? await this.systemAccount('TAX_REVENUE') : null;
    const ref = (d.reference || '').trim().slice(0, 80);
    const r = await this.ledger.post({
      idempotencyKey: `trf:${c.id}:${d.idempotencyKey}`, type: 'TRANSFER', reason: ref ? `Átutalás – ${ref}` : 'Átutalás',
      actorUserId: u.id, actorCharacterId: c.id, metadata: { reference: ref || null, to: target.label, tax: tax.toString() },
      lines: [{ accountId: from.id, amount: -(d.amount + tax) }, { accountId: target.id, amount: d.amount }, ...(taxAcc ? [{ accountId: taxAcc.id, amount: tax }] : [])],
    });
    return { ok: true, entryId: r.id, replayed: r.replayed, amount: d.amount.toString(), tax: tax.toString(), to: target.label };
  }

  async move(u: AuthUser, cid: string, op: 'CASH_DEPOSIT' | 'CASH_WITHDRAW' | 'SAVINGS_DEPOSIT' | 'SAVINGS_WITHDRAW', amount: bigint, key: string) {
    const c = await this.ownedCharacter(u, cid);
    const { by } = await this.charAccounts(c.id);
    const [f, t, reason] = ({
      CASH_DEPOSIT: ['CASH', 'CHECKING', 'Készpénz befizetése'], CASH_WITHDRAW: ['CHECKING', 'CASH', 'Készpénzfelvétel'],
      SAVINGS_DEPOSIT: ['CHECKING', 'SAVINGS', 'Lekötés megtakarításba'], SAVINGS_WITHDRAW: ['SAVINGS', 'CHECKING', 'Megtakarítás feloldása'],
    } as const)[op];
    const r = await this.ledger.post({ idempotencyKey: `${op.toLowerCase()}:${c.id}:${key}`, type: op, reason, actorUserId: u.id, actorCharacterId: c.id,
      lines: [{ accountId: by[f].id, amount: -amount }, { accountId: by[t].id, amount }] });
    return { ok: true, entryId: r.id, replayed: r.replayed };
  }

  // ---------------- Adminisztratív műveletek ----------------
  async mint(u: AuthUser, amount: bigint, reason: string, key: string) {
    const perOp = await this.settings.big('mint_limit_per_op'), daily = await this.settings.big('mint_limit_daily');
    if (amount > perOp) throw bad('MINT_LIMIT', `Egy kibocsátás legfeljebb ${fmtNft(perOp)} lehet (beállítás: mint_limit_per_op).`);
    const today = await sql<{ s: string }>`SELECT COALESCE(SUM(p.amount),0)::text AS s FROM postings p JOIN journal_entries e ON e.id=p.entry_id
      WHERE e.type='MINT' AND p.amount > 0 AND e.created_at > now() - interval '24 hours' AND e.idempotency_key <> ${'mint:' + key}`.execute(this.db);
    if (BigInt(today.rows[0].s) + amount > daily) throw bad('MINT_DAILY_LIMIT', `A napi kibocsátási keret (${fmtNft(daily)}) túllépve.`);
    if (config.isProd && DEV_MINT_PATTERN.test(reason)) throw bad('DEV_MINT_FORBIDDEN', 'Éles környezetben fejlesztői/teszt célú pénzkibocsátás nem engedélyezett.');
    const iss = await this.systemAccount('ISSUANCE'), tre = await this.systemAccount('TREASURY');
    const r = await this.ledger.post({ idempotencyKey: `mint:${key}`, type: 'MINT', reason: `Pénzkibocsátás – ${reason}`, actorUserId: u.id, lines: [{ accountId: iss.id, amount: -amount }, { accountId: tre.id, amount }] });
    // CORE 11.1: nem éles környezetben a kibocsátás fejlesztői jelölést kap (éles indításkor ez megakadályozza az adatbázis használatát)
    if (!config.isProd) await sql`INSERT INTO dev_only_entries (entry_id, environment, note) VALUES (${r.id}, ${config.env === 'test' ? 'test' : 'development'}, ${'Nem éles környezetben végzett kibocsátás: ' + reason.slice(0, 160)}) ON CONFLICT DO NOTHING`.execute(this.db);
    await this.audit.log('economy.mint', { actor: u.id, targetType: 'entry', targetId: r.id, data: { amount: amount.toString(), reason } });
    return { ok: true, entryId: r.id, replayed: r.replayed };
  }
  async grantOrCharge(u: AuthUser, kind: 'GRANT' | 'CHARGE', publicId: string, amount: bigint, reason: string, key: string) {
    const ch = await this.db.selectFrom('characters').innerJoin('ledger_accounts as a', (j) => j.onRef('a.owner_id', '=', 'characters.id').on('a.kind', '=', 'CHECKING'))
      .select(['characters.id', 'a.id as acc']).where('characters.public_id', '=', publicId.toUpperCase()).executeTakeFirst();
    if (!ch) throw notFound('CHARACTER_NOT_FOUND', 'Nincs ilyen karakter.');
    const tre = await this.systemAccount('TREASURY');
    const sign = kind === 'GRANT' ? 1n : -1n;
    const r = await this.ledger.post({ idempotencyKey: `${kind.toLowerCase()}:${key}`, type: kind, reason, actorUserId: u.id, actorCharacterId: ch.id,
      lines: [{ accountId: tre.id, amount: -sign * amount }, { accountId: ch.acc, amount: sign * amount }] });
    await this.audit.log(`economy.${kind.toLowerCase()}`, { actor: u.id, targetType: 'character', targetId: publicId, data: { amount: amount.toString(), reason } });
    return { ok: true, entryId: r.id, replayed: r.replayed };
  }
  async setFrozen(u: AuthUser, number: string, frozen: boolean, reason: string) {
    const a = await this.db.updateTable('ledger_accounts').set({ frozen }).where('number', '=', number).where('owner_type', 'in', ['CHARACTER', 'BUSINESS']).returning(['id']).executeTakeFirst();
    if (!a) throw notFound('ACCOUNT_NOT_FOUND', 'Nincs ilyen számla.');
    await this.audit.log(frozen ? 'economy.freeze' : 'economy.unfreeze', { actor: u.id, targetType: 'account', targetId: number, data: { reason } });
    return { ok: true };
  }

  async stats() {
    const r = await sql<any>`
      SELECT
        (SELECT -balance FROM ledger_accounts WHERE kind='ISSUANCE' AND owner_id IS NULL)::text AS money_supply,
        (SELECT balance FROM ledger_accounts WHERE kind='TREASURY' AND owner_id IS NULL)::text AS treasury,
        (SELECT balance FROM ledger_accounts WHERE kind='TAX_REVENUE' AND owner_id IS NULL)::text AS tax_revenue,
        (SELECT COALESCE(SUM(balance),0) FROM ledger_accounts WHERE owner_type IN ('CHARACTER','BUSINESS'))::text AS circulation,
        (SELECT COUNT(*) FROM journal_entries WHERE created_at > now() - interval '24 hours')::text AS tx_24h,
        (SELECT COALESCE(SUM(p.amount),0) FROM postings p JOIN journal_entries e ON e.id=p.entry_id WHERE p.amount>0 AND e.type='TRANSFER' AND e.created_at > now() - interval '24 hours')::text AS volume_24h,
        (SELECT COUNT(*) FROM characters WHERE status='ACTIVE')::text AS active_characters`.execute(this.db);
    const snaps = await this.db.selectFrom('economy_snapshots').selectAll().orderBy('day', 'desc').limit(60).execute();
    const s = r.rows[0];
    const series = snaps.reverse();
    const inflation = series.length >= 2 ? Number((BigInt(series[series.length - 1].money_supply) - BigInt(series[0].money_supply)) * 10000n / (BigInt(series[0].money_supply) || 1n)) / 100 : null;
    return { ...s, moneySupplyGrowthPercent: inflation, snapshots: series };
  }

  /** Napi kamatjóváírás a megtakarításokra (idempotens: naponta és számlánként egyszer). */
  @Cron('5 0 * * *', { timeZone: 'Europe/Budapest' })
  async accrueInterest(day = new Date().toISOString().slice(0, 10)) {
    const rate = await this.settings.big('savings_rate_bps');
    if (rate <= 0n) return { paid: 0 };
    const tre = await this.systemAccount('TREASURY');
    const accs = await this.db.selectFrom('ledger_accounts').select(['id', 'balance', 'owner_id']).where('kind', '=', 'SAVINGS').where('balance', '>', '0').where('frozen', '=', false).execute();
    let paid = 0;
    for (const a of accs) {
      const interest = (BigInt(a.balance) * rate) / 10000n / 365n;
      if (interest <= 0n) continue;
      try {
        await this.ledger.post({ idempotencyKey: `interest:${day}:${a.id}`, type: 'INTEREST', reason: `Kamatjóváírás ${day}`, actorCharacterId: a.owner_id, lines: [{ accountId: tre.id, amount: -interest }, { accountId: a.id, amount: interest }] });
        paid++;
      } catch (e: any) { this.log.warn(`Kamat nem írható jóvá (${a.id}): ${e.message}`); if (e?.response?.code === 'INSUFFICIENT_FUNDS') break; }
    }
    return { paid };
  }

  /** Napi pénzforgalmi pillanatkép (inflációkövetés). */
  @Cron('55 23 * * *', { timeZone: 'Europe/Budapest' })
  async snapshot(day = new Date().toISOString().slice(0, 10)) {
    const s = await this.stats();
    await sql`INSERT INTO economy_snapshots(day, money_supply, circulation, treasury, tx_count, tx_volume)
      VALUES (${day}, ${s.money_supply}, ${s.circulation}, ${s.treasury}, ${s.tx_24h}, ${s.volume_24h})
      ON CONFLICT (day) DO UPDATE SET money_supply=EXCLUDED.money_supply, circulation=EXCLUDED.circulation, treasury=EXCLUDED.treasury, tx_count=EXCLUDED.tx_count, tx_volume=EXCLUDED.tx_volume`.execute(this.db);
    return { ok: true };
  }
}
