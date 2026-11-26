# Tesztjelentés – CORE ENGINE 5.0-dev (NEMESIS Connect) és 4.1 javítások

Dátum: 2026. november 26. · Ág: `core-5.0-dev` · Környezet: Linux fejlesztői konténer, **2 CPU-mag**, Node 22,
PostgreSQL 16, Redis 7, API 2 workerrel (`API_WORKERS=2`), böngésző: Google Chrome (Playwright).

> **Nem élesíthető.** A helyi Docker-teszt ebben a környezetben nem futtatható (Docker nem elérhető), ezért továbbra is
> nyitott, kötelező élesítési feltétel. A hang-/videó-/képernyőmegosztás médiaútja **ellenőrizetlen** (nincs LiveKit-szerver).

## 1. Összefoglaló

| Terület | Eredmény |
|---|---|
| Automatikus tesztek | **130 / 130 zöld** (90 korábbi változatlanul + 10 új 4.1 + 30 új Connect) |
| Kétfelhasználós böngészős elfogadás (14. pont) | **9 sikeres, 0 sikertelen, 3 ellenőrizetlen** (hang, beszélgetés hangon, képernyőmegosztás) |
| Terhelés – valós (300 felhasználó, 1000 WS, 60 s) | 0 vesztés, 0 duplikáció, 206 erőszakosan bontott kapcsolat mind pótolt; gazdasági p95 17 → 37 ms |
| Terhelés – 4× csúcs (132 üzenet/s) | 0 vesztés, 0 duplikáció; gazdasági p95 17 → 383 ms (jelentős lassulás – lásd 4.3) |
| Állami modulok terhelése (4.1) | valós fázis 215,6 kérés/s, p95 18 ms, 0 váratlan hiba; főkönyv rendben, 0 duplikált bírságbefizetés |
| Hang 50 résztvevővel | **nem mérve** (SFU nélkül nem mérhető) |
| Helyi Docker-teszt | **nem futtatható ebben a környezetben – nyitott** |

## 2. Automatikus tesztek

Futtatás: `cd apps/api && npx jest --runInBand` (valódi PostgreSQL és Redis, valódi HTTP és WebSocket kliensekkel).

```
PASS test/connect.e2e.spec.ts   (30)
PASS test/gov.e2e.spec.ts       (21)
PASS test/core.e2e.spec.ts
PASS test/property.e2e.spec.ts
PASS test/economy.e2e.spec.ts
PASS test/core31.e2e.spec.ts
PASS test/core41.e2e.spec.ts    (10)
PASS test/security.e2e.spec.ts
PASS test/unit.spec.ts
Tests: 130 passed, 130 total
```

A 90 korábbi teszt **változatlan** (egy beállításkulcs-elnevezési szabályt tartó unit-teszt miatt a Connect beállítást
neveztük át `chat_msgs_per_window`-ra, nem a tesztet módosítottuk).

### 2.1 Új tesztek – 4.1 (`core41.e2e`)

1. 4.0-ban kiállított okmány a 0010 migráció után is ellenőrizhető (`legacy-v1`, 1-es verzió) – a teszt 0009-ig migrál, 4.0-s
   aláírással okmányt hoz létre, majd lefuttatja a 0010+ migrációkat
2. új aktív kulcs: az új okmány kid-et és 2-es verziót kap, a régi érvényes marad
3. kulcscsere (a → b): korábbi okmányok ellenőrizhetők, az új a b kulccsal készül
4. kulcs hiánya → „nem ellenőrizhető”, nem „hamis”
5. titok nem kerül API-válaszba, auditba, adatbázisba; kid / verzió nem írható át
6. alapállapot: lejárt bírsággal semmi nem történik
7. indoklás nélkül nem futtatható; az előnézet nem módosít
8. OVERDUE + egyszeri pótlék, ismételt futás nem számol újra, auditálva
9. automatikus behajtás csak bekapcsolva, türelmi idő után, pontosan egyszer; kézi fizetéssel sem duplázódik
10. a játékos pótlékkal fizeti; fedezethiánynál a behajtás kihagyja

### 2.2 Új tesztek – Connect (`connect.e2e`, a 13. pont követelményei szerint)

| # | Teszt | 13. pont követelménye |
|---|---|---|
| 1 | bejelentkezés → barátkérelem → elfogadás → DM → nyilvános csatorna → valós idejű kézbesítés WS-en | valós idejű kézbesítés |
| 2 | kép: feltöltés, csatolás, letöltés jogosultsággal; idegen nem tölti le | fájlfeltöltés, jogosulatlan elérés |
| 3 | hangszoba: LiveKit nélkül 503; beállított kulccsal jogosultság alapú token, felvételi jog nélkül | hangszoba-jogosultság |
| 4 | support ticket létrehozása az elfogadási folyamatban | ticket |
| 5 | 50 párhuzamos üzenet: egyedi, szigorúan növekvő azonosító, egyező sorrend | üzenetsorrend |
| 6 | ugyanaz a `clientMsgId` 5× párhuzamosan → 1 üzenet, ismétlés „replayed” | duplikáció |
| 7 | válasz, szerkesztés (csak saját), reakció, rögzítés (csak kezelő), törlés, keresés | üzenetfunkciók |
| 8 | XSS: HTML szövegként tárolódik, a kliens escape-el; vezérlőkarakter, túl hosszú üzenet elutasítva | XSS |
| 9 | spamvédelem: üzenetkorlát és ismételt tartalom | spam |
| 10 | DM: harmadik fél és **adminisztrátor** sem olvashatja; vizsgálat csak négy szem elvével | privát üzenet védelme |
| 11 | frakciócsatorna: csak tag éri el; tagság megszűnésekor azonnal megszűnik (REST + WS) | frakció-jogosultság |
| 12 | IC/OOC: IC-ben karakter a szerző, felhasználói adat nincs; IC DM karakterek között | IC/OOC |
| 13 | közleménycsatornába csak `connect.manage` ír | csatornajog |
| 14 | tiltás: DM, barátkérelem tiltva, profil rejtett; feloldás után működik | tiltás |
| 15 | profil, láthatatlan státusz, adatvédelem (DM csak barátoktól), jelvény | profil |
| 16 | bejegyzés, hozzászólás, reakció, hírfolyam (barátoknak szóló bejegyzés idegennek nem látszik) | közösség |
| 17 | csoport (jóváhagyásos), csoportcsatorna, esemény jelentkezéssel és létszámkorláttal | közösség |
| 18 | ticket: ügyintézői sor, belső jegyzet rejtett, kiosztás, állapot, előzmény, statisztika | ticket |
| 19 | érzékeny ticket csak `support.sensitive` vagy kiosztott ügyintézőnek | ticket-jogosultság |
| 20 | interjú: időpont → foglalás → váróterem → privát szoba → értékelés → elfogadás (PLAYER) → értesítés | interjúfolyamat |
| 21 | elutasítás után újrapróbálkozás a türelmi idővel | interjúfolyamat |
| 22 | némítás, lejárat, hierarchia; korlátozás (csak privát) | moderáció |
| 23 | közösségi kitiltás csak magasabb joggal; a kitiltott nem ír, nem tölt fel | moderáció |
| 24 | fájlbiztonság: álcázott HTML, SVG, futtatható, archív tiltva; méretkorlát; profilkép csak kép | tiltott fájltípus |
| 25 | WS: hitelesítés nélkül / hibás tokennel / idegen Originről nem csatlakozik | WS-hitelesítés |
| 26 | újracsatlakozás: kimaradt üzenetek sorrendben, duplikáció nélkül (resume) | újracsatlakozás |
| 27 | kijelentkezés / munkamenet visszavonása: a WS azonnal bezárul | munkamenet-visszavonás |
| 28 | 20 felhasználó × 10 üzenet + 20 WS-figyelő: nincs vesztés, nincs duplikáció | terhelés |
| 29 | „újraindítás” (új alkalmazáspéldány) után minden adat megmarad | szerverújraindítás |
| 30 | csatorna, hangszoba, rang létrehozása auditálva; statisztika; játékos nem éri el | owner-központ |

## 3. Kétfelhasználós böngészős elfogadási teszt (14. pont)

Szkript: [`scripts/acceptance-5.0/`](../scripts/acceptance-5.0/) (`reset.sh`, majd `node accept.js`). Valódi Chrome, két külön
böngészőkontextus (két valódi felhasználó: `vevo1` / Kiss Anna és `vevo2` / Nagy Péter), plusz stábtag (`owner`), whitelist-jelentkező
(`jatekos1`) és egy mobil kontextus (390×844, érintőképernyő). Minden lépés a felületen keresztül történik; a szkript csak
ellenőrzésre olvas az API-ból. Kimenet: [`kepek/5.0/elfogadas_kimenet.txt`](kepek/5.0/elfogadas_kimenet.txt), képernyőképek: [`kepek/5.0/`](kepek/5.0/).

| # | Lépés | Eredmény | Megjegyzés |
|---|---|---|---|
| 1 | bejelentkezés | **sikeres** | két külön fiók, karakterválasztás |
| 2 | barátnak jelölik egymást | **sikeres** | keresés → jelölés A-nál, B élő értesítést kap, elfogadja |
| 3 | privát üzenet | **sikeres** | A új beszélgetést nyit, B-nél megjelenik |
| 4 | nyilvános csatorna | **sikeres** | valós idejű, újratöltés nélkül; B válasza A-nál megjelenik |
| 5 | képmegosztás | **sikeres** | feltöltés, tartalomellenőrzés, B-nél betöltődik (64×40 px) |
| 6 | belépés hangszobába | **ellenőrizetlen** | nincs LiveKit; a felület helyesen letiltja a csatlakozást és jelzi az okát |
| 7 | beszélgetés hangon | **ellenőrizetlen** | médiaút nem tesztelhető |
| 8 | képernyőmegosztás | **ellenőrizetlen** | médiaút nem tesztelhető |
| 9 | support ticket | **sikeres** | ticket létrejön, részletnézet megnyílik |
| 10 | whitelist-interjúra jelentkezés | **sikeres** | jelentkezés → vizsga (a felületen) → stáb továbbengedi → stáb időpontot nyit (felületen) → jelentkező foglal → váróterem → a stáb tábláján megjelenik, értesítést kap |
| 11 | frakciócsatorna jogosultság alapján | **sikeres** | B (Kormányablak) látja, A nem; A közvetlen API-hívása: `CHANNEL_FORBIDDEN` |
| 12 | mobil nézet | **sikeres** | lista ↔ beszélgetés, vissza gomb, üzenetküldés, 0 px vízszintes túlcsordulás, koppintásra eszköztár |

JavaScript-hibák: egyik kontextusban sem volt futásidejű hiba. Az egyetlen konzolbejegyzés minden kontextusban a bejelentkezés
előtti, várt `401 /api/auth/refresh` (nincs még munkamenet).

A teszt közben talált és javított hibák:

- a megnyitott Barátok fül nem frissült élő barátkérelem-értesítésre → az értesítés típusa alapján a barát-, ticket-, interjú- és
  csoportlisták érvénytelenítődnek és újrarajzolódnak;
- mobilon minden üzenet mellett állandóan látszott a reakció-eszköztár → érintőképernyőn csak a megérintett üzenetnél jelenik meg.

A 10. lépésben a vizsgát a szkript a dev adatbázisból kiolvasott helyes válaszokkal tölti ki (a „szabályt ismerő” jelentkezőt
szimulálja); a válaszkulcs nem kerül a repóba.

## 4. Terheléses tesztek

### 4.1 Connect – valós terhelés

`node dist/loadtest/connect.js 300 1000 60 50` – kimenet: [`meresek/connect_terheles_valos.txt`](meresek/connect_terheles_valos.txt)

- 300 közösségi felhasználó, **1000 egyidejű WebSocket-kapcsolat** (felhasználónként több eszköz), 10 teszt-csatorna + általános csatorna
- 1000/1000 kapcsolat 1,7 s alatt felépült, 0 hitelesítési hiba; a tulajdonosi statisztika 1000 kapcsolatot és 300 online felhasználót mutatott
- 2262 üzenet (37,7 üzenet/s), **528 600 kézbesítés (8 810 / s)**
- ack-késleltetés p50 11 / p95 52 / p99 165 ms; kézbesítési késleltetés p50 19 / p95 64 / p99 186 ms
- **elveszett: 0, duplikált kézbesítés: 0, duplikált üzenet az adatbázisban: 0**
- futás közben 206 kapcsolat erőszakos bontása (hálózati hiba): mind újracsatlakozott, resume-mal 5 276 kimaradt üzenetet pótolt;
  1 ack-időtúllépés, amelyet ugyanazzal az azonosítóval újraküldve a szerver visszajátszott (nem keletkezett duplikátum)
- CPU a chat-fázisban: API 37% (1 mag = 100%), PostgreSQL 9%

### 4.2 Gazdasági tranzakciók chatterhelés nélkül és alatt

50 gazdasági szereplő (egyenleg, tranzakciótörténet, utalás), ~130 kérés/s:

| | p50 | p95 | p99 |
|---|---|---|---|
| alapvonal (chat nélkül) | 7 ms | 17 ms | 24 ms |
| valós chatterhelés alatt | 9 ms | 37 ms | 79 ms |
| 4× csúcs chatterhelés alatt | 85 ms | 383 ms | 632 ms |

Valós terhelésnél a lassulás néhány tíz ms (nem jelentős). **4× csúcsnál a lassulás jelentős.** A mérésnél a terhelésgenerátor
(1000 WS-kliens, ~31 000 bejövő üzenet/s feldolgozása) ugyanazon a 2 magon fut, mint az API és az adatbázis, így ez az érték
pesszimista – de a követelményt („ne lassítsa jelentősen”) csúcsterhelésre ebben a felállásban **nem teljesíti**. Javaslat és
méretezés: [`INFRASTRUKTURA_5.0.md`](INFRASTRUKTURA_5.0.md), [`ISMERT_HIBAK_5.0.md`](ISMERT_HIBAK_5.0.md).

### 4.3 Connect – 4× csúcs

`SEND_EVERY_MS=2000 node dist/loadtest/connect.js 300 1000 30 50` – [`meresek/connect_terheles_csucs.txt`](meresek/connect_terheles_csucs.txt):
132,5 üzenet/s, 941 000 kézbesítés (31 367 / s), **0 vesztés, 0 duplikáció**, 187 bontott kapcsolat mind pótolt;
ack p95 684 ms, kézbesítés p95 695 ms; CPU: API 70%, PostgreSQL 59%.

### 4.4 Állami modulok (4.1)

`node dist/loadtest/gov.js` – [`meresek/allam_terheles_4.1.txt`](meresek/allam_terheles_4.1.txt): valós fázis 215,6 kérés/s,
p50 5 / p95 18 / p99 32 ms, 0 váratlan hiba; csúcs fázis 591 kérés/s, p95 351 / p99 1043 ms; főkönyv rendben,
274 kifizetett bírság = 274 FINE főkönyvi tétel, 0 duplikáció.

### 4.5 Hang és videó

**Nem mérve.** Az 50 résztvevős hangszoba, a párhuzamos szobák és a videó/képernyőmegosztás terhelése LiveKit SFU nélkül nem mérhető.
Az SFU terhelése az API-tól független (külön folyamat és hálózati út), ezért külön kell mérni – a módszer az
[`INFRASTRUKTURA_5.0.md`](INFRASTRUKTURA_5.0.md) 6. pontjában.

## 5. Ami nincs tesztelve (és nem állítjuk működőnek)

- hang, videó, képernyőmegosztás tényleges átvitele; TURN mögötti kapcsolat; automatikus újracsatlakozás médiaszinten
- 50 résztvevős hangszoba, hang-/videóterhelés
- Docker Compose indítás (`livekit` profil, `uploads` kötet, Caddy `/rtc` proxy) – a konfiguráció YAML-szinten validált, futtatva nem
- PWA telepítése valódi mobilkészülékre; böngészős értesítés háttérben (web push nincs megvalósítva)
- Safari / Firefox – a böngészős teszt Chrome-mal futott
