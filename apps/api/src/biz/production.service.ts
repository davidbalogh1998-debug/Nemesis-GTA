import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { sql } from 'kysely';
import { BizCore, T } from './core';
import { BusinessService } from './business.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, notFound } from '../common/errors';

/**
 * Termelés: szabályozott nyersanyagforrások (állami import / NPC készlet, napi kerettel, naplózva),
 * gyártási receptek, gyártási megbízások. Indításkor a nyersanyag ténylegesen levonódik, a késztermék
 * a gyártás végén (ütemezett esemény, idempotensen) kerül a vállalkozás raktárába.
 */
@Injectable()
export class ProductionService {
  constructor(private k: BizCore, private biz: BusinessService) {}
  private get db() { return this.k.db; }

  async recipes() {
    const r = await this.db.selectFrom('recipes as r').innerJoin('item_catalog as o', 'o.code', 'r.output_item').selectAll('r').select(['o.name as output_name', 'o.unit as output_unit', 'o.base_price as output_price'])
      .where('r.active', '=', true).orderBy('r.category').execute();
    const names = new Map((await this.db.selectFrom('item_catalog').select(['code', 'name', 'unit', 'base_price']).execute()).map((i) => [i.code, i]));
    const energy = await this.k.settings.big('energy_price_kwh');
    return { items: r.map((x) => {
      const inputs = (x.inputs as any[]).map((i) => ({ item: i.item, qty: i.qty, name: names.get(i.item)?.name, unit: names.get(i.item)?.unit, unitPrice: names.get(i.item)?.base_price }));
      const inputValue = inputs.reduce((s, i) => s + BigInt(i.unitPrice || 0) * BigInt(i.qty), 0n);
      const cost = BigInt(x.energy_kwh) * energy + BigInt(x.extra_cost);
      return { code: x.code, name: x.name, category: x.category, output: { item: x.output_item, name: x.output_name, unit: x.output_unit, qty: x.output_qty, marketPrice: x.output_price },
        inputs, durationMin: x.duration_min, laborHours: Number(x.labor_hours), energyKwh: x.energy_kwh, extraCost: x.extra_cost, siteKind: x.site_kind, quality: x.quality,
        costPerBatch: cost.toString(), inputValuePerBatch: inputValue.toString(), unitCostEstimate: ((cost + inputValue) / BigInt(x.output_qty)).toString() };
    }) };
  }
  async sources() {
    await this.resetDaily();
    const r = await this.db.selectFrom('npc_sources as s').innerJoin('item_catalog as i', 'i.code', 's.item_code').select(['s.code', 's.name', 's.item_code', 'i.name as item_name', 'i.unit', 's.unit_price', 's.base_price', 's.available', 's.daily_limit', 's.sold_today', 's.active'])
      .where('s.active', '=', true).orderBy('s.name').execute();
    return { items: r };
  }
  /** Napi keret visszaállítása (a dinamikus árazás az ütemezőben fut). */
  async resetDaily(t?: T) {
    await sql`UPDATE npc_sources SET available = daily_limit, sold_today = 0, last_reset = CURRENT_DATE WHERE last_reset < CURRENT_DATE`.execute(t || this.db);
  }

  /** Nyersanyag-beszerzés állami forrásból: a cég fizet az Államkincstárnak, a készlet a megadott telephelyre kerül. */
  async importRaw(u: AuthUser, bid: string, d: { characterId: string; sourceCode: string; quantity: number; siteId: string; idempotencyKey: string; expectedUnitPrice?: string }) {
    if (!Number.isInteger(d.quantity) || d.quantity < 1 || d.quantity > 1_000_000) throw bad('BAD_QTY', 'Érvénytelen mennyiség.');
    return this.k.dbs.tx(async (t) => {
      const { b } = await this.k.managed(u, d.characterId, bid, t);
      const key = `import:${b.id}:${d.idempotencyKey}`;
      await this.k.keyLock(t, key);
      if (await this.k.done(t, key)) return { ok: true, replayed: true };
      await this.resetDaily(t);
      const src = await t.selectFrom('npc_sources').selectAll().where('code', '=', d.sourceCode).where('active', '=', true).forUpdate().executeTakeFirst();
      if (!src) throw notFound('SOURCE_NOT_FOUND', 'Nincs ilyen beszerzési forrás.');
      if (d.expectedUnitPrice && d.expectedUnitPrice !== String(src.unit_price)) throw conflict('PRICE_CHANGED', 'Az egységár időközben változott.', { unitPrice: String(src.unit_price) });
      if (BigInt(src.available) < BigInt(d.quantity)) throw bad('SOURCE_LIMIT', `A mai keretből csak ${src.available} egység érhető el.`);
      const site = await this.k.site(d.siteId, t);
      if (site.business_id !== b.id) throw bad('NOT_OUR_SITE', 'A telephely nem a vállalkozásé.');
      const qty = BigInt(d.quantity), unit = BigInt(src.unit_price), total = qty * unit;
      const vat = this.k.pct(total, await this.k.bps('vat_bps'));
      const tre = await this.k.sys('TREASURY', t), tax = await this.k.sys('TAX_REVENUE', t);
      const entryId = randomUUID();
      await this.k.addStock(t, site.id, src.item_code, qty, { reason: 'IMPORT', ref: ['entry', entryId], unitCost: unit, quality: 70, actor: u.id });
      const e = await this.k.post({ id: entryId, idempotencyKey: key, type: 'IMPORT', reason: `Nyersanyag-beszerzés – ${src.name}: ${qty} egység`.slice(0, 200), actorUserId: u.id,
        metadata: { source: src.code, item: src.item_code, qty: qty.toString(), unit: unit.toString(), vat: vat.toString() },
        lines: [{ accountId: b.account_id, amount: -(total + vat) }, { accountId: tre.id, amount: total }, ...(vat > 0n ? [{ accountId: tax.id, amount: vat }] : [])] }, t);
      await t.updateTable('npc_sources').set({ available: sql`available - ${qty.toString()}::bigint`, sold_today: sql`sold_today + ${qty.toString()}::bigint`, updated_at: new Date() }).where('code', '=', src.code).execute();
      await this.k.trade(t, { kind: 'NPC_IMPORT', item: src.item_code, category: 'Nyersanyag', qty, unitPrice: unit, ref: e.id, buyer: b.public_id, seller: src.code });
      return { ok: true, replayed: false, total: total.toString(), vat: vat.toString(), entryId: e.id };
    });
  }

  /** Gyártás indítása: recept- és telephely-ellenőrzés, munkaerő- és engedélyfeltétel, nyersanyag levonása, energiaköltség, ütemezett befejezés. */
  async start(u: AuthUser, bid: string, d: { characterId: string; recipeCode: string; batches: number; siteId: string; outputSiteId?: string; idempotencyKey: string }) {
    if (!Number.isInteger(d.batches) || d.batches < 1 || d.batches > 1000) throw bad('BAD_BATCHES', '1–1000 adag indítható.');
    return this.k.dbs.tx(async (t) => {
      const { b } = await this.k.managed(u, d.characterId, bid, t, true);
      const key = `prod:${b.id}:${d.idempotencyKey}`;
      await this.k.keyLock(t, key);
      const prev = await t.selectFrom('production_orders').select(['public_id', 'completes_at']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, orderId: prev.public_id, completesAt: prev.completes_at };
      const r = await t.selectFrom('recipes').selectAll().where('code', '=', d.recipeCode).where('active', '=', true).executeTakeFirst();
      if (!r) throw notFound('RECIPE_NOT_FOUND', 'Nincs ilyen gyártási recept.');
      const site = await this.k.site(d.siteId, t);
      if (site.business_id !== b.id) throw bad('NOT_OUR_SITE', 'A telephely nem a vállalkozásé.');
      if (site.kind !== r.site_kind) throw bad('WRONG_SITE', `Ez a recept ${r.site_kind === 'FARM' ? 'gazdaságban' : 'üzemben'} gyártható.`);
      await this.biz.requireLicense(t, b.id, 'GYARTAS');
      const minW = await this.k.settings.int('production_min_workers');
      if (minW > 0) {
        const w = await t.selectFrom('employment_contracts').select((eb) => eb.fn.countAll<string>().as('n')).where('business_id', '=', b.id).where('status', '=', 'ACTIVE')
          .where('job_code', 'in', r.site_kind === 'FARM' ? ['MEZOGAZDASAGI', 'GYARI'] : ['GYARI', 'MEZOGAZDASAGI', 'RAKTAROS']).executeTakeFirstOrThrow();
        if (+w.n < minW) throw bad('NO_WORKERS', `A gyártáshoz legalább ${minW} termelési dolgozó (gyári / mezőgazdasági munkás) kell.`);
      }
      const used: any[] = [];
      for (const i of r.inputs as any[]) {
        const qty = BigInt(i.qty) * BigInt(d.batches);
        const res = await this.k.takeStock(t, site.id, i.item, qty, { reason: 'PRODUCTION_OUT', ref: ['production', key], actor: u.id });
        used.push({ item: i.item, qty: qty.toString(), unitCost: res.unitCost.toString() });
      }
      const energy = await this.k.settings.big('energy_price_kwh');
      const cost = (BigInt(r.energy_kwh) * energy + BigInt(r.extra_cost)) * BigInt(d.batches);
      const publicId = await this.k.seqId(t, 'production_seq', 'GYT');
      let entryId: string | null = null;
      if (cost > 0n) {
        const tre = await this.k.sys('TREASURY', t);
        entryId = (await this.k.post({ idempotencyKey: key, type: 'PRODUCTION', reason: `Gyártási költség (energia, üzem) – ${publicId} ${r.name}`.slice(0, 200), actorUserId: u.id,
          metadata: { order: publicId }, lines: [{ accountId: b.account_id, amount: -cost }, { accountId: tre.id, amount: cost }] }, t)).id;
      }
      const speed = await this.k.settings.int('production_speed_pct');
      const completesAt = new Date(Date.now() + Math.max(1, Math.round((r.duration_min * d.batches * speed) / 100)) * 60000);
      const outSite = d.outputSiteId ? await this.k.site(d.outputSiteId, t) : site;
      if (outSite.business_id !== b.id) throw bad('NOT_OUR_SITE', 'A kimeneti telephely nem a vállalkozásé.');
      const o = await t.insertInto('production_orders').values({ public_id: publicId, business_id: b.id, site_id: outSite.id, recipe_code: r.code, batches: d.batches, output_item: r.output_item,
        output_qty: String(r.output_qty * d.batches), quality: r.quality, inputs_used: JSON.stringify(used), cost: cost.toString(), completes_at: completesAt, entry_id: entryId, idempotency_key: key, actor_user_id: u.id })
        .returning('id').executeTakeFirstOrThrow();
      await t.insertInto('scheduled_events').values({ kind: 'PRODUCTION_COMPLETE', run_at: completesAt, payload: JSON.stringify({ orderId: o.id }), idem_key: `production:${o.id}` }).execute();
      return { ok: true, replayed: false, orderId: publicId, completesAt, cost: cost.toString() };
    });
  }

  /** Gyártás befejezése (ütemezett esemény). Idempotens: egy megbízás csak egyszer fejezhető be. */
  async complete(orderId: string) {
    return this.k.dbs.tx(async (t) => {
      const o = await t.selectFrom('production_orders').selectAll().where('id', '=', orderId).forUpdate().executeTakeFirst();
      if (!o) return { skipped: 'missing' };
      if (o.status !== 'RUNNING') return { skipped: o.status };
      const inputCost = (o.inputs_used as any[]).reduce((s, i) => s + BigInt(i.qty) * BigInt(i.unitCost || 0), 0n);
      const unitCost = (inputCost + BigInt(o.cost)) / BigInt(o.output_qty);
      await this.k.addStock(t, o.site_id, o.output_item, BigInt(o.output_qty), { reason: 'PRODUCTION_IN', ref: ['production', o.public_id], unitCost, quality: o.quality, skipCapacity: false });
      await t.updateTable('production_orders').set({ status: 'COMPLETED', completed_at: new Date() }).where('id', '=', o.id).execute();
      return { completed: o.public_id, qty: o.output_qty };
    });
  }
  async orders(u: AuthUser, cid: string, bid: string) {
    const c = await this.k.myChar(u, cid); const b = await this.k.business(bid); await this.k.member(b.id, c.id);
    return { items: await this.db.selectFrom('production_orders as o').innerJoin('recipes as r', 'r.code', 'o.recipe_code').innerJoin('item_catalog as i', 'i.code', 'o.output_item')
      .select(['o.public_id', 'o.status', 'o.batches', 'o.output_qty', 'o.cost', 'o.started_at', 'o.completes_at', 'o.completed_at', 'r.name as recipe', 'i.name as output_name', 'i.unit'])
      .where('o.business_id', '=', b.id).orderBy('o.started_at', 'desc').limit(50).execute() };
  }

  /** Dinamikus nyersanyagár: a tegnapi kereslet / keret arányában, a beállított maximális napi lépéssel és ársávval (min–max) korlátozva. */
  async adjustPrices(day: string) {
    if (!(await this.k.settings.int('dynamic_pricing_enabled'))) return { skipped: 'disabled' };
    const step = await this.k.settings.big('dynamic_price_max_step_bps');
    const rows = await this.db.selectFrom('npc_sources').selectAll().where('active', '=', true).execute();
    const out: any[] = [];
    for (const s of rows) {
      const limit = BigInt(s.daily_limit) || 1n, sold = BigInt(s.sold_today);
      // kihasználtság 80% felett drágul, 0–20% között (de csak tényleges forgalom mellett) olcsóbb; a változás a kihasználtsággal arányos, de legfeljebb ±step
      const util = (sold * 10000n) / limit;
      let delta = 0n;
      // forgalom hiányában (0 eladás) az ár NEM változik – üres szerveren nem csúszhat le a minimumra
      if (sold === 0n) continue;
      if (util > 8000n) delta = ((util - 8000n) * step) / 2000n; else if (util < 2000n) delta = -((2000n - util) * step) / 2000n;
      if (delta > step) delta = step; if (delta < -step) delta = -step;
      let np = BigInt(s.unit_price) + (BigInt(s.unit_price) * delta) / 10000n;
      if (np < BigInt(s.min_price)) np = BigInt(s.min_price); if (np > BigInt(s.max_price)) np = BigInt(s.max_price);
      if (np !== BigInt(s.unit_price)) { await this.db.updateTable('npc_sources').set({ unit_price: np.toString(), updated_at: new Date() }).where('code', '=', s.code).execute(); out.push({ code: s.code, from: s.unit_price, to: np.toString(), utilBps: util.toString() }); }
    }
    await this.k.audit.log('economy.dynamic_pricing', { targetType: 'npc_sources', targetId: day, data: { changes: out } });
    return { changed: out.length, changes: out };
  }
}
