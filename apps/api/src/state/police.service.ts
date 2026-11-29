import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { StateCore } from './core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/**
 * NEMESIS Police Engine (MDT). Minden lekérdezés: (1) IC jogosultság a beosztásból, (2) szolgálatban lévő rendőr,
 * (3) megváltoztathatatlan lekérdezési napló. A válaszok KIZÁRÓLAG IC karakteradatot tartalmaznak – felhasználói (OOC) adat soha.
 */
@Injectable()
export class PoliceService {
  constructor(private k: StateCore) {}
  private get db() { return this.k.db; }
  private duty(u: AuthUser, cid: string, perm: string) { return this.k.ic(u, cid, perm, { type: 'POLICE', duty: true }); }

  // ---------- keresések ----------
  async search(u: AuthUser, cid: string, q: string) {
    const { c, m } = await this.duty(u, cid, 'police.mdt');
    const s = String(q || '').trim();
    if (s.length < 3) throw bad('QUERY_SHORT', 'Legalább 3 karaktert adj meg (név, NB-azonosító vagy személyi szám).');
    const like = `%${s.toLowerCase().replace(/[%_]/g, '')}%`;
    const r = await sql<any>`SELECT id, public_id, personal_id, first_name, last_name, birth_date, gender, nationality, address, phone, status FROM characters
      WHERE status <> 'ARCHIVED' AND (public_id = ${s.toUpperCase()} OR personal_id = ${s} OR lower(last_name || ' ' || first_name) LIKE ${like} OR lower(first_name || ' ' || last_name) LIKE ${like})
      ORDER BY last_name, first_name LIMIT 10`.execute(this.db);
    await this.k.logQuery(this.db, u, c.id, m.institution_id, 'KARAKTERKERESES', s, r.rows.length);
    return { items: r.rows.map(StateCore.icView) };
  }
  /** Karakter-adatlap (IC): okmányok, engedélyek, körözés, elfogatóparancs, bűnügyi nyilvántartás, bírságok, járművek. */
  async person(u: AuthUser, cid: string, ref: string) {
    const { c, m } = await this.duty(u, cid, 'police.mdt');
    const p = await this.k.icChar(ref);
    const [docs, lic, warrants, bolos, records, fines, vehicles, arrests, cases, pts] = await Promise.all([
      sql<any>`SELECT d.public_id, t.name AS type, d.status, d.expires_at FROM documents d JOIN document_types t ON t.code = d.type_code WHERE d.character_id = ${p.id} AND d.status IN ('VALID','SUSPENDED','REVOKED') ORDER BY d.issued_at DESC`.execute(this.db),
      sql<any>`SELECT type, status, expires_at FROM character_licenses WHERE character_id = ${p.id}`.execute(this.db),
      sql<any>`SELECT public_id, kind, reason, status, created_at FROM warrants WHERE subject_character_id = ${p.id} AND status IN ('REQUESTED','ACTIVE') ORDER BY created_at DESC`.execute(this.db),
      sql<any>`SELECT public_id, kind, description, created_at FROM bolos WHERE character_id = ${p.id} AND status = 'ACTIVE'`.execute(this.db),
      sql<any>`SELECT r.offense, r.sentence, r.fine_nft::text, r.created_at, l.code AS law FROM criminal_records r LEFT JOIN laws l ON l.id = r.law_id WHERE r.character_id = ${p.id} ORDER BY r.created_at DESC`.execute(this.db),
      sql<any>`SELECT f.public_id, f.amount::text, f.status, f.offense_at, l.code AS law, l.title FROM fines f JOIN laws l ON l.id = f.law_id WHERE f.character_id = ${p.id} ORDER BY f.created_at DESC LIMIT 20`.execute(this.db),
      sql<any>`SELECT v.plate, v.status, v.registration_status, m.make || ' ' || m.model AS model, v.color FROM vehicles v JOIN vehicle_models m ON m.code = v.model_code WHERE v.owner_character_id = ${p.id} AND v.status <> 'SCRAPPED'`.execute(this.db),
      sql<any>`SELECT public_id, status, created_at FROM arrests WHERE character_id = ${p.id} ORDER BY created_at DESC LIMIT 10`.execute(this.db),
      sql<any>`SELECT pc.public_id, pc.title, pc.status, cp.role FROM case_participants cp JOIN police_cases pc ON pc.id = cp.case_id WHERE cp.character_id = ${p.id} ORDER BY pc.created_at DESC LIMIT 10`.execute(this.db),
      sql<any>`SELECT COALESCE(SUM(points),0)::int AS p FROM license_points WHERE character_id = ${p.id} AND expires_at > now()`.execute(this.db),
    ]);
    await this.k.logQuery(this.db, u, c.id, m.institution_id, 'KARAKTERADATLAP', p.public_id, 1);
    return { person: StateCore.icView(p), documents: docs.rows, licenses: lic.rows, licensePoints: pts.rows[0].p, warrants: warrants.rows, bolos: bolos.rows, criminalRecord: records.rows,
      fines: fines.rows, vehicles: vehicles.rows, arrests: arrests.rows, cases: cases.rows,
      inCustody: !!(await sql`SELECT 1 FROM inmates WHERE character_id = ${p.id} AND status = 'IN_CUSTODY'`.execute(this.db)).rows.length };
  }
  async plate(u: AuthUser, cid: string, plate: string) {
    const { c, m } = await this.duty(u, cid, 'police.mdt');
    const r = await this.vehicleInfo(plate);
    await this.k.logQuery(this.db, u, c.id, m.institution_id, 'RENDSZAMLEKERDEZES', String(plate).toUpperCase(), r ? 1 : 0);
    if (!r) throw notFound('PLATE_NOT_FOUND', 'Nincs ilyen rendszám a nyilvántartásban.');
    return r;
  }
  /** Járműadatok (IC): a tulajdonos csak IC névvel / NB-azonosítóval. */
  async vehicleInfo(plate: string) {
    const v = (await sql<any>`SELECT v.id, v.plate, v.vin, v.registration_no, v.color, v.status, v.registration_status, v.insured_until, v.inspection_valid_until, m.make || ' ' || m.model AS model, m.class,
        c.public_id AS owner_id, c.last_name || ' ' || c.first_name AS owner_name, i.name AS owner_institution
      FROM vehicles v JOIN vehicle_models m ON m.code = v.model_code LEFT JOIN characters c ON c.id = v.owner_character_id LEFT JOIN institutions i ON i.id = v.owner_institution_id
      WHERE v.plate = ${String(plate || '').trim().toUpperCase()}`.execute(this.db)).rows[0];
    if (!v) return null;
    const [bolo, forgalmi, fines] = await Promise.all([
      sql<any>`SELECT public_id, description, created_at FROM bolos WHERE vehicle_id = ${v.id} AND status = 'ACTIVE'`.execute(this.db),
      sql<any>`SELECT public_id, status FROM documents WHERE vehicle_id = ${v.id} AND type_code = 'FORGALMI' AND status IN ('VALID','SUSPENDED') LIMIT 1`.execute(this.db),
      sql<any>`SELECT COUNT(*)::int AS n FROM fines WHERE vehicle_id = ${v.id} AND status = 'UNPAID'`.execute(this.db),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    const alerts: string[] = [];
    if (bolo.rows.length) alerts.push('LOPOTT JÁRMŰ – körözés alatt');
    if (v.registration_status !== 'ACTIVE') alerts.push(v.registration_status === 'DEREGISTERED' ? 'Forgalomból kivonva' : 'Forgalmi engedély felfüggesztve');
    if (!forgalmi.rows.length && v.owner_id) alerts.push('Nincs érvényes forgalmi engedély');
    if (!v.insured_until || String(v.insured_until instanceof Date ? v.insured_until.toISOString() : v.insured_until).slice(0, 10) < today) alerts.push('Nincs érvényes kötelező biztosítás');
    if (v.inspection_valid_until && String(v.inspection_valid_until instanceof Date ? v.inspection_valid_until.toISOString() : v.inspection_valid_until).slice(0, 10) < today) alerts.push('Lejárt műszaki vizsga');
    if (v.status === 'IMPOUNDED') alerts.push('Lefoglalt jármű');
    return { plate: v.plate, vin: v.vin, registrationNo: v.registration_no, model: v.model, class: v.class, color: v.color, status: v.status, registrationStatus: v.registration_status,
      insuredUntil: v.insured_until, inspectionValidUntil: v.inspection_valid_until, owner: v.owner_id ? { id: v.owner_id, name: v.owner_name } : { institution: v.owner_institution },
      forgalmi: forgalmi.rows[0] || null, stolen: bolo.rows[0] || null, unpaidFines: fines.rows[0].n, alerts };
  }

  // ---------- esetek ----------
  async createCase(u: AuthUser, d: { characterId: string; title: string; description?: string; category?: string; priority?: number; address?: string; x?: number; y?: number; callId?: string }) {
    const { c, m } = await this.duty(u, d.characterId, 'police.case');
    return this.k.tx(async (t) => {
      const pid = await this.k.nextId(t, 'ESET');
      let callId: string | null = null;
      if (d.callId) { const cl = await t.selectFrom('dispatch_calls').select('id').where('public_id', '=', d.callId.toUpperCase()).executeTakeFirst(); if (!cl) throw notFound('CALL_NOT_FOUND', 'Nincs ilyen segélyhívás.'); callId = cl.id; }
      const r = await t.insertInto('police_cases').values({ public_id: pid, institution_id: m.institution_id, title: d.title.slice(0, 200), description: (d.description || '').slice(0, 5000), category: (d.category || 'EGYEB').slice(0, 40),
        priority: d.priority || 3, address: d.address || null, x: d.x ?? null, y: d.y ?? null, lead_character_id: c.id, created_by_character_id: c.id, call_id: callId }).returning('id').executeTakeFirstOrThrow();
      await t.insertInto('case_participants').values({ case_id: r.id, character_id: c.id, name: `${c.last_name} ${c.first_name}`, role: 'OFFICER' }).execute();
      await t.insertInto('case_notes').values({ case_id: r.id, author_character_id: c.id, text: 'Eset megnyitva.' }).execute();
      if (callId) await t.updateTable('dispatch_calls').set({ case_id: r.id }).where('id', '=', callId).execute();
      return { ok: true, publicId: pid };
    });
  }
  private async caseFor(t: any, id: string, instId: string) {
    const pc = await t.selectFrom('police_cases').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
    if (!pc || pc.institution_id !== instId) throw notFound('CASE_NOT_FOUND', 'Nincs ilyen eset az intézményednél.');
    return pc;
  }
  async cases(u: AuthUser, cid: string, q: { status?: string }) {
    const { m } = await this.k.ic(u, cid, 'police.case', { type: 'POLICE' });
    const r = await sql<any>`SELECT pc.public_id, pc.title, pc.category, pc.priority, pc.status, pc.created_at, pc.updated_at, pc.address, l.last_name || ' ' || l.first_name AS lead,
        (SELECT COUNT(*)::int FROM evidence e WHERE e.case_id = pc.id) AS evidence FROM police_cases pc LEFT JOIN characters l ON l.id = pc.lead_character_id
      WHERE pc.institution_id = ${m.institution_id} ${q.status ? sql`AND pc.status = ${q.status}` : sql``} ORDER BY pc.updated_at DESC LIMIT 200`.execute(this.db);
    return { items: r.rows };
  }
  async caseDetail(u: AuthUser, cid: string, id: string) {
    const { c, m } = await this.k.ic(u, cid, 'police.case', { type: 'POLICE' });
    const pc = await this.caseFor(this.db, id, m.institution_id);
    const [parts, notes, ev, st, arrests, warrants] = await Promise.all([
      sql<any>`SELECT cp.role, cp.name, c.public_id AS character FROM case_participants cp LEFT JOIN characters c ON c.id = cp.character_id WHERE cp.case_id = ${pc.id} ORDER BY cp.id`.execute(this.db),
      sql<any>`SELECT n.text, n.created_at, c.last_name || ' ' || c.first_name AS author FROM case_notes n JOIN characters c ON c.id = n.author_character_id WHERE n.case_id = ${pc.id} ORDER BY n.id`.execute(this.db),
      sql<any>`SELECT e.public_id, e.kind, e.description, e.location, e.status, e.created_at, c.last_name || ' ' || c.first_name AS collected_by,
          (SELECT json_agg(json_build_object('action', x.action, 'note', x.note, 'at', x.created_at) ORDER BY x.id) FROM evidence_custody x WHERE x.evidence_id = e.id) AS custody
        FROM evidence e JOIN characters c ON c.id = e.collected_by_character_id WHERE e.case_id = ${pc.id} ORDER BY e.created_at`.execute(this.db),
      sql<any>`SELECT s.public_id, s.witness_name, s.text, s.created_at, c.last_name || ' ' || c.first_name AS taken_by FROM statements s JOIN characters c ON c.id = s.taken_by_character_id WHERE s.case_id = ${pc.id} ORDER BY s.created_at`.execute(this.db),
      sql<any>`SELECT a.public_id, a.status, a.created_at, c.public_id AS character FROM arrests a JOIN characters c ON c.id = a.character_id WHERE a.case_id = ${pc.id}`.execute(this.db),
      sql<any>`SELECT w.public_id, w.kind, w.status, c.public_id AS subject FROM warrants w JOIN characters c ON c.id = w.subject_character_id WHERE w.case_id = ${pc.id}`.execute(this.db),
    ]);
    await this.k.logQuery(this.db, u, c.id, m.institution_id, 'ESETMEGTEKINTES', pc.public_id, 1);
    return { case: { ...pc, id: undefined, institution_id: undefined, lead_character_id: undefined, created_by_character_id: undefined }, participants: parts.rows, notes: notes.rows, evidence: ev.rows, statements: st.rows, arrests: arrests.rows, warrants: warrants.rows };
  }
  async caseNote(u: AuthUser, id: string, d: { characterId: string; text: string; status?: string }) {
    const { c, m } = await this.duty(u, d.characterId, 'police.case');
    return this.k.tx(async (t) => {
      const pc = await this.caseFor(t, id, m.institution_id);
      if (pc.status === 'CLOSED' && d.status !== 'INVESTIGATING') throw conflict('CLOSED', 'Lezárt esethez nem írhatsz – előbb nyisd újra.');
      await t.insertInto('case_notes').values({ case_id: pc.id, author_character_id: c.id, text: d.text.slice(0, 5000) }).execute();
      if (d.status && d.status !== pc.status) { await t.updateTable('police_cases').set({ status: d.status }).where('id', '=', pc.id).execute(); await t.insertInto('case_notes').values({ case_id: pc.id, author_character_id: c.id, text: `Állapotváltás: ${pc.status} → ${d.status}` }).execute(); }
      await t.updateTable('police_cases').set({ updated_at: new Date() }).where('id', '=', pc.id).execute();
      return { ok: true };
    });
  }
  async addParticipant(u: AuthUser, id: string, d: { characterId: string; role: string; target?: string; name?: string }) {
    const { m } = await this.duty(u, d.characterId, 'police.case');
    return this.k.tx(async (t) => {
      const pc = await this.caseFor(t, id, m.institution_id);
      let charId: string | null = null, name = d.name || 'Ismeretlen';
      if (d.target) { const p = await this.k.icChar(d.target, t); charId = p.id; name = `${p.last_name} ${p.first_name}`; }
      await t.insertInto('case_participants').values({ case_id: pc.id, character_id: charId, name, role: d.role }).execute();
      return { ok: true };
    });
  }
  async addEvidence(u: AuthUser, id: string, d: { characterId: string; kind: string; description: string; location?: string }) {
    const { c, m } = await this.duty(u, d.characterId, 'police.evidence');
    return this.k.tx(async (t) => {
      const pc = await this.caseFor(t, id, m.institution_id);
      const pid = await this.k.nextId(t, 'BIZ');
      const e = await t.insertInto('evidence').values({ public_id: pid, case_id: pc.id, kind: d.kind.slice(0, 60), description: d.description.slice(0, 2000), location: d.location || null, collected_by_character_id: c.id }).returning('id').executeTakeFirstOrThrow();
      await t.insertInto('evidence_custody').values({ evidence_id: e.id, action: 'LEFOGLALVA', actor_character_id: c.id, note: 'Bizonyítéktárba véve' }).execute();
      return { ok: true, publicId: pid };
    });
  }
  async moveEvidence(u: AuthUser, id: string, d: { characterId: string; status: 'IN_STORAGE' | 'IN_COURT' | 'RETURNED' | 'DESTROYED'; note: string }) {
    const { c, m } = await this.duty(u, d.characterId, 'police.evidence');
    return this.k.tx(async (t) => {
      const e = await t.selectFrom('evidence as e').innerJoin('police_cases as p', 'p.id', 'e.case_id').select(['e.id', 'e.status', 'p.institution_id']).where('e.public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!e || e.institution_id !== m.institution_id) throw notFound('EVIDENCE_NOT_FOUND', 'Nincs ilyen bizonyíték.');
      if (e.status === 'DESTROYED') throw conflict('DESTROYED', 'Megsemmisített bizonyíték.');
      await t.updateTable('evidence').set({ status: d.status }).where('id', '=', e.id).execute();
      await t.insertInto('evidence_custody').values({ evidence_id: e.id, action: d.status, actor_character_id: c.id, note: d.note.slice(0, 500) }).execute();
      return { ok: true };
    });
  }
  async addStatement(u: AuthUser, id: string, d: { characterId: string; witness?: string; witnessName?: string; text: string }) {
    const { c, m } = await this.duty(u, d.characterId, 'police.case');
    return this.k.tx(async (t) => {
      const pc = await this.caseFor(t, id, m.institution_id);
      let wid: string | null = null, wname = d.witnessName || 'Ismeretlen tanú';
      if (d.witness) { const w = await this.k.icChar(d.witness, t); wid = w.id; wname = `${w.last_name} ${w.first_name}`; }
      const pid = await this.k.nextId(t, 'TAN');
      await t.insertInto('statements').values({ public_id: pid, case_id: pc.id, witness_character_id: wid, witness_name: wname, text: d.text.slice(0, 10000), taken_by_character_id: c.id }).execute();
      if (wid) await t.insertInto('case_participants').values({ case_id: pc.id, character_id: wid, name: wname, role: 'WITNESS' }).execute();
      return { ok: true, publicId: pid };
    });
  }

  // ---------- feljelentés (állampolgár → rendőrség) ----------
  async report(u: AuthUser, d: { characterId: string; subject: string; text: string; address?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const inst = await this.k.instByType('POLICE');
    return this.k.tx(async (t) => {
      const pid = await this.k.nextId(t, 'FEL');
      await t.insertInto('police_reports').values({ public_id: pid, reporter_character_id: c.id, institution_id: inst.id, subject: d.subject.slice(0, 200), text: d.text.slice(0, 5000), address: d.address || null }).execute();
      return { ok: true, publicId: pid };
    });
  }
  async myReports(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    return { items: (await sql<any>`SELECT r.public_id, r.subject, r.status, r.created_at, pc.public_id AS case_id FROM police_reports r LEFT JOIN police_cases pc ON pc.id = r.case_id WHERE r.reporter_character_id = ${c.id} ORDER BY r.created_at DESC`.execute(this.db)).rows };
  }
  async reports(u: AuthUser, cid: string) {
    const { m } = await this.k.ic(u, cid, 'police.reports', { type: 'POLICE' });
    return { items: (await sql<any>`SELECT r.public_id, r.subject, r.text, r.address, r.status, r.created_at, c.public_id AS reporter, c.last_name || ' ' || c.first_name AS reporter_name
      FROM police_reports r JOIN characters c ON c.id = r.reporter_character_id WHERE r.institution_id = ${m.institution_id} AND r.status = 'NEW' ORDER BY r.created_at`.execute(this.db)).rows };
  }
  async handleReport(u: AuthUser, id: string, d: { characterId: string; accept: boolean }) {
    const { c, m } = await this.k.ic(u, d.characterId, 'police.reports', { type: 'POLICE' });
    return this.k.tx(async (t) => {
      const r = await t.selectFrom('police_reports').selectAll().where('public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!r || r.institution_id !== m.institution_id || r.status !== 'NEW') throw notFound('NOT_FOUND', 'Nincs ilyen új feljelentés.');
      let caseId: string | null = null, casePub: string | null = null;
      if (d.accept) {
        casePub = await this.k.nextId(t, 'ESET');
        caseId = (await t.insertInto('police_cases').values({ public_id: casePub, institution_id: m.institution_id, title: `Feljelentés: ${r.subject}`.slice(0, 200), description: r.text, address: r.address, lead_character_id: c.id, created_by_character_id: c.id }).returning('id').executeTakeFirstOrThrow()).id;
        const rep = await this.k.icChar(r.reporter_character_id, t);
        await t.insertInto('case_participants').values({ case_id: caseId, character_id: rep.id, name: `${rep.last_name} ${rep.first_name}`, role: 'REPORTER' }).execute();
        await t.insertInto('case_notes').values({ case_id: caseId, author_character_id: c.id, text: `Feljelentés (${r.public_id}) alapján nyitva.` }).execute();
      }
      await t.updateTable('police_reports').set({ status: d.accept ? 'ACCEPTED' : 'REJECTED', case_id: caseId, handled_by_character_id: c.id }).where('id', '=', r.id).execute();
      return { ok: true, case: casePub };
    });
  }

  // ---------- bírság (helyszíni) ----------
  /** Bírság a tényállás ELKÖVETÉSKOR hatályos verziója szerint, annak keretein belül; büntetőpont a közlekedési tényállásoknál. */
  async issueFine(u: AuthUser, d: { characterId: string; target: string; lawCode: string; amount: string; reason: string; offenseAt?: string; plate?: string; caseId?: string ; idempotencyKey?: string }) {
    const { c, m } = await this.duty(u, d.characterId, 'police.fine');
    const target = await this.k.icChar(d.target);
    if (target.id === c.id) throw forbidden('SELF', 'Saját magadat nem bírságolhatod meg.');
    const at = d.offenseAt ? new Date(d.offenseAt) : new Date();
    if (isNaN(at.getTime()) || at > new Date()) throw bad('BAD_TIME', 'Érvénytelen elkövetési időpont.');
    const law = await this.k.lawAt(d.lawCode, at);
    if (law.category === 'CIVIL') throw bad('CIVIL', 'Polgári jogi ügyben nincs helyszíni bírság – bírósági eljárás szükséges.');
    if (law.category === 'CRIMINAL') throw bad('CRIMINAL', 'Bűncselekményért helyszíni bírság nem szabható ki – előállítás / feljelentés, bírósági eljárás.');
    const amount = BigInt(d.amount);
    if (amount < BigInt(law.fine_min) || amount > BigInt(law.fine_max)) throw bad('FINE_RANGE', `A bírság összege ${law.fine_min}–${law.fine_max} NFt lehet (${law.code}, ${law.version}. verzió).`);
    return this.k.tx(async (t) => {
      let vehicleId: string | null = null;
      if (d.plate) { const v = await t.selectFrom('vehicles').select('id').where('plate', '=', d.plate.toUpperCase()).executeTakeFirst(); if (!v) throw notFound('PLATE_NOT_FOUND', 'Nincs ilyen rendszám.'); vehicleId = v.id; }
      let caseId: string | null = null;
      if (d.caseId) caseId = (await this.caseFor(t, d.caseId, m.institution_id)).id;
      const pid = await this.k.nextId(t, 'BIR');
      const due = new Date(Date.now() + (await this.k.int('fine_due_days')) * 86400000);
      const f = await t.insertInto('fines').values({ public_id: pid, character_id: target.id, institution_id: m.institution_id, officer_character_id: c.id, law_id: law.id, offense_at: at, amount: amount.toString(),
        license_points: law.license_points, reason: d.reason.slice(0, 500), case_id: caseId, vehicle_id: vehicleId, due_at: due, idempotency_key: d.idempotencyKey ?? null } as any).returning('id').executeTakeFirstOrThrow();
      let revoked = false;
      if (law.license_points > 0) {
        await t.insertInto('license_points').values({ character_id: target.id, points: law.license_points, law_id: law.id, fine_id: f.id, expires_at: new Date(Date.now() + (await this.k.int('license_points_days')) * 86400000) }).execute();
        const sum = (await sql<any>`SELECT COALESCE(SUM(points),0)::int AS p FROM license_points WHERE character_id = ${target.id} AND expires_at > now()`.execute(t)).rows[0].p;
        if (sum >= (await this.k.int('license_points_limit'))) { revoked = await this.revokeLicenses(t, target.id, c.id, `Büntetőpont-határ elérve (${sum} pont)`); }
      }
      if (caseId) await t.insertInto('case_notes').values({ case_id: caseId, author_character_id: c.id, text: `Bírság kiszabva: ${pid} (${law.code}) – ${amount} NFt` }).execute();
      await this.k.audit.log('gov.police.fine', { actor: u.id, targetType: 'fine', targetId: pid, data: { law: law.code, version: law.version, amount, byCharacter: c.id } }, t);
      return { ok: true, publicId: pid, law: { code: law.code, version: law.version, title: law.title }, licensePoints: law.license_points, licenseRevoked: revoked };
    });
  }
  async revokeLicenses(t: any, charId: string, byChar: string | null, note: string) {
    const r = await t.updateTable('character_licenses').set({ status: 'REVOKED' }).where('character_id', '=', charId).where('type', 'like', 'JOGOSITVANY_%').where('status', '=', 'VALID').executeTakeFirst();
    const docs = await t.selectFrom('documents').select('id').where('character_id', '=', charId).where('type_code', 'like', 'JOGOSITVANY_%').where('status', 'in', ['VALID', 'SUSPENDED']).execute();
    for (const d of docs) { await t.updateTable('documents').set({ status: 'REVOKED' }).where('id', '=', d.id).execute(); await t.insertInto('document_events').values({ document_id: d.id, status: 'REVOKED', note, actor_character_id: byChar }).execute(); }
    return Number(r.numUpdatedRows) > 0 || docs.length > 0;
  }

  // ---------- elfogatóparancs, körözés ----------
  async requestWarrant(u: AuthUser, d: { characterId: string; target: string; kind: 'ARREST' | 'SEARCH'; reason: string; caseId?: string }) {
    const { c, m } = await this.duty(u, d.characterId, 'police.warrant');
    const target = await this.k.icChar(d.target);
    return this.k.tx(async (t) => {
      const caseId = d.caseId ? (await this.caseFor(t, d.caseId, m.institution_id)).id : null;
      const pid = await this.k.nextId(t, 'EP');
      await t.insertInto('warrants').values({ public_id: pid, kind: d.kind, subject_character_id: target.id, case_id: caseId, reason: d.reason.slice(0, 2000), requested_by_character_id: c.id }).execute();
      return { ok: true, publicId: pid, status: 'REQUESTED' };
    });
  }
  /** Bíró dönt az elfogatóparancsról (bírósági tag, court.judge / police.warrant.approve). */
  async decideWarrant(u: AuthUser, id: string, d: { characterId: string; approve: boolean }) {
    const { c } = await this.k.ic(u, d.characterId, 'police.warrant.approve', { type: 'COURT' });
    return this.k.tx(async (t) => {
      const w = await t.selectFrom('warrants').selectAll().where('public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!w) throw notFound('WARRANT_NOT_FOUND', 'Nincs ilyen elfogatóparancs.');
      if (w.status !== 'REQUESTED') throw conflict('ALREADY_DECIDED', 'Már elbírálták.');
      if (w.subject_character_id === c.id) throw forbidden('SELF', 'Saját ügyedben nem dönthetsz.');
      await t.updateTable('warrants').set({ status: d.approve ? 'ACTIVE' : 'REJECTED', judge_character_id: c.id, decided_at: new Date() }).where('id', '=', w.id).execute();
      if (d.approve && w.kind === 'ARREST') await t.insertInto('bolos').values({ public_id: await this.k.nextId(t, 'KOR'), kind: 'WANTED_PERSON', character_id: w.subject_character_id, description: `Elfogatóparancs: ${w.public_id} – ${w.reason}`.slice(0, 500), case_id: w.case_id, created_by_character_id: c.id }).execute();
      await this.k.audit.log('gov.warrant.decide', { actor: u.id, targetType: 'warrant', targetId: w.public_id, data: { approve: d.approve, byCharacter: c.id } }, t);
      return { ok: true };
    });
  }
  async warrantsPending(u: AuthUser, cid: string) {
    await this.k.ic(u, cid, 'police.warrant.approve', { type: 'COURT' });
    return { items: (await sql<any>`SELECT w.public_id, w.kind, w.reason, w.created_at, s.public_id AS subject, s.last_name || ' ' || s.first_name AS subject_name, r.last_name || ' ' || r.first_name AS requested_by, pc.public_id AS case_id
      FROM warrants w JOIN characters s ON s.id = w.subject_character_id JOIN characters r ON r.id = w.requested_by_character_id LEFT JOIN police_cases pc ON pc.id = w.case_id WHERE w.status = 'REQUESTED' ORDER BY w.created_at`.execute(this.db)).rows };
  }
  async createBolo(u: AuthUser, d: { characterId: string; kind: 'WANTED_PERSON' | 'MISSING_PERSON' | 'STOLEN_VEHICLE'; target?: string; plate?: string; description: string; caseId?: string }) {
    const { c, m } = await this.duty(u, d.characterId, 'police.bolo');
    return this.k.tx(async (t) => {
      let charId: string | null = null, vehId: string | null = null;
      if (d.kind === 'STOLEN_VEHICLE') { const v = await t.selectFrom('vehicles').select('id').where('plate', '=', String(d.plate || '').toUpperCase()).executeTakeFirst(); if (!v) throw notFound('PLATE_NOT_FOUND', 'Nincs ilyen rendszám.'); vehId = v.id; }
      else charId = (await this.k.icChar(d.target || '', t)).id;
      const caseId = d.caseId ? (await this.caseFor(t, d.caseId, m.institution_id)).id : null;
      const pid = await this.k.nextId(t, 'KOR');
      await t.insertInto('bolos').values({ public_id: pid, kind: d.kind, character_id: charId, vehicle_id: vehId, description: d.description.slice(0, 1000), case_id: caseId, created_by_character_id: c.id }).execute();
      return { ok: true, publicId: pid };
    });
  }
  async clearBolo(u: AuthUser, id: string, d: { characterId: string }) {
    await this.duty(u, d.characterId, 'police.bolo');
    const r = await this.db.updateTable('bolos').set({ status: 'CLEARED', cleared_at: new Date() }).where('public_id', '=', id.toUpperCase()).where('status', '=', 'ACTIVE').executeTakeFirst();
    if (!Number(r.numUpdatedRows)) throw notFound('NOT_FOUND', 'Nincs ilyen aktív körözés.');
    return { ok: true };
  }
  async bolos(u: AuthUser, cid: string) {
    const { c, m } = await this.duty(u, cid, 'police.mdt');
    const r = await sql<any>`SELECT b.public_id, b.kind, b.description, b.created_at, ch.public_id AS character, ch.last_name || ' ' || ch.first_name AS name, v.plate, pc.public_id AS case_id
      FROM bolos b LEFT JOIN characters ch ON ch.id = b.character_id LEFT JOIN vehicles v ON v.id = b.vehicle_id LEFT JOIN police_cases pc ON pc.id = b.case_id WHERE b.status = 'ACTIVE' ORDER BY b.created_at DESC LIMIT 200`.execute(this.db);
    const w = await sql<any>`SELECT w.public_id, w.kind, w.reason, w.created_at, s.public_id AS subject, s.last_name || ' ' || s.first_name AS name FROM warrants w JOIN characters s ON s.id = w.subject_character_id WHERE w.status = 'ACTIVE' ORDER BY w.created_at DESC`.execute(this.db);
    await this.k.logQuery(this.db, u, c.id, m.institution_id, 'KOROZESI_LISTA', '-', r.rows.length);
    return { bolos: r.rows, warrants: w.rows };
  }

  // ---------- előállítás / letartóztatás ----------
  /** Letartóztatás: csak szolgálatban lévő, jogosult rendőr; vagy aktív elfogatóparancs, vagy konkrét (hatályos) tényállás kell. */
  async arrest(u: AuthUser | null, d: { characterId: string; target: string; charges?: string[]; caseId?: string; location?: string; offenseAt?: string }, viaBridge?: { officerCharId: string }) {
    let c: any, m: any;
    if (viaBridge) {
      const ms = (await this.k.memberships(viaBridge.officerCharId)).filter((x) => x.inst_type === 'POLICE' && x.permissions.includes('police.arrest'));
      const duty = await this.db.selectFrom('duty_sessions').select('institution_id').where('character_id', '=', viaBridge.officerCharId).where('ended_at', 'is', null).executeTakeFirst();
      if (!ms.length || !duty || !ms.find((x) => x.institution_id === duty.institution_id)) throw forbidden('IC_PERMISSION', 'A karakter nem szolgálatban lévő, jogosult rendőr.');
      c = await this.k.icChar(viaBridge.officerCharId); m = ms.find((x) => x.institution_id === duty.institution_id);
    } else ({ c, m } = await this.duty(u!, d.characterId, 'police.arrest'));
    const target = await this.k.icChar(d.target);
    if (target.id === c.id) throw forbidden('SELF', 'Saját magadat nem tartóztathatod le.');
    const at = d.offenseAt ? new Date(d.offenseAt) : new Date();
    const laws: any[] = [];
    for (const code of d.charges || []) laws.push(await this.k.lawAt(code, at));
    return this.k.tx(async (t) => {
      const w = await t.selectFrom('warrants').selectAll().where('subject_character_id', '=', target.id).where('status', '=', 'ACTIVE').where('kind', '=', 'ARREST').forUpdate().executeTakeFirst();
      if (!w && !laws.length) throw bad('NO_LEGAL_BASIS', 'Letartóztatáshoz aktív elfogatóparancs vagy konkrét, hatályos tényállás szükséges.');
      if (await t.selectFrom('arrests').select('id').where('character_id', '=', target.id).where('status', '=', 'IN_CUSTODY').executeTakeFirst()) throw conflict('ALREADY_IN_CUSTODY', 'A személy már őrizetben van.');
      const caseId = d.caseId ? (await this.caseFor(t, d.caseId, m.institution_id)).id : w?.case_id || null;
      const pid = await this.k.nextId(t, 'LET');
      await t.insertInto('arrests').values({ public_id: pid, character_id: target.id, officer_character_id: c.id, case_id: caseId, warrant_id: w?.id || null, charges: JSON.stringify(laws.map((l) => l.id)), location: d.location || null }).execute();
      if (w) { await t.updateTable('warrants').set({ status: 'EXECUTED' }).where('id', '=', w.id).execute(); await t.updateTable('bolos').set({ status: 'CLEARED', cleared_at: new Date() }).where('character_id', '=', target.id).where('kind', '=', 'WANTED_PERSON').where('status', '=', 'ACTIVE').execute(); }
      if (caseId) {
        await t.insertInto('case_participants').values({ case_id: caseId, character_id: target.id, name: `${target.last_name} ${target.first_name}`, role: 'SUSPECT' }).execute();
        await t.insertInto('case_notes').values({ case_id: caseId, author_character_id: c.id, text: `Letartóztatás: ${pid}${laws.length ? ' – ' + laws.map((l) => l.code).join(', ') : ''}${w ? ` (elfogatóparancs: ${w.public_id})` : ''}` }).execute();
      }
      await this.k.audit.log('gov.police.arrest', { actor: u?.id || null, targetType: 'arrest', targetId: pid, data: { byCharacter: c.id, charges: laws.map((l) => `${l.code}/v${l.version}`), warrant: w?.public_id } }, t);
      return { ok: true, publicId: pid, charges: laws.map((l) => ({ code: l.code, version: l.version, title: l.title })) };
    });
  }
  async release(u: AuthUser, id: string, d: { characterId: string; note: string }) {
    const { c } = await this.duty(u, d.characterId, 'police.arrest');
    const r = await this.db.updateTable('arrests').set({ status: 'RELEASED', released_at: new Date(), release_note: d.note.slice(0, 500) }).where('public_id', '=', id.toUpperCase()).where('status', '=', 'IN_CUSTODY').executeTakeFirst();
    if (!Number(r.numUpdatedRows)) throw notFound('NOT_FOUND', 'Nincs ilyen őrizetben lévő letartóztatás.');
    await this.k.audit.log('gov.police.release', { actor: u.id, targetType: 'arrest', targetId: id, data: { note: d.note, byCharacter: c.id } });
    return { ok: true };
  }
  async arrests(u: AuthUser, cid: string) {
    await this.k.ic(u, cid, 'police.arrest', { type: 'POLICE' });
    return { items: (await sql<any>`SELECT a.public_id, a.status, a.created_at, a.charges, a.location, c.public_id AS character, c.last_name || ' ' || c.first_name AS name, o.last_name || ' ' || o.first_name AS officer, pc.public_id AS case_id
      FROM arrests a JOIN characters c ON c.id = a.character_id JOIN characters o ON o.id = a.officer_character_id LEFT JOIN police_cases pc ON pc.id = a.case_id ORDER BY (a.status = 'IN_CUSTODY') DESC, a.created_at DESC LIMIT 100`.execute(this.db)).rows };
  }
  async queryLog(u: AuthUser, cid: string) {
    const { m } = await this.k.ic(u, cid, 'police.audit', { type: 'POLICE' });
    return { items: (await sql<any>`SELECT q.created_at, q.kind, q.query, q.result_count, c.public_id AS officer_id, c.last_name || ' ' || c.first_name AS officer FROM police_query_log q JOIN characters c ON c.id = q.character_id
      WHERE q.institution_id = ${m.institution_id} ORDER BY q.id DESC LIMIT 300`.execute(this.db)).rows };
  }
}
