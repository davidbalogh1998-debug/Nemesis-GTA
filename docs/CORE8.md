# CORE ENGINE 8.0 – LAW ENFORCEMENT (műszaki dokumentáció)

> Ág: `core-8.0-dev` · Verzió: `8.0.0-dev` · A korábbi verziók (`core-7.1-dev` és régebbiek) változatlanok.
> **A rendszer nem éles üzemre kész.** Minden mechanika fiktív videojáték-mechanika; GTA VI API vagy modellazonosító nincs kitalálva.

## 1. Alapelvek és architektúra

- **Moduláris monolit:** a rendőrségi rész a meglévő NestJS-alkalmazás `apps/api/src/police/` modulja (`PoliceModule`).
- **Közös adatréteg:** PostgreSQL + Kysely, közös NFt-főkönyv, közös inventory, közös Gameplay SDK (11 új `police.*` modul).
- **Nincs párhuzamos nyilvántartás.** A rendőr a CORE 4.0 intézményi tag (`institution_members`), a szolgálat a 4.0 `duty_sessions`, a jármű a meglévő `vehicles`. Az eset, bizonyíték, elfogatóparancs, körözés, letartóztatás és bírság a 4.0 táblákban marad, a karakter a `characters` táblában. A 8.0 ezeket bővíti.
- **Fizikai lépések:** csak a Game Bridge-en (`UNIT_POSITION`, `SPEED_EVENT`, `PLATE_READ`, `CAMERA_EVENT`). Hiteles adapter nincs; a Mock adapter csak `is_test` fiókon működik, élesben tiltott.

```
PoliceCore (police.core.ts)  ── officer(): tagság + rangjog ∪ egységjog, szolgálat, felfüggesztés, modulkapcsoló
 ├─ PoliceOrgService         szervezet, beosztás, képzés/vizsga, előléptetés, értékelés, fegyelmi, felszerelés, szolgálati horgok
 ├─ PatrolService            járőregység, státusz, erősítés, jelentés, műszaknapló, élő tábla, UNIT_POSITION
 ├─ TrafficService           igazoltatás, ellenőrzés, bírság, traffipax, ANPR, körözött jármű, baleset, lefoglalás, kiadás
 ├─ CustodyService           intézkedési állapotgép, motozás, lefoglalás, előállítás, őrizet, ügyvéd, kihallgatás, bv. horog, tick
 ├─ InvestigationService     nyomozók, idővonal, fiktív bio-azonosítók, laborösszevetés, fotó, bizonyítéklánc, kamerák
 └─ CommandService           különleges egység, belső ellenőrzés, vezérlőpult, listák, tulajdonosi konfiguráció
```

## 2. Szolgálat és jogosultság

`StateCore.ic()` a 4.0 IC-jogosultság központja, amely a 8.0-ban két szabállyal bővült a `police.*` és `dispatch.*` jogokra:
1. Aktív fegyelmi felfüggesztés esetén `SUSPENDED` hibát ad.
2. Ha a `police_offduty_access` értéke 0 (ez az alapérték), szolgálat nélkül `NOT_ON_DUTY` hibát ad.

Kivétel a `police.warrant.approve` (bírói jóváhagyás).

**`PoliceCore.officer()` hatályos jogai:** rangjogok ∪ egységjogok. Az egységjog csak szolgálatban él; szolgálaton kívül „szunnyadó” jogként listázza a rendszer.

**Szolgálati horgok** (`InstitutionsService.hooks`):
- Szolgálatba lépéskor: felfüggesztés esetén tiltás.
- Szolgálat végén: a felszerelés automatikusan visszakerül, a rendőr kilép az egységből, az üres járőregység feloszlik.

A szolgálathoz kötött Connect-csatornák hozzáférési gyorsítótára kikerülve, ezért a rádió azonnal bezárul.

**OOC és IC elválasztás:** a tulajdonosi szerepkör (`state.manage`) csak konfigurációs végpontokat ér el (`/api/owner/police/*`). Az IC MDT-hez rendőrségi tagság kell.

## 3. Állapotgép (rendőri intézkedés)

```
NYITOTT → IGAZOLTATVA → ELFOGVA → BILINCSBEN* → MOTOZVA → ELŐÁLLÍTVA* → ŐRIZETBEN → KIHALLGATVA → BÍRÓSÁGNAK ÁTADVA → BV. INTÉZETBE SZÁLLÍTVA
            (bármely nyitott állapotból) → SZABADON ENGEDVE                      (* fizikai rész: a játékadapter véglegesíti)
```

**Jogalap:** `TORVENY` (a törvénykönyv hatályos kódjával), `ELFOGATOPARANCS`, `TETTENERES`, `KOZLEKEDESI` vagy `IGAZOLTATAS`.

**Napló és egyediség:**
- Az eseménynapló (`police_action_events`) append-only, trigger védi.
- Egy személynél egy nyitott intézkedés lehet (részleges egyedi index; párhuzamos kérésnél `ACTION_OPEN`).

**Jogellenes fogvatartás és visszaélés ellen:**
- Az őrizet legfeljebb `police_custody_max_min` ideig tart. A `POLICE_TICK` 5 percenként fut: a lejárt őrizetet megszünteti, és belső ellenőrzési ügyet nyit.
- Rendőr elleni intézkedés csak elfogatóparanccsal vagy tettenéréssel indítható, és automatikus IA-ügyet nyit.
- Saját maga és saját alt elleni intézkedés tilos.
- Az OOC vészkioldás indoklást kér, auditált, és IA-ügyet nyit.

**Motozás, lefoglalás, előállítás:**
- **Motozás:** csak listázás, a tárgyak a helyükön maradnak.
- **Lefoglalás:** konténercsere a bizonyítéktár (`EVIDENCE`) konténerébe, `POLICE_SEIZE` tárgyeseménnyel. Egy példányra egyszerre egy aktív lefoglalás (egyedi index).
- **Előállítás:** a 4.0 `police.arrest`, majd a fiktív ujjlenyomat- és DNS-azonosító rögzítése.
- **Bv. befogadás:** a börtönbefogadási horog az intézkedést `BV_BE_SZALLITVA` állapotba zárja.

## 4. Nyomozás, bizonyíték, metagaming

- **Fiktív azonosítók:** a `character_bio_ids` karakterenként egy-egy véletlen `UJJ-XXXX-XXXX` / `DNS-…` azonosítót tárol. Ez nem biometrikus adat.
- **Nyomok és egyezés:**
  - A 7.1 nyom személyre utaló ténye csak ez az azonosító.
  - Egyezést csak a `police_bio_records` ad, vagyis a szabályosan előállított személyek mintái. Az összevetés laborjoghoz kötött és naplózott.
- **Integritás:**
  - Az `evidence_audit` hash-lánc: `sha256(prev | evidence_id | op | old | new)`, advisory lockkal sorosítva.
  - A 4.0 `evidence` és a 7.1 `crime_evidence` sora nem törölhető (`EVIDENCE_IMMUTABLE`).
  - Az audittábla nem módosítható, a láncot `GET /api/owner/police/evidence/verify` ellenőrzi.
- **Ami nem kerül a rendőrhöz:** a 4.0 személy-adatlap nem tartalmaz bandatagságot, alvilági küldetést vagy hírnevet. A riasztás és a kameraesemény sem tartalmaz személyazonosságot.

## 5. Közlekedés

**Bírság:** a 4.0 `issueFine` kezeli (törvénytartomány, büntetőpont, ponthatárnál jogosítvány-visszavonás). A 8.0 indexelt, egyedi `fines.idempotency_key`-t ad hozzá (`0028`), így kettős kérés esetén egy bírság születik.

**Traffipax:**
- A `SPEED_EVENT` esemény a mérést rögzíti.
- A feldolgozás (bírság vagy elvetés) egyszer történhet meg, sorzárral.
- A bírság összege: `speed_fine_base + (túllépés − tűrés) × speed_fine_per_kmh`, a NKRESZ-1 tartományára szorítva.

**Rendszámfelismerés (ANPR):** csak az aktív körözés vagy a bejelentett (`WANTED`) lopás ad találatot. A találat személy nélküli diszpécseresemény (`source = CAMERA`).

**Lefoglalt jármű kiadása:** csak a tulajdonosnak, érvényes forgalmival és biztosítással, visszatartás és körözés nélkül. A díj `GOV_FEE` főkönyvi tétel a rendőrség számlájára, kulcsa `impound-release:<id>`.

## 6. Konfiguráció (tulajdonos)

`/api/owner/police/*` és az Adminisztráció → *Rendőrség* fül. Minden módosítás legalább 10 karakteres indoklást kér, és auditnaplóba kerül.

**Szerkeszthető:**
- egységek: létrehozás, név, létszámkorlát, egységjogok, aktív;
- rendfokozatok: órabér, jogok, előléptetési feltételek;
- képzések: kérdésszám, küszöb, érvényesség;
- eszközök: készlet, aktív, licenc- és integrációs állapot;
- riasztási szabályok: be/ki, prioritás, késleltetés, részletesség;
- térfigyelő kamerák;
- vészkioldás és bizonyíték-integritás ellenőrzése.

**Beállítások** („Rendőrség” csoport):

| Kulcs | Alapérték |
|---|---:|
| `police_offduty_access` | 0 |
| `police_custody_max_min` | 240 |
| `police_lawyer_wait_min` | 15 |
| `speed_fine_base` | 15000 |
| `speed_fine_per_kmh` | 1000 |
| `speed_tolerance_kmh` | 5 |
| `impound_fee_base` | 15000 |
| `impound_fee_daily` | 5000 |
| `camera_retention_days` | 7 |

## 7. Webes felület

- `apps/web/src/police.js` – a `build.py` ezt is beépíti.
- **MDT 2.0 (`#mdt`):** 17 menüpont, jogosultság szerint további kettő (különleges műveletek, belső ellenőrzés). A 4.0 nézetek a menübe ágyazva jelennek meg.
- **Owner:** az Adminisztráció → *Rendőrség* fül.
- A dizájnelemek és a térkép változatlanok.

## 8. Modulok

11 SDK-modul, részletes leírásuk a [`modulok/`](modulok/) mappában található:

- `nemesis-police-org`
- `-patrol`
- `-radio`
- `-traffic`
- `-custody`
- `-investigation`
- `-cameras`
- `-special`
- `-equipment`
- `-ia`
- `-mdt`
