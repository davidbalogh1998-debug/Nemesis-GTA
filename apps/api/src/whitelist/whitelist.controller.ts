import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { WhitelistService } from './whitelist.service';
import { ApplyDto, DecideDto, InterviewResultDto, QuestionDto, ScheduleDto, SubmitExamDto } from './dto';
import { AuthUser, CurrentUser, RequirePerms } from '../common/auth.decorators';

@ApiTags('whitelist')
@Controller('whitelist')
export class WhitelistController {
  constructor(private s: WhitelistService) {}
  @Get('me') mine(@CurrentUser() u: AuthUser) { return this.s.mine(u); }
  @Post('apply') @RequirePerms('whitelist.apply') apply(@CurrentUser() u: AuthUser, @Body() d: ApplyDto) { return this.s.apply(u, d); }
  @Post('exam/start') @HttpCode(200) @RequirePerms('whitelist.apply') start(@CurrentUser() u: AuthUser) { return this.s.startExam(u); }
  @Post('exam/submit') @HttpCode(200) @RequirePerms('whitelist.apply') submit(@CurrentUser() u: AuthUser, @Body() d: SubmitExamDto) { return this.s.submitExam(u, d.attemptId, d.answers); }

  @Get('applications') @RequirePerms('whitelist.review') queue(@Query('status') status?: string) { return this.s.queue(status); }
  @Post('applications/:id/decide') @HttpCode(200) @RequirePerms('whitelist.review') decide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: DecideDto) { return this.s.decide(u, id, d.decision, d.note); }
  @Post('applications/:id/interview') @RequirePerms('whitelist.interview') schedule(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: ScheduleDto) { return this.s.schedule(u, id, d.scheduledAt); }
  @Post('interviews/:id/result') @HttpCode(200) @RequirePerms('whitelist.interview') result(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() d: InterviewResultDto) { return this.s.completeInterview(u, id, d.result, d.notes); }

  @Get('questions') @RequirePerms('whitelist.questions') questions() { return this.s.questions(); }
  @Post('questions') @RequirePerms('whitelist.questions') add(@Body() d: QuestionDto) { return this.s.addQuestion(d); }
  @Patch('questions/:id') @RequirePerms('whitelist.questions') toggle(@Param('id') id: string, @Body() d: { active: boolean }) { return this.s.setQuestionActive(+id, !!d.active); }
}
