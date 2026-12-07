/**
 * CORE 12.1 – nodemailer 10 frissítés: a MailService valódi SMTP-párbeszédet folytat egy folyamaton belüli, minimális SMTP-szerverrel.
 * Ellenőrzi: kézbesítés, fejléc-injekció elleni védelem (CRLF a tárgyban), és hogy hibás szerver esetén FAILED állapot keletkezik, kivétel nélkül.
 * (Nem valódi levelezőszerver-teszt: a célgépi SMTP-beállítás külön élesítési feladat.)
 */
import net from 'net';

type Mail = { from: string; rcpt: string[]; data: string };
function smtpServer(opts: { failData?: boolean } = {}) {
  const mails: Mail[] = [];
  const srv = net.createServer((s) => {
    let cur: Mail = { from: '', rcpt: [], data: '' }, inData = false, buf = '';
    s.write('220 test ESMTP\r\n');
    s.on('data', (d) => {
      buf += d.toString('utf8');
      let i: number;
      while ((i = inData ? buf.indexOf('\r\n.\r\n') : buf.indexOf('\r\n')) >= 0) {
        if (inData) {
          cur.data = buf.slice(0, i); buf = buf.slice(i + 5); inData = false;
          if (opts.failData) { s.write('554 rejected\r\n'); continue; }
          mails.push(cur); cur = { from: '', rcpt: [], data: '' }; s.write('250 OK queued\r\n'); continue;
        }
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO' || cmd === 'HELO') s.write('250-test\r\n250 8BITMIME\r\n');
        else if (cmd === 'MAIL') { cur.from = line; s.write('250 OK\r\n'); }
        else if (cmd === 'RCPT') { cur.rcpt.push(line); s.write('250 OK\r\n'); }
        else if (cmd === 'DATA') { inData = true; s.write('354 go\r\n'); }
        else if (cmd === 'QUIT') { s.write('221 bye\r\n'); s.end(); }
        else if (cmd === 'RSET' || cmd === 'NOOP') s.write('250 OK\r\n');
        else s.write('502 no\r\n');
      }
    });
  });
  return new Promise<{ port: number; mails: Mail[]; close: () => void }>((res) => srv.listen(0, '127.0.0.1', () => res({ port: (srv.address() as any).port, mails, close: () => srv.close() })));
}

function loadMail(port: number) {
  jest.resetModules();
  process.env.MAIL_MODE = 'smtp'; process.env.SMTP_HOST = '127.0.0.1'; process.env.SMTP_PORT = String(port);
  process.env.SMTP_USER = ''; process.env.MAIL_FROM = 'NEMESIS <noreply@nemesis.local>';
  const { MailService } = require('../src/mail/mail.service');
  const rows: any[] = [];
  const chain: any = { values: (v: any) => { rows.push({ insert: v }); return chain; }, returning: () => chain, executeTakeFirstOrThrow: async () => ({ id: 1 }),
    set: (v: any) => { rows.push({ update: v }); return chain; }, where: () => chain, execute: async () => [] };
  const dbs: any = { db: { insertInto: () => chain, updateTable: () => chain } };
  return { svc: new MailService(dbs), rows };
}

describe('MailService – nodemailer 10, valódi SMTP-párbeszéd (helyi tesztszerver)', () => {
  const saved = { ...process.env };
  afterAll(() => { process.env = saved; });

  it('kézbesít: a címzett, a feladó és a szöveg a szerverhez ér; a kimenő napló SENT', async () => {
    const s = await smtpServer();
    try {
      const { svc, rows } = loadMail(s.port);
      await svc.send('jatekos@pelda.hu', 'NEMESIS RP – teszt', 'Szia!\nEz egy teszt levél: ő ű.');
      expect(s.mails).toHaveLength(1);
      expect(s.mails[0].rcpt.join()).toMatch(/jatekos@pelda\.hu/);
      expect(s.mails[0].from).toMatch(/noreply@nemesis\.local/);
      expect(s.mails[0].data).toMatch(/Subject: /);
      expect(rows.some((r) => r.update?.status === 'SENT')).toBe(true);
    } finally { s.close(); }
  });

  it('fejléc-injekció: CRLF a tárgyban nem hoz létre új fejlécet (Bcc nem kerül a levélbe)', async () => {
    const s = await smtpServer();
    try {
      const { svc } = loadMail(s.port);
      await svc.send('jatekos@pelda.hu', 'Teszt\r\nBcc: tamado@pelda.hu', 'x');
      expect(s.mails).toHaveLength(1);
      expect(s.mails[0].rcpt.join()).not.toMatch(/tamado/);
      expect(s.mails[0].data).not.toMatch(/^Bcc: tamado/m);
    } finally { s.close(); }
  });

  it('elutasító szerver: nincs kivétel a hívó felé, a kimenő napló FAILED', async () => {
    const s = await smtpServer({ failData: true });
    try {
      const { svc, rows } = loadMail(s.port);
      await expect(svc.send('jatekos@pelda.hu', 'x', 'y')).resolves.toBeUndefined();
      expect(rows.some((r) => r.update?.status === 'FAILED')).toBe(true);
    } finally { s.close(); }
  });
});
