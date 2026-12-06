# Ismert hibák és korlátok – CORE 11.0

> A 10.0-s lista (`ISMERT_HIBAK_10.0.md`) nyitott pontjai érvényesek, ha itt nincs másként jelölve. **A rendszer nem élesíthető.**

## Nyitott ellenőrzési feltételek
Valódi FiveM-kliens · Docker-telepítés · LiveKit · ClamAV · push-szolgáltatások · böngészőkompatibilitás (csak Chromium) · célgépes terhelés · külső biztonsági audit.

## A 10.0-s lista lezárt / módosult pontjai
| 10.0 # | Állapot 11.0-ban |
|---|---|
| 5 (Csepel, Rába nevek) | **lezárva** – fiktív márkákra cserélve, a kódok, tulajdonjog és szerződések változatlanok |
| 7 (fix biztosítási napidíj) | **lezárva** – értékarányos KGFB + casco csomagok, bonus-malus (`ins_pricing_mode=1`) |
| 13 (nem pénzügyi p95) | **nyitott** – 1131 ms a megnőtt fejlesztői adatbázison (azonos adaton a 10.0-s kód 8,9 s); `TELJESITMENY_11.0.md` |
| 14 (kutak N+1) | **lezárva** – 3 lekérdezés + 5 s gyorsítótár |
| 15 (bányászat kimerül) | **lezárva** – változó hozam, regenerációs szorzó, új lelőhelyek, keresletalapú felvásárlás; a jövedelmet lásd `CORE101_JAVITASI_JELENTES.md` |

## Új hibák / korlátok
| # | Terület | Leírás | Súlyosság | Javaslat |
|---|---|---|---|---|
| 1 | Eszközök | Járműfestések és egyenruhák csak látványtervek (SVG/PNG), játékbeli textúra (YTD) nincs: CONCEPT_ONLY + BLOCKED_BY_TOOLS. | funkcióhiány | CodeWalker-munkafolyamat (`HU_TELEPITES_11.0.md` 5–6.) |
| 2 | Ruházat | A ruhadarab-azonosítók (component/drawable/texture) hiányoznak; a FiveM-erőforrás `verified=false` mellett nem öltöztet. | funkcióhiány | `/nemesis_outfit_capture` fejlesztői szerveren |
| 3 | Rendszám | A `vehshare` rendszámtextúrák neve (`plate01…05`, `yankton_plate`) és indexe dokumentált, de kliensben nem ellenőrzött; a csere minden járművön globális. | közepes | valódi klienses teszt |
| 4 | Rendszám | GTA V rendszám legfeljebb 8 karakter; az „NB” ország-csík csak a háttérkép része, a szöveg nem tartalmazza. | alacsony | – |
| 5 | Jármű | Csuklós busz (`IKARON_CSUKLOS`) – nincs megfelelő GTA V modell: NEM_ELERHETO_MODELL, nem vásárolható/nem hívható le. | – | saját modell licenccel vagy GTA VI |
| 6 | Márkanevek | Webes előkeresés (nem jogi védjegykutatás): **VOLTERA** – létező amerikai EV-töltőinfrastruktúra cég ugyanabban az ágazatban; **IKARON** hangzásban az Ikarus nevére emlékeztet; CSEPRA, RÁDON valós márkát idézhet; PANNOR közeli „Panor Corp.” járműlámpa-védjeggyel. | jogi felülvizsgálat | VOLTERA és IKARON lecserélése javasolt végleges használat előtt |
| 7 | Eszközök | Az eszközellenőrzés a teljes fájlt olvassa (SHA-256); 81 eszköz ~3,2 MB → gyors, de nagy YTD-csomagoknál háttérfeladatba kell tenni. | alacsony | aszinkron ellenőrzés |
| 8 | Biztosítás | A bonus-malus kárszáma a 365 napos fizetett kárigényekből + nem tulajdonosi ≥3 súlyosságú balesetekből számol; vétlen balesetet a rendszer nem különböztet meg. | közepes | rendőrségi vétkességi döntés bekötése |
| 9 | Bányászat | A NPC nyersanyag-felvásárlás alapáron vesz, napi darabszám-korláttal; ha a kereslet nem fogy, a `res_stock_ceiling` miatt a kitermelés megáll (STOCK_FULL) – szándékos, de a játékosnak érthetően kell jelezni. | alacsony | UI-jelzés |
| 10 | Szimuláció | A szimulátor az aktív bányászórát feladatonként 45 percnek veszi (modellfeltevés); valódi mérés a FiveM-kliensben kell. | – | klienses időmérés |
| 11 | Showroom | A fejlesztői bemutatóhely koordinátái (LSIA) kliensben nem ellenőrzöttek. | alacsony | valódi kliens |
| 13 | Teljesítmény | Terhelés alatt p95 > 1 s: police.fine, uw.groups, life.ix.complete, wf.me, police.me, prison.me, connect.bootstrap. | közepes | célgépes mérés után célzott optimalizálás |
| 14 | Tesztkörnyezet | A FiveM-előnézeti adatbázis tesztfiókjai nincsenek `is_test`-ként jelölve; a harness név szerint állítja vissza őket. | alacsony | jelölés új migrációval |
| 12 | Web | A katalógus képei lusta betöltésűek; nagyon lassú hálózaton a márkalogók később jelennek meg. | alacsony | – |
