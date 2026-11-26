import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { LifeCore } from './life.core';
import { VitalsService } from './vitals.service';
import { SkillsService } from './skills.service';
import { HealthService } from '../state/health.service';
import { DispatchService } from '../state/dispatch.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

const KIND_HU: Record<string, string> = { WOUND: 'Seb', BLEEDING: 'Vérzés', FRACTURE: 'Csonttörés', BURN: 'Égési sérülés', CONCUSSION: 'Agyrázkódás', ILLNESS: 'Betegség', POISONING: 'Mérgezés' };
const PART_HU: Record<string, string> = { FEJ: 'fej', TORZS: 'törzs', BAL_KAR: 'bal kar', JOBB_KAR: 'jobb kar', BAL_LAB: 'bal láb', JOBB_LAB: 'jobb láb', BELSO: 'belső' };

/**
 * HEALTH 2.0 – a meglévő (4.0) egészségügyi rendszer bővítése a karakter fizikai állapotával.
 * Kizárólag FIKTÍV, játékbeli egészségügyi adat. A kezelések a meglévő mentőszolgálati jogosultságra (ems.treat, szolgálatban),
 * a meglévő orvosi dokumentációra (medical_events) és számlázásra épülnek; az eszméletvesztés automatikus EMS-bejelentést készít
 * a diszpécserközpontnak.
 * RP-halál szabályok:
 *  - DOWNED (eszméletlen, ellátásra vár) → ellátás (újraélesztés) vagy az időkorlát után kórházi felvétel. Vagyonvesztés NINCS.
 *  - Végleges karakterhalál: külön kérelem (indoklás, játékos hozzájárulása rögzítve) → MÁSIK vezető jóváhagyása → végrehajtás
 *    hagyatéki eljárással (végrendelet / törvényes öröklés). Semmi nem törlődik; minden lépés auditált.
 */
@Injectable()
export class Health2Service {
  constructor(private k: LifeCore, private vitals: VitalsService, private skills: SkillsService, private health: HealthService, private dispatch: DispatchService) {}
  private get db() { return this.k.db; }

  /** Sérülés rögzítése (Game Bridge / Mock Adapter / rendszer). Idempotens a (forrás, hivatkozás) párra. */
  async injure(o: { charId: string; kind: string; bodyPart?: string; severity: number; bleeding?: boolean; source: string; ref: string; x?: number; y?: number; address?: string; title?: string }) {
    if (!KIND_HU[o.kind]) throw bad('BAD_INJURY', `Sérüléstípus: ${Object.keys(KIND_HU).join(', ')}.`);
    const part = o.bodyPart && PART_HU[o.bodyPart] ? o.bodyPart : 'TORZS';
    const sev = Math.min(5, Math.max(1, Math.round(o.severity)));
    const res = await this.k.tx(async (t) => {
      const ex = await t.selectFrom('character_injuries').select(['public_id']).where('character_id', '=', o.charId).where('source', '=', o.source).where('source_ref', '=', o.ref).executeTakeFirst();
      if (ex) return { replayed: true, injury: ex.public_id, state: null as any };
      const pid = await this.k.nextId('SRL', t);
      const bleeding = !!o.bleeding || o.kind === 'BLEEDING';
      await t.insertInto('character_injuries').values({ public_id: pid, character_id: o.charId, kind: o.kind, body_part: part, severity: sev, bleeding, source: o.source, source_ref: o.ref }).execute();
      const dmg = sev * 8 + (o.kind === 'FRACTURE' ? 6 : 0) + (o.kind === 'BURN' ? sev * 3 : 0);
      const r = await this.vitals.apply(t, o.charId, { health: -dmg, stress: sev * 5, stamina: -sev * 10 }, 'INJURY', `${o.source}:${o.ref}`);
      let state = r.vitals.life_state;
      if (state === 'ALIVE' && o.kind === 'CONCUSSION' && sev >= 4) { await this.vitals.setState(t, o.charId, 'DOWNED'); state = 'DOWNED'; }
      return { replayed: false, injury: pid, state };
    });
    if (res.replayed) return res;
    // orvosi dokumentáció a meglévő rendszerben (fiktív)
    const c = await this.k.char(o.charId);
    const doc = await this.health.record(null, { patient: c.public_id, kind: 'INJURY', title: o.title || `${KIND_HU[o.kind]} – ${PART_HU[part]}`, description: `Súlyosság: ${sev}/5${o.bleeding ? ', vérzik' : ''}.`, severity: sev },
      { providerCharId: null, source: o.source === 'GAME_BRIDGE' ? 'GAME_BRIDGE' : 'MOCK_ADAPTER' }).catch(() => null);
    if (doc?.publicId) await this.db.updateTable('character_injuries').set({ medical_event_id: (await this.db.selectFrom('medical_events').select('id').where('public_id', '=', doc.publicId).executeTakeFirst())?.id || null }).where('public_id', '=', res.injury).execute();
    if (res.state === 'DOWNED') await this.onDowned(o.charId, { x: o.x, y: o.y, address: o.address, source: o.source });
    return res;
  }
  /** Eszméletvesztés: automatikus EMS-bejelentés a diszpécserközpontnak + értesítés a vészhelyzeti kapcsolattartóknak (IC). */
  async onDowned(charId: string, o: { x?: number; y?: number; address?: string; source: string }) {
    const c = await this.k.char(charId);
    const call = await this.dispatch.create(null, { service: 'EMS', description: `Eszméletlen személy (${c.fullName}) – automatikus jelzés`, x: Number(o.x ?? 0), y: Number(o.y ?? 0), address: o.address,
      source: o.source === 'GAME_BRIDGE' ? 'GAME_BRIDGE' : 'SIMULATION', callerId: charId, priority: 1 }).catch(() => null);
    const contacts = await this.db.selectFrom('ic_relationships').select(['a_character_id', 'b_character_id']).where('kind', '=', 'VESZHELYZETI').where('status', '=', 'ACTIVE')
      .where((eb: any) => eb.or([eb('a_character_id', '=', charId), eb('b_character_id', '=', charId)])).execute();
    for (const r of contacts) { const other = r.a_character_id === charId ? r.b_character_id : r.a_character_id; await this.k.notifyChar(other, { kind: 'IC_EMERGENCY', title: `Vészhelyzet: ${c.fullName} eszméletlen`, body: 'A mentőszolgálatot értesítettük.', link: '#kapcsolatok' }); }
    await this.k.emit('life.health', 'CHARACTER_DOWNED', { characterId: c.public_id, call: call?.publicId || null }, charId);
    return call;
  }

  /** Elsősegély (bárki, aki kötszerrel / elsősegélycsomaggal rendelkezik): vérzés elállítása, stabilizálás. */
  async firstAidTx(t: any, o: { providerId: string; patientId: string; userId: string; key: string }) {
    const prev = await t.selectFrom('vitals_events').select('id').where('character_id', '=', o.patientId).where('source', '=', 'FIRST_AID').where('ref', '=', o.key).executeTakeFirst();
    if (prev) return { replayed: true };
    await this.vitals.requireAlive(t, o.providerId);
    const kit = (await this.k.takeByCode(t, o.providerId, 'ELSOSEGELY', 1).catch(() => null)) ? 'ELSOSEGELY' : (await this.k.takeByCode(t, o.providerId, 'KOTSZER', 1).catch(() => null)) ? 'KOTSZER' : null;
    if (!kit) throw bad('NO_FIRST_AID_KIT', 'Elsősegélyhez kötszer vagy elsősegélycsomag kell.');
    await this.k.itemEvent(t, { key: `${o.key}:kit`, kind: 'CONSUME', code: kit, qty: 1, userId: o.userId, charId: o.providerId });
    const b = await t.updateTable('character_injuries').set({ bleeding: false, status: 'STABILIZED', treated_by_character_id: o.providerId })
      .where('character_id', '=', o.patientId).where('status', '=', 'ACTIVE').where((eb: any) => eb.or([eb('bleeding', '=', true), eb('severity', '<=', kit === 'ELSOSEGELY' ? 3 : 2)])).executeTakeFirst();
    const v = await this.vitals.apply(t, o.patientId, { health: kit === 'ELSOSEGELY' ? 8 : 3, stress: -5 }, 'FIRST_AID', o.key);
    let xp = 0;
    if (o.providerId !== o.patientId) xp = (await this.skills.grant(t, o.providerId, 'EGESZSEGUGY', 20, 'FIRST_AID', o.key, 'Elsősegély')).granted;
    return { replayed: false, kit, stabilized: Number(b.numUpdatedRows), patientState: v.vitals.life_state, skillXp: xp };
  }

  /** Kórházi / mentős kezelés: szolgálatban lévő, ems.treat jogú karakter. A meglévő orvosi dokumentáció és számlázás része. */
  async treat(u: AuthUser, d: { characterId: string; patient: string; revive?: boolean; title?: string; idempotencyKey: string }) {
    const { c, m } = await this.k.state.ic(u, d.characterId, 'ems.treat', { type: 'EMS', duty: true });
    const p = await this.k.activeChar(d.patient);
    if (p.id === c.id) throw bad('SELF_TREAT', 'Saját magadat nem kezelheted kórházi ellátásként.');
    const key = `treat:${c.id}:${d.idempotencyKey}`;
    const out = await this.k.tx(async (t) => {
      const prev = await t.selectFrom('vitals_events').select('id').where('character_id', '=', p.id).where('source', '=', 'TREATMENT').where('ref', '=', key).executeTakeFirst();
      if (prev) return { replayed: true } as any;
      const v = await this.vitals.settle(t, p.id);
      const injuries = await t.selectFrom('character_injuries').selectAll().where('character_id', '=', p.id).where('status', 'in', ['ACTIVE', 'STABILIZED']).forUpdate().execute();
      if (!injuries.length && v.life_state === 'ALIVE') throw bad('NOTHING_TO_TREAT', 'A páciensnek nincs kezelendő sérülése.');
      const fh = await this.k.int('life_fracture_heal_hours');
      let maxHeal = 0;
      for (const i of injuries) {
        const hours = i.kind === 'FRACTURE' ? fh : i.kind === 'BURN' ? i.severity * 4 : i.kind === 'CONCUSSION' ? 6 : ['ILLNESS', 'POISONING'].includes(i.kind) ? 12 : i.severity * 2;
        maxHeal = Math.max(maxHeal, i.kind === 'FRACTURE' || i.severity >= 4 ? hours : 0);
        await t.updateTable('character_injuries').set({ status: 'TREATED', bleeding: false, treated_at: new Date(), treated_by_character_id: c.id, heals_at: new Date(Date.now() + hours * 3600e3) }).where('id', '=', i.id).execute();
      }
      let revived = false;
      if (['DOWNED', 'UNCONSCIOUS'].includes(v.life_state)) {
        if (!d.revive) throw bad('REVIVE_REQUIRED', 'A páciens eszméletlen – újraélesztés / stabilizálás szükséges (revive).');
        await this.vitals.setState(t, p.id, 'ALIVE', { health: Math.max(25, v.health) }); revived = true;
      }
      await this.vitals.apply(t, p.id, { health: 20, stress: -10 }, 'TREATMENT', key);
      if (maxHeal > 0) await t.insertInto('incapacities').values({ character_id: p.id, reason: 'Sérülés miatti munkaképtelenség (orvosi igazolás)', ends_at: new Date(Date.now() + maxHeal * 3600e3), issued_by_character_id: c.id }).execute();
      const xp = await this.skills.grant(t, c.id, 'EGESZSEGUGY', revived ? 60 : 30 + injuries.length * 10, 'TREATMENT', key, revived ? 'Újraélesztés' : 'Kezelés');
      return { replayed: false, treated: injuries.length, revived, incapacityHours: maxHeal, skillXp: xp.granted };
    });
    if (out.replayed) return out;
    const doc = await this.health.record(u, { characterId: d.characterId, patient: p.public_id, kind: 'TREATMENT', title: d.title || (out.revived ? 'Újraélesztés és sürgősségi ellátás' : 'Sérülések ellátása'),
      description: `Ellátott sérülések: ${out.treated}.${out.incapacityHours ? ` Munkaképtelenség: ${out.incapacityHours} óra.` : ''}` }).catch((e: any) => ({ error: e?.response?.code || e.message }));
    await this.k.notifyChar(p.id, { kind: 'IC_TREATMENT', title: `Ellátást kaptál – ${(m as any).short_name || (m as any).inst_name || 'Mentőszolgálat'}`, body: out.incapacityHours ? `Munkaképtelen vagy ${out.incapacityHours} óráig.` : undefined, link: '#egeszseg' });
    return { ...out, medicalRecord: doc };
  }
  /** Rehabilitáció: kezelt sérülés gyógyulási idejét rövidíti (alkalmanként 25%, legfeljebb 3 alkalom). */
  async rehab(u: AuthUser, d: { characterId: string; patient: string; injuryId: string }) {
    const { c } = await this.k.state.ic(u, d.characterId, 'ems.treat', { type: 'EMS', duty: true });
    const p = await this.k.activeChar(d.patient);
    return this.k.tx(async (t) => {
      const i = await t.selectFrom('character_injuries').selectAll().where('public_id', '=', String(d.injuryId).toUpperCase()).where('character_id', '=', p.id).forUpdate().executeTakeFirst();
      if (!i || i.status !== 'TREATED' || !i.heals_at) throw notFound('INJURY_NOT_FOUND', 'Nincs ilyen kezelt, gyógyuló sérülés.');
      if (i.rehab_sessions >= 3) throw conflict('REHAB_LIMIT', 'Ehhez a sérüléshez már 3 rehabilitációs alkalom volt.');
      const left = new Date(i.heals_at).getTime() - Date.now();
      await t.updateTable('character_injuries').set({ heals_at: new Date(Date.now() + Math.max(0, left * 0.75)), rehab_sessions: i.rehab_sessions + 1 }).where('id', '=', i.id).execute();
      const xp = await this.skills.grant(t, c.id, 'EGESZSEGUGY', 15, 'REHAB', `${i.id}:${i.rehab_sessions + 1}`, 'Rehabilitáció');
      return { ok: true, sessions: i.rehab_sessions + 1, skillXp: xp.granted };
    });
  }
  async incapacitated(charId: string) {
    return !!(await this.db.selectFrom('incapacities').select('id').where('character_id', '=', charId).where('revoked_at', 'is', null).where('ends_at', '>', new Date()).executeTakeFirst());
  }

  /** Ütemezett: gyógyulás befejezése, ellátatlan eszméletlen karakter kórházba szállítása (vagyonvesztés nélkül). */
  async tick() {
    const healed = await this.db.updateTable('character_injuries').set({ status: 'HEALED', healed_at: new Date() }).where('status', '=', 'TREATED').where('heals_at', '<=', new Date()).executeTakeFirst();
    // stabilizált, könnyű sérülés magától is gyógyul (súlyosság × 6 óra)
    await sql`UPDATE character_injuries SET status='HEALED', healed_at=now() WHERE status='STABILIZED' AND severity <= 2 AND created_at < now() - make_interval(hours => severity * 6)`.execute(this.db);
    const mins = await this.k.int('life_downed_timeout_min');
    const downed = await this.db.selectFrom('character_vitals').select(['character_id']).where('life_state', '=', 'DOWNED').where('downed_at', '<', new Date(Date.now() - mins * 60000)).execute();
    let hospital = 0;
    for (const d of downed) { await this.hospitalize(d.character_id, 'Ellátás hiányában kórházba szállítva').catch(() => null); hospital++; }
    return { healed: Number(healed.numUpdatedRows), hospitalized: hospital };
  }
  async hospitalize(charId: string, why: string) {
    const fee = BigInt(await this.k.int('life_hospital_fee'));
    return this.k.tx(async (t) => {
      const v = await this.vitals.settle(t, charId);
      if (v.life_state !== 'DOWNED') return { skipped: true };
      await this.vitals.setState(t, charId, 'ALIVE', { health: 30 });
      await t.updateTable('character_injuries').set({ bleeding: false, status: 'STABILIZED' }).where('character_id', '=', charId).where('status', '=', 'ACTIVE').execute();
      let paid = false;
      try { await this.k.charge(t, { charId, amount: fee, type: 'MEDICAL_BILL', reason: `Kórházi felvétel – ${why}`, key: `hospital:${charId}:${new Date(v.downed_at || Date.now()).getTime()}`, from: 'CHECKING', toInstitution: 'MENTOK' }); paid = true; }
      catch { /* fedezethiány: a kórházi díj nem tesz negatívvá; az ellátás ettől függetlenül megtörténik */ }
      await t.insertInto('vitals_events').values({ character_id: charId, source: 'HOSPITAL', delta: JSON.stringify({ why, fee: fee.toString(), paid }) }).execute();
      await this.k.notifyChar(charId, { kind: 'IC_HOSPITAL', title: 'Kórházban tértél magadhoz', body: paid ? `Felvételi díj: ${fee} NFt.` : 'A felvételi díjat nem tudtuk levonni (fedezethiány).', link: '#egeszseg' });
      return { ok: true, paid };
    });
  }

  // ---------- végleges karakterhalál (szabályozott, négy szem elvű, auditált) ----------
  async requestPermadeath(u: AuthUser, d: { character: string; reason: string; playerConsent: boolean }) {
    const c = await this.k.char(d.character);
    if (c.status === 'DECEASED') throw conflict('ALREADY_DECEASED', 'A karakter már elhunyt.');
    if (!d.reason || d.reason.trim().length < 20) throw bad('REASON_REQUIRED', 'Részletes indoklás kell (legalább 20 karakter).');
    const pid = await this.k.nextId('HAL');
    try {
      await this.db.insertInto('death_records').values({ public_id: pid, character_id: c.id, kind: 'PERMADEATH', reason: d.reason.trim(), player_consent: !!d.playerConsent, requested_by: u.id }).execute();
    } catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_REQUESTED', 'Ehhez a karakterhez már van folyamatban lévő kérelem.'); throw e; }
    await this.k.log('life.permadeath.request', u.id, 'character', c.public_id, { id: pid, reason: d.reason, playerConsent: !!d.playerConsent });
    return { ok: true, id: pid, status: 'REQUESTED', note: 'A végrehajtáshoz egy MÁSIK, jogosult vezető jóváhagyása kell.' };
  }
  async decidePermadeath(u: AuthUser, id: string, d: { approve: boolean; note: string }) {
    if (!d.note || d.note.trim().length < 5) throw bad('REASON_REQUIRED', 'A döntés indoklása kötelező.');
    return this.k.tx(async (t) => {
      const r = await t.selectFrom('death_records').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
      if (!r || r.status !== 'REQUESTED') throw notFound('NOT_FOUND', 'Nincs ilyen függő kérelem.');
      if (r.requested_by === u.id) throw forbidden('FOUR_EYES', 'A saját kérelmedről nem dönthetsz (négy szem elve).');
      await t.updateTable('death_records').set({ status: d.approve ? 'APPROVED' : 'REJECTED', decided_by: u.id, decided_at: new Date(), decision_note: d.note.trim() }).where('id', '=', r.id).execute();
      await this.k.log('life.permadeath.decide', u.id, 'death_record', r.public_id, { approve: d.approve, note: d.note }, t);
      return { ok: true, status: d.approve ? 'APPROVED' : 'REJECTED' };
    });
  }
  /** Végrehajtás: a karakter elhunyt státuszt kap; a pénz és az ingatlanok/járművek a hagyatéki szabály szerint az örökösökhöz kerülnek. */
  async executePermadeath(u: AuthUser, id: string) {
    return this.k.tx(async (t) => {
      const r = await t.selectFrom('death_records').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
      if (!r || r.status !== 'APPROVED') throw conflict('NOT_APPROVED', 'Csak jóváhagyott kérelem hajtható végre.');
      const c = await this.k.char(r.character_id, t);
      const heirs = await this.heirs(t, c.id);
      const estate: any = { heirs: [], money: [], assets: [], note: '' };
      if (heirs.length) {
        for (const kind of ['CASH', 'CHECKING', 'SAVINGS'] as const) {
          const acc = await t.selectFrom('ledger_accounts').select(['id', 'balance']).where('owner_type', '=', 'CHARACTER').where('owner_id', '=', c.id).where('kind', '=', kind).executeTakeFirst();
          if (!acc || BigInt(acc.balance) <= 0n) continue;
          let rest = BigInt(acc.balance); const lines: any[] = [{ accountId: acc.id, amount: -rest }];
          for (let i = 0; i < heirs.length; i++) {
            const share = i === heirs.length - 1 ? rest : (BigInt(acc.balance) * BigInt(heirs[i].shareBps)) / 10000n;
            rest -= share; const to = await this.k.account(t, heirs[i].id, 'CHECKING');
            lines.push({ accountId: to.id, amount: share }); estate.money.push({ from: kind, to: heirs[i].publicId, amount: share.toString() });
          }
          await this.k.ledger.post({ idempotencyKey: `estate:${r.id}:${kind}`, type: 'TRANSFER', reason: `Hagyaték – ${c.fullName} (${r.public_id})`, actorUserId: u.id, actorCharacterId: c.id, metadata: { death: r.public_id }, lines }, t);
        }
        const main = heirs.slice().sort((a, b) => b.shareBps - a.shareBps)[0];
        for (const [table, type] of [['properties', 'PROPERTY'], ['vehicles', 'VEHICLE']] as const) {
          const rows = await t.selectFrom(table).select(['id', table === 'vehicles' ? 'plate as public_id' : 'public_id']).where('owner_character_id', '=', c.id).execute();
          for (const a of rows) {
            await t.updateTable(table).set({ owner_character_id: main.id }).where('id', '=', a.id).execute();
            await this.k.assets.ownership(t, { assetType: type, assetId: a.id, from: c.id, to: main.id, kind: 'INHERITANCE', actor: u.id, note: `Hagyaték (${r.public_id})` });
            estate.assets.push({ type, id: a.public_id, to: main.publicId });
          }
        }
        estate.heirs = heirs.map((h) => ({ id: h.publicId, sharePct: h.shareBps / 100 }));
      } else estate.note = 'Nincs örökös (végrendelet, házastárs, gyermek/szülő/testvér) – a vagyon a karakteren marad, tulajdonosi döntésre vár.';
      estate.items = 'A tárgyak a karakter tárolóiban maradnak (nem törlődnek); kiadásuk a tulajdonos döntése szerint.';
      await t.updateTable('characters').set({ status: 'DECEASED', updated_at: new Date() }).where('id', '=', c.id).execute();
      await t.insertInto('character_vitals').values({ character_id: c.id }).onConflict((oc: any) => oc.column('character_id').doNothing()).execute();
      await t.updateTable('character_vitals').set({ life_state: 'PERMADEAD', updated_at: new Date() }).where('character_id', '=', c.id).execute();
      await t.updateTable('death_records').set({ status: 'EXECUTED', executed_at: new Date(), estate: JSON.stringify(estate) }).where('id', '=', r.id).execute();
      await this.k.log('life.permadeath.execute', u.id, 'character', c.public_id, { id: r.public_id, estate }, t);
      return { ok: true, estate };
    });
  }
  /** Örökösök: érvényes végrendelet; ennek hiányában házastárs 50% + közeli családtagok egyenlő arányban (vagy egyedül a házastárs / a család). */
  async heirs(t: any, charId: string) {
    const alive = async (id: string) => { const c = await t.selectFrom('characters').select(['id', 'public_id', 'status']).where('id', '=', id).executeTakeFirst(); return c && c.status === 'ACTIVE' ? c : null; };
    const w = await t.selectFrom('character_wills').select(['heirs']).where('character_id', '=', charId).executeTakeFirst();
    const out: { id: string; publicId: string; shareBps: number }[] = [];
    if (w?.heirs?.length) {
      for (const h of w.heirs) { const c = await alive(h.characterId); if (c) out.push({ id: c.id, publicId: c.public_id, shareBps: h.shareBps }); }
      if (out.length) { const sum = out.reduce((s, h) => s + h.shareBps, 0); return out.map((h) => ({ ...h, shareBps: Math.round((h.shareBps * 10000) / sum) })); }
    }
    const rels = await t.selectFrom('ic_relationships').select(['a_character_id', 'b_character_id', 'kind']).where('status', '=', 'ACTIVE').where('kind', 'in', ['HAZASTARS', 'CSALAD'])
      .where((eb: any) => eb.or([eb('a_character_id', '=', charId), eb('b_character_id', '=', charId)])).execute();
    const spouse = rels.find((r: any) => r.kind === 'HAZASTARS'); const fam = rels.filter((r: any) => r.kind === 'CSALAD');
    const other = (r: any) => (r.a_character_id === charId ? r.b_character_id : r.a_character_id);
    const sp = spouse ? await alive(other(spouse)) : null;
    const famc = (await Promise.all(fam.map((r: any) => alive(other(r))))).filter(Boolean) as any[];
    if (sp && famc.length) { out.push({ id: sp.id, publicId: sp.public_id, shareBps: 5000 }); for (const f of famc) out.push({ id: f.id, publicId: f.public_id, shareBps: Math.floor(5000 / famc.length) }); }
    else if (sp) out.push({ id: sp.id, publicId: sp.public_id, shareBps: 10000 });
    else for (const f of famc) out.push({ id: f.id, publicId: f.public_id, shareBps: Math.floor(10000 / famc.length) });
    return out;
  }
  async deathRecords() {
    const r = await this.db.selectFrom('death_records as d').innerJoin('characters as c', 'c.id', 'd.character_id').innerJoin('users as q', 'q.id', 'd.requested_by').leftJoin('users as a', 'a.id', 'd.decided_by')
      .select(['d.public_id', 'd.status', 'd.reason', 'd.player_consent', 'd.decision_note', 'd.estate', 'd.created_at', 'd.decided_at', 'd.executed_at', 'c.public_id as character', 'c.last_name', 'c.first_name', 'q.username as requester', 'a.username as decider'])
      .orderBy('d.created_at', 'desc').limit(100).execute();
    return { items: r.map((x: any) => ({ id: x.public_id, character: x.character, name: `${x.last_name} ${x.first_name}`, status: x.status, reason: x.reason, playerConsent: x.player_consent, requester: x.requester, decider: x.decider, note: x.decision_note, estate: x.estate, at: x.created_at })) };
  }
}
