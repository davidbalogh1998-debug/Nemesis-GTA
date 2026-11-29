# Ismert hibák és korlátok – CORE ENGINE 7.0-dev (CORE 6.1 + NEMESIS UNDERWORLD)

> **A rendszer továbbra sem tekinthető élesítésre késznek.** Az A-pontok mindegyike élesítési feltétel.

## A. Élesítést blokkoló pontok

| # | Pont | Állapot / teendő |
|---|---|---|
| A1 | **Helyi Docker-teszt** | Ebben a környezetben nem futtatható; a 7.0-ra is el kell végezni ([`DOCKER_HELYI_TESZT.md`](DOCKER_HELYI_TESZT.md)), a 0016–0020 migrációkkal egy éles adatbázis másolatán. |
| A2 | **Hang / videó / képernyőmegosztás / telefonos hanghívás – ellenőrizetlen** | Nincs LiveKit a környezetben (változatlan az 5.0 óta). |
| A3 | **Hiteles játékadapter hiányzik** | Minden fizikai lépés (akció: megérkezés, menekülés, átadás; verseny: ellenőrzőpont, cél) csak a Mock Adapterrel, teszt-fiókokon volt tesztelve. Valódi GTA VI API-t vagy modellazonosítót a rendszer nem feltételez. A versenyek `verification = MOCK_ONLY`. |
| A4 | **Hivatalos ClamAV-adatbázis** | Csak EICAR-teszt (változatlan). |
| A5 | **Külső biztonsági áttekintés / behatolásteszt** | Nem készült. |
| A6 | **Böngészőkompatibilitás** | Firefox, Edge, valódi Safari (macOS / iOS), valódi mobilkészülékek nem tesztelve (csak Chrome és WebKitGTK). |
| A7 | **Valódi push-szolgáltatók** | Csak saját push-mock szerverrel tesztelve (változatlan). |
| A8 | **Terhelés a célgépen** | Minden mérés 2 vCPU-s gépen, a terhelővel közösen. A végpontonkénti 300 ms-os cél négy összetett írási végponton nem teljesül (p95: `life.ix.complete` 487, `uw.trade` 468, `life.buy` 424, `life.sms` 395 ms) – a kategória-szintű célok (nem pénzügyi p95 < 300, pénzügyi p95 < 1000 ms) teljesülnek. |

A 6.0-s **A3 (pénzmozgások sorosítása)** és **A9 (+36 99 telefonszám)** a 6.1-ben megoldva (CORE61_TELJESITMENY).

## B. Funkcionális hiányok / korlátok

1. **A specifikáció csonka**: a csatolt dokumentum a 14. pontnál (Criminal Reputation) megszakadt. A 14. pont a megadott elemekkel készült;
   esetleges 15+ pontok nincsenek megvalósítva.
2. **Fejtörők**: három absztrakt típus (kódfejtés, sorba rendezés, időzítés). Új típus kódváltozást igényel; a heist-definíciók (lépések, szerepek)
   szerkezete migrációval változtatható, a tulajdonosi felületen csak az egyensúlyi paraméterek (aktív, várakozások, napi keret, jutalom, riasztási esély).
3. **Új bűncselekmény-típus** felvétele a felületről nincs (a `crime_defs` sor SQL-lel vagy migrációval vehető fel; a felület ezután szerkeszti).
4. **Területhatár**: a térképszerkesztő rajzolja (TERRITORY típus); a terület típusa és jutalma a tulajdonosi Alvilág fülön állítható.
   Új terület alapból NORMAL, ha a szerkesztő nem ad meg típust.
5. **Zsákmány**: kizárólag NPC-forrásból keletkezik; játékos ingatlanából valódi tárgy nem tűnik el. A `crime_player_property_loot`
   beállítás fenntartott (jelenleg nincs hatása).
6. **Rendőrség**: a nyomok a CORE 4.0 esetbe kerülnek; a bírósági felhasználás a 4.0 meglévő bizonyíték-folyamatán át történik.
   A gyanúsított esetbe vétele a meglévő MDT-n (résztvevő hozzáadása). Automatikus „gyanúsított-javaslat” nincs (szándékosan).
7. **Feketepiaci ár**: az egységár a tranzakció eleji állapotból számolódik (a terhelési javítás óta); nagyon nagy egyidejű forgalomnál
   két vevő ugyanazt az árat kaphatja – a készlet ettől függetlenül soha nem lépi túl a valóságot (atomi csökkentés).
8. **Versenyek**: a helyezést a Game Bridge-időmérés adja; amíg nincs hiteles adapter, a valós versenyek csak RP-alapon, kézi szervezéssel működnek.
9. **Bandák**: egy karakter egy bandának és egy bűnszervezetnek lehet tagja egyszerre. A logó a Connectbe feltöltött saját, víruskereséssel
   ellenőrzött kép azonosítójával állítható (a felületen kézi azonosító-megadással – képválasztó nincs).
10. **Naplók ritkítása** nincs (akcióesemények, nyomnapló, versenyesemények).
11. A 6.0 B-listájának pontjai (bútor-objektum, ruházati modellek, telefonos MMS, rehabilitáció stb.) változatlanul érvényesek;
    a 6.0 B5 (bűnözői megítélés változása) a 7.0-val megoldva, a B12 (`connect.bootstrap` lassú) a 6.1/7.0-ban megoldva (p95 ~0,2 s).

## C. Fejlesztés közben talált és javított hibák (6.1 / 7.0)

| Hiba | Javítás |
|---|---|
| A „helyszínenként egy aktív esemény” egyedi index nem működött célpont nélküli akcióknál (NULL ≠ NULL) | `0020_underworld_fixes.sql`: `COALESCE(target_ref, '')` |
| A térkép-DTO nem engedte az új helyszíntípusokat (TERRITORY, JEWELRY, CASINO) | DTO-bővítés |
| A csoport-feloszlatás indoklását nem ellenőrizte a szerver | min. 10 karakter kötelező |
| Egy javítás tévesen a vezetőváltásba is bekerült (indoklást várt) – a tesztek nem fogták meg, mert a Jest nem ellenőriz típust | eltávolítva; a vezetőváltás tesztet kapott; build előtt kötelező `tsc --noEmit` |
| 7.0 terhelés: feketepiaci vétel p95 7 s (népszerű áru sorzárja a főkönyvi zárra várva) | késői zárolás: atomi készletcsökkentés + főkönyvi tétel a tranzakció végén |
| 7.0 terhelés: `connect.bootstrap` p95 1,5 s (banda-csatornák N+1 hozzáférés-ellenőrzése) | bandatagságok előzetes, egyszeri lekérdezése |
| Felület: a meghívás elfogadása után a feketepiac „zárva” maradt (elavult adat) | fülváltáskor és oldalra lépéskor friss lekérdezés |
| Felület: a csoportjogosultság neve nem egyezett (RELATIONS ↔ DIPLOMACY), a kapcsolat-gomb nem jelent meg | javítva |
| Felület: az oldalsáv még „v6.0.0-dev” verziót mutatott | 7.0.0-dev |
| 6.0 teszt: a `game.crime` mint „tervezett” modul példája elavult (a 7.0 megvalósítja) | a teszt ugyanazt a szabályt a `game.fuel` modullal ellenőrzi |

## D. Környezeti korlátok (ebben a fejlesztői környezetben)

- Docker nem érhető el → Docker Compose, LiveKit és a `clamav` konténer nem indítható.
- A ClamAV hivatalos adatbázisa, a Firefox, a Playwright Firefox/WebKit és a GitHub-kiadások letöltése tiltott.
- 2 vCPU, a terhelésgenerátor ugyanazon a gépen fut → a mért abszolút értékek ehhez a géphez tartoznak.
