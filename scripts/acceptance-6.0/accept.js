// NEMESIS CORE 6.0 – NEMESIS LIFE böngészős elfogadási teszt (18. pont, 15 lépés)
// Futtatás (csak dev!): sh reset.sh && node accept.js   – a lépések a valódi webes felületen, kattintással történnek.
const L = require('../acceptance-5.0/lib');
const fs = require('fs');
const { createHash, createHmac, randomUUID } = require('crypto');
const { execSync } = require('child_process');
const KEY = JSON.parse(fs.readFileSync(__dirname + '/answers.json', 'utf8'));
const PW = 'Jelszo12345', BASE = process.env.BASE || 'http://localhost:8080/';
const A_ID = 'NB-10604', B_ID = 'NB-10605';
const wait = ms => new Promise(r => setTimeout(r, ms));
const hash = (p, h) => p.evaluate(h => { location.hash = h; }, h);
async function until(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) {} await wait(250); } return false; }
async function modal(p, fields = {}) { await p.waitForSelector('#ov.open'); for (const [k, v] of Object.entries(fields)) { const el = await p.$(`#ov [name="${k}"]`); const tag = await el.evaluate(e => e.tagName); if (tag === 'SELECT') await el.selectOption(String(v)); else if ((await el.getAttribute('type')) === 'checkbox') { if (v) await el.check(); } else await el.fill(String(v)); } await p.click('#ov [data-mb="1"]'); await p.waitForSelector('#ov.open', { state: 'detached', timeout: 10000 }).catch(() => null); await until(async () => !(await p.$('#ov.open')), 8000); }
const click = async (p, sel) => { await p.waitForSelector(sel, { timeout: 10000 }); await p.click(sel); };
const fresh = async (p, h) => { await hash(p, '#fooldal'); await wait(300); await hash(p, h); await wait(900); };
const tab = (p, g, k) => click(p, `[data-a="l6Tab"][data-g="${g}"][data-k="${k}"]`);
async function raw(path, opt = {}) { const r = await fetch(BASE + 'api' + path, { method: opt.method || 'GET', headers: { 'content-type': 'application/json', ...(opt.token ? { authorization: 'Bearer ' + opt.token } : {}), ...(opt.headers || {}) }, body: opt.raw || (opt.body ? JSON.stringify(opt.body) : undefined) }); const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(`${r.status} ${j.message || ''}`); e.body = j; throw e; } return j; }
const login = async (u, p) => (await raw('/auth/login', { method: 'POST', body: { login: u, password: p }, headers: { 'x-nemesis-client': 'native' } })).accessToken;
let bridgeKey, bridgeSecret;
function bridge(type, payload) {
  const rawBody = JSON.stringify({ eventId: `acc6-${randomUUID()}`, apiVersion: '1', type, occurredAt: new Date().toISOString(), payload }), ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', createHash('sha256').update(bridgeSecret).digest('hex')).update(`${ts}.${rawBody}`).digest('hex');
  return raw('/bridge/v1/events', { method: 'POST', raw: rawBody, headers: { 'X-Bridge-Key': bridgeKey, 'X-Bridge-Timestamp': ts, 'X-Bridge-Signature': sig } });
}
const bal = async (tok, cid) => { const s = await raw(`/economy/${cid}/summary`, { token: tok }); return s.accounts.reduce((a, x) => a + BigInt(x.balance), 0n); };

(async () => {
  const b = await L.launch();
  let A, B; const notes = {};
  try {
    // ---------- előkészítés (owner API – auditált beállítások) ----------
    const OT = await login('owner', 'Tulajdonos2026');
    const cl = await raw('/owner/economy/bridge/clients', { method: 'POST', token: OT, body: { name: 'CORE 6.0 elfogadási Mock Adapter', mode: 'MOCK', reason: 'CORE 6.0 elfogadási teszt' } });
    bridgeKey = cl.keyId; bridgeSecret = cl.secret;
    await raw('/owner/life/catalogs/courses/AUTOSZERELO', { method: 'PATCH', token: OT, body: { values: { lesson_gap_min: 0 }, reason: 'Elfogadási teszt: tanórák közti szünet 0 perc (auditált tulajdonosi beállítás)' } }).catch(e => { if (!/Nincs változás|NO_CHANGE/i.test(e.message)) throw e; });
    const inst = await raw('/gov/institutions', { token: OT });
    const ranks = (await raw(`/owner/state/institutions/MENTOK/members`, { token: OT })).ranks;
    const rk = ranks.find(r => r.code === 'ORVOS') || ranks[ranks.length - 1];
    await raw('/owner/state/institutions/MENTOK/members', { method: 'POST', token: OT, body: { target: B_ID, rankId: String(rk.id), reason: 'Elfogadási teszt: mentőorvos' } }).catch(() => null);
    const BT = await login('vevo2', PW);
    await raw('/gov/institutions/duty/end', { method: 'POST', token: BT, body: { characterId: B_ID } }).catch(() => null);
    await raw('/gov/institutions/duty/start', { method: 'POST', token: BT, body: { characterId: B_ID, institutionId: 'MENTOK' } });
    await bridge('CHARACTER_STATE', { characterId: A_ID, online: true });

    A = await L.user(b, 'vevo1', PW); B = await L.user(b, 'vevo2', PW);
    const v = async (p) => (await L.api(p, `/life/vitals?characterId=${p === A ? A_ID : B_ID}`));

    // 1. étel vásárlása és elfogyasztása
    const h0 = (await v(A)).vitals.hunger;
    await hash(A, '#elet'); await tab(A, 'elet', 'bolt'); await click(A, '[data-a="l6Buy"][data-k="KENYER"]'); await modal(A, { q: 1 });
    await wait(700); await tab(A, 'elet', 'etel');
    const kenyer = (await L.api(A, `/life/food?characterId=${A_ID}`)).items.find(i => i.code === 'KENYER');
    await click(A, `[data-a="l6Eat"][data-id="${kenyer.id}"]`);
    const ate = await until(async () => (await v(A)).vitals.hunger > h0 + 5);
    await L.shot(A, '01_etel'); L.step(1, 'Étel vásárlása és elfogyasztása', ate && !!kenyer, `jóllakottság ${Math.round(h0)} → ${Math.round((await v(A)).vitals.hunger)}`);

    // 2. ivás és pihenés (valós 30 mp-es szerveroldali időtartam)
    const t0 = (await v(A)).vitals.thirst;
    await tab(A, 'elet', 'bolt'); await click(A, '[data-a="l6Buy"][data-k="VIZ"]'); await modal(A, { q: 1 });
    await wait(700); await tab(A, 'elet', 'etel');
    const viz = (await L.api(A, `/life/food?characterId=${A_ID}`)).items.find(i => i.code === 'VIZ');
    await click(A, `[data-a="l6Eat"][data-id="${viz.id}"]`);
    const drank = await until(async () => (await v(A)).vitals.thirst > t0 + 5);
    const f0 = (await v(A)).vitals.fatigue;
    await tab(A, 'elet', 'tev'); await click(A, '[data-a="l6Ix"][data-k="PIHENES"]');
    await wait(1500); await L.shot(A, '02a_pihenes_folyamatban');
    const rested = await until(async () => (await L.api(A, `/life/interactions?characterId=${A_ID}`)).items.some(r => r.code === 'PIHENES' && r.status === 'COMPLETED'), 45000);
    const f1 = (await v(A)).vitals.fatigue;
    await L.shot(A, '02b_pihenes_kesz'); L.step(2, 'Ivás és pihenés', drank && rested && f1 < f0, `hidratáltság ${Math.round(t0)} → ${Math.round((await v(A)).vitals.thirst)}; fáradtság ${Math.round(f0)} → ${Math.round(f1)} (30 mp valós időtartam)`);

    // 3. sérülés a Mock Adapteren keresztül (teszt-fiók)
    const dmg = await bridge('DAMAGE', { characterId: A_ID, kind: 'WOUND', bodyPart: 'JOBB_KAR', severity: 2, bleeding: true });
    await hash(A, '#egeszseg'); await wait(1200);
    const inj = (await v(A)).injuries.find(i => i.kind === 'WOUND' && i.status === 'ACTIVE');
    await L.shot(A, '03_serules'); L.step(3, 'Sérülés a Mock Adapterrel', dmg.status === 'ACCEPTED' && !!inj, `bridge: ${dmg.status}; életerő ${Math.round((await v(A)).vitals.health)}; ${inj ? 'vérző sebesülés rögzítve' : 'NINCS sérülés'}`);

    // 4. orvosi ellátás (B mentőorvos, szolgálatban, a webes felületen)
    await hash(B, '#egeszseg'); const hasBtn = await until(async () => !!(await B.$('[data-a="l6Treat"]')), 10000);
    if (hasBtn) { await click(B, '[data-a="l6Treat"]'); await modal(B, { p: A_ID }); }
    const treated = await until(async () => (await v(A)).injuries.some(i => i.id === inj.id && i.status === 'TREATED'), 10000);
    await hash(A, '#egeszseg'); await wait(800); await L.shot(B, '04a_mentos'); await L.shot(A, '04b_ellatva');
    L.step(4, 'Orvosi ellátás', hasBtn && treated, hasBtn ? 'mentőorvos látta el; orvosi dokumentáció rögzítve' : 'a mentős gomb nem jelent meg');

    // 5. képességfejlődés (edzés, 45 mp valós időtartam)
    const sk0 = (await L.api(A, `/life/skills?characterId=${A_ID}`)).skills.find(s => s.code === 'ERONLET').xp;
    await hash(A, '#elet'); await tab(A, 'elet', 'tev'); await click(A, '[data-a="l6Ix"][data-k="EDZES"]');
    let trained = await until(async () => (await L.api(A, `/life/interactions?characterId=${A_ID}`)).items.some(r => r.code === 'EDZES' && ['COMPLETED', 'FAILED'].includes(r.status)), 60000);
    const runE = (await L.api(A, `/life/interactions?characterId=${A_ID}`)).items.find(r => r.code === 'EDZES');
    const sk1 = (await L.api(A, `/life/skills?characterId=${A_ID}`)).skills.find(s => s.code === 'ERONLET').xp;
    await hash(A, '#kepessegek'); await wait(1000); await L.shot(A, '05_kepessegek');
    L.step(5, 'Képességek fejlesztése', trained && runE.status === 'COMPLETED' && sk1 > sk0, `Erőnlét ${sk0} → ${sk1} XP${runE && runE.error ? ' – ' + runE.error : ''}`);

    // 6. beiratkozás képzésre
    await hash(A, '#oktatas'); await click(A, '[data-a="l6Enroll"][data-k="AUTOSZERELO"]'); await click(A, '#ov [data-mb="1"]');
    const enrolled = await until(async () => !!(await L.api(A, `/life/education?characterId=${A_ID}`)).courses.find(c => c.code === 'AUTOSZERELO').enrollment);
    await wait(800); await L.shot(A, '06_beiratkozas'); L.step(6, 'Beiratkozás képzésre', enrolled, 'Autószerelő-képzés, tandíj a főkönyvön');

    // 7. szakmai vizsga (4 tanóra, majd vizsga – a válaszok a valódi vizsgasorból)
    for (let i = 0; i < 4; i++) { await click(A, '[data-a="l6Lesson"]'); await until(async () => (await L.api(A, `/life/education?characterId=${A_ID}`)).courses.find(c => c.code === 'AUTOSZERELO').enrollment.lessonsDone === i + 1); await wait(500); }
    const examResp = A.waitForResponse(r => r.url().includes('/life/education/exam/start'));
    await click(A, '[data-a="l6Exam"]'); const ex = await (await examResp).json(); await A.waitForSelector('#ov.open'); await L.shot(A, '07a_vizsga');
    for (let i = 0; i < ex.questions.length; i++) await A.check(`#ov input[name="q${i}"][value="${KEY[ex.questions[i].id]}"]`);
    await A.click('#ov [data-mb="1"]');
    const passed = await until(async () => (await L.api(A, `/life/education?characterId=${A_ID}`)).certificates.length > 0, 10000);
    const cert = (await L.api(A, `/life/education?characterId=${A_ID}`)).certificates[0];
    const ver = cert ? await raw('/gov/citizen/verify', { method: 'POST', body: { publicId: cert.document } }) : null;
    await wait(800); await L.shot(A, '07b_bizonyitvany'); L.step(7, 'Szakmai vizsga letétele', passed, cert ? `bizonyítvány ${cert.id}, okmány ${cert.document} – ellenőrzés: ${JSON.stringify(ver).slice(0, 80)}` : 'nincs bizonyítvány');

    // 8. ruha vásárlása (és felvétele)
    await hash(A, '#ruhatar'); await click(A, '[data-a="l6ClShop"]'); await modal(A, { k: 'POLO' });
    await until(async () => (await L.api(A, `/life/clothing?characterId=${A_ID}`)).items.some(i => i.code === 'POLO'));
    const polo = (await L.api(A, `/life/clothing?characterId=${A_ID}`)).items.find(i => i.code === 'POLO' && !i.worn);
    await click(A, `[data-a="l6Equip"][data-id="${polo.id}"]`);
    const worn = await until(async () => (await L.api(A, `/life/clothing?characterId=${A_ID}`)).items.some(i => i.code === 'POLO' && i.worn));
    await wait(700); await L.shot(A, '08_ruhatar'); L.step(8, 'Ruha vásárlása', worn, `${polo.nemesisCode} – felvéve, játékbeli modell: ${polo.gameModel === null ? 'nincs (nem igazolt)' : polo.gameModel}`);

    // 9. bútor vásárlása (házhozszállítás a saját ingatlanba)
    const homes0 = (await L.api(A, `/life/housing?characterId=${A_ID}`)).homes; const n0 = homes0[0].furniture.length;
    await hash(A, '#otthon'); await click(A, '[data-a="l6FurnShop"]'); await modal(A, { k: 'AGY', room: 'Hálószoba' });
    const furn = await until(async () => (await L.api(A, `/life/housing?characterId=${A_ID}`)).homes[0].furniture.length > n0);
    const agy = (await L.api(A, `/life/housing?characterId=${A_ID}`)).homes[0].furniture.find(f => f.code === 'AGY');
    await wait(700); await L.shot(A, '09_butor'); L.step(9, 'Bútor vásárlása', furn && agy && agy.owner === A_ID, agy ? `${agy.name} (${agy.id}) a(z) ${homes0[0].name} ingatlanban, tulajdonos: ${agy.owner}` : '');

    // 10. IC kapcsolat létrehozása (kérelem A-tól, elfogadás B felületén)
    await hash(A, '#kapcsolatok'); await click(A, '[data-a="l6Rel"]'); await modal(A, { t: B_ID, k: 'IC_BARAT' });
    await fresh(B, '#kapcsolatok');
    await click(B, '[data-a="l6RelResp"][data-v="1"]');
    const rel = await until(async () => (await L.api(A, `/life/relationships?characterId=${A_ID}`)).items.some(r => r.other.id === B_ID && r.status === 'ACTIVE'));
    await wait(700); await L.shot(B, '10_kapcsolat'); L.step(10, 'Kapcsolat létrehozása egy másik karakterrel', rel, 'IC barát – mindkét fél hozzájárulásával');

    // 11. telefon vásárlása (+ SIM, behelyezés) mindkét félnél
    const phoneSetup = async (p, cid) => {
      await hash(p, '#telefon'); await click(p, '[data-a="l6Buy"][data-k="NEMESIS_N1"]'); await modal(p, { q: 1 });
      await until(async () => (await L.api(p, `/life/phone?characterId=${cid}`)).phones.length > 0);
      await fresh(p, '#telefon'); await click(p, '[data-a="l6Sim"]'); await click(p, '#ov [data-mb="1"]');
      await until(async () => (await L.api(p, `/life/phone?characterId=${cid}`)).sims.length > 0);
      await fresh(p, '#telefon'); await click(p, '[data-a="l6SimIn"]'); await modal(p, {});
      await until(async () => !!(await L.api(p, `/life/phone?characterId=${cid}`)).phones[0].number);
      return (await L.api(p, `/life/phone?characterId=${cid}`)).phones[0].number;
    };
    const numA = await phoneSetup(A, A_ID), numB = await phoneSetup(B, B_ID);
    await wait(700); await L.shot(A, '11_telefon'); L.step(11, 'Telefon vásárlása', /^NMS-\d{3}-\d{4}$/.test(numA || '') && /^NMS-\d{3}-\d{4}$/.test(numB || ''), `A: ${numA}, B: ${numB}`);

    // 12. IC üzenet küldése (valós idejű kézbesítés WebSocketen)
    const smsText = `Szia, este hétkor a Gozsdunál? (${Date.now() % 100000})`;
    await hash(B, '#telefon'); await wait(800);
    await hash(A, '#telefon'); await click(A, '[data-a="l6SmsNew"]'); await modal(A, { to: numB, b: smsText });
    const toast = await until(async () => (await B.evaluate(() => document.body.innerText)).includes(smsText.slice(0, 40)), 8000);
    const thB = await until(async () => (await L.api(B, `/life/phone/threads?characterId=${B_ID}`)).items.some(t => t.last && t.last.body === smsText));
    const th = (await L.api(B, `/life/phone/threads?characterId=${B_ID}`)).items[0];
    await click(B, `[data-a="l6Th"][data-id="${th.id}"]`); await wait(800); await L.shot(B, '12_sms');
    const leak = JSON.stringify(await L.api(B, `/life/phone/threads/${th.id}?characterId=${B_ID}`)).includes('vevo1');
    L.step(12, 'IC üzenet küldése', thB && toast && !leak, `${toast ? 'valós idejű értesítés B felületén' : 'valós idejű értesítés NEM jelent meg'}; OOC felhasználónév ${leak ? 'SZIVÁROG' : 'nem szerepel'}`);

    // 13. NFt átutalás telefonon (mobilbank, telefonszámra)
    const BTk = B._tok, b0 = await bal(BTk, B_ID);
    await tab(A, 'tel', 'bank'); await click(A, '[data-a="l6PhPay"]'); await modal(A, { to: numB, a: '12500', ref: 'Vacsora' });
    const paid = await until(async () => (await bal(BTk, B_ID)) - b0 === 12500n);
    await wait(700); await L.shot(A, '13_mobilbank'); L.step(13, 'NFt átutalás telefonon', paid, `B egyenlege +12 500 NFt (főkönyvi átutalás)`);

    // 14. biztonságos kijelentkezés és visszatérés (offline védelem)
    const before14 = (await v(A)).vitals;
    await bridge('CHARACTER_STATE', { characterId: A_ID, online: false });
    await hash(A, '#beallitasok'); await click(A, '[data-a="liveLogout"]'); await A.waitForSelector('#lu', { timeout: 10000 });
    await wait(15000); // kijelentkezve telik az idő
    await A.context().close(); A = await L.user(b, 'vevo1', PW); await hash(A, '#elet'); await wait(1000);
    const after14 = (await v(A)).vitals;
    const same14 = ['hunger', 'thirst', 'energy', 'fatigue', 'health'].every(k => Math.abs(after14[k] - before14[k]) < 0.01);
    await L.shot(A, '14_visszateres'); L.step(14, 'Biztonságos kijelentkezés és visszatérés', same14, `kijelentkezve 15 mp – jóllakottság ${before14.hunger.toFixed(2)} → ${after14.hunger.toFixed(2)}, életerő ${before14.health} → ${after14.health}`);

    // 15. szerver-újraindítás után minden adat változatlan
    const snap = async () => { const T = A._tok, TB = B._tok; return JSON.stringify({
      v: (await raw(`/life/vitals?characterId=${A_ID}`, { token: T })).vitals,
      sk: (await raw(`/life/skills?characterId=${A_ID}`, { token: T })).skills.map(s => [s.code, s.xp]),
      edu: (await raw(`/life/education?characterId=${A_ID}`, { token: T })).certificates.map(c => [c.id, c.document, c.status]),
      cl: (await raw(`/life/clothing?characterId=${A_ID}`, { token: T })).items.map(i => [i.id, i.worn]),
      home: (await raw(`/life/housing?characterId=${A_ID}`, { token: T })).homes.map(h => h.furniture.map(f => [f.id, f.owner, f.room])),
      rel: (await raw(`/life/relationships?characterId=${A_ID}`, { token: T })).items.map(r => [r.id, r.status]),
      ph: (await raw(`/life/phone?characterId=${A_ID}`, { token: T })).phones.map(p => [p.id, p.number]),
      sms: (await raw(`/life/phone/threads?characterId=${B_ID}`, { token: TB })).items.map(t => [t.id, t.last && t.last.body]),
      inj: (await raw(`/life/vitals?characterId=${A_ID}`, { token: T })).injuries.map(i => [i.id, i.status]),
      balA: String(await bal(T, A_ID)), balB: String(await bal(TB, B_ID)) }); };
    const s0 = await snap();
    execSync(`sh ${__dirname}/restart-api.sh`, { stdio: 'inherit' });
    await until(async () => (await raw('/health')).status === 'ok', 30000);
    const s1 = await snap();
    const o0 = JSON.parse(s0), o1 = JSON.parse(s1); delete o0.v; delete o1.v; // az életállapot külön: online idő telhet
    const vOk = ['hunger', 'thirst', 'health'].every(k => Math.abs(JSON.parse(s1).v[k] - JSON.parse(s0).v[k]) < 0.01);
    await hash(A, '#otthon'); await wait(1500); await L.shot(A, '15_ujrainditas_utan');
    L.step(15, 'Szerver-újraindítás után minden adat változatlan', JSON.stringify(o0) === JSON.stringify(o1) && vOk, `${Object.keys(o0).length + 1} adatcsoport összevetve (állapot, képesség, bizonyítvány, ruha, bútor, kapcsolat, telefon, SMS, sérülés, egyenlegek)`);

    notes.errors = [...(A._errors || []), ...(B._errors || [])].filter(e => !/favicon|ERR_ABORTED|401/.test(e));
  } catch (e) { console.error('HIBA:', e.message, e.body ? JSON.stringify(e.body) : ''); if (A) await L.shot(A, 'zz_hiba_A').catch(() => null); if (B) await L.shot(B, 'zz_hiba_B').catch(() => null); }
  finally {
    fs.writeFileSync(`${L.OUT}/results.json`, JSON.stringify({ at: new Date().toISOString(), results: L.results, pageErrors: notes.errors || null }, null, 2));
    console.log(`\nÖsszesen: ${L.results.filter(r => r.ok === true).length} PASS / ${L.results.filter(r => r.ok === false).length} FAIL / ${L.results.length} lépés`);
    if (notes.errors && notes.errors.length) console.log('Böngésző-hibák:', notes.errors.slice(0, 10));
    await b.close();
  }
})();
