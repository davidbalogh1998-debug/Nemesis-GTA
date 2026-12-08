/* NEMESIS HUD 2.0 – egységes, testreszabható (méret, pozíció, átlátszóság, megjelenített elemek). Nem zsúfolt: alapból kevés elem látszik,
 * a vitális értékek csak 70% alatt jelennek meg (beállítható). A pénz és a vitális értékek a szerverről (API) jönnek; az életerő, állóképesség, idő,
 * hely és a jármű adatai a játékból (FiveM-natívák). */
'use strict';
const HUD_KEY = 'nemesis.hud.v2';
const HUD_WIDGETS = {
  money: { label: 'Készpénz és bankszámla', x: 'r24', y: 24 },
  vitals: { label: 'Életerő, éhség, szomjúság, energia, fáradtság, állóképesség', x: 24, y: 'b24' },
  loc: { label: 'Magyar helyszínnév', x: 24, y: 'b104' },
  clock: { label: 'Játékbeli idő', x: 'r24', y: 96 },
  comm: { label: 'Kommunikációs állapot (telefon, hang)', x: 'r24', y: 130 },
  job: { label: 'Aktív munka', x: 24, y: 24 },
};
const HUD_PRESETS = {
  minimal: { money: true, vitals: true, loc: true, clock: false, comm: false, job: false },
  alap: { money: true, vitals: true, loc: true, clock: true, comm: true, job: true },
  teljes: { money: true, vitals: true, loc: true, clock: true, comm: true, job: true, vitalsAlways: true },
};
const Hud = {
  cfg: null,
  load() {
    let c = null; try { c = JSON.parse(localStorage.getItem(HUD_KEY) || 'null'); } catch (e) { c = null; }
    this.cfg = Object.assign({ scale: 1, opacity: 1, vitalsAlways: false, pos: {}, show: { ...HUD_PRESETS.alap } }, c || {});
    this.apply();
  },
  save() { try { localStorage.setItem(HUD_KEY, JSON.stringify(this.cfg)); } catch (e) { /* tárolás nem elérhető */ } this.apply(); },
  apply() {
    document.documentElement.style.setProperty('--hud-scale', this.cfg.scale);
    document.documentElement.style.setProperty('--hud-opacity', this.cfg.opacity);
    this.render();
  },
  place(el, key) {
    const p = this.cfg.pos[key] || HUD_WIDGETS[key];
    el.style.left = el.style.right = el.style.top = el.style.bottom = '';
    const sx = String(p.x), sy = String(p.y);
    if (sx.startsWith('r')) { el.style.right = sx.slice(1) + 'px'; el.style.transformOrigin = 'top right'; } else el.style.left = sx + 'px';
    if (sy.startsWith('b')) el.style.bottom = sy.slice(1) + 'px'; else el.style.top = sy + 'px';
  },
  ring(label, pct, color) {
    const p = Math.max(0, Math.min(100, Math.round(N(pct))));
    return `<div class="vb" title="${esc(label)} ${p}%"><div class="ring" style="--p:${p};--c:${color}"><span>${p}</span></div><small>${esc(label)}</small></div>`;
  },
  render() {
    if (!this.cfg) return;
    const root = $('#hud'); const sh = this.cfg.show; const g = S.game || {}; const v = (S.vitals && (S.vitals.vitals || S.vitals)) || {};
    if (!S.char) { root.innerHTML = ''; return; }
    const parts = [];
    if (sh.money) parts.push(['money', `<div class="card money"><div class="c">${S.money ? ft(S.money.cash) : '…'}</div><div class="b">Bank: ${S.money ? ft(S.money.bank) : '…'}</div></div>`]);
    if (sh.vitals) {
      const vals = [['Élet', g.health, 'var(--red)'], ['Éhség', v.hunger, 'var(--orange)'], ['Szomj', v.thirst, 'var(--blue)'], ['Energia', v.energy, 'var(--green)'],
        ['Fáradt', v.fatigue === undefined ? undefined : 100 - N(v.fatigue), '#b08cff'], ['Állók.', g.stamina === undefined ? undefined : 100 - N(g.stamina), 'var(--gold)']];
      const show = vals.filter(([, p]) => p !== undefined && p !== null && (this.cfg.vitalsAlways || this.editing || N(p) < 70));
      if (show.length) parts.push(['vitals', `<div class="card vit">${show.map(([l, p, c]) => this.ring(l, p, c)).join('')}</div>`]);
    }
    if (sh.loc && g.location) parts.push(['loc', `<div class="card loc"><b>${esc(g.location)}</b>${g.street && g.street !== g.location ? `<small>${esc(g.street)}</small>` : ''}</div>`]);
    if (sh.clock && g.time) parts.push(['clock', `<div class="card clock">${esc(g.time)}</div>`]);
    if (sh.comm) {
      const st = (typeof Phone !== 'undefined' && S.phone) ? Phone.state() : null;   // egyetlen helyen értelmezett telefonállapot
      parts.push(['comm', `<div class="card comm"><span>📱 ${st ? (st.number ? esc(st.number) : 'nincs SIM') : '—'}</span><span>🔋 ${st && st.battery !== null ? Math.round(st.battery) + '%' : '—'}</span><span>${g.talking ? '🎙 beszél' : '🎙 —'}</span></div>`]);
    }
    if (sh.job && S.work) {
      const c = (S.work.contracts || S.work.active || []).find((x) => x.status === 'ACTIVE') || (S.work.contracts || [])[0];
      const sh2 = S.work.shift || (S.work.shifts || []).find((x) => !x.ended_at);
      if (c || sh2) parts.push(['job', `<div class="card job">Munka: <b>${esc((c && (c.profession || c.job_name || c.jobName)) || 'munkaviszony')}</b>${sh2 ? ' · <span class="pos">műszakban</span>' : ''}</div>`]);
    }
    root.innerHTML = parts.map(([k, h]) => `<div class="w${this.editing ? ' edit' : ''}" data-w="${k}">${h}</div>`).join('');
    $$('#hud [data-w]').forEach((el) => this.place(el, el.dataset.w));
    if (this.editing) this.enableDrag();
  },
  veh(d) {
    const el = $('#veh'); S.veh = d;
    if (!d.show) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const fuel = d.fuel === null || d.fuel === undefined ? null : Math.round(N(d.fuel) * (N(d.fuel) <= 1 ? 100 : 1));
    const ev = !!d.electric;
    el.innerHTML = `<div class="card" style="min-width:250px">
      <div class="spd">${Math.max(0, Math.round(N(d.kmh)))}</div><div class="unit">km/h · ${d.gear === 0 ? 'R' : esc(d.gear ?? '–')}. fokozat</div>
      <div class="rpm"><i style="width:${Math.round(Math.min(1, N(d.rpm)) * 100)}%"></i></div>
      <div class="row"><span>${ev ? '🔌 Töltöttség' : '⛽ Üzemanyag'}</span><div class="gauge"><i style="width:${fuel ?? 0}%;${(fuel ?? 100) < 15 ? 'background:var(--red)' : ''}"></i></div><b>${fuel === null ? '—' : fuel + '%'}</b></div>
      <div class="row"><span class="belt ${d.belt ? '' : 'off'}">${d.belt ? '🔒 Öv bekapcsolva' : '⚠ Öv nincs bekapcsolva'}</span></div>
      <div class="row"><span>Motor ${N(d.engine)}%</span><span>Karosszéria ${N(d.body)}%</span>${d.odometer !== undefined ? `<span>${N(d.odometer).toLocaleString('hu-HU')} km</span>` : ''}</div>
      <div class="row dim">${esc(d.plate || '')} · ${d.engineOn === false ? 'motor áll' : 'motor jár'}</div></div>`;
  },
  // ---- testreszabás (F7) ----
  editing: false,
  openEditor() {
    this.editing = true; this.render();
    const he = $('#hudedit');
    he.innerHTML = `<div class="sheet he"><div class="sh"><h2>HUD testreszabása</h2><button class="btn sm" data-x>✕</button></div><div class="sb">
      <div class="mut" style="font-size:12px;margin-bottom:8px">Húzd az elemeket a kívánt helyre. A beállítás ezen a gépen tárolódik.</div>
      <label class="fl">Méret: <b id="hsv">${Math.round(this.cfg.scale * 100)}%</b></label><input type="range" min="70" max="140" value="${Math.round(this.cfg.scale * 100)}" id="hscale">
      <label class="fl">Átlátszóság: <b id="hov">${Math.round(this.cfg.opacity * 100)}%</b></label><input type="range" min="30" max="100" value="${Math.round(this.cfg.opacity * 100)}" id="hop">
      <label class="fl">Megjelenített elemek</label>${Object.entries(HUD_WIDGETS).map(([k, w]) => `<label class="kv" style="cursor:pointer"><span>${esc(w.label)}</span><input type="checkbox" data-show="${k}" ${this.cfg.show[k] ? 'checked' : ''} style="width:auto"></label>`).join('')}
      <label class="kv" style="cursor:pointer"><span>Vitális értékek mindig látszódjanak</span><input type="checkbox" id="hva" ${this.cfg.vitalsAlways ? 'checked' : ''} style="width:auto"></label>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px">${Object.keys(HUD_PRESETS).map((p) => `<button class="btn sm" data-preset="${p}">${p}</button>`).join('')}<button class="btn sm red" data-reset>Alaphelyzet</button></div>
    </div></div>`;
    UI.open('hudedit');
    he.querySelector('[data-x]').onclick = () => UI.close('hudedit');
    $('#hscale').oninput = (e) => { this.cfg.scale = N(e.target.value) / 100; $('#hsv').textContent = e.target.value + '%'; this.save(); };
    $('#hop').oninput = (e) => { this.cfg.opacity = N(e.target.value) / 100; $('#hov').textContent = e.target.value + '%'; this.save(); };
    $$('[data-show]', he).forEach((c) => (c.onchange = () => { this.cfg.show[c.dataset.show] = c.checked; this.save(); }));
    $('#hva').onchange = (e) => { this.cfg.vitalsAlways = e.target.checked; this.save(); };
    $$('[data-preset]', he).forEach((b) => (b.onclick = () => { const p = HUD_PRESETS[b.dataset.preset]; this.cfg.show = { ...p }; this.cfg.vitalsAlways = !!p.vitalsAlways; this.save(); UI.close('hudedit'); this.openEditor(); }));
    he.querySelector('[data-reset]').onclick = () => { this.cfg = { scale: 1, opacity: 1, vitalsAlways: false, pos: {}, show: { ...HUD_PRESETS.alap } }; this.save(); UI.close('hudedit'); this.openEditor(); };
  },
  enableDrag() {
    $$('#hud [data-w]').forEach((el) => {
      el.onmousedown = (e) => {
        const r = el.getBoundingClientRect(); const ox = e.clientX - r.left, oy = e.clientY - r.top;
        const mv = (ev) => { el.style.right = el.style.bottom = ''; el.style.left = Math.max(0, ev.clientX - ox) + 'px'; el.style.top = Math.max(0, ev.clientY - oy) + 'px'; };
        const up = (ev) => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up);
          this.cfg.pos[el.dataset.w] = { x: Math.round(Math.max(0, ev.clientX - ox)), y: Math.round(Math.max(0, ev.clientY - oy)) }; this.save(); };
        document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
      };
    });
  },
};
Bus.on('ui:closed', (n) => { if (n === 'hudedit') { Hud.editing = false; Hud.render(); } });
Bus.on('hud:game', (d) => { S.game = Object.assign(S.game || {}, d); Hud.render(); });
Bus.on('hud:veh', (d) => Hud.veh(d));
Bus.on('hud:belt', (d) => { if (S.veh) { S.veh.belt = d.on; Hud.veh(S.veh); } });
Bus.on('hud:server', (d) => { if (d.state && d.state.money) S.money = d.state.money; Hud.render(); });
Bus.on('prompt', (d) => { const p = $('#prompt'); if (d.text) { p.textContent = d.text; p.classList.remove('hidden'); } else p.classList.add('hidden'); });

/** HUD-adatok frissítése a szerverről (pénz, vitális értékek, munka, telefon) – csak megjelenítés */
const HudSync = {
  timer: null,
  async once() {
    if (!S.char) return;
    const [m, v, w, p] = await Promise.allSettled([api.ui('hud.money'), api.ui('hud.vitals'), api.ui('hud.work'), api.ui('phone.home')]);
    if (m.status === 'fulfilled') { const s = m.value || {}; S.money = { cash: s.cash ?? (s.accounts || []).find((a) => a.kind === 'CASH')?.balance ?? 0, bank: s.bank ?? s.account ?? (s.accounts || []).find((a) => a.kind === 'BANK' || a.kind === 'CHECKING')?.balance ?? 0 }; }
    if (v.status === 'fulfilled') S.vitals = v.value;
    if (w.status === 'fulfilled') S.work = w.value;
    if (p.status === 'fulfilled') S.phone = p.value;
    Hud.render();
  },
  start() { this.stop(); this.once(); this.timer = setInterval(() => this.once(), 15000); },
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; },
};
