/* =========================================================
   NEMESIS – Budapest RP  |  állampolgári & gazdasági rendszer
   ========================================================= */
(function(){
"use strict";
const IMG = window.__IMG || {};
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Math.round(n).toLocaleString('hu-HU').replace(/[  ]/g,' ').replace(/,/g,' ');
const money = n => fmt(n)+' NFt';
const sgn = n => (n>0?'+ ':'– ')+money(Math.abs(n));
const uid = () => Math.random().toString(36).slice(2,9);
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));

/* ---------------- ICONS ---------------- */
const P = {
 home:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
 bank:'<path d="M3 21h18M5 21v-9M9.5 21v-9M14.5 21v-9M19 21v-9M2.5 10h19L12 3.5z"/>',
 car:'<path d="M5 17H3v-5l2.2-5.2A2 2 0 0 1 7 5.6h10a2 2 0 0 1 1.8 1.2L21 12v5h-2"/><path d="M3 12h18"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5"/>',
 box:'<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
 brief:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
 pin:'<path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
 file:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h8"/>',
 cart:'<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 2-1.5L21 8H6"/>',
 users:'<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.9 3.1-7 7-7s7 3.1 7 7"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 13.2c2.8.3 5 2.6 5 5.8"/>',
 headset:'<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="2.5" y="14" width="4" height="6" rx="1.5"/><rect x="17.5" y="14" width="4" height="6" rx="1.5"/><path d="M20 20c0 1.5-2 2-5 2h-2"/>',
 gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
 cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
 bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
 mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>',
 chev:'<path d="m6 9 6 6 6-6"/>', chevr:'<path d="m9 6 6 6-6 6"/>',
 right:'<path d="M5 12h14M13 6l6 6-6 6"/>', left:'<path d="M19 12H5M11 6l-6 6 6 6"/>',
 eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
 eyeoff:'<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.4 3.3M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
 swap:'<path d="M4 8h15l-3-3M20 16H5l3 3"/>', plus:'<path d="M12 5v14M5 12h14"/>', minus:'<path d="M5 12h14"/>',
 minusc:'<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>', list:'<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
 coins:'<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v4c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 10v4c0 1.7 3.6 3 8 3s8-1.3 8-3v-4M4 14v4c0 1.7 3.6 3 8 3s8-1.3 8-3v-4"/>',
 wallet:'<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/>',
 cash:'<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
 layers:'<path d="m12 3 9 4.5-9 4.5-9-4.5z"/><path d="m3 12 9 4.5 9-4.5M3 16.5 12 21l9-4.5"/>',
 chart:'<path d="M3 20h18"/><path d="M6 16v-3M10 16V9M14 16v-5M18 16V6"/>',
 trend:'<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
 shield:'<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
 shieldc:'<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
 shieldstar:'<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m12 8 1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z"/>',
 alert:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5h.01"/>',
 check:'<path d="m5 12 5 5 9-10"/>', x:'<path d="M6 6l12 12M18 6 6 18"/>',
 lock:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
 unlock:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/>',
 fuel:'<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10"/><path d="M14 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
 heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>',
 msg:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
 send:'<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>', trash:'<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
 logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
 wrench:'<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
 target:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
 map:'<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
 building:'<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 7h.01M15 7h.01M9 11h.01M15 11h.01M9 15h.01M15 15h.01M10 21v-3h4v3"/>',
 phone:'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
 gem:'<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M12 21 8 9l4-6 4 6z"/>',
 food:'<path d="M4 11h16a8 8 0 0 0-16 0zM3 14h18M5 17h14l-1 3H6z"/>',
 med:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5h8v2M12 10.5v6M9 13.5h6"/>',
 key:'<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 9.2-9.2M17 6l3 3M15 8l2 2"/>',
 edit:'<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
 refresh:'<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>',
 star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
 gift:'<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8S10.5 3 8 3a2.5 2.5 0 0 0 0 5M12 8s1.5-5 4-5a2.5 2.5 0 0 1 0 5"/>',
 checkbox:'<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m8 12 3 3 5-6"/>',
 flag:'<path d="M4 21V4M4 4h12l-2 4 2 4H4"/>', ticket:'<path d="M3 8a2 2 0 0 0 0 4v0a2 2 0 0 0 0 4v2h18v-2a2 2 0 0 1 0-4 2 2 0 0 1 0-4V6H3z"/><path d="M13 6v2M13 11v2M13 16v2"/>',
 tag:'<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="8" cy="8" r="1.5"/>',
 download:'<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>', upload:'<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>',
 route:'<circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="5" r="2.5"/><path d="M8.5 19H17a3.5 3.5 0 0 0 0-7H7a3.5 3.5 0 0 1 0-7h8.5"/>',
 menu:'<path d="M3 6h18M3 12h18M3 18h18"/>', info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
 hammer:'<path d="m15 12-8.4 8.4a2.1 2.1 0 0 1-3-3L12 9"/><path d="M17.6 15 22 10.6 13.4 2 9 6.4z"/>',
 crown:'<path d="M3 18h18M4 8l4 4 4-7 4 7 4-4-2 10H6z"/>', music:'<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
 nlogo:'<path d="M4 20 12 4h4l-5 10 5 6h-4l-3-4-2 4z"/>'
};
const I = (n, cls='') => `<svg class="i ${cls}" viewBox="0 0 24 24">${P[n]||''}</svg>`;

/* ---------------- TIME ---------------- */
const START = new Date(2026,2,18,20,47,0).getTime();
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const WD = ['V','H','K','Sze','Cs','P','Szo'];
const p2 = n => String(n).padStart(2,'0');
const gnow = () => START + (Date.now() - S.t0);
const fDate = ts => { const d=new Date(ts); return `${d.getFullYear()}.${p2(d.getMonth()+1)}.${p2(d.getDate())}.`; };
const fTime = ts => { const d=new Date(ts); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
function rel(ts){
  const d=new Date(ts), n=new Date(gnow());
  const day = x => Math.floor((new Date(x.getFullYear(),x.getMonth(),x.getDate())).getTime()/DAY);
  const diff = day(n)-day(d);
  if(diff===0) return 'Ma, '+fTime(ts);
  if(diff===1) return 'Tegnap, '+fTime(ts);
  return fDate(ts)+' '+fTime(ts);
}
const daysLeft = ts => Math.ceil((ts - gnow())/DAY);

/* ---------------- DATA ---------------- */
const PLAYERS = [
 {id:'NB-31877',name:'Szabó Dániel',job:'Autókereskedő',fac:'Civil',on:true,c:'#e9b44c'},
 {id:'NB-22041',name:'Horváth Petra',job:'Logisztikai vezető',fac:'Civil',on:true,c:'#e889b5'},
 {id:'NB-10552',name:'Nagy Gergő',job:'Rendőr főtörzsőrmester',fac:'BRFK',on:true,c:'#5b8cff'},
 {id:'NB-40913',name:'Tóth Anna',job:'Mentőtiszt',fac:'OMSZ',on:false,c:'#ff6b6b'},
 {id:'NB-55120',name:'Varga Máté',job:'Autószerelő',fac:'Civil',on:true,c:'#7bd88f'},
 {id:'NB-61734',name:'Kiss Réka',job:'Ügyvéd',fac:'Civil',on:false,c:'#c49bff'},
 {id:'NB-70019',name:'Molnár Ákos',job:'Sofőr – Nemesis Logistics',fac:'Civil',on:true,c:'#4fd1c5'},
 {id:'NB-12345',name:'Farkas Zoltán',job:'Főpolgármester',fac:'Önkormányzat',on:false,c:'#f6ad55'},
 {id:'NB-88410',name:'Balogh Kristóf',job:'Raktáros – Nemesis Logistics',fac:'Civil',on:true,c:'#90cdf4'},
 {id:'NB-90233',name:'Lakatos Erik',job:'Taxis',fac:'Civil',on:true,c:'#fbd38d'}
];
const ITEMDEF = {
 'Elektronika':{ic:'phone',c:'#5b8cff'}, 'Ékszer':{ic:'gem',c:'#e6bd62'}, 'Étel/ital':{ic:'food',c:'#f0a63a'},
 'Gyógyászat':{ic:'med',c:'#ff5a62'}, 'Eszköz':{ic:'wrench',c:'#a6adbb'}, 'Kulcs':{ic:'key',c:'#e6bd62'}
};
function DEF(){
 const t = (h,m,dd=0) => START - dd*DAY - ((20*60+47)-(h*60+m))*MIN;
 return {
  v:3, t0:Date.now(), logged:true,
  player:{name:'Kovács Bence',role:'Állampolgár',id:'NB-48219',age:28,address:'XIII. kerület, Budapest',job:'Vállalkozó (Nemesis Logistics Kft.)',faction:'Civil',
   phone:'+36 30 482 1919',birth:'1998.02.11.',origin:'Budapest',bio:'Fiatal, ambiciózus vállalkozó a XIII. kerületből. A Nemesis Logistics Kft. alapítója – a város egyik leggyorsabban növekvő szállítmányozási cége.',
   level:27,xp:68,rep:84,playtime:412,
   stats:{health:92,armor:45,hunger:72,thirst:64,stamina:88},
   licenses:[{n:'Személyi igazolvány',ok:true,exp:'2031.05.12.'},{n:'B kategóriás jogosítvány',ok:true,exp:'2029.11.02.'},{n:'A kategóriás jogosítvány',ok:true,exp:'2029.11.02.'},{n:'Vállalkozói igazolvány',ok:true,exp:'Határozatlan'},{n:'Fegyvertartási engedély',ok:false},{n:'Pilóta engedély',ok:false}],
   skills:[{n:'Vezetés',v:82},{n:'Kereskedelem',v:74},{n:'Állóképesség',v:61},{n:'Szerelés',v:46},{n:'Lövészet',v:31}]},
  bank:{cash:125000,account:2625000,business:78000000,savings:4000000},
  card:{num:'4821',frozen:false},
  hist:[61.2e6,63.5e6,62.1e6,64.8e6,66.4e6,65.2e6,69.9e6,72.4e6,71.6e6,76.8e6,80.3e6,84.75e6],
  tx:[
   {id:uid(),t:'Bevétel (vállalkozás)',a:2500000,ic:'in',ts:t(18,22),acc:'business'},
   {id:uid(),t:'Kiadás (üzemanyag)',a:-58000,ic:'out',ts:t(17,41),acc:'account'},
   {id:uid(),t:'Átutalás érkezett',a:1200000,ic:'bank',ts:t(16,3),acc:'account',from:'Szabó Dániel'},
   {id:uid(),t:'Járműbiztosítás',a:-320000,ic:'car',ts:t(19,27,1),acc:'account'},
   {id:uid(),t:'Bérek kifizetése',a:-1900000,ic:'out',ts:t(10,0,2),acc:'business'},
   {id:uid(),t:'Bevétel (vállalkozás)',a:3100000,ic:'in',ts:t(18,5,3),acc:'business'},
   {id:uid(),t:'Rezsi – Luxusvilla',a:-85000,ic:'out',ts:t(9,12,4),acc:'account'},
   {id:uid(),t:'Kamatjóváírás (megtakarítás)',a:14800,ic:'in',ts:t(0,1,5),acc:'savings'},
   {id:uid(),t:'Vásárlás – Ruhabolt (VII. ker.)',a:-46500,ic:'out',ts:t(15,40,5),acc:'account'},
   {id:uid(),t:'Átutalás érkezett',a:650000,ic:'bank',ts:t(12,15,6),acc:'account',from:'Varga Máté'}
  ],
  notifs:[
   {id:'n_tax',title:'Adóbefizetés esedékes',sub:'Határidő: 2026.03.25. (7 nap)',type:'danger',ic:'alert',go:'ugyintezes',read:false,ts:t(8,0)},
   {id:'n_ins',title:'Biztosítás lejár',sub:'Audi RS6 (NB-001) – 3 nap múlva',type:'warn',ic:'shield',go:'jarmuvek',read:false,ts:t(7,30)},
   {id:'n_mkt',title:'Új piactéri ajánlat',sub:'BMW M5 (2022) – 41 000 000 NFt',type:'info',ic:'file',go:'piacter',read:false,ts:t(6,10)},
   {id:uid(),title:'Sikeres átutalás',sub:'650 000 NFt érkezett – Varga Máté',type:'ok',ic:'bank',go:'bank',read:true,ts:t(12,15,6)}
  ],
  vehicles:[
   {id:'v1',name:'Audi RS6 Avant',year:2023,plate:'NB-001',value:24500000,ins:START+3*DAY,fuel:62,km:18420,hp:600,color:'Mythos fekete',loc:'m_garage',locked:true,img:'car'},
   {id:'v2',name:'Volkswagen Golf R',year:2022,plate:'NB-002',value:11000000,ins:START+64*DAY,fuel:88,km:32110,hp:320,color:'Lapiz kék',loc:'m_villa',locked:true,img:'car'},
   {id:'v3',name:'Yamaha YZF-R1',year:2021,plate:'NB-003',value:7000000,ins:START+120*DAY,fuel:41,km:9880,hp:200,color:'Racing kék',loc:'m_szabadsag',locked:false,img:'car'}
  ],
  props:[
   {id:'p1',name:'Luxusvilla – Rózsadomb',addr:'II. kerület, Pasaréti út 112.',value:110000000,size:320,rooms:6,garage:3,bills:85000,billsDue:true,rent:false,rentRate:0,rentAcc:0,img:'house',loc:'m_villa',type:'Villa'},
   {id:'p2',name:'Penthouse – Váci út',addr:'XIII. kerület, Váci út 76.',value:30000000,size:142,rooms:3,garage:1,bills:42000,billsDue:false,rent:true,rentRate:6000,rentAcc:84000,img:'city',loc:'m_pent',type:'Lakás'}
  ],
  biz:[
   {id:'b1',name:'Nemesis Logistics Kft.',type:'Szállítmányozás & raktározás',value:12000000,level:3,pending:850000,lastTick:Date.now(),fleet:6,addr:'XI. kerület, Hengermalom út 41.',
    week:[1.8,2.1,2.4,1.9,2.6,3.1,2.5],
    emps:[{n:'Horváth Petra',r:'Logisztikai vezető',s:650000,id:'NB-22041'},{n:'Molnár Ákos',r:'Sofőr',s:420000,id:'NB-70019'},{n:'Balogh Kristóf',r:'Raktáros',s:380000,id:'NB-88410'},{n:'Pap Lilla',r:'Könyvelő',s:450000,id:'NB-77102'}]}
  ],
  cands:[{n:'Simon Bálint',r:'Sofőr',s:400000,sk:72},{n:'Fekete Nóra',r:'Diszpécser',s:430000,sk:81},{n:'Lakatos Erik',r:'Raktáros',s:350000,sk:58}],
  items:[
   {id:'i1',name:'iFruit 15 Pro telefon',cat:'Elektronika',qty:1,price:450000,w:.2},
   {id:'i2',name:'Laptop',cat:'Elektronika',qty:1,price:380000,w:2},
   {id:'i3',name:'Arany karóra',cat:'Ékszer',qty:1,price:600000,w:.1},
   {id:'i4',name:'Aranylánc',cat:'Ékszer',qty:1,price:317000,w:.2},
   {id:'i5',name:'Designer napszemüveg',cat:'Ékszer',qty:1,price:180000,w:.1},
   {id:'i6',name:'Elsősegélycsomag',cat:'Gyógyászat',qty:5,price:15000,w:1},
   {id:'i7',name:'Kötszer',cat:'Gyógyászat',qty:10,price:2500,w:.1},
   {id:'i8',name:'Szendvics',cat:'Étel/ital',qty:8,price:1500,w:.3},
   {id:'i9',name:'Ásványvíz',cat:'Étel/ital',qty:10,price:500,w:.5},
   {id:'i10',name:'Energiaital',cat:'Étel/ital',qty:2,price:1000,w:.3},
   {id:'i11',name:'Szerszámkészlet',cat:'Eszköz',qty:1,price:85000,w:4},
   {id:'i12',name:'Benzinkanna (10 L)',cat:'Eszköz',qty:2,price:12000,w:5},
   {id:'i13',name:'Rádió adóvevő',cat:'Eszköz',qty:1,price:95000,w:.5},
   {id:'i14',name:'Kulcscsomó (NB-001–003)',cat:'Kulcs',qty:3,price:0,w:.05}
  ],
  taxes:[
   {id:'t1',n:'Ingatlanadó – 2026/Q1',a:420000,due:'2026.03.25.',paid:false},
   {id:'t2',n:'Gépjárműadó – 2026/I. félév',a:186000,due:'2026.03.25.',paid:false},
   {id:'t3',n:'Társasági adó – Nemesis Logistics Kft.',a:1250000,due:'2026.03.31.',paid:false},
   {id:'t4',n:'Iparűzési adó – 2025/Q4',a:310000,due:'2026.02.28.',paid:true}
  ],
  fines:[
   {id:'f1',n:'Gyorshajtás – Andrássy út (87 km/h / 50)',a:45000,date:'2026.03.12.',by:'BRFK – Nagy Gergő',paid:false},
   {id:'f2',n:'Tilosban parkolás – V. ker., Október 6. utca',a:15000,date:'2026.03.15.',by:'Közterület-felügyelet',paid:false}
  ],
  reqs:[{id:'r0',n:'Lakcímváltozás bejelentése',st:'Jóváhagyva',ts:t(11,0,9),doneAt:0}],
  market:[
   {id:'m1',name:'BMW M5 Competition',year:2022,cat:'Jármű',price:41000000,seller:'Szabó Dániel',img:'car',desc:'625 LE, 21 000 km, első tulajdonostól, teljes szervizkönyv. Garázsban tartott.',hp:625,ts:t(6,10)},
   {id:'m2',name:'Mercedes-AMG G63',year:2021,cat:'Jármű',price:58000000,seller:'Kiss Réka',img:'car',desc:'Obszidián fekete, Night csomag, 38 000 km.',hp:585,ts:t(14,2,1)},
   {id:'m3',name:'Lamborghini Urus',year:2022,cat:'Jármű',price:92000000,seller:'Farkas Zoltán',img:'car',desc:'Giallo Auge, carbon csomag, 12 000 km.',hp:650,ts:t(10,40,2)},
   {id:'m4',name:'Garzonlakás – Corvin negyed',cat:'Ingatlan',price:18500000,seller:'Tóth Anna',img:'house',desc:'VIII. kerület, 38 m², felújított, erkélyes.',size:38,rooms:1,ts:t(9,0,1)},
   {id:'m5',name:'Iroda – Bank Center',cat:'Ingatlan',price:45000000,seller:'NFt Ingatlan Zrt.',img:'city',desc:'V. kerület, 110 m², panorámás iroda a Szabadság téren.',size:110,rooms:4,ts:t(16,30,3)},
   {id:'m6',name:'Pizzéria – Király utca',cat:'Vállalkozás',price:25000000,seller:'Varga Máté',img:'city',desc:'VII. kerület, bejáratott pizzéria 3 alkalmazottal, napi stabil bevétellel.',ts:t(13,0,2)},
   {id:'m7',name:'Arany Rolex Submariner',cat:'Tárgy',price:1200000,seller:'Lakatos Erik',img:'crate',desc:'Eredeti doboz és papírok.',icat:'Ékszer',ts:t(19,10,1)},
   {id:'m8',name:'Gamer PC (RTX)',cat:'Tárgy',price:650000,seller:'Balogh Kristóf',img:'crate',desc:'Csúcskategóriás gép, monitorral.',icat:'Elektronika',ts:t(11,20,4)}
  ],
  convs:[
   {id:'c1',with:'Szabó Dániel',pid:'NB-31877',unread:false,msgs:[{me:false,t:'Szia Bence! Láttam, hogy nézted a BMW M5-öt. 41 millió a hirdetési ár, de egy jó ajánlatra nyitott vagyok. 😉',ts:t(6,12)}]},
   {id:'c2',with:'Horváth Petra',pid:'NB-22041',unread:false,msgs:[{me:false,t:'Főnök, a mai fuvarok rendben lezajlottak. A bevételt átvezettem a cégszámlára.',ts:t(18,25)},{me:true,t:'Szuper, köszi Petra! Holnap 9-kor eligazítás.',ts:t(18,40)}]},
   {id:'c3',with:'NFt Bank ügyfélszolgálat',pid:'BANK',unread:false,msgs:[{me:false,t:'Tisztelt Ügyfelünk! Megtakarítási számlája kamata 4,5%-ra emelkedett.',ts:t(9,0,3)}]}
  ],
  posts:[
   {id:'po1',by:'Farkas Zoltán',pid:'NB-12345',ts:t(17,5),txt:'Tisztelt budapestiek! Hétvégén a Lánchíd forgalma lezárásra kerül a fesztivál miatt. Kérjük, használják a Margit hidat! 🌉',likes:41,liked:false,cm:[{by:'Varga Máté',t:'Végre egy normális rendezvény!'}]},
   {id:'po2',by:'Nagy Gergő',pid:'NB-10552',ts:t(14,48),txt:'A BRFK felhívja a figyelmet: az Andrássy úton fokozott sebességellenőrzés lesz egész héten. Lassíts, és érj haza épségben! 🚓',likes:27,liked:true,cm:[]},
   {id:'po3',by:'Szabó Dániel',pid:'NB-31877',ts:t(11,30),txt:'Új szállítmány érkezett a szalonba! BMW M5, G63, Urus – nézzétek meg a Piactéren. 🔥',likes:18,liked:false,cm:[{by:'Kovács Bence',t:'Az M5 nagyon tetszik, írok!'}]}
  ],
  events:[
   {id:'e1',n:'Éjszakai autós találkozó',w:'Kopaszi-gát',d:'2026.03.20. 22:00',go:false},
   {id:'e2',n:'Rooftop buli – 360 Bar',w:'VI. ker., Andrássy út',d:'2026.03.21. 21:00',go:true},
   {id:'e3',n:'Városházi lakossági fórum',w:'V. ker., Városháza',d:'2026.03.23. 18:00',go:false}
  ],
  tickets:[
   {id:'#4821',title:'Eltűnt jármű a garázsból',cat:'Hiba / bug',pr:'Közepes',st:'Lezárva',ts:t(14,0,8),msgs:[{me:true,t:'Szerver restart után eltűnt a Golf R a garázsból.',ts:t(14,0,8)},{me:false,by:'Admin – Kriszti',t:'Szia! Visszaraktuk a járművet a II. kerületi garázsba. Jó játékot!',ts:t(15,10,8)}]}
  ],
  settings:{notif:true,sound:true,hideBalance:false,anim:true,twofa:true,email:true,lang:'hu'},
  mapPins:[]
 };
}
let S;
function load(){
  try{ const r=localStorage.getItem('nemesis_rp_v3'); if(r){ S=JSON.parse(r); if(S.v===3) return; } }catch(e){}
  S=DEF();
}
function save(){ if(typeof LIVE!=='undefined'&&LIVE.on){ try{ localStorage.setItem('nemesis_live_ui', JSON.stringify({settings:S.settings})); }catch(e){} return; } try{ localStorage.setItem('nemesis_rp_v3', JSON.stringify(S)); }catch(e){} }
load();

/* ---------------- MAP LOCATIONS (big map coords 1000x620) ---------------- */
const CATS = {
  prop:{n:'Ingatlanjaim',ic:'home',c:'#3ddc84'},
  veh:{n:'Járműveim (garázs)',ic:'car',c:'#4d8dff'},
  work:{n:'Munkahelyem',ic:'brief',c:'#e6bd62'},
  pub:{n:'Közszolgálat',ic:'shieldstar',c:'#ff4d55'},
  svc:{n:'Szolgáltatások',ic:'wrench',c:'#dfe2e8'},
  evt:{n:'Események',ic:'cal',c:'#ff6fb1'}
};
const LOCS = [
  {id:'m_villa',c:'prop',n:'Luxusvilla – Rózsadomb',d:'II. ker., Rómer Flóris utca 112.',x:448.4,y:488.3},
  {id:'m_pent',c:'prop',n:'Penthouse – Újlipótváros',d:'XIII. ker., Szövetség utca 76.',x:491.6,y:471.1},
  {id:'m_garage',c:'veh',n:'Saját garázs – XIII.',d:'XIII. ker., Horánszky utca 11.',x:496.6,y:465.9},
  {id:'m_szabadsag',c:'veh',n:'Parkoló – Belváros',d:'V. ker., Pál utca',x:494.0,y:513.8},
  {id:'m_work',c:'work',n:'Nemesis Logistics Kft. telephely',d:'XI. ker., Szent István utca 41.',x:462.6,y:525.6},
  {id:'m_brfk',c:'pub',n:'BRFK – Rendőrkapitányság',d:'XIII. ker., Petőfi Sándor utca 4–6.',x:488.2,y:478.6},
  {id:'m_korhaz',c:'pub',n:'Szent János Kórház',d:'XII. ker., Istenhegyi út 1–3.',x:428.6,y:495.7},
  {id:'m_varoshaza',c:'pub',n:'Városháza / Kormányablak',d:'V. ker., Nap utca 9.',x:497.0,y:506.6},
  {id:'m_tuzolto',c:'pub',n:'Tűzoltóság – VIII.',d:'VIII. ker., Henszlmann Imre utca',x:496.9,y:531.5},
  {id:'m_mol',c:'svc',n:'MOL benzinkút',d:'X. ker., Harmat utca 49.',x:563.1,y:501.1},
  {id:'m_szerviz',c:'svc',n:'Varga Autószerviz',d:'XIV. ker., Stefánia út 162.',x:537.5,y:436.3},
  {id:'m_bank',c:'svc',n:'NFt Bank központ',d:'V. ker., Eötvös utca 9.',x:491.4,y:518.1},
  {id:'m_allee',c:'svc',n:'Allee bevásárlóközpont',d:'XI. ker., Varsányi Irén utca 8.',x:458.6,y:531.1},
  {id:'m_ruha',c:'svc',n:'Ruhabolt – Erzsébet körút',d:'VII. ker., Erzsébet körút 26.',x:506.5,y:501.4},
  {id:'m_e1',c:'evt',n:'Éjszakai autós találkozó',d:'IX. ker., Duna-part – 2026.03.20. 22:00',x:472.0,y:542.1},
  {id:'m_e2',c:'evt',n:'Rooftop buli – 360 Bar',d:'VI. ker., Szent István utca – 2026.03.21. 21:00',x:498.9,y:488.6},
  {id:'m_e3',c:'evt',n:'Városházi fórum',d:'V. ker., Városháza – 2026.03.23. 18:00',x:498.2,y:505.4}
];
const ME_POS = {x:491.6,y:471.1};
const PINI={prop:'H',veh:'G',work:'M',pub:'K',svc:'S',evt:'E'};

/* ---------------- HELPERS ---------------- */
const ACC = {account:'Bankszámla',business:'Vállalkozási számla',cash:'Készpénz',savings:'Megtakarítás'};
const bankTotal = () => S.bank.cash+S.bank.account+S.bank.business+S.bank.savings;
const sum = (a,f) => a.reduce((s,x)=>s+f(x),0);
const vehVal = () => sum(S.vehicles,v=>v.value);
const propVal = () => sum(S.props,p=>p.value);
const bizVal = () => sum(S.biz,b=>b.value);
const itemVal = () => sum(S.items,i=>i.qty*i.price);
const itemCnt = () => sum(S.items,i=>i.qty);
const wealth = () => vehVal()+propVal()+bizVal()+itemVal();
const unread = () => S.notifs.filter(n=>!n.read).length;
const hideAmt = v => S.settings.hideBalance ? '••••••• NFt' : money(v);
const pName = id => (PLAYERS.find(p=>p.id===id)||{}).name;
const initials = n => n.split(' ').map(x=>x[0]).slice(0,2).join('');
const pColor = n => { const p=PLAYERS.find(x=>x.name===n); if(p) return p.c; let h=0; for(const ch of n) h=(h*31+ch.charCodeAt(0))%360; return `hsl(${h},60%,65%)`; };
const avatar = (n, cls='pav') => n===S.player.name ? `<div class="${cls}" style="background-image:url(${IMG.portrait})"></div>` : `<div class="${cls}" style="background:${pColor(n)}">${esc(initials(n))}</div>`;

function addTx(t,a,ic,acc,extra){ S.tx.unshift(Object.assign({id:uid(),t,a,ic:ic||(a>=0?'in':'out'),ts:gnow(),acc},extra||{})); S.hist.push(bankTotal()); if(S.hist.length>24) S.hist.shift(); }
function notify(title,sub,type,ic,go,silent){ S.notifs.unshift({id:uid(),title,sub,type:type||'info',ic:ic||'bell',go:go||'',read:false,ts:gnow()}); if(!silent && S.settings.notif) toast(title+' – '+sub, type==='danger'?'bad':'info'); updBadge(); }
function pay(amount, acc){
  if(acc==='account' && S.card.frozen){ toast('A bankkártyád zárolva van – oldd fel a Bank oldalon.','bad'); return false; }
  if(S.bank[acc] < amount){ toast(`Nincs elég fedezet (${ACC[acc]}: ${money(S.bank[acc])})`,'bad'); return false; }
  S.bank[acc]-=amount; return true;
}
function accSel(name='acc', def='account', incl=['account','business','cash']){
  return `<select class="sel" name="${name}">${incl.map(k=>`<option value="${k}" ${k===def?'selected':''}>${ACC[k]} – ${money(S.bank[k])}</option>`).join('')}</select>`;
}
const parseAmt = v => { const n = parseInt(String(v||'').replace(/[^\d]/g,''),10); return isNaN(n)?0:n; };

/* ---------------- TOAST / MODAL ---------------- */
function toast(msg, type='ok'){
  const el=document.createElement('div'); el.className='toast '+type;
  el.innerHTML = I(type==='ok'?'check':type==='bad'?'alert':'info')+'<span>'+esc(msg)+'</span>';
  $('#toasts').appendChild(el);
  setTimeout(()=>{el.style.transition='.3s';el.style.opacity='0';el.style.transform='translateY(8px)';},3600);
  setTimeout(()=>el.remove(),4000);
}
let MB = [];
function modal(title, body, btns, opt={}){
  MB = btns||[];
  $('#ov').innerHTML = `<div class="modal ${opt.wide?'wide':''}"><div class="mh">${opt.icon?`<span class="gsq">${I(opt.icon)}</span>`:''}${esc(title)}<button class="x" data-a="close">${I('x')}</button></div><div class="mb">${body}</div>${MB.length?`<div class="mf">${MB.map((b,i)=>`<button class="btn ${b.cls||''}" data-mb="${i}">${b.ic?I(b.ic):''}${esc(b.t)}</button>`).join('')}</div>`:''}</div>`;
  $('#ov').classList.add('open');
  const f=$('#ov input:not([type=checkbox]),#ov textarea'); if(f && !opt.nofocus) setTimeout(()=>f.focus(),60);
  opt.onOpen && opt.onOpen($('#ov .modal'));
}
const closeModal = () => { $('#ov').classList.remove('open'); $('#ov').innerHTML=''; MB=[]; };
const mForm = () => { const o={}; $$('#ov [name]').forEach(e=>o[e.name]= e.type==='checkbox'?e.checked:e.value); return o; };
const mErr = m => { const e=$('#ov .err'); if(e) e.textContent=m; else toast(m,'bad'); return false; };
function confirmBox(title, text, fn, cls='gold', label='Megerősítés'){
  modal(title, `<p style="color:#d3d6dc;line-height:1.55">${text}</p>`, [{t:'Mégse',fn:()=>true},{t:label,cls,fn}], {icon:'alert'});
}
const sug = (vals) => `<div class="amt-sug">${vals.map(v=>`<button type="button" data-a="sug" data-v="${v}">${fmt(v)}</button>`).join('')}</div>`;

/* ---------------- ROUTER ---------------- */
const NAV = [
 ['fooldal','Főpult','home'],['karakter','Karakterem','user'],['bank','NFt Bank','bank'],['jarmuvek','Járműveim','car'],
 ['ingatlanok','Ingatlanaim','home'],['targyak','Tárgyaim (Inventory)','box'],['vallalkozasok','Vállalkozásaim','brief'],
 ['munka','Munkahelyem','clock'],['allasok','Állásportál','search'],['fuvar','Fuvarozás','route'],['boltok','Üzletek','cart'],['hitelek','Hitelek','coins'],['adozas','Adózás','file'],['statisztika','Gazdasági statisztikák','chart'],
 ['terkep','Budapest térkép','pin'],['ugyintezes','Ügyintézés','file'],['piacter','Piactér','cart'],
 ['kozosseg','Közösség','users'],['tamogatas','Támogatás (Ticket)','headset'],['beallitasok','Beállítások','gear']
];
const UI = {dstate:{}, bstate:{}, mf:'all', invCat:'Összes', invSel:null, txF:'all', txQ:'', ugyTab:'adok', mktTab:'Összes', mktQ:'', mktSort:'new', mapCats:{prop:1,veh:1,work:1,pub:1,svc:1,evt:1}, mapSel:null, route:null, ticket:null, conv:'c1', bizSel:0};
const cur = () => (location.hash.replace(/^#\/?/,'').split('?')[0]) || 'fooldal';
function go(p){ if(cur()===p) render(); else location.hash='#'+p; }
window.addEventListener('hashchange', ()=>{ render(); window.scrollTo(0,0); });

function hero(t, s, act=''){
  return `<section class="hero" style="background-image:url(${IMG.herobg})"><h1>${t}</h1><p>${s}</p>${act?`<div class="hact">${act}</div>`:''}</section>`;
}
function render(){
  const isLive = typeof LIVE!=='undefined'&&LIVE.on&&LIVE.me; let p = cur();
  if(isLive && !LIVE.char && !cxNoChar(p)){ p='admin'; if(location.hash!=='#admin') history.replaceState(null,'','#admin'); }
  const fn = (isLive && (p!=='admin'||admTabs().length) && PAGES_LIVE[p]) || PAGES[p] || PAGES.fooldal;
  let nav = isLive && admTabs().length ? NAV.concat([['admin','Adminisztráció','shieldstar']]) : NAV;
  if(isLive && typeof govNav==='function') nav = cxNav(govNav(nav));
  $('#nav').innerHTML = nav.map(([k,n,ic])=>`<a href="#${k}" class="${k===p?'on':''}">${I(ic)}<span>${n}</span></a>`).join('');
  $('#view').innerHTML = fn();
  if(isLive && [].includes(p)){ const h=$('#view .hero h1'); if(h) h.insertAdjacentHTML('beforeend',' <span class="tag o" style="vertical-align:middle;font-size:11px">DEMÓ – következő fázis</span>'); }
  if(isLive && p==='admin' && !ADM.loadedFor){ ADM.loadedFor=1; admLoad(); }
  AFTER[p] && AFTER[p]();
  if(isLive && AFTER[p+'_live']) AFTER[p+'_live']();
  if(p!=='terkep'&&typeof placeMap==='function') placeMap();
  updBadge(); $('#side').classList.remove('open');
}
function updBadge(){
  const n=unread(); const b=$('#bellBadge'); b.textContent=n; b.style.display=n?'grid':'none';
  const m=S.convs.filter(c=>c.unread).length; const mb=$('#mailBadge'); mb.textContent=m; mb.style.display=m?'grid':'none';
}

/* =========================================================
   PAGES
   ========================================================= */
const PAGES = {}, AFTER = {};

function spark(){
  const h=S.hist, mn=Math.min(...h), mx=Math.max(...h), W=140, H=56;
  const pts=h.map((v,i)=>[i*(W/(h.length-1)), H-6-((v-mn)/(mx-mn||1))*(H-14)]);
  let d='M'+pts.map(p=>p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' L');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="sg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#3ddc84" stop-opacity=".25"/><stop offset="1" stop-color="#3ddc84" stop-opacity="0"/></linearGradient><filter id="gl"><feGaussianBlur stdDeviation="2"/></filter></defs><path d="${d} L${W} ${H} L0 ${H}Z" fill="url(#sg)"/><path d="${d}" fill="none" stroke="#3ddc84" stroke-width="3" filter="url(#gl)" opacity=".7"/><path d="${d}" fill="none" stroke="#5cf29c" stroke-width="2"/></svg>`;
}
const TXI = {in:['right','pos'],out:['right','neg'],bank:['bank','gold'],car:['car','gold']};
function txIcon(t){
  if(t.ic==='in') return `<span style="color:var(--green)">${I('right')}</span>`;
  if(t.ic==='out') return `<span style="color:var(--red)">${I('left')}</span>`;
  return `<span style="color:var(--gold)">${I(t.ic)}</span>`;
}
function notifIcon(n){
  const c = n.type==='danger'?'#ff4d55':n.type==='warn'?'#e6bd62':n.type==='ok'?'#3ddc84':'#6aa2ff';
  return `<span class="ic" style="color:${c}">${I(n.ic)}</span>`;
}
function notifItem(n){
  return `<button class="ni ${n.type==='danger'?'danger':''} ${n.read?'read':''}" data-a="openNotif" data-id="${n.id}">${notifIcon(n)}<div><b>${esc(n.title)}</b><small>${esc(n.sub)}</small></div><span class="ch">${I('chevr')}</span></button>`;
}

/* ---------- FŐPULT ---------- */
const DM = [
  {c:'prop',x:16.8,y:26.7,loc:'m_villa'},{c:'veh',x:87.8,y:19.2,loc:'m_garage'},{c:'veh',x:63.1,y:52.9,loc:'m_szabadsag'},
  {c:'pub',x:75,y:71.3,loc:'m_brfk'},{c:'work',x:17.8,y:82.1,loc:'m_work'},{c:'svc',x:57,y:86,loc:'m_mol',ex:1},{c:'evt',x:40,y:24,loc:'m_e1',ex:1},{c:'svc',x:33,y:62,loc:'m_bank',ex:1}
];
PAGES.fooldal = () => {
  const p=S.player, b=S.bank;
  const notifs = S.notifs.filter(n=>!n.read).slice(0,3);
  const nl = notifs.length ? notifs : S.notifs.slice(0,3);
  const leg = [['all','Saját helyszíneim','checkbox','#fff'],['prop','Ingatlanjaim','home','#3ddc84'],['veh','Járműveim (garázs)','car','#4d8dff'],['work','Munkahelyem','brief','#e6bd62'],['pub','Közszolgálat','shieldstar','#ff4d55'],['svc','Szolgáltatások','wrench','#dfe2e8'],['evt','Események','cal','#ff6fb1']];
  return hero('Üdvözöllek a NEMESIS – Budapest RP rendszerében!','A főváros digitális állampolgári és gazdasági központja.') + `
  <div class="grid g-row1">
    <div class="panel prof">
      <div class="pic" style="background-image:url(${IMG.portrait})"></div>
      <div class="inf">
        <svg class="wm" viewBox="0 0 24 24" fill="currentColor">${P.nlogo}</svg>
        <h2>${esc(p.name)} <span class="vchk" title="Ellenőrzött állampolgár">${I('check')}</span></h2>
        <div class="role">${esc(p.role)}</div>
        <div class="kv">
          <div>ID: <span>${esc(p.id)}</span></div>
          <div>Életkor: <span>${p.age} év</span></div>
          <div>Lakhely: <span>${esc(p.address)}</span></div>
          <div>Foglalkozás: <span>${esc(p.job)}</span></div>
          <div>Frakció: <span>${esc(p.faction)}</span></div>
        </div>
        <a class="glink" href="#karakter">Részletes profil megtekintése ${I('right')}</a>
      </div>
    </div>
    <div class="panel">
      <div class="ph">${I('bank','gi')} NFt Bank <span class="sub">– Egyenlegem</span></div>
      ${spark()}
      <div class="pb" style="padding-bottom:4px">
        <div class="big green">${hideAmt(bankTotal())} <button class="eye" data-a="toggleHide" title="Egyenleg elrejtése">${I(S.settings.hideBalance?'eyeoff':'eye')}</button></div>
        <div class="rows">
          <div class="row">${I('wallet')}Készpénz<b>${hideAmt(b.cash)}</b></div>
          <div class="row">${I('cash')}Bankszámla<b>${hideAmt(b.account)}</b></div>
          <div class="row">${I('layers')}Vállalkozási számla<b>${hideAmt(b.business)}</b></div>
          <div class="row">${I('trend')}Megtakarítás / Befektetés<b>${hideAmt(b.savings)}</b></div>
        </div>
      </div>
      <div class="bbtns">
        <button class="btn gold" data-a="transfer">${I('swap')}Átutalás</button>
        <button class="btn" data-a="deposit">${I('plus')}Pénz befizetés</button>
        <button class="btn" data-a="withdraw">${I('minusc')}Pénz kivét</button>
        <a class="btn" href="#bank">${I('list')}Részletek</a>
      </div>
    </div>
    <div class="panel wealth">
      <div class="watermark" style="background-image:url(${IMG.parl})"></div>
      <div class="ph"><span class="gsq">${I('coins')}</span> Vagyonom összesen</div>
      <div class="pb">
        <div class="big goldt">${hideAmt(wealth())}</div>
        <div class="rows" style="margin-top:14px;gap:6px">
          <div class="row">${I('car')}Járművek értéke<b>${hideAmt(vehVal())}</b></div>
          <div class="row">${I('home')}Ingatlanok értéke<b>${hideAmt(propVal())}</b></div>
          <div class="row">${I('brief')}Vállalkozások értéke<b>${hideAmt(bizVal())}</b></div>
          <div class="row">${I('box')}Tárgyak (becsült érték)<b>${hideAmt(itemVal())}</b></div>
        </div>
      </div>
    </div>
  </div>

  <div class="grid g-row2 mt">
    ${[['jarmuvek','car','Járműveim',S.vehicles.length,'car'],['ingatlanok','house','Ingatlanaim',S.props.length,'home'],['vallalkozasok','city','Vállalkozásaim',S.biz.length,'brief'],['targyak','crate','Tárgyaim',itemCnt(),'box']].map(([r,img,t,n,ic])=>`
      <a class="panel qc" href="#${r}"><div class="im" style="background-image:url(${IMG[img]})"></div><div class="tx"><b>${I(ic)}${t}</b><span>${n} db</span><span class="ar">${I('right')}</span></div></a>`).join('')}
  </div>

  <div class="grid g-row3 mt">
    <div class="panel mapcard">
      <div class="ph"><span class="gsq">${I('map')}</span> Budapest – Interaktív térkép <a class="more" href="#terkep">Térkép megnyitása ${I('right')}</a></div>
      <div class="mapbox">
        <div class="legend">${leg.map(([k,n,ic,c])=>`<button class="${UI.mf===k?'on':''}" data-a="mf" data-k="${k}"><span style="color:${c}">${I(ic)}</span>${n}</button>`).join('')}</div>
        <div class="mapwrap" id="dmap">
          <div class="mapin" id="dmapin"><img src="${IMG.mapclean}" alt="Budapest térkép">
            ${DM.map((m,i)=>`<div class="mk ${mkHidden(m)?'hid':''}" style="left:${m.x}%;top:${m.y}%;color:${CATS[m.c].c}" data-a="dmk" data-loc="${m.loc}" title="${esc((LOCS.find(l=>l.id===m.loc)||{}).n)}">${I(CATS[m.c].ic)}</div>`).join('')}
            <div class="me-dot" style="left:58%;top:30%" title="A te pozíciód"></div>
          </div>
          <div class="mctl"><div class="grp"><button data-a="dz" data-z="1.25">${I('plus')}</button><button data-a="dz" data-z="0.8">${I('minus')}</button></div><button data-a="dz" data-z="0">${I('target')}</button></div>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="ph">${I('bell','gi')} Értesítések ${unread()?`<span class="cnt">${unread()}</span>`:''} <button class="more" data-a="allNotifs">Összes megtekintése ${I('right')}</button></div>
      <div class="nlist">${nl.length?nl.map(notifItem).join(''):'<div class="empty">Nincs új értesítés</div>'}</div>
    </div>
    <div class="panel">
      <div class="ph">${I('clock','gi')} Legutóbbi aktivitások</div>
      <div class="alist">${S.tx.slice(0,4).map(t=>`<div class="ai"><span class="ic">${txIcon(t)}</span><div><b>${esc(t.t)}</b><small>${rel(t.ts)}</small></div><span class="amt ${t.a>=0?'pos':'neg'}">${S.settings.hideBalance?'•••':sgn(t.a)}</span></div>`).join('')}</div>
    </div>
  </div>
  <a class="banner" href="#kozosseg" style="background-image:url(${IMG.banner})" aria-label="NEMESIS – Éld a főváros életét"></a>`;
};
function mkHidden(m){ if(UI.mf==='all') return !!m.ex; return m.c!==UI.mf; }
let dPan=null;
AFTER.fooldal = () => { dPan = makePan($('#dmap'), $('#dmapin'), {aspect:507/240, state:UI.dstate}); };

/* generic pan/zoom */
function makePan(wrap, inner, o){
  if(!wrap) return null;
  let s=1, x=0, y=0, W, H;
  const size = () => { W = wrap.clientWidth; H = o.aspect ? W/o.aspect : o.h*(W/o.w); };
  const fit = () => { size(); s=1; x=0; y=(wrap.clientHeight-H)/2; apply(); };
  const st=o.state||{};
  const apply = () => {
    const sw=W*s, sh=H*s, cw=wrap.clientWidth, ch=wrap.clientHeight;
    x = sw<=cw ? (cw-sw)/2 : clamp(x, cw-sw, 0);
    y = sh<=ch ? (ch-sh)/2 : clamp(y, ch-sh, 0);
    inner.style.width=W+'px'; inner.style.height=H+'px';
    inner.style.transform=`translate(${x}px,${y}px) scale(${s})`; inner.style.setProperty('--ks',(1/Math.sqrt(s)).toFixed(3));
    if(o.state){ o.state.s=s; o.state.rx=x/W; o.state.ry=y/H; }
  };
  const zoom = (f, cx=wrap.clientWidth/2, cy=wrap.clientHeight/2) => { const ns=clamp(s*f,1,4); x=cx-(cx-x)*(ns/s); y=cy-(cy-y)*(ns/s); s=ns; apply(); };
  const focus = (fx,fy,ns=2.2) => { s=ns; x=wrap.clientWidth/2-fx*W*s; y=wrap.clientHeight/2-fy*H*s; apply(); };
  let dr=null;
  wrap.addEventListener('pointerdown', e=>{ if(e.target.closest('button,.mk,.mpanel,[data-a]')) return; dr={sx:e.clientX,sy:e.clientY,x,y}; wrap.classList.add('drag'); wrap.setPointerCapture(e.pointerId); });
  wrap.addEventListener('pointermove', e=>{ if(!dr) return; x=dr.x+e.clientX-dr.sx; y=dr.y+e.clientY-dr.sy; apply(); });
  const up=()=>{ dr=null; wrap.classList.remove('drag'); };
  wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
  wrap.addEventListener('wheel', e=>{ e.preventDefault(); const r=wrap.getBoundingClientRect(); zoom(e.deltaY<0?1.15:0.87, e.clientX-r.left, e.clientY-r.top); }, {passive:false});
  if(o.state&&o.state.s){ size(); s=o.state.s; x=o.state.rx*W; y=o.state.ry*H; apply(); } else fit();
  const ro = new ResizeObserver(()=>{ if(!wrap.isConnected) return ro.disconnect(); size(); apply(); }); ro.observe(wrap);
  return {zoom, fit, focus};
}

/* ---------- KARAKTEREM ---------- */
PAGES.karakter = () => {
  const p=S.player, st=p.stats;
  const sb=(n,v,c)=>`<div class="statbar"><div><b>${n}</b><span>${Math.round(v)}%</span></div><div class="bar ${c}"><i style="width:${v}%"></i></div></div>`;
  return hero('Karakterem','Személyes adatok, statisztikák, okmányok és képességek.',`<button class="btn gold" data-a="editProfile">${I('edit')}Profil szerkesztése</button>`) + `
  <div class="grid gside">
    <div class="grid">
      <div class="panel prof">
        <div class="pic" style="background-image:url(${IMG.portrait});width:240px"></div>
        <div class="inf">
          <svg class="wm" viewBox="0 0 24 24" fill="currentColor">${P.nlogo}</svg>
          <h2>${esc(p.name)} <span class="vchk">${I('check')}</span></h2>
          <div class="role">${esc(p.role)} · Szint ${p.level}</div>
          <dl class="kvs" style="max-width:520px">
            <dt>Állampolgári azonosító</dt><dd>${esc(p.id)}</dd>
            <dt>Születési dátum</dt><dd>${esc(p.birth)} (${p.age} év)</dd>
            <dt>Születési hely</dt><dd>${esc(p.origin)}</dd>
            <dt>Lakhely</dt><dd>${esc(p.address)}</dd>
            <dt>Foglalkozás</dt><dd>${esc(p.job)}</dd>
            <dt>Frakció</dt><dd>${esc(p.faction)}</dd>
            <dt>Telefonszám</dt><dd>${esc(p.phone)}</dd>
          </dl>
          <p style="margin-top:14px;color:#c9ccd3;font-size:13.5px;line-height:1.55;max-width:560px">${esc(p.bio)}</p>
        </div>
      </div>
      <div class="grid g4">
        <div class="panel stat"><small>${I('star')}Szint</small><b>${p.level}</b><div class="bar" style="margin-top:8px"><i style="width:${p.xp}%"></i></div><em>${p.xp}% a következő szintig</em></div>
        <div class="panel stat"><small>${I('clock')}Játékidő</small><b>${p.playtime} óra</b><em>Regisztrált: 2025.09.14.</em></div>
        <div class="panel stat"><small>${I('crown')}Hírnév</small><b>${p.rep} / 100</b><em>Megbízható polgár</em></div>
        <div class="panel stat"><small>${I('coins')}Teljes vagyon</small><b>${hideAmt(wealth()+bankTotal())}</b><em>Vagyon + egyenleg</em></div>
      </div>
      <div class="grid g2">
        <div class="panel"><div class="ph">${I('heart','gi')} Állapot</div><div class="pb">
          ${sb('Egészség',st.health,'rd')}${sb('Páncél',st.armor,'bl')}${sb('Éhség',st.hunger,'')}${sb('Szomjúság',st.thirst,'bl')}${sb('Állóképesség',st.stamina,'gr')}
          <div class="hint">Étel, ital és gyógyszer a <a href="#targyak" style="color:var(--gold2)">Tárgyaim</a> menüben használható.</div>
        </div></div>
        <div class="panel"><div class="ph">${I('trend','gi')} Képességek</div><div class="pb">
          ${p.skills.map(s=>sb(s.n,s.v,'')).join('')}
          <button class="btn sm" data-a="train">${I('plus')}Edzés a konditeremben (15 000 NFt)</button>
        </div></div>
      </div>
    </div>
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="ph">${I('file','gi')} Okmányok és engedélyek</div><div class="pb">
        ${p.licenses.map(l=>`<div class="lic"><span style="color:${l.ok?'var(--green)':'var(--dim)'}">${I(l.ok?'shieldc':'shield')}</span><div>${esc(l.n)}${l.ok&&l.exp?`<div class="hint" style="margin:2px 0 0">Érvényes: ${esc(l.exp)}</div>`:''}</div><span class="tag ${l.ok?'g':''}">${l.ok?'Érvényes':'Nincs'}</span></div>`).join('')}
        <a class="btn blk" style="margin-top:12px" href="#ugyintezes" data-a="ugyTab" data-t="okmanyok">${I('file')}Okmányügyintézés</a>
      </div></div>
      <div class="panel"><div class="ph">${I('brief','gi')} Gyors áttekintés</div><div class="pb">
        <div class="row">${I('car')}Járművek<b>${S.vehicles.length} db</b></div>
        <div class="row">${I('home')}Ingatlanok<b>${S.props.length} db</b></div>
        <div class="row">${I('brief')}Vállalkozások<b>${S.biz.length} db</b></div>
        <div class="row">${I('box')}Tárgyak<b>${itemCnt()} db</b></div>
        <div class="row">${I('alert')}Nyitott bírságok<b>${S.fines.filter(f=>!f.paid).length} db</b></div>
      </div></div>
    </div>
  </div>`;
};

/* ---------- NFt BANK ---------- */
function bigChart(){
  const h=S.hist, mn=Math.min(...h)*0.98, mx=Math.max(...h)*1.01, W=700, H=200;
  const pts=h.map((v,i)=>[i*(W/(h.length-1)), H-10-((v-mn)/(mx-mn||1))*(H-30)]);
  const d='M'+pts.map(p=>p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' L');
  const grid=[0,1,2,3].map(i=>`<line x1="0" x2="${W}" y1="${20+i*(H-30)/3}" y2="${20+i*(H-30)/3}" stroke="rgba(255,255,255,.06)"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:200px" preserveAspectRatio="none"><defs><linearGradient id="bg2" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#3ddc84" stop-opacity=".28"/><stop offset="1" stop-color="#3ddc84" stop-opacity="0"/></linearGradient></defs>${grid}<path d="${d} L${W} ${H} L0 ${H}Z" fill="url(#bg2)"/><path d="${d}" fill="none" stroke="#3ddc84" stroke-width="2.5" vector-effect="non-scaling-stroke"/>${pts.map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="#5cf29c"/>`).join('')}</svg>`;
}
PAGES.bank = () => {
  const b=S.bank;
  let tx=S.tx.filter(t=>UI.txF==='all'||(UI.txF==='in'?t.a>=0:t.a<0));
  if(UI.txQ) tx=tx.filter(t=>(t.t+' '+(t.from||'')+' '+(t.to||'')).toLowerCase().includes(UI.txQ.toLowerCase()));
  const tin=sum(S.tx.filter(t=>t.a>0),t=>t.a), tout=sum(S.tx.filter(t=>t.a<0),t=>-t.a);
  return hero('NFt Bank','Számlák, átutalások, megtakarítás és tranzakciós előzmények.',`<button class="btn gold" data-a="transfer">${I('swap')}Átutalás</button><button class="btn" data-a="deposit">${I('plus')}Befizetés</button><button class="btn" data-a="withdraw">${I('minusc')}Kivét</button>`) + `
  <div class="grid g4">
    ${[['wallet','Készpénz','cash'],['cash','Bankszámla','account'],['layers','Vállalkozási számla','business'],['trend','Megtakarítás / Befektetés','savings']].map(([ic,n,k])=>`<div class="panel stat"><small>${I(ic)}${n}</small><b class="${k==='account'?'pos':''}">${hideAmt(b[k])}</b><em>${k==='savings'?'4,5% éves kamat':k==='business'?'Nemesis Logistics Kft.':k==='cash'?'Nálad lévő készpénz':'HU42 1177 3016 4821 0000'}</em></div>`).join('')}
  </div>
  <div class="grid gside mt">
    <div class="panel"><div class="ph">${I('chart','gi')} Egyenleg alakulása <span class="sub" style="margin-left:auto;font-size:13px">Összesen: <b class="pos">${hideAmt(bankTotal())}</b></span></div><div class="pb">${bigChart()}
      <div class="grid g2" style="margin-top:10px"><div class="row">${I('right')}Összes bevétel<b class="pos">${hideAmt(tin)}</b></div><div class="row">${I('left')}Összes kiadás<b class="neg">${hideAmt(tout)}</b></div></div></div></div>
    <div class="grid" style="align-content:start">
      <div class="panel" style="padding:18px">
        <div style="height:170px;border-radius:14px;padding:18px;position:relative;overflow:hidden;background:linear-gradient(135deg,#2a2213,#0d0f14 60%),#111;border:1px solid rgba(232,190,100,.45);box-shadow:0 10px 30px rgba(0,0,0,.5);${S.card.frozen?'filter:grayscale(1) brightness(.6)':''}">
          <img src="${IMG.logo}" style="height:40px;opacity:.95;border-radius:4px">
          <div style="position:absolute;left:18px;bottom:44px;font-size:19px;letter-spacing:3px;font-weight:600">•••• •••• •••• ${S.card.num}</div>
          <div style="position:absolute;left:18px;bottom:16px;font-size:12px;color:#c9ccd3">${esc(S.player.name.toUpperCase())}</div>
          <div style="position:absolute;right:18px;bottom:16px;font-size:12px;color:var(--gold2);font-weight:700">NFt PLATINUM</div>
        </div>
        <div class="setrow" style="padding:14px 2px 0;border:0"><div><b>Kártya zárolása</b><small>Zárolt kártyával nem lehet kivenni és utalni.</small></div><label class="sw"><input type="checkbox" data-a="freeze" ${S.card.frozen?'checked':''}><span></span></label></div>
      </div>
      <div class="panel"><div class="ph">${I('trend','gi')} Megtakarítás</div><div class="pb">
        <div class="row">Egyenleg<b class="pos">${hideAmt(b.savings)}</b></div>
        <div class="row">Éves kamat<b>4,5%</b></div>
        <div class="row">Várható havi hozam<b>${money(b.savings*0.045/12)}</b></div>
        <div style="display:flex;gap:8px;margin-top:12px"><button class="btn gold" data-a="saveIn">${I('plus')}Lekötés</button><button class="btn" data-a="saveOut">${I('minusc')}Feloldás</button></div>
      </div></div>
    </div>
  </div>
  <div class="panel mt">
    <div class="ph">${I('list','gi')} Tranzakciók
      <div style="margin-left:auto;display:flex;gap:8px;align-items:center;font-size:13px;font-weight:500">
        <input class="inp" style="height:32px;width:200px" placeholder="Keresés..." value="${esc(UI.txQ)}" data-a="txQ">
        <div class="tabs" style="margin:0">${[['all','Összes'],['in','Bevétel'],['out','Kiadás']].map(([k,n])=>`<button class="${UI.txF===k?'on':''}" data-a="txF" data-k="${k}">${n}</button>`).join('')}</div>
      </div>
    </div>
    <div style="overflow:auto"><table class="tbl"><thead><tr><th>Megnevezés</th><th>Számla</th><th>Partner</th><th>Időpont</th><th class="r">Összeg</th></tr></thead><tbody>
    ${tx.length?tx.map(t=>`<tr><td><div style="display:flex;align-items:center;gap:10px">${txIcon(t)}<b style="font-weight:600">${esc(t.t)}</b></div></td><td><span class="tag">${ACC[t.acc]||'—'}</span></td><td>${esc(t.from||t.to||'—')}${t.note?`<div class="hint" style="margin:2px 0 0">„${esc(t.note)}”</div>`:''}</td><td class="nw">${rel(t.ts)}</td><td class="r nw ${t.a>=0?'pos':'neg'}" style="font-weight:700">${S.settings.hideBalance?'•••':sgn(t.a)}</td></tr>`).join(''):`<tr><td colspan="5" class="empty">Nincs találat</td></tr>`}
    </tbody></table></div>
  </div>`;
};

/* ---------- JÁRMŰVEIM ---------- */
PAGES.jarmuvek = () => hero('Járműveim',`${S.vehicles.length} jármű · összérték ${hideAmt(vehVal())}`,`<a class="btn gold" href="#piacter" data-a="mktCat" data-k="Jármű">${I('cart')}Jármű vásárlása</a>`) + `
  <div class="grid g3">${S.vehicles.map(v=>{ const dl=daysLeft(v.ins); const loc=LOCS.find(l=>l.id===v.loc); return `
    <div class="panel ecard">
      <div class="eim" style="background-image:url(${IMG[v.img]})"><span class="tag ${dl<=0?'r':dl<=7?'o':'g'}">${I('shield')}${dl<=0?'Biztosítás lejárt':dl<=7?`Biztosítás: ${dl} nap`:'Biztosítva'}</span></div>
      <div class="ebd">
        <h3>${esc(v.name)} <span style="color:var(--muted);font-weight:500">(${v.year})</span></h3>
        <div class="meta">Rendszám: <b style="color:#fff">${esc(v.plate)}</b> · ${esc(v.color)}</div>
        <div class="price">${hideAmt(v.value)}</div>
        <dl class="kvs" style="margin-top:0">
          <dt>Üzemanyag</dt><dd><div class="bar ${v.fuel<25?'rd':'gr'}" style="width:110px;display:inline-block;vertical-align:middle;margin-right:8px"><i style="width:${v.fuel}%"></i></div>${Math.round(v.fuel)}%</dd>
          <dt>Futásteljesítmény</dt><dd>${fmt(v.km)} km</dd>
          <dt>Teljesítmény</dt><dd>${v.hp} LE</dd>
          <dt>Helyszín</dt><dd>${esc(loc?loc.n:'Ismeretlen')}</dd>
          <dt>Állapot</dt><dd>${v.locked?'<span class="tag g">Zárva</span>':'<span class="tag o">Nyitva</span>'}</dd>
        </dl>
        <div class="acts">
          <button class="btn sm" data-a="vLock" data-id="${v.id}">${I(v.locked?'unlock':'lock')}${v.locked?'Nyitás':'Zárás'}</button>
          <button class="btn sm" data-a="vFuel" data-id="${v.id}">${I('fuel')}Tankolás</button>
          <button class="btn sm ${dl<=7?'gold':''}" data-a="vIns" data-id="${v.id}">${I('shieldc')}Biztosítás</button>
          <button class="btn sm" data-a="locate" data-loc="${v.loc}">${I('pin')}Térkép</button>
          <button class="btn sm red" data-a="sell" data-k="veh" data-id="${v.id}">${I('tag')}Eladás</button>
        </div>
      </div>
    </div>`; }).join('') || '<div class="panel empty">Nincs járműved. Nézz körül a Piactéren!</div>'}</div>`;

/* ---------- INGATLANAIM ---------- */
PAGES.ingatlanok = () => hero('Ingatlanaim',`${S.props.length} ingatlan · összérték ${hideAmt(propVal())}`,`<a class="btn gold" href="#piacter" data-a="mktCat" data-k="Ingatlan">${I('cart')}Ingatlan vásárlása</a>`) + `
  <div class="grid g2">${S.props.map(p=>`
    <div class="panel ecard">
      <div class="eim" style="background-image:url(${IMG[p.img]});height:190px"><span class="tag y">${I('home')}${esc(p.type)}</span></div>
      <div class="ebd">
        <h3>${esc(p.name)}</h3><div class="meta">${I('pin','')} ${esc(p.addr)}</div>
        <div class="price">${hideAmt(p.value)}</div>
        <div class="grid g2" style="gap:6px 24px">
          <dl class="kvs" style="margin:0"><dt>Alapterület</dt><dd>${p.size} m²</dd><dt>Szobák</dt><dd>${p.rooms}</dd><dt>Garázshely</dt><dd>${p.garage}</dd></dl>
          <dl class="kvs" style="margin:0"><dt>Havi rezsi</dt><dd>${money(p.bills)}</dd><dt>Rezsi állapot</dt><dd>${p.billsDue?'<span class="tag r">Fizetendő</span>':'<span class="tag g">Rendezve</span>'}</dd><dt>Bérbeadás</dt><dd>${p.rent?`<span class="tag g">Aktív</span>`:'<span class="tag">Nem</span>'}</dd></dl>
        </div>
        ${p.rent?`<div class="row" style="margin-top:10px;padding:10px 12px;border-radius:8px;background:rgba(61,220,132,.07)">${I('coins')}Felgyűlt bérleti díj<b class="pos">${money(p.rentAcc)}</b></div>`:''}
        <div class="acts">
          ${p.billsDue?`<button class="btn sm gold" data-a="pBills" data-id="${p.id}">${I('cash')}Rezsi befizetése</button>`:''}
          <button class="btn sm" data-a="pRent" data-id="${p.id}">${I('users')}${p.rent?'Bérbeadás leállítása':'Bérbeadás'}</button>
          ${p.rent&&p.rentAcc>0?`<button class="btn sm green" data-a="pCollect" data-id="${p.id}">${I('download')}Bérleti díj beszedése</button>`:''}
          <button class="btn sm" data-a="locate" data-loc="${p.loc}">${I('pin')}Térkép</button>
          <button class="btn sm red" data-a="sell" data-k="prop" data-id="${p.id}">${I('tag')}Eladás</button>
        </div>
      </div>
    </div>`).join('') || '<div class="panel empty">Nincs ingatlanod.</div>'}</div>`;

/* ---------- TÁRGYAIM ---------- */
const MAXW = 60, SLOTS = 27;
const USE = {
  'Elsősegélycsomag':{st:{health:40},m:'Elsősegélycsomag használva: +40% egészség'},
  'Kötszer':{st:{health:15},m:'Kötszer felhelyezve: +15% egészség'},
  'Szendvics':{st:{hunger:30},m:'Megettél egy szendvicset: +30% jóllakottság'},
  'Ásványvíz':{st:{thirst:35},m:'Ittál egy ásványvizet: +35% szomjoltás'},
  'Energiaital':{st:{thirst:20,stamina:25},m:'Energiaital: +20% szomjoltás, +25% állóképesség'},
  'Benzinkanna (10 L)':{fuel:1,m:'Járműbe töltve: +25% üzemanyag'},
  'iFruit 15 Pro telefon':{open:'mail',m:'Telefon feloldva – üzenetek megnyitva'},
  'Laptop':{open:'bank',m:'Laptop: NFt Netbank megnyitva'},
  'Rádió adóvevő':{m:'Rádió bekapcsolva – frekvencia: 102.5 MHz (Nemesis Logistics)'}
};
PAGES.targyak = () => {
  const cats=['Összes',...Object.keys(ITEMDEF)];
  const list=S.items.filter(i=>UI.invCat==='Összes'||i.cat===UI.invCat);
  const w=sum(S.items,i=>i.qty*i.w);
  const sel=S.items.find(i=>i.id===UI.invSel);
  const slots=[...list.map(i=>{ const d=ITEMDEF[i.cat]; return `<div class="slot ${UI.invSel===i.id?'on':''}" data-a="invSel" data-id="${i.id}"><span class="q">${i.qty}x</span><span class="ico" style="background:${d.c}22;color:${d.c}">${I(d.ic)}</span><span class="nm">${esc(i.name)}</span></div>`; })];
  while(slots.length<Math.max(SLOTS,list.length)) slots.push('<div class="slot e"></div>');
  return hero('Tárgyaim (Inventory)',`${itemCnt()} tárgy · becsült érték ${hideAmt(itemVal())}`) + `
  <div class="grid gside">
    <div class="panel"><div class="pb" style="padding-top:16px">
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:6px">
        <div class="tabs" style="margin:0">${cats.map(c=>`<button class="${UI.invCat===c?'on':''}" data-a="invCat" data-k="${c}">${c}</button>`).join('')}</div>
        <div style="margin-left:auto;min-width:220px"><div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--muted);margin-bottom:5px"><span>Súly</span><span>${w.toFixed(1)} / ${MAXW} kg</span></div><div class="bar ${w/MAXW>.85?'rd':''}"><i style="width:${Math.min(100,w/MAXW*100)}%"></i></div></div>
      </div>
      <div class="inv" style="margin-top:12px">${slots.join('')}</div>
    </div></div>
    <div class="panel" style="align-self:start">${sel?(()=>{ const d=ITEMDEF[sel.cat]; const u=USE[sel.name]; return `
      <div class="ph"><span class="ico" style="width:40px;height:40px;border-radius:10px;display:grid;place-items:center;background:${d.c}22;color:${d.c}">${I(d.ic)}</span>${esc(sel.name)}</div>
      <div class="pb">
        <dl class="kvs"><dt>Kategória</dt><dd>${sel.cat}</dd><dt>Mennyiség</dt><dd>${sel.qty} db</dd><dt>Egységár</dt><dd>${money(sel.price)}</dd><dt>Összérték</dt><dd class="pos">${money(sel.price*sel.qty)}</dd><dt>Súly</dt><dd>${(sel.w*sel.qty).toFixed(2)} kg</dd></dl>
        <div style="display:grid;gap:8px;margin-top:16px">
          ${u?`<button class="btn gold" data-a="use" data-id="${sel.id}">${I('check')}Használat</button>`:''}
          <button class="btn" data-a="give" data-id="${sel.id}">${I('send')}Átadás játékosnak</button>
          ${sel.price>0?`<button class="btn" data-a="pawn" data-id="${sel.id}">${I('coins')}Eladás zálogháznak (60%)</button><button class="btn" data-a="sell" data-k="item" data-id="${sel.id}">${I('tag')}Meghirdetés a piactéren</button>`:''}
          <button class="btn red" data-a="drop" data-id="${sel.id}">${I('trash')}Eldobás</button>
        </div>
      </div>`; })():`<div class="ph">${I('box','gi')} Tárgy részletei</div><div class="empty">Válassz ki egy tárgyat a bal oldali rácsból.</div>`}
    </div>
  </div>`;
};

/* ---------- VÁLLALKOZÁSAIM ---------- */
function tickBiz(){
  const now=Date.now(); let ch=false;
  S.biz.forEach(b=>{ const mins=(now-b.lastTick)/MIN; if(mins>=0.25){ const add=Math.floor(mins*12500*b.level/3); b.pending=Math.min(b.pending+add, 6000000*b.level/3); b.lastTick=now; ch=true; } });
  if(ch) S.props.forEach(p=>{ if(p.rent){ p.rentAcc+=Math.floor(p.rentRate*0.25); } });
  return ch;
}
PAGES.vallalkozasok = () => {
  if(!S.biz.length) return hero('Vállalkozásaim','Még nincs vállalkozásod.')+`<div class="panel empty">Vásárolj vállalkozást a <a href="#piacter" style="color:var(--gold2)">Piactéren</a>!</div>`;
  const b=S.biz[UI.bizSel]||S.biz[0];
  const sal=sum(b.emps,e=>e.s), mx=Math.max(...b.week);
  const days=['H','K','Sze','Cs','P','Szo','V'];
  return hero('Vállalkozásaim',`${S.biz.length} vállalkozás · összérték ${hideAmt(bizVal())}`) + `
  ${S.biz.length>1?`<div class="tabs">${S.biz.map((x,i)=>`<button class="${x===b?'on':''}" data-a="bizSel" data-i="${i}">${esc(x.name)}</button>`).join('')}</div>`:''}
  <div class="grid gside">
    <div class="grid">
      <div class="panel ecard" style="flex-direction:row;min-height:200px">
        <div class="eim" style="background-image:url(${IMG.city});width:42%;height:auto;flex:none"></div>
        <div class="ebd" style="padding:18px">
          <span class="tag y" style="align-self:flex-start">${I('star')}Szint ${b.level}</span>
          <h3 style="font-size:22px;margin-top:8px">${esc(b.name)}</h3>
          <div class="meta">${esc(b.type)} · ${esc(b.addr)}</div>
          <div class="price">${hideAmt(b.value)}</div>
          <div class="acts" style="padding-top:4px">
            <button class="btn sm" data-a="locate" data-loc="m_work">${I('pin')}Telephely a térképen</button>
            <button class="btn sm gold" data-a="bizUp">${I('trend')}Fejlesztés (Szint ${b.level+1})</button>
          </div>
        </div>
      </div>
      <div class="grid g3">
        <div class="panel stat"><small>${I('coins')}Beszedhető bevétel</small><b class="pos">${money(b.pending)}</b><button class="btn sm green" style="margin-top:10px" data-a="bizCollect" ${b.pending<=0?'disabled':''}>${I('download')}Beszedés</button></div>
        <div class="panel stat"><small>${I('layers')}Vállalkozási számla</small><b>${hideAmt(S.bank.business)}</b><button class="btn sm" style="margin-top:10px" data-a="bizMove">${I('swap')}Átvezetés magánszámlára</button></div>
        <div class="panel stat"><small>${I('users')}Havi bérköltség</small><b class="neg">${money(sal)}</b><button class="btn sm" style="margin-top:10px" data-a="bizPay">${I('cash')}Bérek kifizetése</button></div>
      </div>
      <div class="panel"><div class="ph">${I('chart','gi')} Heti bevétel (millió NFt)</div><div class="pb"><div class="cbars">${b.week.map((v,i)=>`<div><small style="color:#fff">${v.toFixed(1)}</small><i style="height:${v/mx*100}%"></i><small>${days[i]}</small></div>`).join('')}</div></div></div>
    </div>
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="ph">${I('users','gi')} Alkalmazottak <span class="cnt" style="background:#2a2f39">${b.emps.length}</span><button class="more" data-a="hire">${I('plus')}Felvétel</button></div>
        ${b.emps.map((e,i)=>`<div class="pl" style="cursor:default">${avatar(e.n)}<div><b>${esc(e.n)}</b><small>${esc(e.r)} · ${money(e.s)}/hó</small></div><button class="btn sm red" style="margin-left:auto" data-a="fire" data-i="${i}">${I('x')}</button></div>`).join('')||'<div class="empty">Nincs alkalmazott</div>'}
      </div>
      <div class="panel"><div class="ph">${I('car','gi')} Flotta & adatok</div><div class="pb">
        <div class="row">${I('car')}Szállítójárművek<b>${b.fleet} db</b></div>
        <div class="row">${I('trend')}Bevételi ráta<b>${money(12500*b.level/3*60)}/óra</b></div>
        <div class="row">${I('file')}Adószám<b>2${b.id.length}4819-2-41</b></div>
        <button class="btn sm" style="margin-top:10px" data-a="buyTruck">${I('plus')}Új szállítójármű (4 500 000 NFt)</button>
      </div></div>
    </div>
  </div>`;
};

/* ---------- TÉRKÉP (beágyazott magyar GTA 6 térkép, 2D + 3D) ---------- */
const kmOf=l=>Math.hypot(l.x-ME_POS.x,l.y-ME_POS.y)*0.032;
let mapHost=null, mapFrame=null, mapReady=false;
function ensureMap(){
  if(mapHost) return;
  mapHost=document.createElement('div'); mapHost.id='mapHost';
  mapHost.style.cssText='position:absolute;z-index:5;display:none;border-radius:0 0 10px 10px;overflow:hidden';
  mapHost.innerHTML='<div style="position:absolute;inset:0;display:grid;place-items:center;color:#f2d184;font-weight:700;background:#0a1626">Térkép betöltése…</div>';
  document.body.appendChild(mapHost);
  setTimeout(()=>{
    try{
      const bin=atob(window.__MAPB64||''); const bytes=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
      const html=new TextDecoder().decode(bytes);
      mapFrame=document.createElement('iframe'); mapFrame.title='NEMESIS – Magyarország térkép';
      mapFrame.style.cssText='position:absolute;inset:0;width:100%;height:100%;border:0;background:#0a1626';
      mapFrame.addEventListener('load',()=>{ mapReady=true; post({type:'embed'}); sendPins(); sendRoute(); if(UI.focus){ flyTo(UI.focus); UI.focus=null; } });
      mapFrame.srcdoc=html; mapHost.appendChild(mapFrame);
    }catch(e){ mapHost.firstChild.textContent='A térkép nem tölthető be ezen az eszközön.'; }
  },30);
  addEventListener('resize',placeMap); addEventListener('scroll',placeMap,{passive:true});
  addEventListener('message',e=>{ const d=e.data||{}; if(d.type==='pinClick'){ UI.mapSel=d.id; if(cur()==='terkep') render(); } });
}
function post(m){ if(mapFrame&&mapReady) try{ mapFrame.contentWindow.postMessage(m,'*'); }catch(e){} }
function sendPins(){
  const pins=LOCS.filter(l=>UI.mapCats[l.c]).map(l=>({id:l.id,x:l.x,y:l.y,n:l.n,d:l.d,k:CATS[l.c].n,c:CATS[l.c].c,i:PINI[l.c]}));
  pins.push({id:'me',x:ME_POS.x,y:ME_POS.y,n:'A te pozíciód',d:S.player.address,k:'Játékos',c:'#4d8dff',i:'●',me:1});
  post({type:'pins',pins});
}
function sendRoute(){ const l=LOCS.find(x=>x.id===UI.route); post({type:'route',route:l?{from:ME_POS,to:{x:l.x,y:l.y}}:null}); }
function flyTo(id){ const l=id==='me'?{x:ME_POS.x,y:ME_POS.y,n:'A te pozíciód',d:S.player.address,c:'veh'}:LOCS.find(x=>x.id===id); if(!l) return;
  post({type:'fly',x:l.x,y:l.y,z:16,title:l.n,sub:l.d,kind:id==='me'?'Játékos':CATS[l.c].n}); }
function placeMap(){
  if(!mapHost) return; const slot=$('#mapslot');
  if(!slot){ mapHost.style.display='none'; return; }
  const r=slot.getBoundingClientRect();
  Object.assign(mapHost.style,{display:'block',left:(r.left+scrollX)+'px',top:(r.top+scrollY)+'px',width:r.width+'px',height:r.height+'px'});
}
PAGES.terkep = () => {
  const vis=LOCS.filter(l=>UI.mapCats[l.c]);
  const sel=LOCS.find(l=>l.id===UI.mapSel);
  const rt=UI.route?LOCS.find(l=>l.id===UI.route):null;
  return hero('Budapest térkép','A teljes magyarított térkép – Budapest 23 kerülete, vármegyék, utcanevek, 2D és 3D nézet.',`<button class="btn" data-a="mapMe">${I('target')}Saját pozíció</button>`) + `
  <div class="grid gside">
    <div class="panel" style="align-self:start;padding:0"><div id="mapslot" style="height:min(720px,calc(100vh - 140px));min-height:420px"></div></div>
    <div class="grid" style="align-content:start">
      ${sel?`<div class="panel" style="border-color:${CATS[sel.c].c}88"><div class="pb" style="padding-top:14px">
        <div style="display:flex;gap:11px;align-items:center"><span class="c" style="width:36px;height:36px;border-radius:9px;display:grid;place-items:center;border:1.5px solid ${CATS[sel.c].c};color:${CATS[sel.c].c}">${I(CATS[sel.c].ic)}</span><div><b style="font-size:15px">${esc(sel.n)}</b><div class="hint" style="margin:2px 0 0">${esc(sel.d)}</div></div><button style="margin-left:auto;color:var(--muted)" data-a="mapSel" data-loc="">${I('x')}</button></div>
        <div class="row" style="margin-top:10px">${I('route')}Távolság<b>${kmOf(sel).toFixed(1).replace('.',',')} km · ~${Math.max(1,Math.round(kmOf(sel)/40*60))} perc</b></div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">${UI.route===sel.id?`<button class="btn sm red" data-a="route" data-loc="">${I('x')}Útvonal törlése</button>`:`<button class="btn sm gold" data-a="route" data-loc="${sel.id}">${I('route')}Útvonaltervezés (GPS)</button>`}<button class="btn sm" data-a="mapFly" data-loc="${sel.id}">${I('pin')}Mutasd</button>${sel.c==='evt'?`<button class="btn sm" data-a="evGo" data-id="${sel.id.replace('m_','')}">${I('cal')}Részvétel</button>`:''}</div>
      </div></div>`:''}
      ${rt&&(!sel||sel.id!==rt.id)?`<div class="panel" style="border-color:rgba(242,209,132,.6)"><div class="pb" style="padding-top:14px"><div class="sec-t">Aktív útvonal</div><b>${esc(rt.n)}</b><div class="hint">${kmOf(rt).toFixed(1).replace('.',',')} km · kb. ${Math.max(1,Math.round(kmOf(rt)/40*60))} perc autóval</div></div></div>`:''}
      <div class="panel"><div class="ph">${I('layers','gi')} Saját rétegek</div><div class="pb">
        ${Object.entries(CATS).map(([k,c])=>`<label class="chk"><input type="checkbox" data-a="mapCat" data-k="${k}" ${UI.mapCats[k]?'checked':''}><span style="color:${c.c}">${I(c.ic)}</span>${c.n}<span class="tag" style="margin-left:auto">${LOCS.filter(l=>l.c===k).length}</span></label>`).join('')}
        <div class="hint">A térkép saját rétegei (kerületek, utcanevek, gyűjthetők, 3D) a térkép jobb felső sarkában kapcsolhatók.</div>
      </div></div>
      <div class="panel"><div class="ph">${I('list','gi')} Helyszínek <span class="cnt" style="background:#2a2f39">${vis.length}</span></div><div class="mplist">
        ${vis.map(l=>`<button class="mpi ${UI.mapSel===l.id?'on':''}" data-a="mapSel" data-loc="${l.id}"><span class="c" style="color:${CATS[l.c].c}">${I(CATS[l.c].ic)}</span><div><b>${esc(l.n)}</b><small>${esc(l.d)}</small></div><small style="margin-left:auto;white-space:nowrap">${kmOf(l).toFixed(1).replace('.',',')} km</small></button>`).join('')}
      </div></div>
    </div>
  </div>`;
};
AFTER.terkep = () => {
  ensureMap(); requestAnimationFrame(placeMap); setTimeout(placeMap,120);
  const slot=$('#mapslot'); if(slot){ const ro=new ResizeObserver(()=>{ if(!slot.isConnected) return ro.disconnect(); placeMap(); }); ro.observe(slot); }
  if(mapReady&&UI.focus){ flyTo(UI.focus); UI.focus=null; }
};

/* ---------- ÜGYINTÉZÉS ---------- */
const SERVICES = [
  {id:'s1',n:'Személyi igazolvány megújítása',fee:8000,lic:'Személyi igazolvány',dur:20},
  {id:'s2',n:'Jogosítvány megújítása (A, B)',fee:12000,lic:'B kategóriás jogosítvány',dur:20},
  {id:'s3',n:'Fegyvertartási engedély igénylése',fee:250000,lic:'Fegyvertartási engedély',dur:45,note:'Pszichológiai és orvosi alkalmassági vizsgálat szükséges.'},
  {id:'s4',n:'Pilóta engedély igénylése',fee:1500000,lic:'Pilóta engedély',dur:60,note:'Elméleti és gyakorlati vizsga a Ferihegyi repülőtéren.'},
  {id:'s5',n:'Erkölcsi bizonyítvány',fee:3000,dur:15},
  {id:'s6',n:'Lakcímváltozás bejelentése',fee:0,dur:10,addr:1},
  {id:'s7',n:'Cégkivonat igénylése',fee:5000,dur:15}
];
PAGES.ugyintezes = () => {
  const due=S.taxes.filter(t=>!t.paid), fn=S.fines.filter(f=>!f.paid);
  const tabs=[['adok','Adók',due.length],['birsagok','Bírságok',fn.length],['okmanyok','Okmányok & kérelmek',0],['kerelmeim','Kérelmeim',S.reqs.filter(r=>r.st==='Elbírálás alatt').length]];
  let body='';
  if(UI.ugyTab==='adok') body=`<div class="panel"><div class="ph">${I('file','gi')} Adófizetési kötelezettségek ${due.length?`<button class="btn sm gold" style="margin-left:auto" data-a="payAllTax">${I('check')}Összes befizetése (${money(sum(due,t=>t.a))})</button>`:''}</div>
    <div style="overflow:auto"><table class="tbl"><thead><tr><th>Megnevezés</th><th>Határidő</th><th>Állapot</th><th class="r">Összeg</th><th></th></tr></thead><tbody>
    ${S.taxes.map(t=>`<tr><td><b style="font-weight:600">${esc(t.n)}</b></td><td>${t.due}</td><td>${t.paid?'<span class="tag g">Befizetve</span>':'<span class="tag r">Esedékes</span>'}</td><td class="r nw" style="font-weight:700">${money(t.a)}</td><td class="r">${t.paid?'':`<button class="btn sm gold" data-a="payTax" data-id="${t.id}">Befizetés</button>`}</td></tr>`).join('')}
    </tbody></table></div></div>`;
  if(UI.ugyTab==='birsagok') body=`<div class="panel"><div class="ph">${I('alert','gi')} Bírságok</div>
    <div style="overflow:auto"><table class="tbl"><thead><tr><th>Szabálysértés</th><th>Kiszabta</th><th>Dátum</th><th>Állapot</th><th class="r">Összeg</th><th></th></tr></thead><tbody>
    ${S.fines.map(f=>`<tr><td><b style="font-weight:600">${esc(f.n)}</b></td><td>${esc(f.by)}</td><td>${f.date}</td><td>${f.paid?'<span class="tag g">Rendezve</span>':'<span class="tag r">Fizetendő</span>'}</td><td class="r nw" style="font-weight:700">${money(f.a)}</td><td class="r nw">${f.paid?'':`<button class="btn sm gold" data-a="payFine" data-id="${f.id}">Befizetés</button> <button class="btn sm" data-a="appeal" data-id="${f.id}">Fellebbezés</button>`}</td></tr>`).join('')||'<tr><td colspan="6" class="empty">Nincs bírságod</td></tr>'}
    </tbody></table></div></div>`;
  if(UI.ugyTab==='okmanyok') body=`<div class="grid g2">
    <div class="panel"><div class="ph">${I('file','gi')} Elérhető ügyek</div>${SERVICES.map(s=>`<div class="setrow"><div><b>${esc(s.n)}</b><small>${s.fee?money(s.fee):'Díjmentes'} · átfutás kb. ${s.dur} mp${s.note?' · '+esc(s.note):''}</small></div><button class="btn sm gold" data-a="req" data-id="${s.id}">Igénylés</button></div>`).join('')}</div>
    <div class="panel"><div class="ph">${I('shieldc','gi')} Meglévő okmányaim</div><div class="pb">${S.player.licenses.map(l=>`<div class="lic"><span style="color:${l.ok?'var(--green)':'var(--dim)'}">${I(l.ok?'shieldc':'shield')}</span><div>${esc(l.n)}${l.ok&&l.exp?`<div class="hint" style="margin:2px 0 0">Érvényes: ${esc(l.exp)}</div>`:''}</div><span class="tag ${l.ok?'g':''}">${l.ok?'Érvényes':'Nincs'}</span></div>`).join('')}</div></div></div>`;
  if(UI.ugyTab==='kerelmeim') body=`<div class="panel"><div class="ph">${I('list','gi')} Beadott kérelmek</div><div style="overflow:auto"><table class="tbl"><thead><tr><th>Kérelem</th><th>Beadva</th><th>Állapot</th></tr></thead><tbody>
    ${S.reqs.map(r=>`<tr><td><b style="font-weight:600">${esc(r.n)}</b></td><td>${rel(r.ts)}</td><td>${r.st==='Jóváhagyva'?'<span class="tag g">Jóváhagyva</span>':r.st==='Elutasítva'?'<span class="tag r">Elutasítva</span>':`<span class="tag o">Elbírálás alatt · ${Math.max(0,Math.ceil((r.doneAt-Date.now())/1000))} mp</span>`}</td></tr>`).join('')||'<tr><td colspan="3" class="empty">Nincs kérelem</td></tr>'}
    </tbody></table></div></div>`;
  return hero('Ügyintézés','Kormányablak online – adók, bírságok, okmányok és kérelmek egy helyen.') + `
  <div class="grid g4" style="margin-bottom:14px">
    <div class="panel stat"><small>${I('alert')}Esedékes adók</small><b class="${due.length?'neg':'pos'}">${money(sum(due,t=>t.a))}</b><em>${due.length} tétel</em></div>
    <div class="panel stat"><small>${I('flag')}Nyitott bírságok</small><b class="${fn.length?'neg':'pos'}">${money(sum(fn,f=>f.a))}</b><em>${fn.length} tétel</em></div>
    <div class="panel stat"><small>${I('shieldc')}Érvényes okmányok</small><b>${S.player.licenses.filter(l=>l.ok).length} / ${S.player.licenses.length}</b><em>Személyes okmányok</em></div>
    <div class="panel stat"><small>${I('clock')}Folyamatban</small><b>${S.reqs.filter(r=>r.st==='Elbírálás alatt').length} kérelem</b><em>Elbírálás alatt</em></div>
  </div>
  <div class="tabs">${tabs.map(([k,n,c])=>`<button class="${UI.ugyTab===k?'on':''}" data-a="ugyTab" data-t="${k}">${n}${c?` <span class="cnt" style="margin-left:6px;height:18px;min-width:18px;font-size:10.5px">${c}</span>`:''}</button>`).join('')}</div>${body}`;
};

/* ---------- PIACTÉR ---------- */
PAGES.piacter = () => {
  const cats=['Összes','Jármű','Ingatlan','Vállalkozás','Tárgy','Saját hirdetéseim'];
  let l=S.market.filter(m=>UI.mktTab==='Saját hirdetéseim'?m.own:(!m.own&&(UI.mktTab==='Összes'||m.cat===UI.mktTab)));
  if(UI.mktQ) l=l.filter(m=>(m.name+' '+m.seller+' '+(m.desc||'')).toLowerCase().includes(UI.mktQ.toLowerCase()));
  l=l.slice().sort((a,b)=>UI.mktSort==='cheap'?a.price-b.price:UI.mktSort==='exp'?b.price-a.price:b.ts-a.ts);
  return hero('Piactér','Járművek, ingatlanok, vállalkozások és tárgyak adás-vétele.',`<button class="btn gold" data-a="newListing">${I('plus')}Új hirdetés</button>`) + `
  <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:14px">
    <div class="tabs" style="margin:0">${cats.map(c=>`<button class="${UI.mktTab===c?'on':''}" data-a="mktTab" data-k="${c}">${c}</button>`).join('')}</div>
    <input class="inp" style="width:220px;height:34px;margin-left:auto" placeholder="Keresés a hirdetések között..." value="${esc(UI.mktQ)}" data-a="mktQ">
    <select class="sel" style="width:170px;height:34px" data-a="mktSort">${[['new','Legújabb'],['cheap','Legolcsóbb'],['exp','Legdrágább']].map(([k,n])=>`<option value="${k}" ${UI.mktSort===k?'selected':''}>${n}</option>`).join('')}</select>
  </div>
  <div class="grid g4">${l.map(m=>`
    <div class="panel ecard">
      <div class="eim" style="background-image:url(${IMG[m.img]})"><span class="tag ${m.own?'y':'b'}">${m.own?'Saját hirdetés':esc(m.cat)}</span></div>
      <div class="ebd">
        <h3>${esc(m.name)}${m.year?` <span style="color:var(--muted);font-weight:500">(${m.year})</span>`:''}</h3>
        <div class="meta">${I('user','')} ${esc(m.seller)} · ${rel(m.ts)}</div>
        <div class="price">${money(m.price)}</div>
        <div style="font-size:13px;color:#c3c6cd;line-height:1.5">${esc(m.desc||'')}</div>
        <div class="acts">${m.own?`<button class="btn sm red" data-a="unlist" data-id="${m.id}">${I('x')}Hirdetés visszavonása</button><span class="hint" style="width:100%">Vevőre vár…</span>`:`
          <button class="btn sm gold" data-a="buy" data-id="${m.id}">${I('cart')}Vásárlás</button>
          <button class="btn sm" data-a="offer" data-id="${m.id}">${I('tag')}Ajánlat</button>
          <button class="btn sm" data-a="msgSeller" data-id="${m.id}">${I('msg')}</button>`}
        </div>
      </div>
    </div>`).join('') || `<div class="panel empty" style="grid-column:1/-1">Nincs a feltételeknek megfelelő hirdetés.</div>`}</div>`;
};

/* ---------- KÖZÖSSÉG ---------- */
PAGES.kozosseg = () => hero('Közösség','Hírek, bejegyzések, játékosok és események a város életéből.') + `
  <div class="grid gside">
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="pb" style="padding-top:16px;display:flex;gap:12px">${avatar(S.player.name)}<div style="flex:1"><textarea class="ta" id="postTxt" placeholder="Mi történik veled a fővárosban, ${esc(S.player.name.split(' ')[1]||'')}?" style="min-height:70px"></textarea><div style="display:flex;justify-content:flex-end;margin-top:8px"><button class="btn gold" data-a="post">${I('send')}Közzététel</button></div></div></div></div>
      <div class="panel">${S.posts.map(p=>`<div class="post"><div class="hd">${avatar(p.by)}<div><b>${esc(p.by)}</b><small>${rel(p.ts)}</small></div>${p.by===S.player.name?`<button style="margin-left:auto;color:var(--dim)" data-a="delPost" data-id="${p.id}">${I('trash')}</button>`:''}</div><p>${esc(p.txt)}</p>
        <div class="pa"><button class="${p.liked?'liked':''}" data-a="like" data-id="${p.id}">${I('heart')}${p.likes}</button><button data-a="cmtFocus" data-id="${p.id}">${I('msg')}${p.cm.length}</button></div>
        ${p.cm.length?`<div class="cmts">${p.cm.map(c=>`<div><b>${esc(c.by)}:</b> ${esc(c.t)}</div>`).join('')}</div>`:''}
        <div style="display:flex;gap:8px;margin-top:10px"><input class="inp" style="height:34px" placeholder="Hozzászólás írása..." id="cm_${p.id}" data-enter="cmt" data-id="${p.id}"><button class="btn sm" data-a="cmt" data-id="${p.id}">${I('send')}</button></div></div>`).join('')}</div>
    </div>
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="ph">${I('users','gi')} Játékosok <span class="tag g" style="margin-left:auto">${PLAYERS.filter(p=>p.on).length+1} online</span></div>
        ${PLAYERS.slice().sort((a,b)=>b.on-a.on).map(p=>`<div class="pl" data-a="player" data-id="${p.id}">${avatar(p.name)}<div><b>${esc(p.name)}</b><small>${esc(p.job)}</small></div><span class="dot" style="${p.on?'':'background:#555;box-shadow:none'}"></span></div>`).join('')}
      </div>
      <div class="panel"><div class="ph">${I('cal','gi')} Közelgő események</div>
        ${S.events.map(e=>`<div class="setrow"><div><b>${esc(e.n)}</b><small>${esc(e.w)} · ${esc(e.d)}</small></div><button class="btn sm ${e.go?'green':''}" data-a="evGo" data-id="${e.id}">${e.go?I('check')+'Ott leszek':'Részt veszek'}</button></div>`).join('')}
      </div>
      <div class="panel"><div class="ph">${I('flag','gi')} Frakciók</div><div class="pb">
        ${[['BRFK – Rendőrség',38,'shieldstar','#5b8cff'],['OMSZ – Mentőszolgálat',21,'med','#ff6b6b'],['Önkormányzat',9,'building','#e6bd62'],['Civil',412,'users','#3ddc84']].map(([n,c,ic,col])=>`<div class="row"><span style="color:${col}">${I(ic)}</span>${n}<b>${c} tag</b></div>`).join('')}
      </div></div>
    </div>
  </div>`;

/* ---------- TÁMOGATÁS ---------- */
PAGES.tamogatas = () => {
  const t=S.tickets.find(x=>x.id===UI.ticket);
  return hero('Támogatás (Ticket)','Segítség az adminisztrátoroktól – hibák, panaszok, kérdések.',`<button class="btn gold" data-a="newTicket">${I('plus')}Új ticket</button>`) + `
  <div class="grid gside">
    <div class="grid" style="align-content:start">
      ${t?`<div class="panel"><div class="ph"><button data-a="ticket" data-id="" style="color:var(--muted)">${I('left')}</button> ${esc(t.id)} – ${esc(t.title)} <span class="tag ${t.st==='Lezárva'?'':t.st==='Válaszolt'?'g':'o'}" style="margin-left:auto">${t.st}</span></div>
        <div class="chat" id="tchat">${t.msgs.map(m=>`<div class="msg ${m.me?'me':''}">${m.me?'':`<b style="color:var(--gold2);font-size:12px">${esc(m.by||'Admin')}</b><br>`}${esc(m.t)}<small>${rel(m.ts)}</small></div>`).join('')}${t.replyAt?'<div class="msg sys">Egy adminisztrátor hamarosan válaszol…</div>':''}</div>
        ${t.st!=='Lezárva'?`<div class="cin"><input class="inp" id="treply" placeholder="Válasz írása..." data-enter="treply"><button class="btn gold" data-a="treply">${I('send')}</button><button class="btn" data-a="tclose">Lezárás</button></div>`:`<div class="cin"><span class="hint" style="margin:0">A ticket lezárva.</span><button class="btn sm" style="margin-left:auto" data-a="treopen">Újranyitás</button></div>`}
      </div>`:`<div class="panel"><div class="ph">${I('ticket','gi')} Ticketjeim</div>
        <div style="overflow:auto"><table class="tbl"><thead><tr><th>Azonosító</th><th>Tárgy</th><th>Kategória</th><th>Prioritás</th><th>Állapot</th><th>Létrehozva</th></tr></thead><tbody>
        ${S.tickets.map(x=>`<tr style="cursor:pointer" data-a="ticket" data-id="${x.id}"><td><b>${x.id}</b></td><td>${esc(x.title)}</td><td>${esc(x.cat)}</td><td><span class="tag ${x.pr==='Magas'?'r':x.pr==='Közepes'?'o':''}">${x.pr}</span></td><td><span class="tag ${x.st==='Lezárva'?'':x.st==='Válaszolt'?'g':'o'}">${x.st}</span></td><td class="nw">${rel(x.ts)}</td></tr>`).join('')}
        </tbody></table></div></div>`}
      <div class="panel"><div class="ph">${I('help','gi')} Gyakori kérdések</div>
        ${[['Hogyan tudok pénzt utalni egy másik játékosnak?','A Főpulton vagy az NFt Bank oldalon kattints az „Átutalás” gombra, add meg a címzett állampolgári azonosítóját (pl. NB-31877) és az összeget.'],['Mi történik, ha lejár a járművem biztosítása?','Biztosítás nélkül a rendőrség lefoglalhatja a járművet és bírságot szabhat ki. A Járműveim oldalon egy kattintással megújíthatod 30 napra.'],['Hogyan szedem be a vállalkozásom bevételét?','A Vállalkozásaim oldalon a „Beszedés” gombbal. A bevétel folyamatosan termelődik, a szinttel arányosan.'],['Hogyan kaphatok fegyvertartási engedélyt?','Az Ügyintézés → Okmányok & kérelmek fülön nyújthatod be. Az elbírálás után az engedély megjelenik a karakterlapodon.'],['Elvesztettem egy tárgyat – mit tegyek?','Nyiss egy „Hiba / bug” kategóriájú ticketet, írd le pontosan mikor és hol történt, és egy adminisztrátor kivizsgálja.']].map(([q,a])=>`<details class="faq"><summary>${q}</summary><p>${a}</p></details>`).join('')}
      </div>
    </div>
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="ph">${I('headset','gi')} Elérhetőség</div><div class="pb">
        <div class="row">${I('users')}Online adminok<b class="pos">4 fő</b></div>
        <div class="row">${I('clock')}Átlagos válaszidő<b>~ 8 perc</b></div>
        <div class="row">${I('msg')}Discord<b>discord.gg/nemesisrp</b></div>
        <div class="row">${I('file')}Szabályzat<b>v1.0.0</b></div>
      </div></div>
      <div class="panel"><div class="ph">${I('info','gi')} Ticket kategóriák</div><div class="pb" style="font-size:13px;color:#c9ccd3;line-height:1.7">
        <b style="color:#fff">Hiba / bug</b> – eltűnt tárgyak, járművek, hibás működés<br><b style="color:#fff">Játékos panasz</b> – szabályszegés jelentése<br><b style="color:#fff">Frakció</b> – jelentkezés, frakcióügyek<br><b style="color:#fff">Egyéb kérdés</b> – minden más
      </div></div>
    </div>
  </div>`;
};
AFTER.tamogatas = () => { const c=$('#tchat'); if(c) c.scrollTop=c.scrollHeight; };

/* ---------- BEÁLLÍTÁSOK ---------- */
PAGES.beallitasok = () => {
  const st=S.settings;
  const sw=(k,n,d)=>`<div class="setrow"><div><b>${n}</b><small>${d}</small></div><label class="sw"><input type="checkbox" data-a="set" data-k="${k}" ${st[k]?'checked':''}><span></span></label></div>`;
  return hero('Beállítások','Fiók, értesítések, adatvédelem és biztonság.') + `
  <div class="grid g2">
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="ph">${I('user','gi')} Fiók</div><div class="pb">
        <div style="display:flex;gap:14px;align-items:center;margin-bottom:14px">${avatar(S.player.name,'av')}<div><b style="font-size:16px">${esc(S.player.name)}</b><div class="hint" style="margin:2px 0 0">${esc(S.player.id)} · kapcsolat a karakterhez</div></div></div>
        <label class="fl">Telefonszám</label><input class="inp" id="setPhone" value="${esc(S.player.phone)}">
        <label class="fl">Bemutatkozás</label><textarea class="ta" id="setBio">${esc(S.player.bio)}</textarea>
        <button class="btn gold" style="margin-top:12px" data-a="saveAcc">${I('check')}Mentés</button>
      </div></div>
      <div class="panel"><div class="ph">${I('lock','gi')} Biztonság</div>
        ${sw('twofa','Kétlépcsős azonosítás','Belépéskor Discord megerősítés szükséges.')}
        <div class="setrow"><div><b>Jelszó módosítása</b><small>Utoljára módosítva: 2026.01.04.</small></div><button class="btn sm" data-a="chpw">Módosítás</button></div>
        <div class="setrow"><div><b>Kijelentkezés</b><small>Kilépés a rendszerből ezen az eszközön.</small></div><button class="btn sm red" data-a="logout">${I('logout')}Kijelentkezés</button></div>
      </div>
    </div>
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="ph">${I('bell','gi')} Értesítések</div>
        ${sw('notif','Felugró értesítések','Új események megjelenítése a képernyő sarkában.')}
        ${sw('sound','Hangjelzés','Rövid hang új értesítésnél.')}
        ${sw('email','E-mail összesítő','Heti pénzügyi összesítő az e-mail címedre.')}
      </div>
      <div class="panel"><div class="ph">${I('eye','gi')} Adatvédelem & megjelenés</div>
        ${sw('hideBalance','Egyenlegek elrejtése','Az összegek •••• formában jelennek meg.')}
        ${sw('anim','Animációk','Áttűnések és mozgó elemek engedélyezése.')}
        <div class="setrow"><div><b>Nyelv</b><small>A rendszer nyelve.</small></div><select class="sel" style="width:140px;height:34px" data-a="lang"><option ${st.lang==='hu'?'selected':''} value="hu">Magyar</option><option ${st.lang==='en'?'selected':''} value="en">English</option></select></div>
      </div>
      <div class="panel"><div class="ph">${I('refresh','gi')} Adatok</div>
        <div class="setrow"><div><b>Adatok exportálása</b><small>Karakter és pénzügyi adatok másolása JSON-ben.</small></div><button class="btn sm" data-a="export">${I('download')}Exportálás</button></div>
        <div class="setrow"><div><b>Rendszer visszaállítása</b><small>Minden adat visszaáll a kezdeti állapotra.</small></div><button class="btn sm red" data-a="reset">${I('refresh')}Visszaállítás</button></div>
      </div>
    </div>
  </div>`;
};

/* =========================================================
   ACTIONS
   ========================================================= */
const A = {};
A.close = () => closeModal();
A.sug = el => { const i=el.closest('.mb').querySelector('[name=amt]'); if(i){ i.value=fmt(+el.dataset.v); } };
A.toggleHide = () => { S.settings.hideBalance=!S.settings.hideBalance; save(); render(); };
A.transfer = (el, pre={}) => {
  modal('Átutalás', `
    <label class="fl">Terhelendő számla</label>${accSel('acc','account',['account','business'])}
    <label class="fl">Címzett állampolgári azonosító</label><input class="inp" name="to" placeholder="pl. NB-31877" value="${esc(pre.to||'')}" list="plist"><datalist id="plist">${PLAYERS.map(p=>`<option value="${p.id}">${p.name}</option>`).join('')}</datalist>
    <div class="hint" id="toName">${pre.to?esc(pName(pre.to)||''):'Kezdd el gépelni az azonosítót vagy válassz a listából.'}</div>
    <label class="fl">Összeg (NFt)</label><input class="inp" name="amt" inputmode="numeric" placeholder="0">${sug([50000,250000,1000000,5000000])}
    <label class="fl">Közlemény</label><input class="inp" name="note" maxlength="60" placeholder="Opcionális">
    <div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Utalás indítása',cls:'gold',ic:'swap',fn:()=>{
    const f=mForm(), a=parseAmt(f.amt), to=f.to.trim().toUpperCase(), pl=PLAYERS.find(p=>p.id===to);
    if(!pl) return mErr(to===S.player.id?'Saját magadnak nem utalhatsz.':'Ismeretlen állampolgári azonosító.');
    if(a<100) return mErr('Minimum 100 NFt utalható.');
    if(f.acc==='account'&&S.card.frozen) return mErr('A bankkártyád zárolva van.');
    if(S.bank[f.acc]<a) return mErr('Nincs elég fedezet a kiválasztott számlán.');
    S.bank[f.acc]-=a; addTx('Átutalás küldve',-a,'bank',f.acc,{to:pl.name,note:f.note});
    save(); render(); toast(`${money(a)} elutalva – ${pl.name}`); return true; }}], {icon:'swap', onOpen:m=>{ const i=$('[name=to]',m); i.addEventListener('input',()=>{ const n=pName(i.value.trim().toUpperCase()); $('#toName').innerHTML=n?`<span class="pos">✓ ${esc(n)}</span>`:'Kezdd el gépelni az azonosítót vagy válassz a listából.'; }); }});
};
function moveMoney(title, from, to, label, txt){
  modal(title, `<div class="row">${I('wallet')}${ACC[from]}<b>${money(S.bank[from])}</b></div><div class="row">${I('cash')}${ACC[to]}<b>${money(S.bank[to])}</b></div>
   <label class="fl">Összeg (NFt)</label><input class="inp" name="amt" inputmode="numeric" placeholder="0">${sug([10000,50000,100000,S.bank[from]].filter((v,i,a)=>v>0&&a.indexOf(v)===i))}<div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:label,cls:'gold',fn:()=>{ const a=parseAmt(mForm().amt); if(a<=0) return mErr('Adj meg egy érvényes összeget.'); if(S.bank[from]<a) return mErr('Nincs elég fedezet.');
    if(from==='account'&&S.card.frozen) return mErr('A bankkártyád zárolva van.');
    S.bank[from]-=a; S.bank[to]+=a; if(to==='account') addTx(txt,a,'in','account'); else if(from==='account') addTx(txt,-a,'out','account'); else addTx(txt,a,'in',to); save(); render(); toast(`${title}: ${money(a)}`); return true; }}], {icon:'cash'});
}
A.deposit = () => moveMoney('Pénz befizetés','cash','account','Befizetés','Készpénz befizetés');
A.withdraw = () => moveMoney('Pénz kivét','account','cash','Kivét','Készpénzfelvétel (ATM)');
A.saveIn = () => moveMoney('Megtakarítás lekötése','account','savings','Lekötés','Lekötés megtakarításba');
A.saveOut = () => moveMoney('Megtakarítás feloldása','savings','account','Feloldás','Megtakarítás feloldása');
A.bizMove = () => moveMoney('Átvezetés magánszámlára','business','account','Átvezetés','Átvezetés a vállalkozási számláról');
A.freeze = el => { S.card.frozen=el.checked; save(); render(); toast(S.card.frozen?'Bankkártya zárolva.':'Bankkártya feloldva.', S.card.frozen?'info':'ok'); };
A.txF = el => { UI.txF=el.dataset.k; render(); };
A.mf = el => { UI.mf=el.dataset.k; $$('.legend button').forEach(b=>b.classList.toggle('on',b.dataset.k===UI.mf)); $$('#dmapin .mk').forEach((m,i)=>m.classList.toggle('hid', mkHidden(DM[i]))); };
A.dz = el => { const z=+el.dataset.z; if(!dPan) return; z? dPan.zoom(z) : dPan.focus(.58,.30,1.8); };
A.mapMe = () => { if(mapReady) flyTo('me'); };
A.mapFly = el => flyTo(el.dataset.loc);
A.dmk = el => { UI.mapSel=el.dataset.loc; UI.focus=el.dataset.loc; go('terkep'); };
A.locate = el => { UI.mapSel=el.dataset.loc; UI.focus=el.dataset.loc; UI.mapCats[(LOCS.find(l=>l.id===el.dataset.loc)||{}).c]=1; go('terkep'); };
A.mapSel = el => { UI.mapSel=el.dataset.loc||null; render(); if(UI.mapSel) flyTo(UI.mapSel); };
A.mapCat = el => { UI.mapCats[el.dataset.k]=el.checked?1:0; render(); sendPins(); };
A.route = el => { UI.route=el.dataset.loc||null; render(); sendRoute(); if(UI.route) toast('GPS útvonal beállítva: '+LOCS.find(l=>l.id===UI.route).n,'info'); };
A.openNotif = el => { const n=S.notifs.find(x=>x.id===el.dataset.id); if(!n) return; n.read=true; save(); closeDD(); closeModal(); if(n.id==='n_tax') UI.ugyTab='adok'; if(n.go) go(n.go); else render(); };
A.allNotifs = () => {
  modal('Értesítések', `<div class="nlist" style="padding:0">${S.notifs.map(n=>`<div style="display:flex;align-items:center;gap:8px">${notifItem(n)}<span class="hint nw" style="margin:0;min-width:96px;text-align:right">${rel(n.ts)}</span></div>`).join('')||'<div class="empty">Nincs értesítés</div>'}</div>`,
   [{t:'Összes törlése',cls:'red',fn:()=>{ S.notifs=[]; save(); render(); return true; }},{t:'Mind olvasott',cls:'gold',fn:()=>{ S.notifs.forEach(n=>n.read=true); save(); render(); return true; }}], {icon:'bell',wide:true});
};
/* vehicles */
const V = id => S.vehicles.find(v=>v.id===id);
A.vLock = el => { const v=V(el.dataset.id); v.locked=!v.locked; save(); render(); toast(`${v.name} ${v.locked?'bezárva':'kinyitva'}.`, 'info'); };
A.vFuel = el => { const v=V(el.dataset.id); const need=100-v.fuel; if(need<1) return toast('A tank már tele van.','info'); const cost=Math.round(need*0.7*620);
  modal('Tankolás – '+v.name, `<div class="row">${I('fuel')}Jelenlegi szint<b>${Math.round(v.fuel)}%</b></div><div class="row">${I('pin')}Legközelebbi kút<b>MOL – X. ker.</b></div><div class="row">${I('coins')}Teli tank ára<b>${money(cost)}</b></div><label class="fl">Fizetés</label>${accSel('acc','account',['account','cash','business'])}`,
  [{t:'Mégse',fn:()=>true},{t:'Tankolás',cls:'gold',ic:'fuel',fn:()=>{ const f=mForm(); if(!pay(cost,f.acc)) return false; v.fuel=100; addTx('Kiadás (üzemanyag)',-cost,'out',f.acc); save(); render(); toast(v.name+' teletankolva.'); return true; }}],{icon:'fuel'}); };
A.vIns = el => { const v=V(el.dataset.id); const dl=daysLeft(v.ins); const cost=Math.round(v.value*0.013/1000)*1000;
  modal('Biztosítás – '+v.name, `<div class="row">${I('shield')}Jelenlegi állapot<b>${dl>0?dl+' nap van hátra':'Lejárt'}</b></div><div class="row">${I('cal')}Lejárat<b>${fDate(v.ins)}</b></div><div class="row">${I('coins')}30 napos casco<b>${money(cost)}</b></div><label class="fl">Fizetés</label>${accSel('acc','account')}`,
  [{t:'Mégse',fn:()=>true},{t:'Megújítás 30 napra',cls:'gold',ic:'shieldc',fn:()=>{ const f=mForm(); if(!pay(cost,f.acc)) return false; v.ins=Math.max(v.ins,gnow())+30*DAY; addTx('Járműbiztosítás',-cost,'car',f.acc); S.notifs=S.notifs.filter(n=>!(n.id==='n_ins'&&v.id==='v1')); save(); render(); toast(`Biztosítás megújítva: ${fDate(v.ins)}-ig`); return true; }}],{icon:'shieldc'}); };
/* selling */
A.sell = el => {
  const k=el.dataset.k, id=el.dataset.id;
  const o = k==='veh'?V(id):k==='prop'?S.props.find(p=>p.id===id):S.items.find(i=>i.id===id);
  const base = k==='item'?o.price:o.value; const name=o.name;
  modal('Eladás – '+name, `<div class="row">${I('coins')}Becsült piaci érték<b>${money(base)}</b></div>
    <label class="fl">Eladás módja</label><select class="sel" name="mode"><option value="market">Hirdetés a Piactéren (saját ár)</option>${k!=='item'?`<option value="dealer">Azonnali eladás kereskedőnek (70% – ${money(base*0.7)})</option>`:''}</select>
    <label class="fl">Hirdetési ár (NFt)</label><input class="inp" name="amt" inputmode="numeric" value="${fmt(Math.round(base*1.05))}">
    ${k==='item'&&o.qty>1?`<label class="fl">Mennyiség (max ${o.qty})</label><input class="inp" name="qty" type="number" min="1" max="${o.qty}" value="1">`:''}
    <div class="hint">A hirdetésre a többi játékos licitálhat; ha vevő akad, a vételár a bankszámládra érkezik.</div><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Eladás',cls:'gold',ic:'tag',fn:()=>{
    const f=mForm(); const qty=k==='item'?clamp(parseInt(f.qty||1),1,o.qty):1;
    if(f.mode==='dealer'){ const got=Math.round(base*0.7); removeAsset(k,id,qty); S.bank.account+=got; addTx('Eladás – '+name,got,'in','account'); save(); render(); toast(`${name} eladva: ${money(got)}`); return true; }
    const price=parseAmt(f.amt); if(price<1000) return mErr('Adj meg érvényes árat.');
    const snap=JSON.parse(JSON.stringify(o)); if(k==='item') snap.qty=qty;
    removeAsset(k,id,qty);
    S.market.unshift({id:'own'+uid(),own:true,kind:k,obj:snap,name:name+(k==='item'&&qty>1?` (${qty} db)`:''),year:o.year,cat:k==='veh'?'Jármű':k==='prop'?'Ingatlan':'Tárgy',price,seller:S.player.name,img:k==='veh'?'car':k==='prop'?(o.img||'house'):'crate',desc:k==='veh'?`${o.hp} LE, ${fmt(o.km)} km, ${o.color}`:k==='prop'?`${o.addr}, ${o.size} m²`:'Saját tárgy',ts:gnow(),listed:Date.now(),base:base*qty});
    if(k==='item') UI.invSel=null;
    save(); render(); toast('Hirdetés feladva a Piactéren.','info'); return true; }}],{icon:'tag'});
};
function removeAsset(k,id,qty=1){
  if(k==='veh') S.vehicles=S.vehicles.filter(v=>v.id!==id);
  else if(k==='prop') S.props=S.props.filter(p=>p.id!==id);
  else { const it=S.items.find(i=>i.id===id); if(it){ it.qty-=qty; if(it.qty<=0){ S.items=S.items.filter(i=>i.id!==id); if(UI.invSel===id) UI.invSel=null; } } }
}
function addItem(o){ const ex=S.items.find(i=>i.name===o.name); if(ex) ex.qty+=o.qty; else S.items.push(Object.assign({id:'i'+uid()},o)); }
A.unlist = el => { const m=S.market.find(x=>x.id===el.dataset.id); if(!m) return; restoreListing(m); S.market=S.market.filter(x=>x!==m); save(); render(); toast('Hirdetés visszavonva, a tétel visszakerült hozzád.','info'); };
function restoreListing(m){ if(m.kind==='veh') S.vehicles.push(m.obj); else if(m.kind==='prop') S.props.push(m.obj); else addItem(m.obj); }
/* properties */
const PR = id => S.props.find(p=>p.id===id);
A.pBills = el => { const p=PR(el.dataset.id); modal('Rezsi befizetése', `<div class="row">${I('home')}${esc(p.name)}<b>${money(p.bills)}</b></div><div class="hint">Áram, víz, gáz, közös költség – 2026. március.</div><label class="fl">Fizetés</label>${accSel('acc','account')}`,
  [{t:'Mégse',fn:()=>true},{t:'Befizetés',cls:'gold',fn:()=>{ const f=mForm(); if(!pay(p.bills,f.acc)) return false; p.billsDue=false; addTx('Rezsi – '+p.name.split(' –')[0],-p.bills,'out',f.acc); save(); render(); toast('Rezsi befizetve.'); return true; }}],{icon:'cash'}); };
A.pRent = el => { const p=PR(el.dataset.id); if(p.rent){ p.rent=false; save(); render(); return toast('Bérbeadás leállítva.','info'); }
  modal('Bérbeadás – '+p.name, `<label class="fl">Havi bérleti díj (NFt)</label><input class="inp" name="amt" value="${fmt(Math.round(p.value*0.006/1000)*1000)}"><div class="hint">A bérleti díj folyamatosan gyűlik, és bármikor beszedheted.</div><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Bérbeadás indítása',cls:'gold',fn:()=>{ const a=parseAmt(mForm().amt); if(a<10000) return mErr('Minimum 10 000 NFt.'); p.rent=true; p.rentRate=Math.round(a/30); save(); render(); toast('Ingatlan bérbe adva.'); return true; }}],{icon:'users'}); };
A.pCollect = el => { const p=PR(el.dataset.id); const a=p.rentAcc; S.bank.account+=a; p.rentAcc=0; addTx('Bérleti díj – '+p.name.split(' –')[0],a,'in','account'); save(); render(); toast(`${money(a)} bérleti díj jóváírva.`); };
/* inventory */
A.invCat = el => { UI.invCat=el.dataset.k; render(); };
A.invSel = el => { UI.invSel=el.dataset.id; render(); };
const IT = id => S.items.find(i=>i.id===id);
A.use = el => { const it=IT(el.dataset.id), u=USE[it.name]; if(!u) return;
  if(u.st){ Object.entries(u.st).forEach(([k,v])=>S.player.stats[k]=clamp(S.player.stats[k]+v,0,100)); removeAsset('item',it.id,1); }
  if(u.fuel){ const v=S.vehicles.slice().sort((a,b)=>a.fuel-b.fuel)[0]; if(!v) return toast('Nincs járműved.','bad'); v.fuel=clamp(v.fuel+25,0,100); removeAsset('item',it.id,1); toast(`${v.name}: +25% üzemanyag`); save(); return render(); }
  save(); toast(u.m,'info'); if(u.open==='mail') return A.mail(); if(u.open) return go(u.open); render(); };
A.give = el => { const it=IT(el.dataset.id);
  modal('Átadás – '+it.name, `<label class="fl">Játékos</label><select class="sel" name="to">${PLAYERS.filter(p=>p.on).map(p=>`<option value="${p.id}">${p.name} (${p.id})</option>`).join('')}</select><label class="fl">Mennyiség (max ${it.qty})</label><input class="inp" type="number" name="qty" min="1" max="${it.qty}" value="1">`,
  [{t:'Mégse',fn:()=>true},{t:'Átadás',cls:'gold',ic:'send',fn:()=>{ const f=mForm(); const q=clamp(parseInt(f.qty)||1,1,it.qty); removeAsset('item',it.id,q); save(); render(); toast(`${q} db ${it.name} átadva – ${pName(f.to)}`); return true; }}],{icon:'send'}); };
A.pawn = el => { const it=IT(el.dataset.id); const got=Math.round(it.price*0.6);
  confirmBox('Zálogház', `Eladod 1 db <b>${esc(it.name)}</b> tárgyat <b class="pos">${money(got)}</b> összegért? (készpénzben)`, ()=>{ removeAsset('item',it.id,1); S.bank.cash+=got; addTx('Zálogház – '+it.name,got,'in','cash'); save(); render(); toast(`${money(got)} készpénz kifizetve.`); return true; }, 'gold','Eladás'); };
A.drop = el => { const it=IT(el.dataset.id); confirmBox('Tárgy eldobása', `Biztosan eldobod: <b>${esc(it.name)}</b> (1 db)? Ez nem visszavonható.`, ()=>{ removeAsset('item',it.id,1); save(); render(); toast('Tárgy eldobva.','info'); return true; }, 'red','Eldobás'); };
/* business */
const B = () => S.biz[UI.bizSel]||S.biz[0];
A.bizSel = el => { UI.bizSel=+el.dataset.i; render(); };
A.bizCollect = () => { const b=B(); const a=b.pending; if(a<=0) return; S.bank.business+=a; b.pending=0; b.week[6]=+(b.week[6]+a/1e6).toFixed(2); addTx('Bevétel (vállalkozás)',a,'in','business'); save(); render(); toast(`${money(a)} jóváírva a vállalkozási számlán.`); };
A.bizPay = () => { const b=B(); const s=sum(b.emps,e=>e.s); confirmBox('Bérek kifizetése', `${b.emps.length} alkalmazott havi bére: <b>${money(s)}</b> a vállalkozási számláról.`, ()=>{ if(!pay(s,'business')) return false; addTx('Bérek kifizetése',-s,'out','business'); save(); render(); toast('Bérek kifizetve.'); return true; }); };
A.bizUp = () => { const b=B(); const cost=2500000*b.level; confirmBox('Vállalkozás fejlesztése', `Szint ${b.level} → ${b.level+1}. Költség: <b>${money(cost)}</b> (vállalkozási számla).<br>A bevételi ráta és a cégérték nő.`, ()=>{ if(!pay(cost,'business')) return false; b.level++; b.value+=Math.round(cost*0.8); addTx('Fejlesztés – '+b.name,-cost,'out','business'); save(); render(); toast(`${b.name} fejlesztve: Szint ${b.level}`); return true; }); };
A.buyTruck = () => { const b=B(); confirmBox('Új szállítójármű', `Mercedes Actros a flottába – <b>${money(4500000)}</b>.`, ()=>{ if(!pay(4500000,'business')) return false; b.fleet++; b.value+=3200000; addTx('Flottabővítés – '+b.name,-4500000,'out','business'); save(); render(); toast('Új jármű a flottában.'); return true; }); };
A.fire = el => { const b=B(), e=b.emps[+el.dataset.i]; confirmBox('Elbocsátás', `Biztosan elbocsátod: <b>${esc(e.n)}</b> (${esc(e.r)})?`, ()=>{ b.emps.splice(+el.dataset.i,1); S.cands.push({n:e.n,r:e.r,s:e.s,sk:60}); save(); render(); toast(e.n+' elbocsátva.','info'); return true; }, 'red','Elbocsátás'); };
A.hire = () => { if(!S.cands.length) return toast('Jelenleg nincs jelentkező.','info');
  modal('Jelentkezők', S.cands.map((c,i)=>`<div class="pl" style="cursor:default;padding:10px 0">${avatar(c.n)}<div><b>${esc(c.n)}</b><small>${esc(c.r)} · ${money(c.s)}/hó · alkalmasság ${c.sk}%</small></div><button class="btn sm gold" style="margin-left:auto" data-a="hireOne" data-i="${i}">Felvétel</button></div>`).join(''), [], {icon:'users'}); };
A.hireOne = el => { const c=S.cands.splice(+el.dataset.i,1)[0]; B().emps.push({n:c.n,r:c.r,s:c.s}); save(); closeModal(); render(); toast(c.n+' felvéve!'); };
/* ügyintézés */
A.ugyTab = (el,ev) => { UI.ugyTab=el.dataset.t; if(cur()==='ugyintezes'){ ev&&ev.preventDefault(); render(); } };
function payWith(title, amount, fn){ modal(title, `<div class="row">${I('coins')}Fizetendő<b>${money(amount)}</b></div><label class="fl">Fizetés</label>${accSel('acc','account')}`, [{t:'Mégse',fn:()=>true},{t:'Befizetés',cls:'gold',fn:()=>{ const f=mForm(); if(!pay(amount,f.acc)) return false; fn(f.acc); save(); render(); return true; }}], {icon:'cash'}); }
function taxCheck(){ if(S.taxes.every(t=>t.paid)) S.notifs=S.notifs.filter(n=>n.id!=='n_tax'); }
A.payTax = el => { const t=S.taxes.find(x=>x.id===el.dataset.id); payWith(t.n, t.a, acc=>{ t.paid=true; addTx(t.n,-t.a,'out',acc); taxCheck(); toast('Adó befizetve: '+t.n); }); };
A.payAllTax = () => { const d=S.taxes.filter(t=>!t.paid); payWith('Összes adó befizetése', sum(d,t=>t.a), acc=>{ d.forEach(t=>{t.paid=true; addTx(t.n,-t.a,'out',acc);}); taxCheck(); toast('Minden adó befizetve.'); }); };
A.payFine = el => { const f=S.fines.find(x=>x.id===el.dataset.id); payWith('Bírság befizetése', f.a, acc=>{ f.paid=true; addTx('Bírság – '+f.n.split(' –')[0],-f.a,'out',acc); toast('Bírság rendezve.'); }); };
A.appeal = el => { const f=S.fines.find(x=>x.id===el.dataset.id); modal('Fellebbezés', `<div class="hint" style="margin:0 0 10px">${esc(f.n)} – ${money(f.a)}</div><label class="fl">Indoklás</label><textarea class="ta" name="txt" placeholder="Írd le, miért tartod jogtalannak..."></textarea><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Beküldés',cls:'gold',fn:()=>{ const t=mForm().txt.trim(); if(t.length<10) return mErr('Az indoklás legalább 10 karakter legyen.'); S.reqs.unshift({id:'r'+uid(),n:'Fellebbezés – '+f.n.split(' –')[0],st:'Elbírálás alatt',ts:gnow(),doneAt:Date.now()+30000,fine:f.id}); save(); render(); toast('Fellebbezés beküldve.','info'); return true; }}],{icon:'flag'}); };
A.req = el => { const s=SERVICES.find(x=>x.id===el.dataset.id);
  if(s.lic && S.player.licenses.find(l=>l.n===s.lic&&l.ok) && s.id!=='s1' && s.id!=='s2') return toast('Ez az engedély már a tiéd.','info');
  if(S.reqs.find(r=>r.svc===s.id&&r.st==='Elbírálás alatt')) return toast('Ez a kérelem már folyamatban van.','info');
  modal(s.n, `<div class="row">${I('coins')}Illeték<b>${s.fee?money(s.fee):'Díjmentes'}</b></div><div class="row">${I('clock')}Átfutási idő<b>~${s.dur} mp</b></div>${s.note?`<div class="hint">${esc(s.note)}</div>`:''}${s.addr?`<label class="fl">Új lakcím</label><input class="inp" name="addr" placeholder="pl. V. kerület, Budapest">`:''}${s.fee?`<label class="fl">Fizetés</label>${accSel('acc','account')}`:''}<div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Kérelem beadása',cls:'gold',fn:()=>{ const f=mForm(); if(s.addr&&!(f.addr||'').trim()) return mErr('Add meg az új lakcímet.'); if(s.fee&&!pay(s.fee,f.acc)) return false; if(s.fee) addTx('Illeték – '+s.n,-s.fee,'out',f.acc);
    S.reqs.unshift({id:'r'+uid(),n:s.n,svc:s.id,st:'Elbírálás alatt',ts:gnow(),doneAt:Date.now()+s.dur*1000,addr:f.addr}); UI.ugyTab='kerelmeim'; save(); render(); toast('Kérelem beadva – elbírálás alatt.','info'); return true; }}],{icon:'file'}); };
/* market */
const M = id => S.market.find(m=>m.id===id);
A.mktTab = el => { UI.mktTab=el.dataset.k; render(); };
A.mktCat = (el,ev) => { UI.mktTab=el.dataset.k; };
A.buy = el => { const m=M(el.dataset.id);
  modal('Vásárlás – '+m.name, `<div class="ecard"><div class="eim" style="background-image:url(${IMG[m.img]});height:150px;border-radius:8px"></div></div><div class="row" style="margin-top:10px">${I('user')}Eladó<b>${esc(m.seller)}</b></div><div class="row">${I('coins')}Vételár<b class="pos">${money(m.price)}</b></div><label class="fl">Fizetés</label>${accSel('acc',S.bank.business>=m.price&&S.bank.account<m.price?'business':'account',['account','business'])}<div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Vásárlás',cls:'gold',ic:'cart',fn:()=>{ const f=mForm(); if(!pay(m.price,f.acc)) return false; acquire(m); S.market=S.market.filter(x=>x!==m); S.notifs=S.notifs.filter(n=>!(n.id==='n_mkt'&&m.id==='m1')); addTx('Vásárlás – '+m.name,-m.price,'out',f.acc,{to:m.seller}); save(); render(); toast(`Gratulálunk! ${m.name} a tiéd.`); return true; }}],{icon:'cart'}); };
function acquire(m){
  if(m.cat==='Jármű'){ const n=S.vehicles.length+1; S.vehicles.push({id:'v'+uid(),name:m.name,year:m.year,plate:'NB-'+String(n+Math.floor(Math.random()*90)).padStart(3,'0'),value:m.price,ins:gnow()+30*DAY,fuel:100,km:Math.floor(5000+Math.random()*30000),hp:m.hp||300,color:'Gyári',loc:'m_garage',locked:true,img:'car'}); }
  else if(m.cat==='Ingatlan'){ S.props.push({id:'p'+uid(),name:m.name,addr:m.desc.split(',')[0],value:m.price,size:m.size||60,rooms:m.rooms||2,garage:0,bills:Math.round(m.price*0.002/1000)*1000,billsDue:false,rent:false,rentRate:0,rentAcc:0,img:m.img,loc:'m_pent',type:m.img==='city'?'Iroda':'Lakás'}); }
  else if(m.cat==='Vállalkozás'){ S.biz.push({id:'b'+uid(),name:m.name,type:'Vendéglátás',value:m.price,level:1,pending:0,lastTick:Date.now(),fleet:1,addr:m.desc.split(',')[0],week:[.4,.5,.6,.5,.7,.9,.8],emps:[{n:'Takács Dóra',r:'Szakács',s:380000},{n:'Németh Áron',r:'Futár',s:300000}]}); }
  else addItem({name:m.name,cat:m.icat||'Elektronika',qty:1,price:m.price,w:.5});
}
A.offer = el => { const m=M(el.dataset.id);
  modal('Ajánlattétel – '+m.name, `<div class="row">${I('coins')}Hirdetési ár<b>${money(m.price)}</b></div><label class="fl">Ajánlatod (NFt)</label><input class="inp" name="amt" value="${fmt(Math.round(m.price*0.9/100000)*100000)}"><div class="hint">Az eladó pár másodpercen belül válaszol. Elfogadás esetén az összeg automatikusan levonásra kerül a bankszámládról.</div><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Ajánlat küldése',cls:'gold',fn:()=>{ const a=parseAmt(mForm().amt); if(a<m.price*0.5) return mErr('Az ajánlat túl alacsony (min. a hirdetési ár 50%-a).'); if(S.bank.account<a) return mErr('Nincs elég fedezet a bankszámlán.');
    m.offer={a,at:Date.now()+6000}; save(); toast('Ajánlat elküldve: '+money(a),'info'); return true; }}],{icon:'tag'}); };
A.msgSeller = el => { const m=M(el.dataset.id); let c=S.convs.find(x=>x.with===m.seller); if(!c){ c={id:'c'+uid(),with:m.seller,pid:(PLAYERS.find(p=>p.name===m.seller)||{}).id||'',unread:false,msgs:[]}; S.convs.unshift(c); } UI.conv=c.id; UI.draft=`Szia! Érdekelne a(z) ${m.name} hirdetésed.`; A.mail(); };
A.newListing = () => {
  const opts=[...S.vehicles.map(v=>[`veh:${v.id}`,`Jármű – ${v.name} (${v.plate})`]),...S.props.map(p=>[`prop:${p.id}`,`Ingatlan – ${p.name}`]),...S.items.filter(i=>i.price>0).map(i=>[`item:${i.id}`,`Tárgy – ${i.name} (${i.qty} db)`])];
  modal('Új hirdetés', `<label class="fl">Mit szeretnél eladni?</label><select class="sel" name="what">${opts.map(([v,n])=>`<option value="${v}">${esc(n)}</option>`).join('')}</select>`,
  [{t:'Mégse',fn:()=>true},{t:'Tovább',cls:'gold',fn:()=>{ const [k,id]=mForm().what.split(':'); closeModal(); A.sell({dataset:{k,id}}); return false; }}],{icon:'tag'}); };
/* community */
A.post = () => { const t=$('#postTxt').value.trim(); if(!t) return toast('Írj valamit a bejegyzésbe.','bad'); S.posts.unshift({id:'po'+uid(),by:S.player.name,ts:gnow(),txt:t,likes:0,liked:false,cm:[],reactAt:Date.now()+5000}); save(); render(); toast('Bejegyzés közzétéve.'); };
A.delPost = el => { S.posts=S.posts.filter(p=>p.id!==el.dataset.id); save(); render(); };
A.like = el => { const p=S.posts.find(x=>x.id===el.dataset.id); p.liked=!p.liked; p.likes+=p.liked?1:-1; save(); render(); };
A.cmtFocus = el => { const i=$('#cm_'+el.dataset.id); i&&i.focus(); };
A.cmt = el => { const i=$('#cm_'+el.dataset.id), t=i.value.trim(); if(!t) return; S.posts.find(x=>x.id===el.dataset.id).cm.push({by:S.player.name,t}); save(); render(); };
A.evGo = el => { const e=S.events.find(x=>x.id===el.dataset.id); if(!e) return; e.go=!e.go; save(); render(); toast(e.go?`Feliratkoztál: ${e.n}`:'Leiratkoztál az eseményről.','info'); };
A.player = el => { const p=PLAYERS.find(x=>x.id===el.dataset.id);
  modal(p.name, `<div style="display:flex;gap:14px;align-items:center">${avatar(p.name)}<div><b style="font-size:16px">${esc(p.name)}</b><div class="hint" style="margin:2px 0 0">${esc(p.id)} · ${esc(p.fac)}</div></div><span class="tag ${p.on?'g':''}" style="margin-left:auto">${p.on?'Online':'Offline'}</span></div><dl class="kvs"><dt>Foglalkozás</dt><dd>${esc(p.job)}</dd><dt>Frakció</dt><dd>${esc(p.fac)}</dd></dl>`,
  [{t:'Üzenet',ic:'msg',fn:()=>{ let c=S.convs.find(x=>x.with===p.name); if(!c){ c={id:'c'+uid(),with:p.name,pid:p.id,unread:false,msgs:[]}; S.convs.unshift(c);} UI.conv=c.id; closeModal(); A.mail(); return false; }},{t:'Átutalás',cls:'gold',ic:'swap',fn:()=>{ closeModal(); A.transfer(null,{to:p.id}); return false; }}],{icon:'user'}); };
/* tickets */
A.ticket = el => { UI.ticket=el.dataset.id||null; render(); };
A.newTicket = () => modal('Új ticket', `<label class="fl">Kategória</label><select class="sel" name="cat"><option>Hiba / bug</option><option>Játékos panasz</option><option>Frakció</option><option>Egyéb kérdés</option></select><label class="fl">Prioritás</label><select class="sel" name="pr"><option>Alacsony</option><option selected>Közepes</option><option>Magas</option></select><label class="fl">Tárgy</label><input class="inp" name="title" maxlength="80" placeholder="Röviden a problémáról"><label class="fl">Leírás</label><textarea class="ta" name="txt" placeholder="Írd le részletesen, mi történt, mikor és hol..."></textarea><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Ticket beküldése',cls:'gold',ic:'send',fn:()=>{ const f=mForm(); if(f.title.trim().length<4) return mErr('Adj meg egy tárgyat.'); if(f.txt.trim().length<10) return mErr('A leírás legalább 10 karakter legyen.');
    const id='#'+(4822+S.tickets.length+Math.floor(Math.random()*40)); S.tickets.unshift({id,title:f.title.trim(),cat:f.cat,pr:f.pr,st:'Nyitott',ts:gnow(),msgs:[{me:true,t:f.txt.trim(),ts:gnow()}],replyAt:Date.now()+7000}); UI.ticket=id; save(); render(); toast(`Ticket létrehozva: ${id}`); return true; }}],{icon:'ticket'});
A.treply = () => { const t=S.tickets.find(x=>x.id===UI.ticket), i=$('#treply'), v=i.value.trim(); if(!v) return; t.msgs.push({me:true,t:v,ts:gnow()}); t.st='Nyitott'; t.replyAt=Date.now()+6000; save(); render(); };
A.tclose = () => { const t=S.tickets.find(x=>x.id===UI.ticket); t.st='Lezárva'; t.replyAt=0; save(); render(); toast('Ticket lezárva.','info'); };
A.treopen = () => { const t=S.tickets.find(x=>x.id===UI.ticket); t.st='Nyitott'; save(); render(); };
/* character */
A.editProfile = () => { const p=S.player; modal('Profil szerkesztése', `<label class="fl">Foglalkozás</label><input class="inp" name="job" value="${esc(p.job)}"><label class="fl">Lakhely</label><input class="inp" name="address" value="${esc(p.address)}"><label class="fl">Telefonszám</label><input class="inp" name="phone" value="${esc(p.phone)}"><label class="fl">Bemutatkozás</label><textarea class="ta" name="bio">${esc(p.bio)}</textarea>`,
  [{t:'Mégse',fn:()=>true},{t:'Mentés',cls:'gold',ic:'check',fn:()=>{ Object.assign(p,mForm()); save(); render(); toast('Profil frissítve.'); return true; }}],{icon:'edit'}); };
A.train = () => { const acc=S.bank.cash>=15000?'cash':'account'; if(!pay(15000,acc)) return; const s=S.player.skills.slice().sort((a,b)=>a.v-b.v)[0]; s.v=clamp(s.v+3,0,100); S.player.stats.stamina=clamp(S.player.stats.stamina-15,0,100); S.player.xp+=6; if(S.player.xp>=100){S.player.xp-=100;S.player.level++; toast('Szintlépés! Szint '+S.player.level);} addTx('Konditerem',-15000,'out',acc); save(); render(); toast(`Edzés kész: ${s.n} +3`); };
/* settings */
A.set = el => { S.settings[el.dataset.k]=el.checked; save(); if(el.dataset.k==='anim') document.body.classList.toggle('noanim',!el.checked); render(); toast('Beállítás mentve.'); };
A.saveAcc = () => { S.player.phone=$('#setPhone').value; S.player.bio=$('#setBio').value; save(); toast('Fiókadatok mentve.'); };
A.chpw = () => modal('Jelszó módosítása', `<label class="fl">Jelenlegi jelszó</label><input class="inp" type="password" name="o"><label class="fl">Új jelszó</label><input class="inp" type="password" name="n"><label class="fl">Új jelszó újra</label><input class="inp" type="password" name="n2"><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Mentés',cls:'gold',fn:()=>{ const f=mForm(); if(!f.o) return mErr('Add meg a jelenlegi jelszót.'); if(f.n.length<8) return mErr('Az új jelszó legalább 8 karakter legyen.'); if(f.n!==f.n2) return mErr('A két jelszó nem egyezik.'); toast('Jelszó módosítva.'); return true; }}],{icon:'lock'});
A.export = () => modal('Adatok exportálása', `<div class="hint" style="margin:0 0 8px">A karakter és pénzügyi adatok JSON formátumban:</div><textarea class="ta" id="expTa" readonly style="min-height:260px;font-family:monospace;font-size:12px">${esc(JSON.stringify(S,null,2))}</textarea>`, [{t:'Bezárás',fn:()=>true},{t:'Másolás',cls:'gold',ic:'download',fn:()=>{ const t=$('#expTa'); try{ navigator.clipboard.writeText(t.value).then(()=>toast('Vágólapra másolva.'),()=>{ t.select(); toast('Jelöld ki és másold: Ctrl+C','info'); }); }catch(e){ t.select(); toast('Jelöld ki és másold: Ctrl+C','info'); } return false; }}], {icon:'download',nofocus:true});
A.reset = () => confirmBox('Rendszer visszaállítása','Minden pénzügyi adat, jármű, tárgy és beállítás visszaáll a kezdeti állapotra. Biztosan folytatod?', ()=>{ S=DEF(); save(); Object.assign(UI,{invSel:null,ticket:null,route:null,mapSel:null}); render(); toast('Rendszer visszaállítva.','info'); return true; }, 'red','Visszaállítás');
A.lang = el => { S.settings.lang=el.value; save(); toast(el.value==='en'?'English interface is coming soon – Hungarian is used for now.':'Nyelv: Magyar','info'); };
/* header */
A.burger = () => $('#side').classList.toggle('open');
function closeDD(){ $$('.dd').forEach(d=>d.classList.remove('open')); }
A.bell = () => { const d=$('#ddBell'); const o=d.classList.contains('open'); closeDD(); if(o) return;
  d.innerHTML=`<div class="ddh">Értesítések ${unread()?`<span class="cnt" style="margin-left:8px">${unread()}</span>`:''}<button data-a="readAll">Mind olvasott</button></div><div class="ddb">${S.notifs.slice(0,8).map(notifItem).join('')||'<div class="empty">Nincs értesítés</div>'}</div><div style="padding:8px;border-top:1px solid var(--line2)"><button class="btn blk sm" data-a="allNotifs">Összes megtekintése</button></div>`; d.classList.add('open'); };
A.readAll = () => { S.notifs.forEach(n=>n.read=true); save(); closeDD(); render(); };
A.profile = () => { const d=$('#ddMe'); const o=d.classList.contains('open'); closeDD(); if(o) return;
  d.innerHTML=`<div class="ddh">${esc(S.player.name)}<span class="hint" style="margin:0 0 0 8px">${esc(S.player.id)}</span></div><div class="menu"><a href="#karakter">${I('user')}Karakterem</a><a href="#bank">${I('bank')}NFt Bank</a><a href="#beallitasok">${I('gear')}Beállítások</a>${LIVE.on&&LIVE.me?`<button data-a="liveSwitch">${I('users')}Karakterváltás</button>`:''}<button data-a="help">${I('help')}Súgó</button><button data-a="logout">${I('logout')}Kijelentkezés</button></div>`; d.classList.add('open'); };
A.help = () => { closeDD(); modal('Súgó – NEMESIS rendszer', `<div style="font-size:13.5px;line-height:1.7;color:#d3d6dc">
  <p><b style="color:var(--gold2)">Főpult</b> – egyenleg, vagyon, értesítések és aktivitások áttekintése.</p>
  <p><b style="color:var(--gold2)">Keresés</b> – a felső keresőmezőben menüpontokra, járművekre, tárgyakra, ingatlanokra, játékosokra és hirdetésekre kereshetsz. Billentyű: <b>/</b></p>
  <p><b style="color:var(--gold2)">Pénzügyek</b> – átutalás, befizetés, kivét és megtakarítás az NFt Bank menüben.</p>
  <p><b style="color:var(--gold2)">Vagyon</b> – járművek, ingatlanok, vállalkozások és tárgyak kezelése, eladása a Piactéren.</p>
  <p><b style="color:var(--gold2)">Ügyintézés</b> – adók, bírságok, okmányok és kérelmek.</p>
  <p><b style="color:var(--gold2)">Támogatás</b> – ticket nyitása az adminisztrátorok felé.</p>
  <p class="hint">Az adatok ezen az eszközön, a böngészőben tárolódnak.</p></div>`, [{t:'Ticket nyitása',ic:'headset',fn:()=>{ closeModal(); go('tamogatas'); setTimeout(A.newTicket,50); return false; }},{t:'Rendben',cls:'gold',fn:()=>true}], {icon:'help'}); };
A.logout = () => { closeDD(); closeModal(); S.logged=false; save(); showLogin(); };
A.login = () => { const u=$('#lu').value.trim(), p=$('#lp').value; if(!u||!p){ $('#lerr').textContent='Add meg a felhasználóneved és jelszavad.'; return; } S.logged=true; save(); $('#login').classList.remove('open'); render(); toast('Sikeres bejelentkezés. Üdv újra, '+S.player.name.split(' ')[1]+'!'); };
function showLogin(){ $('#login').innerHTML=`<div class="lbox"><img src="${IMG.logo}" alt="NEMESIS"><div style="font-size:18px;font-weight:700;margin-bottom:4px">Bejelentkezés</div><div class="hint" style="margin:0 0 14px">Állampolgári és gazdasági rendszer</div><label class="fl">Felhasználónév / Azonosító</label><input class="inp" id="lu" value="${esc(S.player.id)}"><label class="fl">Jelszó</label><input class="inp" id="lp" type="password" placeholder="••••••••" data-enter="login"><div class="err" id="lerr"></div><button class="btn gold lg blk" data-a="login">${I('right')}Belépés</button><div class="hint" style="margin-top:12px">Bármilyen jelszóval beléphetsz (demó szerver).</div></div>`; $('#login').style.backgroundImage=`url(${IMG.banner})`; $('#login').classList.add('open'); setTimeout(()=>$('#lp').focus(),50); }
/* messages */
A.mail = () => { closeDD(); const c=S.convs.find(x=>x.id===UI.conv)||S.convs[0]; if(c){ c.unread=false; UI.conv=c.id; } save(); updBadge();
  modal('Üzenetek', `<div class="mailgrid">
    <div>${S.convs.map(x=>`<button class="conv ${x===c?'on':''}" data-a="conv" data-id="${x.id}">${avatar(x.with)}<div><b>${esc(x.with)}</b><small>${esc((x.msgs[x.msgs.length-1]||{t:'Új beszélgetés'}).t)}</small></div>${x.unread?'<span class="u"></span>':''}</button>`).join('')}
      <div style="padding:10px"><select class="sel" style="height:34px;font-size:12.5px" data-a="newConv"><option value="">+ Új beszélgetés...</option>${PLAYERS.map(p=>`<option value="${p.id}">${p.name}</option>`).join('')}</select></div></div>
    <div style="display:flex;flex-direction:column">${c?`<div style="padding:12px 14px;border-bottom:1px solid var(--line2);font-weight:700;display:flex;align-items:center;gap:10px">${avatar(c.with)}${esc(c.with)}</div>
      <div class="chat" id="mchat" style="flex:1;max-height:none">${c.msgs.map(m=>`<div class="msg ${m.me?'me':''}">${esc(m.t)}<small>${rel(m.ts)}</small></div>`).join('')||'<div class="msg sys">Még nincs üzenet</div>'}${c.replyAt?'<div class="msg sys">'+esc(c.with)+' éppen ír…</div>':''}</div>
      <div class="cin"><input class="inp" id="mtxt" placeholder="Üzenet írása..." data-enter="msend" value="${esc(UI.draft||'')}"><button class="btn gold" data-a="msend">${I('send')}</button></div>`:'<div class="empty">Válassz beszélgetést</div>'}</div></div>`, [], {wide:true,icon:'mail',onOpen:()=>{ const ch=$('#mchat'); if(ch) ch.scrollTop=ch.scrollHeight; }});
  UI.draft=''; };
A.conv = el => { UI.conv=el.dataset.id; A.mail(); };
A.msend = () => { const c=S.convs.find(x=>x.id===UI.conv), i=$('#mtxt'), v=i.value.trim(); if(!v||!c) return; c.msgs.push({me:true,t:v,ts:gnow()}); if(c.pid) c.replyAt=Date.now()+4000; save(); A.mail(); };

/* ---------------- REPLIES / SIMULATION ---------------- */
const REPLIES = {
  'Szabó Dániel':['Rendben, átgondolom és visszajelzek! 👍','Az M5 még megvan, gyere el megnézni a szalonba a XIII. kerületbe.','Ha most döntesz, 39 milliót mondok, de csak neked.'],
  'Horváth Petra':['Értettem, főnök!','Intézem, holnapra kész lesz.','Rendben, szólok a srácoknak is.'],
  'NFt Bank ügyfélszolgálat':['Köszönjük megkeresését! Ügyintézőnk hamarosan felveszi Önnel a kapcsolatot.'],
  _:['Oké, rendben!','Most épp nem érek rá, később hívlak.','Szuper, köszi! 🙂','Mehet, benne vagyok.']
};
const ADMIN = ['Szia! Köszönjük a jelzést, kivizsgáljuk és hamarosan intézkedünk.','Szia! A problémát javítottuk, kérlek ellenőrizd. Ha minden rendben, lezárhatod a ticketet.','Szia! Kérlek küldj pontos időpontot és helyszínt, hogy a logokban visszakereshessük.'];
const pick = a => a[Math.floor(Math.random()*a.length)];
function tick(){
  if(LIVE.on) return;
  let ch=false, soft=false; const now=Date.now();
  if(tickBiz()) soft=true;
  S.convs.forEach(c=>{ if(c.replyAt&&now>=c.replyAt){ c.replyAt=0; c.msgs.push({me:false,t:pick(REPLIES[c.with]||REPLIES._),ts:gnow()}); const open=$('#ov.open #mchat')&&UI.conv===c.id; c.unread=!open; if(!open) notify('Új üzenet',c.with,'info','mail','',false); ch=true; if(open) A.mail(); } });
  S.tickets.forEach(t=>{ if(t.replyAt&&now>=t.replyAt){ t.replyAt=0; t.msgs.push({me:false,by:'Admin – '+pick(['Kriszti','Bálint','Marci','Zsófi']),t:pick(ADMIN),ts:gnow()}); t.st='Válaszolt'; notify('Válasz érkezett a ticketedre',t.id+' – '+t.title,'info','headset','tamogatas'); ch=true; } });
  S.reqs.forEach(r=>{ if(r.st==='Elbírálás alatt'&&now>=r.doneAt){ ch=true;
    if(r.fine){ const ok=Math.random()<.5; r.st=ok?'Jóváhagyva':'Elutasítva'; if(ok){ const f=S.fines.find(x=>x.id===r.fine); if(f) S.fines=S.fines.filter(x=>x!==f); } notify('Fellebbezés elbírálva', r.n+' – '+r.st, ok?'ok':'danger','flag','ugyintezes'); return; }
    r.st='Jóváhagyva'; const s=SERVICES.find(x=>x.id===r.svc);
    if(s&&s.lic){ const l=S.player.licenses.find(x=>x.n===s.lic); if(l){ l.ok=true; const d=new Date(gnow()); l.exp=`${d.getFullYear()+5}.${p2(d.getMonth()+1)}.${p2(d.getDate())}.`; } }
    if(s&&s.addr&&r.addr) S.player.address=r.addr;
    notify('Kérelem jóváhagyva', r.n, 'ok','shieldc','ugyintezes'); } });
  S.market.forEach(m=>{ if(m.offer&&now>=m.offer.at){ const ok=m.offer.a>=m.price*0.85||Math.random()<.35; const a=m.offer.a; m.offer=null; ch=true;
    if(ok&&S.bank.account>=a){ S.bank.account-=a; acquire(m); S.market=S.market.filter(x=>x!==m); addTx('Vásárlás – '+m.name,-a,'out','account',{to:m.seller}); notify('Ajánlat elfogadva!', `${m.name} – ${money(a)}`, 'ok','check',m.cat==='Jármű'?'jarmuvek':m.cat==='Ingatlan'?'ingatlanok':m.cat==='Vállalkozás'?'vallalkozasok':'targyak'); }
    else notify('Ajánlat elutasítva', `${m.seller}: „${money(a)} kevés a(z) ${m.name}-ért.”`, 'danger','x','piacter'); } });
  S.market.filter(m=>m.own).forEach(m=>{ if(now-m.listed>40000 && Math.random()<0.18*(m.base/m.price>0.9?1.5:.5)){ S.market=S.market.filter(x=>x!==m); S.bank.account+=m.price; const buyer=pick(PLAYERS).name; addTx('Eladás – '+m.name,m.price,'in','account',{from:buyer}); notify('Eladva a Piactéren!', `${m.name} – ${money(m.price)} (${buyer})`, 'ok','cart','bank'); ch=true; } });
  S.posts.forEach(p=>{ if(p.reactAt&&now>=p.reactAt){ p.reactAt=0; p.likes+=Math.floor(2+Math.random()*9); const by=pick(PLAYERS).name; p.cm.push({by,t:pick(['Királyság! 🔥','Ez igen!','Egyetértek 👍','Mikor találkozunk?'])}); notify('Új hozzászólás',by+' hozzászólt a bejegyzésedhez','info','msg','kozosseg',true); ch=true; } });
  if(soft&&!ch){ save(); if(['vallalkozasok','ingatlanok'].includes(cur())&&!$('#ov.open')){ const ae=document.activeElement; if(!(ae&&/INPUT|TEXTAREA|SELECT/.test(ae.tagName))) render(); } }
  if(ch){ save(); updBadge(); const ae=document.activeElement; const typing=ae&&/INPUT|TEXTAREA|SELECT/.test(ae.tagName)&&$('#view').contains(ae); if(!typing && !$('#ov.open')) render(); }
}

/* ---------------- SEARCH ---------------- */
function searchIdx(){
  return [
    ...NAV.map(([k,n,ic])=>({t:n,s:'Menüpont',ic,go:()=>go(k)})),
    {t:'Átutalás',s:'Művelet',ic:'swap',go:()=>A.transfer()},{t:'Pénz befizetés',s:'Művelet',ic:'plus',go:()=>A.deposit()},{t:'Pénz kivét',s:'Művelet',ic:'minusc',go:()=>A.withdraw()},{t:'Új ticket',s:'Művelet',ic:'ticket',go:()=>{go('tamogatas');setTimeout(A.newTicket,40);}},{t:'Üzenetek',s:'Művelet',ic:'mail',go:()=>A.mail()},
    ...S.vehicles.map(v=>({t:`${v.name} (${v.plate})`,s:'Jármű',ic:'car',go:()=>go('jarmuvek')})),
    ...S.props.map(p=>({t:p.name,s:'Ingatlan',ic:'home',go:()=>go('ingatlanok')})),
    ...S.biz.map(b=>({t:b.name,s:'Vállalkozás',ic:'brief',go:()=>go('vallalkozasok')})),
    ...S.items.map(i=>({t:i.name,s:'Tárgy',ic:'box',go:()=>{UI.invSel=i.id;UI.invCat='Összes';go('targyak');}})),
    ...PLAYERS.map(p=>({t:`${p.name} (${p.id})`,s:'Játékos',ic:'user',go:()=>A.player({dataset:{id:p.id}})})),
    ...S.market.filter(m=>!m.own).map(m=>({t:m.name,s:'Piactér · '+money(m.price),ic:'cart',go:()=>{UI.mktTab='Összes';UI.mktQ=m.name;go('piacter');}})),
    ...LOCS.map(l=>({t:l.n,s:'Térkép',ic:'pin',go:()=>A.locate({dataset:{loc:l.id}})}))
  ];
}
let SR=[], SH=0;
function doSearch(q){
  const box=$('#sres'); q=q.trim().toLowerCase();
  if(!q){ box.classList.remove('open'); return; }
  const norm=s=>s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
  SR=searchIdx().filter(x=>norm(x.t+' '+x.s).includes(norm(q))).slice(0,10); SH=0;
  box.innerHTML = SR.length ? SR.map((r,i)=>`<button class="${i===0?'hl':''}" data-sr="${i}">${I(r.ic)}<span>${esc(r.t)}</span><small>${esc(r.s)}</small></button>`).join('') : '<div class="none">Nincs találat erre: „'+esc(q)+'”</div>';
  box.classList.add('open');
}
function runSR(i){ const r=SR[i]; if(!r) return; $('#sres').classList.remove('open'); $('#q').value=''; $('#q').blur(); r.go(); }

/* ---------------- EVENTS ---------------- */
document.addEventListener('click', e=>{
  const mb=e.target.closest('[data-mb]'); if(mb){ const b=MB[+mb.dataset.mb]; if(b){ const r=b.fn(); if(r===true) closeModal(); } return; }
  const sr=e.target.closest('[data-sr]'); if(sr){ runSR(+sr.dataset.sr); return; }
  if(e.target.id==='ov'){ closeModal(); return; }
  const el=e.target.closest('[data-a]');
  if(!e.target.closest('.dd,[data-a=bell],[data-a=profile]')) closeDD();
  if(!e.target.closest('.search')) $('#sres').classList.remove('open');
  if(!el) return;
  let a=el.dataset.a; if(['txQ','mktQ','mktSort','newConv','lang','set','freeze','mapCat'].includes(a)) return;
  if(LIVE.on && LIVE.me){
    if(DEMO_MONEY.has(a)){ e.preventDefault(); return demoNotice(); }
    const LMAP={transfer:'liveTransfer',logout:'liveLogout',editProfile:'liveEditChar',chpw:'liveChpw',deposit:'liveDeposit',withdraw:'liveWithdraw',saveIn:'liveSaveIn',saveOut:'liveSaveOut'};
    if(LMAP[a]) a=LMAP[a];
  }
  if(A[a]){ if(el.tagName==='BUTTON'||el.tagName==='DIV'||el.tagName==='TR') e.preventDefault(); A[a](el,e); }
});
document.addEventListener('change', e=>{
  const el=e.target.closest('[data-a]'); if(!el) return; const a=el.dataset.a;
  if(a==='mktSort'){ UI.mktSort=el.value; render(); }
  if(a==='newConv'&&el.value){ const p=PLAYERS.find(x=>x.id===el.value); let c=S.convs.find(x=>x.with===p.name); if(!c){ c={id:'c'+uid(),with:p.name,pid:p.id,unread:false,msgs:[]}; S.convs.unshift(c);} UI.conv=c.id; A.mail(); }
  if(['lang','set','freeze','mapCat'].includes(a)) A[a](el);
});
let qT;
document.addEventListener('input', e=>{
  const el=e.target; const a=el.dataset&&el.dataset.a;
  if(a==='txQ'||a==='mktQ'){ clearTimeout(qT); const pos=el.selectionStart; qT=setTimeout(()=>{ UI[a]=el.value; render(); const n=$(`[data-a=${a}]`); if(n){ n.focus(); n.setSelectionRange(pos,pos);} },250); }
  if(el.dataset&&el.dataset.a==='sug') return;
  if(el.name==='amt'){ const d=parseAmt(el.value); el.value=d?fmt(d):''; }
});
document.addEventListener('keydown', e=>{
  if(e.key==='Escape'){ closeModal(); closeDD(); $('#sres').classList.remove('open'); }
  if(e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){ e.preventDefault(); $('#q').focus(); }
  if(e.key==='Enter'){ const t=e.target; if(t.dataset&&t.dataset.enter){ e.preventDefault(); const fn=A[t.dataset.enter]; fn&&fn(t); } else if(t.closest&&t.closest('#ov .mb')&&t.tagName==='INPUT'&&MB.length){ e.preventDefault(); const b=MB[MB.length-1]; if(b.fn()===true) closeModal(); } }
});
$('#q').addEventListener('input', e=>doSearch(e.target.value));
$('#q').addEventListener('focus', e=>doSearch(e.target.value));
$('#q').addEventListener('keydown', e=>{
  const bs=$$('#sres [data-sr]'); if(!bs.length) return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){ e.preventDefault(); SH=(SH+(e.key==='ArrowDown'?1:-1)+bs.length)%bs.length; bs.forEach((b,i)=>b.classList.toggle('hl',i===SH)); }
  if(e.key==='Enter'){ e.preventDefault(); runSR(SH); }
});

/* =========================================================
   ÉLES MÓD – NEMESIS Core Engine API bekötése
   Ha a /api/health elérhető, a rendszer valódi fiókkal, karakterrel és NFt főkönyvvel dolgozik.
   Fájlként (internet/szerver nélkül) megnyitva a korábbi demó mód fut.
   ========================================================= */
const LIVE = { on:false, token:null, me:null, chars:[], charLimit:2, char:null, summary:null, txNext:null, busy:false };
const ROLE_HU = {OWNER:'Tulajdonos',DEVELOPER:'Fejlesztő',SUPER_ADMIN:'Főadminisztrátor',ADMIN:'Adminisztrátor',MODERATOR:'Moderátor',SUPPORT:'Ügyfélszolgálat',WHITELIST_MANAGER:'Whitelist-felelős',PLAYER:'Állampolgár',APPLICANT:'Jelentkező'};
const LIC_HU = {SZEMELYI:'Személyi igazolvány',JOGOSITVANY_A:'A kategóriás jogosítvány',JOGOSITVANY_B:'B kategóriás jogosítvány',JOGOSITVANY_C:'C kategóriás jogosítvány',FEGYVER:'Fegyvertartási engedély',PILOTA:'Pilóta engedély',HAJO:'Hajóvezetői engedély',VALLALKOZOI:'Vállalkozói igazolvány',VADASZ:'Vadászengedély',HORGASZ:'Horgászengedély'};
const TYPE_HU = {TRANSFER:'Átutalás',CASH_DEPOSIT:'Készpénz befizetés',CASH_WITHDRAW:'Készpénzfelvétel',SAVINGS_DEPOSIT:'Lekötés',SAVINGS_WITHDRAW:'Megtakarítás feloldása',STARTER_GRANT:'Induló támogatás',INTEREST:'Kamatjóváírás',TAX:'Adó',GRANT:'Állami juttatás',CHARGE:'Terhelés',MINT:'Pénzkibocsátás',ADJUSTMENT:'Korrekció'};
const can = p => LIVE.me && (LIVE.me.permissions.includes('*') || LIVE.me.permissions.includes(p));
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : uid()+uid()+uid());

async function refreshToken(){
  try{ const r=await fetch('/api/auth/refresh',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:'{}'});
    if(!r.ok) return false; const j=await r.json(); LIVE.token=j.accessToken; return true; }catch(e){ return false; }
}
async function api(path, opt={}, retried){
  const r=await fetch('/api'+path,{method:opt.method||'GET',credentials:'same-origin',headers:{'content-type':'application/json',...(LIVE.token?{authorization:'Bearer '+LIVE.token}:{})},body:opt.body?JSON.stringify(opt.body):undefined});
  if(r.status===401 && !retried && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')){ if(await refreshToken()) return api(path,opt,true); }
  const j=await r.json().catch(()=>({}));
  if(!r.ok){ const e=new Error(j.message||'Hiba történt.'); e.code=j.code; e.status=r.status; throw e; }
  return j;
}

/* ---------- belépési / regisztrációs felület ---------- */
function authShell(inner){ $('#login').innerHTML=`<div class="lbox" style="max-height:94vh;overflow:auto"><img src="${IMG.logo}" alt="NEMESIS">${inner}</div>`; $('#login').style.backgroundImage=`url(${IMG.banner})`; $('#login').classList.add('open'); const f=$('#login input'); if(f) setTimeout(()=>{ if(!$('#login').contains(document.activeElement)) f.focus(); },60); }
function authMsg(msg,type){ return msg?`<div class="tag ${type==='ok'?'g':'r'}" style="height:auto;padding:8px 12px;border-radius:8px;margin-bottom:12px;white-space:normal;text-align:left;line-height:1.4">${esc(msg)}</div>`:''; }
function authView(view,msg,type,tok){
  const T=(t,s)=>`<div style="font-size:18px;font-weight:700;margin-bottom:4px">${t}</div><div class="hint" style="margin:0 0 14px">${s}</div>`;
  const link=(v,t)=>`<button type="button" class="hint" style="color:var(--gold2);margin:10px 6px 0" data-a="authGo" data-v="${v}">${t}</button>`;
  if(view==='login') authShell(T('Bejelentkezés','NEMESIS – állampolgári és gazdasági rendszer')+authMsg(msg,type)+`
    <label class="fl">E-mail vagy felhasználónév</label><input class="inp" id="lu" autocomplete="username">
    <label class="fl">Jelszó</label><input class="inp" id="lp" type="password" autocomplete="current-password" data-enter="liveLogin">
    <div class="err" id="lerr"></div><button class="btn gold lg blk" data-a="liveLogin">${I('right')}Belépés</button>
    <div>${link('register','Regisztráció')}${link('forgot','Elfelejtett jelszó')}${link('resend','Megerősítő levél újraküldése')}</div>`);
  if(view==='mfa') authShell(T('Kétlépcsős azonosítás','Írd be a hitelesítő alkalmazásod 6 jegyű kódját, vagy egy helyreállító kódot.')+authMsg(msg,type)+`
    <label class="fl">Kód</label><input class="inp" id="lmfa" inputmode="numeric" autocomplete="one-time-code" data-enter="liveMfa"><div class="err" id="lerr"></div>
    <button class="btn gold lg blk" data-a="liveMfa">${I('shieldc')}Megerősítés</button><div>${link('login','Vissza')}</div>`);
  if(view==='register') authShell(T('Regisztráció','Hozd létre a NEMESIS fiókodat (OOC fiók – a karaktered később készül).')+authMsg(msg,type)+`
    <label class="fl">E-mail-cím</label><input class="inp" id="re" type="email" autocomplete="email">
    <label class="fl">Felhasználónév</label><input class="inp" id="ru" autocomplete="username" placeholder="3–24 karakter">
    <label class="fl">Jelszó</label><input class="inp" id="rp" type="password" autocomplete="new-password" placeholder="min. 10 karakter, betű és szám">
    <label class="fl">Születési év</label><input class="inp" id="ry" inputmode="numeric" placeholder="pl. 1998">
    <label class="chk" style="margin-top:12px;text-align:left"><input type="checkbox" id="rr">Elfogadom a szerver szabályzatát és adatkezelési tájékoztatóját</label>
    <div class="err" id="lerr"></div><button class="btn gold lg blk" data-a="liveRegister">${I('user')}Fiók létrehozása</button><div>${link('login','Már van fiókom')}</div>`);
  if(view==='forgot'||view==='resend') authShell(T(view==='forgot'?'Elfelejtett jelszó':'Megerősítő levél','Add meg a fiókodhoz tartozó e-mail-címet.')+authMsg(msg,type)+`
    <label class="fl">E-mail-cím</label><input class="inp" id="fe" type="email" data-enter="liveForgot"><div class="err" id="lerr"></div>
    <button class="btn gold lg blk" data-a="liveForgot" data-v="${view}">${I('mail')}Küldés</button><div>${link('login','Vissza a belépéshez')}</div>`);
  if(view==='reset') authShell(T('Új jelszó beállítása','Legalább 10 karakter, betűvel és számmal.')+authMsg(msg,type)+`
    <label class="fl">Új jelszó</label><input class="inp" id="np" type="password" autocomplete="new-password"><label class="fl">Új jelszó újra</label><input class="inp" id="np2" type="password" data-enter="liveReset">
    <div class="err" id="lerr"></div><button class="btn gold lg blk" data-a="liveReset" data-t="${esc(tok||'')}">${I('lock')}Mentés</button>`);
}
const lerr = m => { const e=$('#lerr'); if(e) e.textContent=m; };
let mfaToken=null;
A.authGo = el => authView(el.dataset.v);
A.liveLogin = async () => { const l=$('#lu').value.trim(), p=$('#lp').value; if(!l||!p) return lerr('Add meg a belépési adataidat.');
  try{ const r=await api('/auth/login',{method:'POST',body:{login:l,password:p}}); if(r.mfaRequired){ mfaToken=r.mfaToken; return authView('mfa'); } LIVE.token=r.accessToken; await afterLogin(); }
  catch(e){ lerr(e.message); if(e.code==='EMAIL_NOT_VERIFIED') authView('resend','Előbb erősítsd meg az e-mail-címedet – küldhetünk új levelet.','bad'); } };
A.liveMfa = async () => { try{ const r=await api('/auth/login/mfa',{method:'POST',body:{mfaToken,code:$('#lmfa').value.trim()}}); LIVE.token=r.accessToken; await afterLogin(); }catch(e){ lerr(e.message); if(e.code==='MFA_EXPIRED') authView('login',e.message,'bad'); } };
A.liveRegister = async () => { const y=parseInt($('#ry').value,10);
  try{ const r=await api('/auth/register',{method:'POST',body:{email:$('#re').value.trim(),username:$('#ru').value.trim(),password:$('#rp').value,birthYear:y||0,acceptRules:$('#rr').checked}}); authView('login',r.message,'ok'); }catch(e){ lerr(e.message); } };
A.liveForgot = async el => { const v=el.dataset.v||'forgot'; try{ const r=await api(v==='forgot'?'/auth/forgot-password':'/auth/resend-verification',{method:'POST',body:{email:$('#fe').value.trim()}}); authView('login',r.message,'ok'); }catch(e){ lerr(e.message); } };
A.liveReset = async el => { if($('#np').value!==$('#np2').value) return lerr('A két jelszó nem egyezik.');
  try{ const r=await api('/auth/reset-password',{method:'POST',body:{token:el.dataset.t,password:$('#np').value}}); authView('login',r.message,'ok'); }catch(e){ lerr(e.message); } };

/* ---------- whitelist (jelentkezők) ---------- */
let EXAM=null;
async function wlView(msg,type){
  let wl=null; try{ wl=await api('/whitelist/me'); }catch(e){}
  const T=(t,s)=>`<div style="font-size:18px;font-weight:700;margin-bottom:4px">${t}</div><div class="hint" style="margin:0 0 14px">${s}</div>`;
  const out=`<div style="margin-top:14px"><button class="hint" style="color:var(--gold2)" data-a="liveLogout">Kijelentkezés</button></div>`;
  if(!wl || !wl.status || wl.status==='REJECTED') return authShell(T('Whitelist jelentkezés',`Üdv, ${esc(LIVE.me.username)}! A NEMESIS zárt közösség: a jelentkezés után szabályzati vizsga és interjú következik.`)+authMsg(msg||(wl?`Az előző jelentkezésedet elutasítottuk.${wl.review_note?' Indok: '+wl.review_note:''}`:''),type||'bad')+`
    <label class="fl">Szerepjátékos tapasztalatod</label><textarea class="ta" id="wa1" placeholder="Hol és mennyi ideje játszol RP-t? (min. 20 karakter)"></textarea>
    <label class="fl">Karakterkoncepció</label><textarea class="ta" id="wa2" placeholder="Ki lesz a karaktered, mi a háttere, mit szeretne elérni? (min. 50 karakter)"></textarea>
    <label class="fl">Miért szeretnél a NEMESIS-en játszani?</label><textarea class="ta" id="wa3" placeholder="min. 20 karakter"></textarea>
    <label class="fl">Discord név (nem kötelező)</label><input class="inp" id="wa4">
    <div class="err" id="lerr"></div><button class="btn gold lg blk" data-a="wlApply">${I('send')}Jelentkezés beküldése</button>${out}`);
  if(wl.status==='DRAFT') return authShell(T('Szabályzati vizsga',`A jelentkezésed rögzítve. Következik a vizsga: véletlenszerű kérdések, legalább 80% kell a továbbjutáshoz, 20 perc áll rendelkezésre.`)+authMsg(msg,type)+`
    <div class="err" id="lerr"></div><button class="btn gold lg blk" data-a="wlExam">${I('file')}Vizsga indítása</button>${out}`);
  const st={SUBMITTED:['Elbírálás alatt','A vizsgád sikeres ('+(wl.exam_score||0)+'%). Egy adminisztrátor hamarosan elbírálja a jelentkezésedet – e-mailben értesítünk.'],
    INTERVIEW:['Interjú',wl.interview&&wl.interview.scheduled_at?`Interjúd időpontja: ${new Date(wl.interview.scheduled_at).toLocaleString('hu-HU')}.`:'Továbbjutottál! Hamarosan időpontot kapsz a whitelist interjúra.'],
    APPROVED:['Felvéve','Gratulálunk! Jelentkezz be újra a karaktered létrehozásához.']}[wl.status]||['Folyamatban',''];
  authShell(T(st[0],st[1])+authMsg(msg,type)+(wl.status==='INTERVIEW'?await cxIvApplicant():'')+`<button class="btn lg blk" data-a="wlRefresh">${I('refresh')}Állapot frissítése</button>${out}`);
}
A.wlRefresh = async () => { LIVE.me=await api('/auth/me'); if(LIVE.me.role!=='APPLICANT') return afterLogin(); wlView(); };
A.wlApply = async () => { try{ await api('/whitelist/apply',{method:'POST',body:{rpExperience:$('#wa1').value.trim(),characterConcept:$('#wa2').value.trim(),motivation:$('#wa3').value.trim(),...($('#wa4').value.trim()?{discordTag:$('#wa4').value.trim()}:{})}}); wlView('Jelentkezés rögzítve!','ok'); }catch(e){ lerr(e.message); } };
A.wlExam = async () => { try{ EXAM=await api('/whitelist/exam/start',{method:'POST'}); }catch(e){ return lerr(e.message); }
  authShell(`<div style="font-size:18px;font-weight:700;margin-bottom:4px">Szabályzati vizsga</div><div class="hint" style="margin:0 0 14px">Határidő: ${new Date(EXAM.expiresAt).toLocaleTimeString('hu-HU')} · szükséges: ${EXAM.passPercent}%</div>
    <div style="text-align:left">${EXAM.questions.map((q,i)=>`<div class="panel" style="padding:12px 14px;margin-bottom:10px"><b style="font-size:13.5px">${i+1}. ${esc(q.question)}</b>${q.options.map((o,k)=>`<label class="chk" style="font-size:13px"><input type="radio" name="q${i}" value="${k}">${esc(o)}</label>`).join('')}</div>`).join('')}</div>
    <div class="err" id="lerr"></div><button class="btn gold lg blk" data-a="wlSubmit">${I('check')}Vizsga beadása</button>`); };
A.wlSubmit = async () => { const ans=EXAM.questions.map((q,i)=>{ const c=document.querySelector(`input[name=q${i}]:checked`); return c?+c.value:-1; });
  if(ans.includes(-1)) return lerr('Minden kérdésre válaszolj.');
  try{ const r=await api('/whitelist/exam/submit',{method:'POST',body:{attemptId:EXAM.attemptId,answers:ans}}); wlView(r.passed?`Sikeres vizsga: ${r.scorePercent}%!`:`Sajnos nem sikerült (${r.scorePercent}%). Próbáld újra – naponta 3 lehetőséged van.`, r.passed?'ok':'bad'); }catch(e){ lerr(e.message); } };

/* ---------- karakterválasztás / létrehozás ---------- */
function charView(mode,msg,type){
  const out=`<div style="margin-top:14px">${admTabs().length?`<button class="btn blk" style="margin-bottom:10px" data-a="liveAdminOnly">${I('shieldstar')}Adminisztráció karakter nélkül</button>`:''}<button class="hint" style="color:var(--gold2)" data-a="liveLogout">Kijelentkezés</button></div>`;
A.liveAdminOnly = () => { LIVE.char=null; Object.assign(S.player,{name:LIVE.me.username, role:ROLE_HU[LIVE.me.role]||LIVE.me.role, id:'—'}); $('#meName').textContent=S.player.name; const sm=document.querySelector('.me small'); if(sm) sm.textContent=S.player.role; $('#login').classList.remove('open'); render(); };
  if(mode==='select') return authShell(`<div style="font-size:18px;font-weight:700;margin-bottom:12px">Válassz karaktert</div>`+authMsg(msg,type)+
    LIVE.chars.map(c=>`<button class="conv" style="border:1px solid var(--line2);border-radius:10px;margin-bottom:8px" data-a="pickChar" data-id="${c.id}"><div class="pav" style="background-image:url(${IMG.portrait})"></div><div><b>${esc(c.fullName)}</b><small>${esc(c.id)} · ${esc(c.job)}</small></div></button>`).join('')+
    (LIVE.chars.length<LIVE.charLimit?`<button class="btn blk" data-a="charNew">${I('plus')}Új karakter (${LIVE.chars.length}/${LIVE.charLimit})</button>`:'')+out);
  authShell(`<div style="font-size:18px;font-weight:700;margin-bottom:4px">Új karakter</div><div class="hint" style="margin:0 0 14px">Az IC karaktered adatai. A név és a születési dátum később csak adminisztrátorral módosítható.</div>`+authMsg(msg,type)+`
    <div class="grid g2" style="gap:0 10px"><div><label class="fl">Vezetéknév</label><input class="inp" id="cl" placeholder="Kovács"></div><div><label class="fl">Keresztnév</label><input class="inp" id="cf" placeholder="Bence"></div></div>
    <div class="grid g2" style="gap:0 10px"><div><label class="fl">Születési dátum</label><input class="inp" id="cb" type="date"></div><div><label class="fl">Nem</label><select class="sel" id="cg"><option value="FERFI">Férfi</option><option value="NO">Nő</option><option value="EGYEB">Egyéb</option></select></div></div>
    <label class="fl">Lakcím</label><input class="inp" id="ca" placeholder="XIII. kerület, Szövetség utca 76.">
    <label class="fl">Végzettség</label><select class="sel" id="ce"><option>Alapfokú</option><option selected>Érettségi</option><option>Szakmunkás</option><option>Főiskola</option><option>Egyetem</option></select>
    <label class="fl">Háttértörténet (nem kötelező)</label><textarea class="ta" id="cs"></textarea>
    <div class="err" id="lerr"></div><button class="btn gold lg blk" data-a="charCreate">${I('check')}Karakter létrehozása</button>`+(LIVE.chars.length?`<div><button class="hint" style="color:var(--gold2);margin-top:10px" data-a="charList">Vissza</button></div>`:out));
}
A.charNew = () => charView('create'); A.charList = () => charView('select');
A.charCreate = async () => { try{ const c=await api('/characters',{method:'POST',body:{lastName:$('#cl').value.trim(),firstName:$('#cf').value.trim(),birthDate:$('#cb').value,gender:$('#cg').value,address:$('#ca').value.trim(),education:$('#ce').value,...($('#cs').value.trim()?{backstory:$('#cs').value.trim()}:{})}});
  LIVE.chars.push(c); await selectChar(c.id); toast(c.starterGrant?'Karakter létrehozva – az induló támogatás megérkezett a számládra.':'Karakter létrehozva.'); }catch(e){ lerr(e.message); } };
A.pickChar = el => selectChar(el.dataset.id);

async function afterLogin(){
  LIVE.me = await api('/auth/me');
  if(LIVE.me.role==='APPLICANT') return wlView();
  const cl=await api('/characters'); LIVE.chars=cl.items; LIVE.charLimit=cl.limit;
  if(!LIVE.chars.length) return charView('create');
  let pref=null; try{ pref=localStorage.getItem('nem_char_'+LIVE.me.id); }catch(e){}
  const pick=LIVE.chars.find(c=>c.id===pref);
  if(!pick && LIVE.chars.length>1) return charView('select');
  return selectChar((pick||LIVE.chars[0]).id);
}
async function selectChar(id){
  LIVE.char = await api('/characters/'+id);
  try{ localStorage.setItem('nem_char_'+LIVE.me.id, id); }catch(e){}
  l2reset(); Object.assign(L3,{biz:null,sel:null,cur:null,sub:{},jobs:null,apps:null,bank:null,tax:null,shopP:null}); S.convs=[]; S.notifs=[]; S.biz=[]; await loadEco();
  $('#login').classList.remove('open'); need3('biz');
  need('v','p','inv');
  if(!S.notifs.length) notify('Üdv a NEMESIS-en!', `${LIVE.char.fullName} · ${LIVE.char.id}`, 'ok','check','',true);
  render();
}
async function loadEco(){
  const cid=LIVE.char.id;
  const [sum, tx] = await Promise.all([api(`/economy/${cid}/summary`), api(`/economy/${cid}/transactions?limit=60`)]);
  LIVE.summary=sum; LIVE.txNext=tx.next; mapLive(tx.items);
}
function mapLive(items, append){
  const c=LIVE.char, b=Object.fromEntries(LIVE.summary.accounts.map(a=>[a.kind,a]));
  const age=Math.floor((Date.now()-new Date(c.birthDate).getTime())/(365.25*86400000));
  Object.assign(S.player,{ name:c.fullName, role:ROLE_HU[LIVE.me.role]||'Állampolgár', id:c.id, age, address:c.address, job:c.job, faction:'Civil', phone:c.phone,
    birth:new Date(c.birthDate).toLocaleDateString('hu-HU'), origin:c.nationality, bio:c.backstory||'—', personalId:c.personalId, education:c.education,
    playtime:Math.round((c.playtimeMinutes||0)/60), status:c.status, stats:Object.assign({health:100,armor:0,hunger:100,thirst:100,stamina:100},c.health||{}),
    licenses:(c.licenses||[]).map(l=>({n:LIC_HU[l.type]||l.type,ok:l.status==='VALID',exp:l.expires_at?new Date(l.expires_at).toLocaleDateString('hu-HU'):'Határozatlan'})), criminal:c.criminalRecord||[] });
  S.bank={cash:Number(b.CASH?.balance||0), account:Number(b.CHECKING?.balance||0), business:0, savings:Number(b.SAVINGS?.balance||0)};
  S.accNo={cash:b.CASH?.number, account:b.CHECKING?.number, savings:b.SAVINGS?.number};
  const mapped=items.map(t=>({id:t.id,t:t.reference?`${TYPE_HU[t.type]||t.type} – ${t.reference}`:(t.reason||TYPE_HU[t.type]),a:Number(t.amount),ic:t.type==='TRANSFER'&&Number(t.amount)>0?'bank':Number(t.amount)>=0?'in':'out',ts:new Date(t.createdAt).getTime(),acc:{CASH:'cash',CHECKING:'account',SAVINGS:'savings'}[t.account],from:Number(t.amount)>0?t.counterparty:null,to:Number(t.amount)<0?t.counterparty:null,bal:Number(t.balanceAfter)}));
  S.tx = append ? S.tx.concat(mapped) : mapped;
  // egyenleg-alakulás a tételek "egyenleg utána" értékéből visszafelé számolva
  let tot=S.bank.cash+S.bank.account+S.bank.savings; const h=[tot];
  for(const t of S.tx.slice(0,23)){ tot-=t.a; h.unshift(tot); }
  S.hist = h.length>1?h:[tot,tot];
  $('#meName').textContent=S.player.name; const sm=document.querySelector('.me small'); if(sm) sm.textContent=S.player.role;
}

/* ---------- valódi pénzügyi műveletek ---------- */
const DEMO_MONEY = new Set(['vFuel','vIns','pBills','pCollect','pawn','bizCollect','bizPay','bizUp','buyTruck','bizMove','payTax','payAllTax','payFine','req','buy','offer','train','freeze','sell','unlist','reset','give','drop','use','fire','hire','hireOne','pRent']);
function demoNotice(){ modal('Demó modul', `<p style="color:#d3d6dc;line-height:1.6">Ez a modul még <b>demó adatokkal</b> fut, és nem mozgat valódi NFt-t. A járművek, ingatlanok, tárgyak, vállalkozások, ügyintézés és piactér a <b>következő fejlesztési fázisokban</b> kapcsolódik a Core Engine főkönyvéhez.</p><p class="hint">Valódi pénzügyi műveletek: NFt Bank (átutalás, befizetés, kivét, megtakarítás).</p>`, [{t:'Rendben',cls:'gold',fn:()=>true}], {icon:'info'}); }

A.liveTransfer = (el, pre={}) => {
  const key=newKey(); let lookT;
  modal('Átutalás', `
    <div class="row">${I('cash')}Terhelendő: Bankszámla<b>${money(S.bank.account)}</b></div>
    <label class="fl">Címzett azonosító vagy számlaszám</label><input class="inp" name="to" placeholder="pl. NB-10001 vagy NFT-1003-…" value="${esc(pre.to||'')}">
    <div class="hint" id="toName">Az állampolgári azonosító a címzett karakterlapján látható.</div>
    <label class="fl">Összeg (NFt)</label><input class="inp" name="amt" inputmode="numeric" placeholder="0">${sug([10000,50000,100000,250000])}
    <label class="fl">Közlemény</label><input class="inp" name="note" maxlength="80" placeholder="Opcionális">
    ${LIVE.summary.transferTaxBps?`<div class="hint">Utalási illeték: ${(LIVE.summary.transferTaxBps/100).toLocaleString('hu-HU')}%</div>`:''}
    <div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Utalás indítása',cls:'gold',ic:'swap',fn:()=>{
    const f=mForm(), a=parseAmt(f.amt); if(a<1) return mErr('Adj meg érvényes összeget.');
    const btn=$('#ov [data-mb="1"]'); btn.disabled=true;
    api(`/economy/${LIVE.char.id}/transfer`,{method:'POST',body:{to:f.to.trim(),amount:String(a),reference:f.note||undefined,idempotencyKey:key}})
      .then(async r=>{ closeModal(); await loadEco(); notify('Sikeres átutalás', `${money(Number(r.amount))} → ${r.to}`,'ok','swap','bank',true); toast(`${money(Number(r.amount))} elutalva – ${r.to}`); render(); })
      .catch(e=>{ btn.disabled=false; mErr(e.message); });
    return false; }}], {icon:'swap', onOpen:m=>{ const i=$('[name=to]',m); i.addEventListener('input',()=>{ clearTimeout(lookT); const v=i.value.trim().toUpperCase();
      if(!/^NB-\d{4,8}$/.test(v)){ $('#toName').textContent=/^NFT-/.test(v)?'Számlaszámra utalás.':'Az állampolgári azonosító a címzett karakterlapján látható.'; return; }
      lookT=setTimeout(()=>api('/characters/lookup/'+v).then(r=>{ $('#toName').innerHTML=`<span class="pos">✓ ${esc(r.fullName)}</span>`; }).catch(e=>{ $('#toName').innerHTML=`<span class="neg">${esc(e.message)}</span>`; }),300); }); }});
};
function liveMove(title, op, from, to, label){
  const key=newKey();
  modal(title, `<div class="row">${I('wallet')}${ACC[from]}<b>${money(S.bank[from])}</b></div><div class="row">${I('cash')}${ACC[to]}<b>${money(S.bank[to])}</b></div>
   <label class="fl">Összeg (NFt)</label><input class="inp" name="amt" inputmode="numeric" placeholder="0">${sug([10000,50000,100000,S.bank[from]].filter((v,i,a)=>v>0&&a.indexOf(v)===i))}<div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:label,cls:'gold',fn:()=>{ const a=parseAmt(mForm().amt); if(a<=0) return mErr('Adj meg érvényes összeget.');
    const btn=$('#ov [data-mb="1"]'); btn.disabled=true;
    api(`/economy/${LIVE.char.id}/move`,{method:'POST',body:{op,amount:String(a),idempotencyKey:key}})
      .then(async()=>{ closeModal(); await loadEco(); toast(`${title}: ${money(a)}`); render(); }).catch(e=>{ btn.disabled=false; mErr(e.message); });
    return false; }}], {icon:'cash'});
}
A.liveMore = async () => { if(!LIVE.txNext) return; const r=await api(`/economy/${LIVE.char.id}/transactions?limit=60&before=${LIVE.txNext}`); LIVE.txNext=r.next; mapLive(r.items,true); render(); };
A.liveReload = async () => { await loadEco(); render(); toast('Adatok frissítve.','info'); };
A.liveLogout = async () => { try{ await api('/auth/logout',{method:'POST'}); }catch(e){} LIVE.token=null; LIVE.me=null; LIVE.char=null; S.notifs=[]; closeDD(); closeModal(); authView('login','Sikeresen kijelentkeztél.','ok'); };
A.liveLogoutAll = () => confirmBox('Kijelentkezés mindenhonnan','Minden eszközön (ezt is beleértve) megszűnik a bejelentkezésed.', ()=>{ api('/auth/logout-all',{method:'POST'}).finally(()=>{ LIVE.token=null; authView('login','Minden eszközről kijelentkeztél.','ok'); }); return true; }, 'red','Kijelentkezés');
A.liveSwitch = () => { closeDD(); api('/characters').then(cl=>{ LIVE.chars=cl.items; LIVE.charLimit=cl.limit; charView('select'); }); };
A.liveChpw = () => modal('Jelszó módosítása', `<label class="fl">Jelenlegi jelszó</label><input class="inp" type="password" name="o"><label class="fl">Új jelszó</label><input class="inp" type="password" name="n"><label class="fl">Új jelszó újra</label><input class="inp" type="password" name="n2"><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Mentés',cls:'gold',fn:()=>{ const f=mForm(); if(f.n!==f.n2) return mErr('A két jelszó nem egyezik.');
    api('/auth/password',{method:'POST',body:{current:f.o,password:f.n}}).then(r=>{ closeModal(); toast(r.message); }).catch(e=>mErr(e.message)); return false; }}],{icon:'lock'});
A.live2fa = async () => {
  if(LIVE.me.totp_enabled) return modal('Kétlépcsős azonosítás kikapcsolása', `<label class="fl">Jelszó</label><input class="inp" type="password" name="p"><label class="fl">Hitelesítő kód vagy helyreállító kód</label><input class="inp" name="c"><div class="err"></div>`,
    [{t:'Mégse',fn:()=>true},{t:'Kikapcsolás',cls:'red',fn:()=>{ const f=mForm(); api('/auth/2fa/disable',{method:'POST',body:{password:f.p,code:f.c.trim()}}).then(async()=>{ LIVE.me=await api('/auth/me'); closeModal(); render(); toast('Kétlépcsős azonosítás kikapcsolva.','info'); }).catch(e=>mErr(e.message)); return false; }}],{icon:'shield'});
  let s; try{ s=await api('/auth/2fa/setup',{method:'POST'}); }catch(e){ return toast(e.message,'bad'); }
  modal('Kétlépcsős azonosítás', `<p class="hint" style="margin:0 0 10px">Olvasd be a QR-kódot egy hitelesítő alkalmazással (Google Authenticator, Microsoft Authenticator, Authy), majd írd be a 6 jegyű kódot.</p>
    <img src="${s.qrDataUrl}" alt="QR-kód" style="width:200px;height:200px;display:block;margin:0 auto;border-radius:10px;background:#fff;padding:8px">
    <div class="hint" style="text-align:center;word-break:break-all">Kézi kulcs: <b>${esc(s.secret)}</b></div>
    <label class="fl">6 jegyű kód</label><input class="inp" name="c" inputmode="numeric"><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Bekapcsolás',cls:'gold',fn:()=>{ api('/auth/2fa/enable',{method:'POST',body:{code:mForm().c.trim()}}).then(async r=>{ LIVE.me=await api('/auth/me');
      modal('Helyreállító kódok', `<p style="color:#d3d6dc">Írd fel ezeket a kódokat biztonságos helyre! Mindegyik egyszer használható, ha nincs nálad a telefonod.</p><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;font-family:monospace;font-size:15px">${r.recoveryCodes.map(c=>`<div class="tag" style="justify-content:center;height:32px">${c}</div>`).join('')}</div>`,[{t:'Felírtam',cls:'gold',fn:()=>true}],{icon:'shieldc'}); render(); }).catch(e=>mErr(e.message)); return false; }}],{icon:'shieldc'});
};
A.liveSessions = async () => { const ss=await api('/auth/sessions');
  modal('Aktív munkamenetek', ss.map(s=>`<div class="setrow" style="padding:10px 0"><div><b>${esc((s.user_agent||'Ismeretlen eszköz').slice(0,60))}</b><small>${esc(s.ip||'')} · utoljára: ${new Date(s.last_used_at).toLocaleString('hu-HU')}${s.current?' · <b class="pos">ez az eszköz</b>':''}</small></div>${s.current?'':`<button class="btn sm red" data-a="liveRevoke" data-id="${s.id}">Kijelentkeztetés</button>`}</div>`).join('')||'<div class="empty">Nincs aktív munkamenet.</div>',[{t:'Bezárás',fn:()=>true}],{icon:'lock',wide:true}); };
A.liveRevoke = el => api('/auth/sessions/'+el.dataset.id,{method:'DELETE'}).then(()=>{ toast('Munkamenet megszüntetve.','info'); A.liveSessions(); });
A.liveEditChar = () => { const c=LIVE.char; modal('Karakteradatok módosítása', `<label class="fl">Lakcím</label><input class="inp" name="address" value="${esc(c.address)}"><label class="fl">Háttértörténet</label><textarea class="ta" name="backstory" style="min-height:160px">${esc(c.backstory||'')}</textarea><div class="hint">A név, a születési dátum és a nem csak adminisztrátorral módosítható.</div><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Mentés',cls:'gold',ic:'check',fn:()=>{ const f=mForm(); api('/characters/'+c.id,{method:'PATCH',body:{address:f.address.trim(),backstory:f.backstory}}).then(async()=>{ LIVE.char=await api('/characters/'+c.id); await loadEco(); closeModal(); render(); toast('Karakteradatok mentve.'); }).catch(e=>mErr(e.message)); return false; }}],{icon:'edit'}); };

/* ---------- élő oldalak ---------- */
const liveBadge = '<span class="tag o" style="margin-left:8px;vertical-align:middle">DEMÓ ADAT</span>';
const PAGES_LIVE = {};
PAGES_LIVE.karakter = () => {
  const p=S.player, st=p.stats, c=LIVE.char;
  const sb=(n,v,cl)=>`<div class="statbar"><div><b>${n}</b><span>${Math.round(v)}%</span></div><div class="bar ${cl}"><i style="width:${v}%"></i></div></div>`;
  return hero('Karakterem','Az IC karaktered hivatalos adatai a NEMESIS nyilvántartásából.',`<button class="btn gold" data-a="liveEditChar">${I('edit')}Adatok módosítása</button>`) + `
  <div class="grid gside"><div class="grid">
    <div class="panel prof"><div class="pic" style="background-image:url(${c.photoUrl?esc(c.photoUrl):IMG.portrait});width:240px"></div><div class="inf">
      <svg class="wm" viewBox="0 0 24 24" fill="currentColor">${P.nlogo}</svg>
      <h2>${esc(p.name)} <span class="vchk">${I('check')}</span></h2><div class="role">${esc(p.role)} · ${c.status==='ACTIVE'?'Aktív':esc(c.status)}</div>
      <dl class="kvs" style="max-width:520px"><dt>Állampolgári azonosító</dt><dd>${esc(c.id)}</dd><dt>Személyi azonosító</dt><dd>${esc(c.personalId)}</dd>
        <dt>Születési dátum</dt><dd>${esc(p.birth)} (${p.age} év)</dd><dt>Nem</dt><dd>${{FERFI:'Férfi',NO:'Nő',EGYEB:'Egyéb'}[c.gender]}</dd><dt>Állampolgárság</dt><dd>${esc(c.nationality)}</dd>
        <dt>Lakcím</dt><dd>${esc(c.address)}</dd><dt>Telefonszám</dt><dd>${esc(c.phone)}</dd><dt>Munkahely</dt><dd>${esc(c.job)}</dd><dt>Végzettség</dt><dd>${esc(c.education)}</dd></dl>
      <p style="margin-top:14px;color:#c9ccd3;font-size:13.5px;line-height:1.55;max-width:560px;white-space:pre-wrap">${esc(c.backstory||'Nincs megadott háttértörténet.')}</p></div></div>
    <div class="grid g3">
      <div class="panel stat"><small>${I('clock')}Játékidő</small><b>${p.playtime} óra</b><em>A játékszerver méri</em></div>
      <div class="panel stat"><small>${I('coins')}Pénzeszközök</small><b>${hideAmt(bankTotal())}</b><em>Készpénz + számlák</em></div>
      <div class="panel stat"><small>${I('cal')}Regisztrálva</small><b>${new Date(c.createdAt).toLocaleDateString('hu-HU')}</b><em>Karakter létrehozása</em></div>
    </div>
    <div class="panel"><div class="ph">${I('heart','gi')} Egészségi állapot</div><div class="pb">${sb('Egészség',st.health,'rd')}${sb('Páncél',st.armor,'bl')}${sb('Éhség',st.hunger,'')}${sb('Szomjúság',st.thirst,'bl')}${sb('Állóképesség',st.stamina,'gr')}<div class="hint">Az értékeket a játékszerver frissíti.</div></div></div>
  </div><div class="grid" style="align-content:start">
    <div class="panel"><div class="ph">${I('file','gi')} Okmányok és engedélyek</div><div class="pb">${p.licenses.length?p.licenses.map(l=>`<div class="lic"><span style="color:${l.ok?'var(--green)':'var(--dim)'}">${I(l.ok?'shieldc':'shield')}</span><div>${esc(l.n)}<div class="hint" style="margin:2px 0 0">Érvényes: ${esc(l.exp)}</div></div><span class="tag ${l.ok?'g':'r'}">${l.ok?'Érvényes':'Nem érvényes'}</span></div>`).join(''):'<div class="empty">Nincs okmány.</div>'}</div></div>
    <div class="panel"><div class="ph">${I('alert','gi')} Büntetett előélet</div><div class="pb">${p.criminal.length?p.criminal.map(r=>`<div class="lic"><span style="color:var(--red)">${I('flag')}</span><div>${esc(r.offense)}<div class="hint" style="margin:2px 0 0">${new Date(r.created_at).toLocaleDateString('hu-HU')}${r.sentence?' · '+esc(r.sentence):''}</div></div>${Number(r.fine_nft)?`<span class="tag r">${money(Number(r.fine_nft))}</span>`:''}</div>`).join(''):'<div class="empty" style="padding:18px">Büntetlen előéletű.</div>'}</div></div>
    ${LIVE.chars.length>1||LIVE.chars.length<LIVE.charLimit?`<div class="panel"><div class="pb" style="padding-top:16px"><button class="btn blk" data-a="liveSwitch">${I('users')}Karakterváltás / új karakter</button></div></div>`:''}
  </div></div>`;
};
PAGES_LIVE.bank = () => {
  const b=S.bank, sum=LIVE.summary;
  let tx=S.tx.filter(t=>UI.txF==='all'||(UI.txF==='in'?t.a>=0:t.a<0));
  if(UI.txQ) tx=tx.filter(t=>(t.t+' '+(t.from||'')+' '+(t.to||'')).toLowerCase().includes(UI.txQ.toLowerCase()));
  const tin=sum0(S.tx.filter(t=>t.a>0)), tout=-sum0(S.tx.filter(t=>t.a<0));
  return hero('NFt Bank','Valódi számlák a NEMESIS központi főkönyvében – kettős könyvelés, minden tétel visszakövethető.',`<button class="btn gold" data-a="transfer">${I('swap')}Átutalás</button><button class="btn" data-a="deposit">${I('plus')}Befizetés</button><button class="btn" data-a="withdraw">${I('minusc')}Kivét</button><button class="btn" data-a="liveReload">${I('refresh')}</button>`) + `
  <div class="grid g3">
    <div class="panel stat"><small>${I('wallet')}Készpénz</small><b>${hideAmt(b.cash)}</b><em>${esc(S.accNo.cash||'')}</em></div>
    <div class="panel stat"><small>${I('cash')}Bankszámla</small><b class="pos">${hideAmt(b.account)}</b><em>${esc(S.accNo.account||'')}</em></div>
    <div class="panel stat"><small>${I('trend')}Megtakarítás</small><b>${hideAmt(b.savings)}</b><em>${(sum.savingsRateBps/100).toLocaleString('hu-HU')}% éves kamat · ${esc(S.accNo.savings||'')}</em></div>
  </div>
  <div class="grid gside mt">
    <div class="panel"><div class="ph">${I('chart','gi')} Egyenleg alakulása <span class="sub" style="margin-left:auto;font-size:13px">Összesen: <b class="pos">${hideAmt(bankTotal())}</b></span></div><div class="pb">${bigChart()}
      <div class="grid g2" style="margin-top:10px"><div class="row">${I('right')}Bevételek (betöltött tételek)<b class="pos">${hideAmt(tin)}</b></div><div class="row">${I('left')}Kiadások (betöltött tételek)<b class="neg">${hideAmt(tout)}</b></div></div></div></div>
    <div class="panel"><div class="ph">${I('trend','gi')} Megtakarítás</div><div class="pb">
      <div class="row">Egyenleg<b class="pos">${hideAmt(b.savings)}</b></div><div class="row">Éves kamat<b>${(sum.savingsRateBps/100).toLocaleString('hu-HU')}%</b></div>
      <div class="row">Várható napi kamat<b>${money(Math.floor(b.savings*sum.savingsRateBps/10000/365))}</b></div><div class="hint">A kamatot naponta 00:05-kor írja jóvá a rendszer az Államkincstárból.</div>
      <div style="display:flex;gap:8px;margin-top:12px"><button class="btn gold" data-a="saveIn">${I('plus')}Lekötés</button><button class="btn" data-a="saveOut">${I('minusc')}Feloldás</button></div>
    </div></div>
  </div>
  <div class="panel mt"><div class="ph">${I('list','gi')} Tranzakciók
      <div style="margin-left:auto;display:flex;gap:8px;align-items:center;font-size:13px;font-weight:500"><input class="inp" style="height:32px;width:200px" placeholder="Keresés..." value="${esc(UI.txQ)}" data-a="txQ">
      <div class="tabs" style="margin:0">${[['all','Összes'],['in','Bevétel'],['out','Kiadás']].map(([k,n])=>`<button class="${UI.txF===k?'on':''}" data-a="txF" data-k="${k}">${n}</button>`).join('')}</div></div></div>
    <div style="overflow:auto"><table class="tbl"><thead><tr><th>Megnevezés</th><th>Számla</th><th>Partner</th><th>Időpont</th><th class="r">Összeg</th><th class="r">Egyenleg utána</th></tr></thead><tbody>
    ${tx.length?tx.map(t=>`<tr><td><div style="display:flex;align-items:center;gap:10px">${txIcon(t)}<b style="font-weight:600">${esc(t.t)}</b></div></td><td><span class="tag">${ACC[t.acc]||'—'}</span></td><td>${esc(t.from||t.to||'—')}</td><td class="nw">${rel(t.ts)}</td><td class="r nw ${t.a>=0?'pos':'neg'}" style="font-weight:700">${S.settings.hideBalance?'•••':sgn(t.a)}</td><td class="r nw">${S.settings.hideBalance?'•••':money(t.bal)}</td></tr>`).join(''):`<tr><td colspan="6" class="empty">Még nincs tranzakció.</td></tr>`}
    </tbody></table></div>${LIVE.txNext?`<div style="padding:12px;text-align:center"><button class="btn" data-a="liveMore">${I('chev')}Korábbi tételek</button></div>`:''}</div>`;
};
const sum0 = a => a.reduce((s,t)=>s+t.a,0);
PAGES_LIVE.beallitasok = () => {
  const st=S.settings, me=LIVE.me;
  const sw=(k,n,d)=>`<div class="setrow"><div><b>${n}</b><small>${d}</small></div><label class="sw"><input type="checkbox" data-a="set" data-k="${k}" ${st[k]?'checked':''}><span></span></label></div>`;
  return hero('Beállítások','Fiók, biztonság és megjelenés.') + `
  <div class="grid g2"><div class="grid" style="align-content:start">
    <div class="panel"><div class="ph">${I('user','gi')} OOC fiók</div><div class="pb">
      <dl class="kvs"><dt>Felhasználónév</dt><dd>${esc(me.username)}</dd><dt>E-mail</dt><dd>${esc(me.email)}</dd><dt>Szerepkör</dt><dd>${esc(ROLE_HU[me.role])}</dd><dt>Regisztrálva</dt><dd>${new Date(me.created_at).toLocaleDateString('hu-HU')}</dd><dt>Figyelmeztetőpontok</dt><dd>${me.warningPoints}</dd></dl>
      <div class="hint">Az OOC fiók és az IC karakter szigorúan külön kezelt: a karakter adatait a Karakterem oldalon módosíthatod.</div></div></div>
    <div class="panel"><div class="ph">${I('lock','gi')} Biztonság</div>
      <div class="setrow"><div><b>Kétlépcsős azonosítás</b><small>${me.totp_enabled?'Bekapcsolva – belépéskor hitelesítő kód szükséges.':'Kikapcsolva – erősen ajánlott bekapcsolni.'}</small></div><button class="btn sm ${me.totp_enabled?'red':'gold'}" data-a="live2fa">${me.totp_enabled?'Kikapcsolás':'Bekapcsolás'}</button></div>
      <div class="setrow"><div><b>Jelszó módosítása</b><small>A többi eszközön automatikusan kijelentkeztetünk.</small></div><button class="btn sm" data-a="liveChpw">Módosítás</button></div>
      <div class="setrow"><div><b>Aktív munkamenetek</b><small>Eszközök, ahol be vagy jelentkezve.</small></div><button class="btn sm" data-a="liveSessions">Megtekintés</button></div>
      <div class="setrow"><div><b>Kijelentkezés mindenhonnan</b><small>Minden eszközön megszűnik a bejelentkezés.</small></div><button class="btn sm red" data-a="liveLogoutAll">${I('logout')}Mindenhonnan</button></div>
      <div class="setrow"><div><b>Kijelentkezés</b><small>Csak ezen az eszközön.</small></div><button class="btn sm red" data-a="liveLogout">${I('logout')}Kijelentkezés</button></div>
    </div></div>
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="ph">${I('eye','gi')} Megjelenés (ezen az eszközön)</div>${sw('hideBalance','Egyenlegek elrejtése','Az összegek •••• formában jelennek meg.')}${sw('notif','Felugró értesítések','Események megjelenítése a képernyő sarkában.')}${sw('anim','Animációk','Áttűnések és mozgó elemek.')}</div>
      <div class="panel"><div class="ph">${I('users','gi')} Karakterek</div><div class="pb"><div class="row">${I('user')}Aktív karakter<b>${esc(LIVE.char.fullName)} (${esc(LIVE.char.id)})</b></div><div class="row">${I('layers')}Karakterkorlát<b>${LIVE.chars.length} / ${LIVE.charLimit}</b></div><button class="btn blk" style="margin-top:10px" data-a="liveSwitch">${I('users')}Karakterváltás / új karakter</button></div></div>
    </div></div>`;
};

/* ---------- adminisztrációs felület (jogosultság szerint) ---------- */
const ADM = { tab:'overview', q:'', wl:'SUBMITTED', data:{} };
async function admLoad(){
  const t=ADM.tab, d=ADM.data;
  try{
    if(t==='overview'){ d.ov=await api('/admin/overview'); if(can('economy.read_all')) d.eco=await api('/admin/economy/stats'); }
    if(t==='whitelist') d.wl=await api('/whitelist/applications?status='+ADM.wl);
    if(t==='users') d.users=await api('/admin/users?limit=100'+(ADM.q?'&q='+encodeURIComponent(ADM.q):''));
    if(t==='economy') d.eco=await api('/admin/economy/stats');
    if(t==='audit') d.audit=await api('/admin/audit?limit=150');
    if(t==='owner') d.owner=await api('/admin/owner/dashboard');
    if(t==='settings'){ const [a,b]=await Promise.all([api('/admin/settings'),api('/admin/settings/history')]); d.settings=a; d.setHist=b; }
    if(t==='suspicious') d.susp=await api('/admin/economy/suspicious');
    if(t==='mapedit'){ const [a,b]=await Promise.all([api('/map/locations'),api('/map/types')]); d.locs=a.items; d.types=b; }
    if(t==='eco3') await eco3Load(d);
    if(t==='allam') await allamLoad(d);
    if(t==='connect5') await cx5Load(d);
    if(t==='cxmod') await cxModLoad(d);
    if(t==='life') await lifeAdmLoad(d);
    if(t==='uw') await uwAdmLoad(d);
    if(t==='rend') await polAdmLoad(d);
    if(t==='munka') await wfAdmLoad(d);
    if(t==='autok') await auAdmLoad(d);
    if(t==='magyar') await huAdmLoad(d);
    if(t==='vilag') await worldAdmLoad(d);
  }catch(e){ toast(e.message,'bad'); }
  if(cur()==='admin') render();
}
const admTabs = () => [['owner','Irányítóközpont','economy.read_all'],['overview','Áttekintés','users.read'],['whitelist','Whitelist','whitelist.review'],['users','Felhasználók','users.read'],['economy','Gazdaság','economy.read_all'],['audit','Napló','audit.read'],['settings','Gazdasági szabályozás','settings.read'],['mapedit','Térképszerkesztő','map.edit'],['suspicious','Gyanús tranzakciók','economy.read_all'],['eco3','Élő gazdaság','economy.read_all'],['allam','Állam','state.manage'],['connect5','Connect','connect.manage'],['cxmod','Moderáció','connect.moderate'],['life','Életvitel (LIFE)','life.manage'],['uw','Alvilág','crime.manage'],['rend','Rendőrség','state.manage'],['munka','Munkaerő','economy.manage'],['autok','Autók','economy.manage'],['magyar','Magyarosítás','economy.manage'],['vilag','Világszerkesztő','world.edit']].filter(t=>can(t[2]));
PAGES_LIVE.admin = () => {
  const d=ADM.data, tabs=admTabs(); if(!tabs.find(t=>t[0]===ADM.tab)) ADM.tab=(tabs[0]||['overview'])[0];
  let body='<div class="panel empty">Betöltés…</div>';
  if(ADM.tab==='overview'&&d.ov){ const o=d.ov, e=d.eco;
    body=`<div class="grid g3">${[['users','Regisztrált fiókok',o.users],['file','Jelentkezők',o.applicants],['alert','Elbírálásra vár',o.pending_applications],['user','Aktív karakterek',o.active_characters],['shield','Aktív kitiltások',o.active_bans],['dot','Online munkamenetek (15 perc)',o.online_sessions]].map(([ic,n,v])=>`<div class="panel stat"><small>${I(ic==='dot'?'clock':ic)}${n}</small><b>${v}</b></div>`).join('')}</div>
      ${e?`<div class="grid g4 mt">${[['coins','Pénzkínálat',e.money_supply],['bank','Államkincstár',e.treasury],['wallet','Forgalomban',e.circulation],['chart','Adóbevétel',e.tax_revenue]].map(([ic,n,v])=>`<div class="panel stat"><small>${I(ic)}${n}</small><b>${money(Number(v))}</b></div>`).join('')}</div>`:''}`; }
  if(ADM.tab==='whitelist'&&d.wl){
    body=`<div class="tabs">${[['SUBMITTED','Elbírálásra vár'],['INTERVIEW','Interjú'],['APPROVED','Felvéve'],['REJECTED','Elutasítva']].map(([k,n])=>`<button class="${ADM.wl===k?'on':''}" data-a="admWl" data-k="${k}">${n}</button>`).join('')}</div>`+
      (d.wl.length?d.wl.map(a=>`<div class="panel" style="margin-bottom:12px"><div class="ph">${I('user','gi')} ${esc(a.username)} <span class="sub">· ${esc(a.email)} · ${a.birth_year?new Date().getFullYear()-a.birth_year+' éves':''} · vizsga: ${a.exam_score??'–'}%</span><span class="tag" style="margin-left:auto">${new Date(a.created_at).toLocaleDateString('hu-HU')}</span></div><div class="pb">
        <div class="sec-t">RP tapasztalat</div><p style="font-size:13.5px;color:#d3d6dc;white-space:pre-wrap">${esc(a.rp_experience)}</p>
        <div class="sec-t" style="margin-top:10px">Karakterkoncepció</div><p style="font-size:13.5px;color:#d3d6dc;white-space:pre-wrap">${esc(a.character_concept)}</p>
        <div class="sec-t" style="margin-top:10px">Motiváció</div><p style="font-size:13.5px;color:#d3d6dc;white-space:pre-wrap">${esc(a.motivation)}</p>
        ${a.discord_tag?`<div class="hint">Discord: ${esc(a.discord_tag)}</div>`:''}
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
          ${a.status==='SUBMITTED'?`<button class="btn sm gold" data-a="admDecide" data-id="${a.id}" data-k="INTERVIEW">${I('check')}Interjúra</button><button class="btn sm red" data-a="admDecide" data-id="${a.id}" data-k="REJECT">${I('x')}Elutasítás</button>`:''}
          ${a.status==='INTERVIEW'&&!a.open_interview_id?`<button class="btn sm gold" data-a="admSchedule" data-id="${a.id}">${I('cal')}Interjú időpont</button>`:''}
          ${a.open_interview_id?`<span class="tag b">${I('cal')}${new Date(a.open_interview_at).toLocaleString('hu-HU')}</span><button class="btn sm green" data-a="admResult" data-id="${a.open_interview_id}" data-k="PASSED">Sikeres</button><button class="btn sm red" data-a="admResult" data-id="${a.open_interview_id}" data-k="FAILED">Sikertelen</button><button class="btn sm" data-a="admResult" data-id="${a.open_interview_id}" data-k="NO_SHOW">Nem jelent meg</button>`:''}
        </div></div></div>`).join(''):'<div class="panel empty">Nincs jelentkezés ebben az állapotban.</div>'); }
  if(ADM.tab==='users'&&d.users){
    body=`<div style="display:flex;gap:8px;margin-bottom:12px"><input class="inp" style="max-width:320px" id="admQ" placeholder="Keresés név vagy e-mail alapján" value="${esc(ADM.q)}" data-enter="admSearch"><button class="btn" data-a="admSearch">${I('search')}Keresés</button></div>
      <div class="panel" style="overflow:auto"><table class="tbl"><thead><tr><th>Felhasználó</th><th>E-mail</th><th>Szerepkör</th><th>2FA</th><th>Utolsó belépés</th><th></th></tr></thead><tbody>
      ${d.users.map(u=>`<tr><td><b>${esc(u.username)}</b></td><td>${esc(u.email)}</td><td><span class="tag ${u.role==='APPLICANT'?'o':u.role==='PLAYER'?'':'y'}">${ROLE_HU[u.role]}</span></td><td>${u.totp_enabled?'<span class="tag g">Be</span>':'<span class="tag">Ki</span>'}</td><td class="nw">${u.last_login_at?new Date(u.last_login_at).toLocaleString('hu-HU'):'—'}</td><td class="r"><button class="btn sm" data-a="admUser" data-id="${u.id}">Kezelés</button>${can('players.dossier')?`<button class="btn sm" data-a="admDossier" data-id="${u.id}">${I('file')}Adatlap</button>`:''}</td></tr>`).join('')}</tbody></table></div>`; }
  if(ADM.tab==='economy'&&d.eco){ const e=d.eco;
    body=`<div class="grid g4">${[['coins','Pénzkínálat (kibocsátott)',e.money_supply],['bank','Államkincstár',e.treasury],['wallet','Forgalomban (játékosok)',e.circulation],['chart','Adóbevétel',e.tax_revenue]].map(([ic,n,v])=>`<div class="panel stat"><small>${I(ic)}${n}</small><b>${money(Number(v))}</b></div>`).join('')}</div>
      <div class="grid g3 mt">${[['swap','Tranzakciók (24 óra)',e.tx_24h,''],['trend','Átutalási forgalom (24 óra)',e.volume_24h,'NFt'],['users','Aktív karakterek',e.active_characters,'']].map(([ic,n,v,u])=>`<div class="panel stat"><small>${I(ic)}${n}</small><b>${u?money(Number(v)):v}</b></div>`).join('')}</div>
      <div class="panel mt"><div class="ph">${I('chart','gi')} Pénzkínálat alakulása (napi pillanatképek)${e.moneySupplyGrowthPercent!=null?`<span class="sub" style="margin-left:auto">változás: ${e.moneySupplyGrowthPercent}%</span>`:''}</div><div class="pb">${e.snapshots.length?`<div class="cbars">${e.snapshots.slice(-14).map(s=>{ const mx=Math.max(...e.snapshots.slice(-14).map(x=>Number(x.money_supply)))||1; return `<div><i style="height:${Number(s.money_supply)/mx*100}%"></i><small>${String(s.day).slice(5,10)}</small></div>`; }).join('')}</div>`:'<div class="empty">Még nincs napi pillanatkép (minden nap 23:55-kor készül).</div>'}</div></div>
      <div class="panel mt"><div class="ph">${I('shieldc','gi')} Műveletek</div><div class="pb" style="display:flex;gap:8px;flex-wrap:wrap">
        ${can('economy.verify')?`<button class="btn" data-a="admVerify">${I('shieldc')}Főkönyv-ellenőrzés</button>`:''}
        ${can('economy.grant')?`<button class="btn" data-a="admGrant" data-k="grant">${I('plus')}Juttatás karakternek</button>`:''}
        ${can('economy.charge')?`<button class="btn" data-a="admGrant" data-k="charge">${I('minusc')}Terhelés (bírság, adó)</button>`:''}
        ${can('economy.mint')?`<button class="btn gold" data-a="admMint">${I('coins')}Pénzkibocsátás</button>`:''}</div></div>`; }
  if(ADM.tab==='audit'&&d.audit){
    body=`<div class="panel" style="overflow:auto"><table class="tbl"><thead><tr><th>Időpont</th><th>Művelet</th><th>Cél</th><th>IP</th></tr></thead><tbody>${d.audit.map(a=>`<tr><td class="nw">${new Date(a.created_at).toLocaleString('hu-HU')}</td><td><b>${esc(a.action)}</b></td><td>${esc(a.target_type||'')} ${esc((a.target_id||'').slice(0,40))}</td><td>${esc(a.ip||'')}</td></tr>`).join('')}</tbody></table></div>`; }
  if(ADM.tab==='owner') body=ownerBody(d);
  if(ADM.tab==='settings') body=settingsBody(d);
  if(ADM.tab==='suspicious') body=suspBody(d);
  if(ADM.tab==='mapedit') body=mapEditBody(d);
  if(ADM.tab==='eco3') body=eco3Body(d);
  if(ADM.tab==='allam') body=allamBody(d);
  if(ADM.tab==='life') body=lifeAdmBody(d);
  if(ADM.tab==='uw') body=uwAdmBody(d);
  if(ADM.tab==='rend') body=polAdmBody(d);
  if(ADM.tab==='munka') body=wfAdmBody(d);
  if(ADM.tab==='autok') body=auAdmBody(d);
  if(ADM.tab==='magyar') body=huAdmBody(d);
  if(ADM.tab==='vilag') body=worldAdmBody(d);
  if(ADM.tab==='connect5') body=cx5Body(d);
  if(ADM.tab==='cxmod') body=cxModBody(d);
  return hero('Adminisztráció',`${ROLE_HU[LIVE.me.role]} – jogosultságaid szerinti kezelőfelület.`,`<button class="btn" data-a="admReload">${I('refresh')}Frissítés</button>`)+
    `<div class="tabs">${tabs.map(([k,n])=>`<button class="${ADM.tab===k?'on':''}" data-a="admTab" data-k="${k}">${n}</button>`).join('')}</div>`+body;
};
A.admTab = el => { ADM.tab=el.dataset.k; render(); admLoad(); };
A.admReload = () => admLoad();
A.admWl = el => { ADM.wl=el.dataset.k; ADM.data.wl=null; render(); admLoad(); };
A.admSearch = () => { ADM.q=($('#admQ')||{}).value||''; admLoad(); };
A.admDecide = el => { const rej=el.dataset.k==='REJECT';
  modal(rej?'Jelentkezés elutasítása':'Továbbengedés interjúra', `<label class="fl">${rej?'Indoklás (a jelentkező megkapja)':'Megjegyzés (nem kötelező)'}</label><textarea class="ta" name="note"></textarea><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:rej?'Elutasítás':'Interjúra',cls:rej?'red':'gold',fn:()=>{ api(`/whitelist/applications/${el.dataset.id}/decide`,{method:'POST',body:{decision:el.dataset.k,note:mForm().note||undefined}}).then(()=>{ closeModal(); toast('Döntés rögzítve, a jelentkezőt e-mailben értesítettük.'); admLoad(); }).catch(e=>mErr(e.message)); return false; }}],{icon:'file'}); };
A.admSchedule = el => modal('Interjú időpont', `<label class="fl">Időpont</label><input class="inp" type="datetime-local" name="at"><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Rögzítés',cls:'gold',fn:()=>{ const v=mForm().at; if(!v) return mErr('Adj meg időpontot.'); api(`/whitelist/applications/${el.dataset.id}/interview`,{method:'POST',body:{scheduledAt:new Date(v).toISOString()}}).then(()=>{ closeModal(); toast('Interjú rögzítve, a jelentkezőt értesítettük.'); admLoad(); }).catch(e=>mErr(e.message)); return false; }}],{icon:'cal'});
A.admResult = el => modal('Interjú eredménye', `<p style="color:#d3d6dc">Eredmény: <b>${{PASSED:'Sikeres – a jelentkező PLAYER szerepkört kap',FAILED:'Sikertelen – elutasítás',NO_SHOW:'Nem jelent meg – új időpont szükséges'}[el.dataset.k]}</b></p><label class="fl">Jegyzet</label><textarea class="ta" name="notes"></textarea><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Rögzítés',cls:el.dataset.k==='FAILED'?'red':'gold',fn:()=>{ api(`/whitelist/interviews/${el.dataset.id}/result`,{method:'POST',body:{result:el.dataset.k,notes:mForm().notes||undefined}}).then(()=>{ closeModal(); toast('Eredmény rögzítve.'); admLoad(); }).catch(e=>mErr(e.message)); return false; }}],{icon:'check'});
A.admUser = async el => { let u; try{ u=await api('/admin/users/'+el.dataset.id); }catch(e){ return toast(e.message,'bad'); }
  const roles=Object.keys(ROLE_HU).filter(r=>r!=='OWNER');
  modal(u.username, `<dl class="kvs"><dt>E-mail</dt><dd>${esc(u.email)}</dd><dt>Szerepkör</dt><dd>${ROLE_HU[u.role]}</dd><dt>Regisztrált</dt><dd>${new Date(u.created_at).toLocaleDateString('hu-HU')}</dd><dt>Karakterek</dt><dd>${u.characters.map(c=>`${esc(c.last_name)} ${esc(c.first_name)} (${c.public_id})`).join(', ')||'—'}</dd></dl>
    <div class="sec-t" style="margin-top:14px">Figyelmeztetések</div>${u.warnings.length?u.warnings.map(w=>`<div class="hint" style="margin:4px 0">${new Date(w.created_at).toLocaleDateString('hu-HU')} · ${w.points} pont · ${esc(w.reason)}</div>`).join(''):'<div class="hint">Nincs.</div>'}
    <div class="sec-t" style="margin-top:14px">Kitiltások</div>${u.bans.length?u.bans.map(b=>`<div class="hint" style="margin:4px 0;display:flex;gap:8px;align-items:center">${new Date(b.created_at).toLocaleDateString('hu-HU')} · ${b.expires_at?'eddig: '+new Date(b.expires_at).toLocaleString('hu-HU'):'végleges'} · ${esc(b.reason)} ${b.lifted_at?'<span class="tag g">feloldva</span>':can('users.ban')?`<button class="btn sm" data-a="admLift" data-id="${b.id}">Feloldás</button>`:''}</div>`).join(''):'<div class="hint">Nincs.</div>'}
    ${can('users.role')?`<label class="fl" style="margin-top:14px">Szerepkör módosítása</label><div style="display:flex;gap:8px"><select class="sel" name="role">${roles.map(r=>`<option value="${r}" ${r===u.role?'selected':''}>${ROLE_HU[r]}</option>`).join('')}</select><button class="btn" data-a="admRole" data-id="${u.id}">Mentés</button></div>`:''}
    <label class="fl" style="margin-top:14px">Indoklás (figyelmeztetéshez, kitiltáshoz, szerepkörhöz)</label><input class="inp" name="reason">
    <label class="fl">Kitiltás lejárata (üresen: végleges)</label><input class="inp" type="datetime-local" name="until"><div class="err"></div>`,
  [{t:'Bezárás',fn:()=>true},...(can('users.warn')?[{t:'Figyelmeztetés',fn:()=>{ const f=mForm(); api(`/admin/users/${u.id}/warn`,{method:'POST',body:{reason:f.reason,points:1}}).then(()=>{ closeModal(); toast('Figyelmeztetés rögzítve.'); }).catch(e=>mErr(e.message)); return false; }}]:[]),
   ...(can('users.ban')?[{t:'Kitiltás',cls:'red',fn:()=>{ const f=mForm(); api(`/admin/users/${u.id}/ban`,{method:'POST',body:{reason:f.reason,...(f.until?{expiresAt:new Date(f.until).toISOString()}:{})}}).then(()=>{ closeModal(); toast('Kitiltva, minden munkamenete megszűnt.','info'); admLoad(); }).catch(e=>mErr(e.message)); return false; }}]:[])],{icon:'user',wide:true}); };
A.admRole = el => { const f=mForm(); api(`/admin/users/${el.dataset.id}/role`,{method:'POST',body:{role:f.role,reason:f.reason||'Szerepkör módosítása'}}).then(()=>{ closeModal(); toast('Szerepkör módosítva.'); admLoad(); }).catch(e=>mErr(e.message)); };
A.admLift = el => api(`/admin/bans/${el.dataset.id}/lift`,{method:'POST'}).then(()=>{ closeModal(); toast('Kitiltás feloldva.'); admLoad(); }).catch(e=>toast(e.message,'bad'));
A.admVerify = async () => { try{ const v=await api('/admin/economy/verify');
  modal('Főkönyv-ellenőrzés', `<div class="row">${I(v.ok?'shieldc':'alert')}Eredmény<b class="${v.ok?'pos':'neg'}">${v.ok?'HIBÁTLAN':'ELTÉRÉS!'}</b></div><div class="row">Ellenőrzött tételek<b>${v.entriesChecked}</b></div><div class="row">Összesített egyenleg (0 kell)<b>${v.totalBalance}</b></div><div class="row">Egyenleg-eltérések<b>${v.balanceMismatches.length}</b></div><div class="row">Kiegyensúlyozatlan tételek<b>${v.unbalancedEntries.length}</b></div><div class="row">Megszakadt hash-lánc<b>${v.brokenHashChain.length}</b></div>`,[{t:'Rendben',cls:'gold',fn:()=>true}],{icon:'shieldc'}); }catch(e){ toast(e.message,'bad'); } };
A.admMint = () => { const key=newKey(); modal('Pénzkibocsátás (Központi Bank → Államkincstár)', `<p class="hint" style="margin:0 0 10px">Új NFt kerül forgalomba az Államkincstárba. A művelet naplózott és visszavonhatatlan – csak indokolt esetben használd.</p><label class="fl">Összeg (NFt)</label><input class="inp" name="amt" inputmode="numeric"><label class="fl">Jogcím</label><input class="inp" name="reason" placeholder="pl. Induló pénzkínálat a szerver indulásához"><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Kibocsátás',cls:'gold',fn:()=>{ const f=mForm(), a=parseAmt(f.amt); if(a<1) return mErr('Adj meg összeget.'); api('/admin/economy/mint',{method:'POST',body:{amount:String(a),reason:f.reason,idempotencyKey:key}}).then(()=>{ closeModal(); toast(`${money(a)} kibocsátva az Államkincstárba.`); admLoad(); }).catch(e=>mErr(e.message)); return false; }}],{icon:'coins'}); };
A.admGrant = el => { const g=el.dataset.k==='grant', key=newKey(); modal(g?'Juttatás karakternek (Államkincstárból)':'Terhelés (az Államkincstár javára)', `<label class="fl">Karakter azonosító</label><input class="inp" name="cid" placeholder="NB-10001"><label class="fl">Összeg (NFt)</label><input class="inp" name="amt" inputmode="numeric"><label class="fl">Jogcím</label><input class="inp" name="reason" placeholder="${g?'pl. Eseménynyeremény':'pl. Gyorshajtási bírság'}"><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:g?'Juttatás':'Terhelés',cls:g?'gold':'red',fn:()=>{ const f=mForm(), a=parseAmt(f.amt); if(a<1) return mErr('Adj meg összeget.'); api('/admin/economy/'+(g?'grant':'charge'),{method:'POST',body:{characterId:f.cid.trim(),amount:String(a),reason:f.reason,idempotencyKey:key}}).then(()=>{ closeModal(); toast('Könyvelve.'); admLoad(); }).catch(e=>mErr(e.message)); return false; }}],{icon:g?'plus':'minusc'}); };

async function liveBoot(){
  try{ const h=await fetch('/api/health',{cache:'no-store'}); if(h.ok){ const j=await h.json(); LIVE.on = j.db==='ok'; } }catch(e){}
  if(!LIVE.on){ render(); if(!S.logged) showLogin(); setInterval(tick,3000); return; }
  document.body.classList.add('live');
  // éles módban a felület saját, friss állapottal indul (a demó modulok adatai csak bemutató jellegűek)
  let ui=null; try{ ui=JSON.parse(localStorage.getItem('nemesis_live_ui')||'null'); }catch(e){}
  S=DEF(); S.t0=START; S.notifs=[]; S.tx=[]; S.hist=[0,0]; S.logged=true; if(ui&&ui.settings) Object.assign(S.settings,ui.settings);
  const linkTokens = async () => {
    const hv=location.hash.match(/verify=([\w-]+)/), hr=location.hash.match(/reset=([\w-]+)/);
    if(!hv&&!hr) return false;
    history.replaceState(null,'',location.pathname+'#fooldal');
    if(hv){ try{ const r=await api('/auth/verify-email',{method:'POST',body:{token:hv[1]}}); authView('login',r.message,'ok'); }catch(e){ authView('login',e.message,'bad'); } }
    else authView('reset',null,null,hr[1]);
    return true;
  };
  window.addEventListener('hashchange', linkTokens);
  render();
  if(await linkTokens()) return;
  // a hozzáférési token lejárta előtt csendes frissítés
  setInterval(()=>{ if(LIVE.token) refreshToken(); }, 10*60*1000);
  if(await refreshToken()){ try{ return await afterLogin(); }catch(e){} }
  authView('login');
}

A.liveDeposit = () => liveMove('Pénz befizetés','CASH_DEPOSIT','cash','account','Befizetés');
A.liveWithdraw = () => liveMove('Pénz kivét','CASH_WITHDRAW','account','cash','Kivét');
A.liveSaveIn = () => liveMove('Megtakarítás lekötése','SAVINGS_DEPOSIT','account','savings','Lekötés');
A.liveSaveOut = () => liveMove('Megtakarítás feloldása','SAVINGS_WITHDRAW','savings','account','Feloldás');

/* =====================================================================
   CORE ENGINE 2.0 – tulajdonrendszer élő módban
   Járműveim, Ingatlanaim, Tárgyaim, Piactér, Budapest térkép (adatbázisból),
   Owner Control Center (irányítóközpont, gazdasági szabályozás, térképszerkesztő, adatlap).
   ===================================================================== */
const L2 = { v:null, p:null, leases:null, inv:null, mk:null, mkMy:null, map:null, cat:null, icat:null, ld:{},
  mkTab:'ALL', mkQ:'', mkSort:'new', invSel:null, invC:null, mapSel:null, mapF:{own:1,sale:1,priv:1,bank:1,pub:1,svc:1,work:1,adm:1} };
const cidQ = () => 'characterId='+encodeURIComponent(LIVE.char.id);
const fd = d => d ? new Date(d).toLocaleDateString('hu-HU') : '—';
const N = v => Number(v||0);
const L2LOAD = {
  v: async()=>{ L2.v=(await api('/vehicles?'+cidQ())).items; },
  p: async()=>{ const [a,b]=await Promise.all([api('/properties?'+cidQ()), api('/properties/leases?'+cidQ())]); L2.p=a.items; L2.leases=b.items; },
  inv: async()=>{ L2.inv=await api('/inventory?'+cidQ()); },
  mk: async()=>{ const q=new URLSearchParams({characterId:LIVE.char.id, sort:L2.mkSort}); if(['VEHICLE','PROPERTY','RENTAL','ITEM'].includes(L2.mkTab)) q.set('type',L2.mkTab); if(L2.mkQ) q.set('q',L2.mkQ);
    const [a,b]=await Promise.all([api('/market/listings?'+q), api('/market/my?'+cidQ())]); L2.mk=a.items; L2.mkMy=b; },
  map: async()=>{ L2.map=(await api('/map/locations?'+cidQ())).items; },
  cat: async()=>{ const [a,b]=await Promise.all([api('/vehicles/catalog'), api('/inventory/catalog?shop=1')]); L2.cat=a; L2.icat=b.items; },
};
function need(...ks){
  const miss=ks.filter(k=>L2[k]==null); const tag=miss.join();
  if(miss.length && !L2.ld[tag]){ L2.ld[tag]=1; Promise.all(miss.map(k=>L2LOAD[k]())).catch(e=>toast(e.message,'bad')).finally(()=>{ delete L2.ld[tag]; syncAssets(); render(); }); }
  return !miss.length;
}
async function reload(...ks){ try{ await Promise.all(ks.map(k=>L2LOAD[k]())); await loadEco(); }catch(e){ toast(e.message,'bad'); } syncAssets(); render(); if(ks.includes('map')||ks.includes('p')) sendPins(); }
function l2reset(){ Object.assign(L2,{v:null,p:null,leases:null,inv:null,mk:null,mkMy:null,map:null,invSel:null,invC:null,mapSel:null}); }
/** A Főpult vagyonkártyái és darabszámai a valódi adatokból */
function syncAssets(){
  if(!LIVE.on||!LIVE.char) return;
  if(L2.v) S.vehicles=L2.v.map(v=>({id:v.id,name:v.model.name,value:N(v.marketValue)}));
  if(L2.p) S.props=L2.p.filter(p=>p.ownership==='MINE').map(p=>({id:p.id,name:p.name,value:N(p.value)}));
  if(L2.inv) S.items=L2.inv.items.map(i=>({id:i.id,name:i.name,qty:i.quantity,price:N(i.unitPrice),w:0}));
  S.biz=[]; if(typeof syncBiz==='function') syncBiz();
}
const loading = t => `<div class="panel empty">${t||'Betöltés…'}</div>`;
const errOf = e => e && e.message || 'Hiba történt.';
function charLookup(inputSel, outSel){ let t; const i=$(inputSel), o=$(outSel); if(!i||!o) return;
  i.addEventListener('input',()=>{ clearTimeout(t); const v=i.value.trim().toUpperCase(); o.textContent=''; if(!/^NB-\d{4,8}$/.test(v)) return;
    t=setTimeout(()=>api('/characters/lookup/'+v).then(r=>{ o.innerHTML=`<span class="pos">${I('check')} ${esc(r.fullName)}</span>`; }).catch(()=>{ o.innerHTML='<span class="neg">Nincs ilyen állampolgár.</span>'; }),300); }); }

/* ---------------- JÁRMŰVEIM ---------------- */
PAGES_LIVE.jarmuvek = () => {
  const act=`<button class="btn gold" data-a="lDealer">${I('cart')}Autókereskedés</button><a class="btn" href="#piacter" data-a="lMkTab" data-k="VEHICLE">${I('tag')}Használtautó-piac</a>`;
  if(!need('v')) return hero('Járműveim','Betöltés…',act)+loading();
  const tot=sum(L2.v,v=>N(v.marketValue));
  return hero('Járműveim',`${L2.v.length} jármű · becsült piaci érték ${hideAmt(tot)}`,act) + `
  <div class="grid g3">${L2.v.map(v=>`
    <div class="panel ecard" data-veh="${v.id}">
      <div class="eim" style="background-image:url(${IMG.car})"><span class="tag ${v.insured?'g':'r'}">${I('shield')}${v.insured?'Biztosítva: '+fd(v.insuredUntil)+'-ig':'Nincs érvényes biztosítás'}</span></div>
      <div class="ebd">
        <h3>${esc(v.model.name)} <span style="color:var(--muted);font-weight:500">· ${esc(v.model.class.toLowerCase())}</span></h3>
        <div class="meta">Rendszám: <b style="color:#fff">${esc(v.plate)}</b> · ${esc(v.color)}</div>
        <div class="price">${hideAmt(N(v.marketValue))}</div>
        <dl class="kvs" style="margin-top:0">
          <dt>Alvázszám</dt><dd style="font-family:ui-monospace,monospace;font-size:12px">${esc(v.vin)}</dd>
          <dt>Forgalmi engedély</dt><dd>${esc(v.registrationNo)}</dd>
          <dt>Állapot</dt><dd><div class="bar ${v.conditionPct<40?'rd':'gr'}" style="width:100px;display:inline-block;vertical-align:middle;margin-right:8px"><i style="width:${v.conditionPct}%"></i></div>${v.conditionPct}%</dd>
          <dt>Futásteljesítmény</dt><dd>${fmt(N(v.mileageKm))} km</dd>
          <dt>Helyszín</dt><dd>${v.garage?esc(v.garage.name):'Utcán parkol'}</dd>
          <dt>Vételár</dt><dd>${money(N(v.purchasePrice))}</dd>
        </dl>
        <div class="acts">
          ${v.listingId?`<span class="tag y" style="width:100%;justify-content:center">${I('tag')}Meghirdetve a piactéren (${v.listingId})</span>`:''}
          <button class="btn sm ${v.insured?'':'gold'}" data-a="lIns" data-id="${v.id}">${I('shieldc')}Biztosítás</button>
          <button class="btn sm" data-a="lPark" data-id="${v.id}">${I('home')}Garázs</button>
          <button class="btn sm" data-a="lVHist" data-id="${v.id}">${I('list')}Előzmények</button>
          ${v.listingId?`<button class="btn sm red" data-a="lUnlist" data-id="${v.listingId}">${I('x')}Hirdetés visszavonása</button>`:`
          <button class="btn sm" data-a="lGift" data-id="${v.id}">${I('gift')}Átírás</button>
          <button class="btn sm red" data-a="lSell" data-t="VEHICLE" data-id="${v.id}" data-n="${esc(v.model.name+' – '+v.plate)}" data-p="${v.marketValue}">${I('tag')}Eladás</button>`}
        </div>
      </div>
    </div>`).join('') || `<div class="panel empty" style="grid-column:1/-1">Még nincs járműved. Válassz az <a href="#" data-a="lDealer" style="color:var(--gold2)">autókereskedés</a> kínálatából vagy nézz körül a piactéren!</div>`}</div>`;
};
A.lDealer = async () => {
  if(!L2.cat){ try{ await L2LOAD.cat(); }catch(e){ return toast(errOf(e),'bad'); } }
  const c=L2.cat;
  modal('Autókereskedés – új járművek', `<p class="hint" style="margin:0 0 12px">A vételárat a szerver a hivatalos katalógusból számolja, a bankszámládat terheli. Az új járműhöz egyedi rendszám, alvázszám és forgalmi engedély jár.</p>
    <div class="row">${I('cash')}Bankszámla egyenleg<b>${money(S.bank.account)}</b></div>
    <label class="fl">Szín</label><select class="sel" name="color">${c.colors.map(x=>`<option>${x}</option>`).join('')}</select>
    <div style="display:grid;gap:8px;margin-top:12px">${c.items.map(m=>`<div class="row" style="padding:10px 12px;border:1px solid var(--line2);border-radius:9px">
      ${I('car')}<div style="flex:1"><b>${esc(m.name)}</b><div class="hint" style="margin:2px 0 0">${esc(m.class.toLowerCase())} · ${m.seats} ülés · csomagtartó ${m.trunkKg} kg</div></div>
      <b style="margin-right:12px">${money(N(m.price))}</b><button class="btn sm gold" data-a="lBuyCar" data-k="${m.code}" data-p="${m.price}" data-n="${esc(m.name)}" ${N(m.price)>S.bank.account?'disabled title="Nincs elég fedezet"':''}>Megveszem</button></div>`).join('')}</div><div class="err"></div>`,
    [{t:'Bezárás',fn:()=>true}], {icon:'car', wide:true, nofocus:true});
};
A.lBuyCar = el => { const color=mForm().color, key=newKey();
  confirmBox('Jármű vásárlása', `<b>${esc(el.dataset.n)}</b> (${esc(color)})<br>Vételár: <b>${money(N(el.dataset.p))}</b> – a bankszámládról.`, ()=>{
    api('/vehicles/buy',{method:'POST',body:{characterId:LIVE.char.id,modelCode:el.dataset.k,color,idempotencyKey:key,expectedPrice:el.dataset.p}})
      .then(r=>{ closeModal(); toast(`Gratulálunk! Az új jármű rendszáma: ${r.plate}`); reload('v'); }).catch(e=>{ closeModal(); toast(errOf(e),'bad'); });
    return false; }, 'gold', 'Megvásárlom'); };
A.lIns = async el => { if(!L2.cat){ try{ await L2LOAD.cat(); }catch(e){} } const daily=N(L2.cat&&L2.cat.insuranceDaily); const key=newKey(); const v=L2.v.find(x=>x.id===el.dataset.id);
  modal('Kötelező gépjármű-felelősségbiztosítás', `<div class="row">${I('car')}${esc(v.model.name)}<b>${esc(v.plate)}</b></div><div class="row">${I('shield')}Jelenlegi fedezet<b>${v.insured?fd(v.insuredUntil)+'-ig':'nincs'}</b></div>
    <label class="fl">Időtartam (nap)</label><input class="inp" name="days" type="number" min="1" max="365" value="30"><div class="hint" id="insCost">Napidíj: ${money(daily)}</div><div class="err"></div>`,
    [{t:'Mégse',fn:()=>true},{t:'Megkötés',cls:'gold',ic:'check',fn:()=>{ const d=parseInt(mForm().days,10); if(!(d>=1&&d<=365)) return mErr('1 és 365 nap között.');
      api(`/vehicles/${v.id}/insure`,{method:'POST',body:{characterId:LIVE.char.id,days:d,idempotencyKey:key}}).then(r=>{ closeModal(); toast(`Biztosítás érvényes: ${fd(r.insuredUntil)}-ig (${money(N(r.paid))}).`); reload('v'); }).catch(e=>mErr(errOf(e))); return false; }}],
    {icon:'shieldc', onOpen:m=>{ const i=m.querySelector('[name=days]'); i.addEventListener('input',()=>{ $('#insCost').textContent=`Napidíj: ${money(daily)} · Fizetendő: ${money(daily*(parseInt(i.value,10)||0))}`; }); i.dispatchEvent(new Event('input')); }}); };
A.lPark = async el => { if(!L2.p){ try{ await L2LOAD.p(); }catch(e){ return toast(errOf(e),'bad'); } } const v=L2.v.find(x=>x.id===el.dataset.id);
  const g=L2.p.filter(p=>p.garageCapacity>0);
  modal('Garázs kiválasztása', `<div class="row">${I('car')}${esc(v.model.name)}<b>${esc(v.plate)}</b></div><label class="fl">Hová kerüljön?</label>
    <select class="sel" name="pid"><option value="">Utcán parkol</option>${g.map(p=>`<option value="${p.publicId}" ${v.garage&&v.garage.publicId===p.publicId?'selected':''}>${esc(p.name)} – ${esc(p.address)} (${p.garageUsed||0}/${p.garageCapacity} hely)</option>`).join('')}</select>
    ${g.length?'':'<div class="hint">Nincs garázzsal rendelkező saját vagy bérelt ingatlanod.</div>'}<div class="err"></div>`,
    [{t:'Mégse',fn:()=>true},{t:'Mentés',cls:'gold',fn:()=>{ const pid=mForm().pid; api(`/vehicles/${v.id}/park`,{method:'POST',body:{characterId:LIVE.char.id,...(pid?{propertyId:pid}:{})}}).then(()=>{ closeModal(); toast(pid?'A jármű a garázsban.':'A jármű az utcán parkol.'); L2.p=null; reload('v'); }).catch(e=>mErr(errOf(e))); return false; }}],{icon:'home'}); };
A.lGift = el => { const v=L2.v.find(x=>x.id===el.dataset.id);
  modal('Jármű átírása más állampolgárra', `<p class="hint" style="margin:0 0 10px">Tulajdonátruházás pénzmozgás nélkül (ajándékozás). Adásvételhez használd a piacteret.</p><div class="row">${I('car')}${esc(v.model.name)}<b>${esc(v.plate)}</b></div>
    <label class="fl">Új tulajdonos azonosítója</label><input class="inp" name="to" id="giftTo" placeholder="NB-10001"><div class="hint" id="giftWho"></div><label class="fl">Megjegyzés</label><input class="inp" name="note" maxlength="200"><div class="err"></div>`,
    [{t:'Mégse',fn:()=>true},{t:'Átírás',cls:'red',fn:()=>{ const f=mForm(); api(`/vehicles/${v.id}/gift`,{method:'POST',body:{characterId:LIVE.char.id,to:f.to.trim().toUpperCase(),...(f.note?{note:f.note}:{})}}).then(r=>{ closeModal(); toast('Átírva: '+r.to); reload('v'); }).catch(e=>mErr(errOf(e))); return false; }}],
    {icon:'gift', onOpen:()=>charLookup('#giftTo','#giftWho')}); };
A.lVHist = async el => { let v; try{ v=await api(`/vehicles/${el.dataset.id}?${cidQ()}`); }catch(e){ return toast(errOf(e),'bad'); }
  const K={STATE_PURCHASE:'Vásárlás kereskedésből',MARKET_SALE:'Piactéri adásvétel',GIFT:'Átírás (ajándék)',ADMIN:'Adminisztratív'};
  modal(`${v.model.name} – ${v.plate}`, `<dl class="kvs"><dt>Alvázszám</dt><dd>${esc(v.vin)}</dd><dt>Forgalmi engedély</dt><dd>${esc(v.registrationNo)}</dd><dt>Piaci érték</dt><dd>${money(N(v.marketValue))}</dd></dl>
    <div class="sec-t" style="margin-top:14px">Tulajdonosi előzmények</div><table class="tbl"><tbody>${v.history.map(h=>`<tr><td class="nw">${new Date(h.at).toLocaleString('hu-HU')}</td><td>${K[h.kind]||h.kind}</td><td>${esc(h.from)} → ${esc(h.to)}</td><td class="r">${N(h.price)?money(N(h.price)):'—'}</td></tr>`).join('')}</tbody></table>`,
    [{t:'Bezárás',fn:()=>true}],{icon:'list',wide:true}); };

/* ---------------- HIRDETÉS FELADÁSA (közös) ---------------- */
A.lSell = el => { const t=el.dataset.t, rental=t==='RENTAL', max=+(el.dataset.q||1);
  modal(rental?'Bérbeadás – hirdetés':'Meghirdetés a piactéren', `<div class="row">${I(t==='VEHICLE'?'car':t==='ITEM'?'box':'home')}${esc(el.dataset.n)}${el.dataset.p?`<b>érték: ${money(N(el.dataset.p))}</b>`:''}</div>
    <label class="fl">Hirdetés címe</label><input class="inp" name="title" maxlength="120" value="${esc(rental?'Kiadó: '+el.dataset.n:el.dataset.n)}">
    ${t==='ITEM'&&max>1?`<label class="fl">Darabszám (max. ${max})</label><input class="inp" name="qty" type="number" min="1" max="${max}" value="${max}">`:''}
    <label class="fl">${rental?'Bérleti díj / időszak (NFt)':'Ár (NFt)'}</label><input class="inp" name="price" inputmode="numeric" placeholder="pl. 1 500 000">
    ${rental?`<div class="grid g2" style="gap:10px"><div><label class="fl">Időszak (nap)</label><input class="inp" name="period" type="number" min="1" max="90" value="30"></div><div><label class="fl">Kaució (NFt)</label><input class="inp" name="deposit" inputmode="numeric" value="0"></div></div>`:''}
    <label class="fl">Leírás</label><textarea class="ta" name="desc" maxlength="2000" placeholder="Állapot, extrák, feltételek…"></textarea>
    <div class="hint">${rental?'A bérlő az első időszak díját és a kauciót a szerződéskötéskor fizeti. Bérlet alatt az ingatlan nem adható el.':'A piactéri díjat az eladási árból vonja le a rendszer. Hirdetés közben a vagyontárgy nem adható át.'}</div><div class="err"></div>`,
    [{t:'Mégse',fn:()=>true},{t:'Hirdetés feladása',cls:'gold',ic:'tag',fn:()=>{ const f=mForm(), p=parseAmt(f.price); if(p<1) return mErr('Adj meg árat.');
      const body={characterId:LIVE.char.id,assetType:t,assetId:el.dataset.id,price:String(p),title:f.title.trim(),description:f.desc||''};
      if(t==='ITEM') body.quantity=parseInt(f.qty||'1',10);
      if(rental){ body.periodDays=parseInt(f.period,10); body.deposit=String(parseAmt(f.deposit)||0); }
      api('/market/listings',{method:'POST',body}).then(r=>{ closeModal(); toast(`Hirdetés feladva: ${r.publicId}`); L2.mk=null; reload(t==='VEHICLE'?'v':t==='ITEM'?'inv':'p'); }).catch(e=>mErr(errOf(e))); return false; }}],
    {icon:'tag', onOpen:m=>{ const i=m.querySelector('[name=price]'); i.addEventListener('input',()=>{ const n=parseAmt(i.value); if(n) i.value=fmt(n); }); }}); };
A.lUnlist = el => confirmBox('Hirdetés visszavonása', `Visszavonod a(z) <b>${esc(el.dataset.id)}</b> hirdetést? A függő ajánlatok lejárnak.`, ()=>{
  api(`/market/listings/${el.dataset.id}?${cidQ()}`,{method:'DELETE'}).then(()=>{ closeModal(); toast('Hirdetés visszavonva.','info'); L2.mk=null; L2.v=null; L2.p=null; L2.inv=null; render(); }).catch(e=>{ closeModal(); toast(errOf(e),'bad'); }); return false; }, 'red','Visszavonás');

/* ---------------- INGATLANAIM ---------------- */
PAGES_LIVE.ingatlanok = () => {
  const act=`<button class="btn gold" data-a="lStateProps">${I('cart')}Állami ingatlanok</button><a class="btn" href="#piacter" data-a="lMkTab" data-k="PROPERTY">${I('tag')}Ingatlanpiac</a>`;
  if(!need('p')) return hero('Ingatlanaim','Betöltés…',act)+loading();
  const own=L2.p.filter(p=>p.ownership==='MINE'), rent=L2.p.filter(p=>p.ownership==='RENTED_BY_ME');
  const card=p=>{ const mine=p.ownership==='MINE'; const due=mine&&(!p.utilitiesPaidUntil||new Date(p.utilitiesPaidUntil)<new Date());
    return `<div class="panel ecard">
      <div class="eim" style="background-image:url(${IMG.house});height:170px"><span class="tag ${mine?'y':'b'}">${I('home')}${esc(p.kindHu)} · ${mine?'saját':'bérelt'}</span></div>
      <div class="ebd">
        <h3>${esc(p.name)}</h3><div class="meta">${I('pin','')} ${esc(p.address)} · ${esc(p.publicId)}</div>
        <div class="price">${mine?hideAmt(N(p.value)):`Bérleti díj: ${money(N(p.lease&&p.lease.rent))}`}</div>
        <div class="grid g2" style="gap:6px 24px">
          <dl class="kvs" style="margin:0"><dt>Alapterület</dt><dd>${p.sizeM2} m²</dd><dt>Szobák</dt><dd>${p.rooms}</dd><dt>Garázs</dt><dd>${p.garageUsed||0} / ${p.garageCapacity}</dd><dt>Tároló</dt><dd>${p.storageKg} kg</dd></dl>
          <dl class="kvs" style="margin:0">${mine?`<dt>Havi rezsi</dt><dd>${money(N(p.utilitiesMonthly))}</dd><dt>Rezsi rendezve</dt><dd>${due?'<span class="tag r">Fizetendő</span>':fd(p.utilitiesPaidUntil)+'-ig'}</dd>`:''}
            <dt>Bérlet</dt><dd>${p.lease?`<span class="tag ${p.lease.role==='LANDLORD'?'g':'b'}">${p.lease.role==='LANDLORD'?'Bérbe adva':'Bérlő vagy'}</span>`:'<span class="tag">Nincs</span>'}</dd>
            ${p.lease?`<dt>Fizetve eddig</dt><dd>${fd(p.lease.paidUntil)}</dd>`:''}</dl>
        </div>
        <div class="acts">
          ${p.listingId?`<span class="tag y" style="width:100%;justify-content:center">${I('tag')}${p.listingType==='RENTAL'?'Bérleti hirdetés':'Eladási hirdetés'}: ${p.listingId}</span>`:''}
          ${mine?`<button class="btn sm ${due?'gold':''}" data-a="lUtil" data-id="${p.publicId}" data-a2="${p.utilitiesMonthly}">${I('cash')}Rezsi (30 nap)</button>`:''}
          ${p.lease&&p.lease.role==='TENANT'?`<button class="btn sm gold" data-a="lPayRent" data-id="${p.lease.id}" data-p="${p.lease.rent}">${I('cash')}Bérleti díj</button><button class="btn sm red" data-a="lEndLease" data-id="${p.lease.id}">${I('x')}Felmondás</button>`:''}
          ${p.lease&&p.lease.role==='LANDLORD'?`<button class="btn sm red" data-a="lEndLease" data-id="${p.lease.id}" data-ll="1">${I('x')}Bérlet megszüntetése</button>`:''}
          <button class="btn sm" data-a="lMapGo" data-x="${p.x}" data-y="${p.y}" data-n="${esc(p.name)}" data-d="${esc(p.address)}">${I('pin')}Térkép</button>
          ${mine&&p.listingId?`<button class="btn sm red" data-a="lUnlist" data-id="${p.listingId}">${I('x')}Hirdetés visszavonása</button>`:''}
          ${mine&&!p.listingId&&!p.lease?`<button class="btn sm" data-a="lSell" data-t="RENTAL" data-id="${p.publicId}" data-n="${esc(p.name)}">${I('users')}Bérbeadás</button><button class="btn sm red" data-a="lSell" data-t="PROPERTY" data-id="${p.publicId}" data-n="${esc(p.name+' – '+p.address)}" data-p="${p.value}">${I('tag')}Eladás</button>`:''}
        </div>
      </div></div>`; };
  const lt=L2.leases||[];
  return hero('Ingatlanaim',`${own.length} saját ingatlan · összérték ${hideAmt(sum(own,p=>N(p.value)))}${rent.length?` · ${rent.length} bérelt`:''}`,act) + `
  <div class="grid g2">${[...own,...rent].map(card).join('') || '<div class="panel empty" style="grid-column:1/-1">Még nincs ingatlanod. Az államtól vásárolhatsz, vagy bérelhetsz a piactéren.</div>'}</div>
  ${lt.length?`<div class="panel mt"><div class="ph">${I('file','gi')} Bérleti szerződések</div><div style="overflow:auto"><table class="tbl"><thead><tr><th>Szerződés</th><th>Ingatlan</th><th>Szerepem</th><th>Partner</th><th class="r">Díj / időszak</th><th>Fizetve eddig</th><th>Állapot</th></tr></thead><tbody>
    ${lt.map(l=>`<tr><td><b>${l.publicId}</b></td><td>${esc(l.address)}</td><td>${l.role==='LANDLORD'?'Bérbeadó':'Bérlő'}</td><td>${esc(l.role==='LANDLORD'?l.tenant:l.landlord)}</td><td class="r nw">${money(N(l.rent))} / ${l.periodDays} nap</td><td class="nw">${fd(l.paidUntil)}</td><td>${l.status==='ACTIVE'?'<span class="tag g">Aktív</span>':'<span class="tag">Lezárt</span>'}</td></tr>`).join('')}
  </tbody></table></div></div>`:''}`;
};
A.lUtil = el => { const key=newKey(); confirmBox('Rezsi befizetése', `30 napra előre: <b>${money(N(el.dataset.a2))}</b> a bankszámládról.`, ()=>{
  api(`/properties/${el.dataset.id}/utilities`,{method:'POST',body:{characterId:LIVE.char.id,idempotencyKey:key}}).then(r=>{ closeModal(); toast(`Rezsi rendezve ${fd(r.paidUntil)}-ig.`); reload('p'); }).catch(e=>{ closeModal(); toast(errOf(e),'bad'); }); return false; }); };
A.lPayRent = el => { const key=newKey(); confirmBox('Bérleti díj fizetése', `Következő időszak díja: <b>${money(N(el.dataset.p))}</b> a bérbeadó számlájára.`, ()=>{
  api(`/properties/leases/${el.dataset.id}/pay`,{method:'POST',body:{characterId:LIVE.char.id,idempotencyKey:key}}).then(r=>{ closeModal(); toast(`Bérleti díj kifizetve, érvényes: ${fd(r.paidUntil)}`); reload('p'); }).catch(e=>{ closeModal(); toast(errOf(e),'bad'); }); return false; }); };
A.lEndLease = el => { const key=newKey(), ll=!!el.dataset.ll;
  modal('Bérlet megszüntetése', `<p style="color:#d3d6dc">A szerződés azonnal megszűnik. A kaució a bérbeadó számlájáról visszajár a bérlőnek${ll?', kivéve ha indoklással visszatartod (pl. kár esetén)':''}.</p>
    ${ll?`<label class="chk"><input type="checkbox" name="keep"> Kaució visszatartása</label><label class="fl">Indoklás</label><input class="inp" name="reason" maxlength="300">`:''}<div class="err"></div>`,
    [{t:'Mégse',fn:()=>true},{t:'Megszüntetés',cls:'red',fn:()=>{ const f=mForm(); api(`/properties/leases/${el.dataset.id}/end`,{method:'POST',body:{characterId:LIVE.char.id,idempotencyKey:key,...(ll&&f.keep?{keepDeposit:true,reason:f.reason}:{})}})
      .then(r=>{ closeModal(); toast(r.depositRefunded?'Bérlet megszűnt, a kaució visszautalva.':'Bérlet megszűnt.','info'); reload('p'); }).catch(e=>mErr(errOf(e))); return false; }}],{icon:'alert'}); };
A.lStateProps = async () => { let r; try{ r=await api('/properties/for-sale'); }catch(e){ return toast(errOf(e),'bad'); }
  modal('Állami ingatlanok – eladó', `<p class="hint" style="margin:0 0 10px">Az Államkincstár által értékesített ingatlanok. A vételár a bankszámládat terheli; vásárlás után az ingatlan azonnal a tiéd, és megjelenik a térképen.</p>
    <div class="row">${I('cash')}Bankszámla egyenleg<b>${money(S.bank.account)}</b></div>
    <div style="display:grid;gap:8px;margin-top:10px;max-height:56vh;overflow:auto">${r.items.map(p=>`<div class="row" style="padding:10px 12px;border:1px solid var(--line2);border-radius:9px">${I('home')}
      <div style="flex:1"><b>${esc(p.name)}</b><div class="hint" style="margin:2px 0 0">${esc(p.address)} · ${p.sizeM2} m² · ${p.rooms} szoba · garázs: ${p.garageCapacity}</div></div>
      <b style="margin-right:10px">${money(N(p.price))}</b><button class="btn sm" data-a="lMapGo" data-x="${p.x}" data-y="${p.y}" data-n="${esc(p.name)}" data-d="${esc(p.address)}">${I('pin')}</button>
      <button class="btn sm gold" data-a="lBuyProp" data-id="${p.publicId}" data-p="${p.price}" data-n="${esc(p.name+' – '+p.address)}" ${N(p.price)>S.bank.account?'disabled title="Nincs elég fedezet"':''}>Megveszem</button></div>`).join('')||'<div class="empty">Jelenleg nincs eladó állami ingatlan.</div>'}</div>`,
    [{t:'Bezárás',fn:()=>true}],{icon:'home',wide:true,nofocus:true}); };
A.lBuyProp = el => { const key=newKey();
  confirmBox('Ingatlan vásárlása', `<b>${esc(el.dataset.n)}</b><br>Vételár: <b>${money(N(el.dataset.p))}</b> – a bankszámládról, az Államkincstár javára.`, ()=>{
    api(`/properties/${el.dataset.id}/buy`,{method:'POST',body:{characterId:LIVE.char.id,idempotencyKey:key,expectedPrice:el.dataset.p}})
      .then(()=>{ closeModal(); toast('Gratulálunk, az ingatlan a tiéd!'); L2.map=null; reload('p'); }).catch(e=>{ closeModal(); toast(errOf(e),'bad'); }); return false; }, 'gold','Megvásárlom'); };
A.lMapGo = el => { closeModal(); L2.focus={x:+el.dataset.x,y:+el.dataset.y,n:el.dataset.n,d:el.dataset.d}; go('terkep'); };

/* ---------------- TÁRGYAIM ---------------- */
const ICAT = {'Elektronika':['phone','#4d8dff'],'Élelmiszer':['food','#3ddc84'],'Ital':['food','#36c2d6'],'Egészség':['med','#ff4d55'],'Eszköz':['wrench','#e6bd62'],'Ruházat':['user','#b07cff'],'Értéktárgy':['gem','#f2d184'],'Hobbi':['star','#8fd36b'],'Egyéb':['box','#9aa0ab']};
PAGES_LIVE.targyak = () => {
  const act=`<button class="btn gold" data-a="lShop">${I('cart')}Bolt</button><a class="btn" href="#piacter" data-a="lMkTab" data-k="ITEM">${I('tag')}Tárgypiac</a>`;
  if(!need('inv')) return hero('Tárgyaim (Inventory)','Betöltés…',act)+loading();
  const inv=L2.inv; if(!L2.invC||!inv.containers.find(c=>c.id===L2.invC)) L2.invC=(inv.containers[0]||{}).id;
  const cont=inv.containers.find(c=>c.id===L2.invC)||{usedKg:0,capacityKg:1};
  const list=inv.items.filter(i=>i.containerId===L2.invC);
  const sel=inv.items.find(i=>i.id===L2.invSel);
  const slots=list.map(i=>{ const [ic,c]=ICAT[i.category]||ICAT['Egyéb']; return `<div class="slot ${L2.invSel===i.id?'on':''}" data-a="lInvSel" data-id="${i.id}"><span class="q">${i.quantity}x</span><span class="ico" style="background:${c}22;color:${c}">${I(ic)}</span><span class="nm">${esc(i.name)}</span>${i.listingId?`<span class="tag y" style="position:absolute;left:5px;top:5px;height:16px;padding:0 5px;font-size:9.5px">${I('tag')}</span>`:''}</div>`; });
  while(slots.length<18) slots.push('<div class="slot e"></div>');
  const tv=sum(inv.items,i=>i.quantity*N(i.unitPrice));
  return hero('Tárgyaim (Inventory)',`${sum(inv.items,i=>i.quantity)} tárgy ${inv.containers.length} tárolóban · becsült érték ${hideAmt(tv)}`,act) + `
  <div class="grid gside">
    <div class="panel"><div class="pb" style="padding-top:16px">
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:6px">
        <div class="tabs" style="margin:0">${inv.containers.map(c=>`<button class="${L2.invC===c.id?'on':''}" data-a="lInvC" data-id="${c.id}">${I(c.kind==='CHARACTER'?'user':c.kind==='VEHICLE'?'car':'home')}${esc(c.name)}</button>`).join('')}</div>
        <div style="margin-left:auto;min-width:220px"><div style="display:flex;justify-content:space-between;font-size:12.5px;color:var(--muted);margin-bottom:5px"><span>Súly</span><span>${cont.usedKg.toFixed(1)} / ${cont.capacityKg} kg</span></div><div class="bar ${cont.usedKg/cont.capacityKg>.85?'rd':''}"><i style="width:${Math.min(100,cont.usedKg/cont.capacityKg*100)}%"></i></div></div>
      </div>
      <div class="inv" style="margin-top:12px">${slots.join('')}</div>
    </div></div>
    <div class="panel" style="align-self:start">${sel?(()=>{ const [ic,c]=ICAT[sel.category]||ICAT['Egyéb']; const free=sel.quantity-(sel.listedQty||0); return `
      <div class="ph"><span class="ico" style="width:40px;height:40px;border-radius:10px;display:grid;place-items:center;background:${c}22;color:${c}">${I(ic)}</span>${esc(sel.name)}</div>
      <div class="pb">
        <dl class="kvs"><dt>Sorozatszám</dt><dd style="font-family:ui-monospace,monospace;font-size:12px">${esc(sel.serial)}</dd><dt>Kategória</dt><dd>${esc(sel.category)}</dd><dt>Mennyiség</dt><dd>${sel.quantity} db${sel.listedQty?` (${sel.listedQty} meghirdetve)`:''}</dd><dt>Állapot</dt><dd>${sel.conditionPct}%</dd><dt>Egységár</dt><dd>${money(N(sel.unitPrice))}</dd><dt>Összérték</dt><dd class="pos">${money(N(sel.unitPrice)*sel.quantity)}</dd><dt>Súly</dt><dd>${sel.weightKg.toFixed(2)} kg</dd><dt>Megszerezve</dt><dd>${fd(sel.acquiredAt)}</dd></dl>
        <div style="display:grid;gap:8px;margin-top:16px">
          ${free>0&&inv.containers.length>1?`<button class="btn" data-a="lInvMove" data-id="${sel.id}">${I('swap')}Áthelyezés másik tárolóba</button>`:''}
          ${free>0?`<button class="btn" data-a="lInvGive" data-id="${sel.id}">${I('send')}Átadás állampolgárnak</button>`:''}
          ${sel.listingId?`<button class="btn red" data-a="lUnlist" data-id="${sel.listingId}">${I('x')}Hirdetés visszavonása (${sel.listingId})</button>`:`<button class="btn" data-a="lSell" data-t="ITEM" data-id="${sel.id}" data-q="${sel.quantity}" data-n="${esc(sel.name)}" data-p="${N(sel.unitPrice)*sel.quantity}">${I('tag')}Meghirdetés a piactéren</button>`}
        </div>
      </div>`; })():`<div class="ph">${I('box','gi')} Tárgy részletei</div><div class="empty">Válassz ki egy tárgyat a bal oldali rácsból.</div>`}
    </div>
  </div>
  <div class="panel mt"><div class="ph">${I('clock','gi')} Tárgymozgások <button class="more" data-a="lInvHist">Előzmények betöltése ${I('right')}</button></div><div id="invHist"></div></div>`;
};
A.lInvC = el => { L2.invC=el.dataset.id; L2.invSel=null; render(); };
A.lInvSel = el => { L2.invSel=el.dataset.id; render(); };
A.lInvMove = el => { const it=L2.inv.items.find(i=>i.id===el.dataset.id), key=newKey(); const others=L2.inv.containers.filter(c=>c.id!==it.containerId);
  modal('Áthelyezés', `<div class="row">${I('box')}${esc(it.name)}<b>${it.quantity} db</b></div><label class="fl">Cél tároló</label><select class="sel" name="to">${others.map(c=>`<option value="${c.id}">${esc(c.name)} (${c.usedKg.toFixed(1)}/${c.capacityKg} kg)</option>`).join('')}</select>
    <label class="fl">Darabszám</label><input class="inp" name="qty" type="number" min="1" max="${it.quantity-(it.listedQty||0)}" value="${it.quantity-(it.listedQty||0)}"><div class="err"></div>`,
    [{t:'Mégse',fn:()=>true},{t:'Áthelyezés',cls:'gold',fn:()=>{ const f=mForm(); api('/inventory/transfer',{method:'POST',body:{characterId:LIVE.char.id,instanceId:it.id,quantity:parseInt(f.qty,10),toContainerId:f.to,idempotencyKey:key}}).then(()=>{ closeModal(); toast('Áthelyezve.'); L2.invSel=null; reload('inv'); }).catch(e=>mErr(errOf(e))); return false; }}],{icon:'swap'}); };
A.lInvGive = el => { const it=L2.inv.items.find(i=>i.id===el.dataset.id), key=newKey();
  modal('Átadás állampolgárnak', `<div class="row">${I('box')}${esc(it.name)}<b>${it.quantity} db</b></div><label class="fl">Címzett azonosítója</label><input class="inp" name="to" id="giveTo" placeholder="NB-10001"><div class="hint" id="giveWho"></div>
    <label class="fl">Darabszám</label><input class="inp" name="qty" type="number" min="1" max="${it.quantity-(it.listedQty||0)}" value="1"><div class="err"></div>`,
    [{t:'Mégse',fn:()=>true},{t:'Átadás',cls:'gold',ic:'send',fn:()=>{ const f=mForm(); api('/inventory/transfer',{method:'POST',body:{characterId:LIVE.char.id,instanceId:it.id,quantity:parseInt(f.qty,10),to:f.to.trim().toUpperCase(),idempotencyKey:key}}).then(r=>{ closeModal(); toast('Átadva: '+r.to); L2.invSel=null; reload('inv'); }).catch(e=>mErr(errOf(e))); return false; }}],
    {icon:'send', onOpen:()=>charLookup('#giveTo','#giveWho')}); };
A.lShop = async () => { if(!L2.icat){ try{ await L2LOAD.cat(); }catch(e){ return toast(errOf(e),'bad'); } }
  const cats=[...new Set(L2.icat.map(i=>i.category))];
  modal('Bolt – NFt áron', `<div class="grid g2" style="gap:8px"><div class="row">${I('wallet')}Készpénz<b>${money(S.bank.cash)}</b></div><div class="row">${I('cash')}Bankszámla<b>${money(S.bank.account)}</b></div></div>
    <label class="fl">Fizetés</label><select class="sel" name="pay"><option value="CASH">Készpénz</option><option value="CHECKING">Bankkártya (bankszámla)</option></select>
    <div style="display:grid;gap:6px;margin-top:12px;max-height:52vh;overflow:auto">${cats.map(c=>`<div class="sec-t" style="margin:8px 0 2px">${esc(c)}</div>`+L2.icat.filter(i=>i.category===c).map(i=>{ const [ic,col]=ICAT[i.category]||ICAT['Egyéb']; return `<div class="row" style="padding:8px 10px;border:1px solid var(--line2);border-radius:9px"><span style="color:${col}">${I(ic)}</span><div style="flex:1"><b>${esc(i.name)}</b><div class="hint" style="margin:1px 0 0">${i.weightKg} kg${i.stackable?` · max. ${i.maxStack}/köteg`:' · egyedi példány'}</div></div><b style="margin-right:8px">${money(N(i.price))}</b><input class="inp" style="width:64px;height:32px" type="number" min="1" max="100" value="1" id="q_${i.code}"><button class="btn sm gold" data-a="lShopBuy" data-k="${i.code}" data-n="${esc(i.name)}">Vétel</button></div>`; }).join('')).join('')}</div><div class="err"></div>`,
    [{t:'Bezárás',fn:()=>true}],{icon:'cart',wide:true,nofocus:true}); };
A.lShopBuy = el => { const q=parseInt(($('#q_'+el.dataset.k)||{}).value||'1',10), pay=mForm().pay;
  el.disabled=true; api('/inventory/shop',{method:'POST',body:{characterId:LIVE.char.id,itemCode:el.dataset.k,quantity:q,payFrom:pay,idempotencyKey:newKey()}})
    .then(r=>{ toast(`${q} × ${el.dataset.n} megvásárolva (${money(N(r.paid))}).`); L2.inv=null; loadEco().then(()=>{ syncAssets(); }); }).catch(e=>mErr(errOf(e))).finally(()=>{ el.disabled=false; }); };
A.lInvHist = async () => { let r; try{ r=await api('/inventory/history?'+cidQ()); }catch(e){ return toast(errOf(e),'bad'); }
  const K={SHOP_PURCHASE:'Bolti vásárlás',MOVE:'Áthelyezés',GIVE:'Átadás',MARKET_SALE:'Piactéri adásvétel',ADMIN_GRANT:'Adminisztratív jóváírás',ADMIN_REMOVE:'Adminisztratív elvétel',CONSUME:'Felhasználás'};
  $('#invHist').innerHTML=`<div style="overflow:auto"><table class="tbl"><thead><tr><th>Időpont</th><th>Esemény</th><th>Tárgy</th><th class="r">Db</th><th>Irány</th></tr></thead><tbody>${r.items.map(e=>`<tr><td class="nw">${new Date(e.at).toLocaleString('hu-HU')}</td><td>${K[e.kind]||e.kind}</td><td><b>${esc(e.name)}</b></td><td class="r">${e.quantity}</td><td>${e.direction==='IN'?'<span class="tag g">Bejövő</span>':e.direction==='OUT'?'<span class="tag r">Kimenő</span>':'<span class="tag">Belső</span>'}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">Még nincs tárgymozgás.</td></tr>'}</tbody></table></div>`; };

/* ---------------- PIACTÉR ---------------- */
const MK_TABS=[['ALL','Összes'],['VEHICLE','Járművek'],['PROPERTY','Ingatlanok'],['RENTAL','Bérlés'],['ITEM','Tárgyak'],['MY','Saját hirdetéseim'],['OFFERS','Ajánlatok'],['HIST','Előzmények']];
const MK_IMG={VEHICLE:'car',PROPERTY:'house',RENTAL:'house',ITEM:'crate'};
function mkCard(m){ const a=m.asset||{};
  const det=m.type==='VEHICLE'?`${esc(a.name)} · ${esc(a.plate)} · ${fmt(N(a.mileageKm))} km · ${a.conditionPct}%`
    : m.type==='ITEM'?`${m.quantity} × ${esc(a.name)} · ${a.conditionPct}%` : `${esc(a.address||'')} · ${a.rooms} szoba · ${a.sizeM2} m²${a.garageCapacity?` · garázs: ${a.garageCapacity}`:''}`;
  return `<div class="panel ecard">
    <div class="eim" style="background-image:url(${IMG[MK_IMG[m.type]]})"><span class="tag ${m.mine?'y':'b'}">${m.mine?'Saját hirdetés':esc(m.typeHu)}</span></div>
    <div class="ebd">
      <h3>${esc(m.title)}</h3>
      <div class="meta">${det}</div>
      <div class="meta">${I('user','')} ${esc(m.seller)} · ${rel(new Date(m.createdAt).getTime())} · ${m.publicId}</div>
      <div class="price">${money(N(m.price))}${m.type==='RENTAL'?` <span style="font-size:13px;color:var(--muted);font-weight:600">/ ${m.periodDays} nap${N(m.deposit)?` · kaució ${money(N(m.deposit))}`:''}</span>`:''}</div>
      ${m.description?`<div style="font-size:13px;color:#c3c6cd;line-height:1.5;white-space:pre-wrap;max-height:58px;overflow:hidden">${esc(m.description)}</div>`:''}
      <div class="acts">${m.status!=='ACTIVE'?`<span class="tag ${m.status==='SOLD'?'g':''}">${m.status==='SOLD'?(m.boughtByMe?'Megvásároltad':'Eladva'):'Visszavonva'}</span>`:m.mine?`
        <button class="btn sm red" data-a="lUnlist" data-id="${m.publicId}">${I('x')}Visszavonás</button><button class="btn sm" data-a="lOffersOf" data-id="${m.publicId}">${I('tag')}Ajánlatok</button>`:`
        <button class="btn sm gold" data-a="lBuyL" data-id="${m.publicId}" data-p="${m.price}" data-d="${m.deposit}" data-t="${m.type}" data-n="${esc(m.title)}">${I('cart')}${m.type==='RENTAL'?'Kibérelem':'Vásárlás'}</button>
        ${m.type!=='RENTAL'?`<button class="btn sm" data-a="lOffer" data-id="${m.publicId}" data-p="${m.price}" data-n="${esc(m.title)}">${I('tag')}Ajánlat</button>`:''}
        ${a.x!=null&&a.x!==undefined&&(m.type==='PROPERTY'||m.type==='RENTAL')?`<button class="btn sm" data-a="lMapGo" data-x="${a.x}" data-y="${a.y}" data-n="${esc(m.title)}" data-d="${esc(a.address||'')}">${I('pin')}</button>`:''}`}
      </div>
    </div></div>`; }
PAGES_LIVE.piacter = () => {
  const act=`<button class="btn" data-a="lMkReload">${I('refresh')}Frissítés</button>`;
  if(!need('mk')) return hero('Piactér','Betöltés…',act)+loading();
  const my=L2.mkMy, recv=my.offersReceived.length;
  const tabs=`<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:14px">
    <div class="tabs" style="margin:0">${MK_TABS.map(([k,n])=>`<button class="${L2.mkTab===k?'on':''}" data-a="lMkTab" data-k="${k}">${n}${k==='OFFERS'&&recv?` <span class="cnt">${recv}</span>`:''}</button>`).join('')}</div>
    ${['MY','OFFERS','HIST'].includes(L2.mkTab)?'':`<input class="inp" style="width:220px;height:34px;margin-left:auto" placeholder="Keresés (típus, cím, tárgy)…" value="${esc(L2.mkQ)}" data-enter="lMkSearch" id="mkQ">
    <select class="sel" style="width:170px;height:34px" data-a="lMkSort">${[['new','Legújabb'],['price_asc','Legolcsóbb'],['price_desc','Legdrágább']].map(([k,n])=>`<option value="${k}" ${L2.mkSort===k?'selected':''}>${n}</option>`).join('')}</select>`}</div>`;
  let body;
  if(L2.mkTab==='MY'){ const l=my.listings.filter(x=>x.status==='ACTIVE'); body=`<div class="grid g4">${l.map(mkCard).join('')||'<div class="panel empty" style="grid-column:1/-1">Nincs aktív hirdetésed. A Járműveim, Ingatlanaim és Tárgyaim oldalon adhatsz fel hirdetést.</div>'}</div>`; }
  else if(L2.mkTab==='OFFERS'){ body=`<div class="grid g2">
    <div class="panel"><div class="ph">${I('download','gi')} Beérkezett ajánlatok</div><div class="pb">${my.offersReceived.map(o=>`<div class="row" style="padding:10px 0;border-bottom:1px solid var(--line2)"><div style="flex:1"><b>${esc(o.title)}</b> <span class="hint">(${o.listing}, ár: ${money(N(o.listPrice))})</span><div class="hint" style="margin:2px 0 0">${esc(o.buyer)} · ${rel(new Date(o.at).getTime())}${o.message?` · „${esc(o.message)}”`:''}</div></div><b style="margin-right:8px">${money(N(o.amount))}</b><button class="btn sm green" data-a="lDecide" data-id="${o.id}" data-k="ACCEPT" data-p="${o.amount}">Elfogad</button><button class="btn sm red" data-a="lDecide" data-id="${o.id}" data-k="REJECT">Elutasít</button></div>`).join('')||'<div class="empty">Nincs függő ajánlat.</div>'}</div></div>
    <div class="panel"><div class="ph">${I('upload','gi')} Elküldött ajánlataim</div><div class="pb">${my.offersSent.map(o=>`<div class="row" style="padding:10px 0;border-bottom:1px solid var(--line2)"><div style="flex:1"><b>${esc(o.title)}</b><div class="hint" style="margin:2px 0 0">${o.listing} · ár: ${money(N(o.listPrice))} · ${rel(new Date(o.at).getTime())}</div></div><b style="margin-right:8px">${money(N(o.amount))}</b>${o.status==='PENDING'?`<button class="btn sm" data-a="lDecide" data-id="${o.id}" data-k="WITHDRAW">Visszavonás</button>`:`<span class="tag ${o.status==='ACCEPTED'?'g':o.status==='REJECTED'?'r':''}">${{ACCEPTED:'Elfogadva',REJECTED:'Elutasítva',WITHDRAWN:'Visszavonva',EXPIRED:'Lejárt'}[o.status]}</span>`}</div>`).join('')||'<div class="empty">Nem tettél még ajánlatot.</div>'}</div></div></div>`; }
  else if(L2.mkTab==='HIST'){ const rows=[...my.purchases.map(x=>({...x,dir:'Vétel'})),...my.listings.filter(x=>x.status!=='ACTIVE').map(x=>({...x,dir:x.status==='SOLD'?'Eladás':'Visszavont'}))].sort((a,b)=>new Date(b.closedAt||b.createdAt)-new Date(a.closedAt||a.createdAt));
    body=`<div class="panel" style="overflow:auto"><table class="tbl"><thead><tr><th>Időpont</th><th>Hirdetés</th><th>Típus</th><th>Megnevezés</th><th>Irány</th><th class="r">Ár</th></tr></thead><tbody>${rows.map(x=>`<tr><td class="nw">${new Date(x.closedAt||x.createdAt).toLocaleString('hu-HU')}</td><td>${x.publicId}</td><td>${esc(x.typeHu)}</td><td><b>${esc(x.title)}</b></td><td>${x.dir==='Vétel'?'<span class="tag b">Vétel</span>':x.dir==='Eladás'?'<span class="tag g">Eladás</span>':'<span class="tag">Visszavonva</span>'}</td><td class="r nw">${money(N(x.price))}</td></tr>`).join('')||'<tr><td colspan="6" class="empty">Még nincs lezárt ügyleted.</td></tr>'}</tbody></table></div>`; }
  else body=`<div class="grid g4">${L2.mk.map(mkCard).join('')||'<div class="panel empty" style="grid-column:1/-1">Nincs a feltételeknek megfelelő hirdetés.</div>'}</div>`;
  return hero('Piactér','Állampolgárok közötti adásvétel – a pénz és a tulajdonjog egyetlen atomi tranzakcióban cserél gazdát.',act)+tabs+body;
};
A.lMkTab = (el,ev) => { L2.mkTab=el.dataset.k; if(cur()==='piacter'){ ev&&ev.preventDefault(); L2.mk=null; render(); } else L2.mk=null; };
A.lMkSearch = () => { L2.mkQ=($('#mkQ')||{}).value||''; L2.mk=null; render(); };
A.lMkReload = () => { L2.mk=null; render(); };
document.addEventListener('change',e=>{ if(e.target.matches('[data-a=lMkSort]')){ L2.mkSort=e.target.value; L2.mk=null; render(); } });
A.lBuyL = el => { const key=newKey(), rental=el.dataset.t==='RENTAL', tot=N(el.dataset.p)+(rental?N(el.dataset.d):0);
  confirmBox(rental?'Bérleti szerződés megkötése':'Vásárlás', `<b>${esc(el.dataset.n)}</b><br>${rental?`Első időszak díja: <b>${money(N(el.dataset.p))}</b>${N(el.dataset.d)?` + kaució: <b>${money(N(el.dataset.d))}</b>`:''}<br>Összesen: <b>${money(tot)}</b>`:`Vételár: <b>${money(tot)}</b>`} – a bankszámládról (egyenleg: ${money(S.bank.account)}).<br><span class="hint">A fizetés és a tulajdonjog átírása egyetlen tranzakcióban történik; ha valaki megelőz, a pénzed nem mozdul.</span>`, ()=>{
    api(`/market/listings/${el.dataset.id}/buy`,{method:'POST',body:{characterId:LIVE.char.id,idempotencyKey:key,expectedPrice:el.dataset.p}})
      .then(()=>{ closeModal(); toast(rental?'Bérleti szerződés megkötve!':'Sikeres vásárlás – a vagyontárgy a tiéd!'); Object.assign(L2,{v:null,p:null,inv:null,mk:null,map:null}); reload(); })
      .catch(e=>{ closeModal(); toast(errOf(e),'bad'); L2.mk=null; render(); }); return false; }, 'gold', rental?'Kibérelem':'Megveszem'); };
A.lOffer = el => modal('Ajánlattétel', `<div class="row">${I('tag')}${esc(el.dataset.n)}<b>${money(N(el.dataset.p))}</b></div><label class="fl">Ajánlott összeg (NFt)</label><input class="inp" name="amt" inputmode="numeric"><label class="fl">Üzenet az eladónak</label><input class="inp" name="msg" maxlength="300"><div class="hint">Ha az eladó elfogadja, az összeg a bankszámládról azonnal levonódik (ha van fedezet).</div><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Ajánlat elküldése',cls:'gold',fn:()=>{ const f=mForm(), a=parseAmt(f.amt); if(a<1) return mErr('Adj meg összeget.'); api(`/market/listings/${el.dataset.id}/offers`,{method:'POST',body:{characterId:LIVE.char.id,amount:String(a),...(f.msg?{message:f.msg}:{})}}).then(()=>{ closeModal(); toast('Ajánlat elküldve.'); L2.mk=null; render(); }).catch(e=>mErr(errOf(e))); return false; }}],{icon:'tag'});
A.lDecide = el => { const k=el.dataset.k; const run=()=>api(`/market/offers/${el.dataset.id}`,{method:'POST',body:{characterId:LIVE.char.id,decision:k}}).then(()=>{ closeModal(); toast({ACCEPT:'Ajánlat elfogadva – az adásvétel megtörtént.',REJECT:'Ajánlat elutasítva.',WITHDRAW:'Ajánlat visszavonva.'}[k], k==='ACCEPT'?'ok':'info'); Object.assign(L2,{v:null,p:null,inv:null,mk:null}); reload(); }).catch(e=>{ closeModal(); toast(errOf(e),'bad'); });
  if(k==='ACCEPT') confirmBox('Ajánlat elfogadása', `Elfogadod az ajánlatot <b>${money(N(el.dataset.p))}</b> összegben? A vagyontárgy azonnal a vevőé lesz.`, ()=>{ run(); return false; }); else run(); };
A.lOffersOf = async el => { let l; try{ l=await api(`/market/listings/${el.dataset.id}?${cidQ()}`); }catch(e){ return toast(errOf(e),'bad'); }
  modal('Ajánlatok – '+l.title, (l.offers||[]).map(o=>`<div class="row" style="padding:10px 0;border-bottom:1px solid var(--line2)"><div style="flex:1"><b>${esc(o.buyer)}</b><div class="hint" style="margin:2px 0 0">${new Date(o.at).toLocaleString('hu-HU')}${o.message?` · „${esc(o.message)}”`:''}</div></div><b style="margin-right:8px">${money(N(o.amount))}</b>${o.status==='PENDING'?`<button class="btn sm green" data-a="lDecide" data-id="${o.id}" data-k="ACCEPT" data-p="${o.amount}">Elfogad</button><button class="btn sm red" data-a="lDecide" data-id="${o.id}" data-k="REJECT">Elutasít</button>`:`<span class="tag">${o.status}</span>`}</div>`).join('')||'<div class="empty">Még nem érkezett ajánlat.</div>',
    [{t:'Bezárás',fn:()=>true}],{icon:'tag',wide:true}); };

/* ---------------- BUDAPEST TÉRKÉP (adatbázisból) ---------------- */
const LT = { own:{n:'Saját / bérelt ingatlanok',c:'#3ddc84',ic:'home',i:'H'}, sale:{n:'Eladó állami ingatlanok',c:'#f2d184',ic:'tag',i:'€'}, priv:{n:'Magántulajdon',c:'#8a909c',ic:'lock',i:'M'},
  bank:{n:'Bank, ATM',c:'#4d8dff',ic:'bank',i:'B'}, pub:{n:'Rendőrség, kórház',c:'#ff4d55',ic:'shieldstar',i:'K'}, svc:{n:'Üzlet, benzinkút, autókereskedés',c:'#36c2d6',ic:'cart',i:'S'},
  work:{n:'Munkahely, raktár, gyár',c:'#e6bd62',ic:'brief',i:'M'}, adm:{n:'Közigazgatás',c:'#b07cff',ic:'flag',i:'Á'} };
function locCat(l){ const p=l.property; if(p){ if(p.ownership==='MINE'||p.ownership==='RENTED_BY_ME') return 'own'; if(p.ownership==='STATE_FOR_SALE') return 'sale'; return 'priv'; }
  return {BANK:'bank',ATM:'bank',POLICE:'pub',HOSPITAL:'pub',FUEL:'svc',DEALERSHIP:'svc',SHOP:'svc',WAREHOUSE:'work',FACTORY:'work',WORKPLACE:'work',ADMIN_AREA:'adm',FIRE_STATION:'pub',COURT:'adm',PRISON:'adm',GOV_OFFICE:'adm'}[l.type]||'work'; }
function liveLocs(){ return (L2.map||[]).map(l=>({...l, c:locCat(l)})); }
const _sendPins=sendPins, _flyTo=flyTo;
sendPins = function(){
  if(!(LIVE.on&&LIVE.me)) return _sendPins();
  if(cur()==='admin'&&ADM.tab==='mapedit'){ const ed=ADM.data.locs||[];
    post({type:'pins',pins:ed.map(l=>({id:l.id,x:l.x,y:l.y,n:l.name,d:`${l.typeHu} · ${l.publicId}${l.status!=='ACTIVE'?' · '+l.status:''}`,k:l.typeHu,c:l.status==='HIDDEN'?'#666':ED_C(l),i:(l.typeHu||'?')[0],area:l.area}))});
    post({type:'draft',points:ED.drawing?ED.area:null}); return; }
  const pins=liveLocs().filter(l=>L2.mapF[l.c]).map(l=>({id:l.id,x:l.x,y:l.y,n:l.name,d:[l.address,l.property&&l.property.price?'Ár: '+money(N(l.property.price)):''].filter(Boolean).join(' · '),k:LT[l.c].n,c:LT[l.c].c,i:LT[l.c].i,area:l.area}));
  if(L2.focus) pins.push({id:'focus',x:L2.focus.x,y:L2.focus.y,n:L2.focus.n,d:L2.focus.d,k:'Kiválasztott hely',c:'#f2d184',i:'★'});
  post({type:'pins',pins}); post({type:'draft',points:null});
};
flyTo = function(id){ if(!(LIVE.on&&LIVE.me)) return _flyTo(id); const l=liveLocs().find(x=>x.id===id); if(l) post({type:'fly',x:l.x,y:l.y,z:16,title:l.name,sub:l.address,kind:l.typeHu}); };
addEventListener('message',e=>{ const d=e.data||{}; if(!(LIVE.on&&LIVE.me)) return;
  if(d.type==='pinClick'&&cur()==='terkep'){ L2.mapSel=d.id; render(); }
  if(d.type==='mapClick'&&cur()==='admin'&&ADM.tab==='mapedit'){
    // új helyszín felvételekor / területrajzoláskor a jelölőre kattintás is koordinátát ad; egyébként a jelölő kijelöli a helyszínt
    if(ED.form&&(!ED.form.publicId||ED.drawing||!d.pin)) edMapClick(d); else if(d.pin) edSelect(d.pin); } });
PAGES_LIVE.terkep = () => {
  if(!need('map')) return hero('Budapest térkép','Betöltés…')+`<div class="grid gside"><div class="panel" style="align-self:start;padding:0"><div id="mapslot" style="height:min(720px,calc(100vh - 140px));min-height:420px"></div></div>${loading()}</div>`;
  const all=liveLocs(), vis=all.filter(l=>L2.mapF[l.c]), sel=all.find(l=>l.id===L2.mapSel);
  const p=sel&&sel.property;
  return hero('Budapest térkép','A NEMESIS hivatalos helyszínei az adatbázisból: ingatlanok, intézmények, szolgáltatások – Budapest 23 kerülete, 2D és 3D nézet.') + `
  <div class="grid gside">
    <div class="panel" style="align-self:start;padding:0"><div id="mapslot" style="height:min(720px,calc(100vh - 140px));min-height:420px"></div></div>
    <div class="grid" style="align-content:start">
      ${sel?`<div class="panel" style="border-color:${LT[sel.c].c}88"><div class="pb" style="padding-top:14px">
        <div style="display:flex;gap:11px;align-items:center"><span style="width:36px;height:36px;border-radius:9px;display:grid;place-items:center;border:1.5px solid ${LT[sel.c].c};color:${LT[sel.c].c}">${I(LT[sel.c].ic)}</span><div><b style="font-size:15px">${esc(sel.name)}</b><div class="hint" style="margin:2px 0 0">${esc(sel.typeHu)} · ${sel.publicId}</div></div><button style="margin-left:auto;color:var(--muted)" data-a="lMapSel" data-id="">${I('x')}</button></div>
        <dl class="kvs"><dt>Cím</dt><dd>${esc(sel.address||'—')}</dd><dt>Település</dt><dd>${esc(sel.settlement)}${sel.district?`, ${esc(sel.district)} kerület`:''}</dd>
          ${p?`<dt>Ingatlan</dt><dd>${esc(p.kindHu)} · ${p.publicId}</dd><dt>Méret</dt><dd>${p.sizeM2} m² · ${p.rooms} szoba</dd><dt>Garázs</dt><dd>${p.garageCapacity} hely</dd>
          <dt>Tulajdon</dt><dd>${{MINE:'<span class="tag g">Saját</span>',RENTED_BY_ME:'<span class="tag b">Általad bérelt</span>',PRIVATE:'<span class="tag">Magántulajdon</span>',STATE_FOR_SALE:'<span class="tag y">Állami – eladó</span>',STATE:'<span class="tag">Állami</span>'}[p.ownership]}</dd>
          ${p.price?`<dt>Vételár</dt><dd class="pos">${money(N(p.price))}</dd>`:''}`:''}</dl>
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
          <button class="btn sm" data-a="lMapFly" data-id="${sel.id}">${I('pin')}Mutasd</button>
          ${p&&p.ownership==='STATE_FOR_SALE'?`<button class="btn sm gold" data-a="lBuyProp" data-id="${p.publicId}" data-p="${p.price}" data-n="${esc(sel.name+' – '+sel.address)}">${I('cart')}Megvásárlom</button>`:''}
          ${p&&(p.ownership==='MINE'||p.ownership==='RENTED_BY_ME')?`<a class="btn sm" href="#ingatlanok">${I('home')}Ingatlanaim</a>`:''}
        </div>
      </div></div>`:''}
      <div class="panel"><div class="ph">${I('layers','gi')} Rétegek</div><div class="pb">
        ${Object.entries(LT).map(([k,c])=>`<label class="chk"><input type="checkbox" data-a="lMapF" data-k="${k}" ${L2.mapF[k]?'checked':''}><span style="color:${c.c}">${I(c.ic)}</span>${c.n}<span class="tag" style="margin-left:auto">${all.filter(l=>l.c===k).length}</span></label>`).join('')}
        <div class="hint">Más játékosok ingatlanjainál csak a „Magántulajdon” jelzés látszik – a tulajdonos kiléte nem nyilvános.</div>
      </div></div>
      <div class="panel"><div class="ph">${I('list','gi')} Helyszínek <span class="cnt" style="background:#2a2f39">${vis.length}</span></div><div class="mplist">
        ${vis.map(l=>`<button class="mpi ${L2.mapSel===l.id?'on':''}" data-a="lMapSel" data-id="${l.id}"><span class="c" style="color:${LT[l.c].c}">${I(LT[l.c].ic)}</span><div><b>${esc(l.name)}</b><small>${esc(l.address||l.typeHu)}</small></div>${l.property&&l.property.price?`<small style="margin-left:auto;white-space:nowrap">${money(N(l.property.price))}</small>`:''}</button>`).join('')}
      </div></div>
    </div>
  </div>`;
};
AFTER.terkep_live = () => { if(L2.focus&&mapReady){ const f=L2.focus; sendPins(); post({type:'fly',x:f.x,y:f.y,z:16,title:f.n,sub:f.d,kind:'Kiválasztott hely'}); L2.focus=null; } else sendPins(); };
A.lMapSel = el => { L2.mapSel=el.dataset.id||null; render(); if(L2.mapSel) flyTo(L2.mapSel); };
A.lMapFly = el => flyTo(el.dataset.id);
A.lMapF = el => { L2.mapF[el.dataset.k]=el.checked?1:0; render(); sendPins(); };

/* ---------------- OWNER CONTROL CENTER ---------------- */
const ED = { cur:null, drawing:false, area:[], form:null };
const ED_C = l => ({PROPERTY:'#3ddc84',APARTMENT:'#3ddc84',GARAGE:'#3ddc84',SHOP:'#36c2d6',BANK:'#4d8dff',ATM:'#4d8dff',POLICE:'#ff4d55',HOSPITAL:'#ff4d55',FIRE_STATION:'#ff4d55',COURT:'#b07cff',PRISON:'#b07cff',GOV_OFFICE:'#b07cff',FUEL:'#36c2d6',DEALERSHIP:'#36c2d6',WAREHOUSE:'#e6bd62',FACTORY:'#e6bd62',WORKPLACE:'#e6bd62',ADMIN_AREA:'#b07cff'})[l.type]||'#f2d184';
// FIGYELEM (CORE 12.1): a v és a sub HTML-ként kerül be (több hívó szándékosan formázott HTML-t ad át) – szerverről jövő szöveget a hívó esc()-pel adjon át!
const stat=(ic,n,v,sub)=>`<div class="panel stat"><small>${I(ic)}${n}</small><b>${v}</b>${sub?`<em>${sub}</em>`:''}</div>`;
function ownerBody(d){ const o=d.owner; if(!o) return loading();
  const pct=v=>v==null?'—':`${v>0?'+':''}${String(v).replace('.',',')}%`;
  return `<div class="sec-t">Népesség</div><div class="grid g4">${stat('users','Regisztrált felhasználók',fmt(o.population.users))+stat('check','Elfogadott whitelist',fmt(o.population.whitelistApproved),`${o.population.whitelistPending} elbírálás alatt`)+stat('user','Aktív karakterek',fmt(o.population.activeCharacters))+stat('dot','Online felhasználók (15 perc)',fmt(o.population.onlineUsers))}</div>
  <div class="sec-t" style="margin-top:16px">Pénzügyek (NFt)</div><div class="grid g4">${stat('coins','Kibocsátott pénzmennyiség',money(N(o.money.moneySupply)))+stat('wallet','Forgalomban (játékosoknál)',money(N(o.money.circulation)))+stat('bank','Teljes banki egyenleg',money(N(o.money.bankTotal)))+stat('cash','Teljes készpénzállomány',money(N(o.money.cashTotal)))}</div>
  <div class="grid g4 mt">${stat('building','Államkassza',money(N(o.money.treasury)))+stat('chart','Adóbevétel',money(N(o.money.taxRevenue)))+stat('trend','Gazdasági növekedés (napi)',pct(o.macro.growthPercentDay),'forgalomban lévő pénz változása')+stat('alert','Infláció (közelítés, 30 nap)',pct(o.macro.inflationProxyPercent30d),esc(o.macro.inflationMethod))}</div>
  <div class="sec-t" style="margin-top:16px">Vagyon és tevékenység</div><div class="grid g4">${stat('brief','Munkanélküliség',o.macro.unemploymentPercent==null?'—':String(o.macro.unemploymentPercent).replace('.',',')+'%','aktív karakterek között')+stat('layers','Bejegyzett vállalkozások',o.assets.businesses==null?'—':o.assets.businesses,esc(o.assets.businessesNote))+stat('home','Ingatlanok',fmt(o.assets.properties),`${o.assets.propertiesOwned} magántulajdonban · ${o.assets.activeLeases} bérlet`)+stat('car','Járművek',fmt(o.assets.vehicles),`${o.assets.activeListings} aktív hirdetés a piactéren`)}</div>
  <div class="grid g4 mt">${stat('swap','Tranzakciók (összes)',fmt(N(o.transactions.total)),`${o.transactions.last24h} az elmúlt 24 órában`)+stat('gear','Szerverterhelés',o.server.loadAvg.map(x=>x.toFixed(2)).join(' / '),`${o.server.cpus} CPU · ${o.server.processRssMb} MB · ${Math.round(o.server.uptimeSec/3600)} óra üzemidő`)+stat('shieldc','Adatbázis állapota',o.database.ok&&o.database.redisOk?'<span class="pos">Rendben</span>':'<span class="neg">HIBA</span>',`${(N(o.database.sizeBytes)/1048576).toFixed(1)} MB · ${o.database.connections} kapcsolat`)+stat('shield','Biztonsági események (24 óra)',fmt(o.security.events24h),'sikertelen belépés, token-visszaélés, kitiltás')}</div>
  <div class="hint" style="margin-top:10px">Frissítve: ${new Date(o.generatedAt).toLocaleString('hu-HU')} · minden adat valós idejű lekérdezés az adatbázisból.</div>`; }
function settingsBody(d){ const s=d.settings; if(!s) return loading(); const groups=[...new Set(s.map(x=>x.group))]; const ed=can('settings.edit');
  return `<p class="hint" style="margin:0 0 12px">Minden módosítás indoklással, időbélyeggel és a módosító nevével kerül a megváltoztathatatlan előzménynaplóba. Játékosegyenleg közvetlenül nem írható át – korrekció csak főkönyvi tétellel (juttatás/terhelés) lehetséges.</p>
  ${groups.map(g=>`<div class="panel" style="margin-bottom:12px"><div class="ph">${I('gear','gi')} ${esc(g)}</div><div style="overflow:auto"><table class="tbl"><tbody>${s.filter(x=>x.group===g).map(x=>`<tr><td><b>${esc(x.label)}</b>${x.help?`<div class="hint" style="margin:2px 0 0">${esc(x.help)}</div>`:''}</td>
    <td class="r nw" style="font-weight:700">${x.kind==='json'?Object.entries(x.value).map(([k,v])=>`${esc(k)}: ${fmt(v)}`).join('<br>'):x.unit==='bp'?`${(x.value/100).toLocaleString('hu-HU')}% <span class="hint">(${x.value} bp)</span>`:x.unit==='NFt'?money(x.value):fmt(x.value)}</td>
    <td class="nw">${x.isDefault?'<span class="tag">alapérték</span>':`<span class="tag y">módosítva ${fd(x.updatedAt)}</span>`}</td><td class="r">${ed?`<button class="btn sm" data-a="admSet" data-k="${x.key}">${I('edit')}Módosítás</button>`:''}</td></tr>`).join('')}</tbody></table></div></div>`).join('')}
  ${can('taxes.run')?`<div class="panel" style="margin-bottom:12px"><div class="ph">${I('file','gi')} Adóbeszedés</div><div class="pb" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input class="inp" style="width:140px" id="taxPer" value="${new Date().toISOString().slice(0,7)}"><button class="btn" data-a="admTax" data-k="PROPERTY">${I('home')}Ingatlanadó beszedése</button><button class="btn" data-a="admTax" data-k="VEHICLE">${I('car')}Gépjárműadó beszedése</button><span class="hint">Havonta egyszer; ismételt futtatás nem terhel kétszer.</span></div></div>`:''}
  <div class="panel"><div class="ph">${I('clock','gi')} Módosítási előzmények</div><div style="overflow:auto"><table class="tbl"><thead><tr><th>Időpont</th><th>Beállítás</th><th>Régi</th><th>Új</th><th>Indoklás</th><th>Módosító</th></tr></thead><tbody>${(d.setHist||[]).map(h=>`<tr><td class="nw">${new Date(h.created_at).toLocaleString('hu-HU')}</td><td>${esc((s.find(x=>x.key===h.key)||{}).label||h.key)}</td><td>${esc(JSON.stringify(h.old_value))}</td><td><b>${esc(JSON.stringify(h.new_value))}</b></td><td>${esc(h.reason)}</td><td>${esc(h.username)}</td></tr>`).join('')||'<tr><td colspan="6" class="empty">Még nem módosult beállítás.</td></tr>'}</tbody></table></div></div>`; }
function suspBody(d){ const s=d.susp; if(!s) return loading();
  return `<p class="hint" style="margin:0 0 12px">Automatikus jelzések az elmúlt ${s.hours} órából. Küszöb: ${money(N(s.threshold))} (Gazdasági szabályozás → Gyanús tranzakció küszöb).</p>
  <div class="panel"><div class="ph">${I('alert','gi')} Küszöb feletti mozgások</div><div style="overflow:auto"><table class="tbl"><thead><tr><th>Időpont</th><th>Típus</th><th>Jogcím</th><th>Karakter</th><th class="r">Összeg</th><th></th></tr></thead><tbody>${s.largeMovements.map(r=>`<tr><td class="nw">${new Date(r.created_at).toLocaleString('hu-HU')}</td><td>${esc(r.type)}</td><td>${esc(r.reason)}</td><td>${esc(r.public_id||'')}</td><td class="r nw"><b>${money(N(r.amount))}</b></td><td>${r.newCharacter?'<span class="tag o">Új karakter</span>':''}</td></tr>`).join('')||'<tr><td colspan="6" class="empty">Nincs jelzés.</td></tr>'}</tbody></table></div></div>
  <div class="grid g2 mt"><div class="panel"><div class="ph">${I('swap','gi')} Sűrű utalások (1 óra, ≥20 db)</div><div class="pb">${s.bursts.map(b=>`<div class="row">${esc(b.public_id)}<b>${b.n} utalás · ${money(N(b.total))}</b></div>`).join('')||'<div class="empty">Nincs jelzés.</div>'}</div></div>
  <div class="panel"><div class="ph">${I('tag','gi')} Katalógusár alatti járműeladások (&lt;20%)</div><div class="pb">${s.underpricedSales.map(u=>`<div class="row">${esc(u.public_id)} · ${esc(u.seller)} → ${esc(u.buyer||'')}<b>${money(N(u.price))} / ${money(N(u.catalog))}</b></div>`).join('')||'<div class="empty">Nincs jelzés.</div>'}</div></div></div>`; }
function mapEditBody(d){ const ls=d.locs; if(!ls) return loading(); const f=ED.form;
  const TY=d.types||{};
  return `<div class="grid gside">
    <div class="panel" style="align-self:start;padding:0"><div id="mapslot" style="height:min(680px,calc(100vh - 200px));min-height:420px"></div></div>
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="ph">${I('edit','gi')} ${f?(f.publicId?'Helyszín szerkesztése – '+f.publicId:'Új helyszín'):'Térképszerkesztő'}</div><div class="pb">
      ${f?`<div class="hint" style="margin:0 0 8px">${ED.drawing?'<b style="color:var(--gold2)">Területhatár rajzolása:</b> kattints a térképre a sarokpontokhoz.':'Kattints a térképre a koordináta megadásához – a kerület és az utca automatikusan kitöltődik.'}</div>
        <label class="fl">Típus</label><select class="sel" id="edType">${Object.entries(TY).map(([k,n])=>`<option value="${k}" ${f.type===k?'selected':''}>${esc(n)}</option>`).join('')}</select>
        <label class="fl">Magyar név</label><input class="inp" id="edName" value="${esc(f.name||'')}" maxlength="120">
        <label class="fl">Cím</label><input class="inp" id="edAddr" value="${esc(f.address||'')}" maxlength="200">
        <div class="grid g2" style="gap:8px"><div><label class="fl">Település</label><input class="inp" id="edSet" value="${esc(f.settlement||'Budapest')}"></div><div><label class="fl">Kerület</label><input class="inp" id="edDist" value="${esc(f.district||'')}" placeholder="pl. XIII."></div></div>
        <div class="row" style="margin-top:8px">${I('pin')}Koordináta<b id="edXY">${f.x!=null?`X ${f.x} · Y ${f.y}`:'– kattints a térképre –'}</b></div>
        <div class="row">${I('layers')}Területhatár<b>${ED.area.length>2?ED.area.length+' pont':'nincs'}</b></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">${ED.drawing?`<button class="btn sm gold" data-a="edDraw" data-k="done">${I('check')}Kész</button><button class="btn sm" data-a="edDraw" data-k="undo">Utolsó pont törlése</button>`:`<button class="btn sm" data-a="edDraw" data-k="start">${I('edit')}Terület rajzolása</button>`}${ED.area.length?`<button class="btn sm red" data-a="edDraw" data-k="clear">${I('trash')}Terület törlése</button>`:''}</div>
        <div class="grid g2" style="gap:8px"><div><label class="fl">Állapot</label><select class="sel" id="edStat">${[['ACTIVE','Aktív'],['CLOSED','Zárva'],['HIDDEN','Rejtett']].map(([k,n])=>`<option value="${k}" ${f.status===k?'selected':''}>${n}</option>`).join('')}</select></div><div><label class="fl">Láthatóság</label><select class="sel" id="edVis">${[['PUBLIC','Nyilvános'],['STAFF','Csak személyzet']].map(([k,n])=>`<option value="${k}" ${f.visibility===k?'selected':''}>${n}</option>`).join('')}</select></div></div>
        <label class="fl">Jogosultság (később: frakció / munkahely)</label><input class="inp" id="edPerm" value="${esc(f.requiredPermission||'')}" placeholder="pl. faction.police">
        <label class="chk" style="margin-top:10px"><input type="checkbox" id="edIsProp" ${f.property?'checked':''} data-a="edProp"> Megvásárolható / bérelhető ingatlan</label>
        ${f.property?`<div class="grid g2" style="gap:8px">
          <div><label class="fl">Ár (NFt)</label><input class="inp" id="edPPrice" value="${esc(String(f.property.listPrice||''))}" inputmode="numeric"></div>
          <div><label class="fl">Ingatlantípus</label><select class="sel" id="edPKind">${[['HOUSE','Ház'],['APARTMENT','Lakás'],['GARAGE','Garázs'],['COMMERCIAL','Üzlethelyiség']].map(([k,n])=>`<option value="${k}" ${f.property.kind===k?'selected':''}>${n}</option>`).join('')}</select></div>
          <div><label class="fl">Szobák</label><input class="inp" id="edPRooms" type="number" value="${f.property.rooms??1}"></div><div><label class="fl">Alapterület (m²)</label><input class="inp" id="edPSize" type="number" value="${f.property.sizeM2??50}"></div>
          <div><label class="fl">Garázshely</label><input class="inp" id="edPGar" type="number" value="${f.property.garageCapacity??0}"></div><div><label class="fl">Tároló (kg)</label><input class="inp" id="edPSto" type="number" value="${f.property.storageKg??200}"></div>
          <div><label class="fl">Havi rezsi (NFt)</label><input class="inp" id="edPUtil" value="${esc(String(f.property.utilitiesMonthly??'0'))}"></div><div><label class="fl">Államilag eladó</label><select class="sel" id="edPSale"><option value="1" ${f.property.forSale!==false?'selected':''}>Igen</option><option value="0" ${f.property.forSale===false?'selected':''}>Nem</option></select></div>
        </div>${f.ownerLabel?`<div class="row">${I('user')}Tulajdonos<b>${esc(f.ownerLabel)}</b></div>`:''}`:''}
        <label class="fl">Indoklás (előzményekhez${f.publicId?', kötelező':''})</label><input class="inp" id="edReason" maxlength="300">
        <div class="err" id="edErr"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn gold" data-a="edSave">${I('check')}Mentés</button><button class="btn" data-a="edCancel">Mégse</button>${f.publicId?`<button class="btn" data-a="edHist">${I('clock')}Előzmények</button><button class="btn red" data-a="edDel">${I('trash')}Törlés</button>`:''}</div>`
      :`<button class="btn gold blk" data-a="edNew">${I('plus')}Új helyszín létrehozása</button><div class="hint">Válassz helyszínt a listából vagy kattints egy jelölőre a térképen a szerkesztéshez. A térképi adatok az adatbázisban élnek, minden módosítás naplózott.</div>`}
      </div></div>
      <div class="panel"><div class="ph">${I('list','gi')} Helyszínek <span class="cnt" style="background:#2a2f39">${ls.length}</span></div><div style="padding:8px 12px"><input class="inp" id="edQ" placeholder="Szűrés név, cím, azonosító…" value="${esc(ADM.edQ||'')}" data-enter="edFilter"></div><div class="mplist" style="max-height:420px">
        ${ls.filter(l=>!ADM.edQ||(l.name+' '+l.address+' '+l.publicId+' '+l.typeHu).toLowerCase().includes(ADM.edQ.toLowerCase())).map(l=>`<button class="mpi ${ED.form&&ED.form.id===l.id?'on':''}" data-a="edPick" data-id="${l.id}"><span class="c" style="color:${ED_C(l)}">${I(l.property?'home':'pin')}</span><div><b>${esc(l.name)}</b><small>${l.publicId} · ${esc(l.typeHu)} · ${esc(l.address||'')}</small></div>${l.status!=='ACTIVE'?`<small class="tag">${l.status}</small>`:''}</button>`).join('')}
      </div></div>
    </div></div>`; }
function edReadForm(){ const f=ED.form; if(!f) return; const v=id=>($(id)||{}).value;
  Object.assign(f,{type:v('#edType'),name:v('#edName'),address:v('#edAddr'),settlement:v('#edSet'),district:v('#edDist'),status:v('#edStat'),visibility:v('#edVis'),requiredPermission:v('#edPerm'),reason:v('#edReason')});
  if(f.property) Object.assign(f.property,{listPrice:String(parseAmt(v('#edPPrice'))||0),kind:v('#edPKind'),rooms:+v('#edPRooms'),sizeM2:+v('#edPSize'),garageCapacity:+v('#edPGar'),storageKg:+v('#edPSto'),utilitiesMonthly:String(parseAmt(v('#edPUtil'))||0),forSale:v('#edPSale')==='1'}); }
function edSelect(id){ const l=(ADM.data.locs||[]).find(x=>x.id===id); if(!l) return;
  ED.form={id:l.id,publicId:l.publicId,type:l.type,name:l.name,address:l.address,settlement:l.settlement,district:l.district,x:l.x,y:l.y,status:l.status,visibility:l.visibility,requiredPermission:'',
    property:l.property?{listPrice:l.property.value,kind:l.property.kind,rooms:l.property.rooms,sizeM2:l.property.sizeM2,garageCapacity:l.property.garageCapacity,storageKg:undefined,forSale:l.property.ownership==='STATE_FOR_SALE'}:null, ownerLabel:l.property&&l.property.owner};
  ED.area=Array.isArray(l.area)?l.area.slice():[]; ED.drawing=false; render(); post({type:'fly',x:l.x,y:l.y,z:15,title:l.name,sub:l.address,kind:l.typeHu}); }
function edMapClick(d){ if(!ED.form) return; edReadForm();
  if(ED.drawing){ ED.area.push([d.x,d.y]); post({type:'draft',points:ED.area}); render(); return; }
  Object.assign(ED.form,{x:d.x,y:d.y}); if(d.ker){ ED.form.district=d.ker; ED.form.settlement='Budapest'; } else if(d.near) ED.form.settlement=d.near;
  if(d.road&&(!ED.form.address||ED.form.autoAddr)){ ED.form.address=`${d.ker?d.ker+' kerület, ':''}${d.road} `; ED.form.autoAddr=1; }
  render(); }
A.edNew = () => { ED.form={type:'APARTMENT',name:'',address:'',settlement:'Budapest',district:'',x:null,y:null,status:'ACTIVE',visibility:'PUBLIC',property:{listPrice:'25000000',kind:'APARTMENT',rooms:2,sizeM2:60,garageCapacity:0,storageKg:200,utilitiesMonthly:'25000',forSale:true}}; ED.area=[]; ED.drawing=false; render(); };
A.edPick = el => edSelect(el.dataset.id);
A.edCancel = () => { ED.form=null; ED.area=[]; ED.drawing=false; render(); sendPins(); };
A.edProp = el => { edReadForm(); ED.form.property=el.checked?{listPrice:'25000000',kind:'APARTMENT',rooms:2,sizeM2:60,garageCapacity:0,storageKg:200,utilitiesMonthly:'25000',forSale:true}:null; render(); };
A.edDraw = el => { edReadForm(); const k=el.dataset.k; if(k==='start'){ ED.drawing=true; ED.area=[]; } if(k==='done') ED.drawing=false; if(k==='undo') ED.area.pop(); if(k==='clear'){ ED.area=[]; ED.drawing=false; } render(); sendPins(); };
A.edFilter = () => { ADM.edQ=($('#edQ')||{}).value||''; render(); };
A.edSave = async () => { edReadForm(); const f=ED.form; const err=m=>{ const e=$('#edErr'); if(e) e.textContent=m; };
  if(f.x==null) return err('Kattints a térképre a helyszín koordinátájához.'); if((f.name||'').trim().length<2) return err('Adj meg nevet.');
  if(f.area&&ED.area.length&&ED.area.length<3) return err('A területhatárhoz legalább 3 pont kell.');
  const body={type:f.type,name:f.name.trim(),address:(f.address||'').trim(),settlement:f.settlement||'Budapest',district:f.district||null,x:+f.x,y:+f.y,area:ED.area.length>2?ED.area:null,status:f.status,visibility:f.visibility,requiredPermission:f.requiredPermission||null};
  if(f.property){ body.property={...f.property}; if(body.property.storageKg===undefined||isNaN(body.property.storageKg)) delete body.property.storageKg; }
  try{
    if(f.publicId){ if((f.reason||'').trim().length<3) return err('A módosítás indoklása kötelező.'); body.reason=f.reason.trim(); delete body.type; await api('/admin/map/locations/'+f.publicId,{method:'PATCH',body:{...body,type:f.type}}); toast('Helyszín módosítva.'); }
    else { if(f.reason) body.reason=f.reason.trim(); const r=await api('/admin/map/locations',{method:'POST',body}); toast(`Helyszín létrehozva: ${r.publicId}`); }
    ED.form=null; ED.area=[]; ED.drawing=false; L2.map=null; await admLoad(); sendPins();
  }catch(e){ err(errOf(e)); } };
A.edDel = () => { const f=ED.form; modal('Helyszín törlése', `<p style="color:#d3d6dc"><b>${esc(f.name)}</b> (${f.publicId}) eltűnik a térképről. Magántulajdonú ingatlan nem törölhető. Az előzmények megmaradnak.</p><label class="fl">Indoklás</label><input class="inp" name="reason"><div class="err"></div>`,
  [{t:'Mégse',fn:()=>true},{t:'Törlés',cls:'red',fn:()=>{ const r=mForm().reason; api(`/admin/map/locations/${f.publicId}?reason=${encodeURIComponent(r||'')}`,{method:'DELETE'}).then(()=>{ closeModal(); toast('Helyszín törölve.','info'); ED.form=null; L2.map=null; admLoad().then(sendPins); }).catch(e=>mErr(errOf(e))); return false; }}],{icon:'trash'}); };
A.edHist = async () => { let h; try{ h=await api(`/admin/map/locations/${ED.form.publicId}/history`); }catch(e){ return toast(errOf(e),'bad'); }
  modal('Szerkesztési előzmények – '+ED.form.publicId, `<table class="tbl"><thead><tr><th>Időpont</th><th>Művelet</th><th>Szerkesztő</th><th>Indoklás</th><th>Változás</th></tr></thead><tbody>${h.map(x=>`<tr><td class="nw">${new Date(x.created_at).toLocaleString('hu-HU')}</td><td>${{CREATE:'Létrehozás',UPDATE:'Módosítás',DELETE:'Törlés'}[x.action]||x.action}</td><td>${esc(x.username||'')}</td><td>${esc(x.reason||'')}</td><td style="font-size:11.5px;max-width:320px;word-break:break-word">${esc(JSON.stringify(x.changes)).slice(0,400)}</td></tr>`).join('')}</tbody></table>`,[{t:'Bezárás',fn:()=>true}],{icon:'clock',wide:true}); };
A.admSet = el => { const s=ADM.data.settings.find(x=>x.key===el.dataset.k);
  modal('Beállítás módosítása – '+s.label, `${s.kind==='json'?`<label class="fl">Munkakör: órabér (NFt) – soronként „Munkakör: összeg”</label><textarea class="ta" name="val" style="min-height:160px">${Object.entries(s.value).map(([k,v])=>`${k}: ${v}`).join('\n')}</textarea>`
    :`<label class="fl">Új érték${s.unit?` (${s.unit==='bp'?'bázispont, 100 bp = 1%':s.unit})`:''}${s.min!=null?` – ${fmt(s.min)} … ${fmt(s.max)}`:''}</label><input class="inp" name="val" value="${s.value}" inputmode="numeric">`}
    <label class="fl">Indoklás (kötelező, naplózva)</label><input class="inp" name="reason" maxlength="300"><div class="err"></div>`,
    [{t:'Mégse',fn:()=>true},{t:'Mentés',cls:'gold',fn:()=>{ const f=mForm(); let value;
      if(s.kind==='json'){ value={}; for(const line of f.val.split('\n')){ const m=line.match(/^\s*(.+?)\s*:\s*([\d\s]+)\s*$/); if(m) value[m[1]]=parseInt(m[2].replace(/\s/g,''),10); else if(line.trim()) return mErr('Hibás sor: '+line); } }
      else value=parseInt(String(f.val).replace(/\s/g,''),10);
      api('/admin/settings/'+s.key,{method:'PATCH',body:{value,reason:f.reason}}).then(()=>{ closeModal(); toast('Beállítás mentve és naplózva.'); admLoad(); }).catch(e=>mErr(errOf(e))); return false; }}],{icon:'gear'}); };
A.admTax = el => { const per=($('#taxPer')||{}).value; confirmBox(el.dataset.k==='PROPERTY'?'Ingatlanadó beszedése':'Gépjárműadó beszedése', `Időszak: <b>${esc(per)}</b>. Minden tulajdonos bankszámlájáról a havi adó a NAV számlájára kerül. Ismételt futtatás nem terhel kétszer.`, ()=>{
  api('/admin/taxes/run',{method:'POST',body:{kind:el.dataset.k,period:per}}).then(r=>{ closeModal(); toast(`Beszedve: ${r.charged} tétel, ${money(N(r.total))}${r.alreadyCharged?` · korábban már: ${r.alreadyCharged}`:''}${r.arrears.length?` · hátralék: ${r.arrears.length}`:''}`, r.arrears.length?'info':'ok'); }).catch(e=>{ closeModal(); toast(errOf(e),'bad'); }); return false; }); };
A.admDossier = async el => { let d; try{ d=await api(`/admin/players/${el.dataset.id}/dossier`); }catch(e){ return toast(errOf(e),'bad'); }
  const u=d.user;
  modal('Játékos adatlap – '+u.username, `<div class="hint" style="margin:0 0 10px">${I('shield')} Érzékeny adat: a megtekintés naplózva lett.</div>
    <dl class="kvs"><dt>E-mail</dt><dd>${esc(u.email)}</dd><dt>Szerepkör</dt><dd>${ROLE_HU[u.role]}</dd><dt>2FA</dt><dd>${u.totp_enabled?'Bekapcsolva':'Nincs'}</dd><dt>Regisztrált</dt><dd>${fd(u.created_at)}</dd><dt>Utolsó belépés</dt><dd>${u.last_login_at?new Date(u.last_login_at).toLocaleString('hu-HU'):'—'}</dd></dl>
    ${d.characters.map(c=>`<div class="panel" style="margin-top:12px"><div class="ph">${I('user','gi')} ${esc(c.name)} <span class="sub">· ${c.id} · ${c.status} · ${esc(c.job)}</span><b style="margin-left:auto">${money(N(c.netWorth))}</b></div><div class="pb">
      <div class="grid g3" style="gap:8px">${c.accounts.map(a=>`<div class="row">${{CASH:'Készpénz',CHECKING:'Bankszámla',SAVINGS:'Megtakarítás'}[a.kind]||a.kind}${a.frozen?' <span class="tag r">zárolt</span>':''}<b>${money(N(a.balance))}</b></div>`).join('')}</div>
      <div class="hint">Járművek: ${c.vehicles.map(v=>`${esc(v.name)} (${esc(v.plate)})`).join(', ')||'—'}<br>Ingatlanok: ${c.properties.map(p=>`${esc(p.name)} (${p.id})`).join(', ')||'—'}<br>Tárgyak: ${c.items.stacks} köteg, ${money(N(c.items.value))}</div></div></div>`).join('')}
    <div class="sec-t" style="margin-top:14px">Utolsó tranzakciók</div><div style="max-height:220px;overflow:auto"><table class="tbl"><tbody>${d.transactions.slice(0,40).map(t=>`<tr><td class="nw">${new Date(t.created_at).toLocaleString('hu-HU')}</td><td>${esc(t.reason)}</td><td class="r nw ${N(t.amount)>=0?'pos':'neg'}">${money(N(t.amount))}</td></tr>`).join('')||'<tr><td class="empty">—</td></tr>'}</tbody></table></div>
    <div class="sec-t" style="margin-top:14px">Tulajdonosi előzmények</div><div class="hint">${d.ownershipHistory.length} bejegyzés</div>
    <div class="sec-t" style="margin-top:14px">Figyelmeztetések / kitiltások</div><div class="hint">${d.warnings.length} figyelmeztetés · ${d.bans.length} kitiltás</div>
    <div class="sec-t" style="margin-top:14px">Biztonsági események</div><div style="max-height:160px;overflow:auto">${d.securityEvents.map(s=>`<div class="hint" style="margin:3px 0">${new Date(s.created_at).toLocaleString('hu-HU')} · ${esc(s.action)} · ${esc(s.ip||'')}</div>`).join('')||'<div class="hint">—</div>'}</div>
    ${can('whitelist.revoke')&&u.role==='PLAYER'?`<label class="fl" style="margin-top:14px">Whitelist visszavonásának indoklása</label><input class="inp" name="reason"><div class="err"></div>`:''}`,
    [{t:'Bezárás',fn:()=>true},...(can('whitelist.revoke')&&u.role==='PLAYER'?[{t:'Whitelist visszavonása',cls:'red',fn:()=>{ api(`/admin/users/${u.id}/whitelist-revoke`,{method:'POST',body:{reason:mForm().reason}}).then(()=>{ closeModal(); toast('Whitelist visszavonva, a karakterek zárolva.','info'); admLoad(); }).catch(e=>mErr(errOf(e))); return false; }}]:[])],{icon:'user',wide:true}); };

AFTER.admin = () => { if(ADM.tab==='mapedit'&&ADM.data.locs){ ensureMap(); requestAnimationFrame(placeMap); setTimeout(placeMap,120); setTimeout(sendPins,150);
  const slot=$('#mapslot'); if(slot){ const ro=new ResizeObserver(()=>{ if(!slot.isConnected) return ro.disconnect(); placeMap(); }); ro.observe(slot); } } };
/* =========================================================
   CORE ENGINE 3.0 – ÉLŐ GAZDASÁG (valódi API, demóadat nélkül)
   Vállalkozásaim · Céges pénzügyek · Raktár & gyártás · Fuvarozás · Munkahelyem · Állásportál
   Üzletek · Hitelek · Adózás · Gazdasági statisztikák · Ügyintézés (gazdasági modulok) · Owner: Élő gazdaság
   ========================================================= */
Object.assign(TYPE_HU,{CAPITAL:'Tőkebefizetés',BUSINESS_TRANSFER:'Céges átvezetés',PAYROLL:'Bérfizetés',STATE_SALARY:'Állami bér',IMPORT:'Nyersanyag-beszerzés',PRODUCTION:'Gyártási költség',
  WHOLESALE:'Nagykereskedelem',RETAIL:'Bolti vásárlás',SHIPPING_ESCROW:'Fuvardíj letétbe',SHIPPING_PAYOUT:'Áruátvétel / fuvardíj',SHIPPING_REFUND:'Fuvardíj vissza',LOAN_DISBURSE:'Hitelfolyósítás',
  LOAN_REPAY:'Hiteltörlesztés',LATE_FEE:'Késedelmi díj',BANK_CAPITAL:'Banki tőkeemelés',CREDIT_CREATION:'Hitelből teremtett pénz',WRITE_OFF:'Leírás',SUBSIDY:'Állami támogatás',
  PROCUREMENT:'Állami beszerzés',FINE:'Bírság',BUSINESS_SALE:'Cégeladás',DISSOLUTION:'Cégmegszüntetés',FEE:'Díj',RENT:'Bérleti díj',PURCHASE:'Vásárlás',SALE:'Eladás',UTILITY:'Rezsi',INSURANCE:'Biztosítás'});
const SHIP_ST={OPEN:['Nyitott','o'],ACCEPTED:['Elvállalva','b'],IN_TRANSIT:['Úton','y'],DELIVERED:['Leszállítva','b'],RECEIVED:['Átvéve','g'],FAILED:['Meghiúsult','r'],CANCELLED:['Lemondva','']};
const LOAN_ST={ACTIVE:['Aktív','b'],PAID:['Visszafizetve','g'],DEFAULTED:['Nemteljesítő','r'],WRITTEN_OFF:['Leírva','r']};
const INST_ST={DUE:['Esedékes',''],LATE:['Késésben','r'],PAID:['Fizetve','g'],WRITTEN_OFF:['Leírva','r']};
const MOV_HU={IMPORT:'Import',PRODUCTION_OUT:'Gyártás (felhasználás)',PRODUCTION_IN:'Gyártás (késztermék)',SHIPMENT_OUT:'Kiszállítás',SHIPMENT_IN:'Beérkezés',SHIPMENT_RETURN:'Visszáru',SHIPMENT_LOSS:'Szállítási veszteség',RETAIL_SALE:'Bolti eladás',ADJUST:'Korrekció'};
const tg=(a)=>`<span class="tag ${a[1]}">${a[0]}</span>`;
const cid3=()=>LIVE.char.id;
const bp=v=>(N(v)/100).toLocaleString('hu-HU')+'%';
const dt=d=>d?new Date(d).toLocaleString('hu-HU',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
const tbl3=(h,rows,empty='Nincs adat.')=>`<div style="overflow:auto"><table class="tbl"><thead><tr>${h.map(x=>`<th${x.startsWith('>')?' class="r"':''}>${x.replace(/^>/,'')}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.join(''):`<tr><td colspan="${h.length}" class="empty" style="text-align:center;padding:18px">${empty}</td></tr>`}</tbody></table></div>`;
const amt=v=>`<span class="${N(v)>=0?'pos':'neg'}">${N(v)>0?'+':''}${money(N(v))}</span>`;
const fI=(n,l,v='',x='')=>`<label class="fl">${l}</label><input class="inp" name="${n}" value="${esc(v)}" ${x}>`;
const fS=(n,l,opts,v)=>`<label class="fl">${l}</label><select class="sel" name="${n}">${opts.map(([k,t])=>`<option value="${esc(k)}" ${String(k)===String(v)?'selected':''}>${esc(t)}</option>`).join('')}</select>`;
const NA3=m=>`<div class="tag o" style="height:auto;padding:6px 10px;white-space:normal;line-height:1.35">ELÉGTELEN ADAT</div><div class="hint">${esc(m.reason||'')}</div>`;

const L3={ biz:null, sel:null, cur:null, tab:'att', sub:{}, meta:null, free:null, recipes:null, sources:null, types:null, post:null, jobs:null, apps:null, bank:null, prods:null, stats:null, tax:null,
  shops:null, shopSel:null, shopP:null, board:null, forsale:null, jobQ:'', calc:null, ld:{} };
const L3LOAD={
  biz:async()=>{ L3.biz=(await api(`/businesses?characterId=${cid3()}`)).items; if(!L3.biz.find(b=>b.publicId===L3.sel)) L3.sel=(L3.biz[0]||{}).publicId||null; L3.cur=null; L3.sub={}; syncBiz(); },
  cur:async()=>{ L3.cur=L3.sel?await api(`/businesses/${L3.sel}?characterId=${cid3()}`):false; },
  meta:async()=>{ L3.meta=await api('/businesses/meta'); },
  free:async()=>{ L3.free=(await api('/businesses/free-locations')).items; },
  recipes:async()=>{ L3.recipes=(await api('/production/recipes')).items; },
  sources:async()=>{ L3.sources=(await api('/production/sources')).items; },
  types:async()=>{ L3.types=await api('/jobs/types'); },
  post:async()=>{ L3.post=(await api('/jobs/postings'+(L3.jobQ?'?q='+encodeURIComponent(L3.jobQ):''))).items; },
  jobs:async()=>{ L3.jobs=await api(`/jobs/mine?characterId=${cid3()}`); },
  apps:async()=>{ L3.apps=(await api(`/jobs/applications?characterId=${cid3()}`)).items; },
  bank:async()=>{ L3.bank=await api(`/bank/mine?characterId=${cid3()}`); },
  prods:async()=>{ L3.prods=await api('/bank/products'); },
  stats:async()=>{ L3.stats=await api('/stats/overview'); },
  tax:async()=>{ L3.tax=await api(`/stats/taxes?characterId=${cid3()}`); },
  shops:async()=>{ L3.shops=(await api('/shops')).items; },
  shopP:async()=>{ L3.shopP=L3.shopSel?await api(`/shops/${L3.shopSel}/products`):false; },
  board:async()=>{ L3.board=(await api('/shipments/board')).items; },
  forsale:async()=>{ L3.forsale=(await api('/businesses/for-sale')).items; },
};
function need3(...ks){
  const miss=ks.filter(k=>L3[k]==null); const tag=miss.join();
  if(miss.length && !L3.ld[tag]){ L3.ld[tag]=1; (async()=>{ for(const k of miss) await L3LOAD[k](); })().catch(e=>toast(errOf(e),'bad')).finally(()=>{ delete L3.ld[tag]; render(); }); }
  return !miss.length;
}
/** cégfüggő al-adatok (lusta betöltés) */
const SUBP={ tx:()=>`/businesses/${L3.sel}/transactions?characterId=${cid3()}`, mv:()=>`/businesses/${L3.sel}/stock-movements?characterId=${cid3()}`, orders:()=>`/businesses/${L3.sel}/production?characterId=${cid3()}`,
  ships:()=>`/businesses/${L3.sel}/shipments?characterId=${cid3()}`, apps:()=>`/businesses/${L3.sel}/applications?characterId=${cid3()}`, pay:()=>`/businesses/${L3.sel}/payroll?characterId=${cid3()}` };
function sub3(k){ if(L3.sub[k]!==undefined) return L3.sub[k]; L3.sub[k]=null; api(SUBP[k]()).then(r=>{ L3.sub[k]=r; }).catch(e=>{ L3.sub[k]={items:[],error:errOf(e)}; }).finally(()=>render()); return null; }
async function re3(...ks){ for(const k of ks){ if(k==='sub') L3.sub={}; else L3[k]=null; } try{ for(const k of ks) if(k!=='sub'&&L3LOAD[k]) await L3LOAD[k](); await loadEco(); }catch(e){ toast(errOf(e),'bad'); } render(); }
function syncBiz(){ if(L3.biz) S.biz=L3.biz.map(b=>({id:b.publicId,name:b.name,value:Math.round(N(b.balance)*b.shareBps/10000)})); }
/** űrlap-modál: a gomb a futás idejére tiltott; hiba a modálban marad */
function form3(title, body, label, run, icon='edit', wide){
  modal(title, body+'<div class="err" style="margin-top:8px"></div>', [{t:'Mégse',fn:()=>true},{t:label,cls:'gold',fn:()=>{ const f=mForm(); const b=$('#ov [data-mb="1"]'); if(b) b.disabled=true;
    Promise.resolve().then(()=>run(f)).then(msg=>{ closeModal(); if(msg) toast(msg); }).catch(e=>{ if(b) b.disabled=false; mErr(errOf(e)); }); return false; }}],{icon,wide});
}
const P3=(path,body)=>api(path,{method:'POST',body});

/* ---------------- VÁLLALKOZÁSAIM ---------------- */
const BTABS=[['att','Áttekintés','building'],['fin','Céges pénzügyek','coins'],['raktar','Raktár & gyártás','box'],['fuvar','Fuvarozás','route'],['munka','Munkaerő','users'],['bolt','Üzlet','cart']];
PAGES_LIVE.vallalkozasok = () => {
  if(!need3('biz','meta')) return hero('Vállalkozásaim','Betöltés…')+loading();
  const act=`<button class="btn gold" data-a="e3Found">${I('plus')}Vállalkozás alapítása</button><button class="btn" data-a="e3ForSale">${I('tag')}Eladó vállalkozások</button>`;
  if(!L3.biz.length) return hero('Vállalkozásaim','Még nincs vállalkozásod. Egyéni vállalkozás, Bt., Kft. vagy Zrt. – a cég önálló jogi és pénzügyi egység, saját céges számlával.',act)+
    `<div class="panel empty">Alapíts vállalkozást, vagy vásárolj meg egy eladó céget. Az alaptőke a bankszámládról a céges számlára kerül, az alapítási díj az Államkincstárba.</div>`;
  if(!need3('cur')) return hero('Vállalkozásaim',`${L3.biz.length} vállalkozás`,act)+bizTabs()+loading();
  const b=L3.cur;
  return hero('Vállalkozásaim',`${L3.biz.length} vállalkozás · ${esc(b.name)} (${b.publicId}) · ${esc(b.legalFormHu)}`,act)+bizTabs()+
    `<div class="tabs">${BTABS.map(([k,n,ic])=>`<button class="${L3.tab===k?'on':''}" data-a="e3Tab" data-k="${k}">${I(ic)}${n}</button>`).join('')}</div>`+
    (b.status!=='ACTIVE'?`<div class="panel" style="border-color:#ff4d5588;margin-bottom:12px"><div class="pb" style="padding-top:12px">${I('alert')} A vállalkozás állapota: <b>${b.status==='SUSPENDED'?'felfüggesztve':'megszüntetve'}</b> – ügyvezetői műveletek nem végezhetők.</div></div>`:'')+
    ({att:bizAtt,fin:bizFin,raktar:bizStock,fuvar:bizShip,munka:bizWork,bolt:bizShop}[L3.tab]||bizAtt)(b);
};
const bizTabs=()=>L3.biz.length>1?`<div class="tabs">${L3.biz.map(x=>`<button class="${x.publicId===L3.sel?'on':''}" data-a="e3Sel" data-id="${x.publicId}">${esc(x.name)}</button>`).join('')}</div>`:'';
const mgr=b=>b.isManager&&b.status==='ACTIVE';
function bizAtt(b){
  const st=(s)=>b.stock.filter(x=>x.siteId===s.id);
  return `<div class="grid g4">${stat('wallet','Céges számla',money(N(b.account.balance)),esc(b.account.number))+stat('coins','Jegyzett tőke',money(N(b.capital)),esc(b.legalFormHu))+
    stat('trend','Működési eredmény (30 nap)',`<span class="${N(b.finance.operatingProfit)>=0?'pos':'neg'}">${money(N(b.finance.operatingProfit))}</span>`,`bevétel ${money(N(b.finance.income))}`)+stat('box','Készletérték',money(N(b.assets.stockValue)),`tartozás: ${money(N(b.debts.total))}`)}</div>
  <div class="grid g2 mt">
    <div class="panel"><div class="ph">${I('file','gi')} Cégadatlap</div><div class="pb"><dl class="kvs">
      <dt>Cégazonosító</dt><dd>${b.publicId}</dd><dt>Adószám</dt><dd>${esc(b.taxNumber)}</dd><dt>Cégforma</dt><dd>${esc(b.legalFormHu)}</dd>
      <dt>Székhely</dt><dd>${b.hq?esc(b.hq.name+' – '+(b.hq.address||'')):'—'}</dd><dt>Alapítva</dt><dd>${fd(b.createdAt)}</dd><dt>Tevékenység</dt><dd>${(b.activities||[]).map(esc).join(', ')||'—'}</dd>
      <dt>Szerepem</dt><dd>${b.isManager?'<span class="tag y">Ügyvezető</span>':'<span class="tag">Tag</span>'}</dd>${b.salePrice?`<dt>Eladásra kínálva</dt><dd class="pos">${money(N(b.salePrice))}</dd>`:''}</dl></div></div>
    <div class="panel"><div class="ph">${I('users','gi')} Tulajdonosok és részesedés ${mgr(b)?`<button class="more" data-a="e3Shares">${I('swap')}Üzletrész átadása</button>`:''}</div>
      ${tbl3(['Tag','Azonosító','>Részesedés','Szerep',''],b.members.map(m=>`<tr><td><b>${esc(m.name)}</b></td><td>${m.id}</td><td class="r">${bp(m.shareBps)}</td><td>${m.isManager?'<span class="tag y">Ügyvezető</span>':'Tag'}</td>
        <td class="r">${mgr(b)&&m.id!==LIVE.char.id?`<button class="btn sm" data-a="e3Mgr" data-id="${m.id}" data-v="${m.isManager?0:1}">${m.isManager?'Ügyvezetés visszavonása':'Ügyvezetővé tesz'}</button>`:''}</td></tr>`))}</div>
  </div>
  <div class="panel mt"><div class="ph">${I('pin','gi')} Telephelyek ${mgr(b)?`<button class="more" data-a="e3Site">${I('plus')}Telephely hozzáadása</button>`:''}</div>
    ${tbl3(['Telephely','Típus','Helyszín','>Kapacitás','>Havi bérleti díj','Készlet',''],b.sites.map(s=>`<tr><td><b>${esc(s.name)}</b>${s.shopId?`<div class="hint" style="margin:2px 0 0">Üzlet: ${s.shopId} · ${esc(s.shopTypeHu||'')}</div>`:''}</td><td>${esc(s.kindHu)}</td><td>${esc(s.locationName)}<div class="hint" style="margin:2px 0 0">${s.locationId} · ${esc(s.address||'')}</div></td>
      <td class="r">${fmt(s.capacityKg)} kg</td><td class="r">${N(s.monthlyRent)?money(N(s.monthlyRent)):'<span class="hint">saját / bérelt</span>'}</td><td>${st(s).length} tétel</td>
      <td class="r"><button class="btn sm" data-a="lMapGo" data-x="${s.x}" data-y="${s.y}" data-n="${esc(b.name+' – '+s.name)}" data-d="${esc(s.address||'')}">${I('pin')}Térkép</button></td></tr>`))}</div>
  <div class="grid g2 mt">
    <div class="panel"><div class="ph">${I('shieldc','gi')} Engedélyek ${mgr(b)?`<button class="more" data-a="e3Lic">${I('plus')}Engedély kiváltása</button>`:''}</div>
      ${tbl3(['Engedély','Állapot','Lejár'],b.licenses.map(l=>`<tr><td>${esc(l.name)}</td><td>${l.status==='VALID'?'<span class="tag g">Érvényes</span>':`<span class="tag r">${esc(l.status)}</span>`}</td><td>${fd(l.expiresAt)}</td></tr>`),'Nincs kiváltott engedély.')}</div>
    <div class="panel"><div class="ph">${I('bank','gi')} Hitelek és tartozások</div>
      ${tbl3(['Hitel','Termék','>Törlesztő','>Fennálló','Állapot'],b.debts.loans.map(l=>`<tr><td>${l.public_id}</td><td>${esc(l.product_code)}</td><td class="r">${money(N(l.installment))}</td><td class="r">${money(N(l.outstanding))}</td><td>${tg(LOAN_ST[l.status]||[l.status,''])}</td></tr>`),'Nincs hiteltartozás.')}</div>
  </div>`;
}
function bizFin(b){
  const tx=sub3('tx'); const f=b.finance;
  return `<div class="grid g3">${stat('right','Bevétel (30 nap)',`<span class="pos">${money(N(f.income))}</span>`)+stat('left','Kiadás (30 nap)',`<span class="neg">${money(N(f.expense))}</span>`)+stat('trend','Működési eredmény',`<span class="${N(f.operatingProfit)>=0?'pos':'neg'}">${money(N(f.operatingProfit))}</span>`,'tőkebefizetés és hitel nélkül')}</div>
  <div class="grid gside mt">
    <div class="panel"><div class="ph">${I('list','gi')} Céges számla tételei <span class="sub">${esc(b.account.number)}</span></div>
      ${tx?tbl3(['Időpont','Jogcím','Megnevezés','>Összeg','>Egyenleg'],tx.items.map(t=>`<tr><td class="nw">${dt(t.created_at)}</td><td><span class="tag">${esc(TYPE_HU[t.type]||t.type)}</span></td><td>${esc(t.reason)}</td><td class="r">${amt(t.amount)}</td><td class="r">${money(N(t.balance_after))}</td></tr>`),'Még nincs tétel.'):loading()}</div>
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="ph">${I('chart','gi')} Bontás jogcím szerint (30 nap)</div>${tbl3(['Jogcím','>Bevétel','>Kiadás'],f.byType.map(x=>`<tr><td>${esc(TYPE_HU[x.type]||x.type)}</td><td class="r pos">${money(N(x.inc))}</td><td class="r neg">${money(N(x.exp))}</td></tr>`))}</div>
      <div class="panel"><div class="ph">${I('swap','gi')} Pénzmozgás a tagok és a cég között</div><div class="pb" style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" data-a="e3Cap" ${b.status!=='ACTIVE'?'disabled':''}>${I('plus')}Tőkebefizetés</button>
        ${mgr(b)?`<button class="btn" data-a="e3Div">${I('minusc')}Osztalék / kivét</button><button class="btn" data-a="e3Sale">${I('tag')}${b.salePrice?'Eladási ár módosítása':'Eladásra kínálás'}</button><button class="btn red" data-a="e3Dissolve">${I('x')}Megszüntetés</button>`:''}</div>
        <div class="pb hint" style="margin-top:0">Az osztalék a részesedés arányában a tagok bankszámlájára kerül. Megszüntetéskor a készletnek el kell fogynia; a maradék pénz a tagokat illeti.</div></div>
    </div>
  </div>`;
}
const siteOpts=(b,kinds)=>b.sites.filter(s=>!kinds||kinds.includes(s.kind)).map(s=>[s.id,`${s.name} (${s.kindHu}) – ${s.locationId}`]);
function bizStock(b){
  const mv=sub3('mv'), od=sub3('orders');
  return `<div class="panel"><div class="ph">${I('box','gi')} Készlet telephelyenként ${mgr(b)?`<span style="margin-left:auto;display:flex;gap:8px"><button class="btn sm" data-a="e3Import">${I('download')}Nyersanyag-beszerzés</button><button class="btn sm gold" data-a="e3Produce">${I('hammer')}Gyártás indítása</button></span>`:''}</div>
    ${tbl3(['Telephely','Termék','>Mennyiség','>Minőség','>Átl. beszerzési ár','>Érték'],b.stock.map(s=>{ const site=b.sites.find(x=>x.id===s.siteId)||{}; return `<tr><td>${esc(site.name||'—')}</td><td><b>${esc(s.name)}</b> <span class="hint">${s.item}</span></td><td class="r">${fmt(N(s.quantity))} ${esc(s.unit)}</td><td class="r">${s.quality}%</td><td class="r">${money(N(s.avgCost))}</td><td class="r">${money(N(s.avgCost)*N(s.quantity))}</td></tr>`; }),'A raktár üres. Szerezz be nyersanyagot, vagy fogadj be szállítmányt.')}</div>
  <div class="grid g2 mt">
    <div class="panel"><div class="ph">${I('hammer','gi')} Gyártási megbízások</div>${od?tbl3(['Megbízás','Recept','>Kimenet','Állapot','Kész'],od.items.map(o=>`<tr><td>${o.public_id}</td><td>${esc(o.recipe)} × ${o.batches}</td><td class="r">${fmt(N(o.output_qty))} ${esc(o.unit)} ${esc(o.output_name)}</td><td>${o.status==='COMPLETED'?'<span class="tag g">Kész</span>':o.status==='RUNNING'?'<span class="tag y">Folyamatban</span>':esc(o.status)}</td><td class="nw">${dt(o.completed_at||o.completes_at)}</td></tr>`),'Még nem indult gyártás.'):loading()}
      <div class="pb hint">A gyártást a szerveroldali világidő (ütemezett esemény) fejezi be – újraindítás után sem gyárt duplán.</div></div>
    <div class="panel"><div class="ph">${I('list','gi')} Készletmozgások (napló)</div>${mv?tbl3(['Időpont','Termék','Ok','>Változás','>Utána'],mv.items.map(m=>`<tr><td class="nw">${dt(m.created_at)}</td><td>${esc(m.name)}<div class="hint" style="margin:0">${esc(m.site)}</div></td><td>${esc(MOV_HU[m.reason]||m.reason)}<div class="hint" style="margin:0">${esc(m.ref_id||'')}</div></td><td class="r">${amtQ(m.delta)}</td><td class="r">${fmt(N(m.balance_after))}</td></tr>`),'Nincs mozgás.'):loading()}</div>
  </div>`;
}
const amtQ=v=>`<span class="${N(v)>=0?'pos':'neg'}">${N(v)>0?'+':''}${fmt(N(v))}</span>`;
function shipRow(s, ctx, board){
  const me=L3.cur&&L3.cur.publicId; const role=ctx||(s.shipper===me?'Feladó':s.receiver===me?'Címzett':s.carrier===me?'Fuvarozó':'');
  const btn=[];
  if(s.status==='ACCEPTED'&&s.carrier&&myMgrBiz().includes(s.carrier)) btn.push(`<button class="btn sm gold" data-a="e3Pick" data-id="${s.public_id}">${I('box')}Felrakodás</button>`);
  if(s.status==='IN_TRANSIT'&&(s.carrier&&myBizIds().includes(s.carrier))) btn.push(`<button class="btn sm" data-a="e3Deliver" data-id="${s.public_id}">${I('check')}Lerakodás</button>`);
  if(s.status==='DELIVERED'&&myMgrBiz().includes(s.receiver)) btn.push(`<button class="btn sm gold" data-a="e3Recv" data-id="${s.public_id}" data-b="${s.receiver}">${I('check')}Átvétel</button>`);
  if(['OPEN','ACCEPTED'].includes(s.status)&&myMgrBiz().includes(s.shipper)) btn.push(`<button class="btn sm red" data-a="e3Cancel" data-id="${s.public_id}">${I('x')}Lemondás</button>`);
  if(s.status==='OPEN'&&!ctx) {}
  return `<tr><td><b>${s.public_id}</b><div class="hint" style="margin:0">${esc(s.waybill_no)}</div></td><td>${role?`<span class="tag">${role}</span>`:''}</td>
    <td>${esc(s.from_name)} → ${esc(s.to_name)}<div class="hint" style="margin:0">${esc(s.shipper_name)} → ${esc(s.receiver_name)} · ${s.distanceKm.toLocaleString('hu-HU')} km</div></td>
    <td>${(s.items||[]).map(i=>`${fmt(i.qty)} × ${esc(i.name)}`).join('<br>')}<div class="hint" style="margin:0">${s.weightKg.toLocaleString('hu-HU')} kg</div></td><td class="r">${money(N(s.fee))}${N(s.goods_value)?`<div class="hint" style="margin:0">áru: ${money(N(s.goods_value))}</div>`:''}</td>
    <td>${tg(SHIP_ST[s.status]||[s.status,''])}${s.damage_pct?`<div class="hint" style="margin:0">sérülés: ${s.damage_pct}%</div>`:''}<div class="hint" style="margin:0">határidő: ${dt(s.deadline_at)}</div></td>
    <td class="r nw">${btn.join(' ')} ${board?'':`<button class="btn sm" data-a="e3Hist" data-id="${s.public_id}">${I('clock')}</button>`}</td></tr>`;
}
const myBizIds=()=>(L3.biz||[]).map(b=>b.publicId), myMgrBiz=()=>(L3.biz||[]).filter(b=>b.isManager&&b.status==='ACTIVE').map(b=>b.publicId);
function bizShip(b){
  const sh=sub3('ships');
  return `<div class="panel"><div class="ph">${I('route','gi')} A cég szállítmányai ${mgr(b)?`<button class="more" data-a="e3Ship">${I('plus')}Új fuvarmegbízás</button>`:''}</div>
    ${sh?tbl3(['Szállítmány','Szerep','Útvonal','Rakomány','>Díj','Állapot',''],sh.items.map(s=>shipRow(s)),'Még nincs szállítmány.'):loading()}
    <div class="pb hint">A fuvardíj megbízáskor letétbe kerül; átvételkor a fuvarozó a sérülésmentes arányt kapja meg, a különbözet visszajár. Áruértékes fuvarnál a címzett átvételkor fizeti az árut (+ áfa) a feladónak. Más cég telephelyére a helyszín azonosítójával (HLY-…) küldhetsz.</div></div>
  <div class="hint" style="margin-top:10px">Fuvarozó cégként a nyitott megbízásokat a <a href="#fuvar" style="color:var(--gold2)">Fuvarozás</a> oldalon (fuvarbörze) vállalhatod el.</div>`;
}
function bizWork(b){
  const ap=mgr(b)?sub3('apps'):{items:[]}, pay=sub3('pay');
  return `<div class="panel"><div class="ph">${I('users','gi')} Alkalmazottak ${mgr(b)?`<span style="margin-left:auto;display:flex;gap:8px"><button class="btn sm" data-a="e3Post">${I('plus')}Álláshirdetés</button><button class="btn sm gold" data-a="e3Payroll">${I('cash')}Bérfizetés most</button></span>`:''}</div>
    ${tbl3(['Dolgozó','Munkakör','Szint','>Bér','Szerződés','Kezdés',''],b.employees.map(e=>`<tr><td><b>${esc(e.name)}</b><div class="hint" style="margin:0">${e.character}</div></td><td>${esc(e.jobName)}</td><td>${e.level}</td><td class="r">${money(N(e.rate))}${e.payType==='HOURLY'?' / óra':' / egység'}</td><td>${e.contract}</td><td>${fd(e.since)}</td>
      <td class="r nw">${mgr(b)?`<button class="btn sm" data-a="e3Promote" data-id="${e.contract}">${I('trend')}Előléptetés</button> <button class="btn sm red" data-a="e3Fire" data-id="${e.contract}">${I('x')}Elbocsátás</button>`:''}</td></tr>`),'Még nincs alkalmazott.')}</div>
  <div class="grid g2 mt">
    <div class="panel"><div class="ph">${I('file','gi')} Beérkezett jelentkezések</div>${ap?tbl3(['Jelentkező','Állás','Üzenet',''],(ap.items||[]).map(a=>`<tr><td><b>${esc(a.last_name+' '+a.first_name)}</b><div class="hint" style="margin:0">${a.char_id} · ${esc(a.education||'')}</div></td><td>${esc(a.title)}<div class="hint" style="margin:0">${a.posting}</div></td><td>${esc(a.message||'')}</td>
      <td class="r nw"><button class="btn sm green" data-a="e3Decide" data-id="${a.id}" data-v="1">${I('check')}Felvétel</button> <button class="btn sm red" data-a="e3Decide" data-id="${a.id}" data-v="0">${I('x')}</button></td></tr>`),'Nincs függő jelentkezés.'):loading()}</div>
    <div class="panel"><div class="ph">${I('cash','gi')} Bérfizetések</div>${pay?tbl3(['Bérjegyzék','Időpont','>Bruttó','>Adó + járulék','>Nettó'],pay.items.map(p=>`<tr><td>${p.public_id}<div class="hint" style="margin:0">${p.payslip_count} dolgozó</div></td><td class="nw">${dt(p.created_at)}</td><td class="r">${money(N(p.gross))}</td><td class="r">${money(N(p.income_tax)+N(p.employee_contrib)+N(p.employer_contrib))}</td><td class="r pos">${money(N(p.net))}</td></tr>`),'Még nem volt bérfizetés.'):loading()}
      <div class="pb hint">A bér a cég számlájáról megy: nettó a dolgozónak, SZJA és járulékok a NAV-nak. A szerver a bérfizetési időszak végén automatikusan is elszámol. Munkaidő a játékból (Game Bridge) vagy teszt-fiókon a Mock Adapterből érkezik.</div></div>
  </div>`;
}
function bizShop(b){
  const shops=b.shops||[];
  return `<div class="panel"><div class="ph">${I('cart','gi')} Üzletek ${mgr(b)?`<button class="more" data-a="e3OpenShop">${I('plus')}Üzlet nyitása</button>`:''}</div>
    ${tbl3(['Üzlet','Típus','Állapot',''],shops.map(s=>`<tr><td><b>${esc(s.name)}</b><div class="hint" style="margin:0">${s.public_id}</div></td><td>${esc(s.typeHu)}</td><td>${s.status==='OPEN'?'<span class="tag g">Nyitva</span>':'<span class="tag">Zárva</span>'}</td>
      <td class="r nw"><button class="btn sm" data-a="e3ShopRep" data-id="${s.public_id}">${I('chart')}Forgalom, eredmény</button> ${mgr(b)?`<button class="btn sm gold" data-a="e3Price" data-id="${s.public_id}">${I('tag')}Árazás</button>`:''}</td></tr>`),'Még nincs üzlet – nyiss egyet egy „Üzlet” típusú telephelyen (kereskedelmi engedély szükséges).')}</div>
  <div class="hint" style="margin-top:10px">A polci ár bruttó (áfát tartalmaz). Eladáskor a nettó a céges számlára, az áfa a NAV-hoz kerül; a készlet és a pénz egyetlen tranzakcióban mozog.</div>`;
}
A.e3Sel = el => { L3.sel=el.dataset.id; L3.cur=null; L3.sub={}; render(); };
A.e3Tab = el => { L3.tab=el.dataset.k; render(); };
A.e3Found = () => { if(!need3('free')) { toast('Helyszínek betöltése…'); return; }
  const m=L3.meta; const hq=L3.free.map(l=>[l.public_id,`${l.public_id} – ${l.name} (${l.address||''})`]);
  form3('Vállalkozás alapítása', fI('name','Cégnév','', 'maxlength="80"')+fS('legalForm','Cégforma',m.legalForms.map(k=>[k,{EV:'Egyéni vállalkozás',BT:'Betéti társaság (Bt.)',KFT:'Korlátolt felelősségű társaság (Kft.)',ZRT:'Zártkörű részvénytársaság (Zrt.)'}[k]]),'EV')+
    fI('capital','Alaptőke (NFt) – a bankszámládról','100000','inputmode="numeric"')+fS('hq','Székhely (szabad helyszín vagy saját ingatlan azonosítója)',hq.length?hq:[['','– nincs szabad helyszín –']],'')+fI('hqOther','…vagy saját / bérelt ingatlanod helyszín-azonosítója (HLY-…)','')+
    fI('activities','Tevékenységi kör (vesszővel)','')+`<div class="hint">Minimális alaptőke: EV 100 000 · Bt. 300 000 · Kft. 3 000 000 · Zrt. 20 000 000 NFt (a tulajdonos módosíthatja). Alapítási díj: a gazdasági szabályozás szerint.</div>`,
    'Alapítás', async f=>{ const r=await P3('/businesses',{characterId:cid3(),name:f.name.trim(),legalForm:f.legalForm,capital:String(parseAmt(f.capital)),hqLocationId:(f.hqOther.trim()||f.hq),activities:f.activities?f.activities.split(',').map(x=>x.trim()).filter(Boolean):undefined,idempotencyKey:newKey()});
      L3.sel=r.publicId; L3.free=null; await re3('biz'); return `Vállalkozás bejegyezve: ${r.publicId}`; },'building'); };
A.e3ForSale = () => { L3.forsale=null; need3('forsale'); const show=()=>{ if(!L3.forsale) return setTimeout(show,150);
  modal('Eladó vállalkozások', tbl3(['Cég','Forma','>Céges egyenleg','>Vételár',''],L3.forsale.map(x=>`<tr><td><b>${esc(x.name)}</b><div class="hint" style="margin:0">${x.public_id}</div></td><td>${esc(x.legal_form)}</td><td class="r">${money(N(x.balance))}</td><td class="r pos">${money(N(x.sale_price))}</td>
    <td class="r"><button class="btn sm gold" data-a="e3BuyBiz" data-id="${x.public_id}" data-p="${x.sale_price}">${I('cart')}Megveszem</button></td></tr>`),'Jelenleg nincs eladó vállalkozás.'),[{t:'Bezárás',fn:()=>true}],{icon:'tag',wide:true}); }; show(); };
A.e3BuyBiz = el => { const key=newKey(); confirmBox('Vállalkozás megvásárlása',`A vételár (<b>${money(N(el.dataset.p))}</b>) a bankszámládról a korábbi tulajdonosokhoz kerül, és a teljes üzletrész a tiéd lesz.`,()=>{
  P3(`/businesses/${el.dataset.id}/buy`,{characterId:cid3(),idempotencyKey:key,expectedPrice:el.dataset.p}).then(()=>{ closeModal(); toast('A vállalkozás a tiéd!'); L3.sel=el.dataset.id; re3('biz'); }).catch(e=>{ closeModal(); toast(errOf(e),'bad'); }); return false; },'gold','Megvásárlom'); };
A.e3Site = () => { if(!need3('free')){ toast('Helyszínek betöltése…'); return; }
  form3('Telephely hozzáadása', fS('kind','Típus',[['WAREHOUSE','Raktár'],['FACTORY','Üzem / gyár'],['SHOP','Üzlet'],['FARM','Mezőgazdasági telep'],['OFFICE','Iroda']],'WAREHOUSE')+
    fS('loc','Szabad helyszín',L3.free.map(l=>[l.public_id,`${l.public_id} – ${l.name} · ${l.type} · ${l.price?money(N(l.price))+'/hó':'alap bérleti díj'}`]),'')+fI('locOther','…vagy saját / bérelt ingatlan helyszín-azonosítója','')+fI('name','Telephely neve (opcionális)',''),
    'Hozzáadás', async f=>{ await P3(`/businesses/${L3.sel}/sites`,{characterId:cid3(),locationId:f.locOther.trim()||f.loc,kind:f.kind,name:f.name||undefined}); L3.free=null; await re3('cur'); return 'Telephely hozzáadva.'; },'pin'); };
A.e3Lic = () => { const L=L3.meta.licenses; form3('Engedély kiváltása', fS('type','Engedély',Object.entries(L),'KERESKEDELMI')+`<div class="hint">Az engedélydíj a céges számláról az Államkincstárba kerül; érvényesség 1 év.</div>`,'Kiváltás',
  async f=>{ await P3(`/businesses/${L3.sel}/licenses`,{characterId:cid3(),type:f.type,idempotencyKey:newKey()}); await re3('cur'); return 'Engedély kiváltva.'; },'shieldc'); };
A.e3Cap = () => form3('Tőkebefizetés a cégbe', fI('amount','Összeg (NFt) – a bankszámládról','','inputmode="numeric"'),'Befizetés',async f=>{ await P3(`/businesses/${L3.sel}/capital`,{characterId:cid3(),amount:String(parseAmt(f.amount)),idempotencyKey:newKey()}); L3.sub={}; await re3('cur','biz'); return 'Befizetve a céges számlára.'; },'plus');
A.e3Div = () => form3('Osztalék / tagi kivét', fI('amount','Összeg (NFt) – a céges számláról, részesedés arányában','','inputmode="numeric"'),'Kifizetés',async f=>{ await P3(`/businesses/${L3.sel}/dividend`,{characterId:cid3(),amount:String(parseAmt(f.amount)),idempotencyKey:newKey()}); L3.sub={}; await re3('cur','biz'); return 'Osztalék kifizetve.'; },'minusc');
A.e3Sale = () => form3('Eladásra kínálás', fI('price','Vételár (NFt) – üresen hagyva visszavonod',L3.cur.salePrice||'','inputmode="numeric"'),'Mentés',async f=>{ await P3(`/businesses/${L3.sel}/for-sale`,{characterId:cid3(),price:f.price?String(parseAmt(f.price)):null}); await re3('cur'); return f.price?'A cég megjelent az eladó vállalkozások között.':'Eladás visszavonva.'; },'tag');
A.e3Dissolve = () => { const key=newKey(); confirmBox('Vállalkozás megszüntetése',`A cég megszűnik, a céges számla egyenlege a tagok között részesedés arányában oszlik fel. Ez nem vonható vissza.`,()=>{
  P3(`/businesses/${L3.sel}/dissolve`,{characterId:cid3(),idempotencyKey:key}).then(()=>{ closeModal(); toast('A vállalkozás megszűnt.'); L3.sel=null; re3('biz'); }).catch(e=>{ closeModal(); toast(errOf(e),'bad'); }); return false; },'red','Megszüntetés'); };
A.e3Shares = () => form3('Üzletrész átadása', fI('to','Címzett karakter azonosítója (NB-…)','')+fI('share','Átadott részesedés (%)','10','inputmode="decimal"')+fI('price','Vételár (NFt, 0 = ajándék)','0','inputmode="numeric"')+`<div class="hint">A címzettnek el kell fogadnia az ajánlatot; a vételár az ő bankszámlájáról jön.</div>`,'Ajánlat küldése',
  async f=>{ await P3(`/businesses/${L3.sel}/share-offers`,{characterId:cid3(),to:f.to.trim(),shareBps:Math.round(parseFloat(String(f.share).replace(',','.'))*100),price:String(parseAmt(f.price))}); return 'Ajánlat elküldve.'; },'swap');
A.e3Mgr = el => P3(`/businesses/${L3.sel}/managers`,{characterId:cid3(),target:el.dataset.id,manager:el.dataset.v==='1'}).then(()=>{ toast('Mentve.'); re3('cur'); }).catch(e=>toast(errOf(e),'bad'));
A.e3Import = () => { if(!need3('sources')){ toast('Betöltés…'); return; } const b=L3.cur;
  form3('Nyersanyag-beszerzés (állami forrás)', fS('src','Forrás',L3.sources.map(s=>[s.code,`${s.name} – ${s.item_name}: ${money(N(s.unit_price))}/${s.unit} · ma még ${fmt(N(s.available))} ${s.unit}`]),'')+fI('qty','Mennyiség','100','inputmode="numeric"')+fS('site','Céltelephely',siteOpts(b),'')+
    `<div class="hint">A nettó ár az Államkincstárba, az áfa a NAV-hoz kerül. A napi keret és az ár a kereslettől függően (korlátozott lépésben) változik.</div>`,'Beszerzés',
    async f=>{ const s=L3.sources.find(x=>x.code===f.src); await P3(`/businesses/${L3.sel}/import`,{characterId:cid3(),sourceCode:f.src,quantity:parseAmt(f.qty),siteId:f.site,expectedUnitPrice:String(s.unit_price),idempotencyKey:newKey()}); L3.sources=null; L3.sub={}; await re3('cur'); return 'A nyersanyag beérkezett a raktárba.'; },'download'); };
A.e3Produce = () => { if(!need3('recipes')){ toast('Betöltés…'); return; } const b=L3.cur;
  form3('Gyártás indítása', fS('rc','Recept',L3.recipes.map(r=>[r.code,`${r.name}: ${r.output.qty} ${r.output.unit} ${r.output.name} ← ${r.inputs.length?r.inputs.map(i=>i.qty+' '+(i.unit||'')+' '+i.name).join(' + '):'nincs input'} · ${r.durationMin} perc · ${r.siteKind==='FARM'?'gazdaság':'üzem'}`]),'')+
    fI('batches','Adagok száma','1','inputmode="numeric"')+fS('site','Telephely (az inputok innen fogynak, a késztermék ide kerül)',siteOpts(b,['FACTORY','FARM']),'')+
    `<div class="hint">Feltétel: ipari gyártási engedély és legalább a beállított számú termelési dolgozó. Az energiaköltség a céges számláról megy.</div>`,'Indítás',
    async f=>{ const r=await P3(`/businesses/${L3.sel}/production`,{characterId:cid3(),recipeCode:f.rc,batches:parseAmt(f.batches),siteId:f.site,idempotencyKey:newKey()}); L3.sub={}; await re3('cur'); return `Gyártás elindítva (${r.orderId}) – kész: ${dt(r.completesAt)}`; },'hammer',true); };
A.e3Ship = () => { const b=L3.cur;
  form3('Új fuvarmegbízás', fS('from','Feladási telephely',siteOpts(b),'')+fI('to','Célállomás: saját telephely vagy más cég telephelyének helyszín-azonosítója (HLY-…)','')+
    `<div class="grid g2" style="gap:8px"><div>${fS('item','Termék',b.stock.map(s=>[s.siteId+'|'+s.item,`${s.name} (${fmt(N(s.quantity))} ${s.unit}) – ${(b.sites.find(x=>x.id===s.siteId)||{}).name||''}`]),'')}</div><div>${fI('qty','Mennyiség','','inputmode="numeric"')}</div></div>`+
    `<div class="grid g2" style="gap:8px"><div>${fI('fee','Fuvardíj (NFt)','10000','inputmode="numeric"')}</div><div>${fI('goods','Áruérték (NFt, más cégnek eladásnál)','0','inputmode="numeric"')}</div></div>`+
    fI('hours','Határidő (óra)','24','inputmode="numeric"')+fI('carrier','Fuvarozó cég azonosítója (CEG-…, üresen: fuvarbörzére kerül)',''),'Megbízás',
    async f=>{ const [site,item]=String(f.item).split('|'); const to=f.to.trim(); const own=b.sites.find(s=>s.locationId===to.toUpperCase());
      const r=await P3(`/businesses/${L3.sel}/shipments`,{characterId:cid3(),fromSiteId:f.from,toSiteId:own?own.id:to,items:[{item,qty:parseAmt(f.qty)}],fee:String(parseAmt(f.fee)),goodsValue:String(parseAmt(f.goods)),deadlineHours:parseAmt(f.hours),carrierBusinessId:f.carrier.trim()||undefined,idempotencyKey:newKey()});
      void site; L3.sub={}; L3.board=null; await re3('cur'); return `Fuvarmegbízás: ${r.publicId} · szállítólevél ${r.waybill}`; },'route',true); };
A.e3Hist = el => api(`/shipments/${el.dataset.id}/history?characterId=${cid3()}`).then(h=>modal(`Szállítmány – ${el.dataset.id}`,
  tbl3(['Időpont','Állapot','Megjegyzés','Forrás'],(h.events||[]).map(e=>`<tr><td class="nw">${dt(e.created_at)}</td><td>${tg(SHIP_ST[e.status]||[e.status,''])}</td><td>${esc(e.note||'')}</td><td>${esc(e.source||'')}</td></tr>`)),[{t:'Bezárás',fn:()=>true}],{icon:'route',wide:true})).catch(e=>toast(errOf(e),'bad'));
const shipDone=async(msg)=>{ L3.sub={}; L3.board=null; L3.cur=null; await re3('biz'); toast(msg); };
A.e3Pick = el => { const vs=(L2.v||[]).filter(v=>v.status==='ACTIVE'); form3('Felrakodás', fS('veh','Jármű (raktérkapacitás ellenőrzéssel)',[['','– jármű nélkül (kézi / NPC) –'],...vs.map(v=>[v.id,`${v.model.name} · ${v.plate}`])],'')+`<div class="hint">A rakomány lekerül a feladó raktárkészletéből.</div>`,'Felrakodás',
  async f=>{ await P3(`/shipments/${el.dataset.id}/pickup`,{characterId:cid3(),vehicleId:f.veh||undefined}); await shipDone('Felrakodva – a szállítmány úton van.'); },'box'); if(!L2.v) need('v'); };
A.e3Deliver = el => form3('Lerakodás a célállomáson', fI('dmg','Sérült / elveszett rész (%)','0','inputmode="numeric"')+`<div class="hint">Játékban ezt a Game Bridge jelenti; a webes lerakodás a fuvarozó saját nyilatkozata.</div>`,'Lerakodás',async f=>{ await P3(`/shipments/${el.dataset.id}/deliver`,{characterId:cid3(),damagePct:parseAmt(f.dmg)}); await shipDone('Leszállítva – a címzett átveheti.'); },'check');
A.e3Recv = el => { const key=newKey(); confirmBox('Áru átvétele','Az átvett mennyiség a raktárba kerül; ha áruértékes a fuvar, a vételár + áfa a céges számlát terheli, a fuvardíj a letétből a fuvarozóhoz kerül.',()=>{
  P3(`/shipments/${el.dataset.id}/receive`,{characterId:cid3(),idempotencyKey:key}).then(r=>{ closeModal(); shipDone(`Átvéve · áru ${money(N(r.goods))} + áfa ${money(N(r.vat))}`); }).catch(e=>{ closeModal(); toast(errOf(e),'bad'); }); return false; },'gold','Átvétel'); };
A.e3Cancel = el => form3('Fuvar lemondása', fI('reason','Indok',''),'Lemondás',async f=>{ await P3(`/shipments/${el.dataset.id}/cancel`,{characterId:cid3(),reason:f.reason||undefined}); await shipDone('Lemondva – a fuvardíj visszakerült a céges számlára.'); },'x');
A.e3Post = () => { if(!need3('types')){ toast('Betöltés…'); return; } const b=L3.cur;
  form3('Álláshirdetés feladása', fS('job','Munkakör',L3.types.filter(j=>j.employer_kind!=='STATE').map(j=>[j.code,`${j.name} – alap: ${money(N(j.default_rate))}/${j.pay_type==='HOURLY'?'óra':(j.unit_name||'egység')}`]),'')+fI('title','Hirdetés címe (opcionális)','')+
    fI('rate','Bér (NFt / óra vagy / egység; üresen: alapbér)','','inputmode="numeric"')+fI('slots','Betöltendő helyek','1','inputmode="numeric"')+fS('loc','Munkavégzés helye',b.sites.map(s=>[s.locationId,`${s.name} – ${s.locationId}`]),'')+fI('hours','Munkaidő','8:00–16:00')+
    `<label class="fl">Leírás</label><textarea class="inp" name="desc" rows="3" maxlength="2000"></textarea>`,'Feladás',
    async f=>{ const r=await P3('/jobs/postings',{characterId:cid3(),businessId:L3.sel,jobCode:f.job,title:f.title||undefined,rate:f.rate?String(parseAmt(f.rate)):undefined,slots:parseAmt(f.slots)||1,locationId:f.loc||undefined,workHours:f.hours||undefined,description:f.desc||undefined}); L3.post=null; return `Hirdetés feladva: ${r.publicId}`; },'brief',true); };
A.e3Decide = el => P3(`/jobs/applications/${el.dataset.id}/decide`,{characterId:cid3(),accept:el.dataset.v==='1'}).then(r=>{ toast(r.contract?`Munkaszerződés: ${r.contract}`:'Elutasítva.'); L3.sub={}; re3('cur'); }).catch(e=>toast(errOf(e),'bad'));
A.e3Payroll = () => { const key=newKey(); confirmBox('Bérfizetés most','Minden lezárt, még ki nem fizetett műszak elszámolása: nettó bér a dolgozóknak, SZJA és járulékok a NAV-nak – a céges számláról, egyetlen főkönyvi tételben.',()=>{
  P3(`/businesses/${L3.sel}/payroll`,{characterId:cid3(),idempotencyKey:key}).then(r=>{ closeModal(); toast(r.payroll?`Bérfizetés ${r.payroll}: nettó ${money(N(r.net))}, ${r.employees} dolgozó`:'Nincs elszámolandó munkaidő.'); L3.sub={}; re3('cur','biz'); }).catch(e=>{ closeModal(); toast(errOf(e),'bad'); }); return false; },'gold','Kifizetés'); };
A.e3Promote = el => P3(`/jobs/contracts/${el.dataset.id}/promote`,{characterId:cid3()}).then(r=>{ toast(`Előléptetve: ${r.title} – új bér ${money(N(r.rate))}`); re3('cur'); }).catch(e=>toast(errOf(e),'bad'));
A.e3Fire = el => form3('Munkaviszony megszüntetése', fI('reason','Indok','Elbocsátás'),'Megszüntetés',async f=>{ await P3(`/jobs/contracts/${el.dataset.id}/end`,{characterId:cid3(),reason:f.reason}); await re3('cur'); return 'A munkaviszony megszűnt.'; },'x');
A.e3OpenShop = () => { const b=L3.cur; form3('Üzlet nyitása', fS('site','Üzlet típusú telephely',siteOpts(b,['SHOP']),'')+fS('type','Üzlettípus',Object.entries(L3.meta.shopTypes||{ELELMISZER:'Élelmiszerbolt',BENZINKUT:'Benzinkút',AUTOKERESKEDES:'Autókereskedés',AUTOSZERVIZ:'Autószerviz',RUHAZAT:'Ruházati bolt',ELEKTRONIKA:'Elektronikai bolt',GYOGYSZERTAR:'Gyógyszertár',ETTEREM:'Étterem',SZORAKOZOHELY:'Szórakozóhely',EPITOANYAG:'Építőanyag-kereskedés'}),'ELELMISZER')+fI('name','Üzlet neve',b.name),
  'Nyitás',async f=>{ const r=await P3(`/shops/open/${L3.sel}`,{characterId:cid3(),siteId:f.site,shopType:f.type,name:f.name}); L3.shops=null; await re3('cur'); return `Üzlet megnyitva: ${r.publicId}`; },'cart'); };
A.e3Price = el => { const b=L3.cur, sh=b.shops.find(s=>s.public_id===el.dataset.id); const st=b.stock.filter(s=>s.siteId===sh.site_id);
  api(`/shops/${el.dataset.id}/products`).then(p=>form3(`Árazás – ${sh.name}`, `<div class="hint" style="margin-top:0">Jelenlegi polc: ${p.items.map(i=>`${esc(i.name)} ${money(N(i.price))} (${fmt(N(i.quantity))} db)`).join(' · ')||'üres'}</div>`+
    fS('item','Termék (a bolt raktárkészletéből vagy a katalógusból)',[...st.map(s=>[s.item,`${s.name} – készlet ${fmt(N(s.quantity))}, beszerzés ${money(N(s.avgCost))}`]),...p.items.filter(i=>!st.find(s=>s.item===i.item_code)).map(i=>[i.item_code,i.name])],'')+fI('price','Bruttó polci ár (NFt, üresen: levétel a polcról)','','inputmode="numeric"'),
    'Mentés',async f=>{ await P3(`/shops/${el.dataset.id}/prices`,{characterId:cid3(),itemCode:f.item,price:f.price?String(parseAmt(f.price)):null}); L3.shopP=null; return 'Ár mentve.'; },'tag')).catch(e=>toast(errOf(e),'bad')); };
A.e3ShopRep = el => api(`/shops/${el.dataset.id}/report?characterId=${cid3()}`).then(r=>modal('Üzlet forgalma (30 nap)',
  `<div class="grid g4">${stat('list','Nyugták',fmt(r.receipts))+stat('coins','Bruttó forgalom',money(N(r.gross)))+stat('file','Áfa',money(N(r.vat)))+stat('trend','Bruttó fedezet',`<span class="${N(r.grossProfit)>=0?'pos':'neg'}">${money(N(r.grossProfit))}</span>`,'nettó – eladott áru beszerzési értéke')}</div>`+
  `<div class="panel mt">${tbl3(['Nyugta','Időpont','Tételek','Fizetés','>Összeg'],r.lastReceipts.map(x=>`<tr><td>${x.public_id}</td><td class="nw">${dt(x.created_at)}</td><td>${(x.lines||[]).map(l=>`${l.qty} × ${esc(l.name)}`).join(', ')}</td><td>${x.pay_method==='CARD'?'Kártya':'Készpénz'}</td><td class="r">${money(N(x.total))}</td></tr>`),'Még nem volt eladás.')}</div>`,
  [{t:'Bezárás',fn:()=>true}],{icon:'chart',wide:true})).catch(e=>toast(errOf(e),'bad'));

/* ---------------- FUVAROZÁS (fuvarbörze) ---------------- */
PAGES_LIVE.fuvar = () => {
  if(!need3('board','biz')) return hero('Fuvarozás','Betöltés…')+loading();
  const carriers=(L3.biz||[]).filter(b=>b.isManager&&b.status==='ACTIVE');
  return hero('Fuvarozás','Fuvarbörze: nyitott fuvarmegbízások a vállalkozások között. Elvállaláshoz árufuvarozási engedéllyel rendelkező cég kell.') + `
  <div class="panel"><div class="ph">${I('route','gi')} Nyitott megbízások <span class="cnt" style="background:#2a2f39">${L3.board.length}</span><button class="more" data-a="e3BoardRe">${I('refresh')}Frissítés</button></div>
    ${tbl3(['Szállítmány','','Útvonal','Rakomány','>Díj','Állapot',''],L3.board.map(s=>shipRow(s,'',true).replace('<td class="r nw">',`<td class="r nw">${carriers.length?`<button class="btn sm gold" data-a="e3Accept" data-id="${s.public_id}">${I('check')}Elvállalom</button> `:''}`)),'Jelenleg nincs nyitott fuvarmegbízás.')}
    ${carriers.length?'':'<div class="pb hint">Fuvar elvállalásához vezess egy vállalkozást árufuvarozási engedéllyel (Vállalkozásaim → Engedélyek).</div>'}</div>
  <div class="hint" style="margin-top:10px">Saját cégeid szállítmányainak felrakodása, lerakodása és átvétele: Vállalkozásaim → Fuvarozás.</div>`;
};
A.e3BoardRe = () => re3('board');
A.e3Accept = el => { const cs=(L3.biz||[]).filter(b=>b.isManager&&b.status==='ACTIVE');
  form3('Fuvar elvállalása', fS('b','Fuvarozó cég',cs.map(b=>[b.publicId,`${b.name} (${b.publicId})`]),''),'Elvállalom',async f=>{ await P3(`/shipments/${el.dataset.id}/accept`,{characterId:cid3(),carrierBusinessId:f.b}); L3.board=null; L3.sub={}; await re3('board'); return 'Elvállalva – rakodj fel a Vállalkozásaim → Fuvarozás fülön.'; },'route'); };

/* ---------------- MUNKAHELYEM ---------------- */
PAGES_LIVE.munka = () => {
  if(!need3('jobs')) return hero('Munkahelyem','Betöltés…')+loading();
  const j=L3.jobs, act=j.contracts.filter(c=>c.status==='ACTIVE');
  return hero('Munkahelyem',act.length?`${act.length} aktív munkaviszony`:'Jelenleg nincs munkaviszonyod.',`<a class="btn gold" href="#allasok">${I('search')}Állásportál</a>`) + `
  ${act.map(c=>`<div class="panel" style="margin-bottom:12px"><div class="ph">${I('brief','gi')} ${esc(c.job_name)} <span class="sub">– ${esc(c.employer)}</span><span class="tag y" style="margin-left:auto">${esc(c.levelTitle||c.level+'. szint')}</span></div><div class="pb">
    <div class="grid g4">${stat('cash','Bér',money(N(c.rate)),c.pay_type==='HOURLY'?'óránként (bruttó)':'teljesítményegységenként')+stat('clock','Ki nem fizetett munkaidő',`${Math.floor(c.unpaidMinutes/60)} ó ${c.unpaidMinutes%60} p`,c.unpaidUnits?`${c.unpaidUnits} ${esc(c.unit_name||'egység')}`:'')+
      stat('file','Szerződés',c.public_id,'kezdés: '+fd(c.started_at))+stat('pin','Munkahely',esc(c.location_name||'—'),esc(c.work_hours||''))}</div>
    <div class="row" style="margin-top:10px">${I('wrench')}Munkaeszközök<b>${(c.tools||[]).map(esc).join(', ')||'—'}</b></div>
    <div class="row">${I('trend')}Karrierlépcső<b>${(c.levels||[]).map(l=>`${l.level===c.level?'<span class="tag y">':''}${esc(l.title)}${l.level===c.level?'</span>':''}`).join(' → ')}</b></div>
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
      ${c.openShift?`<span class="tag g">${I('clock')}Műszakban ${dt(c.openShift.started_at)} óta</span>`:''}
      ${j.mockAdapter?(c.openShift?`<button class="btn sm" data-a="e3Shift" data-id="${c.public_id}" data-k="END">${I('check')}Műszak zárása (Mock Adapter)</button>`:`<button class="btn sm" data-a="e3Shift" data-id="${c.public_id}" data-k="START">${I('clock')}Műszak kezdése (Mock Adapter)</button>`):''}
      ${c.x!=null?`<button class="btn sm" data-a="lMapGo" data-x="${c.x}" data-y="${c.y}" data-n="${esc(c.location_name||'')}" data-d="${esc(c.address||'')}">${I('pin')}Térkép</button>`:''}
      <button class="btn sm red" data-a="e3Quit" data-id="${c.public_id}">${I('x')}Felmondás</button></div>
    <div class="hint">A munkaidőt a játékszerver (Game Bridge) jelenti. A „Mock Adapter” gombok csak fejlesztői / teszt-fiókkal működnek – éles fiók vagyonához nem fér hozzá.</div>
  </div></div>`).join('')||`<div class="panel empty">Nézz körül az <a href="#allasok" style="color:var(--gold2)">Állásportálon</a> – 15 munkakör, céges és állami munkáltatók.</div>`}
  <div class="panel mt"><div class="ph">${I('file','gi')} Bérjegyzékeim</div>
    ${tbl3(['Időpont','Munkáltató','Bérjegyzék','>Munkaidő','>Bruttó','>SZJA','>Járulék','>Nettó'],j.payslips.map(s=>`<tr><td class="nw">${dt(s.created_at)}</td><td>${esc(s.employer)}</td><td>${s.payroll}</td><td class="r">${Math.floor(s.minutes/60)} ó ${s.minutes%60} p${s.units?` · ${s.units} egys.`:''}</td><td class="r">${money(N(s.gross))}</td><td class="r neg">${money(N(s.income_tax))}</td><td class="r neg">${money(N(s.employee_contrib))}</td><td class="r pos">${money(N(s.net))}</td></tr>`),'Még nem kaptál bért.')}</div>`;
};
A.e3Shift = el => { const k=el.dataset.k; const go2=b=>P3('/jobs/mock-shift',{characterId:cid3(),contractId:el.dataset.id,action:k,...b}).then(()=>{ toast(k==='START'?'Műszak elkezdve.':'Műszak lezárva.'); re3('jobs'); });
  if(k==='START') return go2({}).catch(e=>toast(errOf(e),'bad'));
  form3('Műszak zárása (Mock Adapter)', fI('min','Ledolgozott percek (üresen: a valós eltelt idő)','','inputmode="numeric"')+fI('units','Teljesítményegység (darabbéreseknek)','0','inputmode="numeric"'),'Zárás',async f=>{ await P3('/jobs/mock-shift',{characterId:cid3(),contractId:el.dataset.id,action:'END',minutes:f.min?parseAmt(f.min):undefined,units:parseAmt(f.units)}); await re3('jobs'); return 'Műszak lezárva – a bér a következő bérfizetéskor érkezik.'; },'clock'); };
A.e3Quit = el => form3('Felmondás', fI('reason','Indok (opcionális)',''),'Felmondok',async f=>{ await P3(`/jobs/contracts/${el.dataset.id}/end`,{characterId:cid3(),reason:f.reason||undefined}); await re3('jobs'); return 'A munkaviszonyod megszűnt.'; },'x');

/* ---------------- ÁLLÁSPORTÁL ---------------- */
PAGES_LIVE.allasok = () => {
  if(!need3('post','apps','types')) return hero('Állásportál','Betöltés…')+loading();
  return hero('Állásportál','Valódi álláshirdetések vállalkozásoktól és az államtól. A képzettségi feltételeket (jogosítvány, végzettség) a szerver ellenőrzi.') + `
  <div style="display:flex;gap:8px;margin-bottom:12px"><input class="inp" style="max-width:320px" id="jobQ" placeholder="Keresés: munkakör, cég…" value="${esc(L3.jobQ)}" data-enter="e3JobQ"><button class="btn" data-a="e3JobQ">${I('search')}Keresés</button>
    ${can('jobs.manage')?`<button class="btn gold" style="margin-left:auto" data-a="e3StatePost">${I('flag')}Állami álláshirdetés</button>`:''}</div>
  <div class="grid gside">
    <div class="panel"><div class="ph">${I('brief','gi')} Nyitott állások <span class="cnt" style="background:#2a2f39">${L3.post.length}</span></div>
      ${tbl3(['Állás','Munkáltató','>Bér','Feltételek','Hely',''],L3.post.map(p=>`<tr><td><b>${esc(p.title)}</b><div class="hint" style="margin:0">${esc(p.job_name)} · ${p.public_id}</div></td><td>${esc(p.employer)}</td><td class="r nw">${money(N(p.rate))}<div class="hint" style="margin:0">${p.pay_type==='HOURLY'?'/ óra':'/ '+esc(p.unit_name||'egység')}</div></td>
        <td>${reqTxt(p.requirements)}<div class="hint" style="margin:0">${p.filled}/${p.slots} betöltve · ${esc(p.work_hours||'')}</div></td><td>${esc(p.location_name||'—')}</td>
        <td class="r"><button class="btn sm gold" data-a="e3Apply" data-id="${p.public_id}" data-n="${esc(p.title)}">${I('send')}Jelentkezem</button></td></tr>`),'Jelenleg nincs nyitott állás.')}</div>
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="ph">${I('file','gi')} Jelentkezéseim</div>${tbl3(['Állás','Állapot'],L3.apps.map(a=>`<tr><td>${esc(a.title)}<div class="hint" style="margin:0">${esc(a.employer||'Magyar Állam')} · ${fd(a.created_at)}</div></td><td>${{PENDING:'<span class="tag o">Elbírálás alatt</span>',ACCEPTED:'<span class="tag g">Felvéve</span>',REJECTED:'<span class="tag r">Elutasítva</span>'}[a.status]||esc(a.status)}</td></tr>`),'Még nem jelentkeztél.')}</div>
      <div class="panel"><div class="ph">${I('list','gi')} Munkakörök (${L3.types.length})</div><div class="pb">${L3.types.map(t=>`<div class="row">${esc(t.name)}<b>${money(N(t.default_rate))} / ${t.pay_type==='HOURLY'?'óra':esc(t.unit_name||'egység')}</b></div>`).join('')}</div></div>
    </div>
  </div>`;
};
const reqTxt=r=>{ r=r||{}; const a=[]; if(r.licenses&&r.licenses.length) a.push(r.licenses.map(l=>LIC_HU[l]||l).join(', ')); if(r.education) a.push('Végzettség: '+r.education); return a.length?esc(a.join(' · ')):'<span class="hint" style="margin:0">nincs</span>'; };
A.e3JobQ = () => { L3.jobQ=($('#jobQ')||{}).value||''; re3('post'); };
A.e3Apply = el => form3(`Jelentkezés – ${el.dataset.n}`, `<label class="fl">Bemutatkozás (opcionális)</label><textarea class="inp" name="msg" rows="4" maxlength="1000"></textarea>`,'Jelentkezés',async f=>{ await P3(`/jobs/postings/${el.dataset.id}/apply`,{characterId:cid3(),message:f.msg||undefined}); await re3('apps'); return 'Jelentkezés elküldve.'; },'send');
A.e3StatePost = () => form3('Állami álláshirdetés', fS('job','Munkakör',L3.types.filter(j=>j.employer_kind!=='BUSINESS').map(j=>[j.code,j.name]),'')+fI('title','Cím','')+fI('rate','Bér (üresen: alapbér)','','inputmode="numeric"')+fI('slots','Helyek','5','inputmode="numeric"'),'Feladás',
  async f=>{ await P3('/jobs/postings',{jobCode:f.job,title:f.title||undefined,rate:f.rate?String(parseAmt(f.rate)):undefined,slots:parseAmt(f.slots)||1}); await re3('post'); return 'Állami hirdetés feladva.'; },'flag');

/* ---------------- ÜZLETEK (kiskereskedelem) ---------------- */
PAGES_LIVE.boltok = () => {
  if(!need3('shops')) return hero('Üzletek','Betöltés…')+loading();
  if(L3.shopSel && !need3('shopP')) return hero('Üzletek','Betöltés…')+loading();
  const sp=L3.shopP;
  return hero('Üzletek','Játékosok által üzemeltetett boltok valódi raktárkészlettel. A vásárlás, a készletcsökkenés és a nyugta egyetlen tranzakció.') + `
  <div class="grid gside">
    <div class="panel"><div class="ph">${I('cart','gi')} ${sp?esc(sp.shop.name)+` <span class="sub">– ${esc(sp.shop.typeHu)} · ${sp.shop.id}</span>`:'Válassz üzletet'}</div>
      ${sp?tbl3(['Termék','Kategória','>Készlet','>Bruttó ár',''],sp.items.map(i=>`<tr><td><b>${esc(i.name)}</b></td><td>${esc(i.category)}</td><td class="r">${i.inStock?fmt(N(i.quantity))+' '+esc(i.unit):'<span class="tag r">Elfogyott</span>'}</td><td class="r">${money(N(i.price))}</td>
        <td class="r">${i.inStock?`<button class="btn sm gold" data-a="e3Buy" data-id="${sp.shop.id}" data-i="${i.item_code}" data-n="${esc(i.name)}" data-p="${i.price}" data-q="${i.quantity}">${I('cart')}Vásárlás</button>`:''}</td></tr>`),'Az üzlet polcai üresek.'):'<div class="pb empty">Bal oldalt a térképen vagy a listában válassz üzletet.</div>'}</div>
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="ph">${I('list','gi')} Nyitva tartó üzletek <span class="cnt" style="background:#2a2f39">${L3.shops.length}</span></div><div class="mplist">
        ${L3.shops.map(s=>`<button class="mpi ${L3.shopSel===s.public_id?'on':''}" data-a="e3Shop" data-id="${s.public_id}"><span class="c" style="color:#36c2d6">${I('cart')}</span><div><b>${esc(s.name)}</b><small>${esc(s.typeHu)} · ${esc(s.address||'')}</small></div></button>`).join('')||'<div class="empty">Még egy üzlet sem nyitott.</div>'}</div></div>
      <div class="panel"><div class="ph">${I('file','gi')} Nyugtáim</div><div class="pb"><button class="btn sm" data-a="e3Receipts">${I('list')}Vásárlásaim megtekintése</button></div></div>
    </div>
  </div>`;
};
A.e3Shop = el => { L3.shopSel=el.dataset.id; L3.shopP=null; render(); };
A.e3Buy = el => form3(`Vásárlás – ${el.dataset.n}`, `<div class="row">${I('tag')}Egységár (bruttó)<b>${money(N(el.dataset.p))}</b></div>`+fI('qty','Mennyiség','1','inputmode="numeric"')+fS('pay','Fizetés',[['CASH','Készpénz'],['CARD','Bankkártya (napi limit)']],'CASH')+`<div class="hint">A tárgy az inventorydba kerül (hordozókapacitás-ellenőrzéssel).</div>`,'Fizetés',
  async f=>{ const r=await P3(`/shops/${el.dataset.id}/buy`,{characterId:cid3(),itemCode:el.dataset.i,quantity:parseAmt(f.qty),payMethod:f.pay,expectedPrice:el.dataset.p,idempotencyKey:newKey()}); L3.shopP=null; if(typeof L2!=='undefined') L2.inv=null; await re3('shopP'); return `Nyugta: ${r.receipt} · ${money(N(r.total))} (ebből áfa ${money(N(r.vat))})`; },'cart');
A.e3Receipts = () => api(`/shops/receipts?characterId=${cid3()}`).then(r=>modal('Nyugtáim',tbl3(['Nyugta','Időpont','Üzlet','Tételek','>Összeg'],r.items.map(x=>`<tr><td>${x.public_id}</td><td class="nw">${dt(x.created_at)}</td><td>${esc(x.shop)}</td><td>${(x.lines||[]).map(l=>`${l.qty} × ${esc(l.name)}`).join(', ')}</td><td class="r">${money(N(x.total))}<div class="hint" style="margin:0">áfa ${money(N(x.vat))}</div></td></tr>`),'Még nincs vásárlásod.'),[{t:'Bezárás',fn:()=>true}],{icon:'file',wide:true})).catch(e=>toast(errOf(e),'bad'));

/* ---------------- HITELEK & BANKKÁRTYA ---------------- */
PAGES_LIVE.hitelek = () => {
  if(!need3('bank','prods')) return hero('Hitelek','Betöltés…')+loading();
  const m=L3.bank, c=m.card, act=m.loans.filter(l=>['ACTIVE','DEFAULTED'].includes(l.status));
  return hero('Hitelek és bankkártya','Nemesis Nemzeti Bank – hitelbírálat pontszám alapján, annuitásos törlesztés, fedezet, késedelmi díj. Minden mozgás a főkönyvben.',`<button class="btn gold" data-a="e3Loan">${I('plus')}Hitelkérelem</button>`) + `
  <div class="grid g4">${stat('bank','Aktív hitelek',fmt(act.length))+stat('coins','Fennálló tartozás',money(act.reduce((s,l)=>s+N(l.outstanding),0)))+stat('cal','Havi törlesztő',money(act.reduce((s,l)=>s+N(l.installment),0)))+
    stat('wallet','Bankkártya',c?`•••• ${esc(c.last4)}`:'nincs',c?`${c.status==='ACTIVE'?'aktív':'zárolt'} · napi limit ${money(N(c.daily_limit))}`:'igényelhető')}</div>
  <div class="grid gside mt">
    <div class="grid" style="align-content:start">
      ${m.loans.map(l=>`<div class="panel"><div class="ph">${I('bank','gi')} ${esc(l.product)} <span class="sub">– ${l.public_id}${l.business?' · '+esc(l.business):''}</span><span style="margin-left:auto">${tg(LOAN_ST[l.status]||[l.status,''])}</span></div><div class="pb">
        <div class="grid g4">${stat('coins','Hitelösszeg',money(N(l.principal)))+stat('alert','Fennálló',money(N(l.outstanding)))+stat('cal','Törlesztő',money(N(l.installment)),`${l.term_months} hónap`)+stat('chart','Kamat',bp(l.rate_bps),l.missed_count?`${l.missed_count} elmaradt részlet`:'')}</div>
        <details style="margin-top:10px"><summary class="hint" style="cursor:pointer">Törlesztési ütemterv (${l.schedule.length} részlet)</summary>${tbl3(['#','Esedékes','>Tőke','>Kamat','>Késedelmi díj','Állapot'],l.schedule.map(i=>`<tr><td>${i.seq}</td><td>${fd(i.due_at)}</td><td class="r">${money(N(i.principal))}</td><td class="r">${money(N(i.interest))}</td><td class="r">${N(i.late_fee)?money(N(i.late_fee)):'—'}</td><td>${tg(INST_ST[i.status]||[i.status,''])}</td></tr>`))}</details>
        ${l.status==='ACTIVE'||l.status==='DEFAULTED'?`<div style="margin-top:10px"><button class="btn sm gold" data-a="e3PayLoan" data-id="${l.public_id}">${I('cash')}Következő részlet befizetése most</button></div>`:''}
      </div></div>`).join('')||'<div class="panel empty">Nincs hiteled.</div>'}
      ${m.applications.length?`<div class="panel"><div class="ph">${I('file','gi')} Hitelbírálatok</div>${tbl3(['Időpont','Termék','>Összeg','>Pontszám','Döntés','Indoklás'],m.applications.map(a=>`<tr><td class="nw">${dt(a.created_at)}</td><td>${esc(a.product_code)}</td><td class="r">${money(N(a.amount))}</td><td class="r">${a.score}</td><td>${a.decision==='APPROVED'?'<span class="tag g">Jóváhagyva</span>':'<span class="tag r">Elutasítva</span>'}</td><td>${(a.reasons||[]).map(esc).join(' ')}</td></tr>`))}</div>`:''}
    </div>
    <div class="grid" style="align-content:start">
      <div class="panel"><div class="ph">${I('list','gi')} Hiteltermékek</div><div class="pb">${(L3.prods.items||L3.prods).map(p=>`<div class="row" style="flex-wrap:wrap">${esc(p.name)}<b>${bp(p.rate_bps)} · ${money(N(p.min_amount))}–${money(N(p.max_amount))}</b><div class="hint" style="width:100%;margin:2px 0 6px">max. ${p.max_term_months} hónap · fedezet: ${{NONE:'nincs',VEHICLE:'jármű',PROPERTY:'ingatlan'}[p.collateral]}${p.collateral!=='NONE'?` (max. ${bp(p.max_ltv_bps)})`:''} · min. pontszám ${p.min_score}</div></div>`).join('')}</div></div>
      <div class="panel"><div class="ph">${I('wallet','gi')} Bankkártya</div><div class="pb">
        ${c?`<div class="row">Kártyaszám<b>${esc(c.masked)}</b></div><div class="row">Állapot<b>${c.status==='ACTIVE'?'<span class="tag g">Aktív</span>':'<span class="tag r">Zárolt</span>'}</b></div><div class="row">Napi limit<b>${money(N(c.daily_limit))}</b></div>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn sm" data-a="e3Card" data-k="${c.status==='ACTIVE'?'BLOCKED':'ACTIVE'}">${I(c.status==='ACTIVE'?'lock':'unlock')}${c.status==='ACTIVE'?'Zárolás':'Feloldás'}</button><button class="btn sm" data-a="e3CardLim">${I('edit')}Limit</button></div>`
        :`<p class="hint" style="margin-top:0">Bankkártyával a boltokban a bankszámládról fizethetsz, napi limittel.</p><button class="btn gold" data-a="e3CardNew">${I('plus')}Kártya igénylése</button>`}</div></div>
    </div>
  </div>`;
};
A.e3Loan = () => { const ps=(L3.prods.items||L3.prods); const biz=(L3.biz||[]).filter(b=>b.isManager);
  form3('Hitelkérelem', fS('p','Hiteltermék',ps.map(p=>[p.code,`${p.name} – ${bp(p.rate_bps)}`]),'SZEMELYI')+`<div class="grid g2" style="gap:8px"><div>${fI('amount','Összeg (NFt)','500000','inputmode="numeric"')}</div><div>${fI('term','Futamidő (hónap)','12','inputmode="numeric"')}</div></div>`+
    fS('biz','Vállalkozási hitelnél: cég',[['','–'],...biz.map(b=>[b.publicId,b.name])],'')+fI('col','Fedezet (autóhitel: jármű azonosító; lakáshitel: ingatlan azonosító)','')+`<div class="hint" id="e3calc">Tipp: a „Kalkuláció” gombbal előre megnézheted a törlesztőt.</div>
    <button type="button" class="btn sm" data-a="e3Calc">${I('chart')}Kalkuláció</button>`,'Beadás',
    async f=>{ const r=await P3('/bank/loans',{characterId:cid3(),productCode:f.p,amount:String(parseAmt(f.amount)),termMonths:parseAmt(f.term),businessId:f.biz||undefined,collateralId:f.col.trim()||undefined,idempotencyKey:newKey()});
      await re3('bank'); if(!r.approved) throw new Error(`Elutasítva (pontszám ${r.score} < ${r.minScore}): ${(r.reasons||[]).join(' ')}`); return `Jóváhagyva és folyósítva: ${r.loan} · havi ${money(N(r.installment))}`; },'bank'); };
A.e3Calc = () => { const f=mForm(); P3('/bank/preview',{productCode:f.p,amount:String(parseAmt(f.amount)||1),termMonths:parseAmt(f.term)||1}).then(r=>{ const h=$('#e3calc'); if(h) h.innerHTML=`Havi törlesztő: <b>${money(N(r.installment))}</b> · teljes visszafizetés: <b>${money(N(r.total))}</b> · kamat ${bp(r.rateBps)}`; }).catch(e=>mErr(errOf(e))); };
A.e3PayLoan = el => P3(`/bank/loans/${el.dataset.id}/pay`,{characterId:cid3()}).then(r=>{ toast(`Befizetve: ${money(N(r.amount))} · fennálló ${money(N(r.outstanding))}`); re3('bank'); }).catch(e=>toast(errOf(e),'bad'));
A.e3CardNew = () => P3('/bank/card',{characterId:cid3()}).then(()=>{ toast('A bankkártyád elkészült.'); re3('bank'); }).catch(e=>toast(errOf(e),'bad'));
A.e3Card = el => api('/bank/card',{method:'PATCH',body:{characterId:cid3(),status:el.dataset.k}}).then(()=>{ toast(el.dataset.k==='BLOCKED'?'Kártya zárolva.':'Kártya feloldva.'); re3('bank'); }).catch(e=>toast(errOf(e),'bad'));
A.e3CardLim = () => form3('Napi kártyalimit', fI('l','Új napi limit (NFt)',L3.bank.card.daily_limit,'inputmode="numeric"'),'Mentés',async f=>{ await api('/bank/card',{method:'PATCH',body:{characterId:cid3(),dailyLimit:String(parseAmt(f.l))}}); await re3('bank'); return 'Limit módosítva.'; },'edit');

/* ---------------- ADÓZÁS ---------------- */
PAGES_LIVE.adozas = () => {
  if(!need3('tax')) return hero('Adózás','Betöltés…')+loading();
  const t=L3.tax, r=t.rates;
  return hero('Adózás','Adókulcsok és a te adóterheid – minden adó a főkönyvön, a NAV számlájára.') + `
  <div class="grid g3">${stat('file','SZJA',bp(r.incomeTaxBps),'a bruttó bérből')+stat('users','Munkavállalói járulék',bp(r.employeeContribBps),'a bruttó bérből')+stat('cart','Áfa',bp(r.vatBps),'a bolti árakban benne van')}</div>
  <div class="grid g3 mt">${stat('home','Ingatlanadó',bp(r.propertyTaxBps),'éves, havonta beszedve')+stat('car','Gépjárműadó',bp(r.vehicleTaxBps),'éves, havonta beszedve')+stat('building','Vállalkozási adó',bp(r.businessTaxBps),'a havi működési nyereség után')}</div>
  <div class="grid g2 mt">
    <div class="panel"><div class="ph">${I('cash','gi')} Bérből levont adók (összesen)</div><div class="pb">
      <div class="row">Bruttó bér<b>${money(N(t.payroll.gross))}</b></div><div class="row">SZJA<b class="neg">${money(N(t.payroll.it))}</b></div><div class="row">Munkavállalói járulék<b class="neg">${money(N(t.payroll.ee))}</b></div><div class="row">Nettó<b class="pos">${money(N(t.payroll.net))}</b></div>
      <div class="row" style="margin-top:8px">Vásárlásaid áfatartalma<b>${money(N(t.vatPaid))}</b></div></div></div>
    <div class="panel"><div class="ph">${I('list','gi')} Vagyonadók és bírságok</div>${tbl3(['Időpont','Megnevezés','>Összeg'],t.assetTaxes.map(x=>`<tr><td class="nw">${dt(x.created_at)}</td><td>${esc(x.reason)}</td><td class="r neg">${money(N(x.amount))}</td></tr>`),'Még nem volt ilyen terhelés.')}</div>
  </div>
  <div class="hint" style="margin-top:10px">Az adókulcsokat a tulajdonos a Gazdasági szabályozásban módosíthatja (indoklással, naplózva). Az ütemező havonta szedi be az ingatlan-, gépjármű- és vállalkozási adót; ugyanarra az időszakra kétszer nem terhel.</div>`;
};

/* ---------------- GAZDASÁGI STATISZTIKÁK ---------------- */
PAGES_LIVE.statisztika = () => {
  if(!need3('stats')) return hero('Gazdasági statisztikák','Betöltés…')+loading();
  const s=L3.stats, c=s.cpi, w=s.wages, u=s.unemployment, pi=s.propertyIndex, vi=s.vehicleIndex, b=s.businesses, m=s.money, bu=s.budget;
  const card=(ic,n,x,val,sub)=>`<div class="panel stat"><small>${I(ic)}${n}</small>${x.available?`<b>${val}</b>${sub?`<em>${sub}</em>`:''}`:NA3(x)}</div>`;
  return hero('Gazdasági statisztikák',`Csak teljesült ügyletekből számolva · játékidő: ${esc(s.gameTime.gameLocal)} (×${s.gameTime.scale})`,`<button class="btn" data-a="e3StatRe">${I('refresh')}Frissítés</button>`) + `
  <div class="grid g4">${card('chart','Fogyasztói árindex',c,c.index?String(c.index).replace('.',','):'',c.available?`infláció: ${String(c.inflationPercent).replace('.',',')}% (${c.periodDays} nap)`:'')+
    card('cash','Átlagbér (bruttó / óra)',w,w.avgGrossHourly!=null?money(w.avgGrossHourly):'',w.available?`${w.workers} dolgozó, ${w.payslips} bérjegyzék`:'')+
    card('users','Munkanélküliség',u,u.ratePercent!=null?String(u.ratePercent).replace('.',',')+'%':'',u.available?`${u.unemployed} / ${u.activeCharacters} aktív karakter`:'')+
    stat('coins','Pénzmennyiség',money(N(m.moneySupply)),m.moneySupplyGrowthPercent30d==null?'növekedés: elégtelen adat':`30 napos növekedés: ${String(m.moneySupplyGrowthPercent30d).replace('.',',')}%`)}</div>
  <div class="grid g4 mt">${card('home','Ingatlan-árindex (Ft/m²)',pi,pi.avgPricePerM2?money(pi.avgPricePerM2):'',pi.available?`${pi.sales} adásvétel`:'')+card('car','Használtautó-index',vi,vi.index?String(vi.index).replace('.',',')+'%':'',vi.available?'az új ár %-ában':'')+
    stat('building','Aktív vállalkozások',fmt(N(b.active)),`EV ${b.ev} · Bt ${b.bt} · Kft ${b.kft} · Zrt ${b.zrt}`)+stat('brief','Foglalkoztatottak',fmt(b.privateEmployees+b.stateEmployees),`céges ${b.privateEmployees} · állami ${b.stateEmployees}`)}</div>
  <div class="grid g2 mt">
    <div class="panel"><div class="ph">${I('tag','gi')} Termékárak (utolsó ${c.periodDays||30} nap, teljesült vásárlások)</div>${tbl3(['Termék','>Átlagár','>Ügyletek'],(c.priceLevels||[]).map(p=>`<tr><td>${esc(p.name||p.item)}</td><td class="r">${money(p.avgPrice)}</td><td class="r">${p.transactions}</td></tr>`),'Még nem volt bolti vásárlás.')}
      ${c.available?tbl3(['Kosár','>Bázis','>Most','>Változás','>Súly'],c.basket.map(x=>`<tr><td>${esc(x.name)}</td><td class="r">${money(x.base)}</td><td class="r">${money(x.current)}</td><td class="r">${amtQ(x.changePercent)}%</td><td class="r">${String(x.weight).replace('.',',')}%</td></tr>`)):''}</div>
    <div class="panel"><div class="ph">${I('layers','gi')} Kereslet és kínálat – állami nyersanyagforrások</div>${tbl3(['Forrás','>Ár','>Alapár %','>Napi kihasználtság'],s.supplyDemand.npcSources.map(x=>`<tr><td>${esc(x.name)}<div class="hint" style="margin:0">${esc(x.item)}</div></td><td class="r">${money(N(x.unit_price))}</td><td class="r">${String(x.priceVsBasePercent).replace('.',',')}%</td><td class="r">${x.utilizationPercent==null?'—':String(x.utilizationPercent).replace('.',',')+'%'}</td></tr>`))}</div>
  </div>
  <div class="grid g2 mt">
    <div class="panel"><div class="ph">${I('swap','gi')} Pénzforgalom jogcímenként (30 nap)</div>${tbl3(['Jogcím','>Tételek','>Forgalom'],m.byType30d.map(x=>`<tr><td>${esc(TYPE_HU[x.type]||x.type)}</td><td class="r">${fmt(x.n)}</td><td class="r">${money(N(x.volume))}</td></tr>`))}
      <div class="pb hint">Forgalomban (játékosok és cégek): ${money(N(m.circulation))} · kibocsátás 30 nap alatt: ${money(N(m.issuedLast30d))}. A pénzmennyiség növekedése külön mutató, nem része az árindexnek.</div></div>
    <div class="panel"><div class="ph">${I('flag','gi')} Állami költségvetés – ${bu.period}</div>${tbl3(['Tétel','Irány','>Terv','>Tény'],bu.lines.map(l=>`<tr><td>${esc(l.category)}</td><td>${l.direction==='IN'?'<span class="tag g">Bevétel</span>':'<span class="tag r">Kiadás</span>'}</td><td class="r">${l.planned?money(N(l.planned)):'—'}</td><td class="r">${money(N(l.actual))}</td></tr>`),'Ebben a hónapban még nincs állami pénzmozgás.')}
      <div class="pb"><div class="row">Bevétel összesen<b class="pos">${money(N(bu.totalIncome))}</b></div><div class="row">Kiadás összesen<b class="neg">${money(N(bu.totalExpense))}</b></div><div class="row">Egyenleg<b>${amt(bu.balance)}</b></div></div></div>
  </div>
  <div class="hint" style="margin-top:10px">Generálva: ${dt(s.generatedAt)} · Ha egy mutatóhoz kevés a teljesült ügylet, a rendszer nem becsül: „elégtelen adat” jelzést mutat.</div>`;
};
A.e3StatRe = () => re3('stats');

/* ---------------- ÜGYINTÉZÉS (gazdasági modulok) ---------------- */
PAGES_LIVE.ugyintezes = () => {
  const box=(href,ic,t,d)=>`<a class="panel qc" href="#${href}" style="padding:16px;display:block"><b style="display:flex;gap:8px;align-items:center;font-size:15px">${I(ic,'gi')}${t}</b><div class="hint" style="margin:6px 0 0">${d}</div></a>`;
  return hero('Ügyintézés','Gazdasági ügyintézés valódi adatokkal. Az okmányirodai és hatósági modulok a következő fázisban érkeznek.') + `
  <div class="sec-t">Gazdasági ügyek</div>
  <div class="grid g3">${box('vallalkozasok','building','Cégügyek','Alapítás, telephely, engedélyek, üzletrész, eladás, megszüntetés')+box('adozas','file','Adózás','Adókulcsok, bérből levont adók, vagyonadók és bírságok')+box('hitelek','bank','Hitelek és bankkártya','Hitelkérelem, ütemterv, törlesztés, kártyalimit')+
    box('allasok','brief','Állásportál','Állások, jelentkezések, munkaszerződés')+box('munka','clock','Munkahelyem','Munkaidő, bérjegyzékek, felmondás')+box('statisztika','chart','Gazdasági statisztikák','Árindex, bérek, munkanélküliség, költségvetés')}</div>
  <div class="sec-t" style="margin-top:18px">Hatósági ügyek <span class="tag o" style="font-size:11px">DEMÓ – következő fázis</span></div>
  <div class="panel empty">Okmányok (személyi, jogosítvány-vizsga), anyakönyv, rendőrségi ügyek és bírságok kezelése – ezek még nincsenek bekötve a valódi rendszerbe, ezért itt nem jelennek meg demóadatok.</div>`;
};

/* ---------------- FŐPULT: valódi mini-térkép ---------------- */
PAGES_LIVE.fooldal = () => {
  const h=PAGES.fooldal();
  const ok=need('map'); const n=ok?liveLocs().length:0;
  // a demó jelölők és a demó-pozíció helyett a valódi térkép (adatbázis-helyszínek) kerül a kártyába
  return h.replace(/<div class="mapbox">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*<div class="panel">\s*<div class="ph">/, `<div class="mapbox" style="display:block;height:auto"><div id="mapslot" style="height:300px;border-radius:0 0 12px 12px;overflow:hidden">${ok?'':'<div class="empty" style="padding:30px">Térkép betöltése…</div>'}</div>
    <div class="hint" style="margin:6px 12px 10px">${ok?`${n} helyszín az adatbázisból · saját ingatlanok, eladó ingatlanok, intézmények, munkahelyek`:''}</div></div></div>
    <div class="panel"><div class="ph">`);
};
AFTER.fooldal_live = () => { if(!$('#mapslot')) return; ensureMap(); requestAnimationFrame(placeMap); setTimeout(placeMap,120); if(L2.map&&mapReady) setTimeout(sendPins,150); };

/* ---------------- OWNER: ÉLŐ GAZDASÁG ---------------- */
const E3A={ kind:'recipes', period:new Date().toISOString().slice(0,7) };
async function eco3Load(d){
  const [an,bz,bk,bu,pr,sc,cat,br,ev]=await Promise.all([api('/owner/economy/anomalies'),api('/owner/economy/businesses'),api('/owner/economy/bank'),api('/owner/economy/budget?period='+E3A.period),api('/owner/economy/procurements'),api('/owner/economy/scheduler'),
    api('/owner/economy/catalog/'+E3A.kind),can('bridge.manage')?api('/owner/economy/bridge'):null,can('bridge.manage')?api('/owner/economy/bridge/events'):null]);
  Object.assign(d,{e3an:an,e3bz:bz.items,e3bk:bk.banks,e3bu:bu,e3pr:pr.items,e3sc:sc,e3cat:cat,e3br:br,e3ev:ev});
}
function eco3Body(d){ if(!d.e3an) return loading(); const an=d.e3an, sc=d.e3sc, cat=d.e3cat, bu=d.e3bu;
  const ed=can('economy.manage'), sp=can('gov.spend');
  const cols=cat.items.length?Object.keys(cat.items[0]).filter(k=>!['updated_at'].includes(k)):[];
  return `<p class="hint" style="margin:0 0 12px">Minden módosítás indoklást kér és az audit-naplóba kerül. Az NFt kizárólag virtuális játékpénz – valódi pénzre nem váltható.</p>
  <div class="grid g4">${stat('alert','Elakadt ütemezett események',fmt(an.failedScheduledEvents.length))+stat('bank','Késedelmes hitelek',fmt(an.lateLoans.length))+stat('route','Lejárt szállítmányok',fmt(an.overdueShipments.length))+stat('tag','Szélsőséges árszórás',fmt(an.extremePriceSpread.length))}</div>
  <div class="panel mt"><div class="ph">${I('clock','gi')} Világidő – ütemező <span class="sub">játékidő: ${esc(sc.gameTime.gameLocal)} · ütemező: ${sc.enabled?'<b class="pos">BE</b>':'<b class="neg">KI</b>'} · automatikus adó/díj: ${sc.autoCharges?`<b class="pos">BE</b>${sc.chargesSince?' ('+fd(sc.chargesSince)+' óta, csak az ezután kezdődő időszakokra)':''}`:'<b>KI</b>'} · automatikus bér: ${sc.autoPayroll?'BE':'KI'} · ${sc.counts.map(c=>`${c.status}: ${c.n}`).join(' · ')}</span>${can('system.ops')?`<button class="more" data-a="e3Tick">${I('refresh')}Esedékes események futtatása</button>`:''}</div>
    ${tbl3(['#','Esemény','Esedékes','Állapot','Próbák','Eredmény / hiba',''],sc.items.slice(0,40).map(e=>`<tr><td>${e.id}</td><td>${esc(e.kind)}<div class="hint" style="margin:0">${esc(e.idem_key)}</div></td><td class="nw">${dt(e.run_at)}</td><td><span class="tag ${e.status==='DONE'?'g':e.status==='FAILED'?'r':e.status==='RUNNING'?'y':''}">${e.status}</span></td><td>${e.attempts}</td>
      <td style="max-width:360px;font-size:12px">${esc(e.last_error||JSON.stringify(e.result||'').slice(0,160))}</td><td>${can('system.ops')&&e.status==='FAILED'?`<button class="btn sm" data-a="e3Retry" data-id="${e.id}">Újra</button>`:''}</td></tr>`))}</div>
  <div class="panel mt"><div class="ph">${I('edit','gi')} Gazdasági katalógusok
    <div class="tabs" style="margin:0 0 0 auto">${[['jobs','Munkakörök, bérek'],['recipes','Receptek'],['products','Termékek'],['sources','Nyersanyagforrások'],['loan-products','Hiteltermékek']].map(([k,n])=>`<button class="${E3A.kind===k?'on':''}" data-a="e3Kind" data-k="${k}">${n}</button>`).join('')}</div></div>
    ${tbl3([...cols,''],cat.items.map(r=>`<tr>${cols.map(k=>`<td style="font-size:12px;max-width:220px">${esc(typeof r[k]==='object'&&r[k]!==null?JSON.stringify(r[k]):String(r[k]))}</td>`).join('')}<td>${ed?`<button class="btn sm" data-a="e3CatEd" data-id="${esc(r.code)}">${I('edit')}</button>`:''}</td></tr>`))}
    ${ed&&cat.creatable?`<div class="pb"><button class="btn sm gold" data-a="e3CatNew">${I('plus')}Új elem</button> <span class="hint">Szerkeszthető mezők: ${cat.editable.join(', ')}</span></div>`:`<div class="pb hint">Szerkeszthető mezők: ${cat.editable.join(', ')}</div>`}</div>
  <div class="grid g2 mt">
    <div class="panel"><div class="ph">${I('bank','gi')} Bankok mérlege ${ed?`<button class="more" data-a="e3Capz">${I('plus')}Tőkeemelés</button>`:''}</div>${tbl3(['Bank','>Tartalék','>Kihelyezett hitel','>Nemteljesítő','>Kamatbevétel','>Hitelből teremtett pénz',''],d.e3bk.map(b=>`<tr><td><b>${esc(b.name)}</b><div class="hint" style="margin:0">min. tartalék ${money(N(b.min_reserve))} · kintlévőség max ${bp(b.max_exposure_bps)}</div></td><td class="r">${money(N(b.reserve))}</td><td class="r">${money(N(b.loansActive))}</td><td class="r neg">${money(N(b.loansDefaulted))}</td><td class="r">${money(N(b.income))}</td><td class="r">${money(N(b.creditCreated))}</td>
      <td>${ed?`<button class="btn sm" data-a="e3BankEd" data-id="${b.code}">${I('edit')}</button>`:''}</td></tr>`))}<div class="pb hint">Hitelből pénzteremtés csak a „bank_credit_creation_limit” keretig, külön főkönyvi tételtípussal (CREDIT_CREATION) és audit-bejegyzéssel történhet.</div></div>
    <div class="panel"><div class="ph">${I('flag','gi')} Költségvetés – terv / tény <input class="inp" style="width:110px;height:30px;margin-left:auto" id="e3per" value="${E3A.period}" data-enter="e3Per">${sp?`<button class="more" data-a="e3Bud">${I('edit')}Terv</button>`:''}</div>
      ${tbl3(['Tétel','Irány','>Terv','>Tény'],bu.lines.map(l=>`<tr><td>${esc(l.category)}</td><td>${l.direction==='IN'?'Bevétel':'Kiadás'}</td><td class="r">${l.planned?money(N(l.planned)):'—'}</td><td class="r">${money(N(l.actual))}</td></tr>`))}
      <div class="pb" style="display:flex;gap:8px;flex-wrap:wrap">${sp?`<button class="btn sm" data-a="e3Pay" data-k="PROCUREMENT">${I('cart')}Állami beszerzés</button><button class="btn sm" data-a="e3Pay" data-k="SUBSIDY">${I('gift')}Támogatás</button>`:''}${can('economy.charge')?`<button class="btn sm red" data-a="e3Fine">${I('alert')}Bírság</button>`:''}${can('taxes.run')?`<button class="btn sm" data-a="e3BizTax">${I('file')}Vállalkozási adó beszedése</button>`:''}${can('jobs.manage')?`<button class="btn sm" data-a="e3StatePay">${I('cash')}Állami bérfizetés</button>`:''}</div></div>
  </div>
  <div class="panel mt"><div class="ph">${I('building','gi')} Vállalkozások</div>${tbl3(['Cég','Forma','Állapot','>Egyenleg','>Dolgozók','Alapítva',''],d.e3bz.map(b=>`<tr><td><b>${esc(b.name)}</b><div class="hint" style="margin:0">${b.public_id} · ${esc(b.tax_number)}</div></td><td>${b.legal_form}</td><td>${b.status==='ACTIVE'?'<span class="tag g">Aktív</span>':`<span class="tag r">${b.status}</span>`}</td><td class="r">${money(N(b.balance))}</td><td class="r">${b.employees}</td><td>${fd(b.created_at)}</td>
    <td>${ed&&b.status!=='DISSOLVED'?`<button class="btn sm ${b.status==='ACTIVE'?'red':''}" data-a="e3BizSt" data-id="${b.public_id}" data-k="${b.status==='ACTIVE'?'SUSPENDED':'ACTIVE'}">${b.status==='ACTIVE'?'Felfüggesztés':'Visszaállítás'}</button>`:''}</td></tr>`),'Még nincs vállalkozás.')}</div>
  <div class="grid g2 mt">
    <div class="panel"><div class="ph">${I('alert','gi')} Rendellenességek</div><div class="pb">
      ${[['Késedelmes hitelek',an.lateLoans.map(l=>`${l.public_id}: ${l.missed_count} elmaradt, ${money(N(l.outstanding))}`)],['Lejárt határidejű szállítmányok',an.overdueShipments.map(s=>`${s.public_id} (${s.status})`)],['Szélsőséges bolti árszórás (7 nap)',an.extremePriceSpread.map(p=>`${p.item_code}: ${money(N(p.min))} – ${money(N(p.max))}`)],['Üres céges számlák',an.emptyBusinessAccounts.map(b=>`${b.public_id} ${esc(b.name)}`)],['Sikertelen ütemezett események',an.failedScheduledEvents.map(e=>`#${e.id} ${e.kind}: ${esc(e.last_error||'')}`)]]
        .map(([t,a])=>`<div class="row" style="flex-wrap:wrap">${t}<b>${a.length}</b>${a.length?`<div class="hint" style="width:100%;margin:2px 0 6px">${a.slice(0,8).join('<br>')}</div>`:''}</div>`).join('')}</div></div>
    <div class="panel"><div class="ph">${I('swap','gi')} Game Bridge (v1) ${can('bridge.manage')?`<button class="more" data-a="e3BrNew">${I('plus')}Kliens</button>`:''}</div>${d.e3br?`<div class="pb hint" style="margin-top:0">Mock adapter: ${d.e3br.mockEnabled?'<span class="tag y">bekapcsolva (fejlesztői)</span>':'<span class="tag">kikapcsolva</span>'} · éles bridge: ${d.e3br.liveEnabled?'<span class="tag g">engedélyezve</span>':'<span class="tag">nincs engedélyezve</span>'}. Ez nem GTA VI API – platformfüggetlen eseményfelület; a mock kliens csak teszt-fiókokra hat.</div>
      ${tbl3(['Kliens','Mód','Kulcs','Állapot',''],d.e3br.items.map(c=>`<tr><td>${esc(c.name)}</td><td>${c.mode}</td><td style="font-size:12px">${esc(c.key_id)}</td><td>${c.active?'<span class="tag g">Aktív</span>':'<span class="tag">Letiltva</span>'}</td><td>${c.active?`<button class="btn sm red" data-a="e3BrOff" data-id="${esc(c.key_id)}">Letiltás</button>`:''}</td></tr>`),'Nincs bridge-kliens.')}
      ${tbl3(['Esemény','Típus','Kliens','Állapot','Hiba'],(d.e3ev.items||[]).slice(0,15).map(e=>`<tr><td class="nw" style="font-size:12px">${dt(e.received_at)}</td><td>${e.type}</td><td>${esc(e.client)}</td><td><span class="tag ${e.status==='ACCEPTED'?'g':'r'}">${e.status}</span></td><td style="font-size:12px">${esc(e.error||'')}</td></tr>`),'Még nem érkezett esemény.')}`:'<div class="pb hint">Nincs jogosultság.</div>'}</div>
  </div>`;
}
const reason3=fI('reason','Indoklás (kötelező, naplózva)','');
const ownerDo=async(p,b,m)=>{ await api(p,{method:b.__m||'POST',body:(delete b.__m,b)}); ADM.data.e3an=null; await admLoad(); return m; };
A.e3Tick = () => P3('/owner/economy/scheduler/tick',{}).then(r=>{ toast(`${r.processed} esemény feldolgozva.`); admLoad(); }).catch(e=>toast(errOf(e),'bad'));
A.e3Retry = el => P3(`/owner/economy/scheduler/${el.dataset.id}/retry`,{}).then(()=>{ toast('Újrafuttatva.'); admLoad(); }).catch(e=>toast(errOf(e),'bad'));
A.e3Kind = el => { E3A.kind=el.dataset.k; ADM.data.e3an=null; render(); admLoad(); };
A.e3Per = () => { E3A.period=($('#e3per')||{}).value||E3A.period; ADM.data.e3an=null; admLoad(); };
A.e3CatEd = el => { const row=ADM.data.e3cat.items.find(r=>r.code===el.dataset.id); const ed=ADM.data.e3cat.editable; const cur=Object.fromEntries(ed.map(k=>[k,row[k]]));
  form3(`Módosítás – ${el.dataset.id}`, `<label class="fl">Változtatások (JSON – csak a módosítandó mezők)</label><textarea class="inp" name="ch" rows="9" style="font-family:monospace;font-size:12px">${esc(JSON.stringify(cur,null,1))}</textarea>`+reason3,'Mentés',
    async f=>{ let ch; try{ ch=JSON.parse(f.ch); }catch(e){ throw new Error('Érvénytelen JSON.'); } const diff=Object.fromEntries(Object.entries(ch).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(cur[k]))); if(!Object.keys(diff).length) throw new Error('Nincs változtatás.');
      return ownerDo(`/owner/economy/catalog/${E3A.kind}/${el.dataset.id}`,{__m:'PATCH',changes:diff,reason:f.reason},'Mentve és naplózva.'); },'edit',true); };
A.e3CatNew = () => form3('Új katalóguselem', `<label class="fl">Adatok (JSON, „code” kötelező)</label><textarea class="inp" name="d" rows="9" style="font-family:monospace;font-size:12px">{"code":""}</textarea>`+reason3,'Létrehozás',
  async f=>{ let d; try{ d=JSON.parse(f.d); }catch(e){ throw new Error('Érvénytelen JSON.'); } return ownerDo(`/owner/economy/catalog/${E3A.kind}`,{data:d,reason:f.reason},'Létrehozva és naplózva.'); },'plus',true);
A.e3Capz = () => form3('Banki tőkeemelés (Államkincstár → bank)', fI('a','Összeg (NFt)','','inputmode="numeric"')+reason3,'Tőkeemelés',async f=>ownerDo('/owner/economy/bank/capitalize',{amount:String(parseAmt(f.a)),reason:f.reason,idempotencyKey:newKey()},'A bank tartaléka megemelve.'),'bank');
A.e3BankEd = el => { const b=ADM.data.e3bk.find(x=>x.code===el.dataset.id); form3(`Likviditási szabályok – ${b.name}`, fI('r','Minimális tartalék (NFt)',b.min_reserve,'inputmode="numeric"')+fI('e','Max. kintlévőség (bp; 8000 = 80%)',b.max_exposure_bps,'inputmode="numeric"')+reason3,'Mentés',
  async f=>ownerDo(`/owner/economy/bank/${b.code}`,{__m:'PATCH',minReserve:String(parseAmt(f.r)),maxExposureBps:parseAmt(f.e),reason:f.reason},'Mentve.'),'edit'); };
A.e3Bud = () => form3('Költségvetési terv', fI('period','Időszak (ÉÉÉÉ-HH)',E3A.period)+fI('cat','Tétel (kategória)','')+fS('dir','Irány',[['IN','Bevétel'],['OUT','Kiadás']],'IN')+fI('planned','Tervezett összeg (NFt)','','inputmode="numeric"')+reason3,'Mentés',
  async f=>ownerDo('/owner/economy/budget',{period:f.period,category:f.cat,direction:f.dir,planned:String(parseAmt(f.planned)),reason:f.reason},'Terv mentve.'),'flag');
A.e3Pay = el => form3(el.dataset.k==='SUBSIDY'?'Állami támogatás':'Állami beszerzés', fI('b','Vállalkozás (CEG-…)','')+fI('a','Összeg (NFt)','','inputmode="numeric"')+fI('desc','Megnevezés','')+reason3,'Kifizetés',
  async f=>ownerDo('/owner/economy/pay-business',{kind:el.dataset.k,businessId:f.b.trim(),amount:String(parseAmt(f.a)),description:f.desc,reason:f.reason,idempotencyKey:newKey()},'Kifizetve az Államkincstárból.'),'cart');
A.e3Fine = () => form3('Bírság', fI('b','Vállalkozás (CEG-…) – vagy','')+fI('c','Karakter (NB-…)','')+fI('a','Összeg (NFt)','','inputmode="numeric"')+reason3,'Kiszabás',
  async f=>ownerDo('/owner/economy/fine',{businessId:f.b.trim()||undefined,characterId:f.c.trim()||undefined,amount:String(parseAmt(f.a)),reason:f.reason,idempotencyKey:newKey()},'Bírság kiszabva.'),'alert');
A.e3BizTax = () => form3('Vállalkozási adó beszedése', fI('p','Időszak (ÉÉÉÉ-HH)',E3A.period),'Beszedés',async f=>{ const r=await P3('/owner/economy/business-tax',{period:f.p}); admLoad(); return `${r.charged} cég, összesen ${money(N(r.total))}; nem nyereséges: ${r.noProfit}; hátralék: ${r.arrears.length}`; },'file');
A.e3StatePay = () => form3('Állami bérfizetés', fI('p','Időszak (ÉÉÉÉ-HH) – idempotencia-kulcs',E3A.period),'Kifizetés',async f=>{ const r=await P3('/owner/economy/state-payroll',{period:f.p}); admLoad(); return r.payroll?`Kifizetve: ${r.payroll}, nettó ${money(N(r.net))}`:'Nincs elszámolandó állami munkaidő.'; },'cash');
A.e3BizSt = el => form3(el.dataset.k==='SUSPENDED'?'Vállalkozás felfüggesztése':'Vállalkozás visszaállítása', reason3,'Mentés',async f=>ownerDo(`/owner/economy/businesses/${el.dataset.id}/status`,{status:el.dataset.k,reason:f.reason},'Mentve.'),'building');
A.e3BrNew = () => form3('Game Bridge kliens', fI('n','Név','')+fS('m','Mód',[['MOCK','MOCK – szimulált adapter (csak teszt-fiókokra)'],['LIVE','LIVE – éles játékszerver (BRIDGE_LIVE=on kell)']],'MOCK')+reason3,'Létrehozás',
  async f=>{ const r=await P3('/owner/economy/bridge/clients',{name:f.n,mode:f.m,reason:f.reason}); setTimeout(()=>modal('Bridge-kliens titka',`<p class="hint">Csak most látható – másold ki és tárold biztonságosan.</p><div class="row">Kulcs<b style="font-family:monospace">${esc(r.keyId)}</b></div><div class="row">Titok<b style="font-family:monospace;word-break:break-all">${esc(r.secret)}</b></div>`,[{t:'Bezárás',fn:()=>true}],{icon:'key'}),50); admLoad(); return ''; },'key');
A.e3BrOff = el => form3('Kliens letiltása', reason3,'Letiltás',async f=>ownerDo(`/owner/economy/bridge/clients/${el.dataset.id}/disable`,{status:'SUSPENDED',reason:f.reason},'Letiltva.'),'lock');

/* üzenetek: éles módban nincs demó-levelezés */
const _mail=A.mail; A.mail = () => { if(!(LIVE.on&&LIVE.me)) return _mail(); closeDD(); modal('Üzenetek','<p class="hint" style="margin:0">A játékosok közötti üzenetküldés a következő fázisban érkezik. Éles módban nem jelenítünk meg demó beszélgetéseket.</p>',[{t:'Bezárás',fn:()=>true}],{icon:'mail'}); };

/* ================================================================
   CORE ENGINE 4.0 – ÁLLAM & KÖZSZOLGÁLTATÁSOK (élő API, fiktív NEMESIS RP rendszer)
   Minden adat valódi backendből jön; a jogosultságot MINDEN végpont a szerveren ellenőrzi –
   a felület csak elrejti, amihez a karakternek nincs IC jogosultsága.
   ================================================================ */
const G = { cid:null, mine:null, types:null, docs:null, fines:null, tax:null, veh:null, health:null, prison:null, cases:null, inst:null, laws:null, calls:null,
  board:null, mdt:{}, med:{}, court:{}, fx:{}, ld:{}, tab:{ ugy:'att', mdt:'keres', med:'beteg', bir:'ugyek', fr:null, frt:'tagok', int:'lista' } };
const GLOAD = {
  mine:  async()=>{ G.mine=await api(`/gov/institutions/mine?${cidQ()}`); },
  types: async()=>{ G.types=await api('/gov/citizen/document-types'); },
  docs:  async()=>{ G.docs=await api(`/gov/citizen/documents?${cidQ()}`); },
  fines: async()=>{ G.fines=(await api(`/gov/citizen/fines?${cidQ()}`)).items; },
  tax:   async()=>{ G.tax=await api(`/gov/citizen/tax?${cidQ()}`); },
  veh:   async()=>{ G.veh=await api(`/gov/citizen/vehicles?${cidQ()}`); },
  health:async()=>{ G.health=await api(`/gov/health/mine?${cidQ()}`); },
  prison:async()=>{ G.prison=await api(`/gov/prison/me?${cidQ()}`); },
  cases: async()=>{ G.cases=await api(`/gov/justice/cases?${cidQ()}`); },
  inst:  async()=>{ G.inst=(await api('/gov/institutions')).items; },
  laws:  async()=>{ G.laws=(await api('/gov/justice/laws')).items; },
  calls: async()=>{ G.calls=(await api(`/gov/dispatch/my-calls?${cidQ()}`)).items; },
  board: async()=>{ G.board=await api(`/gov/dispatch/board?${cidQ()}`); },
};
function needG(...ks){
  if(G.cid!==(LIVE.char&&LIVE.char.id)){ Object.keys(GLOAD).forEach(k=>G[k]=null); G.mdt={}; G.med={}; G.court={}; G.fx={}; G.cid=LIVE.char&&LIVE.char.id; }
  const miss=ks.filter(k=>G[k]==null); const tag=miss.join();
  if(miss.length && !G.ld[tag]){ G.ld[tag]=1; (async()=>{ for(const k of miss) await GLOAD[k](); })().catch(e=>{ toast(errOf(e),'bad'); }).finally(()=>{ delete G.ld[tag]; render(); }); }
  return !miss.length;
}
async function reG(...ks){ for(const k of ks) G[k]=null; try{ for(const k of ks) await GLOAD[k](); await loadEco(); }catch(e){ toast(errOf(e),'bad'); } render(); }
const gp = p => !!(G.mine && G.mine.memberships.some(m=>m.permissions.includes(p)));
const gm = t => G.mine && G.mine.memberships.find(m=>m.type===t);
const onDuty = () => G.mine && G.mine.duty;
const G_ST = { VALID:['Érvényes','g'], SUSPENDED:['Felfüggesztve','o'], REVOKED:['Visszavonva','r'], EXPIRED:['Lejárt','r'], REPLACED:['Lecserélve',''],
  SUBMITTED:['Elbírálásra vár','o'], APPROVED:['Jóváhagyva','g'], REJECTED:['Elutasítva','r'], UNPAID:['Fizetendő','o'], PAID:['Kifizetve','g'], CANCELLED:['Törölve',''], APPEALED:['Fellebbezve','b'], ENFORCED:['Végrehajtás alatt','r'],
  OPEN:['Nyitott','o'], INVESTIGATING:['Nyomozás','b'], CLOSED:['Lezárva',''], NEW:['Új','o'], ASSIGNED:['Kiosztva','b'], EN_ROUTE:['Úton','y'], ON_SCENE:['Helyszínen','g'],
  FILED:['Benyújtva','o'], SCHEDULED:['Kitűzve','b'], JUDGED:['Ítélet született','y'], FINAL:['Jogerős','g'], DISMISSED:['Megszüntetve',''], ISSUED:['Kihirdetve','y'], OVERTURNED:['Hatályon kívül','r'],
  IN_CUSTODY:['Fogvatartva','r'], RELEASED:['Szabadult','g'], PAROLED:['Feltételesen szabadlábon','g'], CHARGED:['Vádemelés','o'], TRANSFERRED:['Átszállítva',''], PENDING:['Függőben','o'], IN_PROGRESS:['Folyamatban','b'], COMPLETED:['Teljesítve','g'],
  AVAILABLE:['Szabad','g'], BUSY:['Foglalt','o'], OFFLINE:['Nem elérhető',''], ACTIVE:['Aktív','g'], DEREGISTERED:['Forgalomból kivonva','r'], REQUESTED:['Kérelmezve','o'] };
const gst = s => tg(G_ST[s]||[s||'—','']);
const SRV_HU = { POLICE:'Rendőrség', EMS:'Mentőszolgálat', FIRE:'Tűzoltóság' };
const SRV_C = { POLICE:'#4d8dff', EMS:'#ff4d55', FIRE:'#f0a63a' };
const FICT = '<div class="fict">NEMESIS RP · FIKTÍV JÁTÉKBELI OKMÁNY · NEM VALÓDI HATÓSÁGI IRAT</div>';
const dutyBar = (type, label) => { const m=gm(type); if(!m) return ''; const d=onDuty();
  return `<div class="panel" style="margin-bottom:12px"><div class="pb" style="padding-top:14px;display:flex;gap:12px;align-items:center;flex-wrap:wrap">
    <span class="tag ${d?'g':''}">${I('clock')}${d?`Szolgálatban ${dt(d.started_at)} óta${d.unit?' · '+esc(d.unit):''}`:'Szolgálaton kívül'}</span>
    <span class="hint" style="margin:0">${esc(m.name)} · ${esc(m.rank)} · jelvény: <b>${esc(m.badge||'—')}</b></span>
    <span style="margin-left:auto;display:flex;gap:8px">${d?`<button class="btn sm" data-a="gDutyEnd">${I('x')}Szolgálat vége</button>`:`<button class="btn sm gold" data-a="gDuty" data-k="${m.institution}">${I('check')}Szolgálatba lépés (${label})</button>`}</span></div>
    <div class="hint" style="margin:0 16px 12px">A webes szolgálat csak a ${label} felület használatára jogosít; a fizetett munkaidőt a játékszerver (Game Bridge) jelenti. Minden lekérdezés naplózott.</div></div>`; };
A.gDuty = el => form3('Szolgálatba lépés', fI('cs','Hívójel (opcionális)','')+fI('unit','Egység hívójele / azonosítója (opcionális)',''), 'Szolgálatba lépek', async f=>{ await P3('/gov/institutions/duty/start',{characterId:cid3(),institutionId:el.dataset.k,callsign:f.cs||undefined,unitId:f.unit||undefined}); await reG('mine'); return 'Szolgálatban vagy.'; },'check');
A.gDutyEnd = () => P3('/gov/institutions/duty/end',{characterId:cid3()}).then(()=>{ toast('Szolgálat lezárva.'); reG('mine'); }).catch(e=>toast(errOf(e),'bad'));
const gTabs = (k, list) => `<div class="tabs">${list.map(([id,n,ic])=>`<button style="display:inline-flex;align-items:center;gap:6px" class="${G.tab[k]===id?'on':''}" data-a="gTab" data-g="${k}" data-k="${id}">${ic?I(ic):''}${n}</button>`).join('')}</div>`;
A.gTab = el => { G.tab[el.dataset.g]=el.dataset.k; render(); };
const charIn = (n,l) => fI(n,l,'','placeholder="NB-… vagy személyi szám"');
const payIn = () => fS('pf','Fizetés',[['CHECKING','Bankszámláról'],['CASH','Készpénzzel']],'CHECKING');

/* ---------------- NAVIGÁCIÓ (jogosultság szerint) ---------------- */
function govNav(nav){
  if(!LIVE.char) return nav;
  if(!needG('mine')) return nav;
  const add=[['ugyfelkapu','Ügyfélkapu','shield'],['intezmenyek','Állami intézmények','building'],['birosag','Bírósági rendszer','hammer']];
  if(gp('police.mdt')) add.push(['mdt','Rendőrségi MDT','shieldstar']);
  if(gp('ems.view')) add.push(['mentok','Mentőszolgálat','med']);
  if(gp('dispatch.view')) add.push(['diszpecser','Diszpécserközpont','headset']);
  if(G.mine.memberships.length) add.push(['frakcio','Frakciókezelés','crown']);
  const i=nav.findIndex(n=>n[0]==='ugyintezes'); const out=nav.slice(); out.splice(i<0?out.length:i+1,0,...add); return out;
}

/* ================= ÜGYFÉLKAPU ================= */
PAGES_LIVE.ugyfelkapu = () => {
  if(!needG('mine','docs','fines','types')) return hero('Ügyfélkapu','Betöltés…')+loading();
  const t=G.tab.ugy, d=G.docs;
  const unpaid=G.fines.filter(f=>f.status==='UNPAID'), valid=d.documents.filter(x=>x.status==='VALID'), open=d.applications.filter(a=>a.status==='SUBMITTED');
  const head = hero('Ügyfélkapu','NEMESIS RP digitális ügyintézés – fiktív játékbeli okmányok, engedélyek, bírságok és hatósági ügyek.',
    `<button class="btn gold" data-a="gApply">${I('plus')}Okmány igénylése</button><button class="btn red" data-a="g112">${I('alert')}112 – Segélyhívás</button>`)
    + `<div class="notice-f">${I('info')} ${esc(d.notice)}</div>`
    + gTabs('ugy',[['att','Áttekintés','home'],['dok','Dokumentumaim','file'],['eng','Engedélyeim','key'],['bir','Bírságaim','alert'],['ker','Hatósági kérelmeim','list'],['jar','Járműügyek','car'],['ado','Adóügyek','coins'],['egs','Egészségügy','med'],['jog','Igazságügy','hammer']]);
  let body='';
  if(t==='att') body = `<div class="grid g4">${stat('file','Érvényes okmányok',valid.length,`${d.documents.length} összesen`)+stat('alert','Fizetendő bírságok',unpaid.length,money(unpaid.reduce((s,f)=>s+N(f.amount),0)))+stat('list','Folyamatban lévő kérelmek',open.length,'elbírálásra vár')+stat('car','Büntetőpontok',`${d.licensePoints} / ${d.pointsLimit}`,'az elmúlt 365 napban')}</div>
    <div class="grid g2 mt"><div class="panel"><div class="ph">${I('star','gi')} Gyors ügyintézés</div><div class="pb" style="display:flex;flex-wrap:wrap;gap:8px">
      <button class="btn" data-a="gApply">${I('file')}Okmány / engedély igénylése</button><button class="btn" data-a="gBook">${I('cal')}Időpontfoglalás</button>
      <button class="btn" data-a="gComplain">${I('msg')}Panasz / fellebbezés</button><button class="btn" data-a="gReport">${I('shield')}Feljelentés</button><button class="btn" data-a="gVerify">${I('check')}Okmány ellenőrzése</button></div></div>
    <div class="panel"><div class="ph">${I('bell','gi')} Teendők</div><div class="pb">${unpaid.length?unpaid.slice(0,4).map(f=>`<div class="row">${I('alert')}${esc(f.law)} – ${esc(f.law_title)}<b>${money(N(f.amount))} <button class="btn sm gold" data-a="gPayFine" data-id="${f.public_id}">Befizetés</button></b></div>`).join(''):'<div class="hint" style="margin:0">Nincs lejárt vagy fizetendő tételed.</div>'}
      ${d.applications.filter(a=>a.status==='SUBMITTED').map(a=>`<div class="row">${I('clock')}${esc(a.type_name)}<b>${gst(a.status)}</b></div>`).join('')}</div></div></div>`;
  if(t==='dok') body = `<div class="grid g2">${d.documents.map(x=>`<div class="panel idcard ${x.status!=='VALID'?'off':''}"><div class="pb" style="padding-top:14px">
      ${FICT}<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px"><b style="font-size:15px">${esc(x.type_name)}</b>${gst(x.status)}</div>
      <div class="row">${I('tag')}Okmányazonosító<b style="font-family:monospace">${esc(x.public_id)}</b></div>
      <div class="row">${I('user')}Jogosult<b>${esc((x.data&&x.data.holder)||LIVE.char.name||'')}</b></div>
      <div class="row">${I('building')}Kiállító<b>${esc(x.issuer)}</b></div>
      <div class="row">${I('cal')}Kiállítva / érvényes<b>${fd(x.issued_at)} – ${x.expires_at?fd(x.expires_at):'visszavonásig'}</b></div>
      ${x.plate?`<div class="row">${I('car')}Jármű<b>${esc(x.plate)}</b></div>`:''}
      <div class="row">${I('lock')}Digitális aláírás<b style="font-family:monospace;font-size:11px">${esc(String(x.signature||'').slice(0,16))}…</b></div>
      <details style="margin-top:8px"><summary class="hint" style="cursor:pointer;margin:0">Előzmények (${x.history.length})</summary>${x.history.map(h=>`<div class="row" style="font-size:12px">${dt(h.at)}<b>${gst(h.status)} ${esc(h.note||'')}</b></div>`).join('')}</details>
      <button class="btn sm" style="margin-top:8px" data-a="gVerifyOne" data-id="${x.public_id}">${I('check')}Hitelesség ellenőrzése</button></div></div>`).join('')||'<div class="panel empty">Még nincs okmányod. Kezdd a személyi igazolvánnyal!</div>'}</div>`;
  if(t==='eng') body = `<div class="grid g2"><div class="panel"><div class="ph">${I('key','gi')} Engedélyeim</div>${tbl3(['Engedély','Állapot','Kiállítva','Lejár'],d.licenses.map(l=>`<tr><td>${esc(LIC_HU[l.type]||l.type)}</td><td>${gst(l.status)}</td><td>${fd(l.issued_at)}</td><td>${fd(l.expires_at)}</td></tr>`),'Nincs engedélyed.')}
      <div class="pb"><div class="row">${I('alert')}Büntetőpontok (365 nap)<b>${d.licensePoints} / ${d.pointsLimit}</b></div><div class="hint">A pontlimit elérésekor a vezetői engedély automatikusan visszavonásra kerül.</div></div></div>
    <div class="panel"><div class="ph">${I('car','gi')} Vezetői engedély megszerzése</div><div class="pb">
      <div class="row">1. KRESZ-vizsga (elméleti)<b><button class="btn sm gold" data-a="gKresz">${I('edit')}Vizsga indítása</button></b></div>
      <div class="row">2. Forgalmi vizsga (gyakorlati)<b class="hint" style="margin:0">vizsgabiztos rögzíti</b></div>
      <div class="row">3. Jogosítvány igénylése<b><button class="btn sm" data-a="gApply" data-k="JOGOSITVANY_B">Igénylés</button></b></div>
      <div class="hint">A vizsgák eredménye a közlekedési hatóság nyilvántartásába kerül. Fegyvertartási engedélyhez tiszta előélet és körözésmentesség kell.</div></div></div></div>`;
  if(t==='bir') body = `<div class="panel">${tbl3(['Azonosító','Szabálysértés','Rendőr / hatóság','Elkövetés','>Összeg','Határidő','Állapot',''],G.fines.map(f=>`<tr><td class="nw" style="font-family:monospace">${f.public_id}</td><td>${esc(f.law)} <span class="hint" style="margin:0">v${f.law_version}</span><br><small>${esc(f.law_title)}${f.plate?' · '+esc(f.plate):''}</small></td><td>${esc(f.officer||'—')}<br><small>${esc(f.institution)}</small></td><td class="nw">${dt(f.offense_at)}</td><td class="r">${money(N(f.amount))}${f.license_points?`<br><small>${f.license_points} pont</small>`:''}</td><td class="nw">${fd(f.due_at)}</td><td>${gst(f.status)}</td>
      <td class="nw">${f.status==='UNPAID'?`<button class="btn sm gold" data-a="gPayFine" data-id="${f.public_id}">Befizetés</button> <button class="btn sm" data-a="gAppeal" data-id="${f.public_id}">Fellebbezés</button>`:''}</td></tr>`),'Nincs bírságod.')}
    <div class="hint" style="margin:10px 16px">A bírság mindig az elkövetéskor hatályos jogszabály-verzió szerint kerül kiszabásra. A befizetés NFt-ben az államkasszába történik; ugyanazt a bírságot kétszer nem lehet levonni.</div></div>`;
  if(t==='ker') body = `<div class="panel">${tbl3(['Kérelem','Okmány','Hatóság','>Díj','Benyújtva','Állapot','Megjegyzés'],d.applications.map(a=>`<tr><td style="font-family:monospace">${a.public_id}</td><td>${esc(a.type_name)}${a.document?`<br><small>${a.document}</small>`:''}</td><td>${esc(a.institution)}</td><td class="r">${money(N(a.fee))}</td><td class="nw">${dt(a.created_at)}</td><td>${gst(a.status)}</td><td>${esc(a.decision_note||'')}</td></tr>`),'Még nem nyújtottál be kérelmet.')}</div>
    <div class="panel mt"><div class="ph">${I('list','gi')} Igényelhető okmányok és engedélyek</div>${tbl3(['Okmány','Kiállító','>Díj','Érvényesség','Elbírálás',''],G.types.items.map(x=>`<tr><td>${esc(x.name)}</td><td>${esc(x.issuer)}</td><td class="r">${money(N(x.fee))}</td><td>${x.validity_days?x.validity_days+' nap':'visszavonásig'}</td><td>${x.requires_review?'ügyintéző bírálja':'azonnali'}</td><td><button class="btn sm" data-a="gApply" data-k="${x.code}">Igénylés</button></td></tr>`))}</div>`;
  if(t==='jar'){ if(!needG('veh')) body=loading(); else { const v=G.veh;
    body = `<div class="panel">${tbl3(['Rendszám','Típus','Forgalmi','Műszaki vizsga','Parkolási engedély','Állapot',''],v.items.map(x=>`<tr><td style="font-family:monospace"><b>${esc(x.plate)}</b></td><td>${esc(x.model)}</td><td>${x.forgalmi||'<span class="tag o">nincs</span>'}</td><td>${x.inspection_valid_until?fd(x.inspection_valid_until):'<span class="tag o">nincs</span>'}</td><td>${esc(x.parking||'—')}</td><td>${gst(x.registration_status)}</td>
      <td class="nw">${x.forgalmi?'':`<button class="btn sm" data-a="gApply" data-k="FORGALMI" data-v="${x.id}">Forgalmi</button> `}<button class="btn sm" data-a="gInsp" data-id="${x.id}">Műszaki</button> <button class="btn sm" data-a="gPark" data-id="${x.id}">Parkolás</button> ${x.pending_transfer?`<span class="tag o">Átírás folyamatban</span>`:`<button class="btn sm" data-a="gTransfer" data-id="${x.id}">Átírás</button>`} ${x.registration_status==='ACTIVE'?`<button class="btn sm red" data-a="gDereg" data-id="${x.id}">Kivonás</button>`:''}</td></tr>`),'Nincs járműved.')}
      <div class="hint" style="margin:10px 16px">Átírási illeték: ${money(N(v.transferFee))} (a vevő fizeti) · műszaki vizsga díja: ${money(N(v.inspectionFee))}. A nyilvántartás a meglévő járműrendszerre épül.</div></div>
      ${v.incomingTransfers.length?`<div class="panel mt"><div class="ph">${I('swap','gi')} Hozzám érkező átírási kérelmek</div>${tbl3(['Kérelem','Jármű','Eladó','Időpont',''],v.incomingTransfers.map(x=>`<tr><td>${x.public_id}</td><td>${esc(x.plate)} – ${esc(x.model)}</td><td>${esc(x.from_name)} (${x.from_id})</td><td>${dt(x.created_at)}</td><td class="nw"><button class="btn sm gold" data-a="gTrDec" data-id="${x.public_id}" data-k="1">Elfogadás</button> <button class="btn sm red" data-a="gTrDec" data-id="${x.public_id}" data-k="0">Elutasítás</button></td></tr>`))}</div>`:''}`; } }
  if(t==='ado'){ if(!needG('tax')) body=loading(); else { const x=G.tax;
    body = `<div class="grid g3">${stat('cash',`Bérjövedelem ${x.currentYear.period}`,money(N(x.currentYear.grossWage)),'bérjegyzékek alapján')+stat('file','Levont SZJA',money(N(x.currentYear.taxWithheld)),bp(x.incomeTaxBps))+stat('alert','Nyitott adótartozás',money(x.debts.filter(d=>d.status==='OPEN').reduce((s,d)=>s+N(d.amount),0)),'NAV')}</div>
    <div class="grid g2 mt"><div class="panel"><div class="ph">${I('file','gi')} Adóbevallásaim <button class="btn sm gold" style="margin-left:auto" data-a="gDeclare">${I('plus')}Bevallás</button></div>${tbl3(['Azonosító','Időszak','>Bér','>Egyéb jöv.','>Fizetendő','Állapot'],x.declarations.map(d=>`<tr><td>${d.public_id}</td><td>${d.period}</td><td class="r">${money(N(d.gross_wage))}</td><td class="r">${money(N(d.other_income))}</td><td class="r">${money(N(d.tax_due))}</td><td>${gst(d.status)}</td></tr>`),'Nincs bevallásod.')}</div>
      <div class="panel"><div class="ph">${I('coins','gi')} Adótartozások</div>${tbl3(['Azonosító','Jogcím','Időszak','>Összeg','Állapot',''],x.debts.map(d=>`<tr><td>${d.public_id}</td><td>${esc(d.kind)}</td><td>${esc(d.period||'')}</td><td class="r">${money(N(d.amount))}</td><td>${gst(d.status)}</td><td>${d.status==='OPEN'?`<button class="btn sm gold" data-a="gPayTax" data-id="${d.public_id}">Befizetés</button>`:''}</td></tr>`),'Nincs adótartozásod.')}</div></div>`; } }
  if(t==='egs'){ if(!needG('health')) body=loading(); else { const h=G.health;
    body = `<div class="grid g3">${stat('shield','Egészségbiztosítás',h.insurance.active?'Aktív':'Nincs',h.insurance.active?'érvényes: '+fd(h.insurance.validUntil):'havidíj: '+money(N(h.insuranceMonthlyFee)))+stat('med','Ellátási események',h.events.length,'virtuális IC adatok')+stat('coins','Nyitott számlák',h.bills.filter(b=>b.status==='UNPAID').length,'')}</div>
    <div style="margin:10px 0"><button class="btn gold" data-a="gInsure">${I('shield')}Biztosítás megkötése / meghosszabbítása (30 nap)</button></div>
    <div class="grid g2"><div class="panel"><div class="ph">${I('med','gi')} Ellátásaim</div>${tbl3(['Időpont','Típus','Megnevezés','Intézmény'],h.events.map(e=>`<tr><td class="nw">${dt(e.created_at)}</td><td>${esc(e.kindHu)}</td><td>${esc(e.title)}</td><td>${esc(e.institution||'—')}</td></tr>`),'Nincs ellátási eseményed.')}</div>
      <div class="panel"><div class="ph">${I('coins','gi')} Számláim és receptjeim</div>${tbl3(['Számla','>Bruttó','>Biztosító','>Fizetendő','Állapot',''],h.bills.map(b=>`<tr><td>${b.public_id}</td><td class="r">${money(N(b.gross))}</td><td class="r pos">${money(N(b.insurance_covered))}</td><td class="r">${money(N(b.patient_due))}</td><td>${gst(b.status)}</td><td>${b.status==='UNPAID'?`<button class="btn sm gold" data-a="gPayBill" data-id="${b.public_id}">Fizetés</button>`:''}</td></tr>`),'Nincs számlád.')}
        ${tbl3(['Recept','Gyógyszer','Mennyiség','Állapot'],h.prescriptions.map(p=>`<tr><td>${p.public_id}</td><td>${esc(p.name||p.item_code)}</td><td>${p.quantity}</td><td>${gst(p.status)}</td></tr>`),'Nincs recepted.')}</div></div>
    <div class="hint">Csak virtuális, játékbeli egészségügyi adatok – valódi egészségügyi adatot a rendszer nem gyűjt és nem kér.</div>`; } }
  if(t==='jog'){ if(!needG('prison','cases','calls')) body=loading(); else { const p=G.prison.current;
    body = `${p?`<div class="panel" style="border-color:rgba(255,77,85,.5);margin-bottom:12px"><div class="ph">${I('lock','gi')} Fogvatartás – ${esc(p.prison)}</div><div class="pb"><div class="grid g4">${stat('clock','Büntetés',p.sentence_minutes+' perc',p.verdict||'')+stat('check','Letöltött',p.served_minutes+' perc','szerveroldali óra')+stat('wrench','Munkával jóváírt',p.work_credit_minutes+' perc','')+stat('flag','Hátralévő',Math.max(0,p.sentence_minutes-p.served_minutes-p.work_credit_minutes)+' perc',G.prison.timeModeHu[p.time_mode])}</div>
      <div class="hint">Az idő kizárólag a szerveren telik; kijelentkezéssel vagy újracsatlakozással a büntetés nem kerülhető meg.</div></div></div>`:''}
    <div class="grid g2"><div class="panel"><div class="ph">${I('hammer','gi')} Bírósági ügyeim</div>${tbl3(['Ügyszám','Típus','Tárgy','Állapot',''],G.cases.items.map(c=>`<tr><td>${c.public_id}</td><td>${{CRIMINAL:'Büntető',MISDEMEANOR:'Szabálysértési',CIVIL:'Polgári'}[c.kind]}</td><td>${esc(c.title)}</td><td>${gst(c.status)}</td><td><a class="btn sm" href="#birosag" data-a="gCourtOpen" data-id="${c.public_id}">Megnyitás</a></td></tr>`),'Nincs bírósági ügyed.')}</div>
      <div class="panel"><div class="ph">${I('alert','gi')} 112-es hívásaim</div>${tbl3(['Azonosító','Szolgálat','Leírás','Állapot'],G.calls.map(c=>`<tr><td>${c.public_id}</td><td>${SRV_HU[c.service]}</td><td>${esc(c.description)}</td><td>${gst(c.status)}</td></tr>`),'Nem indítottál segélyhívást.')}</div></div>`; } }
  return head + body;
};
A.gApply = el => { if(!G.types) return toast('Betöltés…'); const pre=el.dataset.k||'SZEMELYI';
  const vOpts=(G.veh&&G.veh.items||[]).map(v=>[v.id,`${v.plate} – ${v.model}`]);
  form3('Okmány / engedély igénylése', fS('t','Okmány típusa',G.types.items.map(x=>[x.code,`${x.name} – ${money(N(x.fee))} (${x.issuer})`]),pre)+(vOpts.length?fS('v','Jármű (forgalmihoz / parkoláshoz)',[['','—'],...vOpts],el.dataset.v||''):'')+payIn()
    +`<div class="hint">A díj (NFt) a kiállító intézmény számlájára kerül, elutasítás esetén sem jár vissza. Az okmány fiktív NEMESIS RP okmány.</div>`, 'Benyújtás',
    async f=>{ const r=await P3('/gov/citizen/applications',{characterId:cid3(),typeCode:f.t,vehicleId:f.v||undefined,payFrom:f.pf,idempotencyKey:newKey()}); G.tab.ugy='ker'; await reG('docs','veh'); return r.status==='APPROVED'?`Kiállítva: ${r.document}`:`Kérelem benyújtva (${r.application}) – elbírálásra vár.`; },'file'); if(!G.veh) needG('veh'); };
A.gPayFine = el => form3('Bírság befizetése', `<div class="row">Bírság<b>${esc(el.dataset.id)}</b></div>`+payIn(), 'Befizetés', async f=>{ await P3(`/gov/citizen/fines/${el.dataset.id}/pay`,{characterId:cid3(),payFrom:f.pf}); await reG('fines'); return 'Bírság befizetve az államkasszába.'; },'coins');
A.gAppeal = el => form3('Fellebbezés bírság ellen', `<label class="fl">Indoklás</label><textarea class="inp" name="t" rows="4"></textarea>`, 'Benyújtás', async f=>{ await P3('/gov/citizen/complaints',{characterId:cid3(),kind:'APPEAL',targetType:'FINE',targetId:el.dataset.id,text:f.t}); await reG('fines'); return 'Fellebbezés benyújtva – a bírság végrehajtása felfüggesztve.'; },'msg');
A.gComplain = () => { needG('inst'); form3('Panasz / közérdekű bejelentés', fS('i','Intézmény',(G.inst||[]).map(i=>[i.public_id,i.name]),'')+`<label class="fl">Panasz szövege</label><textarea class="inp" name="t" rows="5"></textarea>`, 'Benyújtás',
  async f=>{ await P3('/gov/citizen/complaints',{characterId:cid3(),kind:'COMPLAINT',institutionId:f.i||undefined,text:f.t}); return 'Panasz benyújtva.'; },'msg'); };
A.gBook = () => { needG('inst'); form3('Időpontfoglalás', fS('i','Intézmény',(G.inst||[]).map(i=>[i.public_id,i.name]),'')+fI('at','Időpont','', 'type="datetime-local"')+fI('p','Ügy tárgya',''), 'Foglalás',
  async f=>{ const r=await P3('/gov/citizen/appointments',{characterId:cid3(),institutionId:f.i,slotAt:new Date(f.at).toISOString(),purpose:f.p}); return `Időpont lefoglalva (${r.publicId}).`; },'cal'); };
A.gReport = () => form3('Feljelentés (Rendőrség)', fI('s','Tárgy','')+fI('a','Helyszín (opcionális)','')+`<label class="fl">Leírás</label><textarea class="inp" name="t" rows="5"></textarea>`, 'Feljelentés', async f=>{ const r=await P3('/gov/police/reports',{characterId:cid3(),subject:f.s,text:f.t,address:f.a||undefined}); return `Feljelentés rögzítve (${r.publicId}).`; },'shield');
A.g112 = () => form3('112 – Segélyhívás', fS('s','Szolgálat',[['EMS','Mentők'],['POLICE','Rendőrség'],['FIRE','Tűzoltóság']],'EMS')+`<label class="fl">Mi történt?</label><textarea class="inp" name="t" rows="3"></textarea>`+fI('a','Cím / helyszín','')+fI('x','Térkép X','0','inputmode="numeric"')+fI('y','Térkép Y','0','inputmode="numeric"')
  +'<div class="hint">A helyszín koordinátái a térképről (játékban a játékszerver küldi). Visszaélésszerű hívás IC szankciót vonhat maga után.</div>', 'Hívás indítása',
  async f=>{ const r=await P3('/gov/dispatch/112',{characterId:cid3(),service:f.s,description:f.t,address:f.a||undefined,x:Number(f.x)||0,y:Number(f.y)||0}); G.calls=null; return `Segélyhívás fogadva: ${r.publicId}.`; },'alert');
A.gVerify = () => form3('Okmány hitelességének ellenőrzése', fI('id','Okmányazonosító','','placeholder="NRP-…"'), 'Ellenőrzés', async f=>{ const r=await P3('/gov/citizen/verify',{publicId:f.id}); setTimeout(()=>gVerRes(r),60); return ''; },'check');
A.gVerifyOne = el => P3('/gov/citizen/verify',{publicId:el.dataset.id}).then(gVerRes).catch(e=>toast(errOf(e),'bad'));
const gVerRes = r => modal('Ellenőrzés eredménye', `<div class="row">Eredmény<b>${r.valid?tg(['HITELES','g']):tg(['NEM HITELES','r'])}</b></div><div class="row">Okmány<b>${esc(r.publicId||'—')} ${esc(r.type||'')}</b></div><div class="row">Kiállító<b>${esc(r.issuer||'—')}</b></div><div class="row">Jogosult<b>${esc(r.holder||'—')}</b></div><p class="hint">${esc(r.reason||'')}</p>`,[{t:'Bezárás',fn:()=>true}],{icon:'check'});
A.gKresz = () => form3('KRESZ-vizsga indítása', fS('c','Kategória',[['B','B – személyautó'],['A','A – motorkerékpár'],['C','C – tehergépjármű']],'B')+payIn()+'<div class="hint">10 kérdés, 30 perc, 80%-os ponthatár. A vizsgadíj a közlekedési hatóságé.</div>', 'Indítás',
  async f=>{ const r=await P3('/gov/transport/kresz',{characterId:cid3(),category:f.c,payFrom:f.pf}); setTimeout(()=>gKreszRun(r),60); return ''; },'edit');
function gKreszRun(r){
  form3('KRESZ-vizsga', r.questions.map((q,i)=>`<label class="fl">${i+1}. ${esc(q.question)}</label><select class="sel" name="q${q.id}"><option value="">– válassz –</option>${q.options.map((o,j)=>`<option value="${j}">${esc(o)}</option>`).join('')}</select>`).join(''), 'Beadás',
    async f=>{ const answers={}; r.questions.forEach(q=>{ if(f['q'+q.id]!=='') answers[q.id]=Number(f['q'+q.id]); }); const x=await P3(`/gov/transport/kresz/${r.attemptId}/submit`,{characterId:cid3(),answers}); return x.passed?`Sikeres vizsga: ${x.score}/${x.total}.`:`Sikertelen: ${x.score}/${x.total}. 10 perc múlva újra próbálhatod.`; },'edit',true);
}
A.gInsp = el => form3('Műszaki vizsga', payIn()+'<div class="hint">A vizsga a jármű tényleges állapotát vizsgálja (min. 40%). Sikeres vizsga 2 évig érvényes.</div>','Vizsgáztatás', async f=>{ const r=await P3(`/gov/transport/vehicles/${el.dataset.id}/inspection`,{characterId:cid3(),payFrom:f.pf}); await reG('veh'); return r.note; },'wrench');
A.gPark = el => form3('Lakossági parkolási engedély', fI('z','Zóna','V. kerület')+payIn(),'Igénylés', async f=>{ const r=await P3('/gov/transport/parking-permits',{characterId:cid3(),vehicleId:el.dataset.id,zone:f.z,payFrom:f.pf}); await reG('veh'); return `Kiállítva: ${r.publicId}`; },'tag');
A.gTransfer = el => form3('Gépjármű-átírás kezdeményezése', charIn('to','Új tulajdonos')+'<div class="hint">Az új tulajdonos fogadja el; az átírási illetéket ő fizeti. Elfogadáskor új forgalmi engedély készül.</div>','Kezdeményezés', async f=>{ const r=await P3('/gov/citizen/vehicle-transfers',{characterId:cid3(),vehicleId:el.dataset.id,to:f.to}); await reG('veh'); return `Átírási kérelem: ${r.publicId}`; },'swap');
A.gTrDec = el => P3(`/gov/citizen/vehicle-transfers/${el.dataset.id}/decide`,{characterId:cid3(),accept:el.dataset.k==='1'}).then(r=>{ toast(r.status==='COMPLETED'?'Átírás kész – új forgalmi kiállítva.':'Elutasítva.'); reG('veh','docs'); }).catch(e=>toast(errOf(e),'bad'));
A.gDereg = el => form3('Forgalomból kivonás', reason3,'Kivonás', async f=>{ await P3(`/gov/transport/vehicles/${el.dataset.id}/registration`,{characterId:cid3(),status:'DEREGISTERED',reason:f.reason}); await reG('veh'); return 'A jármű forgalomból kivonva.'; },'x');
A.gDeclare = () => form3('Adóbevallás', fI('p','Időszak (ÉÉÉÉ-HH)',new Date().toISOString().slice(0,7))+fI('o','Egyéb (nem bér) jövedelem NFt','0','inputmode="numeric"')+'<div class="hint">A bérjövedelem és a levont SZJA a bérjegyzékekből kerül a bevallásba; nem módosítható.</div>','Beküldés', async f=>{ const r=await P3('/gov/citizen/tax/declarations',{characterId:cid3(),period:f.p,otherIncome:String(parseAmt(f.o))}); await reG('tax'); return `Bevallás: ${r.publicId} – fizetendő: ${money(N(r.taxDue))}`; },'file');
A.gPayTax = el => form3('Adótartozás befizetése', payIn(),'Befizetés', async f=>{ await P3(`/gov/citizen/tax/debts/${el.dataset.id}/pay`,{characterId:cid3(),payFrom:f.pf}); await reG('tax'); return 'Befizetve.'; },'coins');
A.gPayBill = el => form3('Egészségügyi számla', payIn(),'Fizetés', async f=>{ await P3(`/gov/health/bills/${el.dataset.id}/pay`,{characterId:cid3(),payFrom:f.pf}); await reG('health'); return 'Kifizetve.'; },'coins');
A.gInsure = () => form3('Egészségbiztosítás (30 nap)', payIn(),'Megkötés', async f=>{ await P3('/gov/health/insurance',{characterId:cid3(),payFrom:f.pf,idempotencyKey:newKey()}); await reG('health'); return 'Biztosítás aktív.'; },'shield');

/* ================= ÁLLAMI INTÉZMÉNYEK ================= */
PAGES_LIVE.intezmenyek = () => {
  if(!needG('inst','laws')) return hero('Állami intézmények','Betöltés…')+loading();
  const t=G.tab.int;
  return hero('Állami intézmények','A NEMESIS RP 12 fiktív állami intézménye – székhely a térképen, vezetők, szolgálatban lévők.') + gTabs('int',[['lista','Intézmények','building'],['tv','Törvénykönyv','hammer']]) + (t==='lista'?
   `<div class="grid g3">${G.inst.map(i=>`<div class="panel"><div class="pb" style="padding-top:14px"><div style="display:flex;gap:10px;align-items:center"><span class="c" style="width:38px;height:38px;border-radius:9px;display:grid;place-items:center;border:1.5px solid var(--gold2);color:var(--gold2)">${I('building')}</span><div><b>${esc(i.name)}</b><div class="hint" style="margin:0">${esc(i.typeHu)} · ${i.public_id}</div></div>${i.status!=='ACTIVE'?gst('SUSPENDED'):''}</div>
     <div class="row">${I('pin')}Székhely<b>${esc(i.address||i.location_name||'—')}</b></div><div class="row">${I('users')}Állomány / szolgálatban<b>${i.members} / ${i.on_duty}</b></div><div class="row">${I('crown')}Vezető<b>${esc(i.leaders||'—')}</b></div>
     <div style="display:flex;gap:8px;margin-top:10px"><button class="btn sm" data-a="gInstInfo" data-id="${i.public_id}">${I('info')}Adatlap</button>${i.x?`<button class="btn sm" data-a="lMapGo" data-x="${i.x}" data-y="${i.y}" data-n="${esc(i.name)}" data-d="${esc(i.address||'')}">${I('pin')}Térkép</button>`:''}<button class="btn sm" data-a="gBook">${I('cal')}Időpont</button></div></div></div>`).join('')}</div>`
   : `<div class="panel">${tbl3(['Kód','Kategória','Tényállás','>Bírság','>Szabadságvesztés','Pont','Hatályos'],G.laws.map(l=>`<tr><td style="font-family:monospace">${l.code} <small>v${l.version}</small></td><td>${{TRAFFIC:'KRESZ',MISDEMEANOR:'Szabálysértés',CRIMINAL:'Büntető',CIVIL:'Polgári'}[l.category]}</td><td><b>${esc(l.title)}</b><br><small>${esc(l.description||'')}</small></td><td class="r nw">${money(N(l.fine_min))} – ${money(N(l.fine_max))}</td><td class="r nw">${l.jail_min_minutes}–${l.jail_max_minutes} perc</td><td>${l.license_points||''}</td><td class="nw">${fd(l.valid_from)}</td></tr>`))}
     <div class="hint" style="margin:10px 16px">Fiktív NEMESIS RP törvénykönyv. A szabályokat a tulajdonos verziózva módosíthatja; minden ügy az elkövetéskor hatályos verzió szerint bírálandó el.</div></div>`);
};
A.gInstInfo = el => api(`/gov/institutions/${el.dataset.id}`).then(d=>modal(d.name, `<div class="row">Típus<b>${esc(d.typeHu)}</b></div><div class="row">Azonosító<b>${d.id}</b></div><div class="row">Székhely<b>${esc(d.location.address||'—')}</b></div><div class="sec-t" style="margin-top:12px">Működési szabályzat</div><p class="hint" style="white-space:pre-wrap">${esc(d.rules||'—')}</p><div class="sec-t">Rendfokozatok / beosztások</div>${tbl3(['Szint','Beosztás','>Órabér'],d.ranks.map(r=>`<tr><td>${r.level}</td><td>${esc(r.name)}</td><td class="r">${money(N(r.salary_hourly))}</td></tr>`))}`,[{t:'Bezárás',fn:()=>true}],{icon:'building',wide:true})).catch(e=>toast(errOf(e),'bad'));

/* ================= RENDŐRSÉGI MDT ================= */
PAGES_LIVE.mdt = () => {
  if(!needG('mine')) return hero('Rendőrségi MDT','Betöltés…')+loading();
  if(!gp('police.mdt')) return hero('Rendőrségi MDT','Nincs hozzáférésed.')+'<div class="panel empty">Az MDT csak a Rendőrség állományának érhető el.</div>';
  const t=G.tab.mdt, M=G.mdt;
  let body='';
  if(t==='keres') body = `<div class="panel"><div class="pb" style="padding-top:14px;display:flex;gap:8px;flex-wrap:wrap"><input class="inp" id="mdtq" style="flex:1;min-width:220px" placeholder="Név, NB-azonosító vagy személyi szám (min. 3 karakter)" data-enter="gMdtSearch"><button class="btn gold" data-a="gMdtSearch">${I('search')}Személy</button>
      <input class="inp" id="mdtp" style="width:160px" placeholder="Rendszám" data-enter="gMdtPlate"><button class="btn" data-a="gMdtPlate">${I('car')}Jármű</button></div></div>
    ${M.res?`<div class="panel mt">${tbl3(['Azonosító','Név','Születés',''],M.res.map(p=>`<tr><td>${p.id}</td><td><b>${esc(p.name)}</b></td><td>${fd(p.birthDate)}</td><td><button class="btn sm" data-a="gMdtPerson" data-id="${p.id}">Adatlap</button></td></tr>`),'Nincs találat.')}</div>`:''}
    ${M.veh?gVehCard(M.veh):''}${M.person?gPersonCard(M.person):''}`;
  if(t==='eset'){ if(!M.cases){ api(`/gov/police/cases?${cidQ()}`).then(r=>{ M.cases=r.items; render(); }).catch(e=>{ M.cases=[]; toast(errOf(e),'bad'); }); body=loading(); }
    else body = `<div style="margin-bottom:10px"><button class="btn gold" data-a="gCaseNew">${I('plus')}Új eset</button></div><div class="panel">${tbl3(['Esetszám','Megnevezés','Kategória','Felelős','Nyitva','Állapot',''],M.cases.map(c=>`<tr><td>${c.public_id}</td><td>${esc(c.title)}</td><td>${esc(c.category||'')}</td><td>${esc(c.lead||'')}</td><td>${dt(c.created_at)}</td><td>${gst(c.status)}</td><td><button class="btn sm" data-a="gCaseOpen" data-id="${c.public_id}">Megnyitás</button></td></tr>`),'Nincs eset.')}</div>${M.case?gCaseCard(M.case):''}`; }
  if(t==='bolo'){ if(!M.bolos){ api(`/gov/police/bolos?${cidQ()}`).then(r=>{ M.bolos=r; render(); }).catch(e=>{ M.bolos={bolos:[],warrants:[]}; toast(errOf(e),'bad'); }); body=loading(); }
    else body = `<div style="margin-bottom:10px;display:flex;gap:8px"><button class="btn gold" data-a="gBoloNew">${I('plus')}Körözés / eltűnés / lopott jármű</button>${gp('police.warrant')?`<button class="btn" data-a="gWarrantNew">${I('file')}Elfogatóparancs kérése</button>`:''}</div>
      <div class="grid g2"><div class="panel"><div class="ph">${I('target','gi')} Aktív körözések</div>${tbl3(['Azonosító','Típus','Személy / jármű','Leírás',''],M.bolos.bolos.map(b=>`<tr><td>${b.public_id}</td><td>${{WANTED_PERSON:'Körözött személy',MISSING_PERSON:'Eltűnt személy',STOLEN_VEHICLE:'Lopott jármű'}[b.kind]}</td><td>${esc(b.name||b.plate||'—')}</td><td>${esc(b.description)}</td><td><button class="btn sm" data-a="gBoloClear" data-id="${b.public_id}">Visszavonás</button></td></tr>`),'Nincs aktív körözés.')}</div>
      <div class="panel"><div class="ph">${I('file','gi')} Elfogatóparancsok</div>${tbl3(['Azonosító','Személy','Típus','Indok'],M.bolos.warrants.map(w=>`<tr><td>${w.public_id}</td><td>${esc(w.name)} <small>${esc(w.subject)}</small></td><td>${w.kind==='ARREST'?'Elfogatás':'Házkutatás'}</td><td><small>${esc(w.reason)}</small></td></tr>`),'Nincs aktív elfogatóparancs.')}</div></div>`; }
  if(t==='let'){ if(!M.arrests){ api(`/gov/police/arrests?${cidQ()}`).then(r=>{ M.arrests=r.items; render(); }).catch(e=>{ M.arrests=[]; toast(errOf(e),'bad'); }); body=loading(); }
    else body = `<div style="margin-bottom:10px"><button class="btn gold" data-a="gArrest">${I('lock')}Előállítás / letartóztatás</button></div><div class="panel">${tbl3(['Azonosító','Személy','Vádpontok','Rendőr','Időpont','Állapot',''],M.arrests.map(a=>`<tr><td>${a.public_id}</td><td>${esc(a.name)} (${a.character})</td><td>${(a.charges||[]).map(c=>esc(c.code||c)).join(', ')}</td><td>${esc(a.officer)}</td><td>${dt(a.created_at)}</td><td>${gst(a.status)}</td><td>${a.status==='IN_CUSTODY'?`<button class="btn sm" data-a="gRelease" data-id="${a.public_id}">Szabadon engedés</button>`:''}</td></tr>`),'Nincs letartóztatás.')}</div>`; }
  if(t==='fel'){ if(!M.reports){ api(`/gov/police/reports?${cidQ()}`).then(r=>{ M.reports=r.items; render(); }).catch(e=>{ M.reports=[]; M.repErr=errOf(e); render(); }); body=loading(); }
    else body = M.repErr?`<div class="panel empty">${esc(M.repErr)}</div>`:`<div class="panel">${tbl3(['Azonosító','Bejelentő','Tárgy','Szöveg','Állapot',''],M.reports.map(r=>`<tr><td>${r.public_id}</td><td>${esc(r.reporter_name)}</td><td>${esc(r.subject)}</td><td>${esc(r.text)}</td><td>${gst(r.status)}</td><td>${r.status==='NEW'?`<button class="btn sm gold" data-a="gRepH" data-id="${r.public_id}" data-k="1">Eset nyitása</button> <button class="btn sm" data-a="gRepH" data-id="${r.public_id}" data-k="0">Elutasítás</button>`:''}</td></tr>`),'Nincs feljelentés.')}</div>`; }
  if(t==='nap'){ if(!M.log){ api(`/gov/police/query-log?${cidQ()}`).then(r=>{ M.log=r.items; render(); }).catch(e=>{ M.log=[]; M.logErr=errOf(e); render(); }); body=loading(); }
    else body = M.logErr?`<div class="panel empty">${esc(M.logErr)}</div>`:`<div class="panel">${tbl3(['Időpont','Rendőr','Lekérdezés','Keresett','>Találat'],M.log.map(q=>`<tr><td class="nw">${dt(q.created_at)}</td><td>${esc(q.officer)} (${q.officer_id})</td><td>${esc(q.kind)}</td><td>${esc(q.query)}</td><td class="r">${q.result_count}</td></tr>`))}<div class="hint" style="margin:10px 16px">A napló megváltoztathatatlan (adatbázis-szinten tiltott a módosítás és a törlés).</div></div>`; }
  return hero('Rendőrségi MDT','Mobil adatterminál – csak virtuális karakteradatok; minden lekérdezés jogosultsághoz kötött és naplózott.',`<button class="btn gold" data-a="gFineNew">${I('alert')}Helyszíni bírság</button>`)
    + dutyBar('POLICE','MDT') + gTabs('mdt',[['keres','Lekérdezés','search'],['eset','Esetek','file'],['bolo','Körözések','target'],['let','Letartóztatások','lock'],['fel','Feljelentések','msg'],['nap','Lekérdezési napló','list']]) + body;
};
function gVehCard(v){ return `<div class="panel mt" style="border-color:${v.alerts.length?'rgba(255,77,85,.6)':'rgba(255,255,255,.08)'}"><div class="ph">${I('car','gi')} ${esc(v.plate)} – ${esc(v.model)}</div><div class="pb">
  ${v.alerts.map(a=>`<div class="tag r" style="margin:0 6px 6px 0">${I('alert')}${esc(a)}</div>`).join('')}
  <div class="grid g2"><div><div class="row">Alvázszám<b>${esc(v.vin)}</b></div><div class="row">Forgalmi<b>${esc(v.forgalmi||'nincs')}</b></div><div class="row">Nyilvántartás<b>${gst(v.registrationStatus)}</b></div><div class="row">Szín / kategória<b>${esc(v.color||'')} · ${esc(v.class||'')}</b></div></div>
  <div><div class="row">Üzembentartó<b>${esc(v.owner.name)} ${v.owner.id?`(${v.owner.id})`:''}</b></div><div class="row">Biztosítás<b>${fd(v.insuredUntil)}</b></div><div class="row">Műszaki<b>${fd(v.inspectionValidUntil)}</b></div><div class="row">Kifizetetlen bírság<b>${v.unpaidFines}</b></div></div></div>
  ${v.owner.id?`<button class="btn sm" data-a="gMdtPerson" data-id="${v.owner.id}">Üzembentartó adatlapja</button>`:''}</div></div>`; }
function gPersonCard(d){ const p=d.person; return `<div class="panel mt"><div class="ph">${I('user','gi')} ${esc(p.name)} <span class="sub">${p.id}</span>${d.inCustody?'<span class="tag r" style="margin-left:auto">ŐRIZETBEN</span>':''}</div><div class="pb">
  ${d.warrants.length?`<div class="tag r" style="margin-bottom:8px">${I('alert')}${d.warrants.length} AKTÍV ELFOGATÓPARANCS</div>`:''}${d.bolos.length?`<div class="tag r" style="margin:0 0 8px 6px">${I('target')}KÖRÖZÖTT</div>`:''}
  <div class="grid g2"><div><div class="row">Születési dátum<b>${fd(p.birthDate)}</b></div><div class="row">Személyi szám<b>${esc(p.personalId||'—')}</b></div><div class="row">Lakcím<b>${esc(p.address||'—')}</b></div><div class="row">Telefon<b>${esc(p.phone||'—')}</b></div><div class="row">Büntetőpontok<b>${d.licensePoints}</b></div></div>
  <div><div class="sec-t">Okmányok</div>${d.documents.map(x=>`<div class="row" style="font-size:12px">${esc(x.type)} <small>${esc(x.public_id)}</small><b>${gst(x.status)}</b></div>`).join('')||'<div class="hint">nincs</div>'}<div class="sec-t" style="margin-top:8px">Engedélyek</div>${d.licenses.map(l=>`<div class="row" style="font-size:12px">${esc(LIC_HU[l.type]||l.type)}<b>${gst(l.status)}</b></div>`).join('')||'<div class="hint">nincs</div>'}</div></div>
  <div class="sec-t" style="margin-top:10px">Bűnügyi nyilvántartás</div>${tbl3(['Időpont','Bűncselekmény / szabálysértés','Ítélet'],d.criminalRecord.map(r=>`<tr><td>${dt(r.created_at)}</td><td>${esc(r.offense)}</td><td>${esc(r.sentence||'')}</td></tr>`),'Büntetlen előéletű.')}
  <div class="sec-t" style="margin-top:10px">Bírságok</div>${tbl3(['Azonosító','Jogszabály','>Összeg','Állapot'],d.fines.map(f=>`<tr><td>${f.public_id}</td><td>${esc(f.law)}</td><td class="r">${money(N(f.amount))}</td><td>${gst(f.status)}</td></tr>`),'Nincs.')}
  <div class="sec-t" style="margin-top:10px">Járművek</div>${tbl3(['Rendszám','Típus','Állapot'],d.vehicles.map(v=>`<tr><td>${esc(v.plate)}</td><td>${esc(v.model)}</td><td>${gst(v.registration_status)}</td></tr>`),'Nincs.')}
  <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn sm gold" data-a="gFineNew" data-t="${p.id}">${I('alert')}Bírság</button><button class="btn sm" data-a="gArrest" data-t="${p.id}">${I('lock')}Előállítás</button>${gp('police.warrant')?`<button class="btn sm" data-a="gWarrantNew" data-t="${p.id}">${I('file')}Elfogatóparancs</button>`:''}<button class="btn sm" data-a="gBoloNew" data-t="${p.id}">${I('target')}Körözés</button></div>
  <div class="hint">IC adatlap: a játékos valós (OOC) adatai – e-mail, felhasználónév, fiók – nem érhetők el.</div></div></div>`; }
function gCaseCard(c){ const x=c.case; return `<div class="panel mt"><div class="ph">${I('file','gi')} ${x.public_id} – ${esc(x.title)} ${gst(x.status)}</div><div class="pb">
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><button class="btn sm" data-a="gCaseNote" data-id="${x.public_id}">${I('edit')}Bejegyzés</button><button class="btn sm" data-a="gCasePart" data-id="${x.public_id}">${I('users')}Érintett</button><button class="btn sm" data-a="gCaseEv" data-id="${x.public_id}">${I('box')}Bizonyíték</button><button class="btn sm" data-a="gCaseSt" data-id="${x.public_id}">${I('msg')}Tanúvallomás</button><button class="btn sm" data-a="gCaseClose" data-id="${x.public_id}">${I('check')}Lezárás</button></div>
  <div class="grid g2"><div><div class="sec-t">Érintettek</div>${tbl3(['Szerep','Név'],c.participants.map(p=>`<tr><td>${esc(p.role)}</td><td>${esc(p.name||'')} ${p.character?`<small>${p.character}</small>`:''}</td></tr>`),'—')}<div class="sec-t" style="margin-top:8px">Bizonyítékok</div>${tbl3(['Azonosító','Típus','Leírás','Állapot'],c.evidence.map(e=>`<tr><td>${e.public_id}</td><td>${esc(e.kind)}</td><td>${esc(e.description)}</td><td>${esc(e.status)}</td></tr>`),'—')}</div>
  <div><div class="sec-t">Esetnapló</div>${c.notes.map(n=>`<div class="row" style="font-size:12px;align-items:flex-start"><span>${dt(n.created_at)}<br><small>${esc(n.author||'')}</small></span><b style="white-space:pre-wrap;font-weight:500;text-align:right">${esc(n.text)}</b></div>`).join('')||'<div class="hint">üres</div>'}<div class="sec-t" style="margin-top:8px">Tanúvallomások</div>${c.statements.map(s=>`<div class="row" style="font-size:12px">${esc(s.witness_name||'')}<b style="font-weight:500">${esc(s.text)}</b></div>`).join('')||'<div class="hint">nincs</div>'}</div></div></div></div>`; }
const mdtRe = (...ks) => { ks.forEach(k=>delete G.mdt[k]); render(); };
A.gMdtSearch = () => { const q=($('#mdtq')||{}).value||''; api(`/gov/police/search?${cidQ()}&q=${encodeURIComponent(q)}`).then(r=>{ G.mdt.res=r.items; G.mdt.person=null; G.mdt.veh=null; render(); }).catch(e=>toast(errOf(e),'bad')); };
A.gMdtPlate = () => { const q=($('#mdtp')||{}).value||''; api(`/gov/police/plates/${encodeURIComponent(q)}?${cidQ()}`).then(r=>{ G.mdt.veh=r; G.mdt.res=null; G.mdt.person=null; render(); }).catch(e=>toast(errOf(e),'bad')); };
A.gMdtPerson = el => api(`/gov/police/persons/${encodeURIComponent(el.dataset.id)}?${cidQ()}`).then(r=>{ G.mdt.person=r; G.tab.mdt='keres'; render(); }).catch(e=>toast(errOf(e),'bad'));
const lawOpts = cats => (G.laws||[]).filter(l=>cats.includes(l.category)).map(l=>[l.code,`${l.code} – ${l.title} (${money(N(l.fine_min))}–${money(N(l.fine_max))})`]);
A.gFineNew = el => { if(!needG('laws')) return toast('Törvénykönyv betöltése…'); form3('Helyszíni bírság', fI('t','Elkövető (NB-…)',el.dataset.t||'')+fS('l','Tényállás (hatályos verzió)',lawOpts(['TRAFFIC','MISDEMEANOR']),'')+fI('a','Összeg (NFt, a tényállás keretén belül)','','inputmode="numeric"')+fI('p','Rendszám (opcionális)','')+fI('r','Indoklás','')+fI('c','Esetszám (opcionális)',''), 'Kiszabás',
  async f=>{ const r=await P3('/gov/police/fines',{characterId:cid3(),target:f.t,lawCode:f.l,amount:String(parseAmt(f.a)),reason:f.r,plate:f.p||undefined,caseId:f.c||undefined}); return `Bírság kiszabva: ${r.publicId} (${r.law.code} v${r.law.version})${r.licenseRevoked?' – a pontlimit miatt a jogosítvány visszavonva':''}`; },'alert'); };
A.gArrest = el => { if(!needG('laws')) return toast('Törvénykönyv betöltése…'); form3('Előállítás / letartóztatás', fI('t','Személy (NB-…)',el.dataset.t||'')+`<label class="fl">Vádpontok (kódok vesszővel; elfogatóparancs esetén üres is lehet)</label><input class="inp" name="ch" placeholder="pl. NBTK-1, NSZS-2">`+fI('loc','Helyszín','')+fI('c','Esetszám (opcionális)',''), 'Letartóztatás',
  async f=>{ const ch=f.ch.split(/[,;\s]+/).map(s=>s.trim().toUpperCase()).filter(Boolean); const r=await P3('/gov/police/arrests',{characterId:cid3(),target:f.t,charges:ch.length?ch:undefined,location:f.loc||undefined,caseId:f.c||undefined}); mdtRe('arrests'); return `Letartóztatva: ${r.publicId}`; },'lock'); };
A.gRelease = el => form3('Szabadon engedés', fI('n','Indoklás',''), 'Szabadon engedés', async f=>{ await P3(`/gov/police/arrests/${el.dataset.id}/release`,{characterId:cid3(),note:f.n}); mdtRe('arrests'); return 'Szabadon engedve.'; },'unlock');
A.gWarrantNew = el => form3('Elfogatóparancs / házkutatási parancs kérése', fI('t','Személy (NB-…)',el.dataset.t||'')+fS('k','Típus',[['ARREST','Elfogatóparancs'],['SEARCH','Házkutatási parancs']],'ARREST')+`<label class="fl">Indoklás (a bíróság bírálja el)</label><textarea class="inp" name="r" rows="4"></textarea>`+fI('c','Esetszám (opcionális)',''), 'Kérelem',
  async f=>{ const r=await P3('/gov/police/warrants',{characterId:cid3(),target:f.t,kind:f.k,reason:f.r,caseId:f.c||undefined}); mdtRe('bolos'); return `Kérelem a bíróságnak: ${r.publicId}`; },'file');
A.gBoloNew = el => form3('Körözés', fS('k','Típus',[['WANTED_PERSON','Körözött személy'],['MISSING_PERSON','Eltűnt személy'],['STOLEN_VEHICLE','Lopott jármű']],'WANTED_PERSON')+fI('t','Személy (NB-…)',el.dataset.t||'')+fI('p','Rendszám (lopott járműnél)','')+`<label class="fl">Személyleírás / jármű leírása</label><textarea class="inp" name="d" rows="3"></textarea>`, 'Kiadás',
  async f=>{ const r=await P3('/gov/police/bolos',{characterId:cid3(),kind:f.k,target:f.t||undefined,plate:f.p||undefined,description:f.d}); mdtRe('bolos'); return `Körözés: ${r.publicId}`; },'target');
A.gBoloClear = el => P3(`/gov/police/bolos/${el.dataset.id}/clear`,{characterId:cid3()}).then(()=>{ toast('Visszavonva.'); mdtRe('bolos'); }).catch(e=>toast(errOf(e),'bad'));
A.gRepH = el => P3(`/gov/police/reports/${el.dataset.id}/handle`,{characterId:cid3(),accept:el.dataset.k==='1'}).then(r=>{ toast(r.case?`Eset nyitva: ${r.case}`:'Kezelve.'); mdtRe('reports','cases'); }).catch(e=>toast(errOf(e),'bad'));
A.gCaseNew = () => form3('Új eset', fI('t','Megnevezés','')+fS('c','Kategória',[['TRAFFIC','Közlekedés'],['THEFT','Lopás'],['VIOLENCE','Erőszak'],['DRUGS','Kábítószer'],['FRAUD','Csalás'],['OTHER','Egyéb']],'OTHER')+fS('p','Prioritás',[['1','1 – sürgős'],['2','2'],['3','3 – normál'],['4','4'],['5','5 – alacsony']],'3')+fI('a','Helyszín','')+`<label class="fl">Leírás</label><textarea class="inp" name="d" rows="4"></textarea>`, 'Létrehozás',
  async f=>{ const r=await P3('/gov/police/cases',{characterId:cid3(),title:f.t,category:f.c,priority:Number(f.p),address:f.a||undefined,description:f.d||undefined}); mdtRe('cases'); return `Eset: ${r.publicId}`; },'file');
A.gCaseOpen = el => api(`/gov/police/cases/${el.dataset.id}?${cidQ()}`).then(r=>{ G.mdt.case=r; render(); }).catch(e=>toast(errOf(e),'bad'));
const caseRe = id => api(`/gov/police/cases/${id}?${cidQ()}`).then(r=>{ G.mdt.case=r; delete G.mdt.cases; render(); });
A.gCaseNote = el => form3('Esetnapló-bejegyzés', `<label class="fl">Bejegyzés</label><textarea class="inp" name="t" rows="5"></textarea>`, 'Mentés', async f=>{ await P3(`/gov/police/cases/${el.dataset.id}/notes`,{characterId:cid3(),text:f.t}); await caseRe(el.dataset.id); return 'Rögzítve.'; },'edit');
A.gCaseClose = el => form3('Eset lezárása', `<label class="fl">Záró bejegyzés</label><textarea class="inp" name="t" rows="3"></textarea>`, 'Lezárás', async f=>{ await P3(`/gov/police/cases/${el.dataset.id}/notes`,{characterId:cid3(),text:f.t,status:'CLOSED'}); await caseRe(el.dataset.id); return 'Eset lezárva.'; },'check');
A.gCasePart = el => form3('Érintett hozzáadása', fS('r','Szerep',[['SUSPECT','Gyanúsított'],['VICTIM','Sértett'],['WITNESS','Tanú'],['OTHER','Egyéb']],'SUSPECT')+fI('t','Karakter (NB-…, ha ismert)','')+fI('n','Név (ha nem azonosított)',''), 'Hozzáadás', async f=>{ await P3(`/gov/police/cases/${el.dataset.id}/participants`,{characterId:cid3(),role:f.r,target:f.t||undefined,name:f.n||undefined}); await caseRe(el.dataset.id); return 'Hozzáadva.'; },'users');
A.gCaseEv = el => form3('Bizonyíték rögzítése', fS('k','Típus',[['PHOTO','Fénykép'],['WEAPON','Fegyver'],['DOCUMENT','Irat'],['DIGITAL','Digitális adat'],['DRUG','Anyagminta'],['OTHER','Egyéb']],'PHOTO')+fI('l','Fellelés helye','')+`<label class="fl">Leírás</label><textarea class="inp" name="d" rows="3"></textarea>`, 'Rögzítés', async f=>{ await P3(`/gov/police/cases/${el.dataset.id}/evidence`,{characterId:cid3(),kind:f.k,description:f.d,location:f.l||undefined}); await caseRe(el.dataset.id); return 'Bizonyíték rögzítve (őrzési lánc indítva).'; },'box');
A.gCaseSt = el => form3('Tanúvallomás', fI('w','Tanú (NB-…, ha ismert)','')+fI('n','Tanú neve','')+`<label class="fl">Vallomás</label><textarea class="inp" name="t" rows="6"></textarea>`, 'Rögzítés', async f=>{ await P3(`/gov/police/cases/${el.dataset.id}/statements`,{characterId:cid3(),witness:f.w||undefined,witnessName:f.n||undefined,text:f.t}); await caseRe(el.dataset.id); return 'Vallomás rögzítve (nem módosítható).'; },'msg');

/* ================= MENTŐSZOLGÁLAT ================= */
PAGES_LIVE.mentok = () => {
  if(!needG('mine')) return hero('Mentőszolgálat','Betöltés…')+loading();
  if(!gp('ems.view')) return hero('Mentőszolgálat','Nincs hozzáférésed.')+'<div class="panel empty">Csak az Országos Mentőszolgálat állományának.</div>';
  const t=G.tab.med, M=G.med; let body='';
  if(t==='beteg') body = `<div class="panel"><div class="pb" style="padding-top:14px;display:flex;gap:8px"><input class="inp" id="medq" style="flex:1" placeholder="Beteg azonosítója (NB-…) vagy személyi száma" data-enter="gMedFind"><button class="btn gold" data-a="gMedFind">${I('search')}Betegadatlap</button></div></div>
    ${M.p?`<div class="panel mt"><div class="ph">${I('user','gi')} ${esc(M.p.patient.name)} <span class="sub">${M.p.patient.id}</span><span class="tag ${M.p.insurance&&M.p.insurance.active?'g':'o'}" style="margin-left:auto">${M.p.insurance&&M.p.insurance.active?'Biztosított':'Nem biztosított'}</span></div><div class="pb">
      <div class="grid g3"><div class="row">Születés<b>${fd(M.p.patient.birthDate)}</b></div><div class="row">Vércsoport (IC)<b>${esc((M.p.record&&M.p.record.blood_type)||'—')}</b></div><div class="row">Nyitott számlák<b>${M.p.bills.filter(b=>b.status==='UNPAID').length}</b></div></div>
      <div class="row">IC allergiák / megjegyzés<b>${esc((M.p.record&&(M.p.record.ic_allergies||'')+' '+(M.p.record.ic_notes||''))||'—')}</b></div>
      <div style="display:flex;gap:8px;margin:10px 0;flex-wrap:wrap"><button class="btn sm gold" data-a="gMedRec" data-id="${M.p.patient.id}">${I('med')}Ellátás rögzítése</button>${gp('ems.prescribe')?`<button class="btn sm" data-a="gMedRx" data-id="${M.p.patient.id}">${I('file')}Recept</button>`:''}${gp('ems.records')?`<button class="btn sm" data-a="gMedEd" data-id="${M.p.patient.id}">${I('edit')}Adatlap</button>`:''}</div>
      ${tbl3(['Időpont','Esemény','Megnevezés','Ellátó','Intézmény'],M.p.events.map(e=>`<tr><td class="nw">${dt(e.created_at)}</td><td>${esc(e.kindHu)}</td><td>${esc(e.title)}</td><td>${esc(e.provider||'—')}</td><td>${esc(e.institution)}</td></tr>`),'Nincs korábbi ellátás.')}
      <div class="hint">Csak IC (játékbeli) adatok; a játékos OOC profilja nem látható. A megtekintés naplózott.</div></div></div>`:''}`;
  if(t==='sor'){ if(!M.q){ api(`/gov/health/queue?${cidQ()}`).then(r=>{ M.q=r; render(); }).catch(e=>{ M.q={openPrescriptions:[],recentEvents:[],stock:[]}; toast(errOf(e),'bad'); }); body=loading(); }
    else body = `<div class="grid g2"><div class="panel"><div class="ph">${I('file','gi')} Kiadásra váró receptek</div>${tbl3(['Recept','Beteg','Gyógyszer','Menny.',''],M.q.openPrescriptions.map(p=>`<tr><td>${p.public_id}</td><td>${esc(p.patient_name||'')}</td><td>${esc(p.name||p.item_code)}</td><td>${p.quantity}</td><td><button class="btn sm" data-a="gMedDisp" data-id="${p.public_id}">Kiadás</button></td></tr>`),'Nincs.')}</div>
      <div class="panel"><div class="ph">${I('box','gi')} Kórházi készlet</div>${tbl3(['Tétel','>Mennyiség'],M.q.stock.map(s=>`<tr><td>${esc(s.name)}</td><td class="r">${s.quantity}</td></tr>`),'Üres – beszerzés a Frakciókezelésben.')}</div></div>
      <div class="panel mt"><div class="ph">${I('list','gi')} Legutóbbi ellátások</div>${tbl3(['Időpont','Beteg','Esemény','Megnevezés'],M.q.recentEvents.map(e=>`<tr><td>${dt(e.created_at)}</td><td>${esc(e.patient_name||'')}</td><td>${esc(e.kindHu)}</td><td>${esc(e.title)}</td></tr>`))}</div>`; }
  return hero('Mentőszolgálat','Virtuális betegellátás, receptek, számlázás – a kórházi készlet a valódi gazdasági rendszerből érkezik.') + dutyBar('EMS','mentős') + gTabs('med',[['beteg','Betegadatlap','user'],['sor','Receptek & készlet','box']]) + body;
};
A.gMedFind = () => { const q=($('#medq')||{}).value||''; api(`/gov/health/patients/${encodeURIComponent(q)}?${cidQ()}`).then(r=>{ G.med.p=r; render(); }).catch(e=>toast(errOf(e),'bad')); };
const medRe = id => api(`/gov/health/patients/${id}?${cidQ()}`).then(r=>{ G.med.p=r; G.med.q=null; render(); });
A.gMedRec = el => form3('Ellátás rögzítése (virtuális)', fS('k','Esemény',[['EXAM','Vizsgálat'],['TREATMENT','Kezelés'],['INJURY','Sérülés rögzítése'],...(gp('ems.surgery')?[['SURGERY','Műtét']]:[])],'TREATMENT')+fI('t','Megnevezés','')+`<label class="fl">Leírás (IC)</label><textarea class="inp" name="d" rows="3"></textarea>`+fS('s','Súlyosság',[['1','1 – enyhe'],['2','2'],['3','3'],['4','4'],['5','5 – kritikus']],'2')+fI('c','Kapcsolódó 112-es hívás (opcionális)','')+fI('sup','Felhasznált anyag (kód:db, vesszővel)',''), 'Rögzítés',
  async f=>{ const sup=f.sup?f.sup.split(',').map(x=>x.split(':')).filter(x=>x[0]).map(([i,q])=>({item:i.trim(),qty:parseAmt(q)||1})):undefined; const r=await P3('/gov/health/events',{characterId:cid3(),patient:el.dataset.id,kind:f.k,title:f.t,description:f.d||undefined,severity:Number(f.s),callId:f.c||undefined,supplies:sup}); await medRe(el.dataset.id); return r.bill?`Rögzítve – számla: ${r.bill.publicId} (beteg fizet: ${money(N(r.bill.patientDue))})`:'Rögzítve.'; },'med',true);
A.gMedRx = el => form3('Recept', fI('i','Gyógyszer kódja','')+fI('q','Mennyiség','1','inputmode="numeric"')+fI('ins','Adagolás (IC)','')+fI('v','Érvényesség (nap)','14','inputmode="numeric"'), 'Kiállítás', async f=>{ const r=await P3('/gov/health/prescriptions',{characterId:cid3(),patient:el.dataset.id,itemCode:f.i,quantity:parseAmt(f.q),instructions:f.ins||undefined,validDays:parseAmt(f.v)||undefined}); return `Recept: ${r.publicId}`; },'file');
A.gMedEd = el => form3('IC egészségügyi adatlap', fS('b','Vércsoport',[['','—'],...['0+','0-','A+','A-','B+','B-','AB+','AB-'].map(x=>[x,x])],'')+fI('a','IC allergiák','')+`<label class="fl">IC megjegyzés</label><textarea class="inp" name="n" rows="3"></textarea>`, 'Mentés', async f=>{ await api(`/gov/health/patients/${el.dataset.id}`,{method:'PATCH',body:{characterId:cid3(),bloodType:f.b||undefined,icAllergies:f.a||undefined,icNotes:f.n||undefined}}); await medRe(el.dataset.id); return 'Mentve.'; },'edit');
A.gMedDisp = el => P3(`/gov/health/prescriptions/${el.dataset.id}/dispense`,{characterId:cid3()}).then(()=>{ toast('Gyógyszer kiadva – a beteg tárgyai közé került.'); G.med.q=null; render(); }).catch(e=>toast(errOf(e),'bad'));

/* ================= DISZPÉCSERKÖZPONT ================= */
PAGES_LIVE.diszpecser = () => {
  if(!needG('mine')) return hero('Diszpécserközpont','Betöltés…')+loading();
  if(!gp('dispatch.view')) return hero('Diszpécserközpont','Nincs hozzáférésed.')+'<div class="panel empty">Csak a rendőrség, a mentőszolgálat és a tűzoltóság diszpécser-jogosultságú állományának.</div>';
  if(!needG('board')) return hero('Diszpécserközpont','Betöltés…')+loading();
  const b=G.board, open=b.calls.filter(c=>!['CLOSED','CANCELLED'].includes(c.status));
  return hero('Diszpécserközpont',`Virtuális 112 · ${b.services.map(s=>SRV_HU[s]).join(', ')} · ${open.length} aktív esemény`,
    `<button class="btn" data-a="gBoard">${I('refresh')}Frissítés</button>${b.canManage?`<button class="btn gold" data-a="gUnitNew">${I('plus')}Új egység</button>`:''}${b.simulationAllowed?`<button class="btn" data-a="gSim">${I('target')}Szimuláció (fejlesztői)</button>`:''}`)
  + dutyBar((G.mine.memberships.find(m=>m.permissions.includes('dispatch.view'))||{}).type,'diszpécser')
  + `<div class="grid gside"><div class="panel" style="align-self:start;padding:0"><div id="mapslot" style="height:min(640px,calc(100vh - 160px));min-height:420px"></div></div>
    <div class="grid" style="align-content:start"><div class="panel"><div class="ph">${I('alert','gi')} Események <span class="cnt" style="background:#2a2f39">${open.length}</span></div><div class="mplist">
      ${b.calls.map(c=>`<button class="mpi ${G.fx.call===c.public_id?'on':''}" data-a="gCall" data-id="${c.public_id}"><span class="c" style="color:${SRV_C[c.service]}">${I(c.service==='EMS'?'med':c.service==='FIRE'?'fuel':'shieldstar')}</span><div><b>${c.public_id} · P${c.priority} ${c.source==='SIMULATION'?'<span class="tag o">SZIMULÁCIÓ</span>':''}</b><small>${esc(c.description)}</small></div><small style="margin-left:auto">${gst(c.status)}</small></button>`).join('')||'<div class="empty">Nincs esemény.</div>'}</div></div>
    <div class="panel"><div class="ph">${I('car','gi')} Egységek</div>${tbl3(['Hívójel','Szolgálat','Személyzet','Állapot'],b.units.map(u=>`<tr><td><b>${esc(u.callsign)}</b>${u.plate?`<br><small>${esc(u.plate)}</small>`:''}</td><td>${esc(u.institution)}</td><td><small>${(u.crew||[]).map(esc).join(', ')||'—'}</small></td><td>${gst(u.status)}</td></tr>`),'Nincs egység.')}</div>
    ${G.fx.callD?gCallCard(G.fx.callD,b):''}</div></div>
  <div class="hint">A térképen csak a jogosultságodnak megfelelő szolgálatok egységei és eseményei jelennek meg. A GTA VI integrációig a pozíciók kizárólag kézi rögzítésből vagy elkülönített fejlesztői szimulációból származnak.</div>`;
};
function gCallCard(d,b){ const c=d.call; return `<div class="panel" style="border-color:${SRV_C[c.service]}88"><div class="ph">${I('alert','gi')} ${c.public_id} – ${SRV_HU[c.service]} ${gst(c.status)}</div><div class="pb">
  <div class="row">Leírás<b>${esc(c.description)}</b></div><div class="row">Helyszín<b>${esc(c.address||'')} (${Math.round(c.x)}, ${Math.round(c.y)})</b></div><div class="row">Bejelentő<b>${c.caller?esc(c.caller.name)+(c.caller.phone?' · '+esc(c.caller.phone):''):'—'}</b></div>
  ${b.canManage&&!['CLOSED','CANCELLED'].includes(c.status)?`<div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0"><select class="sel" id="gUnitSel" style="flex:1">${b.units.filter(u=>u.status==='AVAILABLE').map(u=>`<option value="${esc(u.callsign)}">${esc(u.callsign)} (${esc(u.institution)})</option>`).join('')||'<option value="">nincs szabad egység</option>'}</select><button class="btn sm gold" data-a="gAssign" data-id="${c.public_id}">Kiosztás</button></div>`:''}
  ${!['CLOSED','CANCELLED'].includes(c.status)?`<div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm" data-a="gCallSt" data-id="${c.public_id}" data-k="EN_ROUTE">Úton</button><button class="btn sm" data-a="gCallSt" data-id="${c.public_id}" data-k="ON_SCENE">Helyszínen</button><button class="btn sm gold" data-a="gCallSt" data-id="${c.public_id}" data-k="CLOSED">Lezárás</button><button class="btn sm" data-a="gCallMsg" data-id="${c.public_id}">${I('msg')}Üzenet</button></div>`:''}
  <div class="sec-t" style="margin-top:10px">Eseménynapló</div>${d.events.map(e=>`<div class="row" style="font-size:12px">${dt(e.created_at)}<b style="font-weight:500">${esc(e.text)}</b></div>`).join('')}</div></div>`; }
A.gBoard = () => { G.board=null; G.fx.callD=null; render(); };
A.gCall = el => { G.fx.call=el.dataset.id; api(`/gov/dispatch/calls/${el.dataset.id}?${cidQ()}`).then(r=>{ G.fx.callD=r; render(); const c=r.call; post({type:'fly',x:c.x,y:c.y,z:16,title:c.public_id,sub:c.description,kind:SRV_HU[c.service]}); }).catch(e=>toast(errOf(e),'bad')); };
const callRe = id => { G.board=null; return GLOAD.board().then(()=>api(`/gov/dispatch/calls/${id}?${cidQ()}`)).then(r=>{ G.fx.callD=r; render(); sendPins(); }); };
A.gAssign = el => { const u=($('#gUnitSel')||{}).value; if(!u) return toast('Nincs szabad egység.','bad'); P3(`/gov/dispatch/calls/${el.dataset.id}/assign`,{characterId:cid3(),unit:u}).then(()=>{ toast('Egység kiosztva.'); return callRe(el.dataset.id); }).catch(e=>toast(errOf(e),'bad')); };
A.gCallSt = el => { const go2=o=>P3(`/gov/dispatch/calls/${el.dataset.id}/status`,{characterId:cid3(),status:el.dataset.k,...o}).then(()=>callRe(el.dataset.id));
  if(el.dataset.k==='CLOSED') return form3('Esemény lezárása', fI('o','Eredmény',''), 'Lezárás', async f=>{ await go2({outcome:f.o||undefined}); return 'Lezárva.'; },'check');
  go2({}).catch(e=>toast(errOf(e),'bad')); };
A.gCallMsg = el => form3('Üzenet az eseményhez', fI('t','Üzenet',''), 'Küldés', async f=>{ await P3(`/gov/dispatch/calls/${el.dataset.id}/messages`,{characterId:cid3(),text:f.t}); await callRe(el.dataset.id); return ''; },'msg');
A.gUnitNew = () => form3('Új egység', fI('c','Hívójel','')+fS('k','Típus',[['PATROL','Járőr'],['MOTORCYCLE','Motoros'],['AMBULANCE','Mentőautó'],['FIRE_ENGINE','Tűzoltóautó'],['COMMAND','Parancsnoki']],'PATROL')+fI('p','Szolgálati jármű rendszáma (opcionális)',''), 'Létrehozás', async f=>{ const r=await P3('/gov/dispatch/units',{characterId:cid3(),callsign:f.c,kind:f.k,plate:f.p||undefined}); G.board=null; render(); return `Egység: ${r.publicId}`; },'car');
A.gSim = () => form3('Fejlesztői szimuláció', fI('n','Szimulált események száma','3','inputmode="numeric"')+'<div class="hint">Csak fejlesztői környezetben (BRIDGE_MOCK=on). A szimulált adatok SZIMULÁCIÓ jelölést kapnak.</div>', 'Futtatás', async f=>{ const r=await P3('/gov/dispatch/simulate',{characterId:cid3(),calls:parseAmt(f.n)||3}); G.board=null; render(); return `${r.calls.length} esemény, ${r.unitsMoved} egység mozgatva.`; },'target');
AFTER.diszpecser_live = () => { if(!$('#mapslot')) return; ensureMap(); requestAnimationFrame(placeMap); setTimeout(placeMap,120); setTimeout(sendPins,200);
  clearTimeout(G.fx.t); G.fx.t=setTimeout(()=>{ if(cur()==='diszpecser'&&!$('#ov.open')){ GLOAD.board().then(()=>{ if(cur()==='diszpecser') render(); }).catch(()=>{}); } },20000); };
{ const _sp=sendPins; sendPins = function(){ if(LIVE.on&&LIVE.me&&cur()==='diszpecser'&&G.board){ const b=G.board;
    post({type:'pins',pins:[...b.calls.filter(c=>!['CLOSED','CANCELLED'].includes(c.status)).map(c=>({id:'call:'+c.public_id,x:c.x,y:c.y,n:`${c.public_id} – ${SRV_HU[c.service]}`,d:c.description,k:'Esemény (P'+c.priority+')',c:SRV_C[c.service],i:'!'})),
      ...b.units.filter(u=>u.x!=null).map(u=>({id:'unit:'+u.public_id,x:u.x,y:u.y,n:u.callsign,d:`${u.institution} · ${(G_ST[u.status]||[u.status])[0]}${u.position_source==='SIMULATION'?' · szimuláció':''}`,k:'Szolgálati egység',c:'#3ddc84',i:'●'}))]}); post({type:'draft',points:null}); return; }
  return _sp(); }; }

/* ================= BÍRÓSÁGI RENDSZER ================= */
PAGES_LIVE.birosag = () => {
  if(!needG('cases','mine')) return hero('Bírósági rendszer','Betöltés…')+loading();
  const C=G.court, cs=G.cases;
  const canFile=gp('court.prosecute');
  return hero('Bírósági rendszer', cs.staff?'Bírósági / ügyészségi nézet – minden ügy':'Saját ügyeid (vádlott, felperes, védő)',
    `<button class="btn" data-a="gFileCase" data-k="CIVIL">${I('file')}Polgári kereset</button>${canFile?`<button class="btn gold" data-a="gFileCase" data-k="CRIMINAL">${I('hammer')}Vádemelés</button>`:''}`)
  + `<div class="panel">${tbl3(['Ügyszám','Típus','Tárgy','Vádlott / alperes','Bíró','Állapot',''],cs.items.map(c=>`<tr><td>${c.public_id}</td><td>${{CRIMINAL:'Büntető',MISDEMEANOR:'Szabálysértési',CIVIL:'Polgári'}[c.kind]}</td><td>${esc(c.title)}</td><td>${esc(c.defendant_name)}</td><td>${esc(c.judge||'—')}</td><td>${gst(c.status)}</td><td><button class="btn sm" data-a="gCourtOpen" data-id="${c.public_id}">Megnyitás</button></td></tr>`),'Nincs ügy.')}</div>`
  + (C.d?gCourtCard(C.d):'');
};
function gCourtCard(d){ const c=d.case, me=d.me, open=['FILED','SCHEDULED'].includes(c.status);
  return `<div class="panel mt"><div class="ph">${I('hammer','gi')} ${c.publicId} – ${esc(c.title)} ${gst(c.status)}</div><div class="pb">
  <div class="grid g3"><div class="row">Vádlott / alperes<b>${esc(c.defendant&&c.defendant.name||'')}</b></div><div class="row">${c.plaintiff?'Felperes':'Ügyész'}<b>${esc((c.plaintiff||c.prosecutor||{}).name||'—')}</b></div><div class="row">Bíró<b>${esc(c.judge&&c.judge.name||'kijelölésre vár')}</b></div><div class="row">Védő<b>${esc(c.defense&&c.defense.name||'—')}</b></div><div class="row">Elkövetés ideje<b>${dt(c.offenseAt)}</b></div>${c.claimAmount&&N(c.claimAmount)?`<div class="row">Követelés<b>${money(N(c.claimAmount))}</b></div>`:''}</div>
  <div class="sec-t" style="margin-top:10px">Vádpontok (az elkövetéskor hatályos verzió)</div>${tbl3(['Kód','Tényállás','>Bírság','>Szabadságvesztés'],d.charges.map(l=>`<tr><td>${l.code} v${l.version}</td><td>${esc(l.title)}</td><td class="r">${money(N(l.fine_min))}–${money(N(l.fine_max))}</td><td class="r">${l.jail_min_minutes}–${l.jail_max_minutes} perc</td></tr>`),'—')}
  <div class="grid g2" style="margin-top:10px"><div><div class="sec-t">Tárgyalások</div>${tbl3(['Időpont','Állapot','Jegyzőkönyv'],d.hearings.map(h=>`<tr><td>${dt(h.scheduled_at)}</td><td>${esc(h.status)}</td><td><small>${esc(h.minutes||'')}</small></td></tr>`),'—')}
    <div class="sec-t" style="margin-top:8px">Bizonyítékok</div>${tbl3(['Azonosító','Leírás'],d.evidence.map(e=>`<tr><td>${e.public_id}</td><td>${esc(e.description)}</td></tr>`),'—')}</div>
  <div><div class="sec-t">Ítéletek</div>${d.verdicts.map(v=>`<div class="panel" style="padding:10px;margin-bottom:8px"><div class="row">${v.public_id}<b>${gst(v.status)} ${esc({GUILTY:'Bűnös',NOT_GUILTY:'Felmentve',LIABLE:'Marasztalva',NOT_LIABLE:'Elutasítva',DISMISSED:'Megszüntetve'}[v.outcome])}</b></div>
      ${N(v.fine_amount)?`<div class="row">Bírság<b>${money(N(v.fine_amount))}</b></div>`:''}${v.jail_minutes?`<div class="row">Szabadságvesztés<b>${v.jail_minutes} perc</b></div>`:''}${N(v.damages_amount)?`<div class="row">Kártérítés<b>${money(N(v.damages_amount))}</b></div>`:''}
      <div class="hint" style="white-space:pre-wrap">${esc(v.reasoning)}</div><div class="row" style="font-size:12px">Fellebbezési határidő<b>${dt(v.appeal_deadline)}</b></div>
      ${v.status==='ISSUED'&&(me.party||gp('court.prosecute'))&&new Date(v.appeal_deadline)>new Date()?`<button class="btn sm" data-a="gAppealV" data-id="${v.public_id}">Fellebbezés</button>`:''}</div>`).join('')||'<div class="hint">Még nincs ítélet.</div>'}
    <div class="sec-t">Fellebbezések</div>${tbl3(['Azonosító','Indoklás','Állapot',''],d.appeals.map(a=>`<tr><td>${a.public_id}</td><td><small>${esc(a.reason)}</small></td><td>${gst(a.status)}</td><td>${a.status==='FILED'&&me.canAppealDecide&&!me.isJudge?`<button class="btn sm" data-a="gAppealD" data-id="${a.public_id}">Elbírálás</button>`:''}</td></tr>`),'—')}
    <div class="sec-t" style="margin-top:8px">Óvadék és végrehajtás</div>${d.bails.map(b=>`<div class="row">Óvadék ${b.public_id}<b>${money(N(b.amount))} ${gst(b.status)} ${b.status==='SET'?`<button class="btn sm gold" data-a="gBailPay" data-id="${b.public_id}">Befizetés</button>`:''}</b></div>`).join('')}
      ${d.enforcements.map(e=>`<div class="row">${esc({FINE:'Bírság',JAIL:'Szabadságvesztés',DAMAGES:'Kártérítés'}[e.kind])} ${e.public_id}<b>${gst(e.status)} ${e.kind==='DAMAGES'&&e.status!=='COMPLETED'&&me.canClerk?`<button class="btn sm" data-a="gEnfRetry" data-id="${e.public_id}">Újrapróbálás</button>`:''}</b></div>`).join('')||'<div class="hint">—</div>'}</div></div>
  ${open&&(me.canClerk||me.isJudge)?`<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${me.canClerk?`<button class="btn sm" data-a="gCourtMg" data-id="${c.publicId}">${I('edit')}Ügyvitel (bíró, védő, tárgyalás, bizonyíték, jegyzőkönyv)</button>`:''}${me.isJudge&&c.kind!=='CIVIL'?`<button class="btn sm" data-a="gBailSet" data-id="${c.publicId}">${I('coins')}Óvadék</button>`:''}${me.isJudge?`<button class="btn sm gold" data-a="gVerdict" data-id="${c.publicId}" data-k="${c.kind}">${I('hammer')}Ítélet</button>`:''}</div>`:''}
  <div class="hint">A meghozott ítélet tartalma nem módosítható – csak fellebbezéssel, más bíró döntésével. A végrehajtás (bírság, szabadságvesztés, kártérítés) a jogerőre emelkedéskor automatikusan indul.</div></div></div>`; }
const courtRe = id => api(`/gov/justice/cases/${id}?${cidQ()}`).then(r=>{ G.court.d=r; G.cases=null; render(); });
A.gCourtOpen = el => { location.hash='#birosag'; courtRe(el.dataset.id).catch(e=>toast(errOf(e),'bad')); };
A.gFileCase = el => { needG('laws'); const civil=el.dataset.k==='CIVIL';
  form3(civil?'Polgári kereset':'Vádemelés', (civil?'':fS('k','Eljárás',[['CRIMINAL','Büntetőeljárás'],['MISDEMEANOR','Szabálysértési eljárás']],'CRIMINAL'))+fI('t','Ügy tárgya','')+fI('d','Alperes / vádlott (NB-…)','')
    +(civil?fS('c','Jogcím',lawOpts(['CIVIL']),'')+fI('a','Követelt összeg (NFt)','','inputmode="numeric"'):`<label class="fl">Vádpontok (kódok vesszővel)</label><input class="inp" name="c" placeholder="pl. NBTK-1">`+fI('o','Elkövetés időpontja','','type="datetime-local"')+fI('pc','Rendőrségi eset (opcionális)','')+fI('ar','Letartóztatás azonosítója (opcionális)',''))
    +`<label class="fl">Tényállás</label><textarea class="inp" name="desc" rows="4"></textarea>`, 'Benyújtás',
    async f=>{ const charges=String(f.c||'').split(/[,;\s]+/).map(s=>s.trim().toUpperCase()).filter(Boolean);
      const r=await P3('/gov/justice/cases',{characterId:cid3(),kind:civil?'CIVIL':f.k,title:f.t,defendant:f.d,charges,description:f.desc||undefined,claimAmount:civil?String(parseAmt(f.a)):undefined,offenseAt:f.o?new Date(f.o).toISOString():undefined,policeCaseId:f.pc||undefined,arrestId:f.ar||undefined});
      G.cases=null; await courtRe(r.publicId); return `Ügy iktatva: ${r.publicId}`; },'hammer',true); };
A.gCourtMg = el => form3('Ügyvitel', fI('j','Bíró kijelölése (NB-…)','')+fI('df','Védő kijelölése (NB-…)','')+fI('h','Tárgyalás kitűzése','','type="datetime-local"')+fI('e','Bizonyíték csatolása (BIZ-…)','')+`<label class="fl">Tárgyalási jegyzőkönyv (a kitűzött tárgyalás lezárása)</label><textarea class="inp" name="m" rows="3"></textarea>`, 'Mentés',
  async f=>{ await P3(`/gov/justice/cases/${el.dataset.id}/manage`,{characterId:cid3(),judge:f.j||undefined,defense:f.df||undefined,hearingAt:f.h?new Date(f.h).toISOString():undefined,evidenceId:f.e||undefined,minutes:f.m||undefined}); await courtRe(el.dataset.id); return 'Mentve (naplózva).'; },'edit');
A.gBailSet = el => form3('Óvadék megállapítása', fI('a','Összeg (NFt)','','inputmode="numeric"'), 'Megállapítás', async f=>{ await P3(`/gov/justice/cases/${el.dataset.id}/bail`,{characterId:cid3(),amount:String(parseAmt(f.a))}); await courtRe(el.dataset.id); return 'Óvadék megállapítva.'; },'coins');
A.gBailPay = el => form3('Óvadék befizetése', payIn()+'<div class="hint">Az óvadék letétbe kerül a bíróság számláján, és jogerős döntéskor visszajár a befizetőnek.</div>', 'Befizetés', async f=>{ await P3(`/gov/justice/bails/${el.dataset.id}/pay`,{characterId:cid3(),payFrom:f.pf}); if(G.court.d) await courtRe(G.court.d.case.publicId); return 'Óvadék befizetve.'; },'coins');
A.gVerdict = el => { const civil=el.dataset.k==='CIVIL';
  form3('Ítélet', fS('o','Döntés',civil?[['LIABLE','Marasztalás'],['NOT_LIABLE','Kereset elutasítása'],['DISMISSED','Megszüntetés']]:[['GUILTY','Bűnös'],['NOT_GUILTY','Felmentés'],['DISMISSED','Megszüntetés']],civil?'LIABLE':'GUILTY')
    +(civil?fI('dm','Kártérítés (NFt)','0','inputmode="numeric"'):fI('f','Bírság (NFt)','0','inputmode="numeric"')+fI('j','Szabadságvesztés (perc)','0','inputmode="numeric"')+fI('p','Feltételes szabadlábra helyezés legkorábban (perc, üres = nem)','','inputmode="numeric"'))
    +`<label class="fl">Indoklás</label><textarea class="inp" name="r" rows="5"></textarea><label class="chk"><input type="checkbox" name="w">Fellebbezésről lemondtak – azonnal jogerős</label>`, 'Ítélet kihirdetése',
    async f=>{ const r=await P3(`/gov/justice/cases/${el.dataset.id}/verdict`,{characterId:cid3(),outcome:f.o,reasoning:f.r,waiveAppeal:!!f.w,...(civil?{damagesAmount:String(parseAmt(f.dm))}:{fineAmount:String(parseAmt(f.f)),jailMinutes:parseAmt(f.j),paroleAfterMinutes:f.p===''?undefined:parseAmt(f.p)})});
      await courtRe(el.dataset.id); return `Ítélet: ${r.publicId}${r.immediate?' – jogerős, végrehajtás indult':' – fellebbezési határidő: '+dt(r.appealDeadline)}`; },'hammer',true); };
A.gAppealV = el => form3('Fellebbezés', `<label class="fl">Indoklás</label><textarea class="inp" name="r" rows="5"></textarea>`, 'Benyújtás', async f=>{ await P3(`/gov/justice/verdicts/${el.dataset.id}/appeal`,{characterId:cid3(),reason:f.r}); if(G.court.d) await courtRe(G.court.d.case.publicId); return 'Fellebbezés benyújtva.'; },'msg');
A.gAppealD = el => form3('Fellebbezés elbírálása', fS('a','Döntés',[['1','Helyt adok – az ítélet hatályát veszti, új eljárás'],['0','Elutasítom – az ítélet jogerős']],'0')+fI('n','Indoklás',''), 'Döntés', async f=>{ await P3(`/gov/justice/appeals/${el.dataset.id}/decide`,{characterId:cid3(),accept:f.a==='1',note:f.n}); if(G.court.d) await courtRe(G.court.d.case.publicId); return 'Elbírálva.'; },'hammer');
A.gEnfRetry = el => P3(`/gov/justice/enforcements/${el.dataset.id}/retry`,{characterId:cid3()}).then(r=>{ toast(r.status==='COMPLETED'?'Végrehajtva.':'Továbbra is fedezethiány.', r.status==='COMPLETED'?'ok':'bad'); if(G.court.d) courtRe(G.court.d.case.publicId); }).catch(e=>toast(errOf(e),'bad'));

/* ================= FRAKCIÓKEZELÉS ================= */
PAGES_LIVE.frakcio = () => {
  if(!needG('mine')) return hero('Frakciókezelés','Betöltés…')+loading();
  const ms=G.mine.memberships; if(!ms.length) return hero('Frakciókezelés','Nem vagy egyetlen intézmény tagja sem.')+'<div class="panel empty">Felvételt az intézmény vezetője adhat.</div>';
  if(!G.tab.fr||!ms.find(m=>m.institution===G.tab.fr)) G.tab.fr=ms[0].institution;
  const m=ms.find(x=>x.institution===G.tab.fr), F=G.fx;
  if(!F.ins||F.ins.institution.id!==m.institution){ if(!F.insLd){ F.insLd=1; api(`/gov/institutions/${m.institution}/inside?${cidQ()}`).then(r=>{ F.ins=r; }).catch(e=>toast(errOf(e),'bad')).finally(()=>{ F.insLd=0; render(); }); } return hero('Frakciókezelés','Betöltés…')+loading(); }
  const d=F.ins, lead=d.me.isLeader, t=G.tab.frt, P=d.me.permissions;
  const extra=[]; if(P.includes('docs.review')) extra.push(['ker','Kérelmek','list']); if(P.includes('complaints.handle')) extra.push(['pan','Panaszok','msg']); if(P.includes('prison.guard')) extra.push(['bv','Fogvatartottak','lock']);
  if(P.includes('transport.exam')||P.includes('transport.registry')) extra.push(['koz','Közlekedési hatóság','car']); if(P.includes('police.warrant.approve')) extra.push(['ep','Elfogatóparancs-kérelmek','file']);
  let body='';
  if(t==='tagok') body = `${lead?`<div style="margin-bottom:10px"><button class="btn gold" data-a="gHire">${I('plus')}Felvétel</button></div>`:''}<div class="panel">${tbl3(['Jelvény','Név','Beosztás','Belépett','Szolgálat',''],d.members.map(x=>`<tr><td>${esc(x.badge_no||'')}</td><td><b>${esc(x.name)}</b> <small>${x.character}</small> ${x.is_leader?I('crown'):''}</td><td>${esc(x.rank)}</td><td>${fd(x.joined_at)}</td><td>${x.on_duty?tg(['Szolgálatban','g']):''}</td><td class="nw">${lead&&!x.is_leader?`<button class="btn sm" data-a="gRank" data-id="${x.id}">Beosztás</button> <button class="btn sm red" data-a="gFire" data-id="${x.id}">Elbocsátás</button>`:''}</td></tr>`))}</div>`;
  if(t==='rang') body = `<div class="panel">${tbl3(['Szint','Beosztás','>Órabér','IC jogosultságok'],d.ranks.map(r=>`<tr><td>${r.level}</td><td>${esc(r.name)}</td><td class="r">${money(N(r.salary_hourly))}</td><td><small>${r.permissions.map(esc).join(', ')}</small></td></tr>`))}<div class="hint" style="margin:10px 16px">A rendfokozatokat, fizetéseket és jogosultságokat a tulajdonos kezeli (Owner Control Center → Állam).</div></div>`;
  if(t==='eszk') body = `${lead?`<div style="margin-bottom:10px;display:flex;gap:8px"><button class="btn gold" data-a="gAsset">${I('plus')}Eszköz nyilvántartásba vétele</button><button class="btn" data-a="gProcure">${I('cart')}Beszerzés vállalkozástól</button></div>`:''}
    <div class="grid g2"><div class="panel"><div class="ph">${I('wrench','gi')} Felszerelés</div>${tbl3(['Azonosító','Típus','Megnevezés','Kiadva',''],d.assets.map(a=>`<tr><td>${a.public_id}</td><td>${esc(a.kind)}</td><td>${esc(a.name)}</td><td>${esc(a.assigned_name||'raktárban')}</td><td>${lead?`<button class="btn sm" data-a="gAssign2" data-id="${a.public_id}">Kiadás</button>`:''}</td></tr>`),'Nincs.')}</div>
    <div class="panel"><div class="ph">${I('car','gi')} Szolgálati járművek és egységek</div>${tbl3(['Rendszám','Típus','Állapot'],d.vehicles.map(v=>`<tr><td>${esc(v.plate)}</td><td>${esc(v.model)}</td><td>${gst(v.registration_status)}</td></tr>`),'Nincs.')}${tbl3(['Egység','Típus','Állapot'],d.units.map(u=>`<tr><td>${esc(u.callsign)}</td><td>${esc(u.kind)}</td><td>${gst(u.status)}</td></tr>`),'Nincs egység.')}</div></div>
    <div class="panel mt"><div class="ph">${I('box','gi')} Intézményi készlet</div>${tbl3(['Tétel','>Mennyiség'],d.stock.map(s=>`<tr><td>${esc(s.name)}</td><td class="r">${s.quantity}</td></tr>`),'Üres.')}</div>`;
  if(t==='ker'){ if(!F.q){ api(`/gov/citizen/applications/queue?${cidQ()}`).then(r=>{ F.q=r.items; render(); }).catch(e=>{ F.q=[]; toast(errOf(e),'bad'); }); body=loading(); }
    else body = `<div class="panel">${tbl3(['Kérelem','Ügyfél','Okmány','Benyújtva',''],F.q.map(a=>`<tr><td>${a.public_id}</td><td>${esc(a.applicant_name)} <small>${a.applicant}</small></td><td>${esc(a.type_name)}${a.plate?' – '+esc(a.plate):''}</td><td>${dt(a.created_at)}</td><td class="nw"><button class="btn sm gold" data-a="gDecide" data-id="${a.public_id}" data-k="1">Jóváhagyás</button> <button class="btn sm red" data-a="gDecide" data-id="${a.public_id}" data-k="0">Elutasítás</button></td></tr>`),'Nincs elbírálandó kérelem.')}<div class="hint" style="margin:10px 16px">Saját kérelmet nem bírálhatsz el. Jóváhagyáskor a rendszer újra ellenőrzi az előfeltételeket.</div></div>`; }
  if(t==='pan'){ if(!F.cq){ api(`/gov/citizen/complaints/queue?${cidQ()}`).then(r=>{ F.cq=r.items; render(); }).catch(e=>{ F.cq=[]; toast(errOf(e),'bad'); }); body=loading(); }
    else body = `<div class="panel">${tbl3(['Azonosító','Típus','Állampolgár','Szöveg','Cél',''],F.cq.map(p=>`<tr><td>${p.public_id}</td><td>${p.kind==='APPEAL'?'Fellebbezés':'Panasz'}</td><td>${esc(p.citizen_name)}</td><td><small>${esc(p.text)}</small></td><td>${esc(p.target_id||'')}</td><td class="nw"><button class="btn sm gold" data-a="gCmpD" data-id="${p.public_id}" data-k="1">Helyt adok</button> <button class="btn sm" data-a="gCmpD" data-id="${p.public_id}" data-k="0">Elutasítom</button></td></tr>`),'Nincs nyitott panasz.')}</div>`; }
  if(t==='bv'){ if(!F.bv){ api(`/gov/prison/inmates?${cidQ()}`).then(r=>{ F.bv=r; render(); }).catch(e=>{ F.bv={inmates:[],visitRequests:[]}; toast(errOf(e),'bad'); }); body=loading(); }
    else body = `<div class="panel">${tbl3(['Fogvatartott','Név','Büntetés','Letöltve','Jóváírva','Mód','Állapot',''],F.bv.inmates.map(i=>`<tr><td>${i.public_id}</td><td>${esc(i.name)} ${i.online?tg(['online','g']):''}</td><td>${i.sentence_minutes} p</td><td>${i.served_minutes} p</td><td>${i.work_credit_minutes} p</td><td>${i.time_mode==='ONLINE'?'csak online':'valós idő'}</td><td>${gst(i.status)}</td><td class="nw">${i.status==='IN_CUSTODY'?`<button class="btn sm" data-a="gWork" data-id="${i.public_id}">Munka</button>${P.includes('prison.manage')?` <button class="btn sm" data-a="gParole" data-id="${i.public_id}">Feltételes</button>`:''}`:''}</td></tr>`),'Nincs fogvatartott.')}</div>
      <div class="panel mt"><div class="ph">${I('users','gi')} Látogatási kérelmek</div>${tbl3(['Azonosító','Fogvatartott','Látogató','Típus','Időpont',''],F.bv.visitRequests.map(v=>`<tr><td>${v.public_id}</td><td>${v.inmate}</td><td>${esc(v.visitor_name)}</td><td>${v.kind==='LAWYER'?'Ügyvédi':'Családi'}</td><td>${dt(v.scheduled_at)}</td><td class="nw"><button class="btn sm gold" data-a="gVisitD" data-id="${v.public_id}" data-k="1">Engedélyez</button> <button class="btn sm" data-a="gVisitD" data-id="${v.public_id}" data-k="0">Elutasít</button></td></tr>`),'Nincs függő kérelem.')}</div>`; }
  if(t==='koz') body = `<div class="panel"><div class="pb" style="padding-top:14px;display:flex;gap:8px;flex-wrap:wrap">${P.includes('transport.exam')?`<button class="btn gold" data-a="gDrive">${I('car')}Forgalmi vizsga eredménye</button>`:''}${P.includes('transport.registry')?`<button class="btn" data-a="gRegLook">${I('search')}Nyilvántartás lekérdezése</button><button class="btn red" data-a="gRevoke">${I('x')}Vezetői engedély bevonása</button>`:''}</div></div>`;
  if(t==='ep'){ if(!F.ep){ api(`/gov/police/warrants/pending?${cidQ()}`).then(r=>{ F.ep=r.items; render(); }).catch(e=>{ F.ep=[]; toast(errOf(e),'bad'); }); body=loading(); }
    else body = `<div class="panel">${tbl3(['Azonosító','Személy','Típus','Indoklás','Kérte',''],F.ep.map(w=>`<tr><td>${w.public_id}</td><td>${esc(w.subject_name)}</td><td>${w.kind==='ARREST'?'Elfogatás':'Házkutatás'}</td><td><small>${esc(w.reason)}</small></td><td>${esc(w.requested_by)}</td><td class="nw"><button class="btn sm gold" data-a="gWarD" data-id="${w.public_id}" data-k="1">Kibocsátás</button> <button class="btn sm" data-a="gWarD" data-id="${w.public_id}" data-k="0">Elutasítás</button></td></tr>`),'Nincs függő kérelem.')}</div>`; }
  return hero('Frakciókezelés',`${esc(d.institution.name)} · ${esc(d.me.rank)}${lead?' · vezetői jogkör':''}`)
    + (ms.length>1?`<div class="tabs">${ms.map(x=>`<button class="${x.institution===G.tab.fr?'on':''}" data-a="gFr" data-k="${x.institution}">${esc(x.name)}</button>`).join('')}</div>`:'')
    + (lead&&d.account?`<div class="grid g3" style="margin-bottom:12px">${stat('bank','Intézményi számla',money(N(d.account.balance)),d.account.number)+stat('flag','Havi költségvetés',money(N(d.institution.monthlyBudget)),'tulajdonosi döntés')+stat('users','Állomány',d.members.length,'')}</div>`:'')
    + gTabs('frt',[['tagok','Állomány','users'],['rang','Beosztások','star'],['eszk','Eszközök & járművek','wrench'],...extra]) + body;
};
const frRe = () => { const F=G.fx; F.ins=null; F.q=null; F.cq=null; F.bv=null; F.ep=null; render(); };
A.gFr = el => { G.tab.fr=el.dataset.k; G.tab.frt='tagok'; frRe(); };
const rankOpts = () => G.fx.ins.ranks.map(r=>[r.id,`${r.level}. ${r.name}`]);
A.gHire = () => form3('Felvétel az állományba', charIn('t','Karakter')+fS('r','Beosztás',rankOpts(),'')+fI('b','Jelvényszám (opcionális)',''), 'Felvétel', async f=>{ const r=await P3(`/gov/institutions/${G.tab.fr}/members`,{characterId:cid3(),target:f.t,rankId:f.r,badge:f.b||undefined}); frRe(); return `Felvéve – jelvény: ${r.badge}, szerződés: ${r.contract}`; },'plus');
A.gRank = el => form3('Beosztás módosítása', fS('r','Új beosztás',rankOpts(),'')+reason3, 'Mentés', async f=>{ await P3(`/gov/institutions/${G.tab.fr}/members/${el.dataset.id}/rank`,{characterId:cid3(),rankId:f.r,reason:f.reason}); frRe(); return 'Mentve.'; },'star');
A.gFire = el => form3('Elbocsátás', reason3, 'Elbocsátás', async f=>{ await P3(`/gov/institutions/${G.tab.fr}/members/${el.dataset.id}/remove`,{characterId:cid3(),reason:f.reason}); frRe(); return 'Elbocsátva (naplózva).'; },'x');
A.gAsset = () => form3('Eszköz nyilvántartásba vétele', fS('k','Típus',[['WEAPON','Szolgálati fegyver'],['RADIO','Rádió'],['ARMOR','Védőfelszerelés'],['MEDKIT','Orvosi táska'],['TOOL','Eszköz'],['OTHER','Egyéb']],'RADIO')+fI('n','Megnevezés','')+fI('s','Sorozatszám (opcionális)',''), 'Rögzítés', async f=>{ await P3(`/gov/institutions/${G.tab.fr}/assets`,{characterId:cid3(),kind:f.k,name:f.n,serial:f.s||undefined}); frRe(); return 'Rögzítve.'; },'wrench');
A.gAssign2 = el => form3('Eszköz kiadása', fI('t','Kinek (NB-…, üres = vissza raktárba)',''), 'Mentés', async f=>{ await P3(`/gov/institutions/assets/${el.dataset.id}/assign`,{characterId:cid3(),to:f.t||null}); frRe(); return 'Mentve.'; },'wrench');
A.gProcure = () => form3('Beszerzés vállalkozástól', fI('b','Vállalkozás (CEG-…)','')+fI('s','Telephely azonosítója','')+fI('i','Termékkód','')+fI('q','Mennyiség','1','inputmode="numeric"')+fI('p','Egységár (NFt)','','inputmode="numeric"')+'<div class="hint">Az intézmény számlájáról fizet; a készlet a vállalkozás telephelyéről valódi raktármozgással kerül át.</div>', 'Beszerzés',
  async f=>{ const r=await P3(`/gov/institutions/${G.tab.fr}/procure`,{characterId:cid3(),businessId:f.b,siteId:f.s,itemCode:f.i,quantity:parseAmt(f.q),unitPrice:String(parseAmt(f.p)),idempotencyKey:newKey()}); frRe(); return `Beszerezve: ${money(N(r.total))}`; },'cart');
A.gDecide = el => { const ok=el.dataset.k==='1'; form3(ok?'Kérelem jóváhagyása':'Kérelem elutasítása', fI('n','Megjegyzés',''), ok?'Jóváhagyás':'Elutasítás', async f=>{ const r=await P3(`/gov/citizen/applications/${el.dataset.id}/decide`,{characterId:cid3(),approve:ok,note:f.n||undefined}); G.fx.q=null; render(); return r.document?`Okmány kiállítva: ${r.document}`:'Elutasítva.'; },'list'); };
A.gCmpD = el => form3('Panasz elbírálása', fI('r','Válasz',''), 'Mentés', async f=>{ await P3(`/gov/citizen/complaints/${el.dataset.id}/decide`,{characterId:cid3(),accept:el.dataset.k==='1',response:f.r}); G.fx.cq=null; render(); return 'Elbírálva.'; },'msg');
A.gWork = el => form3('Börtönmunka jóváírása', fI('t','Feladat','')+fI('m','Perc','60','inputmode="numeric"'), 'Jóváírás', async f=>{ const r=await P3(`/gov/prison/inmates/${el.dataset.id}/work`,{characterId:cid3(),task:f.t,minutes:parseAmt(f.m)}); G.fx.bv=null; render(); return `Jóváírva: ${r.credit} perc${r.released?' – a fogvatartott szabadult':''}`; },'wrench');
A.gParole = el => form3('Feltételes szabadlábra helyezés', fI('n','Indoklás',''), 'Döntés', async f=>{ await P3(`/gov/prison/inmates/${el.dataset.id}/parole`,{characterId:cid3(),note:f.n}); G.fx.bv=null; render(); return 'Feltételesen szabadlábra helyezve.'; },'unlock');
A.gVisitD = el => P3(`/gov/prison/visits/${el.dataset.id}/decide`,{characterId:cid3(),approve:el.dataset.k==='1'}).then(()=>{ G.fx.bv=null; render(); }).catch(e=>toast(errOf(e),'bad'));
A.gWarD = el => P3(`/gov/police/warrants/${el.dataset.id}/decide`,{characterId:cid3(),approve:el.dataset.k==='1'}).then(()=>{ toast('Döntés rögzítve.'); G.fx.ep=null; render(); }).catch(e=>toast(errOf(e),'bad'));
A.gDrive = () => form3('Forgalmi vizsga eredménye', charIn('c','Vizsgázó')+fS('k','Kategória',[['B','B'],['A','A'],['C','C']],'B')+fS('p','Eredmény',[['1','Sikeres'],['0','Sikertelen']],'1')+fI('n','Megjegyzés',''), 'Rögzítés', async f=>{ await P3('/gov/transport/driving-tests',{characterId:cid3(),candidate:f.c,category:f.k,passed:f.p==='1',notes:f.n||undefined}); return 'Rögzítve.'; },'car');
A.gRegLook = () => form3('Gépjármű-nyilvántartás', fI('p','Rendszám',''), 'Lekérdezés', async f=>{ const r=await api(`/gov/transport/registry/${encodeURIComponent(f.p)}?${cidQ()}`); setTimeout(()=>modal(r.plate, gVehCard(r),[{t:'Bezárás',fn:()=>true}],{icon:'car',wide:true}),60); return ''; },'search');
A.gRevoke = () => form3('Vezetői engedély bevonása', charIn('t','Személy')+reason3, 'Bevonás', async f=>{ await P3('/gov/transport/licenses/revoke',{characterId:cid3(),target:f.t,reason:f.reason}); return 'Bevonva (naplózva).'; },'x');

/* ================= OWNER CONTROL CENTER – ÁLLAM ================= */
const ST4 = { sel:null };
async function allamLoad(d){ d.st_inst=(await api('/gov/institutions')).items; if(!ST4.sel) ST4.sel=d.st_inst[0]&&d.st_inst[0].public_id; d.st_one=ST4.sel?await api(`/owner/state/institutions/${ST4.sel}/members`):null;
  d.st_laws=(await api('/gov/justice/laws')).items; d.st_audit=can('state.audit')?(await api('/owner/state/audit?limit=60')):null; }
function allamBody(d){ if(!d.st_inst) return loading(); const o=d.st_one;
  return `<div class="hint" style="margin-bottom:10px">Minden érzékeny módosítás indoklást igényel és az audit-naplóba kerül. Az OOC adminisztráció nem jelenik meg az IC nyilvántartásokban.</div>
  <div class="tabs">${d.st_inst.map(i=>`<button class="${i.public_id===ST4.sel?'on':''}" data-a="stSel" data-k="${i.public_id}">${esc(i.short_name)}</button>`).join('')}</div>
  ${o?`<div class="grid g4">${stat('bank','Intézményi számla',money(N(o.account&&o.account.balance)),o.account&&o.account.number)+stat('flag','Havi költségvetés',money(N(o.institution.monthlyBudget)),'')+stat('users','Állomány',o.members.filter(m=>m.status==='ACTIVE').length,'')+stat('pin','Székhely',esc(o.institution.location||'—'),o.institution.status)}</div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><button class="btn gold" data-a="stBudget">${I('coins')}Költségvetés átutalása</button><button class="btn" data-a="stPayroll">${I('cash')}Közalkalmazotti bérfizetés</button><button class="btn" data-a="stEdit">${I('edit')}Intézmény adatai</button><button class="btn" data-a="stRank">${I('star')}Új beosztás</button><button class="btn" data-a="stMember">${I('plus')}Tag kinevezése</button><button class="btn" data-a="stVeh">${I('car')}Szolgálati jármű</button></div>
  <div class="grid g2"><div class="panel"><div class="ph">${I('users','gi')} Állomány</div>${tbl3(['Név','Beosztás','Jelvény','Állapot',''],o.members.map(m=>`<tr><td>${esc(m.name)} <small>${m.character}</small> ${m.is_leader?I('crown'):''}</td><td>${esc(m.rank)}</td><td>${esc(m.badge_no||'')}</td><td>${gst(m.status)}</td><td class="nw">${m.status==='ACTIVE'?`<button class="btn sm" data-a="stLeader" data-id="${m.id}" data-k="${m.is_leader?0:1}">${m.is_leader?'Vezetői jog el':'Vezető'}</button> <button class="btn sm red" data-a="stRemove" data-id="${m.id}">Eltávolítás</button>`:''}</td></tr>`),'Üres állomány.')}</div>
  <div class="panel"><div class="ph">${I('star','gi')} Beosztások, bérek, IC jogosultságok</div>${tbl3(['Szint','Kód','Név','>Órabér','Jogosultságok',''],o.ranks.map(r=>`<tr><td>${r.level}</td><td>${esc(r.code)}</td><td>${esc(r.name)}${r.active?'':' (inaktív)'}</td><td class="r">${money(N(r.salary_hourly))}</td><td><small>${(r.permissions||[]).map(esc).join(', ')}</small></td><td><button class="btn sm" data-a="stRank" data-id="${r.id}">Szerk.</button></td></tr>`))}</div></div>`:''}
  <div class="panel mt"><div class="ph">${I('hammer','gi')} Törvénykönyv (hatályos) <button class="btn sm gold" style="margin-left:auto" data-a="stLaw">${I('plus')}Új verzió / új tényállás</button></div>${tbl3(['Kód','Kat.','Tényállás','>Bírság','>Szabadságvesztés','Pont','Hatályos',''],d.st_laws.map(l=>`<tr><td>${l.code} v${l.version}</td><td>${esc(l.category)}</td><td>${esc(l.title)}</td><td class="r nw">${money(N(l.fine_min))}–${money(N(l.fine_max))}</td><td class="r">${l.jail_min_minutes}–${l.jail_max_minutes}</td><td>${l.license_points}</td><td>${fd(l.valid_from)}</td><td><button class="btn sm" data-a="stLaw" data-id="${l.code}">Módosítás</button></td></tr>`))}</div>
  ${d.st_audit?`<div class="panel mt"><div class="ph">${I('list','gi')} Állami audit-napló</div>${tbl3(['Időpont','Művelet','Cél','Részletek'],d.st_audit.items.map(a=>`<tr><td class="nw">${dt(a.created_at)}</td><td>${esc(a.action)}</td><td>${esc(a.target_id||'')}</td><td><small>${esc(JSON.stringify(a.data||{}).slice(0,160))}</small></td></tr>`))}</div>`:''}`;
}
const stDo = async (p,b,m) => { await api(p,{method:b.__m||'POST',body:(delete b.__m,b)}); ADM.data.st_inst=null; await admLoad(); return m; };
A.stSel = el => { ST4.sel=el.dataset.k; ADM.data.st_inst=null; render(); admLoad(); };
A.stBudget = () => form3('Költségvetés átutalása (Államkincstár → intézmény)', fI('a','Összeg (NFt)','','inputmode="numeric"')+reason3, 'Átutalás', async f=>stDo(`/owner/state/institutions/${ST4.sel}/budget`,{amount:String(parseAmt(f.a)),reason:f.reason,idempotencyKey:newKey()},'Átutalva (GOV_BUDGET).'),'coins');
A.stPayroll = () => form3('Közalkalmazotti bérfizetés', fI('k','Időszak-kulcs (idempotencia)',new Date().toISOString().slice(0,10)), 'Kifizetés', async f=>{ const r=await P3(`/owner/state/institutions/${ST4.sel}/payroll`,{idempotencyKey:'inst-pay-'+ST4.sel+'-'+f.k}); admLoad(); return r&&r.payroll?`Kifizetve: ${r.payroll}`:'Nincs elszámolandó (Game Bridge-ből jelentett) munkaidő.'; },'cash');
A.stEdit = () => { const i=ADM.data.st_one.institution; form3('Intézmény adatai', fI('n','Név',i.name)+fI('s','Rövid név',i.shortName)+fI('b','Havi költségvetés (NFt)',i.monthlyBudget,'inputmode="numeric"')+fI('l','Székhely (térkép-helyszín azonosító)',i.location||'')+fS('st','Állapot',[['ACTIVE','Aktív'],['SUSPENDED','Felfüggesztve']],i.status)+`<label class="fl">Működési szabályzat</label><textarea class="inp" name="r" rows="5">${esc(i.rules||'')}</textarea>`+reason3, 'Mentés',
  async f=>stDo(`/owner/state/institutions/${ST4.sel}`,{__m:'PATCH',name:f.n,shortName:f.s,monthlyBudget:String(parseAmt(f.b)),locationId:f.l||undefined,status:f.st,rules:f.r,reason:f.reason},'Mentve (naplózva).'),'edit',true); };
A.stRank = el => { const r=el.dataset.id?ADM.data.st_one.ranks.find(x=>String(x.id)===el.dataset.id):null;
  form3(r?'Beosztás módosítása':'Új beosztás', fI('c','Kód (NAGYBETŰ)',r?r.code:'')+fI('n','Név',r?r.name:'')+fI('l','Szint (1–100)',r?r.level:'1','inputmode="numeric"')+fI('s','Órabér (NFt)',r?r.salary_hourly:'0','inputmode="numeric"')+fI('p','IC jogosultságok (vesszővel)',r?(r.permissions||[]).join(', '):'')+(r?`<label class="chk"><input type="checkbox" name="a" ${r.active?'checked':''}>Aktív</label>`:'')+reason3, 'Mentés',
    async f=>stDo(`/owner/state/institutions/${ST4.sel}/ranks`,{rankId:r?String(r.id):undefined,code:f.c.trim().toUpperCase(),name:f.n,level:parseAmt(f.l),salaryHourly:String(parseAmt(f.s)),permissions:f.p.split(',').map(x=>x.trim()).filter(Boolean),active:r?!!f.a:undefined,reason:f.reason},'Mentve.'),'star',true); };
A.stMember = () => form3('Tag kinevezése', charIn('t','Karakter')+fS('r','Beosztás',ADM.data.st_one.ranks.filter(r=>r.active).map(r=>[String(r.id),`${r.level}. ${r.name}`]),'')+`<label class="chk"><input type="checkbox" name="l">Intézményvezető (frakcióvezető)</label>`+fI('b','Jelvény (opcionális)','')+reason3, 'Kinevezés',
  async f=>stDo(`/owner/state/institutions/${ST4.sel}/members`,{target:f.t,rankId:f.r,leader:!!f.l,badge:f.b||undefined,reason:f.reason},'Kinevezve.'),'plus');
A.stLeader = el => form3(el.dataset.k==='1'?'Vezetői jog megadása':'Vezetői jog visszavonása', reason3, 'Mentés', async f=>stDo(`/owner/state/institutions/${ST4.sel}/members/${el.dataset.id}/leader`,{leader:el.dataset.k==='1',reason:f.reason},'Mentve.'),'crown');
A.stRemove = el => form3('Eltávolítás az állományból', reason3, 'Eltávolítás', async f=>stDo(`/owner/state/institutions/${ST4.sel}/members/${el.dataset.id}/remove`,{reason:f.reason},'Eltávolítva.'),'x');
A.stVeh = () => form3('Szolgálati jármű beszerzése (az intézmény számlájáról)', fI('m','Modellkód','PANNON_SEDAN')+reason3, 'Beszerzés', async f=>stDo(`/owner/state/institutions/${ST4.sel}/vehicles`,{modelCode:f.m.trim().toUpperCase(),reason:f.reason,idempotencyKey:newKey()},'Beszerezve – a meglévő járműnyilvántartásba került.'),'car');
A.stLaw = el => { const l=el.dataset.id?ADM.data.st_laws.find(x=>x.code===el.dataset.id):null;
  form3(l?`Új verzió – ${l.code}`:'Új tényállás', fI('c','Kód',l?l.code:'','placeholder="pl. NBTK-9"')+fS('k','Kategória',[['TRAFFIC','KRESZ'],['MISDEMEANOR','Szabálysértés'],['CRIMINAL','Büntető'],['CIVIL','Polgári']],l?l.category:'MISDEMEANOR')+fI('t','Megnevezés',l?l.title:'')+`<label class="fl">Leírás</label><textarea class="inp" name="d" rows="2">${esc(l?l.description||'':'')}</textarea>`
    +fI('f1','Bírság min. (NFt)',l?l.fine_min:'0','inputmode="numeric"')+fI('f2','Bírság max. (NFt)',l?l.fine_max:'0','inputmode="numeric"')+fI('j1','Szabadságvesztés min. (perc)',l?l.jail_min_minutes:'0','inputmode="numeric"')+fI('j2','Szabadságvesztés max. (perc)',l?l.jail_max_minutes:'0','inputmode="numeric"')+fI('p','Büntetőpont',l?l.license_points:'0','inputmode="numeric"')
    +(l?`<label class="chk"><input type="checkbox" name="rep">Hatályon kívül helyezés (új verzió nélkül)</label>`:'')+reason3+'<div class="hint">A korábbi verzió megmarad; a már elkövetett cselekményekre a régi verzió vonatkozik.</div>', 'Kihirdetés',
    async f=>stDo('/owner/state/laws',{code:f.c.trim().toUpperCase(),category:f.k,title:f.t,description:f.d||undefined,fineMin:String(parseAmt(f.f1)),fineMax:String(parseAmt(f.f2)),jailMin:parseAmt(f.j1),jailMax:parseAmt(f.j2),licensePoints:parseAmt(f.p),repeal:!!f.rep||undefined,reason:f.reason},'Kihirdetve (verziózva, naplózva).'),'hammer',true); };

/* ================================================================
   CORE ENGINE 5.0 – NEMESIS CONNECT (élő API + WebSocket, Discord nélkül)
   Minden szöveg esc()-pel, szövegként jelenik meg (XSS ellen); a fájlok hitelesített letöltéssel (blob) töltődnek.
   ================================================================ */
const CX = { ws:null, wsState:'off', retry:0, boot:null, ch:null, msgs:{}, last:{}, more:{}, reply:null, edit:null, typing:{}, pending:{}, blobs:{}, mobile:'list', notif:null,
  tab:{ koz:'feed', tam:'mine', vr:null }, feed:null, friends:null, groups:null, events:null, tickets:null, ticket:null, queue:null, tstats:null, rooms:null, iv:null, ivBoard:null, search:null };
const CX_PAGES = new Set(['connect','hangszobak','kozosseg','tamogatas','interju']);
function cxNoChar(p){ return CX_PAGES.has(p); }
function cxNav(nav){ const out=nav.slice(); const i=out.findIndex(n=>n[0]==='fooldal');
  const add=[['connect','NEMESIS Connect','msg'],['hangszobak','Hangszobák','headset']]; if(cxCan('whitelist.interview')) add.push(['interju','Whitelist interjú','checkbox']);
  out.splice(i<0?0:i+1,0,...add); if(!LIVE.char) return out.filter(n=>cxNoChar(n[0])||n[0]==='admin'); return out; }
const cxCan = p => !!(CX.boot && CX.boot.perms && CX.boot.perms[p]);
const cxScopeTag = s => s==='IC' ? '<span class="cx-ic">IC</span>' : '<span class="cx-ooc">OOC</span>';
const cxDay = d => new Date(d).toLocaleDateString('hu-HU',{year:'numeric',month:'long',day:'numeric'});
const cxTime = d => new Date(d).toLocaleTimeString('hu-HU',{hour:'2-digit',minute:'2-digit'});
const cxInit = n => esc(String(n||'?').trim().split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase());
function cxAvatar(a, size=34){ const id=a&&a.avatar ? 'av'+uid() : null; if(id) cxBlob(a.avatar).then(u=>{ const e=document.getElementById(id); if(e&&u) e.style.backgroundImage=`url(${u})`; });
  return `<span class="cx-av" ${id?`id="${id}"`:''} style="width:${size}px;height:${size}px">${a&&a.avatar?'':cxInit(a&&a.name)}</span>`; }
/** hitelesített fájl → objektum-URL (a fájl-végpont Bearer tokent kér, ezért nem lehet közvetlen <img src>) */
async function cxBlob(url){ if(CX.blobs[url]) return CX.blobs[url];
  const r=await fetch(url,{credentials:'same-origin',headers:LIVE.token?{authorization:'Bearer '+LIVE.token}:{}}); if(!r.ok) return null;
  const u=URL.createObjectURL(await r.blob()); CX.blobs[url]=u; return u; }
function cxHydrate(root=document){ $$('[data-blob]',root).forEach(el=>{ const u=el.dataset.blob; el.removeAttribute('data-blob'); cxBlob(u).then(b=>{ if(!b) return; if(el.tagName==='A') el.href=b; else el.src=b; }); }); }

/* ---------- betöltés ---------- */
async function cxLoad(force){
  if(CX.boot && !force) return CX.boot;
  CX.boot = await api('/connect/bootstrap');
  CX.notif = CX.boot.notifications; cxBadges();
  return CX.boot;
}
function cxNeed(){ if(CX.boot) return true; if(!CX._ld){ CX._ld=1; cxLoad().catch(e=>toast(errOf(e),'bad')).finally(()=>{ CX._ld=0; render(); cxConnect(); }); } return false; }
function cxBadges(){
  if(!(LIVE.on&&LIVE.me)) return;
  const n=CX.notif?CX.notif.unread:0; const b=$('#bellBadge'); if(b){ b.textContent=n; b.style.display=n?'grid':'none'; }
  const dm=CX.boot?CX.boot.channels.filter(c=>c.ownerType==='DIRECT'&&c.unread).length:0; const mb=$('#mailBadge'); if(mb){ mb.textContent=dm; mb.style.display=dm?'grid':'none'; }
}

/* ---------- WebSocket: automatikus újracsatlakozás, visszajátszás (resume), duplikáció elleni védelem ---------- */
function cxConnect(){
  if(!(LIVE.on&&LIVE.me&&LIVE.token) || CX.ws) return;
  const ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/api/ws'); CX.ws=ws; CX.wsState='connecting';
  ws.onopen=()=>ws.send(JSON.stringify({t:'auth',token:LIVE.token}));
  ws.onmessage=ev=>{ let m; try{ m=JSON.parse(ev.data); }catch(e){ return; } cxOnWs(m); };
  ws.onclose=e=>{ CX.ws=null; CX.wsState='off'; cxDot();
    if(e.code===4401){ refreshToken().then(ok=>{ if(ok) setTimeout(cxConnect,500); }); return; }
    const d=Math.min(30000, 1000*Math.pow(2,CX.retry++)); setTimeout(cxConnect,d); };
  ws.onerror=()=>null;
}
function cxSend(m){ if(CX.ws&&CX.ws.readyState===1) CX.ws.send(JSON.stringify(m)); }
function cxDot(){ const d=$('#cxDot'); if(d){ d.className='cx-dot '+(CX.wsState==='ready'?'on':CX.wsState==='connecting'?'wait':'off'); d.title=CX.wsState==='ready'?'Valós idejű kapcsolat aktív':'Kapcsolódás…'; } }
function cxOnWs(m){
  if(m.t==='ready'){ CX.wsState='ready'; CX.retry=0; cxDot();
    const ids=(CX.boot?CX.boot.channels:[]).map(c=>c.id); if(ids.length) cxSend({t:'sub',channels:ids});
    const since={}; for(const [k,v] of Object.entries(CX.last)) since[k]=v; if(Object.keys(since).length) cxSend({t:'resume',since}); return; }
  if(m.t==='resume'){ for(const msg of m.messages) cxAdd(m.channelId,msg); if(cur()==='connect') cxRenderMsgs(); return; }
  if(m.t==='access.revoked'){ if(CX.boot){ CX.boot.channels=CX.boot.channels.filter(c=>c.id!==m.channelId); } if(CX.ch===m.channelId){ CX.ch=null; toast('Ehhez a csatornához már nincs hozzáférésed.','bad'); } if(cur()==='connect') render(); return; }
  if(m.t==='session.revoked'){ toast('A munkameneted megszűnt – jelentkezz be újra.','bad'); return; }
  if(m.t==='ack'){ delete CX.pending[m.clientMsgId]; return; }
  if(m.t==='nack'){ toast(m.message,'bad'); return; }
  if(m.t!=='event') return;
  switch(m.type){
    case 'message.new': { cxAdd(m.channelId,m.message);
      const c=CX.boot&&CX.boot.channels.find(x=>x.id===m.channelId);
      if(c && !(cur()==='connect'&&CX.ch===m.channelId&&!document.hidden) && !m.message.mine){ c.unread=(c.unread||0)+1; cxBadges(); }
      if(cur()==='connect'&&CX.ch===m.channelId){ cxRenderMsgs(); if(!document.hidden) cxRead(); } else if(cur()==='connect') cxRenderSide();
      break; }
    case 'message.edit': cxAdd(m.channelId,m.message,true); if(CX.ch===m.channelId) cxRenderMsgs(); break;
    case 'message.delete': { const a=CX.msgs[m.channelId]; const x=a&&a.find(y=>y.id===m.messageId); if(x){ x.deleted=true; x.content=''; x.attachments=[]; } if(CX.ch===m.channelId) cxRenderMsgs(); break; }
    case 'message.pin': { const a=CX.msgs[m.channelId]; const x=a&&a.find(y=>y.id===m.messageId); if(x) x.pinned=m.pinned; if(CX.ch===m.channelId) cxRenderMsgs(); break; }
    case 'reaction': { const a=CX.msgs[m.channelId]; const x=a&&a.find(y=>y.id===m.messageId); if(x){ let r=x.reactions.find(z=>z.emoji===m.emoji); if(!r){ r={emoji:m.emoji,count:0,mine:false}; x.reactions.push(r); } r.count=m.count; x.reactions=x.reactions.filter(z=>z.count>0); } if(CX.ch===m.channelId) cxRenderMsgs(); break; }
    case 'typing': if(CX.ch===m.channelId){ CX.typing[m.who.name]=Date.now(); cxTypingLine(); } break;
    case 'notification': if(CX.notif){ CX.notif.items.unshift({...m.notification,read:false}); CX.notif.unread++; } cxBadges();
      toast(m.notification.title+(m.notification.body?' – '+m.notification.body:''),'info'); cxBrowserNotify(m.notification);
      { const k=m.notification.kind||''; let hit=0;
        if(/^FRIEND_/.test(k)){ CX.friends=null; hit=cur()==='kozosseg'; }
        if(/^(TICKET|SUPPORT)/.test(k)){ CX.tickets=null; CX.queue=null; hit=cur()==='tamogatas'; }
        if(/^(INTERVIEW|WHITELIST)/.test(k)){ CX.ivBoard=null; hit=cur()==='interju'; }
        if(/^(GROUP|EVENT)/.test(k)){ CX.groups=null; CX.events=null; hit=cur()==='kozosseg'; }
        if(hit && !$('#ov.open')) render(); }
      break;
    case 'dm': if(!(cur()==='connect'&&CX.ch===m.channelId)) cxBrowserNotify({title:`Üzenet: ${m.from}`,body:m.preview,link:'#connect'}); break;
    case 'channel.new': cxLoad(true).then(()=>{ const ids=CX.boot.channels.map(c=>c.id); cxSend({t:'sub',channels:ids}); if(cur()==='connect') render(); }); break;
    case 'presence': if(CX.friends){ const f=CX.friends.friends.find(x=>x.id===m.userId); if(f){ f.status=m.status; if(cur()==='kozosseg') render(); } } break;
    case 'call.invite': cxIncoming(m); break;
    case 'call.declined': toast('A hívást elutasították.','bad'); break;
    case 'call.ended': if(CXV.callId===m.callId){ toast('A hívás véget ért.'); cxVoiceLeave(); } break;
  }
}
function cxAdd(ch, msg, replace){
  const a=CX.msgs[ch]||(CX.msgs[ch]=[]);
  const i=a.findIndex(x=>x.id===msg.id || (msg.clientMsgId&&x.clientMsgId===msg.clientMsgId));
  if(i>=0){ a[i]={...a[i],...msg,pendingLocal:false}; } else if(!replace){ a.push(msg); a.sort((x,y)=>Number(x.id)-Number(y.id)); }
  if(!CX.last[ch] || Number(msg.id)>Number(CX.last[ch])) CX.last[ch]=msg.id;
}
function cxBrowserNotify(n){
  try{ if(!document.hidden || !('Notification' in window) || Notification.permission!=='granted') return;
    const s=CX.boot&&CX.boot.me&&CX.boot.me.notify; if(s&&s.dm===false&&n.kind!=='MENTION') return;
    const no=new Notification(n.title,{body:n.body||'',icon:'/icons/icon-192.png',tag:n.link||'nemesis'}); no.onclick=()=>{ window.focus(); if(n.link) location.hash=n.link.replace(/^#/,''); };
  }catch(e){}
}

/* ================= NEMESIS CONNECT – üzenetek ================= */
PAGES_LIVE.connect = () => {
  if(!cxNeed()) return hero('NEMESIS Connect','Betöltés…')+loading();
  const qs=new URLSearchParams(location.hash.split('?')[1]||''); if(qs.get('c')&&qs.get('c')!==CX.ch){ CX.ch=qs.get('c'); CX.mobile='chat'; }
  if(!CX.ch){ const g=CX.boot.channels.find(c=>c.id==='CH-000002')||CX.boot.channels[0]; CX.ch=g&&g.id; }
  return `<div class="cx ${CX.mobile==='chat'?'cx-m-chat':'cx-m-list'}">
    <aside class="cx-side" id="cxSide">${cxSideHtml()}</aside>
    <section class="cx-main" id="cxMain">${cxMainHtml()}</section></div>`;
};
function cxSideHtml(){
  const b=CX.boot, cats=b.categories, chans=b.channels;
  const grp=c=>`<button class="cx-ch ${c.id===CX.ch?'on':''}" data-a="cxOpen" data-id="${c.id}"><span class="cx-hash">${c.kind==='ANNOUNCEMENT'?I('flag'):'#'}</span><span class="cx-nm">${esc(c.name)}</span>${c.mentions?`<span class="cx-men">@${c.mentions}</span>`:c.unread?`<span class="cx-un">${c.unread>99?'99+':c.unread}</span>`:''}</button>`;
  const dms=chans.filter(c=>c.ownerType==='DIRECT');
  return `<div class="cx-head"><b>NEMESIS Connect</b><span id="cxDot" class="cx-dot ${CX.wsState==='ready'?'on':'wait'}"></span>
      <button class="ib" data-a="cxSearch" title="Keresés">${I('search')}</button><button class="ib" data-a="cxNewDm" title="Új beszélgetés">${I('plus')}</button></div>
    ${cats.map(k=>{ const cs=chans.filter(c=>c.categoryId===k.id&&c.ownerType!=='DIRECT'); return cs.length?`<div class="cx-cat">${esc(k.name)} ${cxScopeTag(k.scope)}</div>${cs.map(grp).join('')}`:''; }).join('')}
    ${chans.filter(c=>!c.categoryId&&c.ownerType!=='DIRECT').map(grp).join('')}
    <div class="cx-cat">Privát beszélgetések</div>
    ${dms.map(c=>`<button class="cx-ch cx-dm ${c.id===CX.ch?'on':''}" data-a="cxOpen" data-id="${c.id}">${cxAvatar((c.peers||[])[0]||{name:c.name},24)}<span class="cx-nm">${esc((c.peers||[]).map(p=>p.name).join(', ')||c.name)}</span>${c.scope==='IC'?'<span class="cx-ic">IC</span>':''}${c.unread?`<span class="cx-un">${c.unread}</span>`:''}</button>`).join('')||'<div class="hint" style="margin:4px 12px">Még nincs privát beszélgetésed.</div>'}`;
}
function cxRenderSide(){ const s=$('#cxSide'); if(s){ s.innerHTML=cxSideHtml(); cxHydrate(s); } }
function cxMainHtml(){
  const c=CX.boot.channels.find(x=>x.id===CX.ch);
  if(!c) return '<div class="empty" style="padding:40px">Válassz csatornát.</div>';
  if(!CX.msgs[c.id] && !CX['ld'+c.id]){ CX['ld'+c.id]=1; api(`/connect/channels/${c.id}/messages?limit=60`).then(r=>{ CX.msgs[c.id]=[]; r.items.forEach(m=>cxAdd(c.id,m)); CX.more[c.id]=r.hasMore; cxRenderMsgs(); cxRead(); }).catch(e=>toast(errOf(e),'bad')).finally(()=>delete CX['ld'+c.id]); }
  const title=c.ownerType==='DIRECT'?(c.peers||[]).map(p=>p.name).join(', '):'#'+c.name;
  return `<div class="cx-top"><button class="ib cx-back" data-a="cxBack">${I('left')}</button><div style="min-width:0"><b>${esc(title)}</b> ${cxScopeTag(c.scope)}<div class="hint" style="margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.topic||(c.scope==='IC'?'Játékbeli (IC) beszélgetés – a karaktered nevében írsz.':'Közösségi (OOC) beszélgetés.'))}</div></div>
      <span style="margin-left:auto;display:flex;gap:6px">${c.ownerType==='DIRECT'&&c.scope==='OOC'&&(c.peers||[]).length?`<button class="ib" data-a="cxCall" data-k="0" title="Hanghívás">${I('phone')}</button><button class="ib" data-a="cxCall" data-k="1" title="Videóhívás">${I('eye')}</button>`:''}<button class="ib" data-a="cxPins" title="Rögzített üzenetek">${I('pin')}</button></span></div>
    <div class="cx-msgs" id="cxMsgs">${CX.msgs[c.id]?'':'<div class="empty">Betöltés…</div>'}</div>
    <div class="cx-typing" id="cxTyping"></div>
    ${c.canWrite?`<div class="cx-comp">${CX.reply?`<div class="cx-replychip">${I('right')} Válasz: ${esc((CX.reply.content||'').slice(0,80))}<button class="ib" data-a="cxReplyX">${I('x')}</button></div>`:''}${CX.edit?`<div class="cx-replychip">${I('edit')} Szerkesztés<button class="ib" data-a="cxEditX">${I('x')}</button></div>`:''}
      <div class="cx-row"><label class="ib" title="Fájl csatolása">${I('upload')}<input type="file" id="cxFile" style="display:none" multiple accept="image/*,video/mp4,video/webm,application/pdf,text/plain"></label>
      <textarea id="cxIn" rows="1" maxlength="4000" placeholder="${c.scope==='IC'?'IC üzenet a karaktered nevében…':'Üzenet…'} (Enter: küldés, Shift+Enter: új sor)">${CX.edit?esc(CX.edit.content):''}</textarea>
      <button class="btn gold" data-a="cxSendBtn">${I('send')}</button></div><div id="cxAtt" class="cx-att"></div></div>`
      :`<div class="cx-comp hint" style="text-align:center">${c.kind==='ANNOUNCEMENT'?'Közleménycsatorna – csak a vezetőség írhat.':'Ebbe a csatornába most nem írhatsz.'}</div>`}`;
}
function cxMsgHtml(m, prev){
  const safeText=esc(m.content); // XSS-védelem: az üzenet tartalma MINDIG szövegként (escape) jelenik meg, soha nem HTML-ként
  const grouped=prev && !prev.deleted && prev.author && m.author && prev.author.id===m.author.id && (new Date(m.createdAt)-new Date(prev.createdAt))<5*60000 && !m.replyTo;
  const day=!prev || cxDay(prev.createdAt)!==cxDay(m.createdAt);
  const rep=m.replyTo?((CX.msgs[CX.ch]||[]).find(x=>x.id===m.replyTo)):null;
  const atts=(m.attachments||[]).map(a=>a.kind==='IMAGE'?`<img class="cx-img" data-blob="${esc(a.url)}" alt="${esc(a.name)}">`:a.kind==='VIDEO'?`<video class="cx-img" controls preload="metadata" data-blob="${esc(a.url)}"></video>`:`<a class="cx-file" data-blob="${esc(a.url)}" download="${esc(a.name)}">${I('file')} ${esc(a.name)} <small>${Math.ceil(a.size/1024)} KB</small></a>`).join('');
  return `${day?`<div class="cx-daysep"><span>${cxDay(m.createdAt)}</span></div>`:''}
  <div class="cx-msg ${grouped&&!day?'grp':''} ${m.pendingLocal?'pend':''}" data-mid="${m.id}">
    ${grouped&&!day?`<span class="cx-tm">${cxTime(m.createdAt)}</span>`:`<span data-a="cxUser" data-id="${esc(m.author&&m.author.id)}" data-k="${esc(m.author&&m.author.kind)}">${cxAvatar(m.author)}</span>`}
    <div class="cx-body">${grouped&&!day?'':`<div class="cx-meta"><b data-a="cxUser" data-id="${esc(m.author&&m.author.id)}" data-k="${esc(m.author&&m.author.kind)}" ${m.author&&m.author.rank?`style="color:${esc(m.author.rank.color)}"`:''}>${esc(m.author&&m.author.name)}</b>${m.author&&m.author.kind==='CHARACTER'?`<small>${esc(m.author.id)}</small>`:''}<small>${cxTime(m.createdAt)}</small>${m.pinned?`<span class="tag y" style="height:18px">${I('pin')}rögzítve</span>`:''}</div>`}
      ${rep?`<div class="cx-quote">${I('right')} <b>${esc(rep.author&&rep.author.name)}</b> ${esc((rep.content||'').slice(0,120))}</div>`:''}
      ${m.deleted?'<div class="cx-del">Az üzenet törölve.</div>':`<div class="cx-text">${safeText}${m.editedAt?' <small class="cx-ed">(szerkesztve)</small>':''}</div>${atts}`}
      ${(m.reactions||[]).length?`<div class="cx-reacts">${m.reactions.map(r=>`<button class="cx-react ${r.mine?'on':''}" data-a="cxReact" data-id="${m.id}" data-k="${esc(r.emoji)}">${esc(r.emoji)} ${r.count}</button>`).join('')}</div>`:''}
    </div>
    ${m.deleted||m.pendingLocal?'':`<div class="cx-tools"><button data-a="cxReact" data-id="${m.id}" data-k="👍">👍</button><button data-a="cxReact" data-id="${m.id}" data-k="❤️">❤️</button><button data-a="cxReact" data-id="${m.id}" data-k="😂">😂</button><button data-a="cxReplyTo" data-id="${m.id}" title="Válasz">${I('right')}</button><button data-a="cxMore" data-id="${m.id}" title="Továbbiak">⋯</button></div>`}
  </div>`;
}
function cxRenderMsgs(){
  const box=$('#cxMsgs'); if(!box) return; const a=CX.msgs[CX.ch]; if(!a) return;
  const atBottom=box.scrollHeight-box.scrollTop-box.clientHeight<80;
  box.innerHTML=(CX.more[CX.ch]?`<div style="text-align:center;margin:8px"><button class="btn sm" data-a="cxOlder">${I('refresh')}Korábbi üzenetek</button></div>`:'')+(a.length?a.map((m,i)=>cxMsgHtml(m,a[i-1])).join(''):'<div class="empty" style="padding:30px">Még nincs üzenet. Írd az elsőt!</div>');
  cxHydrate(box); if(atBottom||!CX._scrolled){ box.scrollTop=box.scrollHeight; CX._scrolled=1; }
}
function cxTypingLine(){ const el=$('#cxTyping'); if(!el) return; const now=Date.now(); const who=Object.entries(CX.typing).filter(([,t])=>now-t<4000).map(([n])=>n);
  el.textContent=who.length?`${who.slice(0,3).join(', ')} éppen ír…`:''; if(who.length) setTimeout(cxTypingLine,1500); }
function cxRead(){ const a=CX.msgs[CX.ch]; if(!a||!a.length) return; const last=a[a.length-1].id; const c=CX.boot.channels.find(x=>x.id===CX.ch); if(c){ c.unread=0; c.mentions=0; } cxBadges(); cxRenderSide();
  api(`/connect/channels/${CX.ch}/read`,{method:'POST',body:{lastId:String(last)}}).catch(()=>null); }
AFTER.connect_live = () => {
  if(!CX.boot) return; cxRenderMsgs(); cxHydrate($('#cxSide')||document);
  const inp=$('#cxIn'); if(!inp) return;
  const grow=()=>{ inp.style.height='auto'; inp.style.height=Math.min(160,inp.scrollHeight)+'px'; };
  inp.addEventListener('input',()=>{ grow(); if(!CX._ty||Date.now()-CX._ty>2500){ CX._ty=Date.now(); cxSend({t:'typing',channel:CX.ch}); } });
  inp.addEventListener('keydown',e=>{ if(e.key==='Enter'&&!e.shiftKey){ e.preventDefault(); e.stopPropagation(); A.cxSendBtn(); } });
  const f=$('#cxFile'); if(f) f.addEventListener('change',()=>cxUpload([...f.files]));
  if(innerWidth>900) inp.focus();
};
CX.att=[];
async function cxUpload(files){
  for(const file of files.slice(0,10)){
    const fd=new FormData(); fd.append('purpose','CHAT'); fd.append('file',file);
    const r=await fetch('/api/connect/files',{method:'POST',credentials:'same-origin',headers:LIVE.token?{authorization:'Bearer '+LIVE.token}:{},body:fd});
    const j=await r.json().catch(()=>({})); if(!r.ok){ toast(j.message||'A feltöltés nem sikerült.','bad'); continue; }
    CX.att.push(j);
  }
  const box=$('#cxAtt'); if(box) box.innerHTML=CX.att.map((a,i)=>`<span class="tag">${I(a.kind==='IMAGE'?'eye':'file')}${esc(a.name)}<button class="ib" data-a="cxAttX" data-id="${i}" style="width:20px;height:20px">${I('x')}</button></span>`).join('');
}
A.cxAttX = el => { CX.att.splice(+el.dataset.id,1); cxUpload([]); };
A.cxOpen = el => { CX.ch=el.dataset.id; CX.reply=null; CX.edit=null; CX.att=[]; CX._scrolled=0; CX.mobile='chat'; if(cur()!=='connect') location.hash='#connect'; else render(); };
A.cxBack = () => { CX.mobile='list'; render(); };
// érintőképernyőn az üzenet-eszköztár csak a megérintett üzenetnél jelenik meg
document.addEventListener('click', e => { if(!matchMedia('(hover:none)').matches) return; const m=e.target.closest('#cxMsgs .cx-msg'); if(!m || e.target.closest('button,a,img,video,input,textarea')) return;
  const on=!m.classList.contains('sel'); $$('#cxMsgs .cx-msg.sel').forEach(x=>x.classList.remove('sel')); if(on) m.classList.add('sel'); });
A.cxOlder = () => { const a=CX.msgs[CX.ch]; if(!a||!a.length) return; api(`/connect/channels/${CX.ch}/messages?before=${a[0].id}&limit=60`).then(r=>{ r.items.forEach(m=>cxAdd(CX.ch,m)); CX.more[CX.ch]=r.hasMore; const box=$('#cxMsgs'); const h=box.scrollHeight; cxRenderMsgs(); box.scrollTop=box.scrollHeight-h; }); };
A.cxSendBtn = () => {
  const inp=$('#cxIn'); if(!inp) return; const text=inp.value.trim(); if(!text&&!CX.att.length) return;
  if(CX.edit){ const id=CX.edit.id; api(`/connect/messages/${id}`,{method:'PATCH',body:{content:text}}).then(r=>{ cxAdd(CX.ch,r.message,true); CX.edit=null; render(); }).catch(e=>toast(errOf(e),'bad')); return; }
  const clientMsgId='w'+newKey().replace(/[^A-Za-z0-9_-]/g,'').slice(0,40);
  const me=CX.boot.me; const c=CX.boot.channels.find(x=>x.id===CX.ch);
  const local={id:String(Number(CX.last[CX.ch]||0)+0.5),clientMsgId,author:c.scope==='IC'?{kind:'CHARACTER',id:LIVE.char&&LIVE.char.id,name:LIVE.char&&LIVE.char.name}:{kind:'USER',id:me.id,name:me.displayName||me.username,avatar:me.avatar},content:text,attachments:CX.att,reactions:[],createdAt:new Date().toISOString(),replyTo:CX.reply&&CX.reply.id,pendingLocal:true,mine:true};
  (CX.msgs[CX.ch]=CX.msgs[CX.ch]||[]).push(local); CX.pending[clientMsgId]=1;
  const body={clientMsgId,content:text,replyTo:CX.reply?CX.reply.id:undefined,attachments:CX.att.map(a=>a.id)};
  inp.value=''; CX.reply=null; const att=CX.att; CX.att=[]; cxRenderMsgs(); const ab=$('#cxAtt'); if(ab) ab.innerHTML='';
  // REST + idempotens clientMsgId: hálózati hibánál ugyanazzal az azonosítóval újrapróbáljuk (nincs duplikáció)
  const attempt=(n)=>api(`/connect/channels/${CX.ch}/messages`,{method:'POST',body}).then(r=>{ const a=CX.msgs[CX.ch]; const i=a.findIndex(x=>x.clientMsgId===clientMsgId); if(i>=0) a.splice(i,1); cxAdd(CX.ch,r.message); cxRenderMsgs(); })
    .catch(e=>{ if(!e.status&&n<3) return setTimeout(()=>attempt(n+1),1000*(n+1)); const a=CX.msgs[CX.ch]; const i=a.findIndex(x=>x.clientMsgId===clientMsgId); if(i>=0) a.splice(i,1); cxRenderMsgs(); toast(errOf(e),'bad'); inp.value=text; CX.att=att; });
  attempt(0);
};
A.cxReplyTo = el => { CX.reply=(CX.msgs[CX.ch]||[]).find(x=>x.id===el.dataset.id); CX.edit=null; render(); };
A.cxReplyX = () => { CX.reply=null; render(); };
A.cxEditX = () => { CX.edit=null; render(); };
A.cxReact = el => { const m=(CX.msgs[CX.ch]||[]).find(x=>x.id===el.dataset.id); const r=m&&m.reactions.find(z=>z.emoji===el.dataset.k);
  api(`/connect/messages/${el.dataset.id}/reactions`,{method:'POST',body:{emoji:el.dataset.k,on:!(r&&r.mine)}}).then(()=>{ if(m){ let x=m.reactions.find(z=>z.emoji===el.dataset.k); if(!x){ x={emoji:el.dataset.k,count:0}; m.reactions.push(x); } x.mine=!(r&&r.mine); } }).catch(e=>toast(errOf(e),'bad')); };
A.cxMore = el => { const m=(CX.msgs[CX.ch]||[]).find(x=>x.id===el.dataset.id); if(!m) return; const c=CX.boot.channels.find(x=>x.id===CX.ch);
  const btn=(a,ic,t,cls='')=>`<button class="btn blk ${cls}" style="margin-bottom:6px;justify-content:flex-start" data-a="${a}" data-id="${m.id}">${I(ic)}${t}</button>`;
  modal('Üzenet', `<div class="cx-text" style="margin-bottom:10px;max-height:120px;overflow:auto">${esc(m.content)}</div>`+
    (m.mine?btn('cxEdit','edit','Szerkesztés'):'')+(c.canManage||c.ownerType==='DIRECT'?btn('cxPin','pin',m.pinned?'Rögzítés feloldása':'Rögzítés'):'')+
    btn('cxCopy','file','Szöveg másolása')+(m.mine?btn('cxDel','trash','Törlés','red'):'')+(!m.mine&&(c.canManage||cxCan('connect.moderate'))&&c.ownerType!=='DIRECT'?btn('cxModDel','trash','Törlés (moderátor, indoklással)','red'):'')+(!m.mine?btn('cxReport','flag','Jelentés a moderátoroknak'):''),
    [{t:'Bezárás',fn:()=>true}],{icon:'msg'}); };
A.cxEdit = el => { closeModal(); CX.edit=(CX.msgs[CX.ch]||[]).find(x=>x.id===el.dataset.id); render(); };
A.cxCopy = el => { const m=(CX.msgs[CX.ch]||[]).find(x=>x.id===el.dataset.id); try{ navigator.clipboard.writeText(m.content); toast('Másolva.'); }catch(e){} closeModal(); };
A.cxPin = el => { const m=(CX.msgs[CX.ch]||[]).find(x=>x.id===el.dataset.id); closeModal(); api(`/connect/messages/${el.dataset.id}/pin`,{method:'POST',body:{on:!m.pinned}}).catch(e=>toast(errOf(e),'bad')); };
A.cxDel = el => { closeModal(); confirmBox('Üzenet törlése','Biztosan törlöd? A tartalom véglegesen törlődik.',()=>api(`/connect/messages/${el.dataset.id}/delete`,{method:'POST',body:{}}).catch(e=>toast(errOf(e),'bad')),'red','Törlés'); };
A.cxModDel = el => form3('Moderátori törlés', fI('r','Indoklás (naplózva)',''), 'Törlés', async f=>{ await api(`/connect/messages/${el.dataset.id}/delete`,{method:'POST',body:{reason:f.r}}); return 'Törölve és naplózva.'; },'trash');
A.cxReport = el => form3('Jelentés', fS('c','Kategória',[['SPAM','Spam / reklám'],['HARASSMENT','Zaklatás'],['HATE','Gyűlöletkeltés'],['CHEATING','Csalás'],['ILLEGAL','Jogellenes tartalom'],['OTHER','Egyéb']],'OTHER')+`<label class="fl">Mi a probléma?</label><textarea class="inp" name="r" rows="3"></textarea>`, 'Jelentés', async f=>{ const r=await api('/connect/reports',{method:'POST',body:{messageId:el.dataset.id,category:f.c,reason:f.r}}); return `Jelentés elküldve (${r.id}). Köszönjük!`; },'flag');
A.cxPins = () => api(`/connect/channels/${CX.ch}/pins`).then(r=>{ modal('Rögzített üzenetek', r.items.map(m=>`<div class="cx-quote" style="margin-bottom:8px"><b>${esc(m.author.name)}</b> <small>${dt(m.createdAt)}</small><div>${esc(m.content)}</div></div>`).join('')||'<div class="empty">Nincs rögzített üzenet.</div>',[{t:'Bezárás',fn:()=>true}],{icon:'pin'}); }).catch(e=>toast(errOf(e),'bad'));
A.cxSearch = () => form3('Keresés az üzenetekben', fI('q','Keresett szó (min. 2 karakter)',''), 'Keresés', async f=>{ const r=await api('/connect/search?q='+encodeURIComponent(f.q)); setTimeout(()=>modal(`Találatok: ${esc(f.q)}`, r.items.map(m=>`<button class="cx-quote blk" style="text-align:left;margin-bottom:6px;width:100%" data-a="cxOpen" data-id="${m.channelId}"><b>#${esc(m.channelName)}</b> · ${esc(m.author.name)} <small>${dt(m.createdAt)}</small><div>${esc(m.content)}</div></button>`).join('')||'<div class="empty">Nincs találat.</div>',[{t:'Bezárás',fn:()=>true}],{icon:'search',wide:true}),60); return ''; },'search');
A.cxNewDm = () => form3('Új beszélgetés', fS('s','Típus',[['OOC','Közösségi (OOC) – felhasználónak'],...(LIVE.char?[['IC','Játékbeli (IC) – karakternek']]:[])],'OOC')+fI('t','Címzett(ek): felhasználónév (OOC) vagy NB-azonosító (IC), vesszővel','')+fI('n','Csoportnév (több címzettnél)','')+'<div class="hint">IC beszélgetésben a karaktered neve jelenik meg – a felhasználói fiókod nem.</div>', 'Megnyitás',
  async f=>{ const list=f.t.split(',').map(x=>x.trim()).filter(Boolean); if(!list.length) throw new Error('Adj meg címzettet.');
    let body; if(f.s==='IC') body={scope:'IC',characterIds:list,asCharacter:LIVE.char&&LIVE.char.id,name:f.n||undefined};
    else { const ids=[]; for(const n of list){ const r=await api('/connect/users/search?q='+encodeURIComponent(n)); const u=r.items.find(x=>x.username.toLowerCase()===n.toLowerCase())||r.items[0]; if(!u) throw new Error(`Nincs ilyen felhasználó: ${n}`); ids.push(u.id); } body={scope:'OOC',userIds:ids,name:f.n||undefined}; }
    const r=await api('/connect/dm',{method:'POST',body}); await cxLoad(true); cxSend({t:'sub',channels:[r.id]}); CX.ch=r.id; CX.mobile='chat'; location.hash='#connect'; render(); return ''; },'msg');
A.cxUser = el => { const id=el.dataset.id; if(el.dataset.k==='CHARACTER') return modal('Karakter (IC)', `<div class="row">Azonosító<b>${esc(id)}</b></div><div class="hint">IC karakter – a játékos fiókja nem jelenik meg.</div>`+(LIVE.char?`<button class="btn gold blk" data-a="cxIcDm" data-id="${esc(id)}">${I('msg')}IC üzenet a karakternek</button>`:''),[{t:'Bezárás',fn:()=>true}],{icon:'user'});
  cxProfile(id); };
A.cxIcDm = el => { closeModal(); api('/connect/dm',{method:'POST',body:{scope:'IC',characterIds:[el.dataset.id],asCharacter:LIVE.char&&LIVE.char.id}}).then(async r=>{ await cxLoad(true); cxSend({t:'sub',channels:[r.id]}); CX.ch=r.id; location.hash='#connect'; render(); }).catch(e=>toast(errOf(e),'bad')); };
function cxProfile(id){
  api('/connect/users/'+encodeURIComponent(id)).then(p=>{ const me=CX.boot&&CX.boot.me&&CX.boot.me.id===p.id;
    const st={ONLINE:['Elérhető','g'],BUSY:['Elfoglalt','o'],OFFLINE:['Nem elérhető','']}[p.status]||['—',''];
    modal(esc(p.name), `<div class="cx-prof"><div class="cx-cover" ${p.cover?`data-cover="${esc(p.cover)}"`:''}></div><div style="display:flex;gap:12px;align-items:flex-end;margin-top:-30px;padding:0 6px">${cxAvatar(p,64)}<div><b style="font-size:16px">${esc(p.name)}</b> <small class="hint">@${esc(p.username)}</small><div>${tg(st)} ${p.rank?`<span class="tag" style="color:${esc(p.rank.color)}">${esc(p.rank.name)}</span>`:''}</div></div></div>
      ${p.statusText?`<div class="hint" style="margin:8px 6px">„${esc(p.statusText)}”</div>`:''}<div style="margin:10px 6px;white-space:pre-wrap">${esc(p.bio||'')}</div>
      ${p.badges.length?`<div style="margin:6px">${p.badges.map(b=>`<span class="tag y" title="${esc(b.name)}">${I(b.icon)}${esc(b.name)}</span>`).join(' ')}</div>`:''}
      <div class="hint" style="margin:6px">Tag: ${fd(p.memberSince)} óta · ${p.posts} nyilvános bejegyzés</div></div>
      ${me?'':`<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px">
        ${p.friendship==='NONE'?`<button class="btn gold sm" data-a="cxFriend" data-id="${p.id}">${I('plus')}Barátnak jelölés</button>`:p.friendship==='INCOMING'?`<span class="tag o">Barátnak jelölt</span>`:p.friendship==='OUTGOING'?'<span class="tag">Kérelem elküldve</span>':`<span class="tag g">${I('check')}Barátok</span>`}
        <button class="btn sm" data-a="cxDmUser" data-id="${p.id}">${I('msg')}Üzenet</button><button class="btn sm" data-a="cxCallUser" data-id="${p.id}">${I('phone')}Hívás</button>
        <button class="btn sm" data-a="cxBlock" data-id="${p.id}">${I('lock')}Tiltás</button><button class="btn sm" data-a="cxReportUser" data-id="${p.id}">${I('flag')}Jelentés</button>
        ${cxCan('connect.moderate')?`<button class="btn sm red" data-a="cxSanction" data-id="${p.id}">${I('shield')}Szankció</button>`:''}</div>`}`,[{t:'Bezárás',fn:()=>true}],{icon:'user',wide:true});
    setTimeout(()=>{ cxHydrate($('#ov')); const cv=$('#ov [data-cover]'); if(cv) cxBlob(cv.dataset.cover).then(u=>{ if(u) cv.style.backgroundImage=`url(${u})`; }); },30);
  }).catch(e=>toast(errOf(e),'bad'));
}
A.cxFriend = el => api('/connect/friends',{method:'POST',body:{target:el.dataset.id}}).then(r=>{ closeModal(); toast(r.status==='ACCEPTED'?'Mostantól barátok vagytok!':'Barátkérelem elküldve.'); CX.friends=null; }).catch(e=>toast(errOf(e),'bad'));
A.cxDmUser = el => { closeModal(); api('/connect/dm',{method:'POST',body:{scope:'OOC',userIds:[el.dataset.id]}}).then(async r=>{ await cxLoad(true); cxSend({t:'sub',channels:[r.id]}); CX.ch=r.id; CX.mobile='chat'; location.hash='#connect'; render(); }).catch(e=>toast(errOf(e),'bad')); };
A.cxBlock = el => confirmBox('Felhasználó tiltása','A tiltott felhasználó nem írhat neked, nem jelölhet barátnak, és nem látja a profilodat. Bármikor feloldható.',()=>api('/connect/blocks',{method:'POST',body:{userId:el.dataset.id,on:true}}).then(()=>{ closeModal(); toast('Letiltva.'); CX.friends=null; }).catch(e=>toast(errOf(e),'bad')),'red','Tiltás');
A.cxReportUser = el => form3('Felhasználó jelentése', fS('c','Kategória',[['HARASSMENT','Zaklatás'],['SPAM','Spam'],['HATE','Gyűlöletkeltés'],['CHEATING','Csalás'],['OTHER','Egyéb']],'OTHER')+`<label class="fl">Leírás</label><textarea class="inp" name="r" rows="3"></textarea>`, 'Jelentés', async f=>{ await api('/connect/reports',{method:'POST',body:{userId:el.dataset.id,category:f.c,reason:f.r}}); return 'Jelentés elküldve.'; },'flag');
A.cxSanction = el => form3('Moderátori szankció', fS('k','Típus',[['WARN','Figyelmeztetés'],['MUTE','Némítás'],['RESTRICT','Ideiglenes korlátozás (csak privát üzenet)'],['CHAT_BAN','Közösségi kitiltás']],'MUTE')+fI('m','Időtartam (perc; kitiltásnál üres = végleges)','60','inputmode="numeric"')+`<label class="fl">Indoklás (a felhasználó látja, naplózva)</label><textarea class="inp" name="r" rows="3"></textarea>`, 'Végrehajtás',
  async f=>{ await api('/connect/mod/sanctions',{method:'POST',body:{userId:el.dataset.id,kind:f.k,minutes:f.m?parseAmt(f.m):undefined,reason:f.r}}); return 'Szankció rögzítve és naplózva.'; },'shield');

/* ================= HANGSZOBÁK + HÍVÁSOK (LiveKit SFU, WebRTC) ================= */
const CXV = { room:null, roomId:null, callId:null, mic:true, deaf:false, ptt:false, pttHeld:false, video:false, screen:false, vol:{}, speakers:new Set(), parts:[], state:'off', perm:{} };
function cxLoadLk(){ if(window.LivekitClient) return Promise.resolve(window.LivekitClient);
  return new Promise((res,rej)=>{ const s=document.createElement('script'); s.src='/vendor/livekit-client.umd.js'; s.onload=()=>res(window.LivekitClient); s.onerror=()=>rej(new Error('A hangkliens nem tölthető be.')); document.head.appendChild(s); }); }
PAGES_LIVE.hangszobak = () => {
  if(!cxNeed()) return hero('Hangszobák','Betöltés…')+loading();
  if(!CX.rooms){ api('/connect/voice/rooms').then(r=>{ CX.rooms=r; render(); }).catch(e=>{ CX.rooms={items:[],available:false}; toast(errOf(e),'bad'); }); return hero('Hangszobák','Betöltés…')+loading(); }
  const r=CX.rooms;
  return hero('Hangszobák','Saját NEMESIS hangkommunikáció (WebRTC SFU) – nyilvános, privát és frakció-hangszobák, hívás, videó, képernyőmegosztás. A beszélgetéseket a rendszer nem rögzíti.')
  + (!r.available?`<div class="notice-f">${I('info')} A hangszolgáltatás (LiveKit) ezen a szerveren nincs beállítva – a hang/videó itt nem használható. Telepítés: docs/INFRASTRUKTURA_5.0.md.</div>`:'')
  + `<div class="grid g3">${r.items.map(x=>`<div class="panel cx-room ${CXV.roomId===x.id?'on':''}"><div class="pb" style="padding-top:14px"><div style="display:flex;align-items:center;gap:10px"><span class="cx-vic">${I('headset')}</span><div><b>${esc(x.name)}</b><div class="hint" style="margin:0">${{PUBLIC:'Nyilvános',PRIVATE:'Privát',FACTION:'Frakció'}[x.kind]||x.kind} · ${cxScopeTag(x.scope)} · max. ${x.maxParticipants} fő</div></div></div>
      <div class="row" style="margin-top:8px">Bent (becslés)<b>${x.activeEstimate}</b></div>
      <div style="display:flex;gap:6px;margin-top:8px">${CXV.roomId===x.id?`<button class="btn sm red" data-a="cxVLeave">${I('x')}Kilépés</button>`:`<button class="btn sm gold" data-a="cxVJoin" data-id="${x.id}" ${r.available?'':'disabled'}>${I('headset')}Csatlakozás</button>`}${x.canVideo?`<span class="tag">${I('eye')}videó</span>`:''}${x.canScreen?`<span class="tag">${I('layers')}képernyő</span>`:''}</div></div></div>`).join('')||'<div class="panel empty">Nincs elérhető hangszoba.</div>'}</div>
  <div class="panel mt"><div class="ph">${I('gear','gi')} Hangbeállítások</div><div class="pb"><div class="grid g3">
    <div><label class="fl">Mikrofon</label><select class="sel" id="cxMicSel" data-a="cxDev" data-k="audioinput"><option>alapértelmezett</option></select></div>
    <div><label class="fl">Hangszóró</label><select class="sel" id="cxOutSel" data-a="cxDev" data-k="audiooutput"><option>alapértelmezett</option></select></div>
    <div><label class="fl">Kamera</label><select class="sel" id="cxCamSel" data-a="cxDev" data-k="videoinput"><option>alapértelmezett</option></select></div></div>
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="cxPttChk" ${CXV.ptt?'checked':''}>Push-to-talk (beszédhez tartsd lenyomva a SZÓKÖZ-t vagy a gombot)</label>
    <div class="hint">Beszédérzékelés: aki beszél, arany kerettel jelenik meg. Egyéni hangerő: a résztvevő melletti csúszkával.</div></div></div>`;
};
AFTER.hangszobak_live = () => { cxDevices(); const c=$('#cxPttChk'); if(c) c.onchange=()=>{ CXV.ptt=c.checked; cxApplyMic(); cxDock(); }; };
async function cxDevices(){ try{ if(!navigator.mediaDevices) return; const ds=await navigator.mediaDevices.enumerateDevices();
  for(const [sel,kind] of [['#cxMicSel','audioinput'],['#cxOutSel','audiooutput'],['#cxCamSel','videoinput']]){ const s=$(sel); if(!s) continue; const list=ds.filter(d=>d.kind===kind);
    s.innerHTML=list.map((d,i)=>`<option value="${esc(d.deviceId)}">${esc(d.label||`${kind} ${i+1}`)}</option>`).join('')||'<option>nincs eszköz / engedély</option>';
    s.onchange=()=>{ if(CXV.room) CXV.room.switchActiveDevice(kind,s.value).catch(e=>toast(errOf(e),'bad')); }; } }catch(e){} }
async function cxVoiceJoin(roomId, tokenResp){
  if(CXV.room) await cxVoiceLeave(true);
  const LK=await cxLoadLk();
  const t=tokenResp||await api(`/connect/voice/rooms/${roomId}/token`,{method:'POST',body:{}});
  const room=new LK.Room({ adaptiveStream:true, dynacast:true, audioCaptureDefaults:{echoCancellation:true,noiseSuppression:true,autoGainControl:true} });
  CXV.room=room; CXV.roomId=roomId; CXV.perm=t.permissions; CXV.state='connecting'; cxDock();
  const E=LK.RoomEvent;
  const upd=()=>{ CXV.parts=[room.localParticipant,...room.remoteParticipants.values()]; cxDock(); };
  room.on(E.ParticipantConnected,upd).on(E.ParticipantDisconnected,upd).on(E.TrackMuted,upd).on(E.TrackUnmuted,upd)
    .on(E.ActiveSpeakersChanged,sp=>{ CXV.speakers=new Set(sp.map(p=>p.identity)); cxDock(); })
    .on(E.TrackSubscribed,(track,pub,p)=>{ if(track.kind==='audio'){ const el=track.attach(); el.dataset.pid=p.identity; el.volume=CXV.deaf?0:(CXV.vol[p.identity]??1); document.body.appendChild(el); } else { const box=$('#cxVideo'); if(box){ const el=track.attach(); el.className='cx-vid'; el.dataset.pid=p.identity; box.appendChild(el); } } upd(); })
    .on(E.TrackUnsubscribed,track=>{ track.detach().forEach(e=>e.remove()); upd(); })
    .on(E.Reconnecting,()=>{ CXV.state='reconnecting'; cxDock(); })
    .on(E.Reconnected,()=>{ CXV.state='connected'; cxDock(); })
    .on(E.Disconnected,reason=>{ const was=CXV.roomId; if(CXV.leaving||!was){ return; } CXV.state='reconnecting'; cxDock();
      // automatikus újracsatlakozás új tokennel (a token 10 perces)
      setTimeout(()=>{ if(CXV.roomId===was) cxVoiceJoin(was).catch(e=>{ toast('Nem sikerült újracsatlakozni: '+errOf(e),'bad'); cxVoiceLeave(); }); },1500); });
  await room.connect(t.url,t.token,{autoSubscribe:true});
  CXV.state='connected';
  if(CXV.perm.speak) await room.localParticipant.setMicrophoneEnabled(!CXV.ptt && CXV.mic).catch(e=>toast('Mikrofon: '+errOf(e),'bad'));
  upd(); if(cur()==='hangszobak') render();
}
async function cxVoiceLeave(silent){
  CXV.leaving=true; const id=CXV.roomId, call=CXV.callId;
  try{ if(CXV.room) await CXV.room.disconnect(); }catch(e){}
  $$('audio[data-pid],video.cx-vid').forEach(e=>e.remove());
  Object.assign(CXV,{room:null,roomId:null,callId:null,state:'off',parts:[],video:false,screen:false}); CXV.leaving=false; cxDock();
  if(id) api(`/connect/voice/rooms/${id}/leave`,{method:'POST',body:{}}).catch(()=>null);
  if(call) api(`/connect/calls/${call}/hangup`,{method:'POST',body:{}}).catch(()=>null);
  if(!silent&&cur()==='hangszobak') render();
}
function cxApplyMic(){ if(!CXV.room||!CXV.perm.speak) return; const on=CXV.ptt?CXV.pttHeld:CXV.mic; CXV.room.localParticipant.setMicrophoneEnabled(on).catch(()=>null); }
function cxDock(){
  let d=$('#cxDock'); if(!CXV.roomId){ if(d) d.remove(); return; }
  if(!d){ d=document.createElement('div'); d.id='cxDock'; d.className='cx-dock'; document.body.appendChild(d); }
  const st={connecting:'Kapcsolódás…',connected:'Kapcsolódva',reconnecting:'Újracsatlakozás…'}[CXV.state]||'';
  d.innerHTML=`<div class="cx-dock-h"><span class="cx-dot ${CXV.state==='connected'?'on':'wait'}"></span><b>${CXV.callId?'Hívás':'Hangszoba'}</b><small>${st}</small><button class="ib" data-a="cxVLeave" title="Kilépés" style="margin-left:auto;color:#ff7a80">${I('x')}</button></div>
    <div id="cxVideo" class="cx-videos"></div>
    <div class="cx-parts">${CXV.parts.map(p=>{ const local=CXV.room&&p===CXV.room.localParticipant; return `<div class="cx-part ${CXV.speakers.has(p.identity)?'speak':''}">${cxInit(p.name||p.identity)}<span>${esc(p.name||p.identity)}${local?' (te)':''}</span>${p.isMicrophoneEnabled===false||(p.getTrackPublication&&p.getTrackPublication('microphone')&&p.getTrackPublication('microphone').isMuted)?I('minusc'):''}
      ${local?'':`<input type="range" min="0" max="1" step="0.05" value="${CXV.vol[p.identity]??1}" data-vol="${esc(p.identity)}" title="Egyéni hangerő">`}</div>`; }).join('')}</div>
    <div class="cx-ctrls">
      ${CXV.perm.speak?(CXV.ptt?`<button class="btn sm ${CXV.pttHeld?'gold':''}" id="cxPttBtn">${I('headset')}Nyomd és beszélj</button>`:`<button class="btn sm ${CXV.mic?'':'red'}" data-a="cxMic">${I(CXV.mic?'headset':'minusc')}${CXV.mic?'Mikrofon be':'Némítva'}</button>`):'<span class="tag">csak hallgató</span>'}
      <button class="btn sm ${CXV.deaf?'red':''}" data-a="cxDeaf">${I(CXV.deaf?'eyeoff':'bell')}${CXV.deaf?'Hangszóró némítva':'Hangszóró'}</button>
      ${CXV.perm.video?`<button class="btn sm ${CXV.video?'gold':''}" data-a="cxCam">${I('eye')}Kamera</button>`:''}${CXV.perm.screen?`<button class="btn sm ${CXV.screen?'gold':''}" data-a="cxScreen">${I('layers')}Képernyő</button>`:''}
    </div>`;
  $$('[data-vol]',d).forEach(r=>r.oninput=()=>{ CXV.vol[r.dataset.vol]=+r.value; const p=CXV.room&&CXV.room.remoteParticipants.get(r.dataset.vol); if(p&&p.setVolume) p.setVolume(CXV.deaf?0:+r.value); });
  const pb=$('#cxPttBtn'); if(pb){ const on=v=>{ CXV.pttHeld=v; cxApplyMic(); pb.classList.toggle('gold',v); }; pb.onpointerdown=()=>on(true); pb.onpointerup=pb.onpointerleave=()=>on(false); }
  if(CXV.room) for(const p of CXV.room.remoteParticipants.values()) for(const pub of p.trackPublications.values()) if(pub.track&&pub.kind==='video'&&!$(`#cxVideo video[data-pid="${CSS.escape(p.identity)}"]`)){ const el=pub.track.attach(); el.className='cx-vid'; el.dataset.pid=p.identity; $('#cxVideo').appendChild(el); }
}
document.addEventListener('keydown',e=>{ if(CXV.ptt&&CXV.roomId&&e.code==='Space'&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)&&!CXV.pttHeld){ e.preventDefault(); CXV.pttHeld=true; cxApplyMic(); cxDock(); } });
document.addEventListener('keyup',e=>{ if(CXV.ptt&&e.code==='Space'&&CXV.pttHeld){ CXV.pttHeld=false; cxApplyMic(); cxDock(); } });
A.cxVJoin = el => cxVoiceJoin(el.dataset.id).catch(e=>{ toast(e.code==='VOICE_UNAVAILABLE'?'A hangszolgáltatás nincs beállítva ezen a szerveren.':errOf(e),'bad'); cxVoiceLeave(true); });
A.cxVLeave = () => cxVoiceLeave();
A.cxMic = () => { CXV.mic=!CXV.mic; cxApplyMic(); cxDock(); };
A.cxDeaf = () => { CXV.deaf=!CXV.deaf; $$('audio[data-pid]').forEach(a=>a.volume=CXV.deaf?0:(CXV.vol[a.dataset.pid]??1)); if(CXV.deaf){ CXV.mic=false; cxApplyMic(); } cxDock(); };
A.cxCam = () => { if(!CXV.room) return; CXV.video=!CXV.video; CXV.room.localParticipant.setCameraEnabled(CXV.video).then(()=>cxDock()).catch(e=>{ CXV.video=false; toast('Kamera: '+errOf(e),'bad'); cxDock(); }); };
A.cxScreen = () => { if(!CXV.room) return; CXV.screen=!CXV.screen; CXV.room.localParticipant.setScreenShareEnabled(CXV.screen,{audio:true}).then(()=>cxDock()).catch(e=>{ CXV.screen=false; toast('Képernyőmegosztás: '+errOf(e),'bad'); cxDock(); }); };
A.cxCall = el => { const c=CX.boot.channels.find(x=>x.id===CX.ch); const ids=(c.peers||[]).map(p=>p.id); cxStartCall(ids, el.dataset.k==='1'); };
A.cxCallUser = el => { closeModal(); cxStartCall([el.dataset.id], false); };
function cxStartCall(ids, video){ api('/connect/calls',{method:'POST',body:{userIds:ids,video}}).then(async r=>{ CXV.callId=r.callId; await cxVoiceJoin(r.roomId); if(video) A.cxCam(); toast('Hívás indítva – várakozás a másik félre…'); })
  .catch(e=>toast(e.code==='VOICE_UNAVAILABLE'?'A hangszolgáltatás nincs beállítva ezen a szerveren.':errOf(e),'bad')); }
function cxIncoming(m){
  modal('Bejövő hívás', `<div style="display:flex;gap:12px;align-items:center">${cxAvatar(m.from,52)}<div><b style="font-size:16px">${esc(m.from.name)}</b><div class="hint" style="margin:0">${m.video?'videóhívás':'hanghívás'}</div></div></div>`,
    [{t:'Elutasítás',cls:'red',fn:()=>{ api(`/connect/calls/${m.callId}/answer`,{method:'POST',body:{accept:false}}).catch(()=>null); return true; }},
     {t:'Fogadás',cls:'gold',fn:()=>{ api(`/connect/calls/${m.callId}/answer`,{method:'POST',body:{accept:true}}).then(t=>{ CXV.callId=m.callId; return cxVoiceJoin(m.roomId,t); }).then(()=>{ if(m.video) A.cxCam(); }).catch(e=>toast(errOf(e),'bad')); return true; }}],{icon:'phone'});
  cxBrowserNotify({title:`Bejövő hívás: ${m.from.name}`,body:m.video?'videóhívás':'hanghívás',link:'#connect'});
}

/* ================= KÖZÖSSÉG (élő) ================= */
PAGES_LIVE.kozosseg = () => {
  if(!cxNeed()) return hero('Közösség','Betöltés…')+loading();
  const qs=new URLSearchParams(location.hash.split('?')[1]||''); if(qs.get('t')) CX.tab.koz={baratok:'friends',profil:'profile'}[qs.get('t')]||CX.tab.koz;
  const t=CX.tab.koz; let body='';
  const lazy=(k,p)=>{ if(CX[k]) return true; if(!CX['l'+k]){ CX['l'+k]=1; api(p).then(r=>{ CX[k]=r; }).catch(e=>toast(errOf(e),'bad')).finally(()=>{ delete CX['l'+k]; render(); }); } return false; };
  if(t==='feed'){ if(!lazy('feed','/connect/feed')) body=loading(); else body=`<div class="panel"><div class="pb" style="padding-top:14px"><textarea class="inp" id="cxPost" rows="3" maxlength="5000" placeholder="Mi újság a NEMESIS-en? (OOC)"></textarea>
      <div style="display:flex;gap:8px;margin-top:8px;align-items:center"><select class="sel" id="cxPostVis" style="width:auto"><option value="PUBLIC">Nyilvános</option><option value="FRIENDS">Csak barátok</option></select><button class="btn gold" style="margin-left:auto" data-a="cxPostBtn">${I('send')}Közzététel</button></div></div></div>
      ${CX.feed.items.map(p=>`<div class="panel mt"><div class="pb" style="padding-top:14px"><div style="display:flex;gap:10px;align-items:center"><span data-a="cxUser" data-id="${p.author.id}">${cxAvatar(p.author,38)}</span><div><b data-a="cxUser" data-id="${p.author.id}" style="cursor:pointer">${esc(p.author.name)}</b><div class="hint" style="margin:0">${dt(p.createdAt)} · ${p.visibility==='FRIENDS'?'barátoknak':'nyilvános'}</div></div>
        <button class="ib" style="margin-left:auto" data-a="cxPostMenu" data-id="${p.id}" data-k="${p.mine?1:0}">⋯</button></div>
        <div style="white-space:pre-wrap;margin:10px 0">${esc(p.content)}</div>
        <div style="display:flex;gap:6px">${['👍','❤️','😂','🔥'].map(e=>{ const r=p.reactions.find(x=>x.emoji===e); return `<button class="cx-react ${r&&r.mine?'on':''}" data-a="cxPostReact" data-id="${p.id}" data-k="${e}" data-on="${r&&r.mine?0:1}">${e} ${r?r.count:''}</button>`; }).join('')}</div>
        ${p.comments.map(c=>`<div class="cx-comment"><b>${esc(c.author.name)}</b> ${esc(c.content)} <small class="hint">${dt(c.createdAt)}</small></div>`).join('')}
        <div style="display:flex;gap:6px;margin-top:8px"><input class="inp" style="height:34px" id="cxCm${p.id}" maxlength="2000" placeholder="Hozzászólás…" data-enter="cxComment" data-id="${p.id}"><button class="btn sm" data-a="cxComment" data-id="${p.id}">${I('send')}</button></div></div></div>`).join('')||'<div class="panel empty mt">Még nincs bejegyzés.</div>'}`; }
  if(t==='friends'){ if(!lazy('friends','/connect/friends')) body=loading(); else { const f=CX.friends;
    body=`<div class="grid g2"><div class="panel"><div class="ph">${I('users','gi')} Barátaim <span class="cnt" style="background:#2a2f39">${f.friends.length}</span><button class="btn sm gold" style="margin-left:auto" data-a="cxAddFriend">${I('plus')}Barát keresése</button></div><div class="pb">
      ${f.friends.map(x=>`<div class="row"><span style="display:flex;gap:10px;align-items:center;cursor:pointer" data-a="cxUser" data-id="${x.id}">${cxAvatar(x,30)}<span>${esc(x.name)} <span class="cx-st ${x.status}"></span></span></span><b><button class="btn sm" data-a="cxDmUser" data-id="${x.id}">${I('msg')}</button> <button class="btn sm" data-a="cxCallUser" data-id="${x.id}">${I('phone')}</button></b></div>`).join('')||'<div class="hint">Még nincs barátod.</div>'}</div></div>
      <div class="panel"><div class="ph">${I('bell','gi')} Barátkérelmek</div><div class="pb">${f.incoming.map(x=>`<div class="row">${esc(x.user.name)}<b><button class="btn sm gold" data-a="cxFrResp" data-id="${x.requestId}" data-k="1">Elfogadás</button> <button class="btn sm" data-a="cxFrResp" data-id="${x.requestId}" data-k="0">Elutasítás</button></b></div>`).join('')||'<div class="hint">Nincs új kérelem.</div>'}
        ${f.outgoing.length?`<div class="sec-t" style="margin-top:10px">Elküldött</div>${f.outgoing.map(x=>`<div class="row">${esc(x.user.name)}<b class="hint" style="margin:0">függőben</b></div>`).join('')}`:''}
        <button class="btn sm" style="margin-top:10px" data-a="cxBlocks">${I('lock')}Tiltott felhasználók</button></div></div></div>`; } }
  if(t==='groups'){ if(!lazy('groups','/connect/groups')) body=loading(); else body=`<div style="margin-bottom:10px"><button class="btn gold" data-a="cxNewGroup">${I('plus')}Új csoport</button></div><div class="grid g3">${CX.groups.items.map(g=>`<div class="panel"><div class="pb" style="padding-top:14px"><b>${esc(g.name)}</b> ${g.visibility==='PRIVATE'?tg(['privát','']):''}<div class="hint">${esc(g.description||'')}</div><div class="row">Tagok<b>${g.members}</b></div>
      <div style="display:flex;gap:6px">${g.membership==='ACTIVE'?`${g.channel?`<button class="btn sm gold" data-a="cxOpen" data-id="${g.channel}">${I('msg')}Csatorna</button>`:''}${g.role!=='OWNER'?`<button class="btn sm" data-a="cxJoin" data-id="${g.id}" data-k="0">Kilépés</button>`:''}`:g.membership==='PENDING'?'<span class="tag o">Jóváhagyásra vár</span>':`<button class="btn sm gold" data-a="cxJoin" data-id="${g.id}" data-k="1">Csatlakozás</button>`}</div></div></div>`).join('')||'<div class="panel empty">Még nincs csoport.</div>'}</div>`; }
  if(t==='events'){ if(!lazy('events','/connect/events')) body=loading(); else body=`<div style="margin-bottom:10px"><button class="btn gold" data-a="cxNewEvent">${I('plus')}Új esemény</button></div>${CX.events.items.map(e=>`<div class="panel" style="margin-bottom:10px"><div class="pb" style="padding-top:14px;display:flex;gap:14px;align-items:center;flex-wrap:wrap">
      <div class="cx-date"><b>${new Date(e.startsAt).getDate()}</b><small>${new Date(e.startsAt).toLocaleDateString('hu-HU',{month:'short'})}</small></div>
      <div style="flex:1;min-width:200px"><b>${esc(e.title)}</b> ${cxScopeTag(e.scope)} ${e.ownerType==='INSTITUTION'?tg([esc(e.ownerRef),'b']):''}<div class="hint" style="margin:0">${dt(e.startsAt)}${e.location?' · '+esc(e.location):''} · ${e.going}${e.capacity?'/'+e.capacity:''} résztvevő</div><div>${esc(e.description||'')}</div></div>
      <div style="display:flex;gap:6px">${[['GOING','Ott leszek'],['MAYBE','Talán'],['NOT_GOING','Nem']].map(([k,n])=>`<button class="btn sm ${e.myRsvp===k?'gold':''}" data-a="cxRsvp" data-id="${e.id}" data-k="${k}">${n}</button>`).join('')}${e.mine?`<button class="btn sm red" data-a="cxEvCancel" data-id="${e.id}">${I('x')}</button>`:''}</div></div></div>`).join('')||'<div class="panel empty">Nincs közelgő esemény.</div>'}`; }
  if(t==='profile'){ const me=CX.boot.me;
    body=`<div class="grid g2"><div class="panel"><div class="ph">${I('user','gi')} Profilom</div><div class="pb">
      <div style="display:flex;gap:12px;align-items:center">${cxAvatar(me,64)}<div><b style="font-size:16px">${esc(me.displayName||me.username)}</b><div class="hint" style="margin:0">@${esc(me.username)} ${me.rank?`· <span style="color:${esc(me.rank.color)}">${esc(me.rank.name)}</span>`:''}</div></div></div>
      ${me.badges.length?`<div style="margin-top:8px">${me.badges.map(b=>`<span class="tag y">${I(b.icon)}${esc(b.name)}</span>`).join(' ')}</div>`:''}
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><label class="btn sm">${I('upload')}Profilkép<input type="file" accept="image/*" style="display:none" data-up="AVATAR"></label><label class="btn sm">${I('upload')}Borítókép<input type="file" accept="image/*" style="display:none" data-up="COVER"></label><button class="btn sm gold" data-a="cxEditProfile">${I('edit')}Szerkesztés</button></div>
      <div class="row" style="margin-top:10px">Állapot<b>${fS('cxMode','',[['ONLINE','Elérhető'],['BUSY','Elfoglalt'],['INVISIBLE','Láthatatlan']],me.statusMode).replace('<label class="fl"></label>','').replace('class="sel"','class="sel" data-a="cxMode" style="width:auto"')}</b></div>
      <div style="white-space:pre-wrap" class="hint">${esc(me.bio||'Még nincs bemutatkozás.')}</div></div></div>
      <div class="panel"><div class="ph">${I('shield','gi')} Adatvédelem és értesítések</div><div class="pb">
        <div class="row">Privát üzenetet fogadok<b>${fS('cxDm','',[['EVERYONE','mindenkitől'],['FRIENDS','csak barátoktól'],['NOBODY','senkitől']],me.privacy.dm).replace('<label class="fl"></label>','').replace('class="sel"','class="sel" style="width:auto" data-a="cxPriv"')}</b></div>
        <div class="row">Barátkérelmet fogadok<b>${fS('cxFr','',[['EVERYONE','igen'],['NOBODY','nem']],me.privacy.friendRequests).replace('<label class="fl"></label>','').replace('class="sel"','class="sel" style="width:auto" data-a="cxPriv"')}</b></div>
        <label class="chk"><input type="checkbox" data-a="cxPriv" id="cxShowOn" ${me.privacy.showOnline!==false?'checked':''}>Online állapotom látható a barátaimnak</label>
        <div class="sec-t" style="margin-top:10px">Értesítések</div>${[['dm','Privát üzenet'],['mentions','Említés'],['friends','Barátkérelmek'],['tickets','Support válaszok'],['events','Események'],['sound','Hang']].map(([k,n])=>`<label class="chk"><input type="checkbox" data-a="cxNotif" data-k="${k}" ${me.notify[k]!==false?'checked':''}>${n}</label>`).join('')}
        <button class="btn sm" style="margin-top:8px" data-a="cxNotifPerm">${I('bell')}Böngésző-értesítések engedélyezése</button>
        <div class="hint">A PWA telepíthető (böngésző menü → „Hozzáadás a kezdőképernyőhöz”). Háttérben a böngésző-értesítés akkor működik, ha a NEMESIS lap / alkalmazás nyitva van.</div></div></div></div>`; }
  return hero('Közösség','A NEMESIS saját közösségi tere – barátok, csoportok, események, hírfolyam. Discord nélkül.')+gTabs('koz5',[['feed','Hírfolyam','list'],['friends','Barátok','users'],['groups','Csoportok','layers'],['events','Események','cal'],['profile','Profilom','user']]).replace(/data-g="koz5"/g,'data-g="koz5"')+body;
};
G.tab.koz5 = 'feed';
{ const _gt=A.gTab; A.gTab = el => { if(el.dataset.g==='koz5'){ CX.tab.koz=el.dataset.k; G.tab.koz5=el.dataset.k; return render(); } if(el.dataset.g==='tam5'){ CX.tab.tam=el.dataset.k; G.tab.tam5=el.dataset.k; return render(); } return _gt(el); }; }
AFTER.kozosseg_live = () => { G.tab.koz5=CX.tab.koz; $$('[data-up]').forEach(i=>i.onchange=async()=>{ const f=i.files[0]; if(!f) return; const fd=new FormData(); fd.append('purpose',i.dataset.up); fd.append('file',f);
  const r=await fetch('/api/connect/files',{method:'POST',credentials:'same-origin',headers:{authorization:'Bearer '+LIVE.token},body:fd}); const j=await r.json(); if(!r.ok) return toast(j.message,'bad');
  await cxWaitScan(j,'Profilkép'); if(!['CLEAN','SKIPPED'].includes(j.scanStatus)) return toast(j.scanStatus==='INFECTED'?'A képben kártevőt találtunk – töröltük.':'A kép vírusellenőrzése nem fejeződött be; próbáld újra később.','bad');
  await api('/connect/me',{method:'PATCH',body:i.dataset.up==='AVATAR'?{avatarFileId:j.id}:{coverFileId:j.id}}); await cxLoad(true); toast('Kép frissítve.'); render(); }); };
A.cxPostBtn = () => { const c=$('#cxPost').value.trim(); if(!c) return; api('/connect/posts',{method:'POST',body:{content:c,visibility:$('#cxPostVis').value}}).then(()=>{ CX.feed=null; render(); }).catch(e=>toast(errOf(e),'bad')); };
A.cxComment = el => { const i=$('#cxCm'+el.dataset.id); const v=i&&i.value.trim(); if(!v) return; api(`/connect/posts/${el.dataset.id}/comments`,{method:'POST',body:{content:v}}).then(()=>{ CX.feed=null; render(); }).catch(e=>toast(errOf(e),'bad')); };
A.cxPostReact = el => api(`/connect/posts/${el.dataset.id}/reactions`,{method:'POST',body:{emoji:el.dataset.k,on:el.dataset.on==='1'}}).then(()=>{ CX.feed=null; render(); }).catch(e=>toast(errOf(e),'bad'));
A.cxPostMenu = el => modal('Bejegyzés', (el.dataset.k==='1'||cxCan('connect.moderate')?`<button class="btn red blk" data-a="cxPostDel" data-id="${el.dataset.id}" data-k="${el.dataset.k}">${I('trash')}Törlés</button>`:'')+(el.dataset.k!=='1'?`<button class="btn blk" style="margin-top:6px" data-a="cxPostReport" data-id="${el.dataset.id}">${I('flag')}Jelentés</button>`:''),[{t:'Bezárás',fn:()=>true}],{icon:'list'});
A.cxPostDel = el => { closeModal(); const own=el.dataset.k==='1'; if(own) return api(`/connect/posts/${el.dataset.id}/delete`,{method:'POST',body:{}}).then(()=>{ CX.feed=null; render(); });
  form3('Moderátori törlés', fI('r','Indoklás',''), 'Törlés', async f=>{ await api(`/connect/posts/${el.dataset.id}/delete`,{method:'POST',body:{reason:f.r}}); CX.feed=null; render(); return 'Törölve.'; },'trash'); };
A.cxPostReport = el => { closeModal(); form3('Bejegyzés jelentése', fS('c','Kategória',[['SPAM','Spam'],['HARASSMENT','Zaklatás'],['HATE','Gyűlöletkeltés'],['OTHER','Egyéb']],'OTHER')+`<label class="fl">Leírás</label><textarea class="inp" name="r" rows="3"></textarea>`, 'Jelentés', async f=>{ await api('/connect/reports',{method:'POST',body:{postId:el.dataset.id,category:f.c,reason:f.r}}); return 'Elküldve.'; },'flag'); };
A.cxAddFriend = () => form3('Barát keresése', fI('q','Felhasználónév (min. 3 karakter)',''), 'Keresés', async f=>{ const r=await api('/connect/users/search?q='+encodeURIComponent(f.q)); setTimeout(()=>modal('Találatok', r.items.map(u=>`<div class="row"><span style="display:flex;gap:8px;align-items:center">${cxAvatar(u,28)}${esc(u.name)} <small class="hint">@${esc(u.username)}</small></span><b><button class="btn sm gold" data-a="cxFriend" data-id="${u.id}">${I('plus')}Jelölés</button></b></div>`).join('')||'<div class="empty">Nincs találat.</div>',[{t:'Bezárás',fn:()=>true}],{icon:'users'}),60); return ''; },'search');
A.cxFrResp = el => api(`/connect/friends/${el.dataset.id}/respond`,{method:'POST',body:{accept:el.dataset.k==='1'}}).then(()=>{ CX.friends=null; render(); }).catch(e=>toast(errOf(e),'bad'));
A.cxBlocks = () => api('/connect/blocks').then(r=>modal('Tiltott felhasználók', r.items.map(u=>`<div class="row">${esc(u.name)}<b><button class="btn sm" data-a="cxUnblock" data-id="${u.id}">Feloldás</button></b></div>`).join('')||'<div class="empty">Nincs tiltott felhasználó.</div>',[{t:'Bezárás',fn:()=>true}],{icon:'lock'}));
A.cxUnblock = el => api('/connect/blocks',{method:'POST',body:{userId:el.dataset.id,on:false}}).then(()=>{ closeModal(); toast('Feloldva.'); });
A.cxNewGroup = () => form3('Új közösségi csoport', fI('n','Név','')+`<label class="fl">Leírás</label><textarea class="inp" name="d" rows="3"></textarea>`+fS('v','Láthatóság',[['PUBLIC','Nyilvános (bárki csatlakozhat)'],['PRIVATE','Privát (jóváhagyással)']],'PUBLIC'), 'Létrehozás', async f=>{ await api('/connect/groups',{method:'POST',body:{name:f.n,description:f.d,visibility:f.v}}); CX.groups=null; await cxLoad(true); render(); return 'Csoport létrehozva – saját csatornával.'; },'users');
A.cxJoin = el => api(`/connect/groups/${el.dataset.id}/join`,{method:'POST',body:{on:el.dataset.k==='1'}}).then(async r=>{ toast(r.status==='PENDING'?'Csatlakozási kérelem elküldve.':r.status==='ACTIVE'?'Csatlakoztál.':'Kiléptél.'); CX.groups=null; await cxLoad(true); cxSend({t:'sub',channels:CX.boot.channels.map(c=>c.id)}); render(); }).catch(e=>toast(errOf(e),'bad'));
A.cxNewEvent = () => form3('Új esemény', fI('t','Cím','')+fI('s','Kezdés','','type="datetime-local"')+fI('l','Helyszín','')+fI('c','Létszámkorlát (üres = nincs)','','inputmode="numeric"')+fS('sc','Jelleg',[['OOC','Közösségi (OOC)'],['IC','Játékbeli (IC)']],'OOC')+fI('i','Frakcióesemény intézménykódja (vezetőségnek, opcionális)','')+`<label class="fl">Leírás</label><textarea class="inp" name="d" rows="3"></textarea>`, 'Létrehozás',
  async f=>{ await api('/connect/events',{method:'POST',body:{title:f.t,startsAt:new Date(f.s).toISOString(),location:f.l,capacity:f.c?parseAmt(f.c):undefined,scope:f.sc,institution:f.i||undefined,description:f.d}}); CX.events=null; render(); return 'Esemény létrehozva.'; },'cal');
A.cxRsvp = el => api(`/connect/events/${el.dataset.id}/rsvp`,{method:'POST',body:{status:el.dataset.k}}).then(()=>{ CX.events=null; render(); }).catch(e=>toast(errOf(e),'bad'));
A.cxEvCancel = el => api(`/connect/events/${el.dataset.id}/cancel`,{method:'POST',body:{}}).then(()=>{ CX.events=null; render(); });
A.cxEditProfile = () => { const me=CX.boot.me; form3('Profil szerkesztése', fI('n','Megjelenített név',me.displayName||'')+fI('s','Állapotüzenet',me.statusText||'')+`<label class="fl">Bemutatkozás</label><textarea class="inp" name="b" rows="4" maxlength="1000">${esc(me.bio||'')}</textarea>`, 'Mentés', async f=>{ await api('/connect/me',{method:'PATCH',body:{displayName:f.n,statusText:f.s,bio:f.b}}); await cxLoad(true); render(); return 'Mentve.'; },'edit'); };
const cxSaveMe = body => api('/connect/me',{method:'PATCH',body}).then(()=>cxLoad(true)).then(()=>toast('Mentve.')).catch(e=>toast(errOf(e),'bad'));
document.addEventListener('change', e=>{ const a=e.target.dataset&&e.target.dataset.a; if(!a||!a.startsWith('cx')) return;
  if(a==='cxMode') cxSaveMe({statusMode:e.target.value});
  if(a==='cxPriv') cxSaveMe({privacy:{dm:$('[name=cxDm]').value,friendRequests:$('[name=cxFr]').value,showOnline:$('#cxShowOn').checked}});
  if(a==='cxNotif'){ const n={}; $$('[data-a=cxNotif]').forEach(x=>n[x.dataset.k]=x.checked); cxSaveMe({notify:n}); } });
A.cxNotifPerm = () => { if(!('Notification' in window)) return toast('Ez a böngésző nem támogatja az értesítéseket.','bad'); Notification.requestPermission().then(p=>toast(p==='granted'?'Böngésző-értesítések engedélyezve.':'Az értesítések nincsenek engedélyezve.',p==='granted'?'ok':'bad')); };

/* ================= TÁMOGATÁS – Support Center (élő) ================= */
PAGES_LIVE.tamogatas = () => {
  if(!cxNeed()) return hero('Támogatás','Betöltés…')+loading();
  const staff=cxCan('support.handle')||cxCan('whitelist.review'); const t=CX.tab.tam; const cats=CX.boot.ticketCategories;
  const qs=new URLSearchParams(location.hash.split('?')[1]||''); if(qs.get('t')&&(!CX.ticket||CX.ticket.id!==qs.get('t'))&&!CX._tl){ CX._tl=1; api('/connect/tickets/'+qs.get('t')).then(r=>{ CX.ticket=r; }).catch(()=>null).finally(()=>{ CX._tl=0; render(); }); }
  const lazy=(k,p)=>{ if(CX[k]) return true; if(!CX['l'+k]){ CX['l'+k]=1; api(p).then(r=>{ CX[k]=r; }).catch(e=>toast(errOf(e),'bad')).finally(()=>{ delete CX['l'+k]; render(); }); } return false; };
  const ST={OPEN:['Nyitott','o'],IN_PROGRESS:['Folyamatban','b'],WAITING_USER:['Válaszodra vár','y'],RESOLVED:['Megoldva','g'],CLOSED:['Lezárva','']};
  const PR={LOW:['Alacsony',''],NORMAL:['Normál','b'],HIGH:['Magas','o'],URGENT:['Sürgős','r']};
  let body='';
  if(CX.ticket){ const k=CX.ticket, s=k.role==='STAFF';
    body=`<div class="panel"><div class="ph">${I('ticket','gi')} ${k.id} – ${esc(k.subject)} ${tg(ST[k.status])} ${tg(PR[k.priority])} ${k.sensitive?tg(['érzékeny','r']):''}<button class="btn sm" style="margin-left:auto" data-a="cxTkClose">${I('left')}Vissza</button></div><div class="pb">
      <div class="hint" style="margin:0 0 10px">${esc(k.categoryName)} · bejelentő: ${esc(k.user&&k.user.name)} · ügyintéző: ${esc(k.assignee?k.assignee.name:'még nincs')}${k.reportedUser?` · jelentett: ${esc(k.reportedUser.name)}`:''}</div>
      ${k.messages.map(m=>`<div class="cx-tmsg ${m.staff?'staff':''} ${m.internal?'internal':''}"><div class="cx-meta"><b>${esc(m.author&&m.author.name)}</b>${m.staff?'<span class="tag y" style="height:18px">ügyintéző</span>':''}${m.internal?'<span class="tag r" style="height:18px">belső jegyzet</span>':''}<small>${dt(m.createdAt)}</small></div><div class="cx-text">${esc(m.content)}</div>${(m.attachments||[]).map(a=>`<a class="cx-file" data-blob="${esc(a.url)}" download="${esc(a.name)}">${I('file')} ${esc(a.name)}</a>`).join('')}</div>`).join('')}
      ${k.status!=='CLOSED'?`<textarea class="inp" id="cxTkIn" rows="3" maxlength="8000" placeholder="Válasz…" style="margin-top:10px"></textarea><div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;align-items:center">
        <label class="btn sm">${I('upload')}Csatolmány<input type="file" id="cxTkFile" style="display:none" multiple></label><span id="cxTkAtt" class="hint" style="margin:0"></span>
        ${s?`<label class="chk" style="margin:0"><input type="checkbox" id="cxTkInt">belső jegyzet</label>`:''}<button class="btn gold" style="margin-left:auto" data-a="cxTkReply">${I('send')}Küldés</button></div>`:''}
      <div style="display:flex;gap:6px;margin-top:12px;flex-wrap:wrap">${s?`${fS('cxTkSt','',Object.entries(ST).map(([k2,v])=>[k2,v[0]]),k.status).replace('<label class="fl"></label>','').replace('class="sel"','class="sel" style="width:auto" id="cxTkSt"')}
        ${fS('cxTkPr','',Object.entries(PR).map(([k2,v])=>[k2,v[0]]),k.priority).replace('<label class="fl"></label>','').replace('class="sel"','class="sel" style="width:auto" id="cxTkPr"')}<input class="inp" id="cxTkAs" style="width:180px" placeholder="ügyintéző felhasználóneve"><button class="btn sm gold" data-a="cxTkSave">Mentés</button>`
        :k.status==='CLOSED'||k.status==='RESOLVED'?`<button class="btn sm" data-a="cxTkMine" data-k="OPEN">Újranyitás</button>`:`<button class="btn sm" data-a="cxTkMine" data-k="CLOSED">Lezárás</button>`}</div>
      ${s&&k.history?`<details style="margin-top:12px"><summary class="hint" style="cursor:pointer">Előzmények (${k.history.length})</summary>${k.history.map(h=>`<div class="row" style="font-size:12px">${dt(h.at)} · ${esc(h.actor||'')}<b>${esc(h.kind)} ${esc(JSON.stringify(h.data))}</b></div>`).join('')}</details>`:''}</div></div>`;
  } else if(t==='mine'){ if(!lazy('tickets','/connect/tickets/mine')) body=loading(); else body=`<div class="grid gside"><div class="panel">${tbl3(['Ticket','Kategória','Tárgy','Állapot','Frissítve',''],CX.tickets.items.map(x=>`<tr><td>${x.id}</td><td>${esc(x.categoryName)}</td><td>${esc(x.subject)}</td><td>${tg(ST[x.status])}</td><td>${dt(x.updatedAt)}</td><td><button class="btn sm" data-a="cxTkOpen" data-id="${x.id}">Megnyitás</button></td></tr>`),'Még nincs ticketed.')}</div>
      <div class="panel"><div class="ph">${I('plus','gi')} Új ticket</div><div class="pb">${fS('cxTkCat','Kategória',Object.entries(cats).map(([k2,v])=>[k2,v.name]),'TECH').replace('class="sel"','class="sel" id="cxTkCat"')}${fI('cxTkSub','Tárgy','','id="cxTkSub" maxlength="120"')}
        <label class="fl">Leírás</label><textarea class="inp" id="cxTkBody" rows="5" maxlength="8000"></textarea>${fI('cxTkRep','Jelentett felhasználó (játékosjelentésnél)','','id="cxTkRep"')}
        <label class="btn sm" style="margin-top:8px">${I('upload')}Csatolmány<input type="file" id="cxTkFile" style="display:none" multiple></label><span id="cxTkAtt" class="hint"></span>
        <button class="btn gold blk" style="margin-top:10px" data-a="cxTkNew">${I('send')}Beküldés</button>
        <div class="hint">Panasz, játékosjelentés és kitiltás-fellebbezés bizalmasan, csak az illetékes munkatársakhoz kerül.</div></div></div></div>`; }
  else if(t==='queue'&&staff){ if(!lazy('queue','/connect/tickets/queue')) body=loading(); else body=`<div class="panel">${tbl3(['Ticket','Prioritás','Kategória','Tárgy','Bejelentő','Ügyintéző','Állapot',''],CX.queue.items.map(x=>`<tr><td>${x.id}${x.sensitive?' '+tg(['érzékeny','r']):''}</td><td>${tg(PR[x.priority])}</td><td>${esc(x.categoryName)}</td><td>${esc(x.subject)}</td><td>${esc(x.user&&x.user.name)}</td><td>${esc(x.assignee?x.assignee.name:'—')}</td><td>${tg(ST[x.status])}</td><td><button class="btn sm" data-a="cxTkOpen" data-id="${x.id}">Kezelés</button></td></tr>`),'Nincs nyitott ticket.')}</div>`; }
  else if(t==='stats'&&staff){ if(!lazy('tstats','/connect/tickets/stats')) body=loading(); else { const s=CX.tstats; body=`<div class="grid g4">${stat('ticket','Nyitott',s.open,'')+stat('plus','Új (7 nap)',s.week,'')+stat('check','Lezárt (7 nap)',s.closed_week,'')+stat('clock','Első válasz (medián)',s.medianFirstResponseSec!=null?Math.round(s.medianFirstResponseSec/60)+' perc':'—',s.medianResolutionSec!=null?'megoldás: '+Math.round(s.medianResolutionSec/3600)+' óra':'')}</div>
      <div class="grid g2 mt"><div class="panel">${tbl3(['Kategória','>Nyitott'],s.byCategory.map(c=>`<tr><td>${esc(c.name)}</td><td class="r">${c.open}</td></tr>`))}</div><div class="panel">${tbl3(['Ügyintéző','>Nyitott','>Lezárt'],s.byAgent.map(a=>`<tr><td>${esc(a.agent||'')}</td><td class="r">${a.open}</td><td class="r">${a.done}</td></tr>`))}</div></div>`; } }
  return hero('Támogatás','NEMESIS Support Center – hibajelentés, panasz, játékosjelentés, fellebbezés, technikai és whitelist ügyintézés.')+(CX.ticket?'':gTabs('tam5',[['mine','Ticketjeim','ticket'],...(staff?[['queue','Ügyintézői sor','list'],['stats','Statisztika','chart']]:[])]))+body;
};
G.tab.tam5='mine';
AFTER.tamogatas_live = () => { G.tab.tam5=CX.tab.tam; cxHydrate($('#view')); CX.tkAtt=[]; const f=$('#cxTkFile'); if(f) f.onchange=async()=>{ for(const file of f.files){ const fd=new FormData(); fd.append('purpose','TICKET'); fd.append('file',file);
  const r=await fetch('/api/connect/files',{method:'POST',credentials:'same-origin',headers:{authorization:'Bearer '+LIVE.token},body:fd}); const j=await r.json(); if(r.ok) CX.tkAtt.push(j); else toast(j.message,'bad'); } $('#cxTkAtt').textContent=CX.tkAtt.map(a=>a.name).join(', '); }; };
A.cxTkOpen = el => { location.hash='#tamogatas?t='+el.dataset.id; };
A.cxTkClose = () => { CX.ticket=null; CX.tickets=null; CX.queue=null; location.hash='#tamogatas'; };
A.cxTkNew = () => api('/connect/tickets',{method:'POST',body:{category:$('#cxTkCat').value,subject:$('#cxTkSub').value,content:$('#cxTkBody').value,reportedUser:$('#cxTkRep').value||undefined,attachments:(CX.tkAtt||[]).map(a=>a.id)}})
  .then(r=>{ toast(`Ticket létrehozva: ${r.id}`); CX.tickets=null; location.hash='#tamogatas?t='+r.id; }).catch(e=>toast(errOf(e),'bad'));
A.cxTkReply = () => { const k=CX.ticket; api(`/connect/tickets/${k.id}/reply`,{method:'POST',body:{content:$('#cxTkIn').value,internal:!!($('#cxTkInt')&&$('#cxTkInt').checked),attachments:(CX.tkAtt||[]).map(a=>a.id)}}).then(()=>api('/connect/tickets/'+k.id)).then(r=>{ CX.ticket=r; render(); }).catch(e=>toast(errOf(e),'bad')); };
A.cxTkSave = () => { const k=CX.ticket; const b={status:$('#cxTkSt').value,priority:$('#cxTkPr').value}; const as=$('#cxTkAs').value.trim(); if(as) b.assignee=as;
  api(`/connect/tickets/${k.id}`,{method:'PATCH',body:b}).then(()=>api('/connect/tickets/'+k.id)).then(r=>{ CX.ticket=r; CX.queue=null; toast('Mentve.'); render(); }).catch(e=>toast(errOf(e),'bad')); };
A.cxTkMine = el => api(`/connect/tickets/${CX.ticket.id}`,{method:'PATCH',body:{status:el.dataset.k}}).then(()=>api('/connect/tickets/'+CX.ticket.id)).then(r=>{ CX.ticket=r; render(); }).catch(e=>toast(errOf(e),'bad'));

/* ================= WHITELIST INTERJÚKÖZPONT (interjúztatói oldal) ================= */
PAGES_LIVE.interju = () => {
  if(!cxNeed()) return hero('Whitelist interjú','Betöltés…')+loading();
  if(!cxCan('whitelist.interview')) return hero('Whitelist interjú','Nincs interjúztatói jogosultságod.')+'<div class="panel empty">Csak whitelist-interjúztatóknak.</div>';
  if(!CX.ivBoard){ if(!CX._ivl){ CX._ivl=1; api('/connect/interview/board').then(r=>{ CX.ivBoard=r; }).catch(e=>toast(errOf(e),'bad')).finally(()=>{ CX._ivl=0; render(); }); } return hero('Whitelist interjú','Betöltés…')+loading(); }
  const b=CX.ivBoard;
  return hero('Whitelist interjúközpont','Időpontok, váróterem, privát interjúszoba (felvétel NINCS), értékelés és döntés.',`<button class="btn gold" data-a="cxIvSlots">${I('plus')}Időpontok meghirdetése</button><button class="btn" data-a="cxIvRe">${I('refresh')}Frissítés</button>`)
  +`<div class="panel">${tbl3(['Időpont','Interjúztató','Jelentkező','Állapot',''],b.slots.map(s=>`<tr><td class="nw">${dt(s.startsAt)} <small>(${s.durationMin} p)</small></td><td>${esc(s.interviewer&&s.interviewer.name)}</td><td>${s.applicant?esc(s.applicant.name):'—'}${s.waiting?' '+tg(['VÁRÓTEREMBEN','g']):''}</td><td>${tg({OPEN:['Szabad',''],BOOKED:['Foglalt','b'],DONE:['Lezárva','g']}[s.status]||[s.status,''])}${s.result?' '+tg([s.result,s.result==='PASSED'?'g':'r']):''}</td>
      <td class="nw">${s.applicationId?`<button class="btn sm" data-a="cxIvSheet" data-id="${s.applicationId}">Adatlap</button> `:''}${s.status==='BOOKED'?`<button class="btn sm gold" data-a="cxIvOpen" data-id="${s.id}">${I('headset')}Interjú indítása</button>`:''}${s.interviewId&&!s.result?` <button class="btn sm" data-a="cxIvEval" data-id="${s.interviewId}">Értékelés</button>`:''}</td></tr>`),'Nincs meghirdetett időpont.')}</div>
  <div class="panel mt"><div class="ph">${I('clock','gi')} Időpontra váró jelentkezők</div>${tbl3(['Jelentkező','Vizsga','Mióta',''],b.awaitingBooking.map(a=>`<tr><td>${esc(a.applicant&&a.applicant.name)}</td><td>${a.examScore??'—'}%</td><td>${dt(a.since)}</td><td><button class="btn sm" data-a="cxIvSheet" data-id="${a.applicationId}">Adatlap</button></td></tr>`),'Nincs várakozó jelentkező.')}</div>`;
};
A.cxIvRe = () => { CX.ivBoard=null; render(); };
A.cxIvSlots = () => form3('Interjúidőpontok', fI('s','Első időpont','','type="datetime-local"')+fI('n','Darabszám','4','inputmode="numeric"')+fI('d','Időtartam (perc)','20','inputmode="numeric"'), 'Meghirdetés', async f=>{ const r=await api('/connect/interview/slots',{method:'POST',body:{startsAt:new Date(f.s).toISOString(),count:parseAmt(f.n)||1,durationMin:parseAmt(f.d)||20}}); CX.ivBoard=null; render(); return `${r.created.length} időpont meghirdetve.`; },'cal');
A.cxIvSheet = el => api('/connect/interview/applications/'+el.dataset.id).then(a=>modal('Jelentkezői adatlap', `<div class="row">Jelentkező<b>${esc(a.applicant&&a.applicant.name)}</b></div><div class="row">Szabályzati vizsga<b>${a.examScore??'—'}%</b></div>
  <div class="sec-t">RP tapasztalat</div><div class="cx-text">${esc(a.rpExperience)}</div><div class="sec-t">Karakterkoncepció</div><div class="cx-text">${esc(a.characterConcept)}</div><div class="sec-t">Motiváció</div><div class="cx-text">${esc(a.motivation)}</div>
  ${a.previousApplications.length?`<div class="sec-t">Korábbi jelentkezések</div>${a.previousApplications.map(p=>`<div class="row">${dt(p.created_at)}<b>${esc(p.status)} ${esc(p.review_note||'')}</b></div>`).join('')}`:''}`,[{t:'Bezárás',fn:()=>true}],{icon:'user',wide:true})).catch(e=>toast(errOf(e),'bad'));
A.cxIvOpen = el => api(`/connect/interview/slots/${el.dataset.id}/open`,{method:'POST',body:{}}).then(r=>{ CX.ivBoard=null; render(); return cxVoiceJoin(r.room); }).catch(e=>toast(e.code==='VOICE_UNAVAILABLE'?'Az interjú megnyílt, de a hangszolgáltatás nincs beállítva.':errOf(e),'bad'));
A.cxIvEval = el => form3('Interjú értékelése', ['szabalyismeret','rp_kepesseg','kommunikacio','karakterkoncepcio'].map(k=>fI(k,{szabalyismeret:'Szabályismeret (0–10)',rp_kepesseg:'RP képesség (0–10)',kommunikacio:'Kommunikáció (0–10)',karakterkoncepcio:'Karakterkoncepció (0–10)'}[k],'','inputmode="numeric"')).join('')
  +fS('res','Döntés',[['PASSED','Elfogadva – felvétel'],['FAILED','Elutasítva (újrapróbálkozhat)'],['NO_SHOW','Nem jelent meg']],'PASSED')+`<label class="fl">Értékelés (a jelentkező elutasításkor látja)</label><textarea class="inp" name="notes" rows="4"></textarea>`, 'Döntés rögzítése',
  async f=>{ await api(`/connect/interview/${el.dataset.id}/evaluate`,{method:'POST',body:{scores:{szabalyismeret:+f.szabalyismeret||0,rp_kepesseg:+f.rp_kepesseg||0,kommunikacio:+f.kommunikacio||0,karakterkoncepcio:+f.karakterkoncepcio||0},notes:f.notes||'',result:f.res}}); await cxVoiceLeave(true); CX.ivBoard=null; render(); return 'Döntés rögzítve – a jelentkező értesítést kapott.'; },'check',true);

/* ---------- jelentkező: interjúfoglalás a whitelist-nézetben ---------- */
async function cxIvApplicant(){
  let s; try{ s=await api('/connect/interview/status'); }catch(e){ return ''; }
  if(!s.application||s.application.status!=='INTERVIEW') return '';
  const b=s.booking;
  if(b&&b.status==='BOOKED') return `<div class="panel" style="margin:10px 0;text-align:left"><div class="pb" style="padding-top:12px"><b>Foglalt interjúidőpont</b><div class="hint" style="margin:4px 0">${dt(b.startsAt)} · ${b.durationMin} perc · a beszélgetést nem rögzítjük</div>
    ${b.room?`<button class="btn gold blk" data-a="cxIvJoin" data-id="${b.room}">${I('headset')}Belépés az interjúszobába</button>`:b.waiting?`<span class="tag g">${I('check')}A váróteremben vagy – az interjúztató hamarosan indítja az interjút</span>`:`<button class="btn gold blk" data-a="cxIvReady">${I('clock')}Belépés a váróterembe</button>`}
    <button class="btn blk" style="margin-top:6px" data-a="cxIvCancel">${I('x')}Időpont lemondása</button></div></div>`;
  return `<div class="panel" style="margin:10px 0;text-align:left"><div class="pb" style="padding-top:12px"><b>Válassz interjúidőpontot</b><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">${s.freeSlots.map(x=>`<button class="btn sm" data-a="cxIvBook" data-id="${x.id}">${dt(x.startsAt)}</button>`).join('')||'<span class="hint">Jelenleg nincs szabad időpont – nézz vissza később.</span>'}</div></div></div>`;
}
A.cxIvBook = el => api('/connect/interview/book',{method:'POST',body:{slotId:el.dataset.id}}).then(()=>{ toast('Időpont lefoglalva – értesítést küldtünk.'); wlView(); }).catch(e=>toast(errOf(e),'bad'));
A.cxIvCancel = () => api('/connect/interview/cancel',{method:'POST',body:{}}).then(()=>{ toast('Lemondva.'); wlView(); }).catch(e=>toast(errOf(e),'bad'));
A.cxIvReady = () => api('/connect/interview/ready',{method:'POST',body:{}}).then(()=>{ toast('A váróteremben vagy.'); wlView(); }).catch(e=>toast(errOf(e),'bad'));
A.cxIvJoin = el => cxVoiceJoin(el.dataset.id).catch(e=>toast(e.code==='VOICE_UNAVAILABLE'?'A hangszolgáltatás nincs beállítva ezen a szerveren.':errOf(e),'bad'));

/* ================= OWNER / MODERÁCIÓ – Connect fülek ================= */
async function cx5Load(d){ const [o,s]=await Promise.all([api('/owner/connect'),api('/owner/connect/stats')]); d.cxo=o; d.cxs=s;
  d.cxinv=await api('/connect/mod/investigations').catch(()=>({items:[]})); }
async function cxModLoad(d){ const [r,a,inv]=await Promise.all([api('/connect/mod/reports'),api('/connect/mod/actions'),api('/connect/mod/investigations')]); d.cxr=r; d.cxa=a; d.cxinv=inv; d.cxlog=await api('/connect/mod/log').catch(()=>null); }
const mb=v=>{ v=Number(v||0); return v>1073741824?(v/1073741824).toFixed(2)+' GB':v>1048576?(v/1048576).toFixed(1)+' MB':Math.round(v/1024)+' KB'; };
function cx5Body(d){ if(!d.cxo) return loading(); const s=d.cxs, o=d.cxo, sv=s.services;
  const ok=b=>tg(b?['működik','g']:['HIBA','r']);
  return `<div class="grid g4">${stat('users','Online felhasználók',s.onlineUsers,`${s.users} regisztrált`)+stat('route','WebSocket-kapcsolatok',s.wsConnections,`${s.wsWorkers} worker`)+stat('msg','Üzenetek (24 óra)',s.messages_24h,`${s.messages} összesen`)+stat('headset','Hangkommunikáció',s.voice_active,`${s.voice_rooms_active} aktív szoba · ${s.voice_joins_24h} belépés/24 óra`)}</div>
  <div class="grid g4 mt">${stat('box','Tárhely',mb(s.storage_bytes),`${s.files} fájl`)+stat('download','Sávszélesség (fájlok)',`↑ ${mb(s.bandwidth.uploadBytes)}`,`↓ ${mb(s.bandwidth.downloadBytes)}`)+stat('ticket','Nyitott ticketek',s.open_tickets,`${s.open_reports} nyitott jelentés`)+stat('shield','Szankciók (7 nap)',s.sanctions_week,`${s.posts_week} bejegyzés/7 nap`)}</div>
  <div class="panel mt"><div class="ph">${I('check','gi')} Szolgáltatások állapota</div><div class="pb"><div class="row">Adatbázis<b>${ok(sv.database)}</b></div><div class="row">Redis (valós idejű szétosztás)<b>${ok(sv.redis)}</b></div><div class="row">Fájltároló<b>${ok(sv.uploads)}</b></div>
    <div class="row">LiveKit (hang / videó)<b>${sv.livekit.configured?ok(sv.livekit.reachable):tg(['nincs beállítva – ELLENŐRIZETLEN','o'])}</b></div><div class="hint">${esc(s.bandwidth.note)}</div></div></div>
  <div class="panel mt"><div class="ph">${I('msg','gi')} Csatornák <button class="btn sm gold" style="margin-left:auto" data-a="cx5Ch">${I('plus')}Új csatorna</button> <button class="btn sm" data-a="cx5Cat">${I('plus')}Kategória</button></div>${tbl3(['Azonosító','Név','Típus','Jelleg','Hozzáférés','Írás','>Üzenet/7 nap',''],o.channels.map(c=>`<tr><td>${c.id}</td><td>#${esc(c.name)}${c.archived?' '+tg(['archív','']):''}</td><td>${esc(c.kind)}</td><td>${cxScopeTag(c.scope)}</td><td><small>${esc(c.ownerType==='COMMUNITY'?[c.requiredPerm,c.requiredRoleMin&&('≥'+c.requiredRoleMin),c.minRankLevel?'rang≥'+c.minRankLevel:''].filter(Boolean).join(', ')||'mindenki':c.ownerType+' '+(c.ownerRef||''))}</small></td><td><small>${esc(c.writePerm||'—')}</small></td><td class="r">${c.messagesWeek}</td><td>${c.ownerType==='COMMUNITY'?`<button class="btn sm" data-a="cx5Ch" data-id="${c.id}">Szerk.</button>`:''}</td></tr>`))}</div>
  <div class="grid g2 mt"><div class="panel"><div class="ph">${I('headset','gi')} Hangszobák <button class="btn sm gold" style="margin-left:auto" data-a="cx5Vr">${I('plus')}Új</button></div>${tbl3(['Azonosító','Név','Típus','Max','Videó / képernyő',''],o.voiceRooms.map(r=>`<tr><td>${r.id}</td><td>${esc(r.name)}${r.archived?' '+tg(['archív','']):''}</td><td>${esc(r.kind)}</td><td>${r.maxParticipants}</td><td>${r.allowVideo?'✓':'–'} / ${r.allowScreen?'✓':'–'}</td><td>${r.kind!=='FACTION'?`<button class="btn sm" data-a="cx5Vr" data-id="${r.id}">Szerk.</button>`:''}</td></tr>`))}</div>
    <div class="panel"><div class="ph">${I('star','gi')} Közösségi rangok és jelvények <button class="btn sm gold" style="margin-left:auto" data-a="cx5Rank">${I('plus')}Rang</button> <button class="btn sm" data-a="cx5Assign">Kiosztás</button></div>${tbl3(['Szint','Kód','Név'],o.ranks.map(r=>`<tr><td>${r.level}</td><td>${esc(r.code)}</td><td style="color:${esc(r.color)}">${esc(r.name)}</td></tr>`))}<div class="pb">${o.badges.map(b=>`<span class="tag y">${I(b.icon)}${esc(b.name)}</span>`).join(' ')}</div></div></div>
  ${cxInvHtml(d)}`;
}
function cxInvHtml(d){ if(!d.cxinv||!d.cxinv.items.length) return ''; return `<div class="panel mt"><div class="ph">${I('lock','gi')} Privátüzenet-vizsgálatok (négy szem elve)</div>${tbl3(['Azonosító','Csatorna','Indoklás','Kérelmező','Jóváhagyó','Állapot',''],d.cxinv.items.map(i=>`<tr><td>${i.id}</td><td>${i.channel}</td><td><small>${esc(i.reason)}</small></td><td>${esc(i.requester&&i.requester.name)}</td><td>${esc(i.approver?i.approver.name:'—')}</td><td>${esc(i.status)}</td>
  <td class="nw">${i.status==='REQUESTED'&&cxCan('connect.investigate')&&!i.mine?`<button class="btn sm gold" data-a="cx5Inv" data-id="${i.id}" data-k="1">Jóváhagyás</button> <button class="btn sm" data-a="cx5Inv" data-id="${i.id}" data-k="0">Elutasítás</button>`:''}${i.status==='APPROVED'&&i.mine?`<button class="btn sm" data-a="cx5InvRead" data-id="${i.id}">Olvasás (naplózva)</button>`:''}</td></tr>`))}</div>`; }
function cxModBody(d){ if(!d.cxr) return loading();
  return `<div class="hint" style="margin-bottom:10px">Minden moderátori lépés indoklással, a megváltoztathatatlan moderációs naplóba kerül. Privát üzenethez csak jóváhagyott vizsgálattal lehet hozzáférni.</div>
  <div class="panel"><div class="ph">${I('flag','gi')} Nyitott jelentések</div>${tbl3(['Azonosító','Kategória','Jelentő','Jelentett','Tartalom','Indok',''],d.cxr.items.map(r=>`<tr><td>${r.id}</td><td>${esc(r.category)}</td><td>${esc(r.reporter&&r.reporter.name)}</td><td>${esc(r.target&&r.target.name)}</td><td><small>${esc((r.snapshot&&r.snapshot.content)||'')}</small></td><td><small>${esc(r.reason)}</small></td>
    <td class="nw"><button class="btn sm" data-a="cx5Rep" data-id="${r.id}" data-k="ACTIONED">Intézkedtem</button> <button class="btn sm" data-a="cx5Rep" data-id="${r.id}" data-k="DISMISSED">Elvetés</button>${r.target?` <button class="btn sm red" data-a="cxSanction" data-id="${r.target.id}">Szankció</button>`:''}${r.snapshot&&r.snapshot.channel&&r.snapshot.channel.startsWith('CH')?` <button class="btn sm" data-a="cx5InvReq" data-id="${r.snapshot.channel}" data-k="${r.id}">Vizsgálat kérése</button>`:''}</td></tr>`),'Nincs nyitott jelentés.')}</div>
  <div class="panel mt"><div class="ph">${I('shield','gi')} Szankciók</div>${tbl3(['Azonosító','Típus','Felhasználó','Moderátor','Indok','Lejár','Állapot',''],d.cxa.items.map(a=>`<tr><td>${a.id}</td><td>${esc(a.kind)}</td><td>${esc(a.target&&a.target.name)}</td><td>${esc(a.actor&&a.actor.name)}</td><td><small>${esc(a.reason)}</small></td><td>${a.expiresAt?dt(a.expiresAt):'—'}</td><td>${a.active?tg(['aktív','r']):tg(['lejárt/visszavont',''])}</td><td>${a.active&&['MUTE','RESTRICT','CHAT_BAN'].includes(a.kind)?`<button class="btn sm" data-a="cx5Revoke" data-id="${a.id}">Visszavonás</button>`:''}</td></tr>`))}</div>
  ${cxInvHtml(d)}
  ${d.cxlog?`<div class="panel mt"><div class="ph">${I('list','gi')} Moderációs napló</div>${tbl3(['Időpont','Moderátor','Művelet','Cél','Részletek'],d.cxlog.items.slice(0,100).map(l=>`<tr><td class="nw">${dt(l.at)}</td><td>${esc(l.actor)}</td><td>${esc(l.action)}</td><td>${esc(l.targetId||'')}</td><td><small>${esc(JSON.stringify(l.data).slice(0,140))}</small></td></tr>`))}</div>`:''}`;
}
const cx5Do = async (p,b,m) => { await api(p,{method:'POST',body:b}); ADM.data.cxo=null; ADM.data.cxr=null; await admLoad(); return m; };
A.cx5Ch = el => { const c=el.dataset.id?ADM.data.cxo.channels.find(x=>x.id===el.dataset.id):null; const cats=ADM.data.cxo.categories.filter(k=>k.owner_type==='COMMUNITY');
  form3(c?`Csatorna – #${c.name}`:'Új csatorna', fI('n','Név',c?c.name:'')+fI('t','Téma',c?'':'')+(c?'':fS('k','Típus',[['TEXT','Szöveges'],['ANNOUNCEMENT','Közlemény']],'TEXT')+fS('sc','Jelleg',[['OOC','Közösségi (OOC)'],['IC','Játékbeli (IC)']],'OOC'))
    +fS('cat','Kategória',[['','—'],...cats.map(k=>[String(k.id),k.name])],c?String(c.categoryId||''):'')+fI('rp','Olvasási jogosultság (pl. whitelist.review; üres = mindenki)',c&&c.requiredPerm||'')+fS('rr','Minimális szerepkör',[['','—'],...ADM.data.cxo.roles.map(r=>[r,ROLE_HU[r]||r])],c&&c.requiredRoleMin||'')
    +fI('wp','Írási jogosultság (pl. connect.manage)',c&&c.writePerm||'')+fI('ml','Min. közösségi rangszint',c?c.minRankLevel:'0','inputmode="numeric"')+fI('sm','Lassított mód (mp)',c?c.slowModeSec:'0','inputmode="numeric"')+fI('rd','Adatmegőrzés (nap, üres = általános)',c&&c.retentionDays||'','inputmode="numeric"')
    +(c?`<label class="chk"><input type="checkbox" name="ar" ${c.archived?'checked':''}>Archivált (csak olvasható)</label>`:'')+reason3, 'Mentés',
    async f=>cx5Do('/owner/connect/channels',{id:c?c.id:undefined,name:f.n,topic:f.t,kind:f.k,scope:f.sc,categoryId:f.cat?+f.cat:undefined,requiredPerm:f.rp||null,requiredRoleMin:f.rr||null,writePerm:f.wp||null,minRankLevel:parseAmt(f.ml),slowModeSec:parseAmt(f.sm),retentionDays:f.rd?parseAmt(f.rd):null,archived:!!f.ar,reason:f.reason},'Mentve (auditálva).'),'msg',true); };
A.cx5Cat = () => form3('Új kategória', fI('n','Név','')+fS('sc','Jelleg',[['OOC','OOC'],['IC','IC']],'OOC')+reason3, 'Létrehozás', async f=>cx5Do('/owner/connect/categories',{name:f.n,scope:f.sc,reason:f.reason},'Létrehozva.'),'layers');
A.cx5Vr = el => { const r=el.dataset.id?ADM.data.cxo.voiceRooms.find(x=>x.id===el.dataset.id):null;
  form3(r?`Hangszoba – ${r.name}`:'Új hangszoba', fI('n','Név',r?r.name:'')+(r?'':fS('k','Típus',[['PUBLIC','Nyilvános'],['PRIVATE','Privát (tagsággal)']],'PUBLIC')+fS('sc','Jelleg',[['OOC','OOC'],['IC','IC']],'OOC'))+fI('m','Max. résztvevő',r?r.maxParticipants:'25','inputmode="numeric"')
    +`<label class="chk"><input type="checkbox" name="v" ${!r||r.allowVideo?'checked':''}>Videó engedélyezve</label><label class="chk"><input type="checkbox" name="s" ${!r||r.allowScreen?'checked':''}>Képernyőmegosztás engedélyezve</label>`+fI('rp','Belépési jogosultság (üres = mindenki)',r&&r.requiredPerm||'')+fI('ml','Min. rangszint',r?r.minRankLevel:'0','inputmode="numeric"')
    +(r?`<label class="chk"><input type="checkbox" name="ar" ${r.archived?'checked':''}>Archivált</label>`:'')+reason3, 'Mentés',
    async f=>cx5Do('/owner/connect/voice-rooms',{id:r?r.id:undefined,name:f.n,kind:f.k,scope:f.sc,maxParticipants:parseAmt(f.m),allowVideo:!!f.v,allowScreen:!!f.s,requiredPerm:f.rp||null,minRankLevel:parseAmt(f.ml),archived:!!f.ar,reason:f.reason},'Mentve.'),'headset',true); };
A.cx5Rank = () => form3('Közösségi rang', fI('c','Kód (NAGYBETŰ)','')+fI('n','Név','')+fI('l','Szint (0–100)','10','inputmode="numeric"')+fI('col','Szín (#RRGGBB)','#d8ad56')+reason3, 'Mentés', async f=>cx5Do('/owner/connect/ranks',{code:f.c.trim().toUpperCase(),name:f.n,level:parseAmt(f.l),color:f.col,reason:f.reason},'Mentve.'),'star');
A.cx5Assign = () => form3('Rang / jelvény kiosztása', fI('u','Felhasználónév','')+fS('r','Rang',[['','— (nem változik)'],...ADM.data.cxo.ranks.map(r=>[String(r.id),r.name])],'')+fS('b','Jelvény',[['','— (nincs)'],...ADM.data.cxo.badges.map(b=>[b.code,b.name])],'')+reason3, 'Mentés',
  async f=>{ const s=await api('/connect/users/search?q='+encodeURIComponent(f.u)); const u=s.items.find(x=>x.username.toLowerCase()===f.u.toLowerCase().trim()); if(!u) throw new Error('Nincs ilyen felhasználó.');
    if(f.r) await api('/owner/connect/ranks/assign',{method:'POST',body:{userId:u.id,rankId:+f.r,reason:f.reason}}); if(f.b) await api('/owner/connect/badges',{method:'POST',body:{userId:u.id,code:f.b,on:true,reason:f.reason}}); ADM.data.cxo=null; await admLoad(); return 'Kiosztva (auditálva).'; },'star');
A.cx5Rep = el => form3('Jelentés lezárása', fI('n','Megjegyzés',''), 'Mentés', async f=>cx5Do(`/connect/mod/reports/${el.dataset.id}`,{status:el.dataset.k,note:f.n||undefined},'Mentve.'),'flag');
A.cx5Revoke = el => form3('Szankció visszavonása', reason3, 'Visszavonás', async f=>cx5Do(`/connect/mod/sanctions/${el.dataset.id}/revoke`,{reason:f.reason},'Visszavonva.'),'unlock');
A.cx5InvReq = el => form3('Privátüzenet-vizsgálat kérése', `<div class="hint">A kérelmet egy MÁSIK, erre jogosult vezető hagyja jóvá; a hozzáférés 24 órás, csak a tiéd, és minden olvasás naplózott.</div><label class="fl">Részletes indoklás (min. 20 karakter)</label><textarea class="inp" name="r" rows="4"></textarea>`, 'Kérelem', async f=>cx5Do('/connect/mod/investigations',{channel:el.dataset.id,reportId:el.dataset.k,reason:f.r},'Kérelem rögzítve – jóváhagyásra vár.'),'lock');
A.cx5Inv = el => form3(el.dataset.k==='1'?'Vizsgálat jóváhagyása':'Vizsgálat elutasítása', fI('n','Indoklás',''), 'Döntés', async f=>cx5Do(`/connect/mod/investigations/${el.dataset.id}/decide`,{approve:el.dataset.k==='1',note:f.n},'Döntés rögzítve.'),'lock');
A.cx5InvRead = el => api(`/connect/mod/investigations/${el.dataset.id}/messages`).then(r=>modal(`Vizsgálat ${esc(r.investigation)} – ${esc(r.channel)}`, `<div class="notice-f">${I('info')} Ez a megtekintés naplózásra került. Hozzáférés lejár: ${dt(r.expiresAt)}</div>`+r.items.map(m=>`<div class="cx-quote" style="margin-bottom:6px"><b>${esc(m.author.name)}</b> <small>${dt(m.createdAt)}</small><div>${m.deleted?'<i>törölt üzenet</i>':esc(m.content)}</div></div>`).join(''),[{t:'Bezárás',fn:()=>true}],{icon:'lock',wide:true})).catch(e=>toast(errOf(e),'bad'));

/* ---------- élő mód: harang és levél ikon a Connectből; WebSocket indítása ---------- */
{ const _bell=A.bell; A.bell = () => { if(!(LIVE.on&&LIVE.me)) return _bell(); const d=$('#ddBell'); const o=d.classList.contains('open'); closeDD(); if(o) return;
    const n=CX.notif||{items:[],unread:0};
    d.innerHTML=`<div class="ddh">Értesítések ${n.unread?`<span class="cnt" style="margin-left:8px">${n.unread}</span>`:''}<button data-a="cxReadAll">Mind olvasott</button></div><div class="ddb">${n.items.slice(0,12).map(x=>`<a class="ni ${x.read?'':'unread'}" href="${esc(x.link||'#fooldal')}" style="display:block;padding:9px 12px;border-bottom:1px solid rgba(255,255,255,.05)"><b style="display:block;font-size:13px">${esc(x.title)}</b><small class="hint" style="margin:0">${esc(x.body||'')} · ${dt(x.createdAt)}</small></a>`).join('')||'<div class="empty">Nincs értesítés</div>'}</div>`;
    d.classList.add('open'); };
  A.cxReadAll = () => api('/connect/notifications/read',{method:'POST',body:{}}).then(()=>{ if(CX.notif){ CX.notif.items.forEach(x=>x.read=true); CX.notif.unread=0; } cxBadges(); closeDD(); });
  const _mail=A.mail; A.mail = () => { if(!(LIVE.on&&LIVE.me)) return _mail(); closeDD(); location.hash='#connect'; };
  const _upd=updBadge; updBadge = function(){ if(LIVE.on&&LIVE.me) return cxBadges(); return _upd(); };
}
setInterval(()=>{ if(LIVE.on&&LIVE.me&&LIVE.token&&!CX.ws){ if(!CX.boot) cxLoad().then(()=>cxConnect()).catch(()=>null); else cxConnect(); } },3000);
if('serviceWorker' in navigator && location.protocol!=='file:') navigator.serviceWorker.register('/sw.js').catch(()=>null);

/* ---------------- CLOCK & BOOT ---------------- */
function clock(){ const n=new Date(gnow()); $('#cdate').textContent=`${n.getFullYear()}.${p2(n.getMonth()+1)}.${p2(n.getDate())}. (${WD[n.getDay()]})`; $('#ctime').textContent=fTime(gnow()); }
$('#avTop').style.backgroundImage=`url(${IMG.portrait})`;
$('#logoImg').src=IMG.logo; $('#parlImg').src=IMG.parl;
$('#meName').textContent=S.player.name;
clock(); setInterval(clock,1000);
liveBoot();
})();
