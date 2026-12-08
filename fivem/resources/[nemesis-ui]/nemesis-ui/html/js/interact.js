/* NEMESIS interakciós menü 2.0 (CORE 13.0) – egységes menü a közeli dolgokhoz. A lehetőségeket a kontextus adja (közeli pont, jármű, játékos),
 * a végrehajtást MINDIG a szerver végzi és ellenőrzi (pozíció, jogosultság, tulajdon, idempotencia). */
'use strict';
const POINT_ACTIONS = {
  BANK: [['bank.deposit', '💵 Befizetés a bankszámlára', 'amount'], ['bank.withdraw', '💳 Készpénzfelvétel', 'amount'], ['bank.summary', '📄 Egyenleg és tételek']],
  ATM: [['bank.withdraw', '💳 Készpénzfelvétel', 'amount'], ['bank.summary', '📄 Egyenleg']],
  GROCERY: [['shop', '🛒 Vásárlás']],
  FUEL: [['fuel', '⛽ Tankolás']],
  POLICE: [['duty.start', '🟢 Szolgálat kezdése'], ['duty.end', '🔴 Szolgálat vége'], ['panel:mdt', '🖥 MDT-tablet']],
  TAXI_DEPOT: [['duty.start', '🟢 Műszak kezdése'], ['duty.end', '🔴 Műszak vége'], ['panel:taxi', '🚕 Taxis kezelőfelület']],
  TRUCK_DEPOT: [['duty.start', '🟢 Műszak kezdése'], ['duty.end', '🔴 Műszak vége'], ['panel:fuvar', '🚚 Fuvarlista']],
  DEALER: [['panel:autohaz', '🚗 Autókereskedés']], GARAGE: [['legacy', '🅿 Garázs']], VEH_SPAWN: [['legacy', '🅿 Garázs']], ROBBERY: [['panel:bunozes', '🎲 Virtuális esemény']],
};
const Interact = {
  ctx: null,
  async open(ctx) {
    this.ctx = ctx || {}; UI.open('interact');
    const p = this.ctx.point; const v = this.ctx.vehicle;
    const sec = [];
    if (p) sec.push(['Helyszín: ' + (p.label || p.kind), (POINT_ACTIONS[p.kind] || [['legacy', 'Lehetőségek']]).map(([a, l, f]) => ({ a, l, f }))]);
    if (p && p.world) sec.push(['Épület / ajtó', [{ a: 'world.use', l: '🚪 Belépés / szolgáltatás' }]]);
    if (v) sec.push(['Jármű: ' + (v.plate || ''), [{ a: 'veh.lock', l: v.locked ? '🔓 Kinyitás' : '🔒 Bezárás' }, { a: 'veh.trunk', l: '🧳 Csomagtartó' }]]);
    sec.push(['Személyek a közelben', [{ a: 'players', l: '🧍 Közeli játékosok…' }]]);
    sec.push(['Egyéb', [{ a: 'ems', l: '🚑 Egészségügyi események (szolgálatban)' }, { a: 'housing', l: '🏠 Ingatlanom tárolója' }, { a: 'inv', l: '🎒 Tárgylista' }]]);
    this.draw('Interakció', sec);
  },
  draw(title, sections) {
    $('#interact').innerHTML = `<div class="sheet menu"><div class="sh"><h2>${esc(title)}</h2><button class="btn sm" data-x>✕</button></div><div class="sb" style="padding:6px">
      ${sections.map(([h, items]) => `<div class="msec">${esc(h)}</div>${items.map((it, i) => `<button class="mi" data-a="${esc(it.a)}" data-f="${esc(it.f || '')}" data-i="${i}" ${it.data ? `data-d='${esc(JSON.stringify(it.data))}'` : ''}>${esc(it.l)}</button>`).join('')}`).join('')}</div></div>`;
    $('#interact [data-x]').onclick = () => UI.close('interact');
    $$('#interact [data-a]').forEach((b) => (b.onclick = () => this.run(b.dataset.a, b.dataset.f, b.dataset.d ? JSON.parse(b.dataset.d) : null)));
    const f = $('#interact .mi'); if (f) f.focus();
  },
  async run(a, field, data) {
    const p = this.ctx.point;
    try {
      if (a.startsWith('panel:')) { UI.close('interact'); return Panels.open(a.slice(6)); }
      if (a === 'legacy') { UI.close('interact'); return T.cb('interact', { kind: 'legacy', point: p }); }
      if (a === 'inv') { UI.close('interact'); return Inv.open(); }
      if (a === 'bank.summary') { const r = await api.adapter('bank.summary', {}); return this.show('Egyenleg', (r.summary.accounts || []).map((x) => kv(x.name, ft(x.balance))).join('')); }
      if (field === 'amount') {
        const v = await form(a === 'bank.deposit' ? 'Befizetés' : 'Készpénzfelvétel', [{ name: 'amount', label: 'Összeg (NFt)', type: 'number', min: 1 }], 'Mehet'); if (!v) return;
        if (!/^\d{1,12}$/.test(String(v.amount))) return toast('Pozitív egész összeg kell.', 'error');
        await Intent.run(`${a}:${v.amount}`, (n) => api.adapter(a, { amount: String(v.amount) }, n)); toast('Teljesítve.', 'success'); HudSync.once(); return UI.close('interact');
      }
      if (a === 'shop') {
        const r = await api.adapter('shop.list', {}); const items = r.items || [];
        return this.draw('Bolt – ' + (p ? p.label : ''), [['Kínálat (a szerver árai)', items.map((x) => ({ a: 'shop.buy', l: `${x.name} – ${ft(x.price ?? x.base_price)}`, data: { itemCode: x.code } }))]]);
      }
      if (a === 'shop.buy') {
        const v = await form('Mennyiség', [{ name: 'q', label: 'Darab (1–10)', type: 'number', min: 1, value: '1' }], 'Vásárlás'); if (!v) return;
        const q = Math.floor(N(v.q)); if (q < 1 || q > 10) return toast('1–10 darab.', 'error');
        await Intent.run(`buy:${data.itemCode}:${q}`, (n) => api.adapter('shop.buy', { itemCode: data.itemCode, quantity: q }, n)); toast('Megvásárolva.', 'success'); HudSync.once(); return;
      }
      if (a === 'fuel') {
        const v = await form('Tankolás', [{ name: 'liters', label: 'Liter (az árat és a tank méretét a szerver ellenőrzi)', type: 'number', min: 1 }], 'Tankolás'); if (!v) return;
        const l = Math.floor(N(v.liters)); if (l < 1 || l > 200) return toast('1–200 liter.', 'error');
        const r = await Intent.run('fuel:' + l, (n) => api.fuel({ liters: l }, n)); toast(`Tankolva: ${r.liters ?? ''} l · ${ft(r.paid)}`, 'success'); HudSync.once(); return UI.close('interact');
      }
      if (a === 'duty.start' || a === 'duty.end') { await Intent.run(a, (n) => api.adapter(a, {}, n)); toast(a === 'duty.start' ? 'Szolgálatban.' : 'Szolgálat vége.', 'success'); HudSync.once(); return UI.close('interact'); }
      if (a === 'world.use') { const r = await Intent.run('world', (n) => api.adapter('hu.world.use', { code: p.world }, n)); toast(r.message || 'Rendben.', 'success'); return UI.close('interact'); }
      if (a === 'veh.lock' || a === 'veh.trunk') {
        const mine = listOf(await api.ui('veh.mine')); const v = mine.find((x) => String(x.plate).replace(/\s/g, '') === String(this.ctx.vehicle.plate || '').replace(/\s/g, ''));
        if (!v) return toast('Ez nem a te járműved (vagy nincs hozzá kulcsod).', 'error');
        if (a === 'veh.lock') { await Intent.run('lock:' + v.id, (n) => api.ui('veh.lock', { x: v.id || v.public_id, body: {}, nonce: n })); toast('Zár állapota módosítva.', 'success'); return UI.close('interact'); }
        UI.close('interact'); return Inv.open('VEHICLE:' + v.plate);
      }
      if (a === 'players') {
        const near = (await api.nearby()).items || [];
        if (!near.length) return toast('Nincs játékos a közeledben.', 'warn');
        const onDuty = S.work && (S.work.policeOnDuty || S.work.duty);
        return this.draw('Közeli személyek', near.map((x) => [`Személy #${x.src} · ${String(x.distance).replace('.', ',')} m`, [
          { a: 'give', l: '🎁 Tárgy átadása…', data: { src: x.src } },
          ...(onDuty !== false ? [{ a: 'police.idcheck', l: '🪪 Igazoltatás (rendőr, szolgálatban)', data: { src: x.src } }, { a: 'police.fine', l: '🧾 Helyszíni bírság (rendőr)', data: { src: x.src } }] : []),
        ]]));
      }
      if (a === 'give') { UI.close('interact'); await Inv.open(); return toast('Válaszd ki a tárgyat, majd „Átadás…”.', 'info'); }
      if (a === 'police.idcheck') { const r = await Intent.run('idc:' + data.src, (n) => api.police('police.idcheck', data.src, { reason: 'Igazoltatás közterületen' }, n)); return this.show('Igazoltatás', kv('Intézkedés', esc(r.public_id || r.id || 'megnyitva')) + kv('Állapot', esc(r.status || ''))); }
      if (a === 'police.fine') {
        const v = await form('Helyszíni bírság', [{ name: 'lawCode', label: 'Jogszabályi kód (MDT → jogszabályok)' }, { name: 'amount', label: 'Összeg (NFt)', type: 'number', min: 1 }, { name: 'reason', label: 'Indoklás' }], 'Kiszabás'); if (!v) return;
        await Intent.run('fine:' + data.src, (n) => api.police('police.fine', data.src, { lawCode: v.lawCode, amount: String(v.amount), reason: v.reason }, n)); toast('Bírság kiszabva.', 'success'); return UI.close('interact');
      }
      if (a === 'ems') { UI.close('interact'); return Panels.open('mento'); }
      if (a === 'housing') { UI.close('interact'); return Panels.open('ingatlan'); }
    } catch (e) { toast(errOf(e), 'error'); }
  },
  show(title, html) { $('#interact').innerHTML = `<div class="sheet menu"><div class="sh"><h2>${esc(title)}</h2><button class="btn sm" data-x>✕</button></div><div class="sb">${html}</div></div>`; $('#interact [data-x]').onclick = () => UI.close('interact'); },
};
