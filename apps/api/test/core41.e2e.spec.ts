/**
 * CORE 4.1 – okmány-aláírás kulcsgyűrűvel (kid + verzió, kulcscsere, 4.0-s okmányok kompatibilitása migráción át)
 * és a lejárt bírságok konfigurálható kezelése (előnézet, audit, automatikus behajtás alapból KI).
 */
import request from 'supertest';
import { Client } from 'pg';
import { randomUUID, createHmac } from 'crypto';
import { mkdtempSync, readdirSync, copyFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { freshDb, env, newUser, TEST_DB } from './helpers';

env();
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');

let app: any; let http: any; let pg: Client; let owner: string;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `k-${randomUUID()}`;
const SECRET_A = 'teszt-kulcs-A-0123456789-abcdefghijklmnopqrstuv';
const SECRET_B = 'teszt-kulcs-B-9876543210-zyxwvutsrqponmlkjihgfedc';
const legacyDoc = { public_id: 'NRP-SZ-940001', type_code: 'SZEMELYI', issued_at: new Date('2026-06-01T10:00:00Z'), expires_at: new Date('2031-06-01T10:00:00Z'), data: { holder: 'Régi Okmány', personalId: '111111AA' } };

beforeAll(async () => {
  await freshDb();
  // 1) a 4.0 állapot: csak 0001–0009
  const dir = mkdtempSync(join(tmpdir(), 'mig40-'));
  const src = join(__dirname, '..', 'migrations');
  for (const f of readdirSync(src).filter((f) => f.endsWith('.sql') && f <= '0009_zzz')) copyFileSync(join(src, f), join(dir, f));
  await runMigrations(TEST_DB, dir, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  // 2) egy 4.0-ban (régi algoritmussal) kiállított okmány közvetlenül az adatbázisba – pontosan a 4.0 aláírásával
  const u = (await pg.query(`INSERT INTO users(email, username, password_hash, role) VALUES ('legacy40@test.hu','legacy40','x','PLAYER') RETURNING id`)).rows[0].id;
  const c = (await pg.query(`INSERT INTO characters(public_id, personal_id, user_id, first_name, last_name, birth_date, gender, address, phone) VALUES ('NB-94001','111111AA',$1,'Okmány','Régi','1990-01-01','FERFI','I. kerület','+36 20 000 9401') RETURNING id`, [u])).rows[0].id;
  const inst = (await pg.query(`SELECT id FROM institutions WHERE code='KORMANYABLAK'`)).rows[0].id;
  const k40 = createHmac('sha256', process.env.JWT_SECRET!).update('nemesis-documents-v1').digest();
  const iso = (x: any) => (x ? new Date(x).toISOString() : '');
  const keys = Object.keys(legacyDoc.data).sort();
  const canon = [legacyDoc.public_id, legacyDoc.type_code, c, iso(legacyDoc.issued_at), iso(legacyDoc.expires_at), JSON.stringify(legacyDoc.data, keys)].join('|');
  const sig = createHmac('sha256', k40).update(canon).digest('hex');
  await pg.query(`INSERT INTO documents(public_id, type_code, character_id, issuer_institution_id, data, issued_at, expires_at, signature) VALUES ($1,'SZEMELYI',$2,$3,$4,$5,$6,$7)`,
    [legacyDoc.public_id, c, inst, JSON.stringify(legacyDoc.data), legacyDoc.issued_at, legacyDoc.expires_at, sig]);
  // 3) frissítés 4.1-re: a teljes migrációs lánc (csak a 0010+ fut le)
  await runMigrations(TEST_DB, undefined, () => {});
  app = await createApp(); await app.init(); http = request(app.getHttpServer());
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner41' });
  await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner41'`);
  owner = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner41', password: o.password }).expect(200)).body.accessToken;
  await http.post('/api/admin/economy/mint').set(auth(owner)).send({ amount: '10000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-41-initial' }).expect(200);
}, 120000);
afterAll(async () => { delete process.env.DOCUMENT_SIGNING_KEYS; delete process.env.DOCUMENT_SIGNING_ACTIVE_KID; await pg.end(); if (app) await app.close(); });

async function player() {
  const u = await newUser(app);
  const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200);
  await http.post(`/api/admin/users/${me.body.id}/role`).set(auth(owner)).send({ role: 'PLAYER', reason: 'teszt' }).expect(200);
  const c = await http.post('/api/characters').set(auth(u.token)).send({ lastName: 'Kulcs', firstName: 'Tamás', birthDate: '1991-02-02', gender: 'FERFI', address: 'II. kerület' }).expect(201);
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  return { token: u.token, cid: c.body.id, uuid };
}
const verify = (publicId: string, extra: any = {}) => http.post('/api/gov/citizen/verify').send({ publicId, ...extra }).expect(200).then((r: any) => r.body);
async function issueHB(p: any) { // azonnal kiállított okmány (hatósági bizonyítvány) – előtte személyi kell, azt a kormányablak bírálja
  return (await http.post('/api/gov/citizen/applications').set(auth(p.token)).send({ characterId: p.cid, typeCode: 'HATOSAGI_BIZONYITVANY', idempotencyKey: key() }).expect(200)).body.document;
}

describe('Okmány-aláírás: kulcsazonosító, verzió, kulcscsere, 4.0-kompatibilitás', () => {
  let P: any, docA: string, docB: string;
  it('a 4.0-ban kiállított okmány a 0010 migráció után is ellenőrizhető (legacy-v1, 1-es verzió)', async () => {
    const r = await verify(legacyDoc.public_id);
    expect(r.valid).toBe(true);
    expect(r.signature).toEqual({ kid: 'legacy-v1', version: 1, check: 'OK' });
    // a régi okmány hamisítása továbbra is kiderül
    expect((await verify(legacyDoc.public_id, { data: { ...legacyDoc.data, holder: 'Hamis' } })).valid).toBe(false);
  });
  it('új aktív kulcs: az új okmány kid-et és 2-es verziót kap; a régi okmány változatlanul érvényes', async () => {
    P = await player();
    // személyi a hatósági bizonyítványhoz: owner nevez ki ügyintézőt
    const clerk = await player();
    const rid = (await pg.query(`SELECT r.id FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code='KORMANYABLAK' AND r.code='UGYINTEZO'`)).rows[0].id;
    await http.post('/api/owner/state/institutions/KORMANYABLAK/members').set(auth(owner)).send({ target: clerk.cid, rankId: String(rid), reason: 'teszt ügyintéző' }).expect(200);
    const ap = await http.post('/api/gov/citizen/applications').set(auth(P.token)).send({ characterId: P.cid, typeCode: 'SZEMELYI', idempotencyKey: key() }).expect(200);
    await http.post(`/api/gov/citizen/applications/${ap.body.application}/decide`).set(auth(clerk.token)).send({ characterId: clerk.cid, approve: true }).expect(200);
    process.env.DOCUMENT_SIGNING_KEYS = `k2026a=${SECRET_A}`; process.env.DOCUMENT_SIGNING_ACTIVE_KID = 'k2026a';
    docA = await issueHB(P);
    const ra = await verify(docA);
    expect(ra.valid).toBe(true);
    expect(ra.signature).toEqual({ kid: 'k2026a', version: 2, check: 'OK' });
    expect((await verify(legacyDoc.public_id)).valid).toBe(true);
  });
  it('kulcscsere (k2026a → k2026b): a korábbi okmányok ellenőrizhetők maradnak, az új a b kulccsal készül', async () => {
    process.env.DOCUMENT_SIGNING_KEYS = `k2026a=${SECRET_A};k2026b=${SECRET_B}`; process.env.DOCUMENT_SIGNING_ACTIVE_KID = 'k2026b';
    docB = await issueHB(P); // a hatósági bizonyítvány újra kiállítható (a korábbi REPLACED lesz, de az aláírása ellenőrizhető marad)
    expect((await verify(docB)).signature.kid).toBe('k2026b');
    const oldA = await verify(docA);
    expect(oldA.signature).toEqual({ kid: 'k2026a', version: 2, check: 'OK' });
    expect((await verify(legacyDoc.public_id)).signature.check).toBe('OK');
    // módosított adat a régi kulccsal aláírt okmányon: MISMATCH (hamis)
    expect((await verify(docB, { data: { holder: 'Hamis Név' } })).signature.check).toBe('MISMATCH');
  });
  it('ha egy kulcs kikerül a gyűrűből, az okmány „nem ellenőrizhető” – nem „hamis”', async () => {
    process.env.DOCUMENT_SIGNING_KEYS = `k2026b=${SECRET_B}`;
    const r = await verify(docA);
    expect(r.signature.check).toBe('KEY_UNAVAILABLE');
    expect(r.valid).toBe(false);
    expect(r.reason).not.toMatch(/HAMIS/);
    process.env.DOCUMENT_SIGNING_KEYS = `k2026a=${SECRET_A};k2026b=${SECRET_B}`;
    expect((await verify(docA)).signature.check).toBe('OK');
  });
  it('titkos kulcs nem kerül API-válaszba, auditba vagy az adatbázisba; az okmány kid / verzió nem írható át', async () => {
    const k = await http.get('/api/owner/state/signing-keys').set(auth(owner)).expect(200);
    const txt = JSON.stringify(k.body);
    expect(txt).not.toContain(SECRET_A); expect(txt).not.toContain(SECRET_B);
    expect(k.body.items.find((x: any) => x.active).kid).toBe('k2026b');
    const dump = JSON.stringify((await pg.query(`SELECT data FROM audit_log`)).rows) + JSON.stringify((await pg.query(`SELECT * FROM documents`)).rows) + JSON.stringify((await pg.query(`SELECT value FROM settings`).catch(() => ({ rows: [] }))).rows);
    expect(dump).not.toContain(SECRET_A); expect(dump).not.toContain(SECRET_B);
    await expect(pg.query(`UPDATE documents SET sig_kid='legacy-v1' WHERE public_id=$1`, [docA])).rejects.toThrow();
  });
});

describe('Lejárt bírságok: konfigurálható kezelés, előnézet, audit, automatikus behajtás alapból KI', () => {
  let P: any, fineId: string;
  const setS = (k: string, value: number) => http.patch(`/api/admin/settings/${k}`).set(auth(owner)).send({ value, reason: '4.1 teszt' }).expect(200);
  it('alapállapot: semmi nem történik a lejárt bírsággal (mindkét kapcsoló 0)', async () => {
    P = await player();
    await http.post('/api/admin/economy/grant').set(auth(owner)).send({ characterId: P.cid, amount: '1000000', reason: 'teszt', idempotencyKey: key() }).expect(200);
    const law = (await pg.query(`SELECT id FROM laws WHERE code='NKRESZ-4' AND valid_to IS NULL`)).rows[0].id;
    const inst = (await pg.query(`SELECT id FROM institutions WHERE code='RENDORSEG'`)).rows[0].id;
    fineId = 'BIR-T41-1';
    await pg.query(`INSERT INTO fines(public_id, character_id, institution_id, law_id, offense_at, amount, reason, due_at) VALUES ($1,$2,$3,$4, now() - interval '30 days', 10000, 'teszt', now() - interval '20 days')`, [fineId, P.uuid, inst, law]);
    const pv = await http.get('/api/owner/state/fines/overdue/preview').set(auth(owner)).expect(200);
    expect(pv.body.config).toMatchObject({ overdue: false, collect: false });
    expect(pv.body.items.find((x: any) => x.publicId === fineId).action).toMatch(/^NONE/);
    const r = await http.post('/api/owner/state/fines/overdue/run').set(auth(owner)).send({ reason: 'próbafuttatás alapállapotban' }).expect(200);
    expect(r.body.marked).toBe(0);
    expect((await pg.query(`SELECT status FROM fines WHERE public_id=$1`, [fineId])).rows[0].status).toBe('UNPAID');
  });
  it('indoklás nélkül nem futtatható; az előnézet semmit nem módosít', async () => {
    await http.post('/api/owner/state/fines/overdue/run').set(auth(owner)).send({}).expect(400);
    await setS('fines_overdue_enabled', 1);
    const pv = await http.get('/api/owner/state/fines/overdue/preview').set(auth(owner)).expect(200);
    const it = pv.body.items.find((x: any) => x.publicId === fineId);
    expect(it.action).toBe('MARK_OVERDUE'); expect(it.lateFee).toBe('2000');
    expect((await pg.query(`SELECT status, late_fee FROM fines WHERE public_id=$1`, [fineId])).rows[0]).toEqual({ status: 'UNPAID', late_fee: '0' });
  });
  it('OVERDUE + egyszeri pótlék (ismételt futás sem számol újra); auditálva', async () => {
    await http.post('/api/owner/state/fines/overdue/run').set(auth(owner)).send({ reason: 'havi lejárt bírság feldolgozás' }).expect(200);
    await http.post('/api/owner/state/fines/overdue/run').set(auth(owner)).send({ reason: 'ismételt futtatás' }).expect(200);
    expect((await pg.query(`SELECT status, late_fee FROM fines WHERE public_id=$1`, [fineId])).rows[0]).toEqual({ status: 'OVERDUE', late_fee: '2000' });
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='gov.fine.overdue' AND target_id=$1`, [fineId])).rows[0].n).toBe(1);
    expect((await pg.query(`SELECT count(*)::int n FROM fine_overdue_runs WHERE mode='RUN'`)).rows[0].n).toBeGreaterThanOrEqual(3);
  });
  it('automatikus behajtás csak bekapcsolva és türelmi idő után; pontosan egyszer; a kézi fizetéssel sem duplázódik', async () => {
    await pg.query(`UPDATE fines SET overdue_at = now() - interval '10 days' WHERE public_id=$1`, [fineId]);
    // kikapcsolt behajtás: nem nyúl hozzá
    expect((await http.post('/api/owner/state/fines/overdue/run').set(auth(owner)).send({ reason: 'behajtás nélkül' }).expect(200)).body.collected).toBe(0);
    await setS('fines_auto_collect_enabled', 1);
    const bal0 = BigInt((await pg.query(`SELECT balance FROM ledger_accounts WHERE owner_id=$1 AND kind='CHECKING'`, [P.uuid])).rows[0].balance);
    const pv = await http.get('/api/owner/state/fines/overdue/preview').set(auth(owner)).expect(200);
    expect(pv.body.items.find((x: any) => x.publicId === fineId).action).toBe('COLLECT');
    const rs = await Promise.all([1, 2, 3].map(() => http.post('/api/owner/state/fines/overdue/run').set(auth(owner)).send({ reason: 'párhuzamos behajtás' })));
    expect(rs.every((r: any) => r.status === 200)).toBe(true);
    const bal1 = BigInt((await pg.query(`SELECT balance FROM ledger_accounts WHERE owner_id=$1 AND kind='CHECKING'`, [P.uuid])).rows[0].balance);
    expect(bal0 - bal1).toBe(12000n);
    expect((await pg.query(`SELECT status, collected_automatically FROM fines WHERE public_id=$1`, [fineId])).rows[0]).toEqual({ status: 'PAID', collected_automatically: true });
    // a játékos utólag nem fizetheti még egyszer
    const again = await http.post(`/api/gov/citizen/fines/${fineId}/pay`).set(auth(P.token)).send({ characterId: P.cid }).expect(200);
    expect(again.body.replayed).toBe(true);
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='gov.fine.auto_collect'`)).rows[0].n).toBe(1);
  });
  it('a játékos az OVERDUE bírságot pótlékkal együtt fizeti be; fedezethiánynál a behajtás kihagyja', async () => {
    const poor = await player();
    const law = (await pg.query(`SELECT id FROM laws WHERE code='NKRESZ-4' AND valid_to IS NULL`)).rows[0].id;
    const inst = (await pg.query(`SELECT id FROM institutions WHERE code='RENDORSEG'`)).rows[0].id;
    const bal = BigInt((await pg.query(`SELECT balance FROM ledger_accounts WHERE owner_id=$1 AND kind='CHECKING'`, [poor.uuid])).rows[0].balance);
    await pg.query(`INSERT INTO fines(public_id, character_id, institution_id, law_id, offense_at, amount, reason, due_at, status, late_fee, overdue_at) VALUES ('BIR-T41-2',$1,$2,$3, now(), $4, 't', now() - interval '20 days','OVERDUE',2000, now() - interval '10 days')`, [poor.uuid, inst, law, (bal + 1n).toString()]);
    const r = await http.post('/api/owner/state/fines/overdue/run').set(auth(owner)).send({ reason: 'fedezethiány teszt' }).expect(200);
    expect(r.body.details.some((d: any) => d.fine === 'BIR-T41-2' && d.action === 'INSUFFICIENT_FUNDS')).toBe(true);
    await http.post('/api/admin/economy/grant').set(auth(owner)).send({ characterId: poor.cid, amount: '10000', reason: 'teszt', idempotencyKey: key() }).expect(200);
    const p = await http.post(`/api/gov/citizen/fines/BIR-T41-2/pay`).set(auth(poor.token)).send({ characterId: poor.cid }).expect(200);
    expect(p.body.amount).toBe((bal + 1n + 2000n).toString());
    await setS('fines_auto_collect_enabled', 0); await setS('fines_overdue_enabled', 0);
  });
});
