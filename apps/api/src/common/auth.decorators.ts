import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Permission } from './roles';
export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);
export const PERMS = 'perms';
export const RequirePerms = (...p: Permission[]) => SetMetadata(PERMS, p);
export interface AuthUser { id: string; role: import('../db/types').Role; sid: string; }
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user);
export const ClientIp = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const r = ctx.switchToHttp().getRequest(); return (r.headers['x-forwarded-for']?.split(',')[0]?.trim()) || r.ip || '';
});
