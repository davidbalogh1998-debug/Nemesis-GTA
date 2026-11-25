/**
 * Kezdeti adatok.
 *  - Mindkét környezetben: a tulajdonos (OWNER) fiók létrehozása az OWNER_EMAIL / OWNER_PASSWORD alapján, ha még nincs tulajdonos.
 *  - Csak fejlesztői környezetben (--dev): kezdő pénzkínálat kibocsátása az Államkincstárba, hogy a fejlesztők azonnal tesztelhessenek.
 *  Éles környezetben mintaadat nem jön létre; a pénzkibocsátást a tulajdonos végzi az admin API-n, jogcímmel naplózva.
 */
import { Pool } from 'pg';
import * as argon2 from 'argon2';
import { randomUUID } from 'crypto';
import { config } from '../config/config';
import { runMigrations } from './migrate';
import { LedgerService } from '../economy/ledger.service';

async function main() {
  await runMigrations(config.databaseUrl);
  const pool = new Pool({ connectionString: config.databaseUrl });
  const owner = await pool.query(`SELECT id FROM users WHERE role='OWNER' LIMIT 1`);
  if (!owner.rowCount) {
    if (!config.owner.email || !config.owner.password) { console.log('OWNER_EMAIL/OWNER_PASSWORD nincs megadva – tulajdonosi fiók nem jött létre.'); }
    else {
      await pool.query(`INSERT INTO users(email, username, password_hash, role, email_verified_at) VALUES ($1,'owner',$2,'OWNER',now())`, [config.owner.email, await argon2.hash(config.owner.password, { type: argon2.argon2id })]);
      console.log(`Tulajdonosi fiók létrehozva: ${config.owner.email}`);
    }
  }
  if (process.argv.includes('--dev')) {
    if (config.isProd) throw new Error('A --dev seed éles környezetben tiltott.');
    const done = await pool.query(`SELECT 1 FROM journal_entries WHERE idempotency_key='dev:initial-mint'`);
    if (!done.rowCount) {
      // a főkönyvi szolgáltatás nélkül, de ugyanazzal a hash-lánc logikával
      const { DbService } = await import('./db.service');
      const dbs = new DbService();
      const ledger = new LedgerService(dbs);
      const iss = await pool.query(`SELECT id FROM ledger_accounts WHERE kind='ISSUANCE' AND owner_id IS NULL`);
      const tre = await pool.query(`SELECT id FROM ledger_accounts WHERE kind='TREASURY' AND owner_id IS NULL`);
      await ledger.post({ idempotencyKey: 'dev:initial-mint', type: 'MINT', reason: 'Fejlesztői kezdő pénzkínálat', lines: [{ accountId: iss.rows[0].id, amount: -10_000_000_000n }, { accountId: tre.rows[0].id, amount: 10_000_000_000n }] });
      await dbs.db.destroy();
      console.log('Fejlesztői kezdő pénzkínálat: 10 000 000 000 NFt az Államkincstárban.');
    }
  }
  await pool.end();
  void randomUUID;
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
