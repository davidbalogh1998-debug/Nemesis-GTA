import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { MailService } from '../mail/mail.service';
import { SettingsService } from './settings.service';
@Global()
@Module({ providers: [AuditService, MailService, SettingsService], exports: [AuditService, MailService, SettingsService] })
export class CommonModule {}
