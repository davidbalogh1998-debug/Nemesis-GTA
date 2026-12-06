# Magyar telepítési útmutató – NEMESIS Hungarian Assets 1.0 (CORE 11.0)

> Fejlesztői/teszt környezetre. **Valódi FiveM-kliensben egyik eszköz sincs kipróbálva** – a megjelenést csak a valódi klienses ellenőrzés után szabad „FIVEM_CLIENT_TESTED”-nek jelölni.
> A FiveM-licenckulcsot a tulajdonos adja meg; a csomag nem tartalmaz és nem generál kulcsot. Az eredeti GTA V fájlokat a csomag nem írja felül.

## 1. A két csomag
| Csomag | Tartalom |
|---|---|
| `NEMESIS-CoreEngine-11.0-dev.zip` | a teljes forráskód (API, web, FiveM-erőforrások, migrációk 0040–0043, tesztek, dokumentáció) |
| `NEMESIS-HungarianAssets-1.0.zip` | `assets-hu/` (SVG-források, PNG-előnézetek, adatfájlok, generátorok, `manifest.json`, `LICENCEK.md`) + `fivem/resources/[nemesis-assets]/` (12 erőforrás) |

## 2. API és web
```bash
git checkout core-11.0-dev
cd apps/api && npm ci && npm run build
DATABASE_URL=... node dist/db/migrate-cli.js           # 0040 (gazdaság), 0041 (indexek, pg_trgm), 0042 (magyar eszközök), 0043 (névütközés)
NEMESIS_ASSETS_DIR=/út/assets-hu node dist/main.js    # alapértelmezés: a repo assets-hu könyvtára
cd ../web/src && python3 build.py && mv index.html ../index.html
```
A `0041` a `pg_trgm` bővítményt kéri (`CREATE EXTENSION IF NOT EXISTS pg_trgm`) – a hivatalos PostgreSQL 16 Docker-kép tartalmazza.

Ezután Owner Control Center → **Magyarosítás** → „Manifest betöltése”, majd „Mind ellenőrzése”. Az ellenőrzés minden fájl méretét és SHA-256-át, az eszközszintű ellenőrzőösszeget, a motorverziót, a licencet és a függőségeket nézi; hibás eszköz automatikusan letiltódik.

## 3. FiveM-erőforrások
1. Másold a `fivem/resources/[nemesis-assets]` mappát a szerver `resources` mappájába (a `[nemesis]` mellé).
2. `server.cfg` (a meglévő `ensure [nemesis]` UTÁN):
```
ensure nemesis-assets-core
ensure nemesis-vehicle-localization
ensure nemesis-licenseplates
ensure nemesis-vehicles-civil
ensure nemesis-vehicles-police
ensure nemesis-vehicles-ems
ensure nemesis-vehicles-fire
ensure nemesis-vehicles-public
ensure nemesis-vehicles-industrial
ensure nemesis-uniforms
ensure nemesis-workwear
# CSAK fejlesztői szerveren:
# setr nemesis_env "development"
# set nemesis_dev_showroom "true"
# ensure nemesis-dev-showroom
```
3. Az API-n fejlesztői szerveren: `FIVEM_PREVIEW=on`, a bemutatóhelyhez `FIVEM_DEV_SHOWROOM=on` (csak teszt-fiókkal érhető el).
4. Statikus ellenőrzés (nem klienses teszt): `python3 assets-hu/tools/validate_fivem.py`.

## 4. Mit csinálnak ténylegesen a FiveM-erőforrások
| Erőforrás | Működés | Állapot |
|---|---|---|
| nemesis-vehicle-localization | a játék saját járműnév-kulcsát (`GetDisplayNameFromVehicleModel`) magyar névre cseréli (`AddTextEntry`) | GAME_ASSET_READY, STATICALLY_VALIDATED |
| nemesis-licenseplates | a saját rendszámhátteret futásidejű textúraként tölti be (`CreateRuntimeTxd`, `CreateRuntimeTextureFromImage`) és a `vehshare` rendszámtextúrák helyére teszi (`AddReplaceTexture`) | GAME_ASSET_READY, STATICALLY_VALIDATED – a textúranevek (`plate01…05`, `yankton_plate`) és az indexek kliensben ellenőrizendők |
| nemesis-vehicles-* | a csomag járműveinek listája, hiányzó modell jelzése (`IsModelInCdimage`) | STATICALLY_VALIDATED – új modellt nem streamel |
| nemesis-uniforms / -workwear | a felöltés jogát a szerver dönti el (`hu.wear`); a ruhadarab-azonosítók HIÁNYOZNAK (lásd 6.) | STATICALLY_VALIDATED, BLOCKED_BY_TOOLS |
| nemesis-dev-showroom | `/showroom`: a 24 szolgálati jármű sorba állítva; `/showroom_wear <cikk>`; `/nemesis_outfit_capture <cikk>` | csak fejlesztői környezet |

## 5. Járműfestés (YTD) – reprodukálható munkafolyamat (külső eszköz kell: BLOCKED_BY_TOOLS)
A PNG/SVG festési terv **nem** játéktextúra. Játékbeli festéshez:
1. Windows-gépen telepítsd a **CodeWalker** (ingyenes, nyílt forrású) programot; a GTA V-telepítést csak olvasásra nyisd meg.
2. Keresd meg az alapjármű (pl. `police`) `.yft` és `.ytd` fájlját (`x64e.rpf\levels\gta5\vehicles.rpf`), és **exportáld egy munkamappába** – az eredetit ne módosítsd.
3. A `.ytd`-ből exportáld a festhető textúrát (DDS) – ebből látszik a modell **UV-elrendezése**.
4. Grafikai programban (GIMP/Krita/Inkscape) a `assets-hu/liveries/<KÓD>/livery.svg` elemeit (színek, csíkok, felirat, egységazonosító) **illeszd az UV-térképre** ugyanabban a felbontásban (jellemzően 1024×1024 vagy 2048×2048; mipmapokkal, DXT5/BC3 tömörítéssel).
5. CodeWalkerben készíts új `.ytd`-t a módosított textúrával (pl. `nemesis_police_livery.ytd`), és tedd a megfelelő `nemesis-vehicles-*/stream/` mappába; ha a modell festési rétegként (livery) használja, a `carvariations.meta`-ban kell hozzárendelni.
6. Valódi kliensben ellenőrizd, majd a manifestben állítsd az eszközt `GAME_ASSET_READY` + `FIVEM_CLIENT_TESTED` állapotúra (új verzióval).
Méretajánlás: járműenként egy 1024×1024-es DXT5 textúra ≈ 1,4 MB mipmapokkal – 24 járműnél ~34 MB letöltés; 2048-as felbontás csak közeli nézetű járműnél.

## 6. Egyenruhák és munkaruhák – hiányzó részek, pontosan
- **A ruhadarab-azonosítók (component / drawable / texture) hiányoznak** – ellenőrizetlen azonosítót nem adtunk meg. Felvétel: fejlesztői szerveren öltöztesd a karaktert az alapjáték ruháiból, majd `/nemesis_outfit_capture EGYENRUHA_RENDOR` – a szerverkonzolon megjelenő értéket írd a `nemesis-uniforms/config.lua` megfelelő sorába (`male`/`female`), és állítsd `verified = true`-ra.
- **Magyar felirat a ruhán** (pl. RENDŐRSÉG a háton): saját YTD-textúra kell a freemode ruhatár megfelelő elemére (CodeWalker, ugyanaz a folyamat, mint 5.). Forrás: `assets-hu/uniforms/<KÓD>/design.svg`. Addig: CONCEPT_ONLY, BLOCKED_BY_TOOLS.
- **Új ruhamodell** (3D) nem készült.

## 7. Eszközök engedélyezése/letiltása
Owner → Magyarosítás → Eszközök. Letiltott eszközt a web nem szolgál ki, a FiveM-kliens nem tölt be (a `nemesis-assets-core` a szervertől kérdezi le). Engedélyezni csak hibátlan ellenőrzés és megengedett licenc mellett lehet; minden változás indoklással naplózott.

## 8. Új eszköz felvétele
1. Forrás a `assets-hu/<kategória>/<KÓD>/` mappába (vagy generálás: `python3 tools/build_assets.py`).
2. `python3 tools/gen_fivem.py` (ha FiveM-et érint), `python3 tools/validate_fivem.py`, `python3 tools/manifest.py`.
3. Owner → Magyarosítás → Manifest betöltése → Mind ellenőrzése.
