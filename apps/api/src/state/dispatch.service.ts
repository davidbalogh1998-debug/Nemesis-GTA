import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { StateCore } from './core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { config, mockAdapterAllowed } from '../config/config';

const SERVICE_OF: Record<string, string> = { POLICE: 'POLICE', EMS: 'EMS', FIRE: 'FIRE' };
const UNIT_KIND: Record<string, string[]> = { POLICE: ['PATROL', 'COMMAND'], EMS: ['AMBULANCE', 'COMMAND'], FIRE: ['FIRE_ENGINE', 'COMMAND'] };

/**
 * NEMESIS Dispatch Engine – virtuális 112, eseménykezelés, egységirányítás.
 * A GTA VI integrációig az egységpozíciók és a nem állampolgári események KIZÁRÓLAG elkülönített szimulációból (SIMULATION) jöhetnek,
 * amely éles környezetben technikailag tiltott. A szolgálati egységek csak jogosult szerepkörnek látszanak.
 */
@Injectable()
export class DispatchService {
  constructor(private k: StateCore) {}
  private get db() { return this.k.db; }

  /** A felhasználó karakterének diszpécser-láthatósága: mely szolgálatok eseményeit / egységeit láthatja, és kezelheti-e. */
  private async scope(u: AuthUser, cid: string, manage = false) {
    const c = await this.k.myChar(u, cid);
    const ms = (await this.k.memberships(c.id)).filter((m) => SERVICE_OF[m.inst_type] && m.permissions.includes(manage ? 'dispatch.manage' : 'dispatch.view'));
    if (!ms.length) throw forbidden('IC_PERMISSION', manage ? 'Nincs egységirányítói jogosultságod.' : 'Nincs diszpécser-jogosultságod.');
    return { c, ms, services: [...new Set(ms.map((m) => SERVICE_OF[m.inst_type]))], instIds: ms.map((m) => m.institution_id) };
  }
  private ev(t: any, callId: string, kind: string, text: string, actor: string | null) { return t.insertInto('dispatch_events').values({ call_id: callId, kind, text: text.slice(0, 1000), actor_character_id: actor }).execute(); }

  /** Állampolgári 112-es hívás (IC). A helyszínt a térképen jelöli meg. */
  async call112(u: AuthUser, d: { characterId: string; service: 'POLICE' | 'EMS' | 'FIRE'; description: string; x: number; y: number; address?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const recent = await sql<any>`SELECT COUNT(*)::int AS n FROM dispatch_calls WHERE caller_character_id = ${c.id} AND created_at > now() - interval '10 minutes'`.execute(this.db);
    if (recent.rows[0].n >= 3) throw conflict('TOO_MANY_CALLS', 'Túl sok segélyhívás rövid időn belül. Visszaélésszerű 112-hívás szankcionálható.');
    return this.create(null, { ...d, source: 'CITIZEN', callerId: c.id, priority: d.service === 'EMS' ? 2 : 3 });
  }
  async create(t0: any, d: { service: string; description: string; x: number; y: number; address?: string; source: string; callerId?: string | null; priority?: number }) {
    const run = async (t: any) => {
      const pid = await this.k.nextId(t, 'HIV');
      const r = await t.insertInto('dispatch_calls').values({ public_id: pid, service: d.service, priority: d.priority || 3, source: d.source, caller_character_id: d.callerId || null, description: d.description.slice(0, 1000),
        x: d.x, y: d.y, address: d.address || null }).returning('id').executeTakeFirstOrThrow();
      await this.ev(t, r.id, 'CREATED', `Bejelentés (${d.source === 'CITIZEN' ? 'állampolgár' : d.source === 'SIMULATION' ? 'SZIMULÁCIÓ' : d.source}): ${d.description}`, null);
      return { ok: true, publicId: pid, id: r.id };
    };
    return t0 ? run(t0) : this.k.tx(run);
  }
  async myCalls(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    return { items: (await sql<any>`SELECT public_id, service, status, description, created_at, on_scene_at, closed_at FROM dispatch_calls WHERE caller_character_id = ${c.id} ORDER BY created_at DESC LIMIT 20`.execute(this.db)).rows };
  }

  /** Diszpécser-tábla: aktív események, egységek (pozícióval), csak a jogosult szolgálatokra szűrve. */
  async board(u: AuthUser, cid: string) {
    const s = await this.scope(u, cid);
    const calls = await sql<any>`SELECT dc.id, dc.public_id, dc.service, dc.priority, dc.source, dc.description, dc.x, dc.y, dc.address, dc.status, dc.created_at, dc.assigned_at, dc.on_scene_at, pc.public_id AS case_id,
        (SELECT json_agg(json_build_object('unit', u.callsign, 'status', u.status)) FROM dispatch_assignments a JOIN dispatch_units u ON u.id = a.unit_id WHERE a.call_id = dc.id AND a.released_at IS NULL) AS units
      FROM dispatch_calls dc LEFT JOIN police_cases pc ON pc.id = dc.case_id WHERE dc.service = ANY(${s.services}::text[]) AND (dc.status NOT IN ('CLOSED','CANCELLED') OR dc.closed_at > now() - interval '2 hours')
      ORDER BY (dc.status IN ('CLOSED','CANCELLED')), dc.priority, dc.created_at LIMIT 200`.execute(this.db);
    const units = await sql<any>`SELECT u.public_id, u.callsign, u.kind, u.status, u.x, u.y, u.position_source, u.position_at, i.short_name AS institution, i.type AS inst_type, v.plate,
        COALESCE((SELECT json_agg(c.last_name || ' ' || c.first_name) FROM duty_sessions d JOIN characters c ON c.id = d.character_id WHERE d.unit_id = u.id AND d.ended_at IS NULL),
          (SELECT json_agg(c.last_name || ' ' || c.first_name) FROM dispatch_unit_members m JOIN characters c ON c.id = m.character_id WHERE m.unit_id = u.id AND m.left_at IS NULL)) AS crew
      FROM dispatch_units u JOIN institutions i ON i.id = u.institution_id LEFT JOIN vehicles v ON v.id = u.vehicle_id WHERE u.institution_id = ANY(${s.instIds}::uuid[]) AND u.disbanded_at IS NULL ORDER BY u.callsign`.execute(this.db);
    // CORE 8.0: élesben egységpozíció csak hiteles játékadapterből (GAME_BRIDGE) jelenhet meg a térképen
    const hide = config.isProd || config.env === 'production';
    return { services: s.services, canManage: s.ms.some((m) => m.permissions.includes('dispatch.manage')), simulationAllowed: mockAdapterAllowed() && (await this.k.int('dispatch_sim_enabled')) === 1,
      calls: calls.rows.map((x: any) => ({ ...x, id: undefined, x: Number(x.x), y: Number(x.y) })), units: units.rows.map((x: any) => (hide && x.position_source !== 'GAME_BRIDGE') ? { ...x, x: null, y: null, positionHidden: true } : ({ ...x, x: x.x == null ? null : Number(x.x), y: x.y == null ? null : Number(x.y) })) };
  }
  async callDetail(u: AuthUser, cid: string, id: string) {
    const s = await this.scope(u, cid);
    const dc = await this.db.selectFrom('dispatch_calls').selectAll().where('public_id', '=', id.toUpperCase()).executeTakeFirst();
    if (!dc || !s.services.includes(dc.service)) throw notFound('CALL_NOT_FOUND', 'Nincs ilyen esemény.');
    const ev = await sql<any>`SELECT e.kind, e.text, e.created_at, c.last_name || ' ' || c.first_name AS actor FROM dispatch_events e LEFT JOIN characters c ON c.id = e.actor_character_id WHERE e.call_id = ${dc.id} ORDER BY e.id`.execute(this.db);
    const caller = dc.caller_character_id ? StateCore.icView(await this.k.icChar(dc.caller_character_id)) : null;
    return { call: { ...dc, id: undefined, caller_character_id: undefined, caller: caller ? { id: caller.id, name: caller.name, phone: caller.phone } : null, x: Number(dc.x), y: Number(dc.y) }, events: ev.rows };
  }
  /** Egység hozzárendelése (egységirányító). Csak az esemény szolgálatához tartozó, elérhető egység rendelhető. */
  async assign(u: AuthUser, id: string, d: { characterId: string; unit: string }) {
    const s = await this.scope(u, d.characterId, true);
    return this.k.tx(async (t) => {
      const dc = await t.selectFrom('dispatch_calls').selectAll().where('public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!dc || !s.services.includes(dc.service)) throw notFound('CALL_NOT_FOUND', 'Nincs ilyen esemény.');
      if (['CLOSED', 'CANCELLED'].includes(dc.status)) throw conflict('CLOSED', 'Lezárt esemény.');
      const un = await t.selectFrom('dispatch_units as u').innerJoin('institutions as i', 'i.id', 'u.institution_id').select(['u.id', 'u.callsign', 'u.status', 'u.institution_id', 'i.type'])
        .where((eb: any) => eb.or([eb('u.public_id', '=', d.unit.toUpperCase()), eb('u.callsign', '=', d.unit.toUpperCase())])).forUpdate().executeTakeFirst();
      if (!un || !s.instIds.includes(un.institution_id)) throw notFound('UNIT_NOT_FOUND', 'Nincs ilyen egység.');
      if (SERVICE_OF[un.type] !== dc.service) throw bad('WRONG_SERVICE', 'Az egység nem ehhez a szolgálathoz tartozik.');
      if (un.status !== 'AVAILABLE') throw conflict('UNIT_BUSY', `Az egység nem elérhető (${un.status}).`);
      await t.insertInto('dispatch_assignments').values({ call_id: dc.id, unit_id: un.id, assigned_by_character_id: s.c.id }).execute();
      await t.updateTable('dispatch_units').set({ status: 'ASSIGNED' }).where('id', '=', un.id).execute();
      await t.updateTable('dispatch_calls').set({ status: dc.status === 'NEW' ? 'ASSIGNED' : dc.status, assigned_at: dc.assigned_at || new Date() }).where('id', '=', dc.id).execute();
      await this.ev(t, dc.id, 'ASSIGNED', `${un.callsign} hozzárendelve`, s.c.id);
      return { ok: true };
    });
  }
  /** Állapotfrissítés: egységtag (a hozzárendelt egységben szolgálatban) vagy egységirányító. */
  async status(u: AuthUser, id: string, d: { characterId: string; status: 'EN_ROUTE' | 'ON_SCENE' | 'CLOSED' | 'CANCELLED'; outcome?: string; priority?: number }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const dc = await t.selectFrom('dispatch_calls').selectAll().where('public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!dc) throw notFound('CALL_NOT_FOUND', 'Nincs ilyen esemény.');
      const ms = (await this.k.memberships(c.id, t)).filter((m) => SERVICE_OF[m.inst_type] === dc.service);
      const manage = ms.some((m) => m.permissions.includes('dispatch.manage'));
      const crew = await t.selectFrom('duty_sessions as ds').innerJoin('dispatch_assignments as a', 'a.unit_id', 'ds.unit_id').select('ds.unit_id').where('ds.character_id', '=', c.id).where('ds.ended_at', 'is', null)
        .where('a.call_id', '=', dc.id).where('a.released_at', 'is', null).executeTakeFirst();
      if (!manage && !crew) throw forbidden('IC_PERMISSION', 'Csak a hozzárendelt egység vagy az egységirányító módosíthatja az eseményt.');
      if (['CLOSED', 'CANCELLED'].includes(dc.status)) throw conflict('CLOSED', 'Lezárt esemény.');
      const set: any = { status: d.status };
      if (d.priority && manage) set.priority = d.priority;
      if (d.status === 'ON_SCENE' && !dc.on_scene_at) set.on_scene_at = new Date();
      if (d.status === 'CLOSED' || d.status === 'CANCELLED') { set.closed_at = new Date(); set.outcome = (d.outcome || '').slice(0, 500);
        const units = await t.selectFrom('dispatch_assignments').select('unit_id').where('call_id', '=', dc.id).where('released_at', 'is', null).execute();
        await t.updateTable('dispatch_assignments').set({ released_at: new Date() }).where('call_id', '=', dc.id).where('released_at', 'is', null).execute();
        for (const x of units) await t.updateTable('dispatch_units').set({ status: 'AVAILABLE' }).where('id', '=', x.unit_id).where('status', '<>', 'OFFLINE').execute();
      } else if (crew) await t.updateTable('dispatch_units').set({ status: d.status }).where('id', '=', crew.unit_id).execute();
      await t.updateTable('dispatch_calls').set(set).where('id', '=', dc.id).execute();
      await this.ev(t, dc.id, d.status === 'CLOSED' ? 'CLOSED' : 'STATUS', `${d.status}${d.outcome ? ' – ' + d.outcome : ''}`, c.id);
      return { ok: true };
    });
  }
  async message(u: AuthUser, id: string, d: { characterId: string; text: string }) {
    const s = await this.scope(u, d.characterId);
    const dc = await this.db.selectFrom('dispatch_calls').select(['id', 'service']).where('public_id', '=', id.toUpperCase()).executeTakeFirst();
    if (!dc || !s.services.includes(dc.service)) throw notFound('CALL_NOT_FOUND', 'Nincs ilyen esemény.');
    await this.ev(this.db, dc.id, 'MESSAGE', d.text, s.c.id);
    return { ok: true };
  }
  async createUnit(u: AuthUser, d: { characterId: string; callsign: string; kind: string; plate?: string }) {
    const s = await this.scope(u, d.characterId, true);
    const m = s.ms.find((x) => x.permissions.includes('dispatch.manage'))!;
    if (!UNIT_KIND[m.inst_type].includes(d.kind)) throw bad('BAD_KIND', 'Ilyen egységtípus ennél a szolgálatnál nem lehet.');
    return this.k.tx(async (t) => {
      let vid: string | null = null;
      if (d.plate) { const v = await t.selectFrom('vehicles').select(['id', 'owner_institution_id']).where('plate', '=', d.plate.toUpperCase()).executeTakeFirst(); if (!v || v.owner_institution_id !== m.institution_id) throw bad('BAD_VEHICLE', 'Csak az intézmény saját szolgálati járműve rendelhető egységhez.'); vid = v.id; }
      const pid = await this.k.nextId(t, 'EGY', 4);
      try { await t.insertInto('dispatch_units').values({ public_id: pid, institution_id: m.institution_id, callsign: d.callsign.toUpperCase().slice(0, 20), kind: d.kind, vehicle_id: vid }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('CALLSIGN_TAKEN', 'Ez a hívójel már foglalt.'); throw e; }
      return { ok: true, publicId: pid };
    });
  }
  /** Egység pozíciója: kézi (egységirányító) vagy a játékszerverből (Game Bridge) / szimulációból. */
  async position(unitRef: string, x: number, y: number, source: 'MANUAL' | 'GAME_BRIDGE' | 'SIMULATION') {
    if (!(x >= 0 && x <= 1100 && y >= 0 && y <= 1100)) throw bad('BAD_POSITION', 'Érvénytelen koordináta.');
    const r = await this.db.updateTable('dispatch_units').set({ x, y, position_source: source, position_at: new Date() }).where((eb: any) => eb.or([eb('public_id', '=', unitRef.toUpperCase()), eb('callsign', '=', unitRef.toUpperCase())])).executeTakeFirst();
    if (!Number(r.numUpdatedRows)) throw notFound('UNIT_NOT_FOUND', 'Nincs ilyen egység.');
    return { ok: true };
  }
  async manualPosition(u: AuthUser, unit: string, d: { characterId: string; x: number; y: number }) {
    const s = await this.scope(u, d.characterId, true);
    const un = await this.db.selectFrom('dispatch_units').select('institution_id').where((eb: any) => eb.or([eb('public_id', '=', unit.toUpperCase()), eb('callsign', '=', unit.toUpperCase())])).executeTakeFirst();
    if (!un || !s.instIds.includes(un.institution_id)) throw notFound('UNIT_NOT_FOUND', 'Nincs ilyen egység.');
    return this.position(unit, d.x, d.y, 'MANUAL');
  }

  /** ELKÜLÖNÍTETT SZIMULÁCIÓ (csak fejlesztői környezet): szimulált segélyhívások és egységmozgás – egyértelműen SIMULATION jelöléssel. */
  async simulate(u: AuthUser, d: { characterId: string; calls?: number }) {
    if (!mockAdapterAllowed() || (await this.k.int('dispatch_sim_enabled')) !== 1) throw forbidden('SIMULATION_DISABLED', 'A szimuláció ebben a környezetben tiltott.');
    const s = await this.scope(u, d.characterId, true);
    const samples: Record<string, string[]> = { POLICE: ['Verekedés egy szórakozóhely előtt (SZIMULÁCIÓ)', 'Betörés egy lakásba (SZIMULÁCIÓ)', 'Gyanús személy egy parkolóban (SZIMULÁCIÓ)'],
      EMS: ['Rosszul lett egy idős férfi (SZIMULÁCIÓ)', 'Közlekedési baleset, sérült (SZIMULÁCIÓ)'], FIRE: ['Füst egy lépcsőházban (SZIMULÁCIÓ)', 'Autó gyullad ki az úttesten (SZIMULÁCIÓ)'] };
    const out: string[] = [];
    for (let i = 0; i < Math.min(5, d.calls || 1); i++) {
      const sv = s.services[i % s.services.length];
      const r = await this.create(null, { service: sv, description: samples[sv][Math.floor(Math.random() * samples[sv].length)], x: 470 + Math.random() * 60, y: 480 + Math.random() * 60, source: 'SIMULATION', priority: 1 + Math.floor(Math.random() * 4) });
      out.push(r.publicId);
    }
    const units = await this.db.selectFrom('dispatch_units').select(['callsign']).where('institution_id', 'in', s.instIds).where('status', '<>', 'OFFLINE').execute();
    for (const un of units) await this.position(un.callsign, 470 + Math.random() * 60, 480 + Math.random() * 60, 'SIMULATION');
    return { ok: true, calls: out, unitsMoved: units.length, note: 'Szimulált adatok – a GTA VI integrációig csak fejlesztői környezetben.' };
  }
  /** Reagálási idő statisztika (7 nap): hívás → kiosztás, hívás → helyszín, szolgálatonként. */
  async stats(u: AuthUser, cid: string) {
    const s = await this.scope(u, cid);
    const r = await sql<any>`SELECT service, COUNT(*)::int AS calls,
        COUNT(*) FILTER (WHERE status = 'CLOSED')::int AS closed,
        ROUND(AVG(EXTRACT(EPOCH FROM (assigned_at - created_at))) FILTER (WHERE assigned_at IS NOT NULL))::int AS avg_assign_s,
        ROUND(AVG(EXTRACT(EPOCH FROM (on_scene_at - created_at))) FILTER (WHERE on_scene_at IS NOT NULL))::int AS avg_onscene_s,
        ROUND((percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (on_scene_at - created_at)))) ::numeric)::int AS median_onscene_s,
        COUNT(*) FILTER (WHERE source = 'SIMULATION')::int AS simulated
      FROM dispatch_calls WHERE service = ANY(${s.services}::text[]) AND created_at > now() - interval '7 days' GROUP BY service`.execute(this.db);
    return { items: r.rows };
  }
}
