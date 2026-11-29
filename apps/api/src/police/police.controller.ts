import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePerms } from '../common/auth.decorators';
import { bad } from '../common/errors';
import { PoliceOrgService } from './org.service';
import { PatrolService } from './patrol.service';
import { TrafficService } from './traffic.service';
import { CustodyService } from './custody.service';
import { InvestigationService } from './investigation.service';
import { CommandService } from './command.service';

const P = 'assets.own' as const;   // játékos (saját karakter); az IC rendőri jogot minden végpont a karakter tagságából ellenőrzi
type U = AuthUser;

/** CORE 8.0 – MDT 2.0 / rendőrségi játékkeretrendszer. Minden végpont: saját karakter + aktív rendőrségi tagság + (alapból) szolgálat. */
@ApiTags('police')
@Controller('police')
export class PoliceController {
  constructor(private org: PoliceOrgService, private pat: PatrolService, private tr: TrafficService, private cu: CustodyService, private inv: InvestigationService, private cmd: CommandService) {}
  // szervezet, karrier
  @Get('me') @RequirePerms(P) me(@CurrentUser() u: U, @Query('characterId') c: string) { return this.org.me(u, c); }
  @Get('dashboard') @RequirePerms(P) dash(@CurrentUser() u: U, @Query('characterId') c: string) { return this.cmd.dashboard(u, c); }
  @Get('units') @RequirePerms(P) units(@CurrentUser() u: U, @Query('characterId') c: string) { return this.org.units(u, c); }
  @Post('units/:code/assign') @HttpCode(200) @RequirePerms(P) assign(@CurrentUser() u: U, @Param('code') code: string, @Body() d: any) { return this.org.assign(u, code, d); }
  @Post('assignments/:id/end') @HttpCode(200) @RequirePerms(P) unassign(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.org.endAssignment(u, id, d); }
  @Get('trainings') @RequirePerms(P) trainings(@CurrentUser() u: U, @Query('characterId') c: string) { return this.org.trainings(u, c); }
  @Post('trainings/:code/enroll') @HttpCode(200) @RequirePerms(P) enroll(@CurrentUser() u: U, @Param('code') code: string, @Body() d: any) { return this.org.enroll(u, code, d); }
  @Post('trainings/records/:id/exam') @HttpCode(200) @RequirePerms(P) exam(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.org.examStart(u, id, d); }
  @Post('trainings/records/:id/submit') @HttpCode(200) @RequirePerms(P) examSubmit(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.org.examSubmit(u, id, d); }
  @Post('promotions') @HttpCode(200) @RequirePerms(P) promo(@CurrentUser() u: U, @Body() d: any) { return this.org.requestPromotion(u, d); }
  @Post('promotions/:id/decide') @HttpCode(200) @RequirePerms(P) promoD(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.org.decidePromotion(u, id, d); }
  @Post('reviews') @HttpCode(200) @RequirePerms(P) review(@CurrentUser() u: U, @Body() d: any) { return this.org.review(u, d); }
  @Post('discipline') @HttpCode(200) @RequirePerms(P) disc(@CurrentUser() u: U, @Body() d: any) { return this.org.discipline(u, d); }
  @Post('discipline/:id/annul') @HttpCode(200) @RequirePerms(P) discA(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.org.annulDiscipline(u, id, d); }
  // felszerelés
  @Get('assets') @RequirePerms(P) assets(@CurrentUser() u: U, @Query('characterId') c: string) { return this.org.assets(u, c); }
  @Post('equipment/checkout') @HttpCode(200) @RequirePerms(P) checkout(@CurrentUser() u: U, @Body() d: any) { return this.org.checkout(u, d); }
  @Post('equipment/:id/return') @HttpCode(200) @RequirePerms(P) ret(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.org.returnEquipment(u, id, d); }
  // járőr, diszpécser
  @Get('patrol/board') @RequirePerms(P) board(@CurrentUser() u: U, @Query('characterId') c: string) { return this.pat.board(u, c); }
  @Post('patrol/units') @HttpCode(200) @RequirePerms(P) pUnit(@CurrentUser() u: U, @Body() d: any) { return this.pat.create(u, d); }
  @Post('patrol/units/:id/join') @HttpCode(200) @RequirePerms(P) pJoin(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.pat.join(u, id, d); }
  @Post('patrol/leave') @HttpCode(200) @RequirePerms(P) pLeave(@CurrentUser() u: U, @Body() d: any) { return this.pat.leave(u, d); }
  @Post('patrol/status') @HttpCode(200) @RequirePerms(P) pStatus(@CurrentUser() u: U, @Body() d: any) { return this.pat.setStatus(u, d); }
  @Post('patrol/backup') @HttpCode(200) @RequirePerms(P) backup(@CurrentUser() u: U, @Body() d: any) { return this.pat.backup(u, d); }
  @Post('patrol/backup/:id/answer') @HttpCode(200) @RequirePerms(P) backupA(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.pat.answerBackup(u, id, d); }
  @Post('patrol/reports') @HttpCode(200) @RequirePerms(P) rep(@CurrentUser() u: U, @Body() d: any) { return this.pat.report(u, d); }
  @Get('patrol/shifts') @RequirePerms(P) shifts(@CurrentUser() u: U, @Query('characterId') c: string) { return this.pat.shifts(u, c); }
  // közlekedésrendészet
  @Post('traffic/stops') @HttpCode(200) @RequirePerms(P) stop(@CurrentUser() u: U, @Body() d: any) { return this.tr.stop(u, d); }
  @Post('traffic/stops/:id/check') @HttpCode(200) @RequirePerms(P) check(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.tr.check(u, id, d); }
  @Post('traffic/stops/:id/close') @HttpCode(200) @RequirePerms(P) closeStop(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.tr.closeStop(u, id, d); }
  @Post('traffic/fines') @HttpCode(200) @RequirePerms(P) tFine(@CurrentUser() u: U, @Body() d: any) { return this.tr.fine(u, d); }
  @Get('traffic/cameras') @RequirePerms(P) tCams(@CurrentUser() u: U, @Query('characterId') c: string) { return this.tr.cameras(u, c); }
  @Post('traffic/cameras') @HttpCode(200) @RequirePerms(P) tCam(@CurrentUser() u: U, @Body() d: any) { return this.tr.addCamera(u, d); }
  @Get('traffic/speed') @RequirePerms(P) speed(@CurrentUser() u: U, @Query('characterId') c: string) { return this.tr.speedEvents(u, c); }
  @Post('traffic/speed/:id') @HttpCode(200) @RequirePerms(P) speedP(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.tr.processSpeed(u, id, d); }
  @Get('traffic/anpr') @RequirePerms(P) anpr(@CurrentUser() u: U, @Query('characterId') c: string) { return this.tr.anprHits(u, c); }
  @Get('traffic/wanted') @RequirePerms(P) wanted(@CurrentUser() u: U, @Query('characterId') c: string) { return this.tr.wanted(u, c); }
  @Post('traffic/accidents') @HttpCode(200) @RequirePerms(P) acc(@CurrentUser() u: U, @Body() d: any) { return this.tr.accident(u, d); }
  @Post('traffic/impounds') @HttpCode(200) @RequirePerms(P) imp(@CurrentUser() u: U, @Body() d: any) { return this.tr.impound(u, d); }
  @Get('traffic/impounds') @RequirePerms(P) imps(@CurrentUser() u: U, @Query('characterId') c: string) { return this.tr.impounds(u, c); }
  @Get('traffic/impounds/mine') @RequirePerms(P) myImps(@CurrentUser() u: U, @Query('characterId') c: string) { return this.tr.myImpounds(u, c); }
  @Post('traffic/impounds/:id/release') @HttpCode(200) @RequirePerms(P) impR(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.tr.release(u, id, d); }
  @Post('traffic/impounds/:id/lift') @HttpCode(200) @RequirePerms(P) impL(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.tr.lift(u, id, d); }
  // intézkedés
  @Get('actions') @RequirePerms(P) actions(@CurrentUser() u: U, @Query('characterId') c: string, @Query('all') all?: string) { return this.cu.list(u, c, all !== '1'); }
  @Get('actions/mine') @RequirePerms(P) myActions(@CurrentUser() u: U, @Query('characterId') c: string) { return this.cu.mine(u, c); }
  @Get('actions/:id') @RequirePerms(P) action(@CurrentUser() u: U, @Param('id') id: string, @Query('characterId') c: string) { return this.cu.detail(u, id, c); }
  @Post('actions') @HttpCode(200) @RequirePerms(P) aOpen(@CurrentUser() u: U, @Body() d: any) { return this.cu.open(u, d); }
  @Post('actions/:id/identify') @HttpCode(200) @RequirePerms(P) aId(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cu.identify(u, id, d); }
  @Post('actions/:id/transition') @HttpCode(200) @RequirePerms(P) aTr(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cu.transition(u, id, d); }
  @Post('actions/:id/search') @HttpCode(200) @RequirePerms(P) aSearch(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cu.search(u, id, d); }
  @Post('actions/:id/seize') @HttpCode(200) @RequirePerms(P) aSeize(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cu.seize(u, id, d); }
  @Post('seizures/:id/return') @HttpCode(200) @RequirePerms(P) sRet(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cu.returnSeized(u, id, d); }
  @Post('actions/:id/book') @HttpCode(200) @RequirePerms(P) aBook(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cu.book(u, id, d); }
  @Post('actions/:id/custody') @HttpCode(200) @RequirePerms(P) aCust(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cu.custody(u, id, d); }
  @Post('actions/:id/lawyer') @HttpCode(200) @RequirePerms(P) aLaw(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cu.lawyer(u, id, d); }
  @Post('actions/:id/interrogate') @HttpCode(200) @RequirePerms(P) aInt(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cu.interrogate(u, id, d); }
  @Post('actions/:id/release') @HttpCode(200) @RequirePerms(P) aRel(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cu.release(u, id, d); }
  @Post('actions/:id/handover') @HttpCode(200) @RequirePerms(P) aHand(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cu.handover(u, id, d); }
  // nyomozás, bizonyíték, kamera
  @Post('cases/:id/assign') @HttpCode(200) @RequirePerms(P) cAssign(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.inv.assign(u, id, d); }
  @Get('cases/:id/timeline') @RequirePerms(P) cTl(@CurrentUser() u: U, @Param('id') id: string, @Query('characterId') c: string) { return this.inv.timeline(u, id, c); }
  @Post('cases/:id/photos') @HttpCode(200) @RequirePerms(P) cPhoto(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.inv.photo(u, id, d); }
  @Post('cases/:id/forward') @HttpCode(200) @RequirePerms(P) cFwd(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.inv.forward(u, id, d); }
  @Post('cases/:id/close') @HttpCode(200) @RequirePerms(P) cClose(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.inv.close(u, id, d); }
  @Post('bio/match') @HttpCode(200) @RequirePerms(P) bio(@CurrentUser() u: U, @Body() d: any) { return this.inv.bioMatch(u, d); }
  @Get('evidence/:id/chain') @RequirePerms(P) chain(@CurrentUser() u: U, @Param('id') id: string, @Query('characterId') c: string) { return this.inv.chain(u, id, c); }
  @Get('cameras') @RequirePerms(P) cams(@CurrentUser() u: U, @Query('characterId') c: string) { return this.inv.cameras(u, c); }
  @Post('cameras') @HttpCode(200) @RequirePerms(P) cam(@CurrentUser() u: U, @Body() d: any) { return this.inv.addCctv(u, d); }
  @Get('recordings') @RequirePerms(P) recs(@CurrentUser() u: U, @Query('characterId') c: string, @Query('camera') cam?: string) { return this.inv.recordings(u, c, { camera: cam }); }
  @Post('recordings/:id/attach') @HttpCode(200) @RequirePerms(P) recA(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.inv.attachRecording(u, id, d); }
  @Post('bodycam') @HttpCode(200) @RequirePerms(P) bodycam(@CurrentUser() u: U, @Body() d: any) { return this.inv.bodycam(u, d); }
  // különleges egység, belső ellenőrzés, MDT-listák
  @Get('special') @RequirePerms(P) sp(@CurrentUser() u: U, @Query('characterId') c: string) { return this.cmd.incidents(u, c); }
  @Get('special/:id') @RequirePerms(P) spD(@CurrentUser() u: U, @Param('id') id: string, @Query('characterId') c: string) { return this.cmd.incidentDetail(u, id, c); }
  @Post('special') @HttpCode(200) @RequirePerms(P) spO(@CurrentUser() u: U, @Body() d: any) { return this.cmd.incidentOpen(u, d); }
  @Post('special/:id/log') @HttpCode(200) @RequirePerms(P) spL(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cmd.incidentLog(u, id, d); }
  @Post('special/:id/close') @HttpCode(200) @RequirePerms(P) spC(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cmd.incidentClose(u, id, d); }
  @Post('ia/complaints') @HttpCode(200) @RequirePerms(P) iaC(@CurrentUser() u: U, @Body() d: any) { return this.cmd.complain(u, d); }
  @Get('ia/cases') @RequirePerms(P) iaL(@CurrentUser() u: U, @Query('characterId') c: string) { return this.cmd.iaCases(u, c); }
  @Post('ia/cases/:id/take') @HttpCode(200) @RequirePerms(P) iaT(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cmd.iaTake(u, id, d); }
  @Get('ia/cases/:id/activity') @RequirePerms(P) iaA(@CurrentUser() u: U, @Param('id') id: string, @Query('characterId') c: string) { return this.cmd.iaActivity(u, id, c); }
  @Post('ia/cases/:id/finding') @HttpCode(200) @RequirePerms(P) iaF(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cmd.iaFinding(u, id, d); }
  @Get('lists/:kind') @RequirePerms(P) lists(@CurrentUser() u: U, @Param('kind') k: string, @Query('characterId') c: string) { return this.cmd.lists(u, c, k); }
}

/** Owner Control Center – rendőrség (OOC). OOC adminjog NEM ad IC rendőri hozzáférést: ezek konfigurációs és statisztikai végpontok. */
@ApiTags('owner-police')
@Controller('owner/police')
export class PoliceOwnerController {
  constructor(private cmd: CommandService, private cu: CustodyService, private inv: InvestigationService) {}
  @Get('overview') @RequirePerms('state.manage') overview() { return this.cmd.ownerOverview(); }
  @Patch('units/:code') @RequirePerms('state.manage') unit(@CurrentUser() u: U, @Param('code') c: string, @Body() d: any) { return this.cmd.ownerUnit(u, c, d); }
  @Post('units/:code') @HttpCode(200) @RequirePerms('state.manage') unitNew(@CurrentUser() u: U, @Param('code') c: string, @Body() d: any) { return this.cmd.ownerUnit(u, c, { ...d, create: true }); }
  @Patch('ranks/:code') @RequirePerms('state.manage') rank(@CurrentUser() u: U, @Param('code') c: string, @Body() d: any) { return this.cmd.ownerRank(u, c, d); }
  @Patch('trainings/:code') @RequirePerms('state.manage') tr(@CurrentUser() u: U, @Param('code') c: string, @Body() d: any) { return this.cmd.ownerSimple(u, 'trainings', c, d); }
  @Patch('assets/:code') @RequirePerms('state.manage') as(@CurrentUser() u: U, @Param('code') c: string, @Body() d: any) { return this.cmd.ownerSimple(u, 'assets', c, d); }
  @Patch('alert-rules/:cat') @RequirePerms('state.manage') ar(@CurrentUser() u: U, @Param('cat') c: string, @Body() d: any) { return this.cmd.ownerSimple(u, 'alert-rules', c, d); }
  @Post('cameras') @HttpCode(200) @RequirePerms('state.manage') cam(@CurrentUser() u: U, @Body() d: any) { if (!d?.reason || String(d.reason).trim().length < 10) throw bad('REASON_REQUIRED', 'Indoklás kötelező (min. 10 karakter).'); return this.inv.addCctv(u, d, true); }
  @Post('actions/:id/force-release') @HttpCode(200) @RequirePerms('state.manage') fr(@CurrentUser() u: U, @Param('id') id: string, @Body() d: any) { return this.cu.ownerForceRelease(u, id, d); }
  @Get('evidence/verify') @RequirePerms('state.manage') ev() { return this.inv.verifyEvidence(); }
  @Post('tick') @HttpCode(200) @RequirePerms('state.manage') async tick() { return { custody: await this.cu.tick(), cameras: await this.inv.purge() }; }
}
