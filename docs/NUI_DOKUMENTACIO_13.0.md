# NEMESIS Player Experience 1.0 – NUI-dokumentáció (CORE 13.0-dev)

> **Állapot:** fejlesztői változat. A felület böngészős előnézetben, valódi API-adatokkal ellenőrizve; **valódi GTA V FiveM-kliensben még NINCS kipróbálva**. A böngészős előnézet NEM játékteszt. Az első játékbeli próbához: `FIVEM_ELFOGADASI_UTMUTATO_13.0.md`.

## 1. Felépítés

```
NUI (html/js)  ──fetch(NUI-callback)──▶  client/main.lua  ──RPC──▶  nemesis-bridge (szerver)  ──HMAC-aláírt `action`──▶  NEMESIS API
                                                                         ▲ nemesis-ui/server/main.lua: célpont, pozíció, engedélylista
```

* **Erőforrás:** `fivem/resources/[nemesis-ui]/nemesis-ui` (verzió 13.0.0-dev). `provide 'nemesis-hud'` – **a régi `nemesis-hud` és `nemesis-character` helyett fut, a kettő ne induljon egyszerre** (ld. migrációs útmutató).
* **A kliens semmit nem dönt el.** A NUI csak műveletnevet és paramétereket küld. Pénzt, tárgyat, tulajdont, jogosultságot, pozíciót, célpontot a szerver ellenőriz; a karakterazonosítót mindig a FiveM-munkamenetből veszi (a kliens által küldött `characterId` felülíródik).
* **Egyetlen üzleti logika.** A `ui.call` adapterművelet a `apps/api/src/fivem/ui-ops.ts` engedélylistájából oldja fel a **meglévő** API-végpontot, és a játékos saját jogosultságával hívja meg (rövid életű, a FiveM-munkamenethez kötött API-munkamenettel, amelyet a munkamenet vége visszavon). Új pénz- vagy karakterrendszer nincs.
* **Helyhez kötött műveletek** (bankfiók/ATM, bolti vásárlás, tankolás, épülethasználat, rendőri intézkedés, tárgyátadás) a meglévő, pozíciót ellenőrző adapterműveleteken mennek (`ADAPTER_OPS`), a pozíciót a FiveM-szerver olvassa ki – nem a NUI.

### 1.1 Biztonsági szabályok a `ui.call`-ban

| Szabály | Hol |
|---|---|
| Csak engedélylistás művelet (≈110 db); ismeretlen → `UI_OP_UNKNOWN` + megjelölés (`fivem_flags`) | `fivem.service.ts › uiCall` |
| Útvonal-paraméter `^[A-Za-z0-9_-]{1,64}$` (path traversal ellen) | `UI_PARAM` |
| `characterId` / `character` / `cid` a kérésből törölve, a munkamenet karaktere kerül be | `uiCall` |
| Idempotencia-kulcs felülírva: `nui:<kliens>:<actionId>`; ugyanaz az actionId → ugyanaz az eredmény | `action()` + `fivem_actions` |
| Olvasási (GET) kérés nem ír műveletnaplót; írás igen | `action()` |
| Felületi kéréskorlát: 40 kérés / 5 mp / munkamenet → `UI_RATE` | `uiCall` |
| Karakterválasztás előtt csak `char.list`, `char.create`, `me` | `PRE_CHAR_OPS` |
| Tárgyátadás (`inv.give`): célpont aktív munkamenete, friss (≤30 mp) szerveroldali pozíció, ≤5 m, ≤3 m magasság | `requireNear` |
| Tárolók közti mozgatás (`inv.transfer`): a `to` mező eltávolítva (nem lehet vele másnak adni) | `strip` |
| 112-hívás helye: a szerver adja (a hitelesített pozícióhoz legközelebbi leképezett magyar hely) | `mapPosOf` |
| Admin- és szakmai műveletek: a meglévő végpont jogosultság-ellenőrzése dönt (játékosként 403) | meglévő guardok |

## 2. Felületek

| Felület | Fájl | Billentyű (config.lua) | Adatforrás |
|---|---|---|---|
| Betöltőképernyő | `html/loading.html` | – | FiveM `loadProgress` + szerver `handover` (API-állapot, motorverzió, online játékosok, szabályok, frissítések) |
| Karakterválasztó | `js/chars.js` | csatlakozáskor | `connect` karakterlista; `char.create`; spawn: `select` (utolsó mentett pozíció vagy érkezési pont) |
| HUD 2.0 | `js/hud.js` | F7: HUD-szerkesztő | pénz (`hud.money`), életállapot (`hud.vitals`), munka (`hud.work`), telefon (`phone.home`); játékállapot a klienstől (életerő, állóképesség, hely, idő, beszéd) |
| Jármű-műszerfal | `js/hud.js` | járműben | sebesség, fokozat, fordulatszám, motor- és karosszériaállapot a klienstől (megjelenítés); üzemanyag és km-óra a szervertől |
| Telefon 2.0 (17 alkalmazás) | `js/phone.js` | F1 | ld. 3. pont |
| Táska / tárgyak | `js/inv.js` | I | `inv.view`, `inv.transfer`, `inv.give`, `item.use`, `biz.view` (céges raktár), `police.assets` (szolgálati felszerelés) |
| Interakciós menü | `js/interact.js` | E | a FiveM-szerver által azonosított közeli pont / jármű / játékos |
| Szakmai felületek (16) | `js/panels.js` | F6 | ld. 4. pont |

### 2.1 HUD 2.0
* Elemek: készpénz, bankszámla, életerő, éhség, szomjúság, energia, fáradtság, állóképesség, magyar helynév (a `hu.world` helyekből), játékidő, kommunikációs állapot (beszéd/rádió jelzés – hang csak ellenőrzött hangszolgáltatással), aktív munka, értesítések.
* Járműben: digitális sebességmérő, fokozat, fordulatszám, üzemanyag vagy EV-töltöttség, biztonsági öv (B), motorállapot, sérülés, km-óra.
* Testreszabás (F7): méret, helyzet (húzással), átlátszóság, látható elemek, 3 előbeállítás; tárolás: a NUI `localStorage` (`nemesis.hud.v2`) – **csak megjelenítési beállítás**, semmilyen játékadatot nem tárol.

### 2.2 Fókusz és bezárás
* Egyszerre egy fókuszt kérő felület; a `UI`-verem bezáráskor visszaadja a játék vezérlését (`SetNuiFocus(false,false)`).
* Escape minden felületet bezár; a `focus`/`close` NUI-visszahívás a Lua-oldalon is feloldja a fókuszt (akkor is, ha a NUI hibára fut).
* Megszakadt kapcsolat: a HUD „kapcsolat megszakadt” ablakot mutat; újracsatlakozás gomb; megszakadás alatt nincs pénz- vagy tárgymozgás.

## 3. Telefon 2.0 – alkalmazások

Telefon · Üzenetek · Névjegyek · Mobilbank · Térkép · Taxi · Autómentő · Álláskereső · Fuvarbörze · Piactér · Ügyfélkapu · Segélyhívó · Hírek · Vállalkozások · Járműveim · Ingatlanjaim · Beállítások.

* Csak virtuális **NMS-ddd-dddd** hívószámok; valódi telefonszám nincs és nem alakul át.
* Szigorú IC/OOC: a telefon csak IC adatot lát (hívószám, névjegynév) – felhasználónév, e-mail, Connect-profil soha. A `ui-ops` listán nincs Connect- vagy OOC-végpont (teszt ellenőrzi).
* Hanghívás: csak ha a tulajdonos bekapcsolta és van beállított hangszolgáltatás – alapból „nem elérhető” (meglévő viselkedés).
* Mobilbanki átutalás: a meglévő `/life/phone/bank/transfer` végpont, főkönyvi tétellel; idempotens.

## 4. Szakmai felületek (`Panels.open(id)`)

| id | Felület | Fő műveletek |
|---|---|---|
| `mdt` | Rendőrségi MDT | `police.me`, `police.patrol`, `police.patrol.status`, `police.wanted`, `police.actions`, `police.list` |
| `mento` | Mentőszolgálat | `ems.board`, `ems.accept`, `ems.queue` |
| `diszpecser` | Diszpécser | `dispatch.board`, `dispatch.status`, `dispatch.mine` |
| `munka` | Munkavégzési panel | `work.me`, `work.board`, `work.tasks`, `work.claim`, `work.shift.start/end` |
| `taxi` | Taxis felület | `taxi.rides`, `taxi.availability` |
| `fuvar` | Kamionos fuvarlista | `freight.list`, `parcels` |
| `szerviz` | Autószerelői diagnosztika | `service.history` |
| `autohaz` | Autókereskedés | `auto.catalog`, `auto.used` (vásárlás a kereskedésben, helyhez kötött) |
| `tankolas` | Tankolás | `auto.stations`; maga a tankolás: interakció (E) → `fuel.buy` adapter |
| `atm` | Bankautomata | `bank.summary`; készpénzmozgás: interakció (E) → `bank.*` adapter |
| `bolt` | Bolti vásárlás | `shop.list`; vásárlás: interakció (E) → `shop.buy` adapter |
| `ingatlan` | Ingatlankezelés | `prop.mine`, `housing`, `prop.leases`, `prop.lease.pay`, `housing.storage` |
| `ruha` | Ruházati menü | `clothing`, `clothing.equip/unequip/outfit` |
| `borton` | Börtönélet | `prison.me` |
| `bunozes` | Virtuális bűnözési minijátékok | `crime.runs`, `crime.defs` (fiktív, játékbeli események; a szakaszokat a szerver értékeli) |
| `admin` | Adminisztrátori felület | `admin.dashboard`, `admin.users`, `admin.fivem` (csak megfelelő jogosultsággal jelenik meg; a végpont is ellenőrzi) |

## 5. Böngészős előnézet (NEM játékteszt)

```
bash /tmp/up.sh          # PG/Redis/API 3000 + dev-proxy 8080 (helyi fejlesztés)
megnyitás: http://localhost:8080/nui/
```
* A `preview.js` csak böngészőben töltődik be (`IS_FIVEM=false`), a FiveM `files` listájában nincs.
* Saját NEMESIS-fiókkal kell belépni; a felület a **valódi API** meglévő végpontjait hívja ugyanazzal az engedélylistával (`GET /api/fivem/ui-ops`).
* A játékállapot (sebesség, hely, idő, életerő) **SZIMULÁLT**, a képernyőn jelölve. A pozícióhoz kötött műveletek „CSAK_JATEKBAN” választ adnak.
* Vezérlőpult: felületek megnyitása, járműben/kívül, kapcsolat megszakítása (hálózati hiba szimulálása), kijelentkezés.

## 6. Ismert korlátok
* Csomagtartó- és ingatlantároló-közelséget a szerver **nem** kényszeríti ki, csak a felület kínálja fel közelben (a meglévő végpont a tulajdonjogot/kulcsot ellenőrzi). Ld. `ISMERT_HIBAK_12.1_13.0.md`.
* A `ui.call` a saját HTTP-kiszolgálót hívja loopbackon: az IP-alapú korlátok szempontjából minden NUI-kérés 127.0.0.1-ről jön (a NUI-ra külön munkamenetenkénti korlát van).
* A telefon és egyes panelek mezőnevei több API-válaszformát is elfogadnak; ahol a válasz más szerkezetű, a felület üres listát mutat (hibát nem). Valódi játékbeli próbán ellenőrizendő.
* A jármű-műszerfal számai (sebesség, fordulatszám, sérülés) a GTA V kliens natívjaiból jönnek, csak megjelenítésre; FiveM-ben még nincs kipróbálva.
