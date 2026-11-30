/**
 * CORE 8.0 – járőrözés, diszpécser, erősítés, szolgálati jelentés, élő térkép.
 * A járőregység a 4.0-s dispatch_units sora (hívójel, jármű, státusz, pozíció); a legénység a duty_sessions.unit_id (4.0) +
 * dispatch_unit_members (műszaknapló). Pozíció élesben KIZÁRÓLAG hiteles játékadapterből (GAME_BRIDGE) jelenik meg az élő térképen.
 */
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { PoliceCore } from './police.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { config } from '../config/config';

const PREFIX: Record<string, string> = { JAROR: 'J', KOZLEKEDES: 'K', KULONLEGES: 'T', BUNUGYI: 'B', NYOMOZO: 'N' };
const STATUS = ['AVAILABLE', 'EN_ROUTE', 'ON_SCENE', 'BUSY', 'BREAK', 'TRANSPORT'];
export const STATUS_HU: Record<string, string> = { AVAILABLE: 'Szabad', ASSIGNED: 'Kirendelve', EN_ROUTE: 'Úton', ON_SCENE: 'Helyszínen', BUSY: 'Intézkedik', BREAK: 'Szünet', TRANSPORT: 'Előállítás / szállítás', OFFLINE: 'Kijelentkezett' };

@Injectable()
export class PatrolService {
  constructor(private p: PoliceCore) {}
  private get db() { return this.p.db; }
  private async myUnit(t: any, charId: string) {
    return (await sql<any>`SELECT u.* FROM dispatch_unit_members m JOIN dispatch_units u ON u.id = m.unit_id WHERE m.character_id = ${charId} AND m.left_at IS NULL`.execute(t)).rows[0] || null;
  }
  private async unitByRef(t: any, ref: string, instId: string) {
    const u = await t.selectFrom('dispatch_units').selectAll().where((eb: any) => eb.or([eb('public_id', '=', String(ref).toUpperCase()), eb('callsign', '=', String(ref).toUpperCase())]))
      .where('institution_id', '=', instId).where('disbanded_at', 'is', null).executeTakeFirst();
    if (!u) throw notFound('UNIT_NOT_FOUND', 'Nincs ilyen aktív egység.'); return u;
  }
  private async logStatus(t: any, unitId: string, status: string, actor: string) {
    await t.insertInto('dispatch_unit_status_log').values({ unit_id: unitId, status, actor_character_id: actor }).execute();
  }

  /** járőregység létrehozása (szolgálatban): automatikus egységazonosító, opcionálisan a rendőrnél lévő szolgálati járművel */
  async create(u: AuthUser, d: { characterId: string; kind?: string; area?: string; plate?: string }) {
    const kind = String(d.kind || 'JAROR').toUpperCase();
    if (!PREFIX[kind]) throw bad('BAD_KIND', 'Egységtípus: JAROR, KOZLEKEDES, KULONLEGES, BUNUGYI, NYOMOZO.');
    const o = await this.p.officer(u, d.characterId, 'police.mdt', { module: 'police.patrol', unitKinds: kind === 'JAROR' ? undefined : (kind === 'BUNUGYI' ? ['BUNUGYI', 'NYOMOZO'] : [kind]) });
    return this.p.tx(async (t) => {
      if (await this.myUnit(t, o.c.id)) throw conflict('ALREADY_IN_UNIT', 'Már tagja vagy egy egységnek.');
      let vid: string | null = null;
      if (d.plate) {
        const co = await t.selectFrom('police_equipment_checkouts as e').innerJoin('vehicles as v', 'v.id', 'e.vehicle_id').select(['v.id']).where('e.character_id', '=', o.c.id).where('e.returned_at', 'is', null).where('v.plate', '=', String(d.plate).toUpperCase()).executeTakeFirst();
        if (!co) throw forbidden('VEHICLE_NOT_CHECKED_OUT', 'Ezt a szolgálati járművet nem te vetted ki.');
        vid = co.id;
      }
      const pu = o.units.find((x: any) => x.kind === kind) || null;
      const n = (await sql<any>`SELECT nextval('life_seq_hjl')::int n`.execute(t)).rows[0].n;
      const callsign = `${PREFIX[kind]}-${String(n % 1000).padStart(2, '0')}`;
      const pid = (await sql<any>`SELECT gov_next_id('EGY', 4) AS id`.execute(t)).rows[0].id;
      const row = await t.insertInto('dispatch_units').values({ public_id: pid, institution_id: o.m.institution_id, callsign, kind: kind === 'KULONLEGES' ? 'COMMAND' : 'PATROL', vehicle_id: vid,
        unit_kind: kind, area: d.area ? String(d.area).slice(0, 40) : null, police_unit_id: pu?.unit_id || null, leader_character_id: o.c.id, status: 'AVAILABLE', status_changed_at: new Date() } as any).returning('id').executeTakeFirstOrThrow();
      await t.insertInto('dispatch_unit_members').values({ unit_id: row.id, character_id: o.c.id, duty_session_id: o.duty.id }).execute();
      await t.updateTable('duty_sessions').set({ unit_id: row.id, callsign }).where('id', '=', o.duty.id).execute();
      await this.logStatus(t, row.id, 'AVAILABLE', o.c.id);
      return { ok: true, unit: pid, callsign };
    });
  }
  async join(u: AuthUser, ref: string, d: { characterId: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.mdt', { module: 'police.patrol' });
    return this.p.tx(async (t) => {
      const un = await this.unitByRef(t, ref, o.m.institution_id);
      if (await this.myUnit(t, o.c.id)) throw conflict('ALREADY_IN_UNIT', 'Már tagja vagy egy egységnek.');
      if (un.unit_kind && un.unit_kind !== 'JAROR') { const kinds = un.unit_kind === 'BUNUGYI' ? ['BUNUGYI', 'NYOMOZO'] : [un.unit_kind]; if (!o.units.some((x: any) => kinds.includes(x.kind))) throw forbidden('UNIT_REQUIRED', 'Ehhez az egységhez megfelelő beosztás kell.'); }
      await t.insertInto('dispatch_unit_members').values({ unit_id: un.id, character_id: o.c.id, duty_session_id: o.duty.id }).execute();
      await t.updateTable('duty_sessions').set({ unit_id: un.id, callsign: un.callsign }).where('id', '=', o.duty.id).execute();
      return { ok: true, callsign: un.callsign };
    });
  }
  async leave(u: AuthUser, d: { characterId: string }) {
    const c = await this.p.k.myChar(u, d.characterId);
    return this.p.tx(async (t) => {
      const un = await this.myUnit(t, c.id); if (!un) throw conflict('NOT_IN_UNIT', 'Nem vagy egységben.');
      await t.updateTable('dispatch_unit_members').set({ left_at: new Date() }).where('character_id', '=', c.id).where('left_at', 'is', null).execute();
      await t.updateTable('duty_sessions').set({ unit_id: null }).where('character_id', '=', c.id).where('ended_at', 'is', null).execute();
      const rest = await t.selectFrom('dispatch_unit_members').select('id').where('unit_id', '=', un.id).where('left_at', 'is', null).executeTakeFirst();
      if (!rest) { await t.updateTable('dispatch_units').set({ status: 'OFFLINE', disbanded_at: new Date(), status_changed_at: new Date() } as any).where('id', '=', un.id).execute(); await this.logStatus(t, un.id, 'OFFLINE', c.id); }
      return { ok: true, disbanded: !rest };
    });
  }
  async setStatus(u: AuthUser, d: { characterId: string; status: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.mdt', { module: 'police.patrol' });
    const st = String(d.status).toUpperCase(); if (!STATUS.includes(st)) throw bad('BAD_STATUS', `Státusz: ${STATUS.join(', ')}.`);
    return this.p.tx(async (t) => {
      const un = await this.myUnit(t, o.c.id); if (!un) throw conflict('NOT_IN_UNIT', 'Nem vagy egységben.');
      await t.updateTable('dispatch_units').set({ status: st, status_changed_at: new Date() } as any).where('id', '=', un.id).execute();
      await this.logStatus(t, un.id, st, o.c.id);
      return { ok: true, status: st };
    });
  }
  /** erősítéskérés – a diszpécsertáblán és a központi rádión látszik; egy egységnek egyszerre egy nyitott kérése lehet */
  async backup(u: AuthUser, d: { characterId: string; kind?: string; priority?: number; reason: string; call?: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.mdt', { module: 'police.patrol' });
    this.p.assert(d.reason && d.reason.trim().length >= 3, 'REASON_REQUIRED', 'Add meg az erősítés okát.');
    return this.p.tx(async (t) => {
      const un = await this.myUnit(t, o.c.id); if (!un) throw conflict('NOT_IN_UNIT', 'Erősítést egységként kérhetsz.');
      const open = await t.selectFrom('dispatch_backup_requests').select('public_id').where('unit_id', '=', un.id).where('status', '=', 'OPEN').executeTakeFirst();
      if (open) return { ok: true, id: open.public_id, replayed: true };
      const call = d.call ? await t.selectFrom('dispatch_calls').select('id').where('public_id', '=', String(d.call).toUpperCase()).executeTakeFirst() : null;
      const pid = await this.p.nextId('ERO', t);
      await t.insertInto('dispatch_backup_requests').values({ public_id: pid, call_id: call?.id || null, unit_id: un.id, requested_by_character_id: o.c.id, priority: Math.max(1, Math.min(4, Number(d.priority || 2))),
        kind: ['JAROR', 'KOZLEKEDES', 'KULONLEGES', 'MENTO', 'SURGOS'].includes(String(d.kind)) ? String(d.kind) : 'JAROR', reason: d.reason.trim().slice(0, 300) }).execute();
      return { ok: true, id: pid };
    });
  }
  async answerBackup(u: AuthUser, id: string, d: { characterId: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.mdt', { module: 'police.patrol' });
    return this.p.tx(async (t) => {
      const un = await this.myUnit(t, o.c.id); if (!un) throw conflict('NOT_IN_UNIT', 'Egységként vállalhatod.');
      const r = await t.updateTable('dispatch_backup_requests').set({ status: 'ANSWERED', answered_by_unit_id: un.id, answered_at: new Date() }).where('public_id', '=', String(id).toUpperCase()).where('status', '=', 'OPEN').where('unit_id', '<>', un.id).returning('call_id').executeTakeFirst();
      if (!r) throw conflict('NOT_OPEN', 'A kérés már nem nyitott (vagy a sajátod).');
      await t.updateTable('dispatch_units').set({ status: 'EN_ROUTE', status_changed_at: new Date() } as any).where('id', '=', un.id).execute();
      await this.logStatus(t, un.id, 'EN_ROUTE', o.c.id);
      return { ok: true };
    });
  }
  /** szolgálati jelentés a futó (vagy utolsó) szolgálatról – statisztika a szerver adataiból */
  async report(u: AuthUser, d: { characterId: string; text: string }) {
    const c = await this.p.k.myChar(u, d.characterId);
    // a jelentés a szolgálat után is megírható – ehhez elég az aktív rendőrségi tagság (adatbázis-hozzáférés nem kell)
    if (!(await this.p.k.state.memberships(c.id)).some((m: any) => m.inst_type === 'POLICE')) throw forbidden('NOT_POLICE', 'Nem vagy a rendőrség tagja.');
    this.p.assert(d.text && d.text.trim().length >= 10, 'TEXT_REQUIRED', 'A jelentés legalább 10 karakter.');
    return this.p.tx(async (t) => {
      const s = await t.selectFrom('duty_sessions').selectAll().where('character_id', '=', c.id).orderBy('started_at', 'desc').executeTakeFirst();
      if (!s) throw conflict('NO_DUTY', 'Még nem voltál szolgálatban.');
      const end = s.ended_at || new Date();
      const q = async (x: any) => Number((await x.execute(t)).rows[0].n);
      const stats = {
        minutes: Math.round((new Date(end).getTime() - new Date(s.started_at).getTime()) / 60000),
        actions: await q(sql`SELECT count(*)::int n FROM police_actions WHERE officer_character_id = ${c.id} AND created_at BETWEEN ${s.started_at} AND ${end}`),
        stops: await q(sql`SELECT count(*)::int n FROM traffic_stops WHERE officer_character_id = ${c.id} AND created_at BETWEEN ${s.started_at} AND ${end}`),
        fines: await q(sql`SELECT count(*)::int n FROM fines WHERE officer_character_id = ${c.id} AND created_at BETWEEN ${s.started_at} AND ${end}`),
        seizures: await q(sql`SELECT count(*)::int n FROM police_seizures WHERE officer_character_id = ${c.id} AND created_at BETWEEN ${s.started_at} AND ${end}`),
      };
      const un = s.unit_id || (await t.selectFrom('dispatch_unit_members').select('unit_id').where('duty_session_id', '=', s.id).executeTakeFirst())?.unit_id || null;
      const pid = await this.p.nextId('SZJ', t);
      try { await t.insertInto('police_shift_reports').values({ public_id: pid, duty_session_id: s.id, character_id: c.id, unit_id: un, text: d.text.trim().slice(0, 5000), stats: JSON.stringify(stats) }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_REPORTED', 'Erről a szolgálatról már készült jelentésed.'); throw e; }
      return { ok: true, id: pid, stats };
    });
  }
  async shifts(u: AuthUser, cid: string) {
    const c = await this.p.k.myChar(u, cid);
    return { items: (await sql<any>`SELECT s.id, s.started_at, s.ended_at, s.minutes, s.callsign, r.public_id AS report, r.stats FROM duty_sessions s JOIN institutions i ON i.id = s.institution_id AND i.type = 'POLICE'
      LEFT JOIN police_shift_reports r ON r.duty_session_id = s.id AND r.character_id = s.character_id WHERE s.character_id = ${c.id} ORDER BY s.started_at DESC LIMIT 30`.execute(this.db)).rows };
  }
  /** élő diszpécsertábla: események, egységek (élesben csak hiteles adapter-pozícióval), nyitott erősítéskérések */
  async board(u: AuthUser, cid: string) {
    const o = await this.p.officer(u, cid, 'dispatch.view', { module: 'police.patrol' });
    const units = (await sql<any>`SELECT u.public_id, u.callsign, u.unit_kind, u.area, u.status, u.status_changed_at, u.x, u.y, u.position_source, u.position_at, v.plate,
        (SELECT json_agg(c.last_name || ' ' || c.first_name) FROM dispatch_unit_members m JOIN characters c ON c.id = m.character_id WHERE m.unit_id = u.id AND m.left_at IS NULL) AS crew,
        (SELECT dc.public_id FROM dispatch_assignments a JOIN dispatch_calls dc ON dc.id = a.call_id WHERE a.unit_id = u.id AND a.released_at IS NULL LIMIT 1) AS call
      FROM dispatch_units u LEFT JOIN vehicles v ON v.id = u.vehicle_id WHERE u.institution_id = ${o.m.institution_id} AND u.disbanded_at IS NULL AND u.status <> 'OFFLINE' ORDER BY u.callsign`.execute(this.db)).rows;
    const live = config.isProd || config.env === 'production';
    const calls = (await sql<any>`SELECT dc.public_id, dc.priority, dc.source, dc.description, dc.x, dc.y, dc.address, dc.status, dc.created_at FROM dispatch_calls dc WHERE dc.service = 'POLICE' AND dc.status NOT IN ('CLOSED','CANCELLED') ORDER BY dc.priority, dc.created_at LIMIT 200`.execute(this.db)).rows;
    const backup = (await sql<any>`SELECT b.public_id, b.kind, b.priority, b.reason, b.created_at, u.callsign, dc.public_id AS call FROM dispatch_backup_requests b JOIN dispatch_units u ON u.id = b.unit_id LEFT JOIN dispatch_calls dc ON dc.id = b.call_id WHERE b.status = 'OPEN' AND u.institution_id = ${o.m.institution_id} ORDER BY b.priority, b.created_at`.execute(this.db)).rows;
    return {
      units: units.map((x: any) => ({ ...x, statusHu: STATUS_HU[x.status] || x.status, ...(live && x.position_source !== 'GAME_BRIDGE' ? { x: null, y: null, positionHidden: 'élesben csak hiteles játékadapter-pozíció jelenik meg' } : { x: x.x == null ? null : Number(x.x), y: x.y == null ? null : Number(x.y) }) })),
      calls: calls.map((x: any) => ({ ...x, x: Number(x.x), y: Number(x.y) })), backup, canManage: o.perms.has('dispatch.manage'),
    };
  }
  /** Game Bridge: az egység pozíciója (UNIT_POSITION) – a karakter aktuális egységéé */
  async bridgePosition(charId: string, x: number, y: number, source: 'GAME_BRIDGE' | 'MOCK_ADAPTER') {
    await this.p.k.requireModule('police.patrol', 'az egységpozíció');   // CORE 8.1: kikapcsolt modulnál a bridge-esemény is elutasul
    if (!(x >= 0 && x <= 1100 && y >= 0 && y <= 1100)) throw bad('BAD_POSITION', 'Érvénytelen koordináta.');
    const un = await this.myUnit(this.db, charId); if (!un) throw conflict('NOT_IN_UNIT', 'A karakter nincs egységben.');
    await this.db.updateTable('dispatch_units').set({ x, y, position_source: source === 'GAME_BRIDGE' ? 'GAME_BRIDGE' : 'SIMULATION', position_at: new Date() }).where('id', '=', un.id).execute();
    return { ok: true, unit: un.callsign };
  }
}
