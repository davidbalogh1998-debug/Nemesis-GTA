/**
 * CORE 7.2 – a 7.1 nyitott pontjai: valódi PostgreSQL + Redis + HTTP ellen.
 * Lefedi: Prison Life (15.), gazdasági és RP-egyensúly (16.), Owner Control Center (17.), modularchitektúra és modulkikapcsolás (18.),
 * a 19. pont ellenőrzési listáját (megszakadt tranzakció, szerverújraindítás, Mock-adapter, fogvatartási idő manipulációja …)
 * és a 20. pont teljes RP-folyamatát egyetlen automatikus tesztben.
 */
import request from 'supertest';
import { Client } from 'pg';
import { existsSync } from 'fs';
import { join } from 'path';
import { randomUUID, createHash, createHmac } from 'crypto';
import { freshDb, env, newUser, TEST_DB } from './helpers';

env();
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { UwCore } = require('../src/underworld/uw.core');

let app: any; let http: any; let pg: Client; let owner: { token: string; id: string }; let core: any;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `k-${randomUUID()}`;
type P = { token: string; userId: string; cid: string; uuid: string; name: string; password: string };
const NAMES = ['Ábel', 'Borbála', 'Cecil', 'Dalma', 'Elek', 'Fanni', 'Géza', 'Hajnal', 'Iván', 'Jolán', 'Kornél', 'Lenke', 'Márk', 'Nóra', 'Olivér', 'Panna'];
let ni = 0;
async function makePlayer(test = true, existing?: P): Promise<P> {
  let u: any, userId: string;
  if (existing) { u = { token: existing.token, name: existing.name, password: existing.password }; userId = existing.userId; }
  else {
    u = await newUser(app); const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200); userId = me.body.id;
    await http.post(`/api/admin/users/${userId}/role`).set(auth(owner.token)).send({ role: 'PLAYER', reason: 'teszt' }).expect(200);
    if (test) await pg.query('UPDATE users SET is_test=true WHERE id=$1', [userId]);
    u.token = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: u.name, password: u.password }).expect(200)).body.accessToken;
  }
  const c = await http.post('/api/characters').set(auth(u.token)).send({ lastName: 'Hétegy', firstName: NAMES[ni++ % NAMES.length], birthDate: '1989-03-03', gender: ni % 2 ? 'NO' : 'FERFI', address: 'X. kerület, Próba utca 9.' });
  if (c.status !== 201) throw new Error(JSON.stringify(c.body));
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  await http.post('/api/admin/economy/grant').set(auth(owner.token)).send({ characterId: c.body.id, amount: '5000000', reason: 'Teszt tőke', idempotencyKey: key() }).expect(200);
  return { token: u.token, userId, cid: c.body.id, uuid, name: u.name, password: u.password };
}
const ok = (r: any) => { if (r.status !== 200 && r.status !== 201) throw new Error(`${r.status} ${JSON.stringify(r.body)}`); return r; };
const uw = (p: P, url: string, body: any = {}) => http.post(`/api/uw/${url}`).set(auth(p.token)).send({ characterId: p.cid, ...body });
const uwg = (p: P, url: string, q = '') => http.get(`/api/uw/${url}?characterId=${p.cid}${q}`).set(auth(p.token));
const pl = (p: P, url: string, body: any = {}) => http.post(`/api/prison-life/${url}`).set(auth(p.token)).send({ characterId: p.cid, ...body });
const me = async (p: P) => ok(await http.get(`/api/prison-life/me?characterId=${p.cid}`).set(auth(p.token))).body;
const setS = (k: string, value: number) => http.patch(`/api/admin/settings/${k}`).set(auth(owner.token)).send({ value, reason: 'CORE 7.1 teszt' }).expect(200);
const bal = async (ownerId: string, kind: string, ownerType = 'CHARACTER') => BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text b FROM ledger_accounts WHERE owner_type=$1 AND owner_id=$2 AND kind=$3`, [ownerType, ownerId, kind])).rows[0].b);
const give = (p: P, code: string, qty = 1) => core.tx((t: any) => core.k.give(t, p.uuid, code, qty));
const items = async (p: P) => (await pg.query(`SELECT i.item_code, sum(i.quantity)::int q FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.kind='CHARACTER' AND c.ref_id=$1 GROUP BY 1 ORDER BY 1`, [p.uuid])).rows;
const rank = async (inst: string, code: string) => String((await pg.query(`SELECT r.id FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code=$1 AND r.code=$2`, [inst, code])).rows[0].id);
const hire = async (p: P, inst: string, r: string) => http.post(`/api/owner/state/institutions/${inst}/members`).set(auth(owner.token)).send({ target: p.cid, rankId: await rank(inst, r), reason: 'teszt kinevezés' }).expect(200);
const duty = (p: P, inst: string) => http.post('/api/gov/institutions/duty/start').set(auth(p.token)).send({ characterId: p.cid, institutionId: inst }).expect(200);
async function location(type: string, name: string, x: number, y: number, extra: any = {}) {
  const r = await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type, name, address: `${name} 3.`, district: 'VIII.', x, y, reason: 'CORE 7.1 teszt helyszín', ...extra });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body)); return r.body.publicId || r.body.id;
}
let bridgeKey = '', bridgeSecret = '';
async function bridge(type: string, payload: any, eventId = `ev-${randomUUID()}`) {
  const raw = JSON.stringify({ eventId, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(bridgeSecret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
  return (await http.post('/api/bridge/v1/events').set('Content-Type', 'application/json').set('X-Bridge-Key', bridgeKey).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw)).body;
}
const run = async (id: string) => (await pg.query('SELECT * FROM crime_runs WHERE public_id=$1', [id])).rows[0];
async function solve(p: P, runId: string) {
  const s = ok(await uw(p, 'runs/stage', { run: runId, idempotencyKey: key() })).body;
  const r = await run(runId); const def = (await pg.query('SELECT stages FROM crime_defs WHERE code=$1', [r.def_code])).rows[0]; const st = def.stages[r.stage_index];
  const sol = core.puzzle(r.seed, `stage${r.stage_index}`, st.minigame.type, st.minigame.difficulty).solution;
  if (st.minigame.type === 'IDOZITES') { await pg.query(`UPDATE interaction_runs SET started_at = now() - ($2 || ' milliseconds')::interval, completes_at = now() - interval '1 second' WHERE public_id=$1`, [s.interaction.id, String(sol.targetMs)]); return uw(p, 'runs/submit', { run: runId, interactionId: s.interaction.id, answer: null }); }
  await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [s.interaction.id]);
  return uw(p, 'runs/submit', { run: runId, interactionId: s.interaction.id, answer: sol });
}
async function complete(runId: string, dflt: P) {
  for (let g = 0; g < 10; g++) {
    const r = await run(runId); if (r.state !== 'ACTIVE') return r;
    const st = (await pg.query('SELECT stages FROM crime_defs WHERE code=$1', [r.def_code])).rows[0].stages[r.stage_index];
    if (st.physical) { const b = await bridge('CRIME_STEP', { characterId: dflt.cid, runId, stage: st.code }); if (b.status !== 'ACCEPTED') throw new Error(JSON.stringify(b)); }
    else ok(await solve(dflt, runId));
  }
  return run(runId);
}
/** börtön-interakció: indítás, a szerveroldali időtartam „letelte” (a teszt a befejezési időt állítja múltba), lezárás */
async function act(p: P, code: string, target: any = {}) {
  const s = await http.post('/api/life/interactions/start').set(auth(p.token)).send({ characterId: p.cid, code, target, idempotencyKey: key() });
  if (s.status !== 200) return s;
  await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [s.body.id]);
  return http.post(`/api/life/interactions/${s.body.id}/complete`).set(auth(p.token)).send({ characterId: p.cid });
}
/** bírósági úton (vádemelés → bíró kijelölése → jogerős ítélet) befogadás */
async function convict(x: P, jail: number, o: { fine?: string; parole?: number; policeCase?: string; evidence?: string; defense?: string } = {}) {
  const f = ok(await http.post('/api/gov/justice/cases').set(auth(PROS.token)).send({ characterId: PROS.cid, kind: 'CRIMINAL', title: 'Lopás (fiktív)', defendant: x.cid, charges: ['NBTK-1'], ...(o.policeCase ? { policeCaseId: o.policeCase } : {}) })).body;
  ok(await http.post(`/api/gov/justice/cases/${f.publicId}/manage`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, judge: JUDGE.cid, ...(o.evidence ? { evidenceId: o.evidence } : {}), ...(o.defense ? { defense: o.defense } : {}) }));
  const v = ok(await http.post(`/api/gov/justice/cases/${f.publicId}/verdict`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, outcome: 'GUILTY', fineAmount: o.fine || '50000', jailMinutes: jail,
    ...(o.parole != null ? { paroleAfterMinutes: o.parole } : {}), reasoning: 'A bizonyítékok alapján bűnös (fiktív eljárás).', waiveAppeal: true })).body;
  return { case: f.publicId, verdict: v.publicId, inmate: (await pg.query(`SELECT public_id FROM inmates WHERE character_id=$1 AND status='IN_CUSTODY'`, [x.uuid])).rows[0]?.public_id };
}

// ---- CORE 7.2 ----
/** fiktív pénzügyi minijáték megoldása (a teszt csak a nyilvános feladványból dolgozik – mint egy játékos) */
function solveFinance(pz: any): any {
  if (pz.type === 'ARFOLYAM') { const v = pz.values; const d1 = v[1] - v[0], q = (v[2] - v[1]) - d1; return v[4] + (v[4] - v[3]) + q; }
  const items = pz.items; const n = items.length;
  for (let mask = 1; mask < 1 << n; mask++) { let s = 0; const pick: string[] = []; for (let i = 0; i < n; i++) if (mask & (1 << i)) { s += items[i].value; pick.push(items[i].id); } if (s === pz.target) return pick; }
  throw new Error('nincs megoldás');
}
const wrongFinance = (pz: any) => (pz.type === 'ARFOLYAM' ? -1 : [pz.items[0].id]);
async function dirtyGrant(p: P, amount: bigint) {
  // tisztázatlan pénz a teszthez: rendszerszámláról, a főkönyvön (kiegyensúlyozott tétel)
  await core.tx(async (t: any) => { const d = await core.dirtyAccount(t, p.uuid); await core.post(t, { idempotencyKey: `t72-dirty:${randomUUID()}`, type: 'CRIME_PAYOUT', reason: 'Teszt: tisztázatlan pénz', actorUserId: null, actorCharacterId: p.uuid, metadata: {},
    lines: [{ accountId: (await core.treasury(t)).id, amount: -amount }, { accountId: d.id, amount }] }); });
}
async function launder(p: P, amount = '100000') { return ok(await uw(p, 'launder', { amount, idempotencyKey: key() })).body; }
async function mgStart(p: P, job: string) {
  const r = await uw(p, 'launder/minigame/start', { job, idempotencyKey: key() }); if (r.status !== 200) return r;
  await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [r.body.interaction.id]); return r;
}

let A: P, B: P, C: P, COP: P, PROS: P, JUDGE: P, GUARD: P, WARDEN: P, LAWYER: P, I1: P, LIVE: P;
let SHOP = '';
beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer());
  core = app.get(UwCore);
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner72' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner72'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner72', password: o.password }).expect(200);
  owner = { token: l.body.accessToken, id: (await http.get('/api/auth/me').set(auth(l.body.accessToken))).body.id };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '100000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-072' }).expect(200);
  for (const [k, v] of [['crime_newbie_min_age_h', 0], ['crime_victim_protect_h', 0], ['prison_routine_enforced', 0], ['crime_police_base_pct', 100], ['crime_repeat_decay_pct', 0], ['crime_repeat_cooldown_pct', 0]] as [string, number][]) await setS(k, v);
  // CORE 8.1: a platform alapértéke 80% lett (gazdasági szimuláció alapján); ez a csomag a CORE 7.2-es 1,5×-es keret mechanizmusát ellenőrzi → kifejezetten beállítva
  await setS('crime_char_cap_factor_pct', 150);
  [A, B, C, COP, PROS, JUDGE, GUARD, WARDEN, LAWYER, I1] = await Promise.all([...Array(10)].map(() => makePlayer()));
  LIVE = await makePlayer(false);
  await hire(COP, 'RENDORSEG', 'JARORI'); await hire(PROS, 'UGYESZSEG', 'UGYESZ'); await hire(JUDGE, 'BIROSAG', 'BIRO'); await hire(GUARD, 'BV', 'OR'); await hire(WARDEN, 'BV', 'PARANCSNOK');
  for (const [p, i] of [[COP, 'RENDORSEG'], [GUARD, 'BV'], [WARDEN, 'BV']] as [P, string][]) await duty(p, i);
  const c = await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'CORE 7.2 mock', mode: 'MOCK', reason: 'CORE 7.2 teszt' }).expect(200);
  bridgeKey = c.body.keyId; bridgeSecret = c.body.secret;
  SHOP = await location('SHOP', 'Hétkettő kisbolt', 300, 300);
}, 300000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('Pénzügyi minijátékok (absztrakt, fiktív) – Interaction Engine', () => {
  it('a feladvány megoldás nélkül jár; rossz válasz → késleltetés; egy tisztázáshoz egy játék; helyes válasz → díjcsökkentés, a lezárás a csökkentett díjjal könyvel', async () => {
    await dirtyGrant(A, 400000n);
    const j1 = await launder(A);
    const s1 = ok(await mgStart(A, j1.id)).body;
    expect(['EGYEZTETES', 'ARFOLYAM']).toContain(s1.puzzle.type);
    expect(JSON.stringify(s1)).not.toMatch(/solution|"next"|"pick"/);
    const ready0 = new Date((await pg.query(`SELECT ready_at FROM laundering_jobs WHERE public_id=$1`, [j1.id])).rows[0].ready_at).getTime();
    const r1 = ok(await uw(A, 'launder/minigame/submit', { interactionId: s1.interaction.id, answer: wrongFinance(s1.puzzle) })).body;
    expect(r1.result.success).toBe(false);
    const ready1 = new Date((await pg.query(`SELECT ready_at FROM laundering_jobs WHERE public_id=$1`, [j1.id])).rows[0].ready_at).getTime();
    expect(ready1 - ready0).toBe(30 * 60000);
    expect((await uw(A, 'launder/minigame/start', { job: j1.id, idempotencyKey: key() })).body.code).toBe('ALREADY_PLAYED');
    // helyes megoldás egy új tisztázásnál
    const j2 = await launder(A); const fee0 = BigInt(j2.fee);
    const s2 = ok(await mgStart(A, j2.id)).body;
    const r2 = ok(await uw(A, 'launder/minigame/submit', { interactionId: s2.interaction.id, answer: solveFinance(s2.puzzle) })).body;
    expect(r2.result.success).toBe(true); expect(BigInt(r2.result.fee)).toBe(fee0 - fee0 * 20n / 100n);
    // lezárás: a folyószámlára a tétel összege mínusz a CSÖKKENTETT díj kerül
    await pg.query(`UPDATE laundering_jobs SET ready_at = now() - interval '1 second' WHERE public_id=$1`, [j2.id]);
    const chk0 = await bal(A.uuid, 'CHECKING'); ok(await http.post('/api/uw/owner/tick').set(auth(owner.token)));
    expect((await bal(A.uuid, 'CHECKING')) - chk0).toBe(100000n - BigInt(r2.result.fee));
    expect((await pg.query(`SELECT count(*)::int n FROM interaction_runs WHERE def_code='PENZUGYI_MINIJATEK' AND character_id=$1 AND status='COMPLETED'`, [A.uuid])).rows[0].n).toBe(2);
  });
  it('más karakter nem játszhat a tisztázásommal; 5 párhuzamos beküldés egyszer csökkent; kikapcsolt modulnál nem indítható', async () => {
    await dirtyGrant(B, 200000n); const j = await launder(B);
    expect((await uw(C, 'launder/minigame/start', { job: j.id, idempotencyKey: key() })).body.code).toBe('NOT_OWNER');
    const s = ok(await mgStart(B, j.id)).body; const ans = solveFinance(s.puzzle);
    const rs = await Promise.all([...Array(5)].map(() => uw(B, 'launder/minigame/submit', { interactionId: s.interaction.id, answer: ans })));
    expect(rs.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
    const fee = BigInt((await pg.query(`SELECT fee FROM laundering_jobs WHERE public_id=$1`, [j.id])).rows[0].fee);
    expect(fee).toBe(BigInt(j.fee) - BigInt(j.fee) * 20n / 100n); // pontosan egyszer
    ok(await http.post('/api/owner/life/modules/crime.economy/status').set(auth(owner.token)).send({ status: 'DISABLED', reason: 'Kikapcsolási próba (7.2)' }));
    const j2 = (await pg.query(`SELECT public_id FROM laundering_jobs WHERE character_id=$1 AND status='PENDING' LIMIT 1`, [A.uuid])).rows[0];
    expect((await uw(B, 'launder/minigame/start', { job: j2?.public_id || j.id, idempotencyKey: key() })).body.code).toBe('MODULE_DISABLED');
    ok(await http.post('/api/owner/life/modules/crime.economy/status').set(auth(owner.token)).send({ status: 'ACTIVE', reason: 'Visszakapcsolás (7.2)' }));
  });
});

describe('Bűnözési akciók az Interaction Engine-ben', () => {
  it('a fizikai lépés is interakciós futás (Game Bridge forrással, a lépéshez kötve); webről nem indítható; visszajátszás nem hoz létre újat; minden lépés IE-futás', async () => {
    await give(A, 'MASZK');
    const R = ok(await uw(A, 'runs', { def: 'BOLTRABLAS', location: SHOP, idempotencyKey: key() })).body.id; ok(await uw(A, 'runs/start', { run: R }));
    const web = await http.post('/api/life/interactions/start').set(auth(A.token)).send({ characterId: A.cid, code: 'BUNOZES_FIZIKAI', target: { run: R }, idempotencyKey: key() });
    expect(web.body.code).toBe('ADAPTER_REQUIRED');
    const done = await complete(R, A); expect(done.state).toBe('SUCCEEDED');
    const stages = (await pg.query(`SELECT s.stage_code, s.status, r.def_code, r.source, r.status AS ixs FROM crime_run_stages s JOIN crime_runs cr ON cr.id=s.run_id LEFT JOIN interaction_runs r ON r.id=s.interaction_run_id WHERE cr.public_id=$1 ORDER BY s.stage_index`, [R])).rows;
    expect(stages.length).toBeGreaterThanOrEqual(3);
    expect(stages.every((s: any) => s.def_code === 'BUNOZES_FIZIKAI' || s.def_code === 'BUNOZES_LEPES')).toBe(true);
    expect(stages.filter((s: any) => s.def_code === 'BUNOZES_FIZIKAI').every((s: any) => s.source === 'MOCK_ADAPTER' && s.ixs === 'COMPLETED')).toBe(true);
    const n0 = (await pg.query(`SELECT count(*)::int n FROM interaction_runs WHERE def_code='BUNOZES_FIZIKAI'`)).rows[0].n;
    expect((await bridge('CRIME_STEP', { characterId: A.cid, runId: R, stage: 'MENEKULES' })).status).toBe('REJECTED');
    expect((await pg.query(`SELECT count(*)::int n FROM interaction_runs WHERE def_code='BUNOZES_FIZIKAI'`)).rows[0].n).toBe(n0);
    await pg.query(`DELETE FROM crime_cooldowns`);
  });
});

describe('Börtönlátogatás (célzott teszt)', () => {
  let VIS: P;
  it('kérelem → őri jóváhagyás → megtartás az időpont ±60 percében (stressz csökken); kívülálló, jóváhagyatlan, idő előtti, kétszeres megtartás tiltott; elmaradt → MISSED', async () => {
    VIS = await makePlayer();
    const v = await convict(I1, 240);
    const at = new Date(Date.now() + 30 * 60000).toISOString();
    const r = ok(await http.post('/api/gov/prison/visits').set(auth(VIS.token)).send({ characterId: VIS.cid, inmate: I1.cid, kind: 'FAMILY', scheduledAt: at })).body;
    const vid = r.publicId || r.id || (await pg.query(`SELECT public_id FROM prison_visits ORDER BY created_at DESC LIMIT 1`)).rows[0].public_id;
    expect((await pl(VIS, `visits/${vid}/conduct`)).body.code).toBe('NOT_APPROVED');
    await http.post(`/api/gov/prison/visits/${vid}/decide`).set(auth(VIS.token)).send({ characterId: VIS.cid, approve: true }).expect(403);
    ok(await http.post(`/api/gov/prison/visits/${vid}/decide`).set(auth(GUARD.token)).send({ characterId: GUARD.cid, approve: true }));
    expect((await pl(C, `visits/${vid}/conduct`)).status).toBe(404);
    await pg.query(`UPDATE prison_visits SET scheduled_at = now() + interval '3 hours' WHERE public_id=$1`, [vid]);
    expect((await pl(VIS, `visits/${vid}/conduct`)).body.code).toBe('NOT_NOW');
    await pg.query(`UPDATE prison_visits SET scheduled_at = now() + interval '20 minutes' WHERE public_id=$1`, [vid]);
    ok(await http.get(`/api/life/vitals?characterId=${I1.cid}`).set(auth(I1.token))); // az életállapot-sor létrehozása (lustán jön létre)
    await pg.query(`UPDATE character_vitals SET stress = 60 WHERE character_id=$1`, [I1.uuid]);
    const s0 = Number((await pg.query(`SELECT stress FROM character_vitals WHERE character_id=$1`, [I1.uuid])).rows[0].stress);
    const rs = await Promise.all([...Array(3)].map(() => pl(VIS, `visits/${vid}/conduct`)));
    expect(rs.filter((x) => x.status === 200)).toHaveLength(1);
    expect(Number((await pg.query(`SELECT stress FROM character_vitals WHERE character_id=$1`, [I1.uuid])).rows[0].stress)).toBe(s0 - 15);
    expect((await pg.query(`SELECT status, conducted_at FROM prison_visits WHERE public_id=$1`, [vid])).rows[0].status).toBe('DONE');
    // elmaradt látogatás
    const r2 = ok(await http.post('/api/gov/prison/visits').set(auth(VIS.token)).send({ characterId: VIS.cid, inmate: I1.cid, kind: 'FAMILY', scheduledAt: new Date(Date.now() + 10 * 60000).toISOString() })).body;
    const vid2 = r2.publicId || r2.id || (await pg.query(`SELECT public_id FROM prison_visits ORDER BY created_at DESC LIMIT 1`)).rows[0].public_id;
    ok(await http.post(`/api/gov/prison/visits/${vid2}/decide`).set(auth(GUARD.token)).send({ characterId: GUARD.cid, approve: true }));
    await pg.query(`UPDATE prison_visits SET scheduled_at = now() - interval '2 hours' WHERE public_id=$1`, [vid2]);
    ok(await http.post('/api/prison-life/owner/tick').set(auth(owner.token)));
    expect((await pg.query(`SELECT status FROM prison_visits WHERE public_id=$1`, [vid2])).rows[0].status).toBe('MISSED');
    expect((await pl(VIS, `visits/${vid2}/conduct`)).body.code).toBe('NOT_APPROVED');
    // fegyelmi kiváltság-felfüggesztés alatt családi látogatás nem tartható meg
    const r3 = ok(await http.post('/api/gov/prison/visits').set(auth(VIS.token)).send({ characterId: VIS.cid, inmate: I1.cid, kind: 'FAMILY', scheduledAt: new Date(Date.now() + 10 * 60000).toISOString() })).body;
    const vid3 = r3.publicId || r3.id || (await pg.query(`SELECT public_id FROM prison_visits ORDER BY created_at DESC LIMIT 1`)).rows[0].public_id;
    ok(await http.post(`/api/gov/prison/visits/${vid3}/decide`).set(auth(GUARD.token)).send({ characterId: GUARD.cid, approve: true }));
    ok(await http.post(`/api/prison-life/inmates/${v.inmate}/discipline`).set(auth(GUARD.token)).send({ characterId: GUARD.cid, kind: 'RENDBONTAS', severity: 1, description: 'Teszt: kiváltság-felfüggesztés.', addedMinutes: 0, privilegesDays: 1 }));
    expect((await pl(VIS, `visits/${vid3}/conduct`)).body.code).toBe('PRIVILEGES_SUSPENDED');
    // a fegyelmi megsemmisítése a kiváltság-felfüggesztést is feloldja (7.2 javítás) → a látogatás megtartható
    const dpid = (await pg.query(`SELECT d.public_id FROM prison_discipline d JOIN inmates i ON i.id=d.inmate_id WHERE i.public_id=$1 AND d.status='ACTIVE' ORDER BY d.created_at DESC LIMIT 1`, [v.inmate])).rows[0].public_id;
    ok(await http.post(`/api/prison-life/discipline/${dpid}/annul`).set(auth(WARDEN.token)).send({ characterId: WARDEN.cid, reason: 'Tévesen rögzített fegyelmi (teszt).' }));
    expect((await pg.query(`SELECT privileges_suspended_until FROM inmates WHERE public_id=$1`, [v.inmate])).rows[0].privileges_suspended_until).toBeNull();
    ok(await pl(VIS, `visits/${vid3}/conduct`));
  });
});

describe('Párhuzamos jutalmazási és duplikációs regresszió', () => {
  it('ugyanaz a börtönmunka-futás 5× párhuzamosan lezárva: egy beszámítás, egy bér', async () => {
    ok(await http.post('/api/owner/state/institutions/BV/budget').set(auth(owner.token)).send({ amount: '1000000', idempotencyKey: key(), reason: 'BV költségvetés (7.2 teszt)' }));
    ok(await pl(I1, 'job', { job: 'KONYHA' }));
    const w0 = (await me(I1)).inmate.workCredit, c0 = await bal(I1.uuid, 'CHECKING');
    const s = ok(await http.post('/api/life/interactions/start').set(auth(I1.token)).send({ characterId: I1.cid, code: 'BORTON_MUNKA', target: {}, idempotencyKey: key() })).body;
    await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [s.id]);
    await Promise.all([...Array(5)].map(() => http.post(`/api/life/interactions/${s.id}/complete`).set(auth(I1.token)).send({ characterId: I1.cid })));
    expect((await me(I1)).inmate.workCredit - w0).toBe(15);
    expect((await bal(I1.uuid, 'CHECKING')) - c0).toBe(300n);
  });
  it('börtönbolt: azonos kulcs 5× párhuzamosan → egy terhelés; különböző kulcsok a napi kereten túl nem mennek', async () => {
    const c0 = await bal(I1.uuid, 'CHECKING'); const k = key();
    await Promise.all([...Array(5)].map(() => pl(I1, 'shop/buy', { item: 'VIZ', quantity: 1, idempotencyKey: k })));
    const price = BigInt((await pg.query(`SELECT price FROM prison_shop_items WHERE item_code='VIZ'`)).rows[0].price);
    expect(c0 - (await bal(I1.uuid, 'CHECKING'))).toBe(price);
    const lim = Number((await pg.query(`SELECT daily_limit FROM prison_shop_items WHERE item_code='VIZ'`)).rows[0].daily_limit);
    await Promise.all([...Array(lim + 4)].map(() => pl(I1, 'shop/buy', { item: 'VIZ', quantity: 1, idempotencyKey: key() })));
    expect(c0 - (await bal(I1.uuid, 'CHECKING'))).toBe(price * BigInt(lim));
  });
  it('feketepiaci felvásárlás: ugyanaz a tárgypéldány 5× párhuzamosan eladva → egy kifizetés, egy kibocsátási rekord', async () => {
    await give(B, 'LOPOTT_EKSZER', 1); await core.tx(async (t: any) => core.k.give(t, B.uuid, 'TITKOSITOTT_TELEFON', 1)).catch(() => null);
    const inst = (await pg.query(`SELECT i.id FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.ref_id=$1 AND i.item_code='LOPOTT_EKSZER' LIMIT 1`, [B.uuid])).rows[0].id;
    const d0 = await bal(B.uuid, 'DIRTY_CASH');
    const rs = await Promise.all([...Array(5)].map(() => uw(B, 'market/trade', { item: 'LOPOTT_EKSZER', quantity: 1, side: 'SELL', instanceId: inst, idempotencyKey: key() })));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    const paid = (await bal(B.uuid, 'DIRTY_CASH')) - d0;
    expect(paid).toBe(BigInt(rs.find((r) => r.status === 200)!.body.total));
    expect((await pg.query(`SELECT count(*)::int n FROM uw_emissions WHERE source='MARKET_BUYBACK' AND character_id=$1`, [B.uuid])).rows[0].n).toBe(1);
  });
  it('tisztázás lezárása 5× párhuzamosan → egyszeri jóváírás; akció utolsó lépése 5 párhuzamos bridge-eseménnyel → egy kifizetés', async () => {
    await dirtyGrant(C, 150000n); const j = await launder(C, '100000');
    await pg.query(`UPDATE laundering_jobs SET ready_at = now() - interval '1 second' WHERE public_id=$1`, [j.id]);
    const c0 = await bal(C.uuid, 'CHECKING');
    await Promise.all([...Array(5)].map(() => uwg(C, 'launder')));
    expect((await bal(C.uuid, 'CHECKING')) - c0).toBe(100000n - BigInt(j.fee));
    await give(C, 'MASZK'); const L = await location('SHOP', 'Párhuzamos bolt 72', 333, 333);
    const R = ok(await uw(C, 'runs', { def: 'BOLTRABLAS', location: L, idempotencyKey: key() })).body.id; ok(await uw(C, 'runs/start', { run: R }));
    await bridge('CRIME_STEP', { characterId: C.cid, runId: R, stage: 'ERKEZES' }); ok(await solve(C, R));
    await Promise.all([...Array(5)].map(() => bridge('CRIME_STEP', { characterId: C.cid, runId: R, stage: 'MENEKULES' })));
    expect((await run(R)).state).toBe('SUCCEEDED');
    expect((await pg.query(`SELECT count(*)::int n FROM journal_entries WHERE type='CRIME_PAYOUT' AND metadata->>'run'=$1`, [R])).rows[0].n).toBe(1);
    expect((await pg.query(`SELECT count(*)::int n FROM uw_emissions WHERE source='CRIME_PAYOUT' AND ref LIKE $1`, [`%${R}%`])).rows[0].n).toBeLessThanOrEqual(1);
    await pg.query(`DELETE FROM crime_cooldowns`);
  });
});

describe('Napi bűnözői keret = 1,5 × referencia legális napi nettó bér', () => {
  it('alapértelmezés: automatikus mód, referencia = órabéres munkakörök mediánja × 8 óra × (1 − SZJA − járulék); a keret a kifizetést ténylegesen korlátozza', async () => {
    const r = ok(await http.get('/api/uw/owner/economy/reference').set(auth(owner.token))).body;
    const med = (await pg.query(`SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY default_rate)::int m FROM job_types WHERE pay_type='HOURLY'`)).rows[0].m;
    const net = BigInt(med) * 8n * (10000n - 1500n - 1850n) / 10000n;
    expect(r.mode).toBe('AUTO'); expect(r.reference.hourly).toBe(String(med)); expect(r.reference.netDaily).toBe(net.toString());
    expect(r.daily).toBe((net * 150n / 100n).toString()); expect(r.weekly).toBe((net * 150n / 100n * 5n).toString());
    // a keret hatása: két boltrablás (15–45 ezer) után a napi összeg nem lépi túl a keretet
    const X = await makePlayer(); await give(X, 'MASZK'); let paid = 0n;
    for (let i = 0; i < 3; i++) {
      const L = await location('SHOP', `Keretpróba ${i}`, 400 + i, 400);
      const R = ok(await uw(X, 'runs', { def: 'BOLTRABLAS', location: L, idempotencyKey: key() })).body.id; ok(await uw(X, 'runs/start', { run: R }));
      const d = await complete(R, X); paid += BigInt(d.outcome?.cash || '0'); await pg.query(`DELETE FROM crime_cooldowns`);
    }
    expect(paid).toBeLessThanOrEqual(BigInt(r.daily));
    const emitted = BigInt((await pg.query(`SELECT COALESCE(sum(amount),0)::text s FROM uw_emissions WHERE character_id=$1 AND source='CRIME_PAYOUT'`, [X.uuid])).rows[0].s);
    expect(emitted).toBe(paid);
  });
  it('a tulajdonos módosíthatja (szorzó, kézi mód, referencia-órabér) – indoklással, előzménnyel; a játékos nem', async () => {
    await setS('crime_char_cap_factor_pct', 200);
    let r = ok(await http.get('/api/uw/owner/economy/reference').set(auth(owner.token))).body;
    expect(BigInt(r.daily)).toBe(BigInt(r.reference.netDaily) * 2n);
    await setS('economy_reference_hourly_wage', 3000);
    r = ok(await http.get('/api/uw/owner/economy/reference').set(auth(owner.token))).body; expect(r.reference.hourly).toBe('3000'); expect(r.reference.source).toBe('BEALLITAS');
    await setS('crime_char_cap_auto', 0); await setS('crime_char_daily_cap', 12345);
    r = ok(await http.get('/api/uw/owner/economy/reference').set(auth(owner.token))).body; expect(r.mode).toBe('KEZI'); expect(r.daily).toBe('12345');
    await http.patch('/api/admin/settings/crime_char_cap_factor_pct').set(auth(A.token)).send({ value: 999, reason: 'játékos próbálja' }).expect(403);
    await http.get('/api/uw/owner/economy/reference').set(auth(COP.token)).expect(403);
    expect((await pg.query(`SELECT count(*)::int n FROM economy_settings_history WHERE key IN ('crime_char_cap_factor_pct','crime_char_cap_auto','economy_reference_hourly_wage')`)).rows[0].n).toBeGreaterThanOrEqual(3);
    for (const [k, v] of [['crime_char_cap_auto', 1], ['crime_char_cap_factor_pct', 150], ['economy_reference_hourly_wage', 0]] as [string, number][]) await setS(k, v);
  });
  it('a főkönyv a 7.2-es műveletek után is ép', async () => {
    const v = ok(await http.get('/api/admin/economy/verify').set(auth(owner.token))).body; expect(v.ok).toBe(true);
    expect((await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s).toBe('0');
    expect(ok(await http.get('/api/uw/owner/economy/emissions?days=7').set(auth(owner.token))).body.unbackedMoneyEmissions).toBe(0);
  });
});
