import { existsSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
/** a NEMESIS Hungarian Assets csomag gyökere (repo: assets-hu/); felülírható: NEMESIS_ASSETS_DIR */
export const ASSETS_DIR = process.env.NEMESIS_ASSETS_DIR || resolve(__dirname, '..', '..', '..', '..', 'assets-hu');
/** a FiveM-csomagok gyökere (repo: fivem/resources/[nemesis-assets]); a manifestben „@fivem/” előtaggal hivatkozva */
export const FIVEM_ASSETS_DIR = process.env.NEMESIS_FIVEM_ASSETS_DIR || resolve(ASSETS_DIR, '..', 'fivem', 'resources', '[nemesis-assets]');
/** CORE 12.0 – a Hungarian World csomag gyökere (repo: world-hu/); a manifestben „@world/” előtaggal; felülírható: NEMESIS_WORLD_DIR */
export const WORLD_DIR = process.env.NEMESIS_WORLD_DIR || resolve(ASSETS_DIR, '..', 'world-hu');
/** a világ FiveM-erőforrásai (repo: fivem/resources/[nemesis-world]); „@fivemworld/” előtag */
export const FIVEM_WORLD_DIR = process.env.NEMESIS_FIVEM_WORLD_DIR || resolve(ASSETS_DIR, '..', 'fivem', 'resources', '[nemesis-world]');
export function assetPath(rel: string) {
  if (rel.startsWith('@fivem/')) return join(FIVEM_ASSETS_DIR, rel.slice(7));
  if (rel.startsWith('@world/')) return join(WORLD_DIR, rel.slice(7));
  if (rel.startsWith('@fivemworld/')) return join(FIVEM_WORLD_DIR, rel.slice(12));
  return join(ASSETS_DIR, rel);
}
export const ENGINE_VERSION = '12.1.0';
let fivemCache: Set<string> | null = null;
/** a FiveM hivatalos járműlistájából kivonatolt, ellenőrzött eredeti GTA V modellnevek (data/fivem_models.json) */
export function fivemModels(): Set<string> {
  if (fivemCache) return fivemCache;
  const p = join(ASSETS_DIR, 'data', 'fivem_models.json');
  fivemCache = existsSync(p) ? new Set<string>(JSON.parse(readFileSync(p, 'utf8')).all) : new Set<string>();
  return fivemCache;
}
export const LICENSES = ['SAJAT_FIKTIV', 'LICENCELT', 'FELULVIZSGALANDO'];
export function semverCmp(a: string, b: string) { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; }
