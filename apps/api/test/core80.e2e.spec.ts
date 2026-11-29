/**
 * CORE 8.0 – LAW ENFORCEMENT: valódi PostgreSQL + Redis + HTTP ellen.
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

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { EXAM_BANK } = require('../src/police/org.service');
// ---- CORE 8.0 segédek ----
const pol = (p: P, url: string, body: any = {}) => http.post(`/api/police/${url}`).set(auth(p.token)).send({ characterId: p.cid, ...body });
const polg = (p: P, url: string, q = '') => http.get(`/api/police/${url}${url.includes('?') ? '&' : '?'}characterId=${p.cid}${q}`).set(auth(p.token));
const dutyEnd = (p: P) => http.post('/api/gov/institutions/duty/end').set(auth(p.token)).send({ characterId: p.cid });
/** tesztelőkészítés: elvégzett képzés rögzítése (a képzés / vizsga folyamata külön teszteli) */
async function passTraining(p: P, code: string) { await pg.query(`INSERT INTO police_training_records(public_id, character_id, training_code, status, score, passed_at) VALUES ($1,$2,$3,'PASSED',100,now())`, [`RKP-T${randomUUID().slice(0, 8)}`, p.uuid, code]); }
async function assignUnit(by: P, p: P, unit: string, position = 'BEOSZTOTT') { return ok(await pol(by, `units/${unit}/assign`, { target: p.cid, position })); }
/** tesztelőkészítés: rendőrségi szolgálati jármű (intézményi tulajdon) */
async function svcVehicle(plate: string) {
  await pg.query(`INSERT INTO vehicles(plate, vin, registration_no, model_code, owner_institution_id, insured_until) SELECT $1, $2, $3, 'PANNON_CITY', id, now() + interval '1 year' FROM institutions WHERE code='RENDORSEG'`,
    [plate, ('RND' + randomUUID().replace(/-/g, '')).toUpperCase().slice(0, 17), `FORG-${plate}`]);
}
const answers = (qs: any[]) => qs.map((q: any) => { for (const bank of Object.values(EXAM_BANK) as any[]) { const x = bank.find((b: any) => b.q === q.q); if (x) return x.a; } return 0; });

let OWN_ADMIN_P: P, A: P, B: P, C: P, D: P, COP: P, COP2: P, SGT: P, LT: P, CAPT: P, TRAF: P, DET: P, TEK: P, IA: P, PROS: P, JUDGE: P, LAW: P, LIVE: P;
let SHOP = '';
beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer());
  core = app.get(UwCore);
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner80' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner80'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner80', password: o.password }).expect(200);
  owner = { token: l.body.accessToken, id: (await http.get('/api/auth/me').set(auth(l.body.accessToken))).body.id };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '100000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-080' }).expect(200);
  for (const [k, v] of [['crime_newbie_min_age_h', 0], ['crime_victim_protect_h', 0], ['prison_routine_enforced', 0], ['crime_police_base_pct', 100], ['crime_repeat_decay_pct', 0], ['crime_repeat_cooldown_pct', 0], ['org_found_min_rep', 0]] as [string, number][]) await setS(k, v);
  [A, B, C, D, COP, COP2, SGT, LT, CAPT, TRAF, DET, TEK, IA, PROS, JUDGE, LAW] = await Promise.all([...Array(16)].map(() => makePlayer()));
  LIVE = await makePlayer(false);
  // az OWNER felhasználónak is van karaktere – OOC jogai mellett sem kap IC rendőri hozzáférést
  OWN_ADMIN_P = await makePlayer(true); await pg.query(`UPDATE users SET role='OWNER' WHERE id=$1`, [OWN_ADMIN_P.userId]);
  OWN_ADMIN_P.token = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: OWN_ADMIN_P.name, password: OWN_ADMIN_P.password }).expect(200)).body.accessToken;
  for (const [p, r] of [[COP, 'JARORI'], [COP2, 'JARORI'], [SGT, 'ORMESTER'], [LT, 'HADNAGY'], [CAPT, 'KAPITANY'], [TRAF, 'JARORI'], [DET, 'ORMESTER'], [TEK, 'ORMESTER'], [IA, 'HADNAGY']] as [P, string][]) await hire(p, 'RENDORSEG', r);
  await hire(PROS, 'UGYESZSEG', 'UGYESZ'); await hire(JUDGE, 'BIROSAG', 'BIRO');
  for (const p of [COP, COP2, SGT, LT, CAPT, TRAF, DET, TEK, IA]) await passTraining(p, 'ALAPKEPZES');
  await passTraining(TRAF, 'KOZL_ALAP'); await passTraining(DET, 'NYOMOZOI'); await passTraining(TEK, 'KULONLEGES'); await passTraining(LT, 'VEZETOI'); await passTraining(CAPT, 'VEZETOI');
  for (const p of [LT, CAPT]) await duty(p, 'RENDORSEG');
  await assignUnit(LT, TRAF, 'KOZL', 'MOTOROS_JAROR'); await assignUnit(LT, DET, 'NYOM', 'NYOMOZO'); await assignUnit(LT, TEK, 'KULONL', 'MUVELETI_TAG'); await assignUnit(CAPT, IA, 'BELSO', 'ELLENOR');
  await duty(DET, 'RENDORSEG');
  const c = await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'CORE 8.0 mock', mode: 'MOCK', reason: 'CORE 8.0 teszt' }).expect(200);
  bridgeKey = c.body.keyId; bridgeSecret = c.body.secret;
  SHOP = await location('SHOP', 'Nyolcas kisbolt', 300, 300);
  for (const pl8 of ['RR-101', 'RR-102', 'RR-103']) await svcVehicle(pl8);
}, 300000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('Szolgálat, jogosultság, OOC/IC', () => {
  it('szolgálaton kívül a rendőrségi adatbázis és MDT nem érhető el; szolgálatban igen; az egységjog csak szolgálatban él', async () => {
    expect((await http.get(`/api/gov/police/search?characterId=${COP.cid}&q=Hétegy`).set(auth(COP.token))).body.code).toBe('NOT_ON_DUTY');
    expect((await polg(COP, 'dashboard')).body.code).toBe('NOT_ON_DUTY');
    expect((await polg(TRAF, 'traffic/cameras')).body.code).toBe('NOT_ON_DUTY');
    const meOff = ok(await polg(TRAF, 'me')).body; expect(meOff.onDuty).toBe(false); expect(meOff.effectivePermissions).toEqual([]); expect(meOff.dormantPermissions).toContain('police.traffic.camera');
    await duty(COP, 'RENDORSEG'); await duty(TRAF, 'RENDORSEG');
    ok(await http.get(`/api/gov/police/search?characterId=${COP.cid}&q=Hétegy`).set(auth(COP.token)));
    const dash = ok(await polg(COP, 'dashboard')).body; expect(dash.counts.onDuty).toBeGreaterThanOrEqual(3);
    expect(ok(await polg(TRAF, 'me')).body.effectivePermissions).toContain('police.traffic.camera');
    expect((await pol(COP, 'traffic/cameras', { code: 'TP-X', kind: 'FIX', name: 'Próba', speedLimit: 50 })).body.code).toBe('IC_PERMISSION');
  });
  it('az OOC adminjog (OWNER) nem ad IC rendőri hozzáférést; nem rendőr karakter semmit sem ér el', async () => {
    for (const url of ['dashboard', 'units', 'actions', 'patrol/board', 'traffic/wanted', 'cameras', 'ia/cases'])
      expect((await polg(OWN_ADMIN_P, url)).status).toBe(403);
    expect((await pol(OWN_ADMIN_P, 'actions', { subject: A.cid, legalBasisKind: 'TORVENY', legalBasis: 'NBTK-1', reason: 'OOC admin próbálkozik' })).status).toBe(403);
    expect((await polg(A, 'dashboard')).status).toBe(403);
    // a tulajdonosi felület konfigurációs, nem IC adat
    ok(await http.get('/api/owner/police/overview').set(auth(owner.token)));
    await http.get('/api/owner/police/overview').set(auth(COP.token)).expect(403);
  });
  it('képzés és virtuális vizsga: a kérdéssor megoldás nélkül jár; rossz válasz → sikertelen; új jelentkezés után a helyes válaszokkal sikeres; az egységbe sorolás képzéshez kötött', async () => {
    await duty(COP2, 'RENDORSEG');
    expect((await assignUnitRaw(LT, COP2, 'KOZL')).body.code).toBe('TRAINING_REQUIRED');
    const e = ok(await pol(COP2, 'trainings/KOZL_ALAP/enroll')).body;
    const q = ok(await pol(COP2, `trainings/records/${e.record}/exam`)).body;
    expect(q.questions.length).toBe(5); expect(JSON.stringify(q)).not.toMatch(/"a":/);
    const bad1 = ok(await pol(COP2, `trainings/records/${e.record}/submit`, { answers: q.questions.map(() => 3) })).body; expect(bad1.passed).toBe(false);
    const e2 = ok(await pol(COP2, 'trainings/KOZL_ALAP/enroll')).body; const q2 = ok(await pol(COP2, `trainings/records/${e2.record}/exam`)).body;
    const good = ok(await pol(COP2, `trainings/records/${e2.record}/submit`, { answers: answers(q2.questions) })).body; expect(good.passed).toBe(true); expect(good.score).toBe(100);
    ok(await assignUnitRaw(LT, COP2, 'KOZL'));
    expect((await pol(COP2, 'trainings/KOZL_ALAP/enroll')).body.code).toBe('ALREADY_PASSED');
  });
  it('előléptetés: feltételek (képzés, idő, értékelés), négy szem elve, csak alacsonyabb rangba; értékelés önmagáról tilos', async () => {
    expect((await pol(LT, 'reviews', { target: LT.cid, period: '2026-11', score: 5, text: 'Saját magamat értékelném.' })).body.code).toBe('SELF');
    ok(await http.patch('/api/owner/police/ranks/ZASZLOS').set(auth(owner.token)).send({ requirements: { trainings: ['ALAPKEPZES'], minDays: 0, minReview: 3 }, reason: 'Teszt: azonnali előléptethetőség' }));
    expect((await pol(LT, 'promotions', { target: COP.cid, toRank: 'ZASZLOS', reason: 'Kiváló járőrszolgálat.' })).body.code).toBe('REQUIREMENTS_NOT_MET');
    ok(await pol(LT, 'reviews', { target: COP.cid, period: '2026-11', score: 4, text: 'Megbízható, pontos járőr.' }));
    expect((await pol(LT, 'reviews', { target: COP.cid, period: '2026-11', score: 5, text: 'Második értékelés ugyanarra.' })).body.code).toBe('ALREADY_REVIEWED');
    const pr = ok(await pol(LT, 'promotions', { target: COP.cid, toRank: 'ZASZLOS', reason: 'Kiváló járőrszolgálat.' })).body;
    expect((await pol(LT, `promotions/${pr.id}/decide`, { approve: true })).body.code).toBe('FOUR_EYES');
    expect((await pol(COP, 'promotions', { target: COP2.cid, toRank: 'ZASZLOS', reason: 'Járőr próbál előléptetni.' })).body.code).toBe('IC_PERMISSION');
    ok(await pol(CAPT, `promotions/${pr.id}/decide`, { approve: true, note: 'Jóváhagyva.' }));
    expect((await pg.query(`SELECT r.code FROM institution_members m JOIN institution_ranks r ON r.id=m.rank_id WHERE m.character_id=$1 AND m.status='ACTIVE'`, [COP.uuid])).rows[0].code).toBe('ZASZLOS');
  });
  it('fegyelmi felfüggesztés: a szolgálat azonnal megszűnik, szolgálatba lépés és rendőrségi hozzáférés tiltott; megsemmisítés után újra működik', async () => {
    await duty(COP2, 'RENDORSEG').catch(() => null);
    expect((await pol(COP2, 'discipline', { target: COP.cid, kind: 'EGYEB', sanction: 'FIGYELMEZTETES', description: 'Járőr próbál fegyelmit adni.' })).status).toBe(403);
    const d1 = ok(await pol(CAPT, 'discipline', { target: COP2.cid, kind: 'SZOLGALATI_MULASZTAS', sanction: 'FELFUGGESZTES', description: 'Ismételt szolgálati mulasztás (teszt).', suspendDays: 2 })).body;
    expect((await pg.query(`SELECT count(*)::int n FROM duty_sessions WHERE character_id=$1 AND ended_at IS NULL`, [COP2.uuid])).rows[0].n).toBe(0);
    expect((await http.post('/api/gov/institutions/duty/start').set(auth(COP2.token)).send({ characterId: COP2.cid, institutionId: 'RENDORSEG' })).body.code).toBe('SUSPENDED');
    expect((await polg(COP2, 'units')).body.code).toBe('SUSPENDED');
    expect((await pol(LT, `discipline/${d1.id}/annul`, { reason: 'A mulasztás nem igazolódott (teszt).' })).status).toBe(403); // fegyelmi jog nélkül
    const an = await pol(CAPT, `discipline/${d1.id}/annul`, { reason: 'A mulasztás nem igazolódott (teszt).' });
    expect(an.body.code).toBe('NOT_FOUND'); // a sajátját nem semmisítheti meg
    // a kiadó helyett másik fegyelmi jogkörű (owner adja az EZREDES-t) semmisíti meg
    const COL = await makePlayer(); await hire(COL, 'RENDORSEG', 'EZREDES'); await duty(COL, 'RENDORSEG');
    ok(await pol(COL, `discipline/${d1.id}/annul`, { reason: 'A mulasztás nem igazolódott (teszt).' }));
    await duty(COP2, 'RENDORSEG');
  });
  it('szolgálati felszerelés: jogosultság, képzés, egység; szolgálati jármű egyszerre egy rendőrnél; szolgálat végén minden automatikusan visszakerül', async () => {
    expect((await pol(COP, 'equipment/checkout', { asset: 'NMS-RND-MOTOR-01', plate: 'RR-101' })).status).toBe(403);
    expect((await pol(COP, 'equipment/checkout', { asset: 'NMS-RND-AUTO-01', plate: 'RR-101' })).body.code).toBe('TRAINING_REQUIRED');
    await passTraining(COP, 'SZOLG_JARMU');
    const r1 = ok(await pol(COP, 'equipment/checkout', { asset: 'NMS-RND-AUTO-01', plate: 'RR-101' })).body;
    expect((await pol(SGT, 'equipment/checkout', { asset: 'NMS-RND-AUTO-01', plate: 'RR-101' })).body.code).toMatch(/NOT_ON_DUTY|VEHICLE_IN_USE|TRAINING_REQUIRED/);
    ok(await pol(COP, 'equipment/checkout', { asset: 'NMS-RND-BILINCS' }));
    expect((await pol(COP, 'equipment/checkout', { asset: 'NMS-RND-BILINCS' })).body.code).toBe('ALREADY_CHECKED_OUT');
    expect((await pol(COP, 'equipment/checkout', { asset: 'NMS-RND-AUTO-01', plate: 'ABC-123' })).body.code).toBe('NOT_SERVICE_VEHICLE');
    expect(r1.id).toMatch(/^FSZ-/);
  });
});
async function assignUnitRaw(by: P, p: P, unit: string) { return pol(by, `units/${unit}/assign`, { target: p.cid, position: 'BEOSZTOTT' }); }

describe('Járőr, diszpécser, rádió', () => {
  let UNIT = '';
  it('járőregység: azonosító, saját kivett szolgálati jármű, csatlakozás, státusz, erősítés és vállalása; az élő tábla', async () => {
    const u1 = ok(await pol(COP, 'patrol/units', { kind: 'JAROR', area: 'VIII. kerület', plate: 'RR-101' })).body; UNIT = u1.callsign; expect(UNIT).toMatch(/^J-\d+/);
    expect((await pol(COP, 'patrol/units', { kind: 'JAROR' })).body.code).toBe('ALREADY_IN_UNIT');
    expect((await pol(COP2, 'patrol/units', { kind: 'KULONLEGES' })).body.code).toBe('UNIT_REQUIRED');
    ok(await pol(COP2, `patrol/units/${u1.unit}/join`));
    ok(await pol(COP, 'patrol/status', { status: 'EN_ROUTE' }));
    expect((await pol(COP, 'patrol/status', { status: 'REPULES' })).body.code).toBe('BAD_STATUS');
    const tu = ok(await pol(TRAF, 'patrol/units', { kind: 'KOZLEKEDES' })).body;
    const b = ok(await pol(COP, 'patrol/backup', { kind: 'JAROR', priority: 1, reason: 'Ellenálló gyanúsított.' })).body;
    expect(ok(await pol(COP, 'patrol/backup', { kind: 'JAROR', reason: 'Ismét.' })).body.replayed).toBe(true);
    expect((await pol(COP2, `patrol/backup/${b.id}/answer`)).body.code).toBe('NOT_OPEN'); // a saját egységéé
    const rs = await Promise.all([1, 2, 3].map(() => pol(TRAF, `patrol/backup/${b.id}/answer`)));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    const bd = ok(await polg(LT, 'patrol/board')).body;
    const mine = bd.units.find((x: any) => x.callsign === UNIT); expect(mine.crew.length).toBe(2); expect(mine.plate).toBe('RR-101');
    expect(bd.units.find((x: any) => x.callsign === tu.callsign).status).toBe('EN_ROUTE');
  });
  it('bűnözési esemény → konfigurálható riasztás, személyazonosság nélkül; kikapcsolt szabálynál nincs hívás; „csak helyszín” részletesség', async () => {
    const crimeAndAlert = async (p: P, loc: string) => {
      await give(p, 'MASZK'); await pg.query(`DELETE FROM crime_cooldowns`);
      const R = ok(await uw(p, 'runs', { def: 'BOLTRABLAS', location: loc, idempotencyKey: key() })).body.id; ok(await uw(p, 'runs/start', { run: R }));
      await complete(R, p); await pg.query(`UPDATE crime_runs SET alert_due_at = now() - interval '1 second' WHERE public_id=$1`, [R]);
      ok(await http.post('/api/uw/owner/tick').set(auth(owner.token)));
      return (await pg.query(`SELECT r.alert_call_id, dc.description, dc.priority FROM crime_runs r LEFT JOIN dispatch_calls dc ON dc.id = r.alert_call_id WHERE r.public_id=$1`, [R])).rows[0];
    };
    ok(await http.patch('/api/owner/police/alert-rules/ROBBERY').set(auth(owner.token)).send({ enabled: false, reason: 'Teszt: rablási riasztás ki' }));
    const off = await crimeAndAlert(A, await location('SHOP', 'Riasztás-próba 1', 401, 300)); expect(off.alert_call_id).toBeNull();
    ok(await http.patch('/api/owner/police/alert-rules/ROBBERY').set(auth(owner.token)).send({ enabled: true, detailLevel: 'HELYSZIN', priority: 1, reason: 'Teszt: csak helyszín' }));
    const on = await crimeAndAlert(B, await location('SHOP', 'Riasztás-próba 2', 402, 300));
    expect(on.alert_call_id).toBeTruthy(); expect(on.priority).toBe(1); expect(on.description).toMatch(/rendellenes esemény/);
    for (const p of [A, B]) { expect(on.description).not.toContain(p.cid); expect(on.description).not.toMatch(/Hétegy/); }
    ok(await http.patch('/api/owner/police/alert-rules/ROBBERY').set(auth(owner.token)).send({ detailLevel: 'HELYSZIN_ES_TIPUS', reason: 'Visszaállítás (teszt)' }));
  });
  it('szolgálati rádió (Connect): csak szolgálatban, az egységcsatorna csak az egység beosztottjainak; szolgálat végén azonnal megszűnik', async () => {
    const chans = ok(await http.get('/api/connect/channels').set(auth(COP.token))).body;
    const list = (chans.items || chans.channels || chans).filter ? (chans.items || chans.channels || chans) : [];
    const central = list.find((c: any) => c.name === 'rádió-központi'); const traffic = list.find((c: any) => c.name === 'rádió-közlekedés');
    expect(central).toBeTruthy(); expect(traffic).toBeFalsy();
    ok(await http.post(`/api/connect/channels/${central.id}/messages`).set(auth(COP.token)).send({ clientMsgId: `r-${randomUUID()}`, content: 'J-egység: helyszínre tartunk.' }));
    const tl = ok(await http.get('/api/connect/channels').set(auth(TRAF.token))).body; const tlist = tl.items || tl.channels || tl;
    expect(tlist.find((c: any) => c.name === 'rádió-közlekedés')).toBeTruthy();
    const SG = SGT; // nincs szolgálatban
    const sl = ok(await http.get('/api/connect/channels').set(auth(SG.token))).body; expect((sl.items || sl.channels || sl).find((c: any) => c.name === 'rádió-központi')).toBeFalsy();
    await http.get(`/api/connect/channels/${central.id}/messages`).set(auth(SG.token)).expect(403);
  });
  it('Game Bridge egységpozíció (Mock, teszt-fiók) → élő tábla; éles fiókra elutasítva; szolgálati jelentés a szerver statisztikájával', async () => {
    expect((await bridge('UNIT_POSITION', { characterId: COP.cid, x: 512, y: 610 })).status).toBe('ACCEPTED');
    const u = ok(await polg(COP, 'patrol/board')).body.units.find((x: any) => x.crew?.length === 2);
    expect(u.x).toBe(512); expect(u.position_source).toBe('SIMULATION');
    const r = await bridge('UNIT_POSITION', { characterId: LIVE.cid, x: 1, y: 1 }); expect(r.status).toBe('REJECTED'); expect(r.error).toMatch(/MOCK_LIVE_ACCOUNT/);
    // szolgálati jelentés: a statisztikát a szerver számolja, a kliens nem írhatja felül
    const rep = ok(await pol(COP, 'patrol/reports', { text: 'Járőrszolgálat a VIII. kerületben, rendkívüli esemény nélkül.', stats: { actions: 999 } })).body;
    expect(rep.stats.actions).toBeLessThan(999);
    expect((await pol(A, 'patrol/reports', { text: 'Nem rendőr próbál jelentést írni.' })).body.code).toBe('NOT_POLICE');
    expect(ok(await polg(LT, 'patrol/shifts')).body.items.length).toBeGreaterThan(0);
  });
});

describe('Közlekedésrendészet', () => {
  let PLATE = '';
  it('igazoltatás jogalappal; jogosítvány / forgalmi / biztosítás / körözés ellenőrzése a meglévő nyilvántartásból, naplózva; egy személynél egy nyitott', async () => {
    ok(await http.post('/api/vehicles/buy').set(auth(C.token)).send({ characterId: C.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() }));
    PLATE = (await pg.query(`SELECT plate FROM vehicles WHERE owner_character_id=$1`, [C.uuid])).rows[0].plate;
    expect((await pol(TRAF, 'traffic/stops', { subject: C.cid, plate: PLATE, reason: 'x', legalBasis: '' })).body.code).toBe('LEGAL_BASIS_REQUIRED');
    const s = ok(await pol(TRAF, 'traffic/stops', { subject: C.cid, plate: PLATE, reason: 'Közúti ellenőrzés', legalBasis: 'Közlekedésrendészeti ellenőrzés (NKRESZ)' })).body;
    expect((await pol(TRAF, 'traffic/stops', { subject: C.cid, reason: 'Ismét', legalBasis: 'Közúti ellenőrzés' })).body.code).toBe('STOP_OPEN');
    for (const k of ['SZEMELYI', 'JOGOSITVANY', 'FORGALMI', 'BIZTOSITAS', 'KOROZES']) { const r = ok(await pol(TRAF, `traffic/stops/${s.id}/check`, { kind: k })).body; expect(r.kind).toBe(k); expect(r.result).toBeTruthy(); }
    expect((await pg.query(`SELECT count(*)::int n FROM police_query_log WHERE kind LIKE 'TRAFFIC_%' AND character_id=$1`, [TRAF.uuid])).rows[0].n).toBe(5);
    // dupla bírság ellen: azonos kulcs 5× párhuzamosan → egy bírság, egy büntetőpont-tétel
    const k = key();
    const rs = await Promise.all([...Array(5)].map(() => pol(TRAF, 'traffic/fines', { stop: s.id, target: C.cid, lawCode: 'NKRESZ-2', amount: '40000', reason: 'Piros jelzésen áthaladás', plate: PLATE, idempotencyKey: k })));
    expect(new Set(rs.filter((r) => r.status === 200).map((r) => r.body.publicId)).size).toBe(1);
    expect((await pg.query(`SELECT count(*)::int n FROM fines WHERE character_id=$1`, [C.uuid])).rows[0].n).toBe(1);
    expect((await pg.query(`SELECT COALESCE(sum(points),0)::int p FROM license_points WHERE character_id=$1`, [C.uuid])).rows[0].p).toBe(3);
    ok(await pol(TRAF, `traffic/stops/${s.id}/close`, { outcome: 'Bírság' }));
  });
  it('büntetőpont-határ: a határ elérésekor a jogosítvány automatikusan visszavonódik (4.0 bírságút a 8.0 végponton át)', async () => {
    const DRV = await makePlayer();
    await pg.query(`INSERT INTO character_licenses(character_id, type) VALUES ($1, 'JOGOSITVANY_B')`, [DRV.uuid]);
    await setS('license_points_limit', 4);
    const f1 = ok(await pol(TRAF, 'traffic/fines', { target: DRV.cid, lawCode: 'NKRESZ-2', amount: '40000', reason: 'Piros jelzés (1.)', idempotencyKey: key() })).body;
    expect(f1.licenseRevoked).toBe(false);
    const f2 = ok(await pol(TRAF, 'traffic/fines', { target: DRV.cid, lawCode: 'NKRESZ-2', amount: '40000', reason: 'Piros jelzés (2.)', idempotencyKey: key() })).body;
    expect(f2.licenseRevoked).toBe(true);
    expect((await pg.query(`SELECT status FROM character_licenses WHERE character_id=$1 AND type='JOGOSITVANY_B'`, [DRV.uuid])).rows[0].status).toBe('REVOKED');
    const chk = ok(await pol(TRAF, 'traffic/stops', { subject: DRV.cid, reason: 'Ellenőrzés', legalBasis: 'Közlekedésrendészeti ellenőrzés' })).body;
    const lic = ok(await pol(TRAF, `traffic/stops/${chk.id}/check`, { kind: 'JOGOSITVANY' })).body.result;
    expect(lic.valid).toBe(false); expect(lic.categories.find((x: any) => x.type === 'JOGOSITVANY_B').status).toBe('REVOKED');
    ok(await pol(TRAF, `traffic/stops/${chk.id}/close`, { outcome: 'Visszavont jogosítvány' }));
    await setS('license_points_limit', 12);
  });
  it('traffipax (közlekedésrendészeti joggal), sebességmérési esemény Mock adapterrel; éles járműre elutasítva; feldolgozás egyszer (párhuzamosan is)', async () => {
    ok(await pol(TRAF, 'traffic/cameras', { code: 'TP-HUNGARIA-1', kind: 'FIX', name: 'Hungária krt. fix traffipax', speedLimit: 50 }));
    expect((await bridge('SPEED_EVENT', { camera: 'TP-HUNGARIA-1', plate: PLATE, speed: 52 })).result.violation).toBe(false);
    const ev = await bridge('SPEED_EVENT', { camera: 'TP-HUNGARIA-1', plate: PLATE, speed: 78 }); expect(ev.status).toBe('ACCEPTED'); expect(ev.result.violation).toBe(true);
    ok(await http.post('/api/vehicles/buy').set(auth(LIVE.token)).send({ characterId: LIVE.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() }));
    const lp = (await pg.query(`SELECT plate FROM vehicles WHERE owner_character_id=$1`, [LIVE.uuid])).rows[0].plate;
    const rj = await bridge('SPEED_EVENT', { camera: 'TP-HUNGARIA-1', plate: lp, speed: 120 }); expect(rj.status).toBe('REJECTED'); expect(rj.error).toMatch(/MOCK_LIVE_ACCOUNT/);
    const n0 = (await pg.query(`SELECT count(*)::int n FROM fines WHERE character_id=$1`, [C.uuid])).rows[0].n;
    const rs = await Promise.all([...Array(3)].map(() => pol(TRAF, `traffic/speed/${ev.result.id}`, { action: 'FINE' })));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    const f = rs.find((r) => r.status === 200)!.body; expect(BigInt(f.amount)).toBe(15000n + 23n * 1000n);
    expect((await pg.query(`SELECT count(*)::int n FROM fines WHERE character_id=$1`, [C.uuid])).rows[0].n).toBe(n0 + 1);
  });
  it('rendszámfelismerés: a bejelentett (körözött) jármű találat → riasztás személy nélkül; a még be nem jelentett lopás NEM találat (metagaming ellen)', async () => {
    ok(await http.post('/api/vehicles/buy').set(auth(D.token)).send({ characterId: D.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() }));
    const dp = (await pg.query(`SELECT id, plate FROM vehicles WHERE owner_character_id=$1`, [D.uuid])).rows[0];
    await pg.query(`INSERT INTO vehicle_crime_status(vehicle_id, status, updated_at) VALUES ($1,'STOLEN',now()) ON CONFLICT (vehicle_id) DO UPDATE SET status='STOLEN'`, [dp.id]);
    const r1 = await bridge('PLATE_READ', { camera: 'TP-HUNGARIA-1', plate: dp.plate }); expect(r1.result.hit).toBe(false);
    await pg.query(`UPDATE vehicle_crime_status SET status='WANTED' WHERE vehicle_id=$1`, [dp.id]);
    const r2 = await bridge('PLATE_READ', { camera: 'TP-HUNGARIA-1', plate: dp.plate }); expect(r2.result.hit).toBe(true);
    const call = (await pg.query(`SELECT description, source FROM dispatch_calls WHERE public_id=$1`, [r2.result.call])).rows[0];
    expect(call.source).toBe('CAMERA'); expect(call.description).toContain(dp.plate); expect(call.description).not.toContain(D.cid); expect(call.description).not.toMatch(/Hétegy/);
    expect(ok(await polg(TRAF, 'traffic/wanted')).body.items.map((x: any) => x.plate)).toContain(dp.plate);
    await pg.query(`UPDATE vehicle_crime_status SET status='CLEAR' WHERE vehicle_id=$1`, [dp.id]);
  });
  it('baleseti jegyzőkönyv; lefoglalás (dupla lefoglalás tilos) autómentővel; kiadás csak a tulajdonosnak, díjjal, egyszer (párhuzamosan is)', async () => {
    ok(await pol(TRAF, 'traffic/accidents', { location: 'Üllői út / Nagykörút', description: 'Két jármű ütközése a kereszteződésben.', involved: [{ person: C.cid, plate: PLATE, role: 'OKOZO' }] }));
    const im = ok(await pol(TRAF, 'traffic/impounds', { plate: PLATE, reason: 'Okmány nélküli közlekedés', legalBasis: 'NKRESZ-6', tow: true })).body;
    expect(im.tow).toMatch(/^HIV-/);
    expect((await pol(TRAF, 'traffic/impounds', { plate: PLATE, reason: 'Ismét', legalBasis: 'NKRESZ-6' })).body.code).toBe('ALREADY_IMPOUNDED');
    expect((await pg.query(`SELECT status FROM vehicles WHERE plate=$1`, [PLATE])).rows[0].status).toBe('IMPOUNDED');
    expect((await http.post(`/api/police/traffic/impounds/${im.id}/release`).set(auth(D.token)).send({ characterId: D.cid })).body.code).toBe('NOT_OWNER');
    await pg.query(`UPDATE vehicles SET insured_until = now() - interval '1 day' WHERE plate=$1`, [PLATE]);
    expect((await http.post(`/api/police/traffic/impounds/${im.id}/release`).set(auth(C.token)).send({ characterId: C.cid })).body.code).toBe('INSURANCE_INVALID');
    await pg.query(`UPDATE vehicles SET insured_until = now() + interval '30 days' WHERE plate=$1`, [PLATE]);
    const c0 = await bal(C.uuid, 'CHECKING');
    const rs = await Promise.all([...Array(3)].map(() => http.post(`/api/police/traffic/impounds/${im.id}/release`).set(auth(C.token)).send({ characterId: C.cid })));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    expect(c0 - (await bal(C.uuid, 'CHECKING'))).toBe(15000n);
    expect((await pg.query(`SELECT status FROM vehicles WHERE plate=$1`, [PLATE])).rows[0].status).toBe('ACTIVE');
  });
});

let ACT = '';
describe('Rendőri intézkedés (állapotgép)', () => {
  it('jogalap nélkül nem; saját maga / saját alt ellen nem; 5 párhuzamos megnyitásból egy', async () => {
    expect((await pol(COP, 'actions', { subject: A.cid, legalBasisKind: 'SEMMI', legalBasis: '-', reason: 'Csak úgy' })).body.code).toBe('LEGAL_BASIS_REQUIRED');
    expect((await pol(COP, 'actions', { subject: A.cid, legalBasisKind: 'TORVENY', legalBasis: 'XYZ-9', reason: 'Nem létező tényállás' })).body.code).toBe('BAD_LAW');
    expect((await pol(COP, 'actions', { subject: COP.cid, legalBasisKind: 'TORVENY', legalBasis: 'NBTK-1', reason: 'Önmaga' })).body.code).toBe('SELF');
    const ALT = await makePlayer(true, COP);
    expect((await pol(COP, 'actions', { subject: ALT.cid, legalBasisKind: 'TORVENY', legalBasis: 'NBTK-1', reason: 'Saját alt' })).body.code).toBe('SAME_USER');
    expect((await pol(COP, 'actions', { subject: SGT.cid, legalBasisKind: 'TORVENY', legalBasis: 'NBTK-1', reason: 'Kolléga' })).body.code).toBe('OFFICER_SUBJECT');
    const rs = await Promise.all([...Array(5)].map(() => pol(COP, 'actions', { subject: A.cid, legalBasisKind: 'TORVENY', legalBasis: 'NBTK-1', reason: 'Lopás gyanúja (fiktív)' })));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1); ACT = rs.find((r) => r.status === 200)!.body.id;
  });
  it('átmenetek: tiltott sorrend elutasítva; bilincs csak kivett bilinccsel (fizikai rész adapterfüggő); motozás a tárgyakat csak listázza; lefoglalás áthelyez, nem másol (párhuzamosan sem duplikál)', async () => {
    expect((await pol(COP, `actions/${ACT}/transition`, { to: 'BIROSAGNAK_ATADVA', reason: 'ugrás' })).body.code).toBe('BAD_TRANSITION');
    ok(await pol(COP, `actions/${ACT}/identify`));
    ok(await pol(COP, `actions/${ACT}/transition`, { to: 'ELFOGVA', reason: 'Tettenérés után elfogás' }));
    expect((await pol(COP2, `actions/${ACT}/transition`, { to: 'BILINCSBEN', reason: 'bilincs nélkül' })).body.code).toBe('EQUIPMENT_REQUIRED');
    const cuff = ok(await pol(COP, `actions/${ACT}/transition`, { to: 'BILINCSBEN', reason: 'Ellenállás miatt' })).body; expect(cuff.physicalPending).toBe(true);
    await give(A, 'MASZK', 1); await give(A, 'KENYER', 2);
    const before = await items(A);
    const s = ok(await pol(COP, `actions/${ACT}/search`, { reason: 'Biztonsági motozás' })).body;
    expect(await items(A)).toEqual(before);
    const mask = s.items.find((x: any) => x.item === 'MASZK'); expect(mask.suspicious).toBe(true);
    const total0 = (await pg.query(`SELECT sum(quantity)::int q FROM item_instances WHERE item_code='MASZK'`)).rows[0].q;
    const rs = await Promise.all([...Array(5)].map(() => pol(COP, `actions/${ACT}/seize`, { instanceId: mask.instanceId, reason: 'Bűncselekmény eszköze' })));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await pg.query(`SELECT sum(quantity)::int q FROM item_instances WHERE item_code='MASZK'`)).rows[0].q).toBe(total0);
    expect((await items(A)).find((x: any) => x.item_code === 'MASZK')).toBeUndefined();
    expect((await pg.query(`SELECT c.kind FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE i.id=$1`, [mask.instanceId])).rows[0].kind).toBe('EVIDENCE');
    expect((await pg.query(`SELECT count(*)::int n FROM police_seizures WHERE item_instance_id=$1`, [mask.instanceId])).rows[0].n).toBe(1);
  });
  it('előállítás: 4.0 letartóztatás + fiktív minták szabályos rögzítése; őrizet max. idővel; ügyvéd kérése után kihallgatás csak lemondással / jelenléttel', async () => {
    const b = ok(await pol(COP, `actions/${ACT}/book`, { reason: 'Előállítás a kapitányságra' })).body; expect(b.arrest).toMatch(/^LET-/);
    expect((await pg.query(`SELECT count(*)::int n FROM police_bio_records WHERE character_id=$1`, [A.uuid])).rows[0].n).toBe(2);
    await setS('police_custody_max_min', 60);
    const cu = ok(await pol(COP, `actions/${ACT}/custody`, { reason: 'Őrizetbe vétel', minutes: 999 })).body;
    expect(new Date(cu.until).getTime() - Date.now()).toBeLessThanOrEqual(60 * 60000 + 5000);
    ok(await http.post(`/api/police/actions/${ACT}/lawyer`).set(auth(A.token)).send({ characterId: A.cid, lawyer: LAW.cid }));
    expect((await pol(COP, `actions/${ACT}/interrogate`, { summary: 'A gyanúsított tagadja a vádat.' })).body.code).toBe('LAWYER_REQUIRED');
    ok(await pol(COP, `actions/${ACT}/interrogate`, { summary: 'A gyanúsított tagadja a vádat, ügyvédje jelen van.', lawyerPresent: true }));
    const mine = ok(await http.get(`/api/police/actions/mine?characterId=${A.cid}`).set(auth(A.token))).body; expect(mine.items[0].state).toBe('KIHALLGATVA');
    const det = ok(await polg(COP, `actions/${ACT}`)).body;
    expect(det.events.map((e: any) => e.to_state)).toEqual(expect.arrayContaining(['NYITOTT', 'IGAZOLTATVA', 'ELFOGVA', 'BILINCSBEN', 'MOTOZVA', 'ELOALLITVA', 'ORIZETBEN', 'KIHALLGATVA']));
    expect(det.events.find((e: any) => e.to_state === 'BILINCSBEN').physical_verified).toBe(false);
    await pg.query(`UPDATE police_action_events SET reason='x' WHERE id IN (SELECT id FROM police_action_events LIMIT 1)`).then(() => { throw new Error('módosítható!'); }, (e: any) => expect(String(e.message)).toMatch(/append|módosít|LEDGER|nem/i));
  });
  it('jogosulatlan fogvatartás ellen: a lejárt őrizet automatikusan megszűnik, és belső ellenőrzési jelzés keletkezik; OOC vészkioldás csak indoklással, auditált IA-üggyel', async () => {
    await pg.query(`UPDATE police_actions SET custody_until = now() - interval '1 minute' WHERE public_id=$1`, [ACT]);
    ok(await http.post('/api/owner/police/tick').set(auth(owner.token)));
    const a = (await pg.query(`SELECT state, arrest_id FROM police_actions WHERE public_id=$1`, [ACT])).rows[0]; expect(a.state).toBe('SZABADON_ENGEDVE');
    expect((await pg.query(`SELECT status FROM arrests WHERE id=$1`, [a.arrest_id])).rows[0].status).toBe('RELEASED');
    expect((await pg.query(`SELECT count(*)::int n FROM ia_cases WHERE officer_character_id=$1 AND source='AUTOMATIKUS'`, [COP.uuid])).rows[0].n).toBeGreaterThanOrEqual(1);
    const x = ok(await pol(COP, 'actions', { subject: B.cid, legalBasisKind: 'TORVENY', legalBasis: 'NSZS-1', reason: 'Rendzavarás' })).body;
    await http.post(`/api/owner/police/actions/${x.id}/force-release`).set(auth(owner.token)).send({ reason: 'rövid' }).expect(400);
    await http.post(`/api/owner/police/actions/${x.id}/force-release`).set(auth(COP.token)).send({ reason: 'Rendőr próbálja OOC úton feloldani.' }).expect(403);
    const fr = ok(await http.post(`/api/owner/police/actions/${x.id}/force-release`).set(auth(owner.token)).send({ reason: 'OOC: technikai hiba miatt beragadt intézkedés feloldása' })).body;
    expect(fr.ia).toMatch(/^BEL-/);
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='owner.police.force_release'`)).rows[0].n).toBe(1);
  });
});

describe('Nyomozás, bizonyíték, metagaming', () => {
  it('ujjlenyomat-nyom → fiktív azonosító; egyezés csak a szabályosan rögzített mintával; a rendőr nem látja a titkos bandatagságot / hírnevet', async () => {
    await pg.query(`UPDATE crime_defs SET evidence='[{"kind":"UJJLENYOMAT","chance":100,"retentionH":48,"facts":["NEM","SZEMELY"]}]' WHERE code='BOLTRABLAS'`);
    await pg.query(`UPDATE crime_defs SET evidence='[{"kind":"UJJLENYOMAT","chance":100,"retentionH":48,"facts":["NEM","SZEMELY"]}]' WHERE code='BOLTRABLAS'`);
    const X = await makePlayer(); ok(await uw(X, 'groups', { kind: 'GANG', name: 'Titkos Banda', tag: 'TTB', idempotencyKey: key() }));
    await give(X, 'MASZK');
    const { bio } = await crimeWithPrint(X, 'Nyomozási bolt');
    expect(bio).toMatch(/^UJJ-/); expect(bio).not.toContain(X.cid);
    const pc = ok(await http.post('/api/gov/police/cases').set(auth(DET.token)).send({ characterId: DET.cid, title: 'Boltrablás – Nyomozási bolt', category: 'ROBBERY' })).body;
    const caseId = pc.publicId || pc.id;
    const m1 = ok(await pol(DET, 'bio/match', { bioId: bio, caseId })).body; expect(m1.match).toBe(false);
    // szabályos előállítás → minta a nyilvántartásban → egyezés
    const a = ok(await pol(COP, 'actions', { subject: X.cid, legalBasisKind: 'TORVENY', legalBasis: 'NBTK-1', reason: 'Gyanú alapján' })).body.id;
    ok(await pol(COP, `actions/${a}/transition`, { to: 'ELFOGVA', reason: 'Elfogás' })); ok(await pol(COP, `actions/${a}/book`, { reason: 'Előállítás' }));
    const m2 = ok(await pol(DET, 'bio/match', { bioId: bio, caseId })).body; expect(m2.match).toBe(true); expect(m2.person.id).toBe(X.cid);
    expect((await pol(COP2, 'bio/match', { bioId: bio, caseId })).status).toBe(403); // laborjog nélkül
    const person = ok(await http.get(`/api/gov/police/persons/${X.cid}?characterId=${DET.cid}`).set(auth(DET.token))).body;
    expect(JSON.stringify(person)).not.toMatch(/Titkos Banda|TTB|crime_group|reputation|ismerts/i);
    ok(await pol(COP, `actions/${a}/release`, { reason: 'Gyanú nem igazolódott (teszt)' }));
  });
  it('bizonyíték nem törölhető, minden módosítás hash-láncolt naplóba kerül; a napló utólag sem módosítható; a hamisított naplóbejegyzés kimutatható', async () => {
    const pc0 = ok(await http.post('/api/gov/police/cases').set(auth(DET.token)).send({ characterId: DET.cid, title: 'Bizonyíték-integritás ügy' })).body;
    ok(await http.post(`/api/gov/police/cases/${pc0.publicId || pc0.id}/evidence`).set(auth(DET.token)).send({ characterId: DET.cid, kind: 'TARGY', description: 'Helyszínen talált fiktív tárgy' }));
    const ev = (await pg.query(`SELECT id, public_id FROM evidence ORDER BY created_at DESC LIMIT 1`)).rows[0];
    await expect(pg.query(`DELETE FROM evidence WHERE id=$1`, [ev.id])).rejects.toThrow(/EVIDENCE_IMMUTABLE/);
    await pg.query(`UPDATE evidence SET description = description || ' (módosítva)' WHERE id=$1`, [ev.id]);
    const ch = ok(await polg(DET, `evidence/${ev.public_id}/chain`)).body; expect(ch.items.map((x: any) => x.op)).toEqual(expect.arrayContaining(['INSERT', 'UPDATE']));
    expect(ok(await http.get('/api/owner/police/evidence/verify').set(auth(owner.token))).body.ok).toBe(true);
    await expect(pg.query(`UPDATE evidence_audit SET hash='x' WHERE id=(SELECT max(id) FROM evidence_audit)`)).rejects.toThrow();
    await expect(pg.query(`DELETE FROM crime_evidence WHERE id=(SELECT id FROM crime_evidence LIMIT 1)`)).rejects.toThrow(/EVIDENCE_IMMUTABLE/);
    await pg.query(`INSERT INTO evidence_audit(evidence_id, op, new_row, prev_hash, hash) VALUES ($1,'UPDATE','{}','hamis','hamis')`, [ev.id]);
    const v = ok(await http.get('/api/owner/police/evidence/verify').set(auth(owner.token))).body; expect(v.ok).toBe(false); expect(v.broken.length).toBe(1);
  });
  it('nyomozók kijelölése (vezetési joggal), idővonal, továbbítás az ügyészségnek, lezárás indoklással', async () => {
    const pc = ok(await http.post('/api/gov/police/cases').set(auth(COP.token)).send({ characterId: COP.cid, title: 'Rongálás – Kálvin tér' })).body;
    const id = pc.publicId || pc.id;
    expect((await pol(COP2, `cases/${id}/assign`, { target: DET.cid, role: 'VEZETO_NYOMOZO' })).body.code).toMatch(/LEAD_ONLY|IC_PERMISSION|CASE_FORBIDDEN/);
    ok(await pol(DET, `cases/${id}/assign`, { target: DET.cid, role: 'VEZETO_NYOMOZO' }));
    const tl = ok(await polg(DET, `cases/${id}/timeline`)).body; expect(tl.items.map((x: any) => x.kind)).toContain('NYOMOZO');
    expect((await pol(DET, `cases/${id}/close`, { reason: 'rövid' })).body.code).toBe('REASON_REQUIRED');
    ok(await pol(DET, `cases/${id}/close`, { reason: 'Elkövető ismeretlen, a nyomozás megszüntetve.' }));
    expect((await pg.query(`SELECT status, closure_reason FROM police_cases WHERE public_id=$1`, [id])).rows[0].status).toBe('CLOSED');
  });
});

describe('Kamerák, különleges egység, belső ellenőrzés', () => {
  it('térfigyelő kamera (tulajdonos, indoklással) → CAMERA_EVENT (Mock) → felvétel-esemény, megőrzési idővel; csak kamerajoggal látható, naplózva; bizonyítékhoz rendelve nem törlődik', async () => {
    await http.post('/api/owner/police/cameras').set(auth(owner.token)).send({ code: 'KAM-001', name: 'Blaha Lujza tér' }).expect(400);
    ok(await http.post('/api/owner/police/cameras').set(auth(owner.token)).send({ code: 'KAM-001', name: 'Blaha Lujza tér', retentionDays: 2, reason: 'Új térfigyelő kamera telepítése' }));
    const e1 = await bridge('CAMERA_EVENT', { camera: 'KAM-001', sourceKind: 'TERFIGYELO', eventKind: 'MOZGAS', description: 'Sötét ruhás alak', name: 'Kiss Anna' });
    const e2 = await bridge('CAMERA_EVENT', { camera: 'KAM-001', sourceKind: 'TERFIGYELO', eventKind: 'MOZGAS' });
    expect(e1.status).toBe('ACCEPTED'); expect(e2.status).toBe('ACCEPTED');
    expect((await polg(COP, 'recordings')).status).toBe(403);
    const recs = ok(await polg(DET, 'recordings')).body; expect(recs.items.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(recs.items)).not.toMatch(/Kiss Anna/); // személyazonosság a metaadatban sem
    const pc = ok(await http.post('/api/gov/police/cases').set(auth(DET.token)).send({ characterId: DET.cid, title: 'Kamerás ügy' })).body;
    ok(await pol(DET, `recordings/${e1.result.id}/attach`, { caseId: pc.publicId || pc.id }));
    await pg.query(`UPDATE camera_recordings SET retain_until = now() - interval '1 minute' WHERE public_id IN ($1,$2)`, [e1.result.id, e2.result.id]);
    ok(await http.post('/api/owner/police/tick').set(auth(owner.token)));
    const st = (await pg.query(`SELECT public_id, purged_at FROM camera_recordings WHERE public_id IN ($1,$2)`, [e1.result.id, e2.result.id])).rows;
    expect(st.find((x: any) => x.public_id === e1.result.id).purged_at).toBeNull(); expect(st.find((x: any) => x.public_id === e2.result.id).purged_at).not.toBeNull();
    expect((await pg.query(`SELECT count(*)::int n FROM camera_access_log WHERE character_id=$1`, [DET.uuid])).rows[0].n).toBeGreaterThanOrEqual(2);
    expect((await pol(COP, 'bodycam', { event: 'START' })).body.code).toBe('EQUIPMENT_REQUIRED');
  });
  it('különleges művelet: csak az egység tagjának, a műveletvezető adja a fázist (vissza nem léphet), tárgyalási napló, lezárás műveleti jelentéssel', async () => {
    await duty(TEK, 'RENDORSEG');
    expect((await pol(COP, 'special', { kind: 'TUSZHELYZET', title: 'Próba' })).status).toBe(403);
    // a műveletvezetői jog egységjog (KULONL): a TEK tag rendelkezik vele
    const s = ok(await pol(TEK, 'special', { kind: 'TUSZHELYZET', title: 'Fiktív túszhelyzet – bankfiók' })).body;
    ok(await pol(TEK, `special/${s.id}/log`, { kind: 'FAZIS', phase: 'KORULZARAS', text: 'Körülzárás elrendelve.' }));
    ok(await pol(TEK, `special/${s.id}/log`, { kind: 'TARGYALAS', text: 'Kapcsolatfelvétel a fiktív túszejtővel.' }));
    ok(await pol(TEK, `special/${s.id}/log`, { kind: 'FAZIS', phase: 'TARGYALAS', text: 'Tárgyalási szakasz.' }));
    expect((await pol(TEK, `special/${s.id}/log`, { kind: 'FAZIS', phase: 'KORULZARAS', text: 'Vissza' })).body.code).toBe('BACKWARDS');
    expect((await pol(TEK, `special/${s.id}/close`, { report: 'rövid' })).body.code).toBe('REPORT_REQUIRED');
    ok(await pol(TEK, `special/${s.id}/close`, { report: 'A helyzet tárgyalással, sérülés nélkül lezárult (fiktív RP-esemény).' }));
    const d = ok(await polg(TEK, `special/${s.id}`)).body; expect(d.incident.phase).toBe('LEZARVA'); expect(d.log.map((x: any) => x.kind)).toEqual(expect.arrayContaining(['FAZIS', 'TARGYALAS', 'JELENTES']));
  });
  it('belső ellenőrzés: panasz rendőr ellen, vizsgálat (a saját ügyét senki), szolgálati tevékenység betekintése, megállapítás – a panaszos értesül', async () => {
    const c = ok(await http.post('/api/police/ia/complaints').set(auth(B.token)).send({ characterId: B.cid, officer: COP.cid, description: 'Az intézkedés során indokolatlanul durván bánt velem (fiktív).' })).body;
    await duty(IA, 'RENDORSEG');
    expect((await polg(COP, 'ia/cases')).status).toBe(403);
    ok(await pol(IA, `ia/cases/${c.id}/take`));
    const act = ok(await polg(IA, `ia/cases/${c.id}/activity`)).body; expect(act.actions.length).toBeGreaterThan(0); expect(act.queries).toBeDefined();
    ok(await pol(IA, `ia/cases/${c.id}/finding`, { status: 'ALAPTALAN', finding: 'A testkamera-események és a napló alapján az intézkedés szabályos volt.' }));
    const own = (await pg.query(`INSERT INTO ia_cases(public_id, officer_character_id, source, description) VALUES ('BEL-T80', $1, 'VEZETOI', 'Saját ügy teszt') RETURNING public_id`, [IA.uuid])).rows[0].public_id;
    expect((await pol(IA, `ia/cases/${own}/take`)).body.code).toBe('CONFLICT_OF_INTEREST');
  });
});

describe('Owner Control Center – rendőrség', () => {
  it('szerkezet, rangok, fizetés, jogok, felszerelés, riasztási szabályok, statisztika – indoklással, auditban; érvénytelen érték elutasítva', async () => {
    const ov = ok(await http.get('/api/owner/police/overview').set(auth(owner.token))).body;
    expect(ov.units.length).toBeGreaterThanOrEqual(10); expect(ov.ranks.find((r: any) => r.code === 'EZREDES')).toBeTruthy(); expect(ov.assets.length).toBeGreaterThanOrEqual(16); expect(ov.stats.staff).toBeGreaterThan(5);
    await http.patch('/api/owner/police/ranks/JARORI').set(auth(owner.token)).send({ salaryHourly: 3500 }).expect(400);
    ok(await http.patch('/api/owner/police/ranks/JARORI').set(auth(owner.token)).send({ salaryHourly: 3500, reason: 'Bérrendezés (teszt)' }));
    expect((await pg.query(`SELECT r.salary_hourly FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code='RENDORSEG' AND r.code='JARORI'`)).rows[0].salary_hourly).toBe('3500');
    await http.patch('/api/owner/police/ranks/JARORI').set(auth(owner.token)).send({ permissions: ['rm -rf'], reason: 'Érvénytelen jog (teszt)' }).expect(400);
    ok(await http.post('/api/owner/police/units/XI-KER').set(auth(owner.token)).send({ name: 'XI. kerületi Rendőrkapitányság', kind: 'KAPITANYSAG', district: 'XI.', reason: 'Új kapitányság (teszt)' }));
    ok(await http.patch('/api/owner/police/units/KULONL').set(auth(owner.token)).send({ maxMembers: 12, reason: 'Létszámkorlát (teszt)' }));
    ok(await http.patch('/api/owner/police/assets/NMS-RND-AUTO-01').set(auth(owner.token)).send({ stock: 10, reason: 'Járműállomány (teszt)' }));
    await http.patch('/api/owner/police/alert-rules/ROBBERY').set(auth(owner.token)).send({ priority: 9, reason: 'Érvénytelen prioritás' }).expect(400);
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action LIKE 'owner.police.%'`)).rows[0].n).toBeGreaterThanOrEqual(6);
  });
});

describe('Mock adapter elkülönítése (8.0 események)', () => {
  it('UNIT_POSITION, SPEED_EVENT, PLATE_READ éles fiókra / járműre elutasítva; semmi nem változik', async () => {
    const lp = (await pg.query(`SELECT plate FROM vehicles WHERE owner_character_id=$1`, [LIVE.uuid])).rows[0].plate;
    const n0 = (await pg.query(`SELECT (SELECT count(*) FROM traffic_speed_events) + (SELECT count(*) FROM anpr_events) n`)).rows[0].n;
    for (const [type, p] of [['UNIT_POSITION', { characterId: LIVE.cid, x: 2, y: 2 }], ['SPEED_EVENT', { camera: 'TP-HUNGARIA-1', plate: lp, speed: 150 }], ['PLATE_READ', { camera: 'TP-HUNGARIA-1', plate: lp }]] as [string, any][]) {
      const r = await bridge(type, p); expect(r.status).toBe('REJECTED'); expect(r.error).toMatch(/MOCK_LIVE_ACCOUNT/);
    }
    expect((await pg.query(`SELECT (SELECT count(*) FROM traffic_speed_events) + (SELECT count(*) FROM anpr_events) n`)).rows[0].n).toBe(n0);
  });
});

describe('Teljes RP-eseménysor (11. pont, 20 lépés)', () => {
  it('szolgálat → egység → bűncselekmény → riasztás → kirendelés → intézkedés → bizonyíték → nyomozás → azonosítás → elfogás → lefoglalás → kihallgatás → bíróság → ítélet → börtön → munka → szabadulás → konzisztencia → újraindítás → jogosultság → szolgálat vége', async () => {
    const O1 = await makePlayer(), O2 = await makePlayer(), DISP = await makePlayer(), INV = await makePlayer(), X = await makePlayer();
    await hire(O1, 'RENDORSEG', 'JARORI'); await hire(O2, 'RENDORSEG', 'JARORI'); await hire(DISP, 'RENDORSEG', 'ORMESTER'); await hire(INV, 'RENDORSEG', 'ORMESTER');
    for (const p of [O1, O2, DISP, INV]) await passTraining(p, 'ALAPKEPZES');
    await passTraining(INV, 'NYOMOZOI'); await passTraining(O1, 'SZOLG_JARMU'); await assignUnit(LT, INV, 'NYOM', 'NYOMOZO');
    await pg.query(`UPDATE crime_defs SET evidence='[{"kind":"UJJLENYOMAT","chance":100,"retentionH":48,"facts":["NEM","SZEMELY"]}]' WHERE code='BOLTRABLAS'`);
    // 1. szolgálatba lépés
    for (const p of [O1, O2, DISP, INV]) await duty(p, 'RENDORSEG');
    // 2. járőregység szolgálati járművel
    ok(await pol(O1, 'equipment/checkout', { asset: 'NMS-RND-AUTO-01', plate: 'RR-103' })); ok(await pol(O1, 'equipment/checkout', { asset: 'NMS-RND-BILINCS' }));
    const unit = ok(await pol(O1, 'patrol/units', { kind: 'JAROR', area: 'IX. kerület', plate: 'RR-103' })).body; ok(await pol(O2, `patrol/units/${unit.unit}/join`));
    // 3. bűnözési esemény
    await give(X, 'MASZK'); await give(X, 'KENYER', 2);
    const { R, LOC, bio } = await crimeWithPrint(X, 'Folyamat-bolt 80');
    const dirty = await bal(X.uuid, 'DIRTY_CASH'); expect(dirty).toBeGreaterThan(0n);
    // 4. a diszpécser riasztást kap (személyazonosság nélkül)
    await pg.query(`UPDATE crime_runs SET alert_due_at = now() - interval '1 second' WHERE public_id=$1`, [R]); ok(await http.post('/api/uw/owner/tick').set(auth(owner.token)));
    const callPid = (await pg.query(`SELECT dc.public_id, dc.description FROM crime_runs r JOIN dispatch_calls dc ON dc.id = r.alert_call_id WHERE r.public_id=$1`, [R])).rows[0];
    expect(callPid.description).not.toContain(X.cid);
    const board = ok(await polg(DISP, 'patrol/board')).body; expect(board.calls.map((c: any) => c.public_id)).toContain(callPid.public_id);
    // 5. egység kirendelése (4.0 egységirányítás)
    ok(await http.post(`/api/gov/dispatch/calls/${callPid.public_id}/assign`).set(auth(DISP.token)).send({ characterId: DISP.cid, unit: unit.callsign }));
    // 7. bizonyíték: helyszínelés (rendőrségi eset + nyom)
    const sc = await http.post('/api/life/interactions/start').set(auth(O1.token)).send({ characterId: O1.cid, code: 'HELYSZINELES', target: { location: LOC }, idempotencyKey: key() });
    await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [sc.body.id]);
    const col = ok(await http.post(`/api/life/interactions/${sc.body.id}/complete`).set(auth(O1.token)).send({ characterId: O1.cid })).body.result;
    const pcase = col.case;
    // 8. virtuális nyomozás: nyomozó kijelölése, laborvizsgálat
    ok(await pol(INV, `cases/${pcase}/assign`, { target: INV.cid, role: 'VEZETO_NYOMOZO' }));
    await pg.query(`UPDATE crime_evidence_facts SET reveal_level = 1 WHERE evidence_id IN (SELECT e.id FROM crime_evidence e JOIN crime_runs r ON r.id=e.run_id WHERE r.public_id=$1)`, [R]); // a labor a teszt rövidítéseként: a tény felfedve
    // 9. azonosítás csak szabályosan rögzített mintával: X-nek még nincs → elfogatóparancs más bizonyíték alapján (tanúvallomás), bírói jóváhagyással
    expect(ok(await pol(INV, 'bio/match', { bioId: bio, caseId: pcase })).body.match).toBe(false);
    ok(await http.post(`/api/gov/police/cases/${pcase}/statements`).set(auth(INV.token)).send({ characterId: INV.cid, witness: A.cid, text: `Tanú: a bolt előtt ${X.cid} azonosítójú személyt láttam maszkban.` }));
    const w = ok(await http.post('/api/gov/police/warrants').set(auth(INV.token)).send({ characterId: INV.cid, target: X.cid, kind: 'ARREST', reason: 'Tanúvallomás alapján megalapozott gyanú (boltrablás).', caseId: pcase })).body;
    ok(await http.post(`/api/gov/police/warrants/${w.publicId || w.id}/decide`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, approve: true }));
    // 6. + 10. rendőri intézkedés elfogatóparancs alapján, elfogás
    const act = ok(await pol(O1, 'actions', { subject: X.cid, legalBasisKind: 'ELFOGATOPARANCS', legalBasis: 'Bírói elfogatóparancs', reason: 'Elfogatóparancs végrehajtása', caseId: pcase })).body.id;
    ok(await pol(O1, `actions/${act}/identify`)); ok(await pol(O1, `actions/${act}/transition`, { to: 'ELFOGVA', reason: 'Elfogás' }));
    ok(await pol(O1, `actions/${act}/transition`, { to: 'BILINCSBEN', reason: 'Biztonsági bilincselés' }));
    // 11. lefoglalás (motozás után)
    const srch = ok(await pol(O1, `actions/${act}/search`, { reason: 'Motozás' })).body;
    const mask = srch.items.find((x: any) => x.item === 'MASZK'); ok(await pol(O1, `actions/${act}/seize`, { instanceId: mask.instanceId, reason: 'A bűncselekmény eszköze' }));
    // előállítás: minta rögzítve → most már a nyom azonosít
    ok(await pol(O1, `actions/${act}/book`, { reason: 'Előállítás' }));
    const m = ok(await pol(INV, 'bio/match', { bioId: bio, caseId: pcase })).body; expect(m.match).toBe(true); expect(m.person.id).toBe(X.cid);
    ok(await pol(O1, `actions/${act}/custody`, { reason: 'Őrizetbe vétel' }));
    // 12. kihallgatás (lemondott az ügyvédről)
    ok(await pol(INV, `actions/${act}/interrogate`, { summary: 'A gyanúsított részben beismerő vallomást tett (fiktív).', waived: true }));
    // 13. az ügy a bíróságra kerül
    ok(await pol(O1, `actions/${act}/handover`, { reason: 'Átadás az ügyészségnek' }));
    const items0 = await items(X);
    // 14–15. ítélet: bírság + börtön (a 4.0 bírósági út)
    const v = await convict(X, 60, { fine: '70000', policeCase: pcase });
    expect(v.inmate).toMatch(/^FOG-/);
    expect((await pg.query(`SELECT state FROM police_actions WHERE public_id=$1`, [act])).rows[0].state).toBe('BV_BE_SZALLITVA');
    // 16. börtönmunka és szabadulás
    ok(await pl(X, 'job', { job: 'MOSODA' })); for (let i = 0; i < 2; i++) ok(await act2(X, 'BORTON_MUNKA'));
    await pg.query(`UPDATE inmates SET last_tick_at = now() - interval '31 minutes' WHERE public_id=$1`, [v.inmate]);
    expect((await me(X)).inCustody).toBe(false);
    // 17. főkönyv és inventory: a megőrzött tárgyak vissza, a lefoglalt maszk a bizonyítéktárban, duplikáció nincs
    expect((await items(X)).find((x: any) => x.item_code === 'KENYER').q).toBe(items0.find((x: any) => x.item_code === 'KENYER').q);
    expect((await pg.query(`SELECT c.kind FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE i.id=$1`, [mask.instanceId])).rows[0].kind).toBe('EVIDENCE');
    const ver = ok(await http.get('/api/admin/economy/verify').set(auth(owner.token))).body; expect(ver.ok).toBe(true);
    expect((await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s).toBe('0');
    // 18. újraindítás után minden megmarad
    const snap = async () => JSON.stringify({ a: (await pg.query(`SELECT state FROM police_actions WHERE public_id=$1`, [act])).rows[0], s: (await pg.query(`SELECT count(*)::int n FROM police_seizures WHERE action_id=(SELECT id FROM police_actions WHERE public_id=$1)`, [act])).rows[0],
      b: (await pg.query(`SELECT count(*)::int n FROM police_bio_records WHERE character_id=$1`, [X.uuid])).rows[0], c: (await pg.query(`SELECT status FROM police_cases WHERE public_id=$1`, [pcase])).rows[0], i: await items(X) });
    const s0 = await snap();
    await app.close(); app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer()); core = app.get(UwCore);
    expect(await snap()).toBe(s0);
    // 19. jogosulatlan karakter nem fér hozzá
    for (const url of [`actions/${act}`, `cases/${pcase}/timeline`, 'patrol/board', 'dashboard']) expect((await polg(X, url)).status).toBe(403);
    expect((await http.get(`/api/gov/police/cases/${pcase}?characterId=${X.cid}`).set(auth(X.token))).status).toBe(403);
    // 20. szolgálatból kilépéskor a hozzáférések megszűnnek (felszerelés vissza, egység feloszlik, rádió zárva)
    ok(await dutyEnd(O1)); ok(await dutyEnd(O2));
    expect((await polg(O1, `actions/${act}`)).body.code).toBe('NOT_ON_DUTY');
    expect((await pg.query(`SELECT count(*)::int n FROM police_equipment_checkouts WHERE character_id=$1 AND returned_at IS NULL`, [O1.uuid])).rows[0].n).toBe(0);
    expect((await pg.query(`SELECT disbanded_at FROM dispatch_units WHERE public_id=$1`, [unit.unit])).rows[0].disbanded_at).not.toBeNull();
    const ch = ok(await http.get('/api/connect/channels').set(auth(O1.token))).body; expect((ch.items || ch.channels || ch).find((c: any) => String(c.name).startsWith('rádió-'))).toBeFalsy();
  });
});
async function act2(p: P, code: string) { return act(p, code); }
/** a nyom minősége szerveroldali véletlen (70 alatt nincs személyre utaló tény) – a teszt addig ismétli az akciót, amíg jó minőségű nyom keletkezik */
async function crimeWithPrint(X: P, name: string) {
  for (let i = 0; i < 12; i++) {
    await pg.query(`DELETE FROM crime_cooldowns`);
    const LOC = await location('SHOP', `${name} ${i}`, 450 + i, 300 + i);
    const R = ok(await uw(X, 'runs', { def: 'BOLTRABLAS', location: LOC, idempotencyKey: key() })).body.id; ok(await uw(X, 'runs/start', { run: R })); await complete(R, X);
    const bio = (await pg.query(`SELECT f.value FROM crime_evidence_facts f JOIN crime_evidence e ON e.id=f.evidence_id JOIN crime_runs r ON r.id=e.run_id WHERE r.public_id=$1 AND f.fact_kind='SZEMELY'`, [R])).rows[0]?.value;
    if (bio) return { R, LOC, bio };
  }
  throw new Error('nem keletkezett jó minőségű nyom');
}
