# CORE ENGINE 6.0-dev – NEMESIS LIFE (műszaki dokumentáció)

> Ág: `core-6.0-dev`. Verzió: `6.0.0-dev`. **Nem élesíthető** – lásd [`ISMERT_HIBAK_6.0.md`](ISMERT_HIBAK_6.0.md).
> A korábbi verziók (`master`/`v3.1.0`, `core-4.0-dev`, `core-5.0-dev`) változatlanok.

A NEMESIS LIFE a karakterek mindennapi életét adja: életállapot, étel és ital, egészségügy, képességek, oktatás, lakás, ruházat, IC
kapcsolatok, hírnév, IC telefon és egy általános interakciós keretrendszer, moduláris SDK-ra építve. **Nincs párhuzamos karakter- vagy
gazdasági rendszer**: minden a meglévő karakterekre, a PostgreSQL + Kysely adatrétegre, az NFt főkönyvre (kettős könyvelés, hash-lánc),
az inventory-ra (`item_catalog` / `item_instances` / `item_events` / `containers`), az okmányrendszerre (aláírt `documents`), az
engedélyekre (`character_licenses`), az egészségügyi naplóra (`medical_events`), a diszpécserre és a Game Bridge-re épül.

## 1. Felépítés

```
apps/api/src/life/
  sdk/sdk.ts               – SDK típusok, semver, konfigurációs séma, függőségi sorrend
  sdk/registry.service.ts  – modulregisztráció, korlátozott (fagyasztott) modulkontextus, be/kikapcsolás, konfiguráció, előzmények
  life.core.ts             – közös segédfüggvények (tranzakció, zárolás, idempotencia, díjfizetés, naplózás)
  vitals.service.ts        – életállapot (lusta számítás, csak online idő)
  food.service.ts          – fogyasztás, főzés, szavatosság
  health2.service.ts       – sérülés, eszméletvesztés, EMS, ellátás, rehabilitáció, kórház, végleges halál, hagyaték
  skills.service.ts        – képességek, XP-szabályok
  education.service.ts     – képzés, tanóra, vizsga, bizonyítvány, lejárat
  housing.service.ts       – bútorok, kulcsok, tárolók, közüzem
  clothing.service.ts      – ruházat, szettek, egyenruha
  relationships.service.ts – IC kapcsolatok, házasság, válás, közös tulajdon, végrendelet
  reputation.service.ts    – hírnév, értékelések, bizalmas bűnözői megítélés
  phone.service.ts         – IC telefon, SIM, SMS, hívásnapló, mobilbank, alkalmazások, taxi, 112
  interactions.service.ts  – interakciós keretrendszer
  builtin-modules.ts       – a 13 beépített modul regisztrációja és interakció-kezelői
  assets-catalog.service.ts– magyarosítási eszközkatalógus
  life-owner.service.ts    – tulajdonosi irányítás (katalógusok, áttekintés)
  life.controller.ts       – /api/life/* (játékos) és /api/owner/life/* (tulajdonos), 92 végpont
  life.module.ts           – bekötés: Game Bridge-típusok, ütemező, munkaügyi és intézményi horgok
```

Migrációk: `0012_core51.sql` (5.1), `0013_life.sql` (50 új tábla, kiterjesztett CHECK-ek), `0014_life_seed.sql` (katalógusadatok),
`0015_doc_subject.sql` (több szakmai bizonyítvány egy karakternél). Részletek: [`MIGRACIO_6.0.md`](MIGRACIO_6.0.md).

Webes felület: `apps/web/src/life.js` (a meglévő `app.js` dizájnelemeivel – hero, panel, stat, táblázat, fülek, sáv; **a prémium
dizájn nem változott**), a build az `app.js` zárt függvényén belülre fűzi.

## 2. Modulok (SDK)

| Modul | Állapot | Tartalom |
|---|---|---|
| `core.sdk` | aktív | az SDK maga |
| `life.vitals`, `life.food`, `life.health`, `life.skills`, `life.education`, `life.housing`, `life.clothing`, `life.relationships`, `life.reputation`, `life.phone`, `life.interactions`, `world.assets` | aktív | a LIFE funkciói |
| `game.crime`, `game.police`, `game.jobs`, `game.vehicles`, `game.fuel`, `game.housing`, `game.hungarian-assets`, `game.hud`, `game.npc`, `game.world-events` | **tervezett** | CORE 7.0+; implementáció nélkül nem kapcsolható be |

Modul csak akkor kapcsolható ki, ha nincs aktív, rá épülő modul (`HAS_DEPENDENTS`); kikapcsolt modul interakciói `MODULE_DISABLED`
hibát adnak. Minden állapot- és konfigurációváltozás indoklással, előzménytáblában (`sdk_module_history`) és audit-naplóban.
Fejlesztői leírás: [`SDK.md`](SDK.md).

## 3. Életállapot (Character Life)

Értékek (0–100): életerő, jóllakottság, hidratáltság, energia, fáradtság, higiénia, stressz, állóképesség; testhő; véralkohol (‰).

- **Lusta számítás**: lekérdezéskor és minden változásnál a `last_calc_at` óta eltelt időt számolja – de **csak a játékban töltött
  (online) időt**. A jelenlétet a Game Bridge `CHARACTER_STATE` eseménye jelenti (`character_presence`).
- **Kijelentkezett karakter védelme** (`life_offline_protection=1`, alap): kijelentkezve semmi nem romlik. A véralkohol valós időben bomlik.
- A szükségletek **önmagukban soha nem ölnek**: üres éhség/szomjúság csak a `life_needs_health_floor` (alap 25) határig csökkenti az életerőt.
- Hatások: munkaképesség, sprint, vezetés (véralkohol > 0,3 ‰ → nem vezethet), munkahatékonyság %, képességfejlődés %, mozgás %, figyelmeztetések.
- Minden változás `vitals_events` napló, egyedi kulccsal (karakter, forrás, hivatkozás) → idempotens.
- Ütemek, határok: Owner → Gazdasági szabályozás → „Életvitel – …” csoportok (indoklással, naplózva).

## 4. Étel és ital

- Fogyasztható tételek: `consumables` (tápérték, hatások, alkohol, szavatosság, hűtési szorzó, ehető-e nyersen). 4 főzési recept (`cooking_recipes`).
- **Fogyasztás** (`POST /api/life/food/consume`): egy tranzakcióban sorzárolás → darabszám csökkentés → életállapot-változás →
  `consumption_log` (egyedi kulcs) → `item_events` `CONSUME`. Azonos kulccsal ismételt kérés egyszer hat; párhuzamos kérésekből
  pontosan annyi sikerül, ahány darab van.
- **Szavatosság** a tétel `produced_at` idejéből; **áthelyezéssel / átadással nem frissíthető** (az inventory egyesítéskor a régebbi
  időpont marad – 6.0-s javítás). Hűtőben (bútor) lassabban romlik. Lejárt étel csak kifejezett megerősítéssel ehető, és ételmérgezést okozhat.
- **Főzés**: `FOZES` interakció konyhapulttal rendelkező, hozzáférhető ingatlanban; a hozzávalók levonása és a kész étel kiadása egy tranzakcióban.
- Vásárlás: a meglévő állami/NPC bolt (`/api/inventory/shop`) és a játékosboltok – új bolti rendszer nincs.

## 5. Egészségügy 2.0

- Sérülést **csak a Game Bridge** jelenthet (`DAMAGE` esemény; a Mock Adapter csak teszt-fiók karakterére). Fajták: sebesülés,
  csonttörés, vérzés, égés, mérgezés, agyrázkódás, zúzódás; testrész, súlyosság 1–5, vérzés. Minden sérüléshez `medical_events` bejegyzés.
- Súlyos sérülés / 0 életerő → **eszméletvesztés** (`DOWNED`) → automatikus, 1-es prioritású EMS-bejelentés a diszpécserbe.
- Mentős (`ems.treat` IC jogosultság, **szolgálatban**) ellátja / újraéleszti → munkaképtelenségi idő, egészségügyi tapasztalat.
  Elsősegély kötszerrel / elsősegélycsomaggal bárki nyújthat (`ELSOSEGELY_NYUJTAS`).
- Ellátatlan eszméletlen karakter a `life_downed_timeout_min` után **kórházba kerül**: csak a felvételi díj kerül levonásra, **vagyonvesztés nincs**.
- Munkaképtelen karakter nem kezdhet műszakot (a munkaügyi rendszer horga).
- **Végleges karakterhalál (CK)**: csak a játékos hozzájárulásával, kérelem → **másik** jogosult vezető jóváhagyása (négy szem elve,
  adatbázis-kényszer is) → végrehajtás. A vagyon nem semmisül meg: a pénz a végrendelet, ennek hiányában házastárs/családtag
  szerinti arányban, főkönyvi tételekkel oszlik meg; az ingatlanok és járművek a legnagyobb részarányú örököshöz kerülnek; a tárgyak a
  karakter tárolóiban maradnak (tulajdonosi döntés); cégrészesedés nem száll át automatikusan. Minden lépés auditált.

## 6. Képességek

15 képesség (fizikum, gazdaság, szakmák, egészségügy, járművezetés stb.), szint = ⌊√(XP/100)⌋, legfeljebb 10.
XP **kizárólag szerveroldali eseményből** (lezárt munkaműszak, ellenőrzött interakció, tanóra, ellátás) – nincs kliensoldali XP-végpont.
Farmolás elleni védelem: (karakter, képesség, forrás, hivatkozás) egyedi → ugyanaz az esemény egyszer számít; napi plafon képességenként;
ismétlési csökkentés (`skill_repeat_penalty_pct`); fáradtan vagy ittasan fele annyi.

## 7. Oktatás

9 képzés (autósiskola, szakács, rendőrakadémia, mentőápoló, orvosi, vállalkozói, gépkezelő, targonca, autószerelő), 45 magyar vizsgakérdés.
Beiratkozás díjjal (főkönyv) → tanórák (minimális szünettel, gyorsítás ellen) → vizsga (véletlen kérdéssor, időkorlát, újrapróbálási
várakozás) → **aláírt szakmai bizonyítvány** (`NRP-SZB-…`, az Ügyfélkapun ellenőrizhető) + engedély a `character_licenses`-be.
Érvényes bizonyítvány mellett ugyanarra a képzésre nem lehet újra beiratkozni; lejárt bizonyítványt a LIFE-ütem `EXPIRED`-re állítja.
A munkakörök képesítési követelményei (`edu_requirements_enabled=1`) – pl. autószerelő, mentős, orvos, rendőr – a meglévő állásportálon
érvényesülnek; az intézményi felvétel képesítéshez kötése alapból ki van kapcsolva (a 4.0 viselkedése).

## 8. Lakás 2.0

- **Bútor** = inventory-tétel + `property_furniture` (pozíció, helyiség, forgatás, kopás); a bútor **tulajdonosa mindig megmarad**:
  felszedéskor a tulajdonosához kerül vissza, akkor is, ha más szedi fel. Nehéz bútor házhozszállítással (`/api/life/housing/buy`)
  közvetlenül az ingatlanba kerül. Funkciók: ágy, hűtő, konyha, széf, tároló, ruhásszekrény, zuhany, mosógép, dekoráció.
- Tárolós bútorok saját tárolót (`containers` `FURNITURE`) kapnak; széf csak széfjoggal.
- **Kulcsok**: lakótárs / vendég (lejárattal), jogok: tároló, széf, berendezés. Társtulajdon (részarány) ajánlattal és elfogadással.
- **Közüzem**: áram- és vízfogyasztás mérése (bútorhasználat, főzés, zuhany). Számlázás alapból **kikapcsolva**; bekapcsolva is csak
  az automatikus terhelés engedélyezése után, nem visszamenőleg.
- A játékbeli objektum-hivatkozás (`game_object_ref`) csak akkor töltődik, ha a játékszerver ténylegesen elhelyezte – jelenleg mindig üres.

## 9. Ruházat

Saját NEMESIS ruhakatalógus (`NMS-CL-xxxxx` kódok), helyek (felső, alsó, cipő, ékszer…), stílus, szín, melegítés (testhő), kopás.
Felvétel / levétel, szettek. **Egyenruha** csak az intézmény tagjának adható ki és csak ő veheti fel. Átadott ruha automatikusan lekerül.
`game_model_ref` **csak igazolt forrásból** tölthető – jelenleg minden tétel üres (nincs kitalált GTA VI modellazonosító).

## 10. IC kapcsolatok és hírnév

- Kapcsolattípusok: IC barát, családtag, párkapcsolat, házastárs, lakótárs, vészhelyzeti kapcsolattartó – **mindig a másik fél
  hozzájárulásával**, teljesen külön az OOC barátlistától (nem ad OOC adatot ki).
- Házasság párkapcsolatból → aláírt házassági anyakönyvi kivonat (`NRP-HA-…`) mindkét félnek; egyoldalú válás várakozási idővel, utána a kivonatok visszavonva.
- Végrendelet örökösökkel és részarányokkal.
- **Hírnév**: szakmai, ügyfél-, vállalkozói, munkáltatói, közösségi ismertség. Értékelés **csak valódi ügylet résztvevőjétől**
  (vásárlási bizonylat, fuvar, munkaszerződés, egészségügyi ellátás), ügyletenként egyszer, napi korláttal; önértékelés és saját
  alt-karakter tiltva; a kölcsönös „cserélgetős” értékelés súlya 0 és moderációra kerül; Bayes-átlag (kevés értékelésnél 3 felé húz).
- **Bűnözői megítélés**: bizalmas – nincs játékos-végpont, nem jelenik meg profilban; csak a tulajdonos láthatja indoklással, auditálva.
  Változtatni csak modul (pl. jövőbeli `game.crime`) tud, idempotensen.

## 11. IC telefon

- Telefon = inventory-tétel (NEMESIS N1 / N1 Pro, a meglévő „Okostelefon” is), IMEI, akkumulátor (használat meríti, töltés), háttérkép.
- SIM: új előfizetés díjjal, véletlenszerű `+36 99 xxx xxxx` játékbeli szám (a `99` valós körzetszám – élesítés előtt cserélendő, lásd biztonsági jelentés 6. pont). A telefon azé, akinél van; az előfizetés azé,
  aki vette: letiltható (elvesztett/ellopott telefon) és **megtartott számmal pótolható**.
- **SMS**: kliensazonosítóval idempotens, percenkénti korlát, valós idejű kézbesítés WebSocketen; a címzett csak IC adatot kap
  (hívószám + az általa mentett név) – OOC felhasználónév, e-mail, azonosító soha.
- Mobilbank: utalás telefonszámra (a szám előfizetőjének folyószámlájára, a meglévő főkönyvi átutalással).
- Alkalmazások: térkép (útpont), álláshirdetések, piactér, cégem, Ügyfélkapu, taxi (szolgálatban lévő taxis fogadja), 112 (diszpécser).
- **Hanghívás: nem elérhető.** A hívás a híváslistában `UNAVAILABLE` állapottal rögzül; csak `phone_voice_enabled=1` **és** beállított
  LiveKit mellett indulna hangszoba – ez nincs tesztelve.

## 12. Interakciós keretrendszer

17 interakció (étkezés, ivás, pihenés, alvás, zuhanyzás, főzés, edzés, munkavégzés, elsősegély, ajtónyitás, járműhasználat, telefontöltés,
tárgy átadása/felvétele/használata, vásárlás, bemutatkozás). Indítás → **szerveroldali időtartam** → befejezés (korábban `TOO_EARLY`) →
eredmény a modul kezelőjétől, egy tranzakcióban. Karakterenként egyszerre egy futó tevékenység (`BUSY`, adatbázis-egyediség),
várakozási idő (`COOLDOWN`), idempotens indítás, lejárt futások `EXPIRED`. **`physical_verified` mindig `false`**: a játékbeli
fizikai ellenőrzés (távolság, animáció, ütközés) nincs bekötve – ezt a felület is kiírja. Game Bridge: `INTERACTION_START/COMPLETE/CANCEL`.

## 13. Magyarosítási eszközkatalógus

25 tervezett elem (taxi, busz, villamos, megkülönböztetett járművek, utcatáblák, reklámfelületek…) `NMS-AS-…` azonosítóval, licenc-,
fejlesztési és integrációs állapottal. **Eredeti játékbeli hivatkozás csak igazolt forrással** menthető, „Integrálva” állapot csak igazolt
hivatkozással (adatbázis-kényszer + szerverellenőrzés). Jelenleg minden elem `original_ref = NULL`, integráció: „modding nem elérhető”.
Valós márkák, logók, cégarculatok nem használhatók. **A térkép földrajza nem változott.**

## 14. Tulajdonosi irányítás (Owner Control Center)

Adminisztráció → **Életvitel (LIFE)** fül: áttekintés (követett karakterek, fogyasztás, XP, telefonok, CK-kérelmek), modulok (be/ki,
konfiguráció séma szerint), szerkeszthető katalógusok (fogyasztható, bútor, ruha, telefon, képzés, interakció, képesség, tárgy – érték-
határokkal, indoklással, naplózva), eszközkatalógus, végleges halál (kérelem / döntés / végrehajtás), megjelölt értékelések, LIFE-napló,
kézi LIFE-ütem, közüzemi elszámolás, bizalmas bűnözői betekintés.

## 15. Game Bridge (v1) bővítés

Új eseménytípusok: `DAMAGE`, `INTERACTION_START`, `INTERACTION_COMPLETE`, `INTERACTION_CANCEL`, `COURSE_PRACTICE`, `STAMINA_USE`;
a `CHARACTER_STATE` az életállapotot is lezárja (online/offline váltás előtt). Mind HMAC-aláírt, idempotens (`eventId`).
**Nincs kitalált GTA VI API**: a híd saját, dokumentált protokoll; a játékszerver-oldali megvalósítás (FiveM-szerű környezet vagy GTA VI
modding) még nem létezik – jelenleg csak a Mock Adapter küld eseményt, és csak teszt-fiók karakterére.

## 16. Ütemezett feladatok

- `LIFE_TICK` (5 perces sávok, idempotens): eszméletlenek kórházba, sérülések gyógyulása, válások véglegesítése, lejárt bizonyítványok, lejárt interakciók.
- `UTILITY_BILLING` (havi): csak ha az automatikus terhelés és a közüzemi számlázás is be van kapcsolva, és nem visszamenőleg.
