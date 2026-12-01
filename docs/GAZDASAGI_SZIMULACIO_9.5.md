# Gazdasági újrahangolás és szimuláció – CORE 9.5

> A profilok **javasolt, tesztelhető értékek, nem végleges árak.** Pénzt egyik sem teremt: a magasabb jövedelmet fedezett bevétel (NPC-keresleti keret letétje, ügyfelek) adja. Minden futás végén: főkönyv-ellenőrzés rendben, a számlák összege 0, fedezetlen kibocsátás 0.

## 1. Profilok

`scripts/economy/profiles/*.json`, alkalmazás a tulajdonosi végpontokon át (indoklással naplózva):
`node scripts/economy/apply-profile.js <profil> [--dry]`. Szimuláció: `SIM_PROFILE=<profil> SIM_DAYS=10 npx jest --testRegex 'test/sim/wf.sim.ts$'`.

| Profil | Lényeg |
|---|---|
| `alap-9.0` | a 9.0 értékei (összehasonlítási alap) |
| `javasolt-9.5` | fedezett NPC-taxiutas (60/nap, 2500–7000 NFt), lelőhely-újratermelődés ×3, ajánlott bérek: taxi 1900/fuvar + 15%, nyersanyag 2600/egység, közút 2100/óra; bűnözési keret 110%, adó-újrahasznosítás 15% |
| `takarekos-9.5` | kisebb NPC-keret (35 taxi/nap), újratermelődés ×2, kisebb bérek – infláció elleni |

## 2. Eredmények (10 nap, 300+ karakter, NFt / aktív óra)

| Életút | alap-9.0 | javasolt-9.5 | javasolt, lebukás 6% | takarékos-9.5 | Cél |
|---|---:|---:|---:|---:|---|
| Állami alkalmazott (referencia) | 1185 | 1164 | 1167 | 1160 | ~1179 |
| Taxi (belépő) | 463 | **1179** | 1181 | 797 | 1000–1500 |
| Bányászat / nyersanyag (belépő) | 607 | **1029** | 1029 | 889 | 1000–1500 |
| Közútkezelés (szakmunka) | 1330 | 1397 | 1397 | 1330 | 1500–2500 |
| Vegyes életút | 164 | 1246 | 1004 | 425 | – |
| Bűnözés | −8576 | −6837 | **−2222** | −8132 | kockázatos, de nem mindig értelmetlen |

Fuvarok: 800 → 1700 (ebből 900 fedezett NPC-utas, mind teljesítve, letétből fizetve). Kitermelés: 191 → 309, kimerült lelőhely: 209 → 91.
Cégek (pénz + készletérték / nap): a taxicégek nyereségesek maradtak (≈ +33 000/nap a javasoltban), a közútkezelők veszteségesek (≈ −50 000/nap) minden profilban.
Nyers adatok: `docs/sim/wfsim-9.0-{alap95-10n,javasolt95-10n,javasolt95-10n-p06,takarekos95-10n}.json`.

## 3. Értékelés

- **Teljesült:** a belépő szakmák (taxi, bányászat) a javasolt profillal a 1000–1500 sávba kerültek, pénzteremtés nélkül.
- **Nem teljesült:** a közútkezelés 1397/óra – a szakmunka-sáv (1500–2500) alatt; a cégek már így is veszteségesek, ezért fedezetlen béremelés nem javasolható. Megoldás csak nagyobb, fedezett ROADWORK-kereslet (több/drágább NPC-megrendelés az állami keretből) lehet – tulajdonosi döntés.
- **Speciális szakmák** (orvos, ügyvéd, szerelő stb.) ebben a szimulációban nem szerepelnek; a 2000–3500 sávot nem mértük.
- **Bűnözés:** a keret 80 → 110%-ra emelése önmagában nem tette nyereségessé (a bírság a fő tétel). Alacsony lebukási valószínűségnél (6%) a veszteség −2222-re csökken – „nem mindig értelmetlen” még **nem** teljesül. Javaslat a következő körre: a bírság és a börtönidő arányosítása a zsákmányhoz, vagy a jól szervezett (több résztvevős, felderített) eseményeknél kisebb lebukási esély. Nincs alkalmazva.

## 4. Külön vizsgált kérdések

**Taxi viteldíjhiány.** Az ok nem a díj, hanem a kereslet: a 9.0-ban sofőrönként napi 2 fuvar jutott 6 óra műszakra. A fedezett NPC-utas (napi 60) ezt megoldja, de ma tesztprofil (`test_only`) – éles bekapcsolása tulajdonosi döntés + javító migráció.

**Lelőhely-kimerülés.** A 9.0-ban a napi kitermelés 38 → ~10-re esett. Újratermelődés ×3 mellett a kimerülések száma 209 → 91. A nyersanyagnak továbbra sincs NPC-felvásárlója (ISMERT_HIBAK_9.0 B5), így a bányász bérét a cég csak B2B-eladásból fedezheti.

**NPC-megrendelések fedezete.** Minden NPC-megrendelés letétbe kerül (NPC_DEMAND → NPC_DEMAND_ESCROW) a kincstárból elkülönített keretből és az adó-újrahasznosításból; kifizetés csak igazolt teljesítéskor. A szimulációban 900 taxi- és 40 útjavítási megrendelés teljesült, elveszett 0, fedezetlen kibocsátás 0.

**A 300 000 NFt induló támogatás vásárlóereje** (katalógusárak):

| Tétel | Ár | A támogatás hány %-a |
|---|---:|---:|
| NEMESIS N1 telefon + SIM | 149 000 + 5 000 | 51% |
| Napi étel-ital (≈ 3 étkezés + víz) | ≈ 2 500–3 500 | ~1% / nap |
| Legolcsóbb motor (Csepel 250) | 2 400 000 | 800% |
| Legolcsóbb autó (Pannon City) | 3 200 000 | 1067% |
| Legolcsóbb ingatlan | 3 200 000 | 1067% |
| Kötelező biztosítás | 1 500 / nap | – |

Belépő munkával (≈ 1200 NFt/óra) az első autó **≈ 2 700 aktív óra**, a motor ≈ 2 000 óra. Ez túl hosszú. Javaslatok (nem alkalmazva, tulajdonosi döntés): használt-járműpiac olcsó belépő autókkal (400–800 ezer), állami lízing/hitel, vagy a járműárak és bérek arányának újraskálázása. A FiveM-teszthez a seed **fedezett tesztkeretet** ad a kincstárból (alapból 5 000 000 NFt / tesztelő).

## 5. Modellkorlátok

A szimuláció a 9.0-s modellt használja (aktív percek SQL-lel, időtekerés, lebukási valószínűség rendőri RP helyett). 10 napos futások, egyetlen véletlenmag. Az eredmények iránymutatók, valós játékosadattal finomhangolandók.
