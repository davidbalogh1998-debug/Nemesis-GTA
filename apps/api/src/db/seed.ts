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

/**
 * Fejlesztői térképi helyszínek (állami ingatlanok, bankok, rendőrség, kórház, benzinkút, autókereskedés stb.).
 * Csak akkor fut, ha még egyetlen helyszín sincs. Éles környezetben a tulajdonos a térképszerkesztőben hozza létre a helyszíneket.
 */
async function seedDevLocations(pool: Pool) {
  const n = await pool.query(`SELECT COUNT(*)::int n FROM map_locations`);
  if (n.rows[0].n > 0) return;
  const fs = await import('fs'); const path = await import('path');
  const file = [path.join(__dirname, '../../seed/dev-locations.json'), path.join(process.cwd(), 'seed/dev-locations.json')].find((f) => fs.existsSync(f));
  if (!file) { console.log('dev-locations.json nem található – helyszínek kihagyva.'); return; }
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  const owner = (await pool.query(`SELECT id FROM users WHERE role='OWNER' LIMIT 1`)).rows[0]?.id || null;
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    for (const l of list) {
      const pid = (await c.query(`SELECT 'HLY-' || lpad(nextval('map_location_seq')::text, 6, '0') AS id`)).rows[0].id;
      const r = await c.query(`INSERT INTO map_locations(public_id,type,name,address,settlement,district,x,y,price,created_by,metadata) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'{"seed":"dev"}') RETURNING id`,
        [pid, l.type, l.name, l.address, l.settlement, l.district, l.x, l.y, l.price || null, owner]);
      if (l.property) {
        const p = l.property;
        const ppid = (await c.query(`SELECT 'ING-' || lpad(nextval('property_seq')::text, 6, '0') AS id`)).rows[0].id;
        await c.query(`INSERT INTO properties(public_id,location_id,kind,list_price,for_sale,rooms,size_m2,garage_capacity,storage_capacity_g,utilities_monthly) VALUES ($1,$2,$3,$4,true,$5,$6,$7,$8,$9)`,
          [ppid, r.rows[0].id, p.kind, p.listPrice, p.rooms, p.sizeM2, p.garageCapacity, Math.round(p.storageKg * 1000), p.utilitiesMonthly]);
      }
      await c.query(`INSERT INTO map_location_history(location_id,action,changes,reason,actor_user_id) VALUES ($1,'CREATE',$2,'Fejlesztői kezdő helyszín',$3)`, [r.rows[0].id, JSON.stringify(l), owner]);
    }
    await c.query('COMMIT');
    console.log(`Fejlesztői térképi helyszínek létrehozva: ${list.length} db.`);
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}

async function main() {
  await runMigrations(config.databaseUrl);
  const pool = new Pool({ connectionString: config.databaseUrl });
  const owner = await pool.query(`SELECT id FROM users WHERE role='OWNER' LIMIT 1`);
  if (!owner.rowCount) {
    if (config.isProd && (config.owner.password === config.devOwnerPassword || /CSERELD_LE/i.test(config.owner.password) || config.owner.password.length < 12))
      throw new Error('Élesben az OWNER_PASSWORD nem lehet a fejlesztői/példa jelszó, és legalább 12 karakter legyen.');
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
    await seedDevLocations(pool);
  }
  await pool.end();
  void randomUUID;
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
