/* NEMESIS tárgylista 2.0 (CORE 13.0). Húzd és ejtsd: a mozgatás a SZERVEREN történik (inv.transfer – tulajdonjog, kapacitás, idempotencia);
 * a felület csak a szerver válasza után frissül. Átadás csak közeli játékosnak (inv.give – a szerver a pozíciókat ellenőrzi). */
'use strict';
const HOT_KEY = 'nemesis.hotbar.v1';
const Inv = {
  d: null, tab: 'targyak', hot: [],
  async open(focusContainer) { UI.open('inv'); this.focus = focusContainer || null; this.tab = 'targyak'; await this.load(); },
  async load() {
    $('#inv').innerHTML = `<div class="sheet inv"><div class="sh"><h2>Tárgylista</h2><button class="btn sm" data-x>✕</button></div><div class="sb"><div class="load">Betöltés…</div></div></div>`;
    $('#inv [data-x]').onclick = () => UI.close('inv');
    try { this.d = await api.ui('inv.view'); } catch (e) { this.d = null; $('#inv .sb').innerHTML = `<div class="err">${esc(errOf(e))}</div>`; return; }
    try { this.hot = JSON.parse(localStorage.getItem(HOT_KEY) || '[]'); } catch (e) { this.hot = []; }
    this.render();
  },
  label(c) { return c.kind === 'CHARACTER' ? 'Nálam (zsebek, táska)' : c.kind === 'VEHICLE' ? (c.name || 'Csomagtartó') : c.kind === 'PROPERTY' ? (c.name || 'Ingatlantároló') : (c.name || c.kind); },
  render() {
    const d = this.d; const tabs = [['targyak', 'Tárgyak és tárolók'], ['ceg', 'Céges raktár'], ['szolgalat', 'Szolgálati felszerelés']];
    const items = d.items || [];
    const conts = (d.containers || []).slice().sort((a, b) => (a.kind === 'CHARACTER' ? -1 : 1) - (b.kind === 'CHARACTER' ? -1 : 1));
    const body = this.tab === 'targyak' ? `<div class="cols">${conts.map((c) => {
      const its = items.filter((i) => i.containerId === c.id); const pct = c.capacityKg ? Math.min(100, (c.usedKg / c.capacityKg) * 100) : 0;
      return `<div class="cont" data-cont="${esc(c.id)}"><b>${esc(this.label(c))}</b> <small class="mut">${N(c.usedKg).toFixed(1)} / ${N(c.capacityKg).toFixed(1)} kg</small>
        <div class="wbar ${pct >= 95 ? 'full' : ''}"><i style="width:${pct}%"></i></div>
        <div class="slots">${its.map((i) => `<div class="it" draggable="true" data-it="${esc(i.id)}" title="${esc(i.name)} – ${N(i.weightKg).toFixed(2)} kg">
          <span class="q">${N(i.quantity) > 1 ? '×' + i.quantity : ''}</span><b>${esc(i.name)}</b><small class="mut">${esc(i.category)}</small>
          <div class="cond"><i style="width:${N(i.conditionPct ?? 100)}%;${N(i.conditionPct ?? 100) < 30 ? 'background:var(--red)' : ''}"></i></div></div>`).join('') || '<div class="empty" style="grid-column:1/-1;padding:10px">Üres</div>'}</div></div>`;
    }).join('')}</div>
      <div class="fl">Gyorselérés (1–5) – húzz ide egy tárgyat</div><div class="hot">${[0, 1, 2, 3, 4].map((k) => { const h = this.hot[k]; const it = h && items.find((i) => i.code === h); return `<div class="s" data-hot="${k}">${k + 1}<br>${it ? esc(it.name) : '—'}</div>`; }).join('')}</div>
      <div id="isel" class="mut" style="margin-top:12px;font-size:12.5px">Kattints egy tárgyra a részletekhez. Húzd egy másik tárolóba a mozgatáshoz (Shift: teljes halom).</div>`
      : `<div id="itab"><div class="load">Betöltés…</div></div>`;
    $('#inv .sb').innerHTML = `<div class="tabs" style="padding:0 0 10px;border:0">${tabs.map(([k, n]) => `<button class="tab ${this.tab === k ? 'on' : ''}" data-tab="${k}">${esc(n)}</button>`).join('')}</div>${body}`;
    $$('#inv [data-tab]').forEach((b) => (b.onclick = () => { this.tab = b.dataset.tab; this.render(); }));
    if (this.tab === 'ceg') return this.company();
    if (this.tab === 'szolgalat') return this.duty();
    this.wire();
  },
  wire() {
    let drag = null;
    $$('#inv [data-it]').forEach((el) => {
      el.ondragstart = (e) => { drag = el.dataset.it; e.dataTransfer.setData('text/plain', drag); e.dataTransfer.effectAllowed = 'move'; };
      el.onclick = () => this.detail(el.dataset.it);
    });
    $$('#inv [data-cont]').forEach((el) => {
      el.ondragover = (e) => { e.preventDefault(); el.classList.add('over'); };
      el.ondragleave = () => el.classList.remove('over');
      el.ondrop = (e) => { e.preventDefault(); el.classList.remove('over'); const id = e.dataTransfer.getData('text/plain') || drag; if (id) this.move(id, el.dataset.cont, e.shiftKey); };
    });
    $$('#inv [data-hot]').forEach((el) => {
      el.ondragover = (e) => e.preventDefault();
      el.ondrop = (e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain') || drag; const it = (this.d.items || []).find((i) => i.id === id); if (!it) return; this.hot[N(el.dataset.hot)] = it.code; try { localStorage.setItem(HOT_KEY, JSON.stringify(this.hot)); } catch (x) { /* */ } this.render(); };
    });
  },
  async move(id, toContainerId, whole) {
    const it = (this.d.items || []).find((i) => i.id === id); if (!it || it.containerId === toContainerId) return;
    let qty = N(it.quantity);
    if (qty > 1 && !whole) { const v = await form(`${it.name} mozgatása`, [{ name: 'q', label: `Darabszám (1–${qty})`, type: 'number', min: 1, value: String(qty) }], 'Mozgatás'); if (!v) return; qty = Math.floor(N(v.q)); if (qty < 1 || qty > N(it.quantity)) return toast('Érvénytelen darabszám.', 'error'); }
    try {
      await Intent.run(`mv:${id}:${toContainerId}:${qty}`, (n) => api.ui('inv.transfer', { body: { instanceId: id, quantity: qty, toContainerId, idempotencyKey: n }, nonce: n }));
      toast('Áthelyezve.', 'success'); await this.load();
    } catch (e) { toast(errOf(e), 'error'); }
  },
  async detail(id) {
    const it = (this.d.items || []).find((i) => i.id === id); if (!it) return;
    $('#isel').innerHTML = `<div class="card" style="display:flex;gap:16px;align-items:center;flex-wrap:wrap"><div><b>${esc(it.name)}</b> <span class="mut">${esc(it.category)}</span><br>
      <small class="mut">${it.quantity} db · ${N(it.weightKg).toFixed(2)} kg · állapot ${N(it.conditionPct ?? 100)}% · sorozatszám ${esc(it.serial || '–')}</small></div>
      <div style="display:flex;gap:6px;margin-left:auto"><button class="btn sm gold" data-use>Használat</button><button class="btn sm" data-give>Átadás…</button></div></div>`;
    $('#isel [data-use]').onclick = () => this.use(it);
    $('#isel [data-give]').onclick = () => this.give(it);
  },
  async use(it) {
    try { await Intent.run('use:' + it.id, (n) => (['Étel', 'Ital', 'Egészség'].includes(it.category) ? api.adapter('item.use', { instanceId: it.id }, n) : Promise.reject(new Error('Ez a tárgy nem használható így.'))));
      toast(`${it.name}: felhasználva.`, 'success'); await this.load(); HudSync.once(); }
    catch (e) { toast(errOf(e), 'error'); }
  },
  async give(it) {
    let near = [];
    try { near = (await api.nearby()).items || []; } catch (e) { return toast(errOf(e), 'error'); }
    if (!near.length) return toast('Nincs játékos a közeledben (legfeljebb 5 m).', 'warn');
    const v = await form(`${it.name} átadása`, [{ name: 't', label: 'Közeli személy', type: 'select', options: near.map((p) => [p.src, `Személy #${p.src} – ${String(p.distance).replace('.', ',')} m`]) }, { name: 'q', label: `Darabszám (1–${it.quantity})`, type: 'number', min: 1, value: '1' }], 'Átadás');
    if (!v) return;
    const qty = Math.floor(N(v.q)); if (qty < 1 || qty > N(it.quantity)) return toast('Érvénytelen darabszám.', 'error');
    try { await Intent.run(`give:${it.id}:${v.t}:${qty}`, (n) => api.ui('inv.give', { targetSrc: N(v.t), body: { instanceId: it.id, quantity: qty, idempotencyKey: n }, nonce: n })); toast('Átadva.', 'success'); await this.load(); }
    catch (e) { toast(errOf(e), 'error'); }
  },
  async company() {
    try {
      const mine = listOf(await api.ui('biz.mine'));
      if (!mine.length) { $('#itab').innerHTML = '<div class="empty">Nem vagy vállalkozás tagja.</div>'; return; }
      const b = await api.ui('biz.view', { x: mine[0].publicId || mine[0].public_id || mine[0].id });
      const st = listOf(b.stock || []);
      $('#itab').innerHTML = `<div class="mut" style="margin-bottom:8px">${esc(b.name || '')} – raktárkészlet (a cég jogosultjai kezelik; mozgatás a webes cégkezelőben vagy a munkahelyen)</div>
        ${tbl(['Tétel', 'Telephely', 'Mennyiség'], st.map((s) => `<tr><td>${esc(s.name || s.item)}</td><td>${esc(s.siteName || s.siteId || '')}</td><td>${esc(s.quantity)}</td></tr>`), 'Nincs készlet.')}`;
    } catch (e) { $('#itab').innerHTML = `<div class="err">${esc(errOf(e))}</div>`; }
  },
  async duty() {
    try {
      const a = await api.ui('police.assets'); const items = listOf(a.items || a);
      $('#itab').innerHTML = tbl(['Eszköz', 'Kategória', 'Állapot', ''], items.map((x) => `<tr><td>${esc(x.name_hu || x.name)}</td><td>${esc(x.category || '')}</td><td>${esc(x.statusHu || x.status || '')}</td><td>${x.checkout ? `<button class="btn sm" data-out="${esc(x.code)}">Felvétel</button>` : x.checkoutId ? `<button class="btn sm" data-ret="${esc(x.checkoutId)}">Leadás</button>` : ''}</td></tr>`), 'Nincs szolgálati felszerelés (csak szolgálatban lévő állománynak).');
      $$('#itab [data-out]').forEach((b) => (b.onclick = () => Intent.run('eq:' + b.dataset.out, (n) => api.ui('police.equip.out', { body: { asset: b.dataset.out, idempotencyKey: n }, nonce: n })).then(() => { toast('Felvéve.', 'success'); this.duty(); }).catch((e) => toast(errOf(e), 'error'))));
      $$('#itab [data-ret]').forEach((b) => (b.onclick = () => Intent.run('ret:' + b.dataset.ret, (n) => api.ui('police.equip.return', { x: b.dataset.ret, body: {}, nonce: n })).then(() => { toast('Leadva.', 'success'); this.duty(); }).catch((e) => toast(errOf(e), 'error'))));
    } catch (e) { $('#itab').innerHTML = `<div class="err">${esc(errOf(e))}</div>`; }
  },
  /** gyorselérés 1–5 (FiveM: billentyű; előnézet: gomb) */
  async hotUse(k) { const code = this.hot[k]; if (!code) return; if (!this.d) await this.load(); const it = (this.d.items || []).find((i) => i.code === code); if (it) this.use(it); },
};
