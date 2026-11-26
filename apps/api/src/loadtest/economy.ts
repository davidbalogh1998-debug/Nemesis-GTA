/**
 * CORE 3.0 gazdasági terheléses teszt – N egyidejű virtuális játékos (alap: 300) valódi HTTP-kérésekkel a WEBES API-n.
 * FONTOS: ez a webes / Core Engine API terhelése, NEM GTA VI játékszerver-teszt.
 *
 * Kérésmix játékosonként: 28% egyenleg, 12% tranzakciótörténet, 8% átutalás, 14% üzletlista + kínálat (olvasás),
 * 10% bolti vásárlás (atomi: fizetés + készlet + inventory + nyugta), 8% álláshirdetések, 6% saját cégek, 6% munkahelyem,
 * 4% hiteltermékek + kalkuláció, 4% gazdasági statisztikák (nehéz aggregáló lekérdezés).
 * Mér: hibaarány, késleltetés (p50/p95/p99), az API és a PostgreSQL CPU- és memóriahasználata (ps), DB-kapcsolatok és tranzakciók.
 * A végén: főkönyv-ellenőrzés + készlet-audit (készlet = mozgásnapló összege, sehol sincs negatív készlet).
 *
 * Használat: API_URL=http://localhost:3000 DATABASE_URL=... OWNER_LOGIN=... OWNER_PASSWORD=... node dist/loadtest/economy.js [játékosok] [mp/fázis]
 * FIGYELEM: csak fejlesztői/teszt adatbázison futtasd – teszt-fiókokat és egy teszt-céget hoz létre.
 */
import { Pool } from 'pg';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { execSync } from 'child_process';

const API = (process.env.API_URL || 'http://localhost:3000') + '/api';
const N = +(process.argv[2] || 300), SEC = +(process.argv[3] || 30);
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : 0; };
const EXPECTED = new Set(['INSUFFICIENT_FUNDS', 'INSUFFICIENT_STOCK', 'CAPACITY', 'CARD_LIMIT', 'NO_CARD']);

async function j(method: string, path: string, token?: string, body?: unknown) {
  const t0 = performance.now();
  try {
    const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-nemesis-client': 'native' }, body: body ? JSON.stringify(body) : undefined });
    const data: any = await r.json().catch(() => ({}));
    return { status: r.status, data, ms: performance.now() - t0 };
  } catch (e: any) { return { status: 0, data: { code: 'NETWORK', message: e.message }, ms: performance.now() - t0 }; }
}
const must = (r: any, what: string) => { if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };

type Pl = { token: string; cid: string };
async function setup(pool: Pool) {
  const hash = await argon2.hash('LoadTest12345', { type: argon2.argon2id });
  const run = Date.now().toString(36);
  const names = Array.from({ length: N + 1 }, (_, i) => `le${run}${i}`);
  await pool.query(`INSERT INTO users(email, username, password_hash, role, email_verified_at, birth_year)
    SELECT n || '@load.test', n, $1, 'PLAYER', now(), 1995 FROM unnest($2::text[]) n`, [hash, names]);
  const players: Pl[] = [];
  for (let i = 0; i < names.length; i += 25) {
    players.push(...(await Promise.all(names.slice(i, i + 25).map(async (n, k) => {
      const l = must(await j('POST', '/auth/login', undefined, { login: n, password: 'LoadTest12345' }), 'login');
      const c = must(await j('POST', '/characters', l.accessToken, { lastName: 'Terhelés', firstName: 'Vásárló', birthDate: '1995-01-01', gender: 'FERFI', address: `XI. kerület, Terhelés utca ${i + k + 1}.` }), 'karakter');
      return { token: l.accessToken, cid: c.id };
    }))));
  }
  // tesztkörnyezet: a terhelő vevők hordozókapacitása megemelve, hogy a mérés a teljes vásárlási utat mérje (ne a 30 kg-os korlát olcsó elutasítását)
  await pool.query(`INSERT INTO containers(kind, ref_id, capacity_g) SELECT 'CHARACTER', c.id, 100000000 FROM characters c WHERE c.public_id = ANY($1::text[])
    ON CONFLICT (kind, ref_id) DO UPDATE SET capacity_g = 100000000`, [players.map((p) => p.cid)]);
  // a boltos (utolsó fiók): cég + bolt + nagy készlet (állami importból, valódi főkönyvi tételekkel)
  const shopOwner = players.pop()!;
  const o = must(await j('POST', '/auth/login', undefined, { login: process.env.OWNER_LOGIN, password: process.env.OWNER_PASSWORD }), 'owner login');
  must(await j('POST', '/admin/economy/grant', o.accessToken, { characterId: shopOwner.cid, amount: '20000000', reason: 'Terheléses teszt – bolttőke', idempotencyKey: randomUUID() }), 'grant');
  const free = must(await j('GET', '/businesses/free-locations', shopOwner.token), 'free').items as any[];
  // ha az előző futások elfoglalták a szabad helyszíneket, a tulajdonos új teszt-helyszínt vesz fel (térképszerkesztő API)
  const mkLoc = async (type: string, name: string) => ({ public_id: must(await j('POST', '/admin/map/locations', o.accessToken, { type, name: `${name} ${run}`, address: `XI. kerület, Terhelés utca ${run}`, district: 'XI.', x: 400 + Math.random() * 50, y: 400 + Math.random() * 50, reason: 'terheléses teszt helyszín' }), 'helyszín').publicId, type });
  const hq = free.find((l) => ['WORKPLACE', 'WAREHOUSE', 'FACTORY', 'BANK', 'ADMIN_AREA'].includes(l.type)) || await mkLoc('WORKPLACE', 'Terhelés Iroda');
  const shopLoc = free.find((l) => ['SHOP', 'FUEL', 'DEALERSHIP'].includes(l.type) && l.public_id !== hq.public_id) || await mkLoc('SHOP', 'Terhelés Bolt');
  const biz = must(await j('POST', '/businesses', shopOwner.token, { characterId: shopOwner.cid, name: `Terhelés Bolt ${run}`, legalForm: 'EV', capital: '5000000', hqLocationId: hq.public_id, idempotencyKey: randomUUID() }), 'cég').publicId;
  const site = must(await j('POST', `/businesses/${biz}/sites`, shopOwner.token, { characterId: shopOwner.cid, locationId: shopLoc.public_id, kind: 'SHOP' }), 'telephely').siteId;
  for (const t of ['KERESKEDELMI']) must(await j('POST', `/businesses/${biz}/licenses`, shopOwner.token, { characterId: shopOwner.cid, type: t, idempotencyKey: randomUUID() }), 'engedély');
  const srcs = must(await j('GET', '/production/sources'), 'források').items as any[];
  const items: string[] = [];
  for (const code of ['IMP_BUZA', 'IMP_PAMUT', 'IMP_HOMOK', 'IMP_MESZKO']) {
    const s = srcs.find((x) => x.code === code) || srcs.find((x) => !items.includes(x.item_code));
    if (!s || items.includes(s.item_code)) continue;
    const q = Math.min(4900, Number(s.available));
    if (q < 100) continue;
    const r = await j('POST', `/businesses/${biz}/import`, shopOwner.token, { characterId: shopOwner.cid, sourceCode: s.code, quantity: q, siteId: site, idempotencyKey: randomUUID() });
    if (r.status === 200) items.push(s.item_code);
  }
  const shop = must(await j('POST', `/shops/open/${biz}`, shopOwner.token, { characterId: shopOwner.cid, siteId: site, shopType: 'EPITOANYAG', name: 'Terhelés Nagyker' }), 'bolt').publicId;
  for (const it of items) must(await j('POST', `/shops/${shop}/prices`, shopOwner.token, { characterId: shopOwner.cid, itemCode: it, price: '350' }), 'ár');
  return { players, shop, items, ownerToken: o.accessToken as string };
}

/** API- és PostgreSQL-folyamatok erőforrás-használata (ps), DB-aktivitás (pg_stat). */
function sampleProcs() {
  try {
    const out = execSync('ps -eo pid,pcpu,rss,args --no-headers', { encoding: 'utf8' });
    let apiCpu = 0, apiRss = 0, pgCpu = 0, pgRss = 0;
    for (const l of out.split('\n')) {
      const m = l.trim().match(/^(\d+)\s+([\d.]+)\s+(\d+)\s+(.*)$/); if (!m) continue;
      if (/node .*dist\/main\.js/.test(m[4])) { apiCpu += +m[2]; apiRss += +m[3]; }
      if (/^postgres/.test(m[4]) || /postgres:/.test(m[4])) { pgCpu += +m[2]; pgRss += +m[3]; }
    }
    return { apiCpu, apiRssMb: apiRss / 1024, pgCpu, pgRssMb: pgRss / 1024 };
  } catch { return null; }
}
async function cpuTimes() { const s = require('fs').readFileSync('/proc/stat', 'utf8').split('\n')[0].trim().split(/\s+/).slice(1).map(Number); return { idle: s[3] + s[4], total: s.reduce((a: number, b: number) => a + b, 0) }; }

async function phase(name: string, pool: Pool, ctx: { players: Pl[]; shop: string; items: string[] }, thinkMs: number, buyOnly = false) {
  const lat: Record<string, number[]> = { egyenleg: [], tortenet: [], utalas: [], bolt_olvas: [], bolt_vasarlas: [], allasok: [], cegeim: [], munkahely: [], hitel: [], statisztika: [] };
  let ok = 0, err = 0, expected = 0, bought = 0; const errs: Record<string, number> = {}, rej: Record<string, number> = {};
  const samples: any[] = []; const db0 = (await pool.query(`SELECT xact_commit::bigint c, xact_rollback::bigint r, tup_inserted::bigint i, tup_updated::bigint u FROM pg_stat_database WHERE datname=current_database()`)).rows[0];
  const c0 = await cpuTimes();
  const sampler = setInterval(async () => {
    const p = sampleProcs(); const a = (await pool.query(`SELECT count(*)::int n, count(*) FILTER (WHERE state='active')::int act FROM pg_stat_activity WHERE datname=current_database()`).catch(() => ({ rows: [{}] }))).rows[0];
    if (p) samples.push({ ...p, dbConn: a.n, dbActive: a.act });
  }, 2000);
  const end = Date.now() + SEC * 1000;
  await Promise.all(ctx.players.map(async (p, idx) => {
    await new Promise((r) => setTimeout(r, Math.random() * Math.max(thinkMs, 50)));
    while (Date.now() < end) {
      const x = buyOnly ? 0.65 : Math.random(); let r; let k: string;
      if (x < 0.28) { k = 'egyenleg'; r = await j('GET', `/economy/${p.cid}/summary`, p.token); }
      else if (x < 0.40) { k = 'tortenet'; r = await j('GET', `/economy/${p.cid}/transactions?limit=20`, p.token); }
      else if (x < 0.48) { k = 'utalas'; const to = ctx.players[(idx + 1 + Math.floor(Math.random() * (ctx.players.length - 1))) % ctx.players.length].cid;
        r = await j('POST', `/economy/${p.cid}/transfer`, p.token, { to, amount: String(1 + Math.floor(Math.random() * 300)), reference: 'terheléses teszt', idempotencyKey: randomUUID() }); }
      else if (x < 0.62) { k = 'bolt_olvas'; r = Math.random() < 0.5 ? await j('GET', '/shops', p.token) : await j('GET', `/shops/${ctx.shop}/products`, p.token); }
      else if (x < 0.72) { k = 'bolt_vasarlas'; r = await j('POST', `/shops/${ctx.shop}/buy`, p.token, { characterId: p.cid, itemCode: ctx.items[Math.floor(Math.random() * ctx.items.length)], quantity: 1, payMethod: 'CASH', idempotencyKey: randomUUID() }); if (r.status === 200) bought++; }
      else if (x < 0.80) { k = 'allasok'; r = await j('GET', '/jobs/postings', p.token); }
      else if (x < 0.86) { k = 'cegeim'; r = await j('GET', `/businesses?characterId=${p.cid}`, p.token); }
      else if (x < 0.92) { k = 'munkahely'; r = await j('GET', `/jobs/mine?characterId=${p.cid}`, p.token); }
      else if (x < 0.96) { k = 'hitel'; r = Math.random() < 0.5 ? await j('GET', '/bank/products', p.token) : await j('POST', '/bank/preview', p.token, { productCode: 'SZEMELYI', amount: '500000', termMonths: 12 }); }
      else { k = 'statisztika'; r = await j('GET', '/stats/overview', p.token); }
      lat[k].push(r.ms);
      if (r.status < 300) ok++; else if (EXPECTED.has(r.data?.code)) { expected++; rej[`${k}:${r.data.code}`] = (rej[`${k}:${r.data.code}`] || 0) + 1; } else { err++; const ek = `${k}:${r.status}:${r.data?.code}`; errs[ek] = (errs[ek] || 0) + 1; }
      if (thinkMs) await new Promise((r2) => setTimeout(r2, thinkMs * (0.5 + Math.random())));
    }
  }));
  clearInterval(sampler);
  const c1 = await cpuTimes();
  const db1 = (await pool.query(`SELECT xact_commit::bigint c, xact_rollback::bigint r, tup_inserted::bigint i, tup_updated::bigint u FROM pg_stat_database WHERE datname=current_database()`)).rows[0];
  const all = Object.values(lat).flat();
  const row = (k: string, a: number[]) => `${k.padEnd(14)} n=${String(a.length).padStart(6)}  p50=${pct(a, 50).toFixed(1).padStart(7)}ms  p95=${pct(a, 95).toFixed(1).padStart(7)}ms  p99=${pct(a, 99).toFixed(1).padStart(7)}ms  max=${(a.length ? Math.max(...a) : 0).toFixed(0).padStart(6)}ms`;
  const avg = (f: string) => samples.length ? samples.reduce((s, x) => s + x[f], 0) / samples.length : 0, max = (f: string) => samples.reduce((m, x) => Math.max(m, x[f]), 0);
  const hostCpu = 100 * (1 - (c1.idle - c0.idle) / Math.max(1, c1.total - c0.total));
  console.log(`\n=== ${name}: ${ctx.players.length} egyidejű játékos, ${SEC} mp ===`);
  console.log(`kérések: ${all.length} (${(all.length / SEC).toFixed(0)}/mp)  sikeres: ${ok}  várt üzleti elutasítás: ${expected} ${JSON.stringify(rej)}  HIBA: ${err} (${((err / Math.max(1, all.length)) * 100).toFixed(2)}%) ${JSON.stringify(errs)}`);
  console.log(`bolti vásárlások (sikeres): ${bought}`);
  for (const [k, a] of Object.entries(lat)) if (a.length) console.log(row(k, a));
  console.log(row('ÖSSZES', all));
  console.log(`erőforrás: gép CPU ${hostCpu.toFixed(0)}% (2 mag) · API CPU átl. ${avg('apiCpu').toFixed(0)}% / max ${max('apiCpu').toFixed(0)}% · API RAM max ${max('apiRssMb').toFixed(0)} MB · PostgreSQL CPU átl. ${avg('pgCpu').toFixed(0)}% · PG RAM max ${max('pgRssMb').toFixed(0)} MB`);
  console.log(`adatbázis: kapcsolatok max ${max('dbConn')} (aktív max ${max('dbActive')}) · commit ${db1.c - db0.c} · rollback ${db1.r - db0.r} · beszúrt sor ${db1.i - db0.i} · frissített sor ${db1.u - db0.u}`);
  return { requests: all.length, rps: all.length / SEC, errors: err, errorRate: err / Math.max(1, all.length), expected, bought, p50: pct(all, 50), p95: pct(all, 95), p99: pct(all, 99), max: all.length ? Math.max(...all) : 0,
    buyP50: pct(lat.bolt_vasarlas, 50), buyP95: pct(lat.bolt_vasarlas, 95), buyP99: pct(lat.bolt_vasarlas, 99), buyMax: lat.bolt_vasarlas.length ? Math.max(...lat.bolt_vasarlas) : 0, hostCpu, apiCpuAvg: avg('apiCpu'), apiRamMaxMb: max('apiRssMb'), pgCpuAvg: avg('pgCpu'), dbConnMax: max('dbConn') };
}

(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  console.log(`Előkészítés: ${N} játékos + teszt-bolt…`);
  const t0 = Date.now(); const ctx = await setup(pool); console.log(`kész (${((Date.now() - t0) / 1000).toFixed(1)} mp) · bolt: ${ctx.shop} · termékek: ${ctx.items.join(', ')}`);
  const real = await phase('VALÓS TERHELÉS (~1 kérés/mp/játékos)', pool, ctx, 1000);
  const conc = await phase('KONCENTRÁLT VÁSÁRLÁS (mind a 300 játékos ugyanabban a boltban, ~1 vásárlás/mp/játékos)', pool, ctx, 1000, true);
  const stress = await phase('STRESSZ (gondolkodási idő nélkül)', pool, ctx, 0);
  const v = await j('GET', '/admin/economy/verify', ctx.ownerToken);
  console.log(`\nFőkönyv-ellenőrzés: ${v.data.ok ? 'HIBÁTLAN' : 'HIBA'} – ${v.data.entriesChecked} tétel, összegzett egyenleg: ${v.data.totalBalance}`);
  const st = (await pool.query(`SELECT count(*)::int bad FROM stock s WHERE quantity <> (SELECT COALESCE(SUM(delta),0) FROM stock_movements m WHERE m.site_id=s.site_id AND m.item_code=s.item_code AND reason<>'SHIPMENT_LOSS')`)).rows[0].bad;
  const neg = (await pool.query(`SELECT count(*)::int n FROM stock WHERE quantity < 0`)).rows[0].n;
  const rc = (await pool.query(`SELECT count(*)::int n FROM sales_receipts r JOIN shops s ON s.id=r.shop_id WHERE s.public_id=$1`, [ctx.shop])).rows[0].n;
  console.log(`Készlet-audit: eltérés ${st} telephely-termékben · negatív készlet: ${neg} · nyugták a teszt-boltban: ${rc} (sikeres vásárlás: ${real.bought + conc.bought + stress.bought})`);
  console.log(JSON.stringify({ real, conc, stress, ledgerOk: v.data.ok, stockMismatch: st, negativeStock: neg, receipts: rc }));
  await pool.end();
  process.exit(real.errors + conc.errors + stress.errors || !v.data.ok || st || neg || rc !== real.bought + conc.bought + stress.bought ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
