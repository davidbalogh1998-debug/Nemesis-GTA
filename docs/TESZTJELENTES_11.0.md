# Tesztjelentés – CORE 11.0 (NEMESIS Hungarian Assets 1.0)

Környezet: fejlesztői Linux-konténer, PostgreSQL 16, Redis 7, Node 22, `core-11.0-dev`, dátum: 2026-12-06.
**Egyik teszt sem valódi FiveM-kliens teszt.** A Lua-ellenőrzés Mock adapteres harness (lupa, Lua 5.4) – nem valódi FiveM-teszt.

## Összesítés
| Csomag | Eredmény |
|---|---|
| Automatikus API-tesztek (Jest, e2e) | **325 / 325 sikeres** (a korábbi 314 + 10 új CORE 11.0 teszt + 1 új CORE 10.1 bányászati viselkedésteszt a core90-ben), 23 tesztfájl |
| Lua-ellenőrzés (Mock adapter, NEM valódi FiveM) | **48 / 48 sikeres**, kétszer egymás után (`docs/meresek/fivem-harness-11.0.txt`) |
| FiveM-erőforrások statikus ellenőrzése (`validate_fivem.py`) | **71 / 71 sikeres** |
| Böngészős elfogadási teszt (Chromium/Playwright, `scripts/acceptance-11.0`) | **11 / 11 sikeres** – webes képernyőképek, NEM játékbeli képek (`docs/screens-11.0/`) |
| Manifest-ellenőrzés (81 eszköz: méret, SHA-256, verzió, licenc, függőség) | 81 / 81 hibátlan |
| Gazdasági szimuláció (30 nap, 2 futás) | főkönyv-egyenleg 0, fedezetlen pénzkibocsátás 0 – részletek: `CORE101_JAVITASI_JELENTES.md` |

## Szándékos, dokumentált tesztváltozások
| Teszt | Régi elvárás | Új elvárás | Ok |
|---|---|---|---|
| `core100.e2e` – rendszámsablonok száma | 13 | 16 | a 0042 migráció három új sablont vett fel (REGI, EGYEDI, CEGES) – Rendszám 2.0 |
| `property.e2e` – 30 napos biztosítás (CSEPEL_250 motor) | 45 000 NFt (1500 NFt/nap átalány) | 3 420 NFt | CORE 10.1 értékarányos KGFB: (110 alap + értékrész) × 0,85 bonus = 114 NFt/nap. A régi mód (`ins_pricing_mode=0`) visszakapcsolható, ezt a `core110.e2e` ellenőrzi |

Más régi teszt elvárása nem változott.

## Új tesztek (`apps/api/test/core110.e2e.spec.ts`) – a specifikáció szerinti esetek
| Kért eset | Lefedő teszt |
|---|---|
| duplikált járműazonosító | „duplikált járműazonosító, hiányzó modell, hibás modellleképezés, ismeretlen licenc” (DUPLICATE_MODEL_CODE) |
| hiányzó modell | ugyanott (MISSING_MODEL; manifestben BAD_MODEL_MAPPING) |
| hibás leképezés | ugyanott (BAD_MODEL_MAPPING – a FiveM-név nincs az ellenőrzött 509-es listában; NO_FAKE_GTA6_ID) |
| duplikált rendszám | „egyedi rendszám …” (API-szint + `plate_registry_guard` adatbázis-őr, 30 napos visszavont-zárolás) |
| jogosulatlan szolgálati jármű | „szolgálati jármű …” (nem tag / szolgálaton kívül → elutasítva) |
| jogosulatlan egyenruha | „egyenruha …” (nem tag, alacsony rang; munkaruha szerződés nélkül; rabruha nem fogvatartottnak) |
| hiányzó eszközfájl | „hiányzó fájl, hibás ellenőrzőösszeg …” (MISSING_FILE → automatikus letiltás) |
| hibás checksum | ugyanott (CHECKSUM_MISMATCH, ASSET_CHECKSUM_MISMATCH) |
| inkompatibilis verzió | ugyanott (INCOMPATIBLE_VERSION) |
| tiltott/ismeretlen licenc | ugyanott (LICENSE_BLOCKED) + katalógusnál UNKNOWN_LICENSE |
| régi adatok kompatibilitása | „a régi végponton vett jármű megmarad …” |
| (10.1) biztosítás | „a díj függ az értéktől, a kategóriától és a kártörténettől …” |
| (10.1) bányászat | séma: „változó kapacitás …”; viselkedés: core90 „CORE 10.1 bányászat: regenerációs szorzó, változó hozam, arányos üzemköltség, készletplafon (STOCK_FULL)” |

A tesztek a valódi `assets-hu` másolatán futnak (`NEMESIS_ASSETS_DIR`), a hibákat a másolatban idézik elő.

## Tesztkörnyezeti javítás
A Lua-harness rendőrségi próbái minden futáskor büntetőpontot adnak ugyanannak a tesztkarakternek; a 2. futás körül a rendszer (helyesen) bevonta a B jogosítványát, így a taxifuvar-ellenőrzés elbukott. A harness elejére teszt-fixture visszaállítás került (csak a harness teszt-fiókjain: pontok lejárnak, jogosítvány visszaáll). Ez tesztadat-kezelés, nem játékszabály-változás.

## Elfogadási teszt (böngésző)
Magyar katalógus: Civil (szegmens- és márkaszűrő, logók) · Márkák · Szolgálati (festési tervek) · Rendszámok · Egyenruhák · Rendszámügy gomb; tulajdonosi Magyarosítás: Eszközök, Márkák, Modellek és leképezés, Egyenruhák/munkaruhák, Hibák. A képek a valódi API-ról töltődnek (`/api/hu/files/...`).

## Amit NEM teszteltünk
Valódi FiveM-kliens (megjelenés, rendszámtextúra, magyar járműnév, bemutatóhely), YTD-textúrák (nincsenek), ruhadarab-azonosítók (nincsenek), Docker, LiveKit, ClamAV, push, nem Chromium böngészők, célgépes terhelés, külső audit.
