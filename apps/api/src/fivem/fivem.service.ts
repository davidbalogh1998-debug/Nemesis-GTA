import { FivemAssetHooks } from '../hungarian/hooks';
import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomInt } from 'crypto';
import { sql } from 'kysely';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound, unauthorized } from '../common/errors';
import { SettingsService } from '../common/settings.service';
import { config, fivemAllowed } from '../config/config';
import { BizCore } from '../biz/core';
import { BridgeService } from '../biz/bridge.service';
import { EconomyService } from '../economy/economy.service';
import { LedgerService } from '../economy/ledger.service';
import { AssetsCore } from '../assets/core.service';
import { InventoryService } from '../assets/inventory.service';
import { VehiclesService } from '../assets/vehicles.service';
import { VitalsService } from '../life/vitals.service';
import { FoodService } from '../life/food.service';
import { PhoneService } from '../life/phone.service';
import { JobEngine } from '../workforce/engine.service';
import { TransportService } from '../workforce/transport.service';
import { CrimeService } from '../underworld/crime.service';
import { CustodyService } from '../police/custody.service';
import { TrafficService } from '../police/traffic.service';
import { InstitutionsService } from '../state/institutions.service';
import { AutoCore } from '../automotive/auto.core';
import { Vehicle2Service } from '../automotive/vehicle2.service';
import { EnergyService } from '../automotive/energy.service';
import { RedisService } from '../db/redis.service';
import { JwtService } from '@nestjs/jwt';
import { HttpAdapterHost } from '@nestjs/core';
import { HttpException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PRE_CHAR_OPS, UI_OPS, UI_PARAM } from './ui-ops';
import { ENGINE_VERSION } from '../hungarian/paths';
import { FPoint, VEHICLE_MAP, WORK_VEHICLES, catalog, dist2d, point, pointsOf } from './fivem.catalog';

type Pos = { x: number; y: number; z: number; h?: number };
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const hashId = (s: string) => createHash('sha256').update(`nemesis-fivem:${s}`).digest('hex');
const hashCode = (s: string) => createHash('sha256').update(`nemesis-fivem-pair:${s.replace(/[^A-Z0-9]/gi, '').toUpperCase()}`).digest('hex');
/** NEMESIS-rendszám (pl. „AB CD-123”, 9 karakter) → GTA V-rendszámtábla (legfeljebb 8 karakter): a belső szóköz elhagyásával */
export const gtaPlate = (p: string) => String(p || '').replace(' ', '').slice(0, 8);
const isPos = (p: any): p is Pos => p && [p.x, p.y, p.z].every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 20000);
const ser = (v: any) => JSON.parse(JSON.stringify(v ?? null, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)));

/**
 * NEMESIS CORE 9.5 – FiveM fejlesztői adapter (szerver–szerver).
 *
 * A FiveM-szerver (FXServer, „nemesis-bridge” erőforrás) HMAC-aláírt kérésekkel hívja; a kliens (játékos gépe) SOHA nem éri el
 * közvetlenül. Minden pozíciót a FiveM-szerver olvas ki szerveroldalon (OneSync, GetEntityCoords), az API ezt a munkamenet
 * előző pozíciójához és a katalógus pontjaihoz méri. Pénz, tárgy, tulajdon és munkateljesítés kizárólag a MEGLÉVŐ szolgáltatásokon
 * át változik (főkönyv, Job Engine, Interaction Engine, rendőrségi modul) – a kötött NEMESIS-fiók nevében.
 */
@Injectable()
export class FivemService {
  private log = new Logger('FiveM');
  private lastActivity = new Map<string, number>();
  constructor(private k: BizCore, private bridge: BridgeService, private settings: SettingsService, private eco: EconomyService, private ledger: LedgerService,
    private assets: AssetsCore, private inv: InventoryService, private veh: VehiclesService, private vitals: VitalsService, private food: FoodService, private phone: PhoneService,
    private wf: JobEngine, private transport: TransportService, private crime: CrimeService, private custody: CustodyService, private traffic: TrafficService, private inst: InstitutionsService,
    private auto: AutoCore, private v2: Vehicle2Service, private energy: EnergyService, private redis: RedisService, private jwt: JwtService, private host: HttpAdapterHost) {}
  /** CORE 10.0: a heartbeat-ek közti, szerveroldalon mért távolság törtrésze járművenként (1 km-enként telemetriaként a Vehicle Engine 2.0-ba) */
  private kmAcc = new Map<string, number>();
  private get db(): any { return this.k.db; }

  // =================== VÉDŐKORLÁTOK ===================
  async devDb() { return !!(await this.db.selectFrom('fivem_dev_db').select('id').executeTakeFirst()); }
  private async guard() {
    if (!fivemAllowed()) throw forbidden('FIVEM_DISABLED', 'A FiveM fejlesztői adapter ki van kapcsolva (FIVEM_PREVIEW=on kell, éles környezetben tilos).');
    if (!(await this.devDb())) throw forbidden('FIVEM_NOT_DEV_DB', 'Ez nem megjelölt FiveM-tesztadatbázis – a FiveM-adapter itt semmilyen adathoz nem fér hozzá.');
  }
  /** aláírt FiveM-szerver hitelesítése (a Game Bridge HMAC-ja, csak FIVEM_DEV módú kliens) */
  async auth(h: Record<string, any>, raw: any) {
    await this.guard();
    const c = await this.bridge.authenticate(h, raw);
    if (c.mode !== 'FIVEM_DEV') throw forbidden('FIVEM_CLIENT_REQUIRED', 'Ehhez FIVEM_DEV módú bridge-kliens kell.');
    // CORE 12.1: visszajátszás elleni védelem. Az aláírás a törzset fedi, így a törzsbeli _nonce nem cserélhető ki;
    // egy elfogott, érvényes kérés az időablakon (300 mp) belül sem küldhető el újra. A műveletek ezen felül actionId szerint idempotensek.
    let nonce: string | undefined;
    try { const b = JSON.parse(String(raw ?? '')); nonce = typeof b?._nonce === 'string' ? b._nonce : undefined; } catch { /* a végpont maga jelzi */ }
    if (nonce !== undefined) {
      if (!/^[A-Za-z0-9_-]{12,64}$/.test(nonce)) throw unauthorized('BRIDGE_NONCE', 'Érvénytelen nonce.');
      const fresh = await this.redis.client.set(`fx:nonce:${c.id}:${nonce}`, '1', 'EX', 330, 'NX');
      if (!fresh) { await this.flag(null, 'REPLAY_BLOCKED', { client: c.key_id, nonce }); throw unauthorized('BRIDGE_REPLAY', 'Ez a kérés már feldolgozásra került (visszajátszás).'); }
    } else if (config.bridgeRequireNonce) throw unauthorized('BRIDGE_NONCE_REQUIRED', 'A kéréshez egyedi _nonce kell.');
    return c;
  }
  private async flag(sessionId: string | null, kind: string, data: any, t?: any) {
    await (t || this.db).insertInto('fivem_flags').values({ session_id: sessionId, kind, data: JSON.stringify(ser(data)) }).execute().catch(() => null);
    this.log.warn(`flag ${kind} session=${sessionId} ${JSON.stringify(ser(data)).slice(0, 300)}`);
  }

  // =================== WEBES FIÓKPÁROSÍTÁS (felhasználói JWT) ===================
  async pairCode(u: AuthUser) {
    await this.guard();
    const usr = await this.db.selectFrom('users').select(['role']).where('id', '=', u.id).executeTakeFirstOrThrow();
    if (usr.role === 'APPLICANT') throw forbidden('NOT_WHITELISTED', 'Párosítókódot csak elfogadott (whitelistes) fiók kérhet.');
    const recent = Number((await sql<any>`SELECT count(*)::int n FROM fivem_pair_codes WHERE user_id = ${u.id} AND created_at > now() - interval '10 minutes'`.execute(this.db)).rows[0].n);
    if (recent >= 5) throw conflict('TOO_MANY_CODES', 'Túl sok kód 10 percen belül – várj egy kicsit.');
    const raw = Array.from({ length: 8 }, () => ALPHA[randomInt(0, ALPHA.length)]).join('');
    const ttl = await this.settings.int('fivem_pair_ttl_s');
    const expiresAt = new Date(Date.now() + ttl * 1000);
    await this.db.updateTable('fivem_pair_codes').set({ used_at: new Date() }).where('user_id', '=', u.id).where('used_at', 'is', null).execute();   // a korábbi, fel nem használt kód érvénytelen
    await this.db.insertInto('fivem_pair_codes').values({ user_id: u.id, code_hash: hashCode(raw), expires_at: expiresAt }).execute();
    await this.k.audit.log('fivem.pair_code', { actor: u.id, targetType: 'user', targetId: u.id, data: { ttl } });
    return { code: `${raw.slice(0, 4)}-${raw.slice(4)}`, expiresAt, ttlSeconds: ttl, howTo: 'A FiveM-szerveren a csatlakozáskor megjelenő ablakba, vagy a /parosit <kód> paranccsal add meg. Egyszer használható.' };
  }
  async linkStatus(u: AuthUser) {
    const dev = fivemAllowed() && (await this.devDb());
    const l = dev ? await this.db.selectFrom('fivem_links').select(['linked_at']).where('user_id', '=', u.id).where('revoked_at', 'is', null).executeTakeFirst() : null;
    const s = dev ? await this.db.selectFrom('fivem_sessions').select(['status', 'started_at', 'last_seen_at']).where('user_id', '=', u.id).where('status', '<>', 'ENDED').executeTakeFirst() : null;
    return { enabled: dev, linked: !!l, linkedAt: l?.linked_at || null, session: s || null };
  }
  async unlink(u: AuthUser) {
    await this.guard();
    const r = await this.db.updateTable('fivem_links').set({ revoked_at: new Date(), revoke_reason: 'Felhasználó bontotta (web)' }).where('user_id', '=', u.id).where('revoked_at', 'is', null).executeTakeFirst();
    await this.db.updateTable('fivem_sessions').set({ status: 'ENDED', ended_at: new Date(), end_reason: 'UNLINKED' }).where('user_id', '=', u.id).where('status', '<>', 'ENDED').execute();
    await this.k.audit.log('fivem.unlink', { actor: u.id, targetType: 'user', targetId: u.id, data: {} });
    return { ok: true, removed: Number(r.numUpdatedRows) };
  }

  // =================== MUNKAMENET (aláírt FiveM-szerver) ===================
  private async userGate(userId: string) {
    const usr = await this.db.selectFrom('users').select(['id', 'role', 'username', 'is_test']).where('id', '=', userId).executeTakeFirst();
    if (!usr) throw notFound('USER_NOT_FOUND', 'A párosított fiók nem létezik.');
    if (usr.role === 'APPLICANT') throw forbidden('NOT_WHITELISTED', 'A fiókod még nincs elfogadva (whitelist).');
    const ban = await sql<any>`SELECT reason, expires_at FROM bans WHERE user_id = ${userId} AND lifted_at IS NULL AND (expires_at IS NULL OR expires_at > now()) LIMIT 1`.execute(this.db);
    if (ban.rows[0]) throw forbidden('BANNED', `A fiók tiltva: ${ban.rows[0].reason}`);
    return usr;
  }
  private async characters(userId: string) {
    return (await sql<any>`SELECT c.public_id AS id, c.first_name, c.last_name, c.status, c.gender, s.pos FROM characters c LEFT JOIN fivem_char_state s ON s.character_id = c.id
      WHERE c.user_id = ${userId} AND c.status = 'ACTIVE' ORDER BY c.created_at`.execute(this.db)).rows.map((r: any) => ({ id: r.id, name: `${r.last_name} ${r.first_name}`, gender: r.gender, hasPosition: !!r.pos }));
  }
  /** csatlakozás: ha az azonosító nincs párosítva → PAIR_REQUIRED; egyébként whitelist, tiltás és párhuzamos munkamenet ellenőrzése */
  async connect(client: any, d: { identifier: string; src: number; name?: string; probe?: boolean }) {
    const ih = hashId(String(d.identifier || ''));
    if (!/^license2?:[0-9a-f]{20,64}$/i.test(String(d.identifier || ''))) throw bad('BAD_IDENTIFIER', 'Érvénytelen FiveM license-azonosító.');
    const link = await this.db.selectFrom('fivem_links').select(['user_id']).where('identifier_hash', '=', ih).where('revoked_at', 'is', null).executeTakeFirst();
    if (!link) return { status: 'PAIR_REQUIRED', message: 'A FiveM-fiókod még nincs NEMESIS-fiókhoz kötve. A weboldalon (Fiók → FiveM-párosítás) kérj kódot.' };
    if (d.probe) return this.probe(link.user_id);   // csatlakozási előellenőrzés (playerConnecting): munkamenetet nem nyit
    return this.openSession(client, link.user_id, Number(d.src));
  }
  private async probe(userId: string) {
    const usr = await this.userGate(userId);
    const timeout = await this.settings.int('fivem_session_timeout_s');
    const cur = await this.db.selectFrom('fivem_sessions').select(['id', 'last_seen_at']).where('user_id', '=', userId).where('status', '<>', 'ENDED').executeTakeFirst();
    if (cur && Date.now() - new Date(cur.last_seen_at).getTime() < timeout * 1000) throw conflict('SESSION_ACTIVE', 'Ezzel a NEMESIS-fiókkal már van aktív játékmenet. Egyszerre csak egy engedélyezett.');
    return { status: 'LINKED', account: usr.username };
  }
  private async openSession(client: any, userId: string, src: number) {
    const usr = await this.userGate(userId);
    if (!Number.isInteger(src) || src < 1 || src > 65535) throw bad('BAD_SRC', 'Érvénytelen játékos-azonosító.');
    const timeout = await this.settings.int('fivem_session_timeout_s');
    return this.k.dbs.tx(async (t: any) => {
      await this.k.keyLock(t, `fivem-user:${userId}`);
      const cur = await t.selectFrom('fivem_sessions').selectAll().where('user_id', '=', userId).where('status', '<>', 'ENDED').forUpdate().executeTakeFirst();
      if (cur) {
        const fresh = Date.now() - new Date(cur.last_seen_at).getTime() < timeout * 1000;
        if (fresh && !(cur.client_id === client.id && cur.server_src === src)) return { status: 'PARALLEL', existing: cur.id, existingSrc: cur.server_src } as any;
        await t.updateTable('fivem_sessions').set({ status: 'ENDED', ended_at: new Date(), end_reason: fresh ? 'RECONNECT' : 'TIMEOUT' }).where('id', '=', cur.id).execute();
        await t.updateTable('fivem_vehicle_state').set({ spawned_session: null }).where('spawned_session', '=', cur.id).execute();
      }
      const s = await t.insertInto('fivem_sessions').values({ client_id: client.id, user_id: userId, server_src: src }).returning(['id']).executeTakeFirstOrThrow();
      await this.k.audit.log('fivem.session_open', { actor: userId, targetType: 'fivem_session', targetId: s.id, data: { src } }, t);
      return { status: 'OK', sessionId: s.id, account: usr.username, characters: await this.characters(userId) };
    }).then(async (r: any) => {
      if (r.status !== 'PARALLEL') return r;
      await this.flag(r.existing, 'PARALLEL_SESSION', { src, existingSrc: r.existingSrc });
      throw conflict('SESSION_ACTIVE', 'Ezzel a NEMESIS-fiókkal már van aktív játékmenet. Egyszerre csak egy engedélyezett.');
    });
  }
  /** párosítás: rövid élettartamú, egyszer használatos kód + a szerver által kiolvasott license-azonosító */
  async pair(client: any, d: { identifier: string; code: string; src: number; open?: boolean }) {
    const ident = String(d.identifier || '');
    if (!/^license2?:[0-9a-f]{20,64}$/i.test(ident)) throw bad('BAD_IDENTIFIER', 'Érvénytelen FiveM license-azonosító.');
    const ih = hashId(ident);
    const fails = Number((await sql<any>`SELECT count(*)::int n FROM fivem_pair_attempts WHERE identifier_hash = ${ih} AND NOT ok AND at > now() - interval '15 minutes'`.execute(this.db)).rows[0].n);
    if (fails >= 5) throw forbidden('PAIR_LOCKED', 'Túl sok hibás kód – 15 percig nem próbálkozhatsz.');
    const userId = await this.k.dbs.tx(async (t: any) => {
      const row = await t.updateTable('fivem_pair_codes').set({ used_at: new Date() }).where('code_hash', '=', hashCode(String(d.code || ''))).where('used_at', 'is', null).where('expires_at', '>', new Date())
        .returning(['user_id']).executeTakeFirst();
      if (!row) return null;
      const other = await t.selectFrom('fivem_links').select(['user_id']).where('identifier_hash', '=', ih).where('revoked_at', 'is', null).executeTakeFirst();
      if (other && other.user_id !== row.user_id) throw conflict('IDENTIFIER_LINKED', 'Ez a FiveM-fiók már egy másik NEMESIS-fiókhoz van kötve (a webes fiókban bontható).');
      if (!other) {
        await t.updateTable('fivem_links').set({ revoked_at: new Date(), revoke_reason: 'Új FiveM-azonosítóval párosítva' }).where('user_id', '=', row.user_id).where('revoked_at', 'is', null).execute();
        await t.insertInto('fivem_links').values({ user_id: row.user_id, identifier_hash: ih }).execute();
      }
      await this.k.audit.log('fivem.pair', { actor: row.user_id, targetType: 'user', targetId: row.user_id, data: { client: client.key_id } }, t);
      return row.user_id as string;
    });
    await this.db.insertInto('fivem_pair_attempts').values({ identifier_hash: ih, ok: !!userId }).execute();
    if (!userId) throw forbidden('PAIR_INVALID', 'A kód hibás, lejárt vagy már felhasználták.');
    if (d.open === false) { const u = await this.userGate(userId); return { status: 'PAIRED', account: u.username }; }
    return this.openSession(client, userId, Number(d.src));
  }
  private async session(client: any, id: string, needChar = true) {
    if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) throw bad('BAD_SESSION', 'Hiányzó munkamenet.');
    const s = await this.db.selectFrom('fivem_sessions as s').innerJoin('users as u', 'u.id', 's.user_id').leftJoin('characters as c', 'c.id', 's.character_id')
      .select(['s.id', 's.client_id', 's.user_id', 's.character_id', 's.server_src', 's.status', 's.last_seen_at', 's.spawned_at', 's.pos', 's.pos_at', 'u.role', 'c.public_id as cid', 'c.status as cstatus'])
      .where('s.id', '=', id).executeTakeFirst();
    if (!s || s.status === 'ENDED') throw forbidden('SESSION_ENDED', 'A munkamenet lezárult – csatlakozz újra.');
    if (s.client_id !== client.id) { await this.flag(s.id, 'FOREIGN_CLIENT', { client: client.key_id }); throw forbidden('SESSION_FOREIGN', 'A munkamenet másik szerverhez tartozik.'); }
    if (needChar && (!s.character_id || s.status !== 'PLAYING')) throw conflict('NO_CHARACTER', 'Előbb válassz karaktert.');
    if (needChar && s.cstatus !== 'ACTIVE') throw forbidden('CHARACTER_INACTIVE', 'A karakter nem aktív.');
    const u: AuthUser = { id: s.user_id, role: s.role, sid: `fivem:${s.id}` } as any;
    return { s, u };
  }
  /** karakterválasztás → spawnpont (utolsó mentett pozíció vagy az érkezési pont) + teljes állapot */
  async select(client: any, d: { sessionId: string; characterId: string }) {
    const { s, u } = await this.session(client, d.sessionId, false);
    const ch = await this.db.selectFrom('characters').select(['id', 'public_id', 'first_name', 'last_name', 'status', 'gender']).where('user_id', '=', s.user_id)
      .where((eb: any) => eb.or([eb('public_id', '=', String(d.characterId || '').toUpperCase()), eb(sql`id::text`, '=', String(d.characterId || ''))])).executeTakeFirst();
    if (!ch) throw forbidden('NOT_YOUR_CHARACTER', 'Ez nem a te karaktered.');
    if (ch.status !== 'ACTIVE') throw forbidden('CHARACTER_INACTIVE', 'A karakter nem aktív.');
    const busy = await this.db.selectFrom('fivem_sessions').select('id').where('character_id', '=', ch.id).where('status', '<>', 'ENDED').where('id', '<>', s.id).executeTakeFirst();
    if (busy) throw conflict('CHARACTER_IN_USE', 'Ez a karakter már játékban van.');
    const st = await this.db.selectFrom('fivem_char_state').select(['pos']).where('character_id', '=', ch.id).executeTakeFirst();
    const sp = point('SPAWN_LEGIO')!;
    const spawn = isPos(st?.pos) ? st!.pos : { x: sp.x, y: sp.y, z: sp.z, h: sp.h ?? 0 };
    await this.db.updateTable('fivem_sessions').set({ character_id: ch.id, status: 'PLAYING', spawned_at: new Date(), pos: JSON.stringify(spawn), pos_at: new Date(), last_seen_at: new Date() }).where('id', '=', s.id).execute();
    await this.vitals.onPresence(ch.id).catch(() => null);
    const state = await this.stateOf(u, ch.public_id);
    return { ok: true, character: { id: ch.public_id, name: `${ch.last_name} ${ch.first_name}`, gender: ch.gender }, spawn, state };
  }
  /** teljes HUD-/telefon-állapot a meglévő szolgáltatásokból (valódi egyenlegek) */
  private async stateOf(u: AuthUser, cid: string) {
    const [sum, vit, inv] = await Promise.all([this.eco.summary(u, cid), this.vitals.view(u, cid).catch(() => null), this.inv.view(u, cid).catch(() => ({ items: [] }))]);
    const acc = (k: string) => sum.accounts.find((a: any) => a.kind === k)?.balance || '0';
    return ser({ money: { cash: acc('CASH'), bank: acc('CHECKING'), savings: acc('SAVINGS'), total: sum.total }, vitals: vit, inventory: (inv as any).items?.filter((i: any) => true).slice(0, 60) || [] });
  }
  /** szívverés: szerveroldali pozíció (hihetőség-ellenőrzéssel), műszakaktivitás, üzemanyag-csökkenés; a HUD friss adatai */
  async heartbeat(client: any, d: { sessionId: string; pos: Pos; vehicle?: { id?: string } }) {
    const { s, u } = await this.session(client, d.sessionId);
    let accepted = true;
    if (isPos(d.pos)) accepted = await this.plausible(s, d.pos, 'HEARTBEAT');
    if (accepted && isPos(d.pos)) {
      await this.db.updateTable('fivem_sessions').set({ pos: JSON.stringify(d.pos), pos_at: new Date(), last_seen_at: new Date() }).where('id', '=', s.id).execute();
      await sql`INSERT INTO fivem_char_state(character_id, pos, updated_at) VALUES (${s.character_id}, ${JSON.stringify(d.pos)}::jsonb, now())
        ON CONFLICT (character_id) DO UPDATE SET pos = EXCLUDED.pos, updated_at = now()`.execute(this.db);
    } else await this.db.updateTable('fivem_sessions').set({ last_seen_at: new Date() }).where('id', '=', s.id).execute();
    // üzemanyag: a fogyasztást a SZERVER számolja a hihetőnek elfogadott, szerveroldali pozíciók közti távolságból (a kliens nem adhatja meg);
    // növelni csak fizetve (fuel.buy) lehet
    if (accepted && d.vehicle?.id && isPos(d.pos) && isPos(s.pos)) {
      const v = await this.db.selectFrom('fivem_vehicle_state as f').innerJoin('vehicles as v', 'v.id', 'f.vehicle_id').select(['f.vehicle_id', 'f.fuel_pct', 'v.model_code'])
        .where(sql`f.vehicle_id::text`, '=', String(d.vehicle.id)).where('f.spawned_session', '=', s.id).executeTakeFirst();
      const m = v && VEHICLE_MAP[v.model_code];
      if (m) {
        const km = dist2d(s.pos, d.pos) / 1000, usedPct = (km * m.lPer100 / 100) / m.tankL * 100;
        if (usedPct > 0) await sql`UPDATE fivem_vehicle_state SET fuel_pct = GREATEST(0, fuel_pct - ${Math.round(usedPct * 100) / 100}), updated_at = now() WHERE vehicle_id = ${v.vehicle_id}`.execute(this.db);
        // CORE 10.0: a szerver által mért km a Vehicle Engine 2.0-ba (km-óra, fogyasztás, kopás) – egész km-enként, idempotens eseményazonosítóval
        const acc = (this.kmAcc.get(v.vehicle_id) || 0) + km;
        if (acc >= 1) {
          const whole = Math.floor(acc); this.kmAcc.set(v.vehicle_id, acc - whole);
          const cur = await this.db.selectFrom('vehicles').select(['mileage_km']).where('id', '=', v.vehicle_id).executeTakeFirst();
          const r: any = await this.v2.telemetry(s.character_id, { vehicleId: v.vehicle_id, odometerKm: Number(cur.mileage_km) + whole, eventRef: `fivem:${s.id}:${Date.now()}` }, 'FIVEM_DEV').catch((e: any) => ({ ok: false, err: e?.response?.code }));
          if (r?.ok && Number.isFinite(r.fuelL)) {
            const tank = (await this.db.selectFrom('vehicle_models').select(['tank_l']).where('code', '=', v.model_code).executeTakeFirst())?.tank_l;
            if (Number(tank) > 0) await sql`UPDATE fivem_vehicle_state SET fuel_pct = ${Math.min(100, Math.round((r.fuelL / Number(tank)) * 10000) / 100)}, updated_at = now() WHERE vehicle_id = ${v.vehicle_id}`.execute(this.db);
          }
        } else this.kmAcc.set(v.vehicle_id, acc);
      }
    }
    // műszak-aktivitás percenként (a Job Engine percvödrös, idempotens – bért csak az igazolt aktív perc ad)
    const last = this.lastActivity.get(s.id) || 0;
    if (Date.now() - last >= 60000) { this.lastActivity.set(s.id, Date.now()); await this.wf.activity(s.character_id, { minutes: 1, activity: 'FIVEM' }, 'GAME_BRIDGE').catch(() => null); }
    const fuel = d.vehicle?.id ? await this.db.selectFrom('fivem_vehicle_state').select(['fuel_pct']).where(sql`vehicle_id::text`, '=', String(d.vehicle.id)).where('spawned_session', '=', s.id).executeTakeFirst() : null;
    return { ok: true, positionAccepted: accepted, vehicleFuelPct: fuel ? Number(fuel.fuel_pct) : null, state: await this.stateOf(u, s.cid) };
  }
  /** a szerver által kiolvasott pozíció hihető-e az előzőhöz képest (teleport / sebességcsalás ellen) */
  private async plausible(s: any, pos: Pos, ctx: string) {
    if (!isPos(s.pos) || !s.pos_at) return true;
    const dt = Math.max(0.5, (Date.now() - new Date(s.pos_at).getTime()) / 1000);
    const maxV = await this.settings.int('fivem_max_speed_ms');
    const justSpawned = s.spawned_at && Date.now() - new Date(s.spawned_at).getTime() < 20000;
    const dd = dist2d(s.pos, pos);
    if (!justSpawned && dd > maxV * dt + 30) { await this.flag(s.id, 'IMPLAUSIBLE_MOVE', { ctx, dist: Math.round(dd), dt: Math.round(dt), from: s.pos, to: pos }); return false; }
    return true;
  }
  async end(client: any, d: { sessionId: string; pos?: Pos; reason?: string }) {
    const { s } = await this.session(client, d.sessionId, false);
    if (s.character_id && isPos(d.pos) && (await this.plausible(s, d.pos, 'END')))
      await sql`INSERT INTO fivem_char_state(character_id, pos, updated_at) VALUES (${s.character_id}, ${JSON.stringify(d.pos)}::jsonb, now()) ON CONFLICT (character_id) DO UPDATE SET pos = EXCLUDED.pos, updated_at = now()`.execute(this.db);
    await this.db.updateTable('fivem_sessions').set({ status: 'ENDED', ended_at: new Date(), end_reason: String(d.reason || 'QUIT').slice(0, 60) }).where('id', '=', s.id).execute();
    await this.db.updateTable('fivem_vehicle_state').set({ spawned_session: null }).where('spawned_session', '=', s.id).execute();
    // munkajárművel járt taxis/kamionos: elérhetőség lezárása (a műszakot a Job Engine elévülési söprése zárja)
    if (s.character_id) await this.db.updateTable('wf_availability').set({ status: 'OFFLINE', updated_at: new Date() }).where('character_id', '=', s.character_id).execute().catch(() => null);
    this.lastActivity.delete(s.id);
    // CORE 13.0: a NUI-hoz kiadott, munkamenethez kötött API-munkamenet visszavonása
    const nuiSid = await this.redis.client.get(`fx:nuisess:${s.id}`);
    if (nuiSid) { await this.db.updateTable('sessions').set({ revoked_at: new Date(), revoke_reason: 'FIVEM_END' }).where('id', '=', nuiSid).execute(); await this.redis.client.del(`fx:nuisess:${s.id}`, `sess:${nuiSid}`); }
    return { ok: true };
  }

  // =============================== CORE 13.0 – NUI-adapter ===============================
  /** Rövid élettartamú hozzáférés a játékos saját jogosultságával, a FiveM-munkamenethez kötött API-munkamenettel (a munkamenet végén visszavonva). */
  private async nuiToken(s: any) {
    const k = `fx:nuisess:${s.id}`;
    let sid = await this.redis.client.get(k);
    if (!sid) {
      const row = await this.db.insertInto('sessions').values({ user_id: s.user_id, refresh_hash: createHash('sha256').update(randomBytes(32)).digest('hex'), user_agent: `FiveM NUI (munkamenet ${s.id})`.slice(0, 300), ip: '127.0.0.1', expires_at: new Date(Date.now() + 12 * 3600_000) }).returning('id').executeTakeFirstOrThrow();
      sid = row.id as string; await this.redis.client.set(k, sid, 'EX', 12 * 3600);
    }
    return this.jwt.signAsync({ sub: s.user_id, role: s.role, sid }, { expiresIn: 120 });
  }
  /** Az engedélylistás művelet végrehajtása a MEGLÉVŐ végponton. A kliens nem választhat karaktert, útvonalat vagy pozíciót. */
  private async uiCall(client: any, s: any, d: { actionId: string; data?: any }) {
    const p = d.data || {}; const opName = String(p.op || ''); const op = UI_OPS[opName];
    if (!op) { await this.flag(s.id, 'UI_OP_UNKNOWN', { op: opName.slice(0, 60) }); throw forbidden('UI_OP_UNKNOWN', 'Ismeretlen vagy nem engedélyezett felületi művelet.'); }
    if (!(await this.redis.hit(`fx:ui:${s.id}`, 40, 5))) throw new HttpException({ code: 'UI_RATE', message: 'Túl sok felületi kérés – lassíts.' }, 429);
    if (!s.cid && !PRE_CHAR_OPS.has(opName)) throw conflict('NO_CHARACTER', 'Előbb válassz karaktert.');
    let path = op.p.replace(':cid', encodeURIComponent(s.cid || ''));
    if (path.includes(':x')) { const x = String(p.x ?? ''); if (!UI_PARAM.test(x)) throw bad('UI_BAD_PARAM', 'Érvénytelen azonosító.'); path = path.replace(':x', encodeURIComponent(x)); }
    const q = new URLSearchParams();
    const qin = p.query && typeof p.query === 'object' && !Array.isArray(p.query) ? p.query : {};
    for (const [k, v] of Object.entries(qin).slice(0, 20)) {
      if (!/^[A-Za-z0-9_]{1,40}$/.test(k) || ['characterId', 'character', 'cid'].includes(k) || !['string', 'number', 'boolean'].includes(typeof v)) continue;
      q.set(k, String(v).slice(0, 200));
    }
    let body: any = undefined;
    if (op.m !== 'GET') {
      const b = p.body && typeof p.body === 'object' && !Array.isArray(p.body) ? { ...p.body } : {};
      delete b.characterId; delete b.character; delete b.cid;
      for (const k of op.strip || []) delete b[k];
      if (op.near === 'to') await this.requireNear(s, String(b.to || ''));
      if (JSON.stringify(b).length > 32_000) throw bad('UI_BODY_TOO_LARGE', 'Túl nagy kérés.');
      // az idempotencia-kulcs a FiveM-művelethez kötött (ismételt kézbesítéskor ugyanaz) – a kliens értékét felülírjuk
      if ('idempotencyKey' in b) b.idempotencyKey = `nui:${client.id}:${d.actionId}`.slice(0, 120);
      if (op.pos === 'map112') Object.assign(b, await this.mapPosOf(s));
      if (op.ch.includes('b')) b.characterId = s.cid;
      body = b;
    }
    if (op.ch.includes('q')) q.set('characterId', s.cid);
    const srv: any = this.host.httpAdapter.getHttpServer(); const addr = srv?.address?.();
    if (!addr || typeof addr !== 'object') throw new HttpException({ code: 'UI_UNAVAILABLE', message: 'A felületi kiszolgáló nem fogad kérést.' }, 503);
    const url = `http://127.0.0.1:${addr.port}/api${path}${q.toString() ? '?' + q.toString() : ''}`;
    const r = await fetch(url, { method: op.m, headers: { authorization: `Bearer ${await this.nuiToken(s)}`, 'content-type': 'application/json', 'x-nemesis-nui': opName }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text(); let json: any = null; try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text.slice(0, 200) }; }
    if (!r.ok) throw new HttpException(json && typeof json === 'object' ? json : { code: 'UI_ERROR', message: String(text).slice(0, 200) }, r.status);
    return json;
  }
  /** Átadás csak közeli játékosnak: mindkét fél aktív FiveM-munkamenete, friss (≤30 mp) szerveroldali pozíció, távolság ≤ 5 m. */
  private async requireNear(s: any, targetCid: string) {
    if (!/^NB-\d{1,9}$/i.test(targetCid)) throw bad('TARGET_REQUIRED', 'Válassz egy közeli játékost.');
    if (targetCid.toUpperCase() === String(s.cid).toUpperCase()) throw bad('TARGET_SELF', 'Saját magadnak nem adhatsz át tárgyat.');
    const t = await this.db.selectFrom('fivem_sessions as f').innerJoin('characters as c', 'c.id', 'f.character_id').select(['f.pos', 'f.pos_at'])
      .where('c.public_id', '=', targetCid.toUpperCase()).where('f.status', '=', 'PLAYING').executeTakeFirst();
    const fresh = (x: any) => x && Date.now() - new Date(x).getTime() <= 30_000;
    if (!t || !isPos(t.pos) || !isPos(s.pos) || !fresh(t.pos_at) || !fresh(s.pos_at) || dist2d(t.pos, s.pos) > 5 || Math.abs((t.pos as any).z - (s.pos as any).z) > 3) {
      await this.flag(s.id, 'GIVE_NOT_NEAR', { target: targetCid });
      throw forbidden('TARGET_NOT_NEAR', 'A címzett nincs a közeledben (legfeljebb 5 m).');
    }
  }
  /** 112: a hívás helyét a SZERVER adja meg – az utolsó hitelesített pozícióhoz legközelebbi leképezett magyar helyszín (a kliens nem adhat meg koordinátát). */
  private async mapPosOf(s: any) {
    const pos = s.pos as Pos | null;
    if (isPos(pos)) {
      const rows = (await sql<any>`SELECT m.entity, m.entity_code, m.x AS fx, m.y AS fy, COALESCE(b.x, pl.x, pt.x) AS mx, COALESCE(b.y, pl.y, pt.y) AS my, COALESCE(b.address, pl.address, b.name_hu, pl.name_hu) AS addr
        FROM world_platform_map m LEFT JOIN world_buildings b ON m.entity='BUILDING' AND b.code=m.entity_code LEFT JOIN world_places pl ON m.entity='PLACE' AND pl.code=m.entity_code
        LEFT JOIN world_points pt ON m.entity='POINT' AND pt.code=m.entity_code WHERE m.platform='FIVEM'`.execute(this.db)).rows;
      let best: any = null, bd = Infinity;
      for (const r of rows) { const dd = Math.hypot(Number(r.fx) - pos.x, Number(r.fy) - pos.y); if (dd < bd && r.mx != null) { bd = dd; best = r; } }
      if (best && bd <= 400) return { x: Number(best.mx), y: Number(best.my), address: `${best.addr || best.entity_code} környéke (FiveM-leképezés, kb. ${Math.round(bd)} m)` };
    }
    return { x: 550, y: 550, address: 'Ismeretlen helyszín (FiveM – nincs leképezett hely a közelben)' };
  }
  /** nyilvános, titokmentes katalógus a FiveM-szervernek (blipek, pontok); a döntést mindig az API hozza */
  async info() {
    const c = catalog();
    // CORE 13.0: valós szerveradatok a betöltőképernyőnek (verzió, online játékosok, API-idő)
    const online = Number((await sql<any>`SELECT count(*)::int n FROM fivem_sessions WHERE status='PLAYING' AND last_seen_at > now() - interval '2 minutes'`.execute(this.db)).rows[0]?.n || 0);
    return { points: c.points, taxiPoints: c.taxi, truckPoints: c.truck, vehicles: VEHICLE_MAP, workVehicles: WORK_VEHICLES,
      server: { engine: ENGINE_VERSION, onlinePlayers: online, apiTime: new Date().toISOString(), uiOps: Object.keys(UI_OPS).length } };
  }

  // =================== MŰVELETEK ===================
  /** egységes, idempotens műveletkezelő: (kliens, actionId) szerint ismétlés = ugyanaz az eredmény, nincs dupla jutalom */
  async action(client: any, d: { sessionId: string; actionId: string; action: string; pos?: Pos; data?: any }) {
    if (!/^[A-Za-z0-9:_.-]{8,100}$/.test(String(d.actionId || ''))) throw bad('BAD_ACTION_ID', 'actionId: 8–100 karakter.');
    // CORE 13.0: karakterválasztás előtt csak a PRE_CHAR_OPS felületi műveletek kérhetők (karakterlista, létrehozás, jogosultság)
    const preChar = d.action === 'ui.call' && PRE_CHAR_OPS.has(String(d.data?.op));
    const { s, u } = await this.session(client, d.sessionId, !preChar);
    if (!preChar && d.action === 'ui.call' && !s.cid) throw conflict('NO_CHARACTER', 'Előbb válassz karaktert.');
    // CORE 13.0: a NUI olvasási kérései (GET) nem írnak műveletnaplót (gyakori frissítés) – az írási kérések a szokásos idempotens úton mennek
    if (d.action === 'ui.call' && UI_OPS[String(d.data?.op)]?.m === 'GET') {
      try { return { replayed: false, status: 'OK', result: ser(await this.uiCall(client, s, d)), error: null }; }
      catch (e: any) { return { replayed: false, status: 'REJECTED', result: null, error: `${e?.response?.code || 'ERROR'}: ${e?.response?.message || e.message}`.slice(0, 500) }; }
    }
    const prev = await this.db.selectFrom('fivem_actions').selectAll().where('client_id', '=', client.id).where('action_id', '=', d.actionId).executeTakeFirst();
    if (prev) return { replayed: true, status: prev.status, result: prev.result, error: prev.error };
    let status: 'OK' | 'REJECTED' = 'OK', result: any = null, error: string | null = null;
    try {
      if (d.pos !== undefined) {
        if (!isPos(d.pos)) throw bad('BAD_POS', 'Érvénytelen pozíció.');
        if (!(await this.plausible(s, d.pos, d.action))) throw forbidden('POS_IMPLAUSIBLE', 'A jelentett pozíció nem hihető az előzőhöz képest – a művelet elutasítva.');
      }
      result = ser(await this.dispatch(client, s, u, d));
    } catch (e: any) {
      status = 'REJECTED'; error = `${e?.response?.code || 'ERROR'}: ${e?.response?.message || e.message}`.slice(0, 500);
      if (!e?.response) this.log.error(`action ${d.action}: ${e?.stack || e}`);
    }
    try {
      await this.db.insertInto('fivem_actions').values({ client_id: client.id, action_id: d.actionId, session_id: s.id, action: String(d.action).slice(0, 60), status, result: result === null ? null : JSON.stringify(result), error }).execute();
    } catch (e: any) {
      if (e?.code === '23505') { const p = await this.db.selectFrom('fivem_actions').selectAll().where('client_id', '=', client.id).where('action_id', '=', d.actionId).executeTakeFirst(); return { replayed: true, status: p.status, result: p.result, error: p.error }; }
      throw e;
    }
    return { replayed: false, status, result, error };
  }
  private near(pos: Pos | undefined, kinds: string[], extra = 0): FPoint {
    if (!isPos(pos)) throw bad('POS_REQUIRED', 'Ehhez a művelethez szerveroldali pozíció kell.');
    const hit = catalog().points.filter((p) => kinds.includes(p.kind)).find((p) => dist2d(p, pos) <= p.r + extra && Math.abs(p.z - pos.z) < 12);
    if (!hit) throw forbidden('NOT_AT_LOCATION', `Ehhez a megfelelő helyszínen kell lenned (${kinds.join(', ')}).`);
    return hit;
  }
  private key(client: any, d: { actionId: string }) { return `fivem:${client.id}:${d.actionId}`; }
  private amount(v: any) { const s = String(v ?? ''); if (!/^\d{1,12}$/.test(s) || BigInt(s) <= 0n) throw bad('BAD_AMOUNT', 'Pozitív egész összeg kell.'); return BigInt(s); }

  private async dispatch(client: any, s: any, u: AuthUser, d: { action: string; actionId: string; pos?: Pos; data?: any }) {
    const p = d.data || {}, cid = s.cid, key = this.key(client, d);
    switch (d.action) {
      // ---- állapot, telefon, bank ----
      case 'state': return this.stateOf(u, cid);
      // ---- CORE 13.0: engedélylistás NUI-hívás a meglévő végpontokra (ld. ui-ops.ts) ----
      case 'ui.call': return this.uiCall(client, s, d);
      case 'bank.summary': return { summary: await this.eco.summary(u, cid), history: await this.eco.history(u, cid, { limit: 15 }) };
      case 'bank.deposit': this.near(d.pos, ['BANK']); return this.eco.move(u, cid, 'CASH_DEPOSIT', this.amount(p.amount), key);
      case 'bank.withdraw': this.near(d.pos, ['BANK', 'ATM']); return this.eco.move(u, cid, 'CASH_WITHDRAW', this.amount(p.amount), key);
      case 'bank.transfer': return this.eco.transfer(u, cid, { to: String(p.to || ''), amount: this.amount(p.amount), reference: p.reference ? String(p.reference).slice(0, 120) : undefined, idempotencyKey: key });
      case 'phone.state': return { phone: await this.phone.state(u, cid).catch((e: any) => ({ error: e?.response?.code || 'NO_PHONE' })), threads: await this.phone.threads(u, cid).catch(() => ({ items: [] })) };
      case 'phone.messages': return this.phone.messages(u, String(p.threadId || ''), cid);
      case 'phone.send': return this.phone.send(u, { characterId: cid, to: p.to ? [String(p.to)] : undefined, threadId: p.threadId ? String(p.threadId) : undefined, body: String(p.body || '').slice(0, 500), clientId: d.actionId.slice(0, 60) });
      // ---- tárgyak, bolt ----
      case 'inventory': return this.inv.view(u, cid);
      case 'shop.list': { this.near(d.pos, ['GROCERY']); return { items: await this.db.selectFrom('item_catalog').select(['code', 'name', 'category', 'base_price']).where('sold_in_shops', '=', true).where('active', '=', true).where('category', 'in', ['Étel', 'Ital', 'Egészség']).orderBy('category').orderBy('base_price').execute() }; }
      case 'shop.buy': {
        this.near(d.pos, ['GROCERY']);
        const it = await this.db.selectFrom('item_catalog').select(['code', 'category']).where('code', '=', String(p.itemCode || '')).executeTakeFirst();
        if (!it || !['Étel', 'Ital', 'Egészség'].includes(it.category)) throw bad('NOT_SOLD_HERE', 'Ebben a boltban ez nem kapható.');
        return this.inv.shopBuy(u, { characterId: cid, itemCode: it.code, quantity: Math.max(1, Math.min(10, Number(p.quantity) | 0)), payFrom: p.payFrom === 'CHECKING' ? 'CHECKING' : 'CASH', idempotencyKey: key });
      }
      case 'item.use': return this.food.consume(u, { characterId: cid, instanceId: String(p.instanceId || ''), idempotencyKey: key });
      // ---- járművek ----
      case 'vehicle.models': { this.near(d.pos, ['DEALER']); return { items: (await this.db.selectFrom('vehicle_models').select(['code', 'make', 'model', 'class', 'price']).where('active', '=', true).orderBy('price').execute()).filter((m: any) => VEHICLE_MAP[m.code]) }; }
      case 'vehicle.buy': {
        this.near(d.pos, ['DEALER']);
        if (!VEHICLE_MAP[String(p.modelCode)]) throw bad('MODEL_NOT_MAPPED', 'Ez a típus a FiveM-tesztben nem érhető el.');
        const r: any = await this.veh.buyFromDealer(u, { characterId: cid, modelCode: String(p.modelCode), color: p.color ? String(p.color) : undefined, idempotencyKey: key });
        if (r.vehicleId) await sql`INSERT INTO fivem_vehicle_state(vehicle_id, fuel_pct) VALUES (${r.vehicleId}, 35) ON CONFLICT DO NOTHING`.execute(this.db);
        return r;
      }
      case 'vehicle.list': {
        const mine = await this.veh.mine(u, cid);
        const st = await this.db.selectFrom('fivem_vehicle_state').select(['vehicle_id', 'fuel_pct', 'spawned_session']).execute();
        const m = new Map(st.map((x: any) => [x.vehicle_id, x]));
        return { items: mine.items.map((v: any) => ({ ...v, gtaModel: VEHICLE_MAP[v.model?.code]?.model || null, gtaPlate: gtaPlate(v.plate), fuelPct: Number((m.get(v.id) as any)?.fuel_pct ?? 100), out: !!(m.get(v.id) as any)?.spawned_session })) };
      }
      case 'vehicle.spawn': return this.vehSpawn(s, u, d);
      case 'vehicle.store': {
        this.near(d.pos, ['GARAGE', 'DEALER', 'VEH_SPAWN'], 10);
        const v = await this.ownVehicle(s, String(p.vehicleId || ''));
        const r = await this.db.updateTable('fivem_vehicle_state').set({ spawned_session: null, pos: isPos(p.vpos) ? JSON.stringify(p.vpos) : null, updated_at: new Date() }).where('vehicle_id', '=', v.id).where('spawned_session', '=', s.id).executeTakeFirst();
        if (!Number(r.numUpdatedRows)) throw conflict('NOT_OUT', 'Ez a jármű nincs nálad kint.');
        return { ok: true, plate: v.plate };
      }
      case 'fuel.buy': return this.fuelBuy(client, s, u, d);
      // ---- CORE 11.0: magyar eszközcsomagok (nemesis-assets-core, -uniforms, -workwear, -vehicles-*) ----
      case 'hu.assets': return FivemAssetHooks.manifest ? FivemAssetHooks.manifest() : { assets: [] };
      case 'hu.wear': { const r = FivemAssetHooks.uniformCheck ? await FivemAssetHooks.uniformCheck(s.character_id, String(p.item || '').toUpperCase()) : { ok: false, code: 'NOT_AVAILABLE' };
        if (!r.ok) throw forbidden(r.code, r.reason || 'Ezt a ruhát nem veheted fel.'); return r; }
      case 'hu.vehicle.label': { const m = await this.db.selectFrom('vehicle_models').select(['code', 'hu_name', 'make', 'model', 'brand_code', 'institution_code', 'unit_prefix']).where(sql`platform_map->>'fivem'`, '=', String(p.model || '')).execute(); return { items: m }; }
      // ---- CORE 12.0: Hungarian World (nemesis-world, nemesis-hu-demo) – csak publikált verzió; a kliens külön ellenőrzi ----
      case 'hu.world': return FivemAssetHooks.world ? FivemAssetHooks.world() : { version: null, items: [] };
      case 'hu.world.ads': return FivemAssetHooks.worldAds ? FivemAssetHooks.worldAds() : { items: [] };
      case 'hu.world.use': {
        if (!FivemAssetHooks.world || !FivemAssetHooks.worldUse) throw conflict('NOT_AVAILABLE', 'A világréteg nem érhető el.');
        const w = await FivemAssetHooks.world(); const it = (w.items || []).find((x: any) => x.entity === 'POINT' && x.code === String(p.point || '').toUpperCase());
        if (!it) throw notFound('POINT_NOT_MAPPED', 'Ez az interakciós pont nincs a publikált FiveM-világban.');
        if (!isPos(d.pos) || Math.hypot((d.pos as any).x - it.x, (d.pos as any).y - it.y) > 8) throw forbidden('TOO_FAR', 'Túl messze vagy az interakciós ponttól (szerveroldali pozíció).');
        const ch = await this.db.selectFrom('characters').select('public_id').where('id', '=', s.character_id).executeTakeFirstOrThrow();
        return FivemAssetHooks.worldUse(u, ch.public_id, it.buildingCode, it.code);
      }
      case 'hu.showroom': {   // csak fejlesztői környezet (FIVEM_PREVIEW=on és FIVEM_DEV_SHOWROOM=on), csak teszt-fiók
        if (process.env.FIVEM_DEV_SHOWROOM !== 'on') throw forbidden('SHOWROOM_DISABLED', 'A bemutatóhelyszín csak fejlesztői környezetben érhető el.');
        if (!(await this.db.selectFrom('users').select('is_test').where('id', '=', u.id).executeTakeFirst())?.is_test) throw forbidden('TEST_ACCOUNT_ONLY', 'Csak teszt-fiókkal.');
        const v = await this.db.selectFrom('vehicle_models').select(['code', 'hu_name', 'platform_map', 'unit_prefix', 'livery_asset', 'segment']).where('segment', '=', 'SZOLGALATI').orderBy('code').execute();
        const w = await this.db.selectFrom('clothing_defs as d').innerJoin('item_catalog as i', 'i.code', 'd.item_code').select(['d.item_code', 'i.name', 'd.role_hu', 'd.game_model_ref', 'd.game_model_verified']).where('d.role_hu', 'is not', null).orderBy('d.item_code').execute();
        return { vehicles: v, wear: w }; }
      // ---- munka (taxi, kamion) ----
      case 'duty.start': return this.dutyStart(s, u, d);
      case 'duty.end': return this.dutyEnd(s, u, d);
      case 'job.board': return this.jobBoard(s, u, d);
      case 'job.claim': return this.jobClaim(s, u, d);
      case 'job.progress': return this.jobProgress(s, u, d);
      case 'job.mine': return this.wf.mine(u, cid);
      // ---- fiktív bűnügyi esemény (videojátékos fejtörő) ----
      case 'crime.start': return this.crimeStart(s, u, d);
      case 'crime.step': return this.crimeStep(s, u, d);
      case 'crime.guess': return this.crime.guess(u, { characterId: cid, run: String(p.run || ''), guess: Array.isArray(p.guess) ? p.guess.map((x: any) => Number(x)) : [] });
      case 'crime.submit': return this.crime.submit(u, { characterId: cid, run: String(p.run || ''), interactionId: String(p.interactionId || ''), answer: p.answer });
      case 'crime.mine': return this.crime.mine(u, cid);
      case 'crime.view': { const id = String(p.run || '').toUpperCase(); const part = await this.db.selectFrom('crime_run_participants as p').innerJoin('crime_runs as r', 'r.id', 'p.run_id').select('p.id').where('r.public_id', '=', id).where('p.character_id', '=', s.character_id).executeTakeFirst(); if (!part) throw forbidden('NOT_PARTICIPANT', 'Nem vagy résztvevője ennek az eseménynek.'); return { run: id, ...(await this.runView(id)) }; }
      // ---- rendőrség (alap) ----
      case 'police.duty': {
        this.near(d.pos, ['POLICE', 'POLICE_VEH']);
        return p.on === false ? this.inst.dutyEnd(null, { characterId: cid }, s.character_id) : this.inst.dutyStart(null, { characterId: cid, institutionId: 'RENDORSEG' }, 'GAME_BRIDGE', s.character_id);
      }
      case 'police.idcheck': {
        const tg = await this.targetNear(client, s, d, 6);
        const a: any = await this.custody.open(u, { characterId: cid, subject: tg.cid, legalBasisKind: 'IGAZOLTATAS', legalBasis: 'IGAZOLTATAS', reason: String(p.reason || 'Igazoltatás közterületen (FiveM-teszt)').slice(0, 300) });
        return { action: a.id, ...(await this.custody.identify(u, a.id, { characterId: cid })) };
      }
      case 'police.arrest': {
        await this.targetNear(client, s, d, 4);
        return this.custody.transition(u, String(p.policeAction || ''), { characterId: cid, to: 'ELFOGVA', reason: String(p.reason || 'Elfogás (FiveM-teszt, fiktív)').slice(0, 300) });
      }
      case 'police.release': {
        return this.custody.release(u, String(p.policeAction || ''), { characterId: cid, reason: String(p.reason || 'Szabadon engedve (FiveM-teszt)').slice(0, 300) });
      }
      case 'police.fine': {
        const tg = await this.targetNear(client, s, d, 8);
        return this.traffic.fine(u, { characterId: cid, target: tg.cid, lawCode: String(p.lawCode || ''), amount: String(this.amount(p.amount)), reason: String(p.reason || 'Szabálysértés (FiveM-teszt, virtuális bírság)').slice(0, 300), plate: p.plate ? String(p.plate) : undefined, idempotencyKey: key });
      }
      default: throw bad('UNKNOWN_ACTION', `Ismeretlen művelet: ${d.action}`);
    }
  }

  // ---------- járművek ----------
  private async ownVehicle(s: any, id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw bad('BAD_VEHICLE', 'Érvénytelen jármű.');
    const v = await this.db.selectFrom('vehicles').select(['id', 'plate', 'model_code', 'owner_character_id', 'status', 'color']).where('id', '=', id).executeTakeFirst();
    // CORE 10.0: tulajdonos vagy érvényes kulcs (pótkulcs, bérlés, tesztvezetés, flotta) birtokosa
    const allowed = v && (v.owner_character_id === s.character_id || (await this.k.dbs.tx((t: any) => this.auto.canUse(t, v.id, s.character_id))));
    if (!allowed) { await this.flag(s.id, 'NOT_OWNER_VEHICLE', { vehicle: id }); throw forbidden('NOT_YOUR_VEHICLE', 'Ez nem a te járműved, és kulcsod sincs hozzá.'); }
    return v;
  }
  private async vehSpawn(s: any, u: AuthUser, d: any) {
    const at = this.near(d.pos, ['GARAGE', 'DEALER', 'VEH_SPAWN'], 10);
    const v = await this.ownVehicle(s, String(d.data?.vehicleId || ''));
    if (['IMPOUNDED', 'SCRAPPED', 'STOLEN'].includes(String(v.status))) throw conflict('VEHICLE_UNAVAILABLE', `A jármű nem vehető ki (${v.status}).`);
    const map = VEHICLE_MAP[v.model_code]; if (!map) throw bad('MODEL_NOT_MAPPED', 'Ennek a típusnak nincs FiveM-megfelelője.');
    await sql`INSERT INTO fivem_vehicle_state(vehicle_id) VALUES (${v.id}) ON CONFLICT DO NOTHING`.execute(this.db);
    const r = await this.db.updateTable('fivem_vehicle_state').set({ spawned_session: s.id, updated_at: new Date() }).where('vehicle_id', '=', v.id)
      .where((eb: any) => eb.or([eb('spawned_session', 'is', null), eb('spawned_session', '=', s.id)])).executeTakeFirst();
    if (!Number(r.numUpdatedRows)) throw conflict('ALREADY_OUT', 'A jármű már kint van (másik munkamenetben).');
    const st = await this.db.selectFrom('fivem_vehicle_state').select(['fuel_pct']).where('vehicle_id', '=', v.id).executeTakeFirst();
    const sp = at.kind === 'DEALER' ? point('AUTOHAZ_KIADO')! : at;
    return { vehicleId: v.id, model: map.model, plate: v.plate, gtaPlate: gtaPlate(v.plate), color: v.color, fuelPct: Number(st?.fuel_pct ?? 100), spawn: { x: sp.x, y: sp.y, z: sp.z, h: sp.h ?? 0 } };
  }
  /** tankolás: a fizetés a meglévő főkönyvön (karakter → kincstár), a szint csak a fizetett mennyiséggel nő */
  private async fuelBuy(client: any, s: any, u: AuthUser, d: any) {
    const st = this.near(d.pos, ['FUEL']);
    const p = d.data || {};
    if (!isPos(p.vpos) || dist2d(p.vpos, st) > st.r + 6) throw forbidden('VEHICLE_NOT_AT_PUMP', 'A jármű nincs a kútnál.');
    const v = await this.ownVehicle(s, String(p.vehicleId || ''));
    const map = VEHICLE_MAP[v.model_code]; if (!map) throw bad('MODEL_NOT_MAPPED', 'Ismeretlen típus.');
    const key = this.key(client, d);
    // CORE 10.0: ha a kúthoz tartozik Energy-állomás, a tankolás valódi kútkészletből, dinamikus áron, a Vehicle Engine 2.0 tankjába megy
    const station = await this.db.selectFrom('fuel_stations').select(['code']).where('fivem_point', '=', st.code).where('active', '=', true).executeTakeFirst().catch(() => null);
    if (station) {
      const vs = await this.db.selectFrom('fivem_vehicle_state').select(['spawned_session']).where('vehicle_id', '=', v.id).executeTakeFirst();
      if (!vs || vs.spawned_session !== s.id) throw conflict('NOT_OUT', 'A jármű nincs nálad kint.');
      // a szerveroldalon számolt FiveM-tankszint (fivem_vehicle_state) a motorba – a kliens által küldött szint soha nem számít
      await sql`UPDATE vehicles v SET fuel_l = LEAST(m.tank_l, ROUND((f.fuel_pct / 100.0 * m.tank_l)::numeric, 2)) FROM vehicle_models m, fivem_vehicle_state f
        WHERE m.code = v.model_code AND f.vehicle_id = v.id AND v.id = ${v.id} AND NOT EXISTS (SELECT 1 FROM fuel_sales WHERE idempotency_key = ${'fuel:FIVEM_DEV:' + key})`.execute(this.db);
      const r: any = await this.energy.refuel(s.character_id, { station: station.code, vehicleId: v.id, qty: Number(p.liters) || undefined, payFrom: p.payFrom === 'CASH' ? 'CASH' : 'CHECKING', eventRef: key }, 'FIVEM_DEV');
      const cur = await this.db.selectFrom('vehicles as v').innerJoin('vehicle_models as m', 'm.code', 'v.model_code').select(['v.fuel_l', 'm.tank_l']).where('v.id', '=', v.id).executeTakeFirst();
      const pct = Number(cur.tank_l) > 0 ? Math.min(100, Math.round((Number(cur.fuel_l) / Number(cur.tank_l)) * 10000) / 100) : 100;
      await this.db.updateTable('fivem_vehicle_state').set({ fuel_pct: pct, updated_at: new Date() }).where('vehicle_id', '=', v.id).execute();
      return { ok: true, replayed: r.replayed, vehicleId: v.id, plate: v.plate, liters: r.qty, fuelPct: pct, paid: r.total, station: st.code, energyStation: station.code };
    }
    return this.k.dbs.tx(async (t: any) => {
      await this.k.keyLock(t, `fivem-fuel:${v.id}`);
      const prev = await t.selectFrom('journal_entries').select(['id', 'metadata']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, ...(prev.metadata || {}) };
      const vs = await t.selectFrom('fivem_vehicle_state').selectAll().where('vehicle_id', '=', v.id).forUpdate().executeTakeFirst();
      if (!vs || vs.spawned_session !== s.id) throw conflict('NOT_OUT', 'A jármű nincs nálad kint.');
      const room = map.tankL * (100 - Number(vs.fuel_pct)) / 100;
      const liters = Math.min(room, Math.max(0, Number(p.liters) || room));
      if (liters < 0.5) throw conflict('TANK_FULL', 'A tank tele van.');
      const L = Math.round(liters * 10) / 10;
      const price = BigInt(Math.ceil(L * (await this.settings.int('fivem_fuel_price_l'))));
      const acc = await this.assets.account(t, s.character_id, p.payFrom === 'CASH' ? 'CASH' : 'CHECKING'); const tre = await this.assets.sys('TREASURY', t);
      const pct = L >= room - 0.05 ? 100 : Math.min(100, Number(vs.fuel_pct) + (L / map.tankL) * 100);
      const meta = { vehicleId: v.id, plate: v.plate, liters: L, fuelPct: Math.round(pct * 100) / 100, paid: price.toString(), station: st.code };
      await this.ledger.post({ idempotencyKey: key, type: 'PURCHASE', reason: `Tankolás (FiveM-teszt) – ${L} l, ${v.plate}, ${st.label}`, actorUserId: u.id, actorCharacterId: s.character_id, metadata: meta,
        lines: [{ accountId: acc.id, amount: -price }, { accountId: tre.id, amount: price }] }, t);
      await t.updateTable('fivem_vehicle_state').set({ fuel_pct: meta.fuelPct, updated_at: new Date() }).where('vehicle_id', '=', v.id).execute();
      return { ok: true, replayed: false, ...meta };
    });
  }

  // ---------- munka ----------
  private profOf(job: string) { const j = String(job || '').toUpperCase(); if (j === 'TAXI') return 'TAXIS'; if (j === 'TRUCK') return 'KAMIONSOFOR'; throw bad('BAD_JOB', 'job: TAXI vagy TRUCK.'); }
  private async contract(charId: string, prof: string) {
    const ct = await this.db.selectFrom('employment_contracts').select(['id', 'public_id', 'business_id']).where('character_id', '=', charId).where('status', '=', 'ACTIVE')
      .where((eb: any) => eb.or([eb('profession_code', '=', prof), eb('job_code', '=', prof)])).executeTakeFirst();
    if (!ct) throw forbidden('NO_CONTRACT', `Nincs aktív ${prof} munkaszerződésed (a weben jelentkezhetsz egy cégnél).`);
    return ct;
  }
  private async dutyStart(s: any, u: AuthUser, d: any) {
    const job = String(d.data?.job || '').toUpperCase(); const prof = this.profOf(job);
    this.near(d.pos, [job === 'TAXI' ? 'TAXI_DEPOT' : 'TRUCK_DEPOT'], 10);
    const ct = await this.contract(s.character_id, prof);
    const open = await this.db.selectFrom('work_shifts').select(['id', 'status']).where('contract_id', '=', ct.id).where('ended_at', 'is', null).executeTakeFirst();
    if (!open) await this.wf.shiftStart(u, { characterId: s.cid, contract: ct.public_id });
    const pr = await this.wf.presence(s.character_id, { contract: ct.public_id }, 'GAME_BRIDGE');   // a jelenlétet a szerveroldali pozíció igazolja
    if (job === 'TAXI') await this.transport.taxiAvailability(u, { characterId: s.cid, status: 'AVAILABLE' });
    const wv = WORK_VEHICLES[job];
    const sp = point(job === 'TAXI' ? 'TAXI_KIADO' : 'FUVAR_KIADO')!;
    return { ok: true, contract: ct.public_id, shift: pr, workVehicle: { model: wv.model, label: wv.label, plate: wv.plate, colors: wv.colors, spawn: { x: sp.x, y: sp.y, z: sp.z, h: sp.h ?? 0 } } };
  }
  private async dutyEnd(s: any, u: AuthUser, d: any) {
    const prof = this.profOf(d.data?.job);
    const ct = await this.contract(s.character_id, prof);
    if (prof === 'TAXIS') await this.transport.taxiAvailability(u, { characterId: s.cid, status: 'OFFLINE' }).catch(() => null);
    return this.wf.shiftEnd(u, { characterId: s.cid, contract: ct.public_id });
  }
  private async jobBoard(s: any, _u: AuthUser, d: any) {
    const prof = this.profOf(d.data?.job); const ct = await this.contract(s.character_id, prof);
    const rows = (await sql<any>`SELECT t.public_id, t.kind, t.state, t.value::text, t.payload, t.created_at FROM wf_tasks t
      WHERE t.profession_code = ${prof} AND ((t.state = 'OPEN' AND (t.business_id IS NULL OR t.business_id = ${ct.business_id})) OR (t.assignee_character_id = ${s.character_id} AND t.verified_at IS NULL AND t.state NOT IN ('FAILED','CANCELLED','VERIFIED')))
      ORDER BY (t.assignee_character_id = ${s.character_id}) DESC, t.created_at LIMIT 20`.execute(this.db)).rows;
    return { items: rows.map((r: any) => ({ task: r.public_id, kind: r.kind, state: r.state, mine: r.state !== 'OPEN', value: r.value, info: r.payload?.npc || r.payload?.from || null })) };
  }
  private routeFor(kind: 'TAXI' | 'TRUCK', taskId: string): FPoint[] {
    const h = parseInt(createHash('sha256').update(taskId).digest('hex').slice(0, 8), 16);
    const c = catalog();
    if (kind === 'TAXI') { const n = c.taxi.length; const a = h % n; const b = (a + 1 + ((h >>> 8) % (n - 1))) % n; return [c.taxi[a], c.taxi[b]]; }
    return [point('FUVAR_TELEP')!, c.truck[h % c.truck.length]];
  }
  private async jobClaim(s: any, u: AuthUser, d: any) {
    const prof = this.profOf(d.data?.job); const kind = prof === 'TAXIS' ? 'TAXI' : 'TRUCK';
    const ref = String(d.data?.task || '').toUpperCase();
    const task = await this.db.selectFrom('wf_tasks').select(['id', 'public_id', 'state', 'profession_code', 'assignee_character_id']).where('public_id', '=', ref).executeTakeFirst();
    if (!task || task.profession_code !== prof) throw notFound('TASK_NOT_FOUND', 'Nincs ilyen feladat ebben a szakmában.');
    if (task.state === 'OPEN') await this.wf.claim(u, task.public_id, { characterId: s.cid });
    else if (task.assignee_character_id !== s.character_id) throw conflict('TASK_TAKEN', 'A feladatot már más vállalta.');
    const pts = this.routeFor(kind, task.id);
    await sql`INSERT INTO fivem_job_routes(task_id, kind, character_id, points) VALUES (${task.id}, ${kind}, ${s.character_id}, ${JSON.stringify(pts)}::jsonb) ON CONFLICT (task_id) DO NOTHING`.execute(this.db);
    const r = await this.db.selectFrom('fivem_job_routes').selectAll().where('task_id', '=', task.id).executeTakeFirst();
    const cur = await this.db.selectFrom('wf_tasks').select(['state']).where('id', '=', task.id).executeTakeFirst();
    return { task: task.public_id, state: cur.state, route: r.points, reached: r.reached.length };
  }
  /** a következő útvonalpont / rakodási lépés igazolása – kizárólag a szerver által olvasott pozíció és a szerveroldali idő alapján */
  private async jobProgress(s: any, u: AuthUser, d: any) {
    if (!isPos(d.pos)) throw bad('POS_REQUIRED', 'Szerveroldali pozíció kell.');
    const ref = String(d.data?.task || '').toUpperCase();
    const task = await this.db.selectFrom('wf_tasks').selectAll().where('public_id', '=', ref).executeTakeFirst();
    if (!task || task.assignee_character_id !== s.character_id) { await this.flag(s.id, 'JOB_NOT_ASSIGNEE', { task: ref }); throw forbidden('NOT_ASSIGNEE', 'Ez nem a te feladatod.'); }
    const r = await this.db.selectFrom('fivem_job_routes').selectAll().where('task_id', '=', task.id).executeTakeFirst();
    if (!r) throw conflict('NO_ROUTE', 'Előbb vedd fel a feladatot (job.claim).');
    if (task.verified_at || ['VERIFIED', 'FAILED', 'CANCELLED'].includes(task.state)) return { task: task.public_id, state: task.state, done: true, replayed: true };
    const pts: FPoint[] = r.points; const reached: any[] = r.reached || [];
    const maxV = await this.settings.int('fivem_max_speed_ms');
    const reach = async (i: number) => {
      const pt = pts[i]; const dd = dist2d(pt, d.pos);
      if (dd > pt.r || Math.abs(pt.z - d.pos.z) > 15) throw forbidden('NOT_AT_POINT', `Még nem vagy a célponton (${pt.label}, ~${Math.round(dd)} m).`);
      const prevAt = i === 0 ? new Date(r.created_at).getTime() : new Date(reached[i - 1].at).getTime();
      const need = i === 0 ? 0 : dist2d(pts[i - 1], pt) / maxV;
      if ((Date.now() - prevAt) / 1000 < need) { await this.flag(s.id, 'JOB_TOO_FAST', { task: ref, i, need }); throw conflict('TOO_FAST', 'A teljesítés fizikailag nem lehetséges ilyen gyorsan.'); }
      const nr = [...reached, { i, at: new Date().toISOString(), x: d.pos.x, y: d.pos.y, z: d.pos.z }];
      const up = await this.db.updateTable('fivem_job_routes').set({ reached: JSON.stringify(nr) }).where('task_id', '=', task.id).where(sql`jsonb_array_length(reached)`, '=', reached.length).executeTakeFirst();
      if (!Number(up.numUpdatedRows)) throw conflict('CONCURRENT', 'Párhuzamos lépés – próbáld újra.');
      return nr;
    };
    if (r.kind === 'TAXI') {
      if (reached.length === 0) { await reach(0); const e = await this.wf.adapterEvent(s.character_id, { task: ref, event: 'TAXI_PICKUP' }, 'GAME_BRIDGE'); return { ...e, next: pts[1], message: 'Utas felvéve.' }; }
      if (reached.length === 1) {
        const nr = await reach(1);
        const distanceM = Math.round(dist2d(pts[0], pts[1]) * 1.25), durationS = Math.round((new Date(nr[1].at).getTime() - new Date(nr[0].at).getTime()) / 1000);
        const e = await this.wf.adapterEvent(s.character_id, { task: ref, event: 'TAXI_DROPOFF', data: { distanceM, durationS, source: 'FIVEM_SERVER' } }, 'GAME_BRIDGE');
        return { ...e, done: true, message: 'Fuvar teljesítve – a teljesítést a szerver igazolta.' };
      }
      return { task: ref, state: task.state, done: true };
    }
    // KAMION: ACCEPTED → (telephely) LOADING → [60 mp] LOADED → IN_TRANSIT → (lerakó) UNLOADING → [60 mp] DELIVERED
    if (String(d.data?.vehicleModel || '') !== WORK_VEHICLES.TRUCK.model) throw forbidden('WORK_VEHICLE_REQUIRED', 'A fuvarhoz a céges teherautóban kell ülnöd.');
    const step = async (to: string) => this.wf.c.tx(async (t: any) => { const tk = await this.wf.load(t, task.id); const n = await this.wf.advance(t, tk, to, 'GAME_BRIDGE', s.character_id, { source: 'FIVEM_SERVER' }); return n.state; });
    if (task.state === 'ACCEPTED') { if (!reached.length) await reach(0); else this.near(d.pos, ['TRUCK_DEPOT']); return { task: ref, state: await step('LOADING'), message: 'Rakodás megkezdve – maradj a rakodóhelyen legalább 60 mp-ig.' }; }
    if (task.state === 'LOADING') {
      if (dist2d(pts[0], d.pos) > pts[0].r) throw forbidden('NOT_AT_POINT', 'A rakodáshoz a telephelyen kell maradnod.');
      await this.wf.adapterEvent(s.character_id, { task: ref, event: 'CARGO_LOADED' }, 'GAME_BRIDGE');
      return { task: ref, state: await step('IN_TRANSIT'), next: pts[1], message: `Megrakva – irány: ${pts[1].label}.` };
    }
    if (task.state === 'IN_TRANSIT') { await reach(1); const e = await this.wf.adapterEvent(s.character_id, { task: ref, event: 'CARGO_ARRIVED' }, 'GAME_BRIDGE'); return { ...e, message: 'Megérkeztél – lerakodás legalább 60 mp.' }; }
    if (task.state === 'UNLOADING') {
      if (dist2d(pts[1], d.pos) > pts[1].r) throw forbidden('NOT_AT_POINT', 'A lerakodáshoz a lerakóhelyen kell maradnod.');
      const e = await this.wf.adapterEvent(s.character_id, { task: ref, event: 'CARGO_UNLOADED' }, 'GAME_BRIDGE');
      return { ...e, done: true, message: 'Fuvar leszállítva – a teljesítést a szerver igazolta.' };
    }
    return { task: ref, state: task.state };
  }

  // ---------- fiktív bűnügyi esemény ----------
  private async spotLocation(code: string) {
    const loc = await this.db.selectFrom('map_locations').select(['id', 'public_id']).where('address', '=', `FiveM teszt – ${code}`).executeTakeFirst();
    if (!loc) throw conflict('NO_TEST_LOCATION', 'A FiveM-teszthelyszín nincs felvéve (futtasd a scripts/fivem/seed-dev.js-t).');
    return loc;
  }
  private async crimeStart(s: any, u: AuthUser, d: any) {
    const spot = this.near(d.pos, ['ROBBERY']);
    const loc = await this.spotLocation(spot.code);
    const run: any = await this.crime.plan(u, { characterId: s.cid, def: 'BOLTRABLAS', location: loc.public_id, idempotencyKey: this.key({ id: s.client_id }, d) });
    const id = run.id || run.publicId || run.run;
    await this.crime.start(u, { characterId: s.cid, run: id });
    return { run: id, spot: spot.code, ...(await this.runView(id)) };
  }
  private async runView(id: string) {
    const r = await this.db.selectFrom('crime_runs').select(['public_id', 'state', 'stage_index', 'def_code', 'outcome', 'deadline_at']).where('public_id', '=', String(id).toUpperCase()).executeTakeFirst();
    if (!r) throw notFound('RUN_NOT_FOUND', 'Nincs ilyen esemény.');
    const def = await this.db.selectFrom('crime_defs').select(['stages']).where('code', '=', r.def_code).executeTakeFirstOrThrow();
    const st = def.stages[r.stage_index];
    return { state: r.state, outcome: r.outcome, deadlineAt: r.deadline_at, stage: st ? { index: r.stage_index, code: st.code, name: st.name, physical: !!st.physical, minigame: st.minigame?.type || null } : null };
  }
  private async crimeStep(s: any, u: AuthUser, d: any) {
    const id = String(d.data?.run || '').toUpperCase();
    const v = await this.runView(id);
    if (v.state !== 'ACTIVE' || !v.stage) return v;
    const spotP = catalog().points.find((p) => p.kind === 'ROBBERY' && dist2d(p, d.pos || { x: 1e9, y: 1e9 }) < 5000) || pointsOf('ROBBERY')[0];
    if (v.stage.physical) {
      if (!isPos(d.pos)) throw bad('POS_REQUIRED', 'Szerveroldali pozíció kell.');
      const dd = dist2d(spotP, d.pos);
      if (v.stage.code === 'MENEKULES') { const need = await this.settings.int('fivem_escape_m'); if (dd < need) throw conflict('NOT_ESCAPED', `Még túl közel vagy (${Math.round(dd)} / ${need} m).`); }
      else if (dd > spotP.r + 2) throw forbidden('NOT_AT_LOCATION', 'A helyszínen kell lenned.');
      const r = await this.crime.bridgeStep(s.character_id, { runId: id, stage: v.stage.code }, 'GAME_BRIDGE');
      return { ...r, ...(await this.runView(id)) };
    }
    if (isPos(d.pos) && dist2d(spotP, d.pos) > spotP.r + 2) throw forbidden('NOT_AT_LOCATION', 'A fejtörőt a helyszínen kell megoldanod.');
    const r = await this.crime.stageStart(u, { characterId: s.cid, run: id, idempotencyKey: `${this.key({ id: s.client_id }, d)}` });
    return { ...r, run: id, ...(await this.runView(id)) };
  }

  // ---------- rendőrség: a célszemély a másik játékos munkamenete; mindkét pozíciót a szerver olvassa ----------
  private async targetNear(client: any, s: any, d: any, maxM: number) {
    const tid = String(d.data?.targetSession || '');
    const { s: ts } = await this.session(client, tid).catch(() => { throw notFound('TARGET_NOT_FOUND', 'A célszemély nincs játékban.'); });
    if (ts.id === s.id) throw bad('SELF', 'Saját magaddal szemben nem intézkedhetsz.');
    const tpos = d.data?.targetPos;
    if (!isPos(d.pos) || !isPos(tpos)) throw bad('POS_REQUIRED', 'Mindkét szerveroldali pozíció kell.');
    if (!(await this.plausible(ts, tpos, 'TARGET'))) throw forbidden('POS_IMPLAUSIBLE', 'A célszemély pozíciója nem hihető.');
    if (dist2d(d.pos, tpos) > maxM) throw forbidden('TOO_FAR', `A célszemély túl messze van (legfeljebb ${maxM} m).`);
    return ts;
  }

  // =================== TULAJDONOSI NÉZET ===================
  async overview() {
    const q = async (x: any) => (await x.execute(this.db)).rows;
    return {
      enabled: fivemAllowed(), devDb: await this.devDb(),
      sessions: await q(sql`SELECT s.id, s.status, s.server_src, s.started_at, s.last_seen_at, c.public_id AS character FROM fivem_sessions s LEFT JOIN characters c ON c.id = s.character_id ORDER BY s.started_at DESC LIMIT 30`),
      flags: await q(sql`SELECT id, session_id, kind, data, at FROM fivem_flags ORDER BY id DESC LIMIT 50`),
      actions: await q(sql`SELECT action, status, count(*)::int n FROM fivem_actions GROUP BY 1, 2 ORDER BY 1, 2`),
    };
  }
}
