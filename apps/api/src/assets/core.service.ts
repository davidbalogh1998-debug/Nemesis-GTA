import { Injectable } from '@nestjs/common';
import { sql, Transaction } from 'kysely';
import { randomInt } from 'crypto';
import { DbService } from '../db/db.service';
import { DB } from '../db/types';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { EconomyService } from '../economy/economy.service';

export type T = Transaction<DB>;
const L = 'ABCDEFGHIJKLMNOPRSTUVZ';
const VIN = 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789';
const pick = (s: string, n: number) => Array.from({ length: n }, () => s[randomInt(0, s.length)]).join('');

/**
 * Közös segédfüggvények a tulajdonrendszerhez: karakter-hozzáférés, számlák, azonosító-generálás, tárolók.
 * Fontos szabály: vagyontárgyakkal kizárólag a karakter saját játékosa rendelkezhet –
 * az adminisztrátori jog NEM ad lehetőséget más nevében vásárolni vagy eladni.
 */
@Injectable()
export class AssetsCore {
  constructor(public dbs: DbService, public eco: EconomyService) {}
  get db() { return this.dbs.db; }

  /** A karakter a bejelentkezett felhasználóé és aktív. */
  async myChar(u: AuthUser, cid: string, t?: T) {
    if (!cid) throw bad('CHARACTER_REQUIRED', 'Add meg a karaktert.');
    const c = await (t || this.db).selectFrom('characters').select(['id', 'public_id', 'user_id', 'status', 'first_name', 'last_name'])
      .where((eb) => eb.or([eb('public_id', '=', cid.toUpperCase()), eb(sql`id::text`, '=', cid)])).executeTakeFirst();
    if (!c || c.user_id !== u.id) throw forbidden('NOT_OWNER', 'Ez nem a te karaktered.');
    if (c.status !== 'ACTIVE') throw forbidden('CHARACTER_INACTIVE', 'A karakter nem aktív.');
    return { ...c, fullName: `${c.last_name} ${c.first_name}` };
  }
  async charByPublic(publicId: string, t?: T) {
    const c = await (t || this.db).selectFrom('characters').select(['id', 'public_id', 'status', 'first_name', 'last_name', 'user_id'])
      .where('public_id', '=', (publicId || '').trim().toUpperCase()).executeTakeFirst();
    if (!c || c.status === 'ARCHIVED' || c.status === 'DECEASED') throw notFound('RECIPIENT_NOT_FOUND', 'Nincs ilyen aktív állampolgár.');
    return { ...c, fullName: `${c.last_name} ${c.first_name}` };
  }
  async account(t: T | undefined, charId: string, kind: 'CASH' | 'CHECKING') {
    const a = await (t || this.db).selectFrom('ledger_accounts').select(['id', 'balance']).where('owner_type', '=', 'CHARACTER').where('owner_id', '=', charId).where('kind', '=', kind).executeTakeFirst();
    if (!a) throw notFound('ACCOUNT_NOT_FOUND', 'A karakternek nincs ilyen számlája.');
    return a;
  }
  /** Azonos idempotencia-kulcsú párhuzamos kérések sorba állítása (a második már a kész eredményt látja). */
  async keyLock(t: T, key: string) { await sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`.execute(t); }
  sys(kind: 'TREASURY' | 'TAX_REVENUE', t?: T) { return this.eco.systemAccount(kind, t); }

  async seqId(t: T, seq: string, prefix: string, pad = 6) {
    const n = (await sql<{ n: string }>`SELECT nextval(${seq}::regclass)::text AS n`.execute(t)).rows[0].n;
    return `${prefix}-${n.padStart(pad, '0')}`;
  }
  /** Új formátumú magyar rendszám: AA BC-123 (egyedi). */
  async plate(t: T) {
    for (let i = 0; i < 50; i++) {
      const p = `${pick(L, 2)} ${pick(L, 2)}-${String(randomInt(0, 1000)).padStart(3, '0')}`;
      if (!(await t.selectFrom('vehicles').select('id').where('plate', '=', p).executeTakeFirst())) return p;
    }
    throw new Error('Nem sikerült egyedi rendszámot generálni.');
  }
  async vin(t: T) {
    for (let i = 0; i < 20; i++) { const v = 'NMS' + pick(VIN, 14); if (!(await t.selectFrom('vehicles').select('id').where('vin', '=', v).executeTakeFirst())) return v; }
    throw new Error('Nem sikerült egyedi alvázszámot generálni.');
  }
  async regNo(t: T) {
    for (let i = 0; i < 20; i++) { const v = pick('ABCDEFGHJKLMNPRSTUVZ', 2) + String(randomInt(0, 1e6)).padStart(6, '0'); if (!(await t.selectFrom('vehicles').select('id').where('registration_no', '=', v).executeTakeFirst())) return v; }
    throw new Error('Nem sikerült egyedi forgalmi számot generálni.');
  }
  serial() { return 'TRG-' + pick(VIN, 10); }

  /** Tároló lekérése vagy létrehozása (karakter: 30 kg, ingatlan: tárolókapacitás, jármű: csomagtartó). */
  async container(t: T, kind: 'CHARACTER' | 'PROPERTY' | 'VEHICLE', refId: string) {
    const ex = await t.selectFrom('containers').selectAll().where('kind', '=', kind).where('ref_id', '=', refId).executeTakeFirst();
    if (ex) return ex;
    let cap = 30000n;
    if (kind === 'PROPERTY') cap = BigInt((await t.selectFrom('properties').select('storage_capacity_g').where('id', '=', refId).executeTakeFirstOrThrow()).storage_capacity_g);
    if (kind === 'VEHICLE') cap = BigInt((await t.selectFrom('vehicles').innerJoin('vehicle_models as m', 'm.code', 'vehicles.model_code').select('m.trunk_capacity_g').where('vehicles.id', '=', refId).executeTakeFirstOrThrow()).trunk_capacity_g);
    await t.insertInto('containers').values({ kind, ref_id: refId, capacity_g: cap.toString() }).onConflict((oc) => oc.columns(['kind', 'ref_id']).doNothing()).execute();
    return t.selectFrom('containers').selectAll().where('kind', '=', kind).where('ref_id', '=', refId).executeTakeFirstOrThrow();
  }

  /** A karakter által hozzáférhető tárolók: saját magán, saját/bérelt ingatlanok, saját járművek. */
  async accessibleContainerRefs(charId: string, t?: T) {
    const db = t || this.db;
    const props = await db.selectFrom('properties').select('id').where('owner_character_id', '=', charId).execute();
    const rented = await db.selectFrom('leases').select('property_id').where('tenant_character_id', '=', charId).where('status', '=', 'ACTIVE').execute();
    const vehs = await db.selectFrom('vehicles').select('id').where('owner_character_id', '=', charId).where('status', '=', 'ACTIVE').execute();
    return [{ kind: 'CHARACTER' as const, ref: charId }, ...props.map((p) => ({ kind: 'PROPERTY' as const, ref: p.id })),
      ...rented.map((p) => ({ kind: 'PROPERTY' as const, ref: p.property_id })), ...vehs.map((v) => ({ kind: 'VEHICLE' as const, ref: v.id }))];
  }
  async canUseContainer(charId: string, containerId: string, t: T) {
    const c = await t.selectFrom('containers').selectAll().where('id', '=', containerId).executeTakeFirst();
    if (!c) return null;
    const refs = await this.accessibleContainerRefs(charId, t);
    return refs.some((r) => r.kind === c.kind && r.ref === c.ref_id) ? c : null;
  }
  async containerWeight(t: T, containerId: string) {
    const r = await sql<{ w: string }>`SELECT COALESCE(SUM(i.quantity * c.weight_g),0)::text AS w FROM item_instances i JOIN item_catalog c ON c.code=i.item_code WHERE i.container_id=${containerId}`.execute(t);
    return BigInt(r.rows[0].w);
  }

  async ownership(t: T, o: { assetType: 'VEHICLE' | 'PROPERTY'; assetId: string; from: string | null; to: string | null; kind: string; price?: bigint; entryId?: string | null; actor?: string | null; note?: string }) {
    if (o.assetType === 'VEHICLE') {   // CORE 10.0: finanszírozással terhelt jármű nem ruházható át játékosok között; átruházáskor a régi kulcsok érvényüket vesztik
      const v = await sql<any>`SELECT finance_lock FROM vehicles WHERE id = ${o.assetId}`.execute(t).then((r) => r.rows[0]);
      if (v?.finance_lock && ['MARKET_SALE', 'GIFT', 'TRADE_IN', 'USED_PURCHASE'].includes(o.kind)) throw conflict('VEHICLE_ENCUMBERED', `A jármű finanszírozással terhelt (${v.finance_lock}) – a szerződés lezárásáig nem ruházható át.`);
      await sql`UPDATE vehicle_keys SET revoked_at = now(), revoke_reason = ${'Tulajdonosváltás: ' + o.kind} WHERE vehicle_id = ${o.assetId} AND revoked_at IS NULL`.execute(t);
      if (o.to) await sql`INSERT INTO vehicle_keys(public_id, vehicle_id, holder_character_id, kind) VALUES ('KULCS-' || lpad(nextval('auto_seq')::text, 7, '0'), ${o.assetId}, ${o.to}, 'MESTER')`.execute(t);
    }
    await t.insertInto('ownership_history').values({ asset_type: o.assetType, asset_id: o.assetId, from_character_id: o.from, to_character_id: o.to, kind: o.kind,
      price: (o.price || 0n).toString(), entry_id: o.entryId || null, actor_user_id: o.actor || null, note: o.note || null }).execute();
  }

  /** Teljesült ügylet rögzítése az árindexekhez (trade_events). */
  async trade(t: T, e: { kind: string; item?: string | null; category?: string | null; qty?: number; unitPrice: bigint; ref?: string; buyer?: string; seller?: string }) {
    const q = BigInt(e.qty || 1);
    await t.insertInto('trade_events').values({ kind: e.kind, item_code: e.item || null, category: e.category || null, quantity: q.toString(), unit_price: e.unitPrice.toString(), total: (e.unitPrice * q).toString(),
      ref_key: e.ref || null, buyer_ref: e.buyer || null, seller_ref: e.seller || null }).execute();
  }
  /** Piaci érték: katalógusár × állapot × futásteljesítmény szerinti értékvesztés (min. 30%). */
  vehicleValue(price: bigint, conditionPct: number, mileage: bigint) {
    const dep = Math.max(30, 100 - Math.floor(Number(mileage) / 3000));
    return (price * BigInt(Math.max(10, conditionPct)) * BigInt(dep)) / 10000n;
  }
}
