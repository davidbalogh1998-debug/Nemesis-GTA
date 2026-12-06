import { wearRight } from '../hungarian/rights';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { LifeCore } from './life.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

const SLOT_HU: Record<string, string> = { FELSO: 'Felső', NADRAG: 'Nadrág', CIPO: 'Cipő', KABAT: 'Kabát', SAPKA: 'Sapka', KIEGESZITO: 'Kiegészítő', EKSZER: 'Ékszer', EGYENRUHA: 'Egyenruha', MUNKARUHA: 'Munkaruha', SZEMUVEG: 'Szemüveg', TASKA: 'Táska' };

/**
 * CLOTHING ENGINE – ruházati nyilvántartás a meglévő inventoryn.
 * Minden ruhadarab egyedi tárgypéldány (állapottal). A NEMESIS belső azonosító (NMS-CL-xxxxx) el van választva a későbbi
 * játékbeli modellazonosítótól (game_model_ref), amely csak ellenőrzött moddingtámogatás esetén tölthető ki.
 * Egyenruhát csak az adott intézmény aktív tagja viselhet / kaphat.
 */
@Injectable()
export class ClothingService {
  constructor(private k: LifeCore) {}
  private get db() { return this.k.db; }

  /** Már nem a karakternél lévő (átadott, eladott, szekrénybe tett) darabok automatikus levétele. */
  private async prune(t: any, charId: string) {
    const cont = await this.k.charContainer(t, charId);
    await sql`DELETE FROM character_outfit o USING item_instances i WHERE o.item_instance_id = i.id AND o.character_id = ${charId} AND i.container_id <> ${cont.id}`.execute(t);
    return cont;
  }
  async wardrobe(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    return this.k.tx(async (t) => {
      const cont = await this.prune(t, c.id);
      const items = await t.selectFrom('item_instances as i').innerJoin('clothing_defs as d', 'd.item_code', 'i.item_code').innerJoin('item_catalog as c', 'c.code', 'i.item_code')
        .leftJoin('character_outfit as o', 'o.item_instance_id', 'i.id')
        .select(['i.id', 'i.serial', 'i.condition_pct', 'i.container_id', 'c.name', 'c.code', 'd.nemesis_code', 'd.slot', 'd.style', 'd.color', 'd.warmth', 'd.uniform_institution_code', 'd.game_model_ref', 'o.slot as worn'])
        .where('i.container_id', '=', cont.id).orderBy('d.slot').orderBy('c.name').execute();
      const outfits = await t.selectFrom('outfits').selectAll().where('character_id', '=', c.id).orderBy('name').execute();
      const shop = await t.selectFrom('clothing_defs as d').innerJoin('item_catalog as c', 'c.code', 'd.item_code').select(['c.code', 'c.name', 'c.base_price', 'd.nemesis_code', 'd.slot', 'd.style', 'd.color'])
        .where('c.sold_in_shops', '=', true).where('c.active', '=', true).orderBy('d.slot').orderBy('c.base_price').execute();
      const uni = await this.uniformRights(t, c.id);
      return { items: items.map((i: any) => ({ id: i.id, serial: i.serial, code: i.code, name: i.name, nemesisCode: i.nemesis_code, slot: i.slot, slotName: SLOT_HU[i.slot], style: i.style, color: i.color,
          warmth: i.warmth, conditionPct: i.condition_pct, worn: !!i.worn, uniformOf: i.uniform_institution_code, gameModel: i.game_model_ref || null })),
        outfits: outfits.map((o: any) => ({ id: o.id, name: o.name, items: o.items })),
        shop: shop.map((s: any) => ({ code: s.code, name: s.name, price: s.base_price, nemesisCode: s.nemesis_code, slot: s.slot, slotName: SLOT_HU[s.slot], style: s.style, color: s.color })),
        uniforms: uni };
    });
  }
  private async uniformRights(t: any, charId: string) {
    const ms = await t.selectFrom('institution_members as m').innerJoin('institutions as i', 'i.id', 'm.institution_id').select(['i.code', 'i.short_name']).where('m.character_id', '=', charId).where('m.status', '=', 'ACTIVE').execute();
    const defs = await t.selectFrom('clothing_defs as d').innerJoin('item_catalog as c', 'c.code', 'd.item_code').select(['c.code', 'c.name', 'd.uniform_institution_code']).where('d.uniform_institution_code', 'is not', null).execute();
    const base = defs.filter((d: any) => ms.some((m: any) => m.code === d.uniform_institution_code)).map((d: any) => ({ code: d.code, name: d.name, institution: d.uniform_institution_code }));
    // CORE 11.0: munkaruhák és rabruha is kiadható; mindegyiket a központi wearRight dönti el (rangszint is)
    const extra = await t.selectFrom('clothing_defs as d').innerJoin('item_catalog as c', 'c.code', 'd.item_code').select(['c.code', 'c.name', 'd.uniform_institution_code'])
      .where((eb: any) => eb.or([eb('d.workwear_professions', 'is not', null), eb('d.inmate_only', '=', true)])).execute();
    const out = [];
    for (const d of [...base, ...extra.map((d: any) => ({ code: d.code, name: d.name, institution: d.uniform_institution_code }))]) if ((await wearRight(t, charId, d.code)).ok) out.push(d);
    return out;
  }

  async equip(u: AuthUser, d: { characterId: string; instanceId: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      await this.prune(t, c.id);
      const inst = await this.k.ownInstance(t, c.id, d.instanceId);
      const def = await t.selectFrom('clothing_defs').selectAll().where('item_code', '=', inst.item_code).executeTakeFirst();
      if (!def) throw bad('NOT_CLOTHING', 'Ez nem ruhadarab.');
      if (inst.condition_pct < 10) throw conflict('WORN_OUT', 'Ez a ruhadarab tönkrement.');
      // CORE 11.0: egyenruha (tagság + rangszint), munkaruha (aktív munkaszerződés), rabruha (fogvatartás) – szerveroldali döntés
      const right = await wearRight(t, c.id, inst.item_code);
      if (!right.ok) throw forbidden(String(right.code), right.code === 'UNIFORM_NOT_ALLOWED' ? 'Ezt az egyenruhát csak az intézmény aktív tagja viselheti.' : right.reason || 'Ezt a ruhát nem viselheted.');
      await t.deleteFrom('character_outfit').where('character_id', '=', c.id).where('slot', '=', def.slot).execute();
      await t.insertInto('character_outfit').values({ character_id: c.id, slot: def.slot, item_instance_id: inst.id }).onConflict((oc: any) => oc.column('item_instance_id').doUpdateSet({ slot: def.slot, character_id: c.id, equipped_at: new Date() })).execute();
      await t.updateTable('item_instances').set({ condition_pct: Math.max(0, inst.condition_pct - 1), updated_at: new Date() }).where('id', '=', inst.id).execute();
      return { ok: true, slot: def.slot };
    });
  }
  async unequip(u: AuthUser, d: { characterId: string; slot: string }) {
    const c = await this.k.myChar(u, d.characterId);
    await this.db.deleteFrom('character_outfit').where('character_id', '=', c.id).where('slot', '=', String(d.slot).toUpperCase()).execute();
    return { ok: true };
  }
  async saveOutfit(u: AuthUser, d: { characterId: string; name: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const name = String(d.name || '').trim().slice(0, 40); if (name.length < 2) throw bad('NAME', 'Adj nevet a szettnek.');
    const worn = await this.db.selectFrom('character_outfit').select(['item_instance_id']).where('character_id', '=', c.id).execute();
    if (!worn.length) throw bad('NOTHING_WORN', 'Nincs rajtad semmi, amit elmenthetnél.');
    await this.db.insertInto('outfits').values({ character_id: c.id, name, items: worn.map((w: any) => w.item_instance_id) })
      .onConflict((oc: any) => oc.columns(['character_id', 'name']).doUpdateSet({ items: worn.map((w: any) => w.item_instance_id) })).execute();
    return { ok: true };
  }
  async applyOutfit(u: AuthUser, id: string, d: { characterId: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const o = await this.db.selectFrom('outfits').selectAll().where('id', '=', id).where('character_id', '=', c.id).executeTakeFirst();
    if (!o) throw notFound('OUTFIT_NOT_FOUND', 'Nincs ilyen ruhaszett.');
    const res: any[] = [];
    for (const i of o.items) res.push(await this.equip(u, { characterId: d.characterId, instanceId: i }).then(() => ({ id: i, ok: true })).catch((e: any) => ({ id: i, ok: false, error: e?.response?.message })));
    return { ok: true, items: res };
  }
  /** Egyenruha felvétele az intézmény raktárából (tagonként egy darab). */
  async issueUniform(u: AuthUser, d: { characterId: string; itemCode: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const key = `uniform:${c.id}:${d.itemCode}`;
    return this.k.tx(async (t) => {
      await this.k.lock(t, key);
      const rights = await this.uniformRights(t, c.id);
      if (!rights.some((r: any) => r.code === d.itemCode)) throw forbidden('UNIFORM_NOT_ALLOWED', 'Ehhez az egyenruhához nincs jogosultságod.');
      const has = await t.selectFrom('item_instances as i').innerJoin('containers as k', 'k.id', 'i.container_id').select('i.id').where('i.item_code', '=', d.itemCode).where('k.kind', '=', 'CHARACTER').where('k.ref_id', '=', c.id).executeTakeFirst();
      if (has) throw conflict('ALREADY_HAS', 'Már van ilyen egyenruhád.');
      const r = await this.k.give(t, c.id, d.itemCode, 1);
      await this.k.itemEvent(t, { key: `${key}:${Date.now()}`, kind: 'MODULE_GIVE', code: d.itemCode, toInstanceId: r.ids[0], to: r.container, qty: 1, userId: u.id, charId: c.id });
      await this.k.log('life.clothing.uniform', u.id, 'character', c.public_id, { item: d.itemCode }, t);
      return { ok: true, instanceId: r.ids[0] };
    });
  }
  /** Viselt ruha (a HUD / játékscript számára): slot → NEMESIS azonosító (+ ellenőrzött modellhivatkozás, ha van). */
  async worn(charId: string) {
    const r = await this.db.selectFrom('character_outfit as o').innerJoin('item_instances as i', 'i.id', 'o.item_instance_id').innerJoin('clothing_defs as d', 'd.item_code', 'i.item_code')
      .select(['o.slot', 'd.nemesis_code', 'd.game_model_ref', 'd.warmth', 'i.condition_pct']).where('o.character_id', '=', charId).execute();
    return r.map((x: any) => ({ slot: x.slot, nemesisCode: x.nemesis_code, gameModel: x.game_model_ref || null, warmth: x.warmth, conditionPct: x.condition_pct }));
  }
}
