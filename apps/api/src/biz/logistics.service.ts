import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BizCore, T } from './core';
import { BusinessService } from './business.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/**
 * Szállítmányozás. Életút: OPEN (fuvarbörze) → ACCEPTED (fuvarozó cég elvállalta) → IN_TRANSIT (felrakodva: a készlet lekerül a feladó raktárából)
 * → DELIVERED (lerakodva, sérülés rögzítve) → RECEIVED (a címzett átvette: készlet a címzett raktárába, áruérték a feladónak, fuvardíj a fuvarozónak).
 * A fuvardíj a megrendeléskor letétbe (escrow) kerül; meghiúsuláskor visszajár, az áru visszakerül.
 * Minden lépés egy adatbázis-tranzakció, a szállítmány sorát zárolva.
 */
@Injectable()
export class LogisticsService {
  constructor(private k: BizCore, private biz: BusinessService) {}
  private get db() { return this.k.db; }

  async lockShip(t: T, id: string) {
    const s = await t.selectFrom('shipments').selectAll().where((eb) => eb.or([eb(sql`id::text`, '=', id), eb('public_id', '=', id.toUpperCase())])).forUpdate().executeTakeFirst();
    if (!s) throw notFound('SHIPMENT_NOT_FOUND', 'Nincs ilyen szállítmány.');
    return s;
  }
  private ev(t: T, id: string, status: string, note: string | null, actor: string | null, source = 'WEB') {
    return t.insertInto('shipment_events').values({ shipment_id: id, status, note, actor_user_id: actor, source }).execute();
  }

  /** Fuvarmegbízás (szállítólevéllel). A címzett lehet ugyanaz a cég (belső áttárolás) vagy más cég (ekkor goodsValue a vételár). */
  async create(u: AuthUser, bid: string, d: { characterId: string; fromSiteId: string; toSiteId: string; items: { item: string; qty: number }[]; fee: string; goodsValue?: string; deadlineHours: number; carrierBusinessId?: string; idempotencyKey: string }) {
    if (!d.items?.length || d.items.length > 20) throw bad('BAD_ITEMS', '1–20 tételt adj meg.');
    if (!(d.deadlineHours >= 1 && d.deadlineHours <= 720)) throw bad('BAD_DEADLINE', 'A határidő 1–720 óra.');
    const fee = BigInt(d.fee), goods = BigInt(d.goodsValue || '0');
    const minFee = await this.k.settings.big('shipment_min_fee');
    if (fee < minFee) throw bad('FEE_TOO_LOW', `A minimális fuvardíj ${minFee} NFt.`);
    return this.k.dbs.tx(async (t) => {
      const { b } = await this.k.managed(u, d.characterId, bid, t);
      const key = `ship:${b.id}:${d.idempotencyKey}`;
      await this.k.keyLock(t, key);
      const prev = await t.selectFrom('journal_entries').select('metadata').where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, publicId: prev.metadata?.shipment };
      const from = await this.k.site(d.fromSiteId, t), to = await this.k.site(d.toSiteId, t);
      if (from.business_id !== b.id) throw forbidden('NOT_OUR_SITE', 'A feladási telephely nem a vállalkozásé.');
      if (from.id === to.id) throw bad('SAME_SITE', 'A feladási és a célállomás nem lehet azonos.');
      if (to.business_id === b.id && goods > 0n) throw bad('INTERNAL', 'Saját telephelyek közötti fuvarnál nincs áruérték.');
      let weight = 0n; const items: any[] = [];
      for (const i of d.items) {
        if (!Number.isInteger(i.qty) || i.qty < 1) throw bad('BAD_QTY', 'Érvénytelen mennyiség.');
        const c = await t.selectFrom('item_catalog').select(['code', 'weight_g', 'name']).where('code', '=', i.item).executeTakeFirst();
        if (!c) throw notFound('ITEM_NOT_FOUND', `Ismeretlen termék: ${i.item}`);
        const st = await t.selectFrom('stock').select('quantity').where('site_id', '=', from.id).where('item_code', '=', i.item).executeTakeFirst();
        if (!st || BigInt(st.quantity) < BigInt(i.qty)) throw bad('INSUFFICIENT_STOCK', `Nincs elég készlet a feladási telephelyen: ${c.name}.`);
        weight += BigInt(c.weight_g) * BigInt(i.qty); items.push({ item: i.item, name: c.name, qty: i.qty });
      }
      let carrier: string | null = null;
      if (d.carrierBusinessId) { const cb = await this.k.business(d.carrierBusinessId, t); await this.biz.requireLicense(t, cb.id, 'SZALLITMANYOZAS'); carrier = cb.id; }
      const publicId = await this.k.seqId(t, 'shipment_seq', 'FUV');
      const waybill = `SZL-${new Date().getFullYear()}-${publicId.slice(4)}`;
      const escrow = await this.k.sys('ESCROW', t);
      const e = await this.k.post({ idempotencyKey: key, type: 'SHIPPING_ESCROW', reason: `Fuvardíj letétbe – ${publicId} (${waybill})`, actorUserId: u.id, metadata: { shipment: publicId },
        lines: [{ accountId: b.account_id, amount: -fee }, { accountId: escrow.id, amount: fee }] }, t);
      const s = await t.insertInto('shipments').values({ public_id: publicId, waybill_no: waybill, shipper_business_id: b.id, receiver_business_id: to.business_id, carrier_business_id: carrier, from_site_id: from.id, to_site_id: to.id,
        items: JSON.stringify(items), weight_g: weight.toString(), goods_value: goods.toString(), fee: fee.toString(), deadline_at: new Date(Date.now() + d.deadlineHours * 3600000), status: carrier ? 'ACCEPTED' : 'OPEN',
        accepted_at: carrier ? new Date() : null, escrow_entry_id: e.id }).returning(['id', 'deadline_at']).executeTakeFirstOrThrow();
      await this.ev(t, s.id, carrier ? 'ACCEPTED' : 'OPEN', `Megbízás létrehozva (${waybill})`, u.id);
      await t.insertInto('scheduled_events').values({ kind: 'SHIPMENT_DEADLINE', run_at: s.deadline_at, payload: JSON.stringify({ shipmentId: s.id }), idem_key: `shipment-deadline:${s.id}` }).execute();
      return { ok: true, replayed: false, publicId, waybill, weightKg: Number(weight) / 1000 };
    });
  }

  /** Fuvarbörze: nyitott megbízások (fuvarozó cégeknek). */
  async board() {
    return { items: await this.list((q) => q.where('s.status', '=', 'OPEN').where('s.deadline_at', '>', new Date())) };
  }
  private async list(f: (q: any) => any) {
    const q = this.db.selectFrom('shipments as s').innerJoin('businesses as sh', 'sh.id', 's.shipper_business_id').innerJoin('businesses as rc', 'rc.id', 's.receiver_business_id').leftJoin('businesses as ca', 'ca.id', 's.carrier_business_id')
      .innerJoin('business_sites as fs', 'fs.id', 's.from_site_id').innerJoin('map_locations as fl', 'fl.id', 'fs.location_id')
      .innerJoin('business_sites as ts', 'ts.id', 's.to_site_id').innerJoin('map_locations as tl', 'tl.id', 'ts.location_id').leftJoin('vehicles as v', 'v.id', 's.vehicle_id')
      .select(['s.id', 's.public_id', 's.waybill_no', 's.items', 's.weight_g', 's.goods_value', 's.fee', 's.deadline_at', 's.status', 's.damage_pct', 's.delivered_items', 's.created_at', 's.accepted_at', 's.picked_up_at', 's.delivered_at', 's.received_at',
        'sh.public_id as shipper', 'sh.name as shipper_name', 'rc.public_id as receiver', 'rc.name as receiver_name', 'ca.public_id as carrier', 'ca.name as carrier_name',
        'fl.name as from_name', 'fl.address as from_address', 'fl.x as fx', 'fl.y as fy', 'tl.name as to_name', 'tl.address as to_address', 'tl.x as tx', 'tl.y as ty', 'v.plate']);
    const rows = await f(q).orderBy('s.created_at', 'desc').limit(100).execute();
    return rows.map((r: any) => ({ ...r, weightKg: Number(r.weight_g) / 1000, distanceKm: Math.round(Math.hypot(r.fx - r.tx, r.fy - r.ty) * 32) / 1000 }));
  }
  async forBusiness(u: AuthUser, cid: string, bid: string) {
    const c = await this.k.myChar(u, cid); const b = await this.k.business(bid); await this.k.member(b.id, c.id);
    return { items: await this.list((q) => q.where((eb: any) => eb.or([eb('s.shipper_business_id', '=', b.id), eb('s.receiver_business_id', '=', b.id), eb('s.carrier_business_id', '=', b.id)]))) };
  }
  async history(u: AuthUser, id: string, cid: string) {
    const c = await this.k.myChar(u, cid);
    const s = await this.db.selectFrom('shipments').selectAll().where('public_id', '=', id.toUpperCase()).executeTakeFirst();
    if (!s) throw notFound('SHIPMENT_NOT_FOUND', 'Nincs ilyen szállítmány.');
    const ids = [s.shipper_business_id, s.receiver_business_id, s.carrier_business_id].filter(Boolean);
    const m = await this.db.selectFrom('business_members').select('business_id').where('character_id', '=', c.id).where('business_id', 'in', ids).executeTakeFirst();
    if (!m) throw forbidden('NO_ACCESS', 'Ehhez a szállítmányhoz nincs közöd.');
    return { shipment: s, events: await this.db.selectFrom('shipment_events').selectAll().where('shipment_id', '=', s.id).orderBy('id').execute() };
  }

  /** Fuvarozó cég elvállalja (árufuvarozási engedéllyel). */
  async accept(u: AuthUser, id: string, d: { characterId: string; carrierBusinessId: string }) {
    return this.k.dbs.tx(async (t) => {
      const { b } = await this.k.managed(u, d.characterId, d.carrierBusinessId, t);
      await this.biz.requireLicense(t, b.id, 'SZALLITMANYOZAS');
      const s = await this.lockShip(t, id);
      if (s.status !== 'OPEN') throw conflict('NOT_OPEN', 'Ezt a fuvart már elvállalták vagy lezárult.');
      if (new Date(s.deadline_at) < new Date()) throw conflict('EXPIRED', 'A fuvar határideje lejárt.');
      await t.updateTable('shipments').set({ carrier_business_id: b.id, status: 'ACCEPTED', accepted_at: new Date() }).where('id', '=', s.id).execute();
      await this.ev(t, s.id, 'ACCEPTED', `Elvállalta: ${b.name}`, u.id);
      return { ok: true };
    });
  }
  /** Felrakodás: a készlet lekerül a feladó telephelyéről; jármű esetén a raktérkapacitás ellenőrzött. */
  async pickup(u: AuthUser, id: string, d: { characterId: string; vehicleId?: string }, source = 'WEB') {
    return this.k.dbs.tx(async (t) => {
      const s = await this.lockShip(t, id);
      const c = await this.k.myChar(u, d.characterId, t);
      if (!s.carrier_business_id) throw conflict('NO_CARRIER', 'Nincs fuvarozó.');
      await this.k.member(s.carrier_business_id, c.id, false, t).catch(async () => {
        const emp = await t.selectFrom('employment_contracts').select('id').where('business_id', '=', s.carrier_business_id).where('character_id', '=', c.id).where('status', '=', 'ACTIVE').executeTakeFirst();
        if (!emp) throw forbidden('NOT_CARRIER', 'Csak a fuvarozó cég tagja vagy alkalmazottja rakodhat fel.');
      });
      if (s.status !== 'ACCEPTED') throw conflict('BAD_STATE', 'A szállítmány nem felrakodható állapotú.');
      if (d.vehicleId) {
        const v = await t.selectFrom('vehicles as v').innerJoin('vehicle_models as m', 'm.code', 'v.model_code').select(['v.id', 'v.owner_character_id', 'm.trunk_capacity_g', 'v.status']).where('v.id', '=', d.vehicleId).executeTakeFirst();
        if (!v || v.status !== 'ACTIVE') throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen jármű.');
        const owners = (await t.selectFrom('business_members').select('character_id').where('business_id', '=', s.carrier_business_id).execute()).map((x) => x.character_id);
        if (v.owner_character_id !== c.id && !owners.includes(v.owner_character_id)) throw forbidden('NOT_YOUR_VEHICLE', 'A jármű nem a fuvarozóé.');
        if (BigInt(v.trunk_capacity_g) < BigInt(s.weight_g)) throw bad('VEHICLE_CAPACITY', `A jármű rakodási kapacitása (${Number(v.trunk_capacity_g) / 1000} kg) kevés a ${Number(s.weight_g) / 1000} kg rakományhoz.`);
      }
      return this.pickupTx(t, s, c.id, d.vehicleId || null, u.id, source);
    });
  }
  /** CORE 9.0: a felrakodás magja (a Job Engine kamionos feladata ugyanezt hívja, a saját tranzakciójában) */
  async pickupTx(t: T, s: any, driverId: string, vehicleId: string | null, actor: string | null, source: string) {
    if (s.status !== 'ACCEPTED') throw conflict('BAD_STATE', 'A szállítmány nem felrakodható állapotú.');
    for (const i of s.items as any[]) await this.k.takeStock(t, s.from_site_id, i.item, BigInt(i.qty), { reason: 'SHIPMENT_OUT', ref: ['shipment', s.public_id], actor });
    await t.updateTable('shipments').set({ status: 'IN_TRANSIT', picked_up_at: new Date(), vehicle_id: vehicleId, driver_character_id: driverId, load_state: 'LOADED' } as any).where('id', '=', s.id).execute();
    await this.ev(t, s.id, 'IN_TRANSIT', 'Felrakodva', actor, source);
    return { ok: true };
  }
  /** Lerakodás a célállomáson; a sérült / elveszett mennyiség rögzítése (mock adapter vagy fuvarozó). */
  async deliver(u: AuthUser | null, id: string, d: { characterId?: string; damagePct?: number }, source = 'WEB') {
    return this.k.dbs.tx(async (t) => {
      const s = await this.lockShip(t, id);
      if (u) { const c = await this.k.myChar(u, d.characterId!, t); if (s.driver_character_id !== c.id) await this.k.member(s.carrier_business_id, c.id, false, t); }
      return this.deliverTx(t, s, d.damagePct || 0, u?.id || null, source);
    });
  }
  /** CORE 9.0: a lerakodás magja (rakománysérülés virtuális állapota) */
  async deliverTx(t: T, s: any, damagePct: number, actor: string | null, source: string) {
    if (s.status !== 'IN_TRANSIT') throw conflict('BAD_STATE', 'A szállítmány nincs úton.');
    const minMin = await this.k.settings.int('shipment_delivery_min');
    if (minMin > 0 && Date.now() - new Date(s.picked_up_at).getTime() < minMin * 60000) throw conflict('TOO_EARLY', `A szállítás legalább ${minMin} percig tart.`);
    const dmg = Math.max(0, Math.min(100, Math.round(damagePct || 0)));
    const delivered = (s.items as any[]).map((i) => ({ ...i, qty: Math.floor((i.qty * (100 - dmg)) / 100), lost: i.qty - Math.floor((i.qty * (100 - dmg)) / 100) }));
    await t.updateTable('shipments').set({ status: 'DELIVERED', delivered_at: new Date(), damage_pct: dmg, delivered_items: JSON.stringify(delivered), load_state: 'UNLOADED', cargo_condition: 100 - dmg } as any).where('id', '=', s.id).execute();
    await this.ev(t, s.id, 'DELIVERED', dmg ? `Lerakodva, sérülés: ${dmg}%` : 'Lerakodva', actor, source);
    return { ok: true, damagePct: dmg };
  }
  /**
   * Áruátvétel a címzettnél: készlet jóváírása, áruérték kifizetése (áfával, a ténylegesen átvett mennyiség arányában),
   * fuvardíj a letétből a fuvarozónak (sérülés arányában csökkentve, a különbözet a feladóé). Egyetlen atomi tranzakció.
   */
  async receive(u: AuthUser, id: string, d: { characterId: string; idempotencyKey?: string }) {
    return this.k.dbs.tx(async (t) => {
      const s = await this.lockShip(t, id);
      const { c } = await this.k.managed(u, d.characterId, s.receiver_business_id, t);
      if (s.status === 'RECEIVED') return { ok: true, replayed: true };
      if (s.status !== 'DELIVERED') throw conflict('BAD_STATE', 'A szállítmány még nem érkezett meg.');
      const ship = await this.k.business(s.shipper_business_id, t), recv = await this.k.business(s.receiver_business_id, t), car = await this.k.business(s.carrier_business_id, t);
      const delivered = s.delivered_items as any[];
      const totalQty = (s.items as any[]).reduce((a, i) => a + i.qty, 0), gotQty = delivered.reduce((a, i) => a + i.qty, 0);
      const goods = totalQty ? (BigInt(s.goods_value) * BigInt(gotQty)) / BigInt(totalQty) : 0n;
      const vat = s.shipper_business_id !== s.receiver_business_id ? this.k.pct(goods, await this.k.bps('vat_bps')) : 0n;
      for (const i of delivered) {
        if (i.qty > 0) {
          const unit = goods > 0n && gotQty ? goods / BigInt(gotQty) : undefined;
          await this.k.addStock(t, s.to_site_id, i.item, BigInt(i.qty), { reason: 'SHIPMENT_IN', ref: ['shipment', s.public_id], unitCost: unit, actor: u.id });
          if (goods > 0n) await this.k.trade(t, { kind: 'WHOLESALE', item: i.item, qty: i.qty, unitPrice: goods / BigInt(gotQty), ref: s.public_id, buyer: recv.public_id, seller: ship.public_id });
        }
        if (i.lost > 0) await t.insertInto('stock_movements').values({ site_id: s.to_site_id, item_code: i.item, delta: (-i.lost).toString(), balance_after: '0', reason: 'SHIPMENT_LOSS', ref_type: 'shipment', ref_id: s.public_id, actor_user_id: u.id }).execute().catch(() => null);
      }
      const escrow = await this.k.sys('ESCROW', t), tax = await this.k.sys('TAX_REVENUE', t);
      const fee = BigInt(s.fee), carrierPay = (fee * BigInt(100 - s.damage_pct)) / 100n, back = fee - carrierPay;
      const lines = [{ accountId: escrow.id, amount: -fee }, { accountId: car.account_id, amount: carrierPay }, { accountId: ship.account_id, amount: back },
        ...(goods > 0n ? [{ accountId: recv.account_id, amount: -(goods + vat) }, { accountId: ship.account_id, amount: goods }, { accountId: tax.id, amount: vat }] : [])];
      const e = await this.k.post({ idempotencyKey: d.idempotencyKey ? `ship-recv:${s.id}:${d.idempotencyKey}` : `ship-recv:${s.id}`, type: 'SHIPPING_PAYOUT', reason: `Áruátvétel és elszámolás – ${s.public_id} (${s.waybill_no})`,
        actorUserId: u.id, actorCharacterId: c.id, metadata: { shipment: s.public_id, goods: goods.toString(), vat: vat.toString(), carrierPay: carrierPay.toString() }, lines: lines.filter((l) => l.amount !== 0n) }, t);
      await t.updateTable('shipments').set({ status: 'RECEIVED', received_at: new Date(), closed_at: new Date() }).where('id', '=', s.id).execute();
      await this.ev(t, s.id, 'RECEIVED', `Átvéve; áruérték: ${goods} NFt + áfa ${vat} NFt; fuvardíj: ${carrierPay} NFt`, u.id);
      return { ok: true, replayed: false, entryId: e.id, goods: goods.toString(), vat: vat.toString(), carrierPay: carrierPay.toString() };
    });
  }
  /** Lemondás (csak felrakodás előtt) vagy határidő-túllépés: letét vissza, felrakodott áru vissza a feladóhoz. */
  async cancel(u: AuthUser | null, id: string, d: { characterId?: string; reason?: string }, auto = false) {
    return this.k.dbs.tx(async (t) => {
      const s = await this.lockShip(t, id);
      if (!auto) { const { b } = await this.k.managed(u!, d.characterId!, s.shipper_business_id, t); void b; if (!['OPEN', 'ACCEPTED'].includes(s.status)) throw conflict('BAD_STATE', 'Felrakodás után a fuvar nem mondható le.'); }
      else if (!['OPEN', 'ACCEPTED', 'IN_TRANSIT'].includes(s.status)) return { skipped: s.status };
      if (s.status === 'IN_TRANSIT') for (const i of s.items as any[]) await this.k.addStock(t, s.from_site_id, i.item, BigInt(i.qty), { reason: 'SHIPMENT_RETURN', ref: ['shipment', s.public_id], skipCapacity: true });
      const escrow = await this.k.sys('ESCROW', t), ship = await this.k.business(s.shipper_business_id, t);
      if (BigInt(s.fee) > 0n) await this.k.post({ idempotencyKey: `ship-refund:${s.id}`, type: 'SHIPPING_REFUND', reason: `Fuvardíj visszatérítése – ${s.public_id}${auto ? ' (határidő lejárt)' : ''}`, actorUserId: u?.id || null,
        lines: [{ accountId: escrow.id, amount: -BigInt(s.fee) }, { accountId: ship.account_id, amount: BigInt(s.fee) }] }, t);
      const st = auto ? 'FAILED' : 'CANCELLED';
      await t.updateTable('shipments').set({ status: st, closed_at: new Date() }).where('id', '=', s.id).execute();
      await this.ev(t, s.id, st, auto ? 'Határidő lejárt – letét visszatérítve' : (d.reason || 'Lemondva'), u?.id || null, auto ? 'SCHEDULER' : 'WEB');
      return { ok: true, status: st };
    });
  }
}
