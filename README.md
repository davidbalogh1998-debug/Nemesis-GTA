# NEMESIS RP – Core Engine 9.0-dev (WORKFORCE – fejlesztői ág, NEM élesíthető)

A NEMESIS Budapest RP webes platformjának valódi háttérrendszere. A meglévő prémium dashboard (és a beépített budapesti térkép) változatlan dizájnnal, **élő módban** most már valódi API-ból dolgozik:
regisztráció → e-mail-megerősítés → whitelist-jelentkezés → szabályzatvizsga → adminisztrátori elbírálás és interjú → karakterkészítés → NFt Bank (valódi főkönyv) → **járművek, ingatlanok, bérletek, inventory, piactér, adatbázisból töltött térkép** és **Owner Control Center** (irányítóközpont, gazdasági szabályozás, térképszerkesztő, játékos adatlap, gyanús tranzakciók).

> **9.0.0-dev – WORKFORCE (`core-9.0-dev` ág).** **CORE 8.1 stabilizálás:** rendőrségi modulkapuk (talált és javított hiba), migrációs kompatibilitási eljárás javító migrációval, főkönyvi zármetrika (várakozás / munka / tranzakció külön), kétszintű bűnözői keret, a keret alapértéke 80% (szimuláció alapján) – [`docs/CORE81_JAVITASI_JELENTES.md`](docs/CORE81_JAVITASI_JELENTES.md). **CORE 9.0:** Job Engine (szerződés, próbaidő, teljes / rész / alkalmi munka, adapter-igazolt jelenlét és aktivitás – AFK ellen, szakmánkénti állapotgépek, darabbér, jutalék, prémium, szabadság, eszközkiadás), **36 szakma** (szállítás, műszaki, építőipar, nyersanyag, kereskedelem, közszolgálat), **Business 2.0** (szerepkörök, flotta, CRM, ajánlat, ÁFA-s számla, B2B beszerzés raktári bevételezéssel, eredménykimutatás, csőd), **NPC-kereslet** pénzteremtés nélkül (kincstári keret + adó-újrahasznosítás, letét), webes Munka és szakmák, Cégvezérlő, telefonos rendelés és tulajdonosi Munkaerő-fül – [`docs/CORE9.md`](docs/CORE9.md), [`docs/MEGFELELOSEG_9.0.md`](docs/MEGFELELOSEG_9.0.md), [`docs/ISMERT_HIBAK_9.0.md`](docs/ISMERT_HIBAK_9.0.md). A FiveM fejlesztői adapterhez csak megvalósíthatósági terv készült ([`docs/FIVEM_MEGVALOSITHATOSAG.md`](docs/FIVEM_MEGVALOSITHATOSAG.md)); a CORE 10.0 nem kezdődött el.
>
> **8.0.0-dev – LAW ENFORCEMENT (`core-8.0-dev` ág).** **CORE 7.2 javítások:** absztrakt pénzügyi minijátékok, a bűnözési fizikai lépések az Interaction Engine-ben, karakterenkénti illegális keret a referencia nettó bér 150%-ában, látogatási és párhuzamossági regressziós tesztek, a főkönyvi teljesítmény-eltérés kivizsgálása és javítása (integritásvédelem megtartva). **CORE 8.0:** rendőrségi szervezet és karrier (egységek, rangok, fizetés, képzés és vizsga, előléptetés négy szem elvével, értékelés, fegyelmi), szolgálathoz kötött jogok, járőr / diszpécser / szolgálati rádió (Connect), közlekedésrendészet (igazoltatás, traffipax, rendszámfelismerés, bírság, lefoglalás, kiadás), intézkedési állapotgép jogalappal és megváltoztathatatlan naplóval, nyomozás fiktív bio-azonosítókkal és hash-láncolt bizonyítékkal, kamerák, TEK-jellegű különleges egység, belső ellenőrzés, magyar stílusú eszközkatalógus, **MDT 2.0** és tulajdonosi rendőrségi konfiguráció. A CORE 4.0 MDT-re épül, nincs párhuzamos nyilvántartás; a fizikai rész csak hiteles játékadapterrel működik (most Mock, csak teszt-fiókon). 249 automatikus teszt, köztük a teljes 20 lépéses RP-folyamat. Dokumentáció: [`docs/CORE8.md`](docs/CORE8.md), [`docs/CORE72_JAVITASI_JELENTES.md`](docs/CORE72_JAVITASI_JELENTES.md), [`docs/MEGFELELOSEG_8.0.md`](docs/MEGFELELOSEG_8.0.md), [`docs/TESZTJELENTES_8.0.md`](docs/TESZTJELENTES_8.0.md), [`docs/TELJESITMENY_8.0.md`](docs/TELJESITMENY_8.0.md), [`docs/BIZTONSAGI_JELENTES_8.0.md`](docs/BIZTONSAGI_JELENTES_8.0.md), [`docs/MIGRACIO_8.0.md`](docs/MIGRACIO_8.0.md), [`docs/GTA6_FUGGOSEGEK_8.0.md`](docs/GTA6_FUGGOSEGEK_8.0.md), [`docs/ISMERT_HIBAK_8.0.md`](docs/ISMERT_HIBAK_8.0.md), modulok: [`docs/modulok/nemesis-police-*.md`](docs/modulok/).
>
> **7.1.0-dev – UNDERWORLD befejezés és validálás (`core-7.1-dev` ág).** A 7.0 specifikáció 15–21. pontja: **Prison Life** (börtönmunka és munkakörök, napirend, étkezés / pihenés / edzés, rehabilitációs programok, börtönbolt, privilegizált ügyvédi kapcsolattartás, fegyelmi, jó magaviselet, feltételes szabadság és visszavonása, megőrzött tárgyak, visszailleszkedés, mentesítés – szerveroldali, manipulálhatatlan idővel, a 4.0 bírósághoz kötve); **gazdasági és RP-egyensúly** (auditált kibocsátási napló, globális és karakterenkénti napi/heti keret, rendőri létszám szerinti szorzó, ismétlési csökkenés, kezdő- és áldozatvédelem, legális–illegális összehasonlítás, inflációs pillanatképek, 30 napos szimuláció külön adatbázisban); **Owner Control Center** bővítés; **15 dokumentált modul** (`nemesis-*`) és biztonságos modulkikapcsolás; 210 automatikus teszt, köztük a teljes RP-folyamat (szervezet → akció → rendőrség → bíróság → börtön → szabadulás). Dokumentáció: [`docs/CORE71.md`](docs/CORE71.md), [`docs/MEGFELELOSEG_7.1.md`](docs/MEGFELELOSEG_7.1.md), [`docs/GAZDASAGI_SZIMULACIO_7.1.md`](docs/GAZDASAGI_SZIMULACIO_7.1.md), [`docs/ISMERT_HIBAK_7.1.md`](docs/ISMERT_HIBAK_7.1.md).

> **7.0.0-dev – NEMESIS UNDERWORLD + CORE 6.1 (`core-7.0-dev` ág).** Fiktív, absztrakt bűnözői szerepjáték a meglévő karakter-, inventory-, főkönyvi, jogosultsági, rendőrségi és Connect-rendszerre építve (nincs párhuzamos gazdaság, minden NFt-mozgás ugyanazon a főkönyvön, külön jogcímen): **Crime Engine** (szerveroldali állapotgép, fejtörők az Interakciós keretrendszeren, fizikai lépés csak a Game Bridge-ről), **bandák és bűnszervezetek** (rangok, belső jogok, kassza, raktár, szövetség, rivalizálás, NPC-kapcsolatok, belső Connect-csatornák – a tagság nem nyilvános), **területek** (térképszerkesztőben rajzolt, csak a stáb által látható határ, befolyás, ciklusjutalom, semleges és védett zónák), **heist, rablás, betörés, járműbűnözés** (az állapot elkülönül a tulajdonjogtól), **feketepiac** (korlátozott készlet, dinamikus ár), **csempészáru-műhely** (absztrakt ciklus), **tisztázás** (csak állapotváltás), **elkobzás**, **utcai versenyek** (letét, díjazás, Game Bridge időmérés), **Evidence Engine** (rejtett tények, szintenkénti felfedés, hash-láncolt kezelési napló, CORE 4.0 esetbizonyíték) és **bűnözői hírnév**. A **CORE 6.1** rövidebb főkönyvi zártartással, gyorsabb Connect-belépéssel és belső, nem tárcsázható telefonazonosítókkal (`NMS-123-4567`) érkezik. Részletek: [`docs/CORE7.md`](docs/CORE7.md), [`docs/CORE61_TELJESITMENY.md`](docs/CORE61_TELJESITMENY.md), [`docs/TESZTJELENTES_7.0.md`](docs/TESZTJELENTES_7.0.md), [`docs/ISMERT_HIBAK_7.0.md`](docs/ISMERT_HIBAK_7.0.md).

> **6.0.0-dev – NEMESIS LIFE (`core-6.0-dev` ág).** A karakterek mindennapi élete a meglévő karakter-, inventory-, főkönyvi és okmányrendszerre építve (nincs párhuzamos rendszer): **életállapot** (csak online idő számít, kijelentkezve semmi nem romlik, a szükségletek önmagukban nem ölnek), **étel és ital** (atomi, idempotens fogyasztás, szavatosság, főzés, alkohol), **Egészségügy 2.0** (sérülés csak a Game Bridge-ről, eszméletvesztés → automatikus EMS, ellátás, kórház vagyonvesztés nélkül, végleges halál négy szem elvével és hagyatékkal), **képességek** farmolás elleni védelemmel, **oktatás** (képzés → vizsga → aláírt szakmai bizonyítvány + engedély, munkaköri követelmények), **Lakás 2.0** (bútorok tulajdonjoggal, kulcsok, tárolók, közüzem), **ruházat** (saját NMS-CL katalógus, egyenruha), **IC kapcsolatok** és **hírnév** (csak valós ügyletből, manipuláció ellen védve; bizalmas bűnözői megítélés), **IC telefon** (SIM, SMS valós időben, mobilbank, taxi, 112 – hanghívás őszintén „nem elérhető”), **interakciós keretrendszer** szerveroldali időtartammal, **Gameplay Module SDK** (13 aktív + 10 tervezett modul), **magyarosítási eszközkatalógus** kitalált játékazonosítók nélkül, tulajdonosi LIFE-irányítás. Mellette a **CORE 5.1**: ClamAV karantén, web push hozzájárulással, késedelmes bírságok és aláírókulcsok owner-felülete, WS-erőforrás-szétválasztás. **168/168 automatikus teszt zöld** (130 korábbi változatlanul + 11 + 27), **15/15 böngészős elfogadási lépés**, 300 felhasználós vegyes terhelés 0 hibával (p50 106 / p95 1 827 / p99 2 399 ms – a pénzmozgások sorosítása ismert korlát). **Nem élesíthető:** helyi Docker-teszt, valódi hang-/telefonhívás-teszt, hivatalos ClamAV-adatbázis, Firefox/Edge/Safari, valódi push-szolgáltatók és a játékszerver-integráció nyitott. Részletek: [`docs/CORE6.md`](docs/CORE6.md) · [`docs/SDK.md`](docs/SDK.md) · [`docs/CORE51_JAVITASI_JELENTES.md`](docs/CORE51_JAVITASI_JELENTES.md) · [`docs/MIGRACIO_6.0.md`](docs/MIGRACIO_6.0.md) · [`docs/TESZTJELENTES_6.0.md`](docs/TESZTJELENTES_6.0.md) · [`docs/BIZTONSAGI_JELENTES_6.0.md`](docs/BIZTONSAGI_JELENTES_6.0.md) · [`docs/ISMERT_HIBAK_6.0.md`](docs/ISMERT_HIBAK_6.0.md) · [`docs/INFRASTRUKTURA_6.0.md`](docs/INFRASTRUKTURA_6.0.md).

> **5.0.0-dev – NEMESIS Connect (`core-5.0-dev` ág).** Saját, Discordtól független közösségi platform a meglévő fiók- és jogosultságrendszerre építve: valós idejű chat (WebSocket, csatornák, kategóriák, privát és csoportos beszélgetések, válasz, szerkesztés, reakció, rögzítés, olvasatlan, keresés, csatolmányok); hangszobák és hívások önállóan üzemeltetett **LiveKit** SFU-val (push-to-talk, eszközválasztás, kamera, képernyőmegosztás); közösség (barátok, tiltás, profil, jelvények, rangok, hírfolyam, csoportok, események); szigorú IC/OOC elkülönítés; frakciókommunikáció automatikus hozzáférés-megvonással; support-központ; whitelist-interjúközpont; moderáció négy szem elvű privátüzenet-vizsgálattal; tulajdonosi Connect-központ; telepíthető PWA. Mellette a **4.1 javítások**: okmány-kulcsgyűrű kulcscserével, lejárt bírságok szabályozott kezelése, állami terhelésteszt. **130/130 automatikus teszt zöld**, kétfelhasználós böngészős elfogadás 9/12 sikeres + 3 ellenőrizetlen (hang/videó/képernyőmegosztás – nincs LiveKit a fejlesztői környezetben), 1000 WS-kapcsolatos terhelésteszt vesztés és duplikáció nélkül. **Nem élesíthető:** a helyi Docker-teszt és a valódi hangteszt nyitott. Részletek: [`docs/CORE5.md`](docs/CORE5.md) · [`docs/HELYI_INDITAS.md`](docs/HELYI_INDITAS.md) · [`docs/MIGRACIO_5.0.md`](docs/MIGRACIO_5.0.md) · [`docs/TESZTJELENTES_5.0.md`](docs/TESZTJELENTES_5.0.md) · [`docs/BIZTONSAGI_JELENTES_5.0.md`](docs/BIZTONSAGI_JELENTES_5.0.md) · [`docs/ISMERT_HIBAK_5.0.md`](docs/ISMERT_HIBAK_5.0.md) · [`docs/INFRASTRUKTURA_5.0.md`](docs/INFRASTRUKTURA_5.0.md).

> **4.0.0-dev – Government & Public Services (`core-4.0-dev` ág).** A fiktív NEMESIS RP államigazgatás: 12 intézmény saját főkönyvi számlával, rangokkal és IC jogosultságokkal; **Ügyfélkapu** (aláírt, megváltoztathatatlan fiktív okmányok, kérelmek, bírságok, adó, járműügyek); **rendőrségi MDT** (naplózott, szolgálathoz kötött lekérdezések, esetek, bizonyítékok, elfogatóparancs, letartóztatás); **diszpécserközpont** jogosultsághoz kötött térképpel; **mentőszolgálat** (csak virtuális IC adatok); **igazságszolgáltatás** verziózott törvénykönyvvel, ítélettel, fellebbezéssel és végrehajtással; **büntetés-végrehajtás** szerveroldali, megkerülhetetlen időszámítással; **közlekedési hatóság**; Owner „Állam” fül. 90/90 automatikus teszt zöld (69 korábbi + 21 új), böngészős teszt lefutott. **A helyi Docker-teszt továbbra is kötelező, nyitott élesítési feltétel – a 4.0 nem élesíthető.** A 3.1 a `master` ágon / `v3.1.0` címkén változatlan. Részletek: [`docs/CORE4.md`](docs/CORE4.md) · [`docs/MIGRACIO_4.0.md`](docs/MIGRACIO_4.0.md) · [`docs/TESZTJELENTES_4.0.md`](docs/TESZTJELENTES_4.0.md) · [`docs/ISMERT_HIBAK_4.0.md`](docs/ISMERT_HIBAK_4.0.md).

**3.1 – stabilizációs mérföldkő:** az időszakosan bukó teszt azonosítva és javítva (adatbázis-kapcsolatkeret); gyorsabb, holtpontmentes könyvelés (`ledger_post()`); számlaegyenleg csak főkönyvi tétellel változhat (adatbázis-trigger); az ütemező automatikus terhelései alapból kikapcsolva; forgalom nélkül nincs árcsökkenés; a mock adapter élesben technikailag tiltott. Részletek: [`docs/CORE31.md`](docs/CORE31.md) · [`docs/TESZTJELENTES_3.1.md`](docs/TESZTJELENTES_3.1.md) · [`docs/MIGRACIO_3.1.md`](docs/MIGRACIO_3.1.md) · [`docs/ISMERT_HIBAK_3.1.md`](docs/ISMERT_HIBAK_3.1.md) · **helyi Docker-teszt: [`docs/DOCKER_HELYI_TESZT.md`](docs/DOCKER_HELYI_TESZT.md)**.

**Újdonság a 3.0-ban – élő gazdaság:** vállalkozások (EV, Bt., Kft., Zrt.) saját céges számlával, telephelyekkel, engedélyekkel és üzletrésszel; 15 munkakör, állásportál, munkaszerződés, bérszámfejtés; nyersanyag-import, gyártás receptek alapján; fuvarozás szállítólevéllel és fuvarbörzével; játékosboltok valódi készlettel; Bank 2.0 (hitelek, ütemterv, bankkártya); adók és állami költségvetés; árindex, infláció, munkanélküliség csak teljesült ügyletekből; szerveroldali világidő idempotens ütemezett eseményekkel; Game Bridge v1 (jelenleg csak Mock Adapter). Részletek: [`docs/CORE3.md`](docs/CORE3.md) · frissítés: [`docs/MIGRACIO_3.0.md`](docs/MIGRACIO_3.0.md) · tesztjelentés: [`docs/TESZTJELENTES_3.0.md`](docs/TESZTJELENTES_3.0.md) · ismert hibák: [`docs/ISMERT_HIBAK_3.0.md`](docs/ISMERT_HIBAK_3.0.md).

> Az NFt kizárólag virtuális játékpénz – nincs valódi pénzre váltás, kriptovaluta vagy blokklánc.

| Réteg | Technológia |
|---|---|
| API | Node 22, TypeScript, NestJS 10, REST, Swagger (`/api/docs`) |
| Adatbázis | PostgreSQL 16, Kysely (típusos SQL), verziózott SQL-migrációk |
| Gyorsítótár / rate limit | Redis 7 |
| Web | a meglévő `apps/web/index.html` (élő + demó mód), telepíthető PWA |
| Valós idő / hang | WebSocket (`ws`) + Redis pub/sub; LiveKit WebRTC SFU (opcionális, önállóan üzemeltetett) |
| Kiszolgálás | Caddy (statikus web + `/api` proxy, automatikus HTTPS) |
| Üzemeltetés | Docker Compose (közös alap + dev/prod rátét), automatikus mentés |

## Gyors indítás (saját gépen)

Előfeltétel: **Docker Desktop** (Windows-on WSL2 háttérrel). A `nemesis.sh` Windows-on Git Bash-ből vagy WSL-ből fut.

```bash
./nemesis.sh dev up        # build + indítás + migráció + tulajdonosi fiók + fejlesztői pénzkészlet
```

Ezután:
- Weboldal: http://localhost:8080
- API dokumentáció: http://localhost:8080/api/docs
- Fejlesztői levelek (a megerősítő linkek itt jelennek meg, valódi e-mail nem megy ki): http://localhost:8080/api/dev/mail
- Tulajdonosi belépés: `owner` / `Tulajdonos2026` (a `.env.dev`-ben állítható)

Hasznos parancsok:

```bash
./nemesis.sh dev logs api      # naplók
./nemesis.sh dev verify        # teljes főkönyv-ellenőrzés (egyenleg + hash-lánc)
./nemesis.sh dev backup        # kézi mentés
./nemesis.sh dev restore backups/dev/nemesis_….dump
./nemesis.sh dev psql          # adatbázis-konzol
./nemesis.sh dev down
```

Dockeres füstteszt (első indításkor ajánlott): `./scripts/docker-smoke.sh`

Éles környezet: lásd [docs/UZEMELTETES.md](docs/UZEMELTETES.md).

## Dokumentáció

- [docs/CORE5.md](docs/CORE5.md) – **5.0: NEMESIS Connect – chat, hang, közösség, support, interjú, moderáció** · [docs/HELYI_INDITAS.md](docs/HELYI_INDITAS.md) – pontos helyi indítás Dockerrel és Docker nélkül
- [docs/CORE4.md](docs/CORE4.md) – 4.0: állam és közszolgáltatások
- [docs/CORE2.md](docs/CORE2.md) – **2.0: tulajdonrendszer, piactér, térképszerkesztő, Owner Control Center, elfogadási kritériumok**
- [docs/INFRA_ELLENORZES.md](docs/INFRA_ELLENORZES.md) – infrastruktúra-ellenőrzés és a Dockeres indítás állapota
- [docs/ARCHITEKTURA.md](docs/ARCHITEKTURA.md) – felépítés, modulok, szerepkörök, biztonság, döntések
- [docs/GAZDASAG.md](docs/GAZDASAG.md) – NFt főkönyv: kettős könyvelés, garanciák, számlák
- [docs/API.md](docs/API.md) – végpontok áttekintése
- [docs/UZEMELTETES.md](docs/UZEMELTETES.md) – dev/prod szétválasztás, mentés, visszaállítás, VPS-költöztetés
- [docs/TERHELESTESZT.md](docs/TERHELESTESZT.md) – 300 játékos terhelésteszt és eredmények
- [docs/UTITERV.md](docs/UTITERV.md) – mi van kész, mi jön a következő fázisokban

## Tesztek

```bash
cd apps/api && npm ci && npm run build
DATABASE_URL=postgres://…/nemesis_test REDIS_URL=redis://localhost:6379/1 RATE_LIMIT=off npm test
```
**130 automatikus teszt** valódi PostgreSQL-lel, Redisszel, HTTP- és WebSocket-kliensekkel (9 tesztcsomag) – részletek: [docs/TESZTJELENTES_5.0.md](docs/TESZTJELENTES_5.0.md).
- `connect.e2e` (30): chat, WebSocket, duplikáció, sorrend, újracsatlakozás, XSS, spam, fájlbiztonság, DM-védelem, frakció-hozzáférés, IC/OOC, közösség, support, interjú, moderáció, owner.
- `core41.e2e` (10): okmány-kulcsgyűrű és 4.0-kompatibilitás (migrációs teszt), lejárt bírságok.
- `gov.e2e` (21): 4.0 állami modulok. `core31.e2e`, `economy.e2e`, `property.e2e`, `core.e2e`, `security.e2e`, `unit`: a korábbi kiadások tesztjei változatlanul.

Böngészős elfogadás (5.0, két valódi felhasználó + mobil): [`scripts/acceptance-5.0/`](scripts/acceptance-5.0/).
Böngészős E2E (Playwright, futó rendszer ellen): `tests/e2e/prepare_players.py`, majd `tests/e2e/acceptance_browser.py` és `tests/e2e/owner_center_browser.py` (`NEMESIS_URL` környezeti változóval).
