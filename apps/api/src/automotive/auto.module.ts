import { Module, OnModuleInit } from '@nestjs/common';
import { BizModule } from '../biz/biz.module';
import { BridgeService, BRIDGE_TYPES_V1 } from '../biz/bridge.service';
import { TimeService } from '../biz/time.service';
import { VehiclesService } from '../assets/vehicles.service';
import { AutoHooks } from '../workforce/technical.service';
import { AutoController, AutoOwnerController } from './auto.controller';
import { AutoCore } from './auto.core';
import { Vehicle2Service } from './vehicle2.service';
import { TradeService } from './trade.service';
import { EnergyService } from './energy.service';
import { RoadsService } from './roads.service';
import { CatalogService } from './catalog.service';
import { bad } from '../common/errors';

export const AUTO_BRIDGE_TYPES = ['VEHICLE_TELEMETRY', 'VEHICLE_REFUEL', 'TOLL_PASSAGE'];

/**
 * CORE 10.0 AUTOMOTIVE – NEMESIS Vehicle Engine 2.0. Platformfüggetlen: a fizikai adat (km, sérülés, tankolás, útdíj) a Game Bridge
 * eseményein érkezik (hiteles adapter; a Mock kizárólag teszt-fiókon – BridgeService.target). A FiveM-előnézet ezeket a
 * szolgáltatásokat a saját, elkülönített adapteréből hívja.
 */
@Module({
  imports: [BizModule],
  controllers: [AutoController, AutoOwnerController],
  providers: [AutoCore, Vehicle2Service, TradeService, EnergyService, RoadsService, CatalogService],
  exports: [AutoCore, Vehicle2Service, TradeService, EnergyService, RoadsService],
})
export class AutomotiveModule implements OnModuleInit {
  constructor(private bridge: BridgeService, private time: TimeService, private v: Vehicle2Service, private tr: TradeService, private en: EnergyService, private rd: RoadsService) {}
  onModuleInit() {
    AutoHooks.diagnose = (t, id, kind) => this.v.serviceDiagnosis(t, id, kind);
    AutoHooks.done = (t, o) => this.v.serviceDone(t, o);
    VehiclesService.kgfbDaily = (t, id) => this.rd.kgfbDaily(t, id);
    for (const x of AUTO_BRIDGE_TYPES) if (!BRIDGE_TYPES_V1.includes(x)) BRIDGE_TYPES_V1.push(x);
    const b = this.bridge, src = (cl: any) => (cl.mode === 'MOCK' ? 'MOCK_ADAPTER' : 'GAME_BRIDGE') as 'MOCK_ADAPTER' | 'GAME_BRIDGE';
    const need = (p: any, ...k: string[]) => { for (const x of k) if (p?.[x] === undefined || p?.[x] === null || p?.[x] === '') throw bad('BRIDGE_PAYLOAD', `${k.join(', ')} kötelező.`); };
    b.extensions.VEHICLE_TELEMETRY = async (cl, ev) => { const { ch } = await b.target(cl, ev.payload?.characterId); need(ev.payload, 'vehicleId', 'eventRef', 'odometerKm'); return this.v.telemetry(ch.id, ev.payload, src(cl)); };
    b.extensions.VEHICLE_REFUEL = async (cl, ev) => { const { ch } = await b.target(cl, ev.payload?.characterId); need(ev.payload, 'vehicleId', 'station', 'eventRef'); return this.en.refuel(ch.id, ev.payload, src(cl)); };
    b.extensions.TOLL_PASSAGE = async (cl, ev) => { const { ch } = await b.target(cl, ev.payload?.characterId); need(ev.payload, 'vehicleId', 'road', 'eventRef'); return this.rd.tollPassage(ch.id, ev.payload, src(cl)); };
    this.time.handlers.AUTO_TICK = () => this.tr.tick();
    this.time.handlers.AUTO_DAILY = () => this.en.deliverState();
    this.time.planners.push(async (now) => {
      const slot = Math.floor(now.getTime() / 300000), day = now.toISOString().slice(0, 10);
      return [{ kind: 'AUTO_TICK', run_at: now, payload: { slot }, idem_key: `auto:tick:${slot}` }, { kind: 'AUTO_DAILY', run_at: new Date(`${day}T02:00:00Z`), payload: { day }, idem_key: `auto:daily:${day}` }];
    });
  }
}
