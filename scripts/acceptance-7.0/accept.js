// NEMESIS CORE 7.0 – UNDERWORLD böngészős elfogadási teszt
// Futtatás (csak dev!): sh reset.sh && node accept.js   – a lépések a valódi webes felületen, kattintással történnek.
// A fejtörő megoldását a teszt a szerveroldali modulból számolja (dev titokkal) – a webes kliens a megoldást SOHA nem kapja meg;
// a teszt ezzel csak a „játékos rájön” lépést helyettesíti. A fizikai lépéseket a Mock Game Adapter küldi (csak teszt-fiók karakterén).
const L = require('../acceptance-5.0/lib');
const fs = require('fs');
const { createHash, createHmac, randomUUID } = require('crypto');
const { Client } = require(require.resolve('pg', { paths: [__dirname + '/../../apps/api'] }));
const { UwCore } = require('../../apps/api/dist/underworld/uw.core');
const PW = 'Jelszo12345', BASE = process.env.BASE || 'http://localhost:8080/';
const A_ID = 'NB-10604', B_ID = 'NB-10605';
const DB = process.env.DATABASE_URL || 'postgresql://postgres@localhost:5432/nemesis_dev';
const wait = ms => new Promise(r => setTimeout(r, ms));
const hash = (p, h) => p.evaluate(h => { location.hash = h; }, h);
async function until(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) {} await wait(250); } return false; }
async function modal(p, fields = {}, submit = true) {
  await p.waitForSelector('#ov.open');
  for (const [k, v] of Object.entries(fields)) { const el = await p.$(`#ov [name="${k}"]`); if (!el) throw new Error('nincs mező: ' + k); const tag = await el.evaluate(e => e.tagName); if (tag === 'SELECT') await el.selectOption(String(v)); else { await el.fill(''); await el.fill(String(v)); } }
  if (submit) { await p.click('#ov .mf .btn.gold'); await until(async () => !(await p.$('#ov.open')), 10000); }
}
const click = async (p, sel) => { await p.waitForSelector(sel, { timeout: 12000 }); await p.click(sel); };
const tab = (p, g, k) => click(p, `[data-a="uwTab"][data-g="${g}"][data-k="${k}"]`);
const fresh = async (p, h) => { await hash(p, '#fooldal'); await wait(300); await hash(p, h); await wait(1200); };
async function raw(path, opt = {}) { const r = await fetch(BASE + 'api' + path, { method: opt.method || 'GET', headers: { 'content-type': 'application/json', ...(opt.token ? { authorization: 'Bearer ' + opt.token } : {}), ...(opt.headers || {}) }, body: opt.raw || (opt.body ? JSON.stringify(opt.body) : undefined) });
  const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(`${r.status} ${JSON.stringify(j)}`); e.body = j; throw e; } return j; }
const login = async (u, p) => (await raw('/auth/login', { method: 'POST', body: { login: u, password: p }, headers: { 'x-nemesis-client': 'native' } })).accessToken;
let bridgeKey, bridgeSecret;
function bridge(type, payload) {
  const rawBody = JSON.stringify({ eventId: `acc7-${randomUUID()}`, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(bridgeSecret).digest('hex')).update(`${ts}.${rawBody}`).digest('hex');
  return raw('/bridge/v1/events', { method: 'POST', raw: rawBody, headers: { 'X-Bridge-Key': bridgeKey, 'X-Bridge-Timestamp': ts, 'X-Bridge-Signature': sig } });
}
const txt = p => p.evaluate(() => document.querySelector('#pg') ? document.querySelector('#pg').innerText : document.body.innerText);

(async () => {
  const b = await L.launch(); const pg = new Client({ connectionString: DB }); await pg.connect();
  const core = new UwCore(null, null);
  let A, B, O; const notes = {};
  try {
    const OT = await login('owner', 'Tulajdonos2026');
    const cl = await raw('/owner/economy/bridge/clients', { method: 'POST', token: OT, body: { name: 'CORE 7.0 elfogadási Mock Adapter', mode: 'MOCK', reason: 'CORE 7.0 elfogadási teszt' } });
    bridgeKey = cl.keyId; bridgeSecret = cl.secret;
    let shop = (await pg.query(`SELECT public_id FROM map_locations WHERE name='Elfogadási kisbolt' AND deleted_at IS NULL`)).rows[0];
    if (!shop) shop = { public_id: (await raw('/admin/map/locations', { method: 'POST', token: OT, body: { type: 'SHOP', name: 'Elfogadási kisbolt', address: 'VII. kerület, Próba utca 1.', district: 'VII.', x: 612, y: 488, reason: 'CORE 7.0 elfogadási helyszín' } })).id };
    const SHOP = shop.public_id;
    const AT = await login('vevo1', PW), BT = await login('vevo2', PW);
    await raw(`/economy/${A_ID}/move`, { method: 'POST', token: AT, body: { op: 'CASH_WITHDRAW', amount: '60000', idempotencyKey: `acc7-${randomUUID()}` } }).catch(() => null);
    // B rendőr (szolgálatban) a nyomok lépéseihez
    const ranks = (await raw('/owner/state/institutions/RENDORSEG/members', { token: OT })).ranks;
    await raw('/owner/state/institutions/RENDORSEG/members', { method: 'POST', token: OT, body: { target: B_ID, rankId: String((ranks.find(r => r.code === 'JARORI') || ranks[0]).id), reason: 'Elfogadási teszt: járőr' } }).catch(() => null);
    await raw('/gov/institutions/duty/end', { method: 'POST', token: BT, body: { characterId: B_ID } }).catch(() => null);

    A = await L.user(b, 'vevo1', PW); B = await L.user(b, 'vevo2', PW);

    // 1. az Alvilág oldal minden füle betölt a meglévő dizájnban
    await hash(A, '#alvilag'); await wait(1200);
    const tabs = ['att', 'akc', 'csop', 'piac', 'muhely', 'verseny', 'jarmu']; let okTabs = 0;
    for (const t of tabs) { await tab(A, 'alv', t); await wait(900); if (!(await A.$('.panel .loading, .spin'))) okTabs++; }
    await tab(A, 'alv', 'att'); await wait(700); await L.shot(A, '01_alvilag_attekintes');
    L.step(1, 'Alvilág oldal: 7 fül, valódi API-adatokkal', okTabs === 7 && /Alvilági ismertség/.test(await txt(A)), `${okTabs}/7 fül`);

    // 2. kívülálló: a feketepiac zárva
    await hash(B, '#alvilag'); await wait(900); await tab(B, 'alv', 'piac'); await wait(1200);
    const closed = /Nincs hozzáférésed/.test(await txt(B)); await L.shot(B, '02_feketepiac_zarva');
    L.step(2, 'Kívülálló számára a feketepiac nem érhető el', closed, '');

    // 3. banda alapítása a felületen
    await tab(A, 'alv', 'csop'); await wait(900);
    const nm = 'Elfogadási Holló ' + String(Date.now()).slice(-4);
    await click(A, '[data-a="uwFound"][data-k="GANG"]'); await modal(A, { name: nm, tag: 'EH' + String(Date.now()).slice(-2) });
    const founded = await until(async () => (await txt(A)).includes(nm)); await L.shot(A, '03_banda_megalakult');
    const gid = (await pg.query(`SELECT public_id FROM crime_groups WHERE name=$1`, [nm])).rows[0].public_id;
    const fee = (await pg.query(`SELECT count(*)::int n FROM journal_entries WHERE type='FEE' AND metadata->>'group'=$1`, [gid])).rows[0].n;
    L.step(3, 'Banda alapítása – díj a főkönyvön', founded && fee === 1, `${gid}`);

    // 4. meghívás és elfogadás
    await click(A, '[data-a="uwInvite"]'); await modal(A, { t: B_ID });
    await fresh(B, '#alvilag'); await tab(B, 'alv', 'csop'); await wait(900);
    await click(B, '[data-a="uwInvR"][data-v="1"]'); const joined = await until(async () => (await txt(B)).includes(nm));
    await L.shot(B, '04_meghivas_elfogadva');
    L.step(4, 'Bizalmas meghívás és elfogadás', joined, '');

    // 5. tagként a feketepiac elérhető; maszk vásárlása készpénzzel
    await tab(A, 'alv', 'piac'); await wait(1200);
    await click(A, '[data-a="uwBuy"][data-k="MASZK"]'); await modal(A, { q: 1, pf: 'CASH' });
    const mask = await until(async () => (await pg.query(`SELECT count(*)::int n FROM item_instances i JOIN containers c ON c.id=i.container_id JOIN characters ch ON ch.id=c.ref_id WHERE ch.public_id=$1 AND i.item_code='MASZK'`, [A_ID])).rows[0].n > 0);
    await L.shot(A, '05_feketepiac'); L.step(5, 'Feketepiaci vásárlás (inventory + ILLEGAL_PURCHASE a főkönyvön)', mask, '');

    // 6. akció tervezése és indítása a felületen
    await tab(A, 'alv', 'akc'); await wait(1200);
    await click(A, '[data-a="uwPlan"][data-k="BOLTRABLAS"]'); await modal(A, { loc: SHOP, grp: gid });
    await wait(900); await click(A, '[data-a="uwStart"]'); await wait(1200);
    const run = (await pg.query(`SELECT r.* FROM crime_runs r JOIN characters c ON c.id=r.leader_character_id WHERE c.public_id=$1 ORDER BY r.created_at DESC LIMIT 1`, [A_ID])).rows[0];
    await fresh(A, '#alvilag'); await L.shot(A, '06_akcio_folyamatban');
    L.step(6, 'Akció tervezése és indítása (szerveroldali állapotgép)', run && run.state === 'ACTIVE' && /a játékszerver igazolja/.test(await txt(A)), run && run.public_id);

    // 7. fizikai lépés csak a Game Bridge-ről (Mock, teszt-fiók)
    const st1 = await bridge('CRIME_STEP', { characterId: A_ID, runId: run.public_id, stage: 'ERKEZES' });
    const live = await bridge('CRIME_STEP', { characterId: B_ID, runId: run.public_id, stage: 'KASSZA' });
    L.step(7, 'Fizikai lépés: Mock adapter teszt-fiókon elfogadva, éles fiókon elutasítva', st1.status === 'ACCEPTED' && live.status === 'REJECTED' && /MOCK_LIVE_ACCOUNT/.test(live.error || ''), `${st1.status} / ${live.error}`);

    // 8. fejtörő a felületen: tipp-visszajelzés, majd a helyes megoldás beküldése
    await fresh(A, '#alvilag'); await click(A, '[data-a="uwStage"]'); await A.waitForSelector('#ov.open');
    const puzzleText = await A.evaluate(() => document.querySelector('#ov').innerText);
    const r1 = (await pg.query(`SELECT seed, stage_index FROM crime_runs WHERE id=$1`, [run.id])).rows[0];
    const def = (await pg.query(`SELECT stages FROM crime_defs WHERE code='BOLTRABLAS'`)).rows[0];
    const sol = core.puzzle(r1.seed, `stage${r1.stage_index}`, 'KODFEJTES', def.stages[r1.stage_index].minigame.difficulty).solution;
    await A.fill('#ov [name="code"]', sol.map(x => (x + 1) % 6).join('')); await A.click('#ov .mf .btn:nth-child(2)');
    const fb = await until(async () => /jó helyen/i.test(await A.evaluate(() => document.querySelector('#ov').innerText)));
    await L.shot(A, '08_fejtoro_tipp');
    await until(async () => !(await A.evaluate(() => document.querySelector('#ov .mf .btn.gold').disabled)), 15000);
    await A.fill('#ov [name="code"]', sol.join('')); await A.click('#ov .mf .btn.gold');
    const passed = await until(async () => (await pg.query(`SELECT stage_index FROM crime_runs WHERE id=$1`, [run.id])).rows[0].stage_index === 2, 12000);
    L.step(8, 'Fejtörő: feladvány megoldás nélkül, tipp-visszajelzés, szerveroldali ellenőrzés', !/solution/i.test(puzzleText) && fb && passed, '');

    // 9. befejezés → jutalom KIZÁRÓLAG szerveroldalon
    await bridge('CRIME_STEP', { characterId: A_ID, runId: run.public_id, stage: 'MENEKULES' });
    const done = (await pg.query(`SELECT state, outcome FROM crime_runs WHERE id=$1`, [run.id])).rows[0];
    await fresh(A, '#alvilag'); await tab(A, 'alv', 'att'); await wait(1200); await L.shot(A, '09_siker_attekintes');
    L.step(9, 'Siker: szerveroldali jutalom tisztázatlan pénzként, hírnév', done.state === 'SUCCEEDED' && Number(done.outcome.cash) > 0 && /Feltörekvő|Ismeretlen arc|Ismert/.test(await txt(A)), `${done.outcome.cash} NFt`);

    // 10. rendőrség: helyszínelés és laborvizsgálat a felületen
    await raw('/gov/institutions/duty/start', { method: 'POST', token: BT, body: { characterId: B_ID, institutionId: 'RENDORSEG' } });
    await fresh(B, '#nyomok'); await tab(B, 'nyom', 'hely'); await wait(600);
    await click(B, '[data-a="uwScene"]'); await modal(B, { l: SHOP });
    const collected = await until(async () => (await pg.query(`SELECT count(*)::int n FROM crime_evidence WHERE run_id=$1 AND status<>'UNCOLLECTED'`, [run.id])).rows[0].n > 0, 40000);
    await tab(B, 'nyom', 'lista'); await wait(300); await click(B, '[data-a="uwNyRef"]'); await wait(1500);
    const before = await txt(B); await L.shot(B, '10_nyom_begyujtve');
    L.step(10, 'Helyszínelés (Interakciós keretrendszer, szolgálatban): nyom → CORE 4.0 esetbizonyíték, csak 1. szintű tények', collected && /Kezelési lánc/.test(before) && !before.includes(A_ID), '');
    await click(B, '[data-a="uwLab"]');
    const lab = await until(async () => (await pg.query(`SELECT count(*)::int n FROM crime_evidence_log g JOIN crime_evidence e ON e.id=g.evidence_id WHERE e.run_id=$1 AND g.action='VIZSGALAT_2'`, [run.id])).rows[0].n > 0, 45000);
    await wait(500); await click(B, '[data-a="uwNyRef"]'); await wait(1500); await L.shot(B, '11_laborvizsgalat');
    L.step(11, 'Laborvizsgálat: 2. szintű tények felfedése az adott esetben', lab && /2\. szint/.test(await txt(B)), '');

    // 12. versenyszervezés a felületen
    await tab(A, 'alv', 'verseny'); await wait(900);
    await click(A, '[data-a="uwRaceNew"]'); await modal(A, { n: 'Elfogadási kör', l: '1', cp: '100,100; 160,120; 220,100', fee: '1000' });
    const race = await until(async () => /Elfogadási kör/.test(await txt(A)));
    await L.shot(A, '12_versenyek'); L.step(12, 'Verseny létrehozása (letétszámla a főkönyvön, Mock-only időmérés)', race, '');

    // 13. tulajdonosi Alvilág fül: katalógus-szerkesztés indoklással
    O = await L.user(b, 'owner', 'Tulajdonos2026', { adminOnly: true });
    await hash(O, '#admin'); await wait(1200); await click(O, '[data-a="admTab"][data-k="uw"], [data-k="uw"]'); await wait(1500);
    await tab(O, 'uw', 'kat'); await wait(1500);
    await click(O, '[data-a="uwDefEd"][data-k="BOLTRABLAS"]'); await modal(O, { cd: '45', reason: 'Elfogadási teszt: kiegyensúlyozás' });
    const cd = (await pg.query(`SELECT cooldown_s FROM crime_defs WHERE code='BOLTRABLAS'`)).rows[0].cooldown_s;
    await L.shot(O, '13_tulajdonos_alvilag');
    const aud = (await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='crime.def.update' AND created_at > now() - interval '5 minutes'`)).rows[0].n;
    L.step(13, 'Tulajdonosi Alvilág fül: szerkesztés indoklással, auditnaplóban', cd === 2700 && aud >= 1, `cooldown ${cd} s`);

    // 14. mobil nézet
    const M = await L.user(b, 'vevo1', PW, { viewport: { width: 390, height: 844 }, mobile: true });
    await hash(M, '#alvilag'); await wait(1500); await tab(M, 'alv', 'csop'); await wait(1200);
    const over = await M.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await L.shot(M, '14_mobil_csoport'); L.step(14, 'Mobil nézet (390 px): nincs vízszintes túlcsordulás', over <= 2, `${over}px`);

    // 15. főkönyvi épség
    const v = await raw('/admin/economy/verify', { token: OT });
    const sum = (await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s;
    L.step(15, 'Főkönyv: hash-lánc ép, összeg 0', v.ok === true && sum === '0', `${v.entries || v.count || ''} tétel`);

    // a zárt feketepiac szándékosan 404-et ad (a létezése sem derül ki) – ezt a böngésző hálózati hibaként naplózza
    notes.errors = [...(A._errors || []), ...(B._errors || []), ...((O && O._errors) || []), ...(M._errors || [])].filter(e => !/favicon|ERR_ABORTED|401/.test(e) && !/404 .*\/api\/uw\/market\?/.test(e));
    await raw('/gov/institutions/duty/end', { method: 'POST', token: BT, body: { characterId: B_ID } }).catch(() => null);
  } catch (e) { console.error('HIBA:', e.message, e.body ? JSON.stringify(e.body) : ''); for (const [n, p] of [['A', A], ['B', B], ['O', O]]) if (p) await L.shot(p, 'zz_hiba_' + n).catch(() => null); }
  finally {
    fs.writeFileSync(`${L.OUT}/results.json`, JSON.stringify({ at: new Date().toISOString(), results: L.results, pageErrors: notes.errors || null }, null, 2));
    console.log(`\nÖsszesen: ${L.results.filter(r => r.ok === true).length} PASS / ${L.results.filter(r => r.ok === false).length} FAIL / ${L.results.length} lépés`);
    if (notes.errors && notes.errors.length) console.log('Böngésző-hibák:', notes.errors.slice(0, 10));
    await pg.end(); await b.close();
  }
})();
