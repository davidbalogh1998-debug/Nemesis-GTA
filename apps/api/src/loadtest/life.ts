/**
 * CORE 6.0 – VEGYES terheléses teszt: N egyidejű felhasználó (alap: 300) valódi HTTP-kérésekkel és WebSocket-kapcsolatokkal.
 * FONTOS: ez a webes / Core Engine API terhelése, NEM GTA VI játékszerver-teszt.
 *
 * Minden felhasználónak saját karaktere, kezdőtőkéje és élő WebSocket-kapcsolata van. A felhasználók négy csoportban dolgoznak:
 *  - közösség (30%): Connect bootstrap, hírfolyam, értesítések
 *  - gazdaság (30%): egyenleg, tranzakciótörténet, átutalás (kettős könyvelés)
 *  - állam (15%): saját okmányok, bírságok, intézménylista
 *  - LIFE (25%): életállapot, ételvásárlás + elfogyasztás (atomi, idempotens), képességek, tevékenység indítása/lezárása,
 *                IC SMS egy másik LIFE-felhasználónak (valós idejű kézbesítés WS-en)
 * Mér: kérés-késleltetés (p50/p95/p99, csoportonként és összesen), hibaarány (a várt üzleti elutasítások – pl. várakozási idő,
 * SMS-korlát – külön számolva), az API és a PostgreSQL CPU-használata (/proc), memóriája (PSS), az SMS valós idejű kézbesítése.
 * A végén: főkönyv-ellenőrzés (verify) és „nincs negatív készlet” audit.
 *
 * Használat: API_URL=http://localhost:3000 DATABASE_URL=... OWNER_LOGIN=... OWNER_PASSWORD=... node dist/loadtest/life.js [felhasználók=300] [mp=60]
 * FIGYELEM: csak fejlesztői / teszt adatbázison – teszt-fiókokat (is_test) és karaktereket hoz létre.
 */
import { Pool } from 'pg';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { readFileSync, readdirSync } from 'fs';
import WebSocket from 'ws';

const BASE = process.env.API_URL || 'http://localhost:3000';
const API = BASE + '/api';
const WS_URL = process.env.WS_URL || BASE.replace(/^http/, 'ws') + '/api/ws';
const N = +(process.argv[2] || 300), SEC = +(process.argv[3] || 60);
const EXPECTED = new Set(['ACTION_OPEN', 'OUT_OF_STOCK', 'COOLDOWN', 'BUSY', 'RATE_LIMIT', 'TOO_EARLY', 'INSUFFICIENT_FUNDS', 'TOO_TIRED', 'NOT_EDIBLE', 'SPOILED', 'CAPACITY']);
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : 0; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmt = (a: number[]) => a.length ? `n=${String(a.length).padStart(6)}  p50=${pct(a, 50).toFixed(0).padStart(4)}  p95=${pct(a, 95).toFixed(0).padStart(5)}  p99=${pct(a, 99).toFixed(0).padStart(5)}  max=${a.reduce((m, x) => (x > m ? x : m), 0).toFixed(0)} ms` : 'n=0';

async function j(method: string, path: string, token?: string, body?: unknown) {
  const t0 = performance.now();
  try {
    const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-nemesis-client': 'native' }, body: body ? JSON.stringify(body) : undefined });
    const data: any = await r.json().catch(() => ({}));
    return { status: r.status, data, ms: performance.now() - t0 };
  } catch (e: any) { return { status: 0, data: { code: 'NETWORK', message: e.message }, ms: performance.now() - t0 }; }
}
const must = (r: any, what: string) => { if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };

// ---------- CPU (pillanatnyi, /proc) és memória (RSS) ----------
function procs() {
  let api = 0, pg = 0, apiRss = 0, pgRss = 0;
  for (const pid of readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
    try {
      const cmd = readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ');
      const isApi = /node .*dist\/main\.js/.test(cmd), isPg = /^postgres/.test(cmd);
      if (!isApi && !isPg) continue;
      const st = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ');
      const t = +st[11] + +st[12];
      // PSS: a megosztott memóriát (pl. PostgreSQL shared_buffers) arányosan osztja szét – az RSS összege többszörösen számolná
      const rss = +(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8').match(/Pss:\s+(\d+)/)?.[1] || 0) / 1024;
      if (isApi) { api += t; apiRss += rss; } else { pg += t; pgRss += rss; }
    } catch { /* */ }
  }
  return { api, pg, apiRss, pgRss, at: Date.now() };
}
const totalCpu = () => { const s = readFileSync('/proc/stat', 'utf8').split('\n')[0].trim().split(/\s+/).slice(1).map(Number); return { idle: s[3] + s[4], total: s.reduce((a, b) => a + b, 0) }; };

type Grp = 'kozosseg' | 'gazdasag' | 'allam' | 'life' | 'alvilag' | 'rendor' | 'munka' | 'auto';
// CORE 9.0: LT_WF=1 → a „gazdaság” csoport egy része (5%) munkavállaló: Munkahelyem, feladatbörze, hírportál, menetrend, buszjegy (főkönyvi TICKET)
const WF = process.env.LT_WF === '1';
// CORE 10.0: LT_AUTO=1 → a „gazdaság” csoport további 5%-a az Autóközpontot használja (katalógus, járműveim, kutak, használtpiac, szerződések)
const AUTO = process.env.LT_AUTO === '1';
// CORE 8.0: LT_POLICE=1 → a 15% „állam” csoportból 10% rendőr (szolgálatban, MDT 2.0 + intézkedés + bírság); nélküle a profil a 7.1-gyel azonos
const POLICE = process.env.LT_POLICE === '1';
type Usr = { name: string; token: string; cid: string; uuid?: string; grp: Grp; number?: string; group?: string; ws?: WebSocket; wsReady?: boolean };

async function setup(pool: Pool) {
  const hash = await argon2.hash('LoadTest12345', { type: argon2.argon2id });
  const run = Date.now().toString(36);
  const names = Array.from({ length: N }, (_, i) => `lf${run}${i}`);
  await pool.query(`INSERT INTO users(email, username, password_hash, role, email_verified_at, birth_year, is_test)
    SELECT n || '@load.test', n, $1, 'PLAYER', now(), 1995, true FROM unnest($2::text[]) n`, [hash, names]);
  const o = must(await j('POST', '/auth/login', undefined, { login: process.env.OWNER_LOGIN, password: process.env.OWNER_PASSWORD }), 'owner login');
  const grpOf = (i: number): Grp => { const x = i % 20; return x < 3 ? 'alvilag' : x < 6 ? 'kozosseg' : (WF && x === 11) ? 'munka' : (AUTO && x === 10) ? 'auto' : x < 12 ? 'gazdasag' : (POLICE && (x === 13 || x === 14)) ? 'rendor' : x < 15 ? 'allam' : 'life'; };
  const users: Usr[] = [];
  for (let i = 0; i < names.length; i += 20) {
    users.push(...(await Promise.all(names.slice(i, i + 20).map(async (n, k) => {
      const l = must(await j('POST', '/auth/login', undefined, { login: n, password: 'LoadTest12345' }), 'login');
      const c = must(await j('POST', '/characters', l.accessToken, { lastName: 'Terhelés', firstName: 'Élet', birthDate: '1992-05-05', gender: 'NO', address: `IX. kerület, Vegyes utca ${i + k + 1}.` }), 'karakter');
      must(await j('POST', '/admin/economy/grant', o.accessToken, { characterId: c.id, amount: '500000', reason: 'Vegyes terheléses teszt kezdőtőke', idempotencyKey: randomUUID() }), 'grant');
      return { name: n, token: l.accessToken, cid: c.id, grp: grpOf(i + k) } as Usr;
    }))));
  }
  const um = new Map((await pool.query(`SELECT public_id, id FROM characters WHERE public_id = ANY($1::text[])`, [users.map((u) => u.cid)])).rows.map((r: any) => [r.public_id, r.id]));
  for (const u of users) u.uuid = um.get(u.cid);
  // LIFE-felhasználók: telefon + SIM (valódi vásárlás a főkönyvön)
  const life = users.filter((u) => u.grp === 'life');
  for (let i = 0; i < life.length; i += 10) {
    await Promise.all(life.slice(i, i + 10).map(async (u) => {
      must(await j('POST', '/inventory/shop', u.token, { characterId: u.cid, itemCode: 'NEMESIS_N1', quantity: 1, payFrom: 'CHECKING', idempotencyKey: randomUUID() }), 'telefon');
      const s = must(await j('POST', '/life/phone/sim/buy', u.token, { characterId: u.cid, idempotencyKey: randomUUID() }), 'sim');
      const ph = must(await j('GET', `/life/phone?characterId=${u.cid}`, u.token), 'telefon lista');
      must(await j('POST', '/life/phone/sim/insert', u.token, { characterId: u.cid, phoneId: ph.phones[0].id, simInstanceId: s.simInstanceId }), 'sim be');
      u.number = s.number;
    }));
  }
  // CORE 7.0 ALVILÁG-felhasználók: banda alapítása (díj a főkönyvön) + készpénzfelvétel; a feketepiaci készlet a terheléshez megemelve (auditált tulajdonosi módosítás)
  must(await j('PATCH', '/uw/owner/market/MASZK', o.accessToken, { stock: 100000, maxStock: 100000, reason: 'Vegyes terheléses teszt: készlet' }), 'piac');
  const uw = users.filter((u) => u.grp === 'alvilag');
  for (let i = 0; i < uw.length; i += 10) {
    await Promise.all(uw.slice(i, i + 10).map(async (u, k) => {
      // CORE 12.0: a rövidítés csak 5 karakter – nagy (sok korábbi futást tartalmazó) DB-n ütközhet, ezért ütközéskor véletlen rövidítéssel újrapróbál (csak az előkészítést érinti)
      let g: any; for (let attempt = 0; ; attempt++) {
        const tag = attempt === 0 ? `T${(i + k).toString(36).toUpperCase()}${run.slice(-2).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}`.slice(0, 5) : 'T' + randomUUID().replace(/-/g, '').slice(0, 4).toUpperCase();
        const r = await j('POST', '/uw/groups', u.token, { characterId: u.cid, kind: 'GANG', name: `Terhelés ${run} ${i + k}${attempt ? '-' + attempt : ''}`, tag, idempotencyKey: randomUUID() });
        if (r.status === 409 && attempt < 5) continue; g = must(r, 'banda'); break; }
      u.group = g.id;
      must(await j('POST', `/economy/${u.cid}/move`, u.token, { op: 'CASH_WITHDRAW', amount: '100000', idempotencyKey: randomUUID() }), 'készpénz');
    }));
  }
  // CORE 8.0 rendőrök: felvétel (tulajdonosi, auditált), alapképzés rögzítése, szolgálatba lépés
  const cops = users.filter((u) => u.grp === 'rendor');
  if (cops.length) {
    const ranks = must(await j('GET', '/owner/state/institutions/RENDORSEG/members', o.accessToken), 'rangok').ranks;
    const rk = String(ranks.find((r: any) => r.code === 'JARORI').id);
    for (let i = 0; i < cops.length; i += 10) await Promise.all(cops.slice(i, i + 10).map(async (u) => {
      must(await j('POST', '/owner/state/institutions/RENDORSEG/members', o.accessToken, { target: u.cid, rankId: rk, reason: 'Vegyes terheléses teszt (rendőr)' }), 'felvétel');
      await pool.query(`INSERT INTO police_training_records(public_id, character_id, training_code, status, score, passed_at) VALUES ($1,$2,'ALAPKEPZES','PASSED',100,now())`, [`RKP-LT${randomUUID().slice(0, 10)}`, u.uuid]);
      must(await j('POST', '/gov/institutions/duty/start', u.token, { characterId: u.cid, institutionId: 'RENDORSEG' }), 'szolgálat');
    }));
  }
  return { users, owner: o.accessToken };
}

const sms = { sent: 0, delivered: 0, lat: [] as number[] };
const polDup = { tried: 0, same: 0 };
const dup = { tried: 0, sameEntry: 0 }; const audit = { entries: new Set<string>(), keys: new Set<string>() };
const pendingSms = new Map<string, number>();
function connectWs(u: Usr) {
  return new Promise<void>((res) => {
    const ws = new WebSocket(WS_URL); u.ws = ws; let done = false;
    const fin = () => { if (!done) { done = true; res(); } };
    ws.on('open', () => ws.send(JSON.stringify({ t: 'auth', token: u.token })));
    ws.on('message', (m) => { try { const x = JSON.parse(m.toString());
      if (x.t === 'ready') { u.wsReady = true; fin(); }
      if (x.t === 'event' && x.type === 'phone.sms') { const k = String(x.body || ''); const t0 = pendingSms.get(k); if (t0) { sms.delivered++; sms.lat.push(performance.now() - t0); pendingSms.delete(k); } }
    } catch { /* */ } });
    ws.on('error', fin); ws.on('close', fin); setTimeout(fin, 10000);
  });
}

async function run(users: Usr[], sec: number) {
  const lat: Record<string, number[]> = {}; const add = (k: string, ms: number) => (lat[k] = lat[k] || []).push(ms);
  const byGrp: Record<Grp, number[]> = { kozosseg: [], gazdasag: [], allam: [], life: [], alvilag: [], rendor: [], munka: [], auto: [] };
  const civ = users.filter((u) => u.grp === 'allam' || u.grp === 'kozosseg');
  let ok = 0, expected = 0, errors = 0; const errSamples: Record<string, number> = {};
  const record = (u: Usr, k: string, r: any) => {
    add(k, r.ms); byGrp[u.grp].push(r.ms);
    if (r.status >= 200 && r.status < 300) ok++;
    else if (EXPECTED.has(r.data?.code)) expected++;
    else { errors++; const key = `${k}:${r.status}:${r.data?.code || ''}`; errSamples[key] = (errSamples[key] || 0) + 1; }
  };
  const life = users.filter((u) => u.grp === 'life' && u.number);
  const end = Date.now() + sec * 1000;
  await Promise.all(users.map(async (u, idx) => {
    await sleep(Math.random() * 1000);
    while (Date.now() < end) {
      const x = Math.random();
      if (u.grp === 'alvilag') {
        if (x < 0.25) record(u, 'uw.crimes', await j('GET', `/uw/crimes?characterId=${u.cid}`, u.token));
        else if (x < 0.45) record(u, 'uw.market', await j('GET', `/uw/market?characterId=${u.cid}`, u.token));
        else if (x < 0.60) record(u, 'uw.groups', await j('GET', `/uw/groups?characterId=${u.cid}`, u.token));
        else if (x < 0.75) { const k = randomUUID(); const r = await j('POST', '/uw/market/trade', u.token, { characterId: u.cid, item: 'MASZK', quantity: 1, side: 'BUY', payFrom: 'CASH', idempotencyKey: k }); record(u, 'uw.trade', r); if (r.status === 200) audit.keys.add(`bm:${u.uuid}:${k}`); }
        else if (x < 0.88) { const k = randomUUID(); const r = await j('POST', '/uw/groups/deposit', u.token, { characterId: u.cid, group: u.group, amount: String(1 + Math.floor(Math.random() * 20)), from: 'CHECKING', idempotencyKey: k }); record(u, 'uw.deposit', r); if (r.status === 200) audit.keys.add(`grp-dep:${u.uuid}:${k}`); }
        else if (x < 0.94) record(u, 'uw.reputation', await j('GET', `/uw/reputation?characterId=${u.cid}`, u.token));
        else record(u, 'prison.me', await j('GET', `/prison-life/me?characterId=${u.cid}`, u.token)); // CORE 7.1
      } else if (u.grp === 'kozosseg') {
        if (x < 0.4) record(u, 'connect.bootstrap', await j('GET', '/connect/bootstrap', u.token));
        else if (x < 0.75) record(u, 'connect.feed', await j('GET', '/connect/feed', u.token));
        else record(u, 'connect.notifications', await j('GET', '/connect/notifications', u.token));
      } else if (u.grp === 'gazdasag') {
        if (x < 0.45) record(u, 'eco.summary', await j('GET', `/economy/${u.cid}/summary`, u.token));
        else if (x < 0.75) record(u, 'eco.history', await j('GET', `/economy/${u.cid}/transactions?limit=20`, u.token));
        else { const to = users[(idx + 1 + Math.floor(Math.random() * (users.length - 1))) % users.length].cid;
          const body = { to, amount: String(1 + Math.floor(Math.random() * 50)), reference: 'terhelés', idempotencyKey: randomUUID() };
          if (Math.random() < 0.05) { // duplikációs próba: ugyanaz a kérés kétszer, párhuzamosan (pl. kliensoldali újraküldés)
            const [a, b] = await Promise.all([j('POST', `/economy/${u.cid}/transfer`, u.token, body), j('POST', `/economy/${u.cid}/transfer`, u.token, body)]);
            record(u, 'eco.transfer', a); record(u, 'eco.transfer', b);
            dup.tried++; if (a.status === 200 && b.status === 200 && a.data.entryId === b.data.entryId) dup.sameEntry++;
            for (const x of [a, b]) if (x.status === 200) audit.entries.add(x.data.entryId);
          } else { const r = await j('POST', `/economy/${u.cid}/transfer`, u.token, body); record(u, 'eco.transfer', r); if (r.status === 200) audit.entries.add(r.data.entryId); }
        }
      } else if (u.grp === 'rendor') {
        if (x < 0.20) record(u, 'police.dashboard', await j('GET', `/police/dashboard?characterId=${u.cid}`, u.token));
        else if (x < 0.35) record(u, 'police.board', await j('GET', `/police/patrol/board?characterId=${u.cid}`, u.token));
        else if (x < 0.50) record(u, 'police.search', await j('GET', `/gov/police/search?characterId=${u.cid}&q=Terhel`, u.token));
        else if (x < 0.60) record(u, 'police.actions', await j('GET', `/police/actions?characterId=${u.cid}`, u.token));
        else if (x < 0.75 && civ.length) { // intézkedés: megnyitás → igazoltatás → szabadon engedés (egy személynél egyszerre csak egy nyitott)
          const s = civ[Math.floor(Math.random() * civ.length)];
          const a = await j('POST', '/police/actions', u.token, { characterId: u.cid, subject: s.cid, legalBasisKind: 'IGAZOLTATAS', legalBasis: 'Terheléses teszt igazoltatás', reason: 'Vegyes terheléses teszt' }); record(u, 'police.action.open', a);
          if (a.status === 200) {
            record(u, 'police.action.identify', await j('POST', `/police/actions/${a.data.id}/identify`, u.token, { characterId: u.cid }));
            record(u, 'police.action.release', await j('POST', `/police/actions/${a.data.id}/release`, u.token, { characterId: u.cid, reason: 'Igazoltatás után elengedve' }));
          }
        } else if (x < 0.85 && civ.length) { // bírság (idempotens kulccsal; 5%-ban ugyanaz a kérés kétszer párhuzamosan)
          const s = civ[Math.floor(Math.random() * civ.length)];
          const body = { characterId: u.cid, target: s.cid, lawCode: 'NKRESZ-1', amount: '15000', reason: 'Terheléses teszt: gyorshajtás', idempotencyKey: randomUUID() };
          if (Math.random() < 0.05) { const [a, b] = await Promise.all([j('POST', '/police/traffic/fines', u.token, body), j('POST', '/police/traffic/fines', u.token, body)]);
            record(u, 'police.fine', a); record(u, 'police.fine', b); polDup.tried++; if (a.status === 200 && b.status === 200 && a.data.publicId === b.data.publicId) polDup.same++; }
          else record(u, 'police.fine', await j('POST', '/police/traffic/fines', u.token, body));
        } else if (x < 0.95) record(u, 'police.me', await j('GET', `/police/me?characterId=${u.cid}`, u.token));
        else record(u, 'police.lists', await j('GET', `/police/lists/fines?characterId=${u.cid}`, u.token));
      } else if (u.grp === 'auto') {
        if (x < 0.25) record(u, 'auto.catalog', await j('GET', '/auto/catalog', u.token));
        else if (x < 0.50) record(u, 'auto.vehicles', await j('GET', `/auto/vehicles?characterId=${u.cid}`, u.token));
        else if (x < 0.65) record(u, 'auto.stations', await j('GET', '/auto/stations', u.token));
        else if (x < 0.80) record(u, 'auto.used', await j('GET', '/auto/used', u.token));
        else if (x < 0.92) record(u, 'auto.contracts', await j('GET', `/auto/contracts?characterId=${u.cid}`, u.token));
        else record(u, 'auto.keys', await j('GET', `/auto/keys?characterId=${u.cid}`, u.token));
      } else if (u.grp === 'munka') {
        if (x < 0.25) record(u, 'wf.me', await j('GET', `/work/me?characterId=${u.cid}`, u.token));
        else if (x < 0.45) record(u, 'wf.board', await j('GET', `/work/tasks/board?characterId=${u.cid}`, u.token));
        else if (x < 0.60) record(u, 'wf.news', await j('GET', `/work/news?characterId=${u.cid}`, u.token));
        else if (x < 0.70) record(u, 'wf.lines', await j('GET', `/work/bus/lines?characterId=${u.cid}`, u.token));
        else if (x < 0.80) record(u, 'wf.offers', await j('GET', `/work/offers?characterId=${u.cid}`, u.token));
        else { const body = { characterId: u.cid, line: '7', idempotencyKey: randomUUID() };
          if (Math.random() < 0.05) { const [a, b] = await Promise.all([j('POST', '/work/bus/ticket', u.token, body), j('POST', '/work/bus/ticket', u.token, body)]);
            record(u, 'wf.ticket', a); record(u, 'wf.ticket', b); dup.tried++; if (a.status === 200 && b.status === 200 && a.data.ticket === b.data.ticket) dup.sameEntry++; }
          else record(u, 'wf.ticket', await j('POST', '/work/bus/ticket', u.token, body)); }
      } else if (u.grp === 'allam') {
        if (x < 0.4) record(u, 'gov.documents', await j('GET', `/gov/citizen/documents?characterId=${u.cid}`, u.token));
        else if (x < 0.75) record(u, 'gov.fines', await j('GET', `/gov/citizen/fines?characterId=${u.cid}`, u.token));
        else record(u, 'gov.institutions', await j('GET', '/gov/institutions', u.token));
      } else {
        if (x < 0.25) record(u, 'life.vitals', await j('GET', `/life/vitals?characterId=${u.cid}`, u.token));
        else if (x < 0.40) record(u, 'life.skills', await j('GET', `/life/skills?characterId=${u.cid}`, u.token));
        else if (x < 0.60) { // vásárlás + elfogyasztás (két atomi tranzakció)
          const bk = randomUUID(); const b = await j('POST', '/inventory/shop', u.token, { characterId: u.cid, itemCode: Math.random() < 0.5 ? 'KENYER' : 'VIZ', quantity: 1, payFrom: 'CHECKING', idempotencyKey: bk }); record(u, 'life.buy', b);
          if (b.status === 200) audit.keys.add(`shop:${u.uuid}:${bk}`);
          const f = await j('GET', `/life/food?characterId=${u.cid}`, u.token); record(u, 'life.food', f);
          const it = f.data?.items?.find((i: any) => i.edible); if (it) record(u, 'life.consume', await j('POST', '/life/food/consume', u.token, { characterId: u.cid, instanceId: it.id, idempotencyKey: randomUUID() }));
        } else if (x < 0.75) { // tevékenység: ital vásárlása → „Ivás” indítása → a szerveroldali 2 mp után lezárás
          record(u, 'life.buy', await j('POST', '/inventory/shop', u.token, { characterId: u.cid, itemCode: 'VIZ', quantity: 1, payFrom: 'CHECKING', idempotencyKey: randomUUID() }));
          const f = await j('GET', `/life/food?characterId=${u.cid}`, u.token); record(u, 'life.food', f);
          const it = f.data?.items?.find((i: any) => i.code === 'VIZ'); if (!it) continue;
          const s = await j('POST', '/life/interactions/start', u.token, { characterId: u.cid, code: 'IVAS', target: { instanceId: it.id }, idempotencyKey: randomUUID() }); record(u, 'life.ix.start', s);
          if (s.status === 200) { await sleep(2100); record(u, 'life.ix.complete', await j('POST', `/life/interactions/${s.data.id}/complete`, u.token, { characterId: u.cid })); }
        } else if (x < 0.85 && life.length > 1) { // IC SMS egy másik LIFE-felhasználónak
          const to = life[(life.indexOf(u) + 1 + Math.floor(Math.random() * (life.length - 1))) % life.length];
          const body = `terhelés ${randomUUID().slice(0, 8)}`; pendingSms.set(body, performance.now()); sms.sent++;
          const r = await j('POST', '/life/phone/sms', u.token, { characterId: u.cid, to: [to.number], body, clientId: randomUUID() }); record(u, 'life.sms', r);
          if (r.status !== 200) { pendingSms.delete(body); sms.sent--; }
        } else record(u, 'life.threads', await j('GET', `/life/phone/threads?characterId=${u.cid}`, u.token));
      }
      await sleep(400 + Math.random() * 600); // „gondolkodási idő”: egy felhasználó ~1–1,5 kérés/s
    }
  }));
  return { lat, byGrp, ok, expected, errors, errSamples };
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
  console.log(`NEMESIS CORE 8.0 – vegyes terheléses teszt: ${N} egyidejű felhasználó, ${SEC} mp, API: ${BASE}${POLICE ? ' · rendőrségi profil (LT_POLICE=1)' : ' · 7.1-es profil'}`);
  const t0 = Date.now(); const { users } = await setup(pool);
  console.log(`  előkészítés: ${((Date.now() - t0) / 1000).toFixed(1)} mp (fiókok, karakterek, kezdőtőke, ${users.filter((u) => u.grp === 'life').length} telefon + SIM)`);
  for (let i = 0; i < users.length; i += 50) await Promise.all(users.slice(i, i + 50).map(connectWs));
  console.log(`  WebSocket: ${users.filter((u) => u.wsReady).length}/${users.length} kapcsolat hitelesítve`);
  const gen0 = process.cpuUsage(), genT0 = Date.now();
  const c0 = procs(), s0 = totalCpu(); const samples: { api: number; pg: number; apiRss: number; pgRss: number; host: number }[] = [];
  let prev = c0, prevS = s0;
  const timer = setInterval(() => { const c = procs(), s = totalCpu(); const dt = (c.at - prev.at) / 1000;
    samples.push({ api: (c.api - prev.api) / 100 / dt * 100, pg: (c.pg - prev.pg) / 100 / dt * 100, apiRss: c.apiRss, pgRss: c.pgRss, host: 100 * (1 - (s.idle - prevS.idle) / Math.max(1, s.total - prevS.total)) }); prev = c; prevS = s; }, 5000);
  const r = await run(users, SEC);
  clearInterval(timer); await sleep(1500);
  const all = Object.values(r.lat).flat(); const total = r.ok + r.expected + r.errors;
  const FIN = new Set(['eco.transfer', 'life.buy', 'uw.trade', 'uw.deposit', 'wf.ticket']); // pénzmozgással járó (főkönyvi tételt író) kérések
  const fin = Object.entries(r.lat).filter(([k]) => FIN.has(k)).flatMap(([, v]) => v), nonfin = Object.entries(r.lat).filter(([k]) => !FIN.has(k)).flatMap(([, v]) => v);
  console.log(`\n  Kérések: ${total} (${(total / SEC).toFixed(1)} kérés/s) – sikeres ${r.ok}, várt üzleti elutasítás ${r.expected}, HIBA ${r.errors} (hibaarány ${(100 * r.errors / Math.max(1, total)).toFixed(3)}%)`);
  console.log(`  Összesen        ${fmt(all)}`);
  console.log(`  PÉNZÜGYI        ${fmt(fin)}   (átutalás, vásárlás – főkönyvi tétel)`);
  console.log(`  NEM PÉNZÜGYI    ${fmt(nonfin)}`);
  for (const [g, v] of Object.entries(r.byGrp)) console.log(`  csoport ${g.padEnd(9)} ${fmt(v)}`);
  for (const [k, v] of Object.entries(r.lat).sort()) console.log(`    ${k.padEnd(22)} ${fmt(v)}`);
  if (Object.keys(r.errSamples).length) console.log('  Hibák:', r.errSamples);
  console.log(`  SMS: ${sms.sent} elküldve, ${sms.delivered} kézbesítve WS-en (${sms.sent ? (100 * sms.delivered / sms.sent).toFixed(1) : '0'}%), kézbesítés ${fmt(sms.lat)}`);
  const avg = (k: 'api' | 'pg' | 'host') => samples.length ? samples.reduce((a, s) => a + s[k], 0) / samples.length : 0;
  const mx = (k: 'api' | 'pg' | 'host' | 'apiRss' | 'pgRss') => samples.reduce((a, s) => Math.max(a, s[k]), 0);
  console.log(`  CPU (100% = 1 mag): API átlag ${avg('api').toFixed(0)}% / csúcs ${mx('api').toFixed(0)}%, PostgreSQL átlag ${avg('pg').toFixed(0)}% / csúcs ${mx('pg').toFixed(0)}%; gép összesen átlag ${avg('host').toFixed(0)}% (${require('os').cpus().length} mag)`);
  { const g = process.cpuUsage(gen0); console.log(`  Terhelésgenerátor (ugyanezen a gépen) CPU: ${(((g.user + g.system) / 1000) / (Date.now() - genT0) * 100).toFixed(0)}% (1 mag = 100%)`); }
  console.log(`  Memória (PSS): API csúcs ${mx('apiRss').toFixed(0)} MB, PostgreSQL (összes folyamat) csúcs ${mx('pgRss').toFixed(0)} MB`);
  const o = must(await j('POST', '/auth/login', undefined, { login: process.env.OWNER_LOGIN, password: process.env.OWNER_PASSWORD }), 'owner');
  const v = await j('GET', '/admin/economy/verify', o.accessToken);
  const neg = (await pool.query(`SELECT count(*)::int n FROM item_instances WHERE quantity < 0`)).rows[0].n;
  // elveszett tranzakció: minden sikeresnek jelzett pénzügyi művelet tétele megvan a főkönyvben; duplikáció: kulcsonként pontosan egy tétel
  const ids = [...audit.entries]; let found = 0;
  for (let i = 0; i < ids.length; i += 5000) found += (await pool.query(`SELECT count(*)::int n FROM journal_entries WHERE id = ANY($1::uuid[])`, [ids.slice(i, i + 5000)])).rows[0].n;
  const ks = [...audit.keys]; let kf = 0;
  for (let i = 0; i < ks.length; i += 5000) kf += (await pool.query(`SELECT count(*)::int n FROM journal_entries WHERE idempotency_key = ANY($1::text[])`, [ks.slice(i, i + 5000)])).rows[0].n;
  console.log(`  Elveszett tranzakció: átutalás ${ids.length - found} / ${ids.length}, vásárlás ${ks.length - kf} / ${ks.length}  ·  Duplikációs próba: ${dup.tried} kettős kérés, ebből ${dup.sameEntry} ugyanarra az egy tételre futott (${dup.tried - dup.sameEntry} eltérés)`);
  if (POLICE) {
    const multi = (await pool.query(`SELECT count(*)::int n FROM (SELECT subject_character_id FROM police_actions WHERE closed_at IS NULL GROUP BY 1 HAVING count(*) > 1) x`)).rows[0].n;
    const dupF = (await pool.query(`SELECT count(*)::int n FROM (SELECT idempotency_key FROM fines WHERE idempotency_key LIKE 'traffic:%' GROUP BY 1 HAVING count(*) > 1) x`)).rows[0].n;
    console.log(`  Rendőrség: kettős bírság-próba ${polDup.tried}, ebből ugyanaz a bírság ${polDup.same}; ismétlődő bírság-kulcs az adatbázisban: ${dupF}; egy személynél több nyitott intézkedés: ${multi}`);
  }
  console.log(`  Főkönyv-ellenőrzés: ${v.status === 200 ? JSON.stringify(v.data).slice(0, 160) : 'HIBA ' + v.status}; negatív készlet: ${neg}`);
  for (const u of users) u.ws?.close();
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
