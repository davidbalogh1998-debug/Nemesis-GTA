import { Injectable } from '@nestjs/common';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { sql } from 'kysely';
import { BizCore } from './core';
import { JobsService } from './jobs.service';
import { LogisticsService } from './logistics.service';
import { ProductionService } from './production.service';
import { RetailService } from './retail.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { config, fivemAllowed, mockAdapterAllowed } from '../config/config';

export const BRIDGE_API_VERSION = '1';
/** CORE 4.0 bővítés: a további eseménytípusokat más modulok regisztrálják (pl. Állam / közszolgálat). */
export type BridgeExtension = (client: any, ev: { type: string; occurredAt: string; payload: any }, at: Date) => Promise<any>;
export const BRIDGE_TYPES_V1 = ['WORK_SHIFT_START', 'WORK_SHIFT_END', 'SHIPMENT_PICKUP', 'SHIPMENT_DELIVER', 'PRODUCTION_CHECK', 'RETAIL_PURCHASE', 'CHARACTER_STATE',
  'DUTY_START', 'DUTY_END', 'INJURY', 'EMERGENCY_CALL', 'VEHICLE_CHECK', 'ARREST', 'CUSTODY', 'MEDICAL_TREATMENT', 'LICENSE_CHECK'];
const unauthorized = (code: string, msg: string) => { const { UnauthorizedException } = require('@nestjs/common'); return new UnauthorizedException({ code, message: msg }); };

/**
 * NEMESIS Game Bridge v1 – platformfüggetlen, verziózott eseményfelület a játékszerver és a Core Engine között.
 *
 * FONTOS: ez NEM GTA VI API. A Rockstar még nem tett közzé szerveroldali RP-felületet; a bridge egy általános
 * HTTP-esemény-protokoll, amelyhez a későbbi játékszerver-oldali modul (bármilyen platformon) csatlakozik.
 * Jelenleg kizárólag a Mock Game Adapter (MOCK kliens) használható, és az CSAK teszt-fiókok (users.is_test) karaktereire hathat.
 *
 * Hitelesítés: X-Bridge-Key, X-Bridge-Timestamp (unix mp, ±300 s), X-Bridge-Signature = hex(HMAC-SHA256(kulcs, `${timestamp}.${nyers törzs}`)),
 * ahol kulcs = hex(SHA-256(kliens-titok)). Minden esemény egyedi eventId-vel érkezik; ismételt küldés ugyanazt az eredményt adja (idempotens).
 */
@Injectable()
export class BridgeService {
  readonly extensions: Record<string, BridgeExtension> = {};
  constructor(private k: BizCore, private jobs: JobsService, private logi: LogisticsService, private prod: ProductionService, private retail: RetailService) {}
  private get db() { return this.k.db; }

  // ---------- kliensek (Owner) ----------
  async createClient(u: AuthUser, d: { name: string; mode: 'MOCK' | 'LIVE' | 'FIVEM_DEV'; reason: string }) {
    if (d.mode === 'FIVEM_DEV' && !fivemAllowed()) throw forbidden('FIVEM_DISABLED', 'FiveM fejlesztői kliens csak FIVEM_PREVIEW=on mellett, nem éles környezetben hozható létre.');
    if (d.mode === 'FIVEM_DEV' && !(await this.db.selectFrom('fivem_dev_db').select('id').executeTakeFirst())) throw forbidden('FIVEM_NOT_DEV_DB', 'Ez nem megjelölt FiveM-tesztadatbázis (scripts/fivem/init-dev-db.sh).');
    if (d.mode === 'MOCK' && !mockAdapterAllowed()) throw forbidden('BRIDGE_MOCK_DISABLED', 'Szimulált adapter éles környezetben nem hozható létre.');
    if (d.mode === 'LIVE' && !config.bridgeLiveEnabled) throw forbidden('BRIDGE_LIVE_DISABLED', 'Éles bridge-kliens csak BRIDGE_LIVE=on mellett hozható létre (jelenleg nincs hivatalos játékszerver-integráció).');
    const keyId = `nbk_${randomBytes(8).toString('hex')}`, secret = `nbs_${randomBytes(32).toString('base64url')}`;
    await this.db.insertInto('bridge_clients').values({ name: d.name, mode: d.mode, key_id: keyId, secret_hash: createHash('sha256').update(secret).digest('hex'), created_by: u.id }).execute();
    await this.k.audit.log('bridge.client_create', { actor: u.id, targetType: 'bridge', targetId: keyId, data: { name: d.name, mode: d.mode, reason: d.reason } });
    return { keyId, secret, mode: d.mode, note: 'A titkot csak most látod – tárold biztonságosan. Aláíró kulcs = SHA-256(titok) hex.' };
  }
  async clients() { return { items: await this.db.selectFrom('bridge_clients').select(['id', 'name', 'mode', 'key_id', 'active', 'created_at']).orderBy('created_at', 'desc').execute(), mockEnabled: mockAdapterAllowed(), liveEnabled: config.bridgeLiveEnabled }; }
  async setClientActive(u: AuthUser, keyId: string, active: boolean, reason: string) {
    const r = await this.db.updateTable('bridge_clients').set({ active }).where('key_id', '=', keyId).executeTakeFirst();
    if (!Number(r.numUpdatedRows)) throw notFound('NOT_FOUND', 'Nincs ilyen kliens.');
    await this.k.audit.log('bridge.client_active', { actor: u.id, targetType: 'bridge', targetId: keyId, data: { active, reason } });
    return { ok: true };
  }
  async events(limit = 100) { return { items: await this.db.selectFrom('bridge_events as e').innerJoin('bridge_clients as c', 'c.id', 'e.client_id').select(['e.id', 'e.event_id', 'e.type', 'e.status', 'e.error', 'e.received_at', 'c.name as client', 'c.mode']).orderBy('e.id', 'desc').limit(limit).execute() }; }

  // ---------- hitelesítés ----------
  static sign(secret: string, ts: string, raw: string) { return createHmac('sha256', createHash('sha256').update(secret).digest('hex')).update(`${ts}.${raw}`).digest('hex'); }
  async authenticate(h: Record<string, any>, raw: Buffer | string | undefined) {
    const keyId = String(h['x-bridge-key'] || ''), ts = String(h['x-bridge-timestamp'] || ''), sig = String(h['x-bridge-signature'] || '');
    if (!keyId || !ts || !sig || raw === undefined) throw unauthorized('BRIDGE_AUTH', 'Hiányzó bridge-hitelesítés.');
    if (!/^\d{9,12}$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) throw unauthorized('BRIDGE_CLOCK', 'Lejárt vagy érvénytelen időbélyeg.');
    const c = await this.db.selectFrom('bridge_clients').selectAll().where('key_id', '=', keyId).executeTakeFirst();
    if (!c || !c.active) throw unauthorized('BRIDGE_AUTH', 'Ismeretlen vagy letiltott bridge-kliens.');
    const expect = createHmac('sha256', c.secret_hash).update(`${ts}.${raw.toString()}`).digest('hex');
    const a = Buffer.from(expect), b = Buffer.from(sig.toLowerCase());
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw unauthorized('BRIDGE_SIGNATURE', 'Érvénytelen aláírás.');
    if (c.mode === 'MOCK' && !mockAdapterAllowed()) throw forbidden('BRIDGE_MOCK_DISABLED', 'A Mock Game Adapter ebben a környezetben ki van kapcsolva.');
    if (c.mode === 'LIVE' && !config.bridgeLiveEnabled) throw forbidden('BRIDGE_LIVE_DISABLED', 'Éles bridge jelenleg nem engedélyezett.');
    if (c.mode === 'FIVEM_DEV' && !fivemAllowed()) throw forbidden('FIVEM_DISABLED', 'A FiveM fejlesztői adapter ebben a környezetben ki van kapcsolva.');
    return c;
  }

  /** A célkarakter feloldása + jogosultság: MOCK kliens csak teszt-fiók karakterén dolgozhat. */
  async target(client: any, characterId: string) {
    if (!characterId) throw bad('BRIDGE_PAYLOAD', 'Hiányzó characterId.');
    const ch = await this.db.selectFrom('characters as c').innerJoin('users as u', 'u.id', 'c.user_id').select(['c.id', 'c.public_id', 'c.user_id', 'c.status', 'u.is_test'])
      .where((eb) => eb.or([eb(sql`c.id::text`, '=', characterId), eb('c.public_id', '=', characterId.toUpperCase())])).executeTakeFirst();
    if (!ch) throw notFound('CHARACTER_NOT_FOUND', 'Nincs ilyen karakter.');
    if (client.mode === 'MOCK' && !mockAdapterAllowed()) throw forbidden('BRIDGE_MOCK_DISABLED', 'A szimulált adapter éles környezetben nem fér hozzá semmilyen adathoz.');
    if (client.mode === 'MOCK' && !ch.is_test) throw forbidden('MOCK_LIVE_ACCOUNT', 'A Mock Game Adapter éles játékos pénzéhez és vagyonához nem férhet hozzá – csak teszt-fiók karakteréhez.');
    if (ch.status !== 'ACTIVE') throw forbidden('CHARACTER_INACTIVE', 'A karakter nem aktív.');
    return { ch, user: { id: ch.user_id, role: 'PLAYER', sid: 'bridge' } as AuthUser };
  }
  private async contractOwner(contractId: string) {
    const ct = await this.db.selectFrom('employment_contracts as e').innerJoin('characters as c', 'c.id', 'e.character_id').select(['e.id', 'c.public_id'])
      .where((eb) => eb.or([eb(sql`e.id::text`, '=', contractId), eb('e.public_id', '=', String(contractId).toUpperCase())])).executeTakeFirst();
    if (!ct) throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen munkaszerződés.');
    return ct;
  }

  /** Egy esemény feldolgozása – idempotens (client_id, eventId) szerint. */
  async handle(client: any, ev: { eventId: string; apiVersion: string; type: string; occurredAt: string; payload: any }) {
    // a FiveM fejlesztői kliens csak a munkamenet-alapú /api/fivem/v1 felületet használhatja (pozíció- és jogosultság-ellenőrzéssel)
    if (client.mode === 'FIVEM_DEV') throw forbidden('FIVEM_USE_ADAPTER', 'A FiveM-kliens a /api/fivem/v1 végpontokat használja, nem az általános bridge-eseményeket.');
    return this.k.dbs.tx(async (t) => {
      await this.k.keyLock(t, `bridge:${client.id}:${ev.eventId}`);
      const prev = await t.selectFrom('bridge_events').selectAll().where('client_id', '=', client.id).where('event_id', '=', ev.eventId).executeTakeFirst();
      if (prev) return { replayed: true, status: prev.status, result: prev.result, error: prev.error };
      let status: 'ACCEPTED' | 'REJECTED' = 'ACCEPTED', result: any = null, error: string | null = null;
      try { result = await this.dispatch(client, ev); }
      catch (e: any) { status = 'REJECTED'; error = `${e?.response?.code || 'ERROR'}: ${e?.response?.message || e.message}`.slice(0, 500); }
      await t.insertInto('bridge_events').values({ client_id: client.id, event_id: ev.eventId, api_version: ev.apiVersion, type: ev.type, payload: JSON.stringify(ev.payload), status,
        result: result === null ? null : JSON.stringify(result, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)), error }).execute();
      return { replayed: false, status, result, error };
    });
  }

  private async dispatch(client: any, ev: { type: string; occurredAt: string; payload: any }) {
    const p = ev.payload || {};
    const at = new Date(ev.occurredAt);
    if (isNaN(at.getTime()) || Math.abs(Date.now() - at.getTime()) > 24 * 3600e3) throw bad('BRIDGE_TIME', 'Az occurredAt hiányzik vagy 24 óránál régebbi.');
    switch (ev.type) {
      case 'WORK_SHIFT_START': { const ct = await this.contractOwner(p.contractId); await this.target(client, ct.public_id); return this.jobs.shiftStart(ct.id, client.mode === 'MOCK' ? 'MOCK_ADAPTER' : 'GAME_BRIDGE', at); }
      case 'WORK_SHIFT_END': { const ct = await this.contractOwner(p.contractId); await this.target(client, ct.public_id);
        return this.jobs.shiftEnd(ct.id, { at, units: p.units === undefined ? undefined : Number(p.units), minutes: p.minutes === undefined ? undefined : Number(p.minutes) }); }
      case 'SHIPMENT_PICKUP': { const { ch, user } = await this.target(client, p.characterId); return this.logi.pickup(user, String(p.shipmentId), { characterId: ch.public_id, vehicleId: p.vehicleId }, 'BRIDGE'); }
      case 'SHIPMENT_DELIVER': { const { ch, user } = await this.target(client, p.characterId); return this.logi.deliver(user, String(p.shipmentId), { characterId: ch.public_id, damagePct: Number(p.damagePct || 0) }, 'BRIDGE'); }
      case 'PRODUCTION_CHECK': {
        const o = await this.db.selectFrom('production_orders').select(['id', 'completes_at', 'status']).where('public_id', '=', String(p.orderId || '').toUpperCase()).executeTakeFirst();
        if (!o) throw notFound('ORDER_NOT_FOUND', 'Nincs ilyen gyártási megbízás.');
        if (o.status === 'RUNNING' && new Date(o.completes_at) > new Date()) return { status: 'RUNNING', completesAt: o.completes_at };
        return this.prod.complete(o.id);
      }
      case 'RETAIL_PURCHASE': { const { ch, user } = await this.target(client, p.characterId);
        if (!Number.isInteger(p.quantity) || p.quantity < 1 || p.quantity > 100) throw bad('BRIDGE_PAYLOAD', 'quantity 1–100.');
        return this.retail.buy(user, String(p.shopId), { characterId: ch.public_id, itemCode: String(p.itemCode), quantity: p.quantity, payMethod: p.payMethod === 'CARD' ? 'CARD' : 'CASH', idempotencyKey: `bridge:${client.id}:${p.purchaseId || ev.occurredAt}:${ch.id}` }); }
      case 'CHARACTER_STATE': { await this.target(client, p.characterId);
        if (this.extensions.CHARACTER_STATE) return this.extensions.CHARACTER_STATE(client, ev, at);
        return { recorded: true, note: 'Állapot-esemény rögzítve; játékmenet-hatása a v1-ben nincs.' }; }
      default:
        if (this.extensions[ev.type]) return this.extensions[ev.type](client, ev, at);
        throw conflict('BRIDGE_TYPE', 'Ismeretlen eseménytípus.');
    }
  }
}
