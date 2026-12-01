# NEMESIS RP – FiveM-tesztszerver telepítése (kezdőknek)

> **Mi ez?** A NEMESIS első játszható előnézete GTA V alatt, FiveM-en. A FiveM **csak fejlesztői tesztplatform** – a végcél továbbra is a GTA VI. A szerver **privát**: alapból csak a saját gépedről (vagy a helyi hálózatodról) lehet rá csatlakozni.
>
> A NEMESIS-adatok (pénz, karakter, jármű, tárgy, munka) **ugyanabból a Core Engine-ből** jönnek, mint a weboldalon. Nincs külön ESX / QBCore gazdaság. A FiveM-teszt **külön adatbázist** használ, így a jövőbeli éles játékosok adataihoz nem fér hozzá.

## 0. Mit kell előre tudni?

| Kell | Honnan |
|---|---|
| Windows 10/11 (vagy Linux) gép, amin a GTA V fut | – |
| **Eredeti GTA V** (Steam / Rockstar / Epic) + **FiveM kliens** | https://fivem.net |
| **FiveM licenckulcs** (ingyenes) – **neked kell igényelned**, a csomag NEM tartalmaz kulcsot | https://keymaster.fivem.net |
| **FXServer** (a FiveM szerverprogramja) | https://runtime.fivem.net/artifacts/fivem/build_server_windows/master/ |
| **cfx-server-data** (a FiveM alap-erőforrásai: spawnmanager, mapmanager, chat …) | https://github.com/citizenfx/cfx-server-data |
| Node.js 20+ és PostgreSQL 16 + Redis (a NEMESIS API-hoz) | lásd a NEMESIS fő README-t, vagy a `docker-compose.dev.yml`-t |

A részletes gépigény: [`FIVEM_SZERVERKOVETELMENYEK.md`](FIVEM_SZERVERKOVETELMENYEK.md).

## 1. A NEMESIS API elindítása KÜLÖN FiveM-tesztadatbázissal

A FiveM-adapter **csak** egy külön, megjelölt tesztadatbázison működik. A fő adatbázison a FiveM-végpontok semmihez nem férnek hozzá (`FIVEM_NOT_DEV_DB`).

```bash
cd NEMESIS
# 1/a – új, üres adatbázis + migrációk + jelölés + tulajdonosi fiók
OWNER_EMAIL=te@pelda.hu OWNER_PASSWORD='ErősJelszó123' bash scripts/fivem/init-dev-db.sh nemesis_fivem

# 1/b – az API indítása erre az adatbázisra, FiveM-előnézettel (külön Redis-adatbázis is ajánlott)
cd apps/api
DATABASE_URL=postgresql://postgres@localhost:5432/nemesis_fivem REDIS_URL=redis://localhost:6379/9 \
FIVEM_PREVIEW=on SCHEDULER=on node dist/main.js
```

> `FIVEM_PREVIEW=on` éles környezetben (`NODE_ENV=production`) **technikailag ki van kapcsolva**, akármit állítasz be.

## 2. Tesztfiókok és tesztadatok

1. A NEMESIS weboldalán (ugyanerre az API-ra kapcsolva) regisztrálj 1–2 tesztfiókot, fogadd el őket a tulajdonosi fiókkal (szerepkör: Játékos), és hozz létre mindegyikkel **egy karaktert**.
2. Futtasd a tesztelőkészítőt (cégek, munkaszerződések, rendőrségi kinevezés, NPC-fuvarok, tesztkeret):

```bash
API=http://127.0.0.1:3000/api DATABASE_URL=postgresql://postgres@localhost:5432/nemesis_fivem \
OWNER_LOGIN=owner OWNER_PASSWORD='ErősJelszó123' MANAGER_PASSWORD='CégvezetőJelszó1' \
DRIVERS="jatekos1:jelszo1" TRUCKERS="jatekos1:jelszo1" COPS="jatekos2:jelszo2" ROBBERS="jatekos1:jelszo1" \
node scripts/fivem/seed-dev.js
```

A kimenet kiírja a **bridge-kulcsot és -titkot** (`nbk_…`, `nbs_…`). A titkot csak egyszer mutatja meg – másold ki.
Naponta új NPC-fuvarokhoz: `node scripts/fivem/seed-dev.js --refill` (ugyanazokkal a változókkal).

## 3. Az FXServer előkészítése

1. Hozz létre egy mappát, pl. `C:\NEMESIS-FiveM\`, és másold bele a csomag `fivem/` mappájának tartalmát.
2. Töltsd le az FXServert, és csomagold ki a **`server\`** almappába (benne lesz a `FXServer.exe`).
3. A `cfx-server-data` letöltött `resources` mappájának tartalmát másold a **`resources\`** mappába (a `[nemesis]` mellé).
4. Másold és töltsd ki a konfigurációt:
   - `server.cfg.example` → **`server.cfg`** (alapból `127.0.0.1` – csak a saját géped)
   - `license.cfg.example` → **`license.cfg`** → írd be a **saját** FiveM-licenckulcsodat
   - `nemesis.cfg.example` → **`nemesis.cfg`** → `nemesis_api_url`, `nemesis_bridge_key`, `nemesis_bridge_secret`
5. Indítás: **`start-windows.bat`** (Linuxon: `./start-linux.sh`).

Sikeres indításkor a szerverkonzolon ez jelenik meg:
`[NEMESIS] Kapcsolat az API-val rendben – katalógus betöltve.`

Ha nem: az API nem fut, rossz a `nemesis_api_url`, vagy rossz a kulcs/titok (`HTTP_401`).

## 4. Csatlakozás és fiókpárosítás

1. Indítsd a FiveM klienst, nyomd meg az **F8**-at, és írd be: `connect 127.0.0.1:30120`
2. Első csatlakozáskor megjelenik a **NEMESIS – fiókpárosítás** ablak.
3. A weboldalon: **Beállítások → FiveM-párosítás → Kód kérése**. A kód **5 percig érvényes és egyszer használható**.
4. Írd be a kódot az ablakba → **Párosítás**. Ezután a fiókod a FiveM-azonosítódhoz kötődik (a szerver csak hash-t tárol), legközelebb kód nélkül lépsz be.
5. Válassz karaktert → megjelensz (első alkalommal a Légió téren, utána ott, ahol kiléptél).

## 5. Irányítás

| Gomb / parancs | Funkció |
|---|---|
| **E** | Interakció a jelölt pontokon (bank, ATM, bolt, benzinkút, autóház, garázs, telephelyek, kapitányság, kassza) |
| **F1** | Telefon (mobilbank, üzenetek, munka, járművek) |
| **I** | Táska (étel/ital elfogyasztása) |
| `/nmpos` | Szerveroldali pozíció kiírása (a koordináták kalibrálásához) |
| `/igazoltat`, `/elfog`, `/elenged`, `/birsag` | Rendőr (csak szolgálatban, a közelben lévő játékossal szemben) |

A gombokat a GTA **Beállítások → Billentyűkiosztás → FiveM** menüjében átállíthatod.

## 6. Hibaelhárítás

| Jelenség | Ok / megoldás |
|---|---|
| `FIVEM_NOT_DEV_DB` | Az API nem a megjelölt FiveM-tesztadatbázisra fut. Futtasd az `init-dev-db.sh`-t, és arra indítsd az API-t. |
| `FIVEM_DISABLED` | Hiányzik a `FIVEM_PREVIEW=on`, vagy `NODE_ENV=production`. |
| `HTTP_401` / „Érvénytelen aláírás” | Rossz `nemesis_bridge_key` / `nemesis_bridge_secret`, vagy a gépek órája > 5 percet tér el. |
| „OneSync nincs bekapcsolva” | A `server.cfg`-ben legyen `set onesync on`. |
| „Már van aktív játékmenet” | Ugyanazzal a fiókkal már bent vagy (vagy 90 mp-en belül léptél ki). Várj, vagy lépj ki a másik helyről. |
| A pont nem reagál / „Még nem vagy a célponton” | A GTA V-koordináták kalibrálandók: állj a helyre, `/nmpos`, és javítsd a katalógust (`FIVEM_CATALOG_FILE`, lásd `FIVEM_ADAPTER.md`). |

## 7. Amit ez a csomag NEM tartalmaz

- FiveM-licenckulcsot (neked kell igényelned), FXServert és `cfx-server-data`-t (letöltendők).
- Saját 3D-modellt, textúrát, magyar rendőrségi fényezést vagy logót – csak GTA V alapjárművek, alapszín és rendszámszöveg (licencelt eszköz nélkül).
- ESX / QBCore rendszert.
