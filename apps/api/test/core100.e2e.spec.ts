/**
 * CORE 10.0 AUTOMOTIVE – Vehicle Engine 2.0, kereskedelem, finanszírozás, üzemanyag, szerviz, kulcsok, útdíj, biztosítás.
 * Valódi PostgreSQL + Redis + HTTP. A fizikai jármű-eseményeket (km, sérülés, tankolás, kapuáthaladás) itt a Mock Game Adapter
 * küldi – kizárólag teszt-fiókon. EZ NEM VALÓDI JÁTÉKBELI (FiveM / GTA VI) TESZT: a valódi kliensben mért viselkedést nem bizonyítja.
 */
import request from 'supertest';
import { Client } from 'pg';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { randomUUID, createHash, createHmac } from 'crypto';
import { freshDb, env, newUser, TEST_DB } from './helpers';

env();
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { BizCore } = require('../src/biz/core');

let app: any; let http: any; let pg: Client; let owner: { token: string; id: string }; let biz: any;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `k-${randomUUID()}`;
type P = { token: string; userId: string; cid: string; uuid: string; name: string };
const NAMES = ['Aranka', 'Bence', 'Csilla', 'Dezső', 'Edit', 'Fanni', 'Géza', 'Hajnal', 'Imre', 'Judit', 'Kálmán', 'Lili', 'Miklós', 'Noémi'];
let ni = 0;
async function makePlayer(money = '30000000', isTest = true): Promise<P> {
  const u: any = await newUser(app); const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200); const userId = me.body.id;
  await http.post(`/api/admin/users/${userId}/role`).set(auth(owner.token)).send({ role: 'PLAYER', reason: 'teszt' }).expect(200);
  if (isTest) await pg.query('UPDATE users SET is_test=true WHERE id=$1', [userId]);
  u.token = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: u.name, password: u.password }).expect(200)).body.accessToken;
  const c = await http.post('/api/characters').set(auth(u.token)).send({ lastName: 'Tízes', firstName: NAMES[ni++ % NAMES.length], birthDate: '1987-06-06', gender: ni % 2 ? 'NO' : 'FERFI', address: 'XI. kerület, Motor utca 10.' });
  if (c.status !== 201) throw new Error(JSON.stringify(c.body));
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  await http.post('/api/admin/economy/grant').set(auth(owner.token)).send({ characterId: c.body.id, amount: money, reason: 'Teszt tőke', idempotencyKey: key() }).expect(200);
  await pg.query(`INSERT INTO character_licenses(character_id, type, status) VALUES ($1, 'JOGOSITVANY_B', 'VALID'), ($1, 'JOGOSITVANY_C', 'VALID') ON CONFLICT DO NOTHING`, [uuid]);
  return { token: u.token, userId, cid: c.body.id, uuid, name: u.name };
}
const ok = (r: any) => { if (r.status !== 200 && r.status !== 201) throw new Error(`${r.status} ${JSON.stringify(r.body)}`); return r; };
const code = (r: any) => r.body?.code || r.body?.message;
const A = (p: P, url: string, body: any = {}) => http.post(`/api/auto/${url}`).set(auth(p.token)).send({ characterId: p.cid, ...body });
const AG = (p: P, url: string) => http.get(`/api/auto/${url}${url.includes('?') ? '&' : '?'}characterId=${p.cid}`).set(auth(p.token));
const w = (p: P, url: string, body: any = {}) => http.post(`/api/work/${url}`).set(auth(p.token)).send({ characterId: p.cid, ...body });
const setS = (k: string, value: any) => http.patch(`/api/admin/settings/${k}`).set(auth(owner.token)).send({ value, reason: 'CORE 10.0 teszt' }).expect(200);
const bal = async (id: string, kind = 'CHECKING') => BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text b FROM ledger_accounts WHERE owner_type='CHARACTER' AND owner_id=$1 AND kind=$2`, [id, kind])).rows[0].b);
const total = async () => BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s);
const veh = async (id: string) => (await pg.query(`SELECT * FROM vehicles WHERE id::text=$1 OR plate=$1`, [id])).rows[0];
const stockOf = async (site: string, item: string) => Number((await pg.query(`SELECT COALESCE(sum(quantity),0)::int q FROM stock WHERE site_id=$1 AND item_code=$2`, [site, item])).rows[0].q);
const addStock = (site: string, item: string, qty: number) => biz.dbs.tx((t: any) => biz.addStock(t, site, item, BigInt(qty), { reason: 'ADJUSTMENT', skipCapacity: true }));
const ago = (id: string, mins = 30) => pg.query(`UPDATE wf_tasks SET state_at = now() - ($2 || ' minutes')::interval WHERE public_id=$1`, [id, String(mins)]);
let locN = 0;
async function loc(type: string, name: string) {
  const r = await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type, name: `${name} ${++locN}`, address: `XI. kerület, ${name} ${locN}.`, district: 'XI.', x: 200 + locN, y: 200 + locN, reason: 'CORE 10.0 teszt helyszín' });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body)); return r.body;
}
async function company(p: P, name: string, sites: string[] = []) {
  const b = ok(await http.post('/api/businesses').set(auth(p.token)).send({ characterId: p.cid, name, legalForm: 'KFT', capital: '5000000', hqLocationId: (await loc('WORKPLACE', `${name} HQ`)).publicId, idempotencyKey: key() })).body.publicId;
  const out: Record<string, string> = {};
  for (const k of sites) out[k] = ok(await http.post(`/api/businesses/${b}/sites`).set(auth(p.token)).send({ characterId: p.cid, locationId: (await loc('WAREHOUSE', `${name} ${k}`)).publicId, kind: k })).body.siteId;
  return { b, sites: out };
}
async function hire(mgr: P, bizId: string, wk: P, job: string) {
  const p = ok(await http.post('/api/jobs/postings').set(auth(mgr.token)).send({ characterId: mgr.cid, businessId: bizId, jobCode: job, profession: job, slots: 5 })).body;
  const a = ok(await http.post(`/api/jobs/postings/${p.publicId || p.posting || p.id}/apply`).set(auth(wk.token)).send({ characterId: wk.cid })).body;
  return ok(await http.post(`/api/jobs/applications/${a.applicationId}/decide`).set(auth(mgr.token)).send({ characterId: mgr.cid, accept: true })).body.contract as string;
}
let bridgeKey = '', bridgeSecret = '';
async function bridge(type: string, payload: any, eventId = `ev-${randomUUID()}`) {
  const raw = JSON.stringify({ eventId, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(bridgeSecret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
  return (await http.post('/api/bridge/v1/events').set('Content-Type', 'application/json').set('X-Bridge-Key', bridgeKey).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw)).body;
}
const accepted = (b: any) => { if (b.status !== 'ACCEPTED') throw new Error(JSON.stringify(b)); return b.result ?? b; };
const tele = (p: P, vehicleId: string, odometerKm: number, extra: any = {}) => bridge('VEHICLE_TELEMETRY', { characterId: p.cid, vehicleId, odometerKm, eventRef: `tl-${randomUUID()}`, ...extra });
/** a telemetria hihetőségi ellenőrzéséhez az előző mérés időpontját a múltba tolja (a teszt „idő-tekerése”) */
const rewind = (vehicleId: string, hours = 2) => pg.query(`UPDATE vehicle_telemetry SET at = at - ($2 || ' hours')::interval WHERE vehicle_id=$1`, [vehicleId, String(hours)]);
async function onShift(p: P, contract: string) { ok(await w(p, 'shifts/start', { contract })); accepted(await bridge('WORK_PRESENCE', { characterId: p.cid, contract })); }

async function boot() {
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer()); biz = app.get(BizCore);
}
let O: P;
beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  await boot();
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner100' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner100'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner100', password: o.password }).expect(200);
  owner = { token: l.body.accessToken, id: (await http.get('/api/auth/me').set(auth(l.body.accessToken))).body.id };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '100000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-100' }).expect(200);
  await setS('edu_requirements_enabled', 0); await setS('max_businesses_per_character', 20);
  const c = await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'CORE 10.0 mock', mode: 'MOCK', reason: 'CORE 10.0 teszt' }).expect(200);
  bridgeKey = c.body.keyId; bridgeSecret = c.body.secret;
  O = await makePlayer('500000000');
  ok(await http.post('/api/owner/auto/used-stock').set(auth(owner.token)).send({ count: 6, reason: 'CORE 10.0 teszt használt készlet' }));
}, 300000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('Katalógus és rendszám', () => {
  it('13 kategória, sablonok, nincs kitalált GTA VI azonosító; tulajdonosi módosítás csak indoklással, auditálva, visszamenőleges árváltozás nélkül', async () => {
    const cat = ok(await http.get('/api/auto/catalog')).body;
    expect(new Set(cat.items.map((x: any) => x.category)).size).toBe(13);
    expect(cat.items.every((x: any) => !x.platformMap?.gta6)).toBe(true);
    expect(cat.items.filter((x: any) => x.licenseStatus === 'LICENCELT').length).toBe(0);
    expect(ok(await http.get('/api/auto/plates')).body.items.length).toBe(16)  // CORE 11.0: +REGI, +EGYEDI, +CEGES (szándékos változás, 0042);
    const P1 = await makePlayer();
    const b = ok(await A(P1, 'dealer/buy', { modelCode: 'VOLTA_E1', idempotencyKey: key() })).body;
    expect(b.plate).toMatch(/^[A-Z]{4}-\d{3}$|^[A-Z]{3}-\d{3}$|^[A-Z]{2} [A-Z]{2}-\d{3}$/);
    expect(code(await http.patch('/api/owner/auto/models/VOLTA_E1').set(auth(owner.token)).send({ price: '999999' }))).toBe('REASON_REQUIRED');
    expect(code(await http.patch('/api/owner/auto/models/VOLTA_E1').set(auth(owner.token)).send({ platformMap: { fivem: 'asea', gta6: 'gta6_car_01' }, reason: 'kitalált azonosító próba' }))).toBe('NO_FAKE_GTA6_ID');
    ok(await http.patch('/api/owner/auto/models/VOLTA_E1').set(auth(owner.token)).send({ price: '999999', reason: 'Árkorrekció a 9.6-os profil szerint' }));
    expect((await veh(b.vehicleId)).purchase_price).not.toBe('999999');   // a meglévő jármű vételára nem változik
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='auto.catalog_update'`)).rows[0].n).toBeGreaterThan(0);
    expect(code(await http.patch('/api/owner/auto/models/VOLTA_E1').set(auth(P1.token)).send({ price: '1', reason: 'játékos próbálkozás' }))).toBeDefined();
    expect((await http.patch('/api/owner/auto/models/VOLTA_E1').set(auth(P1.token)).send({ price: '1', reason: 'játékos próbálkozás' })).status).toBe(403);
  });
});

describe('Jármű-duplikáció és párhuzamos vásárlás', () => {
  it('ugyanazzal a kulccsal 5 párhuzamos vásárlás = 1 jármű; két vevő ugyanarra a használt autóra = 1 nyer; a pénzmennyiség nem változik', async () => {
    const P1 = await makePlayer(), P2 = await makePlayer();
    const t0 = await total(); const k = key();
    const rs = await Promise.all([1, 2, 3, 4, 5].map(() => A(P1, 'dealer/buy', { modelCode: 'PANNON_START', idempotencyKey: k })));
    rs.forEach(ok);
    expect(new Set(rs.map((r: any) => r.body.vehicleId)).size).toBe(1);
    expect((await pg.query(`SELECT count(*)::int n FROM vehicles WHERE owner_character_id=$1`, [P1.uuid])).rows[0].n).toBe(1);
    const used = ok(await http.get('/api/auto/used')).body.items[0];
    const [a, b] = await Promise.all([A(P1, `used/${used.id}/buy`, { idempotencyKey: key() }), A(P2, `used/${used.id}/buy`, { idempotencyKey: key() })]);
    const wins = [a, b].filter((r) => r.status === 200);
    expect(wins.length).toBe(1); expect(code([a, b].find((r) => r.status !== 200))).toBe('ALREADY_SOLD');
    expect(await total()).toBe(t0);
  });
});

describe('Elfogadási folyamat: használt autó → tankolás → kopás → szerviz → műszaki vizsga → eladás', () => {
  it('a teljes életút valódi főkönyvvel és készlettel', async () => {
    const C = await makePlayer(), M = await makePlayer(), B = await makePlayer();
    const t0 = await total();
    const used = ok(await http.get('/api/auto/used')).body.items.find((x: any) => x.fuel_type === 'BENZIN');
    const buy = ok(await A(C, `used/${used.id}/buy`, { idempotencyKey: key(), expectedPrice: String(used.price) })).body;
    const vid = buy.vehicleId || used.id;
    const v0 = await veh(vid); expect(v0.owner_character_id).toBe(C.uuid);
    expect(ok(await AG(C, 'keys')).body.items.some((x: any) => x.vehicle_id === vid && x.kind === 'MESTER')).toBe(true);
    // tankolás az állami kúton (adapter-esemény); kettős esemény = egy tankolás
    await pg.query(`UPDATE vehicles SET fuel_l = 5 WHERE id=$1`, [vid]);
    const ref = `fuel-${randomUUID()}`; const c0 = await bal(C.uuid);
    const [f1, f2] = await Promise.all([bridge('VEHICLE_REFUEL', { characterId: C.cid, vehicleId: vid, station: 'ALLAMI_KUT_RAKOCZI', qty: 20, eventRef: ref }), bridge('VEHICLE_REFUEL', { characterId: C.cid, vehicleId: vid, station: 'ALLAMI_KUT_RAKOCZI', qty: 20, eventRef: ref })]);
    const r1 = accepted(f1); accepted(f2);
    expect((await pg.query(`SELECT count(*)::int n FROM fuel_sales WHERE vehicle_id=$1`, [vid])).rows[0].n).toBe(1);
    expect(c0 - await bal(C.uuid)).toBe(BigInt(r1.total));
    expect(Number((await veh(vid)).fuel_l)).toBeCloseTo(25, 1);
    // rossz üzemanyag
    expect(JSON.stringify(await bridge('VEHICLE_REFUEL', { characterId: C.cid, vehicleId: vid, station: 'ALLAMI_KUT_RAKOCZI', fuel: 'DIZEL', qty: 5, eventRef: `f-${randomUUID()}` }))).toContain('WRONG_FUEL');
    // vezetés: km + fogyasztás + kopás; fékkopás + baleseti sérülés
    const km0 = Number(v0.mileage_km); await rewind(vid, 5);
    const d1 = accepted(await tele(C, vid, km0 + 300, { damage: { brakes: 55, body: 10 }, accident: { severity: 2 } }));
    expect(d1.deltaKm).toBe(300); expect(d1.accident).toMatch(/^BAL-/);
    const v1 = await veh(vid); expect(Number(v1.fuel_l)).toBeLessThan(25); expect(Number(v1.brakes_pct)).toBeLessThan(40);
    // km-óra visszatekerés és hihetetlen ugrás elutasítva (adatbázis-trigger is védi)
    const rb = accepted(await tele(C, vid, km0 + 100)); expect(rb.rejected).toBe('ODOMETER_ROLLBACK');
    const jump = accepted(await tele(C, vid, km0 + 300 + 90000)); expect(jump.rejected).toBe('ODOMETER_IMPLAUSIBLE');
    await expect(pg.query(`UPDATE vehicles SET mileage_km = 10 WHERE id=$1`, [vid])).rejects.toThrow();
    // műszaki vizsga: a kopott fék miatt bukik
    const insp1 = ok(await http.post(`/api/gov/transport/vehicles/${vid}/inspection`).set(auth(C.token)).send({ characterId: C.cid })).body;
    expect(insp1.passed).toBe(false);
    // szerviz: fékcsere – alkatrész nélkül nem zárható, alkatrésszel igen, a készlet egyszer csökken
    const SHOP = await company(O, 'Fékmester Kft', ['WAREHOUSE']); const ct = await hire(O, SHOP.b, M, 'AUTOSZERELO');
    await addStock(SHOP.sites.WAREHOUSE, 'FEKBETET', 3); await addStock(SHOP.sites.WAREHOUSE, 'FEKTARCSA', 3);
    const r = ok(await w(C, 'service', { workshop: SHOP.b, plate: v1.plate, complaint: 'Gyenge a fék', kind: 'FEKCSERE', via: 'PHONE' })).body;
    await onShift(M, ct); ok(await w(M, `tasks/${r.task}/claim`));
    const ord = (await pg.query(`SELECT diagnosis FROM service_orders WHERE public_id=$1`, [r.order])).rows[0];
    expect(JSON.stringify(ord.diagnosis)).toContain('FEKBETET');
    const price = async (i: string) => (await pg.query(`SELECT base_price::text p FROM item_catalog WHERE code=$1`, [i])).rows[0].p;
    ok(await w(M, `service/tasks/${r.task}/quote`, { parts: [{ item: 'FEKBETET', qty: 1, unitPrice: await price('FEKBETET') }, { item: 'FEKTARCSA', qty: 1, unitPrice: await price('FEKTARCSA') }], laborMinutes: 60, laborRate: '6000' }));
    ok(await w(C, `service/${r.order}/approve`, { approve: true }));
    const adv = await Promise.all([w(M, `tasks/${r.task}/advance`, { to: 'IN_REPAIR' }), w(M, `tasks/${r.task}/advance`, { to: 'IN_REPAIR' })]);   // alkatrész-duplikáció próba
    expect(adv.filter((x: any) => x.status === 200).length).toBeGreaterThanOrEqual(1);
    expect(await stockOf(SHOP.sites.WAREHOUSE, 'FEKBETET')).toBe(2); expect(await stockOf(SHOP.sites.WAREHOUSE, 'FEKTARCSA')).toBe(2);
    await ago(r.task, 70); ok(await w(M, `tasks/${r.task}/advance`, { to: 'DONE' }));
    const v2 = await veh(vid); expect(Number(v2.brakes_pct)).toBe(100);
    const det = ok(await AG(C, `vehicles/${vid}`)).body;
    expect(det.serviceLog.some((x: any) => x.kind === 'FEKCSERE')).toBe(true);
    expect((await pg.query(`SELECT count(*)::int n FROM vehicle_parts_installed WHERE vehicle_id=$1`, [vid])).rows[0].n).toBe(0);
    // karosszéria a 10%-os sérülés után még megfelel → vizsga átmegy
    const insp2 = ok(await http.post(`/api/gov/transport/vehicles/${vid}/inspection`).set(auth(C.token)).send({ characterId: C.cid })).body;
    expect(insp2.passed).toBe(true);
    // eladás a meglévő piactéren: a régi kulcs érvénytelen, a vevő kap mesterkulcsot
    const lst = ok(await http.post('/api/market/listings').set(auth(C.token)).send({ characterId: C.cid, assetType: 'VEHICLE', assetId: vid, price: '400000', title: 'Szervizelt használt autó' })).body;
    const lid = lst.id || lst.publicId || lst.listing;
    ok(await http.post(`/api/market/listings/${lid}/buy`).set(auth(B.token)).send({ characterId: B.cid, idempotencyKey: key() }));
    expect((await veh(vid)).owner_character_id).toBe(B.uuid);
    expect(JSON.stringify(await tele(C, vid, Number(v2.mileage_km) + 1))).toContain('NOT_AUTHORIZED_DRIVER');
    await rewind(vid, 1); accepted(await tele(B, vid, Number(v2.mileage_km) + 20));
    expect(await total()).toBe(t0);
  }, 120000);
});

describe('Szerviz: alkatrész nélkül nincs szerelés', () => {
  it('a kötelező alkatrész nélküli árajánlattal a munka nem zárható le (PARTS_MISSING), a jármű állapota nem változik', async () => {
    const C = await makePlayer(), M = await makePlayer();
    const b = ok(await A(C, 'dealer/buy', { modelCode: 'PANNON_START', idempotencyKey: key() })).body;
    await pg.query(`UPDATE vehicles SET tires_pct = 20 WHERE id=$1`, [b.vehicleId]);
    const SHOP = await company(O, 'Gumis Bt', ['WAREHOUSE']); const ct = await hire(O, SHOP.b, M, 'AUTOSZERELO');
    const r = ok(await w(C, 'service', { workshop: SHOP.b, plate: b.plate, complaint: 'Kopott gumi', kind: 'GUMICSERE', via: 'PHONE' })).body;
    await onShift(M, ct); ok(await w(M, `tasks/${r.task}/claim`));
    ok(await w(M, `service/tasks/${r.task}/quote`, { parts: [], laborMinutes: 30, laborRate: '6000' }));
    ok(await w(C, `service/${r.order}/approve`, { approve: true })); ok(await w(M, `tasks/${r.task}/advance`, { to: 'IN_REPAIR' }));
    await ago(r.task, 40);
    expect(code(await w(M, `tasks/${r.task}/advance`, { to: 'DONE' }))).toBe('PARTS_MISSING');
    expect(Number((await veh(b.vehicleId)).tires_pct)).toBe(20);
  });
});

describe('Jogosulatlan használat, hamis események, adapter-izoláció', () => {
  it('kulcs nélkül nincs telemetria/tankolás; Mock nem fér élő fiókhoz; FiveM-kód nincs a magban', async () => {
    const Own = await makePlayer(), Thief = await makePlayer(), Live = await makePlayer('5000000', false);
    const v = ok(await A(Own, 'dealer/buy', { modelCode: 'PANNON_START', idempotencyKey: key() })).body;
    expect(JSON.stringify(await tele(Thief, v.vehicleId, 50))).toContain('NOT_AUTHORIZED_DRIVER');
    expect(JSON.stringify(await bridge('VEHICLE_REFUEL', { characterId: Thief.cid, vehicleId: v.vehicleId, station: 'ALLAMI_KUT_RAKOCZI', eventRef: `x-${randomUUID()}` }))).toContain('NO_KEY');
    const lv = ok(await A(Live, 'dealer/buy', { modelCode: 'PANNON_START', idempotencyKey: key() })).body;
    expect(JSON.stringify(await tele(Live, lv?.vehicleId || v.vehicleId, 10))).toContain('MOCK_LIVE_ACCOUNT');
    // hiányos / hamis payload
    expect(JSON.stringify(await bridge('VEHICLE_TELEMETRY', { characterId: Own.cid, vehicleId: v.vehicleId }))).toContain('BRIDGE_PAYLOAD');
    // aláírás nélküli kliens-esemény
    expect((await http.post('/api/bridge/v1/events').send({ type: 'VEHICLE_TELEMETRY', payload: {} })).status).toBeGreaterThanOrEqual(400);
    // pótkulcs: a megosztott kulccsal a barát vezethet, visszavonás után nem
    const k = ok(await A(Own, `vehicles/${v.vehicleId}/keys`, { to: Thief.cid, idempotencyKey: key() })).body;
    accepted(await tele(Thief, v.vehicleId, 5));
    ok(await A(Own, `keys/${k.key}/revoke`));
    await rewind(v.vehicleId, 1); expect(JSON.stringify(await tele(Thief, v.vehicleId, 10))).toContain('NOT_AUTHORIZED_DRIVER');
    // izoláció: az automotive mag nem importál FiveM-kódot
    const dir = join(__dirname, '../src/automotive');
    for (const f of readdirSync(dir)) expect(readFileSync(join(dir, f), 'utf8')).not.toMatch(/from '\.\.\/fivem/);
  });
});

describe('Finanszírozás: részlet, késés, visszavétel, előtörlesztés; terhelt jármű nem adható el', () => {
  it('a részletes autó nem hirdethető / ajándékozható; 3 elmaradt részlet → visszavétel', async () => {
    const P1 = await makePlayer('260000'), P2 = await makePlayer();
    const t0 = await total();
    const down = (await bal(P1.uuid)) - 30000n;   // az önrész után 30 000 NFt marad: 1 részletre elég, a 2.-ra nem
    const b = ok(await A(P1, 'dealer/buy', { modelCode: 'PANNON_START', idempotencyKey: key(), financing: { kind: 'RESZLET', periods: 12, downPayment: down.toString() } })).body;
    expect(b.contract).toMatch(/^SZERZ-/);
    expect((await veh(b.vehicleId)).finance_lock).toBe(b.contract);
    expect(code(await http.post('/api/market/listings').set(auth(P1.token)).send({ characterId: P1.cid, assetType: 'VEHICLE', assetId: b.vehicleId, price: '100000', title: 'Részletes autó eladó' }))).toBe('VEHICLE_ENCUMBERED');
    expect(code(await http.post(`/api/vehicles/${b.vehicleId}/gift`).set(auth(P1.token)).send({ characterId: P1.cid, to: P2.cid }))).toBe('VEHICLE_ENCUMBERED');
    // egy részlet befizetése
    ok(await A(P1, `contracts/${b.contract}/pay`));
    // a vevő kiüríti a számláját → a beszedés 3-szor elmarad → visszavétel
    expect(await bal(P1.uuid)).toBeLessThan(BigInt(b.installment));
    for (let i = 0; i < 3; i++) { await pg.query(`UPDATE vehicle_contracts SET next_due_at = now() - interval '3 days' WHERE public_id=$1`, [b.contract]); ok(await http.post('/api/owner/auto/tick').set(auth(owner.token))); }
    const k = (await pg.query(`SELECT status, missed FROM vehicle_contracts WHERE public_id=$1`, [b.contract])).rows[0];
    expect(k.status).toBe('REPOSSESSED');
    const v = await veh(b.vehicleId); expect(v.owner_character_id).toBeNull(); expect(v.owner_institution_id).not.toBeNull(); expect(v.finance_lock).toBeNull();
    expect((await pg.query(`SELECT source FROM used_car_stock WHERE vehicle_id=$1 AND sold_at IS NULL`, [b.vehicleId])).rows[0].source).toBe('VISSZAVETEL');
    expect(JSON.stringify(await tele(P1, b.vehicleId, 10))).toContain('NOT_AUTHORIZED_DRIVER');
    expect(await total()).toBe(t0);
  });
  it('előtörlesztés lezárja a szerződést és feloldja a terhelést', async () => {
    const P1 = await makePlayer('9000000');
    const b = ok(await A(P1, 'dealer/buy', { modelCode: 'PANNON_START', idempotencyKey: key(), financing: { kind: 'RESZLET', periods: 8, downPayment: '300000' } })).body;
    ok(await A(P1, `contracts/${b.contract}/prepay`, { idempotencyKey: key() }));
    expect((await veh(b.vehicleId)).finance_lock).toBeNull();
    expect((await pg.query(`SELECT status FROM vehicle_contracts WHERE public_id=$1`, [b.contract])).rows[0].status).toBe('PAID');
  });
  it('állami kezdőautó-lízing: kikapcsolva elutasít; bekapcsolva csak valós keretből, fiókonként egyszer', async () => {
    const N = await makePlayer('100000');
    expect(code(await A(N, 'starter-lease', { idempotencyKey: key() }))).toBe('PROGRAM_DISABLED');
    await setS('starter_lease_enabled', 1);
    expect(code(await A(N, 'starter-lease', { idempotencyKey: key() }))).toBe('BUDGET_EXHAUSTED');
    const period = new Date().toISOString().slice(0, 7);
    ok(await http.post('/api/owner/auto/starter-budget').set(auth(owner.token)).send({ period, amount: '5000000', reason: 'Kezdőautó-program keret' }));
    ok(await A(N, 'starter-lease', { idempotencyKey: key() }));
    expect(code(await A(N, 'starter-lease', { idempotencyKey: key() }))).toBe('ALREADY_USED');
    await setS('starter_lease_enabled', 0);
  });
});

describe('Biztosítási visszaélés, útdíj, parkolás', () => {
  it('casco nélküli / tulajdonos által rögzített / kettős kárbejelentés elutasítva; érvényes kár egyszer fizet', async () => {
    const P1 = await makePlayer();
    const b = ok(await A(P1, 'dealer/buy', { modelCode: 'TISZA_KOMBI', idempotencyKey: key() })).body;
    accepted(await tele(P1, b.vehicleId, 5));
    await rewind(b.vehicleId, 2);
    const a1 = accepted(await tele(P1, b.vehicleId, 40, { damage: { body: 30 }, accident: { severity: 3 } })).accident;
    expect(ok(await A(P1, 'claims', { accident: a1 })).body.status).toBe('REJECTED');   // nem volt casco a baleset idején
    ok(await A(P1, 'casco', { vehicleId: b.vehicleId, days: 30, idempotencyKey: key() }));
    await rewind(b.vehicleId, 2);
    const a2 = accepted(await tele(P1, b.vehicleId, 80, { damage: { body: 20 }, accident: { severity: 2 } })).accident;
    const [x, y] = await Promise.all([A(P1, 'claims', { accident: a2 }), A(P1, 'claims', { accident: a2 })]);
    const paid = [x, y].filter((r) => r.status === 200 && r.body.status === 'PAID');
    expect(paid.length).toBe(1); expect(code([x, y].find((r) => r !== paid[0]))).toBe('CLAIM_EXISTS');
    await pg.query(`INSERT INTO vehicle_accidents(public_id, vehicle_id, source, severity, damage, odometer_km) VALUES ('BAL-HAMIS1', $1, 'OWNER', 3, '{"body":50}', 80)`, [b.vehicleId]);
    expect(ok(await A(P1, 'claims', { accident: 'BAL-HAMIS1' })).body.status).toBe('REJECTED');
    await pg.query(`INSERT INTO vehicle_accidents(public_id, vehicle_id, source, severity, damage, odometer_km, at) VALUES ('BAL-REGI01', $1, 'MOCK_ADAPTER', 3, '{"body":40}', 80, now() - interval '20 days')`, [b.vehicleId]);
    await pg.query(`UPDATE vehicles SET casco_until = CURRENT_DATE + 30 WHERE id=$1`, [b.vehicleId]);
    const late = ok(await A(P1, 'claims', { accident: 'BAL-REGI01' })).body; expect(late.status).toBe('REJECTED');
  });
  it('autópálya-matrica nélkül tartozás keletkezik; matricával nem; parkolás díja az önkormányzathoz', async () => {
    const P1 = await makePlayer();
    const b = ok(await A(P1, 'dealer/buy', { modelCode: 'PANNON_START', idempotencyKey: key() })).body;
    const ref = `toll-${randomUUID()}`;
    const t1 = accepted(await bridge('TOLL_PASSAGE', { characterId: P1.cid, vehicleId: b.vehicleId, road: 'M1', eventRef: ref }));
    expect(t1.paid === true ? BigInt(t1.fee) > 0n : BigInt(t1.debt) > 0n).toBe(true);
    accepted(await bridge('TOLL_PASSAGE', { characterId: P1.cid, vehicleId: b.vehicleId, road: 'M1', eventRef: ref }));
    expect((await pg.query(`SELECT count(*)::int n FROM toll_passages WHERE vehicle_id=$1`, [b.vehicleId])).rows[0].n).toBe(1);
    ok(await A(P1, 'toll/pay', { vehicleId: b.vehicleId }));
    ok(await A(P1, 'vignette', { vehicleId: b.vehicleId, kind: 'HETI', idempotencyKey: key() }));
    const t2 = accepted(await bridge('TOLL_PASSAGE', { characterId: P1.cid, vehicleId: b.vehicleId, road: 'M1', eventRef: `toll-${randomUUID()}` }));
    expect(t2.covered).toBe('VIGNETTE');
    const z = ok(await http.get('/api/auto/parking/zones')).body.items[0];
    ok(await A(P1, 'parking/start', { vehicleId: b.vehicleId, zone: z.code }));
    await pg.query(`UPDATE parking_sessions SET started_at = started_at - interval '2 hours' WHERE vehicle_id=$1`, [b.vehicleId]);
    const st = ok(await A(P1, 'parking/stop', { vehicleId: b.vehicleId })).body;
    expect(BigInt(st.fee)).toBeGreaterThan(0n);
  });
});

describe('Szerver-újraindítás', () => {
  it('újraindítás után az állapot megmarad, az idempotens kérések visszajátszanak', async () => {
    const P1 = await makePlayer(); const k = key();
    const b = ok(await A(P1, 'dealer/buy', { modelCode: 'PANNON_START', idempotencyKey: k })).body;
    await app.close(); await boot();
    const again = ok(await A(P1, 'dealer/buy', { modelCode: 'PANNON_START', idempotencyKey: k })).body;
    expect(again.vehicleId).toBe(b.vehicleId); expect(again.replayed).toBe(true);
    expect(ok(await AG(P1, 'vehicles')).body.items.length).toBe(1);
  }, 60000);
});

describe('CORE 9.6 – NPC-taxi kapu', () => {
  it('alapértelmezésben kikapcsolt; bekapcsolva a napi keret és az elérhető sofőrök korlátozzák, minden díj letétből', async () => {
    const { DemandService } = require('../src/workforce/demand.service');
    const d = app.get(DemandService);
    expect((await pg.query(`SELECT value::text AS value FROM economy_settings WHERE key='demand_taxi_live'`)).rows[0]?.value ?? '0').toMatch(/0/);
    const g = await biz.dbs.tx((t: any) => d.taxiGate(t, new Date().toISOString().slice(0, 10)));
    expect(g.maxOrders).toBe(0);   // nincs taxis sofőr → nincs NPC-utas
    expect(BigInt(g.budgetLeft)).toBeLessThanOrEqual(2_000_000n);
  });
});
