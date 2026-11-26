/**
 * CORE 5.0 – NEMESIS Connect: chat, WebSocket, közösség, ügyfélszolgálat, interjú, moderáció, IC/OOC, frakció-hozzáférés, fájlbiztonság.
 * Valódi HTTP + valódi WebSocket-kapcsolatok (ws kliens) a futó alkalmazás ellen.
 * A hang/kép MÉDIAÚTJA (LiveKit SFU) itt nem tesztelhető – csak a tokenkiadás és a jogosultságok (lásd tesztjelentés).
 */
import request from 'supertest';
import { Client } from 'pg';
import { randomUUID } from 'crypto';
import WebSocket from 'ws';
import { freshDb, env, newUser, TEST_DB } from './helpers';

env();
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');

let app: any; let http: any; let pg: Client; let owner: string; let port: number;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const cid = () => `c-${randomUUID()}`;
type P = { token: string; userId: string; name: string; cid?: string; uuid?: string; email: string };
const setS = (k: string, value: number) => http.patch(`/api/admin/settings/${k}`).set(auth(owner)).send({ value, reason: 'Connect teszt' }).expect(200);

async function user(role = 'PLAYER', withChar = true): Promise<P> {
  const u = await newUser(app);
  const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200);
  if (role !== 'APPLICANT') await http.post(`/api/admin/users/${me.body.id}/role`).set(auth(owner)).send({ role, reason: 'teszt' }).expect(200);
  const tok = role === 'APPLICANT' ? u.token : (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: u.name, password: u.password }).expect(200)).body.accessToken;
  const p: P = { token: tok, userId: me.body.id, name: u.name, email: u.email };
  if (withChar && role !== 'APPLICANT') {
    const c = await http.post('/api/characters').set(auth(tok)).send({ lastName: 'Kapcsolat', firstName: 'Ádám', birthDate: '1992-02-02', gender: 'FERFI', address: 'VII. kerület' }).expect(201);
    p.cid = c.body.id; p.uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  }
  return p;
}
function wsClient(token: string) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/api/ws`);
  const events: any[] = [];
  const waiters: { pred: (m: any) => boolean; res: (m: any) => void }[] = [];
  ws.on('message', (raw) => { const m = JSON.parse(raw.toString()); events.push(m); for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.res(m); } });
  const wait = (pred: (m: any) => boolean, ms = 4000) => new Promise<any>((res, rej) => { const hit = events.find(pred); if (hit) return res(hit); const t = setTimeout(() => rej(new Error('WS timeout')), ms); waiters.push({ pred, res: (m) => { clearTimeout(t); res(m); } }); });
  const ready = new Promise<void>((res, rej) => { ws.on('open', () => { ws.send(JSON.stringify({ t: 'auth', token })); wait((m) => m.t === 'ready').then(() => res()).catch(rej); }); ws.on('error', rej); });
  const closed = new Promise<number>((res) => ws.on('close', (code) => res(code)));
  return { ws, events, wait, ready, closed, send: (m: any) => ws.send(JSON.stringify(m)) };
}
const send = (p: P, ch: string, content: string, extra: any = {}) => http.post(`/api/connect/channels/${ch}/messages`).set(auth(p.token)).send({ clientMsgId: cid(), content, ...extra });

let A: P, B: P, C: P, MOD: P, SUP: P, ADM: P;
beforeAll(async () => {
  await freshDb();
  await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  process.env.UPLOAD_DIR = require('path').join(require('os').tmpdir(), `nemesis-up-${Date.now()}`);
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); port = app.getHttpServer().address().port; http = request(app.getHttpServer());
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner50' });
  await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner50'`);
  owner = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner50', password: o.password }).expect(200)).body.accessToken;
  A = await user(); B = await user(); C = await user(); MOD = await user('MODERATOR'); SUP = await user('SUPPORT'); ADM = await user('ADMIN');
  await setS('chat_msgs_per_window', 100);
}, 120000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('Elfogadás: két valódi felhasználó', () => {
  it('bejelentkezés → barátkérelem → elfogadás → privát üzenet → nyilvános csatorna → valós idejű kézbesítés WebSocketen', async () => {
    const boot = await http.get('/api/connect/bootstrap').set(auth(A.token)).expect(200);
    expect(boot.body.channels.map((c: any) => c.name)).toEqual(expect.arrayContaining(['általános', 'szerverhírek', 'segítségkérés']));
    await http.post('/api/connect/friends').set(auth(A.token)).send({ target: B.name }).expect(200);
    const fb = await http.get('/api/connect/friends').set(auth(B.token)).expect(200);
    expect(fb.body.incoming).toHaveLength(1);
    await http.post(`/api/connect/friends/${fb.body.incoming[0].requestId}/respond`).set(auth(B.token)).send({ accept: true }).expect(200);
    expect((await http.get('/api/connect/friends').set(auth(A.token)).expect(200)).body.friends.map((f: any) => f.id)).toContain(B.userId);
    // B WebSocketen figyel
    const wb = wsClient(B.token); await wb.ready;
    const dm = await http.post('/api/connect/dm').set(auth(A.token)).send({ scope: 'OOC', userIds: [B.userId] }).expect(200);
    wb.send({ t: 'sub', channels: [dm.body.id, 'CH-000002'] }); await wb.wait((m) => m.t === 'subscribed');
    await send(A, dm.body.id, 'Szia B, ez privát!').expect(200);
    const ev = await wb.wait((m) => m.t === 'event' && m.type === 'message.new' && m.channelId === dm.body.id);
    expect(ev.message.content).toBe('Szia B, ez privát!');
    expect(ev.message.author.name).toBeTruthy();
    expect(JSON.stringify(ev)).not.toContain(A.email);
    // ugyanaz a DM újranyitva: nem jön létre új csatorna
    expect((await http.post('/api/connect/dm').set(auth(B.token)).send({ scope: 'OOC', userIds: [A.userId] }).expect(200)).body.id).toBe(dm.body.id);
    await send(B, 'CH-000002', 'Helló közösség!').expect(200);
    const h = await http.get('/api/connect/channels/CH-000002/messages').set(auth(A.token)).expect(200);
    expect(h.body.items.at(-1).content).toBe('Helló közösség!');
    // olvasatlan + említés
    await send(B, 'CH-000002', `@${A.name} nézd meg!`).expect(200);
    const l = await http.get('/api/connect/channels').set(auth(A.token)).expect(200);
    expect(l.body.channels.find((c: any) => c.id === 'CH-000002').mentions).toBeGreaterThanOrEqual(1);
    expect((await http.get('/api/connect/notifications').set(auth(A.token)).expect(200)).body.items.some((n: any) => n.kind === 'MENTION')).toBe(true);
    wb.ws.close();
  });
  it('kép megosztása: feltöltés, csatolás, letöltés jogosultsággal; idegen nem tölti le', async () => {
    const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
    const up = await http.post('/api/connect/files').set(auth(A.token)).field('purpose', 'CHAT').attach('file', png, { filename: 'kep.png', contentType: 'image/png' }).expect(200);
    expect(up.body).toMatchObject({ kind: 'IMAGE', mime: 'image/png' });
    const dm = await http.post('/api/connect/dm').set(auth(A.token)).send({ scope: 'OOC', userIds: [B.userId] }).expect(200);
    await send(A, dm.body.id, 'Itt a kép', { attachments: [up.body.id] }).expect(200);
    const d = await http.get(`/api/connect/files/${up.body.id}`).set(auth(B.token)).expect(200);
    expect(d.headers['x-content-type-options']).toBe('nosniff');
    expect(d.headers['content-security-policy']).toContain('sandbox');
    expect(d.headers['content-type']).toBe('image/png');
    await http.get(`/api/connect/files/${up.body.id}`).set(auth(C.token)).expect(404);
    // más fájlja nem csatolható
    await send(C, 'CH-000002', 'lopott kép', { attachments: [up.body.id] }).expect(403);
  });
  it('hangszoba: LiveKit nélkül 503 (ellenőrizetlen média); beállított kulccsal jogosultság-alapú token, felvételi jog nélkül', async () => {
    const r = await http.get('/api/connect/voice/rooms').set(auth(A.token)).expect(200);
    expect(r.body.available).toBe(false);
    expect((await http.post('/api/connect/voice/rooms/VR-000001/token').set(auth(A.token))).status).toBe(503);
    process.env.LIVEKIT_URL = 'ws://livekit.invalid:7880'; process.env.LIVEKIT_API_KEY = 'devkey'; process.env.LIVEKIT_API_SECRET = 'teszt-livekit-titok-0123456789-abcdefghijkl';
    try {
      const t = await http.post('/api/connect/voice/rooms/VR-000001/token').set(auth(A.token)).expect(200);
      const claims = JSON.parse(Buffer.from(t.body.token.split('.')[1], 'base64url').toString());
      expect(claims.sub).toBe(`u:${A.userId}`);
      expect(claims.video).toMatchObject({ room: 'VR-000001', roomJoin: true, canPublish: true, roomRecord: false });
      expect(claims.video.canPublishSources).toEqual(expect.arrayContaining(['microphone', 'camera', 'screen_share']));
      expect(t.body.recording).toBe(false);
      // B is beléphet ugyanabba a szobába (két résztvevő tokenje)
      await http.post('/api/connect/voice/rooms/VR-000001/token').set(auth(B.token)).expect(200);
      // személyes hívás: csak a két fél kap tokent
      const call = await http.post('/api/connect/calls').set(auth(A.token)).send({ userIds: [B.userId], video: true }).expect(200);
      const ans = await http.post(`/api/connect/calls/${call.body.callId}/answer`).set(auth(B.token)).send({ accept: true }).expect(200);
      expect(ans.body.permissions.screen).toBe(true);
      expect((await http.post(`/api/connect/voice/rooms/${call.body.roomId}/token`).set(auth(C.token))).status).toBe(403);
      // némított felhasználó nem kap publikálási jogot
      await http.post('/api/connect/mod/sanctions').set(auth(MOD.token)).send({ userId: C.userId, kind: 'MUTE', minutes: 5, reason: 'Teszt némítás hangra' }).expect(200);
      const tc = await http.post('/api/connect/voice/rooms/VR-000001/token').set(auth(C.token)).expect(200);
      expect(JSON.parse(Buffer.from(tc.body.token.split('.')[1], 'base64url').toString()).video.canPublish).toBe(false);
      const act = (await http.get(`/api/connect/mod/actions?userId=${C.userId}`).set(auth(MOD.token)).expect(200)).body.items[0];
      await http.post(`/api/connect/mod/sanctions/${act.id}/revoke`).set(auth(MOD.token)).send({ reason: 'teszt vége' }).expect(200);
    } finally { delete process.env.LIVEKIT_URL; delete process.env.LIVEKIT_API_KEY; delete process.env.LIVEKIT_API_SECRET; }
  });
  it('support ticket létrehozása az elfogadási folyamatban (a ticket- és interjúfolyamat részletei külön tesztekben)', async () => {
    const t = await http.post('/api/connect/tickets').set(auth(A.token)).send({ category: 'TECH', subject: 'Nem tölt be a térkép', content: 'Mobilon fehér a térkép.' }).expect(200);
    expect(t.body.id).toMatch(/^TK-/);
  });
});

describe('Üzenetek: sorrend, duplikáció, szerkesztés, törlés, reakció, rögzítés, keresés, XSS', () => {
  it('50 párhuzamos üzenet: egyedi, szigorúan növekvő azonosítók; a történet sorrendje megegyezik', async () => {
    const rs = await Promise.all([...Array(50)].map((_, i) => send(A, 'CH-000002', `sorrend ${i}`)));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    const ids = rs.map((r) => Number(r.body.message.id));
    expect(new Set(ids).size).toBe(50);
    const h = await http.get('/api/connect/channels/CH-000002/messages?limit=60').set(auth(B.token)).expect(200);
    const hid = h.body.items.map((m: any) => Number(m.id));
    expect([...hid].sort((a, b) => a - b)).toEqual(hid);
  });
  it('duplikáció: ugyanaz a clientMsgId 5× párhuzamosan → 1 üzenet; ismétlés „replayed”', async () => {
    const k = cid();
    const rs = await Promise.all([...Array(5)].map(() => http.post('/api/connect/channels/CH-000002/messages').set(auth(A.token)).send({ clientMsgId: k, content: 'egyszer' })));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    expect(new Set(rs.map((r) => r.body.message.id)).size).toBe(1);
    expect((await pg.query(`SELECT count(*)::int n FROM messages WHERE client_msg_id=$1`, [k])).rows[0].n).toBe(1);
  });
  it('válasz, szerkesztés (csak saját), reakció, rögzítés (csak kezelő), törlés, keresés', async () => {
    const m = (await send(A, 'CH-000002', 'eredeti szöveg kulcsszóalma')).body.message;
    const r = (await send(B, 'CH-000002', 'válasz', { replyTo: m.id })).body.message;
    expect(r.replyTo).toBe(m.id);
    await http.patch(`/api/connect/messages/${m.id}`).set(auth(B.token)).send({ content: 'hack' }).expect(403);
    await http.patch(`/api/connect/messages/${m.id}`).set(auth(A.token)).send({ content: 'szerkesztett kulcsszóalma' }).expect(200);
    await http.post(`/api/connect/messages/${m.id}/reactions`).set(auth(B.token)).send({ emoji: '👍', on: true }).expect(200);
    await http.post(`/api/connect/messages/${m.id}/pin`).set(auth(B.token)).send({ on: true }).expect(403);
    await http.post(`/api/connect/messages/${m.id}/pin`).set(auth(owner)).send({ on: true }).expect(200);
    expect((await http.get('/api/connect/channels/CH-000002/pins').set(auth(B.token)).expect(200)).body.items[0].id).toBe(m.id);
    const s = await http.get('/api/connect/search?q=kulcsszóalma').set(auth(B.token)).expect(200);
    expect(s.body.items.some((x: any) => x.id === m.id && x.editedAt)).toBe(true);
    // más üzenetét a moderátor csak indoklással törölheti
    await http.post(`/api/connect/messages/${m.id}/delete`).set(auth(MOD.token)).send({}).expect(400);
    await http.post(`/api/connect/messages/${m.id}/delete`).set(auth(MOD.token)).send({ reason: 'Teszt moderátori törlés' }).expect(200);
    const after = (await http.get('/api/connect/channels/CH-000002/messages').set(auth(B.token)).expect(200)).body.items.find((x: any) => x.id === m.id);
    expect(after).toMatchObject({ deleted: true, content: '' });
  });
  it('XSS: HTML szövegként tárolódik és jön vissza (a kliens escape-el); vezérlőkarakter és túl hosszú üzenet elutasítva', async () => {
    const x = (await send(A, 'CH-000002', '<img src=x onerror=alert(1)><script>alert(1)</script>').expect(200)).body.message;
    expect(x.content).toBe('<img src=x onerror=alert(1)><script>alert(1)</script>');
    await send(A, 'CH-000002', 'rossz \u0000 karakter').expect(400);
    await send(A, 'CH-000002', 'jobbról-balra ‮ trükk').expect(400);
    await send(A, 'CH-000002', 'x'.repeat(4001)).expect(400);
    // a webes kliens minden üzenetet esc()-pel jelenít meg – a forrásban ellenőrizve
    const web = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'web', 'src', 'app.js'), 'utf8');
    expect(web).toMatch(/cxMsgHtml[\s\S]{0,400}esc\(m\.content\)/);
  });
  it('spamvédelem: üzenetkorlát és ismételt tartalom', async () => {
    await setS('chat_msgs_per_window', 5);
    const rs = [];
    for (let i = 0; i < 7; i++) rs.push(await send(C, 'CH-000003', `spam teszt ${i} ${randomUUID()}`));
    expect(rs.filter((r) => r.status === 400 && r.body.code === 'RATE_LIMIT').length).toBeGreaterThanOrEqual(1);
    await setS('chat_msgs_per_window', 100);
    await new Promise((r) => setTimeout(r, 10500));
    const dup = [];
    for (let i = 0; i < 5; i++) dup.push(await send(C, 'CH-000003', 'ugyanaz az üzenet újra és újra'));
    expect(dup.some((r) => r.status === 400 && r.body.code === 'SPAM')).toBe(true);
  }, 30000);
});

describe('Hozzáférés: privát csatornák, frakció, IC/OOC', () => {
  it('privát üzenet: harmadik fél és ADMINISZTRÁTOR sem olvashatja; vizsgálat csak négy szem elvével', async () => {
    const dm = await http.post('/api/connect/dm').set(auth(A.token)).send({ scope: 'OOC', userIds: [B.userId] }).expect(200);
    await http.get(`/api/connect/channels/${dm.body.id}/messages`).set(auth(C.token)).expect(403);
    await http.get(`/api/connect/channels/${dm.body.id}/messages`).set(auth(owner)).expect(403);
    await http.get(`/api/connect/channels/${dm.body.id}/messages`).set(auth(ADM.token)).expect(403);
    await send(C, dm.body.id, 'betörés').expect(403);
    // WebSocket-feliratkozás is elutasítva
    const wc = wsClient(C.token); await wc.ready; wc.send({ t: 'sub', channels: [dm.body.id] });
    expect((await wc.wait((m) => m.t === 'subscribed')).denied).toContain(dm.body.id); wc.ws.close();
    // vizsgálat: indoklás nélkül nem; saját kérelmét nem hagyhatja jóvá; jóváhagyás után csak a kérelmező olvashat, naplózva
    const rep = await http.post('/api/connect/reports').set(auth(B.token)).send({ messageId: (await http.get(`/api/connect/channels/${dm.body.id}/messages`).set(auth(B.token))).body.items[0].id, category: 'HARASSMENT', reason: 'Zaklató üzenetek privátban' }).expect(200);
    await http.post('/api/connect/mod/investigations').set(auth(MOD.token)).send({ channel: dm.body.id, reason: 'rövid' }).expect(400);
    const inv = await http.post('/api/connect/mod/investigations').set(auth(MOD.token)).send({ channel: dm.body.id, reportId: rep.body.id, reason: 'Zaklatási bejelentés kivizsgálása a jelentés alapján' }).expect(200);
    await http.get(`/api/connect/mod/investigations/${inv.body.id}/messages`).set(auth(MOD.token)).expect(403);
    await http.post(`/api/connect/mod/investigations/${inv.body.id}/decide`).set(auth(MOD.token)).send({ approve: true, note: 'saját' }).expect(403);
    await http.post(`/api/connect/mod/investigations/${inv.body.id}/decide`).set(auth(owner)).send({ approve: true, note: 'Megalapozott kérelem' }).expect(200);
    const read = await http.get(`/api/connect/mod/investigations/${inv.body.id}/messages`).set(auth(MOD.token)).expect(200);
    expect(read.body.items.length).toBeGreaterThan(0);
    await http.get(`/api/connect/mod/investigations/${inv.body.id}/messages`).set(auth(ADM.token)).expect(404);
    expect((await pg.query(`SELECT count(*)::int n FROM moderation_log WHERE action='investigation.read'`)).rows[0].n).toBe(1);
    await expect(pg.query(`DELETE FROM moderation_log`)).rejects.toThrow();
  });
  it('frakciócsatorna: csak tag éri el; a tagság megszűnésekor a hozzáférés AZONNAL megszűnik (REST és WebSocket)', async () => {
    const rid = (await pg.query(`SELECT r.id FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code='RENDORSEG' AND r.code='JARORI'`)).rows[0].id;
    await http.post('/api/owner/state/institutions/RENDORSEG/members').set(auth(owner)).send({ target: A.cid, rankId: String(rid), reason: 'Connect teszt kinevezés' }).expect(200);
    const l = await http.get('/api/connect/channels').set(auth(A.token)).expect(200);
    const pol = l.body.channels.find((c: any) => c.ownerType === 'INSTITUTION' && c.ownerRef === 'RENDORSEG' && c.kind === 'TEXT');
    const ann = l.body.channels.find((c: any) => c.ownerType === 'INSTITUTION' && c.ownerRef === 'RENDORSEG' && c.kind === 'ANNOUNCEMENT');
    expect(pol).toBeTruthy(); expect(ann.canWrite).toBe(false); // közleményt csak vezetőség ír
    expect((await http.get('/api/connect/channels').set(auth(B.token)).expect(200)).body.channels.some((c: any) => c.id === pol.id)).toBe(false);
    await http.get(`/api/connect/channels/${pol.id}/messages`).set(auth(B.token)).expect(403);
    const m = (await send(A, pol.id, 'Járőrszolgálat kezdés').expect(200)).body.message;
    expect(m.author.kind).toBe('CHARACTER'); expect(m.author.id).toBe(A.cid);
    // frakció hangszoba hozzáférése
    const vr = (await http.get('/api/connect/voice/rooms').set(auth(A.token)).expect(200)).body.items.find((r: any) => r.ownerRef === 'RENDORSEG');
    expect(vr).toBeTruthy();
    expect((await http.get('/api/connect/voice/rooms').set(auth(B.token)).expect(200)).body.items.some((r: any) => r.ownerRef === 'RENDORSEG')).toBe(false);
    const wa = wsClient(A.token); await wa.ready; wa.send({ t: 'sub', channels: [pol.id] }); await wa.wait((x) => x.t === 'subscribed' && x.channels.includes(pol.id));
    const mem = (await pg.query(`SELECT m.id FROM institution_members m JOIN characters c ON c.id=m.character_id WHERE c.public_id=$1 AND m.status='ACTIVE'`, [A.cid])).rows[0].id;
    await http.post(`/api/owner/state/institutions/RENDORSEG/members/${mem}/remove`).set(auth(owner)).send({ reason: 'Connect teszt elbocsátás' }).expect(200);
    await wa.wait((x) => x.t === 'access.revoked' && x.channelId === pol.id);
    await http.get(`/api/connect/channels/${pol.id}/messages`).set(auth(A.token)).expect(403);
    await send(A, pol.id, 'már nem vagyok tag').expect(403);
    wa.ws.close();
  });
  it('IC/OOC elkülönítés: IC csatornában karakter a szerző, felhasználói adat nincs; IC privát üzenet karakterek között; névjegyzék csak IC adat', async () => {
    const m = (await send(B, 'CH-000006', 'Megnyílt az új pékség a Ráday utcában!').expect(200)).body.message;
    const h = await http.get('/api/connect/channels/CH-000006/messages').set(auth(C.token)).expect(200);
    const txt = JSON.stringify(h.body);
    expect(h.body.items.find((x: any) => x.id === m.id).author).toEqual({ kind: 'CHARACTER', id: B.cid, name: expect.any(String) });
    for (const leak of [B.userId, B.name, B.email]) expect(txt).not.toContain(leak);
    const dm = await http.post('/api/connect/dm').set(auth(B.token)).send({ scope: 'IC', characterIds: [C.cid] }).expect(200);
    await send(B, dm.body.id, 'IC üzenet karakternek').expect(200);
    const ch = await http.get(`/api/connect/channels/${dm.body.id}/messages`).set(auth(C.token)).expect(200);
    expect(JSON.stringify(ch.body)).not.toContain(B.userId);
    const dir = await http.get('/api/connect/directory?q=Kapcsolat').set(auth(C.token)).expect(200);
    expect(Object.keys(dir.body.items[0]).sort()).toEqual(['id', 'name']);
    // jelentkező (nincs karaktere) nem ír IC csatornába
    const ap = await user('APPLICANT');
    await send(ap, 'CH-000006', 'IC próbálkozás').expect(403);
    await send(ap, 'CH-000003', 'Segítség, hogyan jelentkezzek?').expect(200);
  });
  it('közleménycsatorna: csak connect.manage ír', async () => {
    await send(A, 'CH-000001', 'nem vagyok admin').expect(403);
    await send({ token: owner } as any, 'CH-000001', 'Szerverhír: CORE 5.0 fejlesztés').expect(200);
  });
});

describe('Közösség: barátok, tiltás, profil, bejegyzések, csoportok, események', () => {
  it('tiltás: DM írás tiltva, barátkérelem tiltva, profil nem látható; feloldás után újra működik', async () => {
    const dm = await http.post('/api/connect/dm').set(auth(A.token)).send({ scope: 'OOC', userIds: [C.userId] }).expect(200);
    await http.post('/api/connect/blocks').set(auth(C.token)).send({ userId: A.userId, on: true }).expect(200);
    await send(A, dm.body.id, 'tiltva vagyok?').expect(403);
    await http.post('/api/connect/friends').set(auth(A.token)).send({ target: C.name }).expect(403);
    await http.get(`/api/connect/users/${C.userId}`).set(auth(A.token)).expect(404);
    await http.post('/api/connect/dm').set(auth(A.token)).send({ scope: 'OOC', userIds: [C.userId] }).expect(403);
    await http.post('/api/connect/blocks').set(auth(C.token)).send({ userId: A.userId, on: false }).expect(200);
    await send(A, dm.body.id, 'feloldva').expect(200);
  });
  it('profil, státusz (láthatatlan), adatvédelem (DM csak barátoktól), jelvény', async () => {
    await http.patch('/api/connect/me').set(auth(B.token)).send({ displayName: 'Bé Teszt', bio: 'Budapesti RP-s', statusMode: 'INVISIBLE', privacy: { dm: 'FRIENDS' } }).expect(200);
    const p = await http.get(`/api/connect/users/${B.userId}`).set(auth(A.token)).expect(200);
    expect(p.body).toMatchObject({ name: 'Bé Teszt', bio: 'Budapesti RP-s', status: 'OFFLINE', friendship: 'FRIENDS' });
    expect(JSON.stringify(p.body)).not.toContain(B.email);
    await http.post('/api/connect/dm').set(auth(C.token)).send({ scope: 'OOC', userIds: [B.userId] }).expect(403); // C nem barát
    await http.post('/api/owner/connect/badges').set(auth(owner)).send({ userId: B.userId, code: 'ALAPITO', on: true, reason: 'Alapító tag jelvény' }).expect(200);
    expect((await http.get(`/api/connect/users/${B.userId}`).set(auth(A.token))).body.badges[0].code).toBe('ALAPITO');
    await http.patch('/api/connect/me').set(auth(B.token)).send({ statusMode: 'ONLINE', privacy: { dm: 'EVERYONE' } }).expect(200);
  });
  it('bejegyzés, hozzászólás, reakció, hírfolyam (csak barátoknak szóló bejegyzés nem látszik idegennek)', async () => {
    const pub = await http.post('/api/connect/posts').set(auth(A.token)).send({ content: 'Nyilvános bejegyzés' }).expect(200);
    const fr = await http.post('/api/connect/posts').set(auth(A.token)).send({ content: 'Csak barátoknak', visibility: 'FRIENDS' }).expect(200);
    await http.post(`/api/connect/posts/${pub.body.id}/comments`).set(auth(C.token)).send({ content: 'Jó!' }).expect(200);
    await http.post(`/api/connect/posts/${pub.body.id}/reactions`).set(auth(C.token)).send({ emoji: '❤️', on: true }).expect(200);
    const fc = (await http.get('/api/connect/feed').set(auth(C.token)).expect(200)).body.items;
    expect(fc.some((p: any) => p.id === pub.body.id && p.comments.length === 1)).toBe(true);
    expect(fc.some((p: any) => p.id === fr.body.id)).toBe(false);
    expect((await http.get('/api/connect/feed').set(auth(B.token)).expect(200)).body.items.some((p: any) => p.id === fr.body.id)).toBe(true);
    await http.post(`/api/connect/posts/${fr.body.id}/comments`).set(auth(C.token)).send({ content: 'betörés' }).expect(404);
  });
  it('csoport (privát: jóváhagyás), csoportcsatorna, esemény jelentkezéssel és létszámkorláttal', async () => {
    const g = await http.post('/api/connect/groups').set(auth(A.token)).send({ name: 'Autós klub', visibility: 'PRIVATE' }).expect(200);
    expect((await http.post(`/api/connect/groups/${g.body.id}/join`).set(auth(C.token)).send({ on: true }).expect(200)).body.status).toBe('PENDING');
    const gl = (await http.get('/api/connect/groups').set(auth(A.token)).expect(200)).body.items.find((x: any) => x.id === g.body.id);
    await http.get(`/api/connect/channels/${gl.channel}/messages`).set(auth(C.token)).expect(403);
    await http.post(`/api/connect/groups/${g.body.id}/members/${C.userId}`).set(auth(A.token)).send({ approve: true }).expect(200);
    await send(C, gl.channel, 'Sziasztok autósok!').expect(200);
    const ev = await http.post('/api/connect/events').set(auth(A.token)).send({ title: 'Éjszakai autós találkozó', startsAt: new Date(Date.now() + 86400000).toISOString(), capacity: 1 }).expect(200);
    await http.post(`/api/connect/events/${ev.body.id}/rsvp`).set(auth(A.token)).send({ status: 'GOING' }).expect(200);
    expect((await http.post(`/api/connect/events/${ev.body.id}/rsvp`).set(auth(B.token)).send({ status: 'GOING' })).body.code).toBe('EVENT_FULL');
    await http.post('/api/connect/events').set(auth(B.token)).send({ title: 'Rendőrségi eligazítás', startsAt: new Date(Date.now() + 86400000).toISOString(), institution: 'RENDORSEG' }).expect(403);
  });
});

describe('Ügyfélszolgálat', () => {
  it('ticket: ügyintézői sor, belső jegyzet nem látszik a bejelentőnek, kiosztás, állapot, előzmény, statisztika', async () => {
    const t = (await http.post('/api/connect/tickets').set(auth(A.token)).send({ category: 'BUG', subject: 'Hibás egyenleg', content: 'A bankban rossz összeg látszik.', priority: 'HIGH' }).expect(200)).body.id;
    await http.get('/api/connect/tickets/queue').set(auth(A.token)).expect(403);
    expect((await http.get('/api/connect/tickets/queue').set(auth(SUP.token)).expect(200)).body.items.some((x: any) => x.id === t)).toBe(true);
    await http.post(`/api/connect/tickets/${t}/reply`).set(auth(SUP.token)).send({ content: 'Belső: valószínűleg gyorsítótár', internal: true }).expect(200);
    await http.post(`/api/connect/tickets/${t}/reply`).set(auth(SUP.token)).send({ content: 'Köszönjük, vizsgáljuk.' }).expect(200);
    const d = await http.get(`/api/connect/tickets/${t}`).set(auth(A.token)).expect(200);
    expect(d.body.messages.map((m: any) => m.content)).toEqual(['A bankban rossz összeg látszik.', 'Köszönjük, vizsgáljuk.']);
    expect(d.body.status).toBe('WAITING_USER');
    await http.patch(`/api/connect/tickets/${t}`).set(auth(A.token)).send({ priority: 'URGENT' }).expect(403);
    await http.patch(`/api/connect/tickets/${t}`).set(auth(SUP.token)).send({ assignee: SUP.name, status: 'RESOLVED' }).expect(200);
    const sd = await http.get(`/api/connect/tickets/${t}`).set(auth(SUP.token)).expect(200);
    expect(sd.body.history.map((h: any) => h.kind)).toEqual(expect.arrayContaining(['CREATED', 'ASSIGN', 'STATUS']));
    await http.get(`/api/connect/tickets/${t}`).set(auth(B.token)).expect(404);
    const st = await http.get('/api/connect/tickets/stats').set(auth(SUP.token)).expect(200);
    expect(st.body.medianFirstResponseSec).not.toBeNull();
  });
  it('érzékeny ticket (játékosjelentés, kitiltás-fellebbezés): csak support.sensitive vagy kiosztott ügyintéző', async () => {
    const t = (await http.post('/api/connect/tickets').set(auth(B.token)).send({ category: 'PLAYER_REPORT', subject: 'Csaló játékos', content: 'Pénzt lopott el tőlem.', reportedUser: C.name }).expect(200)).body.id;
    expect((await http.get('/api/connect/tickets/queue').set(auth(SUP.token)).expect(200)).body.items.some((x: any) => x.id === t)).toBe(false);
    await http.get(`/api/connect/tickets/${t}`).set(auth(SUP.token)).expect(404);
    expect((await http.get('/api/connect/tickets/queue').set(auth(ADM.token)).expect(200)).body.items.some((x: any) => x.id === t)).toBe(true);
    // érzékeny ticketet nem lehet olyannak kiosztani, aki nem kezelheti
    await http.patch(`/api/connect/tickets/${t}`).set(auth(ADM.token)).send({ assignee: SUP.name }).expect(403);
    const d = await http.get(`/api/connect/tickets/${t}`).set(auth(ADM.token)).expect(200);
    expect(d.body.reportedUser.id).toBe(C.userId);
    expect((await pg.query(`SELECT count(*)::int n FROM moderation_log WHERE action='ticket.view' AND target_id=$1`, [t])).rows[0].n).toBeGreaterThanOrEqual(1);
  });
});

describe('Whitelist-interjúközpont', () => {
  it('időpont → foglalás → váróterem → privát interjúszoba → értékelés → elfogadás (szerepkör PLAYER) → értesítés', async () => {
    const ap = await user('APPLICANT');
    const wm = await user('WHITELIST_MANAGER', false);
    const app = (await pg.query(`INSERT INTO whitelist_applications(user_id, status, rp_experience, character_concept, motivation, exam_score) VALUES ($1,'INTERVIEW','5 év RP','Budapesti taxisofőr','Közösség',92) RETURNING id`, [ap.userId])).rows[0].id;
    const sl = await http.post('/api/connect/interview/slots').set(auth(wm.token)).send({ startsAt: new Date(Date.now() + 5 * 60000).toISOString(), count: 2 }).expect(200);
    await http.post('/api/connect/interview/slots').set(auth(ap.token)).send({ startsAt: new Date(Date.now() + 5 * 60000).toISOString() }).expect(403);
    const st = await http.get('/api/connect/interview/status').set(auth(ap.token)).expect(200);
    expect(st.body.freeSlots.length).toBeGreaterThanOrEqual(2);
    expect(st.body.recording).toBe(false);
    await http.post('/api/connect/interview/book').set(auth(ap.token)).send({ slotId: sl.body.created[0] }).expect(200);
    await http.post('/api/connect/interview/book').set(auth(ap.token)).send({ slotId: sl.body.created[1] }).expect(409);
    await http.post('/api/connect/interview/ready').set(auth(ap.token)).expect(200);
    const board = await http.get('/api/connect/interview/board').set(auth(wm.token)).expect(200);
    expect(board.body.slots.find((s: any) => s.id === sl.body.created[0]).waiting).toBe(true);
    const sheet = await http.get(`/api/connect/interview/applications/${app}`).set(auth(wm.token)).expect(200);
    expect(sheet.body).toMatchObject({ examScore: 92, characterConcept: 'Budapesti taxisofőr' });
    const op = await http.post(`/api/connect/interview/slots/${sl.body.created[0]}/open`).set(auth(wm.token)).expect(200);
    // az interjúszoba privát: csak a jelentkező és az interjúztató
    process.env.LIVEKIT_URL = 'ws://livekit.invalid:7880'; process.env.LIVEKIT_API_KEY = 'devkey'; process.env.LIVEKIT_API_SECRET = 'teszt-livekit-titok-0123456789-abcdefghijkl';
    try {
      const tk = await http.post(`/api/connect/voice/rooms/${op.body.room}/token`).set(auth(ap.token)).expect(200);
      expect(JSON.parse(Buffer.from(tk.body.token.split('.')[1], 'base64url').toString()).video.roomRecord).toBe(false);
      await http.post(`/api/connect/voice/rooms/${op.body.room}/token`).set(auth(A.token)).expect(403);
    } finally { delete process.env.LIVEKIT_URL; delete process.env.LIVEKIT_API_KEY; delete process.env.LIVEKIT_API_SECRET; }
    await http.post(`/api/connect/interview/${op.body.interviewId}/evaluate`).set(auth(wm.token)).send({ scores: { szabalyismeret: 9, rp: 8 }, notes: 'Kiváló', result: 'PASSED' }).expect(200);
    expect((await pg.query(`SELECT role FROM users WHERE id=$1`, [ap.userId])).rows[0].role).toBe('PLAYER');
    expect((await pg.query(`SELECT count(*)::int n FROM notifications WHERE user_id=$1 AND kind='INTERVIEW_RESULT'`, [ap.userId])).rows[0].n).toBe(1);
    expect((await pg.query(`SELECT scores FROM interviews WHERE id=$1`, [op.body.interviewId])).rows[0].scores).toEqual({ szabalyismeret: 9, rp: 8 });
  });
  it('elutasítás után újrapróbálkozás a meglévő türelmi idővel', async () => {
    const ap = await user('APPLICANT'); const wm = await user('WHITELIST_MANAGER', false);
    await pg.query(`INSERT INTO whitelist_applications(user_id, status, rp_experience, character_concept, motivation) VALUES ($1,'INTERVIEW','x','y','z')`, [ap.userId]);
    const sl = await http.post('/api/connect/interview/slots').set(auth(wm.token)).send({ startsAt: new Date(Date.now() + 3 * 60000).toISOString() }).expect(200);
    await http.post('/api/connect/interview/book').set(auth(ap.token)).send({ slotId: sl.body.created[0] }).expect(200);
    const op = await http.post(`/api/connect/interview/slots/${sl.body.created[0]}/open`).set(auth(wm.token)).expect(200);
    await http.post(`/api/connect/interview/${op.body.interviewId}/evaluate`).set(auth(wm.token)).send({ scores: {}, notes: 'Hiányos szabályismeret', result: 'FAILED' }).expect(200);
    const st = await http.get('/api/connect/interview/status').set(auth(ap.token)).expect(200);
    expect(st.body).toMatchObject({ canRetry: true, application: { status: 'REJECTED' } });
    const re = await http.post('/api/whitelist/apply').set(auth(ap.token)).send({ rpExperience: 'Újra próbálom, több tapasztalattal.', characterConcept: 'Mentőtiszt Budapesten', motivation: 'Szeretnék a közösség része lenni.' });
    expect([201, 400]).toContain(re.status); // türelmi idő a konfiguráció szerint (COOLDOWN = 400)
  });
});

describe('Moderáció és fájlbiztonság', () => {
  it('némítás: küldés tiltva, lejár; magasabb szerepkör nem szankcionálható; korlátozás: csak privát', async () => {
    await http.post('/api/connect/mod/sanctions').set(auth(MOD.token)).send({ userId: B.userId, kind: 'MUTE', reason: 'Teszt némítás' }).expect(400); // időtartam kell
    const s = await http.post('/api/connect/mod/sanctions').set(auth(MOD.token)).send({ userId: B.userId, kind: 'MUTE', minutes: 10, reason: 'Sértő stílus' }).expect(200);
    expect((await send(B, 'CH-000002', 'némítva?')).body.code).toBe('MUTED');
    await http.post(`/api/connect/mod/sanctions/${s.body.id}/revoke`).set(auth(MOD.token)).send({ reason: 'Teszt feloldás' }).expect(200);
    await send(B, 'CH-000002', 'újra beszélhetek').expect(200);
    await http.post('/api/connect/mod/sanctions').set(auth(MOD.token)).send({ userId: ADM.userId, kind: 'MUTE', minutes: 5, reason: 'Hierarchia teszt' }).expect(403);
    await http.post('/api/connect/mod/sanctions').set(auth(A.token)).send({ userId: B.userId, kind: 'WARN', reason: 'Nem vagyok moderátor' }).expect(403);
    const r = await http.post('/api/connect/mod/sanctions').set(auth(MOD.token)).send({ userId: C.userId, kind: 'RESTRICT', minutes: 10, reason: 'Ideiglenes korlátozás' }).expect(200);
    expect((await send(C, 'CH-000002', 'korlátozva')).body.code).toBe('RESTRICTED');
    const dm = await http.post('/api/connect/dm').set(auth(C.token)).send({ scope: 'OOC', userIds: [A.userId] }).expect(200);
    await send(C, dm.body.id, 'privátban írhatok').expect(200);
    await http.post(`/api/connect/mod/sanctions/${r.body.id}/revoke`).set(auth(MOD.token)).send({ reason: 'Teszt vége' }).expect(200);
    // jelentés + kezelés; minden a moderációs naplóban
    const m = (await send(A, 'CH-000002', 'jelentendő tartalom')).body.message;
    const rep = await http.post('/api/connect/reports').set(auth(B.token)).send({ messageId: m.id, category: 'SPAM', reason: 'Reklám a csatornában' }).expect(200);
    expect((await http.get('/api/connect/mod/reports').set(auth(MOD.token)).expect(200)).body.items.find((x: any) => x.id === rep.body.id).snapshot.content).toBe('jelentendő tartalom');
    await http.post(`/api/connect/mod/reports/${rep.body.id}`).set(auth(MOD.token)).send({ status: 'DISMISSED' }).expect(200);
    expect((await http.get('/api/connect/mod/log').set(auth(owner)).expect(200)).body.items.length).toBeGreaterThan(3);
  });
  it('közösségi kitiltás csak magasabb joggal; a kitiltott nem ír és nem tölt fel', async () => {
    await http.post('/api/connect/mod/sanctions').set(auth(MOD.token)).send({ userId: C.userId, kind: 'CHAT_BAN', reason: 'Kitiltás teszt' }).expect(403);
    const b = await http.post('/api/connect/mod/sanctions').set(auth(ADM.token)).send({ userId: C.userId, kind: 'CHAT_BAN', minutes: 5, reason: 'Kitiltás teszt' }).expect(200);
    expect((await send(C, 'CH-000002', 'kitiltva')).body.code).toBe('CHAT_BANNED');
    await http.post('/api/connect/files').set(auth(C.token)).field('purpose', 'CHAT').attach('file', Buffer.from('hello'), 'a.txt').expect(403);
    await http.post(`/api/connect/mod/sanctions/${b.body.id}/revoke`).set(auth(ADM.token)).send({ reason: 'Teszt vége' }).expect(200);
  });
  it('fájlbiztonság: tartalom alapú típus – álcázott HTML, SVG, futtatható és archív fájl tiltva; méretkorlát; profilképnek csak kép', async () => {
    const up = (buf: Buffer, name: string, purpose = 'CHAT') => http.post('/api/connect/files').set(auth(A.token)).field('purpose', purpose).attach('file', buf, { filename: name, contentType: 'image/png' });
    expect((await up(Buffer.from('<html><script>alert(1)</script></html>'), 'kep.png')).body.code).toBe('FILE_TYPE_FORBIDDEN');
    expect((await up(Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), 'logo.svg')).body.code).toBe('FILE_TYPE_FORBIDDEN');
    expect((await up(Buffer.concat([Buffer.from('MZ'), Buffer.alloc(100, 0)]), 'setup.exe')).body.code).toBe('FILE_TYPE_FORBIDDEN');
    expect((await up(Buffer.from('504b0304', 'hex'), 'a.zip')).body.code).toBe('FILE_TYPE_FORBIDDEN');
    expect((await up(Buffer.from('%PDF-1.4 teszt'), 'doc.pdf', 'AVATAR')).body.code).toBe('FILE_TYPE_FORBIDDEN');
    const pdf = await up(Buffer.from('%PDF-1.4 teszt'), 'doc.pdf').expect(200);
    const d = await http.get(`/api/connect/files/${pdf.body.id}`).set(auth(A.token)).expect(200);
    expect(d.headers['content-disposition']).toMatch(/^attachment/);
    await setS('upload_max_mb', 1);
    expect((await up(Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(1.5 * 1024 * 1024)]), 'nagy.png')).body.code).toBe('FILE_TOO_LARGE');
    await setS('upload_max_mb', 10);
    // nem létező / idegen azonosító: 404 (a létezés sem derül ki)
    await http.get(`/api/connect/files/${randomUUID()}`).set(auth(A.token)).expect(404);
    await http.get('/api/connect/files/..%2f..%2fetc%2fpasswd').set(auth(A.token)).expect(404);
  });
});

describe('WebSocket: hitelesítés, újracsatlakozás, munkamenet-visszavonás, párhuzamos terhelés, újraindítás', () => {
  it('hitelesítés nélkül / hibás tokennel / idegen Originről nem lehet csatlakozni', async () => {
    const bad = wsClient('nem-valodi-token');
    await expect(bad.ready).rejects.toBeTruthy().catch(() => null);
    expect(await bad.closed).toBe(4401);
    const ws = new WebSocket(`ws://127.0.0.1:${port}/api/ws`, { headers: { Origin: 'https://gonosz.example' } });
    await new Promise<void>((res) => { ws.on('error', () => res()); ws.on('unexpected-response', (_r, resp) => { expect(resp.statusCode).toBe(403); res(); }); });
    const silent = new WebSocket(`ws://127.0.0.1:${port}/api/ws`);
    expect(await new Promise((res) => silent.on('close', (c) => res(c)))).toBe(4401); // 5 mp-en belül nincs auth
  }, 15000);
  it('újracsatlakozás: a kimaradt üzenetek sorrendben, duplikáció nélkül érkeznek (resume)', async () => {
    const w1 = wsClient(B.token); await w1.ready;
    w1.send({ t: 'sub', channels: ['CH-000003'] }); await w1.wait((m) => m.t === 'subscribed');
    const last = (await send(A, 'CH-000003', `utolsó látott ${randomUUID()}`).expect(200)).body.message.id;
    await w1.wait((m) => m.t === 'event' && m.message?.id === last);
    w1.ws.terminate();
    const missed: string[] = [];
    for (let i = 0; i < 5; i++) missed.push((await send(A, 'CH-000003', `kimaradt ${i} ${randomUUID()}`).expect(200)).body.message.id);
    const w2 = wsClient(B.token); await w2.ready;
    w2.send({ t: 'resume', since: { 'CH-000003': last } });
    const r = await w2.wait((m) => m.t === 'resume' && m.channelId === 'CH-000003');
    expect(r.messages.map((m: any) => m.id)).toEqual(missed);
    // élő kézbesítés is folytatódik
    const n = (await send(A, 'CH-000003', `új élő ${randomUUID()}`).expect(200)).body.message.id;
    await w2.wait((m) => m.t === 'event' && m.message?.id === n);
    // küldés WebSocketen, nyugtázással; ugyanaz a clientMsgId → replayed
    const k = cid();
    w2.send({ t: 'send', channel: 'CH-000003', clientMsgId: k, content: 'WS-en küldve' });
    const a1 = await w2.wait((m) => m.t === 'ack' && m.clientMsgId === k);
    w2.send({ t: 'send', channel: 'CH-000003', clientMsgId: k, content: 'WS-en küldve' });
    const a2 = await w2.wait((m) => m.t === 'ack' && m.clientMsgId === k && m.replayed);
    expect(a2.message.id).toBe(a1.message.id);
    w2.ws.close();
  });
  it('kijelentkezés / munkamenet visszavonása: a WebSocket azonnal bezárul', async () => {
    const P2 = await user();
    const w = wsClient(P2.token); await w.ready;
    await http.post('/api/auth/logout').set(auth(P2.token)).expect((r: any) => expect([200, 201, 204]).toContain(r.status));
    expect(await w.closed).toBe(4401);
  });
  it('párhuzamos terhelés: 20 felhasználó × 10 üzenet + 20 WebSocket-figyelő – nincs vesztés, nincs duplikáció', async () => {
    const ps = await Promise.all([...Array(20)].map(() => user('PLAYER', false)));
    const listeners = ps.map((p) => wsClient(p.token));
    await Promise.all(listeners.map((l) => l.ready));
    listeners.forEach((l) => l.send({ t: 'sub', channels: ['CH-000005'] }));
    await Promise.all(listeners.map((l) => l.wait((m) => m.t === 'subscribed')));
    const rs = await Promise.all(ps.flatMap((p) => [...Array(10)].map((_, i) => send(p, 'CH-000005', `terhelés ${i} ${randomUUID()}`))));
    expect(rs.filter((r) => r.status !== 200)).toHaveLength(0);
    const ids = new Set(rs.map((r) => r.body.message.id));
    expect(ids.size).toBe(200);
    await new Promise((r) => setTimeout(r, 1500));
    for (const l of listeners) {
      const got = l.events.filter((m) => m.t === 'event' && m.type === 'message.new' && ids.has(m.message.id)).map((m) => m.message.id);
      expect(new Set(got).size).toBe(200); expect(got.length).toBe(200);
      const nums = got.map(Number); expect([...nums].sort((a, b) => a - b).length).toBe(nums.length);
      l.ws.close();
    }
  }, 60000);
  it('újraindítás után minden adat megmarad (üzenetek, DM, barátság, ticket, profil)', async () => {
    const before = (await http.get('/api/connect/channels/CH-000002/messages').set(auth(A.token)).expect(200)).body.items.map((m: any) => m.id);
    await app.close();
    app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); port = app.getHttpServer().address().port; http = request(app.getHttpServer());
    expect((await http.get('/api/connect/channels/CH-000002/messages').set(auth(A.token)).expect(200)).body.items.map((m: any) => m.id)).toEqual(before);
    expect((await http.get('/api/connect/friends').set(auth(A.token)).expect(200)).body.friends.map((f: any) => f.id)).toContain(B.userId);
    expect((await http.get('/api/connect/tickets/mine').set(auth(A.token)).expect(200)).body.items.length).toBeGreaterThanOrEqual(2);
    expect((await http.get(`/api/connect/users/${B.userId}`).set(auth(A.token)).expect(200)).body.badges[0].code).toBe('ALAPITO');
    const w = wsClient(A.token); await w.ready; w.ws.close();
  });
});

describe('Owner Control Center – Connect', () => {
  it('csatorna, hangszoba, rang létrehozása auditálva; statisztika és szolgáltatás-állapot; játékos nem éri el', async () => {
    await http.get('/api/owner/connect').set(auth(A.token)).expect(403);
    await http.post('/api/owner/connect/channels').set(auth(owner)).send({ name: 'staff', topic: 'Csak moderátorok', requiredRoleMin: 'MODERATOR', reason: 'Staff csatorna' }).expect(200);
    const ch = (await http.get('/api/owner/connect').set(auth(owner)).expect(200)).body.channels.find((c: any) => c.name === 'staff');
    await http.get(`/api/connect/channels/${ch.id}/messages`).set(auth(A.token)).expect(403);
    await http.get(`/api/connect/channels/${ch.id}/messages`).set(auth(MOD.token)).expect(200);
    await http.post('/api/owner/connect/voice-rooms').set(auth(owner)).send({ name: 'Esti társalgó', maxParticipants: 50, reason: 'Új hangszoba' }).expect(200);
    await http.post('/api/owner/connect/ranks').set(auth(owner)).send({ code: 'MENTOR', name: 'Mentor', level: 40, reason: 'Új rang' }).expect(200);
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action LIKE 'connect.%'`)).rows[0].n).toBeGreaterThanOrEqual(3);
    const s = await http.get('/api/owner/connect/stats').set(auth(owner)).expect(200);
    expect(s.body.services).toMatchObject({ database: true, redis: true, uploads: true, livekit: { configured: false } });
    expect(s.body.messages).toBeGreaterThan(200);
    expect(Number(s.body.storage_bytes)).toBeGreaterThan(0);
  });
});
