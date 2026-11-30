/* =========================================================
   CORE 7.0 – NEMESIS UNDERWORLD webes felület
   A meglévő prémium dizájn elemeit használja (hero, panel, stat, tbl3, tabs, tag, form3) – új dizájnelem nincs.
   Minden adat a valódi API-ból jön. A siker, a jutalom, a zsákmány és a fejtörők megoldása KIZÁRÓLAG szerveroldali;
   a felület csak megjeleníti a szerver döntését. A fizikai lépéseket a játékszerver (Game Bridge) igazolja.
   ========================================================= */
const UW = { cid:null, d:{}, ld:{}, tab:{ alv:'att', nyom:'lista', uw:'att' }, grp:null, pz:null, timers:{} };
const UWLOAD = {
  rep:   async()=>{ UW.d.rep=await api(`/uw/reputation?${cidQ()}`); },
  defs:  async()=>{ UW.d.defs=(await api(`/uw/crimes?${cidQ()}`)).items; },
  runs:  async()=>{ UW.d.runs=await api(`/uw/runs?${cidQ()}`); },
  grp:   async()=>{ UW.d.grp=await api(`/uw/groups?${cidQ()}`); if(!UW.grp||!(UW.d.grp.items||[]).find(g=>g.id===UW.grp)) UW.grp=(UW.d.grp.items[0]||{}).id||null; },
  mkt:   async()=>{ try{ UW.d.mkt=await api(`/uw/market?${cidQ()}`); }catch(e){ if(e.status===404||/NOT_FOUND/.test(e.code||'')) UW.d.mkt={closed:true}; else throw e; } },
  mhist: async()=>{ if(UW.d.mkt&&UW.d.mkt.closed){ UW.d.mhist=[]; return; } try{ UW.d.mhist=(await api(`/uw/market/history?${cidQ()}`)).items; }catch(e){ UW.d.mhist=[]; } },
  laund: async()=>{ UW.d.laund=await api(`/uw/launder?${cidQ()}`); },
  races: async()=>{ UW.d.races=await api(`/uw/races?${cidQ()}`); },
  veh:   async()=>{ UW.d.veh=(await api(`/uw/vehicles?${cidQ()}`)).items; },
  rpt:   async()=>{ UW.d.rpt=await api(`/uw/report?${cidQ()}`); },
  terr:  async()=>{ UW.d.terr=UW.grp?await api(`/uw/territories?${cidQ()}&group=${UW.grp}`):null; },
  labs:  async()=>{ UW.d.labs=UW.grp?await api(`/uw/labs?${cidQ()}&group=${UW.grp}`):null; },
  ev:    async()=>{ try{ UW.d.ev=(await api(`/uw/police/evidence?${cidQ()}`)).items; }catch(e){ UW.d.ev={denied:errOf(e)}; } },
  wanted:async()=>{ try{ UW.d.wanted=(await api(`/uw/police/wanted?${cidQ()}`)).items; }catch(e){ UW.d.wanted={denied:errOf(e)}; } },
};
function need7(...ks){
  const c=LIVE.char&&LIVE.char.id; if(UW.cid!==c){ UW.d={}; UW.cid=c; UW.grp=null; UW.pz=null; }
  const miss=ks.filter(k=>UW.d[k]===undefined), tag=miss.join();
  if(miss.length && !UW.ld[tag]){ UW.ld[tag]=1; (async()=>{ for(const k of miss) await UWLOAD[k](); })().catch(e=>{ for(const k of miss) if(UW.d[k]===undefined) UW.d[k]=null; toast(errOf(e),'bad'); }).finally(()=>{ delete UW.ld[tag]; render(); }); }
  return !miss.length;
}
async function re7(...ks){ for(const k of ks) UW.d[k]=undefined; try{ for(const k of ks) await UWLOAD[k](); }catch(e){ toast(errOf(e),'bad'); } if(!$('#ov.open')) render(); }
const tabs7 = (k, list) => `<div class="tabs">${list.map(([id,n,ic])=>`<button style="display:inline-flex;align-items:center;gap:6px" class="${String(UW.tab[k])===String(id)?'on':''}" data-a="uwTab" data-g="${k}" data-k="${id}">${ic?I(ic):''}${n}</button>`).join('')}</div>`;
const UW_TABDATA = { att:['rep','laund','rpt'], akc:['defs','runs','grp'], csop:['grp','terr'], piac:['mkt','mhist','grp'], muhely:['grp','laund','labs'], verseny:['races'], jarmu:['veh'], lista:['ev'], koroz:['wanted'] };
A.uwTab = el => { UW.tab[el.dataset.g]=el.dataset.k; if(el.dataset.g!=='uw') for(const k of UW_TABDATA[el.dataset.k]||[]) UW.d[k]=undefined; if(el.dataset.g==='uw'){ ADM.loadedFor=0; render(); return admLoad(); } render(); };
const ERR7 = e => toast(errOf(e),'bad');
const NOBRIDGE = `<div class="hint" style="margin:0 16px 14px">A fizikai lépéseket (megérkezés, menekülés, átadás) a játékszerver igazolja a Game Bridge-en keresztül. Hiteles GTA VI adapter még nincs – jelenleg csak a teszt-fiókokra korlátozott Mock adapter küldhet ilyen eseményt.</div>`;
const FICT7 = `<div class="hint" style="margin:0 16px 14px">Minden bűnözési mechanika fiktív, absztrakt játékmenet. A fejtörők általános logikai / ügyességi feladványok – semmilyen valós biztonsági rendszerhez vagy módszerhez nincs közük.</div>`;
const CAT7 = { ROBBERY:'Rablás', BURGLARY:'Betörés', HEIST:'Nagy akció', VEHICLE:'Járműbűnözés', CONTRABAND:'Csempészet', DELIVERY:'Szállítás', MISSION:'Küldetés', RACE:'Verseny', ECONOMY:'Gazdaság' };
const RST7 = { PLANNING:['Tervezés','b'], ACTIVE:['Folyamatban','o'], SUCCEEDED:['Sikeres','g'], FAILED:['Sikertelen','r'], ABORTED:['Megszakítva','r'], EXPIRED:['Lejárt','r'] };
const SST7 = { PASSED:['Kész','g'], FAILED:['Sikertelen','r'], OPEN:['Folyamatban','o'], CURRENT:['Soron','o'], PENDING:['Hátra van',''] };
const MG7 = { KODFEJTES:'Kódfejtés', SORRENDBE:'Sorba rendezés', IDOZITES:'Időzítés' };
const RAR7 = { KOZONSEGES:['Közönséges',''], RITKA:['Ritka','b'], NAGYON_RITKA:['Nagyon ritka','y'], LEGENDAS:['Legendás','o'] };
const GPERM7 = { MANAGE:'Teljes irányítás', INVITE:'Meghívás', KICK:'Kizárás', PROMOTE:'Rangkezelés', TREASURY:'Kassza', INVENTORY:'Raktár', MISSIONS:'Akciók szervezése', TERRITORY:'Terület', DIPLOMACY:'Diplomácia', LAB:'Műhely', LAUNDER:'Tisztázás', COMMS:'Belső kommunikáció' };
const curGrp = () => ((UW.d.grp&&UW.d.grp.items)||[]).find(g=>g.id===UW.grp)||null;
const gcan = p => { const g=curGrp(); return !!g && (g.me.permissions.includes(p)||g.me.permissions.includes('MANAGE')); };

/* ---------------- NAVIGÁCIÓ ---------------- */
{ const _nav=cxNav; cxNav = nav => { const out=_nav(nav); if(!LIVE.char) return out;
  const i=out.findIndex(n=>n[0]==='kapcsolatok'); out.splice(i<0?out.length:i+1,0,['alvilag','Alvilág','target'],['nyomok','Bűnügyi nyomok','shieldc']);
  return out; }; }

/* ---------------- ALVILÁG: játékos oldal ---------------- */
PAGES_LIVE.alvilag = () => {
  const t=UW.tab.alv;
  const head = hero('Alvilág','Bizalmas – csak a saját karaktered adatai. Tagság, hírnév és illegális vagyon más játékos számára nem látható.',
    `<button class="btn" data-a="uwRefresh">${I('refresh')}Frissítés</button>`)
    + tabs7('alv',[['att','Áttekintés','chart'],['akc','Akciók','target'],['csop','Csoportom','users'],['piac','Feketepiac','cart'],['muhely','Műhely és tisztázás','wrench'],['verseny','Versenyek','route'],['jarmu','Járműveim','car']]);
  let body='';
  if(t==='att'){ if(!need7('rep','laund','rpt')) return head+loading(); body=uwOverview(); }
  if(t==='akc'){ if(!need7('defs','runs','grp')) return head+loading(); body=uwRuns(); }
  if(t==='csop'){ if(!need7('grp')) return head+loading(); if(UW.grp&&!need7('terr')) return head+loading(); body=uwGroup(); }
  if(t==='piac'){ if(!need7('mkt','mhist','grp')) return head+loading(); body=uwMarket(); }
  if(t==='muhely'){ if(!need7('grp','laund')) return head+loading(); if(UW.grp&&!need7('labs')) return head+loading(); body=uwLab(); }
  if(t==='verseny'){ if(!need7('races')) return head+loading(); body=uwRaces(); }
  if(t==='jarmu'){ if(!need7('veh')) return head+loading(); body=uwVehicles(); }
  return head+body;
};
A.uwRefresh = () => { UW.d={}; render(); };

function uwOverview(){
  const r=UW.d.rep, l=UW.d.laund, p=UW.d.rpt;
  return `<div class="grid g4">${stat('star','Alvilági ismertség',`${r.reputation}`,esc(r.tier))+stat('cash','Tisztázatlan készpénz',money(N(l.dirtyBalance)),'csak fiktív, játékbeli állapot')
    +stat('trend','Illegális bevétel (30 nap)',money(N(p.totals.income)),'')+stat('coins','Illegális eredmény (30 nap)',money(N(p.totals.net)),'')}</div>
    <div class="grid g2 mt"><div class="panel"><div class="ph">${I('star','gi')} Küldetéstapasztalat</div>${tbl3(['Kategória','>Küldetés','>Sikeres','>XP'],r.experience.map(e=>`<tr><td>${esc(CAT7[e.category]||e.category)}</td><td class="r">${e.missions}</td><td class="r">${e.successes}</td><td class="r">${fmt(e.xp)}</td></tr>`),'Még nincs tapasztalat.')}</div>
    <div class="panel"><div class="ph">${I('users','gi')} Csoportjaim</div>${tbl3(['Csoport','Rangom','>Szint','>Hírnév','>Megbízhatóságom'],r.groups.map(g=>`<tr><td><b>${esc(g.name)}</b><br><small>${g.kind==='ORG'?'Bűnszervezet':'Banda'} · ${g.id}</small></td><td>${esc(g.myRole)}</td><td class="r">${g.level}</td><td class="r">${g.reputation}</td><td class="r">${g.myTrust}</td></tr>`),'Nem vagy tagja egy csoportnak sem.')}</div></div>
    <div class="panel mt"><div class="ph">${I('chart','gi')} Illegális eredménykimutatás – 30 nap (a főkönyv alapján)</div>${tbl3(['Jogcím','>Bevétel','>Kiadás','>Tételek'],p.lines.map(x=>`<tr><td>${esc(TYPE_HU[x.type]||x.type)}</td><td class="r">${money(N(x.income))}</td><td class="r">${money(N(x.expense))}</td><td class="r">${x.n}</td></tr>`),'Nincs illegális pénzmozgás.')}
    <div class="hint" style="margin:0 16px 14px">Minden fiktív illegális NFt-mozgás ugyanazon a főkönyvön, külön jogcímen szerepel – a saját mozgásaidat mindig ellenőrizheted. Valódi pénz, kriptovaluta vagy blokklánc nincs.</div></div>${FICT7}`;
}

/* ---- akciók ---- */
function uwRuns(){
  const R=UW.d.runs, defs=UW.d.defs, my=R.items||[];
  const active=my.filter(r=>['PLANNING','ACTIVE'].includes(r.state));
  return `${active.map(uwRunCard).join('')}
    ${(R.openInMyGroups||[]).filter(o=>!my.find(m=>m.id===o.id)).length?`<div class="panel mt"><div class="ph">${I('users','gi')} Szervezés alatt a csoportodban</div>${tbl3(['Akció','Helyszín','Szerepek',''],R.openInMyGroups.filter(o=>!my.find(m=>m.id===o.id)).map(o=>`<tr><td><b>${esc(o.name)}</b><br><small>${o.id}</small></td><td>${esc(o.location||'—')}</td><td><small>${(o.roles||[]).map(x=>esc(x.name)).join(', ')||'—'}</small></td><td class="r"><button class="btn sm gold" data-a="uwJoin" data-id="${o.id}" data-r="${esc(JSON.stringify(o.roles||[]))}">Csatlakozás</button></td></tr>`))}</div>`:''}
    <div class="panel mt"><div class="ph">${I('target','gi')} Elérhető akciók</div>${tbl3(['Akció','Kategória','>Nehézség','>Kockázat','>Létszám','Lépések','Feltétel',''],defs.map(d=>`<tr><td><b>${esc(d.name)}</b><br><small>${esc(d.description)}</small></td><td>${esc(CAT7[d.category]||d.category)}</td>
      <td class="r">${'●'.repeat(d.difficulty)}</td><td class="r">${'●'.repeat(d.risk)}</td><td class="r">${d.participants[0]}–${d.participants[1]}</td>
      <td><small>${d.stages.map(s=>s.physical?`${esc(s.name)} <i>(játékszerver)</i>`:`${esc(s.name)} – ${MG7[s.minigame]||''}`).join(' → ')}</small></td>
      <td><small>${d.items.length?`Szükséges: ${d.items.map(i=>`${i.qty}× ${esc(i.code)}`).join(', ')}<br>`:''}${d.locked.map(esc).join('<br>')}${d.cooldownUntil?`<span class="tag o">Újra: ${dt(d.cooldownUntil)}</span>`:''}</small></td>
      <td class="r">${!d.locked.length&&!d.cooldownUntil&&!active.length?`<button class="btn sm gold" data-a="uwPlan" data-k="${d.code}">Tervezés</button>`:''}</td></tr>`))}${FICT7}</div>
    <div class="panel mt"><div class="ph">${I('clock','gi')} Korábbi akcióim</div>${tbl3(['Akció','Helyszín','Állapot','Lezárva','Eredmény'],my.filter(r=>!['PLANNING','ACTIVE'].includes(r.state)).map(r=>`<tr><td><b>${esc(r.name)}</b><br><small>${r.id}</small></td><td>${esc(r.location||'—')}</td><td>${tg(RST7[r.state]||[r.state,''])}</td><td class="nw">${dt(r.finishedAt)}</td>
      <td><small>${r.outcome?`${N(r.outcome.cash)?money(N(r.outcome.cash))+' tisztázatlan':''}${(r.outcome.items||[]).map(i=>` · ${i.qty}× ${esc(i.code)}`).join('')}${r.outcome.note?' · '+esc(r.outcome.note):''}`:'—'}</small></td></tr>`),'Még nincs lezárt akciód.')}</div>`;
}
function uwRunCard(r){
  const stg=r.stages[r.stageIndex]||{};
  const mine=stg && !stg.physical && stg.minigame && (!stg.role || stg.role===r.myRole);
  const left=r.deadlineAt?Math.max(0,new Date(r.deadlineAt)-Date.now()):0;
  return `<div class="panel"><div class="ph">${I('target','gi')} ${esc(r.name)} <small style="margin-left:8px">${r.id}</small><span style="margin-left:auto">${tg(RST7[r.state]||[r.state,''])}</span></div><div class="pb">
    <div class="row">${I('pin')}Helyszín<b>${esc(r.location||'—')}</b></div>
    ${r.state==='ACTIVE'?`<div class="row">${I('clock')}Időkorlát<b>${left>0?`még ${Math.floor(left/60000)} perc ${Math.floor(left/1000)%60} mp`:'lejárt'}</b></div>`:''}
    <div class="row">${I('users')}Résztvevők<b>${r.participants.map(p=>`${esc(p.name)}${p.role?` (${esc(p.role)})`:''}`).join(', ')}</b></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0">${r.stages.map((s,i)=>`<span class="tag ${(SST7[s.status]||['',''])[1]}" title="${esc(s.physical?'Játékszerver igazolja':MG7[s.minigame]||'')}">${i+1}. ${esc(s.name)}${s.role?` · ${esc(s.role)}`:''}</span>`).join('')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      ${r.state==='PLANNING'&&r.leader?`<button class="btn sm gold" data-a="uwStart" data-id="${r.id}">${I('right')}Indítás</button>`:''}
      ${r.state==='PLANNING'?`<button class="btn sm" data-a="uwLeave" data-id="${r.id}">${r.leader?'Lefújás':'Kilépés'}</button>`:''}
      ${r.state==='ACTIVE'&&mine?`<button class="btn sm gold" data-a="uwStage" data-id="${r.id}">${I('key')}${esc(stg.name)} – ${MG7[stg.minigame]}</button>`:''}
      ${r.state==='ACTIVE'&&stg.physical?`<span class="tag b">${I('route')}${esc(stg.name)}: a játékszerver igazolja</span>`:''}
      ${r.state==='ACTIVE'&&!stg.physical&&stg.role&&stg.role!==r.myRole?`<span class="tag">Ezt a lépést a(z) ${esc(stg.role)} szerepű társad végzi</span>`:''}
      ${r.state==='ACTIVE'&&r.leader?`<button class="btn sm red" data-a="uwAbort" data-id="${r.id}">Megszakítás</button>`:''}
    </div></div>${r.state==='ACTIVE'?NOBRIDGE:''}</div>`;
}
AFTER.alvilag_live = () => { clearTimeout(UW.timers.run); const act=(UW.d.runs&&UW.d.runs.items||[]).some(r=>r.state==='ACTIVE');
  if(act&&UW.tab.alv==='akc') UW.timers.run=setTimeout(()=>{ if(cur()==='alvilag'&&!$('#ov.open')){ UW.d.runs=undefined; render(); } },5000); };
A.uwPlan = async el => { const d=UW.d.defs.find(x=>x.code===el.dataset.k); let opts=[];
  if(d.locationTypes.length){ try{ opts=(await api(`/uw/crimes/targets?${cidQ()}&def=${d.code}`)).items; }catch(e){ return ERR7(e); } }
  const gs=((UW.d.grp&&UW.d.grp.items)||[]).filter(g=>g.me.permissions.includes('MISSIONS')||g.me.permissions.includes('MANAGE'));
  const body=(d.locationTypes.length?fS('loc','Helyszín',opts.map(o=>[o.id,`${o.name}${o.district?' · '+o.district:''}${o.cooldownUntil?' (várakozás: '+dt(o.cooldownUntil)+')':''}`]),(opts[0]||{}).id):'')
    +(d.category==='VEHICLE'?fI('plate','Célpont rendszáma',''):'')
    +(gs.length?fS('grp','Csoport',[['','Egyénileg']].concat(gs.map(g=>[g.id,`${g.name} [${g.tag}]`])),(gs[0]||{}).id):'')
    +`<div class="hint">A siker, a jutalom és a zsákmány a szerveren dől el. Indítás után az időkorlát ${Math.round(d.timeLimitS/60)} perc.</div>`;
  if(d.locationTypes.length&&!opts.length) return toast('Nincs elérhető helyszín ehhez az akcióhoz.','bad');
  form3(`Tervezés: ${d.name}`, body, 'Tervezés', async f=>{ await P3('/uw/runs',{characterId:LIVE.char.id,def:d.code,location:f.loc||undefined,target:f.plate?f.plate.trim().toUpperCase():undefined,group:f.grp||undefined,idempotencyKey:newKey()}); re7('runs','defs'); return 'Az akció tervezés alatt – a csoporttársak csatlakozhatnak.'; }, 'target'); };
A.uwJoin = el => { const roles=JSON.parse(el.dataset.r||'[]');
  if(!roles.length) return P3('/uw/runs/join',{characterId:LIVE.char.id,run:el.dataset.id}).then(()=>{ toast('Csatlakoztál.'); re7('runs'); }).catch(ERR7);
  form3('Csatlakozás', fS('role','Szerep',roles.map(r=>[r.code,r.name]),roles[0].code), 'Csatlakozás', async f=>{ await P3('/uw/runs/join',{characterId:LIVE.char.id,run:el.dataset.id,role:f.role}); re7('runs'); return 'Csatlakoztál.'; }, 'users'); };
A.uwStart = el => P3('/uw/runs/start',{characterId:LIVE.char.id,run:el.dataset.id}).then(()=>{ toast('Az akció elindult.'); re7('runs','defs'); }).catch(ERR7);
A.uwLeave = el => P3('/uw/runs/leave',{characterId:LIVE.char.id,run:el.dataset.id}).then(()=>{ toast('Kész.'); re7('runs','defs'); }).catch(ERR7);
A.uwAbort = el => confirmBox('Megszakítás','Az akció jutalom nélkül zárul, a várakozási idő és a nyomok megmaradnak.',()=>{ P3('/uw/runs/abort',{characterId:LIVE.char.id,run:el.dataset.id}).then(()=>{ toast('Megszakítva.'); re7('runs','defs'); }).catch(ERR7); return true; },'red','Megszakítom');
/* fejtörő: a szerver csak a megoldás NÉLKÜLI feladványt adja; a beküldést a szerver ellenőrzi */
A.uwStage = async el => { let s; try{ s=await P3('/uw/runs/stage',{characterId:LIVE.char.id,run:el.dataset.id,idempotencyKey:newKey()}); }catch(e){ return ERR7(e); }
  UW.pz={ run:el.dataset.id, ix:s.interaction.id, at:new Date(s.interaction.completesAt).getTime(), start:Date.now(), p:s.puzzle, guesses:[], left:s.maxAttempts-s.attempts };
  uwPuzzle(); };
function uwPuzzle(){ const z=UW.pz, p=z.p; let body='';
  if(p.type==='KODFEJTES') body=`<p style="color:#d3d6dc">${esc(p.hint)}</p><div class="hint">${p.length} számjegy, mindegyik 0–${p.symbols-1}.</div>
    ${z.guesses.length?tbl3(['Tipp','>Jó helyen','>Rossz helyen'],z.guesses.map(g=>`<tr><td><b>${g.g.join(' ')}</b></td><td class="r">${g.exact}</td><td class="r">${g.near}</td></tr>`)):''}
    ${fI('code','Számsor (szóközzel vagy egyben)','','inputmode="numeric" autocomplete="off"')}`;
  if(p.type==='SORRENDBE') body=`<p style="color:#d3d6dc">${esc(p.hint)}</p><div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">${p.tiles.map(t=>`<span class="tag" style="font-size:14px;padding:8px 10px"><b>${t.id}</b>&nbsp; a=${t.a} · b=${t.b}</span>`).join('')}</div>${fI('order','Sorrend (pl. C A D B)','','autocomplete="off"')}`;
  if(p.type==='IDOZITES') body=`<p style="color:#d3d6dc">${esc(p.hint)}</p><div class="hint">Az időt a szerver méri a lépés indulásától. Az alsó gomb a cél előtt rövid idővel válik elérhetővé.</div><div id="uwClock" style="font-size:28px;font-weight:700;margin:10px 0">0.0 mp</div>`;
  const btns=[{t:'Mégse',fn:()=>{ clearInterval(UW.timers.pz); return true; }}];
  if(p.type==='KODFEJTES') btns.push({t:'Tipp',fn:()=>{ uwGuess(); return false; }});
  btns.push({t:p.type==='IDOZITES'?'Most!':'Beküldés',cls:'gold',fn:()=>{ uwSubmit(); return false; }});
  modal(`${MG7[p.type]} – ${z.left} kísérlet`, body+'<div class="err" style="margin-top:8px"></div>', btns, { icon:'key' });
  clearInterval(UW.timers.pz); UW.timers.pz=setInterval(()=>{ const c=$('#uwClock'); if(!$('#ov.open')||!UW.pz) return clearInterval(UW.timers.pz); if(c) c.textContent=((Date.now()-z.start)/1000).toFixed(1)+' mp';
    const b=$('#ov .mf .btn.gold'); if(b) b.disabled=Date.now()<z.at; },100);
}
const uwDigits = s => String(s||'').replace(/[^0-9]/g,'').split('').map(Number);
async function uwGuess(){ const z=UW.pz, g=uwDigits(mForm().code); if(g.length!==z.p.length) return mErr(`${z.p.length} számjegy kell.`);
  try{ const r=await P3('/uw/runs/guess',{characterId:LIVE.char.id,run:z.run,guess:g}); z.guesses.push({g,...r}); uwPuzzle(); }catch(e){ mErr(errOf(e)); } }
async function uwSubmit(){ const z=UW.pz, f=mForm(); let answer=null;
  if(z.p.type==='KODFEJTES'){ answer=uwDigits(f.code); if(answer.length!==z.p.length) return mErr(`${z.p.length} számjegy kell.`); }
  if(z.p.type==='SORRENDBE'){ answer=String(f.order||'').toUpperCase().replace(/[^A-Z]/g,'').split(''); if(answer.length!==z.p.tiles.length) return mErr(`Mind a(z) ${z.p.tiles.length} csempét sorold fel.`); }
  if(Date.now()<z.at) return mErr('Még nem küldhető be.');
  try{ const r=await P3('/uw/runs/submit',{characterId:LIVE.char.id,run:z.run,interactionId:z.ix,answer}); const res=(r.interaction&&r.interaction.result)||{};
    clearInterval(UW.timers.pz); closeModal(); UW.pz=null;
    if(res.runSucceeded) toast('Az akció sikerült – a szerver elszámolta az eredményt.');
    else if(res.runFailed) toast('A fejtörő nem sikerült – az akció kudarcba fulladt.','bad');
    else if(res.passed) toast(`Lépés teljesítve.${res.nextStage?' Következik: '+res.nextStage:''}`);
    else toast(`Nem sikerült – még ${res.attemptsLeft} kísérlet.`,'bad');
    re7('runs','rep');
  }catch(e){ mErr(errOf(e)); } }

/* ---- csoport ---- */
function uwGroup(){
  const G=UW.d.grp, gs=G.items||[], g=curGrp();
  const inv=(G.invites||[]).length?`<div class="panel"><div class="ph">${I('mail','gi')} Bizalmas meghívások</div>${tbl3(['Csoport','Típus','Rang','Lejár',''],G.invites.map(i=>`<tr><td><b>${esc(i.name)}</b> [${esc(i.tag)}]</td><td>${i.kind==='ORG'?'Bűnszervezet':'Banda'}</td><td>${esc(i.role)}</td><td class="nw">${dt(i.expires_at)}</td>
    <td class="r nw"><button class="btn sm gold" data-a="uwInvR" data-id="${i.id}" data-v="1">Elfogadom</button> <button class="btn sm" data-a="uwInvR" data-id="${i.id}" data-v="0">Elutasítom</button></td></tr>`))}</div>`:'';
  if(!g) return inv+`<div class="panel ${inv?'mt':''}"><div class="ph">${I('users','gi')} Nem vagy tagja csoportnak</div><div class="pb"><p style="color:#d3d6dc">Alapíthatsz bandát (alapítási díj a főkönyvön), vagy elfogadhatsz egy meghívást. Bűnszervezet alapításához nagyobb alvilági ismertség kell.</p>
    <div style="display:flex;gap:8px"><button class="btn gold" data-a="uwFound" data-k="GANG">${I('users')}Banda alapítása</button><button class="btn" data-a="uwFound" data-k="ORG">${I('crown')}Bűnszervezet alapítása</button></div></div></div>`;
  const tr=g.treasury, T=UW.d.terr;
  return inv+`${gs.length>1?`<div class="tabs ${inv?'mt':''}">${gs.map(x=>`<button class="${x.id===UW.grp?'on':''}" data-a="uwGrp" data-id="${x.id}">${esc(x.name)}</button>`).join('')}</div>`:''}
    <div class="grid g4 ${inv&&gs.length<2?'mt':''}">${stat(g.kind==='ORG'?'crown':'users',g.kind==='ORG'?'Bűnszervezet':'Banda',`${esc(g.name)} <small style="color:${esc(g.color)}">[${esc(g.tag)}]</small>`,`${g.id} · rangom: ${esc(g.me.roleName)}`)
      +stat('star','Szint / hírnév',`${g.level}. szint · ${g.reputation}`,`${fmt(g.xp)} XP`)+stat('users','Tagok',`${g.members.length} / ${g.maxMembers}`,'')
      +stat('coins','Kassza',tr?money(N((tr.find(a=>a.kind==='GROUP_FUND')||{}).balance)):'—',tr?`tisztázatlan: ${money(N((tr.find(a=>a.kind==='DIRTY_CASH')||{}).balance))}`:'kasszajog szükséges')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">
      ${gcan('INVITE')?`<button class="btn sm gold" data-a="uwInvite">${I('mail')}Meghívás</button>`:''}
      <button class="btn sm" data-a="uwDep">${I('cash')}Befizetés</button>${gcan('TREASURY')?`<button class="btn sm" data-a="uwWd">${I('wallet')}Kivét</button>`:''}
      ${gcan('INVENTORY')?`<button class="btn sm" data-a="uwStashIn">${I('box')}Raktárba</button>`:''}
      ${gcan('MANAGE')?`<button class="btn sm" data-a="uwAsset">${I('building')}Eszköz hozzárendelése</button><button class="btn sm" data-a="uwSettings">${I('gear')}Beállítások</button>`:''}
      ${gcan('DIPLOMACY')?`<button class="btn sm" data-a="uwRel">${I('swap')}Kapcsolat másik csoporttal</button>`:''}
      ${g.me.level===100?`<button class="btn sm red" data-a="uwDissolve">Feloszlatás</button>`:`<button class="btn sm red" data-a="uwGLeave">Kilépés</button>`}</div>
    <div class="grid g2"><div class="panel"><div class="ph">${I('users','gi')} Tagok</div>${tbl3(['Név','Rang','Csatlakozott',g.members[0]&&g.members[0].trust!=null?'>Megbízhatóság':'',''],g.members.map(m=>`<tr><td><b>${esc(m.name)}</b><br><small>${m.id}</small></td><td>${esc(m.roleName)}</td><td class="nw">${fd(m.joinedAt)}</td><td class="r">${m.trust!=null?m.trust:''}</td>
      <td class="r nw">${gcan('PROMOTE')&&m.level<g.me.level?`<button class="btn sm" data-a="uwSetRole" data-id="${m.id}">Rang</button>`:''} ${gcan('KICK')&&m.level<g.me.level?`<button class="btn sm red" data-a="uwKick" data-id="${m.id}">Kizárás</button>`:''}</td></tr>`))}
      ${g.pendingInvites.length?`<div class="hint" style="margin:0 16px 14px">Függő meghívás: ${g.pendingInvites.map(i=>esc(i.name)).join(', ')}</div>`:''}</div>
    <div class="panel"><div class="ph">${I('shield','gi')} Rangok és belső jogosultságok</div>${tbl3(['Rang','>Szint','Jogosultságok','>Részesedés'],g.roles.map(r=>`<tr><td><b>${esc(r.name)}</b>${r.parent?`<br><small>alárendeltje: ${esc(r.parent)}</small>`:''}</td><td class="r">${r.level}</td><td><small>${r.permissions.map(p=>GPERM7[p]||p).join(', ')}</small></td><td class="r">${(r.payoutShareBps/100).toFixed(0)}%</td></tr>`))}</div></div>
    <div class="grid g2 mt"><div class="panel"><div class="ph">${I('box','gi')} Közös raktár (${g.stash.capacityKg} kg)</div>${tbl3(['Tárgy','>Db',''],g.stash.items.map(i=>`<tr><td>${esc(i.name)}</td><td class="r">${i.quantity}</td><td class="r">${gcan('INVENTORY')?`<button class="btn sm" data-a="uwStashOut" data-id="${i.id}" data-q="${i.quantity}">Kivétel</button>`:''}</td></tr>`),'Üres.')}</div>
    <div class="panel"><div class="ph">${I('building','gi')} Ingatlanok és járművek</div>${tbl3(['Típus','Azonosító','Név','Hozzáadta',''],g.assets.map(a=>`<tr><td>${a.asset_type==='PROPERTY'?'Ingatlan':'Jármű'}</td><td>${esc(a.ref)}</td><td>${esc(a.name||'')}</td><td><small>${esc(a.contributed_by)}</small></td><td class="r">${gcan('MANAGE')?`<button class="btn sm" data-a="uwAssetRm" data-id="${a.id}">Visszavonás</button>`:''}</td></tr>`),'Nincs hozzárendelt eszköz.')}
      <div class="hint" style="margin:0 16px 14px">A hozzárendelés nem változtatja a tulajdonjogot – az eszköz a tulajdonosé marad, a csoport csak használja (pl. műhely helyszíne).</div></div></div>
    <div class="grid g2 mt"><div class="panel"><div class="ph">${I('swap','gi')} Szövetségek és rivalizálás</div>${tbl3(['Csoport','Viszony','Állapot',''],g.relations.map(r=>`<tr><td><b>${esc(r.name)}</b> [${esc(r.tag)}]</td><td>${{ALLIANCE:'Szövetség',RIVALRY:'Rivalizálás',TRUCE:'Fegyverszünet'}[r.kind]||r.kind}</td><td>${r.status==='ACTIVE'?'<span class="tag g">Érvényes</span>':`<span class="tag o">${r.outgoing?'Válaszra vár':'Ajánlat érkezett'}</span>`}</td>
      <td class="r nw">${r.status==='PENDING'&&!r.outgoing&&gcan('DIPLOMACY')?`<button class="btn sm gold" data-a="uwRelR" data-id="${r.id}" data-v="1">Elfogad</button> <button class="btn sm" data-a="uwRelR" data-id="${r.id}" data-v="0">Elutasít</button>`:''}</td></tr>`),'Nincs.')}</div>
    <div class="panel"><div class="ph">${I('map','gi')} Területi befolyás</div>${T?tbl3(['Terület','Típus','>Befolyásunk','Állapot','>Jutalom / ciklus'],T.items.filter(x=>x.kind!=='PROTECTED').map(x=>`<tr><td><b>${esc(x.name)}</b><br><small>${esc(x.district||'')}</small></td><td>${{NORMAL:'Normál',NEUTRAL:'Semleges'}[x.kind]||x.kind}</td><td class="r">${x.points}</td>
      <td>${x.controlled?'<span class="tag g">Irányítjuk</span>':x.contested?'<span class="tag r">Más irányítja</span>':'<span class="tag">Szabad</span>'}</td><td class="r">${x.reward?money(N(x.reward)):'—'}</td></tr>`),'Nincs terület.')+`<div class="hint" style="margin:0 16px 14px">Irányításhoz legalább ${T.controlMin} befolyás kell, és meg kell előzni a jelenlegi irányítót. Befolyást a „Terület felderítése” küldetés ad. A rivális csoportok pontjai nem láthatók.</div>`:loading()}</div></div>
    ${g.kind==='ORG'?`<div class="panel mt"><div class="ph">${I('key','gi')} Kapcsolati háló (fiktív NPC-kapcsolatok)</div>${tbl3(['Kapcsolat','Szakterület','Leírás','>Szint','>Díj','>Bizalom',''],g.contacts.map(c=>`<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.specialty)}</td><td><small>${esc(c.description)}</small></td><td class="r">${c.min_group_level}</td><td class="r">${money(N(c.unlock_cost))}</td><td class="r">${c.trust!=null?c.trust:'—'}</td>
      <td class="r">${c.trust==null&&gcan('MANAGE')?`<button class="btn sm gold" data-a="uwContact" data-k="${c.code}">Kapcsolatfelvétel</button>`:''}</td></tr>`))}</div>`:''}
    ${g.rules?`<div class="panel mt"><div class="ph">${I('shield','gi')} Belső szabályzat</div><div class="pb"><p style="color:#d3d6dc;white-space:pre-wrap">${esc(g.rules)}</p></div></div>`:''}
    <div class="panel mt"><div class="ph">${I('clock','gi')} Csoporttörténet</div>${tbl3(['Időpont','Esemény',''],g.history.map(h=>`<tr><td class="nw">${dt(h.created_at)}</td><td>${esc(h.text)}</td><td><small>${esc(h.actor||'')}</small></td></tr>`),'Nincs bejegyzés.')}
      <div class="hint" style="margin:0 16px 14px">Belső kommunikáció: NEMESIS Connect → a csoport privát kategóriája (csak tagok látják).</div></div>`;
}
A.uwGrp = el => { UW.grp=el.dataset.id; UW.d.terr=undefined; UW.d.labs=undefined; render(); };
const gP = (path, b, msg, ...re) => P3(path,{characterId:LIVE.char.id,group:UW.grp,...b}).then(r=>{ re7('grp',...re); return typeof msg==='function'?msg(r):msg; });
A.uwFound = el => { const org=el.dataset.k==='ORG';
  form3(org?'Bűnszervezet alapítása':'Banda alapítása', fI('name','Név (3–40 karakter)','')+fI('tag','Rövidítés (2–5 nagybetű / szám)','')+fI('color','Szín (#RRGGBB)','#d8ad56')+fI('motto','Jelmondat (nem kötelező)','')
    +`<div class="hint">Alapítási díj: a szabályozásban beállított összeg, a bankszámládról, a főkönyvön. A tagság nem nyilvános.</div>`, 'Alapítás', async f=>{
    const r=await P3('/uw/groups',{characterId:LIVE.char.id,kind:el.dataset.k,name:f.name,tag:f.tag,color:f.color||undefined,motto:f.motto||undefined,idempotencyKey:newKey()}); await loadEco(); UW.grp=r.id; re7('grp','rep'); return `Megalakult (${r.id}).`; }, org?'crown':'users'); };
A.uwInvR = el => P3('/uw/groups/invite/respond',{characterId:LIVE.char.id,invite:el.dataset.id,accept:el.dataset.v==='1'}).then(r=>{ if(r.group) UW.grp=r.group; toast(r.joined?'Csatlakoztál.':'Elutasítva.'); re7('grp','rep'); }).catch(ERR7);
A.uwInvite = () => { const g=curGrp(); form3('Meghívás', charIn('t','Karakter azonosítója')+fS('role','Rang',g.roles.filter(r=>r.level<g.me.level).map(r=>[r.code,r.name]),(g.roles.filter(r=>r.level<g.me.level).slice(-1)[0]||{}).code), 'Meghívás', async f=>gP('/uw/groups/invite',{target:f.t.trim().toUpperCase(),role:f.role},'Meghívó elküldve (bizalmas értesítés).'), 'mail'); };
A.uwDep = () => form3('Befizetés a kasszába', fI('a','Összeg (NFt)','','inputmode="numeric"')+fS('from','Forrás',[['CHECKING','Bankszámla'],['CASH','Készpénz'],['DIRTY_CASH','Tisztázatlan készpénz']],'CHECKING'), 'Befizetés', async f=>{ const a=parseAmt(f.a); if(!(a>0)) throw new Error('Adj meg összeget.'); return gP('/uw/groups/deposit',{amount:String(a),from:f.from,idempotencyKey:newKey()},'Befizetve.'); }, 'cash');
A.uwWd = () => form3('Kivét a kasszából', fI('a','Összeg (NFt)','','inputmode="numeric"')+fS('kind','Kassza',[['GROUP_FUND','Tiszta kassza → bankszámla'],['DIRTY_CASH','Tisztázatlan → tisztázatlan készpénz']],'GROUP_FUND')+charIn('to','Kedvezményezett tag (üresen: saját magad)'), 'Kivét', async f=>{ const a=parseAmt(f.a); if(!(a>0)) throw new Error('Adj meg összeget.'); return gP('/uw/groups/withdraw',{amount:String(a),kind:f.kind,to:f.to?f.to.trim().toUpperCase():undefined,idempotencyKey:newKey()},'Kifizetve.'); }, 'wallet');
A.uwStashIn = async () => { let inv; try{ inv=(await api(`/inventory?${cidQ()}`)).items||[]; }catch(e){ return ERR7(e); }
  form3('Tárgy a közös raktárba', fS('i','Tárgy',inv.map(i=>[i.id,`${i.name} (${i.quantity} db)`]),(inv[0]||{}).id)+fI('q','Mennyiség','1','inputmode="numeric"'), 'Betárolás', async f=>gP('/uw/groups/stash',{instanceId:f.i,quantity:parseInt(f.q,10),direction:'IN',idempotencyKey:newKey()},'Betárolva.'), 'box'); };
A.uwStashOut = el => form3('Kivétel a raktárból', fI('q','Mennyiség',el.dataset.q,'inputmode="numeric"'), 'Kivétel', async f=>gP('/uw/groups/stash',{instanceId:el.dataset.id,quantity:parseInt(f.q,10),direction:'OUT',idempotencyKey:newKey()},'Kivéve – a tárgy nálad van.'), 'box');
A.uwAsset = () => form3('Eszköz hozzárendelése', fS('t','Típus',[['PROPERTY','Ingatlan (azonosító)'],['VEHICLE','Jármű (rendszám)']],'PROPERTY')+fI('r','Azonosító / rendszám',''), 'Hozzárendelés', async f=>gP('/uw/groups/assets',{assetType:f.t,ref:f.r.trim().toUpperCase()},'Hozzárendelve.'), 'building');
A.uwAssetRm = el => gP('/uw/groups/assets/remove',{assetId:Number(el.dataset.id)},'Visszavonva.').then(toast).catch(ERR7);
A.uwSetRole = el => { const g=curGrp(); form3('Rang módosítása', fS('role','Új rang',g.roles.filter(r=>r.level<g.me.level).map(r=>[r.code,r.name]),''), 'Mentés', async f=>gP('/uw/groups/role',{target:el.dataset.id,role:f.role},'Rang módosítva.'), 'shield'); };
A.uwKick = el => form3('Kizárás', fI('reason','Indoklás (belső naplóba)',''), 'Kizárás', async f=>gP('/uw/groups/kick',{target:el.dataset.id,reason:f.reason},'Kizárva.'), 'alert');
A.uwSettings = () => { const g=curGrp(); form3('Csoportbeállítások', fI('motto','Jelmondat',g.motto||'')+fI('color','Szín',g.color)+`<label class="fl">Belső szabályzat</label><textarea class="inp" name="rules" rows="5">${esc(g.rules||'')}</textarea>`
  +`<div class="hint">Logó: a Connectbe feltöltött, víruskereséssel ellenőrzött saját képed azonosítója (nem kötelező).</div>`+fI('logo','Logó fájl-azonosító',''), 'Mentés', async f=>gP('/uw/groups/settings',{motto:f.motto,color:f.color,rules:f.rules,...(f.logo?{logoFileId:f.logo.trim()}:{})},'Mentve.'), 'gear'); };
A.uwRel = () => form3('Kapcsolat másik csoporttal', fI('o','Másik csoport azonosítója (BND-… / SZV-…)','')+fS('k','Viszony',[['ALLIANCE','Szövetség (elfogadás kell)'],['TRUCE','Fegyverszünet (elfogadás kell)'],['RIVALRY','Rivalizálás (egyoldalú)']],'ALLIANCE'), 'Küldés', async f=>gP('/uw/groups/relations',{other:f.o.trim().toUpperCase(),kind:f.k},'Elküldve.'), 'swap');
A.uwRelR = el => gP('/uw/groups/relations/respond',{relationId:Number(el.dataset.id),accept:el.dataset.v==='1'},'Kész.').then(toast).catch(ERR7);
A.uwContact = el => gP('/uw/groups/contacts',{contact:el.dataset.k,idempotencyKey:newKey()},'Kapcsolat felvéve.').then(toast).catch(ERR7);
A.uwGLeave = () => confirmBox('Kilépés','Biztosan kilépsz a csoportból?',()=>{ gP('/uw/groups/leave',{},'Kiléptél.').then(m=>{ UW.grp=null; toast(m); re7('grp','rep'); }).catch(ERR7); return true; },'red','Kilépek');
A.uwDissolve = () => form3('Csoport feloszlatása', fI('reason','Indoklás (min. 10 karakter)','')+'<div class="hint">A kassza a vezetőhöz kerül a főkönyvön (tiszta → bankszámla, tisztázatlan → tisztázatlan). A raktárnak üresnek kell lennie. Visszavonhatatlan.</div>', 'Feloszlatás', async f=>{ await gP('/uw/groups/dissolve',{reason:f.reason},''); UW.grp=null; await loadEco(); re7('grp','rep'); return 'A csoport megszűnt.'; }, 'alert');

/* ---- feketepiac ---- */
function uwMarket(){
  const M=UW.d.mkt;
  if(M.closed) return `<div class="panel empty">${I('lock')} Nincs hozzáférésed. A feketepiac csak alvilági kapcsolattal, ismertséggel vagy titkosított telefonnal érhető el.</div>`;
  return `<div class="panel"><div class="ph">${I('cart','gi')} Feketepiac <small style="margin-left:8px">ismertségem: ${M.reputation}</small></div>${tbl3(['Áru','Ritkaság','>Készlet','>Ár','>Visszavásárlás','Megjegyzés',''],M.items.map(i=>`<tr><td><b>${esc(i.name)}</b><br><small>${i.code}</small></td><td>${tg(RAR7[i.rarity]||[i.rarity,''])}</td>
    <td class="r">${i.stock} / ${i.maxStock}</td><td class="r nw">${money(N(i.price))}</td><td class="r nw">${i.sellable?money(N(i.buyback)):'—'}</td><td><small>${esc(i.locked||'')}</small></td>
    <td class="r nw">${!i.locked&&i.buyable?`<button class="btn sm gold" data-a="uwBuy" data-k="${i.code}" data-n="${esc(i.name)}" data-p="${i.price}">Vétel</button>`:''} ${i.sellable?`<button class="btn sm" data-a="uwSell" data-k="${i.code}" data-n="${esc(i.name)}">Eladás</button>`:''}</td></tr>`))}
    <div class="hint" style="margin:0 16px 14px">Fiktív áruk, korlátozott készlet, a kereslettől és a készlettől függő NFt-ár. Minden tárgy az inventory-n, minden pénz a főkönyvön mozog. Egy adásvétel játékbeli kockázattal jár (névtelen bejelentés a rendőrségnek – személyes adat nélkül).</div></div>
    <div class="panel mt"><div class="ph">${I('clock','gi')} Előzmények</div>${tbl3(['Időpont','Áru','Irány','>Db','>Összeg','Esemény'],UW.d.mhist.map(h=>`<tr><td class="nw">${dt(h.created_at)}</td><td>${esc(h.item_code)}</td><td>${h.side==='BUY'?'Vétel':'Eladás'}</td><td class="r">${h.quantity}</td><td class="r">${money(N(h.total))}</td><td>${h.risk_event?'<span class="tag o">Névtelen bejelentés</span>':''}</td></tr>`),'Nincs.')}</div>`;
}
A.uwBuy = el => { const gs=(UW.d.mkt.groups||[]).filter(g=>g.canTrade);
  form3(`Vétel: ${el.dataset.n}`, fI('q','Mennyiség','1','inputmode="numeric"')+fS('pf','Fizetés',[['CASH','Készpénz'],['DIRTY_CASH','Tisztázatlan készpénz']].concat(gs.map(g=>['GROUP:'+g.id,`Csoportkassza (tisztázatlan) – ${g.name}`])),'CASH')+`<div class="hint">Aktuális egységár: ${money(N(el.dataset.p))} (a végleges árat a szerver számolja).</div>`, 'Vétel', async f=>{
    const q=parseInt(f.q,10); const grp=f.pf.startsWith('GROUP:')?f.pf.slice(6):undefined;
    const r=await P3('/uw/market/trade',{characterId:LIVE.char.id,item:el.dataset.k,quantity:q,side:'BUY',payFrom:grp?'GROUP':f.pf,group:grp,idempotencyKey:newKey()}); await loadEco(); re7('mkt','mhist');
    return `Megvéve: ${money(N(r.total))}.${r.riskEvent?' Valaki névtelen bejelentést tett…':''}`; }, 'cart'); };
A.uwSell = async el => { let inv; try{ inv=((await api(`/inventory?${cidQ()}`)).items||[]).filter(i=>(i.code||i.item_code)===el.dataset.k); }catch(e){ return ERR7(e); }
  if(!inv.length) return toast('Nincs nálad ebből az áruból.','bad');
  form3(`Eladás: ${el.dataset.n}`, fS('i','Tétel',inv.map(i=>[i.id,`${i.quantity} db`]),inv[0].id)+fI('q','Mennyiség','1','inputmode="numeric"'), 'Eladás', async f=>{
    const r=await P3('/uw/market/trade',{characterId:LIVE.char.id,item:el.dataset.k,quantity:parseInt(f.q,10),side:'SELL',instanceId:f.i,idempotencyKey:newKey()}); re7('mkt','mhist','laund'); return `Eladva: ${money(N(r.total))} tisztázatlan készpénz.`; }, 'cart'); };

/* ---- műhely + tisztázás ---- */
function uwLab(){
  const L=UW.d.labs, J=UW.d.laund, g=curGrp();
  const labs = !g?`<div class="panel empty">Műhelyt csak csoport működtethet.</div>`:!L?loading():`<div class="panel"><div class="ph">${I('wrench','gi')} Csempészáru-műhelyek – ${esc(g.name)} ${gcan('LAB')?`<button class="btn sm gold" style="margin-left:auto" data-a="uwLabNew">Új műhely</button>`:''}</div>
    ${L.items.length?L.items.map(l=>`<div class="pb" style="border-top:1px solid var(--line)"><div class="row">${I('building')}${l.id} · ingatlan ${esc(l.property)}<b>${l.status==='ACTIVE'?`feltűnés: ${l.heat}% · kapacitás: ${l.capacity}`:'<span class="tag r">Razzia után lezárva</span>'}</b></div>
      ${tbl3(['Készlet','>Db',''],l.items.map(i=>`<tr><td>${esc(i.name)}</td><td class="r">${i.quantity}</td><td class="r">${gcan('INVENTORY')?`<button class="btn sm" data-a="uwLabOut" data-l="${l.id}" data-id="${i.id}" data-q="${i.quantity}">Kivétel</button>`:''}</td></tr>`),'Üres.')}
      ${l.batches.map(b=>`<div class="row">${I('clock')}${esc(b.recipe_code)}<b>${new Date(b.ready_at)<=new Date()?`<button class="btn sm gold" data-a="uwCollect" data-l="${l.id}" data-id="${b.id}">Begyűjtés</button>`:'kész: '+dt(b.ready_at)}</b></div>`).join('')}
      ${l.status==='ACTIVE'?`<div style="display:flex;gap:8px;margin-top:8px">${gcan('INVENTORY')?`<button class="btn sm" data-a="uwLabIn" data-l="${l.id}">Alapanyag be</button>`:''}${gcan('LAB')?`<button class="btn sm gold" data-a="uwBatch" data-l="${l.id}">Ciklus indítása</button>`:''}</div>`:''}</div>`).join(''):'<div class="pb"><p style="color:#d3d6dc">Nincs műhely. Előbb rendelj a csoporthoz egy ingatlant (Csoportom → Eszköz hozzárendelése).</p></div>'}
    <div class="pb">${tbl3(['Ciklus','Alapanyag','Eredmény','>Idő','>Szint'],L.recipes.map(r=>`<tr><td><b>${esc(r.name)}</b><br><small>${esc(r.description)}</small></td><td><small>${r.inputs.map(i=>`${i.qty}× ${esc(i.code)}`).join(', ')}</small></td><td>${r.output_qty}× ${esc(r.output_item)}</td><td class="r">${Math.round(r.cycle_s/60)} perc</td><td class="r">${r.min_group_level}</td></tr>`))}</div>
    <div class="hint" style="margin:0 16px 14px">Absztrakt játékmenet: fiktív komponensekből időzített ciklus – valós összetevő, eljárás vagy elrejtési módszer nincs. A gyakori használat növeli a feltűnést, magas feltűnésnél razzia jöhet (lefoglalás + nyom).</div></div>`;
  return labs+`<div class="panel mt"><div class="ph">${I('swap','gi')} Tisztázás (absztrakt) <button class="btn sm gold" style="margin-left:auto" data-a="uwLaunder">Új tisztázás</button></div><div class="pb"><div class="row">${I('cash')}Tisztázatlan egyenlegem<b>${money(N(J.dirtyBalance))}</b></div></div>
    ${tbl3(['Azonosító','>Összeg','>Díj','Állapot','Elkészül','Pénzügyi minijáték'],J.jobs.map(j=>`<tr><td>${j.public_id}</td><td class="r">${money(N(j.amount))}</td><td class="r">${money(N(j.fee))}</td><td>${tg({PENDING:['Folyamatban','o'],DONE:['Kész','g'],SEIZED:['Lefoglalva','r'],CANCELLED:['Törölve','']}[j.status]||[j.status,''])}</td><td class="nw">${dt(j.ready_at)}</td>
      <td>${j.minigame_status==='SUCCESS'?'<span class="tag g">Sikeres – kisebb díj</span>':j.minigame_status==='FAILED'?'<span class="tag r">Sikertelen – késik</span>':j.status==='PENDING'?`<button class="btn sm" data-a="uwMg" data-id="${j.public_id}">Lejátszás</button>`:'—'}</td></tr>`),'Nincs.')}
    <div class="hint" style="margin:0 16px 14px">A „tisztázás” kizárólag játékbeli állapotváltás (tisztázatlan → tiszta) díjjal, napi kerettel és átfutási idővel – nem valós pénzügyi módszer. A tisztázott összeg a bankszámládra érkezik, a teljes út a főkönyvön követhető.</div></div>`;
}
const lP = (path,b,msg) => P3(path,{characterId:LIVE.char.id,...b}).then(()=>{ re7('labs','laund'); return msg; });
A.uwLabNew = () => { const g=curGrp(); const props=g.assets.filter(a=>a.asset_type==='PROPERTY');
  if(!props.length) return toast('Előbb rendelj ingatlant a csoporthoz.','bad');
  form3('Új műhely', fS('p','Ingatlan',props.map(a=>[a.ref,`${a.name||''} (${a.ref})`]),props[0].ref), 'Létrehozás', async f=>lP('/uw/labs',{group:UW.grp,property:f.p},'Műhely létrehozva.'), 'wrench'); };
A.uwLabIn = async el => { let inv; try{ inv=(await api(`/inventory?${cidQ()}`)).items||[]; }catch(e){ return ERR7(e); }
  form3('Alapanyag a műhelybe', fS('i','Tárgy',inv.map(i=>[i.id,`${i.name} (${i.quantity} db)`]),(inv[0]||{}).id)+fI('q','Mennyiség','1','inputmode="numeric"'), 'Betárolás', async f=>lP('/uw/labs/stock',{lab:el.dataset.l,instanceId:f.i,quantity:parseInt(f.q,10),direction:'IN',idempotencyKey:newKey()},'Betárolva.'), 'box'); };
A.uwLabOut = el => form3('Kivétel a műhelyből', fI('q','Mennyiség',el.dataset.q,'inputmode="numeric"'), 'Kivétel', async f=>lP('/uw/labs/stock',{lab:el.dataset.l,instanceId:el.dataset.id,quantity:parseInt(f.q,10),direction:'OUT',idempotencyKey:newKey()},'Kivéve.'), 'box');
A.uwBatch = el => form3('Ciklus indítása', fS('r','Ciklus',UW.d.labs.recipes.map(r=>[r.code,r.name]),(UW.d.labs.recipes[0]||{}).code), 'Indítás', async f=>lP('/uw/labs/batch',{lab:el.dataset.l,recipe:f.r,idempotencyKey:newKey()},'A ciklus elindult.'), 'wrench');
A.uwCollect = el => lP('/uw/labs/collect',{lab:el.dataset.l,batch:Number(el.dataset.id)},'Begyűjtve a műhely készletébe.').then(toast).catch(ERR7);
/* CORE 7.2 – absztrakt, fiktív pénzügyi minijáték (Interaction Engine; a megoldást csak a szerver ismeri) */
A.uwMg = async el => { try{ const r=await P3('/uw/launder/minigame/start',{characterId:LIVE.char.id,job:el.dataset.id,idempotencyKey:newKey()}); const pz=r.puzzle;
  const body = pz.type==='EGYEZTETES'
    ? `<div class="hint">${esc(pz.hint)}</div><div class="row">${I('target')}Célérték<b>${pz.target}</b></div>${pz.items.map(x=>`<label class="fl" style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="i_${x.id}"> ${x.id}: <b>${x.value}</b></label>`).join('')}`
    : `<div class="hint">${esc(pz.hint)}</div><div class="row">${I('chart')}Fiktív árfolyamsor<b>${pz.values.join(' → ')} → ?</b></div>`+fI('n','Következő érték','','inputmode="numeric"');
  const wait=Math.max(0,new Date(r.interaction.completesAt)-Date.now());
  form3(pz.type==='EGYEZTETES'?'Számlaegyeztetés (fiktív)':'Árfolyamsor (fiktív)', body+`<div class="hint">Siker: kisebb tisztázási díj. Kudarc: a tisztázás később készül el. Tisztázásonként egyszer játszható.</div>`, 'Beküldés', async f=>{
    await new Promise(res=>setTimeout(res,Math.max(0,new Date(r.interaction.completesAt)-Date.now())+200));
    const answer = pz.type==='EGYEZTETES' ? pz.items.filter(x=>f['i_'+x.id]).map(x=>x.id) : Number(f.n);
    const d=await P3('/uw/launder/minigame/submit',{characterId:LIVE.char.id,interactionId:r.interaction.id,answer}); const x=d.result||d; re7('laund');
    return x.success?`Sikeres! Új díj: ${money(N(x.fee))}.`:`Nem sikerült – a tisztázás később készül el (${dt(x.readyAt)}).`; }, 'coins');
  if(wait>0) toast(`A feladvány ${Math.ceil(wait/1000)} mp múlva küldhető be.`);
  }catch(e){ ERR7(e); } };
A.uwLaunder = () => { const gs=((UW.d.grp&&UW.d.grp.items)||[]).filter(g=>g.me.permissions.includes('LAUNDER')||g.me.permissions.includes('MANAGE'));
  form3('Tisztázás indítása', fI('a','Összeg (NFt)','','inputmode="numeric"')+(gs.length?fS('g','Csoport kapcsolatain keresztül',[['','Egyénileg']].concat(gs.map(g=>[g.id,g.name])),''):'')+'<div class="hint">Díj és napi keret a szabályozás szerint; bizonyos szervezeti kapcsolatok kedvezményt adnak.</div>', 'Indítás', async f=>{
    const a=parseAmt(f.a); if(!(a>0)) throw new Error('Adj meg összeget.'); const r=await P3('/uw/launder',{characterId:LIVE.char.id,amount:String(a),group:f.g||undefined,idempotencyKey:newKey()}); re7('laund'); return `Elindítva – díj: ${money(N(r.fee))}, elkészül: ${dt(r.readyAt)}.`; }, 'swap'); };

/* ---- versenyek ---- */
function uwRaces(){
  const R=UW.d.races, s=R.stats;
  return `<div class="grid g4">${stat('route','Versenyeim',s?s.races:0,'')+stat('crown','Győzelem',s?s.wins:0,'')+stat('star','Dobogó',s?s.podiums:0,'')+stat('trend','Versenyzői értékszám',s?s.rating:1000,'')}</div>
    <div style="margin:12px 0"><button class="btn gold" data-a="uwRaceNew">${I('route')}Verseny szervezése</button></div>
    <div class="panel">${tbl3(['Verseny','Típus','Kategória','Kezdés','>Nevezési díj','>Mezőny','Állapot',''],R.items.map(r=>`<tr><td><b>${esc(r.name)}</b><br><small>${r.id} · ${r.checkpoints} ellenőrzőpont × ${r.laps} kör</small></td><td>${r.legal?'<span class="tag g">Legális</span>':'<span class="tag r">Illegális</span>'}</td><td>${esc(r.category)}</td><td class="nw">${dt(r.startsAt)}</td>
      <td class="r">${money(N(r.entryFee))}</td><td class="r">${r.entrants}/${r.maxEntrants}</td><td>${tg({OPEN:['Nevezés','b'],RUNNING:['Fut','o'],FINISHED:['Lezárult','g'],CANCELLED:['Elmaradt','']}[r.status]||[r.status,''])}${r.myPosition?` <span class="tag y">${r.myPosition}. hely</span>`:''}</td>
      <td class="r nw">${r.status==='OPEN'&&!r.myStatus?`<button class="btn sm gold" data-a="uwEnter" data-id="${r.id}">Nevezés</button>`:''}${r.status==='OPEN'&&r.myStatus==='ENTERED'?`<button class="btn sm" data-a="uwRWd" data-id="${r.id}">Visszalépés</button>`:''}
        ${r.mine&&r.status==='OPEN'?` <button class="btn sm" data-a="uwRStart" data-id="${r.id}">Rajt</button>`:''}${r.mine&&['OPEN','RUNNING'].includes(r.status)?` <button class="btn sm" data-a="uwRFin" data-id="${r.id}">Lezárás</button> <button class="btn sm red" data-a="uwRCancel" data-id="${r.id}">Lefújás</button>`:''}</td></tr>`),'Nincs verseny.')}
    <div class="hint" style="margin:0 16px 14px">A nevezési díj a verseny letétszámlájára kerül; a díjazás és a szervezői jutalék a letétből, a főkönyvön. Az időmérést és az ellenőrzőpontokat kizárólag a játékszerver (Game Bridge) jelentheti – jelenleg csak a teszt-fiókokra korlátozott Mock adapter, a valós járműmozgás igazolása későbbi hiteles adapterre vár.</div></div>`;
}
A.uwRaceNew = () => form3('Verseny szervezése', fI('n','Név','')+fS('l','Típus',[['1','Legális (pénzdíj a bankszámlára)'],['0','Illegális (tisztázatlan díj, rendőrségi kockázat)']],'1')+fS('c','Járműkategória',[['UTCAI','Utcai'],['SPORT','Sport'],['SZUPERSPORT','Szupersport'],['TEREPJARO','Terepjáró'],['MOTOR','Motor'],['BARMI','Bármi']],'UTCAI')
  +fI('cp','Ellenőrzőpontok (x,y; x,y; … – a térkép koordinátái)','')+fI('laps','Körök','1','inputmode="numeric"')+fI('fee','Nevezési díj (NFt)','0','inputmode="numeric"')+fI('cut','Szervezői jutalék (%)','10','inputmode="numeric"')+fI('start','Kezdés',new Date(Date.now()+3600e3).toISOString().slice(0,16),'type="datetime-local"'), 'Létrehozás', async f=>{
  const cps=String(f.cp||'').split(';').map(s=>s.split(',').map(v=>Number(v.trim()))).filter(p=>p.length===2&&p.every(v=>Number.isFinite(v)));
  const r=await P3('/uw/races',{characterId:LIVE.char.id,name:f.n,legal:f.l==='1',category:f.c,checkpoints:cps,laps:parseInt(f.laps,10)||1,entryFee:String(parseAmt(f.fee)||0),houseCutBps:Math.round(Number(f.cut||0)*100),startsAt:new Date(f.start).toISOString()}); re7('races'); return `Létrehozva (${r.id}).`; }, 'route');
A.uwEnter = async el => { let v; try{ v=(await api(`/vehicles?${cidQ()}`)).items||[]; }catch(e){ return ERR7(e); }
  form3('Nevezés', fS('p','Jármű',v.map(x=>[x.plate,`${x.plate} – ${x.model||x.name||''}`]),(v[0]||{}).plate), 'Nevezés', async f=>{ await P3('/uw/races/enter',{characterId:LIVE.char.id,race:el.dataset.id,plate:f.p,idempotencyKey:newKey()}); await loadEco(); re7('races'); return 'Neveztél.'; }, 'route'); };
const rP = (p,b,m) => P3(p,{characterId:LIVE.char.id,...b}).then(r=>{ re7('races'); loadEco(); toast(typeof m==='function'?m(r):m); }).catch(ERR7);
A.uwRWd = el => rP('/uw/races/withdraw',{race:el.dataset.id},'Visszaléptél – a díjat visszakaptad.');
A.uwRStart = el => rP('/uw/races/start',{race:el.dataset.id},'A verseny elindult – az időmérés a játékszerverről érkezik.');
A.uwRFin = el => rP('/uw/races/finish',{race:el.dataset.id},r=>r.status==='CANCELLED'?'Senki nem ért célba – a díjakat visszatérítettük.':`Lezárva. Díjalap: ${money(N(r.pot))}, jutalék: ${money(N(r.houseCut))}.`);
A.uwRCancel = el => rP('/uw/races/finish',{race:el.dataset.id,cancel:true},'Lefújva – a nevezési díjakat visszatérítettük.');

/* ---- járművek ---- */
function uwVehicles(){
  const V=UW.d.veh, ST={CLEAR:['Rendben','g'],STOLEN:['Eltűnt','r'],WANTED:['Körözött (bejelentve)','o'],RECOVERED:['Előkerült','g'],CHOPPED:['Megsemmisült','r']};
  return `<div class="panel"><div class="ph">${I('car','gi')} Járműveim bűnügyi állapota</div>${tbl3(['Rendszám','Típus','Biztosítás','Állapot',''],V.map(v=>`<tr><td><b>${esc(v.plate)}</b></td><td>${esc(v.model)}</td><td class="nw">${v.insuredUntil?fd(v.insuredUntil):'—'}</td><td>${tg(ST[v.status]||[v.status,''])}${v.claimed?' <span class="tag">Kártérítés kifizetve</span>':''}</td>
    <td class="r nw">${['CLEAR','STOLEN','RECOVERED'].includes(v.status)?`<button class="btn sm" data-a="uwVRep" data-k="${esc(v.plate)}">Lopás bejelentése</button>`:''} ${['STOLEN','WANTED','CHOPPED'].includes(v.status)&&!v.claimed?`<button class="btn sm gold" data-a="uwVClaim" data-k="${esc(v.plate)}">Kárigény</button>`:''}</td></tr>`),'Nincs járműved.')}
    <div class="hint" style="margin:0 16px 14px">A bűnügyi állapot elkülönül a tulajdonjogtól: egy ellopott jármű a tiéd marad, csak nincs nálad. Bejelentés után a rendőrség körözött járművei között szerepel. Biztosítási kárigény a bejelentéstől számított 24 óra után, esetenként egyszer.</div></div>`;
}
A.uwVRep = el => form3('Lopás bejelentése', fI('n','Megjegyzés (nem kötelező)',''), 'Bejelentés', async f=>{ await P3('/uw/vehicles/report',{characterId:LIVE.char.id,plate:el.dataset.k,note:f.n}); re7('veh'); return 'Bejelentve – a jármű körözött.'; }, 'alert');
A.uwVClaim = el => P3('/uw/vehicles/claim',{characterId:LIVE.char.id,plate:el.dataset.k}).then(r=>{ toast(`Kártérítés: ${money(N(r.paid))}`); loadEco(); re7('veh'); }).catch(ERR7);

/* ---------------- RENDŐRSÉG: bűnügyi nyomok (MDT kiegészítés) ---------------- */
PAGES_LIVE.nyomok = () => {
  const t=UW.tab.nyom;
  const head=hero('Bűnügyi nyomok','Helyszínelés, laborvizsgálat, körözött járművek, elkobzás – csak szolgálatban lévő rendőrnek. A tettesre utaló tények csak vizsgálattal fedhetők fel.',
    `<button class="btn" data-a="uwNyRef">${I('refresh')}Frissítés</button>`)+tabs7('nyom',[['lista','Nyomaim','search'],['hely','Helyszínelés','pin'],['koroz','Körözött járművek','car'],['elk','Elkobzás','lock']]);
  if(t==='lista'){ if(!need7('ev')) return head+loading(); const E=UW.d.ev;
    if(E&&E.denied) return head+`<div class="panel empty">${I('lock')} ${esc(E.denied)}</div>`;
    return head+(E.length?E.map(e=>`<div class="panel mt"><div class="ph">${I('search','gi')} ${e.id} – ${esc(e.kindHu||e.kind)} <small style="margin-left:8px">eset: ${esc(e.case||'—')} · ${esc(e.caseEvidence||'')}</small><span style="margin-left:auto">${tg({COLLECTED:['Begyűjtve','b'],ANALYZED:['Vizsgálva','g'],IN_COURT:['Bíróságon','y'],EXPIRED:['Lejárt',''],DESTROYED:['Megsemmisítve','r']}[e.status]||[e.status,''])}</span></div><div class="pb">
      <div class="row">${I('pin')}Helyszín<b>${esc(e.location||'—')}${e.district?' · '+esc(e.district):''}</b></div><div class="row">${I('star')}Minőség<b>${e.quality}%</b></div><div class="row">${I('box')}Tárolás<b>${esc(e.storage||'—')}</b></div><div class="row">${I('clock')}Megőrzés<b>${dt(e.retentionUntil)}</b></div>
      <div class="ph" style="padding:10px 0 4px">Felfedett tények</div>${e.facts.length?e.facts.map(f=>`<div class="row">${I('check')}${esc(f.fact)} <small>(${f.level}. szint)</small><b>${esc(f.value)}</b></div>`).join(''):'<div class="hint">Még nincs felfedett tény.</div>'}
      <div style="display:flex;gap:8px;margin-top:10px">${e.case?`<button class="btn sm gold" data-a="uwLab" data-id="${e.id}" data-c="${esc(e.case)}">${I('search')}Laborvizsgálat</button>`:''}<button class="btn sm" data-a="uwGrant" data-id="${e.id}">${I('users')}Hozzáférés megadása</button></div>
      <div class="ph" style="padding:10px 0 4px">Kezelési lánc</div>${tbl3(['Időpont','Művelet','Végezte','Megjegyzés'],e.handling.map(h=>`<tr><td class="nw">${dt(h.created_at)}</td><td>${esc(h.action)}</td><td><small>${esc(h.actor||'rendszer')}</small></td><td><small>${esc(h.note||'')}</small></td></tr>`))}
      </div></div>`).join(''):`<div class="panel empty">Nincs hozzáférhető nyom. Helyszínelj, vagy kérj hozzáférést az eset vezetőjétől.</div>`)
      +`<div class="hint" style="margin:12px 16px">A nyomokat csak a begyűjtő, az eset rendőr-résztvevői, az eset vezetője és a kifejezetten jogosított rendőr látja. Minden kezelési lépés hash-láncolt naplóba kerül.</div>`; }
  if(t==='hely') return head+`<div class="panel"><div class="ph">${I('pin','gi')} Helyszínelés</div><div class="pb"><p style="color:#d3d6dc">A helyszín be nem gyűjtött, még megőrzött nyomai egy esetbe kerülnek (ha nem adsz meg esetet, újat nyitunk). A helyszínelés az Interakciós keretrendszer időzített tevékenysége.</p>
    <button class="btn gold" data-a="uwScene">${I('search')}Helyszínelés indítása</button></div></div>`;
  if(t==='koroz'){ if(!need7('wanted')) return head+loading(); const W=UW.d.wanted;
    if(W&&W.denied) return head+`<div class="panel empty">${I('lock')} ${esc(W.denied)}</div>`;
    return head+`<div class="panel">${tbl3(['Rendszám','Típus','Szín','Bejelentve',''],W.map(v=>`<tr><td><b>${esc(v.plate)}</b></td><td>${esc(v.model)}</td><td>${esc(v.color||'')}</td><td class="nw">${dt(v.reportedAt)}</td><td class="r"><button class="btn sm gold" data-a="uwRecover" data-k="${esc(v.plate)}">Visszaszerzés</button></td></tr>`),'Nincs körözött jármű.')}</div>`; }
  if(t==='elk') return head+`<div class="panel"><div class="ph">${I('lock','gi')} Elkobzás</div><div class="pb"><p style="color:#d3d6dc">Csak a saját intézményed esetének gyanúsítottjánál, indoklással. A tisztázatlan pénz a kincstárba, a fiktív illegális tárgyak a bizonyítéktárba kerülnek; minden lépés naplózott.</p><button class="btn gold" data-a="uwConf">${I('lock')}Elkobzás rögzítése</button></div></div>`;
  return head;
};
A.uwNyRef = () => re7('ev','wanted');
async function uwIx(code, target, msg){ try{ const r=await P3('/life/interactions/start',{characterId:LIVE.char.id,code,target,idempotencyKey:newKey()});
  toast(`Folyamatban: ${Math.ceil((new Date(r.completesAt)-Date.now())/1000)} mp`);
  setTimeout(async()=>{ try{ const d=await P3(`/life/interactions/${r.id}/complete`,{characterId:LIVE.char.id}); const x=d.result||d; toast(msg(x)); re7('ev'); }catch(e){ ERR7(e); } }, Math.max(0,new Date(r.completesAt)-Date.now())+500);
  }catch(e){ ERR7(e); } }
A.uwScene = () => form3('Helyszínelés', fI('l','Helyszín azonosítója (térkép)','')+fI('c','Eset (nem kötelező)',''), 'Indítás', async f=>{ await uwIx('HELYSZINELES',{location:f.l.trim(),case:f.c?f.c.trim().toUpperCase():undefined},x=>x.found?`${x.found} nyom begyűjtve – eset: ${x.case}.`:(x.note||'Nincs begyűjthető nyom.')); }, 'pin');
A.uwLab = el => uwIx('LABORVIZSGALAT',{evidence:el.dataset.id,case:el.dataset.c},x=>x.newFacts&&x.newFacts.length?`Vizsgálat (${x.level}. szint): ${x.newFacts.map(f=>`${f.fact}: ${f.value}`).join(', ')}`:(x.note||'Nincs új eredmény.'));
A.uwGrant = el => form3('Hozzáférés megadása', charIn('o','Rendőr azonosítója')+fI('r','Indoklás',''), 'Megadás', async f=>{ await P3('/uw/police/evidence/grant',{characterId:LIVE.char.id,evidence:el.dataset.id,officer:f.o.trim().toUpperCase(),reason:f.r}); re7('ev'); return 'Hozzáférés megadva (naplózva).'; }, 'users');
A.uwRecover = el => form3('Jármű visszaszerzése', fI('n','Megjegyzés',''), 'Rögzítés', async f=>{ await P3('/uw/police/recover',{characterId:LIVE.char.id,plate:el.dataset.k,note:f.n}); re7('wanted'); return 'Rögzítve – a tulajdonos értesítést kapott.'; }, 'car');
A.uwConf = () => form3('Elkobzás', fI('c','Eset azonosítója','')+charIn('t','Gyanúsított')+fI('a','Összeg (üresen: a teljes tisztázatlan egyenleg)','','inputmode="numeric"')+`<label class="fl"><input type="checkbox" name="items"> Fiktív illegális tárgyak lefoglalása</label>`+fI('reason','Indoklás (min. 10 karakter)',''), 'Rögzítés', async f=>{
  const r=await P3('/uw/police/confiscate',{characterId:LIVE.char.id,caseId:f.c.trim().toUpperCase(),target:f.t.trim().toUpperCase(),amount:f.a?String(parseAmt(f.a)):undefined,items:!!f.items,reason:f.reason}); return `Lefoglalva: ${money(N(r.amount))}${r.items?`, ${r.items} tétel`:''}.`; }, 'lock');

/* ---------------- OWNER: Alvilág irányítás ---------------- */
async function uwAdmLoad(d){
  const t=UW.tab.uw;
  d.uw_ov=await api('/uw/owner/overview');
  if(t==='kat') d.uw_cat=await api('/uw/owner/catalog');
  if(t==='mod') d.uw_mod=await api('/uw/owner/modules');
  if(t==='stat'){ d.uw_stat=await api('/uw/owner/stats?days=30'); d.uw_runs=await api('/uw/owner/runs'); }
  if(t==='gazd'){ d.uw_ref=await api('/uw/owner/economy/reference'); d.uw_em=await api('/uw/owner/economy/emissions?days=30'); d.uw_cmp=await api('/uw/owner/economy/compare?days=30'); d.uw_inf=await api('/uw/owner/economy/inflation?days=30'); }
  if(t==='hely') d.uw_loc=await api('/uw/owner/locations');
  if(t==='bort') d.uw_pl=await api('/prison-life/owner/overview');
}
function uwAdmBody(d){
  const o=d.uw_ov; if(!o) return loading(); const t=UW.tab.uw;
  const top=`<div class="grid g4">${stat('users','Bandák / szervezetek',`${o.groups.gangs} / ${o.groups.orgs}`,`${o.groups.suspended} felfüggesztve`)+stat('target','Akciók',`${o.runs.open} nyitott`,`24 ó: ${o.runs.ok24h} siker · ${o.runs.failed24h} kudarc`)
    +stat('cash','Tisztázatlan pénz a forgalomban',money(N(o.economy.dirty)),`ma kifizetve: ${money(N(o.economy.paid_today))} / ${money(N(o.dailyCap))}`)+stat('search','Nyomok',`${o.evidence.uncollected} begyűjtetlen`,`${o.evidence.held} őrzött`)}</div>
    <div class="grid g4 mt">${stat('map','Területek',`${o.territories.controlled} / ${o.territories.total} irányított`,'')+stat('route','Versenyek',`${o.races.open} nyitott`,`${o.races.illegal} illegális összesen`)+stat('gear','Bűnözési rendszer',o.enabled?'Bekapcsolva':'Kikapcsolva','Gazdasági szabályozás → „Alvilág”')}</div>`
    + tabs7('uw',[['att','Műveletek','gear'],['kat','Katalógusok','layers'],['mod','Modulok','layers'],['stat','Statisztika és futások','chart'],['gazd','Gazdasági egyensúly','coins'],['hely','Helyszínek','pin'],['bort','Börtönélet','lock']]);
  let b='';
  if(t==='att') b=`<div class="panel mt"><div class="ph">${I('gear','gi')} Bizalmas betekintés és műveletek (mind indoklással, auditnaplóba)</div><div class="pb" style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn" data-a="uwOwn" data-k="groups">${I('users')}Csoportok</button><button class="btn" data-a="uwOwn" data-k="terr">${I('map')}Területek</button><button class="btn" data-a="uwOwn" data-k="eco">${I('coins')}Illegális pénzforgalom</button>
      <button class="btn" data-a="uwOwn" data-k="ev">${I('search')}Bizonyíték-audit</button><button class="btn" data-a="uwOwn" data-k="runs">${I('target')}Akció-audit</button><button class="btn" data-a="uwTick">${I('refresh')}Alvilági ütem most</button></div>
      <div class="hint" style="margin:0 16px 14px">A területek határát a Térképszerkesztőben rajzolod (TERRITORY típus – mindig csak a stáb látja). Típus (normál / semleges / védett RP-zóna) és jutalom: Területek gomb. A határok, szorzók és díjak a Gazdasági szabályozás „Alvilág” csoportjában.</div></div>`;
  if(t==='kat'){ const c=d.uw_cat; b=!c?loading():`<div class="panel mt"><div class="ph">${I('target','gi')} Bűncselekmény-típusok</div>${tbl3(['Kód','Név','Kategória','>Nehézség','>Várakozás','>Helyszíni várakozás','Jutalom','Aktív',''],c.defs.map(x=>`<tr><td><small>${x.code}</small></td><td><b>${esc(x.name)}</b><br><small>${esc(x.module_id)}</small></td><td>${esc(CAT7[x.category]||x.category)}</td><td class="r">${x.difficulty}</td><td class="r">${Math.round(x.cooldown_s/60)} p</td><td class="r">${Math.round(x.location_cooldown_s/60)} p</td>
      <td><small>${x.reward.cashMax?`${money(x.reward.cashMin||0)} – ${money(x.reward.cashMax)}`:'—'}</small></td><td>${x.active?'<span class="tag g">Igen</span>':'<span class="tag r">Nem</span>'}</td><td class="r"><button class="btn sm" data-a="uwDefEd" data-k="${x.code}">Szerkesztés</button></td></tr>`))}</div>
    <div class="panel mt"><div class="ph">${I('cart','gi')} Feketepiaci kínálat</div>${tbl3(['Áru','Ritkaság','>Alapár','>Készlet','>Ismertség','>Visszav.','>Kockázat','Aktív',''],c.market.map(x=>`<tr><td><b>${esc(x.name)}</b><br><small>${x.item_code}</small></td><td>${tg(RAR7[x.rarity]||[x.rarity,''])}</td><td class="r">${money(N(x.base_price))}</td><td class="r">${x.stock}/${x.max_stock}</td><td class="r">${x.min_rep}</td><td class="r">${x.buyback_pct}%</td><td class="r">${x.risk_pct}%</td><td>${x.active?'<span class="tag g">Igen</span>':'<span class="tag r">Nem</span>'}</td>
      <td class="r"><button class="btn sm" data-a="uwMktEd" data-k="${x.item_code}">Szerkesztés</button></td></tr>`))}</div>
    <div class="grid g2 mt"><div class="panel"><div class="ph">${I('wrench','gi')} Műhelyciklusok</div>${tbl3(['Ciklus','>Idő','>Kimenet','Aktív',''],c.recipes.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td class="r">${Math.round(x.cycle_s/60)} p</td><td class="r">${x.output_qty}× ${esc(x.output_item)}</td><td>${x.active?'Igen':'Nem'}</td><td class="r"><button class="btn sm" data-a="uwRcEd" data-k="${x.code}">Szerk.</button></td></tr>`))}</div>
    <div class="panel"><div class="ph">${I('key','gi')} NPC-kapcsolatok</div>${tbl3(['Kapcsolat','>Szint','>Díj','Aktív',''],c.contacts.map(x=>`<tr><td><b>${esc(x.name)}</b><br><small>${esc(x.specialty)}</small></td><td class="r">${x.min_group_level}</td><td class="r">${money(N(x.unlock_cost))}</td><td>${x.active?'Igen':'Nem'}</td><td class="r"><button class="btn sm" data-a="uwCtEd" data-k="${x.code}">Szerk.</button></td></tr>`))}</div></div>`; }
  if(t==='mod'){ const m=d.uw_mod; b=!m?loading():`<div class="panel mt"><div class="ph">${I('layers','gi')} Alvilági és börtönmodulok (moduláris monolit – közös SDK, főkönyv és inventory)</div>${tbl3(['Modul','Verzió','Függőségek','Játékadapter','Állapot',''],m.items.map(x=>{ const g=(x.meta||{}).gameAdapter||{};
      return `<tr><td><b>${esc((x.meta||{}).publicName||x.id)}</b><br><small>${esc(x.id)} · ${esc(x.name)}</small></td><td>${esc(x.version)}</td><td><small>${Object.keys(x.dependencies||{}).join(', ')||'—'}</small>${(x.dependents||[]).length?`<br><small>ráépül: ${x.dependents.join(', ')}</small>`:''}</td>
      <td><small>${g.status==='MOCK_ONLY'?'<span class="tag y">Csak Mock</span>':(g.status==='NONE'||!g.status?'Nem kell':esc(g.status))}</small></td><td>${tg({ACTIVE:['Aktív','g'],DISABLED:['Kikapcsolva','r'],PLANNED:['Tervezett',''],ERROR:['Hiba','r']}[x.status]||[x.status,''])}</td>
      <td class="r">${x.status==='ACTIVE'?`<button class="btn sm red" data-a="uwModSet" data-k="${x.id}" data-v="DISABLED">Kikapcsolás</button>`:(x.status==='DISABLED'?`<button class="btn sm" data-a="uwModSet" data-k="${x.id}" data-v="ACTIVE">Bekapcsolás</button>`:'')}</td></tr>`; }))}
    <div class="hint" style="margin:0 16px 14px">Kikapcsoláskor az új tevékenység „modul kikapcsolva” választ kap; a meglévő vagyon kivehető, a futó akciók jutalom nélkül, a felszerelés visszaadásával zárulnak, a büntetési idő tovább telik. Ráépülő modul előbb kapcsolandó ki. A „Csak Mock” modulok fizikai lépéseit hiteles GTA VI adapter még nem igazolja.</div></div>`; }
  if(t==='stat'){ const st=d.uw_stat, r=d.uw_runs; b=!st||!r?loading():`<div class="panel mt"><div class="ph">${I('chart','gi')} Bűnözési statisztika (30 nap)</div>${tbl3(['Típus','Modul','>Futás','>Siker','>Kudarc','>Megszakadt','>Átl. hossz','>Kifizetve','>Riasztás','>Nyom'],st.items.map(x=>`<tr><td><b>${esc(x.name)}</b><br><small>${x.def_code}</small></td><td><small>${esc(x.module_id)}</small></td><td class="r">${x.runs}</td><td class="r">${x.ok}</td><td class="r">${x.failed}</td><td class="r">${x.aborted}</td><td class="r">${Math.round(x.avg_s/60)} p</td><td class="r">${money(N(x.cash))}</td><td class="r">${x.alerts}</td><td class="r">${x.evidence}</td></tr>`))}</div>
    <div class="panel mt"><div class="ph">${I('target','gi')} Futó és beragadt események</div>${tbl3(['Akció','Típus','Állapot','>Résztvevő','Határidő','Modul',''],r.items.map(x=>`<tr${x.stuck?' style="background:rgba(255,77,85,.07)"':''}><td>${x.public_id}${x.stuck?' <span class="tag r">Beragadt</span>':''}</td><td>${esc(x.def_code)}</td><td>${tg(RST7[x.state]||[x.state,''])}</td><td class="r">${x.participants}</td><td class="nw">${x.deadline_at?dt(x.deadline_at):'—'}</td><td><small>${esc(x.module_id)} (${esc(x.module_status)})</small></td>
      <td class="r">${['PLANNING','ACTIVE'].includes(x.state)?`<button class="btn sm red" data-a="uwRunRes" data-id="${x.public_id}">Lezárás</button>`:''}</td></tr>`))}</div>`; }
  if(t==='gazd'){ const e=d.uw_em, c=d.uw_cmp, f=d.uw_inf; b=!e||!c||!f?loading():`<div class="grid g4 mt">${stat('shieldc','Fedezetlen kibocsátás',e.unbackedMoneyEmissions,e.unbackedMoneyEmissions?'HIBA – vizsgálandó':'minden kibocsátás mögött főkönyvi tétel')+stat('cash','Napi keret',money(N(e.caps.daily)),`heti: ${money(N(e.caps.weekly))}`)
      +stat('users','Karakterenkénti keret',money(N(e.caps.charDaily)),`heti: ${money(N(e.caps.charWeekly))}`)+stat('trend','Pénzmennyiség változása',f.summary?`${f.summary.moneySupplyChangePct}%`:'—',f.summary?`bolti árindex: ${f.summary.shopPriceChangePct}%`:'legalább két pillanatkép kell')}</div>
    ${(()=>{ const R=d.uw_ref; if(!R) return ''; const r=R.reference; return `<div class="panel mt"><div class="ph">${I('cash','gi')} Karakterenkénti illegális keret – ${R.mode==='AUTO'?'automatikus':'kézi'}</div><div class="pb">
      <div class="row">${I('building')}Referencia órabér (${esc(r.source)})<b>${money(N(r.hourly))}</b></div><div class="row">${I('clock')}Referencia napi bruttó (${r.hours} óra)<b>${money(N(r.grossDaily))}</b></div>
      <div class="row">${I('check')}Referencia napi nettó (SZJA ${r.incomeTaxBps/100}%, járulék ${r.employeeContribBps/100}%)<b>${money(N(r.netDaily))}</b></div>
      <div class="row">${I('lock')}Napi keret${R.mode==='AUTO'?` (${R.factorPct}%)`:''}<b>${money(N(R.daily))}</b></div><div class="row">${I('lock')}Heti keret${R.mode==='AUTO'?` (× ${R.weeklyDays} nap)`:''}<b>${money(N(R.weekly))}</b></div>
      <div class="row">${I('alert')}Nagy kockázatú események (kockázat ≥ ${R.highRiskMinRisk}) külön heti kerete (${R.highRiskFactorPct}%)<b>${money(N(R.highRiskWeekly||0))}</b></div>
      ${R.skilled?`<div class="row">${I('star')}Képzett civil munka referenciája (${R.skilled.percentile}. percentilis) – nettó órabér<b>${money(N(R.skilled.netHourly))}</b></div>`:''}
      <div class="hint">Módosítás: Gazdasági szabályozás → „Alvilág – gazdasági egyensúly” (indoklással, előzménnyel). A globális napi / heti keret (${money(N(R.globalDaily))} / ${money(N(R.globalWeekly))}) ettől függetlenül érvényes.</div></div></div>`; })()}
    <div class="grid g2 mt"><div class="panel"><div class="ph">${I('coins','gi')} Legális – illegális órabér (30 nap)</div><div class="pb">
      <div class="row">${I('building')}Legális munka<b>${c.hourly.legalWage!=null?money(c.hourly.legalWage)+' / óra':'—'}</b></div><div class="row">${I('target')}Bűnözés (bruttó)<b>${c.hourly.crimeGross!=null?money(c.hourly.crimeGross)+' / óra':'—'}</b></div>
      <div class="row">${I('lock')}Bűnözés (elkobzás és börtönidő után)<b>${c.hourly.crimeNetOfConfiscation!=null?money(c.hourly.crimeNetOfConfiscation)+' / óra':'—'}</b></div><div class="row">${I('wrench')}Börtönmunka<b>${c.hourly.prisonWage!=null?money(c.hourly.prisonWage)+' / óra':'—'}</b></div>
      <div class="hint">${esc(c.note)} Órák: munka ${c.hours.legalWork}, bűnözés ${c.hours.crime}, börtön ${c.hours.jail}.</div></div></div>
      <div class="panel"><div class="ph">${I('layers','gi')} Kibocsátás modulonként (30 nap)</div>${tbl3(['Modul','Forrás','>Tétel','>Összeg','>Tárgy'],e.byModule.map(x=>`<tr><td><small>${esc(x.module_id)}</small></td><td>${esc(x.source)}</td><td class="r">${x.n}</td><td class="r">${money(N(x.amount))}</td><td class="r">${x.items}</td></tr>`))}</div></div>
    <div class="panel mt"><div class="ph">${I('chart','gi')} Inflációs pillanatképek</div>${tbl3(['Nap','>Játékosok','>Cégek','>Csoportok','>Tisztázatlan','>Bolti index','>Feketepiaci index'],f.items.map(x=>`<tr><td class="nw">${esc(String(x.day).slice(0,10))}</td><td class="r">${money(N(x.money_players))}</td><td class="r">${money(N(x.money_businesses))}</td><td class="r">${money(N(x.money_groups))}</td><td class="r">${money(N(x.dirty_money))}</td><td class="r">${x.shop_price_index}</td><td class="r">${x.bm_price_index}</td></tr>`))}
      <div class="pb" style="display:flex;gap:8px"><button class="btn" data-a="uwSnap">${I('chart')}Pillanatkép most</button><button class="btn" data-a="uwAbuse">${I('alert')}Visszaélés-jelentés</button></div></div>`; }
  if(t==='hely'){ const l=d.uw_loc; b=!l?loading():`<div class="panel mt"><div class="ph">${I('pin','gi')} Bűnözési helyszínek (típusok: ${esc(l.types.join(', '))})</div>${tbl3(['Helyszín','Típus','Kerület','Bűnözés',''],l.items.map(x=>`<tr><td><b>${esc(x.name)}</b><br><small>${x.id}</small></td><td>${esc(x.type)}</td><td>${esc(x.district||'')}</td><td>${x.crimeDisabled?'<span class="tag r">Letiltva</span>':'<span class="tag g">Engedélyezett</span>'}</td>
      <td class="r"><button class="btn sm" data-a="uwLocSet" data-id="${x.id}" data-v="${x.crimeDisabled?0:1}">${x.crimeDisabled?'Engedélyezés':'Letiltás'}</button></td></tr>`))}</div>`; }
  if(t==='bort'){ const p=d.uw_pl; b=!p?loading():`<div class="grid g4 mt">${stat('lock','Fogvatartott',p.inmates.in_custody,`feltételesen: ${p.inmates.on_parole} · átl. magaviselet: ${p.inmates.avg_conduct}`)+stat('wrench','Börtönmunka (7 nap)',`${p.work.minutes_7d} p`,`beszámítva: ${p.work.credit_7d} p`)
      +stat('cash','Bér / bolt (7 nap)',money(N(p.money.wages_7d)),`bolti forgalom: ${money(N(p.money.commissary_7d))}`)+stat('users','Visszailleszkedés',`${p.reintegration.active} folyamatban`,`${p.reintegration.completed} sikeres · ${p.reintegration.failed} sikertelen`)}</div>
    <div class="grid g2 mt"><div class="panel"><div class="ph">${I('wrench','gi')} Munkakörök</div>${tbl3(['Munkakör','>Beszámítás','>Bér / óra','>Min. magav.','Aktív',''],p.catalogs.jobs.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td class="r">+${x.credit_bonus_pct}%</td><td class="r">${money(N(x.wage_per_hour))}</td><td class="r">${x.min_conduct}</td><td>${x.active?'Igen':'Nem'}</td><td class="r"><button class="btn sm" data-a="plOwnEd" data-g="jobs" data-k="${x.code}">Szerk.</button></td></tr>`))}</div>
      <div class="panel"><div class="ph">${I('shield','gi')} Programok</div>${tbl3(['Program','>Foglalkozás','>Jóváírás','Aktív',''],p.catalogs.programs.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td class="r">${x.sessions_required}</td><td class="r">${x.credit_minutes} p</td><td>${x.active?'Igen':'Nem'}</td><td class="r"><button class="btn sm" data-a="plOwnEd" data-g="programs" data-k="${x.code}">Szerk.</button></td></tr>`))}</div></div>
    <div class="grid g2 mt"><div class="panel"><div class="ph">${I('cart','gi')} Börtönbolt</div>${tbl3(['Áru','>Ár','>Napi keret','Aktív',''],p.catalogs.shop.map(x=>`<tr><td>${esc(x.item_code)}</td><td class="r">${money(N(x.price))}</td><td class="r">${x.daily_limit}</td><td>${x.active?'Igen':'Nem'}</td><td class="r"><button class="btn sm" data-a="plOwnEd" data-g="shop" data-k="${x.item_code}">Szerk.</button></td></tr>`))}</div>
      <div class="panel"><div class="ph">${I('clock','gi')} Napirend</div>${tbl3(['Sáv','Blokk','Tevékenységek'],p.catalogs.routine.map(x=>`<tr><td class="nw">${x.start_hour}–${x.end_hour}</td><td>${esc(x.name)}</td><td><small>${x.activities.join(', ')}</small></td></tr>`))}
      <div class="pb"><button class="btn" data-a="plOwnTick">${I('refresh')}Börtönütem most</button></div></div></div>
    <div class="hint" style="margin:12px 0">A beszámítás (munka %, jó magaviselet %, min. magaviselet), a napi keretek, a fegyelmi felső határ, a mentesítési és visszailleszkedési idő a Gazdasági szabályozás „Börtön” beállításaiban.</div>`; }
  return top+b;
}
A.uwModSet = el => form3(`${el.dataset.v==='ACTIVE'?'Bekapcsolás':'Kikapcsolás'}: ${el.dataset.k}`, reason3, 'Mentés', async f=>{ await P3(`/owner/life/modules/${el.dataset.k}/status`,{status:el.dataset.v,reason:f.reason}); await uwRe(); return 'Mentve (naplózva).'; }, 'layers');
A.uwRunRes = el => form3(`Akció lezárása: ${el.dataset.id}`, fS('a','Mód',[['ABORT_REFUND','Megszakítás, a felhasznált felszerelés visszaadásával'],['ABORT','Megszakítás visszaadás nélkül']],'ABORT_REFUND')+reason3, 'Lezárás', async f=>{ await P3(`/uw/owner/runs/${el.dataset.id}/resolve`,{action:f.a,reason:f.reason}); await uwRe(); return 'Lezárva (naplózva).'; }, 'target');
A.uwLocSet = el => form3(el.dataset.v==='1'?'Bűnözés letiltása a helyszínen':'Bűnözés engedélyezése', reason3, 'Mentés', async f=>{ await PATCH7(`/uw/owner/locations/${el.dataset.id}`,{crimeDisabled:el.dataset.v==='1',reason:f.reason}); await uwRe(); return 'Mentve (naplózva).'; }, 'pin');
A.uwSnap = () => P3('/uw/owner/economy/snapshot',{}).then(()=>uwRe()).catch(ERR7);
A.uwAbuse = () => form3('Pénzügyi visszaélés-jelentés', reason3, 'Lekérés', async f=>{ const r=await P3('/uw/owner/economy/abuse',{reason:f.reason});
  setTimeout(()=>modal('Visszaélés-jelentés', `<div style="max-height:520px;overflow:auto">${tbl3(['Kerethez ért karakter','>Összeg'],(r.capHits||[]).map(x=>`<tr><td>${esc(x.public_id)} · ${esc(x.day)}</td><td class="r">${money(N(x.amount||0))}</td></tr>`))}
    ${tbl3(['Ismétlődő akció','>Darab'],(r.repeatedRuns||[]).map(x=>`<tr><td>${esc(x.public_id)} – ${esc(x.def_code)}</td><td class="r">${x.n}</td></tr>`))}${tbl3(['Egy felhasználó több karaktere egy csoportban','>Karakter'],(r.sameUserInGroup||[]).map(x=>`<tr><td>${esc(x.grp)} · ${esc(x.username)}</td><td class="r">${x.characters}</td></tr>`))}
    ${tbl3(['Tisztázatlan pénz körforgása','>Összeg'],(r.dirtyMoneyChurn||[]).map(x=>`<tr><td>${esc(x.public_id)} (${x.moves} mozgás)</td><td class="r">${money(N(x.volume))}</td></tr>`))}</div>`, [{t:'Bezárás',fn:()=>true}], {wide:true, icon:'alert'}), 50); return ''; }, 'alert');
A.plOwnEd = el => { const g=el.dataset.g, k=el.dataset.k, p=ADM.data.uw_pl.catalogs, x=(p[g]||[]).find(y=>(y.code||y.item_code)===k);
  const F={ jobs:fI('credit_bonus_pct','Beszámítási bónusz (%)',x.credit_bonus_pct)+fI('wage_per_hour','Bér / óra (NFt)',x.wage_per_hour)+fI('min_conduct','Min. magaviselet',x.min_conduct),
    programs:fI('sessions_required','Foglalkozások száma',x.sessions_required)+fI('credit_minutes','Jóváírás (perc)',x.credit_minutes), shop:fI('price','Ár (NFt)',x.price)+fI('daily_limit','Napi keret (db)',x.daily_limit) }[g];
  form3(`Szerkesztés: ${k}`, yn7(x.active)+F+reason3, 'Mentés', async f=>{ const body={active:f.active==='1',reason:f.reason}; for(const [n,v] of Object.entries(f)) if(!['active','reason'].includes(n)) body[n]=parseInt(v,10);
    await api(`/prison-life/owner/${g}/${k}`,{method:'PATCH',body}); await uwRe(); return 'Mentve (naplózva).'; }, 'edit'); };
A.plOwnTick = () => P3('/prison-life/owner/tick',{}).then(r=>{ toast('Börtönütem lefutott.'); uwRe(); }).catch(ERR7);
const uwRe = async () => { ADM.loadedFor=0; await admLoad(); };
const yn7 = v => fS('active','Aktív',[['1','Igen'],['0','Nem']],v?'1':'0');
const PATCH7 = (p,b) => api(p,{method:'PATCH',body:b});
A.uwDefEd = el => { const x=ADM.data.uw_cat.defs.find(d=>d.code===el.dataset.k);
  form3(`Szerkesztés: ${x.name}`, yn7(x.active)+fI('cd','Karakterenkénti várakozás (perc)',Math.round(x.cooldown_s/60),'inputmode="numeric"')+fI('lcd','Helyszíni várakozás (perc)',Math.round(x.location_cooldown_s/60),'inputmode="numeric"')+fI('cap','Napi helyszíni keret',x.daily_location_cap,'inputmode="numeric"')
    +fI('min','Jutalom min. (NFt)',x.reward.cashMin||0,'inputmode="numeric"')+fI('max','Jutalom max. (NFt)',x.reward.cashMax||0,'inputmode="numeric"')+fI('pc','Rendőrségi riasztás esélye (%)',x.police_alert.chance,'inputmode="numeric"')+reason3, 'Mentés', async f=>{
    await PATCH7(`/uw/owner/defs/${x.code}`,{active:f.active==='1',cooldownS:parseInt(f.cd,10)*60,locationCooldownS:parseInt(f.lcd,10)*60,dailyLocationCap:parseInt(f.cap,10),reward:{cashMin:parseAmt(f.min)||0,cashMax:parseAmt(f.max)||0},policeAlert:{chance:parseInt(f.pc,10),delayS:x.police_alert.delayS,priority:x.police_alert.priority},reason:f.reason}); await uwRe(); return 'Mentve (naplózva).'; }, 'edit'); };
A.uwMktEd = el => { const x=ADM.data.uw_cat.market.find(d=>d.item_code===el.dataset.k);
  form3(`Szerkesztés: ${x.name}`, yn7(x.active)+fI('bp','Alapár',x.base_price,'inputmode="numeric"')+fI('mn','Minimum ár',x.min_price,'inputmode="numeric"')+fI('mx','Maximum ár',x.max_price,'inputmode="numeric"')+fI('st','Készlet',x.stock,'inputmode="numeric"')+fI('ms','Max. készlet',x.max_stock,'inputmode="numeric"')
    +fI('rs','Napi pótlás',x.restock_per_day,'inputmode="numeric"')+fI('rep','Min. ismertség',x.min_rep,'inputmode="numeric"')+fI('bb','Visszavásárlás (%)',x.buyback_pct,'inputmode="numeric"')+fI('rk','Kockázati esemény (%)',x.risk_pct,'inputmode="numeric"')+reason3, 'Mentés', async f=>{
    const i=v=>parseInt(v,10); await PATCH7(`/uw/owner/market/${x.item_code}`,{active:f.active==='1',basePrice:i(f.bp),minPrice:i(f.mn),maxPrice:i(f.mx),stock:i(f.st),maxStock:i(f.ms),restockPerDay:i(f.rs),minRep:i(f.rep),buybackPct:i(f.bb),riskPct:i(f.rk),reason:f.reason}); await uwRe(); return 'Mentve (naplózva).'; }, 'edit'); };
A.uwRcEd = el => { const x=ADM.data.uw_cat.recipes.find(d=>d.code===el.dataset.k);
  form3(`Szerkesztés: ${x.name}`, yn7(x.active)+fI('c','Ciklusidő (perc)',Math.round(x.cycle_s/60),'inputmode="numeric"')+fI('q','Kimenet (db)',x.output_qty,'inputmode="numeric"')+fI('l','Min. csoportszint',x.min_group_level,'inputmode="numeric"')+reason3, 'Mentés', async f=>{
    await PATCH7(`/uw/owner/recipes/${x.code}`,{active:f.active==='1',cycleS:parseInt(f.c,10)*60,outputQty:parseInt(f.q,10),minGroupLevel:parseInt(f.l,10),reason:f.reason}); await uwRe(); return 'Mentve.'; }, 'edit'); };
A.uwCtEd = el => { const x=ADM.data.uw_cat.contacts.find(d=>d.code===el.dataset.k);
  form3(`Szerkesztés: ${x.name}`, yn7(x.active)+fI('c','Kapcsolatfelvételi díj (NFt)',x.unlock_cost,'inputmode="numeric"')+fI('l','Min. csoportszint',x.min_group_level,'inputmode="numeric"')+reason3, 'Mentés', async f=>{
    await PATCH7(`/uw/owner/contacts/${x.code}`,{active:f.active==='1',unlockCost:String(parseAmt(f.c)||0),minGroupLevel:parseInt(f.l,10),reason:f.reason}); await uwRe(); return 'Mentve.'; }, 'edit'); };
A.uwTick = () => P3('/uw/owner/tick',{}).then(r=>toast('Alvilági ütem lefutott: '+esc(JSON.stringify(r).slice(0,160)))).catch(ERR7);
A.uwOwn = el => { const k=el.dataset.k;
  form3({groups:'Csoportok – bizalmas lista',terr:'Területek',eco:'Illegális pénzforgalom',ev:'Bizonyíték-audit',runs:'Akció-audit'}[k], reason3+'<div class="hint">A betekintés indoklással az audit-naplóba kerül.</div>', 'Megnyitás', async f=>{
    const R=f.reason; let html='';
    if(k==='groups'){ const r=await P3('/uw/owner/groups/list',{reason:R}); html=tbl3(['Csoport','Típus','Állapot','>Tagok','>Kassza','>Tisztázatlan',''],r.items.map(g=>`<tr><td><b>${esc(g.name)}</b> [${esc(g.tag)}]<br><small>${g.public_id}</small></td><td>${g.kind==='ORG'?'Szervezet':'Banda'}</td><td>${esc(g.status)}</td><td class="r">${g.members}</td><td class="r">${money(N(g.fund))}</td><td class="r">${money(N(g.dirty))}</td>
      <td class="r">${g.status!=='DISSOLVED'?`<button class="btn sm ${g.status==='SUSPENDED'?'':'red'}" data-a="uwSusp" data-id="${g.public_id}" data-v="${g.status==='SUSPENDED'?0:1}">${g.status==='SUSPENDED'?'Visszaállítás':'Felfüggesztés'}</button>`:''}</td></tr>`)); }
    if(k==='terr'){ const r=await P3('/uw/owner/territories/list',{reason:R}); html=tbl3(['Terület','Típus','>Jutalom','Irányító','Befolyás',''],r.items.map(x=>`<tr><td><b>${esc(x.name)}</b><br><small>${x.public_id}</small></td><td>${esc(x.kind)}</td><td class="r">${money(N(x.reward))}</td><td>${esc(x.controller||'—')}</td><td><small>${(x.influence||[]).map(i=>`${esc(i.group)}: ${i.points}`).join(', ')}</small></td><td class="r"><button class="btn sm" data-a="uwTerrEd" data-id="${x.public_id}" data-k="${x.kind}" data-r="${x.reward}">Szerk.</button></td></tr>`)); }
    if(k==='eco'){ const r=await P3('/uw/owner/economy/audit',{reason:R}); html=`<div class="row">${I('cash')}Tisztázatlan pénz összesen<b>${money(N(r.dirtyMoneyInCirculation))}</b></div>`+tbl3(['Jogcím (30 nap)','>Tételek','>Forgalom'],r.byType.map(x=>`<tr><td>${esc(TYPE_HU[x.type]||x.type)}</td><td class="r">${x.n}</td><td class="r">${money(N(x.volume))}</td></tr>`))+tbl3(['Időpont','Jogcím','Leírás'],r.recent.slice(0,40).map(x=>`<tr><td class="nw">${dt(x.created_at)}</td><td>${esc(x.type)}</td><td><small>${esc(x.reason)}</small></td></tr>`)); }
    if(k==='ev'){ const r=await P3('/uw/owner/evidence/audit',{reason:R}); html=tbl3(['Nyom','Forrás','Típus','Állapot','>Minőség','Akció','Helyszín','>Tények','>Napló'],r.items.map(x=>`<tr><td>${x.public_id}</td><td>${esc(x.source)}</td><td>${esc(x.kind)}</td><td>${esc(x.status)}</td><td class="r">${x.quality}</td><td><small>${esc(x.run||'')}</small></td><td><small>${esc(x.location||'')}</small></td><td class="r">${x.facts}</td><td class="r">${x.log_entries}</td></tr>`)); }
    if(k==='runs'){ const r=await P3('/uw/owner/runs/audit',{reason:R}); html=tbl3(['Akció','Típus','Állapot','Vezető','Csoport','Helyszín','Kezdve'],r.items.map(x=>`<tr><td>${x.public_id}</td><td>${esc(x.def_code)}</td><td>${tg(RST7[x.state]||[x.state,''])}</td><td><small>${esc(x.leader)}</small></td><td><small>${esc(x.grp||'')}</small></td><td><small>${esc(x.location||'')}</small></td><td class="nw">${dt(x.created_at)}</td></tr>`)); }
    setTimeout(()=>modal({groups:'Csoportok',terr:'Területek',eco:'Illegális pénzforgalom',ev:'Bizonyíték-audit',runs:'Akció-audit'}[k], `<div style="max-height:520px;overflow:auto">${html}</div>`, [{t:'Bezárás',fn:()=>true}], {wide:true, icon:'shieldc'}), 50); return ''; }, 'shieldc'); };
A.uwSusp = el => { closeModal(); form3(el.dataset.v==='1'?'Csoport felfüggesztése':'Felfüggesztés feloldása', reason3, 'Mentés', async f=>{ await P3(`/uw/owner/groups/${el.dataset.id}/suspend`,{suspend:el.dataset.v==='1',reason:f.reason}); await uwRe(); return 'Mentve (naplózva).'; }, 'alert'); };
A.uwTerrEd = el => { closeModal(); form3('Terület beállítása', fS('k','Típus',[['NORMAL','Normál (befolyásszerzés, jutalom)'],['NEUTRAL','Semleges (nincs befolyás)'],['PROTECTED','Védett RP-zóna (bűnözés tiltott)']],el.dataset.k)+fI('r','Jutalom / ciklus (NFt)',el.dataset.r,'inputmode="numeric"')+reason3, 'Mentés', async f=>{
  await PATCH7(`/uw/owner/territories/${el.dataset.id}`,{kind:f.k,rewardPerCycle:String(parseAmt(f.r)||0),reason:f.reason}); await uwRe(); return 'Mentve (naplózva).'; }, 'map'); };

/* valós idejű: bizalmas értesítések → frissítés */
{ const _ws=cxOnWs; cxOnWs = m => { if(m && m.t==='notification' && /^(CRIME_|VEHICLE_)/.test((m.notification||{}).kind||'')){ UW.d.grp=undefined; UW.d.veh=undefined; } return _ws(m); }; }

/* navigáció: az alvilági oldalra lépéskor friss adat (más karakter / más játékos változtatásai) */
window.addEventListener('hashchange', () => { if(['alvilag','nyomok'].includes(cur())){ UW.d={}; render(); } });
