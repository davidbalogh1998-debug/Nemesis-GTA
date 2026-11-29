import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { randomUUID } from 'crypto';
import { LifeCore } from '../life/life.core';
import { VitalsService } from '../life/vitals.service';
import { SkillsService } from '../life/skills.service';
import { PrisonService } from '../state/prison.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/**
 * CORE 7.1 – NEMESIS PRISON LIFE (nemesis-prison-life, SDK: prison.life).
 * A 4.0-s fogvatartási rendszerre (inmates, ítélet → befogadás) épül; minden mechanika fiktív RP-játékmenet.
 *  - Idő: kizárólag szerveroldali (PrisonService.tickOne). A kliens soha nem küld eltelt időt; kijelentkezés / újracsatlakozás / kliensóra nem számít.
 *  - Tevékenységek (étkezés, pihenés, edzés, munka, foglalkozás): az Interakciós keretrendszer szerveroldali időtartamú futásai, a napi rutin sávjaiban.
 *  - Pénz: bér az intézmény (BV) költségvetéséből, börtönbolt a karakter bankszámlájáról – mindkettő a főkönyvön.
 *  - Tárgyak: befogadáskor a karakter tárgyai megőrzésbe (az illegálisak a bizonyítéktárba), szabaduláskor vissza – egy tranzakcióban.
 *  - A játékbeli fizikai fogvatartás és mozgáskorlátozás hiteles játékadaptert igényel (nincs megvalósítva).
 */
export const MOD = 'prison.life';
const ACT: Record<string, string> = { BORTON_ETKEZES: 'ETKEZES', BORTON_PIHENES: 'PIHENES', BORTON_EDZES: 'EDZES', BORTON_MUNKA: 'MUNKA', BORTON_PROGRAM: 'PROGRAM' };
const ACT_HU: Record<string, string> = { ETKEZES: 'étkezés', PIHENES: 'pihenés', EDZES: 'edzés', MUNKA: 'munka', PROGRAM: 'foglalkozás', LATOGATAS: 'látogatás', BOLT: 'börtönbolt' };
const DISC_HU: Record<string, string> = { ENGEDETLENSEG: 'Engedetlenség', RENDBONTAS: 'Rendbontás', TILTOTT_TARGY: 'Tiltott tárgy birtoklása', VEREKEDES: 'Verekedés (fiktív)', MUNKAMEGTAGADAS: 'Munkamegtagadás', SZOKESI_KISERLET: 'Szökési kísérlet (fiktív)', EGYEB: 'Egyéb' };

@Injectable()
export class PrisonLifeService {
  constructor(private k: LifeCore, private vitals: VitalsService, private skills: SkillsService, private prison: PrisonService) {}
  private get db() { return this.k.db; }

  // ---------- segédek ----------
  /** játéknap és óra Budapest szerint (szerveridő) */
  clock() {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    const g = (k: string) => p.find((x) => x.type === k)!.value;
    return { day: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')) };
  }
  async block(t: any = this.db) {
    const { hour } = this.clock();
    return t.selectFrom('prison_routine').selectAll().where('start_hour', '<=', hour).where('end_hour', '>', hour).executeTakeFirst();
  }
  async allowedNow(t: any, activity: string) {
    if (!(await this.k.int('prison_routine_enforced'))) return { ok: true, block: null as any };
    const b = await this.block(t);
    return { ok: !!b && (b.activities || []).includes(activity), block: b };
  }
  async inmateOf(t: any, charId: string, lock = false) {
    let q = t.selectFrom('inmates').selectAll().where('character_id', '=', charId).where('status', '=', 'IN_CUSTODY'); if (lock) q = q.forUpdate();
    return q.executeTakeFirst();
  }
  private async requireInmate(t: any, charId: string, lock = false) {
    const i = await this.inmateOf(t, charId, lock);
    if (!i) throw notFound('NOT_IN_CUSTODY', 'A karakter nincs fogvatartásban.');
    return i;
  }
  private privilegesOk(i: any) { return !i.privileges_suspended_until || new Date(i.privileges_suspended_until) <= new Date(); }
  private async prisonAccount(t: any, institutionId: string) {
    return t.selectFrom('institutions as i').innerJoin('ledger_accounts as a', 'a.id', 'i.account_id').select(['a.id', 'a.balance']).where('i.id', '=', institutionId).executeTakeFirstOrThrow();
  }
  private async evidenceRoom(t: any) {
    const ex = await t.selectFrom('containers').select('id').where('kind', '=', 'EVIDENCE').executeTakeFirst();
    if (ex) return ex.id;
    return (await t.insertInto('containers').values({ kind: 'EVIDENCE', ref_id: '00000000-0000-0000-0000-000000000000', capacity_g: 1000000000 }).returning('id').executeTakeFirstOrThrow()).id;
  }
  private async logAct(t: any, inmateId: string, kind: string, ref: string, data: any = {}) {
    try { await t.insertInto('prison_activity_log').values({ inmate_id: inmateId, kind, ref, day: this.clock().day, data: JSON.stringify(data) }).execute(); return true; }
    catch (e: any) { if (e?.code === '23505') return false; throw e; }
  }
  private async countToday(t: any, inmateId: string, kind: string) {
    return Number((await t.selectFrom('prison_activity_log').select(sql<number>`count(*)::int`.as('n')).where('inmate_id', '=', inmateId).where('kind', '=', kind).where('day', '=', this.clock().day).executeTakeFirst()).n);
  }

  // ---------- horgok: tárgymegőrzés, feltételes szabadság visszavonása, visszailleszkedés ----------
  registerHooks() {
    this.prison.hooks.afterAdmit.push(async (t, i, fresh) => {
      if (!fresh) return;
      // feltételes szabadság alatt elkövetett, jogerős szabadságvesztés → a hátralévő idő is letöltendő
      const pr = await t.selectFrom('inmates').selectAll().where('character_id', '=', i.character_id).where('status', '=', 'PAROLED').where('parole_until', '>', new Date()).forUpdate().executeTakeFirst();
      if (pr) {
        const rest = Math.ceil((new Date(pr.parole_until).getTime() - Date.now()) / 60000);
        await t.updateTable('inmates').set({ status: 'PAROLE_REVOKED', parole_revoked_at: new Date() } as any).where('id', '=', pr.id).execute();
        await t.updateTable('inmates').set({ sentence_minutes: sql`sentence_minutes + ${rest}` } as any).where('id', '=', i.id).execute();
        await this.prison.timeEvent(t, pr.id, 'PAROLE_REVOKED', rest, 'Új jogerős szabadságvesztés a feltételes szabadság alatt');
        await this.prison.timeEvent(t, i.id, 'ADDED_SENTENCE', rest, `A visszavont feltételes szabadságból hátralévő idő (${pr.public_id})`);
      }
      await this.storeProperty(t, i);
    });
    this.prison.hooks.beforeRelease.push(async (t, i, status) => {
      await this.returnProperty(t, i);
      const days = await this.k.int('reintegration_days');
      if (days > 0) await t.insertInto('reintegration_programs').values({ character_id: i.character_id, inmate_id: i.id, ends_at: new Date(Date.now() + days * 86400e3), checklist: JSON.stringify({}) } as any).onConflict((oc: any) => oc.column('inmate_id').doNothing()).execute();
      await t.updateTable('prison_program_enrollments').set({ status: 'DROPPED' } as any).where('inmate_id', '=', i.id).where('status', '=', 'ACTIVE').execute();
      this.k.notifyChar(i.character_id, { kind: 'PRISON_RELEASE', title: status === 'PAROLED' ? 'Feltételes szabadlábra helyezés' : 'Szabadultál', body: `A megőrzött tárgyaidat visszakaptad.${days > 0 ? ` Visszailleszkedési program: ${days} nap.` : ''}`, link: '#borton' }).catch(() => null);
    });
  }
  /** befogadás: a karakter tárgyai megőrzésbe; az illegális (feketepiaci / fiktív bűnözési) tárgyak a bizonyítéktárba. A viselt ruha a karakteren marad. */
  async storeProperty(t: any, i: any) {
    const cc = await this.k.charContainer(t, i.character_id);
    const pc = await t.insertInto('containers').values({ kind: 'PRISON_PROPERTY', ref_id: i.id, capacity_g: 1000000000 } as any).returning('id').executeTakeFirstOrThrow();
    await t.updateTable('inmates').set({ property_container_id: pc.id } as any).where('id', '=', i.id).execute();
    const illegal = new Set((await t.selectFrom('blackmarket_items').select('item_code').execute()).map((x: any) => x.item_code));
    const worn = new Set((await sql<any>`SELECT item_instance_id FROM character_outfit WHERE character_id = ${i.character_id}`.execute(t)).rows.map((x: any) => x.item_instance_id));
    const items = await t.selectFrom('item_instances').selectAll().where('container_id', '=', cc.id).forUpdate().execute();
    let stored = 0, seized = 0; let ev: string | null = null;
    for (const it of items) {
      if (worn.has(it.id)) continue;
      if (illegal.has(it.item_code)) {
        ev = ev || await this.evidenceRoom(t);
        await t.updateTable('item_instances').set({ container_id: ev }).where('id', '=', it.id).execute();
        await this.k.itemEvent(t, { key: `prison-seize:${i.id}:${it.id}`, kind: 'CONFISCATE', code: it.item_code, instanceId: it.id, from: cc.id, to: ev, qty: it.quantity, charId: i.character_id }); seized++;
      } else {
        await t.updateTable('item_instances').set({ container_id: pc.id }).where('id', '=', it.id).execute();
        await this.k.itemEvent(t, { key: `prison-store:${i.id}:${it.id}`, kind: 'PRISON_STORE', code: it.item_code, instanceId: it.id, from: cc.id, to: pc.id, qty: it.quantity, charId: i.character_id }); stored++;
      }
    }
    await this.prison.timeEvent(t, i.id, 'ADMIT', 0, `Tárgyak: ${stored} tétel megőrzésben, ${seized} tiltott tétel a bizonyítéktárba`);
  }
  async returnProperty(t: any, i: any) {
    const pcId = i.property_container_id || (await t.selectFrom('inmates').select('property_container_id').where('id', '=', i.id).executeTakeFirst())?.property_container_id;
    if (!pcId) return 0;
    const cc = await this.k.charContainer(t, i.character_id);
    const items = await t.selectFrom('item_instances').selectAll().where('container_id', '=', pcId).forUpdate().execute();
    for (const it of items) {
      await t.updateTable('item_instances').set({ container_id: cc.id }).where('id', '=', it.id).execute();
      await this.k.itemEvent(t, { key: `prison-return:${i.id}:${it.id}`, kind: 'PRISON_RETURN', code: it.item_code, instanceId: it.id, from: pcId, to: cc.id, qty: it.quantity, charId: i.character_id });
    }
    return items.length;
  }

  // ---------- Interakciós keretrendszer kezelői ----------
  handler(code: string) {
    const act = ACT[code];
    return {
      validate: async (ctx: any) => {
        await this.k.requireModule(MOD, 'a börtöni tevékenység');
        const i = await this.requireInmate(this.db, ctx.characterId);
        const a = await this.allowedNow(this.db, act);
        if (!a.ok) throw conflict('ROUTINE', `A napi rutin szerint most (${a.block?.name || 'nincs sáv'}) ${ACT_HU[act]} nem lehetséges.`);
        if (act === 'ETKEZES' && a.block) { const done = await this.db.selectFrom('prison_activity_log').select('id').where('inmate_id', '=', i.id).where('kind', '=', 'ETKEZES').where('ref', '=', `${this.clock().day}:${a.block.code}`).executeTakeFirst(); if (done) throw conflict('ALREADY_DONE', 'Ebben az étkezési sávban már ettél.'); }
        if (act === 'EDZES' && (await this.countToday(this.db, i.id, 'EDZES')) >= (await this.k.int('prison_training_daily_max'))) throw conflict('DAILY_LIMIT', 'A mai edzéskeret elfogyott.');
        if (act === 'PIHENES' && (await this.countToday(this.db, i.id, 'PIHENES')) >= 6) throw conflict('DAILY_LIMIT', 'Ma már eleget pihentél.');
        if (act === 'MUNKA') {
          if (!i.job_code) throw conflict('NO_JOB', 'Előbb válassz börtönön belüli munkakört.');
          const job = await this.db.selectFrom('prison_jobs').selectAll().where('code', '=', i.job_code).executeTakeFirst();
          if (!job || !job.active) throw conflict('JOB_INACTIVE', 'Ez a munkakör jelenleg nem elérhető.');
          if (i.conduct < job.min_conduct) throw forbidden('CONDUCT', `Ehhez a munkakörhöz legalább ${job.min_conduct} magatartás-pont kell.`);
          const today = Number((await sql<any>`SELECT COALESCE(sum((data->>'minutes')::int),0)::int n FROM prison_activity_log WHERE inmate_id = ${i.id} AND kind = 'MUNKA' AND day = ${this.clock().day}`.execute(this.db)).rows[0].n);
          const minutes = Number(ctx.def?.config?.minutes || 30);
          if (today + minutes > (await this.k.int('prison_work_daily_max_min'))) throw conflict('DAILY_LIMIT', 'A mai munkaidő-keret elfogyott (a további munka nem számítana be).');
          if (await this.k.int('prison_work_requires_presence')) await this.requirePresence(ctx.characterId);
        }
        if (act === 'PROGRAM') {
          const e = await this.db.selectFrom('prison_program_enrollments').select(['id', sql<boolean>`last_session_day = ${this.clock().day}::date`.as('today')]).where('inmate_id', '=', i.id).where('program_code', '=', String(ctx.target?.program || '').toUpperCase()).where('status', '=', 'ACTIVE').executeTakeFirst();
          if (!e) throw conflict('NOT_ENROLLED', 'Előbb jelentkezz a programra.');
          if (e.today) throw conflict('DAILY_LIMIT', 'Ebből a programból ma már volt foglalkozásod.');
        }
      },
      complete: async (ctx: any) => this.k.tx(async (t) => {
        const i = await this.requireInmate(t, ctx.characterId, true);
        const ref = ctx.runId;
        if (act === 'ETKEZES') {
          const b = (await this.allowedNow(t, 'ETKEZES')).block;
          if (!(await this.logAct(t, i.id, 'ETKEZES', `${this.clock().day}:${b?.code || ref}`))) throw conflict('ALREADY_DONE', 'Ebben az étkezési sávban már ettél.');
          const r = await this.vitals.apply(t, i.character_id, { hunger: 35, thirst: 30 }, 'PRISON', `prison-meal:${ref}`);
          return { activity: 'ETKEZES', vitals: r.vitals };
        }
        if (act === 'PIHENES') { await this.logAct(t, i.id, 'PIHENES', ref); const r = await this.vitals.apply(t, i.character_id, { energy: 25, fatigue: -20, stress: -5 }, 'PRISON', `prison-rest:${ref}`); return { activity: 'PIHENES', vitals: r.vitals }; }
        if (act === 'EDZES') {
          await this.logAct(t, i.id, 'EDZES', ref);
          const r = await this.vitals.apply(t, i.character_id, { energy: -10, fatigue: 8, stress: -10 }, 'PRISON', `prison-train:${ref}`);
          const g = await this.skills.grant(t, i.character_id, 'ERONLET', 20, 'PRISON', `prison-train:${ref}`, 'Udvari edzés');
          return { activity: 'EDZES', vitals: r.vitals, xp: { ERONLET: g?.granted ?? 0 } };
        }
        if (act === 'MUNKA') return this.workComplete(t, i, ctx);
        if (act === 'PROGRAM') return this.programSession(t, i, String(ctx.target?.program || '').toUpperCase(), ref);
        throw bad('UNKNOWN', 'Ismeretlen tevékenység.');
      }),
    };
  }
  private async requirePresence(charId: string) {
    const p = await this.db.selectFrom('character_presence').selectAll().where('character_id', '=', charId).executeTakeFirst();
    if (!p || !p.online || Date.now() - new Date(p.last_seen_at).getTime() > 5 * 60000) throw conflict('NOT_IN_GAME', 'A munkához a karakternek a játékban kell lennie (játékszerver-jelenlét).');
  }
  /** munkaműszak lezárása: beszámítás (tulajdonosi %), bér az intézmény költségvetéséből, képesség, fáradtság – egyszer (futásazonosítóra) */
  private async workComplete(t: any, i: any, ctx: any) {
    const job = await t.selectFrom('prison_jobs').selectAll().where('code', '=', i.job_code).executeTakeFirstOrThrow();
    const minutes = Number(ctx.def?.config?.minutes || 30);
    if (await this.k.int('prison_work_requires_presence')) await this.requirePresence(i.character_id);
    if (!(await this.logAct(t, i.id, 'MUNKA', ctx.runId, { minutes, job: job.code }))) throw conflict('ALREADY_DONE', 'Ez a műszak már el van számolva.');
    const pct = Math.max(0, Math.min(200, (await this.k.int('prison_work_credit_pct')) + job.credit_bonus_pct));
    const credit = Math.floor((minutes * pct) / 100);
    await t.insertInto('prison_work').values({ inmate_id: i.id, task: `${job.name} (műszak)`, minutes, credit_minutes: credit, source: 'PRISON_LIFE' }).execute();
    await t.updateTable('inmates').set({ work_credit_minutes: sql`work_credit_minutes + ${credit}`, conduct: sql`LEAST(100, conduct + 1)` } as any).where('id', '=', i.id).execute();
    await this.prison.timeEvent(t, i.id, 'WORK', credit, `${job.name}: ${minutes} perc munka, ${pct}% beszámítás`);
    // bér: az intézmény (BV) költségvetéséből – ha nincs fedezet, nem fizet (nincs pénzteremtés)
    let wage = (BigInt(job.wage_per_hour) * BigInt(minutes)) / 60n, wageNote: string | null = null, entryId: string | null = null;
    if (wage > 0n) {
      const acc = await this.prisonAccount(t, i.prison_institution_id);
      if (BigInt(acc.balance) >= wage) {
        entryId = randomUUID();
        await t.insertInto('uw_emissions').values({ day: this.clock().day, source: 'PRISON_WAGE', module_id: MOD, character_id: i.character_id, amount: wage.toString(), ref: `prison-wage:${ctx.runId}`, entry_id: entryId } as any).execute();
        await this.k.ledger.post({ id: entryId, idempotencyKey: `prison-wage:${ctx.runId}`, type: 'PRISON_WAGE', reason: `Börtönmunka bére – ${job.name} (${minutes} perc)`, actorUserId: null, actorCharacterId: i.character_id, metadata: { inmate: i.public_id, job: job.code },
          lines: [{ accountId: acc.id, amount: -wage }, { accountId: (await this.k.account(t, i.character_id, 'CHECKING')).id, amount: wage }] }, t);
      } else { wageNote = 'Az intézmény költségvetésében nincs fedezet – a bér nem került kifizetésre.'; wage = 0n; }
    }
    if (job.skill && job.skill_xp_per_session > 0) await this.skills.grant(t, i.character_id, job.skill, job.skill_xp_per_session, 'PRISON', `prison-work:${ctx.runId}`, job.name);
    await this.vitals.apply(t, i.character_id, { fatigue: Number(job.fatigue_per_session), energy: -Number(job.fatigue_per_session) }, 'PRISON', `prison-work:${ctx.runId}`);
    const r = await this.prison.tickOne(t, i.id);
    return { activity: 'MUNKA', minutes, creditMinutes: credit, wage: wage.toString(), wageNote, released: r.released, entryId };
  }
  private async programSession(t: any, i: any, code: string, ref: string) {
    const p = await t.selectFrom('prison_programs').selectAll().where('code', '=', code).executeTakeFirstOrThrow();
    const e = await t.selectFrom('prison_program_enrollments').selectAll().select(sql<boolean>`last_session_day = ${this.clock().day}::date`.as('today')).where('inmate_id', '=', i.id).where('program_code', '=', code).where('status', '=', 'ACTIVE').forUpdate().executeTakeFirst();
    if (!e) throw conflict('NOT_ENROLLED', 'Nincs aktív jelentkezésed erre a programra.');
    if (e.today) throw conflict('DAILY_LIMIT', 'Ebből a programból ma már volt foglalkozásod.');
    await this.logAct(t, i.id, 'PROGRAM', ref, { program: code });
    const done = e.sessions_done + 1, finished = done >= p.sessions_required;
    await t.updateTable('prison_program_enrollments').set({ sessions_done: done, last_session_day: this.clock().day, ...(finished ? { status: 'COMPLETED', completed_at: new Date() } : {}) } as any).where('id', '=', e.id).execute();
    if (p.skill && p.skill_xp_per_session) await this.skills.grant(t, i.character_id, p.skill, p.skill_xp_per_session, 'PRISON', `prison-prog:${ref}`, p.name);
    if (finished) {
      await t.updateTable('inmates').set({ rehab_credit_minutes: sql`rehab_credit_minutes + ${p.credit_minutes}`, conduct: sql`LEAST(100, conduct + ${p.conduct_bonus})` } as any).where('id', '=', i.id).execute();
      await this.prison.timeEvent(t, i.id, 'REHAB', p.credit_minutes, `Program teljesítve: ${p.name}`);
    }
    const r = await this.prison.tickOne(t, i.id);
    return { activity: 'PROGRAM', program: code, sessions: done, required: p.sessions_required, completed: finished, creditMinutes: finished ? p.credit_minutes : 0, released: r.released };
  }

  // ---------- fogvatartotti nézet ----------
  async me(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const st = await this.prison.myStatus(u, cid);           // szerveroldali időfrissítés
    const i = await this.inmateOf(this.db, c.id);
    const { day } = this.clock();
    const block = await this.block();
    const rec = await this.recordView(c.id);
    const reint = await this.reintegrationView(c.id);
    if (!i) return { inCustody: false, history: st.history, record: rec, reintegration: reint, moduleActive: await this.k.moduleActive(MOD) };
    const job = i.job_code ? await this.db.selectFrom('prison_jobs').selectAll().where('code', '=', i.job_code).executeTakeFirst() : null;
    const today = await this.db.selectFrom('prison_activity_log').select(['kind', 'data', 'created_at']).where('inmate_id', '=', i.id).where('day', '=', day).orderBy('id').execute();
    const progs = await sql<any>`SELECT p.code, p.name, p.kind, p.description, p.sessions_required, p.credit_minutes, e.sessions_done, e.status, e.last_session_day FROM prison_programs p
      LEFT JOIN prison_program_enrollments e ON e.program_code = p.code AND e.inmate_id = ${i.id} WHERE p.active ORDER BY p.kind, p.name`.execute(this.db);
    const disc = await this.db.selectFrom('prison_discipline').select(['public_id', 'kind', 'severity', 'description', 'added_minutes', 'privileges_days', 'status', 'created_at']).where('inmate_id', '=', i.id).orderBy('created_at', 'desc').execute();
    const events = await this.db.selectFrom('prison_time_events').select(['kind', 'minutes', 'note', 'created_at']).where('inmate_id', '=', i.id).orderBy('id', 'desc').limit(50).execute();
    const target = PrisonService.target(i), credits = PrisonService.credits(i), remaining = Math.max(0, target - i.served_minutes - credits);
    const spentToday = Number((await sql<any>`SELECT COALESCE(sum(((data->>'total')::bigint)),0)::text s FROM prison_activity_log WHERE inmate_id = ${i.id} AND kind = 'BOLT' AND day = ${day}`.execute(this.db)).rows[0].s);
    const prop = i.property_container_id ? await this.db.selectFrom('item_instances as x').innerJoin('item_catalog as c', 'c.code', 'x.item_code').select(['c.name', 'x.quantity']).where('x.container_id', '=', i.property_container_id).execute() : [];
    const lawyers = (await sql<any>`SELECT DISTINCT c.public_id, c.last_name || ' ' || c.first_name AS name FROM prison_visits v JOIN characters c ON c.id = v.visitor_character_id WHERE v.inmate_id = ${i.id} AND v.kind = 'LAWYER' AND v.status IN ('APPROVED','DONE')
      UNION SELECT DISTINCT c.public_id, c.last_name || ' ' || c.first_name FROM court_cases cc JOIN characters c ON c.id = cc.defense_character_id WHERE cc.defendant_character_id = ${i.character_id}`.execute(this.db)).rows;
    return {
      inCustody: true, moduleActive: await this.k.moduleActive(MOD),
      inmate: { id: i.public_id, timeMode: i.time_mode, sentence: i.sentence_minutes, disciplineAdded: i.discipline_minutes, served: i.served_minutes, workCredit: i.work_credit_minutes, goodConduct: i.good_conduct_minutes,
        rehabCredit: i.rehab_credit_minutes, remaining, paroleAfter: i.parole_after_minutes, paroleEligible: i.parole_after_minutes != null && i.served_minutes + credits >= i.parole_after_minutes + i.discipline_minutes,
        conduct: i.conduct, privilegesSuspendedUntil: i.privileges_suspended_until, admittedAt: i.admitted_at,
        estimatedReleaseAt: i.time_mode === 'REAL' ? new Date(Date.now() + remaining * 60000) : null },
      routine: { enforced: !!(await this.k.int('prison_routine_enforced')), current: block ? { code: block.code, name: block.name, activities: block.activities } : null,
        all: await this.db.selectFrom('prison_routine').selectAll().orderBy('start_hour').execute() },
      job, jobs: await this.db.selectFrom('prison_jobs').selectAll().where('active', '=', true).orderBy('min_conduct').execute(),
      today, programs: progs.rows, discipline: disc, timeline: events, property: prop,
      shop: { items: await this.db.selectFrom('prison_shop_items as s').innerJoin('item_catalog as c', 'c.code', 's.item_code').select(['s.item_code', 'c.name', 's.price', 's.daily_limit']).where('s.active', '=', true).execute(),
        spentToday: String(spentToday), dailyCap: String(await this.k.int('prison_commissary_daily_cap')), allowed: this.privilegesOk(i) },
      lawyers, visits: st.visits, record: rec, reintegration: reint,
      limits: { workDailyMaxMin: await this.k.int('prison_work_daily_max_min'), trainingDailyMax: await this.k.int('prison_training_daily_max'), workCreditPct: await this.k.int('prison_work_credit_pct'), goodConductPct: await this.k.int('prison_good_conduct_pct') },
    };
  }
  async chooseJob(u: AuthUser, d: { characterId: string; job: string }) {
    await this.k.requireModule(MOD, 'a munkakör-választás');
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const i = await this.requireInmate(t, c.id, true);
      const job = await t.selectFrom('prison_jobs').selectAll().where('code', '=', String(d.job).toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!job) throw notFound('JOB_NOT_FOUND', 'Nincs ilyen munkakör.');
      if (i.conduct < job.min_conduct) throw forbidden('CONDUCT', `Ehhez a munkakörhöz legalább ${job.min_conduct} magatartás-pont kell (jelenleg ${i.conduct}).`);
      await t.updateTable('inmates').set({ job_code: job.code } as any).where('id', '=', i.id).execute();
      return { ok: true, job: job.code };
    });
  }
  async enroll(u: AuthUser, d: { characterId: string; program: string }) {
    await this.k.requireModule(MOD, 'a programra jelentkezés');
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const i = await this.requireInmate(t, c.id);
      const p = await t.selectFrom('prison_programs').selectAll().where('code', '=', String(d.program).toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!p) throw notFound('PROGRAM_NOT_FOUND', 'Nincs ilyen program.');
      const r = await t.insertInto('prison_program_enrollments').values({ inmate_id: i.id, program_code: p.code } as any).onConflict((oc: any) => oc.columns(['inmate_id', 'program_code']).doNothing()).returning('id').executeTakeFirst();
      if (!r) throw conflict('ALREADY_ENROLLED', 'Erre a programra már jelentkeztél.');
      return { ok: true };
    });
  }
  /** börtönbolt: a karakter bankszámlájáról az intézmény számlájára, napi kerettel; csak kiváltság birtokában és a rutin szerinti sávban */
  async shopBuy(u: AuthUser, d: { characterId: string; item: string; quantity: number; idempotencyKey: string }) {
    await this.k.requireModule(MOD, 'a börtönbolt');
    const c = await this.k.myChar(u, d.characterId);
    if (!(Number.isInteger(d.quantity) && d.quantity >= 1 && d.quantity <= 10)) throw bad('BAD_QTY', '1–10 darab.');
    const key = `prison-shop:${c.id}:${d.idempotencyKey}`;
    return this.k.tx(async (t) => {
      await this.k.lock(t, key);
      if (await this.k.seenKey(t, key)) return { ok: true, replayed: true };
      const i = await this.requireInmate(t, c.id, true);
      if (!this.privilegesOk(i)) throw forbidden('PRIVILEGES_SUSPENDED', `A börtönbolt-kiváltság fegyelmi okból szünetel eddig: ${new Date(i.privileges_suspended_until).toLocaleString('hu-HU')}.`);
      const a = await this.allowedNow(t, 'BOLT'); if (!a.ok) throw conflict('ROUTINE', `A börtönbolt a szabadidős sávban tart nyitva (most: ${a.block?.name || 'zárva'}).`);
      const it = await t.selectFrom('prison_shop_items').selectAll().where('item_code', '=', String(d.item).toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!it) throw notFound('ITEM_NOT_FOUND', 'Ez a termék nem kapható a börtönboltban.');
      const { day } = this.clock();
      const boughtItem = Number((await sql<any>`SELECT COALESCE(sum((data->>'qty')::int),0)::int n FROM prison_activity_log WHERE inmate_id = ${i.id} AND kind = 'BOLT' AND day = ${day} AND data->>'item' = ${it.item_code}`.execute(t)).rows[0].n);
      if (boughtItem + d.quantity > it.daily_limit) throw conflict('DAILY_LIMIT', `Ebből a termékből naponta legfeljebb ${it.daily_limit} darab vehető.`);
      const total = BigInt(it.price) * BigInt(d.quantity);
      const spent = BigInt((await sql<any>`SELECT COALESCE(sum((data->>'total')::bigint),0)::text s FROM prison_activity_log WHERE inmate_id = ${i.id} AND kind = 'BOLT' AND day = ${day}`.execute(t)).rows[0].s);
      if (spent + total > BigInt(await this.k.int('prison_commissary_daily_cap'))) throw conflict('DAILY_CAP', 'A napi börtönbolt-keret elfogyott.');
      const from = await this.k.account(t, c.id, 'CHECKING');
      if (BigInt(from.balance) < total) throw bad('INSUFFICIENT_FUNDS', 'Nincs elég pénz a számládon.');
      const cc = await this.k.charContainer(t, c.id);
      const put = await this.k.inventory.put(t, cc.id, it.item_code, d.quantity);
      const entryId = randomUUID();
      await this.k.itemEvent(t, { key, kind: 'PRISON_SHOP', code: it.item_code, toInstanceId: put.ids[0], to: cc.id, qty: d.quantity, userId: u.id, charId: c.id, entryId });
      await this.logAct(t, i.id, 'BOLT', key, { item: it.item_code, qty: d.quantity, total: total.toString() });
      await this.k.ledger.post({ id: entryId, idempotencyKey: key, type: 'PRISON_COMMISSARY', reason: `Börtönbolt – ${d.quantity} × ${it.item_code}`, actorUserId: u.id, actorCharacterId: c.id, metadata: { inmate: i.public_id },
        lines: [{ accountId: from.id, amount: -total }, { accountId: (await this.prisonAccount(t, i.prison_institution_id)).id, amount: total }] }, t);
      return { ok: true, replayed: false, total: total.toString() };
    });
  }

  // ---------- ügyvédi kapcsolattartás (privilegizált: az őrök és a tulajdonos sem olvassa) ----------
  private async lawyerLink(t: any, inmateId: string, inmateCharId: string, lawyerCharId: string) {
    const v = await t.selectFrom('prison_visits').select('id').where('inmate_id', '=', inmateId).where('visitor_character_id', '=', lawyerCharId).where('kind', '=', 'LAWYER').where('status', 'in', ['APPROVED', 'DONE']).executeTakeFirst();
    const d = await t.selectFrom('court_cases').select('id').where('defendant_character_id', '=', inmateCharId).where('defense_character_id', '=', lawyerCharId).executeTakeFirst();
    return !!(v || d);
  }
  async lawyerThread(u: AuthUser, cid: string, other: string) {
    const me = await this.k.myChar(u, cid);
    const o = await this.k.activeChar(other);
    let i = await this.inmateOf(this.db, me.id), lawyer = o.id;
    if (!i) { i = await this.inmateOf(this.db, o.id); lawyer = me.id; }
    if (!i || !(await this.lawyerLink(this.db, i.id, i.character_id, lawyer))) throw notFound('NOT_FOUND', 'Nincs ilyen ügyvédi kapcsolat.');
    const msgs = await this.db.selectFrom('prison_lawyer_messages').select(['id', 'from_inmate', 'body', 'created_at']).where('inmate_id', '=', i.id).where('lawyer_character_id', '=', lawyer).orderBy('id').limit(200).execute();
    return { inmate: i.public_id, items: msgs.map((m: any) => ({ ...m, mine: (m.from_inmate && i!.character_id === me.id) || (!m.from_inmate && lawyer === me.id) })) };
  }
  async lawyerSend(u: AuthUser, d: { characterId: string; to: string; body: string }) {
    const me = await this.k.myChar(u, d.characterId);
    const o = await this.k.activeChar(d.to);
    const body = this.k.cx.validText(d.body, 2000, 'Az üzenet').trim();
    if (!body) throw bad('EMPTY', 'Üres üzenet.');
    let i = await this.inmateOf(this.db, me.id), lawyer = o.id, fromInmate = true;
    if (!i) { i = await this.inmateOf(this.db, o.id); lawyer = me.id; fromInmate = false; }
    if (!i || !(await this.lawyerLink(this.db, i.id, i.character_id, lawyer))) throw forbidden('NOT_LAWYER', 'Ügyvédi kapcsolattartás csak a fogvatartott és a jóváhagyott ügyvédje / kijelölt védője között.');
    await this.db.insertInto('prison_lawyer_messages').values({ inmate_id: i.id, lawyer_character_id: lawyer, from_inmate: fromInmate, body } as any).execute();
    this.k.notifyChar(fromInmate ? lawyer : i.character_id, { kind: 'PRISON_LAWYER', title: 'Ügyvédi üzenet', body: 'Új bizalmas üzenet érkezett.', link: '#borton' }).catch(() => null);
    return { ok: true };
  }
  /** a látogatás megtartása (a látogató, az időpont ±60 percében): a fogvatartott stressze csökken */
  async conductVisit(u: AuthUser, id: string, d: { characterId: string }) {
    const me = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const v = await t.selectFrom('prison_visits as v').innerJoin('inmates as i', 'i.id', 'v.inmate_id').selectAll('v').select(['i.character_id as inmate_char', 'i.status as istatus', 'i.privileges_suspended_until'])
        .where('v.public_id', '=', String(id).toUpperCase()).forUpdate('v').executeTakeFirst();
      if (!v || v.visitor_character_id !== me.id) throw notFound('VISIT_NOT_FOUND', 'Nincs ilyen látogatásod.');
      if (v.status !== 'APPROVED') throw conflict('NOT_APPROVED', 'A látogatás nincs jóváhagyva, vagy már lezajlott.');
      if (v.istatus !== 'IN_CUSTODY') throw conflict('NOT_IN_CUSTODY', 'A fogvatartott már nincs bent.');
      if (v.kind === 'FAMILY' && v.privileges_suspended_until && new Date(v.privileges_suspended_until) > new Date()) throw forbidden('PRIVILEGES_SUSPENDED', 'A látogatási kiváltság fegyelmi okból szünetel.');
      if (Math.abs(new Date(v.scheduled_at).getTime() - Date.now()) > 60 * 60000) throw conflict('NOT_NOW', 'A látogatás csak az időpont ±60 percében tartható meg.');
      await t.updateTable('prison_visits').set({ status: 'DONE', conducted_at: new Date() } as any).where('id', '=', v.id).execute();
      await this.vitals.apply(t, v.inmate_char, { stress: -15 }, 'PRISON', `prison-visit:${v.id}`);
      return { ok: true };
    });
  }

  // ---------- őri / intézetvezetői műveletek (IC jog, szolgálatban) ----------
  private guard(u: AuthUser, cid: string, perm = 'prison.guard') { return this.k.state.ic(u, cid, perm, { type: 'PRISON', duty: true }); }
  async inmateFile(u: AuthUser, cid: string, ref: string) {
    const { m } = await this.guard(u, cid);
    const i = await this.db.selectFrom('inmates as i').innerJoin('characters as c', 'c.id', 'i.character_id').selectAll('i').select(['c.public_id as character', sql<string>`c.last_name || ' ' || c.first_name`.as('name')])
      .where('i.public_id', '=', String(ref).toUpperCase()).executeTakeFirst();
    if (!i || i.prison_institution_id !== m.institution_id) throw notFound('INMATE_NOT_FOUND', 'Nincs ilyen fogvatartott az intézetben.');
    const offenses = i.verdict_id ? (await this.db.selectFrom('verdicts').select(['public_id', 'laws', 'jail_minutes', 'parole_after_minutes', 'issued_at']).where('id', '=', i.verdict_id).executeTakeFirst()) : null;
    return { inmate: { id: i.public_id, character: i.character, name: i.name, status: i.status, sentence: i.sentence_minutes, disciplineAdded: i.discipline_minutes, served: i.served_minutes, workCredit: i.work_credit_minutes,
        goodConduct: i.good_conduct_minutes, rehabCredit: i.rehab_credit_minutes, remaining: Math.max(0, PrisonService.target(i) - i.served_minutes - PrisonService.credits(i)), conduct: i.conduct, job: i.job_code,
        privilegesSuspendedUntil: i.privileges_suspended_until, timeMode: i.time_mode, admittedAt: i.admitted_at, paroleAfter: i.parole_after_minutes },
      verdict: offenses,
      discipline: await this.db.selectFrom('prison_discipline').selectAll().where('inmate_id', '=', i.id).orderBy('created_at', 'desc').execute(),
      work: await this.db.selectFrom('prison_work').select(['task', 'minutes', 'credit_minutes', 'source', 'created_at']).where('inmate_id', '=', i.id).orderBy('id', 'desc').limit(50).execute(),
      programs: await this.db.selectFrom('prison_program_enrollments').selectAll().where('inmate_id', '=', i.id).execute(),
      timeline: await this.db.selectFrom('prison_time_events').select(['kind', 'minutes', 'note', 'created_at']).where('inmate_id', '=', i.id).orderBy('id', 'desc').limit(100).execute(),
      note: 'Az ügyvédi levelezés tartalma privilegizált – az intézet nem férhet hozzá.' };
  }
  async discipline(u: AuthUser, ref: string, d: { characterId: string; kind: string; severity: number; description: string; addedMinutes?: number; privilegesDays?: number }) {
    await this.k.requireModule(MOD, 'a fegyelmi eljárás');
    const { c, m } = await this.guard(u, d.characterId);
    if (!DISC_HU[d.kind]) throw bad('BAD_KIND', `Típus: ${Object.keys(DISC_HU).join(', ')}.`);
    if (!(Number.isInteger(d.severity) && d.severity >= 1 && d.severity <= 3)) throw bad('BAD_SEVERITY', 'Súlyosság 1–3.');
    if (!d.description || d.description.trim().length < 10) throw bad('REASON_REQUIRED', 'A fegyelmi esemény leírása kötelező (min. 10 karakter).');
    const maxAdd = await this.k.int('prison_discipline_max_add_min');
    const add = Math.max(0, Math.min(maxAdd, Math.round(d.addedMinutes || 0))), priv = Math.max(0, Math.min(30, Math.round(d.privilegesDays || 0)));
    return this.k.tx(async (t) => {
      const i = await t.selectFrom('inmates').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
      if (!i || i.status !== 'IN_CUSTODY' || i.prison_institution_id !== m.institution_id) throw notFound('INMATE_NOT_FOUND', 'Nincs ilyen fogvatartott az intézetben.');
      if (i.character_id === c.id) throw forbidden('SELF', 'Saját magaddal szemben nem járhatsz el.');
      const pid = await this.k.nextId('FEF', t);
      const delta = -10 * d.severity;
      await t.insertInto('prison_discipline').values({ public_id: pid, inmate_id: i.id, kind: d.kind, severity: d.severity, description: d.description.trim().slice(0, 1000), added_minutes: add, privileges_days: priv, conduct_delta: delta, recorded_by: c.id } as any).execute();
      const until = priv ? new Date(Math.max(Date.now(), i.privileges_suspended_until ? new Date(i.privileges_suspended_until).getTime() : 0) + priv * 86400e3) : i.privileges_suspended_until;
      await t.updateTable('inmates').set({ discipline_minutes: i.discipline_minutes + add, conduct: Math.max(0, i.conduct + delta), privileges_suspended_until: until } as any).where('id', '=', i.id).execute();
      await this.prison.timeEvent(t, i.id, 'DISCIPLINE', add, `${DISC_HU[d.kind]} (${pid}) – ${d.severity}. fok`, c.id);
      await this.k.log('prison.discipline', u.id, 'inmate', i.public_id, { id: pid, kind: d.kind, severity: d.severity, add, priv }, t);
      return { ok: true, id: pid, addedMinutes: add, privilegesDays: priv, conductDelta: delta };
    });
  }
  async annulDiscipline(u: AuthUser, id: string, d: { characterId: string; reason: string }) {
    const { c, m } = await this.guard(u, d.characterId, 'prison.manage');
    if (!d.reason || d.reason.trim().length < 10) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).');
    return this.k.tx(async (t) => {
      const x = await t.selectFrom('prison_discipline as x').innerJoin('inmates as i', 'i.id', 'x.inmate_id').selectAll('x').select(['i.prison_institution_id', 'i.status as istatus']).where('x.public_id', '=', String(id).toUpperCase()).forUpdate('x').executeTakeFirst();
      if (!x || x.prison_institution_id !== m.institution_id) throw notFound('NOT_FOUND', 'Nincs ilyen fegyelmi esemény.');
      if (x.status !== 'ACTIVE') throw conflict('ALREADY_ANNULLED', 'Már megsemmisítve.');
      await t.updateTable('prison_discipline').set({ status: 'ANNULLED', annul_reason: d.reason.trim().slice(0, 500) } as any).where('id', '=', x.id).execute();
      if (x.istatus === 'IN_CUSTODY') await t.updateTable('inmates').set({ discipline_minutes: sql`GREATEST(0, discipline_minutes - ${x.added_minutes})`, conduct: sql`LEAST(100, conduct - ${x.conduct_delta})` } as any).where('id', '=', x.inmate_id).execute();
      // CORE 7.2 javítás: a megsemmisített fegyelmi kiváltság-felfüggesztése is megszűnik – a még hatályos fegyelmikből újraszámolva
      await sql`UPDATE inmates SET privileges_suspended_until = (SELECT max(d.created_at + make_interval(days => d.privileges_days)) FROM prison_discipline d
        WHERE d.inmate_id = ${x.inmate_id} AND d.status = 'ACTIVE' AND d.privileges_days > 0) WHERE id = ${x.inmate_id}`.execute(t);
      await this.prison.timeEvent(t, x.inmate_id, 'DISCIPLINE_ANNULLED', x.added_minutes, `${x.public_id}: ${d.reason.trim().slice(0, 200)}`, c.id);
      await this.k.log('prison.discipline.annul', u.id, 'discipline', x.public_id, { reason: d.reason }, t);
      return { ok: true };
    });
  }
  async assignJob(u: AuthUser, ref: string, d: { characterId: string; job: string | null }) {
    const { m } = await this.guard(u, d.characterId);
    return this.k.tx(async (t) => {
      const i = await t.selectFrom('inmates').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
      if (!i || i.status !== 'IN_CUSTODY' || i.prison_institution_id !== m.institution_id) throw notFound('INMATE_NOT_FOUND', 'Nincs ilyen fogvatartott.');
      if (d.job) { const j = await t.selectFrom('prison_jobs').select('code').where('code', '=', String(d.job).toUpperCase()).where('active', '=', true).executeTakeFirst(); if (!j) throw notFound('JOB_NOT_FOUND', 'Nincs ilyen munkakör.'); }
      await t.updateTable('inmates').set({ job_code: d.job ? String(d.job).toUpperCase() : null } as any).where('id', '=', i.id).execute();
      return { ok: true };
    });
  }
  /** feltételes szabadság visszavonása (intézetvezető, indoklással): a hátralévő idő újra letöltendő */
  async revokeParole(u: AuthUser, ref: string, d: { characterId: string; reason: string }) {
    const { c } = await this.guard(u, d.characterId, 'prison.manage');
    if (!d.reason || d.reason.trim().length < 10) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).');
    return this.k.tx(async (t) => {
      const p = await t.selectFrom('inmates').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
      if (!p || p.status !== 'PAROLED' || !p.parole_until || new Date(p.parole_until) <= new Date()) throw conflict('NOT_ON_PAROLE', 'A személy nincs (érvényes) feltételes szabadságon.');
      const rest = Math.ceil((new Date(p.parole_until).getTime() - Date.now()) / 60000);
      await t.updateTable('inmates').set({ status: 'PAROLE_REVOKED', parole_revoked_at: new Date() } as any).where('id', '=', p.id).execute();
      await this.prison.timeEvent(t, p.id, 'PAROLE_REVOKED', rest, d.reason.trim().slice(0, 200), c.id);
      const n = await this.prison.admit(t, { charId: p.character_id, verdictId: p.verdict_id, minutes: rest, paroleAfter: null });
      await this.k.log('prison.parole.revoke', u.id, 'inmate', p.public_id, { reason: d.reason, newInmate: n.publicId }, t);
      return { ok: true, inmate: n.publicId, minutes: rest };
    });
  }

  // ---------- büntetett előélet és visszailleszkedés ----------
  async recordView(charId: string) {
    const recs = await this.db.selectFrom('criminal_records').select(['id', 'offense', 'sentence', 'created_at', 'expunged_at', 'kind' as any]).where('character_id', '=', charId).orderBy('created_at', 'desc').execute();
    const elig = await this.expungeEligibility(this.db, charId);
    return { items: recs, active: recs.filter((r: any) => !r.expunged_at).length, eligibleAt: elig.eligibleAt, eligible: elig.ok, reason: elig.reason };
  }
  private async expungeEligibility(t: any, charId: string) {
    const open = await t.selectFrom('criminal_records').select(sql<any>`max(created_at)`.as('last')).where('character_id', '=', charId).where('expunged_at', 'is', null).executeTakeFirst();
    if (!open?.last) return { ok: false, eligibleAt: null, reason: 'Nincs mentesíthető bejegyzés.' };
    const custody = await t.selectFrom('inmates').select('id').where('character_id', '=', charId).where((eb: any) => eb.or([eb('status', '=', 'IN_CUSTODY'), eb.and([eb('status', '=', 'PAROLED'), eb('parole_until', '>', new Date())])])).executeTakeFirst();
    let days = await this.k.int('criminal_record_expunge_days');
    const reint = await t.selectFrom('reintegration_programs').select('id').where('character_id', '=', charId).where('status', '=', 'COMPLETED').where('completed_at', '>', open.last).executeTakeFirst();
    if (reint) days = Math.ceil(days / 2);
    const at = new Date(new Date(open.last).getTime() + days * 86400e3);
    if (custody) return { ok: false, eligibleAt: at, reason: 'Fogvatartás vagy feltételes szabadság alatt nem kérhető.' };
    return { ok: at <= new Date(), eligibleAt: at, reason: at <= new Date() ? null : `Mentesítés ${at.toLocaleDateString('hu-HU')} után kérhető${reint ? ' (sikeres visszailleszkedési programmal rövidítve)' : ''}.` };
  }
  async expunge(u: AuthUser, d: { characterId: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      await this.k.lock(t, `expunge:${c.id}`);
      const e = await this.expungeEligibility(t, c.id);
      if (!e.ok) throw conflict('NOT_ELIGIBLE', e.reason || 'Most nem kérhető mentesítés.');
      const r = await t.updateTable('criminal_records').set({ expunged_at: new Date(), expunge_reason: 'Mentesítés a várakozási idő letelte után' } as any).where('character_id', '=', c.id).where('expunged_at', 'is', null).executeTakeFirst();
      await this.k.log('prison.record.expunge', u.id, 'character', c.public_id, { records: Number(r.numUpdatedRows) }, t);
      return { ok: true, expunged: Number(r.numUpdatedRows) };
    });
  }
  async reintegrationView(charId: string) {
    const p = await this.db.selectFrom('reintegration_programs').selectAll().where('character_id', '=', charId).orderBy('started_at', 'desc').executeTakeFirst();
    if (!p) return null;
    if (p.status === 'ACTIVE') await this.evalReintegration(p.id);
    const x = await this.db.selectFrom('reintegration_programs').selectAll().where('id', '=', p.id).executeTakeFirstOrThrow();
    return { status: x.status, startedAt: x.started_at, endsAt: x.ends_at, completedAt: x.completed_at, checklist: x.checklist };
  }
  /** ellenőrzőlista: munkaviszony vagy cégtagság, lakhatás, nincs új ítélet; a program idejének letelte után teljesül */
  async evalReintegration(id: number) {
    return this.k.tx(async (t) => {
      const p = await t.selectFrom('reintegration_programs').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
      if (!p || p.status !== 'ACTIVE') return p?.status;
      const ch = p.character_id;
      const job = !!(await sql<any>`SELECT 1 FROM employment_contracts WHERE character_id = ${ch} AND status = 'ACTIVE' UNION SELECT 1 FROM business_members WHERE character_id = ${ch} AND (is_manager OR share_bps > 0) LIMIT 1`.execute(t)).rows.length;
      const home = !!(await sql<any>`SELECT 1 FROM properties WHERE owner_character_id = ${ch} UNION SELECT 1 FROM property_keys WHERE character_id = ${ch} AND revoked_at IS NULL LIMIT 1`.execute(t)).rows.length;
      const clean = !(await t.selectFrom('criminal_records').select('id').where('character_id', '=', ch).where('created_at', '>', p.started_at).executeTakeFirst());
      const checklist = { munka: job, lakhatas: home, nincsUjItelet: clean };
      let status = 'ACTIVE';
      if (!clean) status = 'FAILED'; else if (job && home && new Date(p.ends_at) <= new Date()) status = 'COMPLETED';
      await t.updateTable('reintegration_programs').set({ checklist: JSON.stringify(checklist), status, ...(status === 'COMPLETED' ? { completed_at: new Date() } : {}) } as any).where('id', '=', p.id).execute();
      return status;
    });
  }

  // ---------- ütem ----------
  async tick() {
    const r = await this.prison.tickAll();
    let reint = 0;
    for (const p of await this.db.selectFrom('reintegration_programs').select('id').where('status', '=', 'ACTIVE').limit(500).execute()) if ((await this.evalReintegration(p.id)) !== 'ACTIVE') reint++;
    const missed = Number((await this.db.updateTable('prison_visits').set({ status: 'MISSED' } as any).where('status', '=', 'APPROVED').where('scheduled_at', '<', new Date(Date.now() - 2 * 3600e3)).executeTakeFirst()).numUpdatedRows);
    return { ...r, reintegrationClosed: reint, visitsMissed: missed };
  }

  // ---------- tulajdonos ----------
  async ownerOverview() {
    const q = async (s: any) => (await s.execute(this.db)).rows[0];
    return {
      inmates: await q(sql`SELECT count(*) FILTER (WHERE status='IN_CUSTODY')::int in_custody, count(*) FILTER (WHERE status='PAROLED' AND parole_until > now())::int on_parole, COALESCE(round(avg(conduct) FILTER (WHERE status='IN_CUSTODY')),0)::int avg_conduct,
        count(*) FILTER (WHERE status IN ('RELEASED','PAROLED') AND released_at > now() - interval '7 days')::int released_7d FROM inmates`),
      work: await q(sql`SELECT COALESCE(sum(minutes),0)::int minutes_7d, COALESCE(sum(credit_minutes),0)::int credit_7d FROM prison_work WHERE created_at > now() - interval '7 days'`),
      money: await q(sql`SELECT (SELECT COALESCE(sum(amount),0)::text FROM uw_emissions WHERE source='PRISON_WAGE' AND created_at > now() - interval '7 days') wages_7d,
        (SELECT COALESCE(sum(p.amount),0)::text FROM postings p JOIN journal_entries e ON e.id=p.entry_id WHERE e.type='PRISON_COMMISSARY' AND p.amount > 0 AND e.created_at > now() - interval '7 days') commissary_7d`),
      discipline: await q(sql`SELECT count(*) FILTER (WHERE status='ACTIVE' AND created_at > now() - interval '7 days')::int active_7d, count(*) FILTER (WHERE status='ANNULLED')::int annulled FROM prison_discipline`),
      reintegration: await q(sql`SELECT count(*) FILTER (WHERE status='ACTIVE')::int active, count(*) FILTER (WHERE status='COMPLETED')::int completed, count(*) FILTER (WHERE status='FAILED')::int failed FROM reintegration_programs`),
      catalogs: { jobs: await this.db.selectFrom('prison_jobs').selectAll().orderBy('code').execute(), shop: await this.db.selectFrom('prison_shop_items').selectAll().orderBy('item_code').execute(),
        programs: await this.db.selectFrom('prison_programs').selectAll().orderBy('code').execute(), routine: await this.db.selectFrom('prison_routine').selectAll().orderBy('start_hour').execute() },
    };
  }
  /** tulajdonosi katalógus-módosítás (whitelist mezőkkel, indoklással, auditban) */
  async ownerUpdate(u: AuthUser, kind: 'jobs' | 'shop' | 'programs' | 'routine', code: string, d: any) {
    if (!d.reason || String(d.reason).trim().length < 10) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).');
    const spec: Record<string, { table: string; key: string; fields: Record<string, [number, number] | 'bool' | 'acts'> }> = {
      jobs: { table: 'prison_jobs', key: 'code', fields: { credit_bonus_pct: [-50, 100], wage_per_hour: [0, 100000], skill_xp_per_session: [0, 500], min_conduct: [0, 100], active: 'bool' } },
      shop: { table: 'prison_shop_items', key: 'item_code', fields: { price: [1, 1000000], daily_limit: [1, 50], active: 'bool' } },
      programs: { table: 'prison_programs', key: 'code', fields: { sessions_required: [1, 50], credit_minutes: [0, 10000], conduct_bonus: [0, 50], active: 'bool' } },
      routine: { table: 'prison_routine', key: 'code', fields: { start_hour: [0, 23], end_hour: [1, 24], activities: 'acts' } },
    };
    const sp = spec[kind]; if (!sp) throw bad('BAD_KIND', 'Ismeretlen katalógus.');
    const set: any = {};
    for (const [f, rule] of Object.entries(sp.fields)) {
      const camel = f.replace(/_([a-z])/g, (_, x) => x.toUpperCase()); const v = d[camel] ?? d[f]; if (v === undefined) continue;
      if (rule === 'bool') set[f] = !!v;
      else if (rule === 'acts') { const ok = ['ETKEZES', 'MUNKA', 'PROGRAM', 'EDZES', 'LATOGATAS', 'BOLT', 'PIHENES']; if (!Array.isArray(v) || v.some((x: any) => !ok.includes(x))) throw bad('BAD_VALUE', `Tevékenységek: ${ok.join(', ')}`); set[f] = v; }
      else { const n = Number(v); if (!Number.isInteger(n) || n < rule[0] || n > rule[1]) throw bad('BAD_VALUE', `${f}: ${rule[0]}–${rule[1]}`); set[f] = n; }
    }
    if (!Object.keys(set).length) throw bad('NO_CHANGE', 'Nincs módosítandó mező.');
    const r = await this.db.updateTable(sp.table as any).set(set).where(sp.key as any, '=', String(code).toUpperCase()).executeTakeFirst();
    if (!Number(r.numUpdatedRows)) throw notFound('NOT_FOUND', 'Nincs ilyen elem.');
    await this.k.log(`prison.catalog.${kind}`, u.id, kind, String(code).toUpperCase(), { reason: String(d.reason).trim(), changes: set });
    return { ok: true };
  }
}
