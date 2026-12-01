// NEMESIS – játékbeli NUI. Minden szám a szervertől (NEMESIS API) érkezik; a NUI semmit nem számol ki és nem dönt el.
const RES = typeof GetParentResourceName === 'function' ? GetParentResourceName() : 'nemesis-hud';
const $ = (id) => document.getElementById(id);
const post = (name, data = {}) => fetch(`https://${RES}/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(data) }).then((r) => r.json()).catch(() => null);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nft = (v) => { try { return BigInt(String(v ?? '0')).toLocaleString('hu-HU') + ' NFt'; } catch { return '–'; } };
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
let rpcSeq = 0; const rpcWait = {};
const rpc = (name, data = {}) => new Promise((res) => { const id = ++rpcSeq; rpcWait[id] = res; post('rpc', { reqId: id, name, data }); setTimeout(() => { if (rpcWait[id]) { delete rpcWait[id]; res({ status: 'REJECTED', error: 'TIMEOUT' }); } }, 15000); });
const errText = (r) => String(r?.error || 'Ismeretlen hiba').replace(/^[A-Z_]+: /, '');

// ---------- értesítések ----------
function notify(kind, text) {
  const n = document.createElement('div'); n.className = `note ${kind || 'info'}`; n.textContent = text; $('notes').prepend(n);
  setTimeout(() => n.remove(), 6500); while ($('notes').children.length > 5) $('notes').lastChild.remove();
}
// ---------- HUD ----------
function hud(state) {
  if (!state) return;
  show('hud', true);
  if (state.money) { $('cash').textContent = nft(state.money.cash); $('bank').textContent = nft(state.money.bank); }
  const v = state.vitals?.vitals || {};
  document.querySelectorAll('.v').forEach((el) => {
    const k = el.dataset.k; let val = Number(v[k]); if (!Number.isFinite(val)) return;
    const pct = Math.max(0, Math.min(100, val));
    el.querySelector('.fg').style.strokeDashoffset = String(97.4 * (1 - pct / 100));
    el.classList.toggle('low', pct < 25); el.title = `${el.title.split(':')[0]}: ${Math.round(pct)}%`;
  });
}
function speedo(d) {
  show('speedo', !!d.show); if (!d.show) return;
  $('kmh').textContent = Math.round(d.kmh || 0);
  if (d.fuel !== undefined && d.fuel !== null) { $('fuel').style.width = `${Math.max(0, Math.min(100, d.fuel))}%`; $('fuelv').textContent = `${Math.round(d.fuel)}%`; $('fuel').parentElement.parentElement.classList.toggle('low', d.fuel < 12); }
  else { $('fuel').style.width = '0'; $('fuelv').textContent = '–'; }
  $('plate').textContent = d.plate || ''; $('plate').classList.toggle('hidden', !d.plate);
}
// ---------- karakterválasztó ----------
function chars(list, account) {
  $('acct').textContent = account || '';
  $('charlist').innerHTML = (list || []).map((c) => `<button class="ch" data-id="${esc(c.id)}"><span><b>${esc(c.name)}</b><br><small>${esc(c.id)} · ${c.hasPosition ? 'folytatás az utolsó helyen' : 'első belépés – Légió tér'}</small></span><span>›</span></button>`).join('')
    || '<div class="muted">Ehhez a fiókhoz még nincs aktív karakter. Hozz létre egyet a NEMESIS weboldalán, majd csatlakozz újra.</div>';
  show('chars', true);
}
$('charlist').addEventListener('click', (e) => { const b = e.target.closest('.ch'); if (!b) return; post('select', { id: b.dataset.id }); $('charlist').innerHTML = '<div class="muted">Betöltés…</div>'; });
// ---------- menü ----------
let menuId = null;
function menu(d) {
  menuId = d.id; $('menutitle').textContent = d.title || '';
  $('menuitems').innerHTML = (d.items || []).map((it, i) => `<button class="it" data-i="${i}"><span>${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>${it.right ? `<em>${esc(it.right)}</em>` : ''}</button>`).join('') || '<div class="muted">Nincs elérhető elem.</div>';
  show('menu', true);
}
$('menuitems').addEventListener('click', (e) => { const b = e.target.closest('.it'); if (!b) return; show('menu', false); post('menu', { id: menuId, index: Number(b.dataset.i) + 1 }); });
// ---------- beviteli ablak ----------
let dlgId = null;
function dialog(d) {
  dlgId = d.id; $('dlgtitle').textContent = d.title || '';
  $('dlgform').innerHTML = (d.fields || []).map((f) => `<label>${esc(f.label)}</label><input name="${esc(f.name)}" type="${f.type === 'number' ? 'number' : 'text'}" ${f.min !== undefined ? `min="${f.min}"` : ''} ${f.max !== undefined ? `max="${f.max}"` : ''} value="${esc(f.value ?? '')}" maxlength="200">`).join('')
    + `<div class="row"><button class="btn gold" type="submit">${esc(d.submit || 'Rendben')}</button><button class="btn" type="button" data-close="dialog">Mégse</button></div>`;
  show('dialog', true); setTimeout(() => $('dlgform').querySelector('input')?.focus(), 50);
}
$('dlgform').addEventListener('submit', (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData($('dlgform'))); show('dialog', false); post('dialog', { id: dlgId, values: v }); });
// ---------- tárgylista ----------
function inv(items) {
  $('invitems').innerHTML = (items || []).map((i) => `<div class="slot"><div><b>${esc(i.name)}</b><br><small>${esc(i.category)}</small></div><div><span class="q">× ${i.quantity}</span>${['Étel', 'Ital'].includes(i.category) ? `<button data-use="${esc(i.id)}">Elfogyaszt</button>` : ''}</div></div>`).join('') || '<div class="muted">A táskád üres.</div>';
  show('inv', true);
}
$('invitems').addEventListener('click', (e) => { const b = e.target.closest('[data-use]'); if (b) { post('inv:use', { instanceId: b.dataset.use }); show('inv', false); } });
// ---------- fejtörő ----------
let pz = null, pzTimer = null;
function puzzle(d) {
  pz = { id: d.id, len: d.length || 4, solved: false }; $('pzrows').innerHTML = '';
  $('pzin').innerHTML = Array.from({ length: pz.len }, () => '<input type="number" min="0" max="5" value="0">').join('');
  $('pzsubmit').disabled = true; show('puzzle', true);
  clearInterval(pzTimer);
  const until = Date.now() + (d.minWaitMs || 0);
  pzTimer = setInterval(() => { const left = Math.ceil((until - Date.now()) / 1000); $('pztimer').textContent = left > 0 ? `A kassza nyitásához még ${left} mp kell (szerveroldali idő).` : ''; if (left <= 0) clearInterval(pzTimer); }, 250);
}
const pzGuess = () => [...$('pzin').querySelectorAll('input')].map((x) => Math.max(0, Math.min(5, Number(x.value) | 0)));
$('pzsend').addEventListener('click', () => pz && post('puzzle', { id: pz.id, op: 'guess', guess: pzGuess() }));
$('pzsubmit').addEventListener('click', () => { if (pz) { post('puzzle', { id: pz.id, op: 'submit', guess: pzGuess() }); show('puzzle', false); } });
function pzFeedback(d) {
  const row = document.createElement('div'); row.className = 'pzr';
  row.innerHTML = `<span>${esc((d.guess || []).join(' '))}</span><span>${'●'.repeat(d.exact || 0)}${'○'.repeat(d.near || 0)} ${d.attemptsLeft !== undefined ? `· ${d.attemptsLeft} tipp maradt` : ''}</span>`;
  $('pzrows').prepend(row); if (d.solved) { pz.solved = true; $('pzsubmit').disabled = false; notify('success', 'Megvan a kód! Nyisd ki a kasszát, ha letelt az idő.'); }
}
// ---------- telefon ----------
const APPS = [['bank', '🏦', 'Bank', 'g'], ['msg', '💬', 'Üzenetek'], ['jobs', '🧰', 'Munka'], ['cars', '🚗', 'Járművek'], ['info', 'ℹ️', 'Névjegy']];
let phoneApp = 'home';
function phoneHome() {
  phoneApp = 'home';
  $('phscreen').innerHTML = `<div class="ph-h">NEMESIS N1</div><div class="muted">Valódi adatok a NEMESIS szerverről (IC telefon).</div><div class="apps">${APPS.map(([k, ic, n, c]) => `<button class="app" data-app="${k}"><i class="${c || ''}">${ic}</i>${n}</button>`).join('')}</div>`;
}
$('phscreen').addEventListener('click', async (e) => {
  const a = e.target.closest('[data-app]'); if (a) return openApp(a.dataset.app);
  if (e.target.closest('[data-back]')) return phoneHome();
  const c = e.target.closest('[data-claim]'); if (c) { const r = await rpc('job.claim', { job: c.dataset.job, task: c.dataset.claim }); r.status === 'OK' ? notify('success', `Feladat felvéve: ${c.dataset.claim}. Kövesd a jelölést a térképen.`) : notify('error', errText(r)); return openApp('jobs'); }
  const th = e.target.closest('[data-thread]'); if (th) return openThread(th.dataset.thread);
  const sp = e.target.closest('[data-spawn]'); if (sp) { post('vehicle:spawn', { vehicleId: sp.dataset.spawn }); return; }
});
$('phhome').addEventListener('click', phoneHome);
async function openApp(k) {
  phoneApp = k; const S = $('phscreen'); const back = '<button class="back" data-back>‹ Vissza</button>';
  S.innerHTML = back + '<div class="muted">Betöltés…</div>';
  if (k === 'bank') {
    const r = await rpc('bank.summary'); if (r.status !== 'OK') { S.innerHTML = back + `<div class="muted">${esc(errText(r))}</div>`; return; }
    const accs = r.result.summary.accounts; const hist = r.result.history.items || r.result.history || [];
    S.innerHTML = back + `<div class="ph-h">Mobilbank</div>${accs.map((a) => `<div class="card"><div class="muted">${esc(a.name)} · ${esc(a.number)}</div><div class="big">${nft(a.balance)}</div></div>`).join('')}
      <button class="btn gold" id="ph-transfer" style="width:100%">Átutalás</button><div class="card" style="margin-top:10px"><b>Legutóbbi tételek</b>${(hist || []).slice(0, 10).map((t) => { const amt = String(t.amount ?? t.delta ?? '0'); return `<div class="tx"><span>${esc(t.reason || t.type || '')}</span><span class="${amt.startsWith('-') ? 'n' : 'p'}">${nft(amt)}</span></div>`; }).join('')}</div>`;
    $('ph-transfer').onclick = () => post('phone:transfer');
  } else if (k === 'msg') {
    const r = await rpc('phone.state'); const th = r.result?.threads?.items || [];
    S.innerHTML = back + `<div class="ph-h">Üzenetek</div>${r.result?.phone?.error ? `<div class="card muted">Nincs telefonod vagy SIM-kártyád (${esc(r.result.phone.error)}). Vásárolj a weboldalon.</div>` : ''}
      ${th.map((t) => `<button class="it" data-thread="${esc(t.id)}"><span>${esc(t.name || t.participants || t.id)}<small>${esc(t.last_body || t.lastBody || '')}</small></span></button>`).join('') || '<div class="muted">Nincs üzenet.</div>'}
      <button class="btn gold" id="ph-new" style="width:100%;margin-top:10px">Új üzenet</button>`;
    $('ph-new').onclick = () => post('phone:compose');
  } else if (k === 'jobs') {
    const out = [];
    for (const job of ['TAXI', 'TRUCK']) { const r = await rpc('job.board', { job }); if (r.status === 'OK') out.push([job, r.result.items]); }
    S.innerHTML = back + `<div class="ph-h">Munka</div>${out.length ? out.map(([job, items]) => `<div class="card"><b>${job === 'TAXI' ? 'Taxifuvarok' : 'Kamionfuvarok'}</b>${items.map((t) => `<div class="tx"><span>${esc(t.task)} · ${esc(t.state)}${t.mine ? ' (saját)' : ''}</span>${t.state === 'OPEN' ? `<button class="btn" data-claim="${esc(t.task)}" data-job="${job}">Vállalom</button>` : `<button class="btn" data-claim="${esc(t.task)}" data-job="${job}">Útvonal</button>`}</div>`).join('') || '<div class="muted">Nincs elérhető fuvar.</div>'}</div>`).join('') : '<div class="card muted">Nincs aktív taxis vagy kamionos munkaszerződésed, vagy nem vagy műszakban. Munkát a weboldalon vállalhatsz; a műszakot a telephelyen kezded.</div>'}`;
  } else if (k === 'cars') {
    const r = await rpc('vehicle.list'); const items = r.result?.items || [];
    S.innerHTML = back + `<div class="ph-h">Járműveim</div>${items.map((v) => `<div class="card"><b>${esc(v.model?.name || '')}</b><div class="muted">${esc(v.plate)} · üzemanyag ${Math.round(v.fuelPct)}% ${v.out ? '· kint van' : ''}</div><button class="btn" style="margin-top:8px" data-spawn="${esc(v.id)}">Kihozatal (garázsnál)</button></div>`).join('') || '<div class="muted">Nincs járműved. Az autóházban vásárolhatsz.</div>'}`;
  } else {
    S.innerHTML = back + '<div class="ph-h">Névjegy</div><div class="card muted">NEMESIS RP · CORE 9.5 FiveM PREVIEW. Fejlesztői tesztszerver; a végcél a GTA VI. Minden egyenleg virtuális NFt.</div>';
  }
}
async function openThread(id) {
  const r = await rpc('phone.messages', { threadId: id }); const ms = r.result?.items || [];
  $('phscreen').innerHTML = `<button class="back" data-back>‹ Vissza</button><div class="ph-h">Beszélgetés</div>${ms.map((m) => `<div class="msg ${m.mine || m.from_me ? 'me' : ''}">${esc(m.body)}</div>`).join('')}<button class="btn gold" id="ph-reply" style="width:100%;margin-top:10px">Válasz</button>`;
  $('ph-reply').onclick = () => post('phone:compose', { threadId: id });
}
const clock = () => { $('phclock').textContent = new Date().toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' }); }; clock(); setInterval(clock, 5000);
// ---------- bezárás ----------
document.addEventListener('click', (e) => { const c = e.target.closest('[data-close]'); if (c) { show(c.dataset.close, false); post('close', { what: c.dataset.close }); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { ['menu', 'dialog', 'inv', 'puzzle', 'phone'].forEach((x) => show(x, false)); post('close', { what: 'all' }); } });
// ---------- üzenetek a Lua-oldalról ----------
window.addEventListener('message', (e) => {
  const d = e.data || {};
  switch (d.type) {
    case 'hud': hud(d.state); break;
    case 'speedo': speedo(d); break;
    case 'prompt': show('prompt', !!d.text); $('prompttxt').textContent = d.text || ''; break;
    case 'notify': notify(d.kind, d.text); break;
    case 'chars': chars(d.list, d.account); break;
    case 'chars:hide': show('chars', false); break;
    case 'who': $('who').textContent = d.text || ''; break;
    case 'menu': menu(d); break;
    case 'dialog': dialog(d); break;
    case 'inv': inv(d.items); break;
    case 'puzzle': puzzle(d); break;
    case 'puzzle:feedback': pzFeedback(d); break;
    case 'phone': show('phone', !!d.open); if (d.open) phoneHome(); break;
    case 'rpc:res': { const cb = rpcWait[d.reqId]; delete rpcWait[d.reqId]; if (cb) cb(d.res); break; }
    case 'close': ['menu', 'dialog', 'inv', 'puzzle', 'phone'].forEach((x) => show(x, false)); break;
  }
});
