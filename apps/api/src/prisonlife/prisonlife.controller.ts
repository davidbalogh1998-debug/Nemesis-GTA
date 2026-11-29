import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthUser, CurrentUser, RequirePerms } from '../common/auth.decorators';
import { bad } from '../common/errors';
import { PrisonLifeService } from './prisonlife.service';

const U = 'life.use';
const cid = (q: any) => { const c = String(q?.characterId || ''); if (!c) throw bad('CHARACTER_REQUIRED', 'Add meg a karaktert.'); return c; };

/** CORE 7.1 – Börtönélet (/api/prison-life/…). Fogvatartott: saját adatai; őr/intézetvezető: IC rangjog + szolgálat; tulajdonos: indoklással. */
@Controller('prison-life')
export class PrisonLifeController {
  constructor(private s: PrisonLifeService) {}
  @Get('me') @RequirePerms(U) me(@CurrentUser() u: AuthUser, @Query() q: any) { return this.s.me(u, cid(q)); }
  @Post('job') @HttpCode(200) @RequirePerms(U) job(@CurrentUser() u: AuthUser, @Body() d: any) { return this.s.chooseJob(u, d); }
  @Post('programs/enroll') @HttpCode(200) @RequirePerms(U) enroll(@CurrentUser() u: AuthUser, @Body() d: any) { return this.s.enroll(u, d); }
  @Post('shop/buy') @HttpCode(200) @RequirePerms(U) buy(@CurrentUser() u: AuthUser, @Body() d: any) { return this.s.shopBuy(u, d); }
  @Get('lawyer') @RequirePerms(U) lthread(@CurrentUser() u: AuthUser, @Query() q: any) { return this.s.lawyerThread(u, cid(q), String(q.with || '')); }
  @Post('lawyer') @HttpCode(200) @RequirePerms(U) lsend(@CurrentUser() u: AuthUser, @Body() d: any) { return this.s.lawyerSend(u, d); }
  @Post('visits/:id/conduct') @HttpCode(200) @RequirePerms(U) visit(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.s.conductVisit(u, id, d); }
  @Post('record/expunge') @HttpCode(200) @RequirePerms(U) expunge(@CurrentUser() u: AuthUser, @Body() d: any) { return this.s.expunge(u, d); }
  // őr / intézetvezető
  @Get('inmates/:id') @RequirePerms(U) file(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query() q: any) { return this.s.inmateFile(u, cid(q), id); }
  @Post('inmates/:id/discipline') @HttpCode(200) @RequirePerms(U) disc(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.s.discipline(u, id, d); }
  @Post('inmates/:id/job') @HttpCode(200) @RequirePerms(U) ajob(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.s.assignJob(u, id, d); }
  @Post('inmates/:id/revoke-parole') @HttpCode(200) @RequirePerms(U) revoke(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.s.revokeParole(u, id, d); }
  @Post('discipline/:id/annul') @HttpCode(200) @RequirePerms(U) annul(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: any) { return this.s.annulDiscipline(u, id, d); }
}

@Controller('prison-life/owner')
export class PrisonLifeOwnerController {
  constructor(private s: PrisonLifeService) {}
  @Get('overview') @RequirePerms('crime.manage') ov() { return this.s.ownerOverview(); }
  @Patch(':kind/:code') @RequirePerms('crime.manage') upd(@CurrentUser() u: AuthUser, @Param('kind') kind: any, @Param('code') code: string, @Body() d: any) { return this.s.ownerUpdate(u, kind, code, d); }
  @Post('tick') @HttpCode(200) @RequirePerms('crime.manage') tick() { return this.s.tick(); }
}
