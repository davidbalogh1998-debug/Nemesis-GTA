import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuthUser } from '../common/auth.decorators';
import { AutoCore, bad, conflict, forbidden, notFound } from '../automotive/auto.core';
import { serviceDutyOk } from '../hungarian/rights';

export const PLACE_KIND_HU: Record<string, string> = {
  VARMEGYE: 'Vármegye', VAROS: 'Város', KERULET: 'Kerület', VAROSRESZ: 'Városrész', FALU: 'Falu', UTCA: 'Utca', TER: 'Tér', SUGARUT: 'Sugárút / körút', AUTOPALYA: 'Autópálya',
  FOUT: 'Főút', HID: 'Híd', IPARI: 'Ipari terület', LAKOPARK: 'Lakópark', KIKOTO: 'Kikötő', REPULOTER: 'Repülőtér', MEZOGAZD: 'Mezőgazdasági terület', TERMVED: 'Természetvédelmi terület',
  SZIGET: 'Sziget', VIZ: 'Víz', SZABADIDO: 'Szabadidős létesítmény', INTEZMENYI: 'Intézményi terület', SZOLGALTATASI_TERULET: 'Szolgáltatási terület', BUSZMEGALLO: 'Buszmegálló',
  PARKOLO: 'Parkoló', TAXIALLOMAS: 'Taxiállomás',
};
export const AD_KIND_HU: Record<string, string> = {
  OPLAKAT: 'Óriásplakát', BUSZMEGALLO: 'Buszmegállói reklám', KIRAKAT: 'Üzletkirakat', DIGITALIS: 'Digitális reklámtábla', BENZINKUT: 'Benzinkúti reklám',
  VAROSI_INFO: 'Városi információs felület', WEB: 'Webes hirdetés', TELEFON: 'IC telefonos hirdetés', VALLALKOZAS: 'Vállalkozás saját reklámja',
};
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** nyitvatartás a játékidő (Europe/Budapest) szerint; „*” = minden nap; éjfélen átnyúló sáv (pl. 18:00–04:00) támogatott */
export function isOpen(hours: any, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Budapest', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const wd = parts.find((p) => p.type === 'weekday')!.value.toLowerCase().slice(0, 3);
  const hm = `${parts.find((p) => p.type === 'hour')!.value.replace('24', '00')}:${parts.find((p) => p.type === 'minute')!.value}`;
  const prev = DAYS[(DAYS.indexOf(wd) + 6) % 7];
  const slot = (d: string) => hours?.[d] || hours?.['*'];
  const s = slot(wd), p = slot(prev);
  if (s) { const [a, b] = s; if (a <= b ? hm >= a && hm < b : hm >= a) return true; }
  if (p) { const [a, b] = p; if (a > b && hm < b) return true; }   // előző nap éjfélen átnyúló sávja
  return false;
}

/**
 * NEMESIS CORE 12.0 – HUNGARIAN WORLD (játékos- és vállalkozói oldal): helyszínkereső, épületkatalógus, épülethasználat
 * (a meglévő szolgáltatásokra irányít – nincs párhuzamos gazdaság), virtuális reklámmotor (kizárólag NFt), cégarculat-kérelmek.
 */
@Injectable()
export class WorldService {
  constructor(public c: AutoCore) {}
  get db() { return this.c.db; }

  // ---------------- helyszínek ----------------
  async places(q: { q?: string; kind?: string; settlement?: string; district?: string; limit?: any; offset?: any }) {
    const limit = Math.min(200, Math.max(1, parseInt(q.limit || '50', 10) || 50)), offset = Math.max(0, parseInt(q.offset || '0', 10) || 0);
    let qb = this.db.selectFrom('world_places').select(['code', 'kind', 'name_hu', 'original_name', 'county', 'settlement', 'district', 'postcode', 'address', 'x', 'y', 'source', 'status',
      sql<boolean>`EXISTS (SELECT 1 FROM world_platform_map m WHERE m.entity = 'PLACE' AND m.entity_code = world_places.code AND m.platform = 'FIVEM')`.as('fivem_mapped')])
      .where('status', '=', 'PUBLISHED');
    if (q.kind) qb = qb.where('kind', '=', String(q.kind).toUpperCase());
    if (q.settlement) qb = qb.where('settlement', '=', String(q.settlement));
    if (q.district) qb = qb.where('district', '=', String(q.district));
    if (q.q && String(q.q).trim().length >= 2) qb = qb.where(sql`lower(name_hu)`, 'like', `%${String(q.q).trim().toLowerCase().replace(/[%_]/g, '')}%`);
    const [items, total] = await Promise.all([qb.orderBy('name_hu').orderBy('code').limit(limit).offset(offset).execute(),
      qb.clearSelect().select(sql<number>`count(*)::int`.as('n')).executeTakeFirst()]);
    return { items: items.map((r: any) => ({ ...r, x: Number(r.x), y: Number(r.y), kindHu: PLACE_KIND_HU[r.kind], platforms: { web: 'INTEGRATED', fivem: r.fivem_mapped ? 'MAPPED' : 'NOT_MAPPED', gta6: 'BLOCKED_BY_GTA_VI' } })), total: total?.n || 0, limit, offset, kinds: PLACE_KIND_HU };
  }
  async place(code: string) {
    const p = await this.db.selectFrom('world_places').selectAll().where('code', '=', String(code).toUpperCase()).executeTakeFirst();
    if (!p || p.status === 'RETIRED') throw notFound('PLACE_NOT_FOUND', 'Nincs ilyen helyszín.');
    const children = await this.db.selectFrom('world_places').select(['code', 'kind', 'name_hu']).where('parent_code', '=', p.code).orderBy('name_hu').limit(100).execute();
    // kapcsolódó szolgáltatások: az itt (vagy a kerületben/településen) lévő épületek és interakciós pontok
    let bq = this.db.selectFrom('world_buildings').select(['code', 'name_hu', 'function', 'address']).where('status', '=', 'PUBLISHED');
    bq = p.kind === 'KERULET' ? bq.where('place_code', 'in', this.db.selectFrom('world_places').select('code').where('district', '=', p.district).where('settlement', '=', 'Budapest'))
      : ['VAROS', 'FALU'].includes(p.kind) ? bq.where('place_code', 'in', this.db.selectFrom('world_places').select('code').where('settlement', '=', p.settlement))
      : bq.where('place_code', '=', p.code);
    const buildings = await bq.orderBy('name_hu').limit(100).execute();
    const points = await this.db.selectFrom('world_points').select(['code', 'kind', 'name_hu', 'service_route']).where('place_code', '=', p.code).execute();
    const fivem = await this.db.selectFrom('world_platform_map').select(['x', 'y', 'z', 'verified']).where('entity', '=', 'PLACE').where('entity_code', '=', p.code).where('platform', '=', 'FIVEM').executeTakeFirst();
    return { ...p, x: Number(p.x), y: Number(p.y), kindHu: PLACE_KIND_HU[p.kind], children, services: { buildings, points },
      platforms: { web: 'INTEGRATED', fivem: fivem ? (fivem.verified ? 'MAPPED_VERIFIED' : 'MAPPED_UNVERIFIED') : 'NOT_MAPPED', gta6: 'BLOCKED_BY_GTA_VI' }, fivemCoords: fivem || null };
  }

  // ---------------- épületek ----------------
  async buildings(q: { function?: string; q?: string; brand?: string; limit?: any; offset?: any }) {
    const limit = Math.min(200, Math.max(1, parseInt(q.limit || '100', 10) || 100)), offset = Math.max(0, parseInt(q.offset || '0', 10) || 0);
    let qb = this.db.selectFrom('world_buildings as b').leftJoin('retail_brands as r', 'r.code', 'b.retail_brand').leftJoin('world_institution_brands as i', 'i.code', 'b.institution_brand')
      .select(['b.code', 'b.name_hu', 'b.function', 'b.postcode', 'b.address', 'b.operator_type', 'b.opening_hours', 'b.x', 'b.y', 'b.retail_brand', 'b.institution_brand', 'r.name_hu as brand_name', 'r.colors as brand_colors', 'i.name_hu as inst_name', 'i.colors as inst_colors', 'b.assets'])
      .where('b.status', '=', 'PUBLISHED');
    if (q.function) qb = qb.where('b.function', '=', String(q.function).toUpperCase());
    if (q.brand) qb = qb.where('b.retail_brand', '=', String(q.brand).toUpperCase());
    if (q.q && String(q.q).trim().length >= 2) qb = qb.where(sql`lower(b.name_hu || ' ' || b.address)`, 'like', `%${String(q.q).trim().toLowerCase().replace(/[%_]/g, '')}%`);
    const items = await qb.orderBy('b.code').limit(limit).offset(offset).execute();
    return { items: items.map((b: any) => ({ ...b, x: Number(b.x), y: Number(b.y), openNow: isOpen(b.opening_hours) })) };
  }
  async building(code: string) {
    const b = await this.db.selectFrom('world_buildings').selectAll().where('code', '=', String(code).toUpperCase()).executeTakeFirst();
    if (!b || b.status === 'RETIRED') throw notFound('BUILDING_NOT_FOUND', 'Nincs ilyen épület.');
    const [entrances, points, brand, inst, place, fivem] = await Promise.all([
      this.db.selectFrom('world_entrances').selectAll().where('building_code', '=', b.code).orderBy('code').execute(),
      this.db.selectFrom('world_points').selectAll().where('building_code', '=', b.code).where('active', '=', true).orderBy('code').execute(),
      b.retail_brand ? this.db.selectFrom('retail_brands').selectAll().where('code', '=', b.retail_brand).executeTakeFirst() : null,
      b.institution_brand ? this.db.selectFrom('world_institution_brands').selectAll().where('code', '=', b.institution_brand).executeTakeFirst() : null,
      b.place_code ? this.db.selectFrom('world_places').select(['code', 'kind', 'name_hu', 'district', 'settlement']).where('code', '=', b.place_code).executeTakeFirst() : null,
      this.db.selectFrom('world_platform_map').select(['x', 'y', 'z', 'heading', 'catalog_point', 'verified']).where('entity', '=', 'BUILDING').where('entity_code', '=', b.code).where('platform', '=', 'FIVEM').executeTakeFirst(),
    ]);
    return { ...b, x: Number(b.x), y: Number(b.y), openNow: isOpen(b.opening_hours), entrances, points, brand, institution: inst, place,
      platforms: { web: 'INTEGRATED', fivem: fivem ? (fivem.verified ? 'MAPPED_VERIFIED' : 'MAPPED_UNVERIFIED') : 'NOT_MAPPED', gta6: 'BLOCKED_BY_GTA_VI' }, fivemCoords: fivem || null };
  }
  /**
   * épülethasználat: az interakciós pont hozzáférési szabálya (nyilvános / személyzeti / szolgálatban) és a nyitvatartás ellenőrzése.
   * NEM végez gazdasági műveletet: a meglévő NEMESIS-szolgáltatásra irányít (service_route), így nincs párhuzamos gazdaság.
   */
  async use(u: AuthUser, code: string, d: { characterId: string; point: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    const b = await this.db.selectFrom('world_buildings').selectAll().where('code', '=', String(code).toUpperCase()).where('status', '=', 'PUBLISHED').executeTakeFirst();
    if (!b) throw notFound('BUILDING_NOT_FOUND', 'Nincs ilyen (publikált) épület.');
    const p = await this.db.selectFrom('world_points').selectAll().where('code', '=', String(d.point || '').toUpperCase()).where('building_code', '=', b.code).where('active', '=', true).executeTakeFirst();
    if (!p) throw notFound('POINT_NOT_FOUND', 'Ebben az épületben nincs ilyen interakciós pont.');
    if (p.access !== 'PUBLIC') {
      const instCode = (b.access as any)?.staffArea?.institution || b.institution_code;
      if (instCode) {
        const inst = await this.c.inst(instCode);
        const r = await serviceDutyOk(this.db, inst.id, instCode, ch.id);
        if (!r.member) throw forbidden('BUILDING_ACCESS_DENIED', 'Ez a terület csak az intézmény tagjainak érhető el.');
        if (p.access === 'DUTY' && !r.onDuty) throw forbidden('NOT_ON_DUTY', 'Ehhez szolgálatban kell lenned.');
        const minRank = Number((b.access as any)?.staffArea?.minRank || 0);
        if (minRank > 1) {
          const lvl = await this.db.selectFrom('institution_members as m').innerJoin('institution_ranks as r', 'r.id', 'm.rank_id').select('r.level').where('m.character_id', '=', ch.id)
            .where('m.institution_id', '=', inst.id).where('m.status', '=', 'ACTIVE').executeTakeFirst();
          if (!lvl || lvl.level < minRank) throw forbidden('RANK_TOO_LOW', `Ehhez legalább ${minRank}. rangszint kell.`);
        }
      } else if (b.business_id) {
        const m = await this.db.selectFrom('business_members').select('id').where('business_id', '=', b.business_id).where('character_id', '=', ch.id).executeTakeFirst();
        if (!m) throw forbidden('BUILDING_ACCESS_DENIED', 'Ez a terület csak a vállalkozás munkatársainak érhető el.');
      } else {
        const ct = await this.db.selectFrom('employment_contracts').select('id').where('character_id', '=', ch.id).where('status', '=', 'ACTIVE').executeTakeFirst();
        if (!ct) throw forbidden('BUILDING_ACCESS_DENIED', 'Ez a terület csak a személyzetnek érhető el.');
      }
    }
    if ((b.access as any)?.public === false && p.access === 'PUBLIC') throw forbidden('BUILDING_ACCESS_DENIED', 'Az épület nem nyilvános.');
    if (p.access === 'PUBLIC' && !isOpen(b.opening_hours)) throw conflict('BUILDING_CLOSED', 'Az épület most zárva van.');
    await this.c.log('world.building_use', u.id, 'building', b.code, { point: p.code, kind: p.kind, character: ch.public_id });
    return { ok: true, building: b.code, point: p.code, kind: p.kind, service: p.service_route,
      note: 'A művelet a meglévő NEMESIS-szolgáltatáson keresztül történik (pl. bank, tankolás, bolt) – a világréteg csak a helyet és a jogosultságot ellenőrzi.' };
  }

  async institutions() { return { items: await this.db.selectFrom('world_institution_brands').selectAll().where('active', '=', true).orderBy('code').execute() }; }
  async retailBrands(q: { category?: string }) {
    let qb = this.db.selectFrom('retail_brands').selectAll().where('active', '=', true);
    if (q.category) qb = qb.where('category', '=', String(q.category).toUpperCase());
    return { items: await qb.orderBy('category').orderBy('code').execute() };
  }

  // ---------------- reklámmotor (kizárólag virtuális NFt) ----------------
  async surfaces(q: { kind?: string }) {
    let qb = this.db.selectFrom('ad_surfaces').selectAll().where('active', '=', true);
    if (q.kind) qb = qb.where('kind', '=', String(q.kind).toUpperCase());
    const items = await qb.orderBy('code').execute();
    return { items: items.map((s: any) => ({ ...s, kindHu: AD_KIND_HU[s.kind], x: s.x === null ? null : Number(s.x), y: s.y === null ? null : Number(s.y), daily_fee: String(s.daily_fee) })), kinds: AD_KIND_HU };
  }
  /** a lejárt jóváhagyott kampány státusza LEJART lesz (lusta frissítés – megjelenítéskor és moderáláskor) */
  async expireAds(t?: any) {
    const r = await sql`UPDATE ad_campaigns SET status = 'LEJART' WHERE status = 'JOVAHAGYVA' AND ends_at <= now()`.execute(t || this.db);
    return Number((r as any).numAffectedRows || 0);
  }
  /** megjelenítés: csak jóváhagyott, éppen futó kampány, engedélyezett grafikával (lejárt nem jelenik meg) */
  async liveAds(q: { surface?: string; kind?: string }) {
    await this.expireAds();
    let qb = this.db.selectFrom('ad_campaigns as a').innerJoin('ad_surfaces as s', 's.code', 'a.surface_code').innerJoin('asset_registry as r', 'r.id', 'a.asset_id').innerJoin('businesses as b', 'b.id', 'a.business_id')
      .select(['a.public_id', 'a.title', 'a.surface_code', 's.kind', 's.name_hu as surface_name', 's.game_display', 'a.asset_id', 'r.files', 'a.starts_at', 'a.ends_at', 'b.name as advertiser'])
      .where('a.status', '=', 'JOVAHAGYVA').where('a.starts_at', '<=', new Date()).where('a.ends_at', '>', new Date()).where('r.enabled', '=', true);
    if (q.surface) qb = qb.where('a.surface_code', '=', String(q.surface).toUpperCase());
    if (q.kind) qb = qb.where('s.kind', '=', String(q.kind).toUpperCase());
    const items = await qb.orderBy('a.starts_at').execute();
    return { items: items.map((a: any) => ({ ...a, image: this.assetImage(a.asset_id, a.files) })) };
  }
  assetImage(id: string, files: any[]) {
    const f = (files || []).find((x: any) => /\.png$/.test(x.path) && /(preview|elonezet|reklam|ad)/.test(x.path)) || (files || []).find((x: any) => /\.png$/.test(x.path));
    return f ? `/api/world/files/${id}/${String(f.path).split('/').pop()}` : null;
  }
  async createAd(u: AuthUser, d: { characterId: string; businessId: string; surface: string; assetId: string; title: string; startsAt?: string; days: number; idempotencyKey: string }) {
    if (!d.idempotencyKey || String(d.idempotencyKey).length < 8) throw bad('IDEMPOTENCY_REQUIRED', 'Egyedi kérésazonosító (idempotencyKey) kötelező.');
    const days = Math.floor(Number(d.days)); const maxDays = Number(await this.c.int('ad_max_days').catch(() => 30)) || 30;
    if (!(days >= 1 && days <= maxDays)) throw bad('BAD_DAYS', `A megjelenés 1–${maxDays} nap lehet.`);
    const title = String(d.title || '').trim(); if (title.length < 3 || title.length > 80) throw bad('BAD_TITLE', 'A cím 3–80 karakter.');
    const start = d.startsAt ? new Date(d.startsAt) : new Date(); if (isNaN(+start)) throw bad('BAD_START', 'Érvénytelen kezdés.');
    if (+start < Date.now() - 60_000) throw bad('START_IN_PAST', 'A megjelenés nem kezdődhet a múltban.');
    const end = new Date(+start + days * 86400_000);
    const key = `ad:${d.idempotencyKey}`;
    return this.c.tx(async (t) => {
      await this.c.lock(t, key);
      const prev = await t.selectFrom('ad_campaigns').select(['public_id', 'status', 'fee']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, campaign: prev.public_id, status: prev.status, fee: String(prev.fee) };
      const { c, b } = await this.c.k.managed(u, d.characterId, d.businessId, t, true);
      const s = await t.selectFrom('ad_surfaces').selectAll().where('code', '=', String(d.surface || '').toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!s) throw notFound('SURFACE_NOT_FOUND', 'Nincs ilyen (aktív) reklámfelület.');
      const a = await t.selectFrom('asset_registry').select(['id', 'enabled', 'category', 'license']).where('id', '=', String(d.assetId || '')).executeTakeFirst();
      if (!a) throw notFound('ASSET_NOT_FOUND', 'Nincs ilyen grafikai eszköz a nyilvántartásban.');
      if (!a.enabled) throw conflict('ASSET_DISABLED', 'A grafika le van tiltva (hibás ellenőrzés vagy licenc) – nem hirdethető.');
      if (a.category !== 'AD_GRAPHIC') throw bad('NOT_AD_GRAPHIC', 'Csak reklámgrafika (AD_GRAPHIC) használható.');
      const fee = BigInt(s.daily_fee) * BigInt(days);
      const busy = await t.selectFrom('ad_campaigns').select('public_id').where('surface_code', '=', s.code).where('status', '=', 'JOVAHAGYVA')
        .where('starts_at', '<', end).where('ends_at', '>', start).executeTakeFirst();
      if (busy) throw conflict('SURFACE_BUSY', 'A felület ebben az időszakban már foglalt.');
      const tre = await this.c.treasury(t);
      const e = await this.c.post(t, { idempotencyKey: key, type: 'AD_FEE', reason: `Virtuális hirdetési díj – ${s.name_hu} (${days} nap)`.slice(0, 200), actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: b.account_id, amount: -fee }, { accountId: tre.id, amount: fee }] });
      const pid = `REK-${String((await sql<any>`SELECT nextval('ad_campaign_seq') AS n`.execute(t)).rows[0].n).padStart(6, '0')}`;
      await t.insertInto('ad_campaigns').values({ public_id: pid, business_id: b.id, surface_code: s.code, asset_id: a.id, title, starts_at: start, ends_at: end, days, fee: fee.toString(),
        fee_entry_id: e.id, idempotency_key: key, created_by: c.id }).execute();
      await this.c.log('world.ad_submit', u.id, 'ad_campaign', pid, { business: b.public_id, surface: s.code, days, fee: fee.toString() }, t);
      return { ok: true, replayed: false, campaign: pid, status: 'BEKULDVE', fee: fee.toString(), startsAt: start, endsAt: end };
    });
  }
  async myAds(u: AuthUser, q: { characterId: string; businessId: string }) {
    const { b } = await this.c.k.managed(u, q.characterId, q.businessId);
    await this.expireAds();
    return { items: await this.db.selectFrom('ad_campaigns').selectAll().where('business_id', '=', b.id).orderBy('id', 'desc').limit(100).execute() };
  }
  /** visszavonás jóváhagyás előtt: a díj teljes visszatérítése (egyszer – a refund_entry_id egyedi) */
  async withdrawAd(u: AuthUser, id: string, d: { characterId: string; businessId: string }) {
    return this.c.tx(async (t) => {
      const { c, b } = await this.c.k.managed(u, d.characterId, d.businessId, t);
      const a = await t.selectFrom('ad_campaigns').selectAll().where('public_id', '=', String(id).toUpperCase()).where('business_id', '=', b.id).forUpdate().executeTakeFirst();
      if (!a) throw notFound('AD_NOT_FOUND', 'Nincs ilyen kampány.');
      if (a.status !== 'BEKULDVE') throw conflict('AD_NOT_PENDING', 'Csak a még el nem bírált kampány vonható vissza.');
      const r = await this.refund(t, a, u.id, 'Hirdetés visszavonva (elbírálás előtt)');
      await t.updateTable('ad_campaigns').set({ status: 'VISSZAVONVA', refund_entry_id: r.id }).where('id', '=', a.id).execute();
      await this.c.log('world.ad_withdraw', u.id, 'ad_campaign', a.public_id, { by: c.public_id }, t);
      return { ok: true, status: 'VISSZAVONVA', refunded: String(a.fee) };
    });
  }
  async refund(t: any, a: any, actor: string, why: string) {
    const tre = await this.c.treasury(t);
    const acc = (await t.selectFrom('businesses').select('account_id').where('id', '=', a.business_id).executeTakeFirstOrThrow()).account_id;
    return this.c.post(t, { idempotencyKey: `ad-refund:${a.public_id}`, type: 'AD_REFUND', reason: `${why} – ${a.public_id}`.slice(0, 200), actorUserId: actor,
      lines: [{ accountId: tre.id, amount: -BigInt(a.fee) }, { accountId: acc, amount: BigInt(a.fee) }] });
  }

  // ---------------- cégarculat (moderált) ----------------
  async requestBranding(u: AuthUser, d: { characterId: string; businessId: string; retailBrand?: string; displayName: string; colors?: string[]; tagline?: string }) {
    const name = String(d.displayName || '').trim(); if (name.length < 2 || name.length > 60) throw bad('BAD_NAME', 'A megjelenített név 2–60 karakter.');
    const colors = (d.colors || []).slice(0, 4); if (colors.some((x) => !/^#[0-9A-Fa-f]{6}$/.test(String(x)))) throw bad('BAD_COLOR', 'A színek #RRGGBB formátumúak.');
    if (d.tagline && String(d.tagline).length > 80) throw bad('BAD_TAGLINE', 'A szlogen legfeljebb 80 karakter.');
    return this.c.tx(async (t) => {
      const { c, b } = await this.c.k.managed(u, d.characterId, d.businessId, t);
      if (d.retailBrand) { const r = await t.selectFrom('retail_brands').select('code').where('code', '=', String(d.retailBrand).toUpperCase()).where('active', '=', true).executeTakeFirst(); if (!r) throw notFound('BRAND_NOT_FOUND', 'Nincs ilyen márka.'); }
      const open = await t.selectFrom('business_brandings').select('public_id').where('business_id', '=', b.id).where('status', '=', 'BEKULDVE').executeTakeFirst();
      if (open) throw conflict('BRANDING_PENDING', `Már van elbírálásra váró kérelem (${open.public_id}).`);
      const pid = `ARC-${String((await sql<any>`SELECT nextval('business_branding_seq') AS n`.execute(t)).rows[0].n).padStart(6, '0')}`;
      await t.insertInto('business_brandings').values({ public_id: pid, business_id: b.id, retail_brand_code: d.retailBrand ? String(d.retailBrand).toUpperCase() : null, display_name: name,
        colors: JSON.stringify(colors), tagline: d.tagline || null, requested_by: c.id }).execute();
      await this.c.log('world.branding_request', u.id, 'business_branding', pid, { business: b.public_id, name }, t);
      return { ok: true, request: pid, status: 'BEKULDVE' };
    });
  }
}
