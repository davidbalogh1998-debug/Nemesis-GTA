import { Client } from 'pg';
import request from 'supertest';
import { authenticator } from 'otplib';

export const BASE_DB = process.env.TEST_DB_ADMIN || 'postgresql://postgres@localhost:5432/postgres';
export const TEST_DB = process.env.TEST_DB_URL || 'postgresql://postgres@localhost:5432/nemesis_test';

export async function freshDb() {
  const c = new Client({ connectionString: BASE_DB }); await c.connect();
  await c.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='nemesis_test' AND pid<>pg_backend_pid()`);
  await c.query('DROP DATABASE IF EXISTS nemesis_test'); await c.query('CREATE DATABASE nemesis_test'); await c.end();
}
export function env() {
  process.env.NODE_ENV = 'test'; process.env.DATABASE_URL = TEST_DB; process.env.REDIS_URL = 'redis://localhost:6379/5';
  process.env.MAIL_MODE = 'log'; process.env.RATE_LIMIT = 'off'; process.env.STARTING_CASH = '50000'; process.env.STARTING_BANK = '250000'; process.env.MAX_CHARACTERS = '2';
  process.env.TRANSFER_TAX_BPS = '100'; process.env.DB_POOL_MAX = '10'; process.env.JWT_SECRET = 'test-secret-0123456789-abcdefghij';
}
export async function lastMailToken(app: any, email: string, kind: 'verify' | 'reset') {
  const r = await request(app.getHttpServer()).get(`/api/dev/mail?to=${encodeURIComponent(email)}`);
  const m = r.body.map((x: any) => x.body_text.match(new RegExp(`${kind}=([\\w-]+)`))).find(Boolean);
  return m[1];
}
let n = 0;
export async function newUser(app: any, opts: { name?: string } = {}) {
  const name = opts.name || `user${Date.now() % 100000}${n++}`;
  const email = `${name}@test.hu`, password = 'Jelszo12345';
  const http = request(app.getHttpServer());
  const reg = await http.post('/api/auth/register').send({ email, username: name, password, birthYear: 1995, acceptRules: true });
  if (reg.status !== 201) throw new Error(JSON.stringify(reg.body));
  const t = await lastMailToken(app, email, 'verify');
  await http.post('/api/auth/verify-email').send({ token: t }).expect(200);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: name, password }).expect(200);
  return { name, email, password, token: l.body.accessToken as string, refresh: l.body.refreshToken as string };
}
export const totp = (secret: string) => authenticator.generate(secret);
/** CORE 12.1: a következő 30 mp-es időlépés kódja (az ablakon belül érvényes) – mert egy már felhasznált kód nem fogadható el újra */
export const totpNext = (secret: string) => authenticator.clone({ epoch: Date.now() + 30_000 }).generate(secret);
