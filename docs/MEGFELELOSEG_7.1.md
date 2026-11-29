# Követelményenkénti megfelelőségi táblázat – CORE 7.0 és CORE 7.1

> Állapotok: **TESTED** = megvalósítva és automatikus (Jest e2e vagy böngészős) teszt igazolja · **IMPLEMENTED** = megvalósítva, célzott automatikus
> teszt nélkül · **PARTIAL** = részben kész (a hiányzó rész megnevezve) · **UNTESTED** = elkészült, de ebben a környezetben nem ellenőrizhető ·
> **BLOCKED_BY_GAME_ADAPTER** = a szerveroldal kész, a játékbeli rész hiteles GTA VI adapter nélkül nem működik · **NOT_IMPLEMENTED** = nincs kész.
>
> Tesztfájlok: `U` = `apps/api/test/underworld.e2e.spec.ts` (7.0, 20 teszt), `C` = `apps/api/test/core71.e2e.spec.ts` (7.1, 22 teszt),
> `B70` / `B71` = böngészős elfogadás (`scripts/acceptance-7.0`, `scripts/acceptance-7.1`), `S` = gazdasági szimuláció (`test/sim/econ.sim.ts`).
> A 7.0 eredeti specifikációjának szövege a 14. pontnál megszakadt; a 7.0 sorai területenként (nem pontszám szerint) szerepelnek.

## A. CORE 7.0 – területek

| Terület / követelmény | Állapot | Bizonyíték / megjegyzés |
|---|---|---|
| Gameplay Module SDK – crime modulok regisztrálva, kikapcsolhatók | TESTED | U1, C „15 előírt modul”, C „kikapcsolás” |
| Kliens nem dönt (siker, jutalom, zsákmány, nyom) | TESTED | U4–U6, C teljes folyamat |
| Fejtörők (kódfejtés, sorba rendezés, időzítés) szerveroldali ellenőrzéssel | TESTED | U5, B70 8 |
| Fizikai lépések (megérkezés, menekülés, átadás) | BLOCKED_BY_GAME_ADAPTER | csak Mock adapter, teszt-fiókon (U4, C Mock-teszt) |
| Crime Engine fejtörős lépései az Interakciós keretrendszeren | TESTED | `BUNOZES_LEPES` interakció |
| Crime Engine fizikai lépései az Interakciós keretrendszeren | PARTIAL | a fizikai lépés a Game Bridge `CRIME_STEP` eseményén megy, nem az Interakciós keretrendszeren (tervezett: adapter után egységesíteni) |
| Bandák: alapítás, rangok, jogok, meghívás, kizárás, vezetőváltás, feloszlatás | TESTED | U2, U19 |
| Bandák: kassza, raktár, eszközök | TESTED | U3 |
| Bandák: szövetség / fegyverszünet / rivalizálás | IMPLEMENTED | végpont és felület kész, célzott teszt nincs |
| Bandák: belső Connect-csatornák | TESTED | U2 |
| Bűnszervezetek: típus, ismertséghez kötött alapítás, hierarchia, NPC-kapcsolatok | TESTED | U2, C teljes folyamat (szervezet alapítása, meghívás) |
| Területek: befolyás, irányítás, semleges / védett, ciklusjutalom egyszer | TESTED | U12 |
| Területek: játékbeli jelenlét a területen | BLOCKED_BY_GAME_ADAPTER | |
| Heist: szerepek, csoportszint, fogyó felszerelés | TESTED | U9 |
| Rablás, betörés (saját ingatlan tilos, értesítés tettes nélkül) | TESTED | U4–U10 |
| Járműbűnözés: lopás (tulajdon ≠ birtok), körözés, visszaszerzés, biztosítás | TESTED | U11 |
| Feketepiac: zártság, ismertség, készlet, dinamikus ár, idempotencia | TESTED | U13 |
| Csempészáru (absztrakt műhely, razzia) | TESTED | U14 |
| Illegális gazdaság: tisztázatlan pénz, tisztázás, elkobzás, kimutatás | TESTED | U15, U16, C teljes folyamat |
| Illegális gazdaság: fiktív pénzügyi minijátékok | NOT_IMPLEMENTED | a 7.0 specifikációban szerepelt, nem készült el (ISMERT_HIBAK_7.1 B1) |
| Utcai versenyek: letét, díjazás, időmérés | TESTED (Mock) | U17; valódi időmérés BLOCKED_BY_GAME_ADAPTER |
| Evidence Engine: rejtett tények, helyszínelés, labor, hozzáférés, napló | TESTED | U18, C teljes folyamat (6–7. lépés) |
| Bűnözői hírnév | TESTED | U6, U20 |
| Rendőrségi riasztás (késleltetett, idempotens, tettes nélkül) | TESTED | U7, C teljes folyamat (5. lépés) |
| Tulajdonosi Alvilág-irányítás (7.0 rész) | TESTED | U19, B70 13 |
| Webes felület (Alvilág, Bűnügyi nyomok) | TESTED | B70 1–14 |
| Főkönyvi épség | TESTED | U20, B70 15, C |

## B. CORE 7.1 – 15. Prison Life

| Követelmény | Állapot | Bizonyíték / megjegyzés |
|---|---|---|
| Kapcsolat a meglévő bírósági ítéletekkel | TESTED | C „befogadás bírósági ítélet alapján”, C teljes folyamat |
| Börtönmunka, munkakörök | TESTED | C „munkakör, börtönmunka…”, B71 3–4 |
| Napi rutin | TESTED | C „napi rutin”, B71 5 (napirenden kívüli bolt elutasítva) |
| Étkezés, pihenés, edzés | TESTED | C „napi rutin” |
| Látogatás (megtartás) | IMPLEMENTED | a 4.0 kérelem/jóváhagyás tesztelt; a 7.1 megtartás-végpont célzott teszt nélkül |
| Ügyvédi kapcsolattartás (privilegizált) | TESTED | C „fegyelmi…” (jogosulatlan 403, őr 404), B71 6–7 |
| Börtönbolt | TESTED | C „rehabilitációs program… börtönbolt”, B71 5 |
| Fogvatartotti nyilvántartás | TESTED | C, B71 7 |
| Fegyelmi események | TESTED | C „fegyelmi”, B71 7–8 |
| Büntetési idő nyilvántartása (idővonal) | TESTED | C (idővonal-események), C teljes folyamat (visszakövethetőség) |
| Feltételes szabadság és visszavonása | TESTED | C „feltételes szabadság” |
| Szabadulási folyamat (tárgyak vissza) | TESTED | C, B71 13 |
| Rehabilitáció (programok) | TESTED | C „rehabilitációs program” |
| Visszailleszkedési program | TESTED | C „visszailleszkedés és mentesítés” (munkaszerződés + saját ingatlan + nincs új ítélet → teljesítve; előtte folyamatban) |
| Bűnügyi nyilvántartás kezelése (mentesítés) | TESTED | C „visszailleszkedés és mentesítés” (felezett várakozás előtt `NOT_ELIGIBLE`, utána mentesítve) |
| Szerveroldali idő, kijelentkezés / újracsatlakozás / kliensóra nem manipulálja | TESTED | C „időszámítás szerveroldalon”, C „szerverújraindítás” |
| Tulajdonos szabályozza a munka és jó magaviselet hatását | TESTED | beállítások (C), katalógus-szerkesztés (B71 11) |
| Kapcsolat: szükségletek, egészség, képességek, pénzügyek, inventory | TESTED | C (vitals, skill-XP, főkönyv, inventory) – az egészségre a fáradtság/stressz révén; sérülés-kezelés nincs külön |
| Fizikai fogvatartás, mozgáskorlátozás | BLOCKED_BY_GAME_ADAPTER | |
| A modul kikapcsolása nem tart bent senkit | TESTED | C „a modul kikapcsolása…” |

## C. CORE 7.1 – 16. Gazdasági és RP-egyensúly

| Követelmény | Állapot | Bizonyíték / megjegyzés |
|---|---|---|
| A bűnözés ne legyen automatikusan a legjövedelmezőbb | PARTIAL | S: megfelelő bűnüldözésnél teljesül (legális 1 463 > bűnözés 1 026 NFt/óra); **gyenge bűnüldözésnél az alapbeállításokkal nem** (~6,8×); a szabályozók tesztelten működnek, a végleges értékek tulajdonosi döntést igényelnek |
| Konfigurálható jutalmak | TESTED | C „Owner Control Center”, B70 13 |
| Napi / heti limitek (globális és karakterenkénti) | TESTED | C „nincs korlátlan NFt” (párhuzamos), S |
| Kockázat–jutalom arány | TESTED | C rendőri szorzó, ismétlési csökkenés |
| Rendőri létszámhoz igazított események | TESTED | C „rendőri létszám szerinti szorzó” |
| Kezdővédelem | TESTED | C „kezdővédelem” |
| Ismételt visszaélés elleni védelem | TESTED | C ismétlési csökkenés + hosszabb várakozás, SAME_USER, OWN_ALT; visszaélés-jelentés |
| Helyszínenkénti újrapróbálási idő | TESTED | U (helyszíni várakozás), C helyszín-tiltás |
| Legális–illegális összehasonlítás | TESTED | C, S, B71 12 |
| Auditált pénz- és tárgykibocsátás | TESTED | C (`unbackedMoneyEmissions` = 0), S |
| Inflációs hatáselemzés | PARTIAL | pénzmennyiség és feketepiaci árindex mérve; a bolti árindex a modellben fogyasztás hiányában nem mozdul (GAZDASAGI_SZIMULACIO 5.) |
| Gazdasági szimulációs jelentés, ≥30 virtuális nap, külön DB, több életút | TESTED | S, [`GAZDASAGI_SZIMULACIO_7.1.md`](GAZDASAGI_SZIMULACIO_7.1.md) |
| Nincs korlátlan NFt; minden jutalom dokumentált főkönyvi forrással | TESTED | C, S; 7.0-s hiba (felvásárlás / területi jutalom keret nélkül) javítva |

## D. CORE 7.1 – 17. Owner Control Center

| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| Bűnözési modulok (ki/be) | TESTED | C, B71 10 |
| Szervezetek, bandák (betekintés, felfüggesztés) | TESTED | U19 |
| Területek | TESTED | U12, 7.0 felület |
| Küldetéstípusok (új: másolással; szerkesztés) | TESTED | C „Owner Control Center” |
| Jutalmak, nehézségek | TESTED | C, B70 13 |
| Helyszínek | TESTED | C, B71 9 |
| Feketepiaci katalógus | TESTED | 7.0 (B70), U |
| Bűnözési statisztika | TESTED | C, B71 9 |
| Pénzügyi visszaélések | TESTED | C „visszaélés-jelentés” |
| Börtönbeállítások | TESTED | B71 11, C |
| Gazdasági limitek | TESTED | C |
| Bűnözési események állapota, hibás / megszakadt küldetések kezelése | TESTED | C „beragadt futás lezárása visszatérítéssel” |
| Érzékeny módosítás indoklással, naplózva | TESTED | C (400 indoklás nélkül; audit_log), B71 10–11 |
| OOC betekintés nem ad IC infót rendőr karakternek | TESTED | C „OOC/IC” |

## E. CORE 7.1 – 18. Modularchitektúra

| Követelmény | Állapot | Bizonyíték / megjegyzés |
|---|---|---|
| 15 előírt modul azonosítóval, verzióval, függőségekkel | TESTED | C „a 15 előírt modul” |
| Konfiguráció, eseményinterfész, jogosultságok, tesztek a manifestben | TESTED | C |
| Magyar fejlesztői dokumentáció modulonként | TESTED | C ellenőrzi a fájlok létezését; [`modulok/`](modulok/) |
| Game adapter interfész | BLOCKED_BY_GAME_ADAPTER | interfész (Game Bridge-események) kész, minden fizikai modul `MOCK_ONLY` |
| Moduláris monolit, közös SDK / főkönyv / inventory | IMPLEMENTED | architektúra; nincs mikroszolgáltatás |
| Kikapcsolás: nincs adatvesztés, pénzügyi eltérés, jogosultsági hiba | TESTED | C „kikapcsolás” (9 modul), C Prison Life kikapcsolás, B71 10 |
| Fizikai modul nincs működő GTA VI scriptként jelölve | TESTED | C (`gameAdapter.status ≠ VERIFIED`) |

## F. CORE 7.1 – 19. Tesztelés

| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| Mind a 188 meglévő teszt | TESTED | 210/210 (188 + 22) – [`TESZTJELENTES_7.1.md`](TESZTJELENTES_7.1.md) |
| Általános regressziós teszt (nem függ későbbi modultól) | TESTED | C „általános regressziós szabály” (szintetikus `test.planned71`) |
| Szervezeti jogosultságok, bizalmasság | TESTED | U2, C teljes folyamat 15. |
| Küldetésállapotok, dupla jutalom, pénz- és tárgyduplikáció | TESTED | U5–U6, C |
| Jogosulatlan indítás, manipulált kliensesemény | TESTED | U4, C időszámítás |
| Esemény szerverújraindítás közben | TESTED | C „szerverújraindítás” |
| Rendőrségi értesítés, bizonyíték, elkobzás | TESTED | U7, U16, U18, C |
| Területállapotok | TESTED | U12 |
| Börtön | TESTED | C (9 teszt) |
| Gazdasági egyensúly | TESTED | C (4 teszt), S |
| Modulok közötti konzisztencia, párhuzamos jutalom | TESTED | C globális keret párhuzamosan; teljes folyamat |
| Megszakadt tranzakció | TESTED | C „megszakadt tranzakció” |
| Modul kikapcsolása | TESTED | C |
| Fogvatartási idő manipulálása | TESTED | C „időszámítás” |
| Mock adapter nem fér éles fiókhoz | TESTED | C (7 eseménytípus) |
| ≥10 perces, 300 felhasználós vegyes terhelés | PARTIAL | lefutott: 0 hiba, főkönyv ép, 0 elveszett / duplikált tranzakció; a késleltetési célok ezen a gépen nem teljesültek (A/B: nem a 7.1 kódja okozza) – [`TELJESITMENY_7.1.md`](TELJESITMENY_7.1.md) |

## G. CORE 7.1 – 20. Teljes RP-folyamat (egy automatikus teszt: C „Teljes RP-folyamat”)

| Lépés | Állapot |
|---|---|
| 1. két karakter szervezetet alapít | TESTED |
| 2. szervezeti küldetés indul | TESTED |
| 3. szerveroldali esemény (fizikai lépés Mock adapterrel) | TESTED (Mock) |
| 4. egyszeri jutalom | TESTED |
| 5. rendőrségi esemény | TESTED |
| 6. bizonyítékobjektum | TESTED |
| 7. jogosult rendőr rögzíti az ügyet | TESTED |
| 8. az ügy a bíróságra kerül | TESTED |
| 9. bírság / elkobzás | TESTED (mindkettő) |
| 10. ítélet alapján börtön | TESTED |
| 11. börtönmunka | TESTED |
| 12. szabadulás a szabályok szerint | TESTED |
| 13. főkönyv és inventory konzisztens | TESTED |
| 14. adatok újraindítás után megmaradnak | TESTED |
| 15. jogosulatlan felhasználó nem fér a bizalmas infóhoz | TESTED |
| Visszakövethetőség (eseménynaplók) | TESTED |

## H. CORE 7.1 – 21. Leszállítás és élesítési feltételek

| Elem | Állapot |
|---|---|
| ZIP, megfelelőségi táblázat, műszaki és modul-dokumentáció, migrációs útmutató, teszt-, teljesítmény-, szimulációs, biztonsági jelentés, ismert hibák, GTA VI-függő lista | IMPLEMENTED |
| Docker helyi teszt | UNTESTED |
| LiveKit (hang/videó) | UNTESTED |
| Valódi ClamAV-adatbázis | UNTESTED |
| Valódi push-szolgáltatók | UNTESTED |
| Böngészőkompatibilitás (Firefox, Edge, valódi Safari, mobilkészülékek) | UNTESTED (Chrome és WebKitGTK tesztelve) |
| Külső biztonsági audit | UNTESTED |
| Terhelés a célgépen | UNTESTED |
