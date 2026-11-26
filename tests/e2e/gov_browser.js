// CORE 4.0 böngészős integrációs teszt (Chrome, valódi API + DB). Futtatás: node gov_browser.js
// Előfeltétel: playwright + Chrome; NEMESIS_URL (alap: http://localhost:8080/), PLAYWRIGHT_PATH, CHROME_PATH. Előtte: node tests/e2e/gov_seed_dev.js
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const URL = process.env.NEMESIS_URL || 'http://localhost:8080/';
const out = (process.env.SHOT_DIR || require('os').tmpdir()) + '/';
const results = []; const errors = [];
const ok = (name, cond, info = '') => { results.push([cond ? 'OK' : 'HIBA', name, info]); if (!cond) process.exitCode = 1; };
async function session(browser, user, pass) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${user}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|401|403|404|409|400/.test(m.text())) errors.push(`${user} console: ${m.text()}`); });
  await page.goto(URL); await page.waitForSelector('#lu', { timeout: 15000 });
  await page.fill('#lu', user); await page.fill('#lp', pass); await page.click('[data-a="liveLogin"]');
  await page.waitForTimeout(1500); const noChar = await page.$('#login.open [data-a="liveAdminOnly"]'); if (noChar) await noChar.click();
  await page.waitForFunction(() => !document.querySelector('#login.open'), null, { timeout: 15000 });
  await page.waitForTimeout(800);
  return { ctx, page };
}
const go = async (page, hash, wait = 1200) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(wait); };
const modalOk = async (page) => { await page.click('#ov [data-mb="1"]'); await page.waitForTimeout(1500); };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
  // 1) állampolgár: Ügyfélkapu, okmányigénylés
  const cit = await session(browser, 'vevo1', 'Jelszo12345');
  const nav = await cit.page.$$eval('#nav a', (as) => as.map((a) => a.getAttribute('href')));
  ok('civil navigáció: Ügyfélkapu, Intézmények, Bíróság látszik', ['#ugyfelkapu', '#intezmenyek', '#birosag'].every((h) => nav.includes(h)));
  ok('civil navigáció: MDT / Mentők / Diszpécser NEM látszik', !['#mdt', '#mentok', '#diszpecser'].some((h) => nav.includes(h)));
  await go(cit.page, '#ugyfelkapu');
  ok('Ügyfélkapu betölt (fiktív okmány-figyelmeztetés)', (await cit.page.textContent('#view')).includes('FIKTÍV'));
  await cit.page.screenshot({ path: out + '01_ugyfelkapu.png', fullPage: false });
  const hasSzem = (await cit.page.textContent('#view')).includes('Személyi igazolvány');
  await cit.page.click('[data-a="gApply"]'); await cit.page.waitForSelector('#ov.open');
  await cit.page.selectOption('#ov select[name="t"]', 'HATOSAGI_BIZONYITVANY').catch(() => {});
  await modalOk(cit.page);
  let txt = await cit.page.textContent('body');
  results.push(['INFO', 'hatósági bizonyítvány igénylése személyi nélkül (előfeltétel-ellenőrzés)', ((await cit.page.textContent('#ov .err').catch(() => '')) || 'nincs hibaüzenet').slice(0, 120)]);
  if ((await cit.page.$('#ov.open'))) { await cit.page.click('#ov .btn:not([data-mb="1"])').catch(() => {}); }
  // személyi igénylése (ügyintéző bírálja)
  await cit.page.click('[data-a="gApply"]'); await cit.page.waitForSelector('#ov.open');
  await cit.page.selectOption('#ov select[name="t"]', 'SZEMELYI'); await modalOk(cit.page);
  if ((await cit.page.$('#ov.open'))) { const e = await cit.page.textContent('#ov .err'); results.push(['INFO', 'személyi igénylés', e]); await cit.page.click('#ov .btn:not([data-mb="1"])').catch(() => {}); }
  await go(cit.page, '#ugyfelkapu'); await cit.page.click('[data-a="gTab"][data-k="ker"]'); await cit.page.waitForTimeout(900);
  ok('Hatósági kérelmeim fül listázza a kérelmet', (await cit.page.textContent('#view')).includes('KRL-'));
  await cit.page.screenshot({ path: out + '02_kerelmek.png' });
  // jogosulatlan MDT-hívás a felületről (közvetlen URL)
  await go(cit.page, '#mdt');
  ok('civil közvetlen #mdt: nincs hozzáférés', (await cit.page.textContent('#view')).includes('Nincs hozzáférésed'));
  // 2) ügyintéző: Frakciókezelés → Kérelmek → jóváhagyás
  const clerk = await session(browser, 'vevo2', 'Jelszo12345');
  await go(clerk.page, '#frakcio', 2000);
  const tabs = await clerk.page.$$eval('[data-a="gFr"]', (b) => b.map((x) => x.textContent));
  const kgy = tabs.find((t) => /Kormányablak/i.test(t));
  if (kgy) { await clerk.page.click(`[data-a="gFr"]:has-text("${kgy.slice(0, 12)}")`); await clerk.page.waitForTimeout(1500); }
  await clerk.page.click('[data-a="gTab"][data-k="ker"]'); await clerk.page.waitForTimeout(1500);
  const q = await clerk.page.$$('[data-a="gDecide"][data-k="1"]');
  ok('ügyintéző látja az elbírálandó kérelmet', q.length > 0, `${q.length} db`);
  await clerk.page.screenshot({ path: out + '03_ugyintezo.png' });
  if (q.length) { await q[0].click(); await clerk.page.waitForSelector('#ov.open'); await modalOk(clerk.page); }
  // 3) állampolgár: okmány megjelenik
  await go(cit.page, '#fooldal', 300); await cit.page.evaluate(() => { location.reload(); }); await cit.page.waitForTimeout(3000);
  await go(cit.page, '#ugyfelkapu'); await cit.page.click('[data-a="gTab"][data-k="dok"]'); await cit.page.waitForTimeout(1200);
  ok('Dokumentumaim: érvényes személyi igazolvány NRP- azonosítóval', /NRP-/.test(await cit.page.textContent('#view')) && (await cit.page.textContent('#view')).includes('Érvényes'));
  await cit.page.screenshot({ path: out + '04_dokumentumaim.png' });
  // 4) rendőr: MDT, szolgálat, rendszám-lekérdezés
  const cop = await session(browser, 'fuvar1', 'Jelszo12345');
  const nav2 = await cop.page.$$eval('#nav a', (as) => as.map((a) => a.getAttribute('href')));
  ok('rendőr navigáció: MDT + Diszpécser látszik', nav2.includes('#mdt') && nav2.includes('#diszpecser'));
  await go(cop.page, '#mdt', 1800);
  if (await cop.page.$('[data-a="gDuty"]')) { await cop.page.click('[data-a="gDuty"]'); await cop.page.waitForSelector('#ov.open'); await modalOk(cop.page); await cop.page.waitForTimeout(800); }
  ok('rendőr szolgálatban', (await cop.page.textContent('#view')).includes('Szolgálatban'));
  await cop.page.fill('#mdtq', 'Kiss'); await cop.page.click('[data-a="gMdtSearch"]'); await cop.page.waitForTimeout(1200);
  const pb = await cop.page.$('[data-a="gMdtPerson"]'); if (pb) { await pb.click(); await cop.page.waitForTimeout(1500); }
  const ptxt = await cop.page.textContent('#view');
  ok('MDT személy-adatlap betölt, e-mail / felhasználónév nem látszik', ptxt.includes('Bűnügyi nyilvántartás') && !/@|vevo1/.test(ptxt));
  await cop.page.screenshot({ path: out + '05_mdt.png' });
  // 5) diszpécser térkép jogosultsággal
  await go(cop.page, '#diszpecser', 3500);
  ok('Diszpécserközpont betölt térképpel', !!(await cop.page.$('#mapslot')) && (await cop.page.textContent('#view')).includes('Események'));
  await cop.page.screenshot({ path: out + '06_diszpecser.png' });
  // 6) owner: Állam fül
  const own = await session(browser, 'owner', 'Tulajdonos2026');
  await go(own.page, '#admin', 1500);
  const at = await own.page.$('[data-a="admTab"][data-k="allam"]'); ok('Owner „Állam” fül létezik', !!at);
  if (at) { await at.click(); await own.page.waitForTimeout(2500); }
  ok('Állam fül: intézmények, törvénykönyv, audit', /Törvénykönyv/.test(await own.page.textContent('#view')) && /audit/i.test(await own.page.textContent('#view')));
  await own.page.screenshot({ path: out + '07_owner_allam.png' });
  // 7) régi oldalak továbbra is működnek
  for (const h of ['#fooldal', '#bank', '#jarmuvek', '#ingatlanok', '#terkep', '#vallalkozasok']) { await go(cit.page, h, 1200); ok(`régi oldal működik: ${h}`, ((await cit.page.textContent('#view')) || '').length > 50); }
  await cit.page.screenshot({ path: out + '08_terkep.png' });
  ok('nincs JavaScript-hiba a böngészőben', errors.length === 0, errors.slice(0, 5).join(' | '));
  await browser.close();
  for (const r of results) console.log(r.join(' | '));
})().catch((e) => { console.error(e); process.exit(1); });
