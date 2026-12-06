import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuthUser } from '../common/auth.decorators';
import { AutoCore, bad, conflict, forbidden, notFound } from './auto.core';

/**
 * Üzemanyag és elektromos töltés. Állami (NPC) kutak: saját literkészlet, napi szállítással. Játékos-kutak: a cég telephelyének
 * VALÓDI készlete (stock: BENZIN / DIZEL tétel) – beszerzés a meglévő importtal, gyártással (FINOMITAS) és logisztikával.
 * A tankolást csak a játékadapter indíthatja (a jármű fizikai jelenléte), a web árat és készletet mutat.
 */
@Injectable()
export class EnergyService {
  constructor(public c: AutoCore) {}
  get db() { return this.c.db; }

  /**
   * CORE 10.1 – a kútlista egyetlen körben: 3 lekérdezés (kutak, állami készlet, játékos-kutak telephelyi készlete) + egyszeri
   * beállítás-olvasás, a korábbi kutanként 2–4 lekérdezés (N+1) helyett. Rövid (5 mp) memóriagyorsítótár: az ár ennyi ideig lehet régi,
   * a tankolás mindig a friss, zárolt készletből számol.
   */
  private listCache: { at: number; data: any } | null = null;
  async list() {
    if (this.listCache && Date.now() - this.listCache.at < 5000) return this.listCache.data;
    const st = await this.db.selectFrom('fuel_stations as s').leftJoin('business_sites as bs', 'bs.id', 's.business_site_id').leftJoin('businesses as b', 'b.id', 'bs.business_id')
      .select(['s.id', 's.code', 's.name', 's.sells', 's.ev_kw', 's.fivem_point', 's.business_site_id', 's.margin_bps', 'b.name as operator', 's.active']).where('s.active', '=', true).orderBy('s.code').execute();
    const stateStock = await this.db.selectFrom('fuel_station_stock').selectAll().execute();
    const siteIds = st.map((x: any) => x.business_site_id).filter(Boolean);
    const siteStock = siteIds.length ? await this.db.selectFrom('stock').select(['site_id', 'item_code', 'quantity', 'avg_cost']).where('site_id', 'in', siteIds).where('item_code', 'in', ['BENZIN', 'DIZEL']).execute() : [];
    const [pb, pd, pk, dyn] = await Promise.all([this.c.int('fuel_price_benzin'), this.c.int('fuel_price_dizel'), this.c.int('fuel_price_kwh'), this.c.int('fuel_dynamic_max_bps')]);
    const out = st.map((s: any) => {
      const stock: any = {}; const prices: any = {};
      if (s.business_site_id) for (const f of s.sells) { const r: any = siteStock.find((x: any) => x.site_id === s.business_site_id && x.item_code === f); stock[f] = { liters: Number(r?.quantity || 0), capacity: 50000 };
        const base = f === 'DIZEL' ? pd : pb; const cost = Number(r?.avg_cost || base * 0.7); const p = Math.round(cost * (1 + Number(s.margin_bps || 0) / 10000));
        prices[f] = String(Math.max(Math.round(base * 0.8), Math.min(Math.round(base * 1.6), p))); }
      else { for (const r of stateStock.filter((x: any) => x.station_id === s.id)) stock[r.fuel] = { liters: Number(r.liters), capacity: Number(r.capacity) };
        for (const f of s.sells) { const base = f === 'DIZEL' ? pd : pb; const x = stock[f]; const fill = x ? Math.min(1, x.liters / x.capacity) : 0; prices[f] = String(Math.round(base * (1 + (dyn / 10000) * (1 - fill)))); } }
      if (s.ev_kw > 0) prices.ARAM = String(pk);
      const { margin_bps, ...rest } = s; return { ...rest, operator: s.operator || 'Állami kút', prices, stock };
    });
    const data = { items: out }; this.listCache = { at: Date.now(), data }; return data;
  }
  private async stock(t: any, s: any): Promise<Record<string, { liters: number; capacity: number }>> {
    const out: any = {};
    if (s.business_site_id) { for (const f of s.sells) { const r = await (t || this.db).selectFrom('stock').select(['quantity']).where('site_id', '=', s.business_site_id).where('item_code', '=', f).executeTakeFirst(); out[f] = { liters: Number(r?.quantity || 0), capacity: 50000 }; } }
    else for (const r of await (t || this.db).selectFrom('fuel_station_stock').selectAll().where('station_id', '=', s.id).execute()) out[r.fuel] = { liters: Number(r.liters), capacity: Number(r.capacity) };
    return out;
  }
  /** dinamikus ár: alapár × (1 + felár × (1 − töltöttség)); játékos-kútnál a beszerzési átlagár + árrés, de az alapár 80–160%-a között */
  async price(t: any, s: any, fuel: string): Promise<bigint> {
    if (fuel === 'ARAM') return BigInt(await this.c.int('fuel_price_kwh'));
    const base = await this.c.int(fuel === 'DIZEL' ? 'fuel_price_dizel' : 'fuel_price_benzin');
    if (s.business_site_id) {
      const r = await (t || this.db).selectFrom('stock').select(['avg_cost']).where('site_id', '=', s.business_site_id).where('item_code', '=', fuel).executeTakeFirst();
      const cost = Number(r?.avg_cost || base * 0.7); const p = Math.round(cost * (1 + s.margin_bps / 10000));
      return BigInt(Math.max(Math.round(base * 0.8), Math.min(Math.round(base * 1.6), p)));
    }
    const st = (await this.stock(t, s))[fuel]; const fill = st ? Math.min(1, st.liters / st.capacity) : 0;
    return BigInt(Math.round(base * (1 + ((await this.c.int('fuel_dynamic_max_bps')) / 10000) * (1 - fill))));
  }
  private async station(t: any, ref: string) {
    const s = await t.selectFrom('fuel_stations').selectAll().where((eb: any) => eb.or([eb('code', '=', String(ref).toUpperCase()), eb(sql`id::text`, '=', String(ref))])).forUpdate().executeTakeFirst();
    if (!s || !s.active) throw notFound('STATION_NOT_FOUND', 'Nincs ilyen (nyitva tartó) kút.'); return s;
  }
  /**
   * tankolás / töltés – CSAK játékadapterből (VEHICLE_REFUEL esemény vagy FiveM-adapter), a sofőr kulcsával.
   * A mennyiséget a szerver korlátozza (tank / akkumulátor szabad helye és a kút készlete); fizetés a főkönyvön; idempotens.
   */
  async refuel(charId: string, p: { station: string; vehicleId: string; fuel?: 'BENZIN' | 'DIZEL' | 'ARAM'; qty?: number; payFrom?: string; eventRef: string }, source: string) {
    if (!p.eventRef) throw bad('BRIDGE_PAYLOAD', 'eventRef kötelező.');
    return this.c.tx(async (t) => {
      const key = `fuel:${source}:${p.eventRef}`; await this.c.lock(t, key);
      const prev = await t.selectFrom('fuel_sales').selectAll().where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, qty: Number(prev.qty), total: String(prev.total) };
      const s = await this.station(t, p.station); const v = await this.c.vehicle(t, p.vehicleId, true);
      if (!(await this.c.canUse(t, v.id, charId))) throw forbidden('NO_KEY', 'Nincs kulcsod ehhez a járműhöz.');
      const ev = v.fuel_type === 'ELEKTROMOS'; const fuel = p.fuel || (ev ? 'ARAM' : v.fuel_type === 'DIZEL' ? 'DIZEL' : 'BENZIN');
      if (fuel === 'ARAM') { if (!s.ev_kw) throw bad('NO_CHARGER', 'Ezen a helyen nincs elektromos töltő.'); if (!['ELEKTROMOS', 'HIBRID'].includes(v.fuel_type)) throw bad('WRONG_FUEL', 'Ez a jármű nem tölthető.'); }
      else { if (!s.sells.includes(fuel)) throw bad('NOT_SOLD', 'Ez az üzemanyag itt nem kapható.'); if (ev) throw bad('WRONG_FUEL', 'Elektromos járműbe nem tankolhatsz.');
        const need = v.fuel_type === 'HIBRID' ? 'BENZIN' : v.fuel_type; if (fuel !== need) throw bad('WRONG_FUEL', `Ez a jármű ${need === 'DIZEL' ? 'dízel' : 'benzin'} üzemű.`); }
      const room = fuel === 'ARAM' ? Number(v.battery_kwh) - Number(v.charge_kwh) : Number(v.tank_l) - Number(v.fuel_l);
      let qty = Math.min(room, p.qty && p.qty > 0 ? Number(p.qty) : room);
      if (fuel !== 'ARAM') { const have = (await this.stock(t, s))[fuel]?.liters || 0; qty = Math.min(qty, have); if (qty < 0.5) throw conflict(have < 0.5 ? 'STATION_EMPTY' : 'TANK_FULL', have < 0.5 ? 'A kút kifogyott ebből az üzemanyagból.' : 'A tank tele van.'); }
      else if (qty < 0.5) throw conflict('BATTERY_FULL', 'Az akkumulátor tele van.');
      qty = Math.round(qty * 100) / 100;
      const unit = await this.price(t, s, fuel); const total = BigInt(Math.ceil(qty * Number(unit)));
      const from = await this.c.payFrom(t, charId, p.payFrom);
      let lines: any[]; let biz: any = null;
      if (s.business_site_id && fuel !== 'ARAM') {
        const site = await this.c.k.site(s.business_site_id, t); biz = await this.c.k.business(site.business_id, t);
        await this.c.k.takeStock(t, site.id, fuel, BigInt(Math.ceil(qty)), { reason: 'RETAIL_SALE', ref: ['fuel', key] });   // valódi készletcsökkenés
        const vat = (total * BigInt(await this.c.int('vat_bps'))) / (10000n + BigInt(await this.c.int('vat_bps')));
        lines = [{ accountId: from, amount: -total }, { accountId: biz.account_id, amount: total - vat }, { accountId: (await this.c.k.sys('TAX_REVENUE', t)).id, amount: vat }];
      } else {
        if (fuel !== 'ARAM') await t.updateTable('fuel_station_stock').set({ liters: sql`liters - ${qty}`, updated_at: new Date() }).where('station_id', '=', s.id).where('fuel', '=', fuel).execute();
        lines = [{ accountId: from, amount: -total }, { accountId: (await this.c.treasury(t)).id, amount: total }];
      }
      const e = await this.c.post(t, { idempotencyKey: key, type: 'FUEL', reason: `${fuel === 'ARAM' ? 'Töltés' : 'Tankolás'} – ${s.name}, ${qty} ${fuel === 'ARAM' ? 'kWh' : 'l'}, ${v.plate}`.slice(0, 200), actorCharacterId: charId, lines });
      await t.updateTable('vehicles').set(fuel === 'ARAM' ? { charge_kwh: (Number(v.charge_kwh) + qty).toFixed(2) } : { fuel_l: (Number(v.fuel_l) + qty).toFixed(2) }).where('id', '=', v.id).execute();
      await t.insertInto('fuel_sales').values({ station_id: s.id, vehicle_id: v.id, character_id: charId, fuel, qty, unit_price: unit.toString(), total: total.toString(), entry_id: e.id, idempotency_key: key }).execute();
      return { ok: true, replayed: false, fuel, qty, unitPrice: unit.toString(), total: total.toString(), operator: biz?.name || 'Állami kút' };
    });
  }
  /** játékos által üzemeltetett kút: a cég FUEL telephelyén (a készlet a telephely raktára) */
  async register(u: AuthUser, d: { characterId: string; businessId: string; siteId: string; name: string; sells?: string[]; evKw?: number; marginBps?: number; fivemPoint?: string }) {
    return this.c.tx(async (t) => {
      const { b } = await this.c.k.managed(u, d.characterId, d.businessId, t);
      const site = await this.c.k.site(d.siteId, t); if (site.business_id !== b.id) throw bad('NOT_OUR_SITE', 'A telephely nem a cégé.');
      if (site.kind !== 'FUEL') throw bad('WRONG_SITE', 'Kút csak FUEL típusú telephelyen üzemeltethető.');
      const sells = (d.sells || ['BENZIN', 'DIZEL']).filter((x) => ['BENZIN', 'DIZEL'].includes(x));
      const code = `KUT-${String(b.public_id).replace(/[^A-Z0-9]/g, '')}-${(await this.c.id(t, 'K')).slice(-4)}`;
      await t.insertInto('fuel_stations').values({ code, name: String(d.name || 'Benzinkút').slice(0, 80), location_id: site.location_id, business_site_id: site.id, sells, ev_kw: Math.max(0, Math.min(350, Number(d.evKw || 0))),
        margin_bps: Math.max(0, Math.min(6000, Number(d.marginBps ?? 1500))), fivem_point: d.fivemPoint || null }).execute();
      return { ok: true, code };
    });
  }
  /** tulajdonosi: állami kút létrehozása (készlettel) */
  async ownerCreate(u: AuthUser, d: { code: string; name: string; sells?: string[]; evKw?: number; capacity?: number; fivemPoint?: string; reason: string }) {
    if (!d.reason || d.reason.length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező.');
    return this.c.tx(async (t) => {
      const s = await t.insertInto('fuel_stations').values({ code: String(d.code).toUpperCase(), name: d.name, sells: d.sells || ['BENZIN', 'DIZEL'], ev_kw: Number(d.evKw || 0), fivem_point: d.fivemPoint || null }).returning('id').executeTakeFirstOrThrow();
      for (const f of d.sells || ['BENZIN', 'DIZEL']) await t.insertInto('fuel_station_stock').values({ station_id: s.id, fuel: f, liters: Number(d.capacity || 20000) / 2, capacity: Number(d.capacity || 20000) }).execute();
      await this.c.log('auto.station_create', u.id, 'station', d.code, d, t);
      return { ok: true };
    });
  }
  /** napi szállítás az állami kutakra (kapacitásig) – a „fuvar” kincstári beszerzés: pénz nem keletkezik, csak a készlet nő */
  async deliverState() {
    const max = await this.c.int('fuel_state_daily_delivery_l'); let n = 0;
    const rows = await this.db.selectFrom('fuel_station_stock').selectAll().execute();
    for (const r of rows) { const add = Math.min(max, Number(r.capacity) - Number(r.liters)); if (add > 0) { await this.db.updateTable('fuel_station_stock').set({ liters: sql`LEAST(capacity, liters + ${add})`, updated_at: new Date() }).where('station_id', '=', r.station_id).where('fuel', '=', r.fuel).execute(); n++; } }
    return { delivered: n };
  }
}
