import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { WfCore, Src, bad, conflict, forbidden, notFound } from './wf.core';
import { JobEngine } from './engine.service';
import { WfHooks } from './transport.service';
import { RetailService } from '../biz/retail.service';
import { DispatchService } from '../state/dispatch.service';
import { AuthUser } from '../common/auth.decorators';

/** további ajánlattípusok kezelői (pl. Business 2.0 általános árajánlat) – körkörös függés nélkül */
export const OfferHandlers: Record<string, (t: any, q: any, meta: any, ch: any, payAcc: string, u: AuthUser) => Promise<any>> = {};
const NEWS_CATS = ['BELFOLD', 'GAZDASAG', 'BUNUGY', 'KOZELET', 'SPORT', 'KULTURA', 'VELEMENY'];

/**
 * NEMESIS COMMERCIAL – a 13 kereskedelmi/szolgáltató szakma a meglévő rendszereken: bolt (RetailService), étterem (főzési
 * receptek + LIFE inventory), ingatlanpiac (properties), járművek (vehicles), főkönyv. Minden bevétel valódi vevőtől, valódi
 * ügyletből érkezik; a jutalék a valódi ügylet nettó értékéből számolódik (payroll).
 * Szakmánként elkülönített jogosultság: a biztonsági őrnek NINCS rendőrségi joga; a könyvelő csak a megbízója adatait látja.
 */
@Injectable()
export class CommercialService {
  constructor(private c: WfCore, private e: JobEngine, private retail: RetailService, private dispatch: DispatchService) {
    e.hooks.SZAKACS = (t, task, to, src, data) => this.cookHook(t, task, to, src, data);
    e.hooks.INGATLANKOZVETITO = (t, task, to) => this.brokerHook(t, task, to);
    for (const p of ['KONYVELO', 'UGYVED']) e.hooks[p] = (t, task, to, src, data) => this.escrowHook(t, task, to, src, data);
    e.hooks.UJSAGIRO = (t, task, to) => this.newsHook(t, task, to);
    e.hooks.KOZUTKEZELO = (t, task, to) => this.npcHook(t, task, to);
  }
  get db() { return this.c.db; }

  /** bruttó ár → nettó + ÁFA (a meglévő vat_bps) */
  private async vatSplit(gross: bigint) { const v = await this.c.b.bps('vat_bps'); const vat = (gross * v) / (10000n + v); return { net: gross - vat, vat }; }
  private async saleLines(t: any, payAcc: string, businessId: string, gross: bigint) {
    const { net, vat } = await this.vatSplit(gross); const tax = await this.c.sysAccount('TAX_REVENUE', t);
    return { net, vat, lines: [{ accountId: payAcc, amount: -gross }, { accountId: await this.c.bizAccount(businessId, t), amount: net }, ...(vat > 0n ? [{ accountId: tax.id, amount: vat }] : [])] };
  }
  private async fund(t: any, charId: string, amount: bigint, from?: string) {
    const acc = await this.c.charAcc(t, charId, from); if (BigInt(acc.balance) < amount) throw bad('INSUFFICIENT_FUNDS', `Nincs elég fedezet: ${amount} NFt szükséges.`); return acc;
  }
  /** kiszolgáló dolgozó: aktív szerződés az adott cégnél, a szakmában, jelenléttel igazolt műszakban; nem a vevő fiókja */
  private async servingWorker(t: any, ref: string, prof: string, businessId: string, buyerId: string) {
    const w = await this.c.charRef(ref, t); const p = await this.c.prof(prof, t); await this.c.gate(p, 'a kiszolgálás');
    if (w.id === buyerId || await this.c.sameUser(w.id, buyerId, t)) throw forbidden('SELF_DEAL', 'Saját magadat (vagy saját fiókod karakterét) nem szolgálhatod ki jutalékért.');
    const ct = await this.e.eligible(t, w.id, p, { business_id: businessId });
    return { w, p, ct };
  }
  private async serviceTask(t: any, o: { prof: string; kind: string; businessId: string; worker: any; contractId: string; customer: string; ref: string; value: bigint; key: string; payload?: any }) {
    const task = await this.e.create(t, { prof: o.prof, kind: o.kind, businessId: o.businessId, contractId: o.contractId, assignee: o.worker, customer: o.customer, orderRef: o.ref, value: o.value, payload: o.payload, key: o.key });
    if (task.state !== 'VERIFIED') await this.e.verify(t, task, 'SERVER');
    return task.public_id;
  }

  // =================== BOLTI ELADÓ ===================
  /** kiszolgált vásárlás: a meglévő bolti vásárlás + a kiszolgáló eladó jutaléka a valódi nettó eladásból */
  async retailServed(u: AuthUser, shopId: string, d: { characterId: string; itemCode: string; quantity: number; payMethod: 'CASH' | 'CARD'; idempotencyKey: string; expectedPrice?: string; clerk: string }) {
    const buyer = await this.c.myChar(u, d.characterId);
    const shop = await this.db.selectFrom('shops').select(['id', 'business_id', 'public_id']).where((eb: any) => eb.or([eb(sql`id::text`, '=', shopId), eb('public_id', '=', String(shopId).toUpperCase())])).executeTakeFirst();
    if (!shop) throw notFound('SHOP_NOT_FOUND', 'Nincs ilyen üzlet.');
    await this.c.tx((t) => this.servingWorker(t, d.clerk, 'ELADO', shop.business_id, buyer.id));   // előellenőrzés: ne fizessen a vevő hiába
    const r: any = await this.retail.buy(u, shopId, d);
    const rc = await this.db.selectFrom('sales_receipts').select(['public_id', 'net']).where('public_id', '=', r.receipt).executeTakeFirstOrThrow();
    const task = await this.c.tx(async (t) => {
      const { w, ct } = await this.servingWorker(t, d.clerk, 'ELADO', shop.business_id, buyer.id);
      return this.serviceTask(t, { prof: 'ELADO', kind: 'ELADAS', businessId: shop.business_id, worker: w.id, contractId: ct.id, customer: buyer.id, ref: `NYU:${rc.public_id}`, value: BigInt(rc.net), key: `retail-serve:${rc.public_id}`, payload: { shop: shop.public_id } });
    });
    return { ...r, servedTask: task };
  }

  // =================== ÉTTEREM: SZAKÁCS ÉS KISZOLGÁLÁS ===================
  async setMenu(u: AuthUser, bref: string, d: { characterId: string; recipe: string; siteId: string; price: string; active?: boolean }) {
    await this.c.gateId('wf.restaurant', 'az étlap');
    return this.c.tx(async (t) => {
      const { c, b } = await this.c.manager(u, d.characterId, bref, ['CEO', 'MANAGER', 'SALES'], t);
      const r = await t.selectFrom('cooking_recipes').selectAll().where('code', '=', String(d.recipe).toUpperCase()).where('active', '=', true).executeTakeFirst(); if (!r) throw notFound('RECIPE_NOT_FOUND', 'Nincs ilyen recept.');
      const site = await this.c.b.site(d.siteId, t); if (site.business_id !== b.id) throw bad('NOT_OWN_SITE', 'Nem a cég telephelye.');
      const price = BigInt(d.price); const base = await this.recipeBase(t, r);
      const lo = base * BigInt(await this.c.int('wf_price_min_pct')) / 100n, hi = base * BigInt(await this.c.int('wf_price_max_pct')) / 100n;
      if (price < lo || price > hi) throw bad('PRICE_OUT_OF_RANGE', `Az ár a szabályozott sávon kívül esik (${lo}–${hi} NFt / adag).`);
      await t.insertInto('restaurant_menu').values({ business_id: b.id, recipe_code: r.code, site_id: site.id, price: price.toString(), active: d.active !== false })
        .onConflict((oc: any) => oc.columns(['business_id', 'recipe_code']).doUpdateSet({ site_id: site.id, price: price.toString(), active: d.active !== false })).execute();
      await this.c.log('wf.menu.set', u.id, 'business', b.public_id, { recipe: r.code, price: price.toString(), by: c.public_id }, t);
      return { ok: true };
    });
  }
  private async recipeBase(t: any, r: any) {
    let s = 0n; for (const i of r.inputs as any[]) { const it = await t.selectFrom('item_catalog').select('base_price').where('code', '=', i.item).executeTakeFirst(); s += BigInt(it?.base_price || 0) * BigInt(i.qty); }
    return (s > 0n ? s : 500n) / BigInt(Math.max(1, r.output_qty));
  }
  async menu(bref: string) {
    const b = await this.c.business(bref);
    return { business: b.name, items: (await sql<any>`SELECT m.recipe_code, r.name, r.output_item, m.price::text, COALESCE(st.quantity, 0)::text AS available FROM restaurant_menu m JOIN cooking_recipes r ON r.code = m.recipe_code
      LEFT JOIN stock st ON st.site_id = m.site_id AND st.item_code = r.output_item WHERE m.business_id = ${b.id} AND m.active ORDER BY r.name`.execute(this.db)).rows };
  }
  /** főzés: a cég raktárából valódi alapanyag → valódi étel a cég készletébe (a LIFE-ban elfogyasztható tárgy) */
  async cook(u: AuthUser, d: { characterId: string; recipe: string; batches: number }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('SZAKACS'); await this.c.gate(p, 'a főzés');
    this.c.assert(Number.isInteger(d.batches) && d.batches >= 1 && d.batches <= 20, 'BAD_BATCHES', '1–20 adag.');
    return this.c.tx(async (t) => {
      const ct = await this.c.requireContract(ch.id, p, {}, t); await this.e.eligible(t, ch.id, p, { business_id: ct.business_id });
      const m = await t.selectFrom('restaurant_menu').selectAll().where('business_id', '=', ct.business_id).where('recipe_code', '=', String(d.recipe).toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!m) throw notFound('NOT_ON_MENU', 'A recept nincs a munkáltató étlapján.');
      const r = await t.selectFrom('cooking_recipes').selectAll().where('code', '=', m.recipe_code).executeTakeFirstOrThrow();
      for (const i of r.inputs as any[]) await this.c.b.takeStock(t, m.site_id, i.item, BigInt(i.qty * d.batches), { reason: 'WORK_CONSUME', ref: ['cook', ch.public_id] });
      const task = await this.e.create(t, { prof: 'SZAKACS', kind: 'FOZES', businessId: ct.business_id, contractId: ct.id, assignee: ch.id, orderRef: `MENU:${r.code}`, units: r.output_qty * d.batches,
        payload: { site: m.site_id, recipe: r.code, out: r.output_item, qty: r.output_qty * d.batches, batches: d.batches, minSeconds: { COOKED: Math.min(600, Math.ceil(r.duration_s * d.batches / 10)) } }, key: null });
      return { ok: true, task: task.public_id, state: task.state };
    });
  }
  private async cookHook(t: any, task: any, to: string, _src: Src, _data: any) {
    const pl = task.payload || {};
    if (to === 'COOKED') {
      await this.c.b.addStock(t, pl.site, pl.out, BigInt(pl.qty), { reason: 'WORK_OUTPUT', ref: ['task', task.public_id], quality: 90 });
      await this.e.verify(t, { ...task, state: 'COOKED' }, 'SERVER');
    }
    if (to === 'CANCELLED' || to === 'FAILED') {   // félbehagyott főzés: az alapanyag visszakerül (nem vész el, nem duplikálódik)
      const r = await t.selectFrom('cooking_recipes').select('inputs').where('code', '=', pl.recipe).executeTakeFirst();
      for (const i of (r?.inputs || []) as any[]) await this.c.b.addStock(t, pl.site, i.item, BigInt(i.qty * Number(pl.batches || 0)), { reason: 'WORK_RETURN', ref: ['task', task.public_id], skipCapacity: true });
    }
  }
  /** éttermi rendelés: a vendég fizet (ÁFA-val), a kész étel a cég készletéből a vendég inventoryjába kerül; a kiszolgáló jutalékot kap */
  async restaurantOrder(u: AuthUser, bref: string, d: { characterId: string; recipe: string; quantity: number; payMethod?: 'CASH' | 'CARD'; waiter?: string; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId); await this.c.gateId('wf.restaurant', 'az éttermi rendelés');
    this.c.assert(Number.isInteger(d.quantity) && d.quantity >= 1 && d.quantity <= 10, 'BAD_QTY', '1–10 adag.');
    const key = `rest:${ch.id}:${d.idempotencyKey}`;
    return this.c.tx(async (t) => {
      await this.c.lock(t, key);
      const prev = await t.selectFrom('journal_entries').select(['id', 'metadata']).where('idempotency_key', '=', key).executeTakeFirst(); if (prev) return { ok: true, replayed: true, ...(prev.metadata || {}) };
      const b = await this.c.business(bref, t);
      if (await this.c.staffOf(ch.id, b.id, t)) throw forbidden('OWN_BUSINESS', 'A saját munkahelyeden vendégként nem rendelhetsz.');
      const m = await t.selectFrom('restaurant_menu').selectAll().where('business_id', '=', b.id).where('recipe_code', '=', String(d.recipe).toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!m) throw notFound('NOT_ON_MENU', 'Nincs ilyen étel az étlapon.');
      const r = await t.selectFrom('cooking_recipes').selectAll().where('code', '=', m.recipe_code).executeTakeFirstOrThrow();
      const waiter = d.waiter ? await this.servingWorker(t, d.waiter, 'PINCER', b.id, ch.id) : null;
      const gross = BigInt(m.price) * BigInt(d.quantity);
      const acc = await this.fund(t, ch.id, gross, d.payMethod === 'CARD' ? 'CHECKING' : 'CASH');
      if (d.payMethod === 'CARD') {   // ugyanaz a kártyaszabály, mint a bolti vásárlásnál: aktív kártya + napi limit
        const card = await t.selectFrom('bank_cards').selectAll().where('character_id', '=', ch.id).where('status', '=', 'ACTIVE').executeTakeFirst();
        if (!card) throw forbidden('NO_CARD', 'Nincs aktív bankkártyád – igényelj egyet a Bank oldalon.');
        const dd = new Date().toISOString().slice(0, 10);
        await t.insertInto('bank_card_usage').values({ card_id: card.id, day: dd, spent: '0' }).onConflict((oc: any) => oc.columns(['card_id', 'day']).doNothing()).execute();
        const use = await t.selectFrom('bank_card_usage').select('spent').where('card_id', '=', card.id).where('day', '=', dd).forUpdate().executeTakeFirstOrThrow();
        if (BigInt(use.spent) + gross > BigInt(card.daily_limit)) throw bad('CARD_LIMIT', `A napi kártyalimit (${card.daily_limit} NFt) túllépve.`);
        await t.updateTable('bank_card_usage').set({ spent: (BigInt(use.spent) + gross).toString() }).where('card_id', '=', card.id).where('day', '=', dd).execute();
      }
      await this.c.b.takeStock(t, m.site_id, r.output_item, BigInt(d.quantity), { reason: 'RETAIL_SALE', ref: ['rest', b.public_id] });
      const out = await this.c.k.give(t, ch.id, r.output_item, d.quantity, 90, { produced_at: new Date().toISOString(), restaurant: b.public_id });
      await this.c.k.itemEvent(t, { key: `${key}:out`, kind: 'RESTAURANT_SALE', code: r.output_item, toInstanceId: out.ids[0], to: out.container, qty: d.quantity, userId: u.id, charId: ch.id });
      const s = await this.saleLines(t, acc.id, b.id, gross);
      const e = await this.c.post(t, { idempotencyKey: key, type: 'RETAIL', reason: `Éttermi fogyasztás – ${b.name}: ${d.quantity} × ${r.name}`, actorUserId: u.id, actorCharacterId: ch.id, metadata: { item: r.output_item, qty: d.quantity, net: s.net.toString(), vat: s.vat.toString() }, lines: s.lines });
      const task = waiter ? await this.serviceTask(t, { prof: 'PINCER', kind: 'KISZOLGALAS', businessId: b.id, worker: waiter.w.id, contractId: waiter.ct.id, customer: ch.id, ref: `REST:${e.id}`, value: s.net, key: `rest-serve:${e.id}` }) : null;
      return { ok: true, replayed: false, item: r.output_item, quantity: d.quantity, total: gross.toString(), servedTask: task };
    });
  }

  // =================== AJÁNLAT → ELFOGADÁS (jármű, biztosítás, őrzés, ügyvéd, könyvelő) ===================
  private async offer(t: any, o: { businessId: string; customerChar?: string | null; customerBusiness?: string | null; ref: string; subject: string; total: bigint; meta: any; days?: number }) {
    const q = await t.insertInto('business_quotes').values({ public_id: await this.c.nextId('AAJ', t), business_id: o.businessId, customer_character_id: o.customerChar || null, customer_business_id: o.customerBusiness || null,
      subject: o.subject.slice(0, 200), lines: JSON.stringify([{ text: o.subject, amount: o.total.toString(), meta: o.meta }]), total: o.total.toString(), ref: o.ref, valid_until: new Date(Date.now() + (o.days || 3) * 86400000), status: 'SENT' }).returning('public_id').executeTakeFirstOrThrow();
    if (o.customerChar) await this.c.notify(o.customerChar, `Új ajánlat: ${o.subject}`, `${o.total} NFt – fogadd el a Munka → Ajánlataim oldalon.`);
    return q.public_id;
  }
  async myOffers(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    return { items: (await sql<any>`SELECT q.public_id, q.subject, q.total::text, q.ref, q.status, q.valid_until, q.created_at, b.name AS business FROM business_quotes q JOIN businesses b ON b.id = q.business_id
      WHERE q.customer_character_id = ${ch.id} OR q.customer_business_id IN (SELECT business_id FROM business_members WHERE character_id = ${ch.id} AND is_manager) ORDER BY q.created_at DESC LIMIT 50`.execute(this.db)).rows };
  }
  async rejectOffer(u: AuthUser, ref: string, d: { characterId: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    const r = await this.db.updateTable('business_quotes').set({ status: 'REJECTED', decided_at: new Date() }).where('public_id', '=', String(ref).toUpperCase()).where('customer_character_id', '=', ch.id).where('status', '=', 'SENT').executeTakeFirst();
    if (!Number(r.numUpdatedRows)) throw notFound('OFFER_NOT_FOUND', 'Nincs ilyen nyitott ajánlatod.'); return { ok: true };
  }
  async acceptOffer(u: AuthUser, ref: string, d: { characterId: string; payMethod?: 'CASH' | 'CHECKING'; business?: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const q = await t.selectFrom('business_quotes').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
      if (!q) throw notFound('OFFER_NOT_FOUND', 'Nincs ilyen ajánlat.');
      if (q.customer_business_id) await this.c.manager(u, d.characterId, q.customer_business_id, ['CEO', 'MANAGER', 'FINANCE'], t);
      else if (q.customer_character_id !== ch.id) throw forbidden('NOT_CUSTOMER', 'Ez az ajánlat nem neked szól.');
      if (q.status !== 'SENT') throw conflict('OFFER_CLOSED', 'Az ajánlat már nem elfogadható.');
      if (new Date(q.valid_until) < new Date()) { await t.updateTable('business_quotes').set({ status: 'EXPIRED' }).where('id', '=', q.id).execute(); throw conflict('OFFER_EXPIRED', 'Az ajánlat lejárt.'); }
      const meta = (q.lines as any[])[0]?.meta || {}; const kind = String(q.ref).split(':')[0]; const total = BigInt(q.total);
      const payAcc = q.customer_business_id ? await this.c.bizAccount(q.customer_business_id, t) : (await this.fund(t, ch.id, total, d.payMethod)).id;
      if (q.customer_business_id) { const bal = (await t.selectFrom('ledger_accounts').select('balance').where('id', '=', payAcc).executeTakeFirstOrThrow()).balance; if (BigInt(bal) < total) throw bad('INSUFFICIENT_FUNDS', 'A cégszámlán nincs elég fedezet.'); }
      let out: any = {};
      if (kind === 'VEH') out = await this.vehicleSale(t, q, meta, ch, payAcc, u);
      else if (kind === 'INS') out = await this.insurancePolicy(t, q, meta, ch, payAcc, u);
      else if (kind === 'SEC') out = await this.securityStart(t, q, meta, ch);
      else if (kind === 'LAW' || kind === 'ACC') out = await this.escrowStart(t, q, meta, ch, payAcc, u, kind);
      else if (OfferHandlers[kind]) out = await OfferHandlers[kind](t, q, meta, ch, payAcc, u);
      else throw bad('OFFER_KIND', 'Ezt az ajánlatot a saját folyamatában kell elfogadni (pl. építési ajánlat).');
      await t.updateTable('business_quotes').set({ status: 'ACCEPTED', decided_at: new Date() }).where('id', '=', q.id).execute();
      await this.c.log('wf.offer.accept', u.id, 'quote', q.public_id, { kind, total: total.toString() }, t);
      return { ok: true, ...out };
    });
  }

  // =================== JÁRMŰKERESKEDŐ ===================
  async vehicleOffer(u: AuthUser, d: { characterId: string; plate: string; buyer: string; price: string }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('JARMUKERESKEDO'); await this.c.gate(p, 'a járműeladás');
    return this.c.tx(async (t) => {
      const ct = await this.c.requireContract(ch.id, p, {}, t); await this.e.eligible(t, ch.id, p, { business_id: ct.business_id });
      const v = await t.selectFrom('vehicles as v').innerJoin('vehicle_models as m', 'm.code', 'v.model_code').select(['v.id', 'v.plate', 'v.owner_business_id', 'v.status', 'm.price', 'm.make', 'm.model']).where('v.plate', '=', String(d.plate).toUpperCase()).executeTakeFirst();
      if (!v || v.owner_business_id !== ct.business_id) throw notFound('VEHICLE_NOT_FOUND', 'A jármű nincs a kereskedés flottájában.');
      const buyer = await this.c.charRef(d.buyer, t);
      if (buyer.id === ch.id || await this.c.sameUser(buyer.id, ch.id, t)) throw forbidden('SELF_DEAL', 'Saját magadnak (vagy saját fiókod karakterének) nem adhatsz el jutalékért.');
      const price = BigInt(d.price), base = BigInt(v.price);
      const lo = base * BigInt(await this.c.int('wf_price_min_pct')) / 100n, hi = base * BigInt(await this.c.int('wf_price_max_pct')) / 100n;
      if (price < lo || price > hi) throw bad('PRICE_OUT_OF_RANGE', `Az ár a szabályozott sávon kívül esik (${lo}–${hi} NFt).`);
      const id = await this.offer(t, { businessId: ct.business_id, customerChar: buyer.id, ref: `VEH:${v.plate}`, subject: `${v.make} ${v.model} (${v.plate}) adásvétel`, total: price, meta: { vehicleId: v.id, agent: ch.id, contract: ct.id } });
      return { ok: true, offer: id };
    });
  }
  private async vehicleSale(t: any, q: any, meta: any, buyer: any, payAcc: string, u: AuthUser) {
    const v = await t.selectFrom('vehicles').selectAll().where('id', '=', meta.vehicleId).forUpdate().executeTakeFirst();
    if (!v || v.owner_business_id !== q.business_id) throw conflict('VEHICLE_GONE', 'A jármű már nem a kereskedésé.');
    const gross = BigInt(q.total); const s = await this.saleLines(t, payAcc, q.business_id, gross);
    const e = await this.c.post(t, { idempotencyKey: `veh-sale:${q.id}`, type: 'SALE', reason: `Járműeladás – ${v.plate} (${q.public_id})`, actorUserId: u.id, actorCharacterId: buyer.id, metadata: { vehicleId: v.id }, lines: s.lines });
    await t.updateTable('vehicles').set({ owner_character_id: buyer.id, owner_business_id: null, holder_character_id: null, purchase_price: gross.toString(), version: sql`version + 1` }).where('id', '=', v.id).execute();
    await t.updateTable('business_assets').set({ disposed_at: new Date() }).where('vehicle_id', '=', v.id).where('disposed_at', 'is', null).execute();
    await t.insertInto('ownership_history').values({ asset_type: 'VEHICLE', asset_id: v.id, from_character_id: null, to_character_id: buyer.id, kind: 'MARKET_SALE', price: gross.toString(), entry_id: e.id, actor_user_id: u.id, note: `Kereskedés: ${q.business_id}` }).execute();
    const ct = await t.selectFrom('employment_contracts').select(['id', 'status']).where('id', '=', meta.contract).executeTakeFirst();
    const task = ct?.status === 'ACTIVE' ? await this.serviceTask(t, { prof: 'JARMUKERESKEDO', kind: 'ELADAS', businessId: q.business_id, worker: meta.agent, contractId: ct.id, customer: buyer.id, ref: `VEH:${v.plate}`, value: s.net, key: `veh-sale:${q.id}` }) : null;
    return { plate: v.plate, entryId: e.id, task };
  }

  // =================== BIZTOSÍTÁSI ÜGYINTÉZŐ ===================
  async insuranceOffer(u: AuthUser, d: { characterId: string; plate: string; periods: number }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('BIZTOSITASI'); await this.c.gate(p, 'a kötvénykötés');
    this.c.assert(Number.isInteger(d.periods) && d.periods >= 1 && d.periods <= 12, 'BAD_PERIODS', '1–12 × 30 nap.');
    return this.c.tx(async (t) => {
      const ct = await this.c.requireContract(ch.id, p, {}, t); await this.e.eligible(t, ch.id, p, { business_id: ct.business_id });
      const v = await t.selectFrom('vehicles').select(['id', 'plate', 'owner_character_id']).where('plate', '=', String(d.plate).toUpperCase()).executeTakeFirst();
      if (!v?.owner_character_id) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen magántulajdonú jármű.');
      if (v.owner_character_id === ch.id || await this.c.sameUser(v.owner_character_id, ch.id, t)) throw forbidden('SELF_DEAL', 'Saját járművedre nem köthetsz jutalékos kötvényt.');
      const total = BigInt(await this.c.int('wf_insurance_premium_month')) * BigInt(d.periods);
      const id = await this.offer(t, { businessId: ct.business_id, customerChar: v.owner_character_id, ref: `INS:${v.plate}`, subject: `Gépjármű-biztosítás – ${v.plate} (${d.periods * 30} nap)`, total, meta: { vehicleId: v.id, days: d.periods * 30, agent: ch.id, contract: ct.id } });
      return { ok: true, offer: id, premium: total.toString() };
    });
  }
  private async insurancePolicy(t: any, q: any, meta: any, cust: any, payAcc: string, u: AuthUser) {
    const v = await t.selectFrom('vehicles').select(['id', 'plate', 'owner_character_id', 'insured_until']).where('id', '=', meta.vehicleId).forUpdate().executeTakeFirst();
    if (!v || v.owner_character_id !== cust.id) throw conflict('NOT_OWNER', 'A jármű már nem a tiéd.');
    const from = new Date(Math.max(Date.now(), v.insured_until ? new Date(v.insured_until).getTime() + 86400000 : 0));
    const until = new Date(from.getTime() + (Number(meta.days) - 1) * 86400000).toISOString().slice(0, 10);
    const s = await this.saleLines(t, payAcc, q.business_id, BigInt(q.total));
    await this.c.post(t, { idempotencyKey: `ins:${q.id}`, type: 'INSURANCE', reason: `Gépjármű-biztosítás – ${v.plate} (${meta.days} nap, ${q.public_id})`, actorUserId: u.id, actorCharacterId: cust.id, metadata: { vehicleId: v.id, until }, lines: s.lines });
    await t.updateTable('vehicles').set({ insured_until: until }).where('id', '=', v.id).execute();
    const ct = await t.selectFrom('employment_contracts').select(['id', 'status']).where('id', '=', meta.contract).executeTakeFirst();
    const task = ct?.status === 'ACTIVE' ? await this.serviceTask(t, { prof: 'BIZTOSITASI', kind: 'KOTVENY', businessId: q.business_id, worker: meta.agent, contractId: ct.id, customer: cust.id, ref: `INS:${v.plate}`, value: s.net, key: `ins:${q.id}` }) : null;
    return { insuredUntil: until, task };
  }

  // =================== INGATLANKÖZVETÍTŐ ===================
  /** az eladó tulajdonos megbízást ad egy közvetítő irodának (rögzített ár és díj) */
  async brokerMandate(u: AuthUser, d: { characterId: string; property: string; agency: string; price: string }) {
    const ch = await this.c.myChar(u, d.characterId); await this.c.gateId('wf.realestate', 'az ingatlan-megbízás');
    return this.c.tx(async (t) => {
      const p = await t.selectFrom('properties').selectAll().where((eb: any) => eb.or([eb(sql`id::text`, '=', d.property), eb('public_id', '=', String(d.property).toUpperCase())])).forUpdate().executeTakeFirst();
      if (!p || p.owner_character_id !== ch.id) throw notFound('PROPERTY_NOT_FOUND', 'Nincs ilyen ingatlanod.');
      if (await t.selectFrom('property_coowners').select('property_id').where('property_id', '=', p.id).executeTakeFirst()) throw conflict('CO_OWNED', 'Társtulajdonú ingatlan csak közös döntéssel adható el.');
      if (await t.selectFrom('broker_mandates').select('id').where('property_id', '=', p.id).where('status', '=', 'ACTIVE').executeTakeFirst()) throw conflict('MANDATE_EXISTS', 'Már van aktív megbízás.');
      const b = await this.c.business(d.agency, t); const price = BigInt(d.price); this.c.assert(price > 0n, 'BAD_PRICE', 'Érvénytelen ár.');
      const fee = await this.c.int('wf_broker_fee_bps');
      const m = await t.insertInto('broker_mandates').values({ public_id: await this.c.nextId('MEG', t), agency_business_id: b.id, property_id: p.id, seller_character_id: ch.id, price: price.toString(), fee_bps: fee, status: 'ACTIVE' }).returning('public_id').executeTakeFirstOrThrow();
      const task = await this.e.create(t, { prof: 'INGATLANKOZVETITO', kind: 'KOZVETITES', businessId: b.id, customer: ch.id, orderRef: `MEG:${m.public_id}`, open: true, payload: { mandate: m.public_id, property: p.public_id, price: price.toString() }, key: `mandate:${m.public_id}` });
      return { ok: true, mandate: m.public_id, feeBps: fee, task: task.public_id };
    });
  }
  async listings() {
    return { items: (await sql<any>`SELECT m.public_id, p.public_id AS property, p.kind, p.rooms, p.size_m2, l.address, m.price::text, m.fee_bps, b.name AS agency,
        (SELECT c.public_id FROM characters c WHERE c.id = m.agent_character_id) AS agent
      FROM broker_mandates m JOIN properties p ON p.id = m.property_id JOIN map_locations l ON l.id = p.location_id JOIN businesses b ON b.id = m.agency_business_id WHERE m.status = 'ACTIVE' ORDER BY m.created_at DESC`.execute(this.db)).rows };
  }
  private async brokerHook(t: any, task: any, to: string) {
    if (to === 'LISTED') await t.updateTable('broker_mandates').set({ agent_character_id: task.assignee_character_id }).where('public_id', '=', task.payload?.mandate).execute();
    if (to === 'CANCELLED' || to === 'FAILED') await t.updateTable('broker_mandates').set({ agent_character_id: null }).where('public_id', '=', task.payload?.mandate).where('status', '=', 'ACTIVE').execute();
  }
  /** vásárlás közvetítéssel: vevő → eladó (vételár – díj) + iroda (dokumentált közvetítői díj); a tulajdon a meglévő nyilvántartásban száll át */
  async buyViaBroker(u: AuthUser, ref: string, d: { characterId: string; expectedPrice?: string }) {
    const ch = await this.c.myChar(u, d.characterId); await this.c.gateId('wf.realestate', 'a közvetített vásárlás');
    return this.c.tx(async (t) => {
      const m = await t.selectFrom('broker_mandates').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
      if (!m || m.status !== 'ACTIVE') throw notFound('MANDATE_NOT_FOUND', 'A hirdetés már nem aktív.');
      if (!m.agent_character_id) throw conflict('NO_AGENT', 'A megbízást még nem vállalta közvetítő.');
      if (d.expectedPrice && d.expectedPrice !== String(m.price)) throw conflict('PRICE_CHANGED', 'Az ár megváltozott.');
      if ([m.seller_character_id, m.agent_character_id].includes(ch.id) || await this.c.sameUser(ch.id, m.seller_character_id, t) || await this.c.sameUser(ch.id, m.agent_character_id, t)) throw forbidden('SELF_DEAL', 'Saját (vagy saját fiókod) hirdetését nem veheted meg.');
      const p = await t.selectFrom('properties').selectAll().where('id', '=', m.property_id).forUpdate().executeTakeFirstOrThrow();
      if (p.owner_character_id !== m.seller_character_id) { await t.updateTable('broker_mandates').set({ status: 'WITHDRAWN', closed_at: new Date() }).where('id', '=', m.id).execute(); throw conflict('OWNER_CHANGED', 'Az ingatlan tulajdonosa megváltozott.'); }
      const price = BigInt(m.price), fee = price * BigInt(m.fee_bps) / 10000n;
      const acc = await this.fund(t, ch.id, price);
      const seller = await this.c.charAcc(t, m.seller_character_id);
      const e = await this.c.post(t, { idempotencyKey: `broker-sale:${m.id}`, type: 'PROPERTY_SALE', reason: `Ingatlan adásvétel közvetítővel – ${p.public_id} (${m.public_id}, díj ${m.fee_bps / 100}%)`, actorUserId: u.id, actorCharacterId: ch.id,
        metadata: { property: p.public_id, mandate: m.public_id, fee: fee.toString() }, lines: [{ accountId: acc.id, amount: -price }, { accountId: seller.id, amount: price - fee }, { accountId: await this.c.bizAccount(m.agency_business_id, t), amount: fee }] });
      await t.updateTable('properties').set({ owner_character_id: ch.id, for_sale: false, version: sql`version + 1` }).where('id', '=', p.id).execute();
      await t.deleteFrom('property_keys').where('property_id', '=', p.id).execute();
      await t.insertInto('ownership_history').values({ asset_type: 'PROPERTY', asset_id: p.id, from_character_id: m.seller_character_id, to_character_id: ch.id, kind: 'MARKET_SALE', price: price.toString(), entry_id: e.id, actor_user_id: u.id, note: `Közvetítő: ${m.public_id}` }).execute();
      await t.updateTable('broker_mandates').set({ status: 'SOLD', buyer_character_id: ch.id, entry_id: e.id, closed_at: new Date() }).where('id', '=', m.id).execute();
      const task = await t.selectFrom('wf_tasks').selectAll().where('order_ref', '=', `MEG:${m.public_id}`).where('state', '=', 'LISTED').forUpdate().executeTakeFirst();
      if (task) { await t.updateTable('wf_tasks').set({ value: fee.toString() }).where('id', '=', task.id).execute(); const nt = await this.e.advance(t, { ...task, value: fee.toString() }, 'SOLD', 'SYSTEM', null, { entry: e.id }); await this.e.verify(t, nt, 'SERVER'); }
      await this.c.notify(m.seller_character_id, `Ingatlan eladva: ${p.public_id}`, `${price - fee} NFt jóváírva (közvetítői díj: ${fee} NFt).`);
      return { ok: true, property: p.public_id, price: price.toString(), fee: fee.toString(), entryId: e.id };
    });
  }
  async withdrawMandate(u: AuthUser, ref: string, d: { characterId: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const m = await t.selectFrom('broker_mandates').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
      if (!m || m.seller_character_id !== ch.id || m.status !== 'ACTIVE') throw notFound('MANDATE_NOT_FOUND', 'Nincs ilyen aktív megbízásod.');
      await t.updateTable('broker_mandates').set({ status: 'WITHDRAWN', closed_at: new Date() }).where('id', '=', m.id).execute();
      const task = await t.selectFrom('wf_tasks').selectAll().where('order_ref', '=', `MEG:${m.public_id}`).where('state', 'in', ['OPEN', 'LISTED']).forUpdate().executeTakeFirst();
      if (task) await this.e.fail(t, task, 'Az eladó visszavonta a megbízást.', 'WEB', ch.id, 'CANCELLED');
      return { ok: true };
    });
  }

  // =================== BANKI ÜGYINTÉZŐ ===================
  async bankCase(u: AuthUser, d: { characterId: string; bank: string; subject: string }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('BANKI'); await this.c.gate(p, 'a banki ügyintézés');
    return this.c.tx(async (t) => {
      const b = await this.c.business(d.bank, t);
      const open = Number((await sql<any>`SELECT count(*)::int n FROM wf_tasks WHERE customer_character_id = ${ch.id} AND profession_code = 'BANKI' AND state NOT IN ('VERIFIED','FAILED','CANCELLED','EXPIRED')`.execute(t)).rows[0].n);
      if (open >= 2) throw conflict('TOO_MANY_OPEN', 'Legfeljebb 2 nyitott banki ügyed lehet.');
      const task = await this.e.create(t, { prof: 'BANKI', kind: 'UGYINTEZES', businessId: b.id, customer: ch.id, orderRef: `BANK:${b.public_id}`, open: true, payload: { subject: String(d.subject).slice(0, 200) }, key: null });
      return { ok: true, task: task.public_id };
    });
  }

  // =================== BIZTONSÁGI ŐR (rendőrségi jogkör NÉLKÜL) ===================
  async securityOffer(u: AuthUser, bref: string, d: { characterId: string; client: string; clientIsBusiness?: boolean; site: string; dailyFee: string }) {
    await this.c.gateId('wf.security', 'az őrzési ajánlat');
    return this.c.tx(async (t) => {
      const { b } = await this.c.manager(u, d.characterId, bref, ['CEO', 'MANAGER', 'SALES'], t);
      const fee = BigInt(d.dailyFee); this.c.assert(fee > 0n && fee <= 1_000_000n, 'BAD_FEE', 'Napi díj: 1–1 000 000 NFt.');
      const cb = d.clientIsBusiness ? await this.c.business(d.client, t) : null; const cc = cb ? null : await this.c.charRef(d.client, t);
      const id = await this.offer(t, { businessId: b.id, customerChar: cc?.id || null, customerBusiness: cb?.id || null, ref: `SEC:${b.public_id}`, subject: `Vagyonőrzés – ${String(d.site).slice(0, 80)} (${fee} NFt / nap)`, total: 0n, meta: { site: String(d.site).slice(0, 200), dailyFee: fee.toString() }, days: 7 });
      return { ok: true, offer: id };
    });
  }
  private async securityStart(t: any, q: any, meta: any, ch: any) {
    const r = await t.insertInto('security_contracts').values({ public_id: await this.c.nextId('ORZ', t), security_business_id: q.business_id, client_business_id: q.customer_business_id || null, client_character_id: q.customer_business_id ? null : ch.id, site_text: meta.site, daily_fee: meta.dailyFee, status: 'ACTIVE' }).returning('public_id').executeTakeFirstOrThrow();
    return { contract: r.public_id };
  }
  /** napi őrzési díj: számla a megbízónak (idempotens naponta) */
  async securityBilling() {
    if (!(await this.c.k.moduleActive('wf.security'))) return { billed: 0 };
    const day = new Date().toISOString().slice(0, 10); let n = 0;
    const rows = await this.db.selectFrom('security_contracts').selectAll().where('status', '=', 'ACTIVE').where('created_at', '<', new Date(new Date(day).getTime())).execute();
    for (const r of rows) await this.c.tx(async (t) => {
      if (!WfHooks.invoice) return;
      await WfHooks.invoice(t, { businessId: r.security_business_id, customerChar: r.client_character_id, customerBusiness: r.client_business_id, subject: `Vagyonőrzési díj – ${r.site_text} (${day})`, net: BigInt(r.daily_fee), ref: `ORZ:${r.public_id}:${day}` }); n++;
    }).catch(() => null);
    return { billed: n };
  }
  async securityEnd(u: AuthUser, ref: string, d: { characterId: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const r = await t.selectFrom('security_contracts').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst(); if (!r || r.status !== 'ACTIVE') throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen aktív őrzési szerződés.');
      const ok = r.client_character_id === ch.id || (r.client_business_id && await this.c.manager(u, d.characterId, r.client_business_id, ['CEO', 'MANAGER'], t).then(() => true, () => false)) || await this.c.manager(u, d.characterId, r.security_business_id, ['CEO', 'MANAGER'], t).then(() => true, () => false);
      if (!ok) throw forbidden('NOT_PARTY', 'Nem vagy a szerződés felese.');
      await t.updateTable('security_contracts').set({ status: 'ENDED' }).where('id', '=', r.id).execute(); return { ok: true };
    });
  }
  async securityRound(u: AuthUser, d: { characterId: string; contract: string }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('BIZTONSAGI_OR'); await this.c.gate(p, 'az őrjárat');
    return this.c.tx(async (t) => {
      const r = await t.selectFrom('security_contracts').selectAll().where('public_id', '=', String(d.contract).toUpperCase()).executeTakeFirst(); if (!r || r.status !== 'ACTIVE') throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen aktív őrzési szerződés.');
      const ct = await this.e.eligible(t, ch.id, p, { business_id: r.security_business_id });
      const dup = await t.selectFrom('wf_tasks').select('public_id').where('order_ref', '=', `ORZ:${r.public_id}`).where('assignee_character_id', '=', ch.id).where('state', '=', 'PATROLLING').executeTakeFirst();
      if (dup) throw conflict('ROUND_RUNNING', `Már folyamatban van őrjáratod (${dup.public_id}).`);
      const task = await this.e.create(t, { prof: 'BIZTONSAGI_OR', kind: 'ORJARAT', businessId: r.security_business_id, contractId: ct.id, assignee: ch.id, orderRef: `ORZ:${r.public_id}`, payload: { site: r.site_text }, key: null });
      return { ok: true, task: task.public_id };
    });
  }
  /** eseményjelentés; rendőrségi ügyben a vagyonőr kizárólag állampolgári bejelentést tehet (112) – nincs intézkedési joga */
  async securityReport(u: AuthUser, d: { characterId: string; contract: string; text: string; notifyPolice?: boolean; x?: number; y?: number }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('BIZTONSAGI_OR'); await this.c.gate(p, 'az eseményjelentés');
    return this.c.tx(async (t) => {
      const r = await t.selectFrom('security_contracts').selectAll().where('public_id', '=', String(d.contract).toUpperCase()).executeTakeFirst(); if (!r) throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen őrzési szerződés.');
      await this.c.requireContract(ch.id, p, { businessId: r.security_business_id }, t);
      const text = String(d.text || '').trim().slice(0, 1000); this.c.assert(text.length >= 5, 'BAD_TEXT', 'Írd le az eseményt.');
      await t.insertInto('public_service_events').values({ ref: `ORZ:${r.public_id}`, kind: 'SECURITY_REPORT', text, actor_character_id: ch.id, source: 'WEB' }).execute();
      const call = d.notifyPolice ? await this.dispatch.create(t, { service: 'POLICE', description: `Vagyonőri bejelentés (${r.site_text}): ${text}`, x: Number(d.x || 0), y: Number(d.y || 0), source: 'CITIZEN', callerId: ch.id, priority: 3 }) : null;
      return { ok: true, policeCall: call?.publicId || null, note: 'A vagyonőr nem intézkedhet és nem fér hozzá rendőrségi adatokhoz; a bejelentést a rendőrség kezeli.' };
    });
  }

  // =================== ÜGYVÉD ÉS KÖNYVELŐ (letétes díj, ügyfél-igazolás) ===================
  async lawOffer(u: AuthUser, d: { characterId: string; client: string; caseRef: string; fee: string }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('UGYVED'); await this.c.gate(p, 'az ügyvédi ajánlat');
    return this.c.tx(async (t) => {
      const ct = await this.c.requireContract(ch.id, p, {}, t); await this.c.requireLicenses(ch.id, p, t);
      const cl = await this.c.charRef(d.client, t); if (cl.id === ch.id || await this.c.sameUser(cl.id, ch.id, t)) throw forbidden('SELF_DEAL', 'Saját magadat nem képviselheted díjért.');
      const fee = BigInt(d.fee); this.c.assert(fee > 0n && fee <= 5_000_000n, 'BAD_FEE', 'Díj: 1–5 000 000 NFt.');
      const id = await this.offer(t, { businessId: ct.business_id, customerChar: cl.id, ref: `LAW:${String(d.caseRef).slice(0, 40)}`, subject: `Ügyvédi megbízás – ${String(d.caseRef).slice(0, 60)}`, total: fee, meta: { agent: ch.id, contract: ct.id, caseRef: String(d.caseRef).slice(0, 60) } });
      return { ok: true, offer: id };
    });
  }
  async accountingOffer(u: AuthUser, d: { characterId: string; clientBusiness: string; period: string; fee: string }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('KONYVELO'); await this.c.gate(p, 'a könyvelési ajánlat');
    return this.c.tx(async (t) => {
      const ct = await this.c.requireContract(ch.id, p, {}, t); await this.c.requireLicenses(ch.id, p, t);
      const cb = await this.c.business(d.clientBusiness, t); if (await this.c.staffOf(ch.id, cb.id, t)) throw forbidden('SELF_DEAL', 'Saját munkahelyed könyvelését nem vállalhatod megbízásként.');
      this.c.assert(/^\d{4}-\d{2}$/.test(d.period), 'BAD_PERIOD', 'Időszak: ÉÉÉÉ-HH.');
      const fee = BigInt(d.fee); this.c.assert(fee > 0n && fee <= 2_000_000n, 'BAD_FEE', 'Díj: 1–2 000 000 NFt.');
      const id = await this.offer(t, { businessId: ct.business_id, customerBusiness: cb.id, ref: `ACC:${cb.public_id}:${d.period}`, subject: `Könyvelési beszámoló – ${cb.name} (${d.period})`, total: fee, meta: { agent: ch.id, contract: ct.id, client: cb.id, period: d.period } });
      return { ok: true, offer: id };
    });
  }
  private async escrowStart(t: any, q: any, meta: any, ch: any, payAcc: string, u: AuthUser, kind: string) {
    const esc = await this.c.sysAccount('ESCROW', t); const total = BigInt(q.total);
    await this.c.post(t, { idempotencyKey: `svc-escrow:${q.id}`, type: 'SERVICE_FEE', reason: `Szolgáltatási díj letétbe – ${q.subject}`, actorUserId: u.id, actorCharacterId: ch.id, metadata: { quote: q.public_id }, lines: [{ accountId: payAcc, amount: -total }, { accountId: esc.id, amount: total }] });
    const prof = kind === 'LAW' ? 'UGYVED' : 'KONYVELO';
    const ct = await t.selectFrom('employment_contracts').select(['id', 'status']).where('id', '=', meta.contract).executeTakeFirst();
    if (ct?.status !== 'ACTIVE') throw conflict('AGENT_GONE', 'Az ajánlatot adó szakember már nem dolgozik az irodánál.');
    const task = await this.e.create(t, { prof, kind: kind === 'LAW' ? 'MEGBIZAS' : 'BESZAMOLO', businessId: q.business_id, contractId: ct.id, assignee: meta.agent, customer: ch.id, orderRef: `${kind}:${q.public_id}`, value: total,
      payload: { quote: q.public_id, fee: total.toString(), payAcc, client: meta.client || null, period: meta.period || null, caseRef: meta.caseRef || null }, key: `svc-task:${q.id}` });
    return { task: task.public_id };
  }
  /** könyvelés: eredménykimutatás a megbízó cég főkönyvéből – csak a hozzárendelt könyvelő és a megbízó látja */
  async prepareReport(u: AuthUser, ref: string, d: { characterId: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const task = await this.e.load(t, ref); if (task.assignee_character_id !== ch.id || task.profession_code !== 'KONYVELO') throw forbidden('NOT_ASSIGNEE', 'Ez nem a te könyvelési feladatod.');
      const ct = await t.selectFrom('employment_contracts').selectAll().where('id', '=', task.contract_id).executeTakeFirstOrThrow(); await this.c.requireShift(ct, t);
      const pl = task.payload || {}; const acc = await this.c.bizAccount(pl.client, t);
      const rows = (await sql<any>`SELECT e.type, SUM(CASE WHEN l.amount > 0 THEN l.amount ELSE 0 END)::text AS income, SUM(CASE WHEN l.amount < 0 THEN -l.amount ELSE 0 END)::text AS expense, count(*)::int AS n
        FROM postings l JOIN journal_entries e ON e.id = l.entry_id WHERE l.account_id = ${acc} AND to_char(e.created_at, 'YYYY-MM') = ${pl.period} GROUP BY e.type ORDER BY e.type`.execute(t)).rows;
      const inc = rows.reduce((s: bigint, r: any) => s + BigInt(r.income), 0n), exp = rows.reduce((s: bigint, r: any) => s + BigInt(r.expense), 0n);
      const report = { period: pl.period, lines: rows, income: inc.toString(), expense: exp.toString(), result: (inc - exp).toString(), preparedAt: new Date().toISOString() };
      await t.updateTable('wf_tasks').set({ payload: JSON.stringify({ ...pl, report }) }).where('id', '=', task.id).execute();
      if (task.state === 'PREPARED') await this.e.advance(t, { ...task, payload: { ...pl, report } }, 'DELIVERED', 'WEB', ch.id, {});
      return { ok: true, report };
    });
  }
  private async escrowHook(t: any, task: any, to: string, _src: Src, _data: any) {
    const pl = task.payload || {}; if (!pl.fee) return;
    const esc = await this.c.sysAccount('ESCROW', t); const fee = BigInt(pl.fee);
    if (to === 'VERIFIED') await this.c.post(t, { idempotencyKey: `svc-release:${task.id}`, type: 'SERVICE_FEE', reason: `Szolgáltatási díj kifizetése – ${task.public_id}`, metadata: { task: task.public_id }, lines: [{ accountId: esc.id, amount: -fee }, { accountId: await this.c.bizAccount(task.business_id, t), amount: fee }] });
    if (to === 'FAILED' || to === 'CANCELLED') await this.c.post(t, { idempotencyKey: `svc-refund:${task.id}`, type: 'SERVICE_FEE', reason: `Szolgáltatási díj visszatérítése – ${task.public_id}`, metadata: { task: task.public_id }, lines: [{ accountId: esc.id, amount: -fee }, { accountId: pl.payAcc, amount: fee }] });
  }
  /** az ügyfél vitatja / visszavonja a meg nem kezdett szolgáltatást → letét vissza */
  async disputeService(u: AuthUser, ref: string, d: { characterId: string; reason: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const task = await this.e.load(t, ref); if (task.customer_character_id !== ch.id) throw forbidden('NOT_CUSTOMER', 'Nem a te megbízásod.');
      if (task.completed_at) throw conflict('ALREADY_DONE', 'Teljesített szolgáltatás nem vonható vissza – igazold vagy fordulj a bírósághoz.');
      return this.e.fail(t, task, `Ügyfél visszavonta: ${String(d.reason || '').slice(0, 200)}`, 'WEB', ch.id, 'CANCELLED');
    });
  }

  // =================== ÚJSÁGÍRÓ – IC HÍRPORTÁL ===================
  async createOutlet(u: AuthUser, bref: string, d: { characterId: string; name: string; slug: string }) {
    await this.c.gateId('wf.journalism', 'a hírportál');
    return this.c.tx(async (t) => {
      const { b, c } = await this.c.manager(u, d.characterId, bref, ['CEO'], t);
      const slug = String(d.slug).toLowerCase(); this.c.assert(/^[a-z0-9-]{3,30}$/.test(slug), 'BAD_SLUG', 'Rövid név: 3–30 kisbetű, szám, kötőjel.');
      try { await t.insertInto('news_outlets').values({ business_id: b.id, name: String(d.name).slice(0, 80), slug }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('OUTLET_EXISTS', 'Ez a rövid név foglalt, vagy a cégnek már van portálja.'); throw e; }
      await t.insertInto('news_roles').values({ business_id: b.id, character_id: c.id, role: 'CHIEF' }).onConflict((oc: any) => oc.columns(['business_id', 'character_id']).doUpdateSet({ role: 'CHIEF' })).execute();
      return { ok: true, slug };
    });
  }
  async setNewsRole(u: AuthUser, bref: string, d: { characterId: string; member: string; role: 'REPORTER' | 'EDITOR' | 'CHIEF' | null }) {
    return this.c.tx(async (t) => {
      const { b } = await this.c.manager(u, d.characterId, bref, ['CEO', 'MANAGER'], t);
      const m = await this.c.charRef(d.member, t); if (!(await this.c.staffOf(m.id, b.id, t))) throw bad('NOT_STAFF', 'Csak a szerkesztőség munkatársa kaphat szerepkört.');
      if (!d.role) await t.deleteFrom('news_roles').where('business_id', '=', b.id).where('character_id', '=', m.id).execute();
      else { this.c.assert(['REPORTER', 'EDITOR', 'CHIEF'].includes(d.role), 'BAD_ROLE', 'Szerepkör: REPORTER / EDITOR / CHIEF.');
        await t.insertInto('news_roles').values({ business_id: b.id, character_id: m.id, role: d.role }).onConflict((oc: any) => oc.columns(['business_id', 'character_id']).doUpdateSet({ role: d.role })).execute(); }
      await this.c.log('wf.news.role', u.id, 'business', b.public_id, { member: m.public_id, role: d.role }, t);
      return { ok: true };
    });
  }
  private async newsRole(t: any, bid: string, cid: string) { return (await t.selectFrom('news_roles').select('role').where('business_id', '=', bid).where('character_id', '=', cid).executeTakeFirst())?.role || null; }
  async writeArticle(u: AuthUser, d: { characterId: string; title: string; lead: string; body: string; category: string }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('UJSAGIRO'); await this.c.gate(p, 'a cikkírás');
    const title = String(d.title || '').trim(), lead = String(d.lead || '').trim(), body = String(d.body || '').trim();
    this.c.assert(title.length >= 5 && title.length <= 140, 'BAD_TITLE', 'Cím: 5–140 karakter.'); this.c.assert(body.length >= 200 && body.length <= 20000, 'BAD_BODY', 'A cikk törzse 200–20 000 karakter.');
    this.c.assert(NEWS_CATS.includes(d.category), 'BAD_CATEGORY', `Rovat: ${NEWS_CATS.join(', ')}.`);
    return this.c.tx(async (t) => {
      const ct = await this.c.requireContract(ch.id, p, {}, t); if (!(await this.newsRole(t, ct.business_id, ch.id))) throw forbidden('NO_NEWS_ROLE', 'Nincs szerkesztőségi szerepköröd.');
      await this.e.eligible(t, ch.id, p, { business_id: ct.business_id });
      const task = await this.e.create(t, { prof: 'UJSAGIRO', kind: 'CIKK', businessId: ct.business_id, contractId: ct.id, assignee: ch.id, orderRef: null, payload: {}, key: null });
      const a = await t.insertInto('news_articles').values({ public_id: await this.c.nextId('HIR', t), business_id: ct.business_id, author_character_id: ch.id, title, lead: lead.slice(0, 400), body, category: d.category, status: 'DRAFT', task_id: task.id }).returning('public_id').executeTakeFirstOrThrow();
      await t.updateTable('wf_tasks').set({ order_ref: `HIR:${a.public_id}`, payload: JSON.stringify({ article: a.public_id, reward: 'PIECE' }) }).where('id', '=', task.id).execute();
      return { ok: true, article: a.public_id, task: task.public_id };
    });
  }
  async submitArticle(u: AuthUser, ref: string, d: { characterId: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const a = await t.selectFrom('news_articles').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst(); if (!a || a.author_character_id !== ch.id) throw notFound('ARTICLE_NOT_FOUND', 'Nincs ilyen cikked.');
      if (a.status !== 'DRAFT') throw conflict('BAD_STATUS', 'Csak piszkozat küldhető szerkesztésre.');
      const task = await this.e.load(t, a.task_id); await this.e.advance(t, task, 'REVIEW', 'WEB', ch.id, {});
      await t.updateTable('news_articles').set({ status: 'REVIEW', updated_at: new Date() }).where('id', '=', a.id).execute();
      return { ok: true };
    });
  }
  /** szerkesztői döntés – négy szem: a szerző nem publikálhatja saját cikkét */
  async editArticle(u: AuthUser, ref: string, d: { characterId: string; approve: boolean; note?: string }) {
    const ch = await this.c.myChar(u, d.characterId); await this.c.gateId('wf.journalism', 'a szerkesztés');
    return this.c.tx(async (t) => {
      const a = await t.selectFrom('news_articles').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst(); if (!a) throw notFound('ARTICLE_NOT_FOUND', 'Nincs ilyen cikk.');
      const role = await this.newsRole(t, a.business_id, ch.id); if (!['EDITOR', 'CHIEF'].includes(role)) throw forbidden('NOT_EDITOR', 'Ehhez szerkesztői szerepkör kell.');
      if (a.author_character_id === ch.id) throw forbidden('SELF_APPROVE', 'Saját cikkedet nem hagyhatod jóvá (négy szem elve).');
      if (a.status !== 'REVIEW') throw conflict('BAD_STATUS', 'A cikk nincs szerkesztésre beküldve.');
      const task = await this.e.load(t, a.task_id);
      if (!d.approve) { await t.updateTable('news_articles').set({ status: 'REJECTED', editor_character_id: ch.id, retracted_reason: d.note || null, updated_at: new Date() }).where('id', '=', a.id).execute(); await this.e.fail(t, task, d.note || 'A szerkesztő elutasította.', 'WEB', ch.id); return { ok: true, status: 'REJECTED' }; }
      await t.updateTable('news_articles').set({ status: 'PUBLISHED', editor_character_id: ch.id, published_at: new Date(), updated_at: new Date() }).where('id', '=', a.id).execute();
      const nt = await this.e.advance(t, task, 'PUBLISHED', 'WEB', ch.id, { __supervisor: true, editor: ch.id }); await this.e.verify(t, nt, 'SUPERVISOR');
      return { ok: true, status: 'PUBLISHED' };
    });
  }
  async retractArticle(u: AuthUser, ref: string, d: { characterId: string; reason: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const a = await t.selectFrom('news_articles').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst(); if (!a || a.status !== 'PUBLISHED') throw notFound('ARTICLE_NOT_FOUND', 'Nincs ilyen megjelent cikk.');
      if ((await this.newsRole(t, a.business_id, ch.id)) !== 'CHIEF') throw forbidden('NOT_CHIEF', 'Visszavonni csak a főszerkesztő tud.');
      await t.updateTable('news_articles').set({ status: 'RETRACTED', retracted_reason: String(d.reason || '').slice(0, 300), updated_at: new Date() }).where('id', '=', a.id).execute(); return { ok: true };
    });
  }
  private async newsHook(_t: any, _task: any, _to: string) { /* a cikk állapotát a szerkesztőségi végpontok kezelik */ }
  /** nyilvános magyar IC hírportál */
  async portal(slug?: string, category?: string) {
    await this.c.gateId('wf.journalism', 'a hírportál');
    return { outlets: (await this.db.selectFrom('news_outlets').select(['name', 'slug']).execute()),
      items: (await sql<any>`SELECT a.public_id, a.title, a.lead, a.category, a.published_at, o.name AS outlet, o.slug, (SELECT c.first_name || ' ' || c.last_name FROM characters c WHERE c.id = a.author_character_id) AS author
        FROM news_articles a JOIN news_outlets o ON o.business_id = a.business_id WHERE a.status = 'PUBLISHED' ${slug ? sql`AND o.slug = ${slug}` : sql``} ${category ? sql`AND a.category = ${category}` : sql``}
        ORDER BY a.published_at DESC LIMIT 50`.execute(this.db)).rows };
  }
  async article(ref: string) {
    const a = (await sql<any>`SELECT a.public_id, a.title, a.lead, a.body, a.category, a.status, a.published_at, a.retracted_reason, o.name AS outlet, o.slug,
        (SELECT c.first_name || ' ' || c.last_name FROM characters c WHERE c.id = a.author_character_id) AS author
      FROM news_articles a JOIN news_outlets o ON o.business_id = a.business_id WHERE a.public_id = ${String(ref).toUpperCase()} AND a.status IN ('PUBLISHED','RETRACTED')`.execute(this.db)).rows[0];
    if (!a) throw notFound('ARTICLE_NOT_FOUND', 'Nincs ilyen cikk.'); return a;
  }
  async newsroom(u: AuthUser, bref: string, cid: string) {
    const ch = await this.c.myChar(u, cid); const b = await this.c.business(bref);
    const role = await this.newsRole(this.db, b.id, ch.id); if (!role) throw forbidden('NO_NEWS_ROLE', 'Nincs szerkesztőségi szerepköröd.');
    return { role, items: (await sql<any>`SELECT a.public_id, a.title, a.status, a.category, a.created_at, a.published_at, (SELECT c.public_id FROM characters c WHERE c.id = a.author_character_id) AS author
      FROM news_articles a WHERE a.business_id = ${b.id} ${role === 'REPORTER' ? sql`AND a.author_character_id = ${ch.id}` : sql``} ORDER BY a.created_at DESC LIMIT 100`.execute(this.db)).rows };
  }

  // =================== KÖZÚTKEZELŐ (NPC-kereslet fedezetével) ===================
  private async npcHook(t: any, task: any, to: string) {
    const ref = String(task.order_ref || ''); if (!ref.startsWith('NPC:')) return;
    if (to === 'VERIFIED' && WfHooks.npcSettle) await WfHooks.npcSettle(t, ref.slice(4), task.business_id, 100);
    if ((to === 'CANCELLED' || to === 'FAILED') && WfHooks.npcRelease) await WfHooks.npcRelease(t, ref.slice(4), 'A munka meghiúsult.');
  }
}
