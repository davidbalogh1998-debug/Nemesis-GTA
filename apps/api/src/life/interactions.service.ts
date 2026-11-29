import { Injectable } from '@nestjs/common';
import { LifeCore } from './life.core';
import { VitalsService } from './vitals.service';
import { AuthUser } from '../common/auth.decorators';
import { can, Permission } from '../common/roles';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { InteractionHandler } from './sdk/sdk';

/**
 * NEMESIS INTERACTION ENGINE – egységes, újrafelhasználható interakciós keretrendszer a későbbi játékscriptekhez
 * (bűnözés, rendőrség, munkavégzés, járművek). Minden interakció: időtartam, előfeltétel, jogosultság, szükséges tárgy,
 * karakterállapot, megszakíthatóság, eredmény, újrapróbálkozási idő – és MINDEN szerveroldalon ellenőrzött:
 *  - indításkor és befejezéskor is ellenőrzi a feltételeket (közben változhatott az állapot);
 *  - a befejezés csak a szerver órája szerinti időtartam letelte után fogadható el (kliens nem gyorsíthat);
 *  - karakterenként egyszerre egy futó interakció (adatbázis-szintű egyediség);
 *  - idempotens: ugyanaz a kérés kétszer nem hajtódik végre.
 * Játékbeli fizikai ellenőrzés (távolság, animáció, ütközés) NINCS: a `physicalVerified` mező mindig false – a Mock Adapterrel
 * és a webes felülettel ez nem igazolható, és nem is tekintjük megvalósítottnak.
 */
@Injectable()
export class InteractionsService {
  private handlers = new Map<string, InteractionHandler>();
  constructor(private k: LifeCore, private vitals: VitalsService) {}
  private get db() { return this.k.db; }
  register(code: string, h: InteractionHandler) { this.handlers.set(code, h); }
  hasHandler(code: string) { return this.handlers.has(code); }

  async defs() {
    const r = await this.db.selectFrom('interaction_defs as d').innerJoin('sdk_modules as m', 'm.id', 'd.module_id').select(['d.code', 'd.name', 'd.type', 'd.module_id', 'd.duration_ms', 'd.cooldown_s', 'd.interruptible', 'd.required_perm', 'd.required_item', 'd.required_state', 'd.active', 'm.status as module_status'])
      .orderBy('d.type').orderBy('d.name').execute();
    return { items: r.map((d: any) => ({ code: d.code, name: d.name, type: d.type, module: d.module_id, durationMs: d.duration_ms, cooldownS: d.cooldown_s, interruptible: d.interruptible, requiredPerm: d.required_perm,
      requiredItem: d.required_item, requiredState: d.required_state, available: d.active && d.module_status === 'ACTIVE' && this.handlers.has(d.code) })) };
  }

  private async checkRequirements(t: any, def: any, charId: string, role: string) {
    const st = def.required_state || {};
    const v = await this.vitals.settle(t, charId);
    if (st.alive !== false && v.life_state !== 'ALIVE') throw conflict('NOT_CONSCIOUS', 'A karakter jelenleg nem cselekvőképes.');
    if (st.maxFatigue !== undefined && v.fatigue > st.maxFatigue) throw conflict('TOO_TIRED', 'Túl fáradt vagy ehhez – pihenj előbb.');
    if (st.notIncapacitated) {
      const inc = await t.selectFrom('incapacities').select('ends_at').where('character_id', '=', charId).where('revoked_at', 'is', null).where('ends_at', '>', new Date()).executeTakeFirst();
      if (inc) throw conflict('INCAPACITATED', `Munkaképtelen vagy (${new Date(inc.ends_at).toLocaleString('hu-HU')}-ig).`);
    }
    if (def.required_perm) {
      if (def.required_perm.startsWith('ic:')) {
        const ms = await this.k.state.memberships(charId, t);
        if (!ms.some((m: any) => m.permissions.includes(def.required_perm.slice(3)))) throw forbidden('IC_PERMISSION', 'Ehhez az interakcióhoz nincs IC jogosultságod.');
      } else if (!can(role as any, def.required_perm as Permission)) throw forbidden('NO_PERMISSION', 'Ehhez az interakcióhoz nincs jogosultságod.');
    }
    if (def.required_item) {
      const cont = await this.k.charContainer(t, charId);
      if (!(await t.selectFrom('item_instances').select('id').where('container_id', '=', cont.id).where('item_code', '=', def.required_item).executeTakeFirst())) throw bad('MISSING_ITEM', `Szükséges tárgy hiányzik: ${def.required_item}.`);
    }
    return v;
  }

  /** Indítás. source: WEB | MOCK_ADAPTER | GAME_BRIDGE | MODULE */
  async start(o: { userId: string; role: string; charId: string; code: string; target?: any; key: string; source: string }) {
    const def = await this.db.selectFrom('interaction_defs as d').innerJoin('sdk_modules as m', 'm.id', 'd.module_id').selectAll('d').select(['m.status as module_status']).where('d.code', '=', String(o.code).toUpperCase()).executeTakeFirst();
    if (!def || !def.active) throw notFound('INTERACTION_NOT_FOUND', 'Nincs ilyen interakció.');
    if (def.module_status !== 'ACTIVE') throw conflict('MODULE_DISABLED', `A(z) ${def.module_id} modul nincs bekapcsolva.`);
    const h = this.handlers.get(def.code); if (!h) throw conflict('NO_HANDLER', 'Ehhez az interakcióhoz nincs regisztrált kezelő.');
    const key = `ix:${o.charId}:${o.key}`;
    return this.k.tx(async (t) => {
      await this.k.lock(t, key);
      const prev = await t.selectFrom('interaction_runs').selectAll().where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return this.view(prev, true);
      await this.k.lock(t, `ix-char:${o.charId}`);
      await t.updateTable('interaction_runs').set({ status: 'EXPIRED', finished_at: new Date(), error: 'Időtúllépés (nem fejeződött be)' }).where('character_id', '=', o.charId).where('status', '=', 'STARTED').where('completes_at', '<', new Date(Date.now() - 10 * 60000)).execute();
      if (await t.selectFrom('interaction_runs').select('id').where('character_id', '=', o.charId).where('status', '=', 'STARTED').executeTakeFirst()) throw conflict('BUSY', 'Már folyamatban van egy másik tevékenységed.');
      if (def.cooldown_s > 0) {
        const last = await t.selectFrom('interaction_runs').select('finished_at').where('character_id', '=', o.charId).where('def_code', '=', def.code).where('status', '=', 'COMPLETED').orderBy('finished_at', 'desc').executeTakeFirst();
        if (last && Date.now() - new Date(last.finished_at).getTime() < def.cooldown_s * 1000) {
          const left = Math.ceil((def.cooldown_s * 1000 - (Date.now() - new Date(last.finished_at).getTime())) / 1000);
          throw conflict('COOLDOWN', `Ezt ${left} másodperc múlva csinálhatod újra.`);
        }
      }
      await this.checkRequirements(t, def, o.charId, o.role);
      const pid = await this.k.nextId('IX', t, 8);
      const ctx = { characterId: o.charId, userId: o.userId, target: o.target || {}, def: { code: def.code, config: def.config }, source: o.source, runId: pid };
      if (h.validate) await h.validate(ctx);
      const custom = h.duration ? await h.duration(ctx) : null;
      const dur = custom != null ? Math.min(600000, Math.max(1000, Math.round(custom))) : def.duration_ms;
      const run = await t.insertInto('interaction_runs').values({ public_id: pid, def_code: def.code, character_id: o.charId, target: JSON.stringify(o.target || {}), source: o.source, idempotency_key: key,
        physical_verified: false, completes_at: new Date(Date.now() + dur) }).returningAll().executeTakeFirstOrThrow();
      return this.view(run, false);
    });
  }
  /** Befejezés: csak a szerver szerinti időtartam letelte után; a feltételek újraellenőrzésével; egy tranzakcióban. */
  async complete(o: { userId: string; role: string; charId: string; runId: string }) {
    const run0 = await this.db.selectFrom('interaction_runs').selectAll().where('public_id', '=', String(o.runId).toUpperCase()).where('character_id', '=', o.charId).executeTakeFirst();
    if (!run0) throw notFound('RUN_NOT_FOUND', 'Nincs ilyen folyamatban lévő tevékenységed.');
    if (run0.status !== 'STARTED') return this.view(run0, true);
    if (Date.now() < new Date(run0.completes_at).getTime()) throw conflict('TOO_EARLY', `A tevékenység még nem fejeződött be (${Math.ceil((new Date(run0.completes_at).getTime() - Date.now()) / 1000)} mp).`);
    const def = await this.db.selectFrom('interaction_defs').selectAll().where('code', '=', run0.def_code).executeTakeFirstOrThrow();
    const h = this.handlers.get(def.code); if (!h) throw conflict('NO_HANDLER', 'Ehhez az interakcióhoz nincs regisztrált kezelő.');
    const ctx = { characterId: o.charId, userId: o.userId, target: run0.target || {}, def: { code: def.code, config: def.config }, source: run0.source, runId: run0.public_id };
    try {
      if (Date.now() > new Date(run0.completes_at).getTime() + 10 * 60000) throw conflict('EXPIRED', 'A tevékenység lejárt – kezdd újra.');
      await this.k.tx((t) => this.checkRequirements(t, def, o.charId, o.role));
      if (h.validate) await h.validate(ctx);
      const result = await h.complete(ctx);
      const r = await this.db.updateTable('interaction_runs').set({ status: 'COMPLETED', finished_at: new Date(), result: JSON.stringify(result ?? {}, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)) })
        .where('id', '=', run0.id).where('status', '=', 'STARTED').returningAll().executeTakeFirst();
      if (!r) return this.view(await this.db.selectFrom('interaction_runs').selectAll().where('id', '=', run0.id).executeTakeFirstOrThrow(), true);
      await this.k.emit(def.module_id, 'INTERACTION_COMPLETED', { code: def.code, run: run0.public_id }, o.charId);
      return this.view(r, false);
    } catch (e: any) {
      const status = e?.response?.code === 'EXPIRED' ? 'EXPIRED' : 'FAILED';
      await this.db.updateTable('interaction_runs').set({ status, finished_at: new Date(), error: `${e?.response?.code || 'ERROR'}: ${e?.response?.message || e.message}`.slice(0, 500) }).where('id', '=', run0.id).where('status', '=', 'STARTED').execute();
      throw e;
    }
  }
  async cancel(o: { charId: string; runId: string }) {
    const r = await this.db.selectFrom('interaction_runs as r').innerJoin('interaction_defs as d', 'd.code', 'r.def_code').selectAll('r').select(['d.interruptible'])
      .where('r.public_id', '=', String(o.runId).toUpperCase()).where('r.character_id', '=', o.charId).executeTakeFirst();
    if (!r || r.status !== 'STARTED') throw notFound('RUN_NOT_FOUND', 'Nincs ilyen folyamatban lévő tevékenységed.');
    if (!r.interruptible) throw conflict('NOT_INTERRUPTIBLE', 'Ez a tevékenység nem szakítható meg.');
    await this.db.updateTable('interaction_runs').set({ status: 'CANCELLED', finished_at: new Date() }).where('id', '=', r.id).where('status', '=', 'STARTED').execute();
    return { ok: true, status: 'CANCELLED' };
  }
  async mine(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const r = await this.db.selectFrom('interaction_runs').selectAll().where('character_id', '=', c.id).orderBy('started_at', 'desc').limit(20).execute();
    return { items: r.map((x: any) => this.view(x, false)) };
  }
  view(r: any, replayed: boolean) {
    return { id: r.public_id, code: r.def_code, status: r.status, source: r.source, startedAt: r.started_at, completesAt: r.completes_at, finishedAt: r.finished_at, result: r.result, error: r.error,
      physicalVerified: false, replayed, note: 'Játékbeli fizikai ellenőrzés (távolság, animáció) nincs – csak szerveroldali szabályellenőrzés.' };
  }
}
