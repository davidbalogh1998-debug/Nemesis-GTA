# NEMESIS CORE ENGINE 3.0 – Élő gazdaság és üzleti motor

A 3.0 a 2.0 rendszer **folytatása**: a dizájn, a térkép, az adatbázis, a hitelesítés, az NFt-főkönyv, a tulajdonrendszer és a korábbi 44 teszt változatlanul megmaradt. Minden új modul ugyanarra a kettős könyvelésű főkönyvre és ugyanarra a PostgreSQL-adatbázisra épül.

> **Az NFt kizárólag virtuális játékpénz.** Nincs valódi pénzre váltás, nincs kriptovaluta vagy blokklánc. A pénz csak főkönyvi tétellel mozoghat; játékosegyenleg közvetlenül nem írható át.

## Modulok

| Modul | Mit tud | Kód |
|---|---|---|
| Vállalkozások | alapítás (EV, Bt., Kft., Zrt.), cégazonosító (CEG-…), adószám, székhely, telephelyek (raktár, üzem, üzlet, gazdaság, iroda), tulajdonosok és részesedés, ügyvezetők, saját céges számla, tőkebefizetés, osztalék, engedélyek, eladás, megvásárlás, megszüntetés | `biz/business.service.ts` |
| Munka | 15 munkakör (karrierszintekkel, eszközökkel, jogosultságokkal), álláshirdetés, jelentkezés (jogosítvány / végzettség szerveroldali ellenőrzése), munkaszerződés (MSZ-…), műszakok, bérszámfejtés (BSZ-…), előléptetés, felmondás | `biz/jobs.service.ts` |
| Termelés | nyersanyagok, 12 recept 10 kategóriában, állami nyersanyagforrások szabályozott napi kerettel és árral; gyártási megbízás (GYT-…): az inputok ténylegesen levonódnak, energia- és üzemköltség, a késztermék ütemezett eseményként kerül a raktárba | `biz/production.service.ts` |
| Logisztika | fuvarmegbízás (FUV-…) szállítólevéllel (SZL-…), fuvarbörze, elvállalás, felrakodás (jármű-raktérkapacitás ellenőrzéssel), lerakodás (sérülés / veszteség), átvétel, lemondás, határidő-lejárat, teljes eseménytörténet | `biz/logistics.service.ts` |
| Kiskereskedelem | 10 bolttípus, bruttó polci ár, valódi raktárkészlet, vásárlás készpénzzel vagy bankkártyával (napi limit), nyugta (NYU-…), forgalom- és eredménykimutatás | `biz/retail.service.ts` |
| Bank 2.0 | Nemesis Nemzeti Bank saját mérleggel (tartalék- és kamatbevétel-számla), 4 hiteltermék (személyi, autó, lakás, vállalkozási), pontszámos hitelbírálat, annuitásos ütemterv, fedezet és LTV, késedelmi díj, türelmi idő, nemteljesítés és fedezet-lefoglalás, bankkártya | `biz/bank.service.ts` |
| Állam és adó | SZJA, munkavállalói és munkáltatói járulék, áfa, vállalkozási adó, ingatlan- és gépjárműadó, telephely-bérleti díj, állami beszerzés és támogatás, bírság, költségvetés (terv / tény) | `biz/gov.service.ts` |
| Statisztika | fogyasztói árindex, infláció, átlagbér, munkanélküliség, ingatlan- és használtautó-index, kereslet / kínálat, vállalkozási statisztika, pénzforgalom, pénzmennyiség-növekedés (külön mutató), költségvetés, rendellenességek | `biz/stats.service.ts` |
| Világidő | tartós, idempotens ütemezett események; szerveroldali játékóra | `biz/time.service.ts` |
| Game Bridge v1 | verziózott, platformfüggetlen eseményfelület; jelenleg csak Mock Game Adapter | `biz/bridge.service.ts` |
| Owner katalógusok | munkakörök és bérek, receptek, termékek, nyersanyagforrások, hiteltermékek szerkesztése indoklással és auditnaplóval | `biz/catalog.service.ts` |

## Pénzmozgások – ki fizet kinek

Minden sor egyetlen, kiegyensúlyozott főkönyvi tétel (a tételek összege 0), egyedi idempotencia-kulccsal.

| Esemény | Terhelt számla | Jóváírt számla | Tételtípus |
|---|---|---|---|
| Cégalapítás | alapító bankszámlája | céges számla (alaptőke) + Államkincstár (alapítási díj) | `CAPITAL` |
| Engedély | céges számla | Államkincstár | `FEE` |
| Nyersanyag-import | céges számla | Államkincstár (nettó) + NAV (áfa) | `IMPORT` |
| Gyártás | céges számla | Államkincstár (energia, üzemi díj) | `PRODUCTION` |
| Fuvarmegbízás | feladó céges számla | letéti számla (`NFT-0000-0000-0004`) | `SHIPPING_ESCROW` |
| Áruátvétel | letét + címzett céges számla | fuvarozó (díj a sérülésmentes arányban), feladó (áruérték + díjkülönbözet), NAV (áfa) | `SHIPPING_PAYOUT` |
| Bolti vásárlás | vevő készpénze vagy bankszámlája | bolt céges számlája (nettó) + NAV (áfa) | `RETAIL` |
| Bérfizetés | munkáltató céges számlája (bruttó + munkáltatói járulék) | dolgozók (nettó) + NAV (SZJA + mindkét járulék) | `PAYROLL` |
| Állami bér | Államkincstár | dolgozók + NAV | `STATE_SALARY` |
| Hitelfolyósítás | bank tartalékszámlája | adós bankszámlája / céges számlája | `LOAN_DISBURSE` |
| Törlesztés | adós | bank tartaléka (tőke) + bank kamatbevétele (kamat, késedelmi díj) | `LOAN_REPAY` |
| Banki tőkeemelés | Államkincstár | bank tartaléka | `BANK_CAPITAL` |
| Hitelből pénzteremtés | Kibocsátási számla | bank tartaléka | `CREDIT_CREATION` |
| Állami beszerzés / támogatás | Államkincstár | céges számla | `PROCUREMENT` / `SUBSIDY` |
| Vállalkozási adó, vagyonadók | cég / karakter | NAV | `TAX` |
| Bírság | cég / karakter | NAV | `FINE` |

**Nincs pénzteremtés a bérfizetésben vagy a kereskedelemben:** a bér a munkáltató számlájáról megy, a bolti bevétel a vevőtől jön. Pénz csak a tulajdonosi kibocsátással (`MINT`) és – ha a tulajdonos engedélyezi – a hitelezésből keletkezhet.

**Hitelből pénzteremtés:** alapból tilos (`bank_credit_creation_limit = 0`, ilyenkor a bank csak a meglévő tartalékából hitelez). Ha a tulajdonos keretet ad, a pénzteremtés külön tételtípussal (`CREDIT_CREATION`), a keretig, audit-bejegyzéssel történik, és a bankmérlegben külön sorban látszik.

## Készlet

- `stock` (telephely + termék): mennyiség (nem lehet negatív – adatbázis-megkötés), minőség, átlagos beszerzési ár.
- `stock_movements`: minden változás naplózva (ok, hivatkozás, utána maradó mennyiség). A napló **csak bővíthető** (UPDATE/DELETE adatbázis-triggerrel tiltva).
- Audit-szabály: minden telephely-termékre `stock.quantity = SUM(stock_movements.delta)` (a szállítási veszteség külön, nem a készletből levont sor). Ezt a teszt és a terheléses teszt is ellenőrzi.
- A telephelyek kapacitása (kg) ellenőrzött; a vevő hordozókapacitása (30 kg) és a jármű raktérkapacitása is.

## Világidő és ütemező

- Játékóra: `GAME_TIME_EPOCH` óta eltelt valós idő × `GAME_TIME_SCALE` (alap: 4 → egy játéknap 6 valós óra). Lekérdezés: `GET /api/stats/time`.
- Ütemezett események a `scheduled_events` táblában, **egyedi idempotencia-kulccsal** (`idem_key UNIQUE`). A feldolgozó `FOR UPDATE SKIP LOCKED` zárolással vesz fel eseményt (több API-folyamatnál is egyszer fut). Hiba esetén legfeljebb 5 újrapróbálás növekvő késleltetéssel, utána `FAILED` (az Owner felületen újrafuttatható). Az 5 percnél régebben `RUNNING` állapotban ragadt eseményt (pl. összeomlás után) visszaállítja.
- Minden kezelő önmagában is idempotens (főkönyvi idempotencia-kulcs + állapotellenőrzés), ezért újraindítás vagy dupla futás sem fizet, adóztat vagy gyárt kétszer.

| Esemény | Mikor | Kulcs |
|---|---|---|
| `PRODUCTION_COMPLETE` | gyártás befejezésekor | `production:{megbízás}` |
| `SHIPMENT_DEADLINE` | fuvar határidejekor (letét vissza, áru vissza) | `shipment-deadline:{szállítmány}` |
| `LOAN_INSTALLMENT` | részlet esedékességekor, késésnél újrapróbálás | `loan-inst:{hitel}:{részlet}` |
| `PAYROLL_AUTO` | bérfizetési időszakonként (`payroll_period_days`) | `payroll:{időszak}` |
| `BUSINESS_TAX` | havonta, az előző hónapra | `monthly:biztax:{hónap}` |
| `SITE_RENT`, `PROPERTY_TAX`, `VEHICLE_TAX` | havonta | `monthly:…:{hónap}` |
| `DYNAMIC_PRICING`, `STATS_SNAPSHOT` | naponta | `daily:…:{nap}` |
| `CONTRACT_EXPIRY` | naponta (lejárt engedélyek, 7 napja nem fizetett bérletek) | `daily:expiry:{nap}` |

Kikapcsolás: `SCHEDULER=off`. Gyakoriság: `SCHEDULER_INTERVAL_MS` (alap 15 000).

## Dinamikus árazás és manipuláció elleni védelem

- Az állami nyersanyagforrások ára naponta a kihasználtság szerint mozdul, **legfeljebb `dynamic_price_max_step_bps`-nyit** (alap 5%), mindig a forrás min. és max. ára között. Kikapcsolható (`dynamic_pricing_enabled = 0`). Minden változás auditált.
- A játékosboltok polci ára legfeljebb a katalógusár `market_max_price_multiplier`-szerese.
- A kliens soha nem küldhet árat: a vásárlásnál csak „várt ár” adható meg; ha a szerverár eltér, a kérés 409-cel megáll.
- Az árindexek **csak teljesült ügyletekből** (`trade_events`, append-only) számolnak. Ha egy termékhez időszakonként nincs meg a `cpi_min_transactions` ügylet, a mutató „ELÉGTELEN ADAT” – becslést a rendszer nem ad. A pénzmennyiség növekedése külön mutató.

## Game Bridge v1

**Ez nem GTA VI API.** A Rockstar még nem tett közzé szerveroldali RP-felületet; a bridge egy általános, verziózott HTTP-eseményprotokoll, amelyhez később a játékszerver-oldali modul csatlakozik.

- Végpont: `POST /api/bridge/v1/events`, leírás: `GET /api/bridge/v1/info`.
- Hitelesítés: `X-Bridge-Key`, `X-Bridge-Timestamp` (unix mp, ±300 s), `X-Bridge-Signature = hex(HMAC-SHA256(hex(SHA-256(titok)), "{timestamp}.{nyers törzs}"))`.
- Esemény: `{ eventId, apiVersion: "1", type, occurredAt, payload }`. Ugyanaz az `eventId` ismételten küldve ugyanazt az eredményt adja (idempotens).
- Típusok: `WORK_SHIFT_START`, `WORK_SHIFT_END`, `SHIPMENT_PICKUP`, `SHIPMENT_DELIVER`, `PRODUCTION_CHECK`, `RETAIL_PURCHASE`, `CHARACTER_STATE` (az utóbbi most csak rögzítődik).
- **MOCK kliens** (szimulált adapter) csak `users.is_test = true` fiókok karaktereire hathat; éles játékos pénzéhez és vagyonához nem fér hozzá (`MOCK_LIVE_ACCOUNT`). Élesben `BRIDGE_MOCK=on` tiltott (a szerver el sem indul vele).
- **LIVE kliens** csak `BRIDGE_LIVE=on` mellett hozható létre – amíg nincs hivatalos játékszerver-integráció, kikapcsolva marad.
- Minden esemény (elfogadott és elutasított is) a `bridge_events` táblába kerül (append-only).
- A webes „Munkahelyem” oldal Mock Adapter gombjai (`POST /api/jobs/mock-shift`) ugyanezt a szabályt követik.

## Owner Control Center – új „Élő gazdaság” fül

Ütemező (állapotok, eredmények, újrafuttatás), gazdasági katalógusok szerkesztése (munkakörök és bérek, receptek, termékek, nyersanyagforrások, hiteltermékek), bankmérleg és likviditási szabályok, banki tőkeemelés, költségvetés (terv / tény), állami beszerzés, támogatás, bírság, vállalkozási adó, állami bérfizetés, vállalkozások felfüggesztése, rendellenességek, Game Bridge kliensek és eseménynapló. Az adókulcsok, a minimálbér és a többi szabály a meglévő „Gazdasági szabályozás” fülön módosítható. **Minden érzékeny módosítás indoklást kér és auditnaplóba kerül.**

## Weboldalak (élő mód, valódi API)

Vállalkozásaim (Áttekintés, Céges pénzügyek, Raktár & gyártás, Fuvarozás, Munkaerő, Üzlet), Munkahelyem, Állásportál, Fuvarozás (fuvarbörze), Üzletek, Hitelek (és bankkártya), Adózás, Gazdasági statisztikák, Ügyintézés (gazdasági modulok). A Főpult térképe a valódi helyszín-adatbázisból töltődik. A Közösség és a Támogatás oldal, valamint az Ügyintézés hatósági része „DEMÓ – következő fázis” jelölést kapott; az élő módban nincs demó-levelezés és nincsenek demó-értesítések.

## Új beállítások (Gazdasági szabályozás)

`vat_bps`, `income_tax_bps`, `employee_contrib_bps`, `employer_contrib_bps`, `business_tax_bps`, `min_wage_hourly`, `business_founding_fee`, `min_capital_ev|bt|kft|zrt`, `max_businesses_per_character`, `license_fee`, `default_site_rent`, `energy_price_kwh`, `production_speed_pct`, `production_min_workers`, `dynamic_pricing_enabled`, `dynamic_price_max_step_bps`, `cpi_min_transactions`, `shipment_min_fee`, `shipment_delivery_min`, `bank_credit_creation_limit`, `loan_grace_days`, `loan_default_after_missed`, `payroll_period_days`.

## Új környezeti változók

| Változó | Alap | Jelentés |
|---|---|---|
| `GAME_TIME_SCALE` | 4 | játékidő-szorzó |
| `GAME_TIME_EPOCH` | 2026-11-01T00:00:00Z | a játékóra indulópontja |
| `SCHEDULER` | on | `off` = ütemező kikapcsolva |
| `SCHEDULER_INTERVAL_MS` | 15000 | ütemező-ciklus |
| `BRIDGE_MOCK` | fejlesztésben on, élesben off | szimulált adapter |
| `BRIDGE_LIVE` | off | éles bridge-kliensek engedélyezése |

Éles indításkor az `assertProductionConfig()` ellenőrzi: JWT-titok legalább 32 karakter és nem példa-érték, nem példa adatbázis-jelszó, `COOKIE_SECURE`, rate limit és admin 2FA bekapcsolva, valódi SMTP, nem localhost `WEB_ORIGIN`, és `BRIDGE_MOCK` kikapcsolva. Ha bármelyik nem teljesül, a szerver nem indul el.
