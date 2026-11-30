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
import { UwEconomyService } from './uw.economy.service';
import { UwController, UwOwnerController } from './uw.controller';

/** CORE 7.0 – NEMESIS UNDERWORLD: Game Bridge v1 bővítések (csak Mock Adapter / jövőbeli hiteles adapter). */
export const UW_BRIDGE_TYPES = ['CRIME_STEP', 'RACE_CHECKPOINT', 'RACE_FINISH'];
const V = '7.0.0-dev';

@Module({
  imports: [LifeModule, StateModule, BizModule],
  controllers: [UwController, UwOwnerController],
  providers: [UwCore, GroupsService, CrimeService, VehicleCrimeService, TerritoryService, MarketService, RacingService, EvidenceService, UwOwnerService, UwEconomyService],
  exports: [CrimeService],
})
export class UnderworldModule implements OnModuleInit {
  constructor(private reg: ModuleRegistry, private crime: CrimeService, private veh: VehicleCrimeService, private terr: TerritoryService, private market: MarketService,
    private race: RacingService, private ev: EvidenceService, private c: UwCore, private bridge: BridgeService, private time: TimeService, private eco: UwEconomyService) {}

  async onModuleInit() {
    const V71 = '7.1.0-dev';
    const dep = (...ids: string[]) => Object.fromEntries(ids.map((i) => [i, i.startsWith('crime.') ? `^${V}` : '^6.0.0-dev']));
    type Spec = { id: string; pub: string; name: string; deps: string[]; desc: string; emits: string[]; consumes?: string[]; perms: string[]; adapter?: string[]; settings?: string[]; tests: string[]; register?: NemesisModule['register'] };
    const BR = ['CRIME_STEP {characterId, runId, stage, outcome}'];
    const T = 'test/underworld.e2e.spec.ts', T71 = 'test/core71.e2e.spec.ts';
    const specs: Spec[] = [
      { id: 'crime.core', pub: 'nemesis-crime', name: 'Crime Engine (bűnözési keretrendszer)', deps: ['core.sdk', 'life.interactions'], desc: 'Bűncselekmény-típusok, szerveroldali állapotgép, fejtörős lépések (Interakciós keretrendszer), lezárás, jutalom, várakozás, riasztás.',
        emits: ['crime_events: PLANNED, JOINED, STARTED, STAGE_PASSED, PHYSICAL_STEP, SUCCEEDED, FAILED, ABORTED, EXPIRED, POLICE_ALERTED', 'dispatch_calls (source CRIME_ENGINE)', 'uw_emissions: CRIME_PAYOUT, CRIME_LOOT'], consumes: ['Game Bridge CRIME_STEP', 'interaction BUNOZES_LEPES'],
        perms: ['crime.use', 'crime.manage', 'crime.audit'], adapter: BR, settings: ['crime_enabled', 'crime_daily_payout_cap', 'crime_weekly_payout_cap', 'crime_char_daily_cap', 'crime_char_weekly_cap', 'crime_min_police_on_duty', 'crime_stage_attempts', 'crime_newbie_min_age_h', 'crime_repeat_decay_pct', 'crime_repeat_floor_pct', 'crime_repeat_cooldown_pct', 'crime_police_base_pct', 'crime_police_step_pct'],
        tests: [`${T} › Crime Engine`, `${T71} › Gazdasági egyensúly`], register: (ctx) => { ctx.interactions.register('BUNOZES_LEPES', this.crime.handlers()); ctx.interactions.register('BUNOZES_FIZIKAI', this.crime.physicalHandler()); } },
      { id: 'crime.groups', pub: 'nemesis-gangs', name: 'Bandák', deps: ['crime.core'], desc: 'Banda alapítása, rangok, belső jogok, meghívás, kassza, raktár, eszközök, szövetség / rivalizálás, belső Connect-csatornák, feloszlatás.',
        emits: ['crime_group_history', 'Connect CRIME_GROUP kategória és csatornák', 'értesítés: CRIME_INVITE'], perms: ['crime.use', 'csoporton belüli: MANAGE, INVITE, KICK, PROMOTE, TREASURY, INVENTORY, MISSIONS, TERRITORY, DIPLOMACY', 'crime.manage'], settings: ['gang_found_fee', 'group_invite_hours'], tests: [`${T} › Bandák és szervezetek`, `${T71} › Modulok kikapcsolása`] },
      { id: 'crime.organizations', pub: 'nemesis-organizations', name: 'Bűnszervezetek (Organized Crime)', deps: ['crime.groups'], desc: 'Bandától elkülönített szervezeti típus: hierarchikus rangok, NPC-kapcsolati háló, szervezeti küldetések, előrelépés, hírnév.',
        emits: ['crime_org_contacts', 'crime_group_history'], perms: ['crime.use', 'csoporton belüli jogok + LAB, LAUNDER', 'crime.manage'], settings: ['org_found_fee', 'org_found_min_rep'], tests: [`${T71} › Teljes RP-folyamat`, `${T71} › Modulok kikapcsolása`] },
      { id: 'crime.territory', pub: 'nemesis-territories', name: 'Területek és befolyás', deps: ['crime.groups'], desc: 'Térképszerkesztőben rajzolt (csak stáb által látható) területek, befolyás, irányítás, ciklusjutalom, semleges és védett zónák.',
        emits: ['territory_events', 'uw_emissions: TERRITORY_REWARD'], perms: ['crime.use', 'crime.manage'], adapter: BR, settings: ['territory_reward_cycle_h', 'territory_control_min', 'territory_decay_per_cycle'], tests: [`${T} › Területek`] },
      { id: 'crime.robbery', pub: 'nemesis-robbery', name: 'Rablás', deps: ['crime.core'], desc: 'Bolt- és benzinkútrablás, üzleti küldetés – szerveroldali zsákmány, helyszíni várakozás.', emits: ['crime_events'], perms: ['crime.use'], adapter: BR, tests: [`${T} › Crime Engine`] },
      { id: 'crime.burglary', pub: 'nemesis-burglary', name: 'Betörés', deps: ['crime.core'], desc: 'Lakás- és ingatlanbetörés, üzleti betörés: tulajdonosi értesítés (tettes nélkül), saját / alt / kezdő karakter ingatlana tilos.', emits: ['értesítés: CRIME_PROPERTY'], perms: ['crime.use'], adapter: BR, settings: ['crime_victim_protect_h'], tests: [`${T} › Betörés`, `${T71} › Gazdasági egyensúly`] },
      { id: 'crime.heist', pub: 'nemesis-heists', name: 'Nagy akciók (heist)', deps: ['crime.core', 'crime.groups'], desc: 'Többszereplős, szerepalapú akciók (bank, ékszerbolt, kaszinó, raktár, pénzszállító) – csoportszint, fogyó felszerelés.', emits: ['crime_events'], perms: ['crime.use'], adapter: BR, tests: [`${T} › Heist`] },
      { id: 'crime.vehicle', pub: 'nemesis-vehicle-crime', name: 'Járműbűnözés', deps: ['crime.core'], desc: 'Lopás (állapot ≠ tulajdonjog), bontó, bejelentés, körözés, visszaszerzés, biztosítás.', emits: ['vehicle_crime_events', 'uw_emissions: INSURANCE_CLAIM (nem bűnözési keret)'], perms: ['crime.use', 'ic:police.mdt'], adapter: BR, tests: [`${T} › Járműbűnözés`] },
      { id: 'crime.blackmarket', pub: 'nemesis-blackmarket', name: 'Feketepiac', deps: ['crime.core'], desc: 'Zárt piac: ritkaság, korlátozott készlet, dinamikus NFt-ár, ismertséghez kötött áru, csoportos kereskedés, kockázati esemény.', emits: ['blackmarket_trades', 'uw_emissions: MARKET_BUYBACK', 'dispatch_calls (névtelen bejelentés)'], perms: ['crime.use', 'crime.manage'], settings: ['blackmarket_price_sensitivity'], tests: [`${T} › Feketepiac…`] },
      { id: 'crime.contraband', pub: 'nemesis-contraband', name: 'Csempészáru (absztrakt)', deps: ['crime.groups'], desc: 'Csoportingatlanban működő műhely: fiktív komponensekből időzített ciklus, feltűnés, razzia, lefoglalás.', emits: ['contraband_batches', 'uw_emissions: LAB_OUTPUT', 'crime_evidence (LAB_RAID)'], perms: ['crime.use (LAB, INVENTORY csoportjog)'], tests: [`${T} › Feketepiac…`] },
      { id: 'crime.economy', pub: 'nemesis-illegal-economy', name: 'Illegális gazdaság', deps: ['crime.core'], desc: 'Tisztázatlan pénz (külön jogcím ugyanazon a főkönyvön), absztrakt tisztázás, elkobzás, eredménykimutatás, kibocsátási és összehasonlító jelentések.', emits: ['laundering_jobs', 'journal: LAUNDERING, CONFISCATION'], perms: ['crime.use', 'ic:police.evidence', 'crime.audit'], settings: ['laundering_fee_pct', 'laundering_daily_cap', 'laundering_delay_min'], tests: [`${T} › Feketepiac…`, `${T71} › Gazdasági egyensúly`] , register: (ctx) => ctx.interactions.register('PENZUGYI_MINIJATEK', this.market.minigameHandler()) },
      { id: 'crime.racing', pub: 'nemesis-street-racing', name: 'Utcai versenyek', deps: ['crime.core'], desc: 'Legális és illegális versenyek: letét, díjazás, jutalék, Game Bridge időmérés.', emits: ['race_checkpoint_events', 'journal: RACE_ENTRY, RACE_PRIZE, RACE_REFUND'], consumes: ['Game Bridge RACE_CHECKPOINT, RACE_FINISH'], perms: ['crime.use'], adapter: ['RACE_CHECKPOINT {characterId, raceId, checkpoint, atMs}', 'RACE_FINISH {characterId, raceId, atMs}'], settings: ['race_house_cut_max_bps'], tests: [`${T} › Utcai versenyek`] },
      { id: 'crime.evidence', pub: 'nemesis-evidence', name: 'Bizonyítékok', deps: ['crime.core'], desc: 'Nyomok rejtett tényekkel, helyszínelés, laborvizsgálat, hozzáférés-kezelés, hash-láncolt kezelési napló, CORE 4.0 esetbizonyíték.', emits: ['crime_evidence_log'], consumes: ['interaction HELYSZINELES, LABORVIZSGALAT'], perms: ['ic:police.evidence', 'crime.audit'], settings: ['crime_evidence_retention_h'], tests: [`${T} › Evidence Engine`],
        register: (ctx) => { ctx.interactions.register('HELYSZINELES', this.ev.sceneHandler()); ctx.interactions.register('LABORVIZSGALAT', this.ev.labHandler()); } },
      { id: 'crime.reputation', pub: 'nemesis-criminal-reputation', name: 'Bűnözői hírnév', deps: ['crime.core'], desc: 'Egyéni és szervezeti hírnév, küldetéstapasztalat, megbízhatóság – bizalmas.', emits: ['criminal_reputation_events'], perms: ['crime.use', 'crime.audit'], tests: [`${T} › Crime Engine`] },
    ];
    await this.reg.load(specs.map((x) => ({ manifest: { id: x.id, publicName: x.pub, name: x.name, version: V71, dependencies: dep(...x.deps), description: x.desc, events: { emits: x.emits, consumes: x.consumes || [] }, permissions: x.perms,
      gameAdapter: x.adapter ? { events: x.adapter, status: 'MOCK_ONLY' as const, note: 'Csak a teszt-fiókokra korlátozott Mock Adapter; a fizikai művelet hiteles GTA VI-adapterre vár (nem működő GTA VI script).' } : { events: [], status: 'NONE' as const },
      settings: x.settings || [], tests: x.tests, docs: `docs/modulok/${x.pub}.md` }, register: x.register || (() => {}) })));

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
    this.time.handlers.ECONOMY_SNAPSHOT = async (p: any) => this.eco.snapshot(p?.day);
    this.time.planners.push(async (now) => {
      const slot = Math.floor(now.getTime() / 60000);
      const h = Math.max(1, await this.c.int('territory_reward_cycle_h')), cyc = Math.floor(now.getTime() / (h * 3600e3));
      const day = this.c.gameDay();
      return [{ kind: 'CRIME_TICK', run_at: now, payload: { slot }, idem_key: `crime:tick:${slot}` }, { kind: 'TERRITORY_CYCLE', run_at: now, payload: { cyc }, idem_key: `territory:cycle:${h}:${cyc}` },
        { kind: 'ECONOMY_SNAPSHOT', run_at: now, payload: { day, slot: Math.floor(slot / 60) }, idem_key: `economy:snapshot:${day}:${Math.floor(slot / 60)}` }];
    });
  }
}
