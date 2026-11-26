/**
 * CORE ENGINE 3.0 – Living Economy integrációs tesztjei (valódi PostgreSQL + Redis).
 * A 15. pont teljes elfogadási folyamata + a 14. pont kötelező esetei.
 */
import request from 'supertest';
import { Client } from 'pg';
import { createHash, createHmac } from 'crypto';
import { freshDb, env, newUser, TEST_DB } from './helpers';

env();
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { TimeService } = require('../src/biz/time.service');

let app: any; let http: any; let pg: Client;
let owner: { token: string; id: string };
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `k-${Math.random().toString(36).slice(2)}-${Date.now()}`;
type P = { token: string; userId: string; cid: string; pub: string; uuid: string };
const NAMES = ['Bence', 'Dániel', 'Gergő', 'Máté', 'Ákos', 'Levente', 'Zoltán', 'Péter'];
let ni = 0;
async function makePlayer(test = false): Promise<P> {
  const u = await newUser(app);
  const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200);
  await http.post(`/api/admin/users/${me.body.id}/role`).set(auth(owner.token)).send({ role: 'PLAYER', reason: 'teszt felvétel' }).expect(200);
  if (test) await pg.query('UPDATE users SET is_test=true WHERE id=$1', [me.body.id]);
  const c = await http.post('/api/characters').set(auth(u.token)).send({ lastName: 'Gazdász', firstName: NAMES[ni++ % NAMES.length], birthDate: '1990-03-03', gender: 'FERFI', address: 'XI. kerület, Gazdász utca 1.' }).expect(201);
  const uuid = (await pg.query('SELECT id FROM characters WHERE public_id=$1', [c.body.id])).rows[0].id;
  return { token: u.token, userId: me.body.id, cid: c.body.id, pub: c.body.id, uuid };
}
const grant = (p: P, amount: string) => http.post('/api/admin/economy/grant').set(auth(owner.token)).send({ characterId: p.cid, amount, reason: 'Teszt tőke', idempotencyKey: key() }).expect(200);
const accBal = async (id: string) => BigInt((await pg.query('SELECT balance FROM ledger_accounts WHERE id=$1', [id])).rows[0].balance);
const charBank = async (p: P) => BigInt((await pg.query(`SELECT balance FROM ledger_accounts WHERE owner_id=$1 AND kind='CHECKING'`, [p.uuid])).rows[0].balance);
const bizBal = async (pub: string) => BigInt((await pg.query('SELECT a.balance FROM businesses b JOIN ledger_accounts a ON a.id=b.account_id WHERE b.public_id=$1', [pub])).rows[0].balance);
const sysBal = async (kind: string) => BigInt((await pg.query('SELECT balance FROM ledger_accounts WHERE owner_id IS NULL AND kind=$1', [kind])).rows[0].balance);
const stockOf = async (siteId: string, item: string) => BigInt((await pg.query('SELECT quantity FROM stock WHERE site_id=$1 AND item_code=$2', [siteId, item])).rows[0]?.quantity || 0);
async function loc(type: string, name: string, x = 400, y = 400) {
  const r = await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type, name, address: `XI. kerület, ${name} 1.`, district: 'XI.', x, y, reason: 'gazdasági teszt helyszín' });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  return r.body.publicId as string;
}
const time = () => app.get(TimeService);
let bridgeKey = '', bridgeSecret = '';
function bridge(ev: any) {
  const raw = JSON.stringify(ev), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(bridgeSecret).digest('hex')).update(`${ts}.${raw}`).digest('hex');
  return http.post('/api/bridge/v1/events').set('Content-Type', 'application/json').set('X-Bridge-Key', bridgeKey).set('X-Bridge-Timestamp', ts).set('X-Bridge-Signature', sig).send(raw);
}

let A: P, R: P, CR: P, W: P, B: P;
const S: any = {};
beforeAll(async () => {
  await freshDb();
  await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); http = request(app.getHttpServer());
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner3' });
  await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner3'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner3', password: o.password }).expect(200);
  owner = { token: l.body.accessToken, id: (await http.get('/api/auth/me').set(auth(l.body.accessToken))).body.id };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '100000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-003' }).expect(200);
  A = await makePlayer(); R = await makePlayer(); CR = await makePlayer(true); W = await makePlayer(true); B = await makePlayer();
  await grant(A, '20000000'); await grant(R, '5000000'); await grant(CR, '2000000'); await grant(B, '1000000');
  S.hqA = await loc('WORKPLACE', 'Alfa Székház'); S.factory = await loc('FACTORY', 'Alfa Malom', 300, 300);
  S.hqR = await loc('WORKPLACE', 'Béta Iroda'); S.shopLoc = await loc('SHOP', 'Béta ABC', 520, 470);
  S.hqC = await loc('WAREHOUSE', 'Gamma Telep');
});
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('15. elfogadási folyamat – vállalkozástól a kiskereskedelmi eladásig', () => {
  it('1–2. vállalkozás alapítása → céges számla (alaptőke + alapítási díj pontos levonása)', async () => {
    const before = await charBank(A);
    const r = await http.post('/api/businesses').set(auth(A.token)).send({ characterId: A.cid, name: 'Alfa Malom Kft.', legalForm: 'KFT', capital: '3000000', hqLocationId: S.hqA, idempotencyKey: key() }).expect(200);
    S.alfa = r.body.publicId; expect(S.alfa).toMatch(/^CEG-\d+/);
    expect(before - (await charBank(A))).toBe(3050000n);
    expect(await bizBal(S.alfa)).toBe(3000000n);
    // ismételt kérés ugyanazzal a kulccsal nem alapít újra
    const k = key();
    const x1 = await http.post('/api/businesses').set(auth(R.token)).send({ characterId: R.cid, name: 'Béta ABC Bt.', legalForm: 'EV', capital: '500000', hqLocationId: S.hqR, idempotencyKey: k }).expect(200);
    const x2 = await http.post('/api/businesses').set(auth(R.token)).send({ characterId: R.cid, name: 'Béta ABC Bt.', legalForm: 'EV', capital: '500000', hqLocationId: S.hqR, idempotencyKey: k }).expect(200);
    expect(x2.body.replayed).toBe(true); expect(x2.body.publicId).toBe(x1.body.publicId); S.beta = x1.body.publicId;
    const c = await http.post('/api/businesses').set(auth(CR.token)).send({ characterId: CR.cid, name: 'Gamma Fuvar', legalForm: 'EV', capital: '200000', hqLocationId: S.hqC, idempotencyKey: key() }).expect(200);
    S.gamma = c.body.publicId;
    // minimális alaptőke
    const bad = await http.post('/api/businesses').set(auth(B.token)).send({ characterId: B.cid, name: 'Kicsi Kft', legalForm: 'KFT', capital: '1000', hqLocationId: S.shopLoc, idempotencyKey: key() });
    expect(bad.status).toBe(400); expect(bad.body.code).toBe('MIN_CAPITAL');
  });

  it('telephelyek, engedélyek', async () => {
    const f = await http.post(`/api/businesses/${S.alfa}/sites`).set(auth(A.token)).send({ characterId: A.cid, locationId: S.factory, kind: 'FACTORY' }).expect(200);
    S.factorySite = f.body.siteId;
    const sh = await http.post(`/api/businesses/${S.beta}/sites`).set(auth(R.token)).send({ characterId: R.cid, locationId: S.shopLoc, kind: 'SHOP' }).expect(200);
    S.shopSite = sh.body.siteId;
    const taken = await http.post(`/api/businesses/${S.gamma}/sites`).set(auth(CR.token)).send({ characterId: CR.cid, locationId: S.shopLoc, kind: 'SHOP' });
    expect(taken.status).toBe(409);
    for (const [p, b, ty] of [[A, S.alfa, 'GYARTAS'], [R, S.beta, 'KERESKEDELMI'], [R, S.beta, 'ELELMISZER'], [CR, S.gamma, 'SZALLITMANYOZAS']] as [P, string, string][])
      await http.post(`/api/businesses/${b}/licenses`).set(auth(p.token)).send({ characterId: p.cid, type: ty, idempotencyKey: key() }).expect(200);
  });

  it('3. alkalmazott felvétele: álláshirdetés → jelentkezés → munkaszerződés', async () => {
    const p = await http.post('/api/jobs/postings').set(auth(A.token)).send({ characterId: A.cid, businessId: S.alfa, jobCode: 'GYARI', rate: '2400', slots: 1 }).expect(200);
    const low = await http.post('/api/jobs/postings').set(auth(A.token)).send({ characterId: A.cid, businessId: S.alfa, jobCode: 'GYARI', rate: '10' });
    expect(low.body.code).toBe('BELOW_MIN_WAGE');
    const ap = await http.post(`/api/jobs/postings/${p.body.publicId}/apply`).set(auth(W.token)).send({ characterId: W.cid, message: 'Szeretnék itt dolgozni.' }).expect(200);
    // jogosulatlan elbírálás (nem ügyvezető)
    const no = await http.post(`/api/jobs/applications/${ap.body.applicationId}/decide`).set(auth(B.token)).send({ characterId: B.cid, accept: true });
    expect(no.status).toBe(403);
    const d = await http.post(`/api/jobs/applications/${ap.body.applicationId}/decide`).set(auth(A.token)).send({ characterId: A.cid, accept: true }).expect(200);
    S.contract = d.body.contract; expect(S.contract).toMatch(/^MSZ-/);
    const mine = await http.get(`/api/jobs/mine?characterId=${W.cid}`).set(auth(W.token)).expect(200);
    expect(mine.body.contracts[0].employer).toBe('Alfa Malom Kft.');
  });

  it('4. nyersanyag-beszerzés: a cég fizet (nettó kincstár + áfa NAV), a készlet a telephelyre kerül', async () => {
    const src = (await http.get('/api/production/sources').expect(200)).body.items.find((s: any) => s.item_code === 'BUZA');
    S.buzaSrc = src.code;
    const b0 = await bizBal(S.alfa), tax0 = await sysBal('TAX_REVENUE');
    const r = await http.post(`/api/businesses/${S.alfa}/import`).set(auth(A.token)).send({ characterId: A.cid, sourceCode: src.code, quantity: 200, siteId: S.factorySite, idempotencyKey: key() }).expect(200);
    const total = BigInt(src.unit_price) * 200n, vat = (total * 2700n) / 10000n;
    expect(r.body.total).toBe(total.toString());
    expect(b0 - (await bizBal(S.alfa))).toBe(total + vat);
    expect((await sysBal('TAX_REVENUE')) - tax0).toBe(vat);
    expect(await stockOf(S.factorySite, 'BUZA')).toBe(200n);
  });

  it('5. gyártás: input ténylegesen levonva; nyersanyaghiánynál semmi nem történik; ütemezett befejezés egyszer', async () => {
    const r = await http.post(`/api/businesses/${S.alfa}/production`).set(auth(A.token)).send({ characterId: A.cid, recipeCode: 'ORLES', batches: 2, siteId: S.factorySite, idempotencyKey: key() }).expect(200);
    S.order = r.body.orderId;
    expect(await stockOf(S.factorySite, 'BUZA')).toBe(0n);
    // nyersanyaghiány: nincs pénzmozgás, nincs megbízás
    const bal = await bizBal(S.alfa);
    const n0 = (await pg.query('SELECT count(*)::int n FROM production_orders')).rows[0].n;
    const short = await http.post(`/api/businesses/${S.alfa}/production`).set(auth(A.token)).send({ characterId: A.cid, recipeCode: 'ORLES', batches: 1, siteId: S.factorySite, idempotencyKey: key() });
    expect(short.status).toBe(400); expect(short.body.code).toBe('INSUFFICIENT_STOCK');
    expect(await bizBal(S.alfa)).toBe(bal);
    expect((await pg.query('SELECT count(*)::int n FROM production_orders')).rows[0].n).toBe(n0);
    // még nem esedékes → semmi
    await time().tick(50, { plan: false, kinds: ['PRODUCTION_COMPLETE'] });
    expect(await stockOf(S.factorySite, 'LISZT')).toBe(0n);
    // „idő telik”: az esemény esedékessé válik
    await pg.query(`UPDATE scheduled_events SET run_at=now() - interval '1 second' WHERE kind='PRODUCTION_COMPLETE'`);
    await time().tick(50, { plan: false, kinds: ['PRODUCTION_COMPLETE'] });
    expect(await stockOf(S.factorySite, 'LISZT')).toBe(160n);
    // ismételt futtatás (pl. újraindítás után) nem gyárt újra
    const ev = (await pg.query(`SELECT id FROM scheduled_events WHERE kind='PRODUCTION_COMPLETE'`)).rows[0].id;
    await time().forceRun(Number(ev)); await time().forceRun(Number(ev));
    await pg.query(`UPDATE scheduled_events SET status='PENDING' WHERE id=$1`, [ev]);
    await time().tick(50, { plan: false, kinds: ['PRODUCTION_COMPLETE'] });
    expect(await stockOf(S.factorySite, 'LISZT')).toBe(160n);
  });

  it('6–7. fuvarmegbízás → a fuvarozó felrakodja → Mock Game Adapter (bridge) leszállítja', async () => {
    const r = await http.post(`/api/businesses/${S.alfa}/shipments`).set(auth(A.token)).send({ characterId: A.cid, fromSiteId: S.factorySite, toSiteId: S.shopSite,
      items: [{ item: 'LISZT', qty: 160 }], fee: '40000', goodsValue: '48000', deadlineHours: 24, idempotencyKey: key() }).expect(200);
    S.ship = r.body.publicId; expect(r.body.waybill).toMatch(/^SZL-/);
    await http.post(`/api/shipments/${S.ship}/accept`).set(auth(CR.token)).send({ characterId: CR.cid, carrierBusinessId: S.gamma }).expect(200);
    await http.post(`/api/shipments/${S.ship}/pickup`).set(auth(CR.token)).send({ characterId: CR.cid }).expect(200);
    expect(await stockOf(S.factorySite, 'LISZT')).toBe(0n);
    // bridge-kliens (MOCK)
    const c = await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'Teszt mock adapter', mode: 'MOCK', reason: 'automata teszt' }).expect(200);
    bridgeKey = c.body.keyId; bridgeSecret = c.body.secret;
    const live = await http.post('/api/owner/economy/bridge/clients').set(auth(owner.token)).send({ name: 'Éles', mode: 'LIVE', reason: 'nem szabad' });
    expect(live.status).toBe(403);
    const ev = { eventId: key(), apiVersion: '1', type: 'SHIPMENT_DELIVER', occurredAt: new Date().toISOString(), payload: { characterId: CR.pub, shipmentId: S.ship, damagePct: 0 } };
    const d1 = await bridge(ev).expect(200); expect(d1.body.status).toBe('ACCEPTED');
    const d2 = await bridge(ev).expect(200); expect(d2.body.replayed).toBe(true);
  });

  it('8. a bolt átveszi az árut: készlet a bolt telephelyén, áruérték + áfa, fuvardíj a fuvarozónak', async () => {
    const a0 = await bizBal(S.alfa), b0 = await bizBal(S.beta), g0 = await bizBal(S.gamma), t0 = await sysBal('TAX_REVENUE');
    const r = await http.post(`/api/shipments/${S.ship}/receive`).set(auth(R.token)).send({ characterId: R.cid }).expect(200);
    expect(r.body.goods).toBe('48000'); expect(r.body.vat).toBe('12960');
    expect(await stockOf(S.shopSite, 'LISZT')).toBe(160n);
    expect((await bizBal(S.alfa)) - a0).toBe(48000n);
    expect(b0 - (await bizBal(S.beta))).toBe(60960n);
    expect((await bizBal(S.gamma)) - g0).toBe(40000n);
    expect((await sysBal('TAX_REVENUE')) - t0).toBe(12960n);
    const again = await http.post(`/api/shipments/${S.ship}/receive`).set(auth(R.token)).send({ characterId: R.cid }).expect(200);
    expect(again.body.replayed).toBe(true);
    expect(await stockOf(S.shopSite, 'LISZT')).toBe(160n);
    const h = await http.get(`/api/shipments/${S.ship}/history?characterId=${R.cid}`).set(auth(R.token)).expect(200);
    expect(h.body.events.map((e: any) => e.status)).toEqual(expect.arrayContaining(['OPEN', 'ACCEPTED', 'IN_TRANSIT', 'DELIVERED', 'RECEIVED']));
  });

  it('9–10. másik játékos vásárol a boltban (atomi): áru az inventoryba, bevétel a cégnek, áfa az államnak, nyugta', async () => {
    const sh = await http.post(`/api/shops/open/${S.beta}`).set(auth(R.token)).send({ characterId: R.cid, siteId: S.shopSite, shopType: 'ELELMISZER', name: 'Béta ABC' }).expect(200);
    S.shop = sh.body.publicId;
    await http.post(`/api/shops/${S.shop}/prices`).set(auth(R.token)).send({ characterId: R.cid, itemCode: 'LISZT', price: '450' }).expect(200);
    await http.post('/api/bank/card').set(auth(B.token)).send({ characterId: B.cid }).expect(200);
    const b0 = await charBank(B), biz0 = await bizBal(S.beta), t0 = await sysBal('TAX_REVENUE');
    const r = await http.post(`/api/shops/${S.shop}/buy`).set(auth(B.token)).send({ characterId: B.cid, itemCode: 'LISZT', quantity: 3, payMethod: 'CARD', idempotencyKey: key() }).expect(200);
    expect(r.body.receipt).toMatch(/^NYU-/);
    const vat = (1350n * 2700n) / 12700n;
    expect(b0 - (await charBank(B))).toBe(1350n);
    expect((await bizBal(S.beta)) - biz0).toBe(1350n - vat);
    expect((await sysBal('TAX_REVENUE')) - t0).toBe(vat);
    expect(await stockOf(S.shopSite, 'LISZT')).toBe(157n);
    const inv = await pg.query(`SELECT COALESCE(SUM(i.quantity),0)::int q FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.kind='CHARACTER' AND c.ref_id=$1 AND i.item_code='LISZT'`, [B.uuid]);
    expect(inv.rows[0].q).toBe(3);
    // manipulált ár mező → 400; saját boltban nem vásárolhat
    expect((await http.post(`/api/shops/${S.shop}/buy`).set(auth(B.token)).send({ characterId: B.cid, itemCode: 'LISZT', quantity: 1, payMethod: 'CARD', price: '1', idempotencyKey: key() })).status).toBe(400);
    expect((await http.post(`/api/shops/${S.shop}/buy`).set(auth(R.token)).send({ characterId: R.cid, itemCode: 'LISZT', quantity: 1, payMethod: 'CASH', idempotencyKey: key() })).body.code).toBe('OWN_SHOP');
  });

  it('11. a dolgozó bért kap (munkaidő a Mock Adapterből), a munkáltató számlájáról; az állam megkapja az SZJA-t és a járulékokat', async () => {
    // éles (nem teszt) fiók nem használhatja a webes mock adaptert
    const live = await http.post('/api/jobs/mock-shift').set(auth(B.token)).send({ characterId: B.cid, contractId: S.contract, action: 'START' });
    expect(live.status).toBe(403);
    await http.post('/api/jobs/mock-shift').set(auth(W.token)).send({ characterId: W.cid, contractId: S.contract, action: 'START' }).expect(200);
    await http.post('/api/jobs/mock-shift').set(auth(W.token)).send({ characterId: W.cid, contractId: S.contract, action: 'END', minutes: 120 }).expect(200);
    const unauth = await http.post(`/api/businesses/${S.alfa}/payroll`).set(auth(W.token)).send({ characterId: W.cid, idempotencyKey: key() });
    expect(unauth.status).toBe(403);
    const w0 = await charBank(W), a0 = await bizBal(S.alfa), t0 = await sysBal('TAX_REVENUE');
    const k = key();
    const r = await http.post(`/api/businesses/${S.alfa}/payroll`).set(auth(A.token)).send({ characterId: A.cid, idempotencyKey: k }).expect(200);
    const gross = 4800n, it = 720n, ee = 888n, er = 624n;
    expect(r.body.gross).toBe(gross.toString());
    expect((await charBank(W)) - w0).toBe(gross - it - ee);
    expect(a0 - (await bizBal(S.alfa))).toBe(gross + er);
    expect((await sysBal('TAX_REVENUE')) - t0).toBe(it + ee + er);
    const again = await http.post(`/api/businesses/${S.alfa}/payroll`).set(auth(A.token)).send({ characterId: A.cid, idempotencyKey: k }).expect(200);
    expect(again.body.replayed).toBe(true);
    const none = await http.post(`/api/businesses/${S.alfa}/payroll`).set(auth(A.token)).send({ characterId: A.cid, idempotencyKey: key() }).expect(200);
    expect(none.body.paid).toBe(0);
    expect((await charBank(W)) - w0).toBe(gross - it - ee);
  });

  it('12. állami beszerzés (Kincstár → cég) és vállalkozási adó: a nyereség után, időszakonként egyszer', async () => {
    const period = new Date().toISOString().slice(0, 7);
    const t0 = await sysBal('TREASURY'), a0 = await bizBal(S.alfa);
    const pr = await http.post('/api/owner/economy/pay-business').set(auth(owner.token)).send({ kind: 'PROCUREMENT', businessId: S.alfa, amount: '500000', description: 'Liszt a közétkeztetésnek', reason: 'állami beszerzés teszt', idempotencyKey: key() }).expect(200);
    expect(pr.body.publicId).toMatch(/^ALB-/);
    expect((await bizBal(S.alfa)) - a0).toBe(500000n); expect(t0 - (await sysBal('TREASURY'))).toBe(500000n);
    const r1 = await http.post('/api/owner/economy/business-tax').set(auth(owner.token)).send({ period }).expect(200);
    const r2 = await http.post('/api/owner/economy/business-tax').set(auth(owner.token)).send({ period }).expect(200);
    expect(r1.body.charged).toBeGreaterThanOrEqual(1); expect(r2.body.charged).toBe(0);
    const budget = await http.get(`/api/stats/budget?period=${period}`).expect(200);
    expect(BigInt(budget.body.totalIncome)).toBeGreaterThan(0n);
  });

  it('13–14. minden pénz visszakövethető (kettős könyvvitel, hash-lánc), minden készlet auditálható', async () => {
    const sum = await pg.query('SELECT COALESCE(SUM(balance),0)::text s FROM ledger_accounts');
    expect(sum.rows[0].s).toBe('0');
    const v = await http.get('/api/admin/economy/verify').set(auth(owner.token)).expect(200);
    expect(v.body.ok).toBe(true);
    const unbalanced = await pg.query('SELECT entry_id FROM postings GROUP BY entry_id HAVING SUM(amount) <> 0');
    expect(unbalanced.rowCount).toBe(0);
    const st = await pg.query(`SELECT s.site_id, s.item_code, s.quantity::text q, COALESCE((SELECT SUM(delta) FROM stock_movements m WHERE m.site_id=s.site_id AND m.item_code=s.item_code AND m.reason<>'SHIPMENT_LOSS'),0)::text m FROM stock s`);
    for (const r of st.rows) expect(r.m).toBe(r.q);
    expect((await pg.query('SELECT count(*)::int n FROM stock WHERE quantity<0')).rows[0].n).toBe(0);
    // stock_movements append-only
    await expect(pg.query('UPDATE stock_movements SET delta=999')).rejects.toThrow();
  });

  it('15. a statisztikák frissülnek – kevés ügyletnél „elégtelen adat”', async () => {
    const o = await http.get('/api/stats/overview').expect(200);
    expect(+o.body.businesses.active).toBe(3);
    expect(o.body.cpi.available).toBe(false); expect(o.body.cpi.status).toBe('ELÉGTELEN ADAT');
    expect(o.body.cpi.priceLevels.find((p: any) => p.item === 'LISZT').avgPrice).toBe(450);
    expect(o.body.unemployment.available).toBe(true);
    expect(o.body.wages.available).toBe(false);
    expect(o.body.money.moneySupply).toBe('100000000000');
  });

  it('16. az adatok újraindítás után is megmaradnak; az ütemező nem fizet / gyárt duplán', async () => {
    const before = { a: await bizBal(S.alfa), b: await bizBal(S.beta), stock: await stockOf(S.shopSite, 'LISZT'), w: await charBank(W) };
    await app.close();
    app = await createApp(); await app.init(); http = request(app.getHttpServer());
    await time().tick(200, { kinds: ['PRODUCTION_COMPLETE', 'PAYROLL_AUTO'] });
    expect(await bizBal(S.alfa)).toBe(before.a); expect(await bizBal(S.beta)).toBe(before.b);
    expect(await stockOf(S.shopSite, 'LISZT')).toBe(before.stock); expect(await charBank(W)).toBe(before.w);
    const d = await http.get(`/api/businesses/${S.alfa}?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    expect(d.body.name || d.body.business?.name).toBe('Alfa Malom Kft.');
    expect((await http.get(`/api/jobs/mine?characterId=${W.cid}`).set(auth(W.token)).expect(200)).body.payslips).toHaveLength(1);
  });
});

describe('14. kötelező biztonsági és konkurens esetek', () => {
  it('párhuzamos vásárlás korlátozott készletre: soha nem megy mínuszba, pontosan a készletnyi siker', async () => {
    await pg.query(`UPDATE bank_cards SET daily_limit=50000000`);
    // tesztkörnyezet: a vevők hordozókapacitása megemelve (a 30 kg-os karakterkorlát nem ennek a tesztnek a tárgya)
    await pg.query(`UPDATE containers SET capacity_g=10000000 WHERE kind='CHARACTER' AND ref_id = ANY($1::uuid[])`, [[B.uuid, W.uuid, CR.uuid]]);
    // készlet levitele 5-re egy belső mozgatás nélkül: 152 db-ot megvesz B kártyával 50-es tételekben
    const left = Number(await stockOf(S.shopSite, 'LISZT'));
    let rest = left - 5;
    while (rest > 0) { const q = Math.min(50, rest); await http.post(`/api/shops/${S.shop}/buy`).set(auth(B.token)).send({ characterId: B.cid, itemCode: 'LISZT', quantity: q, payMethod: 'CARD', idempotencyKey: key() }).expect((r: any) => { if (r.status !== 200) throw new Error(JSON.stringify(r.body)); }); rest -= q; }
    // B inventory-kapacitás miatt: a párhuzamos vevők W, CR, A (teszt-pénzzel)
    await grant(W, '100000'); await grant(CR, '100000');
    for (const p of [W, CR]) await http.post('/api/bank/card').set(auth(p.token)).send({ characterId: p.cid }).expect(200);
    await pg.query(`UPDATE bank_cards SET daily_limit=50000000`);
    const reqs = [] as any[];
    for (let i = 0; i < 12; i++) { const p = [W, CR][i % 2]; reqs.push(http.post(`/api/shops/${S.shop}/buy`).set(auth(p.token)).send({ characterId: p.cid, itemCode: 'LISZT', quantity: 1, payMethod: 'CARD', idempotencyKey: key() })); }
    const res = await Promise.all(reqs);
    expect(res.filter((r) => r.status === 200)).toHaveLength(5);
    expect(res.filter((r) => r.status !== 200).every((r) => r.body.code === 'INSUFFICIENT_STOCK')).toBe(true);
    expect(await stockOf(S.shopSite, 'LISZT')).toBe(0n);
  });

  it('pénz- és tárgyduplikáció: ugyanaz a kulcs párhuzamosan → egy nyugta, egy terhelés', async () => {
    await http.post(`/api/businesses/${S.alfa}/import`).set(auth(A.token)).send({ characterId: A.cid, sourceCode: S.buzaSrc, quantity: 10, siteId: S.factorySite, idempotencyKey: key() }).expect(200);
    const k = key(); const b0 = await bizBal(S.alfa);
    const res = await Promise.all(Array.from({ length: 8 }, () => http.post(`/api/businesses/${S.alfa}/import`).set(auth(A.token)).send({ characterId: A.cid, sourceCode: S.buzaSrc, quantity: 5, siteId: S.factorySite, idempotencyKey: k })));
    expect(res.every((r) => r.status === 200)).toBe(true);
    expect(res.filter((r) => r.body.replayed === false)).toHaveLength(1);
    expect(await stockOf(S.factorySite, 'BUZA')).toBe(15n);
    const src = (await http.get('/api/production/sources')).body.items.find((s: any) => s.code === S.buzaSrc);
    expect(b0 - (await bizBal(S.alfa))).toBe((BigInt(src.unit_price) * 5n * 12700n) / 10000n);
  });

  it('jogosulatlan hozzáférés: idegen cég, tulajdonosi végpont, hamis bridge-aláírás, mock adapter éles fiókon', async () => {
    expect((await http.post(`/api/businesses/${S.alfa}/import`).set(auth(B.token)).send({ characterId: B.cid, sourceCode: S.buzaSrc, quantity: 1, siteId: S.factorySite, idempotencyKey: key() })).status).toBe(403);
    expect((await http.get(`/api/businesses/${S.alfa}/transactions?characterId=${B.cid}`).set(auth(B.token))).status).toBe(403);
    expect((await http.post(`/api/businesses/${S.alfa}/dividend`).set(auth(W.token)).send({ characterId: W.cid, amount: '1000', idempotencyKey: key() })).status).toBe(403);
    expect((await http.patch('/api/owner/economy/catalog/recipes/ORLES').set(auth(B.token)).send({ changes: { output_qty: 9999 }, reason: 'csalás próbája' })).status).toBe(403);
    expect((await http.post('/api/owner/economy/pay-business').set(auth(A.token)).send({ kind: 'SUBSIDY', businessId: S.alfa, amount: '1000000', description: 'x', reason: 'csalás próbája', idempotencyKey: key() })).status).toBe(403);
    const fake = await http.post('/api/bridge/v1/events').set('X-Bridge-Key', bridgeKey).set('X-Bridge-Timestamp', String(Math.floor(Date.now() / 1000))).set('X-Bridge-Signature', 'a'.repeat(64))
      .send({ eventId: key(), apiVersion: '1', type: 'CHARACTER_STATE', occurredAt: new Date().toISOString(), payload: { characterId: A.pub } });
    expect(fake.status).toBe(401);
    // MOCK adapter éles (nem teszt) játékos vagyonára: elutasítva és naplózva
    const r = await bridge({ eventId: key(), apiVersion: '1', type: 'RETAIL_PURCHASE', occurredAt: new Date().toISOString(), payload: { characterId: B.pub, shopId: S.shop, itemCode: 'LISZT', quantity: 1 } }).expect(200);
    expect(r.body.status).toBe('REJECTED'); expect(r.body.error).toMatch(/MOCK_LIVE_ACCOUNT/);
    // tulajdonosi katalógus-módosítás indoklás nélkül → 400; indoklással → audit
    expect((await http.patch('/api/owner/economy/catalog/recipes/ORLES').set(auth(owner.token)).send({ changes: { quality: 90 } })).status).toBe(400);
    await http.patch('/api/owner/economy/catalog/recipes/ORLES').set(auth(owner.token)).send({ changes: { quality: 90 }, reason: 'minőségjavítás teszt' }).expect(200);
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='catalog.recipes.update'`)).rows[0].n).toBe(1);
  });

  it('hitelezés: tőkeemelt bank, folyósítás, törlesztés ütemezett eseményből egyszer, nincs rejtett pénzteremtés', async () => {
    await http.post('/api/owner/economy/bank/capitalize').set(auth(owner.token)).send({ amount: '50000000', reason: 'banki tőke teszthez', idempotencyKey: key() }).expect(200);
    const issued0 = await sysBal('ISSUANCE');
    const a0 = await charBank(A);
    // munkajövedelem nélkül a hitelbírálat elutasít (indoklással)
    const rej = await http.post('/api/bank/loans').set(auth(A.token)).send({ characterId: A.cid, productCode: 'SZEMELYI', amount: '500000', termMonths: 12, idempotencyKey: key() }).expect(200);
    expect(rej.body.approved).toBe(false); expect(rej.body.reasons.join(' ')).toMatch(/munkajövedelem/);
    // a tulajdonos (indoklással, auditálva) lazít a minimális pontszámon
    await http.patch('/api/owner/economy/catalog/loan-products/SZEMELYI').set(auth(owner.token)).send({ changes: { min_score: 400 }, reason: 'hitelpolitika lazítása teszthez' }).expect(200);
    const r = await http.post('/api/bank/loans').set(auth(A.token)).send({ characterId: A.cid, productCode: 'SZEMELYI', amount: '500000', termMonths: 12, idempotencyKey: key() }).expect(200);
    expect(r.body.approved).toBe(true); expect(r.body.creditCreated).toBe('0');
    expect((await charBank(A)) - a0).toBe(500000n);
    expect(await sysBal('ISSUANCE')).toBe(issued0);
    const loan = (await pg.query('SELECT id FROM loans WHERE public_id=$1', [r.body.loan])).rows[0].id;
    expect((await pg.query('SELECT count(*)::int n FROM loan_installments WHERE loan_id=$1', [loan])).rows[0].n).toBe(12);
    await pg.query(`UPDATE scheduled_events SET run_at=now() - interval '1 second' WHERE idem_key=$1`, [`loan-inst:${loan}:1`]);
    const before = await charBank(A);
    await time().tick(50, { plan: false, kinds: ['LOAN_INSTALLMENT'] });
    const ev = (await pg.query('SELECT id FROM scheduled_events WHERE idem_key=$1', [`loan-inst:${loan}:1`])).rows[0].id;
    await time().forceRun(Number(ev));
    const inst = BigInt(r.body.installment);
    expect(before - (await charBank(A))).toBe(inst);
    expect((await pg.query(`SELECT status FROM loan_installments WHERE loan_id=$1 AND seq=1`, [loan])).rows[0].status).toBe('PAID');
    // likviditási szabály: a tartalékon túl (keret = 0) nem teremthet pénzt
    const big = await http.post('/api/bank/loans').set(auth(A.token)).send({ characterId: A.cid, productCode: 'VALLALKOZASI', businessId: S.alfa, amount: '60000000', termMonths: 24, idempotencyKey: key() });
    expect([400, 409]).toContain(big.status);
    expect(await sysBal('ISSUANCE')).toBe(issued0);
  });

  it('ismétlődő ütemezett események: tervezés idempotens, havi telephelydíj egyszer', async () => {
    const t = time();
    await t.plan(); await t.plan();
    const dup = await pg.query('SELECT idem_key, count(*) FROM scheduled_events GROUP BY idem_key HAVING count(*)>1');
    expect(dup.rowCount).toBe(0);
    await http.patch('/api/admin/settings/auto_charges_enabled').set(auth(owner.token)).send({ value: 1, reason: 'automatikus terhelés teszthez' }).expect(200);
    const before = await bizBal(S.alfa);
    const r1 = await t.handlers.SITE_RENT({ period: '2099-01' }); const r2 = await t.handlers.SITE_RENT({ period: '2099-01' });
    expect(r1.charged).toBeGreaterThan(0);
    const rent = BigInt((await pg.query(`SELECT COALESCE(SUM(s.monthly_rent),0)::text r FROM business_sites s JOIN businesses b ON b.id=s.business_id WHERE b.public_id=$1 AND s.active`, [S.alfa])).rows[0].r);
    expect(before - (await bizBal(S.alfa))).toBe(rent);
    void r2;
  });
});
