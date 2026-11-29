# Tesztjelentés – CORE ENGINE 7.0-dev (CORE 6.1 + NEMESIS UNDERWORLD)

> Dátum: 2026-11-29 · Ág: `core-7.0-dev` · Környezet: 2 vCPU fejlesztői konténer, PostgreSQL 16, Redis 7, ClamAV (EICAR-adatbázissal).
> Ami nincs itt „tesztelve”-ként jelölve, az **nincs tesztelve** (6. pont).

## 1. Összefoglaló

| Terület | Eredmény |
|---|---|
| Automatikus tesztek | **188 / 188** zöld (168 korábbi + 20 új Underworld) – 12 tesztcsomag |
| Korábbi tesztek | mind a 168 zöld; **1 korábbi teszt egy sorát át kellett irányítani** (2. pont) |
| Böngészős elfogadás (Chrome, valódi felület, kattintással) | **15 / 15** PASS, böngészőhiba nélkül |
| WebKitGTK füstpróba (a Safari motorja, nem maga a Safari) | **18 / 18** PASS (az új Alvilág és Bűnügyi nyomok oldallal) |
| Terhelés: 300 felhasználó, 10 perc, vegyes + Alvilág | 253 580 kérés, **0 hiba**; nem pénzügyi p95 **167 ms**, pénzügyi p95 **335 ms**; 0 elveszett tranzakció, 0 duplikáció, főkönyv ép |
| Migrációk | friss adatbázison (0001–0020) és a meglévő dev adatbázison is hibátlanul lefutnak |

## 2. Automatikus tesztek (`cd apps/api && npx jest --runInBand`)

| Csomag | Teszt |
|---|---|
| unit, core, core31, economy, property, security | változatlan, zöld |
| gov (4.0), core41 | változatlan, zöld |
| connect (5.0), core51 | változatlan, zöld (a Connect-hozzáférés 7.0-s bővítése után is) |
| life (6.0) | 27, zöld – **egy sor módosítva**, lásd lent |
| **underworld (7.0)** | **20 új** |

**A módosított 6.0-s sor:** a `life.e2e.spec.ts` „jogosulatlan interakció és modulok” tesztje azt ellenőrizte, hogy egy *tervezett*
(meg nem valósított) modul nem kapcsolható be, és ehhez példaként a `game.crime` modult használta. A CORE 7.0 pontosan ezt a modult
valósítja meg (ACTIVE lett), így a sor elbukott. A teszt szabálya nem változott: most a még tervezett `game.fuel` modullal ellenőrzi
ugyanazt (`409 NOT_IMPLEMENTED`). Más korábbi teszt nem változott.

**Megjegyzés a típusellenőrzésről:** a Jest `isolatedModules` módban fut (nem ellenőriz típust), ezért minden build előtt
`npx tsc -p tsconfig.json --noEmit` is fut – a fejlesztés közben ez fogott meg egy rossz helyre került ellenőrzést (ISMERT_HIBAK_7.0 C).

### Az Underworld-tesztek lefedése (`underworld.e2e.spec.ts`)

| Specifikációs pont | Teszt(ek) |
|---|---|
| SDK-modulok, kikapcsolt modul | 12 `crime.*` modul aktív, verzió; `game.crime` ACTIVE; interakciók regisztrálva; kikapcsolt heist → `MODULE_DISABLED`, zárolt a listában; játékos nem kapcsolhat modult |
| Gang / Organized Crime | alapítás díja a főkönyvön, idempotens alapítás (nincs második díj), egy csoporttípusból egy tagság; kívülálló: üres lista, `404` minden csoportvégponton; meghívás, kettős meghívás, idegen nem fogadhat el; Connect-csatornák csak tagnak; rivalizálás; kassza jogosultsághoz kötve; **6 párhuzamos kivétből pontosan 3** (fedezet); vezetőváltás oda-vissza; feloszlatás (vagyon a vezetőhöz a főkönyvön, indoklás kötelező) |
| Crime Engine – előfeltételek | hiányzó tárgy, rossz helyszíntípus, **védett RP-zóna**, idempotens tervezés, egy karakter egy esemény, **egy helyszín egy esemény**, tervezés alatt nincs lépés, minimális rendőri létszám, csak a vezető indíthat |
| Kliens nem dönt / fizikai lépés | fizikai lépés a webről → `PHYSICAL_STAGE`; Mock adapter éles fiókon → `MOCK_LIVE_ACCOUNT`; rossz sorrend → `WRONG_STAGE` |
| Fejtörő | a feladványban nincs megoldás; tipp-visszajelzés; kívülálló nem tippelhet; rossz válasz nem léptet; **5 párhuzamos helyes beküldés → 1 lépésváltás**; visszajátszott bridge-esemény (azonos eventId) → `replayed`, nem léptet |
| Jutalom kizárólag szerveroldalon | pénz a definíció tartományában, 20% csoportrész, tisztázatlan számlákra; **egyetlen** CRIME_PAYOUT; két párhuzamos befejezésből 1 siker; új eventId-vel sem fizet újra; hírnév, tapasztalat |
| Farmolás ellen | karakter- és helyszíni várakozás; napi NPC-kifizetési keret korlátozza a jutalmat; napi helyszíni keret (betörés) |
| Rendőrségi riasztás | késleltetve, kétszeri ütem → **1 hívás**, a leírásban nincs név / csoport / azonosító |
| Megszakítás, lejárat, kudarc | sikertelen fizikai lépés → FAILED, 0 jutalom; lejárt akció → EXPIRED, utána nem léptethető |
| Heist | csoportszint, fogyó felszerelés ténylegesen levonva, csoporton kívüli nem csatlakozhat, létszám és szerep (`NOT_ENOUGH`, `ROLE_MISSING`), szerephez kötött lépés más szereplőnek `WRONG_ROLE`, teljes futás 3 szereplővel, csoport-XP |
| Betörés | saját ingatlan tilos; tulajdonosi értesítés **tettes adatai nélkül**; helyszíni várakozás |
| Járműbűnözés | lopás után a **tulajdonos változatlan**, csak a birtokos; újra nem lopható; lopott jármű nem nevezhető versenyre; bejelentés → körözött (rendőrnek, tettes nélkül; nem rendőrnek 403); biztosítás 24 óra előtt nem, utána **3 párhuzamos kérésből 1**; visszaszerzés; előzmények |
| Területek | semleges terület tiltott; befolyás + irányítás; a rivális nem látja a pontokat; ciklusjutalom **3 párhuzamos futásból egyszer**; a terület nincs a nyilvános térképen; tulajdonosi módosítás indoklás nélkül 400 |
| Feketepiac | kívülállónak 404; ismertséghez kötött áru; **6 párhuzamos vétel 3 készletből → 3**; dinamikus ár; idempotens; eladás csak saját tárgyból; titkosított telefonnal hozzáférés |
| Csempészáru | csak csoportingatlanban; hiányzó alapanyag; idempotens ciklusindítás; idő előtt nem gyűjthető; **4 párhuzamos begyűjtésből 1**; rivális 404; razzia → bizonyítéktár + nyom + lezárt műhely |
| Tisztázás | napi keret / fedezet; díj; átfutás; párhuzamos lezárás → pontosan egy jóváírás |
| Elkobzás | nem gyanúsítottnál tilos; indoklás kötelező; nem rendőr 403; teljes tisztázatlan egyenleg + illegális tárgyak lefoglalva; eredménykimutatás; tulajdonosi audit indoklással |
| Versenyek | letét; kettős nevezés; idegen jármű; védett zóna tiltott; illegális verseny kívülállónak rejtett; időmérés csak rajt után, sorrendben, cél csak minden ellenőrzőpont után; Mock éles fiókon tiltott; **2 párhuzamos lezárásból 1**; díjazás + jutalék pontosan; letét 0; visszalépés teljes visszatérítéssel; `MOCK_ONLY` |
| Evidence Engine | nem rendőr nem helyszínelhet; begyűjtés előtt a rendőr sem látja; begyűjtve CORE 4.0 esetbizonyíték tettes nélkül; csak 1. szintű tények; **másik rendőr nem látja és nem vizsgálhatja (404)**; laborvizsgálat 2., majd 3. szint (személy csak ≥ 70% minőségnél); hozzáférés-adás; hash-lánc ellenőrzés; lejárt nyom EXPIRED |
| Hírnév | csak saját karakterre; tapasztalat kategóriánként |
| Főkönyv | hash-lánc ép, összeg 0, nincs negatív játékos- / csoport- / versenyszámla, minden új jogcím előfordult |

## 3. Böngészős elfogadási teszt (`scripts/acceptance-7.0`, Chrome, a valódi felületen)

Eredmény: `docs/meresek/elfogadas-7.0.json`, képernyőképek: `docs/screens7/`.

| # | Lépés | Eredmény |
|---|---|---|
| 1 | Alvilág oldal 7 füle valódi adatokkal | PASS |
| 2 | Kívülállónak a feketepiac nem érhető el | PASS |
| 3 | Banda alapítása – díj a főkönyvön | PASS |
| 4 | Bizalmas meghívás és elfogadás | PASS |
| 5 | Feketepiaci vásárlás (inventory + főkönyv) | PASS |
| 6 | Akció tervezése és indítása | PASS |
| 7 | Fizikai lépés: Mock teszt-fiókon elfogadva, éles fiókon elutasítva | PASS |
| 8 | Fejtörő a felületen: tipp-visszajelzés, szerveroldali ellenőrzés | PASS |
| 9 | Siker: szerveroldali jutalom, hírnév | PASS |
| 10 | Helyszínelés (rendőr, szolgálatban, Interakciós keretrendszer) | PASS |
| 11 | Laborvizsgálat: 2. szintű tények | PASS |
| 12 | Verseny létrehozása | PASS |
| 13 | Tulajdonosi Alvilág fül: szerkesztés indoklással, auditban | PASS |
| 14 | Mobil nézet (390 px), nincs vízszintes túlcsordulás | PASS |
| 15 | Főkönyv ép, összeg 0 | PASS |

A 8. lépésben a teszt a fejtörő megoldását a szerveroldali modulból számolja (dev titokkal) – ezzel csak a „játékos rájön” lépést
helyettesíti; a webes kliens a megoldást nem kapja meg. A zárt feketepiac szándékos `404`-ét a böngésző hálózati hibaként naplózza –
ezt a teszt elvárt viselkedésként szűri; más böngészőhiba nem volt.
Az elfogadás közben talált és javított felületi hibák: ISMERT_HIBAK_7.0 C.

## 4. Vegyes terheléses teszt – 300 egyidejű felhasználó, 10 perc

`src/loadtest/life.ts` (7.0): 300 felhasználó öt csoportban (közösség, gazdaság, állam, LIFE, **Alvilág**: 15%), ~1–1,5 kérés/s/fő,
WebSocket mindenkinek, 5% duplikációs próba az átutalásoknál, elveszett-tranzakció audit (minden sikeresnek jelzett pénzügyi művelet
tétele a főkönyvben). Az Alvilág-felhasználók bandát alapítanak, majd: bűncselekmény-lista, feketepiac-lista, csoportnézet, hírnév,
**feketepiaci vásárlás** és **csoportkassza-befizetés** (pénzügyi). 2 API-folyamat, WS az API-folyamatokban, ütemező kikapcsolva.

### 4.1 Első futás – regresszió (javítás előtt)

Nyers: `meresek/terheles-7.0-vegyes-300-10perc-ELSO-javitas-elott.txt`. 202 307 kérés, 1 hiba; **nem pénzügyi p95 528 ms, pénzügyi p95 898 ms,
p99 5,7 s, max 21 s**; `uw.trade` p95 7 s; `connect.bootstrap` p95 1,5 s; PostgreSQL 122% CPU. Integritás ekkor is ép (0 elveszett, 0 duplikáció, verify OK).

**Okok és javítások:**
1. *Feketepiaci adásvétel*: az áru sorát a tranzakció elején zárolta (`FOR UPDATE`), majd a zár alatt sok lekérdezés és a főkönyvi globális
   sorrendi zárra várakozás következett → egyetlen népszerű áru sorosította a forgalmat és lánczárakat okozott. Javítás: a 6.1-es minta
   szerint minden olvasás és írás előbb, az áru **atomi készletcsökkentése** (`UPDATE … WHERE stock >= q`) és a **főkönyvi tétel utoljára**,
   előre generált tételazonosítóval.
2. *Connect-belépés*: a 7.0-s banda-csatornák hozzáférését csatornánként külön lekérdezés döntötte el (N+1). Javítás: a tagságok
   előzetes, egyszeri lekérdezése (mint az intézményeknél és cégeknél).

### 4.2 Végleges futás (javítás után)

Nyers: `meresek/terheles-7.0-vegyes-300-10perc.txt`.

| Mutató | Cél | Mért |
|---|---|---|
| Kérések | – | **253 580** (422,6 kérés/s), sikeres 249 444, várt üzleti elutasítás 4 136 (mind feketepiaci vétel: a vevők készpénzfedezete elfogyott), **HIBA 0** |
| Nem pénzügyi p95 | < 300 ms | **167 ms** ✔ |
| Pénzügyi p95 | < 1000 ms | **335 ms** ✔ (p99 683 ms, max 5,2 s – 1 kiugró feketepiaci vétel) |
| Összes p50 / p95 / p99 | – | 27 / 194 / 413 ms |
| Elveszett tranzakció | 0 | **0** / 18 165 átutalás, **0** / 13 331 vásárlás + feketepiaci vétel + kasszabefizetés ✔ |
| Pénzduplikáció | 0 | 918 kettős kérés → mind ugyanarra az egy tételre ✔ |
| Főkönyv | ép | hash-lánc ép, összeg 0, **294 293** tétel, negatív készlet 0 ✔ |
| SMS | – | 3 886 / 3 886 kézbesítve WS-en (100%) |
| CPU / memória | – | API 67%, PostgreSQL 34% átlag; gép 92% (2 mag); PSS: API 680 MB, PG 728 MB |

Végpontonként (p95): `uw.crimes` 134, `uw.market` 167, `uw.reputation` 115, `uw.groups` 268, `uw.deposit` 281, `uw.trade` 468 ms;
`connect.bootstrap` 206 ms (6.1: 219). **300 ms fölött (p95):** `life.ix.complete` 487, `uw.trade` 468, `life.buy` 424, `life.sms` 395 ms –
ezek több írást végző műveletek; a kategória-szintű célok teljesülnek, de végpontonként nem minden 300 ms alatti ezen a gépen.

Főkönyvi kapacitás és a 6.1-es eredmények: `CORE61_TELJESITMENY.md`.

## 5. Böngészőkompatibilitás

| Böngésző | Állapot |
|---|---|
| Chrome (Playwright) | elfogadás 15/15 |
| WebKitGTK MiniBrowser (Safari-motor) | füstpróba 18/18 (`meresek/webkit-7.0.json`) – nem azonos a Safarival |
| Firefox, Edge, valódi Safari (macOS/iOS), valódi mobilkészülék | **nem tesztelve** (környezeti korlát) |

## 6. Nem tesztelt / környezeti korlát miatt ellenőrizetlen

1. **Helyi Docker-teszt** (Docker nem érhető el) – élesítési feltétel.
2. **LiveKit** hang / videó / képernyőmegosztás / telefonos hanghívás – élesítési feltétel.
3. **Hiteles játékadapter**: a fizikai lépéseket (megérkezés, menekülés, átadás, versenyidő) csak a Mock Adapter küldte teszt-fiókokon;
   valódi játékbeli helyzet, távolság, mozgás nincs igazolva.
4. Firefox, Edge, valódi Safari, valódi mobilkészülékek.
5. Hivatalos ClamAV-adatbázis (csak EICAR), valódi push-szolgáltatók.
6. A terhelés egy 2 vCPU-s gépen, a terhelésgenerátorral közösen – éles hardveren újra kell mérni; a WS-szétválasztás több maggal nincs mérve.
7. Külső biztonsági áttekintés / behatolásteszt.
