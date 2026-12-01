import { Module } from '@nestjs/common';
import { BizModule } from '../biz/biz.module';
import { EconomyModule } from '../economy/economy.module';
import { AssetsModule } from '../assets/assets.module';
import { LifeModule } from '../life/life.module';
import { WorkforceModule } from '../workforce/wf.module';
import { UnderworldModule } from '../underworld/uw.module';
import { PoliceModule } from '../police/police.module';
import { StateModule } from '../state/state.module';
import { AutomotiveModule } from '../automotive/auto.module';
import { FivemAccountController, FivemAdapterController, FivemOwnerController } from './fivem.controller';
import { FivemService } from './fivem.service';

/** CORE 9.5 FiveM PREVIEW – fejlesztői tesztszerver-adapter (FIVEM_PREVIEW=on + megjelölt tesztadatbázis nélkül semmihez nem fér hozzá). */
@Module({
  imports: [BizModule, EconomyModule, AssetsModule, LifeModule, WorkforceModule, UnderworldModule, PoliceModule, StateModule, AutomotiveModule],
  controllers: [FivemAccountController, FivemAdapterController, FivemOwnerController],
  providers: [FivemService],
})
export class FivemModule {}
