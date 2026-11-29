import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthUser, CurrentUser, RequirePerms } from '../common/auth.decorators';
import { bad } from '../common/errors';
import { CrimeService } from './crime.service';
import { GroupsService } from './groups.service';
import { TerritoryService } from './territory.service';
import { VehicleCrimeService } from './vehiclecrime.service';
import { MarketService } from './market.service';
import { RacingService } from './racing.service';
import { EvidenceService } from './evidence.service';
import { UwOwnerService } from './uw.owner.service';
import { UwEconomyService } from './uw.economy.service';
import { ModuleRegistry } from '../life/sdk/registry.service';

const U = 'crime.use';
const cid = (q: any) => { const c = String(q?.characterId || ''); if (!c) throw bad('CHARACTER_REQUIRED', 'Add meg a karaktert.'); return c; };

/**
 * NEMESIS UNDERWORLD – játékos végpontok (/api/uw/…). Minden végpont a saját karakterre szűr; a csoporttagság, a hírnév, a nyomok
 * és a feketepiac kívülállónak nem látható (404). A siker, a jutalom és a zsákmány kizárólag szerveroldalon dől el.
 */
@Controller('uw')
export class UwController {
  constructor(private crime: CrimeService, private groups: GroupsService, private terr: TerritoryService, private veh: VehicleCrimeService,
    private market: MarketService, private race: RacingService, private ev: EvidenceService, private own: UwOwnerService) {}

  // bűnözési folyamatok
  @Get('crimes') @RequirePerms(U) defs(@CurrentUser() u: AuthUser, @Query() q: any) { return this.crime.defs(u, cid(q)); }
  @Get('crimes/targets') @RequirePerms(U) targets(@CurrentUser() u: AuthUser, @Query() q: any) { return this.crime.targets(u, cid(q), String(q.def || '')); }
  @Get('runs') @RequirePerms(U) runs(@CurrentUser() u: AuthUser, @Query() q: any) { return this.crime.mine(u, cid(q)); }
  @Post('runs') @HttpCode(200) @RequirePerms(U) plan(@CurrentUser() u: AuthUser, @Body() d: any) { return this.crime.plan(u, d); }
  @Post('runs/join') @HttpCode(200) @RequirePerms(U) join(@CurrentUser() u: AuthUser, @Body() d: any) { return this.crime.join(u, d); }
  @Post('runs/leave') @HttpCode(200) @RequirePerms(U) rleave(@CurrentUser() u: AuthUser, @Body() d: any) { return this.crime.leave(u, d); }
  @Post('runs/start') @HttpCode(200) @RequirePerms(U) start(@CurrentUser() u: AuthUser, @Body() d: any) { return this.crime.start(u, d); }
  @Post('runs/stage') @HttpCode(200) @RequirePerms(U) stage(@CurrentUser() u: AuthUser, @Body() d: any) { return this.crime.stageStart(u, d); }
  @Post('runs/guess') @HttpCode(200) @RequirePerms(U) guess(@CurrentUser() u: AuthUser, @Body() d: any) { return this.crime.guess(u, d); }
  @Post('runs/submit') @HttpCode(200) @RequirePerms(U) submit(@CurrentUser() u: AuthUser, @Body() d: any) { return this.crime.submit(u, d); }
  @Post('runs/abort') @HttpCode(200) @RequirePerms(U) abort(@CurrentUser() u: AuthUser, @Body() d: any) { return this.crime.abort(u, d); }

  // bandák / szervezetek
  @Get('groups') @RequirePerms(U) gmine(@CurrentUser() u: AuthUser, @Query() q: any) { return this.groups.mine(u, cid(q)); }
  @Post('groups') @HttpCode(200) @RequirePerms(U) found(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.found(u, d); }
  @Post('groups/invite') @HttpCode(200) @RequirePerms(U) inv(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.invite(u, d); }
  @Post('groups/invite/respond') @HttpCode(200) @RequirePerms(U) invr(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.respond(u, d); }
  @Post('groups/leave') @HttpCode(200) @RequirePerms(U) gleave(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.leave(u, d); }
  @Post('groups/kick') @HttpCode(200) @RequirePerms(U) kick(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.kick(u, d); }
  @Post('groups/role') @HttpCode(200) @RequirePerms(U) setRole(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.setRole(u, d); }
  @Post('groups/roles') @HttpCode(200) @RequirePerms(U) upsertRole(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.upsertRole(u, d); }
  @Post('groups/lead') @HttpCode(200) @RequirePerms(U) lead(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.transferLead(u, d); }
  @Post('groups/settings') @HttpCode(200) @RequirePerms(U) gset(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.settings(u, d); }
  @Post('groups/deposit') @HttpCode(200) @RequirePerms(U) dep(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.deposit(u, d); }
  @Post('groups/withdraw') @HttpCode(200) @RequirePerms(U) wd(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.withdraw(u, d); }
  @Post('groups/stash') @HttpCode(200) @RequirePerms(U) stash(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.stash(u, d); }
  @Post('groups/assets') @HttpCode(200) @RequirePerms(U) asset(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.contributeAsset(u, d); }
  @Post('groups/assets/remove') @HttpCode(200) @RequirePerms(U) assetRm(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.removeAsset(u, d); }
  @Post('groups/relations') @HttpCode(200) @RequirePerms(U) rel(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.proposeRelation(u, d); }
  @Post('groups/relations/respond') @HttpCode(200) @RequirePerms(U) relr(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.respondRelation(u, d); }
  @Post('groups/contacts') @HttpCode(200) @RequirePerms(U) contact(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.unlockContact(u, d); }
  @Post('groups/dissolve') @HttpCode(200) @RequirePerms(U) dissolve(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.dissolve(u, d); }
  @Get('groups/report') @RequirePerms(U) greport(@CurrentUser() u: AuthUser, @Query() q: any) { return this.market.report(u, cid(q), q.group ? String(q.group) : undefined); }

  // területek
  @Get('territories') @RequirePerms(U) terr0(@CurrentUser() u: AuthUser, @Query() q: any) { return this.terr.overview(u, cid(q), String(q.group || '')); }

  // járművek
  @Get('vehicles') @RequirePerms(U) vmine(@CurrentUser() u: AuthUser, @Query() q: any) { return this.veh.mine(u, cid(q)); }
  @Post('vehicles/report') @HttpCode(200) @RequirePerms(U) vrep(@CurrentUser() u: AuthUser, @Body() d: any) { return this.veh.report(u, d); }
  @Post('vehicles/claim') @HttpCode(200) @RequirePerms(U) vclaim(@CurrentUser() u: AuthUser, @Body() d: any) { return this.veh.claim(u, d); }
  @Get('police/wanted') @RequirePerms(U) wanted(@CurrentUser() u: AuthUser, @Query() q: any) { return this.veh.wanted(u, cid(q)); }
  @Post('police/recover') @HttpCode(200) @RequirePerms(U) vrec(@CurrentUser() u: AuthUser, @Body() d: any) { return this.veh.recover(u, d); }
  @Get('police/vehicle-history') @RequirePerms(U) vhist(@CurrentUser() u: AuthUser, @Query() q: any) { return this.veh.history(u, cid(q), String(q.plate || '')); }

  // feketepiac, csempészáru, tisztázás
  @Get('market') @RequirePerms(U) mlist(@CurrentUser() u: AuthUser, @Query() q: any) { return this.market.list(u, cid(q)); }
  @Post('market/trade') @HttpCode(200) @RequirePerms(U) trade(@CurrentUser() u: AuthUser, @Body() d: any) { return this.market.trade(u, d); }
  @Get('market/history') @RequirePerms(U) mhist(@CurrentUser() u: AuthUser, @Query() q: any) { return this.market.history(u, cid(q)); }
  @Get('labs') @RequirePerms(U) labs(@CurrentUser() u: AuthUser, @Query() q: any) { return this.market.labs(u, cid(q), String(q.group || '')); }
  @Post('labs') @HttpCode(200) @RequirePerms(U) labNew(@CurrentUser() u: AuthUser, @Body() d: any) { return this.market.createLab(u, d); }
  @Post('labs/stock') @HttpCode(200) @RequirePerms(U) labStock(@CurrentUser() u: AuthUser, @Body() d: any) { return this.market.labStock(u, d); }
  @Post('labs/batch') @HttpCode(200) @RequirePerms(U) batch(@CurrentUser() u: AuthUser, @Body() d: any) { return this.market.startBatch(u, d); }
  @Post('labs/collect') @HttpCode(200) @RequirePerms(U) collect(@CurrentUser() u: AuthUser, @Body() d: any) { return this.market.collect(u, d); }
  @Get('launder') @RequirePerms(U) lmine(@CurrentUser() u: AuthUser, @Query() q: any) { return this.market.launderMine(u, cid(q)); }
  @Post('launder/minigame/start') @HttpCode(200) @RequirePerms(U) mgStart(@CurrentUser() u: AuthUser, @Body() d: any) { return this.market.minigameStart(u, d); }
  @Post('launder/minigame/submit') @HttpCode(200) @RequirePerms(U) mgSubmit(@CurrentUser() u: AuthUser, @Body() d: any) { return this.market.minigameSubmit(u, d); }
  @Post('launder') @HttpCode(200) @RequirePerms(U) launder(@CurrentUser() u: AuthUser, @Body() d: any) { return this.market.launderStart(u, d); }
  @Get('report') @RequirePerms(U) report(@CurrentUser() u: AuthUser, @Query() q: any) { return this.market.report(u, cid(q)); }
  @Post('police/confiscate') @HttpCode(200) @RequirePerms(U) confiscate(@CurrentUser() u: AuthUser, @Body() d: any) { return this.market.confiscate(u, d); }

  // versenyek
  @Get('races') @RequirePerms(U) races(@CurrentUser() u: AuthUser, @Query() q: any) { return this.race.list(u, cid(q)); }
  @Post('races') @HttpCode(200) @RequirePerms(U) raceNew(@CurrentUser() u: AuthUser, @Body() d: any) { return this.race.create(u, d); }
  @Post('races/enter') @HttpCode(200) @RequirePerms(U) enter(@CurrentUser() u: AuthUser, @Body() d: any) { return this.race.enter(u, d); }
  @Post('races/withdraw') @HttpCode(200) @RequirePerms(U) withdraw(@CurrentUser() u: AuthUser, @Body() d: any) { return this.race.withdraw(u, d); }
  @Post('races/start') @HttpCode(200) @RequirePerms(U) rstart(@CurrentUser() u: AuthUser, @Body() d: any) { return this.race.start(u, d); }
  @Post('races/finish') @HttpCode(200) @RequirePerms(U) rfinish(@CurrentUser() u: AuthUser, @Body() d: any) { return this.race.finish(u, d); }

  // rendőrségi nyomok (MDT)
  @Get('police/evidence') @RequirePerms(U) evl(@CurrentUser() u: AuthUser, @Query() q: any) { return this.ev.list(u, cid(q)); }
  @Post('police/evidence/grant') @HttpCode(200) @RequirePerms(U) evg(@CurrentUser() u: AuthUser, @Body() d: any) { return this.ev.grant(u, d); }

  // saját bizalmas hírnév
  @Get('reputation') @RequirePerms(U) rep(@CurrentUser() u: AuthUser, @Query() q: any) { return this.own.myReputation(u, cid(q)); }
}

/** Tulajdonosi / adminisztrátori kezelés (/api/uw/owner/…): katalógusok, csoportok, területek, audit – mindig indoklással. */
@Controller('uw/owner')
export class UwOwnerController {
  constructor(private own: UwOwnerService, private groups: GroupsService, private terr: TerritoryService, private market: MarketService, private crime: CrimeService, private ev: EvidenceService,
    private eco: UwEconomyService, private reg: ModuleRegistry) {}
  // CORE 7.1 – modulok, statisztika, események, helyszínek, küldetéstípusok, gazdasági jelentések
  @Get('modules') @RequirePerms('crime.manage') async modules() { return { items: (await this.reg.list()).items.filter((m: any) => /^(crime|prison)\./.test(m.id) || m.id === 'game.crime') }; }
  @Get('stats') @RequirePerms('crime.manage') stats(@Query('days') days?: string) { return this.eco.stats(Number(days) || 30); }
  @Get('runs') @RequirePerms('crime.manage') runs(@Query('state') state?: string) { return this.eco.runs(state); }
  @Post('runs/:id/resolve') @HttpCode(200) @RequirePerms('crime.manage') resolve(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.crime.ownerResolve(u, id, d); }
  @Get('locations') @RequirePerms('crime.manage') locs() { return this.eco.locations(); }
  @Patch('locations/:id') @RequirePerms('crime.manage') loc(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.eco.setLocation(u, id, d); }
  @Post('defs/:code/clone') @HttpCode(200) @RequirePerms('crime.manage') clone(@CurrentUser() u: AuthUser, @Param('code') c: string, @Body() d: any) { return this.eco.cloneDef(u, c, d); }
  @Get('economy/reference') @RequirePerms('crime.manage') async reference() { const c = await this.market.capsView(); return c; }
  @Get('economy/emissions') @RequirePerms('crime.manage') em(@Query('days') days?: string) { return this.eco.emissions(Number(days) || 30); }
  @Get('economy/compare') @RequirePerms('crime.manage') cmp(@Query('days') days?: string) { return this.eco.compare(Number(days) || 30); }
  @Get('economy/inflation') @RequirePerms('crime.manage') infl(@Query('days') days?: string) { return this.eco.inflation(Number(days) || 30); }
  @Post('economy/snapshot') @HttpCode(200) @RequirePerms('crime.manage') snap() { return this.eco.snapshot(); }
  @Post('economy/abuse') @HttpCode(200) @RequirePerms('crime.audit') abuse(@CurrentUser() u: AuthUser, @Body() d: any) { return this.eco.abuse(u, d.reason); }
  @Get('overview') @RequirePerms('crime.manage') ov() { return this.own.overview(); }
  @Get('catalog') @RequirePerms('crime.manage') cat() { return this.own.catalog(); }
  @Patch('defs/:code') @RequirePerms('crime.manage') def(@CurrentUser() u: AuthUser, @Param('code') c: string, @Body() d: any) { return this.own.updateDef(u, c, d); }
  @Patch('market/:code') @RequirePerms('crime.manage') mk(@CurrentUser() u: AuthUser, @Param('code') c: string, @Body() d: any) { return this.own.updateMarket(u, c, d); }
  @Patch('recipes/:code') @RequirePerms('crime.manage') rc(@CurrentUser() u: AuthUser, @Param('code') c: string, @Body() d: any) { return this.own.updateRecipe(u, c, d); }
  @Patch('contacts/:code') @RequirePerms('crime.manage') ct(@CurrentUser() u: AuthUser, @Param('code') c: string, @Body() d: any) { return this.own.updateContact(u, c, d); }
  @Post('groups/list') @HttpCode(200) @RequirePerms('crime.manage') gl(@CurrentUser() u: AuthUser, @Body() d: any) { return this.groups.ownerList(u, d.reason); }
  @Post('groups/:id/view') @HttpCode(200) @RequirePerms('crime.manage') gv(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.groups.ownerDetail(u, id, d.reason); }
  @Post('groups/:id/suspend') @HttpCode(200) @RequirePerms('crime.manage') gs(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.groups.ownerSuspend(u, id, d); }
  @Post('territories/list') @HttpCode(200) @RequirePerms('crime.manage') tl(@CurrentUser() u: AuthUser, @Body() d: any) { return this.terr.ownerList(u, d.reason); }
  @Patch('territories/:id') @RequirePerms('crime.manage') ts(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.terr.ownerSet(u, id, d); }
  @Post('economy/audit') @HttpCode(200) @RequirePerms('crime.audit') ea(@CurrentUser() u: AuthUser, @Body() d: any) { return this.market.ownerAudit(u, d.reason); }
  @Post('evidence/audit') @HttpCode(200) @RequirePerms('crime.audit') eva(@CurrentUser() u: AuthUser, @Body() d: any) { return this.own.evidenceAudit(u, d.reason); }
  @Get('evidence/:id/verify') @RequirePerms('crime.audit') evv(@Param('id') id: string) { return this.ev.verifyLog(id); }
  @Post('runs/audit') @HttpCode(200) @RequirePerms('crime.audit') ra(@CurrentUser() u: AuthUser, @Body() d: any) { return this.own.runsAudit(u, d.reason); }
  /** kézi ütemindítás (teszt / karbantartás): riasztások, lejáratok, tisztázás, razzia, területi ciklus – mind idempotens */
  @Post('tick') @HttpCode(200) @RequirePerms('crime.manage') async tick() {
    return { crime: await this.crime.tick(), laundering: await this.market.launderTick(), raids: await this.market.raidTick(), territory: await this.terr.cycle(), restock: (await this.market.restock(), true) };
  }
}
