import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { ConnectCore } from './core';
import { ChatService } from './chat.service';
import { AuthUser } from '../common/auth.decorators';
import { ROLE_RANK } from '../common/roles';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/**
 * Moderáció és biztonság.
 *  - Jelentés: bárki jelenthet üzenetet / bejegyzést / felhasználót; a jelentés a jelentő által LÁTOTT tartalom pillanatképét őrzi.
 *  - Szankciók: figyelmeztetés, némítás (globális / csatorna), ideiglenes korlátozás, közösségi kitiltás – mind indoklással, lejárattal, naplózva.
 *    Magasabb vagy azonos szerepkörű felhasználót senki nem szankcionálhat.
 *  - Privát üzenetek: NINCS korlátlan adminisztrátori hozzáférés. Csak vizsgálattal: moderátor kéri (indoklás + lehetőleg jelentés),
 *    MÁSIK, connect.investigate jogú vezető hagyja jóvá, a hozzáférés 24 órás, csak a kérelmezőé, és minden olvasás a megváltoztathatatlan moderációs naplóba kerül.
 */
@Injectable()
export class ModerationService {
  constructor(private k: ConnectCore, private chat: ChatService) {}
  private get db() { return this.k.db; }
  private mod(u: AuthUser) { if (!this.k.can(u, 'connect.moderate')) throw forbidden('NO_PERMISSION', 'Nincs moderátori jogosultságod.'); }

  async report(u: AuthUser, d: { messageId?: string; postId?: string; userId?: string; category: string; reason: string }) {
    if (!['SPAM', 'HARASSMENT', 'HATE', 'CHEATING', 'ILLEGAL', 'OTHER'].includes(d.category)) throw bad('BAD_CATEGORY', 'Ismeretlen kategória.');
    if (!(await this.k.redis.hit(`rep:${u.id}`, 20, 3600))) throw bad('RATE_LIMIT', 'Túl sok jelentés rövid idő alatt.');
    const reason = this.k.validText(d.reason, 1000, 'Az indoklás').trim(); if (reason.length < 5) throw bad('TOO_SHORT', 'Írd le röviden, mi a probléma.');
    let target: string | null = null, snapshot: any = {}, messageId: string | null = null, postId: string | null = null;
    if (d.messageId) {
      const m = await this.db.selectFrom('messages').selectAll().where('id', '=', d.messageId).executeTakeFirst();
      if (!m) throw notFound('MESSAGE_NOT_FOUND', 'Nincs ilyen üzenet.');
      const ch = await this.k.channel(m.channel_id);
      if (!(await this.k.access(u, ch)).read) throw notFound('MESSAGE_NOT_FOUND', 'Nincs ilyen üzenet.');
      target = m.author_user_id; messageId = String(m.id);
      snapshot = { channel: ch.public_id, channelName: ch.name, scope: ch.scope, content: m.content, attachments: m.attachments, createdAt: m.created_at, author: ch.scope === 'IC' ? (await this.k.chars([m.author_character_id])).get(m.author_character_id) : (await this.k.profiles([m.author_user_id])).get(m.author_user_id) };
    } else if (d.postId) {
      const p = await this.db.selectFrom('posts').selectAll().where('id', '=', d.postId).executeTakeFirst();
      if (!p) throw notFound('POST_NOT_FOUND', 'Nincs ilyen bejegyzés.');
      target = p.author_user_id; postId = String(p.id); snapshot = { content: p.content, createdAt: p.created_at };
    } else if (d.userId) {
      const t = await this.db.selectFrom('users').select('id').where('id', '=', d.userId).executeTakeFirst();
      if (!t) throw notFound('USER_NOT_FOUND', 'Nincs ilyen felhasználó.'); target = t.id;
    } else throw bad('NO_TARGET', 'Mit jelentesz?');
    if (target === u.id) throw bad('SELF', 'Saját magadat nem jelentheted.');
    const pid = await this.k.nextId('REP');
    await this.db.insertInto('reports').values({ public_id: pid, reporter_id: u.id, target_user_id: target, message_id: messageId, post_id: postId, category: d.category, reason, snapshot: JSON.stringify(snapshot) }).execute();
    await this.k.pub('moderation', { type: 'report.new', id: pid });
    return { ok: true, id: pid };
  }
  async reports(u: AuthUser, status = 'OPEN') {
    this.mod(u);
    const r = (await sql<any>`SELECT * FROM reports WHERE status = ${status} ORDER BY created_at LIMIT 200`.execute(this.db)).rows;
    const pm = await this.k.profiles([...r.map((x: any) => x.reporter_id), ...r.map((x: any) => x.target_user_id)]);
    return { items: r.map((x: any) => ({ id: x.public_id, category: x.category, reason: x.reason, snapshot: x.snapshot, reporter: pm.get(x.reporter_id), target: pm.get(x.target_user_id), status: x.status, messageId: x.message_id ? String(x.message_id) : null, createdAt: x.created_at })) };
  }
  async handleReport(u: AuthUser, id: string, d: { status: 'REVIEWING' | 'ACTIONED' | 'DISMISSED'; note?: string }) {
    this.mod(u);
    const r = await this.db.updateTable('reports').set({ status: d.status, handled_by: u.id, handled_at: new Date(), note: d.note || null }).where('public_id', '=', id).returning(['id']).executeTakeFirst();
    if (!r) throw notFound('REPORT_NOT_FOUND', 'Nincs ilyen jelentés.');
    await this.k.modLog(u.id, 'report.handle', 'report', id, d);
    return { ok: true };
  }

  async sanction(u: AuthUser, d: { userId: string; kind: 'WARN' | 'MUTE' | 'RESTRICT' | 'CHAT_BAN'; reason: string; minutes?: number; channel?: string }) {
    this.mod(u);
    if (d.kind === 'CHAT_BAN' && !this.k.can(u, 'connect.manage') && !this.k.can(u, 'users.ban')) throw forbidden('NO_PERMISSION', 'Közösségi kitiltáshoz magasabb jogosultság kell.');
    const t = await this.db.selectFrom('users').select(['id', 'role']).where('id', '=', d.userId).executeTakeFirst();
    if (!t) throw notFound('USER_NOT_FOUND', 'Nincs ilyen felhasználó.');
    if (t.id === u.id) throw bad('SELF', 'Saját magadat nem szankcionálhatod.');
    if ((ROLE_RANK as any)[t.role] >= this.k.rank(u)) throw forbidden('HIERARCHY', 'Azonos vagy magasabb szerepkörű felhasználót nem szankcionálhatsz.');
    const reason = this.k.validText(d.reason, 500, 'Az indoklás').trim(); if (reason.length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 5 karakter).');
    const minutes = d.minutes && d.minutes > 0 ? Math.min(d.minutes, 525600) : null;
    if (['MUTE', 'RESTRICT'].includes(d.kind) && !minutes) throw bad('DURATION_REQUIRED', 'Némításhoz / korlátozáshoz időtartam kell.');
    const ch = d.channel ? await this.k.channel(d.channel) : null;
    const pid = await this.k.nextId('MOD');
    await this.db.insertInto('moderation_actions').values({ public_id: pid, target_user_id: t.id, kind: d.kind, channel_id: ch?.id || null, reason, expires_at: minutes ? new Date(Date.now() + minutes * 60000) : null, actor_id: u.id }).execute();
    await this.k.modLog(u.id, `sanction.${d.kind.toLowerCase()}`, 'user', t.id, { id: pid, minutes, channel: ch?.public_id, reason });
    await this.k.audit.log(`connect.sanction.${d.kind.toLowerCase()}`, { actor: u.id, targetType: 'user', targetId: t.id, data: { id: pid, minutes, reason } });
    this.k.invalidate(t.id); await this.k.pub('acl', { userId: t.id });
    await this.k.notify(t.id, { kind: 'SANCTION', title: { WARN: 'Figyelmeztetést kaptál', MUTE: 'Némítást kaptál', RESTRICT: 'Ideiglenesen korlátoztak', CHAT_BAN: 'Kitiltottak a közösségi funkciókból' }[d.kind], body: reason + (minutes ? ` (${minutes} perc)` : ''), link: '#tamogatas' });
    return { ok: true, id: pid };
  }
  async revoke(u: AuthUser, id: string, reason: string) {
    this.mod(u);
    const r = await this.db.updateTable('moderation_actions').set({ revoked_at: new Date(), revoked_by: u.id }).where('public_id', '=', id).where('revoked_at', 'is', null).returning(['target_user_id']).executeTakeFirst();
    if (!r) throw notFound('NOT_FOUND', 'Nincs ilyen aktív szankció.');
    await this.k.modLog(u.id, 'sanction.revoke', 'moderation_action', id, { reason });
    this.k.invalidate(r.target_user_id); await this.k.pub('acl', { userId: r.target_user_id });
    return { ok: true };
  }
  async actions(u: AuthUser, userId?: string) {
    this.mod(u);
    const r = (await sql<any>`SELECT a.*, c.public_id AS channel FROM moderation_actions a LEFT JOIN chat_channels c ON c.id = a.channel_id ${userId ? sql`WHERE a.target_user_id = ${userId}` : sql``} ORDER BY a.id DESC LIMIT 200`.execute(this.db)).rows;
    const pm = await this.k.profiles([...r.map((x: any) => x.target_user_id), ...r.map((x: any) => x.actor_id)]);
    return { items: r.map((x: any) => ({ id: x.public_id, kind: x.kind, target: pm.get(x.target_user_id), actor: pm.get(x.actor_id), reason: x.reason, channel: x.channel, expiresAt: x.expires_at, revokedAt: x.revoked_at, createdAt: x.created_at,
      active: !x.revoked_at && (!x.expires_at || new Date(x.expires_at) > new Date()) })) };
  }
  async log(u: AuthUser) {
    if (!this.k.can(u, 'connect.manage') && !this.k.can(u, 'audit.read')) throw forbidden('NO_PERMISSION', 'Nincs jogosultságod a moderációs naplóhoz.');
    const r = (await sql<any>`SELECT * FROM moderation_log ORDER BY id DESC LIMIT 300`.execute(this.db)).rows;
    const pm = await this.k.profiles(r.map((x: any) => x.actor_id));
    return { items: r.map((x: any) => ({ id: String(x.id), actor: pm.get(x.actor_id)?.name || 'rendszer', action: x.action, targetType: x.target_type, targetId: x.target_id, data: x.data, at: x.created_at })) };
  }

  // ---------- privát beszélgetés vizsgálata (négy szem elve) ----------
  async requestInvestigation(u: AuthUser, d: { channel: string; reportId?: string; reason: string }) {
    this.mod(u);
    const ch = await this.k.channel(d.channel);
    if (ch.owner_type !== 'DIRECT') throw bad('NOT_PRIVATE', 'Vizsgálat csak privát beszélgetésre kérhető (a nyilvános csatornákat a moderátor amúgy is látja).');
    const reason = this.k.validText(d.reason, 1000, 'Az indoklás').trim(); if (reason.length < 20) throw bad('REASON_REQUIRED', 'Részletes indoklás kell (min. 20 karakter).');
    let rep: any = null;
    if (d.reportId) { rep = await this.db.selectFrom('reports').select(['id', 'message_id']).where('public_id', '=', d.reportId).executeTakeFirst(); if (!rep) throw notFound('REPORT_NOT_FOUND', 'Nincs ilyen jelentés.'); }
    const pid = await this.k.nextId('INV');
    await this.db.insertInto('dm_investigations').values({ public_id: pid, channel_id: ch.id, report_id: rep?.id || null, requester_id: u.id, reason }).execute();
    await this.k.modLog(u.id, 'investigation.request', 'channel', ch.public_id, { id: pid, reason });
    await this.k.audit.log('connect.investigation.request', { actor: u.id, targetType: 'channel', targetId: ch.public_id, data: { id: pid } });
    return { ok: true, id: pid, status: 'REQUESTED' };
  }
  async investigations(u: AuthUser) {
    if (!this.k.can(u, 'connect.moderate') && !this.k.can(u, 'connect.investigate')) throw forbidden('NO_PERMISSION', 'Nincs jogosultságod.');
    const r = (await sql<any>`SELECT i.*, c.public_id AS channel, rp.public_id AS report FROM dm_investigations i JOIN chat_channels c ON c.id = i.channel_id LEFT JOIN reports rp ON rp.id = i.report_id ORDER BY i.created_at DESC LIMIT 100`.execute(this.db)).rows;
    const pm = await this.k.profiles([...r.map((x: any) => x.requester_id), ...r.map((x: any) => x.approver_id)]);
    return { items: r.map((x: any) => ({ id: x.public_id, channel: x.channel, report: x.report, reason: x.reason, status: x.status === 'APPROVED' && new Date(x.expires_at) < new Date() ? 'EXPIRED' : x.status, requester: pm.get(x.requester_id), approver: x.approver_id ? pm.get(x.approver_id) : null, expiresAt: x.expires_at, createdAt: x.created_at, mine: x.requester_id === u.id })) };
  }
  async decideInvestigation(u: AuthUser, id: string, approve: boolean, note: string) {
    if (!this.k.can(u, 'connect.investigate')) throw forbidden('NO_PERMISSION', 'Vizsgálatot csak erre feljogosított vezető hagyhat jóvá.');
    const inv = await this.db.selectFrom('dm_investigations').selectAll().where('public_id', '=', id).executeTakeFirst();
    if (!inv || inv.status !== 'REQUESTED') throw notFound('NOT_FOUND', 'Nincs ilyen függő vizsgálati kérelem.');
    if (inv.requester_id === u.id) throw forbidden('FOUR_EYES', 'A saját kérelmedet nem hagyhatod jóvá (négy szem elve).');
    if (!note || note.trim().length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező.');
    await this.db.updateTable('dm_investigations').set({ status: approve ? 'APPROVED' : 'DENIED', approver_id: u.id, decided_at: new Date(), expires_at: approve ? new Date(Date.now() + 24 * 3600e3) : null }).where('id', '=', inv.id).execute();
    await this.k.modLog(u.id, approve ? 'investigation.approve' : 'investigation.deny', 'investigation', id, { note });
    await this.k.audit.log(`connect.investigation.${approve ? 'approve' : 'deny'}`, { actor: u.id, targetType: 'investigation', targetId: id, data: { note } });
    return { ok: true };
  }
  /** Olvasás jóváhagyott vizsgálattal – csak a kérelmező, csak 24 órán belül, minden lekérés naplózva. */
  async readInvestigation(u: AuthUser, id: string, before?: string) {
    const inv = (await sql<any>`SELECT i.*, c.public_id AS channel FROM dm_investigations i JOIN chat_channels c ON c.id = i.channel_id WHERE i.public_id = ${id}`.execute(this.db)).rows[0];
    if (!inv || inv.requester_id !== u.id) throw notFound('NOT_FOUND', 'Nincs ilyen vizsgálatod.');
    if (inv.status !== 'APPROVED' || new Date(inv.expires_at) < new Date()) throw forbidden('NOT_APPROVED', 'A vizsgálat nincs jóváhagyva vagy lejárt.');
    const ch = await this.k.channel(inv.channel_id);
    const rows = (await sql<any>`SELECT * FROM messages WHERE channel_id = ${ch.id} ${before ? sql`AND id < ${before}::bigint` : sql``} ORDER BY id DESC LIMIT 100`.execute(this.db)).rows.reverse();
    await this.k.modLog(u.id, 'investigation.read', 'channel', ch.public_id, { investigation: id, count: rows.length, before: before || null });
    return { investigation: id, channel: ch.public_id, expiresAt: inv.expires_at, items: await this.chat.views(ch, rows) };
  }
}
