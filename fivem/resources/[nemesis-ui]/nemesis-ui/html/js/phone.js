/* NEMESIS Phone 2.0 – a meglévő IC telefonrendszer játékbeli felülete (CORE 13.0).
 * Csak virtuális NMS-számok; valódi telefonszám nincs. Hanghívás csak ellenőrzött hangszolgáltatással – egyébként a hívás csak jelzés.
 * Csak IC adatok: az OOC NEMESIS Connect (chat) nem érhető el innen. Minden művelet a telefon szabályai szerint (akkumulátor, SIM, hálózat) a szerveren dől el. */
'use strict';
const APPS = [
  ['telefon', 'Telefon', '📞'], ['uzenetek', 'Üzenetek', '💬'], ['nevjegyek', 'Névjegyek', '👤'], ['bank', 'Mobilbank', '🏦'],
  ['terkep', 'Térkép', '🗺'], ['taxi', 'Taxi', '🚕'], ['mento', 'Autómentő', '🛻'], ['allas', 'Álláskereső', '💼'],
  ['fuvar', 'Fuvarbörze', '🚚'], ['piac', 'Piactér', '🛒'], ['ugyfelkapu', 'Ügyfélkapu', '🏛'], ['112', 'Segélyhívó', '🚨'],
  ['hirek', 'Hírek', '📰'], ['ceg', 'Vállalkozások', '🏢'], ['jarmu', 'Járműveim', '🚗'], ['ingatlan', 'Ingatlanjaim', '🏠'], ['beallitas', 'Beállítások', '⚙'],
];
const Phone = {
  app: null, view: null, data: {},
  open() { UI.open('phone'); this.home(); },
  shell(title, body, back = true) {
    const g = S.game || {}; const ph = this.state();
    $('#phone').innerHTML = `<div class="ps"><div class="pbar"><span>${esc(g.time || new Date().toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' }))}</span>
      <span>${ph.number ? esc(ph.number) : 'nincs SIM'} · 🔋${ph.battery !== null ? Math.round(ph.battery) + '%' : '—'}</span></div>
      <div class="pbody">${title ? `<div class="ph">${back ? '<button class="btn sm" data-home>‹</button>' : ''}<h3>${esc(title)}</h3></div>` : ''}<div id="pv">${body}</div></div>
      <div class="pnav" data-homebar title="Kezdőképernyő"></div></div>`;
    const h = $('#phone [data-home]'); if (h) h.onclick = () => this.home();
    $('#phone [data-homebar]').onclick = () => this.home();
  },
  state() {
    const s = S.phone || {}; const p = s.phone || (s.phones && s.phones[0]) || s;
    return { number: (p && (p.number || (p.sim && p.sim.number))) || null, battery: p && p.battery !== undefined ? N(p.battery) : null, raw: s };
  },
  home() {
    this.app = null;
    const unread = N((S.phone && (S.phone.unread || (S.phone.notifications || []).filter((n) => !n.read_at).length)) || 0);
    this.shell(null, `<div style="text-align:center;padding:18px 0 6px"><div style="font-size:42px;font-weight:800">${esc((S.game && S.game.time) || '')}</div>
      <div class="mut">${esc(S.char ? S.char.name : '')}${unread ? ` · <span class="gold">${unread} új értesítés</span>` : ''}</div></div>
      <div class="apps">${APPS.map(([k, n, ic]) => `<button class="app" data-app="${k}"><i>${ic}</i>${esc(n)}</button>`).join('')}</div>`, false);
    $$('#phone [data-app]').forEach((b) => (b.onclick = () => this.go(b.dataset.app)));
  },
  async go(app) {
    this.app = app; const name = (APPS.find((a) => a[0] === app) || [, app])[1];
    this.shell(name, '<div class="load">Betöltés…</div>');
    try { await (this.apps[app] || (() => { throw new Error('Nincs ilyen alkalmazás.'); })).call(this); }
    catch (e) { $('#pv').innerHTML = `<div class="err" style="padding:12px 0">${esc(errOf(e))}</div><button class="btn sm" data-retry>Újra</button>`; $('#pv [data-retry]').onclick = () => this.go(app); }
  },
  list(items, fn, empty = 'Nincs adat.') { return items.length ? items.map(fn).join('') : `<div class="empty">${esc(empty)}</div>`; },
  bind(sel, fn) { $$(sel, $('#pv')).forEach((el) => (el.onclick = () => fn(el.dataset, el))); },
  async act(key, label, fn) {
    try { const r = await Intent.run(key, fn); toast(label, 'success'); return r; } catch (e) { toast(errOf(e), 'error'); throw e; }
  },
  apps: {
    async telefon() {
      const r = await api.ui('phone.calls'); const calls = listOf(r);
      $('#pv').innerHTML = `<label class="fl">Hívandó NMS-szám</label><div style="display:flex;gap:6px"><input id="dial" placeholder="pl. 06 20 123 4567" maxlength="20"><button class="btn gold" id="call">Hívás</button></div>
        <div class="mut" style="font-size:11.5px;margin:8px 0">Hang csak ellenőrzött hangszolgáltatás esetén. Ennek hiányában a hívás jelzésként jut el.</div>
        <div class="fl">Hívásnapló</div>${this.list(calls, (c) => `<div class="li">${c.direction === 'OUT' ? '↗' : '↙'} <b>${esc(c.name || c.number || c.peer || '')}</b><br><small>${fdate(c.started_at || c.at)} · ${esc(c.status || '')}</small></div>`, 'Még nem volt hívás.')}`;
      $('#call').onclick = () => this.act('call', 'Hívás indítva.', async (nonce) => {
        const res = await api.ui('phone.call', { body: { to: $('#dial').value.trim() }, nonce });
        if (res && res.voice === false) toast('Hang nincs beállítva – a hívás csak jelzés.', 'warn');
        return res;
      }).catch(() => null);
    },
    async uzenetek() {
      const th = listOf(await api.ui('phone.threads'));
      $('#pv').innerHTML = `<button class="btn sm gold" id="newsms">Új üzenet</button>${this.list(th, (t) => `<div class="li" data-th="${esc(t.id)}" style="cursor:pointer"><b>${esc(t.title || t.name || (t.participants || []).join(', '))}</b><br><small>${esc((t.last_body || t.lastBody || '').slice(0, 60))} · ${fdate(t.updated_at || t.last_at)}</small></div>`, 'Nincs üzenet.')}`;
      $('#newsms').onclick = async () => { const v = await form('Új üzenet', [{ name: 'to', label: 'Címzett NMS-száma' }, { name: 'body', label: 'Üzenet', type: 'textarea', max: 500 }], 'Küldés'); if (v) this.act('sms:' + v.to, 'Üzenet elküldve.', (n) => api.ui('phone.sms', { body: { to: [v.to], body: v.body, clientId: n }, nonce: n })).then(() => this.go('uzenetek')).catch(() => null); };
      $$('[data-th]', $('#pv')).forEach((el) => (el.onclick = () => this.thread(el.dataset.th)));
    },
    async nevjegyek() {
      const cs = listOf(await api.ui('phone.contacts'));
      $('#pv').innerHTML = `<button class="btn sm gold" id="addc">Új névjegy</button>${this.list(cs, (c) => `<div class="li"><b>${esc(c.name)}</b> <small>${esc(c.number)}</small><button class="btn sm red" style="float:right" data-rm="${esc(c.id)}">Törlés</button></div>`, 'Nincs névjegy.')}`;
      $('#addc').onclick = async () => { const v = await form('Új névjegy', [{ name: 'name', label: 'Név' }, { name: 'number', label: 'NMS-szám' }], 'Mentés'); if (v) this.act('ct:' + v.number, 'Névjegy mentve.', (n) => api.ui('phone.contact.add', { body: { name: v.name, number: v.number }, nonce: n })).then(() => this.go('nevjegyek')).catch(() => null); };
      this.bind('[data-rm]', (d) => this.act('ctrm:' + d.rm, 'Névjegy törölve.', (n) => api.ui('phone.contact.remove', { x: d.rm, nonce: n })).then(() => this.go('nevjegyek')).catch(() => null));
    },
    async bank() {
      const b = await api.ui('phone.bank');
      // a mobilbank csak banki termékeket mutat; a tisztázatlan készpénz nem banki termék (a táskában/kasszában kezelt)
      const ACC_HU = { CASH: 'Készpénz', CHECKING: 'Bankszámla', SAVINGS: 'Megtakarítás' };
      const acc = listOf(b.accounts || b).filter((a) => a.kind !== 'DIRTY_CASH').map((a) => ({ ...a, name: ACC_HU[a.kind] || a.name || a.kind })); const hist = listOf(b.history || b.transactions || []);
      $('#pv').innerHTML = `${acc.map((a) => kv(a.name || a.kind, ft(a.balance))).join('')}<button class="btn gold" id="tr" style="width:100%;margin:12px 0">Átutalás</button>
        <div class="fl">Legutóbbi tételek</div>${this.list(hist.slice(0, 15), (h) => `<div class="li"><b class="${N(h.amount) < 0 ? 'neg' : 'pos'}">${ft(h.amount)}</b> <small>${esc(h.memo || h.typeHu || h.type || '')} · ${fdate(h.created_at || h.at)}</small></div>`, 'Nincs tétel.')}`;
      $('#tr').onclick = async () => {
        const v = await form('Átutalás', [{ name: 'to', label: 'Címzett (NMS-szám vagy NB-azonosító)' }, { name: 'amount', label: 'Összeg (NFt)', type: 'number', min: 1 }, { name: 'reference', label: 'Közlemény' }], 'Átutalás');
        if (!v) return;
        if (!/^\d{1,12}$/.test(String(v.amount))) return toast('Pozitív egész összeg kell.', 'error');
        if (!(await confirmBox('Átutalás megerősítése', `${ft(v.amount)} → ${v.to}`))) return;
        this.act('tr:' + v.to + ':' + v.amount, 'Átutalás teljesítve.', (n) => api.ui('phone.bank.transfer', { body: { to: v.to, amount: String(v.amount), reference: v.reference, idempotencyKey: n }, nonce: n })).then(() => this.go('bank')).catch(() => null);
      };
    },
    async terkep() {
      const r = await api.ui('phone.app', { x: 'map' }); const items = listOf(r);
      $('#pv').innerHTML = `${r.waypoint ? kv('Útvonalpont', esc(r.waypoint.name)) : ''}<input id="mq" placeholder="Keresés…" style="margin:6px 0">
        <div id="ml">${this.list(items.slice(0, 60), (l) => `<div class="li" data-wp="${esc(l.id)}" style="cursor:pointer"><b>${esc(l.name)}</b><br><small>${esc(l.address || l.district || l.type)}</small></div>`)}</div>`;
      $('#mq').oninput = (e) => { const q = e.target.value.toLowerCase(); $$('#ml [data-wp]').forEach((el) => (el.style.display = el.textContent.toLowerCase().includes(q) ? '' : 'none')); };
      this.bind('[data-wp]', (d) => this.act('wp', 'Útvonalpont beállítva.', (n) => api.ui('phone.waypoint', { body: { locationId: d.wp }, nonce: n })).catch(() => null));
    },
    async taxi() {
      const r = listOf(await api.ui('phone.taxi'));
      $('#pv').innerHTML = `<button class="btn gold" id="tx" style="width:100%">Taxi rendelése</button><div class="fl">Fuvaraim</div>${this.list(r, (t) => `<div class="li"><b>${esc(t.public_id || t.id)}</b> <span class="tag">${esc(t.status)}</span><br><small>${esc(t.pickup_text || t.from || '')} → ${esc(t.dropoff_text || t.to || '')}</small>${['REQUESTED', 'ASSIGNED'].includes(t.status) ? `<button class="btn sm red" style="float:right" data-cx="${esc(t.public_id || t.id)}">Lemondás</button>` : ''}</div>`, 'Nincs fuvar.')}`;
      $('#tx').onclick = async () => { const v = await form('Taxi rendelése', [{ name: 'from', label: 'Honnan' }, { name: 'to', label: 'Hová' }], 'Rendelés'); if (v) this.act('taxi', 'Taxi megrendelve.', (n) => api.ui('phone.taxi.order', { body: { from: v.from, to: v.to }, nonce: n })).then(() => this.go('taxi')).catch(() => null); };
      this.bind('[data-cx]', (d) => this.act('txc:' + d.cx, 'Fuvar lemondva.', (n) => api.ui('phone.taxi.cancel', { x: d.cx, body: { action: 'CANCEL' }, nonce: n })).then(() => this.go('taxi')).catch(() => null));
    },
    async mento() {
      const r = listOf(await api.ui('tow.list')); const vs = listOf(await api.ui('veh.mine').catch(() => []));
      $('#pv').innerHTML = `<button class="btn gold" id="tw" style="width:100%">Autómentő hívása</button>${this.list(r, (t) => `<div class="li"><b>${esc(t.plate || '')}</b> <span class="tag">${esc(t.status)}</span><br><small>${esc(t.destination_text || t.destination || '')}</small></div>`, 'Nincs mentés.')}`;
      $('#tw').onclick = async () => {
        const v = await form('Autómentő', [{ name: 'plate', label: 'Jármű', type: 'select', options: vs.map((x) => [x.plate, `${x.plate} – ${x.model?.name || x.model_name || ''}`]) }, { name: 'company', label: 'Mentő cég azonosítója (NB-…/C-…)' }, { name: 'destination', label: 'Cél', type: 'select', options: [['SERVICE', 'Szerviz'], ['ADDRESS', 'Cím']] }, { name: 'destinationText', label: 'Cím (ha nem szerviz)' }], 'Hívás');
        if (v) this.act('tow:' + v.plate, 'Autómentő értesítve.', (n) => api.ui('tow.order', { body: { plate: v.plate, company: v.company, destination: v.destination, destinationText: v.destinationText || undefined, via: 'PHONE' }, nonce: n })).then(() => this.go('mento')).catch(() => null);
      };
    },
    async allas() {
      const r = listOf(await api.ui('jobs.postings'));
      $('#pv').innerHTML = this.list(r, (p) => `<div class="li"><b>${esc(p.title || p.profession || p.job_name)}</b><br><small>${esc(p.business_name || p.employer || '')} · ${p.rate ? ft(p.rate) : ''}</small><button class="btn sm" style="float:right" data-ap="${esc(p.publicId || p.public_id || p.id)}">Jelentkezés</button></div>`, 'Nincs meghirdetett állás.');
      this.bind('[data-ap]', (d) => this.act('ap:' + d.ap, 'Jelentkezés elküldve.', (n) => api.ui('jobs.apply', { x: d.ap, body: {}, nonce: n })).catch(() => null));
    },
    async fuvar() {
      const r = await api.ui('freight.list'); const items = listOf(r.items || r.orders || r);
      $('#pv').innerHTML = this.list(items, (f) => `<div class="li"><b>${esc(f.public_id || f.id)}</b> <span class="tag">${esc(f.status || '')}</span><br><small>${esc(f.from_text || f.origin || '')} → ${esc(f.to_text || f.destination || '')} · ${f.price || f.fee ? ft(f.price || f.fee) : ''}</small></div>`, 'Nincs fuvar.');
    },
    async piac() {
      const r = listOf(await api.ui('market.listings'));
      $('#pv').innerHTML = this.list(r, (l) => `<div class="li"><b>${esc(l.title)}</b> <span class="gold">${ft(l.price)}</span><br><small>${esc(l.asset_type || l.type || '')} · ${esc(l.quantity ?? '')} db</small>
        <div style="margin-top:6px;display:flex;gap:6px"><button class="btn sm gold" data-buy="${esc(l.public_id || l.id)}" data-p="${esc(l.price)}">Megveszem</button><button class="btn sm" data-of="${esc(l.public_id || l.id)}">Ajánlat</button></div></div>`, 'Nincs hirdetés.');
      this.bind('[data-buy]', async (d) => { if (await confirmBox('Vásárlás', `Megveszed ${ft(d.p)}-ért?`)) this.act('buy:' + d.buy, 'Megvásárolva.', (n) => api.ui('market.buy', { x: d.buy, body: { idempotencyKey: n }, nonce: n })).then(() => this.go('piac')).catch(() => null); });
      this.bind('[data-of]', async (d) => { const v = await form('Ajánlat', [{ name: 'amount', label: 'Ajánlott összeg (NFt)', type: 'number', min: 1 }], 'Ajánlat küldése'); if (v) this.act('of:' + d.of, 'Ajánlat elküldve.', (n) => api.ui('market.offer', { x: d.of, body: { amount: String(v.amount) }, nonce: n })).catch(() => null); });
    },
    async ugyfelkapu() {
      const g = await api.ui('phone.app', { x: 'gov' });
      const docs = listOf(g.documents); const fines = listOf(g.fines);
      $('#pv').innerHTML = `<div class="fl">Okmányaim</div>${this.list(docs, (d) => `<div class="li"><b>${esc(d.type_name || d.typeHu || d.type_code)}</b> <span class="tag ${d.status === 'VALID' ? 'g' : 'o'}">${esc(d.status)}</span><br><small>${esc(d.public_id || '')} · lejár: ${fdate(d.expires_at)}</small></div>`, 'Nincs okmány.')}
        <div class="fl">Bírságaim</div>${this.list(fines, (f) => `<div class="li"><b>${ft(f.amount)}</b> <span class="tag ${f.status === 'PAID' ? 'g' : 'r'}">${esc(f.status)}</span><br><small>${esc(f.reason || f.law_title || '')}</small></div>`, 'Nincs bírság.')}
        <button class="btn sm gold" id="apply" style="margin-top:10px">Okmány igénylése</button>`;
      $('#apply').onclick = async () => { const t = listOf(await api.ui('gov.doctypes')); const v = await form('Okmány igénylése', [{ name: 'type', label: 'Típus', type: 'select', options: t.map((x) => [x.code, `${x.name} – ${ft(x.fee)}`]) }], 'Igénylés'); if (v) this.act('gov:' + v.type, 'Kérelem benyújtva.', (n) => api.ui('gov.apply', { body: { typeCode: v.type, idempotencyKey: n }, nonce: n })).catch(() => null); };
    },
    async '112'() {
      $('#pv').innerHTML = `<div class="mut" style="font-size:12px">A segélyhívás helyét a szerver a hitelesített pozíciódból határozza meg.</div>
        <label class="fl">Szolgálat</label><select id="svc"><option value="POLICE">Rendőrség</option><option value="EMS">Mentők</option><option value="FIRE">Tűzoltóság</option></select>
        <label class="fl">Mi történt?</label><textarea id="desc" rows="4" maxlength="500"></textarea><button class="btn red" id="s112" style="width:100%;margin-top:10px">Hívás: 112</button>`;
      $('#s112').onclick = () => this.act('112', 'Segélyhívás továbbítva.', (n) => api.ui('phone.112', { body: { service: $('#svc').value, description: $('#desc').value.trim() }, nonce: n })).catch(() => null);
    },
    async hirek() {
      const r = listOf(await api.ui('news.list'));
      $('#pv').innerHTML = this.list(r, (a) => `<div class="li" data-ar="${esc(a.public_id || a.id)}" style="cursor:pointer"><b>${esc(a.title)}</b><br><small>${esc(a.outlet || a.outlet_name || '')} · ${fdate(a.published_at || a.created_at)}</small></div>`, 'Nincs hír.');
      this.bind('[data-ar]', async (d) => { const a = await api.ui('news.article', { x: d.ar }); $('#pv').innerHTML = `<h3>${esc(a.title)}</h3><div class="mut" style="margin:6px 0">${esc(a.outlet || '')}</div><div style="white-space:pre-wrap;font-size:13px;user-select:text">${esc(a.body || a.content || '')}</div>`; });
    },
    async ceg() {
      const r = await api.ui('phone.app', { x: 'business' }); const items = listOf(r);
      $('#pv').innerHTML = this.list(items, (b) => `<div class="li"><b>${esc(b.name)}</b> <span class="tag">${esc(b.form || '')}</span><br><small>${b.manager ? 'vezető' : 'tag'} · ${esc(b.sharePct)}%${b.balance !== null && b.balance !== undefined ? ' · ' + ft(b.balance) : ''}</small></div>`, 'Nem vagy vállalkozás tagja.');
    },
    async jarmu() {
      const r = listOf(await api.ui('veh.mine'));
      $('#pv').innerHTML = this.list(r, (v) => `<div class="li"><b>${esc(v.plate)}</b> ${esc(v.model?.name || v.model_name || '')}<br><small>${esc(v.statusHu || v.status || '')} · ${v.odometer_km !== undefined ? N(v.odometer_km).toLocaleString('hu-HU') + ' km' : ''}</small>
        <button class="btn sm" style="float:right" data-lock="${esc(v.id || v.public_id)}">Zár / nyit</button></div>`, 'Nincs járműved.');
      this.bind('[data-lock]', (d) => this.act('lock:' + d.lock, 'Zár állapota módosítva.', (n) => api.ui('veh.lock', { x: d.lock, body: {}, nonce: n })).catch(() => null));
    },
    async ingatlan() {
      const [p, l] = await Promise.all([api.ui('prop.mine'), api.ui('prop.leases').catch(() => [])]);
      $('#pv').innerHTML = `<div class="fl">Tulajdon</div>${this.list(listOf(p), (x) => `<div class="li"><b>${esc(x.name || x.public_id)}</b><br><small>${esc(x.address || x.district || '')}</small></div>`, 'Nincs ingatlanod.')}
        <div class="fl">Bérlemények</div>${this.list(listOf(l), (x) => `<div class="li"><b>${esc(x.name || x.property || x.public_id)}</b> <span class="tag">${esc(x.role || x.status || '')}</span></div>`, 'Nincs bérlemény.')}`;
    },
    async beallitas() {
      const st = this.state();
      $('#pv').innerHTML = `${kv('NMS-szám', esc(st.number || 'nincs SIM'))}${kv('Akkumulátor', st.battery !== null ? Math.round(st.battery) + '%' : '—')}
        ${kv('Hang', 'csak ellenőrzött hangszolgáltatással')}${kv('IC / OOC', 'a telefon csak IC; a közösségi chat a weben')}
        <label class="kv" style="cursor:pointer"><span>Ne zavarjanak</span><input type="checkbox" id="dnd" style="width:auto"></label>
        <button class="btn" id="hud" style="width:100%;margin-top:10px">HUD testreszabása (F7)</button>`;
      $('#dnd').onchange = (e) => this.act('dnd', 'Beállítás mentve.', (n) => api.ui('phone.settings', { body: { dnd: e.target.checked }, nonce: n })).catch(() => null);
      $('#hud').onclick = () => { UI.close('phone'); Hud.openEditor(); };
    },
  },
  async thread(id) {
    const r = await api.ui('phone.thread', { x: id }); const msgs = listOf(r.messages || r);
    $('#pv').innerHTML = `<div style="display:flex;flex-direction:column;gap:6px">${msgs.map((m) => `<div style="align-self:${m.mine || m.direction === 'OUT' ? 'flex-end' : 'flex-start'};max-width:80%;background:${m.mine || m.direction === 'OUT' ? 'rgba(216,173,86,.16)' : 'rgba(255,255,255,.06)'};padding:7px 10px;border-radius:12px;font-size:13px;user-select:text">${esc(m.body)}<br><small class="dim">${fdate(m.created_at)}</small></div>`).join('')}</div>
      <div style="display:flex;gap:6px;margin-top:10px"><input id="rep" maxlength="500" placeholder="Válasz…"><button class="btn gold" id="snd">Küld</button></div>`;
    $('#snd').onclick = () => { const b = $('#rep').value.trim(); if (!b) return; this.act('rep:' + id, 'Elküldve.', (n) => api.ui('phone.sms', { body: { threadId: id, body: b, clientId: n }, nonce: n })).then(() => this.thread(id)).catch(() => null); };
  },
};
Bus.on('ui:closed', (n) => { if (n === 'phone') Phone.app = null; });
