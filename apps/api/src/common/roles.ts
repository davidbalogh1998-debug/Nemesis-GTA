import { Role } from '../db/types';

/** Szerepkör-hierarchia: nagyobb szám = magasabb jog. Alacsonyabb szint nem kezelhet magasabbat. */
export const ROLE_RANK: Record<Role, number> = {
  OWNER: 100, DEVELOPER: 90, SUPER_ADMIN: 80, ADMIN: 70, MODERATOR: 60, WHITELIST_MANAGER: 50, SUPPORT: 40, PLAYER: 10, APPLICANT: 0,
};

export type Permission =
  | 'characters.own' | 'characters.read_all' | 'characters.manage'
  | 'economy.use' | 'economy.read_all' | 'economy.grant' | 'economy.charge' | 'economy.mint' | 'economy.verify' | 'economy.freeze'
  | 'users.read' | 'users.role' | 'users.warn' | 'users.ban'
  | 'whitelist.apply' | 'whitelist.review' | 'whitelist.interview' | 'whitelist.questions'
  | 'audit.read' | 'system.ops'
  | 'assets.own' | 'map.read_all' | 'map.edit' | 'settings.read' | 'settings.edit' | 'players.dossier' | 'whitelist.revoke' | 'taxes.run' | 'catalog.edit'
  | 'jobs.manage' | 'economy.manage' | 'gov.spend' | 'bridge.manage' | 'state.manage' | 'state.audit';

const PLAYER: Permission[] = ['characters.own', 'economy.use', 'assets.own'];
export const PLAYER_PERMS: Permission[] = [...PLAYER, 'whitelist.apply'];
export const ROLE_PERMISSIONS: Record<Role, Permission[] | '*'> = {
  OWNER: '*',
  DEVELOPER: [...PLAYER, 'users.read', 'characters.read_all', 'economy.read_all', 'economy.verify', 'audit.read', 'system.ops', 'map.read_all', 'settings.read', 'state.audit'],
  SUPER_ADMIN: [...PLAYER, 'users.read', 'users.role', 'users.warn', 'users.ban', 'characters.read_all', 'characters.manage', 'economy.read_all', 'economy.grant', 'economy.charge', 'economy.freeze', 'economy.verify', 'whitelist.review', 'whitelist.interview', 'whitelist.questions', 'audit.read', 'map.read_all', 'map.edit', 'settings.read', 'players.dossier', 'whitelist.revoke', 'taxes.run', 'jobs.manage'],
  ADMIN: [...PLAYER, 'users.read', 'users.warn', 'users.ban', 'characters.read_all', 'characters.manage', 'economy.read_all', 'economy.charge', 'whitelist.review', 'whitelist.interview', 'map.read_all', 'players.dossier', 'whitelist.revoke', 'jobs.manage'],
  MODERATOR: [...PLAYER, 'users.read', 'users.warn', 'characters.read_all'],
  WHITELIST_MANAGER: [...PLAYER, 'users.read', 'whitelist.review', 'whitelist.interview', 'whitelist.questions'],
  SUPPORT: [...PLAYER, 'users.read', 'characters.read_all'],
  PLAYER,
  APPLICANT: ['whitelist.apply'],
};
export const can = (role: Role, p: Permission) => { const ps = ROLE_PERMISSIONS[role]; return ps === '*' || ps.includes(p); };
export const permissionsOf = (role: Role): string[] => { const ps = ROLE_PERMISSIONS[role]; return ps === '*' ? ['*'] : ps; };
