import { Module, OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import { AssetsModule } from '../assets/assets.module';
import { BizModule } from '../biz/biz.module';
import { StateModule } from '../state/state.module';
import { ConnectModule } from '../connect/connect.module';
import { BridgeService, BRIDGE_TYPES_V1 } from '../biz/bridge.service';
import { TimeService } from '../biz/time.service';
import { JobsService } from '../biz/jobs.service';
import { InstitutionsService } from '../state/institutions.service';
import { bad, conflict } from '../common/errors';
import { LifeCore } from './life.core';
import { VitalsService } from './vitals.service';
import { SkillsService } from './skills.service';
import { HousingService } from './housing.service';
import { FoodService } from './food.service';
import { Health2Service } from './health2.service';
import { EducationService } from './education.service';
import { ClothingService } from './clothing.service';
import { RelationshipsService } from './relationships.service';
import { ReputationService } from './reputation.service';
import { PhoneService } from './phone.service';
import { InteractionsService } from './interactions.service';
import { AssetsCatalogService } from './assets-catalog.service';
import { LifeOwnerService } from './life-owner.service';
import { ModuleRegistry } from './sdk/registry.service';
import { builtinModules, JOB_SKILLS } from './builtin-modules';
import { LifeController, LifeOwnerController } from './life.controller';

/** CORE 6.0 – NEMESIS LIFE: Game Bridge v1 bővítések (csak Mock Adapter / jövőbeli élő bridge), ütemezett feladatok, munkaügyi horgok. */
export const LIFE_BRIDGE_TYPES = ['DAMAGE', 'INTERACTION_START', 'INTERACTION_COMPLETE', 'INTERACTION_CANCEL', 'COURSE_PRACTICE', 'STAMINA_USE'];

@Module({
  imports: [AssetsModule, BizModule, StateModule, ConnectModule],
  controllers: [LifeController, LifeOwnerController],
  providers: [LifeCore, VitalsService, SkillsService, HousingService, FoodService, Health2Service, EducationService, ClothingService, RelationshipsService, ReputationService, PhoneService,
    InteractionsService, AssetsCatalogService, LifeOwnerService, ModuleRegistry],
  exports: [LifeCore, FoodService, PhoneService, VitalsService, SkillsService, ModuleRegistry, InteractionsService, ReputationService],
})
export class LifeModule implements OnModuleInit {
  constructor(private k: LifeCore, private vitals: VitalsService, private skills: SkillsService, private food: FoodService, private health: Health2Service, private housing: HousingService,
    private edu: EducationService, private rel: RelationshipsService, private phone: PhoneService, private ix: InteractionsService, private reg: ModuleRegistry,
    private bridge: BridgeService, private time: TimeService, private jobs: JobsService, private inst: InstitutionsService) {}

  async onModuleInit() {
    await this.reg.load(builtinModules({ k: this.k, vitals: this.vitals, food: this.food, health: this.health, housing: this.housing, skills: this.skills, phone: this.phone }));

    // ---------- Game Bridge v1 bővítés ----------
    for (const t of LIFE_BRIDGE_TYPES) if (!BRIDGE_TYPES_V1.includes(t)) BRIDGE_TYPES_V1.push(t);
    const b = this.bridge;
    const src = (c: any) => (c.mode === 'MOCK' ? 'MOCK_ADAPTER' : 'GAME_BRIDGE');
    const prevState = b.extensions.CHARACTER_STATE;
    // jelenlétváltás: előbb lezárjuk az addigi (online/offline) szakasz életállapot-változását
    b.extensions.CHARACTER_STATE = async (c, ev, at) => { const { ch } = await b.target(c, ev.payload.characterId); await this.vitals.onPresence(ch.id); return prevState ? prevState(c, ev, at) : { recorded: true }; };
    b.extensions.DAMAGE = async (c, ev) => {
      const { ch } = await b.target(c, ev.payload.characterId); const p = ev.payload;
      return this.health.injure({ charId: ch.id, kind: String(p.kind || 'WOUND').toUpperCase(), bodyPart: p.bodyPart ? String(p.bodyPart).toUpperCase() : undefined, severity: Number(p.severity || 2), bleeding: !!p.bleeding,
        source: src(c), ref: String(p.damageId || (ev as any).eventId), x: p.x, y: p.y, address: p.address, title: p.title });
    };
    b.extensions.INTERACTION_START = async (c, ev) => {
      const { ch, user } = await b.target(c, ev.payload.characterId);
      return this.ix.start({ userId: user.id, role: user.role, charId: ch.id, code: String(ev.payload.code || ''), target: ev.payload.target || {}, key: String(ev.payload.requestId || (ev as any).eventId), source: src(c) });
    };
    b.extensions.INTERACTION_COMPLETE = async (c, ev) => { const { ch, user } = await b.target(c, ev.payload.characterId); return this.ix.complete({ userId: user.id, role: user.role, charId: ch.id, runId: String(ev.payload.runId || '') }); };
    b.extensions.INTERACTION_CANCEL = async (c, ev) => { const { ch } = await b.target(c, ev.payload.characterId); return this.ix.cancel({ charId: ch.id, runId: String(ev.payload.runId || '') }); };
    b.extensions.COURSE_PRACTICE = async (c, ev) => { const { ch } = await b.target(c, ev.payload.characterId); return this.edu.lesson(null, { characterId: ch.public_id, enrollment: String(ev.payload.enrollment || '') }, ch.id); };
    b.extensions.STAMINA_USE = async (c, ev) => {
      const { ch } = await b.target(c, ev.payload.characterId);
      const used = Math.min(50, Math.max(0, Number(ev.payload.amount || 0))); if (!used) throw bad('BRIDGE_PAYLOAD', 'amount 1–50.');
      return this.k.tx(async (t) => { const r = await this.vitals.apply(t, ch.id, { stamina: -used, fatigue: used / 20 }, 'BRIDGE', String((ev as any).eventId));
        if (!r.replayed) await this.skills.grant(t, ch.id, 'ALLOKEPESSEG', Math.round(used / 5), 'STAMINA', String((ev as any).eventId), 'Futás / megterhelés');
        return { stamina: r.vitals.stamina, replayed: r.replayed }; });
    };

    // ---------- ütemezett feladatok (idempotens) ----------
    this.time.handlers.LIFE_TICK = async () => ({ health: await this.health.tick(), divorces: await this.rel.finalizeDivorces(), certificatesExpired: await this.edu.expireCertificates(),
      expired: Number((await this.k.db.updateTable('interaction_runs').set({ status: 'EXPIRED', finished_at: new Date(), error: 'Időtúllépés' }).where('status', '=', 'STARTED').where('completes_at', '<', new Date(Date.now() - 10 * 60000)).executeTakeFirst()).numUpdatedRows) });
    this.time.handlers.UTILITY_BILLING = (p: any) => this.housing.billUtilities(p.period);
    this.time.planners.push(async (now) => {
      const slot = Math.floor(now.getTime() / 300000); const month = now.toISOString().slice(0, 7);
      const out: { kind: string; run_at: Date; payload: any; idem_key: string }[] = [{ kind: 'LIFE_TICK', run_at: now, payload: { slot }, idem_key: `life:tick:${slot}` }];
      // közüzemi díj = terhelés: csak ha az automatikus terhelés ÉS a közüzemi számlázás is be van kapcsolva, és nem visszamenőleg
      // (a bekapcsolás hónapját nem terheljük – csak a következő hónap elejétől, ugyanúgy, mint a többi havi díjat)
      if ((await this.k.int('auto_charges_enabled')) && (await this.k.int('utility_billing_enabled'))) {
        const since = await this.time.state('auto_charges_since');
        const runAt = new Date(`${month}-01T03:00:00Z`);
        if (since && new Date(String(since)) <= runAt) out.push({ kind: 'UTILITY_BILLING', run_at: runAt, payload: { period: month }, idem_key: `monthly:utility:${month}` });
      }
      return out;
    });

    // ---------- munkaügyi horgok ----------
    // munkaképtelen karakter nem kezdhet műszakot; lezárt műszak után (szerveroldalon mért idő/egység alapján) képességfejlődés
    const start0 = this.jobs.shiftStart.bind(this.jobs), end0 = this.jobs.shiftEnd.bind(this.jobs);
    this.jobs.shiftStart = async (contractId: string, source: any, at?: Date, extId?: string) => {
      const ct = await this.k.db.selectFrom('employment_contracts').select(['character_id']).where((eb: any) => eb.or([eb('public_id', '=', String(contractId).toUpperCase()), eb(sql`id::text`, '=', contractId)])).executeTakeFirst().catch(() => null);
      if (ct && (await this.health.incapacitated(ct.character_id))) throw conflict('INCAPACITATED', 'A munkavállaló orvosilag igazoltan munkaképtelen – nem kezdhet műszakot.');
      return start0(contractId, source, at, extId);
    };
    this.jobs.shiftEnd = async (contractId: string, o: any) => {
      const r = await end0(contractId, o);
      const ct = await this.k.db.selectFrom('employment_contracts').select(['job_code', 'character_id']).where('character_id', '=', r.characterId).where((eb: any) => eb.or([eb('public_id', '=', String(contractId).toUpperCase()), eb(sql`id::text`, '=', contractId)])).executeTakeFirst().catch(() => null);
      if (ct && r.minutes >= 10) {
        await this.k.tx(async (t) => { for (const s of JOB_SKILLS[ct.job_code] || []) await this.skills.grant(t, ct.character_id, s, Math.min(80, Math.round(r.minutes / 3) + Math.min(20, Number(o?.units || 0))), 'WORK_SHIFT', String(r.shiftId), ct.job_code); }).catch(() => null);
      }
      return r;
    };
    // intézményi felvétel képesítéshez kötése (beállítással; alap: ki)
    const hire0 = this.inst.hire.bind(this.inst);
    this.inst.hire = async (u: any, instId: string, d: any) => {
      const i = await this.k.db.selectFrom('institutions').select(['code']).where((eb: any) => eb.or([eb('public_id', '=', String(instId).toUpperCase()), eb('code', '=', String(instId).toUpperCase())])).executeTakeFirst().catch(() => null);
      const tg = await this.k.char(d.target).catch(() => null);
      if (i && tg) await this.edu.institutionRequirement(tg.id, i.code);
      return hire0(u, instId, d);
    };
  }
}
