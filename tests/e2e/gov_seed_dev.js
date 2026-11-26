// CSAK FEJLESZTŐI ADATBÁZISON! A dev-seed karakterazonosítóira (NB-10605..10607) épít.
// CORE 4.0 fejlesztői demóadat: kinevezések az Owner API-n át (indoklással, naplózva). Csak nemesis_dev!
const { Client } = require(require('path').join(__dirname, '../../apps/api/node_modules/pg'));
const B = (process.env.NEMESIS_URL || 'http://localhost:8080/').replace(/\/$/, '') + '/api';
const j = async (path, opt = {}) => { const r = await fetch(B + path, { method: opt.method || 'GET', headers: { 'content-type': 'application/json', 'x-nemesis-client': 'native', ...(opt.token ? { authorization: 'Bearer ' + opt.token } : {}) }, body: opt.body ? JSON.stringify(opt.body) : undefined }); const t = await r.text(); let b; try { b = JSON.parse(t); } catch { b = t; } return { s: r.status, b }; };
(async () => {
  const pg = new Client({ connectionString: process.env.DATABASE_URL || 'postgresql://postgres@localhost:5432/nemesis_dev' }); await pg.connect();
  const own = (await j('/auth/login', { method: 'POST', body: { login: 'owner', password: process.env.OWNER_PASSWORD || 'Tulajdonos2026' } })).b;
  const tok = own.accessToken; if (!tok) throw new Error('owner login: ' + JSON.stringify(own));
  const rank = async (i, r) => String((await pg.query(`SELECT r.id FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code=$1 AND r.code=$2`, [i, r])).rows[0].id);
  const plan = [['NB-10606', 'RENDORSEG', 'ORMESTER', false], ['NB-10607', 'MENTOK', 'FOORVOS', true], ['NB-10605', 'KORMANYABLAK', 'UGYINTEZO', false], ['NB-10605', 'BIROSAG', 'BIRO', false]];
  for (const [c, i, r, lead] of plan) { const x = await j(`/owner/state/institutions/${i}/members`, { method: 'POST', token: tok, body: { target: c, rankId: await rank(i, r), leader: lead, reason: 'Fejlesztői demó kinevezés' } }); console.log(c, i, r, x.s, x.s === 200 ? 'OK' : JSON.stringify(x.b)); }
  for (const i of ['RENDORSEG', 'MENTOK']) { const x = await j(`/owner/state/institutions/${i}/budget`, { method: 'POST', token: tok, body: { amount: '20000000', reason: 'Fejlesztői demó költségvetés', idempotencyKey: `dev-budget-${i}-1` } }); console.log('budget', i, x.s); }
  await pg.end();
})().catch((e) => { console.error(e); process.exit(1); });
