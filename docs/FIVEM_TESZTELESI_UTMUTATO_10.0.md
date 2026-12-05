# FiveM tesztelési útmutató – CORE 10.0 (frissítés a 9.5-höz)

> A telepítés lépései változatlanok: [`FIVEM_TELEPITES_HU.md`](FIVEM_TELEPITES_HU.md). Ez a dokumentum azt írja le, **mit kell a 10.0-ban
> valódi FiveM-kliensen ellenőrizni**. A szimulált (Python-harness, Mock adapter) eredmények **nem** helyettesítik ezt.
> A FiveM-licenckulcsot a tulajdonos adja meg; a csomag nem tartalmaz és nem generál kulcsot.

## 0. Frissítés 9.5-ről
```bash
git checkout core-10.0-dev
cd apps/api && npm ci && npm run build
DATABASE_URL=postgresql://postgres@localhost:5432/nemesis_fivem node dist/db/migrate-cli.js   # 0038, 0039
DATABASE_URL=postgresql://postgres@localhost:5432/nemesis_fivem REDIS_URL=redis://localhost:6379/9 FIVEM_PREVIEW=on SCHEDULER=on node dist/main.js
```
Az FXServer-erőforrások (`fivem/resources/[nemesis]`) a 10.0-ban **nem változtak** – a járművekkel kapcsolatos új logika szerveroldali (API).

## 1. Mi változott a játékban
| Terület | 9.5 | 10.0 |
|---|---|---|
| Tankolás (E a benzinkútnál) | fix 620 NFt/l, csak FiveM-állapot | a kúthoz rendelt állami Energy-állomásról: valódi kútkészlet, dinamikus ár (fogyó készletnél drágább), a jármű `fuel_l` értéke is frissül |
| Vezetés | csak a FiveM-tank fogyott | a szerveroldali pozíciókülönbségből mért út egész km-enként telemetriaként a Vehicle Engine 2.0-ba: km-óra, fogyasztás, alkotóelem-kopás |
| Jármű kivétele (garázs) | csak a tulajdonos | tulajdonos **vagy** érvényes kulcs (pótkulcs, bérlés, tesztvezetés, flotta) birtokosa |
| Webes Autóközpont | – | állapot, szervizkönyv, kereskedés, finanszírozás, biztosítás, parkolás, útdíj (a web nem állíthat km-t/üzemanyagot) |

## 2. Kézi ellenőrzőlista (valódi kliens, 2 tesztfiók)
1. **Vásárlás és kulcs** – `teszt1` vegyen autót a weben (Autóközpont → Kereskedés), majd a játékban vegye ki a garázsból. Várt: sikerül; `teszt2` nem tudja kivenni (`NOT_YOUR_VEHICLE`).
2. **Pótkulcs** – `teszt1` a weben pótkulcsot ad `teszt2`-nek → `teszt2` kiveheti. Visszavonás után nem.
3. **Tankolás** – vezessen a GROVE kúthoz, E → tankolás. Várt: a fizetett összeg = liter × a weben (Garázsok és utak → Kutak) látott ár; a kút készlete csökken; a NUI-tank 100%.
4. **Dupla tankolás** – E gyorsan kétszer: legfeljebb egy terhelés (idempotens); a második `TANK_FULL`.
5. **Km és kopás** – vezessen ≥ 10 km-t. Várt: a weben az Állapot fülön a km-óra nőtt, az üzemanyag a típus fogyasztásával csökkent, a fék/gumi minimálisan kopott. *(A 9.5-ös előnézet nem olvas sérülést: ütközés után a karosszéria NEM romlik – ez GTA VI/adapter-feladat.)*
6. **Teleport-próba** – adminnal teleportálj messzire járművel: a 9.5-ös pozícióellenőrzés jelez, a km-ugrás nem kerül a km-órára (`ODOMETER_IMPLAUSIBLE` vagy pozíció-elutasítás).
7. **Kijelentkezés közben** – vezetés közben bontsd a kapcsolatot: újracsatlakozás után a km és az üzemanyag konzisztens (legfeljebb < 1 km tört rész vész el – ismert hiba).
8. **Szerviz** – szerelő karakter (műhelyszerződés, műszak, jelenlét) a weben vegye fel a fékcsere-munkalapot; alkatrész nélkül nem zárható; utána a fék 100%.
9. **Szerver-újraindítás** – az API újraindítása után a jármű állapota, kulcsai, szerződései megmaradnak.

Minden pontnál jegyezd fel: FXServer-build, kliensverzió, idő, várt/kapott eredmény, képernyőkép. A hibákat a `docs/ISMERT_HIBAK_10.0.md` formátumában rögzítsd.

## 3. Automatikus (NEM valódi kliens) ellenőrzések
| Ellenőrzés | Parancs | Utolsó eredmény (fejlesztői gép) |
|---|---|---|
| Lua-erőforrások harness (48 ellenőrzés, valódi API, szimulált FiveM-futtatókörnyezet) | `python3 scripts/fivem/harness/run_harness.py` | 48/48 (lásd `TESZTJELENTES_10.0.md`) |
| Mock adapteres e2e (CORE 9.5 + 10.0) | `npx jest test/core95.e2e.spec.ts test/core100.e2e.spec.ts` | lásd tesztjelentés |
| Böngészős elfogadás (Autóközpont) | `sh scripts/acceptance-10.0/reset.sh && node scripts/acceptance-10.0/accept.js` | 15/15 |

## 4. Ismert korlátok a FiveM-előnézetben
- Csak a GTA V alapjáték dokumentált modelljei (`platform_map.fivem`); EV-töltő, útdíjkapu, parkolózóna, sérülésolvasás nincs leképezve.
- A km-tört rész memóriában gyűlik (API-újraindításkor < 1 km/jármű elveszhet).
- A FiveM a végső célplatform (GTA VI) helyett csak tesztplatform.
