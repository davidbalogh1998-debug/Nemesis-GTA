import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { LifeCore } from './life.core';
import { VitalsService } from './vitals.service';
import { AuthUser } from '../common/auth.decorators';
import { notFound } from '../common/errors';

/** Szintküszöbök: L szinthez 100·L² XP kell (0–10). A 10. szint ~10 000 XP – hónapok valós, ellenőrzött tevékenysége. */
export const levelOf = (xp: number) => Math.min(10, Math.floor(Math.sqrt(Math.max(0, xp) / 100)));
export const xpFor = (level: number) => 100 * level * level;

/**
 * SKILL ENGINE – valósághű, szerveroldali képességek.
 * NINCS kliensoldali „XP-szerzés” végpont: tapasztalatot kizárólag a CORE szolgáltatásai adnak egy már szerveroldalon ellenőrzött
 * tevékenység után (lezárt műszak, befejezett interakció, sikeres vizsga, elvégzett főzés, nyújtott ellátás…), egyedi hivatkozással.
 * Farmolás elleni védelem:
 *  - (karakter, képesség, forrás, hivatkozás) egyedi → ugyanaz a tevékenység kétszer nem ad XP-t;
 *  - képességenkénti napi plafon;
 *  - ugyanabból a forrásból egy órán belüli ismétlésenként csökkenő XP (alap −30%/ismétlés);
 *  - kimerült vagy ittas karakter csak fél XP-t kap; eszméletlen semmit.
 */
@Injectable()
export class SkillsService {
  constructor(private k: LifeCore, private vitals: VitalsService) {}

  async grant(t: any, charId: string, skill: string, baseXp: number, source: string, ref: string, note?: string) {
    const def = await t.selectFrom('skill_defs').selectAll().where('code', '=', skill).where('active', '=', true).executeTakeFirst();
    if (!def) throw notFound('SKILL_NOT_FOUND', 'Ismeretlen képesség.');
    await this.k.lock(t, `skill:${charId}:${skill}`);
    const prev = await t.selectFrom('skill_xp_events').select(['granted_xp']).where('character_id', '=', charId).where('skill_code', '=', skill).where('source', '=', source).where('ref', '=', String(ref)).executeTakeFirst();
    if (prev) return { granted: 0, replayed: true, level: await this.level(charId, skill, t) };
    let xp = Math.max(0, Math.floor(baseXp * (await this.k.int('skill_xp_multiplier_pct')) / 100));
    const reasons: string[] = [];
    // ismétlés egy órán belül ugyanabból a forrásból
    const rep = Number((await sql<any>`SELECT count(*)::int n FROM skill_xp_events WHERE character_id = ${charId} AND skill_code = ${skill} AND source = ${source} AND created_at > now() - interval '1 hour'`.execute(t)).rows[0].n);
    if (rep > 0) { const pen = (await this.k.int('skill_repeat_penalty_pct')) / 100; xp = Math.floor(xp * Math.pow(1 - pen, rep)); reasons.push(`ismétlés (${rep}×)`); }
    // életállapot
    const v = await this.vitals.settle(t, charId);
    if (v.life_state !== 'ALIVE') { xp = 0; reasons.push('nem cselekvőképes'); }
    else if (v.fatigue > 90 || v.bac >= 0.5) { xp = Math.floor(xp / 2); reasons.push(v.bac >= 0.5 ? 'ittas' : 'kimerült'); }
    // napi plafon
    const cap = Math.floor(def.daily_xp_cap * (await this.k.int('skill_daily_cap_pct')) / 100);
    const today = Number((await sql<any>`SELECT COALESCE(sum(granted_xp),0)::int n FROM skill_xp_events WHERE character_id = ${charId} AND skill_code = ${skill} AND created_at >= date_trunc('day', now())`.execute(t)).rows[0].n);
    if (today + xp > cap) { xp = Math.max(0, cap - today); reasons.push('napi plafon'); }
    await t.insertInto('skill_xp_events').values({ character_id: charId, skill_code: skill, source, ref: String(ref), base_xp: baseXp, granted_xp: xp, note: [note, ...reasons].filter(Boolean).join('; ').slice(0, 300) || null }).execute();
    const row = await t.insertInto('character_skills').values({ character_id: charId, skill_code: skill, xp, level: levelOf(xp) })
      .onConflict((oc: any) => oc.columns(['character_id', 'skill_code']).doUpdateSet({ xp: sql`character_skills.xp + ${xp}`, updated_at: new Date() })).returning(['xp', 'level']).executeTakeFirst();
    const lvl = levelOf(row.xp);
    if (lvl !== row.level) {
      await t.updateTable('character_skills').set({ level: lvl }).where('character_id', '=', charId).where('skill_code', '=', skill).execute();
      if (lvl > row.level) await this.k.notifyChar(charId, { kind: 'SKILL_LEVEL', title: `Fejlődés: ${def.name} – ${lvl}. szint`, link: '#kepessegek' });
    }
    return { granted: xp, replayed: false, level: lvl, limitedBy: reasons };
  }
  async level(charId: string, skill: string, t?: any) {
    const r = await (t || this.k.db).selectFrom('character_skills').select(['level']).where('character_id', '=', charId).where('skill_code', '=', skill).executeTakeFirst();
    return r?.level || 0;
  }
  async levels(charId: string, t?: any) {
    const r = await (t || this.k.db).selectFrom('character_skills').select(['skill_code', 'level']).where('character_id', '=', charId).execute();
    return Object.fromEntries(r.map((x: any) => [x.skill_code, x.level])) as Record<string, number>;
  }
  async view(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const defs = await this.k.db.selectFrom('skill_defs').selectAll().where('active', '=', true).orderBy('category').orderBy('name').execute();
    const mine = await this.k.db.selectFrom('character_skills').selectAll().where('character_id', '=', c.id).execute();
    const today = (await sql<any>`SELECT skill_code, COALESCE(sum(granted_xp),0)::int n FROM skill_xp_events WHERE character_id = ${c.id} AND created_at >= date_trunc('day', now()) GROUP BY 1`.execute(this.k.db)).rows;
    const cap = await this.k.int('skill_daily_cap_pct');
    const m = new Map(mine.map((x: any) => [x.skill_code, x])); const td = new Map(today.map((x: any) => [x.skill_code, x.n]));
    const recent = await this.k.db.selectFrom('skill_xp_events as e').innerJoin('skill_defs as d', 'd.code', 'e.skill_code').select(['d.name', 'e.source', 'e.granted_xp', 'e.note', 'e.created_at'])
      .where('e.character_id', '=', c.id).orderBy('e.id', 'desc').limit(20).execute();
    return {
      skills: defs.map((d: any) => { const x: any = m.get(d.code); const xp = x?.xp || 0; const lvl = levelOf(xp);
        return { code: d.code, name: d.name, category: d.category, description: d.description, xp, level: lvl, nextLevelXp: lvl >= 10 ? null : xpFor(lvl + 1), levelXp: xpFor(lvl),
          todayXp: td.get(d.code) || 0, dailyCap: Math.floor(d.daily_xp_cap * cap / 100) }; }),
      recent: recent.map((r: any) => ({ skill: r.name, source: r.source, xp: r.granted_xp, note: r.note, at: r.created_at })),
      howItWorks: 'A képességek kizárólag szerveroldalon ellenőrzött tevékenységből fejlődnek (munka, képzés, főzés, ellátás, edzés). Ismételt, gépies tevékenység és napi plafon felett nem jár tapasztalat.',
    };
  }
}
