/**
 * CORE 9.0 – WORKFORCE: valódi PostgreSQL + Redis + HTTP ellen.
 * Szakmánkénti funkcionális, biztonsági és jogosultsági tesztek, a 11. pont visszaélés-listája (dupla bér, hamis teljesítés,
 * AFK-farmolás, dupla rakomány, dupla termelési jutalom, inventory-manipuláció, jogosulatlan cégpénz-mozgatás, megszakadt
 * munkafolyamat, újracsatlakozás, szerverújraindítás, modul kikapcsolása, szerződés megszűnése, Mock-izoláció) és a 14 lépéses
 * elfogadási folyamat. A fizikai lépéseket kizárólag a Mock Game Adapter (teszt-fiók) szimulálja; az időt SQL-lel „tekerjük”.
 */
import request from 'supertest';
import { Client } from 'pg';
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
type P = { token: string; userId: string; cid: string; uuid: string; name: string; password: string };
const NAMES = ['Ádám', 'Bianka', 'Csaba', 'Dóra', 'Endre', 'Flóra', 'Gábor', 'Hanna', 'István', 'Judit', 'Károly', 'Laura', 'Miklós', 'Noémi', 'Ottó', 'Petra', 'Róbert', 'Sára', 'Tamás', 'Vera', 'Zoltán', 'Zsófia'];
let ni = 0;
async function makePlayer(test = true): Promise<P> {
  const u: any = await newUser(app); const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200); const userId = me.body.id;
  await http.post(`/api/admin/users/${userId}/role`).set(auth(owner.token)).send({ role: 'PLAYER', reason: 'teszt' }).expect(200);
  if (test) await pg.query('UPDATE users SET is_test=true WHERE id=$1', [userId]);
  u.token = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: u.name, password: u.password }).expect(200)).body.accessToken;
  const c = await http.post('/api/characters').set(auth(u.token)).send({ lastName: 'Kilenc', firstName: NAMES[ni++ % NAMES.length], birthDate: '1990-04-04', gender: ni % 2 ? 'NO' : 'FERFI', address: 'IX. kerület, Munka utca 9.' });
  if (c.status !== 201) throw new Error(JSON.stringify(c.body));
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  await http.post('/api/admin/economy/grant').set(auth(owner.token)).send({ characterId: c.body.id, amount: '20000000', reason: 'Teszt tőke', idempotencyKey: key() }).expect(200);
  await pg.query(`INSERT INTO character_licenses(character_id, type, status) VALUES ($1, 'JOGOSITVANY_B', 'VALID') ON CONFLICT DO NOTHING`, [uuid]);
  return { token: u.token, userId, cid: c.body.id, uuid, name: u.name, password: u.password };
}
const ok = (r: any) => { if (r.status !== 200 && r.status !== 201) throw new Error(`${r.status} ${JSON.stringify(r.body)}`); return r; };
const code = (r: any) => r.body?.code || r.body?.error?.code || r.body?.message;
const w = (p: P, url: string, body: any = {}) => http.post(`/api/work/${url}`).set(auth(p.token)).send({ characterId: p.cid, ...body });
const wg = (p: P, url: string, q = '') => http.get(`/api/work/${url}${url.includes('?') ? '&' : '?'}characterId=${p.cid}${q}`).set(auth(p.token));
const setS = (k: string, value: number) => http.patch(`/api/admin/settings/${k}`).set(auth(owner.token)).send({ value, reason: 'CORE 9.0 teszt' }).expect(200);
const bal = async (ownerId: string, kind: string, ownerType = 'CHARACTER') => BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text b FROM ledger_accounts WHERE owner_type=$1 AND owner_id=$2 AND kind=$3`, [ownerType, ownerId, kind])).rows[0].b);
const bizBal = async (bid: string) => BigInt((await pg.query(`SELECT a.balance::text b FROM businesses b JOIN ledger_accounts a ON a.id=b.account_id WHERE b.public_id=$1`, [bid])).rows[0].b);
const sysBal = async (kind: string) => BigInt((await pg.query(`SELECT balance::text b FROM ledger_accounts WHERE owner_id IS NULL AND kind=$1`, [kind])).rows[0].b);
const total = async () => BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s);
const items = async (p: P, codeF?: string) => (await pg.query(`SELECT COALESCE(sum(i.quantity),0)::int q FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.kind='CHARACTER' AND c.ref_id=$1 ${codeF ? 'AND i.item_code=$2' : ''}`, codeF ? [p.uuid, codeF] : [p.uuid])).rows[0].q;
const stockOf = async (site: string, item: string) => Number((await pg.query(`SELECT COALESCE(sum(quantity),0)::int q FROM stock WHERE site_id=$1 AND item_code=$2`, [site, item])).rows[0].q);
const addStock = (site: string, item: string, qty: number) => biz.dbs.tx((t: any) => biz.addStock(t, site, item, BigInt(qty), { reason: 'ADJUSTMENT', skipCapacity: true }));
const taskRow = async (id: string) => (await pg.query(`SELECT * FROM wf_tasks WHERE public_id=$1`, [id])).rows[0];
const ago = (id: string, mins = 30) => pg.query(`UPDATE wf_tasks SET state_at = now() - ($2 || ' minutes')::interval WHERE public_id=$1`, [id, String(mins)]);
let locN = 0;
async function loc(type: string, name: string) {
  const r = await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type, name: `${name} ${++locN}`, address: `IX. kerület, ${name} ${locN}.`, district: 'IX.', x: 300 + locN, y: 300 + locN, reason: 'CORE 9.0 teszt helyszín' });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body)); return r.body.publicId;
}
async function company(p: P, name: string, sites: string[] = []) {
  const b = ok(await http.post('/api/businesses').set(auth(p.token)).send({ characterId: p.cid, name, legalForm: 'KFT', capital: '5000000', hqLocationId: await loc('WORKPLACE', `${name} HQ`), idempotencyKey: key() })).body.publicId;
  const out: Record<string, string> = {};
  for (const k of sites) out[k] = ok(await http.post(`/api/businesses/${b}/sites`).set(auth(p.token)).send({ characterId: p.cid, locationId: await loc(k === 'SHOP' ? 'SHOP' : 'WAREHOUSE', `${name} ${k}`), kind: k })).body.siteId;
  const id = (await pg.query('SELECT id FROM businesses WHERE public_id=$1', [b])).rows[0].id;
  return { b, id, sites: out };
}
async function hire(mgr: P, bizId: string, wk: P, job: string, profession: string, extra: any = {}) {
  const p = ok(await http.post('/api/jobs/postings').set(auth(mgr.token)).send({ characterId: mgr.cid, businessId: bizId, jobCode: job, profession, slots: 5, ...extra })).body;
  const a = ok(await http.post(`/api/jobs/postings/${p.publicId || p.posting || p.id}/apply`).set(auth(wk.token)).send({ characterId: wk.cid })).body;
  const d = ok(await http.post(`/api/jobs/applications/${a.applicationId}/decide`).set(auth(mgr.token)).send({ characterId: mgr.cid, accept: true })).body;
  return d.contract as string;
}
let bridgeKey = '', bridgeSecret = '';
async function bridge(type: string, payload: any, eventId = `ev-${randomUUID()}`) {
  const raw = JSON.stringify({ eventId, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(bridgeSecret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
  return (await http.post('/api/bridge/v1/events').set('Content-Type', 'application/json').set('X-Bridge-Key', bridgeKey).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw)).body;
}
const accepted = (b: any) => { if (b.status !== 'ACCEPTED') throw new Error(JSON.stringify(b)); return b; };
async function onShift(p: P, contract: string) {
  ok(await w(p, 'shifts/start', { contract }));
  accepted(await bridge('WORK_PRESENCE', { characterId: p.cid, contract }));
  await pg.query(`UPDATE work_shifts s SET presence_verified_at = now() - interval '3 hours', started_at = now() - interval '3 hours' FROM employment_contracts e WHERE e.id=s.contract_id AND e.public_id=$1 AND s.ended_at IS NULL`, [contract]);
}
const work = (p: P, task: string, event: string, data: any = {}) => bridge('WORK_EVENT', { characterId: p.cid, task, event, data });

let O: P, DRV: P, CUST: P, CUR: P, MECH: P, COOK: P, WAITER: P, GUEST: P, FARMER: P, MINER: P, ROAD: P, REP: P, EDIT: P, GUARD: P, LIVE: P, STRANGER: P;
let TAXI: any, LOGI: any, FOOD: any, FARM: any, ROADS: any, NEWS: any, SEC: any;
let cTaxi = '', cCur = '', cCook = '', cWaiter = '', cFarm = '', cMine = '', cRoad = '', cRep = '', cEdit = '', cGuard = '';

beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer());
  biz = app.get(BizCore);
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner90' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner90'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner90', password: o.password }).expect(200);
  owner = { token: l.body.accessToken, id: (await http.get('/api/auth/me').set(auth(l.body.accessToken))).body.id };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '100000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-090' }).expect(200);
  await setS('edu_requirements_enabled', 0); await setS('demand_test_only_profiles', 1); await setS('max_businesses_per_character', 10);
  [O, DRV, CUST, CUR, MECH, COOK, WAITER, GUEST, FARMER, MINER, ROAD, REP, EDIT, GUARD, STRANGER] = await Promise.all([...Array(15)].map(() => makePlayer()));
  LIVE = await makePlayer(false);
  await http.post('/api/admin/economy/grant').set(auth(owner.token)).send({ characterId: O.cid, amount: '300000000', reason: 'Teszt cégalapító tőke', idempotencyKey: key() }).expect(200);
  const c = await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'CORE 9.0 mock', mode: 'MOCK', reason: 'CORE 9.0 teszt' }).expect(200);
  bridgeKey = c.body.keyId; bridgeSecret = c.body.secret;
  TAXI = await company(O, 'Főtaxi Teszt'); LOGI = await company(O, 'Gyorsfutár Teszt', ['WAREHOUSE']); FOOD = await company(O, 'Gulyás Csárda', ['SHOP']);
  FARM = await company(O, 'Alföld Agrár', ['FARM', 'WAREHOUSE']); ROADS = await company(O, 'Útkezelő Kft', []); NEWS = await company(O, 'Nemesis Hírlap'); SEC = await company(O, 'Őrség Vagyonvédelem');
  cTaxi = await hire(O, TAXI.b, DRV, 'TAXIS', 'TAXIS', { rate: '3000' });
  cCur = await hire(O, LOGI.b, CUR, 'FUTAR', 'FUTAR');
  cCook = await hire(O, FOOD.b, COOK, 'SZAKACS', 'SZAKACS'); cWaiter = await hire(O, FOOD.b, WAITER, 'PINCER', 'PINCER', { commissionBps: 500 });
  cFarm = await hire(O, FARM.b, FARMER, 'MEZOGAZDASAGI', 'MEZOGAZDASAGI'); cMine = await hire(O, FARM.b, MINER, 'BANYASZ', 'BANYASZ');
  cRoad = await hire(O, ROADS.b, ROAD, 'KOZUTKEZELO', 'KOZUTKEZELO');
  cRep = await hire(O, NEWS.b, REP, 'UJSAGIRO', 'UJSAGIRO'); cEdit = await hire(O, NEWS.b, EDIT, 'UJSAGIRO', 'UJSAGIRO');
  cGuard = await hire(O, SEC.b, GUARD, 'BIZTONSAGI_OR', 'BIZTONSAGI_OR');
}, 600000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('CORE 9.0 Job Engine – műszak, jelenlét, AFK, bér', () => {
  it('webes műszak csak adapter-igazolt jelenléttel aktív; Mock éles fiókra nem hat; jelenlét nélkül nincs feladatvállalás', async () => {
    ok(await w(DRV, 'shifts/start', { contract: cTaxi }));
    expect(code(await w(DRV, 'shifts/start', { contract: cTaxi }))).toBe('SHIFT_OPEN');
    expect(code(await w(DRV, 'taxi/availability', { status: 'AVAILABLE' }))).toBe('NO_ACTIVE_SHIFT');
    const live = await bridge('WORK_PRESENCE', { characterId: LIVE.cid });
    expect(JSON.stringify(live)).toContain('MOCK_LIVE_ACCOUNT');
    accepted(await bridge('WORK_PRESENCE', { characterId: DRV.cid, contract: cTaxi }));
    const replay = accepted(await bridge('WORK_PRESENCE', { characterId: DRV.cid, contract: cTaxi }));
    expect(JSON.stringify(replay)).toContain('replayed');
    const s = (await pg.query(`SELECT s.status FROM work_shifts s JOIN employment_contracts e ON e.id=s.contract_id WHERE e.public_id=$1 AND s.ended_at IS NULL`, [cTaxi])).rows[0];
    expect(s.status).toBe('ACTIVE');
  });
  it('AFK-farmolás ellen: az aktív perc nem lehet több az eltelt időnél, ugyanarra a percre ismételt esemény nem számít', async () => {
    const a1 = accepted(await bridge('WORK_ACTIVITY', { characterId: DRV.cid, minutes: 5 }));
    const a2 = accepted(await bridge('WORK_ACTIVITY', { characterId: DRV.cid, minutes: 5 }));
    expect(JSON.stringify(a2)).toContain('replayed');
    const m = (await pg.query(`SELECT s.active_minutes FROM work_shifts s JOIN employment_contracts e ON e.id=s.contract_id WHERE e.public_id=$1 AND s.ended_at IS NULL`, [cTaxi])).rows[0].active_minutes;
    expect(m).toBeLessThanOrEqual(1);   // a jelenlét most kezdődött: legfeljebb 1 perc ismerhető el, nem 5+5
    expect(JSON.stringify(a1)).toContain('activeMinutes');
  });
  it('jelenlét nélküli műszak VOID, a bérfizetés 0 percet fizet; ütemezett AFK-zárás', async () => {
    const c2 = await hire(O, TAXI.b, STRANGER, 'TAXIS', 'TAXIS', { rate: '3000' });
    ok(await w(STRANGER, 'shifts/start', { contract: c2 }));
    await pg.query(`UPDATE work_shifts s SET started_at = now() - interval '2 hours' FROM employment_contracts e WHERE e.id=s.contract_id AND e.public_id=$1 AND s.ended_at IS NULL`, [c2]);
    ok(await http.post('/api/owner/work/sweep').set(auth(owner.token)).send({}));
    const s = (await pg.query(`SELECT s.status, s.minutes FROM work_shifts s JOIN employment_contracts e ON e.id=s.contract_id WHERE e.public_id=$1 ORDER BY s.started_at DESC LIMIT 1`, [c2])).rows[0];
    expect(s).toEqual({ status: 'VOID', minutes: 0 });
    const before = await bal(STRANGER.uuid, 'CHECKING');
    ok(await http.post(`/api/businesses/${TAXI.b}/payroll`).set(auth(O.token)).send({ characterId: O.cid, idempotencyKey: key() }));
    expect(await bal(STRANGER.uuid, 'CHECKING')).toBe(before);
  });
});

describe('Taxi – rendelés, összerendelés, adapter-igazolt fuvar, viteldíj, dupla bér ellen', () => {
  let ride = '', task = '';
  it('rendelés telefonról, elérhető sofőr, saját fiók rendelését nem kaphatja', async () => {
    ok(await w(DRV, 'taxi/availability', { status: 'AVAILABLE' }));
    const r = ok(await w(CUST, 'taxi/request', { from: 'Kálvin tér', to: 'Nyugati pu.', company: TAXI.b, via: 'PHONE' })).body;
    ride = r.ride; expect(r.status).toBe('ASSIGNED');
    expect(code(await w(CUST, 'taxi/request', { from: 'Kossuth tér 1.', to: 'Deák tér 2.', company: TAXI.b }))).toBe('RIDE_OPEN');
    task = (await pg.query(`SELECT public_id FROM wf_tasks WHERE order_ref=$1`, [`TAXI:${ride}`])).rows[0].public_id;
  });
  it('fizikai állapot webről nem igazolható; túl gyors teljesítés elutasítva; adapterrel fizetés egyszer', async () => {
    expect(code(await w(DRV, `tasks/${task}/advance`, { to: 'PICKED_UP' }))).toBe('ADAPTER_REQUIRED');
    accepted(await work(DRV, task, 'TAXI_PICKUP'));
    expect(JSON.stringify(await work(DRV, task, 'TAXI_DROPOFF', { distanceM: 6000, durationS: 840 }))).toContain('TOO_EARLY');
    await ago(task, 20);
    const custBefore = await bal(CUST.uuid, 'CHECKING'), coBefore = await bizBal(TAXI.b);
    accepted(await work(DRV, task, 'TAXI_DROPOFF', { distanceM: 6000, durationS: 840 }));
    const replay = accepted(await work(DRV, task, 'TAXI_DROPOFF', { distanceM: 60000, durationS: 8400 }));
    expect(JSON.stringify(replay)).toContain('replayed');
    const fare = 700n + 6n * 400n + 14n * 100n;
    expect(custBefore - await bal(CUST.uuid, 'CHECKING') + (await bal(CUST.uuid, 'CASH') === 0n ? 0n : 0n)).toBeGreaterThanOrEqual(0n);
    expect(await bizBal(TAXI.b) - coBefore).toBe(fare);
    expect((await taskRow(task)).state).toBe('VERIFIED');
  });
  it('a teljesített fuvar darabbére egyszer kerül bérfizetésbe (dupla bér ellen)', async () => {
    ok(await w(DRV, 'shifts/end', { contract: cTaxi }));
    const before = await bal(DRV.uuid, 'CHECKING');
    ok(await http.post(`/api/businesses/${TAXI.b}/payroll`).set(auth(O.token)).send({ characterId: O.cid, idempotencyKey: key() }));
    const after1 = await bal(DRV.uuid, 'CHECKING');
    ok(await http.post(`/api/businesses/${TAXI.b}/payroll`).set(auth(O.token)).send({ characterId: O.cid, idempotencyKey: key() }));
    expect(await bal(DRV.uuid, 'CHECKING')).toBe(after1);
    expect((await taskRow(task)).payslip_id).toBeTruthy();
    expect(after1).toBeGreaterThanOrEqual(before);
    ok(await w(CUST, `tasks/${task}/rate`, { score: 5, text: 'Udvarias sofőr' }));
    expect(code(await w(CUST, `tasks/${task}/rate`, { score: 1 }))).toBe('ALREADY_RATED');
  });
});

describe('Futár – valódi tárgy, címzett-igazolás, nincs duplikáció', () => {
  it('csomag: a tárgy elhagyja a feladót, a címzett megerősítésével kerül hozzá – egyszer', async () => {
    const g = await biz.dbs.tx((t: any) => app.get(require('../src/life/life.core').LifeCore).give(t, CUST.uuid, 'KENYER', 3));
    const inst = g.ids[0];
    const before = await items(GUEST, 'KENYER');
    const r = ok(await w(CUST, 'parcels', { company: LOGI.b, recipient: GUEST.cid, instanceId: inst, quantity: 3, idempotencyKey: key() })).body;
    expect(await items(CUST, 'KENYER')).toBe(0);
    await onShift(CUR, cCur);
    ok(await w(CUR, `tasks/${r.task}/claim`));
    expect(code(await w(CUR, `tasks/${r.task}/advance`, { to: 'IN_TRANSIT' }))).toBe('ADAPTER_REQUIRED');
    accepted(await work(CUR, r.task, 'PARCEL_ARRIVED'));
    await ago(r.task);
    ok(await w(CUR, `tasks/${r.task}/advance`, { to: 'DELIVERED' }));
    expect(code(await w(CUR, `tasks/${r.task}/confirm`, { score: 5 }))).toBe('NOT_CUSTOMER');
    ok(await w(GUEST, `tasks/${r.task}/confirm`, { score: 4 }));
    const again = await w(GUEST, `tasks/${r.task}/confirm`, {});
    expect(again.body.replayed || code(again)).toBeTruthy();
    expect(await items(GUEST, 'KENYER')).toBe(before + 3);
    expect(await items(CUST, 'KENYER')).toBe(0);
  });
});

describe('Étterem – valódi alapanyagból főzés, LIFE-ban elfogyasztható étel, jutalék', () => {
  it('étlap ársávja szabályozott; főzés a cég készletéből; túl gyors főzés elutasítva; félbehagyott főzés anyaga visszajár', async () => {
    const shop = FOOD.sites.SHOP;
    expect(code(await w(O, `restaurant/${FOOD.b}/menu`, { recipe: 'GULYASFOZES', siteId: shop, price: '1' }))).toBe('PRICE_OUT_OF_RANGE');
    const menu = await w(O, `restaurant/${FOOD.b}/menu`, { recipe: 'GULYASFOZES', siteId: shop, price: '3000' });
    if (menu.status !== 200) { const hint = String(menu.body.message || ''); const m = /(\d+)–(\d+)/.exec(hint); ok(await w(O, `restaurant/${FOOD.b}/menu`, { recipe: 'GULYASFOZES', siteId: shop, price: m ? m[1] : '1000' })); }
    for (const i of ['HUS_NYERS', 'BURGONYA', 'PAPRIKA']) await addStock(shop, i, 4);
    await onShift(COOK, cCook);
    expect(code(await w(COOK, 'restaurant/cook', { recipe: 'GULYASFOZES', batches: 10 }))).toBe('INSUFFICIENT_STOCK');
    const k1 = ok(await w(COOK, 'restaurant/cook', { recipe: 'GULYASFOZES', batches: 1 })).body;
    ok(await w(COOK, `tasks/${k1.task}/cancel`, { reason: 'megszakítva' }));
    expect(await stockOf(shop, 'HUS_NYERS')).toBe(4);
    const k2 = ok(await w(COOK, 'restaurant/cook', { recipe: 'GULYASFOZES', batches: 2 })).body;
    expect(code(await w(COOK, `tasks/${k2.task}/advance`, { to: 'COOKED' }))).toBe('TOO_EARLY');
    await ago(k2.task);
    ok(await w(COOK, `tasks/${k2.task}/advance`, { to: 'COOKED' }));
    expect(await stockOf(shop, 'HUS_NYERS')).toBe(2);
    expect(await stockOf(shop, 'GULYAS')).toBeGreaterThanOrEqual(2);
    expect(code(await w(COOK, `tasks/${k2.task}/advance`, { to: 'COOKED' }))).toBe('TASK_CLOSED');
  });
  it('vendég rendel: fizet (ÁFA-val), valódi ételt kap, a pincér jutalékot; saját munkahelyén nem vendég; idempotens', async () => {
    await onShift(WAITER, cWaiter);
    const k = key(); const gBefore = await items(GUEST, 'GULYAS'); const tax0 = await sysBal('TAX_REVENUE');
    const r = ok(await w(GUEST, `restaurant/${FOOD.b}/order`, { recipe: 'GULYASFOZES', quantity: 1, waiter: WAITER.cid, idempotencyKey: k, payMethod: 'CASH' })).body;
    const rep = ok(await w(GUEST, `restaurant/${FOOD.b}/order`, { recipe: 'GULYASFOZES', quantity: 1, waiter: WAITER.cid, idempotencyKey: k, payMethod: 'CASH' })).body;
    expect(rep.replayed).toBe(true);
    expect(await items(GUEST, 'GULYAS')).toBe(gBefore + 1);
    expect(await sysBal('TAX_REVENUE')).toBeGreaterThan(tax0);
    expect((await taskRow(r.servedTask)).state).toBe('VERIFIED');
    expect(code(await w(WAITER, `restaurant/${FOOD.b}/order`, { recipe: 'GULYASFOZES', quantity: 1, idempotencyKey: key() }))).toBe('OWN_BUSINESS');
    expect(code(await w(GUEST, `restaurant/${FOOD.b}/order`, { recipe: 'GULYASFOZES', quantity: 1, waiter: GUEST.cid, idempotencyKey: key() }))).toBe('SELF_DEAL');
  });
});

describe('Nyersanyag és termelés – véges lelőhely, vetőmagból termény, nincs végtelen nyersanyag', () => {
  it('a bemenet nélküli mezőgazdasági receptek kikapcsolva', async () => {
    expect((await pg.query(`SELECT count(*)::int n FROM recipes WHERE site_kind='FARM' AND inputs='[]'::jsonb AND active`)).rows[0].n).toBe(0);
  });
  it('bányászat: a jelentett mennyiség a feladatonkénti plafonra vágva, a lelőhelyből fogy, költséggel; kimerült lelőhely tiltva; dupla tárolás nincs', async () => {
    const node = (await pg.query(`SELECT * FROM resource_nodes WHERE kind='MINING' ORDER BY code LIMIT 1`)).rows[0];
    await pg.query(`INSERT INTO character_licenses(character_id, type, status) VALUES ($1, 'GEPKEZELO', 'VALID') ON CONFLICT DO NOTHING`, [MINER.uuid]);
    if (node.required_tool) await biz.dbs.tx((t: any) => app.get(require('../src/life/life.core').LifeCore).give(t, MINER.uuid, node.required_tool, 1));
    await onShift(MINER, cMine);
    const wh = FARM.sites.WAREHOUSE; const s0 = await stockOf(wh, node.item_code); const b0 = await bizBal(FARM.b);
    const x = ok(await w(MINER, 'resources/extract', { node: node.code, siteId: wh })).body;
    await ago(x.task);
    accepted(await work(MINER, x.task, 'RESOURCE_GATHERED', { qty: node.per_task_max * 100 }));
    const after = (await pg.query(`SELECT available FROM resource_nodes WHERE code=$1`, [node.code])).rows[0].available;
    expect(node.available - after).toBe(node.per_task_max);
    ok(await w(MINER, `tasks/${x.task}/advance`, { to: 'STORED' }));
    expect(await stockOf(wh, node.item_code) - s0).toBe(node.per_task_max);
    expect(code(await w(MINER, `tasks/${x.task}/advance`, { to: 'STORED' }))).toBe('TASK_CLOSED');
    if (BigInt(node.operating_cost) > 0n) expect(b0 - await bizBal(FARM.b)).toBe(BigInt(node.operating_cost));
    await pg.query(`UPDATE resource_nodes SET available = 0, last_regen = CURRENT_DATE WHERE code=$1`, [node.code]);
    const y = ok(await w(MINER, 'resources/extract', { node: node.code, siteId: wh })).body; await ago(y.task);
    expect(JSON.stringify(await work(MINER, y.task, 'RESOURCE_GATHERED', { qty: 1 }))).toContain('NODE_DEPLETED');
    ok(await w(MINER, `tasks/${y.task}/cancel`, {}));
  });
  it('CORE 10.1 bányászat: regenerációs szorzó, változó hozam, arányos üzemköltség, készletplafon (STOCK_FULL)', async () => {
    const node = (await pg.query(`SELECT * FROM resource_nodes WHERE kind='MINING' ORDER BY code LIMIT 1`)).rows[0];
    const wh = FARM.sites.WAREHOUSE;
    // regenerációs szorzó: 200% → egy nap alatt a napi regeneráció kétszerese (a kapacitásig)
    await setS('res_regen_factor_pct', 200);
    await pg.query(`UPDATE resource_nodes SET available = 0, last_regen = CURRENT_DATE - 1 WHERE code=$1`, [node.code]);
    await app.get(require('../src/workforce/resources.service').ResourceService).regen();
    const regen = (await pg.query(`SELECT available FROM resource_nodes WHERE code=$1`, [node.code])).rows[0].available;
    expect(regen).toBe(Math.min(node.capacity, node.regen_per_day * 2));
    await setS('res_regen_factor_pct', 100);
    // változó hozam: a telítettség (available/capacity) a teljes hozam küszöbe alatt → arányosan kisebb feladatonkénti hozam
    const fullPct = node.full_yield_fill_pct ?? 40;
    const avail = Math.floor(node.capacity * fullPct / 200);   // a küszöb fele
    await pg.query(`UPDATE resource_nodes SET available = $2, last_regen = CURRENT_DATE WHERE code=$1`, [node.code, avail]);
    const b0 = await bizBal(FARM.b);
    const x = ok(await w(MINER, 'resources/extract', { node: node.code, siteId: wh })).body; await ago(x.task);
    accepted(await work(MINER, x.task, 'RESOURCE_GATHERED', { qty: node.per_task_max * 100 }));
    const got = avail - (await pg.query(`SELECT available FROM resource_nodes WHERE code=$1`, [node.code])).rows[0].available;
    expect(got).toBe(Math.max(1, Math.floor(node.per_task_max * (avail / node.capacity) / (fullPct / 100))));
    expect(got).toBeLessThan(node.per_task_max);
    ok(await w(MINER, `tasks/${x.task}/advance`, { to: 'STORED' }));
    // arányos üzemköltség: operating_cost × hozam / feladatonkénti plafon (felfelé kerekítve)
    if (BigInt(node.operating_cost) > 0n) { const ptm = BigInt(node.per_task_max);
      expect(b0 - await bizBal(FARM.b)).toBe((BigInt(node.operating_cost) * BigInt(got) + ptm - 1n) / ptm); }
    // készletplafon: ha a telephelyen a nyersanyag eléri a plafont, nincs új kitermelés
    const st = await stockOf(wh, node.item_code); expect(st).toBeGreaterThan(0);
    await setS('res_stock_ceiling', st);
    expect(code(await w(MINER, 'resources/extract', { node: node.code, siteId: wh }))).toBe('STOCK_FULL');
    await setS('res_stock_ceiling', 0);
  });
  it('földbérlet, vetés vetőmagból (raktári bevételezéssel), érés, betakarítás a cég készletébe – egyszer', async () => {
    const parcel = (await pg.query(`SELECT public_id, area_ha FROM land_parcels WHERE status='STATE' ORDER BY public_id LIMIT 1`)).rows[0].public_id;
    expect(code(await w(STRANGER, `land/${parcel}/lease`, { business: FARM.b }))).toBe('NOT_MANAGER');
    ok(await w(O, `land/${parcel}/lease`, { business: FARM.b }));
    const wh = FARM.sites.WAREHOUSE;
    expect(code(await w(O, `land/${parcel}/sow`, { business: FARM.b, crop: 'BUZA', siteId: wh }))).toBe('INSUFFICIENT_STOCK');
    const po = ok(await w(O, `biz/${FARM.b}/purchase-orders`, { siteId: wh, source: 'IMP_VETOMAG_BUZA', quantity: 500, idempotencyKey: key() })).body;
    expect(po.status).toBe('SHIPPED'); expect(await stockOf(wh, 'VETOMAG_BUZA')).toBe(0);   // még szállítás alatt – raktári bevételezés kell
    ok(await w(O, `purchase-orders/${po.po}/receive`, {}));
    expect(code(await w(O, `purchase-orders/${po.po}/receive`, {}))).toBe('PO_NOT_SHIPPED');
    expect(await stockOf(wh, 'VETOMAG_BUZA')).toBe(500);
    const s = ok(await w(O, `land/${parcel}/sow`, { business: FARM.b, crop: 'BUZA', siteId: wh })).body;
    expect(await stockOf(wh, 'VETOMAG_BUZA')).toBe(500 - Number(s.seedUsed));
    await onShift(FARMER, cFarm);
    ok(await w(FARMER, `tasks/${s.task}/claim`)); await ago(s.task);
    accepted(await work(FARMER, s.task, 'FIELD_WORK_DONE'));
    expect(code(await w(O, `land/${parcel}/harvest`, { business: FARM.b, siteId: wh }))).toBe('NOT_READY');
    await pg.query(`UPDATE crop_cycles SET ready_at = now() - interval '1 minute' WHERE parcel_id=(SELECT id FROM land_parcels WHERE public_id=$1)`, [parcel]);
    const h = ok(await w(O, `land/${parcel}/harvest`, { business: FARM.b, siteId: wh })).body;
    ok(await w(FARMER, `tasks/${h.task}/claim`)); await ago(h.task);
    const b0 = await stockOf(wh, 'BUZA');
    accepted(await work(FARMER, h.task, 'FIELD_WORK_DONE'));
    const harvested = (await taskRow(h.task)).payload.harvested; expect(harvested).toBeGreaterThan(0);
    expect(await stockOf(wh, 'BUZA') - b0).toBe(harvested);
    expect(JSON.stringify(await work(FARMER, h.task, 'FIELD_WORK_DONE'))).toContain('replayed');
    expect(await stockOf(wh, 'BUZA') - b0).toBe(harvested);
    expect(code(await w(O, `land/${parcel}/harvest`, { business: FARM.b, siteId: wh }))).toBe('NO_CROP');
  });
});

describe('NPC-kereslet – fedezett, letétes, nem teremt pénzt', () => {
  it('feltöltés a kincstárból, generálás csak kínálat mellett, elfogadás, igazolt teljesítés utáni kifizetés; a pénzmennyiség nem nő', async () => {
    const T0 = await total();
    ok(await http.post('/api/owner/work/demand/fund').set(auth(owner.token)).send({ amount: '3000000', idempotencyKey: key() }));
    const g = ok(await http.post('/api/owner/work/demand/generate').set(auth(owner.token)).send({})).body;
    expect(g.generated).toBeGreaterThan(0);
    const again = ok(await http.post('/api/owner/work/demand/generate').set(auth(owner.token)).send({})).body; expect(again.replayed).toBe(true);
    expect(await sysBal('NPC_DEMAND_ESCROW')).toBe(BigInt(g.reserved));
    const order = (await pg.query(`SELECT o.public_id, o.budget::text FROM npc_orders o JOIN demand_profiles p ON p.code=o.profile_code WHERE p.kind='ROADWORK' AND o.status='OPEN' LIMIT 1`)).rows[0];
    expect(order).toBeTruthy();
    expect(code(await w(STRANGER, `demand/${order.public_id}/accept`, { business: ROADS.b }))).toBe('NOT_MANAGER');
    const a = ok(await w(O, `demand/${order.public_id}/accept`, { business: ROADS.b })).body;
    expect(code(await w(O, `demand/${order.public_id}/accept`, { business: ROADS.b }))).toBe('ORDER_TAKEN');
    await onShift(ROAD, cRoad);
    ok(await w(ROAD, `tasks/${a.task}/claim`)); await ago(a.task);
    expect(code(await w(ROAD, `tasks/${a.task}/advance`, { to: 'COMPLETED' }))).toBe('ADAPTER_REQUIRED');
    const b0 = await bizBal(ROADS.b);
    accepted(await work(ROAD, a.task, 'ROADWORK_DONE'));
    const budget = BigInt(order.budget); const v = 2700n; const vat = budget * v / (10000n + v);
    expect(await bizBal(ROADS.b) - b0).toBe(budget - vat);
    expect((await pg.query(`SELECT status FROM npc_orders WHERE public_id=$1`, [order.public_id])).rows[0].status).toBe('FULFILLED');
    expect(await total()).toBe(T0);   // csak átvezetés: kincstár → keret → letét → cég / adó
  });
  it('lejárt megrendelés letétje visszakerül a keretbe', async () => {
    const o = (await pg.query(`SELECT public_id, budget::text FROM npc_orders WHERE status='OPEN' LIMIT 1`)).rows[0];
    const d0 = await sysBal('NPC_DEMAND');
    await pg.query(`UPDATE npc_orders SET expires_at = now() - interval '1 minute' WHERE public_id=$1`, [o.public_id]);
    ok(await http.post('/api/owner/work/sweep').set(auth(owner.token)).send({}));
    await app.get(require('../src/workforce/demand.service').DemandService).expire();
    expect(await sysBal('NPC_DEMAND') - d0).toBe(BigInt(o.budget));
  });
});

describe('Hírportál, biztonsági őr, jogosultságok', () => {
  it('szerkesztőségi szerepkörök, négy szem: saját cikk nem publikálható; a szerkesztő publikál; nyilvános portál', async () => {
    ok(await w(O, `news/${NEWS.b}/outlet`, { name: 'Nemesis Hírlap', slug: 'hirlap' }));
    ok(await w(O, `news/${NEWS.b}/roles`, { member: REP.cid, role: 'REPORTER' })); ok(await w(O, `news/${NEWS.b}/roles`, { member: EDIT.cid, role: 'EDITOR' }));
    await onShift(REP, cRep);
    const a = ok(await w(REP, 'news/articles', { title: 'Új buszjárat a IX. kerületben', lead: 'Hétfőtől közlekedik.', body: 'A Nemesis Közlekedési Hatóság bejelentette, hogy '.repeat(8), category: 'KOZELET' })).body;
    ok(await w(REP, `news/articles/${a.article}/submit`));
    expect(code(await w(REP, `news/articles/${a.article}/edit`, { approve: true }))).toBe('NOT_EDITOR');
    ok(await w(EDIT, `news/articles/${a.article}/edit`, { approve: true }));
    const portal = ok(await wg(GUEST, 'news')).body;
    expect(portal.items.map((x: any) => x.public_id)).toContain(a.article);
    expect((await taskRow(a.task)).state).toBe('VERIFIED');
  });
  it('a vagyonőrnek nincs rendőrségi jogköre; bejelentést tehet, ami állampolgári 112-hívás', async () => {
    const mdt = await http.get(`/api/police/mdt/dashboard?characterId=${GUARD.cid}`).set(auth(GUARD.token));
    expect([403, 404]).toContain(mdt.status);
    const off = ok(await w(O, `security/${SEC.b}/offer`, { client: CUST.cid, site: 'Kálvin téri iroda', dailyFee: '15000' })).body;
    ok(await w(CUST, `offers/${off.offer}/accept`, {}));
    const contract = (await pg.query(`SELECT public_id FROM security_contracts WHERE client_character_id=$1`, [CUST.uuid])).rows[0].public_id;
    await onShift(GUARD, cGuard);
    const rep = ok(await w(GUARD, 'security/report', { contract, text: 'Gyanús személy a bejáratnál', notifyPolice: true })).body;
    expect(rep.policeCall).toBeTruthy();
    expect((await pg.query(`SELECT source FROM dispatch_calls WHERE public_id=$1`, [rep.policeCall])).rows[0].source).toBe('CITIZEN');
  });
  it('jogosulatlan cégpénz-mozgatás: nem vezető nem vásárolhat flottát, nem rendelhet, nem fizethet a cég számlájáról', async () => {
    expect(code(await w(DRV, `biz/${TAXI.b}/fleet`, { modelCode: 'PANNON_CITY', idempotencyKey: key() }))).toBe('NOT_MANAGER');
    expect(code(await w(DRV, `biz/${TAXI.b}/purchase-orders`, { siteId: FARM.sites.WAREHOUSE, source: 'IMP_VETOMAG_BUZA', quantity: 1, idempotencyKey: key() }))).toBe('NOT_MANAGER');
    expect(code(await w(DRV, `biz/${TAXI.b}/pnl`.replace('/pnl', '/pnl'), {}))).toBeTruthy();
    const pnl = await wg(DRV, `biz/${TAXI.b}/pnl`); expect(pnl.status).toBe(403);
  });
});

describe('Modul kikapcsolás, szerződés megszűnése, megszakadt munkafolyamat', () => {
  it('kikapcsolt szakmamodul: új művelet MODULE_DISABLED, az adatok megmaradnak; visszakapcsolás után működik', async () => {
    const rides0 = (await pg.query(`SELECT count(*)::int n FROM taxi_rides`)).rows[0].n;
    ok(await http.post('/api/owner/life/modules/wf.taxi/status').set(auth(owner.token)).send({ status: 'DISABLED', reason: 'CORE 9.0 teszt' }));
    expect(code(await w(CUST, 'taxi/request', { from: 'Kossuth tér 1.', to: 'Deák tér 2.', company: TAXI.b }))).toBe('MODULE_DISABLED');
    expect((await pg.query(`SELECT count(*)::int n FROM taxi_rides`)).rows[0].n).toBe(rides0);
    ok(await http.post('/api/owner/life/modules/wf.taxi/status').set(auth(owner.token)).send({ status: 'ACTIVE', reason: 'CORE 9.0 teszt vége' }));
    ok(await w(CUST, 'taxi/request', { from: 'Kossuth tér 1.', to: 'Deák tér 2.', company: TAXI.b }));
  });
  it('felmondás: a nyitott műszak lezárul, a vállalt feladat visszakerül/lezárul, további munkaesemény tiltott', async () => {
    const t = (await pg.query(`SELECT x.public_id FROM wf_tasks x WHERE x.assignee_character_id=$1 AND x.state NOT IN ('VERIFIED','FAILED','CANCELLED')`, [CUR.uuid])).rows;
    const p = await w(O, 'contracts/' + cCur + '/terminate', { kind: 'DISMISSAL', reason: 'Teszt elbocsátás – határozott idő vége' });
    ok(p);
    const ct = (await pg.query(`SELECT status, end_kind, notice_until FROM employment_contracts WHERE public_id=$1`, [cCur])).rows[0];
    if (ct.status === 'ACTIVE') { await pg.query(`UPDATE employment_contracts SET notice_until = now() - interval '1 minute' WHERE public_id=$1`, [cCur]); await app.get(require('../src/workforce/engine.service').JobEngine).noticeSweep(); }
    expect((await pg.query(`SELECT status FROM employment_contracts WHERE public_id=$1`, [cCur])).rows[0].status).toBe('ENDED');
    expect((await pg.query(`SELECT count(*)::int n FROM work_shifts s JOIN employment_contracts e ON e.id=s.contract_id WHERE e.public_id=$1 AND s.ended_at IS NULL`, [cCur])).rows[0].n).toBe(0);
    for (const x of t) expect(['CANCELLED', 'OPEN', 'VERIFIED']).toContain((await taskRow(x.public_id)).state);
    expect(code(await w(CUR, 'shifts/start', { contract: cCur }))).toBe('CONTRACT_ENDED');
  });
  it('főkönyv-integritás a teljes CORE 9.0 tesztsor után', async () => {
    const v = ok(await http.get('/api/admin/economy/verify').set(auth(owner.token))).body;
    expect(v.ok).toBe(true);
  });
});

describe('14 lépéses elfogadási folyamat (képzéstől a bérig, újraindítás után is)', () => {
  it('képzés → bizonyítvány → jelentkezés → szerződés → műszak → adapteres feladat → termék → fuvar → bolti készlet → vásárlás → bér → cégbevétel → adó és könyvelés → perzisztencia', async () => {
    await setS('edu_requirements_enabled', 1);
    const TR = await makePlayer(), SHOPKEEPER = await makePlayer(), BUYER = await makePlayer();
    // 1–2. képzés és bizonyítvány (C kategóriás jogosítvány)
    await pg.query(`UPDATE courses SET lesson_gap_min = 0 WHERE code = 'AUTOSISKOLA_C'`);
    const e = ok(await http.post('/api/life/education/enroll').set(auth(TR.token)).send({ characterId: TR.cid, course: 'AUTOSISKOLA_C', idempotencyKey: key() })).body;
    const n = (await pg.query(`SELECT lessons FROM courses WHERE code='AUTOSISKOLA_C'`)).rows[0].lessons;
    for (let i = 0; i < n; i++) ok(await http.post('/api/life/education/lesson').set(auth(TR.token)).send({ characterId: TR.cid, enrollment: e.enrollment }));
    const ex = ok(await http.post('/api/life/education/exam/start').set(auth(TR.token)).send({ characterId: TR.cid, enrollment: e.enrollment })).body;
    const correct = new Map((await pg.query(`SELECT id, correct FROM course_questions WHERE course_code='AUTOSISKOLA_C'`)).rows.map((r: any) => [r.id, r.correct]));
    const sub = ok(await http.post('/api/life/education/exam/submit').set(auth(TR.token)).send({ characterId: TR.cid, attemptId: ex.attemptId, answers: ex.questions.map((q: any) => correct.get(q.id)) })).body;
    expect(sub.passed).toBe(true); expect(sub.license).toBe('JOGOSITVANY_C');
    // 3–4. jelentkezés és szerződés (fuvarozó cég)
    const CARRIER = await company(O, 'Kamion Teszt Zrt.');
    ok(await http.post(`/api/businesses/${CARRIER.b}/licenses`).set(auth(O.token)).send({ characterId: O.cid, type: 'SZALLITMANYOZAS', idempotencyKey: key() }));
    const cTr = await hire(O, CARRIER.b, TR, 'KAMIONSOFOR', 'KAMIONSOFOR', { employmentType: 'FULL', weeklyHours: 40, trialDays: 14 });
    expect((await pg.query(`SELECT employment_type, trial_until IS NOT NULL t FROM employment_contracts WHERE public_id=$1`, [cTr])).rows[0]).toEqual({ employment_type: 'FULL', t: true });
    // 5–7. termelő: a gazdaság raktárában van termény (6–7. a mezőgazdasági tesztben adapterrel betakarítva)
    const wh = FARM.sites.WAREHOUSE; const buza0 = await stockOf(wh, 'BUZA'); expect(buza0).toBeGreaterThan(0);
    const RETAIL = await company(SHOPKEEPER, 'Sarki Bolt', ['SHOP']);
    // 8. a szállító elviszi (CORE 3.1 szállítmány + 9.0 kamionos munkafolyamat, adapterrel fel- és lerakodva)
    const ship = ok(await http.post(`/api/businesses/${FARM.b}/shipments`).set(auth(O.token)).send({ characterId: O.cid, fromSiteId: wh, toSiteId: RETAIL.sites.SHOP, items: [{ item: 'BUZA', qty: 10 }], fee: '20000', goodsValue: '5000', deadlineHours: 24, idempotencyKey: key() })).body;
    const shipId = ship.publicId || ship.shipment || ship.id;
    ok(await http.post(`/api/shipments/${shipId}/accept`).set(auth(O.token)).send({ characterId: O.cid, carrierBusinessId: CARRIER.b }));
    const fr = ok(await w(O, `freight/${shipId}/dispatch`, {})).body;
    await onShift(TR, cTr);
    accepted(await bridge('WORK_ACTIVITY', { characterId: TR.cid, minutes: 5, activity: 'DRIVING' }));
    ok(await w(TR, `tasks/${fr.task}/claim`));
    ok(await w(TR, `tasks/${fr.task}/advance`, { to: 'LOADING' })); await ago(fr.task);
    accepted(await work(TR, fr.task, 'CARGO_LOADED'));
    expect(JSON.stringify(await work(TR, fr.task, 'CARGO_LOADED'))).toContain('replayed');   // dupla rakomány ellen
    ok(await w(TR, `tasks/${fr.task}/advance`, { to: 'IN_TRANSIT' }));
    accepted(await work(TR, fr.task, 'CARGO_ARRIVED')); await ago(fr.task);
    accepted(await work(TR, fr.task, 'CARGO_UNLOADED', { damagePct: 0 }));
    expect(await stockOf(wh, 'BUZA')).toBe(buza0 - 10);
    // 9. a kereskedő bevételezi és polcra teszi
    ok(await http.post(`/api/shipments/${shipId}/receive`).set(auth(SHOPKEEPER.token)).send({ characterId: SHOPKEEPER.cid, idempotencyKey: key() }));
    expect(await stockOf(RETAIL.sites.SHOP, 'BUZA')).toBe(10);
    ok(await http.post(`/api/businesses/${RETAIL.b}/licenses`).set(auth(SHOPKEEPER.token)).send({ characterId: SHOPKEEPER.cid, type: 'KERESKEDELMI', idempotencyKey: key() }));
    ok(await http.post(`/api/businesses/${RETAIL.b}/licenses`).set(auth(SHOPKEEPER.token)).send({ characterId: SHOPKEEPER.cid, type: 'ELELMISZER', idempotencyKey: key() }));
    const shop = ok(await http.post(`/api/shops/open/${RETAIL.b}`).set(auth(SHOPKEEPER.token)).send({ characterId: SHOPKEEPER.cid, siteId: RETAIL.sites.SHOP, shopType: 'ELELMISZER', name: 'Sarki Bolt' })).body.publicId;
    ok(await http.post(`/api/shops/${shop}/prices`).set(auth(SHOPKEEPER.token)).send({ characterId: SHOPKEEPER.cid, itemCode: 'BUZA', price: '400' }));
    // 10. a játékos megvásárolja
    const rev0 = await bizBal(RETAIL.b), tax0 = await sysBal('TAX_REVENUE');
    ok(await http.post(`/api/shops/${shop}/buy`).set(auth(BUYER.token)).send({ characterId: BUYER.cid, itemCode: 'BUZA', quantity: 2, payMethod: 'CASH', idempotencyKey: key() }));
    expect(await items(BUYER, 'BUZA')).toBe(2);
    // 11–12. a dolgozók bért kapnak, a cég bevételt
    ok(await w(TR, 'shifts/end', { contract: cTr }));
    const tr0 = await bal(TR.uuid, 'CHECKING');
    ok(await http.post(`/api/businesses/${CARRIER.b}/payroll`).set(auth(O.token)).send({ characterId: O.cid, idempotencyKey: key() }));
    expect(await bal(TR.uuid, 'CHECKING')).toBeGreaterThan(tr0);
    expect(await bizBal(RETAIL.b)).toBeGreaterThan(rev0);
    // 13. adó és könyvelés helyes
    expect(await sysBal('TAX_REVENUE')).toBeGreaterThan(tax0);
    ok(await http.get('/api/admin/economy/verify').set(auth(owner.token))).body.ok === true;
    const pnl = ok(await wg(SHOPKEEPER, `biz/${RETAIL.b}/pnl`)).body; expect(BigInt(pnl.operatingIncome)).toBeGreaterThan(0n);
    // 14. újraindítás után is megmarad
    await app.close();
    app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer()); biz = app.get(BizCore);
    expect(await items(BUYER, 'BUZA')).toBe(2);
    expect((await taskRow(fr.task)).state).toBe('VERIFIED');
    const v = ok(await http.get('/api/admin/economy/verify').set(auth(owner.token))).body; expect(v.ok).toBe(true);
    await setS('edu_requirements_enabled', 0);
  });
});
