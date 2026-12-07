import request from 'supertest';
import { Client } from 'pg';
import { freshDb, env, newUser, lastMailToken, totp, totpNext, TEST_DB } from './helpers';

env();
// a konfiguráció a környezeti változókból töltődik, ezért az importok a beállítás után jönnek
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');

let app: any; let http: any; let pg: Client;
let owner: { token: string };
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `k-${Math.random().toString(36).slice(2)}-${Date.now()}`;

async function makePlayer() {
  const u = await newUser(app);
  const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200);
  await http.post(`/api/admin/users/${me.body.id}/role`).set(auth(owner.token)).send({ role: 'PLAYER', reason: 'teszt felvétel' }).expect(200);
  const c = await http.post('/api/characters').set(auth(u.token)).send({ lastName: 'Kovács', firstName: 'Bence', birthDate: '1998-02-11', gender: 'FERFI', address: 'XIII. kerület, Szövetség utca 76.' }).expect(201);
  return { ...u, userId: me.body.id, cid: c.body.id as string };
}

beforeAll(async () => {
  await freshDb();
  await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); http = request(app.getHttpServer());
  // redis teszt-db ürítése
  const { RedisService } = require('../src/db/redis.service');
  await app.get(RedisService).client.flushdb();
  // tulajdonos + kezdő pénzkínálat
  const o = await newUser(app, { name: 'owner' });
  await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner', password: o.password }).expect(200);
  owner = { token: l.body.accessToken };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '1000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-001' }).expect(200);
});
afterAll(async () => { await pg.end(); await app.close(); });

describe('Fiókrendszer', () => {
  it('belépés csak megerősített e-mail-címmel', async () => {
    await http.post('/api/auth/register').send({ email: 'nemigazolt@test.hu', username: 'nemigazolt', password: 'Jelszo12345', birthYear: 1990, acceptRules: true }).expect(201);
    const r = await http.post('/api/auth/login').send({ login: 'nemigazolt', password: 'Jelszo12345' }).expect(403);
    expect(r.body.code).toBe('EMAIL_NOT_VERIFIED');
  });
  it('gyenge jelszó és duplikált e-mail elutasítva', async () => {
    await http.post('/api/auth/register').send({ email: 'gyenge@test.hu', username: 'gyenge', password: 'rovid', birthYear: 1990, acceptRules: true }).expect(400);
    await http.post('/api/auth/register').send({ email: 'NEMIGAZOLT@test.hu', username: 'masik', password: 'Jelszo12345', birthYear: 1990, acceptRules: true }).expect(409);
  });
  it('refresh rotáció és ellopott token újrahasználatának észlelése', async () => {
    const u = await newUser(app);
    const r1 = await http.post('/api/auth/refresh').set('x-nemesis-client', 'native').send({ refreshToken: u.refresh }).expect(200);
    await http.post('/api/auth/refresh').set('x-nemesis-client', 'native').send({ refreshToken: r1.body.refreshToken }).expect(200);
    // a régi (már lecserélt) token újrahasználata → minden munkamenet megszűnik
    await http.post('/api/auth/refresh').set('x-nemesis-client', 'native').send({ refreshToken: u.refresh }).expect(401);
    const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
    await http.get('/api/auth/me').set(auth(u.token)).expect(401);
  });
  it('kétlépcsős azonosítás és helyreállító kód', async () => {
    const u = await newUser(app);
    const s = await http.post('/api/auth/2fa/setup').set(auth(u.token)).expect(200);
    const en = await http.post('/api/auth/2fa/enable').set(auth(u.token)).send({ code: totp(s.body.secret) }).expect(200);
    expect(en.body.recoveryCodes).toHaveLength(8);
    const l = await http.post('/api/auth/login').send({ login: u.name, password: u.password }).expect(200);
    expect(l.body.mfaRequired).toBe(true);
    await http.post('/api/auth/login/mfa').send({ mfaToken: l.body.mfaToken, code: '000000' }).expect(401);
    const ok = await http.post('/api/auth/login/mfa').send({ mfaToken: l.body.mfaToken, code: totpNext(s.body.secret) }).expect(200);
    expect(ok.body.accessToken).toBeTruthy();
    const l2 = await http.post('/api/auth/login').send({ login: u.name, password: u.password }).expect(200);
    await http.post('/api/auth/login/mfa').send({ mfaToken: l2.body.mfaToken, code: en.body.recoveryCodes[0] }).expect(200);
  });
  it('elfelejtett jelszó', async () => {
    const u = await newUser(app);
    await http.post('/api/auth/forgot-password').send({ email: u.email }).expect(200);
    const t = await lastMailToken(app, u.email, 'reset');
    await http.post('/api/auth/reset-password').send({ token: t, password: 'UjJelszo98765' }).expect(200);
    await http.post('/api/auth/reset-password').send({ token: t, password: 'UjJelszo98765' }).expect(400);
    await http.post('/api/auth/login').send({ login: u.name, password: 'UjJelszo98765' }).expect(200);
  });
  it('kitiltás azonnal kizár', async () => {
    const u = await newUser(app);
    const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200);
    await http.post(`/api/admin/users/${me.body.id}/ban`).set(auth(owner.token)).send({ reason: 'Teszt kitiltás' }).expect(201);
    await http.get('/api/auth/me').set(auth(u.token)).expect(401);
    const r = await http.post('/api/auth/login').send({ login: u.name, password: u.password }).expect(403);
    expect(r.body.code).toBe('BANNED');
  });
  it('jogosultság: alacsonyabb rang nem kezelhet magasabbat', async () => {
    const mod = await newUser(app);
    const me = await http.get('/api/auth/me').set(auth(mod.token));
    await http.post(`/api/admin/users/${me.body.id}/role`).set(auth(owner.token)).send({ role: 'ADMIN', reason: 'teszt' }).expect(200);
    const ownerId = (await pg.query(`SELECT id FROM users WHERE username='owner'`)).rows[0].id;
    await http.post(`/api/admin/users/${ownerId}/ban`).set(auth(mod.token)).send({ reason: 'próba' }).expect(403);
    await http.post('/api/admin/economy/mint').set(auth(mod.token)).send({ amount: '5', reason: 'csalás', idempotencyKey: 'mint-hack-0001' }).expect(403);
  });
});

describe('Whitelist folyamat', () => {
  it('jelentkezés → vizsga → elbírálás → interjú → PLAYER', async () => {
    const u = await newUser(app);
    await http.post('/api/characters').set(auth(u.token)).send({}).expect(403); // jelentkező még nem hozhat létre karaktert
    await http.post('/api/whitelist/apply').set(auth(u.token)).send({ rpExperience: 'Három év FiveM szerepjáték tapasztalat, több szerveren.', characterConcept: 'Kovács Bence, egy XIII. kerületi fiatal vállalkozó, aki logisztikai céget alapít és a törvényes úton próbál felemelkedni.', motivation: 'Komoly, magyar nyelvű szerepjátékot keresek.' }).expect(201);
    const ex = await http.post('/api/whitelist/exam/start').set(auth(u.token)).expect(200);
    expect(ex.body.questions[0].correct).toBeUndefined();
    const correct = await pg.query('SELECT id, correct FROM exam_questions');
    const map = new Map(correct.rows.map((r) => [r.id, r.correct]));
    const sub = await http.post('/api/whitelist/exam/submit').set(auth(u.token)).send({ attemptId: ex.body.attemptId, answers: ex.body.questions.map((q: any) => map.get(q.id)) }).expect(200);
    expect(sub.body.passed).toBe(true);
    const app1 = (await http.get('/api/whitelist/me').set(auth(u.token))).body;
    expect(app1.status).toBe('SUBMITTED');
    await http.post(`/api/whitelist/applications/${app1.id}/decide`).set(auth(owner.token)).send({ decision: 'INTERVIEW' }).expect(200);
    const iv = await http.post(`/api/whitelist/applications/${app1.id}/interview`).set(auth(owner.token)).send({ scheduledAt: new Date(Date.now() + 3600000).toISOString() }).expect(201);
    await http.post(`/api/whitelist/interviews/${iv.body.id}/result`).set(auth(owner.token)).send({ result: 'PASSED' }).expect(200);
    const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200);
    expect(me.body.role).toBe('PLAYER');
  });
});

describe('Karakterek', () => {
  it('karakter létrehozás induló pénzzel, korlát és megváltoztathatatlan azonosítók', async () => {
    const p = await makePlayer();
    expect(p.cid).toMatch(/^NB-\d+$/);
    const s = await http.get(`/api/economy/${p.cid}/summary`).set(auth(p.token)).expect(200);
    expect(s.body.total).toBe('300000');
    await http.post('/api/characters').set(auth(p.token)).send({ lastName: 'Nagy', firstName: 'Anna', birthDate: '1990-05-05', gender: 'NO', address: 'V. kerület, Pál utca 1.' }).expect(201);
    const r = await http.post('/api/characters').set(auth(p.token)).send({ lastName: 'Tóth', firstName: 'Péter', birthDate: '1990-05-05', gender: 'FERFI', address: 'V. kerület, Pál utca 2.' }).expect(400);
    expect(r.body.code).toBe('CHARACTER_LIMIT');
    await expect(pg.query(`UPDATE characters SET public_id='NB-1' WHERE public_id=$1`, [p.cid])).rejects.toThrow(/nem módosíthatók/);
    await http.post('/api/characters').set(auth(p.token)).send({ lastName: 'kovács', firstName: 'X', birthDate: '2015-01-01', gender: 'FERFI', address: 'xx' }).expect(400);
  });
});

describe('NFt gazdaság', () => {
  let a: any, b: any;
  beforeAll(async () => { a = await makePlayer(); b = await makePlayer(); });

  it('átutalás adóval, idempotencia és fedezetellenőrzés', async () => {
    const k = key();
    const t1 = await http.post(`/api/economy/${a.cid}/transfer`).set(auth(a.token)).send({ to: b.cid, amount: '10000', reference: 'Kölcsön', idempotencyKey: k }).expect(200);
    expect(t1.body.tax).toBe('100');
    const t2 = await http.post(`/api/economy/${a.cid}/transfer`).set(auth(a.token)).send({ to: b.cid, amount: '10000', reference: 'Kölcsön', idempotencyKey: k }).expect(200);
    expect(t2.body.replayed).toBe(true); expect(t2.body.entryId).toBe(t1.body.entryId);
    await http.post(`/api/economy/${a.cid}/transfer`).set(auth(a.token)).send({ to: b.cid, amount: '999', reference: 'más', idempotencyKey: k }).expect(409);
    const sa = (await http.get(`/api/economy/${a.cid}/summary`).set(auth(a.token))).body;
    expect(sa.accounts.find((x: any) => x.kind === 'CHECKING').balance).toBe(String(250000 - 10100));
    const r = await http.post(`/api/economy/${a.cid}/transfer`).set(auth(a.token)).send({ to: b.cid, amount: '999999999', idempotencyKey: key() }).expect(400);
    expect(r.body.code).toBe('INSUFFICIENT_FUNDS');
    await http.post(`/api/economy/${b.cid}/transfer`).set(auth(a.token)).send({ to: a.cid, amount: '1', idempotencyKey: key() }).expect(403); // más karakteréről nem utalhat
    await http.post(`/api/economy/${a.cid}/transfer`).set(auth(a.token)).send({ to: b.cid, amount: '-5', idempotencyKey: key() }).expect(400);
    await http.post(`/api/economy/${a.cid}/transfer`).set(auth(a.token)).send({ to: b.cid, amount: '1.5', idempotencyKey: key() }).expect(400);
  });

  it('készpénz és megtakarítás mozgatás, tranzakciótörténet', async () => {
    await http.post(`/api/economy/${a.cid}/move`).set(auth(a.token)).send({ op: 'SAVINGS_DEPOSIT', amount: '100000', idempotencyKey: key() }).expect(200);
    await http.post(`/api/economy/${a.cid}/move`).set(auth(a.token)).send({ op: 'CASH_DEPOSIT', amount: '50000', idempotencyKey: key() }).expect(200);
    const r = await http.post(`/api/economy/${a.cid}/move`).set(auth(a.token)).send({ op: 'CASH_WITHDRAW', amount: '99999999', idempotencyKey: key() }).expect(400);
    expect(r.body.code).toBe('INSUFFICIENT_FUNDS');
    const h = await http.get(`/api/economy/${a.cid}/transactions?limit=5`).set(auth(a.token)).expect(200);
    expect(h.body.items.length).toBe(5);
    expect(h.body.items.some((i: any) => i.type === 'TRANSFER' && i.counterparty.includes(b.cid))).toBe(true);
  });

  it('párhuzamos átutalások: nincs pénzduplikáció és nincs negatív egyenleg', async () => {
    const before = (await http.get(`/api/economy/${b.cid}/summary`).set(auth(b.token))).body;
    const chk = BigInt(before.accounts.find((x: any) => x.kind === 'CHECKING').balance);
    // 60 egyidejű kérés, egyenként a teljes egyenleg 1/40-éből → csak annyi sikerülhet, amennyire van fedezet
    const amt = chk / 40n;
    const reqs = Array.from({ length: 60 }, () => http.post(`/api/economy/${b.cid}/transfer`).set(auth(b.token)).send({ to: a.cid, amount: amt.toString(), idempotencyKey: key() }));
    const res = await Promise.all(reqs);
    const ok = res.filter((r) => r.status === 200).length, fail = res.filter((r) => r.body.code === 'INSUFFICIENT_FUNDS').length;
    const other = res.filter((r) => r.status !== 200 && r.body.code !== 'INSUFFICIENT_FUNDS').map((r) => `${r.status}:${r.body.code}:${r.body.message}`);
    expect(other).toEqual([]);
    expect(ok + fail).toBe(60);
    const after = (await http.get(`/api/economy/${b.cid}/summary`).set(auth(b.token))).body;
    const left = BigInt(after.accounts.find((x: any) => x.kind === 'CHECKING').balance);
    expect(left >= 0n).toBe(true);
    expect(left).toBe(chk - BigInt(ok) * (amt + (amt * 100n) / 10000n));
    // ugyanaz a kulcs 20 párhuzamos kérésben → pontosan egy könyvelés
    const k = key();
    const same = await Promise.all(Array.from({ length: 20 }, () => http.post(`/api/economy/${a.cid}/transfer`).set(auth(a.token)).send({ to: b.cid, amount: '7', idempotencyKey: k })));
    expect(new Set(same.map((r) => r.body.entryId)).size).toBe(1);
    const cnt = await pg.query(`SELECT COUNT(*)::int n FROM journal_entries WHERE idempotency_key LIKE $1`, [`%:${k}`]);
    expect(cnt.rows[0].n).toBe(1);
  });

  it('a főkönyv nem módosítható és nem törölhető, kiegyensúlyozatlan tétel nem rögzíthető', async () => {
    await expect(pg.query(`UPDATE postings SET amount = amount * 2`)).rejects.toThrow(/nem módosíthatók/);
    await expect(pg.query(`DELETE FROM journal_entries`)).rejects.toThrow(/nem módosíthatók/);
    await expect(pg.query(`TRUNCATE postings CASCADE`)).rejects.toThrow();
    const acc = (await pg.query(`SELECT id FROM ledger_accounts WHERE kind='TREASURY'`)).rows[0].id;
    await expect((async () => {
      await pg.query('BEGIN');
      try {
        await pg.query(`INSERT INTO journal_entries(id,idempotency_key,request_hash,type,reason,prev_hash,hash,created_at) VALUES (gen_random_uuid(),'hack-1','x','ADJUSTMENT','hack','x','hack-hash',now())`);
        const e = (await pg.query(`SELECT id FROM journal_entries WHERE idempotency_key='hack-1'`)).rows[0].id;
        await pg.query(`INSERT INTO postings(entry_id,account_id,amount,balance_after) VALUES ($1,$2,1000000,0)`, [e, acc]);
        await pg.query('COMMIT');
      } catch (err) { await pg.query('ROLLBACK'); throw err; }
    })()).rejects.toThrow(/Kiegyensúlyozatlan/);
  });

  it('pénzkibocsátás csak tulajdonosnak, teljes főkönyv-ellenőrzés hibátlan', async () => {
    await http.post('/api/admin/economy/mint').set(auth(a.token)).send({ amount: '5', reason: 'csalás', idempotencyKey: 'mint-hack-0002' }).expect(403);
    await http.post('/api/admin/economy/interest/run').set(auth(owner.token)).expect(200);
    const v = await http.get('/api/admin/economy/verify').set(auth(owner.token)).expect(200);
    expect(v.body.ok).toBe(true);
    expect(v.body.totalBalance).toBe('0');
    const st = await http.get('/api/admin/economy/stats').set(auth(owner.token)).expect(200);
    expect(st.body.money_supply).toBe('1000000000');
  });
});
