/**
 * CORE 8.0 – közlekedésrendészet: igazoltatás, okmány- és biztosítás-ellenőrzés, traffipax-nyilvántartás, sebességmérési és
 * rendszámfelismerési esemény (élesben csak hiteles játékadapterből), körözött járművek, bírság (a 4.0 bírság- és büntetőpont-rendszere),
 * baleseti jegyzőkönyv, járműlefoglalás, autómentő, telephely, szabályozott kiadás (NFt-díj a főkönyvön).
 */
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { PoliceCore } from './police.core';
import { PoliceService } from '../state/police.service';
import { DispatchService } from '../state/dispatch.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { mockAdapterAllowed } from '../config/config';

@Injectable()
export class TrafficService {
  /** CORE 9.0: autómentő-megrendelés horog (WorkforceModule állítja be) */
  static towHook: ((t: any, o: { vehicleId: string; impoundPublicId: string; officerCharId: string }) => Promise<string | null>) | null = null;
  constructor(private p: PoliceCore, private police: PoliceService, private dispatch: DispatchService) {}
  private get db() { return this.p.db; }
  private async qlog(t: any, o: any, u: AuthUser, kind: string, q: string, n: number) { await this.p.k.state.logQuery(t, u, o.c.id, o.m.institution_id, kind, q, n); }
  /** körözés / lopás / lefoglalás – közös „körözött jármű” ellenőrzés (OOC adat nélkül) */
  async wantedReason(t: any, vehicleId: string | null) {
    if (!vehicleId) return null;
    const b = await t.selectFrom('bolos').select('public_id').where('vehicle_id', '=', vehicleId).where('status', '=', 'ACTIVE').executeTakeFirst();
    if (b) return `Körözött jármű (${b.public_id})`;
    const s = (await sql<any>`SELECT status FROM vehicle_crime_status WHERE vehicle_id = ${vehicleId}`.execute(t)).rows[0];
    // metagaming ellen: a még be nem jelentett lopás (STOLEN) a rendőrség számára RP-ben ismeretlen – csak a bejelentett (WANTED) találat
    if (s && s.status === 'WANTED') return 'Lopottként bejelentett, körözött jármű';
    return null;
  }

  // ---------- igazoltatás ----------
  async stop(u: AuthUser, d: { characterId: string; subject: string; plate?: string; reason: string; legalBasis: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.traffic', { module: 'police.traffic' });
    this.p.assert(d.reason && d.reason.trim().length >= 3 && d.legalBasis && d.legalBasis.trim().length >= 3, 'LEGAL_BASIS_REQUIRED', 'Az igazoltatás oka és jogalapja kötelező.');
    return this.p.tx(async (t) => {
      const s = await this.p.subject(d.subject, t); await this.p.assertNotSelf(o, s);
      const v = d.plate ? await t.selectFrom('vehicles').select(['id']).where('plate', '=', String(d.plate).toUpperCase()).executeTakeFirst() : null;
      if (d.plate && !v) throw notFound('PLATE_NOT_FOUND', 'Nincs ilyen rendszám.');
      const un = (await sql<any>`SELECT unit_id FROM dispatch_unit_members WHERE character_id = ${o.c.id} AND left_at IS NULL`.execute(t)).rows[0];
      const pid = await this.p.nextId('IGZ', t);
      try { await t.insertInto('traffic_stops').values({ public_id: pid, officer_character_id: o.c.id, unit_id: un?.unit_id || null, subject_character_id: s.id, vehicle_id: v?.id || null, reason: d.reason.trim().slice(0, 300), legal_basis: d.legalBasis.trim().slice(0, 300) }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('STOP_OPEN', 'A személy igazoltatása már folyamatban van.'); throw e; }
      await this.p.audit('police.traffic.stop', u, 'character', s.public_id, { stop: pid, legalBasis: d.legalBasis }, t);
      return { ok: true, id: pid };
    });
  }
  /** okmány- / biztosítás- / körözés-ellenőrzés – az eredmény a meglévő okmány-, jogosítvány- és járműnyilvántartásból, naplózva */
  async check(u: AuthUser, id: string, d: { characterId: string; kind: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.traffic', { module: 'police.traffic' });
    const kind = String(d.kind).toUpperCase();
    return this.p.tx(async (t) => {
      const st = await t.selectFrom('traffic_stops').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
      if (!st || st.officer_character_id !== o.c.id) throw notFound('STOP_NOT_FOUND', 'Nincs ilyen saját igazoltatásod.');
      if (st.status !== 'OPEN') throw conflict('STOP_CLOSED', 'Az igazoltatás lezárult.');
      const doc = async (type: string, charId?: string, vehId?: string) => (await sql<any>`SELECT public_id, status, expires_at FROM documents WHERE type_code ${sql.raw(type.endsWith('%') ? 'LIKE' : '=')} ${type}
        AND ${charId ? sql`character_id = ${charId}` : sql`vehicle_id = ${vehId}`} ORDER BY issued_at DESC LIMIT 1`.execute(t)).rows[0] || null;
      let res: any;
      if (kind === 'SZEMELYI') { const x = await doc('SZEMELYI', st.subject_character_id); const c = await this.p.subject(st.subject_character_id, t); res = { valid: !!x && x.status === 'VALID' && (!x.expires_at || new Date(x.expires_at) > new Date()), document: x?.public_id || null, name: `${c.last_name} ${c.first_name}`, id: c.public_id }; }
      else if (kind === 'JOGOSITVANY') {
        const l = (await sql<any>`SELECT type, status, expires_at, suspended_until FROM character_licenses WHERE character_id = ${st.subject_character_id} AND type LIKE 'JOGOSITVANY_%' ORDER BY issued_at DESC`.execute(t)).rows;
        const pts = (await sql<any>`SELECT COALESCE(sum(points),0)::int p FROM license_points WHERE character_id = ${st.subject_character_id} AND expires_at > now()`.execute(t)).rows[0].p;
        res = { valid: l.some((x: any) => x.status === 'VALID' && (!x.expires_at || new Date(x.expires_at) > new Date())), categories: l.map((x: any) => ({ type: x.type, status: x.status })), points: pts };
      } else if (kind === 'FORGALMI' || kind === 'BIZTOSITAS' || kind === 'KOROZES') {
        if (!st.vehicle_id) throw bad('NO_VEHICLE', 'Ehhez az igazoltatáshoz nincs jármű rögzítve.');
        const v = await t.selectFrom('vehicles').select(['plate', 'registration_status', 'insured_until', 'inspection_valid_until', 'status']).where('id', '=', st.vehicle_id).executeTakeFirstOrThrow();
        if (kind === 'FORGALMI') { const f = await doc('FORGALMI', undefined, st.vehicle_id); res = { valid: v.registration_status === 'ACTIVE' && (!v.inspection_valid_until || new Date(v.inspection_valid_until) > new Date()), registration: v.registration_status, inspectionValidUntil: v.inspection_valid_until, document: f?.public_id || null }; }
        else if (kind === 'BIZTOSITAS') res = { valid: !!v.insured_until && new Date(v.insured_until) > new Date(), insuredUntil: v.insured_until };
        else { const w = await this.wantedReason(t, st.vehicle_id); res = { wanted: !!w, reason: w }; }
      } else throw bad('BAD_KIND', 'Ellenőrzés: SZEMELYI, JOGOSITVANY, FORGALMI, BIZTOSITAS, KOROZES.');
      await t.updateTable('traffic_stops').set({ checks: sql`checks || ${JSON.stringify({ [kind]: { ...res, at: new Date() } })}::jsonb` }).where('id', '=', st.id).execute();
      await this.qlog(t, o, u, `TRAFFIC_${kind}`, st.public_id, 1);
      return { ok: true, kind, result: res };
    });
  }
  async closeStop(u: AuthUser, id: string, d: { characterId: string; outcome: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.traffic', { module: 'police.traffic' });
    const r = await this.db.updateTable('traffic_stops').set({ status: 'CLOSED', outcome: String(d.outcome || 'Intézkedés nélkül').slice(0, 300), closed_at: new Date() })
      .where('public_id', '=', String(id).toUpperCase()).where('officer_character_id', '=', o.c.id).where('status', '=', 'OPEN').returning('id').executeTakeFirst();
    if (!r) throw notFound('STOP_NOT_FOUND', 'Nincs ilyen nyitott saját igazoltatásod.');
    return { ok: true };
  }
  /** közlekedési bírság – a 4.0 helyszíni bírsága (tényállás-tartomány, büntetőpont, határ elérésekor jogosítvány-visszavonás), idempotens */
  async fine(u: AuthUser, d: { characterId: string; stop?: string; target: string; lawCode: string; amount: string; reason: string; plate?: string; idempotencyKey: string }) {
    await this.p.officer(u, d.characterId, 'police.traffic', { module: 'police.traffic' });
    this.p.assert(d.idempotencyKey, 'KEY_REQUIRED', 'idempotencyKey kötelező.');
    return this.p.tx(async (t) => {
      await this.p.k.lock(t, `traffic-fine:${d.idempotencyKey}`);
      const key = `traffic:${String(d.idempotencyKey).slice(0, 80)}`;
      const prev = await t.selectFrom('fines').select('public_id').where('idempotency_key' as any, '=', key).executeTakeFirst();
      if (prev) return { ok: true, publicId: prev.public_id, replayed: true };
      const r = await this.police.issueFine(u, { characterId: d.characterId, target: d.target, lawCode: d.lawCode, amount: d.amount, reason: String(d.reason).slice(0, 300), plate: d.plate, idempotencyKey: key });
      if (d.stop) await t.updateTable('traffic_stops').set({ checks: sql`checks || ${JSON.stringify({ BIRSAG: { fine: r.publicId } })}::jsonb` }).where('public_id', '=', String(d.stop).toUpperCase()).execute();
      return { ...r, replayed: false };
    });
  }

  // ---------- traffipax és rendszámfelismerés ----------
  async cameras(u: AuthUser, cid: string) {
    await this.p.officer(u, cid, 'police.traffic', { module: 'police.traffic' });
    return { items: await this.db.selectFrom('traffic_cameras').selectAll().orderBy('code').execute() };
  }
  async addCamera(u: AuthUser, d: { characterId: string; code: string; kind: 'FIX' | 'MOBIL'; name: string; location?: string; x?: number; y?: number; speedLimit: number }) {
    const o = await this.p.officer(u, d.characterId, 'police.traffic.camera', { module: 'police.traffic' });
    const loc = d.location ? await this.db.selectFrom('map_locations').select(['id', 'x', 'y']).where('public_id', '=', String(d.location).toUpperCase()).executeTakeFirst() : null;
    try { await this.db.insertInto('traffic_cameras').values({ code: String(d.code).toUpperCase().slice(0, 30), kind: d.kind === 'MOBIL' ? 'MOBIL' : 'FIX', name: String(d.name).slice(0, 100), location_id: loc?.id || null,
      x: d.x ?? loc?.x ?? null, y: d.y ?? loc?.y ?? null, speed_limit: Number(d.speedLimit), deployed_by_character_id: o.c.id }).execute(); }
    catch (e: any) { if (e?.code === '23505') throw conflict('CODE_TAKEN', 'Ez a kamerakód már létezik.'); if (e?.code === '23514') throw bad('BAD_LIMIT', 'Sebességhatár 10–250.'); throw e; }
    await this.p.audit('police.traffic.camera.add', u, 'traffic_camera', d.code, { kind: d.kind, limit: d.speedLimit });
    return { ok: true };
  }
  /** Mock adapter csak teszt-fiók járművére küldhet eseményt; élesben (production) a Mock egyáltalán nem fér hozzá semmihez */
  private async adapterGuard(client: any, vehicle: any) {
    if (client.mode !== 'MOCK') return;
    if (!mockAdapterAllowed()) throw forbidden('BRIDGE_MOCK_DISABLED', 'A szimulált adapter éles környezetben nem fér hozzá semmilyen adathoz.');
    if (vehicle?.owner_character_id) {
      const ok = (await sql<any>`SELECT u.is_test FROM characters c JOIN users u ON u.id = c.user_id WHERE c.id = ${vehicle.owner_character_id}`.execute(this.db)).rows[0]?.is_test;
      if (!ok) throw forbidden('MOCK_LIVE_ACCOUNT', 'A Mock Game Adapter éles játékos járművére nem küldhet eseményt.');
    }
  }
  async bridgeSpeed(client: any, ev: any) {
    const p = ev.payload || {}; const src = client.mode === 'MOCK' ? 'MOCK_ADAPTER' : 'GAME_BRIDGE';
    await this.p.k.requireModule('police.traffic', 'a sebességmérés');
    const cam = await this.db.selectFrom('traffic_cameras').selectAll().where('code', '=', String(p.camera || '').toUpperCase()).where('active', '=', true).executeTakeFirst();
    if (!cam) throw notFound('CAMERA_NOT_FOUND', 'Nincs ilyen aktív traffipax.');
    const speed = Number(p.speed); if (!(speed > 0 && speed < 500)) throw bad('BRIDGE_PAYLOAD', 'Érvénytelen sebesség.');
    const v = await this.db.selectFrom('vehicles').select(['id', 'owner_character_id']).where('plate', '=', String(p.plate || '').toUpperCase()).executeTakeFirst();
    await this.adapterGuard(client, v);
    const tol = await this.p.int('speed_tolerance_kmh');
    if (speed <= cam.speed_limit + tol) return { ok: true, violation: false };
    const pid = await this.p.nextId('SEB');
    const r = await this.db.insertInto('traffic_speed_events').values({ public_id: pid, external_event_id: String(ev.eventId), camera_id: cam.id, plate: String(p.plate).toUpperCase(), vehicle_id: v?.id || null, speed, speed_limit: cam.speed_limit,
      source: src, status: v ? 'NEW' : 'NO_VEHICLE', occurred_at: p.at ? new Date(p.at) : new Date() }).onConflict((oc: any) => oc.column('external_event_id').doNothing()).returning('public_id').executeTakeFirst();
    return { ok: true, violation: true, id: r?.public_id || null, replayed: !r };
  }
  async speedEvents(u: AuthUser, cid: string) {
    await this.p.officer(u, cid, 'police.traffic', { module: 'police.traffic' });
    return { items: (await sql<any>`SELECT e.public_id, e.plate, e.speed, e.speed_limit, e.status, e.source, e.occurred_at, c.code AS camera, c.name AS camera_name FROM traffic_speed_events e JOIN traffic_cameras c ON c.id = e.camera_id ORDER BY e.id DESC LIMIT 200`.execute(this.db)).rows };
  }
  /** a sebességmérési esemény feldolgozása: bírság a jármű tulajdonosának (NKRESZ-1, a tartományon belül), vagy elvetés indoklással – egyszer */
  async processSpeed(u: AuthUser, id: string, d: { characterId: string; action: 'FINE' | 'DISMISS'; reason?: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.traffic', { module: 'police.traffic' });
    const ev = await this.p.tx(async (t) => {
      const e = await t.selectFrom('traffic_speed_events').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
      if (!e) throw notFound('NOT_FOUND', 'Nincs ilyen esemény.');
      if (e.status !== 'NEW') throw conflict('ALREADY_PROCESSED', 'Ezt az eseményt már feldolgozták.');
      await t.updateTable('traffic_speed_events').set({ status: d.action === 'FINE' ? 'FINED' : 'DISMISSED', processed_by_character_id: o.c.id }).where('id', '=', e.id).execute();
      return e;
    });
    if (d.action !== 'FINE') return { ok: true, status: 'DISMISSED' };
    try {
      const v = await this.db.selectFrom('vehicles as v').leftJoin('characters as c', 'c.id', 'v.owner_character_id').select(['c.public_id', 'v.plate']).where('v.id', '=', ev.vehicle_id).executeTakeFirst();
      if (!v?.public_id) throw bad('NO_OWNER', 'A járműnek nincs magánszemély tulajdonosa.');
      const law = (await sql<any>`SELECT fine_min::bigint mn, fine_max::bigint mx FROM laws WHERE code = 'NKRESZ-1' ORDER BY version DESC LIMIT 1`.execute(this.db)).rows[0];
      const over = ev.speed - ev.speed_limit - (await this.p.int('speed_tolerance_kmh'));
      let amt = BigInt(await this.p.int('speed_fine_base')) + BigInt(Math.max(0, over)) * BigInt(await this.p.int('speed_fine_per_kmh'));
      if (amt < BigInt(law.mn)) amt = BigInt(law.mn); if (amt > BigInt(law.mx)) amt = BigInt(law.mx);
      const f = await this.police.issueFine(u, { characterId: d.characterId, target: v.public_id, lawCode: 'NKRESZ-1', amount: amt.toString(), reason: `Traffipax ${ev.public_id}: ${ev.speed} km/h (${ev.speed_limit} km/h helyett)`, plate: v.plate, offenseAt: new Date(ev.occurred_at).toISOString() });
      await this.db.updateTable('traffic_speed_events').set({ fine_id: (await this.db.selectFrom('fines').select('id').where('public_id', '=', f.publicId).executeTakeFirstOrThrow()).id }).where('id', '=', ev.id).execute();
      return { ok: true, status: 'FINED', fine: f.publicId, amount: amt.toString(), licensePoints: f.licensePoints };
    } catch (e) { await this.db.updateTable('traffic_speed_events').set({ status: 'NEW', processed_by_character_id: null }).where('id', '=', ev.id).execute(); throw e; }
  }
  /** rendszámfelismerés (kamera vagy járőregység): találat esetén riasztás – helyadat csak a kamera / egység ismert helyéből, személyazonosság nélkül */
  async bridgePlate(client: any, ev: any) {
    const p = ev.payload || {}; const src = client.mode === 'MOCK' ? 'MOCK_ADAPTER' : 'GAME_BRIDGE';
    await this.p.k.requireModule('police.traffic', 'a rendszámfelismerés');
    const plate = String(p.plate || '').toUpperCase(); if (!plate) throw bad('BRIDGE_PAYLOAD', 'plate kötelező.');
    const cam = p.camera ? await this.db.selectFrom('traffic_cameras').selectAll().where('code', '=', String(p.camera).toUpperCase()).executeTakeFirst() : null;
    const cctv = p.camera && !cam ? await this.db.selectFrom('cctv_cameras').selectAll().where('code', '=', String(p.camera).toUpperCase()).executeTakeFirst() : null;
    const unit = p.unit ? await this.db.selectFrom('dispatch_units').selectAll().where('callsign', '=', String(p.unit).toUpperCase()).where('disbanded_at', 'is', null).executeTakeFirst() : null;
    if (!cam && !cctv && !unit) throw notFound('SOURCE_NOT_FOUND', 'Ismeretlen kamera vagy egység.');
    const v = await this.db.selectFrom('vehicles').select(['id', 'owner_character_id']).where('plate', '=', plate).executeTakeFirst();
    await this.adapterGuard(client, v);
    return this.p.tx(async (t) => {
      const why = await this.wantedReason(t, v?.id || null);
      const r = await t.insertInto('anpr_events').values({ external_event_id: String(ev.eventId), source_kind: unit ? 'EGYSEG' : 'KAMERA', traffic_camera_id: cam?.id || null, cctv_camera_id: cctv?.id || null, unit_id: unit?.id || null,
        plate, vehicle_id: v?.id || null, hit: !!why, hit_reason: why, source: src, occurred_at: p.at ? new Date(p.at) : new Date() }).onConflict((oc: any) => oc.column('external_event_id').doNothing()).returning('id').executeTakeFirst();
      if (!r) return { ok: true, replayed: true };
      let call = null;
      if (why) {
        const x = Number(cam?.x ?? cctv?.x ?? unit?.x ?? 550), y = Number(cam?.y ?? cctv?.y ?? unit?.y ?? 550);
        call = await this.dispatch.create(t, { service: 'POLICE', description: `Rendszámfelismerés – találat: ${plate} (${why})${cam ? ' – ' + cam.name : cctv ? ' – ' + cctv.name : ''}`, x, y, source: 'CAMERA', priority: 2 });
      }
      return { ok: true, hit: !!why, call: (call as any)?.publicId || null };
    });
  }
  async wanted(u: AuthUser, cid: string) {
    await this.p.officer(u, cid, 'police.traffic', { module: 'police.traffic' });
    const rows = (await sql<any>`SELECT v.plate, v.model_code, 'KOROZES' AS kind, b.public_id AS ref, b.description, b.created_at FROM bolos b JOIN vehicles v ON v.id = b.vehicle_id WHERE b.status = 'ACTIVE'
      UNION ALL SELECT v.plate, v.model_code, 'LOPOTT', NULL, 'Lopottként bejelentve', s.updated_at FROM vehicle_crime_status s JOIN vehicles v ON v.id = s.vehicle_id WHERE s.status = 'WANTED' ORDER BY 6 DESC LIMIT 200`.execute(this.db)).rows;
    return { items: rows };
  }
  async anprHits(u: AuthUser, cid: string) {
    await this.p.officer(u, cid, 'police.traffic', { module: 'police.traffic' });
    return { items: (await sql<any>`SELECT a.plate, a.hit, a.hit_reason, a.source_kind, a.source, a.occurred_at, COALESCE(c.name, cc.name, du.callsign) AS at FROM anpr_events a LEFT JOIN traffic_cameras c ON c.id = a.traffic_camera_id
      LEFT JOIN cctv_cameras cc ON cc.id = a.cctv_camera_id LEFT JOIN dispatch_units du ON du.id = a.unit_id ORDER BY a.id DESC LIMIT 200`.execute(this.db)).rows };
  }

  // ---------- baleset ----------
  async accident(u: AuthUser, d: { characterId: string; location: string; x?: number; y?: number; description: string; involved: { person?: string; plate?: string; role?: string }[]; injuries?: boolean; caseId?: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.traffic', { module: 'police.traffic' });
    this.p.assert(d.description && d.description.trim().length >= 10, 'TEXT_REQUIRED', 'A leírás legalább 10 karakter.');
    return this.p.tx(async (t) => {
      const inv: any[] = [];
      for (const x of (d.involved || []).slice(0, 10)) {
        const c = x.person ? await this.p.subject(x.person, t) : null; const v = x.plate ? await t.selectFrom('vehicles').select(['id', 'plate']).where('plate', '=', String(x.plate).toUpperCase()).executeTakeFirst() : null;
        inv.push({ person: c?.public_id || null, name: c ? `${c.last_name} ${c.first_name}` : null, plate: v?.plate || null, role: String(x.role || 'RESZTVEVO').slice(0, 30) });
      }
      const pc = d.caseId ? await this.p.caseByRef(t, d.caseId) : null;
      const pid = await this.p.nextId('BAL', t);
      await t.insertInto('accident_reports').values({ public_id: pid, officer_character_id: o.c.id, case_id: pc?.id || null, location: d.location.slice(0, 200), x: d.x ?? null, y: d.y ?? null, description: d.description.trim().slice(0, 5000), involved: JSON.stringify(inv), injuries: !!d.injuries }).execute();
      await this.p.timeline(t, pc?.id, 'BALESET', `Baleseti jegyzőkönyv: ${pid}`, pid, o.c.id);
      return { ok: true, id: pid };
    });
  }

  // ---------- lefoglalás, autómentő, telephely, kiadás ----------
  async impound(u: AuthUser, d: { characterId: string; plate: string; reason: string; legalBasis: string; tow?: boolean; lot?: string; caseId?: string; holdHours?: number }) {
    const o = await this.p.officer(u, d.characterId, 'police.traffic', { module: 'police.traffic' });
    this.p.assert(d.reason && d.legalBasis && d.legalBasis.trim().length >= 3, 'LEGAL_BASIS_REQUIRED', 'Az ok és a jogalap kötelező.');
    return this.p.tx(async (t) => {
      const v = await t.selectFrom('vehicles').selectAll().where('plate', '=', String(d.plate).toUpperCase()).forUpdate().executeTakeFirst();
      if (!v) throw notFound('PLATE_NOT_FOUND', 'Nincs ilyen rendszám.');
      if (v.owner_institution_id) throw bad('SERVICE_VEHICLE', 'Szolgálati jármű nem foglalható le.');
      if (v.status === 'IMPOUNDED') throw conflict('ALREADY_IMPOUNDED', 'A jármű már le van foglalva.');
      if (v.status !== 'ACTIVE') throw conflict('BAD_STATE', 'A jármű nem foglalható le.');
      const lot = d.lot ? await t.selectFrom('map_locations').select(['id', 'name', 'x', 'y']).where('public_id', '=', String(d.lot).toUpperCase()).executeTakeFirst() : null;
      if (d.lot && !lot) throw notFound('LOT_NOT_FOUND', 'Nincs ilyen telephely.');
      const pc = d.caseId ? await this.p.caseByRef(t, d.caseId) : null;
      const pid = await this.p.nextId('LEF', t);
      let tow: any = null;
      if (d.tow) tow = await this.dispatch.create(t, { service: 'POLICE', description: `Autómentő kérése: ${v.plate} szállítása a lefoglalt járművek telephelyére${lot ? ' (' + lot.name + ')' : ''}`, x: Number(lot?.x ?? 550), y: Number(lot?.y ?? 550), source: 'TRAFFIC', priority: 4 });
      try {
        await t.insertInto('vehicle_impounds').values({ public_id: pid, vehicle_id: v.id, officer_character_id: o.c.id, reason: d.reason.slice(0, 300), legal_basis: d.legalBasis.slice(0, 300), lot_location_id: lot?.id || null,
          tow_requested: !!d.tow, tow_call_id: (tow as any)?.id || null, case_id: pc?.id || null, hold_until: d.holdHours ? new Date(Date.now() + Math.min(720, Number(d.holdHours)) * 3600000) : null,
          fee: String(await this.p.int('impound_fee_base')), prev_vehicle_status: v.status }).execute();
      } catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_IMPOUNDED', 'A jármű már le van foglalva.'); throw e; }
      await t.updateTable('vehicles').set({ status: 'IMPOUNDED' }).where('id', '=', v.id).execute();
      await this.p.timeline(t, pc?.id, 'LEFOGLALAS', `Jármű lefoglalva: ${v.plate} (${pid})`, pid, o.c.id);
      await this.p.audit('police.vehicle.impound', u, 'vehicle', v.plate, { impound: pid, legalBasis: d.legalBasis }, t);
      if (v.owner_character_id) await this.p.k.notifyChar(v.owner_character_id, { kind: 'VEHICLE_IMPOUNDED', title: `A(z) ${v.plate} rendszámú járművedet a rendőrség lefoglalta`, body: `Ok: ${d.reason}. Kiadás: Járműveim → lefoglalás.` });
      // CORE 9.0: rendőrségi elszállítás → autómentő-megrendelés (wf.tow), ha a modul aktív – a díjat a rendőrség fizeti a mentőcégnek
      let towOrder: string | null = null;
      if (d.tow && TrafficService.towHook) towOrder = await TrafficService.towHook(t, { vehicleId: v.id, impoundPublicId: pid, officerCharId: o.c.id }).catch(() => null);
      return { ok: true, id: pid, tow: (tow as any)?.publicId || null, towOrder };
    });
  }
  async impounds(u: AuthUser, cid: string) {
    await this.p.officer(u, cid, 'police.traffic', { module: 'police.traffic' });
    return { items: (await sql<any>`SELECT i.public_id, v.plate, i.reason, i.status, i.hold_until, i.tow_requested, l.name AS lot, i.created_at, i.released_at FROM vehicle_impounds i JOIN vehicles v ON v.id = i.vehicle_id LEFT JOIN map_locations l ON l.id = i.lot_location_id ORDER BY i.id DESC LIMIT 200`.execute(this.db)).rows };
  }
  /** a tulajdonos saját lefoglalt járművei és a kiadás díja */
  async myImpounds(u: AuthUser, cid: string) {
    const c = await this.p.k.myChar(u, cid);
    const rows = (await sql<any>`SELECT i.public_id, v.plate, i.reason, i.status, i.hold_until, i.created_at, l.name AS lot FROM vehicle_impounds i JOIN vehicles v ON v.id = i.vehicle_id LEFT JOIN map_locations l ON l.id = i.lot_location_id WHERE v.owner_character_id = ${c.id} ORDER BY i.id DESC LIMIT 30`.execute(this.db)).rows;
    for (const r of rows) if (r.status === 'IMPOUNDED') r.fee = (await this.feeFor(r.created_at)).toString();
    return { items: rows };
  }
  private async feeFor(created: any) {
    const days = Math.floor((Date.now() - new Date(created).getTime()) / 86400000);
    return BigInt(await this.p.int('impound_fee_base')) + BigInt(days) * BigInt(await this.p.int('impound_fee_daily'));
  }
  /** szabályozott kiadás: csak a tulajdonosnak, érvényes forgalmival és biztosítással, a visszatartás lejárta után, díjfizetéssel – egyszer */
  async release(u: AuthUser, id: string, d: { characterId: string; payFrom?: 'CASH' | 'CHECKING' }) {
    const c = await this.p.k.myChar(u, d.characterId);
    // CORE 8.1: a tulajdonos kiváltása kikapcsolt közlekedési modul mellett is elérhető (díjjal, ugyanazokkal az ellenőrzésekkel) –
    // különben a jármű a modul kikapcsolásának idejére beragadna a telephelyen (vagyonvesztés)
    return this.p.tx(async (t) => {
      const im = await t.selectFrom('vehicle_impounds').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
      if (!im) throw notFound('NOT_FOUND', 'Nincs ilyen lefoglalás.');
      const v = await t.selectFrom('vehicles').selectAll().where('id', '=', im.vehicle_id).forUpdate().executeTakeFirstOrThrow();
      if (v.owner_character_id !== c.id) throw forbidden('NOT_OWNER', 'A járművet csak a tulajdonosa válthatja ki.');
      if (im.status !== 'IMPOUNDED') return { ok: true, replayed: true };
      if (im.hold_until && new Date(im.hold_until) > new Date()) throw conflict('ON_HOLD', `A jármű ${new Date(im.hold_until).toLocaleString('hu-HU')}-ig visszatartva (nyomozati okból).`);
      if (v.registration_status !== 'ACTIVE') throw conflict('REGISTRATION_INVALID', 'A jármű forgalmi engedélye nem érvényes – előbb rendezd a nyilvántartásban.');
      if (!v.insured_until || new Date(v.insured_until) <= new Date()) throw conflict('INSURANCE_INVALID', 'A járműnek nincs érvényes biztosítása.');
      if (await this.wantedReason(t, v.id)) throw conflict('WANTED', 'Körözött / lopottként bejelentett jármű nem adható ki – fordulj a rendőrséghez.');
      const fee = await this.feeFor(im.created_at);
      const e = await this.p.k.charge(t, { charId: c.id, amount: fee, type: 'GOV_FEE', reason: `Lefoglalt jármű kiadása – ${v.plate} (${im.public_id})`, key: `impound-release:${im.id}`, actorUserId: u.id, from: d.payFrom === 'CASH' ? 'CASH' : 'CHECKING', toInstitution: 'RENDORSEG', metadata: { impound: im.public_id } });
      await t.updateTable('vehicle_impounds').set({ status: 'RELEASED', released_to_character_id: c.id, release_entry_id: e?.id || null, released_at: new Date(), fee: fee.toString() }).where('id', '=', im.id).execute();
      await t.updateTable('vehicles').set({ status: im.prev_vehicle_status || 'ACTIVE' }).where('id', '=', v.id).execute();
      return { ok: true, fee: fee.toString() };
    });
  }
  /** visszatartás feloldása (közlekedésrendészeti kiadási jog) */
  async lift(u: AuthUser, id: string, d: { characterId: string; reason: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.impound.release', { module: 'police.traffic' });
    this.p.assert(d.reason && d.reason.trim().length >= 5, 'REASON_REQUIRED', 'Indoklás kötelező.');
    const r = await this.db.updateTable('vehicle_impounds').set({ hold_until: null }).where('public_id', '=', String(id).toUpperCase()).where('status', '=', 'IMPOUNDED').returning('public_id').executeTakeFirst();
    if (!r) throw notFound('NOT_FOUND', 'Nincs ilyen aktív lefoglalás.');
    await this.p.audit('police.vehicle.impound.lift', u, 'impound', r.public_id, { reason: d.reason, by: o.c.public_id });
    return { ok: true };
  }
}
