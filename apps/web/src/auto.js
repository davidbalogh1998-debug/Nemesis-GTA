/* =========================================================
   CORE 10.0 – AUTOMOTIVE: Autóközpont (NEMESIS Vehicle Engine 2.0)
   Oldalak: Járműveim, Állapot, Digitális szervizkönyv, Kereskedés, Használtpiac, Finanszírozás, Biztosítás,
   Szervizfoglalás, Alkatrészkatalógus, Garázsok és parkolás, Statisztika + telefonos appok + tulajdonosi „Autók” fül.
   A meglévő dizájnelemekkel (hero, panel, stat, tbl3, tabs, tag, form3). A fizikai lépések (vezetés, km, sérülés,
   tankolás, kapuáthaladás) csak a játékadapterből érkezhetnek – a web ezeket megjeleníti, nem állítja.
   ========================================================= */
const AU = { cid:null, tab:'jarmu', d:{}, ld:{}, sel:null, cat:'' };
const AU_FUEL = { BENZIN:'Benzin', DIZEL:'Dízel', ELEKTROMOS:'Elektromos', HIBRID:'Hibrid', ARAM:'Áram' };
const AU_COMP = { engine:'Motor', gearbox:'Váltó', brakes:'Fék', tires:'Gumik', battery:'Akkumulátor', body:'Karosszéria' };
const AU_K = { RESZLET:'Részletfizetés', LIZING:'Lízing', BERLES:'Bérlés', ALLAMI_LIZING:'Állami kezdőautó-lízing', TESZTVEZETES:'Tesztvezetés' };
const AU_ST = { ACTIVE:['Aktív','g'], PAID:['Kifizetve','g'], CLOSED:['Lezárt',''], REPOSSESSED:['Visszavéve','r'], DEFAULTED:['Nemteljesítés','r'], PAID_OUT:['Kifizetve','g'], REJECTED:['Elutasítva','r'] };
const auTag = s => tg(AU_ST[s]||[s,'o']);
const auQ = () => 'characterId='+encodeURIComponent(LIVE.char.id);
function auNeed(k, url, pub){
  if(AU.d[k]!==undefined) return AU.d[k];
  if(!AU.ld[k]){ AU.ld[k]=1; api(pub?url:(url.includes('?')?`${url}&${auQ()}`:`${url}?${auQ()}`)).then(r=>{ AU.d[k]=r; }).catch(e=>{ AU.d[k]={__err:errOf(e)}; }).finally(()=>{ delete AU.ld[k]; if(cur()==='auto') render(); }); }
  return undefined;
}
const auRe = (...ks) => { for(const k of ks) delete AU.d[k]; render(); };
const auP = (path, body={}) => P3(`/auto/${path}`, { characterId: LIVE.char.id, ...body });
const auDo = (p, msg, ...ks) => p.then(r=>{ toast(typeof msg==='function'?msg(r):msg); auRe(...ks); return r; }).catch(e=>toast(errOf(e),'bad'));
const auErr = x => x&&x.__err?`<div class="panel"><div class="pb">${esc(x.__err)}</div></div>`:'';
const auBar = (p) => `<div class="bar ${p<35?'rd':p<60?'':'gr'}" style="width:110px;display:inline-block;vertical-align:middle;margin-right:8px"><i style="width:${Math.max(0,Math.min(100,p))}%"></i></div>${Math.round(p)}%`;

{ const _nav=cxNav; cxNav = nav => { const out=_nav(nav); if(!LIVE.char) return out;
  const i=out.findIndex(n=>n[0]==='jarmuvek'); out.splice(i<0?out.length:i+1,0,['auto','Autóközpont','car']); return out; }; }

PAGES_LIVE.auto = () => {
  const c=LIVE.char&&LIVE.char.id; if(AU.cid!==c){ AU.cid=c; AU.d={}; AU.sel=null; }
  const t=AU.tab;
  const head = hero('Autóközpont','Vehicle Engine 2.0 – a km-et, a fogyasztást és a sérülést a játékadapter jelenti; a web csak megjeleníti.',
    `<button class="btn" data-a="auRefresh">${I('refresh')}Frissítés</button>`);
  const tabs = `<div class="tabs">${[['jarmu','Járműveim','car'],['allapot','Állapot és szervizkönyv','list'],['keres','Kereskedés','cart'],['hasznalt','Használtpiac','tag'],['finansz','Finanszírozás','coins'],['bizt','Biztosítás','shield'],['szerviz','Szervizfoglalás','wrench'],['alkatresz','Alkatrészek','box'],['garazs','Garázsok és utak','home'],['stat','Statisztika','trend']]
    .map(([k,n,ic])=>`<button style="display:inline-flex;align-items:center;gap:6px" class="${t===k?'on':''}" data-a="auTab" data-k="${k}">${I(ic)}${n}</button>`).join('')}</div>`;
  let b='';
  const mine = () => auNeed('mine','/auto/vehicles');
  if(t==='jarmu'){ const m=mine(), k=auNeed('keys','/auto/keys'); b = (m===undefined||k===undefined)?loading():(auErr(m)||auJarmu(m,k)); }
  if(t==='allapot'){ const m=mine(); if(m===undefined) b=loading(); else if(auErr(m)) b=auErr(m); else {
    if(!AU.sel&&m.items.length) AU.sel=m.items[0].id;
    const d=AU.sel?auNeed('det:'+AU.sel,`/auto/vehicles/${AU.sel}`):null; b = d===undefined?loading():auAllapot(m,d); } }
  if(t==='keres'){ const cat=auNeed('cat','/auto/catalog'+(AU.cat?`?category=${AU.cat}`:''),true); b = cat===undefined?loading():(auErr(cat)||auKeres(cat)); }
  if(t==='hasznalt'){ const u=auNeed('used','/auto/used',true); b = u===undefined?loading():(auErr(u)||auHasznalt(u)); }
  if(t==='finansz'){ const k=auNeed('contracts','/auto/contracts'); b = k===undefined?loading():(auErr(k)||auFinansz(k)); }
  if(t==='bizt'){ const m=mine(); b = m===undefined?loading():(auErr(m)||auBizt(m)); }
  if(t==='szerviz'){ const m=mine(), p=auNeed('parts','/auto/parts',true); b = (m===undefined||p===undefined)?loading():(auErr(m)||auSzerviz(m,p)); }
  if(t==='alkatresz'){ const p=auNeed('parts','/auto/parts',true); b = p===undefined?loading():(auErr(p)||auAlk(p)); }
  if(t==='garazs'){ const z=auNeed('zones','/auto/parking/zones',true), s=auNeed('stations','/auto/stations',true), m=mine(); b = [z,s,m].includes(undefined)?loading():auGarazs(z,s,m); }
  if(t==='stat'){ const s=auNeed('stats','/auto/stats',true); b = s===undefined?loading():(auErr(s)||auStat(s)); }
  return head+tabs+b;
};

function auJarmu(m,k){
  const v=m.items;
  const tot=v.filter(x=>x.mine).reduce((s,x)=>s+N(x.marketValue),0);
  const top=`<div class="grid g4 mt">${stat('car','Járművek',v.filter(x=>x.mine).length,`${v.filter(x=>!x.mine).length} további kulccsal`)+stat('coins','Becsült piaci érték',money(tot),'kor, km és állapot szerint')
    +stat('key','Érvényes kulcsok',k.items.length,k.items.map(x=>x.kind).filter((x,i,a)=>a.indexOf(x)===i).join(', ')||'—')+stat('alert','Szervizre szorul',v.filter(x=>Object.values(x.condition).some(p=>p<40)).length,'40% alatti alkotóelem')}</div>`;
  const cards=`<div class="grid g3 mt">${v.map(x=>`<div class="panel"><div class="ph">${I('car','gi')} ${esc(x.model.name)} <span class="tag ${x.mine?'g':'b'}" style="margin-left:auto">${x.mine?'Saját':'Kulccsal'}</span></div><div class="pb">
      <div class="row">Rendszám<b>${esc(x.plate)}</b></div><div class="row">Évjárat / km<b>${x.year||'—'} · ${fmt(x.odometerKm)} km</b></div>
      <div class="row">Üzemanyag<b>${x.model.fuelType==='ELEKTROMOS'?`${x.chargeKwh.toFixed(1)} / ${x.model.batteryKwh||'—'} kWh`:`${x.fuelL.toFixed(1)} / ${x.model.tankL} l`} · ${AU_FUEL[x.model.fuelType]||''}</b></div>
      <div class="row">Összállapot<b>${auBar(x.overallPct)}</b></div>
      <div class="row">Központi zár<b>${x.locked?'Zárva':'Nyitva'}</b></div>
      ${x.financeLock?`<div class="row">Terhelés<b><span class="tag y">${esc(x.financeLock)}</span></b></div>`:''}
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">
        <button class="btn sm" data-a="auSel" data-k="${x.id}">${I('list')}Állapot</button>
        ${x.mine?`<button class="btn sm" data-a="auLock" data-k="${x.id}" data-l="${x.locked?0:1}">${I('key')}${x.locked?'Nyitás':'Zárás'}</button>
        <button class="btn sm" data-a="auKey" data-k="${x.id}">${I('key')}Pótkulcs</button>
        <button class="btn sm" data-a="auScrap" data-k="${x.id}">${I('x')}Bontás</button>`:''}
      </div></div></div>`).join('')||'<div class="panel empty">Még nincs járműved. Nézz körül a Kereskedés vagy a Használtpiac fülön.</div>'}</div>`;
  const keys=`<div class="panel mt"><div class="ph">${I('key','gi')} Kulcsaim</div>${tbl3(['Kulcs','Fajta','Rendszám','Érvényes',''],k.items.map(x=>`<tr><td><b>${esc(x.public_id)}</b></td><td>${esc(x.kind)}</td><td>${esc(x.plate)}</td><td>${x.valid_until?dt(x.valid_until):'határozatlan'}</td>
      <td class="r">${x.kind==='POT'?`<button class="btn sm" data-a="auKeyRev" data-k="${x.public_id}">Visszavonás</button>`:''}</td></tr>`),'Nincs kulcsod.')}
    <div class="hint" style="margin:0 16px 14px">Tulajdonosváltáskor (eladás, ajándékozás, visszavétel) minden korábbi kulcs érvényét veszti. Legfeljebb 2 pótkulcs lehet érvényben.</div></div>`;
  return top+cards+keys;
}
function auAllapot(m,d){
  const pick=`<div class="panel mt"><div class="pb" style="display:flex;gap:8px;flex-wrap:wrap">${m.items.map(x=>`<button class="btn sm ${AU.sel===x.id?'gold':''}" data-a="auSel" data-k="${x.id}">${esc(x.plate)} – ${esc(x.model.name)}</button>`).join('')||'Nincs jármű.'}</div></div>`;
  if(!d) return pick; if(d.__err) return pick+auErr(d);
  const comp=`<div class="panel"><div class="ph">${I('chart','gi')} Alkotóelemek</div><div class="pb">${Object.entries(d.condition).map(([k,p])=>`<div class="row">${AU_COMP[k]||k}<b>${auBar(p)}</b></div>`).join('')}
    <div class="row">Olaj (utolsó csere óta)<b>${fmt(d.oilKm)} km</b></div><div class="row">Műszaki vizsga<b>${d.inspectionValidUntil?fd(d.inspectionValidUntil):'nincs'}</b></div>
    <div class="row">Kötelező / casco<b>${d.insuredUntil?fd(d.insuredUntil):'—'} / ${d.cascoUntil?fd(d.cascoUntil):'—'}</b></div></div></div>`;
  const id=`<div class="panel"><div class="ph">${I('file','gi')} Adatlap</div><div class="pb"><div class="row">Típus<b>${esc(d.model.name)}</b></div><div class="row">Rendszám<b>${esc(d.plate)}</b></div><div class="row">Alvázszám<b style="font-family:ui-monospace,monospace;font-size:12px">${esc(d.vin)}</b></div>
    <div class="row">Forgalmi<b>${esc(d.registrationNo||'—')}</b></div><div class="row">Évjárat<b>${d.year||'—'}</b></div><div class="row">Km-óra<b>${fmt(d.odometerKm)} km</b></div><div class="row">Becsült érték<b>${money(N(d.marketValue))}</b></div>
    <div class="row">Platform<b><small>${esc(Object.entries(d.platformMap||{}).map(([k,v])=>`${k}: ${v||'nincs (nem dokumentált)'}`).join(' · '))}</small></b></div></div></div>`;
  const log=`<div class="panel mt"><div class="ph">${I('list','gi')} Digitális szervizkönyv</div>${tbl3(['Dátum','Munka','>Km','Műhely','Alkatrész','>Költség'],(d.serviceLog||[]).map(x=>`<tr><td>${dt(x.at)}</td><td>${esc(x.note||x.kind)}</td><td class="r">${fmt(N(x.odometer_km))}</td><td>${esc(x.workshop||'—')}</td>
      <td><small>${(x.parts||[]).map(p=>`${esc(p.item)}×${p.qty}`).join(', ')||'—'}</small></td><td class="r">${money(N(x.cost))}</td></tr>`),'Még nincs bejegyzés.')}</div>`;
  const acc=`<div class="grid g2 mt"><div class="panel"><div class="ph">${I('alert','gi')} Balesettörténet</div>${tbl3(['Esemény','Dátum','Súlyosság','Forrás',''],(d.accidents||[]).map(a=>`<tr><td><b>${esc(a.public_id)}</b></td><td>${dt(a.at)}</td><td>${a.severity}/5</td><td><small>${esc(a.source)}</small></td>
      <td class="r">${d.mine?`<button class="btn sm" data-a="auClaim" data-k="${a.public_id}">Kárbejelentés</button>`:''}</td></tr>`),'Nincs rögzített baleset.')}</div>
    <div class="panel"><div class="ph">${I('box','gi')} Beépített tuning- és kiegészítő elemek</div>${tbl3(['Hely','Elem','Beépítve'],(d.parts||[]).map(p=>`<tr><td>${esc(p.slot)}</td><td>${esc(p.item_code)}</td><td>${dt(p.installed_at)}</td></tr>`),'Gyári állapot.')}</div></div>`;
  return pick+`<div class="grid g2 mt">${comp}${id}</div>`+log+acc;
}
function auKeres(cat){
  const cats=Object.entries(cat.categories||{});
  const f=`<div class="panel mt"><div class="pb" style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm ${!AU.cat?'gold':''}" data-a="auCat" data-k="">Mind</button>${cats.map(([k,n])=>`<button class="btn sm ${AU.cat===k?'gold':''}" data-a="auCat" data-k="${k}">${esc(n)}</button>`).join('')}</div></div>`;
  const rows=cat.items.map(m=>`<tr><td><b>${esc(m.name)}</b><br><small>${esc(m.code)} · ${esc(m.categoryHu||m.category)}</small></td><td><small>${esc(m.tierHu||m.tier||'')}</small></td><td><small>${AU_FUEL[m.fuelType]||m.fuelType} · ${m.powerKw||'—'} kW · ${m.topSpeed||'—'} km/h${m.fuelType==='ELEKTROMOS'?` · ${m.batteryKwh} kWh`:` · ${m.tankL} l, ${m.consL100} l/100`}</small></td>
    <td><small>${esc(m.licenseClass||'B')} · ${m.licenseStatus==='SAJAT_FIKTIV'?'saját fiktív márka':esc(m.licenseStatus)}</small></td><td><small>FiveM: ${esc((m.platformMap||{}).fivem||'—')}<br>GTA VI: ${(m.platformMap||{}).gta6?esc(m.platformMap.gta6):'nincs dokumentált modell'}</small></td>
    <td class="r nw">${money(N(m.price))}</td><td class="r nw">${m.serviceOnly?'<span class="tag">Csak intézmény</span>':m.dealerSold?`<button class="btn sm gold" data-a="auBuy" data-k="${m.code}" data-n="${esc(m.name)}" data-p="${m.price}">${I('cart')}Vásárlás</button> <button class="btn sm" data-a="auTest" data-k="${m.code}">Tesztvezetés</button> <button class="btn sm" data-a="auRent" data-k="${m.code}">Bérlés</button>`:'<span class="tag">Csak használtan</span>'}</td></tr>`);
  return f+`<div class="panel mt"><div class="ph">${I('cart','gi')} Állami autókereskedés – új járművek</div>${tbl3(['Típus','Kategória','Műszaki adatok','Jogosítvány / licenc','Platform','>Ár',''],rows,'Nincs típus ebben a kategóriában.')}
    <div class="hint" style="margin:0 16px 14px">Minden márka saját, fiktív NEMESIS-márka; valódi márkanév csak igazolt felhasználási joggal kerülhet a katalógusba. GTA VI modellazonosító a hivatalos dokumentáció megjelenéséig nincs megadva.</div></div>
    <div class="panel mt"><div class="pb"><button class="btn" data-a="auStarter">${I('gift')}Állami kezdőautó-program (ha a tulajdonos bekapcsolta)</button></div></div>`;
}
function auHasznalt(u){
  return `<div class="panel mt"><div class="ph">${I('tag','gi')} Használtautó-kereskedés (beszámított és visszavett járművek)</div>${tbl3(['Jármű','Évjárat / km','Állapot','Forrás','>Ár',''],u.items.map(x=>`<tr><td><b>${esc(x.hu_name||`${x.make} ${x.model}`)}</b><br><small>${esc(x.plate)} · ${AU_FUEL[x.fuel_type]||''}</small></td>
    <td>${x.model_year||'—'} · ${fmt(N(x.mileage_km))} km</td><td><small>össz.: ${x.condition_pct}% · motor ${Math.round(x.engine_pct)}% · fék ${Math.round(x.brakes_pct)}% · gumi ${Math.round(x.tires_pct)}%</small></td><td><small>${esc(x.source)}</small></td>
    <td class="r">${money(N(x.price))}</td><td class="r"><button class="btn sm gold" data-a="auUsed" data-k="${x.id}" data-p="${x.price}">${I('cart')}Megveszem</button></td></tr>`),'A készlet üres.')}
    <div class="hint" style="margin:0 16px 14px">Magánszemélyek közötti eladás a meglévő Piactéren történik. Finanszírozással terhelt jármű a szerződés lezárásáig nem hirdethető és nem írható át.</div></div>`;
}
function auFinansz(k){
  return `<div class="panel mt"><div class="ph">${I('coins','gi')} Szerződéseim</div>${tbl3(['Szerződés','Fajta','Jármű','Állapot','>Részlet','Teljesítés','>Hátralék','Következő',''],k.items.map(x=>`<tr><td><b>${esc(x.public_id)}</b></td><td>${AU_K[x.kind]||x.kind}</td><td>${esc(x.plate||'')}</td><td>${auTag(x.status)}${x.missed?`<br><small style="color:var(--red)">${x.missed} elmaradt</small>`:''}</td>
    <td class="r">${money(N(x.installment))}</td><td>${x.paid_periods}/${x.periods}</td><td class="r">${money(N(x.outstanding))}${N(x.late_fees)?`<br><small>+ ${money(N(x.late_fees))} késedelmi</small>`:''}</td><td>${x.next_due_at?dt(x.next_due_at):'—'}</td>
    <td class="r nw">${x.status==='ACTIVE'&&['RESZLET','LIZING','ALLAMI_LIZING'].includes(x.kind)?`<button class="btn sm gold" data-a="auPay" data-k="${x.public_id}">Befizetés</button> ${x.kind==='RESZLET'?`<button class="btn sm" data-a="auPrepay" data-k="${x.public_id}">Előtörlesztés</button>`:`<button class="btn sm" data-a="auBuyout" data-k="${x.public_id}">Kivásárlás</button>`}`:''}${x.status==='ACTIVE'&&x.kind==='BERLES'?`<button class="btn sm" data-a="auReturn" data-k="${x.public_id}">Visszaadás</button>`:''}</td></tr>`),'Nincs szerződésed.')}
    <div class="hint" style="margin:0 16px 14px">A részleteket a rendszer hetente automatikusan beszedi. Fedezethiány esetén a türelmi idő után késedelmi díj jár; a szerződésben rögzített számú elmaradás után a jármű visszavételre kerül. Banki autóhitel a Bank menüben (AUTOHITEL termék) is igényelhető.</div></div>`;
}
function auBizt(m){
  return `<div class="panel mt"><div class="ph">${I('shield','gi')} Biztosítás</div>${tbl3(['Jármű','Kötelező','Casco',''],m.items.filter(x=>x.mine).map(x=>`<tr><td><b>${esc(x.plate)}</b> ${esc(x.model.name)}</td><td>${x.insuredUntil&&new Date(x.insuredUntil)>new Date()?`<span class="tag g">${fd(x.insuredUntil)}-ig</span>`:'<span class="tag r">nincs</span>'}</td>
    <td>${x.cascoUntil&&new Date(x.cascoUntil)>new Date()?`<span class="tag g">${fd(x.cascoUntil)}-ig</span>`:'<span class="tag">nincs</span>'}</td><td class="r nw"><button class="btn sm" data-a="lIns" data-id="${x.id}">Kötelező</button> <button class="btn sm gold" data-a="auCasco" data-k="${x.id}">Casco</button> <button class="btn sm" data-a="auSel" data-k="${x.id}">Kárbejelentés</button></td></tr>`),'Nincs saját járműved.')}
    <div class="hint" style="margin:0 16px 14px">Kárbejelentés csak hiteles forrásból (játékadapter vagy rendőrség) rögzített balesetre tehető, a baleset idején érvényes cascóval, a határidőn belül, eseményenként egyszer. Az önrész a kárérték beállított hányada.</div></div>`;
}
function auSzerviz(m,p){
  return `<div class="panel mt"><div class="ph">${I('wrench','gi')} Szervizfoglalás</div><div class="pb"><div class="hint" style="margin-top:0">Válassz műhelyt (VLL-… cégazonosító) és munkát. A szerelő diagnosztikát végez, árajánlatot küld; a jóváhagyás után a műhely készletéből építi be az alkatrészt. Alkatrész nélkül a munka nem zárható le.</div>
    <button class="btn gold" data-a="auSrv">${I('wrench')}Időpont foglalása</button> <button class="btn" data-a="wfTow">${I('car')}Autómentő hívása</button></div>
    ${tbl3(['Munka','Kötelező alkatrész','Helyreállít'],p.services.filter(s=>!['REPAIR','MAINTENANCE'].includes(s.kind)).map(s=>`<tr><td><b>${esc(s.name)}</b><br><small>${s.kind}</small></td><td><small>${s.parts.map(x=>`${esc(x.item)}×${x.qty}`).join(', ')||'—'}</small></td>
    <td><small>${Object.entries(s.restores).map(([k,v])=>`${AU_COMP[k]||k}: ${v>=100?'100%':'+'+v+'%'}`).join(', ')||(s.slot?`beépítési hely: ${s.slot}`:'—')}${s.oil?' · olajcsere':''}</small></td></tr>`))}</div>`;
}
function auAlk(p){
  return `<div class="panel mt"><div class="ph">${I('box','gi')} Alkatrészkatalógus</div>${tbl3(['Kód','Megnevezés','>Alapár'],p.parts.map(x=>`<tr><td>${esc(x.code)}</td><td>${esc(x.name)}</td><td class="r">${money(N(x.basePrice))}</td></tr>`))}
    <div class="hint" style="margin:0 16px 14px">Az alkatrészek valódi virtuális cikkek: NPC-importból vagy gyártásból kerülnek a műhelyek raktárába, a B2B-beszerzésen keresztül. A bontók a forgalomból kivont járművekből bontott alkatrészt nyernek.</div></div>`;
}
function auGarazs(z,s,m){
  const zones=`<div class="panel"><div class="ph">${I('home','gi')} Parkolási zónák</div>${tbl3(['Zóna','>Óradíj','Férőhely',''],(z.items||[]).map(x=>`<tr><td><b>${esc(x.name)}</b><br><small>${esc(x.code)}</small></td><td class="r">${money(N(x.hourly_fee))}</td><td>${x.capacity}</td>
    <td class="r nw"><button class="btn sm" data-a="auPark" data-k="${x.code}">Parkolás</button> <button class="btn sm" data-a="auPermit" data-k="${x.code}">Bérlet</button></td></tr>`),'Nincs zóna.')}
    <div class="pb"><button class="btn sm" data-a="auParkStop">${I('clock')}Parkolás befejezése</button> <button class="btn sm" data-a="lPark" data-id="${(m.items[0]||{}).id||''}">${I('home')}Saját garázs (Ingatlan)</button></div></div>`;
  const roads=`<div class="panel"><div class="ph">${I('map','gi')} Autópálya és útdíj</div><div class="pb"><div class="hint" style="margin-top:0">Az áthaladást a játékbeli kapu jelenti. Érvényes matrica nélkül a díj automatikusan levonódik; fedezethiány esetén pótdíjas tartozás keletkezik.</div>
    <button class="btn gold" data-a="auVig">${I('ticket')}Matrica vásárlása</button> <button class="btn" data-a="auToll">${I('coins')}Útdíjtartozás rendezése</button></div></div>`;
  const st=`<div class="panel mt"><div class="ph">${I('fuel','gi')} Kutak és töltők</div>${tbl3(['Állomás','Üzemeltető','Árak','Készlet','Töltő'],(s.items||[]).map(x=>`<tr><td><b>${esc(x.name)}</b><br><small>${esc(x.code)}</small></td><td>${esc(x.operator)}</td><td><small>${Object.entries(x.prices).map(([f,p])=>`${AU_FUEL[f]||f}: ${money(N(p))}`).join('<br>')}</small></td>
    <td><small>${Object.entries(x.stock||{}).map(([f,v])=>`${AU_FUEL[f]||f}: ${fmt(Math.round(v.liters))} l`).join('<br>')||'—'}</small></td><td>${x.ev_kw?`${x.ev_kw} kW`:'—'}</td></tr>`),'Nincs kút.')}
    <div class="hint" style="margin:0 16px 14px">Tankolni a játékban, a kútnál lehet (adapter-esemény). Az ár a kút készletétől függ; a játékos-üzemeltetésű kutak saját készletből, saját árréssel értékesítenek.</div></div>`;
  return `<div class="grid g2 mt">${zones}${roads}</div>`+st;
}
function auStat(s){
  const r=(rows,cols)=>tbl3(cols.map(c=>c[0]),(rows||[]).map(x=>`<tr>${cols.map(c=>`<td${c[0].startsWith('>')?' class="r"':''}>${esc(String(x[c[1]]??''))}</td>`).join('')}</tr>`));
  return `<div class="grid g2 mt"><div class="panel"><div class="ph">${I('car','gi')} Járműállomány kategóriánként</div>${r(s.byCategory,[['Kategória','category'],['>Db','n'],['>Átlag km','avg_km'],['>Átlag állapot %','avg_condition']])}</div>
    <div class="panel"><div class="ph">${I('fuel','gi')} Üzemanyag (30 nap)</div>${r(s.fuel30d,[['Fajta','fuel'],['>Mennyiség','qty'],['>Bevétel NFt','total']])}${r(s.byFuel,[['Hajtás','fuel_type'],['>Db','n']])}</div></div>
    <div class="grid g2 mt"><div class="panel"><div class="ph">${I('coins','gi')} Finanszírozás</div>${r(s.contracts,[['Fajta','kind'],['Állapot','status'],['>Db','n'],['>Hátralék','outstanding']])}</div>
    <div class="panel"><div class="ph">${I('shield','gi')} Kárügyek</div>${r(s.claims,[['Állapot','status'],['>Db','n'],['>Kifizetve','paid']])}<div class="pb"><small>Balesetek (30 nap): ${(s.accidents30d[0]||{}).n||0} · használt készlet: ${(s.usedStock[0]||{}).listed||0} db</small></div></div></div>`;
}

/* ---------------- műveletek ---------------- */
A.auTab = el => { AU.tab=el.dataset.k; render(); };
A.auRefresh = () => { AU.d={}; render(); };
A.auCat = el => { AU.cat=el.dataset.k; delete AU.d.cat; render(); };
A.auSel = el => { AU.sel=el.dataset.k; AU.tab='allapot'; delete AU.d['det:'+AU.sel]; render(); };
A.auLock = el => auDo(auP(`vehicles/${el.dataset.k}/lock`,{locked:el.dataset.l==='1'}), el.dataset.l==='1'?'Lezárva.':'Kinyitva.','mine');
A.auKey = el => form3('Pótkulcs készítése', fI('to','Kinek (NB-…, üresen: magadnak)','')+'<div class="hint">A pótkulcs díja a beállított kulcsmásolási díj; legfeljebb 2 pótkulcs lehet érvényben.</div>', 'Készítés',
  async f=>{ const r=await auP(`vehicles/${el.dataset.k}/keys`,{to:f.to||undefined,idempotencyKey:newKey()}); auRe('keys'); return `Pótkulcs: ${r.key}.`; }, 'key');
A.auKeyRev = el => auDo(auP(`keys/${el.dataset.k}/revoke`), 'Kulcs visszavonva.','keys','mine');
A.auScrap = el => form3('Jármű bontása', fI('y','Bontó cég (VLL-…, üresen: állami roncsátvétel)','')+fI('s','Bontó telephely azonosítója (ha céget adtál meg)','')+'<div class="hint">A jármű véglegesen kikerül a forgalomból. Körözött vagy finanszírozással terhelt jármű nem bontható.</div>', 'Bontás',
  async f=>{ const r=await auP(`vehicles/${el.dataset.k}/scrap`,{scrapyard:f.y||undefined,siteId:f.s||undefined,idempotencyKey:newKey()}); auRe('mine'); return `Bontva – roncsérték: ${money(N(r.paid||r.value||0))}.`; }, 'x');
A.auBuy = el => form3(`Vásárlás: ${el.dataset.n}`, `<div class="row">Listaár<b>${money(N(el.dataset.p))}</b></div>`+fS('f','Fizetés',[['','Készpénz / bankszámla'],['RESZLET','Részletfizetés'],['LIZING','Lízing (a kereskedés tulajdonában marad)']],'')+fI('p','Futamidő (hét, finanszírozásnál)','26','inputmode="numeric"')+fI('d','Önrész (NFt, finanszírozásnál)','')+fI('t','Beszámított jármű (azonosító, opcionális)','')+fI('b','Céges flotta – cégazonosító (opcionális)','')+fI('c','Szín (opcionális)',''), 'Vásárlás',
  async f=>{ const body={modelCode:el.dataset.k,idempotencyKey:newKey(),color:f.c||undefined,tradeIn:f.t||undefined,businessId:f.b||undefined}; if(f.f) body.financing={kind:f.f,periods:parseInt(f.p,10),downPayment:f.d||'0'};
    const r=await auP('dealer/buy',body); auRe('mine','keys','contracts'); return `Megvásárolva: ${r.plate}${r.contract?` · szerződés ${r.contract}, heti ${money(N(r.installment))}`:''}.`; }, 'cart', true);
A.auUsed = el => form3('Használt jármű vásárlása', `<div class="row">Ár<b>${money(N(el.dataset.p))}</b></div>`+fS('f','Fizetés',[['','Teljes vételár'],['RESZLET','Részletfizetés']],'')+fI('p','Futamidő (hét)','26','inputmode="numeric"')+fI('d','Önrész (NFt)','')+fI('t','Beszámított jármű (opcionális)',''), 'Vásárlás',
  async f=>{ const body={idempotencyKey:newKey(),expectedPrice:el.dataset.p,tradeIn:f.t||undefined}; if(f.f) body.financing={kind:f.f,periods:parseInt(f.p,10),downPayment:f.d||'0'}; const r=await auP(`used/${el.dataset.k}/buy`,body); auRe('used','mine','keys','contracts'); return `Megvásárolva: ${r.plate||''}.`; }, 'cart');
A.auTest = el => auDo(auP('test-drive',{modelCode:el.dataset.k}), r=>`Tesztvezetés: ${r.plate||''} – ideiglenes kulcs ${r.validUntil?dt(r.validUntil)+'-ig':''}. A járművet a játékban, a kereskedésnél veheted át.`,'keys','mine');
A.auRent = el => form3('Bérlés', fI('d','Napok száma','3','inputmode="numeric"')+'<div class="hint">A bérleti díj és a kaució előre terhelődik; a visszaadáskor a motor- és karosszériasérülés a kaucióból kerül levonásra.</div>', 'Bérlés',
  async f=>{ const r=await auP('rent',{modelCode:el.dataset.k,days:parseInt(f.d,10),idempotencyKey:newKey()}); auRe('contracts','mine','keys'); return `Bérelve: ${r.plate||''} (${r.contract||''}).`; }, 'car');
A.auReturn = el => auDo(auP(`rent/${el.dataset.k}/return`), r=>`Visszaadva${r.refund?` – visszajár: ${money(N(r.refund))}`:''}.`,'contracts','mine','keys');
A.auPay = el => auDo(auP(`contracts/${el.dataset.k}/pay`), r=>r.paid?`Befizetve: ${money(N(r.amount))}.`:'Nincs fedezet.','contracts');
A.auPrepay = el => confirmBox('Előtörlesztés','A teljes hátralék egy összegben terhelődik; a szerződés lezárul és a jármű terhelése megszűnik.', ()=>auDo(auP(`contracts/${el.dataset.k}/prepay`,{idempotencyKey:newKey()}),'Előtörlesztve – a szerződés lezárult.','contracts','mine'));
A.auBuyout = el => confirmBox('Kivásárlás','A lízing hátraléka és a maradványérték terhelődik; a jármű a tiéd lesz.', ()=>auDo(auP(`contracts/${el.dataset.k}/buyout`),'Kivásárolva – a jármű a tulajdonodba került.','contracts','mine','keys'));
A.auStarter = () => confirmBox('Állami kezdőautó-lízing','Csak új karaktereknek, fiókonként egyszer, a program valós havi keretéből. Ha a tulajdonos nem kapcsolta be, a kérés elutasításra kerül.', ()=>auDo(auP('starter-lease',{idempotencyKey:newKey()}), r=>`Kezdőautó: ${r.plate||''} – heti díj ${money(N(r.installment||0))}.`,'mine','keys','contracts'));
A.auCasco = el => form3('Casco-biztosítás', fI('d','Időtartam (nap)','30','inputmode="numeric"')+'<div class="hint">A díj a jármű becsült értékétől függ. Önrész a kárérték beállított hányada.</div>', 'Megkötés',
  async f=>{ const r=await auP('casco',{vehicleId:el.dataset.k,days:parseInt(f.d,10),idempotencyKey:newKey()}); auRe('mine'); return `Casco ${r.until?fd(r.until)+'-ig':'megkötve'} (${money(N(r.fee||0))}).`; }, 'shield');
A.auClaim = el => auDo(auP('claims',{accident:el.dataset.k}), r=>r.status==='PAID'?`Kártérítés: ${money(N(r.paid))} (önrész ${money(N(r.deductible))}).`:`Elutasítva: ${r.reason||''}`,'det:'+AU.sel);
A.auSrv = () => { const m=(AU.d.mine||{}).items||[], p=(AU.d.parts||{}).services||[];
  form3('Szervizfoglalás', fI('w','Műhely azonosítója (VLL-…)','')+fS('p','Jármű',m.filter(x=>x.mine).map(x=>[x.plate,`${x.plate} – ${x.model.name}`]),(m[0]||{}).plate)+fS('k','Munka',p.map(s=>[s.kind,s.name]),'OLAJCSERE')+fI('c','Szín (festésnél)','')+fI('t','Hiba leírása / kérés',''), 'Foglalás',
    async f=>{ const r=await P3('/work/service',{characterId:LIVE.char.id,workshop:f.w,plate:f.p,kind:f.k,complaint:f.t||f.k,color:f.c||undefined,via:'WEB'}); return `Munkalap: ${r.order}. A szerelő a felvételkor diagnosztizál és árajánlatot küld.`; }, 'wrench', true); };
A.auPark = el => { const m=((AU.d.mine||{}).items||[]).filter(x=>x.mine); form3('Parkolás indítása', fS('v','Jármű',m.map(x=>[x.id,`${x.plate} – ${x.model.name}`]),(m[0]||{}).id), 'Indítás', async f=>{ await auP('parking/start',{vehicleId:f.v,zone:el.dataset.k}); return 'Parkolás elindítva – a díj a befejezéskor, óránként számolódik.'; }, 'clock'); };
A.auParkStop = () => { const m=((AU.d.mine||{}).items||[]).filter(x=>x.mine); form3('Parkolás befejezése', fS('v','Jármű',m.map(x=>[x.id,`${x.plate}`]),(m[0]||{}).id), 'Befejezés', async f=>{ const r=await auP('parking/stop',{vehicleId:f.v}); return `Parkolási díj: ${money(N(r.fee))}.`; }, 'clock'); };
A.auPermit = el => { const m=((AU.d.mine||{}).items||[]).filter(x=>x.mine); form3('Parkolási bérlet (30 nap)', fS('v','Jármű',m.map(x=>[x.id,`${x.plate}`]),(m[0]||{}).id), 'Vásárlás', async f=>{ await auP('parking/permit',{vehicleId:f.v,zone:el.dataset.k,idempotencyKey:newKey()}); return 'Bérlet kiváltva.'; }, 'ticket'); };
A.auVig = () => { const m=((AU.d.mine||{}).items||[]).filter(x=>x.mine); form3('Autópálya-matrica', fS('v','Jármű',m.map(x=>[x.id,`${x.plate}`]),(m[0]||{}).id)+fS('k','Típus',[['HETI','Heti'],['HAVI','Havi'],['EVES','Éves']],'HETI'), 'Vásárlás', async f=>{ const r=await auP('vignette',{vehicleId:f.v,kind:f.k,idempotencyKey:newKey()}); return `Matrica érvényes: ${r.validUntil?fd(r.validUntil):''}.`; }, 'ticket'); };
A.auToll = () => { const m=((AU.d.mine||{}).items||[]).filter(x=>x.mine); form3('Útdíjtartozás rendezése', fS('v','Jármű',m.map(x=>[x.id,`${x.plate}`]),(m[0]||{}).id), 'Rendezés', async f=>{ const r=await auP('toll/pay',{vehicleId:f.v}); return `Rendezve: ${money(N(r.paid||0))}.`; }, 'coins'); };
window.addEventListener('hashchange', () => { if(cur()==='auto'){ AU.d={}; render(); } });

/* ---------------- TELEFON: autós appok ---------------- */
{ const _tel=PAGES_LIVE.telefon; if(_tel) PAGES_LIVE.telefon = () => { const out=_tel(); if(typeof L6==='undefined'||!L6.tab||L6.tab.tel!=='appok') return out;
  return out + `<div class="panel" style="margin-top:14px"><div class="ph">${I('car','gi')} Autós appok</div><div class="pb" style="display:flex;gap:8px;flex-wrap:wrap">
    <button class="btn" data-a="wfTow">${I('car')}Autómentő</button><button class="btn" data-a="auSrvPh">${I('wrench')}Szervizfoglalás</button><button class="btn" data-a="auParkPh">${I('clock')}Parkolás</button><button class="btn" data-a="auMgrPh">${I('key')}Járműkezelés</button></div></div>`; }; }
A.auSrvPh = () => { AU.tab='szerviz'; go('auto'); };
A.auParkPh = () => { AU.tab='garazs'; go('auto'); };
A.auMgrPh = () => { AU.tab='jarmu'; go('auto'); };

/* ---------------- OWNER: Autók ---------------- */
async function auAdmLoad(d){ const [cat, st, used, stations] = await Promise.all([api('/auto/catalog?all=1'), api('/auto/stats'), api('/auto/used'), api('/auto/stations')]); d.auto={cat,st,used,stations}; }
function auAdmBody(d){ const o=d.auto; if(!o) return loading();
  return `<div class="hint" style="margin-bottom:12px">Minden gazdasági paraméter (díjak, kamatok, kopás, üzemanyagár, útdíj, casco, kezdőautó-program, NPC-taxi keret) a Gazdasági szabályozás „Járművek” és „Munkaerő – NPC-kereslet” csoportjaiban, indoklással és auditnaplóval állítható. A katalógus módosítása a meglévő járművek vételárát és szerződéseit nem érinti.</div>
  <div class="grid g4">${stat('car','Típusok',o.cat.items.length,`${o.cat.items.filter(m=>m.dealerSold).length} kereskedésben`)+stat('tag','Használt készlet',o.used.items.length,'beszámított / visszavett')+stat('fuel','Kutak',o.stations.items.length,o.stations.items.filter(s=>s.business_site_id).length+' játékos-üzemeltetésű')+stat('shield','Kárügyek',(o.st.claims||[]).reduce((s,x)=>s+x.n,0),'összesen')}</div>
  <div class="panel mt"><div class="ph">${I('car','gi')} Járműkatalógus <button class="btn sm gold" style="margin-left:auto" data-a="auAdmNew">${I('plus')}Új típus</button> <button class="btn sm" data-a="auAdmUsed">${I('tag')}Használt készlet feltöltése</button> <button class="btn sm" data-a="auAdmBudget">${I('coins')}Kezdőautó-keret</button> <button class="btn sm" data-a="auAdmFuel">${I('fuel')}Állami üzemanyag-szállítás</button></div>
    ${tbl3(['Kód','Név','Kategória','>Ár','Licenc','Platform','Integráció','Aktív',''],o.cat.items.map(m=>`<tr><td>${esc(m.code)}</td><td>${esc(m.name)}</td><td><small>${esc(m.categoryHu||m.category)}</small></td><td class="r">${money(N(m.price))}</td><td><small>${esc(m.licenseStatus)}</small></td>
      <td><small>FiveM: ${esc((m.platformMap||{}).fivem||'—')}<br>GTA VI: ${esc((m.platformMap||{}).gta6||'—')}</small></td><td><small>${esc(m.integrationStatus||'')}</small></td><td>${m.active?'<span class="tag g">igen</span>':'<span class="tag r">nem</span>'}</td>
      <td class="r"><button class="btn sm" data-a="auAdmEdit" data-k="${m.code}" data-p="${m.price}">Szerkesztés</button></td></tr>`))}</div>`;
}
const auAdmRe = () => { ADM.data.auto=null; admLoad(); };
A.auAdmEdit = el => form3(`Típus: ${el.dataset.k}`, fI('price','Új ár (NFt, üresen változatlan)','')+fI('huName','Magyar név (üresen változatlan)','')+fS('active','Aktív',[['','(változatlan)'],['1','Igen'],['0','Nem']],'')+fS('dealerSold','Kereskedésben kapható',[['','(változatlan)'],['1','Igen'],['0','Nem']],'')+fS('licenseStatus','Licencstátusz',[['','(változatlan)'],['SAJAT_FIKTIV','Saját fiktív'],['FELULVIZSGALANDO','Felülvizsgálandó'],['LICENCELT','Licencelt (igazolással)']],'')+fI('fivem','FiveM-modell (csak dokumentált, támogatott)','')+fI('reason','Indoklás (kötelező)',''), 'Mentés',
  async f=>{ const body={reason:f.reason}; if(f.price) body.price=f.price; if(f.huName) body.huName=f.huName; if(f.active) body.active=f.active==='1'; if(f.dealerSold) body.dealerSold=f.dealerSold==='1'; if(f.licenseStatus) body.licenseStatus=f.licenseStatus; if(f.fivem) body.platformMap={fivem:f.fivem,gta6:null};
    await api(`/owner/auto/models/${el.dataset.k}`,{method:'PATCH',body}); auAdmRe(); return 'Mentve (naplózva). A meglévő járművek és szerződések nem változnak.'; }, 'gear', true);
A.auAdmNew = () => form3('Új járműtípus', fI('code','Kód (NAGYBETŰ_SZÁM)','')+fI('make','Márka (fiktív, vagy igazolt licenccel)','')+fI('model','Modell','')+fI('huName','Magyar név','')+fI('price','Ár (NFt)','')+fS('category','Kategória',[['CIVIL','Civil'],['HASZON','Haszonjármű'],['FURGON','Furgon'],['KAMION','Kamion'],['BUSZ','Busz'],['MOTOR','Motor'],['TAXI','Taxi'],['RENDOR','Rendőr'],['MENTO','Mentő'],['TUZOLTO','Tűzoltó'],['MEZOGAZDASAGI','Mezőgazdasági'],['EPITOIPARI','Építőipari'],['KOZUT','Közútkezelő']],'CIVIL')+fS('fuelType','Hajtás',[['BENZIN','Benzin'],['DIZEL','Dízel'],['ELEKTROMOS','Elektromos'],['HIBRID','Hibrid']],'BENZIN')+fI('tankL','Tank (l)','50')+fI('consL100','Fogyasztás (l/100 km)','7')+fI('reason','Indoklás (kötelező)',''), 'Létrehozás',
  async f=>{ await P3('/owner/auto/models',{...f,tankL:Number(f.tankL),consL100:Number(f.consL100)}); auAdmRe(); return 'Típus létrehozva (naplózva).'; }, 'plus', true);
A.auAdmUsed = () => form3('Használt készlet feltöltése', fI('n','Darabszám (a katalógus használt-árkategóriáiból)','5','inputmode="numeric"')+fI('reason','Indoklás (kötelező)',''), 'Feltöltés', async f=>{ const r=await P3('/owner/auto/used-stock',{count:parseInt(f.n,10),reason:f.reason}); auAdmRe(); return `${r.created||r.count||''} jármű a készletben.`; }, 'tag');
A.auAdmBudget = () => form3('Kezdőautó-program havi kerete', fI('p','Időszak (ÉÉÉÉ-HH)',new Date().toISOString().slice(0,7))+fI('a','Összeg (NFt) – a kincstárból','')+fI('reason','Indoklás (kötelező)',''), 'Jóváhagyás', async f=>{ await P3('/owner/auto/starter-budget',{period:f.p,amount:f.a,reason:f.reason}); auAdmRe(); return 'Keret elkülönítve (valós pénzmozgás a kincstárból).'; }, 'coins');
A.auAdmFuel = () => P3('/owner/auto/fuel-delivery',{}).then(r=>{ toast(`Állami kutak feltöltve: ${r.delivered??''} l.`); auAdmRe(); }).catch(e=>toast(errOf(e),'bad'));
