# CORE ENGINE 3.0 – tesztjelentés

Dátum: 2026. 11. 25. · Környezet: fejlesztői gép (2 CPU-mag, 8 GB RAM), PostgreSQL 16, Redis 7, Node 22. Minden alábbi eredmény **ténylegesen lefuttatott** mérés; ahol valami nem futott le, az külön jelölve van.

## 1. Infrastruktúra-ellenőrzés (1. pont)

| Ellenőrzés | Eredmény |
|---|---|
| Teljes adatbázismentés a fejlesztés előtt | `backups/dev/pre_core3_20261125_182156.dump` + `.sha256`; `pg_restore --list` 328 bejegyzést olvas ki |
| Meglévő 44 teszt a 3.0 előtt | 44/44 sikeres |
| Migrációk | 0001–0004 ellenőrzőösszeggel; az új 0005 előbb egy üres próba-adatbázison (`mig_t`), majd a fejlesztői adatbázison is hibátlanul lefutott; 0006 szintén |
| Docker smoke teszt (`scripts/docker-smoke.sh`) | **NEM FUTOTT LE** – a dockerd elindul, de a konténerképek (postgres, redis, caddy) letöltését a fejlesztői gép hálózati proxyja 403-mal tiltja (`registry-1.docker.io`, és a mirror.gcr.io / public.ecr.aws / ghcr.io tükrök is). Ez a sandbox korlátja, nem kódhiba; a saját gépeden kell lefuttatni. |
| Éles konfiguráció biztonsága | új `assertProductionConfig()`: éles módban a szerver nem indul gyenge JWT-titokkal, példa DB-jelszóval, kikapcsolt secure cookie / rate limit / admin 2FA mellett, valódi SMTP nélkül, localhost originnel vagy bekapcsolt mock adapterrel |
| Főpult mini-térkép | a demó jelölők helyett a valódi helyszín-adatbázis (böngészőben ellenőrizve: 0 demó jelölő, valódi pinek) |
| Demóadat eltávolítása a kész funkciókból | élő módban: nincs demó-levelezés, nincsenek demó-értesítések, a Vállalkozásaim / Ügyintézés valódi adatból; a még nem kész Közösség / Támogatás / hatósági ügyintézés „DEMÓ – következő fázis” jelölést kap |

## 2. Automatikus tesztek (jest, valódi PostgreSQL + Redis)

**62 / 62 sikeres** (`cd apps/api && npm test`): a korábbi 44 (core 14, tulajdonrendszer 23, biztonság 2, unit 5) és 18 új (`test/economy.e2e.spec.ts`).

Futtatások: a teljes csomag 5 alkalommal futott le a 3.0 munka során – 4 alkalommal 62/62, **egy alkalommal 61/62** (a `core.e2e.spec.ts` egyik tesztje bukott, közvetlenül a terheléses teszt után). Utána a teljes csomag 3-szor egymás után 62/62, a `core.e2e.spec.ts` külön 6-szor 14/14 lett. A bukott teszt nevét a kimenetből nem mentettem el, így ez **nyitott, nem azonosított, időszakos hiba** (lásd ISMERT_HIBAK_3.0.md).

### Az új 18 teszt

Elfogadási folyamat (15. pont), egymásra épülve:

1. vállalkozás alapítása → céges számla; alaptőke + alapítási díj pontos levonása; azonos kulccsal nem alapít újra; minimális alaptőke
2. telephelyek (foglalt helyszín 409), engedélyek
3. alkalmazott felvétele: hirdetés → jelentkezés → szerződés; minimálbér alatti hirdetés tiltva; idegen nem bírálhat el
4. nyersanyag-beszerzés: nettó a kincstárba, áfa a NAV-hoz, készlet a telephelyre
5. gyártás: input ténylegesen levonva; nyersanyaghiánynál nincs pénzmozgás és nincs megbízás; nem esedékes esemény nem fut; esedékes egyszer fut; ismételt futtatás (újraindítás szimulálása) nem gyárt újra
6. fuvarmegbízás → elvállalás → felrakodás → **lerakodás a Mock Game Adapteren (HMAC-aláírt bridge-esemény)**; ismételt esemény idempotens; LIVE kliens nem hozható létre
7. átvétel: készlet a boltba, áruérték + áfa, fuvardíj a fuvarozónak; ismételt átvétel nem duplikál; teljes eseménytörténet
8. bolti vásárlás (atomi): tárgy az inventoryba, nettó a cégnek, áfa az államnak, nyugta; kliens-ár mező elutasítva; saját boltban nem vásárolhat
9. bér: éles fiók nem használhatja a mock adaptert; jogosulatlan bérfizetés 403; a bér a munkáltató számlájáról; SZJA + járulékok a NAV-hoz; ismételt kulcs nem fizet újra
10. állami beszerzés (Kincstár → cég), vállalkozási adó a nyereség után, időszakonként egyszer
11. minden pénz visszakövethető: főkönyvi egyenlegek összege 0, hash-lánc ellenőrzés, nincs kiegyensúlyozatlan tétel; minden készlet = mozgásnapló összege; nincs negatív készlet; a mozgásnapló nem módosítható
12. statisztikák: kevés ügyletnél „ELÉGTELEN ADAT”, árszintek a teljesült vásárlásokból
13. **újraindítás**: az alkalmazás leállítása és újraindítása után minden adat megvan, az ütemező nem fizet / gyárt duplán

Biztonsági és konkurens esetek (14. pont):

14. párhuzamos vásárlás korlátozott készletre: 12 párhuzamos kérés 5 db-os készletre → pontosan 5 siker, a többi `INSUFFICIENT_STOCK`, készlet 0, sosem negatív
15. pénz- és tárgyduplikáció: ugyanaz az idempotencia-kulcs 8 párhuzamos kérésben → egy terhelés, egy készletmozgás
16. jogosulatlan hozzáférés: idegen cég importja / tranzakciói / osztaléka, játékos a tulajdonosi végponton, hamis bridge-aláírás (401), mock adapter éles játékos vásárlásához (elutasítva, naplózva), indoklás nélküli katalógus-módosítás (400) – indoklással auditnaplóba kerül
17. hitelezés: jövedelem nélkül elutasítás indoklással; a tulajdonos lazít (auditált); folyósítás a bank tartalékából, nincs rejtett pénzteremtés (kibocsátási számla változatlan); 12 részletes ütemterv; az ütemezett részlet egyszer szedődik be (dupla futtatás után is); a tartalékon túli hitel elutasítva
18. ismétlődő ütemezett események: a tervezés kétszer futtatva sem hoz létre duplikátumot; a havi telephelydíj egyszer terhel

## 3. Valódi újraindítás (PostgreSQL + API) a fejlesztői adatbázison

A jest-teszt csak az alkalmazást indítja újra. Ezért külön: API leállítva → **PostgreSQL újraindítva** (`pg_ctl restart -m fast`) → API újraindítva, 25 mp ütemező-futás után:

| | előtte | utána |
|---|---|---|
| CEG-000001 céges egyenlege | 2 894 740 | 2 894 740 |
| Összes raktárkészlet | 14 425 | 14 425 |
| Főkönyvi tételek száma | 12 977 | 12 977 |
| Lefutott ütemezett események | 9 | 9 |
| Duplikált ütemezett esemény | – | 0 |

## 4. Elfogadási folyamat a futó szerveren (HTTP)

`tests/e2e/economy_flow_dev.py` – a 15. pont teljes láncolata a fejlesztői szerveren, valódi HTTP-kérésekkel (cégalapítás → telephely, engedélyek → felvétel → 400 kg búza import → 4 adag őrlés → ütemező → 320 kg liszt → fuvar → bridge-lerakodás 2% sérüléssel → átvétel (294 kg) → bolt → vásárlás → mock műszak → bérfizetés). Eredmény: minden lépés sikeres; főkönyv-ellenőrzés hibátlan (`totalBalance: 0`, nincs kiegyensúlyozatlan tétel, ép hash-lánc); készlet-audit eltérés: 0.

## 5. Böngészős ellenőrzés (Playwright, valódi API)

`tests/e2e/economy_browser.py`: Főpult, Vállalkozásaim (mind a 6 fül), Munkahelyem, Állásportál, Fuvarozás, Üzletek, Hitelek, Adózás, Gazdasági statisztikák, Ügyintézés, Owner → Élő gazdaság. **0 JavaScript-hiba.** Végigkattintva: bolti vásárlás modálból (nyugta érkezett), hitelkalkulátor, Mock Adapter gomb megjelenése teszt-fiókon, Owner katalógus-fül váltása. Képernyőképek: `docs/screens3/`.

## 6. Terheléses teszt – 300 egyidejű virtuális játékos

`node dist/loadtest/economy.js 300 30` (forrás: `apps/api/src/loadtest/economy.ts`). **Ez a webes / Core Engine API terhelése, nem GTA VI játékszerver-teszt.** A terhelő és a szerver ugyanazon a 2 magos gépen futott (API: 2 worker), ami a mérést rontja.

Kérésmix: 28% egyenleg, 12% tranzakciótörténet, 8% átutalás, 14% üzletlista / kínálat, **10% bolti vásárlás (írás: fizetés + készlet + inventory + nyugta egy tranzakcióban)**, 8% álláshirdetések, 6% saját cégek, 6% munkahely, 4% hiteltermékek / kalkuláció, 4% gazdasági statisztikák.

| | Valós terhelés (~1 kérés/mp/játékos) | Stressz (gondolkodási idő nélkül) |
|---|---|---|
| Kérések | 8 490 (283/mp) | 9 350 (312/mp) |
| Hibaarány | **0,00%** | **0,00%** |
| Sikeres bolti vásárlás | 891 | 991 |
| Késleltetés p50 / p95 / p99 (összes) | 17,6 / 252,9 / 868,8 ms | 667,8 / 2 402 / 6 344 ms |
| Bolti vásárlás p50 / p95 / p99 | 158 / 1 228 / 2 067 ms | 1 831 / 8 131 / 13 315 ms |
| Átutalás p95 | 450 ms | 2 054 ms |
| Statisztika p95 | 233 ms | 2 711 ms |
| Gép CPU (2 mag) | 84% | 93% |
| API CPU (2 worker, átl.) | 133% | 102% |
| API RAM (max) | 394 MB | 457 MB |
| PostgreSQL CPU (átl.) | 70% | 96% |
| DB-kapcsolatok (max / aktív max) | 81 / 52 | 81 / 81 |
| Commit / rollback | 25 970 / 0 | 28 895 / 0 |

A „PostgreSQL RAM” mérés a `ps` RSS-értékeinek összege, amely a közös memóriát többszörösen számolja – ezért nem közöljük valós memóriaigényként.

Végellenőrzés a terhelés után: **főkönyv hibátlan** (12 977 tétel, összegzett egyenleg 0), **készlet-audit eltérés 0**, negatív készlet 0, a nyugták száma (1 882) pontosan egyezik a sikeres vásárlások számával.

Értékelés: valós játékosviselkedésnél a rendszer 300 játékost hiba nélkül kiszolgál, p95 ~250 ms. Stresszben a gép (2 mag, közös terhelővel) telítődik. A bolti vásárlás azért lassú stresszben, mert a teszt **mind a 300 játékost ugyanabba az egy boltba** küldi: ugyanazt a készletsort és ugyanazt a céges számlát zárolja minden vásárlás, így ezek sorban hajtódnak végre (helyesen – ezért nincs negatív készlet és dupla eladás). Valós szerveren a vásárlások sok bolt között oszlanak el.

## 7. Amit NEM teszteltem / nem lehetett tesztelni

- Docker Compose indítás (képletöltés tiltva a fejlesztői gépen) → saját gépen: `./scripts/docker-smoke.sh`.
- GTA VI játékszerver: nincs hivatalos RP-szerver felület; a bridge csak a Mock Adapterrel van tesztelve.
- Valódi e-mail-küldés (SMTP) – fejlesztésben naplózott levelek.
- Többgépes (horizontálisan skálázott) üzem.
