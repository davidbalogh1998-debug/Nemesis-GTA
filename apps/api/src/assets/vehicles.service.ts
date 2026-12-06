import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AssetsCore } from './core.service';
import { LedgerService } from '../economy/ledger.service';
import { AuditService } from '../common/audit.service';
import { SettingsService } from '../common/settings.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

export const COLORS = ['Fekete', 'Fehér', 'Ezüst', 'Szürke', 'Piros', 'Kék', 'Zöld', 'Sárga', 'Narancs', 'Bordó', 'Barna', 'Arany'];

@Injectable()
export class VehiclesService {
  constructor(private core: AssetsCore, private ledger: LedgerService, private audit: AuditService, private settings: SettingsService) {}
  private get db() { return this.core.db; }

  catalog() {
    return this.db.selectFrom('vehicle_models').selectAll().where('active', '=', true).orderBy('price').execute()
      .then((r) => r.map((m) => ({ code: m.code, make: m.make, model: m.model, name: `${m.make} ${m.model}`, class: m.class, price: m.price, seats: m.seats, trunkKg: Number(m.trunk_capacity_g) / 1000 })));
  }

  shape(v: any) {
    const value = this.core.vehicleValue(BigInt(v.price), v.condition_pct, BigInt(v.mileage_km));
    return { id: v.id, plate: v.plate, vin: v.vin, registrationNo: v.registration_no, model: { code: v.model_code, name: `${v.make} ${v.model}`, class: v.class },
      color: v.color, conditionPct: v.condition_pct, mileageKm: v.mileage_km, insuredUntil: v.insured_until, insured: !!v.insured_until && new Date(v.insured_until) >= new Date(new Date().toDateString()),
      status: v.status, garage: v.garage_public_id ? { id: v.garage_property_id, publicId: v.garage_public_id, name: v.garage_name } : null,
      purchasePrice: v.purchase_price, marketValue: value.toString(), listingId: v.listing_id || null, createdAt: v.created_at };
  }
  private base() {
    return this.db.selectFrom('vehicles as v').innerJoin('vehicle_models as m', 'm.code', 'v.model_code')
      .leftJoin('properties as p', 'p.id', 'v.garage_property_id').leftJoin('map_locations as l', 'l.id', 'p.location_id')
      .leftJoin('market_listings as ml', (j) => j.onRef('ml.asset_id', '=', 'v.id').on('ml.asset_type', '=', 'VEHICLE').on('ml.status', '=', 'ACTIVE'))
      .select(['v.id', 'v.plate', 'v.vin', 'v.registration_no', 'v.model_code', 'v.color', 'v.condition_pct', 'v.mileage_km', 'v.insured_until', 'v.status', 'v.purchase_price', 'v.created_at',
        'v.garage_property_id', 'v.owner_character_id', 'm.make', 'm.model', 'm.class', 'm.price', 'p.public_id as garage_public_id', 'l.name as garage_name', 'ml.public_id as listing_id']);
  }

  async mine(u: AuthUser, cid: string) {
    const c = await this.core.myChar(u, cid);
    const rows = await this.base().where('v.owner_character_id', '=', c.id).where('v.status', '!=', 'SCRAPPED').orderBy('v.created_at', 'desc').execute();
    return { items: rows.map((r) => this.shape(r)) };
  }

  async get(u: AuthUser, cid: string, id: string) {
    const c = await this.core.myChar(u, cid);
    const v = await this.base().where('v.id', '=', id).executeTakeFirst();
    if (!v || v.owner_character_id !== c.id) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen járműved.');
    const history = await this.db.selectFrom('ownership_history as h').leftJoin('characters as f', 'f.id', 'h.from_character_id').leftJoin('characters as t', 't.id', 'h.to_character_id')
      .select(['h.kind', 'h.price', 'h.created_at', 'f.public_id as from_id', 't.public_id as to_id']).where('h.asset_type', '=', 'VEHICLE').where('h.asset_id', '=', id).orderBy('h.id').execute();
    return { ...this.shape(v), history: history.map((h) => ({ kind: h.kind, price: h.price, at: h.created_at, from: h.from_id || 'Autókereskedés / állam', to: h.to_id || 'Állam' })) };
  }

  /** Új jármű vásárlása autókereskedésből. Az árat a szerver a katalógusból veszi – a kliens nem küldhet árat. */
  async buyFromDealer(u: AuthUser, d: { characterId: string; modelCode: string; color?: string; idempotencyKey: string; expectedPrice?: string }) {
    const c = await this.core.myChar(u, d.characterId);
    const color = d.color && COLORS.includes(d.color) ? d.color : 'Fekete';
    const ledgerKey = `veh-buy:${c.id}:${d.idempotencyKey}`;
    return this.core.dbs.tx(async (t) => {
      await this.core.keyLock(t, ledgerKey);
      const prev = await t.selectFrom('journal_entries').select(['id', 'metadata']).where('idempotency_key', '=', ledgerKey).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, vehicleId: prev.metadata?.vehicleId, entryId: prev.id };
      const m = await t.selectFrom('vehicle_models').selectAll().where('code', '=', d.modelCode).where('active', '=', true).executeTakeFirst();
      if (!m) throw notFound('MODEL_NOT_FOUND', 'Nincs ilyen típus a katalógusban.');
      if (d.expectedPrice && d.expectedPrice !== m.price) throw conflict('PRICE_CHANGED', 'Az ár időközben megváltozott – frissítsd az oldalt.', { price: m.price });
      const price = BigInt(m.price);
      const buyer = await this.core.account(t, c.id, 'CHECKING'); const tre = await this.core.sys('TREASURY', t);
      const [plate, vin, reg] = [await this.core.plate(t), await this.core.vin(t), await this.core.regNo(t)];
      const v = await t.insertInto('vehicles').values({ plate, vin, registration_no: reg, model_code: m.code, owner_character_id: c.id, color, purchase_price: price.toString() }).returning(['id']).executeTakeFirstOrThrow();
      const e = await this.ledger.post({ idempotencyKey: ledgerKey, type: 'PURCHASE', reason: `Gépjármű vásárlása – ${m.make} ${m.model} (${plate})`, actorUserId: u.id, actorCharacterId: c.id,
        metadata: { vehicleId: v.id, plate, model: m.code }, lines: [{ accountId: buyer.id, amount: -price }, { accountId: tre.id, amount: price }] }, t);
      await this.core.ownership(t, { assetType: 'VEHICLE', assetId: v.id, from: null, to: c.id, kind: 'STATE_PURCHASE', price, entryId: e.id, actor: u.id });
      await this.core.container(t, 'VEHICLE', v.id);
      await this.core.trade(t, { kind: 'STATE_VEHICLE', item: m.code, category: m.class, unitPrice: price, ref: plate, buyer: c.public_id, seller: 'AUTOKERESKEDES' });
      await this.audit.log('vehicle.purchase', { actor: u.id, targetType: 'vehicle', targetId: plate, data: { model: m.code, price } }, t);
      return { ok: true, replayed: false, vehicleId: v.id, plate, entryId: e.id };
    });
  }

  /** Tulajdonátruházás pénzmozgás nélkül (ajándékozás). Hirdetett jármű nem adható át. */
  async gift(u: AuthUser, id: string, d: { characterId: string; to: string; note?: string }) {
    const c = await this.core.myChar(u, d.characterId);
    return this.core.dbs.tx(async (t) => {
      const v = await sql<any>`SELECT id, plate, owner_character_id, status FROM vehicles WHERE id=${id} FOR UPDATE`.execute(t).then((r) => r.rows[0]);
      if (!v || v.owner_character_id !== c.id) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen járműved.');
      if (v.status !== 'ACTIVE') throw bad('VEHICLE_INACTIVE', 'Lefoglalt vagy bontott jármű nem adható át.');
      const listed = await t.selectFrom('market_listings').select('id').where('asset_type', '=', 'VEHICLE').where('asset_id', '=', id).where('status', '=', 'ACTIVE').executeTakeFirst();
      if (listed) throw conflict('LISTED', 'A jármű meg van hirdetve a piactéren – előbb vond vissza a hirdetést.');
      const to = await this.core.charByPublic(d.to, t);
      if (to.id === c.id) throw bad('SELF', 'Saját magadnak nem adhatod át.');
      await t.updateTable('vehicles').set({ owner_character_id: to.id, garage_property_id: null, version: sql`version + 1` }).where('id', '=', id).execute();
      await this.core.ownership(t, { assetType: 'VEHICLE', assetId: id, from: c.id, to: to.id, kind: 'GIFT', actor: u.id, note: d.note });
      await this.audit.log('vehicle.gift', { actor: u.id, targetType: 'vehicle', targetId: v.plate, data: { from: c.public_id, to: to.public_id } }, t);
      return { ok: true, to: `${to.fullName} (${to.public_id})` };
    });
  }

  /** Garázsba állítás: saját vagy bérelt ingatlan garázsa, kapacitás-ellenőrzéssel. propertyId=null → utcán parkol. */
  async park(u: AuthUser, id: string, d: { characterId: string; propertyId?: string | null }) {
    const c = await this.core.myChar(u, d.characterId);
    return this.core.dbs.tx(async (t) => {
      const v = await t.selectFrom('vehicles').select(['id', 'owner_character_id']).where('id', '=', id).forUpdate().executeTakeFirst();
      if (!v || v.owner_character_id !== c.id) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen járműved.');
      if (!d.propertyId) { await t.updateTable('vehicles').set({ garage_property_id: null }).where('id', '=', id).execute(); return { ok: true, garage: null }; }
      const p = await sql<any>`SELECT id, public_id, owner_character_id, garage_capacity FROM properties WHERE id::text=${d.propertyId} OR public_id=${d.propertyId} FOR UPDATE`.execute(t).then((r) => r.rows[0]);
      if (!p) throw notFound('PROPERTY_NOT_FOUND', 'Nincs ilyen ingatlan.');
      const tenant = await t.selectFrom('leases').select('id').where('property_id', '=', p.id).where('tenant_character_id', '=', c.id).where('status', '=', 'ACTIVE').executeTakeFirst();
      if (p.owner_character_id !== c.id && !tenant) throw forbidden('NO_ACCESS', 'Ehhez a garázshoz nincs jogosultságod.');
      const used = await t.selectFrom('vehicles').select((eb) => eb.fn.countAll<string>().as('n')).where('garage_property_id', '=', p.id).where('id', '!=', id).executeTakeFirstOrThrow();
      if (+used.n >= p.garage_capacity) throw bad('GARAGE_FULL', `A garázs megtelt (${p.garage_capacity} hely).`);
      await t.updateTable('vehicles').set({ garage_property_id: p.id }).where('id', '=', id).execute();
      return { ok: true, garage: p.public_id };
    });
  }

  /** CORE 10.1: az értékarányos díjat az automotive modul adja (statikus horog, körkörös DI nélkül); ha nincs, a régi fix napidíj */
  static kgfbDaily?: (t: any, vehicleId: string) => Promise<bigint | null>;
  /** Kötelező biztosítás megkötése/meghosszabbítása napidíj × nap, az Államkincstárba. */
  async insure(u: AuthUser, id: string, d: { characterId: string; days: number; idempotencyKey: string }) {
    const c = await this.core.myChar(u, d.characterId);
    if (!Number.isInteger(d.days) || d.days < 1 || d.days > 365) throw bad('BAD_DAYS', '1 és 365 nap között köthető biztosítás.');
    const daily = await this.settings.big('vehicle_insurance_daily');
    const key = `veh-ins:${id}:${d.idempotencyKey}`;
    return this.core.dbs.tx(async (t) => {
      await this.core.keyLock(t, key);
      if (await t.selectFrom('journal_entries').select('id').where('idempotency_key', '=', key).executeTakeFirst()) return { ok: true, replayed: true };
      const v = await t.selectFrom('vehicles').select(['id', 'plate', 'owner_character_id', 'insured_until']).where('id', '=', id).forUpdate().executeTakeFirst();
      if (!v || v.owner_character_id !== c.id) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen járműved.');
      const vd = VehiclesService.kgfbDaily ? await VehiclesService.kgfbDaily(t, id) : null;
      const amount = (vd ?? daily) * BigInt(d.days);
      const from = new Date(Math.max(Date.now(), v.insured_until ? new Date(v.insured_until).getTime() + 86400000 : 0));
      const until = new Date(from.getTime() + (d.days - 1) * 86400000).toISOString().slice(0, 10);
      if (amount > 0n) {
        const acc = await this.core.account(t, c.id, 'CHECKING'); const tre = await this.core.sys('TREASURY', t);
        await this.ledger.post({ idempotencyKey: key, type: 'INSURANCE', reason: `Kötelező gépjármű-felelősségbiztosítás – ${v.plate} (${d.days} nap)`, actorUserId: u.id, actorCharacterId: c.id,
          metadata: { vehicleId: id, until }, lines: [{ accountId: acc.id, amount: -amount }, { accountId: tre.id, amount }] }, t);
      }
      await t.updateTable('vehicles').set({ insured_until: until }).where('id', '=', id).execute();
      return { ok: true, replayed: false, insuredUntil: until, paid: amount.toString() };
    });
  }
}
