# CORE 11.1 – javítási jelentés

A 11.1 a CORE 12.0 fejlesztés első lépése, ugyanazon a `core-12.0-dev` ágon. A 11.0 (`core-11.0-dev`, fdd5873) és a korábbi verziók érintetlenek.

## 1. Márkacsere: VOLTERA → ZENGO, IKARON → VARKONY

| Régi munkanév | Ok | Új munkanév | Megjelenített név | Előzetes ütközésvizsgálat |
|---|---|---|---|---|
| VOLTERA | ütközés gyanúja (11.0 védjegy-előszűrés) | `ZENGO` | Zengő („Csendben, messzire”) | Járműipari márkanévként nem találtunk ütközést. Megjegyzés: a Zengő a Mecsek egyik csúcsának neve (földrajzi név, nem védjegy). |
| IKARON | hasonlóság egy ismert magyar buszgyártó nevéhez | `VARKONY` | Várkony | Járműipari márkanévként nem találtunk ütközést. |

Tartaléknevek, ha a jogi ellenőrzés elveti: **Táltos**; a **Delibáb** a Chery „Delivan” elektromos furgonmárkájához hangzásban közel áll, ezért csak második tartalék.

**A jogi (védjegy-) ellenőrzés nyitott feladat.** A státusz az adatbázisban `MUNKANEV_NEM_ELLENORZOTT`.

Megvalósítás (`migrations/0044_core111_brands_devmint.sql`, új migráció – alkalmazott migráció nem módosult):
- új márkák beszúrása; a `vehicle_models` sorokban csak a `brand_code`, `make`, `hu_name` és `legacy_make` változik;
- a régi márkák `active=false`, `UTKOZES_GYANU`; a régi márkaeszközök letiltva;
- **a jármű-azonosítók (model code: `VOLTERA_SZEDAN`, `IKARON_CSUKLOS`), a tulajdonjogok és a szerződések nem változtak** – a teszt (`core120.e2e.spec.ts`) ezt ellenőrzi.

Grafika: a `assets-hu/brands/VOLTERA` és `IKARON` mappák törölve, az új márkák eszközei, a FiveM-erőforrás és a manifest újragenerálva (`assets-hu/tools/*`).

## 2. Beállítások – `javasolt-12.0` tesztprofil

`scripts/economy/profiles/javasolt-12.0.json` (a 10.1 profilra épül, `testOnly: true`):

| Beállítás | Érték | Megjegyzés |
|---|---|---|
| `res_regen_factor_pct` | 150 | bányászati regeneráció 150% – **csak tesztprofil** |
| `demand_taxi_live` | 0 | NPC-taxi élesben kifejezetten KI |
| `ins_pricing_mode` | 1 | értékarányos biztosítás marad |

A csuklós busz (`IKARON_CSUKLOS`, most Várkony Városi 18) `integration_status = NEM_ELERHETO_MODELL` – továbbra sem elérhető. Alkalmazás: `node scripts/economy/apply-profile.js javasolt-12.0` (tulajdonosi végpontokon, indoklással naplózva); a dev DB-n ellenőrizve.

## 3. Az 5 milliárdos fejlesztői kibocsátás nem juthat éles DB-be

- Új tábla: `dev_only_entries (entry_id → journal_entries)`; trigger tiltja az UPDATE/DELETE/TRUNCATE műveletet (a jelölés nem törölhető).
- Visszamenőleges jelölés: minden meglévő `MINT` tétel (dev DB: 4 tétel, összesen 15 milliárd NFt).
- Nem éles környezetben minden új kibocsátás automatikusan jelölést kap.
- Éles környezetben fejlesztői/teszt szövegezésű kibocsátás (`DEV_MINT_PATTERN`) → `DEV_MINT_FORBIDDEN`.
- **Indulási őr:** éles módban a migrációk után `assertNoDevMoney()` fut; ha az adatbázisban fejlesztői jelölésű tétel vagy fejlesztői szövegezésű kibocsátás van, az API **nem indul** (`DEV_MONEY_IN_PRODUCTION`). Így egy dev-dumpból visszaállított éles DB sem használható.
- Teszt: `core120.e2e.spec.ts` – „dev-money guard”.

## 4. Teljesítmény

Lásd `docs/TELJESITMENY_12.0.md`: friss / közepes / nagy DB, 10.0–11.0–12.0 összevetés ugyanarról a DB-pillanatképről, top 10 leglassabb végpont, lekérdezésterv- és indexvizsgálat, a célok teljesülése és az okok.

## 5. Mellékjavítás: statikus ellenőrző

A 11.0-s `validate_fivem.py` a `[nemesis-assets]` mappanév szögletes zárójelei miatt a Lua-szintaxis- és bináris ellenőrzéseknél **csendben egyetlen fájlt sem vizsgált** (glob-minta). Javítva (`glob.escape`); az így ténylegesen lefutó 37 korábban kimaradt ellenőrzés mind átment. Az ellenőrzésszám ezért 71 → 108 (+ 33 új világ-ellenőrzés = 141).
