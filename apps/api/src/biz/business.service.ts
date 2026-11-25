import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { randomInt } from 'crypto';
import { BizCore, LEGAL_FORMS, SITE_KINDS, SHOP_TYPES, T } from './core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { digits } from '../common/util';

const SITE_FROM: Record<string, string[]> = {
  SHOP: ['SHOP', 'FUEL', 'DEALERSHIP'], FACTORY: ['FACTORY', 'WORKPLACE', 'WAREHOUSE'], WAREHOUSE: ['WAREHOUSE', 'FACTORY', 'WORKPLACE'],
  FARM: ['WORKPLACE', 'FACTORY', 'WAREHOUSE'], HQ: ['WORKPLACE', 'SHOP', 'WAREHOUSE', 'FACTORY', 'BANK', 'FUEL', 'DEALERSHIP', 'ADMIN_AREA'], OFFICE: ['WORKPLACE', 'BANK', 'ADMIN_AREA'],
};
const SITE_CAP: Record<string, number> = { WAREHOUSE: 200000, FACTORY: 100000, SHOP: 20000, FARM: 300000, HQ: 5000, OFFICE: 2000 };
export const LICENSES: Record<string, string> = { KERESKEDELMI: 'Kereskedelmi engedély', ELELMISZER: 'Élelmiszer-forgalmazási engedély', GYOGYSZER: 'Gyógyszer-forgalmazási engedély',
  UZEMANYAG: 'Üzemanyag-forgalmazási engedély', SZALLITMANYOZAS: 'Árufuvarozási engedély', GYARTAS: 'Ipari gyártási engedély', VENDEGLATAS: 'Vendéglátóipari engedély', PENZUGYI: 'Pénzügyi szolgáltatói engedély' };

/** Vállalkozások: alapítás, tagok és részesedések, telephelyek, engedélyek, céges pénzügyek, eladás, megszüntetés. */
@Injectable()
export class BusinessService {
  constructor(private k: BizCore) {}
  private get db() { return this.k.db; }

  async taxNumber(t: T) {
    for (let i = 0; i < 20; i++) { const v = `${digits(8)}-${randomInt(1, 6)}-${String(randomInt(2, 45)).padStart(2, '0')}`; if (!(await t.selectFrom('businesses').select('id').where('tax_number', '=', v).executeTakeFirst())) return v; }
    throw new Error('Adószám-generálás sikertelen.');
  }

  /** Vállalkozás alapítása: alapítási díj az államnak, alaptőke a karakter bankszámlájáról a céges számlára. */
  async found(u: AuthUser, d: { characterId: string; name: string; legalForm: string; capital: string; hqLocationId: string; activities?: string[]; idempotencyKey: string }) {
    const c = await this.k.myChar(u, d.characterId);
    if (!LEGAL_FORMS[d.legalForm]) throw bad('BAD_FORM', 'Ismeretlen cégforma.');
    const capital = BigInt(d.capital);
    const minCap = await this.k.settings.big(`min_capital_${d.legalForm.toLowerCase()}`);
    if (capital < minCap) throw bad('MIN_CAPITAL', `${LEGAL_FORMS[d.legalForm]} esetén a minimális alaptőke ${minCap} NFt.`);
    const fee = await this.k.settings.big('business_founding_fee');
    const key = `biz-found:${c.id}:${d.idempotencyKey}`;
    return this.k.dbs.tx(async (t) => {
      await this.k.keyLock(t, key);
      const prev = await t.selectFrom('journal_entries').select(['metadata']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, businessId: prev.metadata?.businessId, publicId: prev.metadata?.publicId };
      await sql`SELECT id FROM characters WHERE id=${c.id} FOR UPDATE`.execute(t);
      const n = await t.selectFrom('business_members as m').innerJoin('businesses as b', 'b.id', 'm.business_id').select((eb) => eb.fn.countAll<string>().as('n'))
        .where('m.character_id', '=', c.id).where('m.is_manager', '=', true).where('b.status', '!=', 'DISSOLVED').executeTakeFirstOrThrow();
      const maxB = await this.k.settings.int('max_businesses_per_character');
      if (+n.n >= maxB) throw bad('BUSINESS_LIMIT', `Legfeljebb ${maxB} vállalkozást vezethetsz egyszerre.`);
      if (await t.selectFrom('businesses').select('id').where(sql`lower(name)`, '=', d.name.trim().toLowerCase()).where('status', '!=', 'DISSOLVED').executeTakeFirst()) throw conflict('NAME_TAKEN', 'Ilyen nevű vállalkozás már létezik.');
      const publicId = await this.k.seqId(t, 'business_seq', 'CEG');
      const accNo = (await sql<{ n: string }>`SELECT nextval('business_account_seq')::text AS n`.execute(t)).rows[0].n;
      const id = (await sql<{ id: string }>`SELECT gen_random_uuid()::text AS id`.execute(t)).rows[0].id;
      const acc = await t.insertInto('ledger_accounts').values({ number: `NFT-${accNo}-${digits(4)}-${digits(4)}`, owner_type: 'BUSINESS', owner_id: id, kind: 'BUSINESS', name: `${d.name.trim()} – céges számla` }).returning('id').executeTakeFirstOrThrow();
      const loc = await this.locationForSite(t, d.hqLocationId, 'HQ', c.id);
      await t.insertInto('businesses').values({ id, public_id: publicId, name: d.name.trim(), legal_form: d.legalForm, tax_number: await this.taxNumber(t), hq_location_id: loc.id, capital: capital.toString(),
        activities: (d.activities || []).slice(0, 10), founded_by: c.id, account_id: acc.id }).execute();
      await t.insertInto('business_members').values({ business_id: id, character_id: c.id, share_bps: 10000, is_manager: true }).execute();
      await t.insertInto('business_sites').values({ business_id: id, location_id: loc.id, kind: 'HQ', name: 'Székhely', capacity_kg: String(SITE_CAP.HQ), monthly_rent: String(loc.rent) }).execute();
      const chk = await this.k.charAccount(t, c.id, 'CHECKING'); const tre = await this.k.sys('TREASURY', t);
      const lines = [{ accountId: chk.id, amount: -(capital + fee) }, { accountId: acc.id, amount: capital }, ...(fee > 0n ? [{ accountId: tre.id, amount: fee }] : [])];
      const e = await this.k.post({ idempotencyKey: key, type: 'CAPITAL', reason: `Cégalapítás – ${d.name.trim()} (${publicId}): alaptőke${fee > 0n ? ' + alapítási díj' : ''}`.slice(0, 200), actorUserId: u.id, actorCharacterId: c.id,
        metadata: { businessId: id, publicId, capital: capital.toString(), fee: fee.toString() }, lines: lines.filter((l) => l.amount !== 0n) }, t);
      await this.k.audit.log('business.found', { actor: u.id, targetType: 'business', targetId: publicId, data: { name: d.name, form: d.legalForm, capital } }, t);
      return { ok: true, replayed: false, businessId: id, publicId, entryId: e.id };
    });
  }

  /** Telephelynek alkalmas helyszín: nem foglalt; ingatlannál a karakter (tag) tulajdona vagy bérlete; állami helyszín bérleti díjjal. */
  private async locationForSite(t: T, locId: string, kind: string, charId: string, businessId?: string) {
    const l = await t.selectFrom('map_locations').selectAll().where((eb) => eb.or([eb(sql`id::text`, '=', locId), eb('public_id', '=', (locId || '').toUpperCase())])).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
    if (!l || l.status !== 'ACTIVE') throw notFound('LOCATION_NOT_FOUND', 'Nincs ilyen aktív helyszín.');
    if (await t.selectFrom('business_sites').select('id').where('location_id', '=', l.id).where('active', '=', true).executeTakeFirst()) throw conflict('LOCATION_TAKEN', 'Ezt a helyszínt már egy másik vállalkozás használja.');
    const p = await t.selectFrom('properties').select(['id', 'owner_character_id']).where('location_id', '=', l.id).executeTakeFirst();
    let rent = 0n;
    if (p) {
      const members = businessId ? (await t.selectFrom('business_members').select('character_id').where('business_id', '=', businessId).execute()).map((m) => m.character_id) : [charId];
      const lease = await t.selectFrom('leases').select('tenant_character_id').where('property_id', '=', p.id).where('status', '=', 'ACTIVE').executeTakeFirst();
      if (!members.includes(p.owner_character_id) && !(lease && members.includes(lease.tenant_character_id))) throw forbidden('NOT_YOUR_PROPERTY', 'Ingatlant csak akkor használhatsz telephelynek, ha egy cégtag tulajdona vagy bérlete.');
    } else {
      if (!(SITE_FROM[kind] || []).includes(l.type)) throw bad('BAD_SITE_TYPE', `${SITE_KINDS[kind]} ezen a helyszíntípuson nem működhet.`);
      rent = l.price ? BigInt(l.price) : await this.k.settings.big('default_site_rent');
    }
    return { id: l.id, rent };
  }

  async addSite(u: AuthUser, bid: string, d: { characterId: string; locationId: string; kind: string; name?: string }) {
    if (!SITE_KINDS[d.kind] || d.kind === 'HQ') throw bad('BAD_KIND', 'Érvénytelen telephelytípus.');
    return this.k.dbs.tx(async (t) => {
      const { c, b } = await this.k.managed(u, d.characterId, bid, t, true);
      const loc = await this.locationForSite(t, d.locationId, d.kind, c.id, b.id);
      const s = await t.insertInto('business_sites').values({ business_id: b.id, location_id: loc.id, kind: d.kind, name: (d.name || SITE_KINDS[d.kind]).slice(0, 80), capacity_kg: String(SITE_CAP[d.kind]), monthly_rent: String(loc.rent) })
        .returning('id').executeTakeFirstOrThrow();
      await this.k.audit.log('business.site_add', { actor: u.id, targetType: 'business', targetId: b.public_id, data: { kind: d.kind, location: d.locationId } }, t);
      return { ok: true, siteId: s.id, monthlyRent: loc.rent.toString() };
    });
  }

  async buyLicense(u: AuthUser, bid: string, d: { characterId: string; type: string; idempotencyKey: string }) {
    if (!LICENSES[d.type]) throw bad('BAD_LICENSE', 'Ismeretlen engedélytípus.');
    const fee = await this.k.settings.big('license_fee');
    return this.k.dbs.tx(async (t) => {
      const { b } = await this.k.managed(u, d.characterId, bid, t, true);
      const ex = await t.selectFrom('business_licenses').selectAll().where('business_id', '=', b.id).where('type', '=', d.type).executeTakeFirst();
      if (ex && ex.status === 'VALID' && (!ex.expires_at || new Date(ex.expires_at) > new Date())) return { ok: true, replayed: true };
      const tre = await this.k.sys('TREASURY', t);
      const e = await this.k.post({ idempotencyKey: `license:${b.id}:${d.type}:${d.idempotencyKey}`, type: 'FEE', reason: `${LICENSES[d.type]} – ${b.name}`.slice(0, 200), actorUserId: u.id,
        lines: [{ accountId: b.account_id, amount: -fee }, { accountId: tre.id, amount: fee }] }, t);
      const exp = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
      if (ex) await t.updateTable('business_licenses').set({ status: 'VALID', issued_at: new Date().toISOString().slice(0, 10), expires_at: exp, fee_entry_id: e.id }).where('id', '=', ex.id).execute();
      else await t.insertInto('business_licenses').values({ business_id: b.id, type: d.type, expires_at: exp, fee_entry_id: e.id }).execute();
      return { ok: true, replayed: false, expiresAt: exp };
    });
  }
  async hasLicense(t: T | undefined, businessId: string, type: string) {
    const l = await (t || this.db).selectFrom('business_licenses').select(['status', 'expires_at']).where('business_id', '=', businessId).where('type', '=', type).executeTakeFirst();
    return !!l && l.status === 'VALID' && (!l.expires_at || new Date(l.expires_at) >= new Date(new Date().toDateString()));
  }
  async requireLicense(t: T | undefined, businessId: string, type: string) {
    if (!(await this.hasLicense(t, businessId, type))) throw forbidden('LICENSE_REQUIRED', `Ehhez szükséges: ${LICENSES[type]}.`);
  }

  // ---------- lekérdezések ----------
  async mine(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const rows = await this.db.selectFrom('business_members as m').innerJoin('businesses as b', 'b.id', 'm.business_id').innerJoin('ledger_accounts as a', 'a.id', 'b.account_id')
      .select(['b.id', 'b.public_id', 'b.name', 'b.legal_form', 'b.status', 'b.capital', 'b.created_at', 'm.share_bps', 'm.is_manager', 'a.balance', 'a.number'])
      .where('m.character_id', '=', c.id).where('b.status', '!=', 'DISSOLVED').orderBy('b.created_at').execute();
    return { items: rows.map((r) => ({ id: r.id, publicId: r.public_id, name: r.name, legalForm: r.legal_form, legalFormHu: LEGAL_FORMS[r.legal_form], status: r.status, capital: r.capital,
      balance: r.balance, accountNumber: r.number, shareBps: r.share_bps, isManager: r.is_manager, createdAt: r.created_at })) };
  }

  /** Részletes cégadatlap (tagoknak). */
  async detail(u: AuthUser, cid: string, bid: string) {
    const c = await this.k.myChar(u, cid);
    const b = await this.k.business(bid);
    const me = await this.k.member(b.id, c.id);
    return this.sheet(b, me.is_manager);
  }
  async sheet(b: any, manager: boolean) {
    const db = this.db;
    const [acc, members, sites, licenses, employees, loans, shops, stock, hq] = await Promise.all([
      db.selectFrom('ledger_accounts').select(['number', 'balance', 'frozen']).where('id', '=', b.account_id).executeTakeFirstOrThrow(),
      db.selectFrom('business_members as m').innerJoin('characters as c', 'c.id', 'm.character_id').select(['c.public_id', 'c.last_name', 'c.first_name', 'm.share_bps', 'm.is_manager', 'm.joined_at']).where('m.business_id', '=', b.id).orderBy('m.share_bps', 'desc').execute(),
      db.selectFrom('business_sites as s').innerJoin('map_locations as l', 'l.id', 's.location_id').leftJoin('shops as sh', 'sh.site_id', 's.id')
        .select(['s.id', 's.kind', 's.name', 's.capacity_kg', 's.monthly_rent', 's.active', 'l.public_id as location_id', 'l.name as location_name', 'l.address', 'l.district', 'l.x', 'l.y', 'sh.public_id as shop_id', 'sh.shop_type'])
        .where('s.business_id', '=', b.id).where('s.active', '=', true).execute(),
      db.selectFrom('business_licenses').selectAll().where('business_id', '=', b.id).execute(),
      db.selectFrom('employment_contracts as e').innerJoin('characters as c', 'c.id', 'e.character_id').innerJoin('job_types as j', 'j.code', 'e.job_code')
        .select(['e.id', 'e.public_id', 'e.job_code', 'j.name as job_name', 'e.level', 'e.pay_type', 'e.rate', 'e.started_at', 'c.public_id as char_id', 'c.last_name', 'c.first_name'])
        .where('e.business_id', '=', b.id).where('e.status', '=', 'ACTIVE').execute(),
      db.selectFrom('loans').select(['public_id', 'principal', 'outstanding', 'installment', 'status', 'product_code']).where('borrower_business_id', '=', b.id).where('status', 'in', ['ACTIVE', 'DEFAULTED']).execute(),
      db.selectFrom('shops').select(['id', 'public_id', 'name', 'shop_type', 'status', 'site_id']).where('business_id', '=', b.id).execute(),
      db.selectFrom('stock as s').innerJoin('business_sites as bs', 'bs.id', 's.site_id').innerJoin('item_catalog as c', 'c.code', 's.item_code')
        .select(['s.site_id', 's.item_code', 'c.name', 'c.unit', 'c.base_price', 's.quantity', 's.quality', 's.avg_cost']).where('bs.business_id', '=', b.id).where('s.quantity', '>', '0').execute(),
      b.hq_location_id ? db.selectFrom('map_locations').select(['public_id', 'name', 'address']).where('id', '=', b.hq_location_id).executeTakeFirst() : null,
    ]);
    const fin = await this.finance(b);
    const stockValue = stock.reduce((s, x) => s + BigInt(x.quantity) * BigInt(x.avg_cost || x.base_price), 0n);
    return {
      id: b.id, publicId: b.public_id, name: b.name, legalForm: b.legal_form, legalFormHu: LEGAL_FORMS[b.legal_form], taxNumber: b.tax_number, status: b.status, capital: b.capital,
      activities: b.activities, salePrice: b.sale_price, createdAt: b.created_at, hq, isManager: manager,
      account: { number: acc.number, balance: acc.balance, frozen: acc.frozen },
      members: members.map((m) => ({ id: m.public_id, name: `${m.last_name} ${m.first_name}`, shareBps: m.share_bps, isManager: m.is_manager, joinedAt: m.joined_at })),
      sites: sites.map((s) => ({ id: s.id, kind: s.kind, kindHu: SITE_KINDS[s.kind], name: s.name, capacityKg: Number(s.capacity_kg), monthlyRent: s.monthly_rent, locationId: s.location_id, locationName: s.location_name,
        address: s.address, district: s.district, x: Number(s.x), y: Number(s.y), shopId: s.shop_id, shopType: s.shop_type, shopTypeHu: s.shop_type ? SHOP_TYPES[s.shop_type] : null })),
      licenses: licenses.map((l) => ({ type: l.type, name: LICENSES[l.type], status: l.status, issuedAt: l.issued_at, expiresAt: l.expires_at })),
      employees: employees.map((e) => ({ contractId: e.id, contract: e.public_id, job: e.job_code, jobName: e.job_name, level: e.level, payType: e.pay_type, rate: e.rate, since: e.started_at, character: e.char_id, name: `${e.last_name} ${e.first_name}` })),
      shops: shops.map((s) => ({ ...s, typeHu: SHOP_TYPES[s.shop_type] })),
      stock: stock.map((s) => ({ siteId: s.site_id, item: s.item_code, name: s.name, unit: s.unit, quantity: s.quantity, quality: s.quality, avgCost: s.avg_cost })),
      assets: { stockValue: stockValue.toString() }, debts: { loans, total: loans.reduce((s, l) => s + BigInt(l.outstanding), 0n).toString() }, finance: fin,
    };
  }

  /** Bevétel / kiadás a céges számla főkönyvi tételeiből (30 nap), típusonként. */
  async finance(b: any, days = 30) {
    const r = await sql<any>`SELECT e.type, SUM(CASE WHEN p.amount>0 THEN p.amount ELSE 0 END)::text AS inc, SUM(CASE WHEN p.amount<0 THEN -p.amount ELSE 0 END)::text AS exp, COUNT(*)::int AS n
      FROM postings p JOIN journal_entries e ON e.id=p.entry_id WHERE p.account_id=${b.account_id} AND e.created_at > now() - make_interval(days => ${days}) GROUP BY e.type`.execute(this.db);
    const income = r.rows.reduce((s: bigint, x: any) => s + BigInt(x.inc), 0n), expense = r.rows.reduce((s: bigint, x: any) => s + BigInt(x.exp), 0n);
    const opInc = r.rows.filter((x: any) => !['CAPITAL', 'LOAN_DISBURSE', 'BUSINESS_TRANSFER', 'BUSINESS_SALE'].includes(x.type)).reduce((s: bigint, x: any) => s + BigInt(x.inc), 0n);
    const opExp = r.rows.filter((x: any) => !['BUSINESS_TRANSFER', 'LOAN_REPAY', 'DISSOLUTION'].includes(x.type)).reduce((s: bigint, x: any) => s + BigInt(x.exp), 0n);
    return { days, income: income.toString(), expense: expense.toString(), operatingProfit: (opInc - opExp).toString(), byType: r.rows };
  }
  async transactions(u: AuthUser, cid: string, bid: string) {
    const c = await this.k.myChar(u, cid); const b = await this.k.business(bid); await this.k.member(b.id, c.id);
    const r = await sql<any>`SELECT p.id, e.created_at, e.type, e.reason, p.amount::text, p.balance_after::text FROM postings p JOIN journal_entries e ON e.id=p.entry_id WHERE p.account_id=${b.account_id} ORDER BY p.id DESC LIMIT 100`.execute(this.db);
    return { items: r.rows };
  }
  async stockMovements(u: AuthUser, cid: string, bid: string) {
    const c = await this.k.myChar(u, cid); const b = await this.k.business(bid); await this.k.member(b.id, c.id);
    return { items: await this.db.selectFrom('stock_movements as m').innerJoin('business_sites as s', 's.id', 'm.site_id').innerJoin('item_catalog as i', 'i.code', 'm.item_code')
      .select(['m.id', 'm.created_at', 'm.item_code', 'i.name', 'm.delta', 'm.balance_after', 'm.reason', 'm.ref_type', 'm.ref_id', 's.name as site']).where('s.business_id', '=', b.id).orderBy('m.id', 'desc').limit(150).execute() };
  }

  // ---------- pénzmozgás tagok és cég között ----------
  async capitalIn(u: AuthUser, bid: string, d: { characterId: string; amount: string; idempotencyKey: string }) {
    const c = await this.k.myChar(u, d.characterId); const b = await this.k.business(bid); await this.k.member(b.id, c.id);
    if (b.status !== 'ACTIVE') throw forbidden('BUSINESS_INACTIVE', 'A vállalkozás nem aktív.');
    const amt = BigInt(d.amount); const chk = await this.k.charAccount(undefined, c.id, 'CHECKING');
    const r = await this.k.post({ idempotencyKey: `biz-cap:${b.id}:${c.id}:${d.idempotencyKey}`, type: 'CAPITAL', reason: `Tőkebefizetés – ${b.name}`.slice(0, 200), actorUserId: u.id, actorCharacterId: c.id,
      lines: [{ accountId: chk.id, amount: -amt }, { accountId: b.account_id, amount: amt }] });
    return { ok: true, replayed: r.replayed };
  }
  /** Osztalék / kivét: a tagok részesedésük arányában kapják, egy főkönyvi tételben. */
  async dividend(u: AuthUser, bid: string, d: { characterId: string; amount: string; idempotencyKey: string }) {
    const amt = BigInt(d.amount);
    return this.k.dbs.tx(async (t) => {
      const { c, b } = await this.k.managed(u, d.characterId, bid, t, true);
      const members = await t.selectFrom('business_members').select(['character_id', 'share_bps']).where('business_id', '=', b.id).where('share_bps', '>', 0).orderBy('character_id').execute();
      const lines: { accountId: string; amount: bigint }[] = []; let given = 0n;
      for (let i = 0; i < members.length; i++) {
        const part = i === members.length - 1 ? amt - given : (amt * BigInt(members[i].share_bps)) / 10000n; given += part;
        if (part > 0n) lines.push({ accountId: (await this.k.charAccount(t, members[i].character_id, 'CHECKING')).id, amount: part });
      }
      const r = await this.k.post({ idempotencyKey: `biz-div:${b.id}:${d.idempotencyKey}`, type: 'BUSINESS_TRANSFER', reason: `Osztalék / tagi kivét – ${b.name}`.slice(0, 200), actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: b.account_id, amount: -amt }, ...lines] }, t);
      await this.k.audit.log('business.dividend', { actor: u.id, targetType: 'business', targetId: b.public_id, data: { amount: amt } }, t);
      return { ok: true, replayed: r.replayed, recipients: lines.length };
    });
  }

  // ---------- részesedések ----------
  async offerShares(u: AuthUser, bid: string, d: { characterId: string; to: string; shareBps: number; price: string }) {
    const c = await this.k.myChar(u, d.characterId); const b = await this.k.business(bid); const m = await this.k.member(b.id, c.id);
    if (b.legal_form === 'EV') throw bad('EV_SINGLE_OWNER', 'Egyéni vállalkozásnak csak egy tulajdonosa lehet – alakítsd át társasággá, vagy alapíts Kft.-t.');
    if (!(d.shareBps >= 1 && d.shareBps <= m.share_bps)) throw bad('BAD_SHARE', `Legfeljebb ${m.share_bps / 100}% részesedést adhatsz át.`);
    const to = await this.k.assets.charByPublic(d.to);
    if (to.id === c.id) throw bad('SELF', 'Saját magadnak nem adhatsz részesedést.');
    const o = await this.db.insertInto('business_share_offers').values({ business_id: b.id, from_character_id: c.id, to_character_id: to.id, share_bps: d.shareBps, price: BigInt(d.price).toString() }).returning('id').executeTakeFirstOrThrow();
    return { ok: true, offerId: o.id };
  }
  async shareOffersFor(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    return { items: await this.db.selectFrom('business_share_offers as o').innerJoin('businesses as b', 'b.id', 'o.business_id').innerJoin('characters as f', 'f.id', 'o.from_character_id')
      .select(['o.id', 'o.share_bps', 'o.price', 'o.status', 'o.created_at', 'b.public_id', 'b.name', 'f.public_id as from_id', 'f.last_name', 'f.first_name'])
      .where('o.to_character_id', '=', c.id).where('o.status', '=', 'PENDING').execute() };
  }
  /** Részesedés-átruházás elfogadása: a vételár és a részesedés egy tranzakcióban cserél gazdát. */
  async decideShares(u: AuthUser, offerId: string, d: { characterId: string; accept: boolean }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.dbs.tx(async (t) => {
      const o = await t.selectFrom('business_share_offers').selectAll().where('id', '=', offerId).forUpdate().executeTakeFirst();
      if (!o || o.to_character_id !== c.id) throw notFound('OFFER_NOT_FOUND', 'Nincs ilyen ajánlatod.');
      if (o.status !== 'PENDING') throw conflict('NOT_PENDING', 'Az ajánlat már nem függő.');
      if (!d.accept) { await t.updateTable('business_share_offers').set({ status: 'REJECTED', decided_at: new Date() }).where('id', '=', o.id).execute(); return { ok: true }; }
      const b = await this.k.business(o.business_id, t, true);
      const from = await t.selectFrom('business_members').selectAll().where('business_id', '=', b.id).where('character_id', '=', o.from_character_id).forUpdate().executeTakeFirst();
      if (!from || from.share_bps < o.share_bps) throw conflict('SHARE_GONE', 'Az átadónak már nincs ennyi részesedése.');
      let entryId: string | null = null;
      if (BigInt(o.price) > 0n) {
        const buyer = await this.k.charAccount(t, c.id, 'CHECKING'), seller = await this.k.charAccount(t, o.from_character_id, 'CHECKING');
        entryId = (await this.k.post({ idempotencyKey: `share:${o.id}`, type: 'BUSINESS_SALE', reason: `Üzletrész-vásárlás – ${b.name} (${o.share_bps / 100}%)`.slice(0, 200), actorUserId: u.id, actorCharacterId: c.id,
          lines: [{ accountId: buyer.id, amount: -BigInt(o.price) }, { accountId: seller.id, amount: BigInt(o.price) }] }, t)).id;
      }
      await t.updateTable('business_members').set({ share_bps: from.share_bps - o.share_bps }).where('business_id', '=', b.id).where('character_id', '=', o.from_character_id).execute();
      await t.insertInto('business_members').values({ business_id: b.id, character_id: c.id, share_bps: o.share_bps, is_manager: false })
        .onConflict((oc) => oc.columns(['business_id', 'character_id']).doUpdateSet({ share_bps: sql`business_members.share_bps + ${o.share_bps}` })).execute();
      const tot = await t.selectFrom('business_members').select((eb) => eb.fn.sum<string>('share_bps').as('s')).where('business_id', '=', b.id).executeTakeFirstOrThrow();
      if (Number(tot.s) !== 10000) throw new Error('Részesedés-összeg hiba');
      await t.updateTable('business_share_offers').set({ status: 'ACCEPTED', decided_at: new Date(), entry_id: entryId }).where('id', '=', o.id).execute();
      await this.k.audit.log('business.shares', { actor: u.id, targetType: 'business', targetId: b.public_id, data: { from: o.from_character_id, to: c.id, bps: o.share_bps, price: o.price } }, t);
      return { ok: true };
    });
  }
  /** Ügyvezető kinevezése / visszahívása: a többségi (>50%) tulajdonos dönt. */
  async setManager(u: AuthUser, bid: string, d: { characterId: string; target: string; manager: boolean }) {
    const c = await this.k.myChar(u, d.characterId); const b = await this.k.business(bid); const m = await this.k.member(b.id, c.id);
    if (m.share_bps <= 5000) throw forbidden('NOT_MAJORITY', 'Ügyvezetőt csak a többségi tulajdonos nevezhet ki.');
    const tc = await this.k.assets.charByPublic(d.target);
    const r = await this.db.updateTable('business_members').set({ is_manager: d.manager }).where('business_id', '=', b.id).where('character_id', '=', tc.id).returning('character_id').executeTakeFirst();
    if (!r) throw notFound('NOT_MEMBER', 'A megadott karakter nem tagja a cégnek.');
    await this.k.audit.log('business.manager', { actor: u.id, targetType: 'business', targetId: b.public_id, data: { target: tc.public_id, manager: d.manager } });
    return { ok: true };
  }

  // ---------- cég eladása és megszüntetése ----------
  async setForSale(u: AuthUser, bid: string, d: { characterId: string; price: string | null }) {
    const c = await this.k.myChar(u, d.characterId); const b = await this.k.business(bid); const m = await this.k.member(b.id, c.id);
    if (m.share_bps !== 10000) throw forbidden('NOT_SOLE_OWNER', 'A teljes cég eladását csak a 100%-os tulajdonos kezdeményezheti.');
    await this.db.updateTable('businesses').set({ sale_price: d.price ? BigInt(d.price).toString() : null }).where('id', '=', b.id).execute();
    return { ok: true };
  }
  async forSale() {
    return { items: await this.db.selectFrom('businesses as b').innerJoin('ledger_accounts as a', 'a.id', 'b.account_id').select(['b.public_id', 'b.name', 'b.legal_form', 'b.sale_price', 'a.balance', 'b.created_at'])
      .where('b.sale_price', 'is not', null).where('b.status', '=', 'ACTIVE').execute() };
  }
  async buyBusiness(u: AuthUser, bid: string, d: { characterId: string; idempotencyKey: string; expectedPrice?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.dbs.tx(async (t) => {
      const b = await this.k.business(bid, t, true);
      if (!b.sale_price || b.status !== 'ACTIVE') throw conflict('NOT_FOR_SALE', 'A vállalkozás nem eladó.');
      if (d.expectedPrice && d.expectedPrice !== String(b.sale_price)) throw conflict('PRICE_CHANGED', 'Az ár megváltozott.');
      const owner = await t.selectFrom('business_members').selectAll().where('business_id', '=', b.id).where('share_bps', '=', 10000).executeTakeFirst();
      if (!owner) throw conflict('OWNERSHIP_CHANGED', 'A tulajdonosi szerkezet megváltozott.');
      if (owner.character_id === c.id) throw bad('OWN', 'A saját cégedet nem veheted meg.');
      const price = BigInt(b.sale_price);
      const buyer = await this.k.charAccount(t, c.id, 'CHECKING'), seller = await this.k.charAccount(t, owner.character_id, 'CHECKING');
      await this.k.post({ idempotencyKey: `biz-buy:${b.id}:${c.id}:${d.idempotencyKey}`, type: 'BUSINESS_SALE', reason: `Cégvásárlás – ${b.name} (${b.public_id})`.slice(0, 200), actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: buyer.id, amount: -price }, { accountId: seller.id, amount: price }] }, t);
      await t.deleteFrom('business_members').where('business_id', '=', b.id).execute();
      await t.insertInto('business_members').values({ business_id: b.id, character_id: c.id, share_bps: 10000, is_manager: true }).execute();
      await t.updateTable('businesses').set({ sale_price: null, version: sql`version + 1` }).where('id', '=', b.id).execute();
      await this.k.audit.log('business.sold', { actor: u.id, targetType: 'business', targetId: b.public_id, data: { price, from: owner.character_id, to: c.id } }, t);
      return { ok: true };
    });
  }
  /** Megszüntetés: nincs aktív dolgozó, hitel, fuvar; a megmaradt készlet leírásra kerül, a pénz a tagokhoz kerül részesedés szerint. */
  async dissolve(u: AuthUser, bid: string, d: { characterId: string; idempotencyKey: string }) {
    return this.k.dbs.tx(async (t) => {
      const { c, b } = await this.k.managed(u, d.characterId, bid, t, true);
      const m = await this.k.member(b.id, c.id, true, t);
      if (m.share_bps <= 5000) throw forbidden('NOT_MAJORITY', 'Megszüntetésről a többségi tulajdonos dönt.');
      const blockers: string[] = [];
      if (await t.selectFrom('employment_contracts').select('id').where('business_id', '=', b.id).where('status', '=', 'ACTIVE').executeTakeFirst()) blockers.push('aktív munkaszerződések');
      if (await t.selectFrom('loans').select('id').where('borrower_business_id', '=', b.id).where('status', 'in', ['ACTIVE', 'DEFAULTED']).executeTakeFirst()) blockers.push('fennálló hitel');
      if (await t.selectFrom('shipments').select('id').where((eb) => eb.or([eb('shipper_business_id', '=', b.id), eb('receiver_business_id', '=', b.id), eb('carrier_business_id', '=', b.id)])).where('status', 'in', ['OPEN', 'ACCEPTED', 'IN_TRANSIT', 'DELIVERED']).executeTakeFirst()) blockers.push('folyamatban lévő fuvar');
      if (await t.selectFrom('production_orders').select('id').where('business_id', '=', b.id).where('status', '=', 'RUNNING').executeTakeFirst()) blockers.push('futó gyártás');
      if (blockers.length) throw conflict('DISSOLVE_BLOCKED', `Megszüntetés előtt rendezendő: ${blockers.join(', ')}.`);
      const bal = await this.k.balance(b.account_id, t);
      if (bal > 0n) {
        const members = await t.selectFrom('business_members').select(['character_id', 'share_bps']).where('business_id', '=', b.id).where('share_bps', '>', 0).orderBy('character_id').execute();
        const lines: any[] = []; let given = 0n;
        for (let i = 0; i < members.length; i++) { const part = i === members.length - 1 ? bal - given : (bal * BigInt(members[i].share_bps)) / 10000n; given += part; if (part > 0n) lines.push({ accountId: (await this.k.charAccount(t, members[i].character_id, 'CHECKING')).id, amount: part }); }
        await this.k.post({ idempotencyKey: `biz-dissolve:${b.id}`, type: 'DISSOLUTION', reason: `Végelszámolás – ${b.name}`.slice(0, 200), actorUserId: u.id, lines: [{ accountId: b.account_id, amount: -bal }, ...lines] }, t);
      }
      const stocks = await t.selectFrom('stock as s').innerJoin('business_sites as bs', 'bs.id', 's.site_id').select(['s.site_id', 's.item_code', 's.quantity']).where('bs.business_id', '=', b.id).where('s.quantity', '>', '0').execute();
      for (const s of stocks) await this.k.takeStock(t, s.site_id, s.item_code, BigInt(s.quantity), { reason: 'ADJUSTMENT', ref: ['dissolution', b.public_id], actor: u.id });
      await t.updateTable('business_sites').set({ active: false }).where('business_id', '=', b.id).execute();
      await t.updateTable('shops').set({ status: 'CLOSED' }).where('business_id', '=', b.id).execute();
      await t.updateTable('job_postings').set({ status: 'CLOSED' }).where('business_id', '=', b.id).execute();
      await t.updateTable('businesses').set({ status: 'DISSOLVED', dissolved_at: new Date(), sale_price: null }).where('id', '=', b.id).execute();
      await t.updateTable('ledger_accounts').set({ frozen: true }).where('id', '=', b.account_id).execute();
      await this.k.audit.log('business.dissolve', { actor: u.id, targetType: 'business', targetId: b.public_id, data: { distributed: bal } }, t);
      return { ok: true, distributed: bal.toString() };
    });
  }

  /** Szabad (cégtelephelynek választható) helyszínek a térképről. */
  async freeLocations() {
    const r = await sql<any>`SELECT l.public_id, l.type, l.name, l.address, l.district, l.x, l.y, l.price FROM map_locations l
      WHERE l.deleted_at IS NULL AND l.status='ACTIVE' AND l.type IN ('SHOP','FUEL','DEALERSHIP','WAREHOUSE','FACTORY','WORKPLACE')
      AND NOT EXISTS (SELECT 1 FROM business_sites s WHERE s.location_id=l.id AND s.active) ORDER BY l.public_id`.execute(this.db);
    return { items: r.rows };
  }
}
