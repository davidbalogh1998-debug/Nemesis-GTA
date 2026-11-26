import { Injectable } from '@nestjs/common';
import { LifeCore } from './life.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, notFound } from '../common/errors';

const CATS = ['CIVIL_JARMU', 'RENDORAUTO', 'MENTOAUTO', 'TUZOLTOAUTO', 'BUSZ', 'TAXI', 'CEGES_JARMU', 'RENDSZAM', 'KOZLEKEDESI_TABLA', 'EPULETFELIRAT', 'UZLETFELIRAT', 'REKLAMTABLA', 'EGYENRUHA', 'UTCANEV', 'INTEZMENYI_FELIRAT'];
export const CAT_HU: Record<string, string> = { CIVIL_JARMU: 'Civil jármű', RENDORAUTO: 'Magyar rendőrautó', MENTOAUTO: 'Mentőautó', TUZOLTOAUTO: 'Tűzoltóautó', BUSZ: 'Busz', TAXI: 'Taxi', CEGES_JARMU: 'Céges jármű',
  RENDSZAM: 'Magyar rendszám', KOZLEKEDESI_TABLA: 'Közlekedési tábla', EPULETFELIRAT: 'Épületfelirat', UZLETFELIRAT: 'Üzletfelirat', REKLAMTABLA: 'Reklámtábla', EGYENRUHA: 'Magyar egyenruha', UTCANEV: 'Utcanév', INTEZMENYI_FELIRAT: 'Intézményi felirat' };
const FIELDS = ['category', 'name_hu', 'original_ref', 'original_ref_source', 'original_ref_verified', 'map_location_id', 'planned_asset', 'license_status', 'license_note', 'dev_status', 'integration_status', 'notes'];

/**
 * MAGYAR VILÁG – ESZKÖZKATALÓGUS: adminisztrálható nyilvántartás a később magyarosítandó játékbeli elemekhez.
 * Szabály: eredeti modell-/objektumnév CSAK igazolt forrással rögzíthető (adatbázis-szintű CHECK is); kitalált GTA VI azonosító nincs.
 * „Integrálva” állapot csak igazolt eredeti hivatkozással lehetséges. A tényleges 3D-import és textúracsere későbbi, platformfüggő feladat.
 */
@Injectable()
export class AssetsCatalogService {
  constructor(private k: LifeCore) {}
  private get db() { return this.k.db; }
  async list(q: { category?: string; status?: string; q?: string }) {
    let s = this.db.selectFrom('hu_assets as a').leftJoin('map_locations as l', 'l.id', 'a.map_location_id').selectAll('a').select(['l.public_id as location', 'l.name as location_name']).orderBy('a.category').orderBy('a.id');
    if (q.category) s = s.where('a.category', '=', q.category);
    if (q.status) s = s.where('a.dev_status', '=', q.status);
    if (q.q) s = s.where('a.name_hu', 'ilike', `%${String(q.q).slice(0, 60)}%`);
    const r = await s.execute();
    const stats = r.reduce((m: any, x: any) => { m[x.integration_status] = (m[x.integration_status] || 0) + 1; return m; }, {});
    return { items: r.map((x: any) => this.view(x)), categories: CATS.map((c) => ({ code: c, name: CAT_HU[c] })), stats,
      note: 'A GTA VI modell- és objektumnevei a játék megjelenése és hivatalos moddingtámogatás előtt nem igazolhatók – ezért az „eredeti hivatkozás” mező üres, amíg nincs ellenőrzött forrás.' };
  }
  private view(x: any) {
    return { id: x.id, category: x.category, categoryName: CAT_HU[x.category], nameHu: x.name_hu, originalRef: x.original_ref, originalRefSource: x.original_ref_source, originalRefVerified: x.original_ref_verified,
      location: x.location ? { id: x.location, name: x.location_name } : null, plannedAsset: x.planned_asset, licenseStatus: x.license_status, licenseNote: x.license_note, devStatus: x.dev_status,
      integrationStatus: x.integration_status, notes: x.notes, updatedAt: x.updated_at };
  }
  private async clean(d: any) {
    const o: any = {};
    for (const f of FIELDS) { const camel = f.replace(/_([a-z])/g, (_m, c) => c.toUpperCase()); if (d[camel] !== undefined) o[f] = d[camel]; }
    if (o.category !== undefined && !CATS.includes(o.category)) throw bad('BAD_CATEGORY', 'Ismeretlen kategória.');
    if (o.name_hu !== undefined) { o.name_hu = String(o.name_hu).trim().slice(0, 200); if (o.name_hu.length < 3) throw bad('NAME', 'Adj meg magyar elnevezést.'); }
    if (o.original_ref !== undefined && o.original_ref !== null) {
      o.original_ref = String(o.original_ref).trim().slice(0, 120);
      if (!d.originalRefVerified || !d.originalRefSource || String(d.originalRefSource).trim().length < 10)
        throw bad('UNVERIFIED_REFERENCE', 'Eredeti modell-/objektumnév csak igazolt forrással (pl. hivatalos moddingdokumentáció hivatkozása) rögzíthető. Kitalált azonosítót ne adj meg.');
    }
    if (d.location !== undefined) { if (!d.location) o.map_location_id = null; else { const l = await this.db.selectFrom('map_locations').select('id').where('public_id', '=', String(d.location).toUpperCase()).executeTakeFirst(); if (!l) throw notFound('LOCATION_NOT_FOUND', 'Nincs ilyen térképi helyszín.'); o.map_location_id = l.id; } }
    return o;
  }
  async create(u: AuthUser, d: any) {
    if (!d.reason || String(d.reason).trim().length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező.');
    const o = await this.clean(d);
    if (!o.category || !o.name_hu) throw bad('REQUIRED', 'Kategória és magyar elnevezés kötelező.');
    return this.k.tx(async (t) => {
      const id = await this.k.nextId('NMS-AS', t);
      try { await t.insertInto('hu_assets').values({ id, ...o, updated_by: u.id }).execute(); }
      catch (e: any) { if (e?.code === '23514') throw bad('CONSTRAINT', 'Az adatok ellentmondanak a katalógus szabályainak (igazolt hivatkozás / integrációs állapot).'); throw e; }
      await t.insertInto('hu_asset_history').values({ asset_id: id, new_value: JSON.stringify(o), reason: String(d.reason).trim(), actor_user_id: u.id }).execute();
      return { ok: true, id };
    });
  }
  async update(u: AuthUser, id: string, d: any) {
    if (!d.reason || String(d.reason).trim().length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező.');
    const o = await this.clean(d);
    return this.k.tx(async (t) => {
      const old = await t.selectFrom('hu_assets').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
      if (!old) throw notFound('ASSET_NOT_FOUND', 'Nincs ilyen katalóguselem.');
      try { await t.updateTable('hu_assets').set({ ...o, updated_at: new Date(), updated_by: u.id }).where('id', '=', id).execute(); }
      catch (e: any) { if (e?.code === '23514') throw bad('CONSTRAINT', 'Az „Integrálva” állapothoz és az eredeti hivatkozáshoz igazolt forrás kell.'); throw e; }
      await t.insertInto('hu_asset_history').values({ asset_id: id, old_value: JSON.stringify(old), new_value: JSON.stringify(o), reason: String(d.reason).trim(), actor_user_id: u.id }).execute();
      return { ok: true };
    });
  }
  async history(id: string) {
    return { items: await this.db.selectFrom('hu_asset_history as h').leftJoin('users as u', 'u.id', 'h.actor_user_id').select(['h.old_value', 'h.new_value', 'h.reason', 'h.created_at', 'u.username']).where('h.asset_id', '=', id).orderBy('h.id', 'desc').execute() };
  }
}
