# GTA VI integrációhoz szükséges további feladatok (CORE 11.0)

> A GTA VI-hoz nincs nyilvános modding-/szerver-API és eszközkészlet. A NEMESIS nem tartalmaz kitalált GTA VI modell- vagy textúraazonosítót (`platform_map.gta6 = null`; csak „HIVATALOS:” előtaggal tölthető ki).

| # | Feladat | Előfeltétel | Jelenlegi forrás a NEMESIS-ben |
|---|---|---|---|
| 1 | Járműmodell-leképezés (`platform_map.gta6`) mind a 71 típusra | hivatalos járműlista / spawn-azonosítók | `vehicle_models`, `assets-hu/tools/vehicle_data.py` |
| 2 | Magyar járműnevek a játékban | szöveg-/lokalizációs API | `nemesis-vehicle-localization/config.lua` (FiveM-minta) |
| 3 | Rendszámháttér és -formátum | rendszám-textúra és -szöveg API, karakterkészlet, hossz | `assets-hu/plates/*/plate_background.svg`, `plate_templates` |
| 4 | Szolgálati festések | jármű-textúra formátum, UV-hozzáférés, eszközök | `assets-hu/liveries/*/livery.svg` (CONCEPT_ONLY) |
| 5 | Egyenruhák, munkaruhák (magyar felirattal) | karakter-ruhatár API, textúraformátum | `assets-hu/uniforms/*/design.svg`, `clothing_defs` jogosultsággal |
| 6 | Jármű-telemetria, sérülés, tankolás, kapuáthaladás | szerveroldali események | Game Bridge: `VEHICLE_TELEMETRY`, `VEHICLE_REFUEL`, `TOLL_PASSAGE` (CORE 10.0) |
| 7 | Szolgálati jármű zárolása szolgálaton kívül | jármű-hozzáférés/ajtózár API | `canUse` + `HATOSAGI` kulcs (szerveroldal kész) |
| 8 | Bemutatóhelyszín | fejlesztői szerver, teleport/spawn | `nemesis-dev-showroom` (FiveM-minta) |
| 9 | Csuklós busz | megfelelő modell (GTA V-ben nincs) | `IKARON_CSUKLOS` – NEM_ELERHETO_MODELL |
| 10 | Teljesítmény: textúra-költségvetés, streamelés | platform korlátai | `HU_TELEPITES_11.0.md` 5. pont |
| 11 | Jogi: márkanevek végleges védjegykutatása | – (nem platformfüggő) | `vehicle_brands.trademark_*` |

A CORE 12.0 (épületmagyarosítás) nem kezdődött el.
