import { Module } from '@nestjs/common';
import { AssetsCore } from './core.service';
import { VehiclesService } from './vehicles.service';
import { PropertiesService } from './properties.service';
import { InventoryService } from './inventory.service';
import { MarketService } from './market.service';
import { MapService } from './map.service';
import { OwnerService } from '../owner/owner.service';
import { InventoryController, MapController, MarketController, OwnerController, PropertiesController, VehiclesController } from './assets.controller';

/** CORE 2.0 – tulajdonrendszer: járművek, ingatlanok, bérletek, inventory, piactér, térképi helyszínek, Owner Control Center. */
@Module({
  controllers: [VehiclesController, PropertiesController, InventoryController, MarketController, MapController, OwnerController],
  providers: [AssetsCore, VehiclesService, PropertiesService, InventoryService, MarketService, MapService, OwnerService],
  exports: [AssetsCore, PropertiesService, InventoryService, MapService, VehiclesService],
})
export class AssetsModule {}
