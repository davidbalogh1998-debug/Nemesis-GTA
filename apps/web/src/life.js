/* =========================================================
   CORE 6.0 – NEMESIS LIFE webes felület + CORE 5.1 UI-kiegészítések
   A meglévő prémium dizájn elemeit használja (hero, panel, stat, tbl3, tabs, bar, form3).
   Minden adat a valódi API-ból jön; demó módban (LIVE kikapcsolva) ezek az oldalak nem jelennek meg.
   ========================================================= */
const L6 = { cid:null, d:{}, ld:{}, tab:{ elet:'allapot', otthon:0, tel:'uzenetek', life:'att' }, thread:null, timers:{} };
const L6LOAD = {
  v:   async()=>{ L6.d.v=await api(`/life/vitals?${cidQ()}`); },
  food:async()=>{ L6.d.food=await api(`/life/food?${cidQ()}`); },
  sk:  async()=>{ L6.d.sk=await api(`/life/skills?${cidQ()}`); },
  shop:async()=>{ L6.d.shop=(await api(`/life/shop?${cidQ()}`)).items; },
  edu: async()=>{ L6.d.edu=await api(`/life/education?${cidQ()}`); },
  home:async()=>{ L6.d.home=await api(`/life/housing?${cidQ()}`); },
  cl:  async()=>{ L6.d.cl=await api(`/life/clothing?${cidQ()}`); },
  rel: async()=>{ L6.d.rel=await api(`/life/relationships?${cidQ()}`); },
  rep: async()=>{ L6.d.rep=await api(`/life/reputation?${cidQ()}`); },
  ph:  async()=>{ L6.d.ph=await api(`/life/phone?${cidQ()}`); },
  th:  async()=>{ L6.d.th=await api(`/life/phone/threads?${cidQ()}`); },
  ct:  async()=>{ L6.d.ct=(await api(`/life/phone/contacts?${cidQ()}`)).items||[]; },
  calls:async()=>{ L6.d.calls=(await api(`/life/phone/calls?${cidQ()}`)).items||[]; },
  ixd: async()=>{ L6.d.ixd=(await api(`/life/interactions/defs?${cidQ()}`)).items; },
  ix:  async()=>{ L6.d.ix=(await api(`/life/interactions?${cidQ()}`)).items; },
};
function need6(...ks){
  const c=LIVE.char&&LIVE.char.id; if(L6.cid!==c){ L6.d={}; L6.cid=c; L6.thread=null; }
  const miss=ks.filter(k=>L6.d[k]==null), tag=miss.join();
  if(miss.length && !L6.ld[tag]){ L6.ld[tag]=1; (async()=>{ for(const k of miss) await L6LOAD[k](); })().catch(e=>toast(errOf(e),'bad')).finally(()=>{ delete L6.ld[tag]; render(); }); }
  return !miss.length;
}
async function re6(...ks){ for(const k of ks) L6.d[k]=null; try{ for(const k of ks) await L6LOAD[k](); }catch(e){ toast(errOf(e),'bad'); } if(!$('#ov.open')) render(); }
const bar6 = (v, cls='') => `<div class="bar ${cls}" style="margin-top:6px"><i style="width:${Math.max(0,Math.min(100,v))}%"></i></div>`;
const tabs6 = (k, list) => `<div class="tabs">${list.map(([id,n,ic])=>`<button style="display:inline-flex;align-items:center;gap:6px" class="${String(L6.tab[k])===String(id)?'on':''}" data-a="l6Tab" data-g="${k}" data-k="${id}">${ic?I(ic):''}${n}</button>`).join('')}</div>`;
A.l6Tab = el => { L6.tab[el.dataset.g]=el.dataset.k; if(el.dataset.g==='life'){ ADM.loadedFor=0; render(); return admLoad(); } render(); };
const ERR6 = e => toast(errOf(e),'bad');
const NOPHYS = `<div class="hint" style="margin:0 16px 14px">A játékbeli fizikai ellenőrzés (távolság, animáció, ütközés) még nincs bekötve – a szerver csak a szabályokat, az időtartamot és a jogosultságot ellenőrzi.</div>`;

/* ---------------- NAVIGÁCIÓ ---------------- */
{ const _nav=cxNav; cxNav = nav => { const out=_nav(nav); if(!LIVE.char) return out;
  const i=out.findIndex(n=>n[0]==='karakter');
  out.splice(i<0?1:i+1,0,['elet','Életvitel','heart'],['egeszseg','Egészségem','med'],['kepessegek','Képességek','star'],['oktatas','Oktatás és vizsga','file'],['otthon','Otthonom','home'],['ruhatar','Ruhatár','gem'],['kapcsolatok','IC kapcsolatok','users'],['hirnev','Hírnév','flag'],['telefon','Telefon','phone']);
  return out; }; }

/* ---------------- ÉLETVITEL: állapot, étel, ital, tevékenységek ---------------- */
const VIT = [['health','Életerő','heart','gr'],['hunger','Jóllakottság','food',''],['thirst','Hidratáltság','fuel','bl'],['energy','Energia','trend',''],['fatigue','Fáradtság','clock','rd'],['hygiene','Higiénia','check','bl'],['stress','Stressz','alert','rd'],['stamina','Állóképesség','route','gr']];
const LS_HU = { ALIVE:['Életben','g'], DOWNED:['Eszméletlen – mentőre vár','r'], HOSPITALIZED:['Kórházban','o'], DECEASED:['Elhunyt','r'] };
function vitPanel(v){
  const x=v.vitals, e=v.effects;
  return `<div class="panel"><div class="ph">${I('heart','gi')} Életállapot <span class="sub" style="margin-left:auto">${tg(LS_HU[v.lifeState]||[v.lifeState,''])} ${v.online?'<span class="tag g">Játékban</span>':'<span class="tag">Kijelentkezve – védett</span>'}</span></div><div class="pb">
    <div class="grid g4">${VIT.map(([k,n,ic,c])=>`<div><small style="color:var(--muted);display:flex;gap:6px;align-items:center">${I(ic)}${n}</small><b style="font-size:20px">${Math.round(x[k])}</b>${bar6(x[k],c)}</div>`).join('')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
      <span class="tag">${I('heart')}Testhő: ${x.bodyTemp.toFixed(1)} °C</span>
      <span class="tag ${x.bac>0?'o':''}">${I('alert')}Véralkohol: ${x.bac.toFixed(2)} ‰</span>
      ${['canWork','canSprint','canDrive'].map(k=>`<span class="tag ${e[k]?'g':'r'}">${{canWork:'Munkaképes',canSprint:'Sprintelhet',canDrive:'Vezethet'}[k]}${e[k]?'':' – nem'}</span>`).join('')}
      <span class="tag">Munkahatékonyság: ${e.workEfficiencyPct}%</span><span class="tag">Képességfejlődés: ${e.skillGainPct}%</span></div>
    ${e.warnings&&e.warnings.length?`<div class="notice-f" style="margin-top:12px">${I('alert')} ${e.warnings.map(esc).join(' · ')}</div>`:''}
    <div class="hint">Kijelentkezve a karakter állapota nem romlik (offline védelem${v.offlineProtection?' bekapcsolva':' KIKAPCSOLVA'}). A szükségletek önmagukban nem okoznak halált.</div></div></div>`;
}
PAGES_LIVE.elet = () => {
  if(!need6('v','food','shop','ixd','ix','home')) return hero('Életvitel','Betöltés…')+loading();
  const t=L6.tab.elet, v=L6.d.v, f=L6.d.food;
  const head = hero('Életvitel','Éhség, szomjúság, pihenés és mindennapi tevékenységek – valódi, szerveroldali állapottal.',
    `<button class="btn gold" data-a="l6Tab" data-g="elet" data-k="bolt">${I('cart')}Élelmiszerbolt</button><button class="btn" data-a="l6Refresh">${I('refresh')}Frissítés</button>`)
    + tabs6('elet',[['allapot','Állapot','heart'],['etel','Étel és ital','food'],['fozes','Főzés','wrench'],['tev','Tevékenységek','clock'],['bolt','Bolt','cart']]);
  let body='';
  if(t==='allapot') body = vitPanel(v) + activeRuns();
  if(t==='etel') body = `<div class="panel"><div class="ph">${I('food','gi')} Ennivaló és innivaló nálam</div>${tbl3(['Tétel','Típus','Db','>Tápérték','Frissesség',''],f.items.map(i=>{
      const fr=i.freshness; const sp=fr&&fr.spoiled; const n=i.nutrition;
      return `<tr><td><b>${esc(i.name)}</b></td><td>${esc({FOOD:'Étel',DRINK:'Ital',ALCOHOL:'Alkohol',INGREDIENT:'Alapanyag',MEDICINE:'Gyógyszer'}[i.kind]||i.kind)}</td><td>${i.quantity}</td>
        <td class="r nw">${n.hunger?`+${n.hunger} jóllakottság `:''}${n.thirst?`+${n.thirst} víz `:''}${n.alcoholG?`${n.alcoholG} g alkohol`:''}</td>
        <td>${fr?(sp?'<span class="tag r">Megromlott</span>':`<span class="tag ${fr.pct<30?'o':'g'}">${Math.round(fr.pct)}%${fr.inFridge?' · hűtőben':''}</span>`):'—'}</td>
        <td class="r">${i.edible?`<button class="btn sm gold" data-a="l6Eat" data-id="${i.id}">${I(i.kind==='DRINK'||i.kind==='ALCOHOL'?'fuel':'food')}${i.kind==='DRINK'||i.kind==='ALCOHOL'?'Megiszom':'Megeszem'}</button>`:'<span class="hint" style="margin:0">nyersen nem fogyasztható</span>'}</td></tr>`; }),'Nincs nálad étel vagy ital. Vásárolj a Bolt fülön.')}
      <div class="hint" style="margin:0 16px 14px">A fogyasztás egyszeri és idempotens: egy kattintás egy darabot von le, akkor is, ha a kérés többször érkezik be.</div></div>`;
  if(t==='fozes'){ const homes=(L6.d.home.homes||[]).filter(h=>h.furniture.some(x=>x.function==='KITCHEN'));
    body = `<div class="grid g2">${f.recipes.map(r=>`<div class="panel"><div class="ph">${I('wrench','gi')} ${esc(r.name)}</div><div class="pb">
      <div class="row">${I('food')}Eredmény<b>${r.outputQty} × ${esc(r.output)}</b></div>
      <div class="row">${I('box')}Hozzávalók<b>${r.inputs.map(x=>`${x.qty} × ${esc(x.name||x.item)}`).join(', ')}</b></div>
      ${r.skill?`<div class="row">${I('star')}Képesség<b>${esc(r.skill)}${r.minLevel?` (min. ${r.minLevel}. szint)`:''}</b></div>`:''}
      ${homes.length?`<button class="btn gold blk" style="margin-top:10px" data-a="l6Cook" data-k="${r.code}">${I('wrench')}Főzés indítása</button>`:'<div class="hint">Főzéshez konyhapult kell egy olyan lakásban, ahová hozzáférésed van (Otthonom → Bútorbolt).</div>'}</div></div>`).join('')}</div>`; }
  if(t==='tev') body = activeRuns() + `<div class="panel mt"><div class="ph">${I('clock','gi')} Elérhető tevékenységek</div>${tbl3(['Tevékenység','Modul','>Időtartam','>Várakozás','Feltétel',''],L6.d.ixd.map(d=>`<tr><td><b>${esc(d.name)}</b></td><td><small>${esc(d.module)}</small></td><td class="r">${Math.round(d.durationMs/1000)} mp</td><td class="r">${d.cooldownS?Math.round(d.cooldownS/60)+' perc':'—'}</td><td>${d.requiredItem?`tárgy: ${esc(d.requiredItem)}`:''}${d.requiredPerm?` jog: ${esc(d.requiredPerm)}`:''}</td>
      <td class="r">${d.available?`<button class="btn sm" data-a="l6Ix" data-k="${d.code}">${I('right')}Indítás</button>`:'<span class="tag">Modul kikapcsolva</span>'}</td></tr>`))}${NOPHYS}</div>`;
  if(t==='bolt'){ const food=L6.d.shop.filter(s=>['Élelmiszer','Ital','Alapanyag','Gyógyszer','Egészségügy'].includes(s.category)||s.edible!=null);
    body = `<div class="panel"><div class="ph">${I('cart','gi')} Állami / NPC élelmiszerbolt</div>${tbl3(['Termék','Kategória','>Ár','Hatás',''],food.map(s=>`<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.category)}</td><td class="r nw">${money(N(s.price))}</td>
      <td><small>${s.nutrition?[s.nutrition.hunger?`+${s.nutrition.hunger} jóllakottság`:'',s.nutrition.thirst?`+${s.nutrition.thirst} víz`:'',s.nutrition.alcoholG?`${s.nutrition.alcoholG} g alkohol`:''].filter(Boolean).join(', '):''}</small></td>
      <td class="r"><button class="btn sm gold" data-a="l6Buy" data-k="${s.code}" data-n="${esc(s.name)}" data-p="${s.price}">${I('cart')}Vásárlás</button></td></tr>`))}
      <div class="hint" style="margin:0 16px 14px">Játékosok által üzemeltetett éttermek, gyorséttermek és üzletek kínálata az Üzletek oldalon érhető el. Minden vásárlás a NFt főkönyvön keresztül, kettős könyveléssel történik.</div></div>`; }
  return head + body;
};
function activeRuns(){
  const runs=(L6.d.ix||[]).filter(r=>r.status==='STARTED');
  if(!runs.length) return '';
  return `<div class="panel mt"><div class="ph">${I('clock','gi')} Folyamatban lévő tevékenység</div><div class="pb">${runs.map(r=>{ const left=Math.max(0,new Date(r.completesAt)-Date.now());
    return `<div class="row">${I('clock')}${esc(r.code)}<b>${left>0?`még ${Math.ceil(left/1000)} mp`:'befejezhető'}</b></div>
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn sm gold" data-a="l6IxDone" data-id="${r.id}" ${left>0?'disabled':''}>${I('check')}Befejezés</button><button class="btn sm" data-a="l6IxCancel" data-id="${r.id}">${I('x')}Megszakítás</button></div>`; }).join('')}</div></div>`;
}
AFTER.elet_live = () => { const runs=(L6.d.ix||[]).filter(r=>r.status==='STARTED'); clearTimeout(L6.timers.ix);
  if(runs.length) L6.timers.ix=setTimeout(()=>{ if(['elet','telefon'].includes(cur())&&!$('#ov.open')) render(); },1000); };
A.l6Refresh = () => re6('v','food','ix','home');
A.l6Buy = el => form3(`Vásárlás: ${el.dataset.n}`, fI('q','Mennyiség','1','inputmode="numeric"')+payIn()+`<div class="hint">Egységár: ${money(N(el.dataset.p))}</div>`, 'Megveszem', async f=>{
  const q=parseInt(f.q,10); if(!(q>0)) throw new Error('Adj meg mennyiséget.');
  await P3('/inventory/shop',{characterId:LIVE.char.id,itemCode:el.dataset.k,quantity:q,payFrom:f.pf,idempotencyKey:newKey()}); await loadEco(); re6('food','v'); return 'Megvásárolva – a tárgy a karakterednél van.'; }, 'cart');
function eat6(id, force){ const key=newKey();
  return P3('/life/food/consume',{characterId:LIVE.char.id,instanceId:id,idempotencyKey:key,...(force?{force:true}:{})}).then(r=>{ const d=r.effects&&r.effects.delta||{};
    toast(`Elfogyasztva.${d.hunger?` Jóllakottság +${Math.round(d.hunger)}`:''}${d.thirst?` · víz +${Math.round(d.thirst)}`:''}${r.spoiled?' – romlott volt, rosszul lettél.':''}`, r.spoiled?'bad':'ok'); re6('food','v'); })
  .catch(e=>{ if(e.code==='SPOILED'||/SPOILED|romlott|lejárt/i.test(errOf(e))) confirmBox('Megromlott étel', 'Ez az étel már megromlott. Ha mégis megeszed, ételmérgezést kaphatsz. Biztosan elfogyasztod?', ()=>{ eat6(id,true); return true; }, 'red', 'Mégis megeszem'); else ERR6(e); }); }
A.l6Eat = el => eat6(el.dataset.id);
async function ix6(code, target={}){
  try{ const r=await P3('/life/interactions/start',{characterId:LIVE.char.id,code,target,idempotencyKey:newKey()});
    toast(`Elindítva: ${code} – ${Math.ceil((new Date(r.completesAt)-Date.now())/1000)} mp`); await re6('ix');
    const wait=Math.max(0,new Date(r.completesAt)-Date.now())+400;
    setTimeout(()=>done6(r.id), wait);
  }catch(e){ ERR6(e); } }
async function done6(id){ try{ const r=await P3(`/life/interactions/${id}/complete`,{characterId:LIVE.char.id});
  if(r.status==='COMPLETED'){ const xp=r.result&&r.result.xp; toast(`Kész.${xp?' Tapasztalat: '+Object.entries(xp).map(([k,v])=>`${k} +${v}`).join(', '):''}`); } else toast(`A tevékenység nem sikerült: ${r.error||r.status}`,'bad');
  }catch(e){ if(!/TOO_EARLY/.test(e.code||'')) ERR6(e); } re6('ix','v','food','sk'); }
const IX_TARGET = { FOZES:'recipe', ALVAS:'prop', ZUHANYZAS:'prop', AJTO_NYITAS:'prop', ELSOSEGELY_NYUJTAS:'patient', TELEFON_TOLTES:'phone', JARMU_HASZNALAT:'plate' };
A.l6Ix = el => { const k=el.dataset.k, need=IX_TARGET[k];
  if(!need) return ix6(k);
  const homes=(L6.d.home&&L6.d.home.homes)||[];
  if(need==='prop') return form3('Helyszín kiválasztása', fS('p','Ingatlan',homes.map(h=>[h.id,`${h.name} (${h.id})`]),homes[0]&&homes[0].id), 'Indítás', async f=>{ await ix6(k,{propertyId:f.p}); }, 'home');
  if(need==='patient') return form3('Elsősegély', charIn('p','Sérült karakter azonosítója'), 'Indítás', async f=>{ await ix6(k,{patient:f.p.trim().toUpperCase()}); }, 'med');
  if(need==='plate') return form3('Jármű használata', fI('p','Rendszám',''), 'Indítás', async f=>{ await ix6(k,{plate:f.p.trim().toUpperCase()}); }, 'car');
  if(need==='phone'){ const ph=(L6.d.ph&&L6.d.ph.phones)||[]; return form3('Telefon töltése', fS('p','Telefon',ph.map(p=>[p.id,`${p.model} · ${p.battery}%`]),ph[0]&&ph[0].id), 'Indítás', async f=>{ await ix6(k,{phoneId:f.p}); }, 'phone'); }
  if(need==='recipe') return A.l6Cook({dataset:{k:''}});
};
A.l6Cook = el => { const homes=((L6.d.home&&L6.d.home.homes)||[]).filter(h=>h.furniture.some(x=>x.function==='KITCHEN')), rc=(L6.d.food&&L6.d.food.recipes)||[];
  form3('Főzés', fS('r','Recept',rc.map(r=>[r.code,r.name]),el.dataset.k||(rc[0]&&rc[0].code))+fS('p','Konyha (ingatlan)',homes.map(h=>[h.id,`${h.name} (${h.id})`]),homes[0]&&homes[0].id), 'Főzés indítása', async f=>{ await ix6('FOZES',{recipe:f.r,propertyId:f.p}); }, 'wrench'); };
A.l6IxDone = el => done6(el.dataset.id);
A.l6IxCancel = el => P3(`/life/interactions/${el.dataset.id}/cancel`,{characterId:LIVE.char.id}).then(()=>{ toast('Megszakítva.'); re6('ix'); }).catch(ERR6);

/* ---------------- EGÉSZSÉG 2.0 ---------------- */
const INJ_HU = { WOUND:'Sebesülés', FRACTURE:'Csonttörés', BLEEDING:'Vérzés', BURN:'Égési sérülés', POISONING:'Mérgezés', CONCUSSION:'Agyrázkódás', BRUISE:'Zúzódás' };
const INJ_ST = { ACTIVE:['Ellátatlan','r'], TREATED:['Ellátva – gyógyul','o'], HEALED:['Gyógyult','g'] };
PAGES_LIVE.egeszseg = () => {
  if(!need6('v')) return hero('Egészségem','Betöltés…')+loading();
  const v=L6.d.v, ems=typeof gp==='function'&&gp('ems.treat');
  return hero('Egészségem','Sérülések, orvosi ellátás, munkaképtelenség és rehabilitáció.',
    `<button class="btn red" data-a="g112">${I('alert')}112 – Mentőhívás</button>${ems?`<button class="btn gold" data-a="l6Treat">${I('med')}Beteg ellátása (mentős)</button>`:''}`)
  + `<div class="grid g4">${stat('heart','Életerő',Math.round(v.vitals.health),tg(LS_HU[v.lifeState]||[v.lifeState,'']))+stat('alert','Aktív sérülés',v.injuries.filter(i=>i.status!=='HEALED').length,v.injuries.some(i=>i.bleeding&&i.status==='ACTIVE')?'<span style="color:var(--red)">vérzik</span>':'')
     +stat('brief','Munkaképesség',v.incapacity?'Munkaképtelen':'Munkaképes',v.incapacity?`${dt(v.incapacity.until)}-ig`:'')+stat('route','Mozgás',v.effects.movementPct+'%',v.effects.canSprint?'':'sprint tiltva')}</div>
  <div class="panel mt"><div class="ph">${I('med','gi')} Sérülések</div>${tbl3(['Sérülés','Testrész','Súlyosság','Állapot','Gyógyul','Rehab'],v.injuries.map(i=>`<tr><td><b>${esc(INJ_HU[i.kind]||i.kind)}</b>${i.bleeding?' <span class="tag r">vérzik</span>':''}</td><td>${esc(i.bodyPart||'—')}</td><td>${'●'.repeat(i.severity)}${'○'.repeat(Math.max(0,5-i.severity))}</td><td>${tg(INJ_ST[i.status]||[i.status,''])}</td><td>${i.healsAt?dt(i.healsAt):'—'}</td><td>${i.rehabSessions||0} alkalom</td></tr>`),'Nincs sérülésed.')}
    <div class="hint" style="margin:0 16px 14px">Sérülést kizárólag a játékszerver (Game Bridge) jelenthet; a weben nem lehet sérülést okozni. Ellátatlan eszméletvesztés után a karakter az időkorlát leteltével kórházba kerül – a felvételi díjon kívül vagyonvesztés nincs. Végleges karakterhalál csak a játékos hozzájárulásával, négy szem elvű adminisztrátori döntéssel lehetséges.</div></div>`;
};
A.l6Treat = () => form3('Beteg ellátása', charIn('p','Páciens azonosítója')+`<label class="fl"><input type="checkbox" name="rev"> Újraélesztés (eszméletlen páciens)</label>`, 'Ellátás', async f=>{
  const r=await P3('/life/health/treat',{characterId:LIVE.char.id,patient:f.p.trim().toUpperCase(),revive:!!f.rev,idempotencyKey:newKey()});
  return `Ellátva.${r.revived?' Újraélesztve.':''}${r.incapacityHours?` Munkaképtelenség: ${r.incapacityHours} óra.`:''}${r.skillXp?` Egészségügyi tapasztalat +${r.skillXp}.`:''}`; }, 'med');

/* ---------------- KÉPESSÉGEK ---------------- */
PAGES_LIVE.kepessegek = () => {
  if(!need6('sk')) return hero('Képességek','Betöltés…')+loading();
  const by={}; for(const s of L6.d.sk.skills) (by[s.category]=by[s.category]||[]).push(s);
  return hero('Képességek','Tapasztalat kizárólag a szerver által ellenőrzött tevékenységből – munkából, képzésből, edzésből. A weben nem lehet tapasztalatot vásárolni vagy beállítani.')
  + Object.entries(by).map(([cat,list])=>`<div class="panel mt"><div class="ph">${I('star','gi')} ${esc(cat)}</div><div class="pb"><div class="grid g3">${list.map(s=>`<div><div style="display:flex;justify-content:space-between"><b>${esc(s.name)}</b><span class="tag y">${s.level}. szint</span></div>
      <small style="color:var(--muted)">${esc(s.description)}</small>${bar6(s.nextLevelXp?((s.xp-s.levelXp)/Math.max(1,s.nextLevelXp-s.levelXp))*100:100)}
      <small style="color:var(--muted)">${fmt(s.xp)} XP${s.level<10?` · következő szint: ${fmt(s.nextLevelXp)} XP`:' · maximális szint'} · ma ${s.todayXp}/${s.dailyCap}</small></div>`).join('')}</div></div></div>`).join('')
  + `<div class="hint">Farmolás elleni védelem: napi plafon, ismétlődő tevékenység csökkentett tapasztalata, fáradtan vagy ittasan feleakkora fejlődés, és ugyanaz az esemény csak egyszer számít.</div>`;
};

/* ---------------- OKTATÁS ---------------- */
const ENR_ST = { ENROLLED:['Folyamatban','b'], EXAM_READY:['Vizsgára kész','y'], PASSED:['Sikeres vizsga','g'], FAILED:['Sikertelen','r'], CANCELLED:['Törölve',''] };
PAGES_LIVE.oktatas = () => {
  if(!need6('edu')) return hero('Oktatás és vizsga','Betöltés…')+loading();
  const e=L6.d.edu;
  return hero('Oktatás és vizsga','Képzések, tanórák, szakmai vizsga és aláírt bizonyítványok – a szakmai engedély automatikusan a karakterhez kerül.')
  + `<div class="grid g2">${e.courses.map(c=>{ const en=c.enrollment; const next=en&&en.nextLessonAt&&new Date(en.nextLessonAt)>Date.now();
    return `<div class="panel"><div class="ph">${I('file','gi')} ${esc(c.name)} ${c.certified?'<span class="tag g" style="margin-left:auto">Bizonyítvány megszerezve</span>':''}</div><div class="pb">
      <div class="row">${I('building')}Képzőhely<b>${esc(c.provider)}</b></div>
      <div class="row">${I('coins')}Tandíj / vizsgadíj<b>${money(N(c.fee))} / ${money(N(c.examFee))}</b></div>
      <div class="row">${I('clock')}Tanórák<b>${c.lessons} óra, legalább ${c.lessonGapMin} perc különbséggel</b></div>
      <div class="row">${I('check')}Sikeres vizsga<b>${c.examPassPct}%-tól</b></div>
      ${c.grantsLicense?`<div class="row">${I('key')}Engedély<b>${esc(c.grantsLicense)}</b></div>`:''}
      ${c.missing&&c.missing.length?`<div class="notice-f" style="margin-top:10px">${I('lock')} Hiányzó előfeltétel: ${c.missing.map(esc).join(', ')}</div>`:''}
      ${en?`<div style="margin-top:10px">${tg(ENR_ST[en.status]||[en.status,''])} <small>${en.lessonsDone}/${c.lessons} óra · ${en.attempts} vizsgakísérlet</small>${bar6(en.lessonsDone/c.lessons*100,'bl')}</div>`:''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        ${!en&&!c.certified?`<button class="btn sm gold" data-a="l6Enroll" data-k="${c.code}" data-n="${esc(c.name)}" data-p="${c.fee}" ${c.missing&&c.missing.length?'disabled':''}>${I('plus')}Beiratkozás</button>`:''}
        ${en&&en.status==='ENROLLED'&&en.lessonsDone<c.lessons?`<button class="btn sm" data-a="l6Lesson" data-id="${en.id}" ${next?'disabled':''}>${I('clock')}${next?`Következő óra: ${dt(en.nextLessonAt)}`:'Tanóra'}</button>`:''}
        ${en&&en.lessonsDone>=c.lessons&&!['PASSED','CANCELLED'].includes(en.status)?`<button class="btn sm gold" data-a="l6Exam" data-id="${en.id}" data-n="${esc(c.name)}">${I('checkbox')}Vizsga (${money(N(c.examFee))})</button>`:''}
      </div></div></div>`; }).join('')}</div>
  <div class="panel mt"><div class="ph">${I('shieldc','gi')} Bizonyítványaim</div>${tbl3(['Képzés','Eredmény','Kiállítva','Érvényes','Okmány'],e.certificates.map(x=>`<tr><td><b>${esc(x.course)}</b></td><td>${x.scorePct}%</td><td>${dt(x.issuedAt)}</td><td>${x.expiresAt?dt(x.expiresAt):'határozatlan'}</td><td>${esc(x.document||'—')} ${tg(x.status==='VALID'?['Érvényes','g']:[x.status,'r'])}</td></tr>`),'Még nincs bizonyítványod.')}
    <div class="hint" style="margin:0 16px 14px">A bizonyítvány digitálisan aláírt, fiktív játékbeli okmány – az Ügyfélkapun bárki ellenőrizheti a számát.</div></div>`;
};
A.l6Enroll = el => confirmBox('Beiratkozás', `Beiratkozol: <b>${esc(el.dataset.n)}</b>. A tandíj (${money(N(el.dataset.p))}) a bankszámládról kerül levonásra.`, ()=>{ P3('/life/education/enroll',{characterId:LIVE.char.id,course:el.dataset.k,idempotencyKey:newKey()}).then(async()=>{ toast('Beiratkoztál.'); await loadEco(); re6('edu'); }).catch(ERR6); return true; });
A.l6Lesson = el => P3('/life/education/lesson',{characterId:LIVE.char.id,enrollment:el.dataset.id}).then(()=>{ toast('Tanóra teljesítve.'); re6('edu','sk'); }).catch(ERR6);
A.l6Exam = el => P3('/life/education/exam/start',{characterId:LIVE.char.id,enrollment:el.dataset.id}).then(x=>{
  modal(`Vizsga – ${el.dataset.n}`, `<div class="hint">Sikeres vizsga: ${x.passPct}% · határidő: ${dt(x.expiresAt)}</div>`+x.questions.map((q,i)=>`<div style="margin:14px 0 6px"><b>${i+1}. ${esc(q.question)}</b></div>${q.options.map((o,j)=>`<label class="fl" style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="radio" name="q${i}" value="${j}"> ${esc(o)}</label>`).join('')}`).join('')+'<div class="err"></div>',
    [{t:'Mégse',fn:()=>true},{t:'Beadás',cls:'gold',fn:()=>{ const ans=x.questions.map((q,i)=>{ const c=$(`#ov input[name="q${i}"]:checked`); return c?parseInt(c.value,10):-1; });
      if(ans.includes(-1)) return mErr('Minden kérdésre válaszolj.');
      P3('/life/education/exam/submit',{characterId:LIVE.char.id,attemptId:x.attemptId,answers:ans}).then(r=>{ closeModal(); if(r.passed) toast(`Sikeres vizsga (${r.scorePct}%). Bizonyítvány: ${r.certificate}${r.license?' · engedély: '+r.license:''}`); else toast(`Sikertelen vizsga (${r.scorePct}%, szükséges ${r.passPct}%). Újra ${r.retryAfterMin} perc múlva próbálhatod.`,'bad'); loadEco(); re6('edu','sk'); }).catch(e=>mErr(errOf(e))); return false; }}],{icon:'checkbox',wide:true});
}).catch(ERR6);

/* ---------------- OTTHONOM (Lakás 2.0) ---------------- */
const FN_HU = { BED:'Ágy', FRIDGE:'Hűtő', KITCHEN:'Konyha', SAFE:'Széf', STORAGE:'Tároló', WARDROBE:'Ruhásszekrény', SHOWER:'Zuhany', WASHER:'Mosógép', DECOR:'Dekoráció', TABLE:'Asztal', SEAT:'Ülőbútor', LIGHT:'Világítás' };
const ROLE6 = { OWNER:'Tulajdonos', CO_OWNER:'Társtulajdonos', TENANT:'Bérlő', RESIDENT:'Lakótárs', GUEST:'Vendég' };
PAGES_LIVE.otthon = () => {
  if(!need6('home')) return hero('Otthonom','Betöltés…')+loading();
  const hs=L6.d.home.homes; if(!hs.length) return hero('Otthonom','Bútorok, kulcsok, tárolók, közüzem.')+`<div class="panel empty">Nincs olyan ingatlan, amelyhez hozzáférésed van. Ingatlant az Ingatlanaim oldalon vásárolhatsz vagy bérelhetsz.</div>`;
  const i=Math.min(+L6.tab.otthon||0,hs.length-1), h=hs[i], own=['OWNER','CO_OWNER'].includes(h.myRole);
  return hero('Otthonom','Bútorok, kulcsok, tárolók és közüzemi fogyasztás – a bútor mindig a tulajdonosáé marad.',
    h.rights.furnish?`<button class="btn gold" data-a="l6FurnShop">${I('cart')}Bútorbolt (házhozszállítás)</button>`:'')
  + tabs6('otthon',hs.map((x,j)=>[j,x.name,'home']))
  + `<div class="grid g4">${stat('home','Szerepem',ROLE6[h.myRole]||h.myRole,h.id)+stat('wrench','Ingatlan állapota',h.conditionPct+'%','')+stat('trend','Áramfogyasztás',(h.utilities?h.utilities.kwh:0)+' kWh',h.utilities?`számlázatlan: ${h.utilities.unbilledKwh} kWh`:'')+stat('fuel','Vízfogyasztás',(h.utilities?h.utilities.waterM3:0)+' m³',h.utilities?`számlázatlan: ${h.utilities.unbilledWaterM3} m³`:'')}</div>
  <div class="panel mt"><div class="ph">${I('box','gi')} Bútorok</div>${tbl3(['Bútor','Funkció','Helyiség','Állapot','Tároló','Tulajdonos',''],h.furniture.map(f=>`<tr><td><b>${esc(f.name)}</b><br><small>${esc(f.id)} · ${esc(f.serial||'')}</small></td><td>${esc(FN_HU[f.function]||f.function)}</td><td>${esc(f.room||'—')}</td><td>${f.conditionPct}%</td>
      <td>${f.storage?`${f.storage.usedKg.toFixed(1)} / ${f.storage.capacityKg} kg`:'—'}</td><td>${esc(f.owner)}${f.owner===LIVE.char.id?' (én)':''}</td>
      <td class="r nw">${f.storage?`<button class="btn sm" data-a="l6Stor" data-id="${f.id}">${I('box')}Tároló</button> `:''}${h.rights.furnish?`<button class="btn sm" data-a="l6Move" data-id="${f.id}">${I('edit')}</button> <button class="btn sm" data-a="l6Unplace" data-id="${f.id}" title="Felszedés">${I('download')}</button>`:''}${f.conditionPct<100?` <button class="btn sm" data-a="l6Repair" data-id="${f.id}">${I('wrench')}Javítás</button>`:''}</td></tr>`),'Még nincs bútor ebben az ingatlanban.')}
    <div class="hint" style="margin:0 16px 14px">A pozíció a NEMESIS saját nyilvántartása; a játékbeli objektum-hivatkozás csak akkor kerül kitöltésre, ha a játékszerver ténylegesen elhelyezte.</div></div>
  ${own?`<div class="panel mt"><div class="ph">${I('key','gi')} Kulcsok és jogosultságok <button class="btn sm gold" style="margin-left:auto" data-a="l6Key">${I('plus')}Kulcs kiadása</button></div>${tbl3(['Karakter','Szerep','Tároló','Széf','Berendezés','Lejár',''],h.keys.map(k=>`<tr><td>${esc(k.last_name)} ${esc(k.first_name)} <small>${esc(k.public_id)}</small></td><td>${esc(ROLE6[k.role]||k.role)}</td><td>${k.can_storage?'✓':'—'}</td><td>${k.can_safe?'✓':'—'}</td><td>${k.can_furnish?'✓':'—'}</td><td>${k.expires_at?dt(k.expires_at):'—'}</td><td class="r"><button class="btn sm red" data-a="l6KeyRev" data-id="${k.id}">Visszavonás</button></td></tr>`),'Nincs kiadott kulcs.')}</div>`:''}`;
};
A.l6FurnShop = () => { const hs=L6.d.home.homes, h=hs[Math.min(+L6.tab.otthon||0,hs.length-1)], cat=L6.d.home.catalog||[];
  form3(`Bútorbolt – szállítás ide: ${h.name}`, fS('k','Bútor',cat.map(c=>[c.code,`${c.name} – ${money(N(c.price))}`]),cat[0]&&cat[0].code)+fI('room','Helyiség','Nappali')+payIn()+'<div class="hint">A bútort közvetlenül az ingatlanba szállítjuk és elhelyezzük; a tulajdonosa te leszel.</div>', 'Megrendelem', async f=>{
    await P3('/life/housing/buy',{characterId:LIVE.char.id,propertyId:h.id,itemCode:f.k,room:f.room||undefined,payFrom:f.pf,idempotencyKey:newKey()}); await loadEco(); re6('home'); return 'A bútor megérkezett és elhelyezve.'; }, 'cart'); };
A.l6Move = el => form3('Bútor áthelyezése', fI('room','Helyiség','')+`<div class="grid g4">${fI('x','X','0')}${fI('y','Y','0')}${fI('z','Z','0')}${fI('rot','Forgatás (°)','0')}</div>`, 'Mentés', async f=>{
  await P3(`/life/housing/furniture/${el.dataset.id}/move`,{characterId:LIVE.char.id,room:f.room||undefined,x:+f.x,y:+f.y,z:+f.z,rot:+f.rot}); re6('home'); return 'Áthelyezve.'; }, 'edit');
A.l6Unplace = el => confirmBox('Bútor felszedése','A bútor a TULAJDONOSÁNAK leltárába kerül vissza (ha nem fér el nála, az ingatlan tárolójában marad). A benne tárolt tárgyakat előbb ki kell venni.', ()=>{ P3(`/life/housing/furniture/${el.dataset.id}/unplace`,{characterId:LIVE.char.id,idempotencyKey:newKey()}).then(r=>{ toast(r.returnedTo||'Felszedve.'); re6('home'); }).catch(ERR6); return true; });
A.l6Repair = el => confirmBox('Javítás','A bútor javítása díjköteles; az összeg a bankszámládról kerül levonásra.', ()=>{ P3(`/life/housing/furniture/${el.dataset.id}/repair`,{characterId:LIVE.char.id,idempotencyKey:newKey()}).then(()=>{ toast('Megjavítva.'); loadEco(); re6('home'); }).catch(ERR6); return true; });
A.l6Key = () => { const hs=L6.d.home.homes, h=hs[Math.min(+L6.tab.otthon||0,hs.length-1)];
  form3('Kulcs kiadása', charIn('t','Karakter azonosítója')+fS('role','Szerep',[['GUEST','Vendég'],['RESIDENT','Lakótárs']],'GUEST')+fI('hours','Érvényesség (óra, vendégnél)','24','inputmode="numeric"')
    +['storage','safe','furnish'].map(k=>`<label class="fl"><input type="checkbox" name="${k}"> ${{storage:'Tárolókhoz hozzáfér',safe:'Széfhez hozzáfér',furnish:'Berendezhet'}[k]}</label>`).join(''), 'Kiadás', async f=>{
    await P3('/life/housing/keys',{characterId:LIVE.char.id,propertyId:h.id,target:f.t.trim().toUpperCase(),role:f.role,storage:!!f.storage,safe:!!f.safe,furnish:!!f.furnish,...(f.role==='GUEST'?{hours:parseInt(f.hours,10)||24}:{})}); re6('home'); return 'Kulcs kiadva.'; }, 'key'); };
A.l6KeyRev = el => P3(`/life/housing/keys/${el.dataset.id}/revoke`,{characterId:LIVE.char.id}).then(()=>{ toast('Kulcs visszavonva.'); re6('home'); }).catch(ERR6);
A.l6Stor = async el => { try{ const s=await api(`/life/housing/furniture/${el.dataset.id}/storage?${cidQ()}`); const inv=(await api(`/inventory?${cidQ()}`));
  const mine=(inv.containers||[]).filter(c=>c.kind==='CHARACTER').flatMap(c=>c.items||[]);
  modal(`Tároló – ${FN_HU[s.function]||s.function}`, tbl3(['Tárgy','Db','Állapot',''],s.items.map(i=>`<tr><td><b>${esc(i.name)}</b>${i.freshness?` <small>${i.freshness.spoiled?'megromlott':Math.round(i.freshness.pct)+'%'}${i.freshness.inFridge?' · hűtve':''}</small>`:''}</td><td>${i.quantity}</td><td>${i.conditionPct}%</td><td class="r"><button class="btn sm" data-a="l6StorMv" data-f="${el.dataset.id}" data-id="${i.id}" data-q="${i.quantity}" data-d="OUT">${I('download')}Kivétel</button></td></tr>`),'A tároló üres.')
    +(mine.length?`<div class="sec-t" style="margin-top:14px">Betétel a leltáramból</div>${tbl3(['Tárgy','Db',''],mine.map(i=>`<tr><td>${esc(i.name)}</td><td>${i.quantity}</td><td class="r"><button class="btn sm gold" data-a="l6StorMv" data-f="${el.dataset.id}" data-id="${i.id}" data-q="${i.quantity}" data-d="IN">${I('plus')}Betétel</button></td></tr>`))}`:''),
    [{t:'Bezárás',fn:()=>true}],{icon:'box',wide:true}); }catch(e){ ERR6(e); } };
A.l6StorMv = el => { const q=+el.dataset.q>1?parseInt(prompt('Mennyiség?',el.dataset.q)||'0',10):1; if(!(q>0)) return;
  P3(`/life/housing/furniture/${el.dataset.f}/storage`,{characterId:LIVE.char.id,instanceId:el.dataset.id,quantity:q,direction:el.dataset.d,idempotencyKey:newKey()}).then(()=>{ toast('Kész.'); closeModal(); re6('home','food'); A.l6Stor({dataset:{id:el.dataset.f}}); }).catch(ERR6); };

/* ---------------- RUHATÁR ---------------- */
PAGES_LIVE.ruhatar = () => {
  if(!need6('cl')) return hero('Ruhatár','Betöltés…')+loading();
  const c=L6.d.cl, worn=c.items.filter(i=>i.worn);
  return hero('Ruhatár','Saját NEMESIS ruhakatalógus (NMS-CL kódok). Játékbeli modellhivatkozás csak ellenőrzött forrásból kerülhet be.',
    `<button class="btn gold" data-a="l6ClShop">${I('cart')}Ruhabolt</button><button class="btn" data-a="l6Outfit">${I('plus')}Szett mentése</button>${typeof G!=='undefined'&&G.mine&&G.mine.memberships.length?`<button class="btn" data-a="l6Uniform">${I('shield')}Egyenruha igénylése</button>`:''}`)
  + `<div class="grid g2"><div class="panel"><div class="ph">${I('user','gi')} Viselt öltözet</div>${tbl3(['Hely','Ruhadarab','Kód',''],worn.map(i=>`<tr><td>${esc(i.slotName)}</td><td><b>${esc(i.name)}</b> <small>${esc(i.color||'')}</small>${i.uniformOf?` <span class="tag b">${esc(i.uniformOf)} egyenruha</span>`:''}</td><td><small>${esc(i.nemesisCode)}</small></td><td class="r"><button class="btn sm" data-a="l6Unequip" data-k="${i.slot}">Leveszem</button></td></tr>`),'Nincs rajtad ruha a nyilvántartás szerint.')}</div>
    <div class="panel"><div class="ph">${I('star','gi')} Mentett szettek</div>${tbl3(['Név','Darab',''],c.outfits.map(o=>`<tr><td><b>${esc(o.name)}</b></td><td>${(o.items||[]).length}</td><td class="r"><button class="btn sm gold" data-a="l6OutfitApply" data-id="${o.id}">Felveszem</button></td></tr>`),'Még nincs mentett szett.')}</div></div>
  <div class="panel mt"><div class="ph">${I('box','gi')} Ruhadarabjaim</div>${tbl3(['Ruhadarab','Hely','Stílus','Melegítés','Állapot',''],c.items.filter(i=>!i.worn).map(i=>`<tr><td><b>${esc(i.name)}</b> <small>${esc(i.nemesisCode)}</small></td><td>${esc(i.slotName)}</td><td>${esc(i.style||'—')}</td><td>${i.warmth||0}</td><td>${i.conditionPct}%</td><td class="r"><button class="btn sm" data-a="l6Equip" data-id="${i.id}">Felveszem</button></td></tr>`),'Minden ruhadarabod rajtad van, vagy még nincs ruhád.')}
    <div class="hint" style="margin:0 16px 14px">Az öltözet a testhőérzetet is befolyásolja. Egyenruhát csak az adott intézmény tagja vehet fel.</div></div>`;
};
A.l6ClShop = () => { const s=L6.d.cl.shop||[]; form3('Ruhabolt', fS('k','Ruhadarab',s.map(x=>[x.code,`${x.name} (${x.slotName}, ${x.color}) – ${money(N(x.price))}`]),s[0]&&s[0].code)+payIn(), 'Megveszem', async f=>{
  await P3('/inventory/shop',{characterId:LIVE.char.id,itemCode:f.k,quantity:1,payFrom:f.pf,idempotencyKey:newKey()}); await loadEco(); re6('cl'); return 'Megvásárolva.'; }, 'cart'); };
A.l6Equip = el => P3('/life/clothing/equip',{characterId:LIVE.char.id,instanceId:el.dataset.id}).then(()=>re6('cl')).catch(ERR6);
A.l6Unequip = el => P3('/life/clothing/unequip',{characterId:LIVE.char.id,slot:el.dataset.k}).then(()=>re6('cl')).catch(ERR6);
A.l6Outfit = () => form3('Szett mentése', fI('n','Szett neve','Hétköznapi'), 'Mentés', async f=>{ await P3('/life/clothing/outfits',{characterId:LIVE.char.id,name:f.n}); re6('cl'); return 'Szett elmentve.'; }, 'star');
A.l6OutfitApply = el => P3(`/life/clothing/outfits/${el.dataset.id}/apply`,{characterId:LIVE.char.id}).then(()=>{ toast('Szett felvéve.'); re6('cl'); }).catch(ERR6);
A.l6Uniform = () => form3('Egyenruha igénylése', fS('k','Egyenruha',[['EGYENRUHA_MENTOS','Mentőszolgálat'],['EGYENRUHA_RENDOR','Rendőrség'],['EGYENRUHA_TUZOLTO','Tűzoltóság']],'EGYENRUHA_MENTOS'), 'Igénylés', async f=>{ await P3('/life/clothing/uniform',{characterId:LIVE.char.id,itemCode:f.k}); re6('cl'); return 'Egyenruha kiadva.'; }, 'shield');

/* ---------------- IC KAPCSOLATOK ---------------- */
const REL_ST = { PENDING:['Válaszra vár','o'], ACTIVE:['Aktív','g'], ENDING:['Megszűnés folyamatban','o'], ENDED:['Megszűnt',''], REJECTED:['Elutasítva','r'] };
PAGES_LIVE.kapcsolatok = () => {
  if(!need6('rel')) return hero('IC kapcsolatok','Betöltés…')+loading();
  const r=L6.d.rel;
  return hero('IC kapcsolatok','Karakterek közötti, játékbeli kapcsolatok – teljesen külön az OOC barátlistától. Minden kapcsolathoz a másik fél hozzájárulása kell.',
    `<button class="btn gold" data-a="l6Rel">${I('plus')}Új kapcsolat</button><button class="btn" data-a="l6Will">${I('file')}Végrendelet</button>`)
  + `<div class="panel"><div class="ph">${I('users','gi')} Kapcsolataim</div>${tbl3(['Karakter','Kapcsolat','Állapot','Óta',''],r.items.map(x=>`<tr><td><b>${esc(x.other.name)}</b> <small>${esc(x.other.id)}</small></td><td>${esc(x.kindName||x.kind)}${x.subtype?` <small>(${esc(x.subtype)})</small>`:''}</td><td>${tg(REL_ST[x.status]||[x.status,''])}${x.endsAt?` <small>${dt(x.endsAt)}</small>`:''}</td><td>${dt(x.since)}</td>
      <td class="r nw">${x.incoming?`<button class="btn sm gold" data-a="l6RelResp" data-id="${x.id}" data-v="1">Elfogadom</button> <button class="btn sm" data-a="l6RelResp" data-id="${x.id}" data-v="0">Elutasítom</button>`:''}${x.status==='ACTIVE'?`<button class="btn sm red" data-a="l6RelEnd" data-id="${x.id}">Megszüntetés</button>`:''}</td></tr>`),'Még nincs IC kapcsolatod.')}
    <div class="hint" style="margin:0 16px 14px">Házassághoz előbb párkapcsolat szükséges; a házassági anyakönyvi kivonat aláírt, fiktív okmány. Egyoldalú válásnál várakozási idő van.</div></div>
  ${r.coOwnershipOffers&&r.coOwnershipOffers.length?`<div class="panel mt"><div class="ph">${I('home','gi')} Közös tulajdon ajánlatok</div>${tbl3(['Ingatlan','Részarány','Ajánló',''],r.coOwnershipOffers.map(o=>`<tr><td>${esc(o.property)}</td><td>${o.sharePct}%</td><td>${esc(o.from||'')}</td><td class="r">${o.incoming?`<button class="btn sm gold" data-a="l6CoResp" data-id="${o.id}" data-v="1">Elfogadom</button> <button class="btn sm" data-a="l6CoResp" data-id="${o.id}" data-v="0">Elutasítom</button>`:''}</td></tr>`))}</div>`:''}
  <div class="panel mt"><div class="ph">${I('file','gi')} Végrendelet</div><div class="pb">${r.will?r.will.heirs.map(h=>`<div class="row">${I('user')}${esc(h.character)}<b>${h.sharePct}%</b></div>`).join('')+`<div class="hint">Frissítve: ${dt(r.will.updatedAt)}</div>`:'<div class="hint" style="margin:0">Nincs végrendelet. Végleges karakterhalálnál a vagyon a végrendelet, ennek hiányában a házastárs / családtag szerint öröklődik – a vagyon nem semmisül meg.</div>'}</div></div>`;
};
A.l6Rel = () => form3('Új IC kapcsolat', charIn('t','Karakter azonosítója')+fS('k','Kapcsolat típusa',[['IC_BARAT','IC barát'],['CSALAD','Családtag'],['PARKAPCSOLAT','Párkapcsolat'],['HAZASTARS','Házasság (párkapcsolatból)'],['LAKOTARS','Lakótárs'],['VESZHELYZETI','Vészhelyzeti kapcsolattartó']],'IC_BARAT')+fI('s','Altípus (pl. testvér, unokatestvér – opcionális)',''), 'Kérelem küldése', async f=>{
  await P3('/life/relationships',{characterId:LIVE.char.id,target:f.t.trim().toUpperCase(),kind:f.k,...(f.s?{subtype:f.s}:{})}); re6('rel'); return 'Kérelem elküldve – a másik félnek jóvá kell hagynia.'; }, 'users');
A.l6RelResp = el => P3(`/life/relationships/${el.dataset.id}/respond`,{characterId:LIVE.char.id,accept:el.dataset.v==='1'}).then(r=>{ toast(r.marriageCertificate?`Házasság anyakönyvezve: ${r.marriageCertificate}`:(el.dataset.v==='1'?'Elfogadva.':'Elutasítva.')); re6('rel'); }).catch(ERR6);
A.l6RelEnd = el => form3('Kapcsolat megszüntetése', fI('r','Indoklás (IC)',''), 'Megszüntetés', async f=>{ const r=await P3(`/life/relationships/${el.dataset.id}/end`,{characterId:LIVE.char.id,reason:f.r}); re6('rel'); return r.status==='ENDING'?`A megszűnés ${dt(r.endsAt||r.effectiveAt)}-kor lép hatályba.`:'Megszüntetve.'; }, 'x');
A.l6CoResp = el => P3(`/life/relationships/co-ownership/${el.dataset.id}/respond`,{characterId:LIVE.char.id,accept:el.dataset.v==='1'}).then(()=>{ toast('Rögzítve.'); re6('rel','home'); }).catch(ERR6);
A.l6Will = () => form3('Végrendelet', `<div class="hint">Örökösönként egy sor: <b>karakterazonosító részarány%</b>, pl. <code>NB-10605 60</code>. Az arányok összege 100.</div><textarea class="ta" name="h" style="min-height:120px">${esc(((L6.d.rel.will&&L6.d.rel.will.heirs)||[]).map(h=>`${h.character} ${h.sharePct}`).join('\n'))}</textarea>`, 'Mentés', async f=>{
  const heirs=f.h.split('\n').map(s=>s.trim()).filter(Boolean).map(s=>{ const [c,p]=s.split(/\s+/); return {character:c.toUpperCase(),sharePct:parseInt(p,10)}; });
  await P3('/life/relationships/will',{characterId:LIVE.char.id,heirs}); re6('rel'); return 'Végrendelet mentve.'; }, 'file');

/* ---------------- HÍRNÉV ---------------- */
PAGES_LIVE.hirnev = () => {
  if(!need6('rep')) return hero('Hírnév','Betöltés…')+loading();
  const r=L6.d.rep;
  return hero('Hírnév','Szakmai, ügyfél-, vállalkozói és munkáltatói megítélés – kizárólag valódi, ellenőrzött ügyletek alapján.', `<button class="btn gold" data-a="l6Review">${I('star')}Értékelés írása</button>`)
  + `<div class="grid g3">${r.dimensions.map(d=>stat('star',d.name,d.score==null?'—':(d.level||d.score.toFixed(2)),`${d.reviews} értékelés`)).join('')}</div>
  ${r.businesses&&r.businesses.length?`<div class="panel mt"><div class="ph">${I('brief','gi')} Vállalkozásaim megítélése</div>${tbl3(['Vállalkozás','Vállalkozói','Munkáltatói'],r.businesses.map(b=>`<tr><td><b>${esc(b.name)}</b> <small>${esc(b.id)}</small></td><td>${b.vallalkozoi==null?'—':b.vallalkozoi.toFixed(2)}</td><td>${b.munkaltatoi==null?'—':b.munkaltatoi.toFixed(2)}</td></tr>`))}</div>`:''}
  <div class="hint">${esc(r.note)} Csak az értékelhet, aki az ügyletben ténylegesen részt vett, ügyletenként egyszer; saját alt-karakter nem értékelhet, a kölcsönös „cserélgetős” értékelés súlya nulla.</div>`;
};
A.l6Review = () => form3('Értékelés írása', fS('ct','Ügylet típusa',[['SZOLGALTATAS','Szolgáltatás (pl. orvosi ellátás)'],['VASARLAS','Vásárlás (bizonylat)'],['FUVAR','Fuvar'],['MUNKAVISZONY','Munkaviszony']],'SZOLGALTATAS')+fI('ref','Ügylet azonosítója (bizonylat / ellátás / fuvar / szerződés)','')
  +fS('dim','Szempont',[['SZAKMAI','Szakmai'],['UGYFEL','Ügyfél'],['VALLALKOZOI','Vállalkozói'],['MUNKALTATOI','Munkáltatói']],'SZAKMAI')+fS('r','Értékelés',[[5,'5 – kiváló'],[4,'4 – jó'],[3,'3 – közepes'],[2,'2 – gyenge'],[1,'1 – rossz']],5)+`<label class="fl">Megjegyzés (IC)</label><textarea class="ta" name="c"></textarea>`, 'Beküldés', async f=>{
  const r=await P3('/life/reviews',{characterId:LIVE.char.id,contextType:f.ct,contextRef:f.ref.trim().toUpperCase(),dimension:f.dim,rating:parseInt(f.r,10),...(f.c?{comment:f.c}:{})}); re6('rep'); return r.flagged?'Értékelés rögzítve, de kölcsönösként megjelölve – nem számít bele.':'Értékelés rögzítve.'; }, 'star');

/* ---------------- TELEFON (IC) ---------------- */
PAGES_LIVE.telefon = () => {
  if(!need6('ph')) return hero('Telefon','Betöltés…')+loading();
  const ph=L6.d.ph, p=ph.phones.find(x=>x.id===ph.active)||ph.phones[0];
  const head=hero('Telefon','NEMESIS N1 – IC telefon: SMS, névjegyek, mobilbank, térkép, taxi, 112. Minden adat a karakterhez és a SIM-hez kötött.',
    `${ph.phones.length?'':`<button class="btn gold" data-a="l6Buy" data-k="NEMESIS_N1" data-n="NEMESIS N1 okostelefon" data-p="0">${I('cart')}Telefon vásárlása</button>`}<button class="btn" data-a="l6Sim">${I('plus')}SIM-kártya (${'új szám'})</button>`);
  if(!p) return head+`<div class="panel empty">Nincs telefonod. Vásárolj egyet (NEMESIS N1 / N1 Pro) az élelmiszer- és műszakiboltban vagy a fenti gombbal.</div>`;
  if(!need6('th','ct')) return head+loading();
  const t=L6.tab.tel;
  const side=`<div class="panel"><div class="ph">${I('phone','gi')} ${esc(p.model)}</div><div class="pb">
    <div class="row">${I('phone')}Hívószám<b>${p.number?esc(p.number):'<span style="color:var(--orange)">nincs SIM</span>'}</b></div>
    <div class="row">${I('trend')}Akkumulátor<b>${p.battery}%${p.charging?' · tölt':''}</b></div>${bar6(p.battery,p.battery<20?'rd':'gr')}
    <div class="row">${I('key')}IMEI<b>${esc(p.imei)}</b></div>
    ${p.simStatus?`<div class="row">${I('shield')}SIM<b>${esc({ACTIVE:'Aktív',BLOCKED:'Letiltva',REPLACED:'Lecserélve'}[p.simStatus]||p.simStatus)}</b></div>`:''}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${!p.number?`<button class="btn sm gold" data-a="l6SimIn" data-id="${p.id}">SIM behelyezése</button>`:`<button class="btn sm" data-a="l6SimOut" data-id="${p.id}">SIM kivétele</button>`}${(ph.subscriptions||[]).length?`<button class="btn sm red" data-a="l6SimBlock">Letiltás / pótlás</button>`:''}</div>
    ${ph.phones.length>1?`<div class="hint">További telefonjaid: ${ph.phones.filter(x=>x.id!==p.id).map(x=>esc(`${x.model} ${x.number||'(SIM nélkül)'}`)).join(', ')}. A rendszer a SIM-kártyás telefont használja.</div>`:''}
    <div class="hint">${esc(ph.features.voiceNote||'')}</div></div></div>`;
  let body='';
  if(t==='uzenetek'){ const th=L6.d.th, sel=L6.thread;
    body=`<div class="panel"><div class="ph">${I('msg','gi')} Üzenetek <button class="btn sm gold" style="margin-left:auto" data-a="l6SmsNew" ${p.number?'':'disabled'}>${I('plus')}Új üzenet</button></div>
      ${sel?`<div class="pb"><button class="btn sm" data-a="l6ThBack">${I('left')}Vissza</button><div id="l6Msgs" style="margin-top:10px;display:flex;flex-direction:column;gap:6px;max-height:420px;overflow:auto">${(sel.items||[]).map(m=>`<div style="align-self:${m.mine?'flex-end':'flex-start'};max-width:78%;background:${m.mine?'rgba(216,173,86,.16)':'rgba(255,255,255,.06)'};padding:8px 12px;border-radius:12px"><small style="color:var(--muted)">${esc(m.mine?'Én':(m.fromName||m.from))} · ${dt(m.at)}</small><div style="white-space:pre-wrap">${esc(m.body)}</div></div>`).join('')}</div>
        <div class="cin" style="margin-top:10px"><input class="inp" id="l6SmsIn" placeholder="Üzenet…" data-enter="l6SmsSend"><button class="btn gold" data-a="l6SmsSend">${I('send')}</button></div></div>`
      : tbl3(['Beszélgetés','Utolsó üzenet','',''],th.items.map(x=>`<tr data-a="l6Th" data-id="${x.id}" style="cursor:pointer"><td><b>${esc(x.name)}</b></td><td><small>${x.last?esc(x.last.body.slice(0,70)):''}</small></td><td class="nw"><small>${x.last?dt(x.last.at):''}</small></td><td class="r">${x.unread?`<span class="tag o">${x.unread} új</span>`:''}</td></tr>`),p.number?'Még nincs üzenet.':'Helyezz be SIM-kártyát az üzenetküldéshez.')}</div>`; }
  if(t==='nevjegy') body=`<div class="panel"><div class="ph">${I('users','gi')} Névjegyek <button class="btn sm gold" style="margin-left:auto" data-a="l6Contact">${I('plus')}Új névjegy</button></div>${tbl3(['Név','Szám',''],L6.d.ct.map(c=>`<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.number)}</td><td class="r"><button class="btn sm" data-a="l6SmsTo" data-k="${esc(c.number)}">${I('msg')}</button> <button class="btn sm" data-a="l6Call" data-k="${esc(c.number)}">${I('phone')}</button> <button class="btn sm red" data-a="l6CtDel" data-id="${c.id}">${I('x')}</button></td></tr>`),'Nincs névjegy.')}
    <div class="hint" style="margin:0 16px 14px">A névjegyek IC adatok: csak a játékbeli hívószámot és az általad megadott nevet tárolják – OOC felhasználónév soha nem jelenik meg.</div></div>`;
  if(t==='bank') body=`<div class="panel"><div class="ph">${I('bank','gi')} Mobilbank</div><div class="pb"><div class="hint" style="margin-top:0">Utalás hívószámra – a kedvezményezett számlája a szám előfizetőjéé. A főkönyvben ugyanaz a kettős könyvelésű átutalás, mint a webes banknál.</div>
    <button class="btn gold" data-a="l6PhPay">${I('send')}Utalás telefonszámra</button></div></div>`;
  if(t==='hivas'){ if(!need6('calls')) body=loading(); else body=`<div class="panel"><div class="ph">${I('phone','gi')} Híváslista <button class="btn sm" style="margin-left:auto" data-a="l6Call">${I('phone')}Hívás</button></div>${tbl3(['Irány','Szám','Állapot','Időpont'],L6.d.calls.map(c=>`<tr><td>${c.direction==='OUT'?'Kimenő':'Bejövő'}</td><td>${esc(c.name?`${c.name} (${c.number})`:c.number)}</td><td>${esc({UNAVAILABLE:'Nem elérhető (nincs hangszolgáltatás)',MISSED:'Nem fogadott',ENDED:'Befejezett',RINGING:'Kicseng',REJECTED:'Elutasítva'}[c.status]||c.status)}</td><td>${dt(c.at)}</td></tr>`),'Nincs hívás.')}
    <div class="notice-f" style="margin:0 16px 14px">${I('info')} A hanghívás ebben a verzióban NEM elérhető: a hívás csak a híváslistában rögzül („nem elérhető” állapottal). A valódi hangkapcsolat (LiveKit) tesztelése nyitott feladat.</div></div>`; }
  if(t==='appok') body=`<div class="grid g3">${[['pin','Térkép','l6App','map'],['search','Állások','l6App','jobs'],['cart','Piactér','l6App','market'],['brief','Cégem','l6App','business'],['shield','Ügyfélkapu','l6App','gov'],['car','Taxi','l6Taxi',''],['alert','112','g112','']].map(([ic,n,a,k])=>`<button class="panel stat" style="cursor:pointer;text-align:left" data-a="${a}" data-k="${k}"><small>${I(ic)}${n}</small><b style="font-size:15px">Megnyitás</b></button>`).join('')}</div>`;
  return head + `<div class="grid" style="grid-template-columns:minmax(260px,1fr) 2.4fr;gap:14px;align-items:start">${side}<div>${tabs6('tel',[['uzenetek','Üzenetek','msg'],['nevjegy','Névjegyek','users'],['hivas','Hívások','phone'],['bank','Mobilbank','bank'],['appok','Alkalmazások','layers']])}${body}</div></div>`;
};
AFTER.telefon_live = () => { const m=$('#l6Msgs'); if(m) m.scrollTop=m.scrollHeight;  };
A.l6Sim = () => confirmBox('SIM-kártya vásárlása','Új előfizetés és belső NEMESIS-hívószám (NMS-…, nem valódi telefonszám). A díj a bankszámládról kerül levonásra.', ()=>{ P3('/life/phone/sim/buy',{characterId:LIVE.char.id,idempotencyKey:newKey()}).then(r=>{ toast(`Új szám: ${r.number}`); loadEco(); re6('ph'); }).catch(ERR6); return true; });
A.l6SimIn = el => { const sims=L6.d.ph.sims||[]; if(!sims.length) return toast('Nincs nálad SIM-kártya – vásárolj egyet.','bad');
  form3('SIM behelyezése', fS('s','SIM-kártya',sims.map(s=>[s.instanceId||s.id,`${s.number} (${s.status||'aktív'})`]),sims[0].instanceId||sims[0].id), 'Behelyezés', async f=>{ await P3('/life/phone/sim/insert',{characterId:LIVE.char.id,phoneId:el.dataset.id,simInstanceId:f.s}); re6('ph','th'); return 'SIM behelyezve.'; }, 'phone'); };
A.l6SimOut = el => P3('/life/phone/sim/eject',{characterId:LIVE.char.id,phoneId:el.dataset.id}).then(()=>{ toast('SIM kivéve.'); re6('ph','th'); }).catch(ERR6);
A.l6SimBlock = () => { const subs=L6.d.ph.subscriptions||[]; form3('SIM letiltása / pótlása', fS('n','Előfizetés',subs.map(s=>[s.number,`${s.number} (${s.status})`]),subs[0]&&subs[0].number)+fS('op','Művelet',[['block','Letiltás (elvesztett / ellopott telefon)'],['replace','Pótló SIM ugyanazzal a számmal']],'block'), 'Végrehajtás', async f=>{
  if(f.op==='block'){ await P3('/life/phone/sim/block',{characterId:LIVE.char.id,number:f.n}); re6('ph'); return 'A SIM letiltva – a régi kártyával nem lehet többé üzenetet küldeni.'; }
  const r=await P3('/life/phone/sim/replace',{characterId:LIVE.char.id,number:f.n,idempotencyKey:newKey()}); loadEco(); re6('ph'); return `Pótló SIM kiadva: ${r.number}`; }, 'shield'); };
A.l6Th = async el => { try{ L6.thread=await api(`/life/phone/threads/${el.dataset.id}?${cidQ()}`); const t=L6.d.th.items.find(x=>x.id===el.dataset.id); if(t) t.unread=0; render(); }catch(e){ ERR6(e); } };
A.l6ThBack = () => { L6.thread=null; re6('th'); };
A.l6SmsSend = () => { const i=$('#l6SmsIn'), b=i&&i.value.trim(); if(!b||!L6.thread) return; const id=L6.thread.id; i.value='';
  P3('/life/phone/sms',{characterId:LIVE.char.id,threadId:id,body:b,clientId:newKey()}).then(async()=>{ L6.thread=await api(`/life/phone/threads/${id}?${cidQ()}`); render(); }).catch(ERR6); };
const smsNew = (to='') => form3('Új SMS', fI('to','Címzett(ek) hívószáma – vesszővel elválasztva',to,'placeholder="NMS-123-4567"')+`<label class="fl">Üzenet</label><textarea class="ta" name="b" maxlength="1000"></textarea>`, 'Küldés', async f=>{
  const r=await P3('/life/phone/sms',{characterId:LIVE.char.id,to:f.to.split(',').map(s=>s.trim()).filter(Boolean),body:f.b,clientId:newKey()}); L6.tab.tel='uzenetek'; await re6('th'); if(r.threadId){ L6.thread=await api(`/life/phone/threads/${r.threadId}?${cidQ()}`); render(); } return 'Elküldve.'; }, 'send');
A.l6SmsNew = () => smsNew(); A.l6SmsTo = el => smsNew(el.dataset.k);
A.l6Contact = () => form3('Új névjegy', fI('n','Név (IC)','')+fI('num','Hívószám','','placeholder="NMS-123-4567"'), 'Mentés', async f=>{ await P3('/life/phone/contacts',{characterId:LIVE.char.id,name:f.n,number:f.num.trim()}); re6('ct'); return 'Névjegy mentve.'; }, 'users');
A.l6CtDel = el => P3(`/life/phone/contacts/${el.dataset.id}/remove`,{characterId:LIVE.char.id}).then(()=>re6('ct')).catch(ERR6);
A.l6Call = el => { const go=n=>P3('/life/phone/call',{characterId:LIVE.char.id,to:n}).then(r=>{ toast(r.status==='UNAVAILABLE'?'A hanghívás jelenleg nem elérhető – a hívás a híváslistában rögzült.':`Hívás: ${r.status}`, r.status==='UNAVAILABLE'?'info':'ok'); re6('calls'); }).catch(ERR6);
  if(el.dataset.k) return go(el.dataset.k); form3('Hívás', fI('n','Hívószám',''), 'Hívás', async f=>{ await go(f.n.trim()); }, 'phone'); };
A.l6PhPay = () => form3('Utalás telefonszámra', fI('to','Kedvezményezett hívószáma','')+fI('a','Összeg (NFt)','','inputmode="numeric"')+fI('ref','Közlemény',''), 'Utalás', async f=>{
  const a=parseAmt(f.a); if(!(a>0)) throw new Error('Adj meg összeget.'); await P3('/life/phone/bank/transfer',{characterId:LIVE.char.id,to:f.to.trim(),amount:String(a),reference:f.ref||undefined,idempotencyKey:newKey()}); await loadEco(); return `Elutalva: ${money(a)}`; }, 'send');
A.l6App = async el => { try{ const r=await api(`/life/phone/apps/${el.dataset.k}?${cidQ()}`); const items=r.items||r.postings||r.listings||r.businesses||[];
  modal({map:'Térkép',jobs:'Állások',market:'Piactér',business:'Cégem',gov:'Ügyfélkapu'}[el.dataset.k], items.length?`<div style="max-height:420px;overflow:auto">${items.slice(0,40).map(x=>`<div class="row">${I('right')}${esc(x.name||x.title||x.public_id||x.id||'')}<b>${esc(x.district||x.price&&money(N(x.price))||x.status||x.type||'')}</b></div>`).join('')}</div>`:`<pre style="white-space:pre-wrap;font-size:12px;color:var(--muted)">${esc(JSON.stringify(r,null,1).slice(0,1500))}</pre>`, [{t:'Bezárás',fn:()=>true}], {icon:'phone',wide:true}); }catch(e){ ERR6(e); } };
A.l6Taxi = () => form3('Taxi rendelése', fI('from','Honnan (cím / helyszín)','')+fI('to','Hova',''), 'Rendelés', async f=>{ const r=await P3('/life/phone/taxi',{characterId:LIVE.char.id,from:f.from,to:f.to}); return `Taxi megrendelve (${r.id||r.publicId||''}). Egy szolgálatban lévő taxis fogadja el.`; }, 'car');

/* ---------------- Valós idejű események (WS) ---------------- */
{ const _ws=cxOnWs; cxOnWs = m => {
  if(m && m.t==='event' && m.type==='phone.sms'){ const who=m.fromName||m.from;
    toast(`SMS – ${who}: ${String(m.body||'').slice(0,80)}`,'info'); cxBrowserNotify({title:`SMS: ${who}`,body:String(m.body||'').slice(0,120),link:'#telefon'});
    if(L6.d.th){ L6.d.ph&&(L6.d.ph.unreadSms=(L6.d.ph.unreadSms||0)+1); }
    if(cur()==='telefon'){ if(L6.thread&&L6.thread.id===m.thread){ api(`/life/phone/threads/${m.thread}?${cidQ()}`).then(t=>{ L6.thread=t; render(); }); } else re6('th'); } else L6.d.th=null;
    return; }
  if(m && m.t==='event' && m.type==='phone.call'){ toast(`Bejövő hívás: ${m.from} – a hanghívás nem elérhető, a hívás a híváslistában rögzült.`,'info'); L6.d.calls=null; return; }
  if(m && m.t==='event' && /^life\./.test(m.type||'')){ L6.d.v=null; if(['elet','egeszseg'].includes(cur())&&!$('#ov.open')) render(); return; }
  return _ws(m); }; }

/* ---------------- OWNER: LIFE irányítás ---------------- */
async function lifeAdmLoad(d){
  const t=L6.tab.life;
  d.lf_ov=await api('/owner/life/overview');
  if(t==='mod') d.lf_mod=(await api('/owner/life/modules')).items;
  if(t==='kat'){ d.lf_cat=await api('/owner/life/catalogs'); d.lf_catSel=d.lf_catSel||Object.keys(d.lf_cat)[0]; d.lf_catRows=(await api(`/owner/life/catalogs/${d.lf_catSel}`)).items; }
  if(t==='eszk') d.lf_as=(await api('/owner/life/assets')).items;
  if(t==='hal') d.lf_pd=(await api('/owner/life/permadeath')).items;
  if(t==='ert') d.lf_rv=(await api('/owner/life/reviews/flagged')).items;
  if(t==='nap') d.lf_aud=(await api('/owner/life/audit')).items;
}
const MOD_ST = { ACTIVE:['Aktív','g'], DISABLED:['Kikapcsolva','r'], PLANNED:['Tervezett (CORE 7.0+)','b'], ERROR:['Hiba','r'] };
function lifeAdmBody(d){
  const o=d.lf_ov; if(!o) return loading(); const t=L6.tab.life;
  const top=`<div class="grid g4">${stat('heart','Követett karakter',fmt(o.tracked),`${o.downed} eszméletlen · ${o.incapacitated} munkaképtelen`)+stat('food','Fogyasztás (24 ó)',fmt(o.consumed_24h),'')+stat('star','XP-esemény (24 ó)',fmt(o.xp_events_24h),`${fmt(o.xp_24h)} XP · ${fmt(o.xp_blocked_24h)} blokkolt`)+stat('phone','Telefonok / számok',`${o.phones} / ${o.numbers}`,`${o.sms_24h} SMS (24 ó)`)}</div>
    <div class="grid g4 mt">${stat('file','Beiratkozás / bizonyítvány',`${o.enrollments} / ${o.certificates}`,'')+stat('box','Elhelyezett bútor',fmt(o.furniture),'')+stat('users','IC kapcsolat / értékelés',`${o.relationships} / ${o.reviews}`,`${o.flagged_reviews} megjelölt`)+stat('alert','Végleges halál – függőben',o.permadeath_pending,'négy szem elve')}</div>`
    + tabs6('life',[['att','Áttekintés','home'],['mod','Modulok (SDK)','layers'],['kat','Katalógusok','list'],['eszk','Magyar eszközkatalógus','flag'],['hal','Végleges halál','alert'],['ert','Értékelések','star'],['nap','LIFE napló','file']]);
  let b='';
  if(t==='att') b=`<div class="panel mt"><div class="ph">${I('gear','gi')} Műveletek</div><div class="pb" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-a="lfTick">${I('refresh')}LIFE ütem futtatása most</button><button class="btn" data-a="lfBill">${I('coins')}Közüzemi elszámolás (havi)</button><button class="btn" data-a="lfCrim">${I('lock')}Bűnözői hírnév betekintés (auditált)</button></div>
    <div class="hint" style="margin:0 16px 14px">Az életviteli ütemek, szorzók és határok a Gazdasági szabályozás → „Életvitel” csoportjaiban állíthatók (indoklással, naplózva).</div></div>`;
  if(t==='mod') b=d.lf_mod?`<div class="panel mt">${tbl3(['Modul','Verzió','Állapot','Függőségek','Függők',''],d.lf_mod.map(m=>`<tr><td><b>${esc(m.name)}</b><br><small>${esc(m.id)}</small></td><td>${esc(m.version)}</td><td>${tg(MOD_ST[m.status]||[m.status,''])}${m.loaded?'':' <small>nincs betöltve</small>'}</td><td><small>${Object.entries(m.dependencies||{}).map(([k,v])=>`${esc(k)} ${esc(v)}`).join(', ')||'—'}</small></td><td><small>${(m.dependents||[]).length}</small></td>
      <td class="r nw">${m.status==='ACTIVE'&&!m.builtin?'':''}${m.status==='ACTIVE'&&m.id!=='core.sdk'?`<button class="btn sm red" data-a="lfModSt" data-id="${m.id}" data-k="DISABLED">Kikapcsolás</button>`:''}${m.status==='DISABLED'?`<button class="btn sm gold" data-a="lfModSt" data-id="${m.id}" data-k="ACTIVE">Bekapcsolás</button>`:''}${Object.keys(m.configSchema||{}).length?` <button class="btn sm" data-a="lfModCfg" data-id="${m.id}">${I('gear')}</button>`:''}</td></tr>`))}<div class="hint" style="margin:0 16px 14px">Függő modullal rendelkező modul nem kapcsolható ki; a tervezett (CORE 7.0+) modulok nem kapcsolhatók be, amíg nincs implementációjuk. A modulok nem férnek hozzá közvetlenül az adatbázishoz és a főkönyvhöz.</div></div>`:loading();
  if(t==='kat') b=d.lf_cat?`<div class="tabs mt">${Object.keys(d.lf_cat).map(k=>`<button class="${k===d.lf_catSel?'on':''}" data-a="lfCat" data-k="${k}">${esc(k)}</button>`).join('')}</div><div class="panel">${(()=>{ const c=d.lf_cat[d.lf_catSel], fs=Object.keys(c.fields);
      return tbl3([c.key].concat(fs).concat(['']),(d.lf_catRows||[]).map(r=>`<tr><td><b>${esc(r[c.key])}</b></td>${fs.map(f=>`<td><small>${esc(typeof r[f]==='object'&&r[f]!==null?JSON.stringify(r[f]):r[f])}</small></td>`).join('')}<td class="r"><button class="btn sm" data-a="lfCatEd" data-k="${esc(r[c.key])}">${I('edit')}</button></td></tr>`)); })()}</div>`:loading();
  if(t==='eszk') b=d.lf_as?`<div class="panel mt"><div class="ph">${I('flag','gi')} Magyarosítási eszközkatalógus <button class="btn sm gold" style="margin-left:auto" data-a="lfAsNew">${I('plus')}Új elem</button></div>${tbl3(['Azonosító','Kategória','Név','Eredeti hivatkozás','Licenc','Fejlesztés','Integráció',''],d.lf_as.map(a=>`<tr><td><small>${esc(a.id)}</small></td><td>${esc(a.categoryName||a.category)}</td><td><b>${esc(a.nameHu)}</b><br><small>${esc(a.plannedAsset||'')}</small></td><td>${a.originalRef?`${esc(a.originalRef)} ${a.originalRefVerified?'<span class="tag g">igazolt</span>':''}`:'<span class="tag">nincs (nem igazolt)</span>'}</td><td>${esc(a.licenseStatus)}</td><td>${esc(a.devStatus)}</td><td>${esc(a.integrationStatus)}</td><td class="r"><button class="btn sm" data-a="lfAsEd" data-id="${a.id}">${I('edit')}</button></td></tr>`))}
      <div class="hint" style="margin:0 16px 14px">Nem létező GTA VI modell- vagy objektumazonosító nem rögzíthető: eredeti hivatkozás csak igazolt forrással, „Integrálva” állapot csak igazolt hivatkozással menthető. Valós márkák, logók és cégarculatok nem használhatók.</div></div>`:loading();
  if(t==='hal') b=d.lf_pd?`<div class="panel mt"><div class="ph">${I('alert','gi')} Végleges karakterhalál (CK) <button class="btn sm red" style="margin-left:auto" data-a="lfPdNew">${I('plus')}Kérelem</button></div>${tbl3(['Azonosító','Karakter','Indoklás','Kérte','Állapot',''],d.lf_pd.map(r=>`<tr><td><small>${esc(r.id)}</small></td><td>${esc(r.name)} <small>${esc(r.character)}</small></td><td><small>${esc(r.reason)}</small>${r.playerConsent?' <span class="tag g">hozzájárult</span>':''}</td><td>${esc(r.requester||'')}<br><small>${dt(r.at)}</small></td><td>${esc({REQUESTED:'Jóváhagyásra vár',APPROVED:'Jóváhagyva',REJECTED:'Elutasítva',EXECUTED:'Végrehajtva'}[r.status]||r.status)}${r.decider?`<br><small>döntött: ${esc(r.decider)}</small>`:''}</td>
      <td class="r nw">${r.status==='REQUESTED'?`<button class="btn sm gold" data-a="lfPdDec" data-id="${r.id}" data-v="1">Jóváhagyás</button> <button class="btn sm" data-a="lfPdDec" data-id="${r.id}" data-v="0">Elutasítás</button>`:''}${r.status==='APPROVED'?`<button class="btn sm red" data-a="lfPdExec" data-id="${r.id}">Végrehajtás</button>`:''}</td></tr>`),'Nincs kérelem.')}
      <div class="hint" style="margin:0 16px 14px">Négy szem elve: a kérelmező nem hagyhatja jóvá a saját kérelmét. A játékos hozzájárulása kötelező. A vagyon nem törlődik – a hagyaték a végrendelet / örökösök szerint kerül szétosztásra a főkönyvön.</div></div>`:loading();
  if(t==='ert') b=d.lf_rv?`<div class="panel mt">${tbl3(['Értékelő','Alany','Szempont','Pont','Ok',''],d.lf_rv.map(r=>`<tr><td>${esc(r.reviewer)}</td><td><small>${esc(r.subject_type)}</small></td><td>${esc(r.dimension)}</td><td>${r.rating}</td><td><small>${esc(r.flag_reason||'')}${r.comment?' · '+esc(r.comment.slice(0,80)):''}</small></td><td class="r">${r.hidden?'<span class="tag">elrejtve</span>':`<button class="btn sm red" data-a="lfRvHide" data-id="${r.id}">Elrejtés</button>`}</td></tr>`),'Nincs megjelölt értékelés.')}</div>`:loading();
  if(t==='nap') b=d.lf_aud?`<div class="panel mt">${tbl3(['Időpont','Művelet','Cél','Végezte','Részletek'],d.lf_aud.map(a=>`<tr><td class="nw">${dt(a.created_at)}</td><td>${esc(a.action)}</td><td><small>${esc(a.target_type||'')} ${esc(a.target_id||'')}</small></td><td>${esc(a.username||'')}</td><td><small>${esc(JSON.stringify(a.data||{}).slice(0,160))}</small></td></tr>`))}</div>`:loading();
  return top+b;
}
const lfDo = async (p,b,msg,m='POST') => { await api(p,{method:m,body:b}); ADM.loadedFor=0; await admLoad(); return msg; };
A.lfTick = () => P3('/owner/life/tick',{}).then(r=>toast('LIFE ütem lefutott: '+esc(JSON.stringify(r).slice(0,140)))).catch(ERR6);
A.lfBill = () => form3('Közüzemi elszámolás', fI('p','Időszak (ÉÉÉÉ-HH)',new Date().toISOString().slice(0,7))+reason3+'<div class="hint">Csak akkor terhel, ha a közüzemi számlázás be van kapcsolva. Időszakonként egyszer fut (idempotens).</div>', 'Futtatás', async f=>{ const r=await P3('/owner/life/utilities/bill',{period:f.p,reason:f.reason}); return 'Elszámolás: '+JSON.stringify(r).slice(0,160); }, 'coins');
A.lfCrim = () => form3('Bűnözői hírnév – bizalmas betekintés', charIn('c','Karakter azonosítója')+reason3+'<div class="hint">Csak a tulajdonos láthatja; minden betekintés indoklással az audit-naplóba kerül.</div>', 'Betekintés', async f=>{ const r=await P3('/owner/life/criminal-reputation/view',{character:f.c.trim().toUpperCase(),reason:f.reason}); return `Pontszám: ${r.score} · szint: ${r.tier}`; }, 'lock');
A.lfModSt = el => form3(`Modul: ${el.dataset.id}`, reason3, el.dataset.k==='ACTIVE'?'Bekapcsolás':'Kikapcsolás', f=>lfDo(`/owner/life/modules/${el.dataset.id}/status`,{status:el.dataset.k,reason:f.reason},'Modul állapota módosítva.'), 'layers');
A.lfModCfg = el => { const m=ADM.data.lf_mod.find(x=>x.id===el.dataset.id), sc=m.configSchema||{};
  form3(`Modul konfiguráció: ${m.name}`, Object.entries(sc).map(([k,s])=>fI('c_'+k,`${s.label||k}${s.min!=null?` (${s.min}–${s.max})`:''}`,m.config&&m.config[k]!=null?m.config[k]:s.default)).join('')+reason3, 'Mentés', f=>{ const config={}; for(const [k,s] of Object.entries(sc)){ const v=f['c_'+k]; config[k]=s.type==='int'?parseInt(v,10):s.type==='num'?Number(v):s.type==='bool'?v==='true'||v==='1':v; }
    return lfDo(`/owner/life/modules/${m.id}/config`,{config,reason:f.reason},'Konfiguráció mentve.'); }, 'gear'); };
A.lfCat = el => { ADM.data.lf_catSel=el.dataset.k; ADM.loadedFor=0; admLoad(); };
A.lfCatEd = el => { const d=ADM.data, c=d.lf_cat[d.lf_catSel], row=d.lf_catRows.find(r=>String(r[c.key])===el.dataset.k);
  form3(`${d.lf_catSel}: ${el.dataset.k}`, Object.entries(c.fields).map(([f,s])=>fI('f_'+f,`${f}${s.min!=null?` (${s.min}–${s.max})`:''}`,typeof row[f]==='object'&&row[f]!==null?JSON.stringify(row[f]):row[f])).join('')+reason3, 'Mentés', f=>{ const values={};
    for(const [k,s] of Object.entries(c.fields)){ const v=f['f_'+k]; const old=row[k]; let nv=s.t==='int'?parseInt(v,10):s.t==='num'?Number(v):s.t==='bool'?(v==='true'||v==='1'):s.t==='json'?JSON.parse(v||'{}'):v; if(JSON.stringify(nv)!==JSON.stringify(old)) values[k]=nv; }
    if(!Object.keys(values).length) throw new Error('Nincs változás.');
    return lfDo(`/owner/life/catalogs/${d.lf_catSel}/${encodeURIComponent(el.dataset.k)}`,{values,reason:f.reason},'Katalógus frissítve.','PATCH'); }, 'edit', true); };
const AS_CATS=[['TAXI','Taxi'],['BUSZ','Busz'],['VILLAMOS','Villamos'],['RENDORAUTO','Rendőrautó'],['MENTOAUTO','Mentőautó'],['TUZOLTOAUTO','Tűzoltóautó'],['CEGES_JARMU','Céges jármű'],['UTCATABLA','Utcatábla'],['REKLAM','Reklámfelület'],['EPULET','Épülethomlokzat'],['EGYENRUHA','Egyenruha'],['EGYEB','Egyéb']];
A.lfAsNew = () => form3('Új eszköz a magyarosítási katalógusba', fS('cat','Kategória',AS_CATS,'TAXI')+fI('n','Magyar megnevezés','')+fI('pa','Tervezett eszköz / módosítás','')+fI('loc','Helyszín (opcionális)','')+reason3+'<div class="hint">Eredeti játékbeli hivatkozást csak igazolt forrással lehet rögzíteni (szerkesztésnél).</div>', 'Létrehozás', f=>lfDo('/owner/life/assets',{category:f.cat,nameHu:f.n,plannedAsset:f.pa||undefined,location:f.loc||undefined,reason:f.reason},'Elem létrehozva.'), 'flag');
A.lfAsEd = el => { const a=ADM.data.lf_as.find(x=>x.id===el.dataset.id);
  form3(`Eszköz: ${a.nameHu}`, fS('dev','Fejlesztési állapot',[['OTLET','Ötlet'],['TERVEZETT','Tervezett'],['FEJLESZTES','Fejlesztés alatt'],['KESZ','Kész'],['ELVETVE','Elvetve']],a.devStatus)
    +fS('int','Integráció',[['MODDING_NEM_ELERHETO','Modding nem elérhető'],['NEM_INTEGRALT','Nem integrált'],['TESZT','Tesztelés'],['INTEGRALVA','Integrálva (igazolt hivatkozás kell)']],a.integrationStatus)
    +fS('lic','Licenc',[['SAJAT_MUNKA','Saját munka'],['LICENCELT','Licencelt'],['ENGEDELYRE_VAR','Engedélyre vár'],['NEM_HASZNALHATO','Nem használható']],a.licenseStatus)
    +fI('ref','Eredeti játékbeli hivatkozás (csak igazolt!)',a.originalRef||'')+fI('src','Hivatkozás forrása (dokumentáció / URL)',a.originalRefSource||'')+`<label class="fl"><input type="checkbox" name="ver" ${a.originalRefVerified?'checked':''}> A hivatkozás ellenőrzött, valós forrásból származik</label>`
    +fI('notes','Megjegyzés',a.notes||'')+reason3, 'Mentés', f=>lfDo(`/owner/life/assets/${a.id}`,{devStatus:f.dev,integrationStatus:f.int,licenseStatus:f.lic,originalRef:f.ref||null,originalRefSource:f.src||null,originalRefVerified:!!f.ver,notes:f.notes,reason:f.reason},'Mentve.','PATCH'), 'edit', true); };
A.lfPdNew = () => form3('Végleges karakterhalál – kérelem', charIn('c','Karakter azonosítója')+`<label class="fl">Indoklás (legalább 20 karakter)</label><textarea class="ta" name="r"></textarea><label class="fl"><input type="checkbox" name="pc"> A játékos kifejezett hozzájárulása rögzítve (ticket / interjú)</label>`, 'Kérelem rögzítése', f=>{
  if(!f.pc) throw new Error('A játékos hozzájárulása kötelező.'); return lfDo('/owner/life/permadeath',{character:f.c.trim().toUpperCase(),reason:f.r,playerConsent:true},'Kérelem rögzítve – egy másik adminisztrátornak kell jóváhagynia.'); }, 'alert');
A.lfPdDec = el => form3(el.dataset.v==='1'?'Jóváhagyás':'Elutasítás', fI('n','Megjegyzés',''), 'Döntés', f=>lfDo(`/owner/life/permadeath/${el.dataset.id}/decide`,{approve:el.dataset.v==='1',note:f.n||undefined},'Döntés rögzítve.'), 'check');
A.lfPdExec = el => confirmBox('Végrehajtás','A karakter véglegesen elhunytnak minősül; a hagyaték a végrendelet / örökösök szerint kerül szétosztásra. Ez nem vonható vissza.', ()=>{ lfDo(`/owner/life/permadeath/${el.dataset.id}/execute`,{},'').then(()=>toast('Végrehajtva – hagyaték szétosztva.')).catch(ERR6); return true; }, 'red', 'Végrehajtás');
A.lfRvHide = el => form3('Értékelés elrejtése', reason3, 'Elrejtés', f=>lfDo(`/owner/life/reviews/${el.dataset.id}/hide`,{reason:f.reason},'Elrejtve.'), 'x');

/* ---------------- CORE 5.1: Állam fül – késedelmes bírságok és aláírókulcsok ---------------- */
{ const _l=allamLoad, _b=allamBody;
  allamLoad = async d => { await _l(d); try{ d.st_od=await api('/owner/state/fines/overdue/preview'); d.st_odr=(await api('/owner/state/fines/overdue/runs').catch(()=>({items:[]}))).items; d.st_keys=await api('/owner/state/signing-keys'); }catch(e){ d.st_od=d.st_od||null; } };
  allamBody = d => { const base=_b(d); if(!d.st_inst) return base; const od=d.st_od, k=d.st_keys;
    return base + (od?`<div class="panel mt"><div class="ph">${I('alert','gi')} Késedelmes bírságok <span class="sub" style="margin-left:auto">${od.config.overdue?'<span class="tag g">Késedelmi jelölés be</span>':'<span class="tag">Késedelmi jelölés ki</span>'} ${od.config.collect?'<span class="tag o">Behajtás be</span>':'<span class="tag">Behajtás ki</span>'}</span></div>
      <div class="pb"><div class="grid g4">${stat('list','Érintett bírság',od.summary.total,'')+stat('clock','Késedelmesnek jelölendő',od.summary.markOverdue,`${od.config.grace} nap türelmi idő`)+stat('coins','Behajtandó',od.summary.collect,`+${od.config.bps/100}% pótlék`)+stat('alert','Fedezethiány',od.summary.insufficient,'')}</div></div>
      ${tbl3(['Bírság','Karakter','>Összeg','>Pótlék','>Összesen','Esedékes','Művelet'],od.items.slice(0,50).map(x=>`<tr><td><small>${esc(x.publicId)}</small></td><td>${esc(x.name)} <small>${esc(x.character)}</small></td><td class="r">${money(N(x.amount))}</td><td class="r">${money(N(x.lateFee))}</td><td class="r"><b>${money(N(x.total))}</b></td><td>${dt(x.dueAt)}</td><td>${esc({MARK_OVERDUE:'Késedelmes jelölés',COLLECT:'Behajtás',INSUFFICIENT_FUNDS:'Fedezethiány – nincs levonás',NONE:'—'}[x.action]||x.action)}</td></tr>`),'Nincs lejárt, fizetetlen bírság.')}
      <div class="pb" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn gold" data-a="stOdRun" ${od.summary.total?'':'disabled'}>${I('check')}Végrehajtás most (indoklással)</button><span class="hint" style="margin:0">Az előnézet nem módosít semmit. A végrehajtás a fenti kapcsolók szerint jár el, és naplózott.</span></div>
      ${d.st_odr&&d.st_odr.length?tbl3(['Futás','Mód','Jelölt','Behajtott','>Összeg','Indoklás'],d.st_odr.slice(0,10).map(r=>`<tr><td>${dt(r.created_at)}</td><td>${esc(r.mode)}</td><td>${r.marked}</td><td>${r.collected}</td><td class="r">${money(N(r.collected_amount))}</td><td><small>${esc(r.reason||'')}</small></td></tr>`)):''}</div>`:'')
    + (k?`<div class="panel mt"><div class="ph">${I('key','gi')} Okmány-aláírókulcsok</div>${tbl3(['Kulcs (kid)','Verzió','Ujjlenyomat','Aktív','>Okmány','>Érvényes'],k.items.map(x=>`<tr><td><b>${esc(x.kid)}</b></td><td>${x.version}</td><td><code>${esc(x.fingerprint)}</code></td><td>${x.active?'<span class="tag g">aktív</span>':'—'}</td><td class="r">${fmt(x.documents)}</td><td class="r">${fmt(x.validDocuments)}</td></tr>`))}
      ${k.missing.length?`<div class="notice-f" style="margin:10px 16px">${I('alert')} Hiányzó kulcsok: ${k.missing.map(m=>`${esc(m.kid)} (${m.documents} okmány)`).join(', ')} – ${esc(k.missing[0].note)}</div>`:''}
      <div class="pb"><button class="btn" data-a="stKeyCheck">${I('shieldc')}Aláírás-önellenőrzés (mintavétel)</button><div class="hint">${esc(k.note)} ${k.configuredViaEnv?'':'Jelenleg a fejlesztői alapkulcs aktív – éles indítás előtt kötelező saját kulcsot beállítani.'}</div></div></div>`:'');
  }; }
A.stOdRun = () => form3('Késedelmes bírságok végrehajtása', reason3, 'Végrehajtás', async f=>{ const r=await P3('/owner/state/fines/overdue/run',{reason:f.reason}); ADM.data.st_inst=null; await admLoad(); return `Kész: ${r.marked} jelölve, ${r.collected} behajtva (${money(N(r.collectedAmount))}).`; }, 'alert');
A.stKeyCheck = () => form3('Aláírás-önellenőrzés', reason3, 'Ellenőrzés', async f=>{ const r=await P3('/owner/state/signing-keys/self-check',{reason:f.reason});
  const rows=(r.items||r.result||[]); return rows.length?rows.map(x=>`${x.kid}: ${x.ok}/${x.checked} rendben${x.failed?`, ${x.failed} HIBÁS`:''}${x.keyUnavailable?`, ${x.keyUnavailable} kulcs nélkül`:''}`).join(' · '):'Nincs ellenőrizhető okmány.'; }, 'shieldc');

/* ---------------- CORE 5.1: push értesítések (hozzájárulással) ---------------- */
const b64u = s => { const p='='.repeat((4-s.length%4)%4), b=atob((s+p).replace(/-/g,'+').replace(/_/g,'/')); return Uint8Array.from([...b].map(c=>c.charCodeAt(0))); };
{ const _bs=PAGES_LIVE.beallitasok; PAGES_LIVE.beallitasok = () => { const h=_bs(); if(L6.push===undefined){ L6.push=null; Promise.all([api('/connect/push/info'),api('/connect/push/devices')]).then(([i,d])=>{ L6.push={info:i,dev:d.devices||[]}; if(cur()==='beallitasok') render(); }).catch(()=>{ L6.push={info:{available:false},dev:[]}; }); }
  const p=L6.push, sup=('serviceWorker' in navigator)&&('PushManager' in window);
  return h + `<div class="panel mt"><div class="ph">${I('bell','gi')} Push értesítések (ezen az eszközön)</div><div class="pb">${!p?'Betöltés…':
    !p.info.available?'<div class="hint" style="margin:0">A szerveren a push értesítés nincs beállítva (VAPID kulcs hiányzik). Az értesítések a megnyitott oldalon továbbra is megjelennek.</div>':
    !sup?'<div class="hint" style="margin:0">Ez a böngésző nem támogatja a push értesítést.</div>':
    `<div class="hint" style="margin-top:0">${esc(p.info.consentText)}</div>
     <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn gold" data-a="pushOn">${I('check')}Hozzájárulok és bekapcsolom</button><button class="btn" data-a="pushTest" ${p.dev.length?'':'disabled'}>${I('send')}Próbaértesítés</button><button class="btn red" data-a="pushOff" ${p.dev.length?'':'disabled'}>${I('x')}Kikapcsolás ezen az eszközön</button></div>
     ${p.dev.length?tbl3(['Eszköz','Hozzájárulás','Utolsó kézbesítés','Hibák'],p.dev.map(x=>`<tr><td><small>${esc(String(x.device||'').slice(0,60))}</small></td><td>${dt(x.consentAt)}</td><td>${dt(x.lastDeliveredAt)}</td><td>${x.failures}</td></tr>`)):''}
     <div class="hint">A privát üzenet tartalma soha nem kerül a push értesítésbe – csak az, hogy új üzenet érkezett. A kategóriák a Connect értesítési beállításaiban szabályozhatók.</div>`}</div></div>`; }; }
A.pushOn = async () => { try{ const p=L6.push; if(Notification.permission!=='granted' && (await Notification.requestPermission())!=='granted') return toast('A böngésző nem engedélyezte az értesítéseket.','bad');
  const reg=await navigator.serviceWorker.ready; const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(p.info.publicKey)});
  await P3('/connect/push/subscribe',{subscription:sub.toJSON(),consent:true,consentText:p.info.consentText}); L6.push=undefined; toast('Push értesítés bekapcsolva ezen az eszközön.'); render(); }catch(e){ ERR6(e); } };
A.pushOff = async () => { try{ const reg=await navigator.serviceWorker.ready, sub=await reg.pushManager.getSubscription(); if(sub){ await P3('/connect/push/unsubscribe',{endpoint:sub.endpoint}); await sub.unsubscribe(); } L6.push=undefined; toast('Push értesítés kikapcsolva.'); render(); }catch(e){ ERR6(e); } };
A.pushTest = () => P3('/connect/push/test',{}).then(r=>toast(r.sent?`Próbaértesítés elküldve (${r.sent} eszköz).`:'Nincs aktív eszköz.')).catch(ERR6);

/* ---------------- CORE 5.1: feltöltés vírusellenőrzése ---------------- */
async function cxWaitScan(j, label){
  if(!j || j.scanStatus!=='PENDING') return j;
  toast(`${label||j.name}: vírusellenőrzés folyamatban…`,'info');
  for(let i=0;i<40;i++){ await new Promise(r=>setTimeout(r,i<5?600:1500));
    const s=await api(`/connect/files/${j.id}/status`).catch(()=>null); if(!s) break;
    if(s.scanStatus!=='PENDING'){ j.scanStatus=s.scanStatus; return j; } }
  return j;
}
cxUpload = async function(files){
  for(const file of files.slice(0,10)){
    const fd=new FormData(); fd.append('purpose','CHAT'); fd.append('file',file);
    const r=await fetch('/api/connect/files',{method:'POST',credentials:'same-origin',headers:LIVE.token?{authorization:'Bearer '+LIVE.token}:{},body:fd});
    const j=await r.json().catch(()=>({})); if(!r.ok){ toast(j.message||'A feltöltés nem sikerült.','bad'); continue; }
    CX.att.push(j); cxAttBox();
    cxWaitScan(j).then(x=>{ if(x.scanStatus==='INFECTED'){ CX.att=CX.att.filter(a=>a!==x); toast(`${x.name}: kártevőt találtunk, a fájlt töröltük.`,'bad'); }
      else if(x.scanStatus==='FAILED'||x.scanStatus==='PENDING') toast(`${x.name}: a vírusellenőrzés nem fejeződött be – a fájl addig nem küldhető el.`,'bad'); cxAttBox(); });
  }
  cxAttBox();
};
const SCAN_TAG = { PENDING:['ellenőrzés…','o'], CLEAN:['ellenőrizve','g'], SKIPPED:['ellenőrzés nélkül (fejlesztői mód)',''], FAILED:['ellenőrzés sikertelen','r'], INFECTED:['fertőzött','r'] };
function cxAttBox(){ const box=$('#cxAtt'); if(box) box.innerHTML=CX.att.map((a,i)=>`<span class="tag">${I(a.kind==='IMAGE'?'eye':'file')}${esc(a.name)} ${a.scanStatus&&a.scanStatus!=='CLEAN'?`<small class="tag ${(SCAN_TAG[a.scanStatus]||['',''])[1]}" style="padding:0 6px">${(SCAN_TAG[a.scanStatus]||[a.scanStatus])[0]}</small>`:''}<button class="ib" data-a="cxAttX" data-id="${i}" style="width:20px;height:20px">${I('x')}</button></span>`).join(''); }
A.cxAttX = el => { CX.att.splice(+el.dataset.id,1); cxAttBox(); };

/* ---------------- friss adat oldalra lépéskor (a gyorsítótár csak az oldalon belüli műveletekhez él) ---------------- */
const L6_PAGE_DATA = { elet:['v','food','ix','home','ixd'], egeszseg:['v'], kepessegek:['sk'], oktatas:['edu'], otthon:['home'], ruhatar:['cl'], kapcsolatok:['rel'], hirnev:['rep'], telefon:['ph','th','ct','calls'] };
window.addEventListener('hashchange', () => { const ks=L6_PAGE_DATA[cur()]; if(!ks) return; ks.forEach(k=>{ L6.d[k]=null; }); L6.thread=null; render(); });
