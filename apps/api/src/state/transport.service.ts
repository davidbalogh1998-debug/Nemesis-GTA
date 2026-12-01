import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { StateCore } from './core';
import { CitizenService } from './citizen.service';
import { PoliceService } from './police.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/** NEMESIS Transport Engine – a meglévő járműnyilvántartásra épül (nincs párhuzamos adatbázis). */
@Injectable()
export class TransportService {
  constructor(private k: StateCore, private citizen: CitizenService, private police: PoliceService) {}
  private get db() { return this.k.db; }

  // ---------- KRESZ-vizsga (a kérdések helyes válaszai soha nem mennek a kliensnek) ----------
  async kreszStart(u: AuthUser, d: { characterId: string; category: string; payFrom?: 'CASH' | 'CHECKING' }) {
    const c = await this.k.myChar(u, d.characterId);
    if (!['A', 'B', 'C'].includes(d.category)) throw bad('BAD_CATEGORY', 'Kategória: A, B vagy C.');
    return this.k.tx(async (t) => {
      await this.k.keyLock(t, `kresz:${c.id}`);
      const open = await t.selectFrom('kresz_attempts').select(['id', 'question_ids', 'started_at']).where('character_id', '=', c.id).where('status', '=', 'STARTED').executeTakeFirst();
      if (open && Date.now() - new Date(open.started_at).getTime() < 30 * 60000) return this.questions(t, open.id, open.question_ids);
      if (open) await t.updateTable('kresz_attempts').set({ status: 'EXPIRED' }).where('id', '=', open.id).execute();
      const recent = await t.selectFrom('kresz_attempts').select('id').where('character_id', '=', c.id).where('started_at', '>', new Date(Date.now() - 10 * 60000)).where('status', '=', 'FINISHED').executeTakeFirst();
      if (recent) throw conflict('TOO_SOON', 'Újabb vizsgát 10 perc múlva kezdhetsz.');
      const qs = (await sql<any>`SELECT id FROM kresz_questions WHERE active ORDER BY random() LIMIT 10`.execute(t)).rows.map((x: any) => x.id);
      const fee = BigInt(await this.k.int('kresz_exam_fee'));
      const inst = await this.k.instByType('TRANSPORT', t);
      const id = (await sql<{ id: string }>`SELECT gen_random_uuid()::text AS id`.execute(t)).rows[0].id;
      let entry: string | null = null;
      if (fee > 0n) entry = (await this.k.post({ idempotencyKey: `kresz-fee:${id}`, type: 'GOV_FEE', reason: `KRESZ-vizsgadíj (${d.category} kategória)`, actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: await this.k.payAccount(t, c.id, d.payFrom || 'CHECKING'), amount: -fee }, { accountId: inst.account_id, amount: fee }] }, t)).id;
      await t.insertInto('kresz_attempts').values({ id, character_id: c.id, category: d.category, question_ids: qs, total: qs.length, fee_entry_id: entry }).execute();
      return this.questions(t, id, qs);
    });
  }
  private async questions(t: any, id: string, ids: number[]) {
    const r = await sql<any>`SELECT id, question, options FROM kresz_questions WHERE id = ANY(${ids}::int[])`.execute(t);
    const byId = new Map(r.rows.map((x: any) => [x.id, x]));
    return { attemptId: id, questions: ids.map((q) => byId.get(q)), timeLimitMinutes: 30 };
  }
  async kreszSubmit(u: AuthUser, id: string, d: { characterId: string; answers: Record<string, number> }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const a = await t.selectFrom('kresz_attempts').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
      if (!a || a.character_id !== c.id) throw notFound('NOT_FOUND', 'Nincs ilyen vizsgád.');
      if (a.status !== 'STARTED') throw conflict('FINISHED', 'Ez a vizsga már lezárult.');
      if (Date.now() - new Date(a.started_at).getTime() > 30 * 60000) { await t.updateTable('kresz_attempts').set({ status: 'EXPIRED' }).where('id', '=', a.id).execute(); throw conflict('EXPIRED', 'A vizsgaidő lejárt.'); }
      const correct = (await sql<any>`SELECT id, answer FROM kresz_questions WHERE id = ANY(${a.question_ids}::int[])`.execute(t)).rows;
      const score = correct.filter((q: any) => Number(d.answers?.[String(q.id)]) === q.answer).length;
      const passed = score * 100 >= a.total * (await this.k.int('kresz_pass_pct'));
      await t.updateTable('kresz_attempts').set({ answers: JSON.stringify(d.answers || {}), score, passed, status: 'FINISHED', finished_at: new Date() }).where('id', '=', a.id).execute();
      return { ok: true, score, total: a.total, passed };
    });
  }
  /** Forgalmi (gyakorlati) vizsga eredményének rögzítése – vizsgabiztos (transport.exam), nem a saját vizsgája. */
  async drivingTest(u: AuthUser, d: { characterId: string; candidate: string; category: string; passed: boolean; notes?: string }) {
    const { c } = await this.k.ic(u, d.characterId, 'transport.exam', { type: 'TRANSPORT' });
    const cand = await this.k.icChar(d.candidate);
    if (cand.id === c.id) throw forbidden('SELF', 'Saját vizsgádat nem rögzítheted.');
    if (!['A', 'B', 'C'].includes(d.category)) throw bad('BAD_CATEGORY', 'Kategória: A, B vagy C.');
    const kresz = await this.db.selectFrom('kresz_attempts').select('id').where('character_id', '=', cand.id).where('passed', '=', true).executeTakeFirst();
    if (!kresz) throw bad('NO_KRESZ', 'A jelöltnek nincs sikeres KRESZ-vizsgája.');
    await this.db.insertInto('driving_tests').values({ character_id: cand.id, category: d.category, examiner_character_id: c.id, passed: d.passed, notes: (d.notes || '').slice(0, 1000) }).execute();
    await this.k.audit.log('gov.transport.drivingtest', { actor: u.id, targetType: 'character', targetId: cand.public_id, data: { category: d.category, passed: d.passed, byCharacter: c.id } });
    return { ok: true };
  }
  /** Műszaki vizsga (önkiszolgáló vizsgaállomás): a jármű tényleges állapota alapján, díj ellenében. */
  async inspection(u: AuthUser, vehicleId: string, d: { characterId: string; payFrom?: 'CASH' | 'CHECKING' }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const v = await t.selectFrom('vehicles').select(['id', 'plate', 'owner_character_id', 'condition_pct', 'status', 'brakes_pct', 'tires_pct', 'engine_pct', 'body_pct', 'deregistered_at']).where('id', '=', vehicleId).forUpdate().executeTakeFirst();
      if (!v || v.owner_character_id !== c.id) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen járműved.');
      if (v.status !== 'ACTIVE') throw bad('VEHICLE_INACTIVE', 'Lefoglalt jármű nem vizsgáztatható.');
      const inst = await this.k.instByType('TRANSPORT', t);
      const fee = BigInt(await this.k.int('inspection_fee'));
      const key = `inspection:${v.id}:${new Date().toISOString().slice(0, 10)}`;
      if (fee > 0n) await this.k.post({ idempotencyKey: key, type: 'GOV_FEE', reason: `Műszaki vizsga – ${v.plate}`, actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: await this.k.payAccount(t, c.id, d.payFrom || 'CHECKING'), amount: -fee }, { accountId: inst.account_id, amount: fee }] }, t);
      if (v.deregistered_at) throw bad('VEHICLE_DEREGISTERED', 'Forgalomból kivont jármű nem vizsgáztatható.');
      // CORE 10.0: alkotóelemenkénti küszöb (fék ≥ 40, gumi ≥ 30, motor ≥ 30, karosszéria ≥ 35) + összállapot ≥ 40
      const fails = [['fék', v.brakes_pct, 40], ['gumi', v.tires_pct, 30], ['motor', v.engine_pct, 30], ['karosszéria', v.body_pct, 35]].filter(([, x, min]) => x !== undefined && x !== null && Number(x) < Number(min)).map(([n, x]) => `${n} ${x}%`);
      const passed = v.condition_pct >= 40 && !fails.length;
      if (passed) await t.updateTable('vehicles').set({ inspection_valid_until: new Date(Date.now() + 2 * 365 * 86400000).toISOString().slice(0, 10) }).where('id', '=', v.id).execute();
      return { ok: true, passed, condition: v.condition_pct, fails, note: passed ? 'Megfelelt – a műszaki vizsga 2 évig érvényes.' : `Nem felelt meg (${fails.length ? fails.join(', ') : 'állapot 40% alatt'}) – javíttasd meg a járművet.` };
    });
  }
  /** Forgalomból kivonás / visszahelyezés: tulajdonos kérésére, vagy hatósági intézkedésként (transport.registry). */
  async registration(u: AuthUser, vehicleId: string, d: { characterId: string; status: 'ACTIVE' | 'SUSPENDED' | 'DEREGISTERED'; reason: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const v = await t.selectFrom('vehicles').select(['id', 'plate', 'owner_character_id', 'registration_status']).where('id', '=', vehicleId).forUpdate().executeTakeFirst();
      if (!v) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen jármű.');
      const owner = v.owner_character_id === c.id;
      let authority = false;
      if (!owner || d.status === 'ACTIVE' && v.registration_status === 'SUSPENDED') { await this.k.ic(u, d.characterId, 'transport.registry', { type: 'TRANSPORT' }, t); authority = true; }
      if (owner && !authority && d.status !== 'DEREGISTERED' && !(d.status === 'ACTIVE' && v.registration_status === 'DEREGISTERED')) throw forbidden('IC_PERMISSION', 'Felfüggesztés csak hatósági intézkedés lehet.');
      await t.updateTable('vehicles').set({ registration_status: d.status }).where('id', '=', v.id).execute();
      const docStatus = d.status === 'ACTIVE' ? 'VALID' : 'SUSPENDED';
      const doc = await t.selectFrom('documents').select('id').where('vehicle_id', '=', v.id).where('type_code', '=', 'FORGALMI').where('status', 'in', ['VALID', 'SUSPENDED']).executeTakeFirst();
      if (doc) { await t.updateTable('documents').set({ status: docStatus }).where('id', '=', doc.id).execute(); await t.insertInto('document_events').values({ document_id: doc.id, status: docStatus, note: `Forgalmi állapot: ${d.status} – ${d.reason}`.slice(0, 300), actor_character_id: c.id }).execute(); }
      await this.k.audit.log('gov.transport.registration', { actor: u.id, targetType: 'vehicle', targetId: v.plate, data: { status: d.status, reason: d.reason, authority, byCharacter: c.id } }, t);
      return { ok: true };
    });
  }
  /** Lakossági parkolási engedély: saját járműre, zónánként, díj az önkormányzatnak. */
  async parking(u: AuthUser, d: { characterId: string; vehicleId: string; zone: string; payFrom?: 'CASH' | 'CHECKING' }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const v = await t.selectFrom('vehicles').select(['id', 'plate', 'owner_character_id']).where('id', '=', d.vehicleId).executeTakeFirst();
      if (!v || v.owner_character_id !== c.id) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen járműved.');
      if (await t.selectFrom('parking_permits').select('id').where('vehicle_id', '=', v.id).where('status', '=', 'VALID').where('valid_until', '>', new Date()).executeTakeFirst()) throw conflict('EXISTS', 'Erre a járműre már van érvényes parkolási engedély.');
      const dt = await t.selectFrom('document_types').select(['fee']).where('code', '=', 'PARKOLASI').executeTakeFirstOrThrow();
      const inst = await this.k.instByType('MUNICIPALITY', t);
      const pid = await this.k.nextId(t, 'PRK');
      const e = BigInt(dt.fee) > 0n ? await this.k.post({ idempotencyKey: `parking:${pid}`, type: 'GOV_FEE', reason: `Parkolási engedély – ${v.plate}, ${d.zone} (${pid})`.slice(0, 200), actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: await this.k.payAccount(t, c.id, d.payFrom || 'CHECKING'), amount: -BigInt(dt.fee) }, { accountId: inst.account_id, amount: BigInt(dt.fee) }] }, t) : null;
      const until = new Date(Date.now() + (await this.k.int('parking_permit_days')) * 86400000);
      await t.insertInto('parking_permits').values({ public_id: pid, character_id: c.id, vehicle_id: v.id, zone: d.zone.slice(0, 40), valid_until: until, fee_entry_id: e?.id || null }).execute();
      return { ok: true, publicId: pid, validUntil: until };
    });
  }
  /** Hatósági jogosítvány-bevonás (transport.registry), indoklással. */
  async revokeLicense(u: AuthUser, d: { characterId: string; target: string; reason: string }) {
    const { c } = await this.k.ic(u, d.characterId, 'transport.registry', { type: 'TRANSPORT' });
    const target = await this.k.icChar(d.target);
    return this.k.tx(async (t) => {
      const r = await this.police.revokeLicenses(t, target.id, c.id, d.reason);
      if (!r) throw notFound('NO_LICENSE', 'A személynek nincs érvényes vezetői engedélye.');
      await this.k.audit.log('gov.transport.revoke', { actor: u.id, targetType: 'character', targetId: target.public_id, data: { reason: d.reason, byCharacter: c.id } }, t);
      return { ok: true };
    });
  }
  /** Gépjármű-nyilvántartási lekérdezés a közlekedési hatóságnak (naplózva). */
  async registryLookup(u: AuthUser, cid: string, plate: string) {
    const { c, m } = await this.k.ic(u, cid, 'transport.registry', { type: 'TRANSPORT' });
    const r = await this.police.vehicleInfo(plate);
    await this.k.logQuery(this.db, u, c.id, m.institution_id, 'GEPJARMU_NYILVANTARTAS', String(plate).toUpperCase(), r ? 1 : 0);
    if (!r) throw notFound('PLATE_NOT_FOUND', 'Nincs ilyen rendszám.');
    return r;
  }
  /** Engedélyellenőrzés (pl. Game Bridge LICENSE_CHECK vagy helyszíni ellenőrzés): csak érvényesség, OOC adat nélkül. */
  async licenseCheck(targetCharId: string, type: string) {
    const r = (await sql<any>`SELECT status, expires_at FROM character_licenses WHERE character_id = ${targetCharId} AND type = ${type}`.execute(this.db)).rows[0];
    const valid = !!r && r.status === 'VALID' && (!r.expires_at || new Date(r.expires_at) >= new Date(new Date().toDateString()));
    return { type, valid, status: r?.status || 'NINCS', expiresAt: r?.expires_at || null };
  }
}
