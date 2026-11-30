/**
 * CORE 8.0 – különleges műveleti egység (fiktív RP-események, valós taktikai tartalom nélkül), belső ellenőrzés,
 * MDT 2.0 vezérlőpult, tulajdonosi (OOC) rendőrségi konfiguráció és statisztika. Az OOC adminjog nem ad IC rendőri hozzáférést.
 */
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { PoliceCore } from './police.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

const PHASES = ['RIASZTAS', 'KORULZARAS', 'TARGYALAS', 'MEGOLDAS', 'LEZARVA'];

@Injectable()
export class CommandService {
  constructor(private p: PoliceCore) {}
  private get db() { return this.p.db; }

  // ---------- különleges egység ----------
  async incidents(u: AuthUser, cid: string) {
    await this.p.officer(u, cid, 'police.special', { module: 'police.special', unitKinds: ['KULONLEGES'] });
    return { items: (await sql<any>`SELECT s.public_id, s.kind, s.title, s.phase, s.created_at, s.closed_at, c.last_name || ' ' || c.first_name AS commander, dc.public_id AS call,
      (SELECT json_agg(callsign) FROM dispatch_units WHERE id = ANY(s.units)) AS units FROM special_incidents s JOIN characters c ON c.id = s.commander_character_id LEFT JOIN dispatch_calls dc ON dc.id = s.call_id ORDER BY s.id DESC LIMIT 100`.execute(this.db)).rows };
  }
  async incidentOpen(u: AuthUser, d: { characterId: string; kind: string; title: string; call?: string; caseId?: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.special.command', { module: 'police.special', unitKinds: ['KULONLEGES'] });
    this.p.assert(['TUSZHELYZET', 'BARRIKAD', 'MAGAS_KOCKAZATU_ELFOGAS', 'KULONLEGES_BIZTOSITAS'].includes(String(d.kind)), 'BAD_KIND', 'Típus: TUSZHELYZET, BARRIKAD, MAGAS_KOCKAZATU_ELFOGAS, KULONLEGES_BIZTOSITAS.');
    return this.p.tx(async (t) => {
      const call = d.call ? await t.selectFrom('dispatch_calls').select('id').where('public_id', '=', String(d.call).toUpperCase()).executeTakeFirst() : null;
      const pc = d.caseId ? await this.p.caseByRef(t, d.caseId) : null;
      const pid = await this.p.nextId('TEK', t);
      const r = await t.insertInto('special_incidents').values({ public_id: pid, kind: d.kind, call_id: call?.id || null, case_id: pc?.id || null, commander_character_id: o.c.id, title: String(d.title).slice(0, 200) }).returning('id').executeTakeFirstOrThrow();
      await t.insertInto('special_incident_log').values({ incident_id: r.id, kind: 'FAZIS', text: 'Riasztás – a művelet megnyitva', actor_character_id: o.c.id }).execute();
      return { ok: true, id: pid };
    });
  }
  private async incident(t: any, id: string) {
    const s = await t.selectFrom('special_incidents').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
    if (!s) throw notFound('NOT_FOUND', 'Nincs ilyen különleges művelet.'); if (s.closed_at) throw conflict('CLOSED', 'A művelet lezárult.'); return s;
  }
  async incidentLog(u: AuthUser, id: string, d: { characterId: string; kind: string; text: string; phase?: string; unit?: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.special', { unitKinds: ['KULONLEGES'], module: 'police.special' });
    this.p.assert(d.text && d.text.trim().length >= 3, 'TEXT_REQUIRED', 'Szöveg kötelező.');
    return this.p.tx(async (t) => {
      const s = await this.incident(t, id);
      const kind = String(d.kind).toUpperCase();
      if (kind === 'FAZIS' || kind === 'PARANCS') { if (s.commander_character_id !== o.c.id) throw forbidden('COMMANDER_ONLY', 'Fázist és parancsot a műveletvezető ad.'); }
      if (kind === 'FAZIS') {
        const ph = String(d.phase).toUpperCase(); this.p.assert(PHASES.includes(ph) && ph !== 'LEZARVA', 'BAD_PHASE', 'Fázis: KORULZARAS, TARGYALAS, MEGOLDAS (lezárás külön).');
        if (PHASES.indexOf(ph) < PHASES.indexOf(s.phase)) throw conflict('BACKWARDS', 'A fázis nem léphet vissza.');
        await t.updateTable('special_incidents').set({ phase: ph }).where('id', '=', s.id).execute();
      }
      if (d.unit) {
        const un = await t.selectFrom('dispatch_units').select(['id', 'unit_kind']).where('callsign', '=', String(d.unit).toUpperCase()).where('disbanded_at', 'is', null).executeTakeFirst();
        if (!un) throw notFound('UNIT_NOT_FOUND', 'Nincs ilyen egység.');
        await t.updateTable('special_incidents').set({ units: sql`array_append(array_remove(units, ${un.id}::uuid), ${un.id}::uuid)` }).where('id', '=', s.id).execute();
      }
      if (!['FAZIS', 'TARGYALAS', 'PARANCS', 'MEGJEGYZES'].includes(kind)) throw bad('BAD_KIND', 'Bejegyzés: FAZIS, TARGYALAS, PARANCS, MEGJEGYZES.');
      await t.insertInto('special_incident_log').values({ incident_id: s.id, kind, text: d.text.trim().slice(0, 2000), actor_character_id: o.c.id }).execute();
      return { ok: true };
    });
  }
  async incidentClose(u: AuthUser, id: string, d: { characterId: string; report: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.special.command', { unitKinds: ['KULONLEGES'], module: 'police.special' });
    this.p.assert(d.report && d.report.trim().length >= 20, 'REPORT_REQUIRED', 'Műveleti jelentés kötelező (min. 20 karakter).');
    return this.p.tx(async (t) => {
      const s = await this.incident(t, id);
      if (s.commander_character_id !== o.c.id) throw forbidden('COMMANDER_ONLY', 'A műveletet a vezetője zárja le.');
      await t.insertInto('special_incident_log').values({ incident_id: s.id, kind: 'JELENTES', text: d.report.trim().slice(0, 5000), actor_character_id: o.c.id }).execute();
      await t.updateTable('special_incidents').set({ phase: 'LEZARVA', closed_at: new Date() }).where('id', '=', s.id).execute();
      await this.p.timeline(t, s.case_id, 'KULONLEGES', `Különleges művelet lezárva: ${s.public_id}`, s.public_id, o.c.id);
      return { ok: true };
    });
  }
  async incidentDetail(u: AuthUser, id: string, cid: string) {
    await this.p.officer(u, cid, 'police.special', { unitKinds: ['KULONLEGES'], module: 'police.special' });
    const s = await this.db.selectFrom('special_incidents').selectAll().where('public_id', '=', String(id).toUpperCase()).executeTakeFirst(); if (!s) throw notFound('NOT_FOUND', 'Nincs ilyen művelet.');
    return { incident: { ...s, id: undefined }, log: (await sql<any>`SELECT l.kind, l.text, l.created_at, c.last_name || ' ' || c.first_name AS actor FROM special_incident_log l JOIN characters c ON c.id = l.actor_character_id WHERE l.incident_id = ${s.id} ORDER BY l.id`.execute(this.db)).rows };
  }

  // ---------- belső ellenőrzés ----------
  /** panasz rendőr ellen – bármely karakter (IC) tehet; a panaszos nem látja a vizsgálat belső anyagát */
  async complain(u: AuthUser, d: { characterId: string; officer: string; description: string }) {
    const c = await this.p.k.myChar(u, d.characterId);
    this.p.assert(d.description && d.description.trim().length >= 20, 'TEXT_REQUIRED', 'A panasz leírása legalább 20 karakter.');
    const off = await this.db.selectFrom('institution_members as m').innerJoin('institutions as i', 'i.id', 'm.institution_id').innerJoin('characters as c', 'c.id', 'm.character_id').select(['c.id'])
      .where('i.type', '=', 'POLICE').where('m.status', '=', 'ACTIVE').where((eb: any) => eb.or([eb('c.public_id', '=', String(d.officer).toUpperCase()), eb('m.badge_no', '=', String(d.officer).toUpperCase())])).executeTakeFirst();
    if (!off) throw notFound('OFFICER_NOT_FOUND', 'Nincs ilyen rendőr (azonosító vagy jelvényszám).');
    if (off.id === c.id) throw bad('SELF', 'Saját magad ellen nem tehetsz panaszt.');
    const recent = Number((await sql<any>`SELECT count(*)::int n FROM ia_cases WHERE complainant_character_id = ${c.id} AND created_at > now() - interval '1 day'`.execute(this.db)).rows[0].n);
    if (recent >= 3) throw conflict('TOO_MANY', 'Naponta legfeljebb 3 panasz tehető.');
    const pid = await this.p.nextId('BEL');
    await this.db.insertInto('ia_cases').values({ public_id: pid, officer_character_id: off.id, complainant_character_id: c.id, source: 'PANASZ', description: d.description.trim().slice(0, 2000) }).execute();
    return { ok: true, id: pid };
  }
  async iaCases(u: AuthUser, cid: string) {
    const o = await this.p.officer(u, cid, 'police.ia', { module: 'police.ia', unitKinds: ['BELSO_ELLENORZES'] });
    return { items: (await sql<any>`SELECT x.public_id, x.source, x.status, x.description, x.created_at, x.closed_at, off.public_id AS officer, off.last_name || ' ' || off.first_name AS officer_name, inv.last_name || ' ' || inv.first_name AS investigator
      FROM ia_cases x JOIN characters off ON off.id = x.officer_character_id LEFT JOIN characters inv ON inv.id = x.investigator_character_id WHERE x.officer_character_id <> ${o.c.id} ORDER BY (x.status IN ('LEZARVA','ALAPTALAN','MEGALAPOZOTT')), x.id DESC LIMIT 200`.execute(this.db)).rows };
  }
  private async iaCase(t: any, o: any, id: string) {
    const x = await t.selectFrom('ia_cases').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
    if (!x) throw notFound('NOT_FOUND', 'Nincs ilyen belső ellenőrzési ügy.');
    if (x.officer_character_id === o.c.id) throw forbidden('CONFLICT_OF_INTEREST', 'Saját ügyedet nem vizsgálhatod.');
    return x;
  }
  async iaTake(u: AuthUser, id: string, d: { characterId: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.ia', { unitKinds: ['BELSO_ELLENORZES'], module: 'police.ia' });
    return this.p.tx(async (t) => {
      const x = await this.iaCase(t, o, id);
      if (x.status !== 'BEJELENTVE') throw conflict('BAD_STATE', 'Az ügy már vizsgálat alatt vagy lezárva.');
      await t.updateTable('ia_cases').set({ status: 'VIZSGALAT', investigator_character_id: o.c.id }).where('id', '=', x.id).execute();
      await t.insertInto('ia_case_log').values({ ia_case_id: x.id, kind: 'VIZSGALAT', text: 'Vizsgálat megkezdve', actor_character_id: o.c.id }).execute();
      return { ok: true };
    });
  }
  /** a vizsgált rendőr szolgálati tevékenysége: lekérdezési napló, intézkedések, lefoglalások, bírságok (csak belső ellenőrnek, naplózva) */
  async iaActivity(u: AuthUser, id: string, cid: string) {
    const o = await this.p.officer(u, cid, 'police.ia', { unitKinds: ['BELSO_ELLENORZES'], module: 'police.ia' });
    return this.p.tx(async (t) => {
      const x = await this.iaCase(t, o, id);
      if (x.investigator_character_id !== o.c.id) throw forbidden('NOT_INVESTIGATOR', 'Csak az ügy vizsgálója láthatja.');
      await t.insertInto('ia_case_log').values({ ia_case_id: x.id, kind: 'BETEKINTES', text: 'Szolgálati tevékenység megtekintve', actor_character_id: o.c.id }).execute();
      const q = (s: any) => s.execute(t).then((r: any) => r.rows);
      return {
        queries: await q(sql`SELECT kind, query, result_count, created_at FROM police_query_log WHERE character_id = ${x.officer_character_id} ORDER BY id DESC LIMIT 200`),
        actions: await q(sql`SELECT public_id, state, legal_basis_kind, legal_basis, created_at, closed_at FROM police_actions WHERE officer_character_id = ${x.officer_character_id} ORDER BY id DESC LIMIT 100`),
        seizures: await q(sql`SELECT public_id, item_code, quantity, status, reason, created_at FROM police_seizures WHERE officer_character_id = ${x.officer_character_id} ORDER BY id DESC LIMIT 100`),
        fines: await q(sql`SELECT public_id, amount::text, status, reason, created_at FROM fines WHERE officer_character_id = ${x.officer_character_id} ORDER BY created_at DESC LIMIT 100`),
        log: await q(sql`SELECT kind, text, created_at FROM ia_case_log WHERE ia_case_id = ${x.id} ORDER BY id`),
      };
    });
  }
  async iaFinding(u: AuthUser, id: string, d: { characterId: string; status: 'MEGALAPOZOTT' | 'ALAPTALAN' | 'LEZARVA'; finding: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.ia', { unitKinds: ['BELSO_ELLENORZES'], module: 'police.ia' });
    this.p.assert(['MEGALAPOZOTT', 'ALAPTALAN', 'LEZARVA'].includes(d.status), 'BAD_STATUS', 'Megállapítás: MEGALAPOZOTT, ALAPTALAN, LEZARVA.');
    this.p.assert(d.finding && d.finding.trim().length >= 20, 'TEXT_REQUIRED', 'A megállapítás legalább 20 karakter.');
    return this.p.tx(async (t) => {
      const x = await this.iaCase(t, o, id);
      if (x.status !== 'VIZSGALAT' || x.investigator_character_id !== o.c.id) throw conflict('BAD_STATE', 'Csak a saját, vizsgálat alatti ügyedet zárhatod le.');
      await t.updateTable('ia_cases').set({ status: d.status, finding: d.finding.trim().slice(0, 3000), closed_at: new Date() }).where('id', '=', x.id).execute();
      await t.insertInto('ia_case_log').values({ ia_case_id: x.id, kind: 'MEGALLAPITAS', text: `${d.status}: ${d.finding.trim().slice(0, 500)}`, actor_character_id: o.c.id }).execute();
      if (x.complainant_character_id) await this.p.k.notifyChar(x.complainant_character_id, { kind: 'IA_RESULT', title: `Panaszod (${x.public_id}) kivizsgálása lezárult: ${d.status === 'MEGALAPOZOTT' ? 'megalapozott' : d.status === 'ALAPTALAN' ? 'alaptalan' : 'lezárva'}` });
      return { ok: true };
    });
  }

  // ---------- MDT 2.0 vezérlőpult ----------
  async dashboard(u: AuthUser, cid: string) {
    const o = await this.p.officer(u, cid, 'police.mdt', { module: 'police.mdt' });
    return {
      officer: { name: `${o.c.last_name} ${o.c.first_name}`, rank: o.m.rank_name, units: o.units.map((x: any) => ({ code: x.code, name: x.name, kind: x.kind, position: x.position })), permissions: [...o.perms].sort() },
      // egyetlen lekérdezés (12 külön kör helyett) – terhelés alatt ez a vezérlőpult fő költsége
      counts: await (async () => { const r = (await sql<any>`SELECT
        (SELECT count(*)::int FROM dispatch_units WHERE institution_id = ${o.m.institution_id} AND disbanded_at IS NULL AND status <> 'OFFLINE') AS "activeUnits",
        (SELECT count(*)::int FROM duty_sessions WHERE institution_id = ${o.m.institution_id} AND ended_at IS NULL) AS "onDuty",
        (SELECT count(*)::int FROM dispatch_calls WHERE service = 'POLICE' AND status NOT IN ('CLOSED','CANCELLED')) AS "openCalls",
        (SELECT count(*)::int FROM dispatch_backup_requests b JOIN dispatch_units u ON u.id = b.unit_id WHERE b.status = 'OPEN' AND u.institution_id = ${o.m.institution_id}) AS "openBackup",
        (SELECT count(*)::int FROM police_actions WHERE institution_id = ${o.m.institution_id} AND closed_at IS NULL) AS "openActions",
        (SELECT count(*)::int FROM police_actions WHERE institution_id = ${o.m.institution_id} AND state IN ('ORIZETBEN','KIHALLGATVA') AND closed_at IS NULL) AS "inCustody",
        (SELECT count(*)::int FROM police_cases WHERE institution_id = ${o.m.institution_id} AND status IN ('OPEN','INVESTIGATING')) AS "openCases",
        (SELECT count(*)::int FROM warrants WHERE status = 'ACTIVE') AS "activeWarrants",
        (SELECT count(*)::int FROM bolos WHERE status = 'ACTIVE') AS "activeBolos",
        (SELECT count(*)::int FROM vehicle_impounds WHERE status = 'IMPOUNDED') AS "impounded",
        (SELECT count(*)::int FROM traffic_speed_events WHERE status = 'NEW') AS "newSpeedEvents",
        (SELECT count(*)::int FROM inmates WHERE status = 'IN_CUSTODY') AS "inmates"`.execute(this.db)).rows[0];
        return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Number(v)])); })(),
    };
  }
  /** a rendőr saját korábbi szolgálati eseményei (MDT „Bírságok”, „Lefoglalások”, „Fogvatartottak” lista) */
  async lists(u: AuthUser, cid: string, kind: string) {
    const o = await this.p.officer(u, cid, 'police.mdt', { module: 'police.mdt' });
    const q = (s: any) => s.execute(this.db).then((r: any) => ({ items: r.rows }));
    if (kind === 'fines') return q(sql`SELECT f.public_id, f.amount::text, f.status, f.reason, f.created_at, c.public_id AS person, c.last_name || ' ' || c.first_name AS name, l.code AS law FROM fines f JOIN characters c ON c.id = f.character_id LEFT JOIN laws l ON l.id = f.law_id WHERE f.institution_id = ${o.m.institution_id} ORDER BY f.created_at DESC LIMIT 200`);
    if (kind === 'seizures') return q(sql`SELECT s.public_id, s.item_code, s.quantity, s.status, s.reason, s.created_at, a.public_id AS action FROM police_seizures s JOIN police_actions a ON a.id = s.action_id WHERE a.institution_id = ${o.m.institution_id} ORDER BY s.id DESC LIMIT 200`);
    if (kind === 'inmates') return q(sql`SELECT i.public_id, i.status, i.sentence_minutes, i.served_minutes, i.admitted_at, c.public_id AS person, c.last_name || ' ' || c.first_name AS name FROM inmates i JOIN characters c ON c.id = i.character_id WHERE i.status = 'IN_CUSTODY' ORDER BY i.admitted_at DESC LIMIT 200`);
    if (kind === 'interrogations') return q(sql`SELECT k.public_id, k.lawyer_present, k.waived_lawyer, left(k.summary, 200) AS summary, k.created_at, a.public_id AS action FROM police_interrogations k JOIN police_actions a ON a.id = k.action_id WHERE a.institution_id = ${o.m.institution_id} ORDER BY k.id DESC LIMIT 200`);
    if (kind === 'reports') return q(sql`SELECT r.public_id, r.text, r.stats, r.created_at, c.last_name || ' ' || c.first_name AS officer FROM police_shift_reports r JOIN characters c ON c.id = r.character_id ORDER BY r.id DESC LIMIT 100`);
    throw bad('BAD_LIST', 'Lista: fines, seizures, inmates, interrogations, reports.');
  }

  // ---------- Owner Control Center (OOC) ----------
  async ownerOverview() {
    const q = async (s: any) => (await s.execute(this.db)).rows;
    return {
      units: await q(sql`SELECT pu.code, pu.name, pu.kind, pu.district, pu.max_members, pu.active, pu.permissions, (SELECT count(*)::int FROM police_assignments a WHERE a.unit_id = pu.id AND a.status = 'ACTIVE') AS members FROM police_units pu ORDER BY pu.kind, pu.code`),
      ranks: await q(sql`SELECT r.code, r.name, r.level, r.salary_hourly, r.permissions, r.active, (SELECT count(*)::int FROM institution_members m WHERE m.rank_id = r.id AND m.status = 'ACTIVE') AS members, q.required_trainings, q.min_days_in_rank, q.min_avg_review
        FROM institution_ranks r JOIN institutions i ON i.id = r.institution_id LEFT JOIN police_rank_requirements q ON q.rank_code = r.code WHERE i.code = 'RENDORSEG' ORDER BY r.level, r.code`),
      trainings: await q(sql`SELECT * FROM police_trainings ORDER BY code`),
      assets: await q(sql`SELECT a.*, (SELECT count(*)::int FROM police_equipment_checkouts e WHERE e.asset_code = a.code AND e.returned_at IS NULL) AS out FROM police_assets a ORDER BY category, code`),
      alertRules: await q(sql`SELECT * FROM police_alert_rules ORDER BY category`),
      vehicles: await q(sql`SELECT v.plate, v.model_code, v.status FROM vehicles v JOIN institutions i ON i.id = v.owner_institution_id WHERE i.code = 'RENDORSEG' ORDER BY v.plate`),
      stats: (await q(sql`SELECT (SELECT count(*)::int FROM institution_members m JOIN institutions i ON i.id = m.institution_id WHERE i.code = 'RENDORSEG' AND m.status = 'ACTIVE') AS staff,
        (SELECT count(*)::int FROM duty_sessions d JOIN institutions i ON i.id = d.institution_id WHERE i.code = 'RENDORSEG' AND d.ended_at IS NULL) AS on_duty,
        (SELECT count(*)::int FROM police_actions WHERE created_at > now() - interval '7 days') AS actions_7d,
        (SELECT count(*)::int FROM police_actions WHERE created_at > now() - interval '7 days' AND state = 'BV_BE_SZALLITVA') AS to_prison_7d,
        (SELECT count(*)::int FROM fines WHERE created_at > now() - interval '7 days') AS fines_7d,
        (SELECT count(*)::int FROM traffic_stops WHERE created_at > now() - interval '7 days') AS stops_7d,
        (SELECT count(*)::int FROM police_cases WHERE created_at > now() - interval '7 days') AS cases_7d,
        (SELECT count(*)::int FROM police_cases WHERE status = 'CLOSED' AND closed_at > now() - interval '7 days') AS cases_closed_7d,
        (SELECT count(*)::int FROM crime_runs WHERE created_at > now() - interval '7 days' AND alert_call_id IS NOT NULL) AS crime_alerts_7d,
        (SELECT count(*)::int FROM ia_cases WHERE status IN ('BEJELENTVE','VIZSGALAT')) AS ia_open`))[0],
    };
  }
  private reason(d: any) { if (!d?.reason || String(d.reason).trim().length < 10) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).'); return String(d.reason).trim(); }
  async ownerUnit(u: AuthUser, code: string, d: any) {
    const why = this.reason(d);
    const set: any = {}; for (const [k, col] of [['name', 'name'], ['district', 'district'], ['active', 'active'], ['maxMembers', 'max_members'], ['permissions', 'permissions']] as [string, string][]) if (d[k] !== undefined) set[col] = d[k];
    if (set.permissions && (!Array.isArray(set.permissions) || set.permissions.some((x: any) => !/^(police|dispatch)\.[a-z.]+$/.test(String(x))))) throw bad('BAD_PERMS', 'Jogok: police.* / dispatch.* azonosítók.');
    if (d.create) {
      const inst = await this.db.selectFrom('institutions').select('id').where('code', '=', 'RENDORSEG').executeTakeFirstOrThrow();
      this.p.assert(['KAPITANYSAG', 'JAROR', 'KOZLEKEDES', 'BUNUGYI', 'NYOMOZO', 'KULONLEGES', 'BELSO_ELLENORZES', 'AKADEMIA'].includes(d.kind), 'BAD_KIND', 'Ismeretlen egységtípus.');
      await this.db.insertInto('police_units').values({ code: String(code).toUpperCase(), name: String(d.name), kind: d.kind, institution_id: inst.id, district: d.district || null, permissions: d.permissions || [], max_members: d.maxMembers || null,
        parent_id: (await this.db.selectFrom('police_units').select('id').where('code', '=', 'BRFK').executeTakeFirst())?.id || null }).execute();
    } else {
      if (!Object.keys(set).length) throw bad('NO_CHANGE', 'Nincs módosítás.');
      const r = await this.db.updateTable('police_units').set(set).where('code', '=', String(code).toUpperCase()).executeTakeFirst(); if (!Number(r.numUpdatedRows)) throw notFound('NOT_FOUND', 'Nincs ilyen egység.');
    }
    await this.p.audit('owner.police.unit', u, 'police_unit', code, { reason: why, ...set, create: !!d.create }); return { ok: true };
  }
  async ownerRank(u: AuthUser, code: string, d: any) {
    const why = this.reason(d);
    const set: any = {}; if (d.salaryHourly !== undefined) { const v = Number(d.salaryHourly); this.p.assert(Number.isInteger(v) && v >= 0 && v <= 1_000_000, 'BAD_SALARY', 'Órabér 0–1 000 000.'); set.salary_hourly = v; }
    if (d.name !== undefined) set.name = String(d.name).slice(0, 60); if (d.active !== undefined) set.active = !!d.active;
    if (d.permissions !== undefined) { if (!Array.isArray(d.permissions) || d.permissions.some((x: any) => !/^(police|dispatch|faction)\.[a-z.]+$/.test(String(x)))) throw bad('BAD_PERMS', 'Érvénytelen jog.'); set.permissions = d.permissions; }
    if (Object.keys(set).length) { const r = await sql`UPDATE institution_ranks r SET ${sql.join(Object.entries(set).map(([k, v]) => sql`${sql.ref(k)} = ${Array.isArray(v) ? sql`${v}::text[]` : v}`))} FROM institutions i WHERE i.id = r.institution_id AND i.code = 'RENDORSEG' AND r.code = ${String(code).toUpperCase()}`.execute(this.db);
      if (!Number(r.numAffectedRows)) throw notFound('NOT_FOUND', 'Nincs ilyen rendfokozat.'); }
    if (d.requirements) { const q = d.requirements; await this.db.insertInto('police_rank_requirements').values({ rank_code: String(code).toUpperCase(), required_trainings: q.trainings || [], min_days_in_rank: Number(q.minDays || 0), min_avg_review: Number(q.minReview || 0) })
      .onConflict((oc: any) => oc.column('rank_code').doUpdateSet({ required_trainings: q.trainings || [], min_days_in_rank: Number(q.minDays || 0), min_avg_review: Number(q.minReview || 0) })).execute(); }
    await this.p.audit('owner.police.rank', u, 'institution_rank', code, { reason: why, ...set, requirements: d.requirements || null }); return { ok: true };
  }
  async ownerSimple(u: AuthUser, kind: 'trainings' | 'assets' | 'alert-rules', code: string, d: any) {
    const why = this.reason(d);
    const spec: Record<string, { table: string; key: string; f: Record<string, string> }> = {
      trainings: { table: 'police_trainings', key: 'code', f: { name: 'name', questions: 'questions', passPct: 'pass_pct', validityDays: 'validity_days', minRankLevel: 'min_rank_level', active: 'active', description: 'description' } },
      assets: { table: 'police_assets', key: 'code', f: { nameHu: 'name_hu', checkout: 'checkout', requiredPerm: 'required_perm', requiredTraining: 'required_training', licenseStatus: 'license_status', integrationStatus: 'integration_status', stock: 'stock', notes: 'notes', active: 'active' } },
      'alert-rules': { table: 'police_alert_rules', key: 'category', f: { enabled: 'enabled', priority: 'priority', extraDelayS: 'extra_delay_s', detailLevel: 'detail_level', notifyUnitKinds: 'notify_unit_kinds' } },
    };
    const sp = spec[kind]; const set: any = {}; for (const [k, col] of Object.entries(sp.f)) if (d[k] !== undefined) set[col] = d[k];
    if (!Object.keys(set).length) throw bad('NO_CHANGE', 'Nincs módosítás.');
    try { const r = await this.db.updateTable(sp.table as any).set(set).where(sp.key as any, '=', String(code).toUpperCase()).executeTakeFirst(); if (!Number(r.numUpdatedRows)) throw notFound('NOT_FOUND', 'Nincs ilyen elem.'); }
    catch (e: any) { if (e?.code === '23514' || e?.code === '22P02' || e?.code === '23503') throw bad('BAD_VALUE', 'Érvénytelen érték.'); throw e; }
    await this.p.audit(`owner.police.${kind}`, u, sp.table, code, { reason: why, ...set }); return { ok: true };
  }
}
