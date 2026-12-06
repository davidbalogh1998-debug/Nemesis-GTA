# GTA VI integrációhoz szükséges további feladatok (CORE 12.0)

> A GTA VI-hoz nincs nyilvános modding-/szerver-API és eszközkészlet. A NEMESIS nem tartalmaz kitalált GTA VI objektum-, textúra- vagy koordináta-azonosítót: a `world_platform_map` táblában GTA6 sor adatbázis-kényszer miatt nem vehető fel (`gta6_blocked`), az API `NO_FAKE_GTA6_ID` hibát ad. Minden világ-eszköz `BLOCKED_BY_GTA_VI`.
> A 11.0-s lista (`GTA6_TOVABBI_FELADATOK_11.0.md`, 1–11.) változatlanul érvényes; a 11. pont (márkanevek) a 11.1 márkacseréje után is nyitott.

| # | Feladat | Előfeltétel | Jelenlegi forrás a NEMESIS-ben |
|---|---|---|---|
| 12 | Helyszín-leképezés: a meglévő GTA VI-alapú magyar térkép helyszíneinek (1547) összekötése a játék valódi koordinátáival | hivatalos koordináta-rendszer / térképadat | `world_places` (x/y a magyar térképen), `world_platform_map` |
| 13 | Épület-leképezés: 72 épület bejárata és interakciós pontja | épület/belső tér azonosítók, interakció API | `world_buildings`, `world_entrances`, `world_points` |
| 14 | Épületfeliratok és intézményi táblák megjelenítése | textúra-/decal-API vagy objektumelhelyezés | `world-hu/institutions/*/homlokzat.png`, `tablak/*` |
| 15 | Üzletfeliratok, márkák a homlokzaton | ugyanaz | `world-hu/brands/*/felirat.png` |
| 16 | Közlekedési és utcanév-táblák | objektum- és textúra-API, útszakasz-azonosítók | `world-hu/traffic/*`, `world-hu/street/*` |
| 17 | Reklámfelületek (óriásplakát, buszmegálló, digitális kijelző) | hirdetési felület / textúracsere API | `ad_surfaces`, `ad_campaigns` (`game_display` mező) |
| 18 | Térképikonok (blipek) | térkép-/blip-API | `world-hu/icons/*` (44 ikon) |
| 19 | Nyitvatartás és hozzáférés a játékban (ajtók, zónák) | ajtó-/zóna-API | `world_buildings.opening_hours`, `access`; `WorldService.use` (szerveroldal kész) |
| 20 | Belső terek | hivatalos belsőtér-eszköz és licenc | jelenleg mindenhol „meglévő játékbeli épület; saját belső tér nincs” |
| 21 | Játékadapter a publikált világverzióhoz | szerveroldali scripting | FiveM-minta: `[nemesis-world]` (`hu.world`, `hu.world.ads`, `hu.world.use`) |

A CORE 13.0 nem kezdődött el.
