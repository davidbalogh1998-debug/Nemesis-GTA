import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Kysely, PostgresDialect, Transaction } from 'kysely';
import { Pool, types } from 'pg';
import { DB } from './types';
import { config } from '../config/config';
import { LEDGER_METRICS_ON, record as recordLedger } from '../economy/ledger-metrics';

types.setTypeParser(20, (v) => v); // bigint -> string (pontos, lebegőpont nélkül)

@Injectable()
export class DbService implements OnModuleDestroy {
  readonly pool = new Pool({ connectionString: config.databaseUrl, max: config.dbPoolMax, idleTimeoutMillis: 30000, connectionTimeoutMillis: config.dbAcquireTimeoutMs, application_name: 'nemesis-api' });
  readonly db = new Kysely<DB>({ dialect: new PostgresDialect({ pool: this.pool }) });
  tx<T>(fn: (trx: Transaction<DB>) => Promise<T>) {
    if (!LEDGER_METRICS_ON) return this.db.transaction().execute(fn);
    // CORE 8.1 metrika: ha a tranzakció könyvelt, a lánczár a commitig él – a könyvelés utáni időt és a teljes tx-időt mérjük
    let tr: any = null; const t0 = performance.now();
    return this.db.transaction().execute((t) => { tr = t; return fn(t); }).then((v) => {
      if (tr?.__lpost) { const now = performance.now(); recordLedger('holdAfterMs', now - tr.__lpost.at, tr.__lpost.type); recordLedger('txMs', now - t0, tr.__lpost.type); }
      return v;
    });
  }
  async onModuleDestroy() { await this.db.destroy(); }
}
export type Tx = Transaction<DB> | Kysely<DB>;
