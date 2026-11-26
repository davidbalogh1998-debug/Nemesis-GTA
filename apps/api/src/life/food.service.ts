import { Injectable } from '@nestjs/common';
import { LifeCore, clamp, r2 } from './life.core';
import { VitalsService } from './vitals.service';
import { SkillsService } from './skills.service';
import { HousingService, foodAgeHours } from './housing.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, notFound } from '../common/errors';

/**
 * FOOD & DRINK ENGINE.
 *  - Az ételek és italok a meglévő tárgykatalógus elemei: gyártásból (receptek), logisztikából, állami és játékosboltokból,
 *    piactérről és főzésből kerülnek a karakter inventoryjába – a fogyasztási adatokat a `consumables` tábla adja hozzá.
 *  - Fogyasztáskor a példány darabszáma TÉNYLEGESEN csökken (sorzárral), és az idempotencia-kulcs (consumption_log UNIQUE) kizárja,
 *    hogy ugyanaz a kérés kétszer hasson; a darabszám nem mehet negatívba, így ugyanazt a tárgyat nem lehet kétszer elfogyasztani.
 *  - Szavatosság: gyártási/vásárlási időtől számítva, a hűtőben töltött idő lassabban számít.
 *  - Alkohol: virtuális véralkoholszint (ezrelék), valós időben bomlik; hatással van a vezetési képességre.
 */
@Injectable()
export class FoodService {
  constructor(private k: LifeCore, private vitals: VitalsService, private skills: SkillsService, private housing: HousingService) {}

  async pantry(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    return this.k.tx(async (t) => {
      const cont = await this.k.charContainer(t, c.id);
      const items = await t.selectFrom('item_instances as i').innerJoin('consumables as x', 'x.item_code', 'i.item_code').innerJoin('item_catalog as c', 'c.code', 'i.item_code')
        .select(['i.id', 'i.item_code', 'i.quantity', 'i.condition_pct', 'i.metadata', 'i.created_at', 'c.name', 'x.kind', 'x.kcal', 'x.hunger', 'x.thirst', 'x.energy', 'x.alcohol_g', 'x.effects', 'x.spoil_hours', 'x.fridge_factor', 'x.edible'])
        .where('i.container_id', '=', cont.id).orderBy('x.kind').orderBy('c.name').execute();
      const recipes = await t.selectFrom('cooking_recipes as r').innerJoin('item_catalog as c', 'c.code', 'r.output_item').select(['r.code', 'r.name', 'r.output_qty', 'r.inputs', 'r.duration_s', 'r.skill_min', 'r.needs_kitchen', 'c.name as output'])
        .where('r.active', '=', true).orderBy('r.name').execute();
      const lvl = await this.skills.level(c.id, 'FOZES', t);
      return {
        items: items.map((i: any) => ({ id: i.id, code: i.item_code, name: i.name, kind: i.kind, quantity: i.quantity, qualityPct: i.condition_pct, edible: i.edible,
          nutrition: { kcal: i.kcal, hunger: i.hunger, thirst: i.thirst, energy: i.energy, alcoholG: Number(i.alcohol_g) }, effects: i.effects,
          freshness: i.spoil_hours ? this.housing.freshness(i) : null })),
        recipes: recipes.map((r: any) => ({ code: r.code, name: r.name, output: r.output, outputQty: r.output_qty, inputs: r.inputs, durationS: r.duration_s, skillMin: r.skill_min, needsKitchen: r.needs_kitchen, canCook: lvl >= r.skill_min })),
        cookingLevel: lvl,
      };
    });
  }

  /**
   * Fogyasztás (étel, ital, gyógyszer). Belső változat: tranzakción belül, az interakciós keretrendszer és a Game Bridge is ezt hívja.
   * key: egyedi, a fogyasztás idempotencia-kulcsa.
   */
  async consumeTx(t: any, o: { charId: string; userId: string | null; instanceId: string; key: string; force?: boolean; expectKind?: 'FOOD' | 'DRINK' | null }) {
    await this.k.lock(t, `consume:${o.key}`);
    const prev = await t.selectFrom('consumption_log').selectAll().where('idempotency_key', '=', o.key).executeTakeFirst();
    if (prev) return { replayed: true, item: prev.item_code, effects: prev.effects };
    await this.vitals.requireAlive(t, o.charId);
    const inst = await this.k.ownInstance(t, o.charId, o.instanceId);
    const x = await t.selectFrom('consumables as x').innerJoin('item_catalog as c', 'c.code', 'x.item_code').selectAll('x').select(['c.name']).where('x.item_code', '=', inst.item_code).executeTakeFirst();
    if (!x) throw bad('NOT_CONSUMABLE', 'Ez a tárgy nem fogyasztható.');
    if (!x.edible) throw bad('NOT_EDIBLE', `${x.name}: nyersen nem fogyasztható – főzz belőle valamit.`);
    if (o.expectKind === 'FOOD' && !['FOOD', 'MEDICINE'].includes(x.kind)) throw bad('WRONG_KIND', 'Ez nem étel.');
    if (o.expectKind === 'DRINK' && !['DRINK', 'ALCOHOL'].includes(x.kind)) throw bad('WRONG_KIND', 'Ez nem ital.');
    const age = x.spoil_hours ? foodAgeHours(inst, Number(x.fridge_factor)) : 0;
    const spoiled = !!x.spoil_hours && age > x.spoil_hours;
    if (spoiled && !o.force) throw conflict('SPOILED', `${x.name}: lejárt a szavatossága (${Math.round(age)} órás). Ha mégis megeszed, megbetegedhetsz.`);
    // 1) tényleges levonás a készletből (sorzárral; 0-nál a példány törlődik)
    await this.k.consumeQty(t, inst, 1);
    await this.k.itemEvent(t, { key: o.key, kind: 'CONSUME', code: inst.item_code, instanceId: inst.id, from: inst.container_id, qty: 1, userId: o.userId, charId: o.charId });
    // 2) hatás: a minőség (állapot%) arányosan módosítja a pozitív hatásokat
    const q = Math.max(0.3, inst.condition_pct / 100);
    const delta: Record<string, number> = {};
    if (x.hunger) delta.hunger = x.hunger > 0 ? r2(x.hunger * q) : x.hunger;
    if (x.thirst) delta.thirst = x.thirst > 0 ? r2(x.thirst * q) : x.thirst;
    if (x.energy) delta.energy = r2(x.energy * q);
    if (x.stress) delta.stress = x.stress;
    if (x.effects?.fatigue) delta.fatigue = Number(x.effects.fatigue);
    if (Number(x.alcohol_g) > 0) delta.bac = r2(Number(x.alcohol_g) / 45); // ~75 kg-os testre számolt virtuális érték
    if (x.effects?.painRelief) delta.stress = (delta.stress || 0) - Number(x.effects.painRelief) / 2;
    const notes: string[] = [];
    if (spoiled) {
      delta.health = -5; delta.stress = (delta.stress || 0) + 5;
      if (await this.k.int('life_spoiled_food_illness')) {
        const pid = await this.k.nextId('SRL', t);
        await t.insertInto('character_injuries').values({ public_id: pid, character_id: o.charId, kind: 'POISONING', body_part: 'BELSO', severity: 2, source: 'SPOILED_FOOD', source_ref: o.key, heals_at: new Date(Date.now() + 6 * 3600e3) })
          .onConflict((oc: any) => oc.doNothing()).execute();
        notes.push('Ételmérgezés (enyhe) – pihenj, igyál sok folyadékot.');
      }
    }
    // gyógyszer-hatások (kizárólag fiktív, játékbeli hatás)
    if (x.effects?.curesIllness) {
      const r = await t.updateTable('character_injuries').set({ status: 'HEALED', healed_at: new Date() }).where('character_id', '=', o.charId).where('kind', 'in', ['ILLNESS', 'POISONING']).where('status', '<>', 'HEALED').executeTakeFirst();
      if (Number(r.numUpdatedRows)) notes.push('A betegség tünetei megszűntek.');
    }
    if (x.effects?.feverRelief) delta.body_temp = -0.8;
    if (x.effects?.stopsBleeding) {
      const b = await t.selectFrom('character_injuries').select(['id']).where('character_id', '=', o.charId).where('bleeding', '=', true).where('status', '=', 'ACTIVE').orderBy('severity', 'desc').executeTakeFirst();
      if (b) { await t.updateTable('character_injuries').set({ bleeding: false, status: 'STABILIZED' }).where('id', '=', b.id).execute(); notes.push('A vérzést elállítottad.'); }
    }
    const r = await this.vitals.apply(t, o.charId, delta, 'CONSUME', o.key);
    await t.insertInto('consumption_log').values({ character_id: o.charId, item_code: inst.item_code, instance_serial: inst.serial, quality: inst.condition_pct, spoiled, idempotency_key: o.key, effects: JSON.stringify({ delta, notes }) }).execute();
    return { replayed: false, item: inst.item_code, name: x.name, spoiled, effects: { delta, notes }, vitals: { hunger: r.vitals.hunger, thirst: r.vitals.thirst, energy: r.vitals.energy, bac: r.vitals.bac } };
  }
  async consume(u: AuthUser, d: { characterId: string; instanceId: string; idempotencyKey: string; force?: boolean }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx((t) => this.consumeTx(t, { charId: c.id, userId: u.id, instanceId: d.instanceId, key: `consume:${c.id}:${d.idempotencyKey}`, force: d.force }));
  }

  /** Főzés: az alapanyagok levonásra kerülnek, a kész étel minősége a főzés képességtől és az alapanyagoktól függ. */
  async cookTx(t: any, o: { charId: string; userId: string | null; recipe: string; propertyId?: string; key: string }) {
    await this.k.lock(t, `cook:${o.key}`);
    if (await this.k.seenKey(t, `${o.key}:out`)) return { replayed: true };
    await this.vitals.requireAlive(t, o.charId);
    const r = await t.selectFrom('cooking_recipes').selectAll().where('code', '=', o.recipe).where('active', '=', true).executeTakeFirst();
    if (!r) throw notFound('RECIPE_NOT_FOUND', 'Nincs ilyen recept.');
    const lvl = await this.skills.level(o.charId, 'FOZES', t);
    if (lvl < r.skill_min) throw bad('SKILL_TOO_LOW', `Ehhez legalább ${r.skill_min}. szintű főzés kell (most: ${lvl}).`);
    if (r.needs_kitchen) {
      if (!o.propertyId) throw bad('KITCHEN_REQUIRED', 'Ehhez konyha kell – válaszd ki az ingatlant, ahol főzöl.');
      await this.housing.useFurniture(t, o.charId, o.propertyId, 'KITCHEN');
    }
    let fresh = 0, n = 0;
    for (const inp of r.inputs as { item: string; qty: number }[]) {
      const used = await this.k.takeByCode(t, o.charId, inp.item, inp.qty);
      for (const u of used) {
        const x = await t.selectFrom('consumables').select(['spoil_hours', 'fridge_factor']).where('item_code', '=', inp.item).executeTakeFirst();
        if (x?.spoil_hours && foodAgeHours(u, Number(x.fridge_factor)) > x.spoil_hours) throw conflict('SPOILED_INGREDIENT', `Romlott alapanyag: ${inp.item}.`);
        fresh += u.condition_pct * u.used; n += u.used;
      }
      await this.k.itemEvent(t, { key: `${o.key}:in:${inp.item}`, kind: 'COOK_IN', code: inp.item, qty: inp.qty, userId: o.userId, charId: o.charId });
    }
    const quality = Math.round(clamp(50 + lvl * 5 + (n ? (fresh / n - 70) / 3 : 0), 30, 100));
    const out = await this.k.give(t, o.charId, r.output_item, r.output_qty, quality, { produced_at: new Date().toISOString(), cooked_by: o.charId });
    await this.k.itemEvent(t, { key: `${o.key}:out`, kind: 'COOK_OUT', code: r.output_item, toInstanceId: out.ids[0], to: out.container, qty: r.output_qty, userId: o.userId, charId: o.charId });
    const xp = await this.skills.grant(t, o.charId, 'FOZES', 15 + 5 * r.output_qty + r.skill_min * 5, 'COOKING', o.key, r.name);
    return { replayed: false, output: r.output_item, quantity: r.output_qty, qualityPct: quality, skillXp: xp.granted };
  }
}
