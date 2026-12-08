/* NEMESIS UI – mag (CORE 13.0).
 * A felület CSAK megjelenít és szándékot küld. Pénzt, tárgyat, tulajdont nem módosít: minden kérés a szerverhez megy, és a szerver döntése jelenik meg.
 * FiveM-ben a NUI-visszahívásokon (client/main.lua) át, a böngészős előnézetben (preview.js) közvetlenül a NEMESIS API meglévő végpontjain át.
 */
'use strict';
const IS_FIVEM = typeof GetParentResourceName === 'function';
const RES = IS_FIVEM ? GetParentResourceName() : 'nemesis-ui';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const N = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const ft = (v) => `${N(v).toLocaleString('hu-HU').replace(/ /g, ' ')} NFt`;
const fdate = (v) => (v ? new Date(v).toLocaleString('hu-HU', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–');
const rid = () => { const a = new Uint8Array(12); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => (a[i] = Math.random() * 256)); return [...a].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 20); };
const errOf = (e) => (e && (e.message || e.error)) || String(e);

/* ---------- eseménybusz ---------- */
const Bus = { h: {}, on(t, f) { (this.h[t] = this.h[t] || []).push(f); }, emit(t, d) { (this.h[t] || []).forEach((f) => { try { f(d); } catch (e) { console.error(t, e); } }); } };
window.addEventListener('message', (e) => { const d = e.data || {}; if (d && typeof d.type === 'string') Bus.emit(d.type, d); });

/* ---------- átvitel ---------- */
const T = {
  async cb(name, data) {
    if (IS_FIVEM) {
      const r = await fetch(`https://${RES}/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(data || {}) });
      return r.json();
    }
    if (!window.Preview) throw new Error('A böngészős előnézet nincs betöltve.');
    return window.Preview.cb(name, data || {});
  },
};
function unwrap(r) {
  if (r && r.status === 'OK') return r.result;
  const msg = String((r && r.error) || 'Ismeretlen hiba'); const code = msg.split(':')[0];
  const e = new Error(msg.includes(':') ? msg.slice(msg.indexOf(':') + 1).trim() : msg); e.code = code; throw e;
}
/** Engedélylistás felületi művelet. A szerver dönt; a „nonce” ugyanarra a szándékra ugyanaz (dupla kattintás = egy művelet). */
const api = {
  ui: async (op, o = {}) => unwrap(await T.cb('ui', { op, x: o.x, query: o.query, body: o.body, nonce: o.nonce, targetSrc: o.targetSrc })),
  pre: async (op, o = {}) => unwrap(await T.cb('ui.pre', { op, body: o.body, nonce: o.nonce })),
  adapter: async (action, data, nonce) => unwrap(await T.cb('ui.adapter', { action, data: data || {}, nonce })),
  police: async (action, targetSrc, data, nonce) => unwrap(await T.cb('ui.police', { action, targetSrc, data: data || {}, nonce })),
  fuel: async (data, nonce) => unwrap(await T.cb('ui.fuel', { data: data || {}, nonce })),
  nearby: async () => unwrap(await T.cb('ui.nearby', {})),
  status: async () => unwrap(await T.cb('ui.status', {})),
};
/** Szándék-nonce: amíg egy művelet folyamatban van, ugyanaz a kulcs ugyanazt a nonce-ot kapja – így a dupla kattintás/újraküldés nem teljesül kétszer. */
const Intent = {
  pending: new Map(),
  async run(key, fn) {
    if (this.pending.has(key)) return this.pending.get(key).p;
    const nonce = rid(); const p = Promise.resolve().then(() => fn(nonce)).finally(() => this.pending.delete(key));
    this.pending.set(key, { nonce, p }); return p;
  },
};

/* ---------- állapot ---------- */
const S = { char: null, account: null, perms: [], money: null, vitals: null, work: null, phone: null, game: {}, veh: { show: false }, conn: { ok: true }, cache: {} };

/* ---------- rétegek és fókusz: mindig egy tulajdonos; Escape → a legfelső bezárása, a játék vezérlése visszaáll ---------- */
const UI = {
  stack: [],
  focus: { on: false, owner: null },
  async setFocus(on, owner) { this.focus = { on, owner: on ? owner : null }; window.__nuiFocus = this.focus; try { await T.cb('focus', { on, cursor: true, owner }); } catch (e) { /* előnézet */ } },
  open(name) { const el = $('#' + name); if (!el) return; el.classList.remove('hidden'); this.stack = this.stack.filter((x) => x !== name).concat(name); this.setFocus(true, name); Bus.emit('ui:opened', name); },
  close(name) {
    const el = $('#' + name); if (el) el.classList.add('hidden');
    this.stack = this.stack.filter((x) => x !== name);
    if (!this.stack.length) { this.setFocus(false); T.cb('close', {}).catch(() => null); } else this.setFocus(true, this.stack[this.stack.length - 1]);
    Bus.emit('ui:closed', name);
  },
  closeTop() { const t = this.stack[this.stack.length - 1]; if (t && t !== 'chars') this.close(t); },
  isOpen(name) { return this.stack.includes(name); },
};
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); if ($('#modal') && !$('#modal').classList.contains('hidden')) return Modal.close(null); UI.closeTop(); }
});
// ha a játék elveszíti a NUI-t (pl. ablakváltás), a fókusz nem ragadhat be
window.addEventListener('blur', () => { if (!IS_FIVEM) return; });

/* ---------- értesítések ---------- */
function toast(text, kind = 'info', ms = 4200) {
  const el = document.createElement('div'); el.className = `toast ${kind}`; el.textContent = String(text);
  $('#toasts').appendChild(el); while ($('#toasts').children.length > 5) $('#toasts').firstChild.remove();
  setTimeout(() => el.remove(), ms);
}
Bus.on('notify', (d) => toast(d.text, d.kind === 'error' ? 'error' : d.kind || 'info'));

/* ---------- modális űrlap / megerősítés ---------- */
const Modal = {
  res: null,
  show(title, html, buttons) {
    return new Promise((resolve) => {
      this.res = resolve;
      const m = $('#modal');
      m.innerHTML = `<div class="sheet" style="width:min(520px,92vw)"><div class="sh"><h2>${esc(title)}</h2><button class="btn sm" data-x>✕</button></div>
        <div class="sb">${html}<div class="err" id="merr"></div></div><div class="sh" style="border:0;justify-content:flex-end">${(buttons || [['Mégse', 'cancel'], ['Rendben', 'ok', 'gold']]).map(([t, v, c]) => `<button class="btn ${c || ''}" data-v="${v}">${esc(t)}</button>`).join('')}</div></div>`;
      m.classList.remove('hidden');
      m.querySelector('[data-x]').onclick = () => this.close(null);
      m.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => this.close(b.dataset.v === 'cancel' ? null : { action: b.dataset.v, values: this.values() })));
      const f = m.querySelector('input,select,textarea'); if (f) setTimeout(() => f.focus(), 30);
    });
  },
  values() { const o = {}; $$('#modal [name]').forEach((e) => (o[e.name] = e.type === 'checkbox' ? e.checked : e.value)); return o; },
  err(t) { const e = $('#merr'); if (e) e.textContent = t; },
  close(v) { $('#modal').classList.add('hidden'); $('#modal').innerHTML = ''; const r = this.res; this.res = null; if (r) r(v); },
};
/** Űrlap: mezők → értékek (null, ha megszakította) */
async function form(title, fields, okLabel = 'Rendben') {
  const html = fields.map((f) => `<label class="fl">${esc(f.label)}</label>${f.type === 'select' ? `<select name="${f.name}">${f.options.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select>`
    : f.type === 'textarea' ? `<textarea name="${f.name}" rows="4" maxlength="${f.max || 2000}">${esc(f.value || '')}</textarea>` : `<input name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value || '')}" ${f.min !== undefined ? `min="${f.min}"` : ''} maxlength="${f.max || 200}" placeholder="${esc(f.ph || '')}">`}`).join('');
  const r = await Modal.show(title, html, [['Mégse', 'cancel'], [okLabel, 'ok', 'gold']]);
  return r ? r.values : null;
}
const confirmBox = async (title, text) => !!(await Modal.show(title, `<p>${esc(text)}</p>`, [['Mégse', 'cancel'], ['Megerősítés', 'ok', 'gold']]));

/* ---------- kompatibilis menü / párbeszédablak / feladvány (a 9.5-ös erőforrások exportjaihoz) ---------- */
Bus.on('menu', async (d) => {
  const r = await Modal.show(d.title || 'Menü', `<div>${(d.items || []).map((it, i) => `<button class="mi" data-i="${i + 1}">${esc(it.label || it)}</button>`).join('')}</div>`, [['Bezárás', 'cancel']]);
  void r;
});
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('#modal .mi[data-i]'); if (!b) return;
  const idx = Number(b.dataset.i); const id = Modal._menuId; Modal.close(null); T.cb('menu', { id, index: idx }).catch(() => null);
});
Bus.on('menu', (d) => { Modal._menuId = d.id; });
Bus.on('dialog', async (d) => {
  const v = await form(d.title || 'Adatok', (d.fields || []).map((f) => ({ name: f.name, label: f.label, type: f.type === 'number' ? 'number' : 'text', min: f.min })), d.submit || 'Küldés');
  T.cb('dialog', { id: d.id, values: v }).catch(() => null);
});
Bus.on('puzzle', async (d) => {
  const v = await form('Feladvány', [{ name: 'guess', label: `Tipp (${d.length} jegy)`, max: d.length }], 'Tipp');
  T.cb('puzzle', { id: d.id, op: v ? 'guess' : 'abort', guess: v && v.guess }).catch(() => null);
});
Bus.on('puzzle:feedback', (d) => toast(d.text || `Eredmény: ${d.hits ?? ''} találat`, 'info'));

/* ---------- segédek a listákhoz ---------- */
const tbl = (cols, rows, empty = 'Nincs adat.') => rows.length ? `<table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>` : `<div class="empty">${esc(empty)}</div>`;
const kv = (k, v) => `<div class="kv"><span class="mut">${esc(k)}</span><b>${v}</b></div>`;
const listOf = (r) => (Array.isArray(r) ? r : r && (r.items || r.rows || r.list || r.data)) || [];
