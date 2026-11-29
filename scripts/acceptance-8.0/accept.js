// NEMESIS CORE 8.0 – MDT 2.0 és tulajdonosi rendőrségi konfiguráció böngészős elfogadási teszt (csak dev!)
// Futtatás: sh reset.sh && node accept.js. vevo2 (NB-10605) a rendőr, vevo1 (NB-10604) az intézkedés alanya.
const L = require('../acceptance-5.0/lib');
const fs = require('fs');
const { Client } = require(require.resolve('pg', { paths: [__dirname + '/../../apps/api'] }));
const PW = 'Jelszo12345', BASE = process.env.BASE || 'http://localhost:8080/';
const A_ID = 'NB-10604', B_ID = 'NB-10605';
const DB = process.env.DATABASE_URL || 'postgresql://postgres@localhost:5432/nemesis_dev';
const wait = ms => new Promise(r => setTimeout(r, ms));
const hash = (p, h) => p.evaluate(h => { location.hash = h; }, h);
async function until(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) {} await wait(250); } return false; }
async function modal(p, fields = {}) {
  await p.waitForSelector('#ov.open');
  for (const [k, v] of Object.entries(fields)) { const el = await p.$(`#ov [name="${k}"]`); if (!el) throw new Error('nincs mező: ' + k); const tag = await el.evaluate(e => e.tagName); if (tag === 'SELECT') await el.selectOption(String(v)); else await el.fill(String(v)); }
  await p.click('#ov .mf .btn.gold'); await until(async () => !(await p.$('#ov.open')), 10000);
}
const click = async (p, sel) => { await p.waitForSelector(sel, { timeout: 12000 }); await p.click(sel); };
async function raw(path, opt = {}) { const r = await fetch(BASE + 'api' + path, { method: opt.method || 'GET', headers: { 'content-type': 'application/json', ...(opt.token ? { authorization: 'Bearer ' + opt.token } : {}), ...(opt.headers || {}) }, body: opt.body ? JSON.stringify(opt.body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(`${r.status} ${JSON.stringify(j)}`); e.body = j; e.status = r.status; throw e; } return j; }
const login = async (u, p) => (await raw('/auth/login', { method: 'POST', body: { login: u, password: p }, headers: { 'x-nemesis-client': 'native' } })).accessToken;
const txt = p => p.evaluate(() => document.querySelector('#pg') ? document.querySelector('#pg').innerText : document.body.innerText);
const fresh = async (p, h) => { await hash(p, '#fooldal'); await wait(300); await hash(p, h); await wait(1500); };
const menu = async (p, k) => { await click(p, `[data-a="poMenu"][data-k="${k}"]`); await wait(900); };

(async () => {
  const b = await L.launch(); const pg = new Client({ connectionString: DB }); await pg.connect();
  let A, B, O, M; const notes = {};
  try {
    const OT = await login('owner', 'Tulajdonos2026'), BT = await login('vevo2', PW);
    const ranks = (await raw('/owner/state/institutions/RENDORSEG/members', { token: OT })).ranks;
    await raw('/owner/state/institutions/RENDORSEG/members', { method: 'POST', token: OT, body: { target: B_ID, rankId: String(ranks.find(r => r.code === 'HADNAGY').id), reason: 'CORE 8.0 elfogadási teszt' } }).catch(() => null);
    await raw('/gov/institutions/duty/end', { method: 'POST', token: BT, body: { characterId: B_ID } }).catch(() => null);

    B = await L.user(b, 'vevo2', PW);
    // 1. szolgálaton kívül: MDT 2.0 menü látszik, de az adatbázis zárva
    await fresh(B, '#mdt'); await until(async () => /Vezérlőpult/.test(await txt(B)), 10000); await L.shot(B, '01_mdt_szolgalaton_kivul');
    const t1 = await txt(B); const nMenu = await B.$$eval('[data-a="poMenu"]', x => x.length);
    L.step(1, 'MDT 2.0: a 17 menüpont látszik; szolgálaton kívül az adatbázis zárva', nMenu >= 17 && /szolgálatban kell lenned|Szolgálaton kívül vagy/i.test(t1), `${nMenu} menüpont`);
    // 2. szolgálatba lépés a felületről → vezérlőpult statisztikái
    await click(B, '[data-a="gDuty"]'); await modal(B, {}); await wait(800); await raw('/police/me?characterId=' + B_ID, { token: BT });
    await fresh(B, '#mdt'); await until(async () => /Nyitott események/.test(await txt(B)), 10000); await L.shot(B, '02_vezerlopult');
    L.step(2, 'Szolgálatba lépés → vezérlőpult (szolgálatban, események, intézkedések, ügyek, jogok)', /Szolgálatban/.test(await txt(B)) && /Érvényes jogosultságaim/.test(await txt(B)));
    // 3. szolgálati jármű kivétele a felületről
    await click(B, '[data-a="poCheckout"]'); await modal(B, { asset: 'NMS-RND-AUTO-01', plate: 'RR-901' }); await wait(800);
    await click(B, '[data-a="poCheckout"]'); await modal(B, { asset: 'NMS-RND-BILINCS', plate: '' }); await wait(800);
    const eq = (await pg.query(`SELECT count(*)::int n FROM police_equipment_checkouts e JOIN characters c ON c.id=e.character_id WHERE c.public_id=$1 AND e.returned_at IS NULL`, [B_ID])).rows[0].n;
    L.step(3, 'Szolgálati jármű és bilincs kivétele (jogosultság, képzés, készlet szerveroldalon)', eq === 2, `${eq} eszköz`);
    // 4. járőregység a kivett járművel; élő tábla
    await menu(B, 'egys'); await click(B, '[data-a="poUnitNew"]'); await modal(B, { kind: 'JAROR', area: 'VIII. kerület (elfogadás)', plate: 'RR-901' }); await wait(800);
    await fresh(B, '#mdt'); await menu(B, 'egys'); await until(async () => /J-\d+/.test(await txt(B))); await L.shot(B, '04_aktiv_egysegek');
    L.step(4, 'Járőregység létrehozása szolgálati járművel; az aktív egységek táblán látszik', /J-\d+/.test(await txt(B)) && /RR-901/.test(await txt(B)));
    // 5. riasztások nézet
    await menu(B, 'riaszt'); await L.shot(B, '05_riasztasok');
    L.step(5, 'Riasztások nézet (személyazonosság nélküli eseménylista)', /személyazonosságát/.test(await txt(B)));
    // 6. intézkedés megnyitása jogalappal, kezelőablak és állapotátmenet
    await menu(B, 'intez'); await click(B, '[data-a="poActNew"]'); await modal(B, { s: A_ID, k: 'TORVENY', lb: 'NBTK-1', c: '', r: 'Elfogadási teszt: lopás gyanúja (fiktív)' });
    const hasLog = await until(async () => /Eseménynapló/i.test(await B.evaluate(() => document.querySelector('#ov').innerText)), 8000); await L.shot(B, '06_intezkedes_kezeles');
    await click(B, '#ov [data-a="poActDo"][data-k="t:ELFOGVA"]'); await modal(B, { r: 'Elfogás (elfogadási teszt)' }); await wait(800);
    await click(B, '#ov .mf .btn').catch(() => null);
    const act = (await pg.query(`SELECT a.public_id, a.state FROM police_actions a JOIN characters c ON c.id=a.subject_character_id WHERE c.public_id=$1 AND a.closed_at IS NULL ORDER BY a.id DESC LIMIT 1`, [A_ID])).rows[0];
    L.step(6, 'Intézkedés megnyitása jogalappal; kezelőablak naplóval; elfogás rögzítve', !!act && act.state === 'ELFOGVA' && hasLog, act && `${act.public_id} ${act.state}`);
    // 7. bilincselés: rögzítve, a fizikai rész adapterre vár
    await fresh(B, '#mdt'); await menu(B, 'intez'); await click(B, `[data-a="poAct"][data-id="${act.public_id}"]`); await click(B, '#ov [data-a="poActDo"][data-k="t:BILINCSBEN"]'); await modal(B, { r: 'Biztonsági bilincselés' }); await wait(800);
    const ev = (await pg.query(`SELECT physical_verified FROM police_action_events e JOIN police_actions a ON a.id=e.action_id WHERE a.public_id=$1 AND e.to_state='BILINCSBEN'`, [act.public_id])).rows[0];
    L.step(7, 'Bilincselés: szerveroldalon rögzítve, fizikai igazolás a játékadapterre vár', ev && ev.physical_verified === false);
    // 8. személykeresés (4.0 nézet az MDT 2.0 menüben), titkos alvilági adat nélkül
    await menu(B, 'szem'); await B.fill('#mdtq', A_ID); await click(B, '[data-a="gMdtSearch"]'); await wait(1200); await click(B, `[data-a="gMdtPerson"][data-id="${A_ID}"]`); await wait(1200); await L.shot(B, '08_szemelykereses');
    const t8 = await B.evaluate(() => { const ps=[...document.querySelectorAll('.panel.mt')]; return ps.length ? ps[ps.length-1].innerText : ''; });
    L.step(8, 'Személykeresés a 4.0 nyilvántartásból; az adatlapon nincs bandatagság / alvilági hírnév', new RegExp(A_ID).test(t8) && !/hírnév|bandatag|banda|alvilág/i.test(t8));
    // 9. járműkeresés kiegészítés: körözött járművek, ANPR, traffipax, lefoglalás
    await menu(B, 'jarmu'); await until(async () => /Rendszámfelismerés/.test(await txt(B))); await L.shot(B, '09_jarmukereses');
    L.step(9, 'Járműkeresés: körözött járművek, rendszámfelismerés, traffipax-események, lefoglalt járművek', /Körözött járművek/.test(await txt(B)) && /Sebességmérési események/.test(await txt(B)));
    // 10. képzések: vizsga megnyílik a szerver által generált kérdésekkel
    await menu(B, 'kepz'); await until(async () => /Rendőrakadémia/.test(await txt(B))); await click(B, '[data-a="poEnroll"][data-k="DISZPECSER"]');
    const okExam = await until(async () => (await B.$$('#ov select[name^="a"]')).length >= 3, 6000); await L.shot(B, '10_vizsga');
    await click(B, '#ov .mf .btn.gold'); await wait(1200);
    const rec = (await pg.query(`SELECT r.status FROM police_training_records r JOIN characters c ON c.id=r.character_id WHERE c.public_id=$1 AND training_code='DISZPECSER' ORDER BY r.id DESC LIMIT 1`, [B_ID])).rows[0];
    L.step(10, 'Képzés: virtuális vizsga szerveroldali kérdésekkel és értékeléssel', okExam && rec && ['PASSED', 'FAILED'].includes(rec.status), rec && rec.status);
    // 11–12. tulajdonosi rendőrségi konfiguráció: áttekintés, órabér módosítása indoklással
    O = await L.user(b, 'owner', 'Tulajdonos2026', { adminOnly: true }); await hash(O, '#admin'); await wait(1500); await click(O, '[data-a="admTab"][data-k="rend"]'); await until(async () => /Szervezeti egységek/.test(await txt(O)), 10000); await L.shot(O, '11_owner_rendorseg');
    const t11 = await txt(O);
    L.step(11, 'Owner: szerkezet, rangok/fizetés, képzések, riasztási szabályok, eszközkatalógus, járművek, statisztika', ['Szervezeti egységek', 'Rendfokozatok', 'Képzések', 'Riasztási szabályok', 'Felszerelés', 'Szolgálati járművek'].every(x => t11.includes(x)));
    await click(O, '[data-a="polRank"][data-k="JARORI"]'); await modal(O, { s: '3600', reason: 'Elfogadási teszt: járőri bérrendezés' }); await wait(1200);
    const sal = (await pg.query(`SELECT r.salary_hourly FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code='RENDORSEG' AND r.code='JARORI'`)).rows[0].salary_hourly;
    L.step(12, 'Owner: rendfokozat órabérének módosítása indoklással, auditban', String(sal) === '3600' && (await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='owner.police.rank' AND created_at > now() - interval '5 minutes'`)).rows[0].n >= 1, `${sal}`);
    // 13. az OOC owner IC rendőri adatot nem lát (API szinten)
    const own = await raw(`/police/dashboard?characterId=${A_ID}`, { token: OT }).then(() => 'OK', e => e.status);
    L.step(13, 'OOC adminjog nem ad IC rendőri hozzáférést', own === 403 || own === 404, String(own));
    // 14. szolgálat vége → eszközök vissza, egység feloszlik, adatbázis zárva
    await fresh(B, '#mdt'); await click(B, '[data-a="gDutyEnd"]'); await wait(1500);
    const eq2 = (await pg.query(`SELECT count(*)::int n FROM police_equipment_checkouts e JOIN characters c ON c.id=e.character_id WHERE c.public_id=$1 AND e.returned_at IS NULL`, [B_ID])).rows[0].n;
    await fresh(B, '#mdt'); await menu(B, 'intez'); await L.shot(B, '14_szolgalat_vege');
    L.step(14, 'Szolgálat vége: eszközök automatikusan vissza, az intézkedési adatbázis zárva', eq2 === 0 && /szolgálatban kell lenned/i.test(await txt(B)), `${eq2} kint maradt`);
    // 15. mobil nézet
    M = await L.user(b, 'vevo2', PW, { viewport: { width: 390, height: 844 }, mobile: true }); await hash(M, '#mdt'); await wait(2000);
    const over = await M.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); await L.shot(M, '15_mobil');
    L.step(15, 'Mobil nézet (390 px): nincs vízszintes túlcsordulás', over <= 2, `${over}px`);
    // 16. főkönyv
    const v = await raw('/admin/economy/verify', { token: OT }); const sum = (await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s;
    L.step(16, 'Főkönyv: hash-lánc ép, összeg 0', v.ok === true && sum === '0');
    notes.errors = [...(B._errors || []), ...((O && O._errors) || []), ...((M && M._errors) || [])].filter(e => !/favicon|ERR_ABORTED|401|403|409/.test(e));
    L.step(17, 'Nincs JavaScript-hiba a böngészőben', notes.errors.length === 0, notes.errors.slice(0, 3).join(' | '));
  } catch (e) { console.error('HIBA:', e.message, e.body ? JSON.stringify(e.body) : ''); for (const [n, p] of [['B', B], ['O', O]]) if (p) await L.shot(p, 'zz_hiba_' + n).catch(() => null); }
  finally {
    fs.writeFileSync(`${L.OUT}/results.json`, JSON.stringify({ at: new Date().toISOString(), results: L.results, pageErrors: notes.errors || null }, null, 2));
    console.log(`\nÖsszesen: ${L.results.filter(r => r.ok === true).length} PASS / ${L.results.filter(r => r.ok === false).length} FAIL / ${L.results.length} lépés`);
    await pg.end(); await b.close();
  }
})();
