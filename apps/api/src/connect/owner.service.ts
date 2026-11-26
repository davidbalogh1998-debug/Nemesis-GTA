import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { accessSync, constants } from 'fs';
import { ConnectCore } from './core';
import { VoiceService } from './voice.service';
import { UPLOAD_DIR, FilesService } from './files.service';
import { AuthUser } from '../common/auth.decorators';
import { ROLE_RANK } from '../common/roles';
import { bad, notFound } from '../common/errors';

/** Owner Control Center – NEMESIS Connect: csatornák, kategóriák, hangszobák, jogosultságok, rangok, jelvények, statisztikák, szolgáltatás-állapot. Minden módosítás auditált. */
@Injectable()
export class ConnectOwnerService {
  constructor(private k: ConnectCore, private voice: VoiceService, private files: FilesService) {}
  private get db() { return this.k.db; }
  private audit(u: AuthUser, action: string, target: string, data: any) { return this.k.audit.log(`connect.${action}`, { actor: u.id, targetType: 'connect', targetId: target, data }); }
  private perm(p?: string | null) {
    if (!p) return null;
    if (!/^[a-z_.]{3,40}$/.test(p)) throw bad('BAD_PERMISSION', 'Érvénytelen jogosultságnév.');
    return p;
  }

  async overview() {
    const cats = await this.db.selectFrom('chat_categories').selectAll().orderBy('position').execute();
    const chans = (await sql<any>`SELECT c.*, (SELECT count(*)::int FROM messages m WHERE m.channel_id = c.id AND m.created_at > now() - interval '7 days') AS week FROM chat_channels c WHERE c.owner_type <> 'DIRECT' ORDER BY c.position, c.created_at`.execute(this.db)).rows;
    const rooms = await this.db.selectFrom('voice_rooms').selectAll().where('kind', 'in', ['PUBLIC', 'PRIVATE', 'FACTION']).orderBy('created_at').execute();
    const ranks = await this.db.selectFrom('community_ranks').selectAll().orderBy('level').execute();
    const badges = await this.db.selectFrom('badges').selectAll().execute();
    return { categories: cats, channels: chans.map((c: any) => ({ id: c.public_id, name: c.name, kind: c.kind, scope: c.scope, visibility: c.visibility, categoryId: c.category_id, ownerType: c.owner_type, ownerRef: c.owner_ref,
        requiredPerm: c.required_perm, writePerm: c.write_perm, requiredRoleMin: c.required_role_min, minRankLevel: c.min_rank_level, slowModeSec: c.slow_mode_sec, retentionDays: c.retention_days, archived: c.archived, messagesWeek: c.week })),
      voiceRooms: rooms.map((r: any) => ({ id: r.public_id, name: r.name, kind: r.kind, scope: r.scope, ownerType: r.owner_type, ownerRef: r.owner_ref, maxParticipants: r.max_participants, allowVideo: r.allow_video, allowScreen: r.allow_screen, requiredPerm: r.required_perm, minRankLevel: r.min_rank_level, archived: r.archived })),
      ranks, badges, roles: Object.keys(ROLE_RANK) };
  }
  async category(u: AuthUser, d: { id?: number; name: string; scope?: string; position?: number; reason: string }) {
    const name = this.k.validText(d.name, 60, 'A név').trim(); if (name.length < 2) throw bad('BAD_NAME', 'Érvénytelen név.');
    if (d.id) await this.db.updateTable('chat_categories').set({ name, position: d.position ?? 0 }).where('id', '=', d.id).where('owner_type', '=', 'COMMUNITY').execute();
    else await this.db.insertInto('chat_categories').values({ name, scope: d.scope === 'IC' ? 'IC' : 'OOC', position: d.position ?? 0 }).execute();
    await this.audit(u, d.id ? 'category.update' : 'category.create', name, d);
    return { ok: true };
  }
  async channel(u: AuthUser, d: { id?: string; name: string; topic?: string; kind?: string; scope?: string; visibility?: string; categoryId?: number; requiredPerm?: string | null; writePerm?: string | null; requiredRoleMin?: string | null;
    minRankLevel?: number; slowModeSec?: number; retentionDays?: number | null; archived?: boolean; reason: string }) {
    const name = this.k.validText(d.name, 40, 'A név').trim().toLowerCase(); if (name.length < 2) throw bad('BAD_NAME', 'Érvénytelen név.');
    if (d.requiredRoleMin && !(ROLE_RANK as any)[d.requiredRoleMin]) throw bad('BAD_ROLE', 'Ismeretlen szerepkör.');
    const v: any = { name, topic: this.k.validText(d.topic || '', 200, 'A téma'), category_id: d.categoryId ?? null, required_perm: this.perm(d.requiredPerm), write_perm: this.perm(d.writePerm), required_role_min: d.requiredRoleMin || null,
      min_rank_level: d.minRankLevel ?? 0, slow_mode_sec: d.slowModeSec ?? 0, retention_days: d.retentionDays ?? null, archived: !!d.archived };
    let id = d.id;
    if (d.id) {
      const c = await this.k.channel(d.id);
      if (c.owner_type === 'DIRECT') throw bad('PRIVATE', 'Privát beszélgetés itt nem szerkeszthető.');
      await this.db.updateTable('chat_channels').set(v).where('id', '=', c.id).execute();
    } else {
      id = await this.k.nextId('CH');
      await this.db.insertInto('chat_channels').values({ ...v, public_id: id, kind: d.kind === 'ANNOUNCEMENT' ? 'ANNOUNCEMENT' : 'TEXT', scope: d.scope === 'IC' ? 'IC' : 'OOC', visibility: 'PUBLIC', created_by: u.id }).execute();
    }
    this.k.invalidate(); await this.k.pub('acl', {});
    await this.audit(u, d.id ? 'channel.update' : 'channel.create', id!, d);
    return { ok: true, id };
  }
  async voiceRoom(u: AuthUser, d: { id?: string; name: string; kind?: string; scope?: string; categoryId?: number; maxParticipants?: number; allowVideo?: boolean; allowScreen?: boolean; requiredPerm?: string | null; speakPerm?: string | null; minRankLevel?: number; archived?: boolean; reason: string }) {
    const name = this.k.validText(d.name, 60, 'A név').trim(); if (name.length < 2) throw bad('BAD_NAME', 'Érvénytelen név.');
    const v: any = { name, category_id: d.categoryId ?? null, max_participants: Math.min(Math.max(d.maxParticipants || 25, 2), 200), allow_video: d.allowVideo !== false, allow_screen: d.allowScreen !== false,
      required_perm: this.perm(d.requiredPerm), speak_perm: this.perm(d.speakPerm), min_rank_level: d.minRankLevel ?? 0, archived: !!d.archived };
    let id = d.id;
    if (d.id) { const r = await this.db.updateTable('voice_rooms').set(v).where('public_id', '=', d.id).where('kind', 'in', ['PUBLIC', 'PRIVATE', 'FACTION']).returning('id').executeTakeFirst(); if (!r) throw notFound('ROOM_NOT_FOUND', 'Nincs ilyen hangszoba.'); }
    else { id = await this.k.nextId('VR'); await this.db.insertInto('voice_rooms').values({ ...v, public_id: id, kind: d.kind === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC', scope: d.scope === 'IC' ? 'IC' : 'OOC', created_by: u.id }).execute(); }
    await this.audit(u, d.id ? 'voice.update' : 'voice.create', id!, d);
    return { ok: true, id };
  }
  async rank(u: AuthUser, d: { id?: number; code: string; name: string; level: number; color?: string; reason: string }) {
    if (!/^[A-Z0-9_]{2,20}$/.test(d.code)) throw bad('BAD_CODE', 'A kód NAGYBETŰS (A–Z, 0–9, _).');
    if (d.color && !/^#[0-9a-fA-F]{6}$/.test(d.color)) throw bad('BAD_COLOR', 'Szín: #RRGGBB.');
    const v = { code: d.code, name: this.k.validText(d.name, 40, 'A név'), level: Math.max(0, Math.min(100, d.level | 0)), color: d.color || '#d8ad56' };
    if (d.id) await this.db.updateTable('community_ranks').set(v).where('id', '=', d.id).execute(); else await this.db.insertInto('community_ranks').values(v).execute();
    await this.audit(u, 'rank.save', d.code, d);
    return { ok: true };
  }
  async assignRank(u: AuthUser, d: { userId: string; rankId: number | null; reason: string }) {
    await sql`INSERT INTO user_profiles(user_id, community_rank_id) VALUES (${d.userId}, ${d.rankId}) ON CONFLICT (user_id) DO UPDATE SET community_rank_id = EXCLUDED.community_rank_id, updated_at = now()`.execute(this.db);
    this.k.invalidate(d.userId); await this.k.pub('acl', { userId: d.userId });
    await this.audit(u, 'rank.assign', d.userId, d);
    return { ok: true };
  }
  async badge(u: AuthUser, d: { userId: string; code: string; on: boolean; reason: string }) {
    if (d.on) await this.db.insertInto('user_badges').values({ user_id: d.userId, badge_code: d.code, granted_by: u.id, reason: d.reason }).onConflict((oc: any) => oc.doNothing()).execute();
    else await this.db.deleteFrom('user_badges').where('user_id', '=', d.userId).where('badge_code', '=', d.code).execute();
    await this.audit(u, d.on ? 'badge.grant' : 'badge.revoke', d.userId, d);
    if (d.on) await this.k.notify(d.userId, { kind: 'BADGE', title: 'Új jelvényt kaptál!', link: '#kozosseg?t=profil' });
    return { ok: true };
  }

  /** Közösségi statisztika és szolgáltatás-állapot. A sávszélesség a fájlforgalmat méri (a hang / kép a LiveKit-en megy, azt a LiveKit méri). */
  async stats() {
    const r = this.k.redis.client;
    const now = Date.now();
    const online = await r.zcount('cx:online', now - 70000, '+inf');
    const wsKeys = await r.keys('cx:ws:*');
    const ws = wsKeys.length ? (await r.mget(...wsKeys)).reduce((s, v) => s + Number(v || 0), 0) : 0;
    const days = [...Array(7)].map((_, i) => new Date(now - i * 86400000).toISOString().slice(0, 10));
    const msgs = await r.mget(...days.map((d) => `cx:stat:msg:${d}`));
    const db = (await sql<any>`SELECT (SELECT count(*)::int FROM users) AS users, (SELECT count(*)::int FROM messages) AS messages, (SELECT count(*)::int FROM messages WHERE created_at > now() - interval '24 hours') AS messages_24h,
        (SELECT count(*)::int FROM chat_channels WHERE owner_type <> 'DIRECT') AS channels, (SELECT count(*)::int FROM chat_channels WHERE owner_type = 'DIRECT') AS conversations,
        (SELECT COALESCE(sum(size),0)::text FROM files WHERE deleted_at IS NULL) AS storage_bytes, (SELECT count(*)::int FROM files WHERE deleted_at IS NULL) AS files,
        (SELECT count(*)::int FROM tickets WHERE status NOT IN ('RESOLVED','CLOSED')) AS open_tickets, (SELECT count(*)::int FROM reports WHERE status = 'OPEN') AS open_reports,
        (SELECT count(*)::int FROM moderation_actions WHERE created_at > now() - interval '7 days') AS sanctions_week, (SELECT count(*)::int FROM posts WHERE created_at > now() - interval '7 days') AS posts_week,
        (SELECT count(DISTINCT user_id)::int FROM voice_sessions WHERE left_at IS NULL AND issued_at > now() - interval '15 minutes') AS voice_active,
        (SELECT count(DISTINCT room_id)::int FROM voice_sessions WHERE left_at IS NULL AND issued_at > now() - interval '15 minutes') AS voice_rooms_active,
        (SELECT count(*)::int FROM voice_sessions WHERE issued_at > now() - interval '24 hours') AS voice_joins_24h`.execute(this.db)).rows[0];
    let dbOk = true, redisOk = true, uploadOk = true;
    try { await sql`SELECT 1`.execute(this.db); } catch { dbOk = false; }
    try { await r.ping(); } catch { redisOk = false; }
    try { accessSync(UPLOAD_DIR, constants.W_OK); } catch { uploadOk = false; }
    const lk = await this.voice.health();
    return { onlineUsers: online, wsConnections: ws, wsWorkers: wsKeys.length, messagesPerDay: days.map((d, i) => ({ day: d, count: Number(msgs[i] || 0) })), ...db,
      bandwidth: { uploadBytes: Number(await r.get('cx:bw:up') || 0), downloadBytes: Number(await r.get('cx:bw:down') || 0), note: 'Fájlforgalom az API-n. A hang- és videóforgalom a LiveKit-szerveren megy (annak a metrikái mérik).' },
      services: { database: dbOk, redis: redisOk, uploads: uploadOk, livekit: lk, antivirus: await this.files.avStats() } };
  }
}
