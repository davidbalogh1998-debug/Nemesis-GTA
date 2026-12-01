// NEMESIS CORE 10.0 – AUTOMOTIVE böngészős elfogadási teszt (csak dev!). A fizikai eseményeket (tankolás, km, sérülés)
// a Mock Game Adapter küldi a teszt-fiókra – EZ NEM VALÓDI JÁTÉKBELI TESZT.
// Futtatás: sh reset.sh && PLAYWRIGHT=... CHROME=/usr/bin/google-chrome OUT=... node accept.js
const L = require('../acceptance-5.0/lib');
const fs = require('fs');
const { createHash, createHmac, randomUUID } = require('crypto');
const BASE = process.env.BASE || 'http://localhost:8080/';
const wait = ms => new Promise(r => setTimeout(r, ms));
async function raw(path, opt = {}) { const r = await fetch(BASE + 'api' + path, { method: opt.method || 'GET', headers: { 'content-type': 'application/json', ...(opt.token ? { authorization: 'Bearer ' + opt.token } : {}), ...(opt.headers || {}) }, body: opt.body ? JSON.stringify(opt.body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(`${r.status} ${JSON.stringify(j)}`); e.body = j; throw e; } return j; }
const login = async (u, p) => (await raw('/auth/login', { method: 'POST', body: { login: u, password: p }, headers: { 'x-nemesis-client': 'native' } })).accessToken;
let BK = '', BS = '';
async function bridge(type, payload) {
  const raw0 = JSON.stringify({ eventId: `acc100-${randomUUID()}`, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(BS).digest('hex')).update(`${ts}.${raw0}`).digest('hex');
  const r = await fetch(BASE + 'api/bridge/v1/events', { method: 'POST', headers: { 'content-type': 'application/json', 'x-bridge-key': BK, 'x-bridge-timestamp': ts, 'x-bridge-signature': sig }, body: raw0 });
  return r.json();
}
const tab = async (p, k) => { await p.click(`[data-a="auTab"][data-k="${k}"]`); await wait(1400); };
const txt = p => p.evaluate(() => document.querySelector('#pg') ? document.querySelector('#pg').innerText : document.body.innerText);

(async () => {
  const b = await L.launch(); let ok = true;
  try {
    const OT = await login('owner', 'Tulajdonos2026');
    const cl = await raw('/owner/economy/bridge/clients', { method: 'POST', token: OT, body: { name: 'CORE 10.0 elfogadás (mock)', mode: 'MOCK', reason: 'CORE 10.0 böngészős elfogadás' } }); BK = cl.keyId; BS = cl.secret;
    const A = await L.user(b, 'vevo1', 'Jelszo12345');
    await A.evaluate(() => { location.hash = '#auto'; }); await wait(2000);
    L.step(1, 'Autóközpont menüpont és Járműveim fül', (await txt(A)).includes('Autóközpont'), null); await L.shot(A, '01_jarmuveim');
    await tab(A, 'keres'); L.step(2, 'Kereskedés – 13 kategória szűrő, fiktív márkák', (await A.$$('[data-a="auCat"]')).length === 14, null); await L.shot(A, '02_kereskedes');
    await A.click('[data-a="auBuy"][data-k="PANNON_START"]'); await A.waitForSelector('#ov.open'); await L.shot(A, '03_vasarlas_modal');
    await A.click('#ov .mf .btn.gold'); await wait(2500);
    const cid = 'NB-10604';
    const mine = await L.api(A, '/auto/vehicles?characterId=' + cid);
    const v = mine.items.find(x => x.model.code === 'PANNON_START');
    L.step(3, 'Új autó vásárlása a webes modálból (főkönyv, mesterkulcs)', !!v, v ? v.plate : 'nincs jármű');
    // adapter-események (Mock, teszt-fiók): tankolás, 120 km vezetés fékkopással és koccanással
    const f = await bridge('VEHICLE_REFUEL', { characterId: cid, vehicleId: v.id, station: 'ALLAMI_KUT_RAKOCZI', qty: 15, eventRef: `acc-f-${randomUUID()}` });
    const t = await bridge('VEHICLE_TELEMETRY', { characterId: cid, vehicleId: v.id, odometerKm: v.odometerKm + 120, eventRef: `acc-t-${randomUUID()}`, damage: { brakes: 30, body: 8 }, accident: { severity: 1 } });
    L.step(4, 'Adapter: tankolás + telemetria elfogadva', f.status === 'ACCEPTED' && t.status === 'ACCEPTED', `${f.status}/${t.status}`);
    await A.click('[data-a="auRefresh"]'); await wait(800); await tab(A, 'jarmu'); await wait(800);
    await A.click(`[data-a="auSel"][data-k="${v.id}"]`); await wait(2000);
    const st = await txt(A); L.step(5, 'Állapot és szervizkönyv: kopás, km, baleset látszik', st.includes('Alkotóelemek') && st.includes('Balesettörténet'), null); await L.shot(A, '04_allapot');
    for (const [k, n, s] of [['hasznalt', 6, 'Használtautó'], ['finansz', 7, 'Szerződéseim'], ['bizt', 8, 'Biztosítás'], ['szerviz', 9, 'Szervizfoglalás'], ['alkatresz', 10, 'Alkatrészkatalógus'], ['garazs', 11, 'Parkolási zónák'], ['stat', 12, 'Járműállomány']]) {
      await tab(A, k); L.step(n, `Fül: ${s}`, (await txt(A)).includes(s), null); await L.shot(A, `${String(n).padStart(2, '0')}_${k}`);
    }
    await A.evaluate(() => { location.hash = '#telefon'; }); await wait(1500);
    const ap = await A.waitForSelector('[data-a="l6Tab"][data-k="appok"]', { timeout: 10000 }).catch(() => null);
    if (ap) { await ap.click(); await wait(1500); } else L.step(13, 'Telefon: autós appok', null, 'a karakternek nincs telefonja / nem töltött be');
    L.step(13, 'Telefon: autós appok', (await txt(A)).includes('Autós appok'), null); await L.shot(A, '13_telefon_appok');
    const O = await L.user(b, 'owner', 'Tulajdonos2026', { adminOnly: true });
    await O.evaluate(() => { location.hash = '#admin'; }); await wait(1500);
    const ot = await O.$('[data-a="admTab"][data-k="autok"]'); if (ot) { await ot.click(); await wait(2500); }
    L.step(14, 'Tulajdonosi „Autók” fül: katalógus, szerkesztés indoklással', (await txt(O)).includes('Járműkatalógus'), null); await L.shot(O, '14_owner_autok');
    const errs = [...A._errors, ...O._errors].filter(e => !/favicon|ERR_|401|404/.test(e));
    L.step(15, 'Nincs JavaScript-hiba', errs.length === 0, errs.slice(0, 3).join(' | '));
  } catch (e) { ok = false; console.error(e); }
  await b.close();
  fs.writeFileSync(`${L.OUT}/results.json`, JSON.stringify(L.results, null, 2));
  process.exit(ok && L.results.every(r => r.ok !== false) ? 0 : 1);
})();
