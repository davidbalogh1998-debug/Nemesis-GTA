#!/usr/bin/env node
/**
 * NEMESIS – a FiveM NUI böngészős ELŐNÉZETE (Playwright, Chromium). NEM játékbeli képernyőkép: a NUI HTML-t egy sima
 * böngészőben rendereli, a GTA V helyett szürke háttérrel. Minden képre piros felirat kerül, hogy ez előnézet.
 * Az egyenleg és az életjelek a FiveM-tesztadatbázisból jönnek (DATA_JSON), a többi elem (értesítés, tippek) mintaadat.
 *   DATA_JSON=/tmp/nui-data.json OUT_DIR=docs/screens95 node scripts/fivem/nui-preview.js
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const HTML = path.join(__dirname, '../../fivem/resources/[nemesis]/nemesis-hud/html/');
const OUT = path.resolve(process.env.OUT_DIR || path.join(__dirname, '../../docs/screens95'));
const D = JSON.parse(fs.readFileSync(process.env.DATA_JSON || '/tmp/nui-data.json', 'utf8'));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const pg = await b.newPage({ viewport: { width: 1600, height: 900 } });
  const label = (t) => pg.evaluate((t) => { document.getElementById('nm-preview-label')?.remove(); const d = document.createElement('div'); d.id = 'nm-preview-label'; d.textContent = t; d.style.cssText = 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:99999;background:#ff4d55;color:#fff;font:700 13px Inter,Arial;padding:6px 12px;border-radius:6px'; document.body.appendChild(d); }, t);
  const shot = async (name, t) => { await pg.waitForTimeout(700); await label(t); await pg.screenshot({ path: path.join(OUT, name) }); };
  const send = (m) => pg.evaluate((m) => window.postMessage(m, '*'), m);

  await pg.goto('file://' + HTML + 'loading.html');
  await send({ eventName: 'loadProgress', loadFraction: 0.62 });
  await shot('01-betolto-nui-elonezet.png', 'BÖNGÉSZŐS NUI-ELŐNÉZET – NEM játékbeli képernyőkép');

  await pg.goto('file://' + HTML + 'index.html');
  await pg.evaluate(() => { document.body.style.background = 'linear-gradient(135deg,#2b3a4a,#5d6b5a 40%,#8a7a5c)'; });
  await send({ type: 'hud', state: { money: { cash: D.cash, bank: D.bank }, vitals: { vitals: D.vitals || {} } } });
  await send({ type: 'who', text: 'Teszt Bence · NB-10000' });
  await send({ type: 'speedo', show: true, kmh: 87, fuel: 64, plate: 'VTET-253' });
  await send({ type: 'notify', kind: 'success', text: 'Tankolás: 26.0 l · 16120 NFt · szint 100%' });
  await send({ type: 'notify', kind: 'info', text: 'Feladat: FEL-000012 · cél: Szent Lukács Kórház' });
  await send({ type: 'prompt', text: 'Tankolás – Benzinkút – Rákóczi út' });
  await shot('02-hud-nui-elonezet.png', 'BÖNGÉSZŐS NUI-ELŐNÉZET – egyenleg és életjel a FiveM-tesztadatbázisból (NB-10000); a háttér szürke kitöltés');

  await send({ type: 'chars', list: [{ id: 'NB-10000', name: 'Teszt Bence', hasPosition: true }], account: 'teszt1' });
  await shot('03-karaktervalaszto-nui-elonezet.png', 'BÖNGÉSZŐS NUI-ELŐNÉZET – karakterválasztó');
  await send({ type: 'chars:hide' });

  await send({ type: 'menu', id: 1, title: 'Nagy ABC – Kossuth utca', items: D.shop || [] });
  await send({ type: 'phone', open: true });
  await shot('04-bolt-telefon-nui-elonezet.png', 'BÖNGÉSZŐS NUI-ELŐNÉZET – bolt (valódi tárgykatalógus) és telefon');

  await send({ type: 'close' });
  await send({ type: 'puzzle', id: 2, length: 4, minWaitMs: 14000 });
  await send({ type: 'puzzle:feedback', guess: [0, 0, 0, 0], exact: 1, near: 0, attemptsLeft: 5 });
  await send({ type: 'puzzle:feedback', guess: [1, 2, 0, 3], exact: 2, near: 1, attemptsLeft: 4 });
  await shot('05-kodfejto-nui-elonezet.png', 'BÖNGÉSZŐS NUI-ELŐNÉZET – fiktív kódfejtő (mintatippek)');
  await b.close();
  console.log('Mentve:', OUT);
})().catch((e) => { console.error(e); process.exit(1); });
