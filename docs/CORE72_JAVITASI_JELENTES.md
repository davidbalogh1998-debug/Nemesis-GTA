# CORE 7.2 – javítási jelentés

> A CORE 8.0 specifikáció 2. pontja. Az ág a `core-8.0-dev`, a 7.2-es javítások külön commitban vannak (`fba778b`).
> A korábbi ágak (`core-7.1-dev` és a régebbiek) változatlanok. A rendszer **nem éles üzemre kész**.

## 1. Absztrakt, fiktív pénzügyi minijátékok

A pénzmosás (tisztázás) mellé két szerveroldali minijáték került. Valós pénzügyi technikát nem tanítanak, csak absztrakt fejtörők:

| Típus | Feladat | Ellenőrzés |
|---|---|---|
| `EGYEZTETES` | Számlatételek közül pontosan annyit kell kijelölni, amennyi a megadott összeget adja (részhalmaz-összeg) | A szerver ellenőrzi az elküldött tételazonosítókat |
| `ARFOLYAM` | Fiktív „árfolyamsor” következő eleme (másodrendű sorozat) | A szerver számolja ki a helyes értéket |

- **Indítás és beküldés:**
  - `POST /api/uw/launder/minigame/start` és `/submit`.
  - Futtatása az Interaction Engine `PENZUGYI_MINIJATEK` interakciójaként történik (4 mp, `crime.economy` modul).
  - Egy tisztázási megbízáshoz egyszer játszható, csak a megbízás tulajdonosa indíthatja, és modulkapcsolóhoz kötött.
- **Hatás:**
  - Siker esetén a díj `laundering_minigame_fee_cut_pct` (alap: 20) százalékkal csökken.
  - Kudarc esetén a teljesítés `laundering_minigame_fail_delay_min` (alap: 30) perccel később történik.
  - Pénz nem keletkezik: csak a meglévő díjat és időzítést módosítja.
- **Felület:** az Alvilág tisztázási táblázatában „Minijáték” gomb és ablak.

## 2. A bűnözési akciók fizikai lépései az Interaction Engine-ben

- **Rögzítés:**
  - A bűnözési akció minden fizikai szakasza (`bridgeStep`) `interaction_runs` sort kap `BUNOZES_FIZIKAI` kóddal, COMPLETED vagy FAILED állapottal.
  - Idempotenciakulcs: `crime-phys:<run>:<stage>`. A szakasz `crime_run_stages.interaction_run_id` mezőben hivatkozik rá.
- **Elutasítás kliensről:** a `BUNOZES_FIZIKAI` interakció `adapterOnly`: kliensből indítva `ADAPTER_REQUIRED` hibával elutasul. Fizikai eredményt csak a Game Bridge jelenthet.

## 3. Célzott börtönlátogatási teszt; párhuzamossági regressziók

A `test/core72.e2e.spec.ts` 11 tesztet tartalmaz:
- **Látogatások:** kérés, jóváhagyás, megtartás, elmulasztott (MISSED) látogatás, fegyelmi felfüggesztés alatti tiltás.
- **Párhuzamos kérések:** párhuzamos jutalomkifizetés, kettős tisztázás és kettős minijáték-beküldés.
- **Pénzduplikáció:** minden esetben pontosan egy főkönyvi tétel.

A teszt **valódi hibát talált**:
- **A hiba:** egy fegyelmi büntetés megsemmisítése nem számolta újra a kiváltságok felfüggesztésének végét.
- **Javítás:** `annulDiscipline` – a `privileges_suspended_until` a megmaradt aktív fegyelmikből számolódik újra.

## 4. Karakterenkénti illegális NPC-kibocsátási keret – 1,5× referenciabér

### Számítás

```
referencia órabér  = economy_reference_hourly_wage, ha > 0
                     különben az órabéres munkakörök (job_types, HOURLY) default_rate mediánja
bruttó napi        = referencia órabér × economy_reference_hours (alap 8)
nettó napi         = bruttó × (1 − income_tax_bps − employee_contrib_bps)        (alap: 15% SZJA, 18,5% járulék)
napi keret (AUTO)  = nettó napi × crime_char_cap_factor_pct / 100               (alap 150%)
heti keret (AUTO)  = napi keret × crime_char_weekly_days                         (alap 5)
```

A fejlesztői adatbázison: medián órabér 2 700 NFt × 8 óra = 21 600 bruttó, ennek 66,5%-a 14 364 nettó.
- **Napi keret:** 21 546 NFt.
- **Heti keret:** 107 730 NFt.

**Szerkesztés:**
- Owner Control Center → Alvilág → *Gazdasági egyensúly* fül: a referencia és a keretek panelje.
- A beállítások a *Gazdasági szabályozás* oldalon módosíthatók, indoklással és auditnaplóval.
- `crime_char_cap_auto = 0` esetén a kézi `crime_char_daily_cap` és `crime_char_weekly_cap` érvényes (7.1-es viselkedés).

### Viszony a többi kerethez

| Keret | Hatókör | Alapérték | Viszony |
|---|---|---:|---|
| `crime_char_*` (új, AUTO) | egy karakter NPC-forrású illegális bevétele | 21 546 / nap, 107 730 / hét | elsődleges, karakterszintű korlát |
| `crime_daily_payout_cap` | az **összes** NPC-forrású bűnözési kifizetés naponta | 50 000 000 | szerverszintű biztosíték; teljes karakterkeret mellett ~2 300 aktív bűnöző karakter fér bele |
| `crime_weekly_payout_cap` | ugyanez heti | 200 000 000 | szerverszintű biztosíték |
| `laundering_daily_cap` | karakterenkénti napi tisztázás | 500 000 | nem kibocsátás: a már meglévő (más játékostól is kapható) tisztázatlan pénz átalakítása; ezért lehet nagyobb a kibocsátási keretnél |

- **Sorrend:** egy kifizetés akkor teljesül, ha a karakter- és a globális keretben is van hely. A karakterkeretet karakterre zárolva vonja le a rendszer (`charRoom`).
- **Keret felett:** a kifizetés csökken vagy elmarad (főkönyvi tétel nélkül), pénz nem keletkezik.

### Szimuláció a 7.2-es alapértékekkel

30 játéknap, `docs/sim/econsim-7.1-base72.json` és `-lowpolice72.json`. A szimulációs eszköz a 7.1-es.

| Stratégia | Alap rendőri jelenlét | Kevés rendőr |
|---|---:|---:|
| LEGAL | 11 704 NFt/nap (1 463/óra) | – |
| CRIME | −13 278 NFt/nap | 1 584 NFt/nap (669/óra) |
| MIXED | 5 567 NFt/nap | 15 284 NFt/nap (3 210/óra) |

- **Eredmény:** a tisztán bűnözői stratégia egyik esetben sem jövedelmezőbb a legális munkánál; vegyes stratégiával, kevés rendőr mellett óránként jobb.
- **Integritás:** a főkönyv mindkét futásban ép, fedezetlen kibocsátás 0.

## 5. A főkönyvi teljesítmény-eltérés kivizsgálása

**Kérdés:** a 7.0 700–860 könyvelés/s-ot, a 7.1 kb. 50-et jelentett. Ugyanazt mérték-e?

**Válasz: nem.**
- **A 6.1/7.0-s szám:** a `ledger_post` közvetlen mikrobenchmarkja üres gépen (`fokonyv-mikrobenchmark-6.1.txt`), tehát áteresztőképesség.
- **A 7.1-es ~50/s:** a vegyes terhelés alatt *megfigyelt* könyvelési igény, telített adatbázis mellett. Nem kapacitás.

### Ugyanaz a mikrobenchmark, friss és meglévő adatbázison

Forrás: `meresek/fokonyv-mikrobenchmark-7.2.txt`.

| Adatbázis | Tételek | 1 szál | 16 szál | 50 szál |
|---|---:|---:|---:|---:|
| `nemesis_fresh` | 19 000 | 501/s | 459/s | 438/s |
| `nemesis_dev` | 399 000 | 417/s | 414/s | 418/s |

- **Környezeti lassulás:** ugyanazon a napon 11:15-kor ugyanez a mérés 831/s-ot adott. A környezet egy újraindítás után kb. 40%-kal lassult. Ez gépfüggő, nem kódfüggő.
- **Adatméret hatása:** a 21× nagyobb adatbázis a könyvelést csak kb. 17%-kal lassítja.

### Vegyes terhelés azonos profillal

180 mp, 300 felhasználó, javítás előtt. Forrás: `kivizsgalas-7.2-fresh180` és `-dev180`.

| | friss DB | meglévő DB |
|---|---:|---:|
| Kérés/s | 386,7 | 293,1 |
| Nem pénzügyi p95 | 291 ms | 683 ms |
| Pénzügyi p95 | 674 ms | 2 951 ms (max 25 s) |
| Átlagos zárvárakozó | 1,8 | 11,5 |

### Okok

- **`pg_stat_statements`: adatmennyiséggel nőtt, korlát nélküli lekérdezések.**
  - Connect olvasatlan-számláló: 0,04 → 21 ms/hívás.
  - Csatornalista: 1,4 → 9,5 ms.
  - Telefonszálak: 0,5 → 6,3 ms.
- **Feketepiaci készletcsökkentés:** az `UPDATE` 1,2–2,3 s-ot várt, mert a sorzár a főkönyvi globális zárra várakozás alatt is élt (zárkonvoj).
- **Zártartó-mintavétel** (`kivizsgalas-7.2-zartarto-allapot.txt`), 54 mintából:
  - 30 esetben a zártartó „idle in transaction | Client” állapotban volt: a CPU-telített Node még nem küldte el a COMMIT-ot.
  - 14 esetben I/O-ra várt (commit fsync).
- **Ellenőrzött, rendben lévő tényezők:** a kapcsolatkészlet (nem telített), az indexek a főkönyvön és a lekérdezéstervek a `ledger_post`-on.

### Javítások

Integritásvédelmet nem távolítottunk el:
1. A Connect csatornalistája SQL-ben előszűri az intézményi, céges és bandacsatornákat a felhasználó tagságai szerint.
2. Indexek: `0023_core72_perf.sql` (telefonszál-tagok, csatorna-tulajdonos) és `0024_core72_perf2.sql` (olvasatlan-számláló fedő index).
3. Feketepiac: a főkönyvi tétel a készletsor zárolása *előtt* könyvelődik, így a sorzár nem él a főkönyvi várakozás alatt.

**Eredmény a meglévő adatbázison** (`kivizsgalas-7.2-d90c.txt`, 90 mp):

| | előtte | utána |
|---|---:|---:|
| Kérés/s | 293 | 368 |
| Pénzügyi p95 | 2 951 ms | 1 172 ms |
| Nem pénzügyi p95 | 683 ms | 376 ms |
| Maximum | 25 s | 3,1 s |

### Megfontolt, de nem megvalósított: halasztott hash

**Az ötlet:** a globális főkönyvi zár a commit pillanatára kerülne, a hash-láncot egy sorosított utófeldolgozó számolná.

**Miért nem valósult meg:**
- Ez az integritásmodell érdemi átírása lenne: a tétel rövid ideig hash nélkül létezne, és új hibamódokat hozna.
- A specifikáció szerint integritásvédelmet sebességért nem szabad gyengíteni.
- Ezért csak opcióként dokumentáljuk, későbbi, külön auditált fejlesztéshez.

## 6. Teszt-adaptációk

Mindhárom a meglévő tesztekben történt, indoklással és megjegyzéssel a kódban.

| Fájl | Változás | Indok |
|---|---|---|
| `underworld.e2e.spec.ts` | `crime_char_cap_auto = 0` a `beforeAll`-ban | A csomag a 7.0-s kézi karakterkeret jutalmait ellenőrzi. Az automatikus keret (7.2) alapértelmezés lett. |
| `core71.e2e.spec.ts` | ugyanez | ugyanez |
| `underworld.e2e.spec.ts` | Az ujjlenyomat 3. szintű ténye `UJJ-XXXX-XXXX` fiktív azonosító, nem a karakterazonosító | CORE 8.0, 7. pont: a rendőr csak a szabályosan rögzített mintával való összevetésből azonosíthat (metagaming elleni védelem) |

Biztonsági elvárás egyik adaptációban sem lazult. A 210 korábbi teszt mind lefut és sikeres.
