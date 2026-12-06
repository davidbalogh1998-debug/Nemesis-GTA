import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Post, Put, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { existsSync, readFileSync } from 'fs';
import { AuthUser, CurrentUser, Public, RequirePerms } from '../common/auth.decorators';
import { assetPath } from '../hungarian/paths';
import { WorldService } from './world.service';
import { WorldEditorService } from './world.editor.service';

/** CORE 12.0 – Hungarian World: nyilvános katalógus, helyszínkereső, épülethasználat, reklám, cégarculat */
@ApiTags('world')
@Controller('world')
export class WorldController {
  constructor(private s: WorldService, private e: WorldEditorService) {}
  @Get('places') @Public() places(@Query() q: any) { return this.s.places(q); }
  @Get('places/:code') @Public() place(@Param('code') c: string) { return this.s.place(c); }
  @Get('buildings') @Public() buildings(@Query() q: any) { return this.s.buildings(q); }
  @Get('buildings/:code') @Public() building(@Param('code') c: string) { return this.s.building(c); }
  @Post('buildings/:code/use') @HttpCode(200) @RequirePerms('assets.own') use(@CurrentUser() u: AuthUser, @Param('code') c: string, @Body() d: any) { return this.s.use(u, c, d); }
  @Get('institutions') @Public() institutions() { return this.s.institutions(); }
  @Get('brands') @Public() brands(@Query() q: any) { return this.s.retailBrands(q); }
  @Get('ads/surfaces') @Public() surfaces(@Query() q: any) { return this.s.surfaces(q); }
  @Get('ads/live') @Public() live(@Query() q: any) { return this.s.liveAds(q); }
  @Get('ads/mine') @RequirePerms('assets.own') mine(@CurrentUser() u: AuthUser, @Query() q: any) { return this.s.myAds(u, q); }
  @Post('ads') @HttpCode(200) @RequirePerms('assets.own') ad(@CurrentUser() u: AuthUser, @Body() d: any) { return this.s.createAd(u, d); }
  @Post('ads/:id/withdraw') @HttpCode(200) @RequirePerms('assets.own') withdraw(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.s.withdrawAd(u, id, d); }
  @Post('brandings') @HttpCode(200) @RequirePerms('assets.own') branding(@CurrentUser() u: AuthUser, @Body() d: any) { return this.s.requestBranding(u, d); }
  @Get('version') @Public() async version() { const v = await this.e.latestPublished(); return v ? { version: v.version, publishedAt: v.created_at, note: v.note } : { version: null }; }
  /** grafikai fájl kiszolgálása: csak a nyilvántartásban szereplő, ENGEDÉLYEZETT eszköz, a nyilvántartott fájllistából (útvonal-manipuláció kizárva) */
  @Get('files/:id/:file') @Public() async file(@Param('id') id: string, @Param('file') file: string, @Res() res: any) {
    if (!/^H[UW]-[A-Z0-9_-]{2,60}$/.test(id) || !/^[a-z0-9_.-]{2,60}\.(png|svg)$/.test(file)) throw new NotFoundException();
    const a = await this.s.db.selectFrom('asset_registry').select(['enabled', 'files']).where('id', '=', id).executeTakeFirst();
    if (!a || !a.enabled) throw new NotFoundException();
    const f = (a.files as any[]).find((x) => String(x.path).split('/').pop() === file); if (!f) throw new NotFoundException();
    const p = assetPath(String(f.path)); if (!existsSync(p)) throw new NotFoundException();
    res.setHeader('Content-Type', file.endsWith('.svg') ? 'image/svg+xml' : 'image/png'); res.setHeader('Cache-Control', 'public, max-age=300'); res.setHeader('X-Content-Type-Options', 'nosniff');
    if (file.endsWith('.svg')) res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
    res.send(readFileSync(p));
  }
}

/** CORE 12.0 – Hungarian World Editor (tulajdonosi): a webes szerkesztő NEM módosítja a játék fizikai világát */
@ApiTags('owner-world')
@Controller('owner/world')
export class WorldOwnerController {
  constructor(private s: WorldService, private e: WorldEditorService) {}
  @Get('layers') @RequirePerms('world.edit') layers(@Query() q: any) { return this.e.layers(q); }
  @Get('validate') @RequirePerms('world.edit') validate() { return this.e.validate(); }
  @Post('publish') @HttpCode(200) @RequirePerms('world.publish') publish(@CurrentUser() u: AuthUser, @Body() d: any) { return this.e.publish(u, d); }
  @Get('versions') @RequirePerms('world.edit') versions() { return this.e.versions(); }
  @Post('versions/:v/restore') @HttpCode(200) @RequirePerms('world.publish') restore(@CurrentUser() u: AuthUser, @Param('v') v: string, @Body() d: any) { return this.e.restore(u, Number(v), d); }
  @Get('export') @RequirePerms('world.edit') exp() { return this.e.exportWorld(); }
  @Post('import') @HttpCode(200) @RequirePerms('world.publish') imp(@CurrentUser() u: AuthUser, @Body() d: any) { return this.e.importWorld(u, d); }
  @Get('log') @RequirePerms('world.edit') log(@Query() q: any) { return this.e.changeLog(q); }
  @Get('ads') @RequirePerms('world.moderate') ads(@Query() q: any) { return this.e.adsForModeration(q); }
  @Post('ads/:id/decide') @HttpCode(200) @RequirePerms('world.moderate') decideAd(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.decideAd(u, id, d); }
  @Get('brandings') @RequirePerms('world.moderate') brandings(@Query() q: any) { return this.e.brandings(q); }
  @Post('brandings/:id/decide') @HttpCode(200) @RequirePerms('world.moderate') decideBranding(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.decideBranding(u, id, d); }
  // az általános (:entity) útvonalak a konkrétak UTÁN – különben a „publish”, „import” is ide futna
  @Post(':entity') @HttpCode(200) @RequirePerms('world.edit') create(@CurrentUser() u: AuthUser, @Param('entity') ent: string, @Body() d: any) { return this.e.upsert(u, ent, null, d); }
  @Put(':entity/:code') @RequirePerms('world.edit') update(@CurrentUser() u: AuthUser, @Param('entity') ent: string, @Param('code') c: string, @Body() d: any) { return this.e.upsert(u, ent, c, d); }
  @Delete(':entity/:code') @RequirePerms('world.edit') retire(@CurrentUser() u: AuthUser, @Param('entity') ent: string, @Param('code') c: string, @Body() d: any) { return this.e.retire(u, ent, c, d); }
  @Put(':entity/:code/platform') @RequirePerms('world.edit') platform(@CurrentUser() u: AuthUser, @Param('entity') ent: string, @Param('code') c: string, @Body() d: any) { return this.e.setPlatformMap(u, ent, c, d); }
}
