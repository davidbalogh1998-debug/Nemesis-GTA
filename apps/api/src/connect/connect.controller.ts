import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, RequirePerms } from '../common/auth.decorators';
import { ChatService } from './chat.service';
import { FilesService } from './files.service';
import { PushService } from './push.service';
import { SocialService } from './social.service';
import { VoiceService } from './voice.service';
import { SupportService, TICKET_CATEGORIES } from './support.service';
import { InterviewService } from './interview.service';
import { ModerationService } from './moderation.service';
import { ConnectOwnerService } from './owner.service';
import * as D from './dto';
import { can } from '../common/roles';

const U = 'connect.use' as const;

@ApiTags('connect')
@Controller('connect')
export class ConnectController {
  constructor(private push: PushService, private chat: ChatService, private files: FilesService, private social: SocialService, private voice: VoiceService, private support: SupportService,
    private iv: InterviewService, private mod: ModerationService) {}

  @Get('bootstrap') @RequirePerms(U) async boot(@CurrentUser() u: AuthUser) {
    const [me, ch, n] = await Promise.all([this.social.me(u), this.chat.list(u), this.social.notifications(u)]);
    return { me, ...ch, notifications: n, voiceAvailable: this.voice.configured(), ws: '/api/ws', ticketCategories: TICKET_CATEGORIES,
      perms: Object.fromEntries(['connect.moderate', 'connect.manage', 'connect.investigate', 'support.handle', 'support.sensitive', 'whitelist.interview', 'whitelist.review', 'assets.own'].map((p) => [p, can(u.role, p as any)])) };
  }
  // ---------- chat ----------
  @Get('channels') @RequirePerms(U) channels(@CurrentUser() u: AuthUser) { return this.chat.list(u); }
  @Post('dm') @HttpCode(200) @RequirePerms(U) dm(@CurrentUser() u: AuthUser, @Body() d: D.DmDto) { return this.chat.openDm(u, d); }
  @Post('channels/:id/leave') @HttpCode(200) @RequirePerms(U) leave(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.chat.leave(u, id); }
  @Get('channels/:id/messages') @RequirePerms(U) history(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('before') before?: string, @Query('after') after?: string, @Query('limit') limit?: string) { return this.chat.history(u, id, { before, after, limit: limit ? Number(limit) : undefined }); }
  @Post('channels/:id/messages') @HttpCode(200) @RequirePerms(U) send(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.SendDto) { return this.chat.send(u, id, d); }
  @Get('channels/:id/pins') @RequirePerms(U) pins(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.chat.pins(u, id); }
  @Post('channels/:id/read') @HttpCode(200) @RequirePerms(U) read(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ReadDto) { return this.chat.markRead(u, id, d.lastId); }
  @Patch('messages/:id') @RequirePerms(U) edit(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.EditDto) { return this.chat.edit(u, id, d); }
  @Post('messages/:id/delete') @HttpCode(200) @RequirePerms(U) del(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.DeleteDto) { return this.chat.remove(u, id, d.reason); }
  @Post('messages/:id/reactions') @HttpCode(200) @RequirePerms(U) react(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ReactDto) { return this.chat.react(u, id, d.emoji, d.on); }
  @Post('messages/:id/pin') @HttpCode(200) @RequirePerms(U) pin(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.OnDto) { return this.chat.pin(u, id, d.on); }
  @Get('search') @RequirePerms(U) search(@CurrentUser() u: AuthUser, @Query('q') q: string, @Query('channel') channel?: string) { return this.chat.search(u, q, channel); }
  /** IC karakter-névjegyzék (csak karakteradat). */
  @Get('directory') @RequirePerms('assets.own') directory(@Query('q') q: string) { return this.chat.directory(q); }
  // ---------- fájlok ----------
  @Post('files') @HttpCode(200) @RequirePerms(U) @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 105 * 1024 * 1024, files: 1 } }))
  upload(@CurrentUser() u: AuthUser, @UploadedFile() f: any, @Body() d: D.PurposeDto) { return this.files.upload(u, f, d.purpose); }
  @Get('push/info') @RequirePerms(U) pushInfo() { return this.push.info(); }
  @Get('push/devices') @RequirePerms(U) pushDevices(@CurrentUser() u: AuthUser) { return this.push.mine(u); }
  @Post('push/subscribe') @HttpCode(200) @RequirePerms(U) pushSub(@CurrentUser() u: AuthUser, @Body() d: any) { return this.push.subscribe(u, d); }
  @Post('push/unsubscribe') @HttpCode(200) @RequirePerms(U) pushUnsub(@CurrentUser() u: AuthUser, @Body() d: any) { return this.push.unsubscribe(u, d?.endpoint); }
  @Post('push/test') @HttpCode(200) @RequirePerms(U) pushTest(@CurrentUser() u: AuthUser) { return this.push.test(u); }
  @Get('files/:id/status') @RequirePerms(U) fileStatus(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.files.scanStatus(u, id); }
  @Get('files/:id') @RequirePerms(U) async download(@CurrentUser() u: AuthUser, @Param('id') id: string, @Res() res: any) {
    const f = await this.files.open(u, id);
    const inline = f.kind === 'IMAGE' || f.kind === 'VIDEO';
    res.set({ 'Content-Type': f.mime, 'Content-Length': String(f.size), 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, max-age=3600',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'Cross-Origin-Resource-Policy': 'same-origin' });
    f.stream.pipe(res);
  }
  // ---------- közösség ----------
  @Get('me') @RequirePerms(U) me(@CurrentUser() u: AuthUser) { return this.social.me(u); }
  @Patch('me') @RequirePerms(U) updMe(@CurrentUser() u: AuthUser, @Body() d: D.ProfileDto) { return this.social.update(u, d); }
  @Get('users/search') @RequirePerms(U) users(@CurrentUser() u: AuthUser, @Query('q') q: string) { return this.social.searchUsers(u, q); }
  @Get('users/:id') @RequirePerms(U) user(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.social.profile(u, id); }
  @Get('friends') @RequirePerms(U) friends(@CurrentUser() u: AuthUser) { return this.social.friends(u); }
  @Post('friends') @HttpCode(200) @RequirePerms(U) friend(@CurrentUser() u: AuthUser, @Body() d: D.FriendDto) { return this.social.request(u, d.target); }
  @Post('friends/:id/respond') @HttpCode(200) @RequirePerms(U) respond(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.AcceptDto) { return this.social.respond(u, id, d.accept); }
  @Post('friends/remove') @HttpCode(200) @RequirePerms(U) unfriend(@CurrentUser() u: AuthUser, @Body() d: D.UserDto) { return this.social.unfriend(u, d.userId); }
  @Get('blocks') @RequirePerms(U) blocks(@CurrentUser() u: AuthUser) { return this.social.blocks(u); }
  @Post('blocks') @HttpCode(200) @RequirePerms(U) block(@CurrentUser() u: AuthUser, @Body() d: D.BlockDto) { return this.social.block(u, d.userId, d.on); }
  @Get('feed') @RequirePerms(U) feed(@CurrentUser() u: AuthUser, @Query('before') before?: string, @Query('group') group?: string, @Query('user') user?: string) { return this.social.feed(u, { before, group, user }); }
  @Post('posts') @HttpCode(200) @RequirePerms(U) post(@CurrentUser() u: AuthUser, @Body() d: D.PostDto) { return this.social.post(u, d); }
  @Post('posts/:id/delete') @HttpCode(200) @RequirePerms(U) delPost(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.DeleteDto) { return this.social.deletePost(u, id, d.reason); }
  @Post('posts/:id/comments') @HttpCode(200) @RequirePerms(U) comment(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.CommentDto) { return this.social.comment(u, id, d.content); }
  @Post('posts/:id/reactions') @HttpCode(200) @RequirePerms(U) reactPost(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.ReactDto) { return this.social.reactPost(u, id, d.emoji, d.on); }
  @Get('groups') @RequirePerms(U) groups(@CurrentUser() u: AuthUser) { return this.social.groups(u); }
  @Post('groups') @HttpCode(200) @RequirePerms(U) group(@CurrentUser() u: AuthUser, @Body() d: D.GroupDto) { return this.social.createGroup(u, d); }
  @Post('groups/:id/join') @HttpCode(200) @RequirePerms(U) join(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.OnDto) { return this.social.joinGroup(u, id, d.on); }
  @Post('groups/:id/members/:uid') @HttpCode(200) @RequirePerms(U) gm(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('uid') uid: string, @Body() d: D.ApproveDto) { return this.social.approveMember(u, id, uid, d.approve); }
  @Get('events') @RequirePerms(U) events(@CurrentUser() u: AuthUser) { return this.social.events(u); }
  @Post('events') @HttpCode(200) @RequirePerms(U) event(@CurrentUser() u: AuthUser, @Body() d: D.EventDto) { return this.social.createEvent(u, d); }
  @Post('events/:id/rsvp') @HttpCode(200) @RequirePerms(U) rsvp(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.RsvpDto) { return this.social.rsvp(u, id, d.status); }
  @Post('events/:id/cancel') @HttpCode(200) @RequirePerms(U) cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.social.cancelEvent(u, id); }
  @Get('notifications') @RequirePerms(U) notifs(@CurrentUser() u: AuthUser) { return this.social.notifications(u); }
  @Post('notifications/read') @HttpCode(200) @RequirePerms(U) readN(@CurrentUser() u: AuthUser, @Body() d: D.NotifReadDto) { return this.social.readNotifications(u, d.ids); }
  // ---------- hang ----------
  @Get('voice/rooms') @RequirePerms(U) rooms(@CurrentUser() u: AuthUser) { return this.voice.list(u); }
  @Post('voice/rooms/:id/token') @HttpCode(200) @RequirePerms(U) token(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.voice.token(u, id); }
  @Post('voice/rooms/:id/leave') @HttpCode(200) @RequirePerms(U) vleave(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.voice.leave(u, id); }
  @Post('calls') @HttpCode(200) @RequirePerms(U) call(@CurrentUser() u: AuthUser, @Body() d: D.CallDto) { return this.voice.call(u, d); }
  @Post('calls/:id/answer') @HttpCode(200) @RequirePerms(U) answer(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.AcceptDto) { return this.voice.answer(u, id, d.accept); }
  @Post('calls/:id/hangup') @HttpCode(200) @RequirePerms(U) hangup(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.voice.hangup(u, id); }
  // ---------- ügyfélszolgálat ----------
  @Post('tickets') @HttpCode(200) @RequirePerms(U) ticket(@CurrentUser() u: AuthUser, @Body() d: D.TicketDto) { return this.support.create(u, d); }
  @Get('tickets/mine') @RequirePerms(U) myTickets(@CurrentUser() u: AuthUser) { return this.support.mine(u); }
  @Get('tickets/queue') @RequirePerms(U) queue(@CurrentUser() u: AuthUser, @Query('status') status?: string, @Query('mine') mine?: string) { return this.support.queue(u, { status, mine }); }
  @Get('tickets/stats') @RequirePerms(U) tstats(@CurrentUser() u: AuthUser) { return this.support.stats(u); }
  @Get('tickets/:id') @RequirePerms(U) tdetail(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.support.detail(u, id); }
  @Post('tickets/:id/reply') @HttpCode(200) @RequirePerms(U) treply(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.TicketReplyDto) { return this.support.reply(u, id, d); }
  @Patch('tickets/:id') @RequirePerms(U) tupd(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.TicketUpdateDto) { return this.support.update(u, id, d); }
  // ---------- whitelist interjú ----------
  @Get('interview/status') @RequirePerms(U) ivStatus(@CurrentUser() u: AuthUser) { return this.iv.status(u); }
  @Post('interview/book') @HttpCode(200) @RequirePerms(U) ivBook(@CurrentUser() u: AuthUser, @Body() d: D.BookDto) { return this.iv.book(u, d.slotId); }
  @Post('interview/cancel') @HttpCode(200) @RequirePerms(U) ivCancel(@CurrentUser() u: AuthUser) { return this.iv.cancelBooking(u); }
  @Post('interview/ready') @HttpCode(200) @RequirePerms(U) ivReady(@CurrentUser() u: AuthUser) { return this.iv.ready(u); }
  @Get('interview/board') @RequirePerms('whitelist.interview') ivBoard(@CurrentUser() u: AuthUser) { return this.iv.board(u); }
  @Post('interview/slots') @HttpCode(200) @RequirePerms('whitelist.interview') ivSlots(@CurrentUser() u: AuthUser, @Body() d: D.SlotDto) { return this.iv.createSlots(u, d); }
  @Get('interview/applications/:id') @RequirePerms('whitelist.interview') ivApp(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.iv.applicant(u, id); }
  @Post('interview/slots/:id/open') @HttpCode(200) @RequirePerms('whitelist.interview') ivOpen(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.iv.open(u, id); }
  @Post('interview/:id/evaluate') @HttpCode(200) @RequirePerms('whitelist.interview') ivEval(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.EvaluateDto) { return this.iv.evaluate(u, id, d); }
  // ---------- moderáció ----------
  @Post('reports') @HttpCode(200) @RequirePerms(U) report(@CurrentUser() u: AuthUser, @Body() d: D.ReportDto) { return this.mod.report(u, d); }
  @Get('mod/reports') @RequirePerms('connect.moderate') reports(@CurrentUser() u: AuthUser, @Query('status') s?: string) { return this.mod.reports(u, s || 'OPEN'); }
  @Post('mod/reports/:id') @HttpCode(200) @RequirePerms('connect.moderate') handle(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.HandleReportDto) { return this.mod.handleReport(u, id, d); }
  @Post('mod/sanctions') @HttpCode(200) @RequirePerms('connect.moderate') sanction(@CurrentUser() u: AuthUser, @Body() d: D.SanctionDto) { return this.mod.sanction(u, d); }
  @Post('mod/sanctions/:id/revoke') @HttpCode(200) @RequirePerms('connect.moderate') revoke(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.RevokeDto) { return this.mod.revoke(u, id, d.reason); }
  @Get('mod/actions') @RequirePerms('connect.moderate') actions(@CurrentUser() u: AuthUser, @Query('userId') userId?: string) { return this.mod.actions(u, userId); }
  @Get('mod/log') @RequirePerms(U) modlog(@CurrentUser() u: AuthUser) { return this.mod.log(u); }
  @Post('mod/investigations') @HttpCode(200) @RequirePerms('connect.moderate') inv(@CurrentUser() u: AuthUser, @Body() d: D.InvestigationDto) { return this.mod.requestInvestigation(u, d); }
  @Get('mod/investigations') @RequirePerms(U) invs(@CurrentUser() u: AuthUser) { return this.mod.investigations(u); }
  @Post('mod/investigations/:id/decide') @HttpCode(200) @RequirePerms('connect.investigate') invDecide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: D.DecideInvDto) { return this.mod.decideInvestigation(u, id, d.approve, d.note); }
  @Get('mod/investigations/:id/messages') @RequirePerms('connect.moderate') invRead(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('before') before?: string) { return this.mod.readInvestigation(u, id, before); }
}

@ApiTags('owner-connect')
@Controller('owner/connect')
export class ConnectOwnerController {
  constructor(private s: ConnectOwnerService) {}
  @Get() @RequirePerms('connect.manage') overview() { return this.s.overview(); }
  @Get('stats') @RequirePerms('connect.manage') stats() { return this.s.stats(); }
  @Post('categories') @HttpCode(200) @RequirePerms('connect.manage') cat(@CurrentUser() u: AuthUser, @Body() d: D.CategoryDto) { return this.s.category(u, d); }
  @Post('channels') @HttpCode(200) @RequirePerms('connect.manage') ch(@CurrentUser() u: AuthUser, @Body() d: D.ChannelDto) { return this.s.channel(u, d); }
  @Post('voice-rooms') @HttpCode(200) @RequirePerms('connect.manage') vr(@CurrentUser() u: AuthUser, @Body() d: D.VoiceRoomDto) { return this.s.voiceRoom(u, d); }
  @Post('ranks') @HttpCode(200) @RequirePerms('connect.manage') rank(@CurrentUser() u: AuthUser, @Body() d: D.RankDto) { return this.s.rank(u, d); }
  @Post('ranks/assign') @HttpCode(200) @RequirePerms('connect.manage') assign(@CurrentUser() u: AuthUser, @Body() d: D.AssignRankDto) { return this.s.assignRank(u, d); }
  @Post('badges') @HttpCode(200) @RequirePerms('connect.manage') badge(@CurrentUser() u: AuthUser, @Body() d: D.BadgeDto) { return this.s.badge(u, d); }
}
