/**
 * CORE 8.0 – rendőri intézkedés szerveroldali állapotgépe (fiktív RP): személyazonosság-ellenőrzés → elfogás → bilincselés → motozás →
 * lefoglalás → előállítás (4.0 letartóztatás + fiktív minták rögzítése) → őrizet (szerveroldali maximális idővel) → ügyvéd → kihallgatás →
 * szabadon engedés / bírósági átadás → befogadás a bv-be. Minden átmenet: jogalap, jogosultság, időpont, résztvevő, indoklás,
 * append-only eseménynapló + audit. A fizikai bilincselés, animáció, mozgatás és mozgáskorlátozás hiteles játékadapter nélkül NEM végleges.
 */
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { PoliceCore, Officer } from './police.core';
import { PoliceService } from '../state/police.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

export const STATE_HU: Record<string, string> = { NYITOTT: 'Intézkedés megnyitva', IGAZOLTATVA: 'Személyazonosság ellenőrizve', ELFOGVA: 'Elfogva', BILINCSBEN: 'Megbilincselve (adapterfüggő)', MOTOZVA: 'Megmotozva',
  ELOALLITVA: 'Előállítva', ORIZETBEN: 'Őrizetben', KIHALLGATVA: 'Kihallgatva', SZABADON_ENGEDVE: 'Szabadon engedve', BIROSAGNAK_ATADVA: 'Bíróságnak átadva', BV_BE_SZALLITVA: 'Bv-intézetbe szállítva', LEZARVA: 'Lezárva' };
/** megengedett átmenetek (bármely nem lezárt állapotból szabadon engedhető) */
const NEXT: Record<string, string[]> = {
  NYITOTT: ['IGAZOLTATVA', 'ELFOGVA'], IGAZOLTATVA: ['ELFOGVA'], ELFOGVA: ['BILINCSBEN', 'MOTOZVA', 'ELOALLITVA'], BILINCSBEN: ['MOTOZVA', 'ELOALLITVA'], MOTOZVA: ['ELOALLITVA'],
  ELOALLITVA: ['ORIZETBEN'], ORIZETBEN: ['KIHALLGATVA', 'BIROSAGNAK_ATADVA'], KIHALLGATVA: ['BIROSAGNAK_ATADVA', 'ORIZETBEN'], BIROSAGNAK_ATADVA: ['BV_BE_SZALLITVA', 'LEZARVA'],
};
const CLOSED = ['SZABADON_ENGEDVE', 'BV_BE_SZALLITVA', 'LEZARVA'];

/** azok a lépések, amelyek fizikai részét (bilincselés, mozgatás/előállítás) csak a hiteles játékadapter véglegesítheti */
export const PHYSICAL_STATES = ['BILINCSBEN', 'ELOALLITVA'];
@Injectable()
export class CustodyService {
  constructor(private p: PoliceCore, private police: PoliceService) {}
  private get db() { return this.p.db; }
  private async load(t: any, id: string, lock = true) {
    let q = t.selectFrom('police_actions').selectAll().where('public_id', '=', String(id).toUpperCase()); if (lock) q = q.forUpdate();
    const a = await q.executeTakeFirst(); if (!a) throw notFound('ACTION_NOT_FOUND', 'Nincs ilyen intézkedés.'); return a;
  }
  private async event(t: any, a: any, to: string, actor: string | null, reason: string, data: any = {}, physical = false) {
    await t.insertInto('police_action_events').values({ action_id: a.id, from_state: a.state, to_state: to, actor_character_id: actor, reason: reason.slice(0, 500), data: JSON.stringify(data), physical_verified: physical }).execute();
  }
  private assertActor(o: Officer, a: any) {
    if (a.institution_id !== o.m.institution_id) throw notFound('ACTION_NOT_FOUND', 'Nincs ilyen intézkedés.');
    if (a.subject_character_id === o.c.id) throw forbidden('SELF', 'Saját intézkedésedben nem járhatsz el.');
  }
  private async move(t: any, a: any, to: string, o: Officer, reason: string, data: any = {}) {
    if (CLOSED.includes(a.state)) throw conflict('ACTION_CLOSED', 'Az intézkedés lezárult.');
    if (to !== 'SZABADON_ENGEDVE' && !(NEXT[a.state] || []).includes(to)) throw conflict('BAD_TRANSITION', `${STATE_HU[a.state]} → ${STATE_HU[to] || to} átmenet nem megengedett.`);
    await this.event(t, a, to, o.c.id, reason, data);
    await t.updateTable('police_actions').set({ state: to, ...(CLOSED.includes(to) ? { closed_at: new Date() } : {}) }).where('id', '=', a.id).execute();
    await this.p.audit(`police.action.${to.toLowerCase()}`, null, 'police_action', a.public_id, { by: o.c.public_id, reason }, t);
    await this.p.timeline(t, a.case_id, 'INTEZKEDES', `${a.public_id}: ${STATE_HU[to]}`, a.public_id, o.c.id);
  }

  /** intézkedés megnyitása: jogalap (hatályos tényállás / aktív elfogatóparancs / tettenérés / közlekedési / igazoltatás) és indoklás nélkül nem lehet */
  async open(u: AuthUser, d: { characterId: string; subject: string; legalBasisKind: string; legalBasis: string; reason: string; caseId?: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.custody', { module: 'police.custody' });
    this.p.assert(d.reason && d.reason.trim().length >= 5, 'REASON_REQUIRED', 'Az intézkedés indoklása kötelező (min. 5 karakter).');
    const kind = String(d.legalBasisKind || '').toUpperCase();
    this.p.assert(['TORVENY', 'ELFOGATOPARANCS', 'TETTENERES', 'KOZLEKEDESI', 'IGAZOLTATAS'].includes(kind), 'LEGAL_BASIS_REQUIRED', 'Jogalap: TORVENY, ELFOGATOPARANCS, TETTENERES, KOZLEKEDESI, IGAZOLTATAS.');
    return this.p.tx(async (t) => {
      const s = await this.p.subject(d.subject, t); await this.p.assertNotSelf(o, s);
      let warrant: any = null;
      if (kind === 'ELFOGATOPARANCS') {
        warrant = await t.selectFrom('warrants').selectAll().where('subject_character_id', '=', s.id).where('status', '=', 'ACTIVE').where('kind', '=', 'ARREST').executeTakeFirst();
        if (!warrant) throw bad('NO_WARRANT', 'A személy ellen nincs aktív elfogatóparancs.');
      }
      if (kind === 'TORVENY' || kind === 'TETTENERES') await this.p.k.state.lawAt(String(d.legalBasis).toUpperCase().split(/[\s,;]/)[0], new Date(), t).catch(() => { throw bad('BAD_LAW', 'A jogalapban hatályos tényállás kódját add meg (pl. NBTK-1).'); });
      // rendőrrel szemben csak elfogatóparancs vagy tettenérés alapján (belső ellenőrzés értesül)
      const isOfficer = (await this.p.k.state.memberships(s.id, t)).some((m: any) => m.inst_type === 'POLICE');
      if (isOfficer && !['ELFOGATOPARANCS', 'TETTENERES'].includes(kind)) throw forbidden('OFFICER_SUBJECT', 'Rendőrrel szemben csak elfogatóparancs vagy tettenérés alapján intézkedhetsz.');
      const pc = d.caseId ? await this.p.caseByRef(t, d.caseId) : (warrant?.case_id ? await t.selectFrom('police_cases').selectAll().where('id', '=', warrant.case_id).executeTakeFirst() : null);
      const un = (await sql<any>`SELECT unit_id FROM dispatch_unit_members WHERE character_id = ${o.c.id} AND left_at IS NULL`.execute(t)).rows[0];
      const pid = await this.p.nextId('INT', t);
      let a: any;
      try {
        a = await t.insertInto('police_actions').values({ public_id: pid, subject_character_id: s.id, officer_character_id: o.c.id, institution_id: o.m.institution_id, unit_id: un?.unit_id || null, legal_basis_kind: kind,
          legal_basis: String(d.legalBasis || warrant?.public_id || '').slice(0, 300) || kind, warrant_id: warrant?.id || null, case_id: pc?.id || null, reason: d.reason.trim().slice(0, 500) }).returningAll().executeTakeFirstOrThrow();
      } catch (e: any) { if (e?.code === '23505') throw conflict('ACTION_OPEN', 'A személlyel szemben már folyamatban van egy intézkedés.'); throw e; }
      await this.event(t, { ...a, state: null }, 'NYITOTT', o.c.id, d.reason, { legalBasisKind: kind, legalBasis: a.legal_basis });
      await this.p.timeline(t, pc?.id, 'INTEZKEDES', `Intézkedés megnyitva: ${pid} (${kind})`, pid, o.c.id);
      if (isOfficer) await this.iaAuto(t, s.id, `Rendőrrel szembeni intézkedés: ${pid} (${kind})`);
      await this.p.audit('police.action.open', u, 'police_action', pid, { subject: s.public_id, kind, legalBasis: a.legal_basis }, t);
      return { ok: true, id: pid };
    });
  }
  async iaAuto(t: any, officerId: string, text: string) {
    const pid = await this.p.nextId('BEL', t);
    await t.insertInto('ia_cases').values({ public_id: pid, officer_character_id: officerId, source: 'AUTOMATIKUS', description: text.slice(0, 2000) }).execute();
    return pid;
  }
  /** személyazonosság ellenőrzése: a 4.0 IC-nézet (OOC adat nélkül), naplózva */
  async identify(u: AuthUser, id: string, d: { characterId: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.custody', { module: 'police.custody' });
    return this.p.tx(async (t) => {
      const a = await this.load(t, id); this.assertActor(o, a);
      const s = await this.p.subject(a.subject_character_id, t);
      const doc = (await sql<any>`SELECT public_id, status, expires_at FROM documents WHERE character_id = ${s.id} AND type_code = 'SZEMELYI' ORDER BY issued_at DESC LIMIT 1`.execute(t)).rows[0] || null;
      if (a.state === 'NYITOTT') await this.move(t, a, 'IGAZOLTATVA', o, 'Személyazonosság ellenőrzése', { document: doc?.public_id || null });
      await this.p.k.state.logQuery(t, u, o.c.id, o.m.institution_id, 'ACTION_IDENTIFY', a.public_id, 1);
      return { ok: true, person: { id: s.public_id, name: `${s.last_name} ${s.first_name}` }, document: doc, warrants: (await t.selectFrom('warrants').select(['public_id', 'kind']).where('subject_character_id', '=', s.id).where('status', '=', 'ACTIVE').execute()) };
    });
  }
  async transition(u: AuthUser, id: string, d: { characterId: string; to: string; reason: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.custody', { module: 'police.custody' });
    const to = String(d.to).toUpperCase();
    this.p.assert(d.reason && d.reason.trim().length >= 3, 'REASON_REQUIRED', 'Az átmenet indoklása kötelező.');
    if (['ELOALLITVA', 'ORIZETBEN', 'MOTOZVA', 'KIHALLGATVA', 'SZABADON_ENGEDVE', 'BV_BE_SZALLITVA', 'IGAZOLTATVA'].includes(to)) throw bad('USE_ENDPOINT', 'Ehhez az átmenethez a dedikált műveletet használd.');
    return this.p.tx(async (t) => {
      const a = await this.load(t, id); this.assertActor(o, a);
      if (to === 'BILINCSBEN') {
        if (!(await t.selectFrom('police_equipment_checkouts').select('id').where('character_id', '=', o.c.id).where('asset_code', '=', 'NMS-RND-BILINCS').where('returned_at', 'is', null).executeTakeFirst()))
          throw forbidden('EQUIPMENT_REQUIRED', 'Bilincseléshez a szolgálati bilincset ki kell venned.');
        await t.updateTable('police_actions').set({ cuffed: true }).where('id', '=', a.id).execute();
      }
      await this.move(t, a, to, o, d.reason.trim(), to === 'BILINCSBEN' ? { note: 'Szerveroldali állapot; a fizikai bilincselés és mozgáskorlátozás hiteles játékadapterrel véglegesíthető.' } : {});
      return { ok: true, state: to, physicalPending: PHYSICAL_STATES.includes(to) };
    });
  }
  /** motozás: a tárgylista megtekintése – másolat / mozgás nélkül */
  async search(u: AuthUser, id: string, d: { characterId: string; reason: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.custody', { module: 'police.custody' });
    return this.p.tx(async (t) => {
      const a = await this.load(t, id); this.assertActor(o, a);
      if (!['ELFOGVA', 'BILINCSBEN', 'MOTOZVA'].includes(a.state)) {
        const sw = await t.selectFrom('warrants').select('id').where('subject_character_id', '=', a.subject_character_id).where('status', '=', 'ACTIVE').where('kind', '=', 'SEARCH').executeTakeFirst();
        if (!sw) throw conflict('SEARCH_NOT_ALLOWED', 'Motozás elfogás után, vagy kutatási engedéllyel lehetséges.');
      }
      const cc = await this.p.k.charContainer(t, a.subject_character_id);
      const items = (await sql<any>`SELECT i.id, i.item_code, c.name, i.quantity, (EXISTS (SELECT 1 FROM blackmarket_items b WHERE b.item_code = i.item_code)) AS suspicious FROM item_instances i JOIN item_catalog c ON c.code = i.item_code WHERE i.container_id = ${cc.id} ORDER BY c.name`.execute(t)).rows;
      if (a.state !== 'MOTOZVA') await this.move(t, a, 'MOTOZVA', o, d.reason || 'Motozás', { items: items.length });
      else await this.event(t, a, 'MOTOZVA', o.c.id, 'Ismételt motozás', { items: items.length });
      return { ok: true, items: items.map((x: any) => ({ instanceId: x.id, item: x.item_code, name: x.name, quantity: x.quantity, suspicious: x.suspicious })) };
    });
  }
  /** lefoglalás: a tárgypéldány ÁTKERÜL a bizonyítéktárba (nincs másolat); egy példány egyszerre egyszer foglalható le */
  async seize(u: AuthUser, id: string, d: { characterId: string; instanceId: string; reason: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.custody', { module: 'police.custody' });
    this.p.assert(d.reason && d.reason.trim().length >= 3, 'REASON_REQUIRED', 'A lefoglalás indoklása kötelező.');
    return this.p.tx(async (t) => {
      const a = await this.load(t, id); this.assertActor(o, a);
      if (!['MOTOZVA', 'ELOALLITVA', 'ORIZETBEN', 'KIHALLGATVA'].includes(a.state)) throw conflict('SEIZE_NOT_ALLOWED', 'Lefoglalás motozás után lehetséges.');
      const cc = await this.p.k.charContainer(t, a.subject_character_id);
      const it = await t.selectFrom('item_instances').selectAll().where('id', '=', d.instanceId).where('container_id', '=', cc.id).forUpdate().executeTakeFirst();
      if (!it) throw notFound('ITEM_NOT_FOUND', 'A tárgy nincs a személynél (vagy már lefoglalták).');
      const ev = (await t.selectFrom('containers').select('id').where('kind', '=', 'EVIDENCE').executeTakeFirst())?.id
        || (await t.insertInto('containers').values({ kind: 'EVIDENCE', ref_id: '00000000-0000-0000-0000-000000000000', capacity_g: 1000000000 }).returning('id').executeTakeFirstOrThrow()).id;
      await t.updateTable('item_instances').set({ container_id: ev }).where('id', '=', it.id).execute();
      const pid = await this.p.nextId('LFG', t);
      // 4.0 esetbizonyíték (ha van ügy) – a bizonyíték-auditlánc része
      let evId: string | null = null;
      if (a.case_id) { evId = (await t.insertInto('evidence').values({ public_id: await this.p.k.state.nextId(t, 'BIZ'), case_id: a.case_id, kind: 'LEFOGLALT_TARGY', description: `Lefoglalt tárgy: ${it.item_code} ×${it.quantity} (${pid})`, location: 'Bizonyítéktár', collected_by_character_id: o.c.id }).returning('id').executeTakeFirstOrThrow()).id; }
      await t.insertInto('police_seizures').values({ public_id: pid, action_id: a.id, item_instance_id: it.id, item_code: it.item_code, quantity: it.quantity, from_container_id: cc.id, evidence_container_id: ev, evidence_id: evId, officer_character_id: o.c.id, reason: d.reason.trim().slice(0, 300) }).execute();
      await this.p.k.itemEvent(t, { key: `police-seize:${pid}`, kind: 'POLICE_SEIZE', code: it.item_code, instanceId: it.id, from: cc.id, to: ev, qty: it.quantity, charId: a.subject_character_id });
      await this.event(t, a, a.state, o.c.id, `Lefoglalás: ${it.item_code}`, { seizure: pid });
      await this.p.timeline(t, a.case_id, 'LEFOGLALAS', `Tárgy lefoglalva: ${it.item_code} ×${it.quantity} (${pid})`, pid, o.c.id);
      return { ok: true, id: pid };
    });
  }
  /** lefoglalt tárgy visszaadása a tulajdonosnak (pl. szabadon engedéskor) – egyszer */
  async returnSeized(u: AuthUser, id: string, d: { characterId: string; reason: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.custody', { module: 'police.custody' });
    return this.p.tx(async (t) => {
      const s = await t.selectFrom('police_seizures as s').innerJoin('police_actions as a', 'a.id', 's.action_id').selectAll('s').select(['a.subject_character_id', 'a.institution_id']).where('s.public_id', '=', String(id).toUpperCase()).forUpdate('s').executeTakeFirst();
      if (!s || s.institution_id !== o.m.institution_id) throw notFound('NOT_FOUND', 'Nincs ilyen lefoglalás.');
      if (s.status !== 'LEFOGLALVA') throw conflict('NOT_SEIZED', 'A tárgy már nincs lefoglalva.');
      const cc = await this.p.k.charContainer(t, s.subject_character_id);
      const moved = await t.updateTable('item_instances').set({ container_id: cc.id }).where('id', '=', s.item_instance_id).where('container_id', '=', s.evidence_container_id).executeTakeFirst();
      if (!Number(moved.numUpdatedRows)) throw conflict('NOT_IN_EVIDENCE', 'A tárgy nincs a bizonyítéktárban.');
      await t.updateTable('police_seizures').set({ status: 'VISSZAADVA' }).where('id', '=', s.id).execute();
      await this.p.k.itemEvent(t, { key: `police-return:${s.public_id}`, kind: 'POLICE_RETURN', code: s.item_code, instanceId: s.item_instance_id, from: s.evidence_container_id, to: cc.id, qty: s.quantity, charId: s.subject_character_id });
      await this.p.audit('police.seizure.return', u, 'police_seizure', s.public_id, { reason: d.reason }, t);
      return { ok: true };
    });
  }
  /** előállítás: 4.0 letartóztatási rekord + fiktív ujjlenyomat- és DNS-minta SZABÁLYOS rögzítése a rendőrségi nyilvántartásba */
  async book(u: AuthUser, id: string, d: { characterId: string; charges?: string[]; reason: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.custody', { module: 'police.custody' });
    const a0 = await this.load(this.db, id, false); this.assertActor(o, a0);
    if (!(NEXT[a0.state] || []).includes('ELOALLITVA')) throw conflict('BAD_TRANSITION', `${STATE_HU[a0.state]} állapotból nem állítható elő.`);
    const s = await this.p.subject(a0.subject_character_id);
    const charges = d.charges?.length ? d.charges : (['TORVENY', 'TETTENERES'].includes(a0.legal_basis_kind) ? [String(a0.legal_basis).toUpperCase().split(/[\s,;]/)[0]] : []);
    const pc = a0.case_id ? await this.db.selectFrom('police_cases').select('public_id').where('id', '=', a0.case_id).executeTakeFirst() : null;
    const ar = await this.police.arrest(u, { characterId: d.characterId, target: s.public_id, charges, caseId: pc?.public_id, location: 'Rendőrkapitányság – előállító helyiség' });
    return this.p.tx(async (t) => {
      const a = await this.load(t, id);
      const arr = await t.selectFrom('arrests').select('id').where('public_id', '=', (ar as any).publicId).executeTakeFirstOrThrow();
      await t.updateTable('police_actions').set({ arrest_id: arr.id }).where('id', '=', a.id).execute();
      await this.p.bioIds(t, s.id);
      for (const kind of ['UJJLENYOMAT', 'DNS']) await t.insertInto('police_bio_records').values({ character_id: s.id, kind, action_id: a.id, recorded_by_character_id: o.c.id }).onConflict((oc: any) => oc.columns(['character_id', 'kind']).doNothing()).execute();
      await this.move(t, a, 'ELOALLITVA', o, d.reason || 'Előállítás', { arrest: (ar as any).publicId, samples: ['UJJLENYOMAT', 'DNS'] });
      return { ok: true, arrest: (ar as any).publicId, physicalPending: true };
    });
  }
  /** őrizet: szerveroldali maximális idővel – lejártakor automatikusan megszűnik (jogosulatlan fogvatartás ellen) */
  async custody(u: AuthUser, id: string, d: { characterId: string; reason: string; minutes?: number }) {
    const o = await this.p.officer(u, d.characterId, 'police.custody', { module: 'police.custody' });
    return this.p.tx(async (t) => {
      const a = await this.load(t, id); this.assertActor(o, a);
      const max = await this.p.int('police_custody_max_min');
      const min = Math.max(10, Math.min(max, Number(d.minutes || max)));
      await t.updateTable('police_actions').set({ custody_started_at: new Date(), custody_until: new Date(Date.now() + min * 60000) }).where('id', '=', a.id).execute();
      await this.move(t, a, 'ORIZETBEN', o, d.reason || 'Őrizetbe vétel', { minutes: min, maxMinutes: max });
      return { ok: true, until: new Date(Date.now() + min * 60000) };
    });
  }
  /** ügyvéd kérése – az őrizetes (saját karakterével) vagy a rendőr rögzíti; kijelölhető konkrét ügyvéd karakter */
  async lawyer(u: AuthUser, id: string, d: { characterId: string; lawyer?: string }) {
    const me = await this.p.k.myChar(u, d.characterId);
    return this.p.tx(async (t) => {
      const a = await this.load(t, id);
      if (a.subject_character_id !== me.id) { const o = await this.p.officer(u, d.characterId, 'police.custody', { module: 'police.custody' }, t); this.assertActor(o, a); }
      if (CLOSED.includes(a.state)) throw conflict('ACTION_CLOSED', 'Az intézkedés lezárult.');
      const lw = d.lawyer ? await this.p.subject(d.lawyer, t) : null;
      await t.updateTable('police_actions').set({ lawyer_requested_at: a.lawyer_requested_at || new Date(), lawyer_character_id: lw?.id || a.lawyer_character_id }).where('id', '=', a.id).execute();
      await this.event(t, a, a.state, me.id, 'Ügyvédi segítség kérése', { lawyer: lw?.public_id || null });
      if (lw) await this.p.k.notifyChar(lw.id, { kind: 'LAWYER_REQUEST', title: 'Ügyvédi segítséget kértek egy rendőri intézkedésben', body: a.public_id });
      return { ok: true };
    });
  }
  /** kihallgatás: ha ügyvédet kértek, csak jelenlétében, lemondással, vagy a várakozási idő után; a vallomás a 4.0 ügyben rögzül */
  async interrogate(u: AuthUser, id: string, d: { characterId: string; summary: string; lawyerPresent?: boolean; waived?: boolean }) {
    const o = await this.p.officer(u, d.characterId, 'police.custody', { module: 'police.custody' });
    this.p.assert(d.summary && d.summary.trim().length >= 10, 'TEXT_REQUIRED', 'A kihallgatás összefoglalója legalább 10 karakter.');
    return this.p.tx(async (t) => {
      const a = await this.load(t, id); this.assertActor(o, a);
      if (!['ORIZETBEN', 'KIHALLGATVA'].includes(a.state)) throw conflict('NOT_IN_CUSTODY', 'Kihallgatás őrizetben lehetséges.');
      if (a.lawyer_requested_at && !d.lawyerPresent && !d.waived) {
        const wait = await this.p.int('police_lawyer_wait_min');
        if (Date.now() - new Date(a.lawyer_requested_at).getTime() < wait * 60000) throw conflict('LAWYER_REQUIRED', `Ügyvédet kértek: a kihallgatás csak az ügyvéd jelenlétében, lemondással, vagy ${wait} perc várakozás után kezdhető.`);
      }
      let st: any = null;
      const subj = await t.selectFrom('characters').select(['first_name', 'last_name']).where('id', '=', a.subject_character_id).executeTakeFirst();
      if (a.case_id) st = await t.insertInto('statements').values({ public_id: await this.p.k.state.nextId(t, 'VAL'), case_id: a.case_id, witness_character_id: a.subject_character_id, witness_name: subj ? `${subj.first_name} ${subj.last_name} (gyanúsított)` : 'Gyanúsított', text: `[Kihallgatás – ${a.public_id}] ${d.summary.trim()}`.slice(0, 10000), taken_by_character_id: o.c.id }).returning('id').executeTakeFirstOrThrow();
      const pid = await this.p.nextId('KIH', t);
      await t.insertInto('police_interrogations').values({ public_id: pid, action_id: a.id, case_id: a.case_id, officer_character_id: o.c.id, lawyer_present: !!d.lawyerPresent, waived_lawyer: !!d.waived, statement_id: st?.id || null, summary: d.summary.trim().slice(0, 5000) }).execute();
      if (a.state !== 'KIHALLGATVA') await this.move(t, a, 'KIHALLGATVA', o, 'Kihallgatás', { interrogation: pid, lawyerPresent: !!d.lawyerPresent, waived: !!d.waived });
      return { ok: true, id: pid };
    });
  }
  /** szabadon engedés: a 4.0 letartóztatás is lezárul; a lefoglalt tárgyak külön, indoklással adhatók vissza */
  async release(u: AuthUser, id: string, d: { characterId: string; reason: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.custody', { module: 'police.custody' });
    this.p.assert(d.reason && d.reason.trim().length >= 3, 'REASON_REQUIRED', 'Indoklás kötelező.');
    return this.p.tx(async (t) => {
      const a = await this.load(t, id); this.assertActor(o, a);
      await this.move(t, a, 'SZABADON_ENGEDVE', o, d.reason.trim());
      if (a.arrest_id) await t.updateTable('arrests').set({ status: 'RELEASED', released_at: new Date(), release_note: d.reason.slice(0, 500) }).where('id', '=', a.arrest_id).where('status', '=', 'IN_CUSTODY').execute();
      return { ok: true };
    });
  }
  /** bírósági átadás: az ügy az ügyészhez kerül (a vádemelés az ügyészi felületen, a rendőrségi ügyhöz kötve) */
  async handover(u: AuthUser, id: string, d: { characterId: string; reason: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.custody', { module: 'police.custody' });
    return this.p.tx(async (t) => {
      const a = await this.load(t, id); this.assertActor(o, a);
      if (!a.case_id) throw bad('CASE_REQUIRED', 'Bírósági átadáshoz rendőrségi ügy szükséges.');
      await this.move(t, a, 'BIROSAGNAK_ATADVA', o, d.reason || 'Bírósági átadás');
      await t.updateTable('police_cases').set({ status: 'SUBMITTED', forwarded_at: new Date() } as any).where('id', '=', a.case_id).where('status', 'in', ['OPEN', 'INVESTIGATING']).execute();
      return { ok: true };
    });
  }
  /** befogadáskor (PrisonService.afterAdmit horog): a nyitott intézkedés „bv-be szállítva” állapotba zárul */
  async onPrisonAdmit(t: any, charId: string) {
    const a = await t.selectFrom('police_actions').selectAll().where('subject_character_id', '=', charId).where('closed_at', 'is', null).forUpdate().executeTakeFirst();
    if (!a) return;
    await this.event(t, a, 'BV_BE_SZALLITVA', null, 'Jogerős ítélet alapján befogadva a bv-intézetbe');
    await t.updateTable('police_actions').set({ state: 'BV_BE_SZALLITVA', closed_at: new Date() }).where('id', '=', a.id).execute();
    if (a.arrest_id) await t.updateTable('arrests').set({ status: 'RELEASED', released_at: new Date(), release_note: 'Bv-intézetbe szállítva (jogerős ítélet)' }).where('id', '=', a.arrest_id).where('status', '=', 'IN_CUSTODY').execute();
  }
  /** ütem: lejárt őrizet automatikus megszüntetése + belső ellenőrzési jelzés (jogosulatlan fogvatartás ellen) */
  async tick() {
    const due = await this.db.selectFrom('police_actions').select(['public_id']).where('closed_at', 'is', null).where('custody_until', '<', new Date()).where('state', 'in', ['ORIZETBEN', 'KIHALLGATVA']).limit(100).execute();
    let n = 0;
    for (const x of due) await this.p.tx(async (t) => {
      const a = await this.load(t, x.public_id);
      if (a.closed_at || !a.custody_until || new Date(a.custody_until) > new Date()) return;
      await this.event(t, a, 'SZABADON_ENGEDVE', null, 'Az őrizet maximális ideje lejárt – automatikus szabadon engedés');
      await t.updateTable('police_actions').set({ state: 'SZABADON_ENGEDVE', closed_at: new Date() }).where('id', '=', a.id).execute();
      if (a.arrest_id) await t.updateTable('arrests').set({ status: 'RELEASED', released_at: new Date(), release_note: 'Őrizet lejárt' }).where('id', '=', a.arrest_id).where('status', '=', 'IN_CUSTODY').execute();
      await this.iaAuto(t, a.officer_character_id, `Az őrizet lejárt intézkedés nélkül (${a.public_id}) – automatikus szabadon engedés, ellenőrzendő.`);
      await this.p.k.notifyChar(a.subject_character_id, { kind: 'CUSTODY_ENDED', title: 'Az őrizeted lejárt – szabadon engedtek' }); n++;
    });
    return { released: n };
  }
  /** tulajdonosi (OOC) vészkioldás – csak indoklással, auditban, és automatikus belső ellenőrzési üggyel (visszaélés ellen) */
  async ownerForceRelease(u: AuthUser, id: string, d: { reason: string }) {
    this.p.assert(d.reason && d.reason.trim().length >= 15, 'REASON_REQUIRED', 'OOC beavatkozáshoz részletes indoklás kell (min. 15 karakter).');
    return this.p.tx(async (t) => {
      const a = await this.load(t, id);
      if (CLOSED.includes(a.state)) throw conflict('ACTION_CLOSED', 'Az intézkedés már lezárult.');
      await this.event(t, a, 'SZABADON_ENGEDVE', null, `OOC tulajdonosi beavatkozás: ${d.reason.trim()}`);
      await t.updateTable('police_actions').set({ state: 'SZABADON_ENGEDVE', closed_at: new Date() }).where('id', '=', a.id).execute();
      if (a.arrest_id) await t.updateTable('arrests').set({ status: 'RELEASED', released_at: new Date(), release_note: 'OOC beavatkozás' }).where('id', '=', a.arrest_id).execute();
      const ia = await t.insertInto('ia_cases').values({ public_id: await this.p.nextId('BEL', t), officer_character_id: a.officer_character_id, source: 'TULAJDONOSI_JELZES', description: `OOC vészkioldás (${a.public_id}): ${d.reason.trim()}`.slice(0, 2000) }).returning('public_id').executeTakeFirstOrThrow();
      await this.p.audit('owner.police.force_release', u, 'police_action', a.public_id, { reason: d.reason, ia: ia.public_id }, t);
      return { ok: true, ia: ia.public_id };
    });
  }
  async list(u: AuthUser, cid: string, open = true) {
    const o = await this.p.officer(u, cid, 'police.custody', { module: 'police.custody' });
    return { items: (await sql<any>`SELECT a.public_id, a.state, a.legal_basis_kind, a.legal_basis, a.cuffed, a.custody_until, a.lawyer_requested_at, a.created_at, a.closed_at, s.public_id AS subject, s.last_name || ' ' || s.first_name AS name,
        off.last_name || ' ' || off.first_name AS officer, pc.public_id AS case FROM police_actions a JOIN characters s ON s.id = a.subject_character_id JOIN characters off ON off.id = a.officer_character_id LEFT JOIN police_cases pc ON pc.id = a.case_id
      WHERE a.institution_id = ${o.m.institution_id} ${open ? sql`AND a.closed_at IS NULL` : sql``} ORDER BY a.id DESC LIMIT 200`.execute(this.db)).rows.map((x: any) => ({ ...x, stateHu: STATE_HU[x.state] })) };
  }
  async detail(u: AuthUser, id: string, cid: string) {
    const o = await this.p.officer(u, cid, 'police.custody', { module: 'police.custody' });
    const a = await this.load(this.db, id, false); if (a.institution_id !== o.m.institution_id) throw notFound('ACTION_NOT_FOUND', 'Nincs ilyen intézkedés.');
    return { action: { ...a, id: undefined, stateHu: STATE_HU[a.state] },
      events: (await sql<any>`SELECT e.from_state, e.to_state, e.reason, e.data, e.physical_verified, e.created_at, c.last_name || ' ' || c.first_name AS actor FROM police_action_events e LEFT JOIN characters c ON c.id = e.actor_character_id WHERE e.action_id = ${a.id} ORDER BY e.id`.execute(this.db)).rows.map((e: any) => ({ ...e, physicalRequired: PHYSICAL_STATES.includes(e.to_state) })),
      seizures: await this.db.selectFrom('police_seizures').select(['public_id', 'item_code', 'quantity', 'status', 'reason', 'created_at']).where('action_id', '=', a.id).execute(),
      interrogations: await this.db.selectFrom('police_interrogations').select(['public_id', 'lawyer_present', 'waived_lawyer', 'summary', 'created_at']).where('action_id', '=', a.id).execute() };
  }
  /** az érintett (saját karakterével) láthatja a saját intézkedésének állapotát – jogalap, állapot, őrizet vége, lefoglalt tárgyai */
  async mine(u: AuthUser, cid: string) {
    const c = await this.p.k.myChar(u, cid);
    const rows = (await sql<any>`SELECT a.public_id, a.state, a.legal_basis_kind, a.legal_basis, a.custody_until, a.lawyer_requested_at, a.created_at, a.closed_at FROM police_actions a WHERE a.subject_character_id = ${c.id} ORDER BY a.id DESC LIMIT 10`.execute(this.db)).rows;
    return { items: rows.map((x: any) => ({ ...x, stateHu: STATE_HU[x.state] })) };
  }
}
