import { Controller, Get, NotFoundException, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { sql } from 'kysely';
import { DbService } from '../db/db.service';
import { RedisService } from '../db/redis.service';
import { Public } from '../common/auth.decorators';
import { config } from '../config/config';

@ApiTags('system')
@Controller()
export class HealthController {
  constructor(private dbs: DbService, private redis: RedisService) {}
  @Public() @Get('health')
  async health() {
    const [db, rd] = await Promise.all([
      sql`SELECT 1`.execute(this.dbs.db).then(() => 'ok').catch(() => 'down'),
      this.redis.client.ping().then(() => 'ok').catch(() => 'down'),
    ]);
    return { status: db === 'ok' && rd === 'ok' ? 'ok' : 'degraded', db, redis: rd, env: config.env, version: '11.0.0-dev', time: new Date().toISOString() };
  }
  /** Csak fejlesztői környezetben: a kiküldött levelek (e-mail-hitelesítés, jelszó-visszaállítás) olvasása. */
  @Public() @Get('dev/mail')
  async devMail(@Query('to') to?: string) {
    if (config.isProd) throw new NotFoundException();
    let q = this.dbs.db.selectFrom('mail_outbox').selectAll().orderBy('id', 'desc').limit(30);
    if (to) q = q.where('to_address', '=', to);
    return q.execute();
  }
}
