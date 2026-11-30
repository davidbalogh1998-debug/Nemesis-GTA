import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { BizCore, T } from './core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';
import { can } from '../common/roles';

export const EDU_LICENSES = ['GEPKEZELO', 'TARGONCA', 'MENTOS_KEPESITES', 'ORVOSI_ENGEDELY', 'RENDOR_VIZSGA', 'AUTOSZERELO_KEPESITES', 'SZAKACS', 'VENDEGLATO',
  // CORE 9.0 szakmai képzések
  'JOGOSITVANY_C', 'EPITOIPARI_KEPESITES', 'VILLANYSZERELO_KEPESITES', 'HALASZJEGY', 'VAGYONOR_IGAZOLVANY', 'INGATLAN_KEPESITES', 'BIZTOSITASI_KEPESITES', 'KONYVELOI_KEPESITES'];
const EDU = ['Általános iskola', 'Szakmunkásképző', 'Érettségi', 'Főiskola', 'Egyetem'];

/**
 * Munkaerőpiac: munkakörök, állásportál, jelentkezés, munkaszerződés, munkaidő-nyilvántartás, bérszámfejtés.
 * A bér mindig a munkáltató számlájáról (cég vagy Államkincstár) kerül a dolgozóhoz – pénzkibocsátás nincs.
 * Bruttó bér = munkaidő × órabér (vagy teljesítmény × egységár); levonás: SZJA + munkavállalói járulék; a munkáltató ezen felül szochót fizet.
 */
@Injectable()
export class JobsService {
  /** CORE 9.0: a Job Engine kiegészítései (igazolt feladatok, prémium, fizetett szabadság) – körkörös függőség nélkül */
  static extras: { collect?: (t: any, contractIds: string[]) => Promise<any[]>; markPaid?: (t: any, items: any[], contractId: string, payslipId: string) => Promise<void> } = {};
  constructor(private k: BizCore) {}
  private get db() { return this.k.db; }

  types() { return this.db.selectFrom('job_types').selectAll().where('active', '=', true).orderBy('category').orderBy('name').execute(); }

  async postings(q: { job?: string; q?: string }) {
    let qb = this.db.selectFrom('job_postings as p').innerJoin('job_types as j', 'j.code', 'p.job_code').leftJoin('businesses as b', 'b.id', 'p.business_id').leftJoin('map_locations as l', 'l.id', 'p.location_id')
      .select(['p.id', 'p.public_id', 'p.title', 'p.description', 'p.pay_type', 'p.rate', 'p.work_hours', 'p.slots', 'p.created_at', 'j.code as job_code', 'j.name as job_name', 'j.category', 'j.unit_name', 'j.requirements', 'j.tools', 'j.levels',
        'b.public_id as business_id', 'b.name as business_name', 'l.name as location_name', 'l.address', 'l.x', 'l.y',
        (eb) => eb.selectFrom('employment_contracts as e').select((e2) => e2.fn.countAll<string>().as('n')).whereRef('e.posting_id', '=', 'p.id').where('e.status', '=', 'ACTIVE').as('filled')])
      .where('p.status', '=', 'OPEN').orderBy('p.created_at', 'desc');
    if (q.job) qb = qb.where('p.job_code', '=', q.job);
    if (q.q) { const s = `%${q.q.toLowerCase().replace(/[%_]/g, '')}%`; qb = qb.where((eb) => eb.or([eb(sql`lower(p.title)`, 'like', s), eb(sql`lower(j.name)`, 'like', s), eb(sql`lower(coalesce(b.name,''))`, 'like', s)])); }
    return { items: (await qb.limit(200).execute()).map((p) => ({ ...p, employer: p.business_name || 'Magyar Állam', filled: +(p.filled || 0) })) };
  }

  /** Álláshirdetés: cég ügyvezetője (céges munkakör) vagy személyzet (állami munkakör). */
  async createPosting(u: AuthUser, d: { characterId?: string; businessId?: string; jobCode: string; title?: string; description?: string; rate?: string; slots?: number; locationId?: string; workHours?: string;
    employmentType?: 'FULL' | 'PART' | 'CASUAL'; weeklyHours?: number; trialDays?: number; commissionBps?: number; profession?: string }) {
    const j = await this.db.selectFrom('job_types').selectAll().where('code', '=', d.jobCode).where('active', '=', true).executeTakeFirst();
    if (!j) throw notFound('JOB_NOT_FOUND', 'Nincs ilyen munkakör.');
    let businessId: string | null = null;
    if (d.businessId) {
      if (j.employer_kind === 'STATE') throw bad('STATE_JOB', 'Ez a munkakör csak állami munkáltatónál tölthető be.');
      const { b } = await this.k.managed(u, d.characterId!, d.businessId); businessId = b.id;
    } else {
      if (!can(u.role, 'jobs.manage')) throw forbidden('NO_PERMISSION', 'Állami álláshirdetést csak a személyzet adhat fel.');
      if (j.employer_kind === 'BUSINESS') throw bad('BUSINESS_JOB', 'Ez a munkakör vállalkozásnál tölthető be.');
    }
    const rate = d.rate ? BigInt(d.rate) : BigInt(j.default_rate);
    const minWage = await this.k.settings.big('min_wage_hourly');
    if (j.pay_type === 'HOURLY' && rate < minWage) throw bad('BELOW_MIN_WAGE', `Az órabér nem lehet kevesebb a minimálbérnél (${minWage} NFt/óra).`);
    // CORE 9.0: munkaviszony-feltételek a hirdetésben (teljes / rész / alkalmi, próbaidő, jutalék, szakma)
    const et = d.employmentType || 'FULL'; if (!['FULL', 'PART', 'CASUAL'].includes(et)) throw bad('BAD_TYPE', 'Munkaviszony: FULL / PART / CASUAL.');
    if (d.weeklyHours !== undefined) { const lim = et === 'CASUAL' ? await this.k.settings.int('wf_casual_max_hours') : et === 'PART' ? await this.k.settings.int('wf_part_time_max_hours') : 60;
      if (!(Number.isInteger(d.weeklyHours) && d.weeklyHours >= 1 && d.weeklyHours <= lim)) throw bad('BAD_HOURS', `Heti óraszám 1–${lim}.`); }
    if (d.trialDays !== undefined && !(d.trialDays >= 0 && d.trialDays <= 90)) throw bad('BAD_TRIAL', 'Próbaidő 0–90 nap.');
    if (d.commissionBps !== undefined && !(d.commissionBps >= 0 && d.commissionBps <= 5000)) throw bad('BAD_COMMISSION', 'Jutalék 0–5000 bp.');
    let prof: string | null = null;
    if (d.profession) { const p = await (this.db as any).selectFrom('wf_professions').select(['code', 'job_code']).where('code', '=', d.profession.toUpperCase()).executeTakeFirst(); if (!p || p.job_code !== j.code) throw bad('PROFESSION_MISMATCH', 'A szakma nem ehhez a munkakörhöz tartozik.'); prof = p.code; }
    else prof = (await (this.db as any).selectFrom('wf_professions').select('code').where('job_code', '=', j.code).executeTakeFirst())?.code || null;
    let locationId: string | null = null;
    if (d.locationId) { const l = await this.db.selectFrom('map_locations').select('id').where('public_id', '=', d.locationId.toUpperCase()).executeTakeFirst(); if (!l) throw notFound('LOCATION_NOT_FOUND', 'Nincs ilyen helyszín.'); locationId = l.id; }
    return this.k.dbs.tx(async (t) => {
      const publicId = await this.k.seqId(t, 'job_posting_seq', 'ALL');
      await t.insertInto('job_postings').values({ public_id: publicId, job_code: j.code, business_id: businessId, location_id: locationId, title: (d.title || j.name).slice(0, 120), description: (d.description || '').slice(0, 2000),
        pay_type: j.pay_type, rate: rate.toString(), work_hours: d.workHours || j.work_hours, slots: d.slots || 1, created_by: u.id,
        employment_type: et, weekly_hours: d.weeklyHours ?? null, trial_days: d.trialDays ?? 0, commission_bps: d.commissionBps ?? 0, profession_code: prof } as any).execute();
      return { ok: true, publicId };
    });
  }
  async closePosting(u: AuthUser, id: string, cid?: string) {
    const p = await this.db.selectFrom('job_postings').selectAll().where('public_id', '=', id.toUpperCase()).executeTakeFirst();
    if (!p) throw notFound('POSTING_NOT_FOUND', 'Nincs ilyen hirdetés.');
    if (p.business_id) await this.k.managed(u, cid!, p.business_id); else if (!can(u.role, 'jobs.manage')) throw forbidden('NO_PERMISSION', 'Nincs jogosultságod.');
    await this.db.updateTable('job_postings').set({ status: 'CLOSED' }).where('id', '=', p.id).execute();
    return { ok: true };
  }

  /** Jelentkezés: a képzettségi követelményeket (jogosítvány, végzettség) a szerver ellenőrzi. */
  async apply(u: AuthUser, postingId: string, d: { characterId: string; message?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const p = await this.db.selectFrom('job_postings as p').innerJoin('job_types as j', 'j.code', 'p.job_code').selectAll('p').select(['j.requirements']).where('p.public_id', '=', postingId.toUpperCase()).executeTakeFirst();
    if (!p || p.status !== 'OPEN') throw notFound('POSTING_NOT_FOUND', 'Nincs ilyen nyitott álláshirdetés.');
    const req = { ...(p.requirements || {}) };
    // CORE 6.0: képzéshez kötött szakmai engedélyek – a tulajdonos kikapcsolhatja (edu_requirements_enabled)
    if (req.licenses?.length && !(await this.k.settings.int('edu_requirements_enabled'))) req.licenses = req.licenses.filter((l: string) => !EDU_LICENSES.includes(l));
    if (req.licenses?.length) {
      const have = (await this.db.selectFrom('character_licenses').select('type').where('character_id', '=', c.id).where('status', '=', 'VALID').execute()).map((l) => l.type);
      const miss = req.licenses.filter((l: string) => !have.includes(l));
      if (miss.length) throw bad('REQUIREMENTS', `Hiányzó engedély: ${miss.join(', ')}.`);
    }
    if (req.education) {
      const ch = await this.db.selectFrom('characters').select('education').where('id', '=', c.id).executeTakeFirstOrThrow();
      if (EDU.indexOf(ch.education) < EDU.indexOf(req.education)) throw bad('REQUIREMENTS', `Szükséges végzettség: ${req.education}.`);
    }
    if (await this.db.selectFrom('employment_contracts').select('id').where('character_id', '=', c.id).where('posting_id', '=', p.id).where('status', '=', 'ACTIVE').executeTakeFirst()) throw conflict('ALREADY_EMPLOYED', 'Már itt dolgozol.');
    try {
      const a = await this.db.insertInto('job_applications').values({ posting_id: p.id, character_id: c.id, message: (d.message || '').slice(0, 1000) }).returning('id').executeTakeFirstOrThrow();
      return { ok: true, applicationId: a.id };
    } catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_APPLIED', 'Erre az állásra már jelentkeztél.'); throw e; }
  }
  async applicationsFor(u: AuthUser, bid: string, cid: string) {
    const { b } = await this.k.managed(u, cid, bid);
    return { items: await this.db.selectFrom('job_applications as a').innerJoin('job_postings as p', 'p.id', 'a.posting_id').innerJoin('characters as c', 'c.id', 'a.character_id')
      .select(['a.id', 'a.message', 'a.status', 'a.created_at', 'p.public_id as posting', 'p.title', 'c.public_id as char_id', 'c.last_name', 'c.first_name', 'c.education'])
      .where('p.business_id', '=', b.id).where('a.status', '=', 'PENDING').orderBy('a.created_at').execute() };
  }
  async myApplications(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    return { items: await this.db.selectFrom('job_applications as a').innerJoin('job_postings as p', 'p.id', 'a.posting_id').leftJoin('businesses as b', 'b.id', 'p.business_id')
      .select(['a.id', 'a.status', 'a.created_at', 'a.decided_at', 'p.public_id', 'p.title', 'b.name as employer']).where('a.character_id', '=', c.id).orderBy('a.created_at', 'desc').limit(50).execute() };
  }

  /** Jelentkezés elbírálása; elfogadáskor munkaszerződés jön létre. Állami hirdetésnél a személyzet dönt. */
  async decide(u: AuthUser, appId: string, d: { characterId?: string; accept: boolean }) {
    return this.k.dbs.tx(async (t) => {
      const a = await t.selectFrom('job_applications').selectAll().where('id', '=', appId).forUpdate().executeTakeFirst();
      if (!a) throw notFound('APPLICATION_NOT_FOUND', 'Nincs ilyen jelentkezés.');
      const p = await t.selectFrom('job_postings').selectAll().where('id', '=', a.posting_id).forUpdate().executeTakeFirstOrThrow();
      if (p.business_id) await this.k.managed(u, d.characterId!, p.business_id, t); else if (!can(u.role, 'jobs.manage')) throw forbidden('NO_PERMISSION', 'Nincs jogosultságod.');
      if (a.status !== 'PENDING') throw conflict('NOT_PENDING', 'A jelentkezés már el van bírálva.');
      if (!d.accept) { await t.updateTable('job_applications').set({ status: 'REJECTED', decided_at: new Date() }).where('id', '=', a.id).execute(); return { ok: true }; }
      const filled = await t.selectFrom('employment_contracts').select((eb) => eb.fn.countAll<string>().as('n')).where('posting_id', '=', p.id).where('status', '=', 'ACTIVE').executeTakeFirstOrThrow();
      if (+filled.n >= p.slots) throw conflict('NO_SLOTS', 'Az állás betelt.');
      const active = await t.selectFrom('employment_contracts').select((eb) => eb.fn.countAll<string>().as('n')).where('character_id', '=', a.character_id).where('status', '=', 'ACTIVE').executeTakeFirstOrThrow();
      if (+active.n >= 2) throw conflict('TOO_MANY_JOBS', 'A jelentkezőnek már két aktív munkaviszonya van.');
      const cid = await this.k.seqId(t, 'contract_seq', 'MSZ');
      const pp: any = p;
      const ct = await t.insertInto('employment_contracts').values({ public_id: cid, posting_id: p.id, job_code: p.job_code, business_id: p.business_id, character_id: a.character_id, pay_type: p.pay_type, rate: p.rate,
        employment_type: pp.employment_type || 'FULL', weekly_hours: pp.weekly_hours ?? null, commission_bps: pp.commission_bps || 0, profession_code: pp.profession_code || null,
        trial_until: pp.trial_days ? new Date(Date.now() + pp.trial_days * 86400000) : null } as any)
        .returning('id').executeTakeFirstOrThrow();
      await t.updateTable('job_applications').set({ status: 'ACCEPTED', decided_at: new Date() }).where('id', '=', a.id).execute();
      const jn = (await t.selectFrom('job_types').select('name').where('code', '=', p.job_code).executeTakeFirstOrThrow()).name;
      const emp = p.business_id ? (await t.selectFrom('businesses').select('name').where('id', '=', p.business_id).executeTakeFirstOrThrow()).name : 'Magyar Állam';
      await t.updateTable('characters').set({ job: `${jn} (${emp})`.slice(0, 100) }).where('id', '=', a.character_id).execute();
      await this.k.audit.log('job.hire', { actor: u.id, targetType: 'contract', targetId: cid, data: { posting: p.public_id, character: a.character_id } }, t);
      return { ok: true, contract: cid, contractId: ct.id };
    });
  }

  /** Munkaviszony megszüntetése (dolgozó felmond vagy munkáltató elbocsát). A ki nem fizetett műszakok a következő bérfizetésben rendeződnek. */
  async endContract(u: AuthUser, contractId: string, d: { characterId: string; reason?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.dbs.tx(async (t) => {
      const ct = await t.selectFrom('employment_contracts').selectAll().where((eb) => eb.or([eb(sql`id::text`, '=', contractId), eb('public_id', '=', contractId.toUpperCase())])).forUpdate().executeTakeFirst();
      if (!ct || ct.status !== 'ACTIVE') throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen aktív munkaszerződés.');
      if (ct.character_id !== c.id) { if (!ct.business_id) throw forbidden('NO_PERMISSION', 'Nincs jogosultságod.'); await this.k.member(ct.business_id, c.id, true, t); }
      await t.updateTable('work_shifts').set({ ended_at: new Date(), minutes: sql`LEAST(960, GREATEST(0, EXTRACT(EPOCH FROM (now() - started_at))/60))::int` }).where('contract_id', '=', ct.id).where('ended_at', 'is', null).execute();
      await t.updateTable('employment_contracts').set({ status: 'ENDED', ended_at: new Date(), end_reason: (d.reason || (ct.character_id === c.id ? 'Felmondás' : 'Elbocsátás')).slice(0, 200) }).where('id', '=', ct.id).execute();
      const other = await t.selectFrom('employment_contracts').select('id').where('character_id', '=', ct.character_id).where('status', '=', 'ACTIVE').executeTakeFirst();
      if (!other) await t.updateTable('characters').set({ job: 'Munkanélküli' }).where('id', '=', ct.character_id).execute();
      return { ok: true };
    });
  }

  /** Előléptetés a karrierlépcsőn: a bér a szint szorzójával nő. */
  async promote(u: AuthUser, contractId: string, d: { characterId: string }) {
    return this.k.dbs.tx(async (t) => {
      const ct = await t.selectFrom('employment_contracts').selectAll().where('public_id', '=', contractId.toUpperCase()).forUpdate().executeTakeFirst();
      if (!ct || ct.status !== 'ACTIVE' || !ct.business_id) throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen aktív céges munkaszerződés.');
      await this.k.managed(u, d.characterId, ct.business_id, t);
      const j = await t.selectFrom('job_types').select(['levels', 'default_rate']).where('code', '=', ct.job_code).executeTakeFirstOrThrow();
      const lv = (j.levels as any[]).find((x) => x.level === ct.level + 1);
      if (!lv) throw bad('MAX_LEVEL', 'A dolgozó már a legfelső karrierszinten van.');
      const cur = (j.levels as any[]).find((x) => x.level === ct.level) || { mult: 100 };
      const rate = (BigInt(ct.rate) * BigInt(lv.mult)) / BigInt(cur.mult);
      await t.updateTable('employment_contracts').set({ level: ct.level + 1, rate: rate.toString() }).where('id', '=', ct.id).execute();
      return { ok: true, level: ct.level + 1, title: lv.title, rate: rate.toString() };
    });
  }

  // ---------- munkaidő (a GTA VI integrációig kizárólag a Mock Game Adapterből / Game Bridge-ből) ----------
  async shiftStart(contractId: string, source: 'MOCK_ADAPTER' | 'GAME_BRIDGE', at = new Date(), extId?: string) {
    const ct = await this.db.selectFrom('employment_contracts').selectAll().where((eb) => eb.or([eb(sql`id::text`, '=', contractId), eb('public_id', '=', contractId.toUpperCase())])).executeTakeFirst();
    if (!ct || ct.status !== 'ACTIVE') throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen aktív munkaszerződés.');
    try {
      const s = await this.db.insertInto('work_shifts').values({ contract_id: ct.id, started_at: at, source, external_event_id: extId || null }).returning('id').executeTakeFirstOrThrow();
      return { ok: true, shiftId: s.id, contractId: ct.id, characterId: ct.character_id };
    } catch (e: any) { if (e?.code === '23505') throw conflict('SHIFT_OPEN', 'Már van nyitott műszak.'); throw e; }
  }
  async shiftEnd(contractId: string, o: { at?: Date; units?: number; minutes?: number }) {
    const ct = await this.db.selectFrom('employment_contracts').selectAll().where((eb) => eb.or([eb(sql`id::text`, '=', contractId), eb('public_id', '=', contractId.toUpperCase())])).executeTakeFirst();
    if (!ct) throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen munkaszerződés.');
    const s = await this.db.selectFrom('work_shifts').selectAll().where('contract_id', '=', ct.id).where('ended_at', 'is', null).executeTakeFirst();
    if (!s) throw conflict('NO_OPEN_SHIFT', 'Nincs nyitott műszak.');
    const at = o.at || new Date();
    const minutes = o.minutes ?? Math.max(0, Math.min(960, Math.round((at.getTime() - new Date(s.started_at).getTime()) / 60000)));
    if (!(minutes >= 0 && minutes <= 960)) throw bad('BAD_MINUTES', 'Egy műszak legfeljebb 16 óra.');
    await this.db.updateTable('work_shifts').set({ ended_at: new Date(Math.max(at.getTime(), new Date(s.started_at).getTime())), minutes, units: Math.max(0, Math.min(10000, o.units || 0)) }).where('id', '=', s.id).where('ended_at', 'is', null).execute();
    return { ok: true, shiftId: s.id, minutes, characterId: ct.character_id };
  }

  /** Munkahelyem: aktív szerződések, nyitott műszak, ki nem fizetett munkaidő, bérjegyzékek. */
  async mine(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const contracts = await this.db.selectFrom('employment_contracts as e').innerJoin('job_types as j', 'j.code', 'e.job_code').leftJoin('businesses as b', 'b.id', 'e.business_id')
      .leftJoin('job_postings as p', 'p.id', 'e.posting_id').leftJoin('map_locations as l', 'l.id', 'p.location_id')
      .select(['e.id', 'e.public_id', 'e.job_code', 'j.name as job_name', 'j.levels', 'j.tools', 'j.permissions', 'j.unit_name', 'e.level', 'e.pay_type', 'e.rate', 'e.status', 'e.started_at', 'e.ended_at',
        'b.public_id as business_id', 'b.name as business_name', 'p.work_hours', 'l.name as location_name', 'l.address', 'l.x', 'l.y'])
      .where('e.character_id', '=', c.id).orderBy('e.status').orderBy('e.started_at', 'desc').limit(20).execute();
    const ids = contracts.map((x) => x.id);
    const shifts = ids.length ? await this.db.selectFrom('work_shifts').selectAll().where('contract_id', 'in', ids).orderBy('started_at', 'desc').limit(60).execute() : [];
    const slips = await this.db.selectFrom('payslips as s').innerJoin('payroll_runs as r', 'r.id', 's.payroll_id').leftJoin('businesses as b', 'b.id', 'r.business_id')
      .select(['s.id', 's.created_at', 's.minutes', 's.units', 's.gross', 's.income_tax', 's.employee_contrib', 's.net', 'r.public_id as payroll', 'b.name as employer']).where('s.character_id', '=', c.id).orderBy('s.created_at', 'desc').limit(30).execute();
    return {
      contracts: contracts.map((x) => ({ ...x, employer: x.business_name || 'Magyar Állam', levelTitle: ((x.levels as any[]).find((l) => l.level === x.level) || {}).title,
        openShift: shifts.find((s) => s.contract_id === x.id && !s.ended_at) || null,
        unpaidMinutes: shifts.filter((s) => s.contract_id === x.id && s.ended_at && !s.payslip_id).reduce((a, s) => a + (s.minutes || 0), 0),
        unpaidUnits: shifts.filter((s) => s.contract_id === x.id && s.ended_at && !s.payslip_id).reduce((a, s) => a + (s.units || 0), 0) })),
      shifts, payslips: slips.map((s) => ({ ...s, employer: s.employer || 'Magyar Állam' })), mockAdapter: this.mockAllowed(u),
    };
  }
  mockAllowed(_u: AuthUser) { return require('../config/config').mockAdapterAllowed() as boolean; }

  /**
   * Bérszámfejtés és kifizetés egy munkáltatóra (cég vagy állam): minden lezárt, ki nem fizetett műszak elszámolása
   * EGY főkönyvi tételben (munkáltató → dolgozók nettó, NAV: SZJA + járulékok). Ha a munkáltatónak nincs fedezete, semmi nem fizetődik ki.
   */
  async runPayroll(employer: { businessId: string | null; institutionId?: string | null }, actorUserId: string | null, idem: string) {
    return this.k.dbs.tx(async (t) => {
      const key = `payroll:${employer.businessId || (employer.institutionId ? 'INST:' + employer.institutionId : 'STATE')}:${idem}`;
      await this.k.keyLock(t, key);
      const prev = await t.selectFrom('payroll_runs').select(['public_id', 'net', 'payslip_count']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, payroll: prev.public_id };
      let q = t.selectFrom('work_shifts as s').innerJoin('employment_contracts as e', 'e.id', 's.contract_id')
        .select(['s.id', 's.minutes', 's.units', 'e.id as contract_id', 'e.character_id', 'e.pay_type', 'e.rate', 's.requested_via', 's.active_minutes', 's.status'])
        .where('s.ended_at', 'is not', null).where('s.payslip_id', 'is', null).forUpdate();
      q = employer.businessId ? q.where('e.business_id', '=', employer.businessId)
        : employer.institutionId ? q.where('e.institution_id' as any, '=', employer.institutionId) : q.where('e.business_id', 'is', null).where('e.institution_id' as any, 'is', null);
      // CORE 9.0: a webről kért műszak csak az adapter-igazolt aktív perceket fizeti (AFK ellen); érvénytelen (jelenlét nélküli) műszak 0
      const rows = (await q.execute()).map((r: any) => ({ ...r, minutes: r.requested_via ? (r.status === 'VOID' ? 0 : Number(r.active_minutes || 0)) : r.minutes }));
      let cq = t.selectFrom('employment_contracts').select(['id', 'character_id']);
      cq = employer.businessId ? cq.where('business_id', '=', employer.businessId) : employer.institutionId ? cq.where('institution_id' as any, '=', employer.institutionId) : cq.where('business_id', 'is', null).where('institution_id' as any, 'is', null);
      const ctRows = await cq.execute(); const ctChar = new Map<string, string>(ctRows.map((c: any) => [c.id, c.character_id]));
      const extras = JobsService.extras.collect ? await JobsService.extras.collect(t, ctRows.map((c: any) => c.id)) : [];
      if (!rows.length && !extras.length) return { ok: true, replayed: false, payroll: null, paid: 0 };
      const itB = await this.k.bps('income_tax_bps'), eeB = await this.k.bps('employee_contrib_bps'), erB = await this.k.bps('employer_contrib_bps');
      const by = new Map<string, any>();
      for (const r of rows) {
        const g = r.pay_type === 'HOURLY' ? (BigInt(r.rate) * BigInt(r.minutes || 0)) / 60n : BigInt(r.rate) * BigInt(r.units || 0);
        const x = by.get(r.contract_id) || { contract: r.contract_id, character: r.character_id, minutes: 0, units: 0, gross: 0n, shifts: [] as string[] };
        x.minutes += r.minutes || 0; x.units += r.units || 0; x.gross += g; x.shifts.push(r.id); by.set(r.contract_id, x);
      }
      for (const e of extras) {
        const x = by.get(e.contract) || { contract: e.contract, character: ctChar.get(e.contract), minutes: 0, units: 0, gross: 0n, shifts: [] as string[] };
        x.units += e.units || 0; x.gross += e.gross; by.set(e.contract, x);
      }
      const slips = [...by.values()].filter((x) => x.gross > 0n);
      let G = 0n, IT = 0n, EE = 0n, ER = 0n, NET = 0n;
      const payLines: { accountId: string; amount: bigint }[] = [];
      for (const s of slips) {
        s.it = this.k.pct(s.gross, itB); s.ee = this.k.pct(s.gross, eeB); s.er = this.k.pct(s.gross, erB); s.net = s.gross - s.it - s.ee;
        G += s.gross; IT += s.it; EE += s.ee; ER += s.er; NET += s.net;
        payLines.push({ accountId: (await this.k.charAccount(t, s.character, 'CHECKING')).id, amount: s.net });
      }
      const publicId = await this.k.seqId(t, 'payroll_seq', 'BSZ');
      let entryId: string | null = null;
      if (G > 0n) {
        const from = employer.businessId ? (await this.k.business(employer.businessId, t)).account_id
          : employer.institutionId ? (await (t as any).selectFrom('institutions').select('account_id').where('id', '=', employer.institutionId).executeTakeFirstOrThrow()).account_id
          : (await this.k.sys('TREASURY', t)).id;
        const tax = await this.k.sys('TAX_REVENUE', t);
        const lines = [{ accountId: from, amount: -(G + ER) }, ...payLines, { accountId: tax.id, amount: IT + EE + ER }].filter((l) => l.amount !== 0n);
        const e = await this.k.post({ idempotencyKey: key, type: employer.businessId ? 'PAYROLL' : 'STATE_SALARY', reason: `Bérfizetés ${publicId} – ${slips.length} dolgozó`, actorUserId: actorUserId,
          metadata: { payroll: publicId, gross: G.toString(), incomeTax: IT.toString(), employeeContrib: EE.toString(), employerContrib: ER.toString() }, lines }, t);
        entryId = e.id;
      }
      const pr = await t.insertInto('payroll_runs').values({ public_id: publicId, business_id: employer.businessId, institution_id: employer.institutionId || null, idempotency_key: key, gross: G.toString(), income_tax: IT.toString(), employee_contrib: EE.toString(),
        employer_contrib: ER.toString(), net: NET.toString(), payslip_count: slips.length, entry_id: entryId, created_by: actorUserId }).returning('id').executeTakeFirstOrThrow();
      for (const s of [...by.values()]) {
        const ps = await t.insertInto('payslips').values({ payroll_id: pr.id, contract_id: s.contract, character_id: s.character, minutes: s.minutes, units: s.units, gross: s.gross.toString(), income_tax: (s.it || 0n).toString(),
          employee_contrib: (s.ee || 0n).toString(), employer_contrib: (s.er || 0n).toString(), net: (s.net || 0n).toString() }).returning('id').executeTakeFirstOrThrow();
        if (s.shifts.length) await t.updateTable('work_shifts').set({ payslip_id: ps.id }).where('id', 'in', s.shifts).execute();
        if (JobsService.extras.markPaid) await JobsService.extras.markPaid(t, extras, s.contract, ps.id);
      }
      return { ok: true, replayed: false, payroll: publicId, gross: G.toString(), net: NET.toString(), taxes: (IT + EE + ER).toString(), employees: slips.length, entryId };
    });
  }
  async payrollFor(u: AuthUser, bid: string, d: { characterId: string; idempotencyKey: string }) {
    const { b } = await this.k.managed(u, d.characterId, bid);
    return this.runPayroll({ businessId: b.id }, u.id, d.idempotencyKey);
  }
  async payrolls(u: AuthUser, cid: string, bid: string) {
    const c = await this.k.myChar(u, cid); const b = await this.k.business(bid); await this.k.member(b.id, c.id);
    return { items: await this.db.selectFrom('payroll_runs').selectAll().where('business_id', '=', b.id).orderBy('created_at', 'desc').limit(30).execute() };
  }
  /** Automatikus bérfizetés minden munkáltatónál (ütemezett). */
  async autoPayrollAll(period: string) {
    const emps = await sql<{ business_id: string | null; institution_id: string | null }>`SELECT DISTINCT e.business_id, e.institution_id FROM work_shifts s JOIN employment_contracts e ON e.id=s.contract_id WHERE s.ended_at IS NOT NULL AND s.payslip_id IS NULL`.execute(this.db);
    const out: any[] = [];
    for (const r of emps.rows) { try { out.push(await this.runPayroll({ businessId: r.business_id, institutionId: r.institution_id }, null, `auto:${period}`)); } catch (e: any) { out.push({ employer: r.business_id || r.institution_id, error: e?.response?.code || e.message }); } }
    return { runs: out.length, results: out };
  }
}
