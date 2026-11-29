/**
 * CORE 6.0 – NEMESIS LIFE: valódi PostgreSQL + Redis + HTTP + WebSocket ellen.
 * Lefedi a 17. pont teszt-listáját: tárgyfogyasztás, dupla fogyasztás, éhség/szomjúság, kijelentkezett karakter védelme, sérülések,
 * gyógyulás, képességfejlődés, AFK-farmolás elleni védelem, oktatási jogosultságok, bútorok tulajdonjoga, ruházat, telefon tulajdonjoga,
 * IC/OOC adatszivárgás, jogosulatlan interakció, hírnév-manipuláció, párhuzamos műveletek, újraindítás utáni adatmegmaradás,
 * modulok közötti kompatibilitás. A sérüléseket a Mock Game Adapter küldi (csak teszt-fiók karakterén).
 */
import request from 'supertest';
import { Client } from 'pg';
import { randomUUID, createHash, createHmac } from 'crypto';
import WebSocket from 'ws';
import { freshDb, env, newUser, TEST_DB } from './helpers';

env();
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');

let app: any; let http: any; let pg: Client; let owner: { token: string; id: string }; let port: number; let admin: { token: string; id: string };
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `k-${randomUUID()}`;
type P = { token: string; userId: string; cid: string; uuid: string; name: string; password: string };
const NAMES = ['Anna', 'Bálint', 'Csilla', 'Dénes', 'Eszter', 'Ferenc', 'Gabriella', 'Hunor', 'Ilona', 'János'];
let ni = 0;
async function makePlayer(test = false, existing?: P): Promise<P> {
  let u: any, userId: string;
  if (existing) { u = { token: existing.token, name: existing.name, password: existing.password }; userId = existing.userId; }
  else {
    u = await newUser(app); const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200); userId = me.body.id;
    await http.post(`/api/admin/users/${userId}/role`).set(auth(owner.token)).send({ role: 'PLAYER', reason: 'teszt' }).expect(200);
    if (test) await pg.query('UPDATE users SET is_test=true WHERE id=$1', [userId]);
    u.token = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: u.name, password: u.password }).expect(200)).body.accessToken;
  }
  const c = await http.post('/api/characters').set(auth(u.token)).send({ lastName: 'Életvitel', firstName: NAMES[ni++ % NAMES.length], birthDate: '1991-04-04', gender: 'NO', address: 'VIII. kerület, Élet utca 1.' }).expect(201);
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  await http.post('/api/admin/economy/grant').set(auth(owner.token)).send({ characterId: c.body.id, amount: '3000000', reason: 'Teszt tőke', idempotencyKey: key() }).expect(200);
  return { token: u.token, userId, cid: c.body.id, uuid, name: u.name, password: u.password };
}
const buy = (p: P, itemCode: string, quantity = 1) => http.post('/api/inventory/shop').set(auth(p.token)).send({ characterId: p.cid, itemCode, quantity, payFrom: 'CHECKING', idempotencyKey: key() });
const inst = async (p: P, code: string) => (await pg.query(`SELECT i.id, i.quantity FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.kind='CHARACTER' AND c.ref_id=$1 AND i.item_code=$2 ORDER BY i.created_at`, [p.uuid, code])).rows;
const vit = async (p: P) => (await http.get(`/api/life/vitals?characterId=${p.cid}`).set(auth(p.token)).expect(200)).body;
const setVit = (p: P, cols: string) => pg.query(`UPDATE character_vitals SET ${cols} WHERE character_id=$1`, [p.uuid]);
const rankId = async (i: string, code: string) => String((await pg.query(`SELECT r.id FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code=$1 AND r.code=$2`, [i, code])).rows[0].id);
let bridgeKey = '', bridgeSecret = '';
function bridge(type: string, payload: any, eventId = `ev-${randomUUID()}`) {
  const raw = JSON.stringify({ eventId, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(bridgeSecret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
  return http.post('/api/bridge/v1/events').set('Content-Type', 'application/json').set('X-Bridge-Key', bridgeKey).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw);
}
const setS = (k: string, value: number) => http.patch(`/api/admin/settings/${k}`).set(auth(owner.token)).send({ value, reason: 'LIFE teszt' }).expect(200);
const ix = async (p: P, code: string, target: any = {}) => {
  const s = await http.post('/api/life/interactions/start').set(auth(p.token)).send({ characterId: p.cid, code, target, idempotencyKey: key() });
  if (s.status !== 200) return s;
  await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [s.body.id]); // a tesztben a szerveroldali időtartamot „letelt”-re állítjuk
  return http.post(`/api/life/interactions/${s.body.id}/complete`).set(auth(p.token)).send({ characterId: p.cid });
};
const ok = (r: any) => { if (r.status !== 200) throw new Error(`${r.status} ${JSON.stringify(r.body)}`); return r; };
async function stateProperty(name: string) {
  const r = await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type: 'APARTMENT', name, address: `IX. kerület, ${name} 3.`, district: 'IX.', x: 450, y: 460,
    property: { listPrice: '1500000', rooms: 3, sizeM2: 70, garageCapacity: 0, storageKg: 500, utilitiesMonthly: '20000' }, reason: 'LIFE teszt ingatlan' }).expect(201);
  return r.body.property.public_id as string;
}

let A: P, B: P, C: P, MED: P, A2: P;
beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); port = app.getHttpServer().address().port; http = request(app.getHttpServer());
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner60' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner60'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner60', password: o.password }).expect(200);
  owner = { token: l.body.accessToken, id: (await http.get('/api/auth/me').set(auth(l.body.accessToken))).body.id };
  const ad = await newUser(app, { name: 'admin60' }); await pg.query(`UPDATE users SET role='SUPER_ADMIN' WHERE username='admin60'`);
  const al = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'admin60', password: ad.password }).expect(200);
  admin = { token: al.body.accessToken, id: (await http.get('/api/auth/me').set(auth(al.body.accessToken))).body.id };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '100000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-060' }).expect(200);
  A = await makePlayer(true); B = await makePlayer(true); C = await makePlayer(); MED = await makePlayer(true);
  A2 = await makePlayer(true, A); // ugyanannak a felhasználónak a második karaktere (alt)
  await http.post('/api/owner/state/institutions/MENTOK/members').set(auth(owner.token)).send({ target: MED.cid, rankId: await rankId('MENTOK', 'ORVOS'), reason: 'teszt kinevezés' }).expect(200);
  await http.post('/api/gov/institutions/duty/start').set(auth(MED.token)).send({ characterId: MED.cid }).expect(200);
  const c = await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'LIFE mock adapter', mode: 'MOCK', reason: 'CORE 6.0 teszt' }).expect(200);
  bridgeKey = c.body.keyId; bridgeSecret = c.body.secret;
}, 180000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('Étel és ital – fogyasztás', () => {
  it('tárgyfogyasztás: a megvásárolt étel ténylegesen levonásra kerül, az éhség javul, naplózva', async () => {
    await setVit(A, 'hunger = 40, thirst = 40').catch(() => null);
    await vit(A); await setVit(A, 'hunger = 40, thirst = 40');
    await buy(A, 'KENYER', 2).expect(200); await buy(A, 'VIZ', 1).expect(200);
    const [k] = await inst(A, 'KENYER'); expect(k.quantity).toBe(2);
    const r = await http.post('/api/life/food/consume').set(auth(A.token)).send({ characterId: A.cid, instanceId: k.id, idempotencyKey: key() }).expect(200);
    expect(r.body.effects.delta.hunger).toBeGreaterThan(0);
    expect((await inst(A, 'KENYER'))[0].quantity).toBe(1);
    const v = await vit(A); expect(v.vitals.hunger).toBeGreaterThan(40);
    expect((await pg.query(`SELECT count(*)::int n FROM item_events WHERE kind='CONSUME' AND actor_character_id=$1`, [A.uuid])).rows[0].n).toBe(1);
    const [w] = await inst(A, 'VIZ');
    await http.post('/api/life/food/consume').set(auth(A.token)).send({ characterId: A.cid, instanceId: w.id, idempotencyKey: key() }).expect(200);
    expect(await inst(A, 'VIZ')).toHaveLength(0); // az utolsó darabbal a példány is megszűnt
    expect((await vit(A)).vitals.thirst).toBeGreaterThan(40);
  });
  it('dupla fogyasztás: ugyanaz a kérés 5× párhuzamosan egyszer hat; 3 darabból 8 párhuzamos kérésre pontosan 3 sikerül; nyers alapanyag nem ehető', async () => {
    await buy(A, 'ALMA', 3).expect(200);
    const [a] = await inst(A, 'ALMA');
    const k1 = key();
    const same = await Promise.all([...Array(5)].map(() => http.post('/api/life/food/consume').set(auth(A.token)).send({ characterId: A.cid, instanceId: a.id, idempotencyKey: k1 })));
    expect(same.every((r) => r.status === 200)).toBe(true);
    expect((await inst(A, 'ALMA'))[0].quantity).toBe(2);
    const many = await Promise.all([...Array(8)].map(() => http.post('/api/life/food/consume').set(auth(A.token)).send({ characterId: A.cid, instanceId: a.id, idempotencyKey: key() })));
    expect(many.filter((r) => r.status === 200).length).toBe(2);
    expect(await inst(A, 'ALMA')).toHaveLength(0);
    expect((await pg.query(`SELECT count(*)::int n FROM consumption_log WHERE character_id=$1 AND item_code='ALMA'`, [A.uuid])).rows[0].n).toBe(3);
    await buy(A, 'TOJAS', 1).expect(200);
    const [egg] = await inst(A, 'TOJAS');
    expect((await http.post('/api/life/food/consume').set(auth(A.token)).send({ characterId: A.cid, instanceId: egg.id, idempotencyKey: key() }).expect(400)).body.code).toBe('NOT_EDIBLE');
    // más karakter tárgyát nem lehet elfogyasztani
    await buy(B, 'KENYER', 1).expect(200); const [bk] = await inst(B, 'KENYER');
    await http.post('/api/life/food/consume').set(auth(A.token)).send({ characterId: A.cid, instanceId: bk.id, idempotencyKey: key() }).expect(404);
  });
  it('szavatosság: lejárt étel csak kifejezett megerősítéssel ehető és megbetegít; áthelyezéssel nem frissíthető; alkohol növeli a véralkoholszintet', async () => {
    await buy(B, 'HAMBURGER', 2).expect(200);
    const [h] = await inst(B, 'HAMBURGER');
    await pg.query(`UPDATE item_instances SET created_at = now() - interval '20 hours', metadata = '{}' WHERE id=$1`, [h.id]);
    const r = await http.post('/api/life/food/consume').set(auth(B.token)).send({ characterId: B.cid, instanceId: h.id, idempotencyKey: key() }).expect(409);
    expect(r.body.code).toBe('SPOILED');
    // áthelyezés (átadás másnak, majd vissza) nem frissíti a szavatosságot
    await http.post('/api/inventory/transfer').set(auth(B.token)).send({ characterId: B.cid, instanceId: h.id, quantity: 1, to: A.cid, idempotencyKey: key() }).expect(200);
    const [ah] = await inst(A, 'HAMBURGER');
    expect((await http.post('/api/life/food/consume').set(auth(A.token)).send({ characterId: A.cid, instanceId: ah.id, idempotencyKey: key() }).expect(409)).body.code).toBe('SPOILED');
    const f = await http.post('/api/life/food/consume').set(auth(A.token)).send({ characterId: A.cid, instanceId: ah.id, idempotencyKey: key(), force: true }).expect(200);
    expect(f.body.spoiled).toBe(true);
    expect((await pg.query(`SELECT count(*)::int n FROM character_injuries WHERE character_id=$1 AND kind='POISONING'`, [A.uuid])).rows[0].n).toBe(1);
    await buy(C, 'SOR', 2).expect(200); const [s] = await inst(C, 'SOR');
    await http.post('/api/life/food/consume').set(auth(C.token)).send({ characterId: C.cid, instanceId: s.id, idempotencyKey: key() }).expect(200);
    const v = await vit(C); expect(v.vitals.bac).toBeGreaterThan(0.3); expect(v.effects.canDrive).toBe(false);
  });
});

describe('Életállapotok – éhség, szomjúság, kijelentkezett karakter védelme', () => {
  it('online idő alatt a szükségletek a beállított ütemben csökkennek; a szükségletek önmagukban nem ölnek (alsó határ)', async () => {
    await bridge('CHARACTER_STATE', { characterId: B.cid, online: true }).expect(200);
    await vit(B);
    await setVit(B, `hunger = 80, thirst = 80, health = 100, last_calc_at = now() - interval '5 hours'`);
    const v = await vit(B);
    expect(v.online).toBe(true);
    expect(v.vitals.hunger).toBeCloseTo(80 - 4 * 5, 0); expect(v.vitals.thirst).toBeCloseTo(80 - 6 * 5, 0);
    await setVit(B, `hunger = 0, thirst = 0, health = 60, last_calc_at = now() - interval '48 hours'`);
    const v2 = await vit(B);
    expect(v2.vitals.health).toBe(25); expect(v2.lifeState).toBe('ALIVE');
    await bridge('CHARACTER_STATE', { characterId: B.cid, online: false }).expect(200);
  });
  it('kijelentkezve semmi nem romlik (48 óra távollét után is változatlan); csak az online szakasz számít', async () => {
    await setVit(C, `hunger = 70, thirst = 70, health = 90, energy = 70, last_calc_at = now() - interval '48 hours'`).catch(() => null);
    await vit(C); await setVit(C, `hunger = 70, thirst = 70, health = 90, energy = 70, last_calc_at = now() - interval '48 hours'`);
    const v = await vit(C);
    expect(v.online).toBe(false); expect(v.offlineProtection).toBe(true);
    expect(v.vitals.hunger).toBe(70); expect(v.vitals.thirst).toBe(70); expect(v.vitals.health).toBe(90);
    // 2 óra online, majd kijelentkezés: csak a 2 óra számít
    await pg.query(`INSERT INTO character_presence(character_id, online, last_seen_at, source) VALUES ($1, true, now(), 'MOCK_ADAPTER') ON CONFLICT (character_id) DO UPDATE SET online = true`, [C.uuid]);
    await setVit(C, `hunger = 70, last_calc_at = now() - interval '2 hours'`);
    await pg.query(`UPDATE users SET is_test=true WHERE id=$1`, [C.userId]);
    await bridge('CHARACTER_STATE', { characterId: C.cid, online: false }).expect(200);
    await setVit(C, `last_calc_at = now() - interval '30 hours'`);
    const v2 = await vit(C);
    expect(v2.vitals.hunger).toBeCloseTo(70 - 8, 0);
    await pg.query(`UPDATE users SET is_test=false WHERE id=$1`, [C.userId]);
  });
});

describe('Egészségügy 2.0 – sérülés, ellátás, gyógyulás, halál', () => {
  it('sérülés a Mock Adapteren: életerő csökken, orvosi dokumentáció készül; éles karakteren elutasítva; idempotens', async () => {
    const id = `dmg-${randomUUID()}`;
    const r = await bridge('DAMAGE', { characterId: A.cid, kind: 'FRACTURE', bodyPart: 'BAL_LAB', severity: 3, damageId: id }).expect(200);
    expect(r.body.status).toBe('ACCEPTED');
    await bridge('DAMAGE', { characterId: A.cid, kind: 'FRACTURE', bodyPart: 'BAL_LAB', severity: 3, damageId: id }).expect(200);
    const inj = (await pg.query(`SELECT * FROM character_injuries WHERE character_id=$1 AND kind='FRACTURE'`, [A.uuid])).rows;
    expect(inj).toHaveLength(1); expect(inj[0].medical_event_id).not.toBeNull();
    const v = await vit(A); expect(v.effects.canSprint).toBe(false); expect(v.injuries.some((i: any) => i.kind === 'FRACTURE')).toBe(true);
    const live = await bridge('DAMAGE', { characterId: C.cid, kind: 'WOUND', severity: 2 }).expect(200);
    expect(live.body.status).toBe('REJECTED'); expect(live.body.error).toMatch(/MOCK|teszt/i);
  });
  it('súlyos vérzés → eszméletvesztés → automatikus EMS-bejelentés; mentős újraélesztés; munkaképtelenség; gyógyulás', async () => {
    await vit(B); await setVit(B, 'health = 30');
    await bridge('DAMAGE', { characterId: B.cid, kind: 'BLEEDING', severity: 5, bleeding: true, x: 120, y: 340 }).expect(200);
    let v = await vit(B); expect(v.lifeState).toBe('DOWNED');
    const call = (await pg.query(`SELECT * FROM dispatch_calls WHERE caller_character_id=$1 AND service='EMS' ORDER BY created_at DESC LIMIT 1`, [B.uuid])).rows[0];
    expect(call).toBeTruthy(); expect(call.priority).toBe(1);
    // eszméletlen karakter nem cselekedhet
    expect((await ix(B, 'PIHENES')).status).toBe(409);
    await http.post('/api/life/health/treat').set(auth(C.token)).send({ characterId: C.cid, patient: B.cid, revive: true, idempotencyKey: key() }).expect(403); // nem mentős
    const t = await http.post('/api/life/health/treat').set(auth(MED.token)).send({ characterId: MED.cid, patient: B.cid, revive: true, idempotencyKey: key() }).expect(200);
    expect(t.body.revived).toBe(true); expect(t.body.incapacityHours).toBeGreaterThan(0); expect(t.body.skillXp).toBeGreaterThan(0);
    v = await vit(B); expect(v.lifeState).toBe('ALIVE'); expect(v.incapacity).not.toBeNull();
    expect((await pg.query(`SELECT count(*)::int n FROM medical_events WHERE character_id=$1 AND kind='TREATMENT'`, [B.uuid])).rows[0].n).toBeGreaterThanOrEqual(1);
    // munkaképtelen: munka-interakció tiltva
    await setVit(B, 'fatigue = 10');
    expect((await ix(B, 'MUNKAVEGZES')).body.code).toBe('INCAPACITATED');
    await pg.query(`UPDATE character_injuries SET heals_at = now() - interval '1 minute' WHERE character_id=$1 AND status='TREATED'`, [B.uuid]);
    await http.post('/api/owner/life/tick').set(auth(owner.token)).send({}).expect(200);
    expect((await pg.query(`SELECT count(*)::int n FROM character_injuries WHERE character_id=$1 AND status<>'HEALED'`, [B.uuid])).rows[0].n).toBe(0);
  });
  it('ellátatlan eszméletlen karakter az időkorlát után kórházba kerül – vagyonvesztés nélkül (csak a felvételi díj)', async () => {
    const bal = async () => BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts WHERE owner_id=$1`, [A.uuid])).rows[0].s);
    const items0 = (await pg.query(`SELECT count(*)::int n FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.ref_id=$1`, [A.uuid])).rows[0].n;
    const b0 = await bal();
    await vit(A); await setVit(A, `life_state = 'DOWNED', health = 0, downed_at = now() - interval '30 minutes'`);
    await http.post('/api/owner/life/tick').set(auth(owner.token)).send({}).expect(200);
    const v = await vit(A); expect(v.lifeState).toBe('ALIVE'); expect(v.vitals.health).toBeGreaterThanOrEqual(30);
    expect(b0 - (await bal())).toBe(25000n);
    expect((await pg.query(`SELECT count(*)::int n FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.ref_id=$1`, [A.uuid])).rows[0].n).toBe(items0);
  });
  it('elsősegély: kötszerrel a vérzés elállítható; a nyújtó egészségügyi tapasztalatot kap', async () => {
    await bridge('DAMAGE', { characterId: A.cid, kind: 'WOUND', severity: 2, bleeding: true }).expect(200);
    await buy(MED, 'KOTSZER', 1).expect(200);
    const r = ok(await ix(MED, 'ELSOSEGELY_NYUJTAS', { patient: A.cid }));
    expect(r.body.status).toBe('COMPLETED'); expect(r.body.result.kit).toBe('KOTSZER'); expect(r.body.result.stabilized).toBeGreaterThanOrEqual(1);
    expect((await pg.query(`SELECT count(*)::int n FROM character_injuries WHERE character_id=$1 AND bleeding AND status='ACTIVE'`, [A.uuid])).rows[0].n).toBe(0);
  });
});

describe('Képességek – fejlődés és farmolás elleni védelem', () => {
  it('ellenőrzött tevékenység XP-t ad; ismétlés csökken; ugyanaz a hivatkozás nem ad újra; napi plafon; nincs kliensoldali XP-végpont', async () => {
    const r1 = ok(await ix(C, 'EDZES'));
    expect(r1.body.result.xp.ERONLET).toBe(25);
    await pg.query(`UPDATE interaction_runs SET finished_at = now() - interval '1 hour' WHERE character_id=$1 AND def_code='EDZES'`, [C.uuid]); // várakozási idő letelt
    const r2 = ok(await ix(C, 'EDZES'));
    expect(r2.body.result.xp.ERONLET).toBeLessThan(25); // ismétlési csökkentés
    const { SkillsService } = require('../src/life/skills.service');
    const sk = app.get(SkillsService); const { DbService } = require('../src/db/db.service'); const dbs = app.get(DbService);
    const again = await dbs.tx((t: any) => sk.grant(t, C.uuid, 'ERONLET', 25, 'TRAINING', r1.body.id));
    expect(again.granted).toBe(0); expect(again.replayed).toBe(true);
    // napi plafon (250 XP erőnlét)
    let total = 0; for (let i = 0; i < 20; i++) total += (await dbs.tx((t: any) => sk.grant(t, C.uuid, 'ERONLET', 100, `SRC${i}`, `ref-${i}`))).granted;
    const today = (await pg.query(`SELECT sum(granted_xp)::int s FROM skill_xp_events WHERE character_id=$1 AND skill_code='ERONLET' AND created_at >= date_trunc('day', now())`, [C.uuid])).rows[0].s;
    expect(today).toBeLessThanOrEqual(250);
    await http.post('/api/life/skills').set(auth(C.token)).send({ characterId: C.cid, skill: 'ERONLET', xp: 10000 }).expect(404);
    const view = await http.get(`/api/life/skills?characterId=${C.cid}`).set(auth(C.token)).expect(200);
    expect(view.body.skills.find((s: any) => s.code === 'ERONLET').level).toBeGreaterThanOrEqual(1);
  });
  it('AFK-farmolás: azonnali befejezés (a szerveridő előtt) elutasítva; várakozási idő alatt nem indítható újra; párhuzamosan csak egy tevékenység', async () => {
    const s = await http.post('/api/life/interactions/start').set(auth(A.token)).send({ characterId: A.cid, code: 'PIHENES', idempotencyKey: key() }).expect(200);
    expect(s.body.physicalVerified).toBe(false);
    expect((await http.post(`/api/life/interactions/${s.body.id}/complete`).set(auth(A.token)).send({ characterId: A.cid }).expect(409)).body.code).toBe('TOO_EARLY');
    expect((await http.post('/api/life/interactions/start').set(auth(A.token)).send({ characterId: A.cid, code: 'EDZES', idempotencyKey: key() }).expect(409)).body.code).toBe('BUSY');
    await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [s.body.id]);
    await http.post(`/api/life/interactions/${s.body.id}/complete`).set(auth(A.token)).send({ characterId: A.cid }).expect(200);
    expect((await http.post('/api/life/interactions/start').set(auth(A.token)).send({ characterId: A.cid, code: 'PIHENES', idempotencyKey: key() }).expect(409)).body.code).toBe('COOLDOWN');
    // a lezárt műszak (szerveroldali idő) ad XP-t, a túl rövid nem
    expect((await pg.query(`SELECT count(*)::int n FROM skill_xp_events WHERE character_id=$1 AND source='WORK_SHIFT'`, [A.uuid])).rows[0].n).toBe(0);
  });
});

describe('Oktatás – képzés, vizsga, bizonyítvány, munkaerőpiac', () => {
  it('képesítés nélkül nem lehet autószerelőnek jelentkezni; képzés díjjal → órák (gyorsítás ellen védve) → vizsga → aláírt bizonyítvány + engedély → jelentkezés sikeres', async () => {
    const loc = await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type: 'WORKPLACE', name: 'Csepeli műhely', address: 'XXI. kerület, Műhely utca 2.', district: 'XXI.', x: 300, y: 300, reason: 'LIFE teszt' }).expect(201);
    await http.post('/api/businesses').set(auth(C.token)).send({ characterId: C.cid, name: 'Csepeli Szerviz', legalForm: 'EV', capital: '100000', hqLocationId: loc.body.publicId, idempotencyKey: key() }).expect(200);
    const bizId = (await pg.query(`SELECT public_id FROM businesses WHERE name='Csepeli Szerviz'`)).rows[0].public_id;
    const post = await http.post('/api/jobs/postings').set(auth(C.token)).send({ characterId: C.cid, businessId: bizId, jobCode: 'AUTOSZERELO', title: 'Autószerelő', rate: '3000', slots: 2 }).expect(200);
    const postingId = post.body.publicId;
    expect(postingId).toBeTruthy();
    const bad = await http.post(`/api/jobs/postings/${postingId}/apply`).set(auth(B.token)).send({ characterId: B.cid }).expect(400);
    expect(bad.body.code).toBe('REQUIREMENTS');
    const bank0 = BigInt((await pg.query(`SELECT balance FROM ledger_accounts WHERE owner_id=$1 AND kind='CHECKING'`, [B.uuid])).rows[0].balance);
    const e = await http.post('/api/life/education/enroll').set(auth(B.token)).send({ characterId: B.cid, course: 'AUTOSZERELO', idempotencyKey: key() }).expect(200);
    expect(BigInt((await pg.query(`SELECT balance FROM ledger_accounts WHERE owner_id=$1 AND kind='CHECKING'`, [B.uuid])).rows[0].balance)).toBe(bank0 - 110000n);
    await http.post('/api/life/education/enroll').set(auth(B.token)).send({ characterId: B.cid, course: 'AUTOSZERELO', idempotencyKey: key() }).expect(409);
    await http.post('/api/life/education/exam/start').set(auth(B.token)).send({ characterId: B.cid, enrollment: e.body.enrollment }).expect(409);
    await http.post('/api/life/education/lesson').set(auth(B.token)).send({ characterId: B.cid, enrollment: e.body.enrollment }).expect(200);
    expect((await http.post('/api/life/education/lesson').set(auth(B.token)).send({ characterId: B.cid, enrollment: e.body.enrollment }).expect(409)).body.code).toBe('TOO_SOON');
    for (let i = 0; i < 3; i++) { await pg.query(`UPDATE course_enrollments SET last_lesson_at = now() - interval '1 hour' WHERE public_id=$1`, [e.body.enrollment]); await http.post('/api/life/education/lesson').set(auth(B.token)).send({ characterId: B.cid, enrollment: e.body.enrollment }).expect(200); }
    const ex = await http.post('/api/life/education/exam/start').set(auth(B.token)).send({ characterId: B.cid, enrollment: e.body.enrollment }).expect(200);
    const correct = new Map((await pg.query(`SELECT id, correct FROM course_questions WHERE course_code='AUTOSZERELO'`)).rows.map((r: any) => [r.id, r.correct]));
    const sub = await http.post('/api/life/education/exam/submit').set(auth(B.token)).send({ characterId: B.cid, attemptId: ex.body.attemptId, answers: ex.body.questions.map((q: any) => correct.get(q.id)) }).expect(200);
    expect(sub.body.passed).toBe(true); expect(sub.body.license).toBe('AUTOSZERELO_KEPESITES');
    const doc = (await pg.query(`SELECT * FROM documents WHERE public_id=$1`, [sub.body.document])).rows[0];
    expect(doc.type_code).toBe('SZAKMAI_BIZONYITVANY');
    const ver = await http.post('/api/gov/citizen/verify').send({ publicId: doc.public_id }).expect(200);
    expect(JSON.stringify(ver.body)).toMatch(/VALID|valid|true/);
    await http.post(`/api/jobs/postings/${postingId}/apply`).set(auth(B.token)).send({ characterId: B.cid }).expect(200);
    expect((await pg.query(`SELECT count(*)::int n FROM skill_xp_events WHERE character_id=$1 AND skill_code='AUTOSZERELES'`, [B.uuid])).rows[0].n).toBeGreaterThan(0);
  });
  it('több különböző szakmai bizonyítvány egy karakternél (regresszió: documents_one_valid); érvényes bizonyítvány mellett nincs újra-beiratkozás; lejárat után megújítható', async () => {
    const pass = async (p: P, course: string) => {
      await pg.query(`UPDATE courses SET lesson_gap_min = 0 WHERE code = $1`, [course]);
      const e = await http.post('/api/life/education/enroll').set(auth(p.token)).send({ characterId: p.cid, course, idempotencyKey: key() }).expect(200);
      const n = (await pg.query(`SELECT lessons FROM courses WHERE code=$1`, [course])).rows[0].lessons;
      for (let i = 0; i < n; i++) await http.post('/api/life/education/lesson').set(auth(p.token)).send({ characterId: p.cid, enrollment: e.body.enrollment }).expect(200);
      const ex = await http.post('/api/life/education/exam/start').set(auth(p.token)).send({ characterId: p.cid, enrollment: e.body.enrollment }).expect(200);
      const correct = new Map((await pg.query(`SELECT id, correct FROM course_questions WHERE course_code=$1`, [course])).rows.map((r: any) => [r.id, r.correct]));
      return (await http.post('/api/life/education/exam/submit').set(auth(p.token)).send({ characterId: p.cid, attemptId: ex.body.attemptId, answers: ex.body.questions.map((q: any) => correct.get(q.id)) }).expect(200)).body;
    };
    const t1 = await pass(B, 'TARGONCA'); expect(t1.passed).toBe(true);
    const valid = async () => (await pg.query(`SELECT subject_ref FROM documents WHERE character_id=$1 AND type_code='SZAKMAI_BIZONYITVANY' AND status='VALID' ORDER BY subject_ref`, [B.uuid])).rows.map((r: any) => r.subject_ref);
    expect(await valid()).toEqual(['AUTOSZERELO', 'TARGONCA']);
    // érvényes bizonyítvány mellett ugyanarra a képzésre nem lehet újra beiratkozni
    expect((await http.post('/api/life/education/enroll').set(auth(B.token)).send({ characterId: B.cid, course: 'TARGONCA', idempotencyKey: key() }).expect(409)).body.code).toBe('ALREADY_CERTIFIED');
    // lejárat után a LIFE-ütem lejárttá teszi, és megújítható
    await pg.query(`UPDATE certificates SET expires_at = now() - interval '1 day' WHERE character_id=$1 AND course_code='TARGONCA'`, [B.uuid]);
    expect((await http.post('/api/owner/life/tick').set(auth(owner.token)).send({}).expect(200)).body.certificatesExpired).toBe(1);
    expect((await pg.query(`SELECT status FROM documents WHERE public_id=$1`, [t1.document])).rows[0].status).toBe('EXPIRED');
    const t2 = await pass(B, 'TARGONCA'); expect(t2.passed).toBe(true);
    expect(await valid()).toEqual(['AUTOSZERELO', 'TARGONCA']);
    expect((await http.post('/api/gov/citizen/verify').send({ publicId: t1.document }).expect(200)).body.valid).toBe(false);
    expect((await http.post('/api/gov/citizen/verify').send({ publicId: t2.document }).expect(200)).body.valid).toBe(true);
  });
  it('a tulajdonos kikapcsolhatja a képesítési követelményt (auditált beállítás); előfeltétel nélküli képzésre nem lehet beiratkozni', async () => {
    expect((await http.post('/api/life/education/enroll').set(auth(C.token)).send({ characterId: C.cid, course: 'ORVOSI_KEPZES', idempotencyKey: key() }).expect(400)).body.code).toBe('REQUIREMENTS');
    await http.patch('/api/admin/settings/edu_requirements_enabled').set(auth(owner.token)).send({ value: 0 }).expect(400); // indoklás kötelező
    await setS('edu_requirements_enabled', 0);
    expect((await pg.query(`SELECT count(*)::int n FROM economy_settings_history WHERE key='edu_requirements_enabled'`)).rows[0].n).toBe(1);
    await setS('edu_requirements_enabled', 1);
  });
});

describe('Lakás 2.0 – bútorok tulajdonjoga, kulcsok, tárolók', () => {
  let PROP = '';
  it('bútor: csak saját ingatlanba / jogosultsággal helyezhető el; tulajdonosa megmarad; a lakótárs bútora az övé marad', async () => {
    PROP = await stateProperty('Élet lakás');
    await http.post(`/api/properties/${PROP}/buy`).set(auth(A.token)).send({ characterId: A.cid, idempotencyKey: key() }).expect(200);
    // a nehéz bútor nem fér a zsebbe – házhozszállítással közvetlenül az ingatlanba kerül
    expect((await buy(A, 'AGY', 1).expect(400)).body.code).toBe('CAPACITY');
    expect((await http.post('/api/life/housing/buy').set(auth(B.token)).send({ characterId: B.cid, propertyId: PROP, itemCode: 'AGY', idempotencyKey: key() }).expect(403)).body.code).toBe('NO_PROPERTY_ACCESS');
    const bk = key();
    const par = await Promise.all([1, 2, 3].map(() => http.post('/api/life/housing/buy').set(auth(A.token)).send({ characterId: A.cid, propertyId: PROP, itemCode: 'AGY', room: 'Hálószoba', idempotencyKey: bk })));
    expect(par.every((r) => r.status === 200)).toBe(true);
    expect((await pg.query(`SELECT count(*)::int n FROM property_furniture f JOIN item_instances i ON i.id=f.item_instance_id WHERE i.item_code='AGY'`)).rows[0].n).toBe(1);
    const p = par[0];
    await http.post(`/api/life/housing/furniture/${p.body.furnitureId}/move`).set(auth(A.token)).send({ characterId: A.cid, room: 'Hálószoba', x: 2.5, y: 1, z: 0, rot: 90 }).expect(200);
    for (const code of ['HUTOSZEKRENY', 'SZEF', 'KONYHAPULT']) await http.post('/api/life/housing/buy').set(auth(A.token)).send({ characterId: A.cid, propertyId: PROP, itemCode: code, idempotencyKey: key() }).expect(200);
    const f = (await pg.query(`SELECT f.*, i.container_id FROM property_furniture f JOIN item_instances i ON i.id=f.item_instance_id WHERE f.public_id=$1`, [p.body.furnitureId])).rows[0];
    expect(f.owner_character_id).toBe(A.uuid); expect(Number(f.pos_x)).toBe(2.5); expect(f.game_object_ref).toBeNull();
    // lakótárs berendezési joggal saját bútort hoz
    await http.post('/api/life/housing/keys').set(auth(A.token)).send({ characterId: A.cid, propertyId: PROP, target: B.cid, role: 'RESIDENT', storage: true, furnish: true }).expect(200);
    await buy(B, 'LAMPA', 1).expect(200); const [lampa] = await inst(B, 'LAMPA');
    const bl = await http.post('/api/life/housing/place').set(auth(B.token)).send({ characterId: B.cid, propertyId: PROP, instanceId: lampa.id, idempotencyKey: key() }).expect(200);
    // a tulajdonos felszedheti, de a bútor a TULAJDONOSÁHOZ (B) kerül vissza
    const u = await http.post(`/api/life/housing/furniture/${bl.body.furnitureId}/unplace`).set(auth(A.token)).send({ characterId: A.cid, idempotencyKey: key() }).expect(200);
    expect(u.body.returnedTo).toMatch(/tulajdonosa/);
    expect(await inst(B, 'LAMPA')).toHaveLength(1);
    // vendég: nem rendezhet be, nem fér a tárolókhoz
    await http.post('/api/life/housing/keys').set(auth(A.token)).send({ characterId: A.cid, propertyId: PROP, target: C.cid, role: 'GUEST', hours: 2 }).expect(200);
    await buy(C, 'LAMPA', 1).expect(200); const [cl] = await inst(C, 'LAMPA');
    expect((await http.post('/api/life/housing/place').set(auth(C.token)).send({ characterId: C.cid, propertyId: PROP, instanceId: cl.id, idempotencyKey: key() }).expect(403)).body.code).toBe('NO_FURNISH_RIGHT');
  });
  it('széf csak széfjoggal; hűtőben lassabban romlik az étel; alvás ágyban, főzés konyhában (kopás, fogyasztásmérés)', async () => {
    const furn = (await pg.query(`SELECT f.public_id, d.function FROM property_furniture f JOIN item_instances i ON i.id=f.item_instance_id JOIN furniture_defs d ON d.item_code=i.item_code WHERE f.property_id=(SELECT id FROM properties WHERE public_id=$1)`, [PROP])).rows;
    const safe = furn.find((x: any) => x.function === 'SAFE').public_id, fridge = furn.find((x: any) => x.function === 'FRIDGE').public_id;
    expect((await http.get(`/api/life/housing/furniture/${safe}/storage?characterId=${B.cid}`).set(auth(B.token)).expect(403)).body.code).toBe('NO_SAFE_ACCESS');
    await http.get(`/api/life/housing/furniture/${safe}/storage?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    await buy(A, 'TEJ', 1).expect(200); const [tej] = await inst(A, 'TEJ');
    await http.post(`/api/life/housing/furniture/${fridge}/storage`).set(auth(A.token)).send({ characterId: A.cid, instanceId: tej.id, quantity: 1, direction: 'IN', idempotencyKey: key() }).expect(200);
    const st = await http.get(`/api/life/housing/furniture/${fridge}/storage?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    expect(st.body.items[0].freshness.inFridge).toBe(true);
    await buy(A, 'LISZT', 1).expect(200); await buy(A, 'TOJAS', 2).expect(200); await buy(A, 'TEJ', 1).expect(200);
    const cook = ok(await ix(A, 'FOZES', { recipe: 'PALACSINTASUTES', propertyId: PROP }));
    expect(cook.body.status).toBe('COMPLETED'); expect(cook.body.result.quantity).toBe(4);
    expect((await inst(A, 'PALACSINTA'))[0].quantity).toBe(4);
    await vit(A); await setVit(A, 'fatigue = 80');
    const sleep = ok(await ix(A, 'ALVAS', { propertyId: PROP }));
    expect(sleep.body.result.vitals.fatigue).toBeLessThan(80);
    const homes = await http.get(`/api/life/housing?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    expect(homes.body.homes[0].utilities.kwh).toBeGreaterThan(0);
  });
});

describe('Ruházat', () => {
  it('ruhavásárlás, felvétel, szett; egyenruhát csak intézményi tag vehet fel / igényelhet; átadott ruha lekerül', async () => {
    await buy(C, 'FARMER', 1).expect(200); await buy(C, 'POLO', 1).expect(200);
    const [f] = await inst(C, 'FARMER'); const [p] = await inst(C, 'POLO');
    await http.post('/api/life/clothing/equip').set(auth(C.token)).send({ characterId: C.cid, instanceId: f.id }).expect(200);
    await http.post('/api/life/clothing/equip').set(auth(C.token)).send({ characterId: C.cid, instanceId: p.id }).expect(200);
    await http.post('/api/life/clothing/outfits').set(auth(C.token)).send({ characterId: C.cid, name: 'Hétköznapi' }).expect(200);
    let w = await http.get(`/api/life/clothing?characterId=${C.cid}`).set(auth(C.token)).expect(200);
    expect(w.body.items.filter((i: any) => i.worn)).toHaveLength(2);
    expect(w.body.items.every((i: any) => /^NMS-CL-\d{5}$/.test(i.nemesisCode) && i.gameModel === null)).toBe(true);
    await http.post('/api/inventory/transfer').set(auth(C.token)).send({ characterId: C.cid, instanceId: p.id, quantity: 1, to: B.cid, idempotencyKey: key() }).expect(200);
    w = await http.get(`/api/life/clothing?characterId=${C.cid}`).set(auth(C.token)).expect(200);
    expect(w.body.items.filter((i: any) => i.worn)).toHaveLength(1);
    expect((await http.post('/api/life/clothing/uniform').set(auth(C.token)).send({ characterId: C.cid, itemCode: 'EGYENRUHA_MENTOS' }).expect(403)).body.code).toBe('UNIFORM_NOT_ALLOWED');
    const u = await http.post('/api/life/clothing/uniform').set(auth(MED.token)).send({ characterId: MED.cid, itemCode: 'EGYENRUHA_MENTOS' }).expect(200);
    await http.post('/api/life/clothing/equip').set(auth(MED.token)).send({ characterId: MED.cid, instanceId: u.body.instanceId }).expect(200);
    await http.post('/api/life/clothing/uniform').set(auth(MED.token)).send({ characterId: MED.cid, itemCode: 'EGYENRUHA_MENTOS' }).expect(409);
    // átadott egyenruhát a nem-tag nem veheti fel
    await http.post('/api/inventory/transfer').set(auth(MED.token)).send({ characterId: MED.cid, instanceId: u.body.instanceId, quantity: 1, to: C.cid, idempotencyKey: key() }).expect(200);
    expect((await http.post('/api/life/clothing/equip').set(auth(C.token)).send({ characterId: C.cid, instanceId: u.body.instanceId }).expect(403)).body.code).toBe('UNIFORM_NOT_ALLOWED');
  });
});

describe('Kapcsolatok (IC) és hírnév', () => {
  it('kapcsolat csak a másik fél hozzájárulásával; házasság anyakönyvi kivonattal; egyoldalú válás várakozással; IC és OOC elkülönítve', async () => {
    const r = await http.post('/api/life/relationships').set(auth(A.token)).send({ characterId: A.cid, target: B.cid, kind: 'PARKAPCSOLAT' }).expect(200);
    await http.post(`/api/life/relationships/${r.body.id}/respond`).set(auth(A.token)).send({ characterId: A.cid, accept: true }).expect(403);
    await http.post(`/api/life/relationships/${r.body.id}/respond`).set(auth(B.token)).send({ characterId: B.cid, accept: true }).expect(200);
    expect((await http.post('/api/life/relationships').set(auth(A.token)).send({ characterId: A.cid, target: C.cid, kind: 'HAZASTARS' }).expect(409)).body.code).toBe('PARTNERSHIP_REQUIRED');
    const m = await http.post('/api/life/relationships').set(auth(B.token)).send({ characterId: B.cid, target: A.cid, kind: 'HAZASTARS' }).expect(200);
    const acc = await http.post(`/api/life/relationships/${m.body.id}/respond`).set(auth(A.token)).send({ characterId: A.cid, accept: true }).expect(200);
    expect(acc.body.marriageCertificate).toMatch(/^NRP-HA/);
    expect((await pg.query(`SELECT count(*)::int n FROM documents WHERE type_code='HAZASSAGI_ANYAKONYVI' AND status='VALID'`)).rows[0].n).toBe(2);
    // OOC barátság nem jött létre
    expect((await pg.query(`SELECT count(*)::int n FROM friendships`)).rows[0].n).toBe(0);
    const list = await http.get(`/api/life/relationships?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    const raw = JSON.stringify(list.body);
    for (const leak of [B.name, `${B.name}@test.hu`, B.userId]) expect(raw).not.toContain(leak);
    const d = await http.post(`/api/life/relationships/${m.body.id}/end`).set(auth(A.token)).send({ characterId: A.cid, reason: 'Elhidegültünk' }).expect(200);
    expect(d.body.status).toBe('ENDING');
    await pg.query(`UPDATE ic_relationships SET end_effective_at = now() - interval '1 minute' WHERE public_id=$1`, [m.body.id]);
    await http.post('/api/owner/life/tick').set(auth(owner.token)).send({}).expect(200);
    expect((await pg.query(`SELECT status FROM ic_relationships WHERE public_id=$1`, [m.body.id])).rows[0].status).toBe('ENDED');
    expect((await pg.query(`SELECT count(*)::int n FROM documents WHERE type_code='HAZASSAGI_ANYAKONYVI' AND status='REVOKED'`)).rows[0].n).toBe(2);
  });
  it('hírnév-manipuláció: csak ügylet résztvevője értékelhet, egyszer; alt-karakter és önértékelés tiltva; kölcsönös értékelés megjelölve', async () => {
    const me = (await pg.query(`SELECT public_id FROM medical_events WHERE character_id=$1 AND provider_character_id=$2 ORDER BY created_at DESC LIMIT 1`, [B.uuid, MED.uuid])).rows[0].public_id;
    await http.post('/api/life/reviews').set(auth(C.token)).send({ characterId: C.cid, contextType: 'SZOLGALTATAS', contextRef: me, dimension: 'SZAKMAI', rating: 1 }).expect(403);
    await http.post('/api/life/reviews').set(auth(B.token)).send({ characterId: B.cid, contextType: 'SZOLGALTATAS', contextRef: 'NEM-LETEZIK', dimension: 'SZAKMAI', rating: 5 }).expect(404);
    await http.post('/api/life/reviews').set(auth(B.token)).send({ characterId: B.cid, contextType: 'SZOLGALTATAS', contextRef: me, dimension: 'SZAKMAI', rating: 5 }).expect(200);
    expect((await http.post('/api/life/reviews').set(auth(B.token)).send({ characterId: B.cid, contextType: 'SZOLGALTATAS', contextRef: me, dimension: 'SZAKMAI', rating: 5 }).expect(409)).body.code).toBe('ALREADY_REVIEWED');
    // alt-karakter: MED felhasználójának második karaktere „páciensként” értékelné MED-et
    const MED2 = await makePlayer(true, MED);
    const ev = await http.post('/api/life/health/treat').set(auth(MED.token)).send({ characterId: MED.cid, patient: MED2.cid, revive: false, idempotencyKey: key() });
    if (ev.status === 400) { await bridge('DAMAGE', { characterId: MED2.cid, kind: 'WOUND', severity: 1 }).expect(200); await http.post('/api/life/health/treat').set(auth(MED.token)).send({ characterId: MED.cid, patient: MED2.cid, idempotencyKey: key() }).expect(200); }
    const me2 = (await pg.query(`SELECT public_id FROM medical_events WHERE character_id=$1 AND provider_character_id=$2 ORDER BY created_at DESC LIMIT 1`, [MED2.uuid, MED.uuid])).rows[0].public_id;
    expect((await http.post('/api/life/reviews').set(auth(MED.token)).send({ characterId: MED2.cid, contextType: 'SZOLGALTATAS', contextRef: me2, dimension: 'SZAKMAI', rating: 5 }).expect(403)).body.code).toBe('SELF_REVIEW');
    // kölcsönös értékelés: MED → B (új ellátás, ahol B a szolgáltató nem lehet – ezért a modellt közvetlen sorral teszteljük)
    await pg.query(`INSERT INTO reviews(reviewer_character_id, subject_type, subject_id, dimension, rating, context_type, context_ref) VALUES ($1,'CHARACTER',$2,'SZAKMAI',5,'SZOLGALTATAS','TESZT-RECIP')`, [MED.uuid, B.uuid]);
    await bridge('DAMAGE', { characterId: B.cid, kind: 'WOUND', severity: 1 }).expect(200);
    await http.post('/api/life/health/treat').set(auth(MED.token)).send({ characterId: MED.cid, patient: B.cid, idempotencyKey: key() }).expect(200);
    const me3 = (await pg.query(`SELECT public_id FROM medical_events WHERE character_id=$1 AND provider_character_id=$2 AND kind='TREATMENT' ORDER BY created_at DESC LIMIT 1`, [B.uuid, MED.uuid])).rows[0].public_id;
    const rr = await http.post('/api/life/reviews').set(auth(B.token)).send({ characterId: B.cid, contextType: 'SZOLGALTATAS', contextRef: me3, dimension: 'SZAKMAI', rating: 5 }).expect(200);
    expect(rr.body.flagged).toBe(true); expect(rr.body.weight).toBe(0);
    const rep = await http.get(`/api/life/reputation?characterId=${MED.cid}`).set(auth(MED.token)).expect(200);
    expect(rep.body.dimensions.find((d: any) => d.key === 'SZAKMAI').score).toBeLessThan(4.5); // Bayes-átlag: néhány 5-ös nem ad szélsőséges pontot
    expect(JSON.stringify(rep.body)).not.toMatch(/criminal|bűnözői hírnév:|tier/i);
  });
  it('bizalmas bűnözői hírnév: nincs játékos-végpont, nem szerepel profilban; tulajdonosi betekintés csak indoklással, auditálva', async () => {
    const { ReputationService } = require('../src/life/reputation.service');
    await app.get(ReputationService).criminalAdjust(C.uuid, 'game.crime', 40, 'teszt-1');
    await app.get(ReputationService).criminalAdjust(C.uuid, 'game.crime', 40, 'teszt-1'); // idempotens
    expect((await pg.query(`SELECT score FROM criminal_reputation WHERE character_id=$1`, [C.uuid])).rows[0].score).toBe(40);
    for (const path of [`/api/life/reputation?characterId=${C.cid}`, `/api/life/reputation/public/${C.cid}`]) {
      const r = await http.get(path).set(auth(C.token)).expect(200); expect(JSON.stringify(r.body)).not.toMatch(/FELTUNO|criminal/i);
    }
    await http.post('/api/owner/life/criminal-reputation/view').set(auth(admin.token)).send({ character: C.cid, reason: 'Ellenőrzés teszt' }).expect(403); // csak OWNER
    await http.post('/api/owner/life/criminal-reputation/view').set(auth(owner.token)).send({ character: C.cid, reason: 'x' }).expect(400);
    const v = await http.post('/api/owner/life/criminal-reputation/view').set(auth(owner.token)).send({ character: C.cid, reason: 'CORE 7.0 előkészítés – modellellenőrzés' }).expect(200);
    expect(v.body.tier).toBe('FELTUNO');
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='life.criminal_rep.view'`)).rows[0].n).toBe(1);
  });
});

describe('Telefon (IC)', () => {
  it('telefon vásárlása, SIM, SMS valós időben IC adattal; mobilbank NFt-utalás telefonszámra; hanghívás őszintén „nem elérhető”', async () => {
    for (const p of [A, B]) { await buy(p, 'NEMESIS_N1', 1).expect(200); }
    const sa = await http.post('/api/life/phone/sim/buy').set(auth(A.token)).send({ characterId: A.cid, idempotencyKey: key() }).expect(200);
    const sb = await http.post('/api/life/phone/sim/buy').set(auth(B.token)).send({ characterId: B.cid, idempotencyKey: key() }).expect(200);
    expect(sa.body.number).toMatch(/^NMS-\d{3}-\d{4}$/); // CORE 6.1: belső, nem tárcsázható azonosító
    for (const [p, s] of [[A, sa], [B, sb]] as const) { const st = await http.get(`/api/life/phone?characterId=${p.cid}`).set(auth(p.token)).expect(200); await http.post('/api/life/phone/sim/insert').set(auth(p.token)).send({ characterId: p.cid, phoneId: st.body.phones[0].id, simInstanceId: s.body.simInstanceId }).expect(200); }
    // CORE 6.1: valódi telefonszám-formátum nem használható, a belső azonosító kötetlen beírása egységesítődik
    expect((await http.post('/api/life/phone/contacts').set(auth(B.token)).send({ characterId: B.cid, name: 'Valódi szám', number: '+36 30 123 4567' }).expect(400)).body.code).toBe('BAD_NUMBER');
    const loose = sa.body.number.replace(/-/g, ' ').toLowerCase();
    await http.post('/api/life/phone/contacts').set(auth(B.token)).send({ characterId: B.cid, name: 'Anna (IC)', number: loose }).expect(200);
    expect((await http.get(`/api/life/phone/contacts?characterId=${B.cid}`).set(auth(B.token)).expect(200)).body.items.map((x: any) => x.number)).toContain(sa.body.number);
    const { normNumber } = require('../src/life/phone.service'); expect(normNumber('+36 99 648 6331')).toBe('+36 99 648 6331'); expect(normNumber('4821977')).toBe('NMS-482-1977');
    // B WebSocketen figyel
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/ws`); const evs: any[] = [];
    await new Promise<void>((res) => { ws.on('open', () => ws.send(JSON.stringify({ t: 'auth', token: B.token }))); ws.on('message', (m) => { const x = JSON.parse(m.toString()); evs.push(x); if (x.t === 'ready') res(); }); });
    const cid = `sms-${randomUUID()}`;
    const s1 = await Promise.all([1, 2, 3].map(() => http.post('/api/life/phone/sms').set(auth(A.token)).send({ characterId: A.cid, to: [sb.body.number], body: 'Szia, ráérsz este?', clientId: cid })));
    expect(s1.every((r) => r.status === 200)).toBe(true);
    expect((await pg.query(`SELECT count(*)::int n FROM phone_messages WHERE client_id=$1`, [cid])).rows[0].n).toBe(1);
    for (let i = 0; i < 30 && !evs.some((e) => e.t === 'event' && e.type === 'phone.sms'); i++) await new Promise((r) => setTimeout(r, 100));
    const ev = evs.find((e) => e.t === 'event' && e.type === 'phone.sms'); ws.close();
    expect(ev.from).toBe(sa.body.number); expect(ev.fromName).toBe('Anna (IC)'); expect(ev.body).toBe('Szia, ráérsz este?');
    for (const leak of [A.name, A.userId, `${A.name}@test.hu`]) expect(JSON.stringify(ev)).not.toContain(leak);
    const th = await http.get(`/api/life/phone/threads?characterId=${B.cid}`).set(auth(B.token)).expect(200);
    expect(th.body.items[0].unread).toBe(1);
    // mobilbank: utalás telefonszámra
    const b0 = BigInt((await pg.query(`SELECT balance FROM ledger_accounts WHERE owner_id=$1 AND kind='CHECKING'`, [B.uuid])).rows[0].balance);
    await http.post('/api/life/phone/bank/transfer').set(auth(A.token)).send({ characterId: A.cid, to: sb.body.number, amount: '12500', reference: 'Vacsora', idempotencyKey: key() }).expect(200);
    expect(BigInt((await pg.query(`SELECT balance FROM ledger_accounts WHERE owner_id=$1 AND kind='CHECKING'`, [B.uuid])).rows[0].balance)).toBe(b0 + 12500n);
    const call = await http.post('/api/life/phone/call').set(auth(A.token)).send({ characterId: A.cid, to: sb.body.number }).expect(200);
    expect(call.body.status).toBe('UNAVAILABLE');
    expect((await http.get(`/api/life/phone?characterId=${A.cid}`).set(auth(A.token)).expect(200)).body.features.voice).toBe(false);
    // térkép, álláshirdetés, piactér, céges és hatósági app működik
    for (const app2 of ['map', 'jobs', 'market', 'business', 'gov']) await http.get(`/api/life/phone/apps/${app2}?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    const e112 = await http.post('/api/life/phone/112').set(auth(A.token)).send({ characterId: A.cid, service: 'EMS', description: 'Rosszul lett valaki a Váci utcán', x: 100, y: 100 }).expect(200);
    expect(e112.body.publicId).toBeTruthy();
  });
  it('telefon tulajdonjoga: átadás után az új birtokos használja, az előző nem; az előfizető letilthatja és megtartott számmal pótolhatja a SIM-et', async () => {
    const st = await http.get(`/api/life/phone?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    const number = st.body.phones[0].number;
    await http.post('/api/inventory/transfer').set(auth(A.token)).send({ characterId: A.cid, instanceId: st.body.phones[0].instanceId, quantity: 1, to: C.cid, idempotencyKey: key() }).expect(200);
    expect((await http.post('/api/life/phone/sms').set(auth(A.token)).send({ characterId: A.cid, to: ['NMS-000-0000'], body: 'x', clientId: `x-${randomUUID()}` }).expect(404)).body.code).toBe('NO_PHONE');
    const sc = await http.get(`/api/life/phone?characterId=${C.cid}`).set(auth(C.token)).expect(200);
    expect(sc.body.phones[0].number).toBe(number);
    await http.post('/api/life/phone/sim/block').set(auth(A.token)).send({ characterId: A.cid, number }).expect(200);
    expect((await http.post('/api/life/phone/sms').set(auth(C.token)).send({ characterId: C.cid, to: ['NMS-000-0000'], body: 'x', clientId: `x-${randomUUID()}` }).expect(409)).body.code).toBe('NO_SERVICE');
    await http.post('/api/life/phone/sim/block').set(auth(C.token)).send({ characterId: C.cid, number }).expect(404); // nem az ő előfizetése
    const rep = await http.post('/api/life/phone/sim/replace').set(auth(A.token)).send({ characterId: A.cid, number, idempotencyKey: key() }).expect(200);
    expect(rep.body.number).toBe(number);
    await buy(A, 'NEMESIS_N1_PRO', 1).expect(200);
    const sa = await http.get(`/api/life/phone?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    await http.post('/api/life/phone/sim/insert').set(auth(A.token)).send({ characterId: A.cid, phoneId: sa.body.phones[0].id, simInstanceId: rep.body.simInstanceId }).expect(200);
    await http.post('/api/life/phone/sms').set(auth(A.token)).send({ characterId: A.cid, to: [(await http.get(`/api/life/phone?characterId=${B.cid}`).set(auth(B.token))).body.phones[0].number], body: 'Új SIM, régi szám', clientId: `x-${randomUUID()}` }).expect(200);
  });
});

describe('Jogosulatlan interakció és modulok', () => {
  it('jogosulatlan / hiányos interakció elutasítva; kikapcsolt modul interakciói elérhetetlenek; a fizikai ellenőrzés soha nem „igazolt”', async () => {
    expect((await ix(C, 'NEM_LETEZIK')).status).toBe(404);
    expect((await ix(C, 'TELEFON_TOLTES', {})).body.code).toBe('MISSING_ITEM');
    expect((await ix(MED, 'ALVAS', { propertyId: (await pg.query(`SELECT public_id FROM properties WHERE owner_character_id=$1`, [A.uuid])).rows[0].public_id })).body.code).toBe('NO_PROPERTY_ACCESS');
    expect((await ix(C, 'JARMU_HASZNALAT', { plate: 'NINCS-123' })).body.code).toBe('VEHICLE_NOT_FOUND');
    expect((await http.post('/api/owner/life/modules/life.vitals/status').set(auth(owner.token)).send({ status: 'DISABLED', reason: 'teszt kikapcsolás' }).expect(409)).body.code).toBe('HAS_DEPENDENTS');
    await http.post('/api/owner/life/modules/life.phone/status').set(auth(owner.token)).send({ status: 'DISABLED', reason: 'teszt kikapcsolás' }).expect(200);
    expect((await ix(B, 'TELEFON_TOLTES', {})).body.code).toBe('MODULE_DISABLED');
    await http.post('/api/owner/life/modules/life.phone/status').set(auth(owner.token)).send({ status: 'ACTIVE', reason: 'teszt visszakapcsolás' }).expect(200);
    expect((await http.post('/api/owner/life/modules/game.crime/status').set(auth(owner.token)).send({ status: 'ACTIVE', reason: 'próba' }).expect(409)).body.code).toBe('NOT_IMPLEMENTED');
    await http.post('/api/owner/life/modules/life.phone/status').set(auth(A.token)).send({ status: 'DISABLED', reason: 'játékos próbálkozás' }).expect(403);
    expect((await pg.query(`SELECT count(*)::int n FROM interaction_runs WHERE physical_verified`)).rows[0].n).toBe(0);
  });
  it('SDK: verziótartomány, függőség, konfigurációs séma; a modul nem kap adatbázist / főkönyvet, csak kiegyensúlyozott műveletet; nem adhat ki nem engedélyezett tárgyat', async () => {
    const { satisfies, resolveOrder, validateConfig } = require('../src/life/sdk/sdk');
    expect(satisfies('6.0.0-dev', '^6.0.0-dev')).toBe(true); expect(satisfies('6.1.0', '^6.0.0')).toBe(true); expect(satisfies('7.0.0', '^6.0.0')).toBe(false); expect(satisfies('6.0.5', '~6.0.0')).toBe(true);
    const ro = resolveOrder([{ id: 'a', version: '1.0.0', dependencies: { b: '^1.0.0' } }, { id: 'b', version: '1.2.0', dependencies: { a: '^1.0.0' } }]);
    expect(ro.errors.join(' ')).toMatch(/Körkörös/);
    expect(() => validateConfig({ x: { type: 'int', label: 'X', min: 0, max: 5, default: 1 } }, { x: 9 })).toThrow();
    const { ModuleRegistry } = require('../src/life/sdk/registry.service');
    const reg = app.get(ModuleRegistry);
    await expect(reg.loadOne({ manifest: { id: 'test.bad', name: 'Rossz', version: '1.0.0', dependencies: { 'life.vitals': '^7.0.0' } }, register() {} })).rejects.toThrow();
    let ctx: any;
    await reg.loadOne({ manifest: { id: 'test.fee', name: 'Teszt díjmodul', version: '1.0.0', dependencies: { 'core.sdk': '^6.0.0-dev', 'life.vitals': '^6.0.0-dev' }, configSchema: { fee: { type: 'int', label: 'Díj', min: 0, max: 100000, default: 1500 } } },
      allowedItems: ['ALMA'], register(c: any) { ctx = c; } });
    expect(ctx.db).toBeUndefined(); expect(ctx.ledger).toBeUndefined(); expect(Object.isFrozen(ctx)).toBe(true);
    expect(ctx.config('fee')).toBe(1500);
    const c1 = await ctx.economy.charge(C.uuid, BigInt(ctx.config('fee')), 'Szolgáltatási díj', 'charge-0001');
    const c2 = await ctx.economy.charge(C.uuid, 1500n, 'Szolgáltatási díj', 'charge-0001');
    expect(c2.entryId).toBe(c1.entryId);
    const je = (await pg.query(`SELECT reason, metadata FROM journal_entries WHERE id=$1`, [c1.entryId])).rows[0];
    expect(je.reason).toMatch(/^\[test\.fee\]/);
    await ctx.inventory.give(C.uuid, 'ALMA', 1, 'give-alma-1');
    await expect(ctx.inventory.give(C.uuid, 'NEMESIS_N1_PRO', 1, 'give-phone-1')).rejects.toThrow(/nem adhat ki/);
    await expect(ctx.vitals.apply(C.uuid, { health: -500 }, 'dmg-1')).rejects.toThrow();
    await http.post('/api/owner/life/modules/test.fee/config').set(auth(owner.token)).send({ config: { fee: 999999 }, reason: 'túl nagy' }).expect(400);
    await http.post('/api/owner/life/modules/test.fee/config').set(auth(owner.token)).send({ config: { fee: 2000 }, reason: 'díjemelés' }).expect(200);
    expect(ctx.config('fee')).toBe(2000);
    const v = await http.get('/api/admin/economy/verify').set(auth(owner.token)).expect(200);
    expect(JSON.stringify(v.body)).not.toMatch(/"ok":false|"valid":false/);
  });
});

describe('Magyarosítási eszközkatalógus és tulajdonosi szabályozás', () => {
  it('nincs kitalált modellazonosító: igazolt forrás nélkül eredeti hivatkozás és „integrálva” állapot nem menthető; minden módosítás indokolt és naplózott', async () => {
    const l = await http.get('/api/owner/life/assets').set(auth(owner.token)).expect(200);
    expect(l.body.items.length).toBeGreaterThanOrEqual(25); expect(l.body.items.every((i: any) => i.originalRef === null)).toBe(true);
    expect((await http.post('/api/owner/life/assets').set(auth(owner.token)).send({ category: 'RENDORAUTO', nameHu: 'Teszt rendőrautó', originalRef: 'police5', reason: 'teszt' }).expect(400)).body.code).toBe('UNVERIFIED_REFERENCE');
    const c = await http.post('/api/owner/life/assets').set(auth(owner.token)).send({ category: 'TAXI', nameHu: 'Budai taxi (teszt)', reason: 'új elem' }).expect(200);
    expect((await http.patch(`/api/owner/life/assets/${c.body.id}`).set(auth(owner.token)).send({ integrationStatus: 'INTEGRALVA', reason: 'próba' }).expect(400)).body.code).toBe('CONSTRAINT');
    await http.patch(`/api/owner/life/assets/${c.body.id}`).set(auth(owner.token)).send({ devStatus: 'TERVEZETT', reason: 'tervezés indul' }).expect(200);
    expect((await http.get(`/api/owner/life/assets/${c.body.id}/history`).set(auth(owner.token)).expect(200)).body.items).toHaveLength(2);
    await http.get('/api/owner/life/assets').set(auth(A.token)).expect(403);
    await http.patch('/api/owner/life/catalogs/consumables/KENYER').set(auth(owner.token)).send({ values: { hunger: 20 }, reason: 'kiegyensúlyozás' }).expect(200);
    await http.patch('/api/owner/life/catalogs/consumables/KENYER').set(auth(owner.token)).send({ values: { hunger: 500 }, reason: 'hibás' }).expect(400);
    await http.patch('/api/owner/life/catalogs/consumables/KENYER').set(auth(owner.token)).send({ values: { hunger: 20 } }).expect(400);
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='life.catalog.update'`)).rows[0].n).toBe(1);
  });
  it('végleges karakterhalál: négy szem elve, a vagyon nem törlődik – a hagyaték az örökösökhöz kerül', async () => {
    const D = await makePlayer(true);
    await http.post('/api/life/relationships/will').set(auth(D.token)).send({ characterId: D.cid, heirs: [{ character: B.cid, sharePct: 100 }] }).expect(200);
    const bal = async (p: P) => BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts WHERE owner_id=$1`, [p.uuid])).rows[0].s);
    const dB = await bal(D), bB = await bal(B);
    await http.post('/api/owner/life/permadeath').set(auth(A.token)).send({ character: D.cid, reason: 'x'.repeat(30), playerConsent: true }).expect(403);
    const r = await http.post('/api/owner/life/permadeath').set(auth(admin.token)).send({ character: D.cid, reason: 'A játékos kérésére, a történetszál lezárásaként (CK).', playerConsent: true }).expect(200);
    expect((await http.post(`/api/owner/life/permadeath/${r.body.id}/decide`).set(auth(admin.token)).send({ approve: true, note: 'saját' }).expect(403)).body.code).toBe('FOUR_EYES');
    await http.post(`/api/owner/life/permadeath/${r.body.id}/execute`).set(auth(owner.token)).send({}).expect(409);
    await http.post(`/api/owner/life/permadeath/${r.body.id}/decide`).set(auth(owner.token)).send({ approve: true, note: 'Jóváhagyva, hozzájárulás rögzítve' }).expect(200);
    const ex = ok(await http.post(`/api/owner/life/permadeath/${r.body.id}/execute`).set(auth(owner.token)).send({}));
    expect(ex.body.estate.heirs[0].id).toBe(B.cid);
    expect(await bal(D)).toBe(0n); expect(await bal(B)).toBe(bB + dB);
    expect((await pg.query(`SELECT status FROM characters WHERE id=$1`, [D.uuid])).rows[0].status).toBe('DECEASED');
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action LIKE 'life.permadeath.%'`)).rows[0].n).toBe(3);
  });
});

describe('Újraindítás utáni adatmegmaradás', () => {
  it('új alkalmazáspéldány után minden LIFE-adat változatlan (állapot, képesség, telefon, SMS, kapcsolat, bútor, bizonyítvány)', async () => {
    const snap = async () => ({ v: (await vit(A)).vitals, sk: (await http.get(`/api/life/skills?characterId=${C.cid}`).set(auth(C.token))).body.skills.map((s: any) => [s.code, s.xp]),
      ph: (await http.get(`/api/life/phone/threads?characterId=${B.cid}`).set(auth(B.token))).body.items.length, rel: (await http.get(`/api/life/relationships?characterId=${A.cid}`).set(auth(A.token))).body.items.length,
      home: (await http.get(`/api/life/housing?characterId=${A.cid}`).set(auth(A.token))).body.homes[0].furniture.length, ed: (await http.get(`/api/life/education?characterId=${B.cid}`).set(auth(B.token))).body.certificates.length });
    await setVit(A, `last_calc_at = now()`);
    const before = await snap();
    await app.close();
    app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); port = app.getHttpServer().address().port; http = request(app.getHttpServer());
    await setVit(A, `last_calc_at = now()`);
    const after = await snap();
    expect(after.sk).toEqual(before.sk); expect(after.ph).toBe(before.ph); expect(after.rel).toBe(before.rel); expect(after.home).toBe(before.home); expect(after.ed).toBe(before.ed);
    for (const k of ['health', 'hunger', 'thirst', 'fatigue']) expect(Math.abs(after.v[k] - before.v[k])).toBeLessThan(0.5);
    expect(before.home).toBeGreaterThan(0); expect(before.ed).toBeGreaterThan(0);
  });
});
