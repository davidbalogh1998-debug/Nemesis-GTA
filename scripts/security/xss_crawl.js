// CORE 12.1 – dinamikus XSS-vizsgálat, 2. lépés: a webes felület bejárása (minden menüpont, minden fül, az első lista-elem részletei),
// tulajdonosként és játékosként, a payloadokkal feltöltött MÁSOLAT adatbázison. Ha bármelyik payload lefut, a jelölője (tábla.oszlop) a window.__xss-be kerül.
// Futtatás: BASE=http://localhost:8090/ PLAYWRIGHT=… CHROME=… OUT=… node scripts/security/xss_crawl.js owner:Jelszó játékos:Jelszó
// A bejárás heurisztikus: nem garantálja, hogy minden képernyő minden állapota megjelenik (ezt a független audit egészítse ki kódvizsgálattal).
const L = require('../acceptance-5.0/lib'); const fs = require('fs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await L.launch(); const found = {}; const visited = []; const errors = [];
  for (const cred of process.argv.slice(2)) {
    const [login, pass] = cred.split(':');
    const page = await L.user(b, login, pass, { adminOnly: true });
    page.on('dialog', (d) => { (found['dialog'] = found['dialog'] || []).push(login); d.dismiss().catch(() => null); });
    const routes = await page.evaluate(() => [...document.querySelectorAll('#nav a[href^="#"]')].map((a) => a.getAttribute('href').slice(1)));
    for (const r of routes) {
      await page.evaluate((h) => { location.hash = h; }, r); await wait(1800);
      visited.push(`${login}:${r}`);
      // fülek (oldalszintű és admin) egy szinten
      const tabs = await page.$$eval('.tabs [data-a], .tab[data-a]', (els) => els.map((e, i) => i));
      for (const i of tabs.slice(0, 40)) {
        const el = (await page.$$('.tabs [data-a], .tab[data-a]'))[i]; if (!el) continue;
        await el.click().catch(() => null); await wait(1300);
        visited.push(`${login}:${r}#tab${i}`);
        // részletező gomb/sor (első néhány), majd a modális ablak bezárása
        for (const sel of ['[data-a$="Bld"]', 'tr[data-a]', '[data-a*="Open"]', '[data-a*="Detail"]', '[data-a*="View"]']) {
          const d = await page.$(sel); if (d) { await d.click().catch(() => null); await wait(900); await page.evaluate(() => { const x = document.querySelector('#ov [data-a="close"]'); if (x) x.click(); }); }
        }
      }
      const hits = await page.evaluate(() => (window.__xss || []).splice(0));
      for (const h of hits) (found[h] = found[h] || []).push(`${login}:${r}`);
    }
    errors.push(...page._errors.filter((e) => !/favicon|ERR_|40[13]|404|x:1|net::/.test(e)).slice(0, 20));
    await page.context().close();
  }
  await b.close();
  const res = { visited: visited.length, executed: found, jsErrors: errors.slice(0, 30) };
  fs.writeFileSync(`${L.OUT}/xss-result.json`, JSON.stringify(res, null, 1));
  console.log(`Bejárt nézet: ${visited.length} · lefutott payload: ${Object.keys(found).length}`);
  for (const [k, v] of Object.entries(found)) console.log(`  LEFUTOTT ${k} ← ${[...new Set(v)].slice(0, 4).join(', ')}`);
  process.exit(Object.keys(found).length ? 1 : 0);
})();
