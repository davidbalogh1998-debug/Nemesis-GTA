import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { LifeCore } from '../life/life.core';
import { BizCore } from '../biz/core';
import { EDU_LICENSES } from '../biz/jobs.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

export type Src = 'WEB' | 'PHONE' | 'GAME_BRIDGE' | 'MOCK_ADAPTER' | 'SYSTEM' | 'OWNER';
export type Kind = { name: string; states: string[]; adapter: Record<string, string>; minSeconds: Record<string, number>; verify: 'ADAPTER' | 'SERVER' | 'CUSTOMER' | 'SUPERVISOR'; reward: 'PIECE' | 'COMMISSION' | 'CONTRACT' };
export const TERMINAL = ['VERIFIED', 'FAILED', 'CANCELLED', 'EXPIRED'];

/**
 * CORE 9.0 – WORKFORCE közös mag. Nincs párhuzamos rendszer: karakter (LifeCore), cég, készlet és főkönyv (BizCore),
 * munkaszerződés és bérszámfejtés (JobsService) a meglévő szolgáltatásokból.
 */
@Injectable()
export class WfCore {
  constructor(public k: LifeCore, public b: BizCore) {}
  get db() { return this.k.db; }
  tx<R>(fn: (t: any) => Promise<R>) { return this.k.tx(fn); }
  int(key: string) { return this.k.int(key); }
  assert(cond: any, code: string, msg: string, kind: 'bad' | 'forbidden' | 'conflict' = 'bad') { this.k.assert(cond, code, msg, kind); }
  nextId(prefix: string, t?: any) { return this.k.nextId(prefix, t); }
  myChar(u: AuthUser, cid: string, t?: any) { return this.k.myChar(u, cid, t); }
  lock(t: any, key: string) { return this.k.lock(t, key); }
  log(action: string, actor: string | null, type: string, id: string, data: any, t?: any) { return this.k.log(action, actor, type, id, data, t); }
  notify(charId: string, title: string, body?: string, link = '#munka') { return this.k.notifyChar(charId, { kind: 'WORK', title, body, link }).catch(() => null); }
  post(t: any, e: any) { return this.b.post(e, t); }

  private profs = new Map<string, { p: any; exp: number }>();
  async prof(code: string, t?: any) {
    const c = this.profs.get(code); if (c && c.exp > Date.now() && !t) return c.p;
    const p = await (t || this.db).selectFrom('wf_professions').selectAll().where('code', '=', String(code).toUpperCase()).executeTakeFirst();
    if (!p) throw notFound('PROFESSION_NOT_FOUND', 'Nincs ilyen szakma.');
    this.profs.set(p.code, { p, exp: Date.now() + 5000 }); return p;
  }
  clearCache() { this.profs.clear(); }
  kindOf(p: any, kind: string): Kind {
    const k = (p.task_kinds || {})[kind]; if (!k) throw bad('BAD_TASK_KIND', `A(z) ${p.name} szakmának nincs ilyen feladattípusa: ${kind}.`); return k;
  }
  /** a szakma moduljának és a Job Engine-nek is aktívnak kell lennie */
  async gate(p: any, what: string) {
    await this.k.requireModule('wf.core', what);
    await this.k.requireModule(p.module_id, what);
    if (!p.active) throw conflict('PROFESSION_INACTIVE', `A(z) ${p.name} szakma ki van kapcsolva.`);
  }
  async gateId(moduleId: string, what: string) { await this.k.requireModule('wf.core', what); await this.k.requireModule(moduleId, what); }

  /** aktív munkaszerződés a szakmában (a szakma munkakörével), opcionálisan adott munkáltatónál */
  async contractFor(charId: string, p: any, o: { businessId?: string | null; institutionId?: string | null } = {}, t?: any) {
    let q = (t || this.db).selectFrom('employment_contracts').selectAll().where('character_id', '=', charId).where('status', '=', 'ACTIVE')
      .where((eb: any) => eb.or([eb('profession_code', '=', p.code), eb('job_code', '=', p.job_code)]));
    if (o.businessId) q = q.where('business_id', '=', o.businessId);
    if (o.institutionId) q = q.where('institution_id', '=', o.institutionId);
    return q.orderBy('started_at').executeTakeFirst();
  }
  async requireContract(charId: string, p: any, o: { businessId?: string | null; institutionId?: string | null } = {}, t?: any) {
    const c = await this.contractFor(charId, p, o, t);
    if (!c) throw forbidden('NO_CONTRACT', `Ehhez ${p.name} munkaszerződés kell${o.businessId ? ' ennél a munkáltatónál' : ''}.`);
    return c;
  }
  /** szakmai bizonyítvány (character_licenses – a képzés adja) */
  async requireLicenses(charId: string, p: any, t?: any) {
    const eduOn = !!(await this.int('edu_requirements_enabled'));
    // a képzéshez kötött bizonyítványokat a tulajdonos kikapcsolhatja (edu_requirements_enabled) – a többi (pl. B jogosítvány) mindig kell
    const req: string[] = (p.required_licenses || []).filter((l: string) => eduOn || !EDU_LICENSES.includes(l));
    if (!req.length) return;
    const have = (await (t || this.db).selectFrom('character_licenses').select('type').where('character_id', '=', charId).where('status', '=', 'VALID').execute()).map((x: any) => x.type);
    const miss = req.filter((l: string) => !have.includes(l));
    if (miss.length) throw forbidden('CERT_REQUIRED', `Hiányzó szakmai bizonyítvány: ${miss.join(', ')}.`);
  }
  /** aktív, jelenléttel igazolt műszak (AFK és hamis munkavégzés ellen) */
  async activeShift(contractId: string, t?: any) {
    return (t || this.db).selectFrom('work_shifts').selectAll().where('contract_id', '=', contractId).where('status', '=', 'ACTIVE').where('ended_at', 'is', null).executeTakeFirst();
  }
  async requireShift(contract: any, t?: any) {
    if (!(await this.int('wf_require_shift'))) return null;
    const s = await this.activeShift(contract.id, t);
    if (!s) throw conflict('NO_ACTIVE_SHIFT', 'Ehhez aktív, jelenléttel igazolt műszak kell (Munkahelyem → Műszak kezdése, majd a játékbeli jelenlét).');
    return s;
  }

  // ---------- cég, vezetés, számlák ----------
  async business(ref: string, t?: any) {
    const b = await (t || this.db).selectFrom('businesses').selectAll().where((eb: any) => eb.or([eb(sql`id::text`, '=', String(ref)), eb('public_id', '=', String(ref).toUpperCase())])).executeTakeFirst();
    if (!b || b.status !== 'ACTIVE') throw notFound('BUSINESS_NOT_FOUND', 'Nincs ilyen működő vállalkozás.');
    return b;
  }
  /** vezetői jog: tulajdonos/ügyvezető (meglévő) vagy Business 2.0 szerepkör */
  async manager(u: AuthUser, cid: string, bref: string, roles: string[] = ['CEO', 'MANAGER'], t?: any) {
    const c = await this.myChar(u, cid, t); const b = await this.business(bref, t);
    const m = await (t || this.db).selectFrom('business_members').select(['is_manager']).where('business_id', '=', b.id).where('character_id', '=', c.id).executeTakeFirst();
    if (m?.is_manager) return { c, b, role: 'CEO' };
    const pos = await (t || this.db).selectFrom('business_positions').select('role').where('business_id', '=', b.id).where('character_id', '=', c.id).executeTakeFirst();
    if (pos && roles.includes(pos.role)) return { c, b, role: pos.role };
    throw forbidden('NOT_MANAGER', 'Ehhez vezetői szerepkör kell ennél a vállalkozásnál.');
  }
  async staffOf(charId: string, businessId: string, t?: any) {
    const m = await (t || this.db).selectFrom('business_members').select('character_id').where('business_id', '=', businessId).where('character_id', '=', charId).executeTakeFirst();
    if (m) return true;
    return !!(await (t || this.db).selectFrom('employment_contracts').select('id').where('business_id', '=', businessId).where('character_id', '=', charId).where('status', '=', 'ACTIVE').executeTakeFirst());
  }
  async bizAccount(businessId: string, t?: any) { return (await this.b.business(businessId, t)).account_id as string; }
  async sysAccount(kind: 'NPC_DEMAND' | 'NPC_DEMAND_ESCROW' | 'TREASURY' | 'TAX_REVENUE' | 'ESCROW', t?: any) {
    const a = await (t || this.db).selectFrom('ledger_accounts').select(['id', 'balance']).where('owner_id', 'is', null).where('kind', '=', kind).executeTakeFirst();
    if (!a) throw notFound('ACCOUNT_NOT_FOUND', `Hiányzó rendszerszámla: ${kind}`); return a;
  }
  async charAcc(t: any, charId: string, from?: string) { return this.k.account(t, charId, from === 'CASH' ? 'CASH' : 'CHECKING'); }
  /** karakter → cég fizetés (fedezet a főkönyvön) */
  async payBusiness(t: any, o: { charId: string; businessId: string; amount: bigint; key: string; type: string; reason: string; from?: string; actorUserId?: string | null; metadata?: any }) {
    if (o.amount <= 0n) return null;
    const acc = await this.charAcc(t, o.charId, o.from);
    if (BigInt(acc.balance) < o.amount) throw bad('INSUFFICIENT_FUNDS', `Nincs elég fedezet: ${o.amount} NFt szükséges.`);
    return this.post(t, { idempotencyKey: o.key, type: o.type, reason: o.reason, actorUserId: o.actorUserId || null, actorCharacterId: o.charId, metadata: o.metadata || {},
      lines: [{ accountId: acc.id, amount: -o.amount }, { accountId: await this.bizAccount(o.businessId, t), amount: o.amount }] });
  }
  async sameUser(a: string, b: string, t?: any) {
    const r = await (t || this.db).selectFrom('characters').select(['id', 'user_id']).where('id', 'in', [a, b]).execute();
    return r.length === 2 && r[0].user_id === r[1].user_id;
  }
  async charRef(ref: string, t?: any) { return this.k.activeChar(String(ref).toUpperCase(), t); }
}
export { bad, conflict, forbidden, notFound };
