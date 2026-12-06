# Tesztjelentés – CORE 12.0 (2026-12-06)

> A Mock-adapteres Lua-harness **nem valódi FiveM-teszt**. A böngészős képernyőképek webes felületről készültek, **nem játékbeli képernyőképek**.

## Összesítés

| Csomag | Eredmény | Megjegyzés |
|---|---|---|
| Automatikus API-tesztek (Jest, `--testPathIgnorePatterns test/sim`) | **337 / 337** (23 tesztcsomag) | a korábbi 325 + 12 új (`core120.e2e.spec.ts`) |
| Lua-harness (Mock FiveM-környezet, lupa) | **48 / 48** | NEM valódi FiveM-teszt |
| Statikus FiveM-ellenőrzés (`validate_fivem.py`) | **141 / 141** | 108 `[nemesis-assets]` (71 korábbi + 37 korábban hibásan kimaradt) + 33 `[nemesis-world]` |
| Böngészős elfogadás 12.0 (Chromium) | **15 / 15** | Magyar világ (6 fül + épület-adatlap) + Owner Világszerkesztő (térkép, 6 al-fül), 0 JS-hiba |
| Böngészős elfogadás 11.0 (regresszió) | **11 / 11** | Magyar katalógus + Owner Magyarosítás |
| Terheléses mérések | 7 futás, mind: 0 elveszett tranzakció, 0 duplikáció, főkönyv `ok` | `TELJESITMENY_12.0.md` |

## Szándékos tesztmódosítások (a korábbi tesztekben)

| Teszt | Változás | Ok |
|---|---|---|
| `core110.e2e` – márkalista | az elvárt lista `…VOLTERA, IKARON` helyett `…VARKONY, ZENGO` | CORE 11.1 márkacsere (a régi márkák inaktívak) |
| `core110.e2e` – inkompatibilis verzió | a példa `min_engine_version` `12.0.0` → `99.0.0` | a motor verziója most 12.0.0, így a régi példa már kompatibilis lett; a teszt szándéka (inkompatibilis verzió kimutatása) változatlan |

## Új tesztek (`core120.e2e.spec.ts`) – a specifikáció 11. pontja szerint

| Követelmény | Teszt |
|---|---|
| duplikált helyszínazonosító, hibás cím, érvénytelen koordináta | „duplikált helyszínazonosító, hibás cím, érvénytelen koordináta” |
| hiányzó grafikai fájl, hibás ellenőrzőösszeg, ismeretlen licencstátusz | „a világ eszközei a nyilvántartásban; hiányzó grafikai fájl, hibás ellenőrzőösszeg, ismeretlen licencstátusz → letiltás” |
| jogosulatlan térképmódosítás | „jogosulatlan térképmódosítás: játékos és moderátor nem szerkeszthet / publikálhat” |
| duplikált reklámdíj | „reklámdíj duplikációja: azonos kérésazonosító egyszer terhel; visszautasításkor egyszer térít; átfedő jóváhagyás tiltott” |
| lejárt reklám | „lejárt reklám: nem jelenik meg, LEJART lesz, lejárt időszakú kérelem nem hagyható jóvá” |
| jogosulatlan épülethasználat | „jogosulatlan épülethasználat: MDT csak szolgálatban lévő rendőrnek; nyilvános pont nyitvatartáshoz kötött” |
| hibás játékadapter-leképezés | „hibás játékadapter-leképezés: ismeretlen katalóguspont, tartományon kívüli koordináta, GTA VI tiltva, „ellenőrzött” csak leírással” |
| verzió-visszaállítás | „verzió-visszaállítás: módosítás → publikálás → visszaállítás az 1. verzióra; a játékadapter csak publikált verziót lát” |
| meglévő helyszínek kompatibilitása | „meglévő helyszínek: a magyar térkép nevei változatlanok, az eredeti név csak igazolt forrásból, a régi térképi helyek megmaradnak és összekötve” |
| (kiegészítő) cégarculat-moderáció | „cégarculat: kérelem → moderáció; egyszerre egy jóváhagyott” |
| (kiegészítő) import/export | „export → import (próba és valódi); hibás import elutasítva” |
| (kiegészítő) CORE 11.1 fejlesztői pénz | „nem éles kibocsátás jelölt és nem törölhető; éles indításkor az ilyen adatbázis elutasított” |

## Javítások a tesztelés során

- A statikus ellenőrző a 11.0-ban a `[nemesis-assets]` szögletes zárójelei miatt a Lua-szintaxis- és bináris ellenőrzéseket csendben kihagyta (glob-minta) – javítva, a 37 pótlólag lefutó ellenőrzés hibátlan.
- A FiveM-tesztadatbázisban elfogytak a napi NPC-fuvarok (1 harness-ellenőrzés bukott) → a dokumentált napi feltöltés (`seed-dev.js --refill`) után 48/48. A teszt-cégvezető jelszavát a fejlesztői FiveM-teszt-DB-ben újra kellett állítani (a korábbi nem volt meg).
- A terhelésgenerátor bandarövidítése nagy DB-n ütközhetett → ütközéskor újrapróbál.

## Futtatás

```bash
cd apps/api && npx jest --runInBand --forceExit --testPathIgnorePatterns test/sim
python3 assets-hu/tools/validate_fivem.py
cd scripts/fivem/harness && API=… DATABASE_URL=… BRIDGE_KEY=… BRIDGE_SECRET=… python3 run_harness.py
PLAYWRIGHT=… CHROME=… OUT=… node scripts/acceptance-12.0/accept.js
bash scripts/bench/perf-12.0.sh
```

## Nem tesztelt

Valódi FiveM-kliens és FXServer · YTD/YDR (nincs) · Docker · LiveKit · ClamAV · push · Firefox/Safari · célgépes terhelés · külső biztonsági audit · GTA VI.
