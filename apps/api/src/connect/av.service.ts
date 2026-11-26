import { Injectable, Logger } from '@nestjs/common';
import { Socket, connect } from 'net';
import { config } from '../config/config';

export type ScanResult = { status: 'CLEAN' } | { status: 'INFECTED'; signature: string } | { status: 'ERROR'; error: string };

/**
 * CORE 5.1 – ClamAV (clamd) kliens a hivatalos INSTREAM protokollal (TCP).
 *  AV_MODE=clamav (alap élesben, kötelező) | off (csak fejlesztés/teszt – a fájlok SKIPPED állapotot kapnak)
 *  CLAMAV_HOST / CLAMAV_PORT – a clamd TCP-címe (alap: 127.0.0.1:3310)
 * A víruskereső elérhetetlensége vagy hibája SOHA nem teszi nyilvánossá a fájlt: az karanténban marad (PENDING / FAILED).
 */
@Injectable()
export class AvService {
  private log = new Logger('AV');
  readonly mode: 'clamav' | 'off' = (process.env.AV_MODE || (config.isProd ? 'clamav' : 'off')).toLowerCase() === 'clamav' ? 'clamav' : 'off';
  readonly host = process.env.CLAMAV_HOST || '127.0.0.1';
  readonly port = Number(process.env.CLAMAV_PORT || 3310);
  readonly timeoutMs = Number(process.env.CLAMAV_TIMEOUT_MS || 30000);
  get enabled() { return this.mode === 'clamav'; }
  get engine() { return 'clamav'; }

  private cmd(command: string, body?: Buffer): Promise<string> {
    return new Promise((resolve, reject) => {
      const s: Socket = connect({ host: this.host, port: this.port });
      const chunks: Buffer[] = []; let done = false;
      const fin = (e?: Error, v?: string) => { if (done) return; done = true; s.destroy(); e ? reject(e) : resolve(v!); };
      s.setTimeout(this.timeoutMs, () => fin(new Error('clamd időtúllépés')));
      s.on('error', (e) => fin(e));
      s.on('data', (d) => { chunks.push(d); const all = Buffer.concat(chunks); const z = all.indexOf(0); if (z >= 0) fin(undefined, all.subarray(0, z).toString('utf8')); });
      s.on('end', () => fin(undefined, Buffer.concat(chunks).toString('utf8').replace(/\0+$/, '')));
      s.on('connect', () => {
        s.write(`z${command}\0`);
        if (body) {
          // INSTREAM: [4 bájtos big-endian hossz][adat]… majd 0 hosszú lezáró darab
          for (let i = 0; i < body.length; i += 64 * 1024) {
            const part = body.subarray(i, i + 64 * 1024); const len = Buffer.alloc(4); len.writeUInt32BE(part.length, 0);
            s.write(len); s.write(part);
          }
          s.write(Buffer.from([0, 0, 0, 0]));
        }
      });
    });
  }

  async ping(): Promise<boolean> {
    if (!this.enabled) return false;
    try { return (await this.cmd('PING')).trim() === 'PONG'; } catch { return false; }
  }
  async version(): Promise<string | null> {
    if (!this.enabled) return null;
    try { return (await this.cmd('VERSION')).trim(); } catch { return null; }
  }

  async scan(buf: Buffer): Promise<ScanResult> {
    try {
      const r = (await this.cmd('INSTREAM', buf)).trim();
      // „stream: OK” | „stream: Eicar-Test-Signature FOUND” | „INSTREAM size limit exceeded. ERROR”
      if (/^stream: OK$/.test(r)) return { status: 'CLEAN' };
      const m = r.match(/^stream: (.+) FOUND$/);
      if (m) return { status: 'INFECTED', signature: m[1].slice(0, 200) };
      return { status: 'ERROR', error: r.slice(0, 300) || 'üres válasz' };
    } catch (e: any) {
      this.log.warn(`Vírusellenőrzés sikertelen: ${e.message}`);
      return { status: 'ERROR', error: String(e.message).slice(0, 300) };
    }
  }
}
