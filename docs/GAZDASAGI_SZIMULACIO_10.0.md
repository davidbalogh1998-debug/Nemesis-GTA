# Gazdasági szimulációs jelentés – CORE 10.0 (CORE 9.6 hangolás)

> **Nem valódi játékbeli mérés.** A szimuláció a valódi API-n, főkönyvön és szolgáltatásokon fut, külön adatbázisban, gyorsított, a szimulátor által léptetett idővel; a játékosok döntéseit a szimulátor hozza (Mock adapter, teszt-fiókok).

## Beállítás
- 4 futás × **30 virtuális nap**, 315 karakter / futás: 40 taxis, 40 bányász, 20 útkezelő, 60 állami alkalmazott, 30 bűnöző, 20 vegyes (munka + bűnözés), 90 ügyfél, 11 cégtulajdonos, 4 személyzet.
- Determinisztikus véletlen (azonos mag) – a futások csak a profilban / paraméterben térnek el.
- Bíró: a **hatályos** tényállás sávjából szab (alsó határ + a sáv 20%-áig; D futás: 60%-áig) – a 9.5-ös rögzített 50–150 ezres bírság helyett.
- Parancs: `SIM_DAYS=30 SIM_PROFILE=javasolt-9.6 SIM_FILE=wfsim-9.6 SIM_TAG=... npx jest --testRegex 'test/sim/wf.sim.ts$'` (`SIM_DB_URL`, `SIM_REDIS_URL` párhuzamos futáshoz).

## Eredmények (NFt / virtuális óra)
| Futás | Profil / paraméter | Taxi | Bánya | Útkezelő | Állami | Bűnöző | Vegyes | Fedezetlen kibocsátás | Főkönyv |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| A | javasolt-9.5 | 1 176 | 437 | 1 397 | 1 169 | −6 602 | 859 | 0 | ok |
| B | javasolt-9.6 | 1 177 | 437 | 1 397 | 1 169 | 2 425 | 2 469 | 0 | ok |
| C | javasolt-9.6, lebukás 25% | 1 177 | 437 | 1 397 | 1 178 | −1 024 | 1 680 | 0 | ok |
| D | javasolt-9.6, szigorú bíró | 1 177 | 437 | 1 397 | 1 169 | −417 | 2 078 | 0 | ok |

## Bűnözői bontás (30 bűnöző karakter, 30 nap)
| | A | B | C | D |
|---|---:|---:|---:|---:|
| Akciók / sikeres / lebukás | 1714 / 1380 / 170 | 1714 / 1380 / 170 | 1633 / 1311 / 317 | 1714 / 1380 / 170 |
| Bevétel | 9 828 674 | 12 502 496 | 12 462 281 | 12 495 779 |
| Bírság | −15 190 000 | −4 510 000 | −8 140 000 | −8 355 000 |
| Átlagbírság / lebukás | 89 353 | 26 529 | 25 678 | 49 147 |
| Elkobzás | 0 | 0 | 0 | 0 |
| Börtönórák | 143,4 | 63,4 | 121,1 | 105,1 |
| Kieső munkaidő (állami órabérrel) | −315 480 | −139 480 | −266 420 | −231 220 |
| Nettó bűnözési eredmény (díjak nélkül) | −8 933 910 | +3 771 524 | −877 437 | −79 874 |

A B és D futás akciószáma azonos, mert a véletlen mag azonos és csak a bírság sávja tér el; a C futásban a több lebukás miatt kevesebb az akció.

## NPC-kereslet (B futás)
TAXI: 2700 megrendelés, mind teljesítve, 9 361 871 NFt (napi ~312 e, a 2 M napi és 10 M heti kereten belül). ROADWORK: 120 / 120, 7 035 880 NFt. Modulkibocsátás (bűnözés): 19,3 M NFt, mind fedezett (`unbacked = 0`).

## Korlátok
- A szimulált játékosok nem tankolnak, nem vesznek autót, nem szervizeltetnek – a járműgazdaság hatását az e2e tesztek (pénzmegmaradás) és az elfogadási folyamat ellenőrzik, nem ez a szimuláció.
- A lebukási arány és a bírói szigor paraméter; a valódi értékeket csak élő RP mutatja meg.
- Nyers adatok: `docs/sim/wfsim-9.6-javasolt95-30n.json`, `…-javasolt96-30n.json`, `…-javasolt96-lebukas25-30n.json`, `…-javasolt96-szigoru-biro-30n.json`.
