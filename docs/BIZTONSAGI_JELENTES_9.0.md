# Biztonsági jelentés – CORE 9.0 WORKFORCE (fejlesztői állapot)

> Belső, automatizált tesztekre épülő önértékelés. **Nem helyettesíti a külső biztonsági auditot** (nyitott élesítési feltétel).

## 1. Fenyegetések és védelmek

| # | Fenyegetés | Védelem | Teszt |
|---|---|---|---|
| 1 | **Dupla bér** (ugyanaz a feladat vagy műszak kétszer a bérjegyzéken) | `payslip_id` a feladaton, prémiumon és szabadságon; a bérfizetés idempotens kulccsal; a kifizetett tétel nem kerül újra a kiegészítők közé | core90: taxi dupla bérfizetés |
| 2 | **Hamis teljesítés** (webes kliens lépteti a fizikai állapotot) | adapter-only állapotok (`ADAPTER_REQUIRED`); minimális szerveridő (`TOO_EARLY`); szerveroldali igazolás (készlet, főkönyv); ügyfél-igazolás (`NOT_CUSTOMER`); négy szem (`SUPERVISOR_REQUIRED`, `SELF_APPROVE`) | core90 / core90b: taxi, futár, építés, szerviz, bank, közút, tűzoltó |
| 3 | **AFK-farmolás** | `PENDING_PRESENCE` → csak `WORK_PRESENCE` teszi aktívvá; jelenlét nélkül `VOID` (0 perc); percvödrös aktivitás (egy perc egyszer, az eltelt időnél nem több); aktivitás nélkül automatikus zárás | core90: 3 teszt |
| 4 | **Dupla rakomány / ismételt adapteresemény** | állapotgép-sorrend és optimista zár; az ismételt vagy késve érkező esemény `replayed`, második lépés és kifizetés nélkül; bridge-eseményazonosító idempotencia | core90: taxi, aratás, fuvar |
| 5 | **Dupla termelési jutalom** | a lelőhely feltételes csökkentése (`available >= qty`); a feladat lezárása után nincs újabb tárolás (`TASK_CLOSED`); betakarítás ciklusonként egyszer (`ALREADY_HARVESTED`, `NO_CROP`) | core90: bányászat, föld |
| 6 | **Inventory-manipuláció** | valódi tárgymozgatás (csomag a PARCEL tárolóban, étel a cég készletéből, alkatrész a műhely készletéből); megszakításkor a lefoglalt anyag pontosan egyszer jár vissza; nincs kliensoldali mennyiség | core90: futár, főzés, újrahasznosítás |
| 7 | **Jogosulatlan cégpénz-mozgatás** | minden cégpénzügyi művelet Business 2.0 szerepkört vagy tulajdonosi vezetői jogot kér (`NOT_MANAGER`); a szerepkör kiosztása csak CEO-val, naplózva; csődben új kötelezettség tilos | core90 / core90b |
| 8 | **Önkiszolgálás, jutalékcsalás** | `SELF_DEAL`: saját vagy a saját felhasználói fiók más karakterének megrendelése, vásárlása, kiszolgálása, ajánlata tiltott; munkatárs nem kaphat ajánlatot; a saját munkahelyén nem vendég | core90 / core90b, böngészős elfogadás 9. lépés |
| 9 | **Pénzteremtés NPC-keresletből** | csak kincstári átvezetés és adó-újrahasznosítás; letét; kifizetés csak igazolt teljesítéskor; plafon; lejárat → vissza; az összes pénzmennyiség változatlan | core90: `total()` állandó; szimuláció: fedezetlen kibocsátás 0 |
| 10 | **Mock adapter éles fiókon** | `BridgeService.target`: MOCK kliens csak `is_test` karakterre (`MOCK_LIVE_ACCOUNT`); csak-teszt keresleti profilok éles környezetben nem generálódnak és nem vállalhatók (`TEST_ONLY`); gyakorló riasztás éles környezetben tiltva | core90, core90b |
| 11 | **Vagyonőr rendőrségi jogai** | a vagyonőr szerződése nem ad intézményi tagságot; rendőrségi végpont 403/404; csak állampolgári 112-bejelentés | core90 |
| 12 | **Adatvédelem szakmánként** | a feladat részleteit csak a végző, a megrendelő és a munkáltató munkatársa látja; a könyvelői beszámolót csak a hozzárendelt könyvelő és a megbízó; a riporter csak a saját cikkeit látja a szerkesztőségben | core90b: könyvelő |
| 13 | **Megszakadt munkafolyamat** | lemondás vagy hiba esetén a horgok visszaadják a lefoglalt anyagot, vetőmagot, kitermelt mennyiséget, letétet; a szerződés megszűnése lezárja a műszakot, megszakítja a feladatokat, visszaveszi az eszközöket | core90 / core90b |
| 14 | **Újracsatlakozás, szerverújraindítás** | minden állapot az adatbázisban (műszak, feladat, letét); az idő szerveroldali; az újraindítás után az elfogadási folyamat ellenőrzi az adatokat | core90: 14. lépés |
| 15 | **Modul kikapcsolása** | `wf.core` + szakmamodul kapu minden végponton; függőség-ellenőrzés (`HAS_DEPENDENTS`); adat megmarad | core90, core90b |
| 16 | **Ármanipuláció** | ársávok (étlap, alkatrész, jármű); a taxi viteldíját az adapter által mért távolság és idő határozza meg, plafonnal | core90, core90b |
| 17 | **Párhuzamos kérések** | sorzárak (`FOR UPDATE`) az állapotgépen, megrendelésen, lelőhelyen, letéten; idempotencia-kulcsok a főkönyvön | terheléses teszt: 0 duplikáció |

## 2. Tulajdonosi műveletek

- A szakma, a munkakör-alapbér, a lelőhely és a keresleti profil módosítása indoklást kér, és az auditnaplóba kerül (`wf.owner.*`, `wf.demand.*`).
- A felszámolás csak tulajdonosi joggal (`economy.manage`) indítható.

## 3. Ismert biztonsági korlátok

- A hiteles játékadapter hiányában **minden fizikai igazolás csak Mock**. Élesben a fizikai lépésekhez kötött munkák nem teljesíthetők, amíg nincs aláírt, hiteles játékszerver-kliens (lásd `GTA6_FUGGOSEGEK_9.0.md`).
- A szerver nem tudja kiszűrni a rosszhiszemű, de hiteles adaptert (pl. kompromittált játékszerver). A bridge-kliens kulcsainak védelme üzemeltetési feladat.
- Külső audit, behatolásteszt és élő ClamAV / LiveKit / push környezet nincs.
