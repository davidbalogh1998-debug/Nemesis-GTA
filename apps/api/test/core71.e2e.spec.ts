/**
 * CORE 7.1 – UNDERWORLD Completion & Validation: valódi PostgreSQL + Redis + HTTP ellen.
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

let A: P, B: P, C: P, D: P, E: P, LIVE: P, COP: P, COP2: P, PROS: P, JUDGE: P, GUARD: P, WARDEN: P, LAWYER: P, I1: P, I2: P, I3: P;
let SHOP = '';
beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer());
  core = app.get(UwCore);
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner71' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner71'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner71', password: o.password }).expect(200);
  owner = { token: l.body.accessToken, id: (await http.get('/api/auth/me').set(auth(l.body.accessToken))).body.id };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '100000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-071' }).expect(200);
  // CORE 7.2: a karakterenkénti keret alapból automatikus (referenciabér × 150%); ez a csomag a 7.1-es kézi keretet teszteli → kézi mód
  for (const [k, v] of [['crime_newbie_min_age_h', 0], ['crime_victim_protect_h', 0], ['prison_routine_enforced', 0], ['org_found_min_rep', 0], ['crime_char_cap_auto', 0]] as [string, number][]) await setS(k, v);
  [A, B, C, D, E, COP, COP2, PROS, JUDGE, GUARD, WARDEN, LAWYER, I1, I2, I3] = await Promise.all([...Array(15)].map(() => makePlayer()));
  LIVE = await makePlayer(false);
  await hire(COP, 'RENDORSEG', 'JARORI'); await hire(COP2, 'RENDORSEG', 'JARORI'); await hire(PROS, 'UGYESZSEG', 'UGYESZ'); await hire(JUDGE, 'BIROSAG', 'BIRO');
  await hire(GUARD, 'BV', 'OR'); await hire(WARDEN, 'BV', 'PARANCSNOK');
  for (const [p, i] of [[COP, 'RENDORSEG'], [COP2, 'RENDORSEG'], [GUARD, 'BV'], [WARDEN, 'BV']] as [P, string][]) await duty(p, i);
  const c = await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'CORE 7.1 mock', mode: 'MOCK', reason: 'CORE 7.1 teszt' }).expect(200);
  bridgeKey = c.body.keyId; bridgeSecret = c.body.secret;
  SHOP = await location('SHOP', 'Hétegy kisbolt', 300, 300);
}, 300000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('Börtönélet (Prison Life)', () => {
  let IN1 = '';
  it('befogadás bírósági ítélet alapján: a tárgyak megőrzésbe, a tiltott tárgy a bizonyítéktárba; a viselt ruha marad; idővonal', async () => {
    await give(I1, 'KENYER', 2); await give(I1, 'MASZK', 1);
    const before = await items(I1);
    const v = await convict(I1, 120, { parole: 60, defense: LAWYER.cid }); IN1 = v.inmate; expect(IN1).toMatch(/^FOG-/);
    expect(await items(I1)).toHaveLength(0);
    const inm = (await pg.query(`SELECT * FROM inmates WHERE public_id=$1`, [IN1])).rows[0];
    const stored = (await pg.query(`SELECT item_code, sum(quantity)::int q FROM item_instances WHERE container_id=$1 GROUP BY 1 ORDER BY 1`, [inm.property_container_id])).rows;
    expect(stored).toEqual(before.filter((x: any) => x.item_code !== 'MASZK'));
    expect((await pg.query(`SELECT count(*)::int n FROM item_events WHERE kind='CONFISCATE' AND idempotency_key LIKE $1`, [`prison-seize:${inm.id}:%`])).rows[0].n).toBe(1);
    const m = await me(I1); expect(m.inCustody).toBe(true); expect(m.inmate.sentence).toBe(120); expect(m.timeline.map((x: any) => x.kind)).toContain('ADMIT');
    expect(m.property.length).toBeGreaterThan(0);
  });
  it('munkakör, börtönmunka (szerveroldali időtartam), beszámítás, bér az intézmény költségvetéséből (fedezet nélkül nincs pénzteremtés), képesség, napi keret', async () => {
    expect((await act(I1, 'BORTON_MUNKA')).body.code).toBe('NO_JOB');
    await pg.query(`UPDATE inmates SET conduct=40 WHERE public_id=$1`, [IN1]);
    expect((await pl(I1, 'job', { job: 'MUHELY' }).expect(403)).body.code).toBe('CONDUCT');
    ok(await pl(I1, 'job', { job: 'KONYHA' }));
    const chk0 = await bal(I1.uuid, 'CHECKING');
    const w1 = ok(await act(I1, 'BORTON_MUNKA')).body; const r1 = w1.result || w1;
    expect(r1.creditMinutes).toBe(15); expect(r1.wage).toBe('0'); expect(r1.wageNote).toMatch(/fedezet/);
    expect(await bal(I1.uuid, 'CHECKING')).toBe(chk0);
    // az intézmény költségvetéséből (állami költségvetési utalás után) fizet
    ok(await http.post('/api/owner/state/institutions/BV/budget').set(auth(owner.token)).send({ amount: '1000000', idempotencyKey: key(), reason: 'BV költségvetés (teszt)' }));
    const r2 = (ok(await act(I1, 'BORTON_MUNKA')).body).result;
    expect(r2.wage).toBe('300'); expect((await bal(I1.uuid, 'CHECKING')) - chk0).toBe(300n);
    expect((await pg.query(`SELECT count(*)::int n FROM uw_emissions WHERE source='PRISON_WAGE' AND character_id=$1`, [I1.uuid])).rows[0].n).toBe(1);
    const m = await me(I1); expect(m.inmate.workCredit).toBe(30);
    expect((await pg.query(`SELECT xp FROM character_skills WHERE character_id=$1 AND skill_code='FOZES'`, [I1.uuid])).rows[0]?.xp || 0).toBeGreaterThan(0);
    await setS('prison_work_daily_max_min', 60);
    expect((await act(I1, 'BORTON_MUNKA')).body.code).toBe('DAILY_LIMIT');
    await setS('prison_work_daily_max_min', 240);
    // jelenlét-követelmény: a műszak csak játékbeli jelenléttel (Game Bridge) indulhat
    await setS('prison_work_requires_presence', 1);
    expect((await act(I1, 'BORTON_MUNKA')).body.code).toBe('NOT_IN_GAME');
    await setS('prison_work_requires_presence', 0);
  });
  it('napi rutin: a tevékenység csak a megfelelő idősávban; étkezés sávonként egyszer (szükséglet javul); pihenés, edzés napi kerettel', async () => {
    await setS('prison_routine_enforced', 1);
    await pg.query(`UPDATE prison_routine SET activities = ARRAY['PIHENES']`);
    expect((await act(I1, 'BORTON_ETKEZES')).body.code).toBe('ROUTINE');
    await pg.query(`UPDATE prison_routine SET activities = ARRAY['ETKEZES','MUNKA','PROGRAM','EDZES','LATOGATAS','BOLT','PIHENES']`);
    await pg.query(`UPDATE character_vitals SET hunger = 30, thirst = 30 WHERE character_id=$1`, [I1.uuid]).catch(() => null);
    const e = ok(await act(I1, 'BORTON_ETKEZES')).body.result; expect(e.vitals.hunger).toBeGreaterThan(30);
    expect((await act(I1, 'BORTON_ETKEZES')).body.code).toBe('ALREADY_DONE');
    ok(await act(I1, 'BORTON_PIHENES'));
    await setS('prison_training_daily_max', 1);
    ok(await act(I1, 'BORTON_EDZES')); expect((await act(I1, 'BORTON_EDZES')).body.code).toBe('DAILY_LIMIT');
    await setS('prison_routine_enforced', 0);
  });
  it('rehabilitációs program: jelentkezés, napi egy foglalkozás, teljesítéskor jóváírás; börtönbolt napi kerettel a főkönyvön', async () => {
    await http.patch('/api/prison-life/owner/programs/PENZUGYI_ISMERETEK').set(auth(owner.token)).send({ sessionsRequired: 2, creditMinutes: 20, reason: 'Teszt: rövidebb program' }).expect(200);
    expect((await act(I1, 'BORTON_PROGRAM', { program: 'PENZUGYI_ISMERETEK' })).body.code).toBe('NOT_ENROLLED');
    ok(await pl(I1, 'programs/enroll', { program: 'PENZUGYI_ISMERETEK' }));
    ok(await act(I1, 'BORTON_PROGRAM', { program: 'PENZUGYI_ISMERETEK' }));
    expect((await act(I1, 'BORTON_PROGRAM', { program: 'PENZUGYI_ISMERETEK' })).body.code).toBe('DAILY_LIMIT');
    await pg.query(`UPDATE prison_program_enrollments SET last_session_day = current_date - 1 WHERE program_code='PENZUGYI_ISMERETEK'`);
    const r = ok(await act(I1, 'BORTON_PROGRAM', { program: 'PENZUGYI_ISMERETEK' })).body.result; expect(r.completed).toBe(true);
    expect((await me(I1)).inmate.rehabCredit).toBe(20);
    // bolt
    const c0 = await bal(I1.uuid, 'CHECKING');
    const b = ok(await pl(I1, 'shop/buy', { item: 'KAVE', quantity: 2, idempotencyKey: 'shop-k-1' })).body; expect(b.total).toBe('800');
    expect(ok(await pl(I1, 'shop/buy', { item: 'KAVE', quantity: 2, idempotencyKey: 'shop-k-1' })).body.replayed).toBe(true);
    expect(c0 - (await bal(I1.uuid, 'CHECKING'))).toBe(800n);
    expect((await pl(I1, 'shop/buy', { item: 'KAVE', quantity: 2, idempotencyKey: key() }).expect(409)).body.code).toBe('DAILY_LIMIT');
    await setS('prison_commissary_daily_cap', 1000);
    expect((await pl(I1, 'shop/buy', { item: 'SZENDVICS', quantity: 1, idempotencyKey: key() }).expect(409)).body.code).toBe('DAILY_CAP');
    await setS('prison_commissary_daily_cap', 5000);
  });
  it('fegyelmi: őr rögzíti (meghosszabbítás, magatartás, kiváltság-felfüggesztés), a fogvatartott saját magát nem; intézetvezető megsemmisítheti; az őr nem olvashatja az ügyvédi levelezést', async () => {
    await http.post(`/api/prison-life/inmates/${IN1}/discipline`).set(auth(I2.token)).send({ characterId: I2.cid, kind: 'RENDBONTAS', severity: 2, description: 'Hangoskodás a takarodó után.', addedMinutes: 30 }).expect(403);
    const d = ok(await http.post(`/api/prison-life/inmates/${IN1}/discipline`).set(auth(GUARD.token)).send({ characterId: GUARD.cid, kind: 'RENDBONTAS', severity: 2, description: 'Hangoskodás a takarodó után.', addedMinutes: 999, privilegesDays: 1 })).body;
    expect(d.addedMinutes).toBe(120); // a tulajdonosi felső határ
    let m = await me(I1); expect(m.inmate.disciplineAdded).toBe(120); expect(m.shop.allowed).toBe(false);
    expect((await pl(I1, 'shop/buy', { item: 'VIZ', quantity: 1, idempotencyKey: key() }).expect(403)).body.code).toBe('PRIVILEGES_SUSPENDED');
    await http.post(`/api/prison-life/discipline/${d.id}/annul`).set(auth(GUARD.token)).send({ characterId: GUARD.cid, reason: 'Tévesen rögzített esemény.' }).expect(403);
    ok(await http.post(`/api/prison-life/discipline/${d.id}/annul`).set(auth(WARDEN.token)).send({ characterId: WARDEN.cid, reason: 'Tévesen rögzített esemény.' }));
    m = await me(I1); expect(m.inmate.disciplineAdded).toBe(0);
    const file = ok(await http.get(`/api/prison-life/inmates/${IN1}?characterId=${GUARD.cid}`).set(auth(GUARD.token))).body;
    expect(file.timeline.map((x: any) => x.kind)).toEqual(expect.arrayContaining(['DISCIPLINE', 'DISCIPLINE_ANNULLED', 'WORK', 'REHAB']));
    // ügyvédi kapcsolattartás: csak a jóváhagyott ügyvéd / kijelölt védő; privilegizált
    await http.post('/api/prison-life/lawyer').set(auth(COP2.token)).send({ characterId: COP2.cid, to: I1.cid, body: 'Jó napot, a védője vagyok.' }).expect(403); // nem kijelölt védő
    ok(await http.post('/api/prison-life/lawyer').set(auth(LAWYER.token)).send({ characterId: LAWYER.cid, to: I1.cid, body: 'Jó napot, a védője vagyok.' }));
    ok(await http.post('/api/prison-life/lawyer').set(auth(I1.token)).send({ characterId: I1.cid, to: LAWYER.cid, body: 'Köszönöm, várom a látogatást.' }));
    expect(ok(await http.get(`/api/prison-life/lawyer?characterId=${I1.cid}&with=${LAWYER.cid}`).set(auth(I1.token))).body.items).toHaveLength(2);
    await http.get(`/api/prison-life/lawyer?characterId=${GUARD.cid}&with=${I1.cid}`).set(auth(GUARD.token)).expect(404);
    expect(JSON.stringify(file)).not.toMatch(/védője vagyok/);
  });
  it('időszámítás szerveroldalon: kliens nem küldhet időt; REAL módban a kijelentkezés nem állítja meg, ONLINE módban csak a játékban töltött idő számít; ismételt frissítés nem számol duplán; jó magaviselet', async () => {
    await setS('prison_good_conduct_pct', 10);
    const base = (await me(I1)).inmate.served;
    await pg.query(`UPDATE inmates SET last_tick_at = last_tick_at - interval '20 minutes', conduct = 80 WHERE public_id=$1`, [IN1]);
    // kijelentkezés (jelenlét offline) – REAL módban ettől függetlenül telik
    await bridge('CHARACTER_STATE', { characterId: I1.cid, online: false });
    const a = await me(I1); expect(a.inmate.served - base).toBeGreaterThanOrEqual(20);
    const b = await me(I1); expect(b.inmate.served).toBe(a.inmate.served); // azonnali újrafrissítés nem ad hozzá
    expect(a.inmate.goodConduct).toBeGreaterThanOrEqual(2);
    // a kliens által küldött „eltelt idő” / jövőbeli időbélyeg hatástalan
    await http.get(`/api/prison-life/me?characterId=${I1.cid}&served=9999&now=2099-01-01`).set(auth(I1.token)).expect(200);
    await bridge('CHARACTER_STATE', { characterId: I1.cid, online: true, at: '2099-01-01T00:00:00Z' });
    expect((await me(I1)).inmate.served).toBe(a.inmate.served);
    // ONLINE mód: offline időszak nem számít
    await pg.query(`UPDATE inmates SET time_mode='ONLINE' WHERE public_id=$1`, [IN1]);
    await bridge('CHARACTER_STATE', { characterId: I1.cid, online: false });
    const s0 = (await me(I1)).inmate.served;
    await pg.query(`UPDATE inmates SET last_tick_at = last_tick_at - interval '30 minutes' WHERE public_id=$1`, [IN1]);
    expect((await me(I1)).inmate.served).toBe(s0);
    await pg.query(`UPDATE inmates SET time_mode='REAL' WHERE public_id=$1`, [IN1]);
  });
  it('feltételes szabadság (jogosultság után), a tárgyak visszajárnak; visszavonás → a hátralévő idő újra letöltendő; szabadulás után visszailleszkedési program', async () => {
    const pre = (await me(I1)).inmate;
    if (!pre.paroleEligible) await pg.query(`UPDATE inmates SET served_minutes = 60 WHERE public_id=$1`, [IN1]);
    ok(await http.post(`/api/gov/prison/inmates/${IN1}/parole`).set(auth(WARDEN.token)).send({ characterId: WARDEN.cid, note: 'Jó magaviselet, munka, program.' }));
    const p = (await pg.query(`SELECT status, parole_until FROM inmates WHERE public_id=$1`, [IN1])).rows[0];
    expect(p.status).toBe('PAROLED'); expect(new Date(p.parole_until).getTime()).toBeGreaterThan(Date.now());
    expect((await items(I1)).map((x: any) => x.item_code)).toEqual(expect.arrayContaining(['KENYER', 'KAVE']));
    expect((await me(I1)).reintegration.status).toBe('ACTIVE');
    ok(await http.post(`/api/prison-life/inmates/${IN1}/revoke-parole`).set(auth(WARDEN.token)).send({ characterId: WARDEN.cid, reason: 'A feltételek megszegése (fiktív).' }));
    const n = (await pg.query(`SELECT public_id, sentence_minutes FROM inmates WHERE character_id=$1 AND status='IN_CUSTODY'`, [I1.uuid])).rows[0];
    expect(n.sentence_minutes).toBeGreaterThan(0); expect(await items(I1)).toHaveLength(0);
    // letöltés → szabadulás (szerveroldali ütem), tárgyak vissza
    await pg.query(`UPDATE inmates SET last_tick_at = now() - make_interval(mins => sentence_minutes + 1) WHERE public_id=$1`, [n.public_id]);
    ok(await http.post('/api/prison-life/owner/tick').set(auth(owner.token)));
    expect((await pg.query(`SELECT status FROM inmates WHERE public_id=$1`, [n.public_id])).rows[0].status).toBe('RELEASED');
    expect((await items(I1)).length).toBeGreaterThan(0);
  });
  it('visszailleszkedés (munka + lakhatás + nincs új ítélet) és mentesítés: a várakozási idő előtt nem, utána igen; a sikeres program felezi az időt', async () => {
    let m = await me(I1); expect(m.record.active).toBeGreaterThan(0);
    expect((await pl(I1, 'record/expunge').expect(409)).body.code).toBe('NOT_ELIGIBLE');
    // munka (aktív munkaszerződés) és lakhatás (saját ingatlan) – a teszt a meglévő rendszerek rekordjait közvetlenül hozza létre
    await pg.query(`INSERT INTO employment_contracts(public_id, job_code, character_id, pay_type, rate) VALUES ('MSZ-T71', 'ELADO', $1, 'HOURLY', 1900)`, [I1.uuid]);
    const locUuid = (await pg.query(`SELECT id FROM map_locations WHERE public_id=$1`, [SHOP])).rows[0].id;
    await pg.query(`INSERT INTO properties(public_id, location_id, kind, list_price, owner_character_id) VALUES ('ING-T71', $1, 'APARTMENT', 1000000, $2)`, [locUuid, I1.uuid]);
    // a program ideje még nem telt le → folyamatban; utána teljesítve
    expect((await me(I1)).reintegration.checklist).toEqual({ munka: true, lakhatas: true, nincsUjItelet: true });
    expect((await me(I1)).reintegration.status).toBe('ACTIVE');
    await pg.query(`UPDATE reintegration_programs SET ends_at = now() - interval '1 minute' WHERE character_id=$1 AND status='ACTIVE'`, [I1.uuid]);
    m = await me(I1); expect(m.reintegration.status).toBe('COMPLETED');
    // várakozási idő 10 nap; sikeres programmal felezve (5) → 4 napos bejegyzés még nem, 6 napos már mentesíthető
    await setS('criminal_record_expunge_days', 10);
    await pg.query(`UPDATE criminal_records SET created_at = now() - interval '4 days' WHERE character_id=$1`, [I1.uuid]);
    expect((await pl(I1, 'record/expunge').expect(409)).body.code).toBe('NOT_ELIGIBLE');
    await pg.query(`UPDATE criminal_records SET created_at = now() - interval '6 days' WHERE character_id=$1`, [I1.uuid]);
    ok(await pl(I1, 'record/expunge'));
    m = await me(I1); expect(m.record.active).toBe(0); expect(m.record.items.every((x: any) => x.expunged_at)).toBe(true);
    // a mentesített bejegyzés nem számít a tiszta előélet vizsgálatánál (meglévő 4.0 ellenőrzés)
    expect((await pg.query(`SELECT count(*)::int n FROM criminal_records WHERE character_id=$1 AND expunged_at IS NULL`, [I1.uuid])).rows[0].n).toBe(0);
  });
  it('a modul kikapcsolása nem tart bent senkit és nem okoz tárgyvesztést: az idő telik, a szabadulás és a tárgyak visszaadása megtörténik; a tevékenységek MODULE_DISABLED', async () => {
    await give(I2, 'ALMA', 3);
    const v = await convict(I2, 30);
    ok(await http.post('/api/owner/life/modules/prison.life/status').set(auth(owner.token)).send({ status: 'DISABLED', reason: 'Kikapcsolási próba (teszt)' }));
    expect((await pl(I2, 'job', { job: 'KONYHA' }).expect(409)).body.code).toBe('MODULE_DISABLED');
    expect((await act(I2, 'BORTON_ETKEZES')).body.code).toBe('MODULE_DISABLED');
    expect((await pl(I2, 'shop/buy', { item: 'VIZ', quantity: 1, idempotencyKey: key() }).expect(409)).body.code).toBe('MODULE_DISABLED');
    await pg.query(`UPDATE inmates SET last_tick_at = now() - interval '40 minutes' WHERE public_id=$1`, [v.inmate]);
    expect((await me(I2)).inCustody).toBe(false);
    expect((await items(I2)).find((x: any) => x.item_code === 'ALMA').q).toBe(3);
    ok(await http.post('/api/owner/life/modules/prison.life/status').set(auth(owner.token)).send({ status: 'ACTIVE', reason: 'Visszakapcsolás (teszt)' }));
  });
});

describe('Gazdasági és RP-egyensúly', () => {
  it('kezdővédelem (résztvevőként és áldozatként), saját alt nem célpont, egy felhasználó két karaktere nem lehet egy eseményben', async () => {
    await setS('crime_newbie_min_age_h', 24);
    const N = await makePlayer(); await give(N, 'MASZK');
    expect((await uw(N, 'runs', { def: 'BOLTRABLAS', location: SHOP, idempotencyKey: key() }).expect(403)).body.code).toBe('NEWBIE_PROTECTION');
    await setS('crime_newbie_min_age_h', 0);
    // áldozatvédelem és alt-tilalom járműlopásnál
    ok(await http.post('/api/vehicles/buy').set(auth(E.token)).send({ characterId: E.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() }));
    const plate = (await pg.query(`SELECT plate FROM vehicles WHERE owner_character_id=$1`, [E.uuid])).rows[0].plate;
    await give(D, 'ALVILAGI_SZERSZAMKESZLET');
    await setS('crime_victim_protect_h', 72);
    expect((await uw(D, 'runs', { def: 'AUTOLOPAS', target: plate, idempotencyKey: key() }).expect(403)).body.code).toBe('VICTIM_PROTECTED');
    await setS('crime_victim_protect_h', 0);
    const E2 = await makePlayer(true, E); await give(E2, 'ALVILAGI_SZERSZAMKESZLET');
    expect((await uw(E2, 'runs', { def: 'AUTOLOPAS', target: plate, idempotencyKey: key() }).expect(403)).body.code).toBe('OWN_ALT');
    // ugyanaz a felhasználó két karakterrel egy eseményben
    ok(await uw(D, 'groups', { kind: 'GANG', name: 'Egyensúly Banda', tag: 'EGY', idempotencyKey: key() }));
    const g = ok(await uwg(D, 'groups')).body.items[0].id;
    const D2 = await makePlayer(true, D);
    const inv = ok(await uw(D, 'groups/invite', { group: g, target: D2.cid })).body.invite; ok(await uw(D2, 'groups/invite/respond', { invite: inv, accept: true }));
    await give(D, 'MASZK');
    const R = ok(await uw(D, 'runs', { def: 'BOLTRABLAS', location: SHOP, group: g, idempotencyKey: key() })).body.id;
    expect((await uw(D2, 'runs/join', { run: R }).expect(403)).body.code).toBe('SAME_USER');
    ok(await uw(D, 'runs/leave', { run: R }));
  });
  it('rendőri létszám szerinti szorzó és ismétlési jutalomcsökkenés a szerveroldali jutalomban; ismétléskor hosszabb várakozás', async () => {
    await setS('crime_police_base_pct', 60); await setS('crime_police_step_pct', 10); await setS('crime_repeat_decay_pct', 20);
    await give(A, 'MASZK');
    const R1 = ok(await uw(A, 'runs', { def: 'BOLTRABLAS', location: SHOP, idempotencyKey: key() })).body.id;
    ok(await uw(A, 'runs/start', { run: R1 }));
    const r1 = await complete(R1, A);
    const pol = Number((await pg.query(`SELECT count(*)::int n FROM duty_sessions d JOIN institutions i ON i.id=d.institution_id WHERE d.ended_at IS NULL AND i.type='POLICE'`)).rows[0].n);
    expect(r1.outcome.multipliers.policePct).toBe(Math.min(100, 60 + 10 * pol)); expect(r1.outcome.multipliers.repeatPct).toBe(100);
    const cd1 = new Date((await pg.query(`SELECT until FROM crime_cooldowns WHERE scope='CHARACTER' AND ref=$1 AND def_code='BOLTRABLAS'`, [A.uuid])).rows[0].until).getTime() - Date.now();
    await pg.query(`DELETE FROM crime_cooldowns`);
    const R2 = ok(await uw(A, 'runs', { def: 'BOLTRABLAS', location: SHOP, idempotencyKey: key() })).body.id;
    ok(await uw(A, 'runs/start', { run: R2 }));
    const r2 = await complete(R2, A);
    expect(r2.outcome.multipliers.repeatPct).toBe(80);
    const cd2 = new Date((await pg.query(`SELECT until FROM crime_cooldowns WHERE scope='CHARACTER' AND ref=$1 AND def_code='BOLTRABLAS'`, [A.uuid])).rows[0].until).getTime() - Date.now();
    expect(cd2).toBeGreaterThan(cd1 * 1.3);
    await pg.query(`DELETE FROM crime_cooldowns`);
  });
  it('nincs korlátlan NFt: napi globális keret párhuzamos lezárásoknál sem léphető túl; karakterenkénti keret; a felvásárlás is a kereten belül; minden kibocsátás mögött főkönyvi tétel', async () => {
    await setS('crime_police_base_pct', 100); await setS('crime_repeat_decay_pct', 0);
    const day = core.gameDay();
    const used = BigInt((await pg.query(`SELECT COALESCE(total,0)::text t FROM uw_emission_days WHERE day=$1`, [day])).rows[0]?.t || '0');
    await setS('crime_daily_payout_cap', Number(used) + 50000);
    // öt karakter párhuzamosan zárja a boltrablást különböző boltokban
    const ps = [B, C, D, E, A];
    const runs: string[] = [];
    for (const [i, p] of ps.entries()) { await give(p, 'MASZK'); const loc = await location('SHOP', `Párhuzamos bolt ${i}`, 320 + i, 300); const R = ok(await uw(p, 'runs', { def: 'BOLTRABLAS', location: loc, idempotencyKey: key() })).body.id; ok(await uw(p, 'runs/start', { run: R })); runs.push(R); }
    for (const [i, R] of runs.entries()) { await bridge('CRIME_STEP', { characterId: ps[i].cid, runId: R, stage: 'ERKEZES' }); ok(await solve(ps[i], R)); }
    await Promise.all(runs.map((R, i) => bridge('CRIME_STEP', { characterId: ps[i].cid, runId: R, stage: 'MENEKULES' })));
    const paid = (await Promise.all(runs.map(run))).reduce((s, r) => s + BigInt(r.outcome?.cash || '0'), 0n);
    expect(paid).toBeLessThanOrEqual(50000n);
    const counter = BigInt((await pg.query(`SELECT total::text t FROM uw_emission_days WHERE day=$1`, [day])).rows[0].t);
    const emitted = BigInt((await pg.query(`SELECT COALESCE(sum(amount),0)::text s FROM uw_emissions WHERE day=$1 AND source IN ('CRIME_PAYOUT','MARKET_BUYBACK','TERRITORY_REWARD')`, [day])).rows[0].s);
    expect(counter).toBe(emitted); expect(counter).toBeLessThanOrEqual(used + 50000n);
    // a felvásárlás is kibocsátás: keret nélkül a piac nem vásárol
    await give(A, 'LOPOTT_EKSZER', 1);
    const inst = (await pg.query(`SELECT i.id FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.ref_id=$1 AND i.item_code='LOPOTT_EKSZER' LIMIT 1`, [A.uuid])).rows[0].id;
    await setS('crime_daily_payout_cap', Number(counter));
    expect((await uw(A, 'market/trade', { item: 'LOPOTT_EKSZER', quantity: 1, side: 'SELL', instanceId: inst, idempotencyKey: key() }).expect(409)).body.code).toBe('MARKET_CLOSED');
    expect((await pg.query(`SELECT count(*)::int n FROM item_instances WHERE id=$1`, [inst])).rows[0].n).toBe(1); // a tárgy megmaradt (visszagörgetés)
    await setS('crime_daily_payout_cap', 50000000);
    // karakterenkénti napi keret
    await setS('crime_char_daily_cap', 1);
    const sold = await uw(A, 'market/trade', { item: 'LOPOTT_EKSZER', quantity: 1, side: 'SELL', instanceId: inst, idempotencyKey: key() });
    expect(sold.status).toBe(409);
    await setS('crime_char_daily_cap', 400000);
    ok(await uw(A, 'market/trade', { item: 'LOPOTT_EKSZER', quantity: 1, side: 'SELL', instanceId: inst, idempotencyKey: key() }));
    const em = ok(await http.get('/api/uw/owner/economy/emissions?days=7').set(auth(owner.token))).body;
    expect(em.unbackedMoneyEmissions).toBe(0); expect(em.byDay.length).toBeGreaterThan(0);
  });
  it('legális–illegális összehasonlítás, inflációs pillanatkép, statisztika, visszaélés-jelentés (indoklással)', async () => {
    const cmp = ok(await http.get('/api/uw/owner/economy/compare?days=30').set(auth(owner.token))).body;
    expect(cmp.illegal.find((x: any) => x.type === 'CRIME_PAYOUT')).toBeTruthy(); expect(typeof cmp.hours.crime).toBe('number'); expect(cmp.hourly).toHaveProperty('legalWage');
    const s1 = ok(await http.post('/api/uw/owner/economy/snapshot').set(auth(owner.token))).body;
    expect(Number(s1.money_players)).toBeGreaterThan(0); expect(Number(s1.bm_price_index)).toBeGreaterThan(0);
    expect(ok(await http.get('/api/uw/owner/economy/inflation').set(auth(owner.token))).body.items.length).toBe(1);
    const st = ok(await http.get('/api/uw/owner/stats').set(auth(owner.token))).body; expect(st.items.find((x: any) => x.def_code === 'BOLTRABLAS').runs).toBeGreaterThan(0);
    await http.post('/api/uw/owner/economy/abuse').set(auth(owner.token)).send({}).expect(400);
    const ab = ok(await http.post('/api/uw/owner/economy/abuse').set(auth(owner.token)).send({ reason: 'Heti pénzügyi visszaélés-vizsgálat' })).body;
    expect(ab.sameUserInGroup.length).toBeGreaterThanOrEqual(1); // D és D2 ugyanabban a bandában
  });
});

describe('Owner Control Center', () => {
  it('modulok, helyszínek (letiltás), új küldetéstípus másolással (inaktív), beragadt futás lezárása visszatérítéssel; minden indoklással és naplózva', async () => {
    const mods = ok(await http.get('/api/uw/owner/modules').set(auth(owner.token))).body.items;
    expect(mods.map((m: any) => m.id)).toEqual(expect.arrayContaining(['crime.core', 'crime.organizations', 'crime.burglary', 'prison.life']));
    const locs = ok(await http.get('/api/uw/owner/locations').set(auth(owner.token))).body.items;
    const L = locs.find((x: any) => x.id === SHOP);
    await http.patch(`/api/uw/owner/locations/${L.id}`).set(auth(owner.token)).send({ crimeDisabled: true }).expect(400);
    ok(await http.patch(`/api/uw/owner/locations/${L.id}`).set(auth(owner.token)).send({ crimeDisabled: true, reason: 'Kórház közelében letiltva' }));
    await give(B, 'MASZK'); await pg.query(`DELETE FROM crime_cooldowns`);
    expect((await uw(B, 'runs', { def: 'BOLTRABLAS', location: SHOP, idempotencyKey: key() }).expect(403)).body.code).toBe('LOCATION_DISABLED');
    ok(await http.patch(`/api/uw/owner/locations/${L.id}`).set(auth(owner.token)).send({ crimeDisabled: false, reason: 'Újra engedélyezve' }));
    const cl = ok(await http.post('/api/uw/owner/defs/BOLTRABLAS/clone').set(auth(owner.token)).send({ code: 'TRAFIKRABLAS', name: 'Trafikrablás (fiktív)', reason: 'Új küldetéstípus a tavaszi eseményre' })).body;
    expect(cl.active).toBe(false);
    expect(ok(await uwg(B, 'crimes')).body.items.find((d: any) => d.code === 'TRAFIKRABLAS')).toBeUndefined();
    ok(await http.patch('/api/uw/owner/defs/TRAFIKRABLAS').set(auth(owner.token)).send({ active: true, difficulty: 2, reward: { cashMin: 5000, cashMax: 9000 }, reason: 'Bekapcsolás, kisebb jutalommal' }));
    // beragadt futás: fogyó felszerelés visszaadása tulajdonosi lezárással
    await pg.query(`DELETE FROM crime_cooldowns`); await give(B, 'TECHNIKUSI_KESZLET');
    const W = await location('WAREHOUSE', 'Beragadt raktár', 610, 610);
    const R = ok(await uw(B, 'runs', { def: 'UZLETI_KULDETES', location: W, idempotencyKey: key() })).body.id;
    ok(await uw(B, 'runs/start', { run: R }));
    await pg.query(`UPDATE crime_runs SET deadline_at = now() - interval '1 minute' WHERE public_id=$1`, [R]);
    expect(ok(await http.get('/api/uw/owner/runs').set(auth(owner.token))).body.items.find((x: any) => x.public_id === R).stuck).toBe(true);
    await http.post(`/api/uw/owner/runs/${R}/resolve`).set(auth(owner.token)).send({ action: 'ABORT_REFUND' }).expect(400);
    ok(await http.post(`/api/uw/owner/runs/${R}/resolve`).set(auth(owner.token)).send({ action: 'ABORT_REFUND', reason: 'Szerverhiba miatt megszakadt küldetés' }));
    expect((await run(R)).state).toBe('ABORTED');
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action IN ('crime.location.set','crime.def.clone','crime.run.owner_resolve','crime.def.update')`)).rows[0].n).toBeGreaterThanOrEqual(5);
  });
  it('a tulajdonosi (OOC) betekintés nem ad IC információt a rendőr karaktereknek: a rendőr játékos nem éri el a tulajdonosi végpontokat, az IC nézetben nincs OOC adat', async () => {
    for (const u of ['/api/uw/owner/overview', '/api/uw/owner/stats', '/api/uw/owner/runs', '/api/uw/owner/economy/emissions', '/api/prison-life/owner/overview']) await http.get(u).set(auth(COP.token)).expect(403);
    await http.post('/api/uw/owner/evidence/audit').set(auth(COP.token)).send({ reason: 'Rendőrként próbálom elérni' }).expect(403);
    await http.post('/api/uw/owner/groups/list').set(auth(COP.token)).send({ reason: 'Rendőrként próbálom elérni' }).expect(403);
    const ev = ok(await uwg(COP, 'police/evidence')).body;
    expect(JSON.stringify(ev)).not.toMatch(/username|email|user_id|is_test/);
  });
});

describe('Modularchitektúra és modulok kikapcsolása', () => {
  it('a 15 előírt modul: egyedi azonosító, verzió, függőségek, konfiguráció (beállításkulcsok), eseményinterfész, jogosultságok, tesztek, magyar dokumentáció, adapterinterfész – fizikai modul nem „igazolt GTA VI script”', async () => {
    const want = ['nemesis-crime', 'nemesis-gangs', 'nemesis-organizations', 'nemesis-territories', 'nemesis-heists', 'nemesis-robbery', 'nemesis-burglary', 'nemesis-vehicle-crime', 'nemesis-blackmarket',
      'nemesis-contraband', 'nemesis-illegal-economy', 'nemesis-street-racing', 'nemesis-evidence', 'nemesis-criminal-reputation', 'nemesis-prison-life'];
    const rows = (await pg.query(`SELECT id, version, dependencies, meta, status FROM sdk_modules WHERE meta->>'publicName' IS NOT NULL`)).rows;
    for (const w of want) {
      const m = rows.find((r: any) => r.meta.publicName === w); expect(m).toBeTruthy();
      expect(m.version).toMatch(/^7\.1\./); expect(Object.keys(m.dependencies).length).toBeGreaterThan(0);
      expect(m.meta.events.emits.length).toBeGreaterThan(0); expect(m.meta.permissions.length).toBeGreaterThan(0); expect(m.meta.tests.length).toBeGreaterThan(0);
      expect(existsSync(join(__dirname, '..', '..', '..', m.meta.docs))).toBe(true);
      expect(m.meta.gameAdapter.status).not.toBe('VERIFIED');
    }
    expect(rows.filter((r: any) => r.meta.gameAdapter?.events?.length).every((r: any) => r.meta.gameAdapter.status === 'MOCK_ONLY')).toBe(true);
  });
  it('általános regressziós szabály (nem függ konkrét későbbi modultól): TERVEZETT (implementáció nélküli) modul nem kapcsolható be; függő modul előbb nem kapcsolható ki', async () => {
    await pg.query(`INSERT INTO sdk_modules(id, name, version, dependencies, config_schema, config, status, builtin) VALUES ('test.planned71', 'Teszt tervezett modul', '0.0.1', '{}', '{}', '{}', 'PLANNED', false) ON CONFLICT DO NOTHING`);
    expect((await http.post('/api/owner/life/modules/test.planned71/status').set(auth(owner.token)).send({ status: 'ACTIVE', reason: 'próba' }).expect(409)).body.code).toBe('NOT_IMPLEMENTED');
    expect((await http.post('/api/owner/life/modules/crime.groups/status').set(auth(owner.token)).send({ status: 'DISABLED', reason: 'próba' }).expect(409)).body.code).toBe('HAS_DEPENDENTS');
    await http.post('/api/owner/life/modules/crime.core/status').set(auth(COP.token)).send({ status: 'DISABLED', reason: 'rendőrként' }).expect(403);
  });
  it('kikapcsolás: nincs adatvesztés, pénzügyi eltérés vagy jogosultsági hiba – új tevékenység MODULE_DISABLED (nem 500), a meglévő vagyon kivehető, a futó akció visszatérítéssel zárul', async () => {
    const st = async (id: string, s: string) => ok(await http.post(`/api/owner/life/modules/${id}/status`).set(auth(owner.token)).send({ status: s, reason: `${s} próba (teszt)` }));
    const gid = ok(await uwg(D, 'groups')).body.items[0].id;
    ok(await uw(D, 'groups/deposit', { group: gid, amount: '1000', from: 'CHECKING', idempotencyKey: key() }));
    // futó akció a robbery modulban
    await pg.query(`DELETE FROM crime_cooldowns`); await give(C, 'MASZK');
    const L2 = await location('FUEL', 'Kikapcsolási benzinkút', 640, 640);
    const R = ok(await uw(C, 'runs', { def: 'BOLTRABLAS', location: L2, idempotencyKey: key() })).body.id; ok(await uw(C, 'runs/start', { run: R }));
    const ledger0 = ok(await http.get('/api/admin/economy/verify').set(auth(owner.token))).body.ok;
    for (const id of ['crime.robbery', 'crime.blackmarket', 'crime.racing', 'crime.economy']) await st(id, 'DISABLED');
    // a tervezett modulfüggő sorrend: a bandamodul előtt a ráépülők
    for (const id of ['crime.territory', 'crime.contraband', 'crime.heist', 'crime.organizations', 'crime.groups']) await st(id, 'DISABLED');
    expect((await uw(B, 'runs', { def: 'BOLTRABLAS', location: SHOP, idempotencyKey: key() }).expect(409)).body.code).toBe('MODULE_DISABLED');
    expect((await uwg(A, 'market').expect(409)).body.code).toBe('MODULE_DISABLED');
    expect((await uw(A, 'launder', { amount: '100', idempotencyKey: key() }).expect(409)).body.code).toBe('MODULE_DISABLED');
    expect((await uw(A, 'races', { name: 'Tilos', legal: true, category: 'UTCAI', checkpoints: [[1, 1], [2, 2]], entryFee: '0', startsAt: new Date(Date.now() + 60000).toISOString() }).expect(409)).body.code).toBe('MODULE_DISABLED');
    expect((await uw(D, 'groups/deposit', { group: gid, amount: '1', from: 'CHECKING', idempotencyKey: key() }).expect(409)).body.code).toBe('MODULE_DISABLED');
    // a vagyon nem ragad be
    const c0 = await bal(D.uuid, 'CHECKING');
    ok(await uw(D, 'groups/withdraw', { group: gid, amount: '1000', kind: 'GROUP_FUND', idempotencyKey: key() }));
    expect((await bal(D.uuid, 'CHECKING')) - c0).toBe(1000n);
    expect(ok(await uwg(D, 'groups')).body.items.length).toBe(1); // a tagság / adatok megmaradtak
    // a futó akció lejáratkor jutalom nélkül, a felszerelés visszaadásával zárul
    await pg.query(`UPDATE crime_runs SET deadline_at = now() - interval '1 second' WHERE public_id=$1`, [R]);
    ok(await http.post('/api/uw/owner/tick').set(auth(owner.token)));
    const rr = await run(R); expect(rr.state).toBe('ABORTED'); expect(rr.payout_entry_id).toBeNull();
    for (const id of ['crime.groups', 'crime.organizations', 'crime.heist', 'crime.contraband', 'crime.territory', 'crime.economy', 'crime.racing', 'crime.blackmarket', 'crime.robbery']) await st(id, 'ACTIVE');
    const v = ok(await http.get('/api/admin/economy/verify').set(auth(owner.token))).body;
    expect(ledger0).toBe(true); expect(v.ok).toBe(true);
    ok(await uwg(A, 'market'));
  });
});

describe('Megszakadt tranzakció, szerverújraindítás, Mock-adapter', () => {
  it('megszakadt tranzakció: ha a főkönyvi könyvelés a végén meghiúsul, semmi nem marad félig (nincs tárgy, készletváltozás, pénzmozgás, piaci rekord)', async () => {
    await pg.query(`UPDATE blackmarket_items SET stock = 50 WHERE item_code='MASZK'`);
    const s0 = (await pg.query(`SELECT stock FROM blackmarket_items WHERE item_code='MASZK'`)).rows[0].stock;
    const cash0 = await bal(A.uuid, 'CASH'), it0 = JSON.stringify(await items(A));
    await http.post(`/api/economy/${A.cid}/move`).set(auth(A.token)).send({ op: 'CASH_WITHDRAW', amount: '20000', idempotencyKey: key() }).expect(200);
    const cash1 = await bal(A.uuid, 'CASH');
    const orig = core.post.bind(core); let n = 0;
    core.post = async (...a: any[]) => { if (n++ === 0) throw new Error('szimulált adatbázis-megszakadás'); return orig(...a); };
    const k = key();
    const r1 = await uw(A, 'market/trade', { item: 'MASZK', quantity: 1, side: 'BUY', payFrom: 'CASH', idempotencyKey: k });
    expect(r1.status).toBe(500);
    expect((await pg.query(`SELECT stock FROM blackmarket_items WHERE item_code='MASZK'`)).rows[0].stock).toBe(s0);
    expect(await bal(A.uuid, 'CASH')).toBe(cash1); expect(JSON.stringify(await items(A))).toBe(it0);
    expect((await pg.query(`SELECT count(*)::int n FROM blackmarket_trades WHERE idempotency_key LIKE $1`, [`%${k}`])).rows[0].n).toBe(0);
    const r2 = ok(await uw(A, 'market/trade', { item: 'MASZK', quantity: 1, side: 'BUY', payFrom: 'CASH', idempotencyKey: k })).body; // ugyanazzal a kulccsal újra: most sikerül, egyszer
    core.post = orig;
    expect(r2.replayed).toBe(false); expect((await pg.query(`SELECT stock FROM blackmarket_items WHERE item_code='MASZK'`)).rows[0].stock).toBe(s0 - 1);
    expect(cash0 >= 0n).toBe(true);
  });
  it('szerverújraindítás közben: a futó akció, a fogvatartás és a börtönidő megmarad; az új példányon egyszer zárul / egyszer számol', async () => {
    await pg.query(`DELETE FROM crime_cooldowns`); await give(E, 'MASZK');
    const L3 = await location('SHOP', 'Újraindítás bolt', 660, 300);
    const R = ok(await uw(E, 'runs', { def: 'BOLTRABLAS', location: L3, idempotencyKey: key() })).body.id; ok(await uw(E, 'runs/start', { run: R }));
    await bridge('CRIME_STEP', { characterId: E.cid, runId: R, stage: 'ERKEZES' });
    const v = await convict(I3, 90);
    await pg.query(`UPDATE inmates SET last_tick_at = now() - interval '10 minutes' WHERE public_id=$1`, [v.inmate]);
    await app.close();
    app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer()); core = app.get(UwCore);
    const s = (await me(I3)).inmate; expect(s.served).toBe(10);
    expect((await me(I3)).inmate.served).toBe(10);
    expect((await run(R)).state).toBe('ACTIVE');
    ok(await solve(E, R)); await bridge('CRIME_STEP', { characterId: E.cid, runId: R, stage: 'MENEKULES' });
    expect((await run(R)).state).toBe('SUCCEEDED');
    expect((await pg.query(`SELECT count(*)::int n FROM journal_entries WHERE type='CRIME_PAYOUT' AND metadata->>'run'=$1`, [R])).rows[0].n).toBeLessThanOrEqual(1);
  });
  it('a Mock Game Adapter semmilyen körülmények között nem fér hozzá éles játékos pénzéhez, tárgyaihoz, jutalmaihoz (CRIME_STEP, RACE_*, CHARACTER_STATE, DAMAGE, INTERACTION_*, WORK_SHIFT_*)', async () => {
    const b0 = await bal(LIVE.uuid, 'CHECKING'), d0 = await bal(LIVE.uuid, 'DIRTY_CASH'), i0 = JSON.stringify(await items(LIVE));
    const evs: [string, any][] = [['CRIME_STEP', { characterId: LIVE.cid, runId: 'AKC-000001', stage: 'ERKEZES' }], ['RACE_CHECKPOINT', { characterId: LIVE.cid, raceId: 'VRS-000001', checkpoint: 1, atMs: 1000 }],
      ['RACE_FINISH', { characterId: LIVE.cid, raceId: 'VRS-000001', atMs: 1000 }], ['CHARACTER_STATE', { characterId: LIVE.cid, online: true }], ['DAMAGE', { characterId: LIVE.cid, kind: 'WOUND', severity: 1 }],
      ['INTERACTION_START', { characterId: LIVE.cid, code: 'BORTON_ETKEZES' }], ['STAMINA_USE', { characterId: LIVE.cid, amount: 10 }]];
    for (const [type, p] of evs) { const r = await bridge(type, p); expect(r.status).toBe('REJECTED'); expect(r.error).toMatch(/MOCK_LIVE_ACCOUNT/); }
    expect(await bal(LIVE.uuid, 'CHECKING')).toBe(b0); expect(await bal(LIVE.uuid, 'DIRTY_CASH')).toBe(d0); expect(JSON.stringify(await items(LIVE))).toBe(i0);
  });
});

describe('Teljes RP-folyamat (20. pont) – automatikusan, visszakövethetően', () => {
  it('szervezet → küldetés → egyszeri jutalom → rendőrségi esemény → nyom → ügy → bíróság → bírság + elkobzás → börtön → munka → szabadulás → konzisztencia → újraindítás → jogosultság', async () => {
    const X = await makePlayer(), Y = await makePlayer();
    await pg.query(`DELETE FROM crime_cooldowns`);
    for (const [k, v] of [['crime_police_base_pct', 100], ['crime_repeat_decay_pct', 0], ['crime_char_daily_cap', 400000]] as [string, number][]) await setS(k, v);
    // 1. két karakter szervezetet alapít
    const org = ok(await uw(X, 'groups', { kind: 'ORG', name: 'Belvárosi Szövetség', tag: 'BSZ', idempotencyKey: key() })).body.id;
    const inv = ok(await uw(X, 'groups/invite', { group: org, target: Y.cid, role: 'KATONA' })).body.invite; ok(await uw(Y, 'groups/invite/respond', { invite: inv, accept: true }));
    expect(ok(await uwg(Y, 'groups')).body.items[0].kind).toBe('ORG');
    // 2. szervezeti küldetés (a szervezet nevében), determinisztikus nyommal a teszthez
    await pg.query(`UPDATE crime_defs SET evidence='[{"kind":"UJJLENYOMAT","chance":100,"retentionH":48,"facts":["NEM","CSOPORT_JEL","SZEMELY"]}]' WHERE code='BOLTRABLAS'`);
    await http.post(`/api/economy/${X.cid}/move`).set(auth(X.token)).send({ op: 'CASH_WITHDRAW', amount: '50000', idempotencyKey: key() }).expect(200);
    ok(await uw(X, 'market/trade', { item: 'MASZK', quantity: 1, side: 'BUY', payFrom: 'CASH', idempotencyKey: key() }));
    const LOC = await location('SHOP', 'Folyamat kisbolt', 700, 320);
    const R = ok(await uw(X, 'runs', { def: 'BOLTRABLAS', location: LOC, group: org, idempotencyKey: key() })).body.id;
    ok(await uw(Y, 'runs/join', { run: R })); ok(await uw(X, 'runs/start', { run: R }));
    // 3. a fiktív játékesemény szerveroldalon: fizikai lépések a Mock adapterrel, fejtörő a szerveren ellenőrizve
    const done = await complete(R, X);
    // 4. egyszeri virtuális jutalom
    expect(done.state).toBe('SUCCEEDED'); expect(BigInt(done.outcome.cash)).toBeGreaterThan(0n);
    expect((await bridge('CRIME_STEP', { characterId: X.cid, runId: R, stage: 'MENEKULES' })).status).toBe('REJECTED');
    expect((await pg.query(`SELECT count(*)::int n FROM journal_entries WHERE type='CRIME_PAYOUT' AND metadata->>'run'=$1`, [R])).rows[0].n).toBe(1);
    const dirtyX = await bal(X.uuid, 'DIRTY_CASH'); expect(dirtyX).toBeGreaterThan(0n);
    // 5. rendőrségi esemény
    await pg.query(`UPDATE crime_runs SET alert_due_at = now() - interval '1 second' WHERE public_id=$1`, [R]);
    ok(await http.post('/api/uw/owner/tick').set(auth(owner.token)));
    expect((await run(R)).alert_call_id).toBeTruthy();
    // 6. bizonyítékobjektum
    expect((await pg.query(`SELECT count(*)::int n FROM crime_evidence e JOIN crime_runs r ON r.id=e.run_id WHERE r.public_id=$1`, [R])).rows[0].n).toBe(1);
    // 7. a jogosult rendőr rögzíti az ügyet (helyszínelés → eset, gyanúsított)
    const sc = await http.post('/api/life/interactions/start').set(auth(COP.token)).send({ characterId: COP.cid, code: 'HELYSZINELES', target: { location: LOC }, idempotencyKey: key() });
    await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [sc.body.id]);
    const col = ok(await http.post(`/api/life/interactions/${sc.body.id}/complete`).set(auth(COP.token)).send({ characterId: COP.cid })).body.result;
    const pcase = col.case; expect(pcase).toMatch(/^ESET-/);
    const bizId = col.items[0].evidence;
    ok(await http.post(`/api/gov/police/cases/${pcase}/participants`).set(auth(COP.token)).send({ characterId: COP.cid, role: 'SUSPECT', target: X.cid }));
    // 9a. elkobzás (a rendőr, saját esete gyanúsítottjánál)
    const conf = ok(await uw(COP, 'police/confiscate', { target: X.cid, caseId: pcase, reason: 'A bűncselekményből származó tisztázatlan pénz lefoglalása', items: true })).body;
    expect(BigInt(conf.amount)).toBe(dirtyX); expect(await bal(X.uuid, 'DIRTY_CASH')).toBe(0n);
    // 8. az ügy a bíróságra kerül (vádemelés a rendőrségi esettel, a nyom bírósági bizonyíték), 9b. bírság, 10. ítélet alapján börtön
    await give(X, 'KENYER', 2);
    const before = await items(X);
    const v = await convict(X, 60, { fine: '60000', policeCase: pcase, evidence: bizId });
    expect((await pg.query(`SELECT status FROM police_cases WHERE public_id=$1`, [pcase])).rows[0].status).toBe('SUBMITTED');
    expect((await pg.query(`SELECT e.status FROM evidence e WHERE e.public_id=$1`, [bizId])).rows[0].status).toBe('IN_COURT');
    expect((await pg.query(`SELECT count(*)::int n FROM fines f JOIN verdicts v ON v.id=f.verdict_id WHERE v.public_id=$1`, [v.verdict])).rows[0].n).toBe(1);
    expect(v.inmate).toMatch(/^FOG-/);
    // 11. börtönmunka
    ok(await pl(X, 'job', { job: 'MOSODA' }));
    for (let i = 0; i < 2; i++) ok(await act(X, 'BORTON_MUNKA'));
    const st = (await me(X)).inmate; expect(st.workCredit).toBe(30);
    // 12. szabadulás a szabályok szerint (letöltött idő + jóváírás ≥ büntetés)
    await pg.query(`UPDATE inmates SET last_tick_at = now() - interval '31 minutes' WHERE public_id=$1`, [v.inmate]);
    const after = await me(X); expect(after.inCustody).toBe(false);
    const rel = (await pg.query(`SELECT status, served_minutes, work_credit_minutes, good_conduct_minutes FROM inmates WHERE public_id=$1`, [v.inmate])).rows[0];
    expect(rel.status).toBe('RELEASED'); expect(rel.served_minutes + rel.work_credit_minutes + rel.good_conduct_minutes).toBeGreaterThanOrEqual(60);
    // 13. főkönyv és inventory konzisztens (a megőrzött tárgyak hiánytalanul vissza; a tiltott tárgy a bizonyítéktárban)
    expect(await items(X)).toEqual(before.filter((x: any) => x.item_code !== 'MASZK'));
    const ver = ok(await http.get('/api/admin/economy/verify').set(auth(owner.token))).body; expect(ver.ok).toBe(true);
    expect((await pg.query(`SELECT count(*)::int n FROM item_instances WHERE quantity <= 0`)).rows[0].n).toBe(0);
    // 14. újraindítás után minden adat megmarad
    const snap = async () => JSON.stringify({ run: (await run(R)).state, inm: (await pg.query(`SELECT status, served_minutes FROM inmates WHERE public_id=$1`, [v.inmate])).rows[0], rec: (await pg.query(`SELECT count(*)::int n FROM criminal_records WHERE character_id=$1`, [X.uuid])).rows[0].n, it: await items(X), dirty: String(await bal(X.uuid, 'DIRTY_CASH')) });
    const s0 = await snap();
    await app.close(); app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer()); core = app.get(UwCore);
    expect(await snap()).toBe(s0);
    // 15. jogosulatlan felhasználó nem fér hozzá a bizalmas információkhoz
    await http.get(`/api/uw/groups/report?characterId=${C.cid}&group=${org}`).set(auth(C.token)).expect(404);
    expect(ok(await uwg(C, 'groups')).body.items.find((g: any) => g.id === org)).toBeUndefined();
    expect(ok(await uwg(COP2, 'police/evidence')).body.items.find((x: any) => x.case === pcase)).toBeUndefined();
    await http.get(`/api/prison-life/inmates/${v.inmate}?characterId=${C.cid}`).set(auth(C.token)).expect(403);
    expect([403, 404]).toContain((await http.get(`/api/uw/reputation?characterId=${X.cid}`).set(auth(Y.token))).status);
    // visszakövethetőség: a teljes út az eseménynaplókból
    const trail = { events: (await pg.query(`SELECT kind FROM crime_events e JOIN crime_runs r ON r.id=e.run_id WHERE r.public_id=$1 ORDER BY e.id`, [R])).rows.map((x: any) => x.kind),
      evidence: (await pg.query(`SELECT g.action FROM crime_evidence_log g JOIN crime_evidence e ON e.id=g.evidence_id JOIN crime_runs r ON r.id=e.run_id WHERE r.public_id=$1 ORDER BY g.id`, [R])).rows.map((x: any) => x.action),
      prison: (await pg.query(`SELECT kind FROM prison_time_events t JOIN inmates i ON i.id=t.inmate_id WHERE i.public_id=$1 ORDER BY t.id`, [v.inmate])).rows.map((x: any) => x.kind) };
    expect(trail.events).toEqual(expect.arrayContaining(['PLANNED', 'JOINED', 'STARTED', 'PHYSICAL_STEP', 'STAGE_PASSED', 'SUCCEEDED', 'POLICE_ALERTED']));
    expect(trail.evidence).toEqual(expect.arrayContaining(['KELETKEZETT', 'BEGYUJTVE']));
    expect(trail.prison).toEqual(expect.arrayContaining(['ADMIT', 'WORK', 'RELEASE']));
  });
});
