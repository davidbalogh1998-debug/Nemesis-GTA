import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { ConnectCore } from './core';
import { FilesService } from './files.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, forbidden, notFound } from '../common/errors';

export const TICKET_CATEGORIES: Record<string, { name: string; sensitive: boolean }> = {
  BUG: { name: 'Hibajelentés', sensitive: false }, COMPLAINT: { name: 'Panasz', sensitive: true }, PLAYER_REPORT: { name: 'Játékosjelentés', sensitive: true },
  BAN_APPEAL: { name: 'Kitiltás elleni fellebbezés', sensitive: true }, TECH: { name: 'Technikai segítség', sensitive: false }, WHITELIST: { name: 'Whitelist ügyintézés', sensitive: false },
  ADMIN_HELP: { name: 'Adminisztrátori segítség', sensitive: false },
};

/**
 * NEMESIS Support Center. Hozzáférés:
 *  - bejelentő: csak a saját ticketje (belső jegyzetek nélkül);
 *  - ügyintéző (support.handle): nem érzékeny ticketek; WHITELIST kategória: whitelist.review jog is elég;
 *  - érzékeny (panasz, játékosjelentés, kitiltás-fellebbezés): csak support.sensitive, vagy akihez kiosztották.
 * Minden állapot- / prioritás- / kiosztás-változás a ticket előzményeibe kerül.
 */
@Injectable()
export class SupportService {
  constructor(private k: ConnectCore, private files: FilesService) {}
  private get db() { return this.k.db; }
  private staff(u: AuthUser) { return this.k.can(u, 'support.handle') || this.k.can(u, 'whitelist.review'); }
  private canSee(u: AuthUser, t: any) {
    if (t.user_id === u.id) return 'OWNER';
    if (t.assignee_id === u.id) return 'STAFF';
    if (t.category === 'WHITELIST' && this.k.can(u, 'whitelist.review')) return 'STAFF';
    if (!this.k.can(u, 'support.handle')) return null;
    if (t.sensitive && !this.k.can(u, 'support.sensitive')) return null;
    return 'STAFF';
  }
  private async get(ref: string) {
    const t = await this.db.selectFrom('tickets').selectAll().where('public_id', '=', String(ref).toUpperCase()).executeTakeFirst();
    if (!t) throw notFound('TICKET_NOT_FOUND', 'Nincs ilyen ticket.');
    return t;
  }
  private ev(t: any, ticketId: string, actor: string | null, kind: string, data: any = {}) { return t.insertInto('ticket_events').values({ ticket_id: ticketId, actor_id: actor, kind, data: JSON.stringify(data) }).execute(); }

  async create(u: AuthUser, d: { category: string; subject: string; content: string; priority?: string; reportedUser?: string; attachments?: string[] }) {
    const cat = TICKET_CATEGORIES[d.category]; if (!cat) throw bad('BAD_CATEGORY', 'Ismeretlen kategória.');
    if (!(await this.k.redis.hit(`tk:${u.id}`, 10, 3600))) throw bad('RATE_LIMIT', 'Túl sok ticket rövid idő alatt.');
    const open = (await sql<any>`SELECT count(*)::int n FROM tickets WHERE user_id = ${u.id} AND status NOT IN ('RESOLVED','CLOSED')`.execute(this.db)).rows[0].n;
    if (open >= 5) throw bad('TOO_MANY_OPEN', 'Legfeljebb 5 nyitott ticketed lehet egyszerre.');
    const subject = this.k.validText(d.subject, 120, 'A tárgy').trim(), content = this.k.validText(d.content, 8000, 'Az üzenet').trim();
    if (subject.length < 3 || content.length < 5) throw bad('TOO_SHORT', 'A tárgy és a leírás nem lehet ilyen rövid.');
    const att = await this.files.attachable(u, d.attachments || []);
    let reported: string | null = null;
    if (d.reportedUser) { const r = await this.db.selectFrom('users').select('id').where((eb: any) => eb.or([eb(sql`id::text`, '=', d.reportedUser), eb('username_lower', '=', String(d.reportedUser).toLowerCase())])).executeTakeFirst(); reported = r?.id || null; }
    const prio = ['LOW', 'NORMAL', 'HIGH'].includes(d.priority || '') ? d.priority : 'NORMAL'; // URGENT-et csak ügyintéző állíthat
    const pid = await this.k.nextId('TK');
    await this.k.tx(async (t) => {
      const r = await t.insertInto('tickets').values({ public_id: pid, user_id: u.id, category: d.category, subject, priority: prio, sensitive: cat.sensitive, reported_user_id: reported }).returning('id').executeTakeFirstOrThrow();
      await t.insertInto('ticket_messages').values({ ticket_id: r.id, author_id: u.id, content, attachments: JSON.stringify(att) }).execute();
      await this.ev(t, r.id, u.id, 'CREATED', { category: d.category, priority: prio });
    });
    await this.k.pub('support', { type: 'ticket.new', id: pid, category: d.category, sensitive: cat.sensitive });
    return { ok: true, id: pid };
  }
  async mine(u: AuthUser) {
    const r = (await sql<any>`SELECT public_id, category, subject, priority, status, created_at, updated_at FROM tickets WHERE user_id = ${u.id} ORDER BY updated_at DESC LIMIT 100`.execute(this.db)).rows;
    return { items: r.map((t: any) => ({ id: t.public_id, category: t.category, categoryName: TICKET_CATEGORIES[t.category]?.name, subject: t.subject, priority: t.priority, status: t.status, createdAt: t.created_at, updatedAt: t.updated_at })) };
  }
  async queue(u: AuthUser, q: { status?: string; mine?: string }) {
    if (!this.staff(u)) throw forbidden('NO_PERMISSION', 'Nincs ügyintézői jogosultságod.');
    const r = (await sql<any>`SELECT t.*, (SELECT count(*)::int FROM ticket_messages m WHERE m.ticket_id = t.id) AS msgs FROM tickets t
      WHERE ${q.status ? sql`t.status = ${q.status}` : sql`t.status NOT IN ('CLOSED')`} ${q.mine === '1' ? sql`AND t.assignee_id = ${u.id}` : sql``}
      ORDER BY CASE t.priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'NORMAL' THEN 2 ELSE 3 END, t.created_at LIMIT 300`.execute(this.db)).rows;
    const vis = r.filter((t: any) => this.canSee(u, t) === 'STAFF');
    const pm = await this.k.profiles([...vis.map((t: any) => t.user_id), ...vis.map((t: any) => t.assignee_id)]);
    return { items: vis.map((t: any) => ({ id: t.public_id, category: t.category, categoryName: TICKET_CATEGORIES[t.category]?.name, subject: t.subject, priority: t.priority, status: t.status, sensitive: t.sensitive,
      user: pm.get(t.user_id), assignee: t.assignee_id ? pm.get(t.assignee_id) : null, messages: t.msgs, createdAt: t.created_at, updatedAt: t.updated_at })) };
  }
  async detail(u: AuthUser, id: string) {
    const t = await this.get(id);
    const role = this.canSee(u, t);
    if (!role) throw notFound('TICKET_NOT_FOUND', 'Nincs ilyen ticket.');
    const msgs = (await sql<any>`SELECT id, author_id, content, internal, attachments, created_at FROM ticket_messages WHERE ticket_id = ${t.id} ${role === 'OWNER' && t.user_id === u.id && !this.k.can(u, 'support.handle') ? sql`AND internal = false` : role === 'OWNER' ? sql`AND internal = false` : sql``} ORDER BY id`.execute(this.db)).rows;
    const evs = (await sql<any>`SELECT kind, data, actor_id, created_at FROM ticket_events WHERE ticket_id = ${t.id} ORDER BY id`.execute(this.db)).rows;
    const pm = await this.k.profiles([t.user_id, t.assignee_id, ...msgs.map((m: any) => m.author_id), ...evs.map((e: any) => e.actor_id)]);
    if (role === 'STAFF') await this.k.modLog(u.id, 'ticket.view', 'ticket', t.public_id, { sensitive: t.sensitive });
    return { id: t.public_id, category: t.category, categoryName: TICKET_CATEGORIES[t.category]?.name, subject: t.subject, priority: t.priority, status: t.status, sensitive: role === 'STAFF' ? t.sensitive : undefined,
      user: pm.get(t.user_id), assignee: t.assignee_id ? pm.get(t.assignee_id) : null, reportedUser: role === 'STAFF' && t.reported_user_id ? (await this.k.profiles([t.reported_user_id])).get(t.reported_user_id) : undefined,
      createdAt: t.created_at, closedAt: t.closed_at, role,
      messages: msgs.map((m: any) => ({ id: String(m.id), author: pm.get(m.author_id), staff: m.author_id !== t.user_id, content: m.content, internal: m.internal, attachments: m.attachments, createdAt: m.created_at })),
      history: role === 'STAFF' ? evs.map((e: any) => ({ kind: e.kind, data: e.data, actor: pm.get(e.actor_id)?.name, at: e.created_at })) : evs.filter((e: any) => ['CREATED', 'STATUS'].includes(e.kind)).map((e: any) => ({ kind: e.kind, data: e.data, at: e.created_at })) };
  }
  async reply(u: AuthUser, id: string, d: { content: string; internal?: boolean; attachments?: string[] }) {
    const t = await this.get(id);
    const role = this.canSee(u, t);
    if (!role) throw notFound('TICKET_NOT_FOUND', 'Nincs ilyen ticket.');
    if (t.status === 'CLOSED') throw bad('CLOSED', 'Lezárt tickethez nem írhatsz.');
    if (d.internal && role !== 'STAFF') throw forbidden('NO_PERMISSION', 'Belső jegyzetet csak ügyintéző írhat.');
    const content = this.k.validText(d.content, 8000, 'Az üzenet').trim(); if (!content) throw bad('EMPTY', 'Üres üzenet.');
    const att = await this.files.attachable(u, d.attachments || []);
    await this.k.tx(async (tx) => {
      await tx.insertInto('ticket_messages').values({ ticket_id: t.id, author_id: u.id, content, internal: !!d.internal, attachments: JSON.stringify(att) }).execute();
      const set: any = { updated_at: new Date() };
      if (role === 'STAFF' && !d.internal) { if (!t.first_response_at) set.first_response_at = new Date(); if (t.status === 'OPEN') set.status = 'WAITING_USER'; }
      if (role === 'OWNER' && t.status === 'WAITING_USER') set.status = 'IN_PROGRESS';
      if (role === 'OWNER' && t.status === 'RESOLVED') set.status = 'IN_PROGRESS';
      await tx.updateTable('tickets').set(set).where('id', '=', t.id).execute();
    });
    if (role === 'STAFF' && !d.internal) await this.k.notify(t.user_id, { kind: 'TICKET_REPLY', title: `Válasz érkezett: ${t.subject}`, link: `#tamogatas?t=${t.public_id}` });
    else if (role === 'OWNER' && t.assignee_id) await this.k.notify(t.assignee_id, { kind: 'TICKET_REPLY', title: `Új üzenet: ${t.public_id}`, link: `#tamogatas?t=${t.public_id}` });
    return { ok: true };
  }
  async update(u: AuthUser, id: string, d: { status?: string; priority?: string; assignee?: string | null }) {
    const t = await this.get(id);
    const role = this.canSee(u, t);
    if (!role) throw notFound('TICKET_NOT_FOUND', 'Nincs ilyen ticket.');
    if (role === 'OWNER') { // a bejelentő csak lezárhatja / újranyithatja
      if (d.priority || d.assignee !== undefined || !['CLOSED', 'OPEN'].includes(d.status || '')) throw forbidden('NO_PERMISSION', 'Csak lezárhatod vagy újranyithatod a ticketet.');
    }
    const set: any = { updated_at: new Date() };
    await this.k.tx(async (tx) => {
      if (d.status && d.status !== t.status) { if (!['OPEN', 'IN_PROGRESS', 'WAITING_USER', 'RESOLVED', 'CLOSED'].includes(d.status)) throw bad('BAD_STATUS', 'Érvénytelen állapot.'); set.status = d.status; set.closed_at = ['RESOLVED', 'CLOSED'].includes(d.status) ? new Date() : null; await this.ev(tx, t.id, u.id, 'STATUS', { from: t.status, to: d.status }); }
      if (d.priority && d.priority !== t.priority) { if (!['LOW', 'NORMAL', 'HIGH', 'URGENT'].includes(d.priority)) throw bad('BAD_PRIORITY', 'Érvénytelen prioritás.'); set.priority = d.priority; await this.ev(tx, t.id, u.id, 'PRIORITY', { from: t.priority, to: d.priority }); }
      if (d.assignee !== undefined) {
        let aid: string | null = null;
        if (d.assignee) {
          const a = await tx.selectFrom('users').select(['id', 'role']).where((eb: any) => eb.or([eb(sql`id::text`, '=', d.assignee), eb('username_lower', '=', String(d.assignee).toLowerCase())])).executeTakeFirst();
          if (!a) throw notFound('USER_NOT_FOUND', 'Nincs ilyen munkatárs.');
          const au = { id: a.id, role: a.role, sid: '' } as AuthUser;
          if (this.canSee(au, { ...t, assignee_id: null }) !== 'STAFF') throw forbidden('ASSIGNEE_NO_ACCESS', 'Ez a munkatárs nem kezelheti ezt a ticketet (érzékeny kategória).');
          if (a.id === t.user_id) throw bad('SELF_ASSIGN', 'A bejelentő nem lehet az ügyintéző.');
          aid = a.id;
        }
        set.assignee_id = aid; await this.ev(tx, t.id, u.id, 'ASSIGN', { to: aid });
        if (aid && t.status === 'OPEN') set.status = 'IN_PROGRESS';
      }
      await tx.updateTable('tickets').set(set).where('id', '=', t.id).execute();
    });
    if (set.assignee_id) await this.k.notify(set.assignee_id, { kind: 'TICKET_ASSIGNED', title: `Neked kiosztott ticket: ${t.public_id}`, link: `#tamogatas?t=${t.public_id}` });
    if (set.status && role === 'STAFF') await this.k.notify(t.user_id, { kind: 'TICKET_STATUS', title: `Ticket állapota: ${set.status}`, body: t.subject, link: `#tamogatas?t=${t.public_id}` });
    return { ok: true };
  }
  async stats(u: AuthUser) {
    if (!this.k.can(u, 'support.handle')) throw forbidden('NO_PERMISSION', 'Nincs jogosultságod.');
    const r = (await sql<any>`SELECT count(*) FILTER (WHERE status NOT IN ('RESOLVED','CLOSED'))::int AS open, count(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS week,
        count(*) FILTER (WHERE status IN ('RESOLVED','CLOSED') AND closed_at > now() - interval '7 days')::int AS closed_week,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM first_response_at - created_at)) FILTER (WHERE first_response_at IS NOT NULL) AS median_first_response_sec,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM closed_at - created_at)) FILTER (WHERE closed_at IS NOT NULL) AS median_resolution_sec FROM tickets`.execute(this.db)).rows[0];
    const byCat = (await sql<any>`SELECT category, count(*)::int n FROM tickets WHERE status NOT IN ('RESOLVED','CLOSED') GROUP BY 1`.execute(this.db)).rows;
    const byAgent = (await sql<any>`SELECT assignee_id, count(*) FILTER (WHERE status NOT IN ('RESOLVED','CLOSED'))::int AS open, count(*) FILTER (WHERE status IN ('RESOLVED','CLOSED'))::int AS done FROM tickets WHERE assignee_id IS NOT NULL GROUP BY 1`.execute(this.db)).rows;
    const pm = await this.k.profiles(byAgent.map((a: any) => a.assignee_id));
    return { ...r, medianFirstResponseSec: r.median_first_response_sec ? Math.round(r.median_first_response_sec) : null, medianResolutionSec: r.median_resolution_sec ? Math.round(r.median_resolution_sec) : null,
      byCategory: byCat.map((c: any) => ({ category: c.category, name: TICKET_CATEGORIES[c.category]?.name, open: c.n })), byAgent: byAgent.map((a: any) => ({ agent: pm.get(a.assignee_id)?.name, open: a.open, done: a.done })) };
  }
}
