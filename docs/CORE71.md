# CORE ENGINE 7.1-dev – UNDERWORLD: befejezés és validálás (műszaki dokumentáció)

> Ág: `core-7.1-dev` (a `core-7.0-dev` és a korábbi ágak érintetlenek). Verzió: **7.1.0-dev**. **Nem élesítésre kész.**
> A 7.1 a 7.0 specifikáció hiányzó 15–21. pontját teljesíti; a 7.0-ban elkészült funkciókat nem építi újra, csak ahol hiba vagy hiány volt.
> Követelményenkénti állapot: [`MEGFELELOSEG_7.1.md`](MEGFELELOSEG_7.1.md). Modulonkénti fejlesztői leírás: [`modulok/`](modulok/).

## 1. Áttekintés

| Pont | Tartalom | Fő elemek |
|---|---|---|
| 15 | Prison Life | új `prison.life` modul (`apps/api/src/prisonlife`), a 4.0-s `PrisonService` horgokkal bővítve |
| 16 | Gazdasági és RP-egyensúly | auditált kibocsátási napló, globális + karakterenkénti keret, rendőri szorzó, ismétlési csökkenés, kezdő- és áldozatvédelem, helyszíni tiltás, gazdasági jelentések, 30 napos szimuláció |
| 17 | Owner Control Center | új tulajdonosi végpontok és felületi fülek (modulok, statisztika, futások, helyszínek, gazdaság, börtön), minden módosítás indoklással, auditban |
| 18 | Modularchitektúra | 15 előírt modul (`nemesis-*`), bővített manifest (események, jogosultságok, beállítások, tesztek, dokumentáció, adapter), modulkapuzás minden belépési ponton |
| 19 | Tesztelés | 188 meglévő + 22 új automatikus teszt, általános regressziós szabály, megszakadt tranzakció, újraindítás, Mock-védelem, 10 perces / 300 fős terhelés |
| 20 | Teljes RP-folyamat | egyetlen automatikus tesztben, visszakövethető eseménynaplókkal |
| 21 | Leszállítás | ez a dokumentációs csomag + ZIP |

## 2. Prison Life (`prison.life`)

### 2.1 Kapcsolat a meglévő rendszerekkel

```
bíróság (4.0) ── jogerős ítélet ──► PrisonService.admit ──► hooks.afterAdmit (Prison Life)
                                         │                      ├─ korábbi feltételes szabadság visszavonása (új ítéletnél)
                                         │                      └─ tárgyak: megőrzés (PRISON_PROPERTY) / tiltott → bizonyítéktár (EVIDENCE, CONFISCATE)
                                         ▼
                         szerveroldali idő (tickOne) ── munka / jó magaviselet / program jóváírás ── fegyelmi hozzáadás
                                         │
                                         ▼
                         releaseTx ──► hooks.beforeRelease ── tárgyak vissza, visszailleszkedési program, értesítés
```

- A horgok **ugyanabban a tranzakcióban** futnak, és **a modul kikapcsolt állapotában is** – így senki nem ragad bent és tárgy nem vész el.
- Szükségletek (`character_vitals`), képességek (`character_skills`), pénzügyek (főkönyv), inventory és az Interakciós keretrendszer a meglévő szolgáltatásokon át.

### 2.2 Büntetésszámítás

```
cél      = sentence_minutes + discipline_minutes
jóváírás = work_credit_minutes + good_conduct_minutes + rehab_credit_minutes
szabadul, ha served_minutes + jóváírás ≥ cél
feltételes, ha parole_after_minutes != null és served + jóváírás ≥ parole_after + discipline
```

- **Idő**: kizárólag szerveroldali (`last_tick_at` → `now()` különbség). `REAL` módban a kijelentkezés nem állítja meg; `ONLINE` módban
  csak a Game Bridge szerinti jelenlét ideje számít. A kliens semmilyen időadatot nem küldhet; ismételt lekérdezés nem számol duplán
  (sorzár + `last_tick_at` frissítés). Szerverújraindítás után a különbség változatlanul számolódik (teszt).
- **Jó magaviselet**: `prison_good_conduct_pct` % a jogosult időből, ha `conduct ≥ prison_good_conduct_min_conduct` és 24 órán belül nincs hatályos fegyelmi.
- Minden időváltozás idővonal-eseményt kap (`prison_time_events`: ADMIT, SERVED, WORK, GOOD_CONDUCT, REHAB, DISCIPLINE, DISCIPLINE_ANNULLED, PAROLE, PAROLE_REVOKED, RELEASE).

### 2.3 Funkciók

| Funkció | Megvalósítás |
|---|---|
| Börtönmunka, munkakörök | 5 munkakör (Konyha, Mosoda, Karbantartás, Könyvtár, Műhely) min. magaviselettel; `BORTON_MUNKA` interakció szerveroldali időtartammal; beszámítás `floor(perc × (alap % + munkakör-bónusz) / 100)`; napi keret `prison_work_daily_max_min`; képesség-XP; fáradtság |
| Bér | `wage_per_hour` a **BV intézmény számlájáról** (`PRISON_WAGE` jogcím + kibocsátási napló). Fedezet nélkül nincs kifizetés – a felület jelzi |
| Napi rutin | 8 idősáv (Budapest szerinti óra), sávonként engedélyezett tevékenységek; `prison_routine_enforced` kapcsoló |
| Étkezés, pihenés, edzés | sávonként egyszer étkezés (éhség +35, szomjúság +30), pihenés napi max. 6, edzés napi keret (ERONLET XP) |
| Programok | 4 rehabilitációs program; jelentkezés, napi egy foglalkozás, teljesítéskor jóváírás és magaviselet-bónusz |
| Látogatás | a 4.0 kérelem/jóváhagyás után megtartás (±60 perc), stressz −15; elmulasztott látogatás automatikusan MISSED |
| Ügyvéd | privilegizált üzenetváltás csak a kijelölt védővel vagy jóváhagyott ügyvédi látogatóval; az őr nem látja |
| Börtönbolt | 7 áru, napi darab- és összegkeret, kiváltság-felfüggesztés alatt tiltva; a fogvatartott folyószámlájáról a BV számlájára (`PRISON_COMMISSARY`), idempotens |
| Nyilvántartás | fogvatartotti adatlap őröknek (`prison.guard`), idővonal, munka, programok, fegyelmik |
| Fegyelmi | 7 típus, súlyosság 1–5; hozzáadott idő (felső határ `prison_discipline_max_add_min`), magaviselet −10×súly, kiváltság-felfüggesztés; megsemmisítés csak `prison.manage` + indoklás |
| Feltételes szabadság | a 4.0 döntés + `parole_until`; visszavonáskor új fogvatartás a hátralévő idővel |
| Szabadulás, reintegráció | tárgyak vissza; 7 napos program (munka/cégtagság, lakhatás, nincs új ítélet) |
| Bűnügyi nyilvántartás | mentesítés `criminal_record_expunge_days` után (sikeres programmal felezve; fogvatartás és feltételes szabadság alatt nem) |
| Tulajdonos | áttekintés; munkakör-, bolt-, program-, napirend-katalógus szerkesztése mezőszintű whitelisttel és indoklással |
| Fizikai fogvatartás | **BLOCKED_BY_GAME_ADAPTER** – a mozgáskorlátozás és a cella a játékszerver feladata; a szerver csak az állapotot és a jelenlétet kezeli |

## 3. Gazdasági és RP-egyensúly

### 3.1 Kibocsátás (NFt-teremtés NPC-forrásból)

- Minden NPC-forrású bevétel (`CRIME_PAYOUT`, `CRIME_LOOT`, `MARKET_BUYBACK`, `TERRITORY_REWARD`, `INSURANCE_CLAIM`, `PRISON_WAGE`, `LAB_OUTPUT`)
  az append-only `uw_emissions` naplóba kerül a hozzá tartozó főkönyvi tétel azonosítójával (törlés trigger tiltja).
- **Globális keret**: `uw_emission_days` napi sor sorzárral → párhuzamos lezárásoknál sem lépi túl a napi (`crime_daily_payout_cap`) és a
  7 napos (`crime_weekly_payout_cap`) keretet (teszt: 5 párhuzamos lezárás).
- **Karakterenkénti keret**: `crime_char_daily_cap`, `crime_char_weekly_cap` (CRIME_PAYOUT + MARKET_BUYBACK + TERRITORY_REWARD).
- **7.0-s hiba javítva**: a 7.0 csak a `CRIME_PAYOUT`-ot számolta a keretbe, így a feketepiaci felvásárlás és a területi jutalom korlátlan volt.
  Most minden kibocsátás a kereten belül van; keret nélkül a felvásárlás `MARKET_CLOSED`, a tárgy visszagörgetve marad.
- Ellenőrzés: `GET /api/uw/owner/economy/emissions` → `unbackedMoneyEmissions` (kibocsátás főkönyvi tétel nélkül) – tesztben és szimulációban 0.

### 3.2 Kockázat–jutalom

| Mechanika | Beállítás | Hatás |
|---|---|---|
| Rendőri létszám | `crime_police_base_pct` (60), `crime_police_step_pct` (10) | jutalom × min(100, alap + lépés × szolgálatban lévő rendőr) % |
| Ismétlés | `crime_repeat_decay_pct` (20), `crime_repeat_floor_pct` (30) | ugyanazon típus 24 órán belüli sikeres ismétlései csökkentik a jutalmat |
| Ismétlési várakozás | `crime_repeat_cooldown_pct` (50) | minden ismétlés hosszabb várakozást kap |
| Kezdővédelem | `crime_newbie_min_age_h` (24) | új karakter nem tervezhet / csatlakozhat (`NEWBIE_PROTECTION`) |
| Áldozatvédelem | `crime_victim_protect_h` (72) | új karakter ingatlana / járműve nem célpont (`VICTIM_PROTECTED`); saját alt soha (`OWN_ALT`) |
| Multi-account | – | egy felhasználó két karaktere nem lehet ugyanabban az akcióban (`SAME_USER`) |
| Helyszín | `map_locations.metadata.crimeDisabled` | tulajdonosi tiltás (`LOCATION_DISABLED`) |

### 3.3 Jelentések

`GET /api/uw/owner/economy/emissions|compare|inflation`, `POST /api/uw/owner/economy/snapshot|abuse` (az utóbbi indoklással, auditban):
kibocsátás modulonként/naponként, legális–illegális összehasonlítás órabérrel (bruttó és elkobzás/börtönidő utáni), napi pénzmennyiség- és
árindex-pillanatkép (`economy_daily_snapshots`, napi ütemezett feladat), visszaélés-jelentés (kerethez ért karakterek, ismétlődő akciók,
egy felhasználó több karaktere egy csoportban, tisztázatlan pénz körforgása). Szimuláció: [`GAZDASAGI_SZIMULACIO_7.1.md`](GAZDASAGI_SZIMULACIO_7.1.md).

## 4. Owner Control Center (bővítés)

Admin → Alvilág fül új alfülei: **Modulok** (állapot, verzió, függőségek, ráépülők, adapter, ki/be indoklással), **Statisztika és futások**
(típusonkénti statisztika; beragadt futások kiemelve, lezárás visszatérítéssel/anélkül), **Gazdasági egyensúly**, **Helyszínek**
(bűnözés tiltása), **Börtönélet** (áttekintés, katalógusok, ütem). Katalógus: új küldetéstípus másolással (`defs/:code/clone`, inaktívan jön létre),
név/leírás/létszám szerkeszthető. A korábbi (7.0) csoport-, terület-, bizonyíték-, akció-audit változatlan.

**OOC/IC elválasztás**: minden tulajdonosi végpont `crime.manage` / `crime.audit` / `prison.manage` (tulajdonosi) jogot kér – a rendőr karakter
játékosa ezeket nem éri el (teszt: 403), az IC rendőri nézetekben nincs OOC adat (felhasználónév, e-mail, teszt-jelző).

## 5. Modularchitektúra

| Nyilvános név | SDK-azonosító | Függőség |
|---|---|---|
| nemesis-crime | crime.core | core.sdk, life.interactions |
| nemesis-gangs | crime.groups | crime.core |
| nemesis-organizations | crime.organizations | crime.groups |
| nemesis-territories | crime.territory | crime.groups |
| nemesis-heists | crime.heist | crime.core, crime.groups |
| nemesis-robbery | crime.robbery | crime.core |
| nemesis-burglary | crime.burglary | crime.core |
| nemesis-vehicle-crime | crime.vehicle | crime.core |
| nemesis-blackmarket | crime.blackmarket | crime.core |
| nemesis-contraband | crime.contraband | crime.groups |
| nemesis-illegal-economy | crime.economy | crime.core |
| nemesis-street-racing | crime.racing | crime.core |
| nemesis-evidence | crime.evidence | crime.core |
| nemesis-criminal-reputation | crime.reputation | crime.core |
| nemesis-prison-life | prison.life | core.sdk, life.vitals, life.skills, life.interactions |

- A 7.0 `crime.groups` modulja kettévált (bandák / szervezetek), a betörés külön modult kapott (`crime.burglary`) – a meglévő adatok áthelyezése migrációval.
- Manifest (`sdk_modules.meta`): `publicName`, `description`, `events.emits/consumes`, `permissions`, `settings`, `tests`, `docs`, `gameAdapter`
  (`MOCK_ONLY` + „nem működő GTA VI script” megjegyzés a fizikai eseményt használó moduloknál; `VERIFIED` egyiknél sincs).
- Kapuzás: `LifeCore.requireModule(id, mit)` minden új tevékenység belépési pontján → `409 MODULE_DISABLED` (nem 500, nem jogosultsági hiba).
  A lezáró / kivevő / visszatérítő műveletek kikapcsolt modulnál is működnek. Az állapot 2 mp-ig gyorsítótárazott, kikapcsoláskor ürül.
- Moduláris monolit: minden modul ugyanabban a NestJS-folyamatban, közös SDK-val, főkönyvvel és inventoryval.

## 6. Új API-végpontok (összefoglaló)

| Végpont | Jog |
|---|---|
| `GET /api/prison-life/me`, `POST /api/prison-life/{job,programs/enroll,shop/buy,lawyer,record/expunge,visits/:id/conduct}`, `GET /api/prison-life/lawyer` | játékos (saját karakter) |
| `GET /api/prison-life/inmates/:id`, `POST …/inmates/:id/{discipline,job,revoke-parole}` | `prison.guard` (szolgálatban) |
| `POST /api/prison-life/discipline/:id/annul` | `prison.manage` |
| `GET /api/prison-life/owner/overview`, `PATCH /api/prison-life/owner/:kind/:code`, `POST /api/prison-life/owner/tick` | tulajdonos |
| `GET /api/uw/owner/{modules,stats,runs,locations}`, `POST /api/uw/owner/runs/:id/resolve`, `PATCH /api/uw/owner/locations/:id`, `POST /api/uw/owner/defs/:code/clone` | `crime.manage` |
| `GET /api/uw/owner/economy/{emissions,compare,inflation}`, `POST /api/uw/owner/economy/{snapshot,abuse}` | `crime.audit` |

## 7. Új beállítások (Gazdasági szabályozás)

Alvilág – egyensúly: `crime_weekly_payout_cap`, `crime_char_daily_cap`, `crime_char_weekly_cap`, `crime_newbie_min_age_h`, `crime_victim_protect_h`,
`crime_repeat_decay_pct`, `crime_repeat_floor_pct`, `crime_repeat_cooldown_pct`, `crime_police_base_pct`, `crime_police_step_pct`.
Börtön: `prison_good_conduct_pct`, `prison_good_conduct_min_conduct`, `prison_work_daily_max_min`, `prison_work_requires_presence`,
`prison_routine_enforced`, `prison_discipline_max_add_min`, `prison_commissary_daily_cap`, `prison_training_daily_max`, `reintegration_days`,
`criminal_record_expunge_days`. Minden változás indoklással, előzménnyel (meglévő mechanizmus).

## 8. Ütemezett feladatok

| Feladat | Gyakoriság | Tartalom |
|---|---|---|
| `PRISON_LIFE_TICK` | 5 perc | börtönidő, jó magaviselet, szabadulás, reintegráció kiértékelése, elmulasztott látogatások |
| `ECONOMY_SNAPSHOT` | naponta | gazdasági pillanatkép (idempotens) |
| meglévő `CRIME_TICK` | változatlan | kikapcsolt modul lejárt futása → ABORTED + felszerelés-visszatérítés |
