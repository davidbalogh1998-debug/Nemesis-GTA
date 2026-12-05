# NEMESIS Vehicle Engine 2.0 – technikai dokumentáció (CORE 10.0)

> Ág: `core-10.0-dev` · verzió: 10.0.0-dev · **nem éles rendszer**. A járműrendszer platformfüggetlen; a fizikai adatok
> (km, sérülés, tankolás, kapuáthaladás) kizárólag hiteles játékadapterből érkezhetnek. A Mock adapter csak teszt-fiókon működik.
> Valódi FiveM-kliensben és GTA VI-ban **nem tesztelt**.

## 1. Alapelvek

| Elv | Megvalósítás |
|---|---|
| Egyetlen járműnyilvántartás | A meglévő `vehicles` tábla bővült (nincs párhuzamos regiszter). A rendőrség, a hatóság, a bűnözés, a piac és a szerviz ugyanazt a sort látja. |
| Minden pénz a főkönyvön | `ledger_post` (kettős könyvelés, idempotencia-kulcs). Új naplótípusok: `VEHICLE_SALE`, `VEHICLE_FINANCE`, `VEHICLE_RENTAL`, `FUEL`, `PARKING`, `TOLL`, `SCRAP`. |
| Nincs fedezetlen pénz | Az állami kereskedés bevétele a kincstárba megy; a kezdőautó-program csak előre elkülönített (kincstárból átvezetett) keretből; a kártérítés a kincstárból; az NPC-taxi díja előre letétbe kerül. |
| A fizika az adapteré | `VEHICLE_TELEMETRY`, `VEHICLE_REFUEL`, `TOLL_PASSAGE` Game Bridge események (HMAC, idempotens `eventRef`). A web nem állíthat km-t, üzemanyagot, sérülést. |
| Platform-izoláció | Az `automotive` modul nem importál FiveM-kódot (teszt ellenőrzi). A FiveM-előnézet a saját adapteréből hívja az automotive szolgáltatásokat. |
| Nincs kitalált GTA VI API | `platform_map.gta6` mindenhol `null`; nem „HIVATALOS:” előtagú érték elutasítva (`NO_FAKE_GTA6_ID`). |

## 2. Adatmodell (0038, 0039)

- **`vehicle_models`** – 13 kategória, magyar név, ársáv, hajtás (BENZIN/DIZEL/ELEKTROMOS/HIBRID), tank/akku, fogyasztás, teljesítmény, végsebesség, tömeg, jogosítvány-kategória, licencstátusz, `platform_map` (jsonb), integrációs állapot, rendszámsablon, kereskedésben kapható-e. 11 régi + 23 új típus.
- **`plate_templates`** – 13 magyar rendszámsablon (személy, zöld, motor, teher, busz, taxi, rendőr, mentő, tűzoltó, mezőgazdasági, építőipari, közút, ideiglenes).
- **`vehicles`** bővítés – évjárat, 6 alkotóelem-állapot (`engine/gearbox/brakes/tires/battery/body_pct`), olaj-km, `fuel_l`, `charge_kwh`, központi zár, casco, rendszámsablon, forgalomból kivonás, `finance_lock`, intézményi/céges tulajdonos.
- **Km-óra védelem** – `vehicles_odometer_guard` trigger: a km nem csökkenhet, kivéve `set_config('nemesis.odometer_override','on')` mellett (csak a tulajdonosi, auditált korrekció használja).
- **Új táblák** – `vehicle_telemetry` (egyedi jármű+eventRef), `vehicle_service_log`, `vehicle_accidents`, `vehicle_parts_installed` (helyenként egy aktív), `vehicle_keys`, `vehicle_contracts` + `vehicle_contract_payments`, `used_car_stock`, `starter_lease_budget`, `fuel_stations` + `fuel_station_stock` + `fuel_sales`, `parking_zones` + `parking_sessions`, `toll_roads` + `vignettes` + `toll_passages`, `insurance_claims` (egyedi baleset+kötvény), `auto_ops` (idempotens műveleti eredmények).
- **0039** – egy részlet többször is elmaradhat: a késedelmi tétel egyedisége az esedékességhez kötött (`contract_id, due_at`), a befizetett részlet sorszáma egyedi.

## 3. Modulok

| Szolgáltatás | Fájl | Feladat | Részletek |
|---|---|---|---|
| `AutoCore` | `automotive/auto.core.ts` | közös: zárak, főkönyv, értékbecslés, jogosultság (`canUse`), járműlétrehozás, átkulcsolás | – |
| `Vehicle2Service` | `vehicle2.service.ts` | állapot, telemetria, kopás, baleset, szervizkönyv, kulcsok, zár, alkatrészkatalógus | [`automotive/VEHICLE_ENGINE.md`](automotive/VEHICLE_ENGINE.md) |
| `TradeService` | `trade.service.ts` | új/használt vásárlás, beszámítás, flotta, tesztvezetés, bérlés, részlet, lízing, késés, visszavétel, bontás, kezdőautó-program | [`automotive/KERESKEDES_FINANSZIROZAS.md`](automotive/KERESKEDES_FINANSZIROZAS.md) |
| `EnergyService` | `energy.service.ts` | kutak, töltők, készlet, dinamikus ár, tankolás, játékos-kutak, állami szállítás | [`automotive/ENERGIA.md`](automotive/ENERGIA.md) |
| `RoadsService` | `roads.service.ts` | parkolás, bérlet, matrica, útdíj, casco, kárügy | [`automotive/UTAK_BIZTOSITAS.md`](automotive/UTAK_BIZTOSITAS.md) |
| `CatalogService` | `catalog.service.ts` | katalógus, rendszámsablonok, tulajdonosi szerkesztés, statisztika | [`automotive/KATALOGUS.md`](automotive/KATALOGUS.md) |
| Szerviz-horgok | `workforce/technical.service.ts` (`AutoHooks`) | a CORE 9.0 autószerelő-munkalap alkotóelem-alapú diagnózist és szerelési hatást kap | [`automotive/SZERVIZ_TUNING.md`](automotive/SZERVIZ_TUNING.md) |

## 4. Végpontok

Játékos (`/api/auto`, `assets.own`): `catalog`, `plates`, `stats`, `stations`, `used`, `parts`, `parking/zones` (nyilvános) ·
`vehicles`, `vehicles/:id`, `keys`, `vehicles/:id/keys`, `keys/:id/revoke`, `vehicles/:id/lock` ·
`dealer/buy`, `used/:id/buy`, `test-drive`, `rent`, `rent/:id/return`, `contracts`, `contracts/:id/pay|prepay|buyout`, `vehicles/:id/scrap`, `starter-lease` ·
`stations` (játékos-kút regisztrálása) · `parking/start|stop|permit`, `vignette`, `toll/pay`, `casco`, `claims`.

Tulajdonos (`/api/owner/auto`, `economy.manage`): `PATCH models/:code`, `POST models`, `used-stock`, `stations`, `starter-budget`, `vehicles/:id/odometer`, `tick`, `fuel-delivery`.

Game Bridge (`/api/bridge/v1/events`): `VEHICLE_TELEMETRY {characterId, vehicleId, odometerKm, eventRef, damage?, accident?}`, `VEHICLE_REFUEL {characterId, vehicleId, station, eventRef, fuel?, qty?, payFrom?}`, `TOLL_PASSAGE {characterId, vehicleId, road, eventRef}`.

Ütemező: `AUTO_TICK` (5 percenként – esedékes részletek, lejárt bérlés/tesztvezetés), `AUTO_DAILY` (02:00 – állami kutak napi szállítása).

## 5. Integráció a meglévő rendszerekkel

| Rendszer | Kapcsolódás |
|---|---|
| Bank 2.0 | A banki `AUTOHITEL` termék (jármű-fedezettel) változatlanul használható; a kereskedési részletfizetés külön, jármű-terheléssel (`finance_lock`). |
| Piactér (P2P) | Terhelt jármű nem hirdethető; átruházáskor (`MARKET_SALE`, `GIFT`, `TRADE_IN`, `USED_PURCHASE`) terhelt jármű elutasítva; minden tulajdonosváltásnál a régi kulcsok érvényüket vesztik, az új tulajdonos mesterkulcsot kap (`AssetsCore.ownership`). |
| Közlekedési hatóság | A műszaki vizsga alkotóelem-küszöböket is ellenőriz (fék ≥ 40, gumi ≥ 30, motor ≥ 30, karosszéria ≥ 35, összállapot ≥ 40); forgalomból kivont jármű nem vizsgáztatható. |
| Rendőrség | Körözött jármű nem bontható; lefoglalt / visszavett jármű telemetriája elutasítva. Az ANPR, a lefoglalás és a körözés ugyanazt a `vehicles` sort használja. |
| Munkaerő (CORE 9.0) | Autószerelő-munkalap új munkafajtákkal (olajcsere, gumi, fék, motor, váltó, karosszéria, festés, mosás, akku, tuning, felni, belső); alkatrész nélkül nem zárható. NPC-taxi kapu a keresleti generátorban. |
| Termelés / logisztika | Új `DIZEL` cikk és `FINOMITAS_DIZEL` recept; a játékos-kutak a cég saját `FUEL` telephelyének készletéből értékesítenek; alkatrészek NPC-importból (`IMP_*`) a B2B-beszerzésen át. |
| FiveM-előnézet | Tankolás a kúthoz rendelt Energy-állomáson (valódi készlet, dinamikus ár); a szerveroldalon mért távolság egész km-enként telemetriaként; kulcsos járműhasználat. |

## 6. Ami nem része a 10.0-nak

Valódi járműmodellek és textúrák (CORE 11.0); GTA VI adapter (nincs nyilvános API); a fizikai hatás a játékban (tuning-teljesítmény, sérülésmodell) – a platformadapter feladata; lásd [`GTA6_ADAPTER_IGENY_10.0.md`](GTA6_ADAPTER_IGENY_10.0.md).
