import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthUser, CurrentUser, RequirePerms } from '../common/auth.decorators';
import { bad } from '../common/errors';
import { VitalsService } from './vitals.service';
import { FoodService } from './food.service';
import { SkillsService } from './skills.service';
import { EducationService } from './education.service';
import { HousingService } from './housing.service';
import { ClothingService } from './clothing.service';
import { RelationshipsService } from './relationships.service';
import { ReputationService } from './reputation.service';
import { PhoneService } from './phone.service';
import { Health2Service } from './health2.service';
import { InteractionsService } from './interactions.service';
import { LifeCore } from './life.core';
import { ModuleRegistry } from './sdk/registry.service';
import { AssetsCatalogService } from './assets-catalog.service';
import { LifeOwnerService } from './life-owner.service';

const U = 'life.use';
const cid = (q: any) => { const c = String(q?.characterId || ''); if (!c) throw bad('CHARACTER_REQUIRED', 'Add meg a karaktert.'); return c; };

/** NEMESIS LIFE – játékos végpontok (/api/life/…). Minden végpont a saját karakterre szűr; IC adatot ad, OOC adatot soha. */
@Controller('life')
export class LifeController {
  constructor(private k: LifeCore, private vitals: VitalsService, private food: FoodService, private skills: SkillsService, private edu: EducationService, private housing: HousingService,
    private clothing: ClothingService, private rel: RelationshipsService, private rep: ReputationService, private phone: PhoneService, private health: Health2Service, private ix: InteractionsService) {}

  // életállapot, étel, képesség
  @Get('vitals') @RequirePerms(U) v(@CurrentUser() u: AuthUser, @Query() q: any) { return this.vitals.view(u, cid(q)); }
  @Get('vitals/history') @RequirePerms(U) vh(@CurrentUser() u: AuthUser, @Query() q: any) { return this.vitals.history(u, cid(q)); }
  @Get('food') @RequirePerms(U) pantry(@CurrentUser() u: AuthUser, @Query() q: any) { return this.food.pantry(u, cid(q)); }
  @Post('food/consume') @HttpCode(200) @RequirePerms(U) consume(@CurrentUser() u: AuthUser, @Body() d: any) { return this.food.consume(u, d); }
  @Get('skills') @RequirePerms(U) sk(@CurrentUser() u: AuthUser, @Query() q: any) { return this.skills.view(u, cid(q)); }
  @Get('shop') @RequirePerms(U) async shop(@Query('kind') kind?: string) {
    const cats: Record<string, string[]> = { etel: ['Élelmiszer', 'Ital'], egeszseg: ['Egészség'], ruha: ['Ruházat'], butor: ['Bútor'], telefon: ['Elektronika'] };
    let q = this.k.db.selectFrom('item_catalog as i').leftJoin('consumables as x', 'x.item_code', 'i.code').select(['i.code', 'i.name', 'i.category', 'i.base_price', 'x.kind', 'x.hunger', 'x.thirst', 'x.energy', 'x.alcohol_g', 'x.edible'])
      .where('i.sold_in_shops', '=', true).where('i.active', '=', true).orderBy('i.category').orderBy('i.base_price');
    if (kind && cats[kind]) q = q.where('i.category', 'in', cats[kind]);
    if (kind === 'telefon') q = q.where('i.code', 'in', ['NEMESIS_N1', 'NEMESIS_N1_PRO', 'TELEFON', 'TOLTO']);
    const items = await q.execute();
    const restaurants = await this.k.db.selectFrom('shops as s').innerJoin('businesses as b', 'b.id', 's.business_id').select(['s.public_id', 's.name', 's.shop_type', 'b.name as business']).where('s.status', '=', 'OPEN').where('s.shop_type', 'in', ['ETTEREM', 'ELELMISZER', 'RUHAZAT', 'ELEKTRONIKA', 'GYOGYSZERTAR']).orderBy('s.name').limit(100).execute();
    return { items: items.map((i: any) => ({ code: i.code, name: i.name, category: i.category, price: i.base_price, kind: i.kind, nutrition: i.kind ? { hunger: i.hunger, thirst: i.thirst, energy: i.energy, alcoholG: Number(i.alcohol_g || 0) } : null, edible: i.edible })),
      playerShops: restaurants.map((s: any) => ({ id: s.public_id, name: s.name, type: s.shop_type, business: s.business })), note: 'Állami / NPC bolt: POST /api/inventory/shop. Bútor házhozszállítással: POST /api/life/housing/buy. Játékosboltok (éttermek, gyorsétterem, üzletek): POST /api/shops/:id/buy.' };
  }

  // oktatás
  @Get('education') @RequirePerms(U) ed(@CurrentUser() u: AuthUser, @Query() q: any) { return this.edu.catalog(u, cid(q)); }
  @Post('education/enroll') @HttpCode(200) @RequirePerms(U) enroll(@CurrentUser() u: AuthUser, @Body() d: any) { return this.edu.enroll(u, d); }
  @Post('education/lesson') @HttpCode(200) @RequirePerms(U) lesson(@CurrentUser() u: AuthUser, @Body() d: any) { return this.edu.lesson(u, d); }
  @Post('education/exam/start') @HttpCode(200) @RequirePerms(U) exS(@CurrentUser() u: AuthUser, @Body() d: any) { return this.edu.startExam(u, d); }
  @Post('education/exam/submit') @HttpCode(200) @RequirePerms(U) exE(@CurrentUser() u: AuthUser, @Body() d: any) { return this.edu.submitExam(u, d); }

  // egészség (kezelés: szolgálatban lévő mentős / orvos IC joggal)
  @Post('health/treat') @HttpCode(200) @RequirePerms(U) treat(@CurrentUser() u: AuthUser, @Body() d: any) { return this.health.treat(u, d); }
  @Post('health/rehab') @HttpCode(200) @RequirePerms(U) rehab(@CurrentUser() u: AuthUser, @Body() d: any) { return this.health.rehab(u, d); }

  // lakás
  @Get('housing') @RequirePerms(U) homes(@CurrentUser() u: AuthUser, @Query() q: any) { return this.housing.homes(u, cid(q)); }
  @Post('housing/buy') @HttpCode(200) @RequirePerms(U) hbuy(@CurrentUser() u: AuthUser, @Body() d: any) { return this.housing.buyDelivered(u, d); }
  @Post('housing/place') @HttpCode(200) @RequirePerms(U) place(@CurrentUser() u: AuthUser, @Body() d: any) { return this.housing.place(u, d); }
  @Post('housing/furniture/:id/move') @HttpCode(200) @RequirePerms(U) fmove(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.housing.move(u, id, d); }
  @Post('housing/furniture/:id/unplace') @HttpCode(200) @RequirePerms(U) funp(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.housing.unplace(u, id, d); }
  @Get('housing/furniture/:id/storage') @RequirePerms(U) fsto(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query() q: any) { return this.housing.storageView(u, id, cid(q)); }
  @Post('housing/furniture/:id/storage') @HttpCode(200) @RequirePerms(U) fstm(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.housing.storageMove(u, id, d); }
  @Post('housing/furniture/:id/repair') @HttpCode(200) @RequirePerms(U) frep(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.housing.repair(u, id, d); }
  @Post('housing/keys') @HttpCode(200) @RequirePerms(U) key(@CurrentUser() u: AuthUser, @Body() d: any) { return this.housing.grantKey(u, d); }
  @Post('housing/keys/:id/revoke') @HttpCode(200) @RequirePerms(U) unkey(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.housing.revokeKey(u, id, d); }

  // ruházat
  @Get('clothing') @RequirePerms(U) wardrobe(@CurrentUser() u: AuthUser, @Query() q: any) { return this.clothing.wardrobe(u, cid(q)); }
  @Post('clothing/equip') @HttpCode(200) @RequirePerms(U) equip(@CurrentUser() u: AuthUser, @Body() d: any) { return this.clothing.equip(u, d); }
  @Post('clothing/unequip') @HttpCode(200) @RequirePerms(U) unequip(@CurrentUser() u: AuthUser, @Body() d: any) { return this.clothing.unequip(u, d); }
  @Post('clothing/outfits') @HttpCode(200) @RequirePerms(U) outfit(@CurrentUser() u: AuthUser, @Body() d: any) { return this.clothing.saveOutfit(u, d); }
  @Post('clothing/outfits/:id/apply') @HttpCode(200) @RequirePerms(U) outfitApply(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.clothing.applyOutfit(u, id, d); }
  @Post('clothing/uniform') @HttpCode(200) @RequirePerms(U) uniform(@CurrentUser() u: AuthUser, @Body() d: any) { return this.clothing.issueUniform(u, d); }

  // kapcsolatok (IC)
  @Get('relationships') @RequirePerms(U) rels(@CurrentUser() u: AuthUser, @Query() q: any) { return this.rel.list(u, cid(q)); }
  @Post('relationships') @HttpCode(200) @RequirePerms(U) relReq(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rel.request(u, d); }
  @Post('relationships/:id/respond') @HttpCode(200) @RequirePerms(U) relResp(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.rel.respond(u, id, d); }
  @Post('relationships/:id/end') @HttpCode(200) @RequirePerms(U) relEnd(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.rel.end(u, id, d); }
  @Post('relationships/co-ownership') @HttpCode(200) @RequirePerms(U) co(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rel.offerCoOwnership(u, d); }
  @Post('relationships/co-ownership/:id/respond') @HttpCode(200) @RequirePerms(U) coR(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.rel.respondCoOwnership(u, id, d); }
  @Post('relationships/will') @HttpCode(200) @RequirePerms(U) will(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rel.setWill(u, d); }

  // hírnév
  @Get('reputation') @RequirePerms(U) rep0(@CurrentUser() u: AuthUser, @Query() q: any) { return this.rep.mine(u, cid(q)); }
  @Get('reputation/public/:ref') @RequirePerms(U) repP(@Param('ref') ref: string) { return this.rep.publicOf(ref); }
  @Post('reviews') @HttpCode(200) @RequirePerms(U) review(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rep.review(u, d); }

  // telefon (IC)
  @Get('phone') @RequirePerms(U) ph(@CurrentUser() u: AuthUser, @Query() q: any) { return this.phone.state(u, cid(q), q.phoneId); }
  @Post('phone/sim/buy') @HttpCode(200) @RequirePerms(U) simBuy(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.buySim(u, d); }
  @Post('phone/sim/insert') @HttpCode(200) @RequirePerms(U) simIn(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.insertSim(u, d); }
  @Post('phone/sim/eject') @HttpCode(200) @RequirePerms(U) simOut(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.ejectSim(u, d); }
  @Post('phone/sim/block') @HttpCode(200) @RequirePerms(U) simBlock(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.blockSim(u, d); }
  @Post('phone/sim/replace') @HttpCode(200) @RequirePerms(U) simRep(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.replaceSim(u, d); }
  @Post('phone/charge') @HttpCode(200) @RequirePerms(U) chg(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.charge(u, d); }
  @Post('phone/settings') @HttpCode(200) @RequirePerms(U) pset(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.settings(u, d); }
  @Get('phone/contacts') @RequirePerms(U) cts(@CurrentUser() u: AuthUser, @Query() q: any) { return this.phone.contacts(u, cid(q), q.phoneId); }
  @Post('phone/contacts') @HttpCode(200) @RequirePerms(U) ctAdd(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.addContact(u, d); }
  @Post('phone/contacts/:id/remove') @HttpCode(200) @RequirePerms(U) ctDel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.phone.removeContact(u, id, d); }
  @Post('phone/sms') @HttpCode(200) @RequirePerms(U) sms(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.send(u, d); }
  @Get('phone/threads') @RequirePerms(U) th(@CurrentUser() u: AuthUser, @Query() q: any) { return this.phone.threads(u, cid(q), q.phoneId); }
  @Get('phone/threads/:id') @RequirePerms(U) thm(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query() q: any) { return this.phone.messages(u, id, cid(q), q.phoneId); }
  @Post('phone/call') @HttpCode(200) @RequirePerms(U) call(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.call(u, d); }
  @Post('phone/call/:id/end') @HttpCode(200) @RequirePerms(U) callEnd(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.phone.callEnd(u, id, d); }
  @Get('phone/calls') @RequirePerms(U) calls(@CurrentUser() u: AuthUser, @Query() q: any) { return this.phone.callLog(u, cid(q), q.phoneId); }
  @Get('phone/bank') @RequirePerms(U) bank(@CurrentUser() u: AuthUser, @Query() q: any) { return this.phone.bank(u, cid(q), q.phoneId); }
  @Post('phone/bank/transfer') @HttpCode(200) @RequirePerms(U) xfer(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.transfer(u, d); }
  @Get('phone/apps/:app') @RequirePerms(U) app(@CurrentUser() u: AuthUser, @Param('app') app: string, @Query() q: any) { return this.phone.apps(u, app, cid(q), q); }
  @Post('phone/waypoint') @HttpCode(200) @RequirePerms(U) wp(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.waypoint(u, d); }
  @Post('phone/112') @HttpCode(200) @RequirePerms(U) e112(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.emergency(u, d); }
  @Post('phone/taxi') @HttpCode(200) @RequirePerms(U) taxi(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.taxiOrder(u, d); }
  @Get('phone/taxi') @RequirePerms(U) taxiB(@CurrentUser() u: AuthUser, @Query() q: any) { return this.phone.taxiBoard(u, cid(q)); }
  @Post('phone/taxi/:id') @HttpCode(200) @RequirePerms(U) taxiA(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.phone.taxiAct(u, id, d); }
  @Post('phone/notifications/read') @HttpCode(200) @RequirePerms(U) pnr(@CurrentUser() u: AuthUser, @Body() d: any) { return this.phone.markRead(u, d); }

  // interakciók (webes forrás; a játékból a Game Bridge INTERACTION_* eseményei)
  @Get('interactions/defs') @RequirePerms(U) ixd() { return this.ix.defs(); }
  @Get('interactions') @RequirePerms(U) ixm(@CurrentUser() u: AuthUser, @Query() q: any) { return this.ix.mine(u, cid(q)); }
  @Post('interactions/start') @HttpCode(200) @RequirePerms(U) async ixs(@CurrentUser() u: AuthUser, @Body() d: any) {
    const c = await this.k.myChar(u, d.characterId);
    if (!/^[\w-]{8,80}$/.test(String(d.idempotencyKey || ''))) throw bad('IDEMPOTENCY_KEY', 'Hiányzó vagy érvénytelen idempotencia-kulcs.');
    return this.ix.start({ userId: u.id, role: u.role, charId: c.id, code: d.code, target: d.target, key: d.idempotencyKey, source: 'WEB' });
  }
  @Post('interactions/:id/complete') @HttpCode(200) @RequirePerms(U) async ixc(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { const c = await this.k.myChar(u, d.characterId); return this.ix.complete({ userId: u.id, role: u.role, charId: c.id, runId: id }); }
  @Post('interactions/:id/cancel') @HttpCode(200) @RequirePerms(U) async ixx(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { const c = await this.k.myChar(u, d.characterId); return this.ix.cancel({ charId: c.id, runId: id }); }
}

/** Owner Control Center – NEMESIS LIFE (/api/owner/life/…). Minden érzékeny módosítás indoklással, auditálva. */
@Controller('owner/life')
export class LifeOwnerController {
  constructor(private o: LifeOwnerService, private reg: ModuleRegistry, private assets: AssetsCatalogService, private health: Health2Service, private rep: ReputationService, private rel: RelationshipsService, private housing: HousingService, private ix: InteractionsService, private edu: EducationService) {}
  @Get('overview') @RequirePerms('life.manage') ov() { return this.o.overview(); }
  @Get('modules') @RequirePerms('life.manage') mods() { return this.reg.list(); }
  @Post('modules/:id/config') @HttpCode(200) @RequirePerms('life.manage') modC(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.reg.setConfig(u, id, d); }
  @Post('modules/:id/status') @HttpCode(200) @RequirePerms('life.manage') modS(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.reg.setStatus(u, id, d); }
  @Get('modules/:id/history') @RequirePerms('life.manage') modH(@Param('id') id: string) { return this.reg.history(id); }
  @Get('catalogs') @RequirePerms('life.manage') cats() { return this.o.catalogs(); }
  @Get('catalogs/:name') @RequirePerms('life.manage') cat(@Param('name') n: string) { return this.o.catalog(n); }
  @Patch('catalogs/:name/:key') @RequirePerms('life.manage') catU(@CurrentUser() u: AuthUser, @Param('name') n: string, @Param('key') k: string, @Body() d: any) { return this.o.update(u, n, k, d); }
  @Get('assets') @RequirePerms('assets.catalog') al(@Query() q: any) { return this.assets.list(q); }
  @Post('assets') @HttpCode(200) @RequirePerms('assets.catalog') ac(@CurrentUser() u: AuthUser, @Body() d: any) { return this.assets.create(u, d); }
  @Patch('assets/:id') @RequirePerms('assets.catalog') au(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.assets.update(u, id, d); }
  @Get('assets/:id/history') @RequirePerms('assets.catalog') ah(@Param('id') id: string) { return this.assets.history(id); }
  @Get('permadeath') @RequirePerms('life.permadeath') pdl() { return this.health.deathRecords(); }
  @Post('permadeath') @HttpCode(200) @RequirePerms('life.permadeath') pdr(@CurrentUser() u: AuthUser, @Body() d: any) { return this.health.requestPermadeath(u, d); }
  @Post('permadeath/:id/decide') @HttpCode(200) @RequirePerms('life.manage') pdd(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.health.decidePermadeath(u, id, d); }
  @Post('permadeath/:id/execute') @HttpCode(200) @RequirePerms('life.manage') pde(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.health.executePermadeath(u, id); }
  @Get('reviews/flagged') @RequirePerms('life.manage') rf() { return this.rep.flagged(); }
  @Post('reviews/:id/hide') @HttpCode(200) @RequirePerms('life.manage') rh(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.rep.hide(u, id, d); }
  @Post('criminal-reputation/view') @HttpCode(200) @RequirePerms('life.criminal_audit') crv(@CurrentUser() u: AuthUser, @Body() d: any) { return this.rep.criminalOwnerView(u, d.character, d.reason); }
  @Get('audit') @RequirePerms('life.manage') aud(@Query('limit') l?: string) { return this.o.auditTrail(Number(l) || 100); }
  /** kézi futtatás (az ütemező 5 percenként futtatja): gyógyulás, kórházba szállítás, válások, lejárt interakciók */
  @Post('tick') @HttpCode(200) @RequirePerms('life.manage') async tick() { return { health: await this.health.tick(), divorces: await this.rel.finalizeDivorces(), certificatesExpired: await this.edu.expireCertificates() }; }
  @Post('utilities/bill') @HttpCode(200) @RequirePerms('life.manage') bill(@Body() d: any) { return this.housing.billUtilities(String(d?.period || new Date().toISOString().slice(0, 7))); }
}
