import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Kysely, PostgresDialect, Transaction, isAbortedTransactionError } from 'kysely';
import { Pool, types } from 'pg';
import { DB } from './types';
import { config } from '../config/config';
import { LEDGER_METRICS_ON, record as recordLedger } from '../economy/ledger-metrics';

types.setTypeParser(20, (v) => v); // bigint -> string (pontos, lebegőpont nélkül)

@Injectable()
export class DbService implements OnModuleDestroy {
  readonly pool = new Pool({ connectionString: config.databaseUrl, max: config.dbPoolMax, idleTimeoutMillis: 30000, connectionTimeoutMillis: config.dbAcquireTimeoutMs, application_name: 'nemesis-api' });
  readonly db = new Kysely<DB>({ dialect: new PostgresDialect({ pool: this.pool }) });
  /**
   * CORE 12.1 (Kysely 0.28): ha a visszahívás egy szándékosan elkapott adatbázis-hibát (pl. 23505 – „már feldolgozva”) után tér vissza,
   * a PostgreSQL a COMMIT-ot ROLLBACK-ként hajtja végre. A 0.27 ezt csendben elfogadta, a 0.28 AbortedTransactionError-t dob.
   * A korábbi, tesztekkel lefedett viselkedést pontosan megtartjuk: semmi nem íródik (a PG visszagörgetett), a visszahívás eredménye visszatér.
   * Ha a visszahívás maga dobott hibát, az változatlanul továbbmegy.
   */
  tx<T>(fn: (trx: Transaction<DB>) => Promise<T>) {
    let done = false, out: T;
    let tr: any = null; const t0 = LEDGER_METRICS_ON ? performance.now() : 0;
    const run = (t: Transaction<DB>) => { tr = t; return fn(t).then((v) => { done = true; out = v; return v; }); };
    return this.db.transaction().execute(run).then((v) => {
      // CORE 8.1 metrika: ha a tranzakció könyvelt, a lánczár a commitig él – a könyvelés utáni időt és a teljes tx-időt mérjük
      if (LEDGER_METRICS_ON && tr?.__lpost) { const now = performance.now(); recordLedger('holdAfterMs', now - tr.__lpost.at, tr.__lpost.type); recordLedger('txMs', now - t0, tr.__lpost.type); }
      return v;
    }, (e) => { if (done && isAbortedTransactionError(e)) return out!; throw e; });
  }
  async onModuleDestroy() { await this.db.destroy(); }
}
export type Tx = Transaction<DB> | Kysely<DB>;
