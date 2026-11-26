import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { LifeCore, r2 } from './life.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

export type PropertyAccess = { role: 'OWNER' | 'CO_OWNER' | 'TENANT' | 'RESIDENT' | 'GUEST'; canStorage: boolean; canSafe: boolean; canFurnish: boolean; propertyId: string; publicId: string };

/** Romlandó tárgy életkora órában, a hűtőben töltött idő jóváírásával. */
export function foodAgeHours(inst: { metadata?: any; created_at: any }, fridgeFactor = 3, now = Date.now()) {
  const m = inst.metadata || {};
  let age = (now - new Date(m.produced_at || inst.created_at).getTime()) / 3600e3;
  age -= Number(m.fridge_credit_h || 0);
  if (m.fridge_since) age -= ((now - new Date(m.fridge_since).getTime()) / 3600e3) * (1 - 1 / fridgeFactor);
  return Math.max(0, age);
}

/**
 * HOUSING 2.0 – a meglévő ingatlanrendszer bővítése: bútorok (valódi, tulajdonossal rendelkező tárgypéldányok), tárolók, hűtő, széf,
 * kulcsok és vendégjogosultság, közös háztartás, közüzemi fogyasztás, karbantartás.
 * A játékbeli elhelyezéshez csak adatmodell + koordináták + platformfüggetlen interfész készült (housing-placement.interface.ts);
 * a fizikai elhelyezést a játékban SEMMI nem ellenőrzi még.
 */
@Injectable()
export class HousingService {
  constructor(private k: LifeCore) {}
  private get db() { return this.k.db; }

  async property(t: any, ref: string) {
    const p = await t.selectFrom('properties as p').leftJoin('map_locations as l', 'l.id', 'p.location_id').select(['p.id', 'p.public_id', 'p.owner_character_id', 'p.kind', 'p.condition_pct', 'l.name', 'l.address'])
      .where((eb: any) => eb.or([eb('p.public_id', '=', String(ref || '').toUpperCase()), eb(sql`p.id::text`, '=', String(ref || ''))])).executeTakeFirst();
    if (!p) throw notFound('PROPERTY_NOT_FOUND', 'Nincs ilyen ingatlan.');
    return p;
  }
  /** Hozzáférés: tulajdonos > társtulajdonos > bérlő > kulcs (lakótárs / vendég). */
  async access(t: any, charId: string, propertyRef: string): Promise<PropertyAccess> {
    const p = await this.property(t, propertyRef);
    const base = { propertyId: p.id, publicId: p.public_id };
    if (p.owner_character_id === charId) return { role: 'OWNER', canStorage: true, canSafe: true, canFurnish: true, ...base };
    if (await t.selectFrom('property_coowners').select('character_id').where('property_id', '=', p.id).where('character_id', '=', charId).executeTakeFirst())
      return { role: 'CO_OWNER', canStorage: true, canSafe: true, canFurnish: true, ...base };
    if (await t.selectFrom('leases').select('id').where('property_id', '=', p.id).where('tenant_character_id', '=', charId).where('status', '=', 'ACTIVE').executeTakeFirst())
      return { role: 'TENANT', canStorage: true, canSafe: false, canFurnish: true, ...base };
    const key = await t.selectFrom('property_keys').selectAll().where('property_id', '=', p.id).where('character_id', '=', charId).where('revoked_at', 'is', null)
      .where((eb: any) => eb.or([eb('expires_at', 'is', null), eb('expires_at', '>', new Date())])).executeTakeFirst();
    if (key) return { role: key.role === 'CO_OWNER' ? 'CO_OWNER' : key.role, canStorage: key.can_storage, canSafe: key.can_safe, canFurnish: key.can_furnish, ...base };
    throw forbidden('NO_PROPERTY_ACCESS', 'Ehhez az ingatlanhoz nincs kulcsod.');
  }

  async homes(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const ids = new Set<string>();
    for (const r of await this.db.selectFrom('properties').select('id').where('owner_character_id', '=', c.id).execute()) ids.add(r.id);
    for (const r of await this.db.selectFrom('property_coowners').select('property_id as id').where('character_id', '=', c.id).execute()) ids.add(r.id);
    for (const r of await this.db.selectFrom('leases').select('property_id as id').where('tenant_character_id', '=', c.id).where('status', '=', 'ACTIVE').execute()) ids.add(r.id);
    for (const r of await this.db.selectFrom('property_keys').select('property_id as id').where('character_id', '=', c.id).where('revoked_at', 'is', null).execute()) ids.add(r.id);
    const out: any[] = [];
    for (const id of ids) {
      const v = await this.k.tx(async (t) => {
        const a = await this.access(t, c.id, id).catch(() => null); if (!a) return null;
        const p = await this.property(t, id);
        await this.accrue(t, id);
        const furn = await this.furnitureOf(t, id);
        const meter = await t.selectFrom('utility_meters').selectAll().where('property_id', '=', id).executeTakeFirst();
        const keys = a.role === 'OWNER' || a.role === 'CO_OWNER' ? await t.selectFrom('property_keys as k').innerJoin('characters as c', 'c.id', 'k.character_id')
          .select(['k.id', 'k.role', 'k.can_storage', 'k.can_safe', 'k.can_furnish', 'k.expires_at', 'c.public_id', 'c.last_name', 'c.first_name']).where('k.property_id', '=', id).where('k.revoked_at', 'is', null).execute() : [];
        const co = await t.selectFrom('property_coowners as o').innerJoin('characters as c', 'c.id', 'o.character_id').select(['c.public_id', 'c.last_name', 'c.first_name', 'o.share_bps']).where('o.property_id', '=', id).execute();
        return { id: p.public_id, name: p.name, address: p.address, kind: p.kind, conditionPct: p.condition_pct, myRole: a.role, rights: { storage: a.canStorage, safe: a.canSafe, furnish: a.canFurnish },
          furniture: furn, utilities: meter ? { kwh: Number(meter.kwh), waterM3: r2(Number(meter.water_l) / 1000), unbilledKwh: r2(Number(meter.kwh) - Number(meter.billed_kwh)), unbilledWaterM3: r2((Number(meter.water_l) - Number(meter.billed_water_l)) / 1000) } : null,
          keys: keys.map((x: any) => ({ id: x.id, holder: `${x.last_name} ${x.first_name}`, holderId: x.public_id, role: x.role, storage: x.can_storage, safe: x.can_safe, furnish: x.can_furnish, expiresAt: x.expires_at })),
          coOwners: co.map((x: any) => ({ name: `${x.last_name} ${x.first_name}`, id: x.public_id, sharePct: x.share_bps / 100 })) };
      });
      if (v) out.push(v);
    }
    const catalog = await this.db.selectFrom('furniture_defs as f').innerJoin('item_catalog as i', 'i.code', 'f.item_code').select(['i.code', 'i.name', 'i.base_price', 'i.sold_in_shops', 'f.function', 'f.capacity_g', 'f.power_w', 'f.comfort']).orderBy('i.base_price').execute();
    return { homes: out, catalog: catalog.map((x: any) => ({ code: x.code, name: x.name, price: x.base_price, inShops: x.sold_in_shops, function: x.function, capacityKg: Number(x.capacity_g) / 1000, powerW: x.power_w, comfort: x.comfort })) };
  }
  async furnitureOf(t: any, propertyId: string) {
    const r = await t.selectFrom('property_furniture as f').innerJoin('item_instances as i', 'i.id', 'f.item_instance_id').innerJoin('item_catalog as c', 'c.code', 'i.item_code')
      .innerJoin('furniture_defs as d', 'd.item_code', 'i.item_code').innerJoin('characters as o', 'o.id', 'f.owner_character_id')
      .select(['f.id', 'f.public_id', 'f.room', 'f.pos_x', 'f.pos_y', 'f.pos_z', 'f.rot_deg', 'f.container_id', 'f.uses', 'f.game_object_ref', 'i.serial', 'i.condition_pct', 'c.name', 'c.code', 'd.function', 'd.capacity_g', 'o.public_id as owner'])
      .where('f.property_id', '=', propertyId).orderBy('f.room').orderBy('c.name').execute();
    const out = [];
    for (const f of r) {
      let used = 0; if (f.container_id) used = Number(await this.k.assets.containerWeight(t, f.container_id));
      out.push({ id: f.public_id, name: f.name, code: f.code, serial: f.serial, function: f.function, room: f.room, position: { x: Number(f.pos_x), y: Number(f.pos_y), z: Number(f.pos_z), rot: Number(f.rot_deg) },
        conditionPct: f.condition_pct, uses: f.uses, owner: f.owner, storage: f.container_id ? { capacityKg: Number(f.capacity_g) / 1000, usedKg: used / 1000 } : null, gameObjectRef: f.game_object_ref });
    }
    return out;
  }

  /** Bútor elhelyezése: a karakter saját bútor-példánya az ingatlan tárolójába kerül, tulajdonosa a karakter marad. */
  async place(u: AuthUser, d: { characterId: string; propertyId: string; instanceId: string; room?: string; x?: number; y?: number; z?: number; rot?: number; idempotencyKey: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const key = `furn-place:${c.id}:${d.idempotencyKey}`;
    return this.k.tx(async (t) => {
      await this.k.lock(t, key);
      if (await this.k.seenKey(t, key)) return { ok: true, replayed: true };
      const a = await this.access(t, c.id, d.propertyId);
      if (!a.canFurnish) throw forbidden('NO_FURNISH_RIGHT', 'Ebben az ingatlanban nem rendezhetsz be.');
      const inst = await this.k.ownInstance(t, c.id, d.instanceId);
      const def = await t.selectFrom('furniture_defs').selectAll().where('item_code', '=', inst.item_code).executeTakeFirst();
      if (!def) throw bad('NOT_FURNITURE', 'Ez a tárgy nem bútor / háztartási gép.');
      const pc = await this.k.assets.container(t, 'PROPERTY', a.propertyId);
      const cat = await t.selectFrom('item_catalog').select(['weight_g']).where('code', '=', inst.item_code).executeTakeFirstOrThrow();
      await this.k.inventory.checkCapacity(t, pc.id, BigInt(cat.weight_g));
      const moved = await this.k.inventory.moveQty(t, inst, 1, pc.id);
      const pid = await this.k.nextId('BTR', t);
      let containerId: string | null = null;
      const f = await t.insertInto('property_furniture').values({ public_id: pid, item_instance_id: moved, property_id: a.propertyId, owner_character_id: c.id, room: String(d.room || 'Nappali').slice(0, 40),
        pos_x: Number(d.x || 0), pos_y: Number(d.y || 0), pos_z: Number(d.z || 0), rot_deg: Number(d.rot || 0) }).returning(['id']).executeTakeFirstOrThrow();
      if (Number(def.capacity_g) > 0) {
        const cont = await t.insertInto('containers').values({ kind: 'FURNITURE', ref_id: f.id, capacity_g: def.capacity_g }).returning(['id']).executeTakeFirstOrThrow();
        containerId = cont.id; await t.updateTable('property_furniture').set({ container_id: containerId }).where('id', '=', f.id).execute();
      }
      await this.k.itemEvent(t, { key, kind: 'PLACE', code: inst.item_code, instanceId: inst.id, toInstanceId: moved, from: inst.container_id, to: pc.id, qty: 1, userId: u.id, charId: c.id });
      await t.insertInto('utility_meters').values({ property_id: a.propertyId }).onConflict((oc: any) => oc.column('property_id').doNothing()).execute();
      return { ok: true, replayed: false, furnitureId: pid, storage: !!containerId };
    });
  }
  /**
   * Bútor vásárlása házhozszállítással (állami / NPC bútorbolt): a nagy, nehéz bútor nem a karakter zsebébe, hanem közvetlenül az
   * ingatlan tárolójába kerül, és el is helyezzük. Fizetés a főkönyvön, a meglévő bolti árakkal; az ingatlan kapacitása érvényes.
   */
  async buyDelivered(u: AuthUser, d: { characterId: string; propertyId: string; itemCode: string; room?: string; payFrom?: 'CASH' | 'CHECKING'; idempotencyKey: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const key = `furn-buy:${c.id}:${d.idempotencyKey}`;
    return this.k.tx(async (t) => {
      await this.k.lock(t, key);
      if (await this.k.seenKey(t, key)) { const prev = await t.selectFrom('item_events').select(['to_instance_id']).where('idempotency_key', '=', key).executeTakeFirst(); const f = await t.selectFrom('property_furniture').select('public_id').where('item_instance_id', '=', prev.to_instance_id).executeTakeFirst(); return { ok: true, replayed: true, furnitureId: f?.public_id }; }
      const a = await this.access(t, c.id, d.propertyId);
      if (!a.canFurnish) throw forbidden('NO_FURNISH_RIGHT', 'Ebben az ingatlanban nem rendezhetsz be.');
      const it = await t.selectFrom('item_catalog as i').innerJoin('furniture_defs as f', 'f.item_code', 'i.code').selectAll('i').select(['f.capacity_g as fcap']).where('i.code', '=', d.itemCode).where('i.active', '=', true).where('i.sold_in_shops', '=', true).executeTakeFirst();
      if (!it) throw notFound('ITEM_NOT_FOUND', 'Ilyen bútor nem kapható.');
      const pc = await this.k.assets.container(t, 'PROPERTY', a.propertyId);
      await this.k.inventory.checkCapacity(t, pc.id, BigInt(it.weight_g));
      const e = await this.k.charge(t, { charId: c.id, amount: BigInt(it.base_price), type: 'PURCHASE', reason: `Bútorvásárlás házhozszállítással – ${it.name} (${a.publicId})`, key, actorUserId: u.id, from: d.payFrom, metadata: { item: it.code, property: a.publicId } });
      const r = await this.k.inventory.put(t, pc.id, it.code, 1, 100, { produced_at: new Date().toISOString() });
      const pid = await this.k.nextId('BTR', t);
      const f = await t.insertInto('property_furniture').values({ public_id: pid, item_instance_id: r.ids[0], property_id: a.propertyId, owner_character_id: c.id, room: String(d.room || 'Nappali').slice(0, 40) }).returning(['id']).executeTakeFirstOrThrow();
      if (Number(it.fcap) > 0) { const cont = await t.insertInto('containers').values({ kind: 'FURNITURE', ref_id: f.id, capacity_g: it.fcap }).returning(['id']).executeTakeFirstOrThrow(); await t.updateTable('property_furniture').set({ container_id: cont.id }).where('id', '=', f.id).execute(); }
      await this.k.itemEvent(t, { key, kind: 'SHOP_PURCHASE', code: it.code, toInstanceId: r.ids[0], to: pc.id, qty: 1, userId: u.id, charId: c.id, entryId: e?.id || null });
      await this.k.assets.trade(t, { kind: 'RETAIL', item: it.code, category: it.category, qty: 1, unitPrice: BigInt(it.base_price), ref: e?.id, buyer: c.public_id, seller: 'ALLAMI_BOLT' });
      await t.insertInto('utility_meters').values({ property_id: a.propertyId }).onConflict((oc: any) => oc.column('property_id').doNothing()).execute();
      return { ok: true, replayed: false, furnitureId: pid, paid: String(it.base_price) };
    });
  }
  async move(u: AuthUser, furnId: string, d: { characterId: string; room?: string; x?: number; y?: number; z?: number; rot?: number }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const f = await this.furn(t, furnId);
      const a = await this.access(t, c.id, f.property_id);
      if (!a.canFurnish) throw forbidden('NO_FURNISH_RIGHT', 'Nem rendezhetsz át.');
      await t.updateTable('property_furniture').set({ room: d.room ? String(d.room).slice(0, 40) : f.room, pos_x: d.x ?? f.pos_x, pos_y: d.y ?? f.pos_y, pos_z: d.z ?? f.pos_z, rot_deg: d.rot ?? f.rot_deg }).where('id', '=', f.id).execute();
      return { ok: true };
    });
  }
  /** Bútor felszedése: csak a bútor tulajdonosa (vagy az ingatlan tulajdonosa, aki ekkor a bútort a tulajdonosnak adja vissza); a tárolónak üresnek kell lennie. */
  async unplace(u: AuthUser, furnId: string, d: { characterId: string; idempotencyKey: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const key = `furn-unplace:${c.id}:${d.idempotencyKey}`;
    return this.k.tx(async (t) => {
      await this.k.lock(t, key);
      if (await this.k.seenKey(t, key)) return { ok: true, replayed: true };
      const f = await this.furn(t, furnId, true);
      const a = await this.access(t, c.id, f.property_id).catch(() => null);
      if (f.owner_character_id !== c.id && a?.role !== 'OWNER') throw forbidden('NOT_FURNITURE_OWNER', 'Ez a bútor nem a tiéd.');
      if (f.container_id) {
        const n = await t.selectFrom('item_instances').select('id').where('container_id', '=', f.container_id).executeTakeFirst();
        if (n) throw conflict('STORAGE_NOT_EMPTY', 'Előbb ürítsd ki a tárolót.');
      }
      const inst = await t.selectFrom('item_instances').selectAll().where('id', '=', f.item_instance_id).forUpdate().executeTakeFirstOrThrow();
      const to = await this.k.charContainer(t, f.owner_character_id);
      await t.deleteFrom('property_furniture').where('id', '=', f.id).execute();
      if (f.container_id) await t.deleteFrom('containers').where('id', '=', f.container_id).execute();
      const moved = await this.k.inventory.moveQty(t, inst, 1, to.id);
      await this.k.itemEvent(t, { key, kind: 'UNPLACE', code: inst.item_code, instanceId: inst.id, toInstanceId: moved, from: inst.container_id, to: to.id, qty: 1, userId: u.id, charId: c.id });
      return { ok: true, replayed: false, returnedTo: f.owner_character_id === c.id ? 'te' : 'a bútor tulajdonosa' };
    });
  }
  private async furn(t: any, ref: string, lock = false) {
    let q = t.selectFrom('property_furniture').selectAll().where((eb: any) => eb.or([eb('public_id', '=', String(ref || '').toUpperCase()), eb(sql`id::text`, '=', String(ref || ''))]));
    if (lock) q = q.forUpdate();
    const f = await q.executeTakeFirst();
    if (!f) throw notFound('FURNITURE_NOT_FOUND', 'Nincs ilyen bútor.');
    return f;
  }

  /** Tárolóbútor tartalma. Széf: csak tulajdonos / társtulajdonos / széfjoggal rendelkező kulcsos. */
  async storageView(u: AuthUser, furnId: string, cid: string) {
    const c = await this.k.myChar(u, cid);
    return this.k.tx(async (t) => {
      const { f, def } = await this.storageAccess(t, c.id, furnId);
      const items = await t.selectFrom('item_instances as i').innerJoin('item_catalog as c', 'c.code', 'i.item_code').leftJoin('consumables as x', 'x.item_code', 'i.item_code')
        .select(['i.id', 'i.serial', 'i.item_code', 'i.quantity', 'i.condition_pct', 'i.metadata', 'i.created_at', 'c.name', 'c.category', 'x.spoil_hours', 'x.fridge_factor'])
        .where('i.container_id', '=', f.container_id).orderBy('c.name').execute();
      return { furniture: f.public_id, function: def.function, items: items.map((i: any) => ({ id: i.id, code: i.item_code, name: i.name, quantity: i.quantity, conditionPct: i.condition_pct,
        freshness: i.spoil_hours ? this.freshness(i) : null })) };
    });
  }
  freshness(i: any) {
    const age = foodAgeHours(i, Number(i.fridge_factor || 3));
    const left = Number(i.spoil_hours) - age;
    return { ageHours: r2(age), hoursLeft: r2(Math.max(0, left)), spoiled: left <= 0, inFridge: !!i.metadata?.fridge_since };
  }
  private async storageAccess(t: any, charId: string, furnId: string) {
    const f = await this.furn(t, furnId);
    if (!f.container_id) throw bad('NOT_STORAGE', 'Ez a bútor nem tároló.');
    const a = await this.access(t, charId, f.property_id);
    const def = await t.selectFrom('item_instances as i').innerJoin('furniture_defs as d', 'd.item_code', 'i.item_code').select(['d.function', 'd.item_code']).where('i.id', '=', f.item_instance_id).executeTakeFirstOrThrow();
    if (def.function === 'SAFE' ? !a.canSafe : !a.canStorage) throw forbidden(def.function === 'SAFE' ? 'NO_SAFE_ACCESS' : 'NO_STORAGE_ACCESS', def.function === 'SAFE' ? 'A széfhez nincs jogosultságod.' : 'A tárolókhoz nincs jogosultságod.');
    return { f, def, a };
  }
  /** Tárgy berakása / kivétele (zseb ↔ bútor). Hűtőben a romlás lelassul. */
  async storageMove(u: AuthUser, furnId: string, d: { characterId: string; instanceId: string; quantity: number; direction: 'IN' | 'OUT'; idempotencyKey: string }) {
    const c = await this.k.myChar(u, d.characterId);
    if (!Number.isInteger(d.quantity) || d.quantity < 1) throw bad('BAD_QTY', 'Érvénytelen darabszám.');
    const key = `furn-store:${c.id}:${d.idempotencyKey}`;
    return this.k.tx(async (t) => {
      await this.k.lock(t, key);
      if (await this.k.seenKey(t, key)) return { ok: true, replayed: true };
      const { f, def } = await this.storageAccess(t, c.id, furnId);
      const pocket = await this.k.charContainer(t, c.id);
      const from = d.direction === 'IN' ? pocket.id : f.container_id, to = d.direction === 'IN' ? f.container_id : pocket.id;
      const inst = await t.selectFrom('item_instances').selectAll().where('id', '=', d.instanceId).where('container_id', '=', from).forUpdate().executeTakeFirst();
      if (!inst) throw notFound('ITEM_NOT_FOUND', 'Nincs ilyen tárgy a forrásban.');
      if (d.direction === 'IN') {
        if (def.function === 'FRIDGE' && !(await t.selectFrom('consumables').select('item_code').where('item_code', '=', inst.item_code).executeTakeFirst())) throw bad('FRIDGE_FOOD_ONLY', 'A hűtőbe csak étel, ital vagy alapanyag tehető.');
        if (def.function === 'WARDROBE' && !(await t.selectFrom('clothing_defs').select('item_code').where('item_code', '=', inst.item_code).executeTakeFirst())) throw bad('WARDROBE_CLOTHES_ONLY', 'A ruhásszekrénybe csak ruha tehető.');
        if (await t.selectFrom('character_outfit').select('slot').where('item_instance_id', '=', inst.id).executeTakeFirst()) throw conflict('EQUIPPED', 'Előbb vedd le a ruhadarabot.');
      }
      const cat = await t.selectFrom('item_catalog').select(['weight_g']).where('code', '=', inst.item_code).executeTakeFirstOrThrow();
      await this.k.inventory.checkCapacity(t, to, BigInt(cat.weight_g) * BigInt(d.quantity));
      // hűtés nyilvántartása a metaadatban (a romlási idő számításához)
      const cons = await t.selectFrom('consumables').select(['fridge_factor', 'spoil_hours']).where('item_code', '=', inst.item_code).executeTakeFirst();
      const meta: any = { ...(inst.metadata || {}), produced_at: inst.metadata?.produced_at || inst.created_at };
      if (cons?.spoil_hours) {
        if (meta.fridge_since) { meta.fridge_credit_h = Number(meta.fridge_credit_h || 0) + ((Date.now() - new Date(meta.fridge_since).getTime()) / 3600e3) * (1 - 1 / Number(cons.fridge_factor)); delete meta.fridge_since; }
        if (d.direction === 'IN' && def.function === 'FRIDGE') meta.fridge_since = new Date().toISOString();
      }
      await t.updateTable('item_instances').set({ metadata: JSON.stringify(meta) }).where('id', '=', inst.id).execute();
      const moved = await this.k.inventory.moveQty(t, { ...inst, metadata: meta }, d.quantity, to);
      await this.k.itemEvent(t, { key, kind: 'MOVE', code: inst.item_code, instanceId: inst.id, toInstanceId: moved, from, to, qty: d.quantity, userId: u.id, charId: c.id });
      return { ok: true, replayed: false };
    });
  }

  // ---------- kulcsok, vendégjogosultság, lakótársak ----------
  async grantKey(u: AuthUser, d: { characterId: string; propertyId: string; target: string; role: 'RESIDENT' | 'GUEST'; storage?: boolean; safe?: boolean; furnish?: boolean; hours?: number }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const a = await this.access(t, c.id, d.propertyId);
      if (!['OWNER', 'CO_OWNER'].includes(a.role)) throw forbidden('NOT_OWNER', 'Kulcsot csak a tulajdonos adhat.');
      const tg = await this.k.activeChar(d.target, t);
      if (tg.id === c.id) throw bad('SELF', 'Magadnak nem adhatsz kulcsot.');
      if (!['RESIDENT', 'GUEST'].includes(d.role)) throw bad('BAD_ROLE', 'Szerep: RESIDENT (lakótárs) vagy GUEST (vendég).');
      if (d.safe && a.role !== 'OWNER') throw forbidden('NOT_OWNER', 'Széfjogot csak a tulajdonos adhat.');
      await t.updateTable('property_keys').set({ revoked_at: new Date() }).where('property_id', '=', a.propertyId).where('character_id', '=', tg.id).where('revoked_at', 'is', null).execute();
      const expires = d.role === 'GUEST' ? new Date(Date.now() + Math.min(Math.max(1, Number(d.hours || 24)), 24 * 30) * 3600e3) : (d.hours ? new Date(Date.now() + Number(d.hours) * 3600e3) : null);
      const r = await t.insertInto('property_keys').values({ property_id: a.propertyId, character_id: tg.id, role: d.role, can_storage: !!d.storage, can_safe: !!d.safe && d.role === 'RESIDENT', can_furnish: !!d.furnish && d.role === 'RESIDENT',
        granted_by_character_id: c.id, expires_at: expires }).returning(['id']).executeTakeFirstOrThrow();
      await this.k.log('life.housing.key_grant', u.id, 'property', a.publicId, { to: tg.public_id, role: d.role, storage: !!d.storage, safe: !!d.safe, expires }, t);
      await this.k.notifyChar(tg.id, { kind: 'PROPERTY_KEY', title: `Kulcsot kaptál: ${a.publicId}`, body: d.role === 'GUEST' ? 'Vendégként léphetsz be.' : 'Lakótársként léphetsz be.', link: '#lakas' });
      return { ok: true, keyId: r.id, expiresAt: expires };
    });
  }
  async revokeKey(u: AuthUser, keyId: string, d: { characterId: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const key = await t.selectFrom('property_keys').selectAll().where('id', '=', keyId).where('revoked_at', 'is', null).executeTakeFirst();
      if (!key) throw notFound('KEY_NOT_FOUND', 'Nincs ilyen érvényes kulcs.');
      const a = key.character_id === c.id ? null : await this.access(t, c.id, key.property_id);
      if (a && !['OWNER', 'CO_OWNER'].includes(a.role)) throw forbidden('NOT_OWNER', 'Kulcsot csak a tulajdonos vonhat vissza.');
      await t.updateTable('property_keys').set({ revoked_at: new Date() }).where('id', '=', keyId).execute();
      await this.k.log('life.housing.key_revoke', u.id, 'property', key.property_id, { keyId }, t);
      return { ok: true };
    });
  }

  // ---------- fogyasztás, karbantartás ----------
  /** Közüzemi mérő: készenléti fogyasztás (valós idő) + használat. */
  async accrue(t: any, propertyId: string, add?: { kwh?: number; waterL?: number }) {
    await t.insertInto('utility_meters').values({ property_id: propertyId }).onConflict((oc: any) => oc.column('property_id').doNothing()).execute();
    const m = await t.selectFrom('utility_meters').selectAll().where('property_id', '=', propertyId).forUpdate().executeTakeFirstOrThrow();
    const hours = Math.max(0, (Date.now() - new Date(m.last_calc_at).getTime()) / 3600e3);
    const w = (await sql<any>`SELECT COALESCE(sum(d.power_w),0)::int w FROM property_furniture f JOIN item_instances i ON i.id = f.item_instance_id JOIN furniture_defs d ON d.item_code = i.item_code WHERE f.property_id = ${propertyId} AND i.condition_pct >= 10`.execute(t)).rows[0].w;
    const kwh = Number(m.kwh) + (w * hours) / 1000 + Number(add?.kwh || 0);
    const water = Number(m.water_l) + Number(add?.waterL || 0);
    await t.updateTable('utility_meters').set({ kwh: kwh.toFixed(3), water_l: water.toFixed(1), last_calc_at: new Date() }).where('property_id', '=', propertyId).execute();
    return { kwh, waterL: water };
  }
  /** Bútor használata (ágy, zuhany, konyha…) – kopás és fogyasztás. Interakciók hívják. */
  async useFurniture(t: any, charId: string, propertyRef: string, fn: string) {
    const a = await this.access(t, charId, propertyRef);
    const f = await t.selectFrom('property_furniture as f').innerJoin('item_instances as i', 'i.id', 'f.item_instance_id').innerJoin('furniture_defs as d', 'd.item_code', 'i.item_code')
      .select(['f.id', 'f.public_id', 'i.id as inst', 'i.condition_pct', 'd.function', 'd.wear_per_use', 'd.kwh_per_use', 'd.water_l_per_use', 'd.comfort'])
      .where('f.property_id', '=', a.propertyId).where('d.function', '=', fn).orderBy('i.condition_pct', 'desc').forUpdate().executeTakeFirst();
    if (!f) throw bad('NO_FURNITURE', `Ebben az ingatlanban nincs ilyen berendezés (${fn}).`);
    if (f.condition_pct < 10) throw conflict('BROKEN', 'A berendezés elromlott – javíttasd meg.');
    await t.updateTable('item_instances').set({ condition_pct: Math.max(0, f.condition_pct - f.wear_per_use), updated_at: new Date() }).where('id', '=', f.inst).execute();
    await t.updateTable('property_furniture').set({ uses: sql`uses + 1`, last_used_at: new Date() }).where('id', '=', f.id).execute();
    await this.accrue(t, a.propertyId, { kwh: Number(f.kwh_per_use), waterL: f.water_l_per_use });
    return { furniture: f.public_id, comfort: f.comfort, access: a };
  }
  async repair(u: AuthUser, furnId: string, d: { characterId: string; idempotencyKey: string; payFrom?: 'CASH' | 'CHECKING' }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const f = await this.furn(t, furnId, true);
      const a = await this.access(t, c.id, f.property_id);
      if (!a.canFurnish && f.owner_character_id !== c.id) throw forbidden('NO_FURNISH_RIGHT', 'Nem javíttathatod.');
      const i = await t.selectFrom('item_instances as i').innerJoin('item_catalog as c', 'c.code', 'i.item_code').select(['i.id', 'i.condition_pct', 'c.base_price', 'c.name']).where('i.id', '=', f.item_instance_id).forUpdate().executeTakeFirstOrThrow();
      if (i.condition_pct >= 100) throw bad('NO_REPAIR_NEEDED', 'A berendezés hibátlan.');
      const cost = (BigInt(i.base_price) * BigInt(await this.k.int('furniture_repair_cost_pct')) * BigInt(100 - i.condition_pct)) / 10000n;
      const e = await this.k.charge(t, { charId: c.id, amount: cost, type: 'FEE', reason: `Bútorjavítás – ${i.name} (${f.public_id})`, key: `furn-repair:${f.id}:${d.idempotencyKey}`, actorUserId: u.id, from: d.payFrom });
      if (e?.replayed) return { ok: true, replayed: true };
      await t.updateTable('item_instances').set({ condition_pct: 100, updated_at: new Date() }).where('id', '=', i.id).execute();
      await t.insertInto('maintenance_log').values({ property_id: f.property_id, furniture_id: f.id, kind: 'REPAIR', cost: cost.toString(), entry_id: e?.id || null, by_character_id: c.id }).execute();
      return { ok: true, replayed: false, cost: cost.toString() };
    });
  }
  /** Havi közüzemi számla (csak ha a tulajdonos bekapcsolta; alap: ki). A tulajdonost terheli. */
  async billUtilities(period: string) {
    if (!(await this.k.int('utility_billing_enabled'))) return { billed: 0, enabled: false };
    const kwhP = BigInt(await this.k.int('utility_kwh_price')), waterP = BigInt(await this.k.int('utility_water_price_kobmeter'));
    const props = await this.db.selectFrom('utility_meters as m').innerJoin('properties as p', 'p.id', 'm.property_id').select(['p.id', 'p.public_id', 'p.owner_character_id']).where('p.owner_character_id', 'is not', null).execute();
    let n = 0;
    for (const p of props) {
      await this.k.tx(async (t) => {
        const m = await this.accrue(t, p.id);
        const row = await t.selectFrom('utility_meters').selectAll().where('property_id', '=', p.id).executeTakeFirstOrThrow();
        const kwh = m.kwh - Number(row.billed_kwh), water = (m.waterL - Number(row.billed_water_l)) / 1000;
        const amount = BigInt(Math.round(kwh * Number(kwhP) + water * Number(waterP)));
        if (amount <= 0n) return;
        try {
          const e = await this.k.charge(t, { charId: p.owner_character_id, amount, type: 'UTILITY', reason: `Közüzemi számla ${period} – ${p.public_id} (${kwh.toFixed(1)} kWh, ${water.toFixed(2)} m³)`, key: `utility:${p.id}:${period}`, from: 'CHECKING' });
          await t.updateTable('utility_meters').set({ billed_kwh: m.kwh.toFixed(3), billed_water_l: m.waterL.toFixed(1) }).where('property_id', '=', p.id).execute();
          await t.insertInto('maintenance_log').values({ property_id: p.id, kind: 'UTILITY_BILL', cost: amount.toString(), entry_id: e?.id || null, note: period }).execute();
          n++;
        } catch { /* fedezethiány: a következő számlázáskor újra próbáljuk */ }
      });
    }
    return { billed: n, enabled: true };
  }
}
