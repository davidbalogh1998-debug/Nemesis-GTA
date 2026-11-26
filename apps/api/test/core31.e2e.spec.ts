/**
 * CORE ENGINE 3.1 – stabilizációs tesztek: főkönyvi egyenlegvédelem, banki indulótőke, ütemező első indítása,
 * dinamikus árazás forgalom nélkül, Mock Adapter éles tiltása, adatbázis-hibák kezelése, párhuzamos bolti vásárlás.
 */
import request from 'supertest';
import { Client } from 'pg';
import { randomUUID } from 'crypto';
import { freshDb, env, newUser, TEST_DB } from './helpers';

env();
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createApp } = require('../src/main');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runMigrations } = require('../src/db/migrate');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { TimeService } = require('../src/biz/time.service');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { ProductionService } = require('../src/biz/production.service');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const cfg = require('../src/config/config');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DbErrorFilter } = require('../src/common/db-errors.filter');

let app: any; let http: any; let pg: Client; let owner: string;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const key = () => `k-${randomUUID()}`;
const setSetting = (k: string, value: number) => http.patch(`/api/admin/settings/${k}`).set(auth(owner)).send({ value, reason: 'stabilizációs teszt' }).expect(200);

beforeAll(async () => {
  await freshDb();
  await runMigrations(TEST_DB, undefined, () => {});
  pg = new Client({ connectionString: TEST_DB }); await pg.connect();
  app = await createApp(); await app.init(); http = request(app.getHttpServer());
  const { RedisService } = require('../src/db/redis.service'); await app.get(RedisService).client.flushdb();
  const o = await newUser(app, { name: 'owner31' });
  await pg.query(`UPDATE users SET role='OWNER' WHERE username='owner31'`);
  owner = (await http.post('/api/auth/login').set('x-nemesis-client', 'native').send({ login: 'owner31', password: o.password }).expect(200)).body.accessToken;
  await http.post('/api/admin/economy/mint').set(auth(owner)).send({ amount: '10000000000', reason: 'Kezdő pénzkínálat', idempotencyKey: 'mint-31-initial' }).expect(200);
});
afterAll(async () => { await pg.end(); if (app) await app.close(); });

describe('Főkönyvi egyenlegvédelem és banki indulótőke', () => {
  it('számlaegyenleg közvetlenül (főkönyvi tétel nélkül) nem írható át – adatbázis-szinten tiltva', async () => {
    await expect(pg.query(`UPDATE ledger_accounts SET balance = balance + 1000000 WHERE kind='TREASURY'`)).rejects.toThrow(/csak főkönyvi tétellel/);
    await expect(pg.query(`INSERT INTO ledger_accounts(number, owner_type, kind, name, balance) VALUES ('NFT-9999-9999-9999','SYSTEM','TREASURY','Hamis',5000)`)).rejects.toThrow(/0 egyenleggel/);
    // a zárolás (frozen) továbbra is módosítható – csak az egyenleg védett
    await pg.query(`UPDATE ledger_accounts SET frozen=false WHERE kind='TREASURY'`);
  });
  it('a bank 0 tartalékkal indul; indulótőke csak auditált főkönyvi tétellel (BANK_CAPITAL) kerül rá', async () => {
    const bank = (await pg.query(`SELECT b.reserve_account_id, a.balance FROM banks b JOIN ledger_accounts a ON a.id=b.reserve_account_id WHERE b.code='NNB'`)).rows[0];
    expect(bank.balance).toBe('0');
    await expect(pg.query(`UPDATE ledger_accounts SET balance=50000000 WHERE id=$1`, [bank.reserve_account_id])).rejects.toThrow(/csak főkönyvi tétellel/);
    // indoklás nélkül nem megy
    expect((await http.post('/api/owner/economy/bank/capitalize').set(auth(owner)).send({ amount: '1000000', idempotencyKey: key() })).status).toBe(400);
    await http.post('/api/owner/economy/bank/capitalize').set(auth(owner)).send({ amount: '25000000', reason: 'banki indulótőke', idempotencyKey: key() }).expect(200);
    const after = (await pg.query(`SELECT balance FROM ledger_accounts WHERE id=$1`, [bank.reserve_account_id])).rows[0].balance;
    expect(after).toBe('25000000');
    const e = await pg.query(`SELECT e.type FROM postings p JOIN journal_entries e ON e.id=p.entry_id WHERE p.account_id=$1`, [bank.reserve_account_id]);
    expect(e.rows.map((r) => r.type)).toEqual(['BANK_CAPITAL']);
    expect((await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action LIKE 'bank.capital%'`)).rows[0].n).toBeGreaterThanOrEqual(1);
    const v = await http.get('/api/admin/economy/verify').set(auth(owner)).expect(200);
    expect(v.body.ok).toBe(true);
  });
});

describe('Ütemező: első indítás és egyértelmű konfiguráció', () => {
  it('alapból nincs automatikus adó- / díjterhelés; bekapcsoláskor sincs visszamenőleges vagy hónap közbeni levonás', async () => {
    const t = app.get(TimeService);
    const now = new Date();
    const p1 = await t.plan(now);
    expect(p1.autoCharges).toBe(false);
    expect(p1.planned.some((k: string) => /monthly:/.test(k))).toBe(false);
    await setSetting('auto_charges_enabled', 1);
    const p2 = await t.plan(now);
    expect(p2.autoCharges).toBe(true);
    expect(p2.planned.some((k: string) => /monthly:/.test(k))).toBe(false); // a folyó hónap a bekapcsolás előtt kezdődött
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 2));
    const p3 = await t.plan(next);
    const nm = next.toISOString().slice(0, 7);
    expect(p3.planned).toEqual(expect.arrayContaining([`monthly:proptax:${nm}`, `monthly:vehtax:${nm}`, `monthly:siterent:${nm}`]));
    expect(p3.planned.some((k: string) => k.startsWith('monthly:biztax:'))).toBe(false); // az előző hónap (a bekapcsolás hónapja) nem teljes
    // kikapcsolás után a már betervezett terhelő esemény sem terhel
    await setSetting('auto_charges_enabled', 0);
    const r = await t.handlers.PROPERTY_TAX({ period: nm });
    expect(r.skipped).toMatch(/auto_charges_enabled/);
    expect((await pg.query(`SELECT count(*)::int n FROM scheduled_events WHERE kind='PROPERTY_TAX' AND idem_key=$1`, [`monthly:proptax:${nm}`])).rows[0].n).toBe(1);
  });
  it('éles konfiguráció: SCHEDULER kötelezően megadandó; a Mock Adapter éles környezetben technikailag tiltott', () => {
    const base = { ...cfg.config, isProd: true, env: 'production', jwtSecret: 'x'.repeat(48), databaseUrl: 'postgresql://n:eros@db/nemesis', cookieSecure: true, rateLimit: true, adminRequire2fa: true,
      mail: { ...cfg.config.mail, mode: 'smtp', host: 'smtp.nemesisrp.hu', pass: 'valodi' }, webOrigin: 'https://nemesisrp.hu', publicUrl: 'https://nemesisrp.hu', bridgeMockEnabled: false, bridgeMockRequested: false };
    expect(() => cfg.assertProductionConfig({ ...base, schedulerExplicit: true })).not.toThrow();
    expect(() => cfg.assertProductionConfig({ ...base, schedulerExplicit: false })).toThrow(/SCHEDULER/);
    expect(() => cfg.assertProductionConfig({ ...base, schedulerExplicit: true, bridgeMockRequested: true })).toThrow(/BRIDGE_MOCK/);
    // akkor is tiltott, ha valaki a konfigurációs objektumban bekapcsolná
    expect(cfg.mockAdapterAllowed({ ...base, bridgeMockEnabled: true })).toBe(false);
    expect(cfg.mockAdapterAllowed({ ...cfg.config, bridgeMockEnabled: true })).toBe(true); // tesztkörnyezetben engedélyezett
  });
});

describe('Dinamikus árazás', () => {
  it('forgalom nélkül nem csökken a nyersanyagár; tényleges, alacsony forgalomnál legfeljebb a lépésközzel', async () => {
    await pg.query(`UPDATE npc_sources SET sold_today=0`);
    const before = (await pg.query(`SELECT code, unit_price FROM npc_sources ORDER BY code`)).rows;
    const prod = app.get(ProductionService);
    const r = await prod.adjustPrices('2026-11-25');
    expect(r.changed).toBe(0);
    expect((await pg.query(`SELECT code, unit_price FROM npc_sources ORDER BY code`)).rows).toEqual(before);
    await pg.query(`UPDATE npc_sources SET sold_today=1 WHERE code='IMP_BUZA'`);
    const r2 = await prod.adjustPrices('2026-11-26');
    const ch = r2.changes.find((c: any) => c.code === 'IMP_BUZA');
    expect(BigInt(ch.to)).toBeLessThan(BigInt(ch.from));
    expect(BigInt(ch.from) - BigInt(ch.to)).toBeLessThanOrEqual((BigInt(ch.from) * 500n) / 10000n + 1n);
  });
});

describe('Adatbázis-hibák kezelése', () => {
  it('kapcsolat-kimerülés / holtpont nem „Internal server error”, hanem értelmes 503 / 409', () => {
    const f = new DbErrorFilter({} as any);
    const out: any = {}; const res = { setHeader: (k: string, v: string) => { out[k] = v; }, status: (s: number) => ({ json: (b: any) => { out.status = s; out.body = b; } }) };
    const host: any = { switchToHttp: () => ({ getResponse: () => res }) };
    f.catch(Object.assign(new Error('sorry, too many clients already'), { code: '53300' }), host);
    expect(out.status).toBe(503); expect(out.body.code).toBe('DB_BUSY'); expect(out['Retry-After']).toBe('2');
    f.catch(Object.assign(new Error('deadlock detected'), { code: '40P01' }), host);
    expect(out.status).toBe(409); expect(out.body.code).toBe('RETRY');
  });
});

describe('Koncentrált bolti vásárlás (egy bolt, egy termék)', () => {
  it('40 párhuzamos vevő 25 db-os készletre: pontosan 25 eladás, nincs negatív készlet, a pénz és a nyugták egyeznek', async () => {
    // bolt fel­állítása API-n keresztül
    const mk = async () => { const u = await newUser(app); const me = (await http.get('/api/auth/me').set(auth(u.token))).body;
      await http.post(`/api/admin/users/${me.id}/role`).set(auth(owner)).send({ role: 'PLAYER', reason: 'teszt' }).expect(200);
      const c = (await http.post('/api/characters').set(auth(u.token)).send({ lastName: 'Vevő', firstName: 'Béla', birthDate: '1990-01-01', gender: 'FERFI', address: 'XI. kerület, Teszt utca 2.' }).expect(201)).body;
      await http.post('/api/admin/economy/grant').set(auth(owner)).send({ characterId: c.id, amount: '10000000', reason: 'teszt', idempotencyKey: key() }).expect(200);
      return { t: u.token, c: c.id }; };
    const R = await mk();
    const loc = async (type: string, n: string) => (await http.post('/api/admin/map/locations').set(auth(owner)).send({ type, name: n, address: `XI. kerület, ${n} 1.`, district: 'XI.', x: 410, y: 410, reason: 'teszt' }).expect(201)).body.publicId;
    const biz = (await http.post('/api/businesses').set(auth(R.t)).send({ characterId: R.c, name: 'Koncentrált Bolt', legalForm: 'EV', capital: '500000', hqLocationId: await loc('WORKPLACE', 'KB Iroda'), idempotencyKey: key() }).expect(200)).body.publicId;
    const site = (await http.post(`/api/businesses/${biz}/sites`).set(auth(R.t)).send({ characterId: R.c, locationId: await loc('SHOP', 'KB Bolt'), kind: 'SHOP' }).expect(200)).body.siteId;
    await http.post(`/api/businesses/${biz}/licenses`).set(auth(R.t)).send({ characterId: R.c, type: 'KERESKEDELMI', idempotencyKey: key() }).expect(200);
    await http.post(`/api/businesses/${biz}/import`).set(auth(R.t)).send({ characterId: R.c, sourceCode: 'IMP_HOMOK', quantity: 25, siteId: site, idempotencyKey: key() }).expect(200);
    const shop = (await http.post(`/api/shops/open/${biz}`).set(auth(R.t)).send({ characterId: R.c, siteId: site, shopType: 'EPITOANYAG', name: 'KB' }).expect(200)).body.publicId;
    await http.post(`/api/shops/${shop}/prices`).set(auth(R.t)).send({ characterId: R.c, itemCode: 'HOMOK', price: '100' }).expect(200);
    const buyers = await Promise.all(Array.from({ length: 8 }, mk));
    const res = await Promise.all(Array.from({ length: 40 }, (_, i) => { const b = buyers[i % buyers.length];
      return http.post(`/api/shops/${shop}/buy`).set(auth(b.t)).send({ characterId: b.c, itemCode: 'HOMOK', quantity: 1, payMethod: 'CASH', idempotencyKey: key() }); }));
    const ok = res.filter((r) => r.status === 200);
    const other = res.filter((r) => r.status !== 200 && r.body.code !== 'INSUFFICIENT_STOCK').map((r) => `${r.status}:${r.body.code}`);
    expect(other).toEqual([]);
    expect(ok).toHaveLength(25);
    expect((await pg.query(`SELECT quantity::int q FROM stock WHERE site_id=$1 AND item_code='HOMOK'`, [site])).rows[0].q).toBe(0);
    expect((await pg.query(`SELECT count(*)::int n FROM sales_receipts r JOIN shops s ON s.id=r.shop_id WHERE s.public_id=$1`, [shop])).rows[0].n).toBe(25);
    expect((await pg.query(`SELECT count(*)::int n FROM journal_entries WHERE type='RETAIL'`)).rows[0].n).toBe(25);
    // nincs „árva” nyugta vagy tárgyesemény (halasztott idegen kulcs: a sikertelen vásárlás mindent visszagörget)
    expect((await pg.query(`SELECT count(*)::int n FROM sales_receipts r LEFT JOIN journal_entries e ON e.id=r.entry_id WHERE e.id IS NULL`)).rows[0].n).toBe(0);
    expect((await pg.query(`SELECT count(*)::int n FROM item_events i WHERE i.entry_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM journal_entries e WHERE e.id=i.entry_id)`)).rows[0].n).toBe(0);
    const v = await http.get('/api/admin/economy/verify').set(auth(owner)).expect(200);
    expect(v.body.ok).toBe(true);
  });
});
