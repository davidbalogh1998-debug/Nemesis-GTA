# Teljesítményjelentés – CORE 10.0 (10 perc, 300 egyidejű felhasználó)

**Környezet:** fejlesztői konténer – 2 vCPU, 7,8 GB RAM; az API, a PostgreSQL 16, a Redis és a terhelésgenerátor **ugyanazon a gépen**. Adatbázis: `nemesis_dev` (~598 ezer főkönyvi tétel a mérés előtt). `SCHEDULER=off`, `RATE_LIMIT=off`. **Célgépes mérés nem történt.**

**Profil:** a 9.0 vegyes profilja (`LT_POLICE=1`, `LT_WF=1`) + új **autó** csoport (`LT_AUTO=1`, a felhasználók ~5%-a: katalógus, járműveim, kutak, használtpiac, szerződések, kulcsok).
**Parancs:** `OWNER_LOGIN=… OWNER_PASSWORD=… bash scripts/bench/run.sh full core100-dev` · nyers kimenet: [`meresek/bench-core100-dev.txt`](meresek/bench-core100-dev.txt).

## 1. Célok
| Cél | Elvárás | 9.0 | **10.0** | Teljesült? |
|---|---|---:|---:|---|
| Nem pénzügyi p95 | < 300 ms | 478 ms | **619 ms** | **nem** |
| Pénzügyi p95 | < 1000 ms | 1166 ms | **533 ms** | igen |
| Elveszett tranzakció | 0 | 0 | 0 / 10 301 átutalás, 0 / 10 328 vásárlás | igen |
| Duplikáció | 0 | 0 | 600/600 kettős kérés ugyanarra a tételre; 75/75 kettős bírság egy bírság; ismétlődő bírságkulcs 0 | igen |
| Hibátlan főkönyv | ok | ok | 660 986 tétel, összeg 0, hash-lánc ép, negatív készlet 0 | igen |
| Hibaarány | – | 0 | 0 / 205 029 (3071 várt üzleti elutasítás) | igen |

Átviteli sebesség 341,7 kérés/s · összes p50 175 / p95 604 / p99 1021 ms · WebSocket 300/300 · SMS 2863/2863 (p95 769 ms).

## 2. El nem ért célok – pontosan
1. **Nem pénzügyi p95 = 619 ms (cél < 300 ms) – NEM TELJESÜLT.** A 9.0-hoz képest romlott (478 → 619 ms). Csoportonként a cél felett: közösség 550, állam 422, gazdaság 388, autó 392, LIFE 663, alvilág 728, rendőr 738, munka 635 ms. Ok: a gép CPU-ja telített (PostgreSQL átlag 86% / csúcs 93% egy magon, a gép összesen 83% a 2 magon), a terhelésgenerátor is itt fut (17%), és a 10.0 új csoportja a meglévő 300 VU-ból vesz el kapacitást. Ezen a gépen a cél nem érhető el; célgépen meg kell ismételni.
2. **`auto.stations` p95 669 ms, p99 1405 ms** – az autós csoport leglassabb kérése: kutanként külön készlet-lekérdezés (N+1). Javítás: egy összevont lekérdezés (ismert hiba).
3. **Főkönyvi mikrobenchmark, 1 kliens, új kérések: 1 könyvelés/s, p50 659 ms** – kiugró, a 9.1-es mérésekkel nem egyező érték; valószínűleg a mérés eleji hidegindítás (a futás közvetlenül két 30 napos szimuláció után indult). 4 kliensnél 54/s, 16-nál 403/s, 50-nél 483/s. Nincs megerősítve – ismételt méréssel ellenőrizendő.

## 3. Autós végpontok (p50 / p95 / p99, ms)
| Kérés | n | p50 | p95 | p99 |
|---|---:|---:|---:|---:|
| auto.catalog | 2735 | 52 | 121 | 338 |
| auto.used | 1656 | 52 | 131 | 294 |
| auto.vehicles | 2705 | 94 | 244 | 476 |
| auto.keys | 883 | 93 | 232 | 489 |
| auto.contracts | 1294 | 96 | 247 | 560 |
| auto.stations | 1654 | 278 | 669 | 1405 |

## 4. Erőforrás
API átlag 59% / csúcs 63% (1 mag = 100%), PSS csúcs 359 MB · PostgreSQL átlag 86% / csúcs 93%, csúcs 583 MB.

## 5. Nem mért
Célgép, valódi hálózat, valódi FiveM-szerver terhelése, írási autós műveletek (vásárlás, tankolás) nagy párhuzamossággal – ezeket az e2e versenyhelyzet-tesztek funkcionálisan ellenőrzik, teljesítményben nem.
