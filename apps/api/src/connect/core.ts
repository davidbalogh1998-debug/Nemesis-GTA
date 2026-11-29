import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DbService } from '../db/db.service';
import { RedisService } from '../db/redis.service';
import { AuditService } from '../common/audit.service';
import { SettingsService } from '../common/settings.service';
import { AuthUser } from '../common/auth.decorators';
import { can, ROLE_RANK, Permission } from '../common/roles';
import { bad, forbidden, notFound } from '../common/errors';

export const CX = 'cx:';
/** Redis-közzététel a WebSocket-szétosztáshoz (bármely workerből). Modulfüggés nélkül hívható (pl. az állami modulból). */
export function cxPublish(redis: RedisService, topic: string, payload: any) {
  return redis.client.publish(CX + topic, JSON.stringify(payload, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
}
/** Hozzáférés-gyorsítótár érvénytelenítése minden workerben (pl. frakciótagság megszűnésekor). */
export function cxInvalidateAcl(redis: RedisService, userId: string) { return cxPublish(redis, 'acl', { userId }); }

export interface Access { read: boolean; write: boolean; reason?: string; characterId?: string | null; manage?: boolean }

/**
 * NEMESIS Connect közös réteg.
 * Csatorna-hozzáférés: MINDEN olvasás / írás / WebSocket-feliratkozás / kézbesítés ugyanezen a függvényen megy át.
 * Az eredmény workerenként 10 mp-ig gyorsítótárazott; tagság-változáskor azonnal érvénytelenítjük (Redis „cx:acl”).
 */
@Injectable()
export class ConnectCore {
  constructor(public dbs: DbService, public redis: RedisService, public audit: AuditService, public settings: SettingsService) {}
  get db() { return this.dbs.db as any; }
  tx<R>(fn: (t: any) => Promise<R>) { return this.dbs.tx(fn as any) as Promise<R>; }
  pub(topic: string, payload: any) { return cxPublish(this.redis, topic, payload); }
  async nextId(prefix: string, t?: any) { return (await sql<{ id: string }>`SELECT cx_next_id(${prefix}) AS id`.execute(t || this.db)).rows[0].id; }
  int(k: string) { return this.settings.int(k); }
  can(u: AuthUser, p: string) { return can(u.role as any, p as Permission); }
  rank(u: AuthUser) { return ROLE_RANK[u.role as keyof typeof ROLE_RANK] ?? 0; }
  async modLog(actor: string | null, action: string, targetType: string, targetId: string, data: any = {}, t?: any) {
    await (t || this.db).insertInto('moderation_log').values({ actor_id: actor, action, target_type: targetType, target_id: targetId, data: JSON.stringify(data) }).execute();
  }
  /** CORE 5.1: értesítés utáni horgok (pl. web push). Hibájuk soha nem akaszthatja meg az értesítést. */
  readonly afterNotify: Array<(userId: string, n: { kind: string; title: string; body?: string; link?: string }) => void> = [];
  async notify(userId: string, n: { kind: string; title: string; body?: string; link?: string; data?: any }) {
    const r = await this.db.insertInto('notifications').values({ user_id: userId, kind: n.kind, title: n.title.slice(0, 200), body: (n.body || '').slice(0, 1000), link: n.link || null, data: JSON.stringify(n.data || {}) })
      .returning(['id', 'created_at']).executeTakeFirst();
    await this.pub(`u:${userId}`, { type: 'notification', notification: { id: String(r.id), ...n, createdAt: r.created_at } });
    for (const h of this.afterNotify) { try { h(userId, n); } catch { /* */ } }
  }
  /** Push-only jelzés (nem kerül a csengőbe): pl. új privát üzenet – a tartalom NÉLKÜL. */
  readonly pushOnly: Array<(userId: string, n: { kind: string; title: string; body?: string; link?: string }) => void> = [];

  // ---------- OOC profil-nézet (soha nem tartalmaz e-mailt, szerepkört, IP-t) ----------
  async profiles(ids: string[]) {
    const uniq = [...new Set(ids.filter(Boolean))];
    if (!uniq.length) return new Map<string, any>();
    const r = await sql<any>`SELECT u.id, u.username, p.display_name, p.avatar_file_id, p.status_mode, p.status_text, cr.name AS rank_name, cr.color AS rank_color
      FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id LEFT JOIN community_ranks cr ON cr.id = p.community_rank_id WHERE u.id = ANY(${uniq}::uuid[])`.execute(this.db);
    return new Map(r.rows.map((x: any) => [x.id, { id: x.id, name: x.display_name || x.username, username: x.username, avatar: x.avatar_file_id ? `/api/connect/files/${x.avatar_file_id}` : null,
      rank: x.rank_name ? { name: x.rank_name, color: x.rank_color } : null }]));
  }
  /** IC nézet: csak karakteradat (azonosító, név) – a fiókhoz semmi nem köthető vissza. */
  async chars(ids: string[]) {
    const uniq = [...new Set(ids.filter(Boolean))];
    if (!uniq.length) return new Map<string, any>();
    const r = await sql<any>`SELECT id, public_id, last_name || ' ' || first_name AS name FROM characters WHERE id = ANY(${uniq}::uuid[])`.execute(this.db);
    return new Map(r.rows.map((x: any) => [x.id, { id: x.public_id, name: x.name }]));
  }
  async myCharacter(u: AuthUser, ref?: string | null) {
    const q = this.db.selectFrom('characters').select(['id', 'public_id', 'first_name', 'last_name', 'status']).where('user_id', '=', u.id).where('status', '=', 'ACTIVE');
    const c = ref ? await q.where((eb: any) => eb.or([eb('public_id', '=', String(ref).toUpperCase()), eb(sql`id::text`, '=', String(ref))])).executeTakeFirst() : await q.orderBy('created_at').executeTakeFirst();
    if (!c) throw forbidden('NO_CHARACTER', 'IC kommunikációhoz aktív karakter szükséges.');
    return c;
  }

  // ---------- moderációs állapot ----------
  async sanctions(userId: string, channelId?: string | null) {
    const r = await sql<any>`SELECT kind, channel_id, expires_at, reason FROM moderation_actions WHERE target_user_id = ${userId} AND revoked_at IS NULL
      AND kind IN ('MUTE','RESTRICT','CHAT_BAN') AND (expires_at IS NULL OR expires_at > now())`.execute(this.db);
    const act = r.rows.filter((x: any) => !x.channel_id || x.channel_id === channelId);
    return { banned: act.some((x: any) => x.kind === 'CHAT_BAN'), muted: act.find((x: any) => x.kind === 'MUTE') || null, restricted: act.some((x: any) => x.kind === 'RESTRICT') };
  }

  // ---------- csatorna-hozzáférés ----------
  private cache = new Map<string, { a: Access; exp: number }>();
  invalidate(userId?: string) { if (!userId) return this.cache.clear(); for (const k of this.cache.keys()) if (k.startsWith(userId + ':')) this.cache.delete(k); }
  async channel(ref: string, t?: any) {
    const c = await (t || this.db).selectFrom('chat_channels').selectAll().where((eb: any) => eb.or([eb('public_id', '=', String(ref).toUpperCase()), eb(sql`id::text`, '=', String(ref))])).executeTakeFirst();
    if (!c) throw notFound('CHANNEL_NOT_FOUND', 'Nincs ilyen csatorna.');
    return c;
  }
  /** CORE 6.1: a felhasználó intézményi és céges tagságai EGY-EGY lekérdezéssel (a csatornalistához) – ugyanaz a logika és sorrend,
   *  mint a computeAccess csatornánkénti lekérdezéseinél (legmagasabb rang / ügyvezetés elöl). */
  async orgMemberships(u: AuthUser) {
    const inst = (await sql<any>`SELECT DISTINCT ON (i.code) i.code, m.character_id, m.is_leader, r.permissions FROM institution_members m JOIN institutions i ON i.id = m.institution_id
      JOIN institution_ranks r ON r.id = m.rank_id JOIN characters c ON c.id = m.character_id
      WHERE m.status = 'ACTIVE' AND c.user_id = ${u.id} AND c.status = 'ACTIVE' ORDER BY i.code, r.level DESC`.execute(this.db)).rows;
    const biz = (await sql<any>`SELECT DISTINCT ON (b.public_id) b.public_id, c.id AS character_id, bm.is_manager FROM businesses b JOIN characters c ON c.user_id = ${u.id} AND c.status = 'ACTIVE'
      LEFT JOIN business_members bm ON bm.business_id = b.id AND bm.character_id = c.id AND (bm.share_bps > 0 OR bm.is_manager)
      LEFT JOIN employment_contracts e ON e.business_id = b.id AND e.character_id = c.id AND e.status = 'ACTIVE'
      WHERE b.status = 'ACTIVE' AND (bm.character_id IS NOT NULL OR e.id IS NOT NULL) ORDER BY b.public_id, bm.is_manager DESC NULLS LAST`.execute(this.db)).rows;
    // CORE 7.0: banda / bűnszervezet tagságok (a belső csatornákhoz) – szintén egy lekérdezés, legmagasabb rang elöl
    const crime = (await sql<any>`SELECT DISTINCT ON (g.public_id) g.public_id, gm.character_id, r.permissions FROM crime_groups g JOIN crime_group_members gm ON gm.group_id = g.id AND gm.status = 'ACTIVE'
      JOIN crime_group_roles r ON r.id = gm.role_id JOIN characters c ON c.id = gm.character_id
      WHERE g.status = 'ACTIVE' AND c.user_id = ${u.id} AND c.status = 'ACTIVE' ORDER BY g.public_id, r.level DESC`.execute(this.db)).rows;
    return { inst: new Map(inst.map((r: any) => [r.code, r])), biz: new Map(biz.map((r: any) => [r.public_id, r])), crime: new Map(crime.map((r: any) => [r.public_id, r])) };
  }
  async access(u: AuthUser, ch: any, opts: { fresh?: boolean; pre?: { inst: Map<string, any>; biz: Map<string, any>; crime?: Map<string, any> } } = {}): Promise<Access> {
    const key = `${u.id}:${ch.id}`;
    const hit = this.cache.get(key);
    if (!opts.fresh && hit && hit.exp > Date.now() && !ch.required_duty) return hit.a;   // 8.0: rádió – szolgálati állapot mindig friss
    const a = await this.computeAccess(u, ch, opts.pre);
    this.cache.set(key, { a, exp: Date.now() + 10000 });
    if (this.cache.size > 50000) this.cache.clear();
    return a;
  }
  private async computeAccess(u: AuthUser, ch: any, pre?: { inst: Map<string, any>; biz: Map<string, any>; crime?: Map<string, any> }): Promise<Access> {
    const no = (reason: string): Access => ({ read: false, write: false, reason });
    if (!this.can(u, 'connect.use')) return no('NO_PERMISSION');
    const mgr = this.can(u, 'connect.manage');
    if (ch.required_perm && !this.can(u, ch.required_perm)) return no('NO_PERMISSION');
    if (ch.required_role_min && this.rank(u) < (ROLE_RANK as any)[ch.required_role_min]) return no('NO_PERMISSION');
    if (ch.min_rank_level > 0) {
      const lv = (await sql<any>`SELECT COALESCE(cr.level, 0) AS l FROM user_profiles p LEFT JOIN community_ranks cr ON cr.id = p.community_rank_id WHERE p.user_id = ${u.id}`.execute(this.db)).rows[0]?.l ?? 0;
      if (lv < ch.min_rank_level && !mgr) return no('RANK_TOO_LOW');
    }
    let characterId: string | null = null, write = true, manage = mgr;
    if (ch.owner_type === 'DIRECT' || ch.visibility === 'PRIVATE' && ch.owner_type === 'COMMUNITY') {
      const m = await this.db.selectFrom('channel_members').select(['role', 'character_id']).where('channel_id', '=', ch.id).where('user_id', '=', u.id).where('left_at', 'is', null).executeTakeFirst();
      if (!m) return no('NOT_MEMBER');            // privát üzenethez az adminisztrátor sem fér hozzá (csak jóváhagyott vizsgálattal, külön végponton)
      characterId = m.character_id; manage = manage && ch.owner_type !== 'DIRECT' || m.role === 'OWNER' || m.role === 'MOD';
      if (ch.kind === 'DM') {
        const other = await this.db.selectFrom('channel_members').select('user_id').where('channel_id', '=', ch.id).where('user_id', '<>', u.id).executeTakeFirst();
        if (other && await this.db.selectFrom('user_blocks').select('blocker_id').where((eb: any) => eb.or([eb.and([eb('blocker_id', '=', other.user_id), eb('blocked_id', '=', u.id)]), eb.and([eb('blocker_id', '=', u.id), eb('blocked_id', '=', other.user_id)])])).executeTakeFirst()) write = false;
      }
    } else if (ch.owner_type === 'INSTITUTION') {
      const m = pre ? pre.inst.get(ch.owner_ref) : (await sql<any>`SELECT m.character_id, m.is_leader, r.permissions FROM institution_members m JOIN institutions i ON i.id = m.institution_id JOIN institution_ranks r ON r.id = m.rank_id
        JOIN characters c ON c.id = m.character_id WHERE i.code = ${ch.owner_ref} AND m.status = 'ACTIVE' AND c.user_id = ${u.id} AND c.status = 'ACTIVE' ORDER BY r.level DESC LIMIT 1`.execute(this.db)).rows[0];
      if (!m) return no('NOT_MEMBER');            // a tagság megszűnésével a hozzáférés AZONNAL megszűnik
      // CORE 8.0: szolgálati rádió – csak szolgálatban (és adott egységtípusú beosztással); szolgálat végén a hozzáférés azonnal megszűnik
      if (ch.required_duty) {
        const d = await this.db.selectFrom('duty_sessions as d').innerJoin('institutions as i', 'i.id', 'd.institution_id').select('d.id').where('d.character_id', '=', m.character_id).where('d.ended_at', 'is', null).where('i.code', '=', ch.owner_ref).executeTakeFirst();
        if (!d) return no('NOT_ON_DUTY');
        if (ch.required_unit_kinds?.length) {
          const a = (await sql<any>`SELECT 1 FROM police_assignments a JOIN police_units u ON u.id = a.unit_id WHERE a.character_id = ${m.character_id} AND a.status = 'ACTIVE' AND u.kind = ANY(${ch.required_unit_kinds}::text[]) LIMIT 1`.execute(this.db)).rows[0];
          if (!a) return no('UNIT_REQUIRED');
        }
      }
      characterId = m.character_id;
      manage = m.is_leader || (m.permissions || []).includes('faction.manage');
      if (ch.write_perm) write = manage || (m.permissions || []).includes(ch.write_perm);
    } else if (ch.owner_type === 'BUSINESS') {
      const m = pre ? pre.biz.get(ch.owner_ref) : (await sql<any>`SELECT c.id AS character_id, bm.is_manager FROM businesses b JOIN characters c ON c.user_id = ${u.id} AND c.status = 'ACTIVE'
        LEFT JOIN business_members bm ON bm.business_id = b.id AND bm.character_id = c.id AND (bm.share_bps > 0 OR bm.is_manager)
        LEFT JOIN employment_contracts e ON e.business_id = b.id AND e.character_id = c.id AND e.status = 'ACTIVE'
        WHERE b.public_id = ${ch.owner_ref} AND b.status = 'ACTIVE' AND (bm.character_id IS NOT NULL OR e.id IS NOT NULL) ORDER BY bm.is_manager DESC NULLS LAST LIMIT 1`.execute(this.db)).rows[0];
      if (!m) return no('NOT_MEMBER');
      characterId = m.character_id; manage = !!m.is_manager;
      if (ch.write_perm) write = manage;
    } else if (ch.owner_type === 'CRIME_GROUP') {
      // CORE 7.0: banda / bűnszervezet belső csatornája – csak aktív tag; a tagság nem nyilvános, a csatorna létezése sem látszik másnak
      const m = pre?.crime ? pre.crime.get(ch.owner_ref) : (await sql<any>`SELECT gm.character_id, r.permissions FROM crime_groups g JOIN crime_group_members gm ON gm.group_id = g.id AND gm.status = 'ACTIVE'
        JOIN crime_group_roles r ON r.id = gm.role_id JOIN characters c ON c.id = gm.character_id
        WHERE g.public_id = ${ch.owner_ref} AND g.status = 'ACTIVE' AND c.user_id = ${u.id} AND c.status = 'ACTIVE' ORDER BY r.level DESC LIMIT 1`.execute(this.db)).rows[0];
      if (!m) return no('NOT_MEMBER');
      characterId = m.character_id; manage = (m.permissions || []).includes('MANAGE');
      if (ch.write_perm) write = manage;
    } else if (ch.owner_type === 'GROUP') {
      const m = (await sql<any>`SELECT gm.role FROM community_groups g JOIN group_members gm ON gm.group_id = g.id WHERE g.public_id = ${ch.owner_ref} AND gm.user_id = ${u.id} AND gm.status = 'ACTIVE'`.execute(this.db)).rows[0];
      if (!m) return no('NOT_MEMBER');
      manage = manage || m.role !== 'MEMBER';
      if (ch.write_perm) write = manage;
    } else if (ch.write_perm) write = this.can(u, ch.write_perm);
    if (ch.scope === 'IC' && !characterId) {
      const c = await this.db.selectFrom('characters').select('id').where('user_id', '=', u.id).where('status', '=', 'ACTIVE').orderBy('created_at').executeTakeFirst();
      if (!c) return no('NO_CHARACTER');
      characterId = c.id;
    }
    if (ch.archived && !mgr) write = false;
    return { read: true, write, characterId, manage, reason: write ? undefined : 'READ_ONLY' };
  }
  async requireAccess(u: AuthUser, ch: any, mode: 'read' | 'write') {
    const a = await this.access(u, ch, { fresh: mode === 'write' });
    if (!a.read) throw forbidden(a.reason === 'NOT_MEMBER' ? 'CHANNEL_FORBIDDEN' : a.reason || 'CHANNEL_FORBIDDEN', 'Ehhez a csatornához nincs hozzáférésed.');
    if (mode === 'write') {
      if (!a.write) throw forbidden('READ_ONLY', 'Ebbe a csatornába nem írhatsz.');
      const s = await this.sanctions(u.id, ch.id);
      if (s.banned) throw forbidden('CHAT_BANNED', 'A közösségi üzenetküldéstől el vagy tiltva.');
      if (s.muted) throw forbidden('MUTED', `Némítva vagy${s.muted.expires_at ? ' eddig: ' + new Date(s.muted.expires_at).toLocaleString('hu-HU') : ''}. Indok: ${s.muted.reason}`);
      if (s.restricted && ch.owner_type !== 'DIRECT') throw forbidden('RESTRICTED', 'Ideiglenesen korlátozva vagy: csak privát üzenetet küldhetsz.');
    }
    return a;
  }
  validText(s: string, max: number, field = 'Az üzenet') {
    const t = String(s ?? '').replace(/\r\n/g, '\n');
    // vezérlőkarakterek tiltása (a \n és \t kivételével) – a megjelenítés a kliensen mindig szövegként (escape) történik
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/.test(t)) throw bad('BAD_CHARS', `${field} nem megengedett vezérlőkaraktert tartalmaz.`);
    if (t.length > max) throw bad('TOO_LONG', `${field} legfeljebb ${max} karakter lehet.`);
    return t;
  }
}
