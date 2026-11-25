import { Pool } from 'pg';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { createHash } from 'crypto';

/** Egyszerű, verziózott SQL migráció-futtató (advisory lock, tranzakció, checksum-ellenőrzés). */
export async function runMigrations(databaseUrl: string, dir = join(__dirname, '..', '..', 'migrations'), log = console.log) {
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock(727001)');
    await c.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Map<string, string>((await c.query('SELECT name, checksum FROM schema_migrations')).rows.map((r: any) => [r.name, r.checksum]));
    const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    for (const f of files) {
      const sql = readFileSync(join(dir, f), 'utf8');
      const sum = createHash('sha256').update(sql).digest('hex');
      if (done.has(f)) {
        if (done.get(f) !== sum) throw new Error(`A már lefutott migráció módosult: ${f}`);
        continue;
      }
      log(`→ migráció: ${f}`);
      await c.query('BEGIN');
      try {
        await c.query(sql);
        await c.query('INSERT INTO schema_migrations(name, checksum) VALUES ($1,$2)', [f, sum]);
        await c.query('COMMIT');
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      }
    }
    await c.query('SELECT pg_advisory_unlock(727001)');
  } finally {
    c.release();
    await pool.end();
  }
}
