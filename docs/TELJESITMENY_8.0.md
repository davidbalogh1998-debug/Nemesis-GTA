# Teljesítményjelentés – CORE ENGINE 8.0-dev

> 2 vCPU-s fejlesztői gép; a terhelésgenerátor ugyanezen a gépen fut (~20% CPU). Az abszolút értékek ehhez a géphez tartoznak.
> Mindkét mérés a 7.1-es méréssel azonos feltételek mellett készült:
> - azonos adatbázis (`nemesis_dev`, folyamatosan növő fejlesztői adatállapot: 906 MB, ~410 000 → 476 000 főkönyvi tétel);
> - `API_WORKERS=2`, `WS_WORKERS=0`, `RATE_LIMIT=off`, `SCHEDULER=off`;
> - 300 egyidejű felhasználó, élő WebSocket-kapcsolattal, 600 mp.
>
> Nyers kimenetek: `meresek/terheles-8.0-profil71-600s.txt`, `meresek/terheles-8.0-rendor-600s.txt`, `meresek/terheles-8.0-rendor-120s-dashboard-javitas-utan.txt`.

## 1. 10 perces vegyes terhelés – eredmények

| | 7.1 mérés (TELJESITMENY_7.1) | 8.0 kód, **7.1-es profil** | 8.0 kód, **rendőrségi profil** |
|---|---:|---:|---:|
| Kérés/s | 329,3 | 351,9 | 327,1 |
| Összes p50 / p95 / p99 | 168 / 705 / 1 090 ms | 112 / 643 / 1 157 ms | 198 / 750 / 1 078 ms |
| **Nem pénzügyi p95 (cél < 300 ms)** | 520 ✘ | **468 ✘** | **588 ✘** |
| **Pénzügyi p95 (cél < 1 000 ms)** | 1 101 ✘ | **1 154 ✘** | **1 052 ✘** |
| Hiba (nem várt) | 0 | 0 | 0 |
| Elveszett tranzakció | – | 0 / 26 108 | 0 / 24 421 |
| Duplikált pénz (kettős kérés → eltérő tétel) | – | 0 / 814 | 0 / 739 |
| Duplikált bírság (kettős kérés) | – | – | 0 / 70; ismétlődő kulcs az adatbázisban: 0 |
| Egy személynél több nyitott intézkedés | – | – | 0 |
| Negatív készlet (tárgyduplikáció / -hiány) | 0 | 0 | 0 |
| Főkönyv (hash-lánc, nullösszeg) | ép | ép (440 383 tétel) | ép (469 596 tétel) |
| PostgreSQL CPU átlag | 102% | 93% | 99% |
| API CPU átlag | – | 74% | 74% |

- **7.1-es profil:** a 7.1 mérés felhasználói csoportjai és műveletei változatlanok. Ez a közvetlen összehasonlítás.
- **Rendőrségi profil (`LT_POLICE=1`):** a 15%-os „állam” csoportból 10% rendőr. Ők szolgálatban vannak, és a következő műveleteket végzik:
  - lekérdezések: vezérlőpult, élő tábla, személykeresés, intézkedéslista;
  - intézkedés-ciklus: megnyitás → igazoltatás → szabadon engedés, véletlen állampolgáron;
  - közlekedési bírság, 5%-ban ugyanaz a kérés kétszer párhuzamosan;
  - saját adatok és listák.

### Célok – őszinte értékelés

**A késleltetési célok egyik profilban sem teljesültek ezen a gépen.** A sértetlenségi célok mindegyike teljesült:
- 0 elveszett tranzakció;
- 0 duplikált pénz vagy tárgy;
- ép főkönyv.

**A 7.1-hez képest azonos profillal:**
- az áteresztőképesség 7%-kal nőtt (329 → 352 kérés/s);
- a nem pénzügyi p95 10%-kal javult (520 → 468 ms);
- a pénzügyi p95 a mérési szóráson belül maradt (1 101 → 1 154 ms).

A 7.2-es javítások hatása itt kisebb, mint a 90 mp-es kivizsgálásban (CORE72_JAVITASI_JELENTES 5. pont), mert:
- a 10 perces futás alatt az adatbázis tovább nő;
- a PostgreSQL végig telített (93–99% CPU, ami a 2 magból 1 mag).

### Végpontok

**Rendőrségi profil, p95, ms:**

| Végpont | p95 |
|---|---:|
| `police.search` | 459 |
| `police.actions` | 448 |
| `police.board` | 532 |
| `police.me` | 604 |
| `police.action.open` | 634 |
| `police.action.identify` | 621 |
| `police.action.release` | 514 |
| `police.fine` | 1 097 |
| `police.dashboard` | 953 → **468** (lásd 2. pont) |
| `police.lists` | 412 |

**Pénzügyi végpontok (7.1-es profil, p95, ms):**

| Végpont | p95 |
|---|---:|
| `eco.transfer` | 1 029 |
| `life.buy` | 1 294 |
| `uw.trade` | 1 323 |
| `uw.deposit` | 1 040 |

## 2. A mérés alatt talált és javított lassúság

`police.dashboard`: a vezérlőpult 12 számlálót 12 külön lekérdezéssel kért le, ami telített adatbázison 12 várakozási kör.
- **Javítás:** egyetlen lekérdezés.
- **Ellenőrzés:** 120 mp-es próba, azonos profillal. A p95 **953 → 468 ms**, a p50 424 → 176 ms.

A közlekedési bírság idempotenciája korábban index nélküli szövegkeresés volt (`LIKE '%[kulcs]'`), ami a bírságtábla növekedésével lassult volna. A 10 perces mérés előtt indexelt, egyedi `fines.idempotency_key` váltotta fel (`0028`).

## 3. Miért nem teljesülnek a késleltetési célok

A CORE72_JAVITASI_JELENTES 5. pontjában elemzett ok változatlan:
- A főkönyv globális tranzakciós zárral sorosít (a hash-lánc integritásáért).
- Ezen a 2 vCPU-s gépen az áteresztőképesség kb. 420–500 könyvelés/s (mikrobenchmark), és a gép mindkét magja telített.
- Ugyanazon a gépen fut a Node API (2 worker), a PostgreSQL és a terhelésgenerátor; a commit-fsync ugyanazon a lemezen történik.

Integritásvédelmet sebességért nem távolítottunk el. A lehetséges, de nem megvalósított irány a halasztott hash-számítás (lásd CORE72_JAVITASI_JELENTES), amely külön auditot igényel.

**Teendő:** a terhelést a célgépen kell újramérni, külön adatbázis-szerverrel, friss adatbázissal és a terhelésgenerátorral külön gépen. Ez élesítési feltétel (ISMERT_HIBAK_8.0, A8).
