import { Module } from '@nestjs/common';
import { AssetsModule } from '../assets/assets.module';
import { BizCore } from './core';
import { BusinessService } from './business.service';
import { ProductionService } from './production.service';
import { LogisticsService } from './logistics.service';
import { RetailService } from './retail.service';
import { JobsService } from './jobs.service';
import { BankService } from './bank.service';
import { GovService } from './gov.service';
import { StatsService } from './stats.service';
import { TimeService } from './time.service';
import { BridgeService } from './bridge.service';
import { CatalogService } from './catalog.service';
import { BankController, BridgeController, BusinessController, JobsController, OwnerEconomyController, ProductionController, ShipmentsController, ShopsController, StatsController } from './biz.controller';

/** CORE 3.0 – Living Economy: vállalkozások, munka, termelés, logisztika, kiskereskedelem, bank, adó/állam, statisztika, világidő, Game Bridge. */
@Module({
  imports: [AssetsModule],
  controllers: [BusinessController, ProductionController, ShipmentsController, ShopsController, JobsController, BankController, StatsController, OwnerEconomyController, BridgeController],
  providers: [BizCore, BusinessService, ProductionService, LogisticsService, RetailService, JobsService, BankService, GovService, StatsService, TimeService, BridgeService, CatalogService],
  exports: [TimeService, StatsService, JobsService, BridgeService, RetailService, BizCore, LogisticsService],
})
export class BizModule {}
