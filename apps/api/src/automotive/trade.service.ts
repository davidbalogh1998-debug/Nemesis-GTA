import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuthUser } from '../common/auth.decorators';
import { AutoCore, bad, conflict, forbidden, notFound } from './auto.core';

type Financing = { kind: 'RESZLET' | 'LIZING'; downPayment?: string; periods?: number };
const WEEK = 7 * 86400000;
/** heti annuitás egész NFt-ben (felfelé kerekítve) */
export function annuity(principal: bigint, rateBps: number, periods: number) {
  if (periods <= 0) return principal;
  const r = rateBps / 10000 / 52; if (r === 0) return (principal + BigInt(periods) - 1n) / BigInt(periods);
  const a = (Number(principal) * r) / (1 - Math.pow(1 + r, -periods)); return BigInt(Math.ceil(a));
}

/**
 * NEMESIS Autókereskedelem és finanszírozás – új és használt autó, beszámítás, flotta, tesztvezetés, bérlés, részletfizetés,
 * lízing, előtörlesztés, késedelem, visszavétel, roncsértékesítés, állami kezdőautó-lízing. Minden pénz a főkönyvön; a jármű a
 * központi `vehicles` táblában. A banki autóhitel a meglévő Bank 2.0 (AUTOHITEL termék, jármű fedezettel) – nem párhuzamos rendszer.
 */
@Injectable()
export class TradeService {
  constructor(public c: AutoCore) {}
  get db() { return this.c.db; }

  // ---------- katalógus-alapú segédek ----------
  private async model(t: any, code: string) {
    const m = await t.selectFrom('vehicle_models').selectAll().where('code', '=', String(code || '').toUpperCase()).where('active', '=', true).executeTakeFirst();
    if (!m) throw notFound('MODEL_NOT_FOUND', 'Nincs ilyen típus a katalógusban.'); return m;
  }
  private async lessor(t: any) { return this.c.inst('KOZLEKEDES', t); }
  /** beszámítás: a saját, tehermentes jármű a piaci érték beállított %-án → az állami autókereskedés használt készletébe */
  private async tradeIn(t: any, u: AuthUser, charId: string, ref: string) {
    const v = await this.c.vehicle(t, ref, true);
    if (v.owner_character_id !== charId) throw forbidden('NOT_YOUR_VEHICLE', 'Csak saját járművet számíthatsz be.');
    if (v.status !== 'ACTIVE' || v.finance_lock) throw conflict('VEHICLE_ENCUMBERED', 'Lefoglalt vagy finanszírozással terhelt jármű nem számítható be.');
    if (await t.selectFrom('market_listings').select('id').where('asset_type', '=', 'VEHICLE').where('asset_id', '=', v.id).where('status', '=', 'ACTIVE').executeTakeFirst()) throw conflict('LISTED', 'Hirdetett jármű nem számítható be.');
    if (await t.selectFrom('loans').select('id').where('collateral_type', '=', 'VEHICLE').where('collateral_id', '=', v.id).where('status', 'in', ['ACTIVE', 'DEFAULTED']).executeTakeFirst()) throw conflict('COLLATERAL', 'Hitelfedezetként lekötött jármű nem számítható be.');
    const value = await this.c.value(t, v); const credit = (value * BigInt(await this.c.int('auto_tradein_bps'))) / 10000n;
    const inst = await this.lessor(t);
    await t.updateTable('vehicles').set({ owner_character_id: null, owner_business_id: null, owner_institution_id: inst.id, holder_character_id: null }).where('id', '=', v.id).execute();
    await this.c.rekey(t, v.id, null, 'Beszámítás');
    await this.c.k.assets.ownership(t, { assetType: 'VEHICLE', assetId: v.id, from: charId, to: null, kind: 'TRADE_IN', price: credit, actor: u.id, note: 'Beszámítás az autókereskedésben' });
    const sell = (value * (10000n + BigInt(await this.c.int('auto_used_margin_bps')))) / 10000n;
    await t.insertInto('used_car_stock').values({ vehicle_id: v.id, price: (sell > 0n ? sell : 1n).toString(), source: 'BESZAMITAS' }).onConflict((oc: any) => oc.column('vehicle_id').doUpdateSet({ price: sell.toString(), source: 'BESZAMITAS', sold_at: null, listed_at: new Date() })).execute();
    return { vehicle: v, credit };
  }

  /** új autó vásárlása (készpénz / részlet / lízing; beszámítással; magánszemély vagy céges flotta) */
  async buyNew(u: AuthUser, d: { characterId: string; modelCode: string; businessId?: string; tradeIn?: string; financing?: Financing; color?: string; idempotencyKey: string }) {
    if (!d.idempotencyKey) throw bad('KEY_REQUIRED', 'idempotencyKey kötelező.');
    return this.c.tx(async (t) => {
      const ch = await this.c.myChar(u, d.characterId, t);
      const key = `auto-buy:${ch.id}:${d.idempotencyKey}`; await this.c.lock(t, key);
      const prev = await t.selectFrom('auto_ops').select(['result']).where('key', '=', key).executeTakeFirst();
      if (prev) return { ...prev.result, replayed: true };
      const m = await this.model(t, d.modelCode);
      if (!m.dealer_sold || m.spec?.csak_intezmeny) throw forbidden('NOT_FOR_SALE', 'Ez a típus az autókereskedésben nem kapható (használt vagy szolgálati jármű).');
      let biz: any = null; if (d.businessId) biz = (await this.c.k.managed(u, d.characterId, d.businessId, t)).b;
      const payer = biz ? biz.account_id : await this.c.payFrom(t, ch.id);
      const price = BigInt(m.price); let credit = 0n, tradeVeh: any = null;
      if (d.tradeIn) { if (biz) throw bad('TRADEIN_PERSONAL', 'Beszámítás csak magánvásárlásnál.'); const r = await this.tradeIn(t, u, ch.id, d.tradeIn); credit = r.credit; tradeVeh = r.vehicle; }
      const f = d.financing; const inst = await this.lessor(t);
      let due = price - credit, contract: any = null;
      if (f) {
        if (!['RESZLET', 'LIZING'].includes(f.kind)) throw bad('BAD_FINANCING', 'Finanszírozás: RESZLET vagy LIZING.');
        const periods = Math.floor(Number(f.periods || 0)); const maxP = await this.c.int('auto_finance_max_periods');
        if (periods < 4 || periods > maxP) throw bad('BAD_PERIODS', `A futamidő 4–${maxP} hét.`);
        const down = BigInt(f.downPayment || '0') + credit; const minDown = (price * BigInt(await this.c.int('auto_installment_min_down_bps'))) / 10000n;
        if (down < minDown) throw bad('DOWN_PAYMENT', `Az önrész (beszámítással együtt) legalább ${minDown} NFt.`);
        if (down >= price) throw bad('NO_FINANCING_NEEDED', 'Az önrész fedezi a teljes árat – válaszd a készpénzes vásárlást.');
        const rate = await this.c.int(f.kind === 'RESZLET' ? 'auto_installment_rate_bps' : 'auto_lease_rate_bps');
        const residual = f.kind === 'LIZING' ? (price * BigInt(await this.c.int('auto_lease_residual_bps'))) / 10000n : 0n;
        const principal = price - down - residual;
        const inst2 = annuity(principal, rate, periods) + (residual * BigInt(rate)) / 10000n / 52n;
        due = down - credit;
        contract = { kind: f.kind, periods, rate, principal: principal + residual, installment: inst2, down, residual };
      }
      // fizetés (beszámítás nettósítva): a vevő → kincstár (állami autókereskedés)
      const tre = await this.c.treasury(t);
      const meta: any = { model: m.code };
      const ownerInst = contract?.kind === 'LIZING';
      const v = await this.c.createVehicle(t, { model: m, owner: ownerInst ? { institution: inst.id } : biz ? { business: biz.id } : { character: ch.id }, price, color: d.color, fuelL: Math.min(Number(m.tank_l), 20) });
      meta.vehicleId = v.id; meta.plate = v.plate;
      if (due !== 0n) await this.c.post(t, { idempotencyKey: key, type: 'VEHICLE_SALE', reason: `Új jármű – ${m.hu_name || m.make + ' ' + m.model} (${v.plate})${credit ? ', beszámítással' : ''}${contract ? ', önrész' : ''}`.slice(0, 200),
        actorUserId: u.id, actorCharacterId: ch.id, metadata: meta, lines: due > 0n ? [{ accountId: payer, amount: -due }, { accountId: tre.id, amount: due }] : [{ accountId: tre.id, amount: due }, { accountId: payer, amount: -due }] });
      if (contract) {
        const pid = await this.c.id(t, 'SZERZ');
        await t.insertInto('vehicle_contracts').values({ public_id: pid, kind: contract.kind, vehicle_id: v.id, character_id: biz ? null : ch.id, business_id: biz ? biz.id : null, provider: 'AUTOKERESKEDES', price: price.toString(),
          down_payment: contract.down.toString(), principal: contract.principal.toString(), rate_bps: contract.rate, periods: contract.periods, period_days: 7, installment: contract.installment.toString(),
          outstanding: contract.principal.toString(), next_due_at: new Date(Date.now() + WEEK), idempotency_key: key }).execute();
        if (contract.kind === 'RESZLET') await t.updateTable('vehicles').set({ finance_lock: pid }).where('id', '=', v.id).execute();
        meta.contract = pid; meta.installment = contract.installment.toString(); meta.periods = contract.periods;
      }
      await this.c.rekey(t, v.id, ch.id, 'Új jármű');
      if (ownerInst) await t.updateTable('vehicle_keys').set({ kind: 'BERLES' }).where('vehicle_id', '=', v.id).where('revoked_at', 'is', null).execute();
      await this.c.k.assets.ownership(t, { assetType: 'VEHICLE', assetId: v.id, from: null, to: ownerInst || biz ? null : ch.id, kind: biz ? 'FLEET_PURCHASE' : 'STATE_PURCHASE', price, actor: u.id, note: contract ? `${contract.kind} ${meta.contract}` : biz ? `Flotta: ${biz.public_id}` : undefined });
      await this.c.k.assets.trade(t, { kind: 'STATE_VEHICLE', item: m.code, category: m.class, unitPrice: price, ref: v.plate, buyer: biz ? biz.public_id : ch.public_id, seller: 'AUTOKERESKEDES' });
      await this.c.log('auto.buy_new', u.id, 'vehicle', v.plate, { model: m.code, price: price.toString(), credit: credit.toString(), tradeIn: tradeVeh?.plate || null, financing: contract?.kind || null }, t);
      const result = { ok: true, replayed: false, ...meta, paid: due.toString(), tradeInCredit: credit.toString() };
      await t.insertInto('auto_ops').values({ key, result: JSON.stringify(result) }).execute();
      return result;
    });
  }

  // ---------- használtautó-piac (állami kereskedés készlete; a magánszemélyek közötti adásvétel a meglévő piactéren) ----------
  async usedList() {
    const rows = await this.db.selectFrom('used_car_stock as s').innerJoin('vehicles as v', 'v.id', 's.vehicle_id').innerJoin('vehicle_models as m', 'm.code', 'v.model_code')
      .select(['v.id', 'v.plate', 'v.model_year', 'v.mileage_km', 'v.condition_pct', 'v.engine_pct', 'v.body_pct', 'v.tires_pct', 'v.brakes_pct', 'v.color', 'm.hu_name', 'm.make', 'm.model', 'm.category', 'm.fuel_type', 's.price', 's.source', 's.listed_at'])
      .where('s.sold_at', 'is', null).orderBy('s.price').limit(200).execute();
    return { items: rows };
  }
  async buyUsed(u: AuthUser, vehicleId: string, d: { characterId: string; tradeIn?: string; financing?: Financing; idempotencyKey: string; expectedPrice?: string }) {
    if (!d.idempotencyKey) throw bad('KEY_REQUIRED', 'idempotencyKey kötelező.');
    return this.c.tx(async (t) => {
      const ch = await this.c.myChar(u, d.characterId, t);
      const key = `auto-used:${ch.id}:${d.idempotencyKey}`; await this.c.lock(t, key);
      const prev = await t.selectFrom('auto_ops').select(['result']).where('key', '=', key).executeTakeFirst(); if (prev) return { ...prev.result, replayed: true };
      await this.c.lock(t, `auto-used-veh:${vehicleId}`);   // párhuzamos vásárlás ugyanarra a járműre: egy nyer
      const s = await t.selectFrom('used_car_stock').selectAll().where('vehicle_id', '=', vehicleId).forUpdate().executeTakeFirst();
      if (!s || s.sold_at) throw conflict('ALREADY_SOLD', 'Ezt a járművet már eladták.');
      if (d.expectedPrice && d.expectedPrice !== String(s.price)) throw conflict('PRICE_CHANGED', 'Az ár változott.', { price: String(s.price) });
      const v = await this.c.vehicle(t, vehicleId, true); const inst = await this.lessor(t);
      if (v.owner_institution_id !== inst.id) throw conflict('NOT_IN_STOCK', 'A jármű nem a kereskedés készletében van.');
      const price = BigInt(s.price); let credit = 0n;
      if (d.tradeIn) credit = (await this.tradeIn(t, u, ch.id, d.tradeIn)).credit;
      let due = price - credit, contract: any = null;
      if (d.financing) {
        const f = d.financing; if (f.kind !== 'RESZLET') throw bad('BAD_FINANCING', 'Használt autóra csak részletfizetés.');
        const periods = Math.floor(Number(f.periods || 0)); const maxP = await this.c.int('auto_finance_max_periods'); if (periods < 4 || periods > maxP) throw bad('BAD_PERIODS', `A futamidő 4–${maxP} hét.`);
        const down = BigInt(f.downPayment || '0') + credit, minDown = (price * BigInt(await this.c.int('auto_installment_min_down_bps'))) / 10000n;
        if (down < minDown || down >= price) throw bad('DOWN_PAYMENT', `Az önrész ${minDown} NFt és a vételár között legyen.`);
        const rate = await this.c.int('auto_installment_rate_bps'); const principal = price - down;
        contract = { periods, rate, principal, installment: annuity(principal, rate, periods), down }; due = down - credit;
      }
      const tre = await this.c.treasury(t);
      const meta: any = { vehicleId: v.id, plate: v.plate };
      if (due > 0n) await this.c.post(t, { idempotencyKey: key, type: 'VEHICLE_SALE', reason: `Használt jármű – ${v.plate}${credit ? ' (beszámítással)' : ''}`, actorUserId: u.id, actorCharacterId: ch.id, metadata: meta,
        lines: [{ accountId: await this.c.payFrom(t, ch.id), amount: -due }, { accountId: tre.id, amount: due }] });
      else if (due < 0n) await this.c.post(t, { idempotencyKey: key, type: 'VEHICLE_SALE', reason: `Használt jármű – ${v.plate} (beszámítási különbözet)`, actorUserId: u.id, actorCharacterId: ch.id, metadata: meta,
        lines: [{ accountId: tre.id, amount: due }, { accountId: await this.c.payFrom(t, ch.id), amount: -due }] });
      await t.updateTable('vehicles').set({ owner_institution_id: null, owner_character_id: ch.id, holder_character_id: null }).where('id', '=', v.id).execute();
      await t.updateTable('used_car_stock').set({ sold_at: new Date() }).where('vehicle_id', '=', v.id).execute();
      if (contract) {
        const pid = await this.c.id(t, 'SZERZ'); meta.contract = pid; meta.installment = contract.installment.toString();
        await t.insertInto('vehicle_contracts').values({ public_id: pid, kind: 'RESZLET', vehicle_id: v.id, character_id: ch.id, provider: 'AUTOKERESKEDES', price: price.toString(), down_payment: contract.down.toString(),
          principal: contract.principal.toString(), rate_bps: contract.rate, periods: contract.periods, installment: contract.installment.toString(), outstanding: contract.principal.toString(), next_due_at: new Date(Date.now() + WEEK), idempotency_key: key }).execute();
        await t.updateTable('vehicles').set({ finance_lock: pid }).where('id', '=', v.id).execute();
      }
      await this.c.rekey(t, v.id, ch.id, 'Használtautó-vásárlás');
      await this.c.k.assets.ownership(t, { assetType: 'VEHICLE', assetId: v.id, from: null, to: ch.id, kind: 'USED_PURCHASE', price, actor: u.id, note: `Használtautó-kereskedés (${s.source})` });
      await this.c.log('auto.buy_used', u.id, 'vehicle', v.plate, { price: price.toString(), credit: credit.toString(), contract: meta.contract || null }, t);
      const result = { ok: true, replayed: false, ...meta, paid: due.toString(), tradeInCredit: credit.toString() };
      await t.insertInto('auto_ops').values({ key, result: JSON.stringify(result) }).execute();
      return result;
    });
  }

  // ---------- tesztvezetés és bérlés ----------
  private async fleetVehicle(t: any, m: any, purpose: string) {
    const inst = await this.lessor(t);
    const free = (await sql<any>`SELECT v.id FROM vehicles v WHERE v.model_code = ${m.code} AND v.owner_institution_id = ${inst.id} AND v.status = 'ACTIVE'
      AND NOT EXISTS (SELECT 1 FROM used_car_stock s WHERE s.vehicle_id = v.id AND s.sold_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM vehicle_contracts c WHERE c.vehicle_id = v.id AND c.status = 'ACTIVE') LIMIT 1 FOR UPDATE SKIP LOCKED`.execute(t)).rows[0];
    if (free) return this.c.vehicle(t, free.id, true);
    const v = await this.c.createVehicle(t, { model: m, owner: { institution: inst.id }, price: BigInt(m.price), fuelL: Number(m.tank_l) });
    await this.c.k.assets.ownership(t, { assetType: 'VEHICLE', assetId: v.id, from: null, to: null, kind: 'ADMIN', price: BigInt(m.price), actor: null, note: `Állami ${purpose}-flotta` });
    return this.c.vehicle(t, v.id, true);
  }
  async testDrive(u: AuthUser, d: { characterId: string; modelCode?: string; vehicleId?: string }) {
    return this.c.tx(async (t) => {
      const ch = await this.c.myChar(u, d.characterId, t);
      await this.c.lock(t, `auto-test:${ch.id}`);
      if (await t.selectFrom('vehicle_contracts').select('id').where('character_id', '=', ch.id).where('kind', '=', 'TESZTVEZETES').where('status', '=', 'ACTIVE').where('ends_at', '>', new Date()).executeTakeFirst())
        throw conflict('TEST_DRIVE_OPEN', 'Már van folyamatban lévő tesztvezetésed.');
      let v: any;
      if (d.vehicleId) { const s = await t.selectFrom('used_car_stock').select('vehicle_id').where('vehicle_id', '=', d.vehicleId).where('sold_at', 'is', null).executeTakeFirst(); if (!s) throw notFound('NOT_IN_STOCK', 'Nincs ilyen eladó jármű.'); v = await this.c.vehicle(t, s.vehicle_id, true); }
      else { const m = await this.model(t, d.modelCode || ''); if (!m.dealer_sold) throw forbidden('NOT_FOR_SALE', 'Ez a típus nem kapható.'); v = await this.fleetVehicle(t, m, 'bemutató'); }
      const min = await this.c.int('auto_test_drive_min'); const until = new Date(Date.now() + min * 60000);
      const pid = await this.c.id(t, 'TESZT');
      await t.insertInto('vehicle_contracts').values({ public_id: pid, kind: 'TESZTVEZETES', vehicle_id: v.id, character_id: ch.id, provider: 'AUTOKERESKEDES', ends_at: until }).execute();
      const kid = await this.c.id(t, 'KULCS');
      await t.insertInto('vehicle_keys').values({ public_id: kid, vehicle_id: v.id, holder_character_id: ch.id, kind: 'TESZTVEZETES', valid_until: until }).execute();
      return { ok: true, testDrive: pid, plate: v.plate, key: kid, validUntil: until, note: 'A fizikai tesztvezetés a játékadapterrel történik; a kulcs a lejáratkor automatikusan érvénytelen.' };
    });
  }
  async rent(u: AuthUser, d: { characterId: string; modelCode: string; days: number; idempotencyKey: string }) {
    const days = Math.floor(Number(d.days)); if (days < 1 || days > 30) throw bad('BAD_DAYS', '1–30 nap bérelhető.');
    return this.c.tx(async (t) => {
      const ch = await this.c.myChar(u, d.characterId, t);
      const key = `auto-rent:${ch.id}:${d.idempotencyKey}`; await this.c.lock(t, key);
      const prev = await t.selectFrom('vehicle_contracts').select(['public_id', 'vehicle_id']).where('idempotency_key', '=', key).executeTakeFirst(); if (prev) return { ok: true, replayed: true, contract: prev.public_id };
      const m = await this.model(t, d.modelCode); if (m.spec?.csak_intezmeny) throw forbidden('NOT_FOR_RENT', 'Szolgálati jármű nem bérelhető.');
      const daily = [BigInt(m.price) * BigInt(await this.c.int('auto_rental_bps_day')) / 10000n, await this.c.big('auto_rental_min_day')].reduce((a, b) => (a > b ? a : b));
      const deposit = (BigInt(m.price) * BigInt(await this.c.int('auto_rental_deposit_bps'))) / 10000n;
      const v = await this.fleetVehicle(t, m, 'bérautó');
      const pid = await this.c.id(t, 'BERL'); const until = new Date(Date.now() + days * 86400000);
      const tre = await this.c.treasury(t), from = await this.c.payFrom(t, ch.id);
      await this.c.post(t, { idempotencyKey: key, type: 'VEHICLE_RENTAL', reason: `Autóbérlés – ${v.plate}, ${days} nap + kaució`, actorUserId: u.id, actorCharacterId: ch.id, metadata: { contract: pid },
        lines: [{ accountId: from, amount: -(daily * BigInt(days) + deposit) }, { accountId: tre.id, amount: daily * BigInt(days) + deposit }] });
      await t.insertInto('vehicle_contracts').values({ public_id: pid, kind: 'BERLES', vehicle_id: v.id, character_id: ch.id, provider: 'BERBEADO', price: (daily * BigInt(days)).toString(), deposit: deposit.toString(), ends_at: until, idempotency_key: key }).execute();
      await t.insertInto('vehicle_contract_payments').values({ contract_id: (await t.selectFrom('vehicle_contracts').select('id').where('public_id', '=', pid).executeTakeFirstOrThrow()).id, seq: 0, kind: 'KAUCIO', amount: deposit.toString() }).execute();
      await t.insertInto('vehicle_keys').values({ public_id: await this.c.id(t, 'KULCS'), vehicle_id: v.id, holder_character_id: ch.id, kind: 'BERLES', valid_until: until }).execute();
      return { ok: true, replayed: false, contract: pid, plate: v.plate, until, paid: (daily * BigInt(days)).toString(), deposit: deposit.toString() };
    });
  }
  /** bérlés visszaadása: kaució vissza, a bérlés alatti karosszéria-/motorsérülés javítási költségével csökkentve */
  async rentReturn(u: AuthUser, ref: string, d: { characterId: string }) {
    return this.c.tx(async (t) => {
      const ch = await this.c.myChar(u, d.characterId, t);
      const k = await t.selectFrom('vehicle_contracts').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
      if (!k || k.character_id !== ch.id || k.kind !== 'BERLES') throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen bérlésed.');
      return this.closeRental(t, k, u.id);
    });
  }
  private async closeRental(t: any, k: any, actor: string | null) {
    if (k.status !== 'ACTIVE') return { ok: true, replayed: true };
    const v = await this.c.vehicle(t, k.vehicle_id, true);
    const dmg = Math.max(0, 100 - Number(v.body_pct)) + Math.max(0, 100 - Number(v.engine_pct));
    const deposit = BigInt(k.deposit); const charge = BigInt(Math.min(Number(deposit), Math.round(dmg * 3000)));
    const back = deposit - charge;
    if (back > 0n) {
      const tre = await this.c.treasury(t);
      await this.c.post(t, { idempotencyKey: `auto-rent-return:${k.id}`, type: 'DEPOSIT_REFUND', reason: `Bérlési kaució vissza – ${k.public_id}${charge ? ` (kárlevonás ${charge} NFt)` : ''}`, actorUserId: actor,
        lines: [{ accountId: tre.id, amount: -back }, { accountId: await this.c.payFrom(t, k.character_id), amount: back }] });
    }
    await t.insertInto('vehicle_contract_payments').values({ contract_id: k.id, seq: 1, kind: 'KAUCIO_VISSZA', amount: back.toString() }).onConflict((oc: any) => oc.doNothing()).execute();
    await t.updateTable('vehicle_contracts').set({ status: 'CLOSED', closed_at: new Date() }).where('id', '=', k.id).execute();
    await t.updateTable('vehicle_keys').set({ revoked_at: new Date(), revoke_reason: 'Bérlés vége' }).where('vehicle_id', '=', v.id).where('kind', '=', 'BERLES').where('revoked_at', 'is', null).execute();
    return { ok: true, refunded: back.toString(), damageCharge: charge.toString() };
  }

  // ---------- törlesztés, előtörlesztés, késedelem, visszavétel ----------
  private payerAcc(t: any, k: any) { return k.business_id ? this.c.k.business(k.business_id, t).then((b: any) => b.account_id) : this.c.payFrom(t, k.character_id); }
  private async receiver(t: any, k: any) { return k.kind === 'ALLAMI_LIZING' ? (await this.lessor(t)).account_id : (await this.c.treasury(t)).id; }
  /** egy esedékes részlet beszedése (ütemező vagy kézi). Idempotens: részletenként egy tétel. */
  async collect(contractId: string, manual = false, actor: string | null = null) {
    return this.c.tx(async (t) => {
      const k = await t.selectFrom('vehicle_contracts').selectAll().where('id', '=', contractId).forUpdate().executeTakeFirst();
      if (!k || k.status !== 'ACTIVE' || !['RESZLET', 'LIZING', 'ALLAMI_LIZING'].includes(k.kind)) return { skipped: true };
      if (!manual && new Date(k.next_due_at) > new Date()) return { skipped: 'not-due' };
      const seq = k.paid_periods + 1; const from = await this.payerAcc(t, k); const to = await this.receiver(t, k);
      const inst = BigInt(k.installment) > BigInt(k.outstanding) && k.kind === 'RESZLET' ? BigInt(k.outstanding) : BigInt(k.installment);
      const bal = await this.c.k.balance(from, t);
      if (bal < inst) {
        if (manual) throw bad('INSUFFICIENT_FUNDS', `Nincs fedezet a ${inst} NFt-s részletre.`);
        const grace = (await this.c.int('auto_grace_hours')) * 3600000;
        if (Date.now() < new Date(k.next_due_at).getTime() + grace) return { paid: false, inGrace: true };
        // elmaradt részlet: késedelmi díj, az esedékesség egy periódussal tolódik (a részlet a következő fordulóban esedékes) – a sorban álló zár miatt egyszer
        const fee = (inst * BigInt(await this.c.int('auto_late_fee_bps'))) / 10000n;
        await t.insertInto('vehicle_contract_payments').values({ contract_id: k.id, seq, kind: 'KESEDELMI_DIJ', amount: fee.toString(), due_at: k.next_due_at }).execute();
        const missed = k.missed + 1;
        await t.updateTable('vehicle_contracts').set({ missed, late_fees: (BigInt(k.late_fees) + fee).toString(), next_due_at: new Date(new Date(k.next_due_at).getTime() + k.period_days * 86400000) }).where('id', '=', k.id).execute();
        if (missed >= (await this.c.int('auto_repossess_after_missed'))) { await this.repossess(t, { ...k, missed }, actor); return { paid: false, repossessed: true }; }
        return { paid: false, late: true, lateFee: fee.toString() };
      }
      const lateFee = BigInt(k.late_fees);
      const e = await this.c.post(t, { idempotencyKey: `auto-inst:${k.id}:${seq}`, type: 'VEHICLE_FINANCE', reason: `${k.kind === 'RESZLET' ? 'Részlet' : 'Lízingdíj'} – ${k.public_id} ${seq}/${k.periods}${lateFee ? ' + késedelmi díj' : ''}`, actorUserId: actor,
        lines: [{ accountId: from, amount: -(inst + lateFee) }, { accountId: to, amount: inst + lateFee }] });
      await t.insertInto('vehicle_contract_payments').values({ contract_id: k.id, seq, kind: 'RESZLET', amount: inst.toString(), entry_id: e.id }).execute();
      const r = Number(k.rate_bps) / 10000 / 52; const interest = BigInt(Math.round(Number(k.outstanding) * r));
      const outstanding = BigInt(k.outstanding) - (inst - interest > 0n ? inst - interest : 0n);
      const paid = seq >= k.periods || (k.kind === 'RESZLET' && outstanding <= 0n);
      await t.updateTable('vehicle_contracts').set({ paid_periods: seq, outstanding: (outstanding > 0n ? outstanding : 0n).toString(), late_fees: '0', missed: 0, next_due_at: new Date(new Date(k.next_due_at).getTime() + k.period_days * 86400000),
        status: paid ? 'PAID' : 'ACTIVE', closed_at: paid ? new Date() : null }).where('id', '=', k.id).execute();
      if (paid && k.kind === 'RESZLET') await t.updateTable('vehicles').set({ finance_lock: null }).where('id', '=', k.vehicle_id).execute();
      return { paid: true, amount: (inst + lateFee).toString(), seq, contractPaid: paid };
    });
  }
  async payNext(u: AuthUser, ref: string, d: { characterId: string }) {
    const k = await this.contractOf(u, d.characterId, ref); return this.collect(k.id, true, u.id);
  }
  /** előtörlesztés: a fennálló tőke egyben (részletfizetésnél tehermentesít) */
  async prepay(u: AuthUser, ref: string, d: { characterId: string; idempotencyKey: string }) {
    const k0 = await this.contractOf(u, d.characterId, ref);
    return this.c.tx(async (t) => {
      const k = await t.selectFrom('vehicle_contracts').selectAll().where('id', '=', k0.id).forUpdate().executeTakeFirstOrThrow();
      if (k.status !== 'ACTIVE' || k.kind !== 'RESZLET') throw conflict('NOT_PREPAYABLE', 'Csak aktív részletfizetés törleszthető elő.');
      const amt = BigInt(k.outstanding) + BigInt(k.late_fees);
      const e = await this.c.post(t, { idempotencyKey: `auto-prepay:${k.id}`, type: 'VEHICLE_FINANCE', reason: `Előtörlesztés – ${k.public_id}`, actorUserId: u.id,
        lines: [{ accountId: await this.payerAcc(t, k), amount: -amt }, { accountId: await this.receiver(t, k), amount: amt }] });
      await t.insertInto('vehicle_contract_payments').values({ contract_id: k.id, seq: k.paid_periods + 1, kind: 'ELOTORLESZTES', amount: amt.toString(), entry_id: e.id }).execute();
      await t.updateTable('vehicle_contracts').set({ status: 'PAID', outstanding: '0', late_fees: '0', closed_at: new Date() }).where('id', '=', k.id).execute();
      await t.updateTable('vehicles').set({ finance_lock: null }).where('id', '=', k.vehicle_id).execute();
      return { ok: true, paid: amt.toString() };
    });
  }
  /** lízing / állami lízing kivásárlása a futamidő végén (maradványérték) */
  async buyout(u: AuthUser, ref: string, d: { characterId: string }) {
    const k0 = await this.contractOf(u, d.characterId, ref);
    return this.c.tx(async (t) => {
      const k = await t.selectFrom('vehicle_contracts').selectAll().where('id', '=', k0.id).forUpdate().executeTakeFirstOrThrow();
      if (!['LIZING', 'ALLAMI_LIZING'].includes(k.kind) || k.status !== 'PAID') throw conflict('NOT_BUYABLE', 'Kivásárlás a lízing utolsó díjának megfizetése után lehetséges.');
      const residual = k.kind === 'LIZING' ? (BigInt(k.price) * BigInt(await this.c.int('auto_lease_residual_bps'))) / 10000n : 1000n;
      await this.c.post(t, { idempotencyKey: `auto-buyout:${k.id}`, type: 'VEHICLE_SALE', reason: `Lízing kivásárlása – ${k.public_id}`, actorUserId: u.id,
        lines: [{ accountId: await this.payerAcc(t, k), amount: -residual }, { accountId: await this.receiver(t, k), amount: residual }] });
      await t.updateTable('vehicles').set({ owner_institution_id: null, owner_character_id: k.character_id, owner_business_id: k.business_id }).where('id', '=', k.vehicle_id).execute();
      await this.c.rekey(t, k.vehicle_id, k.character_id, 'Lízing kivásárlása');
      await this.c.k.assets.ownership(t, { assetType: 'VEHICLE', assetId: k.vehicle_id, from: null, to: k.character_id, kind: 'LEASE_BUYOUT', price: residual, actor: u.id });
      await t.updateTable('vehicle_contracts').set({ status: 'CLOSED' }).where('id', '=', k.id).execute();
      return { ok: true, paid: residual.toString() };
    });
  }
  /** szerződés szerinti visszavétel: a jármű az állami kereskedéshez kerül (használt készlet), minden kulcs visszavonva */
  private async repossess(t: any, k: any, actor: string | null) {
    const inst = await this.lessor(t); const v = await this.c.vehicle(t, k.vehicle_id, true);
    await t.updateTable('vehicles').set({ owner_character_id: null, owner_business_id: null, owner_institution_id: inst.id, finance_lock: null, holder_character_id: null }).where('id', '=', v.id).execute();
    await this.c.rekey(t, v.id, null, 'Szerződés szerinti visszavétel');
    await t.updateTable('vehicle_contracts').set({ status: 'REPOSSESSED', closed_at: new Date() }).where('id', '=', k.id).execute();
    if (v.owner_character_id) await this.c.k.assets.ownership(t, { assetType: 'VEHICLE', assetId: v.id, from: v.owner_character_id, to: null, kind: 'REPOSSESSION', price: 0n, actor, note: `Visszavétel – ${k.public_id}, ${k.missed} elmaradt részlet` });
    const value = await this.c.value(t, v);
    await t.insertInto('used_car_stock').values({ vehicle_id: v.id, price: (value > 0n ? value : 1n).toString(), source: 'VISSZAVETEL' }).onConflict((oc: any) => oc.column('vehicle_id').doUpdateSet({ price: value.toString(), source: 'VISSZAVETEL', sold_at: null, listed_at: new Date() })).execute();
    await this.c.log('auto.repossess', actor, 'vehicle', v.plate, { contract: k.public_id, missed: k.missed }, t);
  }
  private async contractOf(u: AuthUser, cid: string, ref: string) {
    const ch = await this.c.myChar(u, cid);
    const k = await this.db.selectFrom('vehicle_contracts').selectAll().where('public_id', '=', String(ref).toUpperCase()).executeTakeFirst();
    if (!k) throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen szerződés.');
    if (k.character_id !== ch.id) { if (!k.business_id) throw forbidden('NOT_YOURS', 'Ez nem a te szerződésed.'); await this.c.k.managed(u, cid, k.business_id); }
    return k;
  }
  async contracts(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    return { items: await this.db.selectFrom('vehicle_contracts as k').innerJoin('vehicles as v', 'v.id', 'k.vehicle_id').select(['k.public_id', 'k.kind', 'k.status', 'k.installment', 'k.periods', 'k.paid_periods', 'k.outstanding', 'k.next_due_at', 'k.ends_at', 'k.late_fees', 'k.missed', 'v.plate'])
      .where('k.character_id', '=', ch.id).orderBy('k.created_at', 'desc').limit(50).execute() };
  }
  /** ütemezett: esedékes részletek, lejárt bérlések és tesztvezetések */
  async tick() {
    const due = await this.db.selectFrom('vehicle_contracts').select('id').where('status', '=', 'ACTIVE').where('kind', 'in', ['RESZLET', 'LIZING', 'ALLAMI_LIZING']).where('next_due_at', '<=', new Date()).limit(500).execute();
    let n = 0; for (const k of due) { await this.collect(k.id).catch(() => null); n++; }
    const rentals = await this.db.selectFrom('vehicle_contracts').selectAll().where('status', '=', 'ACTIVE').where('kind', '=', 'BERLES').where('ends_at', '<=', new Date()).limit(200).execute();
    for (const k of rentals) await this.c.tx((t) => this.closeRental(t, k, null)).catch(() => null);
    const tests = await this.db.updateTable('vehicle_contracts').set({ status: 'CLOSED', closed_at: new Date() }).where('status', '=', 'ACTIVE').where('kind', '=', 'TESZTVEZETES').where('ends_at', '<=', new Date()).executeTakeFirst();
    return { collected: n, rentalsClosed: rentals.length, testDrivesClosed: Number(tests.numUpdatedRows) };
  }

  // ---------- roncsértékesítés ----------
  /** bontás: a jármű forgalomból kivonva (SCRAPPED); az állam a roncsértéket fizeti; ha bontó céget adsz meg, ő fizet, és bontott alkatrészt kap */
  async scrap(u: AuthUser, ref: string, d: { characterId: string; scrapyard?: string; siteId?: string; idempotencyKey: string }) {
    return this.c.tx(async (t) => {
      const { c, v } = await this.c.own(t, u, d.characterId, ref, true);
      const key = `auto-scrap:${v.id}`; await this.c.lock(t, key);
      if (v.status === 'SCRAPPED') return { ok: true, replayed: true };
      if (v.finance_lock || v.status !== 'ACTIVE') throw conflict('VEHICLE_ENCUMBERED', 'Finanszírozott, lefoglalt vagy körözött jármű nem bontható.');
      const wanted = await t.selectFrom('bolos').select('id').where('vehicle_id', '=', v.id).where('status', '=', 'ACTIVE').executeTakeFirst();
      if (wanted) throw conflict('WANTED', 'Körözött jármű nem bontható.');
      const value = (BigInt(v.model_price) * BigInt(await this.c.int('auto_scrap_bps'))) / 10000n;
      let payer = (await this.c.treasury(t)).id, buyer = 'ÁLLAMI ÁTVÉTEL';
      if (d.scrapyard) {
        const b = await this.c.k.business(d.scrapyard, t); const site = await this.c.k.site(String(d.siteId || ''), t);
        if (site.business_id !== b.id) throw bad('NOT_OUR_SITE', 'A telephely nem a bontóé.');
        payer = b.account_id; buyer = b.name;
        await this.c.k.addStock(t, site.id, 'BONTOTT_ALKATRESZ', BigInt(Math.max(1, Math.round(Number(v.condition_pct) / 20))), { reason: 'PURCHASE_IN', ref: ['scrap', v.plate], skipCapacity: true });
      }
      await this.c.post(t, { idempotencyKey: key, type: 'SCRAP', reason: `Roncsjármű átvétele – ${v.plate} (${buyer})`.slice(0, 200), actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: payer, amount: -value }, { accountId: await this.c.payFrom(t, c.id), amount: value }] });
      await t.updateTable('vehicles').set({ status: 'SCRAPPED', registration_status: 'DEREGISTERED', deregistered_at: new Date() }).where('id', '=', v.id).execute();
      await this.c.rekey(t, v.id, null, 'Bontás');
      await t.insertInto('vehicle_service_log').values({ vehicle_id: v.id, kind: 'BONTAS', odometer_km: v.mileage_km, note: `Bontás – ${buyer}`, cost: value.toString() }).execute();
      await this.c.k.assets.ownership(t, { assetType: 'VEHICLE', assetId: v.id, from: c.id, to: null, kind: 'SCRAP', price: value, actor: u.id, note: buyer });
      return { ok: true, paid: value.toString(), buyer };
    });
  }

  // ---------- állami kezdőautó-lízing (elkülönített költségvetési fedezettel) ----------
  async starterBudget(u: AuthUser, d: { period: string; amount: string; reason: string }) {
    if (!/^\d{4}-\d{2}$/.test(d.period)) throw bad('BAD_PERIOD', 'Időszak: ÉÉÉÉ-HH.');
    if (!d.reason || d.reason.length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező.');
    const amt = BigInt(d.amount); if (amt <= 0n) throw bad('BAD_AMOUNT', 'Pozitív összeg.');
    return this.c.tx(async (t) => {
      const inst = await this.lessor(t); const tre = await this.c.treasury(t);
      await this.c.post(t, { idempotencyKey: `starter-budget:${d.period}:${amt}:${Date.now()}`, type: 'GOV_BUDGET', reason: `Állami kezdőautó-lízing keret – ${d.period}`, actorUserId: u.id,
        lines: [{ accountId: tre.id, amount: -amt }, { accountId: inst.account_id, amount: amt }] });
      await t.insertInto('starter_lease_budget').values({ period: d.period, allocated: amt.toString() }).onConflict((oc: any) => oc.column('period').doUpdateSet({ allocated: sql`starter_lease_budget.allocated + ${amt.toString()}::bigint`, updated_at: new Date() })).execute();
      await this.c.log('auto.starter_budget', u.id, 'budget', d.period, { amount: amt.toString(), reason: d.reason }, t);
      return { ok: true };
    });
  }
  async starterLease(u: AuthUser, d: { characterId: string; idempotencyKey: string }) {
    if (!(await this.c.int('starter_lease_enabled'))) throw forbidden('PROGRAM_DISABLED', 'Az állami kezdőautó-program jelenleg nem elérhető.');
    return this.c.tx(async (t) => {
      const ch = await this.c.myChar(u, d.characterId, t);
      await this.c.lock(t, `starter-lease:${ch.id}`);
      const c = await t.selectFrom('characters').select(['created_at', 'user_id']).where('id', '=', ch.id).executeTakeFirstOrThrow();
      if (Date.now() - new Date(c.created_at).getTime() > (await this.c.int('starter_lease_max_char_age_days')) * 86400000) throw forbidden('NOT_ELIGIBLE', 'A program csak új karaktereknek szól.');
      const any = await sql<any>`SELECT 1 FROM vehicle_contracts k JOIN characters x ON x.id = k.character_id WHERE k.kind = 'ALLAMI_LIZING' AND x.user_id = ${c.user_id}`.execute(t);
      if (any.rows.length) throw conflict('ALREADY_USED', 'A programot fiókonként egyszer lehet igénybe venni.');
      const m = await this.model(t, (await this.c.json<any>('starter_lease_model'))?.code || 'PANNON_START');
      const period = new Date().toISOString().slice(0, 7);
      const b = await t.selectFrom('starter_lease_budget').selectAll().where('period', '=', period).forUpdate().executeTakeFirst();
      const cost = BigInt(m.price);
      if (!b || BigInt(b.allocated) - BigInt(b.committed) < cost) throw conflict('BUDGET_EXHAUSTED', 'A havi költségvetési keret elfogyott – próbáld a következő hónapban.');
      const inst = await this.lessor(t); const tre = await this.c.treasury(t);
      // a hatóság a kereten belül megvásárolja a járművet (valódi fedezet: intézményi számla → kincstár)
      const v = await this.c.createVehicle(t, { model: m, owner: { institution: inst.id }, price: cost, fuelL: Number(m.tank_l) });
      await this.c.post(t, { idempotencyKey: `starter-buy:${v.id}`, type: 'PROCUREMENT', reason: `Kezdőautó beszerzése – ${v.plate}`, lines: [{ accountId: inst.account_id, amount: -cost }, { accountId: tre.id, amount: cost }] });
      await t.updateTable('starter_lease_budget').set({ committed: (BigInt(b.committed) + cost).toString(), updated_at: new Date() }).where('period', '=', period).execute();
      const pid = await this.c.id(t, 'ALLIZ'); const weeks = await this.c.int('starter_lease_weeks');
      await t.insertInto('vehicle_contracts').values({ public_id: pid, kind: 'ALLAMI_LIZING', vehicle_id: v.id, character_id: ch.id, provider: 'ALLAM', price: cost.toString(), principal: cost.toString(),
        periods: weeks, installment: String(await this.c.int('starter_lease_weekly')), outstanding: cost.toString(), next_due_at: new Date(Date.now() + WEEK), idempotency_key: `starter:${ch.id}:${d.idempotencyKey}` }).execute();
      await t.insertInto('vehicle_keys').values({ public_id: await this.c.id(t, 'KULCS'), vehicle_id: v.id, holder_character_id: ch.id, kind: 'BERLES' }).execute();
      await this.c.log('auto.starter_lease', u.id, 'vehicle', v.plate, { contract: pid, model: m.code }, t);
      return { ok: true, contract: pid, plate: v.plate, weekly: String(await this.c.int('starter_lease_weekly')), weeks };
    });
  }

  // ---------- tulajdonosi: használt készlet feltöltése (régi, kopott járművek a katalógus REGI_HASZNALT / HASZNALT típusaiból) ----------
  async seedUsedStock(u: AuthUser, d: { count: number; reason: string }) {
    if (!d.reason || d.reason.length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező.');
    const n = Math.max(1, Math.min(50, Math.floor(Number(d.count))));
    return this.c.tx(async (t) => {
      const inst = await this.lessor(t);
      const models = await t.selectFrom('vehicle_models').selectAll().where('active', '=', true).where('price_tier', 'in', ['REGI_HASZNALT', 'HASZNALT']).execute();
      if (!models.length) throw conflict('NO_MODELS', 'Nincs használt kategóriájú típus.');
      const out = [];
      for (let i = 0; i < n; i++) {
        const m = models[i % models.length]; const age = 3 + (i * 7) % 15; const km = 60000 + ((i * 37919) % 220000);
        const wear = { engine: 55 + (i * 13) % 40, gearbox: 60 + (i * 7) % 35, brakes: 35 + (i * 17) % 60, tires: 30 + (i * 11) % 65, battery: 50 + (i * 5) % 45, body: 45 + (i * 19) % 50 };
        const v = await this.c.createVehicle(t, { model: m, owner: { institution: inst.id }, price: BigInt(m.price), year: new Date().getFullYear() - age, mileage: km, wear, fuelL: 8 });
        const full = await this.c.vehicle(t, v.id);
        const price = BigInt(m.price) * BigInt(70 + (i * 9) % 60) / 100n;   // a sávon belül állapot szerint
        await t.insertInto('used_car_stock').values({ vehicle_id: v.id, price: (price > 0n ? price : 1n).toString(), source: 'KESZLET' }).execute();
        out.push({ plate: full.plate, model: m.code, price: price.toString() });
      }
      await this.c.log('auto.used_stock', u.id, 'stock', 'USED', { count: n, reason: d.reason }, t);
      return { ok: true, items: out };
    });
  }
}
