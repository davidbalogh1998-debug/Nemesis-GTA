import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { gate } from '../common/gate';
import { sql } from 'kysely';
import { BizCore, SHOP_TYPES } from './core';
import { BusinessService } from './business.service';
import { InventoryService } from '../assets/inventory.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

const SHOP_LICENSE: Record<string, string> = { ELELMISZER: 'ELELMISZER', ETTEREM: 'VENDEGLATAS', SZORAKOZOHELY: 'VENDEGLATAS', GYOGYSZERTAR: 'GYOGYSZER', BENZINKUT: 'UZEMANYAG' };

/**
 * Kiskereskedelem: játékosok által üzemeltetett üzletek valódi, adatbázisban tárolt készlettel.
 * Vásárláskor a fizetés (vevő → cég nettó, NAV áfa), a készletcsökkentés és a tárgy jóváírása a vevő inventoryjában
 * EGYETLEN tranzakció; a nyugta (számla) ugyanebben a tranzakcióban jön létre.
 */
@Injectable()
export class RetailService {
  constructor(private k: BizCore, private biz: BusinessService, private inv: InventoryService) {}
  private get db() { return this.k.db; }

  async open(u: AuthUser, bid: string, d: { characterId: string; siteId: string; shopType: string; name: string }) {
    if (!SHOP_TYPES[d.shopType]) throw bad('BAD_TYPE', 'Ismeretlen üzlettípus.');
    return this.k.dbs.tx(async (t) => {
      const { b } = await this.k.managed(u, d.characterId, bid, t);
      const site = await this.k.site(d.siteId, t);
      if (site.business_id !== b.id || site.kind !== 'SHOP') throw bad('BAD_SITE', 'Üzlet csak a cég „Üzlet” típusú telephelyén nyitható.');
      await this.biz.requireLicense(t, b.id, 'KERESKEDELMI');
      if (SHOP_LICENSE[d.shopType]) await this.biz.requireLicense(t, b.id, SHOP_LICENSE[d.shopType]);
      const publicId = await this.k.seqId(t, 'shop_seq', 'BOL');
      try { await t.insertInto('shops').values({ public_id: publicId, business_id: b.id, site_id: site.id, shop_type: d.shopType, name: d.name.trim().slice(0, 80) }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('SHOP_EXISTS', 'Ezen a telephelyen már működik üzlet.'); throw e; }
      await this.k.audit.log('shop.open', { actor: u.id, targetType: 'shop', targetId: publicId, data: { type: d.shopType } }, t);
      return { ok: true, publicId };
    });
  }
  async setPrice(u: AuthUser, shopId: string, d: { characterId: string; itemCode: string; price: string | null }) {
    const s = await this.shop(shopId); await this.k.managed(u, d.characterId, s.business_id);
    if (d.price === null) { await this.db.updateTable('shop_prices').set({ active: false }).where('shop_id', '=', s.id).where('item_code', '=', d.itemCode).execute(); return { ok: true }; }
    const it = await this.db.selectFrom('item_catalog').select(['code', 'base_price']).where('code', '=', d.itemCode).executeTakeFirst();
    if (!it) throw notFound('ITEM_NOT_FOUND', 'Ismeretlen termék.');
    const price = BigInt(d.price);
    const mult = await this.k.settings.big('market_max_price_multiplier');
    if (BigInt(it.base_price) > 0n && price > BigInt(it.base_price) * mult) throw bad('PRICE_TOO_HIGH', `Az ár legfeljebb a katalógusár ${mult}-szorosa lehet.`);
    await this.db.insertInto('shop_prices').values({ shop_id: s.id, item_code: it.code, price: price.toString() })
      .onConflict((oc) => oc.columns(['shop_id', 'item_code']).doUpdateSet({ price: price.toString(), active: true, updated_at: new Date() })).execute();
    return { ok: true };
  }
  private async shop(id: string) {
    const s = await this.db.selectFrom('shops').selectAll().where((eb) => eb.or([eb(sql`id::text`, '=', id), eb('public_id', '=', (id || '').toUpperCase())])).executeTakeFirst();
    if (!s) throw notFound('SHOP_NOT_FOUND', 'Nincs ilyen üzlet.');
    return s;
  }

  /** Nyilvános üzletlista a térképhez és a vásárláshoz: csak árazott, készleten lévő termékek. */
  async list(q: { type?: string }) {
    let qb = this.db.selectFrom('shops as s').innerJoin('businesses as b', 'b.id', 's.business_id').innerJoin('business_sites as bs', 'bs.id', 's.site_id').innerJoin('map_locations as l', 'l.id', 'bs.location_id')
      .select(['s.id', 's.public_id', 's.name', 's.shop_type', 's.status', 'b.name as business_name', 'b.public_id as business_id', 'l.public_id as location_id', 'l.address', 'l.district', 'l.x', 'l.y'])
      .where('s.status', '=', 'OPEN').where('b.status', '=', 'ACTIVE');
    if (q.type) qb = qb.where('s.shop_type', '=', q.type);
    const shops = await qb.orderBy('s.public_id').execute();
    return { items: shops.map((s) => ({ ...s, typeHu: SHOP_TYPES[s.shop_type], x: Number(s.x), y: Number(s.y) })) };
  }
  async products(shopId: string) {
    const s = await this.shop(shopId);
    const r = await this.db.selectFrom('shop_prices as p').innerJoin('item_catalog as i', 'i.code', 'p.item_code').leftJoin('stock as st', (j) => j.onRef('st.item_code', '=', 'p.item_code').on('st.site_id', '=', s.site_id))
      .select(['p.item_code', 'i.name', 'i.category', 'i.unit', 'i.weight_g', 'p.price', 'st.quantity', 'st.quality']).where('p.shop_id', '=', s.id).where('p.active', '=', true).orderBy('i.name').execute();
    return { shop: { id: s.public_id, name: s.name, type: s.shop_type, typeHu: SHOP_TYPES[s.shop_type], status: s.status }, items: r.map((x) => ({ ...x, quantity: x.quantity || '0', inStock: BigInt(x.quantity || 0) > 0n })) };
  }

  /** Vásárlás az üzletben – atomi: fizetés + készletcsökkentés + tárgy a vevőnek + nyugta. Kártyás fizetésnél napi kártyalimit. */
  async buy(u: AuthUser, shopId: string, d: { characterId: string; itemCode: string; quantity: number; payMethod: 'CASH' | 'CARD'; idempotencyKey: string; expectedPrice?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    if (!Number.isInteger(d.quantity) || d.quantity < 1 || d.quantity > 100) throw bad('BAD_QTY', 'A darabszám 1 és 100 között lehet.');
    // azonos bolt + termék vásárlásai munkafolyamatonként legfeljebb 2 egyidejű adatbázis-tranzakcióban; a többi a memóriában vár
    return gate(`retail:${shopId.toUpperCase()}:${d.itemCode}`, 2, () => this.k.dbs.tx(async (t) => {
      const key = `retail:${c.id}:${d.idempotencyKey}`;
      await this.k.keyLock(t, key);
      const prev = await t.selectFrom('sales_receipts as r').innerJoin('journal_entries as e', 'e.id', 'r.entry_id').select(['r.public_id']).where('e.idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, receipt: prev.public_id };
      // minden szükséges adat EGY lekérdezésben (bolt, üzemeltető, ár, termék, készletminőség, vevő számlái, tárolója és terhelése)
      const r0 = (await sql<any>`SELECT s.id, s.public_id, s.name, s.status, s.site_id, b.id AS bid, b.public_id AS bpub, b.status AS bstatus, b.account_id,
          p.price::text AS price, i.code AS icode, i.weight_g, i.name AS iname, i.category, i.stackable, i.max_stack, st.quality,
          EXISTS (SELECT 1 FROM business_members m WHERE m.business_id = b.id AND m.character_id = ${c.id}) AS own,
          (SELECT id FROM ledger_accounts WHERE owner_type = 'CHARACTER' AND owner_id = ${c.id} AND kind = 'CASH') AS cash_acc,
          (SELECT id FROM ledger_accounts WHERE owner_type = 'CHARACTER' AND owner_id = ${c.id} AND kind = 'CHECKING') AS chk_acc,
          (SELECT id FROM ledger_accounts WHERE owner_id IS NULL AND kind = 'TAX_REVENUE') AS tax_acc
        FROM shops s JOIN businesses b ON b.id = s.business_id
        LEFT JOIN shop_prices p ON p.shop_id = s.id AND p.item_code = ${d.itemCode} AND p.active
        LEFT JOIN item_catalog i ON i.code = ${d.itemCode}
        LEFT JOIN stock st ON st.site_id = s.site_id AND st.item_code = ${d.itemCode}
        WHERE s.id::text = ${shopId} OR s.public_id = ${shopId.toUpperCase()}`.execute(t)).rows[0];
      if (!r0 || r0.status !== 'OPEN') throw notFound('SHOP_NOT_FOUND', 'Az üzlet zárva van vagy nem létezik.');
      if (r0.bstatus !== 'ACTIVE') throw conflict('SHOP_CLOSED', 'Az üzlet üzemeltetője nem aktív.');
      if (r0.own) throw bad('OWN_SHOP', 'A saját üzletedben nem vásárolhatsz (készletmozgatáshoz használd a cég funkcióit).');
      if (!r0.price) throw notFound('NOT_SOLD', 'Ezt a terméket az üzlet nem árusítja.');
      if (d.expectedPrice && d.expectedPrice !== String(r0.price)) throw conflict('PRICE_CHANGED', 'Az ár időközben megváltozott.', { price: String(r0.price) });
      const s = { id: r0.id, public_id: r0.public_id, name: r0.name, site_id: r0.site_id };
      const b = { id: r0.bid, public_id: r0.bpub, account_id: r0.account_id };
      const cat = { weight_g: r0.weight_g, name: r0.iname, category: r0.category };
      const qty = BigInt(d.quantity), gross = BigInt(r0.price) * qty;
      const vatB = await this.k.bps('vat_bps');
      const vat = (gross * vatB) / (10000n + vatB), net = gross - vat;     // a polci ár bruttó (áfát tartalmaz)
      // 1) csak a vevőt érintő munka (nem versenyez más vevőkkel): tároló + kapacitás egy lekérdezésben, kártyalimit, nyugta, tárgy
      let ct = (await sql<any>`SELECT c.id, c.capacity_g::text AS cap, (SELECT COALESCE(SUM(ii.quantity * ic.weight_g), 0) FROM item_instances ii JOIN item_catalog ic ON ic.code = ii.item_code WHERE ii.container_id = c.id)::text AS used
        FROM containers c WHERE c.kind = 'CHARACTER' AND c.ref_id = ${c.id} FOR UPDATE`.execute(t)).rows[0];
      if (!ct) { const cn = await this.k.assets.container(t, 'CHARACTER', c.id); ct = { id: cn.id, cap: String(cn.capacity_g), used: '0' }; }
      const addW = BigInt(cat.weight_g) * qty;
      if (BigInt(ct.used) + addW > BigInt(ct.cap)) throw bad('CAPACITY', `Nem fér el: ${(Number(BigInt(ct.used) + addW) / 1000).toFixed(1)} / ${(Number(ct.cap) / 1000).toFixed(1)} kg.`);
      let payAcc: string;
      if (d.payMethod === 'CARD') {
        const card = await t.selectFrom('bank_cards').selectAll().where('character_id', '=', c.id).where('status', '=', 'ACTIVE').executeTakeFirst();
        if (!card) throw forbidden('NO_CARD', 'Nincs aktív bankkártyád – igényelj egyet a Bank oldalon.');
        const day = new Date().toISOString().slice(0, 10);
        await t.insertInto('bank_card_usage').values({ card_id: card.id, day, spent: '0' }).onConflict((oc) => oc.columns(['card_id', 'day']).doNothing()).execute();
        const use = await t.selectFrom('bank_card_usage').select('spent').where('card_id', '=', card.id).where('day', '=', day).forUpdate().executeTakeFirstOrThrow();
        if (BigInt(use.spent) + gross > BigInt(card.daily_limit)) throw bad('CARD_LIMIT', `A napi kártyalimit (${card.daily_limit} NFt) túllépve.`);
        await t.updateTable('bank_card_usage').set({ spent: (BigInt(use.spent) + gross).toString() }).where('card_id', '=', card.id).where('day', '=', day).execute();
        payAcc = r0.chk_acc;
      } else payAcc = r0.cash_acc;
      const tax = { id: r0.tax_acc as string };
      const entryId = randomUUID();
      await this.inv.put(t, ct.id, d.itemCode, Number(qty), Math.max(1, Number(r0.quality || 100)), {}, { stackable: r0.stackable, max_stack: r0.max_stack });
      // nyugta, tárgyesemény és ügyletnapló egyetlen utasításban
      const publicId = (await sql<{ pid: string }>`WITH r AS (
          INSERT INTO sales_receipts(public_id, shop_id, buyer_character_id, lines, net, vat, total, pay_method, entry_id)
          VALUES ('NYU-' || lpad(nextval('receipt_seq')::text, 6, '0'), ${s.id}, ${c.id}, ${JSON.stringify([{ item: d.itemCode, name: cat.name, qty: Number(qty), unitPrice: r0.price }])}::jsonb,
            ${net.toString()}::bigint, ${vat.toString()}::bigint, ${gross.toString()}::bigint, ${d.payMethod}, ${entryId}::uuid) RETURNING public_id),
        ie AS (INSERT INTO item_events(idempotency_key, kind, item_code, to_container, quantity, actor_user_id, actor_character_id, entry_id)
          VALUES (${key}, 'SHOP_PURCHASE', ${d.itemCode}, ${ct.id}::uuid, ${Number(qty)}, ${u.id}::uuid, ${c.id}::uuid, ${entryId}::uuid)),
        te AS (INSERT INTO trade_events(kind, item_code, category, quantity, unit_price, total, ref_key, buyer_ref, seller_ref)
          SELECT 'RETAIL', ${d.itemCode}, ${cat.category}, ${qty.toString()}::bigint, ${String(r0.price)}::bigint, ${gross.toString()}::bigint, r.public_id, ${c.public_id}, ${b.public_id} FROM r)
        SELECT public_id AS pid FROM r`.execute(t)).rows[0].pid;
      // a teljes versengő szakasz (lánczár → készletsor → számlák → tétel) EGY adatbázis-hívás
      const e = await this.k.post({ id: entryId, stock: { siteId: s.site_id, item: d.itemCode, qty, reason: 'RETAIL_SALE', ref: ['shop', s.public_id], actor: u.id, label: cat.name }, idempotencyKey: key, type: 'RETAIL', reason: `Vásárlás – ${s.name}: ${qty} × ${cat.name} (${publicId})`.slice(0, 200), actorUserId: u.id, actorCharacterId: c.id,
        metadata: { receipt: publicId, shop: s.public_id, item: d.itemCode, qty: qty.toString(), net: net.toString(), vat: vat.toString() },
        lines: [{ accountId: payAcc, amount: -gross }, { accountId: b.account_id, amount: net }, ...(vat > 0n ? [{ accountId: tax.id, amount: vat }] : [])] }, t);
      if (e.replayed) throw conflict('IDEMPOTENCY_RACE', 'Ez a vásárlás már rögzítve van.');
      return { ok: true, replayed: false, receipt: publicId, total: gross.toString(), vat: vat.toString() };
    }));
  }

  /** Üzlet forgalma és nyereségkimutatása (bevétel – eladott áru beszerzési értéke). */
  async report(u: AuthUser, shopId: string, cid: string, days = 30) {
    const s = await this.shop(shopId); const c = await this.k.myChar(u, cid); await this.k.member(s.business_id, c.id);
    const sales = await sql<any>`SELECT COUNT(*)::int AS receipts, COALESCE(SUM(total),0)::text AS gross, COALESCE(SUM(net),0)::text AS net, COALESCE(SUM(vat),0)::text AS vat
      FROM sales_receipts WHERE shop_id=${s.id} AND created_at > now() - make_interval(days => ${days})`.execute(this.db);
    const cogs = await sql<any>`SELECT COALESCE(SUM(-m.delta * COALESCE(m.unit_cost,0)),0)::text AS cogs FROM stock_movements m WHERE m.site_id=${s.site_id} AND m.reason='RETAIL_SALE' AND m.created_at > now() - make_interval(days => ${days})`.execute(this.db);
    const receipts = await this.db.selectFrom('sales_receipts as r').innerJoin('characters as c', 'c.id', 'r.buyer_character_id').select(['r.public_id', 'r.created_at', 'r.lines', 'r.total', 'r.vat', 'r.pay_method', 'c.public_id as buyer'])
      .where('r.shop_id', '=', s.id).orderBy('r.created_at', 'desc').limit(50).execute();
    const x = sales.rows[0];
    return { days, receipts: x.receipts, gross: x.gross, net: x.net, vat: x.vat, cogs: cogs.rows[0].cogs, grossProfit: (BigInt(x.net) - BigInt(cogs.rows[0].cogs)).toString(), lastReceipts: receipts };
  }
  async myReceipts(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    return { items: await this.db.selectFrom('sales_receipts as r').innerJoin('shops as s', 's.id', 'r.shop_id').select(['r.public_id', 'r.created_at', 'r.lines', 'r.total', 'r.vat', 'r.pay_method', 's.name as shop'])
      .where('r.buyer_character_id', '=', c.id).orderBy('r.created_at', 'desc').limit(50).execute() };
  }
}
