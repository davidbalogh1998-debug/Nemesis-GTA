// NEMESIS CORE 13.0 – Player Experience 1.0 böngészős NUI-előnézet elfogadása (csak dev). NEM valódi játékteszt:
// a felület a valódi NEMESIS API-adatokat használja, a játékállapot (sebesség, hely, idő, életerő) SZIMULÁLT. A képernyőképek böngészős előnézetből készülnek.
const L = require('../acceptance-5.0/lib'); const fs = require('fs');
const BASE = (process.env.BASE || 'http://localhost:8080/').replace(/\/$/, '');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const LOGIN = process.env.NUI_LOGIN || 'vevo1', PASS = process.env.NUI_PASS || 'Jelszo12345';
(async () => {
  const b = await L.launch(); let ok = true; const perf = {};
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } });
  const P = await ctx.newPage(); P._errors = []; P._net = [];
  // JavaScript-hiba: kivétel vagy console.error – a böngésző hálózati naplója (4xx: a szerver várt elutasítása) külön kerül ellenőrzésre
  P.on('pageerror', (e) => P._errors.push(String(e)));
  P.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) P._errors.push('console: ' + m.text()); });
  P.on('response', (r) => { if (r.status() >= 500) P._net.push(`${r.status()} ${r.url()}`); });
  const vis = (sel) => P.evaluate((s) => { const e = document.querySelector(s); return !!e && !e.classList.contains('hidden') && e.getBoundingClientRect().width > 0; }, sel);
  const focus = () => P.evaluate(() => (window.__nuiFocus || { on: false }).on);
  const text = (sel) => P.evaluate((s) => (document.querySelector(s) || {}).innerText || '', sel);
  try {
    // 1. betöltőképernyő
    const LP = await ctx.newPage(); await LP.goto(`${BASE}/nui/loading.html`); await wait(4500);
    const lt = await LP.evaluate(() => document.body.innerText);
    L.step(1, 'Betöltőképernyő: logó, valódi API-állapot, motorverzió, folyamatjelző 100%, szabályok', /rendben/.test(lt) && /Motor: 12\.1|Motor: 13\.0/.test(lt) && /100%/.test(lt) && /IC és OOC/.test(lt), lt.split('\n').slice(0, 6).join(' | '));
    await L.shot(LP, '01_betolto'); await LP.close();
    // 2. bejelentkezés (előnézet) → karakterválasztó a valódi karakterekkel
    await P.goto(`${BASE}/nui/`); await P.waitForSelector('#modal input[name="login"]', { timeout: 15000 });
    await P.fill('#modal input[name="login"]', LOGIN); await P.fill('#modal input[name="password"]', PASS); await P.click('#modal [data-v="ok"]');
    await P.waitForSelector('#chars .ch', { timeout: 15000 }); await wait(800);
    const nChars = await P.evaluate(() => document.querySelectorAll('#chars .ch').length);
    L.step(2, 'Karakterválasztó: meglévő karakterek a CORE-ból, adatlap, előnézet- és indítás gomb', nChars >= 1 && (await vis('#cplay')) && (await focus()), `${nChars} karakter`);
    await L.shot(P, '02_karaktervalaszto');
    // 3. új karakter űrlap (érvényesítés a szerveren – üres űrlap elutasítva, nem jön létre karakter)
    if (await P.$('#cnew')) { await P.click('#cnew'); await wait(300); await P.click('#modal [data-v="ok"]'); await wait(1200);
      L.step(3, 'Új karakter: üres űrlapot a szerver elutasítja, karakter nem jön létre', (await P.evaluate(() => document.querySelectorAll('#chars .ch').length)) === nChars, null); }
    else L.step(3, 'Új karakter: a karakterkeret betelt – gomb rejtve', true, 'maxCharacters elérve');
    // 4. spawn → HUD valódi egyenleggel
    await P.click('#cplay'); await wait(3500);
    const hud = await text('#hud');
    L.step(4, 'Spawn után HUD: készpénz és bank NFt-ben (valódi API), életállapot, helynév, idő; fókusz visszaadva', /NFt/.test(hud) && !(await vis('#chars')) && !(await focus()), hud.replace(/\s+/g, ' ').slice(0, 140));
    await L.shot(P, '04_hud');
    // 5. minden olvasási felületi művelet (paraméter nélküliek) a valódi API ellen
    const smoke = await P.evaluate(async () => {
      const ops = window.__preview.ops.filter((o) => o.method === 'GET' && !o.path.includes(':x') && !['char.list', 'me'].includes(o.op));
      const out = { ok: [], rejected: [], server: [] };
      for (const o of ops) { const t0 = performance.now(); const r = await window.Preview.cb('ui', { op: o.op, query: o.op === 'admin.users' ? { limit: 5 } : undefined }); const ms = performance.now() - t0;
        if (r.status === 'OK') out.ok.push([o.op, Math.round(ms)]); else if (/^(INTERNAL|5\d\d|UI_ERROR|ERROR)\b/.test(r.error || '')) out.server.push([o.op, r.error]); else out.rejected.push([o.op, String(r.error).slice(0, 60)]); }
      return out;
    });
    fs.writeFileSync(`${L.OUT}/ui_ops_smoke.json`, JSON.stringify(smoke, null, 1));
    L.step(5, 'Olvasási felületi műveletek a valódi API ellen: nincs szerverhiba (jogosultsági elutasítás megengedett)', smoke.server.length === 0 && smoke.ok.length >= 30, `OK ${smoke.ok.length}, elutasítva ${smoke.rejected.length} (${smoke.rejected.map((x) => x[0]).join(', ')}), szerverhiba ${smoke.server.length}${smoke.server.length ? ': ' + JSON.stringify(smoke.server.slice(0, 3)) : ''}`);
    perf.uiOpMedianMs = smoke.ok.map((x) => x[1]).sort((a, b) => a - b)[Math.floor(smoke.ok.length / 2)];
    // 6. telefon – 17 alkalmazás
    await P.keyboard.press('F1'); await wait(1200);
    const apps = await P.evaluate(() => [...document.querySelectorAll('#phone [data-app]')].map((x) => x.dataset.app));
    L.step(6, 'Telefon (F1): kezdőképernyő 17 alkalmazással, fókusz a telefonon', (await vis('#phone')) && apps.length === 17 && (await focus()), apps.join(','));
    await L.shot(P, '06_telefon');
    const appRes = [];
    for (const a of apps) {
      const e0 = P._errors.length; const t0 = Date.now();
      await P.evaluate((k) => Phone.go(k), a); await wait(1100);
      const t = (await text('#phone')).replace(/\s+/g, ' ');
      appRes.push({ app: a, ms: Date.now() - t0, jsErr: P._errors.length - e0, sample: t.slice(0, 90) });
      if (['uzenetek', 'bank', 'segelyhivo', 'jarmuveim', 'beallitasok'].includes(a)) await L.shot(P, `06_app_${a}`);
      await P.evaluate(() => Phone.home()); await wait(200);
    }
    fs.writeFileSync(`${L.OUT}/phone_apps.json`, JSON.stringify(appRes, null, 1));
    L.step(7, 'Telefon: mind a 17 alkalmazás megnyílik JavaScript-hiba nélkül (valódi adat vagy üres állapot)', appRes.every((x) => x.jsErr === 0), appRes.filter((x) => x.jsErr).map((x) => x.app).join(',') || 'mind rendben');
    const nms = await P.evaluate(async () => { const r = await window.Preview.cb('ui', { op: 'phone.home' }); return JSON.stringify(r.result || {}); });
    L.step(8, 'Telefon: csak virtuális NMS-hívószám, valódi (+36) szám és OOC-adat (e-mail) nincs a válaszban', !/\+36|@[a-z0-9-]+\.[a-z]{2,}/i.test(nms), (nms.match(/NMS-\d{3}-\d{4}/) || ['nincs SIM / szám'])[0]);
    await P.keyboard.press('Escape'); await wait(400);
    L.step(9, 'Escape: telefon bezárva, a játék vezérlése (NUI-fókusz) visszaállt', !(await vis('#phone')) && !(await focus()), null);
    // 7. táska
    await P.keyboard.press('i'); await wait(1500);
    L.step(10, 'Táska (I): tárgylista, tárolók, gyorssáv; fókusz a táskán', (await vis('#inv')) && (await focus()), (await text('#inv')).replace(/\s+/g, ' ').slice(0, 100));
    await L.shot(P, '10_taska');
    await P.keyboard.press('Escape'); await wait(300);
    L.step(11, 'Táska bezárása után fókusz visszaállt', !(await vis('#inv')) && !(await focus()), null);
    // 8. interakció (E) – pozícióhoz kötött művelet az előnézetben nem fut
    await P.keyboard.press('e'); await wait(700);
    const ix = await text('#interact');
    L.step(12, 'Interakciós menü (E): bankautomata pont műveletei megjelennek', (await vis('#interact')) && ix.length > 10, ix.replace(/\s+/g, ' ').slice(0, 100));
    await L.shot(P, '12_interakcio');
    const posOnly = await P.evaluate(async () => (await window.Preview.cb('ui.adapter', { action: 'bank.withdraw', data: { amount: '100' } })).error || '');
    L.step(13, 'Pozícióhoz kötött művelet az előnézetben elutasítva (CSAK_JATEKBAN) – pénz nem mozdul', /^CSAK_JATEKBAN/.test(posOnly), posOnly.slice(0, 80));
    await P.keyboard.press('Escape'); await wait(300);
    // 9. szakmai felületek
    await P.keyboard.press('F6'); await wait(700);
    const pids = await P.evaluate(() => [...document.querySelectorAll('#panel [data-p]')].map((x) => x.dataset.p));
    L.step(14, 'Szakmai felületek menü (F6): 15 felület játékosnak (admin rejtve)', pids.length === 15 && !pids.includes('admin'), pids.join(','));
    await L.shot(P, '14_panelek');
    const pr = [];
    for (const id of pids) {
      const e0 = P._errors.length; await P.evaluate((k) => Panels.open(k), id); await wait(1300);
      const body = (await text('#pbody')).replace(/\s+/g, ' ');
      pr.push({ id, jsErr: P._errors.length - e0, renderMs: Math.round(await P.evaluate(() => window.__panelRenderMs || 0)), sample: body.slice(0, 90) });
      if (['mdt', 'munka', 'ingatlan', 'atm', 'autohaz'].includes(id)) await L.shot(P, `15_panel_${id}`);
    }
    fs.writeFileSync(`${L.OUT}/panels.json`, JSON.stringify(pr, null, 1));
    L.step(15, 'Mind a 15 szakmai felület megnyílik JS-hiba nélkül; jogosultság nélkül „nincs jogosultság” üzenet', pr.every((x) => x.jsErr === 0 && x.sample.length > 0), pr.filter((x) => /jogosults/i.test(x.sample)).map((x) => x.id).join(',') + ' – jogosultság nélkül');
    perf.panelRenderMaxMs = Math.max(...pr.map((x) => x.renderMs));
    await P.keyboard.press('Escape'); await wait(300);
    // 10. HUD-szerkesztő
    await P.keyboard.press('F7'); await wait(500);
    L.step(16, 'HUD-szerkesztő (F7): méret, átlátszóság, elemek, előbeállítások', (await vis('#hudedit')) && /tlátsz/i.test(await text('#hudedit')), null);
    await L.shot(P, '16_hud_szerkeszto');
    await P.keyboard.press('Escape'); await wait(300);
    // 11. jármű-műszerfal (szimulált játékállapot)
    await P.click('#simbar [data-veh]'); await P.evaluate(() => { const s = document.querySelector('#kmh'); s.value = '96'; s.dispatchEvent(new Event('input')); }); await wait(1600);
    const veh = await text('#veh');
    L.step(17, 'Jármű-műszerfal: sebesség, fokozat, fordulatszám, üzemanyag, öv (szimulált adat)', (await vis('#veh')) && /96/.test(veh), veh.replace(/\s+/g, ' ').slice(0, 100));
    await L.shot(P, '17_jarmu');
    await P.click('#simbar [data-veh]'); await wait(1200);
    // 12. rossz kapcsolat → helyreállás
    await P.click('#simbar [data-off]'); await wait(600);
    const connShown = await vis('#conn');
    await P.keyboard.press('F1'); await wait(800);
    const offErr = await P.evaluate(async () => { try { await api.ui('hud.money'); return 'nincs hiba'; } catch (e) { return e.code || e.message; } });
    await P.keyboard.press('Escape'); await wait(300);
    await P.click('#crec'); await wait(1200);
    const connAfter = await vis('#conn');
    L.step(18, 'Megszakadt kapcsolat: figyelmeztetés, a kérések hibát adnak (nincs hamis siker); újracsatlakozás után helyreáll', connShown && offErr === 'NO_RESPONSE' && !connAfter, `figyelmeztetés: ${connShown}, hiba: ${offErr}, utána látható: ${connAfter}`);
    // 13. felbontások
    const res = [];
    for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080], [2560, 1440], [3840, 2160]]) {
      await P.setViewportSize({ width: w, height: h }); await wait(400);
      await P.keyboard.press('F1'); await wait(700);
      const fit = await P.evaluate(() => { const ok = (s) => { const e = document.querySelector(s); if (!e || e.classList.contains('hidden')) return true; const r = e.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; }; return ok('#phone .ph, #phone > div') && ok('#hud'); });
      await L.shot(P, `19_felbontas_${w}x${h}`); await P.keyboard.press('Escape'); await wait(300);
      res.push(`${w}×${h}:${fit ? 'OK' : 'KILÓG'}`);
    }
    L.step(19, 'Felbontások 1280×720 … 3840×2160: a telefon és a HUD a képernyőn belül', res.every((x) => x.endsWith('OK')), res.join(' '));
    await P.setViewportSize({ width: 1920, height: 1080 });
    // 14. teljesítmény
    perf.hudRenderMs = await P.evaluate(() => { const t0 = performance.now(); for (let i = 0; i < 200; i++) Hud.render(); return (performance.now() - t0) / 200; });
    perf.phoneOpenMs = await P.evaluate(async () => { const t0 = performance.now(); Phone.open(); await new Promise((r) => requestAnimationFrame(() => r())); const v = performance.now() - t0; UI.close('phone'); return v; });
    perf.domNodes = await P.evaluate(() => document.getElementsByTagName('*').length);
    perf.jsHeapMB = await P.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
    L.step(20, 'Felület-teljesítmény (böngésző, tájékoztató): HUD-renderelés < 4 ms, panel < 1500 ms', perf.hudRenderMs < 4 && perf.panelRenderMaxMs < 1500, JSON.stringify(perf));
    L.step(21, 'Bezárás után nincs beragadt fókusz', !(await focus()), null);
    const errs = P._errors.filter((e) => !/favicon|401|403|404|409|429/.test(e));
    L.step(22, 'Nincs JavaScript-hiba és nincs 5xx szerverválasz', errs.length === 0 && P._net.length === 0, [...errs, ...P._net].slice(0, 3).join(' | '));
    L.step(23, 'Valódi GTA V FiveM-kliens', null, 'NEM ELLENŐRIZVE – ez böngészős előnézet; ld. docs/FIVEM_ELFOGADASI_UTMUTATO_13.0.md');
  } catch (e) { ok = false; console.error(e); await L.shot(P, 'hiba').catch(() => null); }
  await b.close(); fs.writeFileSync(`${L.OUT}/results.json`, JSON.stringify({ note: 'Böngészős NUI-előnézet – NEM valódi játékteszt.', perf, results: L.results }, null, 2));
  process.exit(ok && L.results.every((r) => r.ok !== false) ? 0 : 1);
})();
