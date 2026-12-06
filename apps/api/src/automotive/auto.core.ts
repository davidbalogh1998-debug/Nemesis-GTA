import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { randomBytes } from 'crypto';
import { BizCore } from '../biz/core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

export { bad, conflict, forbidden, notFound };
import { serviceDutyOk } from '../hungarian/rights';
export const COMPONENTS = ['engine', 'gearbox', 'brakes', 'tires', 'battery', 'body'] as const;
export type Comp = typeof COMPONENTS[number];
export const COMP_HU: Record<Comp, string> = { engine: 'Motor', gearbox: 'Váltó', brakes: 'Fék', tires: 'Gumiabroncs', battery: 'Akkumulátor', body: 'Karosszéria' };
export const L = 'ABCDEFGHIJKLMNOPRSTUVZ';

/**
 * NEMESIS Vehicle Engine 2.0 – közös segédek. Minden pénzmozgás a meglévő főkönyvön (BizCore.post → ledger_post),
 * minden jármű a meglévő `vehicles` táblában (egyetlen központi nyilvántartás).
 */
@Injectable()
export class AutoCore {
  constructor(public k: BizCore) {}
  get db(): any { return this.k.db; }
  tx<T>(fn: (t: any) => Promise<T>): Promise<T> { return this.k.dbs.tx(fn as any) as any; }
  lock(t: any, key: string) { return this.k.keyLock(t, key); }
  int(key: string) { return this.k.settings.int(key); }
  big(key: string) { return this.k.settings.big(key); }
  json<T = any>(key: string): Promise<T> { return this.k.settings.get(key); }
  async id(t: any, prefix: string) { return this.k.seqId(t, 'auto_seq', prefix); }
  myChar(u: AuthUser, cid: string, t?: any) { return this.k.myChar(u, cid, t); }
  assert(c: any, code: string, msg: string, kind: 'bad' | 'conflict' | 'forbidden' = 'bad') { if (!c) throw (kind === 'conflict' ? conflict : kind === 'forbidden' ? forbidden : bad)(code, msg); }
  async inst(code: string, t?: any) {
    const i = await (t || this.db).selectFrom('institutions').selectAll().where('code', '=', code).executeTakeFirst();
    if (!i) throw notFound('INSTITUTION_NOT_FOUND', `Hiányzó intézmény: ${code}`); return i;
  }
  async payFrom(t: any, charId: string, from?: string) { return (await this.k.charAccount(t, charId, from === 'CASH' ? 'CASH' : 'CHECKING')).id; }
  treasury(t?: any) { return this.k.sys('TREASURY', t); }
  post(t: any, e: any) { return this.k.post(e, t); }
  log(action: string, actor: string | null, type: string, id: string, data: any, t?: any) { return this.k.audit.log(action, { actor, targetType: type, targetId: id, data }, t); }

  /** jármű feloldása azonosító / rendszám / alvázszám szerint */
  async vehicle(t: any, ref: string, lock = false) {
    const r = String(ref || '').trim();
    let q = (t || this.db).selectFrom('vehicles as v').innerJoin('vehicle_models as m', 'm.code', 'v.model_code').selectAll('v')
      .select(['m.make', 'm.model', 'm.hu_name', 'm.class', 'm.category', 'm.price as model_price', 'm.fuel_type', 'm.tank_l', 'm.battery_kwh', 'm.cons_l100', 'm.cons_kwh100', 'm.year_from', 'm.license_class', 'm.platform_map'])
      .where((eb: any) => eb.or([eb(sql`v.id::text`, '=', r), eb('v.plate', '=', r.toUpperCase()), eb('v.vin', '=', r.toUpperCase())]));
    if (lock) q = q.forUpdate('v');
    const v = await q.executeTakeFirst();
    if (!v) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen jármű.');
    return v;
  }
  /** saját (tulajdonos) jármű */
  async own(t: any, u: AuthUser, cid: string, ref: string, lock = false) {
    const c = await this.myChar(u, cid, t); const v = await this.vehicle(t, ref, lock);
    if (v.owner_character_id !== c.id) throw forbidden('NOT_YOUR_VEHICLE', 'Ez nem a te járműved.');
    return { c, v };
  }
  /** használati jog: tulajdonos, vagy érvényes (nem visszavont, nem lejárt) kulcs birtokosa */
  async canUse(t: any, vehicleId: string, charId: string) {
    const v = await (t || this.db).selectFrom('vehicles as v').innerJoin('vehicle_models as m', 'm.code', 'v.model_code').select(['v.owner_character_id', 'v.owner_institution_id', 'v.status', 'v.registration_status', 'm.institution_code']).where('v.id', '=', vehicleId).executeTakeFirst();
    if (!v) return false;
    if (v.owner_character_id === charId) return true;
    // CORE 11.0: intézményi szolgálati jármű – a kulcs mellett aktív tagság ÉS szolgálat is kell (lejárt szolgálat után a kulcs nem elég)
    if (v.institution_code && v.owner_institution_id) { const ok = await serviceDutyOk(t || this.db, v.owner_institution_id, v.institution_code, charId); if (!ok.member || !ok.onDuty) return false; }
    const k = await (t || this.db).selectFrom('vehicle_keys').select('id').where('vehicle_id', '=', vehicleId).where('holder_character_id', '=', charId).where('revoked_at', 'is', null)
      .where((eb: any) => eb.or([eb('valid_until', 'is', null), eb('valid_until', '>', new Date())])).executeTakeFirst();
    return !!k;
  }
  /** becsült piaci érték: katalógusár × kor × km × műszaki állapot + beépített tuning fele */
  async value(t: any, v: any) {
    const price = BigInt(v.model_price ?? v.price ?? 0);
    const year = new Date().getFullYear(); const age = Math.max(0, year - Number(v.model_year || v.year_from || year));
    const ageF = Math.max(0.15, Math.pow(0.88, age));
    const kmF = Math.max(0.3, 1 - Number(v.mileage_km || 0) / 400000);
    const comps = COMPONENTS.map((c) => Number(v[`${c}_pct`] ?? 100));
    const condF = 0.35 + 0.65 * ((comps[0] * 0.3 + comps[1] * 0.15 + comps[2] * 0.1 + comps[3] * 0.1 + comps[4] * 0.05 + comps[5] * 0.3) / 100);
    const tuning = (await (t || this.db).selectFrom('vehicle_parts_installed as p').innerJoin('item_catalog as i', 'i.code', 'p.item_code').select(sql<string>`COALESCE(SUM(i.base_price),0)::text`.as('s'))
      .where('p.vehicle_id', '=', v.id).where('p.removed_at', 'is', null).executeTakeFirst())?.s || '0';
    const base = BigInt(Math.round(Number(price) * ageF * kmF * condF));
    return base + BigInt(tuning) / 2n;
  }
  /** összesített állapot (a régi condition_pct mező is ebből frissül – a meglévő modulok azt olvassák) */
  overall(v: any) { const c = COMPONENTS.map((x) => Number(v[`${x}_pct`] ?? 100)); return Math.round(c[0] * 0.3 + c[1] * 0.15 + c[2] * 0.15 + c[3] * 0.1 + c[4] * 0.05 + c[5] * 0.25); }
  /** rendszám sablon szerint (egyedi) */
  async plate(t: any, template = 'SZEMELY') {
    const tp = await t.selectFrom('plate_templates').selectAll().where('code', '=', template).executeTakeFirst();
    if (!tp || template === 'SZEMELY' || template === 'ZOLD' || template === 'TEHER' || template === 'BUSZ') return this.k.assets.plate(t);
    for (let i = 0; i < 60; i++) {
      const p = String(tp.pattern).replace(/L/g, () => L[randomBytes(1)[0] % L.length]).replace(/D/g, () => String(randomBytes(1)[0] % 10)).replace(/^LL|^L/, (m: string) => (tp.prefix && m.length === tp.prefix.length ? tp.prefix : m));
      const plate = tp.prefix && !p.startsWith(tp.prefix) ? tp.prefix + p.slice(tp.prefix.length) : p;
      if (!(await t.selectFrom('vehicles').select('id').where('plate', '=', plate).executeTakeFirst())) return plate;
    }
    throw conflict('PLATE_EXHAUSTED', 'Nem sikerült egyedi rendszámot generálni.');
  }
  /** új jármű létrehozása a központi nyilvántartásban (kereskedés, flotta, bérlés, használt készlet) */
  async createVehicle(t: any, o: { model: any; owner: { character?: string; business?: string; institution?: string }; price: bigint; color?: string; year?: number; mileage?: number; wear?: Partial<Record<Comp, number>>; fuelL?: number }) {
    const [plate, vin, reg] = [await this.plate(t, o.model.plate_template), await this.k.assets.vin(t), await this.k.assets.regNo(t)];
    const w = o.wear || {};
    const v = await t.insertInto('vehicles').values({ plate, vin, registration_no: reg, model_code: o.model.code, owner_character_id: o.owner.character || null, owner_business_id: o.owner.business || null,
      owner_institution_id: o.owner.institution || null, color: o.color || 'Fekete', purchase_price: o.price.toString(), model_year: o.year || new Date().getFullYear(), mileage_km: o.mileage || 0,
      engine_pct: w.engine ?? 100, gearbox_pct: w.gearbox ?? 100, brakes_pct: w.brakes ?? 100, tires_pct: w.tires ?? 100, battery_pct: w.battery ?? 100, body_pct: w.body ?? 100,
      fuel_l: o.fuelL ?? Math.min(Number(o.model.tank_l), 15), charge_kwh: Number(o.model.battery_kwh) * 0.5, plate_template: o.model.plate_template,
      inspection_valid_until: new Date(Date.now() + 2 * 365 * 86400000).toISOString().slice(0, 10) }).returning(['id', 'plate']).executeTakeFirstOrThrow();
    const cond = this.overall({ engine_pct: w.engine ?? 100, gearbox_pct: w.gearbox ?? 100, brakes_pct: w.brakes ?? 100, tires_pct: w.tires ?? 100, battery_pct: w.battery ?? 100, body_pct: w.body ?? 100 });
    await t.updateTable('vehicles').set({ condition_pct: cond }).where('id', '=', v.id).execute();
    await this.k.assets.container(t, 'VEHICLE', v.id);
    return v;
  }
  /** mesterkulcs kiadása / tulajdonosváltáskor minden korábbi kulcs visszavonása (kulcsduplikáció ellen) */
  async rekey(t: any, vehicleId: string, holder: string | null, reason: string) {
    await t.updateTable('vehicle_keys').set({ revoked_at: new Date(), revoke_reason: reason }).where('vehicle_id', '=', vehicleId).where('revoked_at', 'is', null).execute();
    if (holder) await t.insertInto('vehicle_keys').values({ public_id: await this.id(t, 'KULCS'), vehicle_id: vehicleId, holder_character_id: holder, kind: 'MESTER' }).execute();
  }
}
