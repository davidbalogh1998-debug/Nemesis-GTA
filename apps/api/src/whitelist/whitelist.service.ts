import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DbService } from '../db/db.service';
import { MailService } from '../mail/mail.service';
import { AuditService } from '../common/audit.service';
import { RedisService } from '../db/redis.service';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { config } from '../config/config';
import { AuthUser } from '../common/auth.decorators';

/**
 * Whitelist folyamat:
 * jelentkezés (DRAFT) → szabályzati vizsga (sikeres: SUBMITTED) → adminisztrátori elbírálás (INTERVIEW vagy REJECTED)
 * → interjú (PASSED: APPROVED + PLAYER szerepkör; FAILED: REJECTED; NO_SHOW: új időpont)
 */
@Injectable()
export class WhitelistService {
  constructor(private dbs: DbService, private mail: MailService, private audit: AuditService, private redis: RedisService) {}
  private get db() { return this.dbs.db; }

  private latest(userId: string) { return this.db.selectFrom('whitelist_applications').selectAll().where('user_id', '=', userId).orderBy('created_at', 'desc').executeTakeFirst(); }

  async apply(u: AuthUser, d: any) {
    const usr = await this.db.selectFrom('users').select(['role', 'email_verified_at']).where('id', '=', u.id).executeTakeFirstOrThrow();
    if (usr.role !== 'APPLICANT') throw bad('ALREADY_MEMBER', 'Már tagja vagy a közösségnek.');
    const prev = await this.latest(u.id);
    if (prev && prev.status !== 'REJECTED') throw conflict('APPLICATION_EXISTS', 'Már van folyamatban lévő jelentkezésed.');
    if (prev?.decided_at && Date.now() - new Date(prev.decided_at).getTime() < config.whitelist.reapplyCooldownHours * 3600000)
      throw bad('COOLDOWN', `Elutasítás után ${config.whitelist.reapplyCooldownHours} óra elteltével jelentkezhetsz újra.`);
    const a = await this.db.insertInto('whitelist_applications').values({ user_id: u.id, rp_experience: d.rpExperience, character_concept: d.characterConcept, motivation: d.motivation, discord_tag: d.discordTag || null }).returningAll().executeTakeFirstOrThrow();
    await this.audit.log('whitelist.apply', { actor: u.id, targetType: 'application', targetId: a.id });
    return a;
  }
  async mine(u: AuthUser) {
    const a = await this.latest(u.id);
    if (!a) return null;
    const iv = await this.db.selectFrom('interviews').select(['id', 'scheduled_at', 'result']).where('application_id', '=', a.id).orderBy('created_at', 'desc').executeTakeFirst();
    return { ...a, interview: iv || null };
  }

  async startExam(u: AuthUser) {
    const a = await this.latest(u.id);
    if (!a || a.status !== 'DRAFT') throw bad('NO_DRAFT', 'Előbb add be a jelentkezést (vagy a vizsgád már sikeres).');
    if (!(await this.redis.hit(`exam:${u.id}`, 3, 86400))) throw bad('EXAM_LIMIT', 'Naponta legfeljebb 3 vizsgát kezdhetsz.');
    const qs = await this.db.selectFrom('exam_questions').select(['id', 'question', 'options']).where('active', '=', true).orderBy(sql`random()`).limit(config.whitelist.examQuestions).execute();
    if (qs.length < config.whitelist.examQuestions) throw bad('NOT_ENOUGH_QUESTIONS', 'Nincs elég vizsgakérdés – szólj egy adminisztrátornak.');
    const at = await this.db.insertInto('exam_attempts').values({ application_id: a.id, question_ids: qs.map((q) => q.id), expires_at: new Date(Date.now() + config.whitelist.examTimeLimitMin * 60000) }).returning(['id', 'expires_at']).executeTakeFirstOrThrow();
    return { attemptId: at.id, expiresAt: at.expires_at, passPercent: config.whitelist.examPassPercent, questions: qs.map((q) => ({ id: q.id, question: q.question, options: q.options })) };
  }
  async submitExam(u: AuthUser, attemptId: string, answers: number[]) {
    const at = await this.db.selectFrom('exam_attempts').innerJoin('whitelist_applications as a', 'a.id', 'exam_attempts.application_id')
      .select(['exam_attempts.id', 'exam_attempts.question_ids', 'exam_attempts.expires_at', 'exam_attempts.submitted_at', 'a.id as app', 'a.user_id', 'a.status'])
      .where('exam_attempts.id', '=', attemptId).executeTakeFirst();
    if (!at || at.user_id !== u.id) throw notFound('ATTEMPT_NOT_FOUND', 'Nincs ilyen vizsga.');
    if (at.submitted_at) throw bad('ALREADY_SUBMITTED', 'Ezt a vizsgát már beadtad.');
    if (new Date(at.expires_at) < new Date()) throw bad('EXAM_EXPIRED', 'Lejárt a vizsga ideje.');
    if (answers.length !== at.question_ids.length) throw bad('ANSWER_COUNT', 'Minden kérdésre válaszolj.');
    const qs = await this.db.selectFrom('exam_questions').select(['id', 'correct']).where('id', 'in', at.question_ids).execute();
    const correct = new Map(qs.map((q) => [q.id, q.correct]));
    const good = at.question_ids.filter((qid, i) => correct.get(qid) === answers[i]).length;
    const pct = Math.round((good / at.question_ids.length) * 100);
    const passed = pct >= config.whitelist.examPassPercent;
    await this.dbs.tx(async (t) => {
      await t.updateTable('exam_attempts').set({ answers, score_percent: pct, passed, submitted_at: new Date() }).where('id', '=', at.id).execute();
      if (passed) await t.updateTable('whitelist_applications').set({ status: 'SUBMITTED', exam_score: pct, updated_at: new Date() }).where('id', '=', at.app).execute();
    });
    return { scorePercent: pct, passed, correct: good, total: at.question_ids.length };
  }

  queue(status = 'SUBMITTED') {
    return this.db.selectFrom('whitelist_applications as a').innerJoin('users as u', 'u.id', 'a.user_id')
      .select(['a.id', 'a.status', 'a.rp_experience', 'a.character_concept', 'a.motivation', 'a.discord_tag', 'a.exam_score', 'a.review_note', 'a.created_at', 'u.username', 'u.email', 'u.birth_year',
        sql<string>`(SELECT i.id FROM interviews i WHERE i.application_id = a.id AND i.result IS NULL ORDER BY i.created_at DESC LIMIT 1)`.as('open_interview_id'),
        sql<string>`(SELECT i.scheduled_at FROM interviews i WHERE i.application_id = a.id AND i.result IS NULL ORDER BY i.created_at DESC LIMIT 1)`.as('open_interview_at')])
      .where('a.status', '=', status).orderBy('a.created_at').limit(200).execute();
  }

  private async notify(userId: string, subject: string, text: string) {
    const u = await this.db.selectFrom('users').select('email').where('id', '=', userId).executeTakeFirst();
    if (u) await this.mail.send(u.email, subject, text);
  }

  async decide(r: AuthUser, id: string, decision: 'INTERVIEW' | 'REJECT', note?: string) {
    const a = await this.db.selectFrom('whitelist_applications').selectAll().where('id', '=', id).executeTakeFirst();
    if (!a) throw notFound('APPLICATION_NOT_FOUND', 'Nincs ilyen jelentkezés.');
    if (a.user_id === r.id) throw forbidden('SELF_REVIEW', 'A saját jelentkezésedet nem bírálhatod el.');
    if (a.status !== 'SUBMITTED') throw bad('BAD_STATE', 'Csak beküldött (vizsgán átment) jelentkezés bírálható el.');
    const status = decision === 'INTERVIEW' ? 'INTERVIEW' : 'REJECTED';
    await this.db.updateTable('whitelist_applications').set({ status, reviewed_by: r.id, review_note: note || null, updated_at: new Date(), decided_at: status === 'REJECTED' ? new Date() : null }).where('id', '=', id).execute();
    await this.audit.log(`whitelist.${decision.toLowerCase()}`, { actor: r.id, targetType: 'application', targetId: id, data: { note } });
    await this.notify(a.user_id, 'NEMESIS RP – whitelist jelentkezés', decision === 'INTERVIEW'
      ? 'Jó hír! A jelentkezésed továbbjutott, hamarosan időpontot kapsz a whitelist interjúra.'
      : `Sajnos a jelentkezésedet most elutasítottuk.${note ? `\n\nIndoklás: ${note}` : ''}\n\n${config.whitelist.reapplyCooldownHours} óra múlva újra jelentkezhetsz.`);
    return { ok: true, status };
  }

  async schedule(r: AuthUser, id: string, at: string) {
    const a = await this.db.selectFrom('whitelist_applications').select(['id', 'status', 'user_id']).where('id', '=', id).executeTakeFirst();
    if (!a || a.status !== 'INTERVIEW') throw bad('BAD_STATE', 'Interjú csak továbbjutott jelentkezéshez rögzíthető.');
    if (new Date(at) < new Date()) throw bad('PAST_DATE', 'Az időpont nem lehet a múltban.');
    const iv = await this.db.insertInto('interviews').values({ application_id: id, interviewer_id: r.id, scheduled_at: at }).returningAll().executeTakeFirstOrThrow();
    await this.notify(a.user_id, 'NEMESIS RP – interjú időpont', `Whitelist interjúd időpontja: ${new Date(at).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest' })}.`);
    return iv;
  }

  async completeInterview(r: AuthUser, interviewId: string, result: 'PASSED' | 'FAILED' | 'NO_SHOW', notes?: string) {
    return this.dbs.tx(async (t) => {
      const iv = await t.selectFrom('interviews').innerJoin('whitelist_applications as a', 'a.id', 'interviews.application_id')
        .select(['interviews.id', 'interviews.result', 'a.id as app', 'a.user_id', 'a.status']).where('interviews.id', '=', interviewId).forUpdate().executeTakeFirst();
      if (!iv) throw notFound('INTERVIEW_NOT_FOUND', 'Nincs ilyen interjú.');
      if (iv.result) throw bad('ALREADY_DONE', 'Ez az interjú már le van zárva.');
      if (iv.user_id === r.id) throw forbidden('SELF_REVIEW', 'A saját interjúdat nem értékelheted.');
      await t.updateTable('interviews').set({ result, notes: notes || null, completed_at: new Date() }).where('id', '=', interviewId).execute();
      if (result === 'PASSED') {
        await t.updateTable('whitelist_applications').set({ status: 'APPROVED', decided_at: new Date(), updated_at: new Date() }).where('id', '=', iv.app).execute();
        await t.updateTable('users').set({ role: 'PLAYER', updated_at: new Date() }).where('id', '=', iv.user_id).where('role', '=', 'APPLICANT').execute();
      } else if (result === 'FAILED') {
        await t.updateTable('whitelist_applications').set({ status: 'REJECTED', decided_at: new Date(), updated_at: new Date(), review_note: notes || null }).where('id', '=', iv.app).execute();
      }
      await this.audit.log('whitelist.interview', { actor: r.id, targetType: 'interview', targetId: interviewId, data: { result } }, t);
      return { ok: true, result, userId: iv.user_id };
    }).then(async (res) => {
      // a szerepkör-változás azonnal érvényes legyen: a munkamenet-gyorsítótár ürítése
      const ss = await this.db.selectFrom('sessions').select('id').where('user_id', '=', res.userId).where('revoked_at', 'is', null).execute();
      if (ss.length) await this.redis.client.del(...ss.map((s) => `sess:${s.id}`));
      await this.notify(res.userId, 'NEMESIS RP – interjú eredménye', result === 'PASSED' ? 'Gratulálunk, felvettünk a NEMESIS RP-re! Bejelentkezés után létrehozhatod a karakteredet.'
        : result === 'FAILED' ? 'Sajnos az interjú most nem sikerült.' : 'Nem jelentél meg az interjún – hamarosan új időpontot kapsz.');
      return { ok: true, result };
    });
  }

  questions() { return this.db.selectFrom('exam_questions').selectAll().orderBy('id').execute(); }
  addQuestion(d: any) {
    if (d.options.length < 2 || d.correct >= d.options.length) throw bad('BAD_QUESTION', 'Legalább 2 válasz kell, a helyes válasz indexe érvényes legyen.');
    return this.db.insertInto('exam_questions').values({ question: d.question, options: JSON.stringify(d.options), correct: d.correct }).returningAll().executeTakeFirst();
  }
  async setQuestionActive(id: number, active: boolean) { await this.db.updateTable('exam_questions').set({ active }).where('id', '=', id).execute(); return { ok: true }; }
}
