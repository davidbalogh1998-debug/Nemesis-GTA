import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { StateCore } from './core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/**
 * NEMESIS Prison Engine. A büntetési idő KIZÁRÓLAG szerveroldalon számolódik (ütemezett esemény + lusta frissítés):
 *  - REAL mód: a valós idő telik – kijelentkezés / újracsatlakozás nem befolyásolja.
 *  - ONLINE mód: csak a játékban (Game Bridge jelenlét) töltött idő számít – kijelentkezéskor az idő MEGÁLL, tehát nem „ülhető ki” offline.
 * A kliens soha nem küld eltelt időt; a szabadulás feltétele szerveroldali.
 */
@Injectable()
export class PrisonService {
  constructor(private k: StateCore) {}
  private get db() { return this.k.db; }
  /** CORE 7.1: horgok (a Prison Life modul regisztrálja) – ugyanabban a tranzakcióban futnak, ezért a tárgyak megőrzése / visszaadása atomi.
   *  A horgok a modul kikapcsolásától függetlenül futnak: a kikapcsolás nem okozhat tárgyvesztést vagy bent ragadást. */
  readonly hooks: { afterAdmit: ((t: any, inmate: any, fresh: boolean) => Promise<void>)[]; beforeRelease: ((t: any, inmate: any, status: string) => Promise<void>)[] } = { afterAdmit: [], beforeRelease: [] };
  /** a büntetés célideje és a jóváírások összege (7.1: fegyelmi meghosszabbítás és jó magaviselet / rehabilitáció) */
  static target(i: any) { return i.sentence_minutes + (i.discipline_minutes || 0); }
  static credits(i: any) { return (i.work_credit_minutes || 0) + (i.good_conduct_minutes || 0) + (i.rehab_credit_minutes || 0); }
  timeEvent(t: any, inmateId: string, kind: string, minutes: number, note: string | null, actor: string | null = null) {
    return t.insertInto('prison_time_events').values({ inmate_id: inmateId, kind, minutes, note, actor_character_id: actor }).execute();
  }

  async admit(t: any, o: { charId: string; verdictId?: string | null; arrestId?: string | null; minutes: number; paroleAfter?: number | null }) {
    const prison = await this.k.instByType('PRISON', t);
    if (await t.selectFrom('inmates').select('id').where('character_id', '=', o.charId).where('status', '=', 'IN_CUSTODY').executeTakeFirst()) {
      // már fogvatartott: a büntetés hozzáadódik (halmazati)
      const cur = await t.selectFrom('inmates').selectAll().where('character_id', '=', o.charId).where('status', '=', 'IN_CUSTODY').forUpdate().executeTakeFirst();
      await t.updateTable('inmates').set({ sentence_minutes: cur.sentence_minutes + o.minutes }).where('id', '=', cur.id).execute();
      await this.timeEvent(t, cur.id, 'ADDED_SENTENCE', o.minutes, o.verdictId ? 'Újabb jogerős ítélet (halmazati)' : 'Újabb büntetés');
      for (const h of this.hooks.afterAdmit) await h(t, cur, false);
      return { id: cur.id, publicId: cur.public_id };
    }
    const mode = (await this.k.int('prison_time_mode')) === 1 ? 'ONLINE' : 'REAL';
    const pid = await this.k.nextId(t, 'FOG');
    const r = await t.insertInto('inmates').values({ public_id: pid, character_id: o.charId, prison_institution_id: prison.id, verdict_id: o.verdictId || null, arrest_id: o.arrestId || null,
      sentence_minutes: o.minutes, parole_after_minutes: o.paroleAfter ?? null, time_mode: mode }).returning('id').executeTakeFirstOrThrow();
    await this.timeEvent(t, r.id, 'ADMIT', o.minutes, 'Befogadás');
    const row = await t.selectFrom('inmates').selectAll().where('id', '=', r.id).executeTakeFirstOrThrow();
    for (const h of this.hooks.afterAdmit) await h(t, row, true);
    return { id: r.id, publicId: pid };
  }
  /** Egy fogvatartott idejének frissítése (szerveroldali). Visszaadja, szabadult-e. */
  async tickOne(t: any, id: string) {
    const i = await t.selectFrom('inmates').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
    if (!i || i.status !== 'IN_CUSTODY') return { released: false };
    const now = Date.now(), last = new Date(i.last_tick_at).getTime();
    let add = Math.max(0, Math.floor((now - last) / 60000));
    if (i.time_mode === 'ONLINE') {
      const p = await t.selectFrom('character_presence').selectAll().where('character_id', '=', i.character_id).executeTakeFirst();
      // csak akkor telik, ha a karakter a játékban van (friss jelenléti jelzés); egyébként az idő áll
      if (!p || !p.online || now - new Date(p.last_seen_at).getTime() > 5 * 60000) add = 0;
    }
    const nextTick = new Date(last + Math.max(0, Math.floor((now - last) / 60000)) * 60000);
    const served = i.served_minutes + add;
    // CORE 7.1: jó magaviselet – csak fegyelmi esemény nélküli, elég magas magatartás-pontú időszak számít (a tulajdonos szabályozza)
    let eligible = i.conduct_eligible_minutes || 0, gc = i.good_conduct_minutes || 0;
    if (add > 0 && i.conduct != null) {
      const minC = await this.k.int('prison_good_conduct_min_conduct'), pct = await this.k.int('prison_good_conduct_pct');
      const recent = await t.selectFrom('prison_discipline').select('id').where('inmate_id', '=', i.id).where('status', '=', 'ACTIVE').where('created_at', '>', new Date(now - 24 * 3600e3)).executeTakeFirst();
      if (i.conduct >= minC && !recent) { eligible += add; gc = Math.max(gc, Math.floor((eligible * pct) / 100)); }
    }
    await t.updateTable('inmates').set({ served_minutes: served, last_tick_at: nextTick, ...(i.conduct != null ? { conduct_eligible_minutes: eligible, good_conduct_minutes: gc } : {}) } as any).where('id', '=', i.id).execute();
    const cur = { ...i, served_minutes: served, conduct_eligible_minutes: eligible, good_conduct_minutes: gc };
    if (served + PrisonService.credits(cur) >= PrisonService.target(cur)) { await this.releaseTx(t, cur, 'RELEASED', 'A büntetés letöltve.'); return { released: true }; }
    return { released: false, served, remaining: PrisonService.target(cur) - served - PrisonService.credits(cur) };
  }
  async releaseTx(t: any, i: any, status: 'RELEASED' | 'PAROLED', note: string) {
    for (const h of this.hooks.beforeRelease) await h(t, i, status);
    const remaining = Math.max(0, PrisonService.target(i) - i.served_minutes - PrisonService.credits(i));
    await t.updateTable('inmates').set({ status, released_at: new Date(), release_note: note, ...(status === 'PAROLED' ? { parole_until: new Date(Date.now() + remaining * 60000) } : {}) } as any).where('id', '=', i.id).execute();
    await this.timeEvent(t, i.id, status === 'PAROLED' ? 'PAROLE' : 'RELEASE', remaining, `${note} (letöltve: ${i.served_minutes}, munka: ${i.work_credit_minutes || 0}, magaviselet: ${i.good_conduct_minutes || 0}, program: ${i.rehab_credit_minutes || 0}, fegyelmi +${i.discipline_minutes || 0} perc)`);
    await t.updateTable('enforcements').set({ status: 'COMPLETED', note, updated_at: new Date() }).where('inmate_id', '=', i.id).where('status', 'in', ['PENDING', 'IN_PROGRESS']).execute();
  }
  /** Ütemezett feldolgozás: minden fogvatartott idejének frissítése (idempotens: a last_tick_at miatt nem számol duplán). */
  async tickAll() {
    const rows = await this.db.selectFrom('inmates').select('id').where('status', '=', 'IN_CUSTODY').execute();
    let released = 0;
    for (const r of rows) { const x = await this.k.tx((t) => this.tickOne(t, r.id)); if (x.released) released++; }
    return { inmates: rows.length, released };
  }
  /** A saját fogvatartási állapot (a fogvatartott karakter). Lekérdezéskor is frissül – de csak szerveroldali idő alapján. */
  async myStatus(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const i = await this.db.selectFrom('inmates').select('id').where('character_id', '=', c.id).where('status', '=', 'IN_CUSTODY').executeTakeFirst();
    if (i) await this.k.tx((t) => this.tickOne(t, i.id));
    const r = await sql<any>`SELECT i.public_id, i.status, i.sentence_minutes, i.served_minutes, i.work_credit_minutes, i.parole_after_minutes, i.time_mode, i.admitted_at, i.released_at, i.release_note, p.short_name AS prison, v.public_id AS verdict
      FROM inmates i JOIN institutions p ON p.id = i.prison_institution_id LEFT JOIN verdicts v ON v.id = i.verdict_id WHERE i.character_id = ${c.id} ORDER BY i.admitted_at DESC LIMIT 10`.execute(this.db);
    const visits = await sql<any>`SELECT x.public_id, x.kind, x.scheduled_at, x.status, v.last_name || ' ' || v.first_name AS visitor FROM prison_visits x JOIN inmates i ON i.id = x.inmate_id JOIN characters v ON v.id = x.visitor_character_id
      WHERE i.character_id = ${c.id} ORDER BY x.scheduled_at DESC LIMIT 20`.execute(this.db);
    return { current: r.rows.find((x: any) => x.status === 'IN_CUSTODY') || null, history: r.rows, visits: visits.rows, timeModeHu: { REAL: 'valós idő (kijelentkezve is telik)', ONLINE: 'csak játékban töltött idő számít' } };
  }
  async list(u: AuthUser, cid: string) {
    const { m } = await this.k.ic(u, cid, 'prison.guard', { type: 'PRISON' });
    await this.tickAll();
    const r = await sql<any>`SELECT i.public_id, i.status, i.sentence_minutes, i.served_minutes, i.work_credit_minutes, i.parole_after_minutes, i.time_mode, i.admitted_at, c.public_id AS character, c.last_name || ' ' || c.first_name AS name, v.public_id AS verdict,
        COALESCE(p.online, false) AS online FROM inmates i JOIN characters c ON c.id = i.character_id LEFT JOIN verdicts v ON v.id = i.verdict_id LEFT JOIN character_presence p ON p.character_id = i.character_id
      WHERE i.prison_institution_id = ${m.institution_id} AND (i.status = 'IN_CUSTODY' OR i.released_at > now() - interval '7 days') ORDER BY (i.status = 'IN_CUSTODY') DESC, i.admitted_at DESC`.execute(this.db);
    const visits = await sql<any>`SELECT x.public_id, x.kind, x.scheduled_at, x.status, i.public_id AS inmate, v.public_id AS visitor, v.last_name || ' ' || v.first_name AS visitor_name FROM prison_visits x JOIN inmates i ON i.id = x.inmate_id
      JOIN characters v ON v.id = x.visitor_character_id WHERE i.prison_institution_id = ${m.institution_id} AND x.status = 'REQUESTED' ORDER BY x.scheduled_at`.execute(this.db);
    return { inmates: r.rows, visitRequests: visits.rows };
  }
  /** Börtönmunka (őr rögzíti, vagy a játékszerver): a ledolgozott idő beállított %-a csökkenti a hátralévő büntetést. */
  async work(u: AuthUser | null, inmateId: string, d: { characterId?: string; task: string; minutes: number }, source = 'WEB') {
    let byChar: string | null = null;
    if (u) byChar = (await this.k.ic(u, d.characterId!, 'prison.guard', { type: 'PRISON', duty: true })).c.id;
    if (!(d.minutes > 0 && d.minutes <= 240)) throw bad('BAD_MINUTES', 'Egy munkaalkalom 1–240 perc.');
    return this.k.tx(async (t) => {
      const i = await t.selectFrom('inmates').selectAll().where('public_id', '=', inmateId.toUpperCase()).forUpdate().executeTakeFirst();
      if (!i || i.status !== 'IN_CUSTODY') throw notFound('INMATE_NOT_FOUND', 'Nincs ilyen fogvatartott.');
      if (byChar && i.character_id === byChar) throw forbidden('SELF', 'Saját magadnak nem írhatsz jóvá munkát.');
      const credit = Math.floor((d.minutes * (await this.k.int('prison_work_credit_pct'))) / 100);
      await t.insertInto('prison_work').values({ inmate_id: i.id, task: d.task.slice(0, 200), minutes: d.minutes, credit_minutes: credit, supervisor_character_id: byChar, source }).execute();
      await t.updateTable('inmates').set({ work_credit_minutes: i.work_credit_minutes + credit }).where('id', '=', i.id).execute();
      await this.timeEvent(t, i.id, 'WORK', credit, `Felügyelt munka: ${d.task.slice(0, 80)} (${d.minutes} perc)`, byChar);
      const r = await this.tickOne(t, i.id);
      return { ok: true, credit, released: r.released };
    });
  }
  async parole(u: AuthUser, inmateId: string, d: { characterId: string; note: string }) {
    const { c } = await this.k.ic(u, d.characterId, 'prison.manage', { type: 'PRISON' });
    return this.k.tx(async (t) => {
      const i = await t.selectFrom('inmates').selectAll().where('public_id', '=', inmateId.toUpperCase()).forUpdate().executeTakeFirst();
      if (!i || i.status !== 'IN_CUSTODY') throw notFound('INMATE_NOT_FOUND', 'Nincs ilyen fogvatartott.');
      await this.tickOne(t, i.id);
      const cur = await t.selectFrom('inmates').selectAll().where('id', '=', i.id).executeTakeFirst();
      if (cur.status !== 'IN_CUSTODY') return { ok: true, released: true };
      if (cur.parole_after_minutes == null) throw bad('NO_PAROLE', 'Az ítélet nem tette lehetővé a feltételes szabadlábra helyezést.');
      if (cur.served_minutes + PrisonService.credits(cur) < cur.parole_after_minutes + (cur.discipline_minutes || 0)) throw conflict('TOO_EARLY', `Feltételes szabadlábra helyezés ${cur.parole_after_minutes + (cur.discipline_minutes || 0)} perc után lehetséges (jelenleg: ${cur.served_minutes + PrisonService.credits(cur)}).`);
      await this.releaseTx(t, cur, 'PAROLED', `Feltételes szabadlábra helyezés: ${d.note}`.slice(0, 300));
      await this.k.audit.log('gov.prison.parole', { actor: u.id, targetType: 'inmate', targetId: cur.public_id, data: { note: d.note, byCharacter: c.id } }, t);
      return { ok: true, paroled: true };
    });
  }
  /** Látogatás kérése (családi vagy ügyvédi). Ügyvédi látogatás: ügyvéd munkakör vagy az ügy kijelölt védője. */
  async requestVisit(u: AuthUser, d: { characterId: string; inmate: string; kind: 'FAMILY' | 'LAWYER'; scheduledAt: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const target = await this.k.icChar(d.inmate);
    const at = new Date(d.scheduledAt);
    if (isNaN(at.getTime()) || at.getTime() < Date.now()) throw bad('BAD_TIME', 'Jövőbeli időpontot adj meg.');
    return this.k.tx(async (t) => {
      const i = await t.selectFrom('inmates').selectAll().where('character_id', '=', target.id).where('status', '=', 'IN_CUSTODY').executeTakeFirst();
      if (!i) throw notFound('INMATE_NOT_FOUND', 'A személy nincs fogvatartásban.');
      if (i.character_id === c.id) throw bad('SELF', 'Saját magadat nem látogathatod.');
      if (d.kind === 'LAWYER') {
        const lawyer = await t.selectFrom('employment_contracts').select('id').where('character_id', '=', c.id).where('job_code', '=', 'UGYVED').where('status', '=', 'ACTIVE').executeTakeFirst();
        const defense = await t.selectFrom('court_cases').select('id').where('defendant_character_id', '=', target.id).where('defense_character_id', '=', c.id).executeTakeFirst();
        if (!lawyer && !defense) throw forbidden('NOT_LAWYER', 'Ügyvédi kapcsolattartás csak ügyvédként vagy kijelölt védőként kérhető.');
      }
      const pid = await this.k.nextId(t, 'LAT');
      await t.insertInto('prison_visits').values({ public_id: pid, inmate_id: i.id, visitor_character_id: c.id, kind: d.kind, scheduled_at: at, status: d.kind === 'LAWYER' ? 'APPROVED' : 'REQUESTED' }).execute();
      return { ok: true, publicId: pid, status: d.kind === 'LAWYER' ? 'APPROVED' : 'REQUESTED' };
    });
  }
  async decideVisit(u: AuthUser, id: string, d: { characterId: string; approve: boolean }) {
    const { c, m } = await this.k.ic(u, d.characterId, 'prison.guard', { type: 'PRISON' });
    return this.k.tx(async (t) => {
      const x = await t.selectFrom('prison_visits as x').innerJoin('inmates as i', 'i.id', 'x.inmate_id').select(['x.id', 'x.status', 'i.prison_institution_id']).where('x.public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!x || x.prison_institution_id !== m.institution_id || x.status !== 'REQUESTED') throw notFound('NOT_FOUND', 'Nincs ilyen függő látogatási kérelem.');
      await t.updateTable('prison_visits').set({ status: d.approve ? 'APPROVED' : 'REJECTED', decided_by_character_id: c.id }).where('id', '=', x.id).execute();
      return { ok: true };
    });
  }
  /** Jelenlét (Game Bridge / Mock Adapter): az ONLINE időszámítási mód alapja. A kijelentkezés megállítja az időt, nem rövidíti a büntetést. */
  async presence(charId: string, online: boolean, source: string) {
    // előbb az addigi állapot szerint lezárjuk az eltelt időt (online szakasz beszámít, offline nem), utána rögzítjük az új állapotot
    const i = await this.db.selectFrom('inmates').select('id').where('character_id', '=', charId).where('status', '=', 'IN_CUSTODY').executeTakeFirst();
    if (i) await this.k.tx((t) => this.tickOne(t, i.id));
    await sql`INSERT INTO character_presence(character_id, online, last_seen_at, source) VALUES (${charId}, ${online}, now(), ${source})
      ON CONFLICT (character_id) DO UPDATE SET online = EXCLUDED.online, last_seen_at = now(), source = EXCLUDED.source`.execute(this.db);
    return { ok: true };
  }
}
