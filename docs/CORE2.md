# CORE ENGINE 2.0 – tulajdonrendszer

Minden alábbi funkció valódi adatbázissal (PostgreSQL, `0004_property.sql`), valódi API-val és automatikus tesztekkel készült. A pénzmozgás kivétel nélkül a meglévő kettős könyvelésű főkönyvön megy át.

## Járműrendszer (`/api/vehicles`)
- Központi katalógus (11 típus, saját kitalált márkák) – az árat mindig a szerver adja, a kliens nem küldhet árat (`price` mező → 400; eltérő `expectedPrice` → 409).
- Vásárlás autókereskedésből: egyedi **magyar rendszám** (új formátum, `AB CD-123`), 17 karakteres **alvázszám**, **forgalmi engedély** száma; a rendszám, alvázszám, típus adatbázis-triggerrel megváltoztathatatlan.
- Tulajdonjog, **tulajdonosi előzmények** (csak bővíthető tábla), átírás (ajándékozás), adásvétel a piactéren.
- Garázsba állítás saját vagy bérelt ingatlanba, kapacitás-ellenőrzéssel.
- Kötelező biztosítás napidíjjal (beállítható), állapot, futásteljesítmény, **piaci érték** (katalógusár × állapot × futás szerinti értékvesztés).

## Ingatlanrendszer (`/api/properties`)
- Ingatlan = térképi helyszín + ingatlanadatok (egyedi `ING-…` azonosító, cím, kerület, koordináta, szobák, m², garázs, tároló, rezsi).
- Vásárlás az államtól (párhuzamos vásárlásnál pontosan egy vevő nyer), eladás és **bérbeadás** a piactéren.
- **Bérleti szerződés** (`BER-…`): első díj + kaució a szerződéskötéskor, időszakos díjfizetés, felmondás, kaució-visszatérítés (vagy indokolt visszatartás).
- **Rezsi** 30 napra előre, **ingatlanadó** és **gépjárműadó** havi beszedése (idempotens, hátraléklista).
- Térképi megjelenítés: saját / bérelt / magántulajdon / állami-eladó. Más játékos ingatlanjánál a tulajdonos neve nem látszik.

## Inventory (`/api/inventory`)
- Központi tárgykatalógus (22 tárgy), egyedi tárgypéldányok sorozatszámmal (`TRG-…`), halmozható készletek darabszámmal, súly, állapot.
- Tárolók: karakter (30 kg), lakás (tárolókapacitás), jármű (csomagtartó). Kapacitás-ellenőrzés zárolással.
- Bolti vásárlás (készpénz / bankkártya), áthelyezés saját tárolók között, átadás más állampolgárnak, tárgymozgás-előzmények (csak bővíthető).
- Duplikáció ellen: sorzárolás, nemnegatív darabszám, idempotencia-kulcs; meghirdetett mennyiség nem mozdítható.

## NEMESIS Marketplace (`/api/market`)
- Autó-, ingatlan-, tárgy- és bérleti hirdetések, keresés, szűrés, rendezés, ajánlattétel (elfogadás / elutasítás / visszavonás), saját hirdetések, előzmények.
- **Vásárláskor a pénzmozgás és a tulajdonátruházás egyetlen tranzakcióban** történik: hirdetés zárolása → tulajdonjog ellenőrzése → főkönyvi tétel (vevő → eladó, piactéri díj → NAV) → tulajdonátírás → hirdetés lezárása. Bármely hiba → teljes visszagörgetés.
- Egy vagyontárgynak egyszerre csak egy aktív hirdetése lehet (adatbázis-index); bérelt ingatlan nem adható el; hirdetett jármű nem írható át.
- Kereskedelmi szabályok (beállíthatók): aktív hirdetések száma, árplafon a katalógusérték többszöröseként, alsó árküszöb.

## Térkép és térképszerkesztő
- A térkép helyszínei az adatbázisból jönnek (`/api/map/locations`), nem statikus HTML-ből.
- Owner Control Center → **Térképszerkesztő**: programozás nélkül, kattintással hozható létre ingatlan, lakás, garázs, üzlet, bank, ATM, rendőrkapitányság, kórház, benzinkút, autókereskedés, raktár, gyár, munkahely, közigazgatási terület. A kattintás kitölti a kerületet és az utcát; területhatár rajzolható; ár, állapot, láthatóság, jogosultság, ingatlanadatok állíthatók; minden változás indoklással az előzményekbe kerül.
- Fejlesztői környezetben 114 kezdő helyszín jön létre (23 kerület, állami lakások/házak/garázsok, intézmények). Élesben a tulajdonos hozza létre a helyszíneket.

## Owner Control Center (Adminisztráció menü)
- **Irányítóközpont:** felhasználók, elfogadott whitelist, aktív karakterek, online felhasználók, kibocsátott és forgalomban lévő NFt, teljes banki és készpénzállomány, államkassza, adóbevétel, növekedés, infláció-közelítés (pénzkínálat 30 nap), munkanélküliség, ingatlanok, járművek, tranzakciók, szerverterhelés, adatbázis-állapot, biztonsági események – mind élő lekérdezés.
- **Gazdasági szabályozás:** induló támogatás, kibocsátási limitek, adókulcsok, alapkamat, megtakarítási kamat, minimálbér, munkakörök órabére, szociális támogatás, ingatlan-/gépjármű-/társasági adó, tranzakciós és piactéri díj, kereskedelmi szabályok. Csak a tulajdonos módosíthat, csak indoklással; minden változás időbélyeggel a megváltoztathatatlan előzménynaplóba kerül. A kibocsátási limit és a díjak azonnal érvényesek.
- **Játékos adatlap:** fiók, karakterek, vagyonkimutatás (pénz + jármű + ingatlan + tárgy), tranzakciók, tulajdonosi előzmények, figyelmeztetések, kitiltások, biztonsági események, whitelist-visszavonás. A megtekintés jogosultsághoz kötött és naplózott.
- **Gyanús tranzakciók:** küszöb feletti mozgások (új karakter jelölése), sűrű utalások, katalógusár alatti járműeladások.
- Adminisztrátor játékosegyenleget közvetlenül nem írhat át – korrekció csak főkönyvi juttatással / terheléssel.

## Elfogadási kritériumok (16. pont)

| # | Kritérium | Bizonyíték |
|---|---|---|
| 1 | Két játékos regisztrál, karaktert hoz létre | `property.e2e.spec.ts` (beforeAll), böngészőteszt |
| 2 | NFt-ért autóvásárlás | teszt: „autóvásárlás NFt-ért…”, böngészőteszt |
| 3 | Megjelenik a Járműveim oldalon | ugyanott + képernyőkép |
| 4 | Ingatlanvásárlás | „két játékos egyszerre veszi ugyanazt az ingatlant…”, böngészőben a térképről |
| 5 | Megjelenik a profilban és a térképen | ugyanott (`ownership: MINE`) |
| 6 | Tárgy birtoklása és átadása | „bolti vásárlás, átadás…” |
| 7–9 | Autó meghirdetése, megvásárlása, pénz és tulajdonjog helyes változása | „A meghirdeti az autóját, B megvásárolja…” (díjjal, NAV-számlával ellenőrizve) |
| 10 | Ugyanazt a járművet egyszerre két játékos nem veheti meg | „ugyanazt a járművet nem vásárolhatja meg egyszerre két játékos” |
| 11 | Adatok szerverújraindítás után megmaradnak | „az adatok szerverújraindítás után is megmaradnak…” |
| 12 | Minden pénzügyi tranzakció ellenőrizhető | főkönyv-ellenőrzés (hash-lánc + egyenlegek) a tesztek végén: HIBÁTLAN |
| 13 | Korábbi funkciók változatlanul működnek | a régi 14 teszt sikeres |
| 14 | Minden új funkcióhoz automatikus teszt | 23 integrációs + 2 biztonsági + 5 egységteszt + böngészős E2E szkriptek |

Összesen **44 automatikus teszt, mind sikeres** (`npm test`).
