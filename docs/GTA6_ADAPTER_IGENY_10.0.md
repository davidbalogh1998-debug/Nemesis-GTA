# GTA VI adaptert igénylő funkciók (CORE 10.0)

> A GTA VI-hoz nincs nyilvános szerver-/modding-API. A NEMESIS **nem** tartalmaz kitalált GTA VI natívot, eseményt vagy modellazonosítót.
> Az alábbi funkciók szerveroldala kész és platformfüggetlen; a játékbeli részhez egy jövőbeli, hivatalosan támogatott adapter kell.

| Funkció | Szerveroldal (kész) | Az adaptertől várt adat / művelet | FiveM-előnézetben |
|---|---|---|---|
| Km-óra, fogyasztás, kopás | `VEHICLE_TELEMETRY` | megtett út szerveroldali mérése, km-óra | igen (szerveroldali pozíciókülönbségből, egész km-enként) |
| Sérülés, baleset | `damage`, `accident` mezők | alkotóelemenkénti sérülés, ütközés súlyossága | nem (a 9.5-ös előnézet nem olvas sérülést) |
| Tankolás / töltés | `VEHICLE_REFUEL` | a jármű a kútnál/töltőnél, mennyiség | igen (benzinkút; EV-töltő nincs leképezve) |
| Útdíjkapu | `TOLL_PASSAGE` | kapuáthaladás érzékelése | nem |
| Kulcs, központi zár | `canUse`, `locked` | ajtózár, indításgátló a játékban | részben (spawn kulccsal) |
| Tuning hatása | `vehicle_parts_installed` | teljesítmény-, futómű-, optikai módosítás alkalmazása a modellen | nem |
| Festés, mosás | `color`, szervizkönyv | szín, kosz a modellen | nem |
| Parkolás, garázs | `parking_sessions`, ingatlan-garázs | parkolóhely-zóna érzékelése, jármű tárolása | nem |
| Vontatás, lefoglalás | `police/traffic`, `transport.towRequest` | jármű elszállítása, tárolás | nem |
| Jármű-spawn, rendszám | `platform_map.gta6`, `plate_templates.gta_text` | hivatalos modellnév, tábla-szöveg | csak FiveM-modellnév |
| Valódi modellek, textúrák | – | – | CORE 11.0 |

A `platform_map.gta6` csak „HIVATALOS:” előtaggal tölthető ki, a hivatalos dokumentáció megjelenése után.
