import { Injectable, Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';
import { DbService } from '../db/db.service';
import { config } from '../config/config';

/**
 * E-mail küldés. Minden levél a mail_outbox táblába kerül (visszakereshető).
 * MAIL_MODE=log (fejlesztés): nem küld, csak naplóz – a levelek a /api/dev/mail végponton olvashatók.
 * MAIL_MODE=smtp (éles): SMTP-n keresztül küld.
 */
@Injectable()
export class MailService {
  private log = new Logger('Mail');
  private transport = config.mail.mode === 'smtp' && config.mail.host
    ? nodemailer.createTransport({ host: config.mail.host, port: config.mail.port, secure: config.mail.port === 465, auth: config.mail.user ? { user: config.mail.user, pass: config.mail.pass } : undefined })
    : null;
  constructor(private dbs: DbService) {}
  async send(to: string, subject: string, text: string) {
    const row = await this.dbs.db.insertInto('mail_outbox').values({ to_address: to, subject, body_text: text }).returning('id').executeTakeFirstOrThrow();
    if (!this.transport) {
      this.log.log(`[log-mód] ${to} – ${subject}`);
      await this.dbs.db.updateTable('mail_outbox').set({ status: 'LOGGED', sent_at: new Date() }).where('id', '=', row.id).execute();
      return;
    }
    try {
      await this.transport.sendMail({ from: config.mail.from, to, subject, text });
      await this.dbs.db.updateTable('mail_outbox').set({ status: 'SENT', sent_at: new Date() }).where('id', '=', row.id).execute();
    } catch (e: any) {
      this.log.error(`Küldési hiba (${to}): ${e.message}`);
      await this.dbs.db.updateTable('mail_outbox').set({ status: 'FAILED', error: String(e.message).slice(0, 500) }).where('id', '=', row.id).execute();
    }
  }
}
