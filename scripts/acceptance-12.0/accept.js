// NEMESIS CORE 12.0 – böngészős elfogadás (csak dev): „Magyar világ” oldal tényleges grafikákkal + Owner „Világszerkesztő”.
// A képernyőképek WEBES felületről készülnek – NEM játékbeli képernyőképek.
const L = require('../acceptance-5.0/lib'); const fs = require('fs');
const wait = ms => new Promise(r => setTimeout(r, ms));
const txt = p => p.evaluate(() => (document.querySelector('#pg') || document.body).innerText);
(async () => {
  const b = await L.launch(); let ok = true;
  try {
    const A = await L.user(b, 'vevo1', 'Jelszo12345');
    await A.evaluate(() => { location.hash = '#magyarvilag'; }); await wait(2500);
    const imgs = async () => { for (let y = 0; y < 30; y++) { await A.evaluate(() => window.scrollBy(0, 900)); await wait(120); } await wait(900); await A.evaluate(() => window.scrollTo(0, 0));
      return A.evaluate(() => [...document.querySelectorAll('img[src^="/api/world/files"]')].filter(i => i.complete && i.naturalWidth > 0).length); };
    L.step(1, 'Magyar világ: épületkatalógus feliratokkal', (await txt(A)).includes('Magyar világ') && (await imgs()) >= 40, `${await imgs()} betöltött kép`); await L.shot(A, '01_epuletek');
    for (const [k, n, s, min] of [['uzlet', 2, 'Munkanév', 80], ['intezmeny', 3, 'Kapcsolódó NEMESIS-szolgáltatás', 80], ['kozlekedes', 4, 'Utcanév- és házszámtáblák', 45], ['reklam', 5, 'Reklámfelületek', 0], ['hely', 6, 'találat', 0]]) {
      await A.click(`[data-a="wvTab"][data-k="${k}"]`); await wait(2200);
      L.step(n, `Fül: ${k}`, (await txt(A)).includes(s) && (await imgs()) >= min, `${await imgs()} kép`); await L.shot(A, `0${n}_${k}`);
    }
    await A.click('[data-a="wvTab"][data-k="epulet"]'); await wait(1500);
    await A.click('[data-a="wvBld"]'); await wait(1500);
    L.step(7, 'Épület-adatlap: bejáratok, szolgáltatások, platformállapot', /Bejáratok[\s\S]*Szolgáltatások/i.test(await A.evaluate(() => document.body.innerText)), null); await L.shot(A, '07_epulet_adatlap');
    const O = await L.user(b, 'owner', 'Tulajdonos2026', { adminOnly: true });
    await O.evaluate(() => { location.hash = '#admin'; }); await wait(1500);
    const t = await O.$('[data-a="admTab"][data-k="vilag"]'); if (t) { await t.click(); await wait(4000); }
    const ot = await txt(O);
    L.step(8, 'Owner Világszerkesztő: térkép + rétegek + figyelmeztetés a fizikai világról', ot.includes('Rétegek') && ot.includes('nem módosítja automatikusan'), null); await L.shot(O, '08_vilagszerkeszto');
    const pin = await O.evaluate(() => !!document.querySelector('iframe'));
    L.step(9, 'A meglévő térkép betöltve', pin, null);
    for (const [k, n, s] of [['ver', 10, 'Visszaállítás'], ['io', 11, 'Exportálás'], ['ads', 12, 'Kampány'], ['arculat', 13, 'Kérelem'], ['naplo', 14, 'Művelet']]) {
      await O.click(`[data-a="weSub"][data-k="${k}"]`); await wait(1800); L.step(n, `Owner al-fül: ${k}`, (await txt(O)).toLowerCase().includes(s.toLowerCase()), null); await L.shot(O, `${n}_${k}`);
    }
    const errs = [...A._errors, ...O._errors].filter(e => !/favicon|ERR_|401|404/.test(e));
    L.step(15, 'Nincs JavaScript-hiba', errs.length === 0, errs.slice(0, 3).join(' | '));
  } catch (e) { ok = false; console.error(e); }
  await b.close(); fs.writeFileSync(`${L.OUT}/results.json`, JSON.stringify(L.results, null, 2));
  process.exit(ok && L.results.every(r => r.ok !== false) ? 0 : 1);
})();
