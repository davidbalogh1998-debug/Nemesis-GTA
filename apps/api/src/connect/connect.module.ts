import { Module, OnModuleInit } from '@nestjs/common';
import { BizModule } from '../biz/biz.module';
import { TimeService } from '../biz/time.service';
import { WhitelistModule } from '../whitelist/whitelist.module';
import { ConnectCore } from './core';
import { FilesService } from './files.service';
import { AvService } from './av.service';
import { PushService } from './push.service';
import { ChatService } from './chat.service';
import { SocialService } from './social.service';
import { VoiceService } from './voice.service';
import { SupportService } from './support.service';
import { InterviewService } from './interview.service';
import { ModerationService } from './moderation.service';
import { ConnectOwnerService } from './owner.service';
import { CxGateway } from './ws.gateway';
import { ConnectController, ConnectOwnerController } from './connect.controller';

/** CORE 5.0 – NEMESIS Connect: független közösségi platform (Discord nélkül). A meglévő fiók-, munkamenet- és jogosultságrendszerre épül. */
@Module({
  imports: [BizModule, WhitelistModule],
  controllers: [ConnectController, ConnectOwnerController],
  providers: [ConnectCore, AvService, PushService, FilesService, ChatService, SocialService, VoiceService, SupportService, InterviewService, ModerationService, ConnectOwnerService, CxGateway],
  exports: [ConnectCore, CxGateway],
})
export class ConnectModule implements OnModuleInit {
  constructor(private time: TimeService, private chat: ChatService) {}
  onModuleInit() {
    this.time.handlers.CONNECT_RETENTION = () => this.chat.retention();
    this.time.planners.push(async (now) => { const day = now.toISOString().slice(0, 10); return [{ kind: 'CONNECT_RETENTION', run_at: new Date(`${day}T03:00:00Z`), payload: { day }, idem_key: `daily:connect-retention:${day}` }]; });
  }
}
