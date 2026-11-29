import { Module, OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import { BizModule } from '../biz/biz.module';
import { StateModule } from '../state/state.module';
import { LifeModule } from '../life/life.module';
import { BridgeService, BRIDGE_TYPES_V1 } from '../biz/bridge.service';
import { TimeService } from '../biz/time.service';
import { ModuleRegistry } from '../life/sdk/registry.service';
import { NemesisModule } from '../life/sdk/sdk';
import { bad } from '../common/errors';
import { UwCore } from './uw.core';
import { GroupsService } from './groups.service';
import { CrimeService } from './crime.service';
import { VehicleCrimeService } from './vehiclecrime.service';
import { TerritoryService } from './territory.service';
import { MarketService } from './market.service';
import { RacingService } from './racing.service';
import { EvidenceService } from './evidence.service';
import { UwOwnerService } from './uw.owner.service';
import { UwController, UwOwnerController } from './uw.controller';

/** CORE 7.0 – NEMESIS UNDERWORLD: Game Bridge v1 bővítések (csak Mock Adapter / jövőbeli hiteles adapter). */
export const UW_BRIDGE_TYPES = ['CRIME_STEP', 'RACE_CHECKPOINT', 'RACE_FINISH'];
const V = '7.0.0-dev';

@Module({
  imports: [LifeModule, StateModule, BizModule],
  controllers: [UwController, UwOwnerController],
  providers: [UwCore, GroupsService, CrimeService, VehicleCrimeService, TerritoryService, MarketService, RacingService, EvidenceService, UwOwnerService],
})
export class UnderworldModule implements OnModuleInit {
  constructor(private reg: ModuleRegistry, private crime: CrimeService, private veh: VehicleCrimeService, private terr: TerritoryService, private market: MarketService,
    private race: RacingService, private ev: EvidenceService, private c: UwCore, private bridge: BridgeService, private time: TimeService) {}

  async onModuleInit() {
    const dep = (...ids: string[]) => Object.fromEntries(ids.map((i) => [i, i.startsWith('crime.') ? `^${V}` : '^6.0.0-dev']));
    const m = (id: string, name: string, deps: string[], register: NemesisModule['register'] = () => {}): NemesisModule => ({ manifest: { id, name, version: V, dependencies: dep(...deps) }, register });
    await this.reg.load([
      m('crime.core', 'Crime Engine (bűnözési keretrendszer)', ['core.sdk', 'life.interactions'], (ctx) => ctx.interactions.register('BUNOZES_LEPES', this.crime.handlers())),
      m('crime.groups', 'Bandák és bűnszervezetek', ['crime.core']),
      m('crime.territory', 'Területek és befolyás', ['crime.groups']),
      m('crime.robbery', 'Rablás és betörés', ['crime.core']),
      m('crime.heist', 'Nagy akciók (heist)', ['crime.core', 'crime.groups']),
      m('crime.vehicle', 'Járműbűnözés', ['crime.core']),
      m('crime.blackmarket', 'Feketepiac', ['crime.core']),
      m('crime.contraband', 'Csempészáru (absztrakt)', ['crime.groups']),
      m('crime.economy', 'Illegális gazdaság', ['crime.core']),
      m('crime.racing', 'Utcai versenyek', ['crime.core']),
      m('crime.evidence', 'Bizonyítékok', ['crime.core'], (ctx) => { ctx.interactions.register('HELYSZINELES', this.ev.sceneHandler()); ctx.interactions.register('LABORVIZSGALAT', this.ev.labHandler()); }),
      m('crime.reputation', 'Bűnözői hírnév', ['crime.core']),
    ]);

    // a sikeres folyamatok kategória- / típusfüggő következményei
    const vh = this.veh.hooks();
    this.crime.onSuccess.set('AUTOLOPAS', vh.AUTOLOPAS);
    this.crime.onSuccess.set('BONTOI_KULDETES', vh.BONTOI_KULDETES);
    this.crime.onSuccess.set('FELDERITES', this.terr.hook());
    this.crime.onSuccess.set('KAPCSOLATTARTAS', async (t: any, r: any, def: any) => {
      if (!r.group_id) return null;
      const gain = Number(def.reward?.contactTrust || 5);
      const x = await t.updateTable('crime_org_contacts').set({ trust: sql`LEAST(100, trust + ${gain})` } as any).where('group_id', '=', r.group_id).returning(['contact_code', 'trust']).execute();
      return { contactTrust: x };
    });

    // Game Bridge v1 bővítés: a fizikai lépés és a verseny időmérése (a webes kliens nem állíthatja)
    for (const t of UW_BRIDGE_TYPES) if (!BRIDGE_TYPES_V1.includes(t)) BRIDGE_TYPES_V1.push(t);
    const b = this.bridge, src = (cl: any) => (cl.mode === 'MOCK' ? 'MOCK_ADAPTER' : 'GAME_BRIDGE');
    b.extensions.CRIME_STEP = async (cl, ev) => {
      const { ch } = await b.target(cl, ev.payload.characterId); const p = ev.payload;
      if (!p.runId || !p.stage) throw bad('BRIDGE_PAYLOAD', 'runId és stage kötelező.');
      return this.crime.bridgeStep(ch.id, { runId: String(p.runId), stage: String(p.stage), outcome: p.outcome === 'FAIL' ? 'FAIL' : 'OK' }, src(cl));
    };
    for (const type of ['RACE_CHECKPOINT', 'RACE_FINISH'] as const) b.extensions[type] = async (cl, ev) => {
      const { ch } = await b.target(cl, ev.payload.characterId); const p = ev.payload;
      if (!p.raceId) throw bad('BRIDGE_PAYLOAD', 'raceId kötelező.');
      return this.race.bridge(ch.id, type, { raceId: String(p.raceId), checkpoint: p.checkpoint, atMs: Number(p.atMs) }, String((ev as any).eventId), src(cl));
    };

    // ütemezett feladatok (idempotens kulcsokkal)
    this.time.handlers.CRIME_TICK = async () => ({ crime: await this.crime.tick(), laundering: await this.market.launderTick(), raids: await this.market.raidTick(), restock: (await this.market.restock(), true) });
    this.time.handlers.TERRITORY_CYCLE = async () => this.terr.cycle();
    this.time.planners.push(async (now) => {
      const slot = Math.floor(now.getTime() / 60000);
      const h = Math.max(1, await this.c.int('territory_reward_cycle_h')), cyc = Math.floor(now.getTime() / (h * 3600e3));
      return [{ kind: 'CRIME_TICK', run_at: now, payload: { slot }, idem_key: `crime:tick:${slot}` }, { kind: 'TERRITORY_CYCLE', run_at: now, payload: { cyc }, idem_key: `territory:cycle:${h}:${cyc}` }];
    });
  }
}
