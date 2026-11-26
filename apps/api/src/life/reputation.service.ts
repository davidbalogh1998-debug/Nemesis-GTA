import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { LifeCore, r2 } from './life.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

const DIM_HU: Record<string, string> = { SZAKMAI: 'Szakmai hírnév', VALLALKOZOI: 'Vállalkozói megítélés', MUNKALTATOI: 'Munkáltatói értékelés', UGYFEL: 'Ügyfélértékelés' };
const PRIOR_MEAN = 3, PRIOR_N = 5;

/**
 * REPUTATION ENGINE – többdimenziós hírnév.
 * Értékelés CSAK egy valós, ellenőrizhető ügylet résztvevőjeként adható (vásárlási bizonylat, munkaviszony ledolgozott műszakkal,
 * fuvarmegbízás, egészségügyi ellátás), ügyletenként és dimenziónként egyszer. Manipuláció elleni védelem:
 *  - ugyanazon felhasználó másik karaktere nem értékelheti (alt-fiók / önértékelés);
 *  - cégtag / alkalmazott nem értékelheti a saját cégét;
 *  - kölcsönös (7 napon belüli, egymásra adott) értékelések súlya 0 és megjelölésre kerülnek (összejátszás);
 *  - napi korlát; új fiók értékelése fél súllyal számít;
 *  - az összesítés Bayes-átlag (kevés értékelés nem tud szélsőséges pontszámot adni).
 * A BŰNÖZŐI hírnév (CORE 7.0 előkészítés) külön, bizalmas tábla: nincs játékos- vagy rendőrségi végpont, nem része semmilyen profilnak.
 */
@Injectable()
export class ReputationService {
  constructor(private k: LifeCore) {}
  private get db() { return this.k.db; }

  /** Az ügylet ellenőrzése: visszaadja az értékelt alanyt, ha a bíráló valóban részese volt. */
  private async context(t: any, reviewerId: string, type: string, ref: string, dim: string) {
    if (type === 'VASARLAS') {
      const r = await t.selectFrom('sales_receipts as r').innerJoin('shops as s', 's.id', 'r.shop_id').select(['r.buyer_character_id', 's.business_id']).where('r.public_id', '=', ref).executeTakeFirst();
      if (!r) throw notFound('CONTEXT_NOT_FOUND', 'Nincs ilyen vásárlási bizonylat.');
      if (dim === 'VALLALKOZOI' && r.buyer_character_id === reviewerId) return { type: 'BUSINESS', id: r.business_id };
      if (dim === 'UGYFEL' && (await this.isMember(t, reviewerId, r.business_id))) return { type: 'CHARACTER', id: r.buyer_character_id };
    } else if (type === 'MUNKAVISZONY') {
      const r = await t.selectFrom('employment_contracts').select(['id', 'character_id', 'business_id']).where('public_id', '=', ref).executeTakeFirst();
      if (!r || !r.business_id) throw notFound('CONTEXT_NOT_FOUND', 'Nincs ilyen (céges) munkaviszony.');
      const shifts = await t.selectFrom('work_shifts').select('id').where('contract_id', '=', r.id).where('ended_at', 'is not', null).executeTakeFirst();
      if (!shifts) throw conflict('NO_WORK_DONE', 'Munkaviszony értékeléséhez legalább egy lezárt műszak kell.');
      if (dim === 'MUNKALTATOI' && r.character_id === reviewerId) return { type: 'BUSINESS', id: r.business_id };
      if (dim === 'SZAKMAI' && (await this.isMember(t, reviewerId, r.business_id))) return { type: 'CHARACTER', id: r.character_id };
    } else if (type === 'FUVAR') {
      const r = await t.selectFrom('shipments').select(['shipper_business_id', 'carrier_business_id', 'driver_character_id', 'status']).where('public_id', '=', ref).executeTakeFirst();
      if (!r) throw notFound('CONTEXT_NOT_FOUND', 'Nincs ilyen fuvar.');
      if (!['DELIVERED', 'RECEIVED', 'CLOSED'].includes(r.status)) throw conflict('NOT_COMPLETED', 'Csak teljesített fuvar értékelhető.');
      if (dim === 'SZAKMAI' && r.driver_character_id && (await this.isMember(t, reviewerId, r.shipper_business_id))) return { type: 'CHARACTER', id: r.driver_character_id };
      if (dim === 'VALLALKOZOI' && r.carrier_business_id && (await this.isMember(t, reviewerId, r.shipper_business_id))) return { type: 'BUSINESS', id: r.carrier_business_id };
    } else if (type === 'SZOLGALTATAS') {
      const r = await t.selectFrom('medical_events').select(['character_id', 'provider_character_id']).where('public_id', '=', ref).executeTakeFirst();
      if (!r) throw notFound('CONTEXT_NOT_FOUND', 'Nincs ilyen ellátási esemény.');
      if (dim === 'SZAKMAI' && r.character_id === reviewerId && r.provider_character_id) return { type: 'CHARACTER', id: r.provider_character_id };
    }
    throw forbidden('NOT_A_PARTY', 'Ezt az ügyletet ebben a dimenzióban nem értékelheted (nem voltál a megfelelő fél).');
  }
  private async isMember(t: any, charId: string, businessId: string | null) {
    if (!businessId) return false;
    return !!(await t.selectFrom('business_members').select('character_id').where('business_id', '=', businessId).where('character_id', '=', charId).executeTakeFirst());
  }
  private async usersOf(t: any, subject: { type: string; id: string }) {
    if (subject.type === 'CHARACTER') return (await t.selectFrom('characters').select('user_id').where('id', '=', subject.id).execute()).map((x: any) => x.user_id);
    return (await t.selectFrom('business_members as m').innerJoin('characters as c', 'c.id', 'm.character_id').select('c.user_id').where('m.business_id', '=', subject.id).execute()).map((x: any) => x.user_id);
  }

  async review(u: AuthUser, d: { characterId: string; contextType: string; contextRef: string; dimension: string; rating: number; comment?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    if (!DIM_HU[d.dimension]) throw bad('BAD_DIMENSION', 'Ismeretlen értékelési szempont.');
    if (!Number.isInteger(d.rating) || d.rating < 1 || d.rating > 5) throw bad('BAD_RATING', 'Az értékelés 1–5 csillag.');
    const comment = d.comment ? this.k.cx.validText(d.comment, 500, 'A megjegyzés').trim() : null;
    return this.k.tx(async (t) => {
      await this.k.lock(t, `review:${c.id}`);
      const subj = await this.context(t, c.id, d.contextType, String(d.contextRef || '').toUpperCase(), d.dimension);
      if (subj.type === 'CHARACTER' && subj.id === c.id) throw forbidden('SELF_REVIEW', 'Saját magadat nem értékelheted.');
      if ((await this.usersOf(t, subj)).includes(u.id)) throw forbidden('SELF_REVIEW', 'Saját (másik) karaktered vagy cégedet nem értékelheted.');
      if (subj.type === 'BUSINESS' && (await this.isMember(t, c.id, subj.id))) throw forbidden('SELF_REVIEW', 'Saját cégedet nem értékelheted.');
      const today = Number((await sql<any>`SELECT count(*)::int n FROM reviews WHERE reviewer_character_id = ${c.id} AND created_at >= date_trunc('day', now())`.execute(t)).rows[0].n);
      if (today >= (await this.k.int('review_daily_limit'))) throw conflict('DAILY_LIMIT', 'Elérted a napi értékelési korlátot.');
      // súly: fiatal fiók fél súllyal
      const acc = await t.selectFrom('users').select('created_at').where('id', '=', u.id).executeTakeFirstOrThrow();
      let weight = Date.now() - new Date(acc.created_at).getTime() < (await this.k.int('review_min_account_days')) * 86400000 ? 0.5 : 1;
      let flag: string | null = null;
      // összejátszás: az alany 7 napon belül értékelte a bírálót (vagy a bíráló cégét)
      if (subj.type === 'CHARACTER') {
        const recip = await t.selectFrom('reviews').select(['id']).where('reviewer_character_id', '=', subj.id).where('subject_type', '=', 'CHARACTER').where('subject_id', '=', c.id).where('created_at', '>', new Date(Date.now() - 7 * 86400000)).execute();
        if (recip.length) { weight = 0; flag = 'Kölcsönös értékelés 7 napon belül (lehetséges összejátszás)'; await t.updateTable('reviews').set({ weight: 0, flagged: true, flag_reason: flag }).where('id', 'in', recip.map((x: any) => x.id)).execute(); }
      }
      try {
        await t.insertInto('reviews').values({ reviewer_character_id: c.id, subject_type: subj.type, subject_id: subj.id, dimension: d.dimension, rating: d.rating, comment, context_type: d.contextType, context_ref: String(d.contextRef).toUpperCase(), weight, flagged: !!flag, flag_reason: flag }).execute();
      } catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_REVIEWED', 'Ezt az ügyletet ebben a szempontban már értékelted.'); throw e; }
      return { ok: true, weight, flagged: !!flag };
    });
  }

  private async score(subjectType: string, subjectId: string, dim?: string) {
    let q = this.db.selectFrom('reviews').select(['dimension', ({ fn }: any) => fn.sum(sql`rating * weight`).as('sw'), ({ fn }: any) => fn.sum('weight').as('w'), ({ fn }: any) => fn.countAll().as('n')])
      .where('subject_type', '=', subjectType).where('subject_id', '=', subjectId).where('hidden', '=', false).groupBy('dimension');
    if (dim) q = q.where('dimension', '=', dim);
    const r = await q.execute();
    return Object.fromEntries(r.map((x: any) => { const w = Number(x.w || 0), sw = Number(x.sw || 0); return [x.dimension, { score: r2((PRIOR_MEAN * PRIOR_N + sw) / (PRIOR_N + w)), reviews: Number(x.n) }]; }));
  }
  /** Saját hírnév – minden dimenzió (a bűnözői hírnév NEM része). */
  async mine(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const own = await this.score('CHARACTER', c.id);
    const biz = await this.db.selectFrom('business_members as m').innerJoin('businesses as b', 'b.id', 'm.business_id').select(['b.id', 'b.public_id', 'b.name']).where('m.character_id', '=', c.id).execute();
    const bizScores = []; for (const b of biz) bizScores.push({ id: b.public_id, name: b.name, ...(await this.score('BUSINESS', b.id)) });
    const rels = Number((await sql<any>`SELECT count(*)::int n FROM ic_relationships WHERE status='ACTIVE' AND (a_character_id = ${c.id} OR b_character_id = ${c.id})`.execute(this.db)).rows[0].n);
    const reviewsGot = Number((await sql<any>`SELECT count(DISTINCT reviewer_character_id)::int n FROM reviews WHERE subject_type='CHARACTER' AND subject_id = ${c.id} AND hidden = false`.execute(this.db)).rows[0].n);
    const known = rels * 3 + reviewsGot * 2;
    const inst = (await sql<any>`SELECT i.short_name, r.level, r.name AS rank, m.joined_at, (SELECT max(level) FROM institution_ranks WHERE institution_id = i.id) AS max_level,
        (SELECT COALESCE(sum(EXTRACT(EPOCH FROM (COALESCE(d.ended_at, now()) - d.started_at)))/3600,0)::int FROM duty_sessions d WHERE d.character_id = m.character_id AND d.institution_id = i.id) AS duty_hours
      FROM institution_members m JOIN institutions i ON i.id = m.institution_id LEFT JOIN institution_ranks r ON r.id = m.rank_id WHERE m.character_id = ${c.id} AND m.status = 'ACTIVE'`.execute(this.db)).rows;
    return {
      dimensions: [
        { key: 'SZAKMAI', name: DIM_HU.SZAKMAI, ...(own.SZAKMAI || { score: null, reviews: 0 }) },
        { key: 'UGYFEL', name: DIM_HU.UGYFEL, ...(own.UGYFEL || { score: null, reviews: 0 }) },
        { key: 'KOZOSSEGI_ISMERTSEG', name: 'Közösségi ismertség (IC)', score: Math.min(100, known), level: known >= 60 ? 'Ismert arc' : known >= 20 ? 'Ismerős' : 'Újonc', reviews: reviewsGot },
      ],
      businesses: bizScores.map((b: any) => ({ id: b.id, name: b.name, vallalkozoi: b.VALLALKOZOI || null, munkaltatoi: b.MUNKALTATOI || null })),
      organizations: inst.map((x: any) => ({ name: x.short_name, rank: x.rank, trust: Math.min(100, Math.round((Number(x.duty_hours) / 2) + (Date.now() - new Date(x.joined_at).getTime()) / 86400000)),
        progressPct: x.max_level ? Math.round((Number(x.level || 0) / Number(x.max_level)) * 100) : null, dutyHours: Number(x.duty_hours) })),
      note: 'Pontszám: 1–5 (Bayes-átlag, kevés értékelésnél 3 felé húz). A bűnözői megítélés nem nyilvános és itt nem jelenik meg.',
    };
  }
  /** Nyilvános hírnév (más karakter / cég) – csak pontszámok, értékelők személye nélkül. */
  async publicOf(ref: string) {
    if (/^NB-/i.test(ref)) { const c = await this.k.activeChar(ref); const s = await this.score('CHARACTER', c.id); return { type: 'CHARACTER', id: c.public_id, name: c.fullName, scores: s }; }
    const b = await this.db.selectFrom('businesses').select(['id', 'public_id', 'name']).where('public_id', '=', String(ref).toUpperCase()).executeTakeFirst();
    if (!b) throw notFound('NOT_FOUND', 'Nincs ilyen karakter vagy cég.');
    return { type: 'BUSINESS', id: b.public_id, name: b.name, scores: await this.score('BUSINESS', b.id) };
  }
  /** Moderáció: megjelölt értékelések (tulajdonos). */
  async flagged() {
    const r = await this.db.selectFrom('reviews as r').innerJoin('characters as c', 'c.id', 'r.reviewer_character_id').select(['r.id', 'r.subject_type', 'r.subject_id', 'r.dimension', 'r.rating', 'r.comment', 'r.flag_reason', 'r.hidden', 'r.created_at', 'c.public_id as reviewer'])
      .where((eb: any) => eb.or([eb('r.flagged', '=', true), eb('r.hidden', '=', true)])).orderBy('r.created_at', 'desc').limit(200).execute();
    return { items: r };
  }
  async hide(u: AuthUser, id: string, d: { hidden: boolean; reason: string }) {
    if (!d.reason || d.reason.trim().length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező.');
    await this.db.updateTable('reviews').set({ hidden: !!d.hidden }).where('id', '=', id).execute();
    await this.k.log('life.reputation.hide', u.id, 'review', id, { hidden: !!d.hidden, reason: d.reason });
    return { ok: true };
  }

  // ---------- BIZALMAS bűnözői hírnév (CORE 7.0 előkészítés) ----------
  /** Csak belső modul (SDK) hívhatja; idempotens a (karakter, modul, ref) hármasra. */
  async criminalAdjust(charId: string, moduleId: string, delta: number, ref: string) {
    return this.k.tx(async (t) => {
      try { await t.insertInto('criminal_reputation_events').values({ character_id: charId, module_id: moduleId, delta: Math.round(delta), ref }).execute(); }
      catch (e: any) { if (e?.code === '23505') return { replayed: true }; throw e; }
      const r = await t.insertInto('criminal_reputation').values({ character_id: charId, score: Math.round(delta) })
        .onConflict((oc: any) => oc.column('character_id').doUpdateSet({ score: sql`criminal_reputation.score + ${Math.round(delta)}`, updated_at: new Date() })).returning(['score']).executeTakeFirst();
      const tier = r.score >= 500 ? 'HIRHEDT' : r.score >= 150 ? 'ISMERT' : r.score >= 30 ? 'FELTUNO' : 'ISMERETLEN';
      await t.updateTable('criminal_reputation').set({ tier }).where('character_id', '=', charId).execute();
      return { replayed: false };
    });
  }
  /** Tulajdonosi betekintés – kizárólag indoklással, auditálva (a hozzáférés ténye is naplózódik). */
  async criminalOwnerView(u: AuthUser, ref: string, reason: string) {
    if (!reason || reason.trim().length < 10) throw bad('REASON_REQUIRED', 'A betekintés indoklása kötelező (min. 10 karakter).');
    const c = await this.k.char(ref);
    const r = await this.db.selectFrom('criminal_reputation').selectAll().where('character_id', '=', c.id).executeTakeFirst();
    await this.k.log('life.criminal_rep.view', u.id, 'character', c.public_id, { reason });
    return { character: c.public_id, score: r?.score || 0, tier: r?.tier || 'ISMERETLEN', note: 'Bizalmas – ne add tovább játékosnak vagy frakciónak.' };
  }
}
