import { Global, Module } from '@nestjs/common';
import { EconomyService } from './economy.service';
import { LedgerService } from './ledger.service';
import { AdminEconomyController, EconomyController } from './economy.controller';
@Global()
@Module({ controllers: [EconomyController, AdminEconomyController], providers: [EconomyService, LedgerService], exports: [EconomyService, LedgerService] })
export class EconomyModule {}
