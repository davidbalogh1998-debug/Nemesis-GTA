const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const BASE = process.env.BASE || 'http://localhost:8080/';
const OUT = process.env.OUT || require('path').join(__dirname, 'out');
require('fs').mkdirSync(OUT, { recursive: true });
const results = [];
function step(n, name, ok, note) { results.push({ n, name, ok, note }); console.log(`${ok === true ? 'PASS' : ok === false ? 'FAIL' : 'UNVERIFIED'} [${n}] ${name}${note ? ' — ' + note : ''}`); }

async function launch() {
  return chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--no-sandbox'] });
}
async function user(browser, login, pass, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, isMobile: !!opts.mobile, hasTouch: !!opts.mobile, permissions: ['microphone', 'camera', 'notifications'] });
  const page = await ctx.newPage();
  page._errors = [];
  page.on('response', async r => { if (/\/api\/auth\/(login|refresh)/.test(r.url()) && r.status() < 300) { try { const j = await r.json(); if (j.accessToken) page._tok = j.accessToken; } catch (e) {} } });
  page.on('pageerror', e => page._errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') page._errors.push('console: ' + m.text() + ' @ ' + ((m.location()&&m.location().url)||'')); });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#lu', { timeout: 15000 });
  await page.fill('#lu', login); await page.fill('#lp', pass);
  await page.click('[data-a="liveLogin"]');
  if (opts.pickChar !== false) {
    const pick = await page.waitForSelector('[data-a="pickChar"], [data-a="liveAdminOnly"], [data-a="wlApply"], #pg', { timeout: 15000 }).catch(() => null);
    if (await page.$('[data-a="pickChar"]')) await page.click('[data-a="pickChar"]');
    else if (opts.adminOnly && await page.$('[data-a="liveAdminOnly"]')) await page.click('[data-a="liveAdminOnly"]');
  }
  await page.waitForTimeout(1200);
  return page;
}
const A = (page, a, extra = '') => page.click(`[data-a="${a}"]${extra}`);
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const api = async (page, path, opt = {}) => { const r = await fetch(BASE + 'api' + path, { method: opt.method || 'GET', headers: { authorization: 'Bearer ' + page._tok, 'content-type': 'application/json', origin: BASE.replace(/\/$/, '') }, body: opt.body ? JSON.stringify(opt.body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.message || r.status); e.code = (j.error && j.error.code) || j.code || r.status; throw e; } return j; };
module.exports = { launch, user, A, shot, api, step, results, OUT };
