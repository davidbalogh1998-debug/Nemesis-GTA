import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { sql } from 'kysely';
import { AuthUser, CurrentUser, RequirePerms } from '../common/auth.decorators';
import { bad } from '../common/errors';
import { JobEngine } from './engine.service';
import { TransportService } from './transport.service';
import { TechnicalService } from './technical.service';
import { ResourceService } from './resources.service';
import { CommercialService } from './commercial.service';
import { PublicSvcService } from './publicsvc.service';
import { Business2Service } from './business2.service';
import { DemandService } from './demand.service';
import { WfCore } from './wf.core';

const U = 'life.use', O = 'economy.manage';
const cid = (q: any) => { const c = String(q?.characterId || ''); if (!c) throw bad('CHARACTER_REQUIRED', 'Add meg a karaktert.'); return c; };

/** CORE 9.0 WORKFORCE – játékos végpontok (/api/work/…). Minden pénzügyi és munkafolyamat-lépés szerveroldalon ellenőrzött. */
@Controller('work')
export class WorkController {
  constructor(private e: JobEngine, private tr: TransportService, private te: TechnicalService, private rs: ResourceService, private co: CommercialService, private ps: PublicSvcService, private b2: Business2Service, private dm: DemandService) {}
  // ---- Job Engine: munkahelyem, feladatok, műszak ----
  @Get('me') @RequirePerms(U) me(@CurrentUser() u: AuthUser, @Query() q: any) { return this.e.my(u, cid(q)); }
  @Get('tasks/board') @RequirePerms(U) board(@CurrentUser() u: AuthUser, @Query() q: any) { return this.e.board(u, cid(q), q.profession); }
  @Get('tasks/mine') @RequirePerms(U) mine(@CurrentUser() u: AuthUser, @Query() q: any) { return this.e.mine(u, cid(q)); }
  @Get('tasks/:id') @RequirePerms(U) task(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query() q: any) { return this.e.detail(u, id, cid(q)); }
  @Post('tasks/:id/claim') @HttpCode(200) @RequirePerms(U) claim(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.claim(u, id, d); }
  @Post('tasks/:id/advance') @HttpCode(200) @RequirePerms(U) adv(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.webAdvance(u, id, d); }
  @Post('tasks/:id/confirm') @HttpCode(200) @RequirePerms(U) confirm(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.confirm(u, id, d); }
  @Post('tasks/:id/rate') @HttpCode(200) @RequirePerms(U) rate(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.rate(u, id, d); }
  @Post('tasks/:id/supervise') @HttpCode(200) @RequirePerms(U) sup(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.supervise(u, id, d); }
  @Post('tasks/:id/cancel') @HttpCode(200) @RequirePerms(U) cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.cancelMine(u, id, d); }
  @Post('shifts/start') @HttpCode(200) @RequirePerms(U) sStart(@CurrentUser() u: AuthUser, @Body() d: any) { return this.e.shiftStart(u, d); }
  @Post('shifts/end') @HttpCode(200) @RequirePerms(U) sEnd(@CurrentUser() u: AuthUser, @Body() d: any) { return this.e.shiftEnd(u, d); }
  @Post('contracts/:id/terms') @HttpCode(200) @RequirePerms(U) terms(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.setTerms(u, id, d); }
  @Post('contracts/:id/terminate') @HttpCode(200) @RequirePerms(U) term(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.terminate(u, id, d); }
  @Post('contracts/:id/bonus') @HttpCode(200) @RequirePerms(U) bonus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.bonus(u, id, d); }
  @Post('contracts/:id/leave') @HttpCode(200) @RequirePerms(U) leave(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.leaveRequest(u, id, d); }
  @Post('leave/:id/decide') @HttpCode(200) @RequirePerms(U) leaveD(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.leaveDecide(u, id, d); }
  @Post('contracts/:id/review') @HttpCode(200) @RequirePerms(U) review(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.review(u, id, d); }
  @Post('contracts/:id/issue') @HttpCode(200) @RequirePerms(U) issue(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.e.issue(u, id, d); }

  // ---- szállítás ----
  @Get('freight') @RequirePerms(U) freight() { return this.tr.freightBoard(); }
  @Post('freight/:id/dispatch') @HttpCode(200) @RequirePerms(U) disp(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.tr.dispatchShipment(u, id, d); }
  @Post('taxi/availability') @HttpCode(200) @RequirePerms(U) taxiAv(@CurrentUser() u: AuthUser, @Body() d: any) { return this.tr.taxiAvailability(u, d); }
  @Post('taxi/request') @HttpCode(200) @RequirePerms(U) taxiReq(@CurrentUser() u: AuthUser, @Body() d: any) { return this.tr.taxiRequest(u, d); }
  @Post('taxi/:id/cancel') @HttpCode(200) @RequirePerms(U) taxiCan(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.tr.taxiCancel(u, id, d); }
  @Get('taxi/rides') @RequirePerms(U) rides(@CurrentUser() u: AuthUser, @Query() q: any) { return this.tr.myRides(u, cid(q)); }
  @Get('bus/lines') @RequirePerms(U) lines() { return this.tr.busLines(); }
  @Post('bus/start') @HttpCode(200) @RequirePerms(U) busStart(@CurrentUser() u: AuthUser, @Body() d: any) { return this.tr.busStart(u, d); }
  @Post('bus/ticket') @HttpCode(200) @RequirePerms(U) ticket(@CurrentUser() u: AuthUser, @Body() d: any) { return this.tr.buyTicket(u, d); }
  @Post('bus/validate') @HttpCode(200) @RequirePerms(U) validate(@CurrentUser() u: AuthUser, @Body() d: any) { return this.tr.validateTicket(u, d); }
  @Post('parcels') @HttpCode(200) @RequirePerms(U) parcel(@CurrentUser() u: AuthUser, @Body() d: any) { return this.tr.parcelSend(u, d); }
  @Post('parcels/:id/fail') @HttpCode(200) @RequirePerms(U) pfail(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.tr.parcelFail(u, id, d); }
  @Get('parcels') @RequirePerms(U) parcels(@CurrentUser() u: AuthUser, @Query() q: any) { return this.tr.myParcels(u, cid(q)); }
  @Post('tow') @HttpCode(200) @RequirePerms(U) tow(@CurrentUser() u: AuthUser, @Body() d: any) { return this.tr.towRequest(u, d); }
  @Get('tow') @RequirePerms(U) tows(@CurrentUser() u: AuthUser, @Query() q: any) { return this.tr.myTows(u, cid(q)); }

  // ---- műszaki szakmák ----
  @Post('service') @HttpCode(200) @RequirePerms(U) svc(@CurrentUser() u: AuthUser, @Body() d: any) { return this.te.serviceRequest(u, d); }
  @Post('service/tasks/:id/quote') @HttpCode(200) @RequirePerms(U) svcQuote(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.te.quote(u, id, d); }
  @Post('service/:id/approve') @HttpCode(200) @RequirePerms(U) svcAppr(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.te.approve(u, id, d); }
  @Get('service/history/:plate') @RequirePerms(U) svcHist(@CurrentUser() u: AuthUser, @Param('plate') p: string, @Query() q: any) { return this.te.serviceHistory(u, p, cid(q)); }
  @Get('service/workshop/:bid') @RequirePerms(U) svcShop(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Query() q: any) { return this.te.workshopOrders(u, b, cid(q)); }
  @Post('construction/quote') @HttpCode(200) @RequirePerms(U) cQuote(@CurrentUser() u: AuthUser, @Body() d: any) { return this.te.constructionQuote(u, d); }
  @Post('construction/:id/accept') @HttpCode(200) @RequirePerms(U) cAcc(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.te.constructionAccept(u, id, d); }
  @Post('construction/:id/phases/:seq/start') @HttpCode(200) @RequirePerms(U) cStart(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('seq') seq: string, @Body() d: any) { return this.te.startPhase(u, id, Number(seq), d); }
  @Post('construction/:id/handover') @HttpCode(200) @RequirePerms(U) cHand(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.te.handover(u, id, d); }
  @Get('construction') @RequirePerms(U) cList(@CurrentUser() u: AuthUser, @Query() q: any) { return this.te.projects(u, cid(q)); }

  // ---- nyersanyag és termelés ----
  @Get('land') @RequirePerms(U) land() { return this.rs.parcels(); }
  @Post('land/:id/buy') @HttpCode(200) @RequirePerms(U) landBuy(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.rs.buyLand(u, id, d); }
  @Post('land/:id/lease') @HttpCode(200) @RequirePerms(U) landLease(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.rs.leaseLand(u, id, d); }
  @Post('land/:id/sow') @HttpCode(200) @RequirePerms(U) sow(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.rs.sow(u, id, d); }
  @Post('land/:id/harvest') @HttpCode(200) @RequirePerms(U) harvest(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.rs.harvest(u, id, d); }
  @Get('resources') @RequirePerms(U) nodes() { return this.rs.nodes(); }
  @Post('resources/extract') @HttpCode(200) @RequirePerms(U) extract(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rs.extract(u, d); }
  @Post('recycling') @HttpCode(200) @RequirePerms(U) recycle(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rs.recycle(u, d); }
  @Post('factory/join') @HttpCode(200) @RequirePerms(U) factory(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rs.factoryJoin(u, d); }

  // ---- kereskedelem és szolgáltatás ----
  @Post('retail/:shop/served-buy') @HttpCode(200) @RequirePerms(U) served(@CurrentUser() u: AuthUser, @Param('shop') s: string, @Body() d: any) { return this.co.retailServed(u, s, d); }
  @Get('restaurant/:bid/menu') @RequirePerms(U) menu(@Param('bid') b: string) { return this.co.menu(b); }
  @Post('restaurant/:bid/menu') @HttpCode(200) @RequirePerms(U) setMenu(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Body() d: any) { return this.co.setMenu(u, b, d); }
  @Post('restaurant/cook') @HttpCode(200) @RequirePerms(U) cook(@CurrentUser() u: AuthUser, @Body() d: any) { return this.co.cook(u, d); }
  @Post('restaurant/:bid/order') @HttpCode(200) @RequirePerms(U) rOrder(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Body() d: any) { return this.co.restaurantOrder(u, b, d); }
  @Get('offers') @RequirePerms(U) offers(@CurrentUser() u: AuthUser, @Query() q: any) { return this.co.myOffers(u, cid(q)); }
  @Post('offers/:id/accept') @HttpCode(200) @RequirePerms(U) offAcc(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.co.acceptOffer(u, id, d); }
  @Post('offers/:id/reject') @HttpCode(200) @RequirePerms(U) offRej(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.co.rejectOffer(u, id, d); }
  @Post('dealer/offer') @HttpCode(200) @RequirePerms(U) vOffer(@CurrentUser() u: AuthUser, @Body() d: any) { return this.co.vehicleOffer(u, d); }
  @Post('insurance/offer') @HttpCode(200) @RequirePerms(U) iOffer(@CurrentUser() u: AuthUser, @Body() d: any) { return this.co.insuranceOffer(u, d); }
  @Get('realestate/listings') @RequirePerms(U) listings() { return this.co.listings(); }
  @Post('realestate/mandate') @HttpCode(200) @RequirePerms(U) mandate(@CurrentUser() u: AuthUser, @Body() d: any) { return this.co.brokerMandate(u, d); }
  @Post('realestate/:id/buy') @HttpCode(200) @RequirePerms(U) reBuy(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.co.buyViaBroker(u, id, d); }
  @Post('realestate/:id/withdraw') @HttpCode(200) @RequirePerms(U) reWd(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.co.withdrawMandate(u, id, d); }
  @Post('bank/case') @HttpCode(200) @RequirePerms(U) bank(@CurrentUser() u: AuthUser, @Body() d: any) { return this.co.bankCase(u, d); }
  @Post('security/:bid/offer') @HttpCode(200) @RequirePerms(U) secOffer(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Body() d: any) { return this.co.securityOffer(u, b, d); }
  @Post('security/contracts/:id/end') @HttpCode(200) @RequirePerms(U) secEnd(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.co.securityEnd(u, id, d); }
  @Post('security/round') @HttpCode(200) @RequirePerms(U) secRound(@CurrentUser() u: AuthUser, @Body() d: any) { return this.co.securityRound(u, d); }
  @Post('security/report') @HttpCode(200) @RequirePerms(U) secRep(@CurrentUser() u: AuthUser, @Body() d: any) { return this.co.securityReport(u, d); }
  @Post('legal/offer') @HttpCode(200) @RequirePerms(U) law(@CurrentUser() u: AuthUser, @Body() d: any) { return this.co.lawOffer(u, d); }
  @Post('accounting/offer') @HttpCode(200) @RequirePerms(U) acc(@CurrentUser() u: AuthUser, @Body() d: any) { return this.co.accountingOffer(u, d); }
  @Post('accounting/tasks/:id/prepare') @HttpCode(200) @RequirePerms(U) prep(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.co.prepareReport(u, id, d); }
  @Post('services/:id/dispute') @HttpCode(200) @RequirePerms(U) dispute(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.co.disputeService(u, id, d); }
  // hírportál
  @Get('news') @RequirePerms(U) portal(@Query() q: any) { return this.co.portal(q.outlet, q.category); }
  @Get('news/articles/:id') @RequirePerms(U) article(@Param('id') id: string) { return this.co.article(id); }
  @Post('news/:bid/outlet') @HttpCode(200) @RequirePerms(U) outlet(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Body() d: any) { return this.co.createOutlet(u, b, d); }
  @Post('news/:bid/roles') @HttpCode(200) @RequirePerms(U) nRole(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Body() d: any) { return this.co.setNewsRole(u, b, d); }
  @Get('news/:bid/newsroom') @RequirePerms(U) room(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Query() q: any) { return this.co.newsroom(u, b, cid(q)); }
  @Post('news/articles') @HttpCode(200) @RequirePerms(U) write(@CurrentUser() u: AuthUser, @Body() d: any) { return this.co.writeArticle(u, d); }
  @Post('news/articles/:id/submit') @HttpCode(200) @RequirePerms(U) submit(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.co.submitArticle(u, id, d); }
  @Post('news/articles/:id/edit') @HttpCode(200) @RequirePerms(U) edit(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.co.editArticle(u, id, d); }
  @Post('news/articles/:id/retract') @HttpCode(200) @RequirePerms(U) retract(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.co.retractArticle(u, id, d); }

  // ---- közszolgálat ----
  @Get('ems') @RequirePerms(U) ems(@CurrentUser() u: AuthUser, @Query() q: any) { return this.ps.emsBoard(u, cid(q)); }
  @Post('ems/accept') @HttpCode(200) @RequirePerms(U) emsAcc(@CurrentUser() u: AuthUser, @Body() d: any) { return this.ps.emsAccept(u, d); }
  @Post('ems/:id/treat') @HttpCode(200) @RequirePerms(U) treat(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.ps.emsTreat(u, id, d); }
  @Post('ems/:id/transport') @HttpCode(200) @RequirePerms(U) emsTr(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.ps.emsTransport(u, id, d); }
  @Post('ems/:id/report') @HttpCode(200) @RequirePerms(U) emsRep(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.ps.emsReport(u, id, d); }
  @Get('fire') @RequirePerms(U) fire(@CurrentUser() u: AuthUser, @Query() q: any) { return this.ps.fireBoard(u, cid(q)); }
  @Post('fire/respond') @HttpCode(200) @RequirePerms(U) fireResp(@CurrentUser() u: AuthUser, @Body() d: any) { return this.ps.fireRespond(u, d); }
  @Post('fire/:id/rescue') @HttpCode(200) @RequirePerms(U) rescue(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.ps.fireRescue(u, id, d); }
  @Post('fire/:id/equipment') @HttpCode(200) @RequirePerms(U) equip(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.ps.fireEquipment(u, id, d); }
  @Post('fire/:id/close') @HttpCode(200) @RequirePerms(U) fireClose(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.ps.fireClose(u, id, d); }

  // ---- Business 2.0 ----
  @Get('biz/:bid/control') @RequirePerms(U) control(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Query() q: any) { return this.b2.controlCenter(u, b, cid(q)); }
  @Get('biz/:bid/positions') @RequirePerms(U) pos(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Query() q: any) { return this.b2.positions(u, b, cid(q)); }
  @Post('biz/:bid/positions') @HttpCode(200) @RequirePerms(U) setPos(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Body() d: any) { return this.b2.setPosition(u, b, d); }
  @Get('biz/:bid/assets') @RequirePerms(U) assets(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Query() q: any) { return this.b2.assetList(u, b, cid(q)); }
  @Post('biz/:bid/fleet') @HttpCode(200) @RequirePerms(U) fleet(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Body() d: any) { return this.b2.fleetBuy(u, b, d); }
  @Post('biz/:bid/assets') @HttpCode(200) @RequirePerms(U) assetBuy(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Body() d: any) { return this.b2.assetBuy(u, b, d); }
  @Post('biz/:bid/assets/:id/dispose') @HttpCode(200) @RequirePerms(U) dispose(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Param('id') id: string, @Body() d: any) { return this.b2.assetDispose(u, b, id, d); }
  @Get('biz/:bid/customers') @RequirePerms(U) crm(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Query() q: any) { return this.b2.customers(u, b, cid(q)); }
  @Post('biz/:bid/quotes') @HttpCode(200) @RequirePerms(U) quote(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Body() d: any) { return this.b2.quote(u, b, d); }
  @Get('biz/:bid/receivables') @RequirePerms(U) recv(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Query() q: any) { return this.b2.receivables(u, b, cid(q)); }
  @Get('biz/:bid/pnl') @RequirePerms(U) pnl(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Query() q: any) { return this.b2.pnl(u, b, cid(q), Number(q.days || 30)); }
  @Post('biz/:bid/purchase-orders') @HttpCode(200) @RequirePerms(U) po(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Body() d: any) { return this.b2.purchaseOrder(u, b, d); }
  @Get('biz/:bid/purchase-orders') @RequirePerms(U) pos2(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Query() q: any) { return this.b2.purchaseOrders(u, b, cid(q)); }
  @Post('purchase-orders/:id/decide') @HttpCode(200) @RequirePerms(U) poDec(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.b2.supplierDecide(u, id, d); }
  @Post('purchase-orders/:id/receive') @HttpCode(200) @RequirePerms(U) poRecv(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.b2.receiveDirect(u, id, d); }
  @Post('biz/:bid/sales-contracts') @HttpCode(200) @RequirePerms(U) sc(@CurrentUser() u: AuthUser, @Param('bid') b: string, @Body() d: any) { return this.b2.salesContract(u, b, d); }
  @Post('sales-contracts/:id/decide') @HttpCode(200) @RequirePerms(U) scDec(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.b2.salesContractDecide(u, id, d); }
  @Post('sales-contracts/:id/deliver') @HttpCode(200) @RequirePerms(U) scDel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.b2.salesDeliver(u, id, d); }
  @Get('invoices') @RequirePerms(U) invoices(@CurrentUser() u: AuthUser, @Query() q: any) { return this.b2.myInvoices(u, cid(q)); }
  @Post('invoices/:id/pay') @HttpCode(200) @RequirePerms(U) pay(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.b2.payInvoice(u, id, d); }
  @Post('insolvency/:id/settle') @HttpCode(200) @RequirePerms(U) settle(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.b2.insolvencyResolve(u, id, { characterId: d.characterId, mode: 'SETTLE' }); }
  // NPC-kereslet (cégvezetőknek)
  @Get('demand') @RequirePerms(U) demand(@CurrentUser() u: AuthUser, @Query() q: any) { return this.dm.board(u, cid(q), q.business); }
  @Post('demand/:id/accept') @HttpCode(200) @RequirePerms(U) dAcc(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.dm.accept(u, id, d); }
}

/** tulajdonosi felület: modulok, bérek és jutalmak, követelmények, NPC-kereslet, gazdasági korlátok, kapacitások, foglalkoztatási statisztika */
@Controller('owner/work')
export class WorkOwnerController {
  constructor(private c: WfCore, private dm: DemandService, private b2: Business2Service, private ps: PublicSvcService, private e: JobEngine) {}
  @Get('overview') @RequirePerms(O) async overview() {
    const db = this.c.db; const q = async (s: any) => (await s.execute(db)).rows;
    return {
      professions: await q(sql`SELECT p.code, p.name, p.category, p.module_id, p.active, p.daily_task_cap, p.required_licenses, m.status AS module_status,
          (SELECT count(*)::int FROM employment_contracts e WHERE e.status = 'ACTIVE' AND (e.profession_code = p.code OR e.job_code = p.job_code)) AS employed,
          (SELECT count(*)::int FROM wf_tasks x WHERE x.profession_code = p.code AND x.verified_at > now() - interval '7 days') AS verified7d
        FROM wf_professions p LEFT JOIN sdk_modules m ON m.id = p.module_id ORDER BY p.category, p.name`),
      jobs: await q(sql`SELECT code, name, pay_type, default_rate::text AS default_rate, employer_kind FROM job_types ORDER BY code`),
      employment: await q(sql`SELECT employment_type, count(*)::int n FROM employment_contracts WHERE status = 'ACTIVE' GROUP BY employment_type`),
      shifts: await q(sql`SELECT status, count(*)::int n FROM work_shifts WHERE started_at > now() - interval '7 days' AND requested_via IS NOT NULL GROUP BY status`),
      capacity: await q(sql`SELECT code, kind, name, capacity, available, regen_per_day, per_task_max, operating_cost::text FROM resource_nodes ORDER BY kind, code`),
      land: await q(sql`SELECT status, count(*)::int n, SUM(area_ha)::text AS ha FROM land_parcels GROUP BY status`),
      demand: await this.dm.stats(),
    };
  }
  @Patch('professions/:code') @RequirePerms(O) async prof(@CurrentUser() u: AuthUser, @Param('code') code: string, @Body() d: any) {
    return this.c.tx(async (t) => {
      const p = await t.selectFrom('wf_professions').selectAll().where('code', '=', String(code).toUpperCase()).executeTakeFirst(); if (!p) throw bad('PROFESSION_NOT_FOUND', 'Nincs ilyen szakma.');
      if (!d.reason || String(d.reason).length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 5 karakter).');
      const set: any = {};
      if (d.active !== undefined) set.active = !!d.active;
      if (d.dailyTaskCap !== undefined) { const n = Number(d.dailyTaskCap); if (!(Number.isInteger(n) && n >= 1 && n <= 1000)) throw bad('BAD_CAP', 'Napi korlát: 1–1000.'); set.daily_task_cap = n; }
      if (d.requiredLicenses !== undefined) { if (!Array.isArray(d.requiredLicenses)) throw bad('BAD_LICENSES', 'Tömb kell.'); set.required_licenses = d.requiredLicenses.map((x: any) => String(x).toUpperCase()).slice(0, 10); }
      await t.updateTable('wf_professions').set(set).where('code', '=', p.code).execute();
      await this.c.log('wf.owner.profession', u.id, 'wf_profession', p.code, { before: { active: p.active, daily_task_cap: p.daily_task_cap, required_licenses: p.required_licenses }, after: set, reason: d.reason }, t);
      this.c.clearCache();
      return { ok: true };
    });
  }
  @Patch('jobs/:code') @RequirePerms(O) async job(@CurrentUser() u: AuthUser, @Param('code') code: string, @Body() d: any) {
    return this.c.tx(async (t) => {
      const j = await t.selectFrom('job_types').selectAll().where('code', '=', String(code).toUpperCase()).executeTakeFirst(); if (!j) throw bad('JOB_NOT_FOUND', 'Nincs ilyen munkakör.');
      if (!d.reason || String(d.reason).length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező.');
      const rate = BigInt(d.defaultRate ?? d.baseRate); if (rate < 0n || rate > 100000n) throw bad('BAD_RATE', 'Alapbér: 0–100 000 NFt / óra vagy darab.');
      await t.updateTable('job_types').set({ default_rate: rate.toString(), updated_at: new Date() } as any).where('code', '=', j.code).execute();
      await this.c.log('wf.owner.job_rate', u.id, 'job_type', j.code, { before: String((j as any).default_rate), after: rate.toString(), reason: d.reason }, t);
      return { ok: true };
    });
  }
  @Patch('resources/:code') @RequirePerms(O) async node(@CurrentUser() u: AuthUser, @Param('code') code: string, @Body() d: any) {
    return this.c.tx(async (t) => {
      const n = await t.selectFrom('resource_nodes').selectAll().where('code', '=', String(code).toUpperCase()).executeTakeFirst(); if (!n) throw bad('NODE_NOT_FOUND', 'Nincs ilyen lelőhely.');
      if (!d.reason || String(d.reason).length < 5) throw bad('REASON_REQUIRED', 'Indoklás kötelező.');
      const set: any = {}; const lim = (k: string, col: string, max: number) => { if (d[k] !== undefined) { const v = Number(d[k]); if (!(Number.isInteger(v) && v >= 0 && v <= max)) throw bad('BAD_VALUE', `${k}: 0–${max}.`); set[col] = v; } };
      lim('capacity', 'capacity', 10_000_000); lim('regenPerDay', 'regen_per_day', 1_000_000); lim('perTaskMax', 'per_task_max', 100_000); lim('operatingCost', 'operating_cost', 1_000_000);
      if (d.active !== undefined) set.active = !!d.active;
      if (set.capacity !== undefined) set.available = sql`LEAST(available, ${set.capacity})`;
      await t.updateTable('resource_nodes').set(set).where('code', '=', n.code).execute();
      await this.c.log('wf.owner.resource', u.id, 'resource_node', n.code, { before: n, after: d, reason: d.reason }, t);
      return { ok: true };
    });
  }
  @Post('demand/fund') @HttpCode(200) @RequirePerms(O) fund(@CurrentUser() u: AuthUser, @Body() d: any) { return this.dm.fund(u, d); }
  @Post('demand/generate') @HttpCode(200) @RequirePerms(O) gen(@Body() d: any) { return this.dm.generate(d?.day); }
  @Patch('demand/profiles/:code') @RequirePerms(O) dprof(@CurrentUser() u: AuthUser, @Param('code') code: string, @Body() d: any) { return this.dm.setProfile(u, code, d); }
  @Get('insolvency') @RequirePerms(O) insol() { return this.b2.insolvencies(); }
  @Post('insolvency/sweep') @HttpCode(200) @RequirePerms(O) insolSweep() { return this.b2.insolvencySweep(); }
  @Post('insolvency/:id/liquidate') @HttpCode(200) @RequirePerms(O) liquidate(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.b2.insolvencyResolve(u, id, { mode: 'LIQUIDATE' }); }
  @Post('drill') @HttpCode(200) @RequirePerms(O) drill(@CurrentUser() u: AuthUser, @Body() d: any) { return this.ps.drill(u, d); }
  @Post('sweep') @HttpCode(200) @RequirePerms(O) sweep() { return this.e.sweep(); }
}
