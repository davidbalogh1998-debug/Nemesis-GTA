import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { StateCore } from './core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

const DOC_NOTICE = 'NEMESIS RP – FIKTÍV JÁTÉKBELI OKMÁNY. Valós hatósági célra nem használható.';

/** NEMESIS Ügyfélkapu: IC digitális ügyintézés (okmányok, kérelmek, időpontok, panaszok, bírságok, adó, nyilvántartások). */
@Injectable()
export class CitizenService {
  constructor(private k: StateCore) {}
  private get db() { return this.k.db; }

  // ---------- okmánytípusok, előfeltételek ----------
  async types() {
    const r = await sql<any>`SELECT d.code, d.name, d.fee::text, d.validity_days, d.requires_review, d.prerequisites, d.per_vehicle, i.public_id AS institution, i.short_name AS issuer
      FROM document_types d JOIN institutions i ON i.type = d.issuer_type AND i.status = 'ACTIVE' WHERE d.active ORDER BY d.name`.execute(this.db);
    return { items: r.rows, notice: DOC_NOTICE };
  }
  private async checkPrereq(t: any, charId: string, dt: any, vehicleId: string | null) {
    const p = dt.prerequisites || {}; const miss: string[] = [];
    for (const code of p.documents || []) {
      const d = await t.selectFrom('documents').select('id').where('character_id', '=', charId).where('type_code', '=', code).where('status', '=', 'VALID')
        .where((eb: any) => eb.or([eb('expires_at', 'is', null), eb('expires_at', '>', new Date())])).executeTakeFirst();
      if (!d) { const n = await t.selectFrom('document_types').select('name').where('code', '=', code).executeTakeFirst(); miss.push(`érvényes ${n?.name || code}`); }
    }
    if (p.exam === 'KRESZ') {
      const e = await t.selectFrom('kresz_attempts').select('id').where('character_id', '=', charId).where('passed', '=', true).where('finished_at', '>', new Date(Date.now() - 365 * 86400000)).executeTakeFirst();
      if (!e) miss.push('sikeres KRESZ-vizsga (365 napon belül)');
    }
    if (p.drivingTest) {
      const e = await t.selectFrom('driving_tests').select('id').where('character_id', '=', charId).where('category', '=', p.drivingTest).where('passed', '=', true).executeTakeFirst();
      if (!e) miss.push(`sikeres ${p.drivingTest} kategóriás forgalmi vizsga`);
    }
    if (p.noActiveWarrant && (await t.selectFrom('warrants').select('id').where('subject_character_id', '=', charId).where('status', '=', 'ACTIVE').executeTakeFirst())) miss.push('nem lehet ellene aktív elfogatóparancs');
    if (p.cleanRecord && (await t.selectFrom('criminal_records').select('id').where('character_id', '=', charId).where('kind', '=', 'CONVICTION').where('expunged_at' as any, 'is', null).executeTakeFirst())) miss.push('büntetlen előélet');
    if (dt.license_type?.startsWith('JOGOSITVANY') && (await t.selectFrom('character_licenses').select('status').where('character_id', '=', charId).where('type', '=', dt.license_type).where('status', '=', 'REVOKED').executeTakeFirst()))
      miss.push('a vezetői engedély bevonás alatt áll');
    if (p.ownVehicle || dt.per_vehicle) {
      if (!vehicleId) miss.push('jármű megadása');
      else { const v = await t.selectFrom('vehicles').select(['owner_character_id', 'status']).where('id', '=', vehicleId).executeTakeFirst(); if (!v || v.owner_character_id !== charId) miss.push('saját jármű'); }
    }
    if (miss.length) throw bad('PREREQUISITES', `Hiányzó feltétel: ${miss.join('; ')}.`);
  }

  /** Okmányigénylés. Az eljárási díj a kibocsátó intézmény számlájára kerül (nem visszatérítendő). */
  async apply(u: AuthUser, d: { characterId: string; typeCode: string; vehicleId?: string; payload?: Record<string, string>; payFrom?: 'CASH' | 'CHECKING'; idempotencyKey: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const key = `gov-app:${c.id}:${d.idempotencyKey}`;
      await this.k.keyLock(t, key);
      const prev = await t.selectFrom('gov_applications').select(['public_id', 'status', 'document_id']).where('idempotency_key', '=', key).executeTakeFirst();
      if (prev) return { ok: true, replayed: true, application: prev.public_id, status: prev.status };
      const dt = await t.selectFrom('document_types').selectAll().where('code', '=', d.typeCode).where('active', '=', true).executeTakeFirst();
      if (!dt) throw notFound('TYPE_NOT_FOUND', 'Nincs ilyen okmánytípus.');
      const vehicleId = d.vehicleId || null;
      await this.checkPrereq(t, c.id, dt, vehicleId);
      if (await t.selectFrom('gov_applications').select('id').where('character_id', '=', c.id).where('type_code', '=', dt.code).where('status', '=', 'SUBMITTED')
        .where((eb: any) => vehicleId ? eb('vehicle_id', '=', vehicleId) : eb('vehicle_id', 'is', null)).executeTakeFirst()) throw conflict('ALREADY_PENDING', 'Erre az okmányra már van elbírálás alatt álló kérelmed.');
      const inst = await this.k.instByType(dt.issuer_type, t);
      const publicId = await this.k.nextId(t, 'KRL');
      const fee = BigInt(dt.fee);
      let feeEntry: string | null = null;
      if (fee > 0n) {
        const from = await this.k.payAccount(t, c.id, d.payFrom || 'CHECKING');
        feeEntry = (await this.k.post({ idempotencyKey: `gov-fee:${key}`, type: 'GOV_FEE', reason: `Eljárási díj – ${dt.name} (${publicId})`.slice(0, 200), actorUserId: u.id, actorCharacterId: c.id,
          metadata: { application: publicId }, lines: [{ accountId: from, amount: -fee }, { accountId: inst.account_id, amount: fee }] }, t)).id;
      }
      const app = await t.insertInto('gov_applications').values({ public_id: publicId, type_code: dt.code, character_id: c.id, institution_id: inst.id, vehicle_id: vehicleId,
        payload: JSON.stringify(d.payload || {}), fee: fee.toString(), fee_entry_id: feeEntry, idempotency_key: key }).returning('id').executeTakeFirstOrThrow();
      if (!dt.requires_review) {
        const doc = await this.issue(t, { typeCode: dt.code, charId: c.id, inst, byChar: null, appId: app.id, vehicleId });
        await t.updateTable('gov_applications').set({ status: 'APPROVED', decided_at: new Date(), document_id: doc.id, decision_note: 'Automatikus kiállítás (nem igényel elbírálást)' }).where('id', '=', app.id).execute();
        return { ok: true, replayed: false, application: publicId, status: 'APPROVED', document: doc.publicId };
      }
      return { ok: true, replayed: false, application: publicId, status: 'SUBMITTED', institution: inst.short_name };
    });
  }
  /** Okmány kiállítása (csak a szerver: elbírálás után vagy automatikusan). Az előző azonos okmány „lecserélt” állapotba kerül. */
  async issue(t: any, o: { typeCode: string; charId: string; inst: any; byChar: string | null; appId: string | null; vehicleId?: string | null; data?: any }) {
    const dt = await t.selectFrom('document_types').selectAll().where('code', '=', o.typeCode).executeTakeFirstOrThrow();
    const ch = await this.k.icChar(o.charId, t);
    const old = await t.selectFrom('documents').select(['id', 'public_id']).where('character_id', '=', o.charId).where('type_code', '=', dt.code).where('status', 'in', ['VALID', 'SUSPENDED'])
      .where((eb: any) => o.vehicleId ? eb('vehicle_id', '=', o.vehicleId) : eb('vehicle_id', 'is', null)).forUpdate().executeTakeFirst();
    if (old) {
      await t.updateTable('documents').set({ status: 'REPLACED' }).where('id', '=', old.id).execute();
      await t.insertInto('document_events').values({ document_id: old.id, status: 'REPLACED', note: 'Új okmány kiállítása miatt lecserélve', actor_character_id: o.byChar }).execute();
    }
    const data: any = { holder: `${ch.last_name} ${ch.first_name}`, holderId: ch.public_id, personalId: ch.personal_id, birthDate: String(ch.birth_date instanceof Date ? ch.birth_date.toISOString().slice(0, 10) : ch.birth_date).slice(0, 10),
      address: ch.address, title: dt.name, notice: DOC_NOTICE, ...(o.data || {}) };
    if (o.vehicleId) { const v = await t.selectFrom('vehicles as v').innerJoin('vehicle_models as m', 'm.code', 'v.model_code').select(['v.plate', 'v.vin', 'v.registration_no', 'm.make', 'm.model']).where('v.id', '=', o.vehicleId).executeTakeFirstOrThrow();
      Object.assign(data, { plate: v.plate, vin: v.vin, registrationNo: v.registration_no, vehicle: `${v.make} ${v.model}` }); }
    if (dt.license_type?.startsWith('JOGOSITVANY')) data.category = dt.license_type.replace('JOGOSITVANY_', '');
    const publicId = await this.k.nextId(t, dt.prefix);
    const issuedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
    const expiresAt = dt.validity_days ? new Date(issuedAt.getTime() + dt.validity_days * 86400000) : null;
    const sg = this.k.sign({ public_id: publicId, type_code: dt.code, character_id: o.charId, issued_at: issuedAt, expires_at: expiresAt, data });
    const signature = sg.signature;
    const doc = await t.insertInto('documents').values({ public_id: publicId, type_code: dt.code, character_id: o.charId, issuer_institution_id: o.inst.id, issued_by_character_id: o.byChar,
      vehicle_id: o.vehicleId || null, application_id: o.appId, data: JSON.stringify(data), issued_at: issuedAt, expires_at: expiresAt, signature, sig_kid: sg.kid, sig_version: sg.version }).returning('id').executeTakeFirstOrThrow();
    await t.insertInto('document_events').values({ document_id: doc.id, status: 'VALID', note: `Kiállítva – ${o.inst.short_name}`, actor_character_id: o.byChar }).execute();
    if (dt.license_type) {
      await sql`INSERT INTO character_licenses(character_id, type, expires_at, status) VALUES (${o.charId}, ${dt.license_type}, ${expiresAt ? expiresAt.toISOString().slice(0, 10) : null}, 'VALID')
        ON CONFLICT (character_id, type) DO UPDATE SET status = 'VALID', issued_at = CURRENT_DATE, expires_at = EXCLUDED.expires_at`.execute(t);
    }
    if (dt.code === 'FORGALMI' && o.vehicleId) await t.updateTable('vehicles').set({ registration_status: 'ACTIVE' }).where('id', '=', o.vehicleId).where('registration_status', '=', 'SUSPENDED').execute();
    return { id: doc.id, publicId };
  }

  // ---------- elbírálás (jogosult ügyintéző) ----------
  async reviewQueue(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const ms = (await this.k.memberships(c.id)).filter((m) => m.permissions.includes('docs.review'));
    if (!ms.length) throw forbidden('IC_PERMISSION', 'Nincs ügyintézői jogosultságod.');
    const r = await sql<any>`SELECT a.id, a.public_id, a.type_code, d.name AS type_name, a.status, a.payload, a.created_at, a.fee::text, i.short_name AS institution,
        ch.public_id AS applicant, ch.last_name || ' ' || ch.first_name AS applicant_name, v.plate
      FROM gov_applications a JOIN document_types d ON d.code = a.type_code JOIN institutions i ON i.id = a.institution_id JOIN characters ch ON ch.id = a.character_id
      LEFT JOIN vehicles v ON v.id = a.vehicle_id WHERE a.institution_id = ANY(${ms.map((m) => m.institution_id)}::uuid[]) AND a.status = 'SUBMITTED' ORDER BY a.created_at`.execute(this.db);
    return { items: r.rows };
  }
  async decide(u: AuthUser, appId: string, d: { characterId: string; approve: boolean; note?: string }) {
    return this.k.tx(async (t) => {
      const a = await t.selectFrom('gov_applications').selectAll().where((eb: any) => eb.or([eb(sql`id::text`, '=', appId), eb('public_id', '=', appId.toUpperCase())])).forUpdate().executeTakeFirst();
      if (!a) throw notFound('APPLICATION_NOT_FOUND', 'Nincs ilyen kérelem.');
      const { c } = await this.k.ic(u, d.characterId, 'docs.review', { institutionId: a.institution_id }, t);
      if (a.character_id === c.id) throw forbidden('SELF_REVIEW', 'A saját kérelmedet nem bírálhatod el.');
      if (a.status !== 'SUBMITTED') throw conflict('ALREADY_DECIDED', 'A kérelmet már elbírálták.');
      if (!d.approve) {
        await t.updateTable('gov_applications').set({ status: 'REJECTED', reviewer_character_id: c.id, decision_note: (d.note || 'Elutasítva').slice(0, 500), decided_at: new Date() }).where('id', '=', a.id).execute();
        return { ok: true, status: 'REJECTED' };
      }
      const dt = await t.selectFrom('document_types').selectAll().where('code', '=', a.type_code).executeTakeFirstOrThrow();
      await this.checkPrereq(t, a.character_id, dt, a.vehicle_id);   // a feltételeket elbíráláskor újra ellenőrizzük
      const inst = await this.k.inst(a.institution_id, t);
      const doc = await this.issue(t, { typeCode: a.type_code, charId: a.character_id, inst, byChar: c.id, appId: a.id, vehicleId: a.vehicle_id });
      await t.updateTable('gov_applications').set({ status: 'APPROVED', reviewer_character_id: c.id, decision_note: (d.note || 'Jóváhagyva').slice(0, 500), decided_at: new Date(), document_id: doc.id }).where('id', '=', a.id).execute();
      return { ok: true, status: 'APPROVED', document: doc.publicId };
    });
  }
  async setDocStatus(u: AuthUser, docId: string, d: { characterId: string; status: 'SUSPENDED' | 'REVOKED' | 'VALID'; note: string }) {
    return this.k.tx(async (t) => {
      const doc = await t.selectFrom('documents').selectAll().where('public_id', '=', docId.toUpperCase()).forUpdate().executeTakeFirst();
      if (!doc) throw notFound('DOCUMENT_NOT_FOUND', 'Nincs ilyen okmány.');
      const { c } = await this.k.ic(u, d.characterId, 'docs.revoke', { institutionId: doc.issuer_institution_id }, t).catch(async () => {
        // a rendőrség a fegyvertartási és a vezetői engedélyt felfüggesztheti (helyszíni intézkedés)
        const x = await this.k.ic(u, d.characterId, 'police.fine', { type: 'POLICE', duty: true }, t);
        if (!['FEGYVER', 'JOGOSITVANY_A', 'JOGOSITVANY_B', 'JOGOSITVANY_C'].includes(doc.type_code) || d.status !== 'SUSPENDED') throw forbidden('IC_PERMISSION', 'Ezt az okmányt nem függesztheted fel.');
        return x;
      });
      if (doc.status === 'REPLACED' || doc.status === 'EXPIRED') throw conflict('INACTIVE', 'Lecserélt vagy lejárt okmány állapota nem módosítható.');
      await t.updateTable('documents').set({ status: d.status }).where('id', '=', doc.id).execute();
      await t.insertInto('document_events').values({ document_id: doc.id, status: d.status, note: d.note.slice(0, 300), actor_character_id: c.id }).execute();
      const dt = await t.selectFrom('document_types').select('license_type').where('code', '=', doc.type_code).executeTakeFirst();
      if (dt?.license_type) await t.updateTable('character_licenses').set({ status: d.status }).where('character_id', '=', doc.character_id).where('type', '=', dt.license_type).execute();
      await this.k.audit.log('gov.document.status', { actor: u.id, targetType: 'document', targetId: doc.public_id, data: { status: d.status, note: d.note, byCharacter: c.id } }, t);
      return { ok: true };
    });
  }

  // ---------- saját adatok ----------
  async myDocuments(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    await sql`UPDATE documents SET status = 'EXPIRED' WHERE character_id = ${c.id} AND status = 'VALID' AND expires_at < now()`.execute(this.db);
    const docs = await sql<any>`SELECT d.id, d.public_id, d.type_code, t.name AS type_name, d.status, d.issued_at, d.expires_at, d.data, d.signature, i.name AS issuer, v.plate
      FROM documents d JOIN document_types t ON t.code = d.type_code JOIN institutions i ON i.id = d.issuer_institution_id LEFT JOIN vehicles v ON v.id = d.vehicle_id
      WHERE d.character_id = ${c.id} ORDER BY (d.status = 'VALID') DESC, d.issued_at DESC`.execute(this.db);
    const ev = docs.rows.length ? await sql<any>`SELECT document_id, status, note, created_at FROM document_events WHERE document_id = ANY(${docs.rows.map((x: any) => x.id)}::uuid[]) ORDER BY id`.execute(this.db) : { rows: [] };
    const apps = await sql<any>`SELECT a.public_id, a.type_code, t.name AS type_name, a.status, a.fee::text, a.decision_note, a.created_at, a.decided_at, i.short_name AS institution, d.public_id AS document
      FROM gov_applications a JOIN document_types t ON t.code = a.type_code JOIN institutions i ON i.id = a.institution_id LEFT JOIN documents d ON d.id = a.document_id
      WHERE a.character_id = ${c.id} ORDER BY a.created_at DESC LIMIT 50`.execute(this.db);
    const lic = await sql<any>`SELECT type, status, issued_at, expires_at FROM character_licenses WHERE character_id = ${c.id} ORDER BY type`.execute(this.db);
    const pts = await sql<any>`SELECT COALESCE(SUM(points),0)::int AS p FROM license_points WHERE character_id = ${c.id} AND expires_at > now()`.execute(this.db);
    return { notice: DOC_NOTICE, documents: docs.rows.map((x: any) => ({ ...x, id: undefined, history: ev.rows.filter((e: any) => e.document_id === x.id).map((e: any) => ({ status: e.status, note: e.note, at: e.created_at })) })),
      applications: apps.rows, licenses: lic.rows, licensePoints: pts.rows[0].p, pointsLimit: await this.k.int('license_points_limit') };
  }
  /** Okmány ellenőrzése (nyilvános): az azonosító és a bemutatott adatok alapján – a hamisított / módosított okmány aláírása nem egyezik. */
  async verify(d: { publicId: string; data?: any; signature?: string; issuedAt?: string; expiresAt?: string | null }) {
    const doc = await this.db.selectFrom('documents as d').innerJoin('institutions as i', 'i.id', 'd.issuer_institution_id').innerJoin('document_types as t', 't.code', 'd.type_code')
      .select(['d.public_id', 'd.type_code', 'd.character_id', 'd.issued_at', 'd.expires_at', 'd.data', 'd.signature', 'd.sig_kid', 'd.sig_version', 'd.status', 'i.name as issuer', 't.name as type_name']).where('d.public_id', '=', String(d.publicId || '').toUpperCase()).executeTakeFirst();
    if (!doc) return { valid: false, reason: 'Nincs ilyen azonosítójú okmány a nyilvántartásban.' };
    const storedOk = this.k.verifySig(doc);
    let presentedOk: boolean | 'KEY_UNAVAILABLE' = true;
    if (d.data || d.signature) presentedOk = this.k.verifySig({ public_id: doc.public_id, type_code: doc.type_code, character_id: doc.character_id, issued_at: d.issuedAt || doc.issued_at, expires_at: d.expiresAt === undefined ? doc.expires_at : d.expiresAt, data: d.data || doc.data, signature: d.signature || doc.signature, sig_kid: doc.sig_kid });
    const expired = doc.expires_at && new Date(doc.expires_at) < new Date();
    const keyMissing = storedOk === 'KEY_UNAVAILABLE' || presentedOk === 'KEY_UNAVAILABLE';
    const sigOk = storedOk === true && presentedOk === true;
    const valid = sigOk && doc.status === 'VALID' && !expired;
    return { valid, publicId: doc.public_id, type: doc.type_name, issuer: doc.issuer, status: expired && doc.status === 'VALID' ? 'EXPIRED' : doc.status, holder: doc.data?.holder, expiresAt: doc.expires_at,
      signature: { kid: doc.sig_kid, version: doc.sig_version, check: keyMissing ? 'KEY_UNAVAILABLE' : sigOk ? 'OK' : 'MISMATCH' },
      reason: keyMissing ? 'Az aláíró kulcs nem érhető el a kulcsgyűrűben – a hitelesség nem ellenőrizhető (nem jelenti, hogy hamis).'
        : !sigOk ? 'Az okmány adatai nem egyeznek a hatósági nyilvántartással – HAMIS vagy módosított okmány.' : doc.status !== 'VALID' ? 'Az okmány nem érvényes.' : expired ? 'Az okmány lejárt.' : 'Érvényes okmány.' };
  }

  // ---------- időpontfoglalás ----------
  async book(u: AuthUser, d: { characterId: string; institutionId: string; slotAt: string; purpose: string }) {
    const c = await this.k.myChar(u, d.characterId); const i = await this.k.inst(d.institutionId);
    const slot = new Date(d.slotAt);
    if (isNaN(slot.getTime()) || slot.getTime() < Date.now() + 10 * 60000 || slot.getTime() > Date.now() + 60 * 86400000) throw bad('BAD_SLOT', 'Időpont 10 perc és 60 nap között foglalható.');
    if (slot.getUTCMinutes() % 15 || slot.getUTCSeconds()) throw bad('BAD_SLOT', 'Időpont csak negyedórás bontásban foglalható.');
    const mine = await this.db.selectFrom('appointments').select((eb: any) => eb.fn.countAll().as('n')).where('character_id', '=', c.id).where('status', '=', 'BOOKED').where('slot_at', '>', new Date()).executeTakeFirst();
    if (Number(mine.n) >= 5) throw conflict('TOO_MANY', 'Legfeljebb 5 aktív foglalásod lehet.');
    return this.k.tx(async (t) => {
      const pid = await this.k.nextId(t, 'IDP');
      try { await t.insertInto('appointments').values({ public_id: pid, institution_id: i.id, character_id: c.id, purpose: d.purpose.slice(0, 200), slot_at: slot }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('SLOT_TAKEN', 'Ez az időpont már foglalt.'); throw e; }
      return { ok: true, publicId: pid };
    });
  }
  async cancelBooking(u: AuthUser, id: string, d: { characterId: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const r = await this.db.updateTable('appointments').set({ status: 'CANCELLED' }).where('public_id', '=', id.toUpperCase()).where('character_id', '=', c.id).where('status', '=', 'BOOKED').executeTakeFirst();
    if (!Number(r.numUpdatedRows)) throw notFound('NOT_FOUND', 'Nincs ilyen aktív foglalásod.');
    return { ok: true };
  }
  async staffAppointments(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const ms = (await this.k.memberships(c.id)).filter((m) => m.permissions.includes('docs.review') || m.permissions.includes('complaints.handle'));
    if (!ms.length) throw forbidden('IC_PERMISSION', 'Nincs ügyintézői jogosultságod.');
    return { items: (await sql<any>`SELECT a.public_id, a.slot_at, a.purpose, a.status, i.short_name AS institution, ch.public_id AS client, ch.last_name || ' ' || ch.first_name AS client_name
      FROM appointments a JOIN institutions i ON i.id = a.institution_id JOIN characters ch ON ch.id = a.character_id
      WHERE a.institution_id = ANY(${ms.map((m) => m.institution_id)}::uuid[]) AND a.slot_at > now() - interval '1 day' ORDER BY a.slot_at LIMIT 200`.execute(this.db)).rows };
  }

  // ---------- panaszok, fellebbezések ----------
  async complain(u: AuthUser, d: { characterId: string; kind: 'COMPLAINT' | 'APPEAL'; institutionId?: string; targetType?: string; targetId?: string; text: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      let instId: string;
      if (d.kind === 'APPEAL' && d.targetType === 'FINE') {
        const f = await t.selectFrom('fines').selectAll().where('public_id', '=', String(d.targetId || '').toUpperCase()).forUpdate().executeTakeFirst();
        if (!f || f.character_id !== c.id) throw notFound('FINE_NOT_FOUND', 'Nincs ilyen saját bírságod.');
        if (f.status !== 'UNPAID') throw conflict('BAD_STATE', 'Csak befizetetlen bírság ellen lehet fellebbezni.');
        await t.updateTable('fines').set({ status: 'APPEALED' }).where('id', '=', f.id).execute();
        instId = f.institution_id;
      } else instId = (await this.k.inst(d.institutionId || 'KORMANYABLAK', t)).id;
      const pid = await this.k.nextId(t, 'PAN');
      await t.insertInto('complaints').values({ public_id: pid, kind: d.kind, character_id: c.id, institution_id: instId, target_type: d.targetType || null, target_id: d.targetId || null, text: d.text.slice(0, 3000) }).execute();
      return { ok: true, publicId: pid };
    });
  }
  async complaintsQueue(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const ms = (await this.k.memberships(c.id)).filter((m) => m.permissions.includes('complaints.handle') || (m.inst_type === 'POLICE' && m.permissions.includes('police.reports')));
    if (!ms.length) throw forbidden('IC_PERMISSION', 'Nincs panaszkezelési jogosultságod.');
    return { items: (await sql<any>`SELECT p.public_id, p.kind, p.target_type, p.target_id, p.text, p.status, p.created_at, i.short_name AS institution, ch.public_id AS citizen, ch.last_name || ' ' || ch.first_name AS citizen_name
      FROM complaints p JOIN institutions i ON i.id = p.institution_id JOIN characters ch ON ch.id = p.character_id WHERE p.institution_id = ANY(${ms.map((m) => m.institution_id)}::uuid[]) AND p.status = 'SUBMITTED' ORDER BY p.created_at`.execute(this.db)).rows };
  }
  async decideComplaint(u: AuthUser, id: string, d: { characterId: string; accept: boolean; response: string }) {
    return this.k.tx(async (t) => {
      const p = await t.selectFrom('complaints').selectAll().where('public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!p) throw notFound('NOT_FOUND', 'Nincs ilyen beadvány.');
      const { c } = await this.k.ic(u, d.characterId, 'complaints.handle', { institutionId: p.institution_id }, t)
        .catch(() => this.k.ic(u, d.characterId, 'police.reports', { institutionId: p.institution_id }, t));
      if (p.character_id === c.id) throw forbidden('SELF_REVIEW', 'A saját beadványodat nem bírálhatod el.');
      if (p.status !== 'SUBMITTED') throw conflict('ALREADY_DECIDED', 'Már elbírálták.');
      await t.updateTable('complaints').set({ status: d.accept ? 'ACCEPTED' : 'REJECTED', response: d.response.slice(0, 2000), decided_by_character_id: c.id, decided_at: new Date() }).where('id', '=', p.id).execute();
      if (p.kind === 'APPEAL' && p.target_type === 'FINE') {
        const f = await t.selectFrom('fines').selectAll().where('public_id', '=', p.target_id).forUpdate().executeTakeFirst();
        if (f && f.status === 'APPEALED') {
          await t.updateTable('fines').set({ status: d.accept ? 'CANCELLED' : 'UNPAID' }).where('id', '=', f.id).execute();
          if (d.accept) await t.deleteFrom('license_points').where('fine_id', '=', f.id).execute();
        }
      }
      await this.k.audit.log('gov.complaint.decide', { actor: u.id, targetType: 'complaint', targetId: p.public_id, data: { accept: d.accept, byCharacter: c.id } }, t);
      return { ok: true };
    });
  }

  // ---------- bírságok ----------
  async myFines(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const r = await sql<any>`SELECT f.public_id, f.amount::text, f.late_fee::text, f.status, f.reason, f.offense_at, f.due_at, f.paid_at, f.license_points, l.code AS law, l.title AS law_title, l.version AS law_version, i.short_name AS institution,
        o.last_name || ' ' || o.first_name AS officer, v.plate FROM fines f JOIN laws l ON l.id = f.law_id JOIN institutions i ON i.id = f.institution_id LEFT JOIN characters o ON o.id = f.officer_character_id
        LEFT JOIN vehicles v ON v.id = f.vehicle_id WHERE f.character_id = ${c.id} ORDER BY (f.status IN ('UNPAID','OVERDUE')) DESC, f.created_at DESC`.execute(this.db);
    return { items: r.rows };
  }
  /** Bírság befizetése az NFt-főkönyvön: karakter → Államkincstár. Egy bírság legfeljebb egyszer fizethető ki (sorzár + állapot + egyedi kulcs). */
  async payFine(u: AuthUser, id: string, d: { characterId: string; payFrom?: 'CASH' | 'CHECKING' }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const f = await t.selectFrom('fines').selectAll().where('public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!f || f.character_id !== c.id) throw notFound('FINE_NOT_FOUND', 'Nincs ilyen saját bírságod.');
      if (f.status === 'PAID') return { ok: true, replayed: true };
      if (f.status !== 'UNPAID' && f.status !== 'OVERDUE') throw conflict('BAD_STATE', f.status === 'APPEALED' ? 'A bírság ellen fellebbezés van folyamatban.' : 'A bírság nem fizethető be.');
      const tre = await this.k.sys('TREASURY', t);
      const from = await this.k.payAccount(t, c.id, d.payFrom || 'CHECKING');
      const total = BigInt(f.amount) + BigInt(f.late_fee || 0);
      const e = await this.k.post({ idempotencyKey: `fine-pay:${f.id}`, type: 'FINE', reason: `Bírság befizetése – ${f.public_id}`, actorUserId: u.id, actorCharacterId: c.id, metadata: { fine: f.public_id, lateFee: String(f.late_fee || 0) },
        lines: [{ accountId: from, amount: -total }, { accountId: tre.id, amount: total }] }, t);
      await t.updateTable('fines').set({ status: 'PAID', paid_at: new Date(), paid_entry_id: e.id }).where('id', '=', f.id).execute();
      await t.updateTable('enforcements').set({ status: 'COMPLETED', entry_id: e.id, updated_at: new Date() }).where('fine_id', '=', f.id).where('status', 'in', ['PENDING', 'IN_PROGRESS']).execute();
      return { ok: true, replayed: false, entryId: e.id, amount: total.toString(), lateFee: String(f.late_fee || 0) };
    });
  }

  // ---------- adó ----------
  async taxOverview(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const decl = await sql<any>`SELECT public_id, period, gross_wage::text, tax_withheld::text, other_income::text, tax_due::text, status, created_at FROM tax_declarations WHERE character_id = ${c.id} ORDER BY period DESC`.execute(this.db);
    const debts = await sql<any>`SELECT public_id, kind, period, amount::text, status, created_at FROM tax_debts WHERE character_id = ${c.id} ORDER BY (status = 'OPEN') DESC, created_at DESC`.execute(this.db);
    const year = String(new Date().getFullYear());
    const wage = (await sql<any>`SELECT COALESCE(SUM(gross),0)::text AS g, COALESCE(SUM(income_tax),0)::text AS t FROM payslips WHERE character_id = ${c.id} AND to_char(created_at, 'YYYY') = ${year}`.execute(this.db)).rows[0];
    return { declarations: decl.rows, debts: debts.rows, currentYear: { period: year, grossWage: wage.g, taxWithheld: wage.t }, incomeTaxBps: await this.k.int('income_tax_bps') };
  }
  /** Adóbevallás: a bérjövedelem és a levont SZJA a bérjegyzékekből jön (nem módosítható); az egyéb jövedelem után fizetendő adó adótartozásként jelenik meg. */
  async declare(u: AuthUser, d: { characterId: string; period: string; otherIncome: string }) {
    const c = await this.k.myChar(u, d.characterId);
    if (!/^\d{4}$/.test(d.period) || +d.period > new Date().getFullYear()) throw bad('BAD_PERIOD', 'Érvénytelen adóév.');
    return this.k.tx(async (t) => {
      const w = (await sql<any>`SELECT COALESCE(SUM(gross),0)::text AS g, COALESCE(SUM(income_tax),0)::text AS t FROM payslips WHERE character_id = ${c.id} AND to_char(created_at, 'YYYY') = ${d.period}`.execute(t)).rows[0];
      const other = BigInt(d.otherIncome); const bps = BigInt(await this.k.int('income_tax_bps'));
      const due = (other * bps) / 10000n;
      const pid = await this.k.nextId(t, 'BEV');
      try { await t.insertInto('tax_declarations').values({ public_id: pid, character_id: c.id, period: d.period, gross_wage: w.g, tax_withheld: w.t, other_income: other.toString(), tax_due: due.toString(), status: 'ASSESSED' }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_DECLARED', 'Erre az adóévre már beadtál bevallást.'); throw e; }
      let debt: string | null = null;
      if (due > 0n) { debt = await this.k.nextId(t, 'ADO'); await t.insertInto('tax_debts').values({ public_id: debt, character_id: c.id, kind: 'SZJA_BEVALLAS', period: d.period, amount: due.toString(), ref_key: `decl:${c.id}:${d.period}` }).execute(); }
      return { ok: true, publicId: pid, grossWage: w.g, taxWithheld: w.t, taxDue: due.toString(), debt };
    });
  }
  async payTaxDebt(u: AuthUser, id: string, d: { characterId: string; payFrom?: 'CASH' | 'CHECKING' }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const x = await t.selectFrom('tax_debts').selectAll().where('public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!x || x.character_id !== c.id) throw notFound('NOT_FOUND', 'Nincs ilyen adótartozásod.');
      if (x.status === 'PAID') return { ok: true, replayed: true };
      if (x.status !== 'OPEN') throw conflict('BAD_STATE', 'Ez a tartozás nem fizethető.');
      const tax = await this.k.sys('TAX_REVENUE', t);
      const e = await this.k.post({ idempotencyKey: `taxdebt-pay:${x.id}`, type: 'TAX_PAYMENT', reason: `Adótartozás befizetése – ${x.public_id} (${x.kind} ${x.period})`, actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: await this.k.payAccount(t, c.id, d.payFrom || 'CHECKING'), amount: -BigInt(x.amount) }, { accountId: tax.id, amount: BigInt(x.amount) }] }, t);
      await t.updateTable('tax_debts').set({ status: 'PAID', paid_entry_id: e.id }).where('id', '=', x.id).execute();
      return { ok: true, entryId: e.id };
    });
  }

  // ---------- nyilvántartások ----------
  /** Ingatlan-nyilvántartás: a saját ingatlanok tulajdoni lapja (tulajdonosváltások). Más ingatlannál csak a nyilvános adatok. */
  async propertyRegistry(u: AuthUser, cid: string, propertyId?: string) {
    const c = await this.k.myChar(u, cid);
    if (propertyId) {
      const p = (await sql<any>`SELECT p.id, p.public_id, p.kind, p.size_m2, p.rooms, p.owner_character_id, l.address, l.district FROM properties p JOIN map_locations l ON l.id = p.location_id WHERE p.public_id = ${propertyId.toUpperCase()}`.execute(this.db)).rows[0];
      if (!p) throw notFound('PROPERTY_NOT_FOUND', 'Nincs ilyen ingatlan.');
      const own = p.owner_character_id === c.id;
      const hist = own ? (await sql<any>`SELECT h.kind, h.price::text, h.created_at, f.public_id AS from_id, t.public_id AS to_id FROM ownership_history h LEFT JOIN characters f ON f.id = h.from_character_id LEFT JOIN characters t ON t.id = h.to_character_id
        WHERE h.asset_type = 'PROPERTY' AND h.asset_id = ${p.id} ORDER BY h.created_at`.execute(this.db)).rows : null;
      return { property: { id: p.public_id, kind: p.kind, sizeM2: p.size_m2, rooms: p.rooms, address: p.address, district: p.district, ownership: p.owner_character_id ? (own ? 'SAJÁT' : 'MAGÁNTULAJDON') : 'ÁLLAMI' }, history: hist };
    }
    const r = await sql<any>`SELECT p.public_id, p.kind, p.size_m2, p.rooms, l.address, l.district, (SELECT MIN(created_at) FROM ownership_history h WHERE h.asset_id = p.id AND h.to_character_id = ${c.id}) AS acquired
      FROM properties p JOIN map_locations l ON l.id = p.location_id WHERE p.owner_character_id = ${c.id} ORDER BY p.public_id`.execute(this.db);
    return { items: r.rows };
  }
  /** Gépjármű-nyilvántartás: a saját járművek forgalmi, műszaki, biztosítás és parkolási adatai. */
  async myVehicles(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const r = await sql<any>`SELECT v.id, v.plate, v.registration_no, v.vin, v.status, v.registration_status, v.inspection_valid_until, v.insured_until, m.make || ' ' || m.model AS model,
        (SELECT public_id FROM documents d WHERE d.vehicle_id = v.id AND d.type_code = 'FORGALMI' AND d.status = 'VALID' LIMIT 1) AS forgalmi,
        (SELECT public_id || ' (' || zone || ')' FROM parking_permits p WHERE p.vehicle_id = v.id AND p.status = 'VALID' AND p.valid_until > now() LIMIT 1) AS parking,
        (SELECT public_id FROM vehicle_transfers x WHERE x.vehicle_id = v.id AND x.status = 'PENDING' LIMIT 1) AS pending_transfer
      FROM vehicles v JOIN vehicle_models m ON m.code = v.model_code WHERE v.owner_character_id = ${c.id} AND v.status <> 'SCRAPPED' ORDER BY v.created_at`.execute(this.db);
    const incoming = await sql<any>`SELECT x.public_id, v.plate, m.make || ' ' || m.model AS model, f.public_id AS from_id, f.last_name || ' ' || f.first_name AS from_name, x.created_at
      FROM vehicle_transfers x JOIN vehicles v ON v.id = x.vehicle_id JOIN vehicle_models m ON m.code = v.model_code JOIN characters f ON f.id = x.from_character_id WHERE x.to_character_id = ${c.id} AND x.status = 'PENDING'`.execute(this.db);
    return { items: r.rows, incomingTransfers: incoming.rows, transferFee: String(await this.k.int('vehicle_transfer_fee')), inspectionFee: String(await this.k.int('inspection_fee')) };
  }
  /** Gépjármű-átírás: az eladó kezdeményezi, a vevő elfogadja és fizeti az illetéket; az új tulajdonos új forgalmi engedélyt kap. */
  async transferStart(u: AuthUser, d: { characterId: string; vehicleId: string; to: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const to = await this.k.icChar(d.to);
    if (to.id === c.id) throw bad('SELF', 'Saját magadra nem írhatod át.');
    return this.k.tx(async (t) => {
      const v = await t.selectFrom('vehicles').select(['id', 'owner_character_id', 'status', 'plate']).where('id', '=', d.vehicleId).forUpdate().executeTakeFirst();
      if (!v || v.owner_character_id !== c.id) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen járműved.');
      if (v.status !== 'ACTIVE') throw bad('VEHICLE_INACTIVE', 'Lefoglalt jármű nem írható át.');
      if (await t.selectFrom('market_listings').select('id').where('asset_type', '=', 'VEHICLE').where('asset_id', '=', v.id).where('status', '=', 'ACTIVE').executeTakeFirst()) throw conflict('LISTED', 'A jármű meg van hirdetve – előbb vond vissza.');
      if (await t.selectFrom('bolos').select('id').where('vehicle_id', '=', v.id).where('status', '=', 'ACTIVE').executeTakeFirst()) throw conflict('BOLO', 'A jármű körözés alatt áll – átírás nem lehetséges.');
      const pid = await this.k.nextId(t, 'ATI');
      try { await t.insertInto('vehicle_transfers').values({ public_id: pid, vehicle_id: v.id, from_character_id: c.id, to_character_id: to.id }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('PENDING', 'Erre a járműre már van folyamatban átírás.'); throw e; }
      return { ok: true, publicId: pid };
    });
  }
  async transferDecide(u: AuthUser, id: string, d: { characterId: string; accept: boolean; payFrom?: 'CASH' | 'CHECKING' }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const x = await t.selectFrom('vehicle_transfers').selectAll().where('public_id', '=', id.toUpperCase()).forUpdate().executeTakeFirst();
      if (!x || x.status !== 'PENDING') throw notFound('NOT_FOUND', 'Nincs ilyen függő átírás.');
      if (x.from_character_id === c.id && !d.accept) { await t.updateTable('vehicle_transfers').set({ status: 'CANCELLED', decided_at: new Date() }).where('id', '=', x.id).execute(); return { ok: true, status: 'CANCELLED' }; }
      if (x.to_character_id !== c.id) throw forbidden('NOT_RECIPIENT', 'Nem neked szól az átírás.');
      if (!d.accept) { await t.updateTable('vehicle_transfers').set({ status: 'REJECTED', decided_at: new Date() }).where('id', '=', x.id).execute(); return { ok: true, status: 'REJECTED' }; }
      const v = await t.selectFrom('vehicles').select(['id', 'owner_character_id', 'plate', 'status']).where('id', '=', x.vehicle_id).forUpdate().executeTakeFirst();
      if (!v || v.owner_character_id !== x.from_character_id || v.status !== 'ACTIVE') throw conflict('CHANGED', 'A jármű állapota időközben megváltozott.');
      const inst = await this.k.instByType('TRANSPORT', t);
      const fee = BigInt(await this.k.int('vehicle_transfer_fee'));
      let feeEntry: string | null = null;
      if (fee > 0n) feeEntry = (await this.k.post({ idempotencyKey: `veh-transfer:${x.id}`, type: 'GOV_FEE', reason: `Gépjármű-átírási illeték – ${v.plate} (${x.public_id})`, actorUserId: u.id, actorCharacterId: c.id,
        lines: [{ accountId: await this.k.payAccount(t, c.id, d.payFrom || 'CHECKING'), amount: -fee }, { accountId: inst.account_id, amount: fee }] }, t)).id;
      await t.updateTable('vehicles').set({ owner_character_id: c.id, garage_property_id: null, version: sql`version + 1` }).where('id', '=', v.id).execute();
      await this.k.assets.ownership(t, { assetType: 'VEHICLE', assetId: v.id, from: x.from_character_id, to: c.id, kind: 'REGISTRY_TRANSFER' as any, entryId: feeEntry, actor: u.id, note: `Átírás ${x.public_id}` });
      const old = await t.selectFrom('documents').select(['id']).where('vehicle_id', '=', v.id).where('type_code', '=', 'FORGALMI').where('status', 'in', ['VALID', 'SUSPENDED']).executeTakeFirst();
      if (old) { await t.updateTable('documents').set({ status: 'REPLACED' }).where('id', '=', old.id).execute(); await t.insertInto('document_events').values({ document_id: old.id, status: 'REPLACED', note: `Tulajdonosváltás (${x.public_id})` }).execute(); }
      const doc = await this.issue(t, { typeCode: 'FORGALMI', charId: c.id, inst, byChar: null, appId: null, vehicleId: v.id });
      await t.updateTable('vehicle_transfers').set({ status: 'COMPLETED', fee_entry_id: feeEntry, decided_at: new Date() }).where('id', '=', x.id).execute();
      return { ok: true, status: 'COMPLETED', document: doc.publicId };
    });
  }
}
