import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { StateCore } from './core';
import { PrisonService } from './prison.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/**
 * NEMESIS Justice Engine – virtuális törvénykönyv (verziózott), bírósági ügyek, tárgyalás, ítélet, fellebbezés, óvadék, végrehajtás.
 * A büntetés mindig az ELKÖVETÉSKOR hatályos törvényverzióhoz kötődik. Ítélet csak a kijelölt bírótól; meghozott ítélet tartalma nem módosítható.
 */
@Injectable()
export class JusticeService {
  constructor(private k: StateCore, private prison: PrisonService) {}
  private get db() { return this.k.db; }

  // ---------- törvénykönyv ----------
  async laws(q: { category?: string; at?: string }) {
    const at = q.at ? new Date(q.at) : new Date();
    const r = await sql<any>`SELECT id::text, code, version, category, title, description, fine_min::text, fine_max::text, jail_min_minutes, jail_max_minutes, license_points, valid_from, valid_to FROM laws
      WHERE valid_from <= ${at} AND (valid_to IS NULL OR valid_to > ${at}) ${q.category ? sql`AND category = ${q.category}` : sql``} ORDER BY category, code`.execute(this.db);
    return { at, items: r.rows };
  }
  async lawHistory(code: string) {
    return { items: (await sql<any>`SELECT l.id::text, l.code, l.version, l.title, l.fine_min::text, l.fine_max::text, l.jail_min_minutes, l.jail_max_minutes, l.license_points, l.valid_from, l.valid_to, l.change_reason, u.username AS changed_by
      FROM laws l LEFT JOIN users u ON u.id = l.created_by WHERE l.code = ${code.toUpperCase()} ORDER BY l.version`.execute(this.db)).rows };
  }
  /** Tulajdonos: új törvényverzió kihirdetése (a régi hatálya lezárul; a korábbi ügyek a régi verzióhoz kötve maradnak). */
  async publishLaw(u: AuthUser, d: { code: string; category: string; title: string; description?: string; fineMin: string; fineMax: string; jailMin: number; jailMax: number; licensePoints: number; reason: string; repeal?: boolean }) {
    const code = d.code.toUpperCase();
    if (!/^[A-Z]{2,8}-\d{1,4}$/.test(code)) throw bad('BAD_CODE', 'A jogszabály kódja pl. NBTK-12.');
    if (BigInt(d.fineMax) < BigInt(d.fineMin) || d.jailMax < d.jailMin) throw bad('BAD_RANGE', 'A felső határ nem lehet kisebb az alsónál.');
    return this.k.tx(async (t) => {
      await this.k.keyLock(t, `law:${code}`);
      const cur = await t.selectFrom('laws').selectAll().where('code', '=', code).where('valid_to', 'is', null).executeTakeFirst();
      const now = new Date();
      if (cur) await t.updateTable('laws').set({ valid_to: now }).where('id', '=', cur.id).execute();
      if (d.repeal) { if (!cur) throw notFound('LAW_NOT_FOUND', 'Nincs hatályos ilyen jogszabály.'); await this.k.audit.log('gov.law.repeal', { actor: u.id, targetType: 'law', targetId: code, data: { reason: d.reason } }, t); return { ok: true, repealed: true }; }
      const version = cur ? cur.version + 1 : ((await t.selectFrom('laws').select((eb: any) => eb.fn.max('version').as('v')).where('code', '=', code).executeTakeFirst())?.v || 0) + 1;
      const r = await t.insertInto('laws').values({ code, version, category: d.category, title: d.title, description: d.description || '', fine_min: d.fineMin, fine_max: d.fineMax, jail_min_minutes: d.jailMin, jail_max_minutes: d.jailMax,
        license_points: d.licensePoints, valid_from: now, created_by: u.id, change_reason: d.reason }).returning('id').executeTakeFirstOrThrow();
      await this.k.audit.log('gov.law.publish', { actor: u.id, targetType: 'law', targetId: `${code}/v${version}`, data: { ...d } }, t);
      return { ok: true, lawId: String(r.id), version };
    });
  }

  // ---------- bírósági ügyek ----------
  /** Vádemelés (ügyész) büntető / szabálysértési ügyben, vagy polgári kereset (bármely állampolgár, felperesként). */
  async file(u: AuthUser, d: { characterId: string; kind: 'CRIMINAL' | 'MISDEMEANOR' | 'CIVIL'; title: string; description?: string; defendant: string; charges?: string[]; offenseAt?: string; claimAmount?: string; policeCaseId?: string; arrestId?: string }) {
    let c: any;
    if (d.kind === 'CIVIL') c = await this.k.myChar(u, d.characterId);
    else c = (await this.k.ic(u, d.characterId, 'court.prosecute', { type: 'PROSECUTION' })).c;
    const def = await this.k.icChar(d.defendant);
    if (def.id === c.id) throw bad('SELF', 'Saját magad ellen nem indíthatsz eljárást.');
    const at = d.offenseAt ? new Date(d.offenseAt) : new Date();
    const laws: any[] = [];
    for (const code of d.charges || []) { const l = await this.k.lawAt(code, at); if ((d.kind === 'CIVIL') !== (l.category === 'CIVIL')) throw bad('WRONG_CATEGORY', `${l.code} nem ${d.kind === 'CIVIL' ? 'polgári' : 'büntető / szabálysértési'} tényállás.`); laws.push(l); }
    if (d.kind !== 'CIVIL' && !laws.length) throw bad('NO_CHARGES', 'Vádemeléshez legalább egy tényállás szükséges.');
    const court = await this.k.instByType('COURT');
    return this.k.tx(async (t) => {
      let pcId: string | null = null, arrestId: string | null = null;
      if (d.policeCaseId) { const pc = await t.selectFrom('police_cases').select(['id']).where('public_id', '=', d.policeCaseId.toUpperCase()).executeTakeFirst(); if (!pc) throw notFound('CASE_NOT_FOUND', 'Nincs ilyen rendőrségi eset.'); pcId = pc.id;
        await t.updateTable('police_cases').set({ status: 'SUBMITTED', updated_at: new Date() }).where('id', '=', pc.id).execute(); }
      if (d.arrestId) { const a = await t.selectFrom('arrests').select(['id', 'character_id']).where('public_id', '=', d.arrestId.toUpperCase()).executeTakeFirst(); if (!a || a.character_id !== def.id) throw bad('BAD_ARREST', 'A letartóztatás nem a vádlotté.'); arrestId = a.id;
        await t.updateTable('arrests').set({ status: 'CHARGED' }).where('id', '=', a.id).where('status', '=', 'IN_CUSTODY').execute(); }
      const pid = await this.k.nextId(t, 'UGY');
      await t.insertInto('court_cases').values({ public_id: pid, kind: d.kind, court_institution_id: court.id, title: d.title.slice(0, 200), description: (d.description || '').slice(0, 5000),
        plaintiff_character_id: d.kind === 'CIVIL' ? c.id : null, defendant_character_id: def.id, prosecutor_character_id: d.kind === 'CIVIL' ? null : c.id, police_case_id: pcId, arrest_id: arrestId,
        charges: JSON.stringify(laws.map((l) => l.id)), claim_amount: d.claimAmount || '0', offense_at: at, created_by_character_id: c.id }).execute();
      return { ok: true, publicId: pid, charges: laws.map((l) => ({ code: l.code, version: l.version })) };
    });
  }
  private async caseRow(t: any, id: string, lock = false) {
    let q = t.selectFrom('court_cases').selectAll().where('public_id', '=', String(id).toUpperCase());
    if (lock) q = q.forUpdate();
    const cc = await q.executeTakeFirst();
    if (!cc) throw notFound('CASE_NOT_FOUND', 'Nincs ilyen bírósági ügy.');
    return cc;
  }
  /** Ügy megtekintése: bírósági dolgozó, ügyész, vagy az ügy résztvevője (vádlott, felperes, védő). */
  async detail(u: AuthUser, cid: string, id: string) {
    const c = await this.k.myChar(u, cid);
    const cc = await this.caseRow(this.db, id);
    const ms = await this.k.memberships(c.id);
    const staff = ms.some((m) => m.inst_type === 'COURT' || (m.inst_type === 'PROSECUTION' && m.permissions.includes('court.prosecute')));
    const party = [cc.defendant_character_id, cc.plaintiff_character_id, cc.defense_character_id].includes(c.id);
    if (!staff && !party) throw forbidden('NO_ACCESS', 'Ehhez az ügyhöz nincs hozzáférésed.');
    const name = async (id2: string | null) => id2 ? StateCore.icView(await this.k.icChar(id2)) : null;
    const laws = (await sql<any>`SELECT id::text, code, version, title, category, fine_min::text, fine_max::text, jail_min_minutes, jail_max_minutes FROM laws WHERE id = ANY(${(cc.charges || []).map(String)}::bigint[])`.execute(this.db)).rows;
    const [hear, verdicts, appeals, bails, enf, ev] = await Promise.all([
      sql<any>`SELECT id, scheduled_at, status, minutes FROM hearings WHERE case_id = ${cc.id} ORDER BY scheduled_at`.execute(this.db),
      sql<any>`SELECT id, public_id, outcome, fine_amount::text, jail_minutes, damages_amount::text, parole_after_minutes, reasoning, status, appeal_deadline, issued_at, final_at FROM verdicts WHERE case_id = ${cc.id} ORDER BY issued_at`.execute(this.db),
      sql<any>`SELECT a.public_id, a.reason, a.status, a.decision_note, a.created_at, v.public_id AS verdict FROM appeals a JOIN verdicts v ON v.id = a.verdict_id WHERE v.case_id = ${cc.id}`.execute(this.db),
      sql<any>`SELECT public_id, amount::text, status, created_at FROM bails WHERE case_id = ${cc.id}`.execute(this.db),
      sql<any>`SELECT e.public_id, e.kind, e.amount::text, e.status, e.note, e.updated_at, f.public_id AS fine, i.public_id AS inmate FROM enforcements e JOIN verdicts v ON v.id = e.verdict_id
        LEFT JOIN fines f ON f.id = e.fine_id LEFT JOIN inmates i ON i.id = e.inmate_id WHERE v.case_id = ${cc.id}`.execute(this.db),
      sql<any>`SELECT e.public_id, e.kind, e.description, e.status FROM court_evidence ce JOIN evidence e ON e.id = ce.evidence_id WHERE ce.case_id = ${cc.id}`.execute(this.db),
    ]);
    return { case: { publicId: cc.public_id, kind: cc.kind, title: cc.title, description: cc.description, status: cc.status, claimAmount: String(cc.claim_amount), offenseAt: cc.offense_at, createdAt: cc.created_at,
        defendant: await name(cc.defendant_character_id), plaintiff: await name(cc.plaintiff_character_id), prosecutor: await name(cc.prosecutor_character_id), defense: await name(cc.defense_character_id), judge: await name(cc.judge_character_id) },
      charges: laws, hearings: hear.rows, verdicts: verdicts.rows.map((v: any) => ({ ...v, id: undefined })), appeals: appeals.rows, bails: bails.rows, enforcements: enf.rows, evidence: ev.rows,
      me: { staff, party, isJudge: cc.judge_character_id === c.id, canJudge: ms.some((m) => m.inst_type === 'COURT' && m.permissions.includes('court.judge')), canClerk: ms.some((m) => m.inst_type === 'COURT' && m.permissions.includes('court.clerk')), canAppealDecide: ms.some((m) => m.permissions.includes('court.appeal')) } };
  }
  async list(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const ms = await this.k.memberships(c.id);
    const staff = ms.some((m) => m.inst_type === 'COURT' || m.inst_type === 'PROSECUTION');
    const r = await sql<any>`SELECT cc.public_id, cc.kind, cc.title, cc.status, cc.created_at, d.public_id AS defendant, d.last_name || ' ' || d.first_name AS defendant_name, j.last_name || ' ' || j.first_name AS judge
      FROM court_cases cc JOIN characters d ON d.id = cc.defendant_character_id LEFT JOIN characters j ON j.id = cc.judge_character_id
      WHERE ${staff ? sql`true` : sql`(cc.defendant_character_id = ${c.id} OR cc.plaintiff_character_id = ${c.id} OR cc.defense_character_id = ${c.id})`} ORDER BY cc.updated_at DESC LIMIT 200`.execute(this.db);
    return { staff, items: r.rows };
  }
  /** Ügyvitel: bíró kijelölése, védő kijelölése, tárgyalás kitűzése, bizonyíték csatolása (bírósági írnok / bíró). */
  async manage(u: AuthUser, id: string, d: { characterId: string; judge?: string; defense?: string; hearingAt?: string; evidenceId?: string; minutes?: string }) {
    const { c } = await this.k.ic(u, d.characterId, 'court.clerk', { type: 'COURT' });
    return this.k.tx(async (t) => {
      const cc = await this.caseRow(t, id, true);
      if (['FINAL', 'DISMISSED'].includes(cc.status)) throw conflict('CLOSED', 'Lezárt ügy.');
      if ([cc.defendant_character_id, cc.plaintiff_character_id].includes(c.id)) throw forbidden('CONFLICT_OF_INTEREST', 'Saját ügyedben nem járhatsz el.');
      const set: any = { updated_at: new Date() };
      if (d.judge) {
        const j = await this.k.icChar(d.judge, t);
        const jm = (await this.k.memberships(j.id, t)).find((m) => m.inst_type === 'COURT' && m.permissions.includes('court.judge'));
        if (!jm) throw bad('NOT_JUDGE', 'A kijelölt személy nem bíró.');
        if ([cc.defendant_character_id, cc.plaintiff_character_id].includes(j.id)) throw bad('CONFLICT_OF_INTEREST', 'Az ügy résztvevője nem lehet a bíró.');
        set.judge_character_id = j.id;
      }
      if (d.defense) { const df = await this.k.icChar(d.defense, t); if (df.id === cc.defendant_character_id) throw bad('BAD_DEFENSE', 'A vádlott nem lehet a saját védője.'); set.defense_character_id = df.id; }
      if (d.hearingAt) { const at = new Date(d.hearingAt); if (isNaN(at.getTime())) throw bad('BAD_TIME', 'Érvénytelen időpont.'); await t.insertInto('hearings').values({ case_id: cc.id, scheduled_at: at }).execute(); if (cc.status === 'FILED') set.status = 'SCHEDULED'; }
      if (d.evidenceId) { const e = await t.selectFrom('evidence').select('id').where('public_id', '=', d.evidenceId.toUpperCase()).executeTakeFirst(); if (!e) throw notFound('EVIDENCE_NOT_FOUND', 'Nincs ilyen bizonyíték.');
        await t.insertInto('court_evidence').values({ case_id: cc.id, evidence_id: e.id }).onConflict((oc: any) => oc.doNothing()).execute();
        await t.updateTable('evidence').set({ status: 'IN_COURT' }).where('id', '=', e.id).where('status', '=', 'IN_STORAGE').execute();
        await t.insertInto('evidence_custody').values({ evidence_id: e.id, action: 'IN_COURT', actor_character_id: c.id, note: `Csatolva: ${cc.public_id}` }).execute(); }
      if (d.minutes) { const h = await t.selectFrom('hearings').select('id').where('case_id', '=', cc.id).where('status', '=', 'SCHEDULED').orderBy('scheduled_at').executeTakeFirst();
        if (!h) throw bad('NO_HEARING', 'Nincs kitűzött tárgyalás.'); await t.updateTable('hearings').set({ status: 'HELD', minutes: d.minutes.slice(0, 10000) }).where('id', '=', h.id).execute(); }
      await t.updateTable('court_cases').set(set).where('id', '=', cc.id).execute();
      await this.k.audit.log('gov.court.manage', { actor: u.id, targetType: 'court_case', targetId: cc.public_id, data: { ...d, characterId: undefined, byCharacter: c.id } }, t);
      return { ok: true };
    });
  }
  /** Óvadék megállapítása (a kijelölt bíró). */
  async setBail(u: AuthUser, id: string, d: { characterId: string; amount: string }) {
    const { c } = await this.k.ic(u, d.characterId, 'court.judge', { type: 'COURT' });
    return this.k.tx(async (t) => {
      const cc = await this.caseRow(t, id, true);
      if (cc.judge_character_id !== c.id) throw forbidden('NOT_ASSIGNED_JUDGE', 'Csak az ügy kijelölt bírája dönthet.');
      if (cc.kind === 'CIVIL') throw bad('CIVIL', 'Polgári ügyben nincs óvadék.');
      if (await t.selectFrom('bails').select('id').where('case_id', '=', cc.id).where('status', 'in', ['SET', 'PAID']).executeTakeFirst()) throw conflict('BAIL_EXISTS', 'Már van óvadék.');
      const pid = await this.k.nextId(t, 'OVA');
      await t.insertInto('bails').values({ public_id: pid, case_id: cc.id, character_id: cc.defendant_character_id, amount: d.amount }).execute();
      return { ok: true, publicId: pid };
    });
  }
  /** Óvadék befizetése (a vádlott vagy bárki más a nevében): az összeg a bíróság számláján letétben, a vádlott szabadlábra kerül. */
  async payBail(u: AuthUser, id: string, d: { characterId: string; payFrom?: 'CASH' | 'CHECKING' }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const b = await t.selectFrom('bails').selectAll().where('public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!b) throw notFound('BAIL_NOT_FOUND', 'Nincs ilyen óvadék.');
      if (b.status === 'PAID') return { ok: true, replayed: true };
      if (b.status !== 'SET') throw conflict('BAD_STATE', 'Az óvadék nem fizethető be.');
      const cc = await t.selectFrom('court_cases').selectAll().where('id', '=', b.case_id).executeTakeFirstOrThrow();
      const court = await this.k.inst(cc.court_institution_id, t);
      const e = await this.k.post({ idempotencyKey: `bail-pay:${b.id}`, type: 'BAIL', reason: `Óvadék – ${b.public_id} (${cc.public_id})`, actorUserId: u.id, actorCharacterId: c.id, metadata: { payer: c.id },
        lines: [{ accountId: await this.k.payAccount(t, c.id, d.payFrom || 'CHECKING'), amount: -BigInt(b.amount) }, { accountId: court.account_id, amount: BigInt(b.amount) }] }, t);
      await t.updateTable('bails').set({ status: 'PAID', paid_entry_id: e.id }).where('id', '=', b.id).execute();
      if (cc.arrest_id) await t.updateTable('arrests').set({ status: 'RELEASED', released_at: new Date(), release_note: `Óvadék ellenében (${b.public_id})` }).where('id', '=', cc.arrest_id).where('status', 'in', ['IN_CUSTODY', 'CHARGED']).execute();
      return { ok: true, entryId: e.id };
    });
  }
  /**
   * Ítélet (csak a kijelölt bíró). A kiszabott bírság és szabadságvesztés a vádpontok (az elkövetéskor hatályos verziók) összesített keretein belül kell legyen.
   * Az ítélet a fellebbezési határidő után jogerős – ekkor indul a végrehajtás.
   */
  async verdict(u: AuthUser, id: string, d: { characterId: string; outcome: 'GUILTY' | 'NOT_GUILTY' | 'LIABLE' | 'NOT_LIABLE' | 'DISMISSED'; fineAmount?: string; jailMinutes?: number; damagesAmount?: string; paroleAfterMinutes?: number; reasoning: string; waiveAppeal?: boolean }) {
    const { c } = await this.k.ic(u, d.characterId, 'court.judge', { type: 'COURT' });
    const res = await this.k.tx(async (t) => {
      const cc = await this.caseRow(t, id, true);
      if (cc.judge_character_id !== c.id) throw forbidden('NOT_ASSIGNED_JUDGE', 'Ítéletet csak az ügy kijelölt bírája hozhat.');
      if (!['FILED', 'SCHEDULED'].includes(cc.status)) throw conflict('BAD_STATE', 'Az ügyben már született ítélet (módosítás csak fellebbezéssel).');
      const civil = cc.kind === 'CIVIL';
      if (civil ? !['LIABLE', 'NOT_LIABLE', 'DISMISSED'].includes(d.outcome) : !['GUILTY', 'NOT_GUILTY', 'DISMISSED'].includes(d.outcome)) throw bad('BAD_OUTCOME', 'Az ügytípushoz nem illő döntés.');
      const laws = (await sql<any>`SELECT * FROM laws WHERE id = ANY(${(cc.charges || []).map(String)}::bigint[])`.execute(t)).rows;
      let fine = 0n, jail = 0, damages = 0n;
      if (d.outcome === 'GUILTY') {
        fine = BigInt(d.fineAmount || '0'); jail = d.jailMinutes || 0;
        const fMin = laws.reduce((s: bigint, l: any) => s + BigInt(l.fine_min), 0n), fMax = laws.reduce((s: bigint, l: any) => s + BigInt(l.fine_max), 0n);
        const jMin = laws.reduce((s: number, l: any) => s + l.jail_min_minutes, 0), jMax = laws.reduce((s: number, l: any) => s + l.jail_max_minutes, 0);
        if (fine < fMin || fine > fMax) throw bad('FINE_RANGE', `A bírság a vádpontok alapján ${fMin}–${fMax} NFt lehet (az elkövetéskor hatályos verziók szerint).`);
        if (jail < jMin || jail > jMax) throw bad('JAIL_RANGE', `A szabadságvesztés ${jMin}–${jMax} perc lehet.`);
        if (d.paroleAfterMinutes != null && (d.paroleAfterMinutes < 0 || d.paroleAfterMinutes > jail)) throw bad('BAD_PAROLE', 'A feltételes szabadlábra helyezés ideje 0 és a büntetés között lehet.');
      }
      if (d.outcome === 'LIABLE') { damages = BigInt(d.damagesAmount || '0'); if (damages <= 0n || damages > BigInt(cc.claim_amount || 0)) throw bad('DAMAGES_RANGE', `A kártérítés 1 és a keresetben kért ${cc.claim_amount} NFt között lehet.`); }
      const pid = await this.k.nextId(t, 'ITE');
      const window = await this.k.int('appeal_window_minutes');
      const deadline = new Date(Date.now() + (d.waiveAppeal ? 0 : window * 60000));
      const v = await t.insertInto('verdicts').values({ public_id: pid, case_id: cc.id, judge_character_id: c.id, outcome: d.outcome, fine_amount: fine.toString(), jail_minutes: jail, damages_amount: damages.toString(),
        parole_after_minutes: d.paroleAfterMinutes ?? null, reasoning: d.reasoning.slice(0, 10000), laws: JSON.stringify(laws.map((l: any) => ({ id: String(l.id), code: l.code, version: l.version }))), appeal_deadline: deadline }).returning('id').executeTakeFirstOrThrow();
      await t.updateTable('court_cases').set({ status: d.outcome === 'DISMISSED' ? 'DISMISSED' : 'JUDGED', updated_at: new Date() }).where('id', '=', cc.id).execute();
      if (!d.waiveAppeal) await t.insertInto('scheduled_events').values({ kind: 'VERDICT_FINAL', run_at: deadline, payload: JSON.stringify({ verdictId: v.id }), idem_key: `verdict-final:${v.id}` }).execute();
      await this.k.audit.log('gov.court.verdict', { actor: u.id, targetType: 'verdict', targetId: pid, data: { case: cc.public_id, outcome: d.outcome, fine, jail, damages, byCharacter: c.id } }, t);
      return { ok: true, publicId: pid, verdictId: v.id, appealDeadline: deadline, immediate: !!d.waiveAppeal };
    });
    if (res.immediate) await this.finalize(res.verdictId);
    return res;
  }
  /** Fellebbezés (vádlott, felperes, védő vagy ügyész) a határidőn belül. */
  async appeal(u: AuthUser, verdictId: string, d: { characterId: string; reason: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const v = await t.selectFrom('verdicts').selectAll().where('public_id', '=', verdictId.toUpperCase()).forUpdate().executeTakeFirst();
      if (!v) throw notFound('VERDICT_NOT_FOUND', 'Nincs ilyen ítélet.');
      const cc = await t.selectFrom('court_cases').selectAll().where('id', '=', v.case_id).forUpdate().executeTakeFirstOrThrow();
      if (![cc.defendant_character_id, cc.plaintiff_character_id, cc.defense_character_id, cc.prosecutor_character_id].includes(c.id)) throw forbidden('NOT_PARTY', 'Csak az ügy résztvevője fellebbezhet.');
      if (v.status !== 'ISSUED') throw conflict('BAD_STATE', 'Az ítélet ellen már nem lehet fellebbezni.');
      if (new Date(v.appeal_deadline) < new Date()) throw conflict('DEADLINE', 'A fellebbezési határidő lejárt.');
      const pid = await this.k.nextId(t, 'FLB');
      await t.insertInto('appeals').values({ public_id: pid, verdict_id: v.id, appellant_character_id: c.id, reason: d.reason.slice(0, 5000) }).execute();
      await t.updateTable('verdicts').set({ status: 'APPEALED' }).where('id', '=', v.id).execute();
      await t.updateTable('court_cases').set({ status: 'APPEALED', updated_at: new Date() }).where('id', '=', cc.id).execute();
      return { ok: true, publicId: pid };
    });
  }
  /** Fellebbezés elbírálása (court.appeal; nem az ítéletet hozó bíró). Elfogadáskor az ítélet hatályát veszti, az ügy újratárgyalásra kerül. */
  async decideAppeal(u: AuthUser, id: string, d: { characterId: string; accept: boolean; note: string }) {
    const { c } = await this.k.ic(u, d.characterId, 'court.appeal', { type: 'COURT' });
    const r = await this.k.tx(async (t) => {
      const a = await t.selectFrom('appeals').selectAll().where('public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!a || a.status !== 'FILED') throw notFound('APPEAL_NOT_FOUND', 'Nincs ilyen függő fellebbezés.');
      const v = await t.selectFrom('verdicts').selectAll().where('id', '=', a.verdict_id).forUpdate().executeTakeFirstOrThrow();
      if (v.judge_character_id === c.id) throw forbidden('SAME_JUDGE', 'Az ítéletet hozó bíró nem bírálhatja el a fellebbezést.');
      await t.updateTable('appeals').set({ status: d.accept ? 'ACCEPTED' : 'REJECTED', decided_by_character_id: c.id, decision_note: d.note.slice(0, 2000), decided_at: new Date() }).where('id', '=', a.id).execute();
      if (d.accept) {
        await t.updateTable('verdicts').set({ status: 'OVERTURNED' }).where('id', '=', v.id).execute();
        await t.updateTable('court_cases').set({ status: 'SCHEDULED', judge_character_id: null, updated_at: new Date() }).where('id', '=', v.case_id).execute();
      } else await t.updateTable('verdicts').set({ status: 'ISSUED' }).where('id', '=', v.id).execute();
      await this.k.audit.log('gov.court.appeal', { actor: u.id, targetType: 'appeal', targetId: a.public_id, data: { accept: d.accept, byCharacter: c.id } }, t);
      return { accept: d.accept, verdictId: v.id };
    });
    if (!r.accept) await this.finalize(r.verdictId, true);
    return { ok: true };
  }
  /**
   * Jogerőre emelkedés és végrehajtás indítása (ütemezett esemény a fellebbezési határidőkor, vagy fellebbezés elutasításakor).
   * Idempotens: egy ítélet egyszer emelkedik jogerőre; végrehajtásonként egy sor (verdict + fajta egyedi).
   */
  async finalize(verdictId: string, force = false) {
    return this.k.tx(async (t) => {
      const v = await t.selectFrom('verdicts').selectAll().where('id', '=', verdictId).forUpdate().executeTakeFirst();
      if (!v) return { skipped: 'missing' };
      if (v.status === 'FINAL') return { skipped: 'already-final' };
      if (v.status !== 'ISSUED') return { skipped: v.status };
      if (!force && new Date(v.appeal_deadline) > new Date()) return { skipped: 'deadline-not-reached' };
      const cc = await t.selectFrom('court_cases').selectAll().where('id', '=', v.case_id).forUpdate().executeTakeFirstOrThrow();
      await t.updateTable('verdicts').set({ status: 'FINAL', final_at: new Date() }).where('id', '=', v.id).execute();
      await t.updateTable('court_cases').set({ status: v.outcome === 'DISMISSED' ? 'DISMISSED' : 'FINAL', updated_at: new Date() }).where('id', '=', cc.id).execute();
      const court = await this.k.inst(cc.court_institution_id, t);
      const laws = v.laws || [];
      const out: any = { final: true };
      if (v.outcome === 'GUILTY') {
        for (const l of laws) {
          const law = await this.k.lawById(l.id, t);
          await t.insertInto('criminal_records').values({ character_id: cc.defendant_character_id, offense: `${law.code} – ${law.title}`, sentence: `${v.public_id}: ${v.jail_minutes ? v.jail_minutes + ' perc szabadságvesztés' : ''}${v.jail_minutes && Number(v.fine_amount) ? ', ' : ''}${Number(v.fine_amount) ? v.fine_amount + ' NFt' : ''}`.slice(0, 200),
            fine_nft: '0', issued_by_character: v.judge_character_id, law_id: law.id, verdict_id: v.id, kind: cc.kind === 'MISDEMEANOR' ? 'MISDEMEANOR' : 'CONVICTION' }).execute();
        }
        if (BigInt(v.fine_amount) > 0n) {
          const fpid = await this.k.nextId(t, 'BIR');
          const f = await t.insertInto('fines').values({ public_id: fpid, character_id: cc.defendant_character_id, institution_id: court.id, officer_character_id: v.judge_character_id, law_id: laws[0].id, offense_at: cc.offense_at || cc.created_at,
            amount: String(v.fine_amount), reason: `Bírósági ítélet: ${v.public_id}`, verdict_id: v.id, due_at: new Date(Date.now() + (await this.k.int('fine_due_days')) * 86400000) }).returning('id').executeTakeFirstOrThrow();
          await t.insertInto('enforcements').values({ public_id: await this.k.nextId(t, 'VEG'), verdict_id: v.id, kind: 'FINE', amount: String(v.fine_amount), status: 'IN_PROGRESS', fine_id: f.id, note: `Bírság kiszabva: ${fpid}` }).onConflict((oc: any) => oc.doNothing()).execute();
          out.fine = fpid;
        }
        if (v.jail_minutes > 0) {
          const inm = await this.prison.admit(t, { charId: cc.defendant_character_id, verdictId: v.id, arrestId: cc.arrest_id, minutes: v.jail_minutes, paroleAfter: v.parole_after_minutes });
          await t.insertInto('enforcements').values({ public_id: await this.k.nextId(t, 'VEG'), verdict_id: v.id, kind: 'JAIL', amount: '0', status: 'IN_PROGRESS', inmate_id: inm.id, note: `Befogadva: ${inm.publicId}` }).onConflict((oc: any) => oc.doNothing()).execute();
          if (cc.arrest_id) await t.updateTable('arrests').set({ status: 'TRANSFERRED' }).where('id', '=', cc.arrest_id).execute();
          out.inmate = inm.publicId;
        } else if (cc.arrest_id) await t.updateTable('arrests').set({ status: 'RELEASED', released_at: new Date(), release_note: `Jogerős ítélet (${v.public_id}) – szabadságvesztés nélkül` }).where('id', '=', cc.arrest_id).where('status', 'in', ['IN_CUSTODY', 'CHARGED']).execute();
      } else if (cc.arrest_id) await t.updateTable('arrests').set({ status: 'RELEASED', released_at: new Date(), release_note: `Jogerős ítélet (${v.public_id})` }).where('id', '=', cc.arrest_id).where('status', 'in', ['IN_CUSTODY', 'CHARGED']).execute();
      if (v.outcome === 'LIABLE' && BigInt(v.damages_amount) > 0n) {
        const pid = await this.k.nextId(t, 'VEG');
        await t.insertInto('enforcements').values({ public_id: pid, verdict_id: v.id, kind: 'DAMAGES', amount: String(v.damages_amount), status: 'PENDING' }).onConflict((oc: any) => oc.doNothing()).execute();
        out.damages = pid;
      }
      // óvadék: jogerős döntéskor visszajár annak, aki befizette
      const bail = await t.selectFrom('bails').selectAll().where('case_id', '=', cc.id).where('status', '=', 'PAID').forUpdate().executeTakeFirst();
      if (bail) {
        const paid = await t.selectFrom('journal_entries').select('metadata').where('id', '=', bail.paid_entry_id).executeTakeFirst();
        const payer = paid?.metadata?.payer || bail.character_id;
        const e = await this.k.post({ idempotencyKey: `bail-refund:${bail.id}`, type: 'BAIL_REFUND', reason: `Óvadék visszafizetése – ${bail.public_id}`, lines: [{ accountId: court.account_id, amount: -BigInt(bail.amount) }, { accountId: (await this.k.charAccount(t, payer, 'CHECKING')).id, amount: BigInt(bail.amount) }] }, t);
        await t.updateTable('bails').set({ status: 'RETURNED', closed_entry_id: e.id }).where('id', '=', bail.id).execute();
      }
      return out;
    }).then(async (out: any) => { if (out?.damages) await this.enforceDamages(out.damages).catch(() => null); return out; });
  }
  /** Kártérítés végrehajtása: alperes → felperes (fedezethiánynál a végrehajtás függőben marad, újrapróbálható). */
  async enforceDamages(enfPublicId: string, actor?: AuthUser, cid?: string) {
    if (actor) await this.k.ic(actor, cid!, 'court.clerk', { type: 'COURT' });
    return this.k.tx(async (t) => {
      const e = await t.selectFrom('enforcements').selectAll().where('public_id', '=', enfPublicId.toUpperCase()).forUpdate().executeTakeFirst();
      if (!e || e.kind !== 'DAMAGES') throw notFound('NOT_FOUND', 'Nincs ilyen kártérítési végrehajtás.');
      if (e.status === 'COMPLETED') return { ok: true, replayed: true };
      const v = await t.selectFrom('verdicts').selectAll().where('id', '=', e.verdict_id).executeTakeFirstOrThrow();
      const cc = await t.selectFrom('court_cases').selectAll().where('id', '=', v.case_id).executeTakeFirstOrThrow();
      const from = await this.k.charAccount(t, cc.defendant_character_id, 'CHECKING');
      // fedezet-ellenőrzés a könyvelés ELŐTT (egy elbukott könyvelés a teljes tranzakciót érvénytelenítené)
      const bal = BigInt((await sql<any>`SELECT balance FROM ledger_accounts WHERE id = ${from.id} FOR UPDATE`.execute(t)).rows[0].balance);
      if (bal < BigInt(e.amount)) {
        await t.updateTable('enforcements').set({ status: 'IN_PROGRESS', note: 'Fedezethiány – a végrehajtás folyamatban, újrapróbálható', updated_at: new Date() }).where('id', '=', e.id).execute();
        return { ok: false, status: 'IN_PROGRESS' };
      }
      const en = await this.k.post({ idempotencyKey: `damages:${e.id}`, type: 'DAMAGES', reason: `Kártérítés végrehajtása – ${e.public_id} (${cc.public_id})`,
        lines: [{ accountId: from.id, amount: -BigInt(e.amount) }, { accountId: (await this.k.charAccount(t, cc.plaintiff_character_id, 'CHECKING')).id, amount: BigInt(e.amount) }] }, t);
      await t.updateTable('enforcements').set({ status: 'COMPLETED', entry_id: en.id, note: 'Teljesítve', updated_at: new Date() }).where('id', '=', e.id).execute();
      return { ok: true, status: 'COMPLETED' };
    });
  }
}
