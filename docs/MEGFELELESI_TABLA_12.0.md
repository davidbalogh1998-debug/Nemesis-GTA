# Megfelelési táblázat – CORE 12.0 (követelményenként)

Jelmagyarázat: **TELJESÍTVE** · **RÉSZBEN** (mi hiányzik) · **BLOKKOLT** (külső feltétel) · **NEM TELJESÜL** (ok).

## 1. Alapelvek
| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| külön `core-12.0-dev` ág, korábbi verziók megőrizve | TELJESÍTVE | git ág; `core-11.0-dev` (fdd5873) érintetlen |
| 325 teszt, 48 Lua-, 71 statikus ellenőrzés megtartva | TELJESÍTVE | 337/337, 48/48, 141/141 (a 71 ⊂ 108) – `TESZTJELENTES_12.0.md` |
| prémium webdizájn változatlan | TELJESÍTVE | csak új oldal/fül a meglévő stílusosztályokkal; 11.0-s elfogadás 11/11 |
| meglévő GTA VI-alapú térkép és magyar nevei megmaradnak | TELJESÍTVE | a világ a `map.html` adataiból generált, átnevezés nélkül; teszt: „meglévő helyszínek…” |
| PostgreSQL, Kysely, NFt-főkönyv, Gameplay SDK megmarad | TELJESÍTVE | új táblák migrációval; díjak `ledger_post`-on; FiveM a meglévő bridge-en |
| GTA V FiveM csak fejlesztői tesztplatform | TELJESÍTVE | külön `world_platform_map` FIVEM sor, demó csak dev convarral |
| nincs kitalált GTA VI azonosító | TELJESÍTVE | DB-kényszer `gta6_blocked`, `NO_FAKE_GTA6_ID`, statikus szövegellenőrzés |
| csak saját/licencelt grafika, nincs fizetős modell/szkript | TELJESÍTVE | 254 eszköz `SAJAT_CC0`, betűk OFL/Bitstream – `world-hu/LICENCEK.md` |
| nem jelöljük éles üzemre késznek | TELJESÍTVE | minden dokumentum fejléce |

## 2. CORE 11.1
| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| VOLTERA, IKARON cseréje, új fiktív nevek, előzetes ütközésvizsgálat | TELJESÍTVE | ZENGO, VARKONY; `CORE111_JAVITASI_JELENTES.md` 1. |
| jogi ellenőrzés nyitott feladatként | TELJESÍTVE (nyitott) | `MUNKANEV_NEM_ELLENORZOTT`; `ISMERT_HIBAK_12.0.md` |
| a csere nem változtat jármű-azonosítót, tulajdont, szerződést | TELJESÍTVE | 0044 csak márkamezőket ír; teszt |
| bányászati regeneráció 150% a tesztprofilban | TELJESÍTVE | `javasolt-12.0.json`, dev DB-n alkalmazva |
| NPC-taxi élesben KI | TELJESÍTVE | `demand_taxi_live=0` |
| értékarányos biztosítás marad | TELJESÍTVE | `ins_pricing_mode=1` |
| csuklós busz nem elérhető | TELJESÍTVE | `NEM_ELERHETO_MODELL` |
| 5 Mrd NFt dev mint sehogy sem kerülhet éles DB-be | TELJESÍTVE | `dev_only_entries` + trigger + éles indulási őr + `DEV_MINT_FORBIDDEN`; teszt |
| lassulás vizsgálata DB-növekedéssel; 10.0/11.0/12.0 ugyanazon a dumpon, gépen, terhelésen; friss/közepes/nagy DB | TELJESÍTVE | `TELJESITMENY_12.0.md` 1–2.; `scripts/bench/perf-12.0.sh` |
| indexek, lapozás, lekérdezéstervek, kapcsolatkészlet, gyorsítótár vizsgálata | TELJESÍTVE | `TELJESITMENY_12.0.md` 4.; 0048 két index |
| top 10 leglassabb végpont | TELJESÍTVE | `TELJESITMENY_12.0.md` 3. |
| főkönyvi integritás nem gyengül | TELJESÍTVE | hash-lánc érintetlen; minden futás után főkönyv `ok` |
| nem pénzügyi p95 < 300 ms | **NEM TELJESÜL 300 VU-nál** (708–1 220 ms); 100 VU-nál 35 ms | ok: CPU-telítettség a 2 magos gépen + soros főkönyvi szakasz; további vizsgálatok: `TELJESITMENY_12.0.md` 5. |
| pénzügyi p95 < 1000 ms | TELJESÍTVE | 581–767 ms (300 VU), 49 ms (100 VU) |
| 0 elveszett, 0 duplikált tranzakció | TELJESÍTVE | 7 futás |

## 3. Helyszínrendszer
| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| 16 felsorolt helyszíntípus | TELJESÍTVE | 25 típus a `world_places.kind` kényszerben (a 16 + vármegye, kerület stb.) |
| egyedi azonosító, igazolt eredeti név, magyar név, osztály, irányítószám, virtuális cím, koordináta, szolgáltatások, platformállapot | TELJESÍTVE | `world_places` + `world_platform_map`; `original_needs_source` kényszer |
| meglévő térkép nem nevezhető át ok nélkül; FiveM külön leképezés | TELJESÍTVE | generátor a meglévő nevekből; külön tábla |

## 4. Intézmények (19)
| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| logó, épületfelirat, bejárati tábla, nyitvatartási tábla, belső útbaigazító, információs tábla, térképikon, kapcsolódó szolgáltatás | TELJESÍTVE | 19 × (logó + homlokzat + 4 tábla) + ikonok; `UZLET_MARKAKATALOGUS_12.0.md` |
| csak fiktív arculat, valós logó/címer nélkül | TELJESÍTVE | saját generált vektorok |

## 5. Üzleti márkák
| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| 25 kategória, márkánként név, logó, színek, felirat, reklámgrafika, térképikon | RÉSZBEN | 40 márka / 25 kategória: név, logó, színek, felirat, ikon mind; **reklámgrafika 22 márkánál** (a 18 többinél nincs) |
| kapcsolat CORE 3.0 gazdasággal és CORE 9.0 Business 2.0-val | TELJESÍTVE | reklámdíj a cég főkönyvi számlájáról; arculatkérelem céghez kötve |
| játékos saját, moderált arculata | TELJESÍTVE | `POST /api/world/brandings` + moderáció (logó-feltöltés nélkül) |

## 6. Közlekedési grafika
| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| utcanév, házszám, település, kerület, autópálya, irány, sebesség, parkolás, buszmegálló, menetrend, taxiállomás, üzemanyagár, repülőtér, kikötő, gyalogos | TELJESÍTVE | 31 közlekedési + 15 utca/házszám tábla – `KOZLEKEDESI_TABLAK_12.0.md` |
| a közlekedési szabályok a meglévő rendőrségi és járműrendszerhez kötve | TELJESÍTVE | a szabályokat a meglévő rendszer kezeli; a táblák vizuális réteg |
| koordináták és objektumok platformonként ellenőrizve | BLOKKOLT | FiveM: `verified=false`, valódi kliens kell; GTA VI: nincs eszköz |

## 7. Reklámmotor
| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| 9 felülettípus | TELJESÍTVE | `ad_surfaces.kind` (9) |
| hirdető, grafika, hely, időszak, virtuális díj, jóváhagyás, moderáció, audit | TELJESÍTVE | `ad_campaigns`, `world_change_log`, tesztek |
| csak NFt, nincs valódi pénz | TELJESÍTVE | `AD_FEE`/`AD_REFUND` főkönyvi típusok |
| játékbeli megjelenítés csak ellenőrzött platformfunkcióval | RÉSZBEN | FiveM: `DrawMarker` + runtime TXD (statikusan ellenőrzött, kliensben nem) |

## 8. Épületkatalógus
| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| azonosító, név, funkció, cím, üzemeltető, bejáratok, belső tér (ha támogatott), nyitvatartás, szolgáltatások, hozzáférés, grafika, platformkoordináták | TELJESÍTVE | 72 épület – `MAGYAR_EPULETKATALOGUS_12.0.md` |
| kapcsolat a meglévő rendszerekkel, párhuzamos gazdaság nélkül | TELJESÍTVE | szolgáltatás-útvonalak a meglévő végpontokra |
| meglévő épületek; új belső tér csak eszközzel és licenccel | TELJESÍTVE | saját belső tér nincs |

## 9. Világszerkesztő
| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| épületnevek, utcák, intézmények, üzletek, kutak, munkahelyek, reklámfelületek, megállók, parkolók, interakciós pontok, bejáratok, szolgáltatási zónák, grafikák kezelése | RÉSZBEN | rétegek: épület, helyszín (utca, megálló, parkoló stb. típusként), bejárat, pont, reklámfelület; grafika engedélyezés/tiltás a Magyarosítás fülön. **Szolgáltatási zóna (poligon) szerkesztése nincs** – pont + sugár alapú |
| kereső, szűrő, rétegek, koordinátaszerkesztés, előnézet, verziók, visszaállítás, import/export, ellenőrzés, jogosultságok, napló | TELJESÍTVE | böngészős elfogadás 8–14.; tesztek |
| a web nem állítja, hogy a játékvilágot módosította | TELJESÍTVE | felületi figyelmeztetés; adapter csak publikált verziót olvas |

## 10. Grafikai eszközök
| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| ≥ 25 intézményi, 40 üzleti, 30 közlekedési, 20 reklám, 15 utca/házszám, 20 térképikon | TELJESÍTVE | 57 (19 logó + 19 felirat + 19 × 4 tábla), 40, 31, 22, 15, 44 |
| szerkeszthető forrás, előnézet, textúraforrás ahol kell | TELJESÍTVE | SVG + PNG; 33 power-of-two textúra; DDS a kiválasztottaknál |
| reprodukálható konverzió 1 festésre és 1 egyenruhára | RÉSZBEN / BLOKKOLT | DDS-ig kész és ellenőrzött; UV, YTD, kliens: **BLOCKED_BY_TOOLS** – `HU_TELEPITES_12.0.md` 7. |
| hamis YTD/YDR nincs | TELJESÍTVE | – |

## 11. FiveM-demóterület
| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| rendőrkapitányság, bank, kút, élelmiszerbolt, utcatáblák, reklámfelületek, taxi, rendőrautó, egyenruha-elemek, működő virtuális interakciós pontok | RÉSZBEN | erőforrások kész, statikusan ellenőrizve, Mock harnessben az interakció 48/48; **valódi kliensben nem futott**; a rendőrautó-festés és az egyenruha a játékban YTD nélkül nem látszik |
| meglévő bank-, jármű-, üzemanyag-, boltmodul összekötése | TELJESÍTVE (szerveroldal) | `hu.world.use` → meglévő szolgáltatás-útvonal |
| külön valódi klienses tesztlista | TELJESÍTVE | `FIVEM_KLIENS_TESZTLISTA_12.0.md` |
| nem nevezzük működő magyar városnak | TELJESÍTVE | – |
| tesztek, Lua-, statikus ellenőrzés + 13 új tesztcél | TELJESÍTVE | `TESZTJELENTES_12.0.md` |

## 12. Átadás
| Követelmény | Állapot | Bizonyíték |
|---|---|---|
| `NEMESIS-CoreEngine-12.0-dev.zip`, `NEMESIS-HungarianWorld-1.0.zip` | TELJESÍTVE | átadott fájlok |
| 15 jelentés | TELJESÍTVE | `CORE120.md` dokumentumlista; licencnyilvántartás: `world-hu/LICENCEK.md` |
| eszközönkénti állapotjelölés | TELJESÍTVE | `world-hu/manifest.json` `status_flags` |
| nyitott pontok (Docker, LiveKit, ClamAV, push, böngészők, célgépes terhelés, külső audit, valódi kliens) | NYITOTT | `ISMERT_HIBAK_12.0.md` |
| CORE 13.0 nem kezdődik | TELJESÍTVE | – |
