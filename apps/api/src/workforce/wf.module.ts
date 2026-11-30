import { Module, OnModuleInit } from '@nestjs/common';
import { LifeModule } from '../life/life.module';
import { StateModule } from '../state/state.module';
import { BizModule } from '../biz/biz.module';
import { AssetsModule } from '../assets/assets.module';
import { ModuleRegistry } from '../life/sdk/registry.service';
import { TimeService } from '../biz/time.service';
import { JobsService } from '../biz/jobs.service';
import { BridgeService, BRIDGE_TYPES_V1 } from '../biz/bridge.service';
import { TrafficService } from '../police/traffic.service';
import { bad } from '../common/errors';
import { WfCore } from './wf.core';
import { JobEngine } from './engine.service';
import { TransportService } from './transport.service';
import { TechnicalService } from './technical.service';
import { ResourceService } from './resources.service';
import { CommercialService } from './commercial.service';
import { PublicSvcService } from './publicsvc.service';
import { Business2Service } from './business2.service';
import { DemandService } from './demand.service';
import { WorkController, WorkOwnerController } from './wf.controller';

export const WF_BRIDGE_TYPES = ['WORK_PRESENCE', 'WORK_ACTIVITY', 'WORK_EVENT', 'BUS_STOP'];
const V = '9.0.0-dev', T = 'test/core90.e2e.spec.ts';

@Module({
  imports: [LifeModule, StateModule, BizModule, AssetsModule],
  controllers: [WorkController, WorkOwnerController],
  providers: [WfCore, JobEngine, TransportService, TechnicalService, ResourceService, CommercialService, PublicSvcService, Business2Service, DemandService],
  exports: [WfCore, JobEngine, TransportService],
})
export class WorkforceModule implements OnModuleInit {
  constructor(private reg: ModuleRegistry, private time: TimeService, private bridge: BridgeService, private c: WfCore, private e: JobEngine, private tr: TransportService,
    private rs: ResourceService, private co: CommercialService, private b2: Business2Service, private dm: DemandService) {}
  async onModuleInit() {
    // SDK-manifesztek: a szakmák egyetlen forrása a wf_professions tábla (scripts/workforce/professions.py → 0033)
    const profs = await this.c.db.selectFrom('wf_professions').selectAll().orderBy('code').execute().catch(() => [] as any[]);
    const base = [
      { id: 'wf.core', pub: 'nemesis-job-engine', name: 'NEMESIS Job Engine (munkavégzési keretrendszer)', deps: ['core.sdk'], desc: 'Álláskeresés, hirdetés, jelentkezés, szerződés, próbaidő, teljes/rész/alkalmi munka, műszak és jelenlét (adapterrel), feladatkiosztás, állapotgépek, teljesítménymérés, óra- és darabbér, jutalék, prémium, előléptetés, felmondás, elbocsátás, szabadság, eszközkiadás.', ad: ['WORK_PRESENCE {characterId, contract}', 'WORK_ACTIVITY {characterId, minutes, activity}', 'WORK_EVENT {characterId, task, event, data}'] },
      { id: 'wf.business', pub: 'nemesis-business-2', name: 'NEMESIS Business 2.0', deps: ['wf.core'], desc: 'Szerepkörök, flotta és eszközök, CRM, árajánlat, virtuális számlázás, kintlévőség, beszerzés, raktári bevételezés, keretszerződés, eredménykimutatás, csődeljárás.', ad: [] },
      { id: 'wf.demand', pub: 'nemesis-npc-demand', name: 'Keresletvezérelt NPC-megrendelések', deps: ['wf.core', 'wf.business'], desc: 'Fedezett (kincstári keret + adó-újrahasznosítás), letétes, napi plafonnal korlátozott NPC-megrendelésgenerátor – nem teremt pénzt.', ad: [] },
    ];
    await this.reg.load([
      ...base.map((m) => ({ manifest: { id: m.id, publicName: m.pub, name: m.name, version: V, dependencies: Object.fromEntries(m.deps.map((x) => [x, x === 'core.sdk' ? '^6.0.0-dev' : '^9.0.0-dev'])), description: m.desc,
        events: { emits: [], consumes: [] }, permissions: ['life.use', 'economy.manage'], gameAdapter: { events: m.ad, status: m.ad.length ? 'MOCK_ONLY' : 'NONE' }, settings: [], tests: [T], docs: `docs/modulok/${m.pub}.md` }, register: () => {} })),
      ...profs.map((p: any) => {
        const ad = Object.values(p.task_kinds || {}).flatMap((k: any) => Object.keys(k.adapter || {}));
        const pub = `nemesis-${String(p.module_id).replace(/^wf\./, 'wf-')}`;
        return { manifest: { id: p.module_id, publicName: pub, name: `Szakma: ${p.name}`, version: V, dependencies: { 'wf.core': '^9.0.0-dev' }, description: p.description || p.name,
          events: { emits: [], consumes: [] }, permissions: ['life.use', `ic:work.${String(p.code).toLowerCase()}`],
          gameAdapter: { events: [...new Set(ad)].map((x) => `WORK_EVENT ${x}`), status: ad.length ? 'MOCK_ONLY' : 'NONE', note: ad.length ? 'Nem működő GTA VI script – csak Mock adapterrel, elkülönített tesztkörnyezetben tesztelve.' : undefined },
          settings: [], tests: [T], docs: `docs/modulok/${pub}.md` }, register: () => {} };
      }),
    ] as any);

    // horgok a meglévő rendszerekbe (statikus – körkörös DI nélkül)
    JobsService.extras.collect = (t, ids) => this.e.payrollExtras(t, ids);
    JobsService.extras.markPaid = (t, items, cid, ps) => this.e.markPaid(t, items, cid, ps);
    TrafficService.towHook = (t, o) => this.tr.policeTow(t, o);

    // Game Bridge v1 bővítés – a Mock kliens csak teszt-fiókra hathat (BridgeService.target)
    for (const x of WF_BRIDGE_TYPES) if (!BRIDGE_TYPES_V1.includes(x)) BRIDGE_TYPES_V1.push(x);
    const b = this.bridge, src = (cl: any) => (cl.mode === 'MOCK' ? 'MOCK_ADAPTER' : 'GAME_BRIDGE') as 'MOCK_ADAPTER' | 'GAME_BRIDGE';
    b.extensions.WORK_PRESENCE = async (cl, ev) => { const { ch } = await b.target(cl, ev.payload?.characterId); return this.e.presence(ch.id, { contract: ev.payload.contract }, src(cl)); };
    b.extensions.WORK_ACTIVITY = async (cl, ev, at) => { const { ch } = await b.target(cl, ev.payload?.characterId); return this.e.activity(ch.id, { minutes: Number(ev.payload.minutes || 1), activity: ev.payload.activity, at: at.toISOString() }, src(cl)); };
    b.extensions.WORK_EVENT = async (cl, ev) => {
      const { ch } = await b.target(cl, ev.payload?.characterId); const p = ev.payload;
      if (!p.task || !p.event) throw bad('BRIDGE_PAYLOAD', 'task és event kötelező.');
      return this.e.adapterEvent(ch.id, { task: String(p.task), event: String(p.event), data: p.data || {} }, src(cl));
    };
    b.extensions.BUS_STOP = async (cl, ev) => {
      const { ch } = await b.target(cl, ev.payload?.characterId); const p = ev.payload;
      if (!p.trip || !p.stop) throw bad('BRIDGE_PAYLOAD', 'trip és stop kötelező.');
      return this.tr.busStop(ch.id, { trip: String(p.trip), stop: String(p.stop), boarded: Number(p.boarded || 0) });
    };

    // ütemezett feladatok (idempotens kulcsokkal)
    this.time.handlers.WF_TICK = async () => ({ sweep: await this.e.sweep(), notice: await this.e.noticeSweep(), expired: await this.dm.expire() });
    this.time.handlers.WF_DAILY = async (p: any) => {
      const day = p?.day || new Date().toISOString().slice(0, 10);
      return { recycle: await this.dm.recycleTax(day), demand: await this.dm.generate(day), overdue: await this.b2.overdueSweep(), insolvency: await this.b2.insolvencySweep(),
        security: await this.co.securityBilling(), regen: (await this.rs.regen(), true) };
    };
    this.time.planners.push(async (now) => {
      const slot = Math.floor(now.getTime() / 60000), day = now.toISOString().slice(0, 10);
      return [{ kind: 'WF_TICK', run_at: now, payload: { slot }, idem_key: `wf:tick:${slot}` }, { kind: 'WF_DAILY', run_at: now, payload: { day }, idem_key: `wf:daily:${day}` }];
    });
  }
}
