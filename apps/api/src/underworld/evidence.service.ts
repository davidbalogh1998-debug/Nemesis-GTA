import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { UwCore } from './uw.core';
import { CrimeService } from './crime.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, forbidden, notFound } from '../common/errors';

/**
 * NEMESIS EVIDENCE ENGINE – a bűnözési események fiktív nyomai, összekötve a CORE 4.0 rendőrségi esetekkel és bizonyítéktárral.
 *  - A nyom begyűjtetlen marad, amíg egy szolgálatban lévő, bizonyítékkezelési joggal rendelkező rendőr HELYSZÍNELÉST nem végez az adott helyszínen.
 *  - Begyűjtéskor CORE 4.0 esetbizonyíték lesz belőle (bizonyítéktár, őrzési lánc, bíróság) – a leírás NEM tartalmaz tettesre utaló adatot.
 *  - A tettesre utaló tények rejtettek: alap (1) a begyűjtéskor, labor (2) LABORVIZSGÁLAT után, összevetés (3, személy) csak jó minőségű
 *    nyomból, a második vizsgálat után – és csak AZ ADOTT ESETBEN fedődnek fel.
 *  - Hozzáférés: a begyűjtő, az eset rendőr-résztvevői, az eset vezetője és akinek kifejezetten hozzáférést adtak. Minden más rendőrnek 404.
 */
const KIND_HU: Record<string, string> = { UJJLENYOMAT: 'Ujjlenyomat', KAMERAFELVETEL: 'Kamerafelvétel', TANUVALLOMAS: 'Tanúvallomás', HUVELY: 'Lövedékhüvely (fiktív)', JARMUNYOM: 'Járműnyom', DIGITALIS_NYOM: 'Digitális nyom', ELHAGYOTT_TARGY: 'Elhagyott tárgy', DNS_MINTA: 'Biológiai minta (fiktív)', FESTEKNYOM: 'Fényezésnyom' };
const FACT_HU: Record<string, string> = { NEM: 'Nem', MAGASSAG: 'Testalkat / magasság', JARMU_SZIN: 'Jármű színe', JARMU_TIPUS: 'Jármű típusa', RENDSZAM_RESZLET: 'Rendszám részlete', CSOPORT_JEL: 'Csoportjelzés', SZEMELY: 'Személyazonosság (összevetés)' };

@Injectable()
export class EvidenceService {
  constructor(private c: UwCore, private crime: CrimeService) {}
  private get db() { return this.c.db; }

  /** Interaction Engine-kezelők: HELYSZÍNELÉS és LABORVIZSGÁLAT */
  sceneHandler() {
    return {
      validate: async (ctx: any) => { if (!(await this.dutyOk(ctx.characterId))) throw forbidden('NOT_ON_DUTY', 'Helyszínelés csak szolgálatban lévő, bizonyítékkezelési joggal rendelkező rendőrnek.'); this.c.assert(ctx.target?.location, 'LOCATION_REQUIRED', 'Add meg a helyszínt.'); },
      complete: async (ctx: any) => this.c.tx(async (t) => this.collectAt(t, ctx.characterId, ctx.target.location, ctx.target.case || null)),
    };
  }
  labHandler() {
    return {
      validate: async (ctx: any) => { this.c.assert(ctx.target?.evidence && ctx.target?.case, 'TARGET_REQUIRED', 'Add meg a nyomot és az esetet.'); await this.requireAccess(this.db, ctx.characterId, ctx.target.evidence); },
      complete: async (ctx: any) => this.c.tx(async (t) => this.analyze(t, ctx.characterId, ctx.target.evidence, ctx.target.case)),
    };
  }
  private async dutyOk(charId: string) {
    const r = await sql<any>`SELECT 1 FROM duty_sessions d JOIN institutions i ON i.id = d.institution_id JOIN institution_members m ON m.institution_id = i.id AND m.character_id = d.character_id AND m.status = 'ACTIVE'
      JOIN institution_ranks rk ON rk.id = m.rank_id WHERE d.character_id = ${charId} AND d.ended_at IS NULL AND i.type = 'POLICE' AND 'police.evidence' = ANY(rk.permissions)`.execute(this.db);
    return !!r.rows.length;
  }

  /** helyszínelés: a helyszín begyűjtetlen, még megőrzött nyomai egy esetbe kerülnek (ha nincs megadva eset, újat nyit) */
  async collectAt(t: any, officerId: string, locationRef: string, caseRef: string | null) {
    this.c.assert(await this.dutyOk(officerId), 'NOT_ON_DUTY', 'Szolgálatban kell lenned.', 'forbidden');
    const loc = await this.c.location(t, locationRef);
    const inst = (await sql<any>`SELECT d.institution_id FROM duty_sessions d WHERE d.character_id = ${officerId} AND d.ended_at IS NULL`.execute(t)).rows[0];
    const off = await t.selectFrom('characters').select(['last_name', 'first_name']).where('id', '=', officerId).executeTakeFirstOrThrow();
    const found = await t.selectFrom('crime_evidence').selectAll().where('location_id', '=', loc.id).where('status', '=', 'UNCOLLECTED').where('retention_until', '>', new Date()).forUpdate().execute();
    if (!found.length) return { location: loc.public_id, found: 0, case: null, note: 'A helyszínen nem található begyűjthető nyom.' };
    let pc: any;
    if (caseRef) {
      pc = await t.selectFrom('police_cases').select(['id', 'public_id', 'institution_id']).where('public_id', '=', String(caseRef).toUpperCase()).executeTakeFirst();
      this.c.assert(pc && pc.institution_id === inst.institution_id, 'CASE_NOT_FOUND', 'Nincs ilyen eset az intézményednél.', 'notFound');
    } else {
      const pid = await this.c.k.state.nextId(t, 'ESET');
      pc = await t.insertInto('police_cases').values({ public_id: pid, institution_id: inst.institution_id, title: `Helyszínelés – ${loc.name}`.slice(0, 200), description: 'Automatikusan nyitott eset a helyszínen talált nyomok alapján.', category: 'HELYSZINELES',
        priority: 2, address: loc.address || null, x: loc.x, y: loc.y, lead_character_id: officerId, created_by_character_id: officerId }).returning(['id', 'public_id', 'institution_id']).executeTakeFirstOrThrow();
      await t.insertInto('case_participants').values({ case_id: pc.id, character_id: officerId, name: `${off.last_name} ${off.first_name}`, role: 'OFFICER' }).execute();
    }
    const out = [];
    for (const e of found) {
      const pid = await this.c.k.state.nextId(t, 'BIZ');
      const ev = await t.insertInto('evidence').values({ public_id: pid, case_id: pc.id, kind: KIND_HU[e.kind] || e.kind, description: `Helyszíni nyom (${e.public_id}) – ${KIND_HU[e.kind] || e.kind}, minőség: ${e.quality}%. A tettesre utaló adatok csak vizsgálattal fedhetők fel.`,
        location: loc.name, collected_by_character_id: officerId }).returning(['id']).executeTakeFirstOrThrow();
      await t.insertInto('evidence_custody').values({ evidence_id: ev.id, action: 'LEFOGLALVA', actor_character_id: officerId, note: `Helyszínelés: ${e.public_id}` }).execute();
      await t.updateTable('crime_evidence').set({ status: 'COLLECTED', case_evidence_id: ev.id, storage: 'Rendőrségi bizonyítéktár', collected_by_character_id: officerId, collected_at: new Date() }).where('id', '=', e.id).execute();
      await t.insertInto('crime_evidence_access').values({ evidence_id: e.id, character_id: officerId, granted_by: officerId, reason: 'Begyűjtő' }).onConflict((oc: any) => oc.doNothing()).execute();
      for (const f of await t.selectFrom('crime_evidence_facts').select(['id']).where('evidence_id', '=', e.id).where('reveal_level', '=', 1).execute())
        await t.insertInto('crime_evidence_reveals').values({ case_id: pc.id, fact_id: f.id, revealed_by: officerId }).onConflict((oc: any) => oc.doNothing()).execute();
      await this.crime.evLog(t, e.id, 'BEGYUJTVE', officerId, `Eset: ${pc.public_id}, esetbizonyíték: ${pid}`);
      out.push({ trace: e.public_id, evidence: pid, kind: KIND_HU[e.kind] });
    }
    return { location: loc.public_id, found: out.length, case: pc.public_id, items: out };
  }
  private async requireAccess(t: any, officerId: string, ref: string) {
    const e = await t.selectFrom('crime_evidence as ce').leftJoin('evidence as ev', 'ev.id', 'ce.case_evidence_id').selectAll('ce').select(['ev.case_id', 'ev.status as case_status', 'ev.public_id as case_evidence'])
      .where('ce.public_id', '=', String(ref).toUpperCase()).executeTakeFirst();
    if (!e || e.status === 'UNCOLLECTED') throw notFound('EVIDENCE_NOT_FOUND', 'Nincs ilyen bizonyíték.');
    const ok = await sql<any>`SELECT 1 WHERE EXISTS (SELECT 1 FROM crime_evidence_access WHERE evidence_id = ${e.id} AND character_id = ${officerId})
      OR EXISTS (SELECT 1 FROM case_participants WHERE case_id = ${e.case_id} AND character_id = ${officerId} AND role = 'OFFICER')
      OR EXISTS (SELECT 1 FROM police_cases WHERE id = ${e.case_id} AND lead_character_id = ${officerId})`.execute(t);
    if (!ok.rows.length) throw notFound('EVIDENCE_NOT_FOUND', 'Nincs ilyen bizonyíték.'); // a létezése sem derül ki
    return e;
  }
  /** laborvizsgálat: a következő szintű tények felfedése AZ ADOTT ESETBEN */
  async analyze(t: any, officerId: string, ref: string, caseRef: string) {
    const e = await this.requireAccess(t, officerId, ref);
    const pc = await t.selectFrom('police_cases').select(['id', 'public_id']).where('public_id', '=', String(caseRef).toUpperCase()).executeTakeFirst();
    this.c.assert(pc && pc.id === e.case_id, 'WRONG_CASE', 'A nyom nem ehhez az esethez tartozik.');
    const revealed = await t.selectFrom('crime_evidence_reveals as r').innerJoin('crime_evidence_facts as f', 'f.id', 'r.fact_id').select(['f.reveal_level']).where('r.case_id', '=', pc.id).where('f.evidence_id', '=', e.id).execute();
    const maxLvl = revealed.reduce((m: number, x: any) => Math.max(m, x.reveal_level), 1);
    const next = Math.min(3, maxLvl + 1);
    const facts = await t.selectFrom('crime_evidence_facts').select(['id', 'fact_kind', 'value', 'reveal_level']).where('evidence_id', '=', e.id).where('reveal_level', '<=', next).execute();
    const newly = [];
    for (const f of facts) {
      const r = await t.insertInto('crime_evidence_reveals').values({ case_id: pc.id, fact_id: f.id, revealed_by: officerId }).onConflict((oc: any) => oc.doNothing()).returning('fact_id').executeTakeFirst();
      if (r) newly.push({ fact: FACT_HU[f.fact_kind], value: f.value });
    }
    await t.updateTable('crime_evidence').set({ status: 'ANALYZED' }).where('id', '=', e.id).where('status', '=', 'COLLECTED').execute();
    await t.insertInto('evidence_custody').values({ evidence_id: e.case_evidence_id, action: 'LABORVIZSGALAT', actor_character_id: officerId, note: `Vizsgálati szint: ${next}` }).execute();
    await this.crime.evLog(t, e.id, `VIZSGALAT_${next}`, officerId, `Eset: ${pc.public_id}; új tény: ${newly.length}`);
    return { evidence: e.public_id, level: next, newFacts: newly, note: newly.length ? null : 'A vizsgálat nem hozott újabb eredményt.' };
  }

  /** MDT: a rendőr által elérhető bűnözési nyomok – CSAK a felfedett tényekkel */
  async list(u: AuthUser, cid: string) {
    const { c: off } = await this.c.k.state.ic(u, cid, 'police.evidence', { type: 'POLICE', duty: true });
    const rows = (await sql<any>`SELECT ce.id, ce.public_id, ce.kind, ce.status, ce.quality, ce.created_at, ce.retention_until, ce.storage, ce.district, l.name AS location, pc.public_id AS case_id, ev.public_id AS case_evidence, ev.status AS case_status, ev.case_id AS case_uuid
      FROM crime_evidence ce LEFT JOIN map_locations l ON l.id = ce.location_id LEFT JOIN evidence ev ON ev.id = ce.case_evidence_id LEFT JOIN police_cases pc ON pc.id = ev.case_id
      WHERE ce.status <> 'UNCOLLECTED' AND (EXISTS (SELECT 1 FROM crime_evidence_access a WHERE a.evidence_id = ce.id AND a.character_id = ${off.id})
        OR EXISTS (SELECT 1 FROM case_participants cp WHERE cp.case_id = ev.case_id AND cp.character_id = ${off.id} AND cp.role = 'OFFICER')
        OR pc.lead_character_id = ${off.id}) ORDER BY ce.created_at DESC LIMIT 200`.execute(this.db)).rows;
    const out = [];
    for (const r of rows) {
      const facts = (await sql<any>`SELECT f.fact_kind, f.value, f.reveal_level FROM crime_evidence_reveals rv JOIN crime_evidence_facts f ON f.id = rv.fact_id WHERE rv.case_id = ${r.case_uuid} AND f.evidence_id = ${r.id} ORDER BY f.reveal_level, f.id`.execute(this.db)).rows;
      const log = await this.db.selectFrom('crime_evidence_log as g').leftJoin('characters as c', 'c.id', 'g.actor_character_id').select(['g.action', 'g.note', 'g.created_at', 'c.public_id as actor', 'g.hash']).where('g.evidence_id', '=', r.id).orderBy('g.id').execute();
      out.push({ id: r.public_id, kind: r.kind, kindHu: KIND_HU[r.kind], status: r.status, quality: r.quality, collectedAt: r.created_at, retentionUntil: r.retention_until, storage: r.storage, district: r.district, location: r.location,
        case: r.case_id, caseEvidence: r.case_evidence, caseEvidenceStatus: r.case_status, facts: facts.map((f: any) => ({ fact: FACT_HU[f.fact_kind], value: f.value, level: f.reveal_level })), handling: log });
    }
    return { items: out };
  }
  /** kifejezett hozzáférés megadása (eset vezetője vagy a begyűjtő) – indoklással, naplózva */
  async grant(u: AuthUser, d: { characterId: string; evidence: string; officer: string; reason: string }) {
    const { c: off } = await this.c.k.state.ic(u, d.characterId, 'police.evidence', { type: 'POLICE', duty: true });
    this.c.assert(d.reason && d.reason.trim().length >= 5, 'REASON_REQUIRED', 'Indoklás kötelező.');
    return this.c.tx(async (t) => {
      const e = await this.requireAccess(t, off.id, d.evidence);
      const lead = await t.selectFrom('police_cases').select('lead_character_id').where('id', '=', e.case_id).executeTakeFirst();
      this.c.assert(lead?.lead_character_id === off.id || e.collected_by_character_id === off.id, 'NOT_LEAD', 'Hozzáférést csak az eset vezetője vagy a begyűjtő adhat.', 'forbidden');
      const target = await this.c.k.activeChar(d.officer, t);
      await t.insertInto('crime_evidence_access').values({ evidence_id: e.id, character_id: target.id, granted_by: off.id, reason: d.reason.trim().slice(0, 300) }).onConflict((oc: any) => oc.doNothing()).execute();
      await this.crime.evLog(t, e.id, 'HOZZAFERES', off.id, `${target.public_id}: ${d.reason.trim().slice(0, 120)}`);
      return { ok: true };
    });
  }
  /** a bizonyítékkezelési előzmény hash-láncának ellenőrzése (manipuláció kimutatása) */
  async verifyLog(ref: string) {
    const e = await this.db.selectFrom('crime_evidence').select(['id']).where('public_id', '=', String(ref).toUpperCase()).executeTakeFirst();
    if (!e) throw notFound('EVIDENCE_NOT_FOUND', 'Nincs ilyen bizonyíték.');
    const rows = await this.db.selectFrom('crime_evidence_log').selectAll().where('evidence_id', '=', e.id).orderBy('id').execute();
    let prev = 'GENESIS'; for (const r of rows) { if (r.prev_hash !== prev) return { ok: false, brokenAt: r.id }; prev = r.hash; }
    return { ok: true, entries: rows.length };
  }
}
void bad;
