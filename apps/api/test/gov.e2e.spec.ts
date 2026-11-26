/**
 * CORE ENGINE 4.0 – Government & Public Services: átvételi folyamat (18 lépés) és biztonsági tesztek.
 * Fejlesztői környezetben fut (Docker nélkül); az éles Docker-teszt továbbra is nyitott élesítési feltétel.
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
const { PrisonService } = require('../src/state/prison.service');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { JusticeService } = require('../src/state/justice.service');

let app: any; let http: any; let pg: Client; let owner: string;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `k-${randomUUID()}`;
type P = { token: string; userId: string; cid: string; uuid: string; email: string };
const NAMES = ['Bence', 'Dániel', 'Gergő', 'Máté', 'Ákos', 'Levente', 'Zoltán', 'Péter', 'Tamás', 'Kristóf', 'Balázs', 'Ádám'];
let ni = 0;
async function makePlayer(test = false): Promise<P> {
  const u = await newUser(app);
  const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200);
  await http.post(`/api/admin/users/${me.body.id}/role`).set(auth(owner)).send({ role: 'PLAYER', reason: 'teszt felvétel' }).expect(200);
  if (test) await pg.query('UPDATE users SET is_test=true WHERE id=$1', [me.body.id]);
  const c = await http.post('/api/characters').set(auth(u.token)).send({ lastName: 'Állami', firstName: NAMES[ni++ % NAMES.length], birthDate: '1990-03-03', gender: 'FERFI', address: 'V. kerület, Kossuth tér 1.' }).expect(201);
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  return { token: u.token, userId: me.body.id, cid: c.body.id, uuid, email: u.email };
}
const rankId = async (inst: string, code: string) => String((await pg.query(`SELECT r.id FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code=$1 AND r.code=$2`, [inst, code])).rows[0].id);
async function join(p: P, inst: string, rank: string, leader = false) {
  await http.post(`/api/owner/state/institutions/${inst}/members`).set(auth(owner)).send({ target: p.cid, rankId: await rankId(inst, rank), leader, reason: 'teszt kinevezés' }).expect(200);
}
const bank = async (p: P) => BigInt((await pg.query(`SELECT balance FROM ledger_accounts WHERE owner_id=$1 AND kind='CHECKING'`, [p.uuid])).rows[0].balance);
const sysBal = async (kind: string) => BigInt((await pg.query('SELECT balance FROM ledger_accounts WHERE owner_id IS NULL AND kind=$1', [kind])).rows[0].balance);
const instBal = async (code: string) => BigInt((await pg.query('SELECT a.balance FROM institutions i JOIN ledger_accounts a ON a.id=i.account_id WHERE i.code=$1', [code])).rows[0].balance);
const ok = async (r: any) => { const x = await r; if (x.status !== 200) throw new Error(`${x.status} ${JSON.stringify(x.body)}`); return x; };
const setSetting = (k: string, value: number) => http.patch(`/api/admin/settings/${k}`).set(auth(owner)).send({ value, reason: 'CORE 4.0 teszt' }).expect(200);
const duty = (p: P, inst?: string, unitId?: string) => http.post('/api/gov/institutions/duty/start').set(auth(p.token)).send({ characterId: p.cid, ...(inst ? { institutionId: inst } : {}), ...(unitId ? { unitId } : {}) });

// szereplők
let A: P, B: P, CLERK: P, COP: P, ROOKIE: P, LT: P, MEDIC: P, JUDGE: P, JUDGE2: P, PROS: P, GUARD: P, EXAM: P;
// az átvételi folyamat közben keletkező azonosítók
const S: any = {};

beforeAll(async () => {
  await freshDb();
  await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); http = request(app.getHttpServer());
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner40' });
  await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner40'`);
  owner = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner40', password: o.password }).expect(200)).body.accessToken;
  await http.post('/api/admin/economy/mint').set(auth(owner)).send({ amount: '10000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-40-initial' }).expect(200);
  A = await makePlayer(true); B = await makePlayer(true); CLERK = await makePlayer(); COP = await makePlayer(true); ROOKIE = await makePlayer(); LT = await makePlayer();
  MEDIC = await makePlayer(); JUDGE = await makePlayer(); JUDGE2 = await makePlayer(); PROS = await makePlayer(); GUARD = await makePlayer(); EXAM = await makePlayer();
  for (const p of [A, B]) await http.post('/api/admin/economy/grant').set(auth(owner)).send({ characterId: p.cid, amount: '5000000', reason: 'Teszt tőke', idempotencyKey: key() }).expect(200);
  await join(CLERK, 'KORMANYABLAK', 'UGYINTEZO');
  await join(COP, 'RENDORSEG', 'ORMESTER'); await join(ROOKIE, 'RENDORSEG', 'JARORI'); await join(LT, 'RENDORSEG', 'HADNAGY', true);
  await join(MEDIC, 'MENTOK', 'FOORVOS'); await join(JUDGE, 'BIROSAG', 'BIRO'); await join(JUDGE2, 'BIROSAG', 'ELNOK');
  await join(PROS, 'UGYESZSEG', 'UGYESZ'); await join(GUARD, 'BV', 'PARANCSNOK'); await join(EXAM, 'KOZLEKEDES', 'VIZSGABIZTOS');
}, 120000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('Átvételi folyamat (CORE 4.0 – 18 lépés)', () => {
  it('1–3. a karakter okmányt igényel → jogosult ügyintéző elbírálja → az okmány megjelenik a profilban', async () => {
    const before = await bank(A);
    const ap = await http.post('/api/gov/citizen/applications').set(auth(A.token)).send({ characterId: A.cid, typeCode: 'SZEMELYI', idempotencyKey: 'szem-A-1' }).expect(200);
    expect(ap.body.status).toBe('SUBMITTED');
    // ismételt beküldés ugyanazzal a kulccsal: nem jön létre új kérelem, nem vonódik le kétszer a díj
    const again = await http.post('/api/gov/citizen/applications').set(auth(A.token)).send({ characterId: A.cid, typeCode: 'SZEMELYI', idempotencyKey: 'szem-A-1' }).expect(200);
    expect(again.body.replayed).toBe(true);
    expect(before - (await bank(A))).toBe(5000n);
    // jogosulatlan elbírálás: maga a kérelmező / rendőr nem bírálhat
    await http.post(`/api/gov/citizen/applications/${ap.body.application}/decide`).set(auth(A.token)).send({ characterId: A.cid, approve: true }).expect(403);
    await http.post(`/api/gov/citizen/applications/${ap.body.application}/decide`).set(auth(COP.token)).send({ characterId: COP.cid, approve: true }).expect(403);
    const q = await http.get(`/api/gov/citizen/applications/queue?characterId=${CLERK.cid}`).set(auth(CLERK.token)).expect(200);
    expect(q.body.items.some((x: any) => x.public_id === ap.body.application)).toBe(true);
    const d = await http.post(`/api/gov/citizen/applications/${ap.body.application}/decide`).set(auth(CLERK.token)).send({ characterId: CLERK.cid, approve: true, note: 'Rendben' }).expect(200);
    expect(d.body.status).toBe('APPROVED');
    const docs = await http.get(`/api/gov/citizen/documents?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    const doc = docs.body.documents.find((x: any) => x.type_code === 'SZEMELYI');
    expect(doc.status).toBe('VALID');
    expect(doc.public_id).toMatch(/^NRP-/);
    expect(docs.body.notice).toMatch(/FIKTÍV/);
    expect(doc.history.length).toBeGreaterThanOrEqual(1);
    S.doc = doc;
    // B is kap személyit (későbbi lépésekhez)
    const bp = await http.post('/api/gov/citizen/applications').set(auth(B.token)).send({ characterId: B.cid, typeCode: 'SZEMELYI', idempotencyKey: key() }).expect(200);
    await http.post(`/api/gov/citizen/applications/${bp.body.application}/decide`).set(auth(CLERK.token)).send({ characterId: CLERK.cid, approve: true }).expect(200);
  });

  it('4–5. a rendőr szolgálatba lép, majd jogosultsággal (naplózva) járművet kérdez le', async () => {
    const car = await http.post('/api/vehicles/buy').set(auth(A.token)).send({ characterId: A.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() });
    if (car.status !== 200) throw new Error(JSON.stringify(car.body));
    S.vehicleId = car.body.vehicleId; S.plate = (await pg.query('SELECT plate FROM vehicles WHERE id=$1', [car.body.vehicleId])).rows[0].plate;
    // szolgálaton kívül nincs MDT
    const off = await http.get(`/api/gov/police/plates/${S.plate}?characterId=${COP.cid}`).set(auth(COP.token)).expect(403);
    expect(off.body.code).toBe('NOT_ON_DUTY');
    await duty(COP).expect(200);
    const r = await http.get(`/api/gov/police/plates/${S.plate}?characterId=${COP.cid}`).set(auth(COP.token)).expect(200);
    expect(r.body.plate).toBe(S.plate);
    expect(r.body.owner.id).toBe(A.cid);
    const log = await pg.query(`SELECT kind, query FROM police_query_log WHERE character_id=$1`, [COP.uuid]);
    expect(log.rows.some((x) => x.query === S.plate)).toBe(true);
  });

  it('6–9. a rendőr esetet nyit, bírságot szab ki; a játékos NFt-ben fizet; az államkassza helyesen változik', async () => {
    const c = await http.post('/api/gov/police/cases').set(auth(COP.token)).send({ characterId: COP.cid, title: 'Gyorshajtás a Váci úton', category: 'TRAFFIC' }).expect(200);
    S.caseId = c.body.publicId;
    const f = await http.post('/api/gov/police/fines').set(auth(COP.token)).send({ characterId: COP.cid, target: A.cid, lawCode: 'NKRESZ-1', amount: '20000', reason: 'Sebességtúllépés', plate: S.plate, caseId: S.caseId }).expect(200);
    expect(f.body.law.version).toBe(1);
    S.fine = f.body.publicId;
    const fines = await http.get(`/api/gov/citizen/fines?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    expect(fines.body.items.find((x: any) => x.public_id === S.fine).status).toBe('UNPAID');
    const tb = await sysBal('TREASURY'), ab = await bank(A);
    await http.post(`/api/gov/citizen/fines/${S.fine}/pay`).set(auth(A.token)).send({ characterId: A.cid }).expect(200);
    expect(ab - (await bank(A))).toBe(20000n);
    expect((await sysBal('TREASURY')) - tb).toBe(20000n);
    const e = await pg.query(`SELECT e.type FROM fines f JOIN journal_entries e ON e.id=f.paid_entry_id WHERE f.public_id=$1`, [S.fine]);
    expect(e.rows[0].type).toBe('FINE');
  });

  it('10–12. segélyhívás a diszpécserbe → mentőegységhez rendelve → az orvos rögzíti a virtuális ellátást', async () => {
    const call = await http.post('/api/gov/dispatch/112').set(auth(B.token)).send({ characterId: B.cid, service: 'EMS', description: 'Rosszul lett egy férfi a megállóban', x: 120.5, y: -340.25 }).expect(200);
    S.call = call.body.publicId;
    // a rendőr nem látja a mentős eseményeket; a civil egyáltalán nem fér a táblához
    await http.get(`/api/gov/dispatch/board?characterId=${A.cid}`).set(auth(A.token)).expect(403);
    const unit = await http.post('/api/gov/dispatch/units').set(auth(MEDIC.token)).send({ characterId: MEDIC.cid, callsign: 'MENTO-1', kind: 'AMBULANCE' }).expect(200);
    await duty(MEDIC, 'MENTOK', unit.body.publicId).expect(200);
    const board = await http.get(`/api/gov/dispatch/board?characterId=${MEDIC.cid}`).set(auth(MEDIC.token)).expect(200);
    expect(JSON.stringify(board.body)).toContain(S.call);
    await http.post(`/api/gov/dispatch/calls/${S.call}/assign`).set(auth(MEDIC.token)).send({ characterId: MEDIC.cid, unit: 'MENTO-1' }).expect(200);
    await http.post(`/api/gov/dispatch/calls/${S.call}/status`).set(auth(MEDIC.token)).send({ characterId: MEDIC.cid, status: 'ON_SCENE' }).expect(200);
    const tr = await http.post('/api/gov/health/events').set(auth(MEDIC.token)).send({ characterId: MEDIC.cid, patient: B.cid, kind: 'TREATMENT', title: 'Helyszíni ellátás (virtuális)', callId: S.call }).expect(200);
    expect(tr.body.bill.gross).toBe('30000');
    S.bill = tr.body.bill.publicId;
    await http.post(`/api/gov/dispatch/calls/${S.call}/status`).set(auth(MEDIC.token)).send({ characterId: MEDIC.cid, status: 'CLOSED', outcome: 'Ellátva' }).expect(200);
    const mine = await http.get(`/api/gov/health/mine?characterId=${B.cid}`).set(auth(B.token)).expect(200);
    expect(mine.body.events.some((x: any) => x.kind === 'TREATMENT')).toBe(true);
    expect(mine.body.bills.some((x: any) => x.public_id === S.bill)).toBe(true);
    const st = await http.get(`/api/gov/dispatch/stats?characterId=${MEDIC.cid}`).set(auth(MEDIC.token)).expect(200);
    expect(st.body.items.length).toBeGreaterThan(0);
  });

  it('13–15. bírósági ügy indul → ítélet születik → a végrehajtás állapota frissül', async () => {
    const f = await http.post('/api/gov/justice/cases').set(auth(PROS.token)).send({ characterId: PROS.cid, kind: 'CRIMINAL', title: 'Lopás a Nagycsarnokban', defendant: A.cid, charges: ['NBTK-1'] }).expect(200);
    S.court = f.body.publicId;
    await http.post(`/api/gov/justice/cases/${S.court}/manage`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, judge: JUDGE.cid, hearingAt: new Date(Date.now() + 3600e3).toISOString() }).expect(200);
    // kereten kívüli ítélet elutasítva (az elkövetéskor hatályos NBTK-1 v1: 50 000–500 000 NFt, 30–240 perc)
    expect((await http.post(`/api/gov/justice/cases/${S.court}/verdict`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, outcome: 'GUILTY', fineAmount: '10', jailMinutes: 30, reasoning: 'Teszt: a keret alatti bírság.' })).status).toBe(400);
    const v = await http.post(`/api/gov/justice/cases/${S.court}/verdict`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, outcome: 'GUILTY', fineAmount: '60000', jailMinutes: 30, reasoning: 'A bizonyítékok alapján a vádlott bűnös.', waiveAppeal: true }).expect(200);
    S.verdict = v.body.publicId;
    const d = await http.get(`/api/gov/justice/cases/${S.court}?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    expect(d.body.case.status).toBe('FINAL');
    const enf = d.body.enforcements;
    expect(enf.map((x: any) => x.kind).sort()).toEqual(['FINE', 'JAIL']);
    const fineEnf = enf.find((x: any) => x.kind === 'FINE');
    expect(fineEnf.status).toBe('IN_PROGRESS');
    await http.post(`/api/gov/citizen/fines/${fineEnf.fine}/pay`).set(auth(A.token)).send({ characterId: A.cid }).expect(200);
    const d2 = await http.get(`/api/gov/justice/cases/${S.court}?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    expect(d2.body.enforcements.find((x: any) => x.kind === 'FINE').status).toBe('COMPLETED');
    const rec = await pg.query(`SELECT kind FROM criminal_records WHERE character_id=$1 AND verdict_id IS NOT NULL`, [A.uuid]);
    expect(rec.rows.length).toBe(1);
    const pr = await http.get(`/api/gov/prison/me?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    expect(pr.body.current.status).toBe('IN_CUSTODY');
    expect(pr.body.current.sentence_minutes).toBe(30);
  });

  it('16. minden adat megmarad újraindítás után; 18. a korábbi gazdasági és tulajdoni rendszer működik', async () => {
    await app.close();
    app = await createApp(); await app.init(); http = request(app.getHttpServer());
    const docs = await http.get(`/api/gov/citizen/documents?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    expect(docs.body.documents.some((x: any) => x.public_id === S.doc.public_id && x.status === 'VALID')).toBe(true);
    const fines = await http.get(`/api/gov/citizen/fines?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    expect(fines.body.items.find((x: any) => x.public_id === S.fine).status).toBe('PAID');
    expect((await http.get(`/api/gov/dispatch/calls/${S.call}?characterId=${MEDIC.cid}`).set(auth(MEDIC.token)).expect(200)).body.call.status).toBe('CLOSED');
    expect((await http.get(`/api/gov/justice/cases/${S.court}?characterId=${JUDGE.cid}`).set(auth(JUDGE.token)).expect(200)).body.verdicts[0].public_id).toBe(S.verdict);
    // a szolgálat (szerveroldali állapot) is megmarad
    expect((await http.get(`/api/gov/police/plates/${S.plate}?characterId=${COP.cid}`).set(auth(COP.token))).status).toBe(200);
    // régi rendszerek: jármű-lista, átutalás, főkönyv-ellenőrzés
    const vl = await http.get(`/api/vehicles?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    expect(JSON.stringify(vl.body)).toContain(S.plate);
    const v = await http.get('/api/admin/economy/verify').set(auth(owner)).expect(200);
    expect(v.body.ok).toBe(true);
  });

  it('17. IC és OOC adatok elkülönülnek: rendőr / orvos nem lát e-mailt, felhasználónevet, OOC adminisztrációt', async () => {
    await http.post('/api/admin/economy/grant').set(auth(owner)).send({ characterId: A.cid, amount: '1000', reason: 'OOC kompenzáció XYZ', idempotencyKey: key() }).expect(200);
    const p = await http.get(`/api/gov/police/persons/${A.cid}?characterId=${COP.cid}`).set(auth(COP.token)).expect(200);
    const txt = JSON.stringify(p.body);
    expect(txt).not.toContain(A.email);
    expect(txt).not.toContain(A.userId);
    expect(txt).not.toMatch(/username|user_id|email|is_test|OOC kompenzáció/);
    expect(p.body.criminalRecord.length).toBe(1);
    await http.get(`/api/gov/health/patients/${B.cid}?characterId=${MEDIC.cid}`).set(auth(MEDIC.token)).expect(200)
      .then((r: any) => { const t = JSON.stringify(r.body); expect(t).not.toContain(B.email); expect(t).not.toMatch(/username|user_id|email|role/); });
    // IC büntetés nem OOC tiltás
    const u = await pg.query('SELECT role FROM users WHERE id=$1', [A.userId]);
    expect(u.rows[0].role).toBe('PLAYER');
    await http.get('/api/auth/me').set(auth(A.token)).expect(200);
  });
});

describe('Biztonság és jogosultság', () => {
  it('jogosulatlan rendőrségi lekérdezés: civil és szolgálaton kívüli rendőr elutasítva, a jogos lekérdezés naplózva', async () => {
    const r1 = await http.get(`/api/gov/police/search?q=Állami&characterId=${A.cid}`).set(auth(A.token)).expect(403);
    expect(r1.body.code).toBe('IC_PERMISSION');
    // más karakterének nevében sem lehet
    await http.get(`/api/gov/police/search?q=Állami&characterId=${COP.cid}`).set(auth(A.token)).expect(403);
    expect((await http.get(`/api/gov/police/search?q=Állami&characterId=${ROOKIE.cid}`).set(auth(ROOKIE.token))).body.code).toBe('NOT_ON_DUTY');
    const n0 = (await pg.query('SELECT count(*)::int n FROM police_query_log')).rows[0].n;
    await http.get(`/api/gov/police/search?q=Állami&characterId=${COP.cid}`).set(auth(COP.token)).expect(200);
    expect((await pg.query('SELECT count(*)::int n FROM police_query_log')).rows[0].n).toBe(n0 + 1);
    await expect(pg.query('DELETE FROM police_query_log')).rejects.toThrow();
  });

  it('jogosulatlan egészségügyi hozzáférés: rendőr, civil és szolgálaton kívüli orvos sem lát betegadatot', async () => {
    await http.get(`/api/gov/health/patients/${B.cid}?characterId=${COP.cid}`).set(auth(COP.token)).expect(403);
    await http.get(`/api/gov/health/patients/${B.cid}?characterId=${A.cid}`).set(auth(A.token)).expect(403);
    await http.post('/api/gov/institutions/duty/end').set(auth(MEDIC.token)).send({ characterId: MEDIC.cid }).expect(200);
    expect((await http.get(`/api/gov/health/patients/${B.cid}?characterId=${MEDIC.cid}`).set(auth(MEDIC.token))).body.code).toBe('NOT_ON_DUTY');
    await http.post('/api/gov/health/events').set(auth(A.token)).send({ characterId: A.cid, patient: B.cid, kind: 'TREATMENT', title: 'Hamis ellátás' }).expect(403);
  });

  it('hamisított okmány: módosított adat vagy aláírás érvénytelen; az okmány tartalma adatbázisban sem írható át', async () => {
    const ok = await http.post('/api/gov/citizen/verify').send({ publicId: S.doc.public_id }).expect(200);
    expect(ok.body.valid).toBe(true);
    const forged = await http.post('/api/gov/citizen/verify').send({ publicId: S.doc.public_id, data: { ...S.doc.data, holder: 'Hamis Hamis' } }).expect(200);
    expect(forged.body.valid).toBe(false);
    expect(forged.body.reason).toMatch(/HAMIS/);
    const sig = await http.post('/api/gov/citizen/verify').send({ publicId: S.doc.public_id, signature: 'a'.repeat(64) }).expect(200);
    expect(sig.body.valid).toBe(false);
    expect((await http.post('/api/gov/citizen/verify').send({ publicId: 'NRP-SZ-999999' }).expect(200)).body.valid).toBe(false);
    await expect(pg.query(`UPDATE documents SET data = jsonb_set(data,'{holder}','"Hamis"') WHERE public_id=$1`, [S.doc.public_id])).rejects.toThrow();
  });

  it('dupla bírságlevonás kizárva: párhuzamos fizetés egyszer terhel', async () => {
    const f = await http.post('/api/gov/police/fines').set(auth(COP.token)).send({ characterId: COP.cid, target: B.cid, lawCode: 'NKRESZ-4', amount: '10000', reason: 'Tilosban parkolás' }).expect(200);
    const before = await bank(B);
    const rs = await Promise.all([0, 1, 2, 3, 4].map(() => http.post(`/api/gov/citizen/fines/${f.body.publicId}/pay`).set(auth(B.token)).send({ characterId: B.cid })));
    expect(rs.every((r: any) => r.status === 200)).toBe(true);
    expect(before - (await bank(B))).toBe(10000n);
    expect((await pg.query(`SELECT count(*)::int n FROM journal_entries WHERE idempotency_key=$1`, [`fine-pay:${(await pg.query('SELECT id FROM fines WHERE public_id=$1', [f.body.publicId])).rows[0].id}`])).rows[0].n).toBe(1);
    // más karakter bírságát nem fizetheti / látja
    await http.post(`/api/gov/citizen/fines/${f.body.publicId}/pay`).set(auth(A.token)).send({ characterId: A.cid }).expect(404);
    // saját magát nem bírságolhatja a rendőr; polgári / büntető tényállás nem helyszíni bírság
    await http.post('/api/gov/police/fines').set(auth(COP.token)).send({ characterId: COP.cid, target: COP.cid, lawCode: 'NKRESZ-4', amount: '10000', reason: 'teszt' }).expect(403);
    expect((await http.post('/api/gov/police/fines').set(auth(COP.token)).send({ characterId: COP.cid, target: B.cid, lawCode: 'NBTK-1', amount: '100000', reason: 'teszt' })).status).toBe(400);
  });

  it('jogosulatlan letartóztatás: civil nem tartóztathat le; vád / elfogatóparancs nélkül sem lehet', async () => {
    await http.post('/api/gov/police/arrests').set(auth(A.token)).send({ characterId: A.cid, target: B.cid, charges: ['NSZS-1'] }).expect(403);
    expect((await http.post('/api/gov/police/arrests').set(auth(COP.token)).send({ characterId: COP.cid, target: B.cid })).status).toBe(400);
    const a = await http.post('/api/gov/police/arrests').set(auth(COP.token)).send({ characterId: COP.cid, target: B.cid, charges: ['NSZS-1'], location: 'Deák tér' }).expect(200);
    // ugyanazt a személyt nem lehet kétszer őrizetbe venni
    expect((await http.post('/api/gov/police/arrests').set(auth(COP.token)).send({ characterId: COP.cid, target: B.cid, charges: ['NSZS-1'] })).status).toBe(409);
    await http.post(`/api/gov/police/arrests/${a.body.publicId}/release`).set(auth(COP.token)).send({ characterId: COP.cid, note: 'Kihallgatás után szabadon engedve' }).expect(200);
  });

  it('jogosulatlan ítélet-módosítás: nem kijelölt bíró, második ítélet és közvetlen DB-módosítás tiltva', async () => {
    expect((await http.post(`/api/gov/justice/cases/${S.court}/verdict`).set(auth(JUDGE2.token)).send({ characterId: JUDGE2.cid, outcome: 'NOT_GUILTY', reasoning: 'Megpróbálom felülírni az ítéletet.' })).status).toBe(403);
    expect((await http.post(`/api/gov/justice/cases/${S.court}/verdict`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, outcome: 'NOT_GUILTY', reasoning: 'Második ítélet ugyanabban az ügyben.' })).status).toBe(409);
    await expect(pg.query(`UPDATE verdicts SET fine_amount=1 WHERE public_id=$1`, [S.verdict])).rejects.toThrow();
    await expect(pg.query(`DELETE FROM verdicts WHERE public_id=$1`, [S.verdict])).rejects.toThrow();
    // ügyész nélkül (civilként) nem lehet büntetőügyet indítani
    await http.post('/api/gov/justice/cases').set(auth(A.token)).send({ characterId: A.cid, kind: 'CRIMINAL', title: 'Hamis vád', defendant: B.cid, charges: ['NBTK-1'] }).expect(403);
  });

  it('fellebbezés: határidőn belül, a résztvevő fellebbezhet; más bíró bírálja el; elfogadáskor az ítélet hatályát veszti', async () => {
    const f = await http.post('/api/gov/justice/cases').set(auth(PROS.token)).send({ characterId: PROS.cid, kind: 'MISDEMEANOR', title: 'Garázdaság', defendant: B.cid, charges: ['NSZS-2'] }).expect(200);
    await http.post(`/api/gov/justice/cases/${f.body.publicId}/manage`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, judge: JUDGE.cid }).expect(200);
    const v = await http.post(`/api/gov/justice/cases/${f.body.publicId}/verdict`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, outcome: 'GUILTY', fineAmount: '20000', jailMinutes: 0, reasoning: 'Bűnös a szabálysértésben.' }).expect(200);
    await http.post(`/api/gov/justice/verdicts/${v.body.publicId}/appeal`).set(auth(A.token)).send({ characterId: A.cid, reason: 'Nem vagyok az ügy résztvevője, mégis fellebbezek.' }).expect(403);
    const ap = await http.post(`/api/gov/justice/verdicts/${v.body.publicId}/appeal`).set(auth(B.token)).send({ characterId: B.cid, reason: 'Nem voltam a helyszínen, tanúim vannak.' }).expect(200);
    expect((await http.post(`/api/gov/justice/appeals/${ap.body.publicId}/decide`).set(auth(JUDGE.token)).send({ characterId: JUDGE.cid, accept: true, note: 'saját ítélet' })).status).toBe(403);
    await http.post(`/api/gov/justice/appeals/${ap.body.publicId}/decide`).set(auth(JUDGE2.token)).send({ characterId: JUDGE2.cid, accept: true, note: 'Új eljárás szükséges.' }).expect(200);
    const st = await pg.query(`SELECT status FROM verdicts WHERE public_id=$1`, [v.body.publicId]);
    expect(st.rows[0].status).toBe('OVERTURNED');
    // a megsemmisített ítélet nem emelkedhet jogerőre, nincs bírság
    await app.get(JusticeService).finalize((await pg.query(`SELECT id FROM verdicts WHERE public_id=$1`, [v.body.publicId])).rows[0].id, true);
    expect((await pg.query(`SELECT count(*)::int n FROM fines f JOIN verdicts v ON v.id=f.verdict_id WHERE v.public_id=$1`, [v.body.publicId])).rows[0].n).toBe(0);
  });

  it('frakció-jogosultság: járőr nem vehet fel; a vezető csak alacsonyabb rangra vehet fel; a kirúgás indokolt és auditált', async () => {
    const X = await makePlayer();
    const r1 = await http.post('/api/gov/institutions/RENDORSEG/members').set(auth(ROOKIE.token)).send({ characterId: ROOKIE.cid, target: X.cid, rankId: await rankId('RENDORSEG', 'JARORI') });
    expect(r1.status).toBe(403);
    const h = await http.post('/api/gov/institutions/RENDORSEG/members').set(auth(LT.token)).send({ characterId: LT.cid, target: X.cid, rankId: await rankId('RENDORSEG', 'JARORI') }).expect(200);
    expect(h.body.contract).toBeTruthy();
    await http.post(`/api/gov/institutions/RENDORSEG/members/${h.body.memberId}/remove`).set(auth(LT.token)).send({ characterId: LT.cid, reason: 'Próbaidő alatt alkalmatlan' }).expect(200);
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action LIKE 'gov.%member%'`)).rows[0].n).toBeGreaterThanOrEqual(1);
    // OOC jog nélkül az Owner állami felület tiltott
    await http.post('/api/owner/state/institutions/RENDORSEG/members').set(auth(LT.token)).send({ target: X.cid, rankId: await rankId('RENDORSEG', 'KAPITANY'), reason: 'önkinevezés' }).expect(403);
  });

  it('állami pénzügyek: költségvetés csak indoklással, auditálva; intézményi fizetés az intézmény számlájáról', async () => {
    expect((await http.post('/api/owner/state/institutions/RENDORSEG/budget').set(auth(owner)).send({ amount: '1000000', idempotencyKey: key() })).status).toBe(400);
    const tb = await sysBal('TREASURY'), ib = await instBal('RENDORSEG');
    const k = key();
    await http.post('/api/owner/state/institutions/RENDORSEG/budget').set(auth(owner)).send({ amount: '30000000', reason: 'Negyedéves keret', idempotencyKey: k }).expect(200);
    await http.post('/api/owner/state/institutions/RENDORSEG/budget').set(auth(owner)).send({ amount: '30000000', reason: 'Negyedéves keret', idempotencyKey: k }).expect(200);
    expect(tb - (await sysBal('TREASURY'))).toBe(30000000n);
    expect((await instBal('RENDORSEG')) - ib).toBe(30000000n);
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='gov.budget.allocate'`)).rows[0].n).toBeGreaterThanOrEqual(1);
    // intézményi szolgálati jármű az intézmény pénzéből, a meglévő járműnyilvántartásban
    const v = await ok(http.post('/api/owner/state/institutions/RENDORSEG/vehicles').set(auth(owner)).send({ modelCode: 'PANNON_SEDAN', reason: 'Új járőrkocsi', idempotencyKey: key() }));
    const row = await pg.query(`SELECT owner_character_id, owner_institution_id FROM vehicles WHERE plate=$1`, [v.body.plate]);
    expect(row.rows[0].owner_character_id).toBeNull();
    expect(row.rows[0].owner_institution_id).toBeTruthy();
    const ver = await http.get('/api/admin/economy/verify').set(auth(owner)).expect(200);
    expect(ver.body.ok).toBe(true);
  });

  it('párhuzamos műveletek: egyszerre több azonos okmánykérelem → egy kérelem, egy díj', async () => {
    const X = await makePlayer();
    const before = await bank(X);
    const k = key();
    const rs = await Promise.all([0, 1, 2, 3].map(() => http.post('/api/gov/citizen/applications').set(auth(X.token)).send({ characterId: X.cid, typeCode: 'SZEMELYI', idempotencyKey: k })));
    expect(rs.every((r: any) => r.status === 200)).toBe(true);
    expect((await pg.query(`SELECT count(*)::int n FROM gov_applications WHERE character_id=$1`, [X.uuid])).rows[0].n).toBe(1);
    expect(before - (await bank(X))).toBe(5000n);
    // eltérő kulccsal sem nyitható második nyitott kérelem ugyanarra
    expect((await http.post('/api/gov/citizen/applications').set(auth(X.token)).send({ characterId: X.cid, typeCode: 'SZEMELYI', idempotencyKey: key() })).status).toBe(409);
  });

  it('törvénykönyv verziózás: a bírság az elkövetéskor hatályos verzióhoz kötődik; a régi verzió megváltoztathatatlan', async () => {
    const offense = new Date(Date.now() - 1000).toISOString();
    await new Promise((r) => setTimeout(r, 50));
    expect((await http.post('/api/owner/state/laws').set(auth(owner)).send({ code: 'NKRESZ-1', category: 'TRAFFIC', title: 'Sebességtúllépés (szigorított)', fineMin: '100000', fineMax: '200000', jailMin: 0, jailMax: 0, licensePoints: 3 })).status).toBe(400);
    const p = await http.post('/api/owner/state/laws').set(auth(owner)).send({ code: 'NKRESZ-1', category: 'TRAFFIC', title: 'Sebességtúllépés (szigorított)', fineMin: '100000', fineMax: '200000', jailMin: 0, jailMax: 0, licensePoints: 3, reason: 'Közlekedésbiztonsági szigorítás' }).expect(200);
    expect(p.body.version).toBe(2);
    const old = await http.post('/api/gov/police/fines').set(auth(COP.token)).send({ characterId: COP.cid, target: B.cid, lawCode: 'NKRESZ-1', amount: '20000', reason: 'Régi szabálysértés', offenseAt: offense }).then((x: any) => ok(Promise.resolve(x)));
    expect(old.body.law.version).toBe(1);
    expect((await http.post('/api/gov/police/fines').set(auth(COP.token)).send({ characterId: COP.cid, target: B.cid, lawCode: 'NKRESZ-1', amount: '20000', reason: 'Új szabálysértés' })).status).toBe(400);
    const h = await http.get('/api/gov/justice/laws/NKRESZ-1/history').expect(200);
    expect(h.body.items.map((x: any) => x.version)).toEqual([1, 2]);
    await expect(pg.query(`UPDATE laws SET fine_max=1 WHERE code='NKRESZ-1' AND version=1`)).rejects.toThrow();
  });

  it('büntetés-végrehajtás: az idő szerveroldali; ONLINE módban kijelentkezéssel nem telik, újracsatlakozással nem rövidül', async () => {
    const prison = app.get(PrisonService);
    const inm = (await pg.query(`SELECT id, public_id FROM inmates WHERE character_id=$1 AND status='IN_CUSTODY'`, [A.uuid])).rows[0];
    // REAL mód: 10 perc „eltelik” (szerveroldali óra visszaállítása szimulálja az időt)
    await pg.query(`UPDATE inmates SET last_tick_at = now() - interval '10 minutes' WHERE id=$1`, [inm.id]);
    await prison.tickAll();
    expect((await pg.query('SELECT served_minutes FROM inmates WHERE id=$1', [inm.id])).rows[0].served_minutes).toBe(10);
    // ONLINE mód: offline karakter ideje áll
    await pg.query(`UPDATE inmates SET time_mode='ONLINE' WHERE id=$1`, [inm.id]);
    await prison.presence(A.uuid, false, 'MOCK_ADAPTER');
    await pg.query(`UPDATE inmates SET last_tick_at = now() - interval '30 minutes' WHERE id=$1`, [inm.id]);
    await prison.tickAll();
    expect((await pg.query('SELECT served_minutes, status FROM inmates WHERE id=$1', [inm.id])).rows[0]).toEqual({ served_minutes: 10, status: 'IN_CUSTODY' });
    // újracsatlakozás: nem ír jóvá offline időt
    await prison.presence(A.uuid, true, 'MOCK_ADAPTER');
    expect((await pg.query('SELECT served_minutes FROM inmates WHERE id=$1', [inm.id])).rows[0].served_minutes).toBe(10);
    // a fogvatartott nem írhat jóvá saját munkát; őr igen (a beállított 50%-kal)
    await ok(duty(GUARD, 'BV'));
    await http.post(`/api/gov/prison/inmates/${inm.public_id}/work`).set(auth(A.token)).send({ characterId: A.cid, task: 'Konyha', minutes: 60 }).expect(403);
    const w = await http.post(`/api/gov/prison/inmates/${inm.public_id}/work`).set(auth(GUARD.token)).send({ characterId: GUARD.cid, task: 'Konyhai munka', minutes: 40 }).expect(200);
    expect(w.body.credit).toBe(20);
    expect(w.body.released).toBe(true); // 10 letöltött + 20 jóváírt = 30 perc
    expect((await pg.query(`SELECT status FROM enforcements WHERE inmate_id=$1`, [inm.id])).rows[0].status).toBe('COMPLETED');
  });

  it('közlekedés: KRESZ-vizsga helyes válaszai nem mennek ki; vizsgabiztos nem vizsgáztathatja magát', async () => {
    const s = await http.post('/api/gov/transport/kresz').set(auth(B.token)).send({ characterId: B.cid, category: 'B' }).expect(200);
    expect(s.body.questions.length).toBe(10);
    expect(JSON.stringify(s.body)).not.toMatch(/"answer"/);
    const answers: Record<string, number> = {};
    const correct = await pg.query(`SELECT id, answer FROM kresz_questions WHERE id = ANY($1::int[])`, [s.body.questions.map((q: any) => q.id)]);
    for (const q of correct.rows) answers[String(q.id)] = q.answer;
    const r = await http.post(`/api/gov/transport/kresz/${s.body.attemptId}/submit`).set(auth(B.token)).send({ characterId: B.cid, answers }).expect(200);
    expect(r.body.passed).toBe(true);
    await http.post(`/api/gov/transport/kresz/${s.body.attemptId}/submit`).set(auth(B.token)).send({ characterId: B.cid, answers }).expect(409);
    await http.post('/api/gov/transport/driving-tests').set(auth(B.token)).send({ characterId: B.cid, candidate: B.cid, category: 'B', passed: true }).expect(403);
    await http.post('/api/gov/transport/driving-tests').set(auth(EXAM.token)).send({ characterId: EXAM.cid, candidate: B.cid, category: 'B', passed: true }).expect(200);
    const ap = await http.post('/api/gov/citizen/applications').set(auth(B.token)).send({ characterId: B.cid, typeCode: 'JOGOSITVANY_B', idempotencyKey: key() }).expect(200);
    await http.post(`/api/gov/citizen/applications/${ap.body.application}/decide`).set(auth(EXAM.token)).send({ characterId: EXAM.cid, approve: true }).expect(200);
    const docs = await http.get(`/api/gov/citizen/documents?characterId=${B.cid}`).set(auth(B.token)).expect(200);
    expect(docs.body.licenses.some((l: any) => l.status === 'VALID')).toBe(true);
  });

  it('Game Bridge (Mock Adapter): szolgálat és segélyhívás csak teszt-fiók karakterén; éles karakteren elutasítva', async () => {
    const c = await http.post('/api/owner/economy/bridge/clients').set(auth(owner)).send({ name: 'Állami mock adapter', mode: 'MOCK', reason: 'CORE 4.0 teszt' }).expect(200);
    const send = (type: string, payload: any) => {
      const raw = JSON.stringify({ eventId: `ev-${randomUUID()}`, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload });
      const ts = String(Math.floor(Date.now() / 1000));
      const sig = createHmac('sha256', createHash('sha256').update(c.body.secret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
      return http.post('/api/bridge/v1/events').set('Content-Type', 'application/json').set('X-Bridge-Key', c.body.keyId).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw);
    };
    const e1 = await send('EMERGENCY_CALL', { characterId: A.cid, service: 'POLICE', description: 'Szimulált betörés', x: 10, y: 20 }).expect(200);
    expect(e1.body.status).toBe('ACCEPTED');
    const e2 = await send('DUTY_START', { characterId: MEDIC.cid }).expect(200); // MEDIC nem teszt-fiók
    expect(e2.body.status).toBe('REJECTED');
    expect(e2.body.error).toMatch(/MOCK_LIVE_ACCOUNT/);
    const e3 = await send('LICENSE_CHECK', { characterId: B.cid, licenseType: 'DRIVING' }).expect(200);
    expect(e3.body.status).toBe('ACCEPTED');
    const e4 = await send('VEHICLE_CHECK', { officerId: COP.cid, plate: S.plate }).expect(200);
    expect(e4.body.status).toBe('ACCEPTED');
    expect(e4.body.result.found).toBe(true);
    expect(JSON.stringify(e4.body.result)).not.toContain(A.email);
  });
});
