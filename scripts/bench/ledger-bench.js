// Főkönyvi mikrobenchmark: ledger_post közvetlenül, N párhuzamos klienssel (csak dev DB!)
const { Pool } = require(require('path').join(__dirname, '../../apps/api/node_modules/pg'));
const { randomUUID, createHash } = require('crypto');
const DB = process.env.DATABASE_URL || 'postgresql://postgres@localhost:5432/nemesis_dev';
const SEC = +(process.env.SEC || 10);
const REPLAY = +(process.env.REPLAY_PCT || 0) / 100;   // CORE 9.1: az ismételt (azonos kulcsú) kérések aránya – a valós kliensek újrapróbálkoznak
(async () => {
  const pool = new Pool({ connectionString: DB, max: 64 });
  const accs = (await pool.query(`SELECT a.id FROM ledger_accounts a WHERE a.kind='CHECKING' AND a.owner_type='CHARACTER' AND a.balance > 100000 AND NOT a.frozen ORDER BY random() LIMIT 200`)).rows.map(r => r.id);
  for (const C of (process.env.CONC || '1,4,16,50').split(',').map(Number)) {
    const lat = []; let n = 0; const done = []; const end = Date.now() + SEC * 1000;
    await Promise.all([...Array(C)].map(async () => {
      while (Date.now() < end) {
        const a = accs[Math.floor(Math.random() * accs.length)]; let b = accs[Math.floor(Math.random() * accs.length)]; if (a === b) continue;
        const t0 = performance.now(); const c = await pool.connect();
        const rep = REPLAY > 0 && done.length && Math.random() < REPLAY ? done[Math.floor(Math.random() * done.length)] : null;
        const k = rep ? rep.k : 'bench:' + randomUUID(), ac = rep ? rep.ac : [a, b];
        try { await c.query('BEGIN'); await c.query(`SELECT ledger_post($1::uuid,$2,$3,'TRANSFER','Benchmark',NULL,NULL,'{}'::jsonb,$4::uuid[],$5::bigint[])`, [randomUUID(), k, 'x', ac, ['-1', '1']]); await c.query('COMMIT'); n++; if (!rep && done.length < 5000) done.push({ k, ac }); }
        catch (e) { await c.query('ROLLBACK'); } finally { c.release(); }
        lat.push(performance.now() - t0);
      }
    }));
    lat.sort((x, y) => x - y); const p = q => lat[Math.floor(q * (lat.length - 1))].toFixed(1);
    console.log(`párhuzamosság ${String(C).padStart(3)}: ${(n / SEC).toFixed(0).padStart(5)} könyvelés/s   p50 ${p(.5)} ms  p95 ${p(.95)} ms  p99 ${p(.99)} ms`);
  }
  await pool.end();
})();
