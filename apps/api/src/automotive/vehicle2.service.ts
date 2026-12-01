import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuthUser } from '../common/auth.decorators';
import { AutoCore, COMPONENTS, COMP_HU, Comp, bad, conflict, forbidden, notFound } from './auto.core';

/** szervizmunka → helyreállított alkotóelemek, szükséges alkatrész (minden szereléshez virtuális alkatrész kell) */
export const SERVICE_KINDS: Record<string, { hu: string; parts: { item: string; qty: number }[]; restore?: Partial<Record<Comp, number>>; oil?: boolean; slot?: string; wash?: boolean; paint?: boolean }> = {
  REPAIR: { hu: 'Általános javítás (CORE 9.0 munkalap)', parts: [], restore: { engine: 100, gearbox: 100, brakes: 100, tires: 100, battery: 100, body: 100 } },
  MAINTENANCE: { hu: 'Karbantartás (CORE 9.0 munkalap)', parts: [], restore: { engine: 10, brakes: 15, tires: 10 }, oil: true },
  OLAJCSERE: { hu: 'Olajcsere', parts: [{ item: 'MOTOROLAJ', qty: 1 }, { item: 'OLAJSZURO', qty: 1 }], restore: { engine: 3 }, oil: true },
  GUMICSERE: { hu: 'Gumicsere', parts: [{ item: 'GUMI_SZETT', qty: 1 }], restore: { tires: 100 } },
  FEKCSERE: { hu: 'Fékcsere', parts: [{ item: 'FEKBETET', qty: 1 }, { item: 'FEKTARCSA', qty: 1 }], restore: { brakes: 100 } },
  AKKUCSERE: { hu: 'Akkumulátorcsere', parts: [{ item: 'AKKUMULATOR', qty: 1 }], restore: { battery: 100 } },
  MOTORJAVITAS: { hu: 'Motorjavítás', parts: [{ item: 'MOTORALKATRESZ', qty: 1 }], restore: { engine: 100 }, oil: true },
  VALTOJAVITAS: { hu: 'Váltójavítás', parts: [{ item: 'VALTOALKATRESZ', qty: 1 }], restore: { gearbox: 100 } },
  KAROSSZERIA: { hu: 'Karosszériajavítás', parts: [{ item: 'KAROSSZERIA_ELEM', qty: 1 }], restore: { body: 100 } },
  FESTES: { hu: 'Autófestés', parts: [{ item: 'FESTEK', qty: 1 }], restore: { body: 5 }, paint: true },
  MOSAS: { hu: 'Autómosás', parts: [{ item: 'AUTOSAMPON', qty: 1 }], wash: true },
  TUNING_MOTOR: { hu: 'Teljesítménytuning', parts: [{ item: 'TUNING_MOTOR_1', qty: 1 }], slot: 'MOTOR' },
  TUNING_FUTOMU: { hu: 'Futóműtuning', parts: [{ item: 'TUNING_FUTOMU_1', qty: 1 }], slot: 'FUTOMU' },
  TUNING_OPTIKA: { hu: 'Optikai tuning', parts: [{ item: 'TUNING_OPTIKA_1', qty: 1 }], slot: 'OPTIKA' },
  FELNI: { hu: 'Felnicsere', parts: [{ item: 'FELNI_SPORT', qty: 1 }], slot: 'FELNI' },
  BELSO: { hu: 'Belső tér módosítása', parts: [{ item: 'BELSO_SPORT', qty: 1 }], slot: 'BELSO' },
};

/**
 * NEMESIS Vehicle Engine 2.0 – járműállapot, telemetria (csak hiteles adapterből), kopás, km-óra-védelem, baleset,
 * szervizkönyv, kulcsok, zár. A fizikai adatok forrása a játékadapter; a web csak megjelenít és rendel.
 */
@Injectable()
export class Vehicle2Service {
  constructor(public c: AutoCore) {}
  get db() { return this.c.db; }

  // ---------- nézetek ----------
  /** alkatrészkatalógus: szervizmunkák és a hozzájuk kötelező virtuális alkatrészek (a cikktörzs alapáraival) */
  async partsCatalog() {
    const codes = [...new Set(Object.values(SERVICE_KINDS).flatMap((k) => k.parts.map((p) => p.item)))];
    const items = codes.length ? await this.db.selectFrom('item_catalog').select(['code', 'name', 'base_price']).where('code', 'in', codes).execute() : [];
    const by = new Map(items.map((i: any) => [i.code, i]));
    return { parts: codes.map((c) => ({ code: c, name: (by.get(c) as any)?.name || c, basePrice: String((by.get(c) as any)?.base_price ?? '0') })),
      services: Object.entries(SERVICE_KINDS).map(([kind, k]) => ({ kind, name: k.hu, parts: k.parts, restores: k.restore || {}, slot: k.slot || null, oil: !!k.oil })) };
  }
  shape(v: any, value?: bigint) {
    return {
      id: v.id, plate: v.plate, vin: v.vin, registrationNo: v.registration_no, model: { code: v.model_code, make: v.make, name: v.hu_name || `${v.make} ${v.model}`, class: v.class, category: v.category, fuelType: v.fuel_type, tankL: Number(v.tank_l), batteryKwh: Number(v.battery_kwh) },
      year: v.model_year, odometerKm: Number(v.mileage_km), color: v.color, status: v.status, registrationStatus: v.registration_status,
      condition: Object.fromEntries(COMPONENTS.map((x) => [x, Number(v[`${x}_pct`])])), overallPct: v.condition_pct, oilKm: Number(v.oil_km),
      fuelL: Number(v.fuel_l), chargeKwh: Number(v.charge_kwh), locked: v.locked, insuredUntil: v.insured_until, cascoUntil: v.casco_until, inspectionValidUntil: v.inspection_valid_until,
      financeLock: v.finance_lock, purchasePrice: v.purchase_price, marketValue: value?.toString(), platformMap: v.platform_map,
      owner: v.owner_character_id ? 'CHARACTER' : v.owner_business_id ? 'BUSINESS' : 'INSTITUTION',
    };
  }
  async mine(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    const ids = (await sql<any>`SELECT DISTINCT v.id FROM vehicles v LEFT JOIN vehicle_keys k ON k.vehicle_id = v.id AND k.revoked_at IS NULL AND (k.valid_until IS NULL OR k.valid_until > now())
      WHERE v.status <> 'SCRAPPED' AND (v.owner_character_id = ${ch.id} OR k.holder_character_id = ${ch.id})`.execute(this.db)).rows.map((r: any) => r.id);
    const out = [];
    for (const id of ids) { const v = await this.c.vehicle(null, id); out.push({ ...this.shape(v, await this.c.value(null, v)), mine: v.owner_character_id === ch.id }); }
    return { items: out };
  }
  async detail(u: AuthUser, cid: string, ref: string) {
    const ch = await this.c.myChar(u, cid); const v = await this.c.vehicle(null, ref);
    if (!(await this.c.canUse(null, v.id, ch.id))) throw forbidden('NOT_YOUR_VEHICLE', 'Ehhez a járműhöz nincs jogosultságod.');
    const q = (tbl: string) => this.db.selectFrom(tbl).selectAll().where('vehicle_id', '=', v.id);
    const [service, accidents, parts, keys, contracts, history, telemetry, parking] = await Promise.all([
      q('vehicle_service_log').orderBy('at', 'desc').limit(50).execute(), q('vehicle_accidents').orderBy('at', 'desc').limit(20).execute(),
      this.db.selectFrom('vehicle_parts_installed as p').innerJoin('item_catalog as i', 'i.code', 'p.item_code').select(['p.slot', 'p.item_code', 'i.name', 'p.installed_at']).where('p.vehicle_id', '=', v.id).where('p.removed_at', 'is', null).execute(),
      this.db.selectFrom('vehicle_keys as k').leftJoin('characters as c', 'c.id', 'k.holder_character_id').select(['k.public_id', 'k.kind', 'k.valid_until', 'c.public_id as holder']).where('k.vehicle_id', '=', v.id).where('k.revoked_at', 'is', null).execute(),
      q('vehicle_contracts').orderBy('created_at', 'desc').limit(10).execute(),
      this.db.selectFrom('ownership_history as h').leftJoin('characters as f', 'f.id', 'h.from_character_id').leftJoin('characters as t', 't.id', 'h.to_character_id')
        .select(['h.kind', 'h.price', 'h.created_at', 'f.public_id as from_id', 't.public_id as to_id', 'h.note']).where('h.asset_type', '=', 'VEHICLE').where('h.asset_id', '=', v.id).orderBy('h.id').execute(),
      q('vehicle_telemetry').select(['odometer_km', 'delta_km', 'source', 'rejected', 'at']).orderBy('id', 'desc').limit(20).execute(),
      this.db.selectFrom('parking_sessions').selectAll().where('vehicle_id', '=', v.id).where('ended_at', 'is', null).executeTakeFirst(),
    ]);
    const owner = v.owner_character_id === ch.id;
    return { ...this.shape(v, await this.c.value(null, v)), mine: owner, serviceLog: service, accidents, parts, keys: owner ? keys : [], contracts: owner ? contracts : [],
      ownershipHistory: history, telemetry: owner ? telemetry : [], parking: parking || null, diagnosis: this.diagnose(v) };
  }
  /** virtuális diagnosztika az alkotóelemek állapotából */
  diagnose(v: any) {
    const out: any[] = [];
    const rule = (c: Comp, kind: string, code: string) => { const p = Number(v[`${c}_pct`]); if (p < 70) out.push({ code, component: COMP_HU[c], pct: p, severity: p < 30 ? 'SÚLYOS' : p < 50 ? 'KÖZEPES' : 'ENYHE', suggested: kind }); };
    rule('brakes', 'FEKCSERE', 'NMS-F2'); rule('tires', 'GUMICSERE', 'NMS-G1'); rule('engine', 'MOTORJAVITAS', 'NMS-M3'); rule('gearbox', 'VALTOJAVITAS', 'NMS-V1'); rule('battery', 'AKKUCSERE', 'NMS-A1'); rule('body', 'KAROSSZERIA', 'NMS-K1');
    return { codes: out, oilDue: Number(v.oil_km) >= 15000, inspectionPassable: this.inspectionOk(v) };
  }
  inspectionOk(v: any) { return Number(v.brakes_pct) >= 40 && Number(v.tires_pct) >= 30 && Number(v.engine_pct) >= 30 && Number(v.body_pct) >= 35; }

  // ---------- telemetria: CSAK hiteles adapterből (Mock csak teszt-fiókon – a BridgeService.target ellenőrzi) ----------
  /**
   * VEHICLE_TELEMETRY {characterId, vehicleId, eventRef, odometerKm, damage?{engine,body,...: százalékpont}, accident?{severity}}
   * Szabályok: a km-óra csak nőhet; a növekmény ≤ max. átlagsebesség × eltelt idő + 5 km; a fogyasztást és a kopást a SZERVER számolja.
   */
  async telemetry(charId: string, p: any, source: 'GAME_BRIDGE' | 'MOCK_ADAPTER' | 'FIVEM_DEV') {
    if (!p?.eventRef || typeof p.eventRef !== 'string' || p.eventRef.length > 100) throw bad('BRIDGE_PAYLOAD', 'eventRef kötelező (≤100).');
    const odo = Math.floor(Number(p.odometerKm)); if (!Number.isFinite(odo) || odo < 0) throw bad('BAD_ODOMETER', 'Érvénytelen km-állás.');
    return this.c.tx(async (t) => {
      const v = await this.c.vehicle(t, String(p.vehicleId || ''), true);
      const dup = await t.selectFrom('vehicle_telemetry').select(['id', 'rejected']).where('vehicle_id', '=', v.id).where('event_ref', '=', p.eventRef).executeTakeFirst();
      if (dup) return { ok: true, replayed: true, rejected: dup.rejected };
      if (!(await this.c.canUse(t, v.id, charId))) throw forbidden('NOT_AUTHORIZED_DRIVER', 'A karakternek nincs kulcsa ehhez a járműhöz (jogosulatlan járműhasználat).');
      if (v.status !== 'ACTIVE') throw conflict('VEHICLE_INACTIVE', 'A jármű nem használható (lefoglalt / visszavett / bontott).');
      const last = await t.selectFrom('vehicle_telemetry').select(['at']).where('vehicle_id', '=', v.id).where('rejected', 'is', null).orderBy('id', 'desc').executeTakeFirst();
      const delta = odo - Number(v.mileage_km);
      const reject = async (why: string) => { await t.insertInto('vehicle_telemetry').values({ vehicle_id: v.id, source, event_ref: p.eventRef, odometer_km: odo, delta_km: delta, rejected: why }).execute(); return { ok: false, rejected: why }; };
      if (delta < 0) return reject('ODOMETER_ROLLBACK');
      const hours = last ? (Date.now() - new Date(last.at).getTime()) / 3600000 : 1;
      if (delta > (await this.c.int('auto_max_speed_kmh')) * hours + 5) return reject('ODOMETER_IMPLAUSIBLE');
      // fogyasztás (szerveroldali, a típus adatlapja szerint)
      let fuel = 0, kwh = 0;
      const ft = v.fuel_type;
      if (ft === 'ELEKTROMOS') kwh = (delta * Number(v.cons_kwh100)) / 100;
      else if (ft === 'HIBRID') { kwh = Math.min(Number(v.charge_kwh), (delta * 4) / 100); fuel = (delta * Number(v.cons_l100)) / 100; }
      else fuel = (delta * Number(v.cons_l100)) / 100;
      const fuelLeft = Math.max(0, Number(v.fuel_l) - fuel), kwhLeft = Math.max(0, Number(v.charge_kwh) - kwh);
      const outOf = (ft === 'ELEKTROMOS' ? Number(v.charge_kwh) < kwh : ft !== 'ELEKTROMOS' && Number(v.fuel_l) < fuel);
      // kopás km-arányosan + jelentett sérülés (legfeljebb 60 százalékpont / esemény)
      const wear = await this.c.json<Record<string, number>>('auto_wear_per_thousand_km');
      const dmg = p.damage && typeof p.damage === 'object' ? p.damage : {};
      const set: any = { mileage_km: odo, oil_km: Number(v.oil_km) + delta, fuel_l: fuelLeft.toFixed(2), charge_kwh: kwhLeft.toFixed(2) };
      for (const c of COMPONENTS) {
        const w = (Number(wear[c] || 0) * delta) / 1000 * (c === 'engine' && Number(v.oil_km) > (await this.c.int('auto_oil_interval_km')) ? 3 : 1);
        const d = Math.max(0, Math.min(60, Number(dmg[c] || 0)));
        set[`${c}_pct`] = Math.max(0, Number(v[`${c}_pct`]) - w - d).toFixed(2);
      }
      set.condition_pct = this.c.overall(set);
      await t.updateTable('vehicles').set(set).where('id', '=', v.id).execute();
      await t.insertInto('vehicle_telemetry').values({ vehicle_id: v.id, source, event_ref: p.eventRef, odometer_km: odo, delta_km: delta, fuel_used_l: fuel.toFixed(3), energy_used_kwh: kwh.toFixed(3), damage: JSON.stringify(dmg) }).execute();
      let accident: string | null = null;
      if (p.accident && Number(p.accident.severity) >= 1) {
        accident = await this.c.id(t, 'BAL');
        await t.insertInto('vehicle_accidents').values({ public_id: accident, vehicle_id: v.id, source, severity: Math.max(1, Math.min(5, Math.round(Number(p.accident.severity)))), damage: JSON.stringify(dmg), odometer_km: odo }).execute();
      }
      return { ok: true, odometerKm: odo, deltaKm: delta, fuelL: fuelLeft, chargeKwh: kwhLeft, outOfEnergy: outOf, condition: set.condition_pct, accident };
    });
  }
  /** hatósági km-óra-korrekció (pl. műszercsere) – csak tulajdonosi jogkörrel, indoklással, auditálva */
  async odometerCorrection(u: AuthUser, ref: string, d: { km: number; reason: string }) {
    if (!d.reason || d.reason.length < 10) throw bad('REASON_REQUIRED', 'Részletes indoklás kötelező (min. 10 karakter).');
    return this.c.tx(async (t) => {
      const v = await this.c.vehicle(t, ref, true);
      await sql`SELECT set_config('nemesis.odometer_override', 'on', true)`.execute(t);
      await t.updateTable('vehicles').set({ mileage_km: Math.max(0, Math.floor(d.km)) }).where('id', '=', v.id).execute();
      await this.c.log('auto.odometer_correction', u.id, 'vehicle', v.plate, { from: v.mileage_km, to: d.km, reason: d.reason }, t);
      return { ok: true };
    });
  }

  // ---------- szerviz (a meglévő CORE 9.0 munkalapra épül) ----------
  /** a CORE 9.0 TechnicalService DONE-horga: alkatrészfelhasználás → alkotóelemek, tuning, szervizkönyv */
  async serviceDone(t: any, o: any) {
    const k = SERVICE_KINDS[o.kind]; if (!k) return false;
    const v = await this.c.vehicle(t, o.vehicle_id, true);
    const used = (o.parts || []) as any[];
    for (const need of k.parts) {
      const have = used.filter((x) => x.item === need.item).reduce((s, x) => s + Number(x.qty), 0);
      if (have < need.qty) throw conflict('PARTS_MISSING', `${k.hu}: hiányzó alkatrész a munkalapon – ${need.item} × ${need.qty}.`);
    }
    const before = Object.fromEntries(COMPONENTS.map((c) => [c, Number(v[`${c}_pct`])]));
    const set: any = {};
    for (const [c, val] of Object.entries(k.restore || {})) set[`${c}_pct`] = val >= 100 ? 100 : Math.min(100, Number(v[`${c}_pct`]) + Number(val));
    if (k.oil) set.oil_km = 0;
    if (k.paint && o.diagnosis?.color) set.color = String(o.diagnosis.color).slice(0, 30);
    if (k.slot) {
      const item = k.parts[0].item;
      await t.updateTable('vehicle_parts_installed').set({ removed_at: new Date() }).where('vehicle_id', '=', v.id).where('slot', '=', k.slot).where('removed_at', 'is', null).execute();
      await t.insertInto('vehicle_parts_installed').values({ vehicle_id: v.id, slot: k.slot, item_code: item, service_order_id: o.id }).execute();
    }
    if (Object.keys(set).length) { const merged = { ...v, ...set }; set.condition_pct = this.c.overall(merged); await t.updateTable('vehicles').set(set).where('id', '=', v.id).execute(); }
    await t.insertInto('vehicle_service_log').values({ vehicle_id: v.id, kind: o.kind, odometer_km: v.mileage_km, workshop_business_id: o.workshop_business_id, mechanic_character_id: o.mechanic_character_id,
      service_order_id: o.id, parts: JSON.stringify(used), before: JSON.stringify(before), after: JSON.stringify({ ...before, ...Object.fromEntries(Object.entries(set).filter(([x]) => x.endsWith('_pct')).map(([x, y]) => [x.replace('_pct', ''), Number(y)])) }),
      cost: String(o.total || 0), warranty_until: o.warranty_until || null, note: k.hu }).execute();
    return true;
  }
  /** diagnózis a munkalap felvételekor (a CORE 9.0 DIAG táblázat helyett az alkotóelemekből) */
  async serviceDiagnosis(t: any, vehicleId: string, kind: string) {
    const v = await this.c.vehicle(t, vehicleId);
    const d = this.diagnose(v); const k = SERVICE_KINDS[kind];
    if (!d.codes.length && !k?.parts.length) return null;   // nincs alkotóelem-hiba és nem alkatrészes munka → a CORE 9.0 diagnosztika marad
    return { codes: d.codes.map((x: any) => ({ code: x.code, text: `${x.component}: ${x.pct}% (${x.severity})` })), conditionPct: v.condition_pct, suggested: k ? k.parts : d.codes.flatMap((x: any) => SERVICE_KINDS[x.suggested]?.parts || []), odometerKm: Number(v.mileage_km), oilDue: d.oilDue };
  }

  // ---------- kulcsok és zár ----------
  async keys(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    return { items: await this.db.selectFrom('vehicle_keys as k').innerJoin('vehicles as v', 'v.id', 'k.vehicle_id').select(['k.public_id', 'k.kind', 'k.valid_until', 'v.plate', 'v.id as vehicle_id'])
      .where('k.holder_character_id', '=', ch.id).where('k.revoked_at', 'is', null).where((eb: any) => eb.or([eb('k.valid_until', 'is', null), eb('k.valid_until', '>', new Date())])).execute() };
  }
  async keyCopy(u: AuthUser, ref: string, d: { characterId: string; to?: string; idempotencyKey: string }) {
    return this.c.tx(async (t) => {
      const { c, v } = await this.c.own(t, u, d.characterId, ref, true);
      const key = `auto-key:${v.id}:${d.idempotencyKey}`; await this.c.lock(t, key);
      const prev = await t.selectFrom('journal_entries').select(['metadata']).where('idempotency_key', '=', key).executeTakeFirst(); if (prev) return { ok: true, replayed: true, key: prev.metadata?.key };
      const n = Number((await t.selectFrom('vehicle_keys').select(sql<number>`count(*)::int`.as('n')).where('vehicle_id', '=', v.id).where('revoked_at', 'is', null).where('kind', '=', 'POT').executeTakeFirst())?.n || 0);
      if (n >= 2) throw conflict('KEY_LIMIT', 'Legfeljebb 2 pótkulcs lehet érvényben.');
      const to = d.to ? await this.c.k.assets.charByPublic(d.to, t) : c;
      const pid = await this.c.id(t, 'KULCS'); const fee = await this.c.big('auto_key_copy_fee');
      if (fee > 0n) await this.c.post(t, { idempotencyKey: key, type: 'FEE', reason: `Pótkulcs – ${v.plate}`, actorUserId: u.id, actorCharacterId: c.id, metadata: { key: pid },
        lines: [{ accountId: await this.c.payFrom(t, c.id), amount: -fee }, { accountId: (await this.c.treasury(t)).id, amount: fee }] });
      await t.insertInto('vehicle_keys').values({ public_id: pid, vehicle_id: v.id, holder_character_id: to.id, kind: 'POT' }).execute();
      await this.c.log('auto.key_copy', u.id, 'vehicle', v.plate, { key: pid, to: to.public_id }, t);
      return { ok: true, key: pid, holder: to.public_id };
    });
  }
  async keyRevoke(u: AuthUser, keyRef: string, d: { characterId: string }) {
    return this.c.tx(async (t) => {
      const k = await t.selectFrom('vehicle_keys').selectAll().where('public_id', '=', String(keyRef).toUpperCase()).forUpdate().executeTakeFirst(); if (!k) throw notFound('KEY_NOT_FOUND', 'Nincs ilyen kulcs.');
      const { c } = await this.c.own(t, u, d.characterId, k.vehicle_id);
      if (k.kind === 'MESTER' && k.holder_character_id === c.id) throw bad('MASTER_KEY', 'A saját mesterkulcsodat nem vonhatod vissza.');
      await t.updateTable('vehicle_keys').set({ revoked_at: new Date(), revoke_reason: 'Tulajdonos visszavonta' }).where('id', '=', k.id).execute();
      return { ok: true };
    });
  }
  /** központi zár: kulcsbirtokos nyithatja/zárhatja (a fizikai hatás a platformadapteré) */
  async lock(u: AuthUser, ref: string, d: { characterId: string; locked: boolean }) {
    return this.c.tx(async (t) => {
      const ch = await this.c.myChar(u, d.characterId, t); const v = await this.c.vehicle(t, ref, true);
      if (!(await this.c.canUse(t, v.id, ch.id))) throw forbidden('NO_KEY', 'Nincs kulcsod ehhez a járműhöz.');
      await t.updateTable('vehicles').set({ locked: !!d.locked }).where('id', '=', v.id).execute();
      return { ok: true, locked: !!d.locked };
    });
  }
}
