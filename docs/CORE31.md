# NEMESIS CORE ENGINE 3.1 – stabilizációs mérföldkő

A 3.1 nem hoz új játékfunkciót. A 3.0 hibáit és kockázatait zárja le, a 4.0 (Government & Public Services) előfeltételeként. A 4.0 fejlesztése akkor indul, ha a **helyi Docker-indítás igazolva van** (lásd `DOCKER_HELYI_TESZT.md`), mert ezt a fejlesztői környezetben nem lehet lefuttatni.

## 1. Az időszakosan elbukó teszt – azonosítva és javítva

| | |
|---|---|
| Bukó teszt | `core.e2e.spec.ts` → „párhuzamos átutalások: nincs pénzduplikáció és nincs negatív egyenleg” |
| Reprodukálás | a teljes csomag 8-szor futott, miközben a fejlesztői API (2 worker) 300 fős terheléses tesztet szolgált ki: **4/8 futás bukott**. Terhelés nélkül 12/12 sikeres volt, ezért korábban nem jött elő. |
| Tünet | 60 párhuzamos utalásból csak 23 kapott értelmes választ, a többi `500 Internal server error` |
| Valódi ok | **PostgreSQL-kapcsolatok kimerülése** (`53300 too many clients already`). A PostgreSQL `max_connections` értéke 100. A futó API 2 × 40 kapcsolatot tartott a készletében, a teszt-alkalmazás pedig további kapcsolatokat nyitott. |
| Ugyanez élesben | a hiba nem csak a tesztet érintette: ha a workerek kapcsolatainak összege eléri a `max_connections` értéket, a felhasználók `500`-as hibát kapnak. |

**Javítások:**
1. **Kapcsolatkeret:** induláskor az elsődleges folyamat lekérdezi a `max_connections` értéket. A workerenkénti készletet úgy állítja be, hogy a workerek száma × a készlet + `DB_RESERVED_CONNECTIONS` (alapból 15) ne lépje túl a határt. Az indulási napló ki is írja: `DB-kapcsolatkeret: 2 worker × 40 = 80 kapcsolat (max_connections: 100, tartalék: 15)`.
2. **Várakozási korlát:** egy kérés legfeljebb `DB_ACQUIRE_TIMEOUT_MS` ideig (alapból 15 s) vár szabad kapcsolatra, nem a végtelenségig.
3. **Érthető hibaválaszok:** új globális hibaszűrő (`DbErrorFilter`). A kapcsolat-kimerülés, a túl sokáig váró kérés és a zárolási időtúllépés `503 DB_BUSY / DB_LOCKED / DB_TIMEOUT` választ ad `Retry-After` fejléccel. A holtpont és a sorosítási ütközés `409 RETRY`. Korábban mindegyik `500` volt. Ezekben az esetekben semmi nem könyvelődik.
4. **Tesztkörnyezet:** a tesztalkalmazás készlete 10 kapcsolat (`DB_POOL_MAX=10`). A teszt nem függ attól, hány szabad kapcsolat marad a közös adatbázis-szerveren.
5. **A teszt diagnosztikája:** a teszt hiba esetén kiírja minden nem várt válasz státuszát és hibakódját.

**Ellenőrzés (2026. 11. 26., végleges kód):** a teljes csomag 300 fős terheléses teszt közben **3/3 futásban 69/69** (a terhelés mindhárom fázisában), terhelés nélkül 15/15 futásban 69/69. Minden futás `--verbose` naplóval.

**Mellékesen talált hiba:** a tranzakciótörténetben az „ellenfél” néha a NAV (az átutalási illeték számlája) volt a valódi címzett helyett, mert a lekérdezés sorrendje nem volt rögzítve. Most determinisztikus: először karakter, utána cég, végül rendszerszámla.

## 2. A 13 másodperces bolti vásárlás – elemzés

Mérés a terhelés alatt a `pg_stat_activity` táblából (aktív kérések várakozási oka szerint):

| Várakozás | Kérések |
|---|---|
| `Lock:transactionid` / `Lock:tuple` – `UPDATE stock …` (ugyanaz a készletsor) | 50–63 |
| `Lock:advisory` – `pg_advisory_xact_lock` (a főkönyvi hash-lánc globális zárja) | 5–20 |
| Futó statisztikai aggregálás (`SUM(postings…)` 30 napra) | 2–5 folyamatosan |

**Okok, súlyosság szerint:**
1. **Pool-holtpont a beállítás-gyorsítótár miatt.** A gazdasági beállítások gyorsítótára 5 másodpercenként lejárt, és a tranzakciók **közben**, a fő kapcsolatkészletből kérték újra. Telített készletnél minden tranzakció egy második kapcsolatra várt, amit csak egy másik tranzakció adhatott volna vissza. Mérhető hatás: **300 s-ig függő kérések** (max = 300 700 ms).
2. **Lánc-várakozás zárak alatt.** A vásárlás előbb a készletsort zárolta, aztán a globális főkönyvi zárra várt. Közben a készletsor foglalt maradt, a többi vevő pedig adatbázis-kapcsolatot foglalva várt a sorra. A kapcsolatkészlet így elfogyott minden más kérés elől.
3. **Sok adatbázis-kör a zár alatt.** A könyvelés 8–10 külön kérés volt. Terhelt gépen a Node eseményhurok késése minden körre rárakódott, ezért a globális zárat sokáig fogták.
4. **Drága statisztika minden hívásnál.** A `/stats/overview` minden kérésnél teljes aggregálást futtatott, ami folyamatosan terhelte a CPU-t.
5. **Indexek:** a forró utakon minden lekérdezés indexet használ (`stock` elsődleges kulcs, `postings(account_id, id DESC)`, `journal_entries.seq` egyedi). Index nem hiányzott.

## 3. Optimalizációk – a pénzügyi és készletkonzisztencia sérülése nélkül

| Változás | Hol |
|---|---|
| **`ledger_post()` adatbázis-függvény:** a teljes kritikus szakasz egy hívás: lánczár, idempotencia, opcionális készletcsökkentés, számlazárolás és -ellenőrzés, tétel, sorok, egyenlegek. A hash számítása bitre azonos a korábbival; a meglévő `verify()` változatlanul ellenőrzi. | `0008_ledger_post_fn.sql`, `ledger.service.ts` |
| **Zárolási sorrend:** először a főkönyvi lánc, utána a készletsor, utána a számlák. Senki nem fog sort, miközben a láncra vár. A nyersanyag-import sorrendje is erre igazítva (holtpont ellen). | `retail.service.ts`, `production.service.ts` |
| **Halasztott idegen kulcsok** a főkönyvi tételre hivatkozó táblákon. A nyugta és a tárgyesemény a könyvelés előtt beírható, a versengő zárak a tranzakció legvégére kerülnek. Commitkor az épség továbbra is ellenőrzött. | `0007` |
| **Vásárlás: egy lekérdezés a bevezető adatokra** (bolt, üzemeltető, ár, termék, készletminőség, vevő számlái), egy a tárolóra és a terhelésre, egy a nyugta + tárgyesemény + ügyletnapló írására. A korábbi kb. 20 kör helyett kb. 9. | `retail.service.ts` |
| **Torlódáskezelés a memóriában:** ugyanarra a bolt + termék párra munkafolyamatonként legfeljebb 2 egyidejű adatbázis-tranzakció fut. A többi kérés várakozás közben nem foglal adatbázis-kapcsolatot. | `common/gate.ts` |
| **Beállítás-gyorsítótár:** saját, 1 kapcsolatos olvasó-pool. Lejárt értéknél a régit adja vissza, és a háttérben frissít (egyszerre egy lekérdezéssel). | `settings.service.ts` |
| **Statisztika-gyorsítótár:** 30 másodpercig friss; lejárt értéknél a kérés azonnal a régit kapja, a frissítés a háttérben fut (munkafolyamatonként egy számítás). | `stats.service.ts` |
| `takeStock`: egyetlen feltételes `UPDATE … WHERE quantity >= q RETURNING` a `SELECT … FOR UPDATE` + `UPDATE` helyett. | `biz/core.ts` |

Konzisztencia-bizonyítékok: minden terheléses futás után hibátlan főkönyv-ellenőrzés és 0 készlet-eltérés. A nyugták száma minden futásban pontosan egyezik a sikeres vásárlásokéval. Egy új teszt is ellenőrzi: 40 párhuzamos vevő 25 darabos készletre → pontosan 25 eladás, nincs árva nyugta.

## 4. Üzemeltetési javítások

| Követelmény | Megoldás |
|---|---|
| **Forgalom nélkül ne essen a nyersanyagár** | Ha egy forrásból aznap nem adtak el semmit, az ára nem változik. Csökkenni csak tényleges, de alacsony (0–20%-os) kihasználtságnál tud, legfeljebb a beállított lépésközzel. |
| **Első indításkor ne legyen váratlan adólevonás** | Új beállítás: `auto_charges_enabled`, **alapból 0**. Ingatlan-, gépjármű- és vállalkozási adót, valamint telephelydíjat az ütemező csak bekapcsolás után szed. Akkor is csak a bekapcsolás **után kezdődő** első teljes időszakra (a bekapcsolás időpontja: `scheduler_state` tábla). Ha kikapcsolják, a már betervezett terhelő esemény sem terhel. |
| **Az ütemező egyértelműen konfigurálható** | `SCHEDULER=on/off`. Éles környezetben kötelező kifejezetten megadni, különben a szerver el sem indul. Külön kapcsoló: `auto_payroll_enabled` (alap 1), `auto_charges_enabled` (alap 0), `dynamic_pricing_enabled`. Az állapot látható: Owner → Élő gazdaság → Világidő. |
| **Banki indulótőke csak auditált főkönyvi tétellel** | Adatbázis-trigger (`ledger_balance_guard`): **számlaegyenleg csak főkönyvi tétellel változhat**. Az egyenleg csak akkor módosulhat, ha a számla legutóbbi könyvelési sora ugyanebben a tranzakcióban keletkezett, és pontosan erre az egyenlegre vezet. Új számla csak 0 egyenleggel nyitható. A bank tartaléka 0-ról indul; tőkét csak az Owner felület indoklással és auditnaplóval adhat (`BANK_CAPITAL`). Közvetlen SQL-lel sem lehet pénzt „rátenni” egy számlára. |
| **A Mock Game Adapter éles környezetben technikailag tiltva** | `bridgeMockEnabled` élesben mindig hamis, a környezeti változótól függetlenül. A `mockAdapterAllowed()` kódszintű ellenőrzés élesben mindig tilt: bridge-hitelesítéskor, MOCK kliens létrehozásakor, karakter-feloldáskor és a webes mock műszaknál is. Az éles indítás ellenőrzése a `BRIDGE_MOCK=on` beállítással meg is tagadja az indulást. |

## 5. Új / módosult migrációk

- `0007_core31_stability.sql`: halasztott FK-k, egyenlegvédő trigger, `scheduler_state`.
- `0008_ledger_post_fn.sql`: `ledger_post()` függvény.

## 6. Új környezeti változók

`DB_POOL_MAX` (felső határ, alap 40), `DB_RESERVED_CONNECTIONS` (alap 15), `DB_ACQUIRE_TIMEOUT_MS` (alap 15 000). Élesben a `SCHEDULER` kötelező.

## 7. Dokumentumok

- Tesztjelentés (a ténylegesen mért számokkal): `TESZTJELENTES_3.1.md`
- Frissítés 3.0 → 3.1: `MIGRACIO_3.1.md`
- Ismert hibák: `ISMERT_HIBAK_3.1.md`
- **A helyi Docker-indítás lépései (a 4.0 előfeltétele):** `DOCKER_HELYI_TESZT.md`
