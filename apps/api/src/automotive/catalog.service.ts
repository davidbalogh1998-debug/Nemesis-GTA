import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuthUser } from '../common/auth.decorators';
import { AutoCore, bad, notFound } from './auto.core';

const CATEGORY_HU: Record<string, string> = { CIVIL: 'Civil személyautó', HASZON: 'Haszonjármű', FURGON: 'Furgon', KAMION: 'Kamion', BUSZ: 'Busz', MOTOR: 'Motor', TAXI: 'Taxi', RENDOR: 'Rendőrautó',
  MENTO: 'Mentőautó', TUZOLTO: 'Tűzoltóautó', MEZOGAZDASAGI: 'Mezőgazdasági jármű', EPITOIPARI: 'Építőipari gép', KOZUT: 'Közútkezelő jármű' };
const TIER_HU: Record<string, string> = { REGI_HASZNALT: 'Régi használt (100–250 ezer)', HASZNALT: 'Átlagos használt (250–500 ezer)', BELEPO: 'Új belépő (500–900 ezer)', KOZEP: 'Középkategória (0,9–2 millió)',
  PREMIUM: 'Prémium (2–5 millió)', SPORT: 'Sport (5–15 millió)', SZUPER: 'Szuperautó (15–50 millió)', SZOLGALATI: 'Szolgálati / ipari' };
const EDITABLE: Record<string, (v: any) => any> = {
  hu_name: (v) => String(v).slice(0, 120), price: (v) => { const b = BigInt(v); if (b <= 0n) throw bad('BAD_VALUE', 'Az ár pozitív.'); return b.toString(); },
  price_tier: String, category: String, fuel_type: String, tank_l: Number, battery_kwh: Number, cons_l100: Number, cons_kwh100: Number, power_kw: Number, top_speed: Number, weight_kg: Number, year_from: Number,
  license_class: String, license_status: String, platform_map: (v) => { if (v && typeof v === 'object' && v.gta6 && !String(v.gta6).startsWith('HIVATALOS:')) throw bad('NO_FAKE_GTA6_ID', 'GTA VI modellazonosítót csak hivatalos forrásból lehet megadni („HIVATALOS:” előtaggal) – kitalált azonosító tilos.'); return JSON.stringify(v); },
  integration_status: String, spec: (v) => JSON.stringify(v), plate_template: String, dealer_sold: Boolean, active: Boolean,
};

/** Magyar járműkatalógus – szerkeszthető (tulajdonos, indoklással, auditnaplóval), platformonkénti leképezéssel és licencstátusszal. */
@Injectable()
export class CatalogService {
  constructor(public c: AutoCore) {}
  get db() { return this.c.db; }
  async list(q: { category?: string; tier?: string; all?: string }) {
    let qb = this.db.selectFrom('vehicle_models').selectAll().orderBy('category').orderBy('price');
    if (q.category) qb = qb.where('category', '=', String(q.category).toUpperCase());
    if (q.tier) qb = qb.where('price_tier', '=', String(q.tier).toUpperCase());
    if (q.all !== '1') qb = qb.where('active', '=', true);
    const rows = await qb.execute();
    return { items: rows.map((m: any) => ({ code: m.code, name: m.hu_name || `${m.make} ${m.model}`, make: m.make, model: m.model, class: m.class, category: m.category, categoryHu: CATEGORY_HU[m.category], price: m.price,
      tier: m.price_tier, tierHu: TIER_HU[m.price_tier], fuelType: m.fuel_type, tankL: Number(m.tank_l), batteryKwh: Number(m.battery_kwh), consL100: Number(m.cons_l100), consKwh100: Number(m.cons_kwh100),
      powerKw: m.power_kw, topSpeed: m.top_speed, weightKg: m.weight_kg, seats: m.seats, yearFrom: m.year_from, licenseClass: m.license_class, licenseStatus: m.license_status, platformMap: m.platform_map,
      integrationStatus: m.integration_status, plateTemplate: m.plate_template, dealerSold: m.dealer_sold, serviceOnly: !!m.spec?.csak_intezmeny, spec: m.spec, active: m.active })),
      categories: CATEGORY_HU, tiers: TIER_HU };
  }
  plates() { return this.db.selectFrom('plate_templates').selectAll().orderBy('code').execute().then((items: any) => ({ items })); }
  /** tulajdonosi szerkesztés: minden mező indoklással; a meglévő járművek vételára és szerződései NEM változnak (csak a jövőbeli vásárlások ára) */
  async update(u: AuthUser, code: string, d: any) {
    if (!d?.reason || String(d.reason).trim().length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 5 karakter).');
    return this.c.tx(async (t) => {
      const m = await t.selectFrom('vehicle_models').selectAll().where('code', '=', String(code).toUpperCase()).forUpdate().executeTakeFirst(); if (!m) throw notFound('MODEL_NOT_FOUND', 'Nincs ilyen típus.');
      const set: any = {}; const camel = (k: string) => k.replace(/_([a-z0-9])/g, (_, x) => x.toUpperCase());
      for (const [k, f] of Object.entries(EDITABLE)) { const val = d[k] !== undefined ? d[k] : d[camel(k)]; if (val !== undefined) set[k] = f(val); }
      if (!Object.keys(set).length) throw bad('NOTHING_TO_UPDATE', 'Nincs módosítandó mező.');
      set.updated_at = new Date();
      await t.updateTable('vehicle_models').set(set).where('code', '=', m.code).execute();
      await this.c.log('auto.catalog_update', u.id, 'vehicle_model', m.code, { before: Object.fromEntries(Object.keys(set).map((k) => [k, m[k]])), after: set, reason: d.reason }, t);
      return { ok: true };
    });
  }
  async create(u: AuthUser, d: any) {
    if (!d?.reason || String(d.reason).trim().length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező.');
    if (!/^[A-Z0-9_]{3,30}$/.test(String(d.code || ''))) throw bad('BAD_CODE', 'Kód: 3–30 nagybetű/szám/aláhúzás.');
    if (d.licenseStatus === 'LICENCELT' && !d.licenseProof) throw bad('LICENSE_PROOF', 'Valódi márkához a felhasználási jog igazolása (licenseProof) kötelező.');
    return this.c.tx(async (t) => {
      await t.insertInto('vehicle_models').values({ code: d.code, make: String(d.make).slice(0, 40), model: String(d.model).slice(0, 60), class: d.class || 'KOMPAKT', price: BigInt(d.price).toString(), seats: Number(d.seats || 4), trunk_capacity_g: Number(d.trunkG || 200000),
        category: d.category || 'CIVIL', hu_name: d.huName || null, price_tier: d.tier || 'KOZEP', fuel_type: d.fuelType || 'BENZIN', tank_l: Number(d.tankL ?? 50), battery_kwh: Number(d.batteryKwh || 0), cons_l100: Number(d.consL100 ?? 7), cons_kwh100: Number(d.consKwh100 || 0),
        license_status: d.licenseStatus || 'SAJAT_FIKTIV', platform_map: EDITABLE.platform_map(d.platformMap || {}), integration_status: d.integrationStatus || 'CSAK_WEB', spec: JSON.stringify({ ...(d.spec || {}), licenseProof: d.licenseProof || null }) }).execute();
      await this.c.log('auto.catalog_create', u.id, 'vehicle_model', d.code, { ...d }, t);
      return { ok: true };
    });
  }
  /** járműstatisztikák (aggregált, személyes adat nélkül) */
  async stats() {
    const q = async (x: any) => (await x.execute(this.db)).rows;
    return {
      byStatus: await q(sql`SELECT status, count(*)::int n FROM vehicles GROUP BY 1 ORDER BY 1`),
      byCategory: await q(sql`SELECT m.category, count(*)::int n, round(avg(v.mileage_km))::int avg_km, round(avg(v.condition_pct))::int avg_condition FROM vehicles v JOIN vehicle_models m ON m.code = v.model_code WHERE v.status <> 'SCRAPPED' GROUP BY 1 ORDER BY 2 DESC`),
      byFuel: await q(sql`SELECT m.fuel_type, count(*)::int n FROM vehicles v JOIN vehicle_models m ON m.code = v.model_code WHERE v.status <> 'SCRAPPED' GROUP BY 1`),
      contracts: await q(sql`SELECT kind, status, count(*)::int n, COALESCE(sum(outstanding),0)::text outstanding FROM vehicle_contracts GROUP BY 1, 2 ORDER BY 1, 2`),
      usedStock: await q(sql`SELECT count(*) FILTER (WHERE sold_at IS NULL)::int listed, count(*) FILTER (WHERE sold_at IS NOT NULL)::int sold FROM used_car_stock`),
      fuel30d: await q(sql`SELECT fuel, round(sum(qty))::int qty, sum(total)::text total FROM fuel_sales WHERE at > now() - interval '30 days' GROUP BY 1`),
      accidents30d: await q(sql`SELECT count(*)::int n FROM vehicle_accidents WHERE at > now() - interval '30 days'`),
      claims: await q(sql`SELECT status, count(*)::int n, COALESCE(sum(paid),0)::text paid FROM insurance_claims GROUP BY 1`),
      starterBudget: await q(sql`SELECT period, allocated::text, committed::text FROM starter_lease_budget ORDER BY period DESC LIMIT 6`),
    };
  }
}
