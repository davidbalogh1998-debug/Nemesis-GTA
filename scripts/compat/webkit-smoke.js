// CORE 5.1/6.0/7.0 – böngészőkompatibilitási füstpróba WebKitGTK motorral (a Safari WebKit-motorja; NEM maga a Safari).
// Futtatás: xvfb-run -a node webkit-smoke.js   (WebKitWebDriver + MiniBrowser kell; BASE=http://localhost:8080/)
const { spawn } = require('child_process');
const BASE = process.env.BASE || 'http://localhost:8080/', PORT = 4455;
const MB = process.env.MINIBROWSER || '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser';
const wait = ms => new Promise(r => setTimeout(r, ms));
let SID; const wd = async (m, p, b) => { const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const j = await r.json(); if (j.value && j.value.error) throw new Error(j.value.error + ': ' + j.value.message); return j.value; };
const S = p => `/session/${SID}${p}`;
const js = (script, args = []) => wd('POST', S('/execute/sync'), { script, args });
const results = []; const step = (n, ok, note) => { results.push({ n, ok, note }); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${note ? ' — ' + note : ''}`); };
(async () => {
  const drv = spawn('WebKitWebDriver', [`--port=${PORT}`], { stdio: 'ignore' }); await wait(1500);
  try {
    SID = (await wd('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: MB, args: ['--automation'] } } } })).sessionId;
    const ua = await (async () => { await wd('POST', S('/url'), { url: BASE }); await wait(2500); return js('return navigator.userAgent'); })();
    step('Oldal betöltése', !!(await js("return !!document.querySelector('#lu')")), ua);
    const feat = await js(`return { ws: 'WebSocket' in window, sw: 'serviceWorker' in navigator, push: 'PushManager' in window, notif: 'Notification' in window, crypto: !!(crypto && crypto.randomUUID), idb: 'indexedDB' in window, intl: new Intl.NumberFormat('hu-HU').format(1234567) }`);
    step('Szükséges böngésző-API-k', feat.ws && !!feat.crypto, JSON.stringify(feat));
    await js(`document.querySelector('#lu').value='vevo1'; document.querySelector('#lp').value='Jelszo12345'; document.querySelector('[data-a="liveLogin"]').click();`);
    await wait(3500); if (await js("return !!document.querySelector('[data-a=\"pickChar\"]')")) { await js("document.querySelector('[data-a=\"pickChar\"]').click()"); await wait(3000); }
    step('Bejelentkezés és karakterválasztás', await js("return document.querySelector('#nav') && document.querySelector('#nav').innerText.includes('Életvitel')"), '');
    for (const [h, sel, n] of [['#alvilag', '.panel', 'Alvilág (7.0)'], ['#nyomok', '.panel', 'Bűnügyi nyomok (7.0)'], ['#munka', '.panel', 'Munka és szakmák (9.0)'], ['#cegem', '.panel', 'Cégvezérlő (9.0)'], ['#borton', '.panel', 'Börtönélet (7.1)'], ['#mdt', '.panel', 'Rendőrségi MDT 2.0 (8.0)'], ['#elet', '.panel', 'Életvitel'], ['#egeszseg', '.panel', 'Egészségem'], ['#kepessegek', '.bar', 'Képességek'], ['#oktatas', '[data-a]', 'Oktatás'], ['#otthon', '.panel', 'Otthonom'], ['#ruhatar', '.panel', 'Ruhatár'], ['#kapcsolatok', '.panel', 'IC kapcsolatok'], ['#hirnev', '.stat', 'Hírnév'], ['#telefon', '.panel', 'Telefon'], ['#connect', '#cxDot', 'Connect'], ['#bank', '.panel', 'NFt Bank'], ['#ugyfelkapu', '.panel', 'Ügyfélkapu']]) {
      await js(`location.hash='${h}'`); await wait(1800);
      const ok = await js(`return !!document.querySelector('#view ${sel}') && !document.querySelector('#view').innerText.includes('Betöltés…')`);
      step(`Oldal: ${n}`, ok, '');
    }
    await js(`location.hash='#connect'`); await wait(2500);
    step('Valós idejű kapcsolat (WebSocket)', await js("const d=document.querySelector('#cxDot'); return !!d && d.className.includes('on')"), '');
    // CORE 8.0: rendőr felhasználóval (vevo2) az MDT 2.0 menü és vezérlőpult tényleges megjelenítése
    await js("const x=document.createElement('button'); x.dataset.a='liveLogout'; document.body.appendChild(x); x.click();"); await wait(3000);
    if (!(await js("return !!document.querySelector('#lu')"))) { await js("location.reload()"); await wait(3000); }
    await js(`document.querySelector('#lu').value='vevo2'; document.querySelector('#lp').value='Jelszo12345'; document.querySelector('[data-a="liveLogin"]').click();`);
    await wait(3500); if (await js("return !!document.querySelector('[data-a=\"pickChar\"]')")) { await js("document.querySelector('[data-a=\"pickChar\"]').click()"); await wait(3000); }
    await js(`location.hash='#mdt'`); await wait(3000);
    const nm = await js("return document.querySelectorAll('[data-a=\"poMenu\"]').length");
    step('MDT 2.0 rendőr felhasználóval (17 menüpont)', nm >= 17, `${nm} menüpont`);
    const shot = await wd('GET', S('/screenshot')); require('fs').writeFileSync(__dirname + '/webkit-telefon.png', Buffer.from(shot, 'base64'));
    await wd('DELETE', S(''));
  } catch (e) { console.error('HIBA', e.message); results.push({ n: 'futás', ok: false, note: e.message }); }
  finally { drv.kill(); require('fs').writeFileSync(__dirname + '/webkit-results.json', JSON.stringify({ at: new Date().toISOString(), results }, null, 1)); console.log(`${results.filter(r => r.ok).length}/${results.length} PASS`); process.exit(0); }
})();
