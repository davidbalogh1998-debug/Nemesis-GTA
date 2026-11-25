import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC, PERMS } from './auth.decorators';
import { unauthorized, forbidden } from './errors';
import { can, Permission, PLAYER_PERMS } from './roles';
import { config } from '../config/config';
import { DbService } from '../db/db.service';
import { RedisService } from '../db/redis.service';

/**
 * Globális guard: minden végpont hitelesítést igényel, kivéve @Public().
 * A JWT mellett ellenőrzi, hogy a munkamenet él-e és a felhasználó nincs-e kitiltva
 * (Redis-gyorsítótárral, 30 mp-es érvénnyel).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private reflector: Reflector, private jwt: JwtService, private dbs: DbService, private redis: RedisService) {}
  async canActivate(ctx: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;
    const req = ctx.switchToHttp().getRequest();
    const h: string = req.headers.authorization || '';
    if (!h.startsWith('Bearer ')) throw unauthorized('NO_TOKEN', 'Bejelentkezés szükséges.');
    let payload: any;
    try { payload = await this.jwt.verifyAsync(h.slice(7)); } catch { throw unauthorized('TOKEN_INVALID', 'A munkamenet lejárt, jelentkezz be újra.'); }
    const key = `sess:${payload.sid}`;
    let state = await this.redis.client.get(key);
    if (!state) {
      const s = await this.dbs.db.selectFrom('sessions').innerJoin('users', 'users.id', 'sessions.user_id')
        .select(['sessions.revoked_at', 'sessions.expires_at', 'users.role', 'users.totp_enabled']).where('sessions.id', '=', payload.sid).executeTakeFirst();
      const ban = await this.dbs.db.selectFrom('bans').select('id').where('user_id', '=', payload.sub).where('lifted_at', 'is', null)
        .where((eb) => eb.or([eb('expires_at', 'is', null), eb('expires_at', '>', new Date())])).executeTakeFirst();
      state = !s || s.revoked_at || new Date(s.expires_at) < new Date() ? 'dead' : ban ? 'banned' : `ok:${s.role}:${s.totp_enabled ? 1 : 0}`;
      await this.redis.client.set(key, state, 'EX', 30);
    }
    if (state === 'dead') throw unauthorized('SESSION_REVOKED', 'A munkamenet megszűnt, jelentkezz be újra.');
    if (state === 'banned') throw forbidden('BANNED', 'A fiókod ki van tiltva.');
    const [, role, mfa] = state.split(':');
    req.user = { id: payload.sub, role, sid: payload.sid };
    const perms = this.reflector.getAllAndOverride<Permission[]>(PERMS, [ctx.getHandler(), ctx.getClass()]) || [];
    for (const p of perms) if (!can(role as any, p)) throw forbidden('NO_PERMISSION', 'Ehhez nincs jogosultságod.');
    // adminisztrátori (nem játékos) jogosultsághoz élesben kötelező a kétlépcsős azonosítás
    if (config.adminRequire2fa && mfa !== '1' && perms.some((p) => !PLAYER_PERMS.includes(p))) throw forbidden('ADMIN_2FA_REQUIRED', 'Adminisztrátori művelethez kapcsold be a kétlépcsős azonosítást (Beállítások → Biztonság).');
    return true;
  }
}
