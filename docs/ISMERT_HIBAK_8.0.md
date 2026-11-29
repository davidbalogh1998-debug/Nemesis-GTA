# Ismert hibák és korlátok – CORE ENGINE 8.0-dev

> **A rendszer továbbra sem tekinthető élesítésre késznek.** Az A-pontok mindegyike kötelező élesítési feltétel.

## A. Élesítést blokkoló pontok

| # | Pont | Állapot |
|---|---|---|
| A1 | Helyi Docker-teszt | Ebben a környezetben nem futtatható. A 0023–0028 migrációkkal egy éles adatbázis másolatán is el kell végezni. |
| A2 | LiveKit (hangrádió, hang, videó, képernyőmegosztás) | Ellenőrizetlen; a rendőrségi hangrádió **nem jelölhető működőnek**. A szöveges rádió (Connect) tesztelt. |
| A3 | Hiteles GTA VI játékadapter | Hiányzik – lásd [`GTA6_FUGGOSEGEK_8.0.md`](GTA6_FUGGOSEGEK_8.0.md). |
| A4 | Hivatalos ClamAV-adatbázis | Csak EICAR-teszt. |
| A5 | Valódi push-szolgáltatók | Csak saját push-mock. |
| A6 | Böngészőkompatibilitás | A Chrome és a WebKitGTK tesztelt. A Firefox, az Edge, a valódi Safari (macOS / iOS) és a valódi mobilkészülékek nem. |
| A7 | Külső biztonsági audit / behatolásteszt | Nem készült. |
| A8 | Terhelési célok | A 10 perces mérésen a késleltetési célok **nem teljesültek** (7.1-es profil: nem pénzügyi p95 468 ms, pénzügyi p95 1 154 ms; rendőrségi profil: 588 / 1 052 ms). A sértetlenségi célok teljesültek. Célgépen, külön DB-szerverrel kell újramérni ([`TELJESITMENY_8.0.md`](TELJESITMENY_8.0.md)). |
| A9 | Gazdasági alapértékek | A 7.2-es automatikus keret mellett a tisztán bűnözői stratégia nem jövedelmezőbb a legálisnál. Gyenge rendőri jelenlétnél viszont a vegyes stratégia óránként kb. 2,2×. Indulás előtt tulajdonosi döntés szükséges ([`CORE72_JAVITASI_JELENTES.md`](CORE72_JAVITASI_JELENTES.md) 4. pont). |

## B. Funkcionális hiányok és korlátok (CORE 8.0)

1. **Fizikai rendőri lépések:**
   - A bilincselés, a mozgatás és előállítás, a motozás jelenléte, a sebességmérés, a rendszámolvasás és a kamera csak nyilvántartási szinten működik.
   - A fizikai igazolás (`physical_verified`) mindig `false`, amíg nincs hiteles adapter.
   - A bilincselés és előállítás fizikai megerősítésére még nincs bridge-esemény (csak tervezett).
2. **Élő diszpécsertérkép:**
   - A 4.0 Diszpécserközpont térképe mutatja a 8.0 járőregységeket is.
   - Pozíció csak Game Bridge-ből érkezhet. Élesben a szimulált pozíció rejtve marad, ezért adapter nélkül élesben üres a térkép.
3. **Modulkikapcsolás:** a 10 modulkapcsolós rendőrségi modul a közös `requireModule` kaput használja; az egyenkénti kikapcsolást külön e2e teszt nem ellenőrzi. A `police.radio` nem modulkapcsolós.
4. **Bizonyíték-integritás:**
   - A triggerek és a hash-lánc alkalmazásszinten védenek.
   - Adatbázis-szuperfelhasználó ellen nem: a triggerek kikapcsolhatók, a teljes lánc újraszámolható.
   - Élesben külön DB-szerepkör és külső naplóexport (WAL-archív) kell.
5. **Bírság idempotenciája:**
   - Az új kulcsos bírságok (`fines.idempotency_key`) tökéletesen idempotensek.
   - A fejlesztés közbeni, `[kulcs]` szövegjelöléses bírságok (csak fejlesztői adatbázison) nem kerültek át.
6. **Fejlesztői adatbázis-javítás:** a `0026` korai változata (`duty_session_id bigint`) a `nemesis_dev`-en kézi `ALTER`-rel és checksum-frissítéssel lett igazítva. Más adatbázist nem érint.
7. **Vizsgakérdések:** fix, beépített absztrakt kérdésbank (`EXAM_BANK`); a tulajdonos a kérdésszámot és a küszöböt állítja, a kérdéseket nem szerkesztheti.
8. **Erősítéskérés:** a kérő egység saját magát nem válaszolhatja meg (`NOT_OPEN`). Automatikus lezárás csak vállaláskor történik, időkorlát nincs.
9. **Ügyvédi jelenlét:**
   - A `lawyerPresent` jelölést a kihallgató rendőr adja meg.
   - A játékbeli jelenlétet adapter nélkül a szerver nem igazolhatja.
   - Visszaélés a belső ellenőrzésen át vizsgálható (a napló rögzíti).
10. **Bírósági átadás:**
    - Az intézkedés bíróságnak adása a 4.0 ügyet `SUBMITTED` állapotba teszi.
    - A vádemelés és az ítélet a meglévő 4.0 bírósági úton történik, külön lépésben.
11. **Eszközök:** valódi modellek, textúrák és licenc nincsenek; minden eszköz integrációs állapota „nincs integrálva”.
12. **Teljesítmény:**
    - A rendőrségi bírság p95-e 1,1 s; ugyanaz a főkönyvi és adatbázis-telítettség okozza, mint a pénzügyi végpontoknál.
    - Új hiba nem jelentkezett.

## C. A 7.1-ből megmaradt korlátok

A [`ISMERT_HIBAK_7.1.md`](ISMERT_HIBAK_7.1.md) B-pontjai közül a 7.2 lezárta:
- 1. pont (pénzügyi minijátékok);
- 2. pont (fizikai lépések az Interaction Engine-ben);
- 5. pont (látogatás célzott tesztje).

A többi változatlanul érvényes.
