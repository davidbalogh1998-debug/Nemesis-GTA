import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { DbModule } from './db/db.module';
import { CommonModule } from './common/common.module';
import { AuthModule } from './auth/auth.module';
import { AuthGuard } from './common/auth.guard';
import { EconomyModule } from './economy/economy.module';
import { CharactersModule } from './characters/characters.module';
import { WhitelistModule } from './whitelist/whitelist.module';
import { AdminModule } from './admin/admin.module';
import { HealthController } from './health/health.controller';
import { AssetsModule } from './assets/assets.module';
import { BizModule } from './biz/biz.module';
import { StateModule } from './state/state.module';
import { ConnectModule } from './connect/connect.module';
import { LifeModule } from './life/life.module';
import { UnderworldModule } from './underworld/uw.module';
import { PrisonLifeModule } from './prisonlife/prisonlife.module';
import { PoliceModule } from './police/police.module';
import { WorkforceModule } from './workforce/wf.module';
import { FivemModule } from './fivem/fivem.module';
import { AutomotiveModule } from './automotive/auto.module';
import { WorldModule } from './world/world.module';
import { HungarianModule } from './hungarian/hu.module';

@Module({
  imports: [ScheduleModule.forRoot(), DbModule, CommonModule, AuthModule, EconomyModule, CharactersModule, WhitelistModule, AdminModule, AssetsModule, BizModule, StateModule, ConnectModule, LifeModule, UnderworldModule, PrisonLifeModule, PoliceModule, WorkforceModule, AutomotiveModule, HungarianModule, WorldModule, FivemModule],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
