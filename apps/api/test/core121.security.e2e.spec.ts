/**
 * CORE 12.1 – biztonsági javítások tesztjei (valódi PostgreSQL + Redis + HTTP). Saját ellenőrzés, NEM független audit.
 *  - kliens-IP: a hamisított X-Forwarded-For nem kerüli meg az IP-alapú korlátot (TRUST_PROXY)
 *  - TOTP-kód visszajátszása tiltott; fiókonkénti MFA-próbálkozási korlát
 *  - idegen munkamenet-azonosítóval nem bontható más kapcsolata / munkamenete
 *  - FiveM-adapter: az aláírt kérés _nonce-a egyszer használatos; BRIDGE_REQUIRE_NONCE mellett kötelező
 *  - Kysely 0.28: a szándékosan elkapott DB-hiba utáni tranzakció a korábbi viselkedés szerint semmit sem ír, és nem dob kivételt
 *  - jelszócsere-próbálkozási korlát
 */
import request from 'supertest';
import { Client } from 'pg';
import { randomUUID, createHash, createHmac } from 'crypto';
import { freshDb, env, newUser, totp, TEST_DB } from './helpers';

env(); process.env.FIVEM_PREVIEW = 'on'; process.env.RATE_LIMIT = 'on';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp, trustProxySetting } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { config } = require('../src/config/config');

let app: any; let http: any; let pg: Client; let redis: any;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const code = (r: any) => r.body?.code || r.body?.error?.code;

beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); http = request(app.getHttpServer());
  const { RedisService } = require('../src/db/redis.service'); redis = app.get(RedisService).client; await redis.flushdb();
});
afterAll(async () => { await pg.end(); await app.close(); process.env.RATE_LIMIT = 'off'; });
beforeEach(async () => { await redis.flushdb(); });

describe('CORE 12.1 – hitelesítés és kliens-IP', () => {
  it('TRUST_PROXY értelmezése: "false" → nem bízunk; szám → ugrások; lista változatlan', () => {
    expect(trustProxySetting('false')).toBe(false);
    expect(trustProxySetting('1')).toBe(1);
    expect(trustProxySetting('loopback, uniquelocal')).toBe('loopback, uniquelocal');
  });

  it('hamisított X-Forwarded-For: közvetlen (nem megbízható proxy mögötti) kapcsolatnál a fejléc nem kerüli meg az IP-alapú bejelentkezési korlátot', async () => {
    // a teszt a 127.0.0.1-ről jön – a helyi címet NEM tekintjük proxynak, mintha közvetlen kitett API lenne
    const prev = app.getHttpAdapter().getInstance().get('trust proxy');
    app.getHttpAdapter().getInstance().set('trust proxy', false);
    try {
      let last: any;
      for (let i = 0; i < 21; i++) last = await http.post('/api/auth/login').set('X-Forwarded-For', `203.0.113.${i}`).send({ login: `nincs${i}@pelda.hu`, password: 'rossz-jelszo-1' });
      expect(last.status).toBe(429); // a 21. kérés – a hamis címek ellenére ugyanaz a kliens
    } finally { app.getHttpAdapter().getInstance().set('trust proxy', prev); }
  });

  it('TOTP: ugyanaz a (még érvényes) kód másodszor nem fogadható el; fiókonkénti MFA-korlát', async () => {
    const u = await newUser(app, { name: 'mfa121' });
    const s = await http.post('/api/auth/2fa/setup').set(auth(u.token)).expect(200);
    const c0 = totp(s.body.secret);
    await http.post('/api/auth/2fa/enable').set(auth(u.token)).send({ code: c0 }).expect(200);
    // bejelentkezés: a bekapcsoláskor már felhasznált kód nem használható újra
    const l1 = await http.post('/api/auth/login').send({ login: 'mfa121', password: u.password }).expect(200);
    expect(l1.body.mfaRequired).toBe(true);
    const again = await http.post('/api/auth/login/mfa').send({ mfaToken: l1.body.mfaToken, code: c0 });
    expect(again.status).toBe(401); expect(code(again)).toBe('MFA_INVALID');
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='auth.totp_replay_blocked'`)).rows[0].n).toBeGreaterThanOrEqual(1);
    // fiókonkénti korlát: 10 hibás próbálkozás után a fiók MFA-ja zárolt (más IP-ről is)
    for (let i = 0; i < 9; i++) await http.post('/api/auth/login/mfa').send({ mfaToken: l1.body.mfaToken, code: '000000' });
    const blocked = await http.post('/api/auth/login/mfa').send({ mfaToken: l1.body.mfaToken, code: '111111' });
    expect(blocked.status).toBe(429);
  });

  it('idegen munkamenet-azonosítóval nem bontható más munkamenete; a saját bontása működik', async () => {
    const a = await newUser(app, { name: 'sessa' }); const b = await newUser(app, { name: 'sessb' });
    const bSid = (await http.get('/api/auth/sessions').set(auth(b.token)).expect(200)).body[0].id;
    const msgs: string[] = []; const sub = redis.duplicate(); await sub.subscribe('cx:sess'); sub.on('message', (_c: string, m: string) => msgs.push(m));
    await http.delete(`/api/auth/sessions/${bSid}`).set(auth(a.token)).expect(200);
    await new Promise((r) => setTimeout(r, 150));
    expect(msgs.filter((m) => m.includes(bSid))).toHaveLength(0);           // nincs kapcsolatbontás-jelzés
    await http.get('/api/auth/me').set(auth(b.token)).expect(200);         // B munkamenete él
    await http.delete(`/api/auth/sessions/${bSid}`).set(auth(b.token)).expect(200);
    await new Promise((r) => setTimeout(r, 150));
    expect(msgs.filter((m) => m.includes(bSid))).toHaveLength(1);
    await http.get('/api/auth/me').set(auth(b.token)).expect(401);
    sub.disconnect();
  });

  it('jelszócsere: ellopott munkamenettel sem találgatható korlátlanul a jelenlegi jelszó', async () => {
    const u = await newUser(app, { name: 'pwc121' });
    let last: any;
    for (let i = 0; i < 11; i++) last = await http.post('/api/auth/password').set(auth(u.token)).send({ current: `Rossz${i}jelszo99`, password: 'UjJelszo12345' });
    expect(last.status).toBe(429);
  });
});

describe('CORE 12.1 – FiveM-adapter: visszajátszás elleni nonce', () => {
  let key = '', secret = '';
  const fx = (path: string, body: any) => {
    const raw = JSON.stringify(body), ts = String(Math.floor(Date.now() / 1000));
    const sig = createHmac('sha256', createHash('sha256').update(secret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
    return http.post(`/api/fivem/v1/${path}`).set('Content-Type', 'application/json').set('X-Bridge-Key', key).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw);
  };
  beforeAll(async () => {
    const o = await newUser(app, { name: 'owner121' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner121'`);
    const t = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner121', password: o.password }).expect(200)).body.accessToken;
    await pg.query(`INSERT INTO fivem_dev_db(id, marker, note) VALUES (1, 'NEMESIS-FIVEM-DEV', 'core121 e2e') ON CONFLICT DO NOTHING`);
    const c = (await http.post('/api/owner/economy/bridge/clients').set(auth(t)).send({ name: 'FiveM 12.1', mode: 'FIVEM_DEV', reason: 'CORE 12.1 teszt' }).expect(200)).body;
    key = c.keyId; secret = c.secret;
  });

  it('ugyanaz az aláírt kérés (azonos _nonce) másodszor elutasítva; új nonce-szal elfogadva', async () => {
    const body = { _nonce: `n-${randomUUID()}` };
    expect((await fx('info', body)).status).toBe(200);
    const re = await fx('info', body); expect(re.status).toBe(401); expect(code(re)).toBe('BRIDGE_REPLAY');
    expect((await fx('info', { _nonce: `n-${randomUUID()}` })).status).toBe(200);
    expect(code(await fx('info', { _nonce: 'rossz nonce!' }))).toBe('BRIDGE_NONCE');
  });
  it('nonce nélkül: alapból elfogadva (régi kliens), BRIDGE_REQUIRE_NONCE=true esetén elutasítva', async () => {
    expect((await fx('info', {})).status).toBe(200);
    config.bridgeRequireNonce = true;
    try { expect(code(await fx('info', {}))).toBe('BRIDGE_NONCE_REQUIRED'); } finally { config.bridgeRequireNonce = false; }
  });
});

describe('CORE 12.1 – erőforrás-kimerítés: párhuzamos kérések ugyanarra a karakterre', () => {
  it('48 párhuzamos életállapot-/telefonlekérdezés nem meríti ki a DB-kapcsolatkészletet (tranzakción belüli, tranzakción kívüli kapcsolat javítva)', async () => {
    const u = await newUser(app, { name: 'pool121' });
    await pg.query(`UPDATE users SET role='PLAYER' WHERE username='pool121'`);
    const t = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'pool121', password: u.password }).expect(200)).body.accessToken;
    const c = (await http.post('/api/characters').set(auth(t)).send({ lastName: 'Készlet', firstName: 'Kata', birthDate: '1992-02-02', gender: 'NO', address: 'XI. kerület, Próba utca 1.' }).expect(201)).body.id;
    const prev = config.rateLimit; config.rateLimit = false;
    try {
      const t0 = Date.now();
      const rs = await Promise.all(Array.from({ length: 48 }, (_, i) => http.get(i % 2 ? `/api/life/vitals?characterId=${c}` : `/api/life/phone?characterId=${c}`).set(auth(t))));
      expect(Date.now() - t0).toBeLessThan(8000);
      expect(rs.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(24);   // a telefon nélküli karakter telefonlekérdezése üzleti hibát adhat – de nem akadhat el
      expect(rs.every((r) => r.status < 500)).toBe(true);
    } finally { config.rateLimit = prev; }
  }, 30_000);
});

describe('CORE 12.1 – Kysely 0.28 tranzakció-viselkedés', () => {
  it('szándékosan elkapott egyedi-kulcs hiba után a tranzakció semmit nem ír, a visszahívás eredménye visszatér; dobott hiba továbbmegy', async () => {
    const { DbService } = require('../src/db/db.service'); const dbs = app.get(DbService);
    await pg.query(`CREATE TABLE IF NOT EXISTS t121 (k text PRIMARY KEY, v int)`); await pg.query(`INSERT INTO t121 VALUES ('a', 1) ON CONFLICT DO NOTHING`);
    const r = await dbs.tx(async (t: any) => {
      await t.insertInto('t121' as any).values({ k: 'b', v: 2 } as any).execute();
      try { await t.insertInto('t121' as any).values({ k: 'a', v: 9 } as any).execute(); } catch (e: any) { if (e?.code === '23505') return 'MAR_FELDOLGOZVA'; throw e; }
      return 'OK';
    });
    expect(r).toBe('MAR_FELDOLGOZVA');
    expect((await pg.query(`SELECT k FROM t121 ORDER BY k`)).rows.map((x) => x.k)).toEqual(['a']); // a 'b' sem maradt meg
    await expect(dbs.tx(async () => { throw new Error('szándékos'); })).rejects.toThrow('szándékos');
  });
});
