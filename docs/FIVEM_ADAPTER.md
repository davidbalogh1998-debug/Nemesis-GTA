# NEMESIS CORE 9.5 – FiveM-adapter (műszaki leírás)

> Fejlesztői tesztadapter. A FiveM nem a végcél (GTA VI); a CORE platformfüggetlen marad. Nincs ESX/QBCore gazdaság- vagy karakterrendszer.

## 1. Felépítés

```
 FiveM kliens (játékos gépe)          FXServer (privát)                       NEMESIS Core Engine API          PostgreSQL
 ┌────────────────────────┐   esemény  ┌──────────────────────────────┐ HMAC  ┌─────────────────────────────┐  ┌──────────────┐
 │ NUI (HUD, telefon, …)  │──────────▶ │ nemesis-bridge (Lua szerver) │──────▶│ /api/fivem/v1/* (FivemModule)│─▶│ nemesis_fivem│
 │ kliens-Lua: csak kérés │ ◀────────── │ + 11 funkcióerőforrás        │◀──────│ meglévő szolgáltatások      │  │ (megjelölt)  │
 └────────────────────────┘  megjelenít └──────────────────────────────┘ JSON  └─────────────────────────────┘  └──────────────┘
```

- A **kliens** soha nem kap titkot, API-kulcsot vagy adatbázis-hozzáférést. Csak kérést küld (`nemesis:rpc`, erőforrás-események) és megjelenít.
- A **szerver** (FXServer) minden kéréshez maga olvassa ki a pozíciót (OneSync: `GetEntityCoords(GetPlayerPed(src))`), a járművet (`GetVehiclePedIsIn`) és a célszemély pozícióját. Ezeket csatolja a kéréshez.
- Az **API** dönt: munkamenet, jogosultság, pozíció-hihetőség, helyszín-közelség, minimális idő, idempotencia. A pénz, tárgy, tulajdon és munkateljesítés **kizárólag a meglévő szolgáltatásokon** (főkönyv, Job Engine, Interaction Engine, rendőrségi modul) át változik, a párosított NEMESIS-fiók nevében.

## 2. Bekapcsolás és védőkorlátok

| Feltétel | Hiba, ha nem teljesül |
|---|---|
| `FIVEM_PREVIEW=on` és nem éles környezet (`NODE_ENV≠production`) | `FIVEM_DISABLED` |
| Az adatbázisban van `fivem_dev_db` jelölő (csak `scripts/fivem/init-dev-db.sh` írja) | `FIVEM_NOT_DEV_DB` |
| `FIVEM_DEV` módú bridge-kliens, érvényes HMAC-aláírás, ±300 mp időbélyeg | `401 BRIDGE_*`, `FIVEM_CLIENT_REQUIRED` |
| A FiveM-kliens nem használhatja az általános `/api/bridge/v1/events` végpontot | `FIVEM_USE_ADAPTER` |

## 3. Hitelesítés (szerver → API)

Azonos a Game Bridge v1-gyel: `X-Bridge-Key`, `X-Bridge-Timestamp` (unix mp), `X-Bridge-Signature = hex(HMAC-SHA256(hex(SHA-256(titok)), "<ts>.<nyers törzs>"))`.
A FiveM-oldali Lua-implementáció: `nemesis-bridge/server/sha256.lua` (tiszta Lua 5.4; Python `hashlib`/`hmac` referenciával ellenőrizve).
A titok szerveroldali convar (`set nemesis_bridge_secret …`, **nem** `setr`), így nem replikálódik a kliensekre.

## 4. Végpontok

### Webes (felhasználói JWT)
| Végpont | Leírás |
|---|---|
| `GET /api/fivem/link` | párosítás és aktív munkamenet állapota |
| `POST /api/fivem/pair-code` | rövid élettartamú (alap 300 mp), egyszer használatos kód; csak whitelistes fiók; 5 kód / 10 perc; az előző fel nem használt kód érvénytelen |
| `POST /api/fivem/unlink` | párosítás bontása, aktív munkamenet lezárása |
| `GET /api/owner/fivem/overview` | tulajdonosi nézet: munkamenetek, jelzések (`fivem_flags`), műveletstatisztika |

### Szerver–szerver (HMAC, `POST`)
| Végpont | Törzs | Leírás |
|---|---|---|
| `fivem/v1/info` | – | katalógus (pontok, taxi- és kamionpontok, járműmegfeleltetés) – titokmentes |
| `fivem/v1/connect` | `{identifier, src, probe?}` | `probe:true`: csatlakozási előellenőrzés (párosítva? whitelist? tiltás? aktív munkamenet?) munkamenet nélkül; különben munkamenetet nyit és karakterlistát ad |
| `fivem/v1/pair` | `{identifier, code, src, open?}` | párosítás; 5 hibás kód / 15 perc után `PAIR_LOCKED`; `open:false`: munkamenet nélkül |
| `fivem/v1/select` | `{sessionId, characterId}` | karakterválasztás (csak saját, aktív, máshol nem használt karakter); spawnpont = utolsó mentett pozíció vagy az érkezési pont; teljes állapot |
| `fivem/v1/heartbeat` | `{sessionId, pos, vehicle?{id}}` | szerveroldali pozíció (hihetőség-ellenőrzéssel), műszak-aktivitás percenként, **üzemanyag-fogyasztás a szerver által mért távolságból**, HUD-állapot |
| `fivem/v1/end` | `{sessionId, pos?, reason}` | kilépés; pozíció mentése (ha hihető); kiadott járművek felszabadítása |
| `fivem/v1/action` | `{sessionId, actionId, action, pos?, data}` | egységes, **idempotens** műveletkezelő (`(kliens, actionId)` egyedi; ismétlés = ugyanaz az eredmény) |

### Műveletek (`action`)

| Művelet | Helyszín (szerveroldali pozíció) | Meglévő szolgáltatás |
|---|---|---|
| `state`, `bank.summary`, `bank.transfer` | – | EconomyService |
| `bank.deposit` / `bank.withdraw` | BANK / BANK, ATM | EconomyService.move |
| `inventory`, `item.use` | – | InventoryService, FoodService |
| `shop.list`, `shop.buy` (Étel, Ital, Egészség) | GROCERY | InventoryService.shopBuy |
| `phone.state`, `phone.messages`, `phone.send` | – | PhoneService |
| `vehicle.models`, `vehicle.buy` | DEALER | VehiclesService.buyFromDealer (katalógusár) |
| `vehicle.list`, `vehicle.spawn`, `vehicle.store` | GARAGE / DEALER / VEH_SPAWN | vehicles + `fivem_vehicle_state` (csak kiadás és üzemanyagszint) |
| `fuel.buy` | FUEL + a jármű a kútnál | LedgerService (karakter → kincstár) |
| `duty.start` / `duty.end` (TAXI, TRUCK) | TAXI_DEPOT / TRUCK_DEPOT | JobEngine.shiftStart + presence, TransportService.taxiAvailability |
| `job.board`, `job.claim`, `job.progress`, `job.mine` | útvonalpontok | JobEngine (claim, adapterEvent, advance), NPC-kereslet letétje |
| `crime.start`, `crime.step`, `crime.guess`, `crime.submit`, `crime.view`, `crime.mine` | ROBBERY; menekülés ≥ `fivem_escape_m` | CrimeService (BOLTRABLAS: fiktív kódfejtő) |
| `police.duty` | POLICE | InstitutionsService.dutyStart/End |
| `police.idcheck` / `police.arrest` / `police.release` / `police.fine` | célszemély ≤ 6 / 4 / – / 8 m | CustodyService, TrafficService.fine |

## 5. Szerveroldali ellenőrzések

- **Pozíció-hihetőség:** az új pozíció és a munkamenet előző pozíciója közti távolság ≤ `fivem_max_speed_ms` × eltelt idő + 30 m (spawn után 20 mp türelem). Ha nem: a pozíciót nem menti, a műveletet elutasítja (`POS_IMPLAUSIBLE`), és `fivem_flags`-be ír.
- **Helyszín:** a katalógus pontjától mért 2D-távolság ≤ sugár, magasságeltérés < 12 m.
- **Munka:** a felvételi/leadási pont a szerver által adott útvonalból jön (a feladat azonosítójából), a teljesítéshez a két pont közti távolság / max. sebesség minimális idő, és a Job Engine `minSeconds` szabálya kell. A teljesítést `GAME_BRIDGE` forrással a Job Engine igazolja (`verified_by = ADAPTER`), a kifizetés az NPC-letétből megy egyszer.
- **Kamion:** a művelethez a kiadott munkajárműben kell ülni (az FXServer a hálózati azonosító alapján ellenőrzi).
- **Üzemanyag:** a kliens nem adhat meg szintet; a fogyasztást a szerver számolja (távolság × fogyasztás), tankolni csak fizetve lehet; tele tanknál `TANK_FULL`.
- **Rendőrség:** mindkét pozíciót a szerver olvassa ki; a célszemély munkamenete is hihetőség-ellenőrzésen megy át.
- **Munkamenet:** egy fiók – egy aktív munkamenet (`fivem_sessions_one_active`); idegen FXServer nem használhatja (`SESSION_FOREIGN`, jelzés).

## 6. Katalógus (GTA V tesztkatalógus)

`apps/api/src/fivem/fivem.catalog.ts` – **külön a GTA VI magyar térképtől**. Felülírható kódmódosítás nélkül: `FIVEM_CATALOG_FILE=/út/katalogus.json` (`{ points, taxi, truck }`, minden pont: `code, kind, label, street, x, y, z, r`).
A koordináták a GTA V alaptérkép közismert pontjai – **kalibrálandók** a valódi kliensben (`/nmpos`).
A játékbeli feliratok (blipnevek, menücímek) és a rendszámszöveg **nem** webes katalógusbejegyzések. Rendszám: a NEMESIS „AB CD-123” formátum a GTA 8 karakteres tábláján szóköz nélkül: „ABCD-123”.

## 7. Adatbázis (0036)

`fivem_dev_db` (jelölő), `fivem_pair_codes` (csak hash), `fivem_pair_attempts`, `fivem_links` (az azonosító csak SHA-256 hash), `fivem_sessions`, `fivem_char_state` (utolsó pozíció), `fivem_vehicle_state` (csak üzemanyag és kiadás – a jármű, tulajdon, rendszám a `vehicles` táblában), `fivem_job_routes`, `fivem_actions` (idempotencia + napló), `fivem_flags` (gyanús események).

## 8. FXServer-erőforrások

| Erőforrás | Szerepe |
|---|---|
| `nemesis-bridge` | aláírt API-kapcsolat, csatlakozás + párosítás (Adaptive Card), munkamenet, szívverés (15 mp), RPC, ráta-korlát (12 kérés / 3 mp), `/nmpos` |
| `nemesis-hud` | NUI: betöltőképernyő, HUD (valódi egyenleg és életjel), sebességmérő, üzemanyag, értesítések, menük, beviteli ablak, telefon, táska, kódfejtő; blipek és interakciós pontok |
| `nemesis-character` | karakterválasztás, spawn (spawnmanager, automatikus spawn kikapcsolva) |
| `nemesis-inventory`, `nemesis-phone`, `nemesis-bank` | táska és bolt, IC telefon, bank/ATM/mobilbank |
| `nemesis-vehicles` | autóház, kiadás/leadás szerveroldali járművel (`CreateVehicleServerSetter`) |
| `nemesis-fuel-preview` | **teszt** üzemanyag (nem végleges járműrendszer) |
| `nemesis-taxi`, `nemesis-trucking` | műszak, munkajármű, útvonal, teljesítés |
| `nemesis-robbery-preview` | fiktív esemény (videojátékos kódfejtő) |
| `nemesis-police-preview` | szolgálat, igazoltatás, elfogás, virtuális bírság, riasztás |

Csak hivatalosan dokumentált FiveM-natívok és a `cfx-server-data` alap-erőforrásai (spawnmanager, mapmanager, sessionmanager, hardcap, chat).
