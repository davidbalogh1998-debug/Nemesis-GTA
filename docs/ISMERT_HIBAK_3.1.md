# CORE ENGINE 3.1 – ismert hibák és korlátok

Súlyosság: **K** = kritikus · **J** = jelentős · **A** = alacsony · **Ko** = tudatos korlát.

## A 3.0 listájának lezárása

| 3.0 # | Leírás | Állapot a 3.1-ben |
|---|---|---|
| 1 | Docker-indítás nincs lefuttatva | **NYITVA** – a fejlesztői környezetben továbbra sem futtatható (lásd lent, 1. pont) |
| 2 | Időszakosan bukó teszt | **LEZÁRVA** – azonosítva: kapcsolat-kimerülés a párhuzamos átutalási tesztben; javítva; terhelés alatt 3/3, anélkül 12/12 futás hibátlan |
| 3 | Bolti vásárlás 13 s stresszben | **JAVÍTVA**, de nem teljesen – lásd lent, 2. pont |
| 4 | Lassú statisztika | **LEZÁRVA** – gyorsítótár, lejáratkor a régi értéket adja és a háttérben frissít; valós terhelésnél p95 26 ms |
| 5 | Forgalom nélkül csökkenő nyersanyagár | **LEZÁRVA** – forgalom nélkül nincs változás (teszttel ellenőrizve) |
| 7 | Hiteltörlesztés tőkerésze csökkenti a vállalkozási adóalapot | NYITVA (A) – változatlan |
| 15 | Első indításkori adólevonás | **LEZÁRVA** – `auto_charges_enabled` alapból 0, és bekapcsolás után is csak a következő teljes időszaktól szed |
| 16 | Bank 0 tartalékkal indul | szándékos; a tőke csak auditált `BANK_CAPITAL` tétellel kerülhet rá (adatbázis-trigger is védi) |

## Nyitott pontok

| # | Súly | Terület | Leírás | Javaslat |
|---|---|---|---|---|
| 1 | **K (folyamat)** | Infrastruktúra | **A Docker-képek letöltése, a build és az indítás nincs igazolva.** A Compose-konfiguráció érvényes (`config -q` mindkét rátéttel), de a képletöltést a fejlesztői környezet tiltja. **A 4.0 ennek lezárásáig nem indul.** | `docs/DOCKER_HELYI_TESZT.md` szerint a saját gépeden. |
| 2 | J | Teljesítmény | **Koncentrált vásárlás** (300 játékos egy boltban, kb. 1 vásárlás/mp/fő): két tiszta mérésben p95 = 859 ms, illetve 1 000,6 ms – a cél (< 1 s) nem stabilan teljesül. Fő ok: a hash-lánc miatt egyszerre csak egy tétel könyvelődhet, a zár pedig a commit végéig tart. Mellette a 2 magos gép CPU-ja telítődik, és a terhelő program is ugyanezen a gépen fut. Mért áteresztőképesség: 202–210 vásárlás/mp egyetlen boltban. | Mérés célhardveren, külön terhelőgéppel. Ha kevés: a hash-lánc pecsételése háttérfolyamatba kerülne (a tranzakciók nem várnának a globális zárra). Ez a főkönyv biztonsági modelljét érinti, ezért csak külön döntéssel. |
| 3 | J | Teljesítmény | **Stressz**, gondolkodási idő nélkül: összesített p95 ≈ 4,7 s, bolti vásárlás p99 ≈ 6,7 s. Hiba nincs, a gép CPU-ja 97%-on van. Ez a gép kapacitásán túli terhelés. | Célhardveren újramérni. |
| 4 | A | Teljesítmény | A valós terhelés p99-e ≈ 1,25 s (p95 csak 44 ms). A ritka kiugrásokat a CPU-telítettség és a Node eseményhurok-késése okozza. | – |
| 5 | A | Üzemeltetés | A dev-rátét a 3000, 5432 és 6379 portot is kiteszi a helyi gépre. Ha helyben már fut PostgreSQL vagy Redis, ütközés lesz. | `DOCKER_HELYI_TESZT.md` leírja; szükség esetén portátírás. |
| 6 | A | Üzemeltetés | **Javítva a 3.1 lezárásakor:** a `./nemesis.sh dev psql -c "…"` eddig eldobta a lekérdezést, és interaktív psql-t nyitott, amitől a füstteszt megakadt volna. Most minden paraméter eljut a psql-hez. Ezt csak hamis `docker` paranccsal ellenőriztem, valódi Dockerrel nem. | A helyi füstteszt igazolja. |
| 7 | A | Gazdaság | A 3.0-s dinamikus árazás a fejlesztői adatbázisban forgalom nélkül 5%-kal csökkentette a nyersanyagárakat. A 3.1 ezt nem állítja vissza. | Owner → Élő gazdaság → Nyersanyagforrások, ha kell. |
| 8 | A | Web | Változatlanok a 3.0-ból: JSON alapú katalógusszerkesztő; HLY-azonosítós célállomás a fuvarnál. | 4.0-ban űrlap. |
| 9 | Ko | Game Bridge | Csak Mock Adapter van; valódi GTA VI integráció nincs és jelenleg nem is lehetséges. | – |
| 10 | Ko | Web | A közösségi, a ticket- és a hatósági modulok „DEMÓ – következő fázis” állapotban vannak (a 4.0 témája). | – |

Kritikus kódhibáról nem tudok. Az 1. pont folyamat-feltétel: amíg a helyi Docker-indítás nincs igazolva, a 4.0 nem indul.
