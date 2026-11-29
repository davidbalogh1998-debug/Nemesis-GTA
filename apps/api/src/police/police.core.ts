/**
 * CORE 8.0 – LAW ENFORCEMENT közös réteg.
 * A rendőr jogosultsága = a 4.0-s rangjogok (institution_ranks.permissions) ∪ az aktív beosztásaihoz tartozó egységjogok
 * (police_units.permissions) – az egységjogok KIZÁRÓLAG szolgálatban aktívak. Szolgálaton kívül (police_offduty_access = 0)
 * semmilyen rendőrségi adat nem érhető el (StateCore.ic). OOC adminisztrátori szerep IC rendőri jogot nem ad: minden végpont
 * a játékos saját karakterének aktív rendőrségi tagságát kéri.
 */
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { randomBytes } from 'crypto';
import { LifeCore } from '../life/life.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

export const UNIT_KIND_HU: Record<string, string> = { KAPITANYSAG: 'Rendőrkapitányság', JAROR: 'Járőrszolgálat', KOZLEKEDES: 'Közlekedésrendészet', BUNUGYI: 'Bűnügyi osztály',
  NYOMOZO: 'Nyomozók', KULONLEGES: 'Különleges műveleti egység', BELSO_ELLENORZES: 'Belső ellenőrzés', AKADEMIA: 'Rendőrakadémia' };
export const POLICE_PERMS_HU: Record<string, string> = {
  'police.traffic': 'Közlekedésrendészeti intézkedés', 'police.custody': 'Rendőri intézkedés, őrizet', 'police.investigate': 'Nyomozás', 'police.equipment': 'Szolgálati felszerelés',
  'dispatch.radio': 'Szolgálati rádió', 'police.unit.manage': 'Egységbeosztás', 'police.promote': 'Előléptetés', 'police.review': 'Teljesítményértékelés', 'police.discipline': 'Fegyelmi jogkör',
  'police.traffic.camera': 'Traffipax-nyilvántartás', 'police.impound.release': 'Lefoglalt jármű kiadása', 'police.investigate.lead': 'Nyomozásvezetés', 'police.lab': 'Laborvizsgálat, minta-összevetés',
  'police.camera': 'Kamerarendszer', 'police.special': 'Különleges egység', 'police.special.command': 'Különleges művelet vezetése', 'police.ia': 'Belső ellenőrzés', 'police.training': 'Képzés, vizsgáztatás',
};

export interface Officer { c: any; m: any; duty: any; units: any[]; perms: Set<string> }

@Injectable()
export class PoliceCore {
  constructor(public k: LifeCore) {}
  get db() { return this.k.db; }
  tx<R>(fn: (t: any) => Promise<R>) { return this.k.tx(fn) as Promise<R>; }
  int(key: string) { return this.k.int(key); }
  nextId(prefix: string, t?: any, pad = 6) { return this.k.nextId(prefix, t, pad); }

  /**
   * Szolgálatban lévő rendőr a kért joggal. A jog származhat a rangból vagy (szolgálatban) egy aktív beosztás egységéből.
   * unitKinds megadásakor az adott egységtípusú aktív beosztás is kötelező.
   */
  async officer(u: AuthUser, cid: string, perm: string, o: { unitKinds?: string[]; duty?: boolean; module?: string } = {}, t?: any): Promise<Officer> {
    if (o.module) await this.k.requireModule(o.module, POLICE_PERMS_HU[perm] || perm);
    const base = await this.k.state.ic(u, cid, 'police.mdt', { type: 'POLICE', duty: o.duty !== false }, t);
    const db = t || this.db;
    const units = (await sql<any>`SELECT a.id, a.position, a.is_commander, pu.id AS unit_id, pu.code, pu.name, pu.kind, pu.permissions FROM police_assignments a JOIN police_units pu ON pu.id = a.unit_id
      WHERE a.character_id = ${base.c.id} AND a.status = 'ACTIVE' AND pu.active`.execute(db)).rows;
    const perms = new Set<string>(base.m.permissions || []);
    if (base.duty) for (const un of units) for (const p of un.permissions || []) perms.add(p);
    if (base.m.is_leader) perms.add('faction.manage');
    if (!perms.has(perm)) throw forbidden('IC_PERMISSION', `Ehhez nincs rendőrségi jogosultságod (${POLICE_PERMS_HU[perm] || perm}).`);
    if (o.unitKinds && !units.some((x: any) => o.unitKinds!.includes(x.kind))) throw forbidden('UNIT_REQUIRED', `Ehhez a következő egység beosztása kell: ${o.unitKinds.map((x) => UNIT_KIND_HU[x] || x).join(', ')}.`);
    return { c: base.c, m: base.m, duty: base.duty, units, perms };
  }
  /** IC célszemély (NB-azonosító vagy belső id) – OOC adat nélkül */
  async subject(ref: string, t?: any) {
    const c = await (t || this.db).selectFrom('characters').select(['id', 'public_id', 'user_id', 'first_name', 'last_name', 'status']).where((eb: any) => eb.or([eb('public_id', '=', String(ref || '').toUpperCase()), eb(sql`id::text`, '=', String(ref || ''))])).executeTakeFirst();
    if (!c) throw notFound('PERSON_NOT_FOUND', 'Nincs ilyen személy a nyilvántartásban.');
    return c;
  }
  /** egy felhasználó karakterei egymás ellen nem intézkedhetnek (alt-visszaélés ellen) */
  async assertNotSelf(o: Officer, subj: any) {
    if (subj.id === o.c.id) throw forbidden('SELF', 'Saját karaktered ellen nem intézkedhetsz.');
    if (subj.user_id && subj.user_id === o.c.user_id) throw forbidden('SAME_USER', 'Ugyanannak a játékosnak a másik karaktere ellen nem intézkedhetsz.');
  }
  async audit(action: string, u: AuthUser | null, target: string, id: string, data: any, t?: any) { await this.k.log(action, u?.id || null, target, id, data, t); }
  async timeline(t: any, caseId: string | null | undefined, kind: string, text: string, ref: string | null, actor: string | null) {
    if (!caseId) return; await t.insertInto('case_timeline').values({ case_id: caseId, kind, text: text.slice(0, 1000), ref, actor_character_id: actor }).execute();
  }
  async caseByRef(t: any, ref: string) {
    const pc = await t.selectFrom('police_cases').selectAll().where('public_id', '=', String(ref || '').toUpperCase()).executeTakeFirst();
    if (!pc) throw notFound('CASE_NOT_FOUND', 'Nincs ilyen ügy.'); return pc;
  }
  /** ügyhozzáférés: az ügy vezetője, a hozzárendelt nyomozók, a készítő, vagy nyomozásvezetési jog (azonos intézmény) */
  async caseAccess(t: any, o: Officer, pc: any, write = false) {
    if (pc.institution_id !== o.m.institution_id) throw notFound('CASE_NOT_FOUND', 'Nincs ilyen ügy.');
    if (o.perms.has('police.investigate.lead') || o.perms.has('police.ia')) return;
    if (pc.lead_character_id === o.c.id || pc.created_by_character_id === o.c.id) return;
    const a = await t.selectFrom('case_assignments').select('id').where('case_id', '=', pc.id).where('character_id', '=', o.c.id).where('ended_at', 'is', null).executeTakeFirst();
    if (a) return;
    if (!write) return; // olvasás: a 4.0 MDT szabálya szerint az intézmény szolgálatban lévő rendőrei láthatják az ügyet
    throw forbidden('CASE_FORBIDDEN', 'Ennek az ügynek nem vagy kijelölt nyomozója.');
  }
  /** fiktív biometrikus azonosítók (játékon belül generált véletlen kódok – valós adat nem) */
  async bioIds(t: any, charId: string) {
    const ex = await t.selectFrom('character_bio_ids').selectAll().where('character_id', '=', charId).executeTakeFirst();
    if (ex) return ex;
    const rnd = () => { const h = randomBytes(4).toString('hex').toUpperCase(); return `${h.slice(0, 4)}-${h.slice(4)}`; };
    await t.insertInto('character_bio_ids').values({ character_id: charId, fingerprint_id: `UJJ-${rnd()}`, dna_id: `DNS-${rnd()}` }).onConflict((oc: any) => oc.column('character_id').doNothing()).execute();
    return t.selectFrom('character_bio_ids').selectAll().where('character_id', '=', charId).executeTakeFirstOrThrow();
  }
  assert(cond: any, code: string, msg: string, kind: 'bad' | 'forbidden' | 'conflict' | 'notFound' = 'bad') {
    if (!cond) throw (kind === 'forbidden' ? forbidden : kind === 'conflict' ? conflict : kind === 'notFound' ? notFound : bad)(code, msg);
  }
}
