import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import * as os from 'os';
import { DbService } from '../db/db.service';
import { RedisService } from '../db/redis.service';
import { AuditService } from '../common/audit.service';
import { SettingsService } from '../common/settings.service';
import { AuthUser } from '../common/auth.decorators';
import { ROLE_RANK } from '../common/roles';
import { bad, forbidden, notFound } from '../common/errors';

/** NEMESIS Owner Control Center – a virtuális ország valós idejű mutatói és tulajdonosi műveletek. */
@Injectable()
export class OwnerService {
  constructor(private dbs: DbService, private redis: RedisService, private audit: AuditService, private settings: SettingsService) {}
  private get db() { return this.dbs.db; }

  async dashboard() {
    const r = (await sql<any>`SELECT
      (SELECT COUNT(*) FROM users)::int AS users,
      (SELECT COUNT(*) FROM whitelist_applications WHERE status='APPROVED')::int AS whitelist_approved,
      (SELECT COUNT(*) FROM whitelist_applications WHERE status IN ('SUBMITTED','INTERVIEW'))::int AS whitelist_pending,
      (SELECT COUNT(*) FROM characters WHERE status='ACTIVE')::int AS active_characters,
      (SELECT COUNT(DISTINCT user_id) FROM sessions WHERE revoked_at IS NULL AND last_used_at > now() - interval '15 minutes')::int AS online_users,
      (SELECT -balance FROM ledger_accounts WHERE kind='ISSUANCE' AND owner_id IS NULL)::text AS money_supply,
      (SELECT COALESCE(SUM(balance),0) FROM ledger_accounts WHERE owner_type IN ('CHARACTER','BUSINESS'))::text AS circulation,
      (SELECT COALESCE(SUM(balance),0) FROM ledger_accounts WHERE owner_type='CHARACTER' AND kind IN ('CHECKING','SAVINGS'))::text AS bank_total,
      (SELECT COALESCE(SUM(balance),0) FROM ledger_accounts WHERE owner_type='CHARACTER' AND kind='CASH')::text AS cash_total,
      (SELECT balance FROM ledger_accounts WHERE kind='TREASURY' AND owner_id IS NULL)::text AS treasury,
      (SELECT balance FROM ledger_accounts WHERE kind='TAX_REVENUE' AND owner_id IS NULL)::text AS tax_revenue,
      (SELECT COUNT(*) FROM characters WHERE status='ACTIVE' AND job='Munkanélküli')::int AS unemployed,
      (SELECT COUNT(*) FROM properties)::int AS properties,
      (SELECT COUNT(*) FROM properties WHERE owner_character_id IS NOT NULL)::int AS properties_owned,
      (SELECT COUNT(*) FROM vehicles WHERE status<>'SCRAPPED')::int AS vehicles,
      (SELECT COUNT(*) FROM leases WHERE status='ACTIVE')::int AS active_leases,
      (SELECT COUNT(*) FROM market_listings WHERE status='ACTIVE')::int AS active_listings,
      (SELECT COUNT(*) FROM journal_entries)::bigint::text AS tx_total,
      (SELECT COUNT(*) FROM journal_entries WHERE created_at > now() - interval '24 hours')::int AS tx_24h,
      (SELECT COUNT(*) FROM audit_log WHERE created_at > now() - interval '24 hours' AND (action LIKE 'security.%' OR action IN ('auth.login_failed','auth.refresh_reuse_detected','user.ban')))::int AS security_events_24h,
      (SELECT COUNT(*) FROM map_locations WHERE deleted_at IS NULL)::int AS map_locations,
      pg_database_size(current_database())::text AS db_size,
      (SELECT COUNT(*) FROM pg_stat_activity WHERE datname=current_database())::int AS db_connections`.execute(this.db)).rows[0];
    const snaps = (await this.db.selectFrom('economy_snapshots').selectAll().orderBy('day', 'desc').limit(31).execute()).reverse();
    const pct = (a?: string, b?: string) => (a && b && BigInt(b) !== 0n ? Number(((BigInt(a) - BigInt(b)) * 10000n) / BigInt(b)) / 100 : null);
    const last = snaps[snaps.length - 1], first = snaps[0], prevDay = snaps[snaps.length - 2];
    const active = r.active_characters || 0;
    let dbOk = true; try { await sql`SELECT 1`.execute(this.db); } catch { dbOk = false; }
    let redisOk = true; try { await this.redis.client.ping(); } catch { redisOk = false; }
    const mem = process.memoryUsage();
    return {
      generatedAt: new Date(),
      population: { users: r.users, whitelistApproved: r.whitelist_approved, whitelistPending: r.whitelist_pending, activeCharacters: active, onlineUsers: r.online_users },
      money: { moneySupply: r.money_supply, circulation: r.circulation, bankTotal: r.bank_total, cashTotal: r.cash_total, treasury: r.treasury, taxRevenue: r.tax_revenue },
      macro: {
        // Pénzmennyiség-növekedés (napi pillanatképekből). A valódi árinflációhoz a következő fázis árindexe kell – addig a pénzkínálat-növekedés a közelítés.
        growthPercentDay: pct(last?.circulation, prevDay?.circulation), moneySupplyGrowthPercent30d: pct(last?.money_supply, first?.money_supply),
        inflationProxyPercent30d: pct(last?.money_supply, first?.money_supply), inflationMethod: 'pénzkínálat-növekedés (M) 30 nap – árindex a vállalkozási fázisban',
        unemploymentPercent: active ? Math.round((r.unemployed / active) * 1000) / 10 : null, snapshots: snaps,
      },
      assets: { businesses: null, businessesNote: 'A vállalkozási rendszer a következő fázisban készül.', properties: r.properties, propertiesOwned: r.properties_owned, vehicles: r.vehicles,
        activeLeases: r.active_leases, activeListings: r.active_listings, mapLocations: r.map_locations },
      transactions: { total: r.tx_total, last24h: r.tx_24h },
      server: { loadAvg: os.loadavg(), cpus: os.cpus().length, memTotalMb: Math.round(os.totalmem() / 1048576), memFreeMb: Math.round(os.freemem() / 1048576), processRssMb: Math.round(mem.rss / 1048576), uptimeSec: Math.round(process.uptime()), node: process.version },
      database: { ok: dbOk, redisOk, sizeBytes: r.db_size, connections: r.db_connections },
      security: { events24h: r.security_events_24h },
    };
  }

  /** Teljes játékos-adatlap. Érzékeny adat: a megtekintés jogosultsághoz kötött és naplózott. */
  async dossier(a: AuthUser, userId: string, ip: string) {
    const u = await this.db.selectFrom('users').select(['id', 'username', 'email', 'role', 'email_verified_at', 'totp_enabled', 'birth_year', 'created_at', 'last_login_at']).where('id', '=', userId).executeTakeFirst();
    if (!u) throw notFound('USER_NOT_FOUND', 'Nincs ilyen felhasználó.');
    await this.audit.log('sensitive.dossier_view', { actor: a.id, targetType: 'user', targetId: u.id, ip });
    const chars = await this.db.selectFrom('characters').selectAll().where('user_id', '=', u.id).orderBy('created_at').execute();
    const cids = chars.map((c) => c.id);
    const [warnings, bans, wl, sessions, security] = await Promise.all([
      this.db.selectFrom('warnings').selectAll().where('user_id', '=', u.id).orderBy('created_at', 'desc').execute(),
      this.db.selectFrom('bans').selectAll().where('user_id', '=', u.id).orderBy('created_at', 'desc').execute(),
      this.db.selectFrom('whitelist_applications').select(['id', 'status', 'exam_score', 'created_at', 'decided_at', 'review_note']).where('user_id', '=', u.id).orderBy('created_at', 'desc').execute(),
      this.db.selectFrom('sessions').select(['id', 'ip', 'user_agent', 'created_at', 'last_used_at', 'revoked_at', 'revoke_reason']).where('user_id', '=', u.id).orderBy('created_at', 'desc').limit(20).execute(),
      this.db.selectFrom('audit_log').select(['action', 'ip', 'created_at', 'data']).where('actor_user_id', '=', u.id).where((eb) => eb.or([eb('action', 'like', 'auth.%'), eb('action', 'like', 'security.%')])).orderBy('id', 'desc').limit(50).execute(),
    ]);
    const wealth = cids.length ? await this.db.selectFrom('ledger_accounts').select(['owner_id', 'kind', 'number', 'balance', 'frozen']).where('owner_type', '=', 'CHARACTER').where('owner_id', 'in', cids).execute() : [];
    const vehicles = cids.length ? await this.db.selectFrom('vehicles as v').innerJoin('vehicle_models as m', 'm.code', 'v.model_code').select(['v.id', 'v.plate', 'v.owner_character_id', 'v.status', 'm.make', 'm.model', 'm.price']).where('v.owner_character_id', 'in', cids).execute() : [];
    const props = cids.length ? await this.db.selectFrom('properties as p').innerJoin('map_locations as l', 'l.id', 'p.location_id').select(['p.id', 'p.public_id', 'p.owner_character_id', 'p.list_price', 'l.name', 'l.address']).where('p.owner_character_id', 'in', cids).execute() : [];
    const items = cids.length ? await sql<any>`SELECT ct.ref_id AS owner, COUNT(*)::int AS stacks, COALESCE(SUM(i.quantity * c.base_price),0)::text AS value FROM item_instances i JOIN containers ct ON ct.id=i.container_id
      JOIN item_catalog c ON c.code=i.item_code WHERE ct.kind='CHARACTER' AND ct.ref_id = ANY(${cids}::uuid[]) GROUP BY ct.ref_id`.execute(this.db).then((r) => r.rows) : [];
    const ownership = cids.length ? await this.db.selectFrom('ownership_history').selectAll().where((eb) => eb.or([eb('from_character_id', 'in', cids), eb('to_character_id', 'in', cids)])).orderBy('id', 'desc').limit(100).execute() : [];
    const accIds = wealth.map((w) => (w as any).number);
    const tx = cids.length ? await sql<any>`SELECT e.created_at, e.type, e.reason, p.amount::text, a.number, a.owner_id FROM postings p JOIN journal_entries e ON e.id=p.entry_id JOIN ledger_accounts a ON a.id=p.account_id
      WHERE a.owner_type='CHARACTER' AND a.owner_id = ANY(${cids}::uuid[]) ORDER BY p.id DESC LIMIT 100`.execute(this.db).then((r) => r.rows) : [];
    void accIds;
    return {
      user: u, warnings, bans, whitelist: wl, sessions, securityEvents: security,
      characters: chars.map((c) => {
        const acc = wealth.filter((w) => w.owner_id === c.id);
        const money = acc.reduce((s, x) => s + BigInt(x.balance), 0n);
        const vv = vehicles.filter((v) => v.owner_character_id === c.id); const pp = props.filter((p) => p.owner_character_id === c.id); const it = items.find((i: any) => i.owner === c.id);
        const assetValue = vv.reduce((s, v) => s + BigInt(v.price), 0n) + pp.reduce((s, p) => s + BigInt(p.list_price), 0n) + BigInt(it?.value || 0);
        return { id: c.public_id, uuid: c.id, name: `${c.last_name} ${c.first_name}`, status: c.status, job: c.job, createdAt: c.created_at, accounts: acc, money: money.toString(),
          vehicles: vv.map((v) => ({ plate: v.plate, name: `${v.make} ${v.model}`, status: v.status, value: v.price })), properties: pp.map((p) => ({ id: p.public_id, name: p.name, address: p.address, value: p.list_price })),
          items: it ? { stacks: it.stacks, value: it.value } : { stacks: 0, value: '0' }, netWorth: (money + assetValue).toString() };
      }),
      transactions: tx, ownershipHistory: ownership,
    };
  }

  /** Gyanús tranzakciók: küszöb feletti összegek, sűrű utalások, frissen létrehozott karakterek közötti nagy mozgások. */
  async suspicious(hours = 72) {
    const threshold = await this.settings.big('suspicious_transfer_threshold');
    const big = await sql<any>`SELECT e.id, e.created_at, e.type, e.reason, p.amount::text AS amount, c.public_id, c.created_at AS char_created
      FROM postings p JOIN journal_entries e ON e.id=p.entry_id JOIN ledger_accounts a ON a.id=p.account_id LEFT JOIN characters c ON c.id=a.owner_id AND a.owner_type='CHARACTER'
      WHERE e.created_at > now() - make_interval(hours => ${hours}) AND p.amount >= ${threshold.toString()}::bigint AND a.owner_type='CHARACTER' AND e.type IN ('TRANSFER','SALE','RENT','GRANT')
      ORDER BY p.amount DESC LIMIT 100`.execute(this.db);
    const burst = await sql<any>`SELECT c.public_id, COUNT(*)::int AS n, SUM(-p.amount)::text AS total FROM postings p JOIN journal_entries e ON e.id=p.entry_id JOIN ledger_accounts a ON a.id=p.account_id
      JOIN characters c ON c.id=a.owner_id WHERE a.owner_type='CHARACTER' AND p.amount<0 AND e.type='TRANSFER' AND e.created_at > now() - interval '1 hour'
      GROUP BY c.public_id HAVING COUNT(*) >= 20 ORDER BY n DESC LIMIT 50`.execute(this.db);
    const underpriced = await sql<any>`SELECT l.public_id, l.asset_type, l.price::text, m.price::text AS catalog, s.public_id AS seller, b.public_id AS buyer, l.closed_at
      FROM market_listings l JOIN vehicles v ON v.id=l.asset_id AND l.asset_type='VEHICLE' JOIN vehicle_models m ON m.code=v.model_code
      JOIN characters s ON s.id=l.seller_character_id LEFT JOIN characters b ON b.id=l.buyer_character_id
      WHERE l.status='SOLD' AND l.closed_at > now() - make_interval(hours => ${hours}) AND l.price * 5 < m.price ORDER BY l.closed_at DESC LIMIT 50`.execute(this.db);
    return { threshold: threshold.toString(), hours, largeMovements: big.rows.map((r: any) => ({ ...r, newCharacter: r.char_created && Date.now() - new Date(r.char_created).getTime() < 3 * 86400000 })),
      bursts: burst.rows, underpricedSales: underpriced.rows };
  }

  async revokeWhitelist(a: AuthUser, userId: string, reason: string) {
    if (!reason || reason.trim().length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 5 karakter).');
    const t = await this.db.selectFrom('users').select(['id', 'role']).where('id', '=', userId).executeTakeFirst();
    if (!t) throw notFound('USER_NOT_FOUND', 'Nincs ilyen felhasználó.');
    if (t.id === a.id || ROLE_RANK[t.role] >= ROLE_RANK[a.role]) throw forbidden('RANK', 'Magasabb vagy azonos rangú felhasználót nem kezelhetsz.');
    if (t.role !== 'PLAYER') throw bad('NOT_PLAYER', 'Csak játékos whitelistje vonható vissza.');
    await this.dbs.tx(async (tx) => {
      await tx.updateTable('users').set({ role: 'APPLICANT', updated_at: new Date() }).where('id', '=', t.id).execute();
      await tx.updateTable('whitelist_applications').set({ status: 'REJECTED', review_note: `Whitelist visszavonva: ${reason}`, reviewed_by: a.id, decided_at: new Date(), updated_at: new Date() })
        .where('user_id', '=', t.id).where('status', '=', 'APPROVED').execute();
      await tx.updateTable('characters').set({ status: 'LOCKED' }).where('user_id', '=', t.id).where('status', '=', 'ACTIVE').execute();
      await this.audit.log('whitelist.revoke', { actor: a.id, targetType: 'user', targetId: t.id, data: { reason } }, tx);
    });
    const ss = await this.db.selectFrom('sessions').select('id').where('user_id', '=', t.id).where('revoked_at', 'is', null).execute();
    if (ss.length) await this.redis.client.del(...ss.map((s) => `sess:${s.id}`));
    return { ok: true };
  }
}
