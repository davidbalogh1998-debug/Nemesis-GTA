import { ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

/**
 * Adatbázis-hibák egységes, értelmes válasza (500-as „Internal server error” helyett).
 * PostgreSQL hibakódok: https://www.postgresql.org/docs/16/errcodes-appendix.html
 */
const PG: Record<string, [number, string, string]> = {
  '53300': [503, 'DB_BUSY', 'A szerver most túlterhelt (adatbázis-kapcsolat). Próbáld újra néhány másodperc múlva.'],
  '57P03': [503, 'DB_BUSY', 'Az adatbázis éppen indul vagy nem érhető el. Próbáld újra később.'],
  '55P03': [503, 'DB_LOCKED', 'A művelet most zárolás miatt nem hajtható végre. Próbáld újra.'],
  '57014': [503, 'DB_TIMEOUT', 'A művelet túllépte az időkorlátot. Próbáld újra.'],
  '40P01': [409, 'RETRY', 'Ütközés egy másik, egyidejű művelettel – semmi nem könyvelődött, próbáld újra.'],
  '40001': [409, 'RETRY', 'Ütközés egy másik, egyidejű művelettel – semmi nem könyvelődött, próbáld újra.'],
};

@Catch()
export class DbErrorFilter extends BaseExceptionFilter {
  private log = new Logger('DB');
  catch(e: any, host: ArgumentsHost) {
    if (!(e instanceof HttpException) && e && /timeout exceeded when trying to connect/i.test(e.message || '')) e.code = '53300';
    if (!(e instanceof HttpException) && e && typeof e.code === 'string' && PG[e.code]) {
      const [status, code, message] = PG[e.code];
      this.log.warn(`${e.code} ${e.message}`);
      const res = host.switchToHttp().getResponse();
      if (status === 503) res.setHeader('Retry-After', '2');
      return res.status(status).json({ statusCode: status, code, message });
    }
    return super.catch(e, host);
  }
}
