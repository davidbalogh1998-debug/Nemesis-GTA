/* NEMESIS UI – BÖNGÉSZŐS ELŐNÉZET (CORE 13.0). NEM valódi játékteszt.
 * Ugyanazt a NUI-felületet futtatja böngészőben: a felületi műveletek a VALÓDI NEMESIS API meglévő végpontjait hívják a bejelentkezett játékos
 * jogosultságával (a /api/fivem/ui-ops engedélylista szerint, ugyanúgy, ahogy a szerver ui.call-ja). A játékállapot (sebesség, hely, idő, életerő)
 * SZIMULÁLT. A pozícióhoz kötött műveletek (bankfiók, bolt, tankolás, rendőri intézkedés, tárgyátadás) itt nem érhetők el – csak a játékban.
 * Csak a dev-proxyn át érhető el (/nui/), a FiveM-erőforrás nem tölti be. */
'use strict';
(function () {
  const BASE = '/api';
  const P = { token: null, ops: null, cid: null, offline: false, log: [], sim: { health: 92, stamina: 10, kmh: 0, inVeh: false, fuel: 64, rpm: 0.2, gear: 1, engine: 96, body: 88 } };
  window.__nuiLog = P.log;
  const NOT_IN_PREVIEW = (what) => ({ status: 'REJECTED', error: `CSAK_JATEKBAN: ${what} csak a játékban érhető el (a szerver a hitelesített pozíciót ellenőrzi) – a böngészős előnézetben nem.` });
  async function http(method, path, body, retry = true) {
    if (P.offline) throw Object.assign(new Error('Szimulált kapcsolatmegszakadás (előnézet).'), { code: 'NO_RESPONSE' });
    const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(P.token ? { authorization: 'Bearer ' + P.token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' });
    if (r.status === 401 && retry && P.token) { const rr = await fetch(BASE + '/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', credentials: 'same-origin' }); if (rr.ok) { P.token = (await rr.json()).accessToken; sessionStorage.setItem('nemesis.preview.tok', P.token); return http(method, path, body, false); } }
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = { message: t }; }
    if (!r.ok) throw Object.assign(new Error((j && j.message) || r.status), { code: (j && (j.code || (j.error && j.error.code))) || String(r.status) });
    return j;
  }
  const ok = (result) => ({ status: 'OK', result });
  const rej = (e) => ({ status: 'REJECTED', error: `${e.code || 'ERROR'}: ${e.message}` });
  async function callOp(opName, d, pre) {
    const op = (P.ops || []).find((o) => o.op === opName);
    if (!op) return { status: 'REJECTED', error: 'UI_OP_UNKNOWN: ismeretlen vagy nem engedélyezett felületi művelet' };
    if (opName === 'inv.give') return NOT_IN_PREVIEW('A tárgyátadás közeli játékosnak');
    if (!pre && !P.cid) return { status: 'REJECTED', error: 'NO_CHARACTER: előbb válassz karaktert' };
    let path = op.path.replace(':cid', encodeURIComponent(P.cid || ''));
    if (path.includes(':x')) { const x = String(d.x ?? ''); if (!/^[A-Za-z0-9_-]{1,64}$/.test(x)) return { status: 'REJECTED', error: 'UI_BAD_PARAM: érvénytelen azonosító' }; path = path.replace(':x', encodeURIComponent(x)); }
    const q = new URLSearchParams(); for (const [k, v] of Object.entries(d.query || {})) if (!['characterId', 'character', 'cid'].includes(k)) q.set(k, String(v));
    if (op.character.includes('q') && P.cid) q.set('characterId', P.cid);
    let body;
    if (op.method !== 'GET') {
      body = { ...(d.body || {}) }; delete body.characterId; delete body.character; delete body.cid;
      if (opName === 'inv.transfer') delete body.to;
      if ('idempotencyKey' in body) body.idempotencyKey = `nui-prev:${P.cid}:${d.nonce || Math.random().toString(36).slice(2)}`;
      if (op.serverPosition) Object.assign(body, { x: P.sim.mapX ?? 550, y: P.sim.mapY ?? 550, address: 'Előnézet – szimulált helyszín' });
      if (op.character.includes('b') && P.cid) body.characterId = P.cid;
    }
    try { return ok(await http(op.method, path + (q.toString() ? '?' + q : ''), body)); } catch (e) { return rej(e); }
  }
  async function adapter(a, data, nonce) {
    try {
      if (a === 'bank.summary') { const [s, h] = await Promise.all([http('GET', `/economy/${P.cid}/summary`), http('GET', `/economy/${P.cid}/transactions?limit=15`).catch(() => ({ items: [] }))]); return ok({ summary: s, history: h }); }
      if (a === 'inventory') return ok(await http('GET', `/inventory?characterId=${P.cid}`));
      if (a === 'item.use') return ok(await http('POST', '/life/food/consume', { characterId: P.cid, instanceId: data.instanceId, idempotencyKey: `nui-prev:${nonce || Date.now()}` }));
      if (a === 'hu.world') return ok({ items: [] });
      if (a === 'job.mine') return ok(await http('GET', `/work/me?characterId=${P.cid}`));
      return NOT_IN_PREVIEW(`A(z) „${a}” művelet`);
    } catch (e) { return rej(e); }
  }
  const Preview = {
    async cb(name, d) {
      P.log.push({ name, at: Date.now(), op: d && (d.op || d.action) });
      if (P.offline && !['focus', 'close', 'reconnect'].includes(name)) { await new Promise((r) => setTimeout(r, 200)); throw Object.assign(new Error('Szimulált kapcsolatmegszakadás'), { code: 'NO_RESPONSE' }); }
      switch (name) {
        case 'ui': return callOp(d.op, d, false);
        case 'ui.pre': return callOp(d.op, d, true);
        case 'ui.adapter': return adapter(d.action, d.data || {}, d.nonce);
        case 'ui.police': case 'ui.fuel': return NOT_IN_PREVIEW(name === 'ui.fuel' ? 'A tankolás' : 'A rendőri intézkedés');
        case 'ui.nearby': return ok({ items: [] });
        case 'ui.status': try { const h = await http('GET', '/health'); return ok({ api: h.status === 'ok', engine: h.version }); } catch (e) { return rej(e); }
        case 'focus': window.__nuiFocus = { on: !!d.on, owner: d.owner || null }; $('#simfocus') && ($('#simfocus').textContent = d.on ? `NUI-fókusz: BE (${d.owner || ''})` : 'NUI-fókusz: KI – a játék vezérlése visszaállt'); return { ok: true };
        case 'close': window.__nuiFocus = { on: false, owner: null }; $('#simfocus') && ($('#simfocus').textContent = 'NUI-fókusz: KI – a játék vezérlése visszaállt'); return { ok: true };
        case 'select': { const c = (P.chars || []).find((x) => x.id === d.id); P.cid = d.id; setTimeout(() => window.postMessage({ type: 'spawned', character: { id: c.id, name: c.name, gender: c.gender }, state: {} }, '*'), 400); return { ok: true }; }
        case 'reconnect': P.offline = false; { const ob = document.querySelector('#simbar [data-off]'); if (ob) ob.textContent = 'Kapcsolat megszakítása'; } setTimeout(() => window.postMessage({ type: 'conn', ok: true }, '*'), 300); return { ok: true };
        default: return { ok: true };
      }
    },
  };
  window.Preview = Preview; window.__preview = P;

  // ---------- szimulált játékállapot és vezérlőpult ----------
  const bar = document.createElement('div');
  bar.id = 'simbar';
  bar.style.cssText = 'position:fixed;left:12px;top:38%;z-index:9999;background:rgba(10,13,18,.95);border:1px solid #f0a63a;border-radius:12px;padding:10px;width:300px;font-size:12px;pointer-events:auto';
  bar.innerHTML = `<div class="sim" style="position:static;display:inline-block;margin-bottom:6px">BÖNGÉSZŐS ELŐNÉZET – NEM valódi játékteszt</div>
    <div class="mut" style="margin-bottom:6px">Valódi API-adatok · szimulált játékállapot</div>
    <div id="simfocus" class="dim" style="margin-bottom:6px">NUI-fókusz: KI</div>
    <div style="display:flex;flex-wrap:wrap;gap:4px">
      <button class="btn sm" data-o="phone">Telefon (F1)</button><button class="btn sm" data-o="inventory">Táska (I)</button><button class="btn sm" data-o="interact">Interakció (E)</button>
      <button class="btn sm" data-o="panel">Panelek (F6)</button><button class="btn sm" data-o="hudedit">HUD (F7)</button><button class="btn sm" data-veh>Járműben</button>
      <button class="btn sm" data-off>Kapcsolat megszakítása</button><button class="btn sm" data-out>Kijelentkezés</button></div>
    <label class="fl">Sebesség (szimulált): <b id="kmhv">0</b> km/h</label><input type="range" min="0" max="220" value="0" id="kmh">`;
  document.body.appendChild(bar);
  // előnézeti háttér a játék helyett (sötétített betöltőkép) – a FiveM-ben a NUI átlátszó, a játék látszik mögötte
  document.body.style.background = 'linear-gradient(rgba(8,10,14,.55),rgba(8,10,14,.55)), url(img/herobg.jpg) center/cover fixed #0b0e13';
  bar.querySelectorAll('[data-o]').forEach((b) => (b.onclick = () => { const w = b.dataset.o; if (w === 'interact') window.postMessage({ type: 'interact', point: { kind: 'ATM', label: 'Bankautomata (szimulált)' }, vehicle: P.sim.inVeh ? { plate: 'SIM-001', locked: false } : null }, '*'); else window.postMessage({ type: 'open', what: w }, '*'); }));
  bar.querySelector('[data-veh]').onclick = () => { P.sim.inVeh = !P.sim.inVeh; tick(); };
  bar.querySelector('[data-off]').onclick = () => { P.offline = !P.offline; bar.querySelector('[data-off]').textContent = P.offline ? 'Kapcsolat visszaállítása' : 'Kapcsolat megszakítása'; window.postMessage({ type: 'conn', ok: !P.offline, info: P.offline ? { error: 'NO_RESPONSE (szimulált)' } : null }, '*'); };
  bar.querySelector('[data-out]').onclick = () => { sessionStorage.removeItem('nemesis.preview.tok'); location.reload(); };
  bar.querySelector('#kmh').oninput = (e) => { P.sim.kmh = Number(e.target.value); $('#kmhv').textContent = e.target.value; };
  window.addEventListener('keydown', (e) => {
    if (UI.focus.on && e.key !== 'F1' && e.key !== 'F6' && e.key !== 'F7') return;
    const m = { F1: 'phone', i: 'inventory', I: 'inventory', F6: 'panel', F7: 'hudedit' }[e.key];
    if (m) { e.preventDefault(); if (UI.focus.on && UI.focus.owner === ({ phone: 'phone', inventory: 'inv', panel: 'panel', hudedit: 'hudedit' }[m])) window.postMessage({ type: 'close', what: m }, '*'); else window.postMessage({ type: 'open', what: m }, '*'); }
    if ((e.key === 'e' || e.key === 'E') && !UI.focus.on) bar.querySelector('[data-o="interact"]').click();
  });
  function tick() {
    const d = new Date(); P.sim.stamina = Math.max(0, Math.min(100, P.sim.stamina + (Math.random() - 0.5) * 4));
    window.postMessage({ type: 'hud:game', health: P.sim.health, armor: 0, stamina: P.sim.stamina, location: 'Budapest, Belváros (szimulált)', street: 'Andrássy út', time: d.toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' }), talking: false }, '*');
    if (P.sim.inVeh) { P.sim.rpm = Math.min(1, 0.15 + P.sim.kmh / 260); P.sim.gear = P.sim.kmh < 1 ? 1 : Math.min(6, 1 + Math.floor(P.sim.kmh / 35)); window.postMessage({ type: 'hud:veh', show: true, kmh: P.sim.kmh, gear: P.sim.gear, rpm: P.sim.rpm, fuel: P.sim.fuel, engine: P.sim.engine, body: P.sim.body, belt: (S.veh && S.veh.belt) || false, plate: 'SIM-001', engineOn: true }, '*'); }
    else window.postMessage({ type: 'hud:veh', show: false }, '*');
  }
  setInterval(tick, 1000); tick();

  // ---------- bejelentkezés (saját NEMESIS-fiók) → karakterválasztó a valódi karakterekkel ----------
  async function start() {
    P.token = sessionStorage.getItem('nemesis.preview.tok');
    if (!P.token) {
      const v = await form('NEMESIS – bejelentkezés (előnézet)', [{ name: 'login', label: 'Felhasználónév vagy e-mail' }, { name: 'password', label: 'Jelszó', type: 'password' }], 'Belépés');
      if (!v) return start();
      try { const r = await fetch(BASE + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v), credentials: 'same-origin' }); const j = await r.json(); if (!r.ok || !j.accessToken) throw new Error(j.message || 'Sikertelen belépés'); P.token = j.accessToken; sessionStorage.setItem('nemesis.preview.tok', P.token); }
      catch (e) { toast(errOf(e), 'error'); return start(); }
    }
    try {
      P.ops = (await http('GET', '/fivem/ui-ops')).items;
      const list = await http('GET', '/characters'); const arr = Array.isArray(list) ? list : list.items || [];
      P.chars = arr.map((c) => ({ id: c.id || c.public_id, name: `${c.lastName || c.last_name || ''} ${c.firstName || c.first_name || ''}`.trim(), gender: c.gender, status: c.status || 'ACTIVE', birthDate: c.birthDate || c.birth_date, pos: null }));
      window.postMessage({ type: 'chars', list: P.chars, account: { username: 'előnézet', maxCharacters: 2 } }, '*');
    } catch (e) { toast(errOf(e), 'error'); if (e.code === '401' || e.code === 'TOKEN_INVALID' || e.code === 'SESSION_REVOKED') { sessionStorage.removeItem('nemesis.preview.tok'); return start(); } }
  }
  start();
})();
