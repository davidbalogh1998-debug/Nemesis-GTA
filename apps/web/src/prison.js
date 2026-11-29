/* =========================================================
   CORE 7.1 – Börtönélet (Prison Life) webes felület
   A meglévő dizájnelemekkel (hero, panel, stat, tbl3, tabs, tag, form3). Az idő, a beszámítás, a bér és minden döntés
   KIZÁRÓLAG szerveroldali; a felület csak megjeleníti. A fizikai fogvatartás a játékszerver feladata (nincs hiteles adapter).
   ========================================================= */
const PL = { cid:null, me:undefined, ld:false, file:null, tab:'nap' };
async function plLoad(){ if(PL.ld) return; PL.ld=true; try{ PL.me=await api(`/prison-life/me?${cidQ()}`); }catch(e){ PL.me=null; toast(errOf(e),'bad'); } finally{ PL.ld=false; render(); } }
const plRe = async () => { PL.me=undefined; await plLoad(); };
const PLACT = { ETKEZES:'Étkezés', MUNKA:'Munka', PROGRAM:'Program', EDZES:'Edzés', LATOGATAS:'Látogatás', BOLT:'Börtönbolt', PIHENES:'Pihenés' };
const PLEV = { ADMIT:'Befogadás', SERVED:'Letöltött idő', WORK:'Munka-beszámítás', GOOD_CONDUCT:'Jó magaviselet', REHAB:'Program-jóváírás', DISCIPLINE:'Fegyelmi', DISCIPLINE_ANNULLED:'Fegyelmi megsemmisítve',
  PAROLE:'Feltételes szabadság', PAROLE_REVOKED:'Feltételes szabadság visszavonva', RELEASE:'Szabadulás', ADDED_SENTENCE:'Büntetés-hozzáadás' };
const PLDISC = [['ENGEDETLENSEG','Engedetlenség'],['RENDBONTAS','Rendbontás'],['TILTOTT_TARGY','Tiltott tárgy'],['VEREKEDES','Verekedés'],['MUNKAMEGTAGADAS','Munkamegtagadás'],['SZOKESI_KISERLET','Szökési kísérlet'],['EGYEB','Egyéb']];
const mins = m => m>=60?`${Math.floor(m/60)} ó ${m%60} p`:`${m} p`;

{ const _nav=cxNav; cxNav = nav => { const out=_nav(nav); if(!LIVE.char) return out;
  const i=out.findIndex(n=>n[0]==='nyomok'); out.splice(i<0?out.length:i+1,0,['borton','Börtönélet','lock']); return out; }; }

PAGES_LIVE.borton = () => {
  const c=LIVE.char&&LIVE.char.id; if(PL.cid!==c){ PL.cid=c; PL.me=undefined; PL.file=null; }
  const head = hero('Börtönélet','A fogvatartás ideje szerveroldalon telik – a kijelentkezés, az újracsatlakozás vagy a kliens órája nem befolyásolja.',
    `<button class="btn" data-a="plRefresh">${I('refresh')}Frissítés</button><button class="btn" data-a="plGuard">${I('shieldc')}Őri nyilvántartás</button>`);
  if(PL.me===undefined){ plLoad(); return head+loading(); }
  const m=PL.me; if(!m) return head+`<div class="panel"><div class="pb">Az adatok nem tölthetők be.</div></div>`;
  const off = m.moduleActive===false?`<div class="hint" style="margin:0 0 12px">A Börtönélet modul ki van kapcsolva: a tevékenységek szünetelnek, de a büntetési idő tovább telik és a szabadulás a szabályok szerint megtörténik.</div>`:'';
  return head+off+(m.inCustody?plCustody(m):plFree(m))+(PL.file?plFileView(PL.file):'');
};
function plRecord(m){ const r=m.record, x=m.reintegration;
  return `<div class="grid g2 mt"><div class="panel"><div class="ph">${I('shield','gi')} Bűnügyi nyilvántartás</div><div class="pb">
      <div class="row">${I('alert')}Aktív bejegyzés<b>${r.active}</b></div>${r.eligibleAt?`<div class="row">${I('clock')}Mentesítés legkorábban<b>${dt(r.eligibleAt)}</b></div>`:''}
      ${r.reason?`<div class="hint">${esc(r.reason)}</div>`:''}${r.active&&r.eligible?`<button class="btn gold" data-a="plExpunge">${I('check')}Mentesítés kérése</button>`:''}</div>
      ${tbl3(['Dátum','Bejegyzés','Állapot'],(r.items||[]).map(i=>`<tr><td class="nw">${dt(i.created_at)}</td><td>${esc(i.offense||i.kind||'')}</td><td>${i.expunged_at?'<span class="tag g">Mentesítve</span>':'<span class="tag r">Aktív</span>'}</td></tr>`))}</div>
    <div class="panel"><div class="ph">${I('users','gi')} Visszailleszkedési program</div><div class="pb">${x?`<div class="row">${I('flag')}Állapot<b>${{ACTIVE:'Folyamatban',COMPLETED:'Teljesítve',FAILED:'Sikertelen'}[x.status]||x.status}</b></div>
      <div class="row">${I('clock')}Vége<b>${dt(x.endsAt)}</b></div>${Object.entries(x.checklist||{}).map(([k,v])=>`<div class="row">${I(v?'check':'x')}${{munka:'Munkaviszony vagy cégtagság',lakhatas:'Lakhatás (saját ingatlan / bérlet)',nincsUjItelet:'Nincs új jogerős ítélet'}[k]||k}<b>${v?'Igen':'Még nem'}</b></div>`).join('')}
      <div class="hint">A sikeresen teljesített program a mentesítés várakozási idejét felezi.</div>`:'<div class="hint">Szabaduláskor indul.</div>'}</div></div></div>`; }
function plFree(m){ return `<div class="panel"><div class="pb">${I('unlock')} Jelenleg nem vagy fogvatartott.</div></div>`+plRecord(m); }
function plCustody(m){ const i=m.inmate, t=PL.tab;
  const credit=i.workCredit+i.goodConduct+i.rehabCredit, target=i.sentence+i.disciplineAdded;
  const top=`<div class="grid g4">${stat('clock','Hátralévő idő',mins(i.remaining),i.estimatedReleaseAt?`várható szabadulás: ${dt(i.estimatedReleaseAt)}`:'csak a játékban töltött idő számít')
    +stat('lock','Büntetés',mins(target),i.disciplineAdded?`ebből fegyelmi: ${mins(i.disciplineAdded)}`:'')+stat('check','Letöltve + jóváírás',`${mins(i.served)} + ${mins(credit)}`,`munka ${i.workCredit} · magaviselet ${i.goodConduct} · program ${i.rehabCredit} perc`)
    +stat('star','Magaviselet',`${i.conduct} / 100`,i.paroleEligible?'feltételes szabadságra jogosult':(i.paroleAfter!=null?`feltételes: ${mins(i.paroleAfter)} után`:'feltételes szabadság nélkül'))}</div>
    <div class="row mt">${I('flag')}Most: <b>${m.routine.current?esc(m.routine.current.name):'—'}</b>&nbsp;<small>${m.routine.current?m.routine.current.activities.map(a=>PLACT[a]||a).join(', '):''}${m.routine.enforced?'':' (a napirend nincs kikényszerítve)'}</small></div>`
    + `<div class="tabs mt">${[['nap','Napirend és tevékenységek','clock'],['munka','Munka és programok','wrench'],['bolt','Börtönbolt','cart'],['kapcs','Látogatás és ügyvéd','users'],['nyilv','Nyilvántartás','doc']].map(([k,n,ic])=>`<button style="display:inline-flex;align-items:center;gap:6px" class="${t===k?'on':''}" data-a="plTab" data-k="${k}">${I(ic)}${n}</button>`).join('')}</div>`;
  let b='';
  if(t==='nap') b=`<div class="grid g2 mt"><div class="panel"><div class="ph">${I('heart','gi')} Tevékenységek (szerveroldali időtartam)</div><div class="pb" style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn" data-a="plAct" data-k="BORTON_ETKEZES">${I('food')}Étkezés</button><button class="btn" data-a="plAct" data-k="BORTON_PIHENES">${I('clock')}Pihenés</button><button class="btn" data-a="plAct" data-k="BORTON_EDZES">${I('star')}Edzés</button>
      <button class="btn gold" data-a="plAct" data-k="BORTON_MUNKA" ${m.job?'':'disabled'}>${I('wrench')}Munkaműszak${m.job?` – ${esc(m.job.name)}`:''}</button></div>
      ${tbl3(['Ma','Tevékenység'],(m.today||[]).map(x=>`<tr><td class="nw">${dt(x.created_at)}</td><td>${esc(PLACT[x.kind]||x.kind)}</td></tr>`))}</div>
    <div class="panel"><div class="ph">${I('clock','gi')} Napirend</div>${tbl3(['Idősáv','Blokk','Engedett'],m.routine.all.map(r=>`<tr${m.routine.current&&m.routine.current.code===r.code?' style="background:rgba(212,175,55,.08)"':''}><td class="nw">${r.start_hour}:00–${r.end_hour}:00</td><td>${esc(r.name)}</td><td><small>${r.activities.map(a=>PLACT[a]||a).join(', ')}</small></td></tr>`))}</div></div>`;
  if(t==='munka') b=`<div class="grid g2 mt"><div class="panel"><div class="ph">${I('wrench','gi')} Munkakörök</div>${tbl3(['Munkakör','>Beszámítás','>Bér / óra','>Min. magaviselet',''],m.jobs.map(j=>`<tr><td><b>${esc(j.name)}</b><br><small>${esc(j.skill_code||'')}</small></td><td class="r">+${j.credit_bonus_pct}%</td><td class="r">${money(N(j.wage_per_hour))}</td><td class="r">${j.min_conduct}</td>
      <td class="r">${m.job&&m.job.code===j.code?'<span class="tag g">Jelenlegi</span>':`<button class="btn sm" data-a="plJob" data-k="${j.code}">Jelentkezés</button>`}</td></tr>`))}
      <div class="hint" style="margin:0 16px 14px">A munkabér az intézmény költségvetéséből jár – fedezet nélkül nincs kifizetés (nincs pénzteremtés). Napi keret: ${m.limits.workDailyMaxMin} perc.</div></div>
    <div class="panel"><div class="ph">${I('shield','gi')} Rehabilitációs programok</div>${tbl3(['Program','>Foglalkozás','>Jóváírás','Állapot',''],m.programs.map(p=>`<tr><td><b>${esc(p.name)}</b><br><small>${esc(p.description||'')}</small></td><td class="r">${p.sessions_done||0}/${p.sessions_required}</td><td class="r">${p.credit_minutes} p</td><td>${p.status?tg({ACTIVE:['Folyamatban','o'],COMPLETED:['Teljesítve','g'],DROPPED:['Megszakadt','r']}[p.status]||[p.status,'']):'—'}</td>
      <td class="r">${p.status==='ACTIVE'?`<button class="btn sm gold" data-a="plProg" data-k="${p.code}">Foglalkozás</button>`:(p.status?'':`<button class="btn sm" data-a="plEnroll" data-k="${p.code}">Jelentkezés</button>`)}</td></tr>`))}</div></div>`;
  if(t==='bolt') b=`<div class="panel mt"><div class="ph">${I('cart','gi')} Börtönbolt – ma: ${money(N(m.shop.spentToday))} / ${money(N(m.shop.dailyCap))}</div>${m.shop.allowed?'':`<div class="hint" style="margin:12px 16px">A kiváltságaid fegyelmi miatt fel vannak függesztve.</div>`}
    ${tbl3(['Áru','>Ár','>Napi keret',''],m.shop.items.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td class="r">${money(N(x.price))}</td><td class="r">${x.daily_limit}</td><td class="r"><button class="btn sm" data-a="plBuy" data-k="${x.item_code}" ${m.shop.allowed?'':'disabled'}>Vásárlás</button></td></tr>`))}
    <div class="hint" style="margin:0 16px 14px">A vásárlás a folyószámládról történik, az intézmény számlájára (főkönyvi tétel). Megőrzött tárgyaid szabaduláskor hiánytalanul visszajárnak: ${(m.property||[]).map(p=>`${esc(p.name||p.item_code)} ×${p.quantity}`).join(', ')||'nincs'}.</div></div>`;
  if(t==='kapcs') b=`<div class="grid g2 mt"><div class="panel"><div class="ph">${I('users','gi')} Látogatások</div>${tbl3(['Időpont','Látogató','Típus','Állapot',''],(m.visits||[]).map(v=>`<tr><td class="nw">${dt(v.scheduled_at||v.created_at)}</td><td>${esc(v.visitor||'')}</td><td>${v.kind==='LAWYER'?'Ügyvédi':'Személyes'}</td><td>${esc(v.status)}</td>
      <td class="r">${v.status==='APPROVED'?`<button class="btn sm" data-a="plVisit" data-id="${v.public_id}">Megtartás</button>`:''}</td></tr>`))}</div>
    <div class="panel"><div class="ph">${I('lock','gi')} Ügyvédi kapcsolattartás (bizalmas – az őrök nem látják)</div><div class="pb">${(m.lawyers||[]).length?m.lawyers.map(l=>`<button class="btn sm" data-a="plLaw" data-k="${l.public_id}">${I('mail')}${esc(l.name)}</button>`).join(' '):'<div class="hint">Nincs kijelölt védő vagy jóváhagyott ügyvédi látogatás.</div>'}</div></div></div>`;
  if(t==='nyilv') b=`<div class="panel mt"><div class="ph">${I('shield','gi')} Fogvatartási idővonal (${esc(i.id)})</div>${tbl3(['Időpont','Esemény','>Perc','Megjegyzés'],(m.timeline||[]).map(e=>`<tr><td class="nw">${dt(e.created_at)}</td><td>${esc(PLEV[e.kind]||e.kind)}</td><td class="r">${e.minutes??''}</td><td><small>${esc(e.note||'')}</small></td></tr>`))}</div>
    <div class="panel mt"><div class="ph">${I('alert','gi')} Fegyelmi ügyek</div>${tbl3(['Azonosító','Típus','>Súly','>Hozzáadott','Állapot'],(m.discipline||[]).map(d=>`<tr><td>${d.public_id}</td><td>${esc((PLDISC.find(x=>x[0]===d.kind)||[,d.kind])[1])}</td><td class="r">${d.severity}</td><td class="r">${d.added_minutes} p</td><td>${d.status==='ANNULLED'?'<span class="tag g">Megsemmisítve</span>':'<span class="tag r">Hatályos</span>'}</td></tr>`))}</div>`+plRecord(m);
  return top+b;
}
function plFileView(f){ return `<div class="panel mt" style="border-color:rgba(212,175,55,.4)"><div class="ph">${I('shieldc','gi')} Őri nyilvántartás – ${esc(f.inmate.id)} · ${esc(f.inmate.name||'')}</div><div class="pb">
    <div class="grid g4">${stat('clock','Hátralévő',mins(f.inmate.remaining||0),'')+stat('star','Magaviselet',f.inmate.conduct,'')+stat('wrench','Munkakör',esc(f.inmate.job||'—'),'')+stat('flag','Állapot',esc(f.inmate.status||''),'')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn red" data-a="plDisc" data-id="${f.inmate.id}">${I('alert')}Fegyelmi rögzítése</button><button class="btn" data-a="plAssign" data-id="${f.inmate.id}">${I('wrench')}Munkakör kijelölése</button>
      <button class="btn" data-a="plRevoke" data-id="${f.inmate.id}">${I('lock')}Feltételes szabadság visszavonása</button><button class="btn" data-a="plFileClose">Bezárás</button></div></div>
    ${tbl3(['Fegyelmi','Típus','>Perc','Állapot',''],(f.discipline||[]).map(d=>`<tr><td>${d.public_id}</td><td>${esc(d.kind)}</td><td class="r">${d.added_minutes}</td><td>${esc(d.status)}</td><td class="r">${d.status==='ACTIVE'?`<button class="btn sm" data-a="plAnnul" data-id="${d.public_id}">Megsemmisítés</button>`:''}</td></tr>`))}
    ${tbl3(['Időpont','Esemény','>Perc'],(f.timeline||[]).map(e=>`<tr><td class="nw">${dt(e.created_at)}</td><td>${esc(PLEV[e.kind]||e.kind)}</td><td class="r">${e.minutes??''}</td></tr>`))}
    <div class="hint" style="margin:0 16px 14px">Az ügyvédi levelezés privilegizált – ebben a nézetben nem jelenik meg. Minden őri művelet naplózott.</div></div>`; }

const plDo = (p, ok) => p.then(async r=>{ await plRe(); if(ok) toast(typeof ok==='function'?ok(r):ok); }).catch(e=>toast(errOf(e),'bad'));
A.plRefresh = () => plRe();
A.plTab = el => { PL.tab=el.dataset.k; render(); };
A.plAct = async el => { try{ const r=await P3('/life/interactions/start',{characterId:LIVE.char.id,code:el.dataset.k,target:{},idempotencyKey:newKey()});
  toast(`Folyamatban: ${Math.ceil((new Date(r.completesAt)-Date.now())/60000)} perc (szerveroldali időtartam)`);
  setTimeout(()=>plDo(P3(`/life/interactions/${r.id}/complete`,{characterId:LIVE.char.id}), d=>{ const x=d.result||d; return x.creditMinutes!=null?`Beszámítva: ${x.creditMinutes} perc${x.wage&&x.wage!=='0'?`, bér: ${money(N(x.wage))}`:''}${x.wageNote?` (${x.wageNote})`:''}`:'Kész.'; }), Math.max(0,new Date(r.completesAt)-Date.now())+500);
  }catch(e){ toast(errOf(e),'bad'); } };
A.plProg = async el => { try{ const r=await P3('/life/interactions/start',{characterId:LIVE.char.id,code:'BORTON_PROGRAM',target:{program:el.dataset.k},idempotencyKey:newKey()}); toast('Foglalkozás folyamatban…');
  setTimeout(()=>plDo(P3(`/life/interactions/${r.id}/complete`,{characterId:LIVE.char.id}), d=>(d.result||d).completed?'A program teljesítve – jóváírás megtörtént.':'Foglalkozás rögzítve.'), Math.max(0,new Date(r.completesAt)-Date.now())+500); }catch(e){ toast(errOf(e),'bad'); } };
A.plJob = el => plDo(P3('/prison-life/job',{characterId:LIVE.char.id,job:el.dataset.k}),'Munkakör kiválasztva.');
A.plEnroll = el => plDo(P3('/prison-life/programs/enroll',{characterId:LIVE.char.id,program:el.dataset.k}),'Jelentkezés rögzítve.');
A.plBuy = el => form3('Vásárlás', fI('q','Mennyiség','1','inputmode="numeric"'), 'Vásárlás', async f=>{ const r=await P3('/prison-life/shop/buy',{characterId:LIVE.char.id,item:el.dataset.k,quantity:parseInt(f.q,10)||1,idempotencyKey:newKey()}); await plRe(); return `Megvásárolva: ${money(N(r.total))}.`; }, 'cart');
A.plVisit = el => plDo(P3(`/prison-life/visits/${el.dataset.id}/conduct`,{characterId:LIVE.char.id}),'Látogatás megtartva.');
A.plExpunge = () => plDo(P3('/prison-life/record/expunge',{characterId:LIVE.char.id}),'A bűnügyi nyilvántartásból mentesítve.');
A.plLaw = async el => { try{ const r=await api(`/prison-life/lawyer?${cidQ()}&with=${el.dataset.k}`);
  form3('Ügyvédi levelezés (bizalmas)', `<div style="max-height:260px;overflow:auto;margin-bottom:10px">${(r.items||[]).map(x=>`<div class="row"><small>${dt(x.created_at)} · ${x.from_inmate?'Fogvatartott':'Ügyvéd'}</small><span>${esc(x.body)}</span></div>`).join('')||'<div class="hint">Még nincs üzenet.</div>'}</div>`+fI('b','Üzenet',''), 'Küldés', async f=>{
    await P3('/prison-life/lawyer',{characterId:LIVE.char.id,to:el.dataset.k,body:f.b}); return 'Elküldve.'; }, 'mail'); }catch(e){ toast(errOf(e),'bad'); } };
// őri nézet
const plFile = async id => { try{ PL.file=await api(`/prison-life/inmates/${id}?${cidQ()}`); render(); }catch(e){ toast(errOf(e),'bad'); } };
A.plGuard = () => form3('Őri nyilvántartás', fI('i','Fogvatartott azonosítója (FOG-…)','')+'<div class="hint">Csak a Büntetés-végrehajtás szolgálatban lévő tagjai férhetnek hozzá.</div>', 'Megnyitás', async f=>{ await plFile(f.i.trim().toUpperCase()); return ''; }, 'shieldc');
A.plFileClose = () => { PL.file=null; render(); };
A.plDisc = el => form3('Fegyelmi esemény rögzítése', fS('k','Típus',PLDISC,'RENDBONTAS')+fS('s','Súlyosság',[['1','1 – enyhe'],['2','2'],['3','3'],['4','4'],['5','5 – súlyos']],'2')+fI('d','Leírás (min. 10 karakter)','')+fI('m','Büntetés-hozzáadás (perc)','0','inputmode="numeric"')+fI('p','Kiváltság-felfüggesztés (nap)','0','inputmode="numeric"'), 'Rögzítés', async f=>{
  const r=await P3(`/prison-life/inmates/${el.dataset.id}/discipline`,{characterId:LIVE.char.id,kind:f.k,severity:parseInt(f.s,10),description:f.d,addedMinutes:parseInt(f.m,10)||0,privilegesDays:parseInt(f.p,10)||0}); await plFile(el.dataset.id); return `Rögzítve (${r.id}), hozzáadva: ${r.addedMinutes} perc.`; }, 'alert');
A.plAssign = el => form3('Munkakör kijelölése', fI('j','Munkakör kódja (KONYHA, MOSODA, KARBANTARTAS, KONYVTAR, MUHELY)',''), 'Kijelölés', async f=>{ await P3(`/prison-life/inmates/${el.dataset.id}/job`,{characterId:LIVE.char.id,job:f.j.trim().toUpperCase()}); await plFile(el.dataset.id); return 'Kijelölve.'; }, 'wrench');
A.plRevoke = el => form3('Feltételes szabadság visszavonása', fI('r','Indoklás (min. 10 karakter)',''), 'Visszavonás', async f=>{ await P3(`/prison-life/inmates/${el.dataset.id}/revoke-parole`,{characterId:LIVE.char.id,reason:f.r}); return 'Visszavonva – a hátralévő idő újra letöltendő.'; }, 'lock');
A.plAnnul = el => form3('Fegyelmi megsemmisítése', fI('r','Indoklás (min. 10 karakter)',''), 'Megsemmisítés', async f=>{ await P3(`/prison-life/discipline/${el.dataset.id}/annul`,{characterId:LIVE.char.id,reason:f.r}); if(PL.file) await plFile(PL.file.inmate.id); return 'Megsemmisítve (naplózva).'; }, 'check');
window.addEventListener('hashchange', () => { if(cur()==='borton'){ PL.me=undefined; render(); } });
