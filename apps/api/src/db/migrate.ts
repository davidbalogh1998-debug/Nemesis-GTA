import { Pool } from 'pg';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { createHash } from 'crypto';

/**
 * CORE 8.1 – dokumentált kompatibilitási eljárás (docs/MIGRACIO_9.0.md, CORE81_JAVITASI_JELENTES.md).
 * Már lefutott migrációt nem módosítunk; ha mégis kiadásra került egy hibás korai változat, annak PONTOS checksumját
 * itt felsoroljuk, a hozzá tartozó korrekciós migrációval együtt. Csak az itt felsorolt régi checksum fogadható el –
 * minden más eltérés továbbra is megállítja a migrációt. Az elfogadás a schema_migration_compat táblába naplózódik.
 */
export const SUPERSEDED: Record<string, { old: string[]; correction: string; note: string }> = {
  '0026_core80.sql': {
    old: ['895bab9d080c1377a44134d6969f9bcfc95a33f77bd14515e2e2790c596d763c'], // a45b906 (duty_session_id bigint)
    correction: '0029_core81_compat.sql',
    note: 'Korai 0026 (a45b906): duty_session_id bigint – a 0029 uuid-ra alakítja (a táblák a korai változat alatt nem kaphattak sort).',
  },
};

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
      if (done.has(f) && done.get(f) === 'x') continue; // kompatibilitási korrekcióként már lefutott
      if (done.has(f)) {
        const was = done.get(f)!;
        if (was !== sum) {
          const sup = SUPERSEDED[f];
          if (!sup || !sup.old.includes(was)) throw new Error(`A már lefutott migráció módosult: ${f}`);
          if (!files.includes(sup.correction)) throw new Error(`A ${f} korai változatához a ${sup.correction} korrekciós migráció szükséges.`);
          log(`! kompatibilitás: ${f} korai változata (${was.slice(0, 12)}…) – a ${sup.correction} igazítja`);
          await c.query('BEGIN');
          try {
            await c.query(`CREATE TABLE IF NOT EXISTS schema_migration_compat (id bigserial PRIMARY KEY, name text NOT NULL, old_checksum text NOT NULL, new_checksum text NOT NULL, note text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
            await c.query('INSERT INTO schema_migration_compat(name, old_checksum, new_checksum, note) VALUES ($1,$2,$3,$4)', [f, was, sum, sup.note]);
            await c.query('UPDATE schema_migrations SET checksum = $2 WHERE name = $1', [f, sum]);
            // a korrekció azonnal is lefut (idempotens), hogy a köztes migrációk már a javított sémát lássák
            if (done.has(sup.correction)) { /* már lefutott */ } else {
              await c.query(readFileSync(join(dir, sup.correction), 'utf8'));
              await c.query('INSERT INTO schema_migrations(name, checksum) VALUES ($1,$2)', [sup.correction, createHash('sha256').update(readFileSync(join(dir, sup.correction), 'utf8')).digest('hex')]);
              done.set(sup.correction, 'x');
            }
            await c.query('COMMIT');
          } catch (e) { await c.query('ROLLBACK'); throw e; }
        }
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
