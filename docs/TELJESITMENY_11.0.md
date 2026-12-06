# Teljesítményjelentés – CORE 11.0 (benne a CORE 10.1 javítások)

> Fejlesztői gép: 2 CPU, 7,8 GB RAM; a terhelésgenerátor, az API és a PostgreSQL **ugyanazon a gépen** fut. Célgépes mérés nincs – nyitott feltétel.
> A terheléshez a fejlesztői adatbázis államkincstárát tulajdonosi, auditált, főkönyvben rögzített kibocsátással töltöttük fel (5 milliárd NFt, „Terheléses teszt kerete – csak fejlesztői adatbázis”), mert a korábbi mérések kiürítették. Éles vagy teszt-játékos adatot ez nem érint.

## 1. Összehasonlítható 10 perces mérés (300 VU, `scripts/bench/run.sh full`)
| Mutató | CORE 10.0 (2026-12-05) | CORE 11.0 (2026-12-06) |
|---|---:|---:|
| főkönyvi tételek az adatbázisban a mérés előtt | 598 237 | 696 153 |
| kérés/s | 341,7 | 267,9 |
| hiba | 0 | 0 |
| összes p50 / p95 | 175 / 604 ms | 423 / 1082 ms |
| pénzügyi p95 | 533 ms | 710 ms |
| nem pénzügyi p95 | 619 ms | 1131 ms |
| `auto.stations` p95 | 669 ms | **208 ms** |
| `auto` csoport p95 | 392 ms | **338 ms** |
| elveszett tranzakció / duplikáció / főkönyv-hiba | 0 / 0 / 0 | 0 / 0 / 0 (750 171 tétel ellenőrizve, egyenleg 0) |

Első ránézésre romlás, de **minden** végpont (a nem módosítottak is, pl. `gov.institutions` 113→194 ms, `connect.feed` 139→243 ms) nagyjából egyforma arányban lassult, a CPU-felhasználás pedig azonos (gép 83% → 85%). Ez az adatmennyiség növekedésére utal, nem a kódra.

## 2. Ellenőrzés: 10.0 kód vs. 11.0 kód UGYANAZON az adatbázison (180 mp, 300 VU, azonos terhelésgenerátor)
| Mutató | 10.0 kód | 11.0 kód |
|---|---:|---:|
| kérés/s | 70,7 | **251,3** |
| összes p95 | 8 592 ms | **1 265 ms** |
| pénzügyi p95 | 4 565 ms | **834 ms** |
| nem pénzügyi p95 | 8 936 ms | **1 312 ms** |
| `eco.history` p95 | 7 112 ms | **878 ms** |
| `auto.stations` p95 | 7 596 ms | **243 ms** |
| `gov.institutions` p95 | 1 688 ms | 210 ms |
| PostgreSQL CPU (1 mag = 100%) | 167% (telítve) | 84% |
| hiba | 0 | 0 |

**Következtetés:** a mai adatmennyiségen a 10.0-s kód a tranzakciótörténet (visszafelé szkennelés a postings elsődleges kulcsán) és a kutak N+1 lekérdezése miatt telíti az adatbázist; a 11.0 ezt megszünteti. A 10.0-s 619 ms-hoz képesti eltérés a megnőtt adatbázisból és a közös 2 magos gépből adódik. Nyers kimenetek: `docs/meresek/bench-core110-dev.txt`, `ab-10.0-180s.txt`, `ab-11.0-180s.txt`.

## 3. A CORE 10.1 teljesítményjavításai
| Javítás | Előtte | Utána |
|---|---|---|
| `GET /api/economy/:id/history` – számlánkénti LATERAL top-N `(account_id, id DESC)` | átlag ~2 s (pkey visszafelé szkennelés) | p95 752–878 ms terhelés alatt |
| `GET /api/auto/stations` – 3 lekérdezés + 1 beállítás-olvasás, 5 s gyorsítótár; NaN-hiba javítva | N+1, p95 669 ms | p95 208 ms |
| Karakter-névkeresés – GIN trigram-indexek (0041) | szekvenciális szkennelés | indexelt |

A főkönyvi biztonság nem gyengült: a könyvelés, az idempotencia, a zárolás és a hash-lánc változatlan; a duplikációs próba (492 kettős kérés) és a főkönyv-ellenőrzés hibátlan.

## 4. Főkönyvi mikrobenchmark (ugyanazon a gépen)
50 párhuzamos kliens: 331 könyvelés/s, p95 273 ms (új kérések); 20% ismételt kéréssel 473/s, p95 142 ms.

## 5. Ami még lassú (p95 > 1 s terhelés alatt)
`police.fine` 1,9 s · `uw.groups` 1,8 s · `life.ix.complete` 1,7 s · `wf.me` 1,5 s · `police.me`, `prison.me` 1,4 s · `connect.bootstrap` 1,2 s. Ezek a 10.0-ban is a leglassabbak voltak; célgépes mérés nélkül nem optimalizáltuk tovább (ismert hiba).
