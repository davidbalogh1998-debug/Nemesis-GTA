import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { json } from 'express';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { config, assertProductionConfig } from './config/config';
import { runMigrations } from './db/migrate';
import { DbErrorFilter } from './common/db-errors.filter';
import { assertNoDevMoney } from './economy/devmoney.guard';

// BigInt biztonságos JSON-kimenete (szövegként, pontosságvesztés nélkül)
(BigInt.prototype as any).toJSON = function () { return this.toString(); };

/** CORE 12.1: TRUST_PROXY értelmezése az Express számára ("false" → nem bízunk; szám → ugrásszám; egyébként cím-/hálózatlista). */
export function trustProxySetting(v: string): boolean | number | string {
  const t = String(v).trim();
  if (t === '' || t === 'false') return false;
  if (/^\d+$/.test(t)) return Number(t);
  return t;
}

export async function createApp() {
  assertProductionConfig();
  if (config.isProd && !config.documentSigningSecret) new Logger('NEMESIS').warn('DOCUMENT_SIGNING_SECRET nincs megadva – az okmány-aláírókulcs a JWT_SECRET-ből származik; JWT-titok cseréjekor minden okmány aláírása érvénytelenné válna. Állíts be külön titkot!');
  const app = await NestFactory.create(AppModule, { rawBody: true, logger: config.env === 'test' ? ['error'] : ['log', 'warn', 'error'] });
  app.setGlobalPrefix('api');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cookieParser());
  // CORE 12.0: a világ importja (NEMESIS-WORLD-1, ~1 MB) – csak ezen az egy tulajdonosi útvonalon nagyobb a JSON-korlát (máshol marad az alapértelmezett 100 kB)
  // (burkoló függvényben: így a Nest a saját globális JSON-feldolgozóját továbbra is regisztrálja – név szerint ismeri fel)
  const worldImportJson = json({ limit: '8mb' });
  app.use('/api/owner/world/import', (req: any, res: any, next: any) => worldImportJson(req, res, next));
  app.enableCors({ origin: config.webOrigin.split(','), credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true,
    exceptionFactory: (errs) => { const { BadRequestException } = require('@nestjs/common');
      return new BadRequestException({ code: 'VALIDATION', message: errs.flatMap((e) => Object.values(e.constraints || {}))[0] || 'Érvénytelen adatok.', fields: errs.map((e) => e.property) }); } }));
  app.useGlobalFilters(new DbErrorFilter(app.getHttpAdapter()));
  (app.getHttpAdapter().getInstance() as any).set('trust proxy', trustProxySetting(config.trustProxy));
  if (config.swagger) {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('NEMESIS Core Engine API').setVersion('13.0.0-dev').addBearerAuth().build());
    SwaggerModule.setup('api/docs', app, doc);
  }
  app.enableShutdownHooks();
  return app;
}

async function startWorker() {
  const role = process.env.NEMESIS_ROLE || 'all';
  if (role === 'ws') {
    // CORE 5.1: a valós idejű közösségi forgalom alacsonyabb OS-prioritással fut, hogy csúcsterhelésnél se vegye el a CPU-t a gazdasági kérésektől
    const nice = parseInt(process.env.WS_NICE || '10', 10);
    try { require('os').setPriority(process.pid, nice); } catch (e: any) { new Logger('NEMESIS').warn(`WS-prioritás nem állítható: ${e.message}`); }
  }
  const app = await createApp();
  const port = role === 'ws' ? parseInt(process.env.WS_PORT || '3001', 10) : config.port;
  await app.listen(port, '0.0.0.0');
  new Logger('NEMESIS').log(`Core Engine fut: http://0.0.0.0:${port}/api (${config.env}, szerep: ${role}, pid ${process.pid})`);
}

/**
 * API_WORKERS > 1 esetén a Node.js cluster modul több folyamatot indít (minden CPU-mag kihasználva).
 * A migrációk csak az elsődleges folyamatban futnak, egyszer. Az ütemezett feladatok (kamat, pillanatkép)
 * idempotensek, így több példányban sem könyvelnek kétszer.
 */
/**
 * Kapcsolatkeret: a workerek összes adatbázis-kapcsolata nem lépheti túl a PostgreSQL max_connections értékét
 * (tartalékkal a mentéshez, migrációhoz, adminisztrációhoz). Túllépéskor a PostgreSQL „too many clients” hibát ad.
 */
async function poolBudget(workers: number, extraConns = 0) {
  const { Client } = require('pg');
  const reserve = Math.max(5, parseInt(process.env.DB_RESERVED_CONNECTIONS || '15', 10));
  const c = new Client({ connectionString: config.databaseUrl });
  try {
    await c.connect();
    const max = parseInt((await c.query('SHOW max_connections')).rows[0].max_connections, 10);
    const per = Math.max(2, Math.floor((max - reserve - extraConns) / workers));
    const pool = Math.min(config.dbPoolMax, per);
    new Logger('NEMESIS').log(`DB-kapcsolatkeret: ${workers} worker × ${pool} = ${workers * pool} kapcsolat (PostgreSQL max_connections: ${max}, tartalék: ${reserve})`);
    if (pool < config.dbPoolMax) new Logger('NEMESIS').warn(`DB_POOL_MAX (${config.dbPoolMax}) workerenként ${pool}-ra csökkentve, hogy beleférjen a max_connections keretbe.`);
    return pool;
  } finally { await c.end().catch(() => null); }
}

async function bootstrap() {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const cluster = require('node:cluster');
  const workers = Math.max(1, parseInt(process.env.API_WORKERS || '1', 10));
  // CORE 5.1: WS_WORKERS > 0 → külön WebSocket-workerek (NEMESIS_ROLE=ws, WS_PORT), a többi worker csak HTTP API (NEMESIS_ROLE=api)
  const wsWorkers = Math.max(0, parseInt(process.env.WS_WORKERS || '0', 10));
  if (cluster.isPrimary) {
    if (process.env.MIGRATE_ON_START !== 'false') await runMigrations(config.migrationDatabaseUrl || config.databaseUrl);
    // CORE 11.1: éles módban fejlesztői pénzkibocsátást tartalmazó adatbázissal nem indulunk
    if (config.isProd) await assertNoDevMoney(config.databaseUrl);
    const wsPool = Math.max(2, parseInt(process.env.WS_DB_POOL || '8', 10));
    const pool = await poolBudget(workers, wsWorkers * wsPool);
    config.dbPoolMax = pool;
    if (workers === 1 && !wsWorkers) return startWorker();
    const spec = (role: string) => (role === 'ws' ? { NEMESIS_ROLE: 'ws', DB_POOL_MAX: String(Math.min(wsPool, pool)), SCHEDULER: 'off' } : { NEMESIS_ROLE: wsWorkers ? 'api' : 'all', DB_POOL_MAX: String(pool) });
    const roles = new Map<number, string>();
    const fork = (role: string) => { const w = cluster.fork(spec(role)); roles.set(w.id, role); };
    for (let i = 0; i < workers; i++) fork('api');
    for (let i = 0; i < wsWorkers; i++) fork('ws');
    cluster.on('exit', (w: any, code: number) => { const role = roles.get(w.id) || 'api'; roles.delete(w.id); new Logger('NEMESIS').warn(`Worker ${w.process.pid} (${role}) leállt (${code}) – újraindítás`); fork(role); });
    return;
  }
  return startWorker();
}
if (require.main === module) bootstrap().catch((e) => { console.error(e); process.exit(1); });
