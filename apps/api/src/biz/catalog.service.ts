import { Injectable } from '@nestjs/common';
import { BizCore } from './core';
import { AuthUser } from '../common/auth.decorators';
import { bad, notFound } from '../common/errors';

type Field = { t: 'str' | 'int' | 'big' | 'bool' | 'json' | 'arr' | 'num'; min?: number; max?: number; enum?: string[] };
/** Tulajdonos által szerkeszthető gazdasági katalógusok – oszloponként fehérlistázva és típusellenőrizve. */
const CATALOGS: Record<string, { table: string; pk: string; fields: Record<string, Field>; create?: string[] }> = {
  jobs: { table: 'job_types', pk: 'code', fields: {
    name: { t: 'str', min: 2, max: 80 }, default_rate: { t: 'big', min: 1 }, work_hours: { t: 'str', min: 1, max: 60 }, requirements: { t: 'json' },
    tools: { t: 'arr' }, permissions: { t: 'arr' }, levels: { t: 'json' }, active: { t: 'bool' }, pay_type: { t: 'str', enum: ['HOURLY', 'PIECE'] }, unit_name: { t: 'str', max: 40 } } },
  recipes: { table: 'recipes', pk: 'code', create: ['code', 'name', 'category', 'output_item', 'output_qty', 'inputs', 'duration_min'], fields: {
    name: { t: 'str', min: 2, max: 80 }, category: { t: 'str', min: 2, max: 40 }, output_item: { t: 'str', min: 2, max: 40 }, output_qty: { t: 'int', min: 1, max: 1000000 }, inputs: { t: 'json' },
    duration_min: { t: 'int', min: 1, max: 10080 }, labor_hours: { t: 'num', min: 0, max: 9999 }, energy_kwh: { t: 'int', min: 0, max: 1000000 }, extra_cost: { t: 'big', min: 0 },
    site_kind: { t: 'str', enum: ['FACTORY', 'FARM', 'SHOP', 'WAREHOUSE'] }, quality: { t: 'int', min: 1, max: 100 }, active: { t: 'bool' } } },
  products: { table: 'item_catalog', pk: 'code', create: ['code', 'name', 'category', 'weight_g', 'base_price'], fields: {
    name: { t: 'str', min: 2, max: 80 }, category: { t: 'str', min: 2, max: 40 }, weight_g: { t: 'int', min: 0, max: 10000000 }, base_price: { t: 'big', min: 0 }, sold_in_shops: { t: 'bool' },
    active: { t: 'bool' }, production_category: { t: 'str', max: 40 }, is_raw: { t: 'bool' }, unit: { t: 'str', min: 1, max: 10 }, stackable: { t: 'bool' }, max_stack: { t: 'int', min: 1, max: 1000000 },
    storage_class: { t: 'str', enum: ['SZARAZ', 'HUTOTT', 'FOLYEKONY', 'VESZELYES', 'OMLESZTETT'] } } },
  sources: { table: 'npc_sources', pk: 'code', create: ['code', 'name', 'item_code', 'unit_price', 'base_price', 'min_price', 'max_price', 'daily_limit', 'available'], fields: {
    name: { t: 'str', min: 2, max: 80 }, item_code: { t: 'str', min: 2, max: 40 }, unit_price: { t: 'big', min: 1 }, base_price: { t: 'big', min: 1 }, min_price: { t: 'big', min: 1 }, max_price: { t: 'big', min: 1 },
    daily_limit: { t: 'big', min: 0 }, available: { t: 'big', min: 0 }, active: { t: 'bool' } } },
  'loan-products': { table: 'loan_products', pk: 'code', fields: {
    name: { t: 'str', min: 2, max: 80 }, rate_bps: { t: 'int', min: 0, max: 10000 }, min_amount: { t: 'big', min: 1 }, max_amount: { t: 'big', min: 1 }, max_term_months: { t: 'int', min: 1, max: 360 },
    min_score: { t: 'int', min: 0, max: 1000 }, max_ltv_bps: { t: 'int', min: 0, max: 10000 }, late_fee_bps: { t: 'int', min: 0, max: 5000 }, active: { t: 'bool' } } },
};

@Injectable()
export class CatalogService {
  constructor(private k: BizCore) {}
  kinds() { return Object.keys(CATALOGS); }
  private cat(kind: string) { const c = CATALOGS[kind]; if (!c) throw notFound('CATALOG', 'Ismeretlen katalógus.'); return c; }
  async list(kind: string) { const c = this.cat(kind); return { kind, editable: Object.keys(c.fields), creatable: !!c.create, items: await (this.k.db as any).selectFrom(c.table).selectAll().orderBy(c.pk).execute() }; }

  private clean(c: (typeof CATALOGS)[string], data: Record<string, any>) {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(data)) {
      const f = c.fields[k];
      if (!f) throw bad('FIELD', `Nem szerkeszthető mező: ${k}`);
      switch (f.t) {
        case 'str': if (typeof v !== 'string' || v.length < (f.min ?? 0) || v.length > (f.max ?? 500) || (f.enum && !f.enum.includes(v))) throw bad('FIELD', `Érvénytelen érték: ${k}`); out[k] = v; break;
        case 'int': case 'num': if (typeof v !== 'number' || !isFinite(v) || (f.t === 'int' && !Number.isInteger(v)) || v < (f.min ?? -Infinity) || v > (f.max ?? Infinity)) throw bad('FIELD', `Érvénytelen szám: ${k}`); out[k] = v; break;
        case 'big': if (!/^\d{1,16}$/.test(String(v)) || BigInt(v) < BigInt(f.min ?? 0)) throw bad('FIELD', `Érvénytelen összeg: ${k}`); out[k] = String(v); break;
        case 'bool': if (typeof v !== 'boolean') throw bad('FIELD', `Logikai érték kell: ${k}`); out[k] = v; break;
        case 'arr': if (!Array.isArray(v) || v.some((x) => typeof x !== 'string') || v.length > 30) throw bad('FIELD', `Szöveglista kell: ${k}`); out[k] = v; break;
        case 'json': if (typeof v !== 'object' || v === null || JSON.stringify(v).length > 8000) throw bad('FIELD', `JSON kell: ${k}`); out[k] = JSON.stringify(v); break;
      }
    }
    if (out.min_price && out.max_price && BigInt(out.min_price) > BigInt(out.max_price)) throw bad('FIELD', 'min_price > max_price');
    return out;
  }
  async patch(u: AuthUser, kind: string, id: string, changes: Record<string, any>, reason: string) {
    const c = this.cat(kind);
    const set = this.clean(c, changes);
    if (!Object.keys(set).length) throw bad('EMPTY', 'Nincs változtatás.');
    if (c.table !== 'item_catalog') set.updated_at = new Date();
    const db = this.k.db as any;
    const before = await db.selectFrom(c.table).selectAll().where(c.pk, '=', id).executeTakeFirst();
    if (!before) throw notFound('NOT_FOUND', 'Nincs ilyen elem.');
    await db.updateTable(c.table).set(set).where(c.pk, '=', id).execute();
    const diff = Object.fromEntries(Object.keys(changes).map((k) => [k, { from: before[k], to: changes[k] }]));
    await this.k.audit.log(`catalog.${kind}.update`, { actor: u.id, targetType: c.table, targetId: id, data: { diff, reason } });
    return { ok: true };
  }
  async create(u: AuthUser, kind: string, data: Record<string, any>, reason: string) {
    const c = this.cat(kind);
    if (!c.create) throw bad('NOT_CREATABLE', 'Ebbe a katalógusba nem vehető fel új elem.');
    const { code, ...rest } = data;
    if (typeof code !== 'string' || !/^[A-Z0-9_]{2,40}$/.test(code)) throw bad('FIELD', 'A kód 2–40 nagybetű / szám / aláhúzás.');
    const row: Record<string, any> = { code, ...this.clean(c, rest) };
    for (const req of c.create) if (row[req] === undefined) throw bad('FIELD', `Kötelező mező: ${req}`);
    try { await (this.k.db as any).insertInto(c.table).values(row).execute(); }
    catch (e: any) { if (e?.code === '23505') throw bad('EXISTS', 'Ilyen kód már van.'); if (e?.code === '23503' || e?.code === '23514') throw bad('FIELD', 'Hivatkozási vagy értékhatár-hiba.'); throw e; }
    await this.k.audit.log(`catalog.${kind}.create`, { actor: u.id, targetType: c.table, targetId: code, data: { row, reason } });
    return { ok: true, code };
  }
}
