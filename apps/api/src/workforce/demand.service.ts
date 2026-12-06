import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { randomInt } from 'crypto';
import { WfCore, bad, conflict, forbidden, notFound } from './wf.core';
import { JobEngine } from './engine.service';
import { WfHooks, TransportService } from './transport.service';
import { TechnicalService } from './technical.service';
import { AuthUser } from '../common/auth.decorators';

/** keresleti fajta → kiszolgáló szakma (a kínálat mérése és az elfogadási jog) */
const KIND_PROF: Record<string, string> = { TAXI: 'TAXIS', COURIER: 'FUTAR', FREIGHT: 'KAMIONSOFOR', SERVICE: 'AUTOSZERELO', CONSTRUCTION: 'EPITOIPARI', RETAIL: 'ELADO', TOW: 'AUTOMENTO', ROADWORK: 'KOZUTKEZELO', SECURITY: 'BIZTONSAGI_OR', RAW_SUPPLY: 'BANYASZ' };

/**
 * NEMESIS NPC-KERESLET – konfigurálható, keresletvezérelt megrendelésgenerátor, amely NEM teremt pénzt.
 * Fedezet: a tulajdonos által a kincstárból elkülönített keret + a beszedett adók beállított hányada (újrahasznosítás) → NPC_DEMAND
 * számla. Minden megrendelés a generáláskor letétbe kerül (NPC_DEMAND → NPC_DEMAND_ESCROW); kifizetés csak igazolt teljesítéskor
 * (minőséggel arányosan), a maradék és a meghiúsult rendelés összege visszakerül. Napi plafon, lejárat, ellenőrizhető forrás.
 */
@Injectable()
export class DemandService {
  constructor(private c: WfCore, private e: JobEngine, private transport: TransportService, private tech: TechnicalService) {
    WfHooks.npcSettle = (t, id, b, q) => this.settle(t, id, b, q);
    WfHooks.npcRelease = (t, id, why) => this.release(t, id, why);
    WfHooks.npcPart = (t, id, b, gross, vat, ref) => this.payPart(t, id, b, gross, vat, ref);
    WfHooks.npcFinish = (t, id) => this.finish(t, id);
  }
  get db() { return this.c.db; }
  private testOnlyAllowed = async () => process.env.NODE_ENV !== 'production' && !!(await this.c.int('demand_test_only_profiles'));

  // =================== FEDEZET ===================
  async fund(u: AuthUser, d: { amount: string; idempotencyKey: string; note?: string }) {
    const amt = BigInt(d.amount); this.c.assert(amt > 0n && amt <= 1_000_000_000n, 'BAD_AMOUNT', 'Összeg: 1 – 1 000 000 000 NFt.');
    return this.c.tx(async (t) => {
      const tre = await this.c.sysAccount('TREASURY', t), dem = await this.c.sysAccount('NPC_DEMAND', t);
      if (BigInt(tre.balance) < amt) throw bad('INSUFFICIENT_FUNDS', 'A kincstárban nincs ekkora fedezet.');
      const e = await this.c.post(t, { idempotencyKey: `demand-fund:${d.idempotencyKey}`, type: 'DEMAND_FUNDING', reason: `NPC-keresleti keret feltöltése a kincstárból${d.note ? ' – ' + String(d.note).slice(0, 80) : ''}`, actorUserId: u.id,
        lines: [{ accountId: tre.id, amount: -amt }, { accountId: dem.id, amount: amt }] });
      await this.c.log('wf.demand.fund', u.id, 'ledger', 'NPC_DEMAND', { amount: amt.toString() }, t);
      return { ok: true, entryId: e.id };
    });
  }
  /** adó-újrahasznosítás: az előző napi adóbevétel beállított hányada a keresleti keretbe (naponta egyszer) */
  async recycleTax(day: string) {
    const bps = BigInt(await this.c.int('demand_tax_recycle_bps')); if (bps <= 0n) return { moved: '0' };
    return this.c.tx(async (t) => {
      const tax = await this.c.sysAccount('TAX_REVENUE', t), dem = await this.c.sysAccount('NPC_DEMAND', t);
      const inflow = BigInt((await sql<any>`SELECT COALESCE(SUM(p.amount), 0)::text AS s FROM postings p JOIN journal_entries e ON e.id = p.entry_id
        WHERE p.account_id = ${tax.id} AND p.amount > 0 AND e.created_at >= ${day}::date - 1 AND e.created_at < ${day}::date`.execute(t)).rows[0].s);
      const amt = inflow * bps / 10000n; if (amt <= 0n || BigInt(tax.balance) < amt) return { moved: '0' };
      await this.c.post(t, { idempotencyKey: `demand-recycle:${day}`, type: 'DEMAND_FUNDING', reason: `Adó-újrahasznosítás a keresleti keretbe (${day}, ${Number(bps) / 100}%)`, lines: [{ accountId: tax.id, amount: -amt }, { accountId: dem.id, amount: amt }] });
      return { moved: amt.toString() };
    });
  }

  // =================== GENERÁLÁS ===================
  /** napi generálás (idempotens): darabszám a kínálat (aktív szolgáltatók) és a tegnapi teljesítési arány szerint; ár a sávon belül */
  async generate(day = new Date().toISOString().slice(0, 10)) {
    if (!(await this.c.int('demand_enabled')) || !(await this.c.k.moduleActive('wf.demand'))) return { generated: 0, skipped: 'disabled' };
    return this.c.tx(async (t) => {
      await this.c.lock(t, `demand-day:${day}`);
      if (await t.selectFrom('demand_days').select('day').where('day', '=', day).executeTakeFirst()) return { generated: 0, replayed: true };
      const dem = await this.c.sysAccount('NPC_DEMAND', t), esc = await this.c.sysAccount('NPC_DEMAND_ESCROW', t);
      let budget = BigInt(dem.balance); const cap = BigInt(await this.c.int('demand_daily_budget_cap')); if (budget > cap) budget = cap;
      const allowTest = await this.testOnlyAllowed(); const ttl = await this.c.int('demand_order_ttl_h');
      const profiles = await t.selectFrom('demand_profiles').selectAll().where('active', '=', true).execute();
      let reserved = 0n, n = 0;
      for (const p of profiles) {
        const taxiLive = p.kind === 'TAXI' && (await this.c.int('demand_taxi_live')) === 1;   // CORE 9.6: fedezett NPC-taxiutas – csak tulajdonosi bekapcsolás után éles
        if (p.test_only && !allowTest && !taxiLive) continue;
        const prof = KIND_PROF[p.kind]; if (prof && !(await this.c.k.moduleActive((await this.c.prof(prof, t)).module_id))) continue;
        const providers = Number((await sql<any>`SELECT count(DISTINCT business_id)::int n FROM employment_contracts WHERE status = 'ACTIVE' AND business_id IS NOT NULL AND (profession_code = ${prof} OR job_code = ${prof})`.execute(t)).rows[0].n);
        if (!providers) continue;   // nincs kínálat → nincs (elvesző) kereslet
        const y = (await sql<any>`SELECT count(*)::int g, count(*) FILTER (WHERE status = 'FULFILLED')::int f FROM npc_orders WHERE profile_code = ${p.code} AND day = ${day}::date - 1`.execute(t)).rows[0];
        const fill = y.g ? y.f / y.g : 0.5;
        let count = Math.max(1, Math.round(p.base_per_day * Math.min(1.5, Math.max(0.25, providers / 2))));
        let kindBudget = budget;
        if (p.kind === 'TAXI') {   // CORE 9.6: napi + heti keret, élő játékos elsőbbsége, aktív sofőrszámhoz igazítás
          const g = await this.taxiGate(t, day); count = Math.min(count, g.maxOrders); kindBudget = reserved + g.budgetLeft < budget ? reserved + g.budgetLeft : budget;
          if (count <= 0) continue;
        }
        const lo = Number(p.price_min), hi = Number(p.price_max);
        for (let i = 0; i < count; i++) {
          const base = lo + (hi - lo) * randomInt(0, 1001) / 1000;
          const price = BigInt(Math.round(Math.min(hi, Math.max(lo, base * (1 + p.price_elasticity_pct / 100 * (0.5 - fill))))));
          if (reserved + price > budget || reserved + price > kindBudget) break;
          const id = await this.c.nextId('NPC', t);
          const o = await t.insertInto('npc_orders').values({ public_id: id, profile_code: p.code, day, ref: null, budget: price.toString(), paid: '0', status: 'OPEN', expires_at: new Date(Date.now() + ttl * 3600000) }).returning('id').executeTakeFirstOrThrow();
          const e = await this.c.post(t, { idempotencyKey: `demand-reserve:${o.id}`, type: 'DEMAND_RESERVE', reason: `NPC-megrendelés letétbe – ${id} (${p.name})`, metadata: { order: id }, lines: [{ accountId: dem.id, amount: -price }, { accountId: esc.id, amount: price }] });
          await t.updateTable('npc_orders').set({ reserve_entry_id: e.id }).where('id', '=', o.id).execute();
          reserved += price; n++;
        }
      }
      await t.insertInto('demand_days').values({ day, budget: budget.toString(), reserved: reserved.toString(), generated: n }).execute();
      return { generated: n, reserved: reserved.toString(), budget: budget.toString() };
    });
  }
  /**
   * CORE 9.6 – NPC-taxi kapu. A megrendelés-szám = min(alapigény, elérhető sofőrök × sofőrönkénti limit) − tegnapi élő játékos-fuvarok
   * (az élő játékos rendelés elsőbbséget élvez: ahol volt valódi kereslet, ott kevesebb NPC-utas jön). A keret a napi és a heti
   * taxi-keret maradéka közül a kisebb; minden NPC-utas díja a NPC_DEMAND számláról előre letétbe kerül (fedezetlen pénz nincs).
   */
  async taxiGate(t: any, day: string) {
    const drivers = Number((await sql<any>`SELECT count(DISTINCT character_id)::int n FROM employment_contracts WHERE status = 'ACTIVE' AND (profession_code = 'TAXIS' OR job_code = 'TAXIS')`.execute(t)).rows[0].n);
    const live = Number((await sql<any>`SELECT count(*)::int n FROM taxi_rides WHERE npc_order_id IS NULL AND customer_character_id IS NOT NULL AND created_at >= ${day}::date - 1 AND created_at < ${day}::date`.execute(t)).rows[0].n);
    const spent = (await sql<any>`SELECT COALESCE(sum(budget) FILTER (WHERE day = ${day}::date), 0)::text d, COALESCE(sum(budget), 0)::text w FROM npc_orders o JOIN demand_profiles p ON p.code = o.profile_code WHERE p.kind = 'TAXI' AND o.day > ${day}::date - 7 AND o.day <= ${day}::date`.execute(t)).rows[0];
    const dLeft = BigInt(await this.c.int('demand_taxi_daily_budget')) - BigInt(spent.d), wLeft = BigInt(await this.c.int('demand_taxi_weekly_budget')) - BigInt(spent.w);
    const left = dLeft < wLeft ? dLeft : wLeft;
    return { drivers, liveYesterday: live, maxOrders: Math.max(0, drivers * (await this.c.int('demand_taxi_per_driver')) - live), budgetLeft: left > 0n ? left : 0n };
  }
  /** lejárt, el nem vállalt megrendelések: letét vissza */
  async expire() {
    const rows = await this.db.selectFrom('npc_orders').select('id').where('status', '=', 'OPEN').where('expires_at', '<', new Date()).limit(500).execute();
    for (const r of rows) await this.c.tx((t) => this.release(t, r.id, 'Lejárt – nem vállalta senki.', 'EXPIRED')).catch(() => null);
    return { expired: rows.length };
  }

  // =================== BÖRZE ÉS ELFOGADÁS ===================
  async board(u: AuthUser, cid: string, bref?: string) {
    await this.c.myChar(u, cid);
    return { items: (await sql<any>`SELECT o.public_id, o.profile_code, p.kind, p.name, o.budget::text, o.status, o.expires_at, p.params FROM npc_orders o JOIN demand_profiles p ON p.code = o.profile_code
      WHERE o.status = 'OPEN' ORDER BY o.created_at DESC LIMIT 200`.execute(this.db)).rows, business: bref || null };
  }
  private async order(t: any, ref: string) {
    const o = await t.selectFrom('npc_orders').selectAll().where((eb: any) => eb.or([eb(sql`id::text`, '=', String(ref)), eb('public_id', '=', String(ref).toUpperCase())])).forUpdate().executeTakeFirst();
    if (!o) throw notFound('ORDER_NOT_FOUND', 'Nincs ilyen NPC-megrendelés.');
    const p = await t.selectFrom('demand_profiles').select(['kind', 'name', 'params', 'test_only']).where('code', '=', o.profile_code).executeTakeFirstOrThrow();
    return { ...o, ...p };
  }
  /** a cég vezetője elvállalja → a megfelelő szakmai munkafolyamat jön létre; a pénz csak igazolt teljesítés után jár */
  async accept(u: AuthUser, ref: string, d: { characterId: string; business: string; siteId?: string; item?: string }) {
    await this.c.gateId('wf.demand', 'az NPC-megrendelés');
    return this.c.tx(async (t) => {
      const { b } = await this.c.manager(u, d.characterId, d.business, ['CEO', 'MANAGER', 'SALES', 'OPERATIONS'], t);
      if (b.insolvency_status === 'PROCEEDING') throw conflict('INSOLVENT', 'Csődeljárás alatt álló cég nem vállalhat megrendelést.');
      const o = await this.order(t, ref);
      if (o.status !== 'OPEN' || new Date(o.expires_at) < new Date()) throw conflict('ORDER_TAKEN', 'A megrendelés már nem elérhető.');
      if (o.test_only && !(await this.testOnlyAllowed())) throw forbidden('TEST_ONLY', 'Ez a keresleti profil csak tesztkörnyezetben használható.');
      const prof = KIND_PROF[o.kind];
      const staff = await t.selectFrom('employment_contracts').select('id').where('business_id', '=', b.id).where('status', '=', 'ACTIVE').where((eb: any) => eb.or([eb('profession_code', '=', prof), eb('job_code', '=', prof)])).executeTakeFirst();
      if (!staff) throw forbidden('NO_STAFF', `A cégnek nincs ${prof} munkavállalója – a megrendelést nem tudja teljesíteni.`);
      const budget = BigInt(o.budget); let out: any = {};
      await t.updateTable('npc_orders').set({ status: 'ACCEPTED', business_id: b.id }).where('id', '=', o.id).where('status', '=', 'OPEN').execute();
      const npcVeh = async () => (await sql<any>`SELECT v.id FROM vehicles v JOIN institutions i ON i.id = v.owner_institution_id WHERE v.plate LIKE 'NPC-%' ORDER BY random() LIMIT 1`.execute(t)).rows[0]?.id;
      switch (o.kind) {
        case 'TAXI': out.ride = await this.transport.npcTaxi(t, o.id, b.id, budget); break;
        case 'COURIER': out.parcel = await this.transport.npcParcel(t, o.id, b.id, budget); break;
        case 'FREIGHT': out.task = (await this.e.create(t, { prof: 'KAMIONSOFOR', kind: 'FUVAR', businessId: b.id, orderRef: `NPC:${o.id}`, open: true, payload: { npc: o.public_id, cargo: o.params, virtual: true }, value: budget, key: `npc-task:${o.id}` })).public_id; break;
        case 'ROADWORK': out.task = (await this.e.create(t, { prof: 'KOZUTKEZELO', kind: 'UTJAVITAS', businessId: b.id, orderRef: `NPC:${o.id}`, open: true, payload: { npc: o.public_id }, value: budget, key: `npc-task:${o.id}` })).public_id; break;
        case 'SECURITY': out.task = (await this.e.create(t, { prof: 'BIZTONSAGI_OR', kind: 'ORJARAT', businessId: b.id, orderRef: `NPC:${o.id}`, open: true, payload: { npc: o.public_id, site: 'NPC rendezvény' }, value: budget, key: `npc-task:${o.id}` })).public_id; break;
        case 'SERVICE': { const v = await npcVeh(); if (!v) throw conflict('NO_NPC_VEHICLE', 'Nincs NPC-flottajármű.');
          out.serviceOrder = await this.tech.newOrder(t, { workshopId: b.id, customer: null, vehicleId: v, complaint: 'NPC flotta – időszakos karbantartás', kind: 'MAINTENANCE', npcOrderId: o.id }); break; }
        case 'TOW': { const v = await npcVeh(); if (!v) throw conflict('NO_NPC_VEHICLE', 'Nincs NPC-flottajármű.'); const id = await this.c.nextId('VONT', t);
          await t.insertInto('tow_requests').values({ public_id: id, kind: 'SERVICE', company_business_id: b.id, vehicle_id: v, npc_order_id: o.id, destination: 'SERVICE', status: 'REQUESTED', fee: budget.toString() }).execute();
          await this.e.create(t, { prof: 'AUTOMENTO', kind: 'VONTATAS', businessId: b.id, orderRef: `TOW:${id}`, open: true, payload: { npc: o.public_id }, key: `tow:${id}` }); out.tow = id; break; }
        case 'CONSTRUCTION': out.project = await this.tech.npcProject(t, { businessId: b.id, npcOrderId: o.id, net: budget * 10000n / (10000n + await this.c.b.bps('vat_bps')), title: o.name }); break;
        case 'RETAIL': out = await this.retailFill(t, o, b, d); break;
        case 'RAW_SUPPLY': out = await this.rawFill(t, o, b, d); break;
        default: throw bad('KIND_UNSUPPORTED', `Nem támogatott keresleti fajta: ${o.kind}.`);
      }
      await t.updateTable('npc_orders').set({ ref: JSON.stringify(out).slice(0, 200) }).where('id', '=', o.id).execute();
      await this.c.log('wf.demand.accept', u.id, 'npc_order', o.public_id, { business: b.public_id, ...out }, t);
      return { ok: true, order: o.public_id, ...out };
    });
  }
  /** lakossági NPC-vásárlás: valódi készlet hagyja el a céget a saját bolti árán (a keretig) – azonnali elszámolás */
  private async retailFill(t: any, o: any, b: any, d: { item?: string }) {
    const row = (await sql<any>`SELECT s.site_id, sp.price::text AS price, sp.item_code FROM shops s JOIN shop_prices sp ON sp.shop_id = s.id AND sp.active
      WHERE s.business_id = ${b.id} AND s.status = 'OPEN' AND sp.item_code = ${String(d.item || '').toUpperCase()} LIMIT 1`.execute(t)).rows[0];
    if (!row) throw bad('NOT_SOLD', 'A cég nyitott boltjában nincs ilyen termék árazva.');
    const price = BigInt(row.price); const qty = BigInt(o.budget) / price; if (qty < 1n) throw bad('BUDGET_TOO_LOW', 'A termék drágább, mint a megrendelés kerete.');
    const q = qty > 50n ? 50n : qty;
    await this.c.b.takeStock(t, row.site_id, row.item_code, q, { reason: 'RETAIL_SALE', ref: ['npc', o.public_id] });
    await this.settleAmount(t, o, b.id, q * price, `NPC lakossági vásárlás – ${q} × ${row.item_code}`);
    return { item: row.item_code, qty: q.toString(), total: (q * price).toString() };
  }

  /** CORE 10.1 – NPC nyersanyag-felvásárlás: a cég a megadott telephely készletéből szállít, a cikktörzsi alapáron, a keretig */
  private async rawFill(t: any, o: any, b: any, d: { item?: string; siteId?: string }) {
    const item = String(d.item || '').toUpperCase(); const params = typeof o.params === 'string' ? JSON.parse(o.params) : (o.params || {});
    if (!(params.items || []).includes(item)) throw bad('NOT_DEMANDED', `Ezt a nyersanyagot a megrendelő nem keresi (${(params.items || []).join(', ')}).`);
    const site = await this.c.b.site(String(d.siteId || ''), t); if (site.business_id !== b.id) throw bad('NOT_OWN_SITE', 'A saját telephelyről kell szállítani.');
    const unit = BigInt((await t.selectFrom('item_catalog').select('base_price').where('code', '=', item).executeTakeFirstOrThrow()).base_price);
    const have = BigInt((await sql<any>`SELECT COALESCE(sum(quantity),0)::bigint q FROM stock WHERE site_id = ${site.id} AND item_code = ${item}`.execute(t)).rows[0].q);
    let q = BigInt(o.budget) / unit; const mx = BigInt(params.maxQty || 6000); if (q > mx) q = mx; if (q > have) q = have;
    if (q < 1n) throw bad('NO_STOCK', 'Nincs eladható készlet a telephelyen.');
    await this.c.b.takeStock(t, site.id, item, q, { reason: 'B2B_OUT', ref: ['npc', o.public_id] });
    await this.settleAmount(t, o, b.id, q * unit, `NPC nyersanyag-felvásárlás – ${q} × ${item}`);
    return { item, qty: q.toString(), total: (q * unit).toString() };
  }
  // =================== ELSZÁMOLÁS ===================
  /** kifizetés a letétből (bruttó: nettó a cégnek, ÁFA az adóbevételbe) + a maradék vissza a keretbe */
  private async settleAmount(t: any, o: any, businessId: string, gross: bigint, why: string) {
    const esc = await this.c.sysAccount('NPC_DEMAND_ESCROW', t), dem = await this.c.sysAccount('NPC_DEMAND', t), tax = await this.c.sysAccount('TAX_REVENUE', t);
    const left = BigInt(o.budget) - BigInt(o.paid || 0); if (gross > left) gross = left;
    const v = await this.c.b.bps('vat_bps'); const vat = gross * v / (10000n + v);
    const pay = gross > 0n ? await this.c.post(t, { idempotencyKey: `demand-pay:${o.id}`, type: 'DEMAND_PAYOUT', reason: `${why} (${o.public_id})`.slice(0, 200), metadata: { order: o.public_id },
      lines: [{ accountId: esc.id, amount: -gross }, { accountId: await this.c.bizAccount(businessId, t), amount: gross - vat }, ...(vat > 0n ? [{ accountId: tax.id, amount: vat }] : [])] }) : null;
    const rest = left - gross;
    const rel = rest > 0n ? await this.c.post(t, { idempotencyKey: `demand-release:${o.id}`, type: 'DEMAND_RELEASE', reason: `NPC-megrendelés maradéka vissza a keretbe (${o.public_id})`, lines: [{ accountId: esc.id, amount: -rest }, { accountId: dem.id, amount: rest }] }) : null;
    await t.updateTable('npc_orders').set({ status: 'FULFILLED', paid: (BigInt(o.paid || 0) + gross).toString(), pay_entry_id: pay?.id || o.pay_entry_id || null, release_entry_id: rel?.id || null }).where('id', '=', o.id).execute();
  }
  async settle(t: any, ref: string, businessId: string, qualityPct: number) {
    const o = await this.order(t, ref);
    if (o.status === 'FULFILLED') return;   // ismételt igazolás: nincs második kifizetés
    if (o.status !== 'ACCEPTED' || o.business_id !== businessId) throw conflict('ORDER_STATE', 'Az NPC-megrendelés nem ennél a cégnél van elvállalva.');
    const q = Math.max(0, Math.min(100, Math.round(qualityPct)));
    await this.settleAmount(t, o, businessId, BigInt(o.budget) * BigInt(q) / 100n, `NPC-megrendelés teljesítése, minőség ${q}%`);
  }
  async release(t: any, ref: string, why: string, status: 'CANCELLED' | 'EXPIRED' = 'CANCELLED') {
    const o = await this.order(t, ref); if (!['OPEN', 'ACCEPTED'].includes(o.status)) return;
    const left = BigInt(o.budget) - BigInt(o.paid || 0);
    const esc = await this.c.sysAccount('NPC_DEMAND_ESCROW', t), dem = await this.c.sysAccount('NPC_DEMAND', t);
    const rel = left > 0n ? await this.c.post(t, { idempotencyKey: `demand-release:${o.id}`, type: 'DEMAND_RELEASE', reason: `NPC-megrendelés letétje vissza – ${o.public_id}: ${why}`.slice(0, 200), lines: [{ accountId: esc.id, amount: -left }, { accountId: dem.id, amount: left }] }) : null;
    await t.updateTable('npc_orders').set({ status, release_entry_id: rel?.id || null }).where('id', '=', o.id).execute();
  }
  /** részteljesítés (építési részszámla) a letétből – a kerettel felülről korlátozva */
  async payPart(t: any, ref: string, businessId: string, gross: bigint, vat: bigint, invRef: string) {
    const o = await this.order(t, ref); if (o.status !== 'ACCEPTED' || o.business_id !== businessId) throw conflict('ORDER_STATE', 'Az NPC-megrendelés nem ennél a cégnél van.');
    const left = BigInt(o.budget) - BigInt(o.paid || 0); if (gross > left) throw conflict('BUDGET_EXCEEDED', `A részszámla (${gross}) meghaladja az NPC-keret maradékát (${left}).`);
    const esc = await this.c.sysAccount('NPC_DEMAND_ESCROW', t), tax = await this.c.sysAccount('TAX_REVENUE', t);
    const e = await this.c.post(t, { idempotencyKey: `demand-part:${o.id}:${invRef}`, type: 'DEMAND_PAYOUT', reason: `NPC-megrendelő részszámla-fizetése – ${invRef}`, metadata: { order: o.public_id },
      lines: [{ accountId: esc.id, amount: -gross }, { accountId: await this.c.bizAccount(businessId, t), amount: gross - vat }, ...(vat > 0n ? [{ accountId: tax.id, amount: vat }] : [])] });
    await t.updateTable('npc_orders').set({ paid: (BigInt(o.paid || 0) + gross).toString(), pay_entry_id: e.id }).where('id', '=', o.id).execute();
    return e.id;
  }
  async finish(t: any, ref: string) {
    const o = await this.order(t, ref); if (o.status !== 'ACCEPTED') return;
    await this.settleAmount(t, o, o.business_id, 0n, 'NPC-projekt lezárva');
  }

  // =================== TULAJDONOSI NÉZET ===================
  async stats() {
    const acc = async (k: any) => String((await this.c.sysAccount(k)).balance);
    return { balance: await acc('NPC_DEMAND'), escrow: await acc('NPC_DEMAND_ESCROW'),
      days: (await sql<any>`SELECT day, budget::text, reserved::text, generated FROM demand_days ORDER BY day DESC LIMIT 14`.execute(this.db)).rows,
      byProfile: (await sql<any>`SELECT o.profile_code, count(*)::int AS total, count(*) FILTER (WHERE o.status = 'FULFILLED')::int AS fulfilled, count(*) FILTER (WHERE o.status IN ('EXPIRED','CANCELLED'))::int AS lost,
          COALESCE(SUM(o.paid), 0)::text AS paid FROM npc_orders o WHERE o.day > CURRENT_DATE - 14 GROUP BY o.profile_code ORDER BY o.profile_code`.execute(this.db)).rows,
      profiles: await this.db.selectFrom('demand_profiles').selectAll().orderBy('code').execute() };
  }
  async setProfile(u: AuthUser, code: string, d: { basePerDay?: number; priceMin?: string; priceMax?: string; elasticityPct?: number; active?: boolean }) {
    return this.c.tx(async (t) => {
      const p = await t.selectFrom('demand_profiles').selectAll().where('code', '=', String(code).toUpperCase()).executeTakeFirst(); if (!p) throw notFound('PROFILE_NOT_FOUND', 'Nincs ilyen profil.');
      const set: any = {};
      if (d.basePerDay !== undefined) { this.c.assert(Number.isInteger(d.basePerDay) && d.basePerDay >= 0 && d.basePerDay <= 1000, 'BAD_COUNT', 'Napi alap: 0–1000.'); set.base_per_day = d.basePerDay; }
      if (d.priceMin !== undefined) set.price_min = BigInt(d.priceMin).toString();
      if (d.priceMax !== undefined) set.price_max = BigInt(d.priceMax).toString();
      if (d.elasticityPct !== undefined) { this.c.assert(d.elasticityPct >= 0 && d.elasticityPct <= 100, 'BAD_ELASTICITY', '0–100%.'); set.price_elasticity_pct = d.elasticityPct; }
      if (d.active !== undefined) set.active = !!d.active;
      const lo = BigInt(set.price_min ?? p.price_min), hi = BigInt(set.price_max ?? p.price_max); this.c.assert(lo > 0n && lo <= hi, 'BAD_RANGE', 'Érvénytelen ársáv.');
      await t.updateTable('demand_profiles').set(set).where('code', '=', p.code).execute();
      await this.c.log('wf.demand.profile', u.id, 'demand_profile', p.code, { before: p, after: set }, t);
      return { ok: true };
    });
  }
}
