# Gazdasági szimuláció – CORE 9.0 (30 nap, 315 karakter)

**Futtatás:**
```
SIM_DAYS=30 npx jest --runInBand --forceExit --testRegex 'test/sim/wf.sim.ts$'
```
- Külön adatbázis: `nemesis_sim90`; külön Redis-adatbázis: 7; `SCHEDULER=off`.
- Nyers kimenet: `docs/sim/wfsim-9.0.json`.
- A CORE 8.1 bűnözői forgatókönyvei: `docs/sim/econsim-7.1-s81-*.json` (`CORE81_JAVITASI_JELENTES.md` 4. fejezet).

## 1. Modell

| Életút | Fő | Mit csinál naponta | Díjazás |
|---|---:|---|---|
| Taxis (4 taxitársaság) | 40 | 6 órás műszak (Mock jelenlét), 2 fuvar; az utas a civil állományból, valódi viteldíjjal | `TAXIS`: darabbér 1400 NFt / fuvar + 15% jutalék |
| Nyersanyag (5 cég: homok, mészkő, fa, hal, hulladék) | 40 | 6 órás műszak, 1 kitermelés a véges lelőhelyből | `BANYASZ` / `ERDESZ` / `HALASZ` / `HULLADEKGYUJTO`: darabbér 1800 NFt / kitermelés |
| Közútkezelő (2 cég) | 20 | 6 órás műszak, NPC-keresletből érkező útjavítás | órabér 2000 NFt |
| Állami alkalmazott | 60 | 8 óra | órabér 2200 NFt (önkormányzati költségvetés) |
| Bűnözői | 30 | 2 boltrablás (2 bandában), tisztázás | kibocsátási keret 80%, lebukás 12% → bíróság, bírság, börtön |
| Vegyes | 20 | 4 óra állami munka + 1 boltrablás | mint fent |
| Ügyfél | 90 | taxiutas | – |
| Cégtulajdonos | 11 | – | cégeredmény |
| Igazságszolgáltatás, rendőrség | 4 | ügyész, bíró, 2 rendőr szolgálatban | – |

**Közös feltételek:**
- Mindenki azonos kezdőtőkével indul; ez nem számít bele a nettó eredménybe.
- Minden művelet a valódi HTTP-végpontokon és szolgáltatásokon fut: szerződés, műszak, Game Bridge Mock, feladat-állapotgép, főkönyv, bérszámfejtés, NPC-kereslet, bíróság.

**Modellegyszerűsítések:**
- A percvödrös aktivitást a műszak végén SQL összesíti.
- A minimumidőket és a 24 órás ablakokat SQL „öregíti”.
- A rendőri szerepjátékot lebukási valószínűség helyettesíti.
- Minden munkás műszakja 6 órának számít, a fuvarok és kitermelések számától függetlenül.

## 2. Életutak nettó jövedelme (30 nap)

| Életút | Órák | Nettó (NFt) | NFt / fő / nap | **NFt / óra** | Megjegyzés |
|---|---:|---:|---:|---:|---|
| Állami alkalmazott | 14 400 | 16 976 934 | 9 432 | **1 179** | adók után; taxiköltségük is benne |
| Közútkezelő | 3 600 | 4 788 000 | 7 980 | **1 330** | órabér, NPC-kereslet |
| Taxis | 7 200 | 3 335 964 | 2 780 | **463** | 2400 fuvar; darabbér |
| Nyersanyag | 7 200 | 2 269 512 | 1 891 | **315** | 402 sikeres kitermelés |
| Vegyes | 2 898 | −730 388 | −1 217 | **−252** | 516 akció, 408 sikeres, 65 lebukás, 111 óra börtön |
| Bűnözői | 1 566 | −9 837 313 | −10 930 | **−6 281** | 1713 akció, 1366 sikeres, 156 lebukás, 281 óra börtön; bírság 13,7 M |
| Ügyfél | – | −6 948 965 | −2 574 | – | taxiköltség |

**Következtetések:**
1. **Bűnözés vs. civil munka:** a 80%-os kerettel és 12%-os lebukással a bűnözői és a vegyes életút hosszú távú nettó órajövedelme **nem haladja meg** a civil munkákét. Mindkettő negatív, a bírságok miatt. A gyenge rendőri jelenlétű forgatókönyvet a CORE 8.1 szimulációi vizsgálták: a vegyes életút ott a szakképzett nettó bér 1,05-szöröse.
2. **Darabbéres szakmák:** a taxis és a nyersanyag-szakmák a 6 órás műszakra vetítve alulfizetettek, mert a darabbér a teljesített egységet fizeti, és itt az egység szűkös volt:
   - napi 2 fuvar sofőrönként;
   - a lelőhelyek 6. naptól kimerültek: a napi kitermelés 38-ról ~10-re esett, a 40 dolgozóra jutó feladat ennyire csökkent.
   - Ez a „nincs végtelen nyersanyag” szabály várt hatása, de **egyensúlyi jelzés is**. Indulás előtt a darabbérek (`TAXIS` 1400 / fuvar, `BANYASZ` 1800 / kitermelés) és a lelőhely-regeneráció finomhangolása kell, vagy a munkáltatónak a kínálathoz kell igazítania a létszámot. A tulajdonosi felületen mindhárom állítható.
3. **Cégek:**

| Cégcsoport | Eredmény 30 nap alatt (pénz + készletérték) | Napi |
|---|---|---:|
| Taxitársaságok | +1,33–1,37 M / cég | ~45 000 |
| Halász cég | +4,47 M (a hal katalógusára magas) | |
| Homok, mészkő | +0,5 M / +0,36 M | |
| Fa | −0,36 M (kevés regeneráció, üzemeltetési költség) | |
| Hulladék | 0 (a hulladék katalógusértéke 5 NFt) | |
| Közútkezelők | −1,27 M / −1,21 M | |

   - A közútkezelők a 20 órabéres dolgozó bérét napi 4 NPC-megrendelésből nem fedezik. Ez valós piaci jelzés: a létszámot a kereslethez kell igazítani.
   - A nyersanyagnak nincs automatikus felvásárlója (lásd `ISMERT_HIBAK_9.0.md` B5): a készlet nő, a pénz csak a B2B piacon realizálható.

## 3. Pénzmennyiség, kibocsátás, infláció

| Mutató | 0. nap | 30. nap | Változás |
|---|---:|---:|---:|
| Játékosok pénze (tiszta) | 591 171 221 | 601 386 464 | +10,2 M (+1,7%) |
| Cégek pénze | 33 000 000 | 31 246 101 | −1,75 M |
| Piszkos pénz | 0 | 617 280 | |
| Bolti árindex | 1,0000 | 1,0000 | 0% (a szimulációban nem változtak bolti árak) |
| Nyersanyag-forrás árak | – | – | 0% (nem volt NPC-import) |
| Feketepiaci árindex | 1,3929 | 1,2870 | −7,6% (feltöltődő készlet) |

**Kibocsátás:**
- A fedezetlen pénzkibocsátás **0**.
- Bűnözői kibocsátás (a kerettel fedezett `CRIME_PAYOUT`): 11,23 M NFt, 1015 kifizetés, átlag ~374 ezer / nap. Ennél több vonódott el bírságként, tisztázási díjként és illegális vásárlásként: a bűnözői és a vegyes életút együttes nettója −10,6 M.
- A játékosok pénzének növekedése főként a kincstári és önkormányzati bérekből és az NPC-keretből érkezett. Ezek átvezetések, nem kibocsátások.

**NPC-kereslet:**
- 120 útjavítási megrendelés, mind teljesítve.
- 7,18 M NFt kifizetés a letétből, nettó a cégeknek, ÁFA az adóbevételbe.
- A keret 30 M-ról 22,8 M-ra csökkent; letétben a végén 0.
- Csak ott generálódott kereslet, ahol volt kínálat (közútkezelő). A taxi- és vontatási profil csak-teszt, ezért éles beállítással nem generálódott.

**Készletek:**
- A lelőhelyek elérhető mennyisége a 30. napon:

| Lelőhely | Elérhető |
|---|---:|
| homok | 400 / 8000 |
| mészkő | 200 / 5000 |
| bükkös | 4 / 200 |
| hulladék | 0 / 2000 |
| balatoni hal | 10 / 400 |

- A cégek raktárában: homok 25 000, hulladék 25 200, mészkő 13 500, hal 2130, rönk 486.

## 4. Főkönyv

- Ellenőrzés: ok, összeg 0, hash-lánc ép.
- A szimuláció tesztje sikeres (`expect(verify.ok)`, összeg 0, fedezetlen kibocsátás 0).

## 5. Ajánlások a tulajdonosnak (indulás előtt)

1. Darabbéres munkakörök: a darabbért a várható napi egységszámhoz kell kötni. A szimuláció szerint 2 fuvar / 6 óra mellett a taxis nettó órajövedelme (463) ~2,5-szer kevesebb az állami órabéresénél (1179), ezért a darabbér nagyjából 2,5-szeres emelése vagy több fuvar kellene, hogy elérje az állami órabért.
2. Lelőhelyek: a regeneráció és a szakma napi feladatkorlátja együtt határozza meg a foglalkoztatható létszámot. A tulajdonosi Munkaerő-fülön mindkettő állítható.
3. NPC-profilok: a közútkezelési profil alapértéke (napi 4) kevés a 2 cég 20 dolgozójához. Vagy a profilt kell emelni, vagy kevesebb dolgozó kell.
4. Bűnözés: a 80%-os keret és a normál rendőri jelenlét mellett a bűnözés nem éri meg. Gyenge rendőri jelenlétnél a vegyes út ~1,05× (CORE 8.1). A magas kockázatú heti keret külön állítható.
