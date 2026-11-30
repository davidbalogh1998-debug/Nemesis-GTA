# Ismert hibák és korlátok – CORE ENGINE 9.0-dev (WORKFORCE)

> **A rendszer továbbra sem tekinthető élesítésre késznek.** Az A-pontok mindegyike kötelező élesítési feltétel.

## A. Élesítést blokkoló pontok

| # | Pont | Állapot |
|---|---|---|
| A1 | Helyi Docker-teszt | Ebben a környezetben nem futtatható. A 0029–0035 migrációkkal egy éles adatbázis másolatán is el kell végezni. |
| A2 | LiveKit (hang, videó, képernyőmegosztás, rendőrségi hangrádió) | Ellenőrizetlen. |
| A3 | Hiteles GTA VI játékadapter | Hiányzik. A munkák minden fizikai lépése (jelenlét, aktivitás, rakodás, kiérkezés, kitermelés, oltás …) csak Mock adapterrel, teszt-fiókon tesztelt. Élesben ezek a munkák a hiteles adapterig nem teljesíthetők. Lásd [`GTA6_FUGGOSEGEK_9.0.md`](GTA6_FUGGOSEGEK_9.0.md). |
| A4 | Hivatalos ClamAV-adatbázis | Csak EICAR-teszt. |
| A5 | Valódi push-szolgáltatók | Csak saját push-mock. |
| A6 | Böngészőkompatibilitás | Chrome (Playwright) és WebKitGTK tesztelt; Firefox, Edge, valódi Safari (macOS / iOS) és valódi mobilkészülék nem. |
| A7 | Külső biztonsági audit / behatolásteszt | Nem készült. |
| A8 | Terhelési célok | A 10 perces, 300 felhasználós mérésen a késleltetési célok **nem teljesültek**. A sértetlenségi célok teljesültek. Pontos számok: [`TELJESITMENY_9.0.md`](TELJESITMENY_9.0.md). Célgépen meg kell ismételni. |
| A9 | Gazdasági alapértékek | A szimulációkon alapulnak (rendőri RP helyett lebukási valószínűség, aktív percek modellezve). Indulás előtt tulajdonosi döntés és valós játékosadatos finomhangolás kell. Lásd [`GAZDASAGI_SZIMULACIO_9.0.md`](GAZDASAGI_SZIMULACIO_9.0.md). |

## B. Funkcionális hiányok és korlátok (CORE 9.0)

1. **Gyári munka:** a dolgozó egy futó gyártási megrendeléshez csatlakozik, és a feladat a gyártás végén zárul. A teljes gyártás + gyári munka útvonalnak nincs e2e tesztje, csak az elutasító ágnak (`ORDER_NOT_FOUND`). A gyártás időtartama a meglévő CORE 3.1 logika.
2. **Keretszerződés kiszállítása:** vezetői művelet (`salesDeliver`). A kamionos fuvar a CORE 3.1 szállítmányon keresztül külön indítható; a kettő nincs automatikusan összekötve.
3. **Munkahelyek a térképen:** a munkahely a meglévő térképi helyszín és telephely. A tulajdonosi felületen nincs külön munkahelytérkép-nézet; a térképszerkesztő a meglévő.
4. **Étterem alapanyag:** a recept-alapanyagokhoz (hús, burgonya, tojás …) nincs NPC-beszerzési forrás. Csak B2B beszerzésből, bolti vásárlásból vagy termelésből kerülnek a cég készletébe. Ezért a szimuláció nem tartalmaz éttermi életutat.
5. **Nyersanyag-értékesítés:** a kitermelt nyersanyagnak nincs automatikus NPC-felvásárlója. Bevételt csak B2B értékesítés, keretszerződés vagy NPC lakossági vásárlás (bolti árukészlet) hoz. A szimulációban a cégeredményt a készletérték-növekedéssel együtt mérjük.
6. **Közútkezelő- és őrzés-kereslet:** NPC-profilokból jön. Kevés megrendelés mellett a sok bérelt dolgozó a cégnek veszteséges; ez szándékos piaci jelzés, de a profilok alapértékei finomhangolást igényelnek.
7. **Mentő és tűzoltó:** fiktív, egyszerűsített mechanika. A beteg egészségi állapota a 4.0 / 6.0 egészségügyi rendszerrel nincs automatikusan összekötve; a kezelés esemény-nyilvántartás.
8. **NPC-építési projekt:** fix két fázis (festés, burkolás), anyag nélkül.
9. **Hírportál:** egyszerű szöveges cikk; nincs kép, nincs moderációs integráció a Connect moderációval.
10. **Ügyvédi megbízás:** az ügyszám szabad szöveg; nincs automatikus összekötés a 4.0 bírósági és a 8.0 rendőrségi ügyekkel.
11. **Jelenlét-modell a szimulációban:** a percvödrös aktivitást a szimuláció SQL-lel összesíti. A valós `WORK_ACTIVITY` eseménysűrűség (percenként egy) terhelési hatását csak a jövőbeli adapterrel lehet mérni.
12. **Böngészős elfogadás:** a Playwright-tesztben egy legördülő menü kiválasztása után a következő szövegmező kitöltése néha az első mezőbe írt. Ez automatizálási jelenség (valódi felhasználónál nem tapasztaltuk); a teszt a legördülőket utolsóként tölti ki.
13. **8.0-s örökölt pontok:** a fizikai rendőri lépések nyilvántartási szinten működnek; a bizonyíték-integritás adatbázis-szuperfelhasználó ellen nem véd stb. Lásd `ISMERT_HIBAK_8.0.md`, B pontok – változatlanok.

## C. A 9.0 fejlesztése közben talált és javított hibák

| Hiba | Javítás |
|---|---|
| Rendőrségi végpontok modulkapu nélkül (8.0) | modulkapu minden végponton (CORE 8.1) |
| A 0033 képzéseinek engedélytípusait a `character_licenses` CHECK nem engedte (a vizsga sikeres teljesítése hibára futott volna) | `0034` javító migráció |
| A munkafolyamatok készletmozgásainak okkódjait a `stock_movements` CHECK nem engedte | okkódok + `0034` |
| Céges jármű a `vehicles_one_owner` miatt nem jöhetett létre | `0034` |
| Párhuzamos, azonos kulcsú buszjegy-vásárlásnál egy fizetéshez két jegysor keletkezhetett (a terheléses teszt találta meg; pénz nem duplikálódott) | kulcszár + `0035` egyedi index (a fejlesztői adatbázison a 96 érvényesítetlen többletsor törölve); regressziós teszt |
| Késve érkező adapteresemény az igazolt feladaton `TASK_CLOSED` hibát adott visszajátszás helyett | idempotens `replayed` válasz |
| A hírcikk beküldésekor a cikk státusza nem váltott `REVIEW`-ra | javítva |
| Az éttermi kártyás fizetés nem ellenőrizte a bankkártyát és a napi limitet | a bolti vásárlással azonos szabály |
| A beállításkulcs-elnevezési szabályt egy kulcs sértette (`wf_insurance_premium_30d`) | átnevezve: `wf_insurance_premium_month` |
