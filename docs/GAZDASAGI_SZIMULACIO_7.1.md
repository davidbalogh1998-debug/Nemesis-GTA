# Gazdasági szimuláció – CORE 7.1 (16. pont)

> Futtatás: `cd apps/api && SIM_TAG=base SIM_DAYS=30 npx jest --runInBand --forceExit --testRegex 'test/sim/econ.sim.ts$'`
> Nyers adatok (napi bontás, jogcímek, pillanatképek): [`sim/econsim-7.1-base.json`](sim/econsim-7.1-base.json),
> [`sim/econsim-7.1-lowpolice.json`](sim/econsim-7.1-lowpolice.json), [`sim/econsim-7.1-tuned.json`](sim/econsim-7.1-tuned.json).

## 1. Módszer

- **Külön adatbázis**: `nemesis_sim` (minden futás előtt törölve és a 0001–0022 migrációkkal újra létrehozva). A fejlesztői és a teszt-adatbázist nem érinti.
- **Valódi kód**: a szimuláció ugyanazokat a HTTP-végpontokat és szolgáltatásokat hívja, mint a játék – főkönyv, inventory, kibocsátási keret,
  Crime Engine, bíróság, Prison Life, munkaügy, feketepiac, tisztázás. Nincs „gyorsított” vagy kiváltott pénzmozgás.
- **30 virtuális nap**: a játéknapot (`UwCore.gameDay`) a szimuláció lépteti, így a napi és heti keretek virtuális naponként érvényesülnek.
  A nap végén a 24 órás ablakot használó adatok egy nappal „öregednek” (akciók ideje, várakozások, tisztázás, feketepiaci pótlás, börtönidő),
  majd lefutnak a szerveroldali ütemek (alvilági ütem, börtönütem, árkorrekció) és készül egy napi pillanatkép.
  **A főkönyvi tételek időbélyege nem változik** (append-only, hash-lánc) – a napi bontás a szimuláció saját mérése.
- **Népesség** (22 karakter + 4 állami szereplő), mindenki azonos, 600 000 NFt kezdővagyonnal (a nettó eredménybe nem számít):

| Életút | Fő | Napi tevékenység |
|---|---|---|
| LEGAL | 8 | 8 óra állami munka (GYARI, 2200 NFt/óra bruttó), napi bérszámfejtés (`STATE_SALARY`, adók levonva) |
| CRIME | 8 | 3 boltrablás; a tisztázatlan pénz felét tisztázza; lebukás esetén bíróság → bírság + börtön → 2 börtönmunka-műszak; elkobzott maszk pótlása a feketepiacon |
| MIXED | 6 | 4 óra állami munka + 1 boltrablás (ugyanazokkal a következményekkel) |

- **Modellparaméterek** (nem a játék beállításai, hanem a szimuláció feltevései): sikertelen fejtörő 20%; lebukás sikeres akció után
  12% (alap) / 4% (gyenge bűnüldözés); akciónkénti időráfordítás 45 perc (≈ a BOLTRABLAS várakozása); ítélet: 60–150 perc börtön,
  50 000–150 000 NFt bírság; 2 rendőr szolgálatban (rendőri szorzó: 80%).
- **Virtuális órabér** = nettó eredmény ÷ (munkaórák + akcióórák + börtönben töltött órák). A börtönidő elveszett játékidőként számít.

## 2. Eredmények – életutanként (30 nap)

| Forgatókönyv | Életút | Nettó / fő / nap | Virtuális órabér | Akció (siker / össz.) | Lebukás |
|---|---|---:|---:|---:|---:|
| **Alap** (12% lebukás, alapbeállítások) | LEGAL | **11 704 NFt** | **1 463 NFt** | – | – |
| | CRIME | 2 513 NFt | 1 026 NFt | 503 / 623 | 70 |
| | MIXED | 9 130 NFt | 1 856 NFt | 142 / 180 | 18 |
| **Gyenge bűnüldözés** (4% lebukás, alapbeállítások) | LEGAL | 11 704 NFt | 1 463 NFt | – | – |
| | CRIME | **23 565 NFt** | **9 957 NFt** | 558 / 694 | 27 |
| | MIXED | 18 525 NFt | 3 891 NFt | 130 / 180 | 1 |
| **Hangolt** (4% lebukás + tulajdonosi keretek*) | LEGAL | 11 704 NFt | 1 463 NFt | – | – |
| | CRIME | −2 039 NFt | −861 NFt | 558 / 694 | 27 |
| | MIXED | 12 138 NFt | 2 549 NFt | 130 / 180 | 1 |

\* `crime_char_daily_cap` 15 000, `crime_char_weekly_cap` 80 000, `crime_repeat_decay_pct` 30, `crime_repeat_floor_pct` 20 – a Gazdasági szabályozás felületén állítható értékek.

**Jogcímek – alap forgatókönyv, CRIME életút (8 fő, 30 nap):** bűnügyi kifizetés +10 349 954; bírság −6 650 000; tisztázási díj és függő tisztázás −2 401 897;
feketepiaci vásárlás (maszkpótlás) −486 900; banda-alapítási díj −250 000; börtönmunka-bér +42 000 → **nettó +603 157 NFt**.

### Mit mutat ez?

1. **Megfelelő bűnüldözés mellett a bűnözés nem a legjövedelmezőbb út**: a legális munka órabére (1 463) a tiszta bűnözésé (1 026) fölött van;
   a vegyes életút órabére valamivel magasabb, de napi jövedelme alacsonyabb a legálisnál.
2. **A bruttó bűnözési órabér ~22 000 NFt** (a következmények nélkül, ~15× a legális munka). Az egyensúlyt az **elvonások** adják (bírság,
   tisztázási díj, elkobzott felszerelés, börtönben töltött idő). Ezért a mérleg erősen függ attól, hogy a szerveren ténylegesen
   mennyi lebukás történik.
3. **Gyenge bűnüldözésnél az alapbeállításokkal a bűnözés ~6,8× jövedelmezőbb** óránként, mint a legális munka. A rendőri létszám szerinti
   szorzó ezt csak a szolgálatban lévő rendőrök számával kezeli, a lebukási arányt nem.
4. **A tulajdonosi szabályozók működnek**: a karakterenkénti napi/heti keret és az erősebb ismétlési csökkenés gyenge bűnüldözés mellett is
   a legális szint alá szorítja a tiszta bűnözést (a hangolt értékekkel kifejezetten veszteségessé teszi – ez valószínűleg túl szigorú).
   **A végleges értékek beállítása tulajdonosi (játéktervezési) döntés** – a szimuláció a következményeket méri, nem dönt helyette.
   Javasolt kiindulópont: a `crime_char_daily_cap` egy legális napi nettó bér 1–2,5-szerese (≈ 12 000–30 000 NFt); éles indulás előtt
   a valós lebukási arány ismeretében újra lefuttatandó.

## 3. Pénzmennyiség, kibocsátás, árak

| Forgatókönyv | Játékosok pénze (0. nap → 30. nap) | Változás | NPC-forrású alvilági kibocsátás (30 nap) | Legnagyobb napi kibocsátás | Tisztázatlan pénz a végén |
|---|---:|---:|---:|---:|---:|
| Alap | 15 236 398 → 20 215 906 | +32,7% | 13 805 789 | 596 814 | 439 620 |
| Gyenge bűnüldözés | 15 236 398 → 26 891 802 | +76,5% | 14 514 371 | 629 744 | 507 219 |
| Hangolt | 15 236 398 → 19 898 156 | +30,6% | 4 524 104 | 207 467 | 206 406 |

- A játékosok pénzének növekedése két forrásból jön: az **állami bérek** (az állami költségvetésből, nem pénzteremtés) és a **bűnügyi
  kifizetések** (NPC-forrás, a kibocsátási kereten belül). A bírságok az államkincstárba folynak vissza.
- Minden alvilági kibocsátás modulonként naplózott (`uw_emissions`): az alap forgatókönyvben `crime.robbery / CRIME_PAYOUT` 13 805 789 és
  `prison.life / PRISON_WAGE` 52 800 NFt. **Fedezetlen (főkönyvi tétel nélküli) kibocsátás: 0** mindhárom futásban.
- A napi globális keretet (50 000 000) a 22 fős népesség meg sem közelítette; a karakterenkénti keret a hangolt futásban volt kötő.
- **Feketepiaci árindex**: 1,34 → 1,29 (a kezdeti maszkvásárlások utáni keresleti csúcs lecseng); a kereslet- és készletfüggő árazás működik.
- **Bolti árindex: 1,00 végig** – a modell nem tartalmaz legális fogyasztást (bolti vásárlást), ezért a dinamikus NPC-árazás nem kap jelet.
  Ez a szimuláció korlátja, nem a rendszeré (lásd 5. pont).
- Főkönyv mindhárom futás végén: hash-lánc ép, a számlák összege 0.

## 4. Börtön a gazdaságban

- A börtönmunka bére a BV költségvetéséből jár; fedezet nélkül nincs kifizetés (pénzteremtés nincs). Alap forgatókönyv: 88 lebukás,
  52 800 NFt börtönbér (600 NFt / óra – szándékosan alacsony, a beszámítás a fő ösztönző).
- A befogadáskor a tiltott tárgyak (maszk) elkobzásra kerültek; a szabadult karakterek 85 esetben a feketepiacon pótolták – ez valódi
  pénzelvonás a bűnözői életútból.
- A börtönidő a REAL időszámítás miatt a virtuális nap végén lejárt; a szabadulás és a tárgyak visszaadása minden esetben megtörtént.

## 5. Korlátok (őszintén)

- 22 + 4 szereplő, egy bűncselekmény-típus (boltrablás) – a heist, a járműbűnözés, a műhelyek és a területi jutalmak nem szerepelnek a modellben.
- A lebukás valószínűsége feltevés; a rendőri RP-t (helyszínelés, nyomozás) a szimuláció nem játssza el, a bíróságot igen.
- Nincs legális fogyasztás (bolt, lakbér, üzemanyag), ezért az infláció a bolti árakon nem mérhető; a pénzmennyiség-változás mérhető.
- Az időráfordítás (45 perc / akció, 8 óra / műszak) modellfeltevés; a játékosok valós viselkedése ettől eltérhet.
- A futás ~2 perc; a 30 nap a 24 órás ablakok léptetésével készül, nem valós idővel.
