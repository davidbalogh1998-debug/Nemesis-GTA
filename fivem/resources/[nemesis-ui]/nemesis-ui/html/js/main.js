/* NEMESIS UI – indítás és üzenetkezelés (CORE 13.0). */
'use strict';
Hud.load();
Bus.on('chars', (d) => Chars.show(d.list, d.account));
Bus.on('chars:hide', () => Chars.hide());
Bus.on('spawned', (d) => {
  S.char = d.character; Chars.hide();
  api.ui('me').then((m) => { S.perms = m.permissions || []; }).catch(() => null);
  HudSync.start(); Hud.render();
});
Bus.on('who', () => null);
Bus.on('open', (d) => {
  if (!S.char && d.what !== 'hudedit') return;
  if (d.what === 'phone') Phone.open();
  else if (d.what === 'inventory') Inv.open();
  else if (d.what === 'panel') Panels.menu();
  else if (d.what === 'hudedit') Hud.openEditor();
});
Bus.on('close', (d) => { const m = { phone: 'phone', inventory: 'inv', panel: 'panel', hudedit: 'hudedit' }[d.what]; if (m) UI.close(m); });
Bus.on('interact', (d) => Interact.open(d));
Bus.on('focus', (d) => { if (!d.on && UI.stack.length) { UI.stack.forEach((n) => $('#' + n) && $('#' + n).classList.add('hidden')); UI.stack = []; UI.focus = { on: false, owner: null }; window.__nuiFocus = UI.focus; } });

/* ---------- kapcsolat: megszakadás és helyreállás ---------- */
const Conn = {
  down: false,
  set(ok, info) {
    S.conn = { ok, info, at: Date.now() };
    const el = $('#conn');
    if (ok) {
      if (this.down) { this.down = false; el.classList.add('hidden'); toast('A kapcsolat helyreállt.', 'success'); if (S.char) HudSync.once(); }
      return;
    }
    this.down = true; el.classList.remove('hidden');
    el.innerHTML = `<div class="sheet box"><div class="sh"><h2>Megszakadt a kapcsolat a NEMESIS szerverrel</h2></div><div class="sb">
      <p class="mut">A játékállapotod a szerveren biztonságban van – megszakadás alatt nem történik pénz- vagy tárgymozgás. ${info && info.error ? `<br><small class="dim">${esc(info.error)}</small>` : ''}</p>
      <div style="display:flex;gap:8px;justify-content:center;margin-top:14px"><button class="btn gold" id="crec">Újracsatlakozás</button><button class="btn" id="cchk">Állapot ellenőrzése</button></div></div></div>`;
    $('#crec').onclick = () => T.cb('reconnect', {}).then(() => toast('Újracsatlakozás kérve…', 'info')).catch((e) => toast(errOf(e), 'error'));
    $('#cchk').onclick = async () => { try { const r = await api.status(); this.set(!!r.api, r); } catch (e) { this.set(false, { error: errOf(e) }); } };
  },
};
Bus.on('conn', (d) => Conn.set(!!d.ok, d.info));

/* böngészős előnézet: a preview.js tölti be a szimulált játékállapotot és a valódi API-hoz kapcsolódó átvitelt */
if (!IS_FIVEM) { const s = document.createElement('script'); s.src = 'js/preview.js'; document.body.appendChild(s); }
