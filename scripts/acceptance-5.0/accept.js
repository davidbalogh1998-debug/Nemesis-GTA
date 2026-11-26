// NEMESIS CORE 5.0 – kétfelhasználós böngészős elfogadási teszt (14. pont)
const L = require('./lib');
const fs = require('fs');
const KEY = JSON.parse(fs.readFileSync(__dirname + '/answers.json', 'utf8'));
const PW = 'Jelszo12345';
const wait = ms => new Promise(r => setTimeout(r, ms));
const hash = (p, h) => p.evaluate(h => { location.hash = h; }, h);
const txt = (p, sel) => p.$eval(sel, e => e.innerText).catch(() => '');
async function until(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) {} await wait(250); } return false; }
async function modalSubmit(p, fields) { for (const [k, v] of Object.entries(fields)) { const el = await p.$(`#ov [name="${k}"]`); const tag = await el.evaluate(e => e.tagName); if (tag === 'SELECT') await el.selectOption(v); else await el.fill(v); } await p.click('#ov [data-mb="1"]'); }

(async () => {
  const b = await L.launch();
  let A, B, O, X;
  try {
    // 1. bejelentkezés
    A = await L.user(b, 'vevo1', PW); B = await L.user(b, 'vevo2', PW);
    await hash(A, '#connect'); await hash(B, '#connect');
    const live = await until(async () => (await A.$('#cxDot.on, .cx-dot.on, #cxDot[data-on="1"]')) || (await A.evaluate(() => document.querySelector('#cxDot') && getComputedStyle(document.querySelector('#cxDot')).backgroundColor)) === 'rgb(54, 196, 112)', 6000);
    const meA = await L.api(A, '/connect/bootstrap'); const meB = await L.api(B, '/connect/bootstrap');
    L.step(1, 'Bejelentkezés két valódi felhasználóval', !!(meA.me && meB.me && meA.me.id !== meB.me.id), `${meA.me.displayName || meA.me.username} / ${meB.me.displayName || meB.me.username}`);
    await L.shot(A, '01_A_connect');

    // 2. barátság
    await hash(A, '#kozosseg?t=baratok'); await A.waitForSelector('[data-a="cxAddFriend"]');
    await L.A(A, 'cxAddFriend'); await modalSubmit(A, { q: 'vevo2' });
    await A.waitForSelector(`#ov [data-a="cxFriend"][data-id="${meB.me.id}"]`); await A.click(`#ov [data-a="cxFriend"][data-id="${meB.me.id}"]`);
    await hash(B, '#kozosseg?t=baratok');
    const gotReq = await until(async () => { await wait(400); return !!(await B.$('[data-a="cxFrResp"][data-k="1"]')); });
    if (gotReq) await L.A(B, 'cxFrResp', '[data-k="1"]');
    const fr = await until(async () => (await L.api(A, '/connect/friends')).friends.some(f => f.id === meB.me.id));
    await L.shot(B, '02_B_friends');
    L.step(2, 'Barátnak jelölik egymást', fr, gotReq ? 'kérelem a UI-n át, elfogadás B oldalán' : 'B nem kapta meg a kérelmet');

    // 3. privát üzenet
    await hash(A, '#connect'); await A.waitForSelector('[data-a="cxNewDm"]'); await L.A(A, 'cxNewDm'); await modalSubmit(A, { s: 'OOC', t: 'vevo2' }); await A.waitForSelector('#cxIn'); await wait(500);
    const dmText = 'Szia Bence, ez egy privát teszt üzenet ' + Date.now();
    await A.fill('#cxIn', dmText); await A.press('#cxIn', 'Enter');
    await hash(B, '#connect');
    const dmB = await until(async () => { const ch = (await L.api(B, '/connect/channels')).channels; const dm = ch.find(c => c.ownerType === 'DIRECT'); if (!dm) return false; await B.click(`[data-a="cxOpen"][data-id="${dm.id}"]`); await wait(600); return (await txt(B, '#cxMsgs')).includes(dmText); }, 10000);
    await L.shot(B, '03_B_dm');
    L.step(3, 'Privát üzenet küldése és fogadása', dmB);

    // 4. nyilvános csatorna, valós idejű
    await A.click('[data-a="cxOpen"][data-id="CH-000002"]'); await B.click('[data-a="cxOpen"][data-id="CH-000002"]');
    await wait(800);
    const pub = 'Jó estét mindenkinek! nyilvános teszt ' + Date.now();
    await A.fill('#cxIn', pub); await A.press('#cxIn', 'Enter');
    const pubOk = await until(async () => (await txt(B, '#cxMsgs')).includes(pub), 6000);
    // válasz + reakció B-től
    const mid = await B.$eval(`#cxMsgs .cx-msg:last-child`, e => e.dataset.mid).catch(() => null);
    if (mid) { await B.hover(`.cx-msg[data-mid="${mid}"]`); await B.click(`[data-a="cxReplyTo"][data-id="${mid}"]`); await B.fill('#cxIn', 'Szia, megkaptam!'); await B.press('#cxIn', 'Enter'); }
    const replyOk = await until(async () => (await txt(A, '#cxMsgs')).includes('Szia, megkaptam!'), 6000);
    await L.shot(A, '04_A_public');
    L.step(4, 'Nyilvános csatornában beszélgetés (valós idejű, újratöltés nélkül)', pubOk && replyOk);

    // 5. képmegosztás
    await A.setInputFiles('#cxFile', __dirname + '/kep.png');
    await until(async () => /kep\.png|KB|kB/.test(await txt(A, '#cxAtt')), 8000); await wait(800);
    await A.fill('#cxIn', 'Itt egy kép'); await A.press('#cxIn', 'Enter');
    const imgOk = await until(async () => B.evaluate(() => [...document.querySelectorAll('#cxMsgs img')].some(i => i.complete && i.naturalWidth === 64)), 10000);
    await L.shot(B, '05_B_image');
    L.step(5, 'Képmegosztás (feltöltés, tartalomellenőrzés, megjelenítés a másik félnél)', imgOk);

    // 6–8. hangszoba
    await hash(A, '#hangszobak'); await A.waitForSelector('[data-a="cxVJoin"]', { timeout: 8000 }).catch(() => null);
    const vAvail = (await L.api(A, '/connect/bootstrap')).voiceAvailable;
    let toast = '';
    const dis = await A.$eval('[data-a="cxVJoin"]', e => e.disabled).catch(() => null); if (dis === false) { await A.click('[data-a="cxVJoin"]'); await wait(1500); } toast = (dis ? 'csatlakozás gomb letiltva; ' : '') + ((await txt(A, '#pg')).match(/[^\n]*(nincs beállítva|nem érhető el|LiveKit)[^\n]*/i) || [''])[0];
    await L.shot(A, '06_A_voice');
    if (!vAvail) {
      L.step(6, 'Belépés hangszobába', null, 'LiveKit nincs telepítve ebben a környezetben → a felület helyesen jelzi: "' + (toast || 'hangszolgáltatás nincs beállítva').trim().slice(0, 80) + '"');
      L.step(7, 'Hangkommunikáció egymással', null, 'médiaút (WebRTC/SFU) nem tesztelhető itt');
      L.step(8, 'Képernyőmegosztás', null, 'médiaút (WebRTC/SFU) nem tesztelhető itt');
    }

    // 9. support ticket
    await hash(A, '#tamogatas'); await A.waitForSelector('#cxTkSub', { timeout: 8000 });
    await A.selectOption('#cxTkCat', 'BUG'); await A.fill('#cxTkSub', 'Nem töltődik be a térkép'); await A.fill('#cxTkBody', 'A Budapest térkép oldalon a jelölők nem jelennek meg Firefoxban.');
    await L.A(A, 'cxTkNew');
    const tk = await until(async () => /t=TK-/.test(await A.evaluate(() => location.hash)), 8000);
    await wait(800); await L.shot(A, '09_A_ticket');
    L.step(9, 'Support ticket létrehozása', tk, await A.evaluate(() => location.hash));

    // 10. whitelist interjú
    O = await L.user(b, 'owner', 'Tulajdonos2026', { adminOnly: true });
    X = await L.user(b, 'jatekos1', PW);
    let ivOk = false, ivNote = '';
    if (await X.$('#wa1')) {
      await X.fill('#wa1', 'Három éve játszom magyar FiveM RP szervereken, főleg rendvédelmi karakterrel.');
      await X.fill('#wa2', 'Kovács Bence, 32 éves taxis Kőbányáról, aki adósságai miatt egyre mélyebbre csúszik a város alvilágában.');
      await X.fill('#wa3', 'A NEMESIS valódi gazdasága és állami rendszerei miatt.');
      await L.A(X, 'wlApply'); await X.waitForSelector('[data-a="wlExam"]', { timeout: 8000 }); await L.A(X, 'wlExam');
      await X.waitForSelector('[data-a="wlSubmit"]');
      const qs = await X.$$eval('.panel:has(input[type=radio])', ps => ps.map(p => ({ q: p.querySelector('b').innerText.replace(/^\d+\.\s*/, ''), o: [...p.querySelectorAll('label')].map(l => l.innerText.trim()) })));
      for (let i = 0; i < qs.length; i++) { const k = KEY.find(x => x.q === qs[i].q); const idx = k ? qs[i].o.indexOf(k.a) : 0; await X.check(`input[name=q${i}][value="${Math.max(0, idx)}"]`); }
      await L.A(X, 'wlSubmit'); await wait(1500);
    }
    // stáb: továbbengedés interjúra + időpontok (UI)
    const apps = await L.api(O, '/whitelist/applications?status=SUBMITTED');
    const meX = (await L.api(X, '/auth/me')).id;
    const app = (apps.items || apps).find(a => a.user_id === meX || (a.user && a.user.id === meX) || a.username === 'jatekos1');
    if (app) await L.api(O, `/whitelist/applications/${app.id}/decide`, { method: 'POST', body: { decision: 'INTERVIEW', note: 'Sikeres vizsga' } });
    await hash(O, '#interju'); await O.waitForSelector('[data-a="cxIvSlots"]', { timeout: 8000 });
    await L.A(O, 'cxIvSlots');
    const start = new Date(Date.now() + 10 * 60e3); const pad = n => String(n).padStart(2, '0');
    await modalSubmit(O, { s: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}T${pad(start.getHours())}:${pad(start.getMinutes())}`, n: '3', d: '20' });
    await wait(1200);
    await L.A(X, 'wlRefresh'); await X.waitForSelector('[data-a="cxIvBook"]', { timeout: 8000 }).catch(() => null);
    if (await X.$('[data-a="cxIvBook"]')) {
      await X.click('[data-a="cxIvBook"]'); await wait(1200);
      if (await X.$('[data-a="cxIvReady"]')) { await L.A(X, 'cxIvReady'); await wait(1000); }
      await L.shot(X, '10_X_interview');
      await L.A(O, 'cxIvRe'); await wait(1500); await L.shot(O, '10_O_board');
      const board = await txt(O, '#pg, main, body');
      const notif = (await L.api(X, '/connect/notifications')).items || [];
      const onotif = (await L.api(O, '/connect/notifications')).items || []; const waiting = /v[aá]r[oó]teremben|v[aá]rakozik|v[aá]r /i.test(board) && onotif.some(n => n.kind === 'INTERVIEW_WAITING');
      ivOk = /jatekos1/i.test(board) && notif.some(n => /interj/i.test(n.title + n.body)) && waiting;
      ivNote = `foglalás + váróterem a UI-n; stáb táblán látszik: ${/jatekos1/i.test(board)}; váróterem jelzés a stábnak: ${waiting}; jelentkezői értesítés: ${notif.filter(n => /interj/i.test(n.title + n.body)).length} db`;
    } else ivNote = 'nincs foglalható időpont a jelentkezőnél: ' + (await txt(X, '#login')).slice(0, 160);
    L.step(10, 'Whitelist interjúra jelentkezés', ivOk, ivNote);

    // 11. frakciócsatorna jogosultság alapján
    await hash(B, '#connect'); await hash(A, '#connect'); await wait(800);
    const sideB = await txt(B, '#cxSide'), sideA = await txt(A, '#cxSide');
    const facB = /korm[aá]nyablak/i.test(sideB), facA = /korm[aá]nyablak/i.test(sideA);
    const chB = (await L.api(B, '/connect/channels')).channels.find(c => c.ownerType === 'INSTITUTION');
    let denied = null;
    if (chB) denied = await L.api(A, `/connect/channels/${chB.id}/messages?limit=5`).then(() => 'ALLOWED').catch(e => String(e.code || e.message));
    await L.shot(B, '11_B_faction');
    L.step(11, 'Frakciócsatorna elérése jogosultság alapján', facB && !facA && denied && denied !== 'ALLOWED', `B látja: ${facB}, A látja: ${facA}, A közvetlen API-hívás: ${denied}`);

    // 12. mobil nézet
    const M = await L.user(b, 'vevo1', PW, { viewport: { width: 390, height: 844 }, mobile: true });
    await hash(M, '#connect'); await wait(1500); await L.shot(M, '12_M_list');
    await M.click('[data-a="cxOpen"][data-id="CH-000002"]'); await wait(1200); await L.shot(M, '12_M_chat');
    await M.fill('#cxIn', 'Mobilról írok'); await M.press('#cxIn', 'Enter');
    const mOk = await until(async () => (await txt(B, '#cxMsgs')).includes('Mobilról írok'), 6000);
    const toolsBefore = await M.$$eval('#cxMsgs .cx-tools', ts => ts.filter(t => getComputedStyle(t).display !== 'none').length);
    await M.tap('#cxMsgs .cx-msg:last-child .cx-body, #cxMsgs .cx-msg:last-child'); await wait(300);
    const toolsAfter = await M.$$eval('#cxMsgs .cx-tools', ts => ts.filter(t => getComputedStyle(t).display !== 'none').length);
    await L.shot(M, '12_M_tap');
    const overflow = await M.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const back = !!(await M.$('[data-a="cxBack"]'));
    L.step(12, 'Mobil nézet használata', mOk && overflow <= 1 && back && toolsBefore === 0 && toolsAfter === 1, `vízszintes túlcsordulás: ${overflow}px, vissza gomb: ${back}, eszköztár érintés előtt/után: ${toolsBefore}/${toolsAfter}`);

    const errs = { A: A._errors, B: B._errors, O: O._errors, X: X._errors, M: M._errors };
    fs.writeFileSync(L.OUT + '/js_errors.json', JSON.stringify(errs, null, 1));
    console.log('JS hibák:', Object.entries(errs).map(([k, v]) => `${k}:${v.length}`).join(' '));
    Object.values(errs).flat().slice(0, 10).forEach(e => console.log('  ', e.slice(0, 200)));
  } catch (e) { console.error('HIBA', e); if (A) await L.shot(A, 'zz_A_fail'); if (B) await L.shot(B, 'zz_B_fail'); }
  fs.writeFileSync(L.OUT + '/results.json', JSON.stringify(L.results, null, 1));
  await b.close();
})();
