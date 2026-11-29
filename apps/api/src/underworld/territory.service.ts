import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { UwCore } from './uw.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, notFound } from '../common/errors';

/**
 * NEMESIS TERRITORY ENGINE – a térképszerkesztőben rajzolt (TERRITORY típusú, mindig csak stábnak látható) területekhez kötött
 * befolyás. A nyilvános térkép SEMMIT nem mutat ebből; a tagok csak a saját csoportjuk befolyását és az irányított területeket látják.
 */
@Injectable()
export class TerritoryService {
  constructor(private c: UwCore) {}
  private get db() { return this.c.db; }

  /** Crime Engine horog: sikeres „Terület felderítése” → befolyás; rivális irányító befolyása csökken (rivalizálási esemény) */
  hook() {
    return async (t: any, r: any, def: any) => {
      if (!r.group_id || !r.location_id) return null;
      const tr = await t.selectFrom('territories').selectAll().where('location_id', '=', r.location_id).forUpdate().executeTakeFirst();
      if (!tr || tr.kind !== 'NORMAL' || !tr.active) return null;
      const gain = Number(def.reward?.influence || 10);
      return this.addInfluence(t, tr, r.group_id, gain, `run:${r.public_id}`);
    };
  }
  async addInfluence(t: any, tr: any, groupId: string, gain: number, ref: string) {
    await t.insertInto('territory_influence').values({ territory_id: tr.id, group_id: groupId, points: gain })
      .onConflict((oc: any) => oc.columns(['territory_id', 'group_id']).doUpdateSet({ points: sql`territory_influence.points + ${gain}`, updated_at: new Date() })).execute();
    await t.insertInto('territory_events').values({ territory_id: tr.id, group_id: groupId, kind: 'INFLUENCE', delta: gain, ref }).execute();
    let rivalHit: any = null;
    if (tr.controller_group_id && tr.controller_group_id !== groupId) {
      const [a, b] = tr.controller_group_id < groupId ? [tr.controller_group_id, groupId] : [groupId, tr.controller_group_id];
      const rivals = await t.selectFrom('crime_group_relations').select('id').where('a_group_id', '=', a).where('b_group_id', '=', b).where('kind', '=', 'RIVALRY').where('status', '=', 'ACTIVE').executeTakeFirst();
      const loss = Math.ceil(gain * (rivals ? 0.75 : 0.4));
      await t.updateTable('territory_influence').set({ points: sql`GREATEST(0, points - ${loss})`, updated_at: new Date() }).where('territory_id', '=', tr.id).where('group_id', '=', tr.controller_group_id).execute();
      await t.insertInto('territory_events').values({ territory_id: tr.id, group_id: tr.controller_group_id, kind: 'CONTESTED', delta: -loss, ref }).execute();
      await this.c.groupHistory(t, tr.controller_group_id, 'TERRITORY_CONTESTED', 'Egy rivális csoport befolyást szerzett az egyik területünkön.', null);
      rivalHit = { loss, rivalry: !!rivals };
    }
    const changed = await this.recompute(t, tr.id);
    return { territory: tr.id, gain, rivalHit, controlChanged: changed };
  }
  /** az irányító = legtöbb befolyás, ha eléri a küszöböt; változáskor esemény + mindkét csoport történetébe bejegyzés */
  async recompute(t: any, territoryId: string) {
    const tr = await t.selectFrom('territories as tr').innerJoin('map_locations as l', 'l.id', 'tr.location_id').select(['tr.id', 'tr.controller_group_id', 'l.name']).where('tr.id', '=', territoryId).forUpdate('tr').executeTakeFirstOrThrow();
    const min = await this.c.int('territory_control_min');
    const top = await t.selectFrom('territory_influence').select(['group_id', 'points']).where('territory_id', '=', territoryId).orderBy('points', 'desc').limit(2).execute();
    let next: string | null = tr.controller_group_id;
    if (!top.length || top[0].points < min) next = null;
    else if (!tr.controller_group_id || top[0].group_id !== tr.controller_group_id) {
      const cur = top.find((x: any) => x.group_id === tr.controller_group_id);
      if (!cur || top[0].points > cur.points) next = top[0].group_id;   // az irányítás csak túlszárnyalással vész el (döntetlennél marad)
    }
    if (next === tr.controller_group_id) return false;
    await t.updateTable('territories').set({ controller_group_id: next, controlled_since: next ? new Date() : null }).where('id', '=', territoryId).execute();
    await t.insertInto('territory_events').values({ territory_id: territoryId, group_id: next, kind: 'CONTROL_CHANGE', delta: 0, ref: tr.controller_group_id || 'NONE' }).execute();
    if (tr.controller_group_id) await this.c.groupHistory(t, tr.controller_group_id, 'TERRITORY_LOST', `Elvesztettük a területet: ${tr.name}`, null);
    if (next) await this.c.groupHistory(t, next, 'TERRITORY_GAINED', `Átvettük a terület irányítását: ${tr.name}`, null);
    return true;
  }

  /** csoporttag: a saját csoport területei és a területi rangsor (csoportnév + irányított területek száma – tagság nélkül) */
  async overview(u: AuthUser, cid: string, groupRef: string) {
    const ch = await this.c.myChar(u, cid);
    const m = await this.c.requireGroupPerm(this.db, ch.id, groupRef);
    const mine = (await sql<any>`SELECT l.public_id, l.name, l.district, l.area, tr.kind, tr.reward_per_cycle::text AS reward, COALESCE(ti.points,0) AS points, (tr.controller_group_id = ${m.group_id}) AS controlled,
        tr.controller_group_id IS NOT NULL AND tr.controller_group_id <> ${m.group_id} AS controlled_by_other
      FROM territories tr JOIN map_locations l ON l.id = tr.location_id LEFT JOIN territory_influence ti ON ti.territory_id = tr.id AND ti.group_id = ${m.group_id}
      WHERE tr.active AND l.deleted_at IS NULL ORDER BY l.name`.execute(this.db)).rows;
    const ranking = (await sql<any>`SELECT g.name, g.tag, g.kind, count(tr.id)::int AS territories FROM crime_groups g JOIN territories tr ON tr.controller_group_id = g.id
      WHERE g.status = 'ACTIVE' GROUP BY g.id ORDER BY territories DESC, g.reputation DESC LIMIT 20`.execute(this.db)).rows;
    return { items: mine.map((x: any) => ({ id: x.public_id, name: x.name, district: x.district, area: x.area, kind: x.kind, reward: x.kind === 'NORMAL' ? x.reward : null, points: x.points, controlled: x.controlled, contested: x.controlled_by_other })),
      ranking, controlMin: await this.c.int('territory_control_min') };
  }

  /** időszakos jutalom (ciklusonként egyszer, idempotensen) + befolyáscsökkenés */
  async cycle(now = new Date()) {
    if (!(await this.c.k.moduleActive('crime.territory'))) return { cycle: null, rewards: 0, decayed: 0, skipped: 'MODULE_DISABLED' };
    const h = await this.c.int('territory_reward_cycle_h');
    const cycle = `C${Math.floor(now.getTime() / (h * 3600e3))}`;
    const decay = await this.c.int('territory_decay_per_cycle');
    const out = { cycle, rewards: 0, decayed: 0 };
    const trs = await this.db.selectFrom('territories as tr').innerJoin('map_locations as l', 'l.id', 'tr.location_id').select(['tr.id', 'tr.controller_group_id', 'tr.reward_per_cycle', 'tr.kind', 'l.name']).where('tr.active', '=', true).execute();
    for (const tr of trs) await this.c.tx(async (t) => {
      try { await t.insertInto('territory_reward_cycles').values({ territory_id: tr.id, cycle, group_id: tr.controller_group_id }).execute(); }
      catch (e: any) { if (e?.code === '23505') return; throw e; }   // ez a ciklus már lezárult ezen a területen
      if (tr.kind === 'NORMAL' && tr.controller_group_id && BigInt(tr.reward_per_cycle) > 0n) {
        const amt = await this.c.payoutRoom(t, BigInt(tr.reward_per_cycle));
        if (amt > 0n) {
          const e = await this.c.post(t, { idempotencyKey: `terr-reward:${tr.id}:${cycle}`, type: 'TERRITORY_REWARD', reason: `Területi jutalom (fiktív) – ${tr.name}`, actorUserId: null, actorCharacterId: null, metadata: { cycle },
            lines: [{ accountId: (await this.c.treasury(t)).id, amount: -amt }, { accountId: (await this.c.groupAccount(t, tr.controller_group_id, 'DIRTY_CASH')).id, amount: amt }] });
          await t.updateTable('territory_reward_cycles').set({ entry_id: e.id }).where('territory_id', '=', tr.id).where('cycle', '=', cycle).execute();
          await this.c.emit(t, { source: 'TERRITORY_REWARD', module: 'crime.territory', groupId: tr.controller_group_id, amount: amt, ref: `terr-reward:${tr.id}:${cycle}`, entryId: e.id });
          await this.c.groupHistory(t, tr.controller_group_id, 'TERRITORY_REWARD', `Területi jutalom: ${amt} NFt (${tr.name})`, null);
          out.rewards++;
        }
      }
      if (decay > 0) {
        const r = await t.updateTable('territory_influence').set({ points: sql`floor(points * (100 - ${decay}) / 100.0)::int`, updated_at: new Date() }).where('territory_id', '=', tr.id).where('points', '>', 0).executeTakeFirst();
        out.decayed += Number(r.numUpdatedRows || 0);
        await this.recompute(t, tr.id);
      }
    });
    return out;
  }

  /** tulajdonos / adminisztrátor: területek bizalmas állapota (indoklással, auditálva) és a terület fajtájának / jutalmának beállítása */
  async ownerList(u: AuthUser, reason: string) {
    if (!reason || reason.trim().length < 10) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).');
    const r = (await sql<any>`SELECT l.public_id, l.name, l.district, tr.kind, tr.reward_per_cycle::text AS reward, tr.active, g.name AS controller, g.tag,
        (SELECT json_agg(json_build_object('group', g2.tag, 'points', ti.points) ORDER BY ti.points DESC) FROM territory_influence ti JOIN crime_groups g2 ON g2.id = ti.group_id WHERE ti.territory_id = tr.id AND ti.points > 0) AS influence
      FROM territories tr JOIN map_locations l ON l.id = tr.location_id LEFT JOIN crime_groups g ON g.id = tr.controller_group_id WHERE l.deleted_at IS NULL ORDER BY l.name`.execute(this.db)).rows;
    await this.c.log('crime.territory.owner_view', u.id, 'territory', '*', { reason: reason.trim() });
    return { items: r };
  }
  async ownerSet(u: AuthUser, ref: string, d: { kind?: string; rewardPerCycle?: string; active?: boolean; reason: string }) {
    if (!d.reason || d.reason.trim().length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező.');
    const l = await this.c.location(this.db, ref);
    const tr = await this.db.selectFrom('territories').select('id').where('location_id', '=', l.id).executeTakeFirst();
    if (!tr) throw notFound('TERRITORY_NOT_FOUND', 'Ez a helyszín nem terület (a térképszerkesztőben TERRITORY típussal hozd létre).');
    const set: any = {};
    if (d.kind) { this.c.assert(['NORMAL', 'NEUTRAL', 'PROTECTED'].includes(d.kind), 'BAD_KIND', 'NORMAL / NEUTRAL / PROTECTED'); set.kind = d.kind; }
    if (d.rewardPerCycle !== undefined) { this.c.assert(/^\d{1,12}$/.test(String(d.rewardPerCycle)), 'BAD_AMOUNT', 'Nemnegatív egész NFt.'); set.reward_per_cycle = String(d.rewardPerCycle); }
    if (d.active !== undefined) set.active = !!d.active;
    if (set.kind && set.kind !== 'NORMAL') { set.controller_group_id = null; set.controlled_since = null; }
    await this.db.updateTable('territories').set(set).where('id', '=', tr.id).execute();
    await this.c.log('crime.territory.set', u.id, 'territory', l.public_id, { ...set, reason: d.reason });
    return { ok: true };
  }
}
