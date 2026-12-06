/**
 * CORE ENGINE 2.0 – tulajdonrendszer integrációs tesztjei (valódi PostgreSQL + Redis).
 * Lefedi a 16. pont elfogadási kritériumait és a 13. pont kötelező biztonsági eseteit.
 */
import request from 'supertest';
import { Client } from 'pg';
import { freshDb, env, newUser, TEST_DB } from './helpers';

env();
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');

let app: any; let http: any; let pg: Client;
let owner: { token: string; id: string };
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `k-${Math.random().toString(36).slice(2)}-${Date.now()}`;
type P = { token: string; userId: string; cid: string; name: string };
const NAMES = ['Bence', 'Dániel', 'Gergő', 'Máté', 'Ákos', 'Levente', 'Zoltán', 'Péter', 'Balázs', 'Tamás'];
let ni = 0;

async function makePlayer(): Promise<P> {
  const u = await newUser(app);
  const me = await http.get('/api/auth/me').set(auth(u.token)).expect(200);
  await http.post(`/api/admin/users/${me.body.id}/role`).set(auth(owner.token)).send({ role: 'PLAYER', reason: 'teszt felvétel' }).expect(200);
  const c = await http.post('/api/characters').set(auth(u.token)).send({ lastName: 'Teszt', firstName: NAMES[ni++ % NAMES.length], birthDate: '1995-05-05', gender: 'FERFI', address: 'XIII. kerület, Teszt utca 1.' }).expect(201);
  return { token: u.token, userId: me.body.id, cid: c.body.id, name: u.name };
}
const bal = async (p: P) => {
  const r = await http.get(`/api/economy/${p.cid}/summary`).set(auth(p.token)).expect(200);
  const by = Object.fromEntries(r.body.accounts.map((a: any) => [a.kind, BigInt(a.balance)]));
  return { cash: by.CASH as bigint, bank: by.CHECKING as bigint };
};
const grant = (p: P, amount: string) => http.post('/api/admin/economy/grant').set(auth(owner.token)).send({ characterId: p.cid, amount, reason: 'Teszt tőke', idempotencyKey: key() }).expect(200);
async function stateProperty(name: string, price: string, extra: any = {}) {
  const r = await http.post('/api/admin/map/locations').set(auth(owner.token)).send({ type: 'APARTMENT', name, address: `XIII. kerület, ${name} 5.`, district: 'XIII.', x: 500.5, y: 480.25,
    property: { listPrice: price, rooms: 3, sizeM2: 72, garageCapacity: 1, storageKg: 300, utilitiesMonthly: '25000' }, reason: 'teszt ingatlan', ...extra }).expect(201);
  return r.body as { id: string; publicId: string; property: { id: string; public_id: string } };
}

let A: P, B: P, C: P;
beforeAll(async () => {
  await freshDb();
  await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); http = request(app.getHttpServer());
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner' });
  await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner'`);
  const l = await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner', password: o.password }).expect(200);
  const me = await http.get('/api/auth/me').set(auth(l.body.accessToken));
  owner = { token: l.body.accessToken, id: me.body.id };
  await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '100000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-initial-002' }).expect(200);
  A = await makePlayer(); B = await makePlayer(); C = await makePlayer();
  await grant(A, '200000000'); await grant(B, '200000000'); await grant(C, '50000000');
});
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('Járműrendszer', () => {
  it('autóvásárlás NFt-ért → megjelenik a Járműveim listában, pontos levonás, főkönyvi tétel', async () => {
    const cat = await http.get('/api/vehicles/catalog').set(auth(A.token)).expect(200);
    const m = cat.body.items.find((x: any) => x.code === 'PANNON_SEDAN');
    const before = await bal(A);
    const r = await http.post('/api/vehicles/buy').set(auth(A.token)).send({ characterId: A.cid, modelCode: 'PANNON_SEDAN', color: 'Piros', idempotencyKey: key() }).expect(200);
    expect(r.body.plate).toMatch(/^[A-Z]{2} [A-Z]{2}-\d{3}$/);
    const after = await bal(A);
    expect(before.bank - after.bank).toBe(BigInt(m.price));
    const list = await http.get(`/api/vehicles?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    const v = list.body.items.find((x: any) => x.id === r.body.vehicleId);
    expect(v.vin).toHaveLength(17); expect(v.color).toBe('Piros'); expect(v.registrationNo).toMatch(/^[A-Z]{2}\d{6}$/);
    const e = await pg.query(`SELECT type FROM journal_entries WHERE id=$1`, [r.body.entryId]);
    expect(e.rows[0].type).toBe('PURCHASE');
    const d = await http.get(`/api/vehicles/${v.id}?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    expect(d.body.history[0].kind).toBe('STATE_PURCHASE');
  });

  it('manipulált kliensoldali ár: ár mező elutasítva, eltérő várt ár → 409', async () => {
    const r = await http.post('/api/vehicles/buy').set(auth(A.token)).send({ characterId: A.cid, modelCode: 'PANNON_CITY', price: '1', idempotencyKey: key() });
    expect(r.status).toBe(400);
    const r2 = await http.post('/api/vehicles/buy').set(auth(A.token)).send({ characterId: A.cid, modelCode: 'PANNON_CITY', expectedPrice: '1', idempotencyKey: key() }).expect(409);
    expect(r2.body.code).toBe('PRICE_CHANGED');
  });

  it('többször elküldött vásárlás (ugyanaz a kulcs, párhuzamosan) → egy jármű, egy terhelés', async () => {
    const k = key(); const before = await bal(B);
    const rs = await Promise.all([0, 1, 2].map(() => http.post('/api/vehicles/buy').set(auth(B.token)).send({ characterId: B.cid, modelCode: 'PANNON_CITY', idempotencyKey: k })));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    expect(rs.filter((r) => r.body.replayed).length).toBe(2);
    const after = await bal(B);
    expect(before.bank - after.bank).toBe(3200000n);
    const n = await pg.query(`SELECT COUNT(*)::int n FROM vehicles v JOIN characters c ON c.id=v.owner_character_id WHERE c.public_id=$1 AND v.model_code='PANNON_CITY'`, [B.cid]);
    expect(n.rows[0].n).toBe(1);
  });

  it('negatív egyenleg nem jöhet létre: fedezet nélkül nincs jármű (teljes visszagörgetés)', async () => {
    const poor = await makePlayer();
    const r = await http.post('/api/vehicles/buy').set(auth(poor.token)).send({ characterId: poor.cid, modelCode: 'HUNNIA_V12', idempotencyKey: key() }).expect(400);
    expect(r.body.code).toBe('INSUFFICIENT_FUNDS');
    const n = await pg.query(`SELECT COUNT(*)::int n FROM vehicles v JOIN characters c ON c.id=v.owner_character_id WHERE c.public_id=$1`, [poor.cid]);
    expect(n.rows[0].n).toBe(0);
  });

  it('másik játékos adatai és járművei nem érhetők el, nem adhatók át', async () => {
    const list = await http.get(`/api/vehicles?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    const vid = list.body.items[0].id;
    await http.get(`/api/vehicles?characterId=${A.cid}`).set(auth(B.token)).expect(403);
    await http.get(`/api/economy/${A.cid}/summary`).set(auth(B.token)).expect(403);
    await http.post(`/api/vehicles/${vid}/gift`).set(auth(B.token)).send({ characterId: B.cid, to: B.cid }).expect(404);
    await http.post('/api/market/listings').set(auth(B.token)).send({ characterId: B.cid, assetType: 'VEHICLE', assetId: vid, price: '1000000', title: 'Nem az enyém' }).expect(403);
    // B nem tud A karakterének nevében vásárolni sem
    await http.post('/api/vehicles/buy').set(auth(B.token)).send({ characterId: A.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() }).expect(403);
  });

  it('ajándékozás (tulajdonátruházás pénz nélkül) és biztosítás', async () => {
    const r = await http.post('/api/vehicles/buy').set(auth(A.token)).send({ characterId: A.cid, modelCode: 'CSEPEL_250', idempotencyKey: key() }).expect(200);
    const ins = await http.post(`/api/vehicles/${r.body.vehicleId}/insure`).set(auth(A.token)).send({ characterId: A.cid, days: 30, idempotencyKey: key() }).expect(200);
    // CORE 10.1 – szándékos változás: értékarányos KGFB (ins_pricing_mode=1) az 1500 NFt/nap átalány (45000) helyett.
    // CSEPEL_250 (MOTOR): (110 alap + értékrész) × 0,85 bonus = 114 NFt/nap × 30 nap = 3420.
    expect(ins.body.paid).toBe('3420');
    await http.post(`/api/vehicles/${r.body.vehicleId}/gift`).set(auth(A.token)).send({ characterId: A.cid, to: C.cid }).expect(200);
    const cl = await http.get(`/api/vehicles?characterId=${C.cid}`).set(auth(C.token)).expect(200);
    expect(cl.body.items.some((v: any) => v.id === r.body.vehicleId)).toBe(true);
    const h = await pg.query(`SELECT kind FROM ownership_history WHERE asset_id=$1 ORDER BY id`, [r.body.vehicleId]);
    expect(h.rows.map((x) => x.kind)).toEqual(['STATE_PURCHASE', 'GIFT']);
  });
});

describe('Ingatlanrendszer és térkép', () => {
  let prop: any;
  it('a tulajdonos térképszerkesztővel ingatlant hoz létre; a játékosok a térképen látják', async () => {
    prop = await stateProperty('Dagály lakópark', '45000000');
    expect(prop.publicId).toMatch(/^HLY-\d{6}$/);
    const m = await http.get(`/api/map/locations?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    const l = m.body.items.find((x: any) => x.publicId === prop.publicId);
    expect(l.property.ownership).toBe('STATE_FOR_SALE'); expect(l.property.price).toBe('45000000');
    expect(l.x).toBeCloseTo(500.5);
    // játékos nem szerkeszthet térképet
    await http.post('/api/admin/map/locations').set(auth(A.token)).send({ type: 'BANK', name: 'Hamis bank', x: 1, y: 1 }).expect(403);
  });

  it('két játékos egyszerre veszi ugyanazt az ingatlant → pontosan egy sikeres', async () => {
    const [ra, rb] = await Promise.all([
      http.post(`/api/properties/${prop.property.public_id}/buy`).set(auth(A.token)).send({ characterId: A.cid, idempotencyKey: key() }),
      http.post(`/api/properties/${prop.property.public_id}/buy`).set(auth(B.token)).send({ characterId: B.cid, idempotencyKey: key() }),
    ]);
    expect([ra.status, rb.status].sort()).toEqual([200, 409]);
    const winner = ra.status === 200 ? A : B; const loser = winner === A ? B : A;
    const mine = await http.get(`/api/properties?characterId=${winner.cid}`).set(auth(winner.token)).expect(200);
    expect(mine.body.items.find((p: any) => p.publicId === prop.property.public_id).ownership).toBe('MINE');
    // a térképen: a nyertesnek MINE, a másiknak PRIVATE, a tulajdonos neve nem látszik
    const mw = await http.get(`/api/map/locations?characterId=${winner.cid}`).set(auth(winner.token));
    const ml = await http.get(`/api/map/locations?characterId=${loser.cid}`).set(auth(loser.token));
    expect(mw.body.items.find((x: any) => x.publicId === prop.publicId).property.ownership).toBe('MINE');
    const other = ml.body.items.find((x: any) => x.publicId === prop.publicId).property;
    expect(other.ownership).toBe('PRIVATE'); expect(other.owner).toBeUndefined();
    // a személyzet látja a tulajdonost
    const staff = await http.get('/api/map/locations').set(auth(owner.token));
    expect(staff.body.items.find((x: any) => x.publicId === prop.publicId).property.owner).toContain(winner.cid);
    prop.winner = winner;
  });

  it('garázs: jármű beállítása kapacitásig, rezsifizetés', async () => {
    const w: P = prop.winner;
    const v1 = await http.post('/api/vehicles/buy').set(auth(w.token)).send({ characterId: w.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() }).expect(200);
    const v2 = await http.post('/api/vehicles/buy').set(auth(w.token)).send({ characterId: w.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() }).expect(200);
    await http.post(`/api/vehicles/${v1.body.vehicleId}/park`).set(auth(w.token)).send({ characterId: w.cid, propertyId: prop.property.public_id }).expect(200);
    const full = await http.post(`/api/vehicles/${v2.body.vehicleId}/park`).set(auth(w.token)).send({ characterId: w.cid, propertyId: prop.property.public_id }).expect(400);
    expect(full.body.code).toBe('GARAGE_FULL');
    const u = await http.post(`/api/properties/${prop.property.public_id}/utilities`).set(auth(w.token)).send({ characterId: w.cid, idempotencyKey: key() }).expect(200);
    expect(u.body.paid).toBe('25000');
  });

  it('a térképi adatok szerkesztési előzménye naplózott, indoklás nélkül nem módosítható', async () => {
    await http.patch(`/api/admin/map/locations/${prop.publicId}`).set(auth(owner.token)).send({ name: 'Dagály Residence' }).expect(400);
    await http.patch(`/api/admin/map/locations/${prop.publicId}`).set(auth(owner.token)).send({ name: 'Dagály Residence', reason: 'átnevezés' }).expect(200);
    const h = await http.get(`/api/admin/map/locations/${prop.publicId}/history`).set(auth(owner.token)).expect(200);
    expect(h.body.map((x: any) => x.action)).toEqual(['UPDATE', 'CREATE']);
    // magántulajdonú ingatlan helyszíne nem törölhető
    await http.delete(`/api/admin/map/locations/${prop.publicId}?reason=próba`).set(auth(owner.token)).expect(409);
  });
});

describe('Inventory', () => {
  it('bolti vásárlás, átadás másik játékosnak, darabszám-megmaradás', async () => {
    const before = await bal(A);
    await http.post('/api/inventory/shop').set(auth(A.token)).send({ characterId: A.cid, itemCode: 'VIZ', quantity: 10, idempotencyKey: key() }).expect(200);
    expect(before.cash - (await bal(A)).cash).toBe(3000n);
    const inv = await http.get(`/api/inventory?characterId=${A.cid}`).set(auth(A.token)).expect(200);
    const water = inv.body.items.find((i: any) => i.code === 'VIZ');
    expect(water.quantity).toBe(10);
    await http.post('/api/inventory/transfer').set(auth(A.token)).send({ characterId: A.cid, instanceId: water.id, quantity: 4, to: B.cid, idempotencyKey: key() }).expect(200);
    const ib = await http.get(`/api/inventory?characterId=${B.cid}`).set(auth(B.token)).expect(200);
    expect(ib.body.items.find((i: any) => i.code === 'VIZ').quantity).toBe(4);
    // B nem nyúlhat A tárgyához; többet nem adhat át, mint amennyi van
    await http.post('/api/inventory/transfer').set(auth(B.token)).send({ characterId: B.cid, instanceId: water.id, quantity: 1, to: C.cid, idempotencyKey: key() }).expect(404);
    const over = await http.post('/api/inventory/transfer').set(auth(A.token)).send({ characterId: A.cid, instanceId: water.id, quantity: 7, to: B.cid, idempotencyKey: key() }).expect(400);
    expect(over.body.code).toBe('NOT_ENOUGH');
  });

  it('tárgyduplikáció ellen: párhuzamos átadások összege sosem haladja meg a készletet', async () => {
    await http.post('/api/inventory/shop').set(auth(C.token)).send({ characterId: C.cid, itemCode: 'KENYER', quantity: 10, idempotencyKey: key() }).expect(200);
    const inv = await http.get(`/api/inventory?characterId=${C.cid}`).set(auth(C.token));
    const bread = inv.body.items.find((i: any) => i.code === 'KENYER');
    const rs = await Promise.all(Array.from({ length: 8 }, () => http.post('/api/inventory/transfer').set(auth(C.token)).send({ characterId: C.cid, instanceId: bread.id, quantity: 3, to: A.cid, idempotencyKey: key() })));
    const ok = rs.filter((r) => r.status === 200).length;
    expect(ok).toBe(3);
    const total = await pg.query(`SELECT COALESCE(SUM(quantity),0)::int s FROM item_instances WHERE item_code='KENYER'`);
    expect(total.rows[0].s).toBe(10);
    // ugyanaz a kulcs kétszer → egyszer hajtódik végre
    const inv2 = await http.get(`/api/inventory?characterId=${A.cid}`).set(auth(A.token));
    const ab = inv2.body.items.find((i: any) => i.code === 'KENYER');
    const k = key();
    const [x, y] = await Promise.all([0, 1].map(() => http.post('/api/inventory/transfer').set(auth(A.token)).send({ characterId: A.cid, instanceId: ab.id, quantity: 1, to: B.cid, idempotencyKey: k })));
    expect([x.body.replayed, y.body.replayed].filter(Boolean).length).toBe(1);
    const t2 = await pg.query(`SELECT COALESCE(SUM(quantity),0)::int s FROM item_instances WHERE item_code='KENYER'`);
    expect(t2.rows[0].s).toBe(10);
  });

  it('kapacitáskorlát: a karakter nem vihet többet 30 kg-nál', async () => {
    const r = await http.post('/api/inventory/shop').set(auth(C.token)).send({ characterId: C.cid, itemCode: 'BENZINKANNA', quantity: 8, idempotencyKey: key() }).expect(400);
    expect(r.body.code).toBe('CAPACITY');
  });
});

describe('NEMESIS Marketplace', () => {
  let carId: string; let listing: any;
  it('A meghirdeti az autóját, B megvásárolja: pénz és tulajdonjog helyesen változik (díjjal)', async () => {
    const v = await http.post('/api/vehicles/buy').set(auth(A.token)).send({ characterId: A.cid, modelCode: 'DUNA_KOMBI', idempotencyKey: key() }).expect(200);
    carId = v.body.vehicleId;
    listing = (await http.post('/api/market/listings').set(auth(A.token)).send({ characterId: A.cid, assetType: 'VEHICLE', assetId: carId, price: '7500000', title: 'Duna Kombi, megkímélt' }).expect(201)).body;
    // ugyanaz a jármű nem hirdethető kétszer, és hirdetve nem ajándékozható
    await http.post('/api/market/listings').set(auth(A.token)).send({ characterId: A.cid, assetType: 'VEHICLE', assetId: carId, price: '7400000', title: 'Duplikált' }).expect(409);
    await http.post(`/api/vehicles/${carId}/gift`).set(auth(A.token)).send({ characterId: A.cid, to: C.cid }).expect(409);
    const s = await http.get('/api/market/listings?type=VEHICLE&q=duna').set(auth(B.token)).expect(200);
    expect(s.body.items.some((x: any) => x.publicId === listing.publicId)).toBe(true);
    const tax0 = BigInt((await pg.query(`SELECT balance FROM ledger_accounts WHERE kind='TAX_REVENUE'`)).rows[0].balance);
    const a0 = await bal(A), b0 = await bal(B);
    await http.post(`/api/market/listings/${listing.publicId}/buy`).set(auth(B.token)).send({ characterId: B.cid, idempotencyKey: key() }).expect(200);
    const a1 = await bal(A), b1 = await bal(B);
    const fee = 7500000n * 200n / 10000n;
    expect(b0.bank - b1.bank).toBe(7500000n);
    expect(a1.bank - a0.bank).toBe(7500000n - fee);
    expect(BigInt((await pg.query(`SELECT balance FROM ledger_accounts WHERE kind='TAX_REVENUE'`)).rows[0].balance) - tax0).toBe(fee);
    const bl = await http.get(`/api/vehicles?characterId=${B.cid}`).set(auth(B.token));
    expect(bl.body.items.some((x: any) => x.id === carId)).toBe(true);
    const al = await http.get(`/api/vehicles?characterId=${A.cid}`).set(auth(A.token));
    expect(al.body.items.some((x: any) => x.id === carId)).toBe(false);
    const h = await pg.query(`SELECT kind, price FROM ownership_history WHERE asset_id=$1 ORDER BY id`, [carId]);
    expect(h.rows.map((r) => r.kind)).toEqual(['STATE_PURCHASE', 'MARKET_SALE']);
    // a lezárt hirdetés újra nem vehető meg
    await http.post(`/api/market/listings/${listing.publicId}/buy`).set(auth(C.token)).send({ characterId: C.cid, idempotencyKey: key() }).expect(409);
  });

  it('ugyanazt a járművet nem vásárolhatja meg egyszerre két játékos', async () => {
    const lst = (await http.post('/api/market/listings').set(auth(B.token)).send({ characterId: B.cid, assetType: 'VEHICLE', assetId: carId, price: '8000000', title: 'Továbbadó Duna' }).expect(201)).body;
    const a0 = await bal(A), c0 = await bal(C);
    const [ra, rc] = await Promise.all([
      http.post(`/api/market/listings/${lst.publicId}/buy`).set(auth(A.token)).send({ characterId: A.cid, idempotencyKey: key() }),
      http.post(`/api/market/listings/${lst.publicId}/buy`).set(auth(C.token)).send({ characterId: C.cid, idempotencyKey: key() }),
    ]);
    expect([ra.status, rc.status].sort()).toEqual([200, 409]);
    const a1 = await bal(A), c1 = await bal(C);
    const paid = (a0.bank - a1.bank) + (c0.bank - c1.bank);
    expect(paid).toBe(8000000n); // csak a nyertes fizetett
    const owners = await pg.query(`SELECT c.public_id FROM vehicles v JOIN characters c ON c.id=v.owner_character_id WHERE v.id=$1`, [carId]);
    expect(owners.rows[0].public_id).toBe(ra.status === 200 ? A.cid : C.cid);
  });

  it('tárgyhirdetés ajánlattal: az eladó elfogadja, a csere az ajánlott áron atomi', async () => {
    await http.post('/api/inventory/shop').set(auth(A.token)).send({ characterId: A.cid, itemCode: 'KARORA', quantity: 1, payFrom: 'CHECKING', idempotencyKey: key() }).expect(200);
    const inv = await http.get(`/api/inventory?characterId=${A.cid}`).set(auth(A.token));
    const watch = inv.body.items.find((i: any) => i.code === 'KARORA');
    const lst = (await http.post('/api/market/listings').set(auth(A.token)).send({ characterId: A.cid, assetType: 'ITEM', assetId: watch.id, quantity: 1, price: '300000', title: 'Karóra' }).expect(201)).body;
    // hirdetett tárgy nem adható tovább
    await http.post('/api/inventory/transfer').set(auth(A.token)).send({ characterId: A.cid, instanceId: watch.id, quantity: 1, to: B.cid, idempotencyKey: key() }).expect(400);
    const off = await http.post(`/api/market/listings/${lst.publicId}/offers`).set(auth(C.token)).send({ characterId: C.cid, amount: '260000', message: 'Jó lesz így?' }).expect(201);
    await http.post(`/api/market/offers/${off.body.id}`).set(auth(C.token)).send({ characterId: C.cid, decision: 'ACCEPT' }).expect(403);
    const c0 = await bal(C);
    await http.post(`/api/market/offers/${off.body.id}`).set(auth(A.token)).send({ characterId: A.cid, decision: 'ACCEPT' }).expect(200);
    expect(c0.bank - (await bal(C)).bank).toBe(260000n);
    const ic = await http.get(`/api/inventory?characterId=${C.cid}`).set(auth(C.token));
    const got = ic.body.items.find((i: any) => i.code === 'KARORA');
    expect(got.serial).toBe(watch.serial); // a nem halmozható tárgy egyedi sorozatszáma megmarad
  });

  it('bérleti hirdetés: bérbevétel (díj + kaució), bérleti díj fizetés, megszüntetés kaució-visszatérítéssel', async () => {
    const p = await stateProperty('Bérlakás Kassák', '30000000', { district: 'XIII.' });
    await http.post(`/api/properties/${p.property.public_id}/buy`).set(auth(A.token)).send({ characterId: A.cid, idempotencyKey: key() }).expect(200);
    const lst = (await http.post('/api/market/listings').set(auth(A.token)).send({ characterId: A.cid, assetType: 'RENTAL', assetId: p.property.public_id, price: '150000', deposit: '300000', periodDays: 30, title: 'Kiadó 3 szobás lakás' }).expect(201)).body;
    const a0 = await bal(A), c0 = await bal(C);
    const r = await http.post(`/api/market/listings/${lst.publicId}/buy`).set(auth(C.token)).send({ characterId: C.cid, idempotencyKey: key() }).expect(200);
    expect(r.body.leaseId).toBeTruthy();
    expect(c0.bank - (await bal(C)).bank).toBe(450000n);
    expect((await bal(A)).bank - a0.bank).toBe(450000n);
    // bérelt ingatlanra nem lehet eladási hirdetést feladni
    await http.post('/api/market/listings').set(auth(A.token)).send({ characterId: A.cid, assetType: 'PROPERTY', assetId: p.property.public_id, price: '31000000', title: 'Eladó' }).expect(409);
    const leases = await http.get(`/api/properties/leases?characterId=${C.cid}`).set(auth(C.token)).expect(200);
    expect(leases.body.items[0].role).toBe('TENANT');
    await http.post(`/api/properties/leases/${r.body.leaseId}/pay`).set(auth(C.token)).send({ characterId: C.cid, idempotencyKey: key() }).expect(200);
    const c1 = await bal(C);
    await http.post(`/api/properties/leases/${r.body.leaseId}/end`).set(auth(C.token)).send({ characterId: C.cid, idempotencyKey: key() }).expect(200);
    expect((await bal(C)).bank - c1.bank).toBe(300000n);
  });
});

describe('Owner Control Center', () => {
  it('gazdasági beállítás: csak indoklással, auditálva, admin nem módosíthat, az új díj azonnal érvényes', async () => {
    const adm = await newUser(app);
    const me = await http.get('/api/auth/me').set(auth(adm.token));
    await http.post(`/api/admin/users/${me.body.id}/role`).set(auth(owner.token)).send({ role: 'ADMIN', reason: 'teszt' }).expect(200);
    await http.patch('/api/admin/settings/marketplace_fee_bps').set(auth(adm.token)).send({ value: 0, reason: 'nem szabad' }).expect(403);
    await http.patch('/api/admin/settings/marketplace_fee_bps').set(auth(owner.token)).send({ value: 500 }).expect(400);
    await http.patch('/api/admin/settings/marketplace_fee_bps').set(auth(owner.token)).send({ value: 99999, reason: 'túl nagy' }).expect(400);
    await http.patch('/api/admin/settings/marketplace_fee_bps').set(auth(owner.token)).send({ value: 500, reason: 'Piactéri díj emelése 5%-ra' }).expect(200);
    const h = await http.get('/api/admin/settings/history?key=marketplace_fee_bps').set(auth(owner.token)).expect(200);
    expect(h.body[0]).toMatchObject({ old_value: 200, new_value: 500, reason: 'Piactéri díj emelése 5%-ra', username: 'owner' });
    await expect(pg.query(`DELETE FROM economy_settings_history`)).rejects.toThrow();
    // új díj érvényesül
    await http.post('/api/inventory/shop').set(auth(A.token)).send({ characterId: A.cid, itemCode: 'LAPTOP', quantity: 1, payFrom: 'CHECKING', idempotencyKey: key() }).expect(200);
    const inv = await http.get(`/api/inventory?characterId=${A.cid}`).set(auth(A.token));
    const lap = inv.body.items.find((i: any) => i.code === 'LAPTOP');
    const lst = (await http.post('/api/market/listings').set(auth(A.token)).send({ characterId: A.cid, assetType: 'ITEM', assetId: lap.id, price: '400000', title: 'Laptop' }).expect(201)).body;
    const a0 = await bal(A);
    await http.post(`/api/market/listings/${lst.publicId}/buy`).set(auth(B.token)).send({ characterId: B.cid, idempotencyKey: key() }).expect(200);
    expect((await bal(A)).bank - a0.bank).toBe(380000n);
    // hirdetési árkorlát (manipulált ár ellen): katalógusérték 20×-osánál drágább nem hirdethető
    await http.post('/api/inventory/shop').set(auth(A.token)).send({ characterId: A.cid, itemCode: 'KAVE', quantity: 1, idempotencyKey: key() }).expect(200);
    const inv2 = await http.get(`/api/inventory?characterId=${A.cid}`).set(auth(A.token));
    const kave = inv2.body.items.find((i: any) => i.code === 'KAVE');
    const hi = await http.post('/api/market/listings').set(auth(A.token)).send({ characterId: A.cid, assetType: 'ITEM', assetId: kave.id, price: '999999999', title: 'Arany kávé' }).expect(400);
    expect(hi.body.code).toBe('PRICE_TOO_HIGH');
  });

  it('pénzkibocsátási limit érvényes', async () => {
    await http.patch('/api/admin/settings/mint_limit_per_op').set(auth(owner.token)).send({ value: 1000000, reason: 'Kibocsátási limit teszt' }).expect(200);
    const r = await http.post('/api/admin/economy/mint').set(auth(owner.token)).send({ amount: '2000000', reason: 'túl sok', idempotencyKey: key() }).expect(400);
    expect(r.body.code).toBe('MINT_LIMIT');
  });

  it('dashboard valós adatokkal; játékos adatlap naplózott megtekintéssel; gyanús tranzakciók', async () => {
    const d = await http.get('/api/admin/owner/dashboard').set(auth(owner.token)).expect(200);
    const vc = (await pg.query(`SELECT COUNT(*)::int n FROM vehicles`)).rows[0].n;
    expect(d.body.assets.vehicles).toBe(vc);
    expect(d.body.population.activeCharacters).toBeGreaterThanOrEqual(4);
    expect(d.body.database.ok).toBe(true);
    await http.get('/api/admin/owner/dashboard').set(auth(A.token)).expect(403);
    const dos = await http.get(`/api/admin/players/${A.userId}/dossier`).set(auth(owner.token)).expect(200);
    expect(dos.body.characters[0].vehicles.length).toBeGreaterThan(0);
    expect(BigInt(dos.body.characters[0].netWorth)).toBeGreaterThan(0n);
    const a = await pg.query(`SELECT COUNT(*)::int n FROM audit_log WHERE action='sensitive.dossier_view' AND target_id=$1`, [A.userId]);
    expect(a.rows[0].n).toBe(1);
    await http.get(`/api/admin/players/${A.userId}/dossier`).set(auth(B.token)).expect(403);
    const s = await http.get('/api/admin/economy/suspicious').set(auth(owner.token)).expect(200);
    expect(s.body.largeMovements.length).toBeGreaterThan(0); // a 200 millió NFt-s juttatások küszöb felettiek
  });

  it('ingatlanadó futtatása idempotens', async () => {
    const r1 = await http.post('/api/admin/taxes/run').set(auth(owner.token)).send({ kind: 'PROPERTY', period: '2026-11' }).expect(200);
    expect(r1.body.charged).toBeGreaterThan(0);
    const r2 = await http.post('/api/admin/taxes/run').set(auth(owner.token)).send({ kind: 'PROPERTY', period: '2026-11' }).expect(200);
    expect(r2.body.charged).toBe(0); expect(r2.body.alreadyCharged).toBe(r1.body.charged);
  });

  it('whitelist visszavonása: a karakterek zárolódnak, vásárlás tiltva', async () => {
    const x = await makePlayer();
    await http.post(`/api/admin/users/${x.userId}/whitelist-revoke`).set(auth(owner.token)).send({ reason: 'Súlyos szabályszegés' }).expect(200);
    await http.post('/api/vehicles/buy').set(auth(x.token)).send({ characterId: x.cid, modelCode: 'PANNON_CITY', idempotencyKey: key() }).expect(403);
    const me = await http.get('/api/auth/me').set(auth(x.token)).expect(200);
    expect(me.body.role).toBe('APPLICANT');
  });
});

describe('Adatkonzisztencia', () => {
  it('az adatok szerverújraindítás után is megmaradnak, a főkönyv hibátlan', async () => {
    const before = await http.get(`/api/vehicles?characterId=${B.cid}`).set(auth(B.token)).expect(200);
    await app.close();
    app = await createApp(); await app.init(); http = request(app.getHttpServer());
    const after = await http.get(`/api/vehicles?characterId=${B.cid}`).set(auth(B.token)).expect(200);
    expect(after.body.items.map((v: any) => v.id).sort()).toEqual(before.body.items.map((v: any) => v.id).sort());
    const v = await http.get('/api/admin/economy/verify').set(auth(owner.token)).expect(200);
    expect(v.body.ok).toBe(true);
    // minden vásárláshoz pontosan egy főkönyvi tétel tartozik
    const orphan = await pg.query(`SELECT COUNT(*)::int n FROM market_listings WHERE status='SOLD' AND entry_id IS NULL`);
    expect(orphan.rows[0].n).toBe(0);
    await expect(pg.query(`UPDATE ownership_history SET price=0`)).rejects.toThrow();
  });
});
