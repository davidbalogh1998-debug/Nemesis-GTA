import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DbService } from '../db/db.service';
import { SettingsService } from '../common/settings.service';
import { AuditService } from '../common/audit.service';
import { LedgerService } from '../economy/ledger.service';
import { AssetsCore } from '../assets/core.service';
import { InventoryService } from '../assets/inventory.service';
import { StateCore } from '../state/core';
import { ConnectCore } from '../connect/core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

export const clamp = (v: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, v));
export const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * A NEMESIS LIFE modulok közös magja. Minden pénzmozgás a meglévő főkönyvön (LedgerService), minden tárgymozgás a meglévő
 * inventoryn (item_instances + item_events) keresztül történik – nincs párhuzamos gazdasági vagy karakterrendszer.
 */
@Injectable()
export class LifeCore {
  /** belső eseménybusz (SDK events.on / emit) */
  private listeners = new Map<string, Array<(p: any) => any>>();
  constructor(public dbs: DbService, public settings: SettingsService, public audit: AuditService, public ledger: LedgerService,
    public assets: AssetsCore, public inventory: InventoryService, public state: StateCore, public cx: ConnectCore) {}
  get db() { return this.dbs.db as any; }
  tx<R>(fn: (t: any) => Promise<R>): Promise<R> { return this.dbs.tx(fn as any) as Promise<R>; }
  int(k: string) { return this.settings.int(k); }
  /** CORE 7.1: SDK-modul állapota (rövid, folyamaton belüli gyorsítótárral; a tulajdonosi átkapcsolás törli) */
  readonly modCache = new Map<string, { a: boolean; exp: number }>();
  async moduleActive(id: string) {
    const h = this.modCache.get(id); if (h && h.exp > Date.now()) return h.a;
    const r = await this.db.selectFrom('sdk_modules').select('status').where('id', '=', id).executeTakeFirst();
    const a = r?.status === 'ACTIVE'; this.modCache.set(id, { a, exp: Date.now() + 2000 }); return a;
  }
  async requireModule(id: string, what: string) { if (!(await this.moduleActive(id))) throw conflict('MODULE_DISABLED', `A(z) ${id} modul ki van kapcsolva – ${what} jelenleg nem érhető el.`); }
  async nextId(prefix: string, t?: any, pad = 6) { return (await sql<{ id: string }>`SELECT life_next_id(${prefix}, ${pad}) AS id`.execute(t || this.db)).rows[0].id; }
  async lock(t: any, key: string) { await sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`.execute(t); }

  /** Saját, aktív karakter (OOC fiók → IC karakter). */
  myChar(u: AuthUser, cid: string, t?: any) { return this.assets.myChar(u, cid, t); }
  /** Karakter belső azonosítóval vagy NB-azonosítóval. */
  async char(ref: string, t?: any) {
    const c = await (t || this.db).selectFrom('characters').select(['id', 'public_id', 'user_id', 'status', 'first_name', 'last_name', 'created_at'])
      .where((eb: any) => eb.or([eb('public_id', '=', String(ref || '').toUpperCase()), eb(sql`id::text`, '=', String(ref || ''))])).executeTakeFirst();
    if (!c) throw notFound('CHARACTER_NOT_FOUND', 'Nincs ilyen karakter.');
    return { ...c, fullName: `${c.last_name} ${c.first_name}` };
  }
  async activeChar(ref: string, t?: any) { const c = await this.char(ref, t); if (c.status !== 'ACTIVE') throw notFound('CHARACTER_NOT_FOUND', 'Nincs ilyen aktív állampolgár.'); return c; }
  /** CORE 13.0: tranzakción belül a tranzakció kapcsolatát kell használni (különben párhuzamos kéréseknél a kapcsolatkészlet kimerülhet) */
  async online(charId: string, t?: any) {
    const p = await (t || this.db).selectFrom('character_presence').select(['online']).where('character_id', '=', charId).executeTakeFirst();
    return !!p?.online;
  }

  // ---------- főkönyv ----------
  async account(t: any, charId: string, kind: 'CASH' | 'CHECKING') { return this.assets.account(t, charId, kind); }
  async treasury(t: any) { return this.assets.sys('TREASURY', t); }
  async institutionAccount(t: any, code: string) {
    const i = await t.selectFrom('institutions').select(['account_id', 'short_name', 'name']).where('code', '=', code).executeTakeFirst();
    if (!i?.account_id) throw notFound('INSTITUTION_NOT_FOUND', 'Ismeretlen intézmény.');
    return { id: i.account_id, name: i.short_name || i.name };
  }
  /** Karakter fizet a kincstárnak / intézménynek. A fedezethiányt a főkönyv (negatív egyenleg tilalma) kezeli. */
  async charge(t: any, o: { charId: string; amount: bigint; type: 'FEE' | 'GOV_FEE' | 'PURCHASE' | 'MEDICAL_BILL' | 'UTILITY'; reason: string; key: string; actorUserId?: string | null; from?: 'CASH' | 'CHECKING'; toInstitution?: string | null; metadata?: any }) {
    if (o.amount <= 0n) return null;
    const acc = await this.account(t, o.charId, o.from || 'CHECKING');
    if (BigInt(acc.balance) < o.amount) throw bad('INSUFFICIENT_FUNDS', `Nincs elég fedezet (${o.from === 'CASH' ? 'készpénz' : 'bankszámla'}): ${o.amount} NFt szükséges.`);
    const to = o.toInstitution ? await this.institutionAccount(t, o.toInstitution) : await this.treasury(t);
    return this.ledger.post({ idempotencyKey: o.key, type: o.type as any, reason: o.reason, actorUserId: o.actorUserId || null, actorCharacterId: o.charId, metadata: o.metadata || {},
      lines: [{ accountId: acc.id, amount: -o.amount }, { accountId: to.id, amount: o.amount }] }, t);
  }

  // ---------- inventory ----------
  async charContainer(t: any, charId: string) { return this.assets.container(t, 'CHARACTER', charId); }
  /** Egy konkrét tárgypéldány a karakter saját (zseb/táska) tárolójában – sorzárral. */
  async ownInstance(t: any, charId: string, instanceId: string, lock = true) {
    if (!/^[0-9a-f-]{36}$/i.test(String(instanceId || ''))) throw notFound('ITEM_NOT_FOUND', 'Nincs ilyen tárgyad.');
    const cont = await this.charContainer(t, charId);
    let q = t.selectFrom('item_instances').selectAll().where('id', '=', instanceId).where('container_id', '=', cont.id);
    if (lock) q = q.forUpdate();
    const i = await q.executeTakeFirst();
    if (!i) throw notFound('ITEM_NOT_FOUND', 'Ez a tárgy nincs nálad.');
    return i;
  }
  /** Darabszám levonása egy példányból (0-nál a példány törlődik). Negatív készlet nem lehetséges (CHECK + feltétel). */
  async consumeQty(t: any, inst: any, qty: number) {
    if (inst.quantity < qty) throw bad('NOT_ENOUGH', `Csak ${inst.quantity} db van belőle.`);
    if (inst.quantity === qty) {
      const listed = await t.selectFrom('market_listings').select('id').where('asset_type', '=', 'ITEM').where('asset_id', '=', inst.id).where('status', '=', 'ACTIVE').executeTakeFirst();
      if (listed) throw conflict('LISTED', 'A tárgy meg van hirdetve a piactéren – előbb vond vissza a hirdetést.');
      await t.deleteFrom('item_instances').where('id', '=', inst.id).execute();
    } else {
      const r = await t.updateTable('item_instances').set({ quantity: inst.quantity - qty, updated_at: new Date() }).where('id', '=', inst.id).where('quantity', '>=', qty).executeTakeFirst();
      if (!Number(r.numUpdatedRows)) throw conflict('CONCURRENT', 'A tárgyat közben felhasználták.');
    }
  }
  /** Tárgy adott kódból, a karakter tárolóiból (először a zsebből), összesen qty darab – sorzárral. */
  async takeByCode(t: any, charId: string, code: string, qty: number) {
    const cont = await this.charContainer(t, charId);
    const insts = await t.selectFrom('item_instances').selectAll().where('container_id', '=', cont.id).where('item_code', '=', code).orderBy('created_at').forUpdate().execute();
    const have = insts.reduce((s: number, i: any) => s + i.quantity, 0);
    if (have < qty) throw bad('MISSING_ITEM', `Hiányzik: ${code} (${have}/${qty}).`);
    let left = qty; const used: any[] = [];
    for (const i of insts) { if (!left) break; const n = Math.min(left, i.quantity); await this.consumeQty(t, i, n); used.push({ ...i, used: n }); left -= n; }
    return used;
  }
  async give(t: any, charId: string, code: string, qty: number, condition = 100, meta: any = {}) {
    const cont = await this.charContainer(t, charId);
    const it = await t.selectFrom('item_catalog').select(['weight_g']).where('code', '=', code).executeTakeFirstOrThrow();
    await this.inventory.checkCapacity(t, cont.id, BigInt(it.weight_g) * BigInt(qty));
    return { container: cont.id, ...(await this.inventory.put(t, cont.id, code, qty, condition, meta)) };
  }
  async itemEvent(t: any, e: { key: string; kind: string; code: string; instanceId?: string | null; toInstanceId?: string | null; from?: string | null; to?: string | null; qty: number; userId?: string | null; charId?: string | null; entryId?: string | null }) {
    await t.insertInto('item_events').values({ idempotency_key: e.key, kind: e.kind, item_code: e.code, instance_id: e.instanceId || null, to_instance_id: e.toInstanceId || null,
      from_container: e.from || null, to_container: e.to || null, quantity: e.qty, actor_user_id: e.userId || null, actor_character_id: e.charId || null, entry_id: e.entryId || null }).execute();
  }
  async seenKey(t: any, key: string) { return !!(await t.selectFrom('item_events').select('id').where('idempotency_key', '=', key).executeTakeFirst()); }

  // ---------- értesítés (IC tartalom: csak karakternév / NB-azonosító, soha nem felhasználói adat) ----------
  async notifyChar(charId: string, n: { kind: string; title: string; body?: string; link?: string }) {
    const c = await this.db.selectFrom('characters').select(['user_id']).where('id', '=', charId).executeTakeFirst();
    if (c?.user_id) await this.cx.notify(c.user_id, n).catch(() => null);
  }
  /** valós idejű IC esemény a karakter játékosának (pl. telefon) – a Connect WS-en, OOC adat nélkül */
  async pushChar(charId: string, payload: any) {
    const c = await this.db.selectFrom('characters').select(['user_id']).where('id', '=', charId).executeTakeFirst();
    if (c?.user_id) await this.cx.pub(`u:${c.user_id}`, payload).catch(() => null);
  }

  // ---------- SDK eseménybusz ----------
  on(type: string, fn: (p: any) => any) { const a = this.listeners.get(type) || []; a.push(fn); this.listeners.set(type, a); }
  async emit(moduleId: string, type: string, payload: any, characterId?: string | null) {
    await this.db.insertInto('sdk_events').values({ module_id: moduleId, type, character_id: characterId || null, payload: JSON.stringify(payload ?? {}, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)) }).execute();
    for (const fn of this.listeners.get(type) || []) { try { await fn(payload); } catch { /* egy hibás figyelő nem akaszthat meg mást */ } }
  }
  async log(action: string, actor: string | null, targetType: string, targetId: string, data: any, t?: any) {
    await this.audit.log(action, { actor, targetType, targetId, data }, t);
  }
  assert(cond: any, code: string, msg: string, kind: 'bad' | 'forbidden' | 'conflict' = 'bad') { if (!cond) throw (kind === 'forbidden' ? forbidden : kind === 'conflict' ? conflict : bad)(code, msg); }
}
