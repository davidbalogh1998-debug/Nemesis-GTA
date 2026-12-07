import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import { DbService } from '../db/db.service';
import { RedisService } from '../db/redis.service';
import { MailService } from '../mail/mail.service';
import { AuditService } from '../common/audit.service';
import { config } from '../config/config';
import { bad, conflict, forbidden, tooMany, unauthorized } from '../common/errors';
import { sha256, token } from '../common/util';
import { permissionsOf } from '../common/roles';

authenticator.options = { window: 1 };
const MIN_AGE = 16;
const DUMMY_HASH = argon2.hash('nemesis-dummy-password', { type: argon2.argon2id });

export interface Ctx { ip: string; ua?: string; }

@Injectable()
export class AuthService {
  constructor(private dbs: DbService, private jwt: JwtService, private mail: MailService, private audit: AuditService, private redis: RedisService) {}
  private get db() { return this.dbs.db; }

  private async limit(key: string, n: number, sec: number) { if (!(await this.redis.hit(key, n, sec))) throw tooMany(); }

  /**
   * CORE 12.1: TOTP-kód ellenőrzése visszajátszás ellen. Egy érvényes kódot (az ablakon belül) fiókonként csak egyszer fogadunk el –
   * egy elfogott / vállon át leolvasott kód így nem használható fel újra. Ez független a RATE_LIMIT kapcsolótól.
   */
  private async totpOk(uid: string, secret: string | null, code: string) {
    if (!secret || !/^\d{6}$/.test(code) || !authenticator.check(code, secret)) return false;
    const fresh = await this.redis.client.set(`totp:used:${uid}:${code}`, '1', 'EX', 120, 'NX');
    if (!fresh) { await this.audit.log('auth.totp_replay_blocked', { actor: uid }); return false; }
    return true;
  }

  async register(d: { email: string; username: string; password: string; birthYear: number; acceptRules: boolean }, c: Ctx) {
    await this.limit(`reg:${c.ip}`, 5, 3600);
    if (!d.acceptRules) throw bad('RULES_NOT_ACCEPTED', 'A szabályzatot el kell fogadni.');
    if (new Date().getFullYear() - d.birthYear < MIN_AGE) throw bad('TOO_YOUNG', `A regisztráció ${MIN_AGE} éves kortól lehetséges.`);
    const exists = await this.db.selectFrom('users').select(['email_lower', 'username_lower'])
      .where((eb) => eb.or([eb('email_lower', '=', d.email.toLowerCase()), eb('username_lower', '=', d.username.toLowerCase())])).executeTakeFirst();
    if (exists) throw conflict('ALREADY_EXISTS', exists.email_lower === d.email.toLowerCase() ? 'Ezzel az e-mail-címmel már van fiók.' : 'Ez a felhasználónév foglalt.');
    const hash = await argon2.hash(d.password, { type: argon2.argon2id });
    const u = await this.db.insertInto('users').values({ email: d.email.trim(), username: d.username.trim(), password_hash: hash, birth_year: d.birthYear }).returning(['id', 'email']).executeTakeFirstOrThrow();
    await this.sendVerification(u.id, u.email);
    await this.audit.log('user.register', { actor: u.id, targetType: 'user', targetId: u.id, ip: c.ip });
    return { ok: true, message: 'Sikeres regisztráció! Erősítsd meg az e-mail-címedet a kiküldött levélben.' };
  }

  private async issueToken(userId: string, purpose: 'EMAIL_VERIFY' | 'PASSWORD_RESET' | 'MFA_LOGIN', ttlMin: number) {
    const t = token(32);
    await this.db.insertInto('user_tokens').values({ user_id: userId, purpose, token_hash: sha256(t), expires_at: new Date(Date.now() + ttlMin * 60000) }).execute();
    return t;
  }
  private async consumeToken(t: string, purpose: string) {
    const row = await this.db.updateTable('user_tokens').set({ used_at: new Date() })
      .where('token_hash', '=', sha256(t)).where('purpose', '=', purpose as any).where('used_at', 'is', null).where('expires_at', '>', new Date())
      .returning(['user_id']).executeTakeFirst();
    if (!row) throw bad('TOKEN_INVALID', 'A link érvénytelen vagy lejárt.');
    return row.user_id;
  }

  async sendVerification(userId: string, email: string) {
    const t = await this.issueToken(userId, 'EMAIL_VERIFY', 60 * 24);
    await this.mail.send(email, 'NEMESIS RP – e-mail-cím megerősítése',
      `Üdv a NEMESIS RP-n!\n\nA fiókod aktiválásához nyisd meg ezt a linket (24 óráig érvényes):\n${config.publicUrl}/#verify=${t}\n\nHa nem te regisztráltál, hagyd figyelmen kívül ezt a levelet.`);
  }
  async resendVerification(email: string, c: Ctx) {
    await this.limit(`resend:${c.ip}`, 5, 3600);
    const u = await this.db.selectFrom('users').select(['id', 'email', 'email_verified_at']).where('email_lower', '=', email.toLowerCase()).executeTakeFirst();
    if (u && !u.email_verified_at) await this.sendVerification(u.id, u.email);
    return { ok: true, message: 'Ha a cím regisztrálva van és még nincs megerősítve, új levelet küldtünk.' };
  }
  async verifyEmail(t: string) {
    const uid = await this.consumeToken(t, 'EMAIL_VERIFY');
    await this.db.updateTable('users').set({ email_verified_at: new Date(), updated_at: new Date() }).where('id', '=', uid).execute();
    await this.audit.log('user.email_verified', { actor: uid, targetType: 'user', targetId: uid });
    return { ok: true, message: 'Az e-mail-címed megerősítve. Most már bejelentkezhetsz.' };
  }

  private async activeBan(userId: string) {
    return this.db.selectFrom('bans').select(['reason', 'expires_at']).where('user_id', '=', userId).where('lifted_at', 'is', null)
      .where((eb) => eb.or([eb('expires_at', 'is', null), eb('expires_at', '>', new Date())])).orderBy('created_at', 'desc').executeTakeFirst();
  }

  async login(d: { login: string; password: string }, c: Ctx) {
    await this.limit(`login:ip:${c.ip}`, 20, 600);
    await this.limit(`login:acc:${d.login.toLowerCase()}`, 8, 600);
    const l = d.login.toLowerCase();
    const u = await this.db.selectFrom('users').selectAll().where((eb) => eb.or([eb('email_lower', '=', l), eb('username_lower', '=', l)])).executeTakeFirst();
    // időzítéses támadás ellen hamis hash ellenőrzés
    // időzítéses felhasználó-felderítés ellen nem létező fióknál is lefut egy hash-ellenőrzés
    const ok = u ? await argon2.verify(u.password_hash, d.password) : (await argon2.verify(await DUMMY_HASH, d.password), false);
    if (!u || !ok) {
      await this.audit.log('auth.login_failed', { targetType: 'login', targetId: d.login.slice(0, 64), ip: c.ip });
      throw unauthorized('BAD_CREDENTIALS', 'Hibás felhasználónév vagy jelszó.');
    }
    if (config.blockDevPassword && d.password === config.devOwnerPassword) {
      await this.audit.log('security.default_password_blocked', { actor: u.id, ip: c.ip });
      throw forbidden('DEFAULT_PASSWORD_BLOCKED', 'Ez a fejlesztői alapjelszó éles környezetben nem használható. Állíts be új jelszót az elfelejtett jelszó funkcióval.');
    }
    if (!u.email_verified_at) throw forbidden('EMAIL_NOT_VERIFIED', 'Előbb erősítsd meg az e-mail-címedet.');
    const ban = await this.activeBan(u.id);
    if (ban) throw forbidden('BANNED', ban.expires_at ? `Ki vagy tiltva eddig: ${new Date(ban.expires_at).toLocaleString('hu-HU')}. Indok: ${ban.reason}` : `Véglegesen ki vagy tiltva. Indok: ${ban.reason}`);
    if (u.totp_enabled) {
      const mfaToken = await this.issueToken(u.id, 'MFA_LOGIN', 5);
      return { mfaRequired: true, mfaToken };
    }
    return this.createSession(u.id, c);
  }

  async loginMfa(d: { mfaToken: string; code: string }, c: Ctx) {
    await this.limit(`mfa:${c.ip}`, 10, 600);
    const row = await this.db.selectFrom('user_tokens').innerJoin('users', 'users.id', 'user_tokens.user_id')
      .select(['user_tokens.id as tid', 'users.id', 'users.totp_secret']).where('token_hash', '=', sha256(d.mfaToken))
      .where('purpose', '=', 'MFA_LOGIN').where('used_at', 'is', null).where('expires_at', '>', new Date()).executeTakeFirst();
    if (!row) throw unauthorized('MFA_EXPIRED', 'A belépési folyamat lejárt, kezdd újra.');
    // CORE 12.1: fiókonkénti próbálkozási korlát is (az IP-alapú önmagában több címről megkerülhető)
    await this.limit(`mfa:u:${row.id}`, 10, 600);
    const valid = (await this.totpOk(row.id, row.totp_secret, d.code)) || (await this.useRecoveryCode(row.id, d.code));
    if (!valid) throw unauthorized('MFA_INVALID', 'Hibás hitelesítő kód.');
    await this.db.updateTable('user_tokens').set({ used_at: new Date() }).where('id', '=', row.tid).execute();
    return this.createSession(row.id, c);
  }

  private async useRecoveryCode(userId: string, code: string) {
    const r = await this.db.updateTable('recovery_codes').set({ used_at: new Date() })
      .where('user_id', '=', userId).where('code_hash', '=', sha256(code.trim().toUpperCase())).where('used_at', 'is', null).returning('id').executeTakeFirst();
    return !!r;
  }

  async createSession(userId: string, c: Ctx) {
    const refresh = token(48);
    const s = await this.db.insertInto('sessions').values({
      user_id: userId, refresh_hash: sha256(refresh), user_agent: (c.ua || '').slice(0, 300), ip: c.ip,
      expires_at: new Date(Date.now() + config.refreshTtlDays * 86400000),
    }).returning(['id']).executeTakeFirstOrThrow();
    const u = await this.db.updateTable('users').set({ last_login_at: new Date() }).where('id', '=', userId).returning(['id', 'role']).executeTakeFirstOrThrow();
    await this.audit.log('auth.login', { actor: userId, targetType: 'session', targetId: s.id, ip: c.ip });
    return { accessToken: await this.sign(u.id, u.role, s.id), refreshToken: refresh, expiresIn: config.accessTtlSec };
  }
  private sign(uid: string, role: string, sid: string) { return this.jwt.signAsync({ sub: uid, role, sid }, { expiresIn: config.accessTtlSec }); }

  /** Refresh-token rotáció újrahasználat-észleléssel: egy ellopott, már lecserélt token minden munkamenetet megszüntet. */
  async refresh(rt: string | undefined, c: Ctx) {
    if (!rt) throw unauthorized('NO_REFRESH', 'Jelentkezz be újra.');
    const h = sha256(rt);
    const s = await this.db.selectFrom('sessions').innerJoin('users', 'users.id', 'sessions.user_id')
      .select(['sessions.id', 'sessions.user_id', 'sessions.revoked_at', 'sessions.expires_at', 'users.role']).where('refresh_hash', '=', h).executeTakeFirst();
    if (!s) {
      const reused = await this.db.selectFrom('session_refresh_history').select(['user_id']).where('hash', '=', h).executeTakeFirst();
      if (reused) {
        await this.revokeAll(reused.user_id, 'REFRESH_REUSE');
        await this.audit.log('auth.refresh_reuse_detected', { actor: reused.user_id, ip: c.ip });
      }
      throw unauthorized('REFRESH_INVALID', 'A munkamenet megszűnt, jelentkezz be újra.');
    }
    if (s.revoked_at || new Date(s.expires_at) < new Date()) throw unauthorized('REFRESH_INVALID', 'A munkamenet megszűnt, jelentkezz be újra.');
    const ban = await this.activeBan(s.user_id);
    if (ban) { await this.revokeAll(s.user_id, 'BANNED'); throw forbidden('BANNED', 'A fiókod ki van tiltva.'); }
    const next = token(48);
    await this.dbs.tx(async (t) => {
      await t.updateTable('sessions').set({ prev_refresh_hash: h, refresh_hash: sha256(next), last_used_at: new Date(), ip: c.ip }).where('id', '=', s.id).execute();
      await t.insertInto('session_refresh_history').values({ hash: h, session_id: s.id, user_id: s.user_id }).execute();
    });
    return { accessToken: await this.sign(s.user_id, s.role, s.id), refreshToken: next, expiresIn: config.accessTtlSec };
  }

  async logout(sid: string) { await this.revokeSession(sid, 'LOGOUT'); return { ok: true }; }
  async revokeSession(sid: string, reason: string, userId?: string) {
    let q = this.db.updateTable('sessions').set({ revoked_at: new Date(), revoke_reason: reason }).where('id', '=', sid).where('revoked_at', 'is', null);
    if (userId) q = q.where('user_id', '=', userId);
    // CORE 12.1: csak akkor bontunk kapcsolatot / ürítünk gyorsítótárat, ha a munkamenet tényleg ehhez a felhasználóhoz tartozott
    // (korábban egy idegen munkamenet-azonosítóval mások WebSocket-kapcsolata is bontható volt)
    const r = await q.executeTakeFirst();
    if (!Number(r.numUpdatedRows)) return false;
    await this.redis.client.del(`sess:${sid}`);
    await this.redis.client.publish('cx:sess', JSON.stringify({ sid })); // NEMESIS Connect: nyitott WebSocket-kapcsolatok azonnali bontása
    return true;
  }
  async revokeAll(userId: string, reason: string, exceptSid?: string) {
    let q = this.db.updateTable('sessions').set({ revoked_at: new Date(), revoke_reason: reason }).where('user_id', '=', userId).where('revoked_at', 'is', null);
    if (exceptSid) q = q.where('id', '!=', exceptSid);
    const rows = await q.returning('id').execute();
    if (rows.length) await this.redis.client.del(...rows.map((r) => `sess:${r.id}`));
    for (const r of rows) await this.redis.client.publish('cx:sess', JSON.stringify({ sid: r.id }));
  }
  sessions(userId: string, current: string) {
    return this.db.selectFrom('sessions').select(['id', 'user_agent', 'ip', 'created_at', 'last_used_at', 'expires_at'])
      .where('user_id', '=', userId).where('revoked_at', 'is', null).where('expires_at', '>', new Date()).orderBy('last_used_at', 'desc').execute()
      .then((r) => r.map((s) => ({ ...s, current: s.id === current })));
  }

  async forgotPassword(email: string, c: Ctx) {
    await this.limit(`forgot:${c.ip}`, 5, 3600);
    const u = await this.db.selectFrom('users').select(['id', 'email']).where('email_lower', '=', email.toLowerCase()).executeTakeFirst();
    if (u) {
      const t = await this.issueToken(u.id, 'PASSWORD_RESET', 60);
      await this.mail.send(u.email, 'NEMESIS RP – jelszó visszaállítása', `Jelszó-visszaállítást kértek a fiókodhoz.\n\nÚj jelszó beállítása (1 óráig érvényes):\n${config.publicUrl}/#reset=${t}\n\nHa nem te kérted, nyugodtan hagyd figyelmen kívül.`);
      await this.audit.log('auth.password_reset_requested', { actor: u.id, ip: c.ip });
    }
    return { ok: true, message: 'Ha a cím regisztrálva van, elküldtük a visszaállító linket.' };
  }
  async resetPassword(t: string, password: string, c: Ctx) {
    const uid = await this.consumeToken(t, 'PASSWORD_RESET');
    await this.db.updateTable('users').set({ password_hash: await argon2.hash(password, { type: argon2.argon2id }), updated_at: new Date() }).where('id', '=', uid).execute();
    await this.revokeAll(uid, 'PASSWORD_RESET');
    await this.audit.log('auth.password_reset', { actor: uid, ip: c.ip });
    return { ok: true, message: 'Az új jelszó beállítva. Jelentkezz be.' };
  }
  async changePassword(uid: string, sid: string, cur: string, next: string) {
    await this.limit(`pwchg:${uid}`, 10, 3600); // CORE 12.1: ellopott munkamenettel se lehessen korlátlanul jelszót találgatni
    const u = await this.db.selectFrom('users').select('password_hash').where('id', '=', uid).executeTakeFirstOrThrow();
    if (!(await argon2.verify(u.password_hash, cur))) throw bad('BAD_PASSWORD', 'A jelenlegi jelszó hibás.');
    await this.db.updateTable('users').set({ password_hash: await argon2.hash(next, { type: argon2.argon2id }), updated_at: new Date() }).where('id', '=', uid).execute();
    await this.revokeAll(uid, 'PASSWORD_CHANGED', sid);
    await this.audit.log('auth.password_changed', { actor: uid });
    return { ok: true, message: 'Jelszó módosítva. A többi eszközön kijelentkeztettünk.' };
  }

  async setup2fa(uid: string) {
    const u = await this.db.selectFrom('users').select(['email', 'totp_enabled']).where('id', '=', uid).executeTakeFirstOrThrow();
    if (u.totp_enabled) throw bad('ALREADY_ENABLED', 'A kétlépcsős azonosítás már be van kapcsolva.');
    const secret = authenticator.generateSecret();
    await this.db.updateTable('users').set({ totp_secret: secret }).where('id', '=', uid).execute();
    const url = authenticator.keyuri(u.email, config.totpIssuer, secret);
    return { secret, otpauthUrl: url, qrDataUrl: await QRCode.toDataURL(url) };
  }
  private async dropSessionCache(uid: string) {
    const rows = await this.db.selectFrom('sessions').select('id').where('user_id', '=', uid).where('revoked_at', 'is', null).execute();
    if (rows.length) await this.redis.client.del(...rows.map((r) => `sess:${r.id}`));
  }
  async enable2fa(uid: string, code: string) {
    const u = await this.db.selectFrom('users').select(['totp_secret', 'totp_enabled']).where('id', '=', uid).executeTakeFirstOrThrow();
    if (!u.totp_secret || u.totp_enabled) throw bad('NO_SETUP', 'Előbb indítsd el a beállítást.');
    await this.limit(`2fa-en:${uid}`, 10, 600);
    if (!(await this.totpOk(uid, u.totp_secret, code))) throw bad('MFA_INVALID', 'Hibás kód. Ellenőrizd a telefonod idejét.');
    const codes = Array.from({ length: 8 }, () => token(6).replace(/[^A-Za-z0-9]/g, 'X').slice(0, 8).toUpperCase());
    await this.dbs.tx(async (t) => {
      await t.updateTable('users').set({ totp_enabled: true }).where('id', '=', uid).execute();
      await t.deleteFrom('recovery_codes').where('user_id', '=', uid).execute();
      await t.insertInto('recovery_codes').values(codes.map((c) => ({ user_id: uid, code_hash: sha256(c) }))).execute();
    });
    await this.audit.log('auth.2fa_enabled', { actor: uid });
    await this.dropSessionCache(uid);
    return { ok: true, recoveryCodes: codes };
  }
  async disable2fa(uid: string, password: string, code: string) {
    const u = await this.db.selectFrom('users').select(['password_hash', 'totp_secret', 'totp_enabled']).where('id', '=', uid).executeTakeFirstOrThrow();
    if (!u.totp_enabled) throw bad('NOT_ENABLED', 'A kétlépcsős azonosítás nincs bekapcsolva.');
    await this.limit(`2fa-dis:${uid}`, 10, 3600);
    if (!(await argon2.verify(u.password_hash, password))) throw bad('BAD_PASSWORD', 'Hibás jelszó.');
    const ok = (await this.totpOk(uid, u.totp_secret, code)) || (await this.useRecoveryCode(uid, code));
    if (!ok) throw bad('MFA_INVALID', 'Hibás kód.');
    await this.db.updateTable('users').set({ totp_enabled: false, totp_secret: null }).where('id', '=', uid).execute();
    await this.db.deleteFrom('recovery_codes').where('user_id', '=', uid).execute();
    await this.audit.log('auth.2fa_disabled', { actor: uid });
    await this.dropSessionCache(uid);
    return { ok: true };
  }

  async me(uid: string) {
    const u = await this.db.selectFrom('users').select(['id', 'email', 'username', 'role', 'email_verified_at', 'totp_enabled', 'created_at', 'last_login_at']).where('id', '=', uid).executeTakeFirstOrThrow();
    const wl = await this.db.selectFrom('whitelist_applications').select(['id', 'status', 'exam_score', 'review_note', 'updated_at']).where('user_id', '=', uid).orderBy('created_at', 'desc').executeTakeFirst();
    const warn = await this.db.selectFrom('warnings').select((eb) => eb.fn.coalesce(eb.fn.sum<number>('points'), eb.val(0)).as('p')).where('user_id', '=', uid).where('revoked_at', 'is', null).executeTakeFirst();
    return { ...u, permissions: permissionsOf(u.role), whitelist: wl || null, warningPoints: Number(warn?.p || 0) };
  }
}
