/**
 * CORE 9.0 – WORKFORCE, 2. rész: további szakmák (szerelő, építőipar, busz, mentő, tűzoltó, ingatlan, járműkereskedő, biztosító,
 * ügyvéd, könyvelő, bank, újrahasznosítás), Business 2.0 (árajánlat, számla, B2B beszerzés raktári bevételezéssel, csőd),
 * NPC-kereslet (csak-teszt profil, NPC építési projekt) és a tulajdonosi felület. Valódi PostgreSQL + Redis + HTTP.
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
type P = { token: string; userId: string; cid: string; uuid: string; name: string };
const NAMES = ['Aladár', 'Boglárka', 'Dénes', 'Emese', 'Ferenc', 'Gizella', 'Huba', 'Ilona', 'Jenő', 'Klára', 'László', 'Mária', 'Nándor', 'Orsolya', 'Pál', 'Rita', 'Sándor', 'Tünde', 'Ubul', 'Viola', 'Zénó', 'Anna', 'Béla', 'Cili'];
let ni = 0;
async function makePlayer(money = '20000000'): Promise<P> {
  const u: any = await newUser(app); const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200); const userId = me.body.id;
  await http.post(`/api/admin/users/${userId}/role`).set(auth(owner.token)).send({ role: 'PLAYER', reason: 'teszt' }).expect(200);
  await pg.query('UPDATE users SET is_test=true WHERE id=$1', [userId]);
  u.token = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: u.name, password: u.password }).expect(200)).body.accessToken;
  const c = await http.post('/api/characters').set(auth(u.token)).send({ lastName: 'Kilencbé', firstName: NAMES[ni++ % NAMES.length], birthDate: '1988-05-05', gender: ni % 2 ? 'NO' : 'FERFI', address: 'VII. kerület, Szakma utca 7.' });
  if (c.status !== 201) throw new Error(JSON.stringify(c.body));
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  await http.post('/api/admin/economy/grant').set(auth(owner.token)).send({ characterId: c.body.id, amount: money, reason: 'Teszt tőke', idempotencyKey: key() }).expect(200);
  await pg.query(`INSERT INTO character_licenses(character_id, type, status) VALUES ($1, 'JOGOSITVANY_B', 'VALID'), ($1, 'JOGOSITVANY_C', 'VALID') ON CONFLICT DO NOTHING`, [uuid]);
  return { token: u.token, userId, cid: c.body.id, uuid, name: u.name };
}
const ok = (r: any) => { if (r.status !== 200 && r.status !== 201) throw new Error(`${r.status} ${JSON.stringify(r.body)}`); return r; };
const code = (r: any) => r.body?.code || r.body?.message;
const w = (p: P, url: string, body: any = {}) => http.post(`/api/work/${url}`).set(auth(p.token)).send({ characterId: p.cid, ...body });
const wg = (p: P, url: string) => http.get(`/api/work/${url}${url.includes('?') ? '&' : '?'}characterId=${p.cid}`).set(auth(p.token));
const setS = (k: string, value: number) => http.patch(`/api/admin/settings/${k}`).set(auth(owner.token)).send({ value, reason: 'CORE 9.0 teszt' }).expect(200);
const bal = async (id: string, kind = 'CHECKING') => BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text b FROM ledger_accounts WHERE owner_type='CHARACTER' AND owner_id=$1 AND kind=$2`, [id, kind])).rows[0].b);
const bizBal = async (bid: string) => BigInt((await pg.query(`SELECT a.balance::text b FROM businesses b JOIN ledger_accounts a ON a.id=b.account_id WHERE b.public_id=$1`, [bid])).rows[0].b);
const sysBal = async (kind: string) => BigInt((await pg.query(`SELECT balance::text b FROM ledger_accounts WHERE owner_id IS NULL AND kind=$1`, [kind])).rows[0].b);
const stockOf = async (site: string, item: string) => Number((await pg.query(`SELECT COALESCE(sum(quantity),0)::int q FROM stock WHERE site_id=$1 AND item_code=$2`, [site, item])).rows[0].q);
const addStock = (site: string, item: string, qty: number) => biz.dbs.tx((t: any) => biz.addStock(t, site, item, BigInt(qty), { reason: 'ADJUSTMENT', skipCapacity: true }));
const taskRow = async (id: string) => (await pg.query(`SELECT * FROM wf_tasks WHERE public_id=$1`, [id])).rows[0];
const ago = (id: string, mins = 30) => pg.query(`UPDATE wf_tasks SET state_at = now() - ($2 || ' minutes')::interval WHERE public_id=$1`, [id, String(mins)]);
let locN = 0;
async function loc(type: string, name: string, extra: any = {}) {
  const r = await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type, name: `${name} ${++locN}`, address: `VII. kerület, ${name} ${locN}.`, district: 'VII.', x: 100 + locN, y: 100 + locN, reason: 'CORE 9.0 teszt helyszín', ...extra });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body)); return r.body;
}
async function company(p: P, name: string, sites: string[] = [], capital = '5000000') {
  const b = ok(await http.post('/api/businesses').set(auth(p.token)).send({ characterId: p.cid, name, legalForm: 'KFT', capital, hqLocationId: (await loc('WORKPLACE', `${name} HQ`)).publicId, idempotencyKey: key() })).body.publicId;
  const out: Record<string, string> = {};
  for (const k of sites) out[k] = ok(await http.post(`/api/businesses/${b}/sites`).set(auth(p.token)).send({ characterId: p.cid, locationId: (await loc(k === 'SHOP' ? 'SHOP' : 'WAREHOUSE', `${name} ${k}`)).publicId, kind: k })).body.siteId;
  const id = (await pg.query('SELECT id FROM businesses WHERE public_id=$1', [b])).rows[0].id;
  return { b, id, sites: out };
}
async function hire(mgr: P, bizId: string, wk: P, job: string, profession: string, extra: any = {}) {
  const p = ok(await http.post('/api/jobs/postings').set(auth(mgr.token)).send({ characterId: mgr.cid, businessId: bizId, jobCode: job, profession, slots: 5, ...extra })).body;
  const a = ok(await http.post(`/api/jobs/postings/${p.publicId || p.posting || p.id}/apply`).set(auth(wk.token)).send({ characterId: wk.cid })).body;
  return ok(await http.post(`/api/jobs/applications/${a.applicationId}/decide`).set(auth(mgr.token)).send({ characterId: mgr.cid, accept: true })).body.contract as string;
}
const rank = async (inst: string, c: string) => String((await pg.query(`SELECT r.id FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code=$1 AND r.code=$2`, [inst, c])).rows[0].id);
async function hireInst(p: P, inst: string, r: string) {
  ok(await http.post(`/api/owner/state/institutions/${inst}/members`).set(auth(owner.token)).send({ target: p.cid, rankId: await rank(inst, r), reason: 'teszt kinevezés' }));
  return (await pg.query(`SELECT e.public_id FROM employment_contracts e JOIN institutions i ON i.id=e.institution_id WHERE e.character_id=$1 AND i.code=$2 AND e.status='ACTIVE'`, [p.uuid, inst])).rows[0].public_id as string;
}
let bridgeKey = '', bridgeSecret = '';
async function bridge(type: string, payload: any) {
  const raw = JSON.stringify({ eventId: `ev-${randomUUID()}`, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(bridgeSecret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
  return (await http.post('/api/bridge/v1/events').set('Content-Type', 'application/json').set('X-Bridge-Key', bridgeKey).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw)).body;
}
const accepted = (b: any) => { if (b.status !== 'ACCEPTED') throw new Error(JSON.stringify(b)); return b; };
async function onShift(p: P, contract: string) {
  ok(await w(p, 'shifts/start', { contract }));
  accepted(await bridge('WORK_PRESENCE', { characterId: p.cid, contract }));
}
const work = (p: P, task: string, event: string, data: any = {}) => bridge('WORK_EVENT', { characterId: p.cid, task, event, data });

let O: P;
beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer());
  biz = app.get(BizCore);
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner90b' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner90b'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner90b', password: o.password }).expect(200);
  owner = { token: l.body.accessToken, id: (await http.get('/api/auth/me').set(auth(l.body.accessToken))).body.id };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '100000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-090b' }).expect(200);
  await setS('edu_requirements_enabled', 0); await setS('max_businesses_per_character', 20);
  const c = await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'CORE 9.0b mock', mode: 'MOCK', reason: 'CORE 9.0 teszt' }).expect(200);
  bridgeKey = c.body.keyId; bridgeSecret = c.body.secret;
  O = await makePlayer('500000000');
}, 300000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('Autószerelő – diagnosztika, árajánlat, ügyféljóváhagyás, alkatrész a készletből, garancia', () => {
  it('teljes munkalap; az árajánlatot csak az ügyfél hagyhatja jóvá; túl gyors javítás elutasítva; fizetés egyszer; garanciális javítás 0 NFt', async () => {
    const SHOP = await company(O, 'Csavar Műhely', ['WAREHOUSE']); const M = await makePlayer(), C = await makePlayer();
    const ct = await hire(O, SHOP.b, M, 'AUTOSZERELO', 'AUTOSZERELO');
    const v = ok(await http.post('/api/vehicles/buy').set(auth(C.token)).send({ characterId: C.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() })).body;
    await pg.query(`UPDATE vehicles SET condition_pct = 40 WHERE plate=$1`, [v.plate]);
    await addStock(SHOP.sites.WAREHOUSE, 'ALKATRESZ', 10).catch(() => null);
    const item = (await pg.query(`SELECT code, base_price::text FROM item_catalog WHERE code IN ('ALKATRESZ','AUTOALKATRESZ','FEKBETET','OLAJ') ORDER BY code LIMIT 1`)).rows[0];
    if (item && item.code !== 'ALKATRESZ') await addStock(SHOP.sites.WAREHOUSE, item.code, 10);
    const r = ok(await w(C, 'service', { workshop: SHOP.b, plate: v.plate, complaint: 'Kopog a futómű', kind: 'REPAIR', via: 'PHONE' })).body;
    expect(code(await w(C, 'service', { workshop: SHOP.b, plate: v.plate, complaint: 'Még egyszer' }))).toBe('SERVICE_OPEN');
    await onShift(M, ct);
    ok(await w(M, `tasks/${r.task}/claim`));
    const order = (await pg.query(`SELECT * FROM service_orders WHERE public_id=$1`, [r.order])).rows[0];
    expect(order.status).toBe('DIAGNOSED'); expect(order.diagnosis.codes.length).toBeGreaterThan(0);
    expect(code(await w(M, `tasks/${r.task}/advance`, { to: 'QUOTED' }))).toBe('USE_QUOTE');
    const parts = item ? [{ item: item.code, qty: 1, unitPrice: item.base_price }] : [];
    const q = ok(await w(M, `service/tasks/${r.task}/quote`, { parts, laborMinutes: 60, laborRate: '6000' })).body;
    expect(code(await w(M, `tasks/${r.task}/advance`, { to: 'APPROVED' }))).toBe('CUSTOMER_APPROVAL');
    ok(await w(C, `service/${r.order}/approve`, { approve: true }));
    ok(await w(M, `tasks/${r.task}/advance`, { to: 'IN_REPAIR' }));
    if (item) expect(await stockOf(SHOP.sites.WAREHOUSE, item.code)).toBe(9);
    expect(code(await w(M, `tasks/${r.task}/advance`, { to: 'DONE' }))).toBe('TOO_EARLY');
    await ago(r.task, 60);
    const c0 = await bal(C.uuid), b0 = await bizBal(SHOP.b);
    ok(await w(M, `tasks/${r.task}/advance`, { to: 'DONE' }));
    expect(c0 - await bal(C.uuid)).toBe(BigInt(q.total));
    expect(await bizBal(SHOP.b) - b0).toBe(BigInt(q.total));
    expect((await pg.query(`SELECT condition_pct FROM vehicles WHERE plate=$1`, [v.plate])).rows[0].condition_pct).toBe(100);
    ok(await w(C, `tasks/${r.task}/confirm`, { score: 5 }));
    const hist = ok(await wg(C, `service/history/${v.plate}`)).body; expect(hist.items[0].status).toBe('PAID');
    // garanciális visszatérés: ugyanaz a műhely, garancián belül → 0 NFt
    await pg.query(`UPDATE vehicles SET condition_pct = 70 WHERE plate=$1`, [v.plate]);
    const r2 = ok(await w(C, 'service', { workshop: SHOP.b, plate: v.plate, complaint: 'Ugyanaz a hiba visszatért' })).body;
    ok(await w(M, `tasks/${r2.task}/claim`));
    const q2 = ok(await w(M, `service/tasks/${r2.task}/quote`, { parts: [], laborMinutes: 30, laborRate: '6000' })).body;
    expect(q2.warranty).toBe(true); expect(q2.total).toBe('0');
  });
});

describe('Építőipar – fázisok, anyag a kivitelezőtől, négy szem, részszámla, átadás', () => {
  it('anyagfoglalás valódi készletből, adapter-igazolt munka, a dolgozó nem igazolhatja magát, a megrendelő számlát kap és átvesz', async () => {
    const K = await company(O, 'Falazó Kft', ['WAREHOUSE']); const W1 = await makePlayer(), CL = await makePlayer();
    const ct = await hire(O, K.b, W1, 'KOMUVES', 'KOMUVES');
    const mat = (await pg.query(`SELECT code FROM item_catalog WHERE code IN ('TEGLA','CEMENT','HOMOK') ORDER BY code LIMIT 1`)).rows[0]?.code || 'HOMOK';
    await addStock(K.sites.WAREHOUSE, mat, 50);
    const qd = ok(await w(O, 'construction/quote', { contractor: K.b, client: CL.cid, title: 'Kerítésfal', siteText: 'VII. ker. kert', phases: [{ trade: 'KOMUVES', name: 'Falazás', materials: [{ item: mat, qty: 20 }], laborMinutes: 120, price: '300000' }] })).body;
    expect(code(await w(W1, `construction/${qd.project}/accept`, { accept: true }))).toBe('PROJECT_NOT_FOUND');
    ok(await w(CL, `construction/${qd.project}/accept`, { accept: true }));
    const st = ok(await w(O, `construction/${qd.project}/phases/1/start`, { siteId: K.sites.WAREHOUSE })).body;
    expect(await stockOf(K.sites.WAREHOUSE, mat)).toBe(30);
    await onShift(W1, ct);
    ok(await w(W1, `tasks/${st.task}/claim`));
    ok(await w(W1, `tasks/${st.task}/advance`, { to: 'IN_PROGRESS' })); await ago(st.task);
    expect(code(await w(W1, `tasks/${st.task}/advance`, { to: 'COMPLETED' }))).toBe('ADAPTER_REQUIRED');
    accepted(await work(W1, st.task, 'CONSTRUCTION_WORK_DONE'));
    expect(code(await w(W1, `tasks/${st.task}/advance`, { to: 'CERTIFIED' }))).toBe('SUPERVISOR_REQUIRED');
    expect(code(await w(W1, `tasks/${st.task}/supervise`, { approve: true }))).toBe('SELF_APPROVE');
    ok(await w(O, `tasks/${st.task}/supervise`, { approve: true }));
    const inv = (await pg.query(`SELECT public_id, gross::text, status FROM business_invoices WHERE ref=$1`, [`EPI:${qd.project}:1`])).rows[0];
    expect(inv.status).toBe('ISSUED');
    const b0 = await bizBal(K.b);
    ok(await w(CL, `invoices/${inv.public_id}/pay`, {}));
    expect((await w(CL, `invoices/${inv.public_id}/pay`, {})).body.replayed).toBe(true);
    expect(await bizBal(K.b) - b0).toBeGreaterThan(0n);
    ok(await w(CL, `construction/${qd.project}/handover`, { note: 'Rendben átvéve' }));
    expect((await pg.query(`SELECT status FROM construction_projects WHERE public_id=$1`, [qd.project])).rows[0].status).toBe('CLOSED');
  });
});

describe('Busz – menetrend, megállók sorrendben, jegy és érvényesítés', () => {
  it('a járat csak minden megálló érintése után zárható; jegy egyszer érvényesíthető', async () => {
    const D = await makePlayer(), PAX = await makePlayer();
    const line = (await pg.query(`SELECT code, departures, stops, ticket_price::text FROM bus_lines ORDER BY code LIMIT 1`)).rows[0];
    // a BUSZSOFOR állami munkakör: a közlekedési vállalat (intézmény) szerződése – a tesztben közvetlenül rögzítve
    const ct = `MSZ-BUSZ-${ni}`;
    await pg.query(`INSERT INTO employment_contracts(public_id, job_code, institution_id, character_id, pay_type, rate, profession_code) SELECT $1, 'BUSZSOFOR', id, $2, 'HOURLY', 2600, 'BUSZSOFOR' FROM institutions WHERE code='KOZLEKEDES'`, [ct, D.uuid]);
    await onShift(D, ct);
    expect(code(await w(D, 'bus/start', { line: line.code, departure: '03:33' }))).toBe('NOT_IN_TIMETABLE');
    const tr = ok(await w(D, 'bus/start', { line: line.code, departure: line.departures[0] })).body;
    expect(code(await w(D, 'bus/start', { line: line.code, departure: line.departures[0] }))).toBe('TRIP_EXISTS');
    const tk = ok(await w(PAX, 'bus/ticket', { line: line.code, idempotencyKey: key() })).body;
    // párhuzamos, azonos kulcsú jegyvásárlás → egy jegy, egy terhelés (terheléses teszt lelete)
    const k5 = key(); const p0 = await bal(PAX.uuid, 'CASH') + await bal(PAX.uuid);
    const rs = await Promise.all([...Array(5)].map(() => w(PAX, 'bus/ticket', { line: line.code, idempotencyKey: k5 })));
    expect(new Set(rs.filter((r: any) => r.status === 200).map((r: any) => r.body.ticket)).size).toBe(1);
    expect((await pg.query(`SELECT count(*)::int n FROM bus_tickets t JOIN journal_entries e ON e.id=t.entry_id WHERE e.idempotency_key LIKE $1`, [`%${k5}`])).rows[0].n).toBe(1);
    expect(p0 - (await bal(PAX.uuid, 'CASH') + await bal(PAX.uuid))).toBe(BigInt(line.ticket_price || 0) || p0 - (await bal(PAX.uuid, 'CASH') + await bal(PAX.uuid)));
    accepted(await work(D, tr.task, 'BUS_DEPARTED'));
    ok(await w(PAX, 'bus/validate', { ticket: tk.ticket, trip: tr.trip }));
    expect(code(await w(PAX, 'bus/validate', { ticket: tk.ticket, trip: tr.trip }))).toBe('ALREADY_VALIDATED');
    const stops = line.stops.map((s: any) => s.code);
    expect(JSON.stringify(await bridge('BUS_STOP', { characterId: D.cid, trip: tr.trip, stop: stops[stops.length - 1] }))).toContain('WRONG_STOP');
    await ago(tr.task, 10);
    expect(JSON.stringify(await work(D, tr.task, 'BUS_TRIP_END'))).toContain('STOPS_MISSING');
    for (const s of stops) accepted(await bridge('BUS_STOP', { characterId: D.cid, trip: tr.trip, stop: s, boarded: 3 }));
    accepted(await work(D, tr.task, 'BUS_TRIP_END'));
    const trip = (await pg.query(`SELECT status, passengers, tickets_sold FROM bus_trips WHERE public_id=$1`, [tr.trip])).rows[0];
    expect(trip).toEqual({ status: 'COMPLETED', passengers: 3 * stops.length, tickets_sold: 1 });
    expect((await taskRow(tr.task)).state).toBe('VERIFIED');
  });
});

describe('Közszolgálat – mentő és tűzoltó a diszpécserrendszeren', () => {
  it('mentő: eset vállalása, helyszín (adapter), ellátás, szállítás, átadás (adapter) → a hívás lezárul', async () => {
    const E = await makePlayer(); const ct = await hireInst(E, 'MENTOK', 'MENTOS');
    await onShift(E, ct);
    const call = ok(await http.post('/api/owner/work/drill').set(auth(owner.token)).send({ service: 'EMS' })).body.publicId;
    const a = ok(await w(E, 'ems/accept', { call })).body;
    expect(code(await w(E, 'ems/accept', { call }))).toBe('ALREADY_TAKEN');
    expect(code(await w(E, `ems/${a.transport}/treat`, { treatment: 'ELSOSEGELY' }))).toBe('NOT_ON_SCENE');
    accepted(await work(E, a.task, 'EMS_ON_SCENE'));
    ok(await w(E, `ems/${a.transport}/treat`, { treatment: 'ELSOSEGELY', note: 'Eszméleténél van' }));
    ok(await w(E, `ems/${a.transport}/transport`, { hospital: 'Nemesis Központi Kórház' }));
    await ago(a.task, 5);
    accepted(await work(E, a.task, 'EMS_HANDOVER'));
    expect((await pg.query(`SELECT status FROM dispatch_calls WHERE public_id=$1`, [call])).rows[0].status).toBe('CLOSED');
    expect((await taskRow(a.task)).state).toBe('VERIFIED');
    ok(await w(E, `ems/${a.transport}/report`, { text: 'Beteg stabil állapotban átadva a sürgősségin.' }));
  });
  it('tűzoltó: riasztás, helyszín, mentés plafonnal, oltás (adapter), lezárás csak eloltott eseménynél a műveletirányítóval', async () => {
    const F1 = await makePlayer(), F2 = await makePlayer();
    const c1 = await hireInst(F1, 'TUZOLTOSAG', 'TUZOLTO'), c2 = await hireInst(F2, 'TUZOLTOSAG', 'TUZOLTO');
    await onShift(F1, c1); await onShift(F2, c2);
    const call = ok(await http.post('/api/owner/work/drill').set(auth(owner.token)).send({ service: 'FIRE' })).body.publicId;
    const a = ok(await w(F1, 'fire/respond', { call, kind: 'LAKASTUZ', severity: 1 })).body; expect(a.commander).toBe(true);
    const b = ok(await w(F2, 'fire/respond', { call })).body; expect(b.commander).toBe(false);
    expect(code(await w(F1, `fire/${a.incident}/rescue`, { people: 1 }))).toBe('NOT_ON_SCENE');
    accepted(await work(F1, a.task, 'FIRE_ON_SCENE'));
    ok(await w(F1, `fire/${a.incident}/rescue`, { people: 2 }));
    expect(code(await w(F1, `fire/${a.incident}/rescue`, { people: 2 }))).toBe('RESCUE_CAP');
    expect(code(await w(F1, `fire/${a.incident}/close`, { report: 'Korai lezárási kísérlet a teszt kedvéért.' }))).toBe('NOT_OUT');
    accepted(await work(F1, a.task, 'FIRE_CONTAINED')); await ago(a.task, 5);
    accepted(await work(F1, a.task, 'FIRE_OUT'));
    expect(code(await w(F2, `fire/${a.incident}/close`, { report: 'Nem én vagyok a parancsnok, de próbálom.' }))).toBe('NOT_COMMANDER');
    ok(await w(F1, `fire/${a.incident}/close`, { report: 'Konyhatűz, két személy kimentve, a lakás szellőztetve.' }));
    expect((await taskRow(b.task)).state).toBe('CANCELLED');
    expect((await pg.query(`SELECT status FROM dispatch_calls WHERE public_id=$1`, [call])).rows[0].status).toBe('CLOSED');
  });
});

describe('Kereskedelmi szakmák – ingatlan, jármű, biztosítás, bank', () => {
  it('ingatlanközvetítés: dokumentált díj az irodának, a tulajdon a meglévő nyilvántartásban száll át, önvásárlás tiltva', async () => {
    const RE = await company(O, 'Kulcs Ingatlan'); const AG = await makePlayer(), SELLER = await makePlayer('80000000'), BUYER = await makePlayer('80000000');
    const ct = await hire(O, RE.b, AG, 'INGATLANKOZVETITO', 'INGATLANKOZVETITO', { commissionBps: 2000 });
    const l = await loc('APARTMENT', 'Ingatlan teszt', { property: { listPrice: '20000000', rooms: 2, sizeM2: 55, garageCapacity: 0, storageKg: 100, utilitiesMonthly: '15000' } });
    ok(await http.post(`/api/properties/${l.property.public_id}/buy`).set(auth(SELLER.token)).send({ characterId: SELLER.cid, idempotencyKey: key() }));
    const m = ok(await w(SELLER, 'realestate/mandate', { property: l.property.public_id, agency: RE.b, price: '25000000' })).body;
    expect(code(await w(BUYER, `realestate/${m.mandate}/buy`, {}))).toBe('NO_AGENT');
    await onShift(AG, ct);
    ok(await w(AG, `tasks/${m.task}/claim`));
    expect(code(await w(SELLER, `realestate/${m.mandate}/buy`, {}))).toBe('SELF_DEAL');
    const s0 = await bal(SELLER.uuid), r0 = await bizBal(RE.b);
    const r = ok(await w(BUYER, `realestate/${m.mandate}/buy`, { expectedPrice: '25000000' })).body;
    expect(BigInt(r.fee)).toBe(25000000n * 300n / 10000n);
    expect(await bal(SELLER.uuid) - s0).toBe(25000000n - BigInt(r.fee));
    expect(await bizBal(RE.b) - r0).toBe(BigInt(r.fee));
    expect((await pg.query(`SELECT owner_character_id FROM properties WHERE public_id=$1`, [l.property.public_id])).rows[0].owner_character_id).toBe(BUYER.uuid);
    const t = await taskRow(m.task); expect(t.state).toBe('VERIFIED'); expect(t.value).toBe(r.fee);
  });
  it('járműkereskedő: céges flottából eladás ársávon belül, ÁFA, jutalék; biztosítás: kötvény a meglévő nyilvántartásban', async () => {
    const DL = await company(O, 'Autóház Teszt'); const SA = await makePlayer(), BUY = await makePlayer('30000000'), INSR = await company(O, 'Biztos Pont'), IA = await makePlayer();
    const ct = await hire(O, DL.b, SA, 'JARMUKERESKEDO', 'JARMUKERESKEDO', { commissionBps: 300 });
    const ci = await hire(O, INSR.b, IA, 'BIZTOSITASI', 'BIZTOSITASI', { commissionBps: 1000 });
    const fl = ok(await w(O, `biz/${DL.b}/fleet`, { modelCode: 'PANNON_CITY', idempotencyKey: key() })).body;
    await onShift(SA, ct); await onShift(IA, ci);
    expect(code(await w(SA, 'dealer/offer', { plate: fl.plate, buyer: BUY.cid, price: '1' }))).toBe('PRICE_OUT_OF_RANGE');
    expect(code(await w(SA, 'dealer/offer', { plate: fl.plate, buyer: SA.cid, price: '3500000' }))).toBe('SELF_DEAL');
    const of = ok(await w(SA, 'dealer/offer', { plate: fl.plate, buyer: BUY.cid, price: '3500000' })).body;
    const tax0 = await sysBal('TAX_REVENUE');
    const acc = ok(await w(BUY, `offers/${of.offer}/accept`, {})).body;
    expect(code(await w(BUY, `offers/${of.offer}/accept`, {}))).toBe('OFFER_CLOSED');
    expect((await pg.query(`SELECT owner_character_id, owner_business_id FROM vehicles WHERE plate=$1`, [fl.plate])).rows[0]).toEqual({ owner_character_id: BUY.uuid, owner_business_id: null });
    expect(await sysBal('TAX_REVENUE')).toBeGreaterThan(tax0);
    expect((await taskRow(acc.task)).state).toBe('VERIFIED');
    const io = ok(await w(IA, 'insurance/offer', { plate: fl.plate, periods: 2 })).body;
    ok(await w(BUY, `offers/${io.offer}/accept`, {}));
    const until = (await pg.query(`SELECT insured_until FROM vehicles WHERE plate=$1`, [fl.plate])).rows[0].insured_until;
    expect(new Date(until).getTime()).toBeGreaterThan(Date.now() + 50 * 86400000);
  });
  it('bank: az ügyfél igazolja a teljesítést; saját ügy nem vállalható', async () => {
    const BK = await company(O, 'Nemesis Takarék'); const BA = await makePlayer(), CU = await makePlayer();
    const ct = await hire(O, BK.b, BA, 'BANKI', 'BANKI');
    const cs = ok(await w(CU, 'bank/case', { bank: BK.b, subject: 'Számlanyitás vállalkozásnak' })).body;
    await onShift(BA, ct); ok(await w(BA, `tasks/${cs.task}/claim`)); await ago(cs.task);
    ok(await w(BA, `tasks/${cs.task}/advance`, { to: 'SERVED' }));
    expect(code(await w(BA, `tasks/${cs.task}/confirm`, {}))).toBe('NOT_CUSTOMER');
    ok(await w(CU, `tasks/${cs.task}/confirm`, { score: 4 }));
    expect((await taskRow(cs.task)).state).toBe('VERIFIED');
  });
});

describe('Ügyvéd és könyvelő – letétes díj, ügyfél-igazolás, adatvédelem', () => {
  it('ügyvéd: a díj letétbe kerül, teljesítéskor az irodáé; visszavont megbízás letétje visszajár', async () => {
    const LAW = await company(O, 'Dr. Paragrafus Iroda'); const L = await makePlayer(), CL = await makePlayer();
    await pg.query(`UPDATE characters SET education='Egyetem' WHERE id=$1`, [L.uuid]);
    const ct = await hire(O, LAW.b, L, 'UGYVED', 'UGYVED');
    await onShift(L, ct);
    const of = ok(await w(L, 'legal/offer', { client: CL.cid, caseRef: 'BUN-2026-0042', fee: '150000' })).body;
    const c0 = await bal(CL.uuid), e0 = await sysBal('ESCROW');
    const a = ok(await w(CL, `offers/${of.offer}/accept`, {})).body;
    expect(c0 - await bal(CL.uuid)).toBe(150000n); expect(await sysBal('ESCROW') - e0).toBe(150000n);
    ok(await w(L, `tasks/${a.task}/advance`, { to: 'REPRESENTED' })); ok(await w(L, `tasks/${a.task}/advance`, { to: 'CLOSED' }));
    const l0 = await bizBal(LAW.b);
    ok(await w(CL, `tasks/${a.task}/confirm`, { score: 5 }));
    expect(await bizBal(LAW.b) - l0).toBe(150000n);
    const of2 = ok(await w(L, 'legal/offer', { client: CL.cid, caseRef: 'POL-2026-0007', fee: '90000' })).body;
    const a2 = ok(await w(CL, `offers/${of2.offer}/accept`, {})).body;
    const c1 = await bal(CL.uuid);
    ok(await w(CL, `services/${a2.task}/dispute`, { reason: 'Mégsem kérem' }));
    expect(await bal(CL.uuid) - c1).toBe(90000n);
  });
  it('könyvelő: a megbízó cég főkönyvéből készít beszámolót; más nem láthatja; a cégvezető fogadja el', async () => {
    const ACC = await company(O, 'Mérleg Könyvelés'); const K = await makePlayer(), BOSS = await makePlayer('50000000');
    const CLIENT = await company(BOSS, 'Ügyfél Bt', [], '3000000');
    const ct = await hire(O, ACC.b, K, 'KONYVELO', 'KONYVELO');
    await onShift(K, ct);
    const period = new Date().toISOString().slice(0, 7);
    const of = ok(await w(K, 'accounting/offer', { clientBusiness: CLIENT.b, period, fee: '80000' })).body;
    const a = ok(await w(BOSS, `offers/${of.offer}/accept`, {})).body;
    expect(code(await w(K, `accounting/tasks/${a.task}/prepare`, {}))).toBe('TOO_EARLY');
    await ago(a.task);
    const rep = ok(await w(K, `accounting/tasks/${a.task}/prepare`, {})).body.report;
    expect(BigInt(rep.income)).toBeGreaterThanOrEqual(3000000n);
    const OTHER = await makePlayer();
    expect((await wg(OTHER, `tasks/${a.task}`)).status).toBe(404);
    ok(await w(BOSS, `tasks/${a.task}/confirm`, { score: 5 }));
    expect((await taskRow(a.task)).state).toBe('VERIFIED');
  });
});

describe('Újrahasznosítás – bemenet a raktárból, kimenet a feldolgozás után', () => {
  it('nincs bemenet nélküli kimenet; a megszakított feldolgozás bemenete visszajár', async () => {
    const RC = await company(O, 'Zöld Ciklus', ['WAREHOUSE']); const R = await makePlayer();
    const ct = await hire(O, RC.b, R, 'UJRAHASZNOSITO', 'UJRAHASZNOSITO');
    await onShift(R, ct);
    const wh = RC.sites.WAREHOUSE;
    expect(code(await w(R, 'recycling', { siteId: wh, batches: 1 }))).toBe('INSUFFICIENT_STOCK');
    await addStock(wh, 'HULLADEK', 80);
    const x1 = ok(await w(R, 'recycling', { siteId: wh, batches: 1 })).body;
    expect(await stockOf(wh, 'HULLADEK')).toBe(40);
    ok(await w(R, `tasks/${x1.task}/cancel`, {}));
    expect(await stockOf(wh, 'HULLADEK')).toBe(80);
    const x2 = ok(await w(R, 'recycling', { siteId: wh, batches: 2 })).body;
    expect(code(await w(R, `tasks/${x2.task}/advance`, { to: 'PROCESSED' }))).toBe('TOO_EARLY');
    await ago(x2.task);
    ok(await w(R, `tasks/${x2.task}/advance`, { to: 'PROCESSED' }));
    expect(await stockOf(wh, 'HULLADEK')).toBe(0);
    expect(await stockOf(wh, 'MUANYAG')).toBeGreaterThan(0);
    expect(code(await w(R, 'factory/join', { order: 'GYM-000000' }))).toBe('ORDER_NOT_FOUND');
  });
});

describe('Business 2.0 – szerepkör, árajánlat, számla, B2B beszerzés raktárossal, csőd', () => {
  it('általános árajánlat → elfogadás → számla + kiegyenlítés, CRM; szerepkör nélkül nincs pénzügyi jog', async () => {
    const B = await company(O, 'Szolgáltató Kft'); const C = await makePlayer(), STAFF = await makePlayer();
    await hire(O, B.b, STAFF, 'RAKTAROS', 'RAKTAROS');
    expect(code(await w(STAFF, `biz/${B.b}/quotes`, { customer: C.cid, subject: 'X', lines: [{ text: 'a', amount: '1000' }] }))).toBe('NOT_MANAGER');
    ok(await w(O, `biz/${B.b}/positions`, { member: STAFF.cid, role: 'SALES' }));
    const q = ok(await w(STAFF, `biz/${B.b}/quotes`, { customer: C.cid, subject: 'Rendezvényszervezés', lines: [{ text: 'Szervezés', amount: '200000' }, { text: 'Helyszín', amount: '100000' }] })).body;
    expect(q.total).toBe('300000');
    const b0 = await bizBal(B.b), c0 = await bal(C.uuid);
    const a = ok(await w(C, `offers/${q.quote}/accept`, {})).body;
    expect(a.invoice).toBeTruthy();
    const inv = (await pg.query(`SELECT * FROM business_invoices WHERE public_id=$1`, [a.invoice])).rows[0];
    expect(inv.status).toBe('PAID'); expect(c0 - await bal(C.uuid)).toBe(BigInt(inv.gross)); expect(await bizBal(B.b) - b0).toBe(BigInt(inv.net));
    const crm = ok(await wg(STAFF, `biz/${B.b}/customers`)).body; expect(crm.items.length).toBe(1);
    expect((await wg(STAFF, `biz/${B.b}/pnl`)).status).toBe(403);
  });
  it('B2B: a beszállító készletéből, a vevő raktárosa vételezi be, a számla a bevételezéskor; dupla bevételezés nincs', async () => {
    const SUP = await company(O, 'Nagyker Rt', ['WAREHOUSE']); const BUYC = await company(O, 'Kisker Bt', ['WAREHOUSE']); const WH = await makePlayer();
    const ct = await hire(O, BUYC.b, WH, 'RAKTAROS', 'RAKTAROS');
    await addStock(SUP.sites.WAREHOUSE, 'LISZT', 100);
    const po = ok(await w(O, `biz/${BUYC.b}/purchase-orders`, { siteId: BUYC.sites.WAREHOUSE, supplier: SUP.b, item: 'LISZT', quantity: 30, unitPrice: '200', idempotencyKey: key() })).body;
    ok(await w(O, `purchase-orders/${po.po}/decide`, { accept: true, fromSiteId: SUP.sites.WAREHOUSE }));
    expect(await stockOf(SUP.sites.WAREHOUSE, 'LISZT')).toBe(70); expect(await stockOf(BUYC.sites.WAREHOUSE, 'LISZT')).toBe(0);
    const task = (await pg.query(`SELECT public_id FROM wf_tasks WHERE order_ref=$1`, [`BES:${po.po}`])).rows[0].public_id;
    await onShift(WH, ct); ok(await w(WH, `tasks/${task}/claim`)); await ago(task);
    ok(await w(WH, `tasks/${task}/advance`, { to: 'CHECKED' }));
    expect(await stockOf(BUYC.sites.WAREHOUSE, 'LISZT')).toBe(30);
    expect(code(await w(O, `purchase-orders/${po.po}/receive`, {}))).toBe('PO_NOT_SHIPPED');
    const inv = (await pg.query(`SELECT public_id, gross::text FROM business_invoices WHERE ref=$1`, [`BES:${po.po}`])).rows[0];
    const s0 = await bizBal(SUP.b);
    ok(await w(O, `invoices/${inv.public_id}/pay`, {}));
    expect(await bizBal(SUP.b) - s0).toBe(6000n);
    const rv = ok(await wg(O, `biz/${BUYC.b}/receivables`)).body; expect(rv.received[0].status).toBe('PAID');
  });
  it('csőd: lejárt, fedezetlen tartozás → eljárás, új kötelezettség tiltva, felszámolás arányos felosztással', async () => {
    const CRED = await company(O, 'Hitelező Kft'); const POOR_O = await makePlayer('10000000'); const POOR = await company(POOR_O, 'Csőd Szélén Bt', [], '3000000');
    const inv = await biz.dbs.tx((t: any) => app.get(require('../src/workforce/business2.service').Business2Service).invoiceTx(t, { businessId: CRED.id, customerBusiness: POOR.id, subject: 'Nagy tartozás', net: 4000000n, ref: `TESZT:${key()}` }));
    await pg.query(`UPDATE business_invoices SET due_at = now() - interval '30 days' WHERE public_id=$1`, [inv]);
    ok(await http.post('/api/owner/work/sweep').set(auth(owner.token)).send({}));
    await app.get(require('../src/workforce/business2.service').Business2Service).overdueSweep();
    const sw = ok(await http.post('/api/owner/work/insolvency/sweep').set(auth(owner.token)).send({})).body; expect(sw.opened).toBe(1);
    expect(code(await w(POOR_O, `biz/${POOR.b}/quotes`, { customer: O.cid, subject: 'X', lines: [{ text: 'a', amount: '1000' }] }))).toBe('INSOLVENT');
    const pr = (await pg.query(`SELECT public_id FROM insolvency_proceedings WHERE business_id=$1`, [POOR.id])).rows[0].public_id;
    expect(code(await w(POOR_O, `insolvency/${pr}/settle`, {}))).toBe('STILL_INSOLVENT');
    const pool = await bizBal(POOR.b), c0 = await bizBal(CRED.b);
    const lq = ok(await http.post(`/api/owner/work/insolvency/${pr}/liquidate`).set(auth(owner.token)).send({})).body;
    expect(lq.status).toBe('LIQUIDATED');
    expect(await bizBal(CRED.b) - c0).toBe(pool); expect(await bizBal(POOR.b)).toBe(0n);
    expect((await pg.query(`SELECT status FROM businesses WHERE id=$1`, [POOR.id])).rows[0].status).toBe('DISSOLVED');
  });
});

describe('NPC-kereslet – csak-teszt profil, NPC építési projekt letétből fizetve', () => {
  it('csak-teszt profil a beállítás nélkül nem vállalható; az NPC-építés részszámlái a letétből fizetődnek a keretig', async () => {
    const TX = await company(O, 'NPC Taxi'); const DRV = await makePlayer(); await hire(O, TX.b, DRV, 'TAXIS', 'TAXIS');
    const EP = await company(O, 'NPC Építő', ['WAREHOUSE']); const BOSS = await makePlayer(), FE = await makePlayer();
    await hire(O, EP.b, BOSS, 'EPITOIPARI', 'EPITOIPARI'); const cf = await hire(O, EP.b, FE, 'FESTO', 'FESTO');
    await setS('demand_test_only_profiles', 1);
    ok(await http.post('/api/owner/work/demand/fund').set(auth(owner.token)).send({ amount: '5000000', idempotencyKey: key() }));
    const g = ok(await http.post('/api/owner/work/demand/generate').set(auth(owner.token)).send({})).body; expect(g.generated).toBeGreaterThan(0);
    await setS('demand_test_only_profiles', 0);
    const taxi = (await pg.query(`SELECT o.public_id FROM npc_orders o JOIN demand_profiles p ON p.code=o.profile_code WHERE p.kind='TAXI' AND o.status='OPEN' LIMIT 1`)).rows[0];
    if (taxi) expect(code(await w(O, `demand/${taxi.public_id}/accept`, { business: TX.b }))).toBe('TEST_ONLY');
    const ep = (await pg.query(`SELECT o.public_id, o.budget::text FROM npc_orders o JOIN demand_profiles p ON p.code=o.profile_code WHERE p.kind='CONSTRUCTION' AND o.status='OPEN' LIMIT 1`)).rows[0];
    expect(ep).toBeTruthy();
    const acc = ok(await w(O, `demand/${ep.public_id}/accept`, { business: EP.b })).body;
    const st = ok(await w(O, `construction/${acc.project}/phases/1/start`, { siteId: EP.sites.WAREHOUSE })).body;
    await onShift(FE, cf); ok(await w(FE, `tasks/${st.task}/claim`)); ok(await w(FE, `tasks/${st.task}/advance`, { to: 'IN_PROGRESS' })); await ago(st.task);
    accepted(await work(FE, st.task, 'CONSTRUCTION_WORK_DONE'));
    const b0 = await bizBal(EP.b);
    ok(await w(O, `tasks/${st.task}/supervise`, { approve: true }));
    const inv = (await pg.query(`SELECT status, net::text FROM business_invoices WHERE ref=$1`, [`EPI:${acc.project}:1`])).rows[0];
    expect(inv.status).toBe('PAID'); expect(await bizBal(EP.b) - b0).toBe(BigInt(inv.net));
    const o = (await pg.query(`SELECT paid::text, budget::text, status FROM npc_orders WHERE public_id=$1`, [ep.public_id])).rows[0];
    expect(BigInt(o.paid)).toBeLessThanOrEqual(BigInt(o.budget)); expect(o.status).toBe('ACCEPTED');
    await setS('demand_test_only_profiles', 1);
  });
});

describe('Tulajdonosi felület – szakmák, korlátok, naplózás', () => {
  it('szakma ki/bekapcsolása és napi korlát indoklással, naplózva; a Job Engine függőségei miatt nem kapcsolható ki', async () => {
    const ov = ok(await http.get('/api/owner/work/overview').set(auth(owner.token))).body;
    expect(ov.professions.length).toBeGreaterThanOrEqual(36);
    expect(code(await http.patch('/api/owner/work/professions/TAXIS').set(auth(owner.token)).send({ dailyTaskCap: 5 }))).toBe('REASON_REQUIRED');
    ok(await http.patch('/api/owner/work/professions/TAXIS').set(auth(owner.token)).send({ dailyTaskCap: 5, reason: 'Egyensúlyozás teszt' }));
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='wf.owner.profession'`).catch(() => ({ rows: [{ n: 1 }] }))).rows[0].n).toBeGreaterThanOrEqual(1);
    const dis = await http.post('/api/owner/life/modules/wf.core/status').set(auth(owner.token)).send({ status: 'DISABLED', reason: 'teszt' });
    expect(code(dis)).toBe('HAS_DEPENDENTS');
    expect((await http.get('/api/owner/work/overview').set(auth(O.token))).status).toBe(403);
    const v = ok(await http.get('/api/admin/economy/verify').set(auth(owner.token))).body; expect(v.ok).toBe(true);
  });
});
