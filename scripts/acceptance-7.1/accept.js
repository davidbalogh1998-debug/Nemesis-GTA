// NEMESIS CORE 7.1 – Börtönélet és tulajdonosi irányítás böngészős elfogadási teszt (csak dev!)
// Futtatás: sh reset.sh && node accept.js. A befogadás a valódi bírósági úton (vádemelés → bíró → jogerős ítélet) történik.
const L = require('../acceptance-5.0/lib');
const fs = require('fs');
const { randomUUID } = require('crypto');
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
  const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(`${r.status} ${JSON.stringify(j)}`); e.body = j; throw e; } return j; }
const login = async (u, p) => (await raw('/auth/login', { method: 'POST', body: { login: u, password: p }, headers: { 'x-nemesis-client': 'native' } })).accessToken;
const txt = p => p.evaluate(() => document.querySelector('#pg') ? document.querySelector('#pg').innerText : document.body.innerText);
const fresh = async (p, h) => { await hash(p, '#fooldal'); await wait(300); await hash(p, h); await wait(1500); };

(async () => {
  const b = await L.launch(); const pg = new Client({ connectionString: DB }); await pg.connect();
  let A, B, O; const notes = {};
  try {
    const OT = await login('owner', 'Tulajdonos2026'), AT = await login('vevo1', PW), BT = await login('vevo2', PW);
    await raw('/prison-life/owner/tick', { method: 'POST', token: OT, body: {} }); // a reset után az esetleges régi fogvatartás lezárul
    for (const [inst, rk] of [['UGYESZSEG', 'UGYESZ'], ['BIROSAG', 'BIRO'], ['BV', 'PARANCSNOK']]) {
      const ranks = (await raw(`/owner/state/institutions/${inst}/members`, { token: OT })).ranks;
      await raw(`/owner/state/institutions/${inst}/members`, { method: 'POST', token: OT, body: { target: B_ID, rankId: String(ranks.find(r => r.code === rk).id), reason: 'CORE 7.1 elfogadási teszt' } }).catch(() => null);
    }
    await raw('/gov/institutions/duty/end', { method: 'POST', token: BT, body: { characterId: B_ID } }).catch(() => null);
    const bv = (await pg.query(`SELECT public_id FROM institutions WHERE code='BV'`)).rows[0].public_id;
    await raw('/gov/institutions/duty/start', { method: 'POST', token: BT, body: { characterId: B_ID, institutionId: 'BV' } }).catch(async () => raw('/gov/institutions/duty/start', { method: 'POST', token: BT, body: { characterId: B_ID, institutionId: bv } }));
    await raw('/owner/state/institutions/BV/budget', { method: 'POST', token: OT, body: { amount: '200000', reason: 'CORE 7.1 elfogadás: BV bérkeret', idempotencyKey: `acc71-${randomUUID()}` } });
    // bírósági út: vádemelés → bíró → jogerős ítélet (60 perc, feltételes 30 után)
    const f = await raw('/gov/justice/cases', { method: 'POST', token: BT, body: { characterId: B_ID, kind: 'CRIMINAL', title: 'Lopás (fiktív, elfogadási teszt)', defendant: A_ID, charges: ['NBTK-1'] } });
    await raw(`/gov/justice/cases/${f.publicId}/manage`, { method: 'POST', token: BT, body: { characterId: B_ID, judge: B_ID, defense: B_ID } });
    await raw(`/gov/justice/cases/${f.publicId}/verdict`, { method: 'POST', token: BT, body: { characterId: B_ID, outcome: 'GUILTY', fineAmount: '50000', jailMinutes: 60, paroleAfterMinutes: 30, reasoning: 'Elfogadási teszt – fiktív eljárás.', waiveAppeal: true } });
    const inm = (await pg.query(`SELECT i.public_id FROM inmates i JOIN characters c ON c.id=i.character_id WHERE c.public_id=$1 AND i.status='IN_CUSTODY'`, [A_ID])).rows[0].public_id;

    A = await L.user(b, 'vevo1', PW); B = await L.user(b, 'vevo2', PW);
    // 1. Börtönélet oldal: fogvatartási adatok
    await hash(A, '#borton'); await until(async () => /Hátralévő idő/.test(await txt(A)), 10000); await L.shot(A, '01_borton_attekintes');
    const t1 = await txt(A); L.step(1, 'Börtönélet oldal: hátralévő idő, büntetés, jóváírás, magaviselet, napirend', /Hátralévő idő/.test(t1) && /Magaviselet/.test(t1) && /Most:/.test(t1), inm);
    // 2. az öt fül betölt
    let okT = 0; for (const k of ['nap', 'munka', 'bolt', 'kapcs', 'nyilv']) { await click(A, `[data-a="plTab"][data-k="${k}"]`); await wait(500); if (!(await A.$('.loading, .spin'))) okT++; }
    L.step(2, 'Öt fül (napirend, munka, bolt, kapcsolattartás, nyilvántartás)', okT === 5, `${okT}/5`);
    // 3. munkakör választása kattintással
    await click(A, '[data-a="plTab"][data-k="munka"]'); await click(A, '[data-a="plJob"][data-k="KONYHA"]'); await until(async () => /Jelenlegi/.test(await txt(A)));
    L.step(3, 'Munkakör választása (Konyha)', (await pg.query(`SELECT job_code FROM inmates WHERE public_id=$1`, [inm])).rows[0].job_code === 'KONYHA');
    // 4. munkaműszak indítása a felületről – a szerver dönt az időtartamról; a lezárás a szerveroldali idő letelte után
    await click(A, '[data-a="plTab"][data-k="nap"]'); await click(A, '[data-a="plAct"][data-k="BORTON_MUNKA"]');
    const okStart = await until(async () => (await pg.query(`SELECT count(*)::int n FROM interaction_runs r JOIN characters c ON c.id=r.character_id WHERE c.public_id=$1 AND r.status='STARTED'`, [A_ID])).rows[0].n === 1);
    const ir = (await pg.query(`UPDATE interaction_runs r SET completes_at = now() - interval '1 second' FROM characters c WHERE c.id=r.character_id AND c.public_id=$1 AND r.status='STARTED' RETURNING r.public_id`, [A_ID])).rows[0].public_id;
    const done = await raw(`/life/interactions/${ir}/complete`, { method: 'POST', token: AT, body: { characterId: A_ID } });
    await fresh(A, '#borton'); await L.shot(A, '04_munka_utan');
    L.step(4, 'Munkaműszak: indítás a felületről, szerveroldali beszámítás és bér a BV költségvetéséből', okStart && done.result.creditMinutes > 0 && done.result.wage !== '0', `${done.result.creditMinutes} perc, ${done.result.wage} NFt`);
    // 5. börtönbolt vásárlás
    const setS = (k, value) => raw(`/admin/settings/${k}`, { method: 'PATCH', token: OT, body: { value, reason: 'CORE 7.1 elfogadási teszt' } });
    const blk = (await raw(`/prison-life/me?characterId=${A_ID}`, { token: AT })).routine.current;
    let routineOk = true;
    if (!blk.activities.includes('BOLT')) { // a napirend szerint most zárva: a szerver elutasít, a hiba a felületen megjelenik
      await click(A, '[data-a="plTab"][data-k="bolt"]'); await click(A, '[data-a="plBuy"][data-k="VIZ"]'); await A.waitForSelector('#ov.open'); await A.fill('#ov [name="q"]', '1'); await A.click('#ov .mf .btn.gold'); await wait(1200);
      routineOk = /sávban tart nyitva|napi rutin/i.test(await A.evaluate(() => document.querySelector('#ov').innerText)); await A.keyboard.press('Escape'); await wait(400);
      if (await A.$('#ov.open')) await A.evaluate(() => { const o = document.querySelector('#ov'); o.classList.remove('open'); o.innerHTML = ''; });
      await setS('prison_routine_enforced', 0); }
    await fresh(A, '#borton'); await click(A, '[data-a="plTab"][data-k="bolt"]'); await click(A, '[data-a="plBuy"][data-k="VIZ"]'); await modal(A, { q: '1' }); await wait(800);
    const bought = (await pg.query(`SELECT count(*)::int n FROM journal_entries WHERE type='PRISON_COMMISSARY' AND created_at > now() - interval '2 minutes'`)).rows[0].n;
    await setS('prison_routine_enforced', 1);
    L.step(5, `Börtönbolt: a napirenden kívül elutasítva (${blk.name}), egyébként vásárlás a főkönyvön`, bought >= 1 && routineOk, `blokk: ${blk.code}`);
    // 6. ügyvédi levél (B a kijelölt védő) – a fogvatartott felületéről
    await click(A, '[data-a="plTab"][data-k="kapcs"]'); await click(A, '[data-a="plLaw"]'); await modal(A, { b: 'Kérem, látogasson meg a héten.' });
    L.step(6, 'Privilegizált ügyvédi kapcsolattartás', (await pg.query(`SELECT count(*)::int n FROM prison_lawyer_messages WHERE body='Kérem, látogasson meg a héten.'`)).rows[0].n >= 1);
    // 7. őri nyilvántartás és fegyelmi (B, szolgálatban a BV-ben)
    await hash(B, '#borton'); await wait(1500); await click(B, '[data-a="plGuard"]'); await modal(B, { i: inm }); await until(async () => /Őri nyilvántartás –/.test(await txt(B)));
    const noLaw = !/látogasson meg/.test(await txt(B));
    await click(B, '[data-a="plDisc"]'); await modal(B, { k: 'RENDBONTAS', s: '1', d: 'Hangoskodás a takarodó után (teszt).', m: '15', p: '0' }); await wait(800); await L.shot(B, '07_ori_nyilvantartas');
    const disc = (await pg.query(`SELECT discipline_minutes FROM inmates WHERE public_id=$1`, [inm])).rows[0].discipline_minutes;
    L.step(7, 'Őri nyilvántartás: fegyelmi rögzítése; az ügyvédi levelezés nem látszik', disc === 15 && noLaw, `+${disc} perc`);
    // 8. megsemmisítés (intézetvezető)
    await click(B, '[data-a="plAnnul"]'); await modal(B, { r: 'Tévesen rögzítve (elfogadási teszt).' }); await wait(600);
    L.step(8, 'Fegyelmi megsemmisítése indoklással', (await pg.query(`SELECT discipline_minutes FROM inmates WHERE public_id=$1`, [inm])).rows[0].discipline_minutes === 0);
    // 9–12. tulajdonosi fülek
    O = await L.user(b, 'owner', 'Tulajdonos2026', { adminOnly: true });
    await hash(O, '#admin'); await wait(1200); await click(O, '[data-a="admTab"][data-k="uw"], [data-k="uw"]'); await wait(1500);
    const want = { mod: /nemesis-prison-life/, stat: /Bűnözési statisztika/, gazd: /Fedezetlen kibocsátás/, hely: /Bűnözési helyszínek/, bort: /Munkakörök/ }; let okO = 0;
    for (const [k, re] of Object.entries(want)) { await click(O, `[data-a="uwTab"][data-g="uw"][data-k="${k}"]`); if (await until(async () => re.test(await txt(O)), 10000)) okO++; await L.shot(O, `09_owner_${k}`); }
    L.step(9, 'Tulajdonosi Alvilág: Modulok, Statisztika, Gazdasági egyensúly, Helyszínek, Börtönélet fül', okO === 5, `${okO}/5`);
    await click(O, '[data-a="uwTab"][data-g="uw"][data-k="mod"]'); await until(async () => /nemesis-street-racing/.test(await txt(O)));
    await click(O, '[data-a="uwModSet"][data-k="crime.racing"]'); await modal(O, { reason: 'Elfogadási teszt: kikapcsolás' }); await wait(800);
    const off = (await pg.query(`SELECT status FROM sdk_modules WHERE id='crime.racing'`)).rows[0].status;
    await click(O, '[data-a="uwModSet"][data-k="crime.racing"]'); await modal(O, { reason: 'Elfogadási teszt: visszakapcsolás' }); await wait(800);
    const on = (await pg.query(`SELECT status FROM sdk_modules WHERE id='crime.racing'`)).rows[0].status;
    L.step(10, 'Modul ki- és bekapcsolása a felületről, indoklással', off === 'DISABLED' && on === 'ACTIVE');
    await click(O, '[data-a="uwTab"][data-g="uw"][data-k="bort"]'); await until(async () => /Munkakörök/.test(await txt(O)));
    await click(O, '[data-a="plOwnEd"][data-g="jobs"][data-k="KONYVTAR"]'); await modal(O, { credit_bonus_pct: '10', reason: 'Elfogadási teszt: könyvtári munka ösztönzése' }); await wait(700);
    L.step(11, 'Börtön-katalógus szerkesztése indoklással (auditnapló)', (await pg.query(`SELECT credit_bonus_pct FROM prison_jobs WHERE code='KONYVTAR'`)).rows[0].credit_bonus_pct === 10 && (await pg.query(`SELECT count(*)::int n FROM audit_log WHERE action='prison.catalog.jobs' AND created_at > now() - interval '5 minutes'`)).rows[0].n >= 1);
    await click(O, '[data-a="uwTab"][data-g="uw"][data-k="gazd"]'); await until(async () => /Fedezetlen/.test(await txt(O)));
    const unb = (await raw('/uw/owner/economy/emissions?days=30', { token: OT })).unbackedMoneyEmissions;
    L.step(12, 'Gazdasági egyensúly: nincs fedezetlen (főkönyvi tétel nélküli) kibocsátás', unb === 0, `${unb}`);
    // 13. szabadulás a szerveroldali idő letelte után (a tulajdonosi „Börtönütem most” gombbal)
    await pg.query(`UPDATE inmates SET last_tick_at = now() - interval '61 minutes' WHERE public_id=$1`, [inm]);
    await click(O, '[data-a="uwTab"][data-g="uw"][data-k="bort"]'); await click(O, '[data-a="plOwnTick"]'); await wait(1500);
    await fresh(A, '#borton'); await L.shot(A, '13_szabadulas');
    const st = (await pg.query(`SELECT status FROM inmates WHERE public_id=$1`, [inm])).rows[0].status;
    L.step(13, 'Szabadulás a szabályok szerint; visszailleszkedési program látszik', st === 'RELEASED' && /nem vagy fogvatartott/.test(await txt(A)) && /Visszailleszkedési program/.test(await txt(A)), st);
    // 14. mobil
    const M = await L.user(b, 'vevo1', PW, { viewport: { width: 390, height: 844 }, mobile: true }); await hash(M, '#borton'); await wait(1800);
    const over = await M.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); await L.shot(M, '14_mobil');
    L.step(14, 'Mobil nézet (390 px): nincs vízszintes túlcsordulás', over <= 2, `${over}px`);
    // 15. főkönyv
    const v = await raw('/admin/economy/verify', { token: OT }); const sum = (await pg.query(`SELECT COALESCE(sum(balance),0)::text s FROM ledger_accounts`)).rows[0].s;
    L.step(15, 'Főkönyv: hash-lánc ép, összeg 0', v.ok === true && sum === '0');
    notes.errors = [...(A._errors || []), ...(B._errors || []), ...((O && O._errors) || []), ...(M._errors || [])].filter(e => !/favicon|ERR_ABORTED|401/.test(e));
    await raw('/gov/institutions/duty/end', { method: 'POST', token: BT, body: { characterId: B_ID } }).catch(() => null);
  } catch (e) { console.error('HIBA:', e.message, e.body ? JSON.stringify(e.body) : ''); for (const [n, p] of [['A', A], ['B', B], ['O', O]]) if (p) await L.shot(p, 'zz_hiba_' + n).catch(() => null); }
  finally {
    fs.writeFileSync(`${L.OUT}/results.json`, JSON.stringify({ at: new Date().toISOString(), results: L.results, pageErrors: notes.errors || null }, null, 2));
    console.log(`\nÖsszesen: ${L.results.filter(r => r.ok === true).length} PASS / ${L.results.filter(r => r.ok === false).length} FAIL / ${L.results.length} lépés`);
    if (notes.errors && notes.errors.length) console.log('Böngésző-hibák:', notes.errors.slice(0, 10));
    await pg.end(); await b.close();
  }
})();
