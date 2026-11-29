import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { UwCore, GroupPerm, ALL_GROUP_PERMS } from './uw.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { SERVABLE } from '../connect/files.service';

/**
 * NEMESIS GANG ENGINE + ORGANIZED CRIME – bandák (GANG) és nagyobb bűnszervezetek (ORG).
 * Közös adatmodell, de elkülönített fajta: a szervezet hierarchikus (szülő-szerepkörök), NPC-kapcsolati hálóval, küldetésekkel,
 * szabályzattal; a banda laposabb, területi befolyásra épül. A tagság SOHA nem nyilvános: csak a tagok és – indoklással, auditálva –
 * a tulajdonos láthatja.
 */
const ROLES: Record<'GANG' | 'ORG', { code: string; name: string; level: number; parent?: string; perms: GroupPerm[]; share: number }[]> = {
  GANG: [
    { code: 'VEZER', name: 'Vezér', level: 100, perms: ALL_GROUP_PERMS, share: 3000 },
    { code: 'HELYETTES', name: 'Helyettes', level: 80, perms: ['INVITE', 'KICK', 'PROMOTE', 'TREASURY', 'INVENTORY', 'MISSIONS', 'TERRITORY', 'DIPLOMACY'], share: 2000 },
    { code: 'TAG', name: 'Tag', level: 30, perms: ['MISSIONS', 'INVENTORY'], share: 1000 },
    { code: 'UJONC', name: 'Újonc', level: 1, perms: [], share: 500 },
  ],
  ORG: [
    { code: 'FONOK', name: 'Főnök', level: 100, perms: ALL_GROUP_PERMS, share: 3000 },
    { code: 'TANACSADO', name: 'Tanácsadó', level: 90, parent: 'FONOK', perms: ['DIPLOMACY', 'TREASURY', 'LAUNDER'], share: 2000 },
    { code: 'KAPITANY', name: 'Kapitány', level: 70, parent: 'FONOK', perms: ['INVITE', 'KICK', 'PROMOTE', 'MISSIONS', 'TERRITORY', 'LAB', 'INVENTORY'], share: 1500 },
    { code: 'KATONA', name: 'Katona', level: 30, parent: 'KAPITANY', perms: ['MISSIONS', 'INVENTORY'], share: 800 },
    { code: 'PARTNER', name: 'Partner', level: 10, parent: 'KAPITANY', perms: [], share: 400 },
  ],
};
const KIND_HU = { GANG: 'banda', ORG: 'bűnszervezet' } as const;

@Injectable()
export class GroupsService {
  constructor(private c: UwCore) {}
  /** CORE 7.1: banda → crime.groups, bűnszervezet → crime.organizations. Kikapcsolt modulnál nincs új tevékenység,
   *  de kilépés, kivét, raktárból kivétel és feloszlatás továbbra is lehetséges (a vagyon nem ragad be). */
  private gate(kind: string, what: string) { return this.c.k.requireModule(kind === 'ORG' ? 'crime.organizations' : 'crime.groups', what); }
  private get db() { return this.c.db; }

  // ---------- alapítás ----------
  async found(u: AuthUser, d: { characterId: string; kind: 'GANG' | 'ORG'; name: string; tag: string; color?: string; motto?: string; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    const kind = d.kind === 'ORG' ? 'ORG' : 'GANG';
    await this.gate(kind, 'az alapítás');
    const name = this.c.k.cx.validText(d.name, 40, 'A név').trim(), tag = String(d.tag || '').trim().toUpperCase();
    this.c.assert(name.length >= 3, 'BAD_NAME', 'A név 3–40 karakter.');
    this.c.assert(/^[A-ZÁÉÍÓÖŐÚÜŰ0-9]{2,5}$/.test(tag), 'BAD_TAG', 'A rövidítés 2–5 nagybetű vagy szám.');
    if (d.color) this.c.assert(/^#[0-9a-fA-F]{6}$/.test(d.color), 'BAD_COLOR', 'A szín formátuma: #RRGGBB.');
    const key = `grp-found:${ch.id}:${d.idempotencyKey}`;
    return this.c.tx(async (t) => {
      await this.c.k.lock(t, key);
      const prev = await t.selectFrom('journal_entries').select(['metadata']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, id: (prev.metadata as any).group };
      await this.c.k.lock(t, `grp-member:${ch.id}`);
      this.c.assert(!(await this.c.membership(t, ch.id, kind)).length, 'ALREADY_IN_GROUP', `Már tagja vagy egy ${KIND_HU[kind]}nak.`, 'conflict');
      if (kind === 'ORG') this.c.assert((await this.c.repOf(t, ch.id)) >= (await this.c.int('org_found_min_rep')), 'REPUTATION', 'Szervezetalapításhoz nagyobb alvilági ismertség kell.', 'forbidden');
      const fee = BigInt(await this.c.int(kind === 'ORG' ? 'org_found_fee' : 'gang_found_fee'));
      const pid = await this.c.nextId(kind === 'ORG' ? 'SZV' : 'BND', t);
      let g: any;
      try { g = await t.insertInto('crime_groups').values({ public_id: pid, kind, name, tag, color: d.color || '#d8ad56', motto: d.motto ? String(d.motto).slice(0, 120) : null, founder_character_id: ch.id, max_members: kind === 'ORG' ? 60 : 25 }).returning(['id']).executeTakeFirstOrThrow(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('NAME_TAKEN', 'Ez a név vagy rövidítés már foglalt.'); throw e; }
      const ids = new Map<string, number>();
      for (const r of ROLES[kind]) {
        const row = await t.insertInto('crime_group_roles').values({ group_id: g.id, code: r.code, name: r.name, level: r.level, parent_role_id: r.parent ? ids.get(r.parent) : null, permissions: r.perms, payout_share_bps: r.share }).returning(['id']).executeTakeFirstOrThrow();
        ids.set(r.code, row.id);
      }
      await t.insertInto('crime_group_members').values({ group_id: g.id, character_id: ch.id, role_id: ids.get(ROLES[kind][0].code), trust: 100 }).execute();
      await this.c.groupAccount(t, g.id, 'GROUP_FUND'); await this.c.groupAccount(t, g.id, 'DIRTY_CASH');
      await t.insertInto('containers').values({ kind: 'CRIME_GROUP', ref_id: g.id, capacity_g: kind === 'ORG' ? 2000000 : 500000 }).execute();
      if (fee > 0n) {
        const acc = await this.c.k.account(t, ch.id, 'CHECKING');
        this.c.assert(BigInt(acc.balance) >= fee, 'INSUFFICIENT_FUNDS', `Az alapítás díja ${fee} NFt.`);
        await this.c.post(t, { idempotencyKey: key, type: 'FEE', reason: `${kind === 'ORG' ? 'Szervezet' : 'Banda'}alapítás (fiktív bejegyzési díj)`, actorUserId: u.id, actorCharacterId: ch.id, metadata: { group: pid },
          lines: [{ accountId: acc.id, amount: -fee }, { accountId: (await this.c.treasury(t)).id, amount: fee }] });
      }
      await this.channels(t, g.id, pid, name);
      await this.c.groupHistory(t, g.id, 'FOUNDED', `${name} [${tag}] megalakult.`, ch.id);
      await this.c.log('crime.group.found', u.id, 'crime_group', pid, { kind }, t);
      return { ok: true, replayed: false, id: pid, fee: fee.toString() };
    });
  }
  /** belső kommunikáció a NEMESIS Connecten: IC, privát kategória + csatornák (CRIME_GROUP tulajdonos – csak aktív tag fér hozzá) */
  private async channels(t: any, groupId: string, pid: string, name: string) {
    const cat = await t.insertInto('chat_categories').values({ name: `${name} (belső)`.slice(0, 80), scope: 'IC', owner_type: 'CRIME_GROUP', owner_ref: pid, position: 200 }).returning('id').executeTakeFirstOrThrow();
    for (const [kind, nm, topic, pos, wp] of [['ANNOUNCEMENT', 'közlemények', 'Vezetőségi közlemények', 0, 'manager'], ['TEXT', 'belső', 'Belső IC beszélgetés', 1, null], ['TEXT', 'akciók', 'Akciók szervezése (IC)', 2, null]] as const)
      await t.insertInto('chat_channels').values({ public_id: await this.c.k.cx.nextId('CH', t), kind, scope: 'IC', visibility: 'PRIVATE', category_id: cat.id, name: nm, topic, owner_type: 'CRIME_GROUP', owner_ref: pid, position: pos, write_perm: wp }).execute();
  }

  // ---------- saját csoport(ok) – csak tagként ----------
  async mine(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    const ms = await this.c.membership(this.db, ch.id);
    const out = [];
    for (const m of ms) out.push(await this.view(m, ch.id));
    return { items: out, invites: await this.myInvites(ch.id) };
  }
  private async view(m: any, charId: string) {
    const db = this.db, perms: string[] = m.permissions || [];
    const can = (p: string) => perms.includes(p) || perms.includes('MANAGE');
    const g = await db.selectFrom('crime_groups').selectAll().where('id', '=', m.group_id).executeTakeFirstOrThrow();
    const members = (await sql<any>`SELECT c.public_id, c.last_name || ' ' || c.first_name AS name, r.code AS role, r.name AS role_name, r.level, gm.joined_at, gm.trust
      FROM crime_group_members gm JOIN characters c ON c.id = gm.character_id JOIN crime_group_roles r ON r.id = gm.role_id WHERE gm.group_id = ${g.id} AND gm.status = 'ACTIVE' ORDER BY r.level DESC, gm.joined_at`.execute(db)).rows
      .map((x: any) => ({ id: x.public_id, name: x.name, role: x.role, roleName: x.role_name, level: x.level, joinedAt: x.joined_at, ...(can('PROMOTE') ? { trust: x.trust } : {}) }));
    const roles = (await db.selectFrom('crime_group_roles as r').leftJoin('crime_group_roles as p', 'p.id', 'r.parent_role_id').select(['r.code', 'r.name', 'r.level', 'r.permissions', 'r.payout_share_bps', 'p.code as parent']).where('r.group_id', '=', g.id).orderBy('r.level', 'desc').execute());
    const acc = await db.selectFrom('ledger_accounts').select(['kind', 'balance', 'number']).where('owner_type', '=', 'CRIME_GROUP').where('owner_id', '=', g.id).execute();
    const cont = await db.selectFrom('containers').select(['id', 'capacity_g']).where('kind', '=', 'CRIME_GROUP').where('ref_id', '=', g.id).executeTakeFirst();
    const stash = cont ? await db.selectFrom('item_instances as i').innerJoin('item_catalog as c', 'c.code', 'i.item_code').select(['i.id', 'i.item_code', 'c.name', 'i.quantity', 'i.condition_pct']).where('i.container_id', '=', cont.id).orderBy('c.name').execute() : [];
    const assets = (await sql<any>`SELECT a.id, a.asset_type, COALESCE(p.public_id, v.plate) AS ref, COALESCE(l.name, v.model_code) AS name, c.public_id AS contributed_by FROM crime_group_assets a
      LEFT JOIN properties p ON a.asset_type = 'PROPERTY' AND p.id = a.asset_id LEFT JOIN map_locations l ON l.id = p.location_id LEFT JOIN vehicles v ON a.asset_type = 'VEHICLE' AND v.id = a.asset_id
      JOIN characters c ON c.id = a.contributed_by WHERE a.group_id = ${g.id} AND a.status = 'ACTIVE'`.execute(db)).rows;
    const rel = (await sql<any>`SELECT r.id, r.kind, r.status, r.created_at, o.public_id, o.name, o.tag, (r.proposed_by = ${g.id}) AS outgoing FROM crime_group_relations r
      JOIN crime_groups o ON o.id = CASE WHEN r.a_group_id = ${g.id} THEN r.b_group_id ELSE r.a_group_id END WHERE (r.a_group_id = ${g.id} OR r.b_group_id = ${g.id}) AND r.status IN ('PENDING','ACTIVE')`.execute(db)).rows;
    const terr = (await sql<any>`SELECT l.public_id, l.name, l.district, ti.points, (tr.controller_group_id = ${g.id}) AS controlled FROM territory_influence ti JOIN territories tr ON tr.id = ti.territory_id JOIN map_locations l ON l.id = tr.location_id
      WHERE ti.group_id = ${g.id} AND ti.points > 0 ORDER BY ti.points DESC`.execute(db)).rows;
    const contacts = g.kind === 'ORG' ? (await sql<any>`SELECT n.code, n.name, n.specialty, n.description, n.min_group_level, n.unlock_cost::text, oc.trust, oc.unlocked_at FROM crime_npc_contacts n
      LEFT JOIN crime_org_contacts oc ON oc.contact_code = n.code AND oc.group_id = ${g.id} WHERE n.active ORDER BY n.min_group_level`.execute(db)).rows : [];
    const history = await db.selectFrom('crime_group_history as h').leftJoin('characters as c', 'c.id', 'h.actor_character_id').select(['h.kind', 'h.text', 'h.created_at', 'c.public_id as actor']).where('h.group_id', '=', g.id).orderBy('h.id', 'desc').limit(40).execute();
    const invites = can('INVITE') ? await db.selectFrom('crime_group_invites as i').innerJoin('characters as c', 'c.id', 'i.character_id').select(['i.id', 'c.public_id', 'c.last_name', 'c.first_name', 'i.status', 'i.expires_at']).where('i.group_id', '=', g.id).where('i.status', '=', 'PENDING').execute() : [];
    return { id: g.public_id, kind: g.kind, name: g.name, tag: g.tag, color: g.color, motto: g.motto, rules: g.rules, logo: g.logo_file_id ? `/api/connect/files/${g.logo_file_id}` : null, level: g.level, xp: Number(g.xp),
      reputation: g.reputation, maxMembers: g.max_members, createdAt: g.created_at,
      me: { role: m.role_code, roleName: m.role_name, level: m.role_level, permissions: perms },
      members, roles: roles.map((r: any) => ({ code: r.code, name: r.name, level: r.level, permissions: r.permissions, payoutShareBps: r.payout_share_bps, parent: r.parent })),
      treasury: can('TREASURY') ? acc.map((a: any) => ({ kind: a.kind, balance: a.balance, number: a.number })) : null,
      stash: { capacityKg: cont ? Number(cont.capacity_g) / 1000 : 0, items: stash }, assets, relations: rel, territories: terr, contacts, history,
      pendingInvites: invites.map((i: any) => ({ id: i.id, character: i.public_id, name: `${i.last_name} ${i.first_name}`, expiresAt: i.expires_at })) };
  }
  private async myInvites(charId: string) {
    return (await sql<any>`SELECT i.id, g.kind, g.name, g.tag, r.name AS role, i.expires_at FROM crime_group_invites i JOIN crime_groups g ON g.id = i.group_id JOIN crime_group_roles r ON r.id = i.role_id
      WHERE i.character_id = ${charId} AND i.status = 'PENDING' AND i.expires_at > now() AND g.status = 'ACTIVE'`.execute(this.db)).rows;
  }

  // ---------- tagság ----------
  async invite(u: AuthUser, d: { characterId: string; group: string; target: string; role?: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group, 'INVITE');
      await this.gate(m.kind, 'a meghívás');
      const target = await this.c.k.activeChar(d.target, t);
      this.c.assert(target.id !== ch.id, 'SELF', 'Saját magadat nem hívhatod meg.');
      this.c.assert(!(await this.c.membership(t, target.id, m.kind)).length, 'TARGET_IN_GROUP', `A karakter már egy másik ${KIND_HU[m.kind as 'GANG']} tagja.`, 'conflict');
      const g = await t.selectFrom('crime_groups').select(['max_members']).where('id', '=', m.group_id).executeTakeFirstOrThrow();
      const n = Number((await t.selectFrom('crime_group_members').select(sql<number>`count(*)::int`.as('n')).where('group_id', '=', m.group_id).where('status', '=', 'ACTIVE').executeTakeFirst()).n);
      this.c.assert(n < g.max_members, 'GROUP_FULL', 'A csoport megtelt.', 'conflict');
      const role = await t.selectFrom('crime_group_roles').selectAll().where('group_id', '=', m.group_id).where('code', '=', String(d.role || '').toUpperCase() || (m.kind === 'ORG' ? 'PARTNER' : 'UJONC')).executeTakeFirst()
        || await t.selectFrom('crime_group_roles').selectAll().where('group_id', '=', m.group_id).orderBy('level').executeTakeFirstOrThrow();
      this.c.assert(role.level < m.role_level, 'ROLE_TOO_HIGH', 'Csak nálad alacsonyabb rangra hívhatsz meg.', 'forbidden');
      let inv: any;
      try { inv = await t.insertInto('crime_group_invites').values({ group_id: m.group_id, character_id: target.id, invited_by: ch.id, role_id: role.id, expires_at: new Date(Date.now() + (await this.c.int('group_invite_hours')) * 3600e3) }).returning(['id']).executeTakeFirstOrThrow(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_INVITED', 'Már van függő meghívása.'); throw e; }
      await this.c.groupHistory(t, m.group_id, 'INVITE', `Meghívás: ${target.fullName}`, ch.id);
      await this.c.k.notifyChar(target.id, { kind: 'CRIME_INVITE', title: 'Bizalmas meghívás érkezett', body: 'Egy csoport tagjai közé hívtak. Részletek: Alvilág oldal.', link: '#alvilag' });
      return { ok: true, invite: inv.id };
    });
  }
  async respond(u: AuthUser, d: { characterId: string; invite: string; accept: boolean }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      await this.c.k.lock(t, `grp-member:${ch.id}`);
      const inv = await t.selectFrom('crime_group_invites as i').innerJoin('crime_groups as g', 'g.id', 'i.group_id').selectAll('i').select(['g.kind', 'g.status as gstatus', 'g.name', 'g.max_members'])
        .where('i.id', '=', d.invite).where('i.character_id', '=', ch.id).forUpdate('i').executeTakeFirst();
      if (!inv || inv.status !== 'PENDING') throw notFound('INVITE_NOT_FOUND', 'Nincs ilyen függő meghívásod.');
      if (new Date(inv.expires_at) < new Date() || inv.gstatus !== 'ACTIVE') { await t.updateTable('crime_group_invites').set({ status: 'EXPIRED' }).where('id', '=', inv.id).execute(); throw conflict('INVITE_EXPIRED', 'A meghívás lejárt.'); }
      if (!d.accept) { await t.updateTable('crime_group_invites').set({ status: 'DECLINED' }).where('id', '=', inv.id).execute(); return { ok: true, joined: false }; }
      this.c.assert(!(await this.c.membership(t, ch.id, inv.kind)).length, 'ALREADY_IN_GROUP', `Már tagja vagy egy ${KIND_HU[inv.kind as 'GANG']}nak.`, 'conflict');
      const n = Number((await t.selectFrom('crime_group_members').select(sql<number>`count(*)::int`.as('n')).where('group_id', '=', inv.group_id).where('status', '=', 'ACTIVE').executeTakeFirst()).n);
      this.c.assert(n < inv.max_members, 'GROUP_FULL', 'A csoport megtelt.', 'conflict');
      await t.insertInto('crime_group_members').values({ group_id: inv.group_id, character_id: ch.id, role_id: inv.role_id }).execute();
      await t.updateTable('crime_group_invites').set({ status: 'ACCEPTED' }).where('id', '=', inv.id).execute();
      await this.c.groupHistory(t, inv.group_id, 'JOIN', `Új tag: ${ch.fullName}`, ch.id);
      this.c.k.cx.invalidate(u.id);
      return { ok: true, joined: true, group: (await t.selectFrom('crime_groups').select('public_id').where('id', '=', inv.group_id).executeTakeFirst()).public_id };
    });
  }
  async leave(u: AuthUser, d: { characterId: string; group: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group);
      this.c.assert(m.role_level < 100, 'LEADER_CANNOT_LEAVE', 'A vezető nem léphet ki: előbb add át a vezetést, vagy szüntesd meg a csoportot.', 'conflict');
      await t.updateTable('crime_group_members').set({ status: 'LEFT', left_at: new Date() }).where('id', '=', m.member_id).execute();
      await this.c.groupHistory(t, m.group_id, 'LEAVE', `Kilépett: ${ch.fullName}`, ch.id);
      return { ok: true };
    });
  }
  private async target(t: any, m: any, ref: string) {
    const c = await this.c.k.char(ref, t);
    const tm = await t.selectFrom('crime_group_members as gm').innerJoin('crime_group_roles as r', 'r.id', 'gm.role_id').select(['gm.id', 'gm.character_id', 'r.level', 'r.code'])
      .where('gm.group_id', '=', m.group_id).where('gm.character_id', '=', c.id).where('gm.status', '=', 'ACTIVE').executeTakeFirst();
    if (!tm) throw notFound('MEMBER_NOT_FOUND', 'Nincs ilyen tag.');
    return { c, tm };
  }
  async kick(u: AuthUser, d: { characterId: string; group: string; target: string; reason: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group, 'KICK');
      const { c, tm } = await this.target(t, m, d.target);
      this.c.assert(tm.level < m.role_level, 'RANK', 'Csak nálad alacsonyabb rangú tagot zárhatsz ki.', 'forbidden');
      await t.updateTable('crime_group_members').set({ status: 'KICKED', left_at: new Date() }).where('id', '=', tm.id).execute();
      await this.c.groupHistory(t, m.group_id, 'KICK', `Kizárva: ${c.fullName}${d.reason ? ' – ' + String(d.reason).slice(0, 120) : ''}`, ch.id);
      return { ok: true };
    });
  }
  async setRole(u: AuthUser, d: { characterId: string; group: string; target: string; role: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group, 'PROMOTE');
      const { c, tm } = await this.target(t, m, d.target);
      const role = await t.selectFrom('crime_group_roles').selectAll().where('group_id', '=', m.group_id).where('code', '=', String(d.role).toUpperCase()).executeTakeFirst();
      if (!role) throw notFound('ROLE_NOT_FOUND', 'Nincs ilyen rang.');
      this.c.assert(tm.level < m.role_level && role.level < m.role_level, 'RANK', 'Csak nálad alacsonyabb rangú tagot, nálad alacsonyabb rangra sorolhatsz.', 'forbidden');
      await t.updateTable('crime_group_members').set({ role_id: role.id }).where('id', '=', tm.id).execute();
      await this.c.groupHistory(t, m.group_id, 'ROLE', `${c.fullName} új rangja: ${role.name}`, ch.id);
      return { ok: true };
    });
  }
  async transferLead(u: AuthUser, d: { characterId: string; group: string; target: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group, 'MANAGE');
      this.c.assert(m.role_level === 100, 'LEADER_ONLY', 'Csak a vezető adhatja át a vezetést.', 'forbidden');
      const { c, tm } = await this.target(t, m, d.target);
      const second = await t.selectFrom('crime_group_roles').select('id').where('group_id', '=', m.group_id).where('level', '<', 100).orderBy('level', 'desc').executeTakeFirstOrThrow();
      await t.updateTable('crime_group_members').set({ role_id: m.role_id }).where('id', '=', tm.id).execute();
      await t.updateTable('crime_group_members').set({ role_id: second.id }).where('id', '=', m.member_id).execute();
      await this.c.groupHistory(t, m.group_id, 'LEADER', `Vezetőváltás: ${c.fullName}`, ch.id);
      return { ok: true };
    });
  }
  async upsertRole(u: AuthUser, d: { characterId: string; group: string; code: string; name: string; level: number; permissions: string[]; parent?: string; payoutShareBps?: number }) {
    const ch = await this.c.myChar(u, d.characterId);
    const code = String(d.code || '').toUpperCase();
    this.c.assert(/^[A-Z_]{2,20}$/.test(code), 'BAD_CODE', 'A rangkód 2–20 nagybetű.');
    this.c.assert(Number.isInteger(d.level) && d.level >= 1 && d.level < 100, 'BAD_LEVEL', 'A szint 1–99 (a 100 a vezetőé).');
    const perms = [...new Set((d.permissions || []).map((p) => String(p).toUpperCase()))];
    this.c.assert(perms.every((p) => (ALL_GROUP_PERMS as string[]).includes(p)), 'BAD_PERMISSION', `Ismeretlen jogosultság. Lehetséges: ${ALL_GROUP_PERMS.join(', ')}`);
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group, 'MANAGE');
      const parent = d.parent ? await t.selectFrom('crime_group_roles').select(['id', 'level']).where('group_id', '=', m.group_id).where('code', '=', String(d.parent).toUpperCase()).executeTakeFirst() : null;
      if (d.parent) this.c.assert(parent && parent.level > d.level, 'BAD_PARENT', 'A fölérendelt rangnak magasabb szintűnek kell lennie.');
      await t.insertInto('crime_group_roles').values({ group_id: m.group_id, code, name: this.c.k.cx.validText(d.name, 30, 'A rang neve').trim(), level: d.level, permissions: perms, parent_role_id: parent?.id || null, payout_share_bps: Math.max(0, Math.min(10000, d.payoutShareBps || 0)) })
        .onConflict((oc: any) => oc.columns(['group_id', 'code']).doUpdateSet({ name: d.name, level: d.level, permissions: perms, parent_role_id: parent?.id || null, payout_share_bps: Math.max(0, Math.min(10000, d.payoutShareBps || 0)) })).execute();
      await this.c.groupHistory(t, m.group_id, 'ROLES', `Rang módosítva: ${code}`, ch.id);
      return { ok: true };
    });
  }
  async settings(u: AuthUser, d: { characterId: string; group: string; rules?: string; motto?: string; color?: string; logoFileId?: string | null }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group, 'MANAGE');
      const set: any = {};
      if (d.rules !== undefined) set.rules = this.c.k.cx.validText(d.rules, 4000, 'A szabályzat');
      if (d.motto !== undefined) set.motto = String(d.motto).slice(0, 120);
      if (d.color) { this.c.assert(/^#[0-9a-fA-F]{6}$/.test(d.color), 'BAD_COLOR', 'Formátum: #RRGGBB.'); set.color = d.color; }
      if (d.logoFileId !== undefined) {
        if (d.logoFileId) { // a logó csak a feltöltő saját, vírusellenőrzött képe lehet
          const f = await t.selectFrom('files').select(['id', 'owner_user_id', 'kind', 'scan_status']).where('id', '=', d.logoFileId).executeTakeFirst();
          this.c.assert(f && f.owner_user_id === u.id && f.kind === 'IMAGE' && SERVABLE.includes(f.scan_status), 'BAD_LOGO', 'A logó csak saját, ellenőrzött kép lehet.');
        }
        set.logo_file_id = d.logoFileId || null;
      }
      if (Object.keys(set).length) await t.updateTable('crime_groups').set(set).where('id', '=', m.group_id).execute();
      await this.c.groupHistory(t, m.group_id, 'SETTINGS', 'Csoportbeállítások módosítva', ch.id, { fields: Object.keys(set) });
      return { ok: true };
    });
  }

  // ---------- közös virtuális vagyon (ugyanazon a főkönyvön) ----------
  async deposit(u: AuthUser, d: { characterId: string; group: string; amount: string; from: 'CASH' | 'CHECKING' | 'DIRTY_CASH'; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId); const amt = BigInt(d.amount);
    this.c.assert(amt > 0n, 'BAD_AMOUNT', 'Pozitív összeg kell.');
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group);
      await this.gate(m.kind, 'a befizetés');
      const from = d.from === 'DIRTY_CASH' ? await this.c.dirtyAccount(t, ch.id) : await this.c.k.account(t, ch.id, d.from === 'CASH' ? 'CASH' : 'CHECKING');
      const to = await this.c.groupAccount(t, m.group_id, d.from === 'DIRTY_CASH' ? 'DIRTY_CASH' : 'GROUP_FUND');
      const e = await this.c.post(t, { idempotencyKey: `grp-dep:${ch.id}:${d.idempotencyKey}`, type: 'GROUP_DEPOSIT', reason: `Befizetés a csoportkasszába`, actorUserId: u.id, actorCharacterId: ch.id, metadata: { group: m.public_id },
        lines: [{ accountId: from.id, amount: -amt }, { accountId: to.id, amount: amt }] });
      if (!e.replayed) await this.c.groupHistory(t, m.group_id, 'DEPOSIT', `Befizetés: ${amt} NFt (${d.from === 'DIRTY_CASH' ? 'tisztázatlan' : 'tiszta'})`, ch.id);
      return { ok: true, entryId: e.id, replayed: e.replayed };
    });
  }
  async withdraw(u: AuthUser, d: { characterId: string; group: string; amount: string; kind: 'GROUP_FUND' | 'DIRTY_CASH'; to?: string; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId); const amt = BigInt(d.amount);
    this.c.assert(amt > 0n, 'BAD_AMOUNT', 'Pozitív összeg kell.');
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group, 'TREASURY');
      const rc = d.to ? (await this.target(t, m, d.to)).c : ch;
      const from = await this.c.groupAccount(t, m.group_id, d.kind === 'DIRTY_CASH' ? 'DIRTY_CASH' : 'GROUP_FUND');
      const to = d.kind === 'DIRTY_CASH' ? await this.c.dirtyAccount(t, rc.id) : await this.c.k.account(t, rc.id, 'CHECKING');
      const e = await this.c.post(t, { idempotencyKey: `grp-wd:${ch.id}:${d.idempotencyKey}`, type: 'GROUP_WITHDRAW', reason: `Kifizetés a csoportkasszából`, actorUserId: u.id, actorCharacterId: ch.id, metadata: { group: m.public_id, to: rc.public_id },
        lines: [{ accountId: from.id, amount: -amt }, { accountId: to.id, amount: amt }] });
      if (!e.replayed) await this.c.groupHistory(t, m.group_id, 'WITHDRAW', `Kifizetés: ${amt} NFt → ${rc.fullName}`, ch.id);
      return { ok: true, entryId: e.id, replayed: e.replayed };
    });
  }

  // ---------- közös inventory (a meglévő tárolórendszer, CRIME_GROUP tároló) ----------
  async stash(u: AuthUser, d: { characterId: string; group: string; instanceId: string; quantity: number; direction: 'IN' | 'OUT'; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    const key = `grp-stash:${ch.id}:${d.idempotencyKey}`;
    return this.c.tx(async (t) => {
      await this.c.k.lock(t, key); if (await this.c.k.seenKey(t, key)) return { ok: true, replayed: true };
      const m = await this.c.requireGroupPerm(t, ch.id, d.group, d.direction === 'OUT' ? 'INVENTORY' : undefined);
      const gc = await t.selectFrom('containers').selectAll().where('kind', '=', 'CRIME_GROUP').where('ref_id', '=', m.group_id).executeTakeFirstOrThrow();
      const cc = await this.c.k.charContainer(t, ch.id);
      const [from, to] = d.direction === 'OUT' ? [gc, cc] : [cc, gc];
      const inst = await t.selectFrom('item_instances').selectAll().where('id', '=', d.instanceId).where('container_id', '=', from.id).forUpdate().executeTakeFirst();
      if (!inst) throw notFound('ITEM_NOT_FOUND', 'Nincs ilyen tárgy.');
      this.c.assert(Number.isInteger(d.quantity) && d.quantity >= 1 && d.quantity <= inst.quantity, 'BAD_QTY', 'Érvénytelen darabszám.');
      const it = await t.selectFrom('item_catalog').select(['weight_g']).where('code', '=', inst.item_code).executeTakeFirstOrThrow();
      await this.c.k.inventory.checkCapacity(t, to.id, BigInt(it.weight_g) * BigInt(d.quantity));
      const newId = await this.c.k.inventory.moveQty(t, inst, d.quantity, to.id);
      await this.c.k.itemEvent(t, { key, kind: d.direction === 'OUT' ? 'GROUP_OUT' : 'GROUP_IN', code: inst.item_code, instanceId: inst.id, toInstanceId: newId || null, from: from.id, to: to.id, qty: d.quantity, userId: u.id, charId: ch.id });
      await this.c.groupHistory(t, m.group_id, d.direction === 'OUT' ? 'STASH_OUT' : 'STASH_IN', `${d.direction === 'OUT' ? 'Kivét' : 'Betét'}: ${d.quantity} × ${inst.item_code}`, ch.id);
      return { ok: true, replayed: false };
    });
  }

  // ---------- csoporthoz rendelt ingatlan / jármű (a hivatalos tulajdonjog NEM változik) ----------
  async contributeAsset(u: AuthUser, d: { characterId: string; group: string; assetType: 'PROPERTY' | 'VEHICLE'; ref: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group);
      const a = d.assetType === 'VEHICLE'
        ? await t.selectFrom('vehicles').select(['id', 'owner_character_id']).where('plate', '=', String(d.ref).toUpperCase()).executeTakeFirst()
        : await t.selectFrom('properties').select(['id', 'owner_character_id']).where('public_id', '=', String(d.ref).toUpperCase()).executeTakeFirst();
      this.c.assert(a && a.owner_character_id === ch.id, 'NOT_OWNER', 'Csak a saját (hivatalosan a te nevedre szóló) eszközödet rendelheted a csoporthoz.', 'forbidden');
      try { await t.insertInto('crime_group_assets').values({ group_id: m.group_id, asset_type: d.assetType, asset_id: a.id, contributed_by: ch.id }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('ASSET_ASSIGNED', 'Ez az eszköz már egy csoporthoz van rendelve.'); throw e; }
      await this.c.groupHistory(t, m.group_id, 'ASSET', `${d.assetType === 'VEHICLE' ? 'Jármű' : 'Ingatlan'} a csoport használatában: ${d.ref}`, ch.id);
      return { ok: true };
    });
  }
  async removeAsset(u: AuthUser, d: { characterId: string; group: string; assetId: number }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group);
      const a = await t.selectFrom('crime_group_assets').selectAll().where('id', '=', d.assetId).where('group_id', '=', m.group_id).where('status', '=', 'ACTIVE').executeTakeFirst();
      if (!a) throw notFound('ASSET_NOT_FOUND', 'Nincs ilyen csoporteszköz.');
      this.c.assert(a.contributed_by === ch.id || (m.permissions || []).includes('MANAGE'), 'GROUP_PERMISSION', 'Csak a felajánló vagy a vezetés vonhatja vissza.', 'forbidden');
      await t.updateTable('crime_group_assets').set({ status: 'REMOVED' }).where('id', '=', a.id).execute();
      return { ok: true };
    });
  }

  // ---------- szövetségek, rivalizálás ----------
  async proposeRelation(u: AuthUser, d: { characterId: string; group: string; other: string; kind: 'ALLIANCE' | 'RIVALRY' | 'TRUCE' }) {
    const ch = await this.c.myChar(u, d.characterId);
    this.c.assert(['ALLIANCE', 'RIVALRY', 'TRUCE'].includes(d.kind), 'BAD_KIND', 'Ismeretlen kapcsolat.');
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group, 'DIPLOMACY');
      await this.gate(m.kind, 'a kapcsolatfelvétel');
      const o = await t.selectFrom('crime_groups').select(['id', 'name']).where((eb: any) => eb.or([eb('public_id', '=', String(d.other).toUpperCase()), eb('tag', '=', String(d.other).toUpperCase())])).where('status', '=', 'ACTIVE').executeTakeFirst();
      if (!o || o.id === m.group_id) throw notFound('GROUP_NOT_FOUND', 'Nincs ilyen (másik) csoport.');
      const [a, b] = m.group_id < o.id ? [m.group_id, o.id] : [o.id, m.group_id];
      await t.updateTable('crime_group_relations').set({ status: 'ENDED', ended_at: new Date() }).where('a_group_id', '=', a).where('b_group_id', '=', b).where('status', 'in', ['PENDING', 'ACTIVE']).execute();
      // rivalizálás egyoldalú; szövetséghez / fegyverszünethez a másik fél hozzájárulása kell
      await t.insertInto('crime_group_relations').values({ a_group_id: a, b_group_id: b, kind: d.kind, status: d.kind === 'RIVALRY' ? 'ACTIVE' : 'PENDING', proposed_by: m.group_id }).execute();
      await this.c.groupHistory(t, m.group_id, 'RELATION', `${({ ALLIANCE: 'Szövetségi ajánlat', RIVALRY: 'Rivalizálás kihirdetve', TRUCE: 'Fegyverszüneti ajánlat' } as any)[d.kind]}: ${o.name}`, ch.id);
      await this.c.groupHistory(t, o.id, 'RELATION', `${({ ALLIANCE: 'Szövetségi ajánlat érkezett', RIVALRY: 'Rivalizálást hirdettek ellenünk', TRUCE: 'Fegyverszüneti ajánlat érkezett' } as any)[d.kind]}: ${m.name}`, null);
      return { ok: true };
    });
  }
  async respondRelation(u: AuthUser, d: { characterId: string; group: string; relationId: number; accept: boolean }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group, 'DIPLOMACY');
      const r = await t.selectFrom('crime_group_relations').selectAll().where('id', '=', d.relationId).where('status', '=', 'PENDING').forUpdate().executeTakeFirst();
      if (!r || (r.a_group_id !== m.group_id && r.b_group_id !== m.group_id) || r.proposed_by === m.group_id) throw notFound('RELATION_NOT_FOUND', 'Nincs ilyen, nektek szóló ajánlat.');
      await t.updateTable('crime_group_relations').set({ status: d.accept ? 'ACTIVE' : 'DECLINED' }).where('id', '=', r.id).execute();
      await this.c.groupHistory(t, m.group_id, 'RELATION', `${r.kind === 'ALLIANCE' ? 'Szövetség' : 'Fegyverszünet'} ${d.accept ? 'elfogadva' : 'elutasítva'}`, ch.id);
      return { ok: true };
    });
  }

  // ---------- szervezeti kapcsolati háló (ORG) ----------
  async unlockContact(u: AuthUser, d: { characterId: string; group: string; contact: string; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group, 'TREASURY');
      await this.c.k.requireModule('crime.organizations', 'a kapcsolati háló');
      this.c.assert(m.kind === 'ORG', 'ORG_ONLY', 'NPC-kapcsolati háló csak bűnszervezetnek van.', 'forbidden');
      const n = await t.selectFrom('crime_npc_contacts').selectAll().where('code', '=', String(d.contact).toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!n) throw notFound('CONTACT_NOT_FOUND', 'Nincs ilyen kapcsolat.');
      this.c.assert(m.level >= n.min_group_level, 'GROUP_LEVEL', `Ehhez a kapcsolathoz ${n.min_group_level}. szintű szervezet kell.`, 'forbidden');
      if (await t.selectFrom('crime_org_contacts').select('id').where('group_id', '=', m.group_id).where('contact_code', '=', n.code).executeTakeFirst()) return { ok: true, replayed: true };
      const fund = await this.c.groupAccount(t, m.group_id, 'GROUP_FUND');
      if (BigInt(n.unlock_cost) > 0n) await this.c.post(t, { idempotencyKey: `grp-contact:${m.group_id}:${n.code}`, type: 'FEE', reason: `Kapcsolatépítés: ${n.name} (fiktív)`, actorUserId: u.id, actorCharacterId: ch.id, metadata: { group: m.public_id },
        lines: [{ accountId: fund.id, amount: -BigInt(n.unlock_cost) }, { accountId: (await this.c.treasury(t)).id, amount: BigInt(n.unlock_cost) }] });
      await t.insertInto('crime_org_contacts').values({ group_id: m.group_id, contact_code: n.code }).execute();
      await this.c.groupHistory(t, m.group_id, 'CONTACT', `Új kapcsolat a hálóban: ${n.name}`, ch.id);
      return { ok: true, replayed: false };
    });
  }

  // ---------- megszüntetés ----------
  async dissolve(u: AuthUser, d: { characterId: string; group: string; reason: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    this.c.assert(String(d.reason || '').trim().length >= 10, 'REASON_REQUIRED', 'A megszüntetés indoklása kötelező (min. 10 karakter).');
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group, 'MANAGE');
      this.c.assert(m.role_level === 100, 'LEADER_ONLY', 'Csak a vezető szüntetheti meg a csoportot.', 'forbidden');
      return this.dissolveTx(t, m.group_id, ch.id, u.id, String(d.reason || '').slice(0, 200) || 'Megszüntetve');
    });
  }
  /** a vagyon nem semmisül meg: kassza → vezető (tiszta → bankszámla, tisztázatlan → tisztázatlan); a raktár üres kell legyen */
  async dissolveTx(t: any, groupId: string, leaderCharId: string, actorUserId: string, reason: string) {
    const g = await t.selectFrom('crime_groups').selectAll().where('id', '=', groupId).forUpdate().executeTakeFirstOrThrow();
    this.c.assert(g.status === 'ACTIVE', 'NOT_ACTIVE', 'A csoport már nem aktív.', 'conflict');
    const cont = await t.selectFrom('containers').select('id').where('kind', '=', 'CRIME_GROUP').where('ref_id', '=', groupId).executeTakeFirst();
    if (cont) this.c.assert(!(await t.selectFrom('item_instances').select('id').where('container_id', '=', cont.id).executeTakeFirst()), 'STASH_NOT_EMPTY', 'Előbb ürítsd ki a közös raktárat.', 'conflict');
    for (const kind of ['GROUP_FUND', 'DIRTY_CASH'] as const) {
      const a = await this.c.groupAccount(t, groupId, kind);
      if (BigInt(a.balance) > 0n) {
        const to = kind === 'GROUP_FUND' ? await this.c.k.account(t, leaderCharId, 'CHECKING') : await this.c.dirtyAccount(t, leaderCharId);
        await this.c.post(t, { idempotencyKey: `grp-dissolve:${groupId}:${kind}`, type: 'GROUP_DISSOLUTION', reason: `Csoport megszűnése – ${g.name}`, actorUserId, actorCharacterId: leaderCharId, metadata: { group: g.public_id },
          lines: [{ accountId: a.id, amount: -BigInt(a.balance) }, { accountId: to.id, amount: BigInt(a.balance) }] });
      }
    }
    await t.updateTable('crime_groups').set({ status: 'DISSOLVED', dissolved_at: new Date() }).where('id', '=', groupId).execute();
    await t.updateTable('crime_group_members').set({ status: 'LEFT', left_at: new Date() }).where('group_id', '=', groupId).where('status', '=', 'ACTIVE').execute();
    await t.updateTable('crime_group_invites').set({ status: 'REVOKED' }).where('group_id', '=', groupId).where('status', '=', 'PENDING').execute();
    await t.updateTable('crime_group_assets').set({ status: 'REMOVED' }).where('group_id', '=', groupId).where('status', '=', 'ACTIVE').execute();
    await t.updateTable('crime_group_relations').set({ status: 'ENDED', ended_at: new Date() }).where((eb: any) => eb.or([eb('a_group_id', '=', groupId), eb('b_group_id', '=', groupId)])).where('status', 'in', ['PENDING', 'ACTIVE']).execute();
    await t.updateTable('territories').set({ controller_group_id: null, controlled_since: null }).where('controller_group_id', '=', groupId).execute();
    await t.deleteFrom('territory_influence').where('group_id', '=', groupId).execute();
    await t.updateTable('chat_channels').set({ archived: true }).where('owner_type', '=', 'CRIME_GROUP').where('owner_ref', '=', g.public_id).execute();
    await this.c.groupHistory(t, groupId, 'DISSOLVED', `A csoport megszűnt: ${reason}`, leaderCharId);
    await this.c.log('crime.group.dissolve', actorUserId, 'crime_group', g.public_id, { reason }, t);
    return { ok: true };
  }

  // ---------- tulajdonosi felügyelet (bizalmas: indoklás + audit) ----------
  async ownerList(u: AuthUser, reason: string) {
    if (!reason || reason.trim().length < 10) throw bad('REASON_REQUIRED', 'A bizalmas csoportlista megtekintése indoklást igényel (min. 10 karakter).');
    const r = (await sql<any>`SELECT g.public_id, g.kind, g.name, g.tag, g.status, g.level, g.reputation, g.created_at,
      (SELECT count(*)::int FROM crime_group_members m WHERE m.group_id = g.id AND m.status = 'ACTIVE') AS members,
      (SELECT COALESCE(sum(balance),0)::text FROM ledger_accounts a WHERE a.owner_type = 'CRIME_GROUP' AND a.owner_id = g.id AND a.kind = 'GROUP_FUND') AS fund,
      (SELECT COALESCE(sum(balance),0)::text FROM ledger_accounts a WHERE a.owner_type = 'CRIME_GROUP' AND a.owner_id = g.id AND a.kind = 'DIRTY_CASH') AS dirty
      FROM crime_groups g ORDER BY g.created_at DESC LIMIT 500`.execute(this.db)).rows;
    await this.c.log('crime.groups.owner_view', u.id, 'crime_group', '*', { reason: reason.trim() });
    return { items: r };
  }
  async ownerDetail(u: AuthUser, ref: string, reason: string) {
    if (!reason || reason.trim().length < 10) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).');
    const g = await this.db.selectFrom('crime_groups').selectAll().where('public_id', '=', String(ref).toUpperCase()).executeTakeFirst();
    if (!g) throw notFound('GROUP_NOT_FOUND', 'Nincs ilyen csoport.');
    const leader = await this.db.selectFrom('crime_group_members as m').innerJoin('crime_group_roles as r', 'r.id', 'm.role_id').select(['m.character_id', 'r.level', 'r.code']).where('m.group_id', '=', g.id).where('m.status', '=', 'ACTIVE').orderBy('r.level', 'desc').executeTakeFirst();
    await this.c.log('crime.group.owner_detail', u.id, 'crime_group', g.public_id, { reason: reason.trim() });
    return this.view({ group_id: g.id, role_code: 'OWNER', role_name: 'Tulajdonosi betekintés', role_level: 0, permissions: ['MANAGE'], kind: g.kind }, leader?.character_id || '');
  }
  async ownerSuspend(u: AuthUser, ref: string, d: { suspend: boolean; reason: string }) {
    if (!d.reason || d.reason.trim().length < 10) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).');
    const g = await this.db.selectFrom('crime_groups').select(['id', 'status']).where('public_id', '=', String(ref).toUpperCase()).executeTakeFirst();
    if (!g || g.status === 'DISSOLVED') throw notFound('GROUP_NOT_FOUND', 'Nincs ilyen aktív csoport.');
    await this.db.updateTable('crime_groups').set({ status: d.suspend ? 'SUSPENDED' : 'ACTIVE' }).where('id', '=', g.id).execute();
    await this.c.log('crime.group.suspend', u.id, 'crime_group', String(ref).toUpperCase(), { suspend: d.suspend, reason: d.reason });
    return { ok: true };
  }
}
