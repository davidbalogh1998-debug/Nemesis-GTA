/**
 * CORE 8.0 – rendőrségi szervezet, karrier, képzés, vizsga, előléptetés, értékelés, fegyelmi, szolgálati felszerelés.
 * A rendfokozat a 4.0-s intézményi rang (institution_ranks), a szolgálati fizetés a rang órabére (a meglévő bérszámfejtés fizeti).
 */
import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { createHmac, randomBytes } from 'crypto';
import { PoliceCore, Officer } from './police.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/** Virtuális vizsga kérdésbankja – a NEMESIS saját, fiktív játékszabályairól (nem valós rendőri tananyag). */
const BANK: Record<string, { q: string; o: string[]; a: number }[]> = {
  ALAP: [
    { q: 'Mi kell minden rendőri intézkedés megnyitásához a NEMESIS-ben?', o: ['Jogalap és indoklás', 'Csak a gyanú', 'Adminisztrátori engedély', 'Semmi'], a: 0 },
    { q: 'Mikor érhetők el a rendőrségi adatbázisok?', o: ['Bármikor', 'Csak szolgálatban', 'Csak hétvégén', 'Csak a kapitánynak'], a: 1 },
    { q: 'Mit láthat a rendőr egy riasztásból?', o: ['Az elkövető nevét', 'Helyszínt és eseménytípust', 'A banda tagjait', 'A játékos e-mail címét'], a: 1 },
    { q: 'Ki dönt az elfogatóparancsról?', o: ['A járőr', 'A bíró', 'Az ügyész', 'A diszpécser'], a: 1 },
    { q: 'Mi történik az őrizettel a maximális idő leteltével?', o: ['Automatikusan megszűnik', 'Meghosszabbodik', 'Semmi', 'A rendőr dönt'], a: 0 },
    { q: 'Lefoglaláskor mi történik a tárggyal?', o: ['Másolat készül', 'Átkerül a bizonyítéktárba', 'Megsemmisül', 'A rendőrhöz kerül'], a: 1 },
    { q: 'Intézkedhetsz-e a saját másik karaktered ellen?', o: ['Igen', 'Nem', 'Csak szolgálatban', 'Csak engedéllyel'], a: 1 },
    { q: 'Hogyan rögzül a bizonyíték módosítása?', o: ['Sehogy', 'Hash-láncolt naplóban', 'Csak a rendőr jegyzetében', 'E-mailben'], a: 1 },
  ],
  KOZLEKEDES: [
    { q: 'Honnan származhat élesben a sebességmérési esemény?', o: ['A webes felületről', 'Hiteles játékadapterből', 'Bárkitől', 'A diszpécsertől'], a: 1 },
    { q: 'Mi történik a büntetőpont-határ elérésekor?', o: ['Semmi', 'A jogosítvány felfüggesztődik', 'Börtön', 'A jármű megsemmisül'], a: 1 },
    { q: 'Mikor adható ki a lefoglalt jármű?', o: ['Azonnal', 'Érvényes okmányokkal és a díj megfizetésével', 'Soha', 'Csak a kapitánynak'], a: 1 },
    { q: 'Mit ellenőrizhet az igazoltatás?', o: ['Személyi, jogosítvány, forgalmi, biztosítás', 'Bankszámla', 'Bandatagság', 'OOC adatok'], a: 0 },
    { q: 'Kinek a bírsága a traffipax-bírság?', o: ['A jármű tulajdonosáé', 'A rendőré', 'Az államé', 'Senkié'], a: 0 },
  ],
  NYOMOZAS: [
    { q: 'Mivel vethető össze egy nyom ujjlenyomat-azonosítója?', o: ['Bármely karakterrel', 'A szabályosan rögzített mintákkal', 'A játékos fiókjával', 'Semmivel'], a: 1 },
    { q: 'Látja-e a nyomozó a bűnözők titkos tagságát?', o: ['Igen, automatikusan', 'Nem, csak RP-ben szerzett információt', 'Csak hírnevet', 'Csak a kapitány'], a: 1 },
    { q: 'Mi kell kihallgatáshoz, ha az őrizetes ügyvédet kért?', o: ['Semmi', 'Az ügyvéd jelenléte, lemondás, vagy a várakozási idő letelte', 'Bírói engedély', 'Adminisztrátor'], a: 1 },
    { q: 'Hogyan kerül az ügy bíróságra?', o: ['Ügyészi továbbítással', 'A rendőr ítél', 'Automatikusan', 'Diszpécserrel'], a: 0 },
    { q: 'Törölhető-e egy bizonyíték?', o: ['Igen', 'Nem, csak állapota változhat naplózottan', 'Csak éjjel', 'Csak a nyomozó'], a: 1 },
  ],
  DISZPECSER: [
    { q: 'Mit tartalmaz egy automatikus bűnözési riasztás?', o: ['Elkövető nevét', 'Helyszínt és típust', 'Banda nevét', 'Semmit'], a: 1 },
    { q: 'Ki rendelhet egységet eseményhez?', o: ['Bárki', 'Egységirányítási joggal rendelkező', 'A bejelentő', 'A gyanúsított'], a: 1 },
    { q: 'Honnan jöhet élesben egység pozíciója?', o: ['Hiteles játékadapterből', 'Kézzel bárkitől', 'Kitalálva', 'Szimulációból'], a: 0 },
    { q: 'Ki érheti el a szolgálati rádiót?', o: ['Mindenki', 'Szolgálatban lévő jogosult rendőr', 'Az ügyfelek', 'Adminisztrátorok'], a: 1 },
  ],
  JARMU: [
    { q: 'Ki vehet ki szolgálati járművet?', o: ['Szolgálatban lévő, képzett rendőr', 'Bárki', 'Civil', 'Az adminisztrátor'], a: 0 },
    { q: 'Mi történik a felszereléssel szolgálat végén?', o: ['Automatikusan visszakerül', 'Nálad marad', 'Elvész', 'Eladható'], a: 0 },
    { q: 'Egy szolgálati jármű hány rendőrnél lehet egyszerre kivéve?', o: ['Egynél', 'Korlátlan', 'Kettőnél', 'Senkinél'], a: 0 },
    { q: 'A szolgálati jármű tulajdonosa kié?', o: ['A rendőrségé', 'A rendőré', 'Senkié', 'A bandáé'], a: 0 },
  ],
  KULONLEGES: [
    { q: 'Ki vezeti a különleges műveletet?', o: ['A kijelölt műveletvezető', 'Bárki', 'A gyanúsított', 'A diszpécser'], a: 0 },
    { q: 'Mi a tárgyalási szakasz célja a fiktív RP-ben?', o: ['A helyzet békés lezárása', 'Semmi', 'Pénzszerzés', 'Büntetés'], a: 0 },
    { q: 'Tartalmaz-e a rendszer valós taktikai útmutatót?', o: ['Igen', 'Nem', 'Részben', 'Csak a vezetőnek'], a: 1 },
    { q: 'Mi kerül a műveleti jelentésbe?', o: ['A művelet összefoglalása', 'OOC adatok', 'Jelszavak', 'Semmi'], a: 0 },
    { q: 'Ki látja a különleges egység eseményeit?', o: ['A különleges joggal rendelkezők', 'Mindenki', 'A civilek', 'A bandák'], a: 0 },
    { q: 'Mi kell a különleges jármű kivételéhez?', o: ['Különleges képzés és beosztás', 'Semmi', 'Pénz', 'Admin'], a: 0 },
  ],
  VEZETES: [
    { q: 'Ki hagyhat jóvá előléptetést?', o: ['A kérelmező magának', 'Nála magasabb rangú, előléptetési joggal', 'A kérelmezett', 'Bárki'], a: 1 },
    { q: 'Mi a felfüggesztés hatása?', o: ['Szolgálatba lépés és rendőrségi hozzáférés tiltva', 'Semmi', 'Pénzlevonás', 'Börtön'], a: 0 },
    { q: 'Értékelheted-e saját magad?', o: ['Igen', 'Nem', 'Csak egyszer', 'Csak a kapitány'], a: 1 },
    { q: 'Mi az előléptetés feltétele?', o: ['Képzés, időtartam, értékelés', 'Pénz', 'Szerencse', 'Semmi'], a: 0 },
    { q: 'Hol rögzül a fegyelmi?', o: ['A rendőr nyilvántartásában, auditálva', 'Sehol', 'Csak szóban', 'OOC-ban'], a: 0 },
  ],
};

/** a virtuális vizsga kérdésbankja (a tesztek a játékoshoz hasonlóan a „tananyagból” válaszolnak) */
export const EXAM_BANK = BANK;

@Injectable()
export class PoliceOrgService {
  constructor(private p: PoliceCore) {}
  private get db() { return this.p.db; }

  // ---------- profil ----------
  async me(u: AuthUser, cid: string) {
    const c = await this.p.k.myChar(u, cid);
    const ms = (await this.p.k.state.memberships(c.id)).filter((m: any) => m.inst_type === 'POLICE');
    if (!ms.length) throw forbidden('NOT_POLICE', 'Nem vagy a rendőrség tagja.');
    const m = ms[0];
    const duty = await this.db.selectFrom('duty_sessions').select(['id', 'started_at', 'unit_id']).where('character_id', '=', c.id).where('ended_at', 'is', null).executeTakeFirst();
    const units = (await sql<any>`SELECT a.id, a.position, a.is_commander, a.started_at, pu.code, pu.name, pu.kind, pu.permissions FROM police_assignments a JOIN police_units pu ON pu.id = a.unit_id WHERE a.character_id = ${c.id} AND a.status = 'ACTIVE'`.execute(this.db)).rows;
    const perms = new Set<string>(m.permissions); for (const x of units) for (const q of x.permissions) perms.add(q);   // szolgálaton kívül: szunnyadó jogok
    const susp = await this.db.selectFrom('police_discipline').select(['public_id', 'suspended_until']).where('character_id', '=', c.id).where('status', '=', 'ACTIVE').where('sanction', '=', 'FELFUGGESZTES').where('suspended_until', '>', new Date()).executeTakeFirst();
    return {
      character: c.public_id, rank: { name: m.rank_name, level: m.level }, badge: m.badge_no, onDuty: !!duty, dutyStartedAt: duty?.started_at || null, suspended: susp || null,
      units, effectivePermissions: duty && !susp ? [...perms].sort() : [], dormantPermissions: duty ? [] : [...perms].sort(),
      trainings: (await sql<any>`SELECT r.public_id, r.training_code, t.name, r.status, r.score, r.passed_at, r.expires_at FROM police_training_records r JOIN police_trainings t ON t.code = r.training_code WHERE r.character_id = ${c.id} ORDER BY r.id DESC`.execute(this.db)).rows,
      reviews: (await this.db.selectFrom('police_reviews').select(['public_id', 'period', 'score', 'text', 'created_at']).where('character_id', '=', c.id).orderBy('id', 'desc').limit(20).execute()),
      promotions: await this.db.selectFrom('police_promotions').select(['public_id', 'from_rank', 'to_rank', 'status', 'created_at', 'decided_at']).where('character_id', '=', c.id).orderBy('id', 'desc').limit(10).execute(),
      discipline: await this.db.selectFrom('police_discipline').select(['public_id', 'kind', 'sanction', 'description', 'suspended_until', 'status', 'created_at']).where('character_id', '=', c.id).orderBy('id', 'desc').limit(20).execute(),
      equipment: (await sql<any>`SELECT e.public_id, e.asset_code, a.name_hu, a.category, v.plate, e.checked_out_at FROM police_equipment_checkouts e JOIN police_assets a ON a.code = e.asset_code LEFT JOIN vehicles v ON v.id = e.vehicle_id WHERE e.character_id = ${c.id} AND e.returned_at IS NULL`.execute(this.db)).rows,
    };
  }
  async units(u: AuthUser, cid: string) {
    const o = await this.p.officer(u, cid, 'police.mdt', { module: 'police.org' });
    const rows = (await sql<any>`SELECT pu.code, pu.name, pu.kind, pu.district, pu.max_members, p.code AS parent, pu.active,
        (SELECT count(*)::int FROM police_assignments a WHERE a.unit_id = pu.id AND a.status = 'ACTIVE') AS members,
        (SELECT json_agg(json_build_object('name', c.last_name || ' ' || c.first_name, 'position', a.position, 'commander', a.is_commander)) FROM police_assignments a JOIN characters c ON c.id = a.character_id WHERE a.unit_id = pu.id AND a.status = 'ACTIVE') AS roster
      FROM police_units pu LEFT JOIN police_units p ON p.id = pu.parent_id WHERE pu.institution_id = ${o.m.institution_id} ORDER BY pu.kind, pu.code`.execute(this.db)).rows;
    return { items: rows };
  }

  // ---------- beosztás ----------
  async assign(u: AuthUser, code: string, d: { characterId: string; target: string; position: string; commander?: boolean }) {
    const o = await this.p.officer(u, d.characterId, 'police.mdt', { module: 'police.org' });
    return this.p.tx(async (t) => {
      const un = await t.selectFrom('police_units').selectAll().where('code', '=', String(code).toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!un || un.institution_id !== o.m.institution_id) throw notFound('UNIT_NOT_FOUND', 'Nincs ilyen egység.');
      const isCmd = (await t.selectFrom('police_assignments').select('id').where('unit_id', '=', un.id).where('character_id', '=', o.c.id).where('status', '=', 'ACTIVE').where('is_commander', '=', true).executeTakeFirst());
      if (!o.perms.has('police.unit.manage') && !isCmd) throw forbidden('IC_PERMISSION', 'Beosztáshoz egységbeosztási jog vagy egységparancsnoki tisztség kell.');
      const tc = await this.p.subject(d.target, t);
      const mem = await t.selectFrom('institution_members').select(['id']).where('character_id', '=', tc.id).where('institution_id', '=', un.institution_id).where('status', '=', 'ACTIVE').executeTakeFirst();
      if (!mem) throw bad('NOT_MEMBER', 'A célszemély nem tagja a rendőrségnek.');
      // különleges / nyomozói / belső ellenőrzési egységhez szakmai képzés kell
      const need = (await t.selectFrom('police_trainings').select(['code', 'name']).where('unit_kind', '=', un.kind).where('active', '=', true).execute());
      for (const n of need) if (!(await this.hasTraining(t, tc.id, n.code))) throw conflict('TRAINING_REQUIRED', `Ehhez az egységhez szükséges képzés: ${n.name}.`);
      if (un.max_members) { const cnt = Number((await sql<any>`SELECT count(*)::int n FROM police_assignments WHERE unit_id = ${un.id} AND status = 'ACTIVE'`.execute(t)).rows[0].n); if (cnt >= un.max_members) throw conflict('UNIT_FULL', 'Az egység létszáma betelt.'); }
      try {
        await t.insertInto('police_assignments').values({ unit_id: un.id, character_id: tc.id, position: String(d.position || 'BEOSZTOTT').slice(0, 40), is_commander: !!d.commander && o.perms.has('police.unit.manage'), assigned_by_character_id: o.c.id }).execute();
      } catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_ASSIGNED', 'Már tagja az egységnek.'); throw e; }
      await this.p.audit('police.unit.assign', u, 'police_unit', un.code, { target: tc.public_id, position: d.position }, t);
      return { ok: true };
    });
  }
  async endAssignment(u: AuthUser, id: string, d: { characterId: string; reason: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.unit.manage', { module: 'police.org' });
    this.p.assert(d.reason && d.reason.trim().length >= 5, 'REASON_REQUIRED', 'Indoklás kötelező.');
    const r = await this.db.updateTable('police_assignments').set({ status: 'ENDED', ended_at: new Date() }).where('id', '=', id as any).where('status', '=', 'ACTIVE').returning('character_id').executeTakeFirst();
    if (!r) throw notFound('NOT_FOUND', 'Nincs ilyen aktív beosztás.');
    await this.p.audit('police.unit.unassign', u, 'police_assignment', String(id), { reason: d.reason, by: o.c.public_id });
    return { ok: true };
  }

  // ---------- képzés és virtuális vizsga ----------
  async hasTraining(t: any, charId: string, code: string) {
    return !!(await t.selectFrom('police_training_records').select('id').where('character_id', '=', charId).where('training_code', '=', code).where('status', '=', 'PASSED')
      .where((eb: any) => eb.or([eb('expires_at', 'is', null), eb('expires_at', '>', new Date())])).executeTakeFirst());
  }
  async trainings(u: AuthUser, cid: string) {
    const o = await this.p.officer(u, cid, 'police.mdt', { module: 'police.org' });
    return { items: (await sql<any>`SELECT t.*, (SELECT r.status FROM police_training_records r WHERE r.character_id = ${o.c.id} AND r.training_code = t.code ORDER BY r.id DESC LIMIT 1) AS my_status FROM police_trainings t WHERE t.active ORDER BY t.min_rank_level, t.code`.execute(this.db)).rows };
  }
  private exam(seed: string, kind: string, n: number) {
    const pool = [...(BANK[kind] || []), ...(kind === 'ALAP' ? [] : BANK.ALAP)];
    const h = (s: string) => createHmac('sha256', seed).update(s).digest().readUInt32BE(0);
    const order = pool.map((q, i) => ({ q, k: h(`q${i}`) })).sort((a, b) => a.k - b.k).slice(0, Math.min(n, pool.length)).map((x) => x.q);
    return order;
  }
  async enroll(u: AuthUser, code: string, d: { characterId: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.mdt', { module: 'police.org' });
    return this.p.tx(async (t) => {
      const tr = await t.selectFrom('police_trainings').selectAll().where('code', '=', String(code).toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!tr) throw notFound('TRAINING_NOT_FOUND', 'Nincs ilyen képzés.');
      if (o.m.level < tr.min_rank_level) throw forbidden('RANK_TOO_LOW', 'Ehhez a képzéshez magasabb rendfokozat kell.');
      if (await this.hasTraining(t, o.c.id, tr.code)) throw conflict('ALREADY_PASSED', 'Ezt a képzést már elvégezted.');
      const open = await t.selectFrom('police_training_records').select('public_id').where('character_id', '=', o.c.id).where('training_code', '=', tr.code).where('status', 'in', ['ENROLLED', 'EXAM']).executeTakeFirst();
      if (open) return { ok: true, record: open.public_id, replayed: true };
      const prev = Number((await sql<any>`SELECT count(*)::int n FROM police_training_records WHERE character_id = ${o.c.id} AND training_code = ${tr.code}`.execute(t)).rows[0].n);
      const pid = await this.p.nextId('RKP', t);
      await t.insertInto('police_training_records').values({ public_id: pid, character_id: o.c.id, training_code: tr.code, attempt: prev + 1 }).execute();
      return { ok: true, record: pid };
    });
  }
  async examStart(u: AuthUser, rid: string, d: { characterId: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.mdt', { module: 'police.org' });
    return this.p.tx(async (t) => {
      const r = await t.selectFrom('police_training_records as r').innerJoin('police_trainings as tr', 'tr.code', 'r.training_code').selectAll('r').select(['tr.kind', 'tr.questions', 'tr.name'])
        .where('r.public_id', '=', String(rid).toUpperCase()).where('r.character_id', '=', o.c.id).forUpdate('r').executeTakeFirst();
      if (!r) throw notFound('RECORD_NOT_FOUND', 'Nincs ilyen képzési rekordod.');
      if (!['ENROLLED', 'EXAM'].includes(r.status)) throw conflict('NOT_OPEN', 'Ez a vizsga már lezárult.');
      const seed = r.exam_seed || randomBytes(16).toString('hex');
      if (!r.exam_seed) await t.updateTable('police_training_records').set({ exam_seed: seed, status: 'EXAM' }).where('id', '=', r.id).execute();
      return { record: r.public_id, training: r.name, questions: this.exam(seed, r.kind, r.questions).map((q, i) => ({ n: i, q: q.q, options: q.o })) };
    });
  }
  async examSubmit(u: AuthUser, rid: string, d: { characterId: string; answers: number[] }) {
    const o = await this.p.officer(u, d.characterId, 'police.mdt', { module: 'police.org' });
    return this.p.tx(async (t) => {
      const r = await t.selectFrom('police_training_records as r').innerJoin('police_trainings as tr', 'tr.code', 'r.training_code').selectAll('r').select(['tr.kind', 'tr.questions', 'tr.pass_pct', 'tr.validity_days'])
        .where('r.public_id', '=', String(rid).toUpperCase()).where('r.character_id', '=', o.c.id).forUpdate('r').executeTakeFirst();
      if (!r) throw notFound('RECORD_NOT_FOUND', 'Nincs ilyen képzési rekordod.');
      if (r.status !== 'EXAM' || !r.exam_seed) throw conflict('NOT_IN_EXAM', 'Előbb indítsd el a vizsgát.');
      const qs = this.exam(r.exam_seed, r.kind, r.questions);
      const ans = Array.isArray(d.answers) ? d.answers : [];
      const good = qs.filter((q, i) => Number(ans[i]) === q.a).length, score = Math.round((good / qs.length) * 100);
      const passed = score >= r.pass_pct;
      await t.updateTable('police_training_records').set({ status: passed ? 'PASSED' : 'FAILED', score, passed_at: passed ? new Date() : null,
        expires_at: passed && r.validity_days ? new Date(Date.now() + r.validity_days * 86400000) : null }).where('id', '=', r.id).execute();
      return { ok: true, passed, score, required: r.pass_pct };
    });
  }

  // ---------- előléptetés, értékelés, fegyelmi ----------
  private async rankOf(t: any, charId: string, instId: string) {
    return (await sql<any>`SELECT m.id AS member_id, m.joined_at, r.code, r.level, r.id AS rank_id FROM institution_members m JOIN institution_ranks r ON r.id = m.rank_id WHERE m.character_id = ${charId} AND m.institution_id = ${instId} AND m.status = 'ACTIVE'`.execute(t)).rows[0];
  }
  async requirementsFor(t: any, charId: string, instId: string, toRank: string) {
    const req = await t.selectFrom('police_rank_requirements').selectAll().where('rank_code', '=', toRank).executeTakeFirst();
    const cur = await this.rankOf(t, charId, instId);
    const since = (await sql<any>`SELECT max(decided_at) d FROM police_promotions WHERE character_id = ${charId} AND status = 'APPROVED'`.execute(t)).rows[0].d || cur?.joined_at;
    const days = since ? (Date.now() - new Date(since).getTime()) / 86400000 : 0;
    const avg = Number((await sql<any>`SELECT COALESCE(avg(score),0)::numeric(4,2) a FROM police_reviews WHERE character_id = ${charId}`.execute(t)).rows[0].a);
    const missing: string[] = [];
    for (const tr of req?.required_trainings || []) if (!(await this.hasTraining(t, charId, tr))) missing.push(tr);
    return { req, cur, days, avg, missing, ok: !!req && !missing.length && days >= req.min_days_in_rank && avg >= Number(req.min_avg_review) };
  }
  async requestPromotion(u: AuthUser, d: { characterId: string; target: string; toRank: string; reason: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.promote', { module: 'police.org' });
    this.p.assert(d.reason && d.reason.trim().length >= 10, 'REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).');
    return this.p.tx(async (t) => {
      const tc = await this.p.subject(d.target, t); await this.p.assertNotSelf(o, tc);
      const to = await t.selectFrom('institution_ranks').selectAll().where('institution_id', '=', o.m.institution_id).where('code', '=', String(d.toRank).toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!to) throw notFound('RANK_NOT_FOUND', 'Nincs ilyen rendfokozat.');
      const chk = await this.requirementsFor(t, tc.id, o.m.institution_id, to.code);
      if (!chk.cur) throw bad('NOT_MEMBER', 'A célszemély nem tagja a rendőrségnek.');
      if (to.level <= chk.cur.level) throw bad('NOT_HIGHER', 'Előléptetés csak magasabb rendfokozatba lehetséges.');
      if (to.level >= o.m.level) throw forbidden('RANK_TOO_LOW', 'Csak a saját rendfokozatodnál alacsonyabbra javasolhatsz.');
      if (!chk.ok) throw conflict('REQUIREMENTS_NOT_MET', `A feltételek nem teljesülnek: ${chk.missing.length ? 'hiányzó képzés: ' + chk.missing.join(', ') + '; ' : ''}${chk.req ? `idő ${chk.days.toFixed(1)}/${chk.req.min_days_in_rank} nap, értékelés ${chk.avg}/${chk.req.min_avg_review}` : 'nincs követelmény-beállítás'}`);
      const pid = await this.p.nextId('ELO', t);
      try { await t.insertInto('police_promotions').values({ public_id: pid, character_id: tc.id, from_rank: chk.cur.code, to_rank: to.code, requested_by_character_id: o.c.id, reason: d.reason.trim() }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_PENDING', 'Már van függő előléptetési javaslat.'); throw e; }
      return { ok: true, id: pid };
    });
  }
  async decidePromotion(u: AuthUser, id: string, d: { characterId: string; approve: boolean; note?: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.promote', { module: 'police.org' });
    return this.p.tx(async (t) => {
      const pr = await t.selectFrom('police_promotions').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
      if (!pr || pr.status !== 'PENDING') throw notFound('NOT_FOUND', 'Nincs ilyen függő előléptetés.');
      if (pr.requested_by_character_id === o.c.id) throw forbidden('FOUR_EYES', 'A javaslatot nem a javaslattevő hagyja jóvá (négy szem elve).');
      if (pr.character_id === o.c.id) throw forbidden('SELF', 'Saját előléptetésedről nem dönthetsz.');
      const to = await t.selectFrom('institution_ranks').selectAll().where('institution_id', '=', o.m.institution_id).where('code', '=', pr.to_rank).executeTakeFirstOrThrow();
      if (to.level >= o.m.level) throw forbidden('RANK_TOO_LOW', 'Csak a saját rendfokozatodnál alacsonyabbra léptethetsz elő.');
      if (d.approve) {
        const chk = await this.requirementsFor(t, pr.character_id, o.m.institution_id, pr.to_rank);
        if (!chk.ok) throw conflict('REQUIREMENTS_NOT_MET', 'A feltételek időközben nem teljesülnek.');
        await t.updateTable('institution_members').set({ rank_id: to.id }).where('id', '=', chk.cur.member_id).execute();
      }
      await t.updateTable('police_promotions').set({ status: d.approve ? 'APPROVED' : 'REJECTED', decided_by_character_id: o.c.id, decided_at: new Date(), decision_note: d.note || null }).where('id', '=', pr.id).execute();
      await this.p.audit('police.promotion.decide', u, 'police_promotion', pr.public_id, { approve: d.approve, to: pr.to_rank }, t);
      await this.p.k.notifyChar(pr.character_id, { kind: 'POLICE_PROMOTION', title: d.approve ? `Előléptetés: ${to.name}` : 'Az előléptetési javaslatot elutasították' });
      return { ok: true, status: d.approve ? 'APPROVED' : 'REJECTED' };
    });
  }
  async review(u: AuthUser, d: { characterId: string; target: string; period: string; score: number; text: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.review', { module: 'police.org' });
    this.p.assert(Number.isInteger(d.score) && d.score >= 1 && d.score <= 5, 'BAD_SCORE', 'Pontszám 1–5.');
    this.p.assert(d.text && d.text.trim().length >= 10, 'TEXT_REQUIRED', 'Szöveges értékelés kötelező (min. 10 karakter).');
    const tc = await this.p.subject(d.target); await this.p.assertNotSelf(o, tc);
    const pid = await this.p.nextId('ERT');
    try { await this.db.insertInto('police_reviews').values({ public_id: pid, character_id: tc.id, reviewer_character_id: o.c.id, period: String(d.period).slice(0, 20), score: d.score, text: d.text.trim() }).execute(); }
    catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_REVIEWED', 'Erre az időszakra már értékelted.'); throw e; }
    return { ok: true, id: pid };
  }
  async discipline(u: AuthUser, d: { characterId: string; target: string; kind: string; sanction: string; description: string; suspendDays?: number; iaCase?: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.discipline', { module: 'police.org' });
    this.p.assert(d.description && d.description.trim().length >= 10, 'REASON_REQUIRED', 'Leírás kötelező (min. 10 karakter).');
    return this.p.tx(async (t) => {
      const tc = await this.p.subject(d.target, t); await this.p.assertNotSelf(o, tc);
      const r = await this.rankOf(t, tc.id, o.m.institution_id);
      if (!r) throw bad('NOT_MEMBER', 'A célszemély nem tagja a rendőrségnek.');
      if (r.level >= o.m.level) throw forbidden('RANK_TOO_LOW', 'Fegyelmi csak alacsonyabb rendfokozatúval szemben.');
      const days = d.sanction === 'FELFUGGESZTES' ? Math.max(1, Math.min(30, Number(d.suspendDays || 1))) : 0;
      const pid = await this.p.nextId('RFE', t);
      const ia = d.iaCase ? (await t.selectFrom('ia_cases').select('id').where('public_id', '=', String(d.iaCase).toUpperCase()).executeTakeFirst())?.id : null;
      await t.insertInto('police_discipline').values({ public_id: pid, character_id: tc.id, kind: d.kind, sanction: d.sanction, description: d.description.trim(), suspended_until: days ? new Date(Date.now() + days * 86400000) : null,
        ia_case_id: ia || null, created_by_character_id: o.c.id }).execute();
      if (days) await this.forceEndDuty(t, tc.id, 'Fegyelmi felfüggesztés');
      await this.p.audit('police.discipline', u, 'character', tc.public_id, { id: pid, sanction: d.sanction, days }, t);
      return { ok: true, id: pid, suspendedDays: days };
    });
  }
  async annulDiscipline(u: AuthUser, id: string, d: { characterId: string; reason: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.discipline', { module: 'police.org' });
    this.p.assert(d.reason && d.reason.trim().length >= 10, 'REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).');
    const r = await this.db.updateTable('police_discipline').set({ status: 'ANNULLED', annul_reason: d.reason.trim() }).where('public_id', '=', String(id).toUpperCase()).where('status', '=', 'ACTIVE').where('created_by_character_id', '<>', o.c.id).returning('public_id').executeTakeFirst();
    if (!r) throw notFound('NOT_FOUND', 'Nincs ilyen hatályos fegyelmi, vagy a sajátodat nem semmisítheted meg.');
    await this.p.audit('police.discipline.annul', u, 'police_discipline', r.public_id, { reason: d.reason });
    return { ok: true };
  }

  // ---------- szolgálati felszerelés ----------
  async assets(u: AuthUser, cid: string) {
    await this.p.officer(u, cid, 'police.mdt', { module: 'police.equipment' });
    return { items: await this.db.selectFrom('police_assets').selectAll().where('active', '=', true).orderBy('category').orderBy('code').execute() };
  }
  async checkout(u: AuthUser, d: { characterId: string; asset: string; plate?: string }) {
    const o = await this.p.officer(u, d.characterId, 'police.equipment', { module: 'police.equipment' });
    return this.p.tx(async (t) => {
      const a = await t.selectFrom('police_assets').selectAll().where('code', '=', String(d.asset).toUpperCase()).where('active', '=', true).executeTakeFirst();
      if (!a || !a.checkout) throw notFound('ASSET_NOT_FOUND', 'Nincs ilyen kivehető szolgálati eszköz.');
      if (a.required_perm && !o.perms.has(a.required_perm)) throw forbidden('IC_PERMISSION', `Ehhez az eszközhöz jogosultság kell (${a.required_perm}).`);
      if (a.required_unit_kind && !o.units.some((x: any) => x.kind === a.required_unit_kind)) throw forbidden('UNIT_REQUIRED', 'Ehhez az eszközhöz egységbeosztás kell.');
      if (a.required_training && !(await this.hasTraining(t, o.c.id, a.required_training))) throw forbidden('TRAINING_REQUIRED', 'Ehhez az eszközhöz képzés kell.');
      let vid: string | null = null;
      if (['JAROR_AUTO', 'TEREPJARO', 'MOTOR', 'KULONLEGES_JARMU'].includes(a.category)) {
        this.p.assert(d.plate, 'PLATE_REQUIRED', 'Add meg a szolgálati jármű rendszámát.');
        const v = await t.selectFrom('vehicles').select(['id', 'owner_institution_id', 'status']).where('plate', '=', String(d.plate).toUpperCase()).executeTakeFirst();
        if (!v || v.owner_institution_id !== o.m.institution_id) throw forbidden('NOT_SERVICE_VEHICLE', 'Ez nem a rendőrség szolgálati járműve.');
        vid = v.id;
      }
      if (a.stock != null) { const n = Number((await sql<any>`SELECT count(*)::int n FROM police_equipment_checkouts WHERE asset_code = ${a.code} AND returned_at IS NULL`.execute(t)).rows[0].n); if (n >= a.stock) throw conflict('OUT_OF_STOCK', 'Nincs szabad példány.'); }
      const pid = await this.p.nextId('FSZ', t);
      try { await t.insertInto('police_equipment_checkouts').values({ public_id: pid, asset_code: a.code, character_id: o.c.id, duty_session_id: o.duty.id, vehicle_id: vid }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict(vid ? 'VEHICLE_IN_USE' : 'ALREADY_CHECKED_OUT', vid ? 'Ez a szolgálati jármű már ki van véve.' : 'Ez az eszköz már nálad van.'); throw e; }
      return { ok: true, id: pid };
    });
  }
  async returnEquipment(u: AuthUser, id: string, d: { characterId: string }) {
    const c = await this.p.k.myChar(u, d.characterId);
    const r = await this.db.updateTable('police_equipment_checkouts').set({ returned_at: new Date(), return_reason: 'Visszavéve' }).where('public_id', '=', String(id).toUpperCase()).where('character_id', '=', c.id).where('returned_at', 'is', null).returning('id').executeTakeFirst();
    if (!r) throw notFound('NOT_FOUND', 'Nincs ilyen nálad lévő eszköz.');
    return { ok: true };
  }

  // ---------- szolgálati horgok (InstitutionsService) ----------
  /** szolgálat kezdete: felfüggesztett rendőr nem léphet szolgálatba */
  async onDutyStart(t: any, charId: string, instType: string) {
    if (instType !== 'POLICE') return;
    const s = await t.selectFrom('police_discipline').select('public_id').where('character_id', '=', charId).where('status', '=', 'ACTIVE').where('sanction', '=', 'FELFUGGESZTES').where('suspended_until', '>', new Date()).executeTakeFirst();
    if (s) throw forbidden('SUSPENDED', 'Fel vagy függesztve – nem léphetsz szolgálatba.');
  }
  /** szolgálat vége: a felszerelés visszakerül, a járőregységből kilép (üres egység feloszlik); a szolgálati jogok megszűnnek */
  async onDutyEnd(t: any, charId: string, dutyId: string) {
    await t.updateTable('police_equipment_checkouts').set({ returned_at: new Date(), return_reason: 'Szolgálat vége – automatikus visszavétel' }).where('character_id', '=', charId).where('returned_at', 'is', null).execute();
    const mem = await t.updateTable('dispatch_unit_members').set({ left_at: new Date() }).where('character_id', '=', charId).where('left_at', 'is', null).returning('unit_id').execute();
    for (const m of mem) {
      const left = await t.selectFrom('dispatch_unit_members').select('id').where('unit_id', '=', m.unit_id).where('left_at', 'is', null).executeTakeFirst();
      if (!left) await t.updateTable('dispatch_units').set({ status: 'OFFLINE', disbanded_at: new Date(), status_changed_at: new Date() }).where('id', '=', m.unit_id).where('unit_kind', 'is not', null).execute();   // csak a 8.0 járőregység (a 4.0 egységek kézi kezelésűek)
    }
  }
  async forceEndDuty(t: any, charId: string, why: string) {
    const s = await t.selectFrom('duty_sessions').select(['id', 'started_at']).where('character_id', '=', charId).where('ended_at', 'is', null).executeTakeFirst();
    if (!s) return;
    const minutes = Math.max(0, Math.min(960, Math.round((Date.now() - new Date(s.started_at).getTime()) / 60000)));
    await t.updateTable('duty_sessions').set({ ended_at: new Date(), minutes, unit_id: null }).where('id', '=', s.id).execute();
    await this.onDutyEnd(t, charId, s.id);
    await this.p.k.notifyChar(charId, { kind: 'POLICE_DUTY', title: `Szolgálatod megszűnt: ${why}` });
  }
}
