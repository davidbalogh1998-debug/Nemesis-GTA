import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Permission } from './roles';
export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);
export const PERMS = 'perms';
export const RequirePerms = (...p: Permission[]) => SetMetadata(PERMS, p);
export interface AuthUser { id: string; role: import('../db/types').Role; sid: string; }
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user);
export const ClientIp = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  // CORE 12.1: a nyers X-Forwarded-For első eleme a kliens kezében van (IP-korlátok megkerülése) – az Express a TRUST_PROXY szerint számolja ki a req.ip-t
  const r = ctx.switchToHttp().getRequest(); return String(r.ip || r.socket?.remoteAddress || '');
});
