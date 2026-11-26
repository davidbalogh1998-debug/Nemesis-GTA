import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { sql } from 'kysely';
import { BizCore } from './core';
import { ProductionService } from './production.service';
import { LogisticsService } from './logistics.service';
import { BankService } from './bank.service';
import { JobsService } from './jobs.service';
import { GovService } from './gov.service';
import { StatsService } from './stats.service';
import { PropertiesService } from '../assets/properties.service';
import { config } from '../config/config';

type Handler = (payload: any, ev: any) => Promise<any>;

/**
 * NEMESIS World Time Engine – tartósan tárolt, idempotens ütemezett események.
 *  - Minden esemény egyedi kulccsal (idem_key UNIQUE) kerül a scheduled_events táblába; ugyanaz az esemény kétszer nem jöhet létre.
 *  - A feldolgozó FOR UPDATE SKIP LOCKED zárolással veszi fel az esedékes eseményeket (több API-példány esetén is egyszer fut).
 *  - Minden kezelő önmagában is idempotens (főkönyvi idempotencia-kulcs + állapotellenőrzés), így újraindítás vagy ismételt végrehajtás
 *    sem okozhat dupla fizetést, dupla adólevonást vagy dupla gyártást.
 *  - Az ismétlődő eseményeket (napi / heti / havi) a tervező hozza létre időszak-kulccsal.
 */
@Injectable()
export class TimeService implements OnApplicationBootstrap, OnModuleDestroy {
  private log = new Logger('WorldTime');
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  readonly handlers: Record<string, Handler>;
  /** Más modulok (pl. CORE 4.0 Állam) által regisztrált ismétlődő-esemény tervezők. */
  readonly planners: Array<(now: Date) => Promise<{ kind: string; run_at: Date; payload: any; idem_key: string }[]>> = [];
  constructor(private k: BizCore, prod: ProductionService, logi: LogisticsService, bank: BankService, jobs: JobsService, gov: GovService, stats: StatsService, props: PropertiesService) {
    const sys = { id: '00000000-0000-0000-0000-000000000000', role: 'OWNER', sid: '' } as any;
    this.handlers = {
      PRODUCTION_COMPLETE: (p) => prod.complete(p.orderId),
      SHIPMENT_DEADLINE: (p) => logi.cancel(null, p.shipmentId, {}, true),
      LOAN_INSTALLMENT: (p) => bank.collect(p.loanId, p.seq, null),
      PAYROLL_AUTO: async (p) => (await this.k.settings.int('auto_payroll_enabled')) ? jobs.autoPayrollAll(p.period) : { skipped: 'auto_payroll_enabled = 0' },
      BUSINESS_TAX: async (p) => (await this.chargesOk()) ? gov.businessTax(p.period, null) : { skipped: 'auto_charges_enabled = 0' },
      SITE_RENT: async (p) => (await this.chargesOk()) ? gov.siteRents(p.period) : { skipped: 'auto_charges_enabled = 0' },
      PROPERTY_TAX: async (p) => (await this.chargesOk()) ? props.runTax({ ...sys, id: null }, 'PROPERTY', p.period) : { skipped: 'auto_charges_enabled = 0' },
      VEHICLE_TAX: async (p) => (await this.chargesOk()) ? props.runTax({ ...sys, id: null }, 'VEHICLE', p.period) : { skipped: 'auto_charges_enabled = 0' },
      DYNAMIC_PRICING: (p) => prod.adjustPrices(p.day),
      STATS_SNAPSHOT: (p) => stats.snapshot(p.day),
      CONTRACT_EXPIRY: () => this.expireThings(),
    };
  }

  private async chargesOk() { return !!(await this.k.settings.int('auto_charges_enabled')); }

  onApplicationBootstrap() {
    if (!config.schedulerEnabled || config.env === 'test') return;
    // a cluster minden workerében fut, de a SKIP LOCKED miatt egy esemény csak egyszer dolgozódik fel
    this.timer = setInterval(() => this.tick().catch((e) => this.log.error(e.message)), config.schedulerIntervalMs);
    setTimeout(() => this.tick().catch(() => null), 3000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  /** Ütemező-állapot (pl. mikor kapcsolták be az automatikus terheléseket). */
  async state(key: string) { return (await this.k.db.selectFrom('scheduler_state').select('value').where('key', '=', key).executeTakeFirst())?.value || null; }
  async setState(key: string, value: string | null) {
    if (value === null) { await this.k.db.deleteFrom('scheduler_state').where('key', '=', key).execute(); return; }
    await this.k.db.insertInto('scheduler_state').values({ key, value }).onConflict((oc) => oc.column('key').doUpdateSet({ value, updated_at: new Date() })).execute();
  }

  /**
   * Ismétlődő események tervezése (időszak-kulccsal → idempotens).
   * Automatikus terhelés (adók, telephelydíj) csak akkor, ha a tulajdonos bekapcsolta (auto_charges_enabled = 1), és
   * csak olyan időszakra, amely a bekapcsolás UTÁN kezdődött – így első indításkor / bekapcsoláskor nincs visszamenőleges vagy
   * hónap közbeni váratlan levonás.
   */
  async plan(now = new Date()) {
    const day = now.toISOString().slice(0, 10), month = now.toISOString().slice(0, 7);
    const monthStart = new Date(`${month}-01T00:00:00Z`);
    const prevMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const prevMonth = prevMonthStart.toISOString().slice(0, 7);
    const endOfDay = new Date(`${day}T22:55:00Z`);
    const evs: { kind: string; run_at: Date; payload: any; idem_key: string }[] = [
      { kind: 'DYNAMIC_PRICING', run_at: endOfDay, payload: { day }, idem_key: `daily:pricing:${day}` },
      { kind: 'STATS_SNAPSHOT', run_at: endOfDay, payload: { day }, idem_key: `daily:stats:${day}` },
      { kind: 'CONTRACT_EXPIRY', run_at: new Date(`${day}T01:00:00Z`), payload: { day }, idem_key: `daily:expiry:${day}` },
    ];
    if (await this.k.settings.int('auto_payroll_enabled')) {
      const payDays = await this.k.settings.int('payroll_period_days');
      const payPeriod = `${now.getUTCFullYear()}-p${Math.floor(now.getTime() / (payDays * 86400000))}`;
      evs.push({ kind: 'PAYROLL_AUTO', run_at: now, payload: { period: payPeriod }, idem_key: `payroll:${payPeriod}` });
    }
    const chargesOn = !!(await this.k.settings.int('auto_charges_enabled'));
    let since = await this.state('auto_charges_since');
    if (chargesOn && !since) { since = now.toISOString(); await this.setState('auto_charges_since', since); }
    if (!chargesOn && since) { await this.setState('auto_charges_since', null); since = null; }
    if (chargesOn && since) {
      const sinceT = new Date(since).getTime();
      const runAt = new Date(`${month}-01T01:00:00Z`);
      if (monthStart.getTime() >= sinceT) {
        evs.push({ kind: 'SITE_RENT', run_at: runAt, payload: { period: month }, idem_key: `monthly:siterent:${month}` });
        evs.push({ kind: 'PROPERTY_TAX', run_at: runAt, payload: { period: month }, idem_key: `monthly:proptax:${month}` });
        evs.push({ kind: 'VEHICLE_TAX', run_at: runAt, payload: { period: month }, idem_key: `monthly:vehtax:${month}` });
      }
      if (prevMonthStart.getTime() >= sinceT) evs.push({ kind: 'BUSINESS_TAX', run_at: runAt, payload: { period: prevMonth }, idem_key: `monthly:biztax:${prevMonth}` });
    }
    for (const pl of this.planners) evs.push(...(await pl(now)));
    for (const e of evs) await this.k.db.insertInto('scheduled_events').values({ ...e, payload: JSON.stringify(e.payload) }).onConflict((oc) => oc.column('idem_key').doNothing()).execute();
    return { planned: evs.map((e) => e.idem_key), autoCharges: chargesOn, chargesSince: since };
  }

  /** Esedékes események feldolgozása. Visszaadja a feldolgozott események számát. */
  async tick(limit = 50, o: { plan?: boolean; kinds?: string[] } = {}) {
    if (this.running) return 0; this.running = true;
    try {
      if (o.plan !== false) await this.plan();
      // elakadt (összeomlott feldolgozás közben) események visszaállítása
      await sql`UPDATE scheduled_events SET status='PENDING', locked_at=NULL WHERE status='RUNNING' AND locked_at < now() - interval '5 minutes'`.execute(this.k.db);
      let n = 0;
      for (let i = 0; i < limit; i++) {
        const ev = await this.k.dbs.tx(async (t) => {
          const kinds = o.kinds?.length ? sql`AND kind IN (${sql.join(o.kinds)})` : sql``;
          const r = await sql<any>`SELECT * FROM scheduled_events WHERE status='PENDING' AND run_at <= now() ${kinds} ORDER BY run_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`.execute(t);
          const e = r.rows[0]; if (!e) return null;
          await t.updateTable('scheduled_events').set({ status: 'RUNNING', locked_at: new Date(), attempts: e.attempts + 1 }).where('id', '=', e.id).execute();
          return e;
        });
        if (!ev) break;
        await this.runOne(ev); n++;
      }
      return n;
    } finally { this.running = false; }
  }
  async runOne(ev: any) {
    const h = this.handlers[ev.kind];
    try {
      if (!h) throw new Error(`Ismeretlen eseménytípus: ${ev.kind}`);
      const result = await h(ev.payload || {}, ev);
      await this.k.db.updateTable('scheduled_events').set({ status: 'DONE', done_at: new Date(), result: JSON.stringify(result ?? {}, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)), last_error: null }).where('id', '=', ev.id).execute();
    } catch (e: any) {
      const msg = (e?.response?.message || e.message || String(e)).slice(0, 500);
      const final = ev.attempts >= 5;
      await this.k.db.updateTable('scheduled_events').set({ status: final ? 'FAILED' : 'PENDING', last_error: msg, locked_at: null, run_at: final ? ev.run_at : new Date(Date.now() + 60000 * ev.attempts) }).where('id', '=', ev.id).execute();
      this.log.warn(`Esemény hiba (${ev.kind} #${ev.id}): ${msg}`);
    }
  }
  /** Teszteléshez / tulajdonosi felületről: egy adott esemény azonnali (újra)futtatása – a kezelők idempotenciája miatt biztonságos. */
  async forceRun(id: number) {
    const ev = await this.k.db.selectFrom('scheduled_events').selectAll().where('id', '=', String(id)).executeTakeFirst();
    if (!ev) return { ok: false };
    await this.runOne({ ...ev, attempts: ev.attempts });
    return this.k.db.selectFrom('scheduled_events').selectAll().where('id', '=', String(id)).executeTakeFirst();
  }
  /** Lejáratok: engedélyek, biztosítások jelzése, bérletek lejárata (le nem fizetett bérlet 7 nap után megszűnik). */
  async expireThings() {
    const lic = await sql`UPDATE business_licenses SET status='EXPIRED' WHERE status='VALID' AND expires_at < CURRENT_DATE`.execute(this.k.db);
    const leases = await sql`UPDATE leases SET status='TERMINATED', ends_at=now() WHERE status='ACTIVE' AND paid_until < now() - interval '7 days'`.execute(this.k.db);
    return { licensesExpired: Number(lic.numAffectedRows || 0), leasesTerminated: Number(leases.numAffectedRows || 0) };
  }
  async list(status?: string) {
    let q = this.k.db.selectFrom('scheduled_events').selectAll().orderBy('id', 'desc').limit(200);
    if (status) q = q.where('status', '=', status);
    return { gameTime: this.k.gameTime(), enabled: config.schedulerEnabled, autoCharges: !!(await this.k.settings.int('auto_charges_enabled')), autoPayroll: !!(await this.k.settings.int('auto_payroll_enabled')), chargesSince: await this.state('auto_charges_since'), items: await q.execute(),
      counts: (await sql<any>`SELECT status, COUNT(*)::int AS n FROM scheduled_events GROUP BY status`.execute(this.k.db)).rows };
  }
}
