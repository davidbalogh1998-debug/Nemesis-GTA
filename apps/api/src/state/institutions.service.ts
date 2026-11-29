import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { StateCore, INSTITUTION_TYPES, IC_PERMISSIONS } from './core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { JobsService } from '../biz/jobs.service';

const JOB_OF: Record<string, string> = { POLICE: 'RENDOR', EMS: 'MENTOS', FIRE: 'TUZOLTO' };

/** Intézmények (frakciók): tagság, beosztás, szolgálat, eszközök, költségvetés, közalkalmazotti bér, készlet. */
@Injectable()
export class InstitutionsService {
  constructor(private k: StateCore, private jobs: JobsService) {}
  private get db() { return this.k.db; }

  // ---------- nyilvános ----------
  async list() {
    const r = await sql<any>`SELECT i.id, i.public_id, i.code, i.type, i.name, i.short_name, i.status, i.monthly_budget::text, l.public_id AS location_id, l.name AS location_name, l.address, l.x, l.y,
        (SELECT COUNT(*)::int FROM institution_members m WHERE m.institution_id = i.id AND m.status = 'ACTIVE') AS members,
        (SELECT COUNT(*)::int FROM duty_sessions d WHERE d.institution_id = i.id AND d.ended_at IS NULL) AS on_duty,
        (SELECT string_agg(c.last_name || ' ' || c.first_name, ', ') FROM institution_members m JOIN characters c ON c.id = m.character_id WHERE m.institution_id = i.id AND m.status = 'ACTIVE' AND m.is_leader) AS leaders
      FROM institutions i LEFT JOIN map_locations l ON l.id = i.location_id ORDER BY i.public_id`.execute(this.db);
    return { items: r.rows.map((x: any) => ({ ...x, typeHu: INSTITUTION_TYPES[x.type], x: Number(x.x), y: Number(x.y) })), types: INSTITUTION_TYPES };
  }
  async publicDetail(id: string) {
    const i = await this.k.inst(id);
    const ranks = await sql<any>`SELECT code, name, level, salary_hourly::text FROM institution_ranks WHERE institution_id = ${i.id} AND active ORDER BY level`.execute(this.db);
    return { id: i.public_id, code: i.code, type: i.type, typeHu: INSTITUTION_TYPES[i.type], name: i.name, shortName: i.short_name, status: i.status, rules: i.rules,
      location: { id: i.location_public_id, address: i.address, x: Number(i.x), y: Number(i.y) }, ranks: ranks.rows };
  }

  // ---------- tagként: saját intézményeim, belső adatok ----------
  async mine(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const ms = await this.k.memberships(c.id);
    const duty = await sql<any>`SELECT d.id, d.institution_id, d.callsign, d.started_at, d.source, u.callsign AS unit FROM duty_sessions d LEFT JOIN dispatch_units u ON u.id = d.unit_id
      WHERE d.character_id = ${c.id} AND d.ended_at IS NULL`.execute(this.db);
    return { memberships: ms.map((m) => ({ institution: m.inst_public_id, code: m.inst_code, type: m.inst_type, typeHu: INSTITUTION_TYPES[m.inst_type], name: m.inst_name, rank: m.rank_name, level: m.level,
      badge: m.badge_no, isLeader: m.is_leader, permissions: m.permissions, permissionsHu: m.permissions.map((p) => IC_PERMISSIONS[p] || p) })), duty: duty.rows[0] || null };
  }
  /** Belső adatlap: tagok, eszközök, járművek, egységek, költségvetés – csak az intézmény tagjainak. */
  async inside(u: AuthUser, cid: string, id: string) {
    const c = await this.k.myChar(u, cid); const i = await this.k.inst(id);
    const m = (await this.k.memberships(c.id)).find((x) => x.institution_id === i.id);
    if (!m) throw forbidden('NOT_MEMBER', 'Nem vagy ennek az intézménynek a tagja.');
    const leader = m.is_leader || m.permissions.includes('faction.manage');
    const [members, ranks, assets, vehicles, units, acc, stock] = await Promise.all([
      sql<any>`SELECT m.id, m.badge_no, m.is_leader, m.status, m.joined_at, r.name AS rank, r.code AS rank_code, r.level, c.public_id AS character, c.last_name || ' ' || c.first_name AS name,
          EXISTS (SELECT 1 FROM duty_sessions d WHERE d.member_id = m.id AND d.ended_at IS NULL) AS on_duty
        FROM institution_members m JOIN institution_ranks r ON r.id = m.rank_id JOIN characters c ON c.id = m.character_id WHERE m.institution_id = ${i.id} AND m.status <> 'ENDED' ORDER BY r.level DESC, c.last_name`.execute(this.db),
      sql<any>`SELECT id::text, code, name, level, salary_hourly::text, permissions FROM institution_ranks WHERE institution_id = ${i.id} AND active ORDER BY level`.execute(this.db),
      sql<any>`SELECT a.public_id, a.kind, a.name, a.serial, a.status, c.public_id AS assigned_to, c.last_name || ' ' || c.first_name AS assigned_name FROM institution_assets a LEFT JOIN characters c ON c.id = a.assigned_to
        WHERE a.institution_id = ${i.id} AND a.status <> 'RETIRED' ORDER BY a.kind, a.name`.execute(this.db),
      sql<any>`SELECT v.id, v.plate, v.registration_status, v.status, m.make || ' ' || m.model AS model FROM vehicles v JOIN vehicle_models m ON m.code = v.model_code WHERE v.owner_institution_id = ${i.id}`.execute(this.db),
      sql<any>`SELECT public_id, callsign, kind, status FROM dispatch_units WHERE institution_id = ${i.id} ORDER BY callsign`.execute(this.db),
      sql<any>`SELECT number, balance::text FROM ledger_accounts WHERE id = ${i.account_id}`.execute(this.db),
      sql<any>`SELECT s.item_code, c.name, s.quantity::text FROM institution_stock s JOIN item_catalog c ON c.code = s.item_code WHERE s.institution_id = ${i.id} ORDER BY c.name`.execute(this.db),
    ]);
    return { institution: { id: i.public_id, name: i.name, type: i.type, typeHu: INSTITUTION_TYPES[i.type], rules: i.rules, monthlyBudget: String(i.monthly_budget) }, me: { rank: m.rank_name, badge: m.badge_no, isLeader: leader, permissions: m.permissions },
      account: leader ? acc.rows[0] : null, members: members.rows, ranks: ranks.rows, assets: assets.rows, vehicles: vehicles.rows, units: units.rows, stock: stock.rows };
  }

  // ---------- tagság (frakcióvezető IC-ből, vagy tulajdonos OOC-ből) ----------
  private async addMemberTx(t: any, instId: string, charId: string, rankId: string, badge: string | undefined, leader: boolean, actorUser: string, actorChar: string | null) {
    const i = await this.k.inst(instId, t);
    const rank = (await sql<any>`SELECT * FROM institution_ranks WHERE id = ${rankId}::bigint AND institution_id = ${i.id} AND active`.execute(t)).rows[0];
    if (!rank) throw bad('BAD_RANK', 'Nincs ilyen beosztás ebben az intézményben.');
    if (await t.selectFrom('institution_members').select('id').where('institution_id', '=', i.id).where('character_id', '=', charId).where('status', '<>', 'ENDED').executeTakeFirst()) throw conflict('ALREADY_MEMBER', 'A karakter már tagja az intézménynek.');
    const badgeNo = badge || (await this.k.nextId(t, i.code.slice(0, 3), 4)).replace('-', '');
    // közalkalmazotti munkaszerződés a meglévő munkarendszerben (a bér az intézmény számlájáról, a szolgálati időből)
    const job = JOB_OF[i.type] || 'KOZSZOLGALAT';
    const contractNo = await this.k.nextId(t, 'MSZ-K', 6);
    const ct = await t.insertInto('employment_contracts').values({ public_id: contractNo, job_code: job, business_id: null, institution_id: i.id, character_id: charId, pay_type: 'HOURLY', rate: String(Math.max(1, Number(rank.salary_hourly))) })
      .returning('id').executeTakeFirstOrThrow();
    const m = await t.insertInto('institution_members').values({ institution_id: i.id, character_id: charId, rank_id: rank.id, badge_no: badgeNo, is_leader: leader, contract_id: ct.id }).returning('id').executeTakeFirstOrThrow();
    await t.updateTable('characters').set({ job: `${rank.name} (${i.short_name})`.slice(0, 100) }).where('id', '=', charId).execute();
    await this.k.audit.log('gov.member.add', { actor: actorUser, targetType: 'institution', targetId: i.public_id, data: { character: charId, rank: rank.code, leader, byCharacter: actorChar } }, t);
    return { ok: true, memberId: m.id, badge: badgeNo, contract: contractNo };
  }
  /** Frakcióvezető (IC): új tag felvétele a saját intézményébe – legfeljebb a saját szintje alatti beosztásba. */
  async hire(u: AuthUser, instId: string, d: { characterId: string; target: string; rankId: string; badge?: string }) {
    const i = await this.k.inst(instId);
    const { c, m } = await this.k.ic(u, d.characterId, 'faction.manage', { institutionId: i.id });
    const target = await this.k.icChar(d.target);
    return this.k.tx(async (t) => {
      const rank = (await sql<any>`SELECT level FROM institution_ranks WHERE id = ${d.rankId}::bigint AND institution_id = ${i.id}`.execute(t)).rows[0];
      if (!rank) throw bad('BAD_RANK', 'Nincs ilyen beosztás.');
      if (!m.is_leader && rank.level >= m.level) throw forbidden('RANK_TOO_HIGH', 'Csak a saját beosztásodnál alacsonyabb szintre vehetsz fel.');
      return this.addMemberTx(t, i.id, target.id, d.rankId, d.badge, false, u.id, c.id);
    });
  }
  async setRank(u: AuthUser, instId: string, memberId: string, d: { characterId: string; rankId: string; reason: string }) {
    const i = await this.k.inst(instId);
    const { c, m } = await this.k.ic(u, d.characterId, 'faction.manage', { institutionId: i.id });
    return this.k.tx(async (t) => {
      const mem = (await sql<any>`SELECT m.*, r.level FROM institution_members m JOIN institution_ranks r ON r.id = m.rank_id WHERE m.id = ${memberId} AND m.institution_id = ${i.id} AND m.status <> 'ENDED' FOR UPDATE OF m`.execute(t)).rows[0];
      if (!mem) throw notFound('MEMBER_NOT_FOUND', 'Nincs ilyen tag.');
      const rank = (await sql<any>`SELECT * FROM institution_ranks WHERE id = ${d.rankId}::bigint AND institution_id = ${i.id} AND active`.execute(t)).rows[0];
      if (!rank) throw bad('BAD_RANK', 'Nincs ilyen beosztás.');
      if (!m.is_leader && (rank.level >= m.level || mem.level >= m.level)) throw forbidden('RANK_TOO_HIGH', 'A saját szinteddel egyenlő vagy magasabb beosztást nem módosíthatsz.');
      if (mem.character_id === c.id) throw forbidden('SELF', 'A saját beosztásodat nem módosíthatod.');
      await t.updateTable('institution_members').set({ rank_id: rank.id }).where('id', '=', mem.id).execute();
      if (mem.contract_id) await t.updateTable('employment_contracts').set({ rate: String(Math.max(1, Number(rank.salary_hourly))) }).where('id', '=', mem.contract_id).execute();
      await this.k.audit.log('gov.member.rank', { actor: u.id, targetType: 'institution', targetId: i.public_id, data: { member: mem.id, rank: rank.code, reason: d.reason, byCharacter: c.id } }, t);
      return { ok: true };
    });
  }
  async removeMember(u: AuthUser | null, instId: string, memberId: string, d: { characterId?: string; reason: string }, owner = false) {
    const i = await this.k.inst(instId);
    let byChar: string | null = null;
    if (!owner) { const { c, m } = await this.k.ic(u!, d.characterId!, 'faction.manage', { institutionId: i.id }); byChar = c.id; void m; }
    return this.k.tx(async (t) => {
      const mem = (await sql<any>`SELECT m.*, r.level FROM institution_members m JOIN institution_ranks r ON r.id = m.rank_id WHERE m.id = ${memberId} AND m.institution_id = ${i.id} AND m.status <> 'ENDED' FOR UPDATE OF m`.execute(t)).rows[0];
      if (!mem) throw notFound('MEMBER_NOT_FOUND', 'Nincs ilyen tag.');
      if (!owner && mem.is_leader) throw forbidden('LEADER', 'Frakcióvezetőt csak a tulajdonos (Owner Control Center) távolíthat el.');
      await t.updateTable('duty_sessions').set({ ended_at: new Date(), minutes: sql`LEAST(960, GREATEST(0, EXTRACT(EPOCH FROM (now() - started_at))/60))::int` }).where('member_id', '=', mem.id).where('ended_at', 'is', null).execute();
      await t.updateTable('institution_members').set({ status: 'ENDED', ended_at: new Date(), end_reason: d.reason.slice(0, 200) }).where('id', '=', mem.id).execute();
      if (mem.contract_id) await t.updateTable('employment_contracts').set({ status: 'ENDED', ended_at: new Date(), end_reason: 'Közszolgálati jogviszony megszűnt' }).where('id', '=', mem.contract_id).where('status', '=', 'ACTIVE').execute();
      await t.updateTable('institution_assets').set({ assigned_to: null, status: 'AVAILABLE' }).where('institution_id', '=', i.id).where('assigned_to', '=', mem.character_id).execute();
      await this.k.audit.log('gov.member.remove', { actor: u?.id || null, targetType: 'institution', targetId: i.public_id, data: { member: mem.id, reason: d.reason, byCharacter: byChar, owner } }, t);
      return { ok: true };
    });
  }

  // ---------- szolgálat ----------
  /** Szolgálatba lépés. A webes (WEB) szolgálat az MDT-hozzáférést adja; bért csak a játékból (Game Bridge / Mock Adapter) érkező szolgálati idő után kap a tag. */
  /** CORE 8.0: szolgálati horgok (pl. rendőrségi felfüggesztés, felszerelés automatikus visszavétele) – ugyanabban a tranzakcióban */
  static hooks: { start: ((t: any, charId: string, instType: string) => Promise<void>)[]; end: ((t: any, charId: string, dutyId: string) => Promise<void>)[] } = { start: [], end: [] };
  async dutyStart(u: AuthUser | null, d: { characterId: string; institutionId?: string; callsign?: string; unitId?: string }, source: 'WEB' | 'GAME_BRIDGE' | 'MOCK_ADAPTER' = 'WEB', charIdDirect?: string) {
    return this.k.tx(async (t) => {
      const charId = charIdDirect || (await this.k.myChar(u!, d.characterId, t)).id;
      const ms = (await this.k.memberships(charId, t)).filter((m) => !d.institutionId || m.inst_public_id === String(d.institutionId).toUpperCase() || m.institution_id === d.institutionId || m.inst_code === String(d.institutionId).toUpperCase());
      if (!ms.length) throw forbidden('NOT_MEMBER', 'Nem vagy (ennek az) intézménynek a tagja.');
      const m = ms[0];
      const open = await t.selectFrom('duty_sessions').select(['id', 'institution_id']).where('character_id', '=', charId).where('ended_at', 'is', null).executeTakeFirst();
      if (open) throw conflict('ALREADY_ON_DUTY', 'Már szolgálatban vagy.');
      for (const h of InstitutionsService.hooks.start) await h(t, charId, (m as any).inst_type);
      let unitId: string | null = null;
      if (d.unitId) {
        const un = await t.selectFrom('dispatch_units').select(['id', 'institution_id']).where((eb: any) => eb.or([eb('public_id', '=', String(d.unitId).toUpperCase()), eb('callsign', '=', String(d.unitId).toUpperCase())])).executeTakeFirst();
        if (!un || un.institution_id !== m.institution_id) throw bad('BAD_UNIT', 'Nincs ilyen egység az intézményednél.');
        unitId = un.id;
        await t.updateTable('dispatch_units').set({ status: 'AVAILABLE' }).where('id', '=', un.id).where('status', '=', 'OFFLINE').execute();
      }
      const s = await t.insertInto('duty_sessions').values({ institution_id: m.institution_id, member_id: m.id, character_id: charId, callsign: d.callsign || m.badge_no, unit_id: unitId, source })
        .returning(['id', 'started_at']).executeTakeFirstOrThrow();
      let shiftId: string | null = null;
      if (source !== 'WEB') {
        const mem = await t.selectFrom('institution_members').select('contract_id').where('id', '=', m.id).executeTakeFirstOrThrow();
        if (mem.contract_id) { const r = await this.jobs.shiftStart(mem.contract_id, source === 'MOCK_ADAPTER' ? 'MOCK_ADAPTER' : 'GAME_BRIDGE').catch(() => null); shiftId = r?.shiftId || null; }
        if (shiftId) await t.updateTable('duty_sessions').set({ shift_id: shiftId }).where('id', '=', s.id).execute();
      }
      return { ok: true, dutyId: s.id, institution: m.inst_public_id, institutionName: m.inst_name, startedAt: s.started_at, paid: source !== 'WEB' };
    });
  }
  async dutyEnd(u: AuthUser | null, d: { characterId: string }, charIdDirect?: string) {
    return this.k.tx(async (t) => {
      const charId = charIdDirect || (await this.k.myChar(u!, d.characterId, t)).id;
      const s = await t.selectFrom('duty_sessions').selectAll().where('character_id', '=', charId).where('ended_at', 'is', null).forUpdate().executeTakeFirst();
      if (!s) throw conflict('NOT_ON_DUTY', 'Nem vagy szolgálatban.');
      const minutes = Math.max(0, Math.min(960, Math.round((Date.now() - new Date(s.started_at).getTime()) / 60000)));
      await t.updateTable('duty_sessions').set({ ended_at: new Date(), minutes }).where('id', '=', s.id).execute();
      for (const h of InstitutionsService.hooks.end) await h(t, charId, s.id);
      if (s.unit_id) {
        const others = await t.selectFrom('duty_sessions').select('id').where('unit_id', '=', s.unit_id).where('ended_at', 'is', null).executeTakeFirst();
        if (!others) await t.updateTable('dispatch_units').set({ status: 'OFFLINE' }).where('id', '=', s.unit_id).execute();
      }
      if (s.source !== 'WEB') {
        const mem = await t.selectFrom('institution_members').select('contract_id').where('id', '=', s.member_id).executeTakeFirstOrThrow();
        if (mem.contract_id) await this.jobs.shiftEnd(mem.contract_id, { minutes }).catch(() => null);
      }
      return { ok: true, minutes, paid: s.source !== 'WEB' };
    });
  }
  async roster(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const ms = await this.k.memberships(c.id);
    if (!ms.some((m) => m.permissions.includes('dispatch.view'))) throw forbidden('IC_PERMISSION', 'Nincs jogosultságod a szolgálati beosztás megtekintéséhez.');
    const ids = ms.map((m) => m.institution_id);
    const r = await sql<any>`SELECT d.callsign, d.started_at, d.source, i.short_name AS institution, r.name AS rank, c.last_name || ' ' || c.first_name AS name, u.callsign AS unit
      FROM duty_sessions d JOIN institution_members m ON m.id = d.member_id JOIN institution_ranks r ON r.id = m.rank_id JOIN institutions i ON i.id = d.institution_id
      JOIN characters c ON c.id = d.character_id LEFT JOIN dispatch_units u ON u.id = d.unit_id WHERE d.ended_at IS NULL AND d.institution_id = ANY(${ids}::uuid[]) ORDER BY i.short_name, d.started_at`.execute(this.db);
    return { items: r.rows };
  }

  // ---------- eszközök ----------
  async addAsset(u: AuthUser, instId: string, d: { characterId: string; kind: string; name: string; serial?: string }) {
    const i = await this.k.inst(instId);
    const { c } = await this.k.ic(u, d.characterId, 'faction.manage', { institutionId: i.id });
    return this.k.tx(async (t) => {
      const pid = await this.k.nextId(t, 'ESZ');
      await t.insertInto('institution_assets').values({ public_id: pid, institution_id: i.id, kind: d.kind, name: d.name, serial: d.serial || null }).execute();
      await this.k.audit.log('gov.asset.add', { actor: u.id, targetType: 'institution', targetId: i.public_id, data: { asset: pid, kind: d.kind, byCharacter: c.id } }, t);
      return { ok: true, publicId: pid };
    });
  }
  async assignAsset(u: AuthUser, assetId: string, d: { characterId: string; to?: string | null }) {
    const a = await this.db.selectFrom('institution_assets').selectAll().where('public_id', '=', assetId.toUpperCase()).executeTakeFirst();
    if (!a) throw notFound('ASSET_NOT_FOUND', 'Nincs ilyen eszköz.');
    const { c } = await this.k.ic(u, d.characterId, 'faction.manage', { institutionId: a.institution_id });
    let to: string | null = null;
    if (d.to) {
      const tc = await this.k.icChar(d.to);
      const mem = await this.db.selectFrom('institution_members').select('id').where('institution_id', '=', a.institution_id).where('character_id', '=', tc.id).where('status', '=', 'ACTIVE').executeTakeFirst();
      if (!mem) throw bad('NOT_MEMBER', 'Eszköz csak az intézmény tagjának adható ki.');
      to = tc.id;
    }
    await this.db.updateTable('institution_assets').set({ assigned_to: to, status: to ? 'ASSIGNED' : 'AVAILABLE' }).where('id', '=', a.id).execute();
    await this.k.audit.log('gov.asset.assign', { actor: u.id, targetType: 'asset', targetId: a.public_id, data: { to, byCharacter: c.id } });
    return { ok: true };
  }

  // ---------- tulajdonosi (OOC) kezelés – mindenhez indoklás + audit ----------
  async ownerUpdate(u: AuthUser, id: string, d: { name?: string; shortName?: string; locationId?: string; monthlyBudget?: string; rules?: string; status?: 'ACTIVE' | 'SUSPENDED'; reason: string }) {
    const i = await this.k.inst(id);
    const set: any = { updated_at: new Date() };
    if (d.name) set.name = d.name; if (d.shortName) set.short_name = d.shortName; if (d.rules !== undefined) set.rules = d.rules; if (d.status) set.status = d.status;
    if (d.monthlyBudget !== undefined) set.monthly_budget = String(BigInt(d.monthlyBudget));
    if (d.locationId) { const l = await this.db.selectFrom('map_locations').select('id').where('public_id', '=', d.locationId.toUpperCase()).executeTakeFirst(); if (!l) throw notFound('LOCATION_NOT_FOUND', 'Nincs ilyen helyszín.'); set.location_id = l.id; }
    await this.db.updateTable('institutions').set(set).where('id', '=', i.id).execute();
    await this.k.audit.log('gov.institution.update', { actor: u.id, targetType: 'institution', targetId: i.public_id, data: { changes: { ...set, updated_at: undefined }, reason: d.reason } });
    return { ok: true };
  }
  async ownerRank(u: AuthUser, id: string, d: { rankId?: string; code: string; name: string; level: number; salaryHourly: string; permissions: string[]; active?: boolean; reason: string }) {
    const i = await this.k.inst(id);
    const bad1 = d.permissions.filter((p) => !IC_PERMISSIONS[p]);
    if (bad1.length) throw bad('BAD_PERMISSION', `Ismeretlen jogosultság: ${bad1.join(', ')}`);
    const vals = { code: d.code.toUpperCase(), name: d.name, level: d.level, salary_hourly: String(BigInt(d.salaryHourly)), permissions: d.permissions, active: d.active ?? true };
    let rid: string;
    if (d.rankId) {
      const r = await this.db.updateTable('institution_ranks').set(vals).where('id', '=', d.rankId).where('institution_id', '=', i.id).returning('id').executeTakeFirst();
      if (!r) throw notFound('RANK_NOT_FOUND', 'Nincs ilyen beosztás.'); rid = r.id;
      await sql`UPDATE employment_contracts e SET rate = ${vals.salary_hourly}::bigint FROM institution_members m WHERE m.contract_id = e.id AND m.rank_id = ${rid}::bigint AND e.status = 'ACTIVE' AND ${vals.salary_hourly}::bigint > 0`.execute(this.db);
    } else rid = (await this.db.insertInto('institution_ranks').values({ institution_id: i.id, ...vals }).returning('id').executeTakeFirstOrThrow()).id;
    await this.k.audit.log('gov.rank.save', { actor: u.id, targetType: 'institution', targetId: i.public_id, data: { rank: rid, ...vals, reason: d.reason } });
    return { ok: true, rankId: String(rid) };
  }
  /** Tulajdonos: tag felvétele / frakcióvezető kinevezése. */
  async ownerAddMember(u: AuthUser, id: string, d: { target: string; rankId: string; leader?: boolean; badge?: string; reason: string }) {
    const target = await this.k.icChar(d.target);
    return this.k.tx(async (t) => { const r = await this.addMemberTx(t, id, target.id, d.rankId, d.badge, !!d.leader, u.id, null); await this.k.audit.log('gov.owner.member', { actor: u.id, targetType: 'institution', targetId: id, data: { target: d.target, leader: !!d.leader, reason: d.reason } }, t); return r; });
  }
  async ownerSetLeader(u: AuthUser, id: string, memberId: string, d: { leader: boolean; reason: string }) {
    const i = await this.k.inst(id);
    const r = await this.db.updateTable('institution_members').set({ is_leader: d.leader }).where('id', '=', memberId).where('institution_id', '=', i.id).where('status', '<>', 'ENDED').executeTakeFirst();
    if (!Number(r.numUpdatedRows)) throw notFound('MEMBER_NOT_FOUND', 'Nincs ilyen tag.');
    await this.k.audit.log('gov.owner.leader', { actor: u.id, targetType: 'institution', targetId: i.public_id, data: { member: memberId, leader: d.leader, reason: d.reason } });
    return { ok: true };
  }
  async ownerMembers(id: string) {
    const i = await this.k.inst(id);
    const r = await sql<any>`SELECT m.id, m.badge_no, m.is_leader, m.status, m.joined_at, r.id::text AS rank_id, r.name AS rank, c.public_id AS character, c.last_name || ' ' || c.first_name AS name
      FROM institution_members m JOIN institution_ranks r ON r.id = m.rank_id JOIN characters c ON c.id = m.character_id WHERE m.institution_id = ${i.id} AND m.status <> 'ENDED' ORDER BY r.level DESC`.execute(this.db);
    const ranks = await sql<any>`SELECT id::text, code, name, level, salary_hourly::text, permissions, active FROM institution_ranks WHERE institution_id = ${i.id} ORDER BY level`.execute(this.db);
    const acc = await sql<any>`SELECT number, balance::text FROM ledger_accounts WHERE id = ${i.account_id}`.execute(this.db);
    return { institution: { id: i.public_id, name: i.name, type: i.type, shortName: i.short_name, monthlyBudget: String(i.monthly_budget), rules: i.rules, status: i.status, location: i.location_public_id }, account: acc.rows[0], members: r.rows, ranks: ranks.rows, permissions: IC_PERMISSIONS };
  }
  /** Költségvetési előirányzat: Államkincstár → intézményi számla (auditált főkönyvi tétel). */
  async allocate(u: AuthUser, id: string, d: { amount: string; reason: string; idempotencyKey: string }) {
    const i = await this.k.inst(id);
    const amt = BigInt(d.amount); if (amt <= 0n) throw bad('BAD_AMOUNT', 'Pozitív összeg kell.');
    return this.k.tx(async (t) => {
      const tre = await this.k.sys('TREASURY', t);
      const e = await this.k.post({ idempotencyKey: `gov-budget:${d.idempotencyKey}`, type: 'GOV_BUDGET', reason: `Költségvetési előirányzat – ${i.short_name}`.slice(0, 200), actorUserId: u.id,
        metadata: { institution: i.public_id, reason: d.reason }, lines: [{ accountId: tre.id, amount: -amt }, { accountId: i.account_id, amount: amt }] }, t);
      if (!e.replayed) await this.k.audit.log('gov.budget.allocate', { actor: u.id, targetType: 'institution', targetId: i.public_id, data: { amount: amt, reason: d.reason } }, t);
      return { ok: true, replayed: e.replayed, entryId: e.id };
    });
  }
  /** Közalkalmazotti bérfizetés: intézményenként, a lezárt (játékból jelentett) szolgálati idő után, az intézmény számlájáról. */
  async payroll(u: AuthUser | null, id: string, idem: string) {
    const i = await this.k.inst(id);
    return this.jobs.runPayroll({ businessId: null, institutionId: i.id }, u?.id || null, idem);
  }
  /** Állami jármű beszerzése a meglévő járműrendszerbe (intézményi tulajdon), az intézmény számlájáról. */
  async buyVehicle(u: AuthUser, id: string, d: { modelCode: string; reason: string; idempotencyKey: string }) {
    const i = await this.k.inst(id);
    return this.k.tx(async (t) => {
      const key = `inst-veh:${i.id}:${d.idempotencyKey}`;
      await this.k.keyLock(t, key);
      const prev = await t.selectFrom('journal_entries').select(['metadata']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, plate: prev.metadata?.plate };
      const m = await t.selectFrom('vehicle_models').selectAll().where('code', '=', d.modelCode).where('active', '=', true).executeTakeFirst();
      if (!m) throw notFound('MODEL_NOT_FOUND', 'Nincs ilyen típus.');
      const [plate, vin, reg] = [await this.k.assets.plate(t), await this.k.assets.vin(t), await this.k.assets.regNo(t)];
      const v = await t.insertInto('vehicles').values({ plate, vin, registration_no: reg, model_code: m.code, owner_character_id: null, owner_institution_id: i.id, color: 'Fehér', purchase_price: String(m.price),
        inspection_valid_until: new Date(Date.now() + 2 * 365 * 86400000).toISOString().slice(0, 10), insured_until: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10) }).returning('id').executeTakeFirstOrThrow();
      const tre = await this.k.sys('TREASURY', t);
      await this.k.post({ idempotencyKey: key, type: 'PURCHASE', reason: `Szolgálati jármű – ${m.make} ${m.model} (${plate}) – ${i.short_name}`.slice(0, 200), actorUserId: u.id, metadata: { plate, vehicleId: v.id, reason: d.reason },
        lines: [{ accountId: i.account_id, amount: -BigInt(m.price) }, { accountId: tre.id, amount: BigInt(m.price) }] }, t);
      const pid = await this.k.nextId(t, 'ESZ');
      await t.insertInto('institution_assets').values({ public_id: pid, institution_id: i.id, kind: 'VEHICLE', name: `${m.make} ${m.model}`, serial: plate, vehicle_id: v.id }).execute();
      await this.k.audit.log('gov.vehicle.buy', { actor: u.id, targetType: 'institution', targetId: i.public_id, data: { plate, model: m.code, reason: d.reason } }, t);
      return { ok: true, replayed: false, plate, vehicleId: v.id };
    });
  }
  /** Intézményi beszerzés egy vállalkozás készletéből (gyártás → vállalkozás → kórház): a pénz és az áru egy tranzakcióban mozog. */
  async procure(u: AuthUser, id: string, d: { characterId: string; businessId: string; siteId: string; itemCode: string; quantity: number; unitPrice: string; idempotencyKey: string }) {
    const i = await this.k.inst(id);
    const { c } = await this.k.ic(u, d.characterId, i.type === 'EMS' ? 'ems.stock' : 'faction.manage', { institutionId: i.id });
    if (!Number.isInteger(d.quantity) || d.quantity < 1 || d.quantity > 100000) throw bad('BAD_QTY', 'Érvénytelen mennyiség.');
    return this.k.tx(async (t) => {
      const key = `inst-proc:${i.id}:${d.idempotencyKey}`;
      await this.k.keyLock(t, key);
      if (await t.selectFrom('journal_entries').select('id').where('idempotency_key', '=', key).executeTakeFirst()) return { ok: true, replayed: true };
      const b = await t.selectFrom('businesses').selectAll().where((eb: any) => eb.or([eb(sql`id::text`, '=', d.businessId), eb('public_id', '=', d.businessId.toUpperCase())])).executeTakeFirst();
      if (!b || b.status !== 'ACTIVE') throw notFound('BUSINESS_NOT_FOUND', 'Nincs ilyen aktív vállalkozás.');
      const site = await t.selectFrom('business_sites').select(['id', 'business_id']).where('id', '=', d.siteId).executeTakeFirst();
      if (!site || site.business_id !== b.id) throw bad('BAD_SITE', 'A telephely nem a vállalkozásé.');
      const qty = BigInt(d.quantity), total = qty * BigInt(d.unitPrice);
      const entryId = (await sql<{ id: string }>`SELECT gen_random_uuid()::text AS id`.execute(t)).rows[0].id;
      const e = await this.k.post({ id: entryId, idempotencyKey: key, type: 'PROCUREMENT', reason: `Intézményi beszerzés – ${i.short_name}: ${qty} × ${d.itemCode} (${b.name})`.slice(0, 200), actorUserId: u.id, actorCharacterId: c.id,
        stock: { siteId: site.id, item: d.itemCode, qty, reason: 'INSTITUTION_SALE', ref: ['institution', i.public_id], actor: u.id },
        metadata: { institution: i.public_id, business: b.public_id, item: d.itemCode, qty: qty.toString() }, lines: [{ accountId: i.account_id, amount: -total }, { accountId: b.account_id, amount: total }] }, t);
      const r = await sql<any>`INSERT INTO institution_stock(institution_id, item_code, quantity) VALUES (${i.id}, ${d.itemCode}, ${qty.toString()}::bigint)
        ON CONFLICT (institution_id, item_code) DO UPDATE SET quantity = institution_stock.quantity + EXCLUDED.quantity RETURNING quantity`.execute(t);
      await t.insertInto('institution_stock_movements').values({ institution_id: i.id, item_code: d.itemCode, delta: qty.toString(), balance_after: r.rows[0].quantity, reason: 'PROCUREMENT', ref: b.public_id, actor_character_id: c.id, entry_id: e.id }).execute();
      await t.insertInto('trade_events').values({ kind: 'GOV_PROCUREMENT', item_code: d.itemCode, category: 'Állami beszerzés', quantity: qty.toString(), unit_price: d.unitPrice, total: total.toString(), ref_key: e.id, buyer_ref: i.public_id, seller_ref: b.public_id }).execute();
      return { ok: true, replayed: false, total: total.toString(), entryId: e.id };
    });
  }
  /** Intézményi készlet felhasználása (pl. kezelésnél gyógyszer) – a hívó tranzakciójában. */
  async consume(t: any, instId: string, item: string, qty: number, reason: string, ref: string, charId: string | null) {
    const r = await sql<any>`UPDATE institution_stock SET quantity = quantity - ${qty} WHERE institution_id = ${instId} AND item_code = ${item} AND quantity >= ${qty} RETURNING quantity`.execute(t);
    if (!r.rows[0]) throw bad('INSUFFICIENT_STOCK', `Nincs elég ${item} az intézmény készletében.`);
    await t.insertInto('institution_stock_movements').values({ institution_id: instId, item_code: item, delta: String(-qty), balance_after: r.rows[0].quantity, reason, ref, actor_character_id: charId }).execute();
  }
  async auditLog(q: { action?: string; limit?: number }) {
    const r = await sql<any>`SELECT a.created_at, a.action, a.target_type, a.target_id, a.data, u.username AS actor FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE a.action LIKE ${(q.action || 'gov.') + '%'} ORDER BY a.id DESC LIMIT ${Math.min(500, q.limit || 200)}`.execute(this.db);
    const queries = await sql<any>`SELECT q.created_at, q.kind, q.query, q.result_count, i.short_name AS institution, c.public_id AS character, c.last_name || ' ' || c.first_name AS officer
      FROM police_query_log q JOIN institutions i ON i.id = q.institution_id JOIN characters c ON c.id = q.character_id ORDER BY q.id DESC LIMIT 200`.execute(this.db);
    return { items: r.rows, queries: queries.rows };
  }
}
