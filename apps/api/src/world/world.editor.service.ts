import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuthUser } from '../common/auth.decorators';
import { AutoCore, bad, conflict, notFound } from '../automotive/auto.core';
import { catalog } from '../fivem/fivem.catalog';
import { WorldService } from './world.service';

const reason = (d: any) => { if (!d?.reason || String(d.reason).trim().length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 5 karakter).'); return String(d.reason).trim(); };
const num = (v: any) => (v === null || v === undefined ? v : Number(v));
/** virtuális cím: „IRSZ Település, Közterület házszám.” – pl. „1051 Budapest, Nádor utca 12.” */
export const ADDRESS_RE = /^[^,]{2,60}, [^,]{2,80} [0-9]{1,4}(\/[A-Z]|[A-Z])?\.$/;
const coordOk = (x: any, y: any) => typeof x === 'number' && typeof y === 'number' && isFinite(x) && isFinite(y) && x >= 0 && x <= 1100 && y >= 0 && y <= 1100;

type Entity = 'PLACE' | 'BUILDING' | 'ENTRANCE' | 'POINT' | 'AD_SURFACE';
const TABLE: Record<Entity, string> = { PLACE: 'world_places', BUILDING: 'world_buildings', ENTRANCE: 'world_entrances', POINT: 'world_points', AD_SURFACE: 'ad_surfaces' };
const PREFIX: Record<Entity, RegExp> = { PLACE: /^HW-[A-Z]{2,4}-[0-9]{4,6}$/, BUILDING: /^HW-EP-[0-9]{5}$/, ENTRANCE: /^HW-BJ-[0-9]{5}$/, POINT: /^HW-IP-[0-9]{5}$/, AD_SURFACE: /^HW-RF-[0-9]{4}$/ };
const EDITABLE: Record<Entity, string[]> = {
  PLACE: ['kind', 'name_hu', 'parent_code', 'county', 'settlement', 'district', 'postcode', 'address', 'x', 'y', 'geom', 'tags', 'status'],
  BUILDING: ['name_hu', 'function', 'place_code', 'postcode', 'address', 'operator_type', 'institution_brand', 'institution_code', 'retail_brand', 'opening_hours', 'services', 'access', 'assets', 'x', 'y', 'status'],
  ENTRANCE: ['building_code', 'name_hu', 'kind', 'access', 'x', 'y'],
  POINT: ['building_code', 'place_code', 'kind', 'name_hu', 'service_route', 'access', 'x', 'y', 'active'],
  AD_SURFACE: ['kind', 'name_hu', 'place_code', 'building_code', 'x', 'y', 'daily_fee', 'size_px', 'game_display', 'active'],
};
const JSONCOLS = new Set(['geom', 'tags', 'opening_hours', 'services', 'access']);

/**
 * CORE 12.0 – HUNGARIAN WORLD EDITOR (tulajdonosi): szerkesztés indoklással és változásnaplóval, publikálás előtti ellenőrzés,
 * verziók (publikált pillanatképek), visszaállítás, import/export, platformleképezés, reklám- és arculat-moderálás.
 * A szerkesztő NEM módosítja a játék fizikai világát: a játékadapter a publikált verziót külön ellenőrzi és alkalmazza.
 */
@Injectable()
export class WorldEditorService {
  constructor(public c: AutoCore, private w: WorldService) {}
  get db() { return this.c.db; }

  private entity(e: string): Entity { const x = String(e || '').toUpperCase(); if (!(x in TABLE)) throw bad('BAD_ENTITY', 'Ismeretlen elemtípus.'); return x as Entity; }
  private async logChange(t: any, entity: string, code: string, action: string, before: any, after: any, why: string, actor: string) {
    await t.insertInto('world_change_log').values({ entity, entity_code: code, action, before: before ? JSON.stringify(before) : null, after: after ? JSON.stringify(after) : null, reason: why, actor_user_id: actor }).execute();
  }
  /** egy elem mezőinek ellenőrzése (létrehozásnál és módosításnál is) */
  async validateRow(t: any, ent: Entity, row: any) {
    if (row.x !== undefined || row.y !== undefined) {
      if (ent !== 'AD_SURFACE' || row.x !== null || row.y !== null) if (!coordOk(row.x, row.y)) throw bad('BAD_COORD', 'Érvénytelen koordináta (a magyar térkép 0–1100 egységében).');
    }
    if ((ent === 'BUILDING') && row.address !== undefined) {
      if (!ADDRESS_RE.test(String(row.address))) throw bad('BAD_ADDRESS', 'Hibás cím. Formátum: „Település, Közterület házszám.” (pl. „Budapest, Nádor utca 12.”).');
      if (!/^[1-9][0-9]{3}$/.test(String(row.postcode ?? ''))) throw bad('BAD_POSTCODE', 'Az irányítószám négy számjegy.');
      const dup = await t.selectFrom('world_buildings').select('code').where('postcode', '=', row.postcode).where('address', '=', row.address).where('code', '<>', row.code || '').where('status', '<>', 'RETIRED').executeTakeFirst();
      if (dup) throw conflict('ADDRESS_TAKEN', `Ez a cím már foglalt (${dup.code}).`);
    }
    if (ent === 'PLACE' && row.address !== undefined && (String(row.address).length < 3 || String(row.address).length > 200)) throw bad('BAD_ADDRESS', 'A helyszín címe 3–200 karakter.');
    if (ent === 'PLACE' && row.postcode !== undefined && row.postcode !== null && !/^[1-9][0-9]{3}$/.test(String(row.postcode))) throw bad('BAD_POSTCODE', 'Az irányítószám négy számjegy.');
    if (row.name_hu !== undefined && (String(row.name_hu).trim().length < 2 || String(row.name_hu).length > 120)) throw bad('BAD_NAME', 'A név 2–120 karakter.');
    if (ent === 'BUILDING' && row.assets) for (const a of row.assets) {
      const r = await t.selectFrom('asset_registry').select(['id', 'enabled']).where('id', '=', a).executeTakeFirst();
      if (!r) throw bad('MISSING_ASSET', `Ismeretlen grafikai eszköz: ${a}.`);
    }
    if (ent === 'AD_SURFACE' && row.daily_fee !== undefined && !(Number(row.daily_fee) > 0)) throw bad('BAD_FEE', 'A napidíj pozitív egész NFt.');
  }

  // ---------------- szerkesztés ----------------
  async upsert(u: AuthUser, entity: string, code: string | null, d: any) {
    const ent = this.entity(entity); const why = reason(d); const data = d.data || {};
    return this.c.tx(async (t) => {
      const table = TABLE[ent];
      const before = code ? await t.selectFrom(table).selectAll().where('code', '=', String(code).toUpperCase()).forUpdate().executeTakeFirst() : null;
      if (code && !before) throw notFound('NOT_FOUND', 'Nincs ilyen elem.');
      const row: any = {};
      for (const k of EDITABLE[ent]) if (data[k] !== undefined) row[k] = JSONCOLS.has(k) && data[k] !== null && typeof data[k] === 'object' ? JSON.stringify(data[k]) : data[k];
      if (!before) {
        const c = String(data.code || '').toUpperCase();
        if (!PREFIX[ent].test(c)) throw bad('BAD_CODE', `Érvénytelen azonosító (${PREFIX[ent].source}).`);
        const dup = await t.selectFrom(table).select('code').where('code', '=', c).executeTakeFirst();
        if (dup) throw conflict('DUPLICATE_CODE', `Ez az azonosító már létezik: ${c}.`);
        row.code = c;
        if (ent === 'PLACE') { row.source = 'TULAJDONOS'; row.status = row.status || 'DRAFT'; }
        if (ent === 'BUILDING') { row.status = row.status || 'DRAFT'; row.operator_type = row.operator_type || 'NINCS'; }
      }
      await this.validateRow(t, ent, { ...(before || {}), ...(before && before.x !== undefined ? { x: num(before.x), y: num(before.y) } : {}), ...data, code: row.code || before?.code });
      if (['PLACE', 'BUILDING'].includes(ent)) { row.updated_by = u.id; row.updated_at = new Date(); if (before) row.version = (before.version || 1) + 1; }
      if (before) await t.updateTable(table).set(row).where('code', '=', before.code).execute();
      else await t.insertInto(table).values(row).execute();
      const after = await t.selectFrom(table).selectAll().where('code', '=', row.code || before.code).executeTakeFirst();
      await this.logChange(t, ent, after.code, before ? 'UPDATE' : 'CREATE', before, after, why, u.id);
      await this.c.log(`world.${before ? 'update' : 'create'}`, u.id, ent.toLowerCase(), after.code, { reason: why }, t);
      return { ok: true, entity: ent, code: after.code, item: after, note: 'Szerkesztői (vázlat) módosítás – a játékban csak publikálás és a játékadapter ellenőrzése után jelenik meg.' };
    });
  }
  async retire(u: AuthUser, entity: string, code: string, d: any) {
    const ent = this.entity(entity); const why = reason(d);
    return this.c.tx(async (t) => {
      const table = TABLE[ent];
      const before = await t.selectFrom(table).selectAll().where('code', '=', String(code).toUpperCase()).forUpdate().executeTakeFirst();
      if (!before) throw notFound('NOT_FOUND', 'Nincs ilyen elem.');
      if (ent === 'PLACE' || ent === 'BUILDING') await t.updateTable(table).set({ status: 'RETIRED', updated_at: new Date(), updated_by: u.id }).where('code', '=', before.code).execute();
      else if (ent === 'POINT' || ent === 'AD_SURFACE') await t.updateTable(table).set({ active: false }).where('code', '=', before.code).execute();
      else await t.deleteFrom(table).where('code', '=', before.code).execute();
      await this.logChange(t, ent, before.code, 'RETIRE', before, null, why, u.id);
      await this.c.log('world.retire', u.id, ent.toLowerCase(), before.code, { reason: why }, t);
      return { ok: true };
    });
  }
  /** platformleképezés (FiveM): csak ismert katalóguspont vagy a GTA V térkép tartományán belüli koordináta; GTA VI tiltott (nincs hivatalos azonosító) */
  async setPlatformMap(u: AuthUser, entity: string, code: string, d: any) {
    const ent = this.entity(entity); const why = reason(d);
    const platform = String(d.platform || 'FIVEM').toUpperCase();
    if (platform === 'GTA6') throw bad('NO_FAKE_GTA6_ID', 'GTA VI leképezés nem adható meg: nincs hivatalos azonosító/eszköz (BLOCKED_BY_GTA_VI).');
    if (platform !== 'FIVEM') throw bad('BAD_PLATFORM', 'Ismeretlen platform.');
    const x = Number(d.x), y = Number(d.y), z = Number(d.z);
    if (![x, y, z].every(isFinite) || x < -4500 || x > 4500 || y < -4500 || y > 8500 || z < -200 || z > 1500) throw bad('BAD_ADAPTER_MAPPING', 'A FiveM-koordináta a GTA V térkép tartományán kívül esik.');
    if (d.catalogPoint && ![...catalog().points, ...catalog().taxi, ...catalog().truck].some((p: any) => p.code === d.catalogPoint)) throw bad('BAD_ADAPTER_MAPPING', `Ismeretlen FiveM-katalóguspont: ${d.catalogPoint}.`);
    return this.c.tx(async (t) => {
      const target = await t.selectFrom(TABLE[ent]).select('code').where('code', '=', String(code).toUpperCase()).executeTakeFirst();
      if (!target) throw notFound('NOT_FOUND', 'Nincs ilyen elem.');
      const before = await t.selectFrom('world_platform_map').selectAll().where('entity', '=', ent).where('entity_code', '=', target.code).where('platform', '=', 'FIVEM').executeTakeFirst();
      const row = { entity: ent, entity_code: target.code, platform: 'FIVEM', x, y, z, heading: d.heading !== undefined ? Number(d.heading) : null, catalog_point: d.catalogPoint || null,
        verified: !!d.verified, verified_note: d.verified ? String(d.verifiedNote || '').slice(0, 200) || 'Valódi kliensben ellenőrizve' : 'Kliensben még nem ellenőrzött', updated_at: new Date() };
      if (d.verified && String(d.verifiedNote || '').trim().length < 10) throw bad('VERIFY_NOTE_REQUIRED', 'Az „ellenőrzött” jelöléshez a valódi klienses ellenőrzés leírása kötelező (min. 10 karakter).');
      await t.insertInto('world_platform_map').values(row).onConflict((oc: any) => oc.columns(['entity', 'entity_code', 'platform']).doUpdateSet(row)).execute();
      await this.logChange(t, 'PLATFORM_MAP', `${ent}:${target.code}`, before ? 'UPDATE' : 'CREATE', before, row, why, u.id);
      await this.c.log('world.platform_map', u.id, ent.toLowerCase(), target.code, { reason: why, platform }, t);
      return { ok: true };
    });
  }

  // ---------------- publikálás előtti ellenőrzés ----------------
  async validate(t?: any) {
    const q = t || this.db; const errors: any[] = []; const warnings: any[] = [];
    const bld = await q.selectFrom('world_buildings').selectAll().where('status', '<>', 'RETIRED').execute();
    for (const b of bld) {
      if (!ADDRESS_RE.test(b.address)) errors.push({ code: 'BAD_ADDRESS', entity: 'BUILDING', id: b.code, msg: b.address });
      if (!coordOk(Number(b.x), Number(b.y))) errors.push({ code: 'BAD_COORD', entity: 'BUILDING', id: b.code });
      for (const a of b.assets || []) {
        const r = await q.selectFrom('asset_registry').select(['enabled', 'last_check']).where('id', '=', a).executeTakeFirst();
        if (!r) errors.push({ code: 'MISSING_ASSET', entity: 'BUILDING', id: b.code, asset: a });
        else if (!r.enabled) warnings.push({ code: 'ASSET_DISABLED', entity: 'BUILDING', id: b.code, asset: a });
      }
    }
    const noEntr = await q.selectFrom('world_buildings as b').select('b.code').where('b.status', '=', 'PUBLISHED')
      .where(({ not, exists, selectFrom }: any) => not(exists(selectFrom('world_entrances as e').select('e.code').whereRef('e.building_code', '=', 'b.code')))).execute();
    for (const b of noEntr) errors.push({ code: 'NO_ENTRANCE', entity: 'BUILDING', id: b.code });
    const dupAddr = await sql<any>`SELECT postcode, address, array_agg(code) codes FROM world_buildings WHERE status <> 'RETIRED' GROUP BY 1, 2 HAVING count(*) > 1`.execute(q);
    for (const r of dupAddr.rows) errors.push({ code: 'DUPLICATE_ADDRESS', entity: 'BUILDING', id: r.codes.join(','), msg: `${r.postcode} ${r.address}` });
    const badParent = await sql<any>`SELECT p.code FROM world_places p LEFT JOIN world_places q ON q.code = p.parent_code WHERE p.parent_code IS NOT NULL AND (q.code IS NULL OR q.status = 'RETIRED') AND p.status <> 'RETIRED'`.execute(q);
    for (const r of badParent.rows) errors.push({ code: 'BAD_PARENT', entity: 'PLACE', id: r.code });
    const orphanPts = await sql<any>`SELECT p.code FROM world_points p LEFT JOIN world_buildings b ON b.code = p.building_code WHERE p.active AND p.building_code IS NOT NULL AND (b.code IS NULL OR b.status = 'RETIRED')`.execute(q);
    for (const r of orphanPts.rows) errors.push({ code: 'ORPHAN_POINT', entity: 'POINT', id: r.code });
    const surfNoLoc = await sql<any>`SELECT code FROM ad_surfaces WHERE active AND kind NOT IN ('WEB','TELEFON') AND x IS NULL AND building_code IS NULL AND NOT EXISTS (SELECT 1 FROM world_platform_map m WHERE m.entity = 'AD_SURFACE' AND m.entity_code = ad_surfaces.code)`.execute(q);
    for (const r of surfNoLoc.rows) errors.push({ code: 'SURFACE_NO_LOCATION', entity: 'AD_SURFACE', id: r.code });
    const unverified = await q.selectFrom('world_platform_map').select(sql<number>`count(*)::int`.as('n')).where('verified', '=', false).executeTakeFirst();
    if (unverified?.n) warnings.push({ code: 'FIVEM_UNVERIFIED', count: unverified.n, msg: 'A FiveM-koordináták kliensben nem ellenőrzöttek – a játékadapter csak „ellenőrizetlen” jelöléssel alkalmazza.' });
    const drafts = await q.selectFrom('world_buildings').select(sql<number>`count(*)::int`.as('n')).where('status', '=', 'DRAFT').executeTakeFirst();
    if (drafts?.n) warnings.push({ code: 'DRAFTS', count: drafts.n, msg: 'Vázlat állapotú épületek nem kerülnek a publikált verzióba.' });
    return { ok: errors.length === 0, errors, warnings, checkedAt: new Date().toISOString() };
  }

  private async snapshot(t: any) {
    const r = await sql<any>`SELECT jsonb_build_object(
      'places', (SELECT COALESCE(jsonb_agg(to_jsonb(p) - 'created_at' - 'updated_at' - 'updated_by' ORDER BY code), '[]') FROM world_places p WHERE status <> 'DRAFT'),
      'buildings', (SELECT COALESCE(jsonb_agg(to_jsonb(b) - 'created_at' - 'updated_at' - 'updated_by' - 'map_location_id' ORDER BY code), '[]') FROM world_buildings b WHERE status <> 'DRAFT'),
      'entrances', (SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY code), '[]') FROM world_entrances e),
      'points', (SELECT COALESCE(jsonb_agg(to_jsonb(p) ORDER BY code), '[]') FROM world_points p),
      'adSurfaces', (SELECT COALESCE(jsonb_agg(to_jsonb(s) ORDER BY code), '[]') FROM ad_surfaces s),
      'platformMap', (SELECT COALESCE(jsonb_agg(to_jsonb(m) - 'updated_at' ORDER BY entity, entity_code), '[]') FROM world_platform_map m)) s`.execute(t);
    return r.rows[0].s;
  }
  async publish(u: AuthUser, d: any) {
    const why = reason(d);
    return this.c.tx(async (t) => {
      await this.c.lock(t, 'world:publish');
      const checks = await this.validate(t);
      if (!checks.ok) throw conflict('WORLD_INVALID', `Publikálás előtti ellenőrzés: ${checks.errors.length} hiba (${[...new Set(checks.errors.map((e: any) => e.code))].join(', ')}).`);
      const v = Number((await sql<any>`SELECT COALESCE(max(version), 0) + 1 AS v FROM world_versions`.execute(t)).rows[0].v);
      await t.insertInto('world_versions').values({ version: v, note: why, snapshot: JSON.stringify(await this.snapshot(t)), checks: JSON.stringify(checks), published: true, created_by: u.id }).execute();
      await this.c.log('world.publish', u.id, 'world_version', String(v), { reason: why, warnings: checks.warnings.length }, t);
      return { ok: true, version: v, warnings: checks.warnings, note: 'Publikálva. A játék fizikai világát a játékadapter külön ellenőrzi és alkalmazza – a weben ez nem történik meg automatikusan.' };
    });
  }
  async versions() {
    return { items: await this.db.selectFrom('world_versions as v').leftJoin('users as u', 'u.id', 'v.created_by')
      .select(['v.version', 'v.note', 'v.published', 'v.restored_from', 'v.created_at', 'u.username', sql<any>`v.checks->'warnings'`.as('warnings'),
        sql<number>`jsonb_array_length(v.snapshot->'places')`.as('places'), sql<number>`jsonb_array_length(v.snapshot->'buildings')`.as('buildings')]).orderBy('v.version', 'desc').execute() };
  }
  async latestPublished() {
    return this.db.selectFrom('world_versions').selectAll().where('published', '=', true).orderBy('version', 'desc').limit(1).executeTakeFirst();
  }
  /** visszaállítás: a kiválasztott verzió pillanatképe kerül vissza az élő táblákba, majd új publikált verzió készül (restored_from) */
  async restore(u: AuthUser, version: number, d: any) {
    const why = reason(d);
    return this.c.tx(async (t) => {
      await this.c.lock(t, 'world:publish');
      const v = await t.selectFrom('world_versions').selectAll().where('version', '=', Number(version)).executeTakeFirst();
      if (!v) throw notFound('VERSION_NOT_FOUND', 'Nincs ilyen verzió.');
      const s = v.snapshot as any;
      await this.applySnapshot(t, s, u.id);
      const next = Number((await sql<any>`SELECT COALESCE(max(version), 0) + 1 AS v FROM world_versions`.execute(t)).rows[0].v);
      const checks = await this.validate(t);
      await t.insertInto('world_versions').values({ version: next, note: `Visszaállítás: ${v.version}. verzió – ${why}`.slice(0, 300), snapshot: JSON.stringify(await this.snapshot(t)), checks: JSON.stringify(checks),
        published: checks.ok, restored_from: v.version, created_by: u.id }).execute();
      await this.logChange(t, 'WORLD', String(v.version), 'RESTORE', null, { newVersion: next }, why, u.id);
      await this.c.log('world.restore', u.id, 'world_version', String(v.version), { reason: why, newVersion: next }, t);
      return { ok: true, restoredFrom: v.version, version: next, published: checks.ok };
    });
  }
  /** pillanatkép alkalmazása (visszaállítás és import): kódonkénti upsert; a pillanatképben nem szereplő szerkesztői elem visszavonásra kerül */
  private async applySnapshot(t: any, s: any, actor: string) {
    const up = async (table: string, rows: any[], cols: string[]) => {
      for (const r of rows || []) {
        const row: any = {}; for (const k of cols) if (r[k] !== undefined) row[k] = JSONCOLS.has(k) && r[k] !== null && typeof r[k] === 'object' ? JSON.stringify(r[k]) : r[k];
        if (table === 'world_buildings' && row.assets && !Array.isArray(row.assets)) row.assets = [];
        await t.insertInto(table).values(row).onConflict((oc: any) => oc.column('code').doUpdateSet(row)).execute();
      }
    };
    await sql`SET CONSTRAINTS ALL DEFERRED`.execute(t);
    await up('world_places', s.places, ['code', 'kind', 'name_hu', 'original_name', 'original_source', 'parent_code', 'county', 'settlement', 'district', 'postcode', 'address', 'x', 'y', 'geom', 'tags', 'source', 'status', 'version']);
    await up('world_buildings', s.buildings, ['code', 'name_hu', 'function', 'place_code', 'postcode', 'address', 'operator_type', 'institution_brand', 'institution_code', 'retail_brand', 'business_id', 'opening_hours', 'services', 'access', 'assets', 'interior', 'x', 'y', 'status', 'version']);
    await up('world_entrances', s.entrances, ['code', 'building_code', 'name_hu', 'kind', 'access', 'x', 'y']);
    await up('world_points', s.points, ['code', 'building_code', 'place_code', 'kind', 'name_hu', 'service_route', 'access', 'x', 'y', 'active']);
    await up('ad_surfaces', s.adSurfaces, ['code', 'kind', 'name_hu', 'place_code', 'building_code', 'x', 'y', 'daily_fee', 'size_px', 'game_display', 'active']);
    const keep = (rows: any[]) => (rows || []).map((r: any) => r.code);
    const pc = keep(s.places), bc = keep(s.buildings);
    if (pc.length) await t.updateTable('world_places').set({ status: 'RETIRED', updated_by: actor }).where('code', 'not in', pc).where('status', '<>', 'RETIRED').execute();
    if (bc.length) await t.updateTable('world_buildings').set({ status: 'RETIRED', updated_by: actor }).where('code', 'not in', bc).where('status', '<>', 'RETIRED').execute();
    const ec = keep(s.entrances); if (ec.length) await t.deleteFrom('world_entrances').where('code', 'not in', ec).execute();
    const ptc = keep(s.points); if (ptc.length) await t.updateTable('world_points').set({ active: false }).where('code', 'not in', ptc).execute();
    if (s.platformMap) {
      await t.deleteFrom('world_platform_map').execute();
      for (const m of s.platformMap) await t.insertInto('world_platform_map').values({ entity: m.entity, entity_code: m.entity_code, platform: m.platform, x: m.x, y: m.y, z: m.z, heading: m.heading,
        catalog_point: m.catalog_point, verified: !!m.verified, verified_note: m.verified_note }).execute();
    }
  }
  async exportWorld() { return { format: 'NEMESIS-WORLD-1', exportedAt: new Date().toISOString(), engine: '12.0.0', data: await this.snapshot(this.db) }; }
  /** import: formátum- és tartalomellenőrzés; dryRun=true esetén csak az eredményt adja vissza (semmi nem változik) */
  async importWorld(u: AuthUser, d: any) {
    const why = reason(d);
    const p = d.payload; if (!p || p.format !== 'NEMESIS-WORLD-1' || !p.data) throw bad('BAD_IMPORT', 'Ismeretlen importformátum (NEMESIS-WORLD-1 kell).');
    const s = p.data; const errs: any[] = [];
    const codes = new Set<string>();
    for (const [ent, key] of [['PLACE', 'places'], ['BUILDING', 'buildings'], ['ENTRANCE', 'entrances'], ['POINT', 'points'], ['AD_SURFACE', 'adSurfaces']] as [Entity, string][]) {
      for (const r of s[key] || []) {
        if (!PREFIX[ent].test(String(r.code))) errs.push({ code: 'BAD_CODE', id: r.code });
        if (codes.has(`${ent}:${r.code}`)) errs.push({ code: 'DUPLICATE_CODE', id: r.code }); codes.add(`${ent}:${r.code}`);
        if (r.x !== undefined && r.x !== null && !coordOk(Number(r.x), Number(r.y))) errs.push({ code: 'BAD_COORD', id: r.code });
        if (ent === 'BUILDING' && !ADDRESS_RE.test(String(r.address))) errs.push({ code: 'BAD_ADDRESS', id: r.code });
      }
    }
    for (const m of s.platformMap || []) if (m.platform === 'GTA6') errs.push({ code: 'NO_FAKE_GTA6_ID', id: m.entity_code });
    const summary = { places: (s.places || []).length, buildings: (s.buildings || []).length, entrances: (s.entrances || []).length, points: (s.points || []).length, adSurfaces: (s.adSurfaces || []).length };
    if (errs.length) return { ok: false, applied: false, errors: errs.slice(0, 100), summary };
    if (d.dryRun) return { ok: true, applied: false, summary };
    return this.c.tx(async (t) => {
      await this.c.lock(t, 'world:publish');
      await this.applySnapshot(t, s, u.id);
      const checks = await this.validate(t);
      await this.logChange(t, 'WORLD', 'IMPORT', 'IMPORT', null, summary, why, u.id);
      await this.c.log('world.import', u.id, 'world', 'IMPORT', { reason: why, summary, ok: checks.ok }, t);
      return { ok: true, applied: true, summary, checks, note: 'Importálva vázlatként – a játékban publikálás után jelenik meg.' };
    });
  }
  async changeLog(q: { entity?: string; code?: string; limit?: any }) {
    let qb = this.db.selectFrom('world_change_log as l').leftJoin('users as u', 'u.id', 'l.actor_user_id').select(['l.id', 'l.entity', 'l.entity_code', 'l.action', 'l.reason', 'l.created_at', 'u.username', 'l.before', 'l.after']);
    if (q.entity) qb = qb.where('l.entity', '=', String(q.entity).toUpperCase());
    if (q.code) qb = qb.where('l.entity_code', '=', String(q.code).toUpperCase());
    return { items: await qb.orderBy('l.id', 'desc').limit(Math.min(500, parseInt(q.limit || '100', 10) || 100)).execute() };
  }
  /** szerkesztői rétegek a vizuális szerkesztőnek (a magyar térkép koordinátáiban) */
  async layers(q: { layer?: string; q?: string; bbox?: string }) {
    const layer = String(q.layer || 'BUILDING').toUpperCase();
    const bb = (q.bbox || '').split(',').map(Number); const hasBB = bb.length === 4 && bb.every(isFinite);
    const sel: Record<string, any> = {
      BUILDING: this.db.selectFrom('world_buildings').select(['code', 'name_hu as name', 'function as kind', 'x', 'y', 'status', 'address']),
      PLACE: this.db.selectFrom('world_places').select(['code', 'name_hu as name', 'kind', 'x', 'y', 'status', 'address']),
      ENTRANCE: this.db.selectFrom('world_entrances').select(['code', 'name_hu as name', 'kind', 'x', 'y', sql<string>`'PUBLISHED'`.as('status'), 'building_code as address']),
      POINT: this.db.selectFrom('world_points').select(['code', 'name_hu as name', 'kind', 'x', 'y', sql<string>`CASE WHEN active THEN 'PUBLISHED' ELSE 'RETIRED' END`.as('status'), 'service_route as address']),
      AD_SURFACE: this.db.selectFrom('ad_surfaces').select(['code', 'name_hu as name', 'kind', 'x', 'y', sql<string>`CASE WHEN active THEN 'PUBLISHED' ELSE 'RETIRED' END`.as('status'), 'size_px as address']).where('x', 'is not', null),
    };
    let qb = sel[layer]; if (!qb) throw bad('BAD_LAYER', 'Ismeretlen réteg.');
    if (hasBB) qb = qb.where('x', '>=', bb[0]).where('y', '>=', bb[1]).where('x', '<=', bb[2]).where('y', '<=', bb[3]);
    if (q.q && String(q.q).length >= 2) qb = qb.where(sql`lower(name_hu)`, 'like', `%${String(q.q).toLowerCase().replace(/[%_]/g, '')}%`);
    const rows = await qb.orderBy('code').limit(layer === 'PLACE' ? 2000 : 1000).execute();
    return { layer, items: rows.map((r: any) => ({ ...r, x: num(r.x), y: num(r.y) })) };
  }

  // ---------------- moderáció ----------------
  async adsForModeration(q: { status?: string }) {
    await this.w.expireAds();
    let qb = this.db.selectFrom('ad_campaigns as a').innerJoin('businesses as b', 'b.id', 'a.business_id').innerJoin('ad_surfaces as s', 's.code', 'a.surface_code')
      .select(['a.public_id', 'a.title', 'a.status', 'a.fee', 'a.days', 'a.starts_at', 'a.ends_at', 'a.asset_id', 'a.moderation_note', 'b.name as business', 's.name_hu as surface', 's.kind']);
    if (q.status) qb = qb.where('a.status', '=', String(q.status).toUpperCase());
    return { items: await qb.orderBy('a.id', 'desc').limit(200).execute() };
  }
  async decideAd(u: AuthUser, id: string, d: any) {
    const why = reason(d); const approve = !!d.approve;
    return this.c.tx(async (t) => {
      await this.w.expireAds(t);
      const a = await t.selectFrom('ad_campaigns').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
      if (!a) throw notFound('AD_NOT_FOUND', 'Nincs ilyen kampány.');
      if (a.status !== 'BEKULDVE') throw conflict('AD_NOT_PENDING', `A kampány már el van bírálva (${a.status}).`);
      if (approve) {
        if (new Date(a.ends_at) <= new Date()) throw conflict('AD_EXPIRED', 'A kért megjelenési időszak már lejárt – nem hagyható jóvá.');
        const asset = await t.selectFrom('asset_registry').select('enabled').where('id', '=', a.asset_id).executeTakeFirst();
        if (!asset?.enabled) throw conflict('ASSET_DISABLED', 'A grafika időközben letiltásra került.');
        try { await t.updateTable('ad_campaigns').set({ status: 'JOVAHAGYVA', moderation_note: why, moderated_by: u.id, moderated_at: new Date() }).where('id', '=', a.id).execute(); }
        catch (e: any) { if (e?.code === '23P01') throw conflict('SURFACE_BUSY', 'A felület ebben az időszakban már foglalt (másik jóváhagyott kampány).'); throw e; }
      } else {
        const r = await this.w.refund(t, a, u.id, 'Hirdetés elutasítva (moderáció)');
        await t.updateTable('ad_campaigns').set({ status: 'ELUTASITVA', refund_entry_id: r.id, moderation_note: why, moderated_by: u.id, moderated_at: new Date() }).where('id', '=', a.id).execute();
      }
      await this.c.log(approve ? 'world.ad_approve' : 'world.ad_reject', u.id, 'ad_campaign', a.public_id, { reason: why }, t);
      return { ok: true, status: approve ? 'JOVAHAGYVA' : 'ELUTASITVA', refunded: approve ? '0' : String(a.fee) };
    });
  }
  async brandings(q: { status?: string }) {
    let qb = this.db.selectFrom('business_brandings as r').innerJoin('businesses as b', 'b.id', 'r.business_id').select(['r.public_id', 'r.display_name', 'r.colors', 'r.tagline', 'r.status', 'r.retail_brand_code', 'r.moderation_note', 'r.created_at', 'b.name as business', 'b.public_id as business_public_id']);
    if (q.status) qb = qb.where('r.status', '=', String(q.status).toUpperCase());
    return { items: await qb.orderBy('r.id', 'desc').limit(200).execute() };
  }
  async decideBranding(u: AuthUser, id: string, d: any) {
    const why = reason(d); const approve = !!d.approve;
    return this.c.tx(async (t) => {
      const r = await t.selectFrom('business_brandings').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
      if (!r) throw notFound('BRANDING_NOT_FOUND', 'Nincs ilyen kérelem.');
      if (r.status !== 'BEKULDVE') throw conflict('BRANDING_DECIDED', 'A kérelem már el van bírálva.');
      if (approve) await t.updateTable('business_brandings').set({ status: 'VISSZAVONVA' }).where('business_id', '=', r.business_id).where('status', '=', 'JOVAHAGYVA').execute();
      await t.updateTable('business_brandings').set({ status: approve ? 'JOVAHAGYVA' : 'ELUTASITVA', moderation_note: why, moderated_by: u.id, moderated_at: new Date() }).where('id', '=', r.id).execute();
      await this.c.log(approve ? 'world.branding_approve' : 'world.branding_reject', u.id, 'business_branding', r.public_id, { reason: why }, t);
      return { ok: true, status: approve ? 'JOVAHAGYVA' : 'ELUTASITVA' };
    });
  }

  /** játékadapter (FiveM): a legutóbbi PUBLIKÁLT verzió FiveM-leképezett elemei – a kliens ezeket külön ellenőrzi */
  async fivemWorld() {
    const v = await this.latestPublished(); if (!v) return { version: null, items: [] };
    const s = v.snapshot as any; const pm = (s.platformMap || []).filter((m: any) => m.platform === 'FIVEM');
    const idx = (rows: any[]) => new Map((rows || []).map((r: any) => [r.code, r]));
    const P = idx(s.places), B = idx(s.buildings), PT = idx(s.points), S = idx(s.adSurfaces);
    const items = pm.map((m: any) => {
      const src = m.entity === 'PLACE' ? P.get(m.entity_code) : m.entity === 'BUILDING' ? B.get(m.entity_code) : m.entity === 'POINT' ? PT.get(m.entity_code) : m.entity === 'AD_SURFACE' ? S.get(m.entity_code) : null;
      if (!src || src.status === 'RETIRED' || src.active === false) return null;
      return { entity: m.entity, code: m.entity_code, name: src.name_hu, kind: src.kind || src.function, x: Number(m.x), y: Number(m.y), z: Number(m.z), heading: m.heading === null ? null : Number(m.heading),
        catalogPoint: m.catalog_point, verified: !!m.verified, assets: src.assets || [], service: src.service_route || null, address: src.address || null, buildingCode: src.building_code || null };
    }).filter(Boolean);
    return { version: v.version, publishedAt: v.created_at, items };
  }
}
