import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { LifeCore } from './life.core';
import { SkillsService } from './skills.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

const EDU = ['Általános iskola', 'Szakmunkásképző', 'Érettségi', 'Főiskola', 'Egyetem'];
const shuffle = <T>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

/**
 * EDUCATION ENGINE – virtuális oktatás.
 * Beiratkozás (képzési díj NFt-ben, a főkönyvön, az intézménynek vagy a kincstárnak) → órák (két óra között minimális idő, gyorsítás ellen)
 * → vizsga (véletlen kérdések, időkorlát, vizsgadíj, újrapróbálkozási várakozás) → aláírt szakmai bizonyítvány a meglévő okmányrendszerben
 * + szakmai engedély a character_licenses táblában, amelyet a meglévő munkaerőpiac (álláshirdetésre jelentkezés) ellenőriz.
 */
@Injectable()
export class EducationService {
  constructor(private k: LifeCore, private skills: SkillsService) {}
  private get db() { return this.k.db; }
  private async fee(base: any) { return (BigInt(base) * BigInt(await this.k.int('edu_fee_multiplier_pct'))) / 100n; }

  async catalog(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const courses = await this.db.selectFrom('courses').selectAll().where('active', '=', true).orderBy('category').orderBy('name').execute();
    const enr = await this.db.selectFrom('course_enrollments').selectAll().where('character_id', '=', c.id).orderBy('created_at', 'desc').execute();
    const certs = await this.db.selectFrom('certificates as x').leftJoin('documents as d', 'd.id', 'x.document_id').select(['x.public_id', 'x.course_code', 'x.status', 'x.issued_at', 'x.expires_at', 'x.score_pct', 'd.public_id as document'])
      .where('x.character_id', '=', c.id).orderBy('x.issued_at', 'desc').execute();
    const out = [];
    for (const co of courses) {
      const e = enr.find((x: any) => x.course_code === co.code && ['ENROLLED', 'EXAM_READY'].includes(x.status));
      const miss = await this.missing(c.id, co);
      out.push({ code: co.code, name: co.name, category: co.category, provider: co.provider, fee: (await this.fee(co.fee)).toString(), examFee: (await this.fee(co.exam_fee)).toString(), lessons: co.lessons, lessonGapMin: co.lesson_gap_min,
        examPassPct: co.exam_pass_pct, grantsLicense: co.grants_license, requirements: { skills: co.required_skills, courses: co.required_courses, licenses: co.required_licenses, education: co.required_education }, missing: miss,
        enrollment: e ? { id: e.public_id, status: e.status, lessonsDone: e.lessons_done, attempts: e.attempts, nextLessonAt: e.last_lesson_at ? new Date(new Date(e.last_lesson_at).getTime() + co.lesson_gap_min * 60000) : null } : null,
        certified: certs.some((x: any) => x.course_code === co.code && x.status === 'VALID') });
    }
    return { courses: out, certificates: certs.map((x: any) => ({ id: x.public_id, course: x.course_code, status: x.status, issuedAt: x.issued_at, expiresAt: x.expires_at, scorePct: x.score_pct, document: x.document })),
      history: enr.map((x: any) => ({ id: x.public_id, course: x.course_code, status: x.status, attempts: x.attempts, at: x.created_at })) };
  }
  private async missing(charId: string, co: any, t?: any) {
    const db = t || this.db; const miss: string[] = [];
    const lv = await this.skills.levels(charId, t);
    for (const [s, l] of Object.entries(co.required_skills || {})) if ((lv[s] || 0) < Number(l)) miss.push(`${s} képesség ${l}. szint`);
    for (const rc of co.required_courses || []) if (!(await db.selectFrom('certificates').select('id').where('character_id', '=', charId).where('course_code', '=', rc).where('status', '=', 'VALID').executeTakeFirst())) miss.push(`előképzés: ${rc}`);
    if ((co.required_licenses || []).length) {
      const have = (await db.selectFrom('character_licenses').select('type').where('character_id', '=', charId).where('status', '=', 'VALID').execute()).map((x: any) => x.type);
      for (const l of co.required_licenses) if (!have.includes(l)) miss.push(`engedély: ${l}`);
    }
    if (co.required_education) { const ch = await db.selectFrom('characters').select('education').where('id', '=', charId).executeTakeFirst(); if (EDU.indexOf(ch?.education) < EDU.indexOf(co.required_education)) miss.push(`végzettség: ${co.required_education}`); }
    return miss;
  }

  async enroll(u: AuthUser, d: { characterId: string; course: string; payFrom?: 'CASH' | 'CHECKING'; idempotencyKey: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const key = `edu-enroll:${c.id}:${d.idempotencyKey}`;
      await this.k.lock(t, `edu:${c.id}:${d.course}`);
      const co = await t.selectFrom('courses').selectAll().where('code', '=', String(d.course).toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!co) throw notFound('COURSE_NOT_FOUND', 'Nincs ilyen képzés.');
      const prev = await t.selectFrom('course_enrollments').selectAll().where('character_id', '=', c.id).where('course_code', '=', co.code).where('status', 'in', ['ENROLLED', 'EXAM_READY']).executeTakeFirst();
      if (prev) { if (prev.fee_entry_id && (await t.selectFrom('journal_entries').select('id').where('id', '=', prev.fee_entry_id).where('idempotency_key', '=', key).executeTakeFirst())) return { ok: true, replayed: true, enrollment: prev.public_id }; throw conflict('ALREADY_ENROLLED', 'Erre a képzésre már beiratkoztál.'); }
      if (await t.selectFrom('certificates').select('id').where('character_id', '=', c.id).where('course_code', '=', co.code).where('status', '=', 'VALID').where((eb: any) => eb.or([eb('expires_at', 'is', null), eb('expires_at', '>', new Date())])).executeTakeFirst()) throw conflict('ALREADY_CERTIFIED', 'Már van érvényes bizonyítványod erről a képzésről.');
      const miss = await this.missing(c.id, co, t);
      if (miss.length) throw bad('REQUIREMENTS', `Hiányzó feltétel: ${miss.join(', ')}.`);
      const fee = await this.fee(co.fee);
      const e = await this.k.charge(t, { charId: c.id, amount: fee, type: co.institution_code ? 'GOV_FEE' : 'FEE', reason: `Képzési díj – ${co.name} (${co.provider})`, key, actorUserId: u.id, from: d.payFrom, toInstitution: co.institution_code, metadata: { course: co.code } });
      const pid = await this.k.nextId('KEP', t);
      await t.insertInto('course_enrollments').values({ public_id: pid, character_id: c.id, course_code: co.code, fee_entry_id: e?.id || null }).execute();
      await this.k.log('life.education.enroll', u.id, 'character', c.public_id, { course: co.code, fee: fee.toString() }, t);
      return { ok: true, replayed: false, enrollment: pid, fee: fee.toString() };
    });
  }
  /** Óra elvégzése (webes tanóra vagy a Game Bridge-ről érkező gyakorlati óra). Két óra között legalább lesson_gap_min perc. */
  async lesson(u: AuthUser | null, d: { characterId: string; enrollment: string }, charIdOverride?: string) {
    const c = charIdOverride ? await this.k.char(charIdOverride) : await this.k.myChar(u!, d.characterId);
    return this.k.tx(async (t) => {
      const e = await t.selectFrom('course_enrollments').selectAll().where('public_id', '=', String(d.enrollment).toUpperCase()).where('character_id', '=', c.id).forUpdate().executeTakeFirst();
      if (!e || e.status !== 'ENROLLED') throw notFound('ENROLLMENT_NOT_FOUND', 'Nincs ilyen folyamatban lévő képzésed.');
      const co = await t.selectFrom('courses').selectAll().where('code', '=', e.course_code).executeTakeFirstOrThrow();
      if (e.last_lesson_at && Date.now() - new Date(e.last_lesson_at).getTime() < co.lesson_gap_min * 60000) {
        const next = new Date(new Date(e.last_lesson_at).getTime() + co.lesson_gap_min * 60000);
        throw conflict('TOO_SOON', `A következő óra legkorábban ${next.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' })}-kor kezdhető.`);
      }
      const done = e.lessons_done + 1;
      await t.updateTable('course_enrollments').set({ lessons_done: done, last_lesson_at: new Date(), status: done >= co.lessons ? 'EXAM_READY' : 'ENROLLED' }).where('id', '=', e.id).execute();
      const gx = co.grants_skill_xp || {};
      for (const [s, x] of Object.entries(gx)) await this.skills.grant(t, c.id, s, Math.round(Number(x) / (co.lessons * 2)), 'COURSE_LESSON', `${e.id}:${done}`, co.name);
      return { ok: true, lessonsDone: done, lessons: co.lessons, examReady: done >= co.lessons };
    });
  }
  async startExam(u: AuthUser, d: { characterId: string; enrollment: string; payFrom?: 'CASH' | 'CHECKING' }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const e = await t.selectFrom('course_enrollments').selectAll().where('public_id', '=', String(d.enrollment).toUpperCase()).where('character_id', '=', c.id).forUpdate().executeTakeFirst();
      if (!e || e.status !== 'EXAM_READY') throw conflict('NOT_EXAM_READY', 'A vizsgához előbb végezd el az összes órát.');
      const co = await t.selectFrom('courses').selectAll().where('code', '=', e.course_code).executeTakeFirstOrThrow();
      if (e.last_attempt_at && Date.now() - new Date(e.last_attempt_at).getTime() < co.retry_wait_min * 60000) throw conflict('RETRY_WAIT', `Újabb vizsga ${co.retry_wait_min} perc elteltével kezdhető.`);
      const open = await t.selectFrom('course_exam_attempts').select('id').where('enrollment_id', '=', e.id).where('submitted_at', 'is', null).where('expires_at', '>', new Date()).executeTakeFirst();
      if (open) throw conflict('EXAM_IN_PROGRESS', 'Már van folyamatban lévő vizsgád.');
      const qs = await t.selectFrom('course_questions').select(['id', 'question', 'options']).where('course_code', '=', co.code).where('active', '=', true).execute();
      if (qs.length < co.exam_questions) throw conflict('NO_QUESTIONS', 'A vizsgához nincs elég kérdés – jelezd a tulajdonosnak.');
      const picked = shuffle(qs).slice(0, co.exam_questions);
      const fee = await this.fee(co.exam_fee);
      const ent = await this.k.charge(t, { charId: c.id, amount: fee, type: co.institution_code ? 'GOV_FEE' : 'FEE', reason: `Vizsgadíj – ${co.name}`, key: `edu-exam:${e.id}:${e.attempts + 1}`, actorUserId: u.id, from: d.payFrom, toInstitution: co.institution_code });
      const a = await t.insertInto('course_exam_attempts').values({ enrollment_id: e.id, question_ids: picked.map((q: any) => q.id), fee_entry_id: ent?.id || null, expires_at: new Date(Date.now() + 20 * 60000) }).returning(['id', 'expires_at']).executeTakeFirstOrThrow();
      await t.updateTable('course_enrollments').set({ attempts: e.attempts + 1, last_attempt_at: new Date() }).where('id', '=', e.id).execute();
      return { attemptId: a.id, expiresAt: a.expires_at, passPct: co.exam_pass_pct, fee: fee.toString(), questions: picked.map((q: any) => ({ id: q.id, question: q.question, options: q.options })) };
    });
  }
  async submitExam(u: AuthUser, d: { characterId: string; attemptId: string; answers: number[] }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const a = await t.selectFrom('course_exam_attempts as a').innerJoin('course_enrollments as e', 'e.id', 'a.enrollment_id').selectAll('a').select(['e.character_id', 'e.course_code', 'e.public_id as enr'])
        .where('a.id', '=', d.attemptId).forUpdate().executeTakeFirst();
      if (!a || a.character_id !== c.id) throw notFound('ATTEMPT_NOT_FOUND', 'Nincs ilyen vizsgád.');
      if (a.submitted_at) throw conflict('ALREADY_SUBMITTED', 'Ezt a vizsgát már beadtad.');
      if (new Date(a.expires_at) < new Date()) throw conflict('EXAM_EXPIRED', 'A vizsga ideje lejárt.');
      if (!Array.isArray(d.answers) || d.answers.length !== a.question_ids.length) throw bad('ANSWERS', 'Minden kérdésre válaszolj.');
      const qs = await t.selectFrom('course_questions').select(['id', 'correct']).where('id', 'in', a.question_ids).execute();
      const m = new Map(qs.map((q: any) => [q.id, q.correct]));
      const good = a.question_ids.filter((id: number, i: number) => m.get(id) === d.answers[i]).length;
      const score = Math.round((good / a.question_ids.length) * 100);
      const co = await t.selectFrom('courses').selectAll().where('code', '=', a.course_code).executeTakeFirstOrThrow();
      const passed = score >= co.exam_pass_pct;
      await t.updateTable('course_exam_attempts').set({ answers: JSON.stringify(d.answers), score_pct: score, passed, submitted_at: new Date() }).where('id', '=', a.id).execute();
      if (!passed) return { passed, scorePct: score, passPct: co.exam_pass_pct, retryAfterMin: co.retry_wait_min };
      await t.updateTable('course_enrollments').set({ status: 'PASSED', completed_at: new Date() }).where('id', '=', a.enrollment_id).execute();
      const cert = await this.certify(t, c.id, co, a.enrollment_id, score, u.id);
      for (const [s, x] of Object.entries(co.grants_skill_xp || {})) await this.skills.grant(t, c.id, s, Math.round(Number(x) / 2), 'COURSE_PASSED', a.enrollment_id, co.name);
      return { passed, scorePct: score, passPct: co.exam_pass_pct, certificate: cert.publicId, document: cert.document, license: co.grants_license };
    });
  }
  /** Szakmai bizonyítvány: aláírt okmány a meglévő okmányrendszerben (kulcsgyűrűvel) + engedély a munkaerőpiac számára. */
  private async certify(t: any, charId: string, co: any, enrollmentId: string, score: number, userId: string) {
    const inst = await t.selectFrom('institutions').selectAll().where('code', '=', co.institution_code || 'KORMANYABLAK').executeTakeFirstOrThrow();
    const ch = await t.selectFrom('characters').select(['public_id', 'last_name', 'first_name', 'personal_id']).where('id', '=', charId).executeTakeFirstOrThrow();
    const dt = await t.selectFrom('document_types').selectAll().where('code', '=', 'SZAKMAI_BIZONYITVANY').executeTakeFirstOrThrow();
    const publicId = await this.k.state.nextId(t, dt.prefix);
    const issuedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
    const expiresAt = co.validity_days ? new Date(issuedAt.getTime() + co.validity_days * 86400000) : null;
    const data = { holder: `${ch.last_name} ${ch.first_name}`, holderId: ch.public_id, personalId: ch.personal_id, title: dt.name, course: co.name, courseCode: co.code, provider: co.provider, scorePct: score,
      license: co.grants_license || null, notice: 'Fiktív, kizárólag a NEMESIS RP játékvilágában érvényes okmány.' };
    const sg = this.k.state.sign({ public_id: publicId, type_code: dt.code, character_id: charId, issued_at: issuedAt, expires_at: expiresAt, data });
    // ugyanarra a képzésre korábban kiadott, még érvényes bizonyítvány lecserélése (újravizsgázás / megújítás); más képzések bizonyítványai érintetlenek
    const prev = await t.selectFrom('documents').select('id').where('character_id', '=', charId).where('type_code', '=', dt.code).where('subject_ref', '=', co.code).where('status', 'in', ['VALID', 'SUSPENDED']).execute();
    for (const p of prev) { await t.updateTable('documents').set({ status: 'REPLACED' }).where('id', '=', p.id).execute(); await t.insertInto('document_events').values({ document_id: p.id, status: 'REPLACED', note: 'Új bizonyítvány ugyanarra a képzésre' }).execute(); }
    await t.updateTable('certificates').set({ status: 'REVOKED' }).where('character_id', '=', charId).where('course_code', '=', co.code).where('status', '=', 'VALID').execute();
    const doc = await t.insertInto('documents').values({ public_id: publicId, type_code: dt.code, character_id: charId, subject_ref: co.code, issuer_institution_id: inst.id, issued_by_character_id: null, data: JSON.stringify(data),
      issued_at: issuedAt, expires_at: expiresAt, signature: sg.signature, sig_kid: sg.kid, sig_version: sg.version }).returning('id').executeTakeFirstOrThrow();
    await t.insertInto('document_events').values({ document_id: doc.id, status: 'VALID', note: `Kiállítva – ${co.provider}` }).execute();
    const pid = await this.k.nextId('BIZ', t);
    await t.insertInto('certificates').values({ public_id: pid, character_id: charId, course_code: co.code, enrollment_id: enrollmentId, document_id: doc.id, score_pct: score, expires_at: expiresAt }).execute();
    if (co.grants_license) await sql`INSERT INTO character_licenses(character_id, type, expires_at, status) VALUES (${charId}, ${co.grants_license}, ${expiresAt ? expiresAt.toISOString().slice(0, 10) : null}, 'VALID')
      ON CONFLICT (character_id, type) DO UPDATE SET status = 'VALID', issued_at = CURRENT_DATE, expires_at = EXCLUDED.expires_at`.execute(t);
    await this.k.log('life.education.certificate', userId, 'character', ch.public_id, { course: co.code, certificate: pid, document: publicId, license: co.grants_license }, t);
    return { publicId: pid, document: publicId };
  }
  /** Intézményi felvétel képesítési feltétele (beállítással kapcsolható; alap: ki, a 4.0 viselkedés megtartásához). */
  async institutionRequirement(charId: string, institutionCode: string) {
    if (!(await this.k.int('edu_institution_requirements_enabled'))) return;
    const need: Record<string, string> = { RENDORSEG: 'RENDOR_AKADEMIA', MENTOK: 'MENTOS_KEPZES' };
    const c = need[institutionCode]; if (!c) return;
    if (!(await this.db.selectFrom('certificates').select('id').where('character_id', '=', charId).where('course_code', '=', c).where('status', '=', 'VALID').executeTakeFirst()))
      throw forbidden('REQUIREMENTS', `Felvételhez szükséges képzés: ${c}.`);
  }
  /** Lejárt bizonyítványok és okmányaik lejárttá tétele (LIFE-ütem). Idempotens. */
  async expireCertificates() {
    return this.k.tx(async (t) => {
      const rows = await t.updateTable('certificates').set({ status: 'EXPIRED' }).where('status', '=', 'VALID').where('expires_at', '<', new Date()).returning(['document_id']).execute();
      for (const r of rows) if (r.document_id) {
        const d = await t.updateTable('documents').set({ status: 'EXPIRED' }).where('id', '=', r.document_id).where('status', 'in', ['VALID', 'SUSPENDED']).returning('id').executeTakeFirst();
        if (d) await t.insertInto('document_events').values({ document_id: d.id, status: 'EXPIRED', note: 'A szakmai bizonyítvány érvényessége lejárt' }).execute();
      }
      return rows.length;
    });
  }
}
