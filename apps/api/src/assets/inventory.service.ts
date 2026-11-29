import { randomUUID } from 'crypto';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AssetsCore, T } from './core.service';
import { LedgerService } from '../economy/ledger.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

const CONTAINER_HU: Record<string, string> = { CHARACTER: 'Karakter (zseb, táska)', PROPERTY: 'Ingatlan tároló', VEHICLE: 'Csomagtartó' };

/**
 * Inventory: egyedi tárgypéldányok tárolókban.
 *  - Halmozható tárgy: egy példány több darabbal (quantity), max_stack-ig.
 *  - Nem halmozható tárgy: minden darab külön példány (quantity = 1), egyedi sorozatszámmal.
 * Duplikáció elleni védelem: minden mozgatás egy tranzakcióban, a forráspéldány sorzárolásával; a darabszám soha nem lehet negatív (CHECK);
 * az idempotencia-kulcs (item_events.idempotency_key UNIQUE) kizárja a kétszer elküldött kérés kétszeri végrehajtását.
 */
@Injectable()
export class InventoryService {
  constructor(private core: AssetsCore, private ledger: LedgerService) {}
  private get db() { return this.core.db; }

  catalog(shopOnly = false) {
    let q = this.db.selectFrom('item_catalog').selectAll().where('active', '=', true).orderBy('category').orderBy('name');
    if (shopOnly) q = q.where('sold_in_shops', '=', true);
    return q.execute().then((r) => r.map((i) => ({ code: i.code, name: i.name, category: i.category, weightKg: i.weight_g / 1000, stackable: i.stackable, maxStack: i.max_stack, price: i.base_price, soldInShops: i.sold_in_shops })));
  }

  async view(u: AuthUser, cid: string) {
    const c = await this.core.myChar(u, cid);
    const refs = await this.core.accessibleContainerRefs(c.id);
    const containers = await this.core.dbs.tx(async (t) => { const out = []; for (const r of refs) out.push(await this.core.container(t, r.kind, r.ref)); return out; });
    const ids = containers.map((x) => x.id);
    const items = ids.length ? await this.db.selectFrom('item_instances as i').innerJoin('item_catalog as c', 'c.code', 'i.item_code')
      .leftJoin('market_listings as ml', (j) => j.onRef('ml.asset_id', '=', 'i.id').on('ml.asset_type', '=', 'ITEM').on('ml.status', '=', 'ACTIVE'))
      .select(['i.id', 'i.serial', 'i.item_code', 'i.container_id', 'i.quantity', 'i.condition_pct', 'i.created_at', 'c.name', 'c.category', 'c.weight_g', 'c.stackable', 'c.base_price', 'ml.public_id as listing_id', 'ml.quantity as listed_qty'])
      .where('i.container_id', 'in', ids).orderBy('c.category').orderBy('c.name').execute() : [];
    const labels = new Map<string, string>();
    for (const x of containers) {
      if (x.kind === 'CHARACTER') labels.set(x.id, CONTAINER_HU.CHARACTER);
      else if (x.kind === 'PROPERTY') { const p = await this.db.selectFrom('properties as p').innerJoin('map_locations as l', 'l.id', 'p.location_id').select(['p.public_id', 'l.name']).where('p.id', '=', x.ref_id).executeTakeFirst(); labels.set(x.id, `${p?.name} (${p?.public_id})`); }
      else { const v = await this.db.selectFrom('vehicles').select('plate').where('id', '=', x.ref_id).executeTakeFirst(); labels.set(x.id, `Csomagtartó – ${v?.plate}`); }
    }
    return {
      containers: containers.map((x) => {
        const its = items.filter((i) => i.container_id === x.id);
        const w = its.reduce((s, i) => s + i.quantity * i.weight_g, 0);
        return { id: x.id, kind: x.kind, name: labels.get(x.id), capacityKg: Number(x.capacity_g) / 1000, usedKg: w / 1000 };
      }),
      items: items.map((i) => ({ id: i.id, serial: i.serial, code: i.item_code, name: i.name, category: i.category, quantity: i.quantity, conditionPct: i.condition_pct, weightKg: (i.weight_g * i.quantity) / 1000,
        unitPrice: i.base_price, stackable: i.stackable, containerId: i.container_id, listingId: i.listing_id || null, listedQty: i.listed_qty || 0, acquiredAt: i.created_at })),
    };
  }

  /** Tárgy elhelyezése tárolóba (halmozás a meglévő teljes állapotú készletre). A kapacitást a hívó ellenőrzi. */
  async put(t: T, containerId: string, code: string, qty: number, condition = 100, meta: any = {}, known?: { stackable: boolean; max_stack: number }) {
    const it: any = known ? { code, ...known } : await t.selectFrom('item_catalog').selectAll().where('code', '=', code).executeTakeFirstOrThrow();
    const created: string[] = [];
    if (it.stackable) {
      let left = qty;
      const stacks = await t.selectFrom('item_instances').select(['id', 'quantity', 'metadata', 'created_at']).where('container_id', '=', containerId).where('item_code', '=', code).where('condition_pct', '=', condition)
        .where('quantity', '<', it.max_stack).orderBy('created_at').forUpdate().execute();
      // CORE 6.0: romlandó tárgy összevonásakor a RÉGEBBI gyártási idő marad (áthelyezéssel nem lehet „felfrissíteni”)
      const older = (s: any) => { const a = new Date(s.metadata?.produced_at || s.created_at).getTime(); const b = meta?.produced_at ? new Date(meta.produced_at).getTime() : Infinity; return b < a ? { ...(s.metadata || {}), produced_at: meta.produced_at } : null; };
      for (const s of stacks) { if (!left) break; const add = Math.min(left, it.max_stack - s.quantity); const om = older(s); await t.updateTable('item_instances').set({ quantity: s.quantity + add, updated_at: new Date(), ...(om ? { metadata: JSON.stringify(om) } : {}) }).where('id', '=', s.id).execute(); left -= add; created.push(s.id); }
      while (left > 0) { const q = Math.min(left, it.max_stack); const r = await t.insertInto('item_instances').values({ serial: this.core.serial(), item_code: code, container_id: containerId, quantity: q, condition_pct: condition, metadata: JSON.stringify(meta) }).returning('id').executeTakeFirstOrThrow(); created.push(r.id); left -= q; }
    } else {
      for (let i = 0; i < qty; i++) { const r = await t.insertInto('item_instances').values({ serial: this.core.serial(), item_code: code, container_id: containerId, quantity: 1, condition_pct: condition, metadata: JSON.stringify(meta) }).returning('id').executeTakeFirstOrThrow(); created.push(r.id); }
    }
    return { item: it, ids: created };
  }
  async checkCapacity(t: T, containerId: string, addWeightG: bigint) {
    const c = await t.selectFrom('containers').select(['capacity_g', 'kind']).where('id', '=', containerId).executeTakeFirstOrThrow();
    // a tároló sorát zároljuk, hogy két párhuzamos betétel se lépje túl a kapacitást
    await sql`SELECT id FROM containers WHERE id=${containerId} FOR UPDATE`.execute(t);
    const used = await this.core.containerWeight(t, containerId);
    if (used + addWeightG > BigInt(c.capacity_g)) throw bad('CAPACITY', `Nem fér el: ${(Number(used + addWeightG) / 1000).toFixed(1)} / ${(Number(c.capacity_g) / 1000).toFixed(1)} kg.`);
  }

  /** Vásárlás boltban (állami/NPC bolt): ár a katalógusból, fizetés készpénzből vagy kártyával. */
  async shopBuy(u: AuthUser, d: { characterId: string; itemCode: string; quantity: number; payFrom?: 'CASH' | 'CHECKING'; idempotencyKey: string }) {
    const c = await this.core.myChar(u, d.characterId);
    if (!Number.isInteger(d.quantity) || d.quantity < 1 || d.quantity > 100) throw bad('BAD_QTY', 'A darabszám 1 és 100 között lehet.');
    const key = `shop:${c.id}:${d.idempotencyKey}`;
    return this.core.dbs.tx(async (t) => {
      await this.core.keyLock(t, key);
      const prev = await t.selectFrom('item_events').select(['id']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true };
      const it = await t.selectFrom('item_catalog').selectAll().where('code', '=', d.itemCode).where('active', '=', true).where('sold_in_shops', '=', true).executeTakeFirst();
      if (!it) throw notFound('ITEM_NOT_FOUND', 'Ilyen tárgy nem kapható a boltban.');
      const cont = await this.core.container(t, 'CHARACTER', c.id);
      await this.checkCapacity(t, cont.id, BigInt(it.weight_g) * BigInt(d.quantity));
      const price = BigInt(it.base_price) * BigInt(d.quantity);
      const acc = await this.core.account(t, c.id, d.payFrom === 'CHECKING' ? 'CHECKING' : 'CASH'); const tre = await this.core.sys('TREASURY', t);
      // CORE 6.1: előbb a csak a vevőt érintő írások (tárgy, tárgyesemény, ügyletnapló) előre generált tétel-azonosítóval (halasztott FK),
      // a főkönyvi könyvelés UTOLSÓKÉNT – így a globális lánczár csak a könyveléstől a commitig él.
      const entryId = randomUUID();
      const r = await this.put(t, cont.id, it.code, d.quantity);
      await t.insertInto('item_events').values({ idempotency_key: key, kind: 'SHOP_PURCHASE', item_code: it.code, to_instance_id: r.ids[0], to_container: cont.id, quantity: d.quantity, actor_user_id: u.id, actor_character_id: c.id, entry_id: entryId }).execute();
      await this.core.trade(t, { kind: 'RETAIL', item: it.code, category: it.category, qty: d.quantity, unitPrice: BigInt(it.base_price), ref: entryId, buyer: c.public_id, seller: 'ALLAMI_BOLT' });
      const e = await this.ledger.post({ id: entryId, idempotencyKey: key, type: 'PURCHASE', reason: `Bolti vásárlás – ${d.quantity} × ${it.name}`, actorUserId: u.id, actorCharacterId: c.id,
        metadata: { item: it.code, qty: d.quantity }, lines: [{ accountId: acc.id, amount: -price }, { accountId: tre.id, amount: price }] }, t);
      if (e.replayed) throw conflict('IDEMPOTENCY_RACE', 'Ez a vásárlás már rögzítve van.');
      return { ok: true, replayed: false, paid: price.toString() };
    });
  }

  /** Belső mozgatás saját tárolók között, vagy átadás másik állampolgárnak (to = NB-azonosító). */
  async transfer(u: AuthUser, d: { characterId: string; instanceId: string; quantity: number; toContainerId?: string; to?: string; idempotencyKey: string }) {
    const c = await this.core.myChar(u, d.characterId);
    if (!Number.isInteger(d.quantity) || d.quantity < 1) throw bad('BAD_QTY', 'Érvénytelen darabszám.');
    if (!!d.toContainerId === !!d.to) throw bad('TARGET', 'Adj meg egy cél tárolót VAGY egy címzettet.');
    const key = `item:${c.id}:${d.idempotencyKey}`;
    return this.core.dbs.tx(async (t) => {
      await this.core.keyLock(t, key);
      if (await t.selectFrom('item_events').select('id').where('idempotency_key', '=', key).executeTakeFirst()) return { ok: true, replayed: true };
      const inst = await t.selectFrom('item_instances').selectAll().where('id', '=', d.instanceId).forUpdate().executeTakeFirst();
      if (!inst || !(await this.core.canUseContainer(c.id, inst.container_id, t))) throw notFound('ITEM_NOT_FOUND', 'Nincs ilyen tárgyad.');
      const listed = await t.selectFrom('market_listings').select(['quantity']).where('asset_type', '=', 'ITEM').where('asset_id', '=', inst.id).where('status', '=', 'ACTIVE').executeTakeFirst();
      const free = inst.quantity - (listed?.quantity || 0);
      if (d.quantity > free) throw bad(listed ? 'LISTED' : 'NOT_ENOUGH', listed ? 'A tárgy egy része meg van hirdetve a piactéren.' : `Csak ${inst.quantity} db van belőle.`);
      let toContainer: string; let toChar: { id: string; public_id: string; fullName: string } | null = null;
      if (d.to) {
        toChar = await this.core.charByPublic(d.to, t);
        if (toChar.id === c.id) throw bad('SELF', 'Saját magadnak nem adhatod át – használd az áthelyezést.');
        toContainer = (await this.core.container(t, 'CHARACTER', toChar.id)).id;
      } else {
        const tc = await this.core.canUseContainer(c.id, d.toContainerId!, t);
        if (!tc) throw forbidden('NO_ACCESS', 'Ehhez a tárolóhoz nincs hozzáférésed.');
        toContainer = tc.id;
      }
      if (toContainer === inst.container_id) throw bad('SAME_CONTAINER', 'A tárgy már ott van.');
      const cat = await t.selectFrom('item_catalog').select(['weight_g']).where('code', '=', inst.item_code).executeTakeFirstOrThrow();
      await this.checkCapacity(t, toContainer, BigInt(cat.weight_g) * BigInt(d.quantity));
      const moved = await this.moveQty(t, inst, d.quantity, toContainer);
      await t.insertInto('item_events').values({ idempotency_key: key, kind: d.to ? 'GIVE' : 'MOVE', item_code: inst.item_code, instance_id: inst.id, to_instance_id: moved, from_container: inst.container_id,
        to_container: toContainer, quantity: d.quantity, actor_user_id: u.id, actor_character_id: c.id }).execute();
      return { ok: true, replayed: false, to: toChar ? `${toChar.fullName} (${toChar.public_id})` : null };
    });
  }

  /** Darabszám áthelyezése: teljes példány esetén a példány költözik (sorozatszám megmarad), részleges esetén szétválik. */
  async moveQty(t: T, inst: { id: string; item_code: string; quantity: number; condition_pct: number; container_id: string }, qty: number, toContainer: string): Promise<string> {
    const it = await t.selectFrom('item_catalog').select(['stackable']).where('code', '=', inst.item_code).executeTakeFirstOrThrow();
    if (qty === inst.quantity && !it.stackable) {
      await t.updateTable('item_instances').set({ container_id: toContainer, updated_at: new Date() }).where('id', '=', inst.id).execute();
      return inst.id;
    }
    if (qty === inst.quantity) await t.deleteFrom('item_instances').where('id', '=', inst.id).execute();
    else await t.updateTable('item_instances').set({ quantity: inst.quantity - qty, updated_at: new Date() }).where('id', '=', inst.id).where('quantity', '>=', qty).execute();
    // CORE 6.0: a gyártási/vásárlási idő (szavatosság) és az egyéb metaadat öröklődik a szétválasztott példányra
    const src: any = inst; const meta = { ...(src.metadata || {}), produced_at: src.metadata?.produced_at || src.created_at || new Date() };
    const r = await this.put(t, toContainer, inst.item_code, qty, inst.condition_pct, meta);
    return r.ids[0];
  }

  async history(u: AuthUser, cid: string) {
    const c = await this.core.myChar(u, cid);
    const conts = await this.db.selectFrom('containers').select('id').where((eb) => eb.or([
      eb.and([eb('kind', '=', 'CHARACTER'), eb('ref_id', '=', c.id)]),
      eb('ref_id', 'in', this.db.selectFrom('properties').select('id').where('owner_character_id', '=', c.id)),
      eb('ref_id', 'in', this.db.selectFrom('vehicles').select('id').where('owner_character_id', '=', c.id)),
    ])).execute();
    const ids = conts.map((x) => x.id);
    if (!ids.length) return { items: [] };
    const ev = await this.db.selectFrom('item_events as e').innerJoin('item_catalog as c', 'c.code', 'e.item_code').leftJoin('characters as a', 'a.id', 'e.actor_character_id')
      .select(['e.id', 'e.kind', 'e.quantity', 'e.created_at', 'c.name', 'e.from_container', 'e.to_container', 'a.public_id as actor'])
      .where((eb) => eb.or([eb('e.from_container', 'in', ids), eb('e.to_container', 'in', ids)])).orderBy('e.id', 'desc').limit(100).execute();
    return { items: ev.map((e) => ({ id: e.id, kind: e.kind, name: e.name, quantity: e.quantity, at: e.created_at, direction: ids.includes(e.to_container!) && !ids.includes(e.from_container!) ? 'IN' : ids.includes(e.from_container!) && !ids.includes(e.to_container!) ? 'OUT' : 'INTERNAL', actor: e.actor })) };
  }

  /** Csak a piactéri adásvétel használja (a MarketService tranzakciójában). */
  async lockInstance(t: T, id: string) {
    const i = await t.selectFrom('item_instances').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
    if (!i) throw conflict('ITEM_GONE', 'A meghirdetett tárgy már nem létezik.');
    return i;
  }
}
