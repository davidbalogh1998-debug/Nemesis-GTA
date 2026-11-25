/**
 * Terheléses teszt: N egyidejű virtuális játékos (alapértelmezés: 300).
 * Minden játékos saját fiókkal és karakterrel, valódi HTTP kérésekkel dolgozik:
 *   55% egyenleg-lekérdezés, 25% tranzakciótörténet, 20% átutalás egy véletlen másik játékosnak.
 * Két fázis: "valós" (játékosonként ~1 kérés/mp) és "stressz" (gondolkodási idő nélkül).
 * A végén teljes főkönyv-ellenőrzés (egyenlegek, nullösszeg, hash-lánc).
 *
 * Használat: API_URL=http://localhost:3000 DATABASE_URL=... node dist/loadtest/run.js [játékosok] [mp/fázis]
 * FIGYELEM: csak fejlesztői/teszt adatbázison futtasd – teszt-fiókokat hoz létre.
 */
import { Pool } from 'pg';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';

const API = (process.env.API_URL || 'http://localhost:3000') + '/api';
const N = +(process.argv[2] || 300), SEC = +(process.argv[3] || 30);
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : 0; };

async function j(method: string, path: string, token?: string, body?: unknown) {
  const t0 = performance.now();
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-nemesis-client': 'native' }, body: body ? JSON.stringify(body) : undefined });
  const data: any = await r.json().catch(() => ({}));
  return { status: r.status, data, ms: performance.now() - t0 };
}

async function setup() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const hash = await argon2.hash('LoadTest12345', { type: argon2.argon2id });
  const run = Date.now().toString(36);
  const names = Array.from({ length: N }, (_, i) => `lt${run}${i}`);
  await pool.query(`INSERT INTO users(email, username, password_hash, role, email_verified_at, birth_year)
    SELECT n || '@load.test', n, $1, 'PLAYER', now(), 1995 FROM unnest($2::text[]) n`, [hash, names]);
  await pool.end();
  const players: { token: string; cid: string }[] = [];
  for (let i = 0; i < N; i += 25) {
    const batch = await Promise.all(names.slice(i, i + 25).map(async (n, k) => {
      const l = await j('POST', '/auth/login', undefined, { login: n, password: 'LoadTest12345' });
      if (l.status !== 200) throw new Error(`login ${l.status} ${JSON.stringify(l.data)}`);
      const c = await j('POST', '/characters', l.data.accessToken, { lastName: 'Teszt', firstName: 'Játékos', birthDate: '1995-01-01', gender: 'FERFI', address: `XIII. kerület, Teszt utca ${i + k + 1}.` });
      if (c.status !== 201) throw new Error(`char ${c.status} ${JSON.stringify(c.data)}`);
      return { token: l.data.accessToken, cid: c.data.id };
    }));
    players.push(...batch);
  }
  return players;
}

async function phase(name: string, players: { token: string; cid: string }[], thinkMs: number) {
  const lat: Record<string, number[]> = { summary: [], history: [], transfer: [] };
  let ok = 0, err = 0, insufficient = 0; const errs: Record<string, number> = {};
  const end = Date.now() + SEC * 1000;
  await Promise.all(players.map(async (p, idx) => {
    await new Promise((r) => setTimeout(r, Math.random() * Math.max(thinkMs, 50)));
    while (Date.now() < end) {
      const x = Math.random();
      let r;
      if (x < 0.55) { r = await j('GET', `/economy/${p.cid}/summary`, p.token); lat.summary.push(r.ms); }
      else if (x < 0.8) { r = await j('GET', `/economy/${p.cid}/transactions?limit=20`, p.token); lat.history.push(r.ms); }
      else {
        const to = players[(idx + 1 + Math.floor(Math.random() * (players.length - 1))) % players.length].cid;
        r = await j('POST', `/economy/${p.cid}/transfer`, p.token, { to, amount: String(1 + Math.floor(Math.random() * 500)), reference: 'terheléses teszt', idempotencyKey: randomUUID() });
        lat.transfer.push(r.ms);
      }
      if (r.status < 300) ok++; else if (r.data?.code === 'INSUFFICIENT_FUNDS') insufficient++; else { err++; errs[`${r.status}:${r.data?.code}`] = (errs[`${r.status}:${r.data?.code}`] || 0) + 1; }
      if (thinkMs) await new Promise((r2) => setTimeout(r2, thinkMs * (0.5 + Math.random())));
    }
  }));
  const all = [...lat.summary, ...lat.history, ...lat.transfer];
  const row = (k: string, a: number[]) => `${k.padEnd(10)} n=${String(a.length).padStart(6)}  p50=${pct(a, 50).toFixed(1)}ms  p95=${pct(a, 95).toFixed(1)}ms  p99=${pct(a, 99).toFixed(1)}ms`;
  console.log(`\n=== ${name}: ${players.length} egyidejű játékos, ${SEC} mp ===`);
  console.log(`kérések: ${all.length}  (${(all.length / SEC).toFixed(0)} kérés/mp)  sikeres: ${ok}  fedezethiány: ${insufficient}  hiba: ${err} ${JSON.stringify(errs)}`);
  console.log(row('egyenleg', lat.summary)); console.log(row('történet', lat.history)); console.log(row('utalás', lat.transfer)); console.log(row('összes', all));
  return { requests: all.length, rps: all.length / SEC, errors: err, p95: pct(all, 95), p99: pct(all, 99) };
}

(async () => {
  console.log(`Előkészítés: ${N} játékos fiók + karakter…`);
  const t0 = Date.now(); const players = await setup(); console.log(`kész (${((Date.now() - t0) / 1000).toFixed(1)} mp)`);
  const real = await phase('VALÓS TERHELÉS (~1 kérés/mp/játékos)', players, 1000);
  const stress = await phase('STRESSZ (gondolkodási idő nélkül)', players, 0);
  // főkönyv-ellenőrzés a tulajdonosi tokennel, ha meg van adva
  if (process.env.OWNER_LOGIN && process.env.OWNER_PASSWORD) {
    const l = await j('POST', '/auth/login', undefined, { login: process.env.OWNER_LOGIN, password: process.env.OWNER_PASSWORD });
    const v = await j('GET', '/admin/economy/verify', l.data.accessToken);
    console.log(`\nFőkönyv-ellenőrzés: ${v.data.ok ? 'HIBÁTLAN' : 'HIBA'} – ${v.data.entriesChecked} tétel, összegzett egyenleg: ${v.data.totalBalance}`);
  }
  console.log(JSON.stringify({ real, stress }));
  process.exit(real.errors + stress.errors ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
