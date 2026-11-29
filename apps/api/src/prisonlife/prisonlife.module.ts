import { Module, OnModuleInit } from '@nestjs/common';
import { LifeModule } from '../life/life.module';
import { StateModule } from '../state/state.module';
import { BizModule } from '../biz/biz.module';
import { ModuleRegistry } from '../life/sdk/registry.service';
import { TimeService } from '../biz/time.service';
import { PrisonLifeService, MOD } from './prisonlife.service';
import { PrisonLifeController, PrisonLifeOwnerController } from './prisonlife.controller';

@Module({
  imports: [LifeModule, StateModule, BizModule],
  controllers: [PrisonLifeController, PrisonLifeOwnerController],
  providers: [PrisonLifeService],
  exports: [PrisonLifeService],
})
export class PrisonLifeModule implements OnModuleInit {
  constructor(private reg: ModuleRegistry, private s: PrisonLifeService, private time: TimeService) {}
  async onModuleInit() {
    this.s.registerHooks();
    await this.reg.load([{
      manifest: { id: MOD, publicName: 'nemesis-prison-life', name: 'Börtönélet (Prison Life)', version: '7.1.0-dev',
        dependencies: { 'core.sdk': '^6.0.0-dev', 'life.vitals': '^6.0.0-dev', 'life.skills': '^6.0.0-dev', 'life.interactions': '^6.0.0-dev' },
        description: 'Börtönmunka, munkakörök, napi rutin, étkezés, pihenés, edzés, látogatás, ügyvéd, börtönbolt, fegyelmi, jó magaviselet, feltételes szabadság, szabadulás, rehabilitáció, visszailleszkedés, előélet.',
        events: { emits: ['PRISON_RELEASE', 'PRISON_LAWYER'], consumes: ['inmates.admit (justice ítélet)', 'inmates.release'] },
        permissions: ['life.use', 'ic:prison.guard', 'ic:prison.manage', 'crime.manage'],
        gameAdapter: { events: ['CHARACTER_STATE (jelenlét – ONLINE időszámítás)'], status: 'MOCK_ONLY', note: 'A fizikai fogvatartás és mozgáskorlátozás hiteles játékadaptert igényel.' },
        settings: ['prison_time_mode', 'prison_work_credit_pct', 'prison_good_conduct_pct', 'prison_good_conduct_min_conduct', 'prison_work_daily_max_min', 'prison_work_requires_presence', 'prison_routine_enforced',
          'prison_discipline_max_add_min', 'prison_commissary_daily_cap', 'prison_training_daily_max', 'reintegration_days', 'criminal_record_expunge_days'],
        tests: ['test/core71.e2e.spec.ts › Börtönélet', 'test/core71.e2e.spec.ts › Teljes RP-folyamat'],
        docs: 'docs/modulok/nemesis-prison-life.md' },
      register: (ctx) => { for (const code of ['BORTON_ETKEZES', 'BORTON_PIHENES', 'BORTON_EDZES', 'BORTON_MUNKA', 'BORTON_PROGRAM']) ctx.interactions.register(code, this.s.handler(code)); },
    }]);
    this.time.handlers.PRISON_LIFE_TICK = () => this.s.tick();
    this.time.planners.push(async (now) => { const slot = Math.floor(now.getTime() / 300000); return [{ kind: 'PRISON_LIFE_TICK', run_at: now, payload: { slot }, idem_key: `prison-life:tick:${slot}` }]; });
  }
}
