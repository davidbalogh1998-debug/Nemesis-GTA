/* =========================================================
   CORE 9.5 – FiveM PREVIEW: fiókpárosítás a Beállítások oldalon.
   Rövid élettartamú (alapból 5 perc), egyszer használatos kód; a FiveM-azonosítót a szerver csak hash-ként tárolja.
   Csak a FiveM-tesztadatbázisra kapcsolt, FIVEM_PREVIEW=on példányon aktív.
   ========================================================= */
const FX = { d: undefined, ld: false };
function fxLoad(){ if(FX.ld) return; FX.ld=true; api('/fivem/link').then(r=>{ FX.d=r; }).catch(e=>{ FX.d={ __err: errOf(e) }; }).finally(()=>{ FX.ld=false; render(); }); }
{ const _set = PAGES_LIVE.beallitasok; PAGES_LIVE.beallitasok = () => {
  const base = _set();
  if(FX.d===undefined) fxLoad();
  const d = FX.d;
  let body;
  if(d===undefined) body = loading();
  else if(d.__err) body = `<div class="pb">${esc(d.__err)}</div>`;
  else if(!d.enabled) body = `<div class="pb"><div class="hint">Ezen a szerveren a FiveM fejlesztői előnézet nincs bekapcsolva. A FiveM-teszt külön tesztadatbázison fut – a fő NEMESIS-fiókod adataihoz nem fér hozzá.</div></div>`;
  else body = `<div class="setrow"><div><b>Állapot</b><small>${d.linked?`Párosítva (${new Date(d.linkedAt).toLocaleString('hu-HU')})`:'Nincs párosítva'}${d.session?` · aktív játékmenet: ${esc(d.session.status)}`:''}</small></div>
      ${d.linked?`<button class="btn sm red" data-a="fxUnlink">Bontás</button>`:''}</div>
    <div class="setrow"><div><b>Párosítókód kérése</b><small>5 percig érvényes, egyszer használható. A FiveM-szerverhez csatlakozáskor megjelenő ablakba írd be.</small></div><button class="btn sm gold" data-a="fxCode">Kód kérése</button></div>
    <div class="pb"><div class="hint">FiveM PREVIEW: fejlesztői tesztszerver, a végcél a GTA VI. A kliens nem kap titkot és adatbázis-hozzáférést; egyszerre egy játékmenet engedélyezett.</div></div>`;
  const panel = `<div class="panel" style="margin-top:14px"><div class="ph">${I('key','gi')} FiveM-párosítás (fejlesztői teszt)</div>${body}</div>`;
  return base + panel;
}; }
A.fxCode = () => P3('/fivem/pair-code', {}).then(r=>{
  modal('FiveM-párosítókód', `<div style="text-align:center;padding:10px 0"><div style="font-size:34px;font-weight:800;letter-spacing:.18em;color:var(--gold2)">${esc(r.code)}</div>
    <div class="hint" style="margin-top:10px">Érvényes eddig: ${new Date(r.expiresAt).toLocaleTimeString('hu-HU')} · egyszer használható</div><div class="hint">${esc(r.howTo)}</div></div>`);
  FX.d=undefined;
}).catch(e=>toast(errOf(e),'bad'));
A.fxUnlink = () => P3('/fivem/unlink', {}).then(()=>{ toast('A FiveM-párosítás bontva.'); FX.d=undefined; render(); }).catch(e=>toast(errOf(e),'bad'));
