import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { ConnectCore } from './core';
import { VoiceService } from './voice.service';
import { WhitelistService } from '../whitelist/whitelist.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/**
 * Whitelist Interview Center – a teljes interjú a NEMESIS felületén: időpontok, foglalás, váróterem, privát interjú-hangszoba,
 * jelentkezői adatlap + vizsgaeredmény, értékelés, döntés (a meglévő whitelist-folyamatot használja), újrapróbálkozás (a meglévő türelmi idővel),
 * automatikus értesítés (Connect + e-mail). A hanghívás NEM rögzül.
 */
@Injectable()
export class InterviewService {
  constructor(private k: ConnectCore, private voice: VoiceService, private wl: WhitelistService) {}
  private get db() { return this.k.db; }
  private staff(u: AuthUser) { if (!this.k.can(u, 'whitelist.interview')) throw forbidden('NO_PERMISSION', 'Nincs interjúztatói jogosultságod.'); }
  private async myApp(u: AuthUser) {
    return this.db.selectFrom('whitelist_applications').selectAll().where('user_id', '=', u.id).orderBy('created_at', 'desc').executeTakeFirst();
  }

  // ---------- interjúztató ----------
  async createSlots(u: AuthUser, d: { startsAt: string; count?: number; durationMin?: number }) {
    this.staff(u);
    const st = new Date(d.startsAt); if (isNaN(st.getTime()) || st.getTime() < Date.now()) throw bad('BAD_TIME', 'Jövőbeli időpont kell.');
    const dur = d.durationMin || 20, n = Math.min(Math.max(d.count || 1, 1), 12);
    const ids: string[] = [];
    for (let i = 0; i < n; i++) {
      const pid = await this.k.nextId('IVS');
      const r = await this.db.insertInto('interview_slots').values({ public_id: pid, interviewer_id: u.id, starts_at: new Date(st.getTime() + i * dur * 60000), duration_min: dur }).onConflict((oc: any) => oc.doNothing()).returning('public_id').executeTakeFirst();
      if (r) ids.push(r.public_id);
    }
    return { ok: true, created: ids };
  }
  async board(u: AuthUser) {
    this.staff(u);
    const slots = (await sql<any>`SELECT s.public_id, s.starts_at, s.duration_min, s.status, s.interviewer_id, a.id AS app_id, a.user_id, i.id AS interview_id, i.waiting_since, i.result, vr.public_id AS room
      FROM interview_slots s LEFT JOIN whitelist_applications a ON a.id = s.application_id LEFT JOIN interviews i ON i.id = s.interview_id LEFT JOIN voice_rooms vr ON vr.id = i.voice_room_id
      WHERE s.starts_at > now() - interval '1 day' AND s.status <> 'CANCELLED' ORDER BY s.starts_at LIMIT 200`.execute(this.db)).rows;
    const pending = (await sql<any>`SELECT a.id, a.user_id, a.exam_score, a.created_at FROM whitelist_applications a WHERE a.status = 'INTERVIEW'
      AND NOT EXISTS (SELECT 1 FROM interview_slots s WHERE s.application_id = a.id AND s.status = 'BOOKED') ORDER BY a.updated_at`.execute(this.db)).rows;
    const pm = await this.k.profiles([...slots.map((s: any) => s.user_id), ...slots.map((s: any) => s.interviewer_id), ...pending.map((p: any) => p.user_id)]);
    const waits = slots.length ? await this.k.redis.client.mget(...slots.map((s: any) => `cx:iv:wait:${s.public_id}`)) : [];
    slots.forEach((s: any, i: number) => { if (!s.waiting_since && waits[i] && s.status === 'BOOKED') s.waiting_since = waits[i]; });
    return { slots: slots.map((s: any) => ({ id: s.public_id, startsAt: s.starts_at, durationMin: s.duration_min, status: s.status, interviewer: pm.get(s.interviewer_id), mine: s.interviewer_id === u.id,
        applicant: s.user_id ? pm.get(s.user_id) : null, applicationId: s.app_id, interviewId: s.interview_id, waiting: !!s.waiting_since && !s.result, waitingSince: s.waiting_since, result: s.result, room: s.room })),
      awaitingBooking: pending.map((p: any) => ({ applicationId: p.id, applicant: pm.get(p.user_id), examScore: p.exam_score, since: p.created_at })) };
  }
  /** Jelentkezői adatlap az interjúztatónak (a jelentkezés szövege + szabályzati vizsga eredménye + korábbi kísérletek). */
  async applicant(u: AuthUser, appId: string) {
    this.staff(u);
    const a = await this.db.selectFrom('whitelist_applications').selectAll().where('id', '=', appId).executeTakeFirst();
    if (!a) throw notFound('APPLICATION_NOT_FOUND', 'Nincs ilyen jelentkezés.');
    if (a.user_id === u.id) throw forbidden('SELF_REVIEW', 'A saját jelentkezésedet nem kezelheted.');
    const exams = (await sql<any>`SELECT score_percent, passed, submitted_at FROM exam_attempts WHERE application_id = ${a.id} AND submitted_at IS NOT NULL ORDER BY submitted_at`.execute(this.db)).rows;
    const prev = (await sql<any>`SELECT status, created_at, decided_at, review_note FROM whitelist_applications WHERE user_id = ${a.user_id} AND id <> ${a.id} ORDER BY created_at`.execute(this.db)).rows;
    const ivs = (await sql<any>`SELECT scheduled_at, result, notes, scores FROM interviews WHERE application_id = ${a.id} ORDER BY created_at`.execute(this.db)).rows;
    await this.k.modLog(u.id, 'whitelist.applicant_view', 'application', a.id);
    return { id: a.id, applicant: (await this.k.profiles([a.user_id])).get(a.user_id), status: a.status, rpExperience: a.rp_experience, characterConcept: a.character_concept, motivation: a.motivation,
      examScore: a.exam_score, exams, previousApplications: prev, interviews: ivs, createdAt: a.created_at };
  }
  /** Interjú indítása / szoba: a foglalt időponthoz privát hangszoba (csak jelentkező + interjúztató). */
  async open(u: AuthUser, slotId: string) {
    this.staff(u);
    const res = await this.k.tx(async (t) => {
      const s = (await sql<any>`SELECT s.*, a.user_id FROM interview_slots s JOIN whitelist_applications a ON a.id = s.application_id WHERE s.public_id = ${slotId} AND s.status = 'BOOKED' FOR UPDATE OF s`.execute(t)).rows[0];
      if (!s) throw notFound('SLOT_NOT_FOUND', 'Nincs ilyen foglalt időpont.');
      if (s.user_id === u.id) throw forbidden('SELF_REVIEW', 'A saját interjúdat nem vezetheted.');
      let iv = s.interview_id ? await t.selectFrom('interviews').selectAll().where('id', '=', s.interview_id).executeTakeFirst() : null;
      if (!iv) {
        const room = await this.voice.interviewRoom(t, 'Whitelist interjú', [s.user_id, u.id, s.interviewer_id]);
        iv = await t.insertInto('interviews').values({ application_id: s.application_id, interviewer_id: u.id, scheduled_at: s.starts_at, slot_id: s.id, voice_room_id: room.id }).returningAll().executeTakeFirstOrThrow();
        await t.updateTable('interview_slots').set({ interview_id: iv.id }).where('id', '=', s.id).execute();
      } else await t.insertInto('voice_room_members').values({ room_id: iv.voice_room_id, user_id: u.id }).onConflict((oc: any) => oc.doNothing()).execute();
      const room = await t.selectFrom('voice_rooms').select('public_id').where('id', '=', iv.voice_room_id).executeTakeFirst();
      return { interviewId: iv.id, room: room.public_id, applicant: s.user_id };
    });
    await this.k.notify(res.applicant, { kind: 'INTERVIEW_READY', title: 'Az interjúztató készen áll – csatlakozz az interjúszobához!', link: '#interju', data: { room: res.room } });
    return res;
  }
  /** Értékelés és döntés: a meglévő whitelist-folyamat zárja le (szerepkör-váltás, értesítés e-mailben is). */
  async evaluate(u: AuthUser, interviewId: string, d: { scores: Record<string, number>; notes: string; result: 'PASSED' | 'FAILED' | 'NO_SHOW' }) {
    this.staff(u);
    const scores = Object.fromEntries(Object.entries(d.scores || {}).slice(0, 10).map(([k2, v]) => [String(k2).slice(0, 40), Math.max(0, Math.min(10, Math.round(Number(v) || 0)))]));
    await this.db.updateTable('interviews').set({ scores: JSON.stringify(scores) }).where('id', '=', interviewId).where('result', 'is', null).execute();
    const r = await this.wl.completeInterview(u, interviewId, d.result, this.k.validText(d.notes || '', 4000, 'Az értékelés'));
    const iv = await this.db.selectFrom('interviews as i').innerJoin('whitelist_applications as a', 'a.id', 'i.application_id').select(['a.user_id', 'i.slot_id', 'i.voice_room_id']).where('i.id', '=', interviewId).executeTakeFirst();
    if (iv?.slot_id) await this.db.updateTable('interview_slots').set({ status: 'DONE' }).where('id', '=', iv.slot_id).execute();
    if (iv?.voice_room_id) await this.db.updateTable('voice_rooms').set({ archived: true }).where('id', '=', iv.voice_room_id).execute();
    if (iv) await this.k.notify(iv.user_id, { kind: 'INTERVIEW_RESULT', title: d.result === 'PASSED' ? 'Sikeres whitelist interjú – üdv a NEMESIS-en!' : d.result === 'FAILED' ? 'Az interjú most nem sikerült' : 'Nem jelentél meg az interjún',
      body: d.result === 'PASSED' ? 'Jelentkezz be újra, és hozd létre a karakteredet.' : 'A türelmi idő után újra jelentkezhetsz.', link: '#interju' });
    return r;
  }

  // ---------- jelentkező ----------
  async status(u: AuthUser) {
    const a = await this.myApp(u);
    if (!a) return { application: null };
    const slot = (await sql<any>`SELECT s.public_id, s.starts_at, s.duration_min, s.status, i.id AS interview_id, i.waiting_since, i.result, vr.public_id AS room FROM interview_slots s
      LEFT JOIN interviews i ON i.id = s.interview_id LEFT JOIN voice_rooms vr ON vr.id = i.voice_room_id WHERE s.application_id = ${a.id} AND s.status IN ('BOOKED','DONE') ORDER BY s.starts_at DESC LIMIT 1`.execute(this.db)).rows[0];
    const free = a.status === 'INTERVIEW' && !slot?.status?.startsWith('BOOKED') ? (await sql<any>`SELECT public_id, starts_at, duration_min FROM interview_slots WHERE status = 'OPEN' AND starts_at > now() AND interviewer_id <> ${u.id} ORDER BY starts_at LIMIT 50`.execute(this.db)).rows : [];
    const cooldownH = Number(process.env.WHITELIST_REAPPLY_COOLDOWN_HOURS || 0) || undefined;
    return { application: { id: a.id, status: a.status, examScore: a.exam_score, decidedAt: a.decided_at, reviewNote: a.status === 'REJECTED' ? a.review_note : undefined },
      booking: slot ? { id: slot.public_id, startsAt: slot.starts_at, durationMin: slot.duration_min, status: slot.status, waiting: !!slot.waiting_since, result: slot.result, room: slot.room } : null,
      freeSlots: free.map((s: any) => ({ id: s.public_id, startsAt: s.starts_at, durationMin: s.duration_min })), canRetry: a.status === 'REJECTED', cooldownHours: cooldownH, recording: false };
  }
  async book(u: AuthUser, slotId: string) {
    const a = await this.myApp(u);
    if (!a || a.status !== 'INTERVIEW') throw bad('BAD_STATE', 'Interjúidőpontot csak továbbjutott jelentkezés foglalhat.');
    const r = await this.k.tx(async (t) => {
      const s = (await sql<any>`SELECT * FROM interview_slots WHERE public_id = ${slotId} FOR UPDATE`.execute(t)).rows[0];
      if (!s || s.status !== 'OPEN' || new Date(s.starts_at) < new Date()) throw conflict('SLOT_TAKEN', 'Ez az időpont már nem foglalható.');
      if (s.interviewer_id === u.id) throw forbidden('SELF_REVIEW', 'Saját magadnál nem foglalhatsz.');
      if (await t.selectFrom('interview_slots').select('id').where('application_id', '=', a.id).where('status', '=', 'BOOKED').executeTakeFirst()) throw conflict('ALREADY_BOOKED', 'Már van foglalt időpontod.');
      await t.updateTable('interview_slots').set({ status: 'BOOKED', application_id: a.id }).where('id', '=', s.id).execute();
      return s;
    });
    await this.k.notify(r.interviewer_id, { kind: 'INTERVIEW_BOOKED', title: 'Új interjúfoglalás', body: new Date(r.starts_at).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest' }), link: '#interju' });
    await this.k.notify(u.id, { kind: 'INTERVIEW_BOOKED', title: 'Interjúidőpont lefoglalva', body: new Date(r.starts_at).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest' }), link: '#interju' });
    return { ok: true };
  }
  async cancelBooking(u: AuthUser) {
    const a = await this.myApp(u); if (!a) throw notFound('APPLICATION_NOT_FOUND', 'Nincs jelentkezésed.');
    const r = await this.db.updateTable('interview_slots').set({ status: 'OPEN', application_id: null }).where('application_id', '=', a.id).where('status', '=', 'BOOKED').where('interview_id', 'is', null).returning('interviewer_id').executeTakeFirst();
    if (!r) throw bad('NOT_CANCELLABLE', 'Nincs lemondható foglalásod (az elkezdett interjú nem mondható le).');
    await this.k.notify(r.interviewer_id, { kind: 'INTERVIEW_CANCELLED', title: 'A jelentkező lemondta az interjúidőpontot', link: '#interju' });
    return { ok: true };
  }
  /** Váróterem: a jelentkező jelzi, hogy készen áll – az interjúztató valós időben értesül. */
  async ready(u: AuthUser) {
    const a = await this.myApp(u); if (!a) throw notFound('APPLICATION_NOT_FOUND', 'Nincs jelentkezésed.');
    const s = (await sql<any>`SELECT s.* FROM interview_slots s WHERE s.application_id = ${a.id} AND s.status = 'BOOKED'`.execute(this.db)).rows[0];
    if (!s) throw bad('NO_BOOKING', 'Nincs foglalt interjúidőpontod.');
    if (Date.now() < new Date(s.starts_at).getTime() - 15 * 60000) throw bad('TOO_EARLY', 'A váróterem az időpont előtt 15 perccel nyílik.');
    if (s.interview_id) await this.db.updateTable('interviews').set({ waiting_since: new Date() }).where('id', '=', s.interview_id).where('waiting_since', 'is', null).execute();
    await this.k.redis.client.set(`cx:iv:wait:${s.public_id}`, new Date().toISOString(), 'EX', 3 * 3600);
    await this.k.notify(s.interviewer_id, { kind: 'INTERVIEW_WAITING', title: 'A jelentkező a váróteremben vár', link: '#interju', data: { slot: s.public_id } });
    return { ok: true };
  }
}
