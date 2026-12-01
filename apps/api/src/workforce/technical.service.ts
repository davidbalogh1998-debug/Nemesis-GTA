import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { WfCore, Src, bad, conflict, forbidden, notFound } from './wf.core';
import { JobEngine } from './engine.service';
import { WfHooks } from './transport.service';
import { AuthUser } from '../common/auth.decorators';

const TRADES = ['KOMUVES', 'FESTO', 'BURKOLO', 'VILLANYSZERELO', 'VIZSZERELO', 'ASZTALOS', 'KARBANTARTO'];
/** virtuális diagnosztika: absztrakt hibakódok a jármű állapotából (valós járműjavítási útmutató nélkül; a részletes járműfizika CORE 10.0) */
/** CORE 10.0: a Vehicle Engine 2.0 horgai (statikus, körkörös DI nélkül) – alkotóelem-alapú diagnózis és szerelési hatás */
export const AutoHooks: { diagnose?: (t: any, vehicleId: string, kind: string) => Promise<any>; done?: (t: any, order: any) => Promise<boolean> } = {};
const DIAG = [
  { max: 40, code: 'NMS-F201', text: 'Fékrendszer kopott (absztrakt)', part: 'AUTOALKATRESZ', qty: 2, labor: 60 },
  { max: 60, code: 'NMS-M310', text: 'Motorhiba-jelzés (absztrakt)', part: 'AUTOALKATRESZ', qty: 1, labor: 45 },
  { max: 80, code: 'NMS-K120', text: 'Karbantartás esedékes', part: 'AUTOALKATRESZ', qty: 1, labor: 30 },
  { max: 101, code: 'NMS-OK00', text: 'Átvizsgálás – hiba nem található', part: null, qty: 0, labor: 20 },
];

/**
 * NEMESIS TECHNICAL PROFESSIONS – autószerelő (szervizmegrendelés, diagnosztika, alkatrész, munkalap, árajánlat, jóváhagyás,
 * munkadíj, garancia, tuning) és építőipar (projekt, árajánlat, fázisok, anyaglista, alvállalkozó, teljesítésigazolás,
 * részszámlázás, átadás-átvétel). Az építés absztrakt feladat – a GTA VI térkép nem módosul.
 */
@Injectable()
export class TechnicalService {
  constructor(private c: WfCore, private e: JobEngine) {
    e.hooks.AUTOSZERELO = (t, task, to, src, data) => this.serviceHook(t, task, to, src, data);
    for (const tr of ['EPITOIPARI', ...TRADES]) e.hooks[tr] = (t, task, to, src, data) => this.phaseHook(t, task, to, src, data);
  }
  get db() { return this.c.db; }
  private async priceOk(item: string, unit: bigint, t: any) {
    const it = await t.selectFrom('item_catalog').select(['base_price', 'name']).where('code', '=', item).executeTakeFirst(); if (!it) throw notFound('ITEM_NOT_FOUND', `Ismeretlen tétel: ${item}`);
    const lo = (BigInt(it.base_price) * BigInt(await this.c.int('wf_price_min_pct'))) / 100n, hi = (BigInt(it.base_price) * BigInt(await this.c.int('wf_price_max_pct'))) / 100n;
    if (unit < lo || unit > hi) throw bad('PRICE_OUT_OF_RANGE', `${it.name}: az egységár ${lo}–${hi} NFt között lehet (szabad árazás a gazdasági szabályokon belül).`);
  }

  // =================== AUTÓSZERELŐ ===================
  async serviceRequest(u: AuthUser, d: { characterId: string; workshop: string; plate: string; complaint: string; kind?: string; via?: string; color?: string }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('AUTOSZERELO'); await this.c.gate(p, 'a szervizrendelés');
    this.c.assert(d.complaint && d.complaint.trim().length >= 5, 'TEXT_REQUIRED', 'Írd le a problémát (min. 5 karakter).');
    return this.c.tx(async (t) => {
      const v = await t.selectFrom('vehicles').selectAll().where('plate', '=', String(d.plate).toUpperCase()).executeTakeFirst();
      if (!v || (v.owner_character_id !== ch.id && v.holder_character_id !== ch.id)) throw notFound('VEHICLE_NOT_FOUND', 'Csak saját járműhöz kérhetsz szervizt.');
      const w = await this.c.business(d.workshop, t);
      const open = await t.selectFrom('service_orders').select('public_id').where('vehicle_id', '=', v.id).where('status', 'not in', ['PAID', 'CANCELLED', 'REJECTED']).executeTakeFirst();
      if (open) throw conflict('SERVICE_OPEN', `Ehhez a járműhöz már van nyitott munkalap (${open.public_id}).`);
      const kind = String(d.kind || 'REPAIR').toUpperCase();
      if (!['REPAIR', 'MAINTENANCE', 'TUNING', 'OLAJCSERE', 'GUMICSERE', 'FEKCSERE', 'MOTORJAVITAS', 'VALTOJAVITAS', 'KAROSSZERIA', 'FESTES', 'MOSAS', 'AKKUCSERE', 'TUNING_MOTOR', 'TUNING_FUTOMU', 'TUNING_OPTIKA', 'FELNI', 'BELSO'].includes(kind)) throw bad('BAD_KIND', 'Ismeretlen szervizmunka.');
      return this.newOrder(t, { workshopId: w.id, customer: ch.id, vehicleId: v.id, complaint: d.color ? `${d.complaint} [szín: ${String(d.color).slice(0, 30)}]` : d.complaint, kind, color: d.color });
    });
  }
  async newOrder(t: any, o: { workshopId: string; customer: string | null; vehicleId: string; complaint: string; kind: string; npcOrderId?: string | null; color?: string }) {
    const id = await this.c.nextId('SZM', t);
    await t.insertInto('service_orders').values({ public_id: id, workshop_business_id: o.workshopId, customer_character_id: o.customer, npc_order_id: o.npcOrderId || null, vehicle_id: o.vehicleId, kind: o.kind, status: 'REQUESTED', complaint: String(o.complaint).slice(0, 500), diagnosis: o.color ? JSON.stringify({ color: String(o.color).slice(0, 30) }) : null }).execute();
    const task = await this.e.create(t, { prof: 'AUTOSZERELO', kind: 'SZERVIZ', businessId: o.workshopId, customer: o.customer, orderRef: `SRV:${id}`, open: true, payload: { kind: o.kind }, key: `srv:${id}` });
    return { ok: true, order: id, task: task.public_id };
  }
  private async orderOf(t: any, task: any) { return t.selectFrom('service_orders').selectAll().where('public_id', '=', String(task.order_ref).replace('SRV:', '')).forUpdate().executeTakeFirst(); }
  private async serviceHook(t: any, task: any, to: string, _src: Src, data: any) {
    const o = await this.orderOf(t, task); if (!o) return;
    if (to === 'DIAGNOSED') {   // felvételkor: virtuális diagnosztika (eszköz: DIAGNOSZTIKAI_MUSZER a szerelőnél)
      const v = await t.selectFrom('vehicles').select(['condition_pct', 'plate']).where('id', '=', o.vehicle_id).executeTakeFirst();
      const dg = DIAG.find((x) => (v?.condition_pct ?? 100) < x.max)!;
      const warranty = await t.selectFrom('service_orders').select('public_id').where('vehicle_id', '=', o.vehicle_id).where('workshop_business_id', '=', o.workshop_business_id).where('status', '=', 'PAID').where('warranty_until', '>=', sql`CURRENT_DATE`).executeTakeFirst();
      const auto = AutoHooks.diagnose ? await AutoHooks.diagnose(t, o.vehicle_id, o.kind) : null;   // CORE 10.0: alkotóelem-alapú
      const diag = auto ? { ...auto, laborMinutes: dg.labor, warrantyOf: warranty?.public_id || null, color: (o.diagnosis as any)?.color || null }
        : { codes: [{ code: dg.code, text: dg.text }], conditionPct: v?.condition_pct, suggested: dg.part ? [{ item: dg.part, qty: dg.qty }] : [], laborMinutes: dg.labor, warrantyOf: warranty?.public_id || null };
      await t.updateTable('service_orders').set({ status: 'DIAGNOSED', mechanic_character_id: task.assignee_character_id, diagnosis: JSON.stringify(diag), updated_at: new Date() }).where('id', '=', o.id).execute();
    }
    if (to === 'QUOTED' && !data?.__quoted) throw bad('USE_QUOTE', 'Árajánlatot a „Árajánlat küldése” végponttal adj (tételekkel és munkadíjjal).');
    if (to === 'APPROVED' && !data?.__customer) throw forbidden('CUSTOMER_APPROVAL', 'Az árajánlatot csak az ügyfél hagyhatja jóvá.');
    if (to === 'IN_REPAIR') {   // alkatrész a műhely készletéből (valódi készletcsökkenés)
      for (const x of o.parts as any[]) {   // a műhely azon telephelyéről, ahol van elég készlet
        const site = (await sql<any>`SELECT s.id FROM business_sites s JOIN stock st ON st.site_id = s.id AND st.item_code = ${x.item} WHERE s.business_id = ${o.workshop_business_id} AND s.active AND st.quantity >= ${x.qty} ORDER BY st.quantity DESC LIMIT 1`.execute(t)).rows[0]
          || await t.selectFrom('business_sites').select('id').where('business_id', '=', o.workshop_business_id).where('active', '=', true).orderBy('created_at').executeTakeFirst();
        if (!site) throw conflict('NO_SITE', 'A műhelynek nincs telephelye.');
        await this.c.b.takeStock(t, site.id, x.item, BigInt(x.qty), { reason: 'WORK_CONSUME', ref: ['service', o.public_id] });
      }
      await t.updateTable('service_orders').set({ status: 'IN_REPAIR', updated_at: new Date() }).where('id', '=', o.id).execute();
    }
    if (to === 'DONE') {
      const handled = AutoHooks.done ? await AutoHooks.done(t, { ...o, mechanic_character_id: o.mechanic_character_id || task.assignee_character_id }) : false;   // CORE 10.0: alkatrész → alkotóelem
      if (!handled) await t.updateTable('vehicles').set({ condition_pct: o.kind === 'TUNING' ? sql`condition_pct` : 100 }).where('id', '=', o.vehicle_id).execute();
      await t.updateTable('service_orders').set({ status: 'DONE', done_at: new Date(), warranty_until: sql`CURRENT_DATE + ${await this.c.int('wf_warranty_days')}::int`, updated_at: new Date() }).where('id', '=', o.id).execute();
      await this.charge(t, o);
      if (!o.customer_character_id) await this.e.verify(t, { ...task, state: 'DONE' }, 'SERVER');
    }
    if (to === 'VERIFIED' && o.npc_order_id && WfHooks.npcSettle) await WfHooks.npcSettle(t, o.npc_order_id, o.workshop_business_id, 100);
    if (to === 'FAILED' || to === 'CANCELLED') await t.updateTable('service_orders').set({ status: data?.reason === 'REJECTED' ? 'REJECTED' : 'CANCELLED', updated_at: new Date() }).where('id', '=', o.id).execute();
  }
  private async charge(t: any, o: any) {
    const total = BigInt(o.total); if (total <= 0n || o.npc_order_id) return;
    try { const e = await this.c.payBusiness(t, { charId: o.customer_character_id, businessId: o.workshop_business_id, amount: total, key: `srv-pay:${o.id}`, type: 'SERVICE_FEE', reason: `Szervizszámla – ${o.public_id}` });
      await t.updateTable('service_orders').set({ status: 'PAID', entry_id: e?.id || null }).where('id', '=', o.id).execute(); }
    catch (err: any) { if (err?.response?.code !== 'INSUFFICIENT_FUNDS') throw err;
      if (WfHooks.invoice) await WfHooks.invoice(t, { businessId: o.workshop_business_id, customerChar: o.customer_character_id, subject: `Szervizszámla – ${o.public_id}`, net: total, ref: `SRV:${o.public_id}` }); }
  }
  /** árajánlat (munkalap): alkatrészek a műhely árlistájából (szabad ár a szabályokon belül) + munkadíj; garanciális javításnál 0 */
  async quote(u: AuthUser, taskRef: string, d: { characterId: string; parts: { item: string; qty: number; unitPrice: string }[]; laborMinutes: number; laborRate: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const task = await this.e.load(t, taskRef); if (task.assignee_character_id !== ch.id) throw forbidden('NOT_ASSIGNEE', 'Ez nem a te munkalapod.');
      const o = await this.orderOf(t, task); if (!o || o.status !== 'DIAGNOSED') throw conflict('BAD_STATE', 'Árajánlat diagnosztika után adható.');
      this.c.assert(Number.isInteger(d.laborMinutes) && d.laborMinutes >= 5 && d.laborMinutes <= 2880, 'BAD_LABOR', 'Munkaidő 5–2880 perc.');
      const rate = BigInt(d.laborRate || '0'); this.c.assert(rate >= BigInt(await this.c.int('wf_service_min_labor_rate')), 'BELOW_MIN_RATE', 'A munkadíj a minimum alatt van.');
      const parts = (d.parts || []).slice(0, 20).map((x) => ({ item: String(x.item).toUpperCase(), qty: Math.max(1, Math.min(50, Math.round(Number(x.qty)))), unitPrice: BigInt(x.unitPrice || '0') }));
      for (const x of parts) await this.priceOk(x.item, x.unitPrice, t);
      const warranty = !!(o.diagnosis as any)?.warrantyOf;
      const total = warranty ? 0n : parts.reduce((s, x) => s + x.unitPrice * BigInt(x.qty), 0n) + (rate * BigInt(d.laborMinutes)) / 60n;
      await t.updateTable('service_orders').set({ status: 'QUOTED', parts: JSON.stringify(parts.map((x) => ({ ...x, unitPrice: x.unitPrice.toString() }))), labor_minutes: d.laborMinutes, labor_rate: rate.toString(), total: total.toString(), updated_at: new Date() }).where('id', '=', o.id).execute();
      await this.e.advance(t, task, 'QUOTED', 'WEB', ch.id, { __quoted: true, total: total.toString() });
      if (!o.customer_character_id) { const nt = await this.e.load(t, task.id); await this.e.advance(t, nt, 'APPROVED', 'SYSTEM', null, { __customer: true, npc: true }); }
      if (o.customer_character_id) await this.c.notify(o.customer_character_id, `Árajánlat érkezett: ${o.public_id}`, `Összesen ${total} NFt${warranty ? ' (garanciális)' : ''}`, '#munka');
      // a javítás minimális szerverideje: munkaperc → másodperc (felső korláttal) – sietett / hamis teljesítés ellen
      const minDone = Math.min(d.laborMinutes, await this.c.int('wf_service_max_real_seconds'));
      await t.updateTable('wf_tasks').set({ value: total.toString(), payload: JSON.stringify({ ...(task.payload || {}), minSeconds: { DONE: minDone } }) }).where('id', '=', task.id).execute();
      return { ok: true, total: total.toString(), warranty };
    });
  }
  async approve(u: AuthUser, orderRef: string, d: { characterId: string; approve: boolean }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const o = await t.selectFrom('service_orders').selectAll().where('public_id', '=', String(orderRef).toUpperCase()).forUpdate().executeTakeFirst();
      if (!o || o.customer_character_id !== ch.id) throw notFound('ORDER_NOT_FOUND', 'Nincs ilyen munkalapod.');
      if (o.status !== 'QUOTED') throw conflict('BAD_STATE', 'Nincs jóváhagyásra váró árajánlat.');
      const task = await t.selectFrom('wf_tasks').selectAll().where('order_ref', '=', `SRV:${o.public_id}`).where('state', '=', 'QUOTED').forUpdate().executeTakeFirstOrThrow();
      if (!d.approve) { await this.e.fail(t, task, 'REJECTED', 'WEB', ch.id, 'CANCELLED'); return { ok: true, rejected: true }; }
      await t.updateTable('service_orders').set({ status: 'APPROVED', approved_at: new Date() }).where('id', '=', o.id).execute();
      await this.e.advance(t, task, 'APPROVED', 'WEB', ch.id, { __customer: true });
      return { ok: true };
    });
  }
  async serviceHistory(u: AuthUser, plate: string, cid: string) {
    const ch = await this.c.myChar(u, cid);
    const v = await this.db.selectFrom('vehicles').select(['id', 'owner_character_id', 'holder_character_id']).where('plate', '=', String(plate).toUpperCase()).executeTakeFirst();
    if (!v || (v.owner_character_id !== ch.id && v.holder_character_id !== ch.id)) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen járműved.');
    return { items: (await sql<any>`SELECT o.public_id, o.kind, o.status, o.complaint, o.diagnosis, o.parts, o.labor_minutes, o.total::text, o.done_at, o.warranty_until, b.name AS workshop FROM service_orders o JOIN businesses b ON b.id = o.workshop_business_id WHERE o.vehicle_id = ${v.id} ORDER BY o.created_at DESC`.execute(this.db)).rows };
  }
  async workshopOrders(u: AuthUser, bref: string, cid: string) {
    const ch = await this.c.myChar(u, cid); const b = await this.c.business(bref); if (!(await this.c.staffOf(ch.id, b.id))) throw forbidden('NOT_STAFF', 'Nem dolgozol ennél a cégnél.');
    return { items: (await sql<any>`SELECT o.public_id, o.kind, o.status, o.complaint, o.total::text, o.created_at, v.plate, x.public_id AS task, x.state FROM service_orders o JOIN vehicles v ON v.id = o.vehicle_id LEFT JOIN wf_tasks x ON x.order_ref = 'SRV:' || o.public_id AND x.state NOT IN ('CANCELLED') WHERE o.workshop_business_id = ${b.id} ORDER BY o.created_at DESC LIMIT 100`.execute(this.db)).rows };
  }

  // =================== ÉPÍTŐIPAR ===================
  async constructionQuote(u: AuthUser, d: { characterId: string; contractor: string; client: string; title: string; siteText: string; propertyId?: string;
    phases: { trade: string; name: string; materials?: { item: string; qty: number }[]; laborMinutes: number; price: string; subcontractor?: string }[]; validDays?: number }) {
    const p = await this.c.prof('EPITOIPARI'); await this.c.gate(p, 'az építőipari árajánlat');
    return this.c.tx(async (t) => {
      const { b } = await this.c.manager(u, d.characterId, d.contractor, ['CEO', 'MANAGER', 'SALES'], t);
      const client = await this.c.charRef(d.client, t);
      this.c.assert(d.phases?.length >= 1 && d.phases.length <= 20, 'BAD_PHASES', '1–20 munkafázis.');
      let total = 0n; const phases: any[] = [];
      for (const [i, ph] of d.phases.entries()) {
        const trade = String(ph.trade).toUpperCase(); this.c.assert(TRADES.includes(trade), 'BAD_TRADE', `Ismeretlen szakma: ${ph.trade}.`);
        const price = BigInt(ph.price || '0'); this.c.assert(price > 0n, 'BAD_PRICE', 'A fázis ára pozitív.');
        const labor = Math.round(Number(ph.laborMinutes)); this.c.assert(labor >= 1 && labor <= 2880, 'BAD_LABOR', 'Munkaidő 1–2880 perc.');
        const mats = (ph.materials || []).slice(0, 10).map((m) => ({ item: String(m.item).toUpperCase(), qty: Math.max(1, Math.min(10000, Math.round(Number(m.qty)))) }));
        for (const m of mats) if (!(await t.selectFrom('item_catalog').select('code').where('code', '=', m.item).executeTakeFirst())) throw notFound('ITEM_NOT_FOUND', `Ismeretlen anyag: ${m.item}`);
        const sub = ph.subcontractor ? await this.c.business(ph.subcontractor, t) : null;
        phases.push({ seq: i + 1, trade, name: String(ph.name || trade).slice(0, 80), materials: mats, labor, price, sub: sub?.id || null }); total += price;
      }
      const id = await this.c.nextId('EPI', t);
      const pr = await t.insertInto('construction_projects').values({ public_id: id, contractor_business_id: b.id, client_character_id: client.id, site_text: String(d.siteText).slice(0, 200), title: String(d.title).slice(0, 120),
        status: 'QUOTED', quote_total: total.toString(), property_id: null }).returning('id').executeTakeFirstOrThrow();
      for (const ph of phases) await t.insertInto('construction_phases').values({ project_id: pr.id, seq: ph.seq, trade: ph.trade, name: ph.name, materials: JSON.stringify(ph.materials), labor_minutes: ph.labor, price: ph.price.toString(), subcontractor_business_id: ph.sub }).execute();
      const qid = await this.c.nextId('AAJ', t);
      await t.insertInto('business_quotes').values({ public_id: qid, business_id: b.id, customer_character_id: client.id, subject: `Építési árajánlat – ${d.title}`.slice(0, 160),
        lines: JSON.stringify(phases.map((x) => ({ text: `${x.seq}. ${x.name} (${x.trade})`, amount: x.price.toString() }))), total: total.toString(), ref: `EPI:${id}`, valid_until: new Date(Date.now() + (d.validDays || 7) * 86400000), status: 'SENT' }).execute();
      await this.c.notify(client.id, `Építési árajánlat: ${d.title}`, `${total} NFt · ${phases.length} fázis`, '#munka');
      return { ok: true, project: id, quote: qid, total: total.toString() };
    });
  }
  async constructionAccept(u: AuthUser, ref: string, d: { characterId: string; accept: boolean }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const pr = await t.selectFrom('construction_projects').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
      if (!pr || pr.client_character_id !== ch.id) throw notFound('PROJECT_NOT_FOUND', 'Nincs ilyen ajánlatod.');
      if (pr.status !== 'QUOTED') throw conflict('BAD_STATE', 'Az ajánlat már el van bírálva.');
      await t.updateTable('construction_projects').set({ status: d.accept ? 'ACCEPTED' : 'REJECTED', updated_at: new Date() }).where('id', '=', pr.id).execute();
      await t.updateTable('business_quotes').set({ status: d.accept ? 'ACCEPTED' : 'REJECTED', decided_at: new Date() }).where('ref', '=', `EPI:${pr.public_id}`).execute();
      return { ok: true };
    });
  }
  /** anyagfoglalás (a kivitelező raktárából) → a fázis feladata kiírva a szakma dolgozóinak (vagy az alvállalkozónál) */
  async startPhase(u: AuthUser, ref: string, seq: number, d: { characterId: string; siteId: string }) {
    return this.c.tx(async (t) => {
      const pr = await t.selectFrom('construction_projects').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
      if (!pr) throw notFound('PROJECT_NOT_FOUND', 'Nincs ilyen projekt.');
      await this.c.manager(u, d.characterId, pr.contractor_business_id, ['CEO', 'MANAGER', 'OPERATIONS'], t);
      if (!['ACCEPTED', 'IN_PROGRESS'].includes(pr.status)) throw conflict('BAD_STATE', 'A projekt nincs elfogadva.');
      const ph = await t.selectFrom('construction_phases').selectAll().where('project_id', '=', pr.id).where('seq', '=', Number(seq)).forUpdate().executeTakeFirst();
      if (!ph || ph.status !== 'PLANNED') throw conflict('BAD_PHASE', 'A fázis nem indítható (már elindult vagy nem létezik).');
      const prev = await t.selectFrom('construction_phases').select('status').where('project_id', '=', pr.id).where('seq', '=', Number(seq) - 1).executeTakeFirst();
      if (prev && !['CERTIFIED', 'INVOICED'].includes(prev.status)) throw conflict('PREVIOUS_PHASE', 'Az előző fázis még nincs igazolva.');
      const site = await this.c.b.site(d.siteId, t); if (site.business_id !== pr.contractor_business_id) throw bad('NOT_OWN_SITE', 'Nem a kivitelező telephelye.');
      for (const m of ph.materials as any[]) await this.c.b.takeStock(t, site.id, m.item, BigInt(m.qty), { reason: 'WORK_CONSUME', ref: ['construction', `${pr.public_id}/${ph.seq}`] });
      const task = await this.e.create(t, { prof: ph.trade, kind: 'FAZIS', businessId: ph.subcontractor_business_id || pr.contractor_business_id, customer: pr.client_character_id, orderRef: `EPI:${pr.public_id}:${ph.seq}`, open: true,
        payload: { project: pr.public_id, phase: ph.seq, name: ph.name, laborMinutes: ph.labor_minutes }, value: BigInt(ph.price), key: `epi:${ph.id}` });
      await t.updateTable('construction_phases').set({ status: 'MATERIALS_RESERVED', task_id: task.id }).where('id', '=', ph.id).execute();
      await t.updateTable('construction_projects').set({ status: 'IN_PROGRESS', updated_at: new Date() }).where('id', '=', pr.id).execute();
      return { ok: true, task: task.public_id };
    });
  }
  private async phaseHook(t: any, task: any, to: string, _src: Src, _data: any) {
    const m = /^EPI:(EPI-[0-9]+):(\d+)$/.exec(String(task.order_ref || '')); if (!m) return;
    const pr = await t.selectFrom('construction_projects').selectAll().where('public_id', '=', m[1]).forUpdate().executeTakeFirst(); if (!pr) return;
    const ph = await t.selectFrom('construction_phases').selectAll().where('project_id', '=', pr.id).where('seq', '=', Number(m[2])).forUpdate().executeTakeFirst();
    if (to === 'IN_PROGRESS') await t.updateTable('construction_phases').set({ status: 'IN_PROGRESS' }).where('id', '=', ph.id).execute();
    if (to === 'COMPLETED') await t.updateTable('construction_phases').set({ status: 'COMPLETED' }).where('id', '=', ph.id).execute();
    if (to === 'VERIFIED') {   // teljesítésigazolás → részszámla a megrendelőnek (alvállalkozónál: az alvállalkozó számláz a kivitelezőnek)
      await t.updateTable('construction_phases').set({ status: 'CERTIFIED', certified_at: new Date() }).where('id', '=', ph.id).execute();
      if (WfHooks.invoice) {
        if (ph.subcontractor_business_id) await WfHooks.invoice(t, { businessId: ph.subcontractor_business_id, customerBusiness: pr.contractor_business_id, subject: `Alvállalkozói teljesítés – ${pr.public_id} / ${ph.seq}. ${ph.name}`, net: BigInt(ph.price), ref: `EPI:${pr.public_id}:${ph.seq}:SUB` });
        await WfHooks.invoice(t, { businessId: pr.contractor_business_id, customerChar: pr.client_character_id, npcOrderId: pr.npc_order_id, subject: `Részszámla – ${pr.title} / ${ph.seq}. ${ph.name}`, net: BigInt(ph.price), ref: `EPI:${pr.public_id}:${ph.seq}` });
        await t.updateTable('construction_phases').set({ status: 'INVOICED' }).where('id', '=', ph.id).execute();
        await t.updateTable('construction_projects').set({ invoiced_total: sql`invoiced_total + ${ph.price}::bigint` }).where('id', '=', pr.id).execute();
      }
      const left = await t.selectFrom('construction_phases').select('id').where('project_id', '=', pr.id).where('status', 'not in', ['CERTIFIED', 'INVOICED']).executeTakeFirst();
      if (!left) {
        if (pr.npc_order_id) {   // NPC-megrendelő: az átvétel automatikus, a keret maradéka visszakerül
          await t.updateTable('construction_projects').set({ status: 'CLOSED', handover_at: new Date(), handover_note: 'NPC-megrendelő – automatikus átvétel', updated_at: new Date() }).where('id', '=', pr.id).execute();
          if (WfHooks.npcFinish) await WfHooks.npcFinish(t, pr.npc_order_id);
        } else await t.updateTable('construction_projects').set({ status: 'HANDOVER', updated_at: new Date() }).where('id', '=', pr.id).execute();
      }
    }
    if (to === 'CANCELLED' || to === 'FAILED') {   // megszakított fázis: újra kiírható (az anyag már a projekté)
      await t.updateTable('construction_phases').set({ status: 'MATERIALS_RESERVED' }).where('id', '=', ph.id).execute();
      if (to === 'CANCELLED') { const nt = await this.e.create(t, { prof: ph.trade, kind: 'FAZIS', businessId: task.business_id, customer: pr.client_character_id, orderRef: task.order_ref, open: true, payload: task.payload, value: BigInt(ph.price), key: `epi:${ph.id}:${Date.now()}` });
        await t.updateTable('construction_phases').set({ task_id: nt.id }).where('id', '=', ph.id).execute(); }
    }
  }
  /** NPC-megrendelő (keresleti generátor) felújítási projektje: két fázis, a részszámlák a keresleti letétből fizetődnek */
  async npcProject(t: any, o: { businessId: string; npcOrderId: string; net: bigint; title: string }) {
    const id = await this.c.nextId('EPI', t); const half = o.net / 2n;
    const pr = await t.insertInto('construction_projects').values({ public_id: id, contractor_business_id: o.businessId, client_character_id: null, npc_order_id: o.npcOrderId, site_text: 'NPC megrendelő – lakásfelújítás', title: o.title.slice(0, 120),
      status: 'ACCEPTED', quote_total: (half * 2n).toString(), property_id: null }).returning('id').executeTakeFirstOrThrow();
    for (const [i, tr] of [['FESTO', 'Festés, mázolás'], ['BURKOLO', 'Burkolás']].entries())
      await t.insertInto('construction_phases').values({ project_id: pr.id, seq: i + 1, trade: tr[0], name: tr[1], materials: JSON.stringify([]), labor_minutes: 120, price: half.toString(), subcontractor_business_id: null }).execute();
    return id;
  }
  /** átadás-átvétel: a megrendelő aláírja (minden fázis igazolt) */
  async handover(u: AuthUser, ref: string, d: { characterId: string; note?: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const pr = await t.selectFrom('construction_projects').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
      if (!pr || pr.client_character_id !== ch.id) throw notFound('PROJECT_NOT_FOUND', 'Nincs ilyen projekted.');
      if (pr.status !== 'HANDOVER') throw conflict('NOT_READY', 'Még nem minden fázis igazolt.');
      await t.updateTable('construction_projects').set({ status: 'CLOSED', handover_at: new Date(), handover_note: d.note ? String(d.note).slice(0, 500) : null, updated_at: new Date() }).where('id', '=', pr.id).execute();
      return { ok: true };
    });
  }
  async projects(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    const rows = (await sql<any>`SELECT p.public_id, p.title, p.site_text, p.status, p.quote_total::text, p.invoiced_total::text, p.paid_total::text, p.created_at, b.name AS contractor, b.public_id AS contractor_id,
        (SELECT json_agg(json_build_object('seq', f.seq, 'trade', f.trade, 'name', f.name, 'status', f.status, 'price', f.price::text, 'task', x.public_id) ORDER BY f.seq) FROM construction_phases f LEFT JOIN wf_tasks x ON x.id = f.task_id WHERE f.project_id = p.id) AS phases
      FROM construction_projects p JOIN businesses b ON b.id = p.contractor_business_id
      WHERE p.client_character_id = ${ch.id} OR p.contractor_business_id IN (SELECT business_id FROM business_members WHERE character_id = ${ch.id} UNION SELECT business_id FROM business_positions WHERE character_id = ${ch.id})
      ORDER BY p.created_at DESC LIMIT 50`.execute(this.db)).rows;
    return { items: rows };
  }
}
