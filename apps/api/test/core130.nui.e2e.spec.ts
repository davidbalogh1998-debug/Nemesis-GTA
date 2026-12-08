/**
 * CORE 13.0 – Player Experience NUI-adapter (`ui.call`) tesztjei valódi PostgreSQL + Redis + HTTP ellen.
 * A FiveM-szervert itt a teszt helyettesíti (HMAC-aláírt kérések) – ez NEM valódi FiveM-klienses teszt.
 *  - jogosulatlan / ismeretlen NUI-művelet, manipulált paraméter
 *  - manipulált karakterazonosító (a szerver mindig a munkamenet karakterét használja)
 *  - hamis egyenleg-módosítás kísérlete (nincs ilyen művelet; a főkönyv változatlan)
 *  - dupla művelet ugyanazzal az actionId-val (dupla vásárlás / átutalás / tárgymozgatás) → egyszeri hatás, ismételt válasz
 *  - karakterválasztás előtti korlátozás; adminművelet játékosként; tárgyátadás nem közeli játékosnak
 *  - GET kérés nem ír műveletnaplót; munkamenet vége visszavonja a NUI-hozzáférést; IC/OOC: nincs Connect-/OOC-végpont a listán
 */
import request from 'supertest';
import { Client } from 'pg';
import { randomUUID, createHash, createHmac, randomBytes } from 'crypto';
import { freshDb, env, newUser, TEST_DB } from './helpers';

env(); process.env.FIVEM_PREVIEW = 'on';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { UI_OPS, PRE_CHAR_OPS } = require('../src/fivem/ui-ops');

let app: any; let http: any; let pg: Client; let redis: any;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
let key = '', secret = '', srcN = 10;
const fx = (path: string, body: any) => {
  const raw = JSON.stringify({ ...body, _nonce: `n${randomBytes(9).toString('hex')}` }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(secret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
  return http.post(`/api/fivem/v1/${path}`).set('Content-Type', 'application/json').set('X-Bridge-Key', key).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw);
};
type P = { token: string; userId: string; cid: string; uuid: string; sid: string };
const NAMES = ['Ágnes', 'Bence', 'Cecília', 'Dénes'];
let ni = 0;
async function player(select = true): Promise<P> {
  const u: any = await newUser(app);
  const userId = (await http.get('/api/auth/me').set(auth(u.token)).expect(200)).body.id;
  await pg.query(`UPDATE users SET role='PLAYER' WHERE id=$1`, [userId]);
  const token = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: u.name, password: u.password }).expect(200)).body.accessToken;
  const c = await http.post('/api/characters').set(auth(token)).send({ lastName: 'Tizenhárom', firstName: NAMES[ni++ % NAMES.length], birthDate: '1991-03-13', gender: 'NO', address: 'VIII. kerület, Próba utca 13.' });
  if (c.status !== 201) throw new Error(JSON.stringify(c.body));
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  const code = (await http.post('/api/fivem/pair-code').set(auth(token)).expect(200)).body.code;
  const pr = await fx('pair', { identifier: `license:${randomBytes(20).toString('hex')}`, code, src: ++srcN });
  if (pr.status !== 200 || !pr.body.sessionId) throw new Error(JSON.stringify(pr.body));
  if (select) await fx('select', { sessionId: pr.body.sessionId, characterId: c.body.id }).expect(200);
  return { token, userId, cid: c.body.id, uuid, sid: pr.body.sessionId };
}
const ui = (p: P, op: string, extra: any = {}, actionId = `nui-${randomUUID()}`) => fx('action', { sessionId: p.sid, actionId, action: 'ui.call', data: { op, ...extra } });
const total = async () => (await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s;
const charMoney = async (uuid: string) => (await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts WHERE owner_type='CHARACTER' AND owner_id=$1`, [uuid])).rows[0].s;

let A: P, B: P;
beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1');   // a ui.call a saját HTTP-kiszolgálót hívja loopbackon
  http = request(app.getHttpServer());
  const { RedisService } = require('../src/db/redis.service'); redis = app.get(RedisService).client; await redis.flushdb();
  const o = await newUser(app, { name: 'owner130' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner130'`);
  const t = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner130', password: o.password }).expect(200)).body.accessToken;
  await pg.query(`INSERT INTO fivem_dev_db(id, marker, note) VALUES (1, 'NEMESIS-FIVEM-DEV', 'core130 e2e') ON CONFLICT DO NOTHING`);
  const c = (await http.post('/api/owner/economy/bridge/clients').set(auth(t)).send({ name: 'FiveM 13.0', mode: 'FIVEM_DEV', reason: 'CORE 13.0 teszt' }).expect(200)).body;
  key = c.keyId; secret = c.secret;
  A = await player(); B = await player();
}, 120_000);
afterAll(async () => { await pg.end(); await app.close(); });

describe('CORE 13.0 – NUI engedélylista', () => {
  it('ismeretlen / nem engedélyezett felületi művelet elutasítva és megjelölve', async () => {
    const r = await ui(A, 'economy.grant', { body: { amount: '999999999' } });
    expect(r.status).toBe(200); expect(r.body.status).toBe('REJECTED'); expect(r.body.error).toMatch(/^UI_OP_UNKNOWN/);
    expect((await pg.query(`SELECT count(*)::int n FROM fivem_flags WHERE kind='UI_OP_UNKNOWN'`)).rows[0].n).toBeGreaterThanOrEqual(1);
  });
  it('manipulált útvonal-paraméter (path traversal) elutasítva', async () => {
    for (const x of ['../../admin/users', 'a/b', '', 'x'.repeat(65)]) {
      const r = await ui(A, 'phone.thread', { x });
      expect(r.body.status).toBe('REJECTED'); expect(r.body.error).toMatch(/^UI_BAD_PARAM/);
    }
  });
  it('IC/OOC: a listán nincs Connect-, hitelesítési (a saját „me” kivételével), bridge- vagy tulajdonosi pénzügyi végpont', () => {
    for (const [op, o] of Object.entries<any>(UI_OPS)) {
      expect(o.p).not.toMatch(/^\/(connect|bridge|dev)\b/);
      if (op !== 'me') expect(o.p).not.toMatch(/^\/auth\//);
      expect(o.p).not.toMatch(/^\/(owner\/economy|admin\/economy)/);
    }
    expect([...PRE_CHAR_OPS].sort()).toEqual(['char.create', 'char.list', 'me']);
  });
});

describe('CORE 13.0 – karakter és jogosultság', () => {
  it('manipulált karakterazonosító: a szerver mindig a munkamenet saját karakterét használja', async () => {
    const mine = (await http.get(`/api/inventory?characterId=${A.cid}`).set(auth(A.token)).expect(200)).body;
    const r = await ui(A, 'inv.view', { query: { characterId: B.cid, character: B.cid, cid: B.cid } });
    expect(r.body.status).toBe('OK'); expect(r.body.result).toEqual(JSON.parse(JSON.stringify(mine)));
    // a webes API is megtagadja az idegen karaktert – a NUI sem kerülheti meg
    expect((await http.get(`/api/inventory?characterId=${B.cid}`).set(auth(A.token))).status).toBe(403);
    // törzsbeli characterId sem ír felül: a művelet az A karakteren fut (vagy ott utasítják el), B pénze változatlan
    const bBefore = await charMoney(B.uuid);
    await ui(A, 'phone.bank.transfer', { body: { characterId: B.cid, to: A.cid, amount: '1000', idempotencyKey: 'kliens-kulcs-1234' } });
    expect(await charMoney(B.uuid)).toBe(bBefore);
  });
  it('karakterválasztás előtt csak a karakterlista / létrehozás / jogosultság kérhető', async () => {
    const C = await player(false);
    const l = await ui(C, 'char.list'); expect(l.body.status).toBe('OK');
    expect(JSON.stringify(l.body.result)).toContain(C.cid);
    const m = await ui(C, 'me'); expect(m.body.status).toBe('OK');
    const h = await ui(C, 'hud.money'); expect(h.status).toBe(409); expect(h.body.code || h.body.error?.code).toBe('NO_CHARACTER');
  });
  it('adminművelet játékosként: a meglévő végpont jogosultság-ellenőrzése elutasítja', async () => {
    for (const op of ['admin.users', 'admin.dashboard', 'admin.fivem']) {
      const r = await ui(A, op);
      expect(r.body.status).toBe('REJECTED'); expect(r.body.result).toBeNull(); expect(r.body.error).not.toMatch(/^UI_OP_UNKNOWN/);
    }
  });
  it('rendőri MDT szolgálati jog nélkül: elutasítva', async () => {
    const r = await ui(A, 'police.patrol.status', { body: { status: 'AVAILABLE' } });
    expect(r.body.status).toBe('REJECTED');
  });
});

describe('CORE 13.0 – pénz és tárgy: a kliens semmit nem módosíthat közvetlenül', () => {
  it('hamis egyenleg-módosítás: nincs ilyen művelet, a főkönyv összege és a karakter egyenlege változatlan', async () => {
    const t0 = await total(), a0 = await charMoney(A.uuid);
    for (const op of ['bank.set', 'economy.grant', 'admin.grant', 'hud.money.set']) await ui(A, op, { body: { amount: '5000000000', balance: '5000000000' } });
    const r = await ui(A, 'hud.money', { body: { balance: '5000000000' } });
    expect(r.body.status).toBe('OK');
    expect(await total()).toBe(t0); expect(await charMoney(A.uuid)).toBe(a0);
  });
  it('dupla művelet ugyanazzal az actionId-val (dupla átutalás / vásárlás / mozgatás): egyszeri hatás, a második ismételt válasz', async () => {
    const id = `nui-dup-${randomUUID()}`;
    for (const [op, body] of [['phone.bank.transfer', { to: B.cid, amount: '1000', idempotencyKey: 'x-12345678' }], ['market.buy', { idempotencyKey: 'x-12345678' }], ['inv.transfer', { instanceId: randomUUID(), toContainerId: randomUUID(), quantity: 1 }]] as const) {
      const aid = `${id}-${op}`; const a0 = await charMoney(A.uuid);
      const r1 = await ui(A, op, { x: 'NINCS1', body }, aid); const a1 = await charMoney(A.uuid);
      const r2 = await ui(A, op, { x: 'NINCS1', body }, aid); const a2 = await charMoney(A.uuid);
      expect(r1.body.replayed).toBe(false); expect(r2.body.replayed).toBe(true);
      expect(r2.body.status).toBe(r1.body.status); expect(r2.body.error).toBe(r1.body.error);
      expect(a2).toBe(a1); expect(BigInt(a0) - BigInt(a1)).toBeGreaterThanOrEqual(0n);
      expect((await pg.query(`SELECT count(*)::int n FROM fivem_actions WHERE action_id=$1`, [aid])).rows[0].n).toBe(1);
    }
  });
  it('párhuzamos dupla kérés ugyanazzal az actionId-val: pontosan egy végrehajtás', async () => {
    const aid = `nui-par-${randomUUID()}`; const t0 = await total();
    const rs = await Promise.all([1, 2, 3].map(() => ui(A, 'phone.bank.transfer', { body: { to: B.cid, amount: '500', idempotencyKey: 'x-12345678' } }, aid)));
    expect(rs.filter((r) => r.body.replayed === false).length).toBeLessThanOrEqual(1);
    expect((await pg.query(`SELECT count(*)::int n FROM fivem_actions WHERE action_id=$1`, [aid])).rows[0].n).toBe(1);
    expect(await total()).toBe(t0);   // zárt rendszer: átutalás csak átrendez (a díj is főkönyvi számlára megy)
  });
  it('tárgyátadás: csak közeli (≤5 m), aktív játékosnak – a pozíciót a szerver ellenőrzi', async () => {
    // mindketten ugyanazon az érkezési ponton jelentek meg → előbb távolítsuk el B-t (szerveroldali pozíció)
    await pg.query(`UPDATE fivem_sessions SET pos=$2::jsonb, pos_at=now() WHERE id=$1`, [B.sid, JSON.stringify({ x: 900, y: 900, z: 30, h: 0 })]);
    const far = await ui(A, 'inv.give', { body: { to: B.cid, instanceId: randomUUID(), quantity: 1 } });
    expect(far.body.status).toBe('REJECTED'); expect(far.body.error).toMatch(/^TARGET_(NOT_NEAR|REQUIRED)/);
    if (/^TARGET_NOT_NEAR/.test(far.body.error)) {
      const pos = JSON.stringify({ x: 100, y: 200, z: 30, h: 0 }), pos2 = JSON.stringify({ x: 103, y: 200, z: 30, h: 0 });
      await pg.query(`UPDATE fivem_sessions SET pos=$2::jsonb, pos_at=now() WHERE id=$1`, [A.sid, pos]);
      await pg.query(`UPDATE fivem_sessions SET pos=$2::jsonb, pos_at=now() WHERE id=$1`, [B.sid, pos2]);
      const near = await ui(A, 'inv.give', { body: { to: B.cid, instanceId: randomUUID(), quantity: 1 } });
      expect(near.body.error || '').not.toMatch(/^TARGET_NOT_NEAR/);   // a közelség rendben; a nem létező tárgyat már a meglévő végpont utasítja el
      expect(near.body.status).toBe('REJECTED');
      await pg.query(`UPDATE fivem_sessions SET pos_at=now() - interval '2 minutes' WHERE id=$1`, [B.sid]);   // elavult pozíció
      expect((await ui(A, 'inv.give', { body: { to: B.cid, instanceId: randomUUID(), quantity: 1 } })).body.error).toMatch(/^TARGET_NOT_NEAR/);
    }
    expect((await ui(A, 'inv.give', { body: { to: A.cid, instanceId: randomUUID(), quantity: 1 } })).body.error).toMatch(/^TARGET_SELF/);
  });
});

describe('CORE 13.0 – napló, munkamenet, terhelés', () => {
  it('GET felületi kérés nem ír műveletnaplót; írási kérés igen', async () => {
    const g = `nui-get-${randomUUID()}`; await ui(A, 'hud.vitals', {}, g);
    expect((await pg.query(`SELECT count(*)::int n FROM fivem_actions WHERE action_id=$1`, [g])).rows[0].n).toBe(0);
    const w = `nui-post-${randomUUID()}`; await ui(A, 'work.shift.end', { body: {} }, w);
    expect((await pg.query(`SELECT count(*)::int n FROM fivem_actions WHERE action_id=$1`, [w])).rows[0].n).toBe(1);
  });
  it('felületi kéréskorlát munkamenetenként (túl sok kérés → UI_RATE)', async () => {
    await redis.del(`rl:fx:ui:${A.sid}`);
    const { config } = require('../src/config/config'); config.rateLimit = true;   // a tesztkörnyezet alapból kikapcsolja (RATE_LIMIT=off)
    const t0 = Date.now();
    const rs = await Promise.all(Array.from({ length: 48 }, (_, i) => ui(A, ['hud.vitals', 'phone.home', 'hud.money', 'hud.work'][i % 4])));
    config.rateLimit = false;
    expect(rs.some((r) => /^UI_RATE/.test(r.body.error || ''))).toBe(true);
    // a párhuzamos, ugyanarra a karakterre érkező olvasások nem merítik ki a DB-kapcsolatkészletet (CORE 13.0 javítás: life.core.online tranzakción belül)
    expect(Date.now() - t0).toBeLessThan(8000);
    expect(rs.filter((r) => r.body.status === 'OK').length).toBeGreaterThanOrEqual(30);
    await new Promise((r) => setTimeout(r, 5200));
  }, 30_000);
  it('munkamenet vége: a NUI-hoz kiadott API-munkamenet visszavonva; újabb kérés elutasítva', async () => {
    const D = await player();
    expect((await ui(D, 'hud.vitals')).body.status).toBe('OK');
    const nuiSid = await redis.get(`fx:nuisess:${D.sid}`); expect(nuiSid).toBeTruthy();
    await fx('end', { sessionId: D.sid, reason: 'QUIT' }).expect(200);
    expect((await pg.query(`SELECT revoke_reason FROM sessions WHERE id=$1`, [nuiSid])).rows[0].revoke_reason).toBe('FIVEM_END');
    const r = await ui(D, 'hud.vitals'); expect(r.status).toBe(403); expect(r.body.code || r.body.error?.code).toBe('SESSION_ENDED');
  });
  it('idegen FiveM-munkamenet-azonosítóval nem kérhető felületi adat', async () => {
    const r = await fx('action', { sessionId: randomUUID(), actionId: `nui-${randomUUID()}`, action: 'ui.call', data: { op: 'hud.money' } });
    expect(r.status).toBe(403);
  });
  it('felületi teljesítmény: 30 egymást követő olvasási kérés átlaga < 150 ms (helyi gép, tájékoztató)', async () => {
    await new Promise((r) => setTimeout(r, 5200));
    const t0 = Date.now(); for (let i = 0; i < 30; i++) expect((await ui(A, 'hud.money')).body.status).toBe('OK');
    const avg = (Date.now() - t0) / 30; console.log(`ui.call hud.money átlag: ${avg.toFixed(1)} ms`); expect(avg).toBeLessThan(150);
  }, 30_000);
});
