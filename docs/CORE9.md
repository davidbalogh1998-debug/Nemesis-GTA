# NEMESIS CORE 9.0 – WORKFORCE: fejlett munkák és civil játékmenet (technikai dokumentáció)

**Verzió:** 9.0.0-dev · **Ág:** `core-9.0-dev` · **Állapot:** fejlesztői, NEM éles üzemre kész (lásd `ISMERT_HIBAK_9.0.md`, nyitott élesítési feltételek).

## 1. Alapelvek és a meglévő rendszerek

| Elv | Megvalósítás |
|---|---|
| Nincs párhuzamos üzleti, karakter- vagy inventoryrendszer | A WORKFORCE a meglévő karakterekre (`LifeCore`), cégekre, telephelyekre, készletre és főkönyvre (`BizCore`, `ledger_post`) épül. A munkaszerződés és a bérszámfejtés a meglévő `JobsService`. Az ingatlan, a jármű, a diszpécser, a bíróság és a rendőrség szintén a meglévő modulokat használja. |
| Nincs automatikus pénzosztás | Pénz csak igazolt munkából (adapter, szerver, ügyfél vagy négy szem), érvényes szerződésből (órabér az igazolt aktív percekre) vagy valódi ügyletből (vásárlás, számla) származik. |
| Nincs kitalált GTA VI API | A fizikai lépések (jelenlét, kiérkezés, rakodás, oltás, megálló …) a Game Bridge v1 általános eseményein érkeznek: `WORK_PRESENCE`, `WORK_ACTIVITY`, `WORK_EVENT`, `BUS_STOP`. A szerver csak az eseményt és az állapotgépet ismeri. |
| Mock csak teszten | A Mock kliens (`mode=MOCK`) csak `users.is_test` karakterére hathat (`MOCK_LIVE_ACCOUNT`). Az NPC-taxi és az NPC-vontatás keresleti profilja csak tesztkörnyezetben generálódik. |
| NFt virtuális | Nincs valódi pénz, kripto vagy blokklánc. |
| Térkép változatlan | Az építőipar és a munkaterületek absztraktak. A munkahelyek a meglévő térképi helyszínekre és telephelyekre hivatkoznak. |

## 2. Architektúra

```
apps/api/src/workforce/
  wf.core.ts            közös mag: szakma, kapu (wf.core + szakmamodul), szerződés, bizonyítvány, műszak, cég/vezető, számlák
  engine.service.ts     JOB ENGINE: feladat-állapotgép, műszak/jelenlét/aktivitás, munkaviszony, bérkiegészítők
  transport.service.ts  kamion (CORE 3.1 szállítmányra), taxi, busz, futár, autómentő (+ rendőrségi elszállítás)
  technical.service.ts  autószerelő (munkalap), építőipar + 7 szakma (fázis, alvállalkozó, részszámla, átadás)
  resources.service.ts  föld (vétel/bérlet, vetés, aratás), véges lelőhelyek, újrahasznosítás, gyári munka
  commercial.service.ts bolt, étterem, ingatlan, jármű, biztosítás, bank, vagyonőr, hírportál, könyvelő, ügyvéd, közút
  publicsvc.service.ts  mentő és tűzoltó a 4.0 diszpécseren
  business2.service.ts  Business 2.0 (szerepkör, eszköz/flotta, CRM, ajánlat, számla, beszerzés, keretszerződés, P&L, csőd)
  demand.service.ts     keresletvezérelt NPC-megrendelések (fedezett, letétes)
  wf.controller.ts      /api/work/… (játékos, cégvezető, telefon) és /api/owner/work/… (tulajdonos)
  wf.module.ts          SDK-manifesztek (39 modul), horgok, Game Bridge bővítés, ütemezés
scripts/workforce/      professions.py (egyetlen forrás) → gen_seed.py (0033) és gen_docs.py (docs/modulok/nemesis-wf-*.md)
apps/web/src/wf.js      Munka és szakmák, Cégvezérlő, telefonos rendelések, tulajdonosi Munkaerő-fül
```

**Körkörös függőségek nélkül:** a meglévő szolgáltatásokba statikus horgok kapcsolódnak.

| Horog | Szerep |
|---|---|
| `JobsService.extras` | bérkiegészítők |
| `TrafficService.towHook` | lefoglalás → elszállítás |
| `WfHooks` | NPC-elszámolás, számla |
| `OfferHandlers` | ajánlattípusok |
| `JobEngine.hooks[szakma]` | szakmánkénti állapothorgok |

## 3. Job Engine

### 3.1 Munkaviszony

- **Álláshirdetés:** `POST /api/jobs/postings` a meglévő végpont, új mezőkkel: `employmentType` (FULL / PART / CASUAL), `weeklyHours`, `trialDays`, `commissionBps`, `profession`. A feltételek a szerződésbe másolódnak.
- **Szerződés (`/api/work/contracts/:id/…`):**
  - `terms` – feltételek módosítása;
  - `terminate` – RESIGNATION / DISMISSAL / TRIAL_END / MUTUAL, felmondási idővel;
  - `bonus` – prémium, a `wf_bonus_max_pct` korlátjával;
  - `leave` – szabadságkérés, döntés: `leave/:id/decide`;
  - `review` – teljesítményértékelés;
  - `issue` – munkaruha, szerszám vagy szolgálati jármű kiadása a készletből vagy a flottából.
- **Megszűnéskor** (`endContractTx`) automatikusan lezárul a nyitott műszak, megszakadnak a folyamatban lévő feladatok (a lefoglalt anyag visszakerül), és visszajárnak a kiadott eszközök.

### 3.2 Műszak és jelenlét (AFK ellen)

1. A webes műszakkezdés (`POST /api/work/shifts/start`) állapota `PENDING_PRESENCE`.
2. A `WORK_PRESENCE` adapteresemény teszi `ACTIVE`-vá.
3. Jelenlét nélkül a műszak a `wf_presence_timeout_min` után `VOID` lesz, és 0 percet fizet.
4. A `WORK_ACTIVITY` percvödrös: ugyanarra a percre csak egyszer számít, legfeljebb `wf_activity_max_min` percet ad, és az összeg nem lehet több a jelenlét óta eltelt időnél. A bérfizetés csak az így igazolt aktív perceket fizeti.
5. Aktivitás nélkül a műszak a `wf_idle_end_min` után lezárul.

Feladat csak aktív műszakban vehető fel, ha a `wf_require_shift` be van kapcsolva.

### 3.3 Feladat-állapotgép

Minden állapotváltás a `JobEngine.advance` függvényen megy át, a következő ellenőrzésekkel:
- kötött sorrend (`BAD_TRANSITION`);
- fizikai állapot csak adapterrel (`ADAPTER_REQUIRED`);
- minimális szerveridő (`TOO_EARLY`): szakmánként, illetve feladatonként, pl. a szerviz munkaideje;
- négy szem (`SUPERVISOR_REQUIRED`, `SELF_APPROVE`);
- optimista zár (`CONCURRENT`).

Igazolási módok: ADAPTER, SERVER, CUSTOMER, SUPERVISOR. Az ismételt vagy késve érkező adapteresemény `replayed` választ ad, második lépés és második kifizetés nélkül.

Napi feladatkorlát szakmánként és dolgozónként. Saját megrendelés nem vállalható (`SELF_DEAL`, a saját felhasználói fiók többi karakterére is vonatkozik).

### 3.4 Díjazás (a meglévő bérszámfejtésben)

A `JobsService.runPayroll` a műszakbér mellé a `JobEngine.payrollExtras` tételeit adja:
- igazolt feladatok darabbére (`PIECE` × szerződéses egységár);
- jutalék (`value × commission_bps`);
- prémium;
- fizetett szabadság.

A kifizetett tételek `payslip_id`-t kapnak, így a következő bérfizetés nem fizeti ki őket újra (dupla bér ellen). Az SZJA és a járulékok a meglévő szabályok szerint számolódnak.

## 4. Szakmák (36)

Részletek szakmánként: `docs/modulok/nemesis-wf-*.md`.

| Csoport | Szakmák |
|---|---|
| Szállítás | kamionsofőr, taxis, buszsofőr, futár, autómentő |
| Műszaki | autószerelő; építőipari vállalkozás + kőműves, festő, burkoló, villanyszerelő, vízszerelő, asztalos, karbantartó |
| Nyersanyag és termelés | mezőgazdasági dolgozó, halász, bányász, erdész, hulladékgyűjtő, újrahasznosító, gyári munkás |
| Kereskedelem | bolti eladó, szakács, éttermi dolgozó, raktáros, ingatlanközvetítő, járműkereskedő, biztosítási ügyintéző, banki ügyintéző, biztonsági őr, újságíró, könyvelő, ügyvéd, közútkezelő |
| Közszolgálat | mentőszolgálat, tűzoltóság |

**Nincs végtelen nyersanyag:**
- A bemenet nélküli FARM-receptek ki vannak kapcsolva.
- Termény csak földterületen, vetőmagból, növekedési idő után terem.
- A lelőhelyeknek kapacitásuk, napi regenerációjuk, feladatonkénti maximumuk és üzemeltetési költségük van.
- A kitermelt áru a cég valódi készletébe kerül. Megszakításkor a kitermelt, de be nem szállított mennyiség visszakerül a lelőhelyre.

## 5. Business 2.0

| Terület | Megvalósítás |
|---|---|
| Szerepkörök | `business_positions`: CEO, MANAGER, HR, FINANCE, OPERATIONS, SALES, STAFF – a pénzügyi műveletek szerepkörhöz kötöttek |
| Eszköz és flotta | céges jármű a meglévő típuskatalógusból (`vehicles.owner_business_id`), gép, szerszám, berendezés (vételár a kincstárnak), kivezetés |
| CRM | ügyfelek, rendelésszám, forgalom (a kifizetett számlákból) |
| Árajánlat | általános (GEN), jármű, biztosítás, őrzés, ügyvéd, könyvelés, építés; elfogadás: `POST /api/work/offers/:id/accept` |
| Számla | ÁFA a `vat_bps` szerint; határidő; kiegyenlítés főkönyvön (`INVOICE_PAYMENT`); lejárt → OVERDUE; NPC-megrendelő számláját a letét fizeti |
| Beszerzés | NPC-forrásból (napi kerettel, fizetés azonnal) vagy B2B (a beszállító visszaigazol és a saját készletéből kiszállít). Az áru mindkét esetben a **raktáros bevételezésével** kerül készletre; vezetői bevételezés csak raktáros hiányában, jutalék nélkül, naplózva. B2B számla a bevételezéskor. |
| Keretszerződés | rögzített egységár, ismétlődő szállítás (mindegyik külön beszerzés, bevételezés és számla) |
| Eredménykimutatás | tételtípusonként a cég főkönyvi postingjaiból, működési és tőkemozgások elkülönítve, kintlévőség és tartozás |
| Hírnév | az ügyfél-értékelések átlaga |
| Cég eladása | a meglévő `businesses/:id/for-sale` és `buy` |
| Csőd | lejárt (türelmi időn túli), fedezetlen tartozás → eljárás (új kötelezettség tiltva) → rendezés vagy tulajdonosi felszámolás: a cégszámla egyenlege arányosan a hitelezőknek, a cég megszűnik, a szerződések lezárulnak |
| Szabad árazás | a szabályozott sávon belül (`wf_price_min_pct` … `wf_price_max_pct` a katalógus- vagy összetevőárhoz képest) |

## 6. NPC-kereslet (nem teremt pénzt)

- **Fedezet:** a tulajdonos átvezet a kincstárból (`DEMAND_FUNDING`), és naponta a beszedett adóbevétel `demand_tax_recycle_bps` hányada kerül a keretbe. Egyik sem kibocsátás.
- **Generálás:** naponta, idempotensen. A darabszám a profil alapértéke × a kínálat (aktív szolgáltató cégek száma). Az ár a sávon belül van, a tegnapi teljesítési arány szerint rugalmasan. A napi plafon `demand_daily_budget_cap`. Kínálat nélkül nincs generálás.
- **Letét:** generáláskor `NPC_DEMAND → NPC_DEMAND_ESCROW`. Kifizetés csak igazolt teljesítéskor, a minőséggel arányosan; nettó a cégnek, ÁFA az adóbevételbe. A maradék, a lejárt és a meghiúsult rendelés összege visszakerül a keretbe.
- **Elvállalás:** cégvezető, csak ha van megfelelő szakmájú dolgozója. Taxi, futár, fuvar, szerviz, építés, lakossági vásárlás (valódi készletből), vontatás, útjavítás, rendezvénybiztosítás.

## 7. Webes felület

| Felület | Tartalom |
|---|---|
| **Munka és szakmák** | Munkahelyem (szerződések, műszak, kereset, értékelés, bizonyítvány, eszközök), Álláskeresés, Feladatok (börze, saját; részletek az állapotgéppel és az adapterlépésekkel), Rendelés (telefon: taxi, autómentő, csomag, szerviz, buszjegy), Ajánlatok és számlák, Hírportál, Közszolgálat |
| **Cégvezérlő** | vezérlőpult, dolgozók és szerepkörök (hirdetés, prémium, értékelés, elbocsátás, eszközkiadás), megrendelések (beszerzés, B2B, NPC-börze), ajánlatok és számlák (CRM), eszközök és járművek, pénzügy |
| **Tulajdonosi Munkaerő-fül** | szakmák (aktív, napi korlát, bizonyítványok), munkakör-alapbérek, lelőhelyek és kapacitások, NPC-profilok és keret, statisztikák |

A modulok ki- és bekapcsolása a meglévő modulkezelőben történik. Minden érzékeny módosítás indoklást kér és auditnaplóba kerül.

## 8. Ütemezés

| Ütem | Feladatok |
|---|---|
| `WF_TICK` (percenként) | jelenlét-időtúllépés, AFK-zárás, felmondási idő lejárta, NPC-lejárat |
| `WF_DAILY` (naponta) | adó-újrahasznosítás, NPC-generálás, lejárt számlák, csődvizsgálat, őrzési díjak, lelőhely-regeneráció |

## 9. Migrációk

- `0032_core90_workforce.sql`: séma.
- `0033_core90_seed.sql`: 36 szakma, 22 munkakör, 19 tárgy, 8 képzés, termények, földek, lelőhelyek, buszjáratok, keresleti profilok, 39 SDK-modul.
- `0034_core90_fixes.sql`: engedélytípusok, készletmozgási okkódok, céges járműtulajdon.

Részletek: `MIGRACIO_9.0.md`.
