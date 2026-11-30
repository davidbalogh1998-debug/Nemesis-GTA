/**
 * CORE 8.1 – stabilizálás: rendőrségi modulok ki- és bekapcsolása: valódi PostgreSQL + Redis + HTTP ellen.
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

const modStatus = (id: string, status: 'ACTIVE' | 'DISABLED', reason = 'CORE 8.1 modulkapcsolási teszt') => http.post(`/api/owner/life/modules/${id}/status`).set(auth(owner.token)).send({ status, reason });
const GATED: [string, (p: P) => any][] = [];
let COP: P, LT: P, DET: P, TRAF: P, TEK: P, IA: P, A: P, LIVE: P;
let ACT = '', CASE = '';
beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer());
  core = app.get(UwCore);
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner81' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner81'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner81', password: o.password }).expect(200);
  owner = { token: l.body.accessToken, id: (await http.get('/api/auth/me').set(auth(l.body.accessToken))).body.id };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '100000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-081' }).expect(200);
  [COP, LT, DET, TRAF, TEK, IA, A] = await Promise.all([...Array(7)].map(() => makePlayer()));
  LIVE = await makePlayer(false);
  for (const [p, r] of [[COP, 'JARORI'], [LT, 'HADNAGY'], [DET, 'ORMESTER'], [TRAF, 'JARORI'], [TEK, 'ORMESTER'], [IA, 'HADNAGY']] as [P, string][]) await hire(p, 'RENDORSEG', r);
  for (const p of [COP, LT, DET, TRAF, TEK, IA]) await passTraining(p, 'ALAPKEPZES');
  await passTraining(TRAF, 'KOZL_ALAP'); await passTraining(DET, 'NYOMOZOI'); await passTraining(TEK, 'KULONLEGES'); await passTraining(LT, 'VEZETOI'); await passTraining(COP, 'SZOLG_JARMU');
  for (const p of [COP, LT, DET, TRAF, TEK, IA]) await duty(p, 'RENDORSEG');
  await assignUnit(LT, TRAF, 'KOZL', 'MOTOROS_JAROR'); await assignUnit(LT, DET, 'NYOM', 'NYOMOZO'); await assignUnit(LT, TEK, 'KULONL', 'MUVELETI_TAG'); await assignUnit(LT, IA, 'BELSO', 'ELLENOR');
  const c = await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'CORE 8.1 mock', mode: 'MOCK', reason: 'CORE 8.1 teszt' }).expect(200);
  bridgeKey = c.body.keyId; bridgeSecret = c.body.secret;
  await svcVehicle('RR-811');
  // élő állapot a kikapcsolás előtt: nyitott intézkedés őrizetben, nyitott ügy, kivett felszerelés, járőregység
  ACT = ok(await pol(COP, 'actions', { subject: A.cid, legalBasisKind: 'TORVENY', legalBasis: 'NBTK-1', reason: 'Modulteszt: lopás gyanúja' })).body.id;
  ok(await pol(COP, `actions/${ACT}/transition`, { to: 'ELFOGVA', reason: 'Elfogás' })); ok(await pol(COP, `actions/${ACT}/book`, { reason: 'Előállítás' }));
  ok(await pol(COP, `actions/${ACT}/custody`, { reason: 'Őrizetbe vétel' }));
  const pc = ok(await http.post('/api/gov/police/cases').set(auth(DET.token)).send({ characterId: DET.cid, title: 'Modulkapcsolási ügy' })).body; CASE = pc.publicId || pc.id;
  ok(await pol(COP, 'equipment/checkout', { asset: 'NMS-RND-AUTO-01', plate: 'RR-811' }));
  ok(await pol(COP, 'patrol/units', { kind: 'JAROR', area: 'Modulteszt', plate: 'RR-811' }));
}, 300000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

// modulonként egy reprezentatív IC-végpont (amit a kikapcsolás tilt) – a modul azonosítója a manifestből
const PROBE: [string, () => Promise<any>][] = [
  ['police.mdt', () => polg(COP, 'dashboard')],
  ['police.patrol', () => pol(COP, 'patrol/status', { status: 'EN_ROUTE' })],
  ['police.traffic', () => polg(TRAF, 'traffic/cameras')],
  ['police.custody', () => polg(COP, `actions/${ACT}`)],
  ['police.investigation', () => polg(DET, `cases/${CASE}/timeline`)],
  ['police.cameras', () => polg(DET, 'cameras')],
  ['police.special', () => polg(TEK, 'special')],
  ['police.equipment', () => pol(LT, 'equipment/checkout', { asset: 'NMS-RND-BILINCS' })],
  ['police.ia', () => polg(IA, 'ia/cases')],
];
const snapshot = async () => JSON.stringify((await pg.query(`SELECT
  (SELECT count(*) FROM police_actions) a, (SELECT count(*) FROM police_action_events) e, (SELECT count(*) FROM police_cases) c, (SELECT count(*) FROM police_equipment_checkouts) q,
  (SELECT count(*) FROM police_training_records) t, (SELECT count(*) FROM police_assignments) s, (SELECT count(*) FROM dispatch_units) u, (SELECT count(*) FROM evidence_audit) ea`)).rows[0]);

describe('CORE 8.1 – rendőrségi modulok egyenkénti ki- és visszakapcsolása', () => {
  it('modulonként: kikapcsolva a modul végpontja MODULE_DISABLED, a többi modul működik; visszakapcsolva újra működik; adat nem vész el', async () => {
    const s0 = await snapshot();
    for (const [id, probe] of PROBE) {
      expect((await probe()).body.code).not.toBe('MODULE_DISABLED');
      const deps = id === 'police.patrol' ? ['police.special'] : [];   // a különleges egység a járőrmodultól függ
      for (const d of deps) ok(await modStatus(d, 'DISABLED'));
      ok(await modStatus(id, 'DISABLED'));
      const r = await probe(); expect({ id, code: r.body.code }).toEqual({ id, code: 'MODULE_DISABLED' });
      // egy másik modul ugyanekkor működik (független modulok)
      const other = PROBE.find(([x]) => x !== id)!; expect((await other[1]()).body.code).not.toBe('MODULE_DISABLED');
      ok(await modStatus(id, 'ACTIVE'));
      for (const d of deps) ok(await modStatus(d, 'ACTIVE'));
      expect((await probe()).body.code).not.toBe('MODULE_DISABLED');
    }
    // a próbák közben létrejött felszerelés-kivételt leszámítva az adatok változatlanok
    const s1 = JSON.parse(await snapshot()), s0j = JSON.parse(s0);
    for (const k of ['a', 'e', 'c', 't', 's', 'u']) expect(s1[k]).toBe(s0j[k]);
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='sdk.module.status'`)).rows[0].n).toBe(PROBE.length * 2 + 2);
  });
  it('függőség: a police.org nem kapcsolható ki, amíg függő modul aktív; a sorrend visszafelé betartva mindez kikapcsolható és visszakapcsolható', async () => {
    expect((await modStatus('police.org', 'DISABLED')).body.code).toBe('HAS_DEPENDENTS');
    expect((await modStatus('police.patrol', 'DISABLED')).body.code).toBe('HAS_DEPENDENTS'); // police.special függ tőle
    const order = ['police.special', 'police.patrol', 'police.radio', 'police.traffic', 'police.custody', 'police.investigation', 'police.cameras', 'police.equipment', 'police.ia', 'police.mdt', 'police.org'];
    for (const id of order) ok(await modStatus(id, 'DISABLED'));
    expect((await modStatus('police.mdt', 'ACTIVE')).body.code).toBe('DEPENDENCY_INACTIVE');
    for (const id of [...order].reverse()) ok(await modStatus(id, 'ACTIVE'));
    for (const [, probe] of PROBE) expect((await probe()).body.code).not.toBe('MODULE_DISABLED');
  });
  it('nincs beragadt intézkedés: kikapcsolt intézkedési modul mellett is lejár az őrizet (biztonsági ütem), és a tulajdonosi vészkioldás működik', async () => {
    ok(await modStatus('police.custody', 'DISABLED'));
    await pg.query(`UPDATE police_actions SET custody_until = now() - interval '1 minute' WHERE public_id=$1`, [ACT]);
    ok(await http.post('/api/owner/police/tick').set(auth(owner.token)));
    expect((await pg.query(`SELECT state FROM police_actions WHERE public_id=$1`, [ACT])).rows[0].state).toBe('SZABADON_ENGEDVE');
    expect((await pg.query(`SELECT count(*)::int n FROM ia_cases WHERE source='AUTOMATIKUS'`)).rows[0].n).toBeGreaterThanOrEqual(1);
    // a szabaduló személy saját intézkedéseit kikapcsolt modul mellett is látja? (nem: modulfüggő) – de nincs őrizetben
    expect((await me(A)).inCustody).toBe(false);
    ok(await modStatus('police.custody', 'ACTIVE'));
    const x = ok(await pol(COP, 'actions', { subject: A.cid, legalBasisKind: 'TORVENY', legalBasis: 'NBTK-1', reason: 'Második intézkedés' })).body.id;
    ok(await modStatus('police.custody', 'DISABLED'));
    ok(await http.post(`/api/owner/police/actions/${x}/force-release`).set(auth(owner.token)).send({ reason: 'OOC: a modul ki van kapcsolva, az intézkedés lezárandó' }));
    expect((await pg.query(`SELECT state FROM police_actions WHERE public_id=$1`, [x])).rows[0].state).toBe('SZABADON_ENGEDVE');
    ok(await modStatus('police.custody', 'ACTIVE'));
  });
  it('jogosultság: kikapcsolt felszerelés- és járőrmodul mellett a szolgálat vége is visszaveszi az eszközt és feloszlatja az egységet; a kikapcsolás jogot nem ad, a visszakapcsolás nem bővít', async () => {
    ok(await modStatus('police.special', 'DISABLED')); ok(await modStatus('police.patrol', 'DISABLED')); ok(await modStatus('police.equipment', 'DISABLED'));
    const r = await http.post('/api/gov/institutions/duty/end').set(auth(COP.token)).send({ characterId: COP.cid }); ok(r);
    expect((await pg.query(`SELECT count(*)::int n FROM police_equipment_checkouts WHERE character_id=$1 AND returned_at IS NULL`, [COP.uuid])).rows[0].n).toBe(0);
    expect((await pg.query(`SELECT count(*)::int n FROM dispatch_unit_members WHERE character_id=$1 AND left_at IS NULL`, [COP.uuid])).rows[0].n).toBe(0);
    for (const id of ['police.equipment', 'police.patrol', 'police.special']) ok(await modStatus(id, 'ACTIVE'));
    expect((await polg(COP, 'dashboard')).body.code).toBe('NOT_ON_DUTY');
    expect((await polg(A, 'dashboard')).status).toBe(403);
    // nem tulajdonos nem kapcsolhat modult
    await http.post('/api/owner/life/modules/police.ia/status').set(auth(LT.token)).send({ status: 'DISABLED', reason: 'Rendőr próbálja' }).expect(403);
  });
  it('nincs beragadt vagyon: kikapcsolt közlekedési modul mellett a tulajdonos kiválthatja a lefoglalt járművét (díjjal, egyszer)', async () => {
    const OWN = await makePlayer(); ok(await http.post('/api/vehicles/buy').set(auth(OWN.token)).send({ characterId: OWN.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() }));
    const pl8 = (await pg.query(`SELECT plate FROM vehicles WHERE owner_character_id=$1`, [OWN.uuid])).rows[0].plate;
    await pg.query(`UPDATE vehicles SET insured_until = now() + interval '30 days' WHERE plate=$1`, [pl8]);
    const im = ok(await pol(TRAF, 'traffic/impounds', { plate: pl8, reason: 'Modulteszt lefoglalás', legalBasis: 'NKRESZ-6' })).body;
    ok(await modStatus('police.traffic', 'DISABLED'));
    expect((await polg(TRAF, 'traffic/impounds')).body.code).toBe('MODULE_DISABLED');
    const b0 = await bal(OWN.uuid, 'CHECKING');
    const rs = await Promise.all([1, 2].map(() => http.post(`/api/police/traffic/impounds/${im.id}/release`).set(auth(OWN.token)).send({ characterId: OWN.cid })));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    expect(b0 - (await bal(OWN.uuid, 'CHECKING'))).toBe(15000n);
    expect((await pg.query(`SELECT status FROM vehicles WHERE plate=$1`, [pl8])).rows[0].status).toBe('ACTIVE');
    ok(await modStatus('police.traffic', 'ACTIVE'));
  });
  it('Game Bridge: kikapcsolt modulnál a 4 rendőrségi esemény elutasul, adat nem keletkezik; visszakapcsolás után a Mock (teszt-fiókon) újra elfogadott', async () => {
    await duty(COP, 'RENDORSEG'); ok(await pol(COP, 'patrol/units', { kind: 'JAROR', area: 'Modulteszt 2' }));
    ok(await pol(TRAF, 'traffic/cameras', { code: 'TP-81', kind: 'FIX', name: 'Modulteszt traffipax', speedLimit: 50 }));
    ok(await http.post('/api/owner/police/cameras').set(auth(owner.token)).send({ code: 'KAM-81', name: 'Modulteszt kamera', reason: 'CORE 8.1 modulkapcsolási teszt' }));
    ok(await http.post('/api/vehicles/buy').set(auth(A.token)).send({ characterId: A.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() }));
    const plate = (await pg.query(`SELECT plate FROM vehicles WHERE owner_character_id=$1`, [A.uuid])).rows[0].plate;
    const n = async () => (await pg.query(`SELECT (SELECT count(*) FROM traffic_speed_events)+(SELECT count(*) FROM anpr_events)+(SELECT count(*) FROM camera_recordings) n`)).rows[0].n;
    for (const id of ['police.special', 'police.patrol', 'police.traffic', 'police.cameras']) ok(await modStatus(id, 'DISABLED'));
    const n0 = await n();
    for (const [type, p] of [['UNIT_POSITION', { characterId: COP.cid, x: 100, y: 100 }], ['SPEED_EVENT', { camera: 'TP-81', plate, speed: 90 }], ['PLATE_READ', { camera: 'TP-81', plate }], ['CAMERA_EVENT', { camera: 'KAM-81', sourceKind: 'TERFIGYELO', eventKind: 'MOZGAS' }]] as [string, any][]) {
      const r = await bridge(type, p); expect(r.status).toBe('REJECTED'); expect(r.error).toMatch(/MODULE_DISABLED/);
    }
    expect(await n()).toBe(n0);
    for (const id of ['police.cameras', 'police.traffic', 'police.patrol', 'police.special']) ok(await modStatus(id, 'ACTIVE'));
    expect((await bridge('SPEED_EVENT', { camera: 'TP-81', plate, speed: 90 })).status).toBe('ACCEPTED');
    expect((await bridge('UNIT_POSITION', { characterId: COP.cid, x: 100, y: 100 })).status).toBe('ACCEPTED');
    expect((await bridge('UNIT_POSITION', { characterId: LIVE.cid, x: 1, y: 1 })).error).toMatch(/MOCK_LIVE_ACCOUNT/);
    const v = ok(await http.get('/api/admin/economy/verify').set(auth(owner.token))).body; expect(v.ok).toBe(true);
  });
});
