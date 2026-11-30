import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { randomBytes } from 'crypto';
import { randomUUID } from 'crypto';
import { UwCore } from './uw.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { InteractionsService } from '../life/interactions.service';

/**
 * NEMESIS CRIME ENGINE – központi, szerveroldali állapotgép minden fiktív bűnözési eseményhez (rablás, betörés, heist, járműbűnözés,
 * csempészszállítás, szervezeti küldetés).
 *
 *   PLANNING ──start──► ACTIVE ──(lépések: fizikai [Game Bridge] / fejtörő [Interaction Engine])──► SUCCEEDED
 *        │                 ├──(sikertelen fejtörő a kísérletkeret után)──────────────────────────────► FAILED
 *        └──(lejár)──► EXPIRED   ├──(vezető megszakítja, ha megszakítható)────────────────────────────────► ABORTED
 *                                └──(időkorlát)──────────────────────────────────────────────────────► EXPIRED
 *
 * A kliens soha nem dönti el a sikert vagy a jutalmat: a fejtörő megoldását és a jutalmat a szerver titkos magjából számolja,
 * a fizikai lépéseket (helyszínre érkezés, menekülés) csak hiteles játékadapter igazolhatja – jelenleg a Mock Game Adapter, és az is
 * csak teszt-fiók karakterén.
 */
const CAT_HU: Record<string, string> = { ROBBERY: 'rablás', BURGLARY: 'betörés', HEIST: 'rablás (nagyszabású)', VEHICLE: 'járműlopás', CONTRABAND: 'csempészet', DELIVERY: 'gyanús szállítás', MISSION: 'gyanús tevékenység', RACE: 'illegális verseny', ECONOMY: 'gazdasági bűncselekmény' };
const MAGASSAG = ['alacsony', 'átlagos', 'magas'];
const GENDER_HU: Record<string, string> = { FERFI: 'férfi', NO: 'nő', EGYEB: 'nem azonosítható' };

@Injectable()
export class CrimeService {
  constructor(private c: UwCore, private ix: InteractionsService) {}
  private get db() { return this.c.db; }
  readonly onSuccess = new Map<string, (t: any, run: any, def: any, participants: any[]) => Promise<any>>(); // kategóriánkénti horgok (jármű, terület…)

  // ---------- katalógus ----------
  async defs(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    const rows = await this.db.selectFrom('crime_defs as d').innerJoin('sdk_modules as m', 'm.id', 'd.module_id').selectAll('d').select(['m.status as module_status']).where('d.active', '=', true).orderBy('d.category').orderBy('d.difficulty').execute();
    const rep = await this.c.repOf(this.db, ch.id), ms = await this.c.membership(this.db, ch.id);
    const cds = await this.db.selectFrom('crime_cooldowns').select(['def_code', 'until']).where('scope', '=', 'CHARACTER').where('ref', '=', ch.id).where('until', '>', new Date()).execute();
    return { items: rows.map((d: any) => {
      const p = d.prerequisites || {}, locked: string[] = [];
      if (d.module_status !== 'ACTIVE') locked.push('A modul ki van kapcsolva.');
      if (p.minRep && rep < p.minRep) locked.push('Nagyobb alvilági ismertség kell.');
      if (p.groupKind) { const g = ms.find((m: any) => p.groupKind === 'ANY' || m.kind === p.groupKind); if (!g) locked.push(p.groupKind === 'ORG' ? 'Bűnszervezeti tagság kell.' : 'Banda- vagy szervezeti tagság kell.'); else if (p.groupMinLevel && g.level < p.groupMinLevel) locked.push(`${p.groupMinLevel}. szintű csoport kell.`); }
      const cd = cds.find((x: any) => x.def_code === d.code);
      return { code: d.code, category: d.category, name: d.name, description: d.description, difficulty: d.difficulty, risk: d.risk, participants: [d.min_participants, d.max_participants], roles: d.roles,
        stages: (d.stages || []).map((s: any) => ({ code: s.code, name: s.name, physical: !!s.physical, minigame: s.minigame?.type || null, role: s.role || null })),
        locationTypes: p.locationTypes || [], items: p.items || [], timeLimitS: d.time_limit_s, cooldownS: d.cooldown_s, interruptible: d.interruptible,
        reward: { cash: d.reward?.cashMin ? [d.reward.cashMin, d.reward.cashMax] : null, items: (d.reward?.items || []).map((i: any) => i.code) },
        cooldownUntil: cd?.until || null, locked };
    }) };
  }

  // ---------- tervezés, csatlakozás, indítás ----------
  async plan(u: AuthUser, d: { characterId: string; def: string; location?: string; target?: string; group?: string; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    this.c.assert((await this.c.int('crime_enabled')) === 1, 'CRIME_DISABLED', 'A bűnözési rendszer jelenleg ki van kapcsolva.', 'conflict');
    const key = `crime-plan:${ch.id}:${d.idempotencyKey}`;
    return this.c.tx(async (t) => {
      await this.c.k.lock(t, key);
      const prev = await t.selectFrom('crime_runs').select(['public_id']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, id: prev.public_id };
      const def = await t.selectFrom('crime_defs as d').innerJoin('sdk_modules as m', 'm.id', 'd.module_id').selectAll('d').select(['m.status as module_status']).where('d.code', '=', String(d.def).toUpperCase()).where('d.active', '=', true).executeTakeFirst();
      if (!def) throw notFound('CRIME_NOT_FOUND', 'Nincs ilyen esemény.');
      this.c.assert(def.module_status === 'ACTIVE', 'MODULE_DISABLED', `A(z) ${def.module_id} modul nincs bekapcsolva.`, 'conflict');
      await this.c.k.lock(t, `crime-char:${ch.id}`);
      await this.c.assertNotNewbie(t, ch.id);
      await this.assertFree(t, ch.id);
      await this.assertCooldown(t, 'CHARACTER', ch.id, def.code);
      const p = def.prerequisites || {};
      // csoport
      let group: any = null;
      if (d.group || p.groupKind) {
        const ms = await this.c.membership(t, ch.id);
        group = d.group ? ms.find((m: any) => m.public_id === String(d.group).toUpperCase()) : ms.find((m: any) => p.groupKind === 'ANY' || m.kind === p.groupKind);
        if (p.groupKind) {
          this.c.assert(group && (p.groupKind === 'ANY' || group.kind === p.groupKind), 'GROUP_REQUIRED', p.groupKind === 'ORG' ? 'Ehhez bűnszervezeti tagság kell.' : 'Ehhez csoporttagság kell.', 'forbidden');
          this.c.assert(!p.groupMinLevel || group.level >= p.groupMinLevel, 'GROUP_LEVEL', `Ehhez ${p.groupMinLevel}. szintű csoport kell.`, 'forbidden');
        }
        if (group) this.c.assert((group.permissions || []).includes('MISSIONS') || (group.permissions || []).includes('MANAGE'), 'GROUP_PERMISSION', 'Csoportos akciót csak MISSIONS jogú tag szervezhet.', 'forbidden');
        if (p.groupContact) this.c.assert(group && await t.selectFrom('crime_org_contacts').select('id').where('group_id', '=', group.group_id).where('contact_code', '=', p.groupContact).executeTakeFirst(), 'CONTACT_REQUIRED', 'Ehhez a csoport kapcsolati hálójában szerepelnie kell a megfelelő NPC-kapcsolatnak.', 'forbidden');
      }
      if (p.minRep) this.c.assert((await this.c.repOf(t, ch.id)) >= p.minRep, 'REPUTATION', 'Ehhez nagyobb alvilági ismertség kell.', 'forbidden');
      // helyszín
      let loc: any = null;
      if ((p.locationTypes || []).length) {
        this.c.assert(d.location, 'LOCATION_REQUIRED', 'Válassz helyszínt.');
        loc = await this.c.location(t, d.location!);
        this.c.assert(p.locationTypes.includes(loc.type), 'BAD_LOCATION', `Ez az esemény csak ilyen helyszínen indítható: ${p.locationTypes.join(', ')}.`);
        this.c.assert(loc.status === 'ACTIVE', 'LOCATION_CLOSED', 'A helyszín zárva van.', 'conflict');
        this.c.assert(!(loc.metadata && (loc.metadata as any).crimeDisabled), 'LOCATION_DISABLED', 'Ezen a helyszínen a tulajdonos letiltotta a bűnözési eseményeket.', 'forbidden');
        this.c.assert(!(await this.c.inProtectedZone(t, Number(loc.x), Number(loc.y))), 'PROTECTED_ZONE', 'Ez egy védett RP-zóna: itt bűnözési esemény nem indítható.', 'forbidden');
        if (loc.type === 'TERRITORY') { const tr = await t.selectFrom('territories').select(['kind']).where('location_id', '=', loc.id).executeTakeFirst(); this.c.assert(tr && tr.kind === 'NORMAL', 'NEUTRAL_TERRITORY', 'Semleges vagy védett területen nem lehet befolyást szerezni.', 'forbidden'); }
        await this.assertCooldown(t, 'LOCATION', loc.id, def.code);
        const today = Number((await t.selectFrom('crime_runs').select(sql<number>`count(*)::int`.as('n')).where('def_code', '=', def.code).where('location_id', '=', loc.id).where('created_at', '>=', sql`date_trunc('day', now())`).where('state', 'in', ['ACTIVE', 'SUCCEEDED', 'FAILED', 'ABORTED']).executeTakeFirst()).n);
        this.c.assert(today < def.daily_location_cap, 'LOCATION_DAILY_CAP', 'Ezen a helyszínen ma már nem indítható több ilyen esemény (farmolás elleni védelem).', 'conflict');
        if (['APARTMENT', 'PROPERTY'].includes(loc.type) && def.category === 'BURGLARY') {
          const pr = await t.selectFrom('properties').select(['id', 'owner_character_id']).where('location_id', '=', loc.id).executeTakeFirst();
          this.c.assert(pr, 'NO_PROPERTY', 'Ezen a helyszínen nincs ingatlan.');
          this.c.assert(pr.owner_character_id !== ch.id && !(await t.selectFrom('property_keys').select('id').where('property_id', '=', pr.id).where('character_id', '=', ch.id).where('revoked_at', 'is', null).executeTakeFirst()), 'OWN_PROPERTY', 'Saját vagy általad használt ingatlanba nem lehet „betörni”.', 'forbidden');
          await this.c.assertVictimAllowed(t, ch.id, pr.owner_character_id);
        }
      }
      // célpont (jármű)
      let targetRef: string | null = null;
      if (def.category === 'VEHICLE') {
        this.c.assert(d.target, 'TARGET_REQUIRED', 'Add meg a jármű rendszámát.');
        const v = await t.selectFrom('vehicles').select(['id', 'plate', 'owner_character_id', 'status', 'holder_character_id']).where('plate', '=', String(d.target).toUpperCase()).executeTakeFirst();
        if (!v) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen jármű.');
        const vs = await t.selectFrom('vehicle_crime_status').select(['status']).where('vehicle_id', '=', v.id).executeTakeFirst();
        if (def.code === 'AUTOLOPAS') {
          this.c.assert(v.owner_character_id !== ch.id, 'OWN_VEHICLE', 'A saját járművedet nem lophatod el.', 'forbidden');
          await this.c.assertVictimAllowed(t, ch.id, v.owner_character_id);
          this.c.assert(v.status === 'ACTIVE' && !(vs && ['STOLEN', 'CHOPPED'].includes(vs.status)), 'VEHICLE_UNAVAILABLE', 'Ez a jármű most nem célpont.', 'conflict');
        } else {
          this.c.assert(vs && vs.status === 'STOLEN' && v.holder_character_id === ch.id, 'NOT_HOLDER', 'Ehhez nálad lévő lopott jármű kell.', 'forbidden');
        }
        targetRef = v.id;
        await this.assertCooldown(t, 'TARGET', v.id, def.code);
      }
      // kötelező tárgyak (a fogyó tárgyak csak indításkor vonódnak le)
      for (const it of p.items || []) {
        const cont = await this.c.k.charContainer(t, ch.id);
        const have = Number((await t.selectFrom('item_instances').select(sql<number>`COALESCE(sum(quantity),0)::int`.as('n')).where('container_id', '=', cont.id).where('item_code', '=', it.code).executeTakeFirst()).n);
        this.c.assert(have >= it.qty, 'MISSING_ITEM', `Szükséges tárgy hiányzik: ${it.qty} × ${it.code}.`);
      }
      const pid = await this.c.nextId('AKC', t);
      let run: any;
      try {
        run = await t.insertInto('crime_runs').values({ public_id: pid, def_code: def.code, leader_character_id: ch.id, group_id: group?.group_id || null, location_id: loc?.id || null, target_ref: targetRef, seed: this.c.newSeed(), idempotency_key: key }).returning(['id']).executeTakeFirstOrThrow();
      } catch (e: any) { if (e?.code === '23505') throw conflict('LOCATION_BUSY', 'Ezen a helyszínen már folyamatban van egy esemény.'); throw e; }
      const roles = def.roles || [];
      await t.insertInto('crime_run_participants').values({ run_id: run.id, character_id: ch.id, role_code: roles[0]?.code || null }).execute();
      await this.ev(t, run.id, 'PLANNED', { def: def.code, location: loc?.public_id || null, group: group?.public_id || null }, ch.id);
      return { ok: true, replayed: false, id: pid };
    });
  }
  private async assertFree(t: any, charId: string) {
    const busy = await t.selectFrom('crime_run_participants as p').innerJoin('crime_runs as r', 'r.id', 'p.run_id').select('r.public_id').where('p.character_id', '=', charId).where('p.status', '=', 'JOINED').where('r.state', 'in', ['PLANNING', 'ACTIVE']).executeTakeFirst();
    this.c.assert(!busy, 'ALREADY_IN_CRIME', `Már részt veszel egy folyamatban lévő eseményben (${busy?.public_id}).`, 'conflict');
  }
  private async assertCooldown(t: any, scope: string, ref: string, def: string) {
    const cd = await t.selectFrom('crime_cooldowns').select('until').where('scope', '=', scope).where('ref', '=', ref).where('def_code', '=', def).where('until', '>', new Date()).executeTakeFirst();
    if (cd) throw conflict(scope === 'CHARACTER' ? 'COOLDOWN' : 'LOCATION_COOLDOWN', `${scope === 'CHARACTER' ? 'Ezt' : 'Itt ezt'} ${new Date(cd.until).toLocaleString('hu-HU')} után lehet újra.`);
  }
  private ev(t: any, runId: string | null, kind: string, data: any, actor?: string | null) { return t.insertInto('crime_events').values({ run_id: runId, kind, data: JSON.stringify(data ?? {}), actor_character_id: actor || null }).execute(); }
  private async runFor(t: any, ref: string, lock = true) {
    let q = t.selectFrom('crime_runs').selectAll().where('public_id', '=', String(ref).toUpperCase()); if (lock) q = q.forUpdate();
    const r = await q.executeTakeFirst(); if (!r) throw notFound('RUN_NOT_FOUND', 'Nincs ilyen esemény.');
    const def = await t.selectFrom('crime_defs').selectAll().where('code', '=', r.def_code).executeTakeFirstOrThrow();
    return { r, def };
  }
  private async parts(t: any, runId: string) {
    return t.selectFrom('crime_run_participants as p').innerJoin('characters as c', 'c.id', 'p.character_id').select(['p.character_id', 'p.role_code', 'p.status', 'c.public_id', 'c.last_name', 'c.first_name', 'c.gender', 'c.user_id'])
      .where('p.run_id', '=', runId).where('p.status', '=', 'JOINED').orderBy('p.id').execute();
  }

  async join(u: AuthUser, d: { characterId: string; run: string; role?: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      await this.c.k.lock(t, `crime-char:${ch.id}`);
      const { r, def } = await this.runFor(t, d.run);
      this.c.assert(r.state === 'PLANNING', 'NOT_PLANNING', 'Ehhez az eseményhez már nem lehet csatlakozni.', 'conflict');
      await this.c.k.requireModule(def.module_id, 'ez az esemény');
      await this.c.assertNotNewbie(t, ch.id);
      await this.assertFree(t, ch.id); await this.assertCooldown(t, 'CHARACTER', ch.id, def.code);
      // ugyanannak a felhasználónak két karaktere nem lehet egy eseményben (alt-farmolás ellen)
      const same = await t.selectFrom('crime_run_participants as p').innerJoin('characters as c', 'c.id', 'p.character_id').select('p.id').where('p.run_id', '=', r.id).where('p.status', '=', 'JOINED').where('c.user_id', '=', u.id).where('c.id', '<>', ch.id).executeTakeFirst();
      this.c.assert(!same, 'SAME_USER', 'Ugyanannak a felhasználónak csak egy karaktere vehet részt egy eseményben.', 'forbidden');
      if (r.group_id) this.c.assert((await this.c.membership(t, ch.id)).some((m: any) => m.group_id === r.group_id), 'GROUP_ONLY', 'Csak a szervező csoport tagjai csatlakozhatnak.', 'forbidden');
      const ps = await this.parts(t, r.id);
      this.c.assert(ps.length < def.max_participants, 'RUN_FULL', 'Az esemény betelt.', 'conflict');
      const roles = def.roles || []; let role: string | null = null;
      if (roles.length) {
        role = String(d.role || '').toUpperCase(); const rd = roles.find((x: any) => x.code === role);
        this.c.assert(rd, 'BAD_ROLE', `Válassz szerepet: ${roles.map((x: any) => x.code).join(', ')}.`);
        this.c.assert(ps.filter((p: any) => p.role_code === role).length < rd.max, 'ROLE_FULL', 'Ez a szerep betelt.', 'conflict');
      }
      await t.insertInto('crime_run_participants').values({ run_id: r.id, character_id: ch.id, role_code: role }).onConflict((oc: any) => oc.columns(['run_id', 'character_id']).doUpdateSet({ status: 'JOINED', role_code: role })).execute();
      await this.ev(t, r.id, 'JOINED', { role }, ch.id);
      return { ok: true };
    });
  }
  async leave(u: AuthUser, d: { characterId: string; run: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const { r } = await this.runFor(t, d.run);
      this.c.assert(r.state === 'PLANNING', 'NOT_PLANNING', 'Csak tervezés közben lehet kilépni.', 'conflict');
      if (r.leader_character_id === ch.id) { await t.updateTable('crime_runs').set({ state: 'ABORTED', finished_at: new Date() }).where('id', '=', r.id).execute(); await this.ev(t, r.id, 'CANCELLED', {}, ch.id); return { ok: true, cancelled: true }; }
      await t.updateTable('crime_run_participants').set({ status: 'LEFT' }).where('run_id', '=', r.id).where('character_id', '=', ch.id).execute();
      return { ok: true };
    });
  }
  async start(u: AuthUser, d: { characterId: string; run: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const { r, def } = await this.runFor(t, d.run);
      this.c.assert(r.leader_character_id === ch.id, 'LEADER_ONLY', 'Csak a szervező indíthatja.', 'forbidden');
      this.c.assert(r.state === 'PLANNING', 'NOT_PLANNING', 'Az esemény már elindult vagy lezárult.', 'conflict');
      await this.c.k.requireModule(def.module_id, 'ez az esemény');
      const ps = await this.parts(t, r.id);
      this.c.assert(ps.length >= def.min_participants, 'NOT_ENOUGH', `Legalább ${def.min_participants} résztvevő kell.`, 'conflict');
      for (const rd of def.roles || []) this.c.assert(ps.filter((p: any) => p.role_code === rd.code).length >= rd.min, 'ROLE_MISSING', `Hiányzó szerep: ${rd.name}.`, 'conflict');
      const p = def.prerequisites || {};
      const minPolice = Math.max(Number(p.minPoliceOnDuty || 0), await this.c.int('crime_min_police_on_duty'));
      if (minPolice > 0) this.c.assert((await this.c.policeOnDuty(t)) >= minPolice, 'NOT_ENOUGH_POLICE', `Ehhez legalább ${minPolice} szolgálatban lévő rendőr kell (kiegyensúlyozás).`, 'conflict');
      for (const it of p.items || []) if (it.consume) {
        await this.c.k.takeByCode(t, ch.id, it.code, it.qty);
        await this.c.k.itemEvent(t, { key: `crime-use:${r.id}:${it.code}`, kind: 'CRIME_USE', code: it.code, qty: it.qty, charId: ch.id, userId: u.id });
      }
      const now = new Date();
      const alert = def.police_alert || {};
      const alertDue = alert.chance > 0 && this.c.chance(r.seed, 'alert', Number(alert.chance)) ? new Date(now.getTime() + Number(alert.delayS || 0) * 1000) : null;
      await t.updateTable('crime_runs').set({ state: 'ACTIVE', started_at: now, deadline_at: new Date(now.getTime() + def.time_limit_s * 1000), alert_due_at: alertDue }).where('id', '=', r.id).execute();
      if (r.location_id && def.location_cooldown_s > 0) await this.cooldown(t, 'LOCATION', r.location_id, def.code, def.location_cooldown_s);
      await this.ev(t, r.id, 'STARTED', { participants: ps.length }, ch.id);
      if (alertDue && Number(alert.delayS || 0) === 0) await this.raiseAlert(t, r.id);
      return { ok: true, state: 'ACTIVE', deadlineAt: new Date(now.getTime() + def.time_limit_s * 1000) };
    });
  }
  private async cooldown(t: any, scope: string, ref: string, def: string, s: number) {
    // CORE 7.1: ismételt visszaélés ellen – ugyanazon a játéknapon minden ismétlés hosszabb várakozást kap
    if (scope === 'CHARACTER') {
      const n = Number((await sql<any>`SELECT count(*)::int n FROM crime_run_participants p JOIN crime_runs r ON r.id = p.run_id WHERE p.character_id = ${ref} AND r.def_code = ${def} AND r.started_at >= now() - interval '24 hours' AND r.state <> 'PLANNING'`.execute(t)).rows[0].n);
      s = Math.round(s * (1 + Math.max(0, n - 1) * (await this.c.int('crime_repeat_cooldown_pct')) / 100));
    }
    const until = new Date(Date.now() + s * 1000);
    return t.insertInto('crime_cooldowns').values({ scope, ref, def_code: def, until }).onConflict((oc: any) => oc.columns(['scope', 'ref', 'def_code']).doUpdateSet({ until })).execute();
  }

  // ---------- lépések ----------
  /** Fejtörős lépés indítása: Interaction Engine futás (szerveroldali idő, egyszerre egy tevékenység) + a megoldás nélküli feladvány */
  async stageStart(u: AuthUser, d: { characterId: string; run: string; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    const ixr = await this.ix.start({ userId: u.id, role: u.role, charId: ch.id, code: 'BUNOZES_LEPES', target: { run: String(d.run).toUpperCase() }, key: `crime-stage:${d.idempotencyKey}`, source: 'WEB' });
    await this.ensureStageRow(String(d.run).toUpperCase(), ch.id, ixr.id);
    const st = await this.db.selectFrom('crime_run_stages as s').innerJoin('crime_runs as r', 'r.id', 's.run_id').select(['s.puzzle', 's.stage_code', 's.attempts']).where('r.public_id', '=', String(d.run).toUpperCase()).where('s.stage_index', '=', sql`r.stage_index`).executeTakeFirst();
    return { interaction: ixr, stage: st?.stage_code, puzzle: st?.puzzle, attempts: st?.attempts ?? 0, maxAttempts: await this.c.int('crime_stage_attempts') };
  }
  /** a lépés aktuális állapota (csak résztvevőnek) */
  async current(t: any, r: any, def: any) {
    const stage = (def.stages || [])[r.stage_index];
    return stage ? { index: r.stage_index, ...stage } : null;
  }
  /** KÓDFEJTÉS: tipp → találat-visszajelzés (a titkos kódot a szerver a magból számolja, nem tárolja nyíltan) */
  async guess(u: AuthUser, d: { characterId: string; run: string; guess: number[] }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const { r, def } = await this.runFor(t, d.run);
      this.c.assert(r.state === 'ACTIVE', 'NOT_ACTIVE', 'Az esemény nem aktív.', 'conflict');
      const s = await t.selectFrom('crime_run_stages').selectAll().where('run_id', '=', r.id).where('stage_index', '=', r.stage_index).forUpdate().executeTakeFirst();
      this.c.assert(s && s.status === 'OPEN' && s.character_id === ch.id, 'NO_OPEN_STAGE', 'Nincs nálad nyitott fejtörő.', 'conflict');
      const stage = def.stages[r.stage_index];
      this.c.assert(stage.minigame?.type === 'KODFEJTES', 'NOT_CODE', 'Ennél a lépésnél nincs tippelés.');
      const max = await this.c.int('crime_stage_attempts');
      this.c.assert(s.attempts < max * 2, 'TOO_MANY_GUESSES', 'Elfogytak a tippek.', 'conflict');
      const sol = this.c.puzzle(r.seed, `stage${r.stage_index}`, 'KODFEJTES', stage.minigame.difficulty).solution as number[];
      this.c.assert(Array.isArray(d.guess) && d.guess.length === sol.length && d.guess.every((x) => Number.isInteger(x) && x >= 0 && x < 6), 'BAD_GUESS', `A tipp ${sol.length} darab 0–5 közötti szám.`);
      await t.updateTable('crime_run_stages').set({ attempts: s.attempts + 1 }).where('id', '=', s.id).execute();
      const fb = this.c.feedback(sol, d.guess);
      await this.ev(t, r.id, 'GUESS', { stage: stage.code, ...fb }, ch.id);
      return { ...fb, solved: fb.exact === sol.length, attemptsLeft: max * 2 - s.attempts - 1 };
    });
  }
  /** a fejtörő megoldásának beküldése = az Interaction Engine futás lezárása (a kezelő ellenőriz) */
  async submit(u: AuthUser, d: { characterId: string; run: string; interactionId: string; answer: any }) {
    const ch = await this.c.myChar(u, d.characterId);
    await this.db.updateTable('interaction_runs').set({ target: sql`target || ${JSON.stringify({ answer: d.answer ?? null, submittedAt: Date.now() })}::jsonb` }).where('public_id', '=', String(d.interactionId).toUpperCase()).where('character_id', '=', ch.id).where('status', '=', 'STARTED').execute();
    const res = await this.ix.complete({ userId: u.id, role: u.role, charId: ch.id, runId: d.interactionId }).catch((e: any) => { throw e; });
    const r = await this.db.selectFrom('crime_runs').select(['state', 'stage_index', 'outcome']).where('public_id', '=', String(d.run).toUpperCase()).executeTakeFirst();
    return { interaction: res, run: r };
  }

  /** Interaction Engine-kezelők (a crime.core modul regisztrálja) */
  /** CORE 7.2: fizikai lépés az Interaction Engine-ben – webről nem indítható, csak a Game Bridge hozza létre (bridgeStep) */
  physicalHandler() {
    return { validate: async () => { throw conflict('ADAPTER_REQUIRED', 'A fizikai lépést csak a játékszerver (Game Bridge) igazolhatja.'); }, complete: async () => ({}) };
  }
  handlers() {
    return {
      validate: async (ctx: any) => {
        const r = await this.db.selectFrom('crime_runs').selectAll().where('public_id', '=', String(ctx.target.run || '')).executeTakeFirst();
        if (!r) throw notFound('RUN_NOT_FOUND', 'Nincs ilyen esemény.');
        this.c.assert(r.state === 'ACTIVE', 'NOT_ACTIVE', 'Az esemény nem aktív.', 'conflict');
        this.c.assert(!r.deadline_at || new Date(r.deadline_at) > new Date(), 'DEADLINE', 'Lejárt az időkorlát.', 'conflict');
        const def = await this.db.selectFrom('crime_defs').selectAll().where('code', '=', r.def_code).executeTakeFirstOrThrow();
        const stage = def.stages[r.stage_index];
        this.c.assert(stage && !stage.physical && stage.minigame, 'PHYSICAL_STAGE', 'Ezt a lépést csak a játékszerver (Game Bridge) igazolhatja.', 'conflict');
        const me = await this.db.selectFrom('crime_run_participants').select(['role_code']).where('run_id', '=', r.id).where('character_id', '=', ctx.characterId).where('status', '=', 'JOINED').executeTakeFirst();
        this.c.assert(me, 'NOT_PARTICIPANT', 'Nem vagy résztvevője ennek az eseménynek.', 'forbidden');
        this.c.assert(!stage.role || me.role_code === stage.role, 'WRONG_ROLE', `Ezt a lépést a(z) ${stage.role} szerepű résztvevő végzi.`, 'forbidden');
        // a lépés-sor (fejtörő) itt jön létre / nyílik újra – a futás indításakor az Interaction Engine tranzakcióján kívül
        const ex = await this.db.selectFrom('crime_run_stages').selectAll().where('run_id', '=', r.id).where('stage_index', '=', r.stage_index).executeTakeFirst();
        if (ex) {
          this.c.assert(ex.status === 'OPEN', 'STAGE_CLOSED', 'Ez a lépés már lezárult.', 'conflict');
          this.c.assert(ex.attempts < (await this.c.int('crime_stage_attempts')) * 2, 'NO_ATTEMPTS', 'Elfogytak a kísérletek.', 'conflict');
        }
      },
      duration: async (ctx: any) => {
        const r = await this.db.selectFrom('crime_runs').select(['def_code', 'stage_index', 'seed']).where('public_id', '=', String(ctx.target.run || '')).executeTakeFirst();
        const def = r && await this.db.selectFrom('crime_defs').select('stages').where('code', '=', r.def_code).executeTakeFirst();
        const st = def?.stages?.[r!.stage_index]; if (!st) return null;
        if (st.minigame?.type === 'IDOZITES') { const s = this.c.puzzle(r!.seed, `stage${r!.stage_index}`, 'IDOZITES', st.minigame.difficulty).solution as any; return Math.max(1000, s.targetMs - s.windowMs / 2 - 300); }
        return Number(st.durationS || 5) * 1000;
      },
      complete: async (ctx: any) => this.c.tx(async (t) => {
        const { r, def } = await this.runFor(t, ctx.target.run);
        this.c.assert(r.state === 'ACTIVE', 'NOT_ACTIVE', 'Az esemény már nem aktív.', 'conflict');
        const stage = def.stages[r.stage_index];
        const ixr = await t.selectFrom('interaction_runs').select(['id', 'started_at', 'target']).where('public_id', '=', ctx.runId).executeTakeFirstOrThrow();
        let s = await t.selectFrom('crime_run_stages').selectAll().where('run_id', '=', r.id).where('stage_index', '=', r.stage_index).forUpdate().executeTakeFirst();
        const pz = this.c.puzzle(r.seed, `stage${r.stage_index}`, stage.minigame.type, stage.minigame.difficulty);
        if (!s) s = await t.insertInto('crime_run_stages').values({ run_id: r.id, stage_index: r.stage_index, stage_code: stage.code, character_id: ctx.characterId, interaction_run_id: ixr.id, puzzle: JSON.stringify(pz.pub), solution_hash: this.c.hmac(`${r.id}|${r.stage_index}|${JSON.stringify(pz.solution)}`) }).returningAll().executeTakeFirstOrThrow();
        const answer = (ixr.target as any)?.answer;
        let ok = false;
        if (stage.minigame.type === 'IDOZITES') { const sub = Number((ixr.target as any)?.submittedAt || Date.now()), el = sub - new Date(ixr.started_at).getTime(), sol = pz.solution as any; ok = Math.abs(el - sol.targetMs) <= sol.windowMs / 2; }
        else ok = JSON.stringify(answer) === JSON.stringify(pz.solution);
        const attempts = s.attempts + 1, max = await this.c.int('crime_stage_attempts');
        await t.updateTable('crime_run_stages').set({ attempts, character_id: ctx.characterId, interaction_run_id: ixr.id }).where('id', '=', s.id).execute();
        await this.ev(t, r.id, ok ? 'STAGE_PASSED' : 'STAGE_ATTEMPT_FAILED', { stage: stage.code, attempts }, ctx.characterId);
        if (!ok) {
          if (attempts >= max) { await t.updateTable('crime_run_stages').set({ status: 'FAILED', finished_at: new Date() }).where('id', '=', s.id).execute(); await this.finalize(t, r, def, false, 'A fejtörő nem sikerült a megengedett kísérletszámon belül.'); return { passed: false, runFailed: true }; }
          return { passed: false, attemptsLeft: max - attempts };
        }
        await t.updateTable('crime_run_stages').set({ status: 'PASSED', finished_at: new Date() }).where('id', '=', s.id).execute();
        return this.advance(t, r, def);
      }),
    };
  }
  /** a puzzle-sor korai létrehozása a stageStart válaszához (a kliens a feladványt a lépés indulásakor kapja meg) */
  async ensureStageRow(publicRun: string, charId: string, ixPublicId: string) {
    return this.c.tx(async (t) => {
      const { r, def } = await this.runFor(t, publicRun);
      const stage = def.stages[r.stage_index]; if (!stage?.minigame) return;
      const ixr = await t.selectFrom('interaction_runs').select(['id']).where('public_id', '=', ixPublicId).executeTakeFirstOrThrow();
      const pz = this.c.puzzle(r.seed, `stage${r.stage_index}`, stage.minigame.type, stage.minigame.difficulty);
      await t.insertInto('crime_run_stages').values({ run_id: r.id, stage_index: r.stage_index, stage_code: stage.code, character_id: charId, interaction_run_id: ixr.id, puzzle: JSON.stringify(pz.pub), solution_hash: this.c.hmac(`${r.id}|${r.stage_index}|${JSON.stringify(pz.solution)}`) })
        .onConflict((oc: any) => oc.columns(['run_id', 'stage_index']).doUpdateSet({ character_id: charId, interaction_run_id: ixr.id })).execute();
    });
  }
  private async advance(t: any, r: any, def: any) {
    const next = r.stage_index + 1;
    if (next >= def.stages.length) { const out = await this.finalize(t, r, def, true); return { passed: true, runSucceeded: true, outcome: out }; }
    await t.updateTable('crime_runs').set({ stage_index: next }).where('id', '=', r.id).execute();
    return { passed: true, nextStage: def.stages[next].code };
  }
  /** Game Bridge: fizikai lépés igazolása (CRIME_STEP). Csak a soron következő, fizikai lépésre; a résztvevő karakterére. */
  async bridgeStep(charId: string, p: { runId: string; stage: string; outcome?: 'OK' | 'FAIL' }, source: string) {
    return this.c.tx(async (t) => {
      const { r, def } = await this.runFor(t, p.runId);
      this.c.assert(r.state === 'ACTIVE', 'NOT_ACTIVE', 'Az esemény nem aktív.', 'conflict');
      const stage = def.stages[r.stage_index];
      this.c.assert(stage && stage.physical && stage.code === String(p.stage).toUpperCase(), 'WRONG_STAGE', `A soron következő lépés: ${stage?.code}.`, 'conflict');
      const me = await t.selectFrom('crime_run_participants').select(['role_code']).where('run_id', '=', r.id).where('character_id', '=', charId).where('status', '=', 'JOINED').executeTakeFirst();
      this.c.assert(me, 'NOT_PARTICIPANT', 'A karakter nem résztvevő.', 'forbidden');
      // szerephez kötött fizikai lépés: a szerep birtokosa – vagy ha a szerep opcionális és nincs betöltve, bárki
      const roleTaken = await t.selectFrom('crime_run_participants').select('id').where('run_id', '=', r.id).where('role_code', '=', stage.role || '-').where('status', '=', 'JOINED').executeTakeFirst();
      this.c.assert(!stage.role || me.role_code === stage.role || !roleTaken, 'WRONG_ROLE', `Ezt a lépést a(z) ${stage.role} szerepű résztvevő végzi.`, 'forbidden');
      await t.insertInto('crime_run_stages').values({ run_id: r.id, stage_index: r.stage_index, stage_code: stage.code, character_id: charId, puzzle: JSON.stringify({ type: 'PHYSICAL', source }), solution_hash: '-', status: p.outcome === 'FAIL' ? 'FAILED' : 'PASSED', attempts: 1, finished_at: new Date() })
        .onConflict((oc: any) => oc.columns(['run_id', 'stage_index']).doNothing()).execute();
      // CORE 7.2: a fizikai lépés is az Interaction Engine futásaként rögzül (közös napló, egységes állapot) – ugyanabban a tranzakcióban.
      // A futást csak a játékszerver (vagy teszt-fiókon a Mock adapter) hozhatja létre; a webről indítva a kezelő elutasítja.
      const ixPid = await this.c.nextId('IX', t, 8);
      const ixr = await t.insertInto('interaction_runs').values({ public_id: ixPid, def_code: 'BUNOZES_FIZIKAI', character_id: charId, target: JSON.stringify({ run: r.public_id, stage: stage.code }),
        status: p.outcome === 'FAIL' ? 'FAILED' : 'COMPLETED', source: source === 'GAME_BRIDGE' ? 'GAME_BRIDGE' : 'MOCK_ADAPTER', physical_verified: source === 'GAME_BRIDGE',
        idempotency_key: `crime-phys:${r.id}:${r.stage_index}`, completes_at: new Date(), finished_at: new Date(), result: JSON.stringify({ outcome: p.outcome || 'OK' }) } as any)
        .onConflict((oc: any) => oc.column('idempotency_key').doNothing()).returning('id').executeTakeFirst();
      if (ixr) await t.updateTable('crime_run_stages').set({ interaction_run_id: ixr.id } as any).where('run_id', '=', r.id).where('stage_index', '=', r.stage_index).execute();
      await this.ev(t, r.id, 'PHYSICAL_STEP', { stage: stage.code, outcome: p.outcome || 'OK', source, physicalVerified: source === 'GAME_BRIDGE', interaction: ixPid }, charId);
      if (p.outcome === 'FAIL') { await this.finalize(t, r, def, false, 'A játékszerver sikertelen fizikai lépést jelentett.'); return { ok: true, state: 'FAILED' }; }
      const res = await this.advance(t, r, def);
      return { ok: true, ...res };
    });
  }
  async abort(u: AuthUser, d: { characterId: string; run: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const { r, def } = await this.runFor(t, d.run);
      this.c.assert(r.leader_character_id === ch.id, 'LEADER_ONLY', 'Csak a szervező szakíthatja meg.', 'forbidden');
      this.c.assert(r.state === 'ACTIVE', 'NOT_ACTIVE', 'Csak aktív esemény szakítható meg.', 'conflict');
      this.c.assert(def.interruptible, 'NOT_INTERRUPTIBLE', 'Ez az esemény nem szakítható meg.', 'conflict');
      await this.finalize(t, r, def, false, 'A szervező megszakította.', 'ABORTED');
      return { ok: true, state: 'ABORTED' };
    });
  }

  // ---------- lezárás: jutalom, hírnév, bizonyíték, várakozás (EGYSZER, idempotensen) ----------
  async finalize(t: any, r: any, def: any, success: boolean, note?: string, state?: string) {
    const cur = await t.selectFrom('crime_runs').select(['state']).where('id', '=', r.id).forUpdate().executeTakeFirst();
    if (!['ACTIVE', 'PLANNING'].includes(cur.state)) return null; // már lezárva – visszajátszás ellen
    const ps = await this.parts(t, r.id);
    const outcome: any = { success, note: note || null, cash: '0', items: [] as any[], evidence: 0 };
    const rw = def.reward || {};
    if (success) {
      // pénz: szerveroldali véletlen a definíció tartományában, a napi NPC-kifizetési kereten belül, TISZTÁZATLAN készpénzként
      if (rw.cashMax) {
        // CORE 7.1: kockázat–jutalom egyensúly: rendőri létszám szerinti szorzó + ugyanazon a napon ismételt típus csökkenő jutalma
        const base = BigInt(this.c.randInt(r.seed, 'cash', Number(rw.cashMin || 0), Number(rw.cashMax)));
        const polPct = await this.c.policeMultiplierPct(t);
        const reps = Number((await sql<any>`SELECT count(*)::int n FROM crime_runs WHERE leader_character_id = ${r.leader_character_id} AND def_code = ${def.code} AND state = 'SUCCEEDED' AND finished_at >= now() - interval '24 hours'`.execute(t)).rows[0].n);
        const repPct = Math.max(await this.c.int('crime_repeat_floor_pct'), 100 - reps * (await this.c.int('crime_repeat_decay_pct')));
        let cash = (base * BigInt(polPct) * BigInt(repPct)) / 10000n;
        cash = await this.c.globalRoom(t, cash);                 // napi + heti globális keret (atomi)
        const tier: 'ROUTINE' | 'HIGH' = def.risk >= (await this.c.int('crime_highrisk_min_risk')) ? 'HIGH' : 'ROUTINE';   // CORE 8.1
        if (cash > 0n) {
          const lines: any[] = []; let paid = 0n;
          let groupCut = 0n;
          if (r.group_id) { groupCut = cash / 5n; lines.push({ accountId: (await this.c.groupAccount(t, r.group_id, 'DIRTY_CASH')).id, amount: groupCut }); paid += groupCut; }
          const rest = cash - groupCut, each = rest / BigInt(ps.length); let rem = rest - each * BigInt(ps.length);
          const shares: { charId: string; amt: bigint }[] = [];
          for (const p of ps) { const want = each + rem; rem = 0n; const got = await this.c.charRoom(t, p.character_id, want, tier); if (got > 0n) { lines.push({ accountId: (await this.c.dirtyAccount(t, p.character_id)).id, amount: got }); shares.push({ charId: p.character_id, amt: got }); paid += got; } }
          if (paid > 0n) {
            const entryId = randomUUID();
            lines.push({ accountId: (await this.c.treasury(t)).id, amount: -paid });
            for (const sh of shares) await this.c.emit(t, { tier, source: 'CRIME_PAYOUT', module: def.module_id, charId: sh.charId, groupId: r.group_id, amount: sh.amt, ref: `run:${r.public_id}`, entryId });
            if (groupCut > 0n) await this.c.emit(t, { tier, source: 'CRIME_PAYOUT', module: def.module_id, groupId: r.group_id, amount: groupCut, ref: `run:${r.public_id}:group`, entryId });
            const e = await this.c.post(t, { id: entryId, idempotencyKey: `crime-pay:${r.id}`, type: 'CRIME_PAYOUT', reason: `Fiktív bűnözési esemény bevétele – ${def.name} (${r.public_id})`, actorUserId: null, actorCharacterId: r.leader_character_id,
              metadata: { run: r.public_id, def: def.code, groupCut: groupCut.toString(), policePct: polPct, repeatPct: repPct, tier }, lines });
            await t.updateTable('crime_runs').set({ payout_entry_id: e.id }).where('id', '=', r.id).execute();
          }
          outcome.cash = paid.toString(); outcome.groupCut = groupCut.toString();
        }
        outcome.multipliers = { policePct: polPct, repeatPct: repPct };
      }
      // zsákmány: szerveroldali esély és mennyiség; a vezető tárolójába (ha nem fér el: a csoport raktárába, ha van)
      for (const [i, it] of (rw.items || []).entries()) {
        if (!this.c.chance(r.seed, `item${i}`, Number(it.chance ?? 100))) continue;
        const qty = this.c.randInt(r.seed, `itemq${i}`, Number(it.min || 1), Number(it.max || it.min || 1));
        let placed = 'CHARACTER';
        try { await this.c.k.give(t, r.leader_character_id, it.code, qty); }
        catch (e: any) {
          if (e?.response?.code !== 'CAPACITY' || !r.group_id) throw e;
          const gc = await t.selectFrom('containers').select('id').where('kind', '=', 'CRIME_GROUP').where('ref_id', '=', r.group_id).executeTakeFirstOrThrow();
          await this.c.k.inventory.put(t, gc.id, it.code, qty); placed = 'GROUP';
        }
        await this.c.k.itemEvent(t, { key: `crime-loot:${r.id}:${i}`, kind: 'LOOT', code: it.code, qty, charId: r.leader_character_id });
        await this.c.emit(t, { source: 'CRIME_LOOT', module: def.module_id, charId: r.leader_character_id, groupId: r.group_id, item: it.code, qty, ref: `run:${r.public_id}:loot${i}` });
        outcome.items.push({ code: it.code, qty, placed });
      }
      const hook = this.onSuccess.get(def.code) || this.onSuccess.get(def.category);
      if (hook) outcome.extra = await hook(t, r, def, ps);
    }
    // hírnév, tapasztalat, csoportfejlődés (bizalmas)
    const repOn = await this.c.k.moduleActive('crime.reputation');
    for (const p of ps) {
      if (repOn) await this.c.repAdjust(t, p.character_id, success ? Number(rw.rep || 1) : 1, `run:${r.id}:${success ? 'ok' : 'fail'}`, def.module_id);
      await this.c.experience(t, p.character_id, def.category, success, success ? 10 * def.difficulty : 2 * def.difficulty);
      await t.updateTable('crime_group_members').set({ trust: sql`LEAST(100, GREATEST(0, trust + ${success ? 2 : -1}))` }).where('character_id', '=', p.character_id).where('status', '=', 'ACTIVE').execute();
      if (def.cooldown_s > 0) await this.cooldown(t, 'CHARACTER', p.character_id, def.code, def.cooldown_s);
    }
    if (r.group_id) { await this.c.groupXp(t, r.group_id, success ? Number(rw.groupXp || 10) : 2); await this.c.groupRep(t, r.group_id, success ? Math.ceil(def.difficulty * 2) : 0, `${def.name} (${success ? 'siker' : 'kudarc'})`, `run:${r.id}`); }
    if (r.target_ref && def.cooldown_s > 0) await this.cooldown(t, 'TARGET', r.target_ref, def.code, def.location_cooldown_s || def.cooldown_s);
    // bizonyítékok: a tett nyomot hagy – sikertelen eseménynél is
    outcome.evidence = (await this.c.k.moduleActive('crime.evidence')) ? await this.evidence(t, r, def, ps) : 0;
    // tulajdonosi értesítés betörésnél (a tettesről semmilyen adat nélkül)
    if (def.category === 'BURGLARY' && r.location_id) {
      const pr = await t.selectFrom('properties').select(['owner_character_id', 'public_id']).where('location_id', '=', r.location_id).executeTakeFirst();
      if (pr?.owner_character_id) await this.c.k.notifyChar(pr.owner_character_id, { kind: 'CRIME_PROPERTY', title: 'Betörés az ingatlanodban', body: `Behatolás történt (${pr.public_id}). A rendőrség értesítést kaphat; tegyél bejelentést az Ügyfélkapun.`, link: '#ugyfelkapu' });
    }
    await t.updateTable('crime_runs').set({ state: state || (success ? 'SUCCEEDED' : 'FAILED'), finished_at: new Date(), outcome: JSON.stringify(outcome) }).where('id', '=', r.id).execute();
    await this.ev(t, r.id, success ? 'SUCCEEDED' : (state || 'FAILED'), outcome);
    return outcome;
  }
  /** fiktív nyomok generálása – a tettes kilétére utaló tények REJTETTEK, csak vizsgálattal fedhetők fel */
  private async evidence(t: any, r: any, def: any, ps: any[]) {
    const ret = await this.c.int('crime_evidence_retention_h');
    const loc = r.location_id ? await t.selectFrom('map_locations').select(['id', 'district', 'x', 'y']).where('id', '=', r.location_id).executeTakeFirst() : null;
    const subject = ps[this.c.randInt(r.seed, 'subject', 0, Math.max(0, ps.length - 1))] || ps[0];
    const grp = r.group_id ? await t.selectFrom('crime_groups').select(['tag']).where('id', '=', r.group_id).executeTakeFirst() : null;
    const veh = r.target_ref && def.category === 'VEHICLE' ? await t.selectFrom('vehicles').select(['plate', 'color', 'model_code']).where('id', '=', r.target_ref).executeTakeFirst() : null;
    let n = 0;
    for (const [i, e] of (def.evidence || []).entries()) {
      if (!this.c.chance(r.seed, `ev${i}`, Number(e.chance || 0))) continue;
      const pid = await this.c.nextId('NYOM', t);
      const quality = this.c.randInt(r.seed, `evq${i}`, 35, 100);
      const ev = await t.insertInto('crime_evidence').values({ public_id: pid, run_id: r.id, kind: e.kind, location_id: loc?.id || null, district: loc?.district || null, x: loc?.x ?? null, y: loc?.y ?? null,
        retention_until: new Date(Date.now() + Number(e.retentionH || ret) * 3600e3), quality }).returning(['id']).executeTakeFirstOrThrow();
      for (const f of e.facts || []) {
        let value: string | null = null, lvl = 1, subj: string | null = null;
        if (f === 'NEM') value = GENDER_HU[subject?.gender] || 'nem azonosítható';
        if (f === 'MAGASSAG') { value = MAGASSAG[parseInt(this.c.hmac(`h:${subject?.character_id}`).slice(0, 2), 16) % 3]; lvl = 2; }
        if (f === 'CSOPORT_JEL') { if (!grp) continue; value = `„${grp.tag}” jelzés`; lvl = 2; }
        if (f === 'JARMU_SZIN') { if (!veh) continue; value = veh.color; }
        if (f === 'JARMU_TIPUS') { if (!veh) continue; value = veh.model_code; lvl = 2; }
        if (f === 'RENDSZAM_RESZLET') { if (!veh) continue; value = `…${String(veh.plate).slice(-3)}`; lvl = 2; }
        if (f === 'SZEMELY') { if (quality < 70 || !subject) continue; subj = subject.character_id; lvl = 3;
          // CORE 8.0: ujjlenyomat / DNS-nyom a fiktív biometrikus AZONOSÍTÓT adja – személyt csak a szabályosan (előállításkor) rögzített mintákkal
          // való összevetés azonosíthat (police/bio/match); más nyomfajtánál (pl. tanú) a 7.0 szerinti személyleírás marad
          if (e.kind === 'UJJLENYOMAT' || e.kind === 'DNS_MINTA') {
            const hx = () => { const h = randomBytes(4).toString('hex').toUpperCase(); return `${h.slice(0, 4)}-${h.slice(4)}`; };
            await t.insertInto('character_bio_ids').values({ character_id: subj, fingerprint_id: `UJJ-${hx()}`, dna_id: `DNS-${hx()}` }).onConflict((oc: any) => oc.column('character_id').doNothing()).execute();
            const b = await t.selectFrom('character_bio_ids').selectAll().where('character_id', '=', subj).executeTakeFirstOrThrow();
            value = e.kind === 'UJJLENYOMAT' ? b.fingerprint_id : b.dna_id;
          } else value = subject.public_id;
        }
        if (value) await t.insertInto('crime_evidence_facts').values({ evidence_id: ev.id, fact_kind: f, value, subject_character_id: subj, reveal_level: lvl }).execute();
      }
      await this.evLog(t, ev.id, 'KELETKEZETT', null, `Esemény: ${def.code}`);
      n++;
    }
    return n;
  }
  async evLog(t: any, evidenceId: string, action: string, actor: string | null, note: string | null) {
    const prev = await t.selectFrom('crime_evidence_log').select('hash').where('evidence_id', '=', evidenceId).orderBy('id', 'desc').executeTakeFirst();
    const p = prev?.hash || 'GENESIS', at = new Date().toISOString();
    await t.insertInto('crime_evidence_log').values({ evidence_id: evidenceId, action, actor_character_id: actor, note, prev_hash: p, hash: this.c.hmac(`${p}|${evidenceId}|${action}|${actor}|${note}|${at}`) }).execute();
  }

  // ---------- rendőrségi riasztás (késleltetve, idempotensen) ----------
  async raiseAlert(t: any, runId: string) {
    const r = await t.selectFrom('crime_runs as r').innerJoin('crime_defs as d', 'd.code', 'r.def_code').leftJoin('map_locations as l', 'l.id', 'r.location_id')
      .select(['r.id', 'r.public_id', 'r.alert_call_id', 'r.alert_due_at', 'd.category', 'd.police_alert', 'l.x', 'l.y', 'l.district', 'l.address']).where('r.id', '=', runId).forUpdate('r').executeTakeFirst();
    if (!r || r.alert_call_id) return null;
    const x = Number(r.x ?? 550), y = Number(r.y ?? 550);
    // CORE 8.0: tulajdonosi riasztási szabályok (kategóriánként / '*'): ki-be, prioritás, többletkésleltetés, részletesség – személyazonosság SOHA
    const rule = (await t.selectFrom('police_alert_rules').selectAll().where('category', 'in', [r.category, '*']).execute()).sort((a: any, b: any) => (a.category === '*' ? 1 : 0) - (b.category === '*' ? 1 : 0))[0];
    if (rule && !rule.enabled) { await t.updateTable('crime_runs').set({ alert_due_at: null }).where('id', '=', r.id).execute(); await this.ev(t, r.id, 'POLICE_ALERT_SUPPRESSED', { rule: rule.category }); return null; }
    if (rule?.extra_delay_s && r.alert_due_at && Date.now() < new Date(r.alert_due_at).getTime() + rule.extra_delay_s * 1000) return null;
    const what = rule?.detail_level === 'HELYSZIN' ? 'rendellenes esemény' : `${CAT_HU[r.category] || 'bűncselekmény'} gyanúja`;
    const call = await this.c.dispatch.create(t, { service: 'POLICE', description: `Automatikus jelzés: ${what}${r.district ? ' – ' + r.district + ' kerület' : ''}`, x, y, address: r.address || undefined, source: 'CRIME_ENGINE', priority: Number(rule?.priority || r.police_alert?.priority || 2) });
    const callId = (call as any)?.id || (await t.selectFrom('dispatch_calls').select('id').orderBy('created_at', 'desc').executeTakeFirst())?.id;
    await t.updateTable('crime_runs').set({ alert_call_id: callId }).where('id', '=', r.id).execute();
    await this.ev(t, r.id, 'POLICE_ALERTED', { call: (call as any)?.publicId || null });
    return callId;
  }
  /** bűnözési ütem: esedékes riasztások, lejárt események, lejárt nyomok */
  async tick() {
    const out = { alerts: 0, expired: 0, evidenceExpired: 0 };
    const due = await this.db.selectFrom('crime_runs').select('id').where('alert_call_id', 'is', null).where('alert_due_at', '<=', new Date()).limit(100).execute();
    for (const d of due) if (await this.c.tx((t) => this.raiseAlert(t, d.id))) out.alerts++;
    const stale = await this.db.selectFrom('crime_runs').select(['public_id']).where((eb: any) => eb.or([eb.and([eb('state', '=', 'ACTIVE'), eb('deadline_at', '<', new Date())]), eb.and([eb('state', '=', 'PLANNING'), eb('created_at', '<', new Date(Date.now() - 30 * 60000))])])).limit(100).execute();
    for (const s of stale) await this.c.tx(async (t) => {
      const { r, def } = await this.runFor(t, s.public_id);
      if (r.state === 'PLANNING') { await t.updateTable('crime_runs').set({ state: 'EXPIRED', finished_at: new Date() }).where('id', '=', r.id).execute(); out.expired++; return; }
      if (r.state === 'ACTIVE') {
        // CORE 7.1: ha a modult időközben kikapcsolták, a futás jutalom nélkül, a felhasznált felszerelés visszaadásával zárul (nincs adatvesztés)
        if (!(await this.c.k.moduleActive(def.module_id))) { await this.finalize(t, r, def, false, 'A modult kikapcsolták – a felszerelés visszajár.', 'ABORTED'); await this.refundConsumed(t, r); out.expired++; return; }
        await this.finalize(t, r, def, false, 'Lejárt az időkorlát.', 'EXPIRED'); out.expired++;
      }
    });
    out.evidenceExpired = Number((await this.db.updateTable('crime_evidence').set({ status: 'EXPIRED' }).where('status', '=', 'UNCOLLECTED').where('retention_until', '<', new Date()).executeTakeFirst()).numUpdatedRows);
    return out;
  }

  /** a futás indításakor felhasznált (fogyó) felszerelés visszaadása – idempotens */
  async refundConsumed(t: any, r: any) {
    const used = (await sql<any>`SELECT item_code, sum(quantity)::int q FROM item_events WHERE idempotency_key LIKE ${`crime-use:${r.id}:%`} AND kind = 'CRIME_USE' GROUP BY item_code`.execute(t)).rows;
    let n = 0;
    for (const u of used) {
      const key = `crime-refund:${r.id}:${u.item_code}`;
      if (await this.c.k.seenKey(t, key)) continue;
      await this.c.k.give(t, r.leader_character_id, u.item_code, u.q);
      await this.c.k.itemEvent(t, { key, kind: 'GIVE', code: u.item_code, qty: u.q, charId: r.leader_character_id }); n++;
    }
    return n;
  }
  /** tulajdonos: hibás / megszakadt / beragadt futás lezárása indoklással (jutalom nélkül; opcionálisan a felszerelés visszaadásával) */
  async ownerResolve(u: AuthUser, ref: string, d: { action: 'ABORT' | 'ABORT_REFUND'; reason: string }) {
    if (!d.reason || d.reason.trim().length < 10) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).');
    return this.c.tx(async (t) => {
      const { r, def } = await this.runFor(t, ref);
      if (!['PLANNING', 'ACTIVE'].includes(r.state)) throw conflict('CLOSED', 'A futás már lezárult.');
      if (r.state === 'PLANNING') await t.updateTable('crime_runs').set({ state: 'ABORTED', finished_at: new Date(), outcome: JSON.stringify({ success: false, note: 'Tulajdonosi lezárás tervezés közben' }) }).where('id', '=', r.id).execute();
      else await this.finalize(t, r, def, false, `Tulajdonosi lezárás: ${d.reason.trim().slice(0, 200)}`, 'ABORTED');
      const refunded = d.action === 'ABORT_REFUND' ? await this.refundConsumed(t, r) : 0;
      await this.c.log('crime.run.owner_resolve', u.id, 'crime_run', r.public_id, { action: d.action, reason: d.reason.trim(), refunded }, t);
      return { ok: true, state: 'ABORTED', refundedItems: refunded };
    });
  }

  // ---------- nézetek ----------
  async mine(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    const runs = await this.db.selectFrom('crime_runs as r').innerJoin('crime_run_participants as p', 'p.run_id', 'r.id').innerJoin('crime_defs as d', 'd.code', 'r.def_code').leftJoin('map_locations as l', 'l.id', 'r.location_id')
      .select(['r.id', 'r.public_id', 'r.def_code', 'd.name', 'd.category', 'r.state', 'r.stage_index', 'r.started_at', 'r.deadline_at', 'r.finished_at', 'r.outcome', 'r.leader_character_id', 'p.role_code', 'l.name as location', 'd.stages'])
      .where('p.character_id', '=', ch.id).where('p.status', '=', 'JOINED').orderBy('r.created_at', 'desc').limit(30).execute();
    const out = [];
    for (const r of runs) {
      const ps = await this.parts(this.db, r.id);
      const st = await this.db.selectFrom('crime_run_stages').select(['stage_index', 'stage_code', 'status', 'attempts', 'puzzle', 'character_id']).where('run_id', '=', r.id).orderBy('stage_index').execute();
      out.push({ id: r.public_id, def: r.def_code, name: r.name, category: r.category, state: r.state, stageIndex: r.stage_index, leader: r.leader_character_id === ch.id, myRole: r.role_code, location: r.location,
        startedAt: r.started_at, deadlineAt: r.deadline_at, finishedAt: r.finished_at, outcome: r.outcome,
        stages: (r.stages || []).map((s: any, i: number) => { const x = st.find((y: any) => y.stage_index === i); return { code: s.code, name: s.name, physical: !!s.physical, minigame: s.minigame?.type || null, role: s.role || null, status: x?.status || (i < r.stage_index ? 'PASSED' : i === r.stage_index && r.state === 'ACTIVE' ? 'CURRENT' : 'PENDING'), attempts: x?.attempts || 0, puzzle: x && x.status === 'OPEN' && x.character_id === ch.id ? x.puzzle : null }; }),
        participants: ps.map((p: any) => ({ id: p.public_id, name: `${p.last_name} ${p.first_name}`, role: p.role_code })) });
    }
    const open = await this.db.selectFrom('crime_runs as r').innerJoin('crime_defs as d', 'd.code', 'r.def_code').leftJoin('map_locations as l', 'l.id', 'r.location_id').select(['r.public_id', 'd.name', 'd.roles', 'l.name as location', 'r.created_at', 'r.group_id'])
      .where('r.state', '=', 'PLANNING').where('r.group_id', 'in', (await this.c.membership(this.db, ch.id)).map((m: any) => m.group_id).concat(['00000000-0000-0000-0000-000000000000'])).execute();
    return { items: out, openInMyGroups: open.map((o: any) => ({ id: o.public_id, name: o.name, roles: o.roles, location: o.location, createdAt: o.created_at })) };
  }
  /** célpont-helyszínek (csak nem védett, nyilvános helyszínek; a terület csak a saját csoport befolyásával) */
  async targets(u: AuthUser, cid: string, def: string) {
    await this.c.myChar(u, cid);
    const d = await this.db.selectFrom('crime_defs').select(['prerequisites', 'location_cooldown_s']).where('code', '=', String(def).toUpperCase()).executeTakeFirst();
    if (!d) throw notFound('CRIME_NOT_FOUND', 'Nincs ilyen esemény.');
    const types = d.prerequisites?.locationTypes || []; if (!types.length) return { items: [] };
    const rows = await this.db.selectFrom('map_locations as l').leftJoin('crime_cooldowns as c', (j: any) => j.on(sql`c.ref`, '=', sql`l.id::text`).on('c.scope', '=', 'LOCATION').on('c.def_code', '=', String(def).toUpperCase()))
      .select(['l.public_id', 'l.name', 'l.type', 'l.district', 'l.x', 'l.y', 'c.until']).where('l.type', 'in', types).where('l.status', '=', 'ACTIVE').where('l.deleted_at', 'is', null).orderBy('l.name').limit(200).execute();
    const out = [];
    for (const r of rows) if (r.type === 'TERRITORY' || !(await this.c.inProtectedZone(this.db, Number(r.x), Number(r.y)))) out.push({ id: r.public_id, name: r.name, type: r.type, district: r.district, cooldownUntil: r.until && new Date(r.until) > new Date() ? r.until : null });
    return { items: out };
  }
}
