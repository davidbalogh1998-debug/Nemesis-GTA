import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { randomUUID } from 'crypto';
import { WfCore, Src, bad, conflict, forbidden, notFound } from './wf.core';
import { JobEngine } from './engine.service';
import { LogisticsService } from '../biz/logistics.service';
import { AuthUser } from '../common/auth.decorators';

/**
 * NEMESIS TRANSPORT & LOGISTICS – kamion (a CORE 3.1 logisztikára), taxi, busz, futár, autómentő.
 * A fizikai útvonal, távolság, rakodás és érkezés KIZÁRÓLAG a játékadapter eseményéből (teszten Mock) igazolható;
 * a kliens nem adhat meg távolságot, időt vagy sérülést.
 */
@Injectable()
export class TransportService {
  constructor(private c: WfCore, private e: JobEngine, private logi: LogisticsService) {
    e.hooks.KAMIONSOFOR = (t, task, to, src, data) => this.truckHook(t, task, to, src, data);
    e.hooks.TAXIS = (t, task, to, src, data) => this.taxiHook(t, task, to, src, data);
    e.hooks.BUSZSOFOR = (t, task, to, src, data) => this.busHook(t, task, to, src, data);
    e.hooks.FUTAR = (t, task, to, src, data) => this.courierHook(t, task, to, src, data);
    e.hooks.AUTOMENTO = (t, task, to, src, data) => this.towHook(t, task, to, src, data);
  }
  get db() { return this.c.db; }

  // =================== KAMION: fuvarbörze a meglévő szállítmányokra ===================
  /** fuvarbörze: nyitott fuvarfeladatok (elfogadott céges szállítmányok + NPC-fuvarok) */
  async freightBoard() {
    return { items: (await sql<any>`SELECT x.public_id AS task, x.state, x.order_ref, x.payload, x.deadline_at, b.name AS carrier, s.public_id AS shipment, s.waybill_no, s.weight_g::text, s.fee::text,
        fs.name AS from_site, ts.name AS to_site FROM wf_tasks x LEFT JOIN businesses b ON b.id = x.business_id
        LEFT JOIN shipments s ON x.order_ref = 'SHIP:' || s.public_id LEFT JOIN business_sites fs ON fs.id = s.from_site_id LEFT JOIN business_sites ts ON ts.id = s.to_site_id
        WHERE x.profession_code = 'KAMIONSOFOR' AND x.state = 'OPEN' ORDER BY x.created_at DESC LIMIT 100`.execute(this.db)).rows };
  }
  /** a fuvarozó cég vezetője a már elvállalt szállítmányhoz sofőrfeladatot ír ki (a sofőrök a börzén veszik fel) */
  async dispatchShipment(u: AuthUser, shipmentRef: string, d: { characterId: string }) {
    return this.c.tx(async (t) => {
      const s = await this.logi.lockShip(t, shipmentRef);
      if (!s.carrier_business_id || s.status !== 'ACCEPTED') throw conflict('BAD_STATE', 'Csak elvállalt, még fel nem rakodott szállítmányhoz írható ki fuvar.');
      await this.c.manager(u, d.characterId, s.carrier_business_id, ['CEO', 'MANAGER', 'OPERATIONS'], t);
      const p = await this.c.prof('KAMIONSOFOR', t); await this.c.gate(p, 'a fuvarkiírás');
      const task = await this.e.create(t, { prof: 'KAMIONSOFOR', kind: 'FUVAR', businessId: s.carrier_business_id, orderRef: `SHIP:${s.public_id}`, open: true, units: 1,
        payload: { shipment: s.public_id, waybill: s.waybill_no, weightG: Number(s.weight_g) }, deadlineAt: s.deadline_at, key: `freight:${s.id}:${s.version || 0}:${Date.now() >> 16}` });
      await t.updateTable('shipments').set({ load_state: 'NONE' }).where('id', '=', s.id).execute();
      return { ok: true, task: task.public_id };
    });
  }
  private async truckHook(t: any, task: any, to: string, src: Src, data: any) {
    const ref = String(task.order_ref || '');
    if (ref.startsWith('NPC:')) return this.npcFreight(t, task, to, data);
    if (!ref.startsWith('SHIP:')) return;
    const s = await this.logi.lockShip(t, ref.slice(5));
    if (to === 'LOADING') await t.updateTable('shipments').set({ load_state: 'LOADING' }).where('id', '=', s.id).execute();
    if (to === 'LOADED') await this.logi.pickupTx(t, s, task.assignee_character_id, (task.payload || {}).vehicleId || null, null, src);
    if (to === 'UNLOADING') await t.updateTable('shipments').set({ load_state: 'UNLOADING' }).where('id', '=', s.id).execute();
    if (to === 'DELIVERED') {
      const dmg = Math.max(0, Math.min(100, Math.round(Number(data?.damagePct || 0))));
      if (data?.damagePct !== undefined && !['GAME_BRIDGE', 'MOCK_ADAPTER'].includes(src)) throw forbidden('ADAPTER_REQUIRED', 'A rakománysérülést csak a játékadapter jelentheti.');
      await this.logi.deliverTx(t, s, dmg, null, src);
      await t.updateTable('wf_tasks').set({ quality: 100 - dmg }).where('id', '=', task.id).execute();
    }
    if (to === 'CANCELLED' || to === 'FAILED') {   // megszakított fuvar: a felrakodás előtti szállítmány újra kiírható
      if (s.status === 'ACCEPTED') await t.updateTable('shipments').set({ load_state: 'NONE' }).where('id', '=', s.id).execute();
    }
  }
  /** NPC-fuvar: virtuális rakomány két állami raktár között – a díj a keresleti letétből, a sérüléssel arányosan */
  private async npcFreight(t: any, task: any, to: string, data: any) {
    if (to === 'DELIVERED') await t.updateTable('wf_tasks').set({ quality: 100 - Math.max(0, Math.min(100, Math.round(Number(data?.damagePct || 0)))) }).where('id', '=', task.id).execute();
    if (to === 'VERIFIED' && WfHooks.npcSettle) { const q = (await t.selectFrom('wf_tasks').select('quality').where('id', '=', task.id).executeTakeFirst())?.quality ?? 100; await WfHooks.npcSettle(t, task.order_ref.slice(4), task.business_id, q); }
    if ((to === 'CANCELLED' || to === 'FAILED') && WfHooks.npcRelease) await WfHooks.npcRelease(t, task.order_ref.slice(4), 'A fuvar meghiúsult.');
  }

  // =================== TAXI ===================
  async taxiAvailability(u: AuthUser, d: { characterId: string; status: 'AVAILABLE' | 'OFFLINE' }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('TAXIS'); await this.c.gate(p, 'a taxis elérhetőség');
    const ct = await this.c.requireContract(ch.id, p); const sh = await this.c.requireShift(ct);
    await sql`INSERT INTO wf_availability(character_id, profession_code, status, shift_id) VALUES (${ch.id}, 'TAXIS', ${d.status === 'AVAILABLE' ? 'AVAILABLE' : 'OFFLINE'}, ${sh?.id || null})
      ON CONFLICT (character_id, profession_code) DO UPDATE SET status = EXCLUDED.status, shift_id = EXCLUDED.shift_id, updated_at = now()`.execute(this.db);
    return { ok: true };
  }
  /** IC telefonos / webes rendelés; a rendszer a leghosszabb ideje szabad, műszakban lévő sofőrhöz rendeli */
  async taxiRequest(u: AuthUser, d: { characterId: string; from: string; to: string; company?: string; via?: 'PHONE' | 'WEB' }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('TAXIS'); await this.c.gate(p, 'a taxirendelés');
    this.c.assert(d.from && d.to && String(d.from).trim().length >= 3 && String(d.to).trim().length >= 3, 'ADDRESS_REQUIRED', 'Add meg az indulási és az érkezési címet.');
    return this.c.tx(async (t) => {
      const company = d.company ? await this.c.business(d.company, t) : null;
      const id = await this.c.nextId('TX', t);
      try {
        await t.insertInto('taxi_rides').values({ public_id: id, company_business_id: company?.id || null, customer_character_id: ch.id, status: 'REQUESTED', requested_via: d.via === 'PHONE' ? 'PHONE' : 'WEB',
          from_text: String(d.from).slice(0, 120), to_text: String(d.to).slice(0, 120) }).execute();
      } catch (e: any) { if (e?.code === '23505') throw conflict('RIDE_OPEN', 'Már van folyamatban lévő taxirendelésed.'); throw e; }
      const match = await this.matchTaxi(t, id, company?.id || null, ch.id);
      return { ok: true, ride: id, status: match ? 'ASSIGNED' : 'REQUESTED', driver: match?.driver || null };
    });
  }
  async npcTaxi(t: any, npcOrderId: string, businessId: string, fare: bigint) {
    const id = await this.c.nextId('TX', t);
    await t.insertInto('taxi_rides').values({ public_id: id, company_business_id: businessId, npc_order_id: npcOrderId, status: 'REQUESTED', requested_via: 'NPC_TEST', from_text: 'NPC-utas (teszt)', to_text: 'NPC-cél (teszt)', fare: fare.toString() }).execute();
    await this.matchTaxi(t, id, businessId, null);
    return id;
  }
  private async matchTaxi(t: any, rideId: string, companyId: string | null, customerId: string | null) {
    const ride = await t.selectFrom('taxi_rides').selectAll().where('public_id', '=', rideId).forUpdate().executeTakeFirstOrThrow();
    const cand = (await sql<any>`SELECT a.character_id, e.id AS contract_id, e.business_id FROM wf_availability a
      JOIN employment_contracts e ON e.character_id = a.character_id AND e.status = 'ACTIVE' AND (e.profession_code = 'TAXIS' OR e.job_code = 'TAXIS')
      JOIN work_shifts s ON s.contract_id = e.id AND s.status = 'ACTIVE' AND s.ended_at IS NULL
      WHERE a.profession_code = 'TAXIS' AND a.status = 'AVAILABLE' ${companyId ? sql`AND e.business_id = ${companyId}` : sql``}
        ${customerId ? sql`AND a.character_id <> ${customerId} AND (SELECT user_id FROM characters WHERE id = a.character_id) <> (SELECT user_id FROM characters WHERE id = ${customerId})` : sql``}
      ORDER BY a.updated_at LIMIT 1 FOR UPDATE OF a SKIP LOCKED`.execute(t)).rows[0];
    const task = await this.e.create(t, { prof: 'TAXIS', kind: 'FUVAR', businessId: cand?.business_id || companyId, contractId: cand?.contract_id || null, assignee: cand?.character_id || null,
      customer: customerId, orderRef: `TAXI:${rideId}`, payload: { from: ride.from_text, to: ride.to_text }, key: `taxi:${ride.id}`, open: !cand });
    if (!cand) return null;
    await t.updateTable('taxi_rides').set({ status: 'ASSIGNED', driver_character_id: cand.character_id, company_business_id: cand.business_id, updated_at: new Date() }).where('id', '=', ride.id).execute();
    await t.updateTable('wf_availability').set({ status: 'BUSY', updated_at: new Date() }).where('character_id', '=', cand.character_id).where('profession_code', '=', 'TAXIS').execute();
    await this.c.notify(cand.character_id, `Új fuvar: ${ride.from_text} → ${ride.to_text}`, `Fuvar: ${rideId} · feladat: ${task.public_id}`, '#telefon');
    return { driver: cand.character_id, task: task.public_id };
  }
  async taxiCancel(u: AuthUser, rideRef: string, d: { characterId: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const r = await t.selectFrom('taxi_rides').selectAll().where('public_id', '=', String(rideRef).toUpperCase()).forUpdate().executeTakeFirst();
      if (!r || r.customer_character_id !== ch.id) throw notFound('RIDE_NOT_FOUND', 'Nincs ilyen rendelésed.');
      if (!['REQUESTED', 'ASSIGNED'].includes(r.status)) throw conflict('TOO_LATE', 'Utasfelvétel után a fuvar nem mondható le.');
      await t.updateTable('taxi_rides').set({ status: 'CANCELLED', updated_at: new Date() }).where('id', '=', r.id).execute();
      const task = await t.selectFrom('wf_tasks').selectAll().where('order_ref', '=', `TAXI:${r.public_id}`).forUpdate().executeTakeFirst();
      if (task && !task.completed_at && !['CANCELLED', 'FAILED', 'VERIFIED'].includes(task.state)) await this.e.fail(t, task, 'Az utas lemondta.', 'WEB', ch.id, 'CANCELLED');
      if (r.driver_character_id) await t.updateTable('wf_availability').set({ status: 'AVAILABLE', updated_at: new Date() }).where('character_id', '=', r.driver_character_id).where('profession_code', '=', 'TAXIS').execute();
      return { ok: true };
    });
  }
  async fare(distanceM: number, durationS: number) {
    const base = BigInt(await this.c.int('wf_taxi_base')), km = BigInt(await this.c.int('wf_taxi_per_km')), mn = BigInt(await this.c.int('wf_taxi_per_min')), max = BigInt(await this.c.int('wf_taxi_max_fare'));
    const f = base + (km * BigInt(Math.max(0, Math.round(distanceM)))) / 1000n + (mn * BigInt(Math.max(0, Math.round(durationS)))) / 60n;
    return f > max ? max : f;
  }
  private async taxiHook(t: any, task: any, to: string, src: Src, data: any) {
    const id = String(task.order_ref || '').replace('TAXI:', '');
    const r = await t.selectFrom('taxi_rides').selectAll().where('public_id', '=', id).forUpdate().executeTakeFirst(); if (!r) return;
    if (to === 'ASSIGNED' && data?.claimed) await t.updateTable('taxi_rides').set({ status: 'ASSIGNED', driver_character_id: task.assignee_character_id, company_business_id: task.business_id, updated_at: new Date() }).where('id', '=', r.id).execute();
    if (to === 'PICKED_UP') await t.updateTable('taxi_rides').set({ status: 'PICKED_UP', meter_started_at: new Date(), updated_at: new Date() }).where('id', '=', r.id).execute();
    if (to === 'COMPLETED') {
      // a viteldíj az adapter által jelentett távolságból és időből – a kliens nem adhatja meg
      const dist = Math.max(0, Math.min(200000, Math.round(Number(data?.distanceM || 0)))), dur = Math.max(0, Math.min(7200, Math.round(Number(data?.durationS || 0))));
      const fare = r.npc_order_id ? BigInt(r.fare || 0) : await this.fare(dist, dur);
      await t.updateTable('taxi_rides').set({ status: 'COMPLETED', meter_stopped_at: new Date(), distance_m: dist, duration_s: dur, fare: fare.toString(), updated_at: new Date() }).where('id', '=', r.id).execute();
      await t.updateTable('wf_tasks').set({ value: fare.toString() }).where('id', '=', task.id).execute();
      if (r.customer_character_id) {
        try {
          const e = await this.c.payBusiness(t, { charId: r.customer_character_id, businessId: r.company_business_id, amount: fare, key: `taxi-fare:${r.id}`, type: 'SERVICE_FEE', reason: `Taxi viteldíj – ${r.public_id} (${(dist / 1000).toFixed(1)} km)` });
          await t.updateTable('taxi_rides').set({ status: 'PAID', entry_id: e?.id || null }).where('id', '=', r.id).execute();
        } catch (err: any) {
          if (err?.response?.code !== 'INSUFFICIENT_FUNDS') throw err;
          if (WfHooks.invoice) await WfHooks.invoice(t, { businessId: r.company_business_id, customerChar: r.customer_character_id, subject: `Taxi viteldíj – ${r.public_id}`, net: fare, ref: `TAXI:${r.public_id}` });
        }
      }
      if (r.driver_character_id) await t.updateTable('wf_availability').set({ status: 'AVAILABLE', updated_at: new Date() }).where('character_id', '=', r.driver_character_id).where('profession_code', '=', 'TAXIS').execute();
    }
    if (to === 'VERIFIED' && r.npc_order_id && WfHooks.npcSettle) await WfHooks.npcSettle(t, r.npc_order_id, r.company_business_id, 100);
  }
  async myRides(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    return { items: (await sql<any>`SELECT r.public_id, r.status, r.from_text, r.to_text, r.distance_m, r.duration_s, r.fare::text, r.created_at, b.name AS company, x.public_id AS task,
        (SELECT score FROM wf_ratings w WHERE w.task_id = x.id) AS rating
      FROM taxi_rides r LEFT JOIN businesses b ON b.id = r.company_business_id LEFT JOIN wf_tasks x ON x.order_ref = 'TAXI:' || r.public_id
      WHERE r.customer_character_id = ${ch.id} OR r.driver_character_id = ${ch.id} ORDER BY r.created_at DESC LIMIT 30`.execute(this.db)).rows };
  }

  // =================== BUSZ ===================
  async busLines() {
    return { items: (await sql<any>`SELECT l.code, l.name, l.stops, l.ticket_price::text, l.departures, COALESCE(b.name, i.name) AS operator FROM bus_lines l LEFT JOIN businesses b ON b.id = l.operator_business_id LEFT JOIN institutions i ON i.id = l.institution_id WHERE l.active ORDER BY l.code`.execute(this.db)).rows };
  }
  /** járat indítása: járműkiadás + feladat (a járat a menetrend egy indulása; egy indulás naponta egyszer) */
  async busStart(u: AuthUser, d: { characterId: string; line: string; departure: string; plate?: string }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('BUSZSOFOR'); await this.c.gate(p, 'a buszjárat');
    return this.c.tx(async (t) => {
      const l = await t.selectFrom('bus_lines').selectAll().where('code', '=', String(d.line)).where('active', '=', true).executeTakeFirst();
      if (!l) throw notFound('LINE_NOT_FOUND', 'Nincs ilyen járat.');
      if (!l.departures.includes(d.departure)) throw bad('NOT_IN_TIMETABLE', 'Ez az indulás nem szerepel a menetrendben.');
      const ct = await this.c.requireContract(ch.id, p, { businessId: l.operator_business_id, institutionId: l.institution_id }, t);
      await this.c.requireShift(ct, t); await this.c.requireLicenses(ch.id, p, t);
      let vehicleId: string | null = null;
      if (d.plate) { const v = await t.selectFrom('vehicles').select(['id', 'owner_business_id', 'owner_institution_id']).where('plate', '=', String(d.plate).toUpperCase()).executeTakeFirst();
        if (!v || (v.owner_business_id !== l.operator_business_id && v.owner_institution_id !== l.institution_id)) throw bad('NOT_FLEET', 'A jármű nem az üzemeltetőé.'); vehicleId = v.id; }
      const id = await this.c.nextId('BJ', t);
      try { await t.insertInto('bus_trips').values({ public_id: id, line_code: l.code, departure: d.departure, service_day: sql`CURRENT_DATE`, driver_character_id: ch.id, vehicle_id: vehicleId, status: 'VEHICLE_ISSUED' }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('TRIP_EXISTS', 'Ezt az indulást ma már elindították.'); throw e; }
      const task = await this.e.create(t, { prof: 'BUSZSOFOR', kind: 'JARAT', businessId: l.operator_business_id, institutionId: l.institution_id, contractId: ct.id, assignee: ch.id, orderRef: `BUS:${id}`, payload: { line: l.code, departure: d.departure }, key: `bus:${id}` });
      await t.updateTable('bus_trips').set({ task_id: task.id }).where('public_id', '=', id).execute();
      return { ok: true, trip: id, task: task.public_id };
    });
  }
  private async busHook(t: any, task: any, to: string, _src: Src, data: any) {
    const id = String(task.order_ref || '').replace('BUS:', '');
    if (to === 'IN_SERVICE') await t.updateTable('bus_trips').set({ status: 'IN_SERVICE' }).where('public_id', '=', id).execute();
    if (to === 'COMPLETED') {
      const trip = await t.selectFrom('bus_trips').selectAll().where('public_id', '=', id).forUpdate().executeTakeFirst();
      const l = await t.selectFrom('bus_lines').select('stops').where('code', '=', trip.line_code).executeTakeFirst();
      if ((trip.stops_served as any[]).length < (l.stops as any[]).length) throw conflict('STOPS_MISSING', `A járat nem érintette az összes megállót (${(trip.stops_served as any[]).length}/${(l.stops as any[]).length}).`);
      await t.updateTable('bus_trips').set({ status: 'COMPLETED' }).where('id', '=', trip.id).execute();
    }
    if (to === 'CANCELLED' || to === 'FAILED') await t.updateTable('bus_trips').set({ status: 'CANCELLED' }).where('public_id', '=', id).execute();
    void data;
  }
  /** Game Bridge: BUS_STOP {characterId, trip, stop, boarded} – megálló kiszolgálva, felszállók száma */
  async busStop(charId: string, pl: { trip: string; stop: string; boarded?: number }) {
    return this.c.tx(async (t) => {
      const trip = await t.selectFrom('bus_trips').selectAll().where('public_id', '=', String(pl.trip).toUpperCase()).forUpdate().executeTakeFirst();
      if (!trip || trip.driver_character_id !== charId) throw notFound('TRIP_NOT_FOUND', 'Nincs ilyen járat ennél a sofőrnél.');
      if (trip.status !== 'IN_SERVICE') throw conflict('NOT_IN_SERVICE', 'A járat nincs forgalomban.');
      const l = await t.selectFrom('bus_lines').select('stops').where('code', '=', trip.line_code).executeTakeFirst();
      const stops = (l.stops as any[]).map((s: any) => s.code); const served = trip.stops_served as string[];
      const expected = stops[served.length];
      if (pl.stop !== expected) throw conflict('WRONG_STOP', `A következő megálló: ${expected}.`);
      const boarded = Math.max(0, Math.min(120, Math.round(Number(pl.boarded || 0))));
      await t.updateTable('bus_trips').set({ stops_served: JSON.stringify([...served, pl.stop]), stop_index: served.length + 1, passengers: trip.passengers + boarded }).where('id', '=', trip.id).execute();
      return { ok: true, served: served.length + 1, of: stops.length };
    });
  }
  /** jegyvásárlás (főkönyvön az üzemeltetőnek) */
  async buyTicket(u: AuthUser, d: { characterId: string; line: string; payFrom?: 'CASH' | 'CHECKING'; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId); await this.c.gateId('wf.bus', 'a jegyvásárlás');
    this.c.assert(d.idempotencyKey, 'KEY_REQUIRED', 'idempotencyKey kötelező.');
    return this.c.tx(async (t) => {
      const l = await t.selectFrom('bus_lines').selectAll().where('code', '=', String(d.line)).executeTakeFirst(); if (!l) throw notFound('LINE_NOT_FOUND', 'Nincs ilyen járat.');
      const key = `bus-ticket:${ch.id}:${d.idempotencyKey}`;
      await this.c.lock(t, key);   // párhuzamos azonos kérés: a második megvárja az elsőt és visszajátszást kap (CORE 9.0 terheléses teszt lelete)
      const ex = await t.selectFrom('bus_tickets').select('public_id').where('entry_id', 'in', t.selectFrom('journal_entries').select('id').where('idempotency_key', '=', key)).executeTakeFirst(); if (ex) return { ok: true, replayed: true, ticket: ex.public_id };
      const acc = await this.c.charAcc(t, ch.id, d.payFrom); const price = BigInt(l.ticket_price);
      if (BigInt(acc.balance) < price) throw bad('INSUFFICIENT_FUNDS', 'Nincs elég pénzed a jegyre.');
      const to = l.operator_business_id ? await this.c.bizAccount(l.operator_business_id, t) : (await t.selectFrom('institutions').select('account_id').where('id', '=', l.institution_id).executeTakeFirstOrThrow()).account_id;
      const e = await this.c.post(t, { idempotencyKey: key, type: 'TICKET', reason: `Buszjegy – ${l.code}`, actorUserId: u.id, actorCharacterId: ch.id, lines: [{ accountId: acc.id, amount: -price }, { accountId: to, amount: price }] });
      const id = await this.c.nextId('BJT', t);
      await t.insertInto('bus_tickets').values({ public_id: id, line_code: l.code, character_id: ch.id, price: price.toString(), entry_id: e.id }).execute();
      return { ok: true, ticket: id };
    });
  }
  /** jegyérvényesítés a forgalomban lévő járaton (egyszer) */
  async validateTicket(u: AuthUser, d: { characterId: string; ticket: string; trip: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const tk = await t.selectFrom('bus_tickets').selectAll().where('public_id', '=', String(d.ticket).toUpperCase()).forUpdate().executeTakeFirst();
      if (!tk || tk.character_id !== ch.id) throw notFound('TICKET_NOT_FOUND', 'Nincs ilyen jegyed.');
      if (tk.validated_at) throw conflict('ALREADY_VALIDATED', 'A jegyet már érvényesítették.');
      const trip = await t.selectFrom('bus_trips').selectAll().where('public_id', '=', String(d.trip).toUpperCase()).forUpdate().executeTakeFirst();
      if (!trip || trip.status !== 'IN_SERVICE' || trip.line_code !== tk.line_code) throw conflict('BAD_TRIP', 'A jegy erre a járatra most nem érvényesíthető.');
      await t.updateTable('bus_tickets').set({ validated_at: new Date(), trip_id: trip.id }).where('id', '=', tk.id).execute();
      await t.updateTable('bus_trips').set({ tickets_sold: trip.tickets_sold + 1 }).where('id', '=', trip.id).execute();
      return { ok: true };
    });
  }

  // =================== FUTÁR ===================
  /** csomagfeladás: a tárgy (valódi példány) a csomagtárolóba kerül, a díj letétbe; címzett: NB-azonosító */
  async parcelSend(u: AuthUser, d: { characterId: string; company: string; recipient: string; instanceId: string; quantity?: number; address?: string; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('FUTAR'); await this.c.gate(p, 'a csomagfeladás');
    this.c.assert(d.idempotencyKey, 'KEY_REQUIRED', 'idempotencyKey kötelező.');
    return this.c.tx(async (t) => {
      const key = `parcel:${ch.id}:${d.idempotencyKey}`;
      await this.c.lock(t, key);
      if (await this.c.k.seenKey(t, key)) return { ok: true, replayed: true };
      const co = await this.c.business(d.company, t); const rc = await this.c.charRef(d.recipient, t);
      if (rc.id === ch.id) throw bad('SELF', 'Magadnak nem küldhetsz csomagot.');
      const inst = await this.c.k.ownInstance(t, ch.id, d.instanceId);
      const qty = Math.max(1, Math.min(inst.quantity, Number(d.quantity || inst.quantity)));
      const fee = BigInt(await this.c.int('wf_courier_base_fee'));
      const acc = await this.c.charAcc(t, ch.id); if (BigInt(acc.balance) < fee) throw bad('INSUFFICIENT_FUNDS', `A futárdíj ${fee} NFt.`);
      const id = await this.c.nextId('CS', t);
      const cont = await t.insertInto('containers').values({ kind: 'PARCEL', ref_id: randomUUID(), capacity_g: '100000000' } as any).returning('id').executeTakeFirstOrThrow();
      // a tárgy áthelyezése (nem másolat): részmennyiségnél a példány megosztása
      let movedId = inst.id;
      if (qty === inst.quantity) await t.updateTable('item_instances').set({ container_id: cont.id, updated_at: new Date() }).where('id', '=', inst.id).execute();
      else { await this.c.k.consumeQty(t, inst, qty); const r = await this.c.k.inventory.put(t, cont.id, inst.item_code, qty, inst.condition_pct, inst.metadata || {}); movedId = r.ids[0]; }
      await this.c.k.itemEvent(t, { key, kind: 'PARCEL_IN', code: inst.item_code, instanceId: inst.id, toInstanceId: movedId, from: inst.container_id, to: cont.id, qty, userId: u.id, charId: ch.id });
      const escrow = await this.c.sysAccount('ESCROW', t);
      const e = await this.c.post(t, { idempotencyKey: `${key}:fee`, type: 'SHIPPING_ESCROW', reason: `Futárdíj letétbe – ${id}`, actorUserId: u.id, actorCharacterId: ch.id, lines: [{ accountId: acc.id, amount: -fee }, { accountId: escrow.id, amount: fee }] });
      await t.insertInto('courier_parcels').values({ public_id: id, company_business_id: co.id, sender_character_id: ch.id, recipient_character_id: rc.id, address: String(d.address || 'A címzett lakcíme').slice(0, 200),
        item_instance_id: movedId, status: 'CREATED', fee: fee.toString(), entry_id: e.id }).execute();
      const task = await this.e.create(t, { prof: 'FUTAR', kind: 'KEZBESITES', businessId: co.id, customer: rc.id, orderRef: `PARCEL:${id}`, open: true, payload: { recipient: rc.public_id, address: d.address || null }, key: `parcel-task:${id}` });
      return { ok: true, parcel: id, task: task.public_id };
    });
  }
  async npcParcel(t: any, npcOrderId: string, businessId: string, fee: bigint) {
    const id = await this.c.nextId('CS', t);
    await t.insertInto('courier_parcels').values({ public_id: id, company_business_id: businessId, npc_order_id: npcOrderId, kind: 'BUSINESS', address: 'NPC céges címzett', status: 'CREATED', fee: fee.toString() }).execute();
    await this.e.create(t, { prof: 'FUTAR', kind: 'KEZBESITES', businessId, orderRef: `PARCEL:${id}`, open: true, payload: { npc: true }, key: `parcel-task:${id}` });
    return id;
  }
  private async courierHook(t: any, task: any, to: string, src: Src, data: any) {
    const id = String(task.order_ref || '').replace('PARCEL:', '');
    const pc = await t.selectFrom('courier_parcels').selectAll().where('public_id', '=', id).forUpdate().executeTakeFirst(); if (!pc) return;
    if (to === 'PICKED_UP') await t.updateTable('courier_parcels').set({ status: 'PICKED_UP', courier_character_id: task.assignee_character_id, updated_at: new Date() }).where('id', '=', pc.id).execute();
    if (to === 'IN_TRANSIT') await t.updateTable('courier_parcels').set({ status: 'IN_TRANSIT', updated_at: new Date() }).where('id', '=', pc.id).execute();
    if (to === 'DELIVERED' && pc.npc_order_id) {   // NPC-címzett: az adapter érkezése az igazolás
      await this.e.verify(t, { ...task, state: 'DELIVERED' }, src === 'GAME_BRIDGE' ? 'ADAPTER' : 'SERVER');
    }
    if (to === 'VERIFIED') {
      if (pc.item_instance_id && pc.recipient_character_id) {
        const inst = await t.selectFrom('item_instances').selectAll().where('id', '=', pc.item_instance_id).forUpdate().executeTakeFirst();
        if (inst) { const cont = await this.c.k.charContainer(t, pc.recipient_character_id);
          await t.updateTable('item_instances').set({ container_id: cont.id, updated_at: new Date() }).where('id', '=', inst.id).execute();
          await this.c.k.itemEvent(t, { key: `parcel-out:${pc.id}`, kind: 'PARCEL_OUT', code: inst.item_code, instanceId: inst.id, from: inst.container_id, to: cont.id, qty: inst.quantity, charId: pc.recipient_character_id }); }
      }
      if (pc.npc_order_id && WfHooks.npcSettle) await WfHooks.npcSettle(t, pc.npc_order_id, pc.company_business_id, 100);
      else {
        const escrow = await this.c.sysAccount('ESCROW', t);
        await this.c.post(t, { idempotencyKey: `parcel-pay:${pc.id}`, type: 'SHIPPING_PAYOUT', reason: `Futárdíj – kézbesítve ${pc.public_id}`, lines: [{ accountId: escrow.id, amount: -BigInt(pc.fee) }, { accountId: await this.c.bizAccount(pc.company_business_id, t), amount: BigInt(pc.fee) }] });
      }
      await t.updateTable('courier_parcels').set({ status: 'DELIVERED', proof: JSON.stringify({ by: data?.by || 'CUSTOMER', at: new Date().toISOString() }), updated_at: new Date() }).where('id', '=', pc.id).execute();
    }
    if (to === 'CANCELLED' || to === 'FAILED') {   // megszakított kézbesítés: a csomag újra kiírható (még a futárcégnél van)
      if (['PICKED_UP', 'IN_TRANSIT'].includes(pc.status) && pc.status !== 'RETURNED') {
        await t.updateTable('courier_parcels').set({ status: 'CREATED', courier_character_id: null, updated_at: new Date() }).where('id', '=', pc.id).execute();
        if (to === 'CANCELLED') await this.e.create(t, { prof: 'FUTAR', kind: 'KEZBESITES', businessId: pc.company_business_id, customer: pc.recipient_character_id, orderRef: `PARCEL:${pc.public_id}`, open: true, payload: { reissued: true }, key: `parcel-task:${pc.public_id}:${randomUUID().slice(0, 8)}` });
      }
    }
  }
  /** sikertelen kézbesítési kísérlet; a korlát elérésekor a csomag visszakerül a feladóhoz, a díj visszajár */
  async parcelFail(u: AuthUser, ref: string, d: { characterId: string; reason: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const pc = await t.selectFrom('courier_parcels').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
      if (!pc || pc.courier_character_id !== ch.id) throw notFound('PARCEL_NOT_FOUND', 'Nincs ilyen kézbesítésed.');
      if (pc.status !== 'IN_TRANSIT') throw conflict('BAD_STATE', 'Kísérlet csak a címen (úton lévő csomagnál) rögzíthető.');
      const max = await this.c.int('wf_courier_max_attempts'); const att = pc.attempts + 1;
      await t.updateTable('courier_parcels').set({ attempts: att, updated_at: new Date() }).where('id', '=', pc.id).execute();
      if (att < max) return { ok: true, attempts: att, of: max };
      const task = await t.selectFrom('wf_tasks').selectAll().where('order_ref', '=', `PARCEL:${pc.public_id}`).where('state', 'not in', ['VERIFIED', 'FAILED', 'CANCELLED']).forUpdate().executeTakeFirst();
      if (pc.item_instance_id && pc.sender_character_id) {
        const inst = await t.selectFrom('item_instances').selectAll().where('id', '=', pc.item_instance_id).forUpdate().executeTakeFirst();
        if (inst) { const cont = await this.c.k.charContainer(t, pc.sender_character_id); await t.updateTable('item_instances').set({ container_id: cont.id }).where('id', '=', inst.id).execute();
          await this.c.k.itemEvent(t, { key: `parcel-ret:${pc.id}`, kind: 'PARCEL_OUT', code: inst.item_code, instanceId: inst.id, from: inst.container_id, to: cont.id, qty: inst.quantity, charId: pc.sender_character_id }); }
        const escrow = await this.c.sysAccount('ESCROW', t);
        await this.c.post(t, { idempotencyKey: `parcel-refund:${pc.id}`, type: 'SHIPPING_REFUND', reason: `Futárdíj visszatérítése – sikertelen kézbesítés ${pc.public_id}`, lines: [{ accountId: escrow.id, amount: -BigInt(pc.fee) }, { accountId: (await this.c.charAcc(t, pc.sender_character_id)).id, amount: BigInt(pc.fee) }] });
      }
      await t.updateTable('courier_parcels').set({ status: 'RETURNED', proof: JSON.stringify({ failed: d.reason, attempts: att }) }).where('id', '=', pc.id).execute();
      if (task) { await t.updateTable('wf_tasks').set({ state: 'FAILED', state_at: new Date() }).where('id', '=', task.id).execute(); await this.e.event(t, task.id, task.state, 'FAILED', ch.id, 'WEB', { reason: d.reason }); }
      if (pc.npc_order_id && WfHooks.npcRelease) await WfHooks.npcRelease(t, pc.npc_order_id, 'Sikertelen kézbesítés');
      return { ok: true, returned: true };
    });
  }
  async myParcels(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    return { items: (await sql<any>`SELECT p.public_id, p.status, p.address, p.attempts, p.fee::text, p.created_at, b.name AS company, s.public_id AS sender, r.public_id AS recipient, x.public_id AS task, i.item_code
      FROM courier_parcels p LEFT JOIN businesses b ON b.id = p.company_business_id LEFT JOIN characters s ON s.id = p.sender_character_id LEFT JOIN characters r ON r.id = p.recipient_character_id
      LEFT JOIN item_instances i ON i.id = p.item_instance_id LEFT JOIN wf_tasks x ON x.order_ref = 'PARCEL:' || p.public_id AND x.state NOT IN ('CANCELLED')
      WHERE p.sender_character_id = ${ch.id} OR p.recipient_character_id = ${ch.id} OR p.courier_character_id = ${ch.id} ORDER BY p.created_at DESC LIMIT 30`.execute(this.db)).rows };
  }

  // =================== AUTÓMENTŐ ===================
  async towRequest(u: AuthUser, d: { characterId: string; plate: string; company: string; destination: 'SERVICE' | 'ADDRESS'; destinationText?: string; via?: 'PHONE' | 'WEB' }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('AUTOMENTO'); await this.c.gate(p, 'az autómentő-rendelés');
    return this.c.tx(async (t) => {
      const v = await t.selectFrom('vehicles').selectAll().where('plate', '=', String(d.plate).toUpperCase()).executeTakeFirst();
      if (!v || (v.owner_character_id !== ch.id && v.holder_character_id !== ch.id)) throw notFound('VEHICLE_NOT_FOUND', 'Csak saját (vagy általad használt) járműhöz kérhetsz mentést.');
      if (v.status !== 'ACTIVE') throw conflict('VEHICLE_NOT_ACTIVE', 'A jármű nem szállítható (lefoglalt vagy forgalomból kivont).');
      const co = await this.c.business(d.company, t); const id = await this.c.nextId('VONT', t);
      try { await t.insertInto('tow_requests').values({ public_id: id, kind: 'PHONE', company_business_id: co.id, requester_character_id: ch.id, vehicle_id: v.id, destination: d.destination === 'ADDRESS' ? 'ADDRESS' : 'SERVICE',
        destination_text: d.destinationText ? String(d.destinationText).slice(0, 200) : null, status: 'REQUESTED', fee: String(await this.c.int('wf_tow_base_fee')) }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('TOW_OPEN', 'Ehhez a járműhöz már van folyamatban lévő mentés.'); throw e; }
      const task = await this.e.create(t, { prof: 'AUTOMENTO', kind: 'VONTATAS', businessId: co.id, customer: ch.id, orderRef: `TOW:${id}`, open: true, payload: { plate: v.plate, destination: d.destination }, key: `tow:${id}` });
      return { ok: true, tow: id, task: task.public_id };
    });
  }
  /** rendőrségi elszállítás (CORE 8.0 lefoglalás → TrafficService.towHook): a legjobb hírnevű aktív mentőcégnek */
  async policeTow(t: any, o: { vehicleId: string; impoundPublicId: string; officerCharId: string }) {
    if (!(await this.c.k.moduleActive('wf.tow'))) return null;
    const co = (await sql<any>`SELECT DISTINCT b.id, b.reputation FROM businesses b JOIN employment_contracts e ON e.business_id = b.id AND e.status = 'ACTIVE' AND (e.profession_code = 'AUTOMENTO' OR e.job_code = 'AUTOMENTO')
      WHERE b.status = 'ACTIVE' ORDER BY b.reputation DESC LIMIT 1`.execute(t)).rows[0];
    if (!co) return null;
    const imp = await t.selectFrom('vehicle_impounds').select('id').where('public_id', '=', o.impoundPublicId).executeTakeFirst();
    const id = await this.c.nextId('VONT', t);
    await t.insertInto('tow_requests').values({ public_id: id, kind: 'POLICE', company_business_id: co.id, requester_character_id: o.officerCharId, vehicle_id: o.vehicleId, impound_id: imp?.id || null, destination: 'IMPOUND', status: 'REQUESTED', fee: String(await this.c.int('wf_tow_base_fee')) }).execute();
    await this.e.create(t, { prof: 'AUTOMENTO', kind: 'VONTATAS', businessId: co.id, orderRef: `TOW:${id}`, open: true, payload: { police: true, impound: o.impoundPublicId }, key: `tow:${id}` });
    return id;
  }
  private async towHook(t: any, task: any, to: string, _src: Src, _data: any) {
    const id = String(task.order_ref || '').replace('TOW:', '');
    const r = await t.selectFrom('tow_requests').selectAll().where('public_id', '=', id).forUpdate().executeTakeFirst(); if (!r) return;
    if (to === 'ASSIGNED') await t.updateTable('tow_requests').set({ status: 'ASSIGNED', driver_character_id: task.assignee_character_id, updated_at: new Date() }).where('id', '=', r.id).execute();
    if (to === 'HOOKED') await t.updateTable('tow_requests').set({ status: 'HOOKED', updated_at: new Date() }).where('id', '=', r.id).execute();
    if (to === 'DELIVERED') {
      const fee = BigInt(r.fee); let e: any = null;
      if (r.kind === 'POLICE') {   // a rendőrség költségvetéséből a mentőcégnek (a lefoglalási díjat a tulajdonos a kiváltáskor fizeti – CORE 8.0)
        const pol = await t.selectFrom('institutions').select('account_id').where('code', '=', 'RENDORSEG').executeTakeFirstOrThrow();
        e = await this.c.post(t, { idempotencyKey: `tow-pay:${r.id}`, type: 'SERVICE_FEE', reason: `Rendőrségi elszállítás díja – ${r.public_id}`, lines: [{ accountId: pol.account_id, amount: -fee }, { accountId: await this.c.bizAccount(r.company_business_id, t), amount: fee }] });
      } else if (r.npc_order_id) { /* NPC: a keresleti letétből (VERIFIED-nél) */ }
      else e = await this.c.payBusiness(t, { charId: r.requester_character_id, businessId: r.company_business_id, amount: fee, key: `tow-pay:${r.id}`, type: 'SERVICE_FEE', reason: `Autómentés díja – ${r.public_id}` }).catch(async (err: any) => {
        if (err?.response?.code !== 'INSUFFICIENT_FUNDS') throw err;
        if (WfHooks.invoice) await WfHooks.invoice(t, { businessId: r.company_business_id, customerChar: r.requester_character_id, subject: `Autómentés – ${r.public_id}`, net: fee, ref: `TOW:${r.public_id}` });
        return null;
      });
      await t.updateTable('tow_requests').set({ status: e ? 'PAID' : 'DELIVERED', entry_id: e?.id || null, updated_at: new Date() }).where('id', '=', r.id).execute();
    }
    if (to === 'VERIFIED' && r.npc_order_id && WfHooks.npcSettle) await WfHooks.npcSettle(t, r.npc_order_id, r.company_business_id, 100);
    if ((to === 'CANCELLED' || to === 'FAILED') && r.npc_order_id) { await t.updateTable('tow_requests').set({ status: 'CANCELLED', driver_character_id: null }).where('id', '=', r.id).execute(); if (WfHooks.npcRelease) await WfHooks.npcRelease(t, r.npc_order_id, 'Az NPC-vontatás meghiúsult.'); return; }
    if (to === 'CANCELLED' || to === 'FAILED') await t.updateTable('tow_requests').set({ status: 'REQUESTED', driver_character_id: null }).where('id', '=', r.id).execute();
  }
  async myTows(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    return { items: (await sql<any>`SELECT r.public_id, r.kind, r.status, r.destination, r.fee::text, r.created_at, v.plate, b.name AS company FROM tow_requests r JOIN vehicles v ON v.id = r.vehicle_id LEFT JOIN businesses b ON b.id = r.company_business_id
      WHERE r.requester_character_id = ${ch.id} OR r.driver_character_id = ${ch.id} ORDER BY r.created_at DESC LIMIT 30`.execute(this.db)).rows };
  }
}

/** keresztmodul-horgok (a DemandService és a Business2Service állítja be – körkörös függőség nélkül) */
export const WfHooks: {
  npcSettle?: (t: any, npcOrderId: string, businessId: string, qualityPct: number) => Promise<void>;
  npcRelease?: (t: any, npcOrderId: string, why: string) => Promise<void>;
  npcPart?: (t: any, npcOrderId: string, businessId: string, gross: bigint, vat: bigint, ref: string) => Promise<string>;
  npcFinish?: (t: any, npcOrderId: string) => Promise<void>;
  invoice?: (t: any, o: { businessId: string; customerChar?: string | null; customerBusiness?: string | null; subject: string; net: bigint; ref: string; npcOrderId?: string | null }) => Promise<string>;
} = {};
