import { ADAPTER_OPS, uiOpsPublic } from './ui-ops';
import { Body, Controller, Get, Headers, HttpCode, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Public, RequirePerms } from '../common/auth.decorators';
import { FivemService } from './fivem.service';

/** Webes fiókpárosítás (felhasználói JWT) */
@ApiTags('fivem')
@Controller('fivem')
export class FivemAccountController {
  constructor(private s: FivemService) {}
  @Get('link') link(@CurrentUser() u: AuthUser) { return this.s.linkStatus(u); }
  @Post('pair-code') @HttpCode(200) code(@CurrentUser() u: AuthUser) { return this.s.pairCode(u); }
  @Post('unlink') @HttpCode(200) unlink(@CurrentUser() u: AuthUser) { return this.s.unlink(u); }
  /** CORE 13.0: a NUI engedélylistája (a böngészős NUI-előnézetnek és a dokumentációnak) – csak bejelentkezve, titkot nem tartalmaz */
  @Get('ui-ops') uiOps() { return { items: uiOpsPublic(), adapterOps: ADAPTER_OPS }; }
}

/** FiveM-szerver → API (HMAC-aláírt, FIVEM_DEV kliens). A játékos kliense ezt SOHA nem hívja közvetlenül. */
@ApiTags('fivem-adapter')
@Controller('fivem/v1')
export class FivemAdapterController {
  constructor(private s: FivemService) {}
  private c(req: any, h: Record<string, any>) { return this.s.auth(h, req.rawBody); }
  @Post('info') @Public() @HttpCode(200) async info(@Req() r: any, @Headers() h: any) { await this.c(r, h); return this.s.info(); }
  @Post('connect') @Public() @HttpCode(200) async connect(@Req() r: any, @Headers() h: any, @Body() d: any) { return this.s.connect(await this.c(r, h), d); }
  @Post('pair') @Public() @HttpCode(200) async pair(@Req() r: any, @Headers() h: any, @Body() d: any) { return this.s.pair(await this.c(r, h), d); }
  @Post('select') @Public() @HttpCode(200) async select(@Req() r: any, @Headers() h: any, @Body() d: any) { return this.s.select(await this.c(r, h), d); }
  @Post('heartbeat') @Public() @HttpCode(200) async hb(@Req() r: any, @Headers() h: any, @Body() d: any) { return this.s.heartbeat(await this.c(r, h), d); }
  @Post('end') @Public() @HttpCode(200) async end(@Req() r: any, @Headers() h: any, @Body() d: any) { return this.s.end(await this.c(r, h), d); }
  @Post('action') @Public() @HttpCode(200) async action(@Req() r: any, @Headers() h: any, @Body() d: any) { return this.s.action(await this.c(r, h), d); }
}

@ApiTags('owner')
@Controller('owner/fivem')
export class FivemOwnerController {
  constructor(private s: FivemService) {}
  @Get('overview') @RequirePerms('bridge.manage') overview() { return this.s.overview(); }
}
