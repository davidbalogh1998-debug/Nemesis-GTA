/* =========================================================
   CORE 11.0 – HUNGARIAN ASSETS: Magyar járműkatalógus (tényleges grafikákkal) + Owner „Magyarosítás” fül.
   A képek az API /api/hu/files végpontjáról jönnek (saját SVG/PNG). FONTOS: ezek látványtervek és webes előnézetek,
   NEM játékbeli képernyőképek. A meglévő dizájnelemeket használja (hero, panel, stat, tbl3, tabs, tag, form3).
   ========================================================= */
const HU = { tab:'civil', d:{}, ld:{}, seg:'', brand:'' };
const HU_SEG = { OLCSO_HASZNALT:'Olcsó használt', KISAUTO:'Kisautó', CSALADI:'Családi', KOMBI:'Kombi', SUV:'SUV', PREMIUM:'Prémium', SPORT:'Sport', FURGON:'Furgon', MOTOR:'Motor', ELEKTROMOS:'Elektromos', TEHER:'Teher', SZOLGALATI:'Szolgálati' };
const HU_FLAG = { CONCEPT_ONLY:['Csak látványterv','o'], SOURCE_READY:['Forrás kész','b'], GAME_ASSET_READY:['Játékformátum','g'], STATICALLY_VALIDATED:['Statikusan ellenőrzött','g'], FIVEM_CLIENT_TESTED:['FiveM-kliensben tesztelt','g'], BLOCKED_BY_TOOLS:['Eszköz hiányzik','r'], BLOCKED_BY_GTA_VI:['GTA VI-ra vár','y'] };
const huImg = (dir,id,file,alt,h=110) => `<img src="/api/hu/files/${dir}/${id}/${file}" alt="${esc(alt)}" loading="lazy" style="max-width:100%;height:${h}px;object-fit:contain;display:block;margin:0 auto">`;
const huFlags = fl => (fl||[]).map(f=>tg(HU_FLAG[f]||[f,''])).join(' ');
function huNeed(k,url){
  if(HU.d[k]!==undefined) return HU.d[k];
  if(!HU.ld[k]){ HU.ld[k]=1; api(url).then(r=>{HU.d[k]=r;}).catch(e=>{HU.d[k]={__err:errOf(e)};}).finally(()=>{ delete HU.ld[k]; if(cur()==='hukatalogus'||cur()==='admin') render(); }); }
  return undefined;
}
{ const _nav=cxNav; cxNav = nav => { const out=_nav(nav); const i=out.findIndex(n=>n[0]==='auto'); out.splice(i<0?out.length:i+1,0,['hukatalogus','Magyar katalógus','car']); return out; }; }

function huPage(){
  const t=HU.tab;
  const head = hero('Magyar járműkatalógus','Fiktív magyar márkák és arculatok. A képek saját látványtervek, nem játékbeli képek.',`<button class="btn" data-a="huRefresh">${I('refresh')}Frissítés</button>`);
  const tabs = `<div class="tabs">${[['civil','Civil járművek','car'],['marka','Márkák','tag'],['szolgalati','Szolgálati járművek','shield'],['rendszam','Rendszámok','list'],['ruha','Egyenruhák és munkaruhák','user']].map(([k,n,ic])=>`<button style="display:inline-flex;align-items:center;gap:6px" class="${t===k?'on':''}" data-a="huTab" data-k="${k}">${I(ic)}${n}</button>`).join('')}</div>`;
  const cat = huNeed('cat','/auto/catalog?all=1');
  let b='';
  if(cat===undefined) b=loading(); else if(cat.__err) b=`<div class="panel"><div class="pb">${esc(cat.__err)}</div></div>`;
  else if(t==='civil') b=huCivil(cat); else if(t==='marka') b=huBrands(cat); else if(t==='szolgalati') b=huService(cat);
  else if(t==='rendszam'){ const p=huNeed('plates','/hu/plates/templates'); b=p===undefined?loading():huPlates(p); }
  else if(t==='ruha'){ const u=huNeed('uni','/hu/uniforms'); b=u===undefined?loading():huWear(u); }
  return head+tabs+b+`<div class="hint" style="margin-top:12px">A FiveM-előnézetben minden jármű <b>átnevezett eredeti GTA V jármű</b> (nem új 3D modell). GTA VI modellazonosító nincs – a hivatalos dokumentáció megjelenéséig nem adunk meg.</div>`;
}
PAGES_LIVE.hukatalogus = huPage;
if(typeof PAGES!=='undefined') PAGES.hukatalogus = huPage;

function huCivil(cat){
  const items=cat.items.filter(m=>m.segment&&m.segment!=='SZOLGALATI'&&(!HU.seg||m.segment===HU.seg)&&(!HU.brand||m.brand===HU.brand));
  const segs=[...new Set(cat.items.map(m=>m.segment).filter(s=>s&&s!=='SZOLGALATI'))];
  const f=`<div class="panel mt"><div class="pb" style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm ${!HU.seg?'gold':''}" data-a="huSeg" data-k="">Minden szegmens</button>${segs.map(s=>`<button class="btn sm ${HU.seg===s?'gold':''}" data-a="huSeg" data-k="${s}">${HU_SEG[s]||s}</button>`).join('')}</div>
    <div class="pb" style="display:flex;gap:6px;flex-wrap:wrap;padding-top:0"><button class="btn sm ${!HU.brand?'gold':''}" data-a="huBrandF" data-k="">Minden márka</button>${(cat.brands||[]).map(b=>`<button class="btn sm ${HU.brand===b.code?'gold':''}" data-a="huBrandF" data-k="${b.code}">${esc(b.name)}</button>`).join('')}</div></div>`;
  return f+`<div class="grid g3 mt">${items.map(m=>`<div class="panel"><div class="pb">${huImg('brands',m.brand,'logo.png',m.brand,72)}
    <div style="text-align:center;margin-top:6px"><b>${esc(m.name)}</b><br><small>${HU_SEG[m.segment]||''} · ${esc(m.tierHu||m.tier||'')}</small></div>
    <p style="font-size:13px;color:var(--mut);min-height:52px">${esc(m.description||'')}</p>
    <div class="row">Ár<b>${money(N(m.price))}</b></div><div class="row">Hajtás<b>${esc(m.fuelType)}${m.fuelType==='ELEKTROMOS'?` · ${m.batteryKwh} kWh`:` · ${m.tankL} l`}</b></div>
    <div class="row">Teljesítmény<b>${m.powerKw||'—'} kW · ${m.topSpeed||'—'} km/h</b></div>
    <div class="row">NEMESIS-azonosító<b><small>${esc(m.code)}</small></b></div><div class="row">FiveM-alap<b><small>${esc((m.platformMap||{}).fivem||'nincs')}</small></b></div>
    <div class="row">Licenc / integráció<b><small>${esc(m.licenseStatus)} · ${esc(m.integrationStatus)}</small></b></div></div></div>`).join('')||'<div class="panel empty">Nincs találat.</div>'}</div>`;
}
function huBrands(cat){
  return `<div class="grid g2 mt">${(cat.brands||[]).map(b=>`<div class="panel"><div class="pb">${huImg('brands',b.code,'arculat.png',b.name,220)}
    <div class="row">Szegmens<b>${esc(b.segment)}</b></div><div class="row">Típusok<b>${cat.items.filter(m=>m.brand===b.code).length}</b></div>
    <div class="row">Kereskedői megjelenés<b style="max-width:60%;text-align:right"><small>${esc(b.dealer_look||'')}</small></b></div>
    <div class="row">Védjegy<b>${tg([b.trademark_status==='UTKOZES_GYANU'?'Ütközés gyanúja':b.trademark_status==='ELLENORIZVE_SZABAD'?'Ellenőrizve':'Munkanév – nem ellenőrzött', b.trademark_status==='UTKOZES_GYANU'?'r':'o'])}</b></div>
    ${b.trademark_note?`<div class="hint">${esc(b.trademark_note)}</div>`:''}</div></div>`).join('')}</div>`;
}
function huService(cat){
  const items=cat.items.filter(m=>m.segment==='SZOLGALATI');
  return `<div class="grid g2 mt">${items.map(m=>`<div class="panel"><div class="pb">${huImg('liveries',m.code,'livery.png',m.name,180)}
    <div style="margin-top:6px"><b>${esc(m.name)}</b> <small>${esc(m.code)}</small></div><p style="font-size:13px;color:var(--mut)">${esc(m.description||'')}</p>
    <div class="row">Intézmény<b>${esc(m.institution||'civil szolgáltató')}</b></div><div class="row">Egységazonosító<b>${esc(m.unitPrefix||'—')}</b></div>
    <div class="row">FiveM-alap<b>${(m.platformMap||{}).fivem?esc(m.platformMap.fivem):tg(['Nincs megfelelő GTA V modell','r'])}</b></div>
    <div class="hint">Festési terv – a játékbeli festéshez YTD szükséges (BLOCKED_BY_TOOLS). Használat: csak az intézmény szolgálatban lévő tagja.</div></div></div>`).join('')}</div>`;
}
function huPlates(p){
  return `<div class="grid g3 mt">${p.items.map(x=>`<div class="panel"><div class="pb">${huImg('plates',x.code,'plate_preview.png',x.name,70)}
    <div style="margin-top:8px"><b>${esc(x.name)}</b></div><div class="row">Formátum<b><code>${esc(x.pattern)}</code></b></div><div class="row">Játékbeli szöveg<b><code>${esc(x.gta_text)}</code></b></div>
    <small style="color:var(--mut)">${esc(x.note||'')}</small></div></div>`).join('')}</div>
    <div class="panel mt"><div class="pb">Minden rendszám egyedi, a központi nyilvántartás és egy adatbázis-őr ellenőrzi (másik járműnél aktív vagy 30 napon belül visszavont rendszám nem adható ki). Rendszámcsere, elveszett rendszám és egyedi rendszám: Autóközpont → Járműveim → <b>Rendszámügy</b>. Az „NB” jelzés fiktív – nem valós országjel.</div></div>`;
}
function huWear(u){
  return `<div class="grid g2 mt">${u.items.map(x=>`<div class="panel"><div class="pb">${huImg('uniforms',x.item_code,'design.png',x.name,200)}
    <div style="margin-top:6px"><b>${esc(x.name)}</b> <small>${esc(x.role_hu||'')}</small></div>
    <div class="row">Jogosultság<b><small>${x.uniform_institution_code?`${esc(x.uniform_institution_code)} tag, min. ${x.uniform_min_rank||1}. rangszint`:x.inmate_only?'aktív fogvatartott':'munkaszerződés: '+esc((x.workwear_professions||[]).join(', '))}</small></b></div>
    <div class="row">Játékbeli ruhadarab<b>${x.game_model_verified?tg(['Ellenőrzött','g']):tg(['Azonosító még nincs ellenőrizve','o'])}</b></div></div></div>`).join('')}</div>`;
}
A.huTab = el => { HU.tab=el.dataset.k; render(); };
A.huSeg = el => { HU.seg=el.dataset.k; render(); };
A.huBrandF = el => { HU.brand=el.dataset.k; render(); };
A.huRefresh = () => { HU.d={}; render(); };

/* -------- Járműveim: rendszámügy (hatósági ügyintézés) -------- */
A.huPlate = el => form3('Rendszámügy', fS('k','Ügy',[['CSERE','Rendszámcsere'],['ELVESZETT','Elveszett rendszám pótlása'],['EGYEDI','Egyedi rendszám igénylése']],'CSERE')+fI('t','Egyedi felirat (csak egyedi rendszámnál, 4–7 karakter)','')+'<div class="hint">Díjköteles hatósági ügy (Gazdasági szabályozás → Járművek – rendszám). A régi rendszám a nyilvántartásban visszavont / elveszett lesz.</div>','Benyújtás',
  async f=>{ const r=await P3('/hu/plates/request',{characterId:LIVE.char.id,vehicleId:el.dataset.k,kind:f.k,text:f.t||undefined,idempotencyKey:newKey()}); if(typeof AU!=='undefined'){ delete AU.d.mine; } return `Új rendszám: ${r.plate} (díj: ${money(N(r.fee))}).`; },'list');
{ const _j=typeof auJarmu==='function'?auJarmu:null; if(_j) auJarmu = (m,k) => _j(m,k).replace(/data-a="auKey" data-k="([^"]+)">/g,(s,id)=>`data-a="huPlate" data-k="${id}">${I('list')}Rendszámügy</button> <button class="btn sm" data-a="auKey" data-k="${id}">`); }

/* -------- OWNER: Magyarosítás -------- */
async function huAdmLoad(d){ const [assets, cat, check, uni] = await Promise.all([api('/owner/hu/assets'), api('/auto/catalog?all=1'), api('/owner/hu/catalog-check'), api('/hu/uniforms')]); d.hu={assets,cat,check,uni}; }
function huAdmBody(d){
  const o=d.hu; if(!o) return loading(); const A_=o.assets, sub=HU.adm||'eszkoz';
  const kb = n => (Number(n)/1024).toFixed(1)+' KB';
  const top=`<div class="hint" style="margin-bottom:12px">Magyarosítás: márkák, járműmodellek, festések, egyenruhák, munkaruhák, rendszámok, magyar elnevezések, modellleképezések, eszközverziók, licencek, letöltési méretek, integrációs állapotok, hibás eszközök. Minden módosítás indoklással, auditnaplóba kerül. <b>Egyik eszköz sincs valódi FiveM-kliensben tesztelve.</b></div>
  <div class="grid g4">${stat('box','Eszközök',A_.totals.count,`${A_.totals.enabled} engedélyezve`)+stat('file','Teljes méret',kb(A_.totals.bytes),`FiveM-re: ${kb(A_.totals.fivemBytes)}`)+stat('alert','Hibás eszköz',A_.totals.broken,'utolsó ellenőrzés szerint')+stat('car','Katalógus-ellenőrzés',o.check.ok?'Hibátlan':o.check.problems.length+' hiba',`${o.check.models} típus`)}</div>
  <div class="tabs mt">${[['eszkoz','Eszközök'],['marka','Márkák'],['modell','Modellek és leképezés'],['ruha','Egyenruhák/munkaruhák'],['hiba','Hibák']].map(([k,n])=>`<button class="${sub===k?'on':''}" data-a="huAdmSub" data-k="${k}">${n}</button>`).join('')}</div>`;
  let b='';
  if(sub==='eszkoz') b=`<div class="panel mt"><div class="ph">${I('box','gi')} Eszköznyilvántartás <button class="btn sm gold" style="margin-left:auto" data-a="huAdmImport">${I('refresh')}Manifest betöltése</button> <button class="btn sm" data-a="huAdmVerify">${I('check')}Mind ellenőrzése</button></div>
    ${tbl3(['Azonosító','Kategória','Név','Verzió','>Méret','Licenc','Platform','Státusz','Utolsó ellenőrzés',''],A_.items.map(a=>`<tr><td><small>${esc(a.id)}</small></td><td><small>${esc(a.category)}</small></td><td>${esc(a.name_hu)}</td><td>${esc(a.version)}</td><td class="r">${kb(a.total_bytes)}</td><td><small>${esc(a.license)}</small></td>
      <td><small>${esc((a.platforms||[]).join(', '))}</small></td><td>${huFlags(a.status_flags)}</td><td>${a.last_check?(a.last_check.ok?tg(['OK','g']):tg([(a.last_check.problems||[]).map(p=>p.code).join(', '),'r'])):'—'}</td>
      <td class="r nw">${a.enabled?`<button class="btn sm" data-a="huAdmEn" data-k="${a.id}" data-v="0">Letiltás</button>`:`<button class="btn sm gold" data-a="huAdmEn" data-k="${a.id}" data-v="1">Engedélyezés</button>`}</td></tr>`),'Üres – töltsd be a manifestet.')}</div>`;
  if(sub==='marka') b=`<div class="panel mt">${tbl3(['','Kód','Név','Szegmens','Védjegy',''],(o.cat.brands||[]).map(x=>`<tr><td style="width:60px">${huImg('brands',x.code,'logo.png',x.name,40)}</td><td>${esc(x.code)}</td><td>${esc(x.name)}</td><td>${esc(x.segment)}</td><td><small>${esc(x.trademark_status)}</small></td>
    <td class="r"><button class="btn sm" data-a="huAdmBrand" data-k="${x.code}">Szerkesztés</button></td></tr>`))}</div>`;
  if(sub==='modell') b=`<div class="panel mt">${tbl3(['Kód','Magyar név','Márka','Szegmens','FiveM-modell','GTA VI','Licenc','Integráció',''],o.cat.items.map(m=>`<tr><td><small>${esc(m.code)}</small></td><td>${esc(m.name)}</td><td>${esc(m.brand||'')}</td><td><small>${esc(m.segment||'')}</small></td>
    <td><small>${esc((m.platformMap||{}).fivem||'—')}</small></td><td><small>${esc((m.platformMap||{}).gta6||'—')}</small></td><td><small>${esc(m.licenseStatus)}</small></td><td><small>${esc(m.integrationStatus)}</small></td>
    <td class="r"><button class="btn sm" data-a="huAdmModel" data-k="${m.code}" data-f="${esc((m.platformMap||{}).fivem||'')}">Név / leképezés</button></td></tr>`))}</div>`;
  if(sub==='ruha') b=`<div class="panel mt">${tbl3(['Cikk','Név','Szerep','Jogosultság','Eszköz','Játékbeli azonosító'],o.uni.items.map(x=>`<tr><td><small>${esc(x.item_code)}</small></td><td>${esc(x.name)}</td><td>${esc(x.role_hu||'')}</td>
    <td><small>${x.uniform_institution_code?`${esc(x.uniform_institution_code)} ≥${x.uniform_min_rank||1}`:x.inmate_only?'fogvatartott':esc((x.workwear_professions||[]).join(', '))}</small></td><td><small>${esc(x.asset_code||'')}</small></td><td>${x.game_model_verified?tg(['ellenőrzött','g']):tg(['hiányzik','o'])}</td></tr>`))}</div>`;
  if(sub==='hiba') b=`<div class="panel mt"><div class="ph">${I('alert','gi')} Katalógus-ellenőrzés</div>${tbl3(['Hiba','Típus','Részlet'],o.check.problems.map(p=>`<tr><td>${esc(p.code)}</td><td>${esc(p.model||'')}</td><td><small>${esc(p.fivem||p.asset||'')}</small></td></tr>`),'Nincs katalógushiba.')}</div>
    <div class="panel mt"><div class="ph">${I('alert','gi')} Hibás eszközök</div>${tbl3(['Azonosító','Problémák'],A_.items.filter(a=>a.last_check&&!a.last_check.ok).map(a=>`<tr><td>${esc(a.id)}</td><td><small>${esc(JSON.stringify(a.last_check.problems))}</small></td></tr>`),'Nincs hibás eszköz (vagy még nem futott ellenőrzés).')}</div>`;
  return top+b;
}
const huAdmRe = () => { ADM.data.hu=null; admLoad(); };
A.huAdmSub = el => { HU.adm=el.dataset.k; render(); };
A.huAdmImport = () => form3('Manifest betöltése', fI('reason','Indoklás (kötelező)','Hungarian Assets 1.0 betöltése'), 'Betöltés', async f=>{ const r=await P3('/owner/hu/assets/import',{reason:f.reason}); huAdmRe(); return `${r.imported} eszköz betöltve.`; }, 'refresh');
A.huAdmVerify = () => P3('/owner/hu/assets/verify',{}).then(r=>{ toast(`${r.ok} hibátlan, ${r.broken.length} hibás eszköz.`); huAdmRe(); }).catch(e=>toast(errOf(e),'bad'));
A.huAdmEn = el => form3(el.dataset.v==='1'?'Eszköz engedélyezése':'Eszköz letiltása', fI('reason','Indoklás (kötelező)',''), 'Mentés', async f=>{ await P3(`/owner/hu/assets/${el.dataset.k}/enabled`,{enabled:el.dataset.v==='1',reason:f.reason}); huAdmRe(); return 'Mentve (naplózva).'; }, 'gear');
A.huAdmBrand = el => form3(`Márka: ${el.dataset.k}`, fI('name','Név (üresen változatlan)','')+fI('tagline','Szlogen','')+fS('trademarkStatus','Védjegystátusz',[['','(változatlan)'],['MUNKANEV_NEM_ELLENORZOTT','Munkanév – nem ellenőrzött'],['UTKOZES_GYANU','Ütközés gyanúja'],['ELLENORIZVE_SZABAD','Ellenőrizve, szabad'],['ELUTASITVA','Elutasítva']],'')+fI('trademarkNote','Megjegyzés','')+fI('reason','Indoklás (kötelező)',''), 'Mentés',
  async f=>{ const b={reason:f.reason}; for(const k of ['name','tagline','trademarkStatus','trademarkNote']) if(f[k]) b[k]=f[k]; await api(`/owner/hu/brands/${el.dataset.k}`,{method:'PATCH',body:b}); huAdmRe(); return 'Mentve (naplózva).'; }, 'gear');
A.huAdmModel = el => form3(`Típus: ${el.dataset.k}`, fI('huName','Magyar név (üresen változatlan)','')+fI('fivem','FiveM-modell (csak az ellenőrzött GTA V listából)',el.dataset.f)+fI('reason','Indoklás (kötelező)',''), 'Mentés',
  async f=>{ const b={reason:f.reason}; if(f.huName) b.huName=f.huName; if(f.fivem!==el.dataset.f) b.platformMap={fivem:f.fivem||null,gta6:null}; await api(`/owner/auto/models/${el.dataset.k}`,{method:'PATCH',body:b}); huAdmRe(); return 'Mentve (naplózva).'; }, 'gear');
