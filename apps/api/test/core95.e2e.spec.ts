/**
 * CORE 9.5 FIVEM PREVIEW – API-szintű adapterteszt valódi PostgreSQL + Redis + HTTP ellen.
 *
 * FONTOS: EZ NEM VALÓDI FIVEM-TESZT. A FiveM-szervert (FXServer + nemesis-bridge) itt egy aláírt HTTP-hívásokat küldő
 * tesztkód helyettesíti; a pozíciókat a teszt adja meg (a valódi szerveren GetEntityCoords olvassa ki őket). Azt ellenőrzi,
 * hogy az API-oldali szabályok (párosítás, munkamenet, pozíció- és időellenőrzés, idempotencia, jogosultság, főkönyv) helyesek.
 * A valódi kliensben végzett elfogadási tesztet a docs/FIVEM_TESZTJELENTES_9.5.md listája szerint a tulajdonos futtatja.
 */
import request from 'supertest';
import { Client } from 'pg';
import { randomUUID, createHash, createHmac } from 'crypto';
import { freshDb, env, newUser, TEST_DB } from './helpers';

env(); process.env.FIVEM_PREVIEW = 'on';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { config } = require('../src/config/config');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { UwCore } = require('../src/underworld/uw.core');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { point, catalog } = require('../src/fivem/fivem.catalog');

let app: any; let http: any; let pg: Client; let owner: { token: string; id: string }; let uw: any;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `k-${randomUUID()}`;
type P = { token: string; userId: string; cid: string; uuid: string; name: string; password: string };
const NAMES = ['Ádám', 'Bianka', 'Csaba', 'Dóra', 'Endre', 'Flóra', 'Gábor', 'Hanna'];
let ni = 0;
const ok = (r: any) => { if (r.status !== 200 && r.status !== 201) throw new Error(`${r.status} ${JSON.stringify(r.body)}`); return r; };
const code = (r: any) => r.body?.code || r.body?.error?.code || r.body?.message;
const setS = (k: string, value: number) => http.patch(`/api/admin/settings/${k}`).set(auth(owner.token)).send({ value, reason: 'CORE 9.5 teszt' }).expect(200);
const bal = async (p: P, kind: string) => BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text b FROM ledger_accounts WHERE owner_type='CHARACTER' AND owner_id=$1 AND kind=$2`, [p.uuid, kind])).rows[0].b);
const total = async () => BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s);

async function makePlayer(role = 'PLAYER'): Promise<P> {
  const u: any = await newUser(app); const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200); const userId = me.body.id;
  if (role !== 'APPLICANT') await http.post(`/api/admin/users/${userId}/role`).set(auth(owner.token)).send({ role, reason: 'teszt' }).expect(200);
  u.token = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: u.name, password: u.password }).expect(200)).body.accessToken;
  if (role === 'APPLICANT') return { token: u.token, userId, cid: '', uuid: '', name: u.name, password: u.password };
  const c = await http.post('/api/characters').set(auth(u.token)).send({ lastName: 'Kilencfél', firstName: NAMES[ni++ % NAMES.length], birthDate: '1990-04-04', gender: ni % 2 ? 'NO' : 'FERFI', address: 'IX. kerület, Próba utca 9.' });
  if (c.status !== 201) throw new Error(JSON.stringify(c.body));
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  await http.post('/api/admin/economy/grant').set(auth(owner.token)).send({ characterId: c.body.id, amount: '20000000', reason: 'Teszt tőke', idempotencyKey: key() }).expect(200);
  await pg.query(`INSERT INTO character_licenses(character_id, type, status) VALUES ($1, 'JOGOSITVANY_B', 'VALID'), ($1, 'JOGOSITVANY_C', 'VALID') ON CONFLICT DO NOTHING`, [uuid]);
  return { token: u.token, userId, cid: c.body.id, uuid, name: u.name, password: u.password };
}
let fxKey = '', fxSecret = '';
/** a FiveM-szervert helyettesítő, aláírt hívás (NEM valódi FXServer) */
async function fx(path: string, body: any, k = fxKey, s = fxSecret) {
  const raw = JSON.stringify(body), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(s).digest('hex')).update(`${ts}.${raw}`).digest('hex');
  return http.post(`/api/fivem/v1/${path}`).set('Content-Type', 'application/json').set('X-Bridge-Key', k).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw);
}
const act = async (sid: string, action: string, data: any = {}, pos?: any, actionId = `act-${randomUUID()}`) => (await fx('action', { sessionId: sid, actionId, action, data, ...(pos ? { pos } : {}) })).body;
const okAct = (b: any) => { if (b.status !== 'OK') throw new Error(JSON.stringify(b)); return b.result; };
const at = (c: string, dz = 0) => { const p = point(c); return { x: p.x, y: p.y, z: p.z + dz }; };
/** a teszt „idő-tekerése”: az előző pozíció ideje a múltba kerül, így a következő ugrás fizikailag hihető */
const age = (sid: string, s = 600) => pg.query(`UPDATE fivem_sessions SET pos_at = now() - ($2 || ' seconds')::interval, spawned_at = now() - interval '1 hour' WHERE id=$1`, [sid, String(s)]);
async function company(p: P, name: string) {
  const loc = ok(await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type: 'WORKPLACE', name: `${name} HQ`, address: `IX. kerület, ${name} 1.`, district: 'IX.', x: 310, y: 310, reason: 'CORE 9.5 teszt' })).body.publicId;
  const b = ok(await http.post('/api/businesses').set(auth(p.token)).send({ characterId: p.cid, name, legalForm: 'KFT', capital: '5000000', hqLocationId: loc, idempotencyKey: key() })).body.publicId;
  return { b, id: (await pg.query('SELECT id FROM businesses WHERE public_id=$1', [b])).rows[0].id };
}
async function hire(mgr: P, bizId: string, wk: P, job: string) {
  const p = ok(await http.post('/api/jobs/postings').set(auth(mgr.token)).send({ characterId: mgr.cid, businessId: bizId, jobCode: job, profession: job, slots: 5 })).body;
  const a = ok(await http.post(`/api/jobs/postings/${p.publicId || p.posting || p.id}/apply`).set(auth(wk.token)).send({ characterId: wk.cid })).body;
  return ok(await http.post(`/api/jobs/applications/${a.applicationId}/decide`).set(auth(mgr.token)).send({ characterId: mgr.cid, accept: true })).body.contract as string;
}
const ident = () => `license:${randomUUID().replace(/-/g, '')}${randomUUID().replace(/-/g, '').slice(0, 8)}`;
async function pairAndPlay(p: P, src: number) {
  const code = ok(await http.post('/api/fivem/pair-code').set(auth(p.token))).body.code;
  const id = ident();
  const r = ok(await fx('pair', { identifier: id, code, src })).body;
  const sel = ok(await fx('select', { sessionId: r.sessionId, characterId: p.cid })).body;
  return { sid: r.sessionId as string, id, sel };
}

let MGR: P, DRV: P, TRK: P, ROB: P, COP: P, APP: P, OTHER: P;
beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer());
  uw = app.get(UwCore);
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner95' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner95'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner95', password: o.password }).expect(200);
  owner = { token: l.body.accessToken, id: (await http.get('/api/auth/me').set(auth(l.body.accessToken))).body.id };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '100000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-095' }).expect(200);
  await setS('edu_requirements_enabled', 0); await setS('demand_test_only_profiles', 1); await setS('max_businesses_per_character', 10);
  for (const [k, v] of [['crime_newbie_min_age_h', 0], ['crime_victim_protect_h', 0], ['crime_police_base_pct', 0], ['crime_min_police_on_duty', 0]] as [string, number][]) await setS(k, v).catch(() => null);
  [MGR, DRV, TRK, ROB, COP, OTHER] = await Promise.all([...Array(6)].map(() => makePlayer()));
  APP = await makePlayer('APPLICANT');
}, 600000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('CORE 9.5 FiveM-adapter – védőkorlátok (NEM valódi FiveM-teszt)', () => {
  it('kikapcsolva / jelöletlen adatbázison semmihez nem fér hozzá; FIVEM_DEV kliens csak megjelölt DB-n hozható létre; általános bridge-et nem használhat', async () => {
    config.fivemPreview = false;
    expect(code(await http.post('/api/fivem/pair-code').set(auth(DRV.token)))).toBe('FIVEM_DISABLED');
    expect(code(await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'FiveM dev', mode: 'FIVEM_DEV', reason: 'teszt' }))).toBe('FIVEM_DISABLED');
    config.fivemPreview = true;
    expect(code(await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'FiveM dev', mode: 'FIVEM_DEV', reason: 'teszt' }))).toBe('FIVEM_NOT_DEV_DB');
    expect(code(await http.post('/api/fivem/pair-code').set(auth(DRV.token)))).toBe('FIVEM_NOT_DEV_DB');
    await pg.query(`INSERT INTO fivem_dev_db(id, marker, note) VALUES (1, 'NEMESIS-FIVEM-DEV', 'core95 e2e')`);
    const c = ok(await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'FiveM dev', mode: 'FIVEM_DEV', reason: 'CORE 9.5 teszt' })).body;
    fxKey = c.keyId; fxSecret = c.secret;
    // a FiveM-kliens nem küldhet általános bridge-eseményt (megkerülné a munkamenet- és pozícióellenőrzést)
    const raw = JSON.stringify({ eventId: `ev-${randomUUID()}`, apiVersion: '1', type: 'CHARACTER_STATE', occurredAt: new Date().toISOString(), payload: { characterId: DRV.cid } }), ts = String(Math.floor(Date.now() / 1000));
    const sig = createHmac('sha256', createHash('sha256').update(fxSecret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
    const ev = await http.post('/api/bridge/v1/events').set('Content-Type', 'application/json').set('X-Bridge-Key', fxKey).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw);
    expect(code(ev)).toBe('FIVEM_USE_ADAPTER');
    // hamis aláírás, rossz kliens
    expect((await fx('info', {}, fxKey, 'rossz-titok')).status).toBe(401);
    const mock = ok(await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'mock', mode: 'MOCK', reason: 'teszt' })).body;
    expect(code(await fx('info', {}, mock.keyId, mock.secret))).toBe('FIVEM_CLIENT_REQUIRED');
    const info = ok(await fx('info', {})).body;
    expect(info.points.find((p: any) => p.kind === 'BANK')).toBeTruthy();
    expect(JSON.stringify(info)).not.toContain(fxSecret);
  });
});

describe('Fiókpárosítás és munkamenet', () => {
  it('whitelist nélkül nincs kód; párosítatlan azonosító → PAIR_REQUIRED; hibás kód zárolás; a kód egyszer használható és lejár', async () => {
    expect(code(await http.post('/api/fivem/pair-code').set(auth(APP.token)))).toBe('NOT_WHITELISTED');
    const id = ident();
    expect(ok(await fx('connect', { identifier: id, src: 3 })).body.status).toBe('PAIR_REQUIRED');
    expect(code(await fx('connect', { identifier: 'steam:123', src: 3 }))).toBe('BAD_IDENTIFIER');
    for (let i = 0; i < 5; i++) expect(code(await fx('pair', { identifier: id, code: 'AAAA-AAAA', src: 3 }))).toBe('PAIR_INVALID');
    const good = ok(await http.post('/api/fivem/pair-code').set(auth(DRV.token))).body;
    expect(good.code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(code(await fx('pair', { identifier: id, code: good.code, src: 3 }))).toBe('PAIR_LOCKED');   // 5 hibás próbálkozás után zárolva
    const id2 = ident();
    // a csatlakozási előellenőrzés (probe) és a kártyás párosítás (open:false) nem nyit munkamenetet
    const pr = ok(await fx('pair', { identifier: id2, code: good.code, src: 3, open: false })).body; expect(pr.status).toBe('PAIRED');
    expect(ok(await fx('connect', { identifier: id2, probe: true })).body.status).toBe('LINKED');
    expect((await pg.query(`SELECT count(*)::int n FROM fivem_sessions WHERE user_id=$1`, [DRV.userId])).rows[0].n).toBe(0);
    const r = ok(await fx('connect', { identifier: id2, src: 3 })).body;
    expect(r.status).toBe('OK'); expect(r.characters.map((c: any) => c.id)).toContain(DRV.cid);
    expect(code(await fx('pair', { identifier: ident(), code: good.code, src: 4 }))).toBe('PAIR_INVALID');   // egyszer használatos
    // lejárt kód
    const old = ok(await http.post('/api/fivem/pair-code').set(auth(OTHER.token))).body;
    await pg.query(`UPDATE fivem_pair_codes SET expires_at = now() - interval '1 second' WHERE user_id=$1 AND used_at IS NULL`, [OTHER.userId]);
    expect(code(await fx('pair', { identifier: ident(), code: old.code, src: 5 }))).toBe('PAIR_INVALID');
    // párosított azonosító: a következő csatlakozás kód nélkül megy; a webes állapot látja
    expect(ok(await http.get('/api/fivem/link').set(auth(DRV.token))).body.linked).toBe(true);
    const hashes = (await pg.query(`SELECT identifier_hash FROM fivem_links`)).rows.map((x: any) => x.identifier_hash);
    expect(hashes.join()).not.toContain(id2.slice(8));   // az azonosító csak hash-ként tárolt
    await fx('end', { sessionId: r.sessionId, reason: 'teszt' });
    const again = ok(await fx('connect', { identifier: id2, src: 3 })).body; expect(again.status).toBe('OK');
    await fx('end', { sessionId: again.sessionId });
  });
  it('egy fiókhoz egy aktív munkamenet; idegen karakter nem választható; kilépés–újracsatlakozás után a pozíció megmarad', async () => {
    const a = await pairAndPlay(OTHER, 10);
    expect(a.sel.spawn.x).toBeCloseTo(point('SPAWN_LEGIO').x, 1);
    expect(code(await fx('connect', { identifier: a.id, src: 11 }))).toBe('SESSION_ACTIVE');
    expect(code(await fx('connect', { identifier: a.id, probe: true }))).toBe('SESSION_ACTIVE');
    expect(code(await fx('select', { sessionId: a.sid, characterId: DRV.cid }))).toBe('NOT_YOUR_CHARACTER');
    // valódi egyenleg a HUD-ban (a főkönyvből)
    expect(BigInt(a.sel.state.money.cash)).toBe(await bal(OTHER, 'CASH'));
    expect(BigInt(a.sel.state.money.bank)).toBe(await bal(OTHER, 'CHECKING'));
    await age(a.sid, 60);
    const p1 = { x: 200, y: -900, z: 30.7, h: 90 };
    expect(ok(await fx('heartbeat', { sessionId: a.sid, pos: p1 })).body.positionAccepted).toBe(true);
    // teleport-csalás: 5 km 1 mp alatt → nem fogadja el, megjelöli
    const tp = ok(await fx('heartbeat', { sessionId: a.sid, pos: { x: 4000, y: 4000, z: 40 } })).body;
    expect(tp.positionAccepted).toBe(false);
    expect((await pg.query(`SELECT count(*)::int n FROM fivem_flags WHERE session_id=$1 AND kind='IMPLAUSIBLE_MOVE'`, [a.sid])).rows[0].n).toBe(1);
    ok(await fx('end', { sessionId: a.sid, pos: { x: 201, y: -901, z: 30.7, h: 80 }, reason: 'QUIT' }));
    expect(code(await fx('heartbeat', { sessionId: a.sid, pos: p1 }))).toBe('SESSION_ENDED');
    const b = ok(await fx('connect', { identifier: a.id, src: 12 })).body;
    const sel = ok(await fx('select', { sessionId: b.sessionId, characterId: OTHER.cid })).body;
    expect(sel.spawn.x).toBe(201);   // perzisztens pozíció
    // elévült munkamenet (szívverés nélkül) átvehető
    await pg.query(`UPDATE fivem_sessions SET last_seen_at = now() - interval '10 minutes' WHERE id=$1`, [b.sessionId]);
    const c = ok(await fx('connect', { identifier: a.id, src: 13 })).body; expect(c.status).toBe('OK');
    expect((await pg.query(`SELECT end_reason FROM fivem_sessions WHERE id=$1`, [b.sessionId])).rows[0].end_reason).toBe('TIMEOUT');
    await fx('end', { sessionId: c.sessionId });
  });
});

describe('Bank, bolt, jármű, tankolás (főkönyvön, idempotensen)', () => {
  let S: any;
  it('pénzfelvétel csak automatánál/banknál; ismételt actionId nem mozgat kétszer pénzt; a pénzkínálat nem változik', async () => {
    S = await pairAndPlay(MGR, 20); await age(S.sid);
    const T0 = await total();
    expect((await act(S.sid, 'bank.withdraw', { amount: '10000' }, { x: 0, y: 0, z: 30 })).error).toContain('NOT_AT_LOCATION');
    await age(S.sid);
    const c0 = await bal(MGR, 'CASH'), aid = `wd-${randomUUID()}`;
    okAct(await act(S.sid, 'bank.withdraw', { amount: '10000' }, at('ATM_LEGIO'), aid));
    const again = await act(S.sid, 'bank.withdraw', { amount: '10000' }, at('ATM_LEGIO'), aid);
    expect(again.replayed).toBe(true);
    expect(await bal(MGR, 'CASH')).toBe(c0 + 10000n);
    expect(await total()).toBe(T0);
    expect((await act(S.sid, 'teleport.money', {}, at('ATM_LEGIO'))).error).toContain('UNKNOWN_ACTION');
  });
  it('autóvásárlás az autóháznál a katalógusáron; kivétel; tankolás fizetve, a kliens nem tankolhat ingyen', async () => {
    await age(S.sid);
    const b0 = await bal(MGR, 'CHECKING');
    const buy = okAct(await act(S.sid, 'vehicle.buy', { modelCode: 'PANNON_CITY', price: '1' }, at('AUTOHAZ')));
    const price = BigInt((await pg.query(`SELECT price FROM vehicle_models WHERE code='PANNON_CITY'`)).rows[0].price);
    expect(await bal(MGR, 'CHECKING')).toBe(b0 - price);
    const sp = okAct(await act(S.sid, 'vehicle.spawn', { vehicleId: buy.vehicleId }, at('AUTOHAZ')));
    expect(sp.model).toBe('blista'); expect(sp.gtaPlate.length).toBeLessThanOrEqual(8); expect(sp.fuelPct).toBe(35);
    // idegen jármű nem vehető ki
    const O2 = await pairAndPlay(ROB, 21); await age(O2.sid);
    expect((await act(O2.sid, 'vehicle.spawn', { vehicleId: buy.vehicleId }, at('AUTOHAZ'))).error).toContain('NOT_YOUR_VEHICLE');
    // szívverés: a kliens nem adhat meg üzemanyagszintet; a fogyasztást a szerver a megtett (hihető) távolságból számolja
    await age(S.sid, 1200);
    ok(await fx('heartbeat', { sessionId: S.sid, pos: at('KUT_GROVE'), vehicle: { id: buy.vehicleId, fuelPct: 100 } }));
    const f0 = Number((await pg.query(`SELECT fuel_pct FROM fivem_vehicle_state WHERE vehicle_id=$1`, [buy.vehicleId])).rows[0].fuel_pct);
    expect(f0).toBeLessThan(35); expect(f0).toBeGreaterThan(25);   // ~0,9 km × 6 l/100 km egy 40 l-es tankból
    await pg.query(`UPDATE fivem_vehicle_state SET fuel_pct = 30 WHERE vehicle_id=$1`, [buy.vehicleId]);
    // tankolás: a jármű a kútnál; 28 l (40 l-es tank 30%-ról 100%-ra) × 620 NFt
    expect((await act(S.sid, 'fuel.buy', { vehicleId: buy.vehicleId, vpos: { x: 500, y: 500, z: 30 } }, at('KUT_GROVE'))).error).toContain('VEHICLE_NOT_AT_PUMP');
    const c1 = await bal(MGR, 'CHECKING'), fid = `fuel-${randomUUID()}`;
    const f = okAct(await act(S.sid, 'fuel.buy', { vehicleId: buy.vehicleId, vpos: at('KUT_GROVE') }, at('KUT_GROVE'), fid));
    // CORE 10.0: a kút az Energy-motor állami kútja (valódi készlet, dinamikus ár) – az egységár a kútkészlettől függ, ezért a fuel_sales-ből olvassuk
    const unit = Number((await pg.query(`SELECT unit_price FROM fuel_sales WHERE vehicle_id=$1 ORDER BY at DESC LIMIT 1`, [buy.vehicleId])).rows[0].unit_price);
    expect(unit).toBeGreaterThanOrEqual(620); expect(unit).toBeLessThanOrEqual(620 * 1.3);
    expect(f.liters).toBe(28); expect(f.fuelPct).toBe(100); expect(f.paid).toBe(String(Math.ceil(28 * unit)));
    expect(await bal(MGR, 'CHECKING')).toBe(c1 - BigInt(Math.ceil(28 * unit)));
    expect((await act(S.sid, 'fuel.buy', { vehicleId: buy.vehicleId, vpos: at('KUT_GROVE') }, at('KUT_GROVE'), fid)).replayed).toBe(true);
    expect((await act(S.sid, 'fuel.buy', { vehicleId: buy.vehicleId, vpos: at('KUT_GROVE') }, at('KUT_GROVE'))).error).toContain('TANK_FULL');
    expect(await bal(MGR, 'CHECKING')).toBe(c1 - BigInt(Math.ceil(28 * unit)));
    await fx('end', { sessionId: O2.sid });
  });
});

describe('Taxi és kamion: valódi útvonal, szerveroldali igazolás, nincs dupla kifizetés', () => {
  let TX: any, TR: any, cTaxi = '', cTruck = '';
  beforeAll(async () => {
    await http.post('/api/admin/economy/grant').set(auth(owner.token)).send({ characterId: MGR.cid, amount: '300000000', reason: 'Teszt cégalapító tőke', idempotencyKey: key() }).expect(200);
    TX = await company(MGR, 'Sárga Taxi Teszt'); TR = await company(MGR, 'Alföld Fuvar Teszt');
    cTaxi = await hire(MGR, TX.b, DRV, 'TAXIS'); cTruck = await hire(MGR, TR.b, TRK, 'KAMIONSOFOR');
    for (const [p, items] of [[DRV, ['TAXIORA']], [TRK, ['TACHOGRAF', 'MUNKARUHA_OVERALL']]] as [P, string[]][])
      for (const it of items) ok(await http.post('/api/inventory/shop').set(auth(p.token)).send({ characterId: p.cid, itemCode: it, quantity: 1, payFrom: 'CHECKING', idempotencyKey: key() }));
    ok(await http.post('/api/owner/work/demand/fund').set(auth(owner.token)).send({ amount: '5000000', idempotencyKey: key() }));
    ok(await http.post('/api/owner/work/demand/generate').set(auth(owner.token)).send({}));
  });
  it('taxi: műszak a telephelyen, fuvar felvétele, a célpontokat a szerver ellenőrzi (túl gyors / rossz hely elutasítva), egyszeri kifizetés a letétből', async () => {
    const S = await pairAndPlay(DRV, 30); await age(S.sid);
    expect((await act(S.sid, 'duty.start', { job: 'TAXI' }, at('SPAWN_LEGIO'))).error).toContain('NOT_AT_LOCATION');
    await age(S.sid);
    const d = okAct(await act(S.sid, 'duty.start', { job: 'TAXI' }, at('TAXI_TELEP')));
    expect(d.workVehicle.model).toBe('taxi');
    // NPC-utas: a cégvezető elfogadja (a sofőr ekkor már elérhető → közvetlenül hozzá kerül)
    const ord = (await pg.query(`SELECT o.public_id FROM npc_orders o JOIN demand_profiles p ON p.code=o.profile_code WHERE p.kind='TAXI' AND o.status='OPEN' LIMIT 1`)).rows[0];
    expect(ord).toBeTruthy();
    ok(await http.post(`/api/work/demand/${ord.public_id}/accept`).set(auth(MGR.token)).send({ characterId: MGR.cid, business: TX.b }));
    const board = okAct(await act(S.sid, 'job.board', { job: 'TAXI' }, at('TAXI_TELEP')));
    const mine = board.items.find((x: any) => x.mine) || board.items[0]; expect(mine).toBeTruthy();
    const cl = okAct(await act(S.sid, 'job.claim', { job: 'TAXI', task: mine.task }, at('TAXI_TELEP')));
    const [p0, p1] = cl.route;
    // rossz helyen nem igazolható
    await age(S.sid);
    expect((await act(S.sid, 'job.progress', { task: mine.task }, { x: p0.x + 300, y: p0.y, z: p0.z })).error).toContain('NOT_AT_POINT');
    await age(S.sid);
    expect(okAct(await act(S.sid, 'job.progress', { task: mine.task }, { x: p0.x, y: p0.y, z: p0.z })).state).toBe('PICKED_UP');
    // azonnal a célnál: fizikailag lehetetlen → TOO_FAST
    await age(S.sid);
    expect((await act(S.sid, 'job.progress', { task: mine.task }, { x: p1.x, y: p1.y, z: p1.z })).error).toMatch(/TOO_FAST|TOO_EARLY/);
    await pg.query(`UPDATE fivem_job_routes SET reached = jsonb_set(reached, '{0,at}', to_jsonb((now() - interval '10 minutes')::text)) WHERE task_id=(SELECT id FROM wf_tasks WHERE public_id=$1)`, [mine.task]);
    await pg.query(`UPDATE wf_tasks SET state_at = now() - interval '10 minutes' WHERE public_id=$1`, [mine.task]);
    const bz0 = BigInt((await pg.query(`SELECT a.balance::text b FROM businesses b JOIN ledger_accounts a ON a.id=b.account_id WHERE b.public_id=$1`, [TX.b])).rows[0].b);
    await age(S.sid);
    const aid = `drop-${randomUUID()}`;
    const done = okAct(await act(S.sid, 'job.progress', { task: mine.task }, { x: p1.x, y: p1.y, z: p1.z }, aid));
    expect(done.done).toBe(true);
    const t = (await pg.query(`SELECT state, verified_by FROM wf_tasks WHERE public_id=$1`, [mine.task])).rows[0];
    expect(t.state).toBe('VERIFIED'); expect(t.verified_by).toBe('ADAPTER');
    const bz1 = BigInt((await pg.query(`SELECT a.balance::text b FROM businesses b JOIN ledger_accounts a ON a.id=b.account_id WHERE b.public_id=$1`, [TX.b])).rows[0].b);
    expect(bz1).toBeGreaterThan(bz0);
    // ismétlés (ugyanaz és új actionId): nincs második kifizetés
    expect((await act(S.sid, 'job.progress', { task: mine.task }, { x: p1.x, y: p1.y, z: p1.z }, aid)).replayed).toBe(true);
    await age(S.sid);
    expect(okAct(await act(S.sid, 'job.progress', { task: mine.task }, { x: p1.x, y: p1.y, z: p1.z })).replayed).toBe(true);
    const bz2 = BigInt((await pg.query(`SELECT a.balance::text b FROM businesses b JOIN ledger_accounts a ON a.id=b.account_id WHERE b.public_id=$1`, [TX.b])).rows[0].b);
    expect(bz2).toBe(bz1);
    expect((await pg.query(`SELECT count(*)::int n FROM journal_entries WHERE type='DEMAND_PAYOUT' AND metadata->>'order'=$1`, [ord.public_id])).rows[0].n).toBe(1);
    // más karaktere nem hathat
    const X = await pairAndPlay(OTHER, 31); await age(X.sid);
    expect((await act(X.sid, 'job.progress', { task: mine.task }, { x: p1.x, y: p1.y, z: p1.z })).error).toContain('NOT_ASSIGNEE');
    await fx('end', { sessionId: X.sid }); await fx('end', { sessionId: S.sid });
  });
  it('kamion: rakodás a telephelyen (minimum idő), szállítás, lerakodás; munkajármű nélkül elutasítva', async () => {
    const S = await pairAndPlay(TRK, 40); await age(S.sid);
    okAct(await act(S.sid, 'duty.start', { job: 'TRUCK' }, at('FUVAR_TELEP')));
    const ord = (await pg.query(`SELECT o.public_id FROM npc_orders o JOIN demand_profiles p ON p.code=o.profile_code WHERE p.kind='FREIGHT' AND o.status='OPEN' LIMIT 1`)).rows[0];
    expect(ord).toBeTruthy();
    ok(await http.post(`/api/work/demand/${ord.public_id}/accept`).set(auth(MGR.token)).send({ characterId: MGR.cid, business: TR.b }));
    const board = okAct(await act(S.sid, 'job.board', { job: 'TRUCK' }, at('FUVAR_TELEP')));
    const tk = board.items.find((x: any) => x.state === 'OPEN'); expect(tk).toBeTruthy();
    const cl = okAct(await act(S.sid, 'job.claim', { job: 'TRUCK', task: tk.task }, at('FUVAR_TELEP')));
    const [p0, p1] = cl.route;
    await age(S.sid);
    expect((await act(S.sid, 'job.progress', { task: tk.task }, p0)).error).toContain('WORK_VEHICLE_REQUIRED');
    await age(S.sid);
    expect(okAct(await act(S.sid, 'job.progress', { task: tk.task, vehicleModel: 'mule' }, { x: p0.x, y: p0.y, z: p0.z })).state).toBe('LOADING');
    await age(S.sid);
    expect((await act(S.sid, 'job.progress', { task: tk.task, vehicleModel: 'mule' }, { x: p0.x, y: p0.y, z: p0.z })).error).toContain('TOO_EARLY');   // rakodás min. 60 mp
    await pg.query(`UPDATE wf_tasks SET state_at = now() - interval '2 minutes' WHERE public_id=$1`, [tk.task]);
    await age(S.sid);
    expect(okAct(await act(S.sid, 'job.progress', { task: tk.task, vehicleModel: 'mule' }, { x: p0.x, y: p0.y, z: p0.z })).state).toBe('IN_TRANSIT');
    await pg.query(`UPDATE fivem_job_routes SET reached = jsonb_set(reached, '{0,at}', to_jsonb((now() - interval '20 minutes')::text)) WHERE task_id=(SELECT id FROM wf_tasks WHERE public_id=$1)`, [tk.task]);
    await age(S.sid, 1800);
    expect(okAct(await act(S.sid, 'job.progress', { task: tk.task, vehicleModel: 'mule' }, { x: p1.x, y: p1.y, z: p1.z })).state).toBe('UNLOADING');
    await pg.query(`UPDATE wf_tasks SET state_at = now() - interval '2 minutes' WHERE public_id=$1`, [tk.task]);
    await age(S.sid);
    expect(okAct(await act(S.sid, 'job.progress', { task: tk.task, vehicleModel: 'mule' }, { x: p1.x, y: p1.y, z: p1.z })).done).toBe(true);
    expect((await pg.query(`SELECT state FROM wf_tasks WHERE public_id=$1`, [tk.task])).rows[0].state).toBe('VERIFIED');
    expect((await pg.query(`SELECT status FROM npc_orders WHERE public_id=$1`, [ord.public_id])).rows[0].status).toBe('FULFILLED');
    okAct(await act(S.sid, 'duty.end', { job: 'TRUCK' }, { x: p1.x, y: p1.y, z: p1.z }));
    await fx('end', { sessionId: S.sid });
  });
});

describe('Fiktív bűnügyi esemény és rendőrségi alapintézkedés két játékossal', () => {
  it('fiktív kasszafejtő (videojátékos fejtörő), menekülés távolság-ellenőrzéssel; igazoltatás, elfogás, virtuális bírság csak közelről', async () => {
    const loc = ok(await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type: 'SHOP', name: 'Nagy ABC – FiveM teszt', address: 'FiveM teszt – RABLAS_ABC', district: 'IX.', x: 28, y: 339, reason: 'CORE 9.5 teszt' })).body.publicId;
    expect(loc).toBeTruthy();
    await uw.tx((t: any) => uw.k.give(t, ROB.uuid, 'MASZK', 1));
    const R = await pairAndPlay(ROB, 50); await age(R.sid);
    const st = okAct(await act(R.sid, 'crime.start', {}, at('RABLAS_ABC')));
    expect(st.stage.code).toBe('ERKEZES');
    await age(R.sid);
    expect(okAct(await act(R.sid, 'crime.step', { run: st.run }, at('RABLAS_ABC'))).stage.code).toBe('KASSZA');
    await age(R.sid);
    const pz = okAct(await act(R.sid, 'crime.step', { run: st.run }, at('RABLAS_ABC')));
    expect(pz.puzzle).toBeTruthy(); expect(JSON.stringify(pz)).not.toContain('solution');
    const r = (await pg.query(`SELECT seed, stage_index FROM crime_runs WHERE public_id=$1`, [st.run])).rows[0];
    const sol = uw.puzzle(r.seed, `stage${r.stage_index}`, 'KODFEJTES', 2).solution;
    const g = okAct(await act(R.sid, 'crime.guess', { run: st.run, guess: sol }, at('RABLAS_ABC'))); expect(g.solved).toBe(true);
    await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [pz.interaction.id]);
    okAct(await act(R.sid, 'crime.submit', { run: st.run, interactionId: pz.interaction.id, answer: sol }, at('RABLAS_ABC')));
    // menekülés: a helyszín közelében elutasítva
    await age(R.sid);
    expect((await act(R.sid, 'crime.step', { run: st.run }, at('RABLAS_ABC'))).error).toContain('NOT_ESCAPED');
    await age(R.sid);
    const esc = okAct(await act(R.sid, 'crime.step', { run: st.run }, { x: 400, y: -1339, z: 29.5 }));
    expect(esc.state).not.toBe('ACTIVE');
    // rendőr: kinevezés + képzés, szolgálat a kapitányságon
    const rank = String((await pg.query(`SELECT r.id FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code='RENDORSEG' AND r.code='JARORI'`)).rows[0].id);
    ok(await http.post('/api/owner/state/institutions/RENDORSEG/members').set(auth(owner.token)).send({ target: COP.cid, rankId: rank, reason: 'teszt kinevezés' }));
    await pg.query(`INSERT INTO police_training_records(public_id, character_id, training_code, status, score, passed_at) VALUES ($1,$2,'ALAPKEPZES','PASSED',100,now())`, [`RKP-T${randomUUID().slice(0, 8)}`, COP.uuid]);
    const C = await pairAndPlay(COP, 51); await age(C.sid);
    okAct(await act(C.sid, 'police.duty', { on: true }, at('RENDORSEG')));
    // a gyanúsított messze: nem igazoltatható
    await age(C.sid); await age(R.sid);
    const far = await act(C.sid, 'police.idcheck', { targetSession: R.sid, targetPos: { x: 400, y: -1339, z: 29.5 } }, { x: 200, y: -1339, z: 29.5 });
    expect(far.error).toContain('TOO_FAR');
    await age(C.sid);
    const idc = okAct(await act(C.sid, 'police.idcheck', { targetSession: R.sid, targetPos: { x: 400, y: -1339, z: 29.5 } }, { x: 397, y: -1339, z: 29.5 }));
    expect(idc.person.id).toBe(ROB.cid);
    okAct(await act(C.sid, 'police.arrest', { targetSession: R.sid, targetPos: { x: 400, y: -1339, z: 29.5 }, policeAction: idc.action }, { x: 398, y: -1339, z: 29.5 }));
    expect((await pg.query(`SELECT state FROM police_actions WHERE public_id=$1`, [idc.action])).rows[0].state).toBe('ELFOGVA');
    const fid = `fine-${randomUUID()}`;
    const fine = okAct(await act(C.sid, 'police.fine', { targetSession: R.sid, targetPos: { x: 400, y: -1339, z: 29.5 }, lawCode: 'NKRESZ-1', amount: '15000', reason: 'Gyorshajtás (fiktív)' }, { x: 398, y: -1339, z: 29.5 }, fid));
    expect(fine.publicId).toBeTruthy();
    expect((await act(C.sid, 'police.fine', { targetSession: R.sid, targetPos: { x: 400, y: -1339, z: 29.5 }, lawCode: 'NKRESZ-1', amount: '15000' }, { x: 398, y: -1339, z: 29.5 }, fid)).replayed).toBe(true);
    expect((await pg.query(`SELECT count(*)::int n FROM fines WHERE public_id=$1`, [fine.publicId])).rows[0].n).toBe(1);
    // nem rendőr nem igazoltathat
    expect((await act(R.sid, 'police.idcheck', { targetSession: C.sid, targetPos: { x: 398, y: -1339, z: 29.5 } }, { x: 400, y: -1339, z: 29.5 })).error).toMatch(/IC_PERMISSION|NOT_OFFICER|NOT_MEMBER/);
    // másik (szintén aláírt) FiveM-szerver nem használhatja ennek a szervernek a munkamenetét
    const c2 = ok(await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'FiveM dev 2', mode: 'FIVEM_DEV', reason: 'idegen szerver teszt' })).body;
    const raw = { sessionId: C.sid, actionId: `x-${randomUUID()}`, action: 'bank.summary', data: {} };
    expect(code(await fx('action', raw, c2.keyId, c2.secret))).toBe('SESSION_FOREIGN');
    expect((await pg.query(`SELECT count(*)::int n FROM fivem_flags WHERE kind='FOREIGN_CLIENT'`)).rows[0].n).toBeGreaterThanOrEqual(1);
    // letiltott kliens semmit nem tehet
    ok(await http.post(`/api/owner/economy/bridge/clients/${c2.keyId}/disable`).set(auth(owner.token)).send({ status: 'SUSPENDED', reason: 'teszt letiltás' }));
    expect((await fx('info', {}, c2.keyId, c2.secret)).status).toBe(401);
  });
});
