import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { UwCore } from './uw.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, notFound } from '../common/errors';

/**
 * CORE 7.1 – gazdasági és RP-egyensúly: auditált kibocsátás, legális–illegális összehasonlítás, inflációs pillanatképek,
 * pénzügyi visszaélés-felderítés, bűnözési statisztika, beragadt futások, helyszínek, küldetéstípus-másolás.
 * Minden kimutatás a főkönyvből és a kibocsátási naplóból számol – becsült szám nincs benne.
 */
const LEGAL = ['PAYROLL', 'STATE_SALARY', 'SALE', 'RETAIL', 'WHOLESALE', 'SHIPPING_PAYOUT', 'PRISON_WAGE', 'INSURANCE_CLAIM'];
const ILLEGAL = ['CRIME_PAYOUT', 'ILLEGAL_SALE', 'TERRITORY_REWARD', 'RACE_PRIZE'];
const reasonOk = (r: any) => { if (!r || String(r).trim().length < 10) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).'); return String(r).trim(); };

@Injectable()
export class UwEconomyService {
  constructor(private c: UwCore) {}
  private get db() { return this.c.db; }

  /** kibocsátás forrásonként és naponként (pénz + tárgy), a keretek kihasználtságával */
  async emissions(days = 30) {
    days = Math.max(1, Math.min(365, days));
    const byDay = (await sql<any>`SELECT day::text, source, COALESCE(sum(amount),0)::text amount, COALESCE(sum(item_qty),0)::int items FROM uw_emissions WHERE day > current_date - ${days}::int GROUP BY 1,2 ORDER BY 1,2`.execute(this.db)).rows;
    const byModule = (await sql<any>`SELECT module_id, source, COALESCE(sum(amount),0)::text amount, COALESCE(sum(item_qty),0)::int items, count(*)::int n FROM uw_emissions WHERE day > current_date - ${days}::int GROUP BY 1,2 ORDER BY 1,2`.execute(this.db)).rows;
    const items = (await sql<any>`SELECT item_code, source, sum(item_qty)::int qty FROM uw_emissions WHERE item_code IS NOT NULL AND day > current_date - ${days}::int GROUP BY 1,2 ORDER BY 3 DESC`.execute(this.db)).rows;
    const counters = (await sql<any>`SELECT day::text, total::text FROM uw_emission_days WHERE day > current_date - ${days}::int ORDER BY day`.execute(this.db)).rows;
    // ellenőrzés: minden pénzbeli kibocsátás mögött ugyanakkora főkönyvi tétel áll (dokumentált könyvelési forrás)
    const unbacked = (await sql<any>`SELECT count(*)::int n FROM uw_emissions x WHERE x.amount > 0 AND (x.entry_id IS NULL OR NOT EXISTS (SELECT 1 FROM journal_entries e WHERE e.id = x.entry_id))`.execute(this.db)).rows[0].n;
    return { days, caps: { daily: String(await this.c.int('crime_daily_payout_cap')), weekly: String(await this.c.int('crime_weekly_payout_cap')), charDaily: String(await this.c.int('crime_char_daily_cap')), charWeekly: String(await this.c.int('crime_char_weekly_cap')) },
      byDay, byModule, items, counters, unbackedMoneyEmissions: unbacked };
  }
  /** legális és illegális jövedelem összehasonlítása: karakterenkénti átlag és órabér (munkaórák a műszakokból, bűnözési órák az akciók hosszából) */
  async compare(days = 30) {
    days = Math.max(1, Math.min(365, days));
    const sums = async (types: string[]) => (await sql<any>`SELECT e.type, COALESCE(sum(p.amount),0)::text amount, count(DISTINCT a.owner_id)::int earners FROM postings p JOIN journal_entries e ON e.id = p.entry_id
      JOIN ledger_accounts a ON a.id = p.account_id WHERE a.owner_type = 'CHARACTER' AND p.amount > 0 AND e.type = ANY(${types}::text[]) AND e.created_at > now() - make_interval(days => ${days}) GROUP BY e.type`.execute(this.db)).rows;
    const legal = await sums(LEGAL), illegal = await sums(ILLEGAL);
    const workH = Number((await sql<any>`SELECT COALESCE(sum(minutes),0)::numeric / 60 h FROM work_shifts WHERE ended_at > now() - make_interval(days => ${days})`.execute(this.db)).rows[0].h);
    const prisonH = Number((await sql<any>`SELECT COALESCE(sum(minutes),0)::numeric / 60 h FROM prison_work WHERE created_at > now() - make_interval(days => ${days})`.execute(this.db)).rows[0].h);
    const crimeH = Number((await sql<any>`SELECT COALESCE(sum(EXTRACT(epoch FROM (r.finished_at - r.started_at)) * (SELECT count(*) FROM crime_run_participants p WHERE p.run_id = r.id AND p.status = 'JOINED')),0) / 3600 h
      FROM crime_runs r WHERE r.started_at IS NOT NULL AND r.finished_at > now() - make_interval(days => ${days})`.execute(this.db)).rows[0].h);
    const tot = (rows: any[], types: string[]) => rows.filter((r) => types.includes(r.type)).reduce((s, r) => s + BigInt(r.amount), 0n);
    const wages = tot(legal, ['PAYROLL', 'STATE_SALARY']), crime = tot(illegal, ['CRIME_PAYOUT']), prisonW = tot(legal, ['PRISON_WAGE']);
    // a bűnözés „költsége”: elkobzás + bírság + a börtönben töltött idő (játékidő-veszteség)
    const confiscated = BigInt((await sql<any>`SELECT COALESCE(sum(p.amount),0)::text s FROM postings p JOIN journal_entries e ON e.id = p.entry_id JOIN ledger_accounts a ON a.id = p.account_id WHERE e.type = 'CONFISCATION' AND a.kind = 'TREASURY' AND e.created_at > now() - make_interval(days => ${days})`.execute(this.db)).rows[0].s);
    const jailH = Number((await sql<any>`SELECT COALESCE(sum(served_minutes),0)::numeric / 60 h FROM inmates WHERE admitted_at > now() - make_interval(days => ${days})`.execute(this.db)).rows[0].h);
    const rate = (sum: bigint, h: number) => (h > 0 ? Math.round(Number(sum) / h) : null);
    return { days, legal, illegal, hours: { legalWork: +workH.toFixed(1), prisonWork: +prisonH.toFixed(1), crime: +crimeH.toFixed(1), jail: +jailH.toFixed(1) },
      hourly: { legalWage: rate(wages, workH), crimeGross: rate(crime, crimeH), crimeNetOfConfiscation: rate(crime - confiscated, crimeH + jailH), prisonWage: rate(prisonW, prisonH) },
      confiscated: confiscated.toString(),
      note: 'A bűnözési órabér az akciók tényleges (szerveroldali) hosszából, résztvevőnként számolva; a nettó érték az elkobzást és a börtönben töltött időt is figyelembe veszi.' };
  }
  /** napi gazdasági pillanatkép (inflációs hatásvizsgálat): pénzmennyiség, kibocsátás / elvonás, árindexek – idempotens naponta */
  async snapshot(day?: string) {
    const d = day || this.c.gameDay();
    const q = async (s: any) => (await s.execute(this.db)).rows[0];
    const m = await q(sql`SELECT COALESCE(sum(balance) FILTER (WHERE owner_type='CHARACTER' AND kind <> 'DIRTY_CASH'),0)::text players, COALESCE(sum(balance) FILTER (WHERE owner_type='BUSINESS'),0)::text businesses,
      COALESCE(sum(balance) FILTER (WHERE owner_type='CRIME_GROUP'),0)::text groups, COALESCE(sum(balance) FILTER (WHERE kind='DIRTY_CASH'),0)::text dirty FROM ledger_accounts`);
    // kibocsátás: rendszer-/állami számláról játékos-, cég- vagy csoportszámlára aznap; elvonás: fordítva
    const flow = await q(sql`WITH x AS (SELECT e.id, sum(p.amount) FILTER (WHERE a.owner_type IN ('STATE','SYSTEM','INSTITUTION','BANK')) sys FROM journal_entries e JOIN postings p ON p.entry_id = e.id JOIN ledger_accounts a ON a.id = p.account_id
        WHERE (e.created_at AT TIME ZONE 'Europe/Budapest')::date = ${d}::date AND e.type <> 'MINT' GROUP BY e.id)
      SELECT COALESCE(sum(-sys) FILTER (WHERE sys < 0),0)::text emitted, COALESCE(sum(sys) FILTER (WHERE sys > 0),0)::text sunk FROM x`);
    const shop = Number((await q(sql`SELECT COALESCE(avg(p.price::numeric / NULLIF(i.base_price,0)),1) v FROM shop_prices p JOIN item_catalog i ON i.code = p.item_code WHERE p.active`)).v);
    const sens = await this.c.int('blackmarket_price_sensitivity');
    const bm = (await this.db.selectFrom('blackmarket_items').selectAll().where('active', '=', true).execute()).map((i: any) => { const sc = i.max_stock > 0 ? 1 + 0.5 * (1 - i.stock / i.max_stock) : 1; return Math.min(Number(i.max_price), Math.max(Number(i.min_price), Number(i.base_price) * sc * (1 + (sens / 100) * Number(i.demand)))) / Number(i.base_price); });
    const bmIdx = bm.length ? bm.reduce((a: number, b: number) => a + b, 0) / bm.length : 1;
    const raw = await this.db.selectFrom('npc_sources').select(['code', 'unit_price']).where('active', '=', true).execute().catch(() => [] as any[]);
    const row = { day: d, money_players: m.players, money_businesses: m.businesses, money_groups: m.groups, dirty_money: m.dirty, emitted: flow.emitted, sunk: flow.sunk,
      shop_price_index: shop.toFixed(4), bm_price_index: bmIdx.toFixed(4), data: JSON.stringify({ raw: Object.fromEntries(raw.map((r: any) => [r.code, String(r.unit_price)])) }) };
    await this.db.insertInto('economy_daily_snapshots').values(row as any).onConflict((oc: any) => oc.column('day').doUpdateSet({ ...row, created_at: new Date() } as any)).execute();
    return row;
  }
  async inflation(days = 30) {
    const rows = (await sql<any>`SELECT day::text, money_players::text, money_businesses::text, money_groups::text, dirty_money::text, emitted::text, sunk::text, shop_price_index::float, bm_price_index::float, data
      FROM economy_daily_snapshots WHERE day > current_date - ${Math.max(1, Math.min(365, days))}::int ORDER BY day`.execute(this.db)).rows;
    if (rows.length >= 2) {
      const a = rows[0], b = rows[rows.length - 1], M = (r: any) => BigInt(r.money_players) + BigInt(r.money_businesses) + BigInt(r.money_groups) + BigInt(r.dirty_money);
      const rawIdx = (r: any) => { const ks = Object.keys(a.data?.raw || {}); if (!ks.length) return 1; return ks.reduce((s, k) => s + Number(r.data?.raw?.[k] || a.data.raw[k]) / Number(a.data.raw[k]), 0) / ks.length; };
      return { items: rows, summary: { from: a.day, to: b.day, moneySupplyChangePct: +(Number((M(b) - M(a)) * 10000n / (M(a) || 1n)) / 100).toFixed(2), shopPriceChangePct: +((b.shop_price_index / a.shop_price_index - 1) * 100).toFixed(2),
        blackmarketPriceChangePct: +((b.bm_price_index / a.bm_price_index - 1) * 100).toFixed(2), rawMaterialPriceChangePct: +((rawIdx(b) - 1) * 100).toFixed(2) } };
    }
    return { items: rows, summary: null };
  }
  /** pénzügyi visszaélések: keretet elérő karakterek, ismételt farmolás, ugyanazon felhasználó több karaktere egy csoportban, gyors tisztázatlan pénzmozgás – indoklással */
  async abuse(u: AuthUser, reason: string) {
    reasonOk(reason);
    const capHit = (await sql<any>`SELECT c.public_id, x.day::text, sum(x.amount)::text amount FROM uw_emissions x JOIN characters c ON c.id = x.character_id WHERE x.day > current_date - 7 AND x.source IN ('CRIME_PAYOUT','MARKET_BUYBACK')
      GROUP BY 1,2 HAVING sum(x.amount) >= ${await this.c.int('crime_char_daily_cap')} * 0.9 ORDER BY 3 DESC LIMIT 100`.execute(this.db)).rows;
    const repeat = (await sql<any>`SELECT c.public_id, r.def_code, count(*)::int n FROM crime_runs r JOIN characters c ON c.id = r.leader_character_id WHERE r.started_at > now() - interval '24 hours' GROUP BY 1,2 HAVING count(*) >= 5 ORDER BY 3 DESC LIMIT 100`.execute(this.db)).rows;
    const multi = (await sql<any>`SELECT g.public_id AS grp, u.username, count(*)::int characters FROM crime_group_members m JOIN crime_groups g ON g.id = m.group_id JOIN characters c ON c.id = m.character_id JOIN users u ON u.id = c.user_id
      WHERE m.status = 'ACTIVE' GROUP BY 1,2 HAVING count(*) > 1`.execute(this.db)).rows;
    const churn = (await sql<any>`SELECT c.public_id, count(*)::int moves, COALESCE(sum(p.amount) FILTER (WHERE p.amount > 0),0)::text volume FROM postings p JOIN journal_entries e ON e.id = p.entry_id JOIN ledger_accounts a ON a.id = p.account_id
      JOIN characters c ON c.id = a.owner_id WHERE a.kind = 'DIRTY_CASH' AND a.owner_type = 'CHARACTER' AND e.type IN ('GROUP_DEPOSIT','GROUP_WITHDRAW','LAUNDERING') AND e.created_at > now() - interval '24 hours' GROUP BY 1 HAVING count(*) >= 10 ORDER BY 2 DESC LIMIT 100`.execute(this.db)).rows;
    await this.c.log('crime.abuse.owner_view', u.id, 'economy', 'abuse', { reason: reason.trim() });
    return { capHits: capHit, repeatedRuns: repeat, sameUserInGroup: multi, dirtyMoneyChurn: churn };
  }
  /** bűnözési statisztika típusonként */
  async stats(days = 30) {
    const r = (await sql<any>`SELECT r.def_code, d.name, d.module_id, count(*)::int runs, count(*) FILTER (WHERE r.state='SUCCEEDED')::int ok, count(*) FILTER (WHERE r.state='FAILED')::int failed,
        count(*) FILTER (WHERE r.state IN ('ABORTED','EXPIRED'))::int aborted, COALESCE(round(avg(EXTRACT(epoch FROM (r.finished_at - r.started_at))) FILTER (WHERE r.started_at IS NOT NULL)),0)::int avg_s,
        COALESCE(sum((r.outcome->>'cash')::bigint),0)::text cash, count(*) FILTER (WHERE r.alert_call_id IS NOT NULL)::int alerts,
        (SELECT count(*)::int FROM crime_evidence e JOIN crime_runs r2 ON r2.id = e.run_id WHERE r2.def_code = r.def_code AND r2.created_at > now() - make_interval(days => ${days})) evidence
      FROM crime_runs r JOIN crime_defs d ON d.code = r.def_code WHERE r.created_at > now() - make_interval(days => ${days}) GROUP BY r.def_code, d.name, d.module_id ORDER BY runs DESC`.execute(this.db)).rows;
    return { days, items: r };
  }
  /** bűnözési események állapota (beragadt / hibás futások kiemelve) */
  async runs(state?: string) {
    const rows = (await sql<any>`SELECT r.public_id, r.def_code, d.module_id, r.state, r.stage_index, r.created_at, r.started_at, r.deadline_at, r.finished_at, m.status AS module_status,
        (r.state = 'ACTIVE' AND r.deadline_at < now()) OR (r.state = 'PLANNING' AND r.created_at < now() - interval '30 minutes') OR (r.state IN ('PLANNING','ACTIVE') AND m.status <> 'ACTIVE') AS stuck,
        (SELECT count(*)::int FROM crime_run_participants p WHERE p.run_id = r.id AND p.status = 'JOINED') AS participants
      FROM crime_runs r JOIN crime_defs d ON d.code = r.def_code JOIN sdk_modules m ON m.id = d.module_id
      WHERE (${state || null}::text IS NULL AND (r.state IN ('PLANNING','ACTIVE') OR r.finished_at > now() - interval '24 hours')) OR r.state = ${state || ''} ORDER BY r.created_at DESC LIMIT 300`.execute(this.db)).rows;
    return { items: rows };
  }
  /** bűnözési események helyszínei: tulajdonosi tiltás / engedélyezés helyszínenként */
  async locations() {
    const types = (await sql<any>`SELECT DISTINCT jsonb_array_elements_text(prerequisites->'locationTypes') t FROM crime_defs WHERE active`.execute(this.db)).rows.map((x: any) => x.t);
    const rows = await this.db.selectFrom('map_locations').select(['public_id', 'name', 'type', 'district', 'status', 'metadata']).where('type', 'in', types.length ? types : ['-']).where('deleted_at', 'is', null).orderBy('type').orderBy('name').limit(1000).execute();
    return { types, items: rows.map((r: any) => ({ id: r.public_id, name: r.name, type: r.type, district: r.district, status: r.status, crimeDisabled: !!r.metadata?.crimeDisabled })) };
  }
  async setLocation(u: AuthUser, ref: string, d: { crimeDisabled: boolean; reason: string }) {
    const reason = reasonOk(d.reason);
    const l = await this.c.location(this.db, ref);
    await this.db.updateTable('map_locations').set({ metadata: JSON.stringify({ ...(l.metadata || {}), crimeDisabled: !!d.crimeDisabled }) } as any).where('id', '=', l.id).execute();
    await this.c.log('crime.location.set', u.id, 'location', l.public_id, { crimeDisabled: !!d.crimeDisabled, reason });
    return { ok: true };
  }
  /** új virtuális küldetéstípus egy meglévő másolataként (inaktívan jön létre; utána szerkeszthető és bekapcsolható) */
  async cloneDef(u: AuthUser, code: string, d: { code: string; name: string; reason: string }) {
    const reason = reasonOk(d.reason);
    const nc = String(d.code || '').toUpperCase();
    if (!/^[A-Z][A-Z0-9_]{2,39}$/.test(nc)) throw bad('BAD_CODE', 'Kód: 3–40 nagybetű, szám, aláhúzás.');
    if (!d.name || d.name.trim().length < 3) throw bad('BAD_NAME', 'Név: min. 3 karakter.');
    const src = await this.db.selectFrom('crime_defs').selectAll().where('code', '=', String(code).toUpperCase()).executeTakeFirst();
    if (!src) throw notFound('DEF_NOT_FOUND', 'Nincs ilyen típus.');
    try {
      await this.db.insertInto('crime_defs').values({ ...src, code: nc, name: d.name.trim().slice(0, 80), active: false, updated_at: new Date(),
        roles: JSON.stringify(src.roles), stages: JSON.stringify(src.stages), prerequisites: JSON.stringify(src.prerequisites), reward: JSON.stringify(src.reward), evidence: JSON.stringify(src.evidence), police_alert: JSON.stringify(src.police_alert) } as any).execute();
    } catch (e: any) { if (e?.code === '23505') throw conflict('CODE_TAKEN', 'Ez a kód már létezik.'); throw e; }
    await this.c.log('crime.def.clone', u.id, 'crime_def', nc, { from: src.code, reason });
    return { ok: true, code: nc, active: false };
  }
}
