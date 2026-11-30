// NEMESIS CORE 9.0 – WORKFORCE böngészős elfogadási teszt (csak dev!)
// Futtatás: sh reset.sh && OUT=... node accept.js. vevo1 (NB-10604) a dolgozó (taxis), vevo2 (NB-10605) a cégvezető és utas.
const L = require('../acceptance-5.0/lib');
const fs = require('fs');
const { createHash, createHmac, randomUUID } = require('crypto');
const { Client } = require(require.resolve('pg', { paths: [__dirname + '/../../apps/api'] }));
const PW = 'Jelszo12345', BASE = process.env.BASE || 'http://localhost:8080/';
const A_ID = 'NB-10604', B_ID = 'NB-10605';
const DB = process.env.DATABASE_URL || 'postgresql://postgres@localhost:5432/nemesis_dev';
const wait = ms => new Promise(r => setTimeout(r, ms));
const hash = (p, h) => p.evaluate(h => { location.hash = h; }, h);
async function until(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) {} await wait(250); } return false; }
async function modal(p, fields = {}) {
  await p.waitForSelector('#ov.open');
  for (const [k, v] of Object.entries(fields).sort((a, b) => (a[0].startsWith('_') ? 1 : 0) - (b[0].startsWith('_') ? 1 : 0))) { const el = await p.$(`#ov [name="${k}"]`); if (!el) throw new Error('nincs mező: ' + k); const tag = await el.evaluate(e => e.tagName); if (tag === 'SELECT') await el.selectOption(String(v)); else await el.fill(String(v)); }
  await p.click('#ov .mf .btn.gold'); await until(async () => !(await p.$('#ov.open')), 10000);
}
async function modal0(p, fields = {}) { await p.waitForSelector('#ov.open'); for (const [k, v] of Object.entries(fields).sort((a, b) => (a[0].startsWith('_') ? 1 : 0) - (b[0].startsWith('_') ? 1 : 0))) { const el = await p.$(`#ov [name="${k}"]`); const tag = await el.evaluate(e => e.tagName); if (tag === 'SELECT') await el.selectOption(String(v)); else await el.fill(String(v)); } await p.click('#ov .mf .btn.gold'); await wait(1200); }
const click = async (p, sel) => { await p.waitForSelector(sel, { timeout: 12000 }); await p.click(sel); };
async function raw(path, opt = {}) { const r = await fetch(BASE + 'api' + path, { method: opt.method || 'GET', headers: { 'content-type': 'application/json', ...(opt.token ? { authorization: 'Bearer ' + opt.token } : {}), ...(opt.headers || {}) }, body: opt.body ? JSON.stringify(opt.body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(`${r.status} ${JSON.stringify(j)}`); e.body = j; e.status = r.status; throw e; } return j; }
const login = async (u, p) => (await raw('/auth/login', { method: 'POST', body: { login: u, password: p }, headers: { 'x-nemesis-client': 'native' } })).accessToken;
const txt = p => p.evaluate(() => document.querySelector('#pg') ? document.querySelector('#pg').innerText : document.body.innerText);
const fresh = async (p, h) => { await hash(p, '#fooldal'); await wait(300); await hash(p, h); await wait(1500); };
const tab = async (p, a, k) => { await click(p, `[data-a="${a}"][data-k="${k}"]`); await wait(1200); };
let BK = '', BS = '';
async function bridge(type, payload) {
  const raw0 = JSON.stringify({ eventId: `acc90-${randomUUID()}`, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(BS).digest('hex')).update(`${ts}.${raw0}`).digest('hex');
  const r = await fetch(BASE + 'api/bridge/v1/events', { method: 'POST', headers: { 'content-type': 'application/json', 'x-bridge-key': BK, 'x-bridge-timestamp': ts, 'x-bridge-signature': sig }, body: raw0 }); return r.json();
}

(async () => {
  const b = await L.launch(); const pg = new Client({ connectionString: DB }); await pg.connect();
  let A, B, O, M; const notes = {};
  try {
    const OT = await login('owner', 'Tulajdonos2026'), AT = await login('vevo1', PW), BT = await login('vevo2', PW);
    const cl = await raw('/owner/economy/bridge/clients', { method: 'POST', token: OT, body: { name: 'CORE 9.0 elfogadás (mock)', mode: 'MOCK', reason: 'CORE 9.0 böngészős elfogadás' } }); BK = cl.keyId; BS = cl.secret;
    const BIZ = (await pg.query(`SELECT b.public_id FROM businesses b JOIN business_members m ON m.business_id=b.id JOIN characters c ON c.id=m.character_id WHERE c.public_id=$1 AND m.is_manager AND b.status='ACTIVE' ORDER BY b.created_at LIMIT 1`, [B_ID])).rows[0].public_id;
    await pg.query(`INSERT INTO character_licenses(character_id, type, status) SELECT id, 'JOGOSITVANY_B', 'VALID' FROM characters WHERE public_id=$1 ON CONFLICT DO NOTHING`, [A_ID]);
    let ct = (await pg.query(`SELECT e.public_id FROM employment_contracts e JOIN characters c ON c.id=e.character_id JOIN businesses b ON b.id=e.business_id WHERE c.public_id=$1 AND b.public_id=$2 AND e.profession_code='TAXIS' AND e.status='ACTIVE'`, [A_ID, BIZ])).rows[0]?.public_id;
    if (!ct) {
      const p = await raw('/jobs/postings', { method: 'POST', token: BT, body: { characterId: B_ID, businessId: BIZ, jobCode: 'TAXIS', profession: 'TAXIS', rate: '3000', slots: 3, employmentType: 'PART', weeklyHours: 20, trialDays: 7 } });
      const ap = await raw(`/jobs/postings/${p.publicId || p.posting || p.id}/apply`, { method: 'POST', token: AT, body: { characterId: A_ID } });
      ct = (await raw(`/jobs/applications/${ap.applicationId}/decide`, { method: 'POST', token: BT, body: { characterId: B_ID, accept: true } })).contract;
    }
    // 1. dolgozó: Munka és szakmák – a szerződés a feltételekkel
    A = await L.user(b, 'vevo1', PW); await fresh(A, '#munka'); await until(async () => /Munkaszerződéseim/.test(await txt(A)), 10000); await L.shot(A, '01_munkahelyem');
    const t1 = await txt(A); L.step(1, 'Munkahelyem: aktív szerződés munkáltatóval, szakmával, foglalkoztatási feltételekkel', new RegExp(ct).test(t1) && /Taxis/.test(t1) && /Részmunkaidő/.test(t1), ct);
    // 2. műszak kezdése a felületről → jelenlétre vár
    await click(A, `[data-a="wfShiftStart"][data-k="${ct}"]`); await wait(1200); await fresh(A, '#munka'); await L.shot(A, '02_jelenletre_var');
    L.step(2, 'Műszak kezdése a webről: „Jelenlétre vár” – bér csak adapter-igazolt jelenléttől', /Jelenlétre vár/.test(await txt(A)));
    // 3. Mock adapter jelenlét → aktív
    const pr = await bridge('WORK_PRESENCE', { characterId: A_ID, contract: ct }); await fresh(A, '#munka'); await L.shot(A, '03_muszak_aktiv');
    L.step(3, 'Mock adapter WORK_PRESENCE (teszt-fiók) → a műszak aktív', pr.status === 'ACCEPTED' && /Aktív/.test(await txt(A)), pr.status);
    await raw('/work/taxi/availability', { method: 'POST', token: AT, body: { characterId: A_ID, status: 'AVAILABLE' } });
    // 4. utas: taxi rendelése a telefonos fülről
    B = await L.user(b, 'vevo2', PW); await fresh(B, '#munka'); await tab(B, 'wfTab', 'rendel'); await L.shot(B, '04_rendeles');
    await click(B, '[data-a="wfTaxi"]'); await modal(B, { f: 'Kálvin tér 1.', t: 'Nyugati pályaudvar', c: BIZ }); await wait(1000);
    const ride = (await pg.query(`SELECT r.public_id, r.status FROM taxi_rides r JOIN characters c ON c.id=r.customer_character_id WHERE c.public_id=$1 ORDER BY r.created_at DESC LIMIT 1`, [B_ID])).rows[0];
    L.step(4, 'Taxi rendelése a telefonos rendelési fülről; azonnali összerendelés az elérhető sofőrrel', ride && ride.status === 'ASSIGNED', ride && `${ride.public_id} ${ride.status}`);
    // 5. sofőr: feladatlista + részletek – a fizikai lépés adapterre vár
    const task = (await pg.query(`SELECT public_id FROM wf_tasks WHERE order_ref=$1`, [`TAXI:${ride.public_id}`])).rows[0].public_id;
    await fresh(A, '#munka'); await tab(A, 'wfTab', 'feladat'); await click(A, `[data-a="wfTask"][data-k="${task}"]`);
    const hint = await until(async () => /csak a hiteles játékadapter igazolhatja/.test(await A.evaluate(() => document.querySelector('#ov').innerText)), 6000); await L.shot(A, '05_feladat_reszletek');
    await A.keyboard.press('Escape').catch(() => null); await A.evaluate(() => { const o = document.querySelector('#ov'); if (o) o.classList.remove('open'); });
    L.step(5, 'Feladat részletei: állapotgép, eseménynapló; a következő (fizikai) lépés csak adapterrel', hint, task);
    // 6. adapter: felvétel + leadás (mért távolság és idő) → viteldíj a főkönyvön
    await bridge('WORK_EVENT', { characterId: A_ID, task, event: 'TAXI_PICKUP' });
    await pg.query(`UPDATE wf_tasks SET state_at = now() - interval '15 minutes' WHERE public_id=$1`, [task]);
    const dr = await bridge('WORK_EVENT', { characterId: A_ID, task, event: 'TAXI_DROPOFF', data: { distanceM: 4200, durationS: 720 } });
    await fresh(B, '#munka'); await tab(B, 'wfTab', 'rendel'); await L.shot(B, '06_fuvar_kifizetve');
    const rd = (await pg.query(`SELECT status, fare::text FROM taxi_rides WHERE public_id=$1`, [ride.public_id])).rows[0];
    L.step(6, 'Adapter-igazolt felvétel és leadás → viteldíj (700 + 4,2 km + 12 perc) a cégnek; az utas listáján látszik', dr.status === 'ACCEPTED' && rd.status === 'PAID' && rd.fare === String(700 + 1680 + 1200) && /PAID/.test(await txt(B)), `${rd.status} ${rd.fare}`);
    // 7. cégvezető: vezérlőközpont
    await fresh(B, '#cegem'); await until(async () => /Teljesítmény szakmánként/.test(await txt(B)), 10000); await L.shot(B, '07_cegvezerlo');
    L.step(7, 'Cégvezérlő: dolgozók, műszakban lévők, igazolt feladatok, hírnév, készlet, NPC-megrendelések', /Dolgozók/.test(await txt(B)) && /TAXIS/.test(await txt(B)));
    // 8. szerepkör kiosztása a felületről (naplózva)
    await tab(B, 'wfBTab', 'dolg'); await click(B, '[data-a="wfPos"]'); await modal(B, { m: A_ID, r: 'SALES' }); await wait(800);
    const pos = (await pg.query(`SELECT p.role FROM business_positions p JOIN characters c ON c.id=p.character_id JOIN businesses b ON b.id=p.business_id WHERE c.public_id=$1 AND b.public_id=$2`, [A_ID, BIZ])).rows[0];
    await fresh(B, '#cegem'); await tab(B, 'wfBTab', 'dolg'); await L.shot(B, '08_szerepkorok');
    L.step(8, 'Vezetői szerepkör kiosztása (SALES) a felületről', pos && pos.role === 'SALES');
    await raw(`/work/biz/${BIZ}/positions`, { method: 'POST', token: BT, body: { characterId: B_ID, member: A_ID, role: null } });
    // 9. árajánlat: saját munkatársnak tiltott (SELF_DEAL); külső ügyfélnek elküldve, az ügyfél az Ajánlatok fülön látja
    await tab(B, 'wfBTab', 'ajan'); await click(B, '[data-a="wfQuote"]');
    await modal0(B, { qc: A_ID, qs: 'Reptéri transzfer (munkatárs)', qt1: 'Transzfer', qa1: '12000', qb: '0' });
    const selfDeal = await until(async () => /munkatársadnak nem adhatsz/.test(await B.evaluate(() => document.querySelector('#ov').innerText)), 5000);
    await B.click('#ov .mf .btn:not(.gold)'); await wait(500);
    const C3 = (await pg.query(`SELECT c.public_id FROM characters c WHERE c.status='ACTIVE' AND c.public_id NOT IN ($1,$2) AND NOT EXISTS (SELECT 1 FROM employment_contracts e JOIN businesses b ON b.id=e.business_id WHERE e.character_id=c.id AND b.public_id=$3 AND e.status='ACTIVE') AND NOT EXISTS (SELECT 1 FROM business_members m JOIN businesses b ON b.id=m.business_id WHERE m.character_id=c.id AND b.public_id=$3) LIMIT 1`, [A_ID, B_ID, BIZ])).rows[0].public_id;
    await click(B, '[data-a="wfQuote"]'); await modal(B, { qc: C3, qs: 'Reptéri transzfer (elfogadás)', qt1: 'Transzfer', qa1: '12000', qb: '0' }); await wait(800);
    const q = (await pg.query(`SELECT q.status, q.total::text FROM business_quotes q JOIN characters c ON c.id=q.customer_character_id WHERE c.public_id=$1 ORDER BY q.created_at DESC LIMIT 1`, [C3])).rows[0];
    await fresh(B, '#cegem'); await tab(B, 'wfBTab', 'ajan'); await L.shot(B, '09_arajanlat');
    L.step(9, 'Árajánlat: munkatársnak tiltott (SELF_DEAL); külső ügyfélnek elküldve (az elfogadás és számlázás e2e tesztben)', selfDeal && q && q.status === 'SENT' && q.total === '12000', q && `${C3} ${q.status}`);
    // 10. pénzügy: eredménykimutatás a főkönyvből
    await fresh(B, '#cegem'); await tab(B, 'wfBTab', 'penz'); await until(async () => /Eredménykimutatás/.test(await txt(B))); await L.shot(B, '10_penzugy');
    L.step(10, 'Pénzügy: egyenleg, működési bevétel/kiadás, eredmény, tételtípusok a főkönyvből (SERVICE_FEE)', /SERVICE_FEE/.test(await txt(B)) && /Eredmény/.test(await txt(B)));
    // 11. megrendelések: beszerzés és NPC-börze
    await tab(B, 'wfBTab', 'rend'); await L.shot(B, '11_megrendelesek');
    L.step(11, 'Megrendelések: beszerzések és NPC-keresleti börze (letétes, nem teremt pénzt)', /NPC-keresleti börze/.test(await txt(B)) && /nem teremt pénzt/.test(await txt(B)));
    // 12. műszak vége a felületről → elszámolható perc
    await fresh(A, "#munka"); await tab(A, "wfTab", "hely"); await click(A, `[data-a="wfShiftEnd"][data-k="${ct}"]`); await wait(1200);
    const sh = (await pg.query(`SELECT s.status FROM work_shifts s JOIN employment_contracts e ON e.id=s.contract_id WHERE e.public_id=$1 ORDER BY s.started_at DESC LIMIT 1`, [ct])).rows[0];
    L.step(12, 'Műszak vége a felületről: lezárva, csak az igazolt aktív percek számolnak', sh && sh.status === 'ENDED', sh && sh.status);
    // 13. hírportál
    await tab(A, 'wfTab', 'hir'); await L.shot(A, '13_hirportal');
    L.step(13, 'Hírportál fül (IC magyar hírportál, szerkesztői jóváhagyással)', /NEMESIS hírportál/.test(await txt(A)));
    // 14–15. tulajdonos: Munkaerő fül, szakma napi korlátja indoklással, NPC-keret feltöltése
    O = await L.user(b, 'owner', 'Tulajdonos2026', { adminOnly: true }); await hash(O, '#admin'); await wait(1500); await click(O, '[data-a="admTab"][data-k="munka"]');
    await until(async () => /Szakmák, követelmények, napi korlátok/.test(await txt(O)), 10000); await L.shot(O, '14_owner_munkaero');
    const nProf = await O.$$eval('[data-a="wfAdmProf"]', x => x.length);
    await click(O, '[data-a="wfAdmProf"][data-k="TAXIS"]'); await modal(O, { a: '1', c: '35', l: '', reason: 'CORE 9.0 elfogadás – napi korlát' }); await wait(1000);
    const cap = (await pg.query(`SELECT daily_task_cap FROM wf_professions WHERE code='TAXIS'`)).rows[0].daily_task_cap;
    const aud = (await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='wf.owner.profession'`)).rows[0].n;
    L.step(14, `Owner: Munkaerő fül (${nProf} szakma); napi korlát módosítása indoklással, naplózva`, nProf >= 36 && cap === 35 && aud >= 1, `cap=${cap}, audit=${aud}`);
    await pg.query(`UPDATE wf_professions SET daily_task_cap=40 WHERE code='TAXIS'`);
    const d0 = BigInt((await pg.query(`SELECT balance::text b FROM ledger_accounts WHERE owner_id IS NULL AND kind='NPC_DEMAND'`)).rows[0].b);
    await click(O, '[data-a="wfAdmFund"]'); await modal(O, { a: '250000', n: 'Elfogadási teszt' }); await wait(1200);
    const d1 = BigInt((await pg.query(`SELECT balance::text b FROM ledger_accounts WHERE owner_id IS NULL AND kind='NPC_DEMAND'`)).rows[0].b);
    L.step(15, 'Owner: NPC-keret feltöltése a kincstárból (átvezetés, nem kibocsátás)', d1 - d0 === 250000n, `${d1 - d0}`);
    // 16. mobil nézet
    M = await L.user(b, 'vevo1', PW, { viewport: { width: 390, height: 844 }, mobile: true }); await hash(M, '#munka'); await wait(2500);
    const over = await M.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); await L.shot(M, '16_mobil');
    L.step(16, 'Mobil nézet (390 px): nincs vízszintes túlcsordulás', over <= 2, `${over}px`);
    // 17. főkönyv
    const v = await raw('/admin/economy/verify', { token: OT }); const sum = (await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s;
    L.step(17, 'Főkönyv: hash-lánc ép, összeg 0', v.ok === true && sum === '0');
    notes.errors = [...(A._errors || []), ...(B._errors || []), ...((O && O._errors) || []), ...((M && M._errors) || [])].filter(e => !/favicon|ERR_ABORTED|401|403|409/.test(e));
    L.step(18, 'Nincs JavaScript-hiba a böngészőben', notes.errors.length === 0, notes.errors.slice(0, 3).join(' | '));
  } catch (e) { console.error('HIBA:', e.message, e.body ? JSON.stringify(e.body) : ''); for (const [n, p] of [['A', A], ['B', B], ['O', O]]) if (p) await L.shot(p, 'zz_hiba_' + n).catch(() => null); }
  finally {
    fs.writeFileSync(`${L.OUT}/results.json`, JSON.stringify({ at: new Date().toISOString(), results: L.results, pageErrors: notes.errors || null }, null, 2));
    console.log(`\nÖsszesen: ${L.results.filter(r => r.ok === true).length} PASS / ${L.results.filter(r => r.ok === false).length} FAIL / ${L.results.length} lépés`);
    await pg.end(); await b.close();
  }
})();
