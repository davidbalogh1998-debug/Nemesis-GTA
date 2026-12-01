import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AssetsCore, T } from './core.service';
import { LedgerService } from '../economy/ledger.service';
import { AuditService } from '../common/audit.service';
import { SettingsService } from '../common/settings.service';
import { InventoryService } from './inventory.service';
import { PropertiesService } from './properties.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

type AssetType = 'VEHICLE' | 'PROPERTY' | 'ITEM' | 'RENTAL';
export const ASSET_HU: Record<AssetType, string> = { VEHICLE: 'Jármű', PROPERTY: 'Ingatlan', ITEM: 'Tárgy', RENTAL: 'Bérleti ajánlat' };

/**
 * NEMESIS Marketplace – játékosok közötti adásvétel.
 * Vásárláskor a pénzmozgás (főkönyv) és a tulajdonátruházás EGYETLEN adatbázis-tranzakcióban történik:
 * ha bármelyik lépés hibát ad, minden visszagörgetődik. A hirdetés sorát zároljuk (FOR UPDATE),
 * így ugyanazt a tárgyat két vevő egyszerre nem veheti meg – a második 409-es választ kap.
 */
@Injectable()
export class MarketService {
  constructor(private core: AssetsCore, private ledger: LedgerService, private audit: AuditService, private settings: SettingsService,
    private inv: InventoryService, private props: PropertiesService) {}
  private get db() { return this.core.db; }

  // ---------------- Hirdetés feladása ----------------
  async create(u: AuthUser, d: { characterId: string; assetType: AssetType; assetId: string; quantity?: number; price: string; deposit?: string; periodDays?: number; title: string; description?: string }) {
    const c = await this.core.myChar(u, d.characterId);
    const price = BigInt(d.price);
    if (price <= 0n) throw bad('BAD_PRICE', 'Az ár pozitív egész szám legyen.');
    const maxActive = await this.settings.int('market_max_active_listings');
    const mult = await this.settings.big('market_max_price_multiplier'), minPct = await this.settings.big('market_min_price_percent');
    return this.core.dbs.tx(async (t) => {
      await sql`SELECT id FROM characters WHERE id=${c.id} FOR UPDATE`.execute(t);
      const n = await t.selectFrom('market_listings').select((eb) => eb.fn.countAll<string>().as('n')).where('seller_character_id', '=', c.id).where('status', '=', 'ACTIVE').executeTakeFirstOrThrow();
      if (+n.n >= maxActive) throw bad('LISTING_LIMIT', `Egyszerre legfeljebb ${maxActive} aktív hirdetésed lehet.`);
      let ref: bigint; let qty = 1; let assetId = d.assetId;
      if (d.assetType === 'VEHICLE') {
        const v = await t.selectFrom('vehicles as v').innerJoin('vehicle_models as m', 'm.code', 'v.model_code').select(['v.id', 'v.owner_character_id', 'v.status', 'v.finance_lock', 'm.price']).where('v.id', '=', d.assetId).forUpdate().executeTakeFirst();
        if (!v || v.owner_character_id !== c.id) throw forbidden('NOT_OWNER', 'Csak saját járművet hirdethetsz meg.');
        if (v.status !== 'ACTIVE') throw bad('VEHICLE_INACTIVE', 'Lefoglalt vagy bontott jármű nem hirdethető.');
        if ((v as any).finance_lock) throw bad('VEHICLE_ENCUMBERED', 'Finanszírozással terhelt jármű nem hirdethető a szerződés lezárásáig.');
        ref = BigInt(v.price);
      } else if (d.assetType === 'PROPERTY' || d.assetType === 'RENTAL') {
        const p = await sql<any>`SELECT id, owner_character_id, list_price FROM properties WHERE id::text=${d.assetId} OR public_id=${d.assetId} FOR UPDATE`.execute(t).then((r) => r.rows[0]);
        if (!p || p.owner_character_id !== c.id) throw forbidden('NOT_OWNER', 'Csak saját ingatlant hirdethetsz meg.');
        assetId = p.id; ref = BigInt(p.list_price);
        const lease = await t.selectFrom('leases').select('id').where('property_id', '=', p.id).where('status', '=', 'ACTIVE').executeTakeFirst();
        if (lease) throw conflict('LEASED', 'Bérbe adott ingatlan nem hirdethető, amíg a bérlet tart.');
        const other = await t.selectFrom('market_listings').select('id').where('asset_id', '=', p.id).where('asset_type', 'in', ['PROPERTY', 'RENTAL']).where('status', '=', 'ACTIVE').executeTakeFirst();
        if (other) throw conflict('ALREADY_LISTED', 'Az ingatlannak már van aktív hirdetése.');
        if (d.assetType === 'RENTAL') {
          if (!d.periodDays || d.periodDays < 1 || d.periodDays > 90) throw bad('BAD_PERIOD', 'A bérleti időszak 1–90 nap lehet.');
          ref = ref / 50n; // havi bérleti díj irányárának felső korlátja
        }
      } else if (d.assetType === 'ITEM') {
        qty = d.quantity || 1;
        const i = await t.selectFrom('item_instances as i').innerJoin('item_catalog as c', 'c.code', 'i.item_code').select(['i.id', 'i.container_id', 'i.quantity', 'c.base_price']).where('i.id', '=', d.assetId).forUpdate().executeTakeFirst();
        if (!i || !(await this.core.canUseContainer(c.id, i.container_id, t))) throw forbidden('NOT_OWNER', 'Csak saját tárgyat hirdethetsz meg.');
        if (!Number.isInteger(qty) || qty < 1 || qty > i.quantity) throw bad('BAD_QTY', `Legfeljebb ${i.quantity} db hirdethető.`);
        ref = BigInt(i.base_price) * BigInt(qty);
      } else throw bad('BAD_TYPE', 'Ismeretlen hirdetéstípus.');
      if (ref > 0n && price > ref * mult) throw bad('PRICE_TOO_HIGH', `Az ár legfeljebb a katalógusérték ${mult}-szorosa lehet.`);
      if (ref > 0n && d.assetType !== 'RENTAL' && price * 100n < ref * minPct) throw bad('PRICE_TOO_LOW', `Az ár nem lehet a katalógusérték ${minPct}%-ánál kevesebb.`);
      const publicId = await this.core.seqId(t, 'listing_seq', 'HIR');
      try {
        const r = await t.insertInto('market_listings').values({ public_id: publicId, seller_character_id: c.id, asset_type: d.assetType, asset_id: assetId, quantity: qty, price: price.toString(),
          deposit: d.assetType === 'RENTAL' ? (d.deposit || '0') : '0', period_days: d.assetType === 'RENTAL' ? d.periodDays! : null, title: d.title.trim(), description: (d.description || '').trim() })
          .returning(['id', 'public_id']).executeTakeFirstOrThrow();
        await this.audit.log('market.list', { actor: u.id, targetType: 'listing', targetId: publicId, data: { type: d.assetType, price } }, t);
        return { ok: true, id: r.id, publicId: r.public_id };
      } catch (e: any) {
        if (e?.code === '23505') throw conflict('ALREADY_LISTED', 'Ez a vagyontárgy már meg van hirdetve.');
        throw e;
      }
    });
  }

  async cancel(u: AuthUser, id: string, cid: string) {
    const c = await this.core.myChar(u, cid);
    return this.core.dbs.tx(async (t) => {
      const l = await t.selectFrom('market_listings').selectAll().where((eb) => eb.or([eb(sql`id::text`, '=', id), eb('public_id', '=', id)])).forUpdate().executeTakeFirst();
      if (!l || l.seller_character_id !== c.id) throw notFound('LISTING_NOT_FOUND', 'Nincs ilyen hirdetésed.');
      if (l.status !== 'ACTIVE') throw conflict('NOT_ACTIVE', 'A hirdetés már nem aktív.');
      await t.updateTable('market_listings').set({ status: 'CANCELLED', closed_at: new Date() }).where('id', '=', l.id).execute();
      await t.updateTable('market_offers').set({ status: 'EXPIRED', decided_at: new Date() }).where('listing_id', '=', l.id).where('status', '=', 'PENDING').execute();
      return { ok: true };
    });
  }

  // ---------------- Keresés ----------------
  private enrichQuery() {
    return this.db.selectFrom('market_listings as l').innerJoin('characters as s', 's.id', 'l.seller_character_id')
      .leftJoin('vehicles as v', (j) => j.onRef('v.id', '=', 'l.asset_id').on('l.asset_type', '=', 'VEHICLE'))
      .leftJoin('vehicle_models as vm', 'vm.code', 'v.model_code')
      .leftJoin('properties as p', (j) => j.onRef('p.id', '=', 'l.asset_id').on('l.asset_type', 'in', ['PROPERTY', 'RENTAL']))
      .leftJoin('map_locations as loc', 'loc.id', 'p.location_id')
      .leftJoin('item_instances as ii', (j) => j.onRef('ii.id', '=', 'l.asset_id').on('l.asset_type', '=', 'ITEM'))
      .leftJoin('item_catalog as ic', 'ic.code', 'ii.item_code')
      .select(['l.id', 'l.public_id', 'l.asset_type', 'l.asset_id', 'l.quantity', 'l.price', 'l.deposit', 'l.period_days', 'l.title', 'l.description', 'l.status', 'l.created_at', 'l.closed_at', 'l.seller_character_id', 'l.buyer_character_id',
        's.public_id as seller_id', 's.last_name as s_ln', 's.first_name as s_fn',
        'v.plate', 'v.mileage_km', 'v.condition_pct', 'v.color', 'vm.make', 'vm.model', 'vm.class', 'vm.price as model_price',
        'p.public_id as property_public_id', 'p.kind as property_kind', 'p.rooms', 'p.size_m2', 'p.garage_capacity', 'loc.address', 'loc.district', 'loc.x', 'loc.y', 'loc.name as loc_name',
        'ic.name as item_name', 'ic.category as item_category', 'ii.condition_pct as item_condition']);
  }
  private shape(r: any, viewer?: string) {
    const asset = r.asset_type === 'VEHICLE' ? { plate: r.plate, name: `${r.make} ${r.model}`, class: r.class, mileageKm: r.mileage_km, conditionPct: r.condition_pct, color: r.color, catalogPrice: r.model_price }
      : r.asset_type === 'ITEM' ? { name: r.item_name, category: r.item_category, conditionPct: r.item_condition }
      : { publicId: r.property_public_id, kind: r.property_kind, rooms: r.rooms, sizeM2: r.size_m2, garageCapacity: r.garage_capacity, address: r.address || r.loc_name, district: r.district, x: r.x !== null ? Number(r.x) : null, y: r.y !== null ? Number(r.y) : null };
    return { id: r.id, publicId: r.public_id, type: r.asset_type, typeHu: ASSET_HU[r.asset_type as AssetType], title: r.title, description: r.description, price: r.price, deposit: r.deposit, periodDays: r.period_days,
      quantity: r.quantity, status: r.status, createdAt: r.created_at, closedAt: r.closed_at, seller: `${r.s_ln} ${r.s_fn} (${r.seller_id})`, mine: !!viewer && r.seller_character_id === viewer,
      boughtByMe: !!viewer && r.buyer_character_id === viewer, asset };
  }
  async search(q: { type?: string; q?: string; minPrice?: string; maxPrice?: string; district?: string; sort?: string; limit?: string; offset?: string; characterId?: string }, u: AuthUser) {
    let viewer: string | undefined;
    if (q.characterId) viewer = (await this.core.myChar(u, q.characterId)).id;
    let qb = this.enrichQuery().where('l.status', '=', 'ACTIVE');
    if (q.type && ['VEHICLE', 'PROPERTY', 'ITEM', 'RENTAL'].includes(q.type)) qb = qb.where('l.asset_type', '=', q.type as AssetType);
    if (q.q) { const s = `%${q.q.toLowerCase().replace(/[%_]/g, '')}%`; qb = qb.where((eb) => eb.or([eb(sql`lower(l.title)`, 'like', s), eb(sql`lower(coalesce(vm.make,'')||' '||coalesce(vm.model,''))`, 'like', s), eb(sql`lower(coalesce(ic.name,''))`, 'like', s), eb(sql`lower(coalesce(loc.address,''))`, 'like', s)])); }
    if (q.minPrice && /^\d+$/.test(q.minPrice)) qb = qb.where('l.price', '>=', q.minPrice);
    if (q.maxPrice && /^\d+$/.test(q.maxPrice)) qb = qb.where('l.price', '<=', q.maxPrice);
    if (q.district) qb = qb.where('loc.district', '=', q.district);
    qb = q.sort === 'price_asc' ? qb.orderBy('l.price', 'asc') : q.sort === 'price_desc' ? qb.orderBy('l.price', 'desc') : qb.orderBy('l.created_at', 'desc');
    const rows = await qb.limit(Math.min(+(q.limit || 50), 100)).offset(+(q.offset || 0)).execute();
    return { items: rows.map((r) => this.shape(r, viewer)) };
  }
  async get(u: AuthUser, id: string, cid?: string) {
    const viewer = cid ? (await this.core.myChar(u, cid)).id : undefined;
    const r = await this.enrichQuery().where((eb) => eb.or([eb(sql`l.id::text`, '=', id), eb('l.public_id', '=', id)])).executeTakeFirst();
    if (!r) throw notFound('LISTING_NOT_FOUND', 'Nincs ilyen hirdetés.');
    const out: any = this.shape(r, viewer);
    if (viewer && r.seller_character_id === viewer) {
      out.offers = (await this.db.selectFrom('market_offers as o').innerJoin('characters as b', 'b.id', 'o.buyer_character_id').select(['o.id', 'o.amount', 'o.message', 'o.status', 'o.created_at', 'b.public_id', 'b.last_name', 'b.first_name'])
        .where('o.listing_id', '=', r.id).orderBy('o.created_at', 'desc').execute()).map((o) => ({ id: o.id, amount: o.amount, message: o.message, status: o.status, at: o.created_at, buyer: `${o.last_name} ${o.first_name} (${o.public_id})` }));
    }
    return out;
  }
  async mine(u: AuthUser, cid: string) {
    const c = await this.core.myChar(u, cid);
    const sold = await this.enrichQuery().where('l.seller_character_id', '=', c.id).orderBy('l.created_at', 'desc').limit(100).execute();
    const bought = await this.enrichQuery().where('l.buyer_character_id', '=', c.id).orderBy('l.closed_at', 'desc').limit(100).execute();
    const offers = await this.db.selectFrom('market_offers as o').innerJoin('market_listings as l', 'l.id', 'o.listing_id').select(['o.id', 'o.amount', 'o.status', 'o.created_at', 'l.public_id', 'l.title', 'l.price'])
      .where('o.buyer_character_id', '=', c.id).orderBy('o.created_at', 'desc').limit(100).execute();
    const received = await this.db.selectFrom('market_offers as o').innerJoin('market_listings as l', 'l.id', 'o.listing_id').innerJoin('characters as b', 'b.id', 'o.buyer_character_id')
      .select(['o.id', 'o.amount', 'o.status', 'o.message', 'o.created_at', 'l.public_id', 'l.title', 'l.price', 'b.public_id as buyer', 'b.last_name', 'b.first_name'])
      .where('l.seller_character_id', '=', c.id).where('o.status', '=', 'PENDING').orderBy('o.created_at', 'desc').execute();
    return { listings: sold.map((r) => this.shape(r, c.id)), purchases: bought.map((r) => this.shape(r, c.id)),
      offersSent: offers.map((o) => ({ id: o.id, amount: o.amount, status: o.status, at: o.created_at, listing: o.public_id, title: o.title, listPrice: o.price })),
      offersReceived: received.map((o) => ({ id: o.id, amount: o.amount, status: o.status, message: o.message, at: o.created_at, listing: o.public_id, title: o.title, listPrice: o.price, buyer: `${o.last_name} ${o.first_name} (${o.buyer})` })) };
  }

  // ---------------- Vásárlás (atomi) ----------------
  async buy(u: AuthUser, id: string, d: { characterId: string; idempotencyKey: string; expectedPrice?: string }) {
    const c = await this.core.myChar(u, d.characterId);
    return this.core.dbs.tx((t) => this.execSale(t, u, c, id, null, d.idempotencyKey, d.expectedPrice));
  }

  /**
   * Az adásvétel teljes végrehajtása egy tranzakción belül:
   * hirdetés zárolása → állapot- és tulajdonjog-ellenőrzés → főkönyvi tétel (vevő → eladó, díj → NAV) → tulajdonátruházás → hirdetés lezárása → előzmények.
   */
  private async execSale(t: T, u: AuthUser, buyer: { id: string; public_id: string; fullName: string }, listingId: string, offer: { id: string; amount: bigint } | null, idemKey: string, expectedPrice?: string) {
    const l = await t.selectFrom('market_listings').selectAll().where((eb) => eb.or([eb(sql`id::text`, '=', listingId), eb('public_id', '=', listingId)])).forUpdate().executeTakeFirst();
    if (!l) throw notFound('LISTING_NOT_FOUND', 'Nincs ilyen hirdetés.');
    const ledgerKey = `market:${l.id}:${buyer.id}:${idemKey}`;
    if (l.status === 'SOLD' && l.buyer_character_id === buyer.id && (await t.selectFrom('journal_entries').select('id').where('idempotency_key', '=', ledgerKey).executeTakeFirst()))
      return { ok: true, replayed: true, listing: l.public_id };
    if (l.status !== 'ACTIVE') throw conflict('NOT_AVAILABLE', 'Ezt már valaki megvette, vagy a hirdetést visszavonták.');
    if (l.seller_character_id === buyer.id) throw bad('OWN_LISTING', 'A saját hirdetésedet nem veheted meg.');
    const price = offer ? offer.amount : BigInt(l.price);
    if (!offer && expectedPrice && expectedPrice !== l.price) throw conflict('PRICE_CHANGED', 'Az ár időközben megváltozott – frissítsd az oldalt.', { price: l.price });
    const seller = await t.selectFrom('characters').select(['id', 'public_id', 'status']).where('id', '=', l.seller_character_id).executeTakeFirstOrThrow();
    if (seller.status !== 'ACTIVE') throw conflict('SELLER_INACTIVE', 'Az eladó karaktere nem aktív.');
    const feeBps = await this.settings.big('marketplace_fee_bps');
    const isRental = l.asset_type === 'RENTAL';
    const fee = isRental ? 0n : (price * feeBps) / 10000n;
    const deposit = isRental ? BigInt(l.deposit) : 0n;
    const buyerAcc = await this.core.account(t, buyer.id, 'CHECKING'); const sellerAcc = await this.core.account(t, seller.id, 'CHECKING');
    const taxAcc = fee > 0n ? await this.core.sys('TAX_REVENUE', t) : null;
    let assetLabel = l.title;

    // 1) Tulajdonjog ellenőrzése és zárolása
    if (l.asset_type === 'VEHICLE') {
      const v = await t.selectFrom('vehicles').select(['id', 'plate', 'owner_character_id', 'status']).where('id', '=', l.asset_id).forUpdate().executeTakeFirst();
      if (!v || v.owner_character_id !== seller.id || v.status !== 'ACTIVE') throw conflict('ASSET_CHANGED', 'A jármű már nem az eladóé.');
      assetLabel = `${l.title} (${v.plate})`;
    } else if (l.asset_type === 'PROPERTY' || isRental) {
      const p = await t.selectFrom('properties').select(['id', 'public_id', 'owner_character_id']).where('id', '=', l.asset_id).forUpdate().executeTakeFirst();
      if (!p || p.owner_character_id !== seller.id) throw conflict('ASSET_CHANGED', 'Az ingatlan már nem az eladóé.');
      assetLabel = `${l.title} (${p.public_id})`;
    }

    // 2) Pénzmozgás a főkönyvön
    const lines = isRental
      ? [{ accountId: buyerAcc.id, amount: -(price + deposit) }, { accountId: sellerAcc.id, amount: price + deposit }]
      : [{ accountId: buyerAcc.id, amount: -price }, { accountId: sellerAcc.id, amount: price - fee }, ...(taxAcc ? [{ accountId: taxAcc.id, amount: fee }] : [])];
    const e = await this.ledger.post({ idempotencyKey: ledgerKey, type: isRental ? 'RENT' : 'SALE', reason: `${isRental ? 'Bérbevétel' : 'Piactéri vásárlás'} – ${l.public_id} ${assetLabel}`.slice(0, 200),
      actorUserId: u.id, actorCharacterId: buyer.id, metadata: { listing: l.public_id, assetType: l.asset_type, fee: fee.toString(), deposit: deposit.toString(), offerId: offer?.id || null }, lines }, t);

    // 3) Tulajdonátruházás
    let leaseId: string | null = null;
    if (l.asset_type === 'VEHICLE') {
      await t.updateTable('vehicles').set({ owner_character_id: buyer.id, garage_property_id: null, version: sql`version + 1` }).where('id', '=', l.asset_id).execute();
      await this.core.ownership(t, { assetType: 'VEHICLE', assetId: l.asset_id, from: seller.id, to: buyer.id, kind: 'MARKET_SALE', price, entryId: e.id, actor: u.id });
    } else if (l.asset_type === 'PROPERTY') {
      await t.updateTable('properties').set({ owner_character_id: buyer.id, version: sql`version + 1` }).where('id', '=', l.asset_id).execute();
      await t.updateTable('vehicles').set({ garage_property_id: null }).where('garage_property_id', '=', l.asset_id).execute();
      await this.core.ownership(t, { assetType: 'PROPERTY', assetId: l.asset_id, from: seller.id, to: buyer.id, kind: 'MARKET_SALE', price, entryId: e.id, actor: u.id });
    } else if (isRental) {
      const ls = await this.props.createLease(t, { propertyId: l.asset_id, landlord: seller.id, tenant: buyer.id, rent: price, periodDays: l.period_days || 30, deposit, terms: l.description });
      leaseId = ls.id;
    } else if (l.asset_type === 'ITEM') {
      const inst = await this.inv.lockInstance(t, l.asset_id);
      if (!(await this.core.canUseContainer(seller.id, inst.container_id, t))) throw conflict('ASSET_CHANGED', 'A tárgy már nem az eladóé.');
      if (inst.quantity < l.quantity) throw conflict('ASSET_CHANGED', 'A tárgyból már nincs elég.');
      const cont = await this.core.container(t, 'CHARACTER', buyer.id);
      const cat = await t.selectFrom('item_catalog').select('weight_g').where('code', '=', inst.item_code).executeTakeFirstOrThrow();
      await this.inv.checkCapacity(t, cont.id, BigInt(cat.weight_g) * BigInt(l.quantity));
      const to = await this.inv.moveQty(t, inst, l.quantity, cont.id);
      await t.insertInto('item_events').values({ idempotency_key: `market:${l.id}`, kind: 'MARKET_SALE', item_code: inst.item_code, instance_id: inst.id, to_instance_id: to, from_container: inst.container_id,
        to_container: cont.id, quantity: l.quantity, actor_user_id: u.id, actor_character_id: buyer.id, entry_id: e.id }).execute();
    }

    // 3/b) árindex-adat
    if (!isRental) {
      if (l.asset_type === 'VEHICLE') { const vm = await t.selectFrom('vehicles').select('model_code').where('id', '=', l.asset_id).executeTakeFirstOrThrow(); await this.core.trade(t, { kind: 'MARKET_VEHICLE', item: vm.model_code, unitPrice: price, ref: l.public_id, buyer: buyer.public_id, seller: seller.public_id }); }
      else if (l.asset_type === 'PROPERTY') { const pm = await t.selectFrom('properties').select(['public_id', 'size_m2', 'kind']).where('id', '=', l.asset_id).executeTakeFirstOrThrow(); await this.core.trade(t, { kind: 'MARKET_PROPERTY', item: pm.public_id, category: pm.kind, qty: Math.max(1, pm.size_m2), unitPrice: price / BigInt(Math.max(1, pm.size_m2)), ref: l.public_id, buyer: buyer.public_id, seller: seller.public_id }); }
      else if (l.asset_type === 'ITEM') { const ii = await t.selectFrom('item_events').select('item_code').where('idempotency_key', '=', `market:${l.id}`).executeTakeFirst(); if (ii) await this.core.trade(t, { kind: 'MARKET_ITEM', item: ii.item_code, qty: l.quantity, unitPrice: price / BigInt(l.quantity), ref: l.public_id, buyer: buyer.public_id, seller: seller.public_id }); }
    }
    // 4) Hirdetés lezárása, többi ajánlat lejár
    await t.updateTable('market_listings').set({ status: 'SOLD', buyer_character_id: buyer.id, entry_id: e.id, closed_at: new Date() }).where('id', '=', l.id).execute();
    await t.updateTable('market_offers').set({ status: 'EXPIRED', decided_at: new Date() }).where('listing_id', '=', l.id).where('status', '=', 'PENDING').where('id', '!=', offer?.id || '00000000-0000-0000-0000-000000000000').execute();
    await this.audit.log('market.sale', { actor: u.id, targetType: 'listing', targetId: l.public_id, data: { buyer: buyer.public_id, seller: seller.public_id, price, fee, type: l.asset_type } }, t);
    return { ok: true, replayed: false, listing: l.public_id, entryId: e.id, price: price.toString(), fee: fee.toString(), leaseId };
  }

  // ---------------- Ajánlatok ----------------
  async offer(u: AuthUser, id: string, d: { characterId: string; amount: string; message?: string }) {
    const c = await this.core.myChar(u, d.characterId);
    const amount = BigInt(d.amount);
    const l = await this.db.selectFrom('market_listings').selectAll().where((eb) => eb.or([eb(sql`id::text`, '=', id), eb('public_id', '=', id)])).executeTakeFirst();
    if (!l || l.status !== 'ACTIVE') throw notFound('LISTING_NOT_FOUND', 'Nincs ilyen aktív hirdetés.');
    if (l.seller_character_id === c.id) throw bad('OWN_LISTING', 'A saját hirdetésedre nem tehetsz ajánlatot.');
    if (l.asset_type === 'RENTAL') throw bad('NO_OFFERS', 'Bérleti hirdetésre nem lehet alkut kezdeményezni.');
    if (amount <= 0n || amount >= BigInt(l.price) * 2n) throw bad('BAD_AMOUNT', 'Érvénytelen ajánlati összeg.');
    try {
      const o = await this.db.insertInto('market_offers').values({ listing_id: l.id, buyer_character_id: c.id, amount: amount.toString(), message: (d.message || '').slice(0, 300) }).returning(['id']).executeTakeFirstOrThrow();
      return { ok: true, id: o.id };
    } catch (e: any) { if (e?.code === '23505') throw conflict('OFFER_EXISTS', 'Erre a hirdetésre már van függő ajánlatod.'); throw e; }
  }
  async decideOffer(u: AuthUser, offerId: string, d: { characterId: string; decision: 'ACCEPT' | 'REJECT' | 'WITHDRAW'; idempotencyKey?: string }) {
    const c = await this.core.myChar(u, d.characterId);
    return this.core.dbs.tx(async (t) => {
      const o = await t.selectFrom('market_offers').selectAll().where('id', '=', offerId).forUpdate().executeTakeFirst();
      if (!o) throw notFound('OFFER_NOT_FOUND', 'Nincs ilyen ajánlat.');
      const l = await t.selectFrom('market_listings').select(['id', 'seller_character_id']).where('id', '=', o.listing_id).executeTakeFirstOrThrow();
      if (d.decision === 'WITHDRAW') {
        if (o.buyer_character_id !== c.id) throw forbidden('NOT_YOURS', 'Ez nem a te ajánlatod.');
        if (o.status !== 'PENDING') throw conflict('NOT_PENDING', 'Az ajánlat már nem függő.');
        await t.updateTable('market_offers').set({ status: 'WITHDRAWN', decided_at: new Date() }).where('id', '=', o.id).execute(); return { ok: true };
      }
      if (l.seller_character_id !== c.id) throw forbidden('NOT_SELLER', 'Csak az eladó dönthet az ajánlatról.');
      if (o.status !== 'PENDING') throw conflict('NOT_PENDING', 'Az ajánlat már nem függő.');
      if (d.decision === 'REJECT') { await t.updateTable('market_offers').set({ status: 'REJECTED', decided_at: new Date() }).where('id', '=', o.id).execute(); return { ok: true }; }
      // ELFOGADÁS: a vevő nevében, az ajánlott összegen hajtjuk végre az adásvételt (a vevő fedezetét a főkönyv ellenőrzi)
      const buyer = await t.selectFrom('characters').select(['id', 'public_id', 'status', 'last_name', 'first_name', 'user_id']).where('id', '=', o.buyer_character_id).executeTakeFirstOrThrow();
      if (buyer.status !== 'ACTIVE') throw conflict('BUYER_INACTIVE', 'A vevő karaktere nem aktív.');
      const r = await this.execSale(t, u, { id: buyer.id, public_id: buyer.public_id, fullName: `${buyer.last_name} ${buyer.first_name}` }, l.id, { id: o.id, amount: BigInt(o.amount) }, `offer:${o.id}`);
      await t.updateTable('market_offers').set({ status: 'ACCEPTED', decided_at: new Date() }).where('id', '=', o.id).execute();
      return r;
    });
  }
}
