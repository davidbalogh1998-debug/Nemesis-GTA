# CORE ENGINE 4.0 – Government & Public Services (fejlesztői verzió)

> **Állapot: 4.0.0-dev – NEM élesíthető.** A fejlesztői környezetben a 69 korábbi és a 21 új automatikus teszt zöld, és a böngészős integrációs teszt is lefutott. A **helyi Docker-teszt továbbra is nyitott, kötelező élesítési feltétel** (lásd [`ISMERT_HIBAK_4.0.md`](ISMERT_HIBAK_4.0.md), 1. pont).
>
> A 4.0 külön ágon (`core-4.0-dev`) készül. A stabilizált **3.1 (master, `v3.1.0` címke) változatlan**.

A 4.0 a NEMESIS RP **fiktív** magyar államigazgatását építi meg: intézmények, Ügyfélkapu, rendőrségi MDT, diszpécserközpont, mentőszolgálat, igazságszolgáltatás, büntetés-végrehajtás és közlekedési hatóság. Minden modul valódi backenddel és adatbázissal működik, és a meglévő rendszerekre épül:

- karakterrendszer,
- NFt-főkönyv,
- tulajdonrendszer (járművek, ingatlanok, inventory),
- munkaügy és bérszámfejtés,
- világidő,
- interaktív térkép.

> Minden okmány, törvény és intézmény **fiktív, játékbeli** – nem összetéveszthető valódi magyar hatósági irattal (minden okmányon „NEMESIS RP · FIKTÍV JÁTÉKBELI OKMÁNY” felirat, NRP- előtagú azonosító). Az NFt kizárólag virtuális játékpénz.

## 1. Architektúra

```
apps/api/src/state/
  core.ts                  közös réteg: IC-jogosultság, szolgálat, lekérdezési napló, okmány-aláírás, hatályos jog
  institutions.service.ts  12 intézmény, rangok, tagság, szolgálat, eszközök, költségvetés, beszerzés, bér
  citizen.service.ts       Ügyfélkapu: okmányok, kérelmek, időpont, panasz/fellebbezés, bírság, adó, ingatlan- és járműügyek
  police.service.ts        MDT: keresés, esetek, bizonyíték, tanú, feljelentés, bírság, elfogatóparancs, körözés, letartóztatás
  dispatch.service.ts      virtuális 112, események, egységek, hozzárendelés, napló, statisztika, fejlesztői szimuláció
  health.service.ts        betegadatlap (IC), ellátás, recept, kiadás, számla, biztosítás
  justice.service.ts       verziózott törvénykönyv, bírósági ügyek, tárgyalás, óvadék, ítélet, fellebbezés, végrehajtás
  prison.service.ts        befogadás, szerveroldali időszámítás, munka, feltételes szabadlábra helyezés, látogatás
  transport.service.ts     KRESZ-vizsga, forgalmi vizsga, műszaki vizsga, forgalomból kivonás, parkolás, engedélybevonás
  state.controller.ts      REST-végpontok (/api/gov/…, /api/owner/state/…)
  state.module.ts          bekötés: világidő-események, Game Bridge bővítés
apps/api/migrations/0009_government.sql
```

A körkörös függés elkerülésére a 3.x-es modulok csak **bővítési pontokat** kaptak:

- `TimeService.handlers` és `planners`;
- `BridgeService.extensions`.

A 4.0 modul ezekre regisztrál; a meglévő logika nem változott.

## 2. Jogosultsági modell – IC és OOC szigorú szétválasztása

| Szint | Mi dönti el | Példa |
|---|---|---|
| **OOC (játékos-fiók)** | felhasználói szerepkör (`roles.ts`) | `assets.own` – saját karakter használata; `state.manage` – Owner állami felület |
| **IC (karakter)** | intézményi tagság → rang → `permissions[]` | `police.mdt`, `ems.view`, `court.judge`, `docs.review`… |
| **Szolgálat** | nyitott `duty_sessions` sor | MDT, betegadatlap, bírság, letartóztatás csak szolgálatban |

- **Minden végpont a szerveren ellenőriz** (`StateCore.ic()`), nem csak a felület. Más karakter nevében semmi nem hívható (`myChar`).
- Az IC adatlapok (`StateCore.icView`) **nem tartalmaznak** e-mailt, felhasználónevet, felhasználói azonosítót, szerepkört vagy `is_test` jelzőt. A rendőr és az orvos csak a karakter IC-adatait látja.
- Minden rendőrségi és egészségügyi lekérdezés a `police_query_log` táblába kerül. A tábla csak bővíthető: a módosítást és a törlést adatbázis-trigger tiltja.
- **Az IC büntetés nem OOC tiltás:** az ítélet, a bírság és a börtön nem érinti a fiók szerepkörét és nem jelent kitiltást. Az OOC adminisztráció (pl. tulajdonosi jóváírás) nem jelenik meg IC nyilvántartásban.
- **Metagaming-védelem:**
  - a kereséshez legalább 3 karakter kell, és legfeljebb 10 találat jön vissza;
  - a lekérdezés naplózott és szolgálathoz kötött;
  - a civil 112-hívása rate-limitelt;
  - a diszpécsertáblán és a térképen csak a saját szolgálat eseményei és egységei látszanak.

Rangok és IC jogosultságok intézményenként (a kiinduló érték a tulajdonosi felületen módosítható):

| Intézmény | Rangok (szint) | Kulcsjogosultságok |
|---|---|---|
| Rendőrség | Járőr (1) · Őrmester (2) · Hadnagy (3) · Kapitány (4) | `police.mdt/case/fine/arrest/evidence/bolo`, 2-től `police.warrant`, 3-tól `police.reports` + `faction.manage`, 4: `police.audit` |
| Mentőszolgálat | Mentős · Orvos · Főorvos | `ems.view/treat`, orvostól `prescribe/surgery/records/bill`, főorvos: `ems.stock`, `dispatch.manage` |
| Bíróság | Írnok · Bíró · Elnök | `court.clerk`, bírótól `court.judge` + `police.warrant.approve`, elnök: `court.appeal` |
| Ügyészség | Ügyész · Főügyész | `court.prosecute` |
| BV | Őr · Parancsnok | `prison.guard`, `prison.manage` |
| Közlekedési hatóság | Ügyintéző · Vizsgabiztos | `transport.registry`, `transport.exam`, `docs.review` |
| Kormányablak / Önkormányzat / NAV | ügyintéző · vezető | `docs.review`, `docs.revoke`, `complaints.handle`, `tax.manage` |

## 3. Modulok

### 3.1 Government Engine – 12 intézmény
Az intézmények:

- Kormány, Önkormányzat, NAV, Rendőrség (NRFK), Mentőszolgálat (NMSZ), Tűzoltóság (NTP);
- Törvényszék, Főügyészség, BV (NBVI), Közlekedési hatóság (NKH), Központi bank (NKB), Kormányablak.

Minden intézmény a következőkkel rendelkezik:

- `INT-` azonosító;
- saját térképhelyszín: új helyszíntípusok `FIRE_STATION`, `COURT`, `PRISON`, `GOV_OFFICE`;
- saját **főkönyvi számla** (`INSTITUTION`), havi költségvetés;
- rangok, tagok, jelvényszám, vezetők;
- eszközök (`ESZ-`), szolgálati járművek, raktárkészlet, működési szabályzat.

Pénzügyek:

- **Költségvetés:** az Államkincstárból `GOV_BUDGET` tétellel kerül az intézményhez, kötelező indoklással, auditálva, idempotensen.
- **Közalkalmazotti bér:** a meglévő bérszámfejtés végzi (`employment_contracts.institution_id`), az intézmény számlájáról.
  - Fizetett munkaidőt csak a Game Bridge (vagy teszt-fiókon a Mock Adapter) jelenthet.
  - A webes szolgálatba lépés csak a felületek használatára jogosít.
- **Szolgálati jármű:** a **meglévő `vehicles` táblában** van, `owner_institution_id` mezővel (nincs párhuzamos járműadatbázis), az intézmény pénzéből vásárolva.
- **Beszerzés:** valódi vállalkozástól, valódi raktármozgással (`INSTITUTION_SALE`) és főkönyvi tétellel (`PROCUREMENT`).

### 3.2 Ügyfélkapu
Okmányok (10 típus):

- személyi, lakcímkártya, A/B/C jogosítvány, forgalmi engedély;
- vállalkozói igazolvány, fegyvertartási engedély, hatósági bizonyítvány, parkolási engedély.

Minden okmány tartalmazza:

- egyedi azonosítót (`NRP-SZ-000001` stb.), a kiállító intézményt;
- a kiállítás és a lejárat dátumát, az állapotot;
- a teljes előzményt (`document_events`, csak bővíthető);
- **HMAC-SHA256 digitális aláírást**.

Védelem:

- Az okmány tartalma kiállítás után adatbázis-szinten **megváltoztathatatlan**.
- A nyilvános `POST /api/gov/citizen/verify` a módosított adatot vagy aláírást „HAMIS vagy módosított okmány” eredménnyel jelzi.

Igénylés:

- Előfeltételek, amelyeket a szerver ellenőriz:
  - korábbi okmányok;
  - sikeres KRESZ-vizsga 365 napon belül;
  - forgalmi vizsga;
  - nincs aktív elfogatóparancs;
  - büntetlen előélet;
  - nincs visszavont jogosítvány;
  - saját jármű.
- A díjat (`GOV_FEE`) a kiállító intézmény kapja.
- Az igénylés idempotencia-kulccsal fut; egy típusból egyszerre egy nyitott kérelem lehet.
- Az ügyintéző a saját kérelmét nem bírálhatja el.

További szolgáltatások:

- időpontfoglalás, panasz, fellebbezés (bírság ellen: a bírság `APPEALED` lesz);
- bírságbefizetés NFt-ben az államkasszába;
- adóbevallás (a bér és az SZJA a bérjegyzékből jön), adótartozások;
- ingatlan-nyilvántartás, gépjármű-átírás (a vevő fogadja el és fizeti az illetéket; új forgalmi készül).

Ha az automatikus vagyon- vagy vállalkozási adó levonása fedezethiány miatt nem sikerül, **adótartozás** keletkezik. A következő futás ezt a tételt már nem vonja le még egyszer.

### 3.3 Rendőrségi MDT
- **Keresés:** karakter és rendszám. A járműnél figyelmeztetések jelennek meg: lopott, forgalomból kivont, körözött üzembentartó, kifizetetlen bírság.
- **Esetkezelés:** esetek (`ESET-`), érintettek, esetnapló (csak bővíthető), bizonyítékok (`BIZ-`) őrzési lánccal, tanúvallomások (`TAN-`, csak bővíthető), feljelentések (`FEL-`).
- **Bírság:** csak szolgálatban; saját magának nem szabhatja ki; KRESZ vagy szabálysértési tényállásra; a tényállás **elkövetéskor hatályos** verziójának keretén belül.
  - A büntetőpontok összeadódnak; a limit elérésekor a jogosítványt a rendszer automatikusan visszavonja.
- **Elfogatóparancs:** a rendőr kéri, a bíró hagyja jóvá. Jóváhagyáskor automatikus körözés indul.
- **Körözés:** körözött személy, eltűnt személy, lopott jármű.
- **Letartóztatás:** aktív elfogatóparancs vagy vádpont kell hozzá; egy személy egyszerre egyszer lehet őrizetben.
- **Lekérdezési napló:** a kapitány látja.
- **Szolgálat:** szolgálatba lépés, beosztások, egységek, szolgálati járművek, felszerelés.

### 3.4 Diszpécserközpont
- **Hívások:** virtuális 112 (POLICE / EMS / FIRE), prioritás, státuszgép (NEW → ASSIGNED → EN_ROUTE → ON_SCENE → CLOSED).
- **Egységek:** csak saját intézményi járművel hozhatók létre; az egységhez rendelés csak azonos szolgálaton belüli, szabad egységre megy.
- **Napló és statisztika:** csak bővíthető eseménynapló, üzenetek, válaszidő-statisztika.
- A térképen **csak jogosultsággal** jelennek meg az egységek és az események, és csak a saját szolgálatéi.
- **Pozíciók a GTA VI integrációig:**
  - kézi rögzítés;
  - elkülönített fejlesztői szimuláció (csak `BRIDGE_MOCK=on` és `dispatch_sim_enabled=1` mellett, „SZIMULÁCIÓ” jelöléssel).

### 3.5 Egészségügy
- **Betegadatlap:** csak IC adat (vércsoport, IC allergia, megjegyzés). Szolgálat és `ems.view` kell hozzá, és minden megtekintés naplózott. **Valódi egészségügyi adatot a rendszer nem gyűjt.**
- **Ellátás:** sérülés, vizsgálat, kezelés, műtét (`ems.surgery`). Az anyagfelhasználás az intézményi készletből fogy (a beszerzés a valós gazdaságból jön).
- **Recept:** `REC-`. A kiadáskor a gyógyszer a beteg inventoryjába kerül.
- **Számla és biztosítás:**
  - számla: `SZA-`;
  - a biztosítás (30 nap, `HEALTH_INSURANCE`) a számla 80%-át fedezi, ezt az Államkincstár fizeti az intézménynek;
  - a fennmaradó részt a beteg fizeti.

### 3.6 Igazságszolgáltatás
- **Törvénykönyv (`laws`):** **verziózott**. Az Owner új verziót hirdet (a régi hatálya lezárul, a tartalma megváltoztathatatlan). A kiinduló törvénykönyv 2026-01-01-től hatályos.
- **Büntetés:** mindig az **elkövetéskor hatályos** verzió szerint.
- **Bírósági ügy (`UGY-`):**
  - indítás: büntető vagy szabálysértési ügyet csak ügyész indíthat, polgári keresetet bárki;
  - ügyvitel: bíró és védő kijelölése, tárgyalás, jegyzőkönyv, bizonyíték csatolása;
  - óvadék (`OVA-`): letétben a bíróság számláján, jogerős döntéskor visszajár annak, aki befizette.
- **Ítélet (`ITE-`):**
  - csak a **kijelölt bíró** hozhatja meg;
  - a bírság és a szabadságvesztés a vádpontok összesített keretén belül;
  - a tartalma megváltoztathatatlan (trigger), ügyenként egy hatályos ítélet lehet.
- **Fellebbezés (`FLB-`):** határidőn belül, csak az ügy résztvevője nyújthatja be; **más** bíró bírálja el. Ha helyt ad neki, az ítélet hatályát veszti, és az ügy újratárgyalásra kerül.
- **Jogerő és végrehajtás (`VEG-`):** a jogerő ütemezett esemény (`VERDICT_FINAL`), idempotens. Ekkor indul:
  - bűnügyi nyilvántartás;
  - bírság → Ügyfélkapu, befizetéskor teljesül;
  - szabadságvesztés → BV;
  - kártérítés → alperestől felperesnek, fedezethiánynál folyamatban marad és újrapróbálható.

### 3.7 Büntetés-végrehajtás
- **Időszámítás:** az idő **kizárólag a szerveren** telik (5 percenkénti `PRISON_TICK` és lusta frissítés); a kliens soha nem küld eltelt időt.
  - `REAL` mód (alap): valós idő, kijelentkezve is telik.
  - `ONLINE` mód: csak a játékban töltött idő számít (Game Bridge `CHARACTER_STATE.online`). Kijelentkezéskor az idő **áll**, újracsatlakozáskor sem ír jóvá offline időt. **A büntetés kijelentkezéssel és újracsatlakozással sem kerülhető meg.**
- **Börtönmunka:** a beállított százalékban jóváírás (alap: 50%). Saját magának senki nem írhat jóvá munkát.
- **Egyéb:** feltételes szabadlábra helyezés (ha az ítélet engedi), családi és ügyvédi látogatás, szabadulás, előzmények.

### 3.8 Közlekedési hatóság
- **KRESZ-vizsga:** 10 véletlen kérdés, 30 perc, 80%; a helyes válaszok soha nem mennek ki a kliensnek; vizsgadíj fizetendő.
- **Vizsgák és nyilvántartás:** forgalmi vizsga (vizsgabiztos, nem a saját vizsgája), műszaki vizsga (a jármű tényleges állapota ≥ 40%, 2 évre).
- **Járműügyek:** forgalomból kivonás és visszahelyezés, lakossági parkolási engedély (önkormányzati díj).
- **Engedélyek:** büntetőpontok, hatósági jogosítvány-bevonás.
- Mindez a **meglévő járműrendszerre** épül.

### 3.9 Owner Control Center – Állam fül
Kezelhető:

- intézmények (név, székhely, költségvetés, szabályzat, felfüggesztés);
- rangok, órabérek és IC jogosultságok;
- tagok és vezetők;
- költségvetés-átutalás, közalkalmazotti bérfizetés, szolgálati jármű;
- törvénykönyv (új verzió, hatályon kívül helyezés);
- állami audit-napló.

Minden érzékeny módosításhoz **kötelező indoklás**, és mindegyik audit-naplóba kerül.

### 3.10 Game Bridge bővítés (csak Mock Game Adapter)
Új eseménytípusok:

- `DUTY_START`, `DUTY_END`;
- `INJURY`, `EMERGENCY_CALL`;
- `VEHICLE_CHECK` (szolgálat és `police.mdt` kell, naplózott);
- `ARREST`, `CUSTODY` (csak munkaidő-jóváírás);
- `MEDICAL_TREATMENT`, `LICENSE_CHECK`;
- `CHARACTER_STATE` (jelenlét).

Korlátok:

- A MOCK kliens kizárólag teszt-fiók (`is_test`) karakterein hathat, és élesben technikailag tiltott.
- **Valódi GTA VI integráció nincs**: a bridge egy általános, aláírt HTTP-eseményprotokoll, nem GTA VI API.

## 4. Webes felület
A meglévő prémium dizájn és térkép változatlan. Az új oldalak ugyanazokat a komponenseket használják. A navigáció jogosultság szerint bővül:

| Oldal | Ki látja |
|---|---|
| **Ügyfélkapu** – fülek: Áttekintés, **Dokumentumaim**, **Engedélyeim**, **Bírságaim**, **Hatósági kérelmeim**, Járműügyek, Adóügyek, Egészségügy, Igazságügy | mindenki |
| **Állami intézmények** + törvénykönyv | mindenki |
| **Bírósági rendszer** | mindenki (saját ügyek); bíróság / ügyészség: minden ügy |
| **Rendőrségi MDT** | `police.mdt` |
| **Mentőszolgálati kezelőfelület** | `ems.view` |
| **Diszpécserközpont** (térképpel) | `dispatch.view` |
| **Frakciókezelés** (állomány, beosztás, eszközök, kérelmek, panaszok, fogvatartottak, közlekedési hatóság, elfogatóparancsok) | intézményi tag |
| Adminisztráció → **Állam** | `state.manage` (OOC tulajdonos) |

## 5. Új beállítások (Gazdasági szabályozás)

| Kulcs | Alap | Jelentés |
|---|---|---|
| `fine_due_days` | 14 | bírság befizetési határideje |
| `license_points_limit` / `license_points_days` | 12 / 365 | pontlimit és érvényesség |
| `kresz_exam_fee`, `kresz_pass_pct` | 5 000 / 80 | vizsgadíj, ponthatár |
| `vehicle_transfer_fee`, `inspection_fee`, `parking_permit_days` | 10 000 / 12 000 / 365 | közlekedési díjak |
| `prison_time_mode` | 0 | 0 = REAL, 1 = ONLINE |
| `prison_work_credit_pct` | 50 | börtönmunka jóváírása |
| `appeal_window_minutes` | 1440 | fellebbezési határidő |
| `medical_*_fee`, `insurance_coverage_bps`, `insurance_monthly_fee` | 15 000 / 30 000 / 250 000, 8000, 8 000 | egészségügyi díjak |
| `dispatch_sim_enabled` | 1 | fejlesztői szimuláció (élesben a mock tiltás miatt amúgy sem fut) |

`fine_late_surcharge_bps` (2000) már létezik, de **még nincs bekötve** (lásd ismert hibák).

## 6. Fontos végpontok
A teljes lista élő Swaggerben: `/api/docs` (fejlesztői módban).

- `GET  /api/gov/institutions`, `/gov/institutions/mine`, `POST /gov/institutions/duty/start|end`
- `POST /api/gov/citizen/applications`, `/applications/:id/decide`, `GET /gov/citizen/documents`, `POST /gov/citizen/verify` (nyilvános)
- `POST /api/gov/citizen/fines/:id/pay`, `/tax/declarations`, `/vehicle-transfers`
- `GET  /api/gov/police/search|persons/:ref|plates/:plate`, `POST /gov/police/cases|fines|warrants|bolos|arrests`
- `POST /api/gov/dispatch/112`, `GET /gov/dispatch/board`, `POST /gov/dispatch/calls/:id/assign|status`
- `GET  /api/gov/health/patients/:ref`, `POST /gov/health/events|prescriptions`
- `GET  /api/gov/justice/laws`, `POST /gov/justice/cases`, `/cases/:id/verdict`, `/verdicts/:id/appeal`, `/appeals/:id/decide`
- `GET  /api/gov/prison/me`, `POST /gov/prison/inmates/:id/work|parole`
- `POST /api/gov/transport/kresz`, `/driving-tests`, `/vehicles/:id/inspection|registration`
- `…/api/owner/state/…` – intézmények, rangok, tagok, költségvetés, bér, jármű, törvény, audit
