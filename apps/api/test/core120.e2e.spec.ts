/**
 * CORE 12.0 HUNGARIAN WORLD + CORE 11.1 – helyszínkezelő, épületkatalógus, épülethasználat jogosultsággal, reklámmotor (NFt),
 * világszerkesztő (validálás, publikálás, verzió-visszaállítás, import/export), játékadapter-leképezés, Asset Engine (world-hu),
 * fejlesztői pénzkibocsátás elkülönítése. Valódi PostgreSQL + Redis + HTTP; a grafikai csomag ideiglenes MÁSOLATON fut.
 * NEM valódi FiveM-klienses teszt.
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
const TMP = mkdtempSync(join(tmpdir(), 'nemesis-world-'));
cpSync(join(__dirname, '..', '..', '..', 'assets-hu'), join(TMP, 'assets-hu'), { recursive: true });
cpSync(join(__dirname, '..', '..', '..', 'fivem', 'resources', '[nemesis-assets]'), join(TMP, 'fivem', 'resources', '[nemesis-assets]'), { recursive: true });
cpSync(join(__dirname, '..', '..', '..', 'world-hu'), join(TMP, 'world-hu'), { recursive: true });
cpSync(join(__dirname, '..', '..', '..', 'fivem', 'resources', '[nemesis-world]'), join(TMP, 'fivem', 'resources', '[nemesis-world]'), { recursive: true });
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
  ok(await http.post('/api/owner/hu/assets/import').set(auth(owner.token)).send({ reason: 'CORE 12.0 teszt manifest (assets-hu + world-hu)' }));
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


const OWN = (m: 'get' | 'post' | 'put' | 'delete', url: string, body: any = {}, tok = owner.token) => (http as any)[m](`/api/owner/world/${url}`).set(auth(tok)).send(body);
const R = { reason: 'CORE 12.0 teszt' };
const bizBal = async (pub: string) => BigInt((await pg.query(`SELECT a.balance::text b FROM businesses b JOIN ledger_accounts a ON a.id = b.account_id WHERE b.public_id=$1`, [pub])).rows[0].b);
const policeHQ = async () => (await pg.query(`SELECT code FROM world_buildings WHERE name_hu='Nemesis Rendőr-főkapitányság'`)).rows[0].code as string;
const pointOf = async (b: string, kind: string) => (await pg.query(`SELECT code FROM world_points WHERE building_code=$1 AND kind=$2 LIMIT 1`, [b, kind])).rows[0].code as string;
const TMPW = join(TMP, 'world-hu');

describe('Helyszínkezelő és a meglévő térkép kompatibilitása', () => {
  it('meglévő helyszínek: a magyar térkép nevei változatlanok, az eredeti név csak igazolt forrásból, a régi térképi helyek megmaradnak és összekötve', async () => {
    const n = Number((await pg.query(`SELECT count(*) n FROM world_places`)).rows[0].n); expect(n).toBeGreaterThan(1500);
    const gyor = ok(await http.get('/api/world/places?q=győr&kind=VAROS')).body.items.find((p: any) => p.name_hu === 'Győr');
    expect(gyor.original_name).toBe('Port Gellhorn');
    // az eredeti név csak a térképforrásból jöhet (DB-kényszer: eredeti név ↔ forrásjelölés)
    const noOrig = (await pg.query(`SELECT code FROM world_places WHERE original_name IS NULL LIMIT 1`)).rows[0].code;
    await expect(pg.query(`UPDATE world_places SET original_name='Vice City' WHERE code=$1`, [noOrig])).rejects.toThrow(/original_needs_source/);
    const html = readFileSync(join(__dirname, '..', '..', 'web', 'src', 'map.html'), 'utf8');
    for (const p of (await pg.query(`SELECT name_hu FROM world_places WHERE source='MAGYAR_TERKEP' AND kind IN ('VAROS','FALU','KERULET','UTCA') ORDER BY random() LIMIT 40`)).rows)
      expect(html.includes(JSON.stringify(p.name_hu).slice(1, -1).replace(/^Budapest /, '').split(' – ')[0].replace(/ kerület.*/, ''))).toBe(true);
    // a régi térképi helyszínek (map_locations) érintetlenek, és az épületkatalógus hozzájuk kapcsolódik
    expect(ok(await http.get('/api/map/locations').set(auth(owner.token))).body.items.length).toBeGreaterThan(0);
    const linked = Number((await pg.query(`SELECT count(*) n FROM world_buildings WHERE map_location_id IS NOT NULL`)).rows[0].n); expect(linked).toBeGreaterThanOrEqual(8);
    const kinds = new Set((await pg.query(`SELECT DISTINCT kind FROM world_places`)).rows.map((r: any) => r.kind));
    for (const k of ['VAROS', 'KERULET', 'VAROSRESZ', 'FALU', 'UTCA', 'TER', 'SUGARUT', 'AUTOPALYA', 'FOUT', 'HID', 'IPARI', 'LAKOPARK', 'KIKOTO', 'REPULOTER', 'MEZOGAZD', 'TERMVED']) expect(kinds.has(k)).toBe(true);
    const pl = ok(await http.get(`/api/world/places/${gyor.code}`)).body;
    expect(pl.postcode).toMatch(/^[1-9][0-9]{3}$/); expect(pl.platforms).toEqual({ web: 'INTEGRATED', fivem: 'NOT_MAPPED', gta6: 'BLOCKED_BY_GTA_VI' });
  });
  it('duplikált helyszínazonosító, hibás cím, érvénytelen koordináta', async () => {
    const ex = (await pg.query(`SELECT code FROM world_places LIMIT 1`)).rows[0].code;
    expect(code(await OWN('post', 'PLACE', { ...R, data: { code: ex, kind: 'UTCA', name_hu: 'Próba utca', address: 'Budapest, Próba utca', x: 500, y: 500 } }))).toBe('DUPLICATE_CODE');
    await expect(pg.query(`INSERT INTO world_places (code, kind, name_hu, address, x, y, source) VALUES ($1, 'UTCA', 'X utca', 'Budapest, X utca', 1, 1, 'NEMESIS')`, [ex])).rejects.toThrow(/duplicate key/);
    expect(code(await OWN('post', 'PLACE', { ...R, data: { code: 'HW-UT-9001', kind: 'UTCA', name_hu: 'Próba utca', address: 'Budapest, Próba utca', x: 1500, y: 20 } }))).toBe('BAD_COORD');
    expect(code(await OWN('post', 'PLACE', { ...R, data: { code: 'HW-UT-9001', kind: 'UTCA', name_hu: 'Próba utca', address: 'Budapest, Próba utca', x: 'a', y: 20 } }))).toBe('BAD_COORD');
    expect(code(await OWN('post', 'BUILDING', { ...R, data: { code: 'HW-EP-90001', name_hu: 'Próbaház', function: 'EGYEB', postcode: '1051', address: 'Budapest, Nádor utca', x: 500, y: 500 } }))).toBe('BAD_ADDRESS');
    expect(code(await OWN('post', 'BUILDING', { ...R, data: { code: 'HW-EP-90001', name_hu: 'Próbaház', function: 'EGYEB', postcode: '51', address: 'Budapest, Nádor utca 3.', x: 500, y: 500 } }))).toBe('BAD_POSTCODE');
    const b = (await pg.query(`SELECT postcode, address FROM world_buildings LIMIT 1`)).rows[0];
    expect(code(await OWN('post', 'BUILDING', { ...R, data: { code: 'HW-EP-90001', name_hu: 'Próbaház', function: 'EGYEB', postcode: b.postcode, address: b.address, x: 500, y: 500 } }))).toBe('ADDRESS_TAKEN');
    const okb = ok(await OWN('post', 'BUILDING', { ...R, data: { code: 'HW-EP-90001', name_hu: 'Próbaház', function: 'EGYEB', postcode: '1051', address: 'Budapest, Nádor utca 3.', x: 500, y: 500 } })).body;
    expect(okb.item.status).toBe('DRAFT');
    // vázlat bejárat nélkül: a publikálás előtti ellenőrzés csak a publikált épületeknél követel bejáratot
    const v = ok(await OWN('get', 'validate')).body; expect(v.ok).toBe(true); expect(v.warnings.map((w: any) => w.code)).toContain('DRAFTS');
  });
});

describe('Jogosultság, épülethasználat', () => {
  it('jogosulatlan térképmódosítás: játékos és moderátor nem szerkeszthet / publikálhat', async () => {
    const p = await makePlayer('1000');
    expect((await OWN('put', `BUILDING/${await policeHQ()}`, { ...R, data: { name_hu: 'Feltört kapitányság' } }, p.token)).status).toBe(403);
    expect((await OWN('post', 'publish', R, p.token)).status).toBe(403);
    expect((await http.get('/api/owner/world/export').set(auth(p.token))).status).toBe(403);
    expect(Number((await pg.query(`SELECT count(*) n FROM world_change_log WHERE after->>'name_hu' = 'Feltört kapitányság'`)).rows[0].n)).toBe(0);
  });
  it('jogosulatlan épülethasználat: MDT csak szolgálatban lévő rendőrnek; nyilvános pont nyitvatartáshoz kötött', async () => {
    const hq = await policeHQ(); const mdt = await pointOf(hq, 'MDT_TERMINAL'); const info = await pointOf(hq, 'INFORMACIO');
    const civ = await makePlayer('1000');
    expect(code(await http.post(`/api/world/buildings/${hq}/use`).set(auth(civ.token)).send({ characterId: civ.cid, point: mdt }))).toBe('BUILDING_ACCESS_DENIED');
    ok(await http.post(`/api/world/buildings/${hq}/use`).set(auth(civ.token)).send({ characterId: civ.cid, point: info }));   // nyilvános ügyfélfogadás 0–24
    const cop = await makePlayer('1000'); const m = await member(cop, 'RENDORSEG', 1, false);
    expect(code(await http.post(`/api/world/buildings/${hq}/use`).set(auth(cop.token)).send({ characterId: cop.cid, point: mdt }))).toBe('NOT_ON_DUTY');
    await pg.query(`INSERT INTO duty_sessions (institution_id, member_id, character_id, source) SELECT institution_id, id, character_id, 'WEB' FROM institution_members WHERE id=$1`, [m]);
    const r = ok(await http.post(`/api/world/buildings/${hq}/use`).set(auth(cop.token)).send({ characterId: cop.cid, point: mdt })).body;
    expect(r.service).toMatch(/\/api\/gov\/police/);   // a meglévő MDT-re irányít – nincs párhuzamos rendszer
    // zárva: a kormányablak nyilvános pontja zárt nyitvatartásnál nem használható
    const ka = (await pg.query(`SELECT code FROM world_buildings WHERE function='KORMANYABLAK'`)).rows[0].code; const kp = await pointOf(ka, 'KORMANYABLAK_UGYFELSZOLGALAT');
    await pg.query(`UPDATE world_buildings SET opening_hours='{"*":["03:00","03:00"]}' WHERE code=$1`, [ka]);
    expect(code(await http.post(`/api/world/buildings/${ka}/use`).set(auth(civ.token)).send({ characterId: civ.cid, point: kp }))).toBe('BUILDING_CLOSED');
    // a bank pontja a meglévő bankmodulra mutat
    const bank = (await pg.query(`SELECT code FROM world_buildings WHERE retail_brand='NEMESIS_NEMZETI_BANK' LIMIT 1`)).rows[0].code;
    expect((await pg.query(`SELECT service_route FROM world_points WHERE building_code=$1 AND kind='BANK_UGYINTEZES'`, [bank])).rows[0].service_route).toMatch(/\/api\/economy/);
    expect(Number((await pg.query(`SELECT count(*) n FROM audit_log WHERE action='world.building_use'`)).rows[0].n)).toBeGreaterThanOrEqual(2);
  });
});

describe('Asset Engine – Hungarian World', () => {
  it('a világ eszközei a nyilvántartásban; hiányzó grafikai fájl, hibás ellenőrzőösszeg, ismeretlen licencstátusz → letiltás', async () => {
    const all = ok(await http.get('/api/owner/hu/assets').set(auth(owner.token))).body.items.filter((a: any) => a.id.startsWith('HW-'));
    const by = (c: string) => all.filter((a: any) => a.category === c).length;
    expect(by('INSTITUTION_LOGO') + by('INSTITUTION_SIGN') + by('INSTITUTION_SIGNSET')).toBeGreaterThanOrEqual(25);
    expect(by('BUSINESS_SIGN')).toBeGreaterThanOrEqual(40); expect(by('TRAFFIC_SIGN')).toBeGreaterThanOrEqual(30); expect(by('AD_GRAPHIC')).toBeGreaterThanOrEqual(20);
    expect(by('STREET_SIGN')).toBeGreaterThanOrEqual(15); expect(by('MAP_ICON')).toBeGreaterThanOrEqual(20);
    expect(all.some((a: any) => a.status_flags.includes('FIVEM_CLIENT_TESTED'))).toBe(false);
    expect(ok(await http.post('/api/owner/hu/assets/HW-INST-NRK-LOGO/verify').set(auth(owner.token)).send({})).body.ok).toBe(true);
    expect((await http.get('/api/world/files/HW-INST-NRK-LOGO/logo.png')).status).toBe(200);
    expect((await http.get('/api/world/files/HW-INST-NRK-LOGO/..%2F..%2Fmanifest.json')).status).toBe(404);
    // hiányzó fájl
    unlinkSync(join(TMPW, 'icons', 'KORHAZ', 'ikon.png'));
    const v1 = ok(await http.post('/api/owner/hu/assets/HW-IKON-KORHAZ/verify').set(auth(owner.token)).send({})).body;
    expect(v1.problems.map((p: any) => p.code)).toContain('MISSING_FILE'); expect(v1.autoDisabled).toBe(true);
    expect((await http.get('/api/world/files/HW-IKON-KORHAZ/ikon.svg')).status).toBe(404);   // letiltott eszközt nem szolgál ki
    // hibás ellenőrzőösszeg
    writeFileSync(join(TMPW, 'traffic', 'SEBESSEG_30', 'tabla.svg'), rf(join(TMPW, 'traffic', 'SEBESSEG_30', 'tabla.svg'), 'utf8').replace('30', '80'));
    expect(ok(await http.post('/api/owner/hu/assets/HW-TRAFFIC-SEBESSEG_30/verify').set(auth(owner.token)).send({})).body.problems.map((p: any) => p.code)).toContain('CHECKSUM_MISMATCH');
    // ismeretlen licencstátusz
    await pg.query(`UPDATE asset_registry SET license='ISMERETLEN' WHERE id='HW-STREET-HAZSZAM_1'`);
    expect(ok(await http.post('/api/owner/hu/assets/HW-STREET-HAZSZAM_1/verify').set(auth(owner.token)).send({})).body.problems.map((p: any) => p.code)).toContain('LICENSE_BLOCKED');
    expect(code(await http.post('/api/owner/hu/assets/HW-STREET-HAZSZAM_1/enabled').set(auth(owner.token)).send({ enabled: true, reason: 'próba engedélyezés' }))).toBe('ASSET_INVALID');
    // az épület grafikájának letiltása a publikálás előtti ellenőrzésben figyelmeztetés
    await pg.query(`UPDATE world_buildings SET assets = array_append(assets, 'HW-IKON-KORHAZ') WHERE code=$1`, [await policeHQ()]);
    expect(ok(await OWN('get', 'validate')).body.warnings.some((w: any) => w.code === 'ASSET_DISABLED' && w.asset === 'HW-IKON-KORHAZ')).toBe(true);
    await pg.query(`UPDATE world_buildings SET assets = array_remove(assets, 'HW-IKON-KORHAZ') WHERE code=$1`, [await policeHQ()]);
    expect(code(await OWN('put', `BUILDING/${await policeHQ()}`, { ...R, data: { assets: ['HW-NINCS-ILYEN'] } }))).toBe('MISSING_ASSET');
  });
});

describe('Reklámmotor (kizárólag virtuális NFt)', () => {
  let adv: P; let bz: string; const surf = async (k = 'DIGITALIS', i = 0) => (await pg.query(`SELECT code, daily_fee FROM ad_surfaces WHERE kind=$1 ORDER BY code OFFSET $2 LIMIT 1`, [k, i])).rows[0];
  beforeAll(async () => { adv = await makePlayer('50000000'); bz = (await company(adv, 'Reklámozó Kft')).b; });
  it('reklámdíj duplikációja: azonos kérésazonosító egyszer terhel; visszautasításkor egyszer térít; átfedő jóváhagyás tiltott', async () => {
    const s = await surf(); const k = `ad-${randomUUID()}`; const b0 = await bizBal(bz); const t0 = await total();
    const body = { characterId: adv.cid, businessId: bz, surface: s.code, assetId: 'HW-AD-SARKI_KAMRA', title: 'Nyitottunk a sarkon!', days: 3, idempotencyKey: k };
    const a1 = ok(await http.post('/api/world/ads').set(auth(adv.token)).send(body)).body;
    const a2 = ok(await http.post('/api/world/ads').set(auth(adv.token)).send(body)).body;
    expect(a2.replayed).toBe(true); expect(a2.campaign).toBe(a1.campaign);
    expect(b0 - await bizBal(bz)).toBe(BigInt(s.daily_fee) * 3n);   // egyszer
    expect(await total()).toBe(t0);                                  // nincs pénzteremtés, csak átvezetés a kincstárba
    expect(Number((await pg.query(`SELECT count(*) n FROM journal_entries WHERE type='AD_FEE' AND idempotency_key=$1`, [`ad:${k}`])).rows[0].n)).toBe(1);
    // párhuzamos, ugyanazzal a kulccsal: egy terhelés
    const k2 = `ad-${randomUUID()}`; const bb = await bizBal(bz);
    await Promise.all([1, 2, 3].map(() => http.post('/api/world/ads').set(auth(adv.token)).send({ ...body, idempotencyKey: k2 })));
    expect(bb - await bizBal(bz)).toBe(BigInt(s.daily_fee) * 3n);
    const c2 = (await pg.query(`SELECT public_id FROM ad_campaigns WHERE idempotency_key=$1`, [`ad:${k2}`])).rows[0].public_id;
    // nem reklámgrafika
    expect(code(await http.post('/api/world/ads').set(auth(adv.token)).send({ ...body, assetId: 'HW-INST-NRK-LOGO', idempotencyKey: `ad-${randomUUID()}` }))).toBe('NOT_AD_GRAPHIC');
    // jóváhagyás + átfedés
    ok(await OWN('post', `ads/${a1.campaign}/decide`, { approve: true, reason: 'Megfelelő tartalom' }));
    expect(code(await OWN('post', `ads/${c2}/decide`, { approve: true, reason: 'Megfelelő tartalom' }))).toBe('SURFACE_BUSY');
    const b1 = await bizBal(bz);
    ok(await OWN('post', `ads/${c2}/decide`, { approve: false, reason: 'Ütköző időszak' }));
    expect(await bizBal(bz) - b1).toBe(BigInt(s.daily_fee) * 3n);
    expect(code(await OWN('post', `ads/${c2}/decide`, { approve: false, reason: 'Ismételt elutasítás' }))).toBe('AD_NOT_PENDING');
    expect(await bizBal(bz) - b1).toBe(BigInt(s.daily_fee) * 3n);    // a visszatérítés nem duplázódik
    expect(code(await http.post('/api/world/ads').set(auth(adv.token)).send({ ...body, idempotencyKey: `ad-${randomUUID()}` }))).toBe('SURFACE_BUSY');
    const live = ok(await http.get(`/api/world/ads/live?surface=${s.code}`)).body.items;
    expect(live.map((x: any) => x.public_id)).toEqual([a1.campaign]); expect(live[0].image).toMatch(/^\/api\/world\/files\/HW-AD-SARKI_KAMRA\//);
  });
  it('lejárt reklám: nem jelenik meg, LEJART lesz, lejárt időszakú kérelem nem hagyható jóvá', async () => {
    const s = await surf('OPLAKAT', 0);
    const a = ok(await http.post('/api/world/ads').set(auth(adv.token)).send({ characterId: adv.cid, businessId: bz, surface: s.code, assetId: 'HW-AD-PANNON_PETROL', title: 'Tele tankkal', days: 1, idempotencyKey: `ad-${randomUUID()}` })).body;
    ok(await OWN('post', `ads/${a.campaign}/decide`, { approve: true, reason: 'Megfelelő tartalom' }));
    expect(ok(await http.get(`/api/world/ads/live?surface=${s.code}`)).body.items.length).toBe(1);
    await pg.query(`UPDATE ad_campaigns SET starts_at = now() - interval '3 days', ends_at = now() - interval '2 days' WHERE public_id=$1`, [a.campaign]);
    expect(ok(await http.get(`/api/world/ads/live?surface=${s.code}`)).body.items.length).toBe(0);
    expect((await pg.query(`SELECT status FROM ad_campaigns WHERE public_id=$1`, [a.campaign])).rows[0].status).toBe('LEJART');
    const p = ok(await http.post('/api/world/ads').set(auth(adv.token)).send({ characterId: adv.cid, businessId: bz, surface: s.code, assetId: 'HW-AD-PANNON_PETROL', title: 'Késve bírált', days: 1, idempotencyKey: `ad-${randomUUID()}` })).body;
    await pg.query(`UPDATE ad_campaigns SET starts_at = now() - interval '2 days', ends_at = now() - interval '1 day' WHERE public_id=$1`, [p.campaign]);
    expect(code(await OWN('post', `ads/${p.campaign}/decide`, { approve: true, reason: 'Megfelelő tartalom' }))).toBe('AD_EXPIRED');
    // visszavonás elbírálás előtt: teljes visszatérítés
    const q = ok(await http.post('/api/world/ads').set(auth(adv.token)).send({ characterId: adv.cid, businessId: bz, surface: s.code, assetId: 'HW-AD-PANNON_PETROL', title: 'Mégsem', days: 2, startsAt: new Date(Date.now() + 5 * 86400000).toISOString(), idempotencyKey: `ad-${randomUUID()}` })).body;
    const b0 = await bizBal(bz); ok(await http.post(`/api/world/ads/${q.campaign}/withdraw`).set(auth(adv.token)).send({ characterId: adv.cid, businessId: bz }));
    expect(await bizBal(bz) - b0).toBe(BigInt(q.fee));
    // csak az ügyvezető hirdethet a cég nevében
    const other = await makePlayer('1000');
    expect(code(await http.post('/api/world/ads').set(auth(other.token)).send({ characterId: other.cid, businessId: bz, surface: s.code, assetId: 'HW-AD-PANNON_PETROL', title: 'Idegen', days: 1, idempotencyKey: `ad-${randomUUID()}` }))).toMatch(/NOT_MEMBER|NOT_MANAGER/);
  });
  it('cégarculat: kérelem → moderáció; egyszerre egy jóváhagyott', async () => {
    const r = ok(await http.post('/api/world/brandings').set(auth(adv.token)).send({ characterId: adv.cid, businessId: bz, displayName: 'Reklámozó Kávé', colors: ['#112233', '#FFCC00'], tagline: 'Friss minden reggel' })).body;
    expect(code(await http.post('/api/world/brandings').set(auth(adv.token)).send({ characterId: adv.cid, businessId: bz, displayName: 'Másik' }))).toBe('BRANDING_PENDING');
    expect(code(await http.post('/api/world/brandings').set(auth(adv.token)).send({ characterId: adv.cid, businessId: bz, displayName: 'Rossz', colors: ['piros'] }))).toBe('BAD_COLOR');
    ok(await OWN('post', `brandings/${r.request}/decide`, { approve: true, reason: 'Megfelelő arculat' }));
    expect(code(await OWN('post', `brandings/${r.request}/decide`, { approve: false, reason: 'Ismétlés' }))).toBe('BRANDING_DECIDED');
  });
});

describe('Világszerkesztő: publikálás, verzió-visszaállítás, import/export, játékadapter', () => {
  it('hibás játékadapter-leképezés: ismeretlen katalóguspont, tartományon kívüli koordináta, GTA VI tiltva, „ellenőrzött” csak leírással', async () => {
    const hq = await policeHQ();
    expect(code(await OWN('put', `BUILDING/${hq}/platform`, { ...R, platform: 'FIVEM', x: 441, y: -981, z: 30, catalogPoint: 'NINCS_ILYEN' }))).toBe('BAD_ADAPTER_MAPPING');
    expect(code(await OWN('put', `BUILDING/${hq}/platform`, { ...R, platform: 'FIVEM', x: 99999, y: -981, z: 30 }))).toBe('BAD_ADAPTER_MAPPING');
    expect(code(await OWN('put', `BUILDING/${hq}/platform`, { ...R, platform: 'GTA6', x: 1, y: 1, z: 1 }))).toBe('NO_FAKE_GTA6_ID');
    expect(code(await OWN('put', `BUILDING/${hq}/platform`, { ...R, platform: 'FIVEM', x: 441, y: -981.9, z: 30.69, catalogPoint: 'RENDORSEG', verified: true }))).toBe('VERIFY_NOTE_REQUIRED');
    await expect(pg.query(`INSERT INTO world_platform_map (entity, entity_code, platform, x, y, z) VALUES ('BUILDING', $1, 'GTA6', 0, 0, 0)`, [hq])).rejects.toThrow(/gta6_blocked/);
    ok(await OWN('put', `BUILDING/${hq}/platform`, { ...R, platform: 'FIVEM', x: 441, y: -981.9, z: 30.69, heading: 90, catalogPoint: 'RENDORSEG' }));
  });
  it('verzió-visszaállítás: módosítás → publikálás → visszaállítás az 1. verzióra; a játékadapter csak publikált verziót lát', async () => {
    const hq = await policeHQ();
    const v0 = ok(await OWN('get', 'versions')).body.items[0].version;
    ok(await OWN('put', `BUILDING/${hq}`, { ...R, data: { name_hu: 'Nemesis Rendőr-főkapitányság (ideiglenes)' } }));
    const { FivemAssetHooks } = require('../src/hungarian/hooks');
    expect((await FivemAssetHooks.world()).items.find((i: any) => i.code === hq).name).toBe('Nemesis Rendőr-főkapitányság');   // még nem publikált
    const pub = ok(await OWN('post', 'publish', { reason: 'Átnevezés próbája' })).body; expect(pub.version).toBe(v0 + 1);
    expect((await FivemAssetHooks.world()).items.find((i: any) => i.code === hq).name).toBe('Nemesis Rendőr-főkapitányság (ideiglenes)');
    const rs = ok(await OWN('post', 'versions/1/restore', { reason: 'Vissza a kezdő világra' })).body;
    expect(rs.restoredFrom).toBe(1); expect(rs.published).toBe(true);
    expect((await pg.query(`SELECT name_hu FROM world_buildings WHERE code=$1`, [hq])).rows[0].name_hu).toBe('Nemesis Rendőr-főkapitányság');
    expect((await FivemAssetHooks.world()).items.find((i: any) => i.code === hq).name).toBe('Nemesis Rendőr-főkapitányság');
    const log = ok(await OWN('get', `log?code=${hq}`)).body.items; expect(log.some((l: any) => l.action === 'UPDATE')).toBe(true);
    // a hibás állapot nem publikálható
    await pg.query(`UPDATE world_buildings SET address='rossz cím' WHERE code=$1`, [hq]);
    expect(code(await OWN('post', 'publish', { reason: 'Hibás publikálás' }))).toBe('WORLD_INVALID');
    ok(await OWN('post', 'versions/1/restore', { reason: 'Javítás visszaállítással' }));
  });
  it('export → import (próba és valódi); hibás import elutasítva', async () => {
    const ex = ok(await OWN('get', 'export')).body; expect(ex.format).toBe('NEMESIS-WORLD-1');
    expect(ok(await OWN('post', 'import', { reason: 'Próbaimport', dryRun: true, payload: ex })).body).toMatchObject({ ok: true, applied: false });
    const bad = JSON.parse(JSON.stringify(ex)); bad.data.buildings[0].address = 'cím nélkül'; bad.data.places[1].x = -5; bad.data.platformMap.push({ entity: 'BUILDING', entity_code: bad.data.buildings[0].code, platform: 'GTA6', x: 0, y: 0, z: 0 });
    const r = ok(await OWN('post', 'import', { reason: 'Hibás import', payload: bad })).body;
    expect(r.applied).toBe(false); expect(r.errors.map((e: any) => e.code)).toEqual(expect.arrayContaining(['BAD_ADDRESS', 'BAD_COORD', 'NO_FAKE_GTA6_ID']));
    expect(ok(await OWN('post', 'import', { reason: 'Valódi import', payload: ex })).body.applied).toBe(true);
  });
});

describe('CORE 11.1 – fejlesztői pénzkibocsátás elkülönítése', () => {
  it('nem éles kibocsátás jelölt és nem törölhető; éles indításkor az ilyen adatbázis elutasított', async () => {
    const n = Number((await pg.query(`SELECT count(*) n FROM dev_only_entries d JOIN journal_entries e ON e.id = d.entry_id WHERE e.type='MINT'`)).rows[0].n);
    expect(n).toBeGreaterThanOrEqual(1);
    await expect(pg.query(`DELETE FROM dev_only_entries`)).rejects.toThrow(/DEV_MARK_IMMUTABLE/);
    await expect(pg.query(`UPDATE dev_only_entries SET environment='development'`)).rejects.toThrow(/DEV_MARK_IMMUTABLE/);
    const { assertNoDevMoney, DEV_MINT_PATTERN } = require('../src/economy/devmoney.guard');
    await expect(assertNoDevMoney(TEST_DB)).rejects.toThrow(/DEV_MONEY_IN_PRODUCTION/);
    expect(DEV_MINT_PATTERN.test('Terheléses teszt kerete – csak fejlesztői adatbázis')).toBe(true);
    expect(DEV_MINT_PATTERN.test('Havi pénzkínálat-bővítés a jegybanki döntés alapján')).toBe(false);
  });
});
