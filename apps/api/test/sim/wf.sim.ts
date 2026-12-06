/**
 * CORE 9.0 – 30 napos gazdasági szimuláció ≥300 karakterrel, KÜLÖN adatbázisban (nemesis_sim90), a valódi szolgáltatásokon és
 * HTTP-végpontokon keresztül: civil szakmák (taxi, bányászat/halászat/erdő/hulladék, közútkezelés NPC-keresletből), cégek,
 * állami alkalmazottak, bűnözői és vegyes életutak. Mérés: életutankénti nettó órajövedelem, cégeredmény (pénz + készletérték),
 * pénzkibocsátás, árindex (infláció), készletek, NPC-keret.
 *
 * Futtatás: SIM_DAYS=30 npx jest --runInBand --forceExit --testRegex 'test/sim/wf.sim.ts$'  → docs/sim/wfsim-9.0.json
 * Modellegyszerűsítések (a jelentésben is): a műszak aktív perceit (WORK_ACTIVITY) SQL állítja be a Mock jelenlét után;
 * a minimumidőket és a 24 órás ablakokat SQL „öregíti”; a rendőri RP-t a lebukási valószínűség helyettesíti.
 */
import request from 'supertest';
import { Client } from 'pg';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { randomUUID, createHash, createHmac } from 'crypto';
import { env, newUser } from '../helpers';

const SIM_DB = process.env.SIM_DB_URL || 'postgresql://postgres@localhost:5432/nemesis_sim90';
const SIM_DB_NAME = SIM_DB.split('/').pop()!.split('?')[0];
process.env.TEST_DB_URL = SIM_DB;
env(); process.env.DATABASE_URL = SIM_DB; process.env.REDIS_URL = process.env.SIM_REDIS_URL || 'redis://localhost:6379/7'; process.env.SCHEDULER = 'off'; process.env.ACCESS_TTL_SEC = process.env.ACCESS_TTL_SEC || '14400';   // a 30 napos futás 15 percnél tovább tarthat – csak a szimulációban hosszabb a tokenélettartam   // a szimuláció maga lépteti az időt (az élő ütemező AFK-zárása a visszadátumozott műszakokat lezárná)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../../src/db/migrate');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { UwCore } = require('../../src/underworld/uw.core');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { JobsService } = require('../../src/biz/jobs.service');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { UwEconomyService } = require('../../src/underworld/uw.economy.service');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { ProductionService } = require('../../src/biz/production.service');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DemandService } = require('../../src/workforce/demand.service');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { ResourceService } = require('../../src/workforce/resources.service');

const DAYS = Number(process.env.SIM_DAYS || 30);
// CORE 9.5: gazdasági profil (scripts/economy/profiles/<név>.json) – beállítások, NPC-profilok, lelőhelyek és ajánlott bérek
// eslint-disable-next-line @typescript-eslint/no-var-requires
const PROFILE: any = process.env.SIM_PROFILE ? JSON.parse(require('fs').readFileSync(join(__dirname, '..', '..', '..', '..', 'scripts', 'economy', 'profiles', `${process.env.SIM_PROFILE}.json`), 'utf8')) : null;
const RATES = { taxi: 1400, taxiCommissionBps: 1500, resource: 1800, road: 2000, state: 2200, ...(PROFILE?.simulation?.rates || {}) };
const CHARGE = String(PROFILE?.simulation?.crimeCharge || 'NBTK-1');
const NPC_TAXI = !!PROFILE?.simulation?.npcTaxi, NPC_TAXI_PER_SHIFT = Number(PROFILE?.simulation?.npcTaxiPerShift ?? 3);
// CORE 10.1: a bányász darabbér EGYSÉGENKÉNT értendő (rates.resource NFt/egység); az aktív óra = teljesített kitermelés × feladatidő
const MINING_TASK_MIN = Number(PROFILE?.simulation?.miningTaskMinutes ?? 45), MINING_TASKS_PER_SHIFT = Number(PROFILE?.simulation?.miningTasksPerShift ?? 1);
const P_FAIL = 0.2, P_ARREST = Number(process.env.SIM_P_ARREST || 0.12), CRIME_RUN_MIN = 45, SHIFT_H = 6;
const POP = { TAXI: 40, BANYA: 40, UT: 20, ALLAM: 60, CRIME: 30, MIXED: 20, UGYFEL: 90 };
let seed = 90090; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

let app: any, http: any, pg: Client, core: any, OT = '';
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `sim90-${randomUUID()}`;
type P = { token: string; cid: string; uuid: string; path: string; contract?: string; biz?: any; hours: number; jailMin: number; runs: number; ok: number; arrests: number; tasks: number };
const ok = (r: any) => { if (r.status !== 200 && r.status !== 201) throw new Error(`${r.status} ${JSON.stringify(r.body)}`); return r; };
const setS = (k: string, value: number) => http.patch(`/api/admin/settings/${k}`).set(auth(OT)).send({ value, reason: 'CORE 9.0 szimuláció' }).expect(200);
const addDays = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
let bridgeKey = '', bridgeSecret = '';
async function bridge(type: string, payload: any) {
  const raw = JSON.stringify({ eventId: `sim90-${randomUUID()}`, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(bridgeSecret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
  return (await http.post('/api/bridge/v1/events').set('Content-Type', 'application/json').set('X-Bridge-Key', bridgeKey).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw)).body;
}
let ci = 0;
async function makeChar(path: string, money = '300000'): Promise<P> {
  const i = ci++; const u = await newUser(app, { name: `s90${path.toLowerCase()}${i}` });
  const uid = (await http.get('/api/auth/me').set(auth(u.token))).body.id;
  await http.post(`/api/admin/users/${uid}/role`).set(auth(OT)).send({ role: 'PLAYER', reason: 'szimuláció' }).expect(200);
  await pg.query('UPDATE users SET is_test=true WHERE id=$1', [uid]);
  const token = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: u.name, password: u.password }).expect(200)).body.accessToken;
  const c = ok(await http.post('/api/characters').set(auth(token)).send({ lastName: 'Modell', firstName: ['Ádám', 'Bea', 'Csaba', 'Dóra', 'Ede', 'Flóra', 'Gábor', 'Hanna'][i % 8], birthDate: '1990-01-01', gender: i % 2 ? 'NO' : 'FERFI', address: 'IX. kerület, Modell utca 9.' }));
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  await http.post('/api/admin/economy/grant').set(auth(OT)).send({ characterId: c.body.id, amount: money, reason: 'Szimuláció: egységes kezdőtőke', idempotencyKey: key() }).expect(200);
  await pg.query(`INSERT INTO character_licenses(character_id, type, status) VALUES ($1,'JOGOSITVANY_B','VALID'), ($1,'GEPKEZELO','VALID'), ($1,'HALASZJEGY','VALID') ON CONFLICT DO NOTHING`, [uuid]);
  return { token, cid: c.body.id, uuid, path, hours: 0, jailMin: 0, runs: 0, ok: 0, arrests: 0, tasks: 0 };
}
let locN = 0;
const loc = async (type: string, name: string) => ok(await http.post('/api/admin/map/locations').set(auth(OT)).send({ type, name: `${name} ${++locN}`, address: `IX. kerület, ${name} ${locN}.`, district: 'IX.', x: 50 + locN, y: 60 + locN, reason: 'CORE 9.0 szimuláció' })).body.publicId;
async function company(owner: P, name: string, wh = false) {
  const b = ok(await http.post('/api/businesses').set(auth(owner.token)).send({ characterId: owner.cid, name, legalForm: 'KFT', capital: '3000000', hqLocationId: await loc('WORKPLACE', name), idempotencyKey: key() })).body.publicId;
  const site = wh ? ok(await http.post(`/api/businesses/${b}/sites`).set(auth(owner.token)).send({ characterId: owner.cid, locationId: await loc('WAREHOUSE', `${name} raktár`), kind: 'WAREHOUSE' })).body.siteId : null;
  return { b, site, id: (await pg.query('SELECT id FROM businesses WHERE public_id=$1', [b])).rows[0].id, owner };
}
async function hire(B: any, wk: P, job: string, prof: string, extra: any = {}) {
  const p = ok(await http.post('/api/jobs/postings').set(auth(B.owner.token)).send({ characterId: B.owner.cid, businessId: B.b, jobCode: job, profession: prof, slots: 50, ...extra })).body;
  const a = ok(await http.post(`/api/jobs/postings/${p.publicId || p.posting || p.id}/apply`).set(auth(wk.token)).send({ characterId: wk.cid })).body;
  return ok(await http.post(`/api/jobs/applications/${a.applicationId}/decide`).set(auth(B.owner.token)).send({ characterId: B.owner.cid, accept: true })).body.contract as string;
}
const w = (p: P, url: string, body: any = {}) => http.post(`/api/work/${url}`).set(auth(p.token)).send({ characterId: p.cid, ...body });
const age = (task: string) => pg.query(`UPDATE wf_tasks SET state_at = now() - interval '2 hours' WHERE public_id=$1`, [task]);
async function shiftOn(p: P) {
  const r = await w(p, 'shifts/start', { contract: p.contract }); if (r.status !== 200) return false;
  await bridge('WORK_PRESENCE', { characterId: p.cid, contract: p.contract });
  await pg.query(`UPDATE work_shifts s SET presence_verified_at = now() - interval '${SHIFT_H} hours', started_at = now() - interval '${SHIFT_H} hours', last_activity_at = now() FROM employment_contracts e WHERE e.id=s.contract_id AND e.public_id=$1 AND s.ended_at IS NULL`, [p.contract]);
  return true;
}
async function shiftOff(p: P, activeH = SHIFT_H) {
  // a Mock adapter percvödrös aktivitásának összesített megfelelője (modellegyszerűsítés)
  await pg.query(`UPDATE work_shifts s SET active_minutes = ${SHIFT_H * 60}, last_activity_at = now() FROM employment_contracts e WHERE e.id=s.contract_id AND e.public_id=$1 AND s.ended_at IS NULL AND s.status='ACTIVE'`, [p.contract]);
  await w(p, 'shifts/end', { contract: p.contract }); p.hours += activeH;
}
const runRow = async (id: string) => (await pg.query('SELECT * FROM crime_runs WHERE public_id=$1', [id])).rows[0];
async function crime(p: P, shops: string[]) {
  for (let a = 0; a < 4; a++) {
    const r = await http.post('/api/uw/runs').set(auth(p.token)).send({ characterId: p.cid, def: 'BOLTRABLAS', location: shops[Math.floor(rnd() * shops.length)], idempotencyKey: key() });
    if (r.status !== 200 && r.status !== 201) {
      if (r.body.code === 'MISSING_ITEM') { let b = await http.post('/api/uw/market/trade').set(auth(p.token)).send({ characterId: p.cid, item: 'MASZK', quantity: 1, side: 'BUY', payFrom: 'DIRTY_CASH', idempotencyKey: key() });
        if (b.status !== 200) b = await http.post('/api/uw/market/trade').set(auth(p.token)).send({ characterId: p.cid, item: 'MASZK', quantity: 1, side: 'BUY', payFrom: 'CASH', idempotencyKey: key() }); if (b.status === 200) continue; return false; }
      if (/COOLDOWN|LOCATION|DAILY|CAP|LIMIT/.test(r.body.code || '')) continue; return false; }
    const id = r.body.id; p.runs++; p.hours += CRIME_RUN_MIN / 60;
    if ((await http.post('/api/uw/runs/start').set(auth(p.token)).send({ characterId: p.cid, run: id })).status !== 200) return false;
    const fail = rnd() < P_FAIL;
    for (let g = 0; g < 8; g++) {
      const rr = await runRow(id); if (rr.state !== 'ACTIVE') break;
      const st = (await pg.query('SELECT stages FROM crime_defs WHERE code=$1', [rr.def_code])).rows[0].stages[rr.stage_index];
      if (st.physical) { await bridge('CRIME_STEP', { characterId: p.cid, runId: id, stage: st.code }); continue; }
      const s = ok(await http.post('/api/uw/runs/stage').set(auth(p.token)).send({ characterId: p.cid, run: id, idempotencyKey: key() })).body;
      const sol = core.puzzle(rr.seed, `stage${rr.stage_index}`, st.minigame.type, st.minigame.difficulty).solution;
      if (st.minigame.type === 'IDOZITES') await pg.query(`UPDATE interaction_runs SET started_at = now() - ($2 || ' milliseconds')::interval, completes_at = now() - interval '1 second' WHERE public_id=$1`, [s.interaction.id, String(fail ? sol.targetMs * 3 : sol.targetMs)]);
      else await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [s.interaction.id]);
      const ans = st.minigame.type === 'IDOZITES' ? null : fail ? (Array.isArray(sol) ? [...sol].reverse() : { wrong: true }) : sol;
      const sub = await http.post('/api/uw/runs/submit').set(auth(p.token)).send({ characterId: p.cid, run: id, interactionId: s.interaction.id, answer: ans });
      if (fail && sub.status === 200 && (await runRow(id)).state === 'ACTIVE') { await http.post('/api/uw/runs/abort').set(auth(p.token)).send({ characterId: p.cid, run: id }); break; }
    }
    await pg.query(`DELETE FROM crime_cooldowns`);
    if ((await runRow(id)).state === 'SUCCEEDED') { p.ok++; return true; } return false;
  }
  return false;
}
let PROS: P, JUDGE: P;
async function arrest(p: P) {
  const f = ok(await http.post('/api/gov/justice/cases').set(auth(PROS.token)).send({ characterId: PROS.cid, kind: 'CRIMINAL', title: 'Bolti lopás (szimuláció)', defendant: p.cid, charges: [CHARGE] })).body;
  ok(await http.post(`/api/gov/justice/cases/${f.publicId}/manage`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, judge: JUDGE.cid }));
  // CORE 9.6: a szimulált bíró a HATÁLYOS jogszabály sávjából szab (alsó határ + a sáv SIM_FINE_SPREAD hányadáig), nem rögzített összegből
  const law = (await pg.query(`SELECT fine_min::bigint fmin, fine_max::bigint fmax, jail_min_minutes jmin, jail_max_minutes jmax FROM laws WHERE code=$1 AND valid_to IS NULL`, [CHARGE])).rows[0];
  const spread = Number(process.env.SIM_FINE_SPREAD || PROFILE?.simulation?.fineSpread || 0.2);
  const fine = String(Math.round((Number(law.fmin) + rnd() * spread * (Number(law.fmax) - Number(law.fmin))) / 5000) * 5000 || Number(law.fmin));
  const jail = Math.max(1, Math.round(law.jmin + rnd() * spread * (law.jmax - law.jmin)));
  ok(await http.post(`/api/gov/justice/cases/${f.publicId}/verdict`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, outcome: 'GUILTY', fineAmount: fine, jailMinutes: jail, reasoning: 'Szimulált eljárás (fiktív).', waiveAppeal: true }));
  p.arrests++; p.jailMin += jail; p.hours += jail / 60;
  for (const x of (ok(await http.get(`/api/gov/citizen/fines?characterId=${p.cid}`).set(auth(p.token))).body.items || []).filter((x: any) => x.status !== 'PAID'))
    await http.post(`/api/gov/citizen/fines/${x.public_id}/pay`).set(auth(p.token)).send({ characterId: p.cid, payFrom: 'CHECKING' });
}

beforeAll(async () => {
  const c = new Client({ connectionString: 'postgresql://postgres@localhost:5432/postgres' }); await c.connect();
  await c.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()`, [SIM_DB_NAME]);
  await c.query(`DROP DATABASE IF EXISTS ${SIM_DB_NAME}`); await c.query(`CREATE DATABASE ${SIM_DB_NAME}`); await c.end();
  await runMigrations(SIM_DB, undefined, () => {});
  pg = new Client({ connectionString: SIM_DB }); await pg.connect();
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer());
  core = app.get(UwCore);
  const { RedisService } = require('../../src/db/redis.service'); await app.get(RedisService).client.flushdb();
}, 600000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

it(`CORE 9.0 szimuláció: ${DAYS} nap, ≥300 karakter, civil / üzleti / állami / bűnözői életutak`, async () => {
  const o = await newUser(app, { name: 'sim90owner' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='sim90owner'`);
  OT = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'sim90owner', password: o.password }).expect(200)).body.accessToken;
  await http.post('/api/admin/economy/mint').set(auth(OT)).send({ amount: '100000000000', reason: 'Szimuláció kezdő pénzkínálat', idempotencyKey: 'sim90-mint' }).expect(200);
  for (const [k, v] of [['crime_newbie_min_age_h', 0], ['crime_victim_protect_h', 0], ['prison_routine_enforced', 0], ['edu_requirements_enabled', 0], ['max_businesses_per_character', 10], ['demand_test_only_profiles', 0]] as [string, number][]) await setS(k, v);
  if (PROFILE) {
    for (const [k, v] of Object.entries(PROFILE.settings || {})) await setS(k, Number(v));
    if (NPC_TAXI) await setS('demand_test_only_profiles', 1);   // szimuláció: a NPC-utas profil (élesben tulajdonosi döntés)
    for (const law of PROFILE.laws || []) ok(await http.post('/api/owner/state/laws').set(auth(OT)).send({ ...law, reason: `Profil: ${PROFILE.name}` }));
    for (const [code, d] of Object.entries(PROFILE.demandProfiles || {})) ok(await http.patch(`/api/owner/work/demand/profiles/${code}`).set(auth(OT)).send({ ...(d as any), reason: `Profil: ${PROFILE.name}` }));
    const nodes = (await pg.query(`SELECT code, regen_per_day FROM resource_nodes`)).rows;
    for (const n of nodes) { const f = (PROFILE.resourceNodes?.[n.code] || PROFILE.resourceNodes?.['*'] || {}).regenFactor; if (f) ok(await http.patch(`/api/owner/work/resources/${n.code}`).set(auth(OT)).send({ regenPerDay: Math.round(n.regen_per_day * f), reason: `Profil: ${PROFILE.name}` })); }
  }
  // SIM_SET a profil UTÁN: a futásonkénti felülírás nyer (CORE 10.1 javítás – korábban a profil felülírta)
  for (const kv of (process.env.SIM_SET || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); await setS(k.trim(), Number(v)); }
  const cl = ok(await http.post('/api/owner/economy/bridge/clients').set(auth(OT)).send({ name: 'Szimuláció 9.0 Mock', mode: 'MOCK', reason: 'CORE 9.0 szimuláció' })).body; bridgeKey = cl.keyId; bridgeSecret = cl.secret;
  const shops: string[] = []; for (let i = 0; i < 30; i++) shops.push(await loc(i % 3 ? 'SHOP' : 'FUEL', 'Szimulációs üzlet'));
  const rank = async (inst: string, code: string) => String((await pg.query(`SELECT r.id FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code=$1 AND r.code=$2`, [inst, code])).rows[0].id);
  const hireInst = async (p: P, inst: string, r: string) => http.post(`/api/owner/state/institutions/${inst}/members`).set(auth(OT)).send({ target: p.cid, rankId: await rank(inst, r), reason: 'szimuláció' }).expect(200);
  PROS = await makeChar('STAFF'); JUDGE = await makeChar('STAFF'); const COP1 = await makeChar('STAFF'), COP2 = await makeChar('STAFF');
  await hireInst(PROS, 'UGYESZSEG', 'UGYESZ'); await hireInst(JUDGE, 'BIROSAG', 'BIRO'); await hireInst(COP1, 'RENDORSEG', 'JARORI'); await hireInst(COP2, 'RENDORSEG', 'JARORI');
  for (const p of [COP1, COP2]) await http.post('/api/gov/institutions/duty/start').set(auth(p.token)).send({ characterId: p.cid, institutionId: 'RENDORSEG' }).expect(200);
  const inst = (await pg.query(`SELECT id, code FROM institutions WHERE code='ONKORMANYZAT'`)).rows[0];
  ok(await http.post(`/api/owner/state/institutions/${inst.code}/budget`).set(auth(OT)).send({ amount: '500000000', idempotencyKey: key(), reason: 'Bérkeret (szimuláció)' }));
  // cégek és tulajdonosaik
  const OWN: P[] = []; const mkOwner = async () => { const x = await makeChar('CEG', '40000000'); OWN.push(x); return x; };
  const TAXICO = await Promise.all([0, 1, 2, 3].map(async (i) => company(await mkOwner(), `Szim Taxi ${i}`)));
  // CORE 10.1: a profil megadhatja a bányászati lelőhelyeket (kezdő bányász életút); egyébként a 9.0-s vegyes nyersanyag-lista
  const RES_NODES: string[][] = PROFILE?.simulation?.miningNodes ? PROFILE.simulation.miningNodes.map((n: string) => [n, 'BANYASZ'])
    : [['BANYA_HOMOK', 'BANYASZ'], ['BANYA_MESZKO', 'BANYASZ'], ['ERDO_BUKK', 'ERDESZ'], ['TO_BALATONI', 'HALASZ'], ['HULL_VIII', 'HULLADEKGYUJTO']];
  const RES = await Promise.all(RES_NODES.map(async ([node, prof], i) => ({ node, prof, B: await company(await mkOwner(), `Szim Nyersanyag ${i}`, true) })));
  const ROADCO = await Promise.all([0, 1].map(async (i) => company(await mkOwner(), `Szim Útkezelő ${i}`)));
  const people: P[] = [];
  const mk = async (path: string, n: number) => { for (let i = 0; i < n; i++) people.push(await makeChar(path)); };
  for (const [k, n] of Object.entries(POP)) await mk(k, n);
  const by = (k: string) => people.filter((p) => p.path === k);
  for (const [i, p] of by('TAXI').entries()) { p.biz = TAXICO[i % 4]; p.contract = await hire(p.biz, p, 'TAXIS', 'TAXIS', { rate: String(RATES.taxi), commissionBps: RATES.taxiCommissionBps }); }
  for (const [i, p] of by('BANYA').entries()) { const r = RES[i % RES.length]; p.biz = { ...r.B, node: r.node }; p.contract = await hire(r.B, p, r.prof, r.prof, { rate: String(RATES.resource) }); }
  for (const [i, p] of by('UT').entries()) { p.biz = ROADCO[i % 2]; p.contract = await hire(p.biz, p, 'KOZUTKEZELO', 'KOZUTKEZELO', { rate: String(RATES.road) }); }
  for (const p of [...by('ALLAM'), ...by('MIXED')]) { p.contract = `MSZ-S90-${p.cid}`;
    await pg.query(`INSERT INTO employment_contracts(public_id, job_code, character_id, pay_type, rate, institution_id) VALUES ($1,'GYARI',$2,'HOURLY',$4,$3)`, [p.contract, p.uuid, inst.id, RATES.state]); }
  // munkaeszköz a lelőhelyekhez (valódi tárgy a kezdőkészletben)
  for (const p of by('BANYA')) { const tool = (await pg.query(`SELECT required_tool FROM resource_nodes WHERE code=$1`, [p.biz.node])).rows[0].required_tool;
    if (tool) await core.tx((t: any) => core.k.give(t, p.uuid, tool, 1)).catch(() => null); }
  const crims = people.filter((x) => x.path === 'CRIME' || x.path === 'MIXED');
  const gid = ok(await http.post('/api/uw/groups').set(auth(crims[0].token)).send({ characterId: crims[0].cid, kind: 'GANG', name: 'Szim90 Banda', tag: 'S90', idempotencyKey: key() })).body.id;
  // két banda (taglétszám-korlát), mindenki bandatag → a zárt feketepiac mindenkinek elérhető
  const gid2 = ok(await http.post('/api/uw/groups').set(auth(crims[25].token)).send({ characterId: crims[25].cid, kind: 'GANG', name: 'Szim90 Banda 2', tag: 'S92', idempotencyKey: key() })).body.id;
  for (const [i, p] of crims.entries()) { if (i === 0 || i === 25) continue; const lead = i < 25 ? crims[0] : crims[25], g = i < 25 ? gid : gid2;
    const inv = ok(await http.post('/api/uw/groups/invite').set(auth(lead.token)).send({ characterId: lead.cid, group: g, target: p.cid })).body.invite;
    ok(await http.post('/api/uw/groups/invite/respond').set(auth(p.token)).send({ characterId: p.cid, invite: inv, accept: true })); }
  for (const p of crims) await http.post('/api/uw/market/trade').set(auth(p.token)).send({ characterId: p.cid, item: 'MASZK', quantity: 1, side: 'BUY', payFrom: 'CASH', idempotencyKey: key() });
  ok(await http.post('/api/owner/work/demand/fund').set(auth(OT)).send({ amount: '30000000', idempotencyKey: key(), note: 'Szimuláció induló keret' }));
  const total = people.length + OWN.length + 4; expect(total).toBeGreaterThanOrEqual(300);
  const jobs = app.get(JobsService), eco = app.get(UwEconomyService), prod = app.get(ProductionService), dm = app.get(DemandService), rs = app.get(ResourceService);
  const stockValue = async (bizId: string) => BigInt((await pg.query(`SELECT COALESCE(sum(st.quantity * i.base_price),0)::text v FROM stock st JOIN business_sites s ON s.id=st.site_id JOIN item_catalog i ON i.code=st.item_code WHERE s.business_id=$1`, [bizId])).rows[0].v);
  const bizBal = async (bizId: string) => BigInt((await pg.query(`SELECT a.balance::text b FROM businesses b JOIN ledger_accounts a ON a.id=b.account_id WHERE b.id=$1`, [bizId])).rows[0].b);
  const allBiz = [...TAXICO, ...RES.map((r) => r.B), ...ROADCO];
  const biz0 = new Map<string, bigint>(); for (const B of allBiz) biz0.set(B.id, (await bizBal(B.id)) + (await stockValue(B.id)));
  const start = core.gameDay(); const orig = UwCore.prototype.gameDay; const days: any[] = [];
  days.push({ day: 0, vday: start, snapshot: await eco.snapshot(start) });
  const customers = by('UGYFEL').concat(by('ALLAM'));
  try {
    for (let d = 1; d <= DAYS; d++) {
      const vday = addDays(start, d); UwCore.prototype.gameDay = () => vday;
      const day: any = { day: d, vday, rides: 0, extracted: 0, depleted: 0, roadTasks: 0, crimeOk: 0, crimeRuns: 0, arrests: 0, npc: null };
      await pg.query(`UPDATE resource_nodes SET last_regen = last_regen - 1`); await rs.regen();
      day.npc = await dm.generate(vday);
      // taxi: napi 2 fuvar sofőrönként, ügyfél a civil állományból
      for (const p of by('TAXI')) {
        if (!(await shiftOn(p))) continue;
        await w(p, 'taxi/availability', { status: 'AVAILABLE' });
        for (let k = 0; k < 2; k++) {
          const c = customers[Math.floor(rnd() * customers.length)];
          await pg.query(`UPDATE taxi_rides SET status='CANCELLED' WHERE customer_character_id=$1 AND status IN ('REQUESTED','ASSIGNED')`, [c.uuid]);
          const r = await w(c, 'taxi/request', { from: 'Szimulációs indulási cím', to: 'Szimulációs célcím', company: p.biz.b, via: 'PHONE' });
          if (r.status !== 200 || r.body.status !== 'ASSIGNED') continue;
          const t = (await pg.query(`SELECT public_id, assignee_character_id FROM wf_tasks WHERE order_ref=$1`, [`TAXI:${r.body.ride}`])).rows[0];
          const drv = people.find((x) => x.uuid === t.assignee_character_id)!;
          await bridge('WORK_EVENT', { characterId: drv.cid, task: t.public_id, event: 'TAXI_PICKUP' }); await age(t.public_id);
          const e = await bridge('WORK_EVENT', { characterId: drv.cid, task: t.public_id, event: 'TAXI_DROPOFF', data: { distanceM: 2000 + Math.floor(rnd() * 8000), durationS: 300 + Math.floor(rnd() * 1200) } });
          if (e.status === 'ACCEPTED') { day.rides++; drv.tasks++; }
        }
        // CORE 9.5 profil: fedezett NPC-utasok (NPC-keresleti keretből, letétből fizetve) – a cégvezető elfogadja, a műszakban lévő sofőr teljesíti
        if (NPC_TAXI) for (const o of (await pg.query(`SELECT o.public_id FROM npc_orders o JOIN demand_profiles d ON d.code=o.profile_code WHERE d.kind='TAXI' AND o.status='OPEN' LIMIT $1`, [NPC_TAXI_PER_SHIFT])).rows) {
          const a = await w(p.biz.owner, `demand/${o.public_id}/accept`, { business: p.biz.b }); if (a.status !== 200 || !a.body.ride) continue;
          const t = (await pg.query(`SELECT public_id, assignee_character_id FROM wf_tasks WHERE order_ref=$1`, [`TAXI:${a.body.ride}`])).rows[0]; if (!t || t.assignee_character_id !== p.uuid) continue;
          await bridge('WORK_EVENT', { characterId: p.cid, task: t.public_id, event: 'TAXI_PICKUP' }); await age(t.public_id);
          const e = await bridge('WORK_EVENT', { characterId: p.cid, task: t.public_id, event: 'TAXI_DROPOFF', data: { distanceM: 3000 + Math.floor(rnd() * 6000), durationS: 400 + Math.floor(rnd() * 900) } });
          if (e.status === 'ACCEPTED') { day.rides++; day.npcRides = (day.npcRides || 0) + 1; p.tasks++; }
        }
        await shiftOff(p);
      }
      // nyersanyag: napi 1 kitermelés dolgozónként a véges lelőhelyből
      for (const p of by('BANYA')) {
        if (!(await shiftOn(p))) continue;
        let done = 0;
        for (let k = 0; k < MINING_TASKS_PER_SHIFT; k++) {
          const x = await w(p, 'resources/extract', { node: p.biz.node, siteId: p.biz.site });
          if (x.status !== 200) { if (x.body?.code === 'STOCK_FULL') day.stockFull = (day.stockFull || 0) + 1; break; }
          await age(x.body.task);
          const e = await bridge('WORK_EVENT', { characterId: p.cid, task: x.body.task, event: 'RESOURCE_GATHERED', data: { qty: 100000 } });
          if (e.status === 'ACCEPTED') { await age(x.body.task); if ((await w(p, `tasks/${x.body.task}/advance`, { to: 'STORED' })).status === 200) { day.extracted++; p.tasks++; done++; } }
          else { day.depleted++; await w(p, `tasks/${x.body.task}/cancel`, {}); break; }
        }
        await shiftOff(p, (done * MINING_TASK_MIN) / 60);
      }
      // CORE 10.1: keresletalapú termelés – a bányacégek a raktári készletből teljesítik az NPC nyersanyag-felvásárlást
      if (PROFILE?.simulation?.rawSupply) for (const r of RES) {
        const item = (await pg.query(`SELECT item_code FROM resource_nodes WHERE code=$1`, [r.node])).rows[0].item_code;
        for (const o of (await pg.query(`SELECT o.public_id FROM npc_orders o JOIN demand_profiles p ON p.code=o.profile_code WHERE p.kind='RAW_SUPPLY' AND o.status='OPEN' LIMIT 2`)).rows) {
          const a = await w(r.B.owner, `demand/${o.public_id}/accept`, { business: r.B.b, item, siteId: r.B.site }); if (a.status === 200) day.rawSales = (day.rawSales || 0) + 1; } }
      // közútkezelés: az NPC-kereslet ROADWORK megrendeléseit a cégek elvállalják, a dolgozók teljesítik
      for (const R of ROADCO) for (const o of (await pg.query(`SELECT o.public_id FROM npc_orders o JOIN demand_profiles p ON p.code=o.profile_code WHERE p.kind='ROADWORK' AND o.status='OPEN' LIMIT 2`)).rows)
        await w(R.owner, `demand/${o.public_id}/accept`, { business: R.b });
      for (const p of by('UT')) {
        if (!(await shiftOn(p))) continue;
        const t = (await pg.query(`SELECT public_id FROM wf_tasks WHERE profession_code='KOZUTKEZELO' AND state='OPEN' AND business_id=$1 LIMIT 1`, [p.biz.id])).rows[0];
        if (t && (await w(p, `tasks/${t.public_id}/claim`)).status === 200) { await age(t.public_id);
          if ((await bridge('WORK_EVENT', { characterId: p.cid, task: t.public_id, event: 'ROADWORK_DONE' })).status === 'ACCEPTED') { day.roadTasks++; p.tasks++; } }
        await shiftOff(p);
      }
      // állami alkalmazottak (8 óra) és vegyes életút (4 óra + 1 akció)
      for (const p of [...by('ALLAM'), ...by('MIXED')]) {
        const inJail = (await pg.query(`SELECT 1 FROM inmates WHERE character_id=$1 AND status='IN_CUSTODY'`, [p.uuid])).rowCount; if (inJail) continue;
        const min = p.path === 'ALLAM' ? 480 : 240; const cid = (await pg.query(`SELECT id FROM employment_contracts WHERE public_id=$1`, [p.contract])).rows[0].id;
        await jobs.shiftStart(cid, 'MOCK_ADAPTER'); await jobs.shiftEnd(cid, { minutes: min }); p.hours += min / 60;
      }
      for (const p of crims) {
        if ((await pg.query(`SELECT 1 FROM inmates WHERE character_id=$1 AND status='IN_CUSTODY'`, [p.uuid])).rowCount) continue;
        const tries = p.path === 'CRIME' ? 2 : 1;
        for (let k = 0; k < tries; k++) { day.crimeRuns++; if (!(await crime(p, shops))) continue; day.crimeOk++; if (rnd() < P_ARREST) { await arrest(p); day.arrests++; break; } }
        const dirty = BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text b FROM ledger_accounts WHERE owner_type='CHARACTER' AND owner_id=$1 AND kind='DIRTY_CASH'`, [p.uuid])).rows[0].b);
        if (dirty > 20000n) await http.post('/api/uw/launder').set(auth(p.token)).send({ characterId: p.cid, amount: (dirty / 2n).toString(), idempotencyKey: key() });
      }
      // bérfizetés minden munkáltatónál (a meglévő bérszámfejtés + Job Engine kiegészítők)
      for (const B of allBiz) await jobs.runPayroll({ businessId: B.id }, null, `s90-${vday}`).catch(() => null);
      await jobs.runPayroll({ businessId: null, institutionId: inst.id }, null, `s90-${vday}`);
      // nap vége: 24 órás ablakok öregítése + ütemek
      await pg.query(`UPDATE crime_runs SET created_at = created_at - interval '1 day', started_at = started_at - interval '1 day', finished_at = finished_at - interval '1 day', deadline_at = deadline_at - interval '1 day'`);
      await pg.query(`UPDATE laundering_jobs SET ready_at = ready_at - interval '1 day', created_at = created_at - interval '1 day' WHERE status='PENDING'`);
      await pg.query(`UPDATE blackmarket_items SET restocked_at = restocked_at - interval '1 day'`);
      await pg.query(`UPDATE inmates SET last_tick_at = last_tick_at - interval '1 day' WHERE status='IN_CUSTODY'`);
      await pg.query(`UPDATE npc_sources SET last_reset = last_reset - 1`);
      await pg.query(`UPDATE npc_orders SET expires_at = expires_at - interval '1 day' WHERE status='OPEN'`); await dm.expire();
      await pg.query(`UPDATE wf_tasks SET started_at = started_at - interval '1 day' WHERE started_at > now() - interval '1 day'`);
      await pg.query(`DELETE FROM crime_cooldowns`);
      ok(await http.post('/api/uw/owner/tick').set(auth(OT))); ok(await http.post('/api/prison-life/owner/tick').set(auth(OT)));
      await prod.adjustPrices(vday).catch(() => null);
      day.snapshot = await eco.snapshot(vday);
      day.demand = { balance: (await pg.query(`SELECT balance::text b FROM ledger_accounts WHERE owner_id IS NULL AND kind='NPC_DEMAND'`)).rows[0].b, escrow: (await pg.query(`SELECT balance::text b FROM ledger_accounts WHERE owner_id IS NULL AND kind='NPC_DEMAND_ESCROW'`)).rows[0].b };
      day.nodes = (await pg.query(`SELECT code, available FROM resource_nodes WHERE code = ANY($1) ORDER BY code`, [RES.map((r) => r.node)])).rows;
      day.stock = (await pg.query(`SELECT st.item_code, sum(st.quantity)::int q FROM stock st JOIN business_sites s ON s.id=st.site_id WHERE s.business_id = ANY($1::uuid[]) GROUP BY 1 ORDER BY 1`, [RES.map((r) => r.B.id)])).rows;
      day.emitted = (await pg.query(`SELECT total::text FROM uw_emission_days WHERE day=$1`, [vday])).rows[0]?.total || '0';
      days.push(day);
      // eslint-disable-next-line no-console
      console.log(`nap ${d}/${DAYS}: fuvar ${day.rides}, kitermelés ${day.extracted} (kimerült ${day.depleted}, felvásárlás ${day.rawSales || 0}), út ${day.roadTasks}, akció ${day.crimeOk}/${day.crimeRuns}, lebukás ${day.arrests}, NPC ${JSON.stringify(day.npc)}`);
    }
  } finally { UwCore.prototype.gameDay = orig; }
  // életutak: főkönyvi nettó (kezdőtőke nélkül) / órák
  const ids = people.map((p) => p.uuid);
  const flows = (await pg.query(`SELECT a.owner_id, e.type, sum(p.amount)::text amount FROM postings p JOIN journal_entries e ON e.id=p.entry_id JOIN ledger_accounts a ON a.id=p.account_id
    WHERE a.owner_type='CHARACTER' AND a.owner_id = ANY($1::uuid[]) GROUP BY 1,2`, [ids])).rows;
  const paths: any = {};
  for (const p of people) {
    const f = flows.filter((x: any) => x.owner_id === p.uuid); const net = f.filter((x: any) => !['GRANT', 'STARTER_GRANT', 'ADMIN_GRANT'].includes(x.type)).reduce((s: bigint, x: any) => s + BigInt(x.amount), 0n);
    const P0 = paths[p.path] || (paths[p.path] = { characters: 0, hours: 0, jailHours: 0, runs: 0, ok: 0, arrests: 0, tasks: 0, net: 0n, byType: {} as any });
    P0.characters++; P0.hours += p.hours; P0.jailHours += p.jailMin / 60; P0.runs += p.runs; P0.ok += p.ok; P0.arrests += p.arrests; P0.tasks += p.tasks; P0.net += net;
    for (const x of f) P0.byType[x.type] = (BigInt(P0.byType[x.type] || 0) + BigInt(x.amount)).toString();
  }
  for (const k of Object.keys(paths)) { const x = paths[k]; x.netPerCharPerDay = Math.round(Number(x.net) / x.characters / DAYS); x.virtualHourly = x.hours > 0 ? Math.round(Number(x.net) / x.hours) : null; x.net = x.net.toString(); x.hours = +x.hours.toFixed(1); x.jailHours = +x.jailHours.toFixed(1); }
  // CORE 9.6: a bűnözői életút pénzügyi bontása – bevétel, kiadás, bírság, elkobzás és az elvesztett munkaidő külön
  const crimeBreakdown: any = {};
  for (const k of ['CRIME', 'MIXED']) { const x = paths[k]; if (!x) continue; const bt = x.byType; const g = (re: RegExp) => Object.entries(bt).filter(([t]) => re.test(t)).reduce((s2: number, [, v]: any) => s2 + Number(v), 0);
    const revenue = g(/^CRIME_PAYOUT$|^FENCE|^LOOT/), purchases = g(/^ILLEGAL_PURCHASE$/), laundering = g(/^LAUNDERING$/), fees = g(/^FEE$/), fines = g(/^FINE$/), confiscation = g(/CONFISC|SEIZ/);
    const lostHours = x.jailHours, refRate = RATES.state, lostWork = Math.round(lostHours * refRate);
    const crimeNet = revenue + purchases + laundering + fines + confiscation;
    crimeBreakdown[k] = { characters: x.characters, runs: x.runs, succeeded: x.ok, arrests: x.arrests, revenue, purchases, laundering, fees, fines, confiscation, jailHours: lostHours,
      lostWorkAtStateRate: -lostWork, crimeNetExclFees: crimeNet, perRun: x.runs ? Math.round(crimeNet / x.runs) : null, perSuccess: x.ok ? Math.round(revenue / x.ok) : null,
      finePerArrest: x.arrests ? Math.round(fines / x.arrests) : null, hourlyCrimeOnly: x.hours ? Math.round(crimeNet / (x.hours - lostHours || 1)) : null, hourlyInclJail: x.hours ? Math.round(crimeNet / x.hours) : null }; }
  const business: any[] = [];
  for (const B of allBiz) { const now = (await bizBal(B.id)) + (await stockValue(B.id)); const name = (await pg.query(`SELECT name FROM businesses WHERE id=$1`, [B.id])).rows[0].name;
    business.push({ name, start: biz0.get(B.id)!.toString(), end: now.toString(), result: (now - biz0.get(B.id)!).toString(), perDay: Math.round(Number(now - biz0.get(B.id)!) / DAYS) }); }
  const verify = ok(await http.get('/api/admin/economy/verify').set(auth(OT))).body;
  const emissions = await eco.emissions(365);
  const out = { generatedAt: new Date().toISOString(), days: DAYS, population: { ...POP, owners: OWN.length, staff: 4, total }, profile: PROFILE ? { name: PROFILE.name, title: PROFILE.title } : null, params: { P_FAIL, P_ARREST, CRIME_RUN_MIN, SHIFT_H, rates: RATES, npcTaxi: NPC_TAXI, taxiRate: `${RATES.taxi} + ${RATES.taxiCommissionBps / 100}% jutalék`, resourceRate: RATES.resource, roadRate: RATES.road, stateRate: 2200 },
    settings: Object.fromEntries((await pg.query(`SELECT key, value::text FROM economy_settings WHERE key LIKE 'crime_%' OR key LIKE 'demand_%' OR key LIKE 'wf_%'`)).rows.map((r: any) => [r.key, r.value])),
    paths, crimeBreakdown, business, daily: days,
    demand: (await pg.query(`SELECT p.kind, count(*)::int total, count(*) FILTER (WHERE o.status='FULFILLED')::int fulfilled, count(*) FILTER (WHERE o.status IN ('EXPIRED','CANCELLED'))::int lost, COALESCE(sum(o.paid),0)::text paid FROM npc_orders o JOIN demand_profiles p ON p.code=o.profile_code GROUP BY 1 ORDER BY 1`)).rows,
    emissions: { unbacked: emissions.unbackedMoneyEmissions, byModule: emissions.byModule },
    ledger: { ok: verify.ok, sum: (await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s } };
  const dir = join(__dirname, '..', '..', '..', '..', 'docs', 'sim'); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${process.env.SIM_FILE || 'wfsim-9.0'}${process.env.SIM_TAG ? '-' + process.env.SIM_TAG : ''}.json`), JSON.stringify(out, null, 2));
  expect(verify.ok).toBe(true); expect(out.ledger.sum).toBe('0'); expect(emissions.unbackedMoneyEmissions).toBe(0);
}, 7200000);
