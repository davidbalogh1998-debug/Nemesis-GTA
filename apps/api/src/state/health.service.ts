import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { StateCore } from './core';
import { InstitutionsService } from './institutions.service';
import { InventoryService } from '../assets/inventory.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

const KIND_HU: Record<string, string> = { INJURY: 'Sérülés', EXAM: 'Vizsgálat', TREATMENT: 'Kezelés', SURGERY: 'Műtét' };

/**
 * NEMESIS Health Engine – KIZÁRÓLAG virtuális (IC) egészségügyi adat. Valódi egészségügyi adatot a rendszer nem kér és nem tárol.
 * A betegadatokhoz csak jogosult IC szerepkör fér hozzá, szolgálatban, naplózva. A felhasználó OOC profilja nem látható.
 */
@Injectable()
export class HealthService {
  constructor(private k: StateCore, private inst: InstitutionsService, private inv: InventoryService) {}
  private get db() { return this.k.db; }
  private duty(u: AuthUser, cid: string, perm: string) { return this.k.ic(u, cid, perm, { type: 'EMS', duty: true }); }

  async patient(u: AuthUser, cid: string, ref: string) {
    const { c, m } = await this.duty(u, cid, 'ems.view');
    const p = await this.k.icChar(ref);
    const [rec, ev, rx, ins, bills] = await Promise.all([
      sql<any>`SELECT blood_type, ic_allergies, ic_notes, updated_at FROM medical_records WHERE character_id = ${p.id}`.execute(this.db),
      sql<any>`SELECT e.public_id, e.kind, e.title, e.description, e.severity, e.created_at, e.supplies, i.short_name AS institution, pr.last_name || ' ' || pr.first_name AS provider
        FROM medical_events e JOIN institutions i ON i.id = e.institution_id LEFT JOIN characters pr ON pr.id = e.provider_character_id WHERE e.character_id = ${p.id} ORDER BY e.created_at DESC LIMIT 50`.execute(this.db),
      sql<any>`SELECT r.public_id, r.item_code, ic.name, r.quantity, r.instructions, r.status, r.valid_until, r.created_at FROM prescriptions r JOIN item_catalog ic ON ic.code = r.item_code WHERE r.character_id = ${p.id} ORDER BY r.created_at DESC LIMIT 30`.execute(this.db),
      sql<any>`SELECT status, valid_until FROM health_insurance WHERE character_id = ${p.id}`.execute(this.db),
      sql<any>`SELECT public_id, gross::text, insurance_covered::text, patient_due::text, status, created_at FROM medical_bills WHERE character_id = ${p.id} ORDER BY created_at DESC LIMIT 20`.execute(this.db),
    ]);
    await this.k.logQuery(this.db, u, c.id, m.institution_id, 'BETEGADATLAP', p.public_id, 1);
    const v = StateCore.icView(p);
    return { patient: { id: v.id, name: v.name, birthDate: v.birthDate, gender: v.gender, personalId: v.personalId }, record: rec.rows[0] || null, events: ev.rows.map((e: any) => ({ ...e, kindHu: KIND_HU[e.kind] })),
      prescriptions: rx.rows, insurance: this.insStatus(ins.rows[0]), bills: bills.rows, notice: 'Virtuális (IC) egészségügyi adatok – a NEMESIS valódi egészségügyi adatot nem tárol.' };
  }
  private insStatus(r: any) { const ok = r && r.status === 'ACTIVE' && new Date(r.valid_until) >= new Date(new Date().toDateString()); return { active: !!ok, validUntil: r?.valid_until || null }; }
  async updateRecord(u: AuthUser, ref: string, d: { characterId: string; bloodType?: string; icAllergies?: string; icNotes?: string }) {
    const { c } = await this.duty(u, d.characterId, 'ems.records');
    const p = await this.k.icChar(ref);
    if (p.id === c.id) throw forbidden('SELF', 'Saját egészségügyi adatlapodat nem szerkesztheted.');
    await sql`INSERT INTO medical_records(character_id, blood_type, ic_allergies, ic_notes) VALUES (${p.id}, ${d.bloodType || null}, ${d.icAllergies || ''}, ${d.icNotes || ''})
      ON CONFLICT (character_id) DO UPDATE SET blood_type = COALESCE(EXCLUDED.blood_type, medical_records.blood_type), ic_allergies = EXCLUDED.ic_allergies, ic_notes = EXCLUDED.ic_notes, updated_at = now()`.execute(this.db);
    return { ok: true };
  }
  /**
   * Ellátás rögzítése (sérülés / vizsgálat / kezelés / műtét). A felhasznált kórházi készlet levonódik, a díjat a szerver számolja:
   * aktív egészségbiztosításnál a fedezett részt az állami egészségügyi alap (Államkincstár) fizeti a kórháznak, a többi a beteg számlája.
   */
  async record(u: AuthUser | null, d: { characterId?: string; patient: string; kind: 'INJURY' | 'EXAM' | 'TREATMENT' | 'SURGERY'; title: string; description?: string; severity?: number; callId?: string; supplies?: { item: string; qty: number }[] },
    viaBridge?: { providerCharId?: string | null; source: 'GAME_BRIDGE' | 'MOCK_ADAPTER' }) {
    let c: any = null, m: any;
    if (viaBridge) {
      if (viaBridge.providerCharId) {
        const ms = (await this.k.memberships(viaBridge.providerCharId)).filter((x) => x.inst_type === 'EMS' && x.permissions.includes(d.kind === 'SURGERY' ? 'ems.surgery' : 'ems.treat'));
        const duty = await this.db.selectFrom('duty_sessions').select('institution_id').where('character_id', '=', viaBridge.providerCharId).where('ended_at', 'is', null).executeTakeFirst();
        if (!ms.length || !duty || !ms.find((x) => x.institution_id === duty.institution_id)) throw forbidden('IC_PERMISSION', 'A karakter nem szolgálatban lévő, jogosult egészségügyi dolgozó.');
        c = await this.k.icChar(viaBridge.providerCharId); m = ms.find((x) => x.institution_id === duty.institution_id);
      } else { if (d.kind !== 'INJURY') throw forbidden('IC_PERMISSION', 'Ellátást csak egészségügyi dolgozó rögzíthet.'); m = { institution_id: (await this.k.instByType('EMS')).id }; }
    } else ({ c, m } = await this.duty(u!, d.characterId!, d.kind === 'SURGERY' ? 'ems.surgery' : 'ems.treat'));
    const p = await this.k.icChar(d.patient);
    if (c && p.id === c.id && d.kind !== 'INJURY') throw forbidden('SELF', 'Saját magadat nem láthatod el / számlázhatod.');
    return this.k.tx(async (t) => {
      let callId: string | null = null;
      if (d.callId) { const cl = await t.selectFrom('dispatch_calls').select(['id', 'service']).where('public_id', '=', d.callId.toUpperCase()).executeTakeFirst(); if (!cl || cl.service !== 'EMS') throw bad('BAD_CALL', 'Nincs ilyen mentési esemény.'); callId = cl.id; }
      const pid = await this.k.nextId(t, 'EGS');
      for (const s of d.supplies || []) await this.inst.consume(t, m.institution_id, s.item, s.qty, 'TREATMENT', pid, c?.id || null);
      const ev = await t.insertInto('medical_events').values({ public_id: pid, character_id: p.id, institution_id: m.institution_id, provider_character_id: c?.id || null, kind: d.kind, title: d.title.slice(0, 200),
        description: (d.description || '').slice(0, 5000), severity: d.severity || 1, call_id: callId, supplies: JSON.stringify(d.supplies || []), source: viaBridge ? viaBridge.source : 'WEB' }).returning('id').executeTakeFirstOrThrow();
      if (d.kind === 'INJURY') {
        const hp = Math.max(1, 100 - (d.severity || 1) * 15);
        await sql`UPDATE characters SET health = jsonb_set(health, '{health}', to_jsonb(LEAST((health->>'health')::int, ${hp}))) WHERE id = ${p.id}`.execute(t);
        return { ok: true, publicId: pid, bill: null };
      }
      if (d.kind === 'TREATMENT' || d.kind === 'SURGERY') await sql`UPDATE characters SET health = jsonb_set(health, '{health}', to_jsonb(100)) WHERE id = ${p.id}`.execute(t);
      const gross = BigInt(await this.k.int(d.kind === 'EXAM' ? 'medical_exam_fee' : d.kind === 'SURGERY' ? 'medical_surgery_fee' : 'medical_treatment_fee'));
      const ins = this.insStatus((await t.selectFrom('health_insurance').selectAll().where('character_id', '=', p.id).executeTakeFirst()));
      const covered = ins.active ? (gross * BigInt(await this.k.int('insurance_coverage_bps'))) / 10000n : 0n;
      const billPid = await this.k.nextId(t, 'SZA');
      const instRow = await this.k.inst(m.institution_id, t);
      const bill = await t.insertInto('medical_bills').values({ public_id: billPid, character_id: p.id, institution_id: m.institution_id, event_id: ev.id, gross: gross.toString(), insurance_covered: covered.toString(),
        patient_due: (gross - covered).toString(), status: gross - covered > 0n ? 'UNPAID' : 'PAID' }).returning('id').executeTakeFirstOrThrow();
      if (covered > 0n) {
        const tre = await this.k.sys('TREASURY', t);
        await this.k.post({ idempotencyKey: `med-ins:${bill.id}`, type: 'MEDICAL_BILL', reason: `Egészségbiztosítási fedezet – ${billPid} (${instRow.short_name})`, actorUserId: u?.id || null, actorCharacterId: c?.id || null,
          lines: [{ accountId: tre.id, amount: -covered }, { accountId: instRow.account_id, amount: covered }] }, t);
      }
      return { ok: true, publicId: pid, bill: { publicId: billPid, gross: gross.toString(), insuranceCovered: covered.toString(), patientDue: (gross - covered).toString() } };
    });
  }
  async prescribe(u: AuthUser, d: { characterId: string; patient: string; itemCode: string; quantity: number; instructions?: string; validDays?: number }) {
    const { c, m } = await this.duty(u, d.characterId, 'ems.prescribe');
    const p = await this.k.icChar(d.patient);
    if (p.id === c.id) throw forbidden('SELF', 'Saját magadnak nem írhatsz receptet.');
    const it = await this.db.selectFrom('item_catalog').select(['code', 'category', 'production_category']).where('code', '=', d.itemCode).executeTakeFirst();
    if (!it) throw notFound('ITEM_NOT_FOUND', 'Nincs ilyen termék.');
    if (!/gyógy|egészség|orvos/i.test(`${it.category} ${it.production_category || ''}`) && it.code !== 'GYOGYSZER') throw bad('NOT_MEDICINE', 'Receptre csak gyógyszer írható.');
    return this.k.tx(async (t) => {
      const pid = await this.k.nextId(t, 'REC');
      await t.insertInto('prescriptions').values({ public_id: pid, character_id: p.id, doctor_character_id: c.id, institution_id: m.institution_id, item_code: it.code, quantity: d.quantity, instructions: (d.instructions || '').slice(0, 500),
        valid_until: new Date(Date.now() + (d.validDays || 30) * 86400000) }).execute();
      return { ok: true, publicId: pid };
    });
  }
  /** Recept kiváltása: a kórház készletéből a beteg inventoryjába. */
  async dispense(u: AuthUser, id: string, d: { characterId: string }) {
    const { c, m } = await this.duty(u, d.characterId, 'ems.treat');
    return this.k.tx(async (t) => {
      const r = await t.selectFrom('prescriptions').selectAll().where('public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!r) throw notFound('RX_NOT_FOUND', 'Nincs ilyen recept.');
      if (r.status !== 'ISSUED') throw conflict('BAD_STATE', 'A recept már nem váltható ki.');
      if (new Date(r.valid_until) < new Date()) { await t.updateTable('prescriptions').set({ status: 'EXPIRED' }).where('id', '=', r.id).execute(); throw conflict('EXPIRED', 'A recept lejárt.'); }
      await this.inst.consume(t, m.institution_id, r.item_code, r.quantity, 'PRESCRIPTION', r.public_id, c.id);
      const cont = await this.k.assets.container(t, 'CHARACTER', r.character_id);
      await this.inv.put(t, cont.id, r.item_code, r.quantity, 100);
      await t.updateTable('prescriptions').set({ status: 'DISPENSED', dispensed_at: new Date() }).where('id', '=', r.id).execute();
      return { ok: true };
    });
  }
  // ---------- beteg (saját adatok) ----------
  async mine(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const [ev, rx, bills, ins] = await Promise.all([
      sql<any>`SELECT e.public_id, e.kind, e.title, e.created_at, i.short_name AS institution FROM medical_events e JOIN institutions i ON i.id = e.institution_id WHERE e.character_id = ${c.id} ORDER BY e.created_at DESC LIMIT 30`.execute(this.db),
      sql<any>`SELECT r.public_id, ic.name, r.quantity, r.instructions, r.status, r.valid_until FROM prescriptions r JOIN item_catalog ic ON ic.code = r.item_code WHERE r.character_id = ${c.id} ORDER BY r.created_at DESC LIMIT 30`.execute(this.db),
      sql<any>`SELECT b.public_id, b.gross::text, b.insurance_covered::text, b.patient_due::text, b.status, b.created_at, i.short_name AS institution FROM medical_bills b JOIN institutions i ON i.id = b.institution_id WHERE b.character_id = ${c.id} ORDER BY b.created_at DESC`.execute(this.db),
      sql<any>`SELECT status, valid_until FROM health_insurance WHERE character_id = ${c.id}`.execute(this.db),
    ]);
    return { events: ev.rows.map((e: any) => ({ ...e, kindHu: KIND_HU[e.kind] })), prescriptions: rx.rows, bills: bills.rows, insurance: this.insStatus(ins.rows[0]), insuranceMonthlyFee: String(await this.k.int('insurance_monthly_fee')) };
  }
  async payBill(u: AuthUser, id: string, d: { characterId: string; payFrom?: 'CASH' | 'CHECKING' }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const b = await t.selectFrom('medical_bills').selectAll().where('public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!b || b.character_id !== c.id) throw notFound('BILL_NOT_FOUND', 'Nincs ilyen saját számlád.');
      if (b.status === 'PAID') return { ok: true, replayed: true };
      if (b.status !== 'UNPAID') throw conflict('BAD_STATE', 'A számla nem fizethető.');
      const i = await this.k.inst(b.institution_id, t);
      const e = await this.k.post({ idempotencyKey: `med-bill:${b.id}`, type: 'MEDICAL_BILL', reason: `Egészségügyi számla – ${b.public_id} (${i.short_name})`, actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: await this.k.payAccount(t, c.id, d.payFrom || 'CHECKING'), amount: -BigInt(b.patient_due) }, { accountId: i.account_id, amount: BigInt(b.patient_due) }] }, t);
      await t.updateTable('medical_bills').set({ status: 'PAID', paid_entry_id: e.id }).where('id', '=', b.id).execute();
      return { ok: true, entryId: e.id };
    });
  }
  /** Egészségbiztosítás: 30 napos időszak díja az Államkincstárba (állami egészségügyi alap). */
  async buyInsurance(u: AuthUser, d: { characterId: string; idempotencyKey: string; payFrom?: 'CASH' | 'CHECKING' }) {
    const c = await this.k.myChar(u, d.characterId);
    const fee = BigInt(await this.k.int('insurance_monthly_fee'));
    return this.k.tx(async (t) => {
      const cur = await t.selectFrom('health_insurance').selectAll().where('character_id', '=', c.id).forUpdate().executeTakeFirst();
      const base = cur && new Date(cur.valid_until) > new Date() ? new Date(cur.valid_until) : new Date();
      const until = new Date(base.getTime() + 30 * 86400000).toISOString().slice(0, 10);
      const tre = await this.k.sys('TREASURY', t);
      const e = await this.k.post({ idempotencyKey: `health-ins:${c.id}:${d.idempotencyKey}`, type: 'HEALTH_INSURANCE', reason: `Egészségbiztosítás 30 nap (${until}-ig)`, actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: await this.k.payAccount(t, c.id, d.payFrom || 'CHECKING'), amount: -fee }, { accountId: tre.id, amount: fee }] }, t);
      if (e.replayed) return { ok: true, replayed: true };
      await sql`INSERT INTO health_insurance(character_id, status, valid_until) VALUES (${c.id}, 'ACTIVE', ${until}) ON CONFLICT (character_id) DO UPDATE SET status = 'ACTIVE', valid_until = EXCLUDED.valid_until, updated_at = now()`.execute(t);
      return { ok: true, validUntil: until };
    });
  }
  async queue(u: AuthUser, cid: string) {
    const { m } = await this.k.ic(u, cid, 'ems.view', { type: 'EMS' });
    const rx = await sql<any>`SELECT r.public_id, ic.name, r.quantity, r.status, r.created_at, p.public_id AS patient, p.last_name || ' ' || p.first_name AS patient_name FROM prescriptions r JOIN item_catalog ic ON ic.code = r.item_code
      JOIN characters p ON p.id = r.character_id WHERE r.institution_id = ${m.institution_id} AND r.status = 'ISSUED' ORDER BY r.created_at LIMIT 100`.execute(this.db);
    const ev = await sql<any>`SELECT e.public_id, e.kind, e.title, e.created_at, p.public_id AS patient, p.last_name || ' ' || p.first_name AS patient_name FROM medical_events e JOIN characters p ON p.id = e.character_id
      WHERE e.institution_id = ${m.institution_id} ORDER BY e.created_at DESC LIMIT 50`.execute(this.db);
    const stock = await sql<any>`SELECT s.item_code, c.name, s.quantity::text FROM institution_stock s JOIN item_catalog c ON c.code = s.item_code WHERE s.institution_id = ${m.institution_id} ORDER BY c.name`.execute(this.db);
    return { openPrescriptions: rx.rows, recentEvents: ev.rows.map((e: any) => ({ ...e, kindHu: KIND_HU[e.kind] })), stock: stock.rows };
  }
}
