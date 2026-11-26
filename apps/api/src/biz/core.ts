import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DbService } from '../db/db.service';
import { LedgerService, EntryInput } from '../economy/ledger.service';
import { EconomyService } from '../economy/economy.service';
import { SettingsService } from '../common/settings.service';
import { AuditService } from '../common/audit.service';
import { AssetsCore, T } from '../assets/core.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, forbidden, notFound } from '../common/errors';
import { config } from '../config/config';

export type { T };
export const SHOP_TYPES: Record<string, string> = { ELELMISZER: 'Élelmiszerbolt', BENZINKUT: 'Benzinkút', AUTOKERESKEDES: 'Autókereskedés', AUTOSZERVIZ: 'Autószerviz', RUHAZAT: 'Ruházati üzlet',
  ELEKTRONIKA: 'Elektronikai üzlet', ETTEREM: 'Étterem', SZORAKOZOHELY: 'Szórakozóhely', GYOGYSZERTAR: 'Gyógyszertár', EPITOANYAG: 'Építőanyag-kereskedés' };
export const LEGAL_FORMS: Record<string, string> = { EV: 'Egyéni vállalkozás', KFT: 'Korlátolt felelősségű társaság', BT: 'Betéti társaság', ZRT: 'Zártkörűen működő részvénytársaság' };
export const SITE_KINDS: Record<string, string> = { HQ: 'Székhely', WAREHOUSE: 'Raktár', FACTORY: 'Üzem', SHOP: 'Üzlet', OFFICE: 'Iroda', FARM: 'Gazdaság' };

/**
 * A Living Economy közös alapjai: cég-hozzáférés, céges számla, készletmozgás (sorzárolással, naplózva),
 * kereskedelmi események rögzítése (az árindex alapja), játékidő.
 */
@Injectable()
export class BizCore {
  constructor(public dbs: DbService, public ledger: LedgerService, public eco: EconomyService, public settings: SettingsService, public audit: AuditService, public assets: AssetsCore) {}
  get db() { return this.dbs.db; }

  // ---------- játékidő ----------
  /** Szerveroldali játékidő: a GAME_TIME_EPOCH valós időpont óta eltelt idő GAME_TIME_SCALE-szerese (az epoch-kor a játékidő = valós idő). */
  gameTime(now = Date.now()) {
    const epoch = config.gameEpoch;
    const g = new Date(epoch + (now - epoch) * config.timeScale);
    return { scale: config.timeScale, real: new Date(now).toISOString(), game: g.toISOString(), gameLocal: g.toLocaleString('hu-HU', { timeZone: 'Europe/Budapest' }) };
  }

  // ---------- karakter, cég ----------
  myChar(u: AuthUser, cid: string, t?: T) { return this.assets.myChar(u, cid, t); }
  async business(id: string, t?: T, lock = false) {
    let q = (t || this.db).selectFrom('businesses').selectAll().where((eb) => eb.or([eb(sql`id::text`, '=', id), eb('public_id', '=', (id || '').toUpperCase())]));
    if (lock) q = q.forUpdate();
    const b = await q.executeTakeFirst();
    if (!b) throw notFound('BUSINESS_NOT_FOUND', 'Nincs ilyen vállalkozás.');
    return b;
  }
  /** A karakter a cég tagja (tulajdonos / ügyvezető)? manage=true esetén ügyvezetői jog kell. */
  async member(businessId: string, charId: string, manage = false, t?: T) {
    const m = await (t || this.db).selectFrom('business_members').selectAll().where('business_id', '=', businessId).where('character_id', '=', charId).executeTakeFirst();
    if (!m || (manage && !m.is_manager)) throw forbidden(manage ? 'NOT_MANAGER' : 'NOT_MEMBER', manage ? 'Ehhez a cég ügyvezetőjének kell lenned.' : 'Nem vagy ennek a cégnek a tagja.');
    return m;
  }
  /** Bejelentkezett játékos saját karakterével, ügyvezetőként, aktív cégben. */
  async managed(u: AuthUser, cid: string, bid: string, t?: T, lock = false) {
    const c = await this.myChar(u, cid, t);
    const b = await this.business(bid, t, lock);
    await this.member(b.id, c.id, true, t);
    if (b.status !== 'ACTIVE') throw forbidden('BUSINESS_INACTIVE', 'A vállalkozás nem aktív (felfüggesztett vagy megszüntetett).');
    return { c, b };
  }
  sys(kind: 'TREASURY' | 'TAX_REVENUE' | 'ESCROW', t?: T) {
    return (t || this.db).selectFrom('ledger_accounts').selectAll().where('owner_id', 'is', null).where('kind', '=', kind).executeTakeFirstOrThrow();
  }
  charAccount(t: T | undefined, charId: string, kind: 'CASH' | 'CHECKING') { return this.assets.account(t, charId, kind); }
  async balance(accountId: string, t?: T) { return BigInt((await (t || this.db).selectFrom('ledger_accounts').select('balance').where('id', '=', accountId).executeTakeFirstOrThrow()).balance); }
  post(e: EntryInput, t?: T) { return this.ledger.post(e, t); }
  keyLock(t: T, key: string) { return this.assets.keyLock(t, key); }
  async done(t: T, key: string) { return !!(await t.selectFrom('journal_entries').select('id').where('idempotency_key', '=', key).executeTakeFirst()); }
  seqId(t: T, seq: string, prefix: string) { return this.assets.seqId(t, seq, prefix); }

  async bps(key: string) { return this.settings.big(key); }
  pct(amount: bigint, bps: bigint) { return (amount * bps) / 10000n; }

  // ---------- készlet ----------
  async site(siteId: string, t?: T) {
    const s = await (t || this.db).selectFrom('business_sites as s').innerJoin('map_locations as l', 'l.id', 's.location_id')
      .select(['s.id', 's.business_id', 's.kind', 's.name', 's.capacity_kg', 's.active', 's.location_id', 'l.public_id as location_public_id', 'l.address', 'l.x', 'l.y', 'l.district'])
      .where((eb) => eb.or([eb(sql`s.id::text`, '=', siteId), eb('l.public_id', '=', siteId)])).executeTakeFirst();
    if (!s) throw notFound('SITE_NOT_FOUND', 'Nincs ilyen telephely.');
    return s;
  }
  async siteWeight(t: T, siteId: string) {
    const r = await sql<{ w: string }>`SELECT COALESCE(SUM(s.quantity * c.weight_g),0)::text AS w FROM stock s JOIN item_catalog c ON c.code=s.item_code WHERE s.site_id=${siteId}`.execute(t);
    return BigInt(r.rows[0].w);
  }
  /** Készlet növelése (kapacitás-ellenőrzéssel), mozgásnapló. */
  async addStock(t: T, siteId: string, item: string, qty: bigint, o: { reason: string; ref?: [string, string]; unitCost?: bigint; quality?: number; actor?: string | null; skipCapacity?: boolean }) {
    if (qty <= 0n) throw bad('BAD_QTY', 'Érvénytelen mennyiség.');
    const site = await t.selectFrom('business_sites').select(['id', 'capacity_kg']).where('id', '=', siteId).forUpdate().executeTakeFirstOrThrow();
    const cat = await t.selectFrom('item_catalog').select(['weight_g', 'name']).where('code', '=', item).executeTakeFirst();
    if (!cat) throw notFound('ITEM_NOT_FOUND', `Ismeretlen termék: ${item}`);
    if (!o.skipCapacity) {
      const w = await this.siteWeight(t, siteId);
      if (w + BigInt(cat.weight_g) * qty > BigInt(site.capacity_kg) * 1000n) throw bad('SITE_CAPACITY', `A telephely tárolókapacitása (${site.capacity_kg} kg) nem elég.`);
    }
    const cur = await t.selectFrom('stock').selectAll().where('site_id', '=', siteId).where('item_code', '=', item).forUpdate().executeTakeFirst();
    const q0 = cur ? BigInt(cur.quantity) : 0n, newQ = q0 + qty;
    const uc = o.unitCost ?? 0n;
    const avg = newQ > 0n ? (BigInt(cur?.avg_cost || 0) * q0 + uc * qty) / newQ : 0n;
    const quality = cur ? Math.round((Number(cur.quality) * Number(q0) + (o.quality ?? Number(cur.quality)) * Number(qty)) / Number(newQ)) : (o.quality ?? 80);
    if (cur) await t.updateTable('stock').set({ quantity: newQ.toString(), avg_cost: avg.toString(), quality, updated_at: new Date() }).where('site_id', '=', siteId).where('item_code', '=', item).execute();
    else await t.insertInto('stock').values({ site_id: siteId, item_code: item, quantity: newQ.toString(), avg_cost: avg.toString(), quality }).execute();
    await t.insertInto('stock_movements').values({ site_id: siteId, item_code: item, delta: qty.toString(), balance_after: newQ.toString(), reason: o.reason, ref_type: o.ref?.[0] || null, ref_id: o.ref?.[1] || null, unit_cost: uc.toString(), actor_user_id: o.actor || null }).execute();
    return newQ;
  }
  /** Készlet csökkentése: sorzárolás, hiány esetén hiba (nincs negatív készlet). */
  async takeStock(t: T, siteId: string, item: string, qty: bigint, o: { reason: string; ref?: [string, string]; actor?: string | null }) {
    if (qty <= 0n) throw bad('BAD_QTY', 'Érvénytelen mennyiség.');
    // egyetlen feltételes UPDATE: a sorzár csak a csökkentés idejére és a tranzakció végéig él, nincs külön SELECT … FOR UPDATE kör
    const r = await sql<{ quantity: string; avg_cost: string; quality: number }>`UPDATE stock SET quantity = quantity - ${qty.toString()}::bigint, updated_at = now()
      WHERE site_id = ${siteId} AND item_code = ${item} AND quantity >= ${qty.toString()}::bigint RETURNING quantity::text, avg_cost::text, quality`.execute(t);
    const cur = r.rows[0];
    if (!cur) {
      const have = (await t.selectFrom('stock').select('quantity').where('site_id', '=', siteId).where('item_code', '=', item).executeTakeFirst())?.quantity || '0';
      const name = (await t.selectFrom('item_catalog').select('name').where('code', '=', item).executeTakeFirst())?.name || item;
      throw bad('INSUFFICIENT_STOCK', `Nincs elég készlet: ${name} (szükséges ${qty}, van ${have}).`, { item, need: qty.toString(), have: String(have) });
    }
    await t.insertInto('stock_movements').values({ site_id: siteId, item_code: item, delta: (-qty).toString(), balance_after: cur.quantity, reason: o.reason, ref_type: o.ref?.[0] || null, ref_id: o.ref?.[1] || null, unit_cost: cur.avg_cost, actor_user_id: o.actor || null }).execute();
    return { left: BigInt(cur.quantity), unitCost: BigInt(cur.avg_cost), quality: Number(cur.quality) };
  }

  /** Teljesült kereskedelmi ügylet rögzítése (az árindexek forrása). */
  async trade(t: T, e: { kind: string; item?: string | null; category?: string | null; qty: bigint | number; unitPrice: bigint; ref?: string; buyer?: string; seller?: string }) {
    const qty = BigInt(e.qty);
    await t.insertInto('trade_events').values({ kind: e.kind, item_code: e.item || null, category: e.category || null, quantity: qty.toString(), unit_price: e.unitPrice.toString(),
      total: (e.unitPrice * qty).toString(), ref_key: e.ref || null, buyer_ref: e.buyer || null, seller_ref: e.seller || null }).execute();
  }
}
