# Tesztjelentés – CORE ENGINE 8.0-dev

> Dátum: 2026-11-29 · Ág: `core-8.0-dev` · Gép: 2 vCPU-s fejlesztői környezet. A rendszer **nem éles üzemre kész**.

## 1. Automatikus tesztek (Jest, valódi PostgreSQL + Redis, HTTP-n át)

`cd apps/api && npx jest --runInBand --forceExit` → **15 csomag, 249 teszt, mind sikeres.**

| Csomag | Tesztek | Megjegyzés |
|---|---:|---|
| korábbi 13 csomag (core, economy, security, property, core31, gov, core41, connect, core51, life, underworld, core71, unit) | 210 | mind sikeres; 3 indokolt adaptáció (CORE72_JAVITASI_JELENTES 6. pont) |
| `core72.e2e.spec.ts` | 11 | minijátékok, fizikai lépés az Interaction Engine-ben, börtönlátogatás (MISSED, felfüggesztés), párhuzamos jutalom- és pénzduplikáció, automatikus karakterkeret |
| `core80.e2e.spec.ts` | 28 | lásd 2. pont |

`npx tsc --noEmit` hibátlan. A migrációk friss adatbázison (0001–0028) és a meglévő fejlesztői adatbázison is lefutnak.

## 2. CORE 8.0 tesztek (`core80.e2e.spec.ts`)

| Csoport | Tesztek tartalma |
|---|---|
| **Szolgálat, jogosultság, OOC/IC** | Szolgálaton kívül MDT és adatbázis zárva, az egységjog szunnyad. Az OWNER (OOC) IC-hozzáférést nem kap. Képzés és vizsga (válasz nélküli kérdéssor, bukás, sikeres újrapróba), egységbe sorolás képzéshez kötve. Előléptetés: feltételek, négy szem elve, önértékelés tiltva. Fegyelmi felfüggesztés: azonnali szolgálatvég, tiltás, megsemmisítés csak más által. Felszerelés: jog, képzés, jármű egy rendőrnél, nem szolgálati jármű tiltva. |
| **Járőr, diszpécser, rádió** | Egység, hívójel, kivett jármű, csatlakozás, státusz. Erősítés: kettős kérés kivédve, 3 párhuzamos vállalásból 1. Riasztási szabály: kikapcsolva nincs hívás, „csak helyszín” részletesség, személyazonosság nélkül. Rádió: csak szolgálatban, egységcsatorna csak az egységnek. `UNIT_POSITION` Mock (teszt-fiókon elfogadva, élesen elutasítva). Szolgálati jelentés szerver által számolt statisztikával. |
| **Közlekedés** | Igazoltatás jogalappal; 5 ellenőrzéstípus naplózva. **5 párhuzamos bírság ugyanazzal a kulccsal → 1 bírság, 1 pontbejegyzés.** Traffipax: tűrés alatt nincs szabálysértés, éles járműre elutasítva, **3 párhuzamos feldolgozásból 1 bírság** a képlet szerint. ANPR: a be nem jelentett lopás nem találat, a bejelentett igen (riasztás személy nélkül). Baleset. Lefoglalás: dupla lefoglalás tiltva. Kiadás csak tulajdonosnak, biztosítással, **3 párhuzamos kiadásból 1 díj**. Büntetőpont-határ: a határ elérésekor a jogosítvány automatikusan visszavonódik, és az ellenőrzés ezt mutatja. |
| **Intézkedés (állapotgép)** | Jogalap nélkül, nem létező tényállással, önmaga, saját alt és kolléga ellen tiltva. **5 párhuzamos megnyitásból 1.** Tiltott átmenet, bilincs csak kivett eszközzel (fizikai rész függő). Motozás nem mozgat tárgyat. **5 párhuzamos lefoglalásból 1, az összmennyiség változatlan**, a tárgy a bizonyítéktárban. Előállítás: 4.0 letartóztatás és 2 fiktív minta. Őrizet maximummal. Ügyvéd kérése után kihallgatás csak jelenléttel. A napló nem módosítható. Lejárt őrizet automatikus szabadon engedéssel és IA-üggyel. OOC vészkioldás: indoklás, jogosultság, audit, IA-ügy. |
| **Nyomozás, bizonyíték, metagaming** | Ujjlenyomat-nyom: fiktív azonosító. Egyezés csak a szabályos előállítás után, laborjoghoz kötve. A személy-adatlapon nincs bandaadat. Bizonyíték: törlés tiltva, UPDATE a hash-láncban, az audit nem módosítható, a 7.1 nyom sem törölhető, a hamis láncszemet a verify kimutatja. Nyomozó kijelölése, idővonal, lezárás indoklással. |
| **Kamerák, különleges egység, IA** | Kamera telepítése indoklással; `CAMERA_EVENT` Mock; név a metaadatban sincs; kamerajog nélkül tiltva; megőrzés (a bizonyítékhoz rendelt megmarad); hozzáférési napló; testkamera csak eszközzel. Különleges művelet: csak egységtag, fázis vissza nem léptethető, jelentés kötelező. IA: panasz, átvétel, tevékenység, megállapítás; saját ügy tiltva. |
| **Owner** | Áttekintés; órabér, jog, egység, létszám, készlet, riasztás módosítása indoklással és auditban; érvénytelen értékek elutasítva. |
| **Mock elkülönítés** | 3 új bridge-esemény éles fiókra vagy járműre: `MOCK_LIVE_ACCOUNT`, adatváltozás nélkül. |
| **Teljes RP-folyamat (20 lépés)** | Lásd 3. pont. |

## 3. A teljes, összefüggő RP-eseménysor (11. pont)

Egyetlen teszt, valódi végpontokon:

1. szolgálatba lépés (4 rendőr);
2. járőregység szolgálati járművel és bilinccsel;
3. bűnözési esemény (boltrablás, jó minőségű ujjlenyomat-nyommal);
4. diszpécser-riasztás személyazonosság nélkül, megjelenik az élő táblán;
5. egység kirendelése (4.0 diszpécser);
6. rendőri intézkedés (elfogatóparancs alapján);
7. bizonyíték (helyszínelés, 4.0 eset);
8. nyomozás (nyomozó kijelölése);
9. azonosítás bizonyítékból – az előállítás előtt nincs egyezés, utána van;
10. elfogás és bilincs;
11. motozás és lefoglalás;
12. kihallgatás;
13. átadás a bíróságnak;
14. ítélet;
15. bírság és börtön;
16. börtönmunka és szabadulás;
17. ellenőrzés: a megőrzött tárgyak hiánytalanul vissza, a lefoglalt tárgy a bizonyítéktárban, a főkönyv ép és nullösszegű;
18. **alkalmazás-újraindítás után minden adat változatlan;**
19. jogosulatlan karakter 403-at kap az intézkedésre, az ügyre, a táblára és a vezérlőpultra;
20. szolgálat vége: a rendőr `NOT_ON_DUTY` választ kap, a felszerelés visszakerül, az egység feloszlik, a rádiócsatorna eltűnik.

**Eredmény: sikeres.**

## 4. Böngészős elfogadás (`scripts/acceptance-8.0`, Chromium) – 17/17

| # | Lépés | Eredmény |
|---|---|---|
| 1 | MDT 2.0: 17 menüpont, szolgálaton kívül zárva | PASS |
| 2 | Szolgálatba lépés, vezérlőpult | PASS |
| 3 | Szolgálati jármű és bilincs kivétele | PASS |
| 4 | Járőregység, aktív egységek tábla | PASS |
| 5 | Riasztások | PASS |
| 6 | Intézkedés megnyitása, kezelőablak naplóval, elfogás | PASS |
| 7 | Bilincselés: adapterre vár | PASS |
| 8 | Személykeresés alvilági adat nélkül | PASS |
| 9 | Járműkeresés: körözés, ANPR, traffipax, telep | PASS |
| 10 | Virtuális vizsga | PASS (a teszt az alapértelmezett válaszokat küldi be, ezért az eredmény „FAILED” – a lépés azt igazolja, hogy a kérdéssor és az értékelés szerveroldali) |
| 11–12 | Owner rendőrség: áttekintés és órabér módosítása indoklással, auditban | PASS |
| 13 | OOC admin IC-hozzáférés: 403 | PASS |
| 14 | Szolgálat vége: eszközök vissza, adatbázis zárva | PASS |
| 15 | Mobil (390 px), nincs túlcsordulás | PASS |
| 16 | Főkönyv ép | PASS |
| 17 | Nincs JS-hiba | PASS |

Nyers eredmény: `meresek/acceptance-8.0.json`.

## 5. Böngészőkompatibilitás

WebKitGTK (a Safari motorja, nem maga a Safari): **21/21**, benne az MDT 2.0 rendőr felhasználóval (17 menüpont). Nyers eredmény: `meresek/webkit-8.0.json`.

Firefox, Edge, valódi Safari és valódi mobilkészülék nem tesztelt.

## 6. Terhelés (10 perc, 300 felhasználó)

Lásd [`TELJESITMENY_8.0.md`](TELJESITMENY_8.0.md).
- **Sértetlenség:** 0 hiba, 0 elveszett tranzakció, 0 pénz- vagy tárgyduplikáció, 0 dupla bírság, 0 többszörös nyitott intézkedés, ép főkönyv.
- **Késleltetés: a célok nem teljesültek.**
  - 7.1-es profil: nem pénzügyi p95 468 ms, pénzügyi p95 1 154 ms.
  - Rendőrségi profil: 588 ms, illetve 1 052 ms.

## 7. Amit ez a jelentés nem igazol

- **GTA VI:** hiteles játékadapter nélkül egyetlen fizikai lépés sem működik; csak Mock adapterrel, teszt-fiókon tesztelt.
- **Infrastruktúra:** a LiveKit hangrádió, a Docker-telepítés, a ClamAV hivatalos adatbázisa, a valódi push-szolgáltatók és a célgépes terhelés nem tesztelt.
- **Külső audit:** nem készült.
- **Modulkikapcsolás:** a rendőrségi modulok egyenkénti kikapcsolását külön teszt nem ellenőrzi.
