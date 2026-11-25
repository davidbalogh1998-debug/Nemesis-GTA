import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { sql } from 'kysely';
import { DbService } from '../db/db.service';
import { RedisService } from '../db/redis.service';
import { AuditService } from '../common/audit.service';
import { AuthService } from '../auth/auth.service';
import { AuthUser, CurrentUser, RequirePerms } from '../common/auth.decorators';
import { ROLE_RANK } from '../common/roles';
import { bad, forbidden, notFound } from '../common/errors';
import { Role } from '../db/types';

class RoleDto { @IsIn(Object.keys(ROLE_RANK)) role: Role; @IsString() @Length(3, 150) reason: string; }
class WarnDto { @IsString() @Length(3, 300) reason: string; @IsOptional() @IsInt() @Min(1) @Max(10) points?: number; }
class BanDto { @IsString() @Length(3, 300) reason: string; @IsOptional() @IsDateString() expiresAt?: string; }

@ApiTags('admin-users')
@Controller('admin')
export class AdminController {
  constructor(private dbs: DbService, private audit: AuditService, private auth: AuthService, private redis: RedisService) {}
  private get db() { return this.dbs.db; }

  private async target(actor: AuthUser, id: string) {
    const t = await this.db.selectFrom('users').select(['id', 'role', 'username']).where('id', '=', id).executeTakeFirst();
    if (!t) throw notFound('USER_NOT_FOUND', 'Nincs ilyen felhasználó.');
    if (t.id === actor.id) throw forbidden('SELF', 'Saját magadra ezt nem alkalmazhatod.');
    if (ROLE_RANK[t.role] >= ROLE_RANK[actor.role]) throw forbidden('RANK', 'Magasabb vagy azonos rangú felhasználót nem kezelhetsz.');
    return t;
  }
  private async dropSessionCache(uid: string) {
    const ss = await this.db.selectFrom('sessions').select('id').where('user_id', '=', uid).where('revoked_at', 'is', null).execute();
    if (ss.length) await this.redis.client.del(...ss.map((s) => `sess:${s.id}`));
  }

  @Get('users') @RequirePerms('users.read')
  users(@Query('q') q?: string, @Query('role') role?: string, @Query('limit') limit = '50', @Query('offset') offset = '0') {
    let qb = this.db.selectFrom('users').select(['id', 'username', 'email', 'role', 'email_verified_at', 'totp_enabled', 'created_at', 'last_login_at']).orderBy('created_at', 'desc')
      .limit(Math.min(+limit || 50, 200)).offset(+offset || 0);
    if (q) qb = qb.where((eb) => eb.or([eb('username_lower', 'like', `%${q.toLowerCase()}%`), eb('email_lower', 'like', `%${q.toLowerCase()}%`)]));
    if (role) qb = qb.where('role', '=', role as Role);
    return qb.execute();
  }
  @Get('users/:id') @RequirePerms('users.read')
  async user(@Param('id') id: string) {
    const u = await this.db.selectFrom('users').select(['id', 'username', 'email', 'role', 'email_verified_at', 'totp_enabled', 'birth_year', 'created_at', 'last_login_at']).where('id', '=', id).executeTakeFirst();
    if (!u) throw notFound('USER_NOT_FOUND', 'Nincs ilyen felhasználó.');
    const [warnings, bans, characters] = await Promise.all([
      this.db.selectFrom('warnings').selectAll().where('user_id', '=', id).orderBy('created_at', 'desc').execute(),
      this.db.selectFrom('bans').selectAll().where('user_id', '=', id).orderBy('created_at', 'desc').execute(),
      this.db.selectFrom('characters').select(['public_id', 'first_name', 'last_name', 'status', 'created_at']).where('user_id', '=', id).execute(),
    ]);
    return { ...u, warnings, bans, characters };
  }
  @Post('users/:id/role') @HttpCode(200) @RequirePerms('users.role')
  async setRole(@CurrentUser() a: AuthUser, @Param('id') id: string, @Body() d: RoleDto) {
    const t = await this.target(a, id);
    if (ROLE_RANK[d.role] >= ROLE_RANK[a.role]) throw forbidden('RANK', 'Nem adhatsz a sajátodnál magasabb vagy azonos rangot.');
    await this.db.updateTable('users').set({ role: d.role, updated_at: new Date() }).where('id', '=', t.id).execute();
    await this.dropSessionCache(t.id);
    await this.audit.log('user.role', { actor: a.id, targetType: 'user', targetId: t.id, data: { from: t.role, to: d.role, reason: d.reason } });
    return { ok: true };
  }
  @Post('users/:id/warn') @RequirePerms('users.warn')
  async warn(@CurrentUser() a: AuthUser, @Param('id') id: string, @Body() d: WarnDto) {
    const t = await this.target(a, id);
    const w = await this.db.insertInto('warnings').values({ user_id: t.id, issued_by: a.id, reason: d.reason, points: d.points || 1 }).returningAll().executeTakeFirstOrThrow();
    await this.audit.log('user.warn', { actor: a.id, targetType: 'user', targetId: t.id, data: d });
    return w;
  }
  @Post('users/:id/ban') @RequirePerms('users.ban')
  async ban(@CurrentUser() a: AuthUser, @Param('id') id: string, @Body() d: BanDto) {
    const t = await this.target(a, id);
    if (d.expiresAt && new Date(d.expiresAt) < new Date()) throw bad('PAST_DATE', 'A lejárat nem lehet a múltban.');
    const b = await this.db.insertInto('bans').values({ user_id: t.id, issued_by: a.id, reason: d.reason, expires_at: d.expiresAt || null }).returningAll().executeTakeFirstOrThrow();
    await this.auth.revokeAll(t.id, 'BANNED');
    await this.audit.log('user.ban', { actor: a.id, targetType: 'user', targetId: t.id, data: d });
    return b;
  }
  @Post('bans/:id/lift') @HttpCode(200) @RequirePerms('users.ban')
  async lift(@CurrentUser() a: AuthUser, @Param('id') id: string) {
    const b = await this.db.updateTable('bans').set({ lifted_at: new Date(), lifted_by: a.id }).where('id', '=', id).where('lifted_at', 'is', null).returning(['user_id']).executeTakeFirst();
    if (!b) throw notFound('BAN_NOT_FOUND', 'Nincs ilyen aktív kitiltás.');
    await this.dropSessionCache(b.user_id);
    await this.audit.log('user.unban', { actor: a.id, targetType: 'ban', targetId: id });
    return { ok: true };
  }
  @Get('audit') @RequirePerms('audit.read')
  auditLog(@Query('action') action?: string, @Query('limit') limit = '100') {
    let q = this.db.selectFrom('audit_log').selectAll().orderBy('id', 'desc').limit(Math.min(+limit || 100, 500));
    if (action) q = q.where('action', 'like', `${action}%`);
    return q.execute();
  }
  @Get('overview') @RequirePerms('users.read')
  async overview() {
    const r = await sql<any>`SELECT
      (SELECT COUNT(*) FROM users)::int AS users,
      (SELECT COUNT(*) FROM users WHERE role='APPLICANT')::int AS applicants,
      (SELECT COUNT(*) FROM whitelist_applications WHERE status='SUBMITTED')::int AS pending_applications,
      (SELECT COUNT(*) FROM characters WHERE status='ACTIVE')::int AS active_characters,
      (SELECT COUNT(*) FROM bans WHERE lifted_at IS NULL AND (expires_at IS NULL OR expires_at > now()))::int AS active_bans,
      (SELECT COUNT(*) FROM sessions WHERE revoked_at IS NULL AND last_used_at > now() - interval '15 minutes')::int AS online_sessions`.execute(this.db);
    return r.rows[0];
  }
}
