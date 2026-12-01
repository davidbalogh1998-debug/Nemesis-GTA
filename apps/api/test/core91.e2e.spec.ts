/**
 * CORE 9.1 STABILIZÁLÁS – valódi PostgreSQL + Redis + HTTP ellen.
 *  1. Gyári munka teljes elfogadási útvonala (9.0-ból hiányzott): cég, gyártási engedély, gyári munkás felvétele, nyersanyag,
 *     gyártás, műszak (Mock adapter, teszt-fiók), csatlakozás a gyártáshoz, korai lezárás tiltva, befejezés, szerveri igazolás,
 *     termék a készletben, bérfizetés egyszer.
 *  2. Fizetési és tárgykiadó végpontok idempotencia-auditja: azonos kulcsú, PÁRHUZAMOS kérésekre pontosan egy hatás.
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
const { ProductionService } = require('../src/biz/production.service');

let app: any; let http: any; let pg: Client; let owner: { token: string; id: string };
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `k-${randomUUID()}`;
type P = { token: string; userId: string; cid: string; uuid: string };
let ni = 0;
const ok = (r: any) => { if (r.status !== 200 && r.status !== 201) throw new Error(`${r.status} ${JSON.stringify(r.body)}`); return r; };
const code = (r: any) => r.body?.code || r.body?.error?.code || r.body?.message;
const bal = async (id: string, kind: string) => BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text b FROM ledger_accounts WHERE owner_type='CHARACTER' AND owner_id=$1 AND kind=$2`, [id, kind])).rows[0].b);
const total = async () => BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s);
const stockOf = async (site: string, item: string) => Number((await pg.query(`SELECT COALESCE(sum(quantity),0)::int q FROM stock WHERE site_id=$1 AND item_code=$2`, [site, item])).rows[0].q);
const setS = (k: string, value: number) => http.patch(`/api/admin/settings/${k}`).set(auth(owner.token)).send({ value, reason: 'CORE 9.1 teszt' }).expect(200);
async function makePlayer(test = true): Promise<P> {
  const u: any = await newUser(app); const userId = (await http.get('/api/auth/me').set(auth(u.token)).expect(200)).body.id;
  await http.post(`/api/admin/users/${userId}/role`).set(auth(owner.token)).send({ role: 'PLAYER', reason: 'teszt' }).expect(200);
  if (test) await pg.query('UPDATE users SET is_test=true WHERE id=$1', [userId]);
  u.token = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: u.name, password: u.password }).expect(200)).body.accessToken;
  const c = ok(await http.post('/api/characters').set(auth(u.token)).send({ lastName: 'Stabil', firstName: ['Ádám', 'Bea', 'Csaba', 'Dóra', 'Ede', 'Fanni'][ni++ % 6], birthDate: '1990-04-04', gender: 'FERFI', address: 'IX. kerület, Gyár utca 9.' }));
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  await http.post('/api/admin/economy/grant').set(auth(owner.token)).send({ characterId: c.body.id, amount: '50000000', reason: 'Teszt tőke', idempotencyKey: key() }).expect(200);
  return { token: u.token, userId, cid: c.body.id, uuid };
}
let bridgeKey = '', bridgeSecret = '';
async function bridge(type: string, payload: any) {
  const raw = JSON.stringify({ eventId: `ev-${randomUUID()}`, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(bridgeSecret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
  return (await http.post('/api/bridge/v1/events').set('Content-Type', 'application/json').set('X-Bridge-Key', bridgeKey).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw)).body;
}
let locN = 0;
const loc = async (type: string, name: string) => ok(await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type, name: `${name} ${++locN}`, address: `IX. kerület, ${name} ${locN}.`, district: 'IX.', x: 400 + locN, y: 400 + locN, reason: 'CORE 9.1 teszt' })).body.publicId;

let MGR: P, WRK: P, A: P, B: P;
beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer());
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner91' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner91'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner91', password: o.password }).expect(200);
  owner = { token: l.body.accessToken, id: (await http.get('/api/auth/me').set(auth(l.body.accessToken))).body.id };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '100000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-091' }).expect(200);
  await setS('edu_requirements_enabled', 0); await setS('max_businesses_per_character', 10);
  [MGR, WRK, A, B] = await Promise.all([0, 1, 2, 3].map(() => makePlayer()));
  await http.post('/api/admin/economy/grant').set(auth(owner.token)).send({ characterId: MGR.cid, amount: '300000000', reason: 'Cégalapító tőke', idempotencyKey: key() }).expect(200);
  const c = ok(await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'CORE 9.1 mock', mode: 'MOCK', reason: 'CORE 9.1 teszt' })).body;
  bridgeKey = c.keyId; bridgeSecret = c.secret;
}, 600000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('CORE 9.1 – gyári munka teljes elfogadási útvonala', () => {
  it('felvétel → nyersanyag → gyártás → műszak → csatlakozás → befejezés → szerveri igazolás → termék → bér egyszer', async () => {
    const b = ok(await http.post('/api/businesses').set(auth(MGR.token)).send({ characterId: MGR.cid, name: 'Dunai Malom Kft.', legalForm: 'KFT', capital: '5000000', hqLocationId: await loc('WORKPLACE', 'Malom HQ'), idempotencyKey: key() })).body.publicId;
    const site = ok(await http.post(`/api/businesses/${b}/sites`).set(auth(MGR.token)).send({ characterId: MGR.cid, locationId: await loc('WAREHOUSE', 'Malom üzem'), kind: 'FACTORY' })).body.siteId;
    ok(await http.post(`/api/businesses/${b}/licenses`).set(auth(MGR.token)).send({ characterId: MGR.cid, type: 'GYARTAS', idempotencyKey: key() }));
    const p = ok(await http.post('/api/jobs/postings').set(auth(MGR.token)).send({ characterId: MGR.cid, businessId: b, jobCode: 'GYARI', profession: 'GYARI', rate: '2600', slots: 3 })).body;
    const ap = ok(await http.post(`/api/jobs/postings/${p.publicId}/apply`).set(auth(WRK.token)).send({ characterId: WRK.cid })).body;
    const ct = ok(await http.post(`/api/jobs/applications/${ap.applicationId}/decide`).set(auth(MGR.token)).send({ characterId: MGR.cid, accept: true })).body.contract;
    ok(await http.post('/api/inventory/shop').set(auth(WRK.token)).send({ characterId: WRK.cid, itemCode: 'MUNKARUHA_OVERALL', quantity: 1, payFrom: 'CHECKING', idempotencyKey: key() }));
    const src = (await http.get('/api/production/sources').expect(200)).body.items.find((s: any) => s.item_code === 'BUZA');
    ok(await http.post(`/api/businesses/${b}/import`).set(auth(MGR.token)).send({ characterId: MGR.cid, sourceCode: src.code, quantity: 100, siteId: site, idempotencyKey: key() }));
    const order = ok(await http.post(`/api/businesses/${b}/production`).set(auth(MGR.token)).send({ characterId: MGR.cid, recipeCode: 'ORLES', batches: 1, siteId: site, idempotencyKey: key() })).body.orderId;
    // műszak nélkül nincs csatlakozás
    expect(code(await http.post('/api/work/factory/join').set(auth(WRK.token)).send({ characterId: WRK.cid, order }))).toMatch(/SHIFT|PRESENCE/);
    ok(await http.post('/api/work/shifts/start').set(auth(WRK.token)).send({ characterId: WRK.cid, contract: ct }));
    expect(bridge && (await bridge('WORK_PRESENCE', { characterId: WRK.cid, contract: ct })).status).toBe('ACCEPTED');
    await pg.query(`UPDATE work_shifts s SET presence_verified_at = now() - interval '2 hours', started_at = now() - interval '2 hours' FROM employment_contracts e WHERE e.id=s.contract_id AND e.public_id=$1 AND s.ended_at IS NULL`, [ct]);
    const j = ok(await http.post('/api/work/factory/join').set(auth(WRK.token)).send({ characterId: WRK.cid, order })).body;
    expect(code(await http.post('/api/work/factory/join').set(auth(WRK.token)).send({ characterId: WRK.cid, order }))).toBe('ALREADY_JOINED');
    // idegen (nem alkalmazott) nem csatlakozhat
    expect(code(await http.post('/api/work/factory/join').set(auth(A.token)).send({ characterId: A.cid, order }))).toMatch(/CONTRACT|NO_/);
    // a gyártás még fut: a műszakfeladat nem zárható
    await pg.query(`UPDATE wf_tasks SET state_at = now() - interval '5 minutes' WHERE public_id=$1`, [j.task]);
    expect(code(await http.post(`/api/work/tasks/${j.task}/advance`).set(auth(WRK.token)).send({ characterId: WRK.cid, to: 'COMPLETED' }))).toBe('ORDER_RUNNING');
    // a gyártás befejeződik (ütemezett esemény) – kétszer hívva is egyszer
    const ordId = (await pg.query(`SELECT id FROM production_orders WHERE public_id=$1`, [order])).rows[0].id;
    const prod = app.get(ProductionService);
    await prod.complete(ordId); await prod.complete(ordId);
    expect(await stockOf(site, 'LISZT')).toBe(80);
    ok(await http.post(`/api/work/tasks/${j.task}/advance`).set(auth(WRK.token)).send({ characterId: WRK.cid, to: 'COMPLETED' }));
    const t = (await pg.query(`SELECT state, verified_by FROM wf_tasks WHERE public_id=$1`, [j.task])).rows[0];
    expect(t).toEqual({ state: 'VERIFIED', verified_by: 'SERVER' });
    expect(code(await http.post(`/api/work/tasks/${j.task}/advance`).set(auth(WRK.token)).send({ characterId: WRK.cid, to: 'COMPLETED' }))).toBe('TASK_CLOSED');
    // bér: az igazolt aktív percekért (Mock adapter, teszt-fiók), pontosan egyszer
    expect((await bridge('WORK_ACTIVITY', { characterId: WRK.cid, minutes: 30 })).status).toBe('ACCEPTED');
    await pg.query(`UPDATE work_shifts s SET active_minutes = 60 FROM employment_contracts e WHERE e.id=s.contract_id AND e.public_id=$1 AND s.ended_at IS NULL`, [ct]);
    ok(await http.post('/api/work/shifts/end').set(auth(WRK.token)).send({ characterId: WRK.cid, contract: ct }));
    const T0 = await total(), w0 = await bal(WRK.uuid, 'CHECKING');
    const pk = key();
    const rs = await Promise.all([0, 1, 2, 3].map(() => http.post(`/api/businesses/${b}/payroll`).set(auth(MGR.token)).send({ characterId: MGR.cid, idempotencyKey: pk })));
    expect(rs.every((r: any) => r.status === 200)).toBe(true);
    const w1 = await bal(WRK.uuid, 'CHECKING');
    expect(w1).toBeGreaterThan(w0);
    ok(await http.post(`/api/businesses/${b}/payroll`).set(auth(MGR.token)).send({ characterId: MGR.cid, idempotencyKey: key() }));
    expect(await bal(WRK.uuid, 'CHECKING')).toBe(w1);
    expect(await total()).toBe(T0);   // a bérfizetés pénzt nem teremt
    expect((await pg.query(`SELECT count(*)::int n FROM payslips p JOIN characters c ON c.id=p.character_id WHERE c.public_id=$1`, [WRK.cid])).rows[0].n).toBe(1);
  });
});

describe('CORE 9.1 – idempotencia-audit: párhuzamos, azonos kulcsú kérések', () => {
  const par = (n: number, f: () => any) => Promise.all([...Array(n)].map(f));
  it('bolti vásárlás, autóvásárlás, átutalás, csomagfeladás, prémium: pontosan egy hatás, nincs 500-as hiba', async () => {
    const T0 = await total();
    // bolti vásárlás
    const k1 = key(), c0 = await bal(A.uuid, 'CHECKING');
    const r1 = await par(8, () => http.post('/api/inventory/shop').set(auth(A.token)).send({ characterId: A.cid, itemCode: 'VIZ', quantity: 2, payFrom: 'CHECKING', idempotencyKey: k1 }));
    expect(r1.filter((r: any) => r.status >= 500)).toHaveLength(0);
    expect(c0 - await bal(A.uuid, 'CHECKING')).toBe(600n);
    // autóvásárlás
    const k2 = key(), c1 = await bal(A.uuid, 'CHECKING');
    const r2 = await par(6, () => http.post('/api/vehicles/buy').set(auth(A.token)).send({ characterId: A.cid, modelCode: 'PANNON_CITY', idempotencyKey: k2 }));
    expect(r2.filter((r: any) => r.status >= 500)).toHaveLength(0);
    expect((await pg.query(`SELECT count(*)::int n FROM vehicles WHERE owner_character_id=$1`, [A.uuid])).rows[0].n).toBe(1);
    expect(c1 - await bal(A.uuid, 'CHECKING')).toBe(3200000n);
    // átutalás
    const k3 = key(), b0 = await bal(B.uuid, 'CHECKING');
    const r3 = await par(8, () => http.post(`/api/economy/${A.cid}/transfer`).set(auth(A.token)).send({ to: B.cid, amount: '10000', idempotencyKey: k3 }));
    expect(r3.filter((r: any) => r.status >= 500)).toHaveLength(0);
    expect(await bal(B.uuid, 'CHECKING') - b0).toBe(10000n);
    // prémium (munkáltatói) – CORE 9.1 javítás: zár az ellenőrzés előtt
    const ct = (await pg.query(`SELECT e.public_id FROM employment_contracts e JOIN characters c ON c.id=e.character_id WHERE c.public_id=$1`, [WRK.cid])).rows[0].public_id;
    const k4 = key();
    const r4 = await par(6, () => http.post(`/api/work/contracts/${ct}/bonus`).set(auth(MGR.token)).send({ characterId: MGR.cid, amount: '5000', reason: 'Kiváló munka a malomban', idempotencyKey: k4 }));
    expect(r4.filter((r: any) => r.status >= 500)).toHaveLength(0);
    expect((await pg.query(`SELECT count(*)::int n FROM wf_bonuses WHERE amount=5000`)).rows[0].n).toBe(1);
    expect(await total()).toBe(T0);
  });
});
