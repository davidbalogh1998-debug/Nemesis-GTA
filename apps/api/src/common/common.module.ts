import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { MailService } from '../mail/mail.service';
@Global()
@Module({ providers: [AuditService, MailService], exports: [AuditService, MailService] })
export class CommonModule {}
