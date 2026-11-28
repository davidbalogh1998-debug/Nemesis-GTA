# Ismert hibák és korlátok – CORE ENGINE 6.0-dev

> **A rendszer továbbra sem tekinthető élesítésre késznek.** Az A-pontok mindegyike élesítési feltétel.

## A. Élesítést blokkoló pontok

| # | Pont | Állapot / teendő |
|---|---|---|
| A1 | **Helyi Docker-teszt** (3.1 óta öröklött) | Ebben a környezetben nem futtatható. A 6.0-ra is el kell végezni ([`DOCKER_HELYI_TESZT.md`](DOCKER_HELYI_TESZT.md)), most már az új `clamav` szolgáltatással és a `voice` profillal együtt. |
| A2 | **Hang, videó, képernyőmegosztás és telefonos hanghívás – ellenőrizetlen** | Nincs LiveKit a környezetben. Teendő valódi SFU-val: két felhasználó hangszobában; kamera; képernyőmegosztás; TURN mögötti (mobilnet) kapcsolat; újracsatlakozás; 50 résztvevős szoba; majd a telefonos hanghívás (`phone_voice_enabled=1`) kétfelhasználós próbája. Addig a telefon hanghívása **kikapcsolva marad** („nem elérhető”). |
| A3 | **Pénzmozgások sorosítása terhelés alatt** | A főkönyv hash-láncát egyetlen tranzakciós advisory lock sorosítja; 300 vegyes felhasználónál az átutalás / vásárlás p50 ~1,7 s (2 vCPU-n ~30–35 pénzmozgás/s a felső határ). Javaslat: a zárat a tranzakció legvégén, a tételbeszúrás előtt megszerezni (a zártartás rövidítése), vagy a hash-láncot aszinkron / kötegelt láncolásra, illetve számlacsoportonkénti láncokra bontani – a főkönyv integritása miatt csak külön, alapos teszteléssel. Nagyobb szerveren és külön terhelő géppel újramérendő. |
| A4 | **Hivatalos ClamAV-vírusadatbázis** | A letöltés itt tiltott; a detektálást csak EICAR-teszttel ellenőriztük. Élesítés előtt a `clamav` konténer `freshclam` frissítésével, valódi mintákkal ellenőrizendő. |
| A5 | **Külső biztonsági áttekintés / behatolásteszt** | Nem készült. |
| A6 | **Böngészőkompatibilitás** | Firefox, Edge, valódi Safari (macOS / iOS) és valódi mobilkészülékek nem tesztelve (csak Chrome és WebKitGTK). |
| A7 | **Valódi push-szolgáltatók** | Csak saját HTTPS push-mock szerverrel tesztelve; FCM / Mozilla / Apple-szolgáltatóval nem. |
| A8 | **Játékszerver-integráció** | A Game Bridge-et csak a Mock Adapter hajtotta (teszt-fiókokon). Nincs valódi játékszerver-oldali megvalósítás, ezért a fizikai ellenőrzés (távolság, animáció, ütközés) hiányzik: `physical_verified` mindig `false`. |
| A9 | **Játékbeli telefonszám-formátum** | A `+36 99` valós magyar körzetszám – cserélendő vagy jogilag ellenőrizendő (Biztonsági jelentés 6.). |

## B. Funkcionális hiányok / korlátok

1. **Bútorok elhelyezése** csak a NEMESIS saját nyilvántartásában (helyiség, x/y/z, forgatás) – a játékbeli objektum (`game_object_ref`) üres, amíg a játékszerver nem jelenti.
2. **Ruházat és eszközkatalógus**: nincs egyetlen igazolt GTA VI modell- vagy objektumazonosító sem (szándékosan); a magyarosítási elemek integrációs állapota „modding nem elérhető”.
3. **Telefon**: hanghívás nincs (A2); MMS / kép küldése nincs; a telefon alkalmazásai (térkép, állás, piactér, cég, Ügyfélkapu) a webes adatokat mutatják egyszerűsített listában.
4. **Közüzemi számlázás** alapból kikapcsolva; a fogyasztásmérés fut. Bekapcsolás előtt a díjak gazdasági hatását érdemes szimulálni.
5. **Bűnözői megítélés**: az adatmodell és a bizalmas betekintés kész, de változást csak modul tud okozni – a `game.crime` modul (CORE 7.0) még nincs kész.
6. **Képességek hatása**: a szint a munkahatékonyságot, egyes recepteket és ellátási tapasztalatot befolyásolja; a játékbeli (mozgási, lövési stb.) hatás a játékszerverre vár.
7. **Rehabilitáció**: csak szolgálatban lévő mentős / orvos végezheti (sérülésenként legfeljebb 3 alkalom); külön fizioterápiás intézmény nincs.
8. **Végleges halál – hagyaték**: a pénz (minden számla) az örökösök között részarány szerint oszlik meg; az ingatlanok és járművek a **legnagyobb részarányú** örököshöz kerülnek (nincs osztott öröklés); a **tárgyak** a karakter tárolóiban maradnak (nem törlődnek, kiadásuk tulajdonosi döntés); a **cégrészesedés** automatikus átruházása nincs megvalósítva. Örökös hiányában a vagyon a karakteren marad, tulajdonosi döntésre vár.
9. **Modulok** ugyanabban a folyamatban futnak (nincs folyamatszintű homokozó); futásidejű modulbetöltés nincs (SDK.md 7.).
10. **Oktatás**: a vizsgakérdések egyszerű feleletválasztósak; gyakorlati (játékbeli) vizsga a `COURSE_PRACTICE` bridge-eseményre vár.
11. A LIFE-oldalak lekérdezésenként frissülnek (oldalra lépéskor és művelet után); az életállapot valós idejű „élő” sávja nincs (a játékbeli HUD a CORE 7.0 `game.hud` modulja).
12. A `connect.bootstrap` nehéz lekérdezés (terhelés alatt p50 ~0,7 s) – optimalizálandó.

## C. Fejlesztés közben talált és javított hibák (6.0)

| Hiba | Javítás |
|---|---|
| áthelyezéssel / egyesítéssel „frissíthető” volt az étel szavatossága | az inventory egyesítéskor a régebbi gyártási idő marad |
| végleges halálnál 500-as hiba: a `vehicles` táblának nincs `public_id` oszlopa | a hagyatéklista a rendszámot használja |
| nehéz bútor nem fért a karakter zsebébe, így nem volt megvásárolható | házhozszállításos vásárlás közvetlenül az ingatlanba (`/api/life/housing/buy`) |
| a közüzemi terhelés kikapcsolt automatikus terhelésnél is tervezve volt (régi `core31` teszt jelezte) | csak mindkét kapcsolóval, és nem visszamenőleg |
| a `utility_water_price_m3` kulcs megsértette a beállításkulcs-szabályt (régi `unit` teszt jelezte) | átnevezve: `utility_water_price_kobmeter` |
| egy karakternek nem lehetett két különböző szakmai bizonyítványa (`documents_one_valid`) | `0015_doc_subject.sql` – a tárgyhivatkozás is része az egyediségnek |
| a bizonyítványok lejárata nem volt kezelve (lejárt bizonyítvánnyal sem lehetett újra beiratkozni) | LIFE-ütem lejárttá teszi; a beiratkozás figyelmen kívül hagyja a lejártat |
| a felület `ACTIVE` beiratkozási állapotot várt (valójában `ENROLLED`) → nem jelent meg a tanóra gomb | javítva (elfogadási teszt találta) |
| a `life.js` az `app.js` zárt függvényén kívülre került a buildben → az oldalak nem töltődtek be | a build a zárt függvényen belülre fűzi |
| LIFE-oldalakon oldalváltás után elavult adat maradhatott | oldalra lépéskor friss lekérdezés |
| a terheléses teszt memóriamérése (RSS) többszörösen számolta a PostgreSQL megosztott memóriáját (7,1 GB) | PSS-mérés (valós: 638 MB) |

## D. Környezeti korlátok (ebben a fejlesztői környezetben)

- Docker nem érhető el → Docker Compose, LiveKit és a `clamav` konténer nem indítható.
- A ClamAV hivatalos adatbázisa, a Firefox, a Playwright Firefox/WebKit és a GitHub-kiadások letöltése tiltott.
- 2 vCPU, a terhelésgenerátor ugyanazon a gépen fut → a mért abszolút értékek ehhez a géphez tartoznak.
