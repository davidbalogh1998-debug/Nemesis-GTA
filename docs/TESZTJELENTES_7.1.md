# Tesztjelentés – CORE ENGINE 7.1-dev

> Környezet: 2 vCPU fejlesztői gép, PostgreSQL 16, Redis 7, Node 22. Dátum: 2026-11-29. A rendszer **nem élesítésre kész**.

## 1. Összefoglaló

| Teszt | Eredmény |
|---|---|
| Automatikus tesztek (Jest, valódi PostgreSQL + Redis + HTTP) | **210 / 210** (188 meglévő + 22 új), 13 tesztcsomag |
| Típusellenőrzés (`tsc --noEmit`) | hibamentes |
| Migrációk friss adatbázison (0001–0022) és a fejlesztői adatbázison (0021–0022) | rendben |
| Böngészős elfogadás – Börtönélet és tulajdonosi irányítás (Chrome) | **15 / 15** |
| WebKit (WebKitGTK) füstteszt | **19 / 19** (új: Börtönélet oldal) |
| Vegyes terhelés – 300 egyidejű felhasználó, 10 perc | **0 hiba**, főkönyv ép, 0 elveszett tranzakció, 0 duplikáció; **a késleltetési célok ezen a gépen nem teljesültek** (4. pont) |
| Gazdasági szimuláció – 30 virtuális nap, külön adatbázis, 3 forgatókönyv | lefutott, főkönyv ép, 0 fedezetlen kibocsátás ([`GAZDASAGI_SZIMULACIO_7.1.md`](GAZDASAGI_SZIMULACIO_7.1.md)) |

## 2. Automatikus tesztek (`cd apps/api && npx jest --runInBand --forceExit`)

```
Test Suites: 13 passed, 13 total
Tests:       210 passed, 210 total
```

### 2.1 Változás a meglévő tesztekben (kettő, mindkettő dokumentált)

1. **6.0 → 7.0 (már a 7.0-ban):** a „tervezett modul nem kapcsolható be” teszt `game.crime` helyett `game.fuel`-lel fut. A 7.1 ezt kiegészíti
   egy **általános regressziós teszttel** (`core71.e2e.spec.ts`), amely egy szintetikus, implementáció nélküli `test.planned71` modullal
   ellenőrzi a szabályt – így nem függ attól, hogy egy későbbi verzió melyik tervezett modult valósítja meg.
2. **7.0 `underworld.e2e.spec.ts`:** a 7.1 új alapértelmezett védelmei (kezdővédelem 24 ó, áldozatvédelem 72 ó, rendőri szorzó 60%-tól,
   ismétlési csökkenés és -várakozás) megváltoztatnák a 7.0-s tesztek elvárt értékeit (pl. a pontos jutalomtartományt). A 7.0-s csomag
   ezért a saját tesztkörnyezetében ezeket semlegesre állítja (`beforeAll`, megjegyzéssel); a védelmeket a 7.1-es csomag külön teszteli.
   A modul-teszt a 7.0-s 12 modulazonosítót és a `^7.` verziót ellenőrzi (a 7.1-ben a modulok verziója 7.1.0-dev). **Más 7.0-s elvárás
   nem változott**, a 4.0-s börtöntesztek a jó magaviselet bekapcsolt alapértéke mellett is változatlanul átmentek.

### 2.2 Az új tesztek (`core71.e2e.spec.ts`, 22 teszt)

| Csoport | Teszt | Mit igazol |
|---|---|---|
| Börtönélet | befogadás | bírósági úton (vádemelés → bíró → jogerős ítélet); tárgyak megőrzésbe; tiltott tárgy (maszk) a bizonyítéktárba `CONFISCATE` eseménnyel; idővonal |
| | munka | munkakör nélkül `NO_JOB`; magaviselet-feltétel; szerveroldali időtartam; beszámítás 15 perc; **fedezet nélkül 0 bér** (nincs pénzteremtés), költségvetés után 300 NFt a BV számlájáról, kibocsátási napló; képesség-XP; napi keret; jelenlét-követelmény (`NOT_IN_GAME`) |
| | napi rutin | sávon kívül `ROUTINE`; étkezés sávonként egyszer, a szükséglet javul; pihenés; edzés napi kerettel |
| | program + bolt | jelentkezés nélkül `NOT_ENROLLED`; napi egy foglalkozás; teljesítéskor jóváírás; bolt főkönyvön, idempotens visszajátszás, napi darab- és összegkeret |
| | fegyelmi + ügyvéd | fogvatartott nem rögzíthet; felső határ; kiváltság-felfüggesztés; őr nem, intézetvezető megsemmisíthet; ügyvédi levelezés csak a kijelölt védővel; az őr 404-et kap és az adatlapon sincs |
| | időszámítás | REAL módban kijelentkezve telik; azonnali újrafrissítés nem ad hozzá; kliens által küldött idő / jövőbeli bridge-időbélyeg hatástalan; ONLINE módban offline idő nem számít; jó magaviselet |
| | feltételes szabadság | jogosultság után; tárgyak vissza; visszavonás → új fogvatartás a hátralévő idővel, tárgyak ismét megőrzésben; letöltés → szabadulás |
| | visszailleszkedés + mentesítés | munkaszerződés + saját ingatlan + nincs új ítélet → teljesítve; a felezett várakozási idő előtt `NOT_ELIGIBLE`, utána mentesítve |
| | modul kikapcsolása | tevékenységek `MODULE_DISABLED`, de az idő telik, a szabadulás és a tárgyak visszaadása megtörténik |
| Egyensúly | védelem | kezdővédelem; áldozatvédelem; saját alt (`OWN_ALT`); egy felhasználó két karaktere egy akcióban (`SAME_USER`) |
| | szorzók | rendőri létszám szerinti szorzó; ismétlési csökkenés (80%); hosszabb ismétlési várakozás |
| | keretek | **5 párhuzamos lezárás** sem lépi túl a napi globális keretet; a számláló = a napló összege; felvásárlás keret nélkül `MARKET_CLOSED`, a tárgy visszagörgetve megmarad; karakterenkénti keret; 0 fedezetlen kibocsátás |
| | jelentések | legális–illegális összehasonlítás, pillanatkép, infláció, statisztika, visszaélés-jelentés (indoklás nélkül 400) |
| Owner Control Center | irányítás | modulok listája; helyszín tiltása indoklással (`LOCATION_DISABLED`); új küldetéstípus másolással (inaktív, a játékos nem látja), bekapcsolás; beragadt futás felismerése és lezárása visszatérítéssel; audit-napló |
| | OOC/IC | rendőr játékos minden tulajdonosi végponton 403; az IC rendőri nézetben nincs felhasználónév / e-mail / teszt-jelző |
| Modulok | 15 modul | azonosító, 7.1-es verzió, függőség, események, jogosultság, tesztek, **létező magyar dokumentációs fájl**, adapter nem `VERIFIED` |
| | regresszió | tervezett modul nem kapcsolható be (`NOT_IMPLEMENTED`); függő modul előtt nem (`HAS_DEPENDENTS`); játékos nem kapcsolhat |
| | kikapcsolás | 9 modul kikapcsolva: új tevékenység `MODULE_DISABLED` (nem 500); a csoportkasszából kivehető a pénz; a tagság megmarad; a futó akció jutalom nélkül `ABORTED`; főkönyv ép |
| Robusztusság | megszakadt tranzakció | a főkönyvi könyvelés hibájánál nincs készletváltozás, pénzmozgás, tárgy vagy piaci rekord; ugyanazzal a kulccsal újra: egyszer sikerül |
| | újraindítás | új alkalmazáspéldány: a futó akció folytatható és egyszer zárul; a börtönidő pontosan egyszer számol |
| | Mock-védelem | 7 eseménytípus éles fiókra `MOCK_LIVE_ACCOUNT`; pénz, tisztázatlan pénz, tárgyak változatlanok |
| Teljes RP-folyamat | 20. pont | lásd 3. |

## 3. Teljes RP-folyamat (20. pont) – egy automatikus teszt

Szervezet alapítása két karakterrel → szervezeti küldetés → fizikai lépések Mock adapterrel, fejtörő szerveroldalon → egyszeri jutalom
(újrajátszott bridge-esemény elutasítva, 1 `CRIME_PAYOUT`) → késleltetett rendőrségi riasztás → nyom → helyszínelés (rendőr, szolgálatban)
→ rendőrségi eset + gyanúsított → **elkobzás** (a teljes tisztázatlan egyenleg) → vádemelés a rendőrségi esettel, a nyom bírósági
bizonyíték → jogerős ítélet: **bírság** + 60 perc börtön → munkakör + 2 munkaműszak (30 perc jóváírás) → szabadulás a szabályok szerint
→ a megőrzött tárgyak hiánytalanul vissza, a tiltott tárgy a bizonyítéktárban, főkönyv ép → **újraindítás után** az állapot azonos →
kívülálló nem látja a csoportot, a jelentést, a nyomot, az adatlapot. A visszakövethetőséget az akció-, nyom- és börtön-eseménynaplók
ellenőrzése adja (PLANNED → … → POLICE_ALERTED; KELETKEZETT → BEGYUJTVE; ADMIT → WORK → RELEASE).

## 4. Vegyes terheléses teszt – 300 egyidejű felhasználó, 10 perc

Nyers: [`meresek/terheles-7.1-vegyes-300-10perc.txt`](meresek/terheles-7.1-vegyes-300-10perc.txt). Az alvilági csoport mixe a 7.1-ben a
börtönélet-nézettel (`prison.me`) bővült.

| Mutató | Cél | Mért |
|---|---|---|
| Kérések | – | 197 582 (329,3 kérés/s), sikeres 194 879, várt üzleti elutasítás 2 703, **HIBA 0** |
| Nem pénzügyi p95 | < 300 ms | **520 ms ✘** |
| Pénzügyi p95 | < 1000 ms | **1 101 ms ✘** (p99 2 320, max 15,5 s – feketepiaci vétel) |
| Elveszett tranzakció | 0 | **0** / 14 993 átutalás, **0** / 9 602 vásárlás ✔ |
| Pénzduplikáció | 0 | 763 kettős kérés → mind ugyanarra az egy tételre ✔ |
| Főkönyv | ép | hash-lánc ép, összeg 0, 355 984 tétel, negatív készlet 0 ✔ |
| SMS | – | 2 587 / 2 587 kézbesítve WS-en (100%) |
| CPU / memória | – | API 72%, PostgreSQL 102% átlag (gép 99%, 2 mag); PSS: API 710 MB, PG 755 MB |

**A célok a 7.0-s méréssel szemben nem teljesültek. Kivizsgálás (A/B):** ugyanazon az adatbázison, ugyanazzal a 90 mp-es terheléssel a
**7.0-s kód** 307,8 kérés/s-t és 2 337 ms pénzügyi p95-öt, a **7.1-es** 303,4 kérés/s-t és 2 632 ms-ot mért (PG CPU 98% ill. 99%) –
a két kód ezen a környezeten a mérési szóráson belül egyenértékű ([`meresek/ab-probe-7.0-90s.txt`](meresek/ab-probe-7.0-90s.txt),
[`meresek/ab-probe-7.1-90s.txt`](meresek/ab-probe-7.1-90s.txt)). **A 7.1 kódja tehát nem okoz mérhető visszaesést; a 7.0-s mérés óta
viszont a környezet / terhelés összetétele miatt a rendszer a pénzügyi szűk keresztmetszet (globális főkönyvi zár) telítettségénél fut.**
Részletek és a valószínű okok: [`TELJESITMENY_7.1.md`](TELJESITMENY_7.1.md). Ez élesítési feltétel (ISMERT_HIBAK_7.1 A8).

## 5. Böngészős elfogadás (`scripts/acceptance-7.1`, Chrome, a valódi felületen)

| # | Lépés | Eredmény |
|---|---|---|
| 1 | Börtönélet oldal: hátralévő idő, büntetés, jóváírás, magaviselet, napirend (bírósági úton befogadva) | PASS |
| 2 | Öt fül | PASS |
| 3 | Munkakör választása | PASS |
| 4 | Munkaműszak a felületről, beszámítás, bér a BV költségvetéséből | PASS |
| 5 | Börtönbolt: napirenden kívül elutasítva (a hiba megjelenik), egyébként vásárlás a főkönyvön | PASS |
| 6 | Privilegizált ügyvédi kapcsolattartás | PASS |
| 7 | Őri nyilvántartás, fegyelmi; az ügyvédi levelezés nem látszik | PASS |
| 8 | Fegyelmi megsemmisítése indoklással | PASS |
| 9 | Tulajdonosi Alvilág: Modulok, Statisztika, Gazdasági egyensúly, Helyszínek, Börtönélet | PASS |
| 10 | Modul ki- és bekapcsolása a felületről, indoklással | PASS |
| 11 | Börtön-katalógus szerkesztése indoklással (audit) | PASS |
| 12 | Nincs fedezetlen kibocsátás | PASS |
| 13 | Szabadulás, visszailleszkedési program látszik | PASS |
| 14 | Mobil nézet (390 px) – nincs vízszintes túlcsordulás | PASS |
| 15 | Főkönyv ép, összeg 0 | PASS |

Böngésző-hiba: egyetlen, szándékos `409` (a napirenden kívüli bolti vásárlás elutasítása). Képernyőképek: [`screens71/`](screens71/).
A 7.0-s elfogadási teszt (`scripts/acceptance-7.0`) a 7.1-ben változatlanul érvényes; a 7.1 felülete nem módosította a 7.0-s oldalakat.

## 6. Böngészőkompatibilitás

WebKitGTK (Safari-motor) füstteszt: 19/19 ([`meresek/webkit-7.1.json`](meresek/webkit-7.1.json)), benne az új Börtönélet oldal.
Firefox, Edge, valódi Safari és valódi mobilkészülékek: **nem tesztelve** (élesítési feltétel).

## 7. Nem tesztelt / környezeti korlát miatt ellenőrizetlen

Docker Compose, LiveKit, valódi ClamAV-adatbázis, valódi push-szolgáltatók, hiteles GTA VI adapter (minden fizikai lépés csak Mock),
külső biztonsági audit, célgépes terhelés. Látogatás-megtartás (7.1 végpont) célzott automatikus teszt nélkül.
