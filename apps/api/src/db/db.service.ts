import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Kysely, PostgresDialect, Transaction } from 'kysely';
import { Pool, types } from 'pg';
import { DB } from './types';
import { config } from '../config/config';

types.setTypeParser(20, (v) => v); // bigint -> string (pontos, lebegőpont nélkül)

@Injectable()
export class DbService implements OnModuleDestroy {
  readonly pool = new Pool({ connectionString: config.databaseUrl, max: config.dbPoolMax, idleTimeoutMillis: 30000, connectionTimeoutMillis: config.dbAcquireTimeoutMs, application_name: 'nemesis-api' });
  readonly db = new Kysely<DB>({ dialect: new PostgresDialect({ pool: this.pool }) });
  tx<T>(fn: (trx: Transaction<DB>) => Promise<T>) { return this.db.transaction().execute(fn); }
  async onModuleDestroy() { await this.db.destroy(); }
}
export type Tx = Transaction<DB> | Kysely<DB>;
