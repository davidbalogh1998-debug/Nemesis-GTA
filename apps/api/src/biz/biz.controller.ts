import { Body, Controller, Get, Headers, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Public, RequirePerms } from '../common/auth.decorators';
import { forbidden } from '../common/errors';
import { config, mockAdapterAllowed } from '../config/config';
import { BizCore, SHOP_TYPES } from './core';
import { BusinessService, LICENSES } from './business.service';
import { ProductionService } from './production.service';
import { LogisticsService } from './logistics.service';
import { RetailService } from './retail.service';
import { JobsService } from './jobs.service';
import { BankService } from './bank.service';
import { GovService } from './gov.service';
import { StatsService } from './stats.service';
import { TimeService } from './time.service';
import { BridgeService, BRIDGE_API_VERSION } from './bridge.service';
import { CatalogService } from './catalog.service';
import * as D from './dto';

const P = 'assets.own' as const;

@ApiTags('businesses')
@Controller('businesses')
export class BusinessController {
  constructor(private s: BusinessService, private prod: ProductionService, private jobs: JobsService, private logi: LogisticsService, private k: BizCore) {}
  @Public() @Get('meta') meta() { return { licenses: LICENSES, legalForms: ['EV', 'KFT', 'BT', 'ZRT'], siteKinds: ['HQ', 'WAREHOUSE', 'FACTORY', 'SHOP', 'OFFICE', 'FARM'], shopTypes: SHOP_TYPES, gameTime: this.k.gameTime() }; }
  @Get('for-sale') forSale() { return this.s.forSale(); }
  @Get('free-locations') @RequirePerms(P) free() { return this.s.freeLocations(); }
  @Get() @RequirePerms(P) mine(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.mine(u, cid); }
  @Get('share-offers') @RequirePerms(P) offers(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.shareOffersFor(u, cid); }
  @Post('share-offers/:id') @HttpCode(200) @RequirePerms(P) decideShares(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.DecideDto) { return this.s.decideShares(u, id, d); }
  @Post() @HttpCode(200) @RequirePerms(P) found(@CurrentUser() u: AuthUser, @Body() d: D.FoundDto) { return this.s.found(u, d); }
  @Get(':id') @RequirePerms(P) detail(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.s.detail(u, cid, id); }
  @Get(':id/transactions') @RequirePerms(P) tx(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.s.transactions(u, cid, id); }
  @Get(':id/stock-movements') @RequirePerms(P) mv(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.s.stockMovements(u, cid, id); }
  @Post(':id/sites') @HttpCode(200) @RequirePerms(P) site(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.AddSiteDto) { return this.s.addSite(u, id, d); }
  @Post(':id/licenses') @HttpCode(200) @RequirePerms(P) lic(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.LicenseDto) { return this.s.buyLicense(u, id, d); }
  @Post(':id/capital') @HttpCode(200) @RequirePerms(P) cap(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.AmountKeyDto) { return this.s.capitalIn(u, id, d); }
  @Post(':id/dividend') @HttpCode(200) @RequirePerms(P) div(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.AmountKeyDto) { return this.s.dividend(u, id, d); }
  @Post(':id/share-offers') @HttpCode(200) @RequirePerms(P) offer(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.OfferSharesDto) { return this.s.offerShares(u, id, d); }
  @Post(':id/managers') @HttpCode(200) @RequirePerms(P) mgr(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ManagerDto) { return this.s.setManager(u, id, d); }
  @Post(':id/for-sale') @HttpCode(200) @RequirePerms(P) sale(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ForSaleDto) { return this.s.setForSale(u, id, { characterId: d.characterId, price: d.price ?? null }); }
  @Post(':id/buy') @HttpCode(200) @RequirePerms(P) buy(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.BuyBizDto) { return this.s.buyBusiness(u, id, d); }
  @Post(':id/dissolve') @HttpCode(200) @RequirePerms(P) dissolve(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CharKeyDto) { return this.s.dissolve(u, id, d); }
  // termelés
  @Post(':id/import') @HttpCode(200) @RequirePerms(P) imp(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ImportDto) { return this.prod.importRaw(u, id, d); }
  @Post(':id/production') @HttpCode(200) @RequirePerms(P) produce(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ProduceDto) { return this.prod.start(u, id, d); }
  @Get(':id/production') @RequirePerms(P) orders(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.prod.orders(u, cid, id); }
  // munkaerő
  @Get(':id/applications') @RequirePerms(P) apps(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.jobs.applicationsFor(u, id, cid); }
  @Post(':id/payroll') @HttpCode(200) @RequirePerms(P) payroll(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CharKeyDto) { return this.jobs.payrollFor(u, id, d); }
  @Get(':id/payroll') @RequirePerms(P) payrolls(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.jobs.payrolls(u, cid, id); }
  // fuvarozás
  @Post(':id/shipments') @HttpCode(200) @RequirePerms(P) ship(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ShipmentDto) { return this.logi.create(u, id, d); }
  @Get(':id/shipments') @RequirePerms(P) ships(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.logi.forBusiness(u, cid, id); }
}

@ApiTags('production')
@Controller('production')
export class ProductionController {
  constructor(private s: ProductionService) {}
  @Public() @Get('recipes') recipes() { return this.s.recipes(); }
  @Public() @Get('sources') sources() { return this.s.sources(); }
}

@ApiTags('shipments')
@Controller('shipments')
export class ShipmentsController {
  constructor(private s: LogisticsService) {}
  @Get('board') @RequirePerms(P) board() { return this.s.board(); }
  @Get(':id/history') @RequirePerms(P) hist(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.s.history(u, id, cid); }
  @Post(':id/accept') @HttpCode(200) @RequirePerms(P) accept(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.AcceptShipDto) { return this.s.accept(u, id, d); }
  @Post(':id/pickup') @HttpCode(200) @RequirePerms(P) pickup(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.PickupDto) { return this.s.pickup(u, id, d); }
  @Post(':id/deliver') @HttpCode(200) @RequirePerms(P) deliver(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.DeliverDto) { return this.s.deliver(u, id, d); }
  @Post(':id/receive') @HttpCode(200) @RequirePerms(P) receive(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ReceiveDto) { return this.s.receive(u, id, d); }
  @Post(':id/cancel') @HttpCode(200) @RequirePerms(P) cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CancelShipDto) { return this.s.cancel(u, id, d); }
}

@ApiTags('shops')
@Controller('shops')
export class ShopsController {
  constructor(private s: RetailService) {}
  @Public() @Get() list(@Query('type') type?: string) { return this.s.list({ type }); }
  @Get('receipts') @RequirePerms(P) receipts(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.myReceipts(u, cid); }
  @Post('open/:businessId') @HttpCode(200) @RequirePerms(P) open(@CurrentUser() u: AuthUser, @Param('businessId') bid: string, @Body() d: D.OpenShopDto) { return this.s.open(u, bid, d); }
  @Public() @Get(':id/products') products(@Param('id') id: string) { return this.s.products(id); }
  @Get(':id/report') @RequirePerms(P) report(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.s.report(u, id, cid); }
  @Post(':id/prices') @HttpCode(200) @RequirePerms(P) price(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.PriceDto) { return this.s.setPrice(u, id, { characterId: d.characterId, itemCode: d.itemCode, price: d.price ?? null }); }
  @Post(':id/buy') @HttpCode(200) @RequirePerms(P) buy(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.RetailBuyDto) { return this.s.buy(u, id, d); }
}

@ApiTags('jobs')
@Controller('jobs')
export class JobsController {
  constructor(private s: JobsService, private k: BizCore) {}
  @Public() @Get('types') types() { return this.s.types(); }
  @Public() @Get('postings') postings(@Query('job') job?: string, @Query('q') q?: string) { return this.s.postings({ job, q }); }
  @Post('postings') @HttpCode(200) @RequirePerms(P) post(@CurrentUser() u: AuthUser, @Body() d: D.PostingDto) { return this.s.createPosting(u, d); }
  @Post('postings/:id/close') @HttpCode(200) @RequirePerms(P) close(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CharDto) { return this.s.closePosting(u, id, d.characterId); }
  @Post('postings/:id/apply') @HttpCode(200) @RequirePerms(P) apply(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ApplyDto) { return this.s.apply(u, id, d); }
  @Get('applications') @RequirePerms(P) myApps(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.myApplications(u, cid); }
  @Post('applications/:id/decide') @HttpCode(200) @RequirePerms(P) decide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.OptDecideDto) { return this.s.decide(u, id, d); }
  @Get('mine') @RequirePerms(P) mine(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.mine(u, cid); }
  @Post('contracts/:id/end') @HttpCode(200) @RequirePerms(P) end(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.EndContractDto) { return this.s.endContract(u, id, d); }
  @Post('contracts/:id/promote') @HttpCode(200) @RequirePerms(P) promote(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CharDto) { return this.s.promote(u, id, d); }
  /**
   * Mock Game Adapter a webes tesztfelülethez: műszak kezdése / zárása – CSAK teszt-fiókkal (users.is_test) és BRIDGE_MOCK=on mellett.
   * Éles játékban a munkaidő kizárólag a Game Bridge-ből érkezhet.
   */
  @Post('mock-shift') @HttpCode(200) @RequirePerms(P) async mock(@CurrentUser() u: AuthUser, @Body() d: D.MockShiftDto) {
    if (!mockAdapterAllowed()) throw forbidden('BRIDGE_MOCK_DISABLED', 'A Mock Game Adapter ki van kapcsolva.');
    const usr = await this.k.db.selectFrom('users').select('is_test').where('id', '=', u.id).executeTakeFirstOrThrow();
    if (!usr.is_test) throw forbidden('MOCK_LIVE_ACCOUNT', 'A szimulált munkavégzés csak teszt-fiókkal használható.');
    const c = await this.k.myChar(u, d.characterId);
    const ct = await this.k.db.selectFrom('employment_contracts').select(['id', 'character_id']).where('public_id', '=', d.contractId.toUpperCase()).executeTakeFirst();
    if (!ct || ct.character_id !== c.id) throw forbidden('NOT_YOUR_CONTRACT', 'Ez nem a te munkaszerződésed.');
    return d.action === 'START' ? this.s.shiftStart(ct.id, 'MOCK_ADAPTER') : this.s.shiftEnd(ct.id, { units: d.units, minutes: d.minutes });
  }
}

@ApiTags('bank')
@Controller('bank')
export class BankController {
  constructor(private s: BankService) {}
  @Public() @Get('products') products() { return this.s.products(); }
  @Public() @Post('preview') @HttpCode(200) preview(@Body() d: D.LoanPreviewDto) { return this.s.preview(d); }
  @Get('mine') @RequirePerms(P) mine(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.mine(u, cid); }
  @Post('loans') @HttpCode(200) @RequirePerms(P) apply(@CurrentUser() u: AuthUser, @Body() d: D.LoanApplyDto) { return this.s.apply(u, d); }
  @Post('loans/:id/pay') @HttpCode(200) @RequirePerms(P) pay(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CharDto) { return this.s.payNext(u, id, d); }
  @Post('card') @HttpCode(200) @RequirePerms(P) card(@CurrentUser() u: AuthUser, @Body() d: D.CharDto) { return this.s.issueCard(u, d); }
  @Patch('card') @RequirePerms(P) cardUpd(@CurrentUser() u: AuthUser, @Body() d: D.CardDto) { return this.s.updateCard(u, d); }
}

@ApiTags('economy-stats')
@Controller('stats')
export class StatsController {
  constructor(private s: StatsService, private gov: GovService, private k: BizCore) {}
  @Public() @Get('overview') overview() { return this.s.overview(); }
  @Public() @Get('history') history() { return this.s.history(); }
  @Public() @Get('budget') budget(@Query('period') period?: string) { return this.gov.budget(period || new Date().toISOString().slice(0, 7)); }
  @Public() @Get('time') time() { return this.k.gameTime(); }
  @Get('taxes') @RequirePerms(P) taxes(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.gov.myTaxes(u, cid); }
}

/** Owner Control Center – gazdasági vezérlés. Minden módosító művelethez indoklás kell, és audit-naplóba kerül. */
@ApiTags('owner-economy')
@Controller('owner/economy')
export class OwnerEconomyController {
  constructor(private gov: GovService, private stats: StatsService, private time: TimeService, private bank: BankService, private cat: CatalogService, private bridge: BridgeService, private jobs: JobsService) {}
  @Get('anomalies') @RequirePerms('economy.read_all') anomalies() { return this.stats.anomalies(); }
  @Get('businesses') @RequirePerms('economy.read_all') businesses(@Query('q') q?: string) { return this.gov.businessesAdmin(q); }
  @Post('businesses/:id/status') @HttpCode(200) @RequirePerms('economy.manage') bizStatus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.BizStatusDto) { return this.gov.setBusinessStatus(u, id, d.status, d.reason); }
  @Get('catalog/:kind') @RequirePerms('economy.read_all') catList(@Param('kind') kind: string) { return this.cat.list(kind); }
  @Patch('catalog/:kind/:id') @RequirePerms('economy.manage') catPatch(@CurrentUser() u: AuthUser, @Param('kind') kind: string, @Param('id') id: string, @Body() d: D.CatalogPatchDto) { return this.cat.patch(u, kind, id, d.changes, d.reason); }
  @Post('catalog/:kind') @HttpCode(200) @RequirePerms('economy.manage') catCreate(@CurrentUser() u: AuthUser, @Param('kind') kind: string, @Body() d: D.CatalogCreateDto) { return this.cat.create(u, kind, d.data, d.reason); }
  @Get('bank') @RequirePerms('economy.read_all') bankSheet() { return this.bank.balanceSheet(); }
  @Post('bank/capitalize') @HttpCode(200) @RequirePerms('economy.manage') capitalize(@CurrentUser() u: AuthUser, @Body() d: D.CapitalizeDto) { return this.bank.capitalize(u, d); }
  @Patch('bank/:code') @RequirePerms('economy.manage') bankUpd(@CurrentUser() u: AuthUser, @Param('code') code: string, @Body() d: D.BankUpdateDto) { return this.bank.updateBank(u, code, d); }
  @Get('budget') @RequirePerms('economy.read_all') budget(@Query('period') period: string) { return this.gov.budget(period || new Date().toISOString().slice(0, 7)); }
  @Post('budget') @HttpCode(200) @RequirePerms('gov.spend') setBudget(@CurrentUser() u: AuthUser, @Body() d: D.BudgetDto) { return this.gov.setBudget(u, d); }
  @Get('procurements') @RequirePerms('economy.read_all') procs() { return this.gov.procurements(); }
  @Post('pay-business') @HttpCode(200) @RequirePerms('gov.spend') pay(@CurrentUser() u: AuthUser, @Body() d: D.GovPayDto) { return this.gov.payBusiness(u, d); }
  @Post('fine') @HttpCode(200) @RequirePerms('economy.charge') fine(@CurrentUser() u: AuthUser, @Body() d: D.FineDto) { return this.gov.fine(u, d); }
  @Post('business-tax') @HttpCode(200) @RequirePerms('taxes.run') bizTax(@CurrentUser() u: AuthUser, @Body() d: D.PeriodDto) { return this.gov.businessTax(d.period, u.id); }
  @Post('state-payroll') @HttpCode(200) @RequirePerms('jobs.manage') statePayroll(@CurrentUser() u: AuthUser, @Body() d: D.PeriodDto) { return this.jobs.runPayroll({ businessId: null }, u.id, `state-payroll:${d.period}`); }
  @Get('scheduler') @RequirePerms('economy.read_all') sched(@Query('status') status?: string) { return this.time.list(status); }
  @Post('scheduler/tick') @HttpCode(200) @RequirePerms('system.ops') async tick() { return { processed: await this.time.tick() }; }
  @Post('scheduler/:id/retry') @HttpCode(200) @RequirePerms('system.ops') retry(@Param('id') id: string) { return this.time.forceRun(Number(id)); }
  @Get('bridge') @RequirePerms('bridge.manage') bridgeClients() { return this.bridge.clients(); }
  @Get('bridge/events') @RequirePerms('bridge.manage') bridgeEvents() { return this.bridge.events(); }
  @Post('bridge/clients') @HttpCode(200) @RequirePerms('bridge.manage') bridgeCreate(@CurrentUser() u: AuthUser, @Body() d: D.BridgeClientDto) { return this.bridge.createClient(u, d); }
  @Post('bridge/clients/:key/disable') @HttpCode(200) @RequirePerms('bridge.manage') bridgeOff(@CurrentUser() u: AuthUser, @Param('key') key: string, @Body() d: D.BizStatusDto) { return this.bridge.setClientActive(u, key, d.status === 'ACTIVE', d.reason); }
}

/** Game Bridge v1 – HMAC-aláírt eseményfogadás (nem felhasználói JWT). */
@ApiTags('game-bridge')
@Controller('bridge/v1')
export class BridgeController {
  constructor(private s: BridgeService) {}
  @Get('info') @Public() info() { return { apiVersion: BRIDGE_API_VERSION, mockEnabled: mockAdapterAllowed(), liveEnabled: config.bridgeLiveEnabled,
    eventTypes: ['WORK_SHIFT_START', 'WORK_SHIFT_END', 'SHIPMENT_PICKUP', 'SHIPMENT_DELIVER', 'PRODUCTION_CHECK', 'RETAIL_PURCHASE', 'CHARACTER_STATE'],
    auth: 'X-Bridge-Key, X-Bridge-Timestamp, X-Bridge-Signature = hex(HMAC-SHA256(hex(SHA-256(secret)), `${timestamp}.${rawBody}`))' }; }
  @Post('events') @Public() @HttpCode(200) async event(@Req() req: any, @Headers() h: Record<string, any>, @Body() d: D.BridgeEventDto) {
    const client = await this.s.authenticate(h, req.rawBody);
    return this.s.handle(client, d);
  }
}
