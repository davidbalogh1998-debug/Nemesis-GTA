import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { UwCore } from './uw.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, notFound } from '../common/errors';

const reasonOk = (r: any) => { if (!r || String(r).trim().length < 10) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).'); return String(r).trim(); };
const intIn = (v: any, lo: number, hi: number, label: string) => { if (!Number.isInteger(v) || v < lo || v > hi) throw bad('BAD_VALUE', `${label}: ${lo}–${hi} közötti egész.`); return v; };

/** Alvilág – saját nézetek (bizalmas hírnév) és tulajdonosi kezelés (katalógusok, audit). Minden tulajdonosi módosítás indoklással, auditnaplóba. */
@Injectable()
export class UwOwnerService {
  constructor(private c: UwCore) {}
  private get db() { return this.c.db; }

  /** a játékos SAJÁT bizalmas alvilági profilja – másik játékos nem láthatja */
  async myReputation(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    const rep = await this.c.repOf(this.db, ch.id);
    const exp = await this.db.selectFrom('criminal_experience').selectAll().where('character_id', '=', ch.id).orderBy('category').execute();
    const ms = await this.db.selectFrom('crime_group_members as m').innerJoin('crime_groups as g', 'g.id', 'm.group_id').innerJoin('crime_group_roles as r', 'r.id', 'm.role_id')
      .select(['g.public_id', 'g.name', 'g.kind', 'g.level', 'g.reputation', 'm.trust', 'r.name as role']).where('m.character_id', '=', ch.id).where('m.status', '=', 'ACTIVE').where('g.status', '=', 'ACTIVE').execute();
    const tier = rep >= 200 ? 'Legenda' : rep >= 100 ? 'Elismert' : rep >= 50 ? 'Ismert' : rep >= 10 ? 'Feltörekvő' : rep > 0 ? 'Ismeretlen arc' : 'Tiszta lap';
    return { reputation: rep, tier, experience: exp.map((e: any) => ({ category: e.category, missions: e.missions, successes: e.successes, xp: e.xp })),
      groups: ms.map((m: any) => ({ id: m.public_id, name: m.name, kind: m.kind, level: m.level, reputation: m.reputation, myTrust: m.trust, myRole: m.role })) };
  }

  async overview() {
    const one = async (q: any) => (await q.execute(this.db)).rows[0];
    return {
      groups: await one(sql`SELECT count(*) FILTER (WHERE kind='GANG' AND status='ACTIVE')::int gangs, count(*) FILTER (WHERE kind='ORG' AND status='ACTIVE')::int orgs, count(*) FILTER (WHERE status='SUSPENDED')::int suspended FROM crime_groups`),
      runs: await one(sql`SELECT count(*) FILTER (WHERE state IN ('PLANNING','ACTIVE'))::int open, count(*) FILTER (WHERE state='SUCCEEDED' AND finished_at > now()-interval '24 hours')::int ok24h, count(*) FILTER (WHERE state='FAILED' AND finished_at > now()-interval '24 hours')::int failed24h FROM crime_runs`),
      evidence: await one(sql`SELECT count(*) FILTER (WHERE status='UNCOLLECTED')::int uncollected, count(*) FILTER (WHERE status IN ('COLLECTED','ANALYZED'))::int held FROM crime_evidence`),
      economy: await one(sql`SELECT (SELECT COALESCE(sum(balance),0)::text FROM ledger_accounts WHERE kind='DIRTY_CASH') dirty, (SELECT COALESCE(sum(-p.amount),0)::text FROM postings p JOIN journal_entries e ON e.id=p.entry_id JOIN ledger_accounts a ON a.id=p.account_id WHERE e.type='CRIME_PAYOUT' AND a.kind='TREASURY' AND e.created_at >= date_trunc('day', now())) paid_today`),
      dailyCap: String(await this.c.int('crime_daily_payout_cap')), enabled: !!(await this.c.int('crime_enabled')),
      territories: await one(sql`SELECT count(*)::int total, count(controller_group_id)::int controlled FROM territories WHERE active`),
      races: await one(sql`SELECT count(*) FILTER (WHERE status IN ('OPEN','RUNNING'))::int open, count(*) FILTER (WHERE NOT legal)::int illegal FROM races`),
    };
  }
  catalog() {
    return Promise.all([
      this.db.selectFrom('crime_defs').selectAll().orderBy('category').orderBy('code').execute(),
      this.db.selectFrom('blackmarket_items as b').innerJoin('item_catalog as c', 'c.code', 'b.item_code').selectAll('b').select('c.name').orderBy('b.rarity').execute(),
      this.db.selectFrom('contraband_recipes').selectAll().orderBy('code').execute(),
      this.db.selectFrom('crime_npc_contacts').selectAll().orderBy('code').execute(),
    ]).then(([defs, market, recipes, contacts]) => ({ defs, market, recipes, contacts }));
  }
  /** bűncselekmény-típus hangolása (szerkezet – szakaszok/szerepek – migrációval változik; itt az egyensúly paraméterei) */
  async updateDef(u: AuthUser, code: string, d: any) {
    const reason = reasonOk(d.reason);
    const r = await this.db.selectFrom('crime_defs').selectAll().where('code', '=', String(code).toUpperCase()).executeTakeFirst();
    if (!r) throw notFound('DEF_NOT_FOUND', 'Nincs ilyen bűncselekmény-típus.');
    const set: any = { updated_at: new Date() };
    if (d.active !== undefined) set.active = !!d.active;
    if (d.name !== undefined) { if (String(d.name).trim().length < 3) throw bad('BAD_NAME', 'Név: min. 3 karakter.'); set.name = String(d.name).trim().slice(0, 80); }
    if (d.description !== undefined) set.description = String(d.description).trim().slice(0, 500);
    if (d.minParticipants !== undefined) set.min_participants = intIn(d.minParticipants, 1, 12, 'Min. létszám');
    if (d.maxParticipants !== undefined) set.max_participants = intIn(d.maxParticipants, 1, 12, 'Max. létszám');
    if ((set.min_participants ?? r.min_participants) > (set.max_participants ?? r.max_participants)) throw bad('BAD_VALUE', 'A min. létszám nem lehet nagyobb a maximálisnál.');
    if (d.difficulty !== undefined) set.difficulty = intIn(d.difficulty, 1, 5, 'Nehézség');
    if (d.risk !== undefined) set.risk = intIn(d.risk, 1, 5, 'Kockázat');
    if (d.cooldownS !== undefined) set.cooldown_s = intIn(d.cooldownS, 0, 7 * 86400, 'Újrapróbálási idő');
    if (d.locationCooldownS !== undefined) set.location_cooldown_s = intIn(d.locationCooldownS, 0, 7 * 86400, 'Helyszíni várakozás');
    if (d.dailyLocationCap !== undefined) set.daily_location_cap = intIn(d.dailyLocationCap, 1, 100, 'Napi helyszíni keret');
    if (d.timeLimitS !== undefined) set.time_limit_s = intIn(d.timeLimitS, 30, 7200, 'Időkorlát');
    if (d.reward !== undefined) {
      const w = d.reward; const n = (x: any) => Number.isSafeInteger(x) && x >= 0;
      if (typeof w !== 'object' || !n(w.cashMin ?? 0) || !n(w.cashMax ?? 0) || (w.cashMax ?? 0) < (w.cashMin ?? 0) || (w.cashMax ?? 0) > 50_000_000) throw bad('BAD_REWARD', 'Jutalom: 0 ≤ cashMin ≤ cashMax ≤ 50 000 000 NFt.');
      set.reward = JSON.stringify({ ...r.reward, ...w });
    }
    if (d.policeAlert !== undefined) {
      const a = d.policeAlert; intIn(a.chance, 0, 100, 'Riasztási esély'); intIn(a.delayS, 0, 3600, 'Riasztási késleltetés'); intIn(a.priority, 1, 5, 'Prioritás');
      set.police_alert = JSON.stringify({ chance: a.chance, delayS: a.delayS, priority: a.priority });
    }
    await this.db.updateTable('crime_defs').set(set).where('code', '=', r.code).execute();
    await this.c.log('crime.def.update', u.id, 'crime_def', r.code, { reason, changes: Object.keys(set).filter((k) => k !== 'updated_at') });
    return { ok: true };
  }
  async updateMarket(u: AuthUser, code: string, d: any) {
    const reason = reasonOk(d.reason);
    const r = await this.db.selectFrom('blackmarket_items').selectAll().where('item_code', '=', String(code).toUpperCase()).executeTakeFirst();
    if (!r) throw notFound('ITEM_NOT_FOUND', 'Nincs ilyen piaci tétel.');
    const set: any = {};
    for (const [k, col, lo, hi] of [['basePrice', 'base_price', 1, 1e9], ['minPrice', 'min_price', 1, 1e9], ['maxPrice', 'max_price', 1, 1e9], ['stock', 'stock', 0, 100000], ['maxStock', 'max_stock', 0, 100000],
      ['restockPerDay', 'restock_per_day', 0, 10000], ['minRep', 'min_rep', 0, 10000], ['buybackPct', 'buyback_pct', 0, 100], ['riskPct', 'risk_pct', 0, 100]] as const)
      if (d[k] !== undefined) set[col] = intIn(d[k], lo, hi, k);
    if (d.active !== undefined) set.active = !!d.active;
    if (d.groupOnly !== undefined) set.group_only = !!d.groupOnly;
    const minP = set.min_price ?? Number(r.min_price), maxP = set.max_price ?? Number(r.max_price);
    if (maxP < minP) throw bad('BAD_PRICE', 'A maximális ár nem lehet kisebb a minimálisnál.');
    await this.db.updateTable('blackmarket_items').set(set).where('item_code', '=', r.item_code).execute();
    await this.c.log('crime.market.update', u.id, 'blackmarket_item', r.item_code, { reason, changes: set });
    return { ok: true };
  }
  async updateRecipe(u: AuthUser, code: string, d: any) {
    const reason = reasonOk(d.reason);
    const r = await this.db.selectFrom('contraband_recipes').select('code').where('code', '=', String(code).toUpperCase()).executeTakeFirst();
    if (!r) throw notFound('RECIPE_NOT_FOUND', 'Nincs ilyen ciklus.');
    const set: any = {};
    if (d.active !== undefined) set.active = !!d.active;
    if (d.cycleS !== undefined) set.cycle_s = intIn(d.cycleS, 60, 86400, 'Ciklusidő');
    if (d.outputQty !== undefined) set.output_qty = intIn(d.outputQty, 1, 1000, 'Kimenet');
    if (d.minGroupLevel !== undefined) set.min_group_level = intIn(d.minGroupLevel, 1, 10, 'Csoportszint');
    await this.db.updateTable('contraband_recipes').set(set).where('code', '=', r.code).execute();
    await this.c.log('crime.recipe.update', u.id, 'contraband_recipe', r.code, { reason, changes: set });
    return { ok: true };
  }
  async updateContact(u: AuthUser, code: string, d: any) {
    const reason = reasonOk(d.reason);
    const r = await this.db.selectFrom('crime_npc_contacts').select('code').where('code', '=', String(code).toUpperCase()).executeTakeFirst();
    if (!r) throw notFound('CONTACT_NOT_FOUND', 'Nincs ilyen kapcsolat.');
    const set: any = {};
    if (d.active !== undefined) set.active = !!d.active;
    if (d.unlockCost !== undefined) { if (!/^\d{1,10}$/.test(String(d.unlockCost))) throw bad('BAD_VALUE', 'Nemnegatív egész NFt.'); set.unlock_cost = String(d.unlockCost); }
    if (d.minGroupLevel !== undefined) set.min_group_level = intIn(d.minGroupLevel, 1, 10, 'Csoportszint');
    await this.db.updateTable('crime_npc_contacts').set(set).where('code', '=', r.code).execute();
    await this.c.log('crime.contact.update', u.id, 'crime_contact', r.code, { reason, changes: set });
    return { ok: true };
  }
  /** bizonyíték-audit: tulajdonosi, indoklással – a felfedetlen tények is látszanak (moderáció / visszaélés-vizsgálat) */
  async evidenceAudit(u: AuthUser, reason: string) {
    reasonOk(reason);
    const rows = (await sql<any>`SELECT ce.public_id, ce.source, ce.kind, ce.status, ce.quality, ce.created_at, ce.retention_until, r.public_id AS run, l.name AS location,
        (SELECT count(*)::int FROM crime_evidence_facts f WHERE f.evidence_id = ce.id) AS facts, (SELECT count(*)::int FROM crime_evidence_log g WHERE g.evidence_id = ce.id) AS log_entries
      FROM crime_evidence ce LEFT JOIN crime_runs r ON r.id = ce.run_id LEFT JOIN map_locations l ON l.id = ce.location_id ORDER BY ce.created_at DESC LIMIT 200`.execute(this.db)).rows;
    await this.c.log('crime.evidence.owner_audit', u.id, 'crime_evidence', '*', { reason: String(reason).trim() });
    return { items: rows };
  }
  async runsAudit(u: AuthUser, reason: string) {
    reasonOk(reason);
    const rows = (await sql<any>`SELECT r.public_id, r.def_code, r.state, r.created_at, r.finished_at, r.outcome, c.public_id AS leader, g.public_id AS grp, l.name AS location
      FROM crime_runs r JOIN characters c ON c.id = r.leader_character_id LEFT JOIN crime_groups g ON g.id = r.group_id LEFT JOIN map_locations l ON l.id = r.location_id ORDER BY r.created_at DESC LIMIT 200`.execute(this.db)).rows;
    await this.c.log('crime.runs.owner_audit', u.id, 'crime_run', '*', { reason: String(reason).trim() });
    return { items: rows };
  }
}
