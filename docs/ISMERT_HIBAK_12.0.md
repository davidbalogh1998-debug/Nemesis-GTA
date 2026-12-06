# Ismert hibák és korlátok – CORE 12.0

> A 11.0-s lista (`ISMERT_HIBAK_11.0.md`) nyitott pontjai érvényesek, ha itt nincs másként jelölve. **A rendszer nem élesíthető.**

## Nyitott ellenőrzési feltételek
Valódi FiveM-kliens · Docker-telepítés · LiveKit · ClamAV · push-szolgáltatások · böngésző-kompatibilitás (csak Chromium/Playwright) · célgépes terhelés · külső biztonsági audit · márkanevek jogi ellenőrzése.

## A 11.0-s lista módosult pontjai
| 11.0 # | Állapot 12.0-ban |
|---|---|
| 6 (VOLTERA, IKARON névütközés) | **lezárva munkanévként** – ZENGO / VARKONY; a jogi ellenőrzés nyitott (`CORE111_JAVITASI_JELENTES.md`) |
| 13 (p95 > 1 s terhelés alatt) | **nyitott, ok azonosítva** – 300 VU-nál CPU-telítettség a 2 magos fejlesztői gépen; ugyanazon a nagy DB-n 100 VU-nál a nem pénzügyi p95 35 ms. Két lassú lekérdezés indexelve (0048). `TELJESITMENY_12.0.md` |
| 14 (FiveM tesztfiókok jelölése) | **részben** – a harness indításkor visszaállítja a tesztfiókok jogosítványát/büntetőpontjait; az `is_test` jelölés továbbra sem teljes |

## Új hibák / korlátok
| # | Terület | Leírás | Súlyosság | Javaslat |
|---|---|---|---|---|
| 1 | FiveM | A 19 FiveM-leképezés (demóterület) koordinátái a meglévő FiveM-katalóguspontokból (RENDORSEG, BANK_LEGIO, KUT_GROVE, ABC_INNOCENCE, TAXI_TELEP) és ezek környezetéből származnak, `verified=false`; kliensben nem mértük. A táblák magassága/iránya eltérhet. | közepes | `/nmpos` kalibráció valódi kliensben (`FIVEM_KLIENS_TESZTLISTA_12.0.md` D) |
| 2 | FiveM | A táblák és reklámok `DrawMarker` (9-es típus) textúrázott lapok, nem valódi épületfelirat-objektumok: minden képkockában rajzolódnak, távolságkorláttal. Valódi decal/objektum YDR-t igényelne. | alacsony | YDR CodeWalkerrel (BLOCKED_BY_TOOLS) |
| 3 | Grafika | YTD/YDR nem készült; a konverziós munkafolyamat DDS-ig fut (5–7. lépés BLOCKED_BY_TOOLS). | funkcióhiány | Windows + CodeWalker |
| 4 | Világ | Az irányítószámok és házszámok virtuálisak (kerület/település alapján generáltak), nem a valós magyar rendszer másolatai. | – | szándékos |
| 5 | Világ | Az 52 eredeti (GTA) név csak a meglévő magyar térkép forrásadataiból jön; a többi helyszínnél nincs ellenőrzött eredeti név. | alacsony | bővítés ellenőrzött forrásból |
| 6 | Világ | Az épületek 72-ből csak egy részénél (dev DB: 28, friss DB: 11) van kapcsolat a meglévő `map_locations` helyszínnel – a többi a magyar térképen önálló pont. | alacsony | Világszerkesztőben összekötés |
| 7 | Világszerkesztő | A térképen az azonos koordinátájú jelölők (épület + interakciós pont) egymást takarják; a réteg kikapcsolásával érhető el az alsó. | alacsony | jelölő-csoportosítás |
| 8 | Világszerkesztő | Az importált világ vázlatként kerül be; a nagy (több ezer elemes) importot egy tranzakcióban dolgozza fel, 8 MB-os törzslimittel. | alacsony | háttérfeladat nagy importhoz |
| 9 | Mérés | A terhelésgenerátor a nem várt hibák részletét nem naplózza (a 12.0 nagy-DB-s első futásban 1 hiba, okát nem tudjuk; a megismételt futásban 0). | alacsony | hibarészletek naplózása a `life.ts`-ben |
| 10 | Reklám | A FiveM-ben a 33 felületből 3 jelenik meg (demóterület); a többi csak weben. A díj nem függ a tényleges láthatóságtól. | – | szándékos (`game_display`) |
| 11 | Arculat | A cég saját arculata (név, színek, szlogen) moderáció után a weben jelenik meg; saját logó feltöltése nincs (biztonsági okból). | – | moderált feltöltés később |
| 12 | Teljesítmény | A pénzügyi írás a hash-lánc miatt soros; nagy terhelésnél ez korlátozza az átbocsátást. | közepes | célgépes mérés, a soros szakasz rövidítése (integritás gyengítése nélkül) |
| 13 | Teszt | A böngészős elfogadás csak Chromiumban fut; Firefox/Safari nincs ellenőrizve. | közepes | böngészőmátrix |
| 14 | Biztonság | `npm audit`: 14 függőségi sebezhetőség (8 magas, 6 közepes; NestJS, Kysely, nodemailer, body-parser, multer stb.); a javítás főverzió-váltás. | **magas** | külön ágon frissítés + teljes regresszió élesítés előtt (`BIZTONSAGI_JELENTES_12.0.md` 5.) |
