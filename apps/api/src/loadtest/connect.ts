/**
 * CORE 5.0 – NEMESIS Connect terheléses teszt valódi WebSocket-kapcsolatokkal és HTTP-kérésekkel.
 *
 * Mit mér:
 *  - U egyidejű közösségi felhasználó, összesen C WebSocket-kapcsolat (felhasználónként több „eszköz/fül”)
 *  - üzenetküldés WS-en ack-kal (ack-késleltetés), kézbesítési késleltetés a többi kapcsolatnál
 *  - üzenetvesztés és duplikáció: minden kapcsolat minden feliratkozott csatornájának minden üzenetét pontosan egyszer kell megkapnia
 *  - újracsatlakozás: a futás közepén a kapcsolatok egy részét erőszakosan bontjuk; resume-mal kell pótolniuk a kimaradt üzeneteket
 *  - gazdasági tranzakciók késleltetése chatterhelés NÉLKÜL (alapvonal) és chatterhelés ALATT
 * A hang/videó (LiveKit SFU) terhelését ez a teszt NEM méri – az külön infrastruktúrát igényel.
 *
 * Használat: API_URL=http://localhost:3000 DATABASE_URL=... OWNER_LOGIN=... OWNER_PASSWORD=... \
 *            node dist/loadtest/connect.js [felhasználók=300] [kapcsolatok=1000] [mp=60] [gazdasági szereplők=50]
 * FIGYELEM: csak fejlesztői / teszt adatbázison – teszt-fiókokat és csatornákat hoz létre.
 */
import { Pool } from 'pg';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { readFileSync, readdirSync } from 'fs';
import WebSocket from 'ws';

const BASE = process.env.API_URL || 'http://localhost:3000';
const API = BASE + '/api';
const WS_URL = BASE.replace(/^http/, 'ws') + '/api/ws';
const U = +(process.argv[2] || 300), C = +(process.argv[3] || 1000), SEC = +(process.argv[4] || 60), E = +(process.argv[5] || 50);
const ROOMS = 10, SEND_EVERY_MS = +(process.env.SEND_EVERY_MS || 8000), GENERAL_SHARE = 0.15, RECONNECT_SHARE = 0.2;
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : 0; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fmt = (a: number[]) => a.length ? `n=${a.length} p50=${pct(a, 50).toFixed(0)} p95=${pct(a, 95).toFixed(0)} p99=${pct(a, 99).toFixed(0)} max=${a.reduce((m, x) => (x > m ? x : m), 0).toFixed(0)} ms` : 'n=0';

async function j(method: string, path: string, token?: string, body?: unknown) {
  const t0 = performance.now();
  try {
    const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-nemesis-client': 'native' }, body: body ? JSON.stringify(body) : undefined });
    const data: any = await r.json().catch(() => ({}));
    return { status: r.status, data, ms: performance.now() - t0 };
  } catch (e: any) { return { status: 0, data: { code: 'NETWORK', message: e.message }, ms: performance.now() - t0 }; }
}
const must = (r: any, what: string) => { if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.data)}`); return r.data; };

// ---------- CPU-mintavétel /proc alapján (pillanatnyi, nem élettartam-átlag) ----------
const TCK = 100;
function cpuTicks() {
  let api = 0, pg = 0;
  for (const pid of readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
    try {
      const cmd = readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ');
      const st = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ');
      const t = +st[11] + +st[12];
      if (/node .*dist\/main\.js/.test(cmd)) api += t; else if (/^postgres/.test(cmd)) pg += t;
    } catch { /* */ }
  }
  return { api, pg, at: Date.now() };
}

type Usr = { name: string; id: string; token: string; cid?: string; room: string };
type Conn = { i: number; u: Usr; ws?: WebSocket; ready: boolean; subs: string[]; got: Map<string, Map<string, number>>; res: Set<string>; last: Record<string, string>; reconnects: number; resumed: number; closedByTest: boolean };

async function setup(pool: Pool, run: string) {
  const hash = await argon2.hash('LoadTest12345', { type: argon2.argon2id });
  const names = Array.from({ length: U }, (_, i) => `cx${run}${i}`);
  await pool.query(`INSERT INTO users(email, username, password_hash, role, email_verified_at, birth_year, is_test) SELECT n || '@load.test', n, $1, 'PLAYER', now(), 1995, true FROM unnest($2::text[]) n`, [hash, names]);
  const o = must(await j('POST', '/auth/login', undefined, { login: process.env.OWNER_LOGIN, password: process.env.OWNER_PASSWORD }), 'owner login');
  const cat = (await pool.query(`SELECT category_id FROM chat_channels WHERE public_id='CH-000002'`)).rows[0].category_id;
  const rooms: string[] = [];
  for (let k = 0; k < ROOMS; k++) rooms.push(must(await j('POST', '/owner/connect/channels', o.accessToken, { name: `terheles-${run}-${k}`, topic: 'terheléses teszt', categoryId: cat, reason: 'Connect terheléses teszt csatorna' }), 'csatorna').id);
  const users: Usr[] = [];
  for (let i = 0; i < names.length; i += 25) {
    users.push(...(await Promise.all(names.slice(i, i + 25).map(async (n, k) => {
      const l = must(await j('POST', '/auth/login', undefined, { login: n, password: 'LoadTest12345' }), 'login');
      const me = must(await j('GET', '/auth/me', l.accessToken), 'me');
      return { name: n, id: me.id, token: l.accessToken, room: rooms[(i + k) % ROOMS] } as Usr;
    }))));
  }
  // gazdasági szereplők: az első E felhasználó kap karaktert és kezdőtőkét
  for (let i = 0; i < Math.min(E, users.length); i += 10) {
    await Promise.all(users.slice(i, Math.min(i + 10, E)).map(async (u, k) => {
      const c = must(await j('POST', '/characters', u.token, { lastName: 'Terhelés', firstName: 'Közösségi', birthDate: '1991-02-03', gender: 'NO', address: `VIII. kerület, Connect utca ${i + k + 1}.` }), 'karakter');
      u.cid = c.id;
      must(await j('POST', '/admin/economy/grant', o.accessToken, { characterId: c.id, amount: '200000', reason: 'Connect terheléses teszt kezdőtőke', idempotencyKey: randomUUID() }), 'grant');
    }));
  }
  return { users, rooms, owner: o.accessToken };
}

// ---------- gazdasági terhelés (alapvonal és chat alatt) ----------
async function economy(users: Usr[], sec: number, label: string) {
  const ecos = users.filter((u) => u.cid);
  const lat: Record<string, number[]> = { egyenleg: [], tortenet: [], utalas: [] }; let errors = 0, ok = 0;
  const end = Date.now() + sec * 1000;
  await Promise.all(ecos.map(async (p, idx) => {
    await sleep(Math.random() * 300);
    while (Date.now() < end) {
      const x = Math.random(); let r; let k: string;
      if (x < 0.45) { k = 'egyenleg'; r = await j('GET', `/economy/${p.cid}/summary`, p.token); }
      else if (x < 0.75) { k = 'tortenet'; r = await j('GET', `/economy/${p.cid}/transactions?limit=20`, p.token); }
      else { k = 'utalas'; const to = ecos[(idx + 1 + Math.floor(Math.random() * (ecos.length - 1))) % ecos.length].cid; r = await j('POST', `/economy/${p.cid}/transfer`, p.token, { to, amount: String(1 + Math.floor(Math.random() * 50)), reference: 'connect terheléses teszt', idempotencyKey: randomUUID() }); }
      lat[k].push(r.ms); if (r.status >= 200 && r.status < 300) ok++; else errors++;
      await sleep(250 + Math.random() * 250);
    }
  }));
  const all = Object.values(lat).flat();
  console.log(`  [${label}] gazdasági kérések: ${ok} sikeres, ${errors} hibás, ${(all.length / sec).toFixed(1)} kérés/s`);
  for (const [k, v] of Object.entries(lat)) console.log(`    ${k.padEnd(9)} ${fmt(v)}`);
  console.log(`    ${'összesen'.padEnd(9)} ${fmt(all)}`);
  return { all, lat, errors };
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
  const run = Date.now().toString(36).slice(-5);
  console.log(`NEMESIS Connect terheléses teszt – ${U} felhasználó, ${C} WS-kapcsolat, ${SEC} mp, ${E} gazdasági szereplő, futás: ${run}`);
  const t0 = Date.now();
  const { users, rooms } = await setup(pool, run);
  console.log(`Előkészítés kész (${((Date.now() - t0) / 1000).toFixed(1)} s): ${users.length} felhasználó, ${rooms.length} teszt csatorna`);

  // 1) alapvonal: gazdaság chat nélkül
  console.log(`\n[1] Gazdasági alapvonal chatterhelés nélkül (${Math.round(SEC / 2)} mp)`);
  const base = await economy(users, Math.round(SEC / 2), 'alapvonal');

  // 2) WebSocket-kapcsolatok felépítése
  console.log(`\n[2] ${C} WebSocket-kapcsolat felépítése…`);
  const conns: Conn[] = Array.from({ length: C }, (_, i) => ({ i, u: users[i % users.length], ready: false, subs: [], got: new Map(), res: new Set(), last: {}, reconnects: 0, resumed: 0, closedByTest: false }));
  const deliver: number[] = [], ackLat: number[] = []; let authFail = 0, closes4429 = 0, unexpectedCloses = 0;
  const pendingAck = new Map<string, { t: number; resolve: (v: any) => void }>();
  // élő kézbesítés: kapcsolatonként és üzenetenként számoljuk (>1 = szerveroldali duplikáció);
  // resume-mal pótolt: külön halmaz (az élő eseménnyel való átfedést a kliens azonosító alapján kiszűri)
  const bump = (c: Conn, ch: string, id: string) => { if (!c.last[ch] || BigInt(id) > BigInt(c.last[ch])) c.last[ch] = id; };
  const record = (c: Conn, ch: string, m: any) => {
    let mm = c.got.get(ch); if (!mm) c.got.set(ch, (mm = new Map()));
    mm.set(m.id, (mm.get(m.id) || 0) + 1); bump(c, ch, m.id);
    const p = String(m.content || '').split('|'); if (p[0] === 'LT' && p[1] === run) deliver.push(Date.now() - +p[3]);
  };
  const open = (c: Conn, resume: boolean) => new Promise<void>((resolve) => {
    const ws = new WebSocket(WS_URL, { headers: { origin: BASE } }); c.ws = ws; c.ready = false;
    let done = false; const fin = () => { if (!done) { done = true; resolve(); } };
    ws.on('open', () => ws.send(JSON.stringify({ t: 'auth', token: c.u.token })));
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.t === 'ready') { const chans = ['CH-000002', c.u.room]; c.subs = chans; ws.send(JSON.stringify(resume ? { t: 'resume', since: Object.fromEntries(chans.map((x) => [x, c.last[x] || '0'])) } : { t: 'sub', channels: chans })); if (!resume) return; c.ready = true; fin(); }
      else if (m.t === 'subscribed') { c.ready = true; fin(); }
      else if (m.t === 'resume') { for (const msg of m.messages) { if (String(msg.content || '').startsWith(`LT|${run}|`) && !(c.got.get(m.channelId)?.get(msg.id)) && !c.res.has(m.channelId + ':' + msg.id)) c.resumed++; c.res.add(m.channelId + ':' + msg.id); bump(c, m.channelId, msg.id); } }
      else if (m.t === 'auth.fail') { authFail++; fin(); }
      else if (m.t === 'ack' || m.t === 'nack') { const p = pendingAck.get(m.clientMsgId); if (p) { pendingAck.delete(m.clientMsgId); ackLat.push(performance.now() - p.t); p.resolve(m); } }
      else if (m.t === 'event' && m.type === 'message.new') record(c, m.channelId, m.message);
    });
    ws.on('close', (code) => { c.ready = false; if (code === 4429) closes4429++; else if (!c.closedByTest) unexpectedCloses++; fin(); });
    ws.on('error', () => fin());
  });
  const tc = Date.now();
  for (let i = 0; i < conns.length; i += 50) await Promise.all(conns.slice(i, i + 50).map((c) => open(c, false)));
  const readyN = conns.filter((c) => c.ready).length;
  console.log(`  kész: ${readyN}/${C} kapcsolat (${((Date.now() - tc) / 1000).toFixed(1)} s), auth-hiba: ${authFail}`);
  const ownerTok = (await j('POST', '/auth/login', undefined, { login: process.env.OWNER_LOGIN, password: process.env.OWNER_PASSWORD })).data.accessToken;

  // 3) chatterhelés + gazdaság párhuzamosan, közben újracsatlakozás
  console.log(`\n[3] Chatterhelés (${U} felhasználó, ~${(U / (SEND_EVERY_MS / 1000)).toFixed(0)} üzenet/s) + gazdaság párhuzamosan (${SEC} mp)`);
  const sent = new Map<string, { ch: string; cmid: string }>(); let nacks = 0, ackTimeouts = 0, retries = 0, replayed = 0;
  const nackCodes: Record<string, number> = {};
  const byUser = new Map<string, Conn[]>(); for (const c of conns) { const a = byUser.get(c.u.id) || []; a.push(c); byUser.set(c.u.id, a); }
  const end = Date.now() + SEC * 1000; let seq = 0;
  const c0 = cpuTicks();
  const sender = Promise.all(users.map(async (u) => {
    await sleep(Math.random() * SEND_EVERY_MS);
    while (Date.now() < end) {
      const ch = Math.random() < GENERAL_SHARE ? 'CH-000002' : u.room;
      const cmid = randomUUID(); const content = `LT|${run}|${u.name}|${Date.now()}|${++seq}`;
      for (let attempt = 0; attempt < 3; attempt++) {
        const live = (byUser.get(u.id) || []).filter((c) => c.ready && c.ws && c.ws.readyState === 1);
        if (!live.length) { await sleep(500); continue; }
        const c = live[Math.floor(Math.random() * live.length)];
        const res: any = await new Promise((resolve) => { pendingAck.set(cmid, { t: performance.now(), resolve }); c.ws!.send(JSON.stringify({ t: 'send', channel: ch, clientMsgId: cmid, content })); setTimeout(() => { if (pendingAck.delete(cmid)) resolve(null); }, 10000); });
        if (!res) { ackTimeouts++; retries++; continue; } // ugyanazzal a clientMsgId-vel próbálja újra – nem keletkezhet duplikátum
        if (res.t === 'ack') { if (res.replayed) replayed++; sent.set(res.message.id, { ch, cmid }); break; }
        nacks++; nackCodes[res.code] = (nackCodes[res.code] || 0) + 1; break;
      }
      await sleep(SEND_EVERY_MS * (0.6 + Math.random() * 0.8));
    }
  }));
  // újracsatlakozás a futás 40%-ánál
  const reconn = (async () => {
    await sleep(SEC * 400);
    const victims = conns.filter(() => Math.random() < RECONNECT_SHARE);
    console.log(`  → ${victims.length} kapcsolat erőszakos bontása (hálózati hiba szimulációja), újracsatlakozás resume-mal 1–3 s múlva`);
    for (const c of victims) { c.closedByTest = true; c.ws!.terminate(); }
    await Promise.all(victims.map(async (c) => { await sleep(1000 + Math.random() * 2000); c.reconnects++; c.closedByTest = false; await open(c, true); }));
    console.log(`  → újracsatlakozott: ${victims.filter((c) => c.ready).length}/${victims.length}`);
  })();
  const econ = await economy(users, SEC, 'chat alatt');
  const st = await j('GET', '/owner/connect/stats', ownerTok);
  if (st.status < 300) console.log(`  tulajdonosi statisztika a chat-fázis végén: ${st.data.wsConnections} WS-kapcsolat ${st.data.wsWorkers} workeren, ${st.data.onlineUsers} online felhasználó`);
  await sender; await reconn;
  const c1 = cpuTicks(); const secs = (c1.at - c0.at) / 1000;
  await sleep(5000); // kézbesítés lecsengése

  // 4) ellenőrzés: veszteség és duplikáció
  const ids = (await pool.query(`SELECT m.id::text id, c.public_id ch FROM messages m JOIN chat_channels c ON c.id=m.channel_id WHERE m.content LIKE $1`, [`LT|${run}|%`])).rows;
  const perCh = new Map<string, string[]>(); for (const r of ids) { const a = perCh.get(r.ch) || []; a.push(r.id); perCh.set(r.ch, a); }
  let expected = 0, receivedOk = 0, lost = 0, dups = 0, overlap = 0; const lostConns = new Set<number>();
  for (const c of conns) for (const ch of c.subs) for (const id of perCh.get(ch) || []) {
    expected++; const n = c.got.get(ch)?.get(id) || 0; const r = c.res.has(ch + ':' + id);
    if (n === 0 && !r) { lost++; lostConns.add(c.i); } else receivedOk++;
    if (n > 1) dups += n - 1; if (n > 0 && r) overlap++;
  }
  const dbDup = (await pool.query(`SELECT count(*)::int n FROM (SELECT author_user_id, client_msg_id FROM messages WHERE content LIKE $1 GROUP BY 1,2 HAVING count(*)>1) x`, [`LT|${run}|%`])).rows[0].n;
  const resumedTotal = conns.reduce((s, c) => s + c.resumed, 0);
  console.log(`\n[4] Eredmények`);
  console.log(`  elküldött (ack-olt) üzenet: ${sent.size}, adatbázisban: ${ids.length}, nack: ${nacks} ${JSON.stringify(nackCodes)}, ack-időtúllépés: ${ackTimeouts} (újrapróbálva ugyanazzal az azonosítóval: ${retries}, ebből visszajátszott: ${replayed})`);
  console.log(`  átvitel: ${(ids.length / SEC).toFixed(1)} üzenet/s, kézbesítés: ${(receivedOk / SEC).toFixed(0)} kézbesítés/s`);
  console.log(`  ack-késleltetés:        ${fmt(ackLat)}`);
  console.log(`  kézbesítési késleltetés: ${fmt(deliver)}`);
  console.log(`  várt kézbesítés: ${expected}, megérkezett: ${receivedOk}, ELVESZETT: ${lost} (${lostConns.size} kapcsolaton), DUPLIKÁLT kézbesítés: ${dups}, duplikált üzenet az adatbázisban: ${dbDup}`);
  console.log(`  resume-mal pótolt üzenet: ${resumedTotal} (élő eseménnyel átfedő, kliensoldalon azonosító alapján kiszűrt: ${overlap}); nem várt bontás: ${unexpectedCloses}, 4429 bontás: ${closes4429}`);
  console.log(`  CPU (chat-fázis átlag): API workerek ${(((c1.api - c0.api) / TCK / secs) * 100).toFixed(0)}%, PostgreSQL ${(((c1.pg - c0.pg) / TCK / secs) * 100).toFixed(0)}% (100% = 1 mag)`);
  const b95 = pct(base.all, 95), e95 = pct(econ.all, 95), b50 = pct(base.all, 50), e50 = pct(econ.all, 50);
  console.log(`  gazdasági késleltetés p50: ${b50.toFixed(0)} → ${e50.toFixed(0)} ms, p95: ${b95.toFixed(0)} → ${e95.toFixed(0)} ms (alapvonal → chat alatt)`);
  for (const c of conns) { c.closedByTest = true; c.ws?.terminate(); }
  await pool.end();
  const pass = lost === 0 && dups === 0 && dbDup === 0 && readyN === C;
  console.log(`\nÖSSZEGZÉS: ${pass ? 'nincs veszteség és duplikáció' : 'HIBA – lásd fent'}`);
  process.exit(pass ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(2); });
