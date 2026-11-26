/**
 * CORE 4.1 – az állami (4.0) modulok terheléses tesztje valódi HTTP-kérésekkel a webes API-n.
 * Szereplők: N állampolgár, N/20 rendőr (szolgálatban), N/40 kormányablak-ügyintéző, N/40 mentős (szolgálatban).
 * Állampolgár: Ügyfélkapu okmánylista, bírságlista, okmányigénylés, bírságbefizetés, intézménylista, törvénykönyv, 112, egészségügyi adatok.
 * Rendőr: MDT személykeresés, rendszám-lekérdezés, helyszíni bírság, körözési lista. Ügyintéző: elbírálandó kérelmek + jóváhagyás.
 * Két fázis: „valós” (0,5–1,5 s gondolkodási idő) és „csúcs” (0,1–0,3 s).
 * Végén: főkönyv-ellenőrzés, bírság-konzisztencia (minden PAID bírsághoz pontosan egy FINE tétel), dupla terhelés-ellenőrzés.
 * Használat: API_URL=http://localhost:3000 DATABASE_URL=... OWNER_LOGIN=... OWNER_PASSWORD=... node dist/loadtest/gov.js [állampolgárok] [mp/fázis]
 * FIGYELEM: csak fejlesztői / teszt adatbázison – teszt-fiókokat hoz létre és kinevezéseket végez.
 */
import { Pool } from 'pg';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';

const API = (process.env.API_URL || 'http://localhost:3000') + '/api';
const N = +(process.argv[2] || 200), SEC = +(process.argv[3] || 30);
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : 0; };
const EXPECTED = new Set(['OPEN_APPLICATION', 'TOO_MANY_CALLS', 'INSUFFICIENT_FUNDS', 'FINE_NOT_FOUND', 'BAD_STATE', 'ALREADY_HAS', 'PREREQUISITE', 'NOT_FOUND', 'DOC_EXISTS', 'TOO_SOON', 'ALREADY_PENDING', 'ALREADY_DECIDED']);

async function j(method: string, path: string, token?: string, body?: unknown) {
  const t0 = performance.now();
  try {
    const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-nemesis-client': 'native' }, body: body ? JSON.stringify(body) : undefined });
    const data: any = await r.json().catch(() => ({}));
    return { status: r.status, data, ms: performance.now() - t0 };
  } catch (e: any) { return { status: 0, data: { code: 'NETWORK', message: e.message }, ms: performance.now() - t0 }; }
}
const must = (r: any, what: string) => { if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
type Pl = { token: string; cid: string; uuid?: string };

async function setup(pool: Pool) {
  const hash = await argon2.hash('LoadTest12345', { type: argon2.argon2id });
  const run = Date.now().toString(36);
  const nCop = Math.max(2, Math.round(N / 20)), nClerk = Math.max(1, Math.round(N / 40)), nEms = Math.max(1, Math.round(N / 40));
  const total = N + nCop + nClerk + nEms;
  const names = Array.from({ length: total }, (_, i) => `lg${run}${i}`);
  await pool.query(`INSERT INTO users(email, username, password_hash, role, email_verified_at, birth_year) SELECT n || '@load.test', n, $1, 'PLAYER', now(), 1995 FROM unnest($2::text[]) n`, [hash, names]);
  const all: Pl[] = [];
  for (let i = 0; i < names.length; i += 25) {
    all.push(...(await Promise.all(names.slice(i, i + 25).map(async (n, k) => {
      const l = must(await j('POST', '/auth/login', undefined, { login: n, password: 'LoadTest12345' }), 'login');
      const c = must(await j('POST', '/characters', l.accessToken, { lastName: 'Terhelés', firstName: 'Polgár', birthDate: '1990-01-01', gender: 'FERFI', address: `IX. kerület, Állam utca ${i + k + 1}.` }), 'karakter');
      return { token: l.accessToken, cid: c.id };
    }))));
  }
  const o = must(await j('POST', '/auth/login', undefined, { login: process.env.OWNER_LOGIN, password: process.env.OWNER_PASSWORD }), 'owner login');
  const rank = async (inst: string, code: string) => String((await pool.query(`SELECT r.id FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code=$1 AND r.code=$2`, [inst, code])).rows[0].id);
  const citizens = all.slice(0, N), cops = all.slice(N, N + nCop), clerks = all.slice(N + nCop, N + nCop + nClerk), ems = all.slice(N + nCop + nClerk);
  const appoint = async (ps: Pl[], inst: string, r: string) => { const rid = await rank(inst, r); for (const p of ps) must(await j('POST', `/owner/state/institutions/${inst}/members`, o.accessToken, { target: p.cid, rankId: rid, reason: 'Terheléses teszt kinevezés' }), 'kinevezés'); };
  await appoint(cops, 'RENDORSEG', 'ORMESTER'); await appoint(clerks, 'KORMANYABLAK', 'UGYINTEZO'); await appoint(ems, 'MENTOK', 'MENTOS');
  for (const p of [...cops, ...ems]) must(await j('POST', '/gov/institutions/duty/start', p.token, { characterId: p.cid }), 'szolgálat');
  for (let i = 0; i < citizens.length; i += 25) await Promise.all(citizens.slice(i, i + 25).map(async (p) => must(await j('POST', '/admin/economy/grant', o.accessToken, { characterId: p.cid, amount: '500000', reason: 'Terheléses teszt', idempotencyKey: randomUUID() }), 'grant')));
  return { citizens, cops, clerks, ems, owner: o.accessToken, run };
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
  console.log(`Előkészítés: ${N} állampolgár + állami szereplők…`);
  const S = await setup(pool);
  const rnd = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  const stats: Record<string, number[]> = {}; const errs: Record<string, number> = {}; let expected = 0, total = 0;
  const rec = (op: string, r: any) => { (stats[op] ||= []).push(r.ms); total++; if (r.status >= 400 || r.status === 0) { if (EXPECTED.has(r.data?.code)) expected++; else errs[`${op}: ${r.status} ${r.data?.code || ''}`] = (errs[`${op}: ${r.status} ${r.data?.code || ''}`] || 0) + 1; } };
  const fineIds: string[] = [];
  const citizenOp = async (p: Pl) => {
    const x = Math.random();
    if (x < 0.25) rec('okmanyaim', await j('GET', `/gov/citizen/documents?characterId=${p.cid}`, p.token));
    else if (x < 0.40) { const r = await j('GET', `/gov/citizen/fines?characterId=${p.cid}`, p.token); rec('birsagaim', r);
      const f = (r.data.items || []).find((y: any) => y.status === 'UNPAID'); if (f && Math.random() < 0.7) rec('birsag_befizetes', await j('POST', `/gov/citizen/fines/${f.public_id}/pay`, p.token, { characterId: p.cid })); }
    else if (x < 0.50) rec('okmanyigenyles', await j('POST', '/gov/citizen/applications', p.token, { characterId: p.cid, typeCode: 'SZEMELYI', idempotencyKey: randomUUID() }));
    else if (x < 0.62) rec('intezmenyek', await j('GET', '/gov/institutions', p.token));
    else if (x < 0.74) rec('torvenykonyv', await j('GET', '/gov/justice/laws', p.token));
    else if (x < 0.80) rec('112', await j('POST', '/gov/dispatch/112', p.token, { characterId: p.cid, service: rnd(['POLICE', 'EMS', 'FIRE']), description: 'Terheléses teszt esemény', x: Math.random() * 800, y: Math.random() * 600 }));
    else if (x < 0.90) rec('egeszsegugy', await j('GET', `/gov/health/mine?characterId=${p.cid}`, p.token));
    else rec('ado', await j('GET', `/gov/citizen/tax?characterId=${p.cid}`, p.token));
  };
  const copOp = async (p: Pl) => {
    const x = Math.random();
    if (x < 0.35) rec('mdt_kereses', await j('GET', `/gov/police/search?characterId=${p.cid}&q=Terhel`, p.token));
    else if (x < 0.55) rec('mdt_szemely', await j('GET', `/gov/police/persons/${rnd(S.citizens).cid}?characterId=${p.cid}`, p.token));
    else if (x < 0.85) { const r = await j('POST', '/gov/police/fines', p.token, { characterId: p.cid, target: rnd(S.citizens).cid, lawCode: 'NKRESZ-4', amount: '10000', reason: 'Terheléses teszt' }); rec('helyszini_birsag', r); if (r.data?.publicId) fineIds.push(r.data.publicId); }
    else rec('korozesek', await j('GET', `/gov/police/bolos?characterId=${p.cid}`, p.token));
  };
  const clerkOp = async (p: Pl) => {
    const r = await j('GET', `/gov/citizen/applications/queue?characterId=${p.cid}`, p.token); rec('kerelem_lista', r);
    const a = (r.data.items || [])[Math.floor(Math.random() * Math.min(5, (r.data.items || []).length))];
    if (a) rec('kerelem_elbiralas', await j('POST', `/gov/citizen/applications/${a.public_id}/decide`, p.token, { characterId: p.cid, approve: true }));
  };
  const emsOp = async (p: Pl) => rec('beteg_adatlap', await j('GET', `/gov/health/patients/${rnd(S.citizens).cid}?characterId=${p.cid}`, p.token));
  for (const [phase, lo, hi] of [['valós', 500, 1500], ['csúcs', 100, 300]] as const) {
    for (const k of Object.keys(stats)) delete stats[k]; for (const k of Object.keys(errs)) delete errs[k]; expected = 0; total = 0;
    const end = Date.now() + SEC * 1000;
    const loop = async (p: Pl, op: (p: Pl) => Promise<any>) => { await new Promise((r) => setTimeout(r, Math.random() * 1000)); while (Date.now() < end) { await op(p); await new Promise((r) => setTimeout(r, lo + Math.random() * (hi - lo))); } };
    const t0 = Date.now();
    await Promise.all([...S.citizens.map((p) => loop(p, citizenOp)), ...S.cops.map((p) => loop(p, copOp)), ...S.clerks.map((p) => loop(p, clerkOp)), ...S.ems.map((p) => loop(p, emsOp))]);
    const dur = (Date.now() - t0) / 1000; const allMs = Object.values(stats).flat();
    console.log(`\n=== Fázis: ${phase} (${N} állampolgár, ${S.cops.length} rendőr, ${S.clerks.length} ügyintéző, ${S.ems.length} mentős, ${SEC} mp) ===`);
    console.log(`kérések: ${total} (${(total / dur).toFixed(1)}/mp) · várt üzleti elutasítás: ${expected} · VÁRATLAN hiba: ${Object.values(errs).reduce((a, b) => a + b, 0)}`);
    console.log(`összesített: p50 ${pct(allMs, 50).toFixed(0)} ms · p95 ${pct(allMs, 95).toFixed(0)} ms · p99 ${pct(allMs, 99).toFixed(0)} ms`);
    for (const [op, a] of Object.entries(stats).sort()) console.log(`  ${op.padEnd(20)} n=${String(a.length).padStart(5)}  p50 ${pct(a, 50).toFixed(0).padStart(5)}  p95 ${pct(a, 95).toFixed(0).padStart(5)}  p99 ${pct(a, 99).toFixed(0).padStart(5)} ms`);
    if (Object.keys(errs).length) console.log('  váratlan hibák:', errs);
  }
  // konzisztencia
  const v = must(await j('GET', '/admin/economy/verify', S.owner), 'verify');
  const fc = (await pool.query(`SELECT count(*)::int n, count(*) FILTER (WHERE status='PAID')::int paid,
      (SELECT count(*)::int FROM journal_entries e WHERE e.type='FINE' AND e.idempotency_key LIKE 'fine-pay:%' AND substring(e.idempotency_key from 10)::uuid IN (SELECT id FROM fines WHERE public_id = ANY($1::text[]))) AS entries
    FROM fines WHERE public_id = ANY($1::text[])`, [fineIds])).rows[0];
  const dup = (await pool.query(`SELECT count(*)::int n FROM (SELECT idempotency_key FROM journal_entries WHERE idempotency_key LIKE 'fine-pay:%' GROUP BY 1 HAVING count(*) > 1) x`)).rows[0].n;
  console.log(`\nFőkönyv-ellenőrzés: ${v.ok ? 'OK' : 'HIBA'} · a teszt bírságai: ${fc.n}, ebből befizetett ${fc.paid}, FINE tétel ${fc.entries} (egyeznie kell) · duplikált bírság-terhelés: ${dup}`);
  await pool.end();
  if (!v.ok || fc.paid !== fc.entries || dup) process.exitCode = 1;
}
main().catch((e) => { console.error(e); process.exit(1); });
