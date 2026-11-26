import { sql } from 'kysely';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Public, RequirePerms } from '../common/auth.decorators';
import { forbidden } from '../common/errors';
import { mockAdapterAllowed } from '../config/config';
import { StateCore, IC_PERMISSIONS, INSTITUTION_TYPES } from './core';
import { InstitutionsService } from './institutions.service';
import { CitizenService } from './citizen.service';
import { PoliceService } from './police.service';
import { DispatchService } from './dispatch.service';
import { HealthService } from './health.service';
import { JusticeService } from './justice.service';
import { PrisonService } from './prison.service';
import { TransportService } from './transport.service';
import { FinesService } from './fines.service';
import * as D from './dto';

/** IC (játékbeli) felületek: OOC szinten csak a karaktertulajdon (assets.own) kell; a tényleges jogot az intézményi rang adja – minden szolgáltatás ellenőrzi. */
const P = 'assets.own' as const;

@ApiTags('gov-institutions')
@Controller('gov/institutions')
export class InstitutionsController {
  constructor(private s: InstitutionsService, private k: StateCore) {}
  @Public() @Get('meta') meta() { return { types: INSTITUTION_TYPES, permissions: IC_PERMISSIONS }; }
  @Public() @Get() list() { return this.s.list(); }
  @Get('mine') @RequirePerms(P) mine(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.mine(u, cid); }
  @Get('roster') @RequirePerms(P) roster(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.roster(u, cid); }
  @Post('duty/start') @HttpCode(200) @RequirePerms(P) dutyStart(@CurrentUser() u: AuthUser, @Body() d: D.DutyStartDto) { return this.s.dutyStart(u, d, 'WEB'); }
  @Post('duty/end') @HttpCode(200) @RequirePerms(P) dutyEnd(@CurrentUser() u: AuthUser, @Body() d: D.CharDto) { return this.s.dutyEnd(u, d); }
  /** Mock Game Adapter szolgálat (fizetett műszak) – CSAK teszt-fiókkal és BRIDGE_MOCK=on mellett. */
  @Post('duty/mock-start') @HttpCode(200) @RequirePerms(P) async mockStart(@CurrentUser() u: AuthUser, @Body() d: D.DutyStartDto) { await this.mockGuard(u); return this.s.dutyStart(u, d, 'MOCK_ADAPTER'); }
  @Post('assets/:id/assign') @HttpCode(200) @RequirePerms(P) assign(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.AssignAssetDto) { return this.s.assignAsset(u, id, d); }
  @Public() @Get(':id') detail(@Param('id') id: string) { return this.s.publicDetail(id); }
  @Get(':id/inside') @RequirePerms(P) inside(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.s.inside(u, cid, id); }
  @Post(':id/members') @HttpCode(200) @RequirePerms(P) hire(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.HireDto) { return this.s.hire(u, id, d); }
  @Post(':id/members/:mid/rank') @HttpCode(200) @RequirePerms(P) rank(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('mid') mid: string, @Body() d: D.SetRankDto) { return this.s.setRank(u, id, mid, d); }
  @Post(':id/members/:mid/remove') @HttpCode(200) @RequirePerms(P) remove(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('mid') mid: string, @Body() d: D.RemoveMemberDto) { return this.s.removeMember(u, id, mid, d); }
  @Post(':id/assets') @HttpCode(200) @RequirePerms(P) asset(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.AddAssetDto) { return this.s.addAsset(u, id, d); }
  @Post(':id/procure') @HttpCode(200) @RequirePerms(P) procure(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ProcureDto) { return this.s.procure(u, id, d); }
  private async mockGuard(u: AuthUser) {
    if (!mockAdapterAllowed()) throw forbidden('BRIDGE_MOCK_DISABLED', 'A Mock Game Adapter ki van kapcsolva.');
    const usr = await this.k.db.selectFrom('users').select('is_test').where('id', '=', u.id).executeTakeFirstOrThrow();
    if (!usr.is_test) throw forbidden('MOCK_LIVE_ACCOUNT', 'A szimulált szolgálat csak teszt-fiókkal használható.');
  }
}

@ApiTags('gov-ugyfelkapu')
@Controller('gov/citizen')
export class CitizenController {
  constructor(private s: CitizenService) {}
  @Public() @Get('document-types') types() { return this.s.types(); }
  @Public() @Post('verify') @HttpCode(200) verify(@Body() d: D.VerifyDto) { return this.s.verify(d); }
  @Get('documents') @RequirePerms(P) docs(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.myDocuments(u, cid); }
  @Post('applications') @HttpCode(200) @RequirePerms(P) apply(@CurrentUser() u: AuthUser, @Body() d: D.ApplyDocDto) { return this.s.apply(u, d); }
  @Get('applications/queue') @RequirePerms(P) queue(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.reviewQueue(u, cid); }
  @Post('applications/:id/decide') @HttpCode(200) @RequirePerms(P) decide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.DecideDto) { return this.s.decide(u, id, d); }
  @Post('documents/:id/status') @HttpCode(200) @RequirePerms(P) docStatus(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.DocStatusDto) { return this.s.setDocStatus(u, id, d); }
  @Post('appointments') @HttpCode(200) @RequirePerms(P) book(@CurrentUser() u: AuthUser, @Body() d: D.BookDto) { return this.s.book(u, d); }
  @Post('appointments/:id/cancel') @HttpCode(200) @RequirePerms(P) cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CharDto) { return this.s.cancelBooking(u, id, d); }
  @Get('appointments/staff') @RequirePerms(P) staffAppt(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.staffAppointments(u, cid); }
  @Post('complaints') @HttpCode(200) @RequirePerms(P) complain(@CurrentUser() u: AuthUser, @Body() d: D.ComplainDto) { return this.s.complain(u, d); }
  @Get('complaints/queue') @RequirePerms(P) cq(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.complaintsQueue(u, cid); }
  @Post('complaints/:id/decide') @HttpCode(200) @RequirePerms(P) cdecide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.DecideComplaintDto) { return this.s.decideComplaint(u, id, d); }
  @Get('fines') @RequirePerms(P) fines(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.myFines(u, cid); }
  @Post('fines/:id/pay') @HttpCode(200) @RequirePerms(P) payFine(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.PayDto) { return this.s.payFine(u, id, d); }
  @Get('tax') @RequirePerms(P) tax(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.taxOverview(u, cid); }
  @Post('tax/declarations') @HttpCode(200) @RequirePerms(P) declare(@CurrentUser() u: AuthUser, @Body() d: D.DeclareDto) { return this.s.declare(u, d); }
  @Post('tax/debts/:id/pay') @HttpCode(200) @RequirePerms(P) payTax(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.PayDto) { return this.s.payTaxDebt(u, id, d); }
  @Get('property-registry') @RequirePerms(P) registry(@CurrentUser() u: AuthUser, @Query('characterId') cid: string, @Query('propertyId') pid?: string) { return this.s.propertyRegistry(u, cid, pid); }
  @Get('vehicles') @RequirePerms(P) vehicles(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.myVehicles(u, cid); }
  @Post('vehicle-transfers') @HttpCode(200) @RequirePerms(P) transfer(@CurrentUser() u: AuthUser, @Body() d: D.TransferStartDto) { return this.s.transferStart(u, d); }
  @Post('vehicle-transfers/:id/decide') @HttpCode(200) @RequirePerms(P) tdecide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.AcceptPayDto) { return this.s.transferDecide(u, id, d); }
}

@ApiTags('gov-police-mdt')
@Controller('gov/police')
export class PoliceController {
  constructor(private s: PoliceService) {}
  @Get('search') @RequirePerms(P) search(@CurrentUser() u: AuthUser, @Query('characterId') cid: string, @Query('q') q: string) { return this.s.search(u, cid, q); }
  @Get('persons/:ref') @RequirePerms(P) person(@CurrentUser() u: AuthUser, @Param('ref') ref: string, @Query('characterId') cid: string) { return this.s.person(u, cid, ref); }
  @Get('plates/:plate') @RequirePerms(P) plate(@CurrentUser() u: AuthUser, @Param('plate') p: string, @Query('characterId') cid: string) { return this.s.plate(u, cid, p); }
  @Get('cases') @RequirePerms(P) cases(@CurrentUser() u: AuthUser, @Query('characterId') cid: string, @Query('status') status?: string) { return this.s.cases(u, cid, { status }); }
  @Post('cases') @HttpCode(200) @RequirePerms(P) createCase(@CurrentUser() u: AuthUser, @Body() d: D.CaseDto) { return this.s.createCase(u, d); }
  @Get('cases/:id') @RequirePerms(P) caseDetail(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.s.caseDetail(u, cid, id); }
  @Post('cases/:id/notes') @HttpCode(200) @RequirePerms(P) note(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CaseNoteDto) { return this.s.caseNote(u, id, d); }
  @Post('cases/:id/participants') @HttpCode(200) @RequirePerms(P) part(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ParticipantDto) { return this.s.addParticipant(u, id, d); }
  @Post('cases/:id/evidence') @HttpCode(200) @RequirePerms(P) ev(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.EvidenceDto) { return this.s.addEvidence(u, id, d); }
  @Post('cases/:id/statements') @HttpCode(200) @RequirePerms(P) st(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.StatementDto) { return this.s.addStatement(u, id, d); }
  @Post('evidence/:id/move') @HttpCode(200) @RequirePerms(P) evMove(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.EvidenceMoveDto) { return this.s.moveEvidence(u, id, d); }
  @Post('reports') @HttpCode(200) @RequirePerms(P) report(@CurrentUser() u: AuthUser, @Body() d: D.ReportDto) { return this.s.report(u, d); }
  @Get('reports/mine') @RequirePerms(P) myReports(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.myReports(u, cid); }
  @Get('reports') @RequirePerms(P) reports(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.reports(u, cid); }
  @Post('reports/:id/handle') @HttpCode(200) @RequirePerms(P) handle(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.AcceptDto) { return this.s.handleReport(u, id, d); }
  @Post('fines') @HttpCode(200) @RequirePerms(P) fine(@CurrentUser() u: AuthUser, @Body() d: D.FineDto) { return this.s.issueFine(u, d); }
  @Post('warrants') @HttpCode(200) @RequirePerms(P) warrant(@CurrentUser() u: AuthUser, @Body() d: D.WarrantDto) { return this.s.requestWarrant(u, d); }
  @Get('warrants/pending') @RequirePerms(P) wp(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.warrantsPending(u, cid); }
  @Post('warrants/:id/decide') @HttpCode(200) @RequirePerms(P) wd(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.DecideDto) { return this.s.decideWarrant(u, id, d); }
  @Get('bolos') @RequirePerms(P) bolos(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.bolos(u, cid); }
  @Post('bolos') @HttpCode(200) @RequirePerms(P) bolo(@CurrentUser() u: AuthUser, @Body() d: D.BoloDto) { return this.s.createBolo(u, d); }
  @Post('bolos/:id/clear') @HttpCode(200) @RequirePerms(P) clear(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CharDto) { return this.s.clearBolo(u, id, d); }
  @Get('arrests') @RequirePerms(P) arrests(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.arrests(u, cid); }
  @Post('arrests') @HttpCode(200) @RequirePerms(P) arrest(@CurrentUser() u: AuthUser, @Body() d: D.ArrestDto) { return this.s.arrest(u, d); }
  @Post('arrests/:id/release') @HttpCode(200) @RequirePerms(P) release(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.NoteDto) { return this.s.release(u, id, d); }
  @Get('query-log') @RequirePerms(P) qlog(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.queryLog(u, cid); }
}

@ApiTags('gov-dispatch')
@Controller('gov/dispatch')
export class DispatchController {
  constructor(private s: DispatchService) {}
  @Post('112') @HttpCode(200) @RequirePerms(P) call(@CurrentUser() u: AuthUser, @Body() d: D.Call112Dto) { return this.s.call112(u, d); }
  @Get('my-calls') @RequirePerms(P) mine(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.myCalls(u, cid); }
  @Get('board') @RequirePerms(P) board(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.board(u, cid); }
  @Get('stats') @RequirePerms(P) stats(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.stats(u, cid); }
  @Post('units') @HttpCode(200) @RequirePerms(P) unit(@CurrentUser() u: AuthUser, @Body() d: D.UnitDto) { return this.s.createUnit(u, d); }
  @Post('units/:id/position') @HttpCode(200) @RequirePerms(P) pos(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.PositionDto) { return this.s.manualPosition(u, id, d); }
  @Post('simulate') @HttpCode(200) @RequirePerms(P) sim(@CurrentUser() u: AuthUser, @Body() d: D.SimulateDto) { return this.s.simulate(u, d); }
  @Get('calls/:id') @RequirePerms(P) detail(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.s.callDetail(u, cid, id); }
  @Post('calls/:id/assign') @HttpCode(200) @RequirePerms(P) assign(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.AssignDto) { return this.s.assign(u, id, d); }
  @Post('calls/:id/status') @HttpCode(200) @RequirePerms(P) status(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CallStatusDto) { return this.s.status(u, id, d); }
  @Post('calls/:id/messages') @HttpCode(200) @RequirePerms(P) msg(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.MessageDto) { return this.s.message(u, id, d); }
}

@ApiTags('gov-health')
@Controller('gov/health')
export class HealthGovController {
  constructor(private s: HealthService) {}
  @Get('mine') @RequirePerms(P) mine(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.mine(u, cid); }
  @Post('bills/:id/pay') @HttpCode(200) @RequirePerms(P) pay(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.PayDto) { return this.s.payBill(u, id, d); }
  @Post('insurance') @HttpCode(200) @RequirePerms(P) ins(@CurrentUser() u: AuthUser, @Body() d: D.InsuranceDto) { return this.s.buyInsurance(u, d); }
  @Get('queue') @RequirePerms(P) queue(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.queue(u, cid); }
  @Get('patients/:ref') @RequirePerms(P) patient(@CurrentUser() u: AuthUser, @Param('ref') ref: string, @Query('characterId') cid: string) { return this.s.patient(u, cid, ref); }
  @Patch('patients/:ref') @RequirePerms(P) upd(@CurrentUser() u: AuthUser, @Param('ref') ref: string, @Body() d: D.MedRecordDto) { return this.s.updateRecord(u, ref, d); }
  @Post('events') @HttpCode(200) @RequirePerms(P) rec(@CurrentUser() u: AuthUser, @Body() d: D.MedEventDto) { return this.s.record(u, d); }
  @Post('prescriptions') @HttpCode(200) @RequirePerms(P) rx(@CurrentUser() u: AuthUser, @Body() d: D.PrescribeDto) { return this.s.prescribe(u, d); }
  @Post('prescriptions/:id/dispense') @HttpCode(200) @RequirePerms(P) disp(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CharDto) { return this.s.dispense(u, id, d); }
}

@ApiTags('gov-justice')
@Controller('gov/justice')
export class JusticeController {
  constructor(private s: JusticeService) {}
  @Public() @Get('laws') laws(@Query('category') category?: string, @Query('at') at?: string) { return this.s.laws({ category, at }); }
  @Public() @Get('laws/:code/history') hist(@Param('code') code: string) { return this.s.lawHistory(code); }
  @Get('cases') @RequirePerms(P) list(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.list(u, cid); }
  @Post('cases') @HttpCode(200) @RequirePerms(P) file(@CurrentUser() u: AuthUser, @Body() d: D.FileCaseDto) { return this.s.file(u, d); }
  @Get('cases/:id') @RequirePerms(P) detail(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('characterId') cid: string) { return this.s.detail(u, cid, id); }
  @Post('cases/:id/manage') @HttpCode(200) @RequirePerms(P) manage(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ManageCaseDto) { return this.s.manage(u, id, d); }
  @Post('cases/:id/bail') @HttpCode(200) @RequirePerms(P) bail(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.BailDto) { return this.s.setBail(u, id, d); }
  @Post('cases/:id/verdict') @HttpCode(200) @RequirePerms(P) verdict(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.VerdictDto) { return this.s.verdict(u, id, d); }
  @Post('bails/:id/pay') @HttpCode(200) @RequirePerms(P) payBail(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.PayDto) { return this.s.payBail(u, id, d); }
  @Post('verdicts/:id/appeal') @HttpCode(200) @RequirePerms(P) appeal(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.AppealDto) { return this.s.appeal(u, id, d); }
  @Post('appeals/:id/decide') @HttpCode(200) @RequirePerms(P) decide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.DecideAppealDto) { return this.s.decideAppeal(u, id, d); }
  @Post('enforcements/:id/retry') @HttpCode(200) @RequirePerms(P) retry(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CharDto) { return this.s.enforceDamages(id, u, d.characterId); }
}

@ApiTags('gov-prison')
@Controller('gov/prison')
export class PrisonController {
  constructor(private s: PrisonService) {}
  @Get('me') @RequirePerms(P) me(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.myStatus(u, cid); }
  @Get('inmates') @RequirePerms(P) list(@CurrentUser() u: AuthUser, @Query('characterId') cid: string) { return this.s.list(u, cid); }
  @Post('inmates/:id/work') @HttpCode(200) @RequirePerms(P) work(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.PrisonWorkDto) { return this.s.work(u, id, d); }
  @Post('inmates/:id/parole') @HttpCode(200) @RequirePerms(P) parole(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.NoteDto) { return this.s.parole(u, id, d); }
  @Post('visits') @HttpCode(200) @RequirePerms(P) visit(@CurrentUser() u: AuthUser, @Body() d: D.VisitDto) { return this.s.requestVisit(u, d); }
  @Post('visits/:id/decide') @HttpCode(200) @RequirePerms(P) vdecide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.DecideDto) { return this.s.decideVisit(u, id, d); }
}

@ApiTags('gov-transport')
@Controller('gov/transport')
export class TransportController {
  constructor(private s: TransportService) {}
  @Post('kresz') @HttpCode(200) @RequirePerms(P) kresz(@CurrentUser() u: AuthUser, @Body() d: D.KreszStartDto) { return this.s.kreszStart(u, d); }
  @Post('kresz/:id/submit') @HttpCode(200) @RequirePerms(P) submit(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.KreszSubmitDto) { return this.s.kreszSubmit(u, id, d); }
  @Post('driving-tests') @HttpCode(200) @RequirePerms(P) dt(@CurrentUser() u: AuthUser, @Body() d: D.DrivingTestDto) { return this.s.drivingTest(u, d); }
  @Post('vehicles/:id/inspection') @HttpCode(200) @RequirePerms(P) insp(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.PayDto) { return this.s.inspection(u, id, d); }
  @Post('vehicles/:id/registration') @HttpCode(200) @RequirePerms(P) reg(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.RegistrationDto) { return this.s.registration(u, id, d); }
  @Post('parking-permits') @HttpCode(200) @RequirePerms(P) park(@CurrentUser() u: AuthUser, @Body() d: D.ParkingDto) { return this.s.parking(u, d); }
  @Post('licenses/revoke') @HttpCode(200) @RequirePerms(P) revoke(@CurrentUser() u: AuthUser, @Body() d: D.RevokeLicenseDto) { return this.s.revokeLicense(u, d); }
  @Get('registry/:plate') @RequirePerms(P) lookup(@CurrentUser() u: AuthUser, @Param('plate') p: string, @Query('characterId') cid: string) { return this.s.registryLookup(u, cid, p); }
}

/** Owner Control Center – Állam. OOC jog (state.manage); minden érzékeny módosítás indoklással és audit-naplóval. Az OOC adminisztráció nem jelenik meg IC nyilvántartásban. */
@ApiTags('owner-state')
@Controller('owner/state')
export class OwnerStateController {
  constructor(private inst: InstitutionsService, private justice: JusticeService, private prison: PrisonService, private fines: FinesService, private core: StateCore) {}
  @Get('fines/overdue/preview') @RequirePerms('state.manage') overduePreview() { return this.fines.preview(); }
  @Post('fines/overdue/run') @HttpCode(200) @RequirePerms('state.manage') overdueRun(@CurrentUser() u: AuthUser, @Body() d: D.OverdueRunDto) { return this.fines.run('RUN', u, d.reason); }
  @Get('fines/overdue/runs') @RequirePerms('state.audit') overdueRuns() { return this.fines.runs(); }
  @Get('signing-keys') @RequirePerms('state.manage') keys() { return this.keyStatus(); }
  /** CORE 5.1: kulcsállapot a kezelőfelülethez – titok SOHA nem kerül a válaszba (csak kid, verzió, ujjlenyomat, okmányszám). */
  private async keyStatus() {
    const info = StateCore.keyInfo();
    const counts = (await sql<any>`SELECT sig_kid, count(*)::int n, count(*) FILTER (WHERE status='VALID')::int valid FROM documents GROUP BY 1`.execute(this.core.db)).rows;
    const by = new Map(counts.map((c: any) => [c.sig_kid, c]));
    const known = new Set(info.map((i) => i.kid));
    return { items: info.map((i) => ({ ...i, documents: by.get(i.kid)?.n || 0, validDocuments: by.get(i.kid)?.valid || 0 })),
      missing: counts.filter((c: any) => !known.has(c.sig_kid)).map((c: any) => ({ kid: c.sig_kid, documents: c.n, note: 'Ezzel a kulccsal aláírt okmányok jelenleg NEM ellenőrizhetők – a kulcsot vissza kell tenni a gyűrűbe.' })),
      configuredViaEnv: !!process.env.DOCUMENT_SIGNING_KEYS,
      note: 'A titkos kulcsok értéke nem jelenik meg és nem módosítható a böngészőből. Kulcscsere: új "kid=titok" bejegyzés a DOCUMENT_SIGNING_KEYS-be, DOCUMENT_SIGNING_ACTIVE_KID átállítása, újraindítás. A régi kulcsot addig ne távolítsd el, amíg vele aláírt okmány létezik.' };
  }
  /** Mintavételes önellenőrzés: kulcsonként a legutóbbi N okmány aláírásának ellenőrzése. Auditált. */
  @Post('signing-keys/self-check') @HttpCode(200) @RequirePerms('state.manage') async keyCheck(@CurrentUser() u: AuthUser, @Body() d: D.OverdueRunDto) {
    const kids = (await sql<any>`SELECT DISTINCT sig_kid FROM documents`.execute(this.core.db)).rows.map((r: any) => r.sig_kid);
    const out: any[] = [];
    for (const kid of kids) {
      const docs = (await sql<any>`SELECT public_id, type_code, character_id, issued_at, expires_at, data, signature, sig_kid FROM documents WHERE sig_kid = ${kid} ORDER BY issued_at DESC LIMIT 50`.execute(this.core.db)).rows;
      let ok = 0, bad = 0, unavailable = 0;
      for (const x of docs) { const v = this.core.verifySig(x); if (v === 'KEY_UNAVAILABLE') unavailable++; else if (v) ok++; else bad++; }
      out.push({ kid, checked: docs.length, ok, failed: bad, keyUnavailable: unavailable });
    }
    await this.core.audit.log('state.signing.selfcheck', { actor: u.id, targetType: 'documents', targetId: 'keyring', data: { reason: d.reason, result: out } });
    return { items: out };
  }
  @Get('institutions/:id/members') @RequirePerms('state.manage') members(@Param('id') id: string) { return this.inst.ownerMembers(id); }
  @Patch('institutions/:id') @RequirePerms('state.manage') upd(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.OwnerInstDto) { return this.inst.ownerUpdate(u, id, d); }
  @Post('institutions/:id/ranks') @HttpCode(200) @RequirePerms('state.manage') rank(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.OwnerRankDto) { return this.inst.ownerRank(u, id, d); }
  @Post('institutions/:id/members') @HttpCode(200) @RequirePerms('state.manage') add(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.OwnerMemberDto) { return this.inst.ownerAddMember(u, id, d); }
  @Post('institutions/:id/members/:mid/leader') @HttpCode(200) @RequirePerms('state.manage') leader(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('mid') mid: string, @Body() d: D.OwnerLeaderDto) { return this.inst.ownerSetLeader(u, id, mid, d); }
  @Post('institutions/:id/members/:mid/remove') @HttpCode(200) @RequirePerms('state.manage') rm(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('mid') mid: string, @Body() d: D.OwnerRemoveDto) { return this.inst.removeMember(u, id, mid, d, true); }
  @Post('institutions/:id/budget') @HttpCode(200) @RequirePerms('state.manage') budget(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.AllocateDto) { return this.inst.allocate(u, id, d); }
  @Post('institutions/:id/payroll') @HttpCode(200) @RequirePerms('state.manage') payroll(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.KeyDto) { return this.inst.payroll(u, id, d.idempotencyKey); }
  @Post('institutions/:id/vehicles') @HttpCode(200) @RequirePerms('state.manage') veh(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.InstVehicleDto) { return this.inst.buyVehicle(u, id, d); }
  @Post('laws') @HttpCode(200) @RequirePerms('state.manage') law(@CurrentUser() u: AuthUser, @Body() d: D.LawDto) { return this.justice.publishLaw(u, d); }
  @Post('prison/tick') @HttpCode(200) @RequirePerms('state.manage') tick() { return this.prison.tickAll(); }
  @Get('audit') @RequirePerms('state.audit') audit(@Query('action') action?: string, @Query('limit') limit?: string) { return this.inst.auditLog({ action, limit: limit ? Number(limit) : undefined }); }
}
