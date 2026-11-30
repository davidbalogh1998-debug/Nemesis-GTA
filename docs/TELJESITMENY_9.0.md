# Teljesítményjelentés – CORE 9.0 (10 perc, 300 egyidejű felhasználó)

**Környezet:** ez a fejlesztői konténer.
- 2 vCPU; az API (2 worker), a PostgreSQL 16, a Redis és a terhelésgenerátor ugyanazon a gépen fut.
- Adatbázis: `nemesis_dev`, mérés előtt ~520 ezer főkönyvi tétel.
- `SCHEDULER=off`, `RATE_LIMIT=off`.

**Profil:** a 8.0 vegyes profilja (`LT_POLICE=1`) + új **munka** csoport (`LT_WF=1`, a felhasználók 5%-a). A munka csoport kérései:
- Munkahelyem, feladatbörze, hírportál, menetrend, ajánlatok;
- buszjegy-vásárlás főkönyvi TICKET tétellel, 5%-ban kettős, azonos kulcsú kéréssel.

**Nyers kimenet:**
- `docs/meresek/terheles-9.0-10p.txt` – első futás, a hibát ez találta meg;
- `docs/meresek/terheles-9.0-10p-javitas-utan.txt` – végleges.

## 1. Eredmény a célokhoz képest (végleges futás)

| Cél | Elvárás | Mért | Teljesült? |
|---|---|---|---|
| Nem pénzügyi p95 | < 300 ms | **478 ms** | **nem** |
| Pénzügyi p95 | < 1000 ms | **1166 ms** | **nem** |
| Elveszett tranzakció | 0 | 0 / 12 757 átutalás, 0 / 10 596 vásárlás | igen |
| Duplikáció | 0 | kettős kérés: 716 / 716 ugyanarra a tételre; ismétlődő bírságkulcs: 0; buszjegy entry-duplikátum: 0 | igen |
| Hibátlan főkönyv | ok | 548 614 tétel ellenőrizve, összeg 0, hash-lánc ép, negatív készlet 0 | igen |
| Hibaarány | – | 0 / 209 957 (3359 várt üzleti elutasítás) | igen |

**Összesítés:**
- Átviteli sebesség 349,9 kérés/s.
- Összes kérés p50 134 ms, p95 713 ms, p99 1148 ms.
- WebSocket: 300 / 300 kapcsolat hitelesítve.
- SMS: 2902 kézbesítve (100%), p95 773 ms.

## 2. Csoportonként (p95)

| Csoport | n | p50 | p95 | p99 |
|---|---:|---:|---:|---:|
| közösség | 32 713 | 75 | 380 | 639 |
| gazdaság | 51 555 | 96 | 718 | 1127 |
| állam | 11 080 | 75 | 298 | 514 |
| LIFE | 53 113 | 212 | 894 | 1288 |
| alvilág | 28 073 | 177 | 810 | 1273 |
| rendőr | 23 500 | 181 | 556 | 847 |
| **munka (9.0)** | 9 923 | 116 | 786 | 1158 |

Munka végpontok (p95):

| Végpont | p95 |
|---|---:|
| `wf.lines` | 134 ms |
| `wf.offers` | 191 ms |
| `wf.news` | 217 ms |
| `wf.board` | 239 ms |
| `wf.me` | 626 ms (szerződések, bérjegyzékek, értékelések, bizonyítványok, eszközök egy kérésben) |
| `wf.ticket` | 1146 ms (pénzügyi) |

## 3. Összehasonlítás a 8.0-val (azonos gépen, rendőrségi profil)

| | 8.0 | 9.0 |
|---|---:|---:|
| Nem pénzügyi p95 | 588 ms | 478 ms |
| Pénzügyi p95 | 1052 ms | 1166 ms |
| Főkönyvi tételek a mérés végén | kevesebb (a 8.1-es zármérés kezdetén 488 ezer) | 549 ezer |

**Értelmezés:**
- A nem pénzügyi p95 javult: a 8.1 modulkapui olcsók, és a munka csoport olvasási végpontjai könnyűek.
- A pénzügyi p95 a CORE 8.1 mérése szerint a globális főkönyvi lánczár miatt romlik. A várakozás és a zár alatti munka a főkönyv méretével nő (`CORE81_JAVITASI_JELENTES.md` 3. fejezet). A 9.0 a pénzügyi kérések közé új típust is hozott (buszjegy).
- A CPU telített: a PostgreSQL átlag 99% (1 mag = 100%), a gép összesen 99% a 2 magon, és a terhelésgenerátor is ezen a gépen fut. A késleltetési célok ezen a gépen nem érhetők el. **Célgépen meg kell ismételni** (nyitott élesítési feltétel A8).

## 4. A mérés által talált hiba

Az első futás 731 kettős kérésből 96 eltérést mutatott. Az ok: a párhuzamos, azonos kulcsú buszjegy-vásárlásnál egy főkönyvi tételhez **két jegysor** keletkezett, mert a kulcsellenőrzés zár nélkül futott.
- **Pénz nem duplikálódott:** a főkönyvi tétel idempotens.
- **Javítás:** kulcszár, `0035` egyedi index (a fejlesztői adatbázison az érvényesítetlen többletsorok törölve), regressziós teszt (`core90b`: 5 párhuzamos kérés → 1 jegy).
- **Javítás után:** 0 eltérés.

## 5. Szimuláció CPU-terhe

A 30 napos szimuláció és a teljes tesztcsomag a végleges terheléses mérés **után** indult, külön adatbázison; a fenti számokat nem befolyásolták.
