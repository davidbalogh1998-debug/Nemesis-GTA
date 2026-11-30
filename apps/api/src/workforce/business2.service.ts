import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { WfCore, Src, bad, conflict, forbidden, notFound } from './wf.core';
import { JobEngine } from './engine.service';
import { WfHooks } from './transport.service';
import { OfferHandlers } from './commercial.service';
import { AssetsCore } from '../assets/core.service';
import { AuthUser } from '../common/auth.decorators';

const ROLES = ['CEO', 'MANAGER', 'HR', 'FINANCE', 'OPERATIONS', 'SALES', 'STAFF'];

/**
 * NEMESIS BUSINESS 2.0 – a meglévő vállalkozásokra épülő vállalatirányítás: vezetői szerepkörök, eszköz- és flottanyilvántartás,
 * CRM, árajánlat, virtuális számlázás és kintlévőség, beszerzési és értékesítési szerződések (B2B és NPC-forrás), raktári
 * bevételezés, eredménykimutatás, csődeljárás. Minden pénzmozgás a meglévő NFt főkönyvön; nincs párhuzamos cégrendszer.
 */
@Injectable()
export class Business2Service {
  constructor(private c: WfCore, private e: JobEngine, private assets: AssetsCore) {
    WfHooks.invoice = (t, o) => this.invoiceTx(t, o);
    OfferHandlers.GEN = (t, q, _m, ch, payAcc, u) => this.genOffer(t, q, ch, payAcc, u);
    e.hooks.RAKTAROS = (t, task, to, src, data) => this.receiveHook(t, task, to, src, data);
  }
  get db() { return this.c.db; }
  private async solvent(b: any) { if (b.insolvency_status === 'PROCEEDING') throw conflict('INSOLVENT', 'A vállalkozás csődeljárás alatt áll – új kötelezettséget nem vállalhat.'); }

  // =================== SZEREPKÖRÖK ===================
  async positions(u: AuthUser, bref: string, cid: string) {
    const { b } = await this.c.manager(u, cid, bref, ROLES);
    return { items: (await sql<any>`SELECT c.public_id, c.first_name || ' ' || c.last_name AS name, p.role, p.title, p.granted_at FROM business_positions p JOIN characters c ON c.id = p.character_id WHERE p.business_id = ${b.id} ORDER BY p.role`.execute(this.db)).rows };
  }
  async setPosition(u: AuthUser, bref: string, d: { characterId: string; member: string; role: string | null; title?: string }) {
    return this.c.tx(async (t) => {
      const { b, c } = await this.c.manager(u, d.characterId, bref, ['CEO'], t);
      const m = await this.c.charRef(d.member, t); if (!(await this.c.staffOf(m.id, b.id, t))) throw bad('NOT_STAFF', 'Csak tag vagy munkavállaló kaphat szerepkört.');
      if (m.id === c.id && d.role !== 'CEO') { const own = await t.selectFrom('business_members').select('is_manager').where('business_id', '=', b.id).where('character_id', '=', c.id).executeTakeFirst(); if (!own?.is_manager) throw forbidden('SELF_DEMOTE', 'Saját vezetői jogodat nem veheted el.'); }
      if (!d.role) await t.deleteFrom('business_positions').where('business_id', '=', b.id).where('character_id', '=', m.id).execute();
      else { if (!ROLES.includes(d.role)) throw bad('BAD_ROLE', `Szerepkör: ${ROLES.join(', ')}.`);
        await t.insertInto('business_positions').values({ business_id: b.id, character_id: m.id, role: d.role, title: d.title ? String(d.title).slice(0, 60) : null }).onConflict((oc: any) => oc.columns(['business_id', 'character_id']).doUpdateSet({ role: d.role, title: d.title ? String(d.title).slice(0, 60) : null, granted_at: new Date() })).execute(); }
      await this.c.log('wf.biz.position', u.id, 'business', b.public_id, { member: m.public_id, role: d.role }, t);
      return { ok: true };
    });
  }

  // =================== ESZKÖZÖK ÉS FLOTTA ===================
  async assetList(u: AuthUser, bref: string, cid: string) {
    const { b } = await this.c.manager(u, cid, bref, ROLES);
    return { items: (await sql<any>`SELECT a.public_id, a.kind, a.name, a.value::text, a.acquired_at, a.disposed_at, v.plate, v.condition_pct, v.status AS vehicle_status, (SELECT c.public_id FROM characters c WHERE c.id = v.holder_character_id) AS holder, p.public_id AS parcel
      FROM business_assets a LEFT JOIN vehicles v ON v.id = a.vehicle_id LEFT JOIN land_parcels p ON p.id = a.parcel_id WHERE a.business_id = ${b.id} ORDER BY a.disposed_at NULLS FIRST, a.kind, a.name`.execute(this.db)).rows };
  }
  /** céges jármű vásárlása a meglévő típuskatalógusból (a vételár a kincstárnak) */
  async fleetBuy(u: AuthUser, bref: string, d: { characterId: string; modelCode: string; idempotencyKey: string }) {
    await this.c.gateId('wf.business', 'a flottabeszerzés');
    return this.c.tx(async (t) => {
      const { b, c } = await this.c.manager(u, d.characterId, bref, ['CEO', 'MANAGER', 'FINANCE', 'OPERATIONS'], t); await this.solvent(b);
      const key = `fleet:${b.id}:${d.idempotencyKey}`; await this.c.lock(t, key);
      const prev = await t.selectFrom('journal_entries').select('metadata').where('idempotency_key', '=', key).executeTakeFirst(); if (prev) return { ok: true, replayed: true, ...(prev.metadata || {}) };
      const m = await t.selectFrom('vehicle_models').selectAll().where('code', '=', String(d.modelCode).toUpperCase()).where('active', '=', true).executeTakeFirst(); if (!m) throw notFound('MODEL_NOT_FOUND', 'Nincs ilyen típus.');
      const price = BigInt(m.price); const tre = await this.c.sysAccount('TREASURY', t);
      const [plate, vin, reg] = [await this.assets.plate(t), await this.assets.vin(t), await this.assets.regNo(t)];
      const v = await t.insertInto('vehicles').values({ plate, vin, registration_no: reg, model_code: m.code, owner_business_id: b.id, color: 'Fehér', purchase_price: price.toString() }).returning('id').executeTakeFirstOrThrow();
      await this.c.post(t, { idempotencyKey: key, type: 'PURCHASE', reason: `Céges jármű – ${m.make} ${m.model} (${plate})`, actorUserId: u.id, actorCharacterId: c.id, metadata: { plate, vehicleId: v.id }, lines: [{ accountId: b.account_id, amount: -price }, { accountId: tre.id, amount: price }] });
      await this.assets.container(t, 'VEHICLE', v.id);
      await t.insertInto('business_assets').values({ public_id: await this.c.nextId('ESZ', t), business_id: b.id, kind: 'VEHICLE', name: `${m.make} ${m.model} (${plate})`, vehicle_id: v.id, value: price.toString() }).execute();
      return { ok: true, plate, vehicleId: v.id };
    });
  }
  /** gép, szerszám, berendezés beszerzése (pénz a kincstárnak – nincs ingyen eszköz) */
  async assetBuy(u: AuthUser, bref: string, d: { characterId: string; kind: 'MACHINE' | 'TOOL' | 'EQUIPMENT'; name: string; value: string; idempotencyKey: string }) {
    await this.c.gateId('wf.business', 'az eszközbeszerzés');
    this.c.assert(['MACHINE', 'TOOL', 'EQUIPMENT'].includes(d.kind), 'BAD_KIND', 'Fajta: MACHINE / TOOL / EQUIPMENT.');
    const value = BigInt(d.value); this.c.assert(value >= 1000n && value <= 100_000_000n, 'BAD_VALUE', 'Érték: 1 000 – 100 000 000 NFt.');
    return this.c.tx(async (t) => {
      const { b, c } = await this.c.manager(u, d.characterId, bref, ['CEO', 'MANAGER', 'FINANCE', 'OPERATIONS'], t); await this.solvent(b);
      const key = `asset:${b.id}:${d.idempotencyKey}`; await this.c.lock(t, key);
      if (await t.selectFrom('journal_entries').select('id').where('idempotency_key', '=', key).executeTakeFirst()) return { ok: true, replayed: true };
      const tre = await this.c.sysAccount('TREASURY', t);
      await this.c.post(t, { idempotencyKey: key, type: 'PURCHASE', reason: `Eszközbeszerzés – ${String(d.name).slice(0, 80)}`, actorUserId: u.id, actorCharacterId: c.id, lines: [{ accountId: b.account_id, amount: -value }, { accountId: tre.id, amount: value }] });
      const id = await this.c.nextId('ESZ', t);
      await t.insertInto('business_assets').values({ public_id: id, business_id: b.id, kind: d.kind, name: String(d.name).slice(0, 80), value: value.toString() }).execute();
      return { ok: true, asset: id };
    });
  }
  async assetDispose(u: AuthUser, bref: string, ref: string, d: { characterId: string }) {
    return this.c.tx(async (t) => {
      const { b } = await this.c.manager(u, d.characterId, bref, ['CEO', 'MANAGER', 'FINANCE'], t);
      const a = await t.selectFrom('business_assets').selectAll().where('public_id', '=', String(ref).toUpperCase()).where('business_id', '=', b.id).where('disposed_at', 'is', null).executeTakeFirst();
      if (!a) throw notFound('ASSET_NOT_FOUND', 'Nincs ilyen aktív eszköz.');
      if (a.kind === 'VEHICLE' || a.kind === 'LAND') throw bad('USE_SALE', 'Járművet és földet értékesítéssel lehet kivezetni.');
      await t.updateTable('business_assets').set({ disposed_at: new Date() }).where('id', '=', a.id).execute(); return { ok: true };
    });
  }

  // =================== CRM ===================
  private async crm(t: any, businessId: string, o: { charId?: string | null; bizId?: string | null; amount: bigint }) {
    if (!o.charId && !o.bizId) return;
    const ex = await t.selectFrom('business_customers').select('id').where('business_id', '=', businessId).where(o.charId ? 'character_id' : 'customer_business_id', '=', o.charId || o.bizId).executeTakeFirst();
    if (ex) await t.updateTable('business_customers').set({ orders: sql`orders + 1`, revenue: sql`revenue + ${o.amount.toString()}::bigint` }).where('id', '=', ex.id).execute();
    else { const name = o.charId ? (await t.selectFrom('characters').select(['first_name', 'last_name']).where('id', '=', o.charId).executeTakeFirst()) : null;
      const bn = o.bizId ? (await t.selectFrom('businesses').select('name').where('id', '=', o.bizId).executeTakeFirst())?.name : null;
      await t.insertInto('business_customers').values({ business_id: businessId, character_id: o.charId || null, customer_business_id: o.bizId || null, name: bn || (name ? `${name.first_name} ${name.last_name}` : 'Ügyfél'), orders: 1, revenue: o.amount.toString() }).execute(); }
  }
  async customers(u: AuthUser, bref: string, cid: string) {
    const { b } = await this.c.manager(u, cid, bref, ['CEO', 'MANAGER', 'SALES', 'FINANCE']);
    return { items: (await this.db.selectFrom('business_customers').select(['name', 'note', 'orders', sql<string>`revenue::text`.as('revenue'), 'created_at']).where('business_id', '=', b.id).orderBy('revenue', 'desc').limit(200).execute()) };
  }

  // =================== ÁRAJÁNLAT ÉS SZÁMLÁZÁS ===================
  async quote(u: AuthUser, bref: string, d: { characterId: string; customer: string; customerIsBusiness?: boolean; subject: string; lines: { text: string; amount: string }[]; days?: number }) {
    await this.c.gateId('wf.business', 'az árajánlat');
    this.c.assert(Array.isArray(d.lines) && d.lines.length >= 1 && d.lines.length <= 20, 'BAD_LINES', '1–20 tétel.');
    return this.c.tx(async (t) => {
      const { b, c } = await this.c.manager(u, d.characterId, bref, ['CEO', 'MANAGER', 'SALES'], t); await this.solvent(b);
      const lines = d.lines.map((l) => ({ text: String(l.text).slice(0, 120), amount: BigInt(l.amount) }));
      if (lines.some((l) => l.amount <= 0n || l.amount > 50_000_000n)) throw bad('BAD_AMOUNT', 'Tételár: 1 – 50 000 000 NFt.');
      const total = lines.reduce((s, l) => s + l.amount, 0n);
      const cb = d.customerIsBusiness ? await this.c.business(d.customer, t) : null; const cc = cb ? null : await this.c.charRef(d.customer, t);
      if (cb?.id === b.id || (cc && (cc.id === c.id || await this.c.staffOf(cc.id, b.id, t)))) throw forbidden('SELF_DEAL', 'Saját cégednek / munkatársadnak nem adhatsz árajánlatot.');
      const q = await t.insertInto('business_quotes').values({ public_id: await this.c.nextId('AAJ', t), business_id: b.id, customer_character_id: cc?.id || null, customer_business_id: cb?.id || null, subject: String(d.subject).slice(0, 200),
        lines: JSON.stringify(lines.map((l) => ({ text: l.text, amount: l.amount.toString() }))), total: total.toString(), ref: `GEN:${b.public_id}`, valid_until: new Date(Date.now() + Math.max(1, Math.min(30, d.days || 7)) * 86400000), status: 'SENT' }).returning('public_id').executeTakeFirstOrThrow();
      if (cc) await this.c.notify(cc.id, `Árajánlat: ${d.subject}`, `${total} NFt (nettó) – ${b.name}`);
      return { ok: true, quote: q.public_id, total: total.toString() };
    });
  }
  /** elfogadott általános ajánlat → számla + azonnali kiegyenlítés */
  private async genOffer(t: any, q: any, ch: any, payAcc: string, u: AuthUser) {
    const inv = await this.invoiceTx(t, { businessId: q.business_id, customerChar: q.customer_business_id ? null : ch.id, customerBusiness: q.customer_business_id, subject: q.subject, net: BigInt(q.total), ref: `AAJ:${q.public_id}` });
    const r = await this.payTx(t, inv, payAcc, u.id, ch.id); return { invoice: inv, ...r };
  }
  /** virtuális számla (ÁFA a meglévő vat_bps alapján) – idempotens hivatkozásonként */
  async invoiceTx(t: any, o: { businessId: string; customerChar?: string | null; customerBusiness?: string | null; subject: string; net: bigint; ref: string; npcOrderId?: string | null }) {
    await this.c.lock(t, `inv:${o.businessId}:${o.ref}`);
    const ex = await t.selectFrom('business_invoices').select('public_id').where('business_id', '=', o.businessId).where('ref', '=', o.ref).executeTakeFirst(); if (ex) return ex.public_id;
    if (o.net <= 0n) throw bad('BAD_AMOUNT', 'A számla összege pozitív kell legyen.');
    const vatB = await this.c.b.bps('vat_bps'); const vat = o.net * vatB / 10000n;
    const id = await this.c.nextId('SZM', t);
    await t.insertInto('business_invoices').values({ public_id: id, business_id: o.businessId, customer_character_id: o.customerChar || null, customer_business_id: o.customerBusiness || null, npc_order_id: o.npcOrderId || null,
      subject: o.subject.slice(0, 200), lines: JSON.stringify([{ text: o.subject.slice(0, 200), net: o.net.toString() }]), net: o.net.toString(), vat: vat.toString(), gross: (o.net + vat).toString(), ref: o.ref, due_at: new Date(Date.now() + 7 * 86400000), status: 'ISSUED' }).execute();
    if (o.npcOrderId && WfHooks.npcPart) {   // NPC-megrendelő: azonnali fizetés a keresleti letétből (a keretig)
      const e = await WfHooks.npcPart(t, o.npcOrderId, o.businessId, o.net + vat, vat, id);
      await t.updateTable('business_invoices').set({ status: 'PAID', paid_entry_id: e, paid_at: new Date() }).where('public_id', '=', id).execute();
      return id;
    }
    if (o.customerChar) await this.c.notify(o.customerChar, `Számla érkezett: ${id}`, `${o.subject} – ${o.net + vat} NFt, fizetési határidő 7 nap.`, '#munka');
    return id;
  }
  private async payTx(t: any, ref: string, payAcc: string, userId: string | null, charId: string | null) {
    const inv = await t.selectFrom('business_invoices').selectAll().where('public_id', '=', ref).forUpdate().executeTakeFirstOrThrow();
    if (inv.status === 'PAID') return { replayed: true };
    if (!['ISSUED', 'OVERDUE'].includes(inv.status)) throw conflict('INVOICE_CLOSED', 'A számla nem fizethető.');
    const gross = BigInt(inv.gross), vat = BigInt(inv.vat); const tax = await this.c.sysAccount('TAX_REVENUE', t);
    const acc = await t.selectFrom('ledger_accounts').select('balance').where('id', '=', payAcc).executeTakeFirstOrThrow(); if (BigInt(acc.balance) < gross) throw bad('INSUFFICIENT_FUNDS', `Nincs elég fedezet: ${gross} NFt.`);
    const e = await this.c.post(t, { idempotencyKey: `inv-pay:${inv.id}`, type: 'INVOICE_PAYMENT', reason: `Számla kiegyenlítése – ${inv.public_id}: ${inv.subject}`.slice(0, 200), actorUserId: userId, actorCharacterId: charId, metadata: { invoice: inv.public_id },
      lines: [{ accountId: payAcc, amount: -gross }, { accountId: await this.c.bizAccount(inv.business_id, t), amount: gross - vat }, ...(vat > 0n ? [{ accountId: tax.id, amount: vat }] : [])] });
    await t.updateTable('business_invoices').set({ status: 'PAID', paid_entry_id: e.id, paid_at: new Date() }).where('id', '=', inv.id).execute();
    await this.crm(t, inv.business_id, { charId: inv.customer_character_id, bizId: inv.customer_business_id, amount: BigInt(inv.net) });
    return { replayed: false, entryId: e.id };
  }
  async payInvoice(u: AuthUser, ref: string, d: { characterId: string; from?: 'CASH' | 'CHECKING' }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const inv = await t.selectFrom('business_invoices').selectAll().where('public_id', '=', String(ref).toUpperCase()).executeTakeFirst(); if (!inv) throw notFound('INVOICE_NOT_FOUND', 'Nincs ilyen számla.');
      let payAcc: string;
      if (inv.customer_business_id) { await this.c.manager(u, d.characterId, inv.customer_business_id, ['CEO', 'MANAGER', 'FINANCE'], t); payAcc = await this.c.bizAccount(inv.customer_business_id, t); }
      else if (inv.customer_character_id === ch.id) payAcc = (await this.c.charAcc(t, ch.id, d.from)).id;
      else throw forbidden('NOT_CUSTOMER', 'Ez a számla nem neked szól.');
      return { ok: true, ...(await this.payTx(t, inv.public_id, payAcc, u.id, ch.id)) };
    });
  }
  async myInvoices(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    return { items: (await sql<any>`SELECT i.public_id, i.subject, i.gross::text, i.status, i.due_at, i.created_at, b.name AS issuer FROM business_invoices i JOIN businesses b ON b.id = i.business_id WHERE i.customer_character_id = ${ch.id} ORDER BY i.created_at DESC LIMIT 100`.execute(this.db)).rows };
  }
  /** kintlévőség és tartozás (kiállított / kapott számlák) */
  async receivables(u: AuthUser, bref: string, cid: string) {
    const { b } = await this.c.manager(u, cid, bref, ['CEO', 'MANAGER', 'FINANCE', 'SALES']);
    const q = (w: any) => sql<any>`SELECT i.public_id, i.subject, i.net::text, i.vat::text, i.gross::text, i.status, i.due_at, i.created_at, i.ref, COALESCE(ib.name, cb.name, c.first_name || ' ' || c.last_name, 'NPC') AS party
      FROM business_invoices i LEFT JOIN businesses ib ON ib.id = i.business_id LEFT JOIN businesses cb ON cb.id = i.customer_business_id LEFT JOIN characters c ON c.id = i.customer_character_id WHERE ${w} ORDER BY i.created_at DESC LIMIT 200`.execute(this.db);
    return { issued: (await q(sql`i.business_id = ${b.id}`)).rows, received: (await q(sql`i.customer_business_id = ${b.id}`)).rows };
  }
  async overdueSweep() {
    const r = await this.db.updateTable('business_invoices').set({ status: 'OVERDUE' }).where('status', '=', 'ISSUED').where('due_at', '<', new Date()).executeTakeFirst();
    return { overdue: Number(r.numUpdatedRows) };
  }

  // =================== BESZERZÉS, RAKTÁR, ÉRTÉKESÍTÉSI SZERZŐDÉS ===================
  /** NPC-forrásból (véges napi kerettel) vagy másik cégtől; az áru a raktáros bevételezésével kerül készletre */
  async purchaseOrder(u: AuthUser, bref: string, d: { characterId: string; siteId: string; item?: string; quantity: number; source?: string; supplier?: string; unitPrice?: string; idempotencyKey: string }) {
    await this.c.gateId('wf.business', 'a beszerzés');
    this.c.assert(Number.isInteger(d.quantity) && d.quantity >= 1 && d.quantity <= 100000, 'BAD_QTY', '1–100 000 egység.');
    return this.c.tx(async (t) => {
      const { b, c } = await this.c.manager(u, d.characterId, bref, ['CEO', 'MANAGER', 'OPERATIONS', 'FINANCE'], t); await this.solvent(b);
      const key = `po:${b.id}:${d.idempotencyKey}`; await this.c.lock(t, key);
      const prev = await t.selectFrom('purchase_orders').select('public_id').where('public_id', '=', (await t.selectFrom('journal_entries').select('metadata').where('idempotency_key', '=', key).executeTakeFirst())?.metadata?.po || '').executeTakeFirst();
      if (prev) return { ok: true, replayed: true, po: prev.public_id };
      const site = await this.c.b.site(d.siteId, t); if (site.business_id !== b.id) throw bad('NOT_OWN_SITE', 'Nem a cég telephelye.');
      const id = await this.c.nextId('BES', t);
      if (d.source) {   // NPC-forrás: fizetés most (mint az import), áru szállítás alatt → raktári bevételezés
        const src = await t.selectFrom('npc_sources').selectAll().where('code', '=', String(d.source).toUpperCase()).where('active', '=', true).forUpdate().executeTakeFirst(); if (!src) throw notFound('SOURCE_NOT_FOUND', 'Nincs ilyen forrás.');
        if (BigInt(src.available) < BigInt(d.quantity)) throw bad('SOURCE_LIMIT', `A mai keretből csak ${src.available} egység érhető el.`);
        const total = BigInt(src.unit_price) * BigInt(d.quantity), vat = total * (await this.c.b.bps('vat_bps')) / 10000n;
        const tre = await this.c.sysAccount('TREASURY', t), tax = await this.c.sysAccount('TAX_REVENUE', t);
        await this.c.post(t, { idempotencyKey: key, type: 'PROCUREMENT', reason: `Beszerzés – ${src.name}: ${d.quantity} egység (${id})`, actorUserId: u.id, actorCharacterId: c.id, metadata: { po: id },
          lines: [{ accountId: b.account_id, amount: -(total + vat) }, { accountId: tre.id, amount: total }, ...(vat > 0n ? [{ accountId: tax.id, amount: vat }] : [])] });
        await t.updateTable('npc_sources').set({ available: sql`available - ${d.quantity}`, sold_today: sql`sold_today + ${d.quantity}`, updated_at: new Date() }).where('code', '=', src.code).execute();
        await t.insertInto('purchase_orders').values({ public_id: id, buyer_business_id: b.id, npc_source: src.code, item_code: src.item_code, quantity: d.quantity, unit_price: src.unit_price, site_id: site.id, status: 'SHIPPED' }).execute();
        await this.receivingTask(t, id, b.id, site.id);
        return { ok: true, po: id, status: 'SHIPPED', total: (total + vat).toString() };
      }
      const sup = await this.c.business(String(d.supplier || ''), t); if (sup.id === b.id) throw bad('SELF_ORDER', 'Saját magadtól nem rendelhetsz.');
      const item = await t.selectFrom('item_catalog').select('code').where('code', '=', String(d.item || '').toUpperCase()).executeTakeFirst(); if (!item) throw notFound('ITEM_NOT_FOUND', 'Ismeretlen termék.');
      const unit = BigInt(d.unitPrice || '0'); this.c.assert(unit > 0n, 'BAD_PRICE', 'Egységár megadása kötelező.');
      await t.insertInto('purchase_orders').values({ public_id: id, buyer_business_id: b.id, supplier_business_id: sup.id, item_code: item.code, quantity: d.quantity, unit_price: unit.toString(), site_id: site.id, status: 'SENT' }).execute();
      await this.c.log('wf.po.sent', u.id, 'business', b.public_id, { po: id, supplier: sup.public_id }, t);
      return { ok: true, po: id, status: 'SENT' };
    });
  }
  /** B2B: a beszállító visszaigazol és kiszállít a saját készletéből (az áru elhagyja a készletét); számla a bevételezéskor */
  async supplierDecide(u: AuthUser, ref: string, d: { characterId: string; accept: boolean; fromSiteId?: string }) {
    return this.c.tx(async (t) => {
      const po = await t.selectFrom('purchase_orders').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst(); if (!po || !po.supplier_business_id) throw notFound('PO_NOT_FOUND', 'Nincs ilyen megrendelés.');
      await this.c.manager(u, d.characterId, po.supplier_business_id, ['CEO', 'MANAGER', 'SALES', 'OPERATIONS'], t);
      if (po.status !== 'SENT') throw conflict('PO_CLOSED', 'A megrendelés már nem dönthető el.');
      if (!d.accept) { await t.updateTable('purchase_orders').set({ status: 'REJECTED', updated_at: new Date() }).where('id', '=', po.id).execute(); return { ok: true, status: 'REJECTED' }; }
      const site = await this.c.b.site(String(d.fromSiteId || ''), t); if (site.business_id !== po.supplier_business_id) throw bad('NOT_OWN_SITE', 'Nem a beszállító telephelye.');
      await this.c.b.takeStock(t, site.id, po.item_code, BigInt(po.quantity), { reason: 'B2B_OUT', ref: ['po', po.public_id] });
      await t.updateTable('purchase_orders').set({ status: 'SHIPPED', updated_at: new Date() }).where('id', '=', po.id).execute();
      await this.receivingTask(t, po.public_id, po.buyer_business_id, po.site_id);
      return { ok: true, status: 'SHIPPED' };
    });
  }
  private async receivingTask(t: any, po: string, businessId: string, siteId: string) {
    return this.e.create(t, { prof: 'RAKTAROS', kind: 'BEVETELEZES', businessId, orderRef: `BES:${po}`, open: true, payload: { po, site: siteId, minSeconds: { CHECKED: 30 } }, key: `po-recv:${po}` });
  }
  private async receiveHook(t: any, task: any, to: string, _src: Src, _data: any) {
    if (to !== 'CHECKED') return;
    await this.receiveTx(t, task.payload?.po, task.public_id);
    await this.e.verify(t, { ...task, state: 'CHECKED' }, 'SERVER');
  }
  private async receiveTx(t: any, ref: string, by: string) {
    const po = await t.selectFrom('purchase_orders').selectAll().where('public_id', '=', ref).forUpdate().executeTakeFirstOrThrow();
    if (po.status !== 'SHIPPED') throw conflict('PO_NOT_SHIPPED', 'A megrendelés már be van vételezve vagy nem szállítás alatt áll.');
    await this.c.b.addStock(t, po.site_id, po.item_code, BigInt(po.quantity), { reason: 'PURCHASE_IN', ref: ['po', po.public_id], unitCost: BigInt(po.unit_price), quality: po.npc_source ? 70 : 90 });
    const inv = po.supplier_business_id ? await this.invoiceTx(t, { businessId: po.supplier_business_id, customerBusiness: po.buyer_business_id, subject: `Áruszállítás – ${po.quantity} × ${po.item_code} (${po.public_id})`, net: BigInt(po.unit_price) * BigInt(po.quantity), ref: `BES:${po.public_id}` }) : null;
    await t.updateTable('purchase_orders').set({ status: 'RECEIVED', invoice_id: inv ? (await t.selectFrom('business_invoices').select('id').where('public_id', '=', inv).executeTakeFirst())?.id : null, updated_at: new Date() }).where('id', '=', po.id).execute();
    return { invoice: inv, by };
  }
  /** vezetői bevételezés (ha a cégnek nincs raktárosa) – jutalék nélkül, naplózva */
  async receiveDirect(u: AuthUser, ref: string, d: { characterId: string }) {
    return this.c.tx(async (t) => {
      const po = await t.selectFrom('purchase_orders').selectAll().where('public_id', '=', String(ref).toUpperCase()).executeTakeFirst(); if (!po) throw notFound('PO_NOT_FOUND', 'Nincs ilyen megrendelés.');
      const { c } = await this.c.manager(u, d.characterId, po.buyer_business_id, ['CEO', 'MANAGER', 'OPERATIONS'], t);
      if (po.status !== 'SHIPPED') throw conflict('PO_NOT_SHIPPED', 'A megrendelés már be van vételezve vagy nem szállítás alatt áll.');
      const task = await t.selectFrom('wf_tasks').selectAll().where('order_ref', '=', `BES:${po.public_id}`).forUpdate().executeTakeFirst();
      if (task && task.state !== 'OPEN') throw conflict('IN_PROGRESS', 'A bevételezést egy raktáros már végzi.');
      const r = await this.receiveTx(t, po.public_id, c.public_id);
      if (task) await this.e.fail(t, task, 'Vezetői bevételezés történt.', 'WEB', c.id, 'CANCELLED');
      await this.c.log('wf.po.receive_direct', u.id, 'po', po.public_id, {}, t);
      return { ok: true, ...r };
    });
  }
  async purchaseOrders(u: AuthUser, bref: string, cid: string) {
    const { b } = await this.c.manager(u, cid, bref, ROLES);
    return { items: (await sql<any>`SELECT p.public_id, p.item_code, p.quantity, p.unit_price::text, p.status, p.npc_source, p.created_at, sb.name AS supplier, bb.name AS buyer, p.buyer_business_id = ${b.id} AS outgoing
      FROM purchase_orders p LEFT JOIN businesses sb ON sb.id = p.supplier_business_id JOIN businesses bb ON bb.id = p.buyer_business_id WHERE p.buyer_business_id = ${b.id} OR p.supplier_business_id = ${b.id} ORDER BY p.created_at DESC LIMIT 200`.execute(this.db)).rows };
  }
  /** keretszerződés: rögzített egységár, ismétlődő szállítás (mindegyik külön beszerzés → bevételezés → számla) */
  async salesContract(u: AuthUser, bref: string, d: { characterId: string; buyer: string; item: string; perDelivery: number; unitPrice: string; deliveries: number }) {
    await this.c.gateId('wf.business', 'az értékesítési szerződés');
    return this.c.tx(async (t) => {
      const { b } = await this.c.manager(u, d.characterId, bref, ['CEO', 'MANAGER', 'SALES'], t); await this.solvent(b);
      const buyer = await this.c.business(d.buyer, t); if (buyer.id === b.id) throw bad('SELF_ORDER', 'Saját cégeddel nem köthetsz szerződést.');
      this.c.assert(Number.isInteger(d.perDelivery) && d.perDelivery >= 1 && Number.isInteger(d.deliveries) && d.deliveries >= 1 && d.deliveries <= 52, 'BAD_TERMS', 'Szállításonként ≥1 egység, 1–52 szállítás.');
      const id = await this.c.nextId('ERT', t);
      await t.insertInto('sales_contracts').values({ public_id: id, seller_business_id: b.id, buyer_business_id: buyer.id, item_code: String(d.item).toUpperCase(), quantity_per_delivery: d.perDelivery, unit_price: BigInt(d.unitPrice).toString(), deliveries_total: d.deliveries, deliveries_done: 0, status: 'PROPOSED' }).execute();
      return { ok: true, contract: id };
    });
  }
  async salesContractDecide(u: AuthUser, ref: string, d: { characterId: string; accept: boolean }) {
    return this.c.tx(async (t) => {
      const s = await t.selectFrom('sales_contracts').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst(); if (!s || s.status !== 'PROPOSED') throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen javasolt szerződés.');
      await this.c.manager(u, d.characterId, s.buyer_business_id, ['CEO', 'MANAGER', 'OPERATIONS', 'FINANCE'], t);
      await t.updateTable('sales_contracts').set({ status: d.accept ? 'ACTIVE' : 'CANCELLED' }).where('id', '=', s.id).execute(); return { ok: true };
    });
  }
  async salesDeliver(u: AuthUser, ref: string, d: { characterId: string; fromSiteId: string; toSiteId?: string }) {
    return this.c.tx(async (t) => {
      const s = await t.selectFrom('sales_contracts').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst(); if (!s || s.status !== 'ACTIVE') throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen aktív szerződés.');
      await this.c.manager(u, d.characterId, s.seller_business_id, ['CEO', 'MANAGER', 'SALES', 'OPERATIONS'], t);
      const src = await this.c.b.site(d.fromSiteId, t); if (src.business_id !== s.seller_business_id) throw bad('NOT_OWN_SITE', 'Nem az eladó telephelye.');
      const dst = d.toSiteId ? await this.c.b.site(d.toSiteId, t) : await t.selectFrom('business_sites').selectAll().where('business_id', '=', s.buyer_business_id).orderBy('created_at').executeTakeFirst();
      if (!dst || dst.business_id !== s.buyer_business_id) throw bad('NO_BUYER_SITE', 'A vevőnek nincs telephelye.');
      await this.c.b.takeStock(t, src.id, s.item_code, BigInt(s.quantity_per_delivery), { reason: 'B2B_OUT', ref: ['sales', s.public_id] });
      const id = await this.c.nextId('BES', t);
      await t.insertInto('purchase_orders').values({ public_id: id, buyer_business_id: s.buyer_business_id, supplier_business_id: s.seller_business_id, item_code: s.item_code, quantity: s.quantity_per_delivery, unit_price: s.unit_price, site_id: dst.id, status: 'SHIPPED' }).execute();
      await this.receivingTask(t, id, s.buyer_business_id, dst.id);
      const done = s.deliveries_done + 1;
      await t.updateTable('sales_contracts').set({ deliveries_done: done, status: done >= s.deliveries_total ? 'COMPLETED' : 'ACTIVE' }).where('id', '=', s.id).execute();
      return { ok: true, po: id, delivery: done, of: s.deliveries_total };
    });
  }

  // =================== EREDMÉNYKIMUTATÁS ÉS VEZÉRLŐKÖZPONT ===================
  async pnl(u: AuthUser, bref: string, cid: string, days = 30) {
    const { b } = await this.c.manager(u, cid, bref, ['CEO', 'MANAGER', 'FINANCE']);
    const since = new Date(Date.now() - Math.max(1, Math.min(365, days)) * 86400000);
    const rows = (await sql<any>`SELECT e.type, SUM(CASE WHEN l.amount > 0 THEN l.amount ELSE 0 END)::text AS income, SUM(CASE WHEN l.amount < 0 THEN -l.amount ELSE 0 END)::text AS expense
      FROM postings l JOIN journal_entries e ON e.id = l.entry_id WHERE l.account_id = ${b.account_id} AND e.created_at >= ${since} GROUP BY e.type ORDER BY e.type`.execute(this.db)).rows;
    const cap = ['CAPITAL', 'BUSINESS_TRANSFER', 'LOAN_DISBURSE', 'LOAN_REPAY'];
    const op = rows.filter((r: any) => !cap.includes(r.type));
    const inc = op.reduce((s: bigint, r: any) => s + BigInt(r.income), 0n), exp = op.reduce((s: bigint, r: any) => s + BigInt(r.expense), 0n);
    const bal = (await this.db.selectFrom('ledger_accounts').select('balance').where('id', '=', b.account_id).executeTakeFirstOrThrow()).balance;
    const recv = (await sql<any>`SELECT COALESCE(SUM(gross), 0)::text AS s FROM business_invoices WHERE business_id = ${b.id} AND status IN ('ISSUED','OVERDUE')`.execute(this.db)).rows[0].s;
    const owe = (await sql<any>`SELECT COALESCE(SUM(gross), 0)::text AS s FROM business_invoices WHERE customer_business_id = ${b.id} AND status IN ('ISSUED','OVERDUE')`.execute(this.db)).rows[0].s;
    return { days, lines: rows, operatingIncome: inc.toString(), operatingExpense: exp.toString(), result: (inc - exp).toString(), balance: String(bal), receivables: recv, payables: owe, reputation: b.reputation, insolvency: b.insolvency_status };
  }
  async controlCenter(u: AuthUser, bref: string, cid: string) {
    const { b, role } = await this.c.manager(u, cid, bref, ROLES);
    const q = async (s: any) => (await s.execute(this.db)).rows[0];
    return { business: { public_id: b.public_id, name: b.name, reputation: b.reputation, insolvency: b.insolvency_status }, role,
      staff: await q(sql<any>`SELECT count(*)::int n FROM employment_contracts WHERE business_id = ${b.id} AND status = 'ACTIVE'`),
      onShift: await q(sql<any>`SELECT count(*)::int n FROM work_shifts s JOIN employment_contracts c ON c.id = s.contract_id WHERE c.business_id = ${b.id} AND s.status = 'ACTIVE' AND s.ended_at IS NULL`),
      tasks: (await sql<any>`SELECT state, count(*)::int n FROM wf_tasks WHERE business_id = ${b.id} AND created_at > now() - interval '7 days' GROUP BY state`.execute(this.db)).rows,
      openQuotes: await q(sql<any>`SELECT count(*)::int n FROM business_quotes WHERE business_id = ${b.id} AND status = 'SENT'`),
      openOrders: await q(sql<any>`SELECT count(*)::int n FROM purchase_orders WHERE (buyer_business_id = ${b.id} OR supplier_business_id = ${b.id}) AND status IN ('SENT','CONFIRMED','SHIPPED')`),
      fleet: await q(sql<any>`SELECT count(*)::int n FROM vehicles WHERE owner_business_id = ${b.id}`),
      stockLines: await q(sql<any>`SELECT count(*)::int n, COALESCE(SUM(st.quantity), 0)::text AS units FROM stock st JOIN business_sites s ON s.id = st.site_id WHERE s.business_id = ${b.id} AND st.quantity > 0`),
      perf: (await sql<any>`SELECT x.profession_code, count(*)::int AS verified, round(avg(r.score)::numeric, 2) AS rating FROM wf_tasks x LEFT JOIN wf_ratings r ON r.task_id = x.id WHERE x.business_id = ${b.id} AND x.state = 'VERIFIED' AND x.verified_at > now() - interval '30 days' GROUP BY x.profession_code`.execute(this.db)).rows,
      npcOrders: (await sql<any>`SELECT public_id, profile_code, budget::text, status, expires_at FROM npc_orders WHERE business_id = ${b.id} AND status = 'ACCEPTED' ORDER BY created_at DESC LIMIT 20`.execute(this.db)).rows };
  }

  // =================== CSŐDELJÁRÁS ===================
  /** automatikus: lejárt (türelmi időn túli) tartozás, amit a cégszámla nem fedez → eljárás; új kötelezettség tiltva */
  async insolvencySweep() {
    const grace = await this.c.int('insolvency_grace_days'); let n = 0;
    const rows = (await sql<any>`SELECT b.id, b.public_id, a.balance::text AS bal, SUM(i.gross)::text AS owed, json_agg(json_build_object('invoice', i.public_id, 'creditor', i.business_id, 'gross', i.gross::text)) AS debts
      FROM business_invoices i JOIN businesses b ON b.id = i.customer_business_id JOIN ledger_accounts a ON a.id = b.account_id
      WHERE i.status = 'OVERDUE' AND i.due_at < now() - make_interval(days => ${grace}) AND b.status = 'ACTIVE' AND b.insolvency_status IS DISTINCT FROM 'PROCEEDING'
      GROUP BY b.id, b.public_id, a.balance HAVING a.balance < SUM(i.gross)`.execute(this.db)).rows;
    for (const r of rows) await this.c.tx(async (t) => {
      await t.insertInto('insolvency_proceedings').values({ public_id: await this.c.nextId('CSOD', t), business_id: r.id, reason: `Lejárt tartozás ${r.owed} NFt, fedezet ${r.bal} NFt`, debts: JSON.stringify(r.debts), status: 'OPEN' }).execute();
      await t.updateTable('businesses').set({ insolvency_status: 'PROCEEDING', insolvency_since: new Date() }).where('id', '=', r.id).execute();
      await this.c.log('wf.insolvency.open', null, 'business', r.public_id, { owed: r.owed, balance: r.bal }, t); n++;
    });
    return { opened: n };
  }
  /** rendezés: a teljes tartozás kifizethető → SETTLED; egyébként felszámolás: a cégszámla egyenlege arányosan a hitelezőknek */
  async insolvencyResolve(u: AuthUser, ref: string, d: { characterId?: string; mode: 'SETTLE' | 'LIQUIDATE' }) {
    return this.c.tx(async (t) => {
      const p = await t.selectFrom('insolvency_proceedings').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst(); if (!p || p.status !== 'OPEN') throw notFound('PROCEEDING_NOT_FOUND', 'Nincs ilyen nyitott eljárás.');
      const b = await t.selectFrom('businesses').selectAll().where('id', '=', p.business_id).executeTakeFirstOrThrow();
      const acc = await t.selectFrom('ledger_accounts').select(['id', 'balance']).where('id', '=', b.account_id).forUpdate().executeTakeFirstOrThrow();
      const open = await t.selectFrom('business_invoices').selectAll().where('customer_business_id', '=', b.id).where('status', 'in', ['ISSUED', 'OVERDUE']).forUpdate().execute();
      const owed = open.reduce((s: bigint, i: any) => s + BigInt(i.gross), 0n); const bal = BigInt(acc.balance);
      if (d.mode === 'SETTLE') {
        if (d.characterId) await this.c.manager(u, d.characterId, b.id, ['CEO', 'FINANCE'], t);
        if (bal < owed) throw conflict('STILL_INSOLVENT', `A fedezet (${bal}) nem elég a tartozásra (${owed}).`);
        for (const i of open) await this.payTx(t, i.public_id, acc.id, u.id, null);
        await t.updateTable('insolvency_proceedings').set({ status: 'SETTLED', closed_at: new Date() }).where('id', '=', p.id).execute();
        await t.updateTable('businesses').set({ insolvency_status: 'NONE', insolvency_since: null }).where('id', '=', b.id).execute();
        return { ok: true, status: 'SETTLED' };
      }
      // felszámolás: csak a tulajdonosi (owner) végpontról
      const pool = bal > 0n ? bal : 0n; const dist: any[] = []; let paid = 0n;
      const lines: any[] = [];
      for (const [k, i] of open.entries()) {
        const share = k === open.length - 1 ? pool - paid : (owed > 0n ? pool * BigInt(i.gross) / owed : 0n); paid += share;
        if (share > 0n) lines.push({ accountId: await this.c.bizAccount(i.business_id, t), amount: share });
        dist.push({ invoice: i.public_id, creditor: i.business_id, gross: String(i.gross), paid: share.toString() });
      }
      const e = lines.length ? await this.c.post(t, { idempotencyKey: `insolvency:${p.id}`, type: 'INSOLVENCY_DISTRIBUTION', reason: `Felszámolási vagyonfelosztás – ${b.name} (${p.public_id})`, actorUserId: u.id, metadata: { proceeding: p.public_id }, lines: [{ accountId: acc.id, amount: -pool }, ...lines] }) : null;
      for (const i of open) await t.updateTable('business_invoices').set({ status: 'WRITTEN_OFF' }).where('id', '=', i.id).execute();
      await t.updateTable('insolvency_proceedings').set({ status: 'LIQUIDATED', distributed: JSON.stringify(dist), entry_id: e?.id || null, closed_at: new Date() }).where('id', '=', p.id).execute();
      await t.updateTable('businesses').set({ insolvency_status: 'LIQUIDATED', status: 'DISSOLVED', dissolved_at: new Date(), sale_price: null }).where('id', '=', b.id).execute();
      await t.updateTable('employment_contracts').set({ status: 'ENDED', ended_at: new Date(), end_kind: 'INSOLVENCY' }).where('business_id', '=', b.id).where('status', '=', 'ACTIVE').execute();
      await this.c.log('wf.insolvency.liquidate', u.id, 'business', b.public_id, { pool: pool.toString(), owed: owed.toString() }, t);
      return { ok: true, status: 'LIQUIDATED', distributed: dist };
    });
  }
  async insolvencies() {
    return { items: (await sql<any>`SELECT p.public_id, b.name, b.public_id AS business, p.reason, p.status, p.opened_at, p.closed_at, p.distributed FROM insolvency_proceedings p JOIN businesses b ON b.id = p.business_id ORDER BY p.opened_at DESC LIMIT 100`.execute(this.db)).rows };
  }
}
