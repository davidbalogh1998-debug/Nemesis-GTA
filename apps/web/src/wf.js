/* =========================================================
   CORE 9.0 – WORKFORCE: munka és szakmák, cégvezérlő, telefonos rendelések, tulajdonosi Munkaerő-fül
   A meglévő dizájnelemekkel (hero, panel, stat, tbl3, tabs, tag, form3). Minden döntés, idő, bér és pénzmozgás
   szerveroldali; a fizikai lépéseket (jelenlét, felrakodás, kiérkezés, oltás…) csak a játékadapter igazolhatja –
   a felület ezeket csak megjeleníti („játékbeli lépés”).
   ========================================================= */
const WF = { cid:null, tab:'hely', d:{}, ld:{}, biz:null, btab:'vez' };
const WF_ST = { OPEN:['Kiírva','b'], VERIFIED:['Igazolva','g'], FAILED:['Sikertelen','r'], CANCELLED:['Megszakítva',''], EXPIRED:['Lejárt',''], PENDING_PRESENCE:['Jelenlétre vár','y'], ACTIVE:['Aktív','g'], VOID:['Érvénytelen','r'], ENDED:['Lezárt',''] };
const WF_EMP = { FULL:'Teljes munkaidő', PART:'Részmunkaidő', CASUAL:'Alkalmi munka' };
const wfTag = s => tg(WF_ST[s]||[s,'o']);
const wfQ = () => 'characterId='+encodeURIComponent(LIVE.char.id);
function wfNeed(k, url){
  if(WF.d[k]!==undefined) return WF.d[k];
  if(!WF.ld[k]){ WF.ld[k]=1; api(url.includes('?')?`${url}&${wfQ()}`:`${url}?${wfQ()}`).then(r=>{ WF.d[k]=r; }).catch(e=>{ WF.d[k]={__err:errOf(e)}; }).finally(()=>{ delete WF.ld[k]; if(['munka','cegem'].includes(cur())) render(); }); }
  return undefined;
}
const wfRe = (...ks) => { for(const k of ks) delete WF.d[k]; render(); };
const wfDo = (p, msg, ...ks) => p.then(r=>{ toast(typeof msg==='function'?msg(r):msg); wfRe(...ks); return r; }).catch(e=>toast(errOf(e),'bad'));
const wfP = (path, body={}) => P3(`/work/${path}`, { characterId: LIVE.char.id, ...body });
const wfErr = x => x&&x.__err?`<div class="panel"><div class="pb">${esc(x.__err)}</div></div>`:'';

{ const _nav=cxNav; cxNav = nav => { const out=_nav(nav); if(!LIVE.char) return out;
  const i=out.findIndex(n=>n[0]==='borton'||n[0]==='nyomok'); out.splice(i<0?out.length:i+1,0,['munka','Munka és szakmák','brief'],['cegem','Cégvezérlő','building']); return out; }; }

/* ---------------- JÁTÉKOS: Munka és szakmák ---------------- */
PAGES_LIVE.munka = () => {
  const c=LIVE.char&&LIVE.char.id; if(WF.cid!==c){ WF.cid=c; WF.d={}; }
  const t=WF.tab;
  const head = hero('Munka és szakmák','Szerződés, műszak, feladat, bér – a teljesítést a szerver és a játékadapter igazolja; kattintásra nincs fizetés.',
    `<button class="btn" data-a="wfRefresh">${I('refresh')}Frissítés</button>`);
  const tabs = `<div class="tabs">${[['hely','Munkahelyem','brief'],['allas','Álláskeresés','search'],['feladat','Feladatok','check'],['rendel','Rendelés (telefon)','phone'],['ajanlat','Ajánlatok és számlák','file'],['hir','Hírportál','msg'],['szolg','Közszolgálat','shield']]
    .map(([k,n,ic])=>`<button style="display:inline-flex;align-items:center;gap:6px" class="${t===k?'on':''}" data-a="wfTab" data-k="${k}">${I(ic)}${n}</button>`).join('')}</div>`;
  let b='';
  if(t==='hely'){ const m=wfNeed('me','/work/me'); b = m===undefined?loading():(wfErr(m)||wfHely(m)); }
  if(t==='allas'){ const p=wfNeed('posts','/jobs/postings'); b = p===undefined?loading():(wfErr(p)||wfAllas(p)); }
  if(t==='feladat'){ const bd=wfNeed('board','/work/tasks/board'), mn=wfNeed('mine','/work/tasks/mine'); b = (bd===undefined||mn===undefined)?loading():(wfErr(bd)||wfErr(mn)||wfFeladat(bd,mn)); }
  if(t==='rendel'){ const r=wfNeed('rides','/work/taxi/rides'), pc=wfNeed('parcels','/work/parcels'), tw=wfNeed('tows','/work/tow'); b = [r,pc,tw].includes(undefined)?loading():wfRendel(r,pc,tw); }
  if(t==='ajanlat'){ const o=wfNeed('offers','/work/offers'), iv=wfNeed('inv','/work/invoices'); b = (o===undefined||iv===undefined)?loading():wfAjanlat(o,iv); }
  if(t==='hir'){ const n=wfNeed('news','/work/news'); b = n===undefined?loading():(wfErr(n)||wfHir(n)); }
  if(t==='szolg'){ b = wfSzolg(); }
  return head+tabs+b;
};
function wfHely(m){
  const act=m.contracts.filter(c=>c.status==='ACTIVE');
  const top=`<div class="grid g4 mt">${stat('brief','Aktív munkaviszony',act.length,esc(act.map(c=>c.profession||c.job_name).join(', ')||'nincs'))
    +stat('star','Ügyfél-értékelés',m.ratings&&m.ratings.n?`${m.ratings.avg} / 5`:'—',m.ratings?`${m.ratings.n} értékelés`:'')
    +stat('coins','Kereset (30 nap)',money((m.earnings||[]).reduce((s,e)=>s+N(e.net),0)),'nettó, bérjegyzékek szerint')
    +stat('file','Bizonyítványok',(m.certificates||[]).filter(c=>c.status==='VALID').length,esc((m.licenses||[]).filter(l=>l.status==='VALID').map(l=>l.type).join(', ')||'—'))}</div>`;
  const cts=`<div class="panel mt"><div class="ph">${I('brief','gi')} Munkaszerződéseim</div>${tbl3(['Szerződés','Munkáltató','Szakma / munkakör','Feltételek','>Bér','Műszak',''],m.contracts.map(c=>{
    const s=c.open_shift;
    const shift = c.status!=='ACTIVE'?`<small>${esc(c.end_kind||'Lezárt')}</small>`: s?`${wfTag(s.status)}<br><small>${s.status==='ACTIVE'?`${s.active_minutes} aktív perc`:'a játékbeli jelenlét igazolására vár'}</small>`:'<small>nincs nyitott műszak</small>';
    const btn = c.status!=='ACTIVE'?'': s?`<button class="btn sm" data-a="wfShiftEnd" data-k="${c.public_id}">${I('clock')}Műszak vége</button>`:`<button class="btn sm gold" data-a="wfShiftStart" data-k="${c.public_id}">${I('clock')}Műszak kezdése</button>`;
    return `<tr><td class="nw"><b>${esc(c.public_id)}</b><br><small>${dt(c.started_at)}</small></td><td>${esc(c.employer)}</td><td>${esc(c.profession||c.job_name)}${c.position?`<br><small>${esc(c.position)}</small>`:''}</td>
      <td><small>${WF_EMP[c.employment_type]||c.employment_type||''}${c.weekly_hours?` · ${c.weekly_hours} ó/hét`:''}${c.trial_until&&new Date(c.trial_until)>new Date()?` · próbaidő: ${dt(c.trial_until)}`:''}${c.commission_bps?` · jutalék ${c.commission_bps/100}%`:''}${c.notice_until?` · felmondási idő: ${dt(c.notice_until)}`:''}</small></td>
      <td class="r">${money(N(c.rate))}<br><small>${c.pay_type==='HOURLY'?'/ óra':'/ egység'}</small></td><td>${shift}</td>
      <td class="r nw">${btn}${c.status==='ACTIVE'?` <button class="btn sm" data-a="wfLeave" data-k="${c.public_id}">Szabadság</button> <button class="btn sm" data-a="wfResign" data-k="${c.public_id}">Felmondás</button>`:''}</td></tr>`; }),'Nincs munkaszerződésed – nézz körül az Álláskeresés fülön.')}
    <div class="hint" style="margin:0 16px 14px">A webes műszakkezdés után a bér csak a játékban igazolt jelenléttől és aktivitástól jár (AFK-farmolás ellen); jelenlét nélkül a műszak érvénytelen.</div></div>`;
  const earn=`<div class="grid g2 mt"><div class="panel"><div class="ph">${I('coins','gi')} Kereseti előzmények</div>${tbl3(['Nap','>Bruttó','>Nettó'],(m.earnings||[]).map(e=>`<tr><td>${e.day}</td><td class="r">${money(N(e.gross))}</td><td class="r">${money(N(e.net))}</td></tr>`),'Még nincs bérjegyzéked.')}</div>
    <div class="panel"><div class="ph">${I('star','gi')} Munkahelyi értékelések és fejlődés</div>${tbl3(['Időszak','>Pont','Szöveg'],(m.reviews||[]).map(r=>`<tr><td>${esc(r.period)}</td><td class="r">${r.score}/5</td><td><small>${esc(r.text)}</small></td></tr>`),'Nincs értékelés.')}
      ${tbl3(['Bizonyítvány','Állapot','Lejárat'],(m.certificates||[]).map(c=>`<tr><td>${esc(c.name)}${c.grants_license?`<br><small>${esc(c.grants_license)}</small>`:''}</td><td>${esc(c.status)}</td><td>${c.expires_at?dt(c.expires_at):'—'}</td></tr>`),'Nincs bizonyítvány – Oktatás és vizsga oldal.')}</div></div>`;
  const eq=(m.equipment||[]).length?`<div class="panel mt"><div class="ph">${I('key','gi')} Nálam lévő munkaeszközök</div>${tbl3(['Fajta','Tárgy / jármű','Kiadva'],m.equipment.map(q=>`<tr><td>${esc(q.kind)}</td><td>${esc(q.item_code||q.plate||'')}</td><td>${dt(q.issued_at)}</td></tr>`))}</div>`:'';
  return top+cts+earn+eq;
}
function wfAllas(p){ const items=p.items||p||[];
  return `<div class="panel mt"><div class="ph">${I('search','gi')} Álláshirdetések</div>${tbl3(['Pozíció','Munkáltató','Feltételek','>Bér','>Hely',''],items.map(x=>`<tr><td><b>${esc(x.title)}</b><br><small>${esc(x.job_name||x.jobName||'')}</small></td><td>${esc(x.employer||x.business_name||'Állami munkáltató')}</td>
    <td><small>${WF_EMP[x.employment_type]||''}${x.work_hours?` · ${esc(x.work_hours)}`:''}${x.trial_days?` · ${x.trial_days} nap próbaidő`:''}</small></td><td class="r">${money(N(x.rate))}</td><td class="r">${x.filled??0}/${x.slots}</td>
    <td class="r"><button class="btn sm gold" data-a="wfApply" data-k="${x.public_id||x.publicId}">Jelentkezés</button></td></tr>`),'Jelenleg nincs nyitott hirdetés.')}
    <div class="hint" style="margin:0 16px 14px">A szakmai feltételeket (bizonyítvány, jogosítvány, végzettség) a szerver ellenőrzi; a képzések az Oktatás és vizsga oldalon érhetők el.</div></div>`; }
function wfFeladat(bd, mn){
  return `<div class="grid g2 mt"><div class="panel"><div class="ph">${I('check','gi')} Kiírt feladatok (börze)</div>${tbl3(['Feladat','Szakma','Munkáltató','>Érték',''],(bd.items||[]).map(x=>`<tr><td><b>${esc(x.public_id)}</b><br><small>${esc(x.kind)} · ${dt(x.created_at)}</small></td><td>${esc(x.profession)}</td><td>${esc(x.employer||'')}</td><td class="r">${N(x.value)?money(N(x.value)):'—'}</td>
      <td class="r"><button class="btn sm gold" data-a="wfClaim" data-k="${x.public_id}">Vállalom</button></td></tr>`),'Nincs kiírt feladat.')}</div>
    <div class="panel"><div class="ph">${I('clock','gi')} Saját feladataim és megrendeléseim</div>${tbl3(['Feladat','Szakma','Állapot','',''],(mn.items||[]).map(x=>`<tr><td><b>${esc(x.public_id)}</b><br><small>${esc(x.kind)}</small></td><td>${esc(x.profession)}</td><td>${wfTag(x.state)}${x.paid?' <span class="tag g">kifizetve</span>':''}${x.rating?` ★${x.rating}`:''}</td>
      <td class="r"><button class="btn sm" data-a="wfTask" data-k="${x.public_id}">Részletek</button></td></tr>`),'Nincs feladatod.')}</div></div>`; }
function wfRendel(r, pc, tw){
  const rows=(a,f)=>((a&&a.items)||[]).map(f);
  return `<div class="panel mt"><div class="pb" style="display:flex;gap:8px;flex-wrap:wrap;padding-top:14px">
      <button class="btn gold" data-a="wfTaxi">${I('car')}Taxi rendelése</button><button class="btn" data-a="wfTow">${I('wrench')}Autómentő hívása</button>
      <button class="btn" data-a="wfParcel">${I('box')}Csomag feladása</button><button class="btn" data-a="wfService">${I('wrench')}Szerviz foglalása</button>
      <button class="btn" data-a="wfBus">${I('route')}Buszjegy</button></div>
      <div class="hint" style="margin:0 16px 14px">A rendelések a telefonos IC-felületről érkeznek. A viteldíjat az adapter által mért távolság és idő határozza meg – a kliens nem adhat meg árat.</div></div>
    <div class="grid g3 mt"><div class="panel"><div class="ph">${I('car','gi')} Taxifuvaraim</div>${tbl3(['Fuvar','Állapot','>Díj'],rows(r,x=>`<tr><td><b>${esc(x.public_id)}</b><br><small>${esc(x.from_text||'')} → ${esc(x.to_text||'')}</small></td><td>${esc(x.status)}</td><td class="r">${x.fare?money(N(x.fare)):'—'}</td></tr>`),'Nincs fuvar.')}</div>
      <div class="panel"><div class="ph">${I('box','gi')} Csomagjaim</div>${tbl3(['Csomag','Állapot','Szerep'],rows(pc,x=>`<tr><td><b>${esc(x.public_id)}</b></td><td>${esc(x.status)}</td><td><small>${esc(x.role||'')}</small></td></tr>`),'Nincs csomag.')}</div>
      <div class="panel"><div class="ph">${I('wrench','gi')} Autómentés</div>${tbl3(['Kérés','Rendszám','Állapot'],rows(tw,x=>`<tr><td><b>${esc(x.public_id)}</b></td><td>${esc(x.plate)}</td><td>${esc(x.status)}</td></tr>`),'Nincs kérés.')}</div></div>`; }
function wfAjanlat(o, iv){
  return `<div class="grid g2 mt"><div class="panel"><div class="ph">${I('file','gi')} Kapott ajánlatok</div>${tbl3(['Ajánlat','Kitől','>Összeg','Állapot',''],(o.items||[]).map(x=>`<tr><td><b>${esc(x.subject)}</b><br><small>${esc(x.public_id)} · érvényes: ${dt(x.valid_until)}</small></td><td>${esc(x.business)}</td><td class="r">${N(x.total)?money(N(x.total)):'—'}</td><td>${esc(x.status)}</td>
      <td class="r nw">${x.status==='SENT'?`<button class="btn sm gold" data-a="wfOfferOk" data-k="${x.public_id}">Elfogadás</button> <button class="btn sm" data-a="wfOfferNo" data-k="${x.public_id}">Elutasítás</button>`:''}</td></tr>`),'Nincs ajánlat.')}</div>
    <div class="panel"><div class="ph">${I('coins','gi')} Számláim</div>${tbl3(['Számla','Kiállító','>Bruttó','Határidő',''],(iv.items||[]).map(x=>`<tr><td><b>${esc(x.public_id)}</b><br><small>${esc(x.subject)}</small></td><td>${esc(x.issuer)}</td><td class="r">${money(N(x.gross))}</td><td>${x.status==='PAID'?'<span class="tag g">Fizetve</span>':dt(x.due_at)}</td>
      <td class="r">${['ISSUED','OVERDUE'].includes(x.status)?`<button class="btn sm gold" data-a="wfPay" data-k="${x.public_id}">Fizetés</button>`:''}</td></tr>`),'Nincs számla.')}</div></div>`; }
function wfHir(n){
  return `<div class="panel mt"><div class="ph">${I('msg','gi')} NEMESIS hírportál <small style="margin-left:8px">${(n.outlets||[]).map(o=>esc(o.name)).join(' · ')}</small>
      <button class="btn sm gold" style="margin-left:auto" data-a="wfWrite">${I('edit')}Új cikk (szerkesztőségi tagoknak)</button></div>
    ${(n.items||[]).map(a=>`<div class="pb" style="border-top:1px solid rgba(255,255,255,.06)"><small>${esc(a.outlet)} · ${esc(a.category)} · ${dt(a.published_at)} · ${esc(a.author||'')}</small>
      <div style="font-weight:700;font-size:16px;margin:4px 0">${esc(a.title)}</div><div>${esc(a.lead||'')}</div><button class="btn sm mt" data-a="wfArticle" data-k="${a.public_id}">Elolvasom</button></div>`).join('')||'<div class="pb">Még nincs megjelent cikk.</div>'}
    <div class="hint" style="margin:0 16px 14px">IC hírportál: kizárólag a NEMESIS játékvilágáról. A cikk a szerkesztő jóváhagyásával jelenik meg (négy szem elve).</div></div>`; }
function wfSzolg(){
  return `<div class="panel mt"><div class="pb" style="display:flex;gap:8px;flex-wrap:wrap;padding-top:14px"><button class="btn gold" data-a="wfEms">${I('med')}Mentő eseménylista</button><button class="btn" data-a="wfFire">${I('alert')}Tűzoltó eseménylista</button>
    <button class="btn" data-a="wfSecRep">${I('shieldc')}Vagyonőri eseményjelentés</button></div>
    <div class="hint" style="margin:0 16px 14px">A mentők és tűzoltók a 4.0 diszpécserrendszer eseményeit látják. A helyszínre érkezés, az átadás és az oltás játékbeli lépés (adapter). A vagyonőrnek nincs rendőrségi jogköre – csak bejelentést tehet.</div></div>`; }

A.wfTab = el => { WF.tab=el.dataset.k; render(); };
A.wfRefresh = () => { WF.d={}; render(); };
A.wfShiftStart = el => wfDo(wfP('shifts/start',{contract:el.dataset.k}),'Műszak megnyitva – a bér a játékbeli jelenlét igazolásától számít.','me');
A.wfShiftEnd = el => wfDo(wfP('shifts/end',{contract:el.dataset.k}), r=>`Műszak lezárva: ${r.paidMinutes} elszámolható perc.`,'me');
A.wfLeave = el => form3('Szabadság kérése', fI('f','Kezdete (ÉÉÉÉ-HH-NN)','')+fI('t','Vége (ÉÉÉÉ-HH-NN)',''), 'Kérelem', async f=>{ await wfP(`contracts/${el.dataset.k}/leave`,{from:f.f,to:f.t}); wfRe('me'); return 'A kérelmet a munkáltató bírálja el.'; }, 'cal');
A.wfResign = el => form3('Felmondás', fI('r','Indoklás (min. 5 karakter)','')+'<div class="hint">A felmondási idő alatt a szerződés aktív marad; a lezárásnál a nyitott műszak, a feladatok és a kiadott eszközök rendezése automatikus.</div>', 'Felmondás',
  async f=>{ await wfP(`contracts/${el.dataset.k}/terminate`,{kind:'RESIGNATION',reason:f.r}); wfRe('me'); return 'Felmondás rögzítve.'; }, 'logout');
A.wfApply = el => form3('Jelentkezés', fI('m','Üzenet a munkáltatónak (opcionális)',''), 'Jelentkezés', async f=>{ await P3(`/jobs/postings/${el.dataset.k}/apply`,{characterId:LIVE.char.id,message:f.m||undefined}); return 'Jelentkezés elküldve.'; }, 'send');
A.wfClaim = el => wfDo(wfP(`tasks/${el.dataset.k}/claim`), r=>`Feladat vállalva (${r.state}).`,'board','mine');
A.wfTask = async el => { try{ const r=await api(`/work/tasks/${el.dataset.k}?${wfQ()}`); const x=r.task, mine=x.assignee_character_id===undefined||true;
  const idx=x.states.indexOf(x.state), next=x.states[idx+1]; const phys=next&&x.adapterStates.includes(next);
  modal(`${x.public_id} – ${esc(x.kindName)}`, `<div class="row">${I('brief')}Szakma<b>${esc(x.profession)}</b></div><div class="row">${I('flag')}Állapot<b>${esc(x.stateHu)}</b></div>
    <div class="row">${I('route')}Folyamat<b><small>${x.states.map(s=>s===x.state?`<u>${s}</u>`:s).join(' → ')}</small></b></div><div class="row">${I('check')}Igazolás<b>${{ADAPTER:'játékadapter',SERVER:'szerver',CUSTOMER:'ügyfél',SUPERVISOR:'vezető (négy szem)'}[x.verify]}</b></div>
    ${tbl3(['Időpont','Átmenet','Forrás'],r.events.map(e=>`<tr><td class="nw">${dt(e.created_at)}</td><td>${esc(e.from_state||'–')} → ${esc(e.to_state)}</td><td><small>${esc(e.source)}</small></td></tr>`))}
    ${next?`<div class="hint">${phys?`A következő lépés (${next}) fizikai játékbeli művelet – csak a hiteles játékadapter igazolhatja.`:`Következő lépés: ${next}`}</div>`:''}`,
    [...(next&&!phys&&!['OPEN','VERIFIED','FAILED','CANCELLED'].includes(x.state)?[{t:`${next} rögzítése`,c:'gold',f:()=>wfDo(wfP(`tasks/${x.public_id}/advance`,{to:next}),'Rögzítve.','mine')}]:[]),
     ...(x.verify==='CUSTOMER'&&x.completed_at&&x.state!=='VERIFIED'?[{t:'Teljesítés igazolása (ügyfél)',c:'gold',f:()=>form3('Teljesítés igazolása', fS('s','Értékelés',[['5','5'],['4','4'],['3','3'],['2','2'],['1','1']],'5')+fI('t','Megjegyzés',''), 'Igazolás', async f=>{ await wfP(`tasks/${x.public_id}/confirm`,{score:parseInt(f.s,10),text:f.t||undefined}); wfRe('mine'); return 'Igazolva.'; })}]:[]),
     ...(!x.completed_at&&!['OPEN','VERIFIED','FAILED','CANCELLED'].includes(x.state)?[{t:'Megszakítás',f:()=>wfDo(wfP(`tasks/${x.public_id}/cancel`,{}),'Megszakítva – a lefoglalt anyag visszakerül.','mine')}]:[])]); void mine;
  }catch(e){ toast(errOf(e),'bad'); } };
A.wfTaxi = () => form3('Taxi rendelése', fI('f','Indulás (cím)','')+fI('t','Cél (cím)','')+fI('c','Taxitársaság azonosítója (opcionális, VLL-…)',''), 'Rendelés',
  async f=>{ const r=await wfP('taxi/request',{from:f.f,to:f.t,company:f.c||undefined,via:'PHONE'}); wfRe('rides'); return r.status==='ASSIGNED'?'Sofőr hozzárendelve – úton van.':'Rendelés rögzítve, sofőrre vár.'; }, 'car');
A.wfTow = () => form3('Autómentő hívása', fI('p','Rendszám','')+fI('c','Mentőcég azonosítója (VLL-…)','')+fS('d','Cél',[['SERVICE','Szervizbe'],['ADDRESS','Címre']],'SERVICE')+fI('x','Cím (ha címre)',''), 'Hívás',
  async f=>{ await wfP('tow',{plate:f.p,company:f.c,destination:f.d,destinationText:f.x||undefined,via:'PHONE'}); wfRe('tows'); return 'Autómentő értesítve.'; }, 'wrench');
A.wfParcel = () => form3('Csomag feladása', fI('c','Futárcég azonosítója (VLL-…)','')+fI('r','Címzett (NB-…)','')+fI('i','Tárgy példányazonosítója (Inventory)','')+fI('q','Mennyiség','1','inputmode="numeric"')+fI('a','Kézbesítési cím',''), 'Feladás',
  async f=>{ const r=await wfP('parcels',{company:f.c,recipient:f.r,instanceId:f.i,quantity:parseInt(f.q,10)||1,address:f.a||undefined,idempotencyKey:newKey()}); wfRe('parcels'); return `Csomag feladva: ${r.parcel}. A tárgy a csomagba került.`; }, 'box');
A.wfService = () => form3('Szerviz foglalása', fI('w','Műhely azonosítója (VLL-…)','')+fI('p','Rendszám','')+fI('t','Hiba leírása','')+fS('k','Munka',[['REPAIR','Javítás'],['MAINTENANCE','Karbantartás'],['TUNING','Tuning']],'REPAIR'), 'Foglalás',
  async f=>{ const r=await wfP('service',{workshop:f.w,plate:f.p,complaint:f.t,kind:f.k,via:'PHONE'}); return `Munkalap: ${r.order}. Árajánlat diagnosztika után érkezik.`; }, 'wrench');
A.wfBus = async () => { try{ const l=await api('/work/bus/lines'); form3('Buszjegy', fS('l','Járat',(l.items||[]).map(x=>[x.code,`${x.code} – ${x.name} (${money(N(x.ticket_price))})`]),(l.items[0]||{}).code), 'Vásárlás',
  async f=>{ const r=await wfP('bus/ticket',{line:f.l,idempotencyKey:newKey()}); return `Jegy: ${r.ticket} – a járaton érvényesítsd.`; }, 'route'); }catch(e){ toast(errOf(e),'bad'); } };
A.wfOfferOk = el => confirmBox('Ajánlat elfogadása','Az elfogadással a díj (vagy letét) azonnal terhelődik; ügyvédi és könyvelői megbízásnál a díj a teljesítés igazolásáig letétben marad.', ()=>wfDo(wfP(`offers/${el.dataset.k}/accept`,{}),'Ajánlat elfogadva.','offers','inv'));
A.wfOfferNo = el => wfDo(wfP(`offers/${el.dataset.k}/reject`,{}),'Elutasítva.','offers');
A.wfPay = el => wfDo(wfP(`invoices/${el.dataset.k}/pay`,{}),'Számla kiegyenlítve.','inv');
A.wfArticle = async el => { try{ const a=await api(`/work/news/articles/${el.dataset.k}?${wfQ()}`); modal(esc(a.title), `<small>${esc(a.outlet)} · ${esc(a.category)} · ${dt(a.published_at)} · ${esc(a.author||'')}</small>${a.status==='RETRACTED'?`<div class="hint">Visszavonva: ${esc(a.retracted_reason||'')}</div>`:''}<p><b>${esc(a.lead||'')}</b></p><div style="white-space:pre-wrap">${esc(a.body)}</div>`); }catch(e){ toast(errOf(e),'bad'); } };
A.wfWrite = () => form3('Új cikk', fI('t','Cím','')+fI('l','Lead','')+`<label class="fl">Szöveg (min. 200 karakter)</label><textarea class="inp" name="b" rows="8"></textarea>`+fS('c','Rovat',[['BELFOLD','Belföld'],['GAZDASAG','Gazdaság'],['BUNUGY','Bűnügy'],['KOZELET','Közélet'],['SPORT','Sport'],['KULTURA','Kultúra'],['VELEMENY','Vélemény']],'KOZELET'), 'Mentés és beküldés',
  async f=>{ const r=await wfP('news/articles',{title:f.t,lead:f.l,body:f.b,category:f.c}); await wfP(`news/articles/${r.article}/submit`,{}); return `Beküldve szerkesztésre: ${r.article}.`; }, 'edit', true);
A.wfEms = async () => { try{ const r=await api(`/work/ems?${wfQ()}`); modal('Mentő eseménylista', tbl3(['Hívás','Leírás','Állapot',''],r.calls.map(c=>`<tr><td><b>${esc(c.public_id)}</b><br><small>P${c.priority}</small></td><td><small>${esc(c.description)}</small></td><td>${esc(c.status)}</td>
  <td class="r">${c.transport?`<small>${esc(c.transport)}</small>`:`<button class="btn sm gold" data-a="wfEmsAcc" data-k="${c.public_id}">Vállalom</button>`}</td></tr>`),'Nincs nyitott mentős esemény.')
  +tbl3(['Szállítás','Állapot','Ellátás',''],r.transports.map(x=>`<tr><td><b>${esc(x.public_id)}</b></td><td>${esc(x.status)}</td><td><small>${(x.treatments||[]).map(t=>t.kind).join(', ')}</small></td>
  <td class="r nw"><button class="btn sm" data-a="wfTreat" data-k="${x.public_id}">Ellátás</button> <button class="btn sm" data-a="wfEmsTr" data-k="${x.public_id}">Szállítás</button></td></tr>`),'')); }catch(e){ toast(errOf(e),'bad'); } };
A.wfEmsAcc = el => wfDo(wfP('ems/accept',{call:el.dataset.k}), r=>`Eset vállalva (${r.transport}). A helyszínre érkezést a játék igazolja.`);
A.wfTreat = el => form3('Kezelés rögzítése', fS('t','Kezelés',[['ELSOSEGELY','Elsősegély'],['SEBELLATAS','Sebellátás'],['SINELES','Sínelés'],['OXIGEN','Oxigén'],['UJRAELESZTES','Újraélesztés'],['FAJDALOMCSILLAPITAS','Fájdalomcsillapítás'],['MEGFIGYELES','Megfigyelés']],'ELSOSEGELY')+fI('n','Megjegyzés',''), 'Rögzítés',
  async f=>{ await wfP(`ems/${el.dataset.k}/treat`,{treatment:f.t,note:f.n||undefined}); return 'Kezelés rögzítve.'; }, 'med');
A.wfEmsTr = el => form3('Kórházba szállítás', fI('h','Kórház','Nemesis Központi Kórház'), 'Indulás', async f=>{ await wfP(`ems/${el.dataset.k}/transport`,{hospital:f.h}); return 'Szállítás megkezdve – az átadást a játék igazolja.'; }, 'med');
A.wfFire = async () => { try{ const r=await api(`/work/fire?${wfQ()}`); modal('Tűzoltó eseménylista', tbl3(['Hívás','Leírás','Esemény',''],r.calls.map(c=>`<tr><td><b>${esc(c.public_id)}</b></td><td><small>${esc(c.description)}</small></td><td>${esc(c.incident||'—')}</td>
  <td class="r"><button class="btn sm gold" data-a="wfFireResp" data-k="${c.public_id}">Vonulás</button></td></tr>`),'Nincs nyitott tűzoltói esemény.')
  +tbl3(['Esemény','Fajta','Állapot','>Mentett',''],r.incidents.map(x=>`<tr><td><b>${esc(x.public_id)}</b></td><td>${esc(x.kind)}</td><td>${esc(x.status)}</td><td class="r">${x.rescued}</td>
  <td class="r nw"><button class="btn sm" data-a="wfRescue" data-k="${x.public_id}">Mentés</button> <button class="btn sm" data-a="wfFireClose" data-k="${x.public_id}">Lezárás</button></td></tr>`),'')); }catch(e){ toast(errOf(e),'bad'); } };
A.wfFireResp = el => form3('Vonulás', fS('k','Eseménytípus (első egységnek)',[['LAKASTUZ','Lakástűz'],['JARMUTUZ','Járműtűz'],['IPARI_TUZ','Ipari tűz'],['MUSZAKI_MENTES','Műszaki mentés'],['VIZI_MENTES','Vízi mentés'],['EGYEB','Egyéb']],'LAKASTUZ')+fS('s','Súlyosság',[['1','1'],['2','2'],['3','3'],['4','4'],['5','5']],'2'), 'Vonulás',
  async f=>{ const r=await wfP('fire/respond',{call:el.dataset.k,kind:f.k,severity:parseInt(f.s,10)}); return r.commander?`Műveletirányító vagy (${r.incident}).`:`Csatlakoztál (${r.incident}).`; }, 'alert');
A.wfRescue = el => form3('Mentés rögzítése', fI('p','Kimentett személyek','1','inputmode="numeric"'), 'Rögzítés', async f=>{ const r=await wfP(`fire/${el.dataset.k}/rescue`,{people:parseInt(f.p,10)||1}); return `Összesen ${r.rescued} mentett.`; }, 'heart');
A.wfFireClose = el => form3('Lezárás és jelentés', `<label class="fl">Szolgálati jelentés (min. 20 karakter)</label><textarea class="inp" name="r" rows="5"></textarea>`, 'Lezárás', async f=>{ await wfP(`fire/${el.dataset.k}/close`,{report:f.r}); return 'Esemény lezárva.'; }, 'check');
A.wfSecRep = () => form3('Vagyonőri eseményjelentés', fI('c','Őrzési szerződés (ORZ-…)','')+`<label class="fl">Esemény leírása</label><textarea class="inp" name="t" rows="4"></textarea>`+fS('p','Rendőrség értesítése (112, állampolgári bejelentés)',[['0','Nem'],['1','Igen']],'0'), 'Jelentés',
  async f=>{ const r=await wfP('security/report',{contract:f.c,text:f.t,notifyPolice:f.p==='1'}); return r.policeCall?`Jelentés rögzítve, bejelentés: ${r.policeCall}.`:'Jelentés rögzítve.'; }, 'shieldc');

/* ---------------- CÉGVEZETŐ: vezérlőközpont ---------------- */
PAGES_LIVE.cegem = () => {
  const c=LIVE.char&&LIVE.char.id; if(WF.cid!==c){ WF.cid=c; WF.d={}; WF.biz=null; }
  const head = hero('Cégvezérlő','Business 2.0: dolgozók, megrendelések, ajánlatok, készlet, járművek, pénzügyek és teljesítmény – a meglévő vállalkozásodra épül.',
    `<button class="btn" data-a="wfRefresh">${I('refresh')}Frissítés</button>`);
  const mine=wfNeed('mybiz','/businesses'); if(mine===undefined) return head+loading(); if(mine.__err) return head+wfErr(mine);
  const list=(mine.items||[]).filter(b=>b.status==='ACTIVE'); if(!list.length) return head+`<div class="panel"><div class="pb">Nincs vezetett vállalkozásod – alapíts egyet a Vállalkozások oldalon.</div></div>`;
  if(!WF.biz||!list.find(b=>b.publicId===WF.biz)) WF.biz=list[0].publicId;
  const sel=`<div class="panel"><div class="pb" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${list.map(b=>`<button class="btn ${b.publicId===WF.biz?'gold':''}" data-a="wfBiz" data-k="${b.publicId}">${I('building')}${esc(b.name)}</button>`).join('')}</div></div>`;
  const t=WF.btab, B=WF.biz;
  const tabs=`<div class="tabs mt">${[['vez','Vezérlőpult','chart'],['dolg','Dolgozók','users'],['rend','Megrendelések','box'],['ajan','Ajánlatok és számlák','file'],['jarm','Eszközök és járművek','car'],['penz','Pénzügy','coins']].map(([k,n,ic])=>`<button style="display:inline-flex;align-items:center;gap:6px" class="${t===k?'on':''}" data-a="wfBTab" data-k="${k}">${I(ic)}${n}</button>`).join('')}</div>`;
  let b='';
  if(t==='vez'){ const x=wfNeed(`cc:${B}`,`/work/biz/${B}/control`); b = x===undefined?loading():(wfErr(x)||wfVez(x)); }
  if(t==='dolg'){ const x=wfNeed(`pos:${B}`,`/work/biz/${B}/positions`); b = x===undefined?loading():(wfErr(x)||wfDolg(x)); }
  if(t==='rend'){ const x=wfNeed(`po:${B}`,`/work/biz/${B}/purchase-orders`), d=wfNeed('demand','/work/demand'); b = (x===undefined||d===undefined)?loading():(wfErr(x)||wfRend(x,d)); }
  if(t==='ajan'){ const x=wfNeed(`rv:${B}`,`/work/biz/${B}/receivables`), cu=wfNeed(`crm:${B}`,`/work/biz/${B}/customers`); b = (x===undefined||cu===undefined)?loading():(wfErr(x)||wfAjan(x,cu)); }
  if(t==='jarm'){ const x=wfNeed(`as:${B}`,`/work/biz/${B}/assets`); b = x===undefined?loading():(wfErr(x)||wfJarm(x)); }
  if(t==='penz'){ const x=wfNeed(`pnl:${B}`,`/work/biz/${B}/pnl?days=30`); b = x===undefined?loading():(wfErr(x)||wfPenz(x)); }
  return head+sel+tabs+b;
};
function wfVez(x){ const ts=Object.fromEntries((x.tasks||[]).map(r=>[r.state,r.n]));
  return `${x.business.insolvency==='PROCEEDING'?`<div class="hint" style="margin:12px 0">A vállalkozás csődeljárás alatt áll: új kötelezettséget nem vállalhat, amíg a tartozást nem rendezi.</div>`:''}
  <div class="grid g4 mt">${stat('users','Dolgozók',x.staff.n,`${x.onShift.n} műszakban`)+stat('check','Feladatok (7 nap)',(ts.VERIFIED||0),`igazolt · ${(ts.OPEN||0)} kiírva`)+stat('star','Hírnév',x.business.reputation??'—','ügyfél-értékelésekből')+stat('box','Készlet',x.stockLines.units,`${x.stockLines.n} tétel`)}</div>
  <div class="grid g2 mt"><div class="panel"><div class="ph">${I('chart','gi')} Teljesítmény szakmánként (30 nap)</div>${tbl3(['Szakma','>Igazolt','>Értékelés'],(x.perf||[]).map(p=>`<tr><td>${esc(p.profession_code)}</td><td class="r">${p.verified}</td><td class="r">${p.rating??'—'}</td></tr>`))}</div>
    <div class="panel"><div class="ph">${I('target','gi')} Elvállalt NPC-megrendelések</div>${tbl3(['Megrendelés','Profil','>Keret','Lejárat'],(x.npcOrders||[]).map(o=>`<tr><td>${esc(o.public_id)}</td><td>${esc(o.profile_code)}</td><td class="r">${money(N(o.budget))}</td><td>${dt(o.expires_at)}</td></tr>`),'Nincs.')}
      <div class="hint" style="margin:0 16px 12px">${x.openQuotes.n} nyitott ajánlat · ${x.openOrders.n} folyamatban lévő beszerzés · ${x.fleet.n} céges jármű · szerepköröd: ${esc(x.role)}</div></div></div>`; }
function wfDolg(x){
  return `<div class="panel mt"><div class="ph">${I('users','gi')} Vezetői szerepkörök <button class="btn sm gold" style="margin-left:auto" data-a="wfPos">${I('plus')}Szerepkör kiosztása</button></div>${tbl3(['Karakter','Név','Szerepkör','Titulus','Kiosztva'],(x.items||[]).map(p=>`<tr><td>${esc(p.public_id)}</td><td>${esc(p.name)}</td><td><b>${esc(p.role)}</b></td><td>${esc(p.title||'')}</td><td>${dt(p.granted_at)}</td></tr>`),'Csak a tulajdonos(ok) vezetnek.')}
    <div class="pb" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-a="wfPost">${I('plus')}Álláshirdetés feladása</button><button class="btn" data-a="wfBonus">${I('gift')}Prémium</button><button class="btn" data-a="wfReview">${I('star')}Értékelés</button><button class="btn" data-a="wfDismiss">${I('logout')}Elbocsátás</button><button class="btn" data-a="wfIssue">${I('key')}Eszközkiadás</button></div>
    <div class="hint" style="margin:0 16px 12px">A bérfizetés a meglévő bérszámfejtéssel fut (Vállalkozások → Bérfizetés): az igazolt feladatok darabbére, a jutalék, a prémium és a fizetett szabadság egyszer kerül a bérjegyzékre.</div></div>`; }
function wfRend(x, d){
  return `<div class="grid g2 mt"><div class="panel"><div class="ph">${I('box','gi')} Beszerzések és B2B rendelések <button class="btn sm gold" style="margin-left:auto" data-a="wfPO">${I('plus')}Új beszerzés</button></div>${tbl3(['Rendelés','Tétel','Partner','Állapot',''],(x.items||[]).map(p=>`<tr><td><b>${esc(p.public_id)}</b><br><small>${dt(p.created_at)}</small></td><td>${p.quantity} × ${esc(p.item_code)}<br><small>${money(N(p.unit_price))}/db</small></td>
      <td>${p.outgoing?esc(p.supplier||p.npc_source||''):esc(p.buyer)}</td><td>${esc(p.status)}</td><td class="r nw">${!p.outgoing&&p.status==='SENT'?`<button class="btn sm gold" data-a="wfPODec" data-k="${p.public_id}">Visszaigazolás</button>`:''}${p.outgoing&&p.status==='SHIPPED'?`<button class="btn sm" data-a="wfPORecv" data-k="${p.public_id}">Bevételezés</button>`:''}</td></tr>`),'Nincs rendelés.')}
      <div class="hint" style="margin:0 16px 12px">Az áru a raktáros bevételezésével kerül készletre (raktáros hiányában vezetői bevételezés, jutalék nélkül, naplózva).</div></div>
    <div class="panel"><div class="ph">${I('target','gi')} NPC-keresleti börze</div>${tbl3(['Megrendelés','Fajta','>Keret','Lejárat',''],(d.items||[]).map(o=>`<tr><td><b>${esc(o.public_id)}</b><br><small>${esc(o.name)}</small></td><td>${esc(o.kind)}</td><td class="r">${money(N(o.budget))}</td><td>${dt(o.expires_at)}</td>
      <td class="r"><button class="btn sm gold" data-a="wfNpc" data-k="${o.public_id}" data-kind="${o.kind}">Elvállalom</button></td></tr>`),'Ma nincs nyitott NPC-megrendelés.')}
      <div class="hint" style="margin:0 16px 12px">A keret letétben van; kifizetés csak igazolt teljesítés után, a minőséggel arányosan. Az NPC-kereslet nem teremt pénzt.</div></div></div>`; }
function wfAjan(x, cu){
  return `<div class="panel mt"><div class="ph">${I('file','gi')} Kiállított számlák (kintlévőség) <button class="btn sm gold" style="margin-left:auto" data-a="wfQuote">${I('plus')}Árajánlat</button></div>${tbl3(['Számla','Vevő','>Bruttó','Állapot','Határidő'],(x.issued||[]).map(i=>`<tr><td><b>${esc(i.public_id)}</b><br><small>${esc(i.subject)}</small></td><td>${esc(i.party)}</td><td class="r">${money(N(i.gross))}</td><td>${esc(i.status)}</td><td>${dt(i.due_at)}</td></tr>`),'Nincs kiállított számla.')}</div>
    <div class="grid g2 mt"><div class="panel"><div class="ph">${I('coins','gi')} Kapott számlák (tartozás)</div>${tbl3(['Számla','Kiállító','>Bruttó','Állapot',''],(x.received||[]).map(i=>`<tr><td><b>${esc(i.public_id)}</b></td><td>${esc(i.party)}</td><td class="r">${money(N(i.gross))}</td><td>${esc(i.status)}</td><td class="r">${['ISSUED','OVERDUE'].includes(i.status)?`<button class="btn sm gold" data-a="wfPay" data-k="${i.public_id}">Fizetés</button>`:''}</td></tr>`),'Nincs.')}</div>
      <div class="panel"><div class="ph">${I('users','gi')} Ügyfelek (CRM)</div>${tbl3(['Ügyfél','>Rendelés','>Forgalom'],(cu.items||[]).map(c=>`<tr><td>${esc(c.name)}</td><td class="r">${c.orders}</td><td class="r">${money(N(c.revenue))}</td></tr>`),'Még nincs ügyfél.')}</div></div>`; }
function wfJarm(x){
  return `<div class="panel mt"><div class="ph">${I('car','gi')} Eszköz- és flottanyilvántartás <button class="btn sm gold" style="margin-left:auto" data-a="wfFleet">${I('plus')}Céges jármű</button> <button class="btn sm" data-a="wfAsset">${I('plus')}Gép / eszköz</button></div>
    ${tbl3(['Eszköz','Fajta','>Érték','Állapot','Használó'],(x.items||[]).map(a=>`<tr><td><b>${esc(a.name)}</b><br><small>${esc(a.public_id)}</small></td><td>${esc(a.kind)}</td><td class="r">${money(N(a.value))}</td><td>${a.disposed_at?'Kivezetve':(a.condition_pct!=null?`${a.condition_pct}%`:'Aktív')}</td><td>${esc(a.holder||'')}</td></tr>`),'Nincs nyilvántartott eszköz.')}</div>`; }
function wfPenz(x){
  return `<div class="grid g4 mt">${stat('coins','Egyenleg',money(N(x.balance)),'')+stat('trend','Működési bevétel (30 nap)',money(N(x.operatingIncome)),'')+stat('trend','Működési kiadás',money(N(x.operatingExpense)),'')+stat('chart','Eredmény',money(N(x.result)),`kintlévőség ${money(N(x.receivables))} · tartozás ${money(N(x.payables))}`)}</div>
    <div class="panel mt"><div class="ph">${I('chart','gi')} Eredménykimutatás tételtípusonként (főkönyvből)</div>${tbl3(['Tétel','>Bevétel','>Kiadás'],(x.lines||[]).map(l=>`<tr><td>${esc(l.type)}</td><td class="r">${money(N(l.income))}</td><td class="r">${money(N(l.expense))}</td></tr>`))}
      <div class="hint" style="margin:0 16px 12px">Az ÁFA, a bérjárulékok és a személyi jövedelemadó a meglévő adórendszer szerint a kincstári adószámlára kerül.</div></div>`; }
const wfB = (path, body={}) => wfP(`biz/${WF.biz}/${path}`, body);
const wfBRe = () => { for(const k of Object.keys(WF.d)) if(k.includes(':')||k==='demand') delete WF.d[k]; render(); };
A.wfBiz = el => { WF.biz=el.dataset.k; render(); };
A.wfBTab = el => { WF.btab=el.dataset.k; render(); };
A.wfPos = () => form3('Szerepkör kiosztása', fI('m','Dolgozó / tag (NB-…)','')+fS('r','Szerepkör',[['MANAGER','Ügyvezető-helyettes'],['HR','HR'],['FINANCE','Pénzügy'],['OPERATIONS','Üzemeltetés'],['SALES','Értékesítés'],['STAFF','Munkatárs'],['','(szerepkör visszavonása)']],'STAFF')+fI('t','Titulus (opcionális)',''), 'Mentés',
  async f=>{ await wfB('positions',{member:f.m,role:f.r||null,title:f.t||undefined}); wfBRe(); return 'Szerepkör mentve (naplózva).'; }, 'users');
A.wfPost = () => form3('Álláshirdetés', fI('j','Munkakör kódja (pl. TAXIS, SZAKACS)','')+fI('p','Szakma kódja (Job Engine)','')+fI('r','Bér (NFt / óra vagy egység)','')+fS('e','Foglalkoztatás',[['FULL','Teljes munkaidő'],['PART','Részmunkaidő'],['CASUAL','Alkalmi']],'FULL')+fI('h','Heti óra','40','inputmode="numeric"')+fI('tr','Próbaidő (nap)','0','inputmode="numeric"')+fI('c','Jutalék (bázispont, 100 = 1%)','0','inputmode="numeric"'), 'Közzététel',
  async f=>{ await P3('/jobs/postings',{characterId:LIVE.char.id,businessId:WF.biz,jobCode:f.j.trim().toUpperCase(),profession:f.p.trim().toUpperCase()||undefined,rate:f.r||undefined,employmentType:f.e,weeklyHours:parseInt(f.h,10)||undefined,trialDays:parseInt(f.tr,10)||0,commissionBps:parseInt(f.c,10)||0,slots:5}); return 'Hirdetés közzétéve.'; }, 'plus', true);
A.wfBonus = () => form3('Prémium', fI('c','Szerződés (MSZ-…)','')+fI('a','Összeg (NFt)','')+fI('r','Indoklás',''), 'Jóváhagyás', async f=>{ await wfP(`contracts/${f.c}/bonus`,{amount:f.a,reason:f.r,idempotencyKey:newKey()}); return 'Prémium rögzítve – a következő bérfizetéssel jár.'; }, 'gift');
A.wfReview = () => form3('Teljesítményértékelés', fI('c','Szerződés (MSZ-…)','')+fI('p','Időszak (ÉÉÉÉ-HH)',new Date().toISOString().slice(0,7))+fS('s','Pont',[['5','5'],['4','4'],['3','3'],['2','2'],['1','1']],'4')+fI('t','Szöveges értékelés',''), 'Mentés',
  async f=>{ await wfP(`contracts/${f.c}/review`,{period:f.p,score:parseInt(f.s,10),text:f.t}); return 'Értékelés mentve.'; }, 'star');
A.wfDismiss = () => form3('Elbocsátás', fI('c','Szerződés (MSZ-…)','')+fS('k','Mód',[['DISMISSAL','Elbocsátás (felmondási idővel)'],['TRIAL_END','Próbaidő alatti megszüntetés'],['MUTUAL','Közös megegyezés']],'DISMISSAL')+fI('r','Indoklás',''), 'Rögzítés',
  async f=>{ await wfP(`contracts/${f.c}/terminate`,{kind:f.k,reason:f.r}); return 'Rögzítve – a nyitott műszak, feladatok és eszközök rendezése automatikus.'; }, 'logout');
A.wfIssue = () => form3('Eszközkiadás', fI('c','Szerződés (MSZ-…)','')+fS('k','Fajta',[['UNIFORM','Munkaruha'],['TOOL','Szerszám'],['VEHICLE','Szolgálati jármű']],'TOOL')+fI('i','Tárgykód (munkaruha / szerszám)','')+fI('s','Telephely (készletből)','')+fI('p','Rendszám (járműnél)',''), 'Kiadás',
  async f=>{ await wfP(`contracts/${f.c}/issue`,{kind:f.k,item:f.i||undefined,siteId:f.s||undefined,plate:f.p||undefined}); return 'Kiadva – a szerződés megszűnésekor automatikusan visszajár.'; }, 'key');
A.wfPO = () => form3('Új beszerzés', fI('s','Cél-telephely azonosítója','')+fI('src','NPC-forrás (pl. IMP_VETOMAG_BUZA) – VAGY –','')+fI('sup','Beszállító cég (VLL-…)','')+fI('i','Tárgykód (B2B)','')+fI('q','Mennyiség','1','inputmode="numeric"')+fI('u','Egységár (B2B)',''), 'Rendelés',
  async f=>{ const r=await wfB('purchase-orders',{siteId:f.s,source:f.src||undefined,supplier:f.sup||undefined,item:f.i||undefined,quantity:parseInt(f.q,10)||1,unitPrice:f.u||undefined,idempotencyKey:newKey()}); wfBRe(); return `Rendelés: ${r.po} (${r.status}).`; }, 'box', true);
A.wfPODec = el => form3('B2B rendelés visszaigazolása', fI('s','Kiszállító telephely azonosítója','')+fS('a','Döntés',[['1','Elfogadás és kiszállítás'],['0','Elutasítás']],'1'), 'Mentés',
  async f=>{ await wfP(`purchase-orders/${el.dataset.k}/decide`,{accept:f.a==='1',fromSiteId:f.s||undefined}); wfBRe(); return 'Mentve.'; }, 'check');
A.wfPORecv = el => confirmBox('Vezetői bevételezés','Csak ha nincs raktáros: a bevételezés jutalék nélkül, naplózva történik.', ()=>wfDo(wfP(`purchase-orders/${el.dataset.k}/receive`,{}),'Bevételezve.').then(wfBRe));
A.wfNpc = el => form3('NPC-megrendelés elvállalása', (el.dataset.kind==='RETAIL'?fI('i','Bolti tárgykód (a polcárad szerint)',''):'')+`<div class="hint">A megfelelő szakmai munkafolyamat jön létre; a kifizetés az igazolt teljesítés után a letétből történik.</div>`, 'Elvállalom',
  async f=>{ const r=await wfP(`demand/${el.dataset.k}/accept`,{business:WF.biz,item:f.i||undefined}); wfBRe(); return `Elvállalva: ${r.order}.`; }, 'target');
A.wfQuote = () => form3('Árajánlat', fI('qc','Ügyfél (NB-… vagy VLL-…)','')+fS('qb','Ügyfél típusa',[['0','Magánszemély'],['1','Vállalkozás']],'0')+fI('qs','Tárgy','')+fI('qt1','1. tétel','')+fI('qa1','1. tétel nettó ára','')+fI('qt2','2. tétel (opcionális)','')+fI('qa2','2. tétel ára',''), 'Küldés',
  async f=>{ const lines=[[f.qt1,f.qa1],[f.qt2,f.qa2]].filter(x=>x[0]&&x[1]).map(([text,amount])=>({text,amount})); const r=await wfB('quotes',{customer:f.qc,customerIsBusiness:f.qb==='1',subject:f.qs,lines}); wfBRe(); return `Ajánlat elküldve: ${r.quote} (${money(N(r.total))} + ÁFA).`; }, 'file', true);
A.wfFleet = () => form3('Céges jármű vásárlása', fI('m','Típuskód (pl. PANNON_CITY)',''), 'Vásárlás', async f=>{ const r=await wfB('fleet',{modelCode:f.m.trim().toUpperCase(),idempotencyKey:newKey()}); wfBRe(); return `Céges jármű: ${r.plate}.`; }, 'car');
A.wfAsset = () => form3('Gép / eszköz beszerzése', fS('k','Fajta',[['MACHINE','Gép'],['TOOL','Szerszám'],['EQUIPMENT','Berendezés']],'MACHINE')+fI('n','Megnevezés','')+fI('v','Érték (NFt)',''), 'Beszerzés',
  async f=>{ await wfB('assets',{kind:f.k,name:f.n,value:f.v,idempotencyKey:newKey()}); wfBRe(); return 'Eszköz nyilvántartásba véve.'; }, 'hammer');

/* ---------------- OWNER: Munkaerő ---------------- */
async function wfAdmLoad(d){ d.wf=await api('/owner/work/overview'); }
function wfAdmBody(d){ const o=d.wf; if(!o) return loading(); const dm=o.demand||{};
  return `<div class="grid g4">${stat('brief','Szakmák',o.professions.length,`${o.professions.filter(p=>p.active&&p.module_status==='ACTIVE').length} aktív`)+stat('users','Foglalkoztatottak',o.professions.reduce((s,p)=>s+p.employed,0),(o.employment||[]).map(e=>`${WF_EMP[e.employment_type]||e.employment_type}: ${e.n}`).join(' · '))
    +stat('target','NPC-keret',money(N(dm.balance)),`letétben: ${money(N(dm.escrow))}`)+stat('clock','Webes műszakok (7 nap)',(o.shifts||[]).reduce((s,x)=>s+x.n,0),(o.shifts||[]).map(x=>`${x.status}: ${x.n}`).join(' · '))}</div>
  <div class="hint" style="margin:12px 0">Minden módosítás indoklást kér és auditnaplóba kerül. A szakmamodulok ki- és bekapcsolása az Életvitel (LIFE) → Modulok fülön történik (függőség-ellenőrzéssel).</div>
  <div class="panel mt"><div class="ph">${I('brief','gi')} Szakmák, követelmények, napi korlátok</div>${tbl3(['Szakma','Modul','Követelmény','>Napi korlát','>Foglalkoztatott','>Igazolt (7 nap)','Aktív',''],o.professions.map(p=>`<tr><td><b>${esc(p.name)}</b><br><small>${p.code} · ${esc(p.category)}</small></td><td><small>${esc(p.module_id)}</small><br>${p.module_status==='ACTIVE'?'<span class="tag g">aktív</span>':`<span class="tag r">${esc(p.module_status||'—')}</span>`}</td>
    <td><small>${(p.required_licenses||[]).join(', ')||'—'}</small></td><td class="r">${p.daily_task_cap}</td><td class="r">${p.employed}</td><td class="r">${p.verified7d}</td><td>${p.active?'<span class="tag g">igen</span>':'<span class="tag r">nem</span>'}</td>
    <td class="r"><button class="btn sm" data-a="wfAdmProf" data-k="${p.code}" data-cap="${p.daily_task_cap}" data-act="${p.active?1:0}">Szerkesztés</button></td></tr>`))}</div>
  <div class="grid g2 mt"><div class="panel"><div class="ph">${I('coins','gi')} Munkakörök – alapbér és jutalom</div>${tbl3(['Kód','Munkakör','Bér','>Alapbér',''],o.jobs.map(j=>`<tr><td>${j.code}</td><td>${esc(j.name)}</td><td><small>${j.pay_type==='HOURLY'?'órabér':'darabbér'}</small></td><td class="r">${money(N(j.default_rate))}</td><td class="r"><button class="btn sm" data-a="wfAdmJob" data-k="${j.code}">Módosítás</button></td></tr>`))}</div>
    <div class="panel"><div class="ph">${I('layers','gi')} Termelési kapacitások – véges lelőhelyek</div>${tbl3(['Lelőhely','Fajta','>Elérhető / kapacitás','>Regen / nap','>Max / feladat','>Költség',''],o.capacity.map(n=>`<tr><td><b>${esc(n.name)}</b><br><small>${n.code}</small></td><td>${n.kind}</td><td class="r">${n.available} / ${n.capacity}</td><td class="r">${n.regen_per_day}</td><td class="r">${n.per_task_max}</td><td class="r">${money(N(n.operating_cost))}</td>
      <td class="r"><button class="btn sm" data-a="wfAdmNode" data-k="${n.code}">Módosítás</button></td></tr>`))}<div class="hint" style="margin:0 16px 12px">Földterület: ${(o.land||[]).map(l=>`${l.status} ${l.n} db (${l.ha} ha)`).join(' · ')}</div></div></div>
  <div class="panel mt"><div class="ph">${I('target','gi')} NPC-megrendelések és gazdasági korlátok <button class="btn sm gold" style="margin-left:auto" data-a="wfAdmFund">${I('plus')}Keret feltöltése a kincstárból</button> <button class="btn sm" data-a="wfAdmGen">${I('refresh')}Mai generálás</button></div>
    ${tbl3(['Profil','Fajta','>Napi alap','>Ársáv','>Rugalmasság','Csak teszt','Aktív',''],(dm.profiles||[]).map(p=>`<tr><td><b>${esc(p.name)}</b><br><small>${p.code}</small></td><td>${p.kind}</td><td class="r">${p.base_per_day}</td><td class="r">${money(N(p.price_min))} – ${money(N(p.price_max))}</td><td class="r">${p.price_elasticity_pct}%</td><td>${p.test_only?'<span class="tag y">igen</span>':'nem'}</td><td>${p.active?'<span class="tag g">igen</span>':'<span class="tag r">nem</span>'}</td>
      <td class="r"><button class="btn sm" data-a="wfAdmDp" data-k="${p.code}">Módosítás</button></td></tr>`))}
    ${tbl3(['Profil','>Összes (14 nap)','>Teljesítve','>Elveszett','>Kifizetve'],(dm.byProfile||[]).map(p=>`<tr><td>${p.profile_code}</td><td class="r">${p.total}</td><td class="r">${p.fulfilled}</td><td class="r">${p.lost}</td><td class="r">${money(N(p.paid))}</td></tr>`),'Még nem volt generálás.')}
    <div class="hint" style="margin:0 16px 12px">A keret csak a kincstárból és az adóbevétel beállított hányadából töltődik; a napi plafon és a díjak a Gazdasági szabályozás „Munkaerő” csoportjaiban állíthatók. A csak-teszt profilok (pl. NPC taxiutas) éles környezetben nem generálódnak.</div></div>`; }
A.wfAdmProf = el => form3(`Szakma: ${el.dataset.k}`, fS('a','Aktív',[['1','Igen'],['0','Nem']],el.dataset.act)+fI('c','Napi feladatkorlát / dolgozó',el.dataset.cap,'inputmode="numeric"')+fI('l','Kötelező bizonyítványok (vesszővel, üresen hagyva változatlan)','')+fI('reason','Indoklás (kötelező)',''), 'Mentés',
  async f=>{ await api(`/owner/work/professions/${el.dataset.k}`,{method:'PATCH',body:{active:f.a==='1',dailyTaskCap:parseInt(f.c,10),...(f.l?{requiredLicenses:f.l.split(',').map(x=>x.trim()).filter(Boolean)}:{}),reason:f.reason}}); ADM.data.wf=null; admLoad(); return 'Mentve (naplózva).'; }, 'gear');
A.wfAdmJob = el => form3(`Munkakör: ${el.dataset.k}`, fI('r','Új alapbér (NFt)','')+fI('reason','Indoklás (kötelező)',''), 'Mentés', async f=>{ await api(`/owner/work/jobs/${el.dataset.k}`,{method:'PATCH',body:{defaultRate:f.r,reason:f.reason}}); ADM.data.wf=null; admLoad(); return 'Mentve – új szerződésekre érvényes.'; }, 'coins');
A.wfAdmNode = el => form3(`Lelőhely: ${el.dataset.k}`, fI('c','Kapacitás','')+fI('g','Regeneráció / nap','')+fI('m','Max / feladat','')+fI('o','Üzemeltetési költség / feladat (NFt)','')+fI('reason','Indoklás (kötelező)',''), 'Mentés',
  async f=>{ const body={reason:f.reason}; if(f.c) body.capacity=parseInt(f.c,10); if(f.g) body.regenPerDay=parseInt(f.g,10); if(f.m) body.perTaskMax=parseInt(f.m,10); if(f.o) body.operatingCost=parseInt(f.o,10); await api(`/owner/work/resources/${el.dataset.k}`,{method:'PATCH',body}); ADM.data.wf=null; admLoad(); return 'Mentve.'; }, 'layers');
A.wfAdmFund = () => form3('NPC-keret feltöltése', fI('a','Összeg (NFt) – a kincstárból','')+fI('n','Megjegyzés',''), 'Feltöltés', async f=>{ await P3('/owner/work/demand/fund',{amount:f.a,note:f.n||undefined,idempotencyKey:newKey()}); ADM.data.wf=null; admLoad(); return 'Keret feltöltve (főkönyvi átvezetés).'; }, 'coins');
A.wfAdmGen = () => P3('/owner/work/demand/generate',{}).then(r=>{ toast(r.replayed?'A mai generálás már lefutott.':`${r.generated} megrendelés, letétben ${money(N(r.reserved))}.`); ADM.data.wf=null; admLoad(); }).catch(e=>toast(errOf(e),'bad'));
A.wfAdmDp = el => form3(`Keresleti profil: ${el.dataset.k}`, fI('b','Napi alap darabszám','')+fI('lo','Ár minimum','')+fI('hi','Ár maximum','')+fI('e','Árrugalmasság (%)','')+fS('a','Aktív',[['','(változatlan)'],['1','Igen'],['0','Nem']],''), 'Mentés',
  async f=>{ const body={}; if(f.b) body.basePerDay=parseInt(f.b,10); if(f.lo) body.priceMin=f.lo; if(f.hi) body.priceMax=f.hi; if(f.e) body.elasticityPct=parseInt(f.e,10); if(f.a) body.active=f.a==='1'; await api(`/owner/work/demand/profiles/${el.dataset.k}`,{method:'PATCH',body}); ADM.data.wf=null; admLoad(); return 'Mentve (naplózva).'; }, 'target');
window.addEventListener('hashchange', () => { if(['munka','cegem'].includes(cur())){ WF.d={}; render(); } });
