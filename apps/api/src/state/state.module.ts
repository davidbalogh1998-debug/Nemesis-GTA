import { Module, OnModuleInit } from '@nestjs/common';
import { AssetsModule } from '../assets/assets.module';
import { BizModule } from '../biz/biz.module';
import { TimeService } from '../biz/time.service';
import { BridgeService } from '../biz/bridge.service';
import { bad, forbidden } from '../common/errors';
import { StateCore } from './core';
import { InstitutionsService } from './institutions.service';
import { CitizenService } from './citizen.service';
import { PoliceService } from './police.service';
import { DispatchService } from './dispatch.service';
import { HealthService } from './health.service';
import { JusticeService } from './justice.service';
import { PrisonService } from './prison.service';
import { TransportService } from './transport.service';
import { FinesService } from './fines.service';
import { RedisService } from '../db/redis.service';
import { CitizenController, DispatchController, HealthGovController, InstitutionsController, JusticeController, OwnerStateController, PoliceController, PrisonController, TransportController } from './state.controller';

/** CORE 4.0 – Government & Public Services: intézmények, Ügyfélkapu, rendőrségi MDT, diszpécser, egészségügy, igazságszolgáltatás, büntetés-végrehajtás, közlekedés. */
@Module({
  imports: [AssetsModule, BizModule],
  controllers: [InstitutionsController, CitizenController, PoliceController, DispatchController, HealthGovController, JusticeController, PrisonController, TransportController, OwnerStateController],
  providers: [StateCore, InstitutionsService, CitizenService, PoliceService, DispatchService, HealthService, JusticeService, PrisonService, TransportService, FinesService],
  exports: [StateCore, InstitutionsService, HealthService, DispatchService, CitizenService, PrisonService, PoliceService, JusticeService],
})
export class StateModule implements OnModuleInit {
  constructor(private time: TimeService, private bridge: BridgeService, private k: StateCore, private inst: InstitutionsService, private police: PoliceService,
    private dispatch: DispatchService, private health: HealthService, private justice: JusticeService, private prison: PrisonService, private transport: TransportService, private fines: FinesService, private redis: RedisService) {}

  onModuleInit() {
    // NEMESIS Connect: intézményi tagság-változáskor a frakció-kommunikációs hozzáférés azonnal újraszámolódik minden workerben
    // (a WebSocket-feliratkozások is) – a tagság megszűnésével a hozzáférés automatikusan megszűnik.
    for (const name of ['hire', 'setRank', 'removeMember', 'ownerAddMember', 'ownerSetLeader'] as const) {
      const orig = (this.inst as any)[name].bind(this.inst);
      (this.inst as any)[name] = async (...args: any[]) => { const r = await orig(...args); await this.redis.client.publish('cx:acl', JSON.stringify({})); return r; };
    }
    // ---------- világidő: ítélet jogerőre emelkedése, büntetés-végrehajtási óra ----------
    this.time.handlers.VERDICT_FINAL = (p) => this.justice.finalize(p.verdictId);
    this.time.handlers.PRISON_TICK = () => this.prison.tickAll();
    // lejárt bírságok: naponta; a kapcsolók (alapból KI) döntik el, történik-e bármi
    this.time.handlers.FINES_OVERDUE = () => this.fines.run('SCHEDULED', null, null);
    this.time.planners.push(async (now) => {
      const slot = Math.floor(now.getTime() / 300000);
      const day = now.toISOString().slice(0, 10);
      return [{ kind: 'PRISON_TICK', run_at: now, payload: { slot }, idem_key: `prison:tick:${slot}` },
        { kind: 'FINES_OVERDUE', run_at: new Date(`${day}T02:00:00Z`), payload: { day }, idem_key: `daily:fines-overdue:${day}` }];
    });

    // ---------- Game Bridge v1 bővítés (csak Mock Game Adapter; a MOCK kliens kizárólag teszt-fiók karakterein hathat) ----------
    const b = this.bridge;
    const src = (client: any) => (client.mode === 'MOCK' ? 'MOCK_ADAPTER' : 'GAME_BRIDGE') as 'MOCK_ADAPTER' | 'GAME_BRIDGE';
    const num = (v: any, name: string) => { const n = Number(v); if (!Number.isFinite(n)) throw bad('BRIDGE_PAYLOAD', `Hiányzó / érvénytelen ${name}.`); return n; };
    b.extensions.DUTY_START = async (c, ev) => { const { ch } = await b.target(c, ev.payload.characterId);
      return this.inst.dutyStart(null, { characterId: ch.public_id, institutionId: ev.payload.institutionId, callsign: ev.payload.callsign, unitId: ev.payload.unitId }, src(c), ch.id); };
    b.extensions.DUTY_END = async (c, ev) => { const { ch } = await b.target(c, ev.payload.characterId); return this.inst.dutyEnd(null, { characterId: ch.public_id }, ch.id); };
    b.extensions.INJURY = async (c, ev) => {
      const { ch } = await b.target(c, ev.payload.characterId);
      const sev = Math.min(5, Math.max(1, Math.round(num(ev.payload.severity ?? 2, 'severity'))));
      return this.health.record(null, { patient: ch.public_id, kind: 'INJURY', title: String(ev.payload.title || 'Sérülés (játékesemény)').slice(0, 200), description: String(ev.payload.description || '').slice(0, 2000), severity: sev }, { providerCharId: null, source: src(c) });
    };
    b.extensions.EMERGENCY_CALL = async (c, ev) => {
      const p = ev.payload;
      if (!['POLICE', 'EMS', 'FIRE'].includes(p.service)) throw bad('BRIDGE_PAYLOAD', 'service: POLICE / EMS / FIRE.');
      let callerId: string | null = null;
      if (p.characterId) callerId = (await b.target(c, p.characterId)).ch.id;
      else if (c.mode === 'MOCK') throw forbidden('MOCK_LIVE_ACCOUNT', 'A Mock Adapter csak teszt-karakter nevében hívhat.');
      return this.dispatch.create(null, { service: p.service, description: String(p.description || 'Segélyhívás').slice(0, 1000), x: num(p.x, 'x'), y: num(p.y, 'y'), address: p.address, source: c.mode === 'MOCK' ? 'SIMULATION' : 'GAME_BRIDGE', callerId });
    };
    b.extensions.VEHICLE_CHECK = async (c, ev) => {
      const { user, ch } = await b.target(c, ev.payload.officerId);
      const { m } = await this.k.ic(user, ch.public_id, 'police.mdt', { type: 'POLICE', duty: true });
      const plate = String(ev.payload.plate || '').toUpperCase();
      const r = await this.police.vehicleInfo(plate);
      await this.k.logQuery(this.k.db, user, ch.id, m.institution_id, 'RENDSZAM_BRIDGE', plate, r ? 1 : 0);
      return r ? { plate, found: true, model: r.model, registrationStatus: r.registrationStatus, alerts: r.alerts || [] } : { plate, found: false };
    };
    b.extensions.ARREST = async (c, ev) => {
      const off = await b.target(c, ev.payload.officerId); const tgt = await b.target(c, ev.payload.targetId);
      return this.police.arrest(null, { characterId: off.ch.public_id, target: tgt.ch.public_id, charges: ev.payload.charges, location: ev.payload.location }, { officerCharId: off.ch.id });
    };
    b.extensions.CUSTODY = async (c, ev) => {
      // fogvatartotti állapot / börtönmunka a játékból (a büntetési időt NEM a kliens küldi – csak munkaidő-jóváírás)
      const { ch } = await b.target(c, ev.payload.characterId);
      const i = await this.k.db.selectFrom('inmates').select(['public_id']).where('character_id', '=', ch.id).where('status', '=', 'IN_CUSTODY').executeTakeFirst();
      if (!i) return { inCustody: false };
      if (ev.payload.workMinutes) return this.prison.work(null, i.public_id, { task: String(ev.payload.task || 'Börtönmunka (játékesemény)'), minutes: Math.round(num(ev.payload.workMinutes, 'workMinutes')) }, src(c));
      return { inCustody: true, inmate: i.public_id };
    };
    b.extensions.MEDICAL_TREATMENT = async (c, ev) => {
      const doc = await b.target(c, ev.payload.providerId); const pat = await b.target(c, ev.payload.patientId);
      return this.health.record(null, { patient: pat.ch.public_id, kind: ev.payload.kind === 'EXAM' ? 'EXAM' : 'TREATMENT', title: String(ev.payload.title || 'Ellátás (játékesemény)').slice(0, 200), description: String(ev.payload.description || '').slice(0, 2000), callId: ev.payload.callId }, { providerCharId: doc.ch.id, source: src(c) });
    };
    b.extensions.LICENSE_CHECK = async (c, ev) => {
      const { ch } = await b.target(c, ev.payload.characterId);
      const type = String(ev.payload.licenseType || 'DRIVING').toUpperCase();
      return this.transport.licenseCheck(ch.id, type);
    };
    b.extensions.CHARACTER_STATE = async (c, ev) => {
      const { ch } = await b.target(c, ev.payload.characterId);
      if (typeof ev.payload.online === 'boolean') await this.prison.presence(ch.id, ev.payload.online, src(c));
      return { recorded: true, presence: typeof ev.payload.online === 'boolean' ? ev.payload.online : null };
    };
  }
}
