import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { LifeCore } from '../life/life.core';
import { DispatchService } from '../state/dispatch.service';
import { config } from '../config/config';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { AuthUser } from '../common/auth.decorators';

/**
 * CORE 7.0 – NEMESIS UNDERWORLD közös mag.
 * Minden bűnözési mechanika FIKTÍV, absztrakt játékelem. A kliens soha nem dönti el egy esemény sikerét vagy jutalmát:
 * a véletlen a szerver titkos magjából (seed) származik, a fejtörők megoldását csak a szerver ismeri, a jutalmat csak a szerver számolja.
 */
export type GroupPerm = 'INVITE' | 'KICK' | 'PROMOTE' | 'TREASURY' | 'INVENTORY' | 'MISSIONS' | 'TERRITORY' | 'DIPLOMACY' | 'MANAGE' | 'LAUNDER' | 'LAB';
export const ALL_GROUP_PERMS: GroupPerm[] = ['INVITE', 'KICK', 'PROMOTE', 'TREASURY', 'INVENTORY', 'MISSIONS', 'TERRITORY', 'DIPLOMACY', 'MANAGE', 'LAUNDER', 'LAB'];
const SECRET = () => createHmac('sha256', config.jwtSecret).update('nemesis-underworld-v1').digest();

@Injectable()
export class UwCore {
  constructor(public k: LifeCore, public dispatch: DispatchService) {}
  get db() { return this.k.db; }
  tx<T>(fn: (t: any) => Promise<T>) { return this.k.dbs.tx(fn as any) as Promise<T>; }
  int(key: string) { return this.k.int(key); }
  log(action: string, actor: string | null, type: string, id: string, data: any, t?: any) { return this.k.log(action, actor, type, id, data, t); }
  nextId(prefix: string, t?: any, pad = 6) { return this.k.nextId(prefix, t, pad); }

  // ---------- szerveroldali, determinisztikus véletlen (visszajátszható, a kliens nem látja a magot) ----------
  newSeed() { return randomBytes(24).toString('hex'); }
  /** 0 ≤ x < 1, a mag és a címke függvényében */
  rand(seed: string, label: string) { const h = createHmac('sha256', SECRET()).update(`${seed}|${label}`).digest(); return h.readUInt32BE(0) / 0x100000000; }
  randInt(seed: string, label: string, min: number, max: number) { return min + Math.floor(this.rand(seed, label) * (max - min + 1)); }
  chance(seed: string, label: string, pct: number) { return this.rand(seed, label) * 100 < pct; }
  hmac(data: string) { return createHmac('sha256', SECRET()).update(data).digest('hex'); }
  safeEq(a: string, b: string) { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); }

  // ---------- absztrakt fejtörők (általános logikai / ügyességi feladványok, valós biztonsági rendszerrel semmi kapcsolat) ----------
  /** A feladvány a szerver magjából származik; a kliens csak a megoldás NÉLKÜLI részt kapja. */
  puzzle(seed: string, label: string, type: string, difficulty: number) {
    const d = Math.max(1, Math.min(5, difficulty));
    if (type === 'KODFEJTES') {                  // „mastermind”: titkos számsor, a szerver találat-visszajelzést ad
      const len = 3 + Math.floor(d / 2), digits = 6;
      const secret = Array.from({ length: len }, (_, i) => this.randInt(seed, `${label}:k${i}`, 0, digits - 1));
      return { pub: { type, length: len, symbols: digits, maxGuesses: 0, hint: 'Találd ki a számsort: a szerver megmondja, hány számjegy van jó helyen és hány rossz helyen.' }, solution: secret };
    }
    if (type === 'SORRENDBE') {                  // csempék: a „kulcsérték” (a × b mod 10, majd a betűjel) szerint növekvő sorrend
      const n = 4 + d; const tiles = Array.from({ length: n }, (_, i) => ({ id: String.fromCharCode(65 + i), a: this.randInt(seed, `${label}:a${i}`, 1, 9), b: this.randInt(seed, `${label}:b${i}`, 1, 9) }));
      const order = [...tiles].sort((x, y) => ((x.a * x.b) % 10) - ((y.a * y.b) % 10) || x.id.localeCompare(y.id)).map((t) => t.id);
      return { pub: { type, tiles, hint: 'Rendezd a csempéket a kulcsérték szerint növekvően: kulcs = (a × b) utolsó számjegye; egyenlőségnél betűrendben.' }, solution: order };
    }
    // CORE 7.2 – absztrakt, teljesen fiktív pénzügyi minijátékok (valós pénzügyi technikához semmi közük)
    if (type === 'EGYEZTETES') {                 // „számlaegyeztetés”: fiktív tételek közül azokat kell kiválasztani, amelyek összege a célérték
      const n = 5 + d, k = 2 + Math.floor(d / 2);
      const items = Array.from({ length: n }, (_, i) => ({ id: `T${i + 1}`, value: this.randInt(seed, `${label}:v${i}`, 100, 999) }));
      const pick: string[] = []; for (let i = 0; pick.length < k && i < 50; i++) { const id = items[this.randInt(seed, `${label}:p${i}`, 0, n - 1)].id; if (!pick.includes(id)) pick.push(id); }
      const target = items.filter((x) => pick.includes(x.id)).reduce((a, x) => a + x.value, 0);
      return { pub: { type, items, target, hint: 'Válaszd ki azokat a fiktív tételeket, amelyek összege pontosan a célérték (bármely helyes kombináció elfogadott).' }, solution: { target } };
    }
    if (type === 'ARFOLYAM') {                   // „árfolyamsor”: fiktív, szabályos sorozat következő tagja
      const a0 = this.randInt(seed, `${label}:a`, 10, 60), st = this.randInt(seed, `${label}:s`, 1, 9), q = this.randInt(seed, `${label}:q`, 1, 2 + d);
      const vals: number[] = [a0]; for (let i = 1; i < 6; i++) vals.push(vals[i - 1] + st + (i - 1) * q);
      return { pub: { type, values: vals.slice(0, 5), hint: 'A fiktív árfolyamsor lépésköze minden lépésben ugyanannyival nő. Mi a következő érték?' }, solution: { next: vals[5] } };
    }
    // IDOZITES: időablak – a lépés indulásától számított „céltartományban” kell beküldeni (szerveridő szerint mérve)
    const targetMs = this.randInt(seed, `${label}:t`, 6000, 14000), windowMs = Math.max(700, 2600 - d * 400);
    return { pub: { type, targetMs, windowMs, hint: `Küldd be a választ az indulás után ${(targetMs / 1000).toFixed(1)} másodperccel (±${(windowMs / 2000).toFixed(1)} mp).` }, solution: { targetMs, windowMs } };
  }
  /** CORE 7.2: pénzügyi minijáték válaszának ellenőrzése (a feladvány a szerver magjából újraszámolva) */
  checkFinance(pz: { pub: any; solution: any }, answer: any) {
    if (pz.pub.type === 'EGYEZTETES') {
      if (!Array.isArray(answer) || !answer.length || answer.length > pz.pub.items.length) return false;
      const ids = [...new Set(answer.map(String))]; if (ids.length !== answer.length) return false;
      const by = new Map(pz.pub.items.map((x: any) => [x.id, x.value]));
      if (ids.some((x) => !by.has(x))) return false;
      return ids.reduce((a: number, x) => a + (by.get(x) as number), 0) === pz.solution.target;
    }
    if (pz.pub.type === 'ARFOLYAM') return Number(answer) === pz.solution.next;
    return false;
  }
  /** Mastermind-visszajelzés */
  feedback(secret: number[], guess: number[]) {
    let exact = 0; const s: number[] = [], g: number[] = [];
    secret.forEach((v, i) => { if (guess[i] === v) exact++; else { s.push(v); g.push(guess[i]); } });
    let near = 0; for (const v of g) { const j = s.indexOf(v); if (j >= 0) { near++; s.splice(j, 1); } }
    return { exact, near };
  }

  // ---------- számlák: tisztázatlan készpénz és csoportkassza (ugyanazon a főkönyvön) ----------
  async dirtyAccount(t: any, charId: string) {
    const ex = await t.selectFrom('ledger_accounts').selectAll().where('owner_type', '=', 'CHARACTER').where('owner_id', '=', charId).where('kind', '=', 'DIRTY_CASH').executeTakeFirst();
    if (ex) return ex;
    const c = await t.selectFrom('characters').select(['last_name', 'first_name']).where('id', '=', charId).executeTakeFirstOrThrow();
    return this.newAccount(t, 'CHARACTER', charId, 'DIRTY_CASH', `${c.last_name} ${c.first_name} – tisztázatlan készpénz`);
  }
  async groupAccount(t: any, groupId: string, kind: 'GROUP_FUND' | 'DIRTY_CASH') {
    const ex = await t.selectFrom('ledger_accounts').selectAll().where('owner_type', '=', 'CRIME_GROUP').where('owner_id', '=', groupId).where('kind', '=', kind).executeTakeFirst();
    if (ex) return ex;
    const g = await t.selectFrom('crime_groups').select(['name']).where('id', '=', groupId).executeTakeFirstOrThrow();
    return this.newAccount(t, 'CRIME_GROUP', groupId, kind, `${g.name} – ${kind === 'GROUP_FUND' ? 'kassza' : 'tisztázatlan kassza'}`);
  }
  private async newAccount(t: any, ownerType: string, ownerId: string, kind: string, name: string) {
    const seq = (await sql<{ n: string }>`SELECT nextval('ledger_account_seq')::text AS n`.execute(t)).rows[0].n;
    const d4 = () => String(Math.floor(Math.random() * 10000)).padStart(4, '0');
    await t.insertInto('ledger_accounts').values({ number: `NFT-${seq.padStart(4, '0')}-${d4()}-${d4()}`, owner_type: ownerType, owner_id: ownerId, kind, name }).onConflict((oc: any) => oc.doNothing()).execute();
    return t.selectFrom('ledger_accounts').selectAll().where('owner_type', '=', ownerType).where('owner_id', '=', ownerId).where('kind', '=', kind).executeTakeFirstOrThrow();
  }
  treasury(t: any) { return this.k.treasury(t); }
  post(t: any, e: any) { return this.k.ledger.post(e, t); }

  // ---------- CORE 7.1: auditált kibocsátás és keretek ----------
  /** játéknap (Europe/Budapest) – a napi / heti keretek alapja */
  gameDay() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
  /**
   * Globális kibocsátási keret: a mai nap számlálósorát zárolja (atomi, párhuzamosan sem lépheti túl), és visszaadja, mennyi adható ki
   * a kért összegből a napi és a heti (utolsó 7 játéknap) kereten belül. A tényleges kiadást az emit() rögzíti.
   */
  async globalRoom(t: any, want: bigint) {
    if (want <= 0n) return 0n;
    const day = this.gameDay();
    await sql`INSERT INTO uw_emission_days(day, total) VALUES (${day}, 0) ON CONFLICT (day) DO NOTHING`.execute(t);
    const row = (await sql<any>`SELECT total::text FROM uw_emission_days WHERE day = ${day} FOR UPDATE`.execute(t)).rows[0];
    const week = BigInt((await sql<any>`SELECT COALESCE(sum(total),0)::text s FROM uw_emission_days WHERE day > (${day}::date - 7)`.execute(t)).rows[0].s);
    const dayRoom = BigInt(await this.int('crime_daily_payout_cap')) - BigInt(row.total), weekRoom = BigInt(await this.int('crime_weekly_payout_cap')) - week;
    const room = dayRoom < weekRoom ? dayRoom : weekRoom;
    return room <= 0n ? 0n : want > room ? room : want;
  }
  /**
   * CORE 7.2: referencia legális napi nettó bér = referencia órabér × referencia óraszám × (1 − SZJA − munkavállalói járulék).
   * Referencia órabér: `economy_reference_hourly_wage`, vagy ha 0, az aktív órabéres munkakörök alapórabérének mediánja.
   */
  async referenceWage(t?: any) {
    const db = t || this.db;
    let hourly = BigInt(await this.int('economy_reference_hourly_wage')), source = 'BEALLITAS';
    if (hourly <= 0n) {
      const r = (await sql<any>`SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY default_rate)::text m, count(*)::int n FROM job_types WHERE pay_type = 'HOURLY'`.execute(db)).rows[0];
      hourly = BigInt(r?.m || '0'); source = `MEDIAN(${r?.n || 0} órabéres munkakör)`;
    }
    const hours = BigInt(await this.int('economy_reference_hours')), it = BigInt(await this.int('income_tax_bps')), ee = BigInt(await this.int('employee_contrib_bps'));
    const gross = hourly * hours, net = (gross * (10000n - it - ee)) / 10000n;
    const pc = await this.int('economy_skilled_percentile');
    const sk = BigInt((await sql<any>`SELECT COALESCE(percentile_disc(${pc / 100}) WITHIN GROUP (ORDER BY default_rate), 0)::text m FROM job_types WHERE pay_type = 'HOURLY'`.execute(db)).rows[0].m || '0');
    const skilledNetHourly = (sk * (10000n - it - ee)) / 10000n;
    return { hourly, hours, incomeTaxBps: it, employeeContribBps: ee, grossDaily: gross, netDaily: net, source, skilledHourly: sk, skilledNetHourly, skilledPercentile: pc };
  }
  /** karakterenkénti illegális NPC-kibocsátási keret: automatikus (referencia nettó bér × szorzó) vagy kézi */
  async charCaps(t?: any) {
    if (await this.int('crime_char_cap_auto')) {
      const ref = await this.referenceWage(t);
      const daily = (ref.netDaily * BigInt(await this.int('crime_char_cap_factor_pct'))) / 100n;
      return { mode: 'AUTO', daily, weekly: daily * BigInt(await this.int('crime_char_weekly_days')), highWeekly: (ref.netDaily * BigInt(await this.int('crime_highrisk_weekly_factor_pct'))) / 100n, reference: ref };
    }
    const ref = await this.referenceWage(t);
    return { mode: 'KEZI', daily: BigInt(await this.int('crime_char_daily_cap')), weekly: BigInt(await this.int('crime_char_weekly_cap')), highWeekly: (ref.netDaily * BigInt(await this.int('crime_highrisk_weekly_factor_pct'))) / 100n, reference: ref };
  }
  /** karakterenkénti napi / heti keret (illegális NPC-forrású bevétel) – a karakterre zárolva */
  async charRoom(t: any, charId: string, want: bigint, tier: 'ROUTINE' | 'HIGH' = 'ROUTINE') {
    if (want <= 0n) return 0n;
    await this.k.lock(t, `uw-char-emit:${charId}`);
    const day = this.gameDay();
    const r = (await sql<any>`SELECT COALESCE(sum(amount) FILTER (WHERE day = ${day}),0)::text d, COALESCE(sum(amount),0)::text w FROM uw_emissions
      WHERE character_id = ${charId} AND day > (${day}::date - 7) AND tier = ${tier} AND source IN ('CRIME_PAYOUT','MARKET_BUYBACK','TERRITORY_REWARD')`.execute(t)).rows[0];
    const caps = await this.charCaps(t);
    if (tier === 'HIGH') { const room = caps.highWeekly - BigInt(r.w); return room <= 0n ? 0n : want > room ? room : want; }   // CORE 8.1: csak heti keret
    const dRoom = caps.daily - BigInt(r.d), wRoom = caps.weekly - BigInt(r.w);
    const room = dRoom < wRoom ? dRoom : wRoom;
    return room <= 0n ? 0n : want > room ? room : want;
  }
  /** kibocsátás rögzítése (append-only napló + napi számláló) – minden jutalom dokumentált könyvelési forrással */
  async emit(t: any, o: { source: string; module: string; charId?: string | null; groupId?: string | null; amount?: bigint; item?: string | null; qty?: number; ref: string; entryId?: string | null; counted?: boolean; tier?: 'ROUTINE' | 'HIGH' }) {
    const amt = o.amount || 0n;
    await t.insertInto('uw_emissions').values({ day: this.gameDay(), source: o.source, module_id: o.module, character_id: o.charId || null, group_id: o.groupId || null, amount: amt.toString(),
      item_code: o.item || null, item_qty: o.qty || 0, ref: o.ref, entry_id: o.entryId || null, tier: o.tier || 'ROUTINE' } as any).execute();
    if (amt > 0n && o.counted !== false) await sql`UPDATE uw_emission_days SET total = total + ${amt.toString()}::bigint WHERE day = ${this.gameDay()}`.execute(t);
  }
  /** 7.0 kompatibilis: globális keret (a 7.1-ben a napi ÉS heti keret, minden bűnözési forrásra – nem csak a CRIME_PAYOUT-ra) */
  payoutRoom(t: any, want: bigint) { return this.globalRoom(t, want); }
  /** a jutalom szorzója a szolgálatban lévő rendőrök száma szerint (kevés rendőr = kisebb kockázat = kisebb jutalom) */
  async policeMultiplierPct(t: any) {
    const base = await this.int('crime_police_base_pct'), step = await this.int('crime_police_step_pct');
    return Math.min(100, base + step * (await this.policeOnDuty(t)));
  }
  /** kezdővédelem és alt-farmolás elleni ellenőrzés */
  async assertNotNewbie(t: any, charId: string) {
    const h = await this.int('crime_newbie_min_age_h'); if (!h) return;
    const c = await t.selectFrom('characters').select(['created_at']).where('id', '=', charId).executeTakeFirstOrThrow();
    if (Date.now() - new Date(c.created_at).getTime() < h * 3600e3) throw forbidden('NEWBIE_PROTECTION', `Kezdővédelem: a karakter ${h} órás koráig nem vehet részt bűnözési eseményben.`);
  }
  async assertVictimAllowed(t: any, actorCharId: string, victimCharId: string | null) {
    if (!victimCharId) return;
    const [a, v] = await Promise.all([t.selectFrom('characters').select(['user_id']).where('id', '=', actorCharId).executeTakeFirstOrThrow(), t.selectFrom('characters').select(['user_id', 'created_at']).where('id', '=', victimCharId).executeTakeFirstOrThrow()]);
    if (a.user_id === v.user_id) throw forbidden('OWN_ALT', 'Saját másik karaktered nem lehet célpont (alt-visszaélés ellen).');
    const h = await this.int('crime_victim_protect_h');
    if (h && Date.now() - new Date(v.created_at).getTime() < h * 3600e3) throw forbidden('VICTIM_PROTECTED', 'Ez a célpont kezdővédelem alatt áll.');
  }

  // ---------- csoportok ----------
  async membership(t: any, charId: string, kind?: 'GANG' | 'ORG') {
    let q = t.selectFrom('crime_group_members as m').innerJoin('crime_groups as g', 'g.id', 'm.group_id').innerJoin('crime_group_roles as r', 'r.id', 'm.role_id')
      .select(['g.id as group_id', 'g.public_id', 'g.kind', 'g.name', 'g.tag', 'g.level', 'g.reputation', 'g.status', 'm.id as member_id', 'm.trust', 'r.id as role_id', 'r.code as role_code', 'r.name as role_name', 'r.level as role_level', 'r.permissions', 'r.payout_share_bps'])
      .where('m.character_id', '=', charId).where('m.status', '=', 'ACTIVE').where('g.status', '=', 'ACTIVE');
    if (kind) q = q.where('g.kind', '=', kind);
    return q.orderBy('g.kind').execute();
  }
  async requireGroupPerm(t: any, charId: string, groupRef: string, perm?: GroupPerm) {
    const ms = await this.membership(t, charId);
    const m = ms.find((x: any) => x.public_id === String(groupRef).toUpperCase());
    if (!m) throw notFound('GROUP_NOT_FOUND', 'Nincs ilyen csoport, vagy nem vagy a tagja.'); // a csoport létezése sem derül ki kívülállónak
    if (perm && !(m.permissions || []).includes(perm) && !(m.permissions || []).includes('MANAGE')) throw forbidden('GROUP_PERMISSION', 'Ehhez a csoporton belüli jogosultságod nincs.');
    return m;
  }
  async groupHistory(t: any, groupId: string, kind: string, text: string, actor: string | null, data: any = {}) {
    await t.insertInto('crime_group_history').values({ group_id: groupId, kind, text: text.slice(0, 300), actor_character_id: actor, data: JSON.stringify(data) }).execute();
  }

  // ---------- bizalmas hírnév ----------
  async repAdjust(t: any, charId: string, delta: number, ref: string, moduleId = 'crime.reputation') {
    if (!delta) return;
    try { await t.insertInto('criminal_reputation_events').values({ character_id: charId, module_id: moduleId, delta: Math.round(delta), ref }).execute(); }
    catch (e: any) { if (e?.code === '23505') return; throw e; }
    const r = await t.insertInto('criminal_reputation').values({ character_id: charId, score: Math.max(0, Math.round(delta)) })
      .onConflict((oc: any) => oc.column('character_id').doUpdateSet({ score: sql`GREATEST(0, criminal_reputation.score + ${Math.round(delta)})`, updated_at: new Date() })).returning(['score']).executeTakeFirst();
    const tier = r.score >= 500 ? 'HIRHEDT' : r.score >= 150 ? 'ISMERT' : r.score >= 30 ? 'FELTUNO' : 'ISMERETLEN';
    await t.updateTable('criminal_reputation').set({ tier }).where('character_id', '=', charId).execute();
  }
  async repOf(t: any, charId: string) { return Number((await t.selectFrom('criminal_reputation').select('score').where('character_id', '=', charId).executeTakeFirst())?.score || 0); }
  async groupRep(t: any, groupId: string, delta: number, reason: string, ref: string) {
    try { await t.insertInto('crime_group_rep_events').values({ group_id: groupId, delta, reason: reason.slice(0, 200), ref }).execute(); } catch (e: any) { if (e?.code === '23505') return; throw e; }
    await t.updateTable('crime_groups').set({ reputation: sql`GREATEST(0, reputation + ${delta})` }).where('id', '=', groupId).execute();
  }
  async groupXp(t: any, groupId: string, xp: number) {
    if (!xp) return;
    const g = await t.updateTable('crime_groups').set({ xp: sql`xp + ${xp}` }).where('id', '=', groupId).returning(['xp', 'level']).executeTakeFirst();
    const lvl = Math.min(10, 1 + Math.floor(Math.sqrt(Number(g.xp) / 500)));
    if (lvl > g.level) { await t.updateTable('crime_groups').set({ level: lvl }).where('id', '=', groupId).execute(); await this.groupHistory(t, groupId, 'LEVEL_UP', `A csoport elérte a(z) ${lvl}. szintet.`, null); }
  }
  async experience(t: any, charId: string, category: string, success: boolean, xp: number) {
    await t.insertInto('criminal_experience').values({ character_id: charId, category, missions: 1, successes: success ? 1 : 0, xp })
      .onConflict((oc: any) => oc.columns(['character_id', 'category']).doUpdateSet({ missions: sql`criminal_experience.missions + 1`, successes: sql`criminal_experience.successes + ${success ? 1 : 0}`, xp: sql`criminal_experience.xp + ${xp}` })).execute();
  }

  // ---------- segédek ----------
  async policeOnDuty(t: any) {
    return Number((await sql<any>`SELECT count(*)::int n FROM duty_sessions d JOIN institutions i ON i.id = d.institution_id WHERE d.ended_at IS NULL AND i.type = 'POLICE'`.execute(t)).rows[0].n);
  }
  async location(t: any, ref: string) {
    const l = await t.selectFrom('map_locations').selectAll().where((eb: any) => eb.or([eb('public_id', '=', String(ref).toUpperCase()), eb(sql`id::text`, '=', String(ref))])).where('deleted_at', 'is', null).executeTakeFirst();
    if (!l) throw notFound('LOCATION_NOT_FOUND', 'Nincs ilyen helyszín.');
    return l;
  }
  /** Védett RP-zóna: ha a helyszín egy PROTECTED terület sokszögén belül van, bűnözés tilos. */
  async inProtectedZone(t: any, x: number, y: number) {
    const zones = (await sql<any>`SELECT l.area FROM territories tr JOIN map_locations l ON l.id = tr.location_id WHERE tr.kind = 'PROTECTED' AND tr.active AND l.deleted_at IS NULL AND l.area IS NOT NULL`.execute(t)).rows;
    return zones.some((z: any) => pointInPolygon([x, y], z.area));
  }
  assert(c: any, code: string, msg: string, kind: 'bad' | 'forbidden' | 'conflict' | 'notFound' = 'bad') { if (!c) throw (kind === 'forbidden' ? forbidden : kind === 'conflict' ? conflict : kind === 'notFound' ? notFound : bad)(code, msg); }
  myChar(u: AuthUser, cid: string, t?: any) { return this.k.myChar(u, cid, t); }
}

export function pointInPolygon(p: [number, number], poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
