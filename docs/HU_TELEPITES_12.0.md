# Magyar telepítési útmutató – NEMESIS CORE 12.0 + Hungarian World 1.0

> Fejlesztői/teszt környezetre. **A rendszer nem éles üzemre kész.** Valódi FiveM-kliensben egyik új elem sincs kipróbálva; a FiveM-demó nem játszható magyar város.
> A FiveM-licenckulcsot a tulajdonos adja meg – a csomag nem tartalmaz és nem generál kulcsot. Az eredeti GTA V fájlokat semmi nem írja felül.

## 1. A csomagok

| Csomag | Tartalom |
|---|---|
| `NEMESIS-CoreEngine-12.0-dev.zip` | a teljes forráskód a `core-12.0-dev` ágról (API, web, FiveM-erőforrások, migrációk 0044–0047, tesztek, mérési szkriptek, dokumentáció) |
| `NEMESIS-HungarianWorld-1.0.zip` | `world-hu/` (adatfájlok, SVG-források, PNG-előnézetek, DDS-ek, konverziós munkafolyamat, generátorok, `manifest.json`, `LICENCEK.md`) + `fivem/resources/[nemesis-world]/` (3 erőforrás) + a 12.0-s dokumentáció |

A 11.0-s `NEMESIS-HungarianAssets-1.0.zip` (járművek, ruhák, rendszámok) továbbra is kell; a 12.0 a 11.1-es márkacserével újragenerálja az `assets-hu` tartalmát, ezért a 12.0-s forráskódban lévő `assets-hu` mappát használd.

## 2. API és web

```bash
git checkout core-12.0-dev
cd apps/api && npm ci && npm run build
DATABASE_URL=... node dist/db/migrate-cli.js
#   0044 – CORE 11.1: márkacsere (ZENGO, VARKONY), dev_only_entries + visszamenőleges jelölés
#   0045 – CORE 12.0: világ-séma (helyszínek, épületek, bejáratok, pontok, reklámfelületek, kampányok, verziók, napló) – btree_gist kell
#   0046 – CORE 12.0: magyar világ adatai (1547 helyszín, 72 épület, 103 bejárat, 90 pont, 33 reklámfelület, 19 FiveM-leképezés, 1. publikált verzió)
#   0047 – CORE 12.0: eszköznyilvántartás új kategóriái
NEMESIS_ASSETS_DIR=/út/assets-hu NEMESIS_WORLD_DIR=/út/world-hu node dist/main.js
cd ../web/src && python3 build.py && mv index.html ../index.html
```

A `0045` a `btree_gist` bővítményt kéri (a reklámkampányok átfedés-tilalmához) – a hivatalos PostgreSQL 16 Docker-kép tartalmazza.

**Éles indításkor** (`NODE_ENV=production`) az API a migrációk után ellenőrzi, hogy az adatbázisban nincs-e fejlesztői jelölésű pénzkibocsátás. Ha van (pl. dev-dumpból visszaállított DB), **nem indul el** (`DEV_MONEY_IN_PRODUCTION`). Ez szándékos.

Ezután: Owner Control Center → **Magyarosítás** → „Manifest betöltése” (a `world-hu/manifest.json`-t is betölti) → „Mind ellenőrzése”.

## 3. Weben

- **Magyar világ** (minden bejelentkezett felhasználó): épületkatalógus, üzletek és márkák, intézmények, közlekedési és utcai táblák, reklámok, helyszínkereső. A képek a `/api/world/files` végpontról jönnek – csak nyilvántartott, engedélyezett eszköz szolgálható ki.
- **Világszerkesztő** (Owner Control Center, `world.edit`): rétegek a meglévő térképen, kereső, kategóriaszűrő, koordinátaszerkesztés térképre kattintással, előnézet, mentés vázlatként (indoklással), publikálás előtti ellenőrzés, publikálás (`world.publish` – csak tulajdonos), verziók és visszaállítás, import/export (NEMESIS-WORLD-1 JSON, próbafuttatással), változásnapló, reklám- és arculat-moderálás (`world.moderate`).
- **A webes szerkesztő nem módosítja a játék fizikai világát.** A FiveM-adapter a publikált verziót olvassa és külön ellenőrzi.

## 4. FiveM-erőforrások (fejlesztői tesztplatform: GTA V)

1. Másold a `fivem/resources/[nemesis-world]` mappát a szerver `resources` mappájába.
2. `server.cfg` (a meglévő `ensure [nemesis]` és `[nemesis-assets]` UTÁN):
```
ensure nemesis-world
ensure nemesis-world-signs
# CSAK fejlesztői szerveren:
# setr nemesis_env "development"
# set nemesis_hu_demo "true"
# ensure nemesis-hu-demo
```
3. API: `FIVEM_PREVIEW=on`. A bridge-kulcsot és -titkot a tulajdonos hozza létre a `scripts/fivem/seed-dev.js` szkripttel (lásd `docs/FIVEM_TELEPITES_HU.md` 1. fejezet); a csomag nem tartalmaz kulcsot.
4. Statikus ellenőrzés (nem klienses teszt): `python3 assets-hu/tools/validate_fivem.py` → 141/141.
5. Kalibráció valódi kliensben: `/magyarvaros` (demóterület), `/mv N` (N. pont), `/nmpos` (saját koordináta kiírása). A mért koordinátát a Világszerkesztőben, az elem „FiveM-leképezés” ablakában lehet megadni „ellenőrzött” jelöléssel és a mérés leírásával; ezután új publikálás kell.

Valódi klienses tesztlista: `docs/FIVEM_KLIENS_TESZTLISTA_12.0.md`.

## 5. Tesztprofil

```bash
API=http://127.0.0.1:3000/api OWNER_LOGIN=owner OWNER_PASSWORD=... node scripts/economy/apply-profile.js javasolt-12.0
```
Bányászati regeneráció 150%, NPC-taxi élesben KI, értékarányos biztosítás. **Nem éles beállítás.**

## 6. Mérések megismétlése

```bash
bash scripts/bench/perf-12.0.sh          # friss / közepes / nagy DB, 10.0–11.0–12.0 összevetés (WT100, WT110 worktree kell)
PLAYWRIGHT=... CHROME=... OUT=/tmp/acc120 node scripts/acceptance-12.0/accept.js   # böngészős elfogadás (webes képernyőképek)
```

## 7. Konverziós munkafolyamat – egy járműfestés és egy egyenruha

Kiinduló eszközök: `world-hu/conversion/LIVERY_RENDOR_JAROR/` (rendőrségi járőrautó) és `world-hu/conversion/UNIFORM_EGYENRUHA_RENDOR/` (rendőrségi egyenruha felső). Újragenerálás: `python3 world-hu/tools/convert_pipeline.py`.

| # | Lépés | Eszköz | Állapot |
|---|---|---|---|
| 1 | Koncepció (SVG) | – | KÉSZ |
| 2 | Matrica-lap SVG, elemenként szerkeszthető | szövegszerkesztő / Inkscape | KÉSZ |
| 3 | PNG textúraforrás (2048² festés, 1024² ruha), alfa | `rsvg-convert` | KÉSZ |
| 4 | DDS DXT5 (BC3) + teljes mipmap-lánc | ImageMagick (`-define dds:compression=dxt5 -define dds:mipmaps=…`) | KÉSZ – a fejléc (méret, FourCC, mipmap-szám) programból ellenőrizve, SHA-256 a `pipeline.json`-ban |
| 5 | UV-illesztés: az alapmodell (festés: `police`; ruha: a freemode-modell felsőruha-komponense) eredeti textúrájának exportja CodeWalkerrel, a matrica-lap igazítása az UV-elrendezéshez | CodeWalker (Windows) + GIMP/Krita | **BLOCKED_BY_TOOLS** |
| 6 | YTD-csomagolás: az igazított DDS beillesztése egy **másolat** `.ytd`-be, új streamelt erőforrás `stream/` mappájába | CodeWalker / OpenIV | **BLOCKED_BY_TOOLS** – hamis YTD nem készült |
| 7 | Kliensbeli ellenőrzés: jármű lehívása / ruha felvétele, képernyőkép, a manifestben `FIVEM_CLIENT_TESTED` csak ezután | valódi FiveM-kliens + tulajdonosi licenckulcs | **BLOCKED_BY_TOOLS** |

A 5–7. lépéshez Windows-gép kell (CodeWalker: ingyenes, nyílt forrású; OpenIV: ingyenes). Ebben a környezetben nincs Windows, .NET, Mono vagy Wine, ezért ezek a lépések nem futtathatók. Az eredeti GTA V-archívumot csak olvasásra szabad megnyitni.

## 8. Mi NINCS kész (nyitott)

Docker-telepítés, LiveKit, ClamAV éles beállítás, push-értesítés, böngésző-kompatibilitás teljes köre, terhelés a célgépen, külső biztonsági audit, valódi FiveM-kliens, a márkanevek jogi ellenőrzése, GTA VI (nincs hivatalos eszköz). Részletek: `docs/ISMERT_HIBAK_12.0.md`.
