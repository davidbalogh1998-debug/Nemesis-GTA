import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { WfCore, Src, bad, conflict, forbidden, notFound } from './wf.core';
import { JobEngine } from './engine.service';
import { DispatchService } from '../state/dispatch.service';
import { AuthUser } from '../common/auth.decorators';

const FIRE_KINDS = ['LAKASTUZ', 'JARMUTUZ', 'IPARI_TUZ', 'MUSZAKI_MENTES', 'VIZI_MENTES', 'EGYEB'];
const TREATMENTS = ['ELSOSEGELY', 'SEBELLATAS', 'RAGASZTAS', 'SINELES', 'OXIGEN', 'ujraELESZTES', 'FAJDALOMCSILLAPITAS', 'MEGFIGYELES'].map((x) => x.toUpperCase());

/**
 * NEMESIS PUBLIC SERVICES – mentőszolgálat és tűzoltóság a meglévő 4.0 diszpécserrendszeren. Fiktív, egyszerűsített mechanika:
 * betegellátás, -szállítás, kórházi átadás, tűzeset, mentés, jelentés. A fizikai helyszíni jelenlétet (kiérkezés, átadás,
 * oltás) a játékadapter igazolja; webről csak az adminisztratív lépések végezhetők.
 */
@Injectable()
export class PublicSvcService {
  constructor(private c: WfCore, private e: JobEngine, private dispatch: DispatchService) {
    e.hooks.MENTOS = (t, task, to, src, data) => this.emsHook(t, task, to, src, data);
    e.hooks.TUZOLTO = (t, task, to, src, data) => this.fireHook(t, task, to, src, data);
  }
  get db() { return this.c.db; }
  private ev(t: any, callId: string, kind: string, text: string, actor: string | null) { return t.insertInto('dispatch_events').values({ call_id: callId, kind, text: text.slice(0, 1000), actor_character_id: actor }).execute(); }
  private psEvent(t: any, ref: string, kind: string, text: string, actor: string | null, source: string) { return t.insertInto('public_service_events').values({ ref, kind, text: text.slice(0, 1000), actor_character_id: actor, source }).execute(); }
  private async call(t: any, ref: string, service: 'EMS' | 'FIRE') {
    const dc = await t.selectFrom('dispatch_calls').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
    if (!dc || dc.service !== service) throw notFound('CALL_NOT_FOUND', 'Nincs ilyen diszpécseresemény ennél a szolgálatnál.');
    if (['CLOSED', 'CANCELLED'].includes(dc.status)) throw conflict('CALL_CLOSED', 'Az esemény már lezárult.');
    return dc;
  }
  private async unitOf(t: any, charId: string) {
    return (await t.selectFrom('duty_sessions').select('unit_id').where('character_id', '=', charId).where('ended_at', 'is', null).executeTakeFirst())?.unit_id || null;
  }
  private async closeCall(t: any, dc: any, outcome: string, actor: string | null) {
    await t.updateTable('dispatch_calls').set({ status: 'CLOSED', closed_at: new Date(), outcome: outcome.slice(0, 500) }).where('id', '=', dc.id).where('status', 'not in', ['CLOSED', 'CANCELLED']).execute();
    const units = await t.selectFrom('dispatch_assignments').select('unit_id').where('call_id', '=', dc.id).where('released_at', 'is', null).execute();
    await t.updateTable('dispatch_assignments').set({ released_at: new Date() }).where('call_id', '=', dc.id).where('released_at', 'is', null).execute();
    for (const x of units) await t.updateTable('dispatch_units').set({ status: 'AVAILABLE' }).where('id', '=', x.unit_id).where('status', '<>', 'OFFLINE').execute();
    await this.ev(t, dc.id, 'CLOSED', outcome, actor);
  }

  // =================== MENTŐSZOLGÁLAT ===================
  async emsBoard(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid); const p = await this.c.prof('MENTOS'); await this.c.gate(p, 'a mentős eseménylista');
    await this.c.requireContract(ch.id, p);
    return { calls: (await sql<any>`SELECT d.public_id, d.priority, d.description, d.address, d.status, d.created_at, (SELECT x.public_id FROM ems_transports x WHERE x.call_id = d.id AND x.status <> 'CANCELLED' LIMIT 1) AS transport
        FROM dispatch_calls d WHERE d.service = 'EMS' AND d.status NOT IN ('CLOSED','CANCELLED') ORDER BY d.priority, d.created_at LIMIT 50`.execute(this.db)).rows,
      transports: (await sql<any>`SELECT x.public_id, x.status, x.hospital, x.treatments, x.created_at, d.public_id AS call FROM ems_transports x LEFT JOIN dispatch_calls d ON d.id = x.call_id
        WHERE x.status NOT IN ('HANDED_OVER','CANCELLED') ORDER BY x.created_at DESC LIMIT 50`.execute(this.db)).rows };
  }
  /** esetvállalás: a mentős a szolgálati (MENTOK) szerződésével, jelenléttel igazolt műszakban veszi fel a hívást */
  async emsAccept(u: AuthUser, d: { characterId: string; call: string }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('MENTOS'); await this.c.gate(p, 'a betegellátás');
    return this.c.tx(async (t) => {
      const dc = await this.call(t, d.call, 'EMS');
      if (dc.caller_character_id === ch.id) throw forbidden('SELF_DEAL', 'Saját hívásodat nem láthatod el.');
      if (await t.selectFrom('ems_transports').select('id').where('call_id', '=', dc.id).where('status', '<>', 'CANCELLED').executeTakeFirst()) throw conflict('ALREADY_TAKEN', 'Ezt az esetet már ellátja egy egység.');
      const ct = await this.e.eligible(t, ch.id, p, { institution_id: null });
      const unit = await this.unitOf(t, ch.id);
      const task = await this.e.create(t, { prof: 'MENTOS', kind: 'BETEGSZALLITAS', institutionId: ct.institution_id, businessId: ct.business_id, contractId: ct.id, assignee: ch.id, orderRef: `HIV:${dc.public_id}`, payload: { call: dc.public_id }, key: `ems:${dc.id}` });
      const x = await t.insertInto('ems_transports').values({ public_id: await this.c.nextId('MENT', t), call_id: dc.id, unit_id: unit, patient_character_id: dc.caller_character_id, npc_patient: dc.caller_character_id ? null : 'NPC beteg (szimulált)',
        status: 'DISPATCHED', treatments: JSON.stringify([]), lead_character_id: ch.id, task_id: task.id }).returning('public_id').executeTakeFirstOrThrow();
      await t.updateTable('dispatch_calls').set({ status: 'EN_ROUTE', assigned_at: dc.assigned_at || new Date() }).where('id', '=', dc.id).execute();
      await this.ev(t, dc.id, 'STATUS', `Mentőegység vonul (${x.public_id})`, ch.id);
      return { ok: true, transport: x.public_id, task: task.public_id };
    });
  }
  private async transport(t: any, ref: string, charId: string) {
    const x = await t.selectFrom('ems_transports').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst();
    if (!x) throw notFound('TRANSPORT_NOT_FOUND', 'Nincs ilyen betegszállítás.');
    if (x.lead_character_id !== charId) throw forbidden('NOT_LEAD', 'Csak az esetet vezető mentős rögzíthet.');
    return x;
  }
  /** kezelési esemény (helyszínen vagy szállítás közben) – az első kezelés az ON_SCENE → TREATING lépés */
  async emsTreat(u: AuthUser, ref: string, d: { characterId: string; treatment: string; note?: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const x = await this.transport(t, ref, ch.id); const tr = String(d.treatment).toUpperCase();
      if (!TREATMENTS.includes(tr)) throw bad('BAD_TREATMENT', `Kezelés: ${TREATMENTS.join(', ')}.`);
      if (!['ON_SCENE', 'TREATING', 'TRANSPORTING'].includes(x.status)) throw conflict('NOT_ON_SCENE', 'Kezelés csak a helyszínre érkezés után rögzíthető.');
      const list = [...(x.treatments as any[] || []), { kind: tr, note: d.note ? String(d.note).slice(0, 200) : null, at: new Date().toISOString(), by: ch.public_id }];
      if (list.length > 30) throw conflict('TOO_MANY', 'Túl sok kezelési bejegyzés.');
      await t.updateTable('ems_transports').set({ treatments: JSON.stringify(list) }).where('id', '=', x.id).execute();
      if (x.status === 'ON_SCENE') { const task = await this.e.load(t, x.task_id); await this.e.advance(t, task, 'TREATING', 'WEB', ch.id, { treatment: tr }); }
      await this.psEvent(t, `MENT:${x.public_id}`, 'EMS_TREATMENT', `${tr}${d.note ? ' – ' + d.note : ''}`, ch.id, 'WEB');
      return { ok: true, treatments: list.length };
    });
  }
  async emsTransport(u: AuthUser, ref: string, d: { characterId: string; hospital: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const x = await this.transport(t, ref, ch.id); if (x.status !== 'TREATING') throw conflict('BAD_STATUS', 'Szállítás csak ellátás után indítható.');
      await t.updateTable('ems_transports').set({ hospital: String(d.hospital || 'Nemesis Központi Kórház').slice(0, 80) }).where('id', '=', x.id).execute();
      const task = await this.e.load(t, x.task_id); await this.e.advance(t, task, 'TRANSPORTING', 'WEB', ch.id, { hospital: d.hospital });
      return { ok: true };
    });
  }
  private async emsHook(t: any, task: any, to: string, _src: Src, data: any) {
    const x = await t.selectFrom('ems_transports').selectAll().where('task_id', '=', task.id).forUpdate().executeTakeFirst(); if (!x) return;
    const dc = x.call_id ? await t.selectFrom('dispatch_calls').selectAll().where('id', '=', x.call_id).executeTakeFirst() : null;
    if (['ON_SCENE', 'TREATING', 'TRANSPORTING'].includes(to)) await t.updateTable('ems_transports').set({ status: to }).where('id', '=', x.id).execute();
    if (to === 'ON_SCENE' && dc) { await t.updateTable('dispatch_calls').set({ status: 'ON_SCENE', on_scene_at: dc.on_scene_at || new Date() }).where('id', '=', dc.id).execute(); await this.ev(t, dc.id, 'STATUS', 'Mentőegység a helyszínen', task.assignee_character_id); }
    if (to === 'HANDED_OVER') {
      if (!(x.treatments as any[] || []).length) throw conflict('NO_TREATMENT', 'Kórházi átadás csak rögzített ellátás után lehetséges.');
      await t.updateTable('ems_transports').set({ status: 'HANDED_OVER', handed_over_at: new Date(), hospital: data?.hospital ? String(data.hospital).slice(0, 80) : x.hospital }).where('id', '=', x.id).execute();
      if (dc) await this.closeCall(t, dc, `Beteg átadva: ${x.hospital || 'kórház'} (${x.public_id})`, task.assignee_character_id);
    }
    if (to === 'CANCELLED' || to === 'FAILED') await t.updateTable('ems_transports').set({ status: 'CANCELLED' }).where('id', '=', x.id).execute();
  }
  async emsReport(u: AuthUser, ref: string, d: { characterId: string; text: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const x = await this.transport(t, ref, ch.id); const text = String(d.text || '').trim(); this.c.assert(text.length >= 10, 'BAD_TEXT', 'A jelentés legalább 10 karakter.');
      await this.psEvent(t, `MENT:${x.public_id}`, 'EMS_REPORT', text, ch.id, 'WEB'); return { ok: true };
    });
  }

  // =================== TŰZOLTÓSÁG ===================
  async fireBoard(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid); const p = await this.c.prof('TUZOLTO'); await this.c.gate(p, 'a tűzoltó eseménylista');
    await this.c.requireContract(ch.id, p);
    return { calls: (await sql<any>`SELECT d.public_id, d.priority, d.description, d.address, d.status, d.created_at, (SELECT f.public_id FROM fire_incidents f WHERE f.call_id = d.id LIMIT 1) AS incident
        FROM dispatch_calls d WHERE d.service = 'FIRE' AND d.status NOT IN ('CLOSED','CANCELLED') ORDER BY d.priority, d.created_at LIMIT 50`.execute(this.db)).rows,
      incidents: (await sql<any>`SELECT f.public_id, f.kind, f.severity, f.status, f.rescued, f.equipment_used, f.created_at, (SELECT c.public_id FROM characters c WHERE c.id = f.commander_character_id) AS commander
        FROM fire_incidents f WHERE f.status <> 'CLOSED' ORDER BY f.created_at DESC LIMIT 50`.execute(this.db)).rows };
  }
  /** riasztás vállalása: az első tűzoltó a műveletirányító; a többiek csatlakoznak (mindenkinek saját, adapterrel igazolt feladata) */
  async fireRespond(u: AuthUser, d: { characterId: string; call: string; kind?: string; severity?: number }) {
    const ch = await this.c.myChar(u, d.characterId); const p = await this.c.prof('TUZOLTO'); await this.c.gate(p, 'a tűzoltás');
    return this.c.tx(async (t) => {
      const dc = await this.call(t, d.call, 'FIRE');
      const ct = await this.e.eligible(t, ch.id, p, { institution_id: null });
      let f = await t.selectFrom('fire_incidents').selectAll().where('call_id', '=', dc.id).forUpdate().executeTakeFirst();
      if (!f) {
        const kind = String(d.kind || 'EGYEB').toUpperCase(); if (!FIRE_KINDS.includes(kind)) throw bad('BAD_KIND', `Eseménytípus: ${FIRE_KINDS.join(', ')}.`);
        const sev = Math.max(1, Math.min(5, Math.round(Number(d.severity || 2))));
        f = await t.insertInto('fire_incidents').values({ public_id: await this.c.nextId('TUZ', t), call_id: dc.id, kind, severity: sev, status: 'EN_ROUTE', units: [], rescued: 0, equipment_used: [], commander_character_id: ch.id }).returningAll().executeTakeFirstOrThrow();
        await t.updateTable('dispatch_calls').set({ status: 'EN_ROUTE', assigned_at: dc.assigned_at || new Date() }).where('id', '=', dc.id).execute();
        await this.ev(t, dc.id, 'STATUS', `Tűzoltóegység vonul (${f.public_id})`, ch.id);
      } else if (await t.selectFrom('wf_tasks').select('id').where('order_ref', '=', `TUZ:${f.public_id}`).where('assignee_character_id', '=', ch.id).executeTakeFirst()) throw conflict('ALREADY_JOINED', 'Már részt veszel ebben a beavatkozásban.');
      const unit = await this.unitOf(t, ch.id);
      if (unit) await t.updateTable('fire_incidents').set({ units: sql`array_append(units, ${unit}::uuid)` }).where('id', '=', f.id).where(sql`NOT (${unit}::uuid = ANY(units))` as any).execute();
      const task = await this.e.create(t, { prof: 'TUZOLTO', kind: 'TUZOLTAS', institutionId: ct.institution_id, businessId: ct.business_id, contractId: ct.id, assignee: ch.id, orderRef: `TUZ:${f.public_id}`, payload: { incident: f.public_id }, key: `fire:${f.id}:${ch.id}` });
      if (f.commander_character_id === ch.id && !f.task_id) await t.updateTable('fire_incidents').set({ task_id: task.id }).where('id', '=', f.id).execute();
      return { ok: true, incident: f.public_id, task: task.public_id, commander: f.commander_character_id === ch.id };
    });
  }
  private async incident(t: any, ref: string) {
    const f = await t.selectFrom('fire_incidents').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst(); if (!f) throw notFound('INCIDENT_NOT_FOUND', 'Nincs ilyen tűzeset.'); return f;
  }
  private async participant(t: any, f: any, charId: string) {
    const x = await t.selectFrom('wf_tasks').select(['id', 'state']).where('order_ref', '=', `TUZ:${f.public_id}`).where('assignee_character_id', '=', charId).executeTakeFirst();
    if (!x) throw forbidden('NOT_PARTICIPANT', 'Nem veszel részt ebben a beavatkozásban.'); return x;
  }
  /** mentés a helyszínen (a súlyosságtól függő plafonnal) és felhasznált felszerelés – csak a karakternél lévő eszköz */
  async fireRescue(u: AuthUser, ref: string, d: { characterId: string; people: number }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const f = await this.incident(t, ref); const me = await this.participant(t, f, ch.id);
      if (!['ON_SCENE', 'CONTAINED'].includes(me.state)) throw conflict('NOT_ON_SCENE', 'Mentés csak a helyszínen (adapter-igazolt kiérkezés után) rögzíthető.');
      const n = Math.max(1, Math.min(10, Math.round(Number(d.people || 1)))); const cap = f.severity * 3;
      if (f.rescued + n > cap) throw conflict('RESCUE_CAP', `Ennél az eseménynél legfeljebb ${cap} mentett személy rögzíthető.`);
      await t.updateTable('fire_incidents').set({ rescued: f.rescued + n }).where('id', '=', f.id).execute();
      await this.psEvent(t, `TUZ:${f.public_id}`, 'FIRE_RESCUE', `${n} személy kimentve`, ch.id, 'WEB');
      return { ok: true, rescued: f.rescued + n };
    });
  }
  async fireEquipment(u: AuthUser, ref: string, d: { characterId: string; item: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const f = await this.incident(t, ref); await this.participant(t, f, ch.id); const item = String(d.item).toUpperCase();
      const has = await t.selectFrom('item_instances as i').innerJoin('containers as c', 'c.id', 'i.container_id').select('i.id').where('c.kind', '=', 'CHARACTER').where('c.ref_id', '=', ch.id).where('i.item_code', '=', item).executeTakeFirst();
      if (!has) throw forbidden('NO_EQUIPMENT', 'Ez a felszerelés nincs nálad (szolgálati kiadás: Munkahelyem → Felszerelés).');
      if (!(f.equipment_used || []).includes(item)) await t.updateTable('fire_incidents').set({ equipment_used: sql`array_append(equipment_used, ${item})` }).where('id', '=', f.id).execute();
      return { ok: true };
    });
  }
  private async fireHook(t: any, task: any, to: string, _src: Src, _data: any) {
    const f = await t.selectFrom('fire_incidents').selectAll().where('public_id', '=', (task.payload || {}).incident).forUpdate().executeTakeFirst(); if (!f) return;
    const order = ['ALARM', 'EN_ROUTE', 'ON_SCENE', 'CONTAINED', 'EXTINGUISHED', 'CLOSED'];
    if (['ON_SCENE', 'CONTAINED', 'EXTINGUISHED'].includes(to) && order.indexOf(to) > order.indexOf(f.status)) {   // az esemény állapota a legelőrehaladottabb egységé
      await t.updateTable('fire_incidents').set({ status: to }).where('id', '=', f.id).execute();
      if (to === 'ON_SCENE') { await t.updateTable('dispatch_calls').set({ status: 'ON_SCENE', on_scene_at: new Date() }).where('id', '=', f.call_id).where('on_scene_at', 'is', null).execute(); await this.ev(t, f.call_id, 'STATUS', 'Tűzoltóegység a helyszínen', task.assignee_character_id); }
    }
  }
  /** lezárás és szolgálati jelentés – csak a műveletirányító, csak eloltott (adapterrel igazolt) esemény */
  async fireClose(u: AuthUser, ref: string, d: { characterId: string; report: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const f = await this.incident(t, ref); if (f.commander_character_id !== ch.id) throw forbidden('NOT_COMMANDER', 'Csak a műveletirányító zárhatja le.');
      if (f.status !== 'EXTINGUISHED') throw conflict('NOT_OUT', 'Csak eloltott (adapterrel igazolt) esemény zárható le.');
      const report = String(d.report || '').trim(); this.c.assert(report.length >= 20, 'BAD_REPORT', 'A jelentés legalább 20 karakter.');
      await t.updateTable('fire_incidents').set({ status: 'CLOSED', report: report.slice(0, 4000), closed_at: new Date() }).where('id', '=', f.id).execute();
      const dc = await t.selectFrom('dispatch_calls').selectAll().where('id', '=', f.call_id).executeTakeFirst();
      if (dc) await this.closeCall(t, dc, `Tűzeset lezárva (${f.public_id}), mentett: ${f.rescued}`, ch.id);
      const open = await t.selectFrom('wf_tasks').selectAll().where('order_ref', '=', `TUZ:${f.public_id}`).where('state', 'in', ['EN_ROUTE', 'ON_SCENE', 'CONTAINED']).execute();
      for (const x of open) await this.e.fail(t, x, 'A beavatkozás lezárult, mielőtt az egység teljesített.', 'SYSTEM', ch.id, 'CANCELLED');
      return { ok: true };
    });
  }
  /** fiktív gyakorló riasztás (csak tesztkörnyezet / tulajdonos) – a 4.0 diszpécser szimulációs forrásával */
  async drill(u: AuthUser, d: { service: 'EMS' | 'FIRE'; description?: string }) {
    if (process.env.NODE_ENV === 'production') throw forbidden('TEST_ONLY', 'Gyakorló riasztás éles környezetben nem indítható.');
    this.c.assert(['EMS', 'FIRE'].includes(d.service), 'BAD_SERVICE', 'Szolgálat: EMS vagy FIRE.');
    const r = await this.dispatch.create(null, { service: d.service, description: `[GYAKORLAT] ${d.description || (d.service === 'FIRE' ? 'Lakástűz, füst a lépcsőházban' : 'Rosszullét az utcán')}`, x: 0, y: 0, source: 'SIMULATION', priority: 2 });
    await this.c.log('wf.drill', u.id, 'dispatch', r.publicId, { service: d.service });
    return r;
  }
}
