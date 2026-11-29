# CORE ENGINE 7.0-dev – NEMESIS UNDERWORLD (műszaki dokumentáció)

> Ág: `core-7.0-dev` · Állapot: **fejlesztői előzetes, nem éles** · A korábbi verziók (3.0–6.0) érintetlenül megmaradtak.
> Minden bűnözési mechanika **fiktív, absztrakt játékmenet**. Valós bűnözési módszer, recept, eljárás vagy biztonsági rendszer
> leírása nincs a kódban, az adatokban vagy a felületen. Valódi pénz, kriptovaluta, blokklánc nincs – az NFt kizárólag virtuális.

A specifikáció (csatolmány) a 14. pontnál (Criminal Reputation) megszakadt; a 14. pont a megadott elemekkel
(egyéni bűnözői hírnév, szervezeti hírnév, küldetéstapasztalat, szervezeti megbízhatóság) készült el. Ha a dokumentumnak
van folytatása (15+ pont), az nincs megvalósítva.

## 1. Felépítés

```
apps/api/src/underworld/
  uw.core.ts            közös segédréteg (szerveroldali véletlen, fejtörők, számlák, tagság, hírnév, védett zóna)
  crime.service.ts      Crime Engine – állapotgép, lépések, lezárás, jutalom, nyomok, riasztás, ütem
  groups.service.ts     Gang Engine + Organized Crime (egy tábla, kind = GANG / ORG)
  territory.service.ts  Territory Engine – befolyás, irányítás, ciklusjutalom, befolyáscsökkenés
  vehiclecrime.service.ts járműbűnözés (állapot ≠ tulajdonjog), bejelentés, körözés, visszaszerzés, biztosítás
  market.service.ts     feketepiac, csempészáru-műhely, tisztázás, elkobzás, illegális eredménykimutatás
  racing.service.ts     utcai versenyek (letét, díjazás, Game Bridge időmérés)
  evidence.service.ts   Evidence Engine – helyszínelés, laborvizsgálat, hozzáférés, kezelési lánc
  uw.owner.service.ts   saját bizalmas profil, tulajdonosi katalógusok és auditok
  uw.controller.ts      /api/uw/…  és  /api/uw/owner/…
  uw.module.ts          SDK-regisztráció, Game Bridge-bővítés, ütemező
apps/web/src/uw.js      Alvilág oldal, Bűnügyi nyomok oldal, tulajdonosi „Alvilág” fül
migrations/0018_underworld.sql, 0019_underworld_seed.sql, 0020_underworld_fixes.sql
```

**Kötelező elvek a kódban:**

| Elv | Megvalósítás |
|---|---|
| Nincs párhuzamos gazdaság | Minden pénzmozgás a meglévő kettős könyvelésű, hash-láncolt főkönyvön, új **jogcímekkel** (CRIME_PAYOUT, ILLEGAL_PURCHASE, ILLEGAL_SALE, CONFISCATION, LAUNDERING, GROUP_*, TERRITORY_REWARD, RACE_*, INSURANCE_CLAIM). „Tisztázatlan készpénz” = új számlatípus (DIRTY_CASH) ugyanazon a főkönyvön. |
| Tárgyak | Minden tárgymozgás a meglévő inventory-n, `item_events` naplóval (új fajták: LOOT, CONFISCATE, BM_*, LAB_*, GROUP_*, CRIME_USE). Új tárolótípusok: CRIME_GROUP, LAB, EVIDENCE. |
| Jogosultság | Meglévő szerepkör-rendszer: `crime.use` (játékos), `crime.manage` (SUPER_ADMIN+), `crime.audit` (OWNER). IC rendőri jogok a CORE 4.0 intézményi rangokból (`police.evidence`, `police.mdt`) + szolgálatban lét. |
| Kliens nem dönt | Siker, jutalom, zsákmány, nyom, riasztás: szerveroldali, a futás titkos magjából (HMAC) számolva. A fejtörő megoldása soha nem hagyja el a szervert. |
| Fizikai cselekvés | Csak Game Bridge (`CRIME_STEP`, `RACE_CHECKPOINT`, `RACE_FINISH`) igazolhatja. Jelenleg csak a Mock Adapter, kizárólag teszt-fiók karakterére. |
| Bizalmasság | Tagság, hírnév, illegális vagyon, nyomok: kívülállónak `404` (a létezés sem derül ki). Terület: a térképen mindig STAFF láthatóság. |

## 2. Modulok (Gameplay Module SDK)

A CORE 6.0 SDK-n regisztrált 12 modul (mind `7.0.0-dev`, függőségekkel): `crime.core`, `crime.groups`, `crime.territory`,
`crime.robbery`, `crime.heist`, `crime.vehicle`, `crime.blackmarket`, `crime.contraband`, `crime.economy`, `crime.racing`,
`crime.evidence`, `crime.reputation`. A 6.0-ban „tervezett” `game.crime` esernyőmodul ACTIVE lett (a crime.* modulok valósítják meg).
Egy modul kikapcsolásakor a hozzá tartozó bűncselekmény-típusok zárolva jelennek meg és nem indíthatók (`MODULE_DISABLED`).
Interakciókezelők (Interaction Engine): `BUNOZES_LEPES` (fejtörős lépés), `HELYSZINELES`, `LABORVIZSGALAT`.
Az SDK új, visszafelé kompatibilis kiterjesztése: `InteractionHandler.duration` – futásonkénti időtartam (1 mp – 10 perc közé szorítva).

## 3. Crime Engine

Minden bűncselekmény-típus (`crime_defs`) tartalma: egyedi azonosító, kategória, nehézség, kockázat, előfeltételek
(tárgyak – fogyó / nem fogyó, hírnév, csoporttípus és -szint, NPC-kapcsolat, helyszíntípusok, minimális rendőri létszám),
résztvevői korlát és szerepek, lépések, időkorlát, megszakíthatóság, karakter / helyszín / célpont várakozás, napi helyszíni keret,
jutalomszabály (pénz-tartomány, zsákmány esély + mennyiség, hírnév, csoport-XP), nyomszabály, rendőrségi riasztás (esély, késleltetés, prioritás).

**Állapotgép:** `PLANNING → ACTIVE → SUCCEEDED | FAILED | ABORTED | EXPIRED`.

| Lépés | Ki igazolja |
|---|---|
| fizikai (`physical: true`) – megérkezés, menekülés, átadás | Game Bridge `CRIME_STEP` (most: Mock, csak teszt-fiók) |
| fejtörő (`KODFEJTES`, `SORRENDBE`, `IDOZITES`) | webes kliens → Interaction Engine futás → szerveroldali ellenőrzés |

A fejtörők általános logikai/ügyességi feladványok (számsor kitalálása találat-visszajelzéssel; csempék sorba rendezése egy
megadott számtani kulcs szerint; beküldés egy időablakban, szerveridő szerint mérve) – semmilyen valós rendszert nem modelleznek.
Szerephez kötött lépést csak a szerep birtokosa végezhet. Kísérletszám: `crime_stage_attempts` beállítás.

**Lezárás (egyszer, idempotensen):** a futás sora zárolva; ha már nem ACTIVE, nincs második kifizetés. Pénz: a definíció tartományán
belül a szerver magjából, a **napi NPC-kifizetési keret** (`crime_daily_payout_cap`) maradékáig, **tisztázatlan készpénzként**;
csoportos akciónál 20% a csoport tisztázatlan kasszájába. Zsákmány a vezetőhöz (ha nem fér el: a csoport raktárába).
Hírnév, kategóriánkénti tapasztalat, tagi megbízhatóság (+2 / −1), csoport-XP és -hírnév, várakozások, nyomok (sikertelen akciónál is),
betörésnél a tulajdonos értesítése **a tettes adatai nélkül**.

**Farmolás ellen:** karakterenkénti várakozás, helyszíni várakozás, célpont-várakozás, napi helyszíni keret, egy helyszínen
egyszerre egy aktív esemény (0020-as egyedi index), egy karakter egyszerre egy eseményben, napi kifizetési keret, védett RP-zónák.

**Rendőrségi riasztás:** indításkor a szerver eldönti; késleltetve a bűnözési ütem hozza létre a CORE 4.0 diszpécserhívást
(`source = CRIME_ENGINE`), idempotensen, személyes adat nélkül.

## 4. Bandák és bűnszervezetek

Egy tábla (`crime_groups.kind`): GANG / ORG. Alapítás díja a főkönyvön (beállítás), ORG-hoz minimális hírnév.
Rangok hierarchiával (`parent_role_id`), belső jogosultságokkal (MANAGE, INVITE, KICK, PROMOTE, TREASURY, INVENTORY, MISSIONS,
TERRITORY, DIPLOMACY, LAB, LAUNDER) és kifizetési részesedéssel. Meghívás (lejárattal), elfogadás, kilépés, kizárás, rangkezelés,
vezetőváltás. Kassza (tiszta + tisztázatlan) a főkönyvön, közös raktár az inventory-n, ingatlan/jármű **hozzárendelése**
(tulajdonjog nem változik), szövetség / fegyverszünet (elfogadással), rivalizálás (egyoldalú), NPC-kapcsolati háló (ORG),
csoporttörténet, belső kommunikáció a Connecten (CRIME_GROUP tulajdonú privát kategória, csak aktív tag fér hozzá),
feloszlatás (a vagyon a vezetőhöz kerül, a raktárnak üresnek kell lennie). Tulajdonos: bizalmas lista/részletek, felfüggesztés –
mind indoklással, auditnaplóval.

## 5. Területek

A határt a meglévő **Térképszerkesztő** rajzolja (új helyszíntípus: TERRITORY – mentéskor mindig STAFF láthatóság, a nyilvános térképen soha).
Típus: NORMAL (befolyásszerzés, ciklusjutalom), NEUTRAL (nincs befolyás), PROTECTED (védett RP-zóna: bűnözési esemény és illegális
verseny tilos a sokszögön belül). Befolyást a „Terület felderítése” küldetés ad; rivális pontvesztés; irányításhoz el kell érni a
`territory_control_min` küszöböt és meg kell előzni a jelenlegi irányítót. Ciklus (`territory_reward_cycle_h`): jutalom a
csoport tisztázatlan kasszájába, **területenként és ciklusonként egyszer** (egyedi kulcs), utána befolyáscsökkenés. A játékos csak a
saját csoportja pontjait és a nyilvános rangsort látja.

## 6. Heist (nagy akciók)

Bank, ékszerbolt, kaszinó, raktár, pénzszállító + bármely tulajdonos által konfigurált típus (`crime_defs`). Szerepek min/max
létszámmal (Vezető, Technikus, Biztosító, Sofőr), csoportszint, fogyó felszerelés, többlépéses állapotgép fizikai és fejtörős
lépésekkel, időkorlát, megszakítás, konfigurálható jutalom, rendőrségi riasztás, nyomok, visszajátszás/duplikáció elleni védelem.

## 7. Rablás és betörés

Bolt / benzinkút, lakás / ingatlan (saját vagy kulccsal használt ingatlan tilos), üzleti küldetés. Zsákmány szerveroldalon,
tulajdonosi értesítés, rendőrségi esemény, helyszínenkénti várakozás és napi keret. Játékos ingatlanból valódi tárgy nem tűnik el
(`crime_player_property_loot = 0` – a zsákmány NPC-forrásból keletkezik).

## 8. Járműbűnözés

A bűnügyi állapot (`vehicle_crime_status`: CLEAR, STOLEN, WANTED, RECOVERED, CHOPPED) **elkülönül a tulajdonjogtól**: lopás után
a tulajdonos változatlan, csak a birtokos (`holder_character_id`) változik. Bejelentés → körözött (rendőrségi lista, tettes nélkül),
visszaszerzés (rendőr, szolgálatban), biztosítás (60%, ≥ 24 óra után vagy megsemmisülés esetén, esetenként egyszer, a főkönyvön),
előzmények. Ellopott jármű újra nem lopható, versenyre nem nevezhető.

## 9. Feketepiac, csempészáru, illegális gazdaság

* **Feketepiac:** csak csoporttag, alvilági ismertség vagy titkosított telefon birtokában (egyébként 404). Fiktív áruk ritkasággal,
  korlátozott készlettel, napi pótlással, kereslet- és készletfüggő NFt-árral, ismertséghez / csoporthoz kötött tételekkel,
  visszavásárlással. Csoportos kereskedés a csoport tisztázatlan kasszájából. Kockázati esemény: névtelen bejelentés (adat nélkül).
* **Csempészáru-műhely:** csak csoporthoz rendelt ingatlanban; fiktív komponensekből időzített ciklus, kapacitás, „feltűnés”;
  magas feltűnésnél razzia (a készlet a bizonyítéktárba, nyom keletkezik, a műhely lezárul). Valós eljárás nincs.
* **Tisztázás:** absztrakt állapotváltás – tisztázatlan → kincstári letét → átfutás után tiszta (bankszámla), díjjal és napi kerettel.
* **Elkobzás:** szolgálatban lévő rendőr, saját intézménye esetének gyanúsítottjánál, indoklással (tisztázatlan pénz → kincstár,
  fiktív illegális tárgyak → bizonyítéktár, függő tisztázás → lefoglalva, esetjegyzet, audit).
* **Kimutatás:** a játékos/csoport 30 napos illegális bevétel-kiadás kimutatása jogcímenként (a főkönyvből); tulajdonosi audit indoklással.

## 10. Utcai versenyek

Szervezés (útvonal ellenőrzőpontokkal, körök, kategória, legális/illegális, nevezési díj, szervezői jutalék ≤ beállítás, díjfelosztás),
nevezési díj a verseny **letétszámlájára** (RACE_ENTRY), visszalépés/elmaradás → visszatérítés, rajt, időmérés kizárólag
Game Bridge-ről (sorrend és monoton idő ellenőrizve), lezárás a mért idők alapján, díjazás a letétből (legális: bankszámla,
illegális: tisztázatlan), versenyzői statisztika. Illegális verseny: kívülállónak nem látszik, rendőrségi bejelentés esélye, védett zóna tiltott.
`verification = MOCK_ONLY` – a valós járműmozgás igazolása későbbi, hiteles játékadapterre vár.

## 11. Evidence Engine

Nyom: egyedi azonosító (NYOM-…), forrás (akció / razzia), esemény, helyszín, időpont, típus, minőség, megőrzési idő, állapot,
tárolási hely, hozzáférési lista, **hash-láncolt kezelési napló**. A tettesre utaló tények (nem, testalkat, csoportjelzés, jármű adatai,
személy) **rejtettek**: 1. szint begyűjtéskor, 2. szint laborvizsgálattal, 3. szint (személy) csak ≥ 70% minőségű nyomból, második
vizsgálattal – és mindig **csak az adott esetben**. Begyűjtéskor CORE 4.0 esetbizonyíték lesz belőle (bizonyítéktár, őrzési lánc,
bíróság) – a leírás tettesre utaló adatot nem tartalmaz. Láthatóság: begyűjtő, az eset rendőr-résztvevői, az eset vezetője,
kifejezett hozzáférés (indoklással) – mindenki másnak 404.

## 12. Bűnözői hírnév

Egyéni alvilági ismertség (a 6.0 `criminal_reputation` táblán), szintnév, kategóriánkénti küldetéstapasztalat, szervezeti hírnév
és szint (XP-ből), tagi megbízhatóság. Csak a saját karakter láthatja (`/api/uw/reputation`); a tulajdonos indoklással tekinthet be.

## 13. API (összefoglaló)

Játékos (`crime.use`): `GET /uw/crimes`, `GET /uw/crimes/targets`, `GET|POST /uw/runs`, `POST /uw/runs/{join,leave,start,stage,guess,submit,abort}`,
`GET|POST /uw/groups`, `POST /uw/groups/{invite,invite/respond,leave,kick,role,roles,lead,settings,deposit,withdraw,stash,assets,assets/remove,relations,relations/respond,contacts,dissolve}`,
`GET /uw/territories`, `GET /uw/vehicles`, `POST /uw/vehicles/{report,claim}`, `GET /uw/market`, `POST /uw/market/trade`, `GET /uw/market/history`,
`GET|POST /uw/labs`, `POST /uw/labs/{stock,batch,collect}`, `GET|POST /uw/launder`, `GET /uw/report`, `GET /uw/groups/report`,
`GET|POST /uw/races`, `POST /uw/races/{enter,withdraw,start,finish}`, `GET /uw/reputation`.
Rendőr (IC jog + szolgálat): `GET /uw/police/evidence`, `POST /uw/police/evidence/grant`, `GET /uw/police/wanted`, `POST /uw/police/recover`,
`GET /uw/police/vehicle-history`, `POST /uw/police/confiscate`; helyszínelés/labor: `POST /life/interactions/start` (HELYSZINELES / LABORVIZSGALAT).
Tulajdonos: `/uw/owner/{overview,catalog,defs/:code,market/:code,recipes/:code,contacts/:code,groups/list,groups/:id/view,groups/:id/suspend,territories/list,territories/:id,economy/audit,evidence/audit,evidence/:id/verify,runs/audit,tick}`.
Game Bridge v1 új eseménytípusok: `CRIME_STEP {characterId, runId, stage, outcome}`, `RACE_CHECKPOINT {characterId, raceId, checkpoint, atMs}`, `RACE_FINISH {characterId, raceId, atMs}`.

## 14. Ütemezett feladatok

`CRIME_TICK` (percenként, idempotens kulccsal): esedékes riasztások, lejárt akciók, lejárt nyomok, esedékes tisztázások, razzia-esély,
feketepiaci készletpótlás. `TERRITORY_CYCLE` (ciklusonként): jutalom + befolyáscsökkenés. Kézi indítás: `POST /uw/owner/tick`.

## 15. Beállítások („Alvilág” csoport a Gazdasági szabályozásban)

`crime_enabled`, `crime_daily_payout_cap`, `crime_min_police_on_duty`, `crime_player_property_loot`, `crime_stage_attempts`,
`crime_evidence_retention_h`, `gang_found_fee`, `org_found_fee`, `org_found_min_rep`, `group_invite_hours`, `laundering_fee_pct`,
`laundering_daily_cap`, `laundering_delay_min`, `blackmarket_price_sensitivity`, `territory_reward_cycle_h`, `territory_control_min`,
`territory_decay_per_cycle`, `race_house_cut_max_bps`. Minden módosítás indoklással, a beállítás-előzményekben.
