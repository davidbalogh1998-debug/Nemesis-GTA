/**
 * CORE 5.1 – stabilizálás: vírusellenőrzés karanténnal (valódi clamd INSTREAM), web push (valódi RFC 8291 titkosítás és VAPID
 * egy helyi push-szolgáltató ellen), aláírókulcs-kezelőfelület API-ja (titok nélkül), WebSocket-szerepkörök.
 *
 * A clamd-t igénylő tesztek valódi clamd-vel futnak (CLAMAV_HOST/CLAMAV_PORT, alap 127.0.0.1:3310). Ha nem érhető el, ezek a
 * tesztek KIHAGYOTTKÉNT jelennek meg (nem sikeresként) – lásd a tesztjelentést.
 */
import request from 'supertest';
import { Client } from 'pg';
import { createServer, Server } from 'https';
import { createECDH, randomBytes } from 'crypto';
import { spawnSync } from 'child_process';
import WebSocket from 'ws';
import { freshDb, env, newUser, TEST_DB } from './helpers';

env();
const CLAM_PORT = Number(process.env.CLAMAV_PORT || 3310);
const clamUp = spawnSync(process.execPath, ['-e', `const s=require('net').connect(${CLAM_PORT},'${process.env.CLAMAV_HOST || '127.0.0.1'}',()=>s.write('zPING\\0'));s.on('data',d=>{process.exit(String(d).startsWith('PONG')?0:1)});s.on('error',()=>process.exit(1));setTimeout(()=>process.exit(1),2000)`]).status === 0;
const itClam = clamUp ? it : it.skip;
if (!clamUp) console.warn('[core51] clamd nem érhető el – a valódi vírusellenőrzési tesztek KIHAGYVA.');

// A szabványos EICAR tesztfájl – futásidőben összerakva, hogy maga a forrásfájl ne riassza a víruskeresőket.
const EICAR = Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$' + 'EICAR-STANDARD-ANTIVIRUS' + '-TEST-FILE!$H+H*');
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000' + '1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');

const saved = { ...process.env };
process.env.AV_MODE = 'clamav';
process.env.CLAMAV_TIMEOUT_MS = '5000';
process.env.AV_MAX_ATTEMPTS = '3';
process.env.PUSH_ALLOW_LOCAL_TEST = '1';
// helyi push-szolgáltató önaláírt tanúsítvánnyal (csak ehhez a teszthez)
const TLS_DIR = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'push-tls-'));
spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${TLS_DIR}/k.pem`, '-out', `${TLS_DIR}/c.pem`, '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1']);
process.env.PUSH_TEST_CA = `${TLS_DIR}/c.pem`;
// teszt VAPID kulcspár (csak ehhez a teszthez generálva)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const vk = require('web-push').generateVAPIDKeys();
process.env.VAPID_PUBLIC_KEY = vk.publicKey; process.env.VAPID_PRIVATE_KEY = vk.privateKey; process.env.VAPID_SUBJECT = 'mailto:teszt@nemesis.local';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');

let app: any; let http: any; let pg: Client; let owner: string; let port: number;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
let A: { token: string; id: string; name: string }, B: { token: string; id: string; name: string };
const upload = (tok: string, buf: Buffer, name: string) => http.post('/api/connect/files').set(auth(tok)).field('purpose', 'CHAT').attach('file', buf, name);

beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  process.env.UPLOAD_DIR = require('path').join(require('os').tmpdir(), `nemesis-up51-${Date.now()}`);
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); port = app.getHttpServer().address().port; http = request(app.getHttpServer());
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner51' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner51'`);
  owner = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner51', password: o.password }).expect(200)).body.accessToken;
  for (const k of ['A', 'B']) {
    const u = await newUser(app); const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200);
    await http.post(`/api/admin/users/${me.body.id}/role`).set(auth(owner)).send({ role: 'PLAYER', reason: 'teszt' }).expect(200);
    const tok = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: u.name, password: u.password }).expect(200)).body.accessToken;
    if (k === 'A') A = { token: tok, id: me.body.id, name: u.name }; else B = { token: tok, id: me.body.id, name: u.name };
  }
}, 120000);
afterAll(async () => { await pg.end(); if (app) await app.close(); for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); });

describe('Vírusellenőrzés és karantén (ClamAV)', () => {
  itClam('tiszta fájl: valódi clamd ellenőrzés után CLEAN, letölthető és csatolható', async () => {
    const r = await upload(A.token, PNG, 'kep.png').expect(200);
    expect(r.body.scanStatus).toBe('CLEAN');
    const f = (await pg.query('SELECT scan_status, scan_engine, quarantined FROM files WHERE id=$1', [r.body.id])).rows[0];
    expect(f).toMatchObject({ scan_status: 'CLEAN', scan_engine: 'clamav', quarantined: false });
    await http.get(`/api/connect/files/${r.body.id}`).set(auth(A.token)).expect(200);
    await http.post('/api/connect/channels/CH-000002/messages').set(auth(A.token)).send({ clientMsgId: `c-${Date.now()}`, content: 'kép', attachments: [r.body.id] }).expect(200);
  });

  itClam('fertőzött fájl (EICAR): elutasítva, tartalma törölve, soha nem szolgálható ki, moderációs naplóba kerül', async () => {
    const r = await upload(A.token, EICAR, 'szamla.txt').expect(400);
    expect(r.body.code).toBe('FILE_INFECTED');
    const f = (await pg.query(`SELECT id, scan_status, scan_signature, storage_key FROM files WHERE original_name='szamla.txt'`)).rows[0];
    expect(f.scan_status).toBe('INFECTED'); expect(f.scan_signature).toMatch(/Eicar/i);
    const fs = require('fs'); const path = require('path'); const dir = process.env.UPLOAD_DIR!;
    expect(fs.existsSync(path.join(dir, 'quarantine', f.storage_key))).toBe(false);
    expect(fs.existsSync(path.join(dir, f.storage_key.slice(0, 2), f.storage_key))).toBe(false);
    await http.get(`/api/connect/files/${f.id}`).set(auth(A.token)).expect(409);
    await http.get(`/api/connect/files/${f.id}`).set(auth(B.token)).expect(404);
    expect((await pg.query(`SELECT count(*)::int n FROM moderation_log WHERE action='FILE_INFECTED' AND target_id=$1`, [f.id])).rows[0].n).toBe(1);
  });

  it('elérhetetlen víruskereső: a fájl karanténban marad – nem tölthető le, nem csatolható, nem lesz nyilvános', async () => {
    const files = app.get(require('../src/connect/files.service').FilesService);
    const port0 = files.av.port; (files.av as any).port = 1; // zárt port
    try {
      const r = await upload(A.token, PNG, 'varakozo.png').expect(200);
      expect(r.body.scanStatus).toBe('PENDING');
      await http.get(`/api/connect/files/${r.body.id}`).set(auth(A.token)).expect(409);
      await http.get(`/api/connect/files/${r.body.id}`).set(auth(B.token)).expect(404);
      const s = await http.post('/api/connect/channels/CH-000002/messages').set(auth(A.token)).send({ clientMsgId: `c-${Date.now()}`, content: 'x', attachments: [r.body.id] }).expect(409);
      expect(s.body.code).toBe('FILE_NOT_SCANNED');
      await http.patch('/api/connect/me').set(auth(A.token)).send({ avatarFileId: r.body.id }).expect(400);
      expect((await http.get(`/api/connect/files/${r.body.id}/status`).set(auth(A.token)).expect(200)).body).toMatchObject({ scanStatus: 'PENDING', available: false });
      (global as any).__pendingId = r.body.id;
      // a megengedett próbálkozások után FAILED – és továbbra sem nyilvános
      await files.retryPending();
      await files.scanOne(r.body.id); await files.scanOne(r.body.id);
      expect((await pg.query('SELECT scan_status FROM files WHERE id=$1', [r.body.id])).rows[0].scan_status).toBe('FAILED');
      await http.get(`/api/connect/files/${r.body.id}`).set(auth(A.token)).expect(409);
    } finally { (files.av as any).port = port0; }
  });

  itClam('a víruskereső visszatérése után a háttérfeladat ellenőriz és csak tiszta fájlt enged ki', async () => {
    const files = app.get(require('../src/connect/files.service').FilesService);
    const port0 = files.av.port; (files.av as any).port = 1;
    const r = await upload(A.token, PNG, 'kesobb.png').expect(200);
    (files.av as any).port = port0;
    expect(r.body.scanStatus).toBe('PENDING');
    const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.del('av:retry:lock');
    expect(await files.retryPending()).toBeGreaterThanOrEqual(1);
    expect((await pg.query('SELECT scan_status FROM files WHERE id=$1', [r.body.id])).rows[0].scan_status).toBe('CLEAN');
    await http.get(`/api/connect/files/${r.body.id}`).set(auth(A.token)).expect(200);
  });

  it('élesben az AV_MODE=clamav kötelező (a szerver nem indul nélküle)', () => {
    const r = spawnSync(process.execPath, ['-e', `process.env.NODE_ENV='production';process.env.DATABASE_URL='postgresql://u:p@h/d';process.env.REDIS_URL='redis://h';process.env.JWT_SECRET='x';process.env.AV_MODE='off';
      const c=require('./dist/config/config.js');try{c.assertProductionConfig()}catch(e){console.log(e.message)}`], { cwd: require('path').join(__dirname, '..'), encoding: 'utf8' });
    expect(r.stdout).toMatch(/AV_MODE: éles környezetben kötelező/);
  });
});

describe('Web push (VAPID, RFC 8291) hozzájárulással', () => {
  let srv: Server; let got: { headers: any; body: Buffer; path: string }[] = []; let pushPort = 0; let replyGone = false;
  const ecdh = createECDH('prime256v1'); ecdh.generateKeys(); const authSecret = randomBytes(16);
  const sub = () => ({ endpoint: `https://127.0.0.1:${pushPort}/push/${A.id}`, keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: authSecret.toString('base64url') } });
  beforeAll(async () => {
    srv = createServer({ key: require('fs').readFileSync(`${TLS_DIR}/k.pem`), cert: require('fs').readFileSync(`${TLS_DIR}/c.pem`) }, (req, res) => { const ch: Buffer[] = []; req.on('data', (d) => ch.push(d)); req.on('end', () => { got.push({ headers: req.headers, body: Buffer.concat(ch), path: req.url! }); res.writeHead(replyGone ? 410 : 201); res.end(); }); });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r())); pushPort = (srv.address() as any).port;
  });
  afterAll(() => new Promise<void>((r) => srv.close(() => r())));

  it('hozzájárulás nélkül nem lehet feliratkozni; ismeretlen / nem biztonságos végpont (SSRF) tiltott', async () => {
    const info = await http.get('/api/connect/push/info').set(auth(A.token)).expect(200);
    expect(info.body.available).toBe(true); expect(info.body.publicKey).toBe(vk.publicKey); expect(JSON.stringify(info.body)).not.toContain(vk.privateKey);
    let r = await http.post('/api/connect/push/subscribe').set(auth(A.token)).send({ subscription: sub(), consent: false, consentText: info.body.consentText }).expect(400);
    expect(r.body.code).toBe('CONSENT_REQUIRED');
    r = await http.post('/api/connect/push/subscribe').set(auth(A.token)).send({ subscription: sub(), consent: true, consentText: 'más szöveg' }).expect(400);
    expect(r.body.code).toBe('CONSENT_REQUIRED');
    for (const endpoint of ['http://169.254.169.254/latest/meta-data', `http://127.0.0.1:${pushPort}/x`, 'https://evil.example.com/x', 'https://fcm.googleapis.com.evil.com/x', 'https://user:pw@fcm.googleapis.com/x', 'https://fcm.googleapis.com:8443/x', 'file:///etc/passwd']) {
      r = await http.post('/api/connect/push/subscribe').set(auth(A.token)).send({ subscription: { ...sub(), endpoint }, consent: true, consentText: info.body.consentText }).expect(400);
      expect(r.body.code).toBe('PUSH_ENDPOINT');
    }
  });

  it('értesítés → titkosított push (aes128gcm) VAPID-aláírással; a tartalom a feliratkozó kulcsával visszafejthető; privát üzenet tartalma nem kerül bele', async () => {
    const info = await http.get('/api/connect/push/info').set(auth(A.token)).expect(200);
    await http.post('/api/connect/push/subscribe').set(auth(A.token)).send({ subscription: sub(), consent: true, consentText: info.body.consentText, userAgent: 'Jest' }).expect(200);
    expect((await pg.query(`SELECT consent_text FROM push_subscriptions WHERE user_id=$1`, [A.id])).rows[0].consent_text).toBe(info.body.consentText);
    got = [];
    await http.post('/api/connect/friends').set(auth(B.token)).send({ target: A.name }).expect(200);
    const dm = await http.post('/api/connect/dm').set(auth(B.token)).send({ scope: 'OOC', userIds: [A.id] }).expect(200);
    await http.post(`/api/connect/channels/${dm.body.id}/messages`).set(auth(B.token)).send({ clientMsgId: `c-${Date.now()}`, content: 'TITKOS-TARTALOM-123' }).expect(200);
    for (let i = 0; i < 40 && got.length < 2; i++) await new Promise((r) => setTimeout(r, 100));
    expect(got.length).toBeGreaterThanOrEqual(2);
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const ece = require('http_ece');
    const bodies = got.map((g) => {
      expect(g.headers['content-encoding']).toBe('aes128gcm');
      expect(String(g.headers.authorization)).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
      expect(Number(g.headers.ttl)).toBeGreaterThan(0);
      return JSON.parse(ece.decrypt(g.body, { version: 'aes128gcm', privateKey: ecdh, authSecret }).toString('utf8'));
    });
    expect(bodies.map((b: any) => b.tag)).toEqual(expect.arrayContaining(['FRIEND_REQUEST', 'DM']));
    expect(JSON.stringify(bodies)).not.toContain('TITKOS-TARTALOM-123');
    expect((await pg.query(`SELECT count(*)::int n FROM push_deliveries WHERE status='SENT'`)).rows[0].n).toBeGreaterThanOrEqual(2);
  });

  it('a felhasználó kikapcsolhatja; a szolgáltató 410-es válaszára a feliratkozás megszűnik; visszavonás auditált', async () => {
    await http.patch('/api/connect/me').set(auth(A.token)).send({ notify: { push: false } }).expect(200);
    got = [];
    await http.post('/api/connect/friends/remove').set(auth(B.token)).send({ target: A.id }).catch(() => null);
    await http.post('/api/connect/push/test').set(auth(A.token)).expect(200); // a teszt kifejezett kérés – a kapcsolótól függetlenül megy
    expect(got.length).toBe(1);
    await http.patch('/api/connect/me').set(auth(A.token)).send({ notify: { push: true } }).expect(200);
    replyGone = true; got = [];
    await http.post('/api/connect/push/test').set(auth(A.token)).expect(200);
    expect((await pg.query(`SELECT revoked_at FROM push_subscriptions WHERE user_id=$1`, [A.id])).rows[0].revoked_at).not.toBeNull();
    replyGone = false;
    await http.post('/api/connect/push/unsubscribe').set(auth(A.token)).send({}).expect(200);
    expect((await pg.query(`SELECT count(*)::int n FROM moderation_log WHERE action IN ('PUSH_CONSENT_GIVEN','PUSH_CONSENT_REVOKED') AND target_id=$1`, [A.id])).rows[0].n).toBeGreaterThanOrEqual(2);
  });
});

describe('Okmány-aláírókulcsok kezelőfelülete és lejárt bírságok – API', () => {
  it('a kulcsállapot és az önellenőrzés soha nem ad vissza titkot; az önellenőrzés auditált', async () => {
    process.env.DOCUMENT_SIGNING_KEYS = 'k51a=ez-egy-nagyon-titkos-kulcs-0123456789-abcdef';
    process.env.DOCUMENT_SIGNING_ACTIVE_KID = 'k51a';
    const r = await http.get('/api/owner/state/signing-keys').set(auth(owner)).expect(200);
    const raw = JSON.stringify(r.body);
    expect(raw).not.toContain('ez-egy-nagyon-titkos-kulcs'); expect(raw).not.toContain(process.env.JWT_SECRET!);
    expect(r.body.items.map((i: any) => i.kid)).toEqual(expect.arrayContaining(['legacy-v1', 'k51a']));
    expect(r.body.items.find((i: any) => i.kid === 'k51a')).toMatchObject({ active: true, version: 2 });
    await http.post('/api/owner/state/signing-keys/self-check').set(auth(owner)).send({}).expect(400);
    const c = await http.post('/api/owner/state/signing-keys/self-check').set(auth(owner)).send({ reason: 'Havi kulcsellenőrzés' }).expect(200);
    expect(Array.isArray(c.body.items)).toBe(true);
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='state.signing.selfcheck'`)).rows[0].n).toBe(1);
    expect(JSON.stringify((await pg.query(`SELECT data FROM audit_log WHERE action='state.signing.selfcheck'`)).rows)).not.toContain('ez-egy-nagyon-titkos-kulcs');
    await http.get('/api/owner/state/signing-keys').set(auth(A.token)).expect(403);
    delete process.env.DOCUMENT_SIGNING_KEYS; delete process.env.DOCUMENT_SIGNING_ACTIVE_KID;
  });
  it('lejárt bírságok előnézete és naplója elérhető a tulajdonosnak, játékosnak nem', async () => {
    await http.get('/api/owner/state/fines/overdue/preview').set(auth(owner)).expect(200);
    await http.get('/api/owner/state/fines/overdue/runs').set(auth(owner)).expect(200);
    await http.get('/api/owner/state/fines/overdue/preview').set(auth(A.token)).expect(403);
  });
});

describe('WebSocket-szerepkörök (erőforrás-elkülönítés)', () => {
  it('NEMESIS_ROLE=api folyamat nem fogad WebSocketet; az alap (all) igen', async () => {
    const ok = await new Promise<boolean>((res) => { const ws = new WebSocket(`ws://127.0.0.1:${port}/api/ws`); ws.on('open', () => { ws.close(); res(true); }); ws.on('error', () => res(false)); });
    expect(ok).toBe(true);
    process.env.NEMESIS_ROLE = 'api';
    const app2 = await createApp(); await app2.init(); await app2.listen(0, '127.0.0.1'); const p2 = app2.getHttpServer().address().port;
    try {
      const ok2 = await new Promise<boolean>((res) => { const ws = new WebSocket(`ws://127.0.0.1:${p2}/api/ws`); ws.on('open', () => { ws.close(); res(true); }); ws.on('error', () => res(false)); setTimeout(() => res(false), 3000); });
      expect(ok2).toBe(false);
      await request(app2.getHttpServer()).get('/api/health').expect(200);
    } finally { delete process.env.NEMESIS_ROLE; await app2.close(); }
  });
});
