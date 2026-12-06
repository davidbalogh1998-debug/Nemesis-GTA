import { DEFAULT_INS, InsKind, InsParams, dailyPremium } from './insurance.pricing';
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuthUser } from '../common/auth.decorators';
import { AutoCore, COMPONENTS, bad, conflict, forbidden, notFound } from './auto.core';
import { SERVICE_KINDS } from './vehicle2.service';

/**
 * Járműhasználat és hatósági díjak: parkolás (díj, bérlet), autópálya-matrica, útdíj (adapter-esemény), casco, kárbejelentés.
 * A kötelező biztosítás (KGFB), a műszaki vizsga, a forgalomból kivonás, a lefoglalás, a körözés és a visszaadás a meglévő
 * CORE 4.0 / 8.0 modulokban él – ugyanarra a `vehicles` sorra.
 */
@Injectable()
export class RoadsService {
  constructor(public c: AutoCore) {}
  get db() { return this.c.db; }

  // ---------- parkolás ----------
  zones() { return this.db.selectFrom('parking_zones').selectAll().where('active', '=', true).orderBy('code').execute().then((items: any) => ({ items })); }
  async parkStart(u: AuthUser, d: { characterId: string; vehicleId: string; zone: string }) {
    return this.c.tx(async (t) => {
      const ch = await this.c.myChar(u, d.characterId, t); const v = await this.c.vehicle(t, d.vehicleId, true);
      if (!(await this.c.canUse(t, v.id, ch.id))) throw forbidden('NO_KEY', 'Nincs kulcsod ehhez a járműhöz.');
      const z = await t.selectFrom('parking_zones').selectAll().where('code', '=', String(d.zone).toUpperCase()).where('active', '=', true).executeTakeFirst(); if (!z) throw notFound('ZONE_NOT_FOUND', 'Nincs ilyen zóna.');
      const used = Number((await t.selectFrom('parking_sessions').select(sql<number>`count(*)::int`.as('n')).where('zone_code', '=', z.code).where('ended_at', 'is', null).executeTakeFirst())?.n || 0);
      if (used >= z.capacity) throw conflict('ZONE_FULL', 'A parkolózóna megtelt.');
      const permit = await t.selectFrom('parking_permits').select('id').where('vehicle_id', '=', v.id).where('zone', '=', z.code).where('status', '=', 'VALID').where('valid_until', '>', new Date()).executeTakeFirst();
      try { await t.insertInto('parking_sessions').values({ vehicle_id: v.id, zone_code: z.code, character_id: ch.id, permit: !!permit }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_PARKED', 'A jármű már parkol.'); throw e; }
      return { ok: true, zone: z.code, hourlyFee: z.hourly_fee, permit: !!permit };
    });
  }
  async parkStop(u: AuthUser, d: { characterId: string; vehicleId: string; payFrom?: string }) {
    return this.c.tx(async (t) => {
      const ch = await this.c.myChar(u, d.characterId, t); const v = await this.c.vehicle(t, d.vehicleId, true);
      const s = await t.selectFrom('parking_sessions').selectAll().where('vehicle_id', '=', v.id).where('ended_at', 'is', null).forUpdate().executeTakeFirst(); if (!s) throw conflict('NOT_PARKED', 'A jármű nem parkol.');
      if (!(await this.c.canUse(t, v.id, ch.id))) throw forbidden('NO_KEY', 'Nincs kulcsod ehhez a járműhöz.');
      const z = await t.selectFrom('parking_zones').selectAll().where('code', '=', s.zone_code).executeTakeFirstOrThrow();
      const hours = Math.max(1, Math.ceil((Date.now() - new Date(s.started_at).getTime()) / 3600000));
      const fee = s.permit ? 0n : BigInt(z.hourly_fee) * BigInt(hours);
      let entry: any = null;
      if (fee > 0n) entry = await this.c.post(t, { idempotencyKey: `parking:${s.id}`, type: 'PARKING', reason: `Parkolási díj – ${z.name}, ${hours} óra, ${v.plate}`.slice(0, 200), actorUserId: u.id, actorCharacterId: ch.id,
        lines: [{ accountId: await this.c.payFrom(t, ch.id, d.payFrom), amount: -fee }, { accountId: (await this.c.inst('ONKORMANYZAT', t)).account_id, amount: fee }] });
      await t.updateTable('parking_sessions').set({ ended_at: new Date(), fee: fee.toString(), entry_id: entry?.id || null }).where('id', '=', s.id).execute();
      return { ok: true, hours, fee: fee.toString() };
    });
  }
  async permit(u: AuthUser, d: { characterId: string; vehicleId: string; zone: string; idempotencyKey: string }) {
    return this.c.tx(async (t) => {
      const { c, v } = await this.c.own(t, u, d.characterId, d.vehicleId, true);
      const z = await t.selectFrom('parking_zones').selectAll().where('code', '=', String(d.zone).toUpperCase()).executeTakeFirst(); if (!z) throw notFound('ZONE_NOT_FOUND', 'Nincs ilyen zóna.');
      const key = `parking-permit:${v.id}:${d.idempotencyKey}`; await this.c.lock(t, key);
      if (await t.selectFrom('journal_entries').select('id').where('idempotency_key', '=', key).executeTakeFirst()) return { ok: true, replayed: true };
      const fee = BigInt(z.permit_30d_fee);
      const e = await this.c.post(t, { idempotencyKey: key, type: 'PARKING', reason: `Parkolóbérlet 30 nap – ${z.name}, ${v.plate}`.slice(0, 200), actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: await this.c.payFrom(t, c.id), amount: -fee }, { accountId: (await this.c.inst('ONKORMANYZAT', t)).account_id, amount: fee }] });
      const pid = await this.c.id(t, 'PBER');
      await t.insertInto('parking_permits').values({ public_id: pid, character_id: c.id, vehicle_id: v.id, zone: z.code, valid_until: new Date(Date.now() + 30 * 86400000), status: 'VALID', fee_entry_id: e.id }).execute();
      return { ok: true, permit: pid, paid: fee.toString() };
    });
  }

  // ---------- autópálya-matrica és útdíj ----------
  async vignette(u: AuthUser, d: { characterId: string; vehicleId: string; kind: 'HETI' | 'HAVI' | 'EVES'; idempotencyKey: string }) {
    const prices = await this.c.json<Record<string, number>>('vignette_prices');
    if (!prices[d.kind]) throw bad('BAD_KIND', 'Matrica: HETI, HAVI vagy EVES.');
    return this.c.tx(async (t) => {
      const { c, v } = await this.c.own(t, u, d.characterId, d.vehicleId, true);
      const key = `vignette:${v.id}:${d.idempotencyKey}`; await this.c.lock(t, key);
      const prev = await t.selectFrom('vignettes').select(['valid_until']).where('idempotency_key', '=', key).executeTakeFirst(); if (prev) return { ok: true, replayed: true, validUntil: prev.valid_until };
      const cur = await t.selectFrom('vignettes').select(sql<Date>`max(valid_until)`.as('u')).where('vehicle_id', '=', v.id).executeTakeFirst();
      const from = new Date(Math.max(Date.now(), cur?.u ? new Date(cur.u).getTime() : 0)); const days = d.kind === 'HETI' ? 7 : d.kind === 'HAVI' ? 30 : 365;
      const until = new Date(from.getTime() + days * 86400000); const fee = BigInt(prices[d.kind]);
      const e = await this.c.post(t, { idempotencyKey: key, type: 'TOLL', reason: `Autópálya-matrica (${d.kind}) – ${v.plate}`, actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: await this.c.payFrom(t, c.id), amount: -fee }, { accountId: (await this.c.treasury(t)).id, amount: fee }] });
      await t.insertInto('vignettes').values({ vehicle_id: v.id, kind: d.kind, valid_from: from, valid_until: until, entry_id: e.id, idempotency_key: key }).execute();
      return { ok: true, validUntil: until, paid: fee.toString() };
    });
  }
  /** TOLL_PASSAGE (adapter): érvényes matricával díjmentes; különben a sofőr fizeti; fedezet nélkül pótdíjas tartozás */
  async tollPassage(charId: string, p: { vehicleId: string; road: string; eventRef: string }, source: string) {
    return this.c.tx(async (t) => {
      const v = await this.c.vehicle(t, p.vehicleId, true);
      const prev = await t.selectFrom('toll_passages').selectAll().where('vehicle_id', '=', v.id).where('event_ref', '=', String(p.eventRef)).executeTakeFirst(); if (prev) return { ok: true, replayed: true, paid: prev.paid, fee: prev.fee };
      if (!(await this.c.canUse(t, v.id, charId))) throw forbidden('NOT_AUTHORIZED_DRIVER', 'A sofőrnek nincs kulcsa a járműhöz.');
      const r = await t.selectFrom('toll_roads').selectAll().where('code', '=', String(p.road).toUpperCase()).where('active', '=', true).executeTakeFirst(); if (!r) throw notFound('ROAD_NOT_FOUND', 'Nincs ilyen díjköteles szakasz.');
      const vig = await t.selectFrom('vignettes').select('id').where('vehicle_id', '=', v.id).where('valid_from', '<=', new Date()).where('valid_until', '>', new Date()).executeTakeFirst();
      const heavy = ['KAMION', 'BUSZ', 'EPITOIPARI', 'MEZOGAZDASAGI'].includes(v.category);
      if (vig && !heavy && r.code !== 'HID') { await t.insertInto('toll_passages').values({ vehicle_id: v.id, road_code: r.code, source, event_ref: p.eventRef, covered_by: 'VIGNETTE', paid: true }).execute(); return { ok: true, covered: 'VIGNETTE' }; }
      const fee = BigInt(heavy ? r.fee_heavy : r.fee_car); const from = await this.c.payFrom(t, charId);
      if ((await this.c.k.balance(from, t)) >= fee) {
        const e = await this.c.post(t, { idempotencyKey: `toll:${v.id}:${p.eventRef}`, type: 'TOLL', reason: `Útdíj – ${r.name}, ${v.plate}`.slice(0, 200), actorCharacterId: charId, lines: [{ accountId: from, amount: -fee }, { accountId: (await this.c.treasury(t)).id, amount: fee }] });
        await t.insertInto('toll_passages').values({ vehicle_id: v.id, road_code: r.code, source, event_ref: p.eventRef, fee: fee.toString(), paid: true, entry_id: e.id }).execute();
        return { ok: true, paid: true, fee: fee.toString() };
      }
      await t.insertInto('toll_passages').values({ vehicle_id: v.id, road_code: r.code, source, event_ref: p.eventRef, fee: (fee + BigInt(await this.c.int('toll_unpaid_surcharge'))).toString(), paid: false }).execute();
      return { ok: true, paid: false, debt: (fee + BigInt(await this.c.int('toll_unpaid_surcharge'))).toString() };
    });
  }
  async payTollDebts(u: AuthUser, d: { characterId: string; vehicleId: string }) {
    return this.c.tx(async (t) => {
      const { c, v } = await this.c.own(t, u, d.characterId, d.vehicleId, true);
      const rows = await t.selectFrom('toll_passages').selectAll().where('vehicle_id', '=', v.id).where('paid', '=', false).forUpdate().execute();
      let total = 0n; for (const r of rows) total += BigInt(r.fee);
      if (!rows.length) return { ok: true, paid: '0' };
      const e = await this.c.post(t, { idempotencyKey: `toll-debt:${v.id}:${rows.map((r: any) => r.id).join('-')}`.slice(0, 190), type: 'TOLL', reason: `Útdíj-tartozás rendezése – ${v.plate} (${rows.length} áthaladás)`, actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: await this.c.payFrom(t, c.id), amount: -total }, { accountId: (await this.c.treasury(t)).id, amount: total }] });
      await t.updateTable('toll_passages').set({ paid: true, entry_id: e.id }).where('id', 'in', rows.map((r: any) => r.id)).execute();
      return { ok: true, paid: total.toString() };
    });
  }

  // ---------- casco és kárbejelentés ----------
  // ---------- CORE 10.1: értékarányos biztosítás ----------
  async insParams(): Promise<InsParams> { const j = await this.c.json('ins_params'); return { ...DEFAULT_INS, ...(j || {}) }; }
  /** kártörténet: kifizetett kárügyek + nem tulajdonosi forrású, legalább 3-as súlyosságú balesetek az elmúlt 365 napban */
  async claimsCount(t: any, vehicleId: string) {
    const r = (await sql<any>`SELECT (SELECT count(*) FROM insurance_claims WHERE vehicle_id = ${vehicleId} AND status = 'PAID' AND created_at > now() - interval '365 days')
      + (SELECT count(*) FROM vehicle_accidents WHERE vehicle_id = ${vehicleId} AND source <> 'OWNER' AND severity >= 3 AND at > now() - interval '365 days') AS n`.execute(t)).rows[0];
    return Number(r.n);
  }
  async premium(t: any, v: any, kind: InsKind, pkg?: string) {
    const p = await this.insParams(); const value = await this.c.value(t, v); const claims = await this.claimsCount(t, v.id);
    return { ...dailyPremium(p, kind, { value, category: v.category, claims, pkg }), value, claims };
  }
  /** a régi /vehicles/:id/insure végpont horga: értékarányos KGFB napidíj (ins_pricing_mode = 1) */
  async kgfbDaily(t: any, vehicleId: string) {
    if ((await this.c.int('ins_pricing_mode')) !== 1) return null;
    const v = await this.c.vehicle(t, vehicleId); return (await this.premium(t, v, 'KGFB')).daily;
  }
  /** díjajánlat: KGFB és a három casco-csomag napidíja, 30 napra is */
  async quote(u: AuthUser, cid: string, ref: string) {
    const t = this.c.db; const { v } = await this.c.own(t, u, cid, ref); const p = await this.insParams();
    const k = await this.premium(t, v, 'KGFB'); const legacy = (await this.c.int('ins_pricing_mode')) !== 1;
    const kd = legacy ? BigInt(await this.c.int('vehicle_insurance_daily')) : k.daily;
    const casco = await Promise.all(Object.entries(p.cascoPackages).map(async ([code, pk]) => { const q = await this.premium(t, v, 'CASCO', code); return { code, name: pk.hu, daily: q.daily.toString(), month: (q.daily * 30n).toString(), deductibleBps: pk.deductibleBps }; }));
    return { vehicle: v.plate, category: v.category, value: k.value.toString(), claims365: k.claims, bonusMalus: k.bm, mode: legacy ? 'FIX' : 'ERTEKARANYOS',
      kgfb: { daily: kd.toString(), month: (kd * 30n).toString(), parts: k.parts }, casco, timeBasis: 'Valós naptári nap (1 biztosítási nap = 1 valós nap; a játékidő nincs gyorsítva).' };
  }
  async casco(u: AuthUser, d: { characterId: string; vehicleId: string; days: number; idempotencyKey: string; package?: string }) {
    const days = Math.floor(Number(d.days)); if (days < 30 || days > 365) throw bad('BAD_DAYS', 'Casco 30–365 napra köthető.');
    return this.c.tx(async (t) => {
      const { c, v } = await this.c.own(t, u, d.characterId, d.vehicleId, true);
      const key = `casco:${v.id}:${d.idempotencyKey}`; await this.c.lock(t, key);
      if (await t.selectFrom('journal_entries').select('id').where('idempotency_key', '=', key).executeTakeFirst()) return { ok: true, replayed: true };
      const pkg = String(d.package || 'ALAP').toUpperCase(); const pp = await this.insParams(); if (!pp.cascoPackages[pkg]) throw bad('BAD_PACKAGE', 'Ismeretlen casco-csomag.');
      let fee: bigint; let dedBps = pp.cascoPackages[pkg].deductibleBps;
      if ((await this.c.int('ins_pricing_mode')) === 1) fee = (await this.premium(t, v, 'CASCO', pkg)).daily * BigInt(days);
      else { const value = await this.c.value(t, v); fee = (value * BigInt(await this.c.int('auto_casco_bps_month')) * BigInt(days)) / 10000n / 30n; dedBps = await this.c.int('auto_casco_deductible_bps'); }
      const from = new Date(Math.max(Date.now(), v.casco_until ? new Date(v.casco_until).getTime() + 86400000 : 0));
      const until = new Date(from.getTime() + (days - 1) * 86400000).toISOString().slice(0, 10);
      await this.c.post(t, { idempotencyKey: key, type: 'INSURANCE', reason: `Casco – ${v.plate} (${days} nap)`, actorUserId: u.id, actorCharacterId: c.id, lines: [{ accountId: await this.c.payFrom(t, c.id), amount: -fee }, { accountId: (await this.c.treasury(t)).id, amount: fee }] });
      await t.updateTable('vehicles').set({ casco_until: until, casco_package: pkg, casco_deductible_bps: dedBps } as any).where('id', '=', v.id).execute();
      return { ok: true, cascoUntil: until, paid: fee.toString(), package: pkg, deductibleBps: dedBps };
    });
  }
  /**
   * kárbejelentés (casco): csak hitelesített (adapter vagy rendőrség által rögzített) balesetre; a baleset idején érvényes casco;
   * határidőn belül; egy balesetre egy kifizetés; a kárt a sérült alkotóelemek javítási alkatrészáraiból a szerver becsli.
   */
  async claim(u: AuthUser, d: { characterId: string; accident: string }) {
    return this.c.tx(async (t) => {
      const a = await t.selectFrom('vehicle_accidents').selectAll().where('public_id', '=', String(d.accident).toUpperCase()).forUpdate().executeTakeFirst(); if (!a) throw notFound('ACCIDENT_NOT_FOUND', 'Nincs ilyen káresemény.');
      const { c, v } = await this.c.own(t, u, d.characterId, a.vehicle_id, true);
      const dup = await t.selectFrom('insurance_claims').select(['public_id', 'status']).where('accident_id', '=', a.id).executeTakeFirst();
      if (dup) throw conflict('CLAIM_EXISTS', `Erre a káreseményre már van bejelentés (${dup.public_id}).`);
      const pid = await this.c.id(t, 'KAR');
      const reject = async (why: string) => { await t.insertInto('insurance_claims').values({ public_id: pid, vehicle_id: v.id, character_id: c.id, policy: 'CASCO', accident_id: a.id, status: 'REJECTED', reason: why }).execute(); return { ok: true, claim: pid, status: 'REJECTED', reason: why }; };
      if (a.source === 'OWNER') return reject('A káreseményt hiteles forrásnak (játékadapter vagy rendőrség) kell rögzítenie.');
      if (!v.casco_until || new Date(v.casco_until) < new Date(new Date(a.at).toISOString().slice(0, 10))) return reject('A baleset idején nem volt érvényes casco.');
      if (Date.now() - new Date(a.at).getTime() > (await this.c.int('auto_claim_max_age_days')) * 86400000) return reject('A bejelentési határidő lejárt.');
      const repaired = await t.selectFrom('vehicle_service_log').select('id').where('vehicle_id', '=', v.id).where('at', '>', a.at).where('kind', 'in', ['KAROSSZERIA', 'MOTORJAVITAS']).executeTakeFirst();
      // kárbecslés: a balesetkor jelentett sérülés alkotóelemenként × a javító alkatrész ára (arányosan)
      const dmg = (a.damage || {}) as Record<string, number>;
      const partFor: Record<string, string> = { engine: 'MOTORJAVITAS', gearbox: 'VALTOJAVITAS', brakes: 'FEKCSERE', tires: 'GUMICSERE', battery: 'AKKUCSERE', body: 'KAROSSZERIA' };
      let assessed = 0n;
      for (const comp of COMPONENTS) { const pp = Math.max(0, Math.min(60, Number(dmg[comp] || 0))); if (!pp) continue;
        for (const part of SERVICE_KINDS[partFor[comp]].parts) { const it = await t.selectFrom('item_catalog').select('base_price').where('code', '=', part.item).executeTakeFirst(); assessed += (BigInt(it?.base_price || 0) * BigInt(part.qty) * BigInt(Math.round(pp))) / 60n; } }
      if (assessed <= 0n) return reject('A rögzített káresemény nem tartalmaz megtérítendő sérülést.');
      const dedBps = v.casco_deductible_bps ?? (await this.c.int('auto_casco_deductible_bps'));   // a megkötéskori csomag önrésze
      const deductible = (assessed * BigInt(dedBps)) / 10000n; const pay = assessed - deductible;
      const e = await this.c.post(t, { idempotencyKey: `claim:${a.id}:CASCO`, type: 'INSURANCE_CLAIM', reason: `Casco-kártérítés – ${v.plate}, ${a.public_id}`, actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: (await this.c.treasury(t)).id, amount: -pay }, { accountId: await this.c.payFrom(t, c.id), amount: pay }] });
      await t.insertInto('insurance_claims').values({ public_id: pid, vehicle_id: v.id, character_id: c.id, policy: 'CASCO', accident_id: a.id, assessed: assessed.toString(), deductible: deductible.toString(), paid: pay.toString(), status: 'PAID', entry_id: e.id,
        reason: repaired ? 'Utólagos bejelentés javítás után (megjegyezve)' : null }).execute();
      return { ok: true, claim: pid, status: 'PAID', assessed: assessed.toString(), deductible: deductible.toString(), paid: pay.toString() };
    });
  }
}
