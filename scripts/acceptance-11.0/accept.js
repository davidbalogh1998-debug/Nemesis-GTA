// NEMESIS CORE 11.0 – böngészős elfogadás (csak dev): magyar katalógus tényleges grafikákkal + Owner „Magyarosítás”.
// A képernyőképek WEBES felületről készülnek – NEM játékbeli képernyőképek.
const L = require('../acceptance-5.0/lib'); const fs = require('fs');
const wait = ms => new Promise(r => setTimeout(r, ms));
const txt = p => p.evaluate(() => (document.querySelector('#pg') || document.body).innerText);
(async () => {
  const b = await L.launch(); let ok = true;
  try {
    const A = await L.user(b, 'vevo1', 'Jelszo12345');
    await A.evaluate(() => { location.hash = '#hukatalogus'; }); await wait(2500);
    const imgs = async () => { for (let y = 0; y < 30; y++) { await A.evaluate(() => window.scrollBy(0, 900)); await wait(120); } await wait(800); await A.evaluate(() => window.scrollTo(0, 0));
      return A.evaluate(() => [...document.querySelectorAll('img[src^="/api/hu/files"]')].filter(i => i.complete && i.naturalWidth > 0).length); };
    L.step(1, 'Magyar katalógus: civil járművek márkalogóval', (await txt(A)).includes('Magyar járműkatalógus') && (await imgs()) >= 30, `${await imgs()} betöltött kép`); await L.shot(A, '01_civil');
    for (const [k, n, s, min] of [['marka', 2, 'Kereskedői megjelenés', 8], ['szolgalati', 3, 'Egységazonosító', 20], ['rendszam', 4, 'Játékbeli szöveg', 10], ['ruha', 5, 'Jogosultság', 15]]) {
      await A.click(`[data-a="huTab"][data-k="${k}"]`); await wait(2200);
      L.step(n, `Fül: ${k}`, (await txt(A)).includes(s) && (await imgs()) >= min, `${await imgs()} kép`); await L.shot(A, `0${n}_${k}`);
    }
    const O = await L.user(b, 'owner', 'Tulajdonos2026', { adminOnly: true });
    await O.evaluate(() => { location.hash = '#admin'; }); await wait(1500);
    const t = await O.$('[data-a="admTab"][data-k="magyar"]'); if (t) { await t.click(); await wait(3000); }
    L.step(6, 'Owner Magyarosítás: eszköznyilvántartás', (await txt(O)).includes('Eszköznyilvántartás'), null); await L.shot(O, '06_owner_eszkozok');
    for (const [k, n] of [['marka', 7], ['modell', 8], ['ruha', 9], ['hiba', 10]]) { await O.click(`[data-a="huAdmSub"][data-k="${k}"]`); await wait(1200); L.step(n, `Owner al-fül: ${k}`, true, null); await L.shot(O, `${String(n).padStart(2, '0')}_owner_${k}`); }
    const errs = [...A._errors, ...O._errors].filter(e => !/favicon|ERR_|401|404/.test(e));
    L.step(11, 'Nincs JavaScript-hiba', errs.length === 0, errs.slice(0, 3).join(' | '));
  } catch (e) { ok = false; console.error(e); }
  await b.close(); fs.writeFileSync(`${L.OUT}/results.json`, JSON.stringify(L.results, null, 2));
  process.exit(ok && L.results.every(r => r.ok !== false) ? 0 : 1);
})();
