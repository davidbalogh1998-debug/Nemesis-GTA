import { Injectable, Logger } from '@nestjs/common';
import { LEDGER_METRICS_ON, record } from './ledger-metrics';
import { sql, Transaction } from 'kysely';
import { randomUUID } from 'crypto';
import { DbService } from '../db/db.service';
import { DB } from '../db/types';
import { bad, conflict, notFound } from '../common/errors';
import { sha256 } from '../common/util';

export type EntryType = 'PRISON_WAGE' | 'PRISON_COMMISSARY' | 'MINT' | 'TRANSFER' | 'CASH_DEPOSIT' | 'CASH_WITHDRAW' | 'SAVINGS_DEPOSIT' | 'SAVINGS_WITHDRAW' | 'STARTER_GRANT' | 'INTEREST' | 'TAX' | 'GRANT' | 'CHARGE' | 'ADJUSTMENT' | 'PURCHASE' | 'SALE' | 'RENT' | 'UTILITY' | 'FEE' | 'INSURANCE' | 'DEPOSIT_REFUND'
  | 'CAPITAL' | 'BUSINESS_TRANSFER' | 'PAYROLL' | 'STATE_SALARY' | 'IMPORT' | 'PRODUCTION' | 'WHOLESALE' | 'RETAIL' | 'SHIPPING_ESCROW' | 'SHIPPING_PAYOUT' | 'SHIPPING_REFUND'
  | 'LOAN_DISBURSE' | 'LOAN_REPAY' | 'LATE_FEE' | 'BANK_CAPITAL' | 'CREDIT_CREATION' | 'WRITE_OFF' | 'SUBSIDY' | 'PROCUREMENT' | 'FINE' | 'BUSINESS_SALE' | 'DISSOLUTION'
  | 'GOV_BUDGET' | 'GOV_FEE' | 'BAIL' | 'BAIL_REFUND' | 'DAMAGES' | 'MEDICAL_BILL' | 'HEALTH_INSURANCE' | 'ENFORCEMENT' | 'TAX_PAYMENT';
export interface Line { accountId: string; amount: bigint; }
export interface EntryInput {
  idempotencyKey: string; type: EntryType; reason: string; lines: Line[];
  actorUserId?: string | null; actorCharacterId?: string | null; metadata?: Record<string, unknown>;
  /** Előre generált tétel-azonosító: a hívó a főkönyvi tételre hivatkozó sorokat (nyugta, tárgyesemény) a könyvelés ELŐTT is beírhatja (halasztott FK). */
  id?: string;
  /** Opcionális készletcsökkentés UGYANABBAN a kritikus szakaszban (bolti eladás): előbb a lánczár, aztán a készletsor, aztán a számlák. */
  stock?: { siteId: string; item: string; qty: bigint; reason: string; ref?: [string, string]; actor?: string | null; label?: string };
}
export interface PostedEntry { id: string; seq: string; idempotencyKey: string; type: string; reason: string; hash: string; createdAt: Date; replayed: boolean; postings: { accountId: string; amount: string; balanceAfter: string }[]; }

const LEDGER_LOCK = 727002;
const GENESIS = 'GENESIS';

/**
 * NEMESIS főkönyv – kettős könyvelés.
 *
 * Garanciák:
 *  - Minden tétel sorainak összege 0 (kódban és adatbázis-triggerrel is ellenőrizve).
 *  - Atomi: a tétel, a sorok és az egyenlegek egy tranzakcióban íródnak.
 *  - Idempotens: azonos idempotencia-kulcs + azonos kérés = ugyanaz az eredmény, új könyvelés nélkül;
 *    azonos kulcs eltérő tartalommal = 409 hiba.
 *  - Párhuzamosság: a számlák sorzárolással (FOR UPDATE, rendezett sorrendben → nincs deadlock),
 *    a hash-lánc egy tranzakciós advisory lockkal sorosítva.
 *  - Megváltoztathatatlan: a journal_entries és postings táblák UPDATE/DELETE/TRUNCATE ellen triggerrel védettek,
 *    és minden tétel hash-lánccal kapcsolódik az előzőhöz (utólagos módosítás kimutatható).
 *  - Egész számú NFt (bigint), lebegőpontos számítás nincs.
 */
@Injectable()
export class LedgerService {
  private log = new Logger('Ledger');
  constructor(private dbs: DbService) {}

  /** A főkönyvi lánc zárja (tranzakció végéig). Versengő erőforrás (pl. készletsor) ELŐTT kérve elkerülhető, hogy valaki a sort fogva várjon a láncra. */
  lockChain(t: Transaction<DB>) { return sql`SELECT pg_advisory_xact_lock(${LEDGER_LOCK})`.execute(t); }

  static canonical(e: { id: string; key: string; type: string; reason: string; createdAt: Date; lines: Line[] }, prev: string) {
    const lines = [...e.lines].sort((a, b) => (a.accountId < b.accountId ? -1 : 1)).map((l) => `${l.accountId}:${l.amount.toString()}`).join(',');
    return sha256([prev, e.id, e.key, e.type, e.reason, e.createdAt.toISOString(), lines].join('|'));
  }

  private normalize(input: EntryInput): Line[] {
    if (!input.idempotencyKey || input.idempotencyKey.length < 8 || input.idempotencyKey.length > 200) throw bad('IDEMPOTENCY_KEY', 'Érvénytelen idempotencia-kulcs (8–200 karakter).');
    const reason = (input.reason || '').trim();
    if (reason.length < 2 || reason.length > 200) throw bad('REASON_REQUIRED', 'A jogcím megadása kötelező (2–200 karakter).');
    const m = new Map<string, bigint>();
    for (const l of input.lines) {
      if (typeof l.amount !== 'bigint') throw bad('AMOUNT_TYPE', 'Az összeg csak egész szám lehet.');
      m.set(l.accountId, (m.get(l.accountId) || 0n) + l.amount);
    }
    const lines = [...m.entries()].filter(([, a]) => a !== 0n).map(([accountId, amount]) => ({ accountId, amount }));
    if (lines.length < 2) throw bad('ENTRY_TOO_SMALL', 'Egy könyvelési tételnek legalább két számlát kell érintenie.');
    const sum = lines.reduce((s, l) => s + l.amount, 0n);
    if (sum !== 0n) throw bad('UNBALANCED', 'A könyvelési tétel nem egyensúlyos.');
    return lines;
  }

  async post(input: EntryInput, trx?: Transaction<DB>): Promise<PostedEntry> {
    const lines = this.normalize(input);
    const reason = input.reason.trim();
    const requestHash = sha256(JSON.stringify({ t: input.type, r: reason, l: [...lines].sort((a, b) => (a.accountId < b.accountId ? -1 : 1)).map((l) => [l.accountId, l.amount.toString()]), a: input.actorUserId || null, c: input.actorCharacterId || null }));
    const run = async (t: Transaction<DB>): Promise<PostedEntry> => {
      const st = input.stock; const t0 = LEDGER_METRICS_ON ? performance.now() : 0;
      try {
        const r = await sql<{ r: any }>`SELECT ledger_post(${input.id || randomUUID()}::uuid, ${input.idempotencyKey}, ${requestHash}, ${input.type}, ${reason},
          ${input.actorUserId || null}::uuid, ${input.actorCharacterId || null}::uuid, ${JSON.stringify(input.metadata || {})}::jsonb,
          ${lines.map((l) => l.accountId)}::uuid[], ${lines.map((l) => l.amount.toString())}::bigint[],
          ${st?.siteId || null}::uuid, ${st?.item || null}, ${st ? st.qty.toString() : null}::bigint, ${st?.reason || null}, ${st?.ref?.[0] || null}, ${st?.ref?.[1] || null}, ${st?.actor || null}::uuid) AS r`.execute(t);
        const j = r.rows[0].r;
        if (LEDGER_METRICS_ON) {
          const tm = j.timing || {}; record('statementMs', performance.now() - t0, input.type); record('chainWaitMs', +tm.chainWaitMs, input.type); record('rowWaitMs', +tm.rowWaitMs, input.type);
          record('workMs', +tm.workMs, input.type); if (tm.stockMs != null) record('stockMs', +tm.stockMs);
          if (trx) { const x: any = trx; if (!x.__lpost) x.__lpost = { at: performance.now(), type: input.type }; } else record('holdAfterMs', 0, input.type);
        }
        return { id: j.id, seq: j.seq, idempotencyKey: input.idempotencyKey, type: j.type, reason: j.reason, hash: j.hash, createdAt: new Date(j.createdAt), replayed: j.replayed, postings: j.postings };
      } catch (e: any) {
        const [msg, name, accId] = String(e?.message || '').split('|');
        if (e?.code === 'NL001') throw conflict('IDEMPOTENCY_MISMATCH', 'Ez az idempotencia-kulcs már egy másik művelethez tartozik.');
        if (e?.code === 'NL002') throw bad('INSUFFICIENT_FUNDS', `Nincs elég fedezet: ${name}`, { accountId: accId });
        if (e?.code === 'NL003') throw bad('INSUFFICIENT_STOCK', `Nincs elég készlet${st?.label ? ': ' + st.label : ''}.`, { item: st?.item });
        if (e?.code === 'NL004') throw bad('ACCOUNT_FROZEN', `A számla zárolva van: ${name}`);
        if (e?.code === 'NL005') throw notFound('ACCOUNT_NOT_FOUND', 'Ismeretlen számla.');
        void msg; throw e;
      }
    };
    // CORE 6.1: önálló könyvelés EGYETLEN autocommit utasításként fut – a főkönyvi lánczár így a PostgreSQL-en belül, a commit végén
    // szabadul fel, és nem várja meg a Node eseményhurkát egy külön COMMIT-oda-vissza útra (terhelés alatt ez okozta a konvojt).
    // A ledger_post egy utasításon belül atomi (minden írása egy implicit tranzakcióban), így a garanciák változatlanok.
    return trx ? run(trx) : run(this.dbs.db as unknown as Transaction<DB>);
  }

  /** Teljes főkönyv-ellenőrzés: egyenlegek újraszámolása, nullösszeg, hash-lánc. */
  async verify() {
    const db = this.dbs.db;
    const mism = await sql<{ id: string; name: string; balance: string; computed: string }>`
      SELECT a.id, a.name, a.balance, COALESCE(SUM(p.amount),0)::bigint AS computed
      FROM ledger_accounts a LEFT JOIN postings p ON p.account_id = a.id GROUP BY a.id HAVING a.balance <> COALESCE(SUM(p.amount),0)`.execute(db);
    const total = await sql<{ s: string }>`SELECT COALESCE(SUM(balance),0)::bigint AS s FROM ledger_accounts`.execute(db);
    const unbalanced = await sql<{ entry_id: string }>`SELECT entry_id FROM postings GROUP BY entry_id HAVING SUM(amount) <> 0 OR COUNT(*) < 2`.execute(db);
    let prev = GENESIS; let checked = 0; const broken: string[] = []; let last = '0';
    for (;;) {
      const batch = await db.selectFrom('journal_entries').selectAll().where('seq', '>', last).orderBy('seq').limit(2000).execute();
      if (!batch.length) break;
      const ps = await db.selectFrom('postings').select(['entry_id', 'account_id', 'amount']).where('entry_id', 'in', batch.map((b) => b.id)).execute();
      const g = new Map<string, Line[]>();
      for (const p of ps) { const a = g.get(p.entry_id) || []; a.push({ accountId: p.account_id, amount: BigInt(p.amount) }); g.set(p.entry_id, a); }
      for (const e of batch) {
        const h = LedgerService.canonical({ id: e.id, key: e.idempotency_key, type: e.type, reason: e.reason, createdAt: new Date(e.created_at), lines: g.get(e.id) || [] }, prev);
        if (e.prev_hash !== prev || e.hash !== h) broken.push(e.id);
        prev = e.hash; checked++; last = e.seq;
      }
    }
    const ok = !mism.rows.length && total.rows[0].s === '0' && !unbalanced.rows.length && !broken.length;
    if (!ok) this.log.error(`Főkönyv-ellenőrzés HIBA: ${JSON.stringify({ mism: mism.rows.length, total: total.rows[0].s, unbalanced: unbalanced.rows.length, broken: broken.length })}`);
    return { ok, entriesChecked: checked, totalBalance: total.rows[0].s, balanceMismatches: mism.rows, unbalancedEntries: unbalanced.rows.map((r) => r.entry_id), brokenHashChain: broken.slice(0, 50) };
  }
}
