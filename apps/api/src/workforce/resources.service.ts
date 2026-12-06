import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { WfCore, Src, bad, conflict, forbidden, notFound } from './wf.core';
import { JobEngine } from './engine.service';
import { AuthUser } from '../common/auth.decorators';

const NODE_PROF: Record<string, string> = { FISHING: 'HALASZ', MINING: 'BANYASZ', FORESTRY: 'ERDESZ', WASTE: 'HULLADEKGYUJTO', RECYCLING: 'UJRAHASZNOSITO' };

/**
 * NEMESIS RESOURCE & PRODUCTION – mezőgazdaság (föld tulajdona / bérlete, vetés, ciklus, betakarítás, raktár), halászat, bányászat,
 * erdő, hulladékgyűjtés (véges, regenerálódó lelőhelyek), újrahasznosítás és gyári munka (a meglévő gyártásra).
 * Nincs végtelen nyersanyag: minden kitermelés a lelőhely készletéből, minden termény vetőmagból és földterületről; minden
 * folyamatnak kapacitása, költsége (főkönyvön a cégtől) és időigénye van.
 */
@Injectable()
export class ResourceService {
  constructor(private c: WfCore, private e: JobEngine) {
    e.hooks.MEZOGAZDASAGI = (t, task, to, src, data) => this.farmHook(t, task, to, src, data);
    for (const p of Object.values(NODE_PROF)) if (p !== 'UJRAHASZNOSITO') e.hooks[p] = (t, task, to, src, data) => this.extractHook(t, task, to, src, data);
    e.hooks.UJRAHASZNOSITO = (t, task, to, src, data) => this.processHook(t, task, to, src, data);
    e.hooks.GYARI = (t, task, to, src, data) => this.factoryHook(t, task, to, src, data);
  }
  get db() { return this.c.db; }

  // =================== FÖLDTERÜLET ===================
  async parcels() {
    return { items: (await sql<any>`SELECT p.public_id, p.name, p.area_ha::text, p.soil_quality, p.status, p.list_price::text, p.lease_price::text, p.lease_until, b.name AS owner, tb.name AS tenant,
        (SELECT row_to_json(x) FROM (SELECT c.public_id, c.crop_code, c.state, c.ready_at FROM crop_cycles c WHERE c.parcel_id = p.id AND c.state IN ('SOWN','GROWING','READY')) x) AS crop
      FROM land_parcels p LEFT JOIN businesses b ON b.id = p.owner_business_id LEFT JOIN businesses tb ON tb.id = p.tenant_business_id ORDER BY p.public_id`.execute(this.db)).rows };
  }
  private async parcel(t: any, ref: string) { const p = await t.selectFrom('land_parcels').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst(); if (!p) throw notFound('PARCEL_NOT_FOUND', 'Nincs ilyen földterület.'); return p; }
  async buyLand(u: AuthUser, ref: string, d: { characterId: string; business: string; idempotencyKey: string }) {
    await this.c.gateId('wf.agriculture', 'a földvásárlás');
    return this.c.tx(async (t) => {
      const { b } = await this.c.manager(u, d.characterId, d.business, ['CEO', 'MANAGER', 'FINANCE'], t);
      const p = await this.parcel(t, ref); if (p.status !== 'STATE') throw conflict('NOT_FOR_SALE', 'A földterület nem eladó.');
      const tre = await this.c.sysAccount('TREASURY', t); const price = BigInt(p.list_price);
      const e = await this.c.post(t, { idempotencyKey: `land-buy:${p.id}`, type: 'LAND_PURCHASE', reason: `Földvásárlás – ${p.name} (${p.public_id})`, actorUserId: u.id, lines: [{ accountId: b.account_id, amount: -price }, { accountId: tre.id, amount: price }] });
      await t.updateTable('land_parcels').set({ status: 'OWNED', owner_business_id: b.id, tenant_business_id: null }).where('id', '=', p.id).execute();
      await t.insertInto('business_assets').values({ public_id: await this.c.nextId('ESZ', t), business_id: b.id, kind: 'LAND', name: p.name, parcel_id: p.id, value: price.toString() }).execute();
      return { ok: true, entryId: e.id };
    });
  }
  /** bérlet: időszakos díj a kincstárnak; meghosszabbítható (idempotens időszakonként) */
  async leaseLand(u: AuthUser, ref: string, d: { characterId: string; business: string }) {
    await this.c.gateId('wf.agriculture', 'a földbérlet');
    return this.c.tx(async (t) => {
      const { b } = await this.c.manager(u, d.characterId, d.business, ['CEO', 'MANAGER', 'FINANCE'], t);
      const p = await this.parcel(t, ref);
      if (!(p.status === 'STATE' || (p.status === 'LEASED' && p.tenant_business_id === b.id))) throw conflict('NOT_AVAILABLE', 'A földterület nem bérelhető.');
      const days = await this.c.int('land_lease_days'); const from = p.status === 'LEASED' && p.lease_until && new Date(p.lease_until) > new Date() ? new Date(p.lease_until) : new Date();
      const until = new Date(from.getTime() + days * 86400000); const rent = BigInt(p.lease_price);
      const tre = await this.c.sysAccount('TREASURY', t);
      await this.c.post(t, { idempotencyKey: `land-lease:${p.id}:${b.id}:${until.toISOString().slice(0, 10)}`, type: 'LAND_LEASE', reason: `Földbérlet – ${p.name} (${days} nap)`, actorUserId: u.id, lines: [{ accountId: b.account_id, amount: -rent }, { accountId: tre.id, amount: rent }] });
      await t.updateTable('land_parcels').set({ status: 'LEASED', tenant_business_id: b.id, lease_rent: rent.toString(), lease_until: until.toISOString().slice(0, 10) }).where('id', '=', p.id).execute();
      return { ok: true, leaseUntil: until.toISOString().slice(0, 10) };
    });
  }
  private async user(p: any) { return p.status === 'OWNED' ? p.owner_business_id : p.status === 'LEASED' && p.lease_until && new Date(p.lease_until) >= new Date(new Date().toISOString().slice(0, 10)) ? p.tenant_business_id : null; }
  /** vetés: a vetőmag a cég raktárából (valódi készletcsökkenés) → vetési feladat a mezőgazdasági dolgozóknak */
  async sow(u: AuthUser, ref: string, d: { characterId: string; business: string; crop: string; siteId: string }) {
    const pf = await this.c.prof('MEZOGAZDASAGI'); await this.c.gate(pf, 'a vetés');
    return this.c.tx(async (t) => {
      const { b } = await this.c.manager(u, d.characterId, d.business, ['CEO', 'MANAGER', 'OPERATIONS'], t);
      const p = await this.parcel(t, ref); if ((await this.user(p)) !== b.id) throw forbidden('NOT_YOUR_LAND', 'A földterület nem a cég tulajdona / bérlete.');
      const cr = await t.selectFrom('crop_types').selectAll().where('code', '=', String(d.crop).toUpperCase()).where('active', '=', true).executeTakeFirst(); if (!cr) throw notFound('CROP_NOT_FOUND', 'Ismeretlen termény.');
      const active = await t.selectFrom('crop_cycles').select('id').where('parcel_id', '=', p.id).where('state', 'in', ['SOWN', 'GROWING', 'READY']).executeTakeFirst();
      if (active) throw conflict('PARCEL_BUSY', 'A területen már van termény.');
      const pending = await t.selectFrom('wf_tasks').select('public_id').where('order_ref', '=', `LAND:${p.public_id}`).where('state', 'not in', ['VERIFIED', 'FAILED', 'CANCELLED']).executeTakeFirst();
      if (pending) throw conflict('TASK_PENDING', `Már folyamatban van munka a területen (${pending.public_id}).`);
      const site = await this.c.b.site(d.siteId, t); if (site.business_id !== b.id) throw bad('NOT_OWN_SITE', 'Nem a cég telephelye.');
      const seed = BigInt(Math.ceil(Number(p.area_ha) * cr.seed_per_ha));
      await this.c.b.takeStock(t, site.id, cr.seed_item, seed, { reason: 'WORK_CONSUME', ref: ['parcel', p.public_id] });
      const task = await this.e.create(t, { prof: 'MEZOGAZDASAGI', kind: 'VETES', businessId: b.id, orderRef: `LAND:${p.public_id}`, open: true, payload: { parcel: p.public_id, crop: cr.code, site: site.id, seed: seed.toString() }, units: Math.ceil(Number(p.area_ha)), key: `sow:${p.id}:${Date.now()}` });
      return { ok: true, task: task.public_id, seedUsed: seed.toString() };
    });
  }
  async harvest(u: AuthUser, ref: string, d: { characterId: string; business: string; siteId: string }) {
    const pf = await this.c.prof('MEZOGAZDASAGI'); await this.c.gate(pf, 'a betakarítás');
    return this.c.tx(async (t) => {
      const { b } = await this.c.manager(u, d.characterId, d.business, ['CEO', 'MANAGER', 'OPERATIONS'], t);
      const p = await this.parcel(t, ref); if ((await this.user(p)) !== b.id) throw forbidden('NOT_YOUR_LAND', 'A földterület nem a cég tulajdona / bérlete.');
      const cy = await t.selectFrom('crop_cycles').selectAll().where('parcel_id', '=', p.id).where('state', 'in', ['SOWN', 'GROWING', 'READY']).forUpdate().executeTakeFirst();
      if (!cy) throw conflict('NO_CROP', 'Nincs termény a területen.');
      if (new Date(cy.ready_at) > new Date()) throw conflict('NOT_READY', `A termény még nem érett (érés: ${new Date(cy.ready_at).toISOString()}).`);
      const pending = await t.selectFrom('wf_tasks').select('public_id').where('order_ref', '=', `LAND:${p.public_id}`).where('state', 'not in', ['VERIFIED', 'FAILED', 'CANCELLED']).executeTakeFirst();
      if (pending) throw conflict('TASK_PENDING', `Már folyamatban van munka a területen (${pending.public_id}).`);
      const site = await this.c.b.site(d.siteId, t); if (site.business_id !== b.id) throw bad('NOT_OWN_SITE', 'Nem a cég telephelye.');
      await t.updateTable('crop_cycles').set({ state: 'READY', storage_site_id: site.id }).where('id', '=', cy.id).execute();
      const task = await this.e.create(t, { prof: 'MEZOGAZDASAGI', kind: 'ARATAS', businessId: b.id, orderRef: `LAND:${p.public_id}`, open: true, payload: { parcel: p.public_id, cycle: cy.public_id }, units: Math.ceil(Number(p.area_ha)), key: `harvest:${cy.id}` });
      await t.updateTable('crop_cycles').set({ task_id: task.id }).where('id', '=', cy.id).execute();
      return { ok: true, task: task.public_id };
    });
  }
  private async farmHook(t: any, task: any, to: string, _src: Src, _data: any) {
    const pl = task.payload || {};
    const p = pl.parcel ? await t.selectFrom('land_parcels').selectAll().where('public_id', '=', pl.parcel).forUpdate().executeTakeFirst() : null; if (!p) return;
    if (task.kind === 'VETES' && to === 'SOWN') {
      const cr = await t.selectFrom('crop_types').selectAll().where('code', '=', pl.crop).executeTakeFirstOrThrow();
      const speed = await this.c.int('production_speed_pct');
      const ready = new Date(Date.now() + Math.max(1, Math.round(cr.grow_hours * 60 * speed / 100)) * 60000);
      await t.insertInto('crop_cycles').values({ public_id: await this.c.nextId('VET', t), parcel_id: p.id, business_id: task.business_id, crop_code: cr.code, state: 'GROWING', ready_at: ready, task_id: task.id }).execute();
    }
    if (task.kind === 'VETES' && (to === 'CANCELLED' || to === 'FAILED')) {   // megszakított vetés: a vetőmag visszakerül a raktárba (nem vész el, nem duplikálódik)
      if (pl.site && pl.seed) { const cr = await t.selectFrom('crop_types').select('seed_item').where('code', '=', pl.crop).executeTakeFirst();
        await this.c.b.addStock(t, pl.site, cr.seed_item, BigInt(pl.seed), { reason: 'WORK_RETURN', ref: ['parcel', p.public_id], skipCapacity: true }); }
    }
    if (task.kind === 'ARATAS' && to === 'HARVESTED') {
      const cy = await t.selectFrom('crop_cycles').selectAll().where('public_id', '=', pl.cycle).forUpdate().executeTakeFirstOrThrow();
      if (cy.state !== 'READY') throw conflict('ALREADY_HARVESTED', 'A termény már be van takarítva.');
      const cr = await t.selectFrom('crop_types').selectAll().where('code', '=', cy.crop_code).executeTakeFirstOrThrow();
      const machine = cr.machine_class ? !!(await t.selectFrom('business_assets').select('id').where('business_id', '=', cy.business_id).where('kind', 'in', ['MACHINE', 'VEHICLE']).where('disposed_at', 'is', null).executeTakeFirst()) : true;
      const qty = Math.max(1, Math.floor(Number(p.area_ha) * cr.yield_per_ha * p.soil_quality / 100 * (machine ? 1 : 0.7)));
      await this.c.b.addStock(t, cy.storage_site_id, cr.output_item, BigInt(qty), { reason: 'WORK_OUTPUT', ref: ['crop', cy.public_id], quality: p.soil_quality });
      await t.updateTable('crop_cycles').set({ state: 'HARVESTED', harvested_at: new Date(), harvested_qty: qty }).where('id', '=', cy.id).execute();
      await t.updateTable('wf_tasks').set({ payload: JSON.stringify({ ...pl, harvested: qty, machine }) }).where('id', '=', task.id).execute();
    }
  }

  // =================== LELŐHELYEK (halászat, bányászat, erdő, hulladék) ===================
  async nodes() {
    await this.regen();
    return { items: (await sql<any>`SELECT code, kind, name, item_code, capacity, available, regen_per_day, per_task_max, operating_cost::text, required_tool FROM resource_nodes WHERE active ORDER BY kind, code`.execute(this.db)).rows };
  }
  /** napi regeneráció (idempotens: naponta egyszer) */
  /** CORE 10.1: a regeneráció globálisan is hangolható (`res_regen_factor_pct`), lelőhelyenként a `regen_per_day` */
  async regen() { const f = await this.c.int('res_regen_factor_pct');
    await sql`UPDATE resource_nodes SET available = LEAST(capacity, available + ((regen_per_day * ${f}) / 100) * GREATEST(0, CURRENT_DATE - last_regen)), last_regen = CURRENT_DATE WHERE last_regen < CURRENT_DATE`.execute(this.db); }
  async extract(u: AuthUser, d: { characterId: string; node: string; siteId: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const n = await t.selectFrom('resource_nodes').selectAll().where('code', '=', String(d.node).toUpperCase()).where('active', '=', true).executeTakeFirst(); if (!n) throw notFound('NODE_NOT_FOUND', 'Nincs ilyen lelőhely.');
      const p = await this.c.prof(NODE_PROF[n.kind], t); await this.c.gate(p, 'a kitermelés');
      const ct = await this.c.requireContract(ch.id, p, {}, t);
      await this.e.eligible(t, ch.id, p, { business_id: ct.business_id, institution_id: ct.institution_id });
      if (n.required_tool) { const has = await t.selectFrom('item_instances as i').innerJoin('containers as c', 'c.id', 'i.container_id').select('i.id').where('c.kind', '=', 'CHARACTER').where('c.ref_id', '=', ch.id).where('i.item_code', '=', n.required_tool).executeTakeFirst();
        if (!has) throw forbidden('TOOL_REQUIRED', `Szükséges munkaeszköz: ${n.required_tool}.`); }
      const site = await this.c.b.site(d.siteId, t); if (site.business_id !== ct.business_id) throw bad('NOT_OWN_SITE', 'A munkáltató telephelyére kell beszállítani.');
      // CORE 10.1 – keresletalapú termelés: ha a telephelyen már a beállított plafon felett áll ez a nyersanyag, előbb el kell adni
      const ceil = await this.c.int('res_stock_ceiling');
      if (ceil > 0) { const st = Number((await sql<any>`SELECT COALESCE(sum(quantity),0)::bigint q FROM stock WHERE site_id = ${site.id} AND item_code = ${n.item_code}`.execute(t)).rows[0].q);
        if (st >= ceil) throw conflict('STOCK_FULL', `A telephelyen ${st} ${n.item_code} áll eladatlanul (plafon: ${ceil}) – előbb értékesíteni kell (pl. NPC nyersanyag-felvásárlás).`); }
      const task = await this.e.create(t, { prof: p.code, kind: 'KITERMELES', businessId: ct.business_id, contractId: ct.id, assignee: ch.id, orderRef: `NODE:${n.code}`, payload: { node: n.code, site: site.id }, units: 0, key: null });
      return { ok: true, task: task.public_id, node: n.code, perTaskMax: n.per_task_max };
    });
  }
  private async extractHook(t: any, task: any, to: string, src: Src, data: any) {
    const pl = task.payload || {};
    if (to === 'EXTRACTED') {   // az adapter jelenti a mennyiséget; a lelőhely készletéből foglal (nem lehet több, mint ami van)
      await this.regen();
      const n = await t.selectFrom('resource_nodes').selectAll().where('code', '=', pl.node).forUpdate().executeTakeFirstOrThrow();
      // CORE 10.1 – változó kapacitás: a feladatonkénti hozam a lelőhely telítettségével csökken (min_yield_pct-ig), és nem lehet több, mint ami van
      // full_yield_fill_pct: e telítettség felett teljes hozam, alatta arányosan kevesebb (a kitermelés így a regenerációval egyensúlyba áll, nem merül ki)
      const fill = n.available / n.capacity, full = Math.max(1, n.full_yield_fill_pct ?? 40) / 100;
      const cap = Math.max(1, Math.floor(n.per_task_max * Math.min(1, fill / full)));
      const qty = Math.min(n.available, Math.max(1, Math.min(cap, Math.round(Number(data?.qty || 0)))));
      if (qty < 1) throw conflict('NODE_DEPLETED', `A lelőhely kimerült (elérhető: ${n.available}).`);
      const r = await t.updateTable('resource_nodes').set({ available: sql`available - ${qty}` }).where('code', '=', n.code).where('available', '>=', qty).executeTakeFirst();
      if (!Number(r.numUpdatedRows)) throw conflict('NODE_DEPLETED', `A lelőhely kimerült (elérhető: ${n.available}).`);
      await t.updateTable('wf_tasks').set({ units: qty, payload: JSON.stringify({ ...pl, qty, item: n.item_code, cost: n.operating_cost, ptm: n.per_task_max }) }).where('id', '=', task.id).execute();
    }
    if (to === 'STORED') {
      const cur = await t.selectFrom('wf_tasks').select('payload').where('id', '=', task.id).executeTakeFirstOrThrow(); const q = cur.payload;
      await this.c.b.addStock(t, q.site, q.item, BigInt(q.qty), { reason: 'WORK_OUTPUT', ref: ['task', task.public_id] });
      // CORE 10.1: az üzemköltség (üzemanyag, engedély) a kitermelt mennyiséggel arányos – teljes hozamnál a lelőhely `operating_cost`-ja, kisebb hozamnál arányosan kevesebb (felfelé kerekítve)
      const ptm = BigInt(q.ptm || q.qty || 1); const cost = q.cost ? (BigInt(q.cost) * BigInt(q.qty) + ptm - 1n) / ptm : 0n;
      if (cost > 0n) { const tre = await this.c.sysAccount('TREASURY', t);
        await this.c.post(t, { idempotencyKey: `res-cost:${task.id}`, type: 'RESOURCE_COST', reason: `Kitermelési költség (üzemanyag, engedély) – ${task.public_id}`, lines: [{ accountId: await this.c.bizAccount(task.business_id, t), amount: -cost }, { accountId: tre.id, amount: cost }] }); }
      await this.e.verify(t, { ...task, state: 'STORED' }, src === 'GAME_BRIDGE' ? 'ADAPTER' : 'SERVER');
    }
    if (to === 'CANCELLED' || to === 'FAILED') {   // kitermelt, de be nem szállított mennyiség visszakerül a lelőhelyre
      const cur = await t.selectFrom('wf_tasks').select('payload').where('id', '=', task.id).executeTakeFirst();
      if (cur?.payload?.qty) await t.updateTable('resource_nodes').set({ available: sql`LEAST(capacity, available + ${cur.payload.qty})` }).where('code', '=', pl.node).execute();
    }
  }

  // =================== ÚJRAHASZNOSÍTÁS ÉS GYÁR ===================
  /** újrahasznosítás: a dolgozó indítja; bemenet a telephelyről, energia a cégtől; kimenet a feldolgozási idő után */
  async recycle(u: AuthUser, d: { characterId: string; siteId: string; batches: number }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('UJRAHASZNOSITO'); await this.c.gate(p, 'az újrahasznosítás');
    this.c.assert(Number.isInteger(d.batches) && d.batches >= 1 && d.batches <= 20, 'BAD_BATCHES', '1–20 adag.');
    return this.c.tx(async (t) => {
      const ct = await this.c.requireContract(ch.id, p, {}, t); await this.e.eligible(t, ch.id, p, { business_id: ct.business_id });
      const r = await t.selectFrom('recipes').selectAll().where('code', '=', 'UJRAHASZNOSITAS').where('active', '=', true).executeTakeFirstOrThrow();
      const site = await this.c.b.site(d.siteId, t); if (site.business_id !== ct.business_id) throw bad('NOT_OWN_SITE', 'Nem a munkáltató telephelye.');
      for (const i of r.inputs as any[]) await this.c.b.takeStock(t, site.id, i.item, BigInt(i.qty * d.batches), { reason: 'WORK_CONSUME', ref: ['recycle', ch.public_id] });
      const cost = (BigInt(r.energy_kwh) * BigInt(await this.c.int('energy_price_kwh')) + BigInt(r.extra_cost)) * BigInt(d.batches);
      const task = await this.e.create(t, { prof: 'UJRAHASZNOSITO', kind: 'FELDOLGOZAS', businessId: ct.business_id, contractId: ct.id, assignee: ch.id, orderRef: `RECY:${site.id}`, units: r.output_qty * d.batches,
        payload: { site: site.id, out: r.output_item, qty: r.output_qty * d.batches, batches: d.batches, minSeconds: { PROCESSED: Math.min(600, 60 * d.batches) } }, key: null });
      if (cost > 0n) await this.c.post(t, { idempotencyKey: `recy-cost:${task.id}`, type: 'PRODUCTION', reason: `Újrahasznosítás energiaköltsége – ${task.public_id}`, lines: [{ accountId: await this.c.bizAccount(ct.business_id, t), amount: -cost }, { accountId: (await this.c.sysAccount('TREASURY', t)).id, amount: cost }] });
      return { ok: true, task: task.public_id };
    });
  }
  private async processHook(t: any, task: any, to: string, _src: Src, _data: any) {
    const pl = task.payload || {};
    if (to === 'PROCESSED') { await this.c.b.addStock(t, pl.site, pl.out, BigInt(pl.qty), { reason: 'WORK_OUTPUT', ref: ['task', task.public_id] }); await this.e.verify(t, { ...task, state: 'PROCESSED' }, 'SERVER'); }
    if (to === 'CANCELLED' || to === 'FAILED') {   // megszakítva: a bemenet visszakerül
      const r = await t.selectFrom('recipes').select('inputs').where('code', '=', 'UJRAHASZNOSITAS').executeTakeFirst();
      const batches = Number(pl.batches || 0);
      for (const i of (r?.inputs || []) as any[]) await this.c.b.addStock(t, pl.site, i.item, BigInt(i.qty * batches), { reason: 'WORK_RETURN', ref: ['task', task.public_id], skipCapacity: true });
    }
  }
  /** gyári munka: a dolgozó a futó gyártási megrendeléshez csatlakozik; teljesítés, ha a megrendelés elkészült (szerver igazolja) */
  async factoryJoin(u: AuthUser, d: { characterId: string; order: string }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('GYARI'); await this.c.gate(p, 'a gyári munka');
    return this.c.tx(async (t) => {
      const o = await t.selectFrom('production_orders').selectAll().where('public_id', '=', String(d.order).toUpperCase()).executeTakeFirst(); if (!o) throw notFound('ORDER_NOT_FOUND', 'Nincs ilyen gyártási megrendelés.');
      const ct = await this.c.requireContract(ch.id, p, { businessId: o.business_id }, t); await this.e.eligible(t, ch.id, p, { business_id: o.business_id });
      const dup = await t.selectFrom('wf_tasks').select('public_id').where('order_ref', '=', `PROD:${o.public_id}`).where('assignee_character_id', '=', ch.id).executeTakeFirst();
      if (dup) throw conflict('ALREADY_JOINED', 'Már dolgozol ezen a megrendelésen.');
      const task = await this.e.create(t, { prof: 'GYARI', kind: 'GYARTAS', businessId: o.business_id, contractId: ct.id, assignee: ch.id, orderRef: `PROD:${o.public_id}`, payload: { order: o.public_id }, key: `prod-job:${o.id}:${ch.id}` });
      return { ok: true, task: task.public_id };
    });
  }
  private async factoryHook(t: any, task: any, to: string, _src: Src, _data: any) {
    if (to !== 'COMPLETED') return;
    const o = await t.selectFrom('production_orders').select(['status']).where('public_id', '=', (task.payload || {}).order).executeTakeFirst();
    if (o?.status !== 'COMPLETED') throw conflict('ORDER_RUNNING', 'A gyártási megrendelés még fut – a műszakfeladat a gyártás végén zárható.');
    await this.e.verify(t, { ...task, state: 'COMPLETED' }, 'SERVER');
  }
}
