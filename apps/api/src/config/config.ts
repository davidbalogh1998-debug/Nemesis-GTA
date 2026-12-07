/**
 * Központi konfiguráció. Minden érték környezeti változóból jön;
 * éles környezetben a kötelező titkok hiánya indításkor hibát dob.
 */
const env = process.env;
const req = (k: string, devDefault?: string): string => {
  const v = env[k];
  if (v && v.length) return v;
  if (env.NODE_ENV !== 'production' && devDefault !== undefined) return devDefault;
  throw new Error(`Hiányzó kötelező környezeti változó: ${k}`);
};
const int = (k: string, d: number) => (env[k] ? parseInt(env[k] as string, 10) : d);
const big = (k: string, d: string) => BigInt(env[k] || d);

export const config = {
  env: (env.NODE_ENV || 'development') as 'development' | 'production' | 'test',
  isProd: env.NODE_ENV === 'production',
  port: int('PORT', 3000),
  webOrigin: env.WEB_ORIGIN || 'http://localhost:8080',
  publicUrl: env.PUBLIC_URL || 'http://localhost:8080',
  databaseUrl: req('DATABASE_URL', 'postgresql://postgres@localhost:5432/nemesis_dev'),
  dbPoolMax: int('DB_POOL_MAX', 40),
  /** Ennyi ideig vár egy kérés szabad adatbázis-kapcsolatra; utána 503 (nem vár a végtelenségig). */
  dbAcquireTimeoutMs: int('DB_ACQUIRE_TIMEOUT_MS', 15000),
  redisUrl: req('REDIS_URL', 'redis://localhost:6379'),
  jwtSecret: req('JWT_SECRET', 'dev-only-secret-change-me-0123456789abcdef'),
  /** CORE 4.0: a fiktív okmányok aláírókulcsa (külön titok; ha üres, a JWT_SECRET-ből származik). */
  documentSigningSecret: process.env.DOCUMENT_SIGNING_SECRET || '',
  accessTtlSec: int('ACCESS_TTL_SEC', 900),
  refreshTtlDays: int('REFRESH_TTL_DAYS', 30),
  cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : env.NODE_ENV === 'production',
  mail: {
    mode: (env.MAIL_MODE || (env.NODE_ENV === 'production' ? 'smtp' : 'log')) as 'smtp' | 'log',
    host: env.SMTP_HOST || '',
    port: int('SMTP_PORT', 587),
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || 'NEMESIS RP <no-reply@nemesis.hu>',
  },
  totpIssuer: env.TOTP_ISSUER || 'NEMESIS RP',
  maxCharactersPerUser: int('MAX_CHARACTERS', 2),
  economy: {
    startingCash: big('STARTING_CASH', '50000'),
    startingBank: big('STARTING_BANK', '250000'),
    transferTaxBps: int('TRANSFER_TAX_BPS', 0), // bázispont: 100 = 1%
    savingsRateBps: int('SAVINGS_RATE_BPS', 450), // évi 4,5%
    maxSingleTransfer: big('MAX_SINGLE_TRANSFER', '1000000000'),
  },
  whitelist: {
    examQuestions: int('EXAM_QUESTIONS', 10),
    examPassPercent: int('EXAM_PASS_PERCENT', 80),
    examTimeLimitMin: int('EXAM_TIME_LIMIT_MIN', 20),
    reapplyCooldownHours: int('REAPPLY_COOLDOWN_HOURS', 72),
  },
  owner: { email: env.OWNER_EMAIL || '', password: env.OWNER_PASSWORD || '' },
  swagger: env.SWAGGER === 'true' || env.NODE_ENV !== 'production',
  timezone: env.TZ_GAME || 'Europe/Budapest',
  rateLimit: env.RATE_LIMIT !== 'off',
  /** Mock Game Adapter: fejlesztői/teszt környezetben alapból engedélyezett, élesben tilos. */
  /** Szimulált játékadapter (Mock Game Adapter). ÉLES KÖRNYEZETBEN TECHNIKAILAG MINDIG KI VAN KAPCSOLVA, a BRIDGE_MOCK értékétől függetlenül. */
  bridgeMockEnabled: env.NODE_ENV !== 'production' && (env.BRIDGE_MOCK ? env.BRIDGE_MOCK === 'on' : true),
  bridgeMockRequested: env.BRIDGE_MOCK === 'on',
  /** Játékidő: 1 valós perc = timeScale játékperc (alap: 4 → egy játéknap 6 valós óra). */
  timeScale: int('GAME_TIME_SCALE', 4),
  /** A játékóra indulópontja (valós idő; ekkor játékidő = valós idő). */
  gameEpoch: Date.parse(env.GAME_TIME_EPOCH || '2026-11-01T00:00:00Z'),
  /** Éles Game Bridge kliensek (GTA VI szerveroldali integráció) – amíg nincs hivatalos RP-platform, kikapcsolva. */
  bridgeLiveEnabled: env.BRIDGE_LIVE === 'on',
  // CORE 12.1: csak ezektől a hálózatoktól fogadjuk el az X-Forwarded-For fejlécet (alapból: helyi gép, link-local és privát hálózat – pl. a Caddy a Docker-hálózaton).
  // Közvetlenül kitett API-nál a kliens így nem hamisíthatja az IP-címét (IP-alapú korlátok). Értékek: "false" | szám (ugrások) | Express trust-proxy lista.
  trustProxy: env.TRUST_PROXY ?? 'loopback, linklocal, uniquelocal',
  // CORE 12.1: legkisebb jogosultság – a migrációk (DDL) külön, tulajdonosi kapcsolattal futhatnak; az API futásidejű szerepköre csak adatot kezel
  // (infra/postgres/app-role.sql). Ha nincs megadva, a DATABASE_URL-t használja (korábbi viselkedés).
  migrationDatabaseUrl: env.MIGRATION_DATABASE_URL || '',
  // CORE 12.1: a FiveM munkamenet-végpontokon a törzsbeli _nonce egyszer használatos; true esetén kötelező is
  bridgeRequireNonce: env.BRIDGE_REQUIRE_NONCE === 'true',
  /** CORE 9.5: FiveM fejlesztői tesztszerver-adapter. Éles környezetben technikailag mindig ki van kapcsolva; csak megjelölt FiveM-tesztadatbázissal működik. */
  fivemPreview: env.NODE_ENV !== 'production' && env.FIVEM_PREVIEW === 'on',
  schedulerIntervalMs: int('SCHEDULER_INTERVAL_MS', 15000),
  /** Ütemező: SCHEDULER=on|off. Éles környezetben kötelező kifejezetten megadni; fejlesztésben alapból on. */
  schedulerEnabled: env.SCHEDULER ? env.SCHEDULER === 'on' : env.NODE_ENV !== 'production',
  schedulerExplicit: env.SCHEDULER === 'on' || env.SCHEDULER === 'off',
  /** Adminisztrátori végpontokhoz kötelező 2FA (élesben alapból be). */
  adminRequire2fa: env.ADMIN_REQUIRE_2FA ? env.ADMIN_REQUIRE_2FA === 'true' : env.NODE_ENV === 'production',
  /** A fejlesztői tulajdonosi alapjelszó – élesben ezzel belépni tilos. */
  devOwnerPassword: 'Tulajdonos2026',
  blockDevPassword: env.NODE_ENV === 'production' || env.BLOCK_DEV_PASSWORD === 'true',
};

/** Éles konfiguráció biztonsági ellenőrzése – indításkor hibát dob, ha példa- vagy gyenge titok maradt. */
export function assertProductionConfig(c = config) {
  if (!c.isProd) return [];
  const errs: string[] = [];
  if (c.jwtSecret.length < 32 || /CSERELD_LE|dev-only|change-me/i.test(c.jwtSecret)) errs.push('JWT_SECRET: legalább 32 karakteres, egyedi titok kell (openssl rand -base64 48).');
  if (/CSERELD_LE/i.test(c.databaseUrl) || /:nemesis_dev_jelszo@/.test(c.databaseUrl)) errs.push('DATABASE_URL / POSTGRES_PASSWORD: a példa jelszó nem használható.');
  if (!c.cookieSecure) errs.push('COOKIE_SECURE=true kell éles környezetben (HTTPS).');
  if (!c.rateLimit) errs.push('RATE_LIMIT nem kapcsolható ki éles környezetben.');
  if (!c.adminRequire2fa) errs.push('ADMIN_REQUIRE_2FA nem kapcsolható ki éles környezetben.');
  if (c.mail.mode === 'smtp' && (/CSERELD_LE/i.test(c.mail.pass) || !c.mail.host || /example\.com/.test(c.mail.host))) errs.push('SMTP_*: valós levelezőszerver-beállítás kell.');
  if (/localhost/.test(c.webOrigin) || /localhost/.test(c.publicUrl)) errs.push('WEB_ORIGIN / PUBLIC_URL: a valós domain kell (nem localhost).');
  if (!c.schedulerExplicit) errs.push('SCHEDULER: éles környezetben kötelező kifejezetten megadni (on vagy off).');
  if ((c as any).documentSigningSecret && (/CSERELD_LE/i.test((c as any).documentSigningSecret) || (c as any).documentSigningSecret.length < 32)) errs.push('DOCUMENT_SIGNING_SECRET: a példa-érték nem használható, legalább 32 karakteres egyedi titok kell.');
  if (process.env.DOCUMENT_SIGNING_KEYS) {
    const kids = String(process.env.DOCUMENT_SIGNING_KEYS).split(';').map((x) => x.trim()).filter(Boolean).map((x) => [x.slice(0, x.indexOf('=')), x.slice(x.indexOf('=') + 1)]);
    if (kids.some(([k, v]) => !/^[A-Za-z0-9_.-]{2,40}$/.test(k) || v.length < 32 || /CSERELD_LE/i.test(v))) errs.push('DOCUMENT_SIGNING_KEYS: minden bejegyzés "kid=titok" formájú, a titok legalább 32 karakteres egyedi érték.');
    if (!kids.some(([k]) => k === process.env.DOCUMENT_SIGNING_ACTIVE_KID)) errs.push('DOCUMENT_SIGNING_ACTIVE_KID: a kulcsgyűrűben szereplő kulcsazonosító kell.');
  }
  // CORE 5.1 – feltöltések vírusellenőrzése: élesben kötelező
  if ((process.env.AV_MODE || 'clamav').toLowerCase() !== 'clamav') errs.push('AV_MODE: éles környezetben kötelező a ClamAV vírusellenőrzés (AV_MODE=clamav).');
  if (process.env.VAPID_PUBLIC_KEY || process.env.VAPID_PRIVATE_KEY || process.env.VAPID_SUBJECT) {
    if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY || !/^(mailto:|https:\/\/)/.test(process.env.VAPID_SUBJECT || '')) errs.push('VAPID_*: a push értesítéshez mindhárom érték kell (VAPID_SUBJECT: mailto: vagy https: cím), vagy egyik sem.');
  }
  // CORE 5.0 – NEMESIS Connect hang (LiveKit). Ha nincs megadva, a hang funkciók kikapcsolt állapotot jeleznek (nem hiba).
  if (process.env.LIVEKIT_URL || process.env.LIVEKIT_API_KEY || process.env.LIVEKIT_API_SECRET) {
    if (!process.env.LIVEKIT_URL || !process.env.LIVEKIT_API_KEY || !process.env.LIVEKIT_API_SECRET) errs.push('LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET: mindhármat meg kell adni (vagy egyiket sem).');
    if (!/^wss:\/\//.test(process.env.LIVEKIT_URL || '')) errs.push('LIVEKIT_URL: éles környezetben wss:// cím kell.');
    if (/CSERELD_LE/i.test(process.env.LIVEKIT_API_SECRET || '') || (process.env.LIVEKIT_API_SECRET || '').length < 32) errs.push('LIVEKIT_API_SECRET: legalább 32 karakteres egyedi titok kell.');
  }
  if (c.bridgeMockRequested || c.bridgeMockEnabled) errs.push('BRIDGE_MOCK=on éles környezetben tilos (a szimulált adapter nem férhet hozzá éles adatokhoz).');
  if (errs.length) throw new Error('Éles konfigurációs hiba:\n - ' + errs.join('\n - '));
  return errs;
}

/** A szimulált adapter hozzáférhet-e pénzügyi / vagyoni műveletekhez. Éles környezetben SOHA (kódszintű tiltás, nem csak konfiguráció). */
export function fivemAllowed(c = config) { return !c.isProd && c.env !== 'production' && c.fivemPreview; }
export function mockAdapterAllowed(c = config) { return !c.isProd && c.env !== 'production' && c.bridgeMockEnabled; }
