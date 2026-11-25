/**
 * Biztonsági beállítások élesszerű módban: kötelező adminisztrátori 2FA, a fejlesztői alapjelszó tiltása.
 */
import request from 'supertest';
import { Client } from 'pg';
import { freshDb, env, newUser, totp, TEST_DB } from './helpers';

env();
process.env.ADMIN_REQUIRE_2FA = 'true';
process.env.BLOCK_DEV_PASSWORD = 'true';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');
let app: any; let http: any; let pg: Client;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); http = request(app.getHttpServer());
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
});
afterAll(async () => { await pg.end(); await app.close(); delete process.env.ADMIN_REQUIRE_2FA; delete process.env.BLOCK_DEV_PASSWORD; });

describe('Adminisztrátori 2FA és alapjelszó', () => {
  it('2FA nélkül az adminisztrátori végpontok tiltottak, bekapcsolás után elérhetők; játékos végpontot nem érint', async () => {
    const o = await newUser(app, { name: 'tulaj' });
    await pg.query(`UPDATE users SET role='OWNER' WHERE username='tulaj'`);
    const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
    const r = await http.get('/api/admin/owner/dashboard').set(auth(o.token)).expect(403);
    expect(r.body.code).toBe('ADMIN_2FA_REQUIRED');
    await http.get('/api/auth/me').set(auth(o.token)).expect(200);
    const s = await http.post('/api/auth/2fa/setup').set(auth(o.token)).expect(200);
    await http.post('/api/auth/2fa/enable').set(auth(o.token)).send({ code: totp(s.body.secret) }).expect(200);
    await http.get('/api/admin/owner/dashboard').set(auth(o.token)).expect(200);
  });
  it('a fejlesztői tulajdonosi alapjelszóval nem lehet belépni', async () => {
    const u = await newUser(app, { name: 'regiowner' });
    await pg.query(`UPDATE users SET password_hash=$1 WHERE username='regiowner'`, [await require('argon2').hash('Tulajdonos2026', { type: 2 })]);
    const r = await http.post('/api/auth/login').send({ login: 'regiowner', password: 'Tulajdonos2026' }).expect(403);
    expect(r.body.code).toBe('DEFAULT_PASSWORD_BLOCKED');
    void u;
  });
});
