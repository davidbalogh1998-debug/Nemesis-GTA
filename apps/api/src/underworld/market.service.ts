import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { randomUUID } from 'crypto';
import { UwCore } from './uw.core';
import { CrimeService } from './crime.service';
import { InteractionsService } from '../life/interactions.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/**
 * NEMESIS BLACK MARKET + CONTRABAND + ILLEGAL ECONOMY.
 * - Feketepiac: zárt (csak alvilági kapcsolattal / ismertséggel / eldobható telefonnal elérhető), korlátozott készlet, dinamikus NFt-ár,
 *   minden tárgymozgás az inventory-n, minden pénzmozgás a főkönyvön (ILLEGAL_PURCHASE / ILLEGAL_SALE jogcímen).
 * - Csempészáru: absztrakt műhelyciklus fiktív komponensekből – valós eljárás, összetevő vagy elrejtési technika NINCS.
 * - Tisztázás („pénzmosás”): kizárólag absztrakt játékállapot-váltás (tisztázatlan → tiszta) díjjal, napi kerettel, átfutási idővel.
 * - Elkobzás: rendőrségi (szolgálatban, jogosultsággal) – a tisztázatlan pénz és a fiktív illegális tárgyak lefoglalása.
 */
const ILLEGAL_TYPES = ['CRIME_PAYOUT', 'ILLEGAL_PURCHASE', 'ILLEGAL_SALE', 'CONFISCATION', 'LAUNDERING', 'TERRITORY_REWARD', 'GROUP_DEPOSIT', 'GROUP_WITHDRAW', 'GROUP_DISSOLUTION', 'RACE_ENTRY', 'RACE_PRIZE', 'RACE_REFUND'];

@Injectable()
export class MarketService {
  constructor(private c: UwCore, private crime: CrimeService, private ix: InteractionsService) {}
  private get db() { return this.c.db; }

  // ---------- hozzáférés ----------
  private async access(t: any, charId: string) {
    const ms = await this.c.membership(t, charId), rep = await this.c.repOf(t, charId);
    const cont = await this.c.k.charContainer(t, charId);
    const burner = !!(await t.selectFrom('item_instances').select('id').where('container_id', '=', cont.id).where('item_code', '=', 'TITKOSITOTT_TELEFON').executeTakeFirst());
    if (!ms.length && rep < 1 && !burner) throw notFound('NOT_FOUND', 'Nincs ilyen oldal.'); // a feketepiac létezése sem derül ki kívülállónak
    return { ms, rep };
  }
  price(i: any) {
    const sens = 0; void sens;
    const base = Number(i.base_price), demand = Number(i.demand), scarcity = i.max_stock > 0 ? 1 + 0.5 * (1 - i.stock / i.max_stock) : 1;
    return BigInt(Math.round(Math.min(Number(i.max_price), Math.max(Number(i.min_price), base * scarcity * (1 + (Number(i._sens) / 100) * demand)))));
  }
  async list(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    await this.c.k.requireModule('crime.blackmarket', 'a feketepiac');
    const { ms, rep } = await this.access(this.db, ch.id);
    await this.restock();
    const sens = await this.c.int('blackmarket_price_sensitivity');
    const rows = await this.db.selectFrom('blackmarket_items as b').innerJoin('item_catalog as c', 'c.code', 'b.item_code').selectAll('b').select(['c.name', 'c.weight_g']).where('b.active', '=', true).orderBy('b.rarity').orderBy('c.name').execute();
    return { reputation: rep, groups: ms.map((m: any) => ({ id: m.public_id, name: m.name, canTrade: (m.permissions || []).includes('TREASURY') || (m.permissions || []).includes('MANAGE') })),
      items: rows.map((i: any) => { i._sens = sens; const p = this.price(i); return { code: i.item_code, name: i.name, rarity: i.rarity, stock: i.stock, maxStock: i.max_stock, price: p.toString(), buyback: ((p * BigInt(i.buyback_pct)) / 100n).toString(),
        locked: rep < i.min_rep ? 'Nagyobb alvilági ismertség kell.' : i.group_only && !ms.length ? 'Csak csoportoknak.' : null, buyable: i.stock > 0, sellable: i.buyback_pct > 0 }; }) };
  }
  /** készletpótlás (napi ütem arányában) és a kereslet csillapodása – lekérdezéskor és ütemezetten is futhat, idempotens jellegű */
  async restock() {
    await sql`UPDATE blackmarket_items SET stock = LEAST(max_stock, stock + floor(restock_per_day * extract(epoch FROM (now() - restocked_at)) / 86400.0)::int),
      demand = demand * power(0.9, extract(epoch FROM (now() - restocked_at)) / 3600.0), restocked_at = now()
      WHERE active AND now() - restocked_at > interval '5 minutes'`.execute(this.db);
  }
  /**
   * Adásvétel. CORE 7.0 terhelési javítás: a zárolások a tranzakció VÉGÉN, a lehető legrövidebb ideig – előbb minden olvasás és
   * ellenőrzés, majd az áru sorának atomi készletcsökkentése (sorzár), végül a főkönyvi tétel (globális sorrendi zár) előre generált
   * azonosítóval (a tárgyesemény erre hivatkozik; a FK-k halasztottak). Az egységár a tranzakció eleji állapotból számolódik.
   */
  async trade(u: AuthUser, d: { characterId: string; item: string; quantity: number; side: 'BUY' | 'SELL'; payFrom?: 'DIRTY_CASH' | 'CASH' | 'GROUP'; group?: string; instanceId?: string; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    this.c.assert(Number.isInteger(d.quantity) && d.quantity >= 1 && d.quantity <= 100, 'BAD_QTY', '1–100 darab.');
    this.c.assert(d.side === 'BUY' || d.side === 'SELL', 'BAD_SIDE', 'BUY vagy SELL.');
    const key = `bm:${ch.id}:${d.idempotencyKey}`;
    await this.c.k.requireModule('crime.blackmarket', 'a feketepiac');
    const sens = await this.c.int('blackmarket_price_sensitivity');
    return this.c.tx(async (t) => {
      await this.c.k.lock(t, key);
      const prev = await t.selectFrom('blackmarket_trades').select(['public_id', 'total']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, id: prev.public_id, total: prev.total };
      const { ms, rep } = await this.access(t, ch.id);
      const i = await t.selectFrom('blackmarket_items').selectAll().where('item_code', '=', String(d.item).toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!i) throw notFound('ITEM_NOT_FOUND', 'Ilyen áru nincs a piacon.');
      i._sens = sens;
      this.c.assert(rep >= i.min_rep, 'REPUTATION', 'Ehhez az áruhoz nagyobb alvilági ismertség kell.', 'forbidden');
      let grp: any = null;
      if (d.payFrom === 'GROUP' || i.group_only) {
        grp = d.group ? ms.find((m: any) => m.public_id === String(d.group).toUpperCase()) : ms[0];
        this.c.assert(grp, 'GROUP_ONLY', 'Ezzel az áruval csak csoport kereskedhet.', 'forbidden');
        this.c.assert((grp.permissions || []).includes('TREASURY') || (grp.permissions || []).includes('MANAGE'), 'GROUP_PERMISSION', 'Szervezeti kereskedéshez kasszajog kell.', 'forbidden');
      }
      const unit = this.price(i), pid = await this.c.nextId('FPI', t), entryId = randomUUID();
      const tre = await this.c.treasury(t);
      let total: bigint, lines: any[], reason: string, risk: string | null = null;
      if (d.side === 'BUY') {
        this.c.assert(i.stock >= d.quantity, 'OUT_OF_STOCK', `Csak ${i.stock} darab érhető el.`, 'conflict');
        total = unit * BigInt(d.quantity);
        const from = d.payFrom === 'GROUP' ? await this.c.groupAccount(t, grp.group_id, 'DIRTY_CASH') : d.payFrom === 'CASH' ? await this.c.k.account(t, ch.id, 'CASH') : await this.c.dirtyAccount(t, ch.id);
        this.c.assert(BigInt(from.balance) >= total, 'INSUFFICIENT_FUNDS', `Nincs elég fedezet: ${total} NFt kell.`);
        const target = grp ? await t.selectFrom('containers').select(['id']).where('kind', '=', 'CRIME_GROUP').where('ref_id', '=', grp.group_id).executeTakeFirstOrThrow() : await this.c.k.charContainer(t, ch.id);
        const it = await t.selectFrom('item_catalog').select(['weight_g']).where('code', '=', i.item_code).executeTakeFirstOrThrow();
        await this.c.k.inventory.checkCapacity(t, target.id, BigInt(it.weight_g) * BigInt(d.quantity));
        const put = await this.c.k.inventory.put(t, target.id, i.item_code, d.quantity);
        await this.c.k.itemEvent(t, { key, kind: 'BM_PURCHASE', code: i.item_code, toInstanceId: put.ids[0], to: target.id, qty: d.quantity, userId: u.id, charId: ch.id, entryId });
        lines = [{ accountId: from.id, amount: -total }, { accountId: tre.id, amount: total }];
        reason = `Feketepiaci vásárlás (fiktív) – ${d.quantity} × ${i.item_code}`;
      } else {
        this.c.assert(i.buyback_pct > 0, 'NOT_BUYING', 'Ezt az árut a piac nem vásárolja.', 'conflict');
        const inst = d.instanceId ? await t.selectFrom('item_instances').selectAll().where('id', '=', d.instanceId).forUpdate().executeTakeFirst() : null;
        const cont = await this.c.k.charContainer(t, ch.id);
        this.c.assert(inst && inst.container_id === cont.id && inst.item_code === i.item_code && inst.quantity >= d.quantity, 'ITEM_NOT_FOUND', 'Nincs nálad ennyi ebből az áruból.');
        total = (unit * BigInt(i.buyback_pct) / 100n) * BigInt(d.quantity);
        this.c.assert(total > 0n, 'NOT_BUYING', 'Ezt az árut a piac nem vásárolja.', 'conflict');
        await this.c.k.consumeQty(t, inst, d.quantity);
        await this.c.k.itemEvent(t, { key, kind: 'BM_SALE', code: i.item_code, instanceId: inst.id, from: cont.id, qty: d.quantity, userId: u.id, charId: ch.id, entryId });
        lines = [{ accountId: tre.id, amount: -total }, { accountId: (await this.c.dirtyAccount(t, ch.id)).id, amount: total }];
        reason = `Feketepiaci eladás (fiktív) – ${d.quantity} × ${i.item_code}`;
      }
      // játékbeli kockázati esemény: névtelen bejelentés a rendőrségnek (személyes adat nélkül)
      if (this.c.chance(this.c.newSeed(), 'risk', i.risk_pct)) {
        risk = 'NEVTELEN_BEJELENTES';
        await this.c.dispatch.create(t, { service: 'POLICE', description: 'Névtelen bejelentés: gyanús feketepiaci adásvétel a városban', x: 550, y: 550, source: 'CRIME_ENGINE', priority: 4 });
      }
      await t.insertInto('blackmarket_trades').values({ public_id: pid, character_id: ch.id, group_id: grp?.group_id || null, item_code: i.item_code, side: d.side, quantity: d.quantity, unit_price: unit.toString(), total: total.toString(), entry_id: entryId, risk_event: risk, idempotency_key: key }).execute();
      await this.c.repAdjust(t, ch.id, 1, `bm:${pid}`, 'crime.blackmarket');
      if (grp) await this.c.groupHistory(t, grp.group_id, 'BLACKMARKET', `Feketepiaci ${d.side === 'BUY' ? 'vásárlás' : 'eladás'}: ${d.quantity} × ${i.item_code}`, ch.id);
      // CORE 7.1: a felvásárlás NPC-kibocsátás – globális és karakterenkénti keret (atomi), auditált kibocsátási napló
      if (d.side === 'SELL') {
        const g = await this.c.globalRoom(t, total), cr = g < total ? 0n : await this.c.charRoom(t, ch.id, total);
        this.c.assert(cr >= total, 'MARKET_CLOSED', 'A piac ma már nem vásárol (napi / heti keret).', 'conflict');
        await this.c.emit(t, { source: 'MARKET_BUYBACK', module: 'crime.blackmarket', charId: ch.id, amount: total, ref: key, entryId });
      }
      // CORE 7.2: főkönyvi tétel ELŐBB, a készletsor zárolása utána. A 7.1-es sorrendben a népszerű áru sorzárját a vevő a globális
      // főkönyvi zárra várakozás alatt is fogta, így a többi vevő előbb a sorzáron, majd a főkönyvi záron is sorban állt (p95 3 s).
      // Most a készletsort csak az zárolja, aki a globális zárat már birtokolja → nincs második sor. Atomicitás változatlan: ha a készlet
      // időközben elfogyott, a kivétel az egész tranzakciót (a főkönyvi tételt is) visszagörgeti. Holtpont nincs: a többi készletmódosító
      // (pótlás, tulajdonosi szerkesztés) nem kéri a globális zárat.
      await this.c.post(t, { id: entryId, idempotencyKey: key, type: d.side === 'BUY' ? 'ILLEGAL_PURCHASE' : 'ILLEGAL_SALE', reason, actorUserId: u.id, actorCharacterId: ch.id, metadata: { trade: pid, group: grp?.public_id || null }, lines });
      const dq = d.quantity / Math.max(1, i.max_stock) * 10;
      const upd = d.side === 'BUY'
        ? await sql<any>`UPDATE blackmarket_items SET stock = stock - ${d.quantity}, demand = demand + ${dq} WHERE item_code = ${i.item_code} AND stock >= ${d.quantity} RETURNING stock`.execute(t)
        : await sql<any>`UPDATE blackmarket_items SET stock = LEAST(max_stock, stock + ${d.quantity}), demand = GREATEST(0, demand - ${dq}) WHERE item_code = ${i.item_code} RETURNING stock`.execute(t);
      if (!upd.rows.length) throw conflict('OUT_OF_STOCK', 'Időközben elfogyott.');
      return { ok: true, replayed: false, id: pid, unitPrice: unit.toString(), total: total.toString(), riskEvent: risk };
    });
  }
  async history(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid); await this.access(this.db, ch.id);
    return { items: await this.db.selectFrom('blackmarket_trades').select(['public_id', 'item_code', 'side', 'quantity', 'unit_price', 'total', 'risk_event', 'created_at']).where('character_id', '=', ch.id).orderBy('id', 'desc').limit(100).execute() };
  }

  // ---------- csempészáru: absztrakt műhely ----------
  async labs(u: AuthUser, cid: string, groupRef: string) {
    const ch = await this.c.myChar(u, cid);
    const m = await this.c.requireGroupPerm(this.db, ch.id, groupRef);
    const labs = await this.db.selectFrom('contraband_labs as l').innerJoin('properties as p', 'p.id', 'l.property_id').select(['l.id', 'l.public_id', 'l.capacity', 'l.heat', 'l.status', 'l.container_id', 'p.public_id as property']).where('l.group_id', '=', m.group_id).where('l.status', '<>', 'CLOSED').execute();
    const out = [];
    for (const l of labs) {
      const items = await this.db.selectFrom('item_instances as i').innerJoin('item_catalog as c', 'c.code', 'i.item_code').select(['i.id', 'i.item_code', 'c.name', 'i.quantity']).where('i.container_id', '=', l.container_id).execute();
      const batches = await this.db.selectFrom('contraband_batches').select(['id', 'recipe_code', 'started_at', 'ready_at', 'status']).where('lab_id', '=', l.id).where('status', '=', 'RUNNING').execute();
      out.push({ id: l.public_id, property: l.property, capacity: l.capacity, heat: l.heat, status: l.status, items, batches });
    }
    return { items: out, recipes: await this.db.selectFrom('contraband_recipes').selectAll().where('active', '=', true).execute() };
  }
  async createLab(u: AuthUser, d: { characterId: string; group: string; property: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    await this.c.k.requireModule('crime.contraband', 'a műhely');
    return this.c.tx(async (t) => {
      const m = await this.c.requireGroupPerm(t, ch.id, d.group, 'LAB');
      const p = await t.selectFrom('properties').select(['id', 'public_id']).where('public_id', '=', String(d.property).toUpperCase()).executeTakeFirst();
      this.c.assert(p && await t.selectFrom('crime_group_assets').select('id').where('group_id', '=', m.group_id).where('asset_type', '=', 'PROPERTY').where('asset_id', '=', p.id).where('status', '=', 'ACTIVE').executeTakeFirst(), 'NOT_GROUP_PROPERTY', 'Műhely csak a csoporthoz rendelt ingatlanban működhet.', 'forbidden');
      const cont = await t.insertInto('containers').values({ kind: 'LAB', ref_id: p.id, capacity_g: 300000 }).returning('id').executeTakeFirstOrThrow();
      const pid = await this.c.nextId('MHL', t);
      try { await t.insertInto('contraband_labs').values({ public_id: pid, group_id: m.group_id, property_id: p.id, container_id: cont.id }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('LAB_EXISTS', 'Ebben az ingatlanban már működik műhely.'); throw e; }
      await this.c.groupHistory(t, m.group_id, 'LAB', `Új műhely: ${p.public_id}`, ch.id);
      return { ok: true, id: pid };
    });
  }
  private async labFor(t: any, charId: string, ref: string, perm: 'LAB' | 'INVENTORY') {
    const l = await t.selectFrom('contraband_labs').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
    if (!l) throw notFound('LAB_NOT_FOUND', 'Nincs ilyen műhely.');
    const g = await t.selectFrom('crime_groups').select('public_id').where('id', '=', l.group_id).executeTakeFirstOrThrow();
    const m = await this.c.requireGroupPerm(t, charId, g.public_id, perm);
    this.c.assert(l.status === 'ACTIVE', 'LAB_CLOSED', 'A műhely nem működik (razzia vagy bezárás után).', 'conflict');
    return { l, m };
  }
  async labStock(u: AuthUser, d: { characterId: string; lab: string; instanceId: string; quantity: number; direction: 'IN' | 'OUT'; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    const key = `lab-stock:${ch.id}:${d.idempotencyKey}`;
    if (d.direction === 'IN') await this.c.k.requireModule('crime.contraband', 'a műhely feltöltése');   // kivenni kikapcsolt modulnál is lehet (nincs beragadt tárgy)
    return this.c.tx(async (t) => {
      await this.c.k.lock(t, key); if (await this.c.k.seenKey(t, key)) return { ok: true, replayed: true };
      const { l } = await this.labFor(t, ch.id, d.lab, 'INVENTORY');
      const cc = await this.c.k.charContainer(t, ch.id);
      const [from, to] = d.direction === 'OUT' ? [l.container_id, cc.id] : [cc.id, l.container_id];
      const inst = await t.selectFrom('item_instances').selectAll().where('id', '=', d.instanceId).where('container_id', '=', from).forUpdate().executeTakeFirst();
      if (!inst) throw notFound('ITEM_NOT_FOUND', 'Nincs ilyen tárgy.');
      this.c.assert(Number.isInteger(d.quantity) && d.quantity >= 1 && d.quantity <= inst.quantity, 'BAD_QTY', 'Érvénytelen darabszám.');
      const it = await t.selectFrom('item_catalog').select(['weight_g']).where('code', '=', inst.item_code).executeTakeFirstOrThrow();
      await this.c.k.inventory.checkCapacity(t, to, BigInt(it.weight_g) * BigInt(d.quantity));
      const nid = await this.c.k.inventory.moveQty(t, inst, d.quantity, to);
      await this.c.k.itemEvent(t, { key, kind: d.direction === 'OUT' ? 'LAB_OUT' : 'LAB_IN', code: inst.item_code, instanceId: inst.id, toInstanceId: nid || null, from, to, qty: d.quantity, userId: u.id, charId: ch.id });
      return { ok: true, replayed: false };
    });
  }
  async startBatch(u: AuthUser, d: { characterId: string; lab: string; recipe: string; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    const key = `lab-batch:${ch.id}:${d.idempotencyKey}`;
    await this.c.k.requireModule('crime.contraband', 'új ciklus indítása');
    return this.c.tx(async (t) => {
      await this.c.k.lock(t, key);
      const prev = await t.selectFrom('contraband_batches').select(['id', 'ready_at']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, batch: prev.id, readyAt: prev.ready_at };
      const { l, m } = await this.labFor(t, ch.id, d.lab, 'LAB');
      const rc = await t.selectFrom('contraband_recipes').selectAll().where('code', '=', String(d.recipe).toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!rc) throw notFound('RECIPE_NOT_FOUND', 'Nincs ilyen ciklus.');
      this.c.assert(m.level >= rc.min_group_level, 'GROUP_LEVEL', `Ehhez ${rc.min_group_level}. szintű csoport kell.`, 'forbidden');
      const running = Number((await t.selectFrom('contraband_batches').select(sql<number>`count(*)::int`.as('n')).where('lab_id', '=', l.id).where('status', '=', 'RUNNING').executeTakeFirst()).n);
      this.c.assert(running < l.capacity, 'LAB_FULL', `A műhely kapacitása ${l.capacity} egyidejű ciklus.`, 'conflict');
      for (const inp of rc.inputs) { // a hozzávalók a műhely tárolójából fogynak
        let need = Number(inp.qty);
        const insts = await t.selectFrom('item_instances').selectAll().where('container_id', '=', l.container_id).where('item_code', '=', inp.code).orderBy('created_at').forUpdate().execute();
        this.c.assert(insts.reduce((s: number, i: any) => s + i.quantity, 0) >= need, 'MISSING_INPUT', `Hiányzó alapanyag a műhelyben: ${inp.qty} × ${inp.code}.`);
        for (const i of insts) { if (need <= 0) break; const q = Math.min(need, i.quantity); await this.c.k.consumeQty(t, i, q); need -= q; }
        await this.c.k.itemEvent(t, { key: `${key}:${inp.code}`, kind: 'CRIME_USE', code: inp.code, from: l.container_id, qty: Number(inp.qty), userId: u.id, charId: ch.id });
      }
      const ready = new Date(Date.now() + rc.cycle_s * 1000);
      const b = await t.insertInto('contraband_batches').values({ lab_id: l.id, recipe_code: rc.code, started_by: ch.id, ready_at: ready, idempotency_key: key }).returning(['id']).executeTakeFirstOrThrow();
      await t.updateTable('contraband_labs').set({ heat: Math.min(100, l.heat + 4) }).where('id', '=', l.id).execute();
      return { ok: true, replayed: false, batch: b.id, readyAt: ready };
    });
  }
  async collect(u: AuthUser, d: { characterId: string; lab: string; batch: number }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const { l } = await this.labFor(t, ch.id, d.lab, 'LAB');
      const b = await t.selectFrom('contraband_batches').selectAll().where('id', '=', d.batch).where('lab_id', '=', l.id).forUpdate().executeTakeFirst();
      if (!b || b.status !== 'RUNNING') throw notFound('BATCH_NOT_FOUND', 'Nincs ilyen futó ciklus.');
      this.c.assert(new Date(b.ready_at) <= new Date(), 'NOT_READY', `A ciklus ${new Date(b.ready_at).toLocaleString('hu-HU')}-kor készül el.`, 'conflict');
      const rc = await t.selectFrom('contraband_recipes').selectAll().where('code', '=', b.recipe_code).executeTakeFirstOrThrow();
      const it = await t.selectFrom('item_catalog').select(['weight_g']).where('code', '=', rc.output_item).executeTakeFirstOrThrow();
      await this.c.k.inventory.checkCapacity(t, l.container_id, BigInt(it.weight_g) * BigInt(rc.output_qty));
      const put = await this.c.k.inventory.put(t, l.container_id, rc.output_item, rc.output_qty);
      await this.c.k.itemEvent(t, { key: `lab-out:${b.id}`, kind: 'LAB_OUT', code: rc.output_item, toInstanceId: put.ids[0], to: l.container_id, qty: rc.output_qty, userId: u.id, charId: ch.id });
      await this.c.emit(t, { source: 'LAB_OUTPUT', module: 'crime.contraband', charId: ch.id, groupId: l.group_id, item: rc.output_item, qty: rc.output_qty, ref: `lab-out:${b.id}` });
      await t.updateTable('contraband_batches').set({ status: 'COLLECTED' }).where('id', '=', b.id).execute();
      await this.c.repAdjust(t, ch.id, 1, `lab:${b.id}`, 'crime.contraband');
      return { ok: true, item: rc.output_item, quantity: rc.output_qty };
    });
  }
  /** razzia: magas „feltűnés” esetén ütemezett esély; a futó ciklusok és a műhely készlete lefoglalva, nyom keletkezik */
  async raidTick() {
    if (!(await this.c.k.moduleActive('crime.contraband'))) return { raided: 0, skipped: 'MODULE_DISABLED' };
    const labs = await this.db.selectFrom('contraband_labs').select(['id', 'heat']).where('status', '=', 'ACTIVE').where('heat', '>=', 60).execute();
    let raided = 0;
    for (const l of labs) {
      const protectedBy = await this.db.selectFrom('contraband_labs as lb').innerJoin('crime_org_contacts as oc', 'oc.group_id', 'lb.group_id').select('oc.id').where('lb.id', '=', l.id).where('oc.contact_code', '=', 'VASOKLU_TIBI').executeTakeFirst();
      if (Math.random() * 100 >= (l.heat - 50) * (protectedBy ? 0.5 : 1)) { await this.db.updateTable('contraband_labs').set({ heat: sql`GREATEST(0, heat - 5)` }).where('id', '=', l.id).execute(); continue; }
      await this.c.tx((t) => this.raid(t, l.id, null)); raided++;
    }
    return { raided };
  }
  async raid(t: any, labId: string, officerId: string | null) {
    const l = await t.selectFrom('contraband_labs as l').innerJoin('properties as p', 'p.id', 'l.property_id').innerJoin('map_locations as m', 'm.id', 'p.location_id').select(['l.id', 'l.public_id', 'l.group_id', 'l.container_id', 'l.status', 'm.id as loc', 'm.x', 'm.y', 'm.district', 'm.address']).where('l.id', '=', labId).forUpdate('l').executeTakeFirst();
    if (!l || l.status !== 'ACTIVE') return null;
    await t.updateTable('contraband_batches').set({ status: 'SEIZED' }).where('lab_id', '=', l.id).where('status', '=', 'RUNNING').execute();
    const ev = await this.evidenceRoom(t);
    const items = await t.selectFrom('item_instances').selectAll().where('container_id', '=', l.container_id).execute();
    for (const i of items) { await t.updateTable('item_instances').set({ container_id: ev }).where('id', '=', i.id).execute(); await this.c.k.itemEvent(t, { key: `raid:${l.id}:${i.id}`, kind: 'CONFISCATE', code: i.item_code, instanceId: i.id, from: l.container_id, to: ev, qty: i.quantity, charId: officerId }); }
    await t.updateTable('contraband_labs').set({ status: 'RAIDED', heat: 0 }).where('id', '=', l.id).execute();
    await this.c.dispatch.create(t, { service: 'POLICE', description: `Razzia: illegális műhely felszámolva${l.district ? ' – ' + l.district + ' kerület' : ''}`, x: Number(l.x), y: Number(l.y), address: l.address || undefined, source: 'CRIME_ENGINE', priority: 2 });
    const pid = await this.c.nextId('NYOM', t);
    const e = await t.insertInto('crime_evidence').values({ public_id: pid, source: 'LAB_RAID', kind: 'ELHAGYOTT_TARGY', location_id: l.loc, district: l.district, x: l.x, y: l.y, retention_until: new Date(Date.now() + 168 * 3600e3), quality: 80 }).returning(['id']).executeTakeFirstOrThrow();
    const g = await t.selectFrom('crime_groups').select('tag').where('id', '=', l.group_id).executeTakeFirst();
    if (g) await t.insertInto('crime_evidence_facts').values({ evidence_id: e.id, fact_kind: 'CSOPORT_JEL', value: `„${g.tag}” jelzés`, reveal_level: 2 }).execute();
    await this.crime.evLog(t, e.id, 'KELETKEZETT', officerId, 'Razzia (műhely)');
    await this.c.groupHistory(t, l.group_id, 'RAID', `Razzia a műhelyben (${l.public_id}) – a készlet lefoglalva.`, null);
    return { raided: l.public_id, seizedItems: items.length };
  }
  private async evidenceRoom(t: any) {
    const ex = await t.selectFrom('containers').select('id').where('kind', '=', 'EVIDENCE').executeTakeFirst();
    if (ex) return ex.id;
    return (await t.insertInto('containers').values({ kind: 'EVIDENCE', ref_id: '00000000-0000-0000-0000-000000000000', capacity_g: 1000000000 }).returning('id').executeTakeFirstOrThrow()).id;
  }

  // ---------- tisztázás (absztrakt) ----------
  async launderStart(u: AuthUser, d: { characterId: string; amount: string; group?: string; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId); const amt = BigInt(d.amount);
    this.c.assert(amt > 0n, 'BAD_AMOUNT', 'Pozitív összeg kell.');
    await this.c.k.requireModule('crime.economy', 'a tisztázás');   // a már elindított tisztázások kikapcsolt modulnál is lezárulnak
    const key = `launder:${ch.id}:${d.idempotencyKey}`;
    return this.c.tx(async (t) => {
      await this.c.k.lock(t, key);
      const prev = await t.selectFrom('laundering_jobs').select(['public_id', 'ready_at', 'fee']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, id: prev.public_id, readyAt: prev.ready_at, fee: prev.fee };
      let feePct = await this.c.int('laundering_fee_pct'), cap = BigInt(await this.c.int('laundering_daily_cap'));
      let grp: any = null;
      if (d.group) {
        grp = await this.c.requireGroupPerm(t, ch.id, d.group, 'LAUNDER');
        const cs = (await t.selectFrom('crime_org_contacts').select('contact_code').where('group_id', '=', grp.group_id).execute()).map((x: any) => x.contact_code);
        if (cs.includes('DR_SZURKE')) feePct = Math.max(0, feePct - 5);
        if (cs.includes('ROZI_NENI')) cap *= 2n;
      }
      const today = BigInt((await sql<any>`SELECT COALESCE(sum(amount),0)::text s FROM laundering_jobs WHERE character_id = ${ch.id} AND created_at >= date_trunc('day', now()) AND status <> 'CANCELLED'`.execute(t)).rows[0].s);
      this.c.assert(today + amt <= cap, 'DAILY_CAP', `A mai tisztázási keret ${cap} NFt (eddig ${today}).`, 'conflict');
      const dirty = await this.c.dirtyAccount(t, ch.id);
      this.c.assert(BigInt(dirty.balance) >= amt, 'INSUFFICIENT_FUNDS', 'Nincs ennyi tisztázatlan pénzed.');
      const fee = (amt * BigInt(feePct)) / 100n;
      const pid = await this.c.nextId('TISZ', t);
      const hold = await this.c.post(t, { idempotencyKey: `${key}:hold`, type: 'LAUNDERING', reason: `Tisztázás indítása (absztrakt) – ${pid}`, actorUserId: u.id, actorCharacterId: ch.id, metadata: { job: pid, fee: fee.toString() },
        lines: [{ accountId: dirty.id, amount: -amt }, { accountId: (await this.c.treasury(t)).id, amount: amt }] });
      const ready = new Date(Date.now() + (await this.c.int('laundering_delay_min')) * 60000);
      await t.insertInto('laundering_jobs').values({ public_id: pid, group_id: grp?.group_id || null, character_id: ch.id, amount: amt.toString(), fee: fee.toString(), ready_at: ready, hold_entry_id: hold.id, idempotency_key: key }).execute();
      return { ok: true, replayed: false, id: pid, readyAt: ready, fee: fee.toString(), net: (amt - fee).toString() };
    });
  }
  /** CORE 7.2: a karakterenkénti keret és a referenciabér számítása (tulajdonosi nézet) */
  async capsView() {
    const c = await this.c.charCaps(); const r = c.reference;
    return { mode: c.mode, daily: c.daily.toString(), weekly: c.weekly.toString(), highRiskWeekly: c.highWeekly.toString(), highRiskMinRisk: await this.c.int('crime_highrisk_min_risk'), highRiskFactorPct: await this.c.int('crime_highrisk_weekly_factor_pct'),
      skilled: { percentile: r.skilledPercentile, hourly: r.skilledHourly.toString(), netHourly: r.skilledNetHourly.toString() }, factorPct: await this.c.int('crime_char_cap_factor_pct'), weeklyDays: await this.c.int('crime_char_weekly_days'),
      globalDaily: String(await this.c.int('crime_daily_payout_cap')), globalWeekly: String(await this.c.int('crime_weekly_payout_cap')),
      reference: { hourly: r.hourly.toString(), hours: Number(r.hours), incomeTaxBps: Number(r.incomeTaxBps), employeeContribBps: Number(r.employeeContribBps), grossDaily: r.grossDaily.toString(), netDaily: r.netDaily.toString(), source: r.source } };
  }
  // ---------- CORE 7.2: absztrakt, fiktív pénzügyi minijáték a tisztázáshoz (Interaction Engine) ----------
  /** a feladvány a tisztázási tétel saját magjából (azonosító) származik – a kliens csak a megoldás nélküli részt kapja */
  private financePuzzle(job: any) {
    const type = this.c.rand(job.id, 'mg:type') < 0.5 ? 'EGYEZTETES' : 'ARFOLYAM';
    return this.c.puzzle(job.id, 'mg', type, 1 + Math.floor(this.c.rand(job.id, 'mg:d') * 3));
  }
  async minigameStart(u: AuthUser, d: { characterId: string; job: string; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    const r = await this.ix.start({ userId: u.id, role: u.role, charId: ch.id, code: 'PENZUGYI_MINIJATEK', target: { job: String(d.job).toUpperCase() }, key: `launder-mg:${d.idempotencyKey}`, source: 'WEB' } as any);
    const j = await this.db.selectFrom('laundering_jobs').selectAll().where('public_id', '=', String(d.job).toUpperCase()).executeTakeFirstOrThrow();
    return { interaction: r, puzzle: this.financePuzzle(j).pub };
  }
  async minigameSubmit(u: AuthUser, d: { characterId: string; interactionId: string; answer: any }) {
    const ch = await this.c.myChar(u, d.characterId);
    await this.db.updateTable('interaction_runs').set({ target: sql`target || ${JSON.stringify({ answer: d.answer ?? null })}::jsonb` })
      .where('public_id', '=', String(d.interactionId).toUpperCase()).where('character_id', '=', ch.id).where('status', '=', 'STARTED').execute();
    return this.ix.complete({ userId: u.id, role: u.role, charId: ch.id, runId: d.interactionId });
  }
  minigameHandler() {
    const load = async (t: any, ctx: any, lock = false) => {
      let q = t.selectFrom('laundering_jobs').selectAll().where('public_id', '=', String(ctx.target.job || '').toUpperCase()); if (lock) q = q.forUpdate();
      const j = await q.executeTakeFirst();
      if (!j) throw notFound('JOB_NOT_FOUND', 'Nincs ilyen tisztázás.');
      this.c.assert(j.character_id === ctx.characterId, 'NOT_OWNER', 'Ez nem a te tisztázásod.', 'forbidden');
      this.c.assert(j.status === 'PENDING', 'NOT_PENDING', 'A tisztázás már lezárult.', 'conflict');
      this.c.assert(!j.minigame_status, 'ALREADY_PLAYED', 'Ehhez a tisztázáshoz már volt minijáték.', 'conflict');
      return j;
    };
    return {
      validate: async (ctx: any) => { await this.c.k.requireModule('crime.economy', 'a pénzügyi minijáték'); await load(this.db, ctx); },
      complete: async (ctx: any) => this.c.tx(async (t) => {
        const j = await load(t, ctx, true);
        const pz = this.financePuzzle(j); const ok = this.c.checkFinance(pz, ctx.target.answer);
        if (ok) {
          const cut = (BigInt(j.fee) * BigInt(await this.c.int('laundering_minigame_fee_cut_pct'))) / 100n;
          await t.updateTable('laundering_jobs').set({ minigame_status: 'SUCCESS', minigame_type: pz.pub.type, fee: (BigInt(j.fee) - cut).toString() }).where('id', '=', j.id).execute();
          return { success: true, type: pz.pub.type, feeBefore: String(j.fee), fee: (BigInt(j.fee) - cut).toString() };
        }
        const delay = await this.c.int('laundering_minigame_fail_delay_min');
        const ready = new Date(new Date(j.ready_at).getTime() + delay * 60000);
        await t.updateTable('laundering_jobs').set({ minigame_status: 'FAILED', minigame_type: pz.pub.type, ready_at: ready }).where('id', '=', j.id).execute();
        return { success: false, type: pz.pub.type, readyAt: ready };
      }),
    };
  }
  async launderComplete(jobPid: string) {
    return this.c.tx(async (t) => {
      const j = await t.selectFrom('laundering_jobs').selectAll().where('public_id', '=', jobPid).forUpdate().executeTakeFirst();
      if (!j || j.status !== 'PENDING' || new Date(j.ready_at) > new Date()) return null;
      const net = BigInt(j.amount) - BigInt(j.fee);
      const e = await this.c.post(t, { idempotencyKey: `launder-done:${j.id}`, type: 'LAUNDERING', reason: `Tisztázás lezárása (absztrakt) – ${j.public_id}`, actorUserId: null, actorCharacterId: j.character_id, metadata: { job: j.public_id },
        lines: [{ accountId: (await this.c.treasury(t)).id, amount: -net }, { accountId: (await this.c.k.account(t, j.character_id, 'CHECKING')).id, amount: net }] });
      await t.updateTable('laundering_jobs').set({ status: 'DONE', done_entry_id: e.id }).where('id', '=', j.id).execute();
      return { done: j.public_id, net: net.toString() };
    });
  }
  async launderMine(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    for (const j of await this.db.selectFrom('laundering_jobs').select('public_id').where('character_id', '=', ch.id).where('status', '=', 'PENDING').where('ready_at', '<=', new Date()).execute()) await this.launderComplete(j.public_id);
    const dirty = await this.db.selectFrom('ledger_accounts').select(['balance']).where('owner_type', '=', 'CHARACTER').where('owner_id', '=', ch.id).where('kind', '=', 'DIRTY_CASH').executeTakeFirst();
    return { dirtyBalance: dirty?.balance || '0', jobs: await this.db.selectFrom('laundering_jobs').select(['public_id', 'amount', 'fee', 'status', 'ready_at', 'created_at', 'minigame_status']).where('character_id', '=', ch.id).orderBy('id', 'desc').limit(30).execute() };
  }
  async launderTick() { let n = 0; for (const j of await this.db.selectFrom('laundering_jobs').select('public_id').where('status', '=', 'PENDING').where('ready_at', '<=', new Date()).limit(200).execute()) if (await this.launderComplete(j.public_id)) n++; return { laundered: n }; }

  // ---------- rendőrségi / bírósági elkobzás ----------
  async confiscate(u: AuthUser, d: { characterId: string; target: string; caseId: string; reason: string; amount?: string; items?: boolean }) {
    const { c: officer, m } = await this.c.k.state.ic(u, d.characterId, 'police.evidence', { type: 'POLICE', duty: true });
    this.c.assert(d.reason && d.reason.trim().length >= 10, 'REASON_REQUIRED', 'Az elkobzás indoklása kötelező (min. 10 karakter).');
    return this.c.tx(async (t) => {
      const pc = await t.selectFrom('police_cases').select(['id', 'public_id', 'institution_id']).where('public_id', '=', String(d.caseId).toUpperCase()).executeTakeFirst();
      this.c.assert(pc && pc.institution_id === m.institution_id, 'CASE_NOT_FOUND', 'Nincs ilyen eset az intézményednél.', 'notFound');
      const target = await this.c.k.activeChar(d.target, t);
      const suspect = await t.selectFrom('case_participants').select('id').where('case_id', '=', pc.id).where('character_id', '=', target.id).where('role', '=', 'SUSPECT').executeTakeFirst();
      this.c.assert(suspect, 'NOT_SUSPECT', 'Elkobzás csak az eset gyanúsítottjánál lehetséges.', 'forbidden');
      const dirty = await this.c.dirtyAccount(t, target.id);
      const amt = d.amount ? BigInt(d.amount) : BigInt(dirty.balance);
      this.c.assert(amt >= 0n && amt <= BigInt(dirty.balance), 'BAD_AMOUNT', 'Legfeljebb a tisztázatlan egyenleg kobozható el.');
      let entry: any = null;
      if (amt > 0n) entry = await this.c.post(t, { idempotencyKey: `confiscate:${pc.id}:${target.id}:${Date.now()}`, type: 'CONFISCATION', reason: `Elkobzás – ${pc.public_id}`, actorUserId: u.id, actorCharacterId: officer.id, metadata: { case: pc.public_id, reason: d.reason },
        lines: [{ accountId: dirty.id, amount: -amt }, { accountId: (await this.c.treasury(t)).id, amount: amt }] });
      let seized = 0;
      if (d.items) {
        const ev = await this.evidenceRoom(t), cc = await this.c.k.charContainer(t, target.id);
        const codes = (await t.selectFrom('blackmarket_items').select('item_code').execute()).map((x: any) => x.item_code);
        for (const i of await t.selectFrom('item_instances').selectAll().where('container_id', '=', cc.id).where('item_code', 'in', codes.length ? codes : ['-']).execute()) {
          await t.updateTable('item_instances').set({ container_id: ev }).where('id', '=', i.id).execute();
          await this.c.k.itemEvent(t, { key: `confiscate-item:${pc.id}:${i.id}`, kind: 'CONFISCATE', code: i.item_code, instanceId: i.id, from: cc.id, to: ev, qty: i.quantity, userId: u.id, charId: officer.id });
          seized++;
        }
      }
      await t.updateTable('laundering_jobs').set({ status: 'SEIZED' }).where('character_id', '=', target.id).where('status', '=', 'PENDING').execute();
      await t.insertInto('case_notes').values({ case_id: pc.id, author_character_id: officer.id, text: `Elkobzás: ${amt} NFt tisztázatlan pénz${seized ? `, ${seized} tételnyi fiktív illegális tárgy` : ''}. Indoklás: ${d.reason}` }).execute().catch(() => null);
      await this.c.log('crime.confiscate', u.id, 'character', target.public_id, { case: pc.public_id, amount: amt.toString(), items: seized, reason: d.reason }, t);
      return { ok: true, amount: amt.toString(), items: seized, entryId: entry?.id || null };
    });
  }

  // ---------- bűnözési eredménykimutatás ----------
  async report(u: AuthUser, cid: string, groupRef?: string) {
    const ch = await this.c.myChar(u, cid);
    let accIds: string[];
    if (groupRef) { const m = await this.c.requireGroupPerm(this.db, ch.id, groupRef, 'TREASURY'); accIds = (await this.db.selectFrom('ledger_accounts').select('id').where('owner_type', '=', 'CRIME_GROUP').where('owner_id', '=', m.group_id).execute()).map((x: any) => x.id); }
    else accIds = (await this.db.selectFrom('ledger_accounts').select('id').where('owner_type', '=', 'CHARACTER').where('owner_id', '=', ch.id).execute()).map((x: any) => x.id);
    if (!accIds.length) return { lines: [], totals: { income: '0', expense: '0', net: '0' } };
    const r = (await sql<any>`SELECT e.type, COALESCE(sum(p.amount) FILTER (WHERE p.amount > 0),0)::text AS income, COALESCE(-sum(p.amount) FILTER (WHERE p.amount < 0),0)::text AS expense, count(DISTINCT e.id)::int AS n
      FROM postings p JOIN journal_entries e ON e.id = p.entry_id WHERE p.account_id = ANY(${accIds}::uuid[]) AND e.type = ANY(${ILLEGAL_TYPES}::text[]) AND e.created_at > now() - interval '30 days' GROUP BY e.type ORDER BY e.type`.execute(this.db)).rows;
    const inc = r.reduce((s: bigint, x: any) => s + BigInt(x.income), 0n), exp = r.reduce((s: bigint, x: any) => s + BigInt(x.expense), 0n);
    return { periodDays: 30, lines: r, totals: { income: inc.toString(), expense: exp.toString(), net: (inc - exp).toString() } };
  }
  /** tulajdonos: az illegális NFt-mozgások teljes auditja (indoklással) */
  async ownerAudit(u: AuthUser, reason: string) {
    if (!reason || reason.trim().length < 10) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).');
    const sum = (await sql<any>`SELECT e.type, count(*)::int AS n, COALESCE(sum((SELECT sum(p.amount) FROM postings p WHERE p.entry_id = e.id AND p.amount > 0)),0)::text AS volume
      FROM journal_entries e WHERE e.type = ANY(${ILLEGAL_TYPES}::text[]) AND e.created_at > now() - interval '30 days' GROUP BY e.type ORDER BY e.type`.execute(this.db)).rows;
    const dirty = (await sql<any>`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts WHERE kind = 'DIRTY_CASH'`.execute(this.db)).rows[0].s;
    const recent = (await sql<any>`SELECT e.created_at, e.type, e.reason, e.metadata FROM journal_entries e WHERE e.type = ANY(${ILLEGAL_TYPES}::text[]) ORDER BY e.seq DESC LIMIT 100`.execute(this.db)).rows;
    await this.c.log('crime.economy.owner_audit', u.id, 'ledger', 'illegal', { reason: reason.trim() });
    return { byType: sum, dirtyMoneyInCirculation: dirty, recent };
  }
}
void forbidden;
