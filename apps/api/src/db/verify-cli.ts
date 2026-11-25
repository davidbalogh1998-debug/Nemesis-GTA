/** Főkönyv-ellenőrzés parancssorból (pl. mentés visszaállítása után): node dist/db/verify-cli.js */
import { DbService } from './db.service';
import { LedgerService } from '../economy/ledger.service';
(async () => {
  const dbs = new DbService();
  const r = await new LedgerService(dbs).verify();
  console.log(JSON.stringify({ ok: r.ok, entriesChecked: r.entriesChecked, totalBalance: r.totalBalance, balanceMismatches: r.balanceMismatches.length, unbalancedEntries: r.unbalancedEntries.length, brokenHashChain: r.brokenHashChain.length }, null, 2));
  await dbs.db.destroy();
  process.exit(r.ok ? 0 : 2);
})().catch((e) => { console.error(e); process.exit(1); });
