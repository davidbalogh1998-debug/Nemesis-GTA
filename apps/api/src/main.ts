import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { config, assertProductionConfig } from './config/config';
import { runMigrations } from './db/migrate';
import { DbErrorFilter } from './common/db-errors.filter';

// BigInt biztonságos JSON-kimenete (szövegként, pontosságvesztés nélkül)
(BigInt.prototype as any).toJSON = function () { return this.toString(); };

export async function createApp() {
  assertProductionConfig();
  if (config.isProd && !config.documentSigningSecret) new Logger('NEMESIS').warn('DOCUMENT_SIGNING_SECRET nincs megadva – az okmány-aláírókulcs a JWT_SECRET-ből származik; JWT-titok cseréjekor minden okmány aláírása érvénytelenné válna. Állíts be külön titkot!');
  const app = await NestFactory.create(AppModule, { rawBody: true, logger: config.env === 'test' ? ['error'] : ['log', 'warn', 'error'] });
  app.setGlobalPrefix('api');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cookieParser());
  app.enableCors({ origin: config.webOrigin.split(','), credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true,
    exceptionFactory: (errs) => { const { BadRequestException } = require('@nestjs/common');
      return new BadRequestException({ code: 'VALIDATION', message: errs.flatMap((e) => Object.values(e.constraints || {}))[0] || 'Érvénytelen adatok.', fields: errs.map((e) => e.property) }); } }));
  app.useGlobalFilters(new DbErrorFilter(app.getHttpAdapter()));
  (app.getHttpAdapter().getInstance() as any).set('trust proxy', 1);
  if (config.swagger) {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('NEMESIS Core Engine API').setVersion('4.0.0-dev').addBearerAuth().build());
    SwaggerModule.setup('api/docs', app, doc);
  }
  app.enableShutdownHooks();
  return app;
}

async function startWorker() {
  const app = await createApp();
  await app.listen(config.port, '0.0.0.0');
  new Logger('NEMESIS').log(`Core Engine fut: http://0.0.0.0:${config.port}/api (${config.env}, pid ${process.pid})`);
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
async function poolBudget(workers: number) {
  const { Client } = require('pg');
  const reserve = Math.max(5, parseInt(process.env.DB_RESERVED_CONNECTIONS || '15', 10));
  const c = new Client({ connectionString: config.databaseUrl });
  try {
    await c.connect();
    const max = parseInt((await c.query('SHOW max_connections')).rows[0].max_connections, 10);
    const per = Math.max(2, Math.floor((max - reserve) / workers));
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
  if (cluster.isPrimary) {
    if (process.env.MIGRATE_ON_START !== 'false') await runMigrations(config.databaseUrl);
    const pool = await poolBudget(workers);
    config.dbPoolMax = pool;
    if (workers === 1) return startWorker();
    for (let i = 0; i < workers; i++) cluster.fork({ DB_POOL_MAX: String(pool) });
    cluster.on('exit', (w: any, code: number) => { new Logger('NEMESIS').warn(`Worker ${w.process.pid} leállt (${code}) – újraindítás`); cluster.fork({ DB_POOL_MAX: String(pool) }); });
    return;
  }
  return startWorker();
}
if (require.main === module) bootstrap().catch((e) => { console.error(e); process.exit(1); });
