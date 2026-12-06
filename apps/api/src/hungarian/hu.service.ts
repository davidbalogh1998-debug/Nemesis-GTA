import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { existsSync, readFileSync, statSync } from 'fs';
import { join, normalize } from 'path';
import { sql } from 'kysely';
import { AuthUser } from '../common/auth.decorators';
import { AutoCore, bad, conflict, forbidden, notFound } from '../automotive/auto.core';
import { serviceDutyOk, wearRight } from './rights';
export { serviceDutyOk, wearRight };
import { ASSETS_DIR, ENGINE_VERSION, WORLD_DIR, assetPath, fivemModels, semverCmp } from './paths';

const ASSET_LICENSE_OK = ['SAJAT_CC0', 'SAJAT_PROJEKT', 'LICENCELT'];
const reason = (d: any) => { if (!d?.reason || String(d.reason).trim().length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 5 karakter).'); return String(d.reason).trim(); };

/**
 * CORE 11.0 – HUNGARIAN ASSETS: Asset Engine (központi grafikai eszköznyilvántartás), márkák, Rendszám 2.0,
 * szolgálati járművek és egyenruhák szerveroldali jogosultsága, katalógus-ellenőrzés.
 */
@Injectable()
export class HuService {
  constructor(public c: AutoCore) {}
  get db() { return this.c.db; }

  // ====================== ASSET ENGINE ======================
  async assets(q: { category?: string; status?: string }) {
    let qb = this.db.selectFrom('asset_registry').selectAll().orderBy('category').orderBy('id');
    if (q.category) qb = qb.where('category', '=', String(q.category).toUpperCase());
    if (q.status) qb = qb.where(sql`${String(q.status).toUpperCase()} = ANY(status_flags)` as any);
    const items = await qb.execute();
    const sum = (f: (a: any) => boolean) => items.filter(f).reduce((s: number, a: any) => s + Number(a.total_bytes), 0);
    return { items, engineVersion: ENGINE_VERSION, totals: { count: items.length, bytes: sum(() => true), fivemBytes: sum((a) => a.platforms.includes('FIVEM')), enabled: items.filter((a: any) => a.enabled).length,
      broken: items.filter((a: any) => a.last_check && a.last_check.ok === false).length } };
  }
  /** a manifest (assets-hu/manifest.json – tools/manifest.py) betöltése a nyilvántartásba; a tiltott/letiltott állapotot megőrzi */
  async importManifest(u: AuthUser, d: any) {
    const why = reason(d);
    const p = join(ASSETS_DIR, 'manifest.json'); if (!existsSync(p)) throw notFound('MANIFEST_MISSING', 'Nincs assets-hu/manifest.json – futtasd: python3 tools/manifest.py');
    const m = JSON.parse(readFileSync(p, 'utf8'));
    // CORE 12.0: a Hungarian World csomag manifestje (world-hu/manifest.json) ugyanabba a nyilvántartásba kerül
    const wp = join(WORLD_DIR, 'manifest.json');
    if (existsSync(wp) && d?.world !== false) { const w = JSON.parse(readFileSync(wp, 'utf8')); m.assets = [...m.assets, ...w.assets]; m.version = `${m.version}+world-${w.version}`; }
    return this.c.tx(async (t) => {
      let n = 0;
      for (const a of m.assets) {
        await this.upsert(t, a); n++;
      }
      await this.c.log('hu.assets_import', u.id, 'asset_registry', String(n), { reason: why, manifestVersion: m.version }, t);
      return { ok: true, imported: n, version: m.version };
    });
  }
  async upsert(t: any, a: any) {
    const row = { id: a.id, category: a.category, name_hu: a.name_hu, version: a.version, files: JSON.stringify(a.files), total_bytes: a.total_bytes, checksum: a.checksum, source: a.source,
      license: a.license, license_note: a.license_note || null, platforms: a.platforms, dependencies: a.dependencies || [], model_id: a.model_id || null, texture_id: a.texture_id || null,
      min_engine_version: a.min_engine_version || '11.0.0', status_flags: a.status_flags || [], integration_status: a.integration_status || 'CSAK_WEB', updated_at: new Date() };
    await t.insertInto('asset_registry').values({ ...row, enabled: ASSET_LICENSE_OK.includes(a.license) }).onConflict((oc: any) => oc.column('id').doUpdateSet(row)).execute();
  }
  /** egy eszköz ellenőrzése: minden fájl megvan, mérete és sha256-a egyezik, az eszközszintű ellenőrzőösszeg, motorverzió, licenc, függőségek */
  async verify(t: any, id: string) {
    const a = await (t || this.db).selectFrom('asset_registry').selectAll().where('id', '=', id).executeTakeFirst(); if (!a) throw notFound('ASSET_NOT_FOUND', 'Nincs ilyen eszköz.');
    const problems: any[] = []; const hashes: string[] = [];
    for (const f of a.files as any[]) {
      const rel = normalize(String(f.path)); if (rel.startsWith('..') || rel.startsWith('/') || rel.includes('/../')) { problems.push({ code: 'BAD_PATH', path: f.path }); continue; }
      const p = assetPath(rel);
      if (!existsSync(p)) { problems.push({ code: 'MISSING_FILE', path: f.path }); continue; }
      const buf = readFileSync(p); const h = createHash('sha256').update(buf).digest('hex'); hashes.push(h);
      if (statSync(p).size !== Number(f.bytes)) problems.push({ code: 'SIZE_MISMATCH', path: f.path, expected: f.bytes, actual: statSync(p).size });
      if (h !== f.sha256) problems.push({ code: 'CHECKSUM_MISMATCH', path: f.path });
    }
    if (!problems.length && createHash('sha256').update(hashes.join('')).digest('hex') !== a.checksum) problems.push({ code: 'ASSET_CHECKSUM_MISMATCH' });
    if (semverCmp(a.min_engine_version, ENGINE_VERSION) > 0) problems.push({ code: 'INCOMPATIBLE_VERSION', required: a.min_engine_version, engine: ENGINE_VERSION });
    if (!ASSET_LICENSE_OK.includes(a.license)) problems.push({ code: 'LICENSE_BLOCKED', license: a.license });
    for (const dep of a.dependencies || []) { const x = await (t || this.db).selectFrom('asset_registry').select(['id', 'enabled']).where('id', '=', dep).executeTakeFirst(); if (!x) problems.push({ code: 'MISSING_DEPENDENCY', dep }); else if (!x.enabled) problems.push({ code: 'DEPENDENCY_DISABLED', dep }); }
    if (a.model_id && a.platforms.includes('FIVEM') && !fivemModels().has(a.model_id)) problems.push({ code: 'BAD_MODEL_MAPPING', model: a.model_id });
    const check = { ok: problems.length === 0, problems, at: new Date().toISOString() };
    await (t || this.db).updateTable('asset_registry').set({ last_check: JSON.stringify(check), ...(problems.length && a.enabled && problems.some((p) => p.code !== 'DEPENDENCY_DISABLED') ? { enabled: false } : {}) }).where('id', '=', id).execute();
    return { id, ...check, autoDisabled: problems.length > 0 && a.enabled };
  }
  async verifyAll(u: AuthUser) {
    const ids = (await this.db.selectFrom('asset_registry').select('id').orderBy('id').execute()).map((r: any) => r.id);
    const res = []; for (const id of ids) res.push(await this.verify(null, id));
    await this.c.log('hu.assets_verify', u.id, 'asset_registry', 'ALL', { checked: ids.length, broken: res.filter((r) => !r.ok).length });
    return { checked: res.length, broken: res.filter((r) => !r.ok), ok: res.filter((r) => r.ok).length };
  }
  /** engedélyezés/letiltás: engedélyezni csak hibátlan ellenőrzés és megengedett licenc mellett lehet */
  async setEnabled(u: AuthUser, id: string, d: any) {
    const why = reason(d); const on = !!d.enabled;
    return this.c.tx(async (t) => {
      const a = await t.selectFrom('asset_registry').selectAll().where('id', '=', id).forUpdate().executeTakeFirst(); if (!a) throw notFound('ASSET_NOT_FOUND', 'Nincs ilyen eszköz.');
      if (on) { const v = await this.verify(t, id); if (!v.ok) throw conflict('ASSET_INVALID', `Az eszköz nem engedélyezhető: ${v.problems.map((p: any) => p.code).join(', ')}.`); }
      await t.updateTable('asset_registry').set({ enabled: on, updated_at: new Date() }).where('id', '=', id).execute();
      await this.c.log(on ? 'hu.asset_enable' : 'hu.asset_disable', u.id, 'asset_registry', id, { reason: why }, t);
      return { ok: true, id, enabled: on };
    });
  }
  /** webes kiszolgálás: a nyilvántartásban nem szereplő (még nem importált) eszköz kiszolgálható; a letiltott nem */
  async isServable(id: string) { const a = await this.db.selectFrom('asset_registry').select('enabled').where('id', '=', id).executeTakeFirst(); return !a || a.enabled; }
  /** a FiveM-szerver (nemesis-assets-core) ezt kérdezi le: mely eszközök engedélyezettek (letiltott eszközt a kliens nem tölt be) */
  async fivemManifest() {
    const rows = await this.db.selectFrom('asset_registry').select(['id', 'category', 'version', 'checksum', 'enabled', 'model_id', 'texture_id']).where(sql`'FIVEM' = ANY(platforms)` as any).execute();
    return { engineVersion: ENGINE_VERSION, assets: rows };
  }

  // ====================== MÁRKÁK, KATALÓGUS-ELLENŐRZÉS ======================
  /** aktív márkák; a visszavont (pl. VOLTERA, IKARON – CORE 11.1) csak a tulajdonosi nézetben (all=true) */
  async brands(all = false) /* CORE 11.1 */ { let q = this.db.selectFrom('vehicle_brands').selectAll(); if (!all) q = q.where('active', '=', true); return { items: await q.orderBy('code').execute() }; }
  async updateBrand(u: AuthUser, code: string, d: any) {
    const why = reason(d);
    return this.c.tx(async (t) => {
      const b = await t.selectFrom('vehicle_brands').selectAll().where('code', '=', String(code).toUpperCase()).forUpdate().executeTakeFirst(); if (!b) throw notFound('BRAND_NOT_FOUND', 'Nincs ilyen márka.');
      const set: any = {};
      if (d.name !== undefined) set.name = String(d.name).slice(0, 40);
      if (d.tagline !== undefined) set.tagline = String(d.tagline).slice(0, 120);
      if (d.description !== undefined) set.description = String(d.description).slice(0, 1000);
      if (d.colors !== undefined) { if (!Array.isArray(d.colors) || !d.colors.every((c: any) => /^#[0-9A-Fa-f]{6}$/.test(c))) throw bad('BAD_COLORS', 'Színek: #RRGGBB lista.'); set.colors = JSON.stringify(d.colors); }
      if (d.trademarkStatus !== undefined) { if (!['MUNKANEV_NEM_ELLENORZOTT', 'UTKOZES_GYANU', 'ELLENORIZVE_SZABAD', 'ELUTASITVA'].includes(d.trademarkStatus)) throw bad('BAD_STATUS', 'Ismeretlen védjegystátusz.'); set.trademark_status = d.trademarkStatus; }
      if (d.trademarkNote !== undefined) set.trademark_note = String(d.trademarkNote).slice(0, 500);
      if (d.active !== undefined) set.active = !!d.active;
      if (!Object.keys(set).length) throw bad('NOTHING_TO_UPDATE', 'Nincs módosítandó mező.');
      await t.updateTable('vehicle_brands').set({ ...set, updated_at: new Date() }).where('code', '=', b.code).execute();
      await this.c.log('hu.brand_update', u.id, 'vehicle_brand', b.code, { before: b, after: set, reason: why }, t);
      return { ok: true };
    });
  }
  /** katalógus-ellenőrzés: hiányzó modell, hibás leképezés, kitalált GTA VI azonosító, hiányzó márka, ismeretlen licenc, hiányzó festés-eszköz */
  async catalogCheck() {
    const rows = await this.db.selectFrom('vehicle_models').selectAll().execute(); const fm = fivemModels(); const problems: any[] = [];
    const assets = new Set((await this.db.selectFrom('asset_registry').select('id').execute()).map((r: any) => r.id));
    for (const m of rows as any[]) {
      const f = m.platform_map?.fivem ?? null;
      if (m.integration_status === 'FIVEM_ELONEZET' && !f) problems.push({ code: 'MISSING_MODEL', model: m.code });
      if (f && !fm.has(f)) problems.push({ code: 'BAD_MODEL_MAPPING', model: m.code, fivem: f });
      if (m.platform_map?.gta6 && !String(m.platform_map.gta6).startsWith('HIVATALOS:')) problems.push({ code: 'FAKE_GTA6_ID', model: m.code });
      if (!m.brand_code) problems.push({ code: 'MISSING_BRAND', model: m.code });
      if (!['SAJAT_FIKTIV', 'LICENCELT', 'FELULVIZSGALANDO'].includes(m.license_status)) problems.push({ code: 'UNKNOWN_LICENSE', model: m.code });
      if (m.livery_asset && assets.size && !assets.has(m.livery_asset)) problems.push({ code: 'MISSING_LIVERY_ASSET', model: m.code, asset: m.livery_asset });
      if (m.is_new_3d_model) problems.push({ code: 'NEW_3D_MODEL_CLAIM', model: m.code });
    }
    return { ok: problems.length === 0, models: rows.length, problems };
  }

  // ====================== RENDSZÁM 2.0 ======================
  async plateTemplates() { return { items: await this.db.selectFrom('plate_templates').selectAll().orderBy('code').execute() }; }
  /** hatósági ügy: rendszámcsere, elveszett rendszám pótlása, egyedi rendszám – díj a kincstárba, a régi rendszám a nyilvántartásban visszavont/elveszett */
  async plateRequest(u: AuthUser, d: { characterId: string; vehicleId: string; kind: string; text?: string; idempotencyKey: string }) {
    const kind = String(d.kind || '').toUpperCase(); if (!['CSERE', 'ELVESZETT', 'EGYEDI'].includes(kind)) throw bad('BAD_KIND', 'Ügytípus: CSERE, ELVESZETT vagy EGYEDI.');
    if (!d.idempotencyKey) throw bad('IDEMPOTENCY', 'idempotencyKey kötelező.');
    return this.c.tx(async (t) => {
      const key = `plate:${d.vehicleId}:${d.idempotencyKey}`; await this.c.lock(t, key);
      const prev = await t.selectFrom('auto_ops').select('result').where('key', '=', key).executeTakeFirst(); if (prev) return { ...prev.result, replayed: true };
      const { c, v } = await this.c.own(t, u, d.characterId, d.vehicleId, true);
      if (v.status !== 'ACTIVE' || v.deregistered_at) throw conflict('VEHICLE_INACTIVE', 'Lefoglalt, kivont vagy bontott járműre nem adható ki rendszám.');
      let plate: string; let fee = BigInt(await this.c.int(kind === 'EGYEDI' ? 'plate_fee_vanity' : kind === 'ELVESZETT' ? 'plate_fee_lost' : 'plate_fee_change'));
      if (kind === 'EGYEDI') {
        plate = String(d.text || '').toUpperCase().replace(/\s+/g, '');
        if (!/^[A-Z0-9]{4,7}$/.test(plate) || !/[A-Z]/.test(plate)) throw bad('BAD_PLATE_TEXT', 'Egyedi rendszám: 4–7 karakter, betű és szám, legalább egy betű.');
        const blocked = (await t.selectFrom('plate_blocklist').select('word').execute()).find((w: any) => plate.includes(w.word)); if (blocked) throw bad('PLATE_BLOCKED', 'A felirat tiltott szót tartalmaz.');
        if (/^[A-Z]{2}[A-Z]{2}[0-9]{3}$/.test(plate) || /^[A-Z]{3}[0-9]{3}$/.test(plate)) throw bad('PLATE_FORMAT_RESERVED', 'Ez a formátum a normál rendszámoknak van fenntartva.');
      } else plate = await this.c.plate(t, v.plate_template || 'SZEMELY');
      const taken = await t.selectFrom('plate_registry').selectAll().where('plate', '=', plate).executeTakeFirst();
      if (taken && taken.vehicle_id !== v.id && (taken.status === 'AKTIV' || (taken.revoked_at && Date.now() - new Date(taken.revoked_at).getTime() < 30 * 86400000))) throw conflict('PLATE_TAKEN', 'Ez a rendszám foglalt vagy 30 napon belül visszavont.');
      const id = await this.c.id(t, 'RSZ');
      let entry: any = null;
      if (fee > 0n) entry = await this.c.post(t, { idempotencyKey: key, type: 'FEE', reason: `Rendszám-ügy (${kind}) – ${v.plate} → ${plate}`, actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: await this.c.payFrom(t, c.id), amount: -fee }, { accountId: (await this.c.treasury(t)).id, amount: fee }] });
      if (kind === 'ELVESZETT') await sql`SELECT set_config('nemesis.plate_lost', 'on', true)`.execute(t);
      await t.updateTable('vehicles').set({ plate, ...(kind === 'EGYEDI' ? { plate_template: 'EGYEDI' } : {}) }).where('id', '=', v.id).execute();
      if (kind === 'ELVESZETT') await sql`SELECT set_config('nemesis.plate_lost', 'off', true)`.execute(t);
      await t.insertInto('plate_requests').values({ public_id: id, vehicle_id: v.id, character_id: c.id, kind, old_plate: v.plate, new_plate: plate, requested_text: d.text || null, fee: fee.toString(), entry_id: entry?.id || null, status: 'KIADVA' }).execute();
      await this.c.log('hu.plate_request', u.id, 'vehicle', v.id, { kind, old: v.plate, new: plate }, t);
      const result = { ok: true, request: id, kind, oldPlate: v.plate, plate, fee: fee.toString() };
      await t.insertInto('auto_ops').values({ key, result: JSON.stringify(result) }).execute();
      return result;
    });
  }
  async plateHistory(u: AuthUser, cid: string, ref: string) {
    const { v } = await this.c.own(this.db, u, cid, ref);
    return { requests: await this.db.selectFrom('plate_requests').selectAll().where('vehicle_id', '=', v.id).orderBy('id', 'desc').execute(),
      registry: await this.db.selectFrom('plate_registry').selectAll().where('vehicle_id', '=', v.id).orderBy('issued_at', 'desc').execute() };
  }

  // ====================== SZOLGÁLATI JÁRMŰVEK ======================
  /** szolgálati jármű felvétele: csak az intézmény aktív, szolgálatban lévő tagja; 8 órás HATOSAGI kulcs; naplózott */
  async checkoutServiceVehicle(u: AuthUser, ref: string, d: { characterId: string }) {
    return this.c.tx(async (t) => {
      const c = await this.c.myChar(u, d.characterId, t); const v = await this.c.vehicle(t, ref, true);
      const m = await t.selectFrom('vehicle_models').select(['institution_code', 'hu_name', 'unit_prefix']).where('code', '=', v.model_code).executeTakeFirstOrThrow();
      if (!m.institution_code || !v.owner_institution_id) throw bad('NOT_SERVICE_VEHICLE', 'Ez nem intézményi szolgálati jármű.');
      const ok = await serviceDutyOk(t, v.owner_institution_id, m.institution_code, c.id);
      if (!ok.member) throw forbidden('SERVICE_VEHICLE_FORBIDDEN', 'Szolgálati járművet csak az intézmény aktív tagja vehet fel.');
      if (!ok.onDuty) throw forbidden('NOT_ON_DUTY', 'Szolgálati járművet csak szolgálatban lehet felvenni.');
      if (v.status !== 'ACTIVE') throw conflict('VEHICLE_INACTIVE', 'A jármű nem üzemképes / nem elérhető.');
      const pub = await this.c.id(t, 'KULCS');
      await t.insertInto('vehicle_keys').values({ public_id: pub, vehicle_id: v.id, holder_character_id: c.id, kind: 'HATOSAGI', valid_until: new Date(Date.now() + 8 * 3600000) } as any).execute();
      await this.c.log('hu.service_vehicle_checkout', u.id, 'vehicle', v.id, { model: v.model_code, unit: m.unit_prefix }, t);
      return { ok: true, key: pub, plate: v.plate, unit: m.unit_prefix, validHours: 8 };
    });
  }

  // ====================== EGYENRUHÁK / MUNKARUHÁK ======================
  async uniforms() {
    return { items: await this.db.selectFrom('clothing_defs as d').innerJoin('item_catalog as i', 'i.code', 'd.item_code')
      .select(['d.item_code', 'i.name', 'd.slot', 'd.role_hu', 'd.uniform_institution_code', 'd.uniform_min_rank', 'd.workwear_professions', 'd.inmate_only', 'd.asset_code', 'd.game_model_ref', 'd.game_model_verified'])
      .where((eb: any) => eb.or([eb('d.uniform_institution_code', 'is not', null), eb('d.workwear_professions', 'is not', null), eb('d.inmate_only', '=', true)])).orderBy('d.slot').orderBy('d.item_code').execute() };
  }
  /** a FiveM-szerver ezt kérdezi a ruha felöltése előtt (a kliens nem dönthet) */
  async uniformCheck(charId: string, itemCode: string) { return wearRight(this.db, charId, itemCode); }
}

export const plateRand = () => randomBytes(1)[0];
