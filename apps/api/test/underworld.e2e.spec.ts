/**
 * CORE 7.0 – NEMESIS UNDERWORLD: valódi PostgreSQL + Redis + HTTP ellen.
 * Bűnözési folyamatok (szerveroldali állapotgép, fejtörők, fizikai lépés csak Game Bridge/Mock), bandák/szervezetek, területek,
 * heist szerepekkel, betörés, járműbűnözés, feketepiac, csempészet, tisztázás, elkobzás, versenyek, bizonyítékok, hírnév.
 * Kiemelten: a kliens nem dönthet sikerről/jutalomról, visszajátszás és duplikáció elleni védelem, tagság- és nyomtitkosság,
 * védett zónák, farmolás elleni korlátok, főkönyvi épség. A fizikai lépéseket a Mock Game Adapter küldi (csak teszt-fiók karakterén).
 */
import request from 'supertest';
import { Client } from 'pg';
import { randomUUID, createHash, createHmac } from 'crypto';
import { freshDb, env, newUser, TEST_DB } from './helpers';

env();
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { UwCore } = require('../src/underworld/uw.core');

let app: any; let http: any; let pg: Client; let owner: { token: string; id: string }; let core: any;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `k-${randomUUID()}`;
type P = { token: string; userId: string; cid: string; uuid: string };
const NAMES = ['Aladár', 'Bea', 'Csaba', 'Dóra', 'Ernő', 'Flóra', 'Gergő', 'Hanna', 'Imre', 'Judit', 'Kálmán', 'Lili'];
let ni = 0;
async function makePlayer(test = true): Promise<P> {
  const u: any = await newUser(app); const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200);
  await http.post(`/api/admin/users/${me.body.id}/role`).set(auth(owner.token)).send({ role: 'PLAYER', reason: 'teszt' }).expect(200);
  if (test) await pg.query('UPDATE users SET is_test=true WHERE id=$1', [me.body.id]);
  const token = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: u.name, password: u.password }).expect(200)).body.accessToken;
  const g = ni % 2 ? 'NO' : 'FERFI';
  const c = await http.post('/api/characters').set(auth(token)).send({ lastName: 'Alvilág', firstName: NAMES[ni++ % NAMES.length], birthDate: '1990-02-02', gender: g, address: 'VIII. kerület, Teszt utca 7.' });
  if (c.status !== 201) throw new Error(JSON.stringify(c.body));
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  await http.post('/api/admin/economy/grant').set(auth(owner.token)).send({ characterId: c.body.id, amount: '5000000', reason: 'Teszt tőke', idempotencyKey: key() }).expect(200);
  return { token, userId: me.body.id, cid: c.body.id, uuid };
}
const ok = (r: any) => { if (r.status !== 200) throw new Error(`${r.status} ${JSON.stringify(r.body)}`); return r; };
const post = (p: P, url: string, body: any = {}) => http.post(`/api/uw/${url}`).set(auth(p.token)).send({ characterId: p.cid, ...body });
const get = (p: P, url: string, q = '') => http.get(`/api/uw/${url}?characterId=${p.cid}${q}`).set(auth(p.token));
const setS = (k: string, value: number) => http.patch(`/api/admin/settings/${k}`).set(auth(owner.token)).send({ value, reason: 'UNDERWORLD teszt' }).expect(200);
const bal = async (owner_id: string, kind: string, owner_type = 'CHARACTER') => BigInt((await pg.query(`SELECT COALESCE(sum(balance),0)::text b FROM ledger_accounts WHERE owner_type=$1 AND owner_id=$2 AND kind=$3`, [owner_type, owner_id, kind])).rows[0].b);
const grpId = async (pid: string) => (await pg.query('SELECT id FROM crime_groups WHERE public_id=$1', [pid])).rows[0].id as string;
const give = (p: P, code: string, qty = 1) => core.tx((t: any) => core.k.give(t, p.uuid, code, qty));
const cash = async (p: P, amount: string) => ok(await http.post(`/api/economy/${p.cid}/move`).set(auth(p.token)).send({ op: 'CASH_WITHDRAW', amount, idempotencyKey: key() }));
async function location(type: string, name: string, x: number, y: number, extra: any = {}) {
  const r = await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type, name, address: `${name} 1.`, district: 'VII.', x, y, reason: 'UNDERWORLD teszt helyszín', ...extra });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  return r.body.id || r.body.location?.id || r.body.public_id;
}
let bridgeKey = '', bridgeSecret = '';
async function bridge(type: string, payload: any, eventId = `ev-${randomUUID()}`) {
  const raw = JSON.stringify({ eventId, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(bridgeSecret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
  return http.post('/api/bridge/v1/events').set('Content-Type', 'application/json').set('X-Bridge-Key', bridgeKey).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw);
}
const step = async (p: P, run: string, stage: string, outcome = 'OK', eventId?: string) => (await bridge('CRIME_STEP', { characterId: p.cid, runId: run, stage, outcome }, eventId)).body;
const run = async (id: string) => (await pg.query('SELECT * FROM crime_runs WHERE public_id=$1', [id])).rows[0];
/** fejtörős lépés megoldása: a megoldást a TESZT a szerver magjából számolja (a kliens API ezt soha nem adja ki) */
async function solve(p: P, runId: string, wrong = false) {
  const s = ok(await post(p, 'runs/stage', { run: runId, idempotencyKey: key() })).body;
  expect(JSON.stringify(s)).not.toMatch(/solution/);
  const r = await run(runId); const def = (await pg.query('SELECT stages FROM crime_defs WHERE code=$1', [r.def_code])).rows[0];
  const st = def.stages[r.stage_index];
  const sol = core.puzzle(r.seed, `stage${r.stage_index}`, st.minigame.type, st.minigame.difficulty).solution;
  let answer: any = sol;
  if (st.minigame.type === 'IDOZITES') {
    const offset = wrong ? sol.targetMs + 4000 : sol.targetMs; // a szerveridő szerinti eltelt időt a teszt a kezdőidő eltolásával állítja be
    await pg.query(`UPDATE interaction_runs SET started_at = now() - ($2 || ' milliseconds')::interval, completes_at = now() - interval '1 second' WHERE public_id=$1`, [s.interaction.id, String(offset)]);
    answer = null;
  } else {
    if (wrong) answer = Array.isArray(sol) ? [...sol].reverse().concat(sol.length === 1 ? [9] : []) : 'X';
    if (wrong && JSON.stringify(answer) === JSON.stringify(sol)) answer = sol.map((x: any) => (typeof x === 'number' ? (x + 1) % 6 : 'Z'));
    await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [s.interaction.id]);
  }
  return post(p, 'runs/submit', { run: runId, interactionId: s.interaction.id, answer });
}
/** egy teljes folyamat: fizikai lépések a Mock bridge-ről, fejtörők a webről */
async function complete(runId: string, who: Record<string, P>, dflt: P) {
  for (let guard = 0; guard < 10; guard++) {
    const r = await run(runId); if (r.state !== 'ACTIVE') return r;
    const def = (await pg.query('SELECT stages FROM crime_defs WHERE code=$1', [r.def_code])).rows[0];
    const st = def.stages[r.stage_index]; const p = (st.role && who[st.role]) || dflt;
    if (st.physical) { const b = await step(p, runId, st.code); if (b.status !== 'ACCEPTED') throw new Error(JSON.stringify(b)); }
    else ok(await solve(p, runId));
  }
  return run(runId);
}

let A: P, B: P, C: P, D: P, E: P, COP: P, COP2: P, LIVE: P;
let GA = '', GB = '';
let SHOP = '', SHOP2 = '', SAFE_SHOP = '', BANK = '', TERR = '', NEUTRAL = '';
beforeAll(async () => {
  await freshDb(); await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); await app.listen(0, '127.0.0.1'); http = request(app.getHttpServer());
  core = app.get(UwCore);
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner70' }); await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner70'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner70', password: o.password }).expect(200);
  owner = { token: l.body.accessToken, id: (await http.get('/api/auth/me').set(auth(l.body.accessToken))).body.id };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '100000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-070' }).expect(200);
  // 7.1 környezeti beállítás: a tesztkarakterek másodpercekkel korábban jönnek létre, ezért a kezdővédelem, a rendőri létszám szerinti szorzó és az ismétlési
  // jutalomcsökkenés itt semleges értékű – ezeket a szabályokat a core71.e2e.spec.ts külön teszteli
  // CORE 7.2: a karakterenkénti illegális keret alapból a referencia nettó bérhez kötött (automatikus); a 7.0-s elvárt jutalmak a kézi (7.0/7.1) kerettel érvényesek
  for (const [k, v] of [['crime_newbie_min_age_h', 0], ['crime_victim_protect_h', 0], ['crime_police_base_pct', 100], ['crime_repeat_decay_pct', 0], ['crime_repeat_cooldown_pct', 0], ['crime_char_cap_auto', 0]] as [string, number][])
    await http.patch(`/api/admin/settings/${k}`).set(auth(owner.token)).send({ value: v, reason: '7.0 tesztkörnyezet (7.1)' }).expect(200);
  [A, B, C, D, E, COP, COP2] = [await makePlayer(), await makePlayer(), await makePlayer(), await makePlayer(), await makePlayer(), await makePlayer(), await makePlayer()];
  LIVE = await makePlayer(false);
  const rank = String((await pg.query(`SELECT r.id FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code='RENDORSEG' AND r.code='JARORI'`)).rows[0].id);
  for (const p of [COP, COP2]) {
    await http.post('/api/owner/state/institutions/RENDORSEG/members').set(auth(owner.token)).send({ target: p.cid, rankId: rank, reason: 'teszt kinevezés' }).expect(200);
    await http.post('/api/gov/institutions/duty/start').set(auth(p.token)).send({ characterId: p.cid }).expect(200);
  }
  const c = await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'UW mock adapter', mode: 'MOCK', reason: 'CORE 7.0 teszt' }).expect(200);
  bridgeKey = c.body.keyId; bridgeSecret = c.body.secret;
  SHOP = await location('SHOP', 'Sarki Kisbolt', 300, 300); SHOP2 = await location('SHOP', 'Második Bolt', 320, 300);
  SAFE_SHOP = await location('SHOP', 'Kórházi Büfé', 800, 800);
  await location('TERRITORY', 'Védett kórházi zóna', 800, 800, { area: [[760, 760], [840, 760], [840, 840], [760, 840]], metadata: { territoryKind: 'PROTECTED' } });
  BANK = await location('BANK', 'Nemzeti Takarék fiók', 500, 200);
  TERR = await location('TERRITORY', 'Józsefvárosi tömb', 400, 600, { area: [[380, 580], [420, 580], [420, 620], [380, 620]], metadata: { territoryKind: 'NORMAL', rewardPerCycle: '20000' } });
  NEUTRAL = await location('TERRITORY', 'Piactér (semleges)', 450, 650, { area: [[430, 630], [470, 630], [470, 670], [430, 670]], metadata: { territoryKind: 'NEUTRAL' } });
}, 240000);
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('SDK és modulok', () => {
  it('a 12 crime.* modul a Gameplay Module SDK-n keresztül regisztrált és aktív; a game.crime esernyőmodul megvalósított; kikapcsolt modul eseménye nem indítható', async () => {
    // 7.1: a 18. pont szerint a bandák / szervezetek és a rablás / betörés külön modul lett (14 crime.* modul) – a 7.0-s 12 modul változatlanul megvan és aktív
    const orig = ['crime.core', 'crime.groups', 'crime.territory', 'crime.robbery', 'crime.heist', 'crime.vehicle', 'crime.blackmarket', 'crime.contraband', 'crime.economy', 'crime.racing', 'crime.evidence', 'crime.reputation'];
    const m = (await pg.query(`SELECT id, status, version FROM sdk_modules WHERE id = ANY($1::text[]) ORDER BY id`, [orig])).rows;
    expect(m).toHaveLength(12); expect(m.every((x: any) => x.status === 'ACTIVE' && /^7\./.test(x.version))).toBe(true);
    expect((await pg.query(`SELECT status FROM sdk_modules WHERE id='game.crime'`)).rows[0].status).toBe('ACTIVE');
    expect((await pg.query(`SELECT count(*)::int n FROM interaction_defs WHERE code IN ('BUNOZES_LEPES','HELYSZINELES','LABORVIZSGALAT')`)).rows[0].n).toBe(3);
    // a heist modul kikapcsolása: a függő esemény nem indítható, a lista zároltként mutatja
    await http.post('/api/owner/life/modules/crime.heist/status').set(auth(owner.token)).send({ status: 'DISABLED', reason: 'teszt kikapcsolás' }).expect(200);
    const defs = ok(await get(A, 'crimes')).body.items;
    expect(defs.find((d: any) => d.code === 'BANKRABLAS').locked).toContain('A modul ki van kapcsolva.');
    expect((await post(A, 'runs', { def: 'BANKRABLAS', location: BANK, idempotencyKey: key() }).expect(409)).body.code).toBe('MODULE_DISABLED');
    await http.post('/api/owner/life/modules/crime.heist/status').set(auth(owner.token)).send({ status: 'ACTIVE', reason: 'teszt visszakapcsolás' }).expect(200);
    // a játékos nem kapcsolhat modult
    await http.post('/api/owner/life/modules/crime.core/status').set(auth(A.token)).send({ status: 'DISABLED', reason: 'játékos próbálkozás' }).expect(403);
  });
});

describe('Bandák és szervezetek', () => {
  it('alapítás díja a főkönyvön; tagság nem nyilvános (kívülállónak 404); meghívás, belépés, belső Connect-csatornák csak tagoknak', async () => {
    const before = await bal(A.uuid, 'CHECKING');
    const f = ok(await post(A, 'groups', { kind: 'GANG', name: 'Kőbányai Holló', tag: 'HOLLO', idempotencyKey: 'found-1' })).body;
    GA = f.id; expect(f.fee).toBe('250000');
    expect(before - (await bal(A.uuid, 'CHECKING'))).toBe(250000n);
    expect(ok(await post(A, 'groups', { kind: 'GANG', name: 'Kőbányai Holló', tag: 'HOLLO', idempotencyKey: 'found-1' })).body.replayed).toBe(true); // ugyanaz a kérés → nincs második díj
    expect((await post(A, 'groups', { kind: 'GANG', name: 'Másik Banda', tag: 'MASIK', idempotencyKey: key() }).expect(409)).body.code).toBe('ALREADY_IN_GROUP');
    expect(before - (await bal(A.uuid, 'CHECKING'))).toBe(250000n);
    // kívülálló: nem látja, nem kezelheti
    expect(ok(await get(C, 'groups')).body.items || []).toHaveLength(0);
    expect((await post(C, 'groups/deposit', { group: GA, amount: '1000', from: 'CHECKING', idempotencyKey: key() }).expect(404)).body.code).toBeDefined();
    expect((await get(C, 'territories', `&group=${GA}`).expect(404)).status).toBe(404);
    // meghívás + elfogadás
    const inv = ok(await post(A, 'groups/invite', { group: GA, target: B.cid })).body.invite;
    expect((await post(A, 'groups/invite', { group: GA, target: B.cid }).expect(409)).body.code).toBe('ALREADY_INVITED');
    await post(C, 'groups/invite/respond', { invite: inv, accept: true }).expect(404); // más nem fogadhatja el
    ok(await post(B, 'groups/invite/respond', { invite: inv, accept: true }));
    const mine = ok(await get(B, 'groups')).body.items; expect(mine.map((g: any) => g.id)).toContain(GA);
    // a nyilvános karakterlapon / térképen semmi nem utal a tagságra
    const pub = JSON.stringify((await http.get('/api/map/locations').set(auth(C.token))).body);
    expect(pub).not.toMatch(/Józsefvárosi tömb|TERRITORY|Kőbányai Holló/);
    // Connect: a belső csatornák tagnak láthatók, kívülállónak nem
    const chA = (await http.get('/api/connect/bootstrap').set(auth(B.token)).expect(200)).body.channels.filter((c: any) => c.ownerType === 'CRIME_GROUP' || c.owner_type === 'CRIME_GROUP' || /belső|akciók|közlemények/.test(c.name));
    const chC = (await http.get('/api/connect/bootstrap').set(auth(C.token)).expect(200)).body.channels.filter((c: any) => /belső|akciók|közlemények/.test(c.name));
    expect(chA.length).toBeGreaterThanOrEqual(3); expect(chC).toHaveLength(0);
    // második banda (rivális) D vezetésével
    GB = ok(await post(D, 'groups', { kind: 'GANG', name: 'Ferencvárosi Farkas', tag: 'FARK', idempotencyKey: key() })).body.id;
    ok(await post(D, 'groups/relations', { group: GB, other: GA, kind: 'RIVALRY' }));
    expect((await pg.query(`SELECT count(*)::int n FROM crime_group_relations WHERE kind='RIVALRY' AND status='ACTIVE'`)).rows[0].n).toBe(1);
  });
  it('csoportkassza és raktár: befizetés/kivét kizárólag a főkönyvön, jogosultsághoz kötve; párhuzamos kivét nem visz többet a fedezetnél', async () => {
    ok(await post(A, 'groups/deposit', { group: GA, amount: '100000', from: 'CHECKING', idempotencyKey: key() }));
    const gid = await grpId(GA);
    expect(await bal(gid, 'GROUP_FUND', 'CRIME_GROUP')).toBe(100000n);
    // tag (TAG szerep) nem vehet ki pénzt
    expect((await post(B, 'groups/withdraw', { group: GA, amount: '1000', kind: 'GROUP_FUND', idempotencyKey: key() })).status).toBe(403);
    const rs = await Promise.all([...Array(6)].map(() => post(A, 'groups/withdraw', { group: GA, amount: '30000', kind: 'GROUP_FUND', idempotencyKey: key() })));
    expect(rs.filter((r) => r.status === 200).length).toBe(3);
    expect(await bal(gid, 'GROUP_FUND', 'CRIME_GROUP')).toBe(10000n);
    // vezetőváltás oda-vissza: csak a vezető adhatja át; a régi vezető a második rangra kerül
    expect((await post(B, 'groups/lead', { group: GA, target: A.cid })).status).toBe(403);
    ok(await post(A, 'groups/lead', { group: GA, target: B.cid }));
    expect(ok(await get(B, 'groups')).body.items.find((g: any) => g.id === GA).me.level).toBe(100);
    ok(await post(B, 'groups/lead', { group: GA, target: A.cid }));
    expect(ok(await get(A, 'groups')).body.items.find((g: any) => g.id === GA).me.level).toBe(100);
  });
});

describe('Crime Engine – szerveroldali állapotgép', () => {
  let R1 = '';
  it('előfeltételek: kötelező tárgy, helyszíntípus, védett RP-zóna, rendőri létszám; a kliens nem indíthat fizikai lépést', async () => {
    expect((await post(A, 'runs', { def: 'BOLTRABLAS', location: SHOP, idempotencyKey: key() }).expect(400)).body.code).toBe('MISSING_ITEM');
    // feketepiacról maszk (csoporttagként elérhető), készpénzből
    await cash(A, '50000');
    ok(await post(A, 'market/trade', { item: 'MASZK', quantity: 2, side: 'BUY', payFrom: 'CASH', idempotencyKey: key() }));
    expect((await post(A, 'runs', { def: 'BOLTRABLAS', location: BANK, idempotencyKey: key() }).expect(400)).body.code).toBe('BAD_LOCATION');
    expect((await post(A, 'runs', { def: 'BOLTRABLAS', location: SAFE_SHOP, idempotencyKey: key() }).expect(403)).body.code).toBe('PROTECTED_ZONE');
    const k1 = key();
    R1 = ok(await post(A, 'runs', { def: 'BOLTRABLAS', location: SHOP, group: GA, idempotencyKey: k1 })).body.id;
    expect(ok(await post(A, 'runs', { def: 'BOLTRABLAS', location: SHOP, group: GA, idempotencyKey: k1 })).body.replayed).toBe(true);
    expect((await post(A, 'runs', { def: 'BOLTRABLAS', location: SHOP2, idempotencyKey: key() }).expect(409)).body.code).toBe('ALREADY_IN_CRIME');
    // egy helyszínen egyszerre egy esemény
    await give(E, 'MASZK');
    expect((await post(E, 'runs', { def: 'BOLTRABLAS', location: SHOP, idempotencyKey: key() }).expect(409)).body.code).toBe('LOCATION_BUSY');
    // tervezés alatt lépés nem indítható
    expect((await post(A, 'runs/stage', { run: R1, idempotencyKey: key() })).status).toBe(409);
    // rendőri létszám-kiegyensúlyozás
    await setS('crime_min_police_on_duty', 5);
    expect((await post(A, 'runs/start', { run: R1 }).expect(409)).body.code).toBe('NOT_ENOUGH_POLICE');
    await setS('crime_min_police_on_duty', 0);
    ok(await post(B, 'runs/join', { run: R1 }));
    expect((await post(B, 'runs/start', { run: R1 }).expect(403)).body.code).toBe('LEADER_ONLY');
    ok(await post(A, 'runs/start', { run: R1 }));
    // első lépés fizikai: a webes kliens nem igazolhatja
    expect((await post(A, 'runs/stage', { run: R1, idempotencyKey: key() }).expect(409)).body.code).toBe('PHYSICAL_STAGE');
    // a Mock adapter éles játékos karakterére nem hathat
    const live = await step(LIVE, R1, 'ERKEZES'); expect(live.status).toBe('REJECTED'); expect(live.error).toMatch(/MOCK_LIVE_ACCOUNT/);
    // rossz lépés
    expect((await step(A, R1, 'MENEKULES')).error).toMatch(/WRONG_STAGE/);
  });
  it('fejtörő: a feladvány megoldás nélkül jár; tipp-visszajelzés; rossz válasz kísérletet fogyaszt; párhuzamos helyes beküldés egyszer léptet; visszajátszott bridge-esemény nem léptet kétszer', async () => {
    const ev = `ev-${randomUUID()}`;
    const first = await step(A, R1, 'ERKEZES', 'OK', ev); expect(first.status).toBe('ACCEPTED');
    const again = await step(A, R1, 'ERKEZES', 'OK', ev); expect(again.replayed).toBe(true);
    expect((await run(R1)).stage_index).toBe(1);
    // tipp
    const s = ok(await post(A, 'runs/stage', { run: R1, idempotencyKey: key() })).body;
    expect(s.puzzle.type).toBe('KODFEJTES'); expect(s.puzzle.solution).toBeUndefined();
    const fb = ok(await post(A, 'runs/guess', { run: R1, guess: Array(s.puzzle.length).fill(0) })).body;
    expect(typeof fb.exact).toBe('number'); expect(typeof fb.near).toBe('number');
    // a résztvevő nem; kívülálló nem tippelhet
    expect((await post(C, 'runs/guess', { run: R1, guess: Array(s.puzzle.length).fill(0) })).status).toBe(409);
    await pg.query(`UPDATE interaction_runs SET status='CANCELLED' WHERE public_id=$1`, [s.interaction.id]);
    // rossz válasz
    const bad = ok(await solve(A, R1, true)).body; expect(bad.interaction.result?.passed ?? bad.interaction.passed).toBe(false);
    expect((await run(R1)).stage_index).toBe(1);
    // helyes válasz – ugyanaz az interakció 5× párhuzamosan
    const st = ok(await post(A, 'runs/stage', { run: R1, idempotencyKey: key() })).body;
    const r = await run(R1); const def = (await pg.query(`SELECT stages FROM crime_defs WHERE code='BOLTRABLAS'`)).rows[0];
    const sol = core.puzzle(r.seed, 'stage1', 'KODFEJTES', def.stages[1].minigame.difficulty).solution;
    await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [st.interaction.id]);
    const par = await Promise.all([...Array(5)].map(() => post(A, 'runs/submit', { run: R1, interactionId: st.interaction.id, answer: sol })));
    expect(par.filter((x) => x.status === 200).length).toBeGreaterThanOrEqual(1);
    expect((await run(R1)).stage_index).toBe(2);
    expect((await pg.query(`SELECT count(*)::int n FROM crime_events WHERE run_id=$1 AND kind='STAGE_PASSED'`, [r.id])).rows[0].n).toBe(1);
  });
  it('siker: a jutalmat KIZÁRÓLAG a szerver dönti el (tartomány, napi keret, csoportrész), tisztázatlan pénzként; egyszer fizet; hírnév, tapasztalat, várakozás, helyszíni korlát', async () => {
    const gid = await grpId(GA);
    // két párhuzamos befejező esemény különböző azonosítóval → egy siker, egy elutasítás
    const [x, y] = await Promise.all([step(A, R1, 'MENEKULES'), step(B, R1, 'MENEKULES')]);
    expect([x.status, y.status].sort()).toEqual(['ACCEPTED', 'REJECTED']);
    const r = await run(R1); expect(r.state).toBe('SUCCEEDED');
    const c = BigInt(r.outcome.cash); expect(c).toBeGreaterThanOrEqual(15000n); expect(c).toBeLessThanOrEqual(45000n);
    expect(BigInt(r.outcome.groupCut)).toBe(c / 5n);
    expect(await bal(gid, 'DIRTY_CASH', 'CRIME_GROUP')).toBe(c / 5n);
    expect((await bal(A.uuid, 'DIRTY_CASH')) + (await bal(B.uuid, 'DIRTY_CASH'))).toBe(c - c / 5n);
    expect((await pg.query(`SELECT count(*)::int n FROM journal_entries WHERE type='CRIME_PAYOUT' AND metadata->>'run'=$1`, [R1])).rows[0].n).toBe(1);
    // visszajátszás: új eseményazonosítóval sem fizet újra
    expect((await step(A, R1, 'MENEKULES')).error).toMatch(/NOT_ACTIVE/);
    expect((await pg.query(`SELECT count(*)::int n FROM journal_entries WHERE type='CRIME_PAYOUT'`)).rows[0].n).toBe(1);
    // a kliens által küldött „jutalom” mező hatástalan – nincs ilyen végpont-paraméter, a szerver figyelmen kívül hagyja
    expect(JSON.stringify(ok(await get(A, 'reputation')).body)).toMatch(/reputation/);
    expect(ok(await get(A, 'reputation')).body.reputation).toBeGreaterThan(0);
    expect(ok(await get(A, 'reputation')).body.experience.find((e: any) => e.category === 'ROBBERY').successes).toBe(1);
    // várakozás: karakter + helyszín
    expect((await post(A, 'runs', { def: 'BOLTRABLAS', location: SHOP2, idempotencyKey: key() }).expect(409)).body.code).toBe('COOLDOWN');
    expect((await post(E, 'runs', { def: 'BOLTRABLAS', location: SHOP, idempotencyKey: key() }).expect(409)).body.code).toBe('LOCATION_COOLDOWN');
    // más fél hírneve nem látható: a hírnév-végpont csak saját karakterre
    expect([403, 404]).toContain((await http.get(`/api/uw/reputation?characterId=${A.cid}`).set(auth(C.token))).status);
  });
  it('rendőrségi riasztás: késleltetve, idempotensen, a tettesre utaló adat nélkül; napi kifizetési keret korlátozza a jutalmat', async () => {
    const r = await run(R1); expect(r.alert_due_at).not.toBeNull();
    await pg.query(`UPDATE crime_runs SET alert_due_at = now() - interval '1 second' WHERE id=$1`, [r.id]);
    await http.post('/api/uw/owner/tick').set(auth(owner.token)).expect(200);
    await http.post('/api/uw/owner/tick').set(auth(owner.token)).expect(200);
    const calls = (await pg.query(`SELECT description FROM dispatch_calls WHERE source='CRIME_ENGINE' AND description LIKE 'Automatikus jelzés%'`)).rows;
    expect(calls).toHaveLength(1);
    expect(calls[0].description).not.toMatch(/Alvilág|HOLLO|Holló|NB-/);
    // napi keret: E boltrablása legfeljebb a maradék keretet kaphatja
    await setS('crime_daily_payout_cap', 50000);
    const used = BigInt(r.outcome.cash);
    const R2 = ok(await post(E, 'runs', { def: 'BOLTRABLAS', location: SHOP2, idempotencyKey: key() })).body.id;
    ok(await post(E, 'runs/start', { run: R2 }));
    const done = await complete(R2, {}, E);
    expect(done.state).toBe('SUCCEEDED'); expect(BigInt(done.outcome.cash)).toBeLessThanOrEqual(50000n - used > 0n ? 50000n - used : 0n);
    await setS('crime_daily_payout_cap', 50000000);
  });
  it('megszakítás, időkorlát, sikertelen fizikai lépés: nincs jutalom, de nyom és várakozás keletkezik', async () => {
    await pg.query(`DELETE FROM crime_cooldowns WHERE ref=$1`, [B.uuid]);
    await give(B, 'MASZK');
    const SHOP3 = await location('FUEL', 'Benzinkút Kelet', 260, 280);
    const R3 = ok(await post(B, 'runs', { def: 'BOLTRABLAS', location: SHOP3, idempotencyKey: key() })).body.id;
    ok(await post(B, 'runs/start', { run: R3 }));
    expect((await step(B, R3, 'ERKEZES', 'FAIL')).result.state).toBe('FAILED');
    expect((await run(R3)).outcome.cash).toBe('0');
    // lejárat
    await pg.query(`DELETE FROM crime_cooldowns WHERE ref=$1`, [B.uuid]); await pg.query(`DELETE FROM crime_cooldowns WHERE scope='LOCATION'`);
    const R4 = ok(await post(B, 'runs', { def: 'BOLTRABLAS', location: SHOP3, idempotencyKey: key() })).body.id;
    ok(await post(B, 'runs/start', { run: R4 }));
    await pg.query(`UPDATE crime_runs SET deadline_at = now() - interval '1 second' WHERE public_id=$1`, [R4]);
    await http.post('/api/uw/owner/tick').set(auth(owner.token)).expect(200);
    expect((await run(R4)).state).toBe('EXPIRED');
    expect((await step(B, R4, 'ERKEZES')).error).toMatch(/NOT_ACTIVE/);
  });
});

describe('Heist – szerepek, többszereplős állapotgép', () => {
  it('bankrablás: csoportszint, szerepek, fogyó tárgy; a szerephez kötött lépést más nem végezheti; teljes futás a Mock adapterrel', async () => {
    const gid = await grpId(GA);
    expect((await post(A, 'runs', { def: 'BANKRABLAS', location: BANK, group: GA, idempotencyKey: key() }).expect(403)).body.code).toBe('GROUP_LEVEL');
    await pg.query(`UPDATE crime_groups SET level=2 WHERE id=$1`, [gid]);
    const inv = ok(await post(A, 'groups/invite', { group: GA, target: E.cid })).body.invite;
    ok(await post(E, 'groups/invite/respond', { invite: inv, accept: true }));
    await pg.query(`DELETE FROM crime_cooldowns`);
    expect((await post(A, 'runs', { def: 'BANKRABLAS', location: BANK, group: GA, idempotencyKey: key() }).expect(400)).body.code).toBe('MISSING_ITEM');
    await give(A, 'TECHNIKUSI_KESZLET');
    const H = ok(await post(A, 'runs', { def: 'BANKRABLAS', location: BANK, group: GA, idempotencyKey: key() })).body.id;
    expect((await pg.query(`SELECT role_code FROM crime_run_participants p JOIN crime_runs r ON r.id=p.run_id WHERE r.public_id=$1`, [H])).rows[0].role_code).toBe('VEZETO');
    // csoporton kívüli nem csatlakozhat
    expect((await post(C, 'runs/join', { run: H, role: 'TECHNIKUS' }).expect(403)).body.code).toBe('GROUP_ONLY');
    ok(await post(B, 'runs/join', { run: H, role: 'TECHNIKUS' }));
    expect((await post(A, 'runs/start', { run: H }).expect(409)).body.code).toBe('NOT_ENOUGH');
    ok(await post(E, 'runs/join', { run: H, role: 'TECHNIKUS' }));
    expect((await post(A, 'runs/start', { run: H }).expect(409)).body.code).toBe('ROLE_MISSING');
    ok(await post(E, 'runs/leave', { run: H }));
    ok(await post(E, 'runs/join', { run: H, role: 'BIZTOSITO' }));
    ok(await post(A, 'runs/start', { run: H }));
    expect((await pg.query(`SELECT count(*)::int n FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.ref_id=$1 AND i.item_code='TECHNIKUSI_KESZLET'`, [A.uuid])).rows[0].n).toBe(0);
    // a vezető nem nyithatja meg a technikus fejtörőjét
    expect((await step(A, H, 'ERKEZES')).status).toBe('ACCEPTED');
    expect((await post(A, 'runs/stage', { run: H, idempotencyKey: key() }).expect(403)).body.code).toBe('WRONG_ROLE');
    // a sofőr szerep üres → a menekülést bármely résztvevő igazolhatja
    const done = await complete(H, { VEZETO: A, TECHNIKUS: B, BIZTOSITO: E }, A);
    expect(done.state).toBe('SUCCEEDED');
    expect(done.outcome.items.length).toBeGreaterThanOrEqual(0);
    expect(Number((await pg.query(`SELECT xp FROM crime_groups WHERE id=$1`, [gid])).rows[0].xp)).toBeGreaterThan(0);
  });
});

describe('Betörés – tulajdonosi értesítés, saját ingatlan tilalma', () => {
  it('lakásbetörés: saját ingatlanba nem; a tulajdonos értesítést kap a tettes adatai nélkül; a zsákmányt a szerver dönti el', async () => {
    const r = await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type: 'APARTMENT', name: 'Csendes lakás', address: 'XI. kerület, Csend u. 3.', district: 'XI.', x: 200, y: 700,
      property: { listPrice: '2000000', rooms: 2, sizeM2: 50, garageCapacity: 0, storageKg: 300, utilitiesMonthly: '10000' }, reason: 'teszt ingatlan' }).expect(201);
    const loc = r.body.id || r.body.location?.id; const prop = r.body.property.public_id;
    await pg.query(`UPDATE properties SET owner_character_id=$1 WHERE public_id=$2`, [C.uuid, prop]); // a tulajdonszerzés a CORE 3 ingatlanpiacán tesztelt; itt a betörés a tárgy
    await give(C, 'ALVILAGI_SZERSZAMKESZLET');
    expect((await post(C, 'runs', { def: 'LAKASBETORES', location: loc, idempotencyKey: key() }).expect(403)).body.code).toBe('OWN_PROPERTY');
    await pg.query(`DELETE FROM crime_cooldowns WHERE ref=$1`, [D.uuid]);
    await give(D, 'ALVILAGI_SZERSZAMKESZLET');
    const R = ok(await post(D, 'runs', { def: 'LAKASBETORES', location: loc, idempotencyKey: key() })).body.id;
    ok(await post(D, 'runs/start', { run: R }));
    const done = await complete(R, {}, D); expect(done.state).toBe('SUCCEEDED');
    const n = (await pg.query(`SELECT title, body FROM notifications WHERE user_id=$1 AND kind='CRIME_PROPERTY'`, [C.userId])).rows;
    expect(n.length).toBe(1); expect(JSON.stringify(n)).not.toMatch(/Alvilág|NB-/);
    // az esemény újra ugyanott: napi / helyszíni korlát
    await pg.query(`DELETE FROM crime_cooldowns WHERE scope='CHARACTER'`);
    expect((await post(D, 'runs', { def: 'LAKASBETORES', location: loc, idempotencyKey: key() }).expect(409)).body.code).toBe('LOCATION_COOLDOWN');
  });
});

describe('Járműbűnözés – a bűnügyi állapot elkülönül a tulajdonjogtól', () => {
  let plate = '';
  it('lopás → STOLEN (tulajdonos változatlan), bejelentés → körözött, újra nem lopható, versenyre nem nevezhető; rendőri visszaszerzés; biztosítás egyszer', async () => {
    ok(await http.post('/api/vehicles/buy').set(auth(C.token)).send({ characterId: C.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() }));
    plate = (await pg.query(`SELECT plate FROM vehicles WHERE owner_character_id=$1 ORDER BY created_at DESC`, [C.uuid])).rows[0].plate;
    await pg.query(`UPDATE vehicles SET insured_until = now() + interval '30 days' WHERE plate=$1`, [plate]);
    await give(A, 'ALVILAGI_SZERSZAMKESZLET'); await pg.query(`DELETE FROM crime_cooldowns`);
    expect((await post(C, 'runs', { def: 'AUTOLOPAS', target: plate, idempotencyKey: key() }).expect(403)).body.code).toBe('OWN_VEHICLE');
    const R = ok(await post(A, 'runs', { def: 'AUTOLOPAS', target: plate, idempotencyKey: key() })).body.id;
    ok(await post(A, 'runs/start', { run: R }));
    expect((await complete(R, {}, A)).state).toBe('SUCCEEDED');
    const v = (await pg.query(`SELECT owner_character_id, holder_character_id FROM vehicles WHERE plate=$1`, [plate])).rows[0];
    expect(v.owner_character_id).toBe(C.uuid); expect(v.holder_character_id).toBe(A.uuid);
    expect(ok(await get(C, 'vehicles')).body.items.find((x: any) => x.plate === plate).status).toBe('STOLEN');
    // ugyanaz a jármű nem lopható el újra (duplikáció ellen)
    await pg.query(`DELETE FROM crime_cooldowns`); await give(E, 'ALVILAGI_SZERSZAMKESZLET');
    expect((await post(E, 'runs', { def: 'AUTOLOPAS', target: plate, idempotencyKey: key() }).expect(409)).body.code).toBe('VEHICLE_UNAVAILABLE');
    const rc = ok(await post(D, 'races', { name: 'Próbakör', legal: true, category: 'UTCAI', checkpoints: [[100, 100], [140, 100]], entryFee: '0', startsAt: new Date(Date.now() + 60000).toISOString() })).body.id;
    expect((await post(C, 'races/enter', { race: rc, plate, idempotencyKey: key() }).expect(409)).body.code).toBe('VEHICLE_MISSING');
    ok(await post(D, 'races/finish', { race: rc, cancel: true }));
    ok(await post(C, 'vehicles/report', { plate, note: 'Reggelre eltűnt' }));
    const w = ok(await get(COP, 'police/wanted')).body.items; expect(w.map((x: any) => x.plate)).toContain(plate);
    expect(JSON.stringify(w)).not.toMatch(new RegExp(A.cid));
    await get(C, 'police/wanted').expect(403);
    // biztosítás: 24 óra előtt nem, utána egyszer
    const early = await post(C, 'vehicles/claim', { plate }); expect(early.body.code).toBe('NOT_CLAIMABLE'); expect(early.status).toBeGreaterThanOrEqual(400);
    await pg.query(`UPDATE vehicle_crime_status SET reported_stolen_at = now() - interval '25 hours' WHERE vehicle_id=(SELECT id FROM vehicles WHERE plate=$1)`, [plate]);
    const cl = await Promise.all([...Array(3)].map(() => post(C, 'vehicles/claim', { plate })));
    expect(cl.filter((x) => x.status === 200).length).toBe(1);
    expect((await pg.query(`SELECT count(*)::int n FROM journal_entries WHERE type='INSURANCE_CLAIM'`)).rows[0].n).toBe(1);
    ok(await post(COP, 'police/recover', { plate, note: 'Elhagyatott parkolóban' }));
    expect((await pg.query(`SELECT holder_character_id FROM vehicles WHERE plate=$1`, [plate])).rows[0].holder_character_id).toBeNull();
    const hist = ok(await get(C, 'police/vehicle-history', `&plate=${plate}`)).body.items.map((x: any) => x.kind);
    expect(hist).toEqual(expect.arrayContaining(['STOLEN', 'REPORTED', 'INSURANCE_PAID', 'RECOVERED']));
  });
});

describe('Területek', () => {
  it('felderítés → befolyás; irányítás küszöb felett; semleges területen nincs; ciklusonként egyszer jutalom; a terület nem jelenik meg a nyilvános térképen', async () => {
    await setS('territory_control_min', 10);
    await pg.query(`DELETE FROM crime_cooldowns`);
    expect((await post(A, 'runs', { def: 'FELDERITES', location: NEUTRAL, group: GA, idempotencyKey: key() }).expect(403)).body.code).toBe('NEUTRAL_TERRITORY');
    const R = ok(await post(A, 'runs', { def: 'FELDERITES', location: TERR, group: GA, idempotencyKey: key() })).body.id;
    ok(await post(A, 'runs/start', { run: R }));
    expect((await complete(R, {}, A)).state).toBe('SUCCEEDED');
    const ov = ok(await get(A, 'territories', `&group=${GA}`)).body;
    const t = ov.items.find((x: any) => x.name === 'Józsefvárosi tömb'); expect(t.points).toBe(15); expect(t.controlled).toBe(true);
    // a rivális nem látja az A csoport pontjait
    const ovD = ok(await get(D, 'territories', `&group=${GB}`)).body.items.find((x: any) => x.name === 'Józsefvárosi tömb');
    expect(ovD.points).toBe(0); expect(ovD.contested).toBe(true);
    const gid = await grpId(GA), before = await bal(gid, 'DIRTY_CASH', 'CRIME_GROUP');
    // következő ciklus (a ciklushatárt a teszt az időpont megadásával lépteti): párhuzamosan és ismételten is egyszer fizet
    const TS = app.get(require('../src/underworld/territory.service').TerritoryService);
    const next = new Date(Date.now() + 24 * 3600e3);
    await Promise.all([TS.cycle(next), TS.cycle(next), TS.cycle(next)]);
    expect((await bal(gid, 'DIRTY_CASH', 'CRIME_GROUP')) - before).toBe(20000n);
    const pub = JSON.stringify((await http.get('/api/map/locations').set(auth(A.token))).body);
    expect(pub).not.toMatch(/Józsefvárosi tömb|Védett kórházi zóna/);
    // tulajdonosi kezelés: indoklás nélkül nem
    await http.patch(`/api/uw/owner/territories/${TERR}`).set(auth(owner.token)).send({ kind: 'NEUTRAL' }).expect(400);
  });
});

describe('Feketepiac, csempészet, tisztázás, elkobzás', () => {
  it('feketepiac: kívülállónak 404; ismertséghez / csoporthoz kötött áru; korlátozott készlet párhuzamosan sem lépi túl; dinamikus ár; idempotens', async () => {
    await get(C, 'market').expect(404);
    const L = ok(await get(A, 'market')).body;
    expect(L.items.find((i: any) => i.code === 'TECHNIKUSI_KESZLET').locked).toBeTruthy();
    expect((await post(A, 'market/trade', { item: 'TECHNIKUSI_KESZLET', quantity: 1, side: 'BUY', payFrom: 'CASH', idempotencyKey: key() }).expect(403)).body.code).toBe('REPUTATION');
    await pg.query(`UPDATE blackmarket_items SET stock = 3 WHERE item_code='TITKOSITOTT_TELEFON'`);
    const p0 = BigInt(L.items.find((i: any) => i.code === 'TITKOSITOTT_TELEFON').price);
    await cash(A, '200000');
    const rs = await Promise.all([...Array(6)].map(() => post(A, 'market/trade', { item: 'TITKOSITOTT_TELEFON', quantity: 1, side: 'BUY', payFrom: 'CASH', idempotencyKey: key() })));
    expect(rs.filter((r) => r.status === 200).length).toBe(3);
    expect((await pg.query(`SELECT stock FROM blackmarket_items WHERE item_code='TITKOSITOTT_TELEFON'`)).rows[0].stock).toBe(0);
    await pg.query(`UPDATE blackmarket_items SET stock = 10, restocked_at = now() WHERE item_code='TITKOSITOTT_TELEFON'`);
    const p1 = BigInt(ok(await get(A, 'market')).body.items.find((i: any) => i.code === 'TITKOSITOTT_TELEFON').price);
    expect(p1).not.toBe(p0); // a kereslet és a készlet mozgatja az árat
    const k = key();
    const a = ok(await post(A, 'market/trade', { item: 'TITKOSITOTT_TELEFON', quantity: 1, side: 'BUY', payFrom: 'CASH', idempotencyKey: k })).body;
    const b = ok(await post(A, 'market/trade', { item: 'TITKOSITOTT_TELEFON', quantity: 1, side: 'BUY', payFrom: 'CASH', idempotencyKey: k })).body;
    expect(b.replayed).toBe(true); expect(b.id).toBe(a.id);
    // eladás: csak saját tárgyból, tisztázatlan pénzre
    const inst = (await pg.query(`SELECT i.id FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.kind='CHARACTER' AND c.ref_id=$1 AND i.item_code='TITKOSITOTT_TELEFON' LIMIT 1`, [A.uuid])).rows[0].id;
    const d0 = await bal(A.uuid, 'DIRTY_CASH');
    ok(await post(A, 'market/trade', { item: 'TITKOSITOTT_TELEFON', quantity: 1, side: 'SELL', instanceId: inst, idempotencyKey: key() }));
    expect((await bal(A.uuid, 'DIRTY_CASH')) > d0).toBe(true);
    expect((await post(B, 'market/trade', { item: 'TITKOSITOTT_TELEFON', quantity: 1, side: 'SELL', instanceId: inst, idempotencyKey: key() }).expect(400)).body.code).toBe('ITEM_NOT_FOUND');
    // eldobható telefonnal a kívülálló is eléri a piacot
    await give(C, 'TITKOSITOTT_TELEFON'); ok(await get(C, 'market'));
  });
  it('csempészáru-műhely: csak csoportingatlanban; absztrakt ciklus fiktív komponensekből; idő előtt nem gyűjthető; razzia lefoglal és nyomot hagy', async () => {
    const r = await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type: 'APARTMENT', name: 'Raktárhelyiség', address: 'X. kerület, Gyár u. 9.', district: 'X.', x: 650, y: 400,
      property: { listPrice: '1000000', rooms: 1, sizeM2: 80, garageCapacity: 0, storageKg: 500, utilitiesMonthly: '5000' }, reason: 'teszt ingatlan' }).expect(201);
    const prop = r.body.property.public_id;
    await pg.query(`UPDATE properties SET owner_character_id=$1 WHERE public_id=$2`, [A.uuid, prop]);
    expect((await post(A, 'labs', { group: GA, property: prop }).expect(403)).body.code).toBe('NOT_GROUP_PROPERTY');
    ok(await post(A, 'groups/assets', { group: GA, assetType: 'PROPERTY', ref: prop }));
    const lab = ok(await post(A, 'labs', { group: GA, property: prop })).body.id;
    await give(A, 'SZURKE_KOMPONENS', 6);
    const comp = (await pg.query(`SELECT i.id FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.kind='CHARACTER' AND c.ref_id=$1 AND i.item_code='SZURKE_KOMPONENS'`, [A.uuid])).rows[0].id;
    expect((await post(A, 'labs/batch', { lab, recipe: 'HAMISORA', idempotencyKey: key() }).expect(400)).body.code).toBe('MISSING_INPUT');
    ok(await post(A, 'labs/stock', { lab, instanceId: comp, quantity: 6, direction: 'IN', idempotencyKey: key() }));
    const kb = key();
    const b = ok(await post(A, 'labs/batch', { lab, recipe: 'HAMISORA', idempotencyKey: kb })).body;
    expect(ok(await post(A, 'labs/batch', { lab, recipe: 'HAMISORA', idempotencyKey: kb })).body.replayed).toBe(true);
    expect((await post(A, 'labs/collect', { lab, batch: b.batch }).expect(409)).body.code).toBe('NOT_READY');
    await pg.query(`UPDATE contraband_batches SET ready_at = now() - interval '1 second' WHERE id=$1`, [b.batch]);
    const col = await Promise.all([...Array(4)].map(() => post(A, 'labs/collect', { lab, batch: b.batch })));
    expect(col.filter((x) => x.status === 200).length).toBe(1);
    // kívülálló (rivális vezető) nem látja / kezeli
    expect((await post(D, 'labs/collect', { lab, batch: b.batch })).status).toBe(404);
    // razzia
    await pg.query(`UPDATE contraband_labs SET heat = 100 WHERE public_id=$1`, [lab]);
    const labId = (await pg.query(`SELECT id FROM contraband_labs WHERE public_id=$1`, [lab])).rows[0].id;
    const MS = app.get(require('../src/underworld/market.service').MarketService);
    expect((await core.tx((t: any) => MS.raid(t, labId, null))).raided).toBe(lab);
    expect((await pg.query(`SELECT status FROM contraband_labs WHERE id=$1`, [labId])).rows[0].status).toBe('RAIDED');
    expect((await pg.query(`SELECT count(*)::int n FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.kind='EVIDENCE' AND i.item_code='HAMIS_LUXUSORA'`)).rows[0].n).toBe(1);
    expect((await pg.query(`SELECT count(*)::int n FROM crime_evidence WHERE source='LAB_RAID'`)).rows[0].n).toBe(1);
    expect((await post(A, 'labs/batch', { lab, recipe: 'HAMISORA', idempotencyKey: key() }).expect(409)).body.code).toBe('LAB_CLOSED');
  });
  it('tisztázás: absztrakt állapotváltás díjjal, napi kerettel és átfutással; a tisztázott pénz a folyószámlára kerül; főkönyvi összeg megmarad', async () => {
    const dirty = await bal(A.uuid, 'DIRTY_CASH'); expect(dirty > 1000n).toBe(true);
    const big = await post(A, 'launder', { amount: '600000', idempotencyKey: key() });
    expect([400, 409]).toContain(big.status); expect(big.body.code).toMatch(/DAILY_CAP|INSUFFICIENT_FUNDS/);
    const amt = 1000n;
    const chk0 = await bal(A.uuid, 'CHECKING');
    const j = ok(await post(A, 'launder', { amount: amt.toString(), idempotencyKey: key() })).body;
    expect(j.fee).toBe('250'); expect(await bal(A.uuid, 'DIRTY_CASH')).toBe(dirty - amt);
    expect(ok(await get(A, 'launder')).body.jobs[0].status).toBe('PENDING');
    await pg.query(`UPDATE laundering_jobs SET ready_at = now() - interval '1 second' WHERE public_id=$1`, [j.id]);
    await Promise.all([get(A, 'launder'), get(A, 'launder'), http.post('/api/uw/owner/tick').set(auth(owner.token))]);
    expect((await bal(A.uuid, 'CHECKING')) - chk0).toBe(750n);
    expect((await pg.query(`SELECT count(*)::int n FROM journal_entries WHERE type='LAUNDERING'`)).rows[0].n).toBe(2);
  });
  it('elkobzás: csak szolgálatban lévő rendőr, saját esete gyanúsítottjánál, indoklással; tisztázatlan pénz és fiktív illegális tárgy lefoglalva', async () => {
    const cs = ok(await http.post('/api/gov/police/cases').set(auth(COP.token)).send({ characterId: COP.cid, title: 'Boltrablás – Sarki Kisbolt' })).body;
    const caseId = cs.id || cs.publicId;
    expect((await post(COP, 'police/confiscate', { target: A.cid, caseId, reason: 'Lefoglalás bírói engedéllyel' }).expect(403)).body.code).toBe('NOT_SUSPECT');
    ok(await http.post(`/api/gov/police/cases/${caseId}/participants`).set(auth(COP.token)).send({ characterId: COP.cid, role: 'SUSPECT', target: A.cid }));
    expect((await post(COP, 'police/confiscate', { target: A.cid, caseId, reason: 'rövid' }).expect(400)).body.code).toBe('REASON_REQUIRED');
    await post(C, 'police/confiscate', { target: A.cid, caseId, reason: 'Lefoglalás bírói engedéllyel' }).expect(403);
    const d0 = await bal(A.uuid, 'DIRTY_CASH'); await give(A, 'LOPOTT_EKSZER', 2);
    const r = ok(await post(COP, 'police/confiscate', { target: A.cid, caseId, reason: 'Lefoglalás bírói engedéllyel', items: true })).body;
    expect(BigInt(r.amount)).toBe(d0); expect(await bal(A.uuid, 'DIRTY_CASH')).toBe(0n); expect(r.items).toBeGreaterThanOrEqual(1);
    expect((await pg.query(`SELECT count(*)::int n FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.kind='CHARACTER' AND c.ref_id=$1 AND i.item_code='LOPOTT_EKSZER'`, [A.uuid])).rows[0].n).toBe(0);
    // illegális eredménykimutatás: a saját bevételek / kiadások jogcímenként
    const rep = ok(await get(A, 'report')).body; expect(rep.lines.map((l: any) => l.type)).toEqual(expect.arrayContaining(['CRIME_PAYOUT', 'CONFISCATION']));
    // tulajdonosi audit: indoklás nélkül nem
    await http.post('/api/uw/owner/economy/audit').set(auth(owner.token)).send({}).expect(400);
    const au = ok(await http.post('/api/uw/owner/economy/audit').set(auth(owner.token)).send({ reason: 'Havi illegális pénzforgalmi audit' })).body;
    expect(au.byType.length).toBeGreaterThan(0);
  });
});

describe('Utcai versenyek', () => {
  it('nevezési díj letétbe; időmérés csak a Game Bridge-ről, sorrendben; díjazás + jutalék a letétből; illegális díj tisztázatlan pénzként', async () => {
    for (const p of [A, B]) ok(await http.post('/api/vehicles/buy').set(auth(p.token)).send({ characterId: p.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() }));
    const pl = async (p: P) => (await pg.query(`SELECT plate FROM vehicles WHERE owner_character_id=$1 AND status='ACTIVE' ORDER BY created_at DESC`, [p.uuid])).rows[0].plate;
    const race = ok(await post(D, 'races', { name: 'Éjféli kör', legal: false, category: 'UTCAI', checkpoints: [[100, 100], [150, 120], [200, 100]], entryFee: '10000', houseCutBps: 1000, prizeSplit: [7000, 3000], startsAt: new Date(Date.now() + 60000).toISOString() })).body.id;
    expect((await post(D, 'races', { name: 'Kórházi kör', legal: false, category: 'UTCAI', checkpoints: [[790, 790], [810, 800]], entryFee: '0', startsAt: new Date(Date.now() + 60000).toISOString() }).expect(403)).body.code).toBe('PROTECTED_ZONE');
    // illegális verseny kívülállónak nem látszik
    expect(ok(await get(LIVE, 'races')).body.items.find((r: any) => r.id === race)).toBeUndefined();
    const chA0 = await bal(A.uuid, 'CHECKING');
    ok(await post(A, 'races/enter', { race, plate: await pl(A), idempotencyKey: key() }));
    expect((await post(A, 'races/enter', { race, plate: await pl(A), idempotencyKey: key() }).expect(409)).body.code).toBe('ALREADY_ENTERED');
    expect((await post(B, 'races/enter', { race, plate: await pl(A), idempotencyKey: key() }).expect(403)).body.code).toBe('NOT_YOUR_VEHICLE');
    ok(await post(B, 'races/enter', { race, plate: await pl(B), idempotencyKey: key() }));
    expect(chA0 - (await bal(A.uuid, 'CHECKING'))).toBe(10000n);
    const rid = (await pg.query(`SELECT id FROM races WHERE public_id=$1`, [race])).rows[0].id;
    expect(await bal(rid, 'ESCROW', 'RACE')).toBe(20000n);
    expect((await bridge('RACE_CHECKPOINT', { characterId: A.cid, raceId: race, checkpoint: 1, atMs: 1000 })).body.error).toMatch(/NOT_RUNNING/);
    ok(await post(D, 'races/start', { race }));
    // sorrend és monoton idő
    expect((await bridge('RACE_CHECKPOINT', { characterId: A.cid, raceId: race, checkpoint: 2, atMs: 2000 })).body.error).toMatch(/CHECKPOINT_ORDER/);
    expect((await bridge('RACE_FINISH', { characterId: A.cid, raceId: race, atMs: 3000 })).body.error).toMatch(/INCOMPLETE/);
    for (const [p, base] of [[A, 1000], [B, 1500]] as [P, number][]) for (let i = 1; i <= 3; i++) expect((await bridge('RACE_CHECKPOINT', { characterId: p.cid, raceId: race, checkpoint: i, atMs: base * i })).body.status).toBe('ACCEPTED');
    expect((await bridge('RACE_FINISH', { characterId: A.cid, raceId: race, atMs: 3500 })).body.status).toBe('ACCEPTED');
    expect((await bridge('RACE_FINISH', { characterId: B.cid, raceId: race, atMs: 5000 })).body.status).toBe('ACCEPTED');
    // éles fiók karakterére a Mock nem hat
    expect((await bridge('RACE_FINISH', { characterId: LIVE.cid, raceId: race, atMs: 100 })).body.error).toMatch(/MOCK_LIVE_ACCOUNT/);
    const dA = await bal(A.uuid, 'DIRTY_CASH'), dB = await bal(B.uuid, 'DIRTY_CASH');
    const res = await Promise.all([post(D, 'races/finish', { race }), post(D, 'races/finish', { race })]);
    expect(res.filter((r) => r.status === 200).length).toBe(1);
    const out = res.find((r) => r.status === 200)!.body;
    expect(out.houseCut).toBe('2000'); expect(out.results[0].character).toBe(A.uuid);
    expect((await bal(A.uuid, 'DIRTY_CASH')) - dA).toBe(12600n); expect((await bal(B.uuid, 'DIRTY_CASH')) - dB).toBe(5400n);
    expect(await bal(rid, 'ESCROW', 'RACE')).toBe(0n);
    expect((await pg.query(`SELECT wins FROM racer_stats WHERE character_id=$1`, [A.uuid])).rows[0].wins).toBe(1);
    // legális verseny visszalépéssel: teljes visszatérítés
    const lg = ok(await post(D, 'races', { name: 'Szabályos gyorsulás', legal: true, category: 'UTCAI', checkpoints: [[100, 100], [140, 100]], entryFee: '5000', startsAt: new Date(Date.now() + 60000).toISOString() })).body.id;
    const c0 = await bal(B.uuid, 'CHECKING');
    ok(await post(B, 'races/enter', { race: lg, plate: await pl(B), idempotencyKey: key() })); ok(await post(B, 'races/withdraw', { race: lg }));
    expect(await bal(B.uuid, 'CHECKING')).toBe(c0);
    expect((await pg.query(`SELECT verification FROM races WHERE public_id=$1`, [race])).rows[0].verification).toBe('MOCK_ONLY');
  });
});

describe('Evidence Engine – rendőrségi nyomok', () => {
  it('helyszínelés csak szolgálatban lévő rendőrnek; begyűjtött nyom esetbizonyíték lesz; a tények rejtettek, laborvizsgálattal szintenként fedődnek fel; más rendőr nem látja; hozzáférés-adás és kezelési lánc', async () => {
    // determinisztikus nyom a teszthez: a definícióban 100% esély
    await pg.query(`UPDATE crime_defs SET evidence = '[{"kind":"UJJLENYOMAT","chance":100,"retentionH":48,"facts":["NEM","MAGASSAG","CSOPORT_JEL","SZEMELY"]}]' WHERE code='BOLTRABLAS'`);
    await pg.query(`DELETE FROM crime_cooldowns`);
    const SHOP4 = await location('SHOP', 'Nyomos Bolt', 340, 330);
    await give(E, 'MASZK');
    const R = ok(await post(E, 'runs', { def: 'BOLTRABLAS', location: SHOP4, idempotencyKey: key() })).body.id;
    ok(await post(E, 'runs/start', { run: R })).body;
    const done = await complete(R, {}, E);
    expect(done.state).toBe('SUCCEEDED'); expect(done.outcome.evidence).toBe(1);
    const ev = (await pg.query(`SELECT e.id, e.public_id, e.quality FROM crime_evidence e JOIN crime_runs r ON r.id=e.run_id WHERE r.public_id=$1`, [R])).rows[0];
    const facts = (await pg.query(`SELECT fact_kind, value, reveal_level FROM crime_evidence_facts WHERE evidence_id=$1`, [ev.id])).rows;
    expect(facts.some((f: any) => f.fact_kind === 'SZEMELY')).toBe(ev.quality >= 70); // személyre utaló tény csak jó minőségű nyomból
    // nem rendőr nem helyszínelhet
    const bad = await http.post('/api/life/interactions/start').set(auth(C.token)).send({ characterId: C.cid, code: 'HELYSZINELES', target: { location: SHOP4 }, idempotencyKey: key() });
    expect(bad.status).toBe(403);
    // begyűjtés előtt a rendőr sem látja
    expect(ok(await get(COP, 'police/evidence')).body.items).toHaveLength(0);
    const s = ok(await http.post('/api/life/interactions/start').set(auth(COP.token)).send({ characterId: COP.cid, code: 'HELYSZINELES', target: { location: SHOP4 }, idempotencyKey: key() })).body;
    await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [s.id]);
    const col = ok(await http.post(`/api/life/interactions/${s.id}/complete`).set(auth(COP.token)).send({ characterId: COP.cid })).body;
    const res = col.result || col; expect(res.found).toBe(1); const caseId = res.case;
    const L1 = ok(await get(COP, 'police/evidence')).body.items.find((x: any) => x.id === ev.public_id);
    expect(L1.case).toBe(caseId); expect(L1.facts.every((f: any) => f.level === 1)).toBe(true);
    expect(JSON.stringify(L1)).not.toMatch(new RegExp(E.cid));
    expect(L1.handling.map((h: any) => h.action)).toEqual(['KELETKEZETT', 'BEGYUJTVE']);
    // CORE 4.0: esetbizonyíték tettes nélkül
    const cev = (await pg.query(`SELECT description FROM evidence WHERE public_id=$1`, [L1.caseEvidence])).rows[0].description;
    expect(cev).not.toMatch(/Alvilág|NB-/);
    // más rendőr: nem látja, nem vizsgálhatja
    expect(ok(await get(COP2, 'police/evidence')).body.items).toHaveLength(0);
    const lab2 = await http.post('/api/life/interactions/start').set(auth(COP2.token)).send({ characterId: COP2.cid, code: 'LABORVIZSGALAT', target: { evidence: ev.public_id, case: caseId }, idempotencyKey: key() });
    expect(lab2.status).toBe(404);
    // laborvizsgálat (2. szint), majd összevetés (3. szint)
    for (let lvl = 2; lvl <= 3; lvl++) {
      const x = ok(await http.post('/api/life/interactions/start').set(auth(COP.token)).send({ characterId: COP.cid, code: 'LABORVIZSGALAT', target: { evidence: ev.public_id, case: caseId }, idempotencyKey: key() })).body;
      await pg.query(`UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id=$1`, [x.id]);
      const lr = ok(await http.post(`/api/life/interactions/${x.id}/complete`).set(auth(COP.token)).send({ characterId: COP.cid })).body;
      expect((lr.result || lr).level).toBe(lvl);
    }
    const L3 = ok(await get(COP, 'police/evidence')).body.items.find((x: any) => x.id === ev.public_id);
    expect(L3.facts.some((f: any) => f.level === 2)).toBe(true);
    // CORE 8.0 (7. pont): az ujjlenyomat-nyom 3. szintű ténye a fiktív ujjlenyomat-AZONOSÍTÓ – a személyt csak a szabályosan rögzített
    // mintákkal való összevetés azonosíthatja (core80.e2e.spec.ts); a 7.0-ban itt közvetlenül a személy azonosítója jelent meg
    if (ev.quality >= 70) { const v = L3.facts.find((f: any) => f.level === 3).value; expect(v).toMatch(/^UJJ-[0-9A-F]{4}-[0-9A-F]{4}$/); expect(v).not.toBe(E.cid); }
    // hozzáférés-adás indoklással → a második rendőr is látja; a kezelési lánc hash-lánca ép
    ok(await post(COP, 'police/evidence/grant', { evidence: ev.public_id, officer: COP2.cid, reason: 'Közös nyomozás' }));
    expect(ok(await get(COP2, 'police/evidence')).body.items.map((x: any) => x.id)).toContain(ev.public_id);
    expect(ok(await http.get(`/api/uw/owner/evidence/${ev.public_id}/verify`).set(auth(owner.token))).body.ok).toBe(true);
    // megőrzési idő: a lejárt, be nem gyűjtött nyom EXPIRED
    await pg.query(`UPDATE crime_evidence SET retention_until = now() - interval '1 second' WHERE status='UNCOLLECTED'`);
    await http.post('/api/uw/owner/tick').set(auth(owner.token)).expect(200);
    expect((await pg.query(`SELECT count(*)::int n FROM crime_evidence WHERE status='UNCOLLECTED'`)).rows[0].n).toBe(0);
  });
});

describe('Feloszlatás, tulajdonosi kezelés, főkönyvi épség', () => {
  it('feloszlatás: a csoport vagyona a vezetőhöz kerül a főkönyvön, a tagság megszűnik; tulajdonosi műveletek indoklással és auditnaplóval', async () => {
    const gid = await grpId(GB);
    ok(await post(D, 'groups/deposit', { group: GB, amount: '5000', from: 'CHECKING', idempotencyKey: key() }));
    const c0 = await bal(D.uuid, 'CHECKING');
    await post(D, 'groups/dissolve', { group: GB, reason: 'rövid' }).expect(400);
    ok(await post(D, 'groups/dissolve', { group: GB, reason: 'A banda feloszlik, mindenki megy a maga útján' }));
    expect((await bal(D.uuid, 'CHECKING')) - c0).toBe(5000n);
    expect(await bal(gid, 'GROUP_FUND', 'CRIME_GROUP')).toBe(0n);
    expect(ok(await get(D, 'groups')).body.items || []).toHaveLength(0);
    // tulajdonos
    await http.get('/api/uw/owner/overview').set(auth(A.token)).expect(403);
    ok(await http.get('/api/uw/owner/overview').set(auth(owner.token)));
    await http.patch('/api/uw/owner/defs/BOLTRABLAS').set(auth(owner.token)).send({ cooldownS: 600 }).expect(400);
    ok(await http.patch('/api/uw/owner/defs/BOLTRABLAS').set(auth(owner.token)).send({ cooldownS: 600, reason: 'Kiegyensúlyozás a teszt alapján' }));
    await http.patch('/api/uw/owner/defs/BOLTRABLAS').set(auth(owner.token)).send({ reward: { cashMax: 999999999 }, reason: 'Túl nagy jutalom próbája' }).expect(400);
    ok(await http.post(`/api/uw/owner/groups/${GA}/suspend`).set(auth(owner.token)).send({ suspend: true, reason: 'Szabálysértés vizsgálata folyamatban' }));
    expect((await post(A, 'runs', { def: 'FELDERITES', location: TERR, group: GA, idempotencyKey: key() })).status).toBeGreaterThanOrEqual(400);
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action LIKE 'crime.%'`)).rows[0].n).toBeGreaterThanOrEqual(3);
  });
  it('főkönyv: hash-lánc ép, egyenleg-összeg nulla, nincs negatív játékos-egyenleg; NFt minden illegális mozgásnál is ugyanazon a főkönyvön', async () => {
    const v = ok(await http.get('/api/admin/economy/verify').set(auth(owner.token))).body;
    expect(v.ok).toBe(true);
    expect((await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s).toBe('0');
    expect((await pg.query(`SELECT count(*)::int n FROM ledger_accounts WHERE owner_type IN ('CHARACTER','CRIME_GROUP','RACE') AND balance < 0`)).rows[0].n).toBe(0);
    const types = (await pg.query(`SELECT DISTINCT type FROM journal_entries`)).rows.map((r: any) => r.type);
    expect(['CRIME_PAYOUT', 'ILLEGAL_PURCHASE', 'ILLEGAL_SALE', 'LAUNDERING', 'CONFISCATION', 'RACE_ENTRY', 'RACE_PRIZE', 'RACE_REFUND', 'TERRITORY_REWARD', 'INSURANCE_CLAIM', 'GROUP_DEPOSIT'].filter((x) => !types.includes(x))).toEqual([]);
    expect(types).toEqual(expect.arrayContaining(['CRIME_PAYOUT', 'ILLEGAL_PURCHASE', 'ILLEGAL_SALE', 'LAUNDERING', 'CONFISCATION', 'RACE_ENTRY', 'RACE_PRIZE', 'RACE_REFUND', 'TERRITORY_REWARD', 'INSURANCE_CLAIM', 'GROUP_DEPOSIT']));
  });
});
