import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as webpush from 'web-push';
import { ConnectCore } from './core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, notFound } from '../common/errors';
import { config } from '../config/config';

/** A hozzájárulási szöveg – verziózott; a feliratkozáskor ez kerül rögzítésre. A kliens is ezt mutatja meg. */
export const PUSH_CONSENT_TEXT = 'v1: Hozzájárulok, hogy a NEMESIS értesítéseket küldjön erre az eszközre akkor is, ha az oldal nincs megnyitva (új privát üzenet, említés, barátkérelem, ticket- és interjúesemények). A hozzájárulás bármikor visszavonható a beállításokban vagy a böngészőben.';

/** Ismert böngészős push-szolgáltatók. Más címre a szerver NEM küld kérést (SSRF-védelem). */
const DEFAULT_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com', 'web.push.apple.com', '.push.apple.com', '.notify.windows.com', 'android.googleapis.com'];

/**
 * CORE 5.1 – Web push (VAPID, RFC 8030/8291/8292) kifejezett felhasználói hozzájárulással.
 * VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT (mailto: vagy https:) nélkül a push ki van kapcsolva (503 PUSH_UNAVAILABLE).
 * A push csak értesítést visz (cím, rövid szöveg, belső hivatkozás); privát üzenet tartalmát NEM.
 */
@Injectable()
export class PushService implements OnModuleInit {
  private log = new Logger('Push');
  readonly pub = process.env.VAPID_PUBLIC_KEY || '';
  private readonly priv = process.env.VAPID_PRIVATE_KEY || '';
  readonly subject = process.env.VAPID_SUBJECT || '';
  private hosts = (process.env.PUSH_ALLOWED_HOSTS ? process.env.PUSH_ALLOWED_HOSTS.split(',').map((x) => x.trim()).filter(Boolean) : DEFAULT_HOSTS);
  /** CSAK teszt/fejlesztés: helyi (https://127.0.0.1) push-végpont és saját teszt-CA a protokoll teszteléséhez. Élesben hatástalan. */
  private allowLocal = !config.isProd && process.env.PUSH_ALLOW_LOCAL_TEST === '1';
  private agent = this.allowLocal && process.env.PUSH_TEST_CA ? new (require('https').Agent)({ ca: require('fs').readFileSync(process.env.PUSH_TEST_CA) }) : undefined;
  constructor(private k: ConnectCore) {}
  get enabled() { return !!(this.pub && this.priv && this.subject); }

  onModuleInit() {
    if (this.enabled) webpush.setVapidDetails(this.subject, this.pub, this.priv);
    // minden alkalmazáson belüli értesítés után push is megy (ha a felhasználó hozzájárult)
    this.k.afterNotify.push((userId, n) => this.sendToUser(userId, n).catch((e) => this.log.warn(e.message)));
    this.k.pushOnly.push((userId, n) => this.sendToUser(userId, n).catch((e) => this.log.warn(e.message)));
  }

  allowedEndpoint(endpoint: string) {
    let u: URL; try { u = new URL(endpoint); } catch { return false; }
    if (this.allowLocal && u.protocol === 'https:' && u.hostname === '127.0.0.1') return true;
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
    return this.hosts.some((h) => (h.startsWith('.') ? u.hostname.endsWith(h) : u.hostname === h));
  }

  info() { return { available: this.enabled, publicKey: this.enabled ? this.pub : null, consentText: PUSH_CONSENT_TEXT }; }

  async subscribe(u: AuthUser, d: { subscription: { endpoint: string; keys: { p256dh: string; auth: string } }; consent: boolean; consentText: string; userAgent?: string }) {
    if (!this.enabled) throw conflict('PUSH_UNAVAILABLE', 'A push értesítés nincs beállítva ezen a szerveren.');
    if (d.consent !== true || d.consentText !== PUSH_CONSENT_TEXT) throw bad('CONSENT_REQUIRED', 'A push értesítéshez kifejezett hozzájárulás kell (az aktuális hozzájárulási szöveggel).');
    const s = d.subscription || ({} as any);
    if (!s.endpoint || !this.allowedEndpoint(s.endpoint)) throw bad('PUSH_ENDPOINT', 'Ismeretlen vagy nem biztonságos push-szolgáltató.');
    if (!/^[A-Za-z0-9_-]{80,100}$/.test(s.keys?.p256dh || '') || !/^[A-Za-z0-9_-]{16,32}$/.test(s.keys?.auth || '')) throw bad('PUSH_KEYS', 'Érvénytelen feliratkozási kulcsok.');
    const n = await this.db.selectFrom('push_subscriptions').select(({ fn }: any) => fn.countAll().as('n')).where('user_id', '=', u.id).where('revoked_at', 'is', null).executeTakeFirst();
    if (Number(n?.n || 0) >= 10) throw bad('TOO_MANY_DEVICES', 'Legfeljebb 10 eszközön kérhetsz push értesítést.');
    await this.db.insertInto('push_subscriptions').values({ user_id: u.id, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth, user_agent: String(d.userAgent || '').slice(0, 200), consent_at: new Date(), consent_text: PUSH_CONSENT_TEXT })
      .onConflict((oc: any) => oc.column('endpoint').doUpdateSet({ user_id: u.id, p256dh: s.keys.p256dh, auth: s.keys.auth, consent_at: new Date(), consent_text: PUSH_CONSENT_TEXT, revoked_at: null, failures: 0 })).execute();
    await this.k.modLog(u.id, 'PUSH_CONSENT_GIVEN', 'USER', u.id, { device: String(d.userAgent || '').slice(0, 80) });
    return { ok: true };
  }
  async unsubscribe(u: AuthUser, endpoint?: string) {
    let q = this.db.updateTable('push_subscriptions').set({ revoked_at: new Date() }).where('user_id', '=', u.id).where('revoked_at', 'is', null);
    if (endpoint) q = q.where('endpoint', '=', endpoint);
    const r = await q.executeTakeFirst();
    await this.k.modLog(u.id, 'PUSH_CONSENT_REVOKED', 'USER', u.id, { all: !endpoint });
    return { ok: true, revoked: Number(r.numUpdatedRows || 0) };
  }
  async mine(u: AuthUser) {
    const r = await this.db.selectFrom('push_subscriptions').select(['id', 'user_agent', 'consent_at', 'last_ok_at', 'failures']).where('user_id', '=', u.id).where('revoked_at', 'is', null).orderBy('id', 'desc').execute();
    return { available: this.enabled, devices: r.map((x: any) => ({ id: String(x.id), device: x.user_agent, consentAt: x.consent_at, lastDeliveredAt: x.last_ok_at, failures: x.failures })) };
  }
  async test(u: AuthUser) {
    const n = await this.sendToUser(u.id, { kind: 'PUSH_TEST', title: 'NEMESIS – teszt értesítés', body: 'A push értesítés működik ezen az eszközön.', link: '#kozosseg' }, true);
    if (!n.devices) throw notFound('NO_DEVICE', 'Ezen a fiókon nincs push-feliratkozás.');
    return n;
  }

  private get db() { return this.k.db; }
  /** Értesítés küldése a felhasználó összes hozzájárult eszközére. A felhasználó értesítési beállításait tiszteletben tartja. */
  async sendToUser(userId: string, n: { kind: string; title: string; body?: string; link?: string }, force = false) {
    if (!this.enabled) return { devices: 0, sent: 0 };
    if (!force) {
      const p = await this.db.selectFrom('user_profiles').select(['notify']).where('user_id', '=', userId).executeTakeFirst();
      const pref = p?.notify || {};
      if (pref.push === false) return { devices: 0, sent: 0 };
      const map: Record<string, string> = { DM: 'dm', MENTION: 'mentions', FRIEND_REQUEST: 'friends', FRIEND_ACCEPTED: 'friends', TICKET_REPLY: 'tickets', TICKET_STATUS: 'tickets', TICKET_ASSIGNED: 'tickets', EVENT: 'events' };
      if (map[n.kind] && pref[map[n.kind]] === false) return { devices: 0, sent: 0 };
    }
    const subs = await this.db.selectFrom('push_subscriptions').selectAll().where('user_id', '=', userId).where('revoked_at', 'is', null).execute();
    let sent = 0;
    const payload = JSON.stringify({ title: n.title.slice(0, 120), body: (n.body || '').slice(0, 200), link: (n.link || '').startsWith('#') ? n.link : '#', tag: n.kind });
    for (const s of subs) {
      if (!this.allowedEndpoint(s.endpoint)) { await this.db.updateTable('push_subscriptions').set({ revoked_at: new Date() }).where('id', '=', s.id).execute(); continue; }
      try {
        const r = await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: 'normal', timeout: 8000, ...(this.agent ? { agent: this.agent } : {}) } as any);
        sent++;
        await this.db.updateTable('push_subscriptions').set({ last_ok_at: new Date(), failures: 0 }).where('id', '=', s.id).execute();
        await this.db.insertInto('push_deliveries').values({ sub_id: s.id, status: 'SENT', http_status: r.statusCode }).execute();
      } catch (e: any) {
        const code = Number(e?.statusCode || 0);
        const gone = code === 404 || code === 410;
        await this.db.updateTable('push_subscriptions').set({ failures: Number(s.failures) + 1, ...(gone || Number(s.failures) + 1 >= 10 ? { revoked_at: new Date() } : {}) }).where('id', '=', s.id).execute();
        await this.db.insertInto('push_deliveries').values({ sub_id: s.id, status: gone ? 'GONE' : 'FAILED', http_status: code || null }).execute();
      }
    }
    return { devices: subs.length, sent };
  }
}
