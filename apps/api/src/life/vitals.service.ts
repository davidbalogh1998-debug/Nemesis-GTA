import { Injectable } from '@nestjs/common';
import { LifeCore, clamp, r2 } from './life.core';
import { AuthUser } from '../common/auth.decorators';
import { conflict } from '../common/errors';

export const VITAL_KEYS = ['health', 'hunger', 'thirst', 'energy', 'fatigue', 'hygiene', 'stress', 'stamina'] as const;
export type Vitals = Record<(typeof VITAL_KEYS)[number], number> & { body_temp: number; bac: number; life_state: string; downed_at: Date | null; last_calc_at: Date };

/**
 * CHARACTER LIFE ENGINE – tartós, szerveroldali életállapotok.
 * Elvek:
 *  - A szükségletek CSAK a játékban (online, Game Bridge jelenlét) töltött idő alatt változnak; kijelentkezve semmi nem romlik
 *    (life_offline_protection = 1, alap). A véralkohol kivétel: valós időben bomlik le (ez csak előny).
 *  - A szükségletek önmagukban soha nem ölnek: üres éhség/szomjúság esetén az életerő csak egy alsó határig csökken.
 *  - Minden változás naplózott (vitals_events); a külső forrásból érkező változás idempotens (forrás + hivatkozás).
 */
@Injectable()
export class VitalsService {
  constructor(private k: LifeCore) {}

  async ensure(t: any, charId: string) {
    // CORE 6.1: előbb zárolt olvasás; beszúrás csak, ha még nincs sor (korábban minden olvasás egy INSERT…ON CONFLICT-tal kezdődött)
    const row = await t.selectFrom('character_vitals').selectAll().where('character_id', '=', charId).forUpdate().executeTakeFirst();
    if (row) return row;
    await t.insertInto('character_vitals').values({ character_id: charId }).onConflict((oc: any) => oc.column('character_id').doNothing()).execute();
    return t.selectFrom('character_vitals').selectAll().where('character_id', '=', charId).forUpdate().executeTakeFirstOrThrow();
  }
  private num(v: any): Vitals { const o: any = { ...v }; for (const k of [...VITAL_KEYS, 'body_temp', 'bac']) o[k] = Number(v[k]); return o; }

  /**
   * A legutóbbi számítás óta eltelt idő lezárása. Az `online` a jelenlegi jelenlét (a jelenlétváltáskor a hívó a VÁLTÁS ELŐTTI
   * állapottal hívja meg, így az online szakasz beszámít, az offline nem).
   */
  /** force: jelenlétváltáskor (onPresence) MINDIG lezárja az időszakot (last_calc_at = most), hogy az offline idő később ne számítson online-nak. */
  async settle(t: any, charId: string, now = new Date(), force = false) {
    const row = await this.ensure(t, charId);
    const v = this.num(row);
    const hours = Math.max(0, (now.getTime() - new Date(v.last_calc_at).getTime()) / 3600e3);
    if (hours <= 0) return v;
    const online = await this.k.online(charId, t);
    const protect = (await this.k.int('life_offline_protection')) === 1;
    const h = online || !protect ? hours : 0;
    const before = { ...v };
    // véralkohol: valós időben bomlik (online/offline)
    v.bac = Math.max(0, v.bac - ((await this.k.int('life_bac_burn_per_hour')) / 100) * hours);
    if (h > 0 && ['ALIVE', 'UNCONSCIOUS'].includes(v.life_state)) {
      const rate = async (key: string) => (await this.k.int(key)) * h;
      v.hunger = clamp(v.hunger - (await rate('life_hunger_per_hour')));
      v.thirst = clamp(v.thirst - (await rate('life_thirst_per_hour')));
      v.energy = clamp(v.energy - (await rate('life_energy_per_hour')));
      v.fatigue = clamp(v.fatigue + (await rate('life_fatigue_per_hour')));
      v.hygiene = clamp(v.hygiene - (await rate('life_hygiene_per_hour')));
      v.stress = clamp(v.stress - (await rate('life_stress_relief_per_hour')) + (v.hunger < 20 ? 2 * h : 0) + (v.thirst < 20 ? 2 * h : 0));
      v.stamina = clamp(v.stamina + (await rate('life_stamina_regen_per_hour')) * (v.fatigue > 80 ? 0.3 : 1));
      v.body_temp = r2(v.body_temp + (36.6 - v.body_temp) * Math.min(1, h * 0.5));
      // életerő
      const injuries = await t.selectFrom('character_injuries').select(['kind', 'severity', 'bleeding', 'status']).where('character_id', '=', charId).where('status', '<>', 'HEALED').execute();
      const bleeding = injuries.filter((i: any) => i.bleeding && i.status === 'ACTIVE').reduce((s: number, i: any) => s + i.severity, 0);
      if (bleeding > 0) v.health = clamp(v.health - bleeding * 6 * h);
      if (v.hunger <= 0 || v.thirst <= 0) {
        const floor = await this.k.int('life_needs_health_floor');
        if (v.health > floor) v.health = Math.max(floor, v.health - (await rate('life_needs_damage_per_hour')));
      } else if (!injuries.some((i: any) => i.status === 'ACTIVE') && v.hunger > 30 && v.thirst > 30) {
        v.health = clamp(v.health + (await rate('life_heal_per_hour')));
      }
      if (v.health <= 0 && v.life_state === 'ALIVE') { v.life_state = 'DOWNED'; v.downed_at = now; }
    }
    // CORE 6.1: offline védelem mellett, változás nélkül nem írunk (a lekérdezések többsége ilyen) – a jelenlétváltás (force) mindig ír
    if (!force && h === 0 && v.bac === before.bac && v.life_state === before.life_state) return v;
    await this.save(t, charId, v, now);
    if (h > 0) {
      const delta: any = {}; for (const key of [...VITAL_KEYS, 'bac']) { const d = r2((v as any)[key] - (before as any)[key]); if (d) delta[key] = d; }
      if (Object.keys(delta).length) await t.insertInto('vitals_events').values({ character_id: charId, source: 'DECAY', delta: JSON.stringify({ ...delta, onlineHours: r2(h) }) }).execute();
    }
    return v;
  }
  private async save(t: any, charId: string, v: Vitals, now = new Date()) {
    await t.updateTable('character_vitals').set({ health: r2(v.health), hunger: r2(v.hunger), thirst: r2(v.thirst), energy: r2(v.energy), fatigue: r2(v.fatigue), hygiene: r2(v.hygiene),
      stress: r2(v.stress), stamina: r2(v.stamina), body_temp: v.body_temp, bac: r2(v.bac), life_state: v.life_state, downed_at: v.downed_at, last_calc_at: now, updated_at: now }).where('character_id', '=', charId).execute();
  }

  /**
   * Állapotváltozás alkalmazása (étkezés, pihenés, sérülés, kezelés…). Idempotens: (karakter, forrás, ref) csak egyszer hat.
   * A delta kulcsai: VITAL_KEYS + bac + body_temp; értékek összeadódnak és 0–100 közé szorulnak.
   */
  async apply(t: any, charId: string, delta: Record<string, number>, source: string, ref: string | null) {
    if (ref) {
      const prev = await t.selectFrom('vitals_events').select('id').where('character_id', '=', charId).where('source', '=', source).where('ref', '=', ref).executeTakeFirst();
      if (prev) return { replayed: true, vitals: this.num(await this.ensure(t, charId)) };
    }
    const v = await this.settle(t, charId);
    for (const [key, d] of Object.entries(delta)) {
      if (!Number.isFinite(d)) continue;
      if ((VITAL_KEYS as readonly string[]).includes(key)) (v as any)[key] = clamp((v as any)[key] + d);
      else if (key === 'bac') v.bac = Math.min(6, Math.max(0, v.bac + d));
      else if (key === 'body_temp') v.body_temp = Math.min(43, Math.max(25, v.body_temp + d));
    }
    if (v.health <= 0 && v.life_state === 'ALIVE') { v.life_state = 'DOWNED'; v.downed_at = new Date(); }
    await this.save(t, charId, v);
    await t.insertInto('vitals_events').values({ character_id: charId, source, ref, delta: JSON.stringify(delta) }).execute();
    return { replayed: false, vitals: v };
  }
  async setState(t: any, charId: string, state: string, o: { health?: number } = {}) {
    const v = await this.settle(t, charId);
    v.life_state = state; v.downed_at = state === 'DOWNED' ? new Date() : null;
    if (o.health !== undefined) v.health = clamp(o.health);
    await this.save(t, charId, v);
    return v;
  }

  /** Állapotok hatása a képességekre és a játékélményre (a játékscriptek és a CORE szolgáltatások ezt kérdezik le). */
  effects(v: Vitals, ctx: { injuries: any[]; incapacitated: boolean }) {
    const warn: string[] = [];
    if (v.hunger < 20) warn.push('Nagyon éhes vagy – a munkavégzés és a gyógyulás lassul.');
    if (v.thirst < 20) warn.push('Szomjas vagy – igyál valamit.');
    if (v.fatigue > 85) warn.push('Kimerült vagy – pihenj vagy aludj.');
    if (v.hygiene < 20) warn.push('Ideje lenne lezuhanyozni.');
    if (v.stress > 80) warn.push('Nagyon stresszes vagy.');
    if (v.bac >= 0.5) warn.push(`Ittas vagy (${v.bac.toFixed(2)} ‰) – ne vezess!`);
    if (ctx.injuries.some((i) => i.bleeding && i.status === 'ACTIVE')) warn.push('Vérzel – azonnali ellátás szükséges!');
    const fractureLeg = ctx.injuries.some((i) => i.kind === 'FRACTURE' && /LAB/.test(i.body_part) && i.status !== 'HEALED');
    const concussion = ctx.injuries.some((i) => i.kind === 'CONCUSSION' && i.status !== 'HEALED');
    let eff = 100;
    if (v.hunger < 20) eff -= 15; if (v.thirst < 20) eff -= 15; if (v.fatigue > 85) eff -= 25; else if (v.fatigue > 60) eff -= 10;
    if (v.stress > 80) eff -= 10; if (v.bac >= 0.5) eff -= 20; if (ctx.injuries.some((i) => i.status === 'ACTIVE')) eff -= 20;
    const alive = v.life_state === 'ALIVE';
    return {
      canAct: alive,
      canWork: alive && !ctx.incapacitated && v.fatigue < 95,
      canSprint: alive && v.stamina > 10 && v.fatigue < 90 && !fractureLeg,
      canDrive: alive && v.bac < 0.01 && !concussion && v.fatigue < 95,
      workEfficiencyPct: Math.max(10, eff),
      skillGainPct: !alive ? 0 : v.fatigue > 90 || v.bac >= 0.5 ? 50 : 100,
      movementPct: fractureLeg ? 50 : v.stamina < 10 ? 70 : 100,
      warnings: warn,
    };
  }

  async view(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    return this.k.tx(async (t) => {
      const v = await this.settle(t, c.id);
      const injuries = await t.selectFrom('character_injuries').select(['public_id', 'kind', 'body_part', 'severity', 'bleeding', 'status', 'created_at', 'heals_at', 'rehab_sessions'])
        .where('character_id', '=', c.id).where('status', '<>', 'HEALED').orderBy('created_at', 'desc').execute();
      const inc = await t.selectFrom('incapacities').select(['reason', 'ends_at']).where('character_id', '=', c.id).where('revoked_at', 'is', null).where('ends_at', '>', new Date()).orderBy('ends_at', 'desc').executeTakeFirst();
      const online = await this.k.online(c.id, t);
      return { character: c.public_id, online, offlineProtection: (await this.k.int('life_offline_protection')) === 1,
        vitals: { health: v.health, hunger: v.hunger, thirst: v.thirst, energy: v.energy, fatigue: v.fatigue, hygiene: v.hygiene, stress: v.stress, stamina: v.stamina, bodyTemp: v.body_temp, bac: v.bac },
        lifeState: v.life_state, downedAt: v.downed_at,
        injuries: injuries.map((i: any) => ({ id: i.public_id, kind: i.kind, bodyPart: i.body_part, severity: i.severity, bleeding: i.bleeding, status: i.status, since: i.created_at, healsAt: i.heals_at, rehabSessions: i.rehab_sessions })),
        incapacity: inc ? { reason: inc.reason, until: inc.ends_at } : null,
        effects: this.effects(v, { injuries, incapacitated: !!inc }) };
    });
  }
  async history(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const r = await this.k.db.selectFrom('vitals_events').select(['source', 'delta', 'created_at']).where('character_id', '=', c.id).orderBy('id', 'desc').limit(50).execute();
    return { items: r.map((x: any) => ({ source: x.source, delta: x.delta, at: x.created_at })) };
  }
  /** Jelenlétváltás (Game Bridge CHARACTER_STATE): előbb a régi állapot szerint lezárjuk az időt. */
  async onPresence(charId: string) { await this.k.tx((t) => this.settle(t, charId, new Date(), true)); }
  /** élő állapot ellenőrzése egy művelethez */
  async requireAlive(t: any, charId: string) {
    const v = await this.settle(t, charId);
    if (v.life_state !== 'ALIVE') throw conflict('NOT_CONSCIOUS', v.life_state === 'DOWNED' ? 'A karakter eszméletlen és ellátásra vár.' : 'A karakter jelenleg nem cselekvőképes.');
    return v;
  }
}
