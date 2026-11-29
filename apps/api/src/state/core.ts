import { Injectable } from '@nestjs/common';
import { createHmac } from 'crypto';
import { sql } from 'kysely';
import { DbService } from '../db/db.service';
import { LedgerService, EntryInput } from '../economy/ledger.service';
import { SettingsService } from '../common/settings.service';
import { AuditService } from '../common/audit.service';
import { AssetsCore, T } from '../assets/core.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, forbidden, notFound } from '../common/errors';
import { config } from '../config/config';

export type Tx = T;
export const INSTITUTION_TYPES: Record<string, string> = {
  GOVERNMENT: 'Kormányzat', MUNICIPALITY: 'Önkormányzat', TAX: 'Adóhatóság', POLICE: 'Rendőrség', EMS: 'Mentőszolgálat', FIRE: 'Tűzoltóság', COURT: 'Bíróság',
  PROSECUTION: 'Ügyészség', PRISON: 'Büntetés-végrehajtás', TRANSPORT: 'Közlekedési hatóság', CENTRAL_BANK: 'Központi bank', GOV_WINDOW: 'Kormányablak',
};
/** IC jogosultságok – az intézményi beosztáshoz kötöttek, NEM az OOC (felhasználói) szerepkörhöz. */
export const IC_PERMISSIONS: Record<string, string> = {
  'police.mdt': 'MDT-lekérdezés (karakter, rendszám)', 'police.case': 'Esetkezelés', 'police.fine': 'Helyszíni bírság', 'police.arrest': 'Előállítás / letartóztatás',
  'police.evidence': 'Bizonyítékkezelés', 'police.bolo': 'Körözés', 'police.warrant': 'Elfogatóparancs kérése', 'police.reports': 'Feljelentések kezelése', 'police.audit': 'Lekérdezési napló',
  'police.warrant.approve': 'Elfogatóparancs jóváhagyása (bíró)', 'dispatch.view': 'Diszpécser-nézet', 'dispatch.manage': 'Egységirányítás',
  'ems.view': 'Betegadatok megtekintése', 'ems.treat': 'Ellátás rögzítése', 'ems.prescribe': 'Receptírás', 'ems.surgery': 'Műtét', 'ems.records': 'Egészségügyi adatlap', 'ems.bill': 'Számlázás', 'ems.stock': 'Kórházi készlet',
  'court.clerk': 'Bírósági ügyvitel', 'court.judge': 'Ítélkezés', 'court.appeal': 'Fellebbezés elbírálása', 'court.prosecute': 'Vádemelés',
  'prison.guard': 'Fogvatartás', 'prison.manage': 'Intézetvezetés', 'transport.registry': 'Gépjármű-nyilvántartás', 'transport.exam': 'Vizsgáztatás',
  'docs.review': 'Kérelmek elbírálása', 'docs.revoke': 'Okmány visszavonása', 'complaints.handle': 'Panaszok kezelése', 'tax.manage': 'Adóügyek', 'faction.manage': 'Frakcióvezetés (felvétel, beosztás)',
};

export interface Membership { id: string; institution_id: string; character_id: string; rank_id: string; badge_no: string; is_leader: boolean; permissions: string[]; rank_name: string; level: number; inst_type: string; inst_code: string; inst_name: string; inst_public_id: string; account_id: string }

/** CORE 4.0 közös segédréteg: jogosultság, szolgálat, naplózás, okmány-aláírás, hatályos jog. */
@Injectable()
export class StateCore {
  constructor(public dbs: DbService, public ledger: LedgerService, public settings: SettingsService, public audit: AuditService, public assets: AssetsCore) {}
  get db() { return this.dbs.db as any; }
  tx<R>(fn: (t: any) => Promise<R>) { return this.dbs.tx(fn as any) as Promise<R>; }
  post(e: EntryInput, t?: Tx) { return this.ledger.post(e, t); }
  myChar(u: AuthUser, cid: string, t?: Tx) { return this.assets.myChar(u, cid, t); }
  keyLock(t: Tx, key: string) { return this.assets.keyLock(t, key); }
  async nextId(t: any, prefix: string, pad = 6): Promise<string> { return (await sql<{ id: string }>`SELECT gov_next_id(${prefix}, ${pad}) AS id`.execute(t)).rows[0].id; }
  sys(kind: 'TREASURY' | 'TAX_REVENUE', t?: Tx) { return (t || this.dbs.db).selectFrom('ledger_accounts').selectAll().where('owner_id', 'is', null).where('kind', '=', kind).executeTakeFirstOrThrow(); }
  charAccount(t: Tx | undefined, charId: string, kind: 'CASH' | 'CHECKING') { return this.assets.account(t, charId, kind); }
  async int(key: string) { return this.settings.int(key); }
  async big(key: string) { return this.settings.big(key); }

  // ---------- intézmények ----------
  async inst(idOrCode: string, t?: Tx) {
    const i = await sql<any>`SELECT i.*, l.public_id AS location_public_id, l.x, l.y, l.address FROM institutions i LEFT JOIN map_locations l ON l.id = i.location_id
      WHERE i.id::text = ${idOrCode} OR i.public_id = ${String(idOrCode).toUpperCase()} OR i.code = ${String(idOrCode).toUpperCase()}`.execute(t || this.dbs.db);
    if (!i.rows[0]) throw notFound('INSTITUTION_NOT_FOUND', 'Nincs ilyen intézmény.');
    return i.rows[0];
  }
  async instByType(type: string, t?: Tx) {
    const i = (await sql<any>`SELECT * FROM institutions WHERE type = ${type} AND status = 'ACTIVE' ORDER BY public_id LIMIT 1`.execute(t || this.dbs.db)).rows[0];
    if (!i) throw notFound('INSTITUTION_NOT_FOUND', 'Nincs ilyen típusú aktív intézmény.');
    return i;
  }

  // ---------- IC jogosultság ----------
  /** A karakter aktív tagságai (beosztással és jogosultságokkal). */
  async memberships(charId: string, t?: Tx): Promise<Membership[]> {
    return (await sql<Membership>`SELECT m.id, m.institution_id, m.character_id, m.rank_id::text, m.badge_no, m.is_leader, r.permissions, r.name AS rank_name, r.level,
        i.type AS inst_type, i.code AS inst_code, i.name AS inst_name, i.public_id AS inst_public_id, i.account_id
      FROM institution_members m JOIN institution_ranks r ON r.id = m.rank_id JOIN institutions i ON i.id = m.institution_id
      WHERE m.character_id = ${charId} AND m.status = 'ACTIVE' AND i.status = 'ACTIVE'`.execute(t || this.dbs.db)).rows;
  }
  /**
   * IC jogosultság ellenőrzése MINDEN végponton: a bejelentkezett felhasználó saját karaktere, aktív tagság egy intézményben,
   * amelynek beosztása tartalmazza a jogot. duty=true esetén a karakternek szolgálatban is kell lennie abban az intézményben.
   */
  async ic(u: AuthUser, cid: string, perm: string, o: { type?: string; duty?: boolean; institutionId?: string } = {}, t?: Tx) {
    const c = await this.myChar(u, cid, t);
    if (c.status !== 'ACTIVE') throw forbidden('CHARACTER_INACTIVE', 'A karakter nem aktív.');
    const ms = (await this.memberships(c.id, t)).filter((m) => (!o.type || m.inst_type === o.type) && (!o.institutionId || m.institution_id === o.institutionId)
      && (m.permissions.includes(perm) || (perm === 'faction.manage' && m.is_leader)));
    if (!ms.length) throw forbidden('IC_PERMISSION', `Ehhez a művelethez nincs IC jogosultságod (${IC_PERMISSIONS[perm] || perm}).`);
    // CORE 8.0: rendőrségi jog (police.* / dispatch.*) rendőrségi tagságon át – felfüggesztett rendőr semmit sem érhet el,
    // és szolgálaton kívül a rendőrségi adatbázisok sem (police_offduty_access = 0, alapértelmezés).
    if ((perm.startsWith('police.') || perm.startsWith('dispatch.')) && perm !== 'police.warrant.approve' && ms.some((x) => x.inst_type === 'POLICE')) {
      const susp = await (t || this.dbs.db).selectFrom('police_discipline' as any).select('public_id').where('character_id', '=', c.id).where('status', '=', 'ACTIVE')
        .where('sanction', '=', 'FELFUGGESZTES').where('suspended_until', '>', new Date()).executeTakeFirst();
      if (susp) throw forbidden('SUSPENDED', 'A szolgálatból fel vagy függesztve (fegyelmi) – rendőrségi hozzáférésed szünetel.');
      if (!o.duty && ms.every((x) => x.inst_type === 'POLICE') && !(await this.settings.int('police_offduty_access'))) o = { ...o, duty: true };
    }
    let m = ms[0];
    if (o.duty) {
      const d = await (t || this.dbs.db).selectFrom('duty_sessions' as any).select(['institution_id', 'id', 'unit_id']).where('character_id', '=', c.id).where('ended_at', 'is', null).executeTakeFirst() as any;
      if (!d || !ms.find((x) => x.institution_id === d.institution_id)) throw forbidden('NOT_ON_DUTY', 'Ehhez szolgálatban kell lenned (MDT → Szolgálatba lépés).');
      m = ms.find((x) => x.institution_id === d.institution_id)!;
      return { c, m, duty: d };
    }
    return { c, m, duty: null as any };
  }
  /** A rendőrségi / egészségügyi adatlekérdezések megváltoztathatatlan naplója. */
  logQuery(t: any, u: AuthUser, charId: string, instId: string, kind: string, query: string, count: number) {
    return t.insertInto('police_query_log').values({ user_id: u.id, character_id: charId, institution_id: instId, kind, query: query.slice(0, 200), result_count: count }).execute();
  }

  // ---------- IC adatnézet (OOC adat nélkül) ----------
  /** Karakter azonosítása IC módon (NB-azonosító vagy személyi szám). A felhasználói (OOC) adatok soha nem kerülnek a válaszba. */
  async icChar(ref: string, t?: Tx) {
    const r = (await sql<any>`SELECT id, public_id, personal_id, first_name, last_name, birth_date, gender, nationality, address, phone, status FROM characters
      WHERE public_id = ${String(ref || '').trim().toUpperCase()} OR personal_id = ${String(ref || '').trim()} OR id::text = ${String(ref || '')}`.execute(t || this.dbs.db)).rows[0];
    if (!r) throw notFound('CHARACTER_NOT_FOUND', 'Nincs ilyen állampolgár a nyilvántartásban.');
    return r;
  }
  static icView(r: any) {
    return { id: r.public_id, personalId: r.personal_id, name: `${r.last_name} ${r.first_name}`, lastName: r.last_name, firstName: r.first_name, birthDate: r.birth_date,
      gender: r.gender, nationality: r.nationality, address: r.address, phone: r.phone, status: r.status };
  }

  // ---------- okmány-aláírás (hamisítás ellen) – kulcsgyűrű, kulcsazonosító + verzió ----------
  /**
   * Kulcsgyűrű a környezetből (a titkok soha nem kerülnek a forráskódba, az adatbázisba vagy a naplóba):
   *  - DOCUMENT_SIGNING_KEYS="kid1=titok1;kid2=titok2"  (új, v2 aláírás)
   *  - DOCUMENT_SIGNING_ACTIVE_KID=kid2                  (az új okmányokat ezzel írjuk alá)
   *  - 'legacy-v1': a 4.0-ban kiállított okmányok kulcsa (DOCUMENT_SIGNING_SECRET vagy JWT_SECRET), csak ELLENŐRZÉSRE.
   * Kulcscsere: új kid hozzáadása + aktív kid átállítása; a régi kid a gyűrűben marad, így a korábbi okmányok ellenőrizhetők.
   */
  static keyring() {
    const env = `${process.env.DOCUMENT_SIGNING_KEYS || ''}|${process.env.DOCUMENT_SIGNING_ACTIVE_KID || ''}|${config.documentSigningSecret ? 1 : 0}`;
    if (StateCore._kr && StateCore._kr.env === env) return StateCore._kr;
    const keys = new Map<string, { version: number; key: Buffer }>();
    keys.set('legacy-v1', { version: 1, key: createHmac('sha256', config.documentSigningSecret || config.jwtSecret).update('nemesis-documents-v1').digest() });
    for (const part of String(process.env.DOCUMENT_SIGNING_KEYS || '').split(';').map((x) => x.trim()).filter(Boolean)) {
      const i = part.indexOf('=');
      if (i < 1) continue;
      const kid = part.slice(0, i).trim(), secret = part.slice(i + 1);
      if (!/^[A-Za-z0-9_.-]{2,40}$/.test(kid) || kid === 'legacy-v1' || secret.length < 32) continue; // érvénytelen bejegyzés kihagyva (a titkot nem naplózzuk)
      keys.set(kid, { version: 2, key: createHmac('sha256', secret).update('nemesis-documents-v2').digest() });
    }
    const wanted = process.env.DOCUMENT_SIGNING_ACTIVE_KID || '';
    const active = wanted && keys.has(wanted) ? wanted : 'legacy-v1';
    StateCore._kr = { env, keys, active };
    return StateCore._kr;
  }
  private static _kr: { env: string; keys: Map<string, { version: number; key: Buffer }>; active: string } | null = null;
  /** Nyilvános kulcsinformáció (Owner): kid, verzió, aktív-e, ujjlenyomat – titok nélkül. */
  static keyInfo() {
    const kr = StateCore.keyring();
    return [...kr.keys.entries()].map(([kid, k]) => ({ kid, version: k.version, active: kid === kr.active, fingerprint: createHmac('sha256', k.key).update('fingerprint').digest('hex').slice(0, 16) }));
  }
  static canonical(d: { public_id: string; type_code: string; character_id: string; issued_at: Date | string; expires_at: Date | string | null; data: any }) {
    const iso = (x: any) => (x ? new Date(x).toISOString() : '');
    const keys = Object.keys(d.data || {}).sort();
    return [d.public_id, d.type_code, d.character_id, iso(d.issued_at), iso(d.expires_at), JSON.stringify(d.data, keys)].join('|');
  }
  private static mac(kid: string, d: Parameters<typeof StateCore.canonical>[0]) {
    const k = StateCore.keyring().keys.get(kid);
    if (!k) return null;
    const payload = k.version === 1 ? StateCore.canonical(d) : `v2|${kid}|${StateCore.canonical(d)}`;
    return createHmac('sha256', k.key).update(payload).digest('hex');
  }
  /** Aláírás az aktív kulccsal; visszaadja a kulcsazonosítót és a verziót is (az okmányon tárolva). */
  sign(d: Parameters<typeof StateCore.canonical>[0]) {
    const kr = StateCore.keyring();
    return { signature: StateCore.mac(kr.active, d)!, kid: kr.active, version: kr.keys.get(kr.active)!.version };
  }
  /** Ellenőrzés a kiállításkori kulccsal. 'KEY_UNAVAILABLE': a kulcs nincs a gyűrűben – nem bizonyítható, de nem is „hamis”. */
  verifySig(d: Parameters<typeof StateCore.canonical>[0] & { signature: string; sig_kid?: string }): boolean | 'KEY_UNAVAILABLE' {
    const mac = StateCore.mac(d.sig_kid || 'legacy-v1', d);
    if (mac === null) return 'KEY_UNAVAILABLE';
    const a = Buffer.from(mac), b = Buffer.from(String(d.signature || ''));
    return a.length === b.length && require('crypto').timingSafeEqual(a, b);
  }

  // ---------- hatályos jog ----------
  /** Egy törvénycikk az ADOTT IDŐPONTBAN hatályos verziója (a büntetés az elkövetéskor hatályos szabályhoz kötődik). */
  async lawAt(code: string, at: Date, t?: Tx) {
    const r = (await sql<any>`SELECT * FROM laws WHERE code = ${String(code).toUpperCase()} AND valid_from <= ${at} AND (valid_to IS NULL OR valid_to > ${at}) ORDER BY version DESC LIMIT 1`.execute(t || this.dbs.db)).rows[0];
    if (!r) throw bad('LAW_NOT_IN_FORCE', `A(z) ${code} jogszabály az elkövetés időpontjában nem volt hatályban.`);
    return r;
  }
  async lawById(id: string | number, t?: Tx) {
    const r = (await sql<any>`SELECT * FROM laws WHERE id = ${String(id)}::bigint`.execute(t || this.dbs.db)).rows[0];
    if (!r) throw notFound('LAW_NOT_FOUND', 'Nincs ilyen jogszabályverzió.');
    return r;
  }
  /** Egy karakter fizetési számlája: előbb bankszámla, ha nincs elég rajta, készpénz – a hívó választhat. */
  async payAccount(t: Tx, charId: string, from: 'CASH' | 'CHECKING' = 'CHECKING') { return (await this.charAccount(t, charId, from)).id; }
}
