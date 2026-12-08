/* NEMESIS szakmai felületek (CORE 13.0) – egységes NUI-komponens a MEGLÉVŐ modulokhoz. Második üzleti logika nincs: minden lista és művelet
 * a meglévő API-végpontot hívja (ui-ops.ts engedélylista), a jogosultságot a végpont ellenőrzi; a felület a jogosultság hiányát megjeleníti. */
'use strict';
const rowsOf = (r, ...keys) => { for (const k of keys) if (r && Array.isArray(r[k])) return r[k]; return listOf(r); };
const st = (s) => `<span class="tag ${/ACTIVE|VALID|DONE|PAID|OK|ON_DUTY|AVAILABLE|VERIFIED/.test(String(s)) ? 'g' : /OPEN|PENDING|ASSIGNED|REQUESTED|BUSY/.test(String(s)) ? 'o' : ''}">${esc(s ?? '–')}</span>`;
const doAct = async (key, label, fn, after) => { try { await Intent.run(key, fn); toast(label, 'success'); if (after) after(); } catch (e) { toast(errOf(e), 'error'); } };
const PANELS = {
  mdt: { title: 'Rendőrségi MDT-tablet', icon: '🚓', tabs: {
    'Áttekintés': async () => { const m = await api.ui('police.me'); return `${kv('Intézmény', esc(m.institution?.name || m.institutionName || '–'))}${kv('Rendfokozat', esc(m.rank?.name || m.rankName || '–'))}${kv('Szolgálat', m.onDuty || m.duty ? st('ON_DUTY') : st('OFF'))}`; },
    'Járőr-tábla': async () => { const b = await api.ui('police.patrol'); const u = rowsOf(b, 'units'); return tbl(['Egység', 'Állapot', 'Tagok'], u.map((x) => `<tr><td>${esc(x.callsign || x.code)}</td><td>${st(x.status)}</td><td>${esc((x.members || []).map((m) => m.name || m).join(', '))}</td></tr>`), 'Nincs aktív egység.')
      + `<div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap">${['AVAILABLE', 'BUSY', 'EN_ROUTE', 'ON_SCENE'].map((s) => `<button class="btn sm" data-ps="${s}">${s}</button>`).join('')}</div>`; },
    'Körözések': async () => tbl(['Rendszám / személy', 'Ok', 'Kezdete'], rowsOf(await api.ui('police.wanted'), 'items').map((w) => `<tr><td>${esc(w.plate || w.subject || w.name)}</td><td>${esc(w.reason || w.kind || '')}</td><td>${fdate(w.created_at)}</td></tr>`), 'Nincs körözés.'),
    'Intézkedéseim': async () => tbl(['Azonosító', 'Személy', 'Állapot', 'Kezdete'], rowsOf(await api.ui('police.actions'), 'items').map((a) => `<tr><td>${esc(a.public_id)}</td><td>${esc(a.subject_name || a.subject || '')}</td><td>${st(a.status)}</td><td>${fdate(a.created_at)}</td></tr>`), 'Nincs intézkedés.'),
    'Jogszabályok': async () => tbl(['Kód', 'Megnevezés', 'Bírság'], rowsOf(await api.ui('police.list', { x: 'laws' }), 'items').slice(0, 150).map((l) => `<tr><td>${esc(l.code)}</td><td>${esc(l.title)}</td><td>${l.fine_min ? ft(l.fine_min) + ' – ' + ft(l.fine_max) : ''}</td></tr>`), 'Nincs adat.'),
  }, wire: (root) => $$('[data-ps]', root).forEach((b) => (b.onclick = () => doAct('ps:' + b.dataset.ps, 'Állapot frissítve.', (n) => api.ui('police.patrol.status', { body: { status: b.dataset.ps }, nonce: n }), () => Panels.reload()))) },
  mento: { title: 'Mentőszolgálati kezelőfelület', icon: '🚑', tabs: {
    'Esetek': async () => { const r = await api.ui('ems.board'); return tbl(['Eset', 'Állapot', 'Helyszín', ''], rowsOf(r, 'cases', 'items').map((c) => `<tr><td>${esc(c.public_id || c.id)}</td><td>${st(c.status)}</td><td>${esc(c.address || c.location || '')}</td><td>${c.status === 'OPEN' ? `<button class="btn sm gold" data-acc="${esc(c.public_id || c.id)}">Elfogadás</button>` : ''}</td></tr>`), 'Nincs nyitott eset.'); },
    'Kórházi sor': async () => tbl(['Páciens', 'Sürgősség', 'Érkezett'], rowsOf(await api.ui('ems.queue'), 'items').map((p) => `<tr><td>${esc(p.name || p.patient || p.public_id)}</td><td>${esc(p.triage || p.severity || '')}</td><td>${fdate(p.created_at)}</td></tr>`), 'Üres a sor.'),
  }, wire: (root) => $$('[data-acc]', root).forEach((b) => (b.onclick = () => doAct('ems:' + b.dataset.acc, 'Eset elfogadva.', (n) => api.ui('ems.accept', { body: { caseId: b.dataset.acc }, nonce: n }), () => Panels.reload()))) },
  diszpecser: { title: 'Diszpécser', icon: '📡', tabs: {
    'Hívások': async () => { const b = await api.ui('dispatch.board'); return tbl(['Hívás', 'Szolgálat', 'Állapot', 'Leírás', ''], rowsOf(b, 'calls').map((c) => `<tr><td>${esc(c.public_id)}</td><td>${esc(c.service)}</td><td>${st(c.status)}</td><td>${esc(String(c.description || '').slice(0, 80))}</td><td><button class="btn sm" data-cs="${esc(c.public_id)}" data-v="ACKNOWLEDGED">Nyugtáz</button> <button class="btn sm" data-cs="${esc(c.public_id)}" data-v="CLOSED">Lezár</button></td></tr>`), 'Nincs hívás.'); },
    'Egységek': async () => tbl(['Egység', 'Állapot'], rowsOf(await api.ui('dispatch.board'), 'units').map((u) => `<tr><td>${esc(u.callsign || u.code)}</td><td>${st(u.status)}</td></tr>`), 'Nincs egység.'),
    'Saját hívásaim': async () => tbl(['Hívás', 'Állapot', 'Idő'], rowsOf(await api.ui('dispatch.mine'), 'items').map((c) => `<tr><td>${esc(c.public_id)}</td><td>${st(c.status)}</td><td>${fdate(c.created_at)}</td></tr>`), 'Nincs.'),
  }, wire: (root) => $$('[data-cs]', root).forEach((b) => (b.onclick = () => doAct(`dc:${b.dataset.cs}:${b.dataset.v}`, 'Hívás frissítve.', (n) => api.ui('dispatch.status', { x: b.dataset.cs, body: { status: b.dataset.v }, nonce: n }), () => Panels.reload()))) },
  munka: { title: 'Munkavégzési panel', icon: '🧰', tabs: {
    'Munkahelyem': async () => { const m = await api.ui('work.me'); const c = rowsOf(m, 'contracts'); return tbl(['Szerződés', 'Munkáltató', 'Szakma', 'Állapot'], c.map((x) => `<tr><td>${esc(x.public_id)}</td><td>${esc(x.employer || x.business_name || '')}</td><td>${esc(x.profession || x.job_name || '')}</td><td>${st(x.status)}</td></tr>`), 'Nincs munkaviszonyod.')
      + `<div style="margin-top:10px;display:flex;gap:6px">${c.length ? `<button class="btn sm gold" data-sh="start" data-c="${esc(c[0].public_id)}">Műszak kezdése</button><button class="btn sm" data-sh="end" data-c="${esc(c[0].public_id)}">Műszak vége</button>` : ''}</div>`; },
    'Feladattábla': async () => tbl(['Feladat', 'Típus', 'Díj', ''], rowsOf(await api.ui('work.board'), 'items', 'tasks').map((t) => `<tr><td>${esc(t.public_id)}</td><td>${esc(t.kindHu || t.kind)}</td><td>${t.reward ? ft(t.reward) : ''}</td><td><button class="btn sm" data-cl="${esc(t.public_id)}">Elvállalom</button></td></tr>`), 'Nincs szabad feladat.'),
    'Feladataim': async () => tbl(['Feladat', 'Állapot', 'Lépés'], rowsOf(await api.ui('work.tasks'), 'items', 'tasks').map((t) => `<tr><td>${esc(t.public_id)}</td><td>${st(t.state)}</td><td>${esc(t.nextStep || t.step || '')}<br><small class="mut">a fizikai lépés csak játékban (adapter igazolja)</small></td></tr>`), 'Nincs feladatod.'),
  }, wire: (root) => {
    $$('[data-cl]', root).forEach((b) => (b.onclick = () => doAct('cl:' + b.dataset.cl, 'Feladat elvállalva.', (n) => api.ui('work.claim', { x: b.dataset.cl, body: {}, nonce: n }), () => Panels.reload())));
    $$('[data-sh]', root).forEach((b) => (b.onclick = () => doAct('sh:' + b.dataset.sh, b.dataset.sh === 'start' ? 'Műszak kezdve (jelenlét a játékban igazolódik).' : 'Műszak vége.', (n) => api.ui(b.dataset.sh === 'start' ? 'work.shift.start' : 'work.shift.end', { body: { contract: b.dataset.c }, nonce: n }), () => { Panels.reload(); HudSync.once(); })));
  } },
  taxi: { title: 'Taxis kezelőfelület', icon: '🚕', tabs: {
    'Fuvarok': async () => tbl(['Fuvar', 'Állapot', 'Honnan → hová', 'Díj'], rowsOf(await api.ui('taxi.rides'), 'items', 'rides').map((r) => `<tr><td>${esc(r.public_id)}</td><td>${st(r.status)}</td><td>${esc(r.pickup_text || '')} → ${esc(r.dropoff_text || '')}</td><td>${r.fare ? ft(r.fare) : ''}</td></tr>`), 'Nincs fuvar.')
      + `<div style="margin-top:10px;display:flex;gap:6px"><button class="btn sm gold" data-av="AVAILABLE">Elérhető vagyok</button><button class="btn sm" data-av="OFFLINE">Nem vállalok fuvart</button></div>`,
  }, wire: (root) => $$('[data-av]', root).forEach((b) => (b.onclick = () => doAct('av:' + b.dataset.av, 'Elérhetőség frissítve.', (n) => api.ui('taxi.availability', { body: { status: b.dataset.av }, nonce: n }), () => Panels.reload()))) },
  fuvar: { title: 'Kamionos fuvarlista', icon: '🚚', tabs: {
    'Fuvarbörze': async () => tbl(['Fuvar', 'Állapot', 'Útvonal', 'Díj'], rowsOf(await api.ui('freight.list'), 'items', 'orders').map((f) => `<tr><td>${esc(f.public_id)}</td><td>${st(f.status)}</td><td>${esc(f.from_text || f.origin || '')} → ${esc(f.to_text || f.destination || '')}</td><td>${f.price || f.fee ? ft(f.price || f.fee) : ''}</td></tr>`), 'Nincs fuvar.'),
    'Csomagok': async () => tbl(['Csomag', 'Állapot', 'Cím'], rowsOf(await api.ui('parcels'), 'items').map((p) => `<tr><td>${esc(p.public_id)}</td><td>${st(p.status)}</td><td>${esc(p.address || '')}</td></tr>`), 'Nincs csomag.'),
  } },
  szerviz: { title: 'Autószerelői diagnosztika', icon: '🔧', tabs: {
    'Jármű előzményei': async () => `<div style="display:flex;gap:6px"><input id="dpl" placeholder="Rendszám (pl. ABC-123)" maxlength="12"><button class="btn gold" id="dgo">Lekérdezés</button></div><div id="dout" style="margin-top:10px"></div>`,
  }, wire: (root) => { const b = $('#dgo', root); if (b) b.onclick = async () => { try { const r = await api.ui('service.history', { x: $('#dpl').value.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') }); $('#dout').innerHTML = tbl(['Dátum', 'Munka', 'Km', 'Szerviz'], rowsOf(r, 'items', 'history').map((h) => `<tr><td>${fdate(h.created_at || h.at)}</td><td>${esc(h.kindHu || h.kind || h.description || '')}</td><td>${esc(h.odometer_km ?? '')}</td><td>${esc(h.workshop || h.business_name || '')}</td></tr>`), 'Nincs bejegyzés.'); } catch (e) { $('#dout').innerHTML = `<div class="err">${esc(errOf(e))}</div>`; } }; } },
  autohaz: { title: 'Autókereskedés', icon: '🚗', tabs: {
    'Új autók': async () => tbl(['Modell', 'Kategória', 'Ár'], rowsOf(await api.ui('auto.catalog'), 'items', 'models').slice(0, 80).map((m) => `<tr><td>${esc(m.hu_name || m.name || m.code)}</td><td>${esc(m.categoryHu || m.category || '')}</td><td>${ft(m.price ?? m.base_price)}</td></tr>`), 'Nincs modell.')
      + '<div class="mut" style="margin-top:8px;font-size:12px">Vásárlás és próbaút a kereskedésben (helyhez kötött) – a webes Autó oldalon is elérhető.</div>',
    'Használt autók': async () => tbl(['Rendszám', 'Modell', 'Km', 'Ár'], rowsOf(await api.ui('auto.used'), 'items').slice(0, 80).map((m) => `<tr><td>${esc(m.plate)}</td><td>${esc(m.model_name || m.model || '')}</td><td>${esc(m.odometer_km ?? '')}</td><td>${ft(m.price)}</td></tr>`), 'Nincs ajánlat.'),
  } },
  tankolas: { title: 'Tankolás', icon: '⛽', tabs: {
    'Kutak és árak': async () => tbl(['Kút', 'Üzemanyag', 'Ár / egység'], rowsOf(await api.ui('auto.stations'), 'items', 'stations').flatMap((s) => (s.prices || s.fuels || [{}]).map((p) => `<tr><td>${esc(s.name || s.code)}</td><td>${esc(p.fuelHu || p.fuel || p.kind || '')}</td><td>${p.price ? ft(p.price) : ''}</td></tr>`)), 'Nincs adat.')
      + '<div class="mut" style="margin-top:8px;font-size:12px">A tankolás a kútnál, az interakciós menüből (E) indítható – a járművet és a pozíciót a szerver ellenőrzi.</div>',
  } },
  atm: { title: 'Bankautomata', icon: '🏧', tabs: {
    'Egyenleg': async () => { const r = await api.adapter('bank.summary', {}); return (r.summary.accounts || []).map((a) => kv(a.name, ft(a.balance))).join('') + tbl(['Tétel', 'Összeg', 'Idő'], listOf(r.history).slice(0, 15).map((h) => `<tr><td>${esc(h.memo || h.typeHu || h.type || '')}</td><td class="${N(h.amount) < 0 ? 'neg' : 'pos'}">${ft(h.amount)}</td><td>${fdate(h.created_at)}</td></tr>`), 'Nincs tétel.') + '<div class="mut" style="margin-top:8px;font-size:12px">Készpénzfelvétel az automatánál (E) – a szerver ellenőrzi a helyszínt.</div>'; },
  } },
  bolt: { title: 'Bolti vásárlás', icon: '🛒', tabs: {
    'Kínálat': async () => { const r = await api.adapter('shop.list', {}); return tbl(['Termék', 'Kategória', 'Ár'], (r.items || []).map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.category)}</td><td>${ft(x.price ?? x.base_price)}</td></tr>`), 'Nincs kínálat.') + '<div class="mut" style="margin-top:8px;font-size:12px">Vásárlás a boltban (E) – mennyiség és ár a szerveren.</div>'; },
  } },
  ingatlan: { title: 'Ingatlankezelés', icon: '🏠', tabs: {
    'Ingatlanaim': async () => { const h = await api.ui('housing'); const p = listOf(await api.ui('prop.mine')); return tbl(['Ingatlan', 'Cím'], p.map((x) => `<tr><td>${esc(x.name || x.public_id)}</td><td>${esc(x.address || '')}</td></tr>`), 'Nincs ingatlanod.') + `<div class="fl">Bútorok és tárolók</div>` + tbl(['Bútor', 'Tároló', ''], rowsOf(h, 'furniture', 'items').map((f) => `<tr><td>${esc(f.name || f.code)}</td><td>${f.storage || f.hasStorage ? 'van' : '–'}</td><td>${f.storage || f.hasStorage ? `<button class="btn sm" data-fs="${esc(f.id)}">Tároló</button>` : ''}</td></tr>`), 'Nincs bútor.'); },
    'Bérlemények': async () => tbl(['Bérlemény', 'Szerep', 'Díj', ''], listOf(await api.ui('prop.leases')).map((l) => `<tr><td>${esc(l.property || l.name || l.public_id)}</td><td>${esc(l.role || '')}</td><td>${l.rent ? ft(l.rent) : ''}</td><td>${l.role === 'TENANT' ? `<button class="btn sm gold" data-pay="${esc(l.id || l.public_id)}">Fizetés</button>` : ''}</td></tr>`), 'Nincs bérlemény.'),
  }, wire: (root) => {
    $$('[data-pay]', root).forEach((b) => (b.onclick = () => doAct('lp:' + b.dataset.pay, 'Bérleti díj kifizetve.', (n) => api.ui('prop.lease.pay', { x: b.dataset.pay, body: { idempotencyKey: n }, nonce: n }), () => Panels.reload())));
    $$('[data-fs]', root).forEach((b) => (b.onclick = async () => { try { const s = await api.ui('housing.storage', { x: b.dataset.fs }); Panels.show(tbl(['Tárgy', 'Mennyiség'], rowsOf(s, 'items').map((i) => `<tr><td>${esc(i.name)}</td><td>${esc(i.quantity)}</td></tr>`), 'Üres tároló.')); } catch (e) { toast(errOf(e), 'error'); } }));
  } },
  ruha: { title: 'Ruházati menü', icon: '👕', tabs: {
    'Ruhatár': async () => { const c = await api.ui('clothing'); const items = rowsOf(c, 'items', 'wardrobe'); return tbl(['Darab', 'Hely', 'Állapot', ''], items.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.slotName || x.slot || '')}</td><td>${x.equipped ? st('VISELVE') : ''}</td><td>${x.equipped ? `<button class="btn sm" data-un="${esc(x.slot)}">Levétel</button>` : `<button class="btn sm gold" data-eq="${esc(x.id || x.instanceId)}">Felvétel</button>`}</td></tr>`), 'Üres a ruhatár.')
      + (rowsOf(c, 'outfits').length ? `<div class="fl">Öltözékek</div>${rowsOf(c, 'outfits').map((o) => `<button class="btn sm" data-of="${esc(o.id)}">${esc(o.name)}</button>`).join(' ')}` : ''); },
  }, wire: (root) => {
    $$('[data-eq]', root).forEach((b) => (b.onclick = () => doAct('eq:' + b.dataset.eq, 'Felvéve.', (n) => api.ui('clothing.equip', { body: { instanceId: b.dataset.eq }, nonce: n }), () => Panels.reload())));
    $$('[data-un]', root).forEach((b) => (b.onclick = () => doAct('un:' + b.dataset.un, 'Levéve.', (n) => api.ui('clothing.unequip', { body: { slot: b.dataset.un }, nonce: n }), () => Panels.reload())));
    $$('[data-of]', root).forEach((b) => (b.onclick = () => doAct('of:' + b.dataset.of, 'Öltözék alkalmazva.', (n) => api.ui('clothing.outfit', { x: b.dataset.of, body: {}, nonce: n }), () => Panels.reload())));
  } },
  borton: { title: 'Börtönélet', icon: '🔒', tabs: {
    'Állapotom': async () => { const m = await api.ui('prison.me'); if (!m || !m.inmate) return '<div class="empty">Nem vagy fogvatartott.</div>'; return kv('Intézet', esc(m.inmate.facility || '')) + kv('Szabadulás', fdate(m.inmate.release_at)) + kv('Munka', esc(m.job?.name || '–')) + kv('Egyenleg (letét)', ft(m.balance ?? 0)); },
  } },
  bunozes: { title: 'Virtuális bűnözési minijátékok', icon: '🎲', tabs: {
    'Eseményeim': async () => tbl(['Esemény', 'Állapot', 'Szakasz'], rowsOf(await api.ui('crime.runs'), 'items', 'runs').map((r) => `<tr><td>${esc(r.public_id)}</td><td>${st(r.state)}</td><td>${esc(r.stage_index ?? '')}</td></tr>`), 'Nincs futó esemény.')
      + '<div class="mut" style="margin-top:8px;font-size:12px">Fiktív, játékbeli események. A szakaszok fizikai lépéseit a játék (adapter) igazolja; a feladványt a szerver értékeli.</div>',
    'Típusok': async () => tbl(['Esemény', 'Leírás'], rowsOf(await api.ui('crime.defs'), 'items', 'defs').map((d) => `<tr><td>${esc(d.name || d.code)}</td><td>${esc(String(d.description || '').slice(0, 120))}</td></tr>`), 'Nincs adat.'),
  } },
  admin: { title: 'Adminisztrátori kezelőfelület', icon: '🛡', perm: (p) => p.some((x) => /^(economy\.read_all|users\.read|bridge\.manage)$/.test(x)), tabs: {
    'Áttekintés': async () => { const d = await api.ui('admin.dashboard'); return Object.entries(d.totals || d.summary || d).slice(0, 20).map(([k, v]) => kv(k, esc(typeof v === 'object' ? JSON.stringify(v).slice(0, 60) : v))).join(''); },
    'Felhasználók': async () => tbl(['Felhasználó', 'Szerep', 'Utolsó belépés'], rowsOf(await api.ui('admin.users', { query: { limit: 50 } }), 'items').map((u) => `<tr><td>${esc(u.username)}</td><td>${esc(u.role)}</td><td>${fdate(u.last_login_at)}</td></tr>`), 'Nincs adat.'),
    'FiveM': async () => { const o = await api.ui('admin.fivem'); return Object.entries(o).slice(0, 20).map(([k, v]) => kv(k, esc(typeof v === 'object' ? JSON.stringify(v).slice(0, 80) : v))).join(''); },
  } },
};
const Panels = {
  id: null, tab: null,
  menu() {
    const perms = S.perms || [];
    const vis = Object.entries(PANELS).filter(([, p]) => !p.perm || p.perm(perms));
    UI.open('panel');
    $('#panel').innerHTML = `<div class="sheet" style="width:min(760px,94vw)"><div class="sh"><h2>Szakmai felületek</h2><button class="btn sm" data-x>✕</button></div>
      <div class="sb"><div class="grid g3">${vis.map(([k, p]) => `<button class="btn" style="height:64px;justify-content:flex-start" data-p="${k}">${p.icon} ${esc(p.title)}</button>`).join('')}</div>
      <div class="mut" style="margin-top:12px;font-size:12px">A jogosultságot a szerver ellenőrzi: ha nincs hozzá szereped / szolgálatod, a felület ezt jelzi.</div></div></div>`;
    $('#panel [data-x]').onclick = () => UI.close('panel');
    $$('#panel [data-p]').forEach((b) => (b.onclick = () => this.open(b.dataset.p)));
  },
  async open(id, tab) {
    const p = PANELS[id]; if (!p) return this.menu();
    this.id = id; this.tab = tab || Object.keys(p.tabs)[0];
    if (!UI.isOpen('panel')) UI.open('panel');
    $('#panel').innerHTML = `<div class="sheet" style="width:min(1000px,95vw);height:min(720px,90vh)"><div class="sh"><button class="btn sm" data-back>‹</button><h2>${p.icon} ${esc(p.title)}</h2><button class="btn sm" data-r title="Frissítés">⟳</button><button class="btn sm" data-x>✕</button></div>
      <div class="tabs">${Object.keys(p.tabs).map((t) => `<button class="tab ${t === this.tab ? 'on' : ''}" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div><div class="sb" id="pbody"><div class="load">Betöltés…</div></div></div>`;
    $('#panel [data-x]').onclick = () => UI.close('panel');
    $('#panel [data-back]').onclick = () => this.menu();
    $('#panel [data-r]').onclick = () => this.reload();
    $$('#panel [data-t]').forEach((b) => (b.onclick = () => this.open(id, b.dataset.t)));
    this.reload();
  },
  async reload() {
    const p = PANELS[this.id]; if (!p) return; const body = $('#pbody'); if (!body) return;
    const t0 = performance.now();
    try { body.innerHTML = await p.tabs[this.tab](); if (p.wire) p.wire(body); }
    catch (e) { body.innerHTML = `<div class="err" style="padding:12px">${esc(e.code === 'NO_PERMISSION' || e.code === 'FORBIDDEN' ? 'Ehhez a felülethez nincs jogosultságod.' : errOf(e))}</div>`; }
    window.__panelRenderMs = performance.now() - t0;
  },
  show(html) { const b = $('#pbody'); if (b) b.innerHTML = html; },
};
