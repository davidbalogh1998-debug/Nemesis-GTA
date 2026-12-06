import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Public, RequirePerms } from '../common/auth.decorators';
import { Vehicle2Service } from './vehicle2.service';
import { TradeService } from './trade.service';
import { EnergyService } from './energy.service';
import { RoadsService } from './roads.service';
import { CatalogService } from './catalog.service';

const U = 'assets.own';
/** CORE 10.0 AUTOMOTIVE – játékos- és webes végpontok (a fizikai lépéseket – vezetés, tankolás, útdíj – a játékadapter jelenti) */
@ApiTags('automotive')
@Controller('auto')
export class AutoController {
  constructor(private v: Vehicle2Service, private tr: TradeService, private en: EnergyService, private rd: RoadsService, private cat: CatalogService) {}
  // katalógus (nyilvános)
  @Get('catalog') @Public() catalog(@Query() q: any) { return this.cat.list(q); }
  @Get('plates') @Public() plates() { return this.cat.plates(); }
  @Get('stats') @Public() stats() { return this.cat.stats(); }
  @Get('stations') @Public() stations() { return this.en.list(); }
  @Get('used') @Public() used() { return this.tr.usedList(); }
  @Get('parking/zones') @Public() zones() { return this.rd.zones(); }
  @Get('parts') @Public() parts() { return this.v.partsCatalog(); }
  // járműveim, állapot, szervizkönyv
  @Get('vehicles') @RequirePerms(U) mine(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.v.mine(u, cid); }
  @Get('vehicles/:id') @RequirePerms(U) one(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.v.detail(u, cid, id); }
  @Get('keys') @RequirePerms(U) keys(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.v.keys(u, cid); }
  @Post('vehicles/:id/keys') @HttpCode(200) @RequirePerms(U) keyCopy(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.v.keyCopy(u, id, d); }
  @Post('keys/:id/revoke') @HttpCode(200) @RequirePerms(U) keyRevoke(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.v.keyRevoke(u, id, d); }
  @Post('vehicles/:id/lock') @HttpCode(200) @RequirePerms(U) lock(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.v.lock(u, id, d); }
  // kereskedelem és finanszírozás
  @Post('dealer/buy') @HttpCode(200) @RequirePerms(U) buy(@CurrentUser() u: AuthUser, @Body() d: any) { return this.tr.buyNew(u, d); }
  @Post('used/:id/buy') @HttpCode(200) @RequirePerms(U) buyUsed(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.tr.buyUsed(u, id, d); }
  @Post('test-drive') @HttpCode(200) @RequirePerms(U) test(@CurrentUser() u: AuthUser, @Body() d: any) { return this.tr.testDrive(u, d); }
  @Post('rent') @HttpCode(200) @RequirePerms(U) rent(@CurrentUser() u: AuthUser, @Body() d: any) { return this.tr.rent(u, d); }
  @Post('rent/:id/return') @HttpCode(200) @RequirePerms(U) rentReturn(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.tr.rentReturn(u, id, d); }
  @Get('contracts') @RequirePerms(U) contracts(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.tr.contracts(u, cid); }
  @Post('contracts/:id/pay') @HttpCode(200) @RequirePerms(U) pay(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.tr.payNext(u, id, d); }
  @Post('contracts/:id/prepay') @HttpCode(200) @RequirePerms(U) prepay(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.tr.prepay(u, id, d); }
  @Post('contracts/:id/buyout') @HttpCode(200) @RequirePerms(U) buyout(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.tr.buyout(u, id, d); }
  @Post('vehicles/:id/scrap') @HttpCode(200) @RequirePerms(U) scrap(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.tr.scrap(u, id, d); }
  @Post('starter-lease') @HttpCode(200) @RequirePerms(U) starter(@CurrentUser() u: AuthUser, @Body() d: any) { return this.tr.starterLease(u, d); }
  // üzemanyag (tankolás csak adapterből – itt a játékos-kút regisztrálása)
  @Post('stations') @HttpCode(200) @RequirePerms(U) station(@CurrentUser() u: AuthUser, @Body() d: any) { return this.en.register(u, d); }
  // parkolás, matrica, útdíj, biztosítás
  @Post('parking/start') @HttpCode(200) @RequirePerms(U) pStart(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rd.parkStart(u, d); }
  @Post('parking/stop') @HttpCode(200) @RequirePerms(U) pStop(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rd.parkStop(u, d); }
  @Post('parking/permit') @HttpCode(200) @RequirePerms(U) permit(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rd.permit(u, d); }
  @Post('vignette') @HttpCode(200) @RequirePerms(U) vignette(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rd.vignette(u, d); }
  @Post('toll/pay') @HttpCode(200) @RequirePerms(U) toll(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rd.payTollDebts(u, d); }
  @Get('vehicles/:id/insurance-quote') @RequirePerms(U) quote(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.rd.quote(u, cid, id); }
  @Post('casco') @HttpCode(200) @RequirePerms(U) casco(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rd.casco(u, d); }
  @Post('claims') @HttpCode(200) @RequirePerms(U) claim(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rd.claim(u, d); }
}

/** tulajdonosi felület: katalógus, használt készlet, állami kút, kezdőautó-keret, km-óra-korrekció (indoklással, auditnaplóval) */
@ApiTags('owner')
@Controller('owner/auto')
export class AutoOwnerController {
  constructor(private v: Vehicle2Service, private tr: TradeService, private en: EnergyService, private cat: CatalogService) {}
  @Patch('models/:code') @RequirePerms('economy.manage') model(@CurrentUser() u: AuthUser, @Param('code') code: string, @Body() d: any) { return this.cat.update(u, code, d); }
  @Post('models') @HttpCode(200) @RequirePerms('economy.manage') create(@CurrentUser() u: AuthUser, @Body() d: any) { return this.cat.create(u, d); }
  @Post('used-stock') @HttpCode(200) @RequirePerms('economy.manage') stock(@CurrentUser() u: AuthUser, @Body() d: any) { return this.tr.seedUsedStock(u, d); }
  @Post('stations') @HttpCode(200) @RequirePerms('economy.manage') station(@CurrentUser() u: AuthUser, @Body() d: any) { return this.en.ownerCreate(u, d); }
  @Post('starter-budget') @HttpCode(200) @RequirePerms('economy.manage') budget(@CurrentUser() u: AuthUser, @Body() d: any) { return this.tr.starterBudget(u, d); }
  @Post('vehicles/:id/odometer') @HttpCode(200) @RequirePerms('economy.manage') odo(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.v.odometerCorrection(u, id, d); }
  @Post('tick') @HttpCode(200) @RequirePerms('economy.manage') tick() { return this.tr.tick(); }
  @Post('fuel-delivery') @HttpCode(200) @RequirePerms('economy.manage') deliver() { return this.en.deliverState(); }
}
