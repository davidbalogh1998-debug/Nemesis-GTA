/**
 * CORE 8.0 – nyomozás (a 4.0 police_cases + 7.0 bizonyítékrendszer bővítése) és virtuális kamerarendszer.
 * Csak fiktív játékadat: a „ujjlenyomat” / „DNS” egy játékon belül generált véletlen azonosító; egyezést csak a SZABÁLYOSAN
 * (előállításkor) rögzített mintákkal lehet keresni. A rendőr nem látja a bűnözők titkos tagságát, küldetéseit, hírnevét.
 * Kamera: csak játékbeli eseménymetaadat (valós kép, élő videó, játékos-gép megfigyelése NINCS).
 */
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { createHash } from 'crypto';
import { PoliceCore } from './police.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { mockAdapterAllowed } from '../config/config';

@Injectable()
export class InvestigationService {
  constructor(private p: PoliceCore) {}
  private get db() { return this.p.db; }

  async assign(u: AuthUser, ref: string, d: { characterId: string; target: string; role: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.investigate', { module: 'police.investigation' });
    return this.p.tx(async (t) => {
      const pc = await this.p.caseByRef(t, ref); await this.p.caseAccess(t, o, pc, true);
      if (!o.perms.has('police.investigate.lead') && pc.lead_character_id !== o.c.id) throw forbidden('LEAD_ONLY', 'Nyomozót az ügy vezetője vagy nyomozásvezetési joggal rendelkező jelölhet ki.');
      const tc = await this.p.subject(d.target, t);
      if (!(await this.p.k.state.memberships(tc.id, t)).some((m: any) => m.institution_id === pc.institution_id)) throw bad('NOT_MEMBER', 'A célszemély nem az intézmény tagja.');
      const role = ['VEZETO_NYOMOZO', 'NYOMOZO', 'HELYSZINELO', 'ELEMZO'].includes(String(d.role)) ? String(d.role) : 'NYOMOZO';
      try { await t.insertInto('case_assignments').values({ case_id: pc.id, character_id: tc.id, role, assigned_by_character_id: o.c.id }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_ASSIGNED', 'Már hozzá van rendelve.'); throw e; }
      if (role === 'VEZETO_NYOMOZO') await t.updateTable('police_cases').set({ lead_character_id: tc.id, status: pc.status === 'OPEN' ? 'INVESTIGATING' : pc.status }).where('id', '=', pc.id).execute();
      await this.p.timeline(t, pc.id, 'NYOMOZO', `Nyomozó kijelölve: ${tc.last_name} ${tc.first_name} (${role})`, null, o.c.id);
      return { ok: true };
    });
  }
  /** nyomozati idővonal: a 4.0 jegyzetek, bizonyítékok, vallomások + 8.0 események, intézkedések – egy idősorban */
  async timeline(u: AuthUser, ref: string, cid: string) {
    const o = await this.p.officer(u, cid, 'police.investigate', { module: 'police.investigation' });
    const pc = await this.p.caseByRef(this.db, ref); await this.p.caseAccess(this.db, o, pc, false);
    const rows = (await sql<any>`
      SELECT created_at AS at, kind, text, ref FROM case_timeline WHERE case_id = ${pc.id}
      UNION ALL SELECT created_at, 'JEGYZET', text, NULL FROM case_notes WHERE case_id = ${pc.id}
      UNION ALL SELECT created_at, 'BIZONYITEK', kind || ': ' || description, public_id FROM evidence WHERE case_id = ${pc.id}
      UNION ALL SELECT created_at, 'VALLOMAS', left(text, 200), public_id FROM statements WHERE case_id = ${pc.id}
      ORDER BY 1`.execute(this.db)).rows;
    return { case: { id: pc.public_id, title: pc.title, status: pc.status, closureReason: pc.closure_reason },
      investigators: (await sql<any>`SELECT c.public_id, c.last_name || ' ' || c.first_name AS name, a.role FROM case_assignments a JOIN characters c ON c.id = a.character_id WHERE a.case_id = ${pc.id} AND a.ended_at IS NULL`.execute(this.db)).rows,
      items: rows };
  }
  /** fiktív minta-összevetés: a nyomból kapott azonosító egyezik-e SZABÁLYOSAN rögzített mintával (naplózott lekérdezés) */
  async bioMatch(u: AuthUser, d: { characterId: string; bioId: string; caseId: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.lab', { module: 'police.investigation' });
    return this.p.tx(async (t) => {
      const pc = await this.p.caseByRef(t, d.caseId); await this.p.caseAccess(t, o, pc, true);
      const id = String(d.bioId || '').toUpperCase().trim();
      this.p.assert(/^(UJJ|DNS)-[0-9A-F]{4}-[0-9A-F]{4}$/.test(id), 'BAD_ID', 'Fiktív azonosító formátum: UJJ-XXXX-XXXX vagy DNS-XXXX-XXXX.');
      const kind = id.startsWith('UJJ') ? 'UJJLENYOMAT' : 'DNS';
      const r = (await sql<any>`SELECT c.public_id, c.last_name || ' ' || c.first_name AS name, r.created_at AS recorded_at FROM character_bio_ids b JOIN police_bio_records r ON r.character_id = b.character_id AND r.kind = ${kind}
        JOIN characters c ON c.id = b.character_id WHERE ${kind === 'UJJLENYOMAT' ? sql`b.fingerprint_id` : sql`b.dna_id`} = ${id}`.execute(t)).rows[0];
      await this.p.k.state.logQuery(t, u, o.c.id, o.m.institution_id, `BIO_${kind}`, `${pc.public_id}:${id}`, r ? 1 : 0);
      await this.p.timeline(t, pc.id, 'MINTA_OSSZEVETES', r ? `Egyezés: ${id} → ${r.name}` : `Nincs egyezés a nyilvántartásban: ${id}`, id, o.c.id);
      return r ? { match: true, person: { id: r.public_id, name: r.name }, recordedAt: r.recorded_at } : { match: false, note: 'Nincs egyezés a rendőrségi nyilvántartásban (a minta csak előállításkor kerül be).' };
    });
  }
  async photo(u: AuthUser, ref: string, d: { characterId: string; uploadRef: string; caption: string; evidence?: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.investigate', { module: 'police.investigation' });
    return this.p.tx(async (t) => {
      const pc = await this.p.caseByRef(t, ref); await this.p.caseAccess(t, o, pc, true);
      const up = (await sql<any>`SELECT id FROM files WHERE id::text = ${String(d.uploadRef)} AND owner_user_id = ${u.id} AND kind = 'IMAGE' AND scan_status = 'CLEAN' AND deleted_at IS NULL AND NOT quarantined LIMIT 1`.execute(t)).rows[0];
      if (!up) throw bad('UPLOAD_NOT_FOUND', 'Csak a Connectbe feltöltött, víruskereséssel ellenőrzött játékbeli kép csatolható.');
      const pid = await this.p.nextId('FOT', t);
      await t.insertInto('evidence_photos').values({ public_id: pid, case_id: pc.id, evidence_id: null, upload_ref: String(d.uploadRef), caption: String(d.caption || '').slice(0, 300), taken_by_character_id: o.c.id }).execute();
      await this.p.timeline(t, pc.id, 'FOTO', `Játékbeli fotó csatolva: ${d.caption}`, pid, o.c.id);
      return { ok: true, id: pid };
    });
  }
  /** bizonyíték-kezelési lánc: a 4.0 bizonyíték minden változása (hash-láncolt auditnapló) */
  async chain(u: AuthUser, ref: string, cid: string) {
    const o = await this.p.officer(u, cid, 'police.investigate', { module: 'police.investigation' });
    const e = await this.db.selectFrom('evidence as e').innerJoin('police_cases as pc', 'pc.id', 'e.case_id').select(['e.id', 'e.public_id', 'pc.institution_id']).where('e.public_id', '=', String(ref).toUpperCase()).executeTakeFirst();
    if (!e || e.institution_id !== o.m.institution_id) throw notFound('EVIDENCE_NOT_FOUND', 'Nincs ilyen bizonyíték.');
    return { evidence: e.public_id, items: (await sql<any>`SELECT op, old_row->>'status' AS old_status, new_row->>'status' AS new_status, db_user, hash, created_at FROM evidence_audit WHERE evidence_id = ${e.id} ORDER BY id`.execute(this.db)).rows };
  }
  /** a teljes bizonyíték-auditlánc ellenőrzése (manipuláció kimutatása) */
  async verifyEvidence() {
    const rows = (await sql<any>`SELECT id, evidence_id, op, old_row::text o, new_row::text n, prev_hash, hash FROM evidence_audit ORDER BY id`.execute(this.db)).rows;
    let prev = 'GENESIS'; const broken: number[] = [];
    for (const r of rows) {
      const h = createHash('sha256').update(`${prev}|${r.evidence_id}|${r.op}|${r.o || ''}|${r.n}`, 'utf8').digest('hex');
      if (r.prev_hash !== prev || r.hash !== h) broken.push(Number(r.id));
      prev = r.hash;
    }
    return { ok: !broken.length, checked: rows.length, broken: broken.slice(0, 50) };
  }
  async forward(u: AuthUser, ref: string, d: { characterId: string; note: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.investigate', { module: 'police.investigation' });
    return this.p.tx(async (t) => {
      const pc = await this.p.caseByRef(t, ref); await this.p.caseAccess(t, o, pc, true);
      if (!['OPEN', 'INVESTIGATING'].includes(pc.status)) throw conflict('BAD_STATE', 'Csak nyitott / nyomozás alatti ügy továbbítható.');
      await t.updateTable('police_cases').set({ status: 'SUBMITTED', forwarded_at: new Date() } as any).where('id', '=', pc.id).execute();
      await this.p.timeline(t, pc.id, 'UGYESZI_TOVABBITAS', `Ügyészségnek továbbítva: ${String(d.note || '').slice(0, 300)}`, null, o.c.id);
      return { ok: true };
    });
  }
  async close(u: AuthUser, ref: string, d: { characterId: string; reason: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.investigate', { module: 'police.investigation' });
    this.p.assert(d.reason && d.reason.trim().length >= 10, 'REASON_REQUIRED', 'A lezárás indoklása kötelező (min. 10 karakter).');
    return this.p.tx(async (t) => {
      const pc = await this.p.caseByRef(t, ref); await this.p.caseAccess(t, o, pc, true);
      if (!o.perms.has('police.investigate.lead') && pc.lead_character_id !== o.c.id) throw forbidden('LEAD_ONLY', 'Az ügyet a vezetője vagy nyomozásvezető zárhatja le.');
      if (pc.status === 'CLOSED') throw conflict('ALREADY_CLOSED', 'Az ügy már lezárult.');
      await t.updateTable('police_cases').set({ status: 'CLOSED', closure_reason: d.reason.trim().slice(0, 500), closed_at: new Date() } as any).where('id', '=', pc.id).execute();
      await this.p.timeline(t, pc.id, 'LEZARAS', `Ügy lezárva: ${d.reason.trim()}`, null, o.c.id);
      return { ok: true };
    });
  }

  // ---------- kamerák ----------
  async cameras(u: AuthUser, cid: string) {
    const o = await this.p.officer(u, cid, 'police.camera', { module: 'police.cameras' });
    await this.db.insertInto('camera_access_log').values({ character_id: o.c.id, action: 'LIST' }).execute();
    return { items: (await sql<any>`SELECT c.code, c.name, c.kind, c.district, c.x, c.y, c.retention_days, c.active, l.public_id AS location FROM cctv_cameras c LEFT JOIN map_locations l ON l.id = c.location_id ORDER BY c.code`.execute(this.db)).rows };
  }
  async recordings(u: AuthUser, cid: string, q: { camera?: string; from?: string }) {
    const o = await this.p.officer(u, cid, 'police.camera', { module: 'police.cameras' });
    const cam = q.camera ? await this.db.selectFrom('cctv_cameras').select('id').where('code', '=', String(q.camera).toUpperCase()).executeTakeFirst() : null;
    await this.db.insertInto('camera_access_log').values({ character_id: o.c.id, camera_id: cam?.id || null, action: 'VIEW_RECORDINGS' }).execute();
    return { note: 'Felvétel-esemény (metaadat). A tényleges játékbeli kép csak hiteles játékadapterrel érhető el – hamis élő videó nincs.',
      items: (await sql<any>`SELECT r.public_id, r.source_kind, r.event_kind, r.occurred_at, r.meta, r.source, r.retain_until, r.purged_at, c.code AS camera, u.callsign AS unit, pc.public_id AS case
        FROM camera_recordings r LEFT JOIN cctv_cameras c ON c.id = r.cctv_camera_id LEFT JOIN dispatch_units u ON u.id = r.unit_id LEFT JOIN police_cases pc ON pc.id = r.case_id
        WHERE ${cam ? sql`r.cctv_camera_id = ${cam.id}` : sql`true`} ORDER BY r.id DESC LIMIT 200`.execute(this.db)).rows };
  }
  /** testkamera be/ki (szolgálatban) – eseménymetaadat a webről; a felvétel tartalma adapterfüggő */
  async bodycam(u: AuthUser, d: { characterId: string; event: 'START' | 'STOP'; note?: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.mdt', { module: 'police.cameras' });
    if (!(await this.db.selectFrom('police_equipment_checkouts').select('id').where('character_id', '=', o.c.id).where('asset_code', '=', 'NMS-RND-TESTKAM').where('returned_at', 'is', null).executeTakeFirst()))
      throw forbidden('EQUIPMENT_REQUIRED', 'Testkamerát előbb ki kell venni.');
    const un = (await sql<any>`SELECT unit_id FROM dispatch_unit_members WHERE character_id = ${o.c.id} AND left_at IS NULL`.execute(this.db)).rows[0];
    const pid = await this.p.nextId('FEL');
    await this.db.insertInto('camera_recordings').values({ public_id: pid, source_kind: 'TESTKAMERA', unit_id: un?.unit_id || null, officer_character_id: o.c.id, event_kind: d.event === 'STOP' ? 'TESTKAMERA_STOP' : 'TESTKAMERA_START',
      occurred_at: new Date(), meta: JSON.stringify({ note: String(d.note || '').slice(0, 200) }), source: 'WEB', retain_until: new Date(Date.now() + (await this.p.int('camera_retention_days')) * 86400000) }).execute();
    return { ok: true, id: pid };
  }
  /** Game Bridge: CAMERA_EVENT – térfigyelő / autókamera / testkamera / rendszámolvasó eseménye (Mock csak fejlesztői környezetben) */
  async bridgeCamera(client: any, ev: any) {
    const p = ev.payload || {}; const src = client.mode === 'MOCK' ? 'MOCK_ADAPTER' : 'GAME_BRIDGE';
    if (client.mode === 'MOCK' && !mockAdapterAllowed()) throw forbidden('BRIDGE_MOCK_DISABLED', 'A szimulált adapter éles környezetben nem fér hozzá semmilyen adathoz.');
    await this.p.k.requireModule('police.cameras', 'a kamerarendszer');
    const kind = String(p.sourceKind || 'TERFIGYELO').toUpperCase();
    if (!['TERFIGYELO', 'TESTKAMERA', 'AUTOKAMERA', 'RENDSZAMOLVASO'].includes(kind)) throw bad('BRIDGE_PAYLOAD', 'Ismeretlen kamerafajta.');
    const cam = p.camera ? await this.db.selectFrom('cctv_cameras').selectAll().where('code', '=', String(p.camera).toUpperCase()).where('active', '=', true).executeTakeFirst() : null;
    const unit = p.unit ? await this.db.selectFrom('dispatch_units').select(['id']).where('callsign', '=', String(p.unit).toUpperCase()).where('disbanded_at', 'is', null).executeTakeFirst() : null;
    if (!cam && !unit) throw notFound('SOURCE_NOT_FOUND', 'Ismeretlen kamera vagy egység.');
    const days = cam?.retention_days || (await this.p.int('camera_retention_days'));
    const meta: any = {}; for (const k of ['description', 'district', 'vehicleColor', 'direction']) if (p[k] != null) meta[k] = String(p[k]).slice(0, 200); // személyazonosság NEM
    const pid = await this.p.nextId('FEL');
    const r = await this.db.insertInto('camera_recordings').values({ public_id: pid, external_event_id: String(ev.eventId), source_kind: kind, cctv_camera_id: cam?.id || null, unit_id: unit?.id || null, event_kind: String(p.eventKind || 'ESEMENY').slice(0, 40),
      occurred_at: p.at ? new Date(p.at) : new Date(), meta: JSON.stringify(meta), source: src, retain_until: new Date(Date.now() + days * 86400000) }).onConflict((oc: any) => oc.column('external_event_id').doNothing()).returning('public_id').executeTakeFirst();
    return { ok: true, id: r?.public_id || null, replayed: !r };
  }
  /** felvétel-esemény bizonyítékhoz rendelése: 4.0 esetbizonyíték lesz, a megőrzési idő a törlés alól kikerül */
  async attachRecording(u: AuthUser, id: string, d: { characterId: string; caseId: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.camera', { module: 'police.cameras' });
    return this.p.tx(async (t) => {
      const r = await t.selectFrom('camera_recordings').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
      if (!r) throw notFound('NOT_FOUND', 'Nincs ilyen felvétel-esemény.');
      if (r.purged_at) throw conflict('PURGED', 'A felvétel megőrzési ideje lejárt, törölve.');
      if (r.evidence_id) return { ok: true, replayed: true };
      const pc = await this.p.caseByRef(t, d.caseId); await this.p.caseAccess(t, o, pc, true);
      const e = await t.insertInto('evidence').values({ public_id: await this.p.k.state.nextId(t, 'BIZ'), case_id: pc.id, kind: 'KAMERAFELVETEL', description: `Kamerafelvétel-esemény ${r.public_id} (${r.source_kind}, ${new Date(r.occurred_at).toLocaleString('hu-HU')})`, location: 'Digitális tár', collected_by_character_id: o.c.id }).returning(['id', 'public_id']).executeTakeFirstOrThrow();
      await t.updateTable('camera_recordings').set({ case_id: pc.id, evidence_id: e.id }).where('id', '=', r.id).execute();
      await t.insertInto('camera_access_log').values({ character_id: o.c.id, recording_id: r.id, action: 'ATTACH', reason: pc.public_id }).execute();
      await this.p.timeline(t, pc.id, 'KAMERA', `Kamerafelvétel-esemény bizonyítékként: ${r.public_id}`, e.public_id, o.c.id);
      return { ok: true, evidence: e.public_id };
    });
  }
  async addCctv(u: AuthUser, d: { characterId?: string; code: string; name: string; kind?: string; location?: string; x?: number; y?: number; district?: string; retentionDays?: number }, owner = false) {
    if (!owner) await this.p.officer(u, d.characterId!, 'police.camera', { module: 'police.cameras' });
    const loc = d.location ? await this.db.selectFrom('map_locations').select(['id', 'x', 'y', 'district']).where('public_id', '=', String(d.location).toUpperCase()).executeTakeFirst() : null;
    try { await this.db.insertInto('cctv_cameras').values({ code: String(d.code).toUpperCase().slice(0, 30), name: String(d.name).slice(0, 100), kind: d.kind === 'RENDSZAMOLVASO' ? 'RENDSZAMOLVASO' : 'TERFIGYELO', location_id: loc?.id || null,
      x: d.x ?? loc?.x ?? null, y: d.y ?? loc?.y ?? null, district: d.district || loc?.district || null, retention_days: Math.max(1, Math.min(365, Number(d.retentionDays || (await this.p.int('camera_retention_days'))))) }).execute(); }
    catch (e: any) { if (e?.code === '23505') throw conflict('CODE_TAKEN', 'Ez a kamerakód már létezik.'); throw e; }
    await this.p.audit('police.camera.add', u, 'cctv_camera', d.code, { owner });
    return { ok: true };
  }
  /** megőrzési idő lejárta: a metaadat törlődik (a bizonyítékhoz rendelt felvétel megmarad) */
  async purge() {
    const r = await this.db.updateTable('camera_recordings').set({ purged_at: new Date(), meta: '{}' }).where('purged_at', 'is', null).where('evidence_id', 'is', null).where('retain_until', '<', new Date()).executeTakeFirst();
    return { purged: Number(r.numUpdatedRows) };
  }
}
