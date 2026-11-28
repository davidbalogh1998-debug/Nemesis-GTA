# Tesztjelentés – CORE ENGINE 6.0-dev (NEMESIS LIFE + CORE 5.1)

Dátum: 2026-11-28 · Ág: `core-6.0-dev` · Verzió: `6.0.0-dev`
Környezet: 2 vCPU, 8 GB RAM, PostgreSQL 16, Redis 7, Node 22, ClamAV 1.5.4 (`clamd`, saját EICAR-adatbázissal), Chrome, WebKitGTK 2.4x.
**Docker és LiveKit nem érhető el** ebben a környezetben.

## 1. Összefoglaló

| Terület | Eredmény |
|---|---|
| Automatikus tesztek | **168 / 168 sikeres** (130 korábbi + 11 CORE 5.1 + 27 LIFE), 11 tesztcsomag |
| Böngészős elfogadás (18. pont, 15 lépés) | **15 / 15 PASS**, Chrome, a valódi webes felületen kattintva |
| Vegyes terhelés, 300 egyidejű felhasználó, 60 mp | **0 hiba** (16 818 kérés), p50 106 / p95 1 827 / p99 2 399 ms, főkönyv hibátlan |
| Böngészőkompatibilitás | Chrome: PASS · WebKitGTK: 16/16 PASS · Firefox, Edge, Safari: **nem tesztelve** |
| Hang / videó / telefonos hanghívás | **NEM TESZTELVE** – nincs LiveKit |
| Docker Compose | **NEM TESZTELVE** – nincs Docker |

## 2. Automatikus tesztek (`cd apps/api && npx jest --runInBand`)

| Csomag | Tesztek | Eredmény |
|---|---|---|
| korábbi 9 csomag (core, core31, property, economy, gov, core41, security, unit, connect) | 130 | ✅ mind sikeres – **egyik régi teszt sem módosult** |
| `core51.e2e.spec.ts` | 11 | ✅ (a ClamAV-tesztek valódi `clamd`-vel futottak) |
| `life.e2e.spec.ts` | 27 | ✅ |
| **Összesen** | **168** | ✅ |

A 6.0 fejlesztése közben **két régi teszt jelezte** a LIFE hibáját (mindkettő a kódban javítva, a teszt változatlan):
`unit.spec` – a `utility_water_price_m3` beállításkulcs nem felelt meg a kulcsszabálynak (→ `utility_water_price_kobmeter`);
`core31.e2e` – a közüzemi terhelés kikapcsolt automatikus terhelésnél is tervezve volt (→ csak mindkét kapcsoló esetén, nem visszamenőleg).

### A 17. pont tesztlistájának lefedése (`life.e2e.spec.ts`)

| Követelmény | Teszt(ek) |
|---|---|
| tárgyfogyasztás | „tárgyfogyasztás: a megvásárolt étel ténylegesen levonásra kerül…” |
| dupla fogyasztás | azonos kulcs 5× párhuzamosan → egyszer hat; 3 darabra 8 párhuzamos kérés → pontosan 3 |
| éhség / szomjúság | online idő alatti csökkenés a beállított ütemben; alsó határ |
| kijelentkezett karakter védelme | 48 óra távollét után változatlan; csak az online szakasz számít |
| sérülések | Mock Adapter `DAMAGE` (idempotens, éles fiókon elutasítva); vérzés → eszméletvesztés → EMS |
| gyógyulás | mentős újraélesztés, munkaképtelenség, gyógyulás ütemezve; kórház vagyonvesztés nélkül; elsősegély |
| képességfejlődés | ellenőrzött XP, ismétlési csökkentés, egyediség, napi plafon, nincs kliens-XP |
| AFK-farmolás | `TOO_EARLY`, `COOLDOWN`, `BUSY` |
| oktatási jogosultságok | képesítés nélkül `REQUIREMENTS`; képzés → óra (`TOO_SOON`) → vizsga → aláírt bizonyítvány → jelentkezés; több bizonyítvány; lejárat és megújítás; tulajdonosi kapcsoló |
| bútorok tulajdonjoga | idegen ingatlanba nem; párhuzamos házhozszállítás egyszer; lakótárs bútora az övé marad; vendég nem rendez be; széfjog |
| ruházat | vásárlás, felvétel, szett, egyenruha csak tagnak, átadott ruha lekerül, nincs kitalált modell |
| telefon tulajdonjoga | átadás után az új birtokos használja; SIM-letiltás; pótlás megtartott számmal |
| IC/OOC adatszivárgás | SMS WS-eseményben és kapcsolatlistában nincs OOC név, e-mail, felhasználó-azonosító; IC kapcsolat nem hoz létre OOC barátságot |
| jogosulatlan interakció | ismeretlen kód, hiányzó tárgy, idegen ingatlan, nem létező jármű, kikapcsolt modul, játékos nem kapcsolhat modult |
| hírnév-manipuláció | csak résztvevő, egyszer, alt-karakter és önértékelés tiltva, kölcsönös értékelés 0 súllyal, bizalmas bűnözői megítélés |
| párhuzamos műveletek | fogyasztás (5×, ill. 8× párhuzamos), SMS (3× párhuzamos azonos kliensazonosítóval → 1 üzenet), bútorvásárlás (3× párhuzamos azonos kulccsal → 1 bútor); ismételt beiratkozás elutasítva |
| újraindítás utáni megmaradás | új alkalmazáspéldány után minden LIFE-adat változatlan |
| modulok közötti kompatibilitás | SDK: semver, körkörös függőség, séma; függő modul nem kapcsolható ki; tervezett modul nem kapcsolható be; főkönyv-ellenőrzés modulműveletek után |
| (további) | végleges halál négy szem elvével és hagyatékkal; eszközkatalógus: igazolatlan hivatkozás elutasítva |

## 3. Böngészős elfogadási teszt (18. pont)

Futtatás: `scripts/acceptance-6.0/reset.sh` (csak dev adatbázis) → `node scripts/acceptance-6.0/accept.js`.
Két valódi felhasználó (vevo1 = „Kiss Anna”, teszt-fiók; vevo2 = „Nagy Péter”, mentőorvos), Chrome, 1440×900. Képernyőképek: [`screens6/`](screens6/).
Nyers eredmény: [`meresek/elfogadas-6.0.json`](meresek/elfogadas-6.0.json).

| # | Lépés | Eredmény | Mérés / megjegyzés |
|---|---|---|---|
| 1 | Étel vásárlása és elfogyasztása | ✅ PASS | jóllakottság 55 → 73 |
| 2 | Ivás és pihenés | ✅ PASS | hidratáltság 48 → 78; fáradtság 45 → 30; a pihenés **valós 30 mp** szerveroldali időtartam |
| 3 | Sérülés a Mock Adapterrel | ✅ PASS | HMAC-aláírt `DAMAGE` esemény → vérző sebesülés, életerő 84 |
| 4 | Orvosi ellátás | ✅ PASS | a mentőorvos (szolgálatban, Mentőszolgálat) a webes felületen látta el |
| 5 | Képességek fejlesztése | ✅ PASS | edzés (valós 45 mp) → Erőnlét XP nőtt; ismételt futásnál az ismétlési csökkentés látható |
| 6 | Beiratkozás képzésre | ✅ PASS | Autószerelő-képzés, tandíj a főkönyvön |
| 7 | Szakmai vizsga | ✅ PASS | 4 tanóra + vizsga → `BIZ-…` bizonyítvány, `NRP-SZB-…` okmány, nyilvános ellenőrzés: érvényes |
| 8 | Ruha vásárlása | ✅ PASS | `NMS-CL-00001` felvéve; játékbeli modell: nincs (nem igazolt) |
| 9 | Bútor vásárlása | ✅ PASS | franciaágy házhozszállítással, tulajdonos: a vásárló |
| 10 | Kapcsolat egy másik karakterrel | ✅ PASS | IC barát – kérelem A-tól, elfogadás B felületén |
| 11 | Telefon vásárlása | ✅ PASS | mindkét fél: telefon + SIM + behelyezés, `+36 99 …` számok |
| 12 | IC üzenet | ✅ PASS | valós idejű értesítés B felületén (WebSocket); OOC felhasználónév nem szerepel |
| 13 | NFt átutalás telefonon | ✅ PASS | mobilbank, B egyenlege pontosan +12 500 NFt |
| 14 | Biztonságos kijelentkezés és visszatérés | ✅ PASS | 15 mp kijelentkezve: az életállapot pontosan változatlan |
| 15 | Szerver-újraindítás után minden adat változatlan | ✅ PASS | az API-folyamat leállítva és újraindítva; 11 adatcsoport összevetve |

**Az elfogadási tesztben jelölt eltérés a valós játékmenettől:** a tanórák közti minimális szünetet (alap: 10 perc) a tulajdonos
auditált katalógusmódosítással 0 percre állította az autószerelő-képzésnél, hogy a teszt percek alatt lefusson. Minden más időtartam
(pihenés, edzés) valós időben telt el; adatbázisban semmi nem lett „előretekerve”.

**A futtatás közben talált és javított hibák:**
- a beiratkozás állapota `ENROLLED`, a felület `ACTIVE`-ot várt → a tanóra gomb nem jelent meg (javítva);
- egy karakternek nem lehetett két különböző szakmai bizonyítványa (`documents_one_valid` egyediség) → `0015_doc_subject.sql` + regressziós teszt;
- a bizonyítványok lejárata nem volt kezelve → LIFE-ütem + teszt;
- oldalváltáskor elavult adat maradhatott a LIFE-oldalakon → oldalra lépéskor friss lekérdezés.

Böngészőkonzol: a 15. lépés szándékos szerver-újraindítása alatt 5 „WebSocket connection failed” üzenet (a kliens utána újracsatlakozott); más hiba nem volt.

## 4. Vegyes terheléses teszt – 300 egyidejű felhasználó

Futtatás: `node dist/loadtest/life.js 300 60` · API: 2 worker · a terhelésgenerátor **ugyanazon a 2 magos gépen** fut. Nyers kimenet:
[`meresek/terheles-6.0-vegyes-300.txt`](meresek/terheles-6.0-vegyes-300.txt).

Mind a 300 felhasználónak saját karaktere, kezdőtőkéje és hitelesített WebSocket-kapcsolata volt (300/300). Csoportok: közösség 30%,
gazdaság 30%, állam 15%, LIFE 25% (75 telefon + SIM). Gondolkodási idő: 0,4–1 mp kérésenként.

| Mérőszám | Érték |
|---|---|
| Kérések | 16 818 (280 kérés/s) |
| **Hibaarány** | **0,000 %** (0 hiba, 0 várt üzleti elutasítás) |
| Késleltetés – összesen | p50 **106 ms** · p95 **1 827 ms** · p99 **2 399 ms** · max 5 633 ms |
| közösség | p50 65 · p95 2 021 · p99 4 459 ms |
| gazdaság | p50 91 · p95 1 900 · p99 2 247 ms |
| állam | p50 71 · p95 270 · p99 407 ms |
| LIFE | p50 187 · p95 1 866 · p99 2 199 ms |
| SMS valós idejű kézbesítés | 239 / 239 (100 %), p50 288 · p95 633 · p99 1 371 ms |
| CPU (1 mag = 100 %) | API átlag 54 % (csúcs 58 %), PostgreSQL átlag 124 % (csúcs 129 %); **a gép összesen 98 %** |
| Memória (PSS) | API csúcs 578 MB, PostgreSQL csúcs 638 MB |
| Főkönyv-ellenőrzés a végén | ok – 144 777 tétel, egyenleg-összeg 0, hash-lánc ép, negatív készlet 0 |

Kérésfajtánként (p50 / p95 / p99, ms):

| Kérés | p50 | p95 | p99 | | Kérés | p50 | p95 | p99 |
|---|---|---|---|---|---|---|---|---|
| connect.bootstrap | 728 | 2 763 | 5 001 | | life.vitals | 147 | 325 | 463 |
| connect.feed | 36 | 105 | 234 | | life.skills | 114 | 307 | 458 |
| connect.notifications | 37 | 93 | 251 | | life.food | 91 | 200 | 305 |
| eco.summary | 58 | 159 | 292 | | **life.buy** | **1 712** | 2 221 | 2 322 |
| eco.history | 94 | 257 | 385 | | life.consume | 226 | 400 | 485 |
| **eco.transfer** | **1 661** | 2 226 | 2 431 | | life.ix.start | 170 | 336 | 457 |
| gov.documents | 127 | 334 | 445 | | life.ix.complete | 361 | 636 | 844 |
| gov.fines | 58 | 157 | 236 | | life.sms | 283 | 632 | 1 371 |
| gov.institutions | 31 | 85 | 220 | | life.threads | 146 | 315 | 645 |

**Értékelés (őszintén):**
- Funkcionálisan hibátlan: 0 hiba, az adatok konzisztensek, minden SMS megérkezett.
- **A pénzmozgással járó írások lassúak terhelés alatt** (átutalás, vásárlás p50 ~1,7 s). Oka: a főkönyv hash-láncát egyetlen
  tranzakciós advisory lock sorosítja (CORE 3.0 óta), így minden pénzmozgás a commitig sorban áll. Ezen a gépen ~30–35 pénzmozgás/s
  a felső határ. Az API CPU-ja nincs kihasználva (54 %), a PostgreSQL és a zár a szűk keresztmetszet. Részletek és javaslat:
  [`ISMERT_HIBAK_6.0.md`](ISMERT_HIBAK_6.0.md) A3.
- A `connect.bootstrap` nehéz lekérdezés (p50 728 ms) – a felület belépéskor és újracsatlakozáskor hívja, nem folyamatosan;
  a terhelési teszt szándékosan túlterheli (a közösségi kérések 40 %-a).
- A gép összesen 98 %-on volt (a terhelésgenerátor 300 HTTP-klienssel és 300 WS-kapcsolattal ugyanitt fut) – az abszolút
  értékek ehhez a 2 magos géphez tartoznak; külön terhelő géppel és nagyobb szerverrel újramérendő.
- A közösségi és gazdasági erőforrás-szétválasztás (`WS_WORKERS`) ebben a mérésben **nem volt bekapcsolva** (alapértelmezés).

## 5. Böngészőkompatibilitás

`scripts/compat/webkit-smoke.js` (WebKitWebDriver + MiniBrowser, xvfb) – [`meresek/webkit-6.0.json`](meresek/webkit-6.0.json):
oldalbetöltés, böngésző-API-k (WebSocket, service worker, `crypto.randomUUID`, IndexedDB, magyar számformátum), bejelentkezés,
12 oldal (9 LIFE + Connect + Bank + Ügyfélkapu), élő WebSocket-kapcsolat – **16/16 PASS**. A `PushManager` ezen a buildön nem érhető el.
**Firefox, Edge és valódi Safari (macOS/iOS) nem tesztelt.**

## 6. Nem tesztelt / környezeti korlát miatt ellenőrizetlen

- LiveKit hang, videó, képernyőmegosztás; telefonos hanghívás (alapból kikapcsolva).
- Docker Compose teljes stack (benne az új `clamav` szolgáltatás).
- Hivatalos ClamAV-vírusadatbázis (csak EICAR-teszt).
- Valódi push-szolgáltatók (FCM, Mozilla, Apple) – csak saját HTTPS-mock.
- Firefox, Edge, Safari, valódi mobilkészülékek.
- Játékbeli fizikai ellenőrzés (távolság, animáció) – nincs játékszerver; a Game Bridge-et csak a Mock Adapter hajtotta.
