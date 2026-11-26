import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AssetsCore, T } from './core.service';
import { LedgerService } from '../economy/ledger.service';
import { AuditService } from '../common/audit.service';
import { SettingsService } from '../common/settings.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

export const PROPERTY_KIND_HU: Record<string, string> = { HOUSE: 'Ház', APARTMENT: 'Lakás', GARAGE: 'Garázs', COMMERCIAL: 'Üzlethelyiség' };

@Injectable()
export class PropertiesService {
  constructor(private core: AssetsCore, private ledger: LedgerService, private audit: AuditService, private settings: SettingsService) {}
  private get db() { return this.core.db; }

  private base() {
    return this.db.selectFrom('properties as p').innerJoin('map_locations as l', 'l.id', 'p.location_id')
      .leftJoin('characters as o', 'o.id', 'p.owner_character_id')
      .leftJoin('leases as ls', (j) => j.onRef('ls.property_id', '=', 'p.id').on('ls.status', '=', 'ACTIVE'))
      .leftJoin('market_listings as ml', (j) => j.onRef('ml.asset_id', '=', 'p.id').on('ml.asset_type', 'in', ['PROPERTY', 'RENTAL']).on('ml.status', '=', 'ACTIVE'))
      .select(['p.id', 'p.public_id', 'p.kind', 'p.owner_character_id', 'p.list_price', 'p.for_sale', 'p.rooms', 'p.size_m2', 'p.garage_capacity', 'p.storage_capacity_g', 'p.utilities_monthly',
        'p.utilities_paid_until', 'p.created_at', 'l.public_id as location_public_id', 'l.name', 'l.address', 'l.settlement', 'l.district', 'l.x', 'l.y', 'l.type as location_type', 'l.status as location_status',
        'o.public_id as owner_public_id', 'ls.id as lease_id', 'ls.public_id as lease_public_id', 'ls.tenant_character_id', 'ls.rent_amount', 'ls.paid_until', 'ml.public_id as listing_id', 'ml.asset_type as listing_type']);
  }
  shape(p: any, viewerCharId?: string) {
    const mine = !!viewerCharId && p.owner_character_id === viewerCharId;
    const tenant = !!viewerCharId && p.tenant_character_id === viewerCharId;
    return { id: p.id, publicId: p.public_id, kind: p.kind, kindHu: PROPERTY_KIND_HU[p.kind], name: p.name, address: p.address, settlement: p.settlement, district: p.district,
      x: Number(p.x), y: Number(p.y), locationId: p.location_public_id, rooms: p.rooms, sizeM2: p.size_m2, garageCapacity: p.garage_capacity, storageKg: Number(p.storage_capacity_g) / 1000,
      value: p.list_price, stateForSale: !p.owner_character_id && p.for_sale && p.location_status === 'ACTIVE', price: !p.owner_character_id && p.for_sale ? p.list_price : null,
      ownership: mine ? 'MINE' : tenant ? 'RENTED_BY_ME' : p.owner_character_id ? 'PRIVATE' : 'STATE',
      utilitiesMonthly: mine ? p.utilities_monthly : undefined, utilitiesPaidUntil: mine ? p.utilities_paid_until : undefined,
      lease: (mine || tenant) && p.lease_id ? { id: p.lease_id, publicId: p.lease_public_id, rent: p.rent_amount, paidUntil: p.paid_until, role: mine ? 'LANDLORD' : 'TENANT' } : null,
      listingId: p.listing_id || null, listingType: p.listing_type || null };
  }

  async forSale(q: { district?: string; kind?: string; maxPrice?: string }) {
    let qb = this.base().where('p.owner_character_id', 'is', null).where('p.for_sale', '=', true).where('l.status', '=', 'ACTIVE').where('l.deleted_at', 'is', null).orderBy('p.list_price');
    if (q.district) qb = qb.where('l.district', '=', q.district);
    if (q.kind) qb = qb.where('p.kind', '=', q.kind);
    if (q.maxPrice && /^\d+$/.test(q.maxPrice)) qb = qb.where('p.list_price', '<=', q.maxPrice);
    return { items: (await qb.limit(200).execute()).map((p) => this.shape(p)) };
  }

  async mine(u: AuthUser, cid: string) {
    const c = await this.core.myChar(u, cid);
    const own = await this.base().where('p.owner_character_id', '=', c.id).orderBy('p.created_at').execute();
    const rented = await this.base().where('ls.tenant_character_id', '=', c.id).execute();
    const vehicles = await this.db.selectFrom('vehicles').select(['garage_property_id', (eb) => eb.fn.countAll<string>().as('n')]).where('garage_property_id', 'is not', null).groupBy('garage_property_id').execute();
    const used = new Map(vehicles.map((v) => [v.garage_property_id, +v.n]));
    return { items: [...own, ...rented].map((p) => ({ ...this.shape(p, c.id), garageUsed: used.get(p.id) || 0 })) };
  }

  async get(u: AuthUser, cid: string, id: string) {
    const c = await this.core.myChar(u, cid);
    const p = await this.base().where((eb) => eb.or([eb(sql`p.id::text`, '=', id), eb('p.public_id', '=', id)])).executeTakeFirst();
    if (!p) throw notFound('PROPERTY_NOT_FOUND', 'Nincs ilyen ingatlan.');
    const s = this.shape(p, c.id);
    if (s.ownership === 'MINE') {
      const history = await this.db.selectFrom('ownership_history as h').leftJoin('characters as f', 'f.id', 'h.from_character_id').leftJoin('characters as t', 't.id', 'h.to_character_id')
        .select(['h.kind', 'h.price', 'h.created_at', 'f.public_id as from_id', 't.public_id as to_id']).where('h.asset_type', '=', 'PROPERTY').where('h.asset_id', '=', p.id).orderBy('h.id').execute();
      return { ...s, history: history.map((h) => ({ kind: h.kind, price: h.price, at: h.created_at, from: h.from_id || 'Állam', to: h.to_id || 'Állam' })) };
    }
    return s;
  }

  /** Állami ingatlan megvásárlása. Ár a szerverről; párhuzamos vásárlás esetén csak egy vevő nyerhet. */
  async buyFromState(u: AuthUser, id: string, d: { characterId: string; idempotencyKey: string; expectedPrice?: string }) {
    const c = await this.core.myChar(u, d.characterId);
    const key = `prop-buy:${c.id}:${d.idempotencyKey}`;
    return this.core.dbs.tx(async (t) => {
      await this.core.keyLock(t, key);
      const prev = await t.selectFrom('journal_entries').select(['id', 'metadata']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, propertyId: prev.metadata?.propertyId, entryId: prev.id };
      const p = await sql<any>`SELECT p.*, l.name, l.address, l.status AS lstatus, l.deleted_at FROM properties p JOIN map_locations l ON l.id=p.location_id
        WHERE p.id::text=${id} OR p.public_id=${id} FOR UPDATE OF p`.execute(t).then((r) => r.rows[0]);
      if (!p || p.deleted_at) throw notFound('PROPERTY_NOT_FOUND', 'Nincs ilyen ingatlan.');
      if (p.owner_character_id || !p.for_sale || p.lstatus !== 'ACTIVE') throw conflict('NOT_FOR_SALE', 'Ez az ingatlan már nem eladó.');
      if (d.expectedPrice && d.expectedPrice !== String(p.list_price)) throw conflict('PRICE_CHANGED', 'Az ár időközben megváltozott – frissítsd az oldalt.', { price: String(p.list_price) });
      const price = BigInt(p.list_price);
      const acc = await this.core.account(t, c.id, 'CHECKING'); const tre = await this.core.sys('TREASURY', t);
      const e = await this.ledger.post({ idempotencyKey: key, type: 'PURCHASE', reason: `Ingatlanvásárlás – ${p.public_id}, ${p.address || p.name}`.slice(0, 200), actorUserId: u.id, actorCharacterId: c.id,
        metadata: { propertyId: p.id, publicId: p.public_id }, lines: [{ accountId: acc.id, amount: -price }, { accountId: tre.id, amount: price }] }, t);
      await t.updateTable('properties').set({ owner_character_id: c.id, for_sale: false, utilities_paid_until: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10), version: sql`version + 1` }).where('id', '=', p.id).execute();
      await this.core.ownership(t, { assetType: 'PROPERTY', assetId: p.id, from: null, to: c.id, kind: 'STATE_PURCHASE', price, entryId: e.id, actor: u.id });
      await this.core.container(t, 'PROPERTY', p.id);
      await this.core.trade(t, { kind: 'STATE_PROPERTY', item: p.public_id, category: p.kind, qty: Math.max(1, p.size_m2), unitPrice: price / BigInt(Math.max(1, p.size_m2)), ref: p.public_id, buyer: c.public_id, seller: 'ALLAM' });
      await this.audit.log('property.purchase', { actor: u.id, targetType: 'property', targetId: p.public_id, data: { price } }, t);
      return { ok: true, replayed: false, propertyId: p.id, publicId: p.public_id, entryId: e.id };
    });
  }

  /** Rezsi (közüzemi díj) fizetése 30 napra előre. */
  async payUtilities(u: AuthUser, id: string, d: { characterId: string; idempotencyKey: string }) {
    const c = await this.core.myChar(u, d.characterId);
    const key = `util:${id}:${d.idempotencyKey}`;
    return this.core.dbs.tx(async (t) => {
      await this.core.keyLock(t, key);
      if (await t.selectFrom('journal_entries').select('id').where('idempotency_key', '=', key).executeTakeFirst()) return { ok: true, replayed: true };
      const p = await t.selectFrom('properties').selectAll().where((eb) => eb.or([eb(sql`id::text`, '=', id), eb('public_id', '=', id)])).forUpdate().executeTakeFirst();
      if (!p || p.owner_character_id !== c.id) throw notFound('PROPERTY_NOT_FOUND', 'Nincs ilyen ingatlanod.');
      const amount = BigInt(p.utilities_monthly);
      const base = p.utilities_paid_until && new Date(p.utilities_paid_until) > new Date() ? new Date(p.utilities_paid_until) : new Date();
      const until = new Date(base.getTime() + 30 * 86400000).toISOString().slice(0, 10);
      if (amount > 0n) {
        const acc = await this.core.account(t, c.id, 'CHECKING'); const tre = await this.core.sys('TREASURY', t);
        await this.ledger.post({ idempotencyKey: key, type: 'UTILITY', reason: `Rezsi (közüzem) – ${p.public_id}, 30 nap`, actorUserId: u.id, actorCharacterId: c.id, metadata: { propertyId: p.id, until },
          lines: [{ accountId: acc.id, amount: -amount }, { accountId: tre.id, amount }] }, t);
      }
      await t.updateTable('properties').set({ utilities_paid_until: until }).where('id', '=', p.id).execute();
      return { ok: true, replayed: false, paidUntil: until, paid: amount.toString() };
    });
  }

  // ---------------- Bérletek ----------------
  async leases(u: AuthUser, cid: string) {
    const c = await this.core.myChar(u, cid);
    const rows = await this.db.selectFrom('leases as ls').innerJoin('properties as p', 'p.id', 'ls.property_id').innerJoin('map_locations as l', 'l.id', 'p.location_id')
      .innerJoin('characters as ll', 'll.id', 'ls.landlord_character_id').innerJoin('characters as tn', 'tn.id', 'ls.tenant_character_id')
      .select(['ls.id', 'ls.public_id', 'ls.rent_amount', 'ls.period_days', 'ls.deposit', 'ls.starts_at', 'ls.paid_until', 'ls.status', 'ls.ends_at', 'p.public_id as property', 'l.address', 'l.name',
        'll.public_id as landlord', 'll.last_name as ll_ln', 'll.first_name as ll_fn', 'tn.public_id as tenant', 'tn.last_name as tn_ln', 'tn.first_name as tn_fn', 'ls.landlord_character_id'])
      .where((eb) => eb.or([eb('ls.landlord_character_id', '=', c.id), eb('ls.tenant_character_id', '=', c.id)])).orderBy('ls.created_at', 'desc').execute();
    return { items: rows.map((r) => ({ id: r.id, publicId: r.public_id, property: r.property, address: r.address || r.name, rent: r.rent_amount, periodDays: r.period_days, deposit: r.deposit,
      startsAt: r.starts_at, paidUntil: r.paid_until, status: r.status, endsAt: r.ends_at, role: r.landlord_character_id === c.id ? 'LANDLORD' : 'TENANT',
      landlord: `${r.ll_ln} ${r.ll_fn} (${r.landlord})`, tenant: `${r.tn_ln} ${r.tn_fn} (${r.tenant})` })) };
  }

  /** Bérleti díj fizetése a következő időszakra (bérlő → bérbeadó). */
  async payRent(u: AuthUser, leaseId: string, d: { characterId: string; idempotencyKey: string }) {
    const c = await this.core.myChar(u, d.characterId);
    const key = `rent:${leaseId}:${d.idempotencyKey}`;
    return this.core.dbs.tx(async (t) => {
      await this.core.keyLock(t, key);
      if (await t.selectFrom('journal_entries').select('id').where('idempotency_key', '=', key).executeTakeFirst()) return { ok: true, replayed: true };
      const l = await t.selectFrom('leases').selectAll().where('id', '=', leaseId).forUpdate().executeTakeFirst();
      if (!l || l.tenant_character_id !== c.id) throw notFound('LEASE_NOT_FOUND', 'Nincs ilyen bérleti szerződésed.');
      if (l.status !== 'ACTIVE') throw bad('LEASE_ENDED', 'A bérleti szerződés már megszűnt.');
      const amount = BigInt(l.rent_amount);
      const from = await this.core.account(t, c.id, 'CHECKING'); const to = await this.core.account(t, l.landlord_character_id, 'CHECKING');
      await this.ledger.post({ idempotencyKey: key, type: 'RENT', reason: `Bérleti díj – ${l.public_id}`, actorUserId: u.id, actorCharacterId: c.id, metadata: { leaseId: l.id },
        lines: [{ accountId: from.id, amount: -amount }, { accountId: to.id, amount }] }, t);
      const until = new Date(new Date(l.paid_until).getTime() + l.period_days * 86400000);
      await t.updateTable('leases').set({ paid_until: until }).where('id', '=', l.id).execute();
      return { ok: true, replayed: false, paidUntil: until };
    });
  }

  /** Bérlet megszüntetése (bérbeadó vagy bérlő). A kaució a bérbeadó számlájáról visszajár a bérlőnek. */
  async endLease(u: AuthUser, leaseId: string, d: { characterId: string; idempotencyKey: string; keepDeposit?: boolean; reason?: string }) {
    const c = await this.core.myChar(u, d.characterId);
    const key = `lease-end:${leaseId}`;
    return this.core.dbs.tx(async (t) => {
      const l = await t.selectFrom('leases').selectAll().where('id', '=', leaseId).forUpdate().executeTakeFirst();
      if (!l || (l.tenant_character_id !== c.id && l.landlord_character_id !== c.id)) throw notFound('LEASE_NOT_FOUND', 'Nincs ilyen bérleti szerződésed.');
      if (l.status !== 'ACTIVE') return { ok: true, replayed: true };
      const dep = BigInt(l.deposit);
      // a kaució visszatartását csak a bérbeadó kérheti, indoklással (pl. kár) – minden más esetben visszajár
      const keep = !!d.keepDeposit && l.landlord_character_id === c.id && (d.reason || '').trim().length >= 5;
      if (dep > 0n && !keep) {
        const from = await this.core.account(t, l.landlord_character_id, 'CHECKING'); const to = await this.core.account(t, l.tenant_character_id, 'CHECKING');
        await this.ledger.post({ idempotencyKey: key, type: 'DEPOSIT_REFUND', reason: `Kaució visszafizetése – ${l.public_id}`, actorUserId: u.id, actorCharacterId: c.id, metadata: { leaseId: l.id },
          lines: [{ accountId: from.id, amount: -dep }, { accountId: to.id, amount: dep }] }, t);
      }
      await t.updateTable('leases').set({ status: l.tenant_character_id === c.id ? 'ENDED' : 'TERMINATED', ends_at: new Date() }).where('id', '=', l.id).execute();
      await t.updateTable('vehicles').set({ garage_property_id: null }).where('garage_property_id', '=', l.property_id).where('owner_character_id', '=', l.tenant_character_id).execute();
      await this.audit.log('lease.end', { actor: u.id, targetType: 'lease', targetId: l.public_id, data: { by: c.public_id, depositKept: keep, reason: d.reason || null } }, t);
      return { ok: true, replayed: false, depositRefunded: dep > 0n && !keep };
    });
  }

  /** Bérleti szerződés létrehozása piactéri bérleti hirdetés elfogadásakor (a MarketService hívja, ugyanabban a tranzakcióban). */
  async createLease(t: T, o: { propertyId: string; landlord: string; tenant: string; rent: bigint; periodDays: number; deposit: bigint; terms: string }) {
    const active = await t.selectFrom('leases').select('id').where('property_id', '=', o.propertyId).where('status', '=', 'ACTIVE').executeTakeFirst();
    if (active) throw conflict('ALREADY_RENTED', 'Az ingatlan már bérbe van adva.');
    const publicId = await this.core.seqId(t, 'lease_seq', 'BER');
    const paidUntil = new Date(Date.now() + o.periodDays * 86400000);
    return t.insertInto('leases').values({ public_id: publicId, property_id: o.propertyId, landlord_character_id: o.landlord, tenant_character_id: o.tenant, rent_amount: o.rent.toString(),
      period_days: o.periodDays, deposit: o.deposit.toString(), paid_until: paidUntil, terms: o.terms }).returning(['id', 'public_id']).executeTakeFirstOrThrow();
  }

  /** Ingatlan- és gépjárműadó egy időszakra (YYYY-MM). Idempotens: tárgyanként és időszakonként egyszer. Fedezethiány → hátralékként listázva. */
  async runTax(u: AuthUser, kind: 'PROPERTY' | 'VEHICLE', period: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw bad('BAD_PERIOD', 'Az időszak formátuma: ÉÉÉÉ-HH.');
    const bps = await this.settings.big(kind === 'PROPERTY' ? 'property_tax_bps' : 'vehicle_tax_bps');
    const taxAcc = await this.core.sys('TAX_REVENUE');
    const rows = kind === 'PROPERTY'
      ? await this.db.selectFrom('properties').select(['id', 'public_id as label', 'owner_character_id as owner', 'list_price as value']).where('owner_character_id', 'is not', null).execute()
      : await this.db.selectFrom('vehicles as v').innerJoin('vehicle_models as m', 'm.code', 'v.model_code').select(['v.id', 'v.plate as label', 'v.owner_character_id as owner', 'm.price as value'])
          .where('v.status', '=', 'ACTIVE').where('v.owner_character_id', 'is not', null).execute();
    let charged = 0, skipped = 0; let total = 0n; const arrears: any[] = [];
    for (const r of rows) {
      const amount = (BigInt(r.value) * bps) / 10000n / 12n;
      if (amount <= 0n) continue;
      // ha erre az időszakra már adótartozás keletkezett, azt az Ügyfélkapun kell rendezni – nincs második levonás
      if ((await sql`SELECT 1 FROM tax_debts WHERE ref_key = ${`tax:${kind}:${period}:${r.id}`}`.execute(this.db)).rows.length) { skipped++; continue; }
      try {
        const acc = await this.core.account(undefined, r.owner!, 'CHECKING');
        const res = await this.ledger.post({ idempotencyKey: `tax:${kind}:${period}:${r.id}`, type: 'TAX', reason: `${kind === 'PROPERTY' ? 'Ingatlanadó' : 'Gépjárműadó'} ${period} – ${r.label}`,
          actorUserId: u.id, actorCharacterId: r.owner, metadata: { kind, period, assetId: r.id }, lines: [{ accountId: acc.id, amount: -amount }, { accountId: taxAcc.id, amount }] });
        if (res.replayed) skipped++; else { charged++; total += amount; }
      } catch (e: any) {
        arrears.push({ asset: r.label, amount: amount.toString(), error: e?.response?.code || 'ERROR' });
        // CORE 4.0: a be nem szedhető adó adótartozásként a NAV nyilvántartásába kerül (Ügyfélkapu → Adótartozások); időszakonként egyszer
        await sql`INSERT INTO tax_debts(public_id, character_id, kind, period, amount, ref_key) VALUES (gov_next_id('ADO'), ${r.owner}, ${kind === 'PROPERTY' ? 'INGATLANADO' : 'GEPJARMUADO'}, ${period}, ${amount.toString()}::bigint, ${`tax:${kind}:${period}:${r.id}`})
          ON CONFLICT (ref_key) DO NOTHING`.execute(this.db).catch(() => null);
      }
    }
    await this.audit.log('tax.run', { actor: u.id, targetType: 'tax', targetId: `${kind}:${period}`, data: { charged, skipped, arrears: arrears.length, total } });
    return { ok: true, kind, period, charged, alreadyCharged: skipped, total: total.toString(), arrears };
  }
}
