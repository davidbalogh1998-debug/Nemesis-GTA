/**
 * NEMESIS GAMEPLAY MODULE SDK – belső, platformfüggetlen modulfejlesztési keretrendszer (CORE 6.0).
 *
 * Ez a NEMESIS SAJÁT SDK-ja – nem GTA VI SDK, és nem feltételez semmilyen nem létező játék-API-t.
 * A játékkal való kapcsolatot a meglévő Game Bridge (aláírt HTTP események) adja; a modulok csak a
 * ModuleContext-en keresztül érik el a CORE-t, közvetlen adatbázis- vagy főkönyv-hozzáférést NEM kapnak.
 *
 * Részletes dokumentáció: docs/SDK.md
 */

/** Konfigurációs mező leírása (a tulajdonos a felületen ez alapján szerkeszti, a CORE ez alapján ellenőrzi). */
export type ConfigField =
  | { type: 'int'; label: string; min: number; max: number; default: number; help?: string }
  | { type: 'bool'; label: string; default: boolean; help?: string }
  | { type: 'enum'; label: string; values: string[]; default: string; help?: string };

export interface ModuleManifest {
  /** pont-tagolt, kisbetűs azonosító, pl. "game.fuel" */
  id: string;
  name: string;
  /** szemantikus verzió, pl. "1.2.0" */
  version: string;
  /** függőségek: modulazonosító → verziótartomány ("^6.0.0", "~1.2.0", ">=1.0.0", "1.2.3") */
  dependencies?: Record<string, string>;
  configSchema?: Record<string, ConfigField>;
  /** mit kezel a modul (dokumentációs és audit célra) */
  description?: string;
  /** CORE 7.1: a modul nyilvános (architektúra-szintű) neve, pl. "nemesis-crime" */
  publicName?: string;
  /** CORE 7.1: eseményinterfész – a modul által kibocsátott és figyelt belső események */
  events?: { emits: string[]; consumes: string[] };
  /** CORE 7.1: a modul által használt jogosultságok (OOC szerep-jogok és IC rangjogok) */
  permissions?: string[];
  /** CORE 7.1: játékadapter-interfész – Game Bridge eseménytípusok és állapot (a fizikai műveletek hiteles adapterre várnak) */
  gameAdapter?: { events: string[]; status: 'NONE' | 'MOCK_ONLY' | 'VERIFIED'; note?: string };
  /** CORE 7.1: a magyar fejlesztői dokumentáció útvonala */
  docs?: string;
  /** CORE 7.1: a modult szabályozó tulajdonosi beállítások kulcsai (Gazdasági szabályozás) */
  settings?: string[];
  /** CORE 7.1: a modult lefedő automatikus tesztek (fájl › leírás) */
  tests?: string[];
}

/** Egy NEMESIS modul: manifest + regisztráció a kapott kontextusban. */
export interface NemesisModule {
  manifest: ModuleManifest;
  register(ctx: ModuleContext): void | Promise<void>;
}

export type InteractionHandler = {
  /** szerveroldali előfeltétel-ellenőrzés indításkor ÉS befejezéskor is lefut */
  validate?: (run: InteractionRunCtx) => Promise<void>;
  /** a tényleges eredmény – egy adatbázis-tranzakcióban, a CORE szolgáltatásain keresztül */
  complete: (run: InteractionRunCtx) => Promise<any>;
  /** CORE 7.0: opcionális, futásonkénti időtartam (ms) – pl. bűnözési lépésenként eltérő; 1 s és 10 perc közé szorítva */
  duration?: (run: InteractionRunCtx) => Promise<number | null | undefined>;
};
export type InteractionRunCtx = { characterId: string; userId: string; target: any; def: { code: string; config: any }; source: string; runId: string };

/**
 * A modulnak átadott, korlátozott CORE-hozzáférés. Szándékosan NINCS benne nyers adatbázis-kapcsolat, főkönyv-írás
 * vagy más modul adatainak közvetlen módosítása: minden pénzmozgás kiegyensúlyozott, idempotens, auditált főkönyvi
 * tétel, minden tárgymozgás inventory-esemény, minden állapotváltozás naplózott életállapot-esemény.
 */
export interface ModuleContext {
  readonly moduleId: string;
  readonly version: string;
  config<T = any>(key: string): T;
  characters: {
    get(characterId: string): Promise<{ id: string; publicId: string; name: string; status: string } | null>;
    isOnline(characterId: string): Promise<boolean>;
  };
  economy: {
    /** karakter → állami kincstár (díj, szolgáltatás). Idempotens a kulcsra. */
    charge(characterId: string, amount: bigint, reason: string, idempotencyKey: string, from?: 'CASH' | 'CHECKING'): Promise<{ entryId: string; replayed: boolean }>;
    /** karakter → karakter (pl. szolgáltatás díja). Idempotens a kulcsra. */
    pay(fromCharacterId: string, toCharacterId: string, amount: bigint, reason: string, idempotencyKey: string): Promise<{ entryId: string; replayed: boolean }>;
    balance(characterId: string, kind: 'CASH' | 'CHECKING'): Promise<bigint>;
  };
  inventory: {
    has(characterId: string, itemCode: string, qty?: number): Promise<boolean>;
    /** tárgy kiadása a karakter tárolójába – csak a modul manifestjében engedélyezett tárgykódokra */
    give(characterId: string, itemCode: string, qty: number, idempotencyKey: string): Promise<void>;
    take(characterId: string, itemCode: string, qty: number, idempotencyKey: string): Promise<void>;
  };
  permissions: {
    can(userRole: string, permission: string): boolean;
    /** IC jogosultság (intézményi rang alapján) */
    icCan(characterId: string, icPermission: string): Promise<boolean>;
  };
  vitals: {
    get(characterId: string): Promise<any>;
    apply(characterId: string, delta: Record<string, number>, ref: string): Promise<any>;
  };
  skills: { grant(characterId: string, skill: string, xp: number, source: string, ref: string): Promise<{ granted: number }>; level(characterId: string, skill: string): Promise<number> };
  time: { now(): Date; gameTime(): any };
  map: { locations(type?: string): Promise<{ id: string; name: string; type: string; x: number; y: number }[]> };
  notify: { character(characterId: string, n: { kind: string; title: string; body?: string; link?: string }): Promise<void> };
  interactions: { register(code: string, handler: InteractionHandler): void };
  events: { on(type: string, fn: (payload: any) => Promise<void> | void): void; emit(type: string, payload: any, characterId?: string): Promise<void> };
  audit: { log(action: string, data: any, actorUserId?: string | null): Promise<void> };
}

// ---------- szemantikus verziókezelés ----------
const parse = (v: string) => { const m = /^(\d+)\.(\d+)\.(\d+)(?:-([a-z0-9.]+))?$/.exec(v); if (!m) throw new Error(`Érvénytelen verzió: ${v}`); return { maj: +m[1], min: +m[2], pat: +m[3], pre: m[4] || '' }; };
const cmp = (a: string, b: string) => {
  const x = parse(a), y = parse(b);
  for (const k of ['maj', 'min', 'pat'] as const) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1; if (!y.pre) return -1; // a kiadás nagyobb, mint az előzetes
  return x.pre < y.pre ? -1 : 1;
};
export function satisfies(version: string, range: string): boolean {
  range = range.trim();
  if (range === '*' ) return true;
  if (range.startsWith('>=')) return cmp(version, range.slice(2)) >= 0;
  if (range.startsWith('^')) {
    const base = range.slice(1), b = parse(base), v = parse(version);
    if (cmp(version, base) < 0) return false;
    return b.maj > 0 ? v.maj === b.maj : (b.min > 0 ? v.maj === 0 && v.min === b.min : v.maj === 0 && v.min === 0 && v.pat === b.pat);
  }
  if (range.startsWith('~')) { const base = range.slice(1), b = parse(base), v = parse(version); return cmp(version, base) >= 0 && v.maj === b.maj && v.min === b.min; }
  return cmp(version, range) === 0;
}

/** Konfiguráció ellenőrzése a séma szerint; hiányzó mező → alapérték. Hiba esetén kivételt dob. */
export function validateConfig(schema: Record<string, ConfigField>, input: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const k of Object.keys(input || {})) if (!schema[k]) throw new Error(`Ismeretlen konfigurációs kulcs: ${k}`);
  for (const [k, f] of Object.entries(schema)) {
    const v = input?.[k];
    if (v === undefined) { out[k] = f.default; continue; }
    if (f.type === 'int') { if (!Number.isSafeInteger(v) || v < f.min || v > f.max) throw new Error(`${f.label}: ${f.min} és ${f.max} közötti egész szám kell.`); out[k] = v; }
    else if (f.type === 'bool') { if (typeof v !== 'boolean') throw new Error(`${f.label}: igaz/hamis érték kell.`); out[k] = v; }
    else { if (!f.values.includes(v)) throw new Error(`${f.label}: megengedett: ${f.values.join(', ')}.`); out[k] = v; }
  }
  return out;
}

/** Függőségi sorrend (topologikus rendezés) és ellenőrzés: hiányzó, inkompatibilis vagy körkörös függőség → hiba. */
export function resolveOrder(manifests: { id: string; version: string; dependencies?: Record<string, string>; status?: string }[]) {
  const byId = new Map(manifests.map((m) => [m.id, m]));
  const errors: string[] = [];
  for (const m of manifests) for (const [dep, range] of Object.entries(m.dependencies || {})) {
    const d = byId.get(dep);
    if (!d) errors.push(`${m.id}: hiányzó függőség – ${dep}`);
    else if (!satisfies(d.version, range)) errors.push(`${m.id}: ${dep} ${d.version} nem felel meg a(z) ${range} tartománynak`);
    else if (m.status === 'ACTIVE' && d.status && d.status !== 'ACTIVE') errors.push(`${m.id}: a(z) ${dep} függőség nem aktív`);
  }
  const order: string[] = []; const state = new Map<string, 1 | 2>();
  const visit = (id: string, path: string[]) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { errors.push(`Körkörös függőség: ${[...path, id].join(' → ')}`); return; }
    state.set(id, 1);
    for (const dep of Object.keys(byId.get(id)?.dependencies || {})) if (byId.has(dep)) visit(dep, [...path, id]);
    state.set(id, 2); order.push(id);
  };
  for (const m of manifests) visit(m.id, []);
  return { order, errors };
}
