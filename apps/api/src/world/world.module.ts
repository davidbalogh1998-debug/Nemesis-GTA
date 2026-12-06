import { Module, OnModuleInit } from '@nestjs/common';
import { AutomotiveModule } from '../automotive/auto.module';
import { FivemAssetHooks } from '../hungarian/hooks';
import { WorldController, WorldOwnerController } from './world.controller';
import { WorldService } from './world.service';
import { WorldEditorService } from './world.editor.service';

/** CORE 12.0 – HUNGARIAN WORLD: helyszínek, épületek, intézményi és kereskedelmi arculat, reklámmotor, világszerkesztő */
@Module({ imports: [AutomotiveModule], controllers: [WorldController, WorldOwnerController], providers: [WorldService, WorldEditorService], exports: [WorldService, WorldEditorService] })
export class WorldModule implements OnModuleInit {
  constructor(private s: WorldService, private e: WorldEditorService) {}
  onModuleInit() {
    FivemAssetHooks.world = () => this.e.fivemWorld();
    FivemAssetHooks.worldAds = async () => ({ items: (await this.s.liveAds({})).items.filter((a: any) => a.game_display === 'FIVEM_TEXTURED_MARKER') });
    FivemAssetHooks.worldUse = (u, cid, b, p) => this.s.use(u, b, { characterId: cid, point: p });
  }
}
