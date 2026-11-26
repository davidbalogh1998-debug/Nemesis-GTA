import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { LifeCore } from './life.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, notFound } from '../common/errors';

/** Tulajdonos által szerkeszthető LIFE-katalógusok: tábla, kulcs, mezők (típussal és korlátokkal). */
const CATALOGS: Record<string, { table: string; key: string; fields: Record<string, { t: 'int' | 'num' | 'bool' | 'text' | 'json'; min?: number; max?: number }> }> = {
  consumables: { table: 'consumables', key: 'item_code', fields: { kcal: { t: 'int', min: 0, max: 5000 }, hunger: { t: 'int', min: -100, max: 100 }, thirst: { t: 'int', min: -100, max: 100 }, energy: { t: 'int', min: -100, max: 100 },
    stress: { t: 'int', min: -100, max: 100 }, alcohol_g: { t: 'num', min: 0, max: 100 }, spoil_hours: { t: 'int', min: 1, max: 100000 }, fridge_factor: { t: 'num', min: 1, max: 20 }, edible: { t: 'bool' }, effects: { t: 'json' } } },
  furniture: { table: 'furniture_defs', key: 'item_code', fields: { capacity_g: { t: 'int', min: 0, max: 10000000 }, power_w: { t: 'int', min: 0, max: 10000 }, water_l_per_use: { t: 'int', min: 0, max: 1000 }, kwh_per_use: { t: 'num', min: 0, max: 100 },
    comfort: { t: 'int', min: 0, max: 10 }, wear_per_use: { t: 'int', min: 0, max: 20 } } },
  clothing: { table: 'clothing_defs', key: 'item_code', fields: { style: { t: 'text' }, color: { t: 'text' }, warmth: { t: 'int', min: -2, max: 5 }, uniform_min_rank: { t: 'int', min: 0, max: 100 } } },
  phones: { table: 'phone_models', key: 'item_code', fields: { name: { t: 'text' }, battery_hours: { t: 'num', min: 1, max: 500 }, charge_pct_per_min: { t: 'num', min: 0.1, max: 50 }, features: { t: 'json' } } },
  courses: { table: 'courses', key: 'code', fields: { fee: { t: 'int', min: 0, max: 100000000 }, exam_fee: { t: 'int', min: 0, max: 100000000 }, lessons: { t: 'int', min: 1, max: 50 }, lesson_gap_min: { t: 'int', min: 0, max: 10080 },
    exam_pass_pct: { t: 'int', min: 1, max: 100 }, exam_questions: { t: 'int', min: 1, max: 50 }, retry_wait_min: { t: 'int', min: 0, max: 100000 }, required_skills: { t: 'json' }, active: { t: 'bool' } } },
  interactions: { table: 'interaction_defs', key: 'code', fields: { duration_ms: { t: 'int', min: 0, max: 3600000 }, cooldown_s: { t: 'int', min: 0, max: 86400 }, interruptible: { t: 'bool' }, config: { t: 'json' }, active: { t: 'bool' } } },
  skills: { table: 'skill_defs', key: 'code', fields: { daily_xp_cap: { t: 'int', min: 1, max: 100000 }, active: { t: 'bool' } } },
  items: { table: 'item_catalog', key: 'code', fields: { base_price: { t: 'int', min: 0, max: 1e12 }, sold_in_shops: { t: 'bool' }, active: { t: 'bool' } } },
};

/** OWNER CONTROL CENTER – LIFE: katalógusok szerkesztése (indoklással, auditálva), áttekintő statisztika. */
@Injectable()
export class LifeOwnerService {
  constructor(private k: LifeCore) {}
  private get db() { return this.k.db; }

  async overview() {
    const r = (await sql<any>`SELECT
      (SELECT count(*)::int FROM character_vitals) AS tracked, (SELECT count(*)::int FROM character_vitals WHERE life_state = 'DOWNED') AS downed,
      (SELECT count(*)::int FROM character_injuries WHERE status <> 'HEALED') AS injuries, (SELECT count(*)::int FROM incapacities WHERE ends_at > now() AND revoked_at IS NULL) AS incapacitated,
      (SELECT count(*)::int FROM consumption_log WHERE created_at > now() - interval '24 hours') AS consumed_24h, (SELECT count(*)::int FROM skill_xp_events WHERE created_at > now() - interval '24 hours') AS xp_events_24h,
      (SELECT COALESCE(sum(granted_xp),0)::int FROM skill_xp_events WHERE created_at > now() - interval '24 hours') AS xp_24h, (SELECT count(*)::int FROM skill_xp_events WHERE created_at > now() - interval '24 hours' AND granted_xp = 0) AS xp_blocked_24h,
      (SELECT count(*)::int FROM course_enrollments WHERE status IN ('ENROLLED','EXAM_READY')) AS enrollments, (SELECT count(*)::int FROM certificates WHERE status = 'VALID') AS certificates,
      (SELECT count(*)::int FROM property_furniture) AS furniture, (SELECT count(*)::int FROM phones) AS phones, (SELECT count(*)::int FROM phone_numbers WHERE status='ACTIVE') AS numbers,
      (SELECT count(*)::int FROM phone_messages WHERE created_at > now() - interval '24 hours') AS sms_24h, (SELECT count(*)::int FROM ic_relationships WHERE status = 'ACTIVE') AS relationships,
      (SELECT count(*)::int FROM reviews) AS reviews, (SELECT count(*)::int FROM reviews WHERE flagged) AS flagged_reviews, (SELECT count(*)::int FROM interaction_runs WHERE started_at > now() - interval '24 hours') AS interactions_24h,
      (SELECT count(*)::int FROM death_records WHERE status = 'REQUESTED') AS permadeath_pending, (SELECT count(*)::int FROM hu_assets) AS hu_assets`.execute(this.db)).rows[0];
    return r;
  }
  catalogs() { return Object.fromEntries(Object.entries(CATALOGS).map(([k, v]) => [k, { key: v.key, fields: v.fields }])); }
  async catalog(name: string) {
    const c = CATALOGS[name]; if (!c) throw notFound('CATALOG_NOT_FOUND', 'Nincs ilyen katalógus.');
    let q = this.db.selectFrom(`${c.table} as x`).selectAll('x');
    if (c.key === 'item_code') q = q.innerJoin('item_catalog as i', 'i.code', 'x.item_code').select(['i.name as item_name', 'i.base_price']);
    if (name === 'items') q = q.where((eb: any) => eb.or([eb('x.category', 'in', ['Élelmiszer', 'Ital', 'Egészség', 'Bútor', 'Ruházat']), eb('x.code', 'in', ['NEMESIS_N1', 'NEMESIS_N1_PRO', 'TELEFON', 'TOLTO', 'SIM_KARTYA'])]));
    return { key: c.key, fields: c.fields, items: await q.limit(500).execute() };
  }
  async update(u: AuthUser, name: string, key: string, d: { values: Record<string, any>; reason: string }) {
    const c = CATALOGS[name]; if (!c) throw notFound('CATALOG_NOT_FOUND', 'Nincs ilyen katalógus.');
    if (!d.reason || d.reason.trim().length < 5) throw bad('REASON_REQUIRED', 'A módosítás indoklása kötelező.');
    const set: any = {};
    for (const [f, v] of Object.entries(d.values || {})) {
      const def = c.fields[f]; if (!def) throw bad('BAD_FIELD', `Nem szerkeszthető mező: ${f}`);
      if (def.t === 'int' || def.t === 'num') { const n = Number(v); if (!Number.isFinite(n) || (def.t === 'int' && !Number.isInteger(n)) || n < (def.min ?? -Infinity) || n > (def.max ?? Infinity)) throw bad('BAD_VALUE', `${f}: ${def.min}–${def.max}`); set[f] = n; }
      else if (def.t === 'bool') set[f] = !!v;
      else if (def.t === 'json') { if (typeof v !== 'object' || v === null) throw bad('BAD_VALUE', `${f}: objektum kell`); set[f] = JSON.stringify(v); }
      else set[f] = String(v).slice(0, 120);
    }
    if (!Object.keys(set).length) throw bad('NOTHING', 'Nincs módosítandó mező.');
    return this.k.tx(async (t) => {
      const old = await t.selectFrom(c.table).selectAll().where(c.key, '=', key).forUpdate().executeTakeFirst();
      if (!old) throw notFound('NOT_FOUND', 'Nincs ilyen elem.');
      await t.updateTable(c.table).set(set).where(c.key, '=', key).execute();
      await this.k.log('life.catalog.update', u.id, c.table, key, { old: Object.fromEntries(Object.keys(set).map((f) => [f, old[f]])), new: d.values, reason: d.reason.trim() }, t);
      return { ok: true };
    });
  }
  async auditTrail(limit = 100) {
    return { items: await this.db.selectFrom('audit_log as a').leftJoin('users as u', 'u.id', 'a.actor_user_id').select(['a.action', 'a.target_type', 'a.target_id', 'a.data', 'a.created_at', 'u.username'])
      .where((eb: any) => eb.or([eb('a.action', 'like', 'life.%'), eb('a.action', 'like', 'sdk.%'), eb('a.action', 'like', 'module.%'), eb('a.action', '=', 'settings.update')])).orderBy('a.id', 'desc').limit(Math.min(limit, 500)).execute() };
  }
}
