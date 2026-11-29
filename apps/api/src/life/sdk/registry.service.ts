import { Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { LifeCore } from '../life.core';
import { VitalsService } from '../vitals.service';
import { SkillsService } from '../skills.service';
import { InteractionsService } from '../interactions.service';
import { can } from '../../common/roles';
import { AuthUser } from '../../common/auth.decorators';
import { bad, conflict, notFound } from '../../common/errors';
import { ModuleContext, ModuleManifest, NemesisModule, resolveOrder, satisfies, validateConfig } from './sdk';

type Mod = NemesisModule & { allowedItems?: string[] };
/** CORE 7.1: a manifest leíró adatai (események, jogosultságok, játékadapter, dokumentáció) – a tulajdonosi nézethez és az ellenőrzéshez */
const meta = (m: any) => { const o: any = {}; for (const k of ['description', 'events', 'permissions', 'gameAdapter', 'docs', 'publicName', 'settings', 'tests']) if (m[k] !== undefined) o[k] = m[k]; return o; };

/**
 * A NEMESIS modul-nyilvántartás: verzió, függőségek, konfiguráció, állapot (sdk_modules), és a modulok kontextusa.
 * A kontextus SZÁNDÉKOSAN nem ad nyers adatbázis-kapcsolatot vagy főkönyv-írást: a modulok csak kiegyensúlyozott, idempotens,
 * auditált műveleteket végezhetnek a CORE szolgáltatásain keresztül, és nem írhatják felül más modulok adatait.
 */
@Injectable()
export class ModuleRegistry {
  private log = new Logger('SDK');
  private loaded = new Map<string, Mod>();
  /** modulonkénti konfiguráció – csak a nyilvántartás írja (a modul nem) */
  private cfgs = new Map<string, Record<string, any>>();
  constructor(private k: LifeCore, private vitals: VitalsService, private skills: SkillsService, private ix: InteractionsService) {}
  private get db() { return this.k.db; }

  /** Kontextus egy modulnak. */
  context(m: Mod): ModuleContext {
    const id = m.manifest.id; const k = this.k;
    const allowed = new Set(m.allowedItems || []);
    const tag = (r: string) => `[${id}] ${r}`.slice(0, 200);
    const keyed = (key: string) => { if (!/^[\w:.-]{6,120}$/.test(key)) throw bad('SDK_KEY', 'Az idempotencia-kulcs 6–120 karakter (betű, szám, :._-).'); return `mod:${id}:${key}`; };
    const self = this;
    return Object.freeze({
      moduleId: id, version: m.manifest.version,
      config: (key: string) => (self.cfgs.get(id) || {})[key],
      characters: {
        async get(cid: string) { const c = await k.char(cid).catch(() => null); return c ? { id: c.id, publicId: c.public_id, name: c.fullName, status: c.status } : null; },
        isOnline: (cid: string) => k.online(cid),
      },
      economy: {
        async charge(cid: string, amount: bigint, reason: string, key: string, from: 'CASH' | 'CHECKING' = 'CHECKING') {
          if (amount <= 0n) throw bad('SDK_AMOUNT', 'Csak pozitív összeg.');
          const e: any = await k.tx((t) => k.charge(t, { charId: cid, amount, type: 'FEE', reason: tag(reason), key: keyed(key), from, metadata: { module: id } }));
          return { entryId: e.id, replayed: !!e.replayed };
        },
        async pay(fromCid: string, toCid: string, amount: bigint, reason: string, key: string) {
          if (amount <= 0n) throw bad('SDK_AMOUNT', 'Csak pozitív összeg.');
          if (fromCid === toCid) throw bad('SDK_SELF', 'Önmagának nem fizethet.');
          const e: any = await k.tx(async (t) => {
            const a = await k.account(t, fromCid, 'CHECKING'), b = await k.account(t, toCid, 'CHECKING');
            if (BigInt(a.balance) < amount) throw bad('INSUFFICIENT_FUNDS', 'Nincs elég fedezet.');
            return k.ledger.post({ idempotencyKey: keyed(key), type: 'TRANSFER', reason: tag(reason), actorUserId: null, actorCharacterId: fromCid, metadata: { module: id }, lines: [{ accountId: a.id, amount: -amount }, { accountId: b.id, amount }] }, t);
          });
          return { entryId: e.id, replayed: !!e.replayed };
        },
        async balance(cid: string, kind: 'CASH' | 'CHECKING') { const a = await k.account(undefined, cid, kind); return BigInt(a.balance); },
      },
      inventory: {
        async has(cid: string, code: string, qty = 1) {
          const r = await sql<any>`SELECT COALESCE(sum(i.quantity),0)::int n FROM item_instances i JOIN containers c ON c.id = i.container_id WHERE c.kind = 'CHARACTER' AND c.ref_id = ${cid} AND i.item_code = ${code}`.execute(k.db);
          return Number(r.rows[0].n) >= qty;
        },
        async give(cid: string, code: string, qty: number, key: string) {
          if (!allowed.has(code)) throw bad('SDK_ITEM_NOT_ALLOWED', `A(z) ${id} modul nem adhat ki ilyen tárgyat: ${code}.`);
          await k.tx(async (t) => { const kk = keyed(key); await k.lock(t, kk); if (await k.seenKey(t, kk)) return; const g = await k.give(t, cid, code, qty); await k.itemEvent(t, { key: kk, kind: 'MODULE_GIVE', code, toInstanceId: g.ids[0], to: g.container, qty, charId: cid }); });
        },
        async take(cid: string, code: string, qty: number, key: string) {
          if (!allowed.has(code)) throw bad('SDK_ITEM_NOT_ALLOWED', `A(z) ${id} modul nem vehet el ilyen tárgyat: ${code}.`);
          await k.tx(async (t) => { const kk = keyed(key); await k.lock(t, kk); if (await k.seenKey(t, kk)) return; await k.takeByCode(t, cid, code, qty); await k.itemEvent(t, { key: kk, kind: 'MODULE_TAKE', code, qty, charId: cid }); });
        },
      },
      permissions: {
        can: (role: string, p: string) => can(role as any, p as any),
        async icCan(cid: string, p: string) { return (await k.state.memberships(cid)).some((m: any) => m.permissions.includes(p)); },
      },
      vitals: {
        get: (cid: string) => k.tx((t) => self.vitals.settle(t, cid)),
        async apply(cid: string, delta: Record<string, number>, ref: string) {
          for (const v of Object.values(delta)) if (!Number.isFinite(v) || Math.abs(v) > 100) throw bad('SDK_DELTA', 'Az állapotváltozás -100 és 100 közé eshet.');
          return (await k.tx((t) => self.vitals.apply(t, cid, delta, `MODULE:${id}`, keyed(ref)))).vitals;
        },
      },
      skills: {
        async grant(cid: string, skill: string, xp: number, source: string, ref: string) {
          if (!Number.isInteger(xp) || xp < 0 || xp > 200) throw bad('SDK_XP', 'Egy esemény legfeljebb 200 XP-t adhat.');
          const r = await k.tx((t) => self.skills.grant(t, cid, skill, xp, `${id}:${source}`, ref)); return { granted: r.granted };
        },
        level: (cid: string, skill: string) => self.skills.level(cid, skill),
      },
      time: { now: () => new Date(), gameTime: () => ({ note: 'A világidőt a TimeService adja (GET /api/biz/time).' }) },
      map: { async locations(type?: string) { let q = k.db.selectFrom('map_locations').select(['public_id', 'name', 'type', 'x', 'y']).where('deleted_at', 'is', null).where('visibility', '=', 'PUBLIC'); if (type) q = q.where('type', '=', type); return (await q.limit(1000).execute()).map((l: any) => ({ id: l.public_id, name: l.name, type: l.type, x: Number(l.x), y: Number(l.y) })); } },
      notify: { character: (cid: string, n: any) => k.notifyChar(cid, { ...n, kind: `MOD_${id.replace(/\W/g, '_').toUpperCase()}` }) },
      interactions: { register: (code: string, h: any) => { self.assertOwnsInteraction(id, code).catch((e) => self.log.error(e.message)); self.ix.register(code, h); } },
      events: { on: (type: string, fn: any) => k.on(type, fn), emit: (type: string, payload: any, cid?: string) => k.emit(id, type, payload, cid) },
      audit: { log: (action: string, data: any, actor?: string | null) => k.log(`module.${id}.${action}`.slice(0, 100), actor || null, 'module', id, data) },
    } as any) as ModuleContext;
  }
  private async assertOwnsInteraction(moduleId: string, code: string) {
    const d = await this.db.selectFrom('interaction_defs').select('module_id').where('code', '=', code).executeTakeFirst();
    if (!d) throw new Error(`[SDK] ${moduleId}: ismeretlen interakció ${code}`);
    if (d.module_id !== moduleId && moduleId !== 'life.interactions') throw new Error(`[SDK] ${moduleId} nem regisztrálhat kezelőt a(z) ${d.module_id} modul ${code} interakciójához.`);
  }

  /** Modulok betöltése: a beépített modulok manifestje a kód; az állapot és a konfiguráció az adatbázis. */
  async load(mods: Mod[]) {
    const rows = await this.db.selectFrom('sdk_modules').selectAll().execute();
    const byId = new Map(rows.map((r: any) => [r.id, r]));
    for (const m of mods) {
      const r: any = byId.get(m.manifest.id);
      if (!r) await this.db.insertInto('sdk_modules').values({ id: m.manifest.id, name: m.manifest.name, version: m.manifest.version, dependencies: JSON.stringify(m.manifest.dependencies || {}), config_schema: JSON.stringify(m.manifest.configSchema || {}), meta: JSON.stringify(meta(m.manifest)), status: 'ACTIVE' }).execute();
      else if (r.version !== m.manifest.version || JSON.stringify(r.config_schema) !== JSON.stringify(m.manifest.configSchema || {}) || JSON.stringify(r.dependencies) !== JSON.stringify(m.manifest.dependencies || {}) || JSON.stringify(r.meta || {}) !== JSON.stringify(meta(m.manifest)))
        await this.db.updateTable('sdk_modules').set({ version: m.manifest.version, name: m.manifest.name, dependencies: JSON.stringify(m.manifest.dependencies || {}), config_schema: JSON.stringify(m.manifest.configSchema || {}), meta: JSON.stringify(meta(m.manifest)), updated_at: new Date() } as any).where('id', '=', m.manifest.id).execute();
    }
    const all = await this.db.selectFrom('sdk_modules').selectAll().execute();
    const { order, errors } = resolveOrder(all.map((r: any) => ({ id: r.id, version: r.version, dependencies: r.dependencies, status: r.status })));
    if (errors.length) this.log.warn(`Modulfüggőségi figyelmeztetések: ${errors.join('; ')}`);
    const byMod = new Map(mods.map((m) => [m.manifest.id, m]));
    for (const id of order) {
      const m = byMod.get(id); const r: any = all.find((x: any) => x.id === id);
      if (!m || r.status !== 'ACTIVE') continue;
      this.cfgs.set(id, validateConfig(m.manifest.configSchema || {}, r.config || {}));
      await m.register(this.context(m));
      this.loaded.set(id, m);
    }
    return { loaded: [...this.loaded.keys()], warnings: errors };
  }
  /** Külső / tesztmodul betöltése (ugyanazokkal a szabályokkal). */
  async loadOne(m: Mod) {
    const deps = m.manifest.dependencies || {};
    for (const [dep, range] of Object.entries(deps)) {
      const r = await this.db.selectFrom('sdk_modules').select(['version', 'status']).where('id', '=', dep).executeTakeFirst();
      if (!r) throw conflict('SDK_DEPENDENCY', `Hiányzó függőség: ${dep}`);
      if (!satisfies(r.version, range)) throw conflict('SDK_DEPENDENCY', `${dep} ${r.version} nem felel meg: ${range}`);
      if (r.status !== 'ACTIVE') throw conflict('SDK_DEPENDENCY', `A(z) ${dep} függőség nincs bekapcsolva.`);
    }
    validateConfig(m.manifest.configSchema || {}, {});
    await this.db.insertInto('sdk_modules').values({ id: m.manifest.id, name: m.manifest.name, version: m.manifest.version, dependencies: JSON.stringify(deps), config_schema: JSON.stringify(m.manifest.configSchema || {}), status: 'ACTIVE', builtin: false })
      .onConflict((oc: any) => oc.column('id').doUpdateSet({ version: m.manifest.version, dependencies: JSON.stringify(deps), config_schema: JSON.stringify(m.manifest.configSchema || {}), updated_at: new Date() })).execute();
    const r = await this.db.selectFrom('sdk_modules').selectAll().where('id', '=', m.manifest.id).executeTakeFirstOrThrow();
    this.cfgs.set(m.manifest.id, validateConfig(m.manifest.configSchema || {}, r.config || {}));
    const ctx = this.context(m);
    await m.register(ctx); this.loaded.set(m.manifest.id, m);
    return ctx as ModuleContext;
  }

  async list() {
    const r = await this.db.selectFrom('sdk_modules').selectAll().orderBy('status').orderBy('id').execute();
    const all = r.map((x: any) => ({ id: x.id, version: x.version, dependencies: x.dependencies, status: x.status }));
    const { errors } = resolveOrder(all);
    return { items: r.map((x: any) => ({ id: x.id, name: x.name, version: x.version, status: x.status, meta: x.meta || {}, builtin: x.builtin, dependencies: x.dependencies, configSchema: x.config_schema, config: x.config, loaded: this.loaded.has(x.id),
      dependents: r.filter((y: any) => Object.keys(y.dependencies || {}).includes(x.id)).map((y: any) => y.id) })), warnings: errors };
  }
  async setConfig(u: AuthUser, id: string, d: { config: Record<string, any>; reason: string }) {
    if (!d.reason || d.reason.trim().length < 5) throw bad('REASON_REQUIRED', 'A módosítás indoklása kötelező.');
    const r = await this.db.selectFrom('sdk_modules').selectAll().where('id', '=', id).executeTakeFirst();
    if (!r) throw notFound('MODULE_NOT_FOUND', 'Nincs ilyen modul.');
    let v: any; try { v = validateConfig(r.config_schema || {}, d.config || {}); } catch (e: any) { throw bad('BAD_CONFIG', e.message); }
    await this.k.tx(async (t) => {
      await t.updateTable('sdk_modules').set({ config: JSON.stringify(v), updated_at: new Date() }).where('id', '=', id).execute();
      await t.insertInto('sdk_module_history').values({ module_id: id, change: 'CONFIG', old_value: JSON.stringify(r.config), new_value: JSON.stringify(v), reason: d.reason.trim(), actor_user_id: u.id }).execute();
      await this.k.log('sdk.module.config', u.id, 'module', id, { old: r.config, new: v, reason: d.reason }, t);
    });
    this.cfgs.set(id, v); // a futó modul is azonnal az új értéket látja
    return { ok: true, config: v };
  }
  async setStatus(u: AuthUser, id: string, d: { status: 'ACTIVE' | 'DISABLED'; reason: string }) {
    if (!d.reason || d.reason.trim().length < 5) throw bad('REASON_REQUIRED', 'A módosítás indoklása kötelező.');
    if (!['ACTIVE', 'DISABLED'].includes(d.status)) throw bad('BAD_STATUS', 'Állapot: ACTIVE vagy DISABLED.');
    const all = await this.db.selectFrom('sdk_modules').selectAll().execute();
    const r: any = all.find((x: any) => x.id === id); if (!r) throw notFound('MODULE_NOT_FOUND', 'Nincs ilyen modul.');
    if (r.status === 'PLANNED') throw conflict('NOT_IMPLEMENTED', 'Ez a modul csak tervezett – nincs implementációja, nem kapcsolható be.');
    if (id === 'core.sdk') throw conflict('CORE_MODULE', 'Az SDK alapmodul nem kapcsolható ki.');
    if (d.status === 'DISABLED') {
      const deps = all.filter((x: any) => x.status === 'ACTIVE' && Object.keys(x.dependencies || {}).includes(id));
      if (deps.length) throw conflict('HAS_DEPENDENTS', `Előbb ezeket kapcsold ki: ${deps.map((x: any) => x.id).join(', ')}.`);
    } else {
      for (const dep of Object.keys(r.dependencies || {})) { const x: any = all.find((y: any) => y.id === dep); if (!x || x.status !== 'ACTIVE') throw conflict('DEPENDENCY_INACTIVE', `Előbb kapcsold be: ${dep}.`); }
    }
    await this.k.tx(async (t) => {
      await t.updateTable('sdk_modules').set({ status: d.status, updated_at: new Date() }).where('id', '=', id).execute();
      await t.insertInto('sdk_module_history').values({ module_id: id, change: 'STATUS', old_value: JSON.stringify(r.status), new_value: JSON.stringify(d.status), reason: d.reason.trim(), actor_user_id: u.id }).execute();
      await this.k.log('sdk.module.status', u.id, 'module', id, { from: r.status, to: d.status, reason: d.reason }, t);
    });
    this.k.modCache.clear();
    return { ok: true, status: d.status, note: 'A kikapcsolt modul interakciói azonnal elérhetetlenné válnak.' };
  }
  async history(id: string) {
    return { items: await this.db.selectFrom('sdk_module_history as h').leftJoin('users as u', 'u.id', 'h.actor_user_id').select(['h.change', 'h.old_value', 'h.new_value', 'h.reason', 'h.created_at', 'u.username']).where('h.module_id', '=', id).orderBy('h.id', 'desc').limit(50).execute() };
  }
  manifests(): ModuleManifest[] { return [...this.loaded.values()].map((m) => m.manifest); }
}
