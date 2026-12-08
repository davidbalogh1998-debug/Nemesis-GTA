/* NEMESIS karakterválasztó (CORE 13.0). A karakterek a NEMESIS CORE-ból jönnek (a bridge csatlakozáskor küldi, illetve 'char.list');
 * létrehozás a meglévő végponton (POST /characters – ugyanazok a szabályok, mint a weben). Spawn: a szerver dönti el a helyet (utolsó mentett pozíció / érkezés). */
'use strict';
const GENDER = { FERFI: 'Férfi', NO: 'Nő', EGYEB: 'Egyéb' };
const Chars = {
  list: [], sel: null, account: null,
  show(list, account) {
    this.list = list || []; this.account = account || null; this.sel = (this.list.find((c) => c.status === 'ACTIVE') || this.list[0] || {}).id || null;
    UI.open('chars'); this.render();
    api.pre('me').then((m) => { S.perms = m.permissions || []; S.account = m; this.render(); }).catch(() => null);
  },
  render() {
    const c = this.list.find((x) => x.id === this.sel);
    const max = (this.account && this.account.maxCharacters) || 2;
    const allowed = !S.account || !S.account.role || S.account.role !== 'APPLICANT';
    $('#chars').innerHTML = `<div class="chars"><div class="left"><img class="logo" src="img/logo.png" alt="NEMESIS">
      <div class="mut" style="font-size:12.5px">${esc(this.account ? (this.account.username || this.account.name || '') : '')}${S.account && S.account.role ? ' · ' + esc(S.account.role) : ''}</div>
      ${!allowed ? '<div class="err">A fiókod még nem kapott játékengedélyt (whitelist). A jelentkezést a weben kezeld.</div>' : ''}
      <div class="fl" style="margin-top:6px">Karaktereid</div>
      ${this.list.map((x) => `<div class="ch ${x.id === this.sel ? 'on' : ''}" data-c="${esc(x.id)}"><b>${esc(x.name || ((x.last_name || '') + ' ' + (x.first_name || '')))}</b>
        <small>${esc(x.id)} · ${esc(GENDER[x.gender] || x.gender || '')} ${x.status !== 'ACTIVE' ? '· ' + esc(x.status) : ''}</small></div>`).join('') || '<div class="empty">Még nincs karaktered.</div>'}
      ${allowed && this.list.length < max ? '<button class="btn" id="cnew">＋ Új karakter létrehozása</button>' : ''}
      <div style="flex:1"></div><div class="dim" style="font-size:11.5px">Az adatok a NEMESIS CORE-ból származnak. A karakter kezelése a weben is elérhető.</div></div>
      <div class="right">${c ? `<div class="sheet" style="max-width:520px"><div class="sh"><h2>${esc(c.name || '')}</h2></div><div class="sb">
        ${kv('Azonosító', esc(c.id))}${kv('Nem', esc(GENDER[c.gender] || c.gender || '–'))}${c.birth_date || c.birthDate ? kv('Születési dátum', esc(String(c.birth_date || c.birthDate).slice(0, 10))) : ''}
        ${kv('Utolsó tartózkodási hely', c.pos ? `mentett pozíció (${Math.round(c.pos.x)}, ${Math.round(c.pos.y)})` : 'érkezési pont')}${kv('Állapot', c.status === 'ACTIVE' ? '<span class="pos">aktív</span>' : esc(c.status || ''))}
        <div style="display:flex;gap:8px;margin-top:14px"><button class="btn" id="cprev">Előnézet</button><button class="btn gold" id="cplay" ${c.status !== 'ACTIVE' || !allowed ? 'disabled' : ''} style="flex:1">Játék indítása</button></div>
        <div class="err" id="cerr"></div></div></div>` : ''}</div></div>`;
    $$('#chars [data-c]').forEach((el) => (el.onclick = () => { this.sel = el.dataset.c; this.render(); }));
    const n = $('#cnew'); if (n) n.onclick = () => this.create();
    const pv = $('#cprev'); if (pv) pv.onclick = () => T.cb('preview', { id: c.id, gender: c.gender }).catch(() => null);
    const pl = $('#cplay'); if (pl) pl.onclick = () => { pl.disabled = true; $('#cerr').textContent = 'Csatlakozás…'; T.cb('select', { id: c.id }).catch((e) => { $('#cerr').textContent = errOf(e); pl.disabled = false; }); };
  },
  async create() {
    const v = await form('Új karakter', [
      { name: 'lastName', label: 'Vezetéknév', max: 40 }, { name: 'firstName', label: 'Keresztnév', max: 40 },
      { name: 'birthDate', label: 'Születési dátum', type: 'date' }, { name: 'gender', label: 'Nem', type: 'select', options: [['FERFI', 'Férfi'], ['NO', 'Nő'], ['EGYEB', 'Egyéb']] },
      { name: 'address', label: 'Lakcím (virtuális)', max: 120, ph: 'pl. IX. kerület, Próba utca 9.' }], 'Létrehozás');
    if (!v) return;
    try {
      await Intent.run('char:create', (n) => api.pre('char.create', { body: v, nonce: n }));
      toast('Karakter létrehozva.', 'success');
      const l = listOf(await api.pre('char.list'));
      this.list = l.map((x) => ({ id: x.id || x.public_id, name: x.name || `${x.lastName || x.last_name || ''} ${x.firstName || x.first_name || ''}`.trim(), gender: x.gender, status: x.status, birthDate: x.birthDate || x.birth_date, pos: (this.list.find((y) => y.id === (x.id || x.public_id)) || {}).pos }));
      this.sel = (this.list[this.list.length - 1] || {}).id; this.render();
    } catch (e) { toast(errOf(e), 'error'); }
  },
  hide() { UI.close('chars'); },
};
