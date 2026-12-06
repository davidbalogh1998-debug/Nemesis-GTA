import { Module, OnModuleInit } from '@nestjs/common';
import { AutomotiveModule } from '../automotive/auto.module';
import { HuController, HuOwnerController } from './hu.controller';
import { HuService } from './hu.service';
import { FivemAssetHooks } from './hooks';

/** CORE 11.0 – HUNGARIAN ASSETS (platformfüggetlen mag). A FiveM-csomagok (fivem/resources/[nemesis-assets]) ezt az API-t hívják. */
@Module({ imports: [AutomotiveModule], controllers: [HuController, HuOwnerController], providers: [HuService], exports: [HuService] })
export class HungarianModule implements OnModuleInit {
  constructor(private s: HuService) {}
  onModuleInit() { FivemAssetHooks.manifest = () => this.s.fivemManifest(); FivemAssetHooks.uniformCheck = (c, i) => this.s.uniformCheck(c, i); }
}
