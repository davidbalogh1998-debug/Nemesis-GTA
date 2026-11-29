/**
 * CORE 7.1 – gazdasági szimuláció (16. pont): ≥30 virtuális nap, KÜLÖN adatbázisban (nemesis_sim), a valódi szolgáltatásokon
 * és HTTP-végpontokon keresztül (ugyanaz a főkönyv, inventory, kibocsátási keret, bíróság, börtön, mint élesben).
 *
 * Futtatás: npx jest --runInBand --forceExit --testRegex 'test/sim/econ.sim.ts$'   (SIM_DAYS=30 alapértelmezés)
 * Kimenet: docs/sim/econsim-7.1.json – ebből készül a docs/GAZDASAGI_SZIMULACIO_7.1.md jelentés.
 *
 * Virtuális idő: a játéknapot (UwCore.gameDay) a szimuláció lépteti; a nap végén a 24 órás ablakokat használó adatok
 * (akciók ideje, várakozások, tisztázás, feketepiaci pótlás, börtönidő) egy nappal „öregednek”. A főkönyvi tételek időbélyege
 * NEM változik (append-only, hash-lánc) – a napi bontás a szimuláció saját mérése és a napi pillanatképek alapján készül.
 * Életutak: LEGAL (napi 8 óra állami munka), CRIME (napi 3 boltrablás, tisztázás, lebukás → bíróság → börtön → börtönmunka),
 * MIXED (napi 4 óra munka + 1 akció). A lebukás valószínűsége modellparaméter (a rendőri RP-t a szimuláció nem játssza el).
 */
import request from 'supertest';
import { Client } from 'pg';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { randomUUID, createHash, createHmac } from 'crypto';
import { env, newUser } from '../helpers';

const SIM_DB = process.env.SIM_DB_URL || 'postgresql://postgres@localhost:5432/nemesis_sim';
process.env.TEST_DB_URL = SIM_DB;
env(); process.env.DATABASE_URL = SIM_DB; process.env.REDIS_URL = 'redis://localhost:6379/6';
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

const DAYS = Number(process.env.SIM_DAYS || 30);
const P_FAIL = 0.2, P_ARREST = Number(process.env.SIM_P_ARREST || 0.12), CRIME_RUN_MIN = 45, PRISON_WORK_MIN = 30;
const N = { LEGAL: 8, CRIME: 8, MIXED: 6 };
let seed = 71071; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

let app: any, http: any, pg: Client, core: any, OT = '';
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `sim-${randomUUID()}`;
type P = { token: string; cid: string; uuid: string; path: string; contract?: string; hours: number; jailMin: number; prisonWorkMin: number; runs: number; ok: number; arrests: number; rebuys?: number };
const ok = (r: any) => { if (r.status !== 200 && r.status !== 201) throw new Error(`${r.status} ${JSON.stringify(r.body)}`); return r; };
const setS = (k: string, value: number) => http.patch(`/api/admin/settings/${k}`).set(auth(OT)).send({ value, reason: 'Gazdasági szimuláció' }).expect(200);
let vday = '';
const addDays = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
let bridgeKey = '', bridgeSecret = '';
async function bridge(type: string, payload: any) {
  const raw = JSON.stringify({ eventId: `sim-${randomUUID()}`, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(bridgeSecret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
  return (await http.post('/api/bridge/v1/events').set('Content-Type', 'application/json').set('X-Bridge-Key', bridgeKey).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw)).body;
}
async function makeChar(path: string, i: number): Promise<P> {
  const u = await newUser(app, { name: `sim${path.toLowerCase()}${i}` });
  const uid = (await http.get('/api/auth/me').set(auth(u.token))).body.id;
  await http.post(`/api/admin/users/${uid}/role`).set(auth(OT)).send({ role: 'PLAYER', reason: 'szimuláció' }).expect(200);
  await pg.query('UPDATE users SET is_test=true WHERE id=$1', [uid]);
  const token = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: u.name, password: u.password }).expect(200)).body.accessToken;
  const c = ok(await http.post('/api/characters').set(auth(token)).send({ lastName: 'Szimuláció', firstName: ['Ádám', 'Bea', 'Csaba', 'Dóra', 'Ede', 'Flóra', 'Gábor', 'Hanna'][i % 8], birthDate: '1990-01-01', gender: i % 2 ? 'NO' : 'FERFI', address: 'IX. kerület, Modell utca 1.' }));
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  // minden életút azonos kezdőtőkével indul (a nettó eredménybe nem számít bele)
  await http.post('/api/admin/economy/grant').set(auth(OT)).send({ characterId: c.body.id, amount: '300000', reason: 'Szimuláció: egységes kezdőtőke', idempotencyKey: key() }).expect(200);
  return { token, cid: c.body.id, uuid, path, hours: 0, jailMin: 0, prisonWorkMin: 0, runs: 0, ok: 0, arrests: 0 };
}
const runRow = async (id: string) => (await pg.query('SELECT * FROM crime_runs WHERE public_id=$1', [id])).rows[0];
async function crime(p: P, shops: string[]) {
  for (let a = 0; a < 4; a++) {
    const loc = shops[Math.floor(rnd() * shops.length)];
    const r = await http.post('/api/uw/runs').set(auth(p.token)).send({ characterId: p.cid, def: 'BOLTRABLAS', location: loc, idempotencyKey: key() });
    if (r.status !== 200 && r.status !== 201) {
      if (r.body.code === 'MISSING_ITEM') { // elkobzás után: pótlás a feketepiacon, valódi pénzért (bandatagként elérhető)
        let b = await http.post('/api/uw/market/trade').set(auth(p.token)).send({ characterId: p.cid, item: 'MASZK', quantity: 1, side: 'BUY', payFrom: 'DIRTY_CASH', idempotencyKey: key() });
        if (b.status !== 200) b = await http.post('/api/uw/market/trade').set(auth(p.token)).send({ characterId: p.cid, item: 'MASZK', quantity: 1, side: 'BUY', payFrom: 'CASH', idempotencyKey: key() });
        if (b.status === 200) { p.rebuys = (p.rebuys || 0) + 1; continue; } return { ok: false, cash: 0n };
      }
      if (/COOLDOWN|LOCATION|DAILY/.test(r.body.code || '')) continue; throw new Error(JSON.stringify(r.body)); }
    const id = r.body.id; p.runs++; p.hours += CRIME_RUN_MIN / 60;
    ok(await http.post('/api/uw/runs/start').set(auth(p.token)).send({ characterId: p.cid, run: id }));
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
    const fin = await runRow(id);
    if (fin.state === 'SUCCEEDED') { p.ok++; return { ok: true, cash: BigInt(fin.outcome?.cash || '0') }; }
    return { ok: false, cash: 0n };
  }
  return { ok: false, cash: 0n };
}

let PROS: P, JUDGE: P;
async function arrest(p: P) {
  const f = ok(await http.post('/api/gov/justice/cases').set(auth(PROS.token)).send({ characterId: PROS.cid, kind: 'CRIMINAL', title: 'Rablás (szimuláció)', defendant: p.cid, charges: ['NBTK-1'] })).body;
  ok(await http.post(`/api/gov/justice/cases/${f.publicId}/manage`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, judge: JUDGE.cid }));
  const jail = 60 + Math.floor(rnd() * 4) * 30, fine = String(50000 + Math.floor(rnd() * 5) * 25000);
  ok(await http.post(`/api/gov/justice/cases/${f.publicId}/verdict`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, outcome: 'GUILTY', fineAmount: fine, jailMinutes: jail, reasoning: 'Szimulált eljárás (fiktív).', waiveAppeal: true }));
  p.arrests++; p.jailMin += jail; p.hours += jail / 60;
  for (const x of (ok(await http.get(`/api/gov/citizen/fines?characterId=${p.cid}`).set(auth(p.token))).body.items || []).filter((x: any) => x.status !== 'PAID'))
    await http.post(`/api/gov/citizen/fines/${x.public_id}/pay`).set(auth(p.token)).send({ characterId: p.cid, payFrom: 'CHECKING' });
  // börtönben: munkakör + 2 munkaműszak (szerveroldali beszámítás, bér a BV költségvetéséből)
  await http.post('/api/prison-life/job').set(auth(p.token)).send({ characterId: p.cid, job: 'KONYHA' });
  for (let i = 0; i < 2; i++) {
    const s = await http.post('/api/life/interactions/start').set(auth(p.token)).send({ characterId: p.cid, code: 'BORTON_MUNKA', target: {}, idempotencyKey: key() });
    if (s.status !== 200) break;
    await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [s.body.id]);
    if ((await http.post(`/api/life/interactions/${s.body.id}/complete`).set(auth(p.token)).send({ characterId: p.cid })).status === 200) p.prisonWorkMin += PRISON_WORK_MIN;
  }
}

beforeAll(async () => {
  const c = new Client({ connectionString: 'postgresql://postgres@localhost:5432/postgres' }); await c.connect();
  await c.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='nemesis_sim' AND pid<>pg_backend_pid()`);
  await c.query('DROP DATABASE IF EXISTS nemesis_sim'); await c.query('CREATE DATABASE nemesis_sim'); await c.end();
  await runMigrations(SIM_DB, undefined, () => {});
  pg = new Client({ connectionString: SIM_DB }); await pg.connect();
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer());
  core = app.get(UwCore);
  const { RedisService } = require('../../src/db/redis.service'); await app.get(RedisService).client.flushdb();
}, 300000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

it(`gazdasági szimuláció: ${DAYS} virtuális nap, legális / illegális / vegyes életutak`, async () => {
  const o = await newUser(app, { name: 'simowner' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='simowner'`);
  OT = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'simowner', password: o.password }).expect(200)).body.accessToken;
  await http.post('/api/admin/economy/mint').set(auth(OT)).send({ amount: '100000000000', reason: 'Szimuláció kezdő pénzkínálat', idempotencyKey: 'sim-mint' }).expect(200);
  for (const [k, v] of [['crime_newbie_min_age_h', 0], ['crime_victim_protect_h', 0], ['prison_routine_enforced', 0]] as [string, number][]) await setS(k, v);
  // forgatókönyv-specifikus tulajdonosi beállítások (SIM_SET="kulcs=érték,kulcs=érték") – ugyanazon az API-n, mint élesben
  for (const kv of (process.env.SIM_SET || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); await setS(k.trim(), Number(v)); }
  const cl = ok(await http.post('/api/owner/economy/bridge/clients').set(auth(OT)).send({ name: 'Szimuláció Mock', mode: 'MOCK', reason: 'Gazdasági szimuláció' })).body; bridgeKey = cl.keyId; bridgeSecret = cl.secret;
  const shops: string[] = [];
  for (let i = 0; i < 30; i++) shops.push(ok(await http.post('/api/admin/map/locations').set(auth(OT)).send({ type: i % 3 ? 'SHOP' : 'FUEL', name: `Szimulációs üzlet ${i}`, address: `IX. kerület, Bolt utca ${i}.`, district: 'IX.', x: 100 + i * 7, y: 200 + i * 5, reason: 'Gazdasági szimuláció' })).body.publicId);
  const rank = async (inst: string, code: string) => String((await pg.query(`SELECT r.id FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code=$1 AND r.code=$2`, [inst, code])).rows[0].id);
  const hire = async (p: P, inst: string, r: string) => http.post(`/api/owner/state/institutions/${inst}/members`).set(auth(OT)).send({ target: p.cid, rankId: await rank(inst, r), reason: 'szimuláció' }).expect(200);
  PROS = await makeChar('STAFF', 1); JUDGE = await makeChar('STAFF', 2); const COP1 = await makeChar('STAFF', 3), COP2 = await makeChar('STAFF', 4);
  await hire(PROS, 'UGYESZSEG', 'UGYESZ'); await hire(JUDGE, 'BIROSAG', 'BIRO'); await hire(COP1, 'RENDORSEG', 'JARORI'); await hire(COP2, 'RENDORSEG', 'JARORI');
  for (const p of [COP1, COP2]) await http.post('/api/gov/institutions/duty/start').set(auth(p.token)).send({ characterId: p.cid, institutionId: 'RENDORSEG' }).expect(200);
  ok(await http.post('/api/owner/state/institutions/BV/budget').set(auth(OT)).send({ amount: '5000000', idempotencyKey: key(), reason: 'BV bérkeret (szimuláció)' }));
  // állami munkáltató: a legális életút bére állami költségvetési szervtől (STATE_SALARY)
  const inst = (await pg.query(`SELECT id, code FROM institutions WHERE code='KORMANYHIVATAL' OR type='GOVERNMENT' ORDER BY (code='KORMANYHIVATAL') DESC LIMIT 1`)).rows[0]
    || (await pg.query(`SELECT id, code FROM institutions WHERE code NOT IN ('RENDORSEG','BV','UGYESZSEG','BIROSAG') LIMIT 1`)).rows[0];
  ok(await http.post(`/api/owner/state/institutions/${inst.code}/budget`).set(auth(OT)).send({ amount: '200000000', idempotencyKey: key(), reason: 'Bérkeret (szimuláció)' }));
  const people: P[] = [];
  for (const [path, n] of Object.entries(N)) for (let i = 0; i < n; i++) people.push(await makeChar(path, i));
  for (const p of people.filter((x) => x.path !== 'CRIME')) {
    p.contract = `MSZ-SIM-${p.cid}`;
    await pg.query(`INSERT INTO employment_contracts(public_id, job_code, character_id, pay_type, rate, institution_id) VALUES ($1,'GYARI',$2,'HOURLY',2200,$3)`, [p.contract, p.uuid, inst.id]);
  }
  // kezdő felszerelés (a zárt feketepiac csak ismertséggel / titkosított telefonnal érhető el – a modell ezt a kezdőkészlettel helyettesíti)
  // a bűnözői életutak bandát alapítanak (alapítási díj = pénzelvonás); bandatagként a zárt feketepiac elérhető
  const crims = people.filter((x) => x.path !== 'LEGAL');
  const gid = ok(await http.post('/api/uw/groups').set(auth(crims[0].token)).send({ characterId: crims[0].cid, kind: 'GANG', name: 'Szimulációs Banda', tag: 'SZB', idempotencyKey: key() })).body.id;
  for (const p of crims.slice(1)) { const inv = ok(await http.post('/api/uw/groups/invite').set(auth(crims[0].token)).send({ characterId: crims[0].cid, group: gid, target: p.cid })).body.invite;
    ok(await http.post('/api/uw/groups/invite/respond').set(auth(p.token)).send({ characterId: p.cid, invite: inv, accept: true })); }
  for (const p of crims) ok(await http.post('/api/uw/market/trade').set(auth(p.token)).send({ characterId: p.cid, item: 'MASZK', quantity: 1, side: 'BUY', payFrom: 'CASH', idempotencyKey: key() }));
  const jobs = app.get(JobsService), eco = app.get(UwEconomyService), prod = app.get(ProductionService);
  const start = core.gameDay(); const orig = UwCore.prototype.gameDay; const days: any[] = [];
  const startMoney = (await eco.snapshot(start)); days.push({ day: 0, vday: start, snapshot: startMoney });
  try {
    for (let d = 1; d <= DAYS; d++) {
      vday = addDays(start, d); UwCore.prototype.gameDay = () => vday;
      const day: any = { day: d, vday, crimeRuns: 0, crimeOk: 0, crimeCash: '0', arrests: 0, payroll: '0', laundered: '0' };
      let cash = 0n, laund = 0n;
      for (const p of people) {
        const inJail = (await pg.query(`SELECT 1 FROM inmates WHERE character_id=$1 AND status='IN_CUSTODY'`, [p.uuid])).rowCount;
        if (inJail) continue;
        const shiftMin = p.path === 'LEGAL' ? 480 : p.path === 'MIXED' ? 240 : 0;
        if (shiftMin) { await jobs.shiftStart((await pg.query(`SELECT id FROM employment_contracts WHERE public_id=$1`, [p.contract])).rows[0].id, 'MOCK_ADAPTER');
          await jobs.shiftEnd((await pg.query(`SELECT id FROM employment_contracts WHERE public_id=$1`, [p.contract])).rows[0].id, { minutes: shiftMin }); p.hours += shiftMin / 60; }
        const tries = p.path === 'CRIME' ? 3 : p.path === 'MIXED' ? 1 : 0;
        for (let k = 0; k < tries; k++) {
          const r = await crime(p, shops); day.crimeRuns++; if (!r.ok) continue; day.crimeOk++; cash += r.cash;
          if (rnd() < P_ARREST) { await arrest(p); day.arrests++; break; }
        }
        // tisztázás: a tisztázatlan pénz fele naponta (díj = pénzelvonás)
        const dirty = BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text b FROM ledger_accounts WHERE owner_type='CHARACTER' AND owner_id=$1 AND kind='DIRTY_CASH'`, [p.uuid])).rows[0].b);
        if (dirty > 20000n && !inJail) { const amt = dirty / 2n; const l = await http.post('/api/uw/launder').set(auth(p.token)).send({ characterId: p.cid, amount: amt.toString(), idempotencyKey: key() }); if (l.status === 200) laund += amt; }
      }
      const pr = await jobs.runPayroll({ businessId: null, institutionId: inst.id }, null, `sim-${vday}`);
      day.payroll = String((await pg.query(`SELECT COALESCE(sum(net),0)::text s FROM payroll_runs WHERE idempotency_key=$1`, [`payroll:INST:${inst.id}:sim-${vday}`])).rows[0]?.s || '0'); day.payrollRun = pr.payroll || null;
      day.crimeCash = cash.toString(); day.laundered = laund.toString();
      // a nap vége: 24 órás ablakok öregítése, majd a szerveroldali ütemek
      await pg.query(`UPDATE crime_runs SET created_at = created_at - interval '1 day', started_at = started_at - interval '1 day', finished_at = finished_at - interval '1 day', deadline_at = deadline_at - interval '1 day'`);
      await pg.query(`UPDATE laundering_jobs SET ready_at = ready_at - interval '1 day', created_at = created_at - interval '1 day' WHERE status='PENDING'`);
      await pg.query(`UPDATE blackmarket_items SET restocked_at = restocked_at - interval '1 day'`);
      await pg.query(`UPDATE inmates SET last_tick_at = last_tick_at - interval '1 day' WHERE status='IN_CUSTODY'`);
      await pg.query(`UPDATE npc_sources SET last_reset = last_reset - 1`);
      await pg.query(`DELETE FROM crime_cooldowns`);
      ok(await http.post('/api/uw/owner/tick').set(auth(OT)));
      ok(await http.post('/api/prison-life/owner/tick').set(auth(OT)));
      await prod.adjustPrices(vday).catch(() => null);
      day.snapshot = await eco.snapshot(vday);
      day.bm = (await pg.query(`SELECT item_code, price::text, stock, round(demand::numeric,2)::text demand FROM blackmarket_items WHERE item_code IN ('MASZK','LOPOTT_EKSZER','TECHNIKUSI_KESZLET') ORDER BY 1`).catch(async () => pg.query(`SELECT item_code, base_price::text price, stock FROM blackmarket_items WHERE item_code IN ('MASZK','LOPOTT_EKSZER','TECHNIKUSI_KESZLET') ORDER BY 1`))).rows;
      day.emitted = (await pg.query(`SELECT total::text FROM uw_emission_days WHERE day=$1`, [vday])).rows[0]?.total || '0';
      days.push(day);
      // eslint-disable-next-line no-console
      console.log(`nap ${d}/${DAYS}: akció ${day.crimeOk}/${day.crimeRuns}, illegális ${day.crimeCash}, bér ${day.payroll}, lebukás ${day.arrests}, pénz(játékos) ${day.snapshot.money_players}`);
    }
  } finally { UwCore.prototype.gameDay = orig; }
  // életutak összesítése: a karakterek főkönyvi jóváírásai / terhelései jogcímenként
  const ids = people.map((p) => p.uuid);
  const flows = (await pg.query(`SELECT a.owner_id, e.type, sum(p.amount)::text amount FROM postings p JOIN journal_entries e ON e.id=p.entry_id JOIN ledger_accounts a ON a.id=p.account_id
    WHERE a.owner_type='CHARACTER' AND a.owner_id = ANY($1::uuid[]) GROUP BY 1,2`, [ids])).rows;
  const paths: any = {};
  for (const p of people) {
    const f = flows.filter((x: any) => x.owner_id === p.uuid); const by: any = {}; for (const x of f) by[x.type] = (BigInt(by[x.type] || 0) + BigInt(x.amount)).toString();
    const net = f.filter((x: any) => !['GRANT', 'STARTER_GRANT', 'ADMIN_GRANT'].includes(x.type)).reduce((s: bigint, x: any) => s + BigInt(x.amount), 0n);
    const P0 = paths[p.path] || (paths[p.path] = { characters: 0, hours: 0, jailHours: 0, prisonWorkHours: 0, runs: 0, ok: 0, arrests: 0, net: 0n, byType: {} as any });
    P0.characters++; P0.hours += p.hours; P0.jailHours += p.jailMin / 60; P0.prisonWorkHours += p.prisonWorkMin / 60; P0.runs += p.runs; P0.ok += p.ok; P0.arrests += p.arrests; P0.rebuys = (P0.rebuys || 0) + (p.rebuys || 0); P0.net += net;
    for (const [k, v] of Object.entries(by)) P0.byType[k] = (BigInt(P0.byType[k] || 0) + BigInt(v as string)).toString();
  }
  for (const k of Object.keys(paths)) { const x = paths[k]; x.netPerCharPerDay = Math.round(Number(x.net) / x.characters / DAYS); x.virtualHourly = x.hours > 0 ? Math.round(Number(x.net) / x.hours) : null; x.net = x.net.toString(); x.hours = +x.hours.toFixed(1); x.jailHours = +x.jailHours.toFixed(1); }
  const verify = ok(await http.get('/api/admin/economy/verify').set(auth(OT))).body;
  const emissions = await eco.emissions(365);
  const out = { generatedAt: new Date().toISOString(), days: DAYS, params: { P_FAIL, P_ARREST, CRIME_RUN_MIN, PRISON_WORK_MIN, population: N, legalRate: 'GYARI 2200 NFt/óra (bruttó)', police: 2 },
    settings: Object.fromEntries((await pg.query(`SELECT key, value::text FROM economy_settings WHERE key LIKE 'crime_%' OR key LIKE 'prison_%'`)).rows.map((r: any) => [r.key, r.value])),
    paths, daily: days, emissions: { unbacked: emissions.unbackedMoneyEmissions, byModule: emissions.byModule }, ledger: { ok: verify.ok, sum: (await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s } };
  const dir = join(__dirname, '..', '..', '..', '..', 'docs', 'sim'); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `econsim-7.1${process.env.SIM_TAG ? '-' + process.env.SIM_TAG : ''}.json`), JSON.stringify(out, null, 2));
  expect(verify.ok).toBe(true); expect(out.ledger.sum).toBe('0'); expect(emissions.unbackedMoneyEmissions).toBe(0);
  expect(days.length).toBe(DAYS + 1);
}, 3600000);
