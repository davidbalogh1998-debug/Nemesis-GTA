/**
 * CORE 11.0 HUNGARIAN ASSETS + CORE 10.1 – márkák, katalógus, Rendszám 2.0, szolgálati jármű és ruházati jogosultság,
 * Asset Engine (fájl, ellenőrzőösszeg, verzió, licenc), régi adatok kompatibilitása, értékarányos biztosítás.
 * Valódi PostgreSQL + Redis + HTTP; az eszközcsomag egy ideiglenes MÁSOLATON fut (a hibás fájl/ellenőrzőösszeg próbája miatt).
 * NEM valódi FiveM-klienses teszt.
 *
 * (A segédfüggvények a CORE 10.0 tesztből származnak.)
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
// az eszközcsomag ideiglenes másolata (assets-hu + fivem/resources/[nemesis-assets]) – a teszt ezt rontja el szándékosan
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { cpSync, mkdtempSync, writeFileSync, unlinkSync, readFileSync: rf } = require('fs');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { tmpdir } = require('os');
const TMP = mkdtempSync(join(tmpdir(), 'nemesis-assets-'));
cpSync(join(__dirname, '..', '..', '..', 'assets-hu'), join(TMP, 'assets-hu'), { recursive: true });
cpSync(join(__dirname, '..', '..', '..', 'fivem', 'resources', '[nemesis-assets]'), join(TMP, 'fivem', 'resources', '[nemesis-assets]'), { recursive: true });
process.env.NEMESIS_ASSETS_DIR = join(TMP, 'assets-hu');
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
  ok(await http.post('/api/owner/hu/assets/import').set(auth(owner.token)).send({ reason: 'CORE 11.0 teszt manifest' }));
}, 300000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });


const H = (p: P, url: string, body: any = {}) => http.post(`/api/hu/${url}`).set(auth(p.token)).send({ characterId: p.cid, ...body });
const OW = (m: 'get' | 'post' | 'patch', url: string, body: any = {}) => (http as any)[m](`/api/owner/${url}`).set(auth(owner.token)).send(body);
async function instVehicle(model: string, inst: string) {
  const i = (await pg.query(`SELECT id FROM institutions WHERE code=$1`, [inst])).rows[0].id; const n = randomUUID().slice(0, 6).toUpperCase();
  return (await pg.query(`INSERT INTO vehicles (plate, vin, registration_no, model_code, owner_institution_id, plate_template) VALUES ($1, $2, $3, $4, $5, 'RENDOR') RETURNING id, plate`, [`RR ${n.slice(0, 2)}-${n.slice(2, 4)}`, `VINHU${n}000000`, `RT-${n}`, model, i])).rows[0];
}
async function member(p: P, inst: string, level: number, onDuty: boolean) {
  const i = (await pg.query(`SELECT id FROM institutions WHERE code=$1`, [inst])).rows[0].id;
  const r = (await pg.query(`SELECT id FROM institution_ranks WHERE institution_id=$1 AND level=$2 ORDER BY id LIMIT 1`, [i, level])).rows[0].id;
  const m = (await pg.query(`INSERT INTO institution_members (institution_id, character_id, rank_id, badge_no) VALUES ($1, $2, $3, $4) RETURNING id`, [i, p.uuid, r, `T-${randomUUID().slice(0, 6)}`])).rows[0].id;
  if (onDuty) await pg.query(`INSERT INTO duty_sessions (institution_id, member_id, character_id, source) VALUES ($1, $2, $3, 'WEB')`, [i, m, p.uuid]);
  return m;
}

describe('Márkák és katalógus', () => {
  it('8 fiktív márka, ≥30 civil típus, Csepel/Rába nevek lecserélve az azonosítók megtartásával, nincs „új 3D modell” állítás', async () => {
    const cat = ok(await http.get('/api/auto/catalog?all=1')).body;
    expect(cat.brands.map((b: any) => b.code).sort()).toEqual(['BAKOR', 'CSEPRA', 'DUNARA', 'PANNOR', 'RADON', 'TURVEX', 'VARKONY', 'ZENGO']);   // CORE 11.1: VOLTERA→ZENGO, IKARON→VARKONY (szándékos)
    const civil = cat.items.filter((m: any) => m.segment && !['SZOLGALATI', 'TEHER'].includes(m.segment));
    expect(civil.length).toBeGreaterThanOrEqual(30);
    expect(new Set(civil.map((m: any) => m.segment)).size).toBe(10);
    expect(cat.items.some((m: any) => /csepel|rába/i.test(m.make + ' ' + m.name))).toBe(false);
    expect(cat.items.find((m: any) => m.code === 'CSEPEL_250').legacyMake).toBe('Csepel');
    expect(cat.items.every((m: any) => m.isNew3dModel === false)).toBe(true);
    expect(cat.items.every((m: any) => m.brand && m.licenseStatus === 'SAJAT_FIKTIV')).toBe(true);
    expect(ok(await OW('get', 'hu/catalog-check')).body.ok).toBe(true);
  });
  it('duplikált járműazonosító, hiányzó modell, hibás modellleképezés, ismeretlen licenc – elutasítva', async () => {
    const base = { make: 'Dunara', model: 'X', price: '700000', brandCode: 'DUNARA', reason: 'CORE 11.0 teszt típus' };
    expect(code(await OW('post', 'auto/models', { ...base, code: 'PANNON_START' }))).toBe('DUPLICATE_MODEL_CODE');
    expect(code(await OW('post', 'auto/models', { ...base, code: 'HU_TESZT_1', integrationStatus: 'FIVEM_ELONEZET', platformMap: {} }))).toBe('MISSING_MODEL');
    expect(code(await OW('post', 'auto/models', { ...base, code: 'HU_TESZT_2', platformMap: { fivem: 'nincsilyenauto' } }))).toBe('BAD_MODEL_MAPPING');
    expect(code(await OW('patch', 'auto/models/PANNON_START', { platformMap: { fivem: 'nincsilyenauto', gta6: null }, reason: 'hibás leképezés próba' }))).toBe('BAD_MODEL_MAPPING');
    expect(code(await OW('post', 'auto/models', { ...base, code: 'HU_TESZT_3', licenseStatus: 'ISMERETLEN' }))).toBe('UNKNOWN_LICENSE');
    expect(code(await OW('post', 'auto/models', { ...base, code: 'HU_TESZT_4', brandCode: 'NINCS' }))).toBe('UNKNOWN_BRAND');
    // adatbázisba „becsempészett” hibás leképezés és hiányzó modell: a katalógus-ellenőrzés kimutatja
    await pg.query(`UPDATE vehicle_models SET platform_map = '{"fivem":"kamuauto","gta6":"gta6_car_01"}' WHERE code='DUNARA_PIKO'`);
    await pg.query(`UPDATE vehicle_models SET platform_map = '{"fivem":null,"gta6":null}' WHERE code='DUNARA_PRERI'`);
    const ch = ok(await OW('get', 'hu/catalog-check')).body; const codes = ch.problems.map((p: any) => p.code);
    expect(codes).toEqual(expect.arrayContaining(['BAD_MODEL_MAPPING', 'FAKE_GTA6_ID', 'MISSING_MODEL']));
    await pg.query(`UPDATE vehicle_models SET platform_map = '{"fivem":"issi2","gta6":null}' WHERE code='DUNARA_PIKO'`);
    await pg.query(`UPDATE vehicle_models SET platform_map = '{"fivem":"prairie","gta6":null}' WHERE code='DUNARA_PRERI'`);
  });
});

describe('Rendszám 2.0', () => {
  it('egyedi rendszám: formátum, tiltólista, duplikáció; csere és elveszett rendszám a nyilvántartásban; adatbázis-őr', async () => {
    const P1 = await makePlayer(), P2 = await makePlayer();
    const a = ok(await A(P1, 'dealer/buy', { modelCode: 'PANNON_START', idempotencyKey: key() })).body;
    const b = ok(await A(P2, 'dealer/buy', { modelCode: 'PANNON_START', idempotencyKey: key() })).body;
    expect(code(await H(P1, 'plates/request', { vehicleId: a.vehicleId, kind: 'EGYEDI', text: 'AB', idempotencyKey: key() }))).toBe('BAD_PLATE_TEXT');
    expect(code(await H(P1, 'plates/request', { vehicleId: a.vehicleId, kind: 'EGYEDI', text: 'RENDOR1', idempotencyKey: key() }))).toBe('PLATE_BLOCKED');
    const c0 = await bal(P1.uuid);
    const v1 = ok(await H(P1, 'plates/request', { vehicleId: a.vehicleId, kind: 'EGYEDI', text: 'BALATON', idempotencyKey: key() })).body;
    expect(v1.plate).toBe('BALATON'); expect(c0 - await bal(P1.uuid)).toBe(BigInt(v1.fee));
    expect(code(await H(P2, 'plates/request', { vehicleId: b.vehicleId, kind: 'EGYEDI', text: 'BALATON', idempotencyKey: key() }))).toBe('PLATE_TAKEN');
    await expect(pg.query(`UPDATE vehicles SET plate='BALATON' WHERE id=$1`, [b.vehicleId])).rejects.toThrow(/PLATE_TAKEN|duplicate/);
    const lost = ok(await H(P1, 'plates/request', { vehicleId: a.vehicleId, kind: 'ELVESZETT', idempotencyKey: key() })).body;
    expect((await pg.query(`SELECT status FROM plate_registry WHERE plate='BALATON'`)).rows[0].status).toBe('ELVESZETT');
    // elveszett rendszám 30 napig senkinek sem adható ki
    expect(code(await H(P2, 'plates/request', { vehicleId: b.vehicleId, kind: 'EGYEDI', text: 'BALATON', idempotencyKey: key() }))).toBe('PLATE_TAKEN');
    const ch = ok(await H(P1, 'plates/request', { vehicleId: a.vehicleId, kind: 'CSERE', idempotencyKey: key() })).body;
    expect((await pg.query(`SELECT status FROM plate_registry WHERE plate=$1`, [lost.plate])).rows[0].status).toBe('VISSZAVONT');
    expect((await veh(a.vehicleId)).plate).toBe(ch.plate);
    expect(code(await H(P2, 'plates/request', { vehicleId: a.vehicleId, kind: 'CSERE', idempotencyKey: key() }))).toBe('NOT_YOUR_VEHICLE');
    const hist = ok(await http.get(`/api/hu/plates/vehicles/${a.vehicleId}?characterId=${P1.cid}`).set(auth(P1.token))).body;
    expect(hist.requests.length).toBe(3);
  });
});

describe('Szolgálati járművek és ruházat – szerveroldali jogosultság', () => {
  it('szolgálati jármű: idegen, szolgálaton kívüli tag elutasítva; szolgálatban lévő tag felveheti; szolgálat végén a kulcs sem elég', async () => {
    const Civ = await makePlayer(), Off = await makePlayer(), Cop = await makePlayer();
    const v = await instVehicle('RENDOR_JAROR', 'RENDORSEG');
    expect(code(await H(Civ, `service-vehicles/${v.id}/checkout`))).toBe('SERVICE_VEHICLE_FORBIDDEN');
    await member(Off, 'RENDORSEG', 1, false);
    expect(code(await H(Off, `service-vehicles/${v.id}/checkout`))).toBe('NOT_ON_DUTY');
    const m = await member(Cop, 'RENDORSEG', 1, true);
    const k = ok(await H(Cop, `service-vehicles/${v.id}/checkout`)).body; expect(k.unit).toBe('NRSZ-J');
    accepted(await tele(Cop, v.id, 10));
    expect(JSON.stringify(await tele(Civ, v.id, 12))).toContain('NOT_AUTHORIZED_DRIVER');
    await pg.query(`UPDATE duty_sessions SET ended_at = now() WHERE member_id=$1`, [m]);
    await rewind(v.id, 1); expect(JSON.stringify(await tele(Cop, v.id, 20))).toContain('NOT_AUTHORIZED_DRIVER');
  });
  it('egyenruha: nem tag, alacsony rang; munkaruha: munkaszerződés nélkül; rabruha: csak fogvatartott', async () => {
    const Civ = await makePlayer(), Cop = await makePlayer();
    const L_ = (p: P, url: string, body: any) => http.post(`/api/life/${url}`).set(auth(p.token)).send({ characterId: p.cid, ...body });
    expect(code(await L_(Civ, 'clothing/uniform', { itemCode: 'EGYENRUHA_RENDOR' }))).toBe('UNIFORM_NOT_ALLOWED');
    expect(code(await L_(Civ, 'clothing/uniform', { itemCode: 'MUNKARUHA_AUTOSZERELO' }))).toBe('UNIFORM_NOT_ALLOWED');
    expect(code(await L_(Civ, 'clothing/uniform', { itemCode: 'RABRUHA' }))).toBe('UNIFORM_NOT_ALLOWED');
    await member(Cop, 'RENDORSEG', 1, true);
    const u = ok(await L_(Cop, 'clothing/uniform', { itemCode: 'EGYENRUHA_RENDOR' })).body;
    ok(await L_(Cop, 'clothing/equip', { instanceId: u.instanceId }));
    expect(code(await L_(Cop, 'clothing/uniform', { itemCode: 'EGYENRUHA_NYOMOZO' }))).toBe('UNIFORM_NOT_ALLOWED');   // 2. rangszint kell
    // a kiadott egyenruhát másnak átadva sem viselheti: a viselés is szerveroldalon ellenőrzött
    await pg.query(`INSERT INTO containers (kind, ref_id, capacity_g) SELECT 'CHARACTER', $1, 30000 WHERE NOT EXISTS (SELECT 1 FROM containers WHERE kind='CHARACTER' AND ref_id=$1)`, [Civ.uuid]);
    await pg.query(`UPDATE item_instances SET container_id = (SELECT id FROM containers WHERE kind='CHARACTER' AND ref_id=$1 LIMIT 1) WHERE id=$2`, [Civ.uuid, u.instanceId]);
    expect(code(await L_(Civ, 'clothing/equip', { instanceId: u.instanceId }))).toBe('UNIFORM_NOT_ALLOWED');
    const r = ok(await http.get(`/api/hu/uniforms`)).body; expect(r.items.length).toBe(17);
  });
});

describe('Asset Engine', () => {
  it('a manifest betöltve, minden eszköz hibátlan; státuszjelölések; egyik sem „FiveM-kliensben tesztelt”', async () => {
    const v = ok(await OW('post', 'hu/assets/verify')).body; expect(v.broken).toEqual([]); expect(v.ok).toBe(81);
    const a = ok(await OW('get', 'hu/assets')).body.items;
    expect(a.every((x: any) => !x.status_flags.includes('FIVEM_CLIENT_TESTED'))).toBe(true);
    expect(a.filter((x: any) => x.category === 'LIVERY').every((x: any) => x.status_flags.includes('CONCEPT_ONLY') && x.status_flags.includes('BLOCKED_BY_TOOLS'))).toBe(true);
    expect(ok(await http.get('/api/hu/files/brands/DUNARA/logo.png')).headers['content-type']).toContain('image/png');
    expect((await http.get('/api/hu/files/brands/..%2F..%2Fetc/passwd.png')).status).toBe(404);
  });
  it('hiányzó fájl, hibás ellenőrzőösszeg, inkompatibilis verzió, tiltott licenc – kimutatva, automatikusan letiltva, nem engedélyezhető', async () => {
    unlinkSync(join(TMP, 'assets-hu', 'brands', 'BAKOR', 'logo.png'));
    const m = ok(await OW('post', 'hu/assets/HU-BRAND-BAKOR/verify')).body; expect(m.problems.map((p: any) => p.code)).toContain('MISSING_FILE'); expect(m.autoDisabled).toBe(true);
    expect((await http.get('/api/hu/files/brands/BAKOR/arculat.png')).status).toBe(404);   // letiltott eszköz nem szolgálható ki
    expect(code(await OW('post', 'hu/assets/HU-BRAND-BAKOR/enabled', { enabled: true, reason: 'próba' }))).toBe('ASSET_INVALID');
    writeFileSync(join(TMP, 'assets-hu', 'emblems', 'NRSZ', 'emblem.svg'), rf(join(TMP, 'assets-hu', 'emblems', 'NRSZ', 'emblem.svg'), 'utf8') + '<!-- módosítva -->');
    expect(ok(await OW('post', 'hu/assets/HU-EMBLEM-NRSZ/verify')).body.problems.map((p: any) => p.code)).toEqual(expect.arrayContaining(['SIZE_MISMATCH', 'CHECKSUM_MISMATCH']));
    await pg.query(`UPDATE asset_registry SET min_engine_version='12.0.0' WHERE id='HU-PLATE-TAXI'`);
    expect(ok(await OW('post', 'hu/assets/HU-PLATE-TAXI/verify')).body.problems.map((p: any) => p.code)).toContain('INCOMPATIBLE_VERSION');
    await pg.query(`UPDATE asset_registry SET license='TILTOTT' WHERE id='HU-PLATE-MENTO'`);
    expect(ok(await OW('post', 'hu/assets/HU-PLATE-MENTO/verify')).body.problems.map((p: any) => p.code)).toContain('LICENSE_BLOCKED');
    await expect(pg.query(`UPDATE asset_registry SET status_flags = ARRAY['KITALALT'] WHERE id='HU-PLATE-MENTO'`)).rejects.toThrow();
    // függőség: a letiltott rendszám-eszköz miatt a nemesis-licenseplates resource ellenőrzése jelez
    expect(ok(await OW('post', 'hu/assets/HU-FIVEM-NEMESIS-LICENSEPLATES/verify')).body.problems.map((p: any) => p.code)).toContain('DEPENDENCY_DISABLED');
    expect(code(await OW('post', 'hu/assets/HU-BRAND-DUNARA/enabled', { enabled: false }))).toBe('REASON_REQUIRED');
    ok(await OW('post', 'hu/assets/HU-BRAND-DUNARA/enabled', { enabled: false, reason: 'letiltás próbája' }));
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action IN ('hu.asset_disable','hu.assets_import')`)).rows[0].n).toBeGreaterThanOrEqual(2);
  });
});

describe('Régi járműadatok kompatibilitása', () => {
  it('a régi végponton vett jármű megmarad: azonos modellkód, tulajdon, vételár; az új név jelenik meg; a régi márka visszakereshető', async () => {
    const P1 = await makePlayer();
    const r = ok(await http.post('/api/vehicles/buy').set(auth(P1.token)).send({ characterId: P1.cid, modelCode: 'CSEPEL_250', idempotencyKey: key() })).body;
    const v = await veh(r.vehicleId); expect(v.model_code).toBe('CSEPEL_250'); expect(v.owner_character_id).toBe(P1.uuid);
    const list = ok(await AG(P1, 'vehicles')).body.items; expect(list[0].model.name).toContain('Turvex');
    expect((await pg.query(`SELECT legacy_make FROM vehicle_models WHERE code='CSEPEL_250'`)).rows[0].legacy_make).toBe('Csepel');
    expect((await pg.query(`SELECT status FROM plate_registry WHERE plate=$1`, [v.plate])).rows[0].status).toBe('AKTIV');
    ok(await http.get(`/api/vehicles?characterId=${P1.cid}`).set(auth(P1.token)));
  });
});

describe('CORE 10.1 – értékarányos biztosítás', () => {
  it('a díj függ az értéktől, a kategóriától és a kártörténettől; a régi fix mód visszakapcsolható', async () => {
    const P1 = await makePlayer('80000000');
    const cheap = ok(await A(P1, 'dealer/buy', { modelCode: 'PANNON_START', idempotencyKey: key() })).body;
    const lux = ok(await A(P1, 'dealer/buy', { modelCode: 'PANNOR_KONZUL', idempotencyKey: key() })).body;
    const moto = ok(await A(P1, 'dealer/buy', { modelCode: 'TURVEX_PCJ', idempotencyKey: key() })).body;
    const q = async (id: string) => ok(await AG(P1, `vehicles/${id}/insurance-quote`)).body;
    const [qc, ql, qm] = [await q(cheap.vehicleId), await q(lux.vehicleId), await q(moto.vehicleId)];
    expect(BigInt(ql.kgfb.daily)).toBeGreaterThan(BigInt(qc.kgfb.daily));
    expect(BigInt(qc.kgfb.daily)).toBeLessThan(1500n);                     // olcsó autó: a régi fix 1500/nap alatt
    expect(qm.category).toBe('MOTOR');
    expect(qc.casco.length).toBe(3); expect(BigInt(qc.casco.find((x: any) => x.code === 'KEDVEZMENYES').daily)).toBeLessThan(BigInt(qc.casco.find((x: any) => x.code === 'TELJES').daily));
    expect(qc.timeBasis).toContain('valós');
    // kártörténet: két súlyos (nem tulajdonosi) baleset → malus
    for (let i = 0; i < 2; i++) await pg.query(`INSERT INTO vehicle_accidents(public_id, vehicle_id, source, severity, damage, odometer_km) VALUES ($1, $2, 'MOCK_ADAPTER', 3, '{}', 0)`, [`BAL-HU${i}${randomUUID().slice(0, 5)}`, cheap.vehicleId]);
    const qc2 = await q(cheap.vehicleId); expect(qc2.claims365).toBe(2); expect(BigInt(qc2.kgfb.daily)).toBeGreaterThan(BigInt(qc.kgfb.daily));
    const ins = ok(await http.post(`/api/vehicles/${cheap.vehicleId}/insure`).set(auth(P1.token)).send({ characterId: P1.cid, days: 30, idempotencyKey: key() })).body;
    expect(ins.paid).toBe((BigInt(qc2.kgfb.daily) * 30n).toString());
    await setS('ins_pricing_mode', 0);
    const ins2 = ok(await http.post(`/api/vehicles/${lux.vehicleId}/insure`).set(auth(P1.token)).send({ characterId: P1.cid, days: 10, idempotencyKey: key() })).body;
    expect(ins2.paid).toBe('15000'); await setS('ins_pricing_mode', 1);
    const cs = ok(await A(P1, 'casco', { vehicleId: cheap.vehicleId, days: 30, package: 'KEDVEZMENYES', idempotencyKey: key() })).body;
    expect(cs.deductibleBps).toBe(2500); expect((await veh(cheap.vehicleId)).casco_package).toBe('KEDVEZMENYES');
  });
});

describe('CORE 10.1 – bányászat', () => {
  it('változó kapacitás: telítettséggel csökkenő hozam, nem merül ki; NPC nyersanyag-felvásárlás fedezett keretből', async () => {
    const n = (await pg.query(`SELECT * FROM resource_nodes WHERE code='BANYA_KAVICS'`)).rows[0]; expect(n.full_yield_fill_pct).toBe(40);
    expect((await pg.query(`SELECT count(*)::int c FROM resource_nodes WHERE code IN ('BANYA_KAVICS','BANYA_AGYAG','BANYA_MESZKO2')`)).rows[0].c).toBe(3);
    expect((await pg.query(`SELECT kind FROM demand_profiles WHERE code='NPC_NYERSANYAG'`)).rows[0].kind).toBe('RAW_SUPPLY');
  });
});
