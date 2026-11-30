# GTA VI adapterfüggőségek – CORE 9.0 WORKFORCE

> Nincs kitalált GTA VI API. A NEMESIS a Game Bridge v1 általános, aláírt eseményeit fogadja. Az alábbi listán az szerepel, amit egy **jövőbeli, hiteles játékszerver-kliensnek** jelentenie kell. Állapot mindenhol: **MOCK_ONLY**: nem működő GTA VI script, kizárólag a Mock adapterrel, teszt-fiókon tesztelve.

## 1. Új Game Bridge eseménytípusok

| Esemény | Payload | Szerveroldali hatás |
|---|---|---|
| `WORK_PRESENCE` | `{characterId, contract?}` | `PENDING_PRESENCE` → `ACTIVE` műszak (a bér innen számít) |
| `WORK_ACTIVITY` | `{characterId, minutes (1–5), activity?}` | aktív percek percvödrönként, az eltelt időnél nem több |
| `WORK_EVENT` | `{characterId, task, event, data?}` | a feladat-állapotgép adapter-only lépése (lásd alább) |
| `BUS_STOP` | `{characterId, trip, stop, boarded?}` | megálló kiszolgálva sorrendben, felszállók |

## 2. `WORK_EVENT` események szakmánként

| Szakma | Esemény → állapot | `data` | Mit kell a játéknak igazolnia |
|---|---|---|---|
| Kamionsofőr | `CARGO_LOADED` → LOADED, `CARGO_ARRIVED` → UNLOADING, `CARGO_UNLOADED` → DELIVERED | `damagePct` (0–100) | a teherautó a feladó raktárnál van és a rakomány fent van; megérkezett; lerakodva; a sérülés mértéke |
| Taxis | `TAXI_PICKUP` → PICKED_UP, `TAXI_DROPOFF` → COMPLETED | `distanceM`, `durationS` | az utas beszállt; kiszállt; a ténylegesen megtett távolság és idő (a viteldíj alapja) |
| Buszsofőr | `BUS_DEPARTED` → IN_SERVICE, `BUS_TRIP_END` → COMPLETED (+ `BUS_STOP` megállónként) | – | a jármű elindult; a megállót kiszolgálta; a járat végállomásra ért |
| Futár | `PARCEL_ARRIVED` → IN_TRANSIT | – | a futár a kézbesítési címen van (az átvételt a címzett igazolja) |
| Autómentő | `TOW_HOOKED` → HOOKED, `TOW_DROPPED` → DELIVERED | – | a jármű felvéve; a célnál (szerviz / telephely) leadva |
| Építőipar + 7 szakma | `CONSTRUCTION_WORK_DONE` → COMPLETED | – | a munkaterületen a fázis munkája elvégezve (absztrakt, a térkép nem módosul) |
| Mezőgazdaság | `FIELD_WORK_DONE` → SOWN / HARVESTED | – | a földterületen vetés / aratás elvégezve (géppel vagy kézzel) |
| Halász, bányász, erdész, hulladékgyűjtő | `RESOURCE_GATHERED` → EXTRACTED | `qty` | a lelőhelyen kitermelt mennyiség (a szerver a feladatonkénti maximumra és az elérhető készletre vágja) |
| Biztonsági őr | `SECURITY_ROUND_DONE` → COMPLETED | – | az őrjárat útvonala bejárva |
| Közútkezelő | `ROADWORK_DONE` → COMPLETED | – | az útszakaszon a munka elvégezve |
| Mentő | `EMS_ON_SCENE` → ON_SCENE, `EMS_HANDOVER` → HANDED_OVER | `hospital?` | kiérkezés; kórházi átadás |
| Tűzoltó | `FIRE_ON_SCENE` → ON_SCENE, `FIRE_CONTAINED` → CONTAINED, `FIRE_OUT` → EXTINGUISHED | – | kiérkezés; megfékezés; eloltás |

## 3. Szerver által megkövetelt tulajdonságok

- **Hitelesség:** HMAC-aláírás, időbélyeg-ablak, egyedi `eventId` (a meglévő Game Bridge v1). Éles kliens csak `mode=LIVE` lehet, kizárólag a játékszerver birtokában lévő kulccsal.
- **Ismételhetőség:** ugyanaz az esemény többször is elküldhető. A második `replayed` választ kap, és nem okoz második lépést vagy kifizetést.
- **Mért értékek:** távolság, idő, mennyiség, sérülés. A szerver korlátozza őket (plafon, sáv), de a valós mérést csak a játék adhatja.

## 4. Nyitott kérdések a hiteles adapterhez

1. Pozícióhitelesítés: a munkahely és a lelőhely térképi geometriája (a 4.0 térkép-helyszínekhez kötve) és a toleranciák.
2. Járműazonosítás: a NEMESIS rendszám és a játékbeli jármű összerendelése (a CORE 10.0 járműfizikájával együtt).
3. NPC-utas, NPC-beteg, NPC-tűz: ezek jelenleg csak szerveroldali, fiktív események. A játékbeli megjelenítés licencelt erőforrást és a játékszerver képességeit igényli.
4. Anticheat: a kliensoldali teleportálás vagy gyorsítás kiszűrése a játékszerver felelőssége. A NEMESIS a minimális szerveridőkkel csak másodlagos védelmet ad.
