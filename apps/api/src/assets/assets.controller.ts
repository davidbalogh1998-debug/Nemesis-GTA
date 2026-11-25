import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthUser, ClientIp, CurrentUser, RequirePerms } from '../common/auth.decorators';
import { VehiclesService, COLORS } from './vehicles.service';
import { PropertiesService } from './properties.service';
import { InventoryService } from './inventory.service';
import { MarketService } from './market.service';
import { MapService, LOCATION_TYPES } from './map.service';
import { OwnerService } from '../owner/owner.service';
import { SettingsService } from '../common/settings.service';
import * as D from './dto';

@ApiTags('vehicles')
@Controller('vehicles')
export class VehiclesController {
  constructor(private s: VehiclesService, private settings: SettingsService) {}
  @Get('catalog') async catalog() { return { items: await this.s.catalog(), colors: COLORS, insuranceDaily: String(await this.settings.int('vehicle_insurance_daily')) }; }
  @Get() @RequirePerms('assets.own') mine(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.mine(u, cid); }
  @Get(':id') @RequirePerms('assets.own') get(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.s.get(u, cid, id); }
  @Post('buy') @HttpCode(200) @RequirePerms('assets.own') buy(@CurrentUser() u: AuthUser, @Body() d: D.BuyVehicleDto) { return this.s.buyFromDealer(u, d); }
  @Post(':id/gift') @HttpCode(200) @RequirePerms('assets.own') gift(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.GiftVehicleDto) { return this.s.gift(u, id, d); }
  @Post(':id/park') @HttpCode(200) @RequirePerms('assets.own') park(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ParkDto) { return this.s.park(u, id, d); }
  @Post(':id/insure') @HttpCode(200) @RequirePerms('assets.own') insure(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.InsureDto) { return this.s.insure(u, id, d); }
}

@ApiTags('properties')
@Controller('properties')
export class PropertiesController {
  constructor(private s: PropertiesService) {}
  @Get('for-sale') forSale(@Query('district') district?: string, @Query('kind') kind?: string, @Query('maxPrice') maxPrice?: string) { return this.s.forSale({ district, kind, maxPrice }); }
  @Get() @RequirePerms('assets.own') mine(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.mine(u, cid); }
  @Get('leases') @RequirePerms('assets.own') leases(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.leases(u, cid); }
  @Get(':id') @RequirePerms('assets.own') get(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.s.get(u, cid, id); }
  @Post(':id/buy') @HttpCode(200) @RequirePerms('assets.own') buy(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.BuyPropertyDto) { return this.s.buyFromState(u, id, d); }
  @Post(':id/utilities') @HttpCode(200) @RequirePerms('assets.own') util(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CharKeyDto) { return this.s.payUtilities(u, id, d); }
  @Post('leases/:id/pay') @HttpCode(200) @RequirePerms('assets.own') pay(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CharKeyDto) { return this.s.payRent(u, id, d); }
  @Post('leases/:id/end') @HttpCode(200) @RequirePerms('assets.own') end(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.EndLeaseDto) { return this.s.endLease(u, id, d); }
}

@ApiTags('inventory')
@Controller('inventory')
export class InventoryController {
  constructor(private s: InventoryService) {}
  @Get('catalog') catalog(@Query('shop') shop?: string) { return this.s.catalog(shop === '1').then((items) => ({ items })); }
  @Get() @RequirePerms('assets.own') view(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.view(u, cid); }
  @Get('history') @RequirePerms('assets.own') history(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.history(u, cid); }
  @Post('shop') @HttpCode(200) @RequirePerms('assets.own') shop(@CurrentUser() u: AuthUser, @Body() d: D.ShopBuyDto) { return this.s.shopBuy(u, d); }
  @Post('transfer') @HttpCode(200) @RequirePerms('assets.own') transfer(@CurrentUser() u: AuthUser, @Body() d: D.ItemTransferDto) { return this.s.transfer(u, d); }
}

@ApiTags('market')
@Controller('market')
export class MarketController {
  constructor(private s: MarketService) {}
  @Get('listings') @RequirePerms('assets.own') search(@CurrentUser() u: AuthUser, @Query() q: any) { return this.s.search(q, u); }
  @Get('my') @RequirePerms('assets.own') mine(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.mine(u, cid); }
  @Get('listings/:id') @RequirePerms('assets.own') get(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid?: string) { return this.s.get(u, id, cid); }
  @Post('listings') @RequirePerms('assets.own') create(@CurrentUser() u: AuthUser, @Body() d: D.CreateListingDto) { return this.s.create(u, d); }
  @Delete('listings/:id') @RequirePerms('assets.own') cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.s.cancel(u, id, cid); }
  @Post('listings/:id/buy') @HttpCode(200) @RequirePerms('assets.own') buy(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.BuyListingDto) { return this.s.buy(u, id, d); }
  @Post('listings/:id/offers') @RequirePerms('assets.own') offer(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.OfferDto) { return this.s.offer(u, id, d); }
  @Post('offers/:id') @HttpCode(200) @RequirePerms('assets.own') decide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.DecideOfferDto) { return this.s.decideOffer(u, id, d); }
}

@ApiTags('map')
@Controller('map')
export class MapController {
  constructor(private s: MapService) {}
  @Get('types') types() { return LOCATION_TYPES; }
  @Get('locations') list(@CurrentUser() u: AuthUser, @Query('characterId') cid?: string) { return this.s.list(u, cid); }
}

@ApiTags('owner-control-center')
@Controller('admin')
export class OwnerController {
  constructor(private owner: OwnerService, private settings: SettingsService, private map: MapService, private props: PropertiesService) {}
  @Get('owner/dashboard') @RequirePerms('economy.read_all') dashboard() { return this.owner.dashboard(); }
  @Get('settings') @RequirePerms('settings.read') allSettings() { return this.settings.all(); }
  @Get('settings/history') @RequirePerms('settings.read') settingsHistory(@Query('key') key?: string) { return this.settings.history(key); }
  @Patch('settings/:key') @RequirePerms('settings.edit') setSetting(@CurrentUser() u: AuthUser, @Param('key') key: string, @Body() d: D.SettingDto) { return this.settings.set(u.id, key, d.value, d.reason); }
  @Get('players/:userId/dossier') @RequirePerms('players.dossier') dossier(@CurrentUser() u: AuthUser, @Param('userId') id: string, @ClientIp() ip: string) { return this.owner.dossier(u, id, ip); }
  @Post('users/:userId/whitelist-revoke') @HttpCode(200) @RequirePerms('whitelist.revoke') revoke(@CurrentUser() u: AuthUser, @Param('userId') id: string, @Body() d: D.ReasonDto) { return this.owner.revokeWhitelist(u, id, d.reason); }
  @Get('economy/suspicious') @RequirePerms('economy.read_all') suspicious(@Query('hours') h?: string) { return this.owner.suspicious(Math.min(Math.max(+(h || 72), 1), 720)); }
  @Post('taxes/run') @HttpCode(200) @RequirePerms('taxes.run') tax(@CurrentUser() u: AuthUser, @Body() d: D.TaxRunDto) { return this.props.runTax(u, d.kind, d.period); }
  @Post('map/locations') @RequirePerms('map.edit') createLoc(@CurrentUser() u: AuthUser, @Body() d: D.LocationDto) { return this.map.create(u, d as any); }
  @Patch('map/locations/:id') @RequirePerms('map.edit') updateLoc(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.UpdateLocationDto) { return this.map.update(u, id, d as any); }
  @Delete('map/locations/:id') @RequirePerms('map.edit') deleteLoc(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('reason') reason: string) { return this.map.remove(u, id, reason); }
  @Get('map/locations/:id/history') @RequirePerms('map.read_all') locHistory(@Param('id') id: string) { return this.map.history(id); }
}
