import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BizCore } from './core';
import { GovService } from './gov.service';

const NA = (reason: string, extra: any = {}) => ({ available: false, status: 'ELÉGTELEN ADAT', reason, ...extra });

/**
 * Dinamikus gazdasági statisztikák TÉNYLEGES, teljesült ügyletekből (trade_events, payslips, főkönyv).
 * Ha egy mutatóhoz nincs elég ügylet, a mutató „elégtelen adat” állapotú – becslést nem adunk.
 * A pénzmennyiség növekedése külön mutató, nem keverjük az árindexszel.
 */
@Injectable()
export class StatsService {
  constructor(private k: BizCore, private gov: GovService) {}
  private get db() { return this.k.db; }

  /** Fogyasztói árindex: termékenkénti átlagár (mennyiséggel súlyozva) a mostani és az előző időszakban; a bázisidőszaki kiadások arányában súlyozott láncindex. */
  async cpi(days = 30) {
    const min = await this.k.settings.int('cpi_min_transactions');
    const r = await sql<any>`SELECT item_code,
        SUM(total) FILTER (WHERE created_at > now() - make_interval(days => ${days}))::text AS cur_total, SUM(quantity) FILTER (WHERE created_at > now() - make_interval(days => ${days}))::text AS cur_qty,
        COUNT(*) FILTER (WHERE created_at > now() - make_interval(days => ${days}))::int AS cur_n,
        SUM(total) FILTER (WHERE created_at <= now() - make_interval(days => ${days}) AND created_at > now() - make_interval(days => ${days * 2}))::text AS base_total,
        SUM(quantity) FILTER (WHERE created_at <= now() - make_interval(days => ${days}) AND created_at > now() - make_interval(days => ${days * 2}))::text AS base_qty,
        COUNT(*) FILTER (WHERE created_at <= now() - make_interval(days => ${days}) AND created_at > now() - make_interval(days => ${days * 2}))::int AS base_n
      FROM trade_events WHERE kind IN ('RETAIL','MARKET_ITEM') AND item_code IS NOT NULL AND created_at > now() - make_interval(days => ${days * 2}) GROUP BY item_code`.execute(this.db);
    const names = new Map((await this.db.selectFrom('item_catalog').select(['code', 'name']).execute()).map((x) => [x.code, x.name]));
    const items = r.rows.map((x: any) => ({ item: x.item_code, name: names.get(x.item_code), curN: x.cur_n, baseN: x.base_n,
      curAvg: x.cur_qty && +x.cur_qty > 0 ? Number(x.cur_total) / Number(x.cur_qty) : null, baseAvg: x.base_qty && +x.base_qty > 0 ? Number(x.base_total) / Number(x.base_qty) : null, baseSpend: Number(x.base_total || 0) }));
    const ok = items.filter((i) => i.curN >= min && i.baseN >= min && i.curAvg && i.baseAvg);
    const levels = items.filter((i) => i.curN > 0).map((i) => ({ item: i.item, name: i.name, avgPrice: Math.round(i.curAvg!), transactions: i.curN }));
    if (ok.length < 3) return NA(`Legalább 3 termékből kell termékenként ${min}-${min} ügylet mindkét ${days} napos időszakban (jelenleg ${ok.length} termék felel meg).`, { periodDays: days, qualifyingItems: ok.length, priceLevels: levels });
    const W = ok.reduce((s, i) => s + i.baseSpend, 0) || 1;
    const index = ok.reduce((s, i) => s + (i.baseSpend / W) * (i.curAvg! / i.baseAvg!), 0);
    return { available: true, periodDays: days, index: Math.round(index * 10000) / 100, inflationPercent: Math.round((index - 1) * 10000) / 100, basket: ok.map((i) => ({ item: i.item, name: i.name, base: Math.round(i.baseAvg!), current: Math.round(i.curAvg!),
      changePercent: Math.round((i.curAvg! / i.baseAvg! - 1) * 10000) / 100, weight: Math.round((i.baseSpend / W) * 1000) / 10 })), priceLevels: levels };
  }
  async wages(days = 30) {
    const r = (await sql<any>`SELECT COUNT(*)::int AS n, COALESCE(SUM(gross),0)::text AS gross, COALESCE(SUM(net),0)::text AS net, COALESCE(SUM(minutes),0)::bigint::text AS minutes, COUNT(DISTINCT character_id)::int AS workers
      FROM payslips WHERE created_at > now() - make_interval(days => ${days})`.execute(this.db)).rows[0];
    if (r.n < 3) return NA('Legalább 3 bérjegyzék kell az átlagbérhez.', { payslips: r.n });
    const hourly = +r.minutes > 0 ? Math.round((Number(r.gross) * 60) / Number(r.minutes)) : null;
    return { available: true, periodDays: days, payslips: r.n, workers: r.workers, avgGrossPerPayslip: Math.round(Number(r.gross) / r.n), avgGrossHourly: hourly, totalGross: r.gross, totalNet: r.net };
  }
  async unemployment() {
    const r = (await sql<any>`SELECT COUNT(*)::int AS active, COUNT(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM employment_contracts e WHERE e.character_id=c.id AND e.status='ACTIVE'))::int AS unemployed FROM characters c WHERE c.status='ACTIVE'`.execute(this.db)).rows[0];
    if (r.active === 0) return NA('Nincs aktív karakter.');
    return { available: true, activeCharacters: r.active, unemployed: r.unemployed, employed: r.active - r.unemployed, ratePercent: Math.round((r.unemployed / r.active) * 1000) / 10 };
  }
  async propertyIndex(days = 90) {
    const r = await sql<any>`SELECT category, COUNT(*)::int AS n, (SUM(total)::numeric / NULLIF(SUM(quantity),0))::float AS per_m2 FROM trade_events WHERE kind IN ('MARKET_PROPERTY','STATE_PROPERTY') AND created_at > now() - make_interval(days => ${days}) GROUP BY category`.execute(this.db);
    const n = r.rows.reduce((s: number, x: any) => s + x.n, 0);
    if (n < 3) return NA('Legalább 3 ingatlan-adásvétel kell.', { sales: n });
    const all = (await sql<any>`SELECT (SUM(total)::numeric / NULLIF(SUM(quantity),0))::float AS per_m2 FROM trade_events WHERE kind IN ('MARKET_PROPERTY','STATE_PROPERTY') AND created_at > now() - make_interval(days => ${days})`.execute(this.db)).rows[0];
    return { available: true, periodDays: days, sales: n, avgPricePerM2: Math.round(all.per_m2), byKind: r.rows.map((x: any) => ({ kind: x.category, sales: x.n, perM2: Math.round(x.per_m2) })) };
  }
  async vehicleIndex(days = 90) {
    const r = (await sql<any>`SELECT COUNT(*)::int AS n, AVG(t.unit_price::numeric / m.price)::float AS ratio FROM trade_events t JOIN vehicle_models m ON m.code=t.item_code WHERE t.kind='MARKET_VEHICLE' AND t.created_at > now() - make_interval(days => ${days})`.execute(this.db)).rows[0];
    if (r.n < 3) return NA('Legalább 3 használtautó-adásvétel kell.', { sales: r.n });
    return { available: true, periodDays: days, sales: r.n, index: Math.round(r.ratio * 10000) / 100, note: 'Használt járművek átlagos ára az új (katalógus-) ár százalékában.' };
  }
  async supplyDemand() {
    const npc = await this.db.selectFrom('npc_sources as s').innerJoin('item_catalog as i', 'i.code', 's.item_code').select(['s.code', 's.name', 'i.name as item', 's.unit_price', 's.base_price', 's.daily_limit', 's.sold_today', 's.available']).where('s.active', '=', true).execute();
    const retail = await sql<any>`SELECT s.item_code, i.name, COALESCE(SUM(s.quantity),0)::text AS stock,
        (SELECT COALESCE(SUM(t.quantity),0) FROM trade_events t WHERE t.item_code=s.item_code AND t.kind='RETAIL' AND t.created_at > now() - interval '7 days')::text AS sold7
      FROM stock s JOIN business_sites b ON b.id=s.site_id JOIN item_catalog i ON i.code=s.item_code WHERE b.kind='SHOP' GROUP BY s.item_code, i.name ORDER BY i.name`.execute(this.db);
    return { npcSources: npc.map((x) => ({ ...x, utilizationPercent: +x.daily_limit ? Math.round((+x.sold_today / +x.daily_limit) * 1000) / 10 : null, priceVsBasePercent: Math.round((+x.unit_price / +x.base_price) * 1000) / 10 })),
      retail: retail.rows.map((x: any) => ({ ...x, daysOfStock: +x.sold7 > 0 ? Math.round((+x.stock / (+x.sold7 / 7)) * 10) / 10 : null })) };
  }
  async businessStats() {
    const r = (await sql<any>`SELECT COUNT(*) FILTER (WHERE status='ACTIVE')::int AS active, COUNT(*) FILTER (WHERE status='DISSOLVED')::int AS dissolved,
        COUNT(*) FILTER (WHERE status='ACTIVE' AND legal_form='EV')::int AS ev, COUNT(*) FILTER (WHERE status='ACTIVE' AND legal_form='KFT')::int AS kft,
        COUNT(*) FILTER (WHERE status='ACTIVE' AND legal_form='BT')::int AS bt, COUNT(*) FILTER (WHERE status='ACTIVE' AND legal_form='ZRT')::int AS zrt FROM businesses`.execute(this.db)).rows[0];
    const emp = (await sql<any>`SELECT COUNT(*)::int AS n FROM employment_contracts WHERE status='ACTIVE' AND business_id IS NOT NULL`.execute(this.db)).rows[0].n;
    const state = (await sql<any>`SELECT COUNT(*)::int AS n FROM employment_contracts WHERE status='ACTIVE' AND business_id IS NULL`.execute(this.db)).rows[0].n;
    const rev = (await sql<any>`SELECT COALESCE(SUM(p.amount),0)::text AS r FROM postings p JOIN journal_entries e ON e.id=p.entry_id JOIN ledger_accounts a ON a.id=p.account_id
      WHERE a.owner_type='BUSINESS' AND p.amount>0 AND e.type IN ('RETAIL','SHIPPING_PAYOUT','PROCUREMENT') AND e.created_at > now() - interval '30 days'`.execute(this.db)).rows[0].r;
    const deposits = (await sql<any>`SELECT COALESCE(SUM(balance),0)::text AS b FROM ledger_accounts WHERE owner_type='BUSINESS'`.execute(this.db)).rows[0].b;
    return { ...r, privateEmployees: emp, stateEmployees: state, revenue30d: rev, businessDeposits: deposits,
      production30d: (await sql<any>`SELECT COUNT(*)::int AS n FROM production_orders WHERE started_at > now() - interval '30 days'`.execute(this.db)).rows[0].n,
      shipments30d: (await sql<any>`SELECT COUNT(*) FILTER (WHERE status='RECEIVED')::int AS ok, COUNT(*) FILTER (WHERE status IN ('FAILED','CANCELLED'))::int AS failed FROM shipments WHERE created_at > now() - interval '30 days'`.execute(this.db)).rows[0] };
  }
  async moneyFlows() {
    const r = await sql<any>`SELECT e.type, COUNT(DISTINCT e.id)::int AS n, COALESCE(SUM(p.amount) FILTER (WHERE p.amount>0),0)::text AS volume FROM journal_entries e JOIN postings p ON p.entry_id=e.id
      WHERE e.created_at > now() - interval '30 days' GROUP BY e.type ORDER BY SUM(p.amount) FILTER (WHERE p.amount>0) DESC NULLS LAST`.execute(this.db);
    const m = (await sql<any>`SELECT (SELECT -balance FROM ledger_accounts WHERE kind='ISSUANCE' AND owner_id IS NULL)::text AS supply,
      (SELECT COALESCE(SUM(balance),0) FROM ledger_accounts WHERE owner_type IN ('CHARACTER','BUSINESS'))::text AS circulation,
      (SELECT COALESCE(SUM(p.amount),0) FROM postings p JOIN journal_entries e ON e.id=p.entry_id JOIN ledger_accounts a ON a.id=p.account_id WHERE a.kind='ISSUANCE' AND e.created_at > now() - interval '30 days')::text AS issued30`.execute(this.db)).rows[0];
    const snaps = await this.db.selectFrom('economy_snapshots').select(['day', 'money_supply', 'circulation']).orderBy('day', 'desc').limit(31).execute();
    const first = snaps[snaps.length - 1];
    return { moneySupply: m.supply, circulation: m.circulation, issuedLast30d: String(-BigInt(m.issued30)),
      moneySupplyGrowthPercent30d: first && BigInt(first.money_supply) > 0n ? Number(((BigInt(m.supply) - BigInt(first.money_supply)) * 10000n) / BigInt(first.money_supply)) / 100 : null,
      byType30d: r.rows };
  }
  private ovCache: { at: number; v: any } | null = null; private ovInflight: Promise<any> | null = null;
  /**
   * Az áttekintés nehéz aggregáló lekérdezés: 30 mp-ig friss. Lejárt értéknél a kérés AZONNAL a korábbi eredményt kapja,
   * az újraszámolás a háttérben fut (munkafolyamatonként egyszerre egy). Csak a legelső kérés vár a számításra.
   */
  async overview() {
    const fresh = this.ovCache && Date.now() - this.ovCache.at < 30000;
    if (!fresh && !this.ovInflight) this.ovInflight = this.computeOverview().then((v) => { this.ovCache = { at: Date.now(), v }; return v; }).finally(() => { this.ovInflight = null; });
    if (this.ovCache) { if (!fresh) this.ovInflight!.catch(() => null); return this.ovCache.v; }
    return this.ovInflight;
  }
  async computeOverview() {
    const period = new Date().toISOString().slice(0, 7);
    const [cpi, wages, unemp, prop, veh, sd, biz, money, budget] = await Promise.all([this.cpi(), this.wages(), this.unemployment(), this.propertyIndex(), this.vehicleIndex(), this.supplyDemand(), this.businessStats(), this.moneyFlows(), this.gov.budget(period)]);
    return { generatedAt: new Date(), gameTime: this.k.gameTime(), cpi, wages, unemployment: unemp, propertyIndex: prop, vehicleIndex: veh, supplyDemand: sd, businesses: biz, money, budget };
  }
  async snapshot(day: string) {
    const o = await this.computeOverview();
    await this.db.insertInto('economy_stats').values({ day, data: JSON.stringify(o) }).onConflict((oc) => oc.column('day').doUpdateSet({ data: JSON.stringify(o) })).execute();
    return { ok: true };
  }
  async history() { return { items: await this.db.selectFrom('economy_stats').select(['day', sql<any>`data->'cpi'`.as('cpi'), sql<any>`data->'unemployment'`.as('unemployment'), sql<any>`data->'money'->'moneySupply'`.as('moneySupply')]).orderBy('day', 'desc').limit(60).execute() }; }

  /** Gazdasági rendellenességek a tulajdonosnak. */
  async anomalies() {
    const neg = await sql<any>`SELECT b.public_id, b.name, a.balance::text FROM businesses b JOIN ledger_accounts a ON a.id=b.account_id WHERE b.status='ACTIVE' AND a.balance=0`.execute(this.db);
    const late = await sql<any>`SELECT l.public_id, l.missed_count, l.outstanding::text, l.status FROM loans l WHERE l.missed_count>0 AND l.status IN ('ACTIVE','DEFAULTED') ORDER BY l.missed_count DESC LIMIT 50`.execute(this.db);
    const stuck = await sql<any>`SELECT public_id, status, deadline_at FROM shipments WHERE status IN ('IN_TRANSIT','DELIVERED') AND deadline_at < now() LIMIT 50`.execute(this.db);
    const failedEv = await sql<any>`SELECT id, kind, run_at, attempts, last_error FROM scheduled_events WHERE status='FAILED' ORDER BY id DESC LIMIT 50`.execute(this.db);
    const priceJumps = await sql<any>`SELECT item_code, MIN(unit_price)::text AS min, MAX(unit_price)::text AS max, COUNT(*)::int AS n FROM trade_events WHERE kind='RETAIL' AND created_at > now() - interval '7 days'
      GROUP BY item_code HAVING MAX(unit_price) > 5 * MIN(unit_price)`.execute(this.db);
    const stockNeg = await sql<any>`SELECT site_id, item_code, quantity::text FROM stock WHERE quantity < 0`.execute(this.db);
    return { emptyBusinessAccounts: neg.rows, lateLoans: late.rows, overdueShipments: stuck.rows, failedScheduledEvents: failedEv.rows, extremePriceSpread: priceJumps.rows, negativeStock: stockNeg.rows };
  }
}
