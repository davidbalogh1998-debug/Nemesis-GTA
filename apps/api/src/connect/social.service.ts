import { SERVABLE } from './files.service';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { ConnectCore } from './core';
import { FilesService } from './files.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/** NEMESIS Social Engine – a meglévő felhasználói fiókra épülő profil, barátok, tiltások, jelenlét, bejegyzések, csoportok, események. */
@Injectable()
export class SocialService {
  constructor(private k: ConnectCore, private files: FilesService) {}
  private get db() { return this.k.db; }
  private async ensureProfile(uid: string) { await sql`INSERT INTO user_profiles(user_id, community_rank_id) VALUES (${uid}, (SELECT id FROM community_ranks WHERE code='UJONC')) ON CONFLICT DO NOTHING`.execute(this.db); }
  private async blockedEither(a: string, b: string) {
    return !!(await this.db.selectFrom('user_blocks').select('blocker_id').where((eb: any) => eb.or([eb.and([eb('blocker_id', '=', a), eb('blocked_id', '=', b)]), eb.and([eb('blocker_id', '=', b), eb('blocked_id', '=', a)])])).executeTakeFirst());
  }
  async onlineSet(ids: string[]) {
    if (!ids.length) return new Map<string, string>();
    const since = Date.now() - 70000;
    const pipe = this.k.redis.client.pipeline(); for (const id of ids) pipe.zscore('cx:online', id);
    const res = await pipe.exec();
    const prof = (await sql<any>`SELECT user_id, status_mode, privacy FROM user_profiles WHERE user_id = ANY(${ids}::uuid[])`.execute(this.db)).rows;
    const pm = new Map(prof.map((p: any) => [p.user_id, p]));
    const out = new Map<string, string>();
    ids.forEach((id, i) => {
      const p: any = pm.get(id); const on = Number(res?.[i]?.[1] || 0) > since;
      out.set(id, !on || p?.status_mode === 'INVISIBLE' || p?.privacy?.showOnline === false ? 'OFFLINE' : p?.status_mode === 'BUSY' ? 'BUSY' : 'ONLINE');
    });
    return out;
  }

  // ---------- profil ----------
  async me(u: AuthUser) {
    await this.ensureProfile(u.id);
    const p = (await sql<any>`SELECT p.*, u.username, cr.name AS rank_name, cr.color AS rank_color FROM user_profiles p JOIN users u ON u.id = p.user_id LEFT JOIN community_ranks cr ON cr.id = p.community_rank_id WHERE p.user_id = ${u.id}`.execute(this.db)).rows[0];
    const badges = (await sql<any>`SELECT b.code, b.name, b.icon, b.color, ub.created_at FROM user_badges ub JOIN badges b ON b.code = ub.badge_code WHERE ub.user_id = ${u.id}`.execute(this.db)).rows;
    return { id: u.id, username: p.username, displayName: p.display_name, bio: p.bio, avatar: p.avatar_file_id ? `/api/connect/files/${p.avatar_file_id}` : null, cover: p.cover_file_id ? `/api/connect/files/${p.cover_file_id}` : null,
      statusMode: p.status_mode, statusText: p.status_text, rank: p.rank_name ? { name: p.rank_name, color: p.rank_color } : null, privacy: p.privacy, notify: p.notify, badges };
  }
  async update(u: AuthUser, d: { displayName?: string; bio?: string; avatarFileId?: string | null; coverFileId?: string | null; statusMode?: string; statusText?: string; privacy?: any; notify?: any }) {
    await this.ensureProfile(u.id);
    const set: any = { updated_at: new Date() };
    if (d.displayName !== undefined) set.display_name = this.k.validText(d.displayName, 40, 'A megjelenített név').trim() || null;
    if (d.bio !== undefined) set.bio = this.k.validText(d.bio, 1000, 'A bemutatkozás');
    if (d.statusText !== undefined) set.status_text = this.k.validText(d.statusText, 80, 'Az állapotüzenet');
    if (d.statusMode !== undefined) { if (!['ONLINE', 'BUSY', 'INVISIBLE'].includes(d.statusMode)) throw bad('BAD_STATUS', 'Érvénytelen állapot.'); set.status_mode = d.statusMode; }
    for (const [f, col] of [['avatarFileId', 'avatar_file_id'], ['coverFileId', 'cover_file_id']] as const) {
      if ((d as any)[f] === undefined) continue;
      if ((d as any)[f] === null) { set[col] = null; continue; }
      const file = await this.db.selectFrom('files').select(['id', 'kind', 'owner_user_id', 'purpose', 'scan_status']).where('id', '=', (d as any)[f]).executeTakeFirst();
      if (!file || file.owner_user_id !== u.id || file.kind !== 'IMAGE') throw bad('BAD_FILE', 'Csak saját feltöltött kép állítható be.');
      if (!SERVABLE.includes(file.scan_status)) throw bad('FILE_NOT_SCANNED', 'A kép vírusellenőrzése még nem fejeződött be.');
      set[col] = file.id;
    }
    if (d.privacy !== undefined) {
      const p = d.privacy || {};
      if (p.dm && !['EVERYONE', 'FRIENDS', 'NOBODY'].includes(p.dm)) throw bad('BAD_PRIVACY', 'Érvénytelen adatvédelmi beállítás.');
      if (p.friendRequests && !['EVERYONE', 'NOBODY'].includes(p.friendRequests)) throw bad('BAD_PRIVACY', 'Érvénytelen adatvédelmi beállítás.');
      set.privacy = JSON.stringify({ dm: p.dm || 'EVERYONE', friendRequests: p.friendRequests || 'EVERYONE', showOnline: p.showOnline !== false });
    }
    if (d.notify !== undefined) { const n = d.notify || {}; set.notify = JSON.stringify(Object.fromEntries(['dm', 'mentions', 'friends', 'tickets', 'events', 'sound', 'push'].map((x) => [x, n[x] !== false]))); }
    await this.db.updateTable('user_profiles').set(set).where('user_id', '=', u.id).execute();
    return this.me(u);
  }
  /** Más felhasználó nyilvános profilja (OOC). Tiltás esetén nem elérhető. Soha nem tartalmaz e-mailt, IP-t, szerepkört vagy karakteradatot. */
  async profile(u: AuthUser, id: string) {
    const t = await this.db.selectFrom('users').select(['id', 'username', 'created_at']).where((eb: any) => eb.or([eb(sql`id::text`, '=', id), eb('username_lower', '=', String(id).toLowerCase())])).executeTakeFirst();
    if (!t || (t.id !== u.id && await this.blockedEither(u.id, t.id))) throw notFound('USER_NOT_FOUND', 'Nincs ilyen felhasználó.');
    await this.ensureProfile(t.id);
    const p = (await sql<any>`SELECT p.*, cr.name AS rank_name, cr.color AS rank_color FROM user_profiles p LEFT JOIN community_ranks cr ON cr.id = p.community_rank_id WHERE p.user_id = ${t.id}`.execute(this.db)).rows[0];
    const badges = (await sql<any>`SELECT b.code, b.name, b.icon, b.color FROM user_badges ub JOIN badges b ON b.code = ub.badge_code WHERE ub.user_id = ${t.id}`.execute(this.db)).rows;
    const fr = (await sql<any>`SELECT status, requester_id FROM friendships WHERE LEAST(requester_id, addressee_id) = LEAST(${u.id}::uuid, ${t.id}::uuid) AND GREATEST(requester_id, addressee_id) = GREATEST(${u.id}::uuid, ${t.id}::uuid)`.execute(this.db)).rows[0];
    const st = (await this.onlineSet([t.id])).get(t.id);
    const posts = (await sql<any>`SELECT count(*)::int n FROM posts WHERE author_user_id = ${t.id} AND deleted_at IS NULL AND visibility = 'PUBLIC'`.execute(this.db)).rows[0].n;
    return { id: t.id, username: t.username, displayName: p.display_name, name: p.display_name || t.username, bio: p.bio, avatar: p.avatar_file_id ? `/api/connect/files/${p.avatar_file_id}` : null,
      cover: p.cover_file_id ? `/api/connect/files/${p.cover_file_id}` : null, statusText: p.status_text, status: st, rank: p.rank_name ? { name: p.rank_name, color: p.rank_color } : null, badges, memberSince: t.created_at, posts,
      friendship: fr ? (fr.status === 'ACCEPTED' ? 'FRIENDS' : fr.status === 'PENDING' ? (fr.requester_id === u.id ? 'OUTGOING' : 'INCOMING') : 'NONE') : 'NONE' };
  }
  async searchUsers(u: AuthUser, q: string) {
    const t = String(q || '').trim().toLowerCase();
    if (t.length < 3) throw bad('QUERY_TOO_SHORT', 'Legalább 3 karakter kell.');
    const r = (await sql<any>`SELECT u.id FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE (u.username_lower LIKE ${t + '%'} OR lower(p.display_name) LIKE ${'%' + t + '%'}) AND u.id <> ${u.id}
      AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id = u.id AND b.blocked_id = ${u.id}) OR (b.blocker_id = ${u.id} AND b.blocked_id = u.id)) ORDER BY u.username LIMIT 20`.execute(this.db)).rows;
    const pm = await this.k.profiles(r.map((x: any) => x.id));
    return { items: r.map((x: any) => pm.get(x.id)) };
  }

  // ---------- barátok ----------
  async friends(u: AuthUser) {
    const r = (await sql<any>`SELECT id, requester_id, addressee_id, status, created_at FROM friendships WHERE (requester_id = ${u.id} OR addressee_id = ${u.id}) AND status IN ('PENDING','ACCEPTED') ORDER BY created_at DESC`.execute(this.db)).rows;
    const other = (f: any) => (f.requester_id === u.id ? f.addressee_id : f.requester_id);
    const pm = await this.k.profiles(r.map(other));
    const on = await this.onlineSet(r.filter((f: any) => f.status === 'ACCEPTED').map(other));
    return { friends: r.filter((f: any) => f.status === 'ACCEPTED').map((f: any) => ({ ...pm.get(other(f)), status: on.get(other(f)) || 'OFFLINE' })),
      incoming: r.filter((f: any) => f.status === 'PENDING' && f.addressee_id === u.id).map((f: any) => ({ requestId: String(f.id), user: pm.get(other(f)), at: f.created_at })),
      outgoing: r.filter((f: any) => f.status === 'PENDING' && f.requester_id === u.id).map((f: any) => ({ requestId: String(f.id), user: pm.get(other(f)), at: f.created_at })) };
  }
  async request(u: AuthUser, target: string) {
    const t = await this.db.selectFrom('users').select(['id']).where((eb: any) => eb.or([eb(sql`id::text`, '=', target), eb('username_lower', '=', String(target).toLowerCase())])).executeTakeFirst();
    if (!t || t.id === u.id) throw notFound('USER_NOT_FOUND', 'Nincs ilyen felhasználó.');
    if (await this.blockedEither(u.id, t.id)) throw forbidden('BLOCKED', 'Ennek a felhasználónak nem küldhetsz barátkérelmet.');
    await this.ensureProfile(t.id);
    const pr = await this.db.selectFrom('user_profiles').select('privacy').where('user_id', '=', t.id).executeTakeFirst();
    if (pr?.privacy?.friendRequests === 'NOBODY') throw forbidden('REQUESTS_DISABLED', 'A felhasználó nem fogad barátkérelmet.');
    if (!(await this.k.redis.hit(`fr:${u.id}`, 30, 3600))) throw bad('RATE_LIMIT', 'Túl sok barátkérelem – próbáld később.');
    return this.k.tx(async (t2) => {
      const ex = (await sql<any>`SELECT * FROM friendships WHERE LEAST(requester_id, addressee_id) = LEAST(${u.id}::uuid, ${t.id}::uuid) AND GREATEST(requester_id, addressee_id) = GREATEST(${u.id}::uuid, ${t.id}::uuid) FOR UPDATE`.execute(t2)).rows[0];
      if (ex?.status === 'ACCEPTED') throw conflict('ALREADY_FRIENDS', 'Már barátok vagytok.');
      if (ex?.status === 'PENDING' && ex.requester_id === u.id) return { ok: true, status: 'PENDING', replayed: true };
      if (ex?.status === 'PENDING' && ex.addressee_id === u.id) { await t2.updateTable('friendships').set({ status: 'ACCEPTED', responded_at: new Date() }).where('id', '=', ex.id).execute(); return { ok: true, status: 'ACCEPTED', notify: ex.requester_id }; }
      if (ex) await t2.updateTable('friendships').set({ requester_id: u.id, addressee_id: t.id, status: 'PENDING', created_at: new Date(), responded_at: null }).where('id', '=', ex.id).execute();
      else await t2.insertInto('friendships').values({ requester_id: u.id, addressee_id: t.id }).execute();
      return { ok: true, status: 'PENDING', notify: t.id, isNew: true };
    }).then(async (r: any) => {
      const me = (await this.k.profiles([u.id])).get(u.id);
      if (r.notify && r.status === 'PENDING') await this.k.notify(r.notify, { kind: 'FRIEND_REQUEST', title: `${me.name} barátnak jelölt`, link: '#kozosseg?t=baratok', data: { userId: u.id } });
      if (r.notify && r.status === 'ACCEPTED') await this.k.notify(r.notify, { kind: 'FRIEND_ACCEPTED', title: `${me.name} elfogadta a barátkérelmedet`, link: '#kozosseg?t=baratok' });
      return { ok: true, status: r.status };
    });
  }
  async respond(u: AuthUser, id: string, accept: boolean) {
    const f = await this.db.selectFrom('friendships').selectAll().where('id', '=', id).executeTakeFirst();
    if (!f || f.addressee_id !== u.id || f.status !== 'PENDING') throw notFound('REQUEST_NOT_FOUND', 'Nincs ilyen függő barátkérelem.');
    await this.db.updateTable('friendships').set({ status: accept ? 'ACCEPTED' : 'DECLINED', responded_at: new Date() }).where('id', '=', f.id).execute();
    if (accept) { const me = (await this.k.profiles([u.id])).get(u.id); await this.k.notify(f.requester_id, { kind: 'FRIEND_ACCEPTED', title: `${me.name} elfogadta a barátkérelmedet`, link: '#kozosseg?t=baratok' }); }
    return { ok: true };
  }
  async unfriend(u: AuthUser, other: string) {
    await sql`DELETE FROM friendships WHERE LEAST(requester_id, addressee_id) = LEAST(${u.id}::uuid, ${other}::uuid) AND GREATEST(requester_id, addressee_id) = GREATEST(${u.id}::uuid, ${other}::uuid)`.execute(this.db);
    return { ok: true };
  }
  async block(u: AuthUser, other: string, on: boolean) {
    if (other === u.id) throw bad('SELF', 'Saját magadat nem tilthatod.');
    if (!(await this.db.selectFrom('users').select('id').where('id', '=', other).executeTakeFirst())) throw notFound('USER_NOT_FOUND', 'Nincs ilyen felhasználó.');
    if (on) { await this.db.insertInto('user_blocks').values({ blocker_id: u.id, blocked_id: other }).onConflict((oc: any) => oc.doNothing()).execute(); await this.unfriend(u, other); }
    else await this.db.deleteFrom('user_blocks').where('blocker_id', '=', u.id).where('blocked_id', '=', other).execute();
    this.k.invalidate(u.id); this.k.invalidate(other); await this.k.pub('acl', { userId: u.id }); await this.k.pub('acl', { userId: other });
    return { ok: true };
  }
  async blocks(u: AuthUser) {
    const r = (await sql<any>`SELECT blocked_id FROM user_blocks WHERE blocker_id = ${u.id}`.execute(this.db)).rows;
    const pm = await this.k.profiles(r.map((x: any) => x.blocked_id));
    return { items: r.map((x: any) => pm.get(x.blocked_id)) };
  }

  // ---------- bejegyzések / hírfolyam ----------
  async feed(u: AuthUser, q: { before?: string; group?: string; user?: string }) {
    const rows = (await sql<any>`SELECT p.* FROM posts p LEFT JOIN community_groups g ON g.id = p.group_id
      WHERE p.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE (b.blocker_id = ${u.id} AND b.blocked_id = p.author_user_id) OR (b.blocker_id = p.author_user_id AND b.blocked_id = ${u.id}))
        AND (p.author_user_id = ${u.id}
          OR (p.visibility = 'PUBLIC' AND p.group_id IS NULL)
          OR (p.visibility = 'FRIENDS' AND EXISTS (SELECT 1 FROM friendships f WHERE f.status = 'ACCEPTED' AND LEAST(f.requester_id, f.addressee_id) = LEAST(p.author_user_id, ${u.id}::uuid) AND GREATEST(f.requester_id, f.addressee_id) = GREATEST(p.author_user_id, ${u.id}::uuid)))
          OR (p.group_id IS NOT NULL AND (g.visibility = 'PUBLIC' OR EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = p.group_id AND gm.user_id = ${u.id} AND gm.status = 'ACTIVE'))))
        ${q.before ? sql`AND p.id < ${q.before}::bigint` : sql``} ${q.group ? sql`AND g.public_id = ${q.group}` : sql``} ${q.user ? sql`AND p.author_user_id::text = ${q.user}` : sql``}
      ORDER BY p.id DESC LIMIT 30`.execute(this.db)).rows;
    return { items: await this.postViews(u, rows) };
  }
  private async postViews(u: AuthUser, rows: any[]) {
    const ids = rows.map((p) => p.id);
    const pm = await this.k.profiles(rows.map((p) => p.author_user_id));
    const reacts = ids.length ? (await sql<any>`SELECT post_id::text id, emoji, count(*)::int n, bool_or(user_id = ${u.id}) mine FROM post_reactions WHERE post_id = ANY(${ids}::bigint[]) GROUP BY 1,2`.execute(this.db)).rows : [];
    const cmts = ids.length ? (await sql<any>`SELECT id, post_id::text pid, author_user_id, content, created_at FROM post_comments WHERE post_id = ANY(${ids}::bigint[]) AND deleted_at IS NULL ORDER BY id`.execute(this.db)).rows : [];
    const cp = await this.k.profiles(cmts.map((c: any) => c.author_user_id));
    return rows.map((p) => ({ id: String(p.id), author: pm.get(p.author_user_id), mine: p.author_user_id === u.id, content: p.content, attachments: p.attachments, visibility: p.visibility, createdAt: p.created_at, editedAt: p.edited_at,
      reactions: reacts.filter((r: any) => r.id === String(p.id)).map((r: any) => ({ emoji: r.emoji, count: r.n, mine: r.mine })),
      comments: cmts.filter((c: any) => c.pid === String(p.id)).map((c: any) => ({ id: String(c.id), author: cp.get(c.author_user_id), content: c.content, createdAt: c.created_at, mine: c.author_user_id === u.id })) }));
  }
  async post(u: AuthUser, d: { content: string; visibility?: string; group?: string; attachments?: string[] }) {
    const s = await this.k.sanctions(u.id); if (s.banned || s.muted || s.restricted) throw forbidden('RESTRICTED', 'Jelenleg nem tehetsz közzé bejegyzést.');
    const content = this.k.validText(d.content, 5000, 'A bejegyzés').trim();
    if (!content) throw bad('EMPTY', 'Üres bejegyzés nem tehető közzé.');
    if (!(await this.k.redis.hit(`post:${u.id}`, 20, 3600))) throw bad('RATE_LIMIT', 'Túl sok bejegyzés – próbáld később.');
    let groupId: string | null = null, vis = d.visibility || 'PUBLIC';
    if (d.group) {
      const g = (await sql<any>`SELECT g.id FROM community_groups g JOIN group_members m ON m.group_id = g.id AND m.user_id = ${u.id} AND m.status = 'ACTIVE' WHERE g.public_id = ${d.group}`.execute(this.db)).rows[0];
      if (!g) throw forbidden('NOT_MEMBER', 'Csak a csoport tagja tehet közzé a csoportban.');
      groupId = g.id; vis = 'GROUP';
    } else if (!['PUBLIC', 'FRIENDS'].includes(vis)) throw bad('BAD_VISIBILITY', 'Érvénytelen láthatóság.');
    const att = await this.files.attachable(u, d.attachments || []);
    const r = await this.db.insertInto('posts').values({ author_user_id: u.id, group_id: groupId, visibility: vis, content, attachments: JSON.stringify(att) }).returningAll().executeTakeFirstOrThrow();
    return (await this.postViews(u, [r]))[0];
  }
  async deletePost(u: AuthUser, id: string, reason?: string) {
    const p = await this.db.selectFrom('posts').selectAll().where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!p) throw notFound('POST_NOT_FOUND', 'Nincs ilyen bejegyzés.');
    if (p.author_user_id !== u.id) {
      if (!this.k.can(u, 'connect.moderate')) throw forbidden('NO_PERMISSION', 'Ezt a bejegyzést nem törölheted.');
      if (!reason || reason.length < 3) throw bad('REASON_REQUIRED', 'Moderátori törléshez indoklás kell.');
      await this.k.modLog(u.id, 'post.delete', 'post', String(p.id), { reason, author: p.author_user_id });
    }
    await this.db.updateTable('posts').set({ deleted_at: new Date(), deleted_by: u.id, content: '', attachments: '[]' }).where('id', '=', p.id).execute();
    return { ok: true };
  }
  private async visiblePost(u: AuthUser, id: string) {
    const p = await this.db.selectFrom('posts').select(['id', 'author_user_id', 'visibility', 'group_id']).where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!p) return false;
    if (await this.blockedEither(u.id, p.author_user_id)) return false;
    if (p.author_user_id === u.id || (p.visibility === 'PUBLIC' && !p.group_id)) return true;
    if (p.visibility === 'FRIENDS') return !!(await sql<any>`SELECT 1 FROM friendships WHERE status='ACCEPTED' AND LEAST(requester_id, addressee_id) = LEAST(${p.author_user_id}::uuid, ${u.id}::uuid) AND GREATEST(requester_id, addressee_id) = GREATEST(${p.author_user_id}::uuid, ${u.id}::uuid)`.execute(this.db)).rows.length;
    return !!(await sql<any>`SELECT 1 FROM community_groups g LEFT JOIN group_members m ON m.group_id = g.id AND m.user_id = ${u.id} AND m.status = 'ACTIVE' WHERE g.id = ${p.group_id} AND (g.visibility = 'PUBLIC' OR m.user_id IS NOT NULL)`.execute(this.db)).rows.length;
  }
  async comment(u: AuthUser, id: string, content: string) {
    if (!(await this.visiblePost(u, id))) throw notFound('POST_NOT_FOUND', 'Nincs ilyen bejegyzés.');
    const s = await this.k.sanctions(u.id); if (s.banned || s.muted) throw forbidden('MUTED', 'Jelenleg nem írhatsz hozzászólást.');
    const t = this.k.validText(content, 2000, 'A hozzászólás').trim();
    if (!t) throw bad('EMPTY', 'Üres hozzászólás.');
    const r = await this.db.insertInto('post_comments').values({ post_id: id, author_user_id: u.id, content: t }).returning(['id']).executeTakeFirstOrThrow();
    const p = await this.db.selectFrom('posts').select('author_user_id').where('id', '=', id).executeTakeFirst();
    if (p.author_user_id !== u.id) await this.k.notify(p.author_user_id, { kind: 'COMMENT', title: 'Új hozzászólás a bejegyzésedhez', body: t.slice(0, 120), link: '#kozosseg' });
    return { ok: true, id: String(r.id) };
  }
  async reactPost(u: AuthUser, id: string, emoji: string, on: boolean) {
    if (!(await this.visiblePost(u, id))) throw notFound('POST_NOT_FOUND', 'Nincs ilyen bejegyzés.');
    const e = String(emoji || '').trim(); if (!e || [...e].length > 4 || /[<>&"'\\]/.test(e)) throw bad('BAD_EMOJI', 'Érvénytelen reakció.');
    if (on) await this.db.insertInto('post_reactions').values({ post_id: id, user_id: u.id, emoji: e }).onConflict((oc: any) => oc.doNothing()).execute();
    else await this.db.deleteFrom('post_reactions').where('post_id', '=', id).where('user_id', '=', u.id).where('emoji', '=', e).execute();
    return { ok: true };
  }

  // ---------- csoportok ----------
  async groups(u: AuthUser) {
    const r = (await sql<any>`SELECT g.public_id, g.name, g.description, g.visibility, g.created_at, (SELECT count(*)::int FROM group_members m WHERE m.group_id = g.id AND m.status = 'ACTIVE') AS members,
        (SELECT status || ':' || role FROM group_members m WHERE m.group_id = g.id AND m.user_id = ${u.id}) AS me, c.public_id AS channel
      FROM community_groups g LEFT JOIN chat_channels c ON c.id = g.channel_id WHERE NOT g.archived ORDER BY members DESC, g.created_at DESC LIMIT 100`.execute(this.db)).rows;
    return { items: r.map((g: any) => ({ id: g.public_id, name: g.name, description: g.description, visibility: g.visibility, members: g.members, membership: g.me ? g.me.split(':')[0] : null, role: g.me ? g.me.split(':')[1] : null, channel: g.me?.startsWith('ACTIVE') ? g.channel : null })) };
  }
  async createGroup(u: AuthUser, d: { name: string; description?: string; visibility?: string }) {
    const s = await this.k.sanctions(u.id); if (s.banned || s.restricted) throw forbidden('RESTRICTED', 'Jelenleg nem hozhatsz létre csoportot.');
    const name = this.k.validText(d.name, 60, 'A név').trim(); if (name.length < 3) throw bad('BAD_NAME', 'A név legalább 3 karakter.');
    const vis = d.visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
    if ((await sql<any>`SELECT count(*)::int n FROM community_groups WHERE owner_user_id = ${u.id} AND NOT archived`.execute(this.db)).rows[0].n >= 5) throw conflict('GROUP_LIMIT', 'Legfeljebb 5 saját csoportod lehet.');
    return this.k.tx(async (t) => {
      const pid = await this.k.nextId('GRP', t);
      const ch = await t.insertInto('chat_channels').values({ public_id: await this.k.nextId('CH', t), kind: 'TEXT', scope: 'OOC', visibility: 'PRIVATE', name: name.toLowerCase().slice(0, 40), topic: `${name} – csoportcsatorna`, owner_type: 'GROUP', owner_ref: pid, created_by: u.id }).returning('id').executeTakeFirstOrThrow();
      const g = await t.insertInto('community_groups').values({ public_id: pid, name, description: this.k.validText(d.description || '', 1000, 'A leírás'), visibility: vis, owner_user_id: u.id, channel_id: ch.id }).returning('id').executeTakeFirstOrThrow();
      await t.insertInto('group_members').values({ group_id: g.id, user_id: u.id, role: 'OWNER' }).execute();
      return { ok: true, id: pid };
    });
  }
  async joinGroup(u: AuthUser, id: string, on: boolean) {
    const g = await this.db.selectFrom('community_groups').selectAll().where('public_id', '=', id).where('archived', '=', false).executeTakeFirst();
    if (!g) throw notFound('GROUP_NOT_FOUND', 'Nincs ilyen csoport.');
    if (!on) { if (g.owner_user_id === u.id) throw bad('OWNER_CANNOT_LEAVE', 'A tulajdonos nem léphet ki.'); await this.db.deleteFrom('group_members').where('group_id', '=', g.id).where('user_id', '=', u.id).execute(); }
    else await this.db.insertInto('group_members').values({ group_id: g.id, user_id: u.id, status: g.visibility === 'PRIVATE' ? 'PENDING' : 'ACTIVE' }).onConflict((oc: any) => oc.doNothing()).execute();
    this.k.invalidate(u.id); await this.k.pub('acl', { userId: u.id });
    return { ok: true, status: on ? (g.visibility === 'PRIVATE' ? 'PENDING' : 'ACTIVE') : 'LEFT' };
  }
  async approveMember(u: AuthUser, id: string, userId: string, approve: boolean) {
    const g = (await sql<any>`SELECT g.id FROM community_groups g JOIN group_members m ON m.group_id = g.id AND m.user_id = ${u.id} AND m.role IN ('OWNER','ADMIN') AND m.status = 'ACTIVE' WHERE g.public_id = ${id}`.execute(this.db)).rows[0];
    if (!g) throw forbidden('NO_PERMISSION', 'Csak a csoport adminisztrátora dönthet.');
    if (approve) await this.db.updateTable('group_members').set({ status: 'ACTIVE' }).where('group_id', '=', g.id).where('user_id', '=', userId).execute();
    else await this.db.deleteFrom('group_members').where('group_id', '=', g.id).where('user_id', '=', userId).where('role', '<>', 'OWNER').execute();
    this.k.invalidate(userId); await this.k.pub('acl', { userId });
    return { ok: true };
  }

  // ---------- események ----------
  async events(u: AuthUser) {
    const r = (await sql<any>`SELECT e.*, (SELECT count(*)::int FROM event_rsvps r WHERE r.event_id = e.id AND r.status = 'GOING') AS going, (SELECT status FROM event_rsvps r WHERE r.event_id = e.id AND r.user_id = ${u.id}) AS mine
      FROM community_events e WHERE e.cancelled_at IS NULL AND COALESCE(e.ends_at, e.starts_at) > now() - interval '1 day' ORDER BY e.starts_at LIMIT 100`.execute(this.db)).rows;
    const out: any[] = [];
    for (const e of r) if (await this.canSeeEvent(u, e)) out.push({ id: e.public_id, title: e.title, description: e.description, startsAt: e.starts_at, endsAt: e.ends_at, location: e.location, scope: e.scope, ownerType: e.owner_type, ownerRef: e.owner_ref, capacity: e.capacity, going: e.going, myRsvp: e.mine, mine: e.created_by === u.id });
    return { items: out };
  }
  private async canSeeEvent(u: AuthUser, e: any) {
    if (e.owner_type === 'COMMUNITY') return true;
    if (e.owner_type === 'INSTITUTION') return !!(await sql<any>`SELECT 1 FROM institution_members m JOIN institutions i ON i.id = m.institution_id JOIN characters c ON c.id = m.character_id WHERE i.code = ${e.owner_ref} AND m.status = 'ACTIVE' AND c.user_id = ${u.id}`.execute(this.db)).rows.length;
    if (e.owner_type === 'GROUP') return !!(await sql<any>`SELECT 1 FROM community_groups g LEFT JOIN group_members m ON m.group_id = g.id AND m.user_id = ${u.id} AND m.status = 'ACTIVE' WHERE g.public_id = ${e.owner_ref} AND (g.visibility = 'PUBLIC' OR m.user_id IS NOT NULL)`.execute(this.db)).rows.length;
    return false;
  }
  async createEvent(u: AuthUser, d: { title: string; description?: string; startsAt: string; endsAt?: string; location?: string; capacity?: number; institution?: string; group?: string; scope?: string }) {
    const s = await this.k.sanctions(u.id); if (s.banned || s.restricted) throw forbidden('RESTRICTED', 'Jelenleg nem hozhatsz létre eseményt.');
    const st = new Date(d.startsAt); if (isNaN(st.getTime()) || st.getTime() < Date.now() - 60000) throw bad('BAD_TIME', 'Jövőbeli kezdési időpont kell.');
    let ownerType = 'COMMUNITY', ownerRef: string | null = null, scope = d.scope === 'IC' ? 'IC' : 'OOC';
    if (d.institution) {
      const ok = (await sql<any>`SELECT 1 FROM institution_members m JOIN institutions i ON i.id = m.institution_id JOIN institution_ranks r ON r.id = m.rank_id JOIN characters c ON c.id = m.character_id
        WHERE i.code = ${String(d.institution).toUpperCase()} AND m.status = 'ACTIVE' AND c.user_id = ${u.id} AND (m.is_leader OR 'faction.manage' = ANY(r.permissions))`.execute(this.db)).rows.length;
      if (!ok) throw forbidden('NO_PERMISSION', 'Frakcióeseményt csak a frakció vezetősége hozhat létre.');
      ownerType = 'INSTITUTION'; ownerRef = String(d.institution).toUpperCase(); scope = 'IC';
    } else if (d.group) {
      const ok = (await sql<any>`SELECT 1 FROM community_groups g JOIN group_members m ON m.group_id = g.id AND m.user_id = ${u.id} AND m.role IN ('OWNER','ADMIN') WHERE g.public_id = ${d.group}`.execute(this.db)).rows.length;
      if (!ok) throw forbidden('NO_PERMISSION', 'Csoporteseményt csak a csoport adminisztrátora hozhat létre.');
      ownerType = 'GROUP'; ownerRef = d.group;
    }
    const pid = await this.k.nextId('EVT');
    await this.db.insertInto('community_events').values({ public_id: pid, title: this.k.validText(d.title, 120, 'A cím').trim(), description: this.k.validText(d.description || '', 3000, 'A leírás'), starts_at: st,
      ends_at: d.endsAt ? new Date(d.endsAt) : null, location: this.k.validText(d.location || '', 200, 'A helyszín'), scope, owner_type: ownerType, owner_ref: ownerRef, capacity: d.capacity || null, created_by: u.id }).execute();
    return { ok: true, id: pid };
  }
  async rsvp(u: AuthUser, id: string, status: string) {
    if (!['GOING', 'MAYBE', 'NOT_GOING'].includes(status)) throw bad('BAD_STATUS', 'Érvénytelen válasz.');
    return this.k.tx(async (t) => {
      const e = (await sql<any>`SELECT * FROM community_events WHERE public_id = ${id} AND cancelled_at IS NULL FOR UPDATE`.execute(t)).rows[0];
      if (!e || !(await this.canSeeEvent(u, e))) throw notFound('EVENT_NOT_FOUND', 'Nincs ilyen esemény.');
      if (status === 'GOING' && e.capacity) {
        const n = (await sql<any>`SELECT count(*)::int n FROM event_rsvps WHERE event_id = ${e.id} AND status = 'GOING' AND user_id <> ${u.id}`.execute(t)).rows[0].n;
        if (n >= e.capacity) throw conflict('EVENT_FULL', 'Az esemény betelt.');
      }
      await sql`INSERT INTO event_rsvps(event_id, user_id, status) VALUES (${e.id}, ${u.id}, ${status}) ON CONFLICT (event_id, user_id) DO UPDATE SET status = EXCLUDED.status, created_at = now()`.execute(t);
      return { ok: true };
    });
  }
  async cancelEvent(u: AuthUser, id: string) {
    const e = await this.db.selectFrom('community_events').selectAll().where('public_id', '=', id).executeTakeFirst();
    if (!e || (e.created_by !== u.id && !this.k.can(u, 'connect.manage'))) throw notFound('EVENT_NOT_FOUND', 'Nincs ilyen saját eseményed.');
    await this.db.updateTable('community_events').set({ cancelled_at: new Date() }).where('id', '=', e.id).execute();
    return { ok: true };
  }

  // ---------- értesítések ----------
  async notifications(u: AuthUser) {
    const r = await this.db.selectFrom('notifications').selectAll().where('user_id', '=', u.id).orderBy('id', 'desc').limit(50).execute();
    return { items: r.map((n: any) => ({ id: String(n.id), kind: n.kind, title: n.title, body: n.body, link: n.link, read: !!n.read_at, createdAt: n.created_at })), unread: r.filter((n: any) => !n.read_at).length };
  }
  async readNotifications(u: AuthUser, ids?: string[]) {
    let q = this.db.updateTable('notifications').set({ read_at: new Date() }).where('user_id', '=', u.id).where('read_at', 'is', null);
    if (ids?.length) q = q.where('id', 'in', ids);
    await q.execute();
    return { ok: true };
  }
}
