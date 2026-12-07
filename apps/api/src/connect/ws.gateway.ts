import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { WebSocketServer, WebSocket } from 'ws';
import { sql } from 'kysely';
import Redis from 'ioredis';
import { ConnectCore, CX } from './core';
import { ChatService } from './chat.service';
import { config } from '../config/config';
import { AuthUser } from '../common/auth.decorators';

interface Conn { ws: WebSocket; user: AuthUser | null; subs: Set<string>; alive: boolean; msgs: number; win: number; ip: string }

/**
 * NEMESIS Connect valós idejű kapcsolat – WebSocket a /api/ws útvonalon.
 *  - Hitelesítés: az ELSŐ üzenet {t:'auth', token} (a hozzáférési token nem kerül URL-be / naplóba); 5 mp-en belül kötelező.
 *  - Origin-ellenőrzés: csak a WEB_ORIGIN (fejlesztésben localhost is).
 *  - Minden feliratkozás és MINDEN kézbesítés előtt csatorna-jogosultság ellenőrzés (gyorsítótárazva, tagság-változáskor azonnal érvénytelenítve).
 *  - Több API-worker: Redis pub/sub („cx:*”) – bármely workerben keletkező esemény minden workerhez eljut.
 *  - Munkamenet visszavonása / kitiltás: a kapcsolat 30 mp-en belül (azonnali jelzésnél azonnal) bezárul.
 *  - Újracsatlakozás: {t:'resume', since:{csatorna: utolsóId}} – a kimaradt üzeneteket az adatbázisból kapja (nincs vesztés; a sorrend az id).
 */

// CORE 12.1: a WebSocket-kapcsolat kliens-IP-je ugyanazzal a megbízható-proxy szabállyal, mint a HTTP-kéréseké (TRUST_PROXY)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const proxyaddr = require('proxy-addr');
let trustFn: any = null;
function wsClientIp(req: any): string {
  if (!trustFn) { const v = String(config.trustProxy).trim(); trustFn = v === '' || v === 'false' ? () => false : /^\d+$/.test(v) ? ((_a: string, i: number) => i < Number(v)) : proxyaddr.compile(v.split(',').map((x) => x.trim()).filter(Boolean)); }
  try { return String(proxyaddr(req, trustFn) || ''); } catch { return String(req.socket?.remoteAddress || ''); }
}

@Injectable()
export class CxGateway implements OnApplicationBootstrap, OnModuleDestroy {
  private log = new Logger('Connect-WS');
  private wss!: WebSocketServer;
  private sub!: Redis;
  private conns = new Set<Conn>();
  private timer: any;
  constructor(private host: HttpAdapterHost, private jwt: JwtService, private k: ConnectCore, private chat: ChatService) {}

  get count() { return this.conns.size; }
  onApplicationBootstrap() {
    // CORE 5.1: NEMESIS_ROLE=api esetén ez a folyamat NEM fogad WebSocketet (a gazdasági kérések dedikált workerei);
    // a valós idejű forgalmat a NEMESIS_ROLE=ws workerek viszik külön porton (WS_PORT), alacsonyabb prioritással.
    if (process.env.NEMESIS_ROLE === 'api') return;
    const server = this.host.httpAdapter.getHttpServer();
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
    server.on('upgrade', (req: any, socket: any, head: any) => {
      const url = String(req.url || '').split('?')[0];
      if (url !== '/api/ws') return; // más útvonal: nem a mi dolgunk
      const origin = String(req.headers.origin || '');
      const okOrigin = !origin || origin === config.webOrigin || (!config.isProd && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
      if (!okOrigin) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); return socket.destroy(); }
      this.wss.handleUpgrade(req, socket, head, (ws) => this.onConn(ws, req));
    });
    this.sub = this.k.redis.client.duplicate();
    this.sub.psubscribe(CX + '*').catch((e) => this.log.error(e.message));
    this.sub.on('pmessage', (_p: string, ch: string, msg: string) => this.route(ch.slice(CX.length), msg).catch((e) => this.log.warn(e.message)));
    this.timer = setInterval(() => this.heartbeat().catch(() => null), 25000);
  }
  async onModuleDestroy() { if (this.timer) clearInterval(this.timer); for (const c of this.conns) c.ws.terminate(); this.wss?.close(); this.sub?.disconnect(); }

  private send(c: Conn, m: any) { if (c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(m)); }
  private onConn(ws: WebSocket, req: any) {
    const c: Conn = { ws, user: null, subs: new Set(), alive: true, msgs: 0, win: Date.now(), ip: wsClientIp(req) };
    this.conns.add(c);
    const authTimer = setTimeout(() => { if (!c.user) ws.close(4401, 'auth timeout'); }, 5000);
    ws.on('pong', () => { c.alive = true; });
    ws.on('close', () => { clearTimeout(authTimer); this.conns.delete(c); if (c.user) this.presenceChanged(c.user.id).catch(() => null); });
    ws.on('error', () => null);
    ws.on('message', (raw) => {
      // üzenetkorlát kapcsolatonként: 30 / 10 mp (túllépéskor bontás)
      if (Date.now() - c.win > 10000) { c.win = Date.now(); c.msgs = 0; }
      if (++c.msgs > 30) return ws.close(4429, 'rate limit');
      let m: any; try { m = JSON.parse(raw.toString()); } catch { return this.send(c, { t: 'error', code: 'BAD_JSON' }); }
      this.handle(c, m).catch((e: any) => this.send(c, { t: 'error', code: e?.response?.code || 'ERROR', message: e?.response?.message || 'Hiba történt.', ref: m?.ref }));
    });
  }
  private async session(token: string): Promise<AuthUser | null> {
    let p: any; try { p = await this.jwt.verifyAsync(token); } catch { return null; }
    const s = await this.k.db.selectFrom('sessions').innerJoin('users', 'users.id', 'sessions.user_id').select(['sessions.revoked_at', 'sessions.expires_at', 'users.role']).where('sessions.id', '=', p.sid).executeTakeFirst();
    if (!s || s.revoked_at || new Date(s.expires_at) < new Date()) return null;
    const ban = await this.k.db.selectFrom('bans').select('id').where('user_id', '=', p.sub).where('lifted_at', 'is', null).where((eb: any) => eb.or([eb('expires_at', 'is', null), eb('expires_at', '>', new Date())])).executeTakeFirst();
    if (ban) return null;
    return { id: p.sub, role: s.role, sid: p.sid };
  }
  private async handle(c: Conn, m: any) {
    if (m.t === 'auth') {
      if (c.user) return;
      const u = await this.session(String(m.token || ''));
      if (!u || !this.k.can(u, 'connect.use')) { this.send(c, { t: 'auth.fail' }); return c.ws.close(4401, 'unauthorized'); }
      const mine = [...this.conns].filter((x) => x.user?.id === u.id).length;
      if (mine >= 10) { this.send(c, { t: 'auth.fail', code: 'TOO_MANY_CONNECTIONS' }); return c.ws.close(4429, 'too many connections'); }
      c.user = u;
      await this.presenceChanged(u.id, true);
      return this.send(c, { t: 'ready', userId: u.id, server: process.pid });
    }
    if (!c.user) return c.ws.close(4401, 'unauthorized');
    const u = c.user;
    switch (m.t) {
      case 'ping': return this.send(c, { t: 'pong', ref: m.ref });
      case 'sub': {
        const ok: string[] = [], denied: string[] = [];
        for (const id of (Array.isArray(m.channels) ? m.channels : []).slice(0, 300)) {
          try { const ch = await this.k.channel(String(id)); if ((await this.k.access(u, ch)).read) { c.subs.add(ch.id); ok.push(ch.public_id); } else denied.push(String(id)); } catch { denied.push(String(id)); }
        }
        return this.send(c, { t: 'subscribed', channels: ok, denied, ref: m.ref });
      }
      case 'unsub': { for (const id of m.channels || []) { try { c.subs.delete((await this.k.channel(String(id))).id); } catch { /* */ } } return; }
      case 'resume': {
        for (const [id, last] of Object.entries(m.since || {}).slice(0, 100)) {
          try {
            const ch = await this.k.channel(id);
            if (!(await this.k.access(u, ch)).read) { this.send(c, { t: 'access.revoked', channelId: id }); continue; }
            c.subs.add(ch.id);
            const rows = (await sql<any>`SELECT * FROM messages WHERE channel_id = ${ch.id} AND id > ${String(Number(last) || 0)}::bigint ORDER BY id ASC LIMIT 201`.execute(this.k.db)).rows;
            this.send(c, { t: 'resume', channelId: ch.public_id, messages: await this.chat.views(ch, rows.slice(0, 200), u), more: rows.length > 200 });
          } catch { this.send(c, { t: 'access.revoked', channelId: id }); }
        }
        return;
      }
      case 'typing': return this.chat.typing(u, String(m.channel));
      case 'send': {
        try { const r = await this.chat.send(u, String(m.channel), { clientMsgId: m.clientMsgId, content: m.content, replyTo: m.replyTo, attachments: m.attachments }); return this.send(c, { t: 'ack', clientMsgId: m.clientMsgId, replayed: r.replayed, message: r.message }); }
        catch (e: any) { return this.send(c, { t: 'nack', clientMsgId: m.clientMsgId, code: e?.response?.code || 'ERROR', message: e?.response?.message || 'Az üzenet nem ment el.' }); }
      }
      default: return this.send(c, { t: 'error', code: 'UNKNOWN_TYPE' });
    }
  }

  /** Redis-ből érkező esemény szétosztása a helyi kapcsolatokra – kézbesítés előtt jogosultság-ellenőrzéssel. */
  private async route(topic: string, raw: string) {
    const ev = JSON.parse(raw);
    if (topic === 'acl') {
      this.k.invalidate(ev.userId);
      for (const c of this.conns) if (c.user && (!ev.userId || c.user.id === ev.userId)) await this.recheck(c);
      return;
    }
    if (topic === 'sess') {
      for (const c of this.conns) if (c.user && (c.user.sid === ev.sid || (ev.userId && c.user.id === ev.userId))) { this.send(c, { t: 'session.revoked' }); c.ws.close(4401, 'session revoked'); }
      return;
    }
    if (topic.startsWith('u:')) { const uid = topic.slice(2); for (const c of this.conns) if (c.user?.id === uid) this.send(c, { t: 'event', ...ev }); return; }
    if (topic.startsWith('ch:')) {
      // CORE 5.1 optimalizálás: kapcsolatok helyett felhasználónként egyszer ellenőrzünk jogosultságot,
      // és a kimenő JSON-t eseményenként legfeljebb kétszer szerializáljuk (szerző / többiek) – nem kapcsolatonként.
      const chId = topic.slice(3);
      const targets = new Map<string, Conn[]>();
      for (const c of this.conns) {
        if (!c.user || !c.subs.has(chId) || c.ws.readyState !== WebSocket.OPEN) continue;
        if (ev.exceptUser && ev.exceptUser === c.user.id) continue;
        const a = targets.get(c.user.id); if (a) a.push(c); else targets.set(c.user.id, [c]);
      }
      if (!targets.size) return;
      const ch = await this.k.channel(chId);
      const base = { ...ev, exceptUser: undefined, authorUserId: undefined };
      let plain: string | null = null, mine: string | null = null, revoked: string | null = null;
      for (const [, cs] of targets) {
        const a = await this.k.access(cs[0].user!, ch);
        if (!a.read) { revoked = revoked || JSON.stringify({ t: 'access.revoked', channelId: ch.public_id }); for (const c of cs) { c.subs.delete(chId); c.ws.send(revoked); } continue; }
        const isMine = ev.type === 'message.new' && ev.authorUserId && ev.authorUserId === cs[0].user!.id;
        const out = isMine ? (mine = mine || JSON.stringify({ t: 'event', ...base, message: { ...ev.message, mine: true } })) : (plain = plain || JSON.stringify({ t: 'event', ...base }));
        for (const c of cs) c.ws.send(out);
      }
    }
  }
  private async recheck(c: Conn) {
    for (const id of [...c.subs]) {
      const ch = await this.k.channel(id).catch(() => null);
      if (!ch || !(await this.k.access(c.user!, ch, { fresh: true })).read) { c.subs.delete(id); this.send(c, { t: 'access.revoked', channelId: ch?.public_id || id }); }
    }
  }
  /** Szívverés: halott kapcsolatok bontása, munkamenetek újraellenőrzése, jelenlét és worker-statisztika frissítése. */
  private async heartbeat() {
    const now = Date.now();
    for (const c of this.conns) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false; try { c.ws.ping(); } catch { /* */ }
    }
    const users = new Map<string, Conn[]>();
    for (const c of this.conns) if (c.user) users.set(c.user.id, [...(users.get(c.user.id) || []), c]);
    if (users.size) {
      const sids = [...new Set([...this.conns].filter((c) => c.user).map((c) => c.user!.sid))];
      const dead = new Set((await sql<any>`SELECT s.id FROM sessions s WHERE s.id = ANY(${sids}::uuid[]) AND (s.revoked_at IS NOT NULL OR s.expires_at < now())
        UNION SELECT s.id FROM sessions s JOIN bans b ON b.user_id = s.user_id AND b.lifted_at IS NULL AND (b.expires_at IS NULL OR b.expires_at > now()) WHERE s.id = ANY(${sids}::uuid[])`.execute(this.k.db)).rows.map((x: any) => x.id));
      for (const c of this.conns) if (c.user && dead.has(c.user.sid)) { this.send(c, { t: 'session.revoked' }); c.ws.close(4401, 'session revoked'); }
      const pipe = this.k.redis.client.pipeline();
      for (const uid of users.keys()) pipe.zadd('cx:online', now, uid);
      await pipe.exec();
    }
    await this.k.redis.client.set(`cx:ws:${process.pid}`, String(this.conns.size), 'EX', 60);
    await this.k.redis.client.zremrangebyscore('cx:online', 0, now - 120000);
  }
  /** Jelenlét: barátok értesítése (láthatatlan módban és ha a láthatóság ki van kapcsolva: nem). */
  private async presenceChanged(userId: string, online?: boolean) {
    const still = [...this.conns].some((c) => c.user?.id === userId);
    if (online) await this.k.redis.client.zadd('cx:online', Date.now(), userId);
    else if (!still) { /* más workeren még lehet kapcsolat – a zset a szívverésnél frissül */ }
    const p = await this.k.db.selectFrom('user_profiles').select(['status_mode', 'privacy']).where('user_id', '=', userId).executeTakeFirst();
    if (p && (p.status_mode === 'INVISIBLE' || p.privacy?.showOnline === false)) return;
    const fr = (await sql<any>`SELECT CASE WHEN requester_id = ${userId} THEN addressee_id ELSE requester_id END AS id FROM friendships WHERE status = 'ACCEPTED' AND (requester_id = ${userId} OR addressee_id = ${userId})`.execute(this.k.db)).rows;
    for (const f of fr) await this.k.pub(`u:${f.id}`, { type: 'presence', userId, status: online || still ? (p?.status_mode === 'BUSY' ? 'BUSY' : 'ONLINE') : 'OFFLINE' });
  }
}
