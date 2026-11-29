import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AssetsCore } from './core.service';
import { AuditService } from '../common/audit.service';
import { AuthUser } from '../common/auth.decorators';
import { can } from '../common/roles';
import { bad, conflict, notFound } from '../common/errors';
import { PROPERTY_KIND_HU } from './properties.service';

export const LOCATION_TYPES: Record<string, string> = {
  PROPERTY: 'Ingatlan (ház)', APARTMENT: 'Lakás', GARAGE: 'Garázs', SHOP: 'Üzlet', BANK: 'Bank', ATM: 'ATM', POLICE: 'Rendőrkapitányság', HOSPITAL: 'Kórház',
  FUEL: 'Benzinkút', DEALERSHIP: 'Autókereskedés', WAREHOUSE: 'Raktár', FACTORY: 'Gyár', WORKPLACE: 'Munkahely', ADMIN_AREA: 'Közigazgatási terület',
  FIRE_STATION: 'Tűzoltóság', COURT: 'Bíróság', PRISON: 'Büntetés-végrehajtási intézet', GOV_OFFICE: 'Állami hivatal',
  JEWELRY: 'Ékszerüzlet', CASINO: 'Kaszinó', TERRITORY: 'Bűnözői terület (bizalmas – csak stáb)',
};
const PROPERTY_TYPES: Record<string, string> = { PROPERTY: 'HOUSE', APARTMENT: 'APARTMENT', GARAGE: 'GARAGE', SHOP: 'COMMERCIAL' };

export interface LocationInput {
  type: string; name: string; address?: string; settlement?: string; district?: string | null; x: number; y: number; area?: [number, number][] | null;
  price?: string | null; status?: string; visibility?: string; requiredPermission?: string | null; metadata?: Record<string, unknown>;
  property?: { kind?: string; listPrice: string; forSale?: boolean; rooms?: number; sizeM2?: number; garageCapacity?: number; storageKg?: number; utilitiesMonthly?: string } | null;
  reason?: string;
}

/**
 * Térképi helyszínek: adatbázisban tárolt RP-objektumok (nem statikus HTML).
 * Játékos csak a nyilvános, aktív helyszíneket látja; ingatlannál a tulajdonos kilétét nem, csak azt, hogy saját / magán / állami-eladó.
 * A személyzet (map.read_all) mindent lát, a térképszerkesztő (map.edit) minden változtatása előzményként naplózódik.
 */
@Injectable()
export class MapService {
  constructor(private core: AssetsCore, private audit: AuditService) {}
  private get db() { return this.core.db; }

  async list(u: AuthUser, cid?: string) {
    const staff = can(u.role, 'map.read_all');
    let viewer: string | undefined;
    if (cid) viewer = (await this.core.myChar(u, cid)).id;
    let q = this.db.selectFrom('map_locations as l').leftJoin('properties as p', 'p.location_id', 'l.id').leftJoin('characters as o', 'o.id', 'p.owner_character_id')
      .leftJoin('leases as ls', (j) => j.onRef('ls.property_id', '=', 'p.id').on('ls.status', '=', 'ACTIVE'))
      .select(['l.id', 'l.public_id', 'l.type', 'l.name', 'l.address', 'l.settlement', 'l.district', 'l.x', 'l.y', 'l.area', 'l.price', 'l.status', 'l.visibility', 'l.metadata', 'l.updated_at',
        'p.id as property_id', 'p.public_id as property_public_id', 'p.kind', 'p.list_price', 'p.for_sale', 'p.owner_character_id', 'p.rooms', 'p.size_m2', 'p.garage_capacity',
        'o.public_id as owner_public_id', 'o.last_name as o_ln', 'o.first_name as o_fn', 'ls.tenant_character_id'])
      .where('l.deleted_at', 'is', null);
    if (!staff) q = q.where('l.visibility', '=', 'PUBLIC').where('l.status', '=', 'ACTIVE');
    const rows = await q.orderBy('l.public_id').execute();
    // a játékos saját járműveinek garázshelye
    const myGarages = viewer ? new Set((await this.db.selectFrom('vehicles').select('garage_property_id').where('owner_character_id', '=', viewer).where('garage_property_id', 'is not', null).execute()).map((v) => v.garage_property_id)) : new Set();
    return { items: rows.map((r) => {
      const prop = r.property_id ? {
        id: r.property_id, publicId: r.property_public_id, kind: r.kind, kindHu: PROPERTY_KIND_HU[r.kind!], rooms: r.rooms, sizeM2: r.size_m2, garageCapacity: r.garage_capacity,
        ownership: viewer && r.owner_character_id === viewer ? 'MINE' : viewer && r.tenant_character_id === viewer ? 'RENTED_BY_ME' : r.owner_character_id ? 'PRIVATE' : r.for_sale ? 'STATE_FOR_SALE' : 'STATE',
        price: !r.owner_character_id && r.for_sale ? r.list_price : null, hasMyVehicle: myGarages.has(r.property_id),
        ...(staff ? { owner: r.owner_public_id ? `${r.o_ln} ${r.o_fn} (${r.owner_public_id})` : 'Állam', value: r.list_price } : {}),
      } : null;
      return { id: r.id, publicId: r.public_id, type: r.type, typeHu: LOCATION_TYPES[r.type], name: r.name, address: r.address, settlement: r.settlement, district: r.district,
        x: Number(r.x), y: Number(r.y), area: r.area, price: r.price, ...(staff ? { status: r.status, visibility: r.visibility, metadata: r.metadata, updatedAt: r.updated_at } : {}), property: prop };
    }) };
  }

  private validate(d: Partial<LocationInput>, partial = false) {
    if (!partial || d.type !== undefined) if (!d.type || !LOCATION_TYPES[d.type]) throw bad('BAD_TYPE', 'Ismeretlen helyszíntípus.');
    if (!partial || d.name !== undefined) if (!d.name || d.name.trim().length < 2 || d.name.length > 120) throw bad('BAD_NAME', 'A név 2–120 karakter.');
    for (const k of ['x', 'y'] as const) if (!partial || d[k] !== undefined) if (typeof d[k] !== 'number' || !isFinite(d[k] as number) || (d[k] as number) < 0 || (d[k] as number) > 1100) throw bad('BAD_COORD', 'Érvénytelen koordináta.');
    if (d.area) { if (!Array.isArray(d.area) || d.area.length < 3 || d.area.length > 200 || d.area.some((p) => !Array.isArray(p) || p.length !== 2 || p.some((v) => typeof v !== 'number' || v < 0 || v > 1100))) throw bad('BAD_AREA', 'A területhatár legalább 3 pontból álló sokszög.'); }
    if (d.price !== undefined && d.price !== null && !/^\d{1,15}$/.test(String(d.price))) throw bad('BAD_PRICE', 'Az ár nemnegatív egész NFt.');
    if (d.status && !['ACTIVE', 'CLOSED', 'HIDDEN'].includes(d.status)) throw bad('BAD_STATUS', 'Érvénytelen állapot.');
    if (d.visibility && !['PUBLIC', 'STAFF'].includes(d.visibility)) throw bad('BAD_VISIBILITY', 'Érvénytelen láthatóság.');
    if (d.property) {
      if (!/^\d{1,15}$/.test(String(d.property.listPrice))) throw bad('BAD_PRICE', 'Az ingatlan ára nemnegatív egész NFt.');
      if (d.property.kind && !PROPERTY_KIND_HU[d.property.kind]) throw bad('BAD_KIND', 'Érvénytelen ingatlantípus.');
    }
  }

  async create(u: AuthUser, d: LocationInput) {
    this.validate(d);
    return this.core.dbs.tx(async (t) => {
      const publicId = await this.core.seqId(t, 'map_location_seq', 'HLY');
      const l = await t.insertInto('map_locations').values({ public_id: publicId, type: d.type, name: d.name.trim(), address: (d.address || '').trim(), settlement: (d.settlement || 'Budapest').trim(),
        district: d.district || null, x: d.x, y: d.y, area: d.area ? JSON.stringify(d.area) : null, price: d.price ?? null, status: d.status || 'ACTIVE', visibility: d.type === 'TERRITORY' ? 'STAFF' : (d.visibility || 'PUBLIC'),
        required_permission: d.requiredPermission || null, metadata: JSON.stringify(d.metadata || {}), created_by: u.id }).returning(['id', 'public_id']).executeTakeFirstOrThrow();
      let property: any = null;
      const pk = d.property ? (d.property.kind || PROPERTY_TYPES[d.type]) : null;
      if (d.property && pk) {
        const pid = await this.core.seqId(t, 'property_seq', 'ING');
        property = await t.insertInto('properties').values({ public_id: pid, location_id: l.id, kind: pk, list_price: d.property.listPrice, for_sale: d.property.forSale ?? true, rooms: d.property.rooms ?? 1,
          size_m2: d.property.sizeM2 ?? 50, garage_capacity: d.property.garageCapacity ?? (pk === 'GARAGE' ? 2 : 0), storage_capacity_g: String(Math.round((d.property.storageKg ?? 200) * 1000)),
          utilities_monthly: d.property.utilitiesMonthly ?? '0' }).returning(['id', 'public_id']).executeTakeFirstOrThrow();
      }
      // CORE 7.0: a bűnözői terület határa a térképszerkesztőben él, a bizalmas adat (befolyás, irányító) a territories táblában
      if (d.type === 'TERRITORY') {
        const tk = String((d.metadata as any)?.territoryKind || 'NORMAL');
        await t.insertInto('territories' as any).values({ location_id: l.id, kind: ['NORMAL', 'NEUTRAL', 'PROTECTED'].includes(tk) ? tk : 'NORMAL', reward_per_cycle: String(Math.max(0, Number((d.metadata as any)?.rewardPerCycle) || 0)) } as any).execute();
      }
      await t.insertInto('map_location_history').values({ location_id: l.id, action: 'CREATE', changes: JSON.stringify(d), reason: d.reason || null, actor_user_id: u.id }).execute();
      await this.audit.log('map.create', { actor: u.id, targetType: 'location', targetId: publicId, data: { type: d.type, name: d.name } }, t);
      return { ok: true, id: l.id, publicId, property };
    });
  }

  async update(u: AuthUser, id: string, d: Partial<LocationInput>) {
    this.validate(d, true);
    return this.core.dbs.tx(async (t) => {
      const l = await t.selectFrom('map_locations').selectAll().where((eb) => eb.or([eb(sql`id::text`, '=', id), eb('public_id', '=', id)])).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
      if (!l) throw notFound('LOCATION_NOT_FOUND', 'Nincs ilyen helyszín.');
      const set: any = {}; const changes: any = {};
      const map: Record<string, string> = { type: 'type', name: 'name', address: 'address', settlement: 'settlement', district: 'district', x: 'x', y: 'y', price: 'price', status: 'status', visibility: 'visibility', requiredPermission: 'required_permission' };
      for (const [k, col] of Object.entries(map)) if ((d as any)[k] !== undefined) { set[col] = (d as any)[k]; changes[k] = { from: (l as any)[col], to: (d as any)[k] }; }
      if ((set.type || l.type) === 'TERRITORY') set.visibility = 'STAFF'; // a terület soha nem nyilvános
      if (d.area !== undefined) { set.area = d.area ? JSON.stringify(d.area) : null; changes.area = { from: l.area, to: d.area }; }
      if (d.metadata !== undefined) { set.metadata = JSON.stringify(d.metadata); changes.metadata = { from: l.metadata, to: d.metadata }; }
      if (Object.keys(set).length) await t.updateTable('map_locations').set(set).where('id', '=', l.id).execute();
      if (d.property) {
        const p = await t.selectFrom('properties').selectAll().where('location_id', '=', l.id).forUpdate().executeTakeFirst();
        const pset: any = {};
        if (d.property.listPrice !== undefined) pset.list_price = d.property.listPrice;
        if (d.property.forSale !== undefined) { if (p?.owner_character_id && d.property.forSale) throw conflict('OWNED', 'Magántulajdonú ingatlan nem tehető államilag eladóvá.'); pset.for_sale = d.property.forSale; }
        for (const [k, col] of [['rooms', 'rooms'], ['sizeM2', 'size_m2'], ['garageCapacity', 'garage_capacity']] as const) if ((d.property as any)[k] !== undefined) pset[col] = (d.property as any)[k];
        if (d.property.storageKg !== undefined) pset.storage_capacity_g = String(Math.round(d.property.storageKg * 1000));
        if (d.property.utilitiesMonthly !== undefined) pset.utilities_monthly = d.property.utilitiesMonthly;
        if (p) { if (Object.keys(pset).length) await t.updateTable('properties').set(pset).where('id', '=', p.id).execute(); }
        else {
          const pid = await this.core.seqId(t, 'property_seq', 'ING');
          await t.insertInto('properties').values({ public_id: pid, location_id: l.id, kind: d.property.kind || PROPERTY_TYPES[d.type || l.type] || 'HOUSE', list_price: d.property.listPrice, for_sale: d.property.forSale ?? true,
            rooms: d.property.rooms ?? 1, size_m2: d.property.sizeM2 ?? 50, garage_capacity: d.property.garageCapacity ?? 0, storage_capacity_g: String(Math.round((d.property.storageKg ?? 200) * 1000)), utilities_monthly: d.property.utilitiesMonthly ?? '0' }).execute();
        }
        changes.property = d.property;
      }
      await t.insertInto('map_location_history').values({ location_id: l.id, action: 'UPDATE', changes: JSON.stringify(changes), reason: d.reason || null, actor_user_id: u.id }).execute();
      await this.audit.log('map.update', { actor: u.id, targetType: 'location', targetId: l.public_id, data: changes }, t);
      return { ok: true };
    });
  }

  async remove(u: AuthUser, id: string, reason: string) {
    if (!reason || reason.trim().length < 3) throw bad('REASON_REQUIRED', 'A törlés indoklása kötelező.');
    return this.core.dbs.tx(async (t) => {
      const l = await t.selectFrom('map_locations').selectAll().where((eb) => eb.or([eb(sql`id::text`, '=', id), eb('public_id', '=', id)])).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
      if (!l) throw notFound('LOCATION_NOT_FOUND', 'Nincs ilyen helyszín.');
      const p = await t.selectFrom('properties').select(['id', 'owner_character_id']).where('location_id', '=', l.id).executeTakeFirst();
      if (p?.owner_character_id) throw conflict('OWNED', 'Magántulajdonban lévő ingatlan helyszíne nem törölhető.');
      await t.updateTable('map_locations').set({ deleted_at: new Date(), status: 'HIDDEN' }).where('id', '=', l.id).execute();
      if (p) await t.updateTable('properties').set({ for_sale: false }).where('id', '=', p.id).execute();
      await t.insertInto('map_location_history').values({ location_id: l.id, action: 'DELETE', changes: JSON.stringify({}), reason, actor_user_id: u.id }).execute();
      await this.audit.log('map.delete', { actor: u.id, targetType: 'location', targetId: l.public_id, data: { reason } }, t);
      return { ok: true };
    });
  }

  async history(id: string) {
    const l = await this.db.selectFrom('map_locations').select('id').where((eb) => eb.or([eb(sql`id::text`, '=', id), eb('public_id', '=', id)])).executeTakeFirst();
    if (!l) throw notFound('LOCATION_NOT_FOUND', 'Nincs ilyen helyszín.');
    return this.db.selectFrom('map_location_history as h').leftJoin('users as u', 'u.id', 'h.actor_user_id').select(['h.id', 'h.action', 'h.changes', 'h.reason', 'h.created_at', 'u.username'])
      .where('h.location_id', '=', l.id).orderBy('h.id', 'desc').execute();
  }
}
