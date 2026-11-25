import { runMigrations } from './migrate';
import { config } from '../config/config';
runMigrations(config.databaseUrl).then(() => { console.log('Migrációk kész.'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
