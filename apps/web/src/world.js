/* =========================================================
   CORE 12.0 – HUNGARIAN WORLD
   • „Magyar világ” oldal: épületkatalógus, üzletek és márkák, intézmények, közlekedési és utcai táblák, reklámok, helyszínkereső –
     a képek a /api/world/files végpontról (saját SVG/PNG; webes előnézetek, NEM játékbeli képernyőképek).
   • Owner „Világszerkesztő”: a meglévő térképszerkesztő térképén rétegek, kereső, kategóriaszűrő, koordinátaszerkesztés kattintással,
     előnézet, publikálás előtti ellenőrzés, publikálás, verziók és visszaállítás, import/export, változásnapló, reklám- és arculat-moderálás.
     A webes szerkesztő NEM módosítja a játék fizikai világát: a játékadapter a publikált verziót külön ellenőrzi és alkalmazza.
   ========================================================= */
const WV = { tab:'epulet', d:{}, ld:{}, q:'', fn:'', cat:'', kind:'', off:0 };
const WE = { layers:{BUILDING:true,PLACE:false,ENTRANCE:false,POINT:true,AD_SURFACE:true}, items:{}, sel:null, form:null, q:'', kind:'', sub:'map' };
const WE_C = { BUILDING:'#e6bd62', PLACE:'#7aa7ff', ENTRANCE:'#3ddc84', POINT:'#ff8a3d', AD_SURFACE:'#ff4dd2' };
const WE_N = { BUILDING:'Épületek', PLACE:'Helyszínek', ENTRANCE:'Bejáratok', POINT:'Interakciós pontok', AD_SURFACE:'Reklámfelületek' };
const wImg = (id, file, alt, h=96, extra='') => `<img src="/api/world/files/${id}/${file}" alt="${esc(alt)}" loading="lazy" style="max-width:100%;height:${h}px;object-fit:contain;display:block;margin:0 auto;${extra}">`;
const FUNC_HU = { RENDORKAPITANYSAG:'Rendőrkapitányság', KULONLEGES_EGYSEG:'Különleges egység', MENTOALLOMAS:'Mentőállomás', KORHAZ:'Kórház', SURGOSSEGI:'Sürgősségi osztály', TUZOLTOSAG:'Tűzoltóság',
  BIROSAG:'Bíróság', UGYESZSEG:'Ügyészség', BV_INTEZET:'Bv. intézet', KORMANYABLAK:'Kormányablak', VAROSHAZA:'Városháza', ONKORMANYZAT:'Önkormányzat', ADOHATOSAG:'Adóhatóság', KOZPONTI_BANK:'Központi bank',
  AUTOSISKOLA:'Autósiskola', RENDORAKADEMIA:'Rendőrakadémia', SZAKKEPZO:'Szakképző', KOZLEKEDESI_HATOSAG:'Közlekedési hatóság', KOZUTKEZELO:'Közútkezelő', ELELMISZER:'Élelmiszerbolt', SZUPERMARKET:'Szupermarket',
  DOHANYBOLT:'Dohánybolt', BENZINKUT:'Benzinkút', EV_TOLTO:'EV-töltő', GYOGYSZERTAR:'Gyógyszertár', RUHABOLT:'Ruhabolt', ETTEREM:'Étterem', PEKSEG:'Pékség', KAVEZO:'Kávézó', GYORSETTEREM:'Gyorsétterem',
  AUTOKERESKEDES:'Autókereskedés', HASZNALTAUTO:'Használtautó', AUTOSZERVIZ:'Autószerviz', AUTOMOSO:'Autómosó', EPITOANYAG:'Építőanyag', BARKACS:'Barkácsbolt', BANKFIOK:'Bankfiók', BIZTOSITO:'Biztosító',
  INGATLANIRODA:'Ingatlaniroda', FUTARSZOLGALAT:'Futárszolgálat', FUVAROZO:'Fuvarozó', SZALLODA:'Szálloda', SZORAKOZOHELY:'Szórakozóhely', EDZOTEREM:'Edzőterem', LAKOEPULET:'Lakóépület', RAKTAR:'Raktár', GYAR:'Gyár', PARKOLOHAZ:'Parkolóház', EGYEB:'Egyéb' };
const HOURS = h => { if(!h) return ''; if(h['*']) return h['*'][0]==='00:00'&&h['*'][1]==='24:00'?'Nonstop':`Minden nap ${h['*'][0]}–${h['*'][1]}`; return Object.entries(h).map(([d,v])=>`${{mon:'H',tue:'K',wed:'Sze',thu:'Cs',fri:'P',sat:'Szo',sun:'V'}[d]||d} ${v[0]}–${v[1]}`).join(' · '); };
function wNeed(k,url){
  if(WV.d[k]!==undefined) return WV.d[k];
  if(!WV.ld[k]){ WV.ld[k]=1; api(url).then(r=>{WV.d[k]=r;}).catch(e=>{WV.d[k]={__err:errOf(e)};}).finally(()=>{ delete WV.ld[k]; if(cur()==='magyarvilag'||cur()==='admin') render(); }); }
  return undefined;
}
{ const _nav=cxNav; cxNav = nav => { const out=_nav(nav); const i=out.findIndex(n=>n[0]==='hukatalogus'); out.splice(i<0?out.length:i+1,0,['magyarvilag','Magyar világ','map']); return out; }; }

function wvPage(){
  const t=WV.tab;
  const head = hero('Magyar világ','Fiktív magyar intézmények, üzletek, táblák és reklámok a GTA-világ eredeti földrajzán. A képek saját grafikák – webes előnézetek, nem játékbeli képernyőképek.',
    `<button class="btn" data-a="wvRefresh">${I('refresh')}Frissítés</button>`);
  const tabs = `<div class="tabs">${[['epulet','Épületek','home'],['uzlet','Üzletek és márkák','cart'],['intezmeny','Intézmények','shield'],['kozlekedes','Közlekedés és utca','flag'],['reklam','Reklámok','tag'],['hely','Helyszínkereső','pin']]
    .map(([k,n,ic])=>`<button class="tab ${t===k?'on':''}" data-a="wvTab" data-k="${k}">${I(ic)}${n}</button>`).join('')}</div>`;
  let b='';
  const guard = (x, fn) => x===undefined?loading():x.__err?`<div class="panel"><div class="pb">${esc(x.__err)}</div></div>`:fn(x);
  if(t==='epulet') b=guard(wNeed('bld','/world/buildings?limit=200'), wvBuildings);
  if(t==='uzlet') b=guard(wNeed('brands','/world/brands'), wvBrands);
  if(t==='intezmeny') b=guard(wNeed('inst','/world/institutions'), wvInst);
  if(t==='kozlekedes') b=wvTraffic();
  if(t==='reklam') b=guard(wNeed('surf','/world/ads/surfaces'), s=>guard(wNeed('live','/world/ads/live'), l=>wvAds(s,l)));
  if(t==='hely'){ const k=`pl:${WV.q}:${WV.kind}:${WV.off}`; b=guard(wNeed(k,`/world/places?limit=40&offset=${WV.off}${WV.q?'&q='+encodeURIComponent(WV.q):''}${WV.kind?'&kind='+WV.kind:''}`), wvPlaces); }
  return head+tabs+b+`<div class="hint" style="margin-top:12px">A földrajz a GTA-világé marad; a magyar elnevezések a meglévő magyar térképről jönnek (nem írtuk át). Az irányítószámok és házszámok virtuálisak. GTA VI azonosító nincs – BLOCKED_BY_GTA_VI.</div>`;
}
PAGES_LIVE.magyarvilag = wvPage;
if(typeof PAGES!=='undefined') PAGES.magyarvilag = wvPage;

function wvBuildings(d){
  const fns=[...new Set(d.items.map(b=>b.function))].sort((a,b)=>(FUNC_HU[a]||a).localeCompare(FUNC_HU[b]||b,'hu'));
  const items=d.items.filter(b=>(!WV.fn||b.function===WV.fn)&&(!WV.q||(b.name_hu+' '+b.address).toLowerCase().includes(WV.q.toLowerCase())));
  return `<div class="panel mt"><div class="pb" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><input class="inp" id="wvQ" placeholder="Keresés név vagy cím szerint…" value="${esc(WV.q)}" style="max-width:280px" data-a="wvQ">
    <button class="btn sm ${!WV.fn?'gold':''}" data-a="wvFn" data-k="">Mind (${d.items.length})</button>${fns.map(f=>`<button class="btn sm ${WV.fn===f?'gold':''}" data-a="wvFn" data-k="${f}">${esc(FUNC_HU[f]||f)}</button>`).join('')}</div></div>
  <div class="grid g3 mt">${items.map(b=>{ const sign=b.institution_brand?`HW-INST-${b.institution_brand}-HOMLOKZAT`:b.retail_brand?`HW-BRAND-${b.retail_brand}-FELIRAT`:null;
    return `<div class="panel" style="cursor:pointer" data-a="wvBld" data-k="${b.code}"><div class="pb">${sign?wImg(sign, sign.includes('-INST-')?'homlokzat.png':'felirat.png', b.name_hu, 70):`<div style="height:70px;display:grid;place-items:center;color:var(--mut)">${I('home')}</div>`}
      <div style="margin-top:8px"><b>${esc(b.name_hu)}</b><br><small>${esc(FUNC_HU[b.function]||b.function)} · ${esc(b.postcode)} ${esc(b.address)}</small></div>
      <div class="row" style="margin-top:6px">${I('clock')}Nyitvatartás<b>${esc(HOURS(b.opening_hours))} ${b.openNow?tg(['nyitva','g']):tg(['zárva','o'])}</b></div>
      <div class="hint" style="margin:4px 0 0">${esc(b.code)}</div></div></div>`; }).join('')||'<div class="panel empty">Nincs találat.</div>'}</div>`;
}
A.wvBld = async el => { let b; try{ b=await api('/world/buildings/'+el.dataset.k); }catch(e){ return toast(errOf(e),'bad'); }
  const br=b.brand, ins=b.institution;
  modal(b.name_hu, `<div class="grid g2" style="gap:12px">
    <div>${ins?wImg(`HW-INST-${ins.code}-LOGO`,'logo.png',ins.name_hu,120):br?wImg(`HW-BRAND-${br.code}-LOGO`,'logo.png',br.name_hu,120):''}</div>
    <div><div class="row">${I('pin')}Cím<b>${esc(b.postcode)} ${esc(b.address)}</b></div><div class="row">${I('tag')}Funkció<b>${esc(FUNC_HU[b.function]||b.function)}</b></div>
      <div class="row">${I('user')}Üzemeltető<b>${esc(ins?ins.name_hu:br?br.name_hu:b.operator_type)}</b></div><div class="row">${I('clock')}Nyitvatartás<b>${esc(HOURS(b.opening_hours))}</b></div>
      <div class="row">${I('map')}Platform<b>web ✓ · FiveM: ${esc(b.platforms.fivem)} · GTA VI: blokkolt</b></div></div></div>
    <div class="sec-t" style="margin-top:12px">Bejáratok</div>${b.entrances.map(e=>`<div class="row">${esc(e.name_hu)}<b>${e.access==='PUBLIC'?'nyilvános':e.access==='STAFF'?'személyzeti':'tulajdonosi'}</b></div>`).join('')}
    <div class="sec-t" style="margin-top:12px">Szolgáltatások (a meglévő NEMESIS-modulokban)</div>${b.points.map(p=>`<div class="row">${esc(p.name_hu)}<b>${p.access==='PUBLIC'?'nyilvános':p.access==='DUTY'?'csak szolgálatban':'személyzeti'} · <code>${esc(p.service_route)}</code></b></div>`).join('')}
    ${ins?`<div class="sec-t" style="margin-top:12px">Táblák</div><div class="grid g4" style="gap:8px">${['bejarat','nyitvatartas','utbaigazito','informacio'].map(f=>wImg(`HW-INST-${ins.code}-TABLAK`,f+'.png',f,110)).join('')}</div>`:''}
    <div class="hint">Belső tér: ${esc((b.interior||{}).note||'—')}</div>`, [{t:'Bezárás',fn:()=>true}], {wide:true}); };

function wvBrands(d){
  const cats=[...new Set(d.items.map(b=>b.category))];
  const items=d.items.filter(b=>!WV.cat||b.category===WV.cat);
  return `<div class="panel mt"><div class="pb" style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm ${!WV.cat?'gold':''}" data-a="wvCat" data-k="">Mind (${d.items.length})</button>${cats.map(c=>`<button class="btn sm ${WV.cat===c?'gold':''}" data-a="wvCat" data-k="${c}">${esc(FUNC_HU[c]||c)}</button>`).join('')}</div></div>
  <div class="grid g3 mt">${items.map(b=>`<div class="panel"><div class="pb">
    <div style="display:flex;gap:10px;align-items:center">${wImg(`HW-BRAND-${b.code}-LOGO`,'logo.png',b.name_hu,64,'margin:0')}<div><b>${esc(b.name_hu)}</b><br><small>${esc(FUNC_HU[b.category]||b.category)} · „${esc(b.tagline||'')}”</small></div>
    ${wImg(`HW-IKON-${b.category}`,'ikon.png','ikon',36,'margin:0 0 0 auto')}</div>
    <div style="margin-top:10px">${wImg(`HW-BRAND-${b.code}-FELIRAT`,'felirat.png','felirat',56)}</div>
    ${b.assets&&b.assets.reklam?`<div style="margin-top:8px">${wImg(`HW-AD-${b.code}`,'reklam.png','reklám',90)}</div>`:''}
    <div style="display:flex;gap:4px;margin-top:8px">${(b.colors||[]).map(c=>`<span title="${esc(c)}" style="width:22px;height:22px;border-radius:6px;background:${esc(c)};border:1px solid #fff3"></span>`).join('')}</div>
    <p style="font-size:13px;color:var(--mut)">${esc(b.description||'')}</p><div class="hint" style="margin:0">Munkanév – jogi ellenőrzés nyitott.</div></div></div>`).join('')}</div>`;
}
function wvInst(d){
  return `<div class="grid g2 mt">${d.items.map(i=>`<div class="panel"><div class="pb"><div style="display:flex;gap:12px;align-items:center">${wImg(`HW-INST-${i.code}-LOGO`,'logo.png',i.name_hu,76,'margin:0')}
    <div><b>${esc(i.name_hu)}</b><br><small>${esc(FUNC_HU[i.function]||i.function)} · „${esc(i.tagline||'')}”</small></div>${wImg(`HW-IKON-${i.function}`,'ikon.png','ikon',36,'margin:0 0 0 auto')}</div>
    <div style="margin-top:10px">${wImg(`HW-INST-${i.code}-HOMLOKZAT`,'homlokzat.png','épületfelirat',60)}</div>
    <div class="grid g4" style="gap:6px;margin-top:8px">${['bejarat','nyitvatartas','utbaigazito','informacio'].map(f=>wImg(`HW-INST-${i.code}-TABLAK`,f+'.png',f,80)).join('')}</div>
    <p style="font-size:13px;color:var(--mut)">${esc(i.description||'')}</p><div class="row">${I('link')}Kapcsolódó NEMESIS-szolgáltatás<b><code>${esc(i.nemesis_service)}</code></b></div></div></div>`).join('')}</div>
  <div class="hint">Saját, fiktív RP-arculatok. Valós intézményi logó vagy címer nincs.</div>`;
}
const TRAFFIC = ['SEBESSEG_30','SEBESSEG_50','SEBESSEG_70','SEBESSEG_90','SEBESSEG_110','SEBESSEG_130','PARKOLO','PARKOLO_ZONA_A','PARKOLO_TAXI','VARAKOZNI_TILOS','TELEPULES_BUDAPEST','TELEPULES_BUDAPEST_VEGE','TELEPULES_GYOR','TELEPULES_SIOFOK',
  'KERULET_V','KERULET_XIII','AUTOPALYA_M1','AUTOPALYA_M7','AUTOPALYA_M0','IRANY_BELVAROS','IRANY_KORHAZ','IRANY_PECS','BUSZMEGALLO_ANDRASSY','MENETREND_ANDRASSY','TAXIALLOMAS','BENZINAR_PANNON','REPTER_TERMINAL','REPTER_KIJARAT','KIKOTO','GYALOGOS_BELVAROS','GYALOGOS_VAR'];
const STREET = ['UTCA_ANDRASSY_UT','UTCA_KOSSUTH_LAJOS_UTCA','UTCA_TEVE_UTCA','UTCA_SZABADSAG_TER','UTCA_RAKOCZI_FERENC_UTCA','UTCA_VACI_UTCA','UTCA_BARTOK_BELA_UT','UTCA_HUNGARIA_KORUT','HAZSZAM_1','HAZSZAM_4','HAZSZAM_12','HAZSZAM_24','HAZSZAM_62','HAZSZAM_101','HAZSZAM_7_A'];
function wvTraffic(){
  return `<div class="panel mt"><div class="ph">${I('flag','gi')} Közlekedési grafikák <span class="cnt">${TRAFFIC.length}</span></div><div class="pb"><div class="grid" style="gap:10px;grid-template-columns:repeat(auto-fill,minmax(120px,1fr))">${TRAFFIC.map(c=>`<div style="text-align:center">${wImg('HW-TRAFFIC-'+c,'tabla.png',c,90)}<small>${esc(c.replace(/_/g,' ').toLowerCase())}</small></div>`).join('')}</div></div></div>
  <div class="panel mt"><div class="ph">${I('pin','gi')} Utcanév- és házszámtáblák <span class="cnt">${STREET.length}</span></div><div class="pb"><div class="grid g4" style="gap:10px">${STREET.map(c=>`<div style="text-align:center">${wImg('HW-STREET-'+c,'tabla.png',c,c.startsWith('UTCA')?56:80)}</div>`).join('')}</div></div></div>
  <div class="hint">A táblák saját rajzok, a magyar közlekedési környezet hangulatában. A játékbeli közlekedési szabályokat a meglévő rendőrségi és járműrendszer kezeli (sebességmérés, büntetőpont, útdíj).</div>`;
}
function wvAds(s, l){
  return `<div class="panel mt"><div class="ph">${I('tag','gi')} Most futó, jóváhagyott hirdetések <span class="cnt">${l.items.length}</span></div><div class="pb">${l.items.length?`<div class="grid g3" style="gap:10px">${l.items.map(a=>`<div>${a.image?`<img src="${a.image}" alt="" style="width:100%;border-radius:10px">`:''}<b>${esc(a.title)}</b><br><small>${esc(a.advertiser)} · ${esc(a.surface_name)} · ${new Date(a.ends_at).toLocaleDateString('hu-HU')}-ig</small></div>`).join('')}</div>`:'<div class="hint" style="margin:0">Jelenleg nincs futó hirdetés.</div>'}</div></div>
  <div class="panel mt"><div class="ph">${I('list','gi')} Reklámfelületek <span class="cnt">${s.items.length}</span></div><div style="overflow:auto"><table class="tbl"><thead><tr><th>Azonosító</th><th>Típus</th><th>Felület</th><th>Méret</th><th class="r">Napidíj</th><th>Játékban</th></tr></thead><tbody>
    ${s.items.map(x=>`<tr><td>${esc(x.code)}</td><td>${esc(x.kindHu)}</td><td>${esc(x.name_hu)}</td><td>${esc(x.size_px)}</td><td class="r">${money(N(x.daily_fee))}</td><td>${x.game_display==='FIVEM_TEXTURED_MARKER'?tg(['FiveM-előnézet','b']):tg(['csak web','o'])}</td></tr>`).join('')}</tbody></table></div></div>
  <div class="hint">A hirdetési díj kizárólag virtuális NFt, a cég számlájáról. Valódi pénzes reklám vagy monetizáció nincs. Minden hirdetés moderáción megy át; a lejárt hirdetés nem jelenik meg.</div>`;
}
function wvPlaces(d){
  const kinds=Object.entries(d.kinds||{});
  return `<div class="panel mt"><div class="pb" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><input class="inp" id="wvPQ" placeholder="Helyszín keresése (pl. Andrássy, Győr, Repülőtér)…" value="${esc(WV.q)}" style="max-width:320px">
    <button class="btn sm gold" data-a="wvPS">${I('search')}Keresés</button><select class="sel" id="wvPK" data-a="wvPK" style="max-width:220px"><option value="">Minden típus</option>${kinds.map(([k,n])=>`<option value="${k}" ${WV.kind===k?'selected':''}>${esc(n)}</option>`).join('')}</select>
    <span class="hint" style="margin:0 0 0 auto">${d.total} találat</span></div></div>
  <div class="panel mt"><div style="overflow:auto"><table class="tbl"><thead><tr><th>Azonosító</th><th>Magyar név</th><th>Típus</th><th>Eredeti név</th><th>Irsz.</th><th>Virtuális cím</th><th>Platform</th></tr></thead><tbody>
  ${d.items.map(p=>`<tr><td class="nw">${esc(p.code)}</td><td><b>${esc(p.name_hu)}</b></td><td>${esc(p.kindHu)}</td><td>${esc(p.original_name||'—')}</td><td>${esc(p.postcode||'')}</td><td>${esc(p.address)}</td><td>web ✓ · FiveM ${p.platforms.fivem==='MAPPED'?'✓':'—'}</td></tr>`).join('')}</tbody></table></div>
  <div class="pb" style="display:flex;gap:8px"><button class="btn sm" data-a="wvPg" data-k="-1" ${WV.off<=0?'disabled':''}>Előző</button><button class="btn sm" data-a="wvPg" data-k="1" ${WV.off+d.items.length>=d.total?'disabled':''}>Következő</button></div></div>`;
}
A.wvTab = el => { WV.tab=el.dataset.k; WV.q=''; WV.off=0; render(); };
A.wvFn = el => { WV.fn=el.dataset.k; render(); };
A.wvCat = el => { WV.cat=el.dataset.k; render(); };
A.wvQ = () => { WV.q=($('#wvQ')||{}).value||''; render(); };
A.wvPS = () => { WV.q=($('#wvPQ')||{}).value||''; WV.off=0; render(); };
A.wvPK = () => { WV.kind=($('#wvPK')||{}).value||''; WV.off=0; render(); };
A.wvPg = el => { WV.off=Math.max(0,WV.off+40*Number(el.dataset.k)); render(); };
A.wvRefresh = () => { WV.d={}; render(); };

/* ---------------- Owner: Világszerkesztő ---------------- */
async function worldAdmLoad(d){
  const layers=Object.keys(WE.layers).filter(k=>WE.layers[k]);
  const res=await Promise.all(layers.map(l=>api(`/owner/world/layers?layer=${l}${WE.q?'&q='+encodeURIComponent(WE.q):''}`)));
  WE.items={}; layers.forEach((l,i)=>WE.items[l]=res[i].items);
  const [ver, val] = await Promise.all([api('/owner/world/versions'), api('/owner/world/validate')]);
  d.world={ver, val};
  if(WE.sub==='ads') d.world.ads=await api('/owner/world/ads');
  if(WE.sub==='arculat') d.world.br=await api('/owner/world/brandings');
  if(WE.sub==='naplo') d.world.log=await api('/owner/world/log?limit=150');
}
function weVisible(){ const out=[]; for(const [l,arr] of Object.entries(WE.items)) for(const it of arr||[]) if(it.x!=null&&(!WE.kind||it.kind===WE.kind)) out.push({...it,layer:l}); return out; }
function worldAdmBody(d){
  const w=d.world; if(!w) return loading();
  const subs=[['map','Térkép és szerkesztés','map'],['ver','Verziók','clock'],['io','Import / export','swap'],['ads','Reklám-moderáció','tag'],['arculat','Cégarculatok','user'],['naplo','Változásnapló','list']];
  const top=`<div class="panel"><div class="pb" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
    ${subs.map(([k,n,ic])=>`<button class="btn sm ${WE.sub===k?'gold':''}" data-a="weSub" data-k="${k}">${I(ic)}${n}</button>`).join('')}
    <span style="margin-left:auto" class="hint">Publikált verzió: <b>${w.ver.items.find(v=>v.published)?.version??'—'}</b> · Ellenőrzés: ${w.val.ok?tg(['hibátlan','g']):tg([w.val.errors.length+' hiba','r'])} ${w.val.warnings.length?tg([w.val.warnings.length+' figyelmeztetés','o']):''}</span>
    <button class="btn sm" data-a="weValidate">${I('check')}Ellenőrzés</button>${can('world.publish')?`<button class="btn sm gold" data-a="wePublish">${I('upload')}Publikálás</button>`:''}</div>
    <div class="hint" style="margin:0 14px 12px">A webes szerkesztő <b>nem módosítja automatikusan a játék fizikai világát</b>. A játékadapter (FiveM: nemesis-world) csak a publikált verziót olvassa, és külön ellenőrzi; a GTA VI-hoz nincs hivatalos eszköz.</div></div>`;
  if(WE.sub==='ver') return top+`<div class="panel mt"><div style="overflow:auto"><table class="tbl"><thead><tr><th>Verzió</th><th>Időpont</th><th>Szerző</th><th>Megjegyzés</th><th class="r">Helyszín</th><th class="r">Épület</th><th>Állapot</th><th></th></tr></thead><tbody>
    ${w.ver.items.map(v=>`<tr><td><b>${v.version}</b></td><td class="nw">${new Date(v.created_at).toLocaleString('hu-HU')}</td><td>${esc(v.username||'generált')}</td><td>${esc(v.note)}${v.restored_from?` <span class="tag b">visszaállítás: ${v.restored_from}.</span>`:''}</td><td class="r">${v.places}</td><td class="r">${v.buildings}</td><td>${v.published?tg(['publikált','g']):tg(['nem publikált','o'])}</td>
    <td>${can('world.publish')?`<button class="btn sm" data-a="weRestore" data-k="${v.version}">Visszaállítás</button>`:''}</td></tr>`).join('')}</tbody></table></div></div>`;
  if(WE.sub==='io') return top+`<div class="grid g2 mt"><div class="panel"><div class="ph">${I('download','gi')} Exportálás</div><div class="pb"><p class="hint" style="margin-top:0">A teljes szerkeszthető világ (helyszínek, épületek, bejáratok, pontok, reklámfelületek, platformleképezés) NEMESIS-WORLD-1 JSON-ként.</p><button class="btn gold" data-a="weExport">${I('download')}Letöltés</button></div></div>
    <div class="panel"><div class="ph">${I('upload','gi')} Importálás</div><div class="pb"><input type="file" id="weFile" accept="application/json" class="inp"><label class="fl">Indoklás</label><input class="inp" id="weImpR" maxlength="300">
    <div style="display:flex;gap:8px;margin-top:10px"><button class="btn" data-a="weImport" data-k="dry">Próba (nem módosít)</button>${can('world.publish')?`<button class="btn gold" data-a="weImport" data-k="apply">Importálás vázlatként</button>`:''}</div><div id="weImpOut" class="hint"></div></div></div></div>`;
  if(WE.sub==='ads') return top+`<div class="panel mt"><div style="overflow:auto"><table class="tbl"><thead><tr><th>Kampány</th><th>Cég</th><th>Cím</th><th>Felület</th><th>Időszak</th><th class="r">Díj</th><th>Állapot</th><th>Grafika</th><th></th></tr></thead><tbody>
    ${(w.ads?.items||[]).map(a=>`<tr><td>${esc(a.public_id)}</td><td>${esc(a.business)}</td><td>${esc(a.title)}</td><td>${esc(a.surface)}</td><td class="nw">${new Date(a.starts_at).toLocaleDateString('hu-HU')} – ${new Date(a.ends_at).toLocaleDateString('hu-HU')}</td><td class="r">${money(N(a.fee))}</td><td>${esc(a.status)}</td>
    <td>${wImg(a.asset_id,'reklam.png','',36)}</td><td>${a.status==='BEKULDVE'?`<button class="btn sm gold" data-a="weAd" data-k="${a.public_id}" data-v="1">Jóváhagyás</button> <button class="btn sm red" data-a="weAd" data-k="${a.public_id}" data-v="0">Elutasítás</button>`:''}</td></tr>`).join('')||'<tr><td colspan="9" class="hint">Nincs hirdetés.</td></tr>'}</tbody></table></div></div>`;
  if(WE.sub==='arculat') return top+`<div class="panel mt"><div style="overflow:auto"><table class="tbl"><thead><tr><th>Kérelem</th><th>Cég</th><th>Megjelenített név</th><th>Színek</th><th>Szlogen</th><th>Állapot</th><th></th></tr></thead><tbody>
    ${(w.br?.items||[]).map(r=>`<tr><td>${esc(r.public_id)}</td><td>${esc(r.business)}</td><td><b>${esc(r.display_name)}</b></td><td>${(r.colors||[]).map(c=>`<span style="display:inline-block;width:16px;height:16px;border-radius:4px;background:${esc(c)}"></span>`).join(' ')}</td><td>${esc(r.tagline||'')}</td><td>${esc(r.status)}</td>
    <td>${r.status==='BEKULDVE'?`<button class="btn sm gold" data-a="weBr" data-k="${r.public_id}" data-v="1">Jóváhagyás</button> <button class="btn sm red" data-a="weBr" data-k="${r.public_id}" data-v="0">Elutasítás</button>`:''}</td></tr>`).join('')||'<tr><td colspan="7" class="hint">Nincs kérelem.</td></tr>'}</tbody></table></div></div>`;
  if(WE.sub==='naplo') return top+`<div class="panel mt"><div style="overflow:auto;max-height:640px"><table class="tbl"><thead><tr><th>Időpont</th><th>Elem</th><th>Azonosító</th><th>Művelet</th><th>Szerző</th><th>Indoklás</th></tr></thead><tbody>
    ${(w.log?.items||[]).map(l=>`<tr><td class="nw">${new Date(l.created_at).toLocaleString('hu-HU')}</td><td>${esc(l.entity)}</td><td>${esc(l.entity_code)}</td><td>${esc(l.action)}</td><td>${esc(l.username||'')}</td><td>${esc(l.reason)}</td></tr>`).join('')||'<tr><td colspan="6" class="hint">Még nincs változás.</td></tr>'}</tbody></table></div></div>`;
  // térkép + rétegek + szerkesztő
  const vis=weVisible(); const f=WE.form; const kinds=[...new Set(vis.map(i=>i.kind))].sort();
  const errs=w.val.errors.slice(0,8).map(e=>`<div class="row" style="color:#ff8a8a">${esc(e.code)}<b>${esc(e.entity||'')} ${esc(e.id||'')}</b></div>`).join('');
  return top+`<div class="grid gside mt">
    <div class="panel" style="align-self:start;padding:0"><div id="mapslot" style="height:min(680px,calc(100vh - 220px));min-height:420px"></div></div>
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="ph">${I('layers','gi')} Rétegek</div><div class="pb" style="display:flex;gap:6px;flex-wrap:wrap">
        ${Object.keys(WE.layers).map(l=>`<button class="btn sm ${WE.layers[l]?'gold':''}" data-a="weLayer" data-k="${l}"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${WE_C[l]};margin-right:6px"></span>${WE_N[l]}${WE.items[l]?` (${WE.items[l].length})`:''}</button>`).join('')}
        <input class="inp" id="weQ" placeholder="Helyszínkereső (név)…" value="${esc(WE.q)}" style="margin-top:6px"><button class="btn sm" data-a="weSearch">${I('search')}Keresés</button>
        <select class="sel" id="weKind" data-a="weKind"><option value="">Minden kategória</option>${kinds.map(k=>`<option value="${k}" ${WE.kind===k?'selected':''}>${esc(FUNC_HU[k]||k)}</option>`).join('')}</select></div></div>
      ${f?weForm(f):`<div class="panel"><div class="pb"><div class="hint" style="margin:0">Kattints egy jelölőre a szerkesztéshez. Szerkesztés közben a térképre kattintás a koordinátát állítja.</div>
        <button class="btn blk" style="margin-top:10px" data-a="weNew" data-k="BUILDING">${I('plus')}Új épület</button><button class="btn blk" style="margin-top:6px" data-a="weNew" data-k="POINT">${I('plus')}Új interakciós pont</button><button class="btn blk" style="margin-top:6px" data-a="weNew" data-k="AD_SURFACE">${I('plus')}Új reklámfelület</button></div></div>`}
      ${errs?`<div class="panel"><div class="ph">${I('alert','gi')} Publikálás előtti hibák</div><div class="pb">${errs}</div></div>`:''}
    </div></div>`;
}
function weForm(f){
  const L=f.layer; const isB=L==='BUILDING';
  const prev = f.preview?`<div style="margin:8px 0">${f.preview}</div>`:'';
  return `<div class="panel" style="border-color:${WE_C[L]}88"><div class="ph">${I('edit','gi')} ${f.code?esc(WE_N[L].replace(/k$/,'')+' – '+f.code):'Új elem'}</div><div class="pb">${prev}
    ${!f.code?`<label class="fl">Azonosító</label><input class="inp" id="weCode" value="${esc(f.newCode||'')}" placeholder="${{BUILDING:'HW-EP-01234',POINT:'HW-IP-01234',AD_SURFACE:'HW-RF-0123',PLACE:'HW-UT-9001',ENTRANCE:'HW-BJ-01234'}[L]}">`:''}
    <label class="fl">Magyar név</label><input class="inp" id="weName" value="${esc(f.name||'')}" maxlength="120">
    ${isB?`<div class="grid g2" style="gap:8px"><div><label class="fl">Irányítószám</label><input class="inp" id="wePc" value="${esc(f.postcode||'')}" maxlength="4"></div><div><label class="fl">Funkció</label><select class="sel" id="weFn">${Object.entries(FUNC_HU).map(([k,n])=>`<option value="${k}" ${f.kind===k?'selected':''}>${esc(n)}</option>`).join('')}</select></div></div>
      <label class="fl">Virtuális cím</label><input class="inp" id="weAddr" value="${esc(f.address||'')}" placeholder="Budapest, Nádor utca 12.">`:''}
    <div class="row" style="margin-top:8px">${I('pin')}Koordináta (magyar térkép)<b>X ${f.x??'–'} · Y ${f.y??'–'}</b></div>
    <div class="grid g2" style="gap:8px"><div><label class="fl">X</label><input class="inp" id="weX" value="${f.x??''}" inputmode="decimal"></div><div><label class="fl">Y</label><input class="inp" id="weY" value="${f.y??''}" inputmode="decimal"></div></div>
    <label class="fl">Indoklás (kötelező, naplózva)</label><input class="inp" id="weReason" maxlength="300"><div class="err" id="weErr"></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px"><button class="btn gold" data-a="weSave">${I('check')}Mentés vázlatként</button><button class="btn" data-a="weCancel">Mégse</button>
      ${f.code?`<button class="btn" data-a="weFivem">${I('map')}FiveM-leképezés</button><button class="btn" data-a="weHist">${I('clock')}Előzmények</button><button class="btn red" data-a="weRetire">Visszavonás</button>`:''}</div>
    <div class="hint">A mentés a szerkesztői adatbázist módosítja; a játékban csak publikálás és a játékadapter ellenőrzése után jelenik meg.</div></div></div>`;
}
A.weSub = el => { WE.sub=el.dataset.k; WE.form=null; admLoad(); };
A.weLayer = el => { WE.layers[el.dataset.k]=!WE.layers[el.dataset.k]; admLoad().then(()=>sendPins()); };
A.weSearch = () => { WE.q=($('#weQ')||{}).value||''; admLoad().then(()=>sendPins()); };
A.weKind = () => { WE.kind=($('#weKind')||{}).value||''; render(); sendPins(); };
function weSelect(layer, code){
  const it=(WE.items[layer]||[]).find(x=>x.code===code); if(!it) return;
  WE.form={layer, code:it.code, name:it.name, kind:it.kind, x:it.x, y:it.y, address:layer==='BUILDING'?it.address:null, postcode:null};
  if(layer==='BUILDING') api('/world/buildings/'+code).then(b=>{ if(WE.form&&WE.form.code===code){ WE.form.postcode=b.postcode; WE.form.address=b.address;
    const s=(b.assets||[]).find(a=>/-(HOMLOKZAT|FELIRAT)$/.test(a)); WE.form.preview=s?wImg(s, s.endsWith('HOMLOKZAT')?'homlokzat.png':'felirat.png','előnézet',60):''; render(); } }).catch(()=>{});
  render(); post({type:'fly',x:it.x,y:it.y,z:16,title:it.name,sub:it.code,kind:WE_N[layer]});
}
function weRead(){ const f=WE.form; if(!f) return; const v=id=>($(id)||{}).value;
  Object.assign(f,{name:v('#weName'),x:v('#weX')===''?null:Number(v('#weX')),y:v('#weY')===''?null:Number(v('#weY')),reason:v('#weReason')});
  if(f.layer==='BUILDING') Object.assign(f,{postcode:v('#wePc'),address:v('#weAddr'),kind:v('#weFn')});
  if(!f.code) f.newCode=(v('#weCode')||'').toUpperCase(); }
A.weNew = el => { WE.form={layer:el.dataset.k, code:null, name:'', x:null, y:null, kind:el.dataset.k==='BUILDING'?'EGYEB':null}; render(); };
A.weCancel = () => { WE.form=null; render(); sendPins(); };
A.weSave = async () => { weRead(); const f=WE.form; const err=m=>{ const e=$('#weErr'); if(e) e.textContent=m; };
  const data={name_hu:f.name,x:f.x,y:f.y};
  if(f.layer==='BUILDING') Object.assign(data,{postcode:f.postcode,address:f.address,function:f.kind});
  if(!f.code){ data.code=f.newCode; if(f.layer==='POINT') Object.assign(data,{kind:'INFORMACIO',service_route:'/api/world (információ)'}); if(f.layer==='AD_SURFACE') Object.assign(data,{kind:'OPLAKAT',daily_fee:1000,size_px:'1024x512'}); }
  try{ const r=f.code?await api(`/owner/world/${f.layer}/${f.code}`,{method:'PUT',body:{reason:f.reason,data}}):await api(`/owner/world/${f.layer}`,{method:'POST',body:{reason:f.reason,data}});
    toast(`Mentve (vázlat): ${r.code}`); WE.form=null; await admLoad(); sendPins(); }catch(e){ err(errOf(e)); } };
A.weRetire = () => { const f=WE.form; modal('Elem visszavonása', `<p>${esc(f.name)} (${esc(f.code)}) visszavonásra kerül; az előzmények megmaradnak.</p><label class="fl">Indoklás</label><input class="inp" name="reason"><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Visszavonás',cls:'red',fn:()=>{ api(`/owner/world/${f.layer}/${f.code}`,{method:'DELETE',body:{reason:mForm().reason}}).then(()=>{ closeModal(); WE.form=null; admLoad().then(sendPins); }).catch(e=>{ const x=$('.modal .err'); if(x) x.textContent=errOf(e); }); return false; }}]); };
A.weFivem = () => { const f=WE.form; modal('FiveM-leképezés – '+f.code, `<p class="hint">GTA V (Los Santos) koordináta, a magyar térképtől függetlenül. Az „ellenőrzött” jelölés csak valódi klienses mérés leírásával adható. GTA VI leképezés nem adható meg (nincs hivatalos azonosító).</p>
  <div class="grid g4" style="gap:8px">${['x','y','z','heading'].map(k=>`<div><label class="fl">${k}</label><input class="inp" name="${k}" inputmode="decimal"></div>`).join('')}</div><label class="fl">Katalóguspont (opcionális)</label><input class="inp" name="catalogPoint" placeholder="pl. BANK_LEGIO">
  <label class="chk"><input type="checkbox" name="verified"> Valódi FiveM-kliensben ellenőrizve</label><label class="fl">Ellenőrzés leírása</label><input class="inp" name="verifiedNote"><label class="fl">Indoklás</label><input class="inp" name="reason"><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Mentés',cls:'gold',fn:()=>{ const m=mForm(); api(`/owner/world/${f.layer}/${f.code}/platform`,{method:'PUT',body:{platform:'FIVEM',x:+m.x,y:+m.y,z:+m.z,heading:m.heading===''?undefined:+m.heading,catalogPoint:m.catalogPoint||undefined,verified:!!m.verified,verifiedNote:m.verifiedNote,reason:m.reason}})
    .then(()=>{ closeModal(); toast('FiveM-leképezés mentve (publikálás után érvényes).'); }).catch(e=>{ const x=$('.modal .err'); if(x) x.textContent=errOf(e); }); return false; }}]); };
A.weHist = async () => { const f=WE.form; let h; try{ h=await api(`/owner/world/log?code=${f.code}`); }catch(e){ return toast(errOf(e),'bad'); }
  modal('Előzmények – '+f.code, `<table class="tbl"><thead><tr><th>Időpont</th><th>Művelet</th><th>Szerző</th><th>Indoklás</th></tr></thead><tbody>${h.items.map(x=>`<tr><td class="nw">${new Date(x.created_at).toLocaleString('hu-HU')}</td><td>${esc(x.action)}</td><td>${esc(x.username||'')}</td><td>${esc(x.reason)}</td></tr>`).join('')||'<tr><td colspan="4">Nincs előzmény.</td></tr>'}</tbody></table>`, [{t:'Bezárás',fn:()=>true}], {wide:true}); };
A.weValidate = async () => { let v; try{ v=await api('/owner/world/validate'); }catch(e){ return toast(errOf(e),'bad'); }
  modal('Publikálás előtti ellenőrzés', `<p>${v.ok?'<b style="color:var(--green)">Hibátlan – publikálható.</b>':`<b style="color:#ff8a8a">${v.errors.length} hiba</b>`}</p>${v.errors.map(e=>`<div class="row">${esc(e.code)}<b>${esc(e.entity||'')} ${esc(e.id||'')} ${esc(e.msg||e.asset||'')}</b></div>`).join('')}
    ${v.warnings.map(w=>`<div class="row" style="color:var(--gold2)">${esc(w.code)}<b>${esc(w.msg||w.asset||w.id||'')}${w.count?' ('+w.count+')':''}</b></div>`).join('')}`, [{t:'Bezárás',fn:()=>true}], {wide:true}); };
A.wePublish = () => modal('Világ publikálása', `<p class="hint">A publikálás új verziót hoz létre. A játékadapter ezt külön ellenőrzi és alkalmazza – a weben a játék fizikai világa nem változik.</p><label class="fl">Megjegyzés / indoklás</label><input class="inp" name="reason"><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Publikálás',cls:'gold',fn:()=>{ api('/owner/world/publish',{method:'POST',body:{reason:mForm().reason}}).then(r=>{ closeModal(); toast(`Publikálva: ${r.version}. verzió`); admLoad(); }).catch(e=>{ const x=$('.modal .err'); if(x) x.textContent=errOf(e); }); return false; }}]);
A.weRestore = el => modal(`Visszaállítás – ${el.dataset.k}. verzió`, `<p class="hint">A kiválasztott verzió állapota kerül vissza, és új verzió készül (a köztes módosítások a változásnaplóban megmaradnak).</p><label class="fl">Indoklás</label><input class="inp" name="reason"><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Visszaállítás',cls:'gold',fn:()=>{ api(`/owner/world/versions/${el.dataset.k}/restore`,{method:'POST',body:{reason:mForm().reason}}).then(r=>{ closeModal(); toast(`Visszaállítva → ${r.version}. verzió`); admLoad(); }).catch(e=>{ const x=$('.modal .err'); if(x) x.textContent=errOf(e); }); return false; }}]);
A.weExport = async () => { try{ const d=await api('/owner/world/export'); const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([JSON.stringify(d)],{type:'application/json'})); a.download=`nemesis-vilag-${new Date().toISOString().slice(0,10)}.json`; a.click(); }catch(e){ toast(errOf(e),'bad'); } };
A.weImport = async el => { const fi=$('#weFile'); const out=$('#weImpOut'); if(!fi||!fi.files[0]) return toast('Válassz fájlt.','bad');
  try{ const payload=JSON.parse(await fi.files[0].text()); const r=await api('/owner/world/import',{method:'POST',body:{reason:($('#weImpR')||{}).value,dryRun:el.dataset.k==='dry',payload}});
    out.innerHTML=r.ok?`Rendben. Helyszín: ${r.summary.places} · épület: ${r.summary.buildings} · pont: ${r.summary.points}${r.applied?' – <b>importálva vázlatként</b>.':' – próba, semmi nem változott.'}`:`<span style="color:#ff8a8a">Hibás import: ${r.errors.slice(0,6).map(e=>esc(e.code+' '+e.id)).join(', ')}</span>`;
  }catch(e){ out.textContent=errOf(e); } };
A.weAd = el => modal(el.dataset.v==='1'?'Hirdetés jóváhagyása':'Hirdetés elutasítása (díj visszatérítéssel)', `<label class="fl">Indoklás</label><input class="inp" name="reason"><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Mentés',cls:'gold',fn:()=>{ api(`/owner/world/ads/${el.dataset.k}/decide`,{method:'POST',body:{approve:el.dataset.v==='1',reason:mForm().reason}}).then(()=>{ closeModal(); admLoad(); }).catch(e=>{ const x=$('.modal .err'); if(x) x.textContent=errOf(e); }); return false; }}]);
A.weBr = el => modal(el.dataset.v==='1'?'Arculat jóváhagyása':'Arculat elutasítása', `<label class="fl">Indoklás</label><input class="inp" name="reason"><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Mentés',cls:'gold',fn:()=>{ api(`/owner/world/brandings/${el.dataset.k}/decide`,{method:'POST',body:{approve:el.dataset.v==='1',reason:mForm().reason}}).then(()=>{ closeModal(); admLoad(); }).catch(e=>{ const x=$('.modal .err'); if(x) x.textContent=errOf(e); }); return false; }}]);

// térkép: a világszerkesztő rétegei jelölőkként; kattintás → kijelölés vagy koordináta
{ const _sp=sendPins; sendPins = function(){
  if(cur()==='admin'&&ADM.tab==='vilag'){ post({type:'pins',pins:weVisible().map(i=>({id:i.layer+'|'+i.code,x:i.x,y:i.y,n:i.name,d:`${WE_N[i.layer]} · ${i.code}${i.status&&i.status!=='PUBLISHED'?' · '+i.status:''}`,k:WE_N[i.layer],c:WE_C[i.layer],i:(i.layer[0])}))}); post({type:'draft',points:null}); return; }
  return _sp(); }; }
addEventListener('message',e=>{ const d=e.data||{}; if(!(cur()==='admin'&&ADM.tab==='vilag')) return;
  if(d.type==='pinClick'&&d.id&&String(d.id).includes('|')&&!(WE.form&&!WE.form.code)){ const [l,c]=String(d.id).split('|'); weSelect(l,c); }
  if(d.type==='mapClick'&&WE.form){ if(d.pin&&String(d.pin).includes('|')&&WE.form.code){ const [l,c]=String(d.pin).split('|'); if(c!==WE.form.code) return weSelect(l,c); }
    weRead(); WE.form.x=Math.round(d.x*100)/100; WE.form.y=Math.round(d.y*100)/100; if(WE.form.layer==='BUILDING'&&!WE.form.address&&d.road) WE.form.address=`${d.ker?'Budapest':(d.near||'')}, ${d.road} 1.`; render(); } });
{ const _af=AFTER.admin; AFTER.admin = () => { if(_af) _af(); if(ADM.tab==='vilag'&&ADM.data.world&&WE.sub==='map'){ ensureMap(); requestAnimationFrame(placeMap); setTimeout(placeMap,120); setTimeout(sendPins,150);
  const slot=$('#mapslot'); if(slot){ const ro=new ResizeObserver(()=>{ if(!slot.isConnected) return ro.disconnect(); placeMap(); }); ro.observe(slot); } } }; }
