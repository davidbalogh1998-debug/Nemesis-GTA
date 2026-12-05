# CORE 9.6 – gazdasági javítási jelentés

> Fejlesztői szimulációk alapján (Mock adapter, valódi API és főkönyv, külön adatbázis). **Nem éles mérés, nem végleges ár.**
> Részletes adatok: [`GAZDASAGI_SZIMULACIO_10.0.md`](GAZDASAGI_SZIMULACIO_10.0.md), nyers JSON: `docs/sim/wfsim-9.6-*.json`.

## 1. Fedezett NPC-taxiutasok (élesítésre jóváhagyva – a 10.0-ban KIKAPCSOLVA)
| Követelmény | Megvalósítás |
|---|---|
| Valódi, előre elkülönített fedezet | minden NPC-utas díja a megrendeléskor a NPC_DEMAND számláról letétbe kerül (a keresleti keretből, amelyet a kincstár / adó-visszaforgatás tölt); fedezet nélkül nincs megrendelés |
| Napi és heti korlát | `demand_taxi_daily_budget` (alap 2 M), `demand_taxi_weekly_budget` (alap 10 M) – a kapu a kettő maradékának kisebbikéig enged |
| Élő játékos elsőbbsége | az előző nap élő (nem NPC) taxifuvarjainak száma levonódik az NPC-megrendelések számából |
| Korlátlan pénztermelés ellen | letét + keret + megrendelésszám-plafon; a szimulációkban `unbacked = 0`, főkönyv `ok` |
| Tulajdonosi be-/kikapcsolás | `demand_taxi_live` (0/1), indoklással, auditnaplóval; **alap: 0** |
| Kereslethez és játékosszámhoz igazodás | megrendelés = min(alapigény × szolgáltatói tényező, aktív taxis sofőrök × `demand_taxi_per_driver`) − tegnapi élő fuvarok; aktív sofőr nélkül 0 (teszt) |

Szimulációban (30 nap, 40 taxis): 2700 NPC-utas, 9,36 M NFt kifizetés, napi átlag 312 e (< 2 M), legnagyobb 7 napos összeg < 2,2 M (< 10 M).

## 2. Járműárak (tesztprofil)
Az új katalógus 23 típusa a megadott sávokban van (100 e – 50 M). A 11 régi típus árát **nem módosítottuk visszamenőleg**; a `javasolt-9.6` profil a sávokba illeszti őket (csak jövőbeli vásárlásra). Kezdő támogatás: **300 000 NFt változatlan** – ebből régi használt autó azonnal, új belépő autó 20% önrésszel részletre megvehető.

## 3. Megélhetési költségek vizsgálata (havi, 30 nap)
| Tétel | Jelenlegi alap | Havi költség | Megjegyzés |
|---|---|---:|---|
| Étel (3 étkezés, ~900 NFt) | cikkárak (tojás 80 – lángos 1200) | ~81 000 | arányos |
| Kötelező gépjármű-biztosítás | 1500 NFt/nap | 45 000 | **aránytalan**: egy 160 ezres autónál havonta az érték 28%-a → javaslat 600 NFt/nap, később értékarányos |
| Üzemanyag (30 km/nap, 7 l/100) | 620 NFt/l (állami, telt kút) | ~39 000 | fogyó kútkészletnél +30%-ig |
| Gépjárműadó | évi 1% | ~600 (690 e-s autó) | arányos |
| Egészségbiztosítás | 8000 NFt/hó | 8 000 | arányos |
| Közüzem | számlázás KI | 0 | ha bekapcsolják: 60 NFt/kWh, 900 NFt/m³ |
| Lakásbérlet | piaci (játékosok közötti bérleti hirdetés) | – | nincs állami lakbér; a telephelybérlet 150 e/hó (cégeknek) |
| Áfa / SZJA | 27% / 15% | – | magyar mintájú, marad |
| **Összesen (autóval)** | | **~174 000** | állami munkával (~280 e/30 nap a szimulációban) az összeg ~62%-a; a javasolt biztosítással ~52% |

## 4. Miért veszteséges a bűnözői életút? (A futás: 9.5-ös profil, szabályalapú bíró)
| Tétel (30 karakter, 30 nap) | NFt |
|---|---:|
| Bevétel (zsákmány) | +9 828 674 |
| Eszközvásárlás | −1 507 471 |
| Pénzmosás költsége | −2 065 113 |
| **Bírság** (170 lebukás, átlag 89 353) | **−15 190 000** |
| Elkobzás | 0 (a jelenlegi rendszerben lebukáskor nincs automatikus elkobzás) |
| Börtönben töltött idő | 143,4 óra = **−315 480** kieső bér állami órabérrel |
| Nettó (díjak nélkül) | **−8 933 910** (−6 602 NFt/óra) |

**Ok:** a bolti lopás a „Lopás” (NBTK-1, 50–500 ezer NFt) tényállás alá esik, miközben egy sikeres akció ~7 ezer NFt. 12% lebukásnál a várható bírság sikeres akciónként ~10,7 ezer > a zsákmány. A veszteség tehát nem a kibocsátási korlátokból, hanem a **bírság és a zsákmány nagyságrendi eltéréséből** fakad.

## 5. A javítás (javasolt-9.6)
- Új, arányos szabálysértési tényállás: **NBTK-31 Bolti lopás (kisebb érték)** – 15–120 ezer NFt, 15–90 perc. Verziózott jogszabály, korábbi ügyeket nem érint; visszaesésre / nagyobb értékre a bíró továbbra is NBTK-1-et alkalmaz.
- Karakterenkénti illegális keret 100% → 140%, rendőrség nélküli kifizetési arány 60% → 75%. A modulkibocsátás napi/heti plafonja változatlan, a fedezetlen kibocsátás 0.

| Futás (30 nap) | Bűnöző NFt/h | Vegyes NFt/h | Taxi | Bánya | Útkezelő | Állami |
|---|---:|---:|---:|---:|---:|---:|
| A – 9.5 profil | −6 602 | 859 | 1 176 | 437 | 1 397 | 1 169 |
| **B – 9.6 profil** | **+2 425** | **2 469** | 1 177 | 437 | 1 397 | 1 169 |
| C – 9.6, 25% lebukás | −1 024 | 1 680 | 1 177 | 437 | 1 397 | 1 178 |
| D – 9.6, szigorú bíró | −417 | 2 078 | 1 177 | 437 | 1 397 | 1 169 |

**Értékelés:** a bűnözés a 9.6 profillal **kockázatos, de életképes**: óradíja magasabb a legális munkánál, de karakterenként a napi keret miatt havonta kevesebbet hoz (bűnöző ~109 e / taxis ~212 e 30 nap alatt), és a rendőrség hatékonysága (25% lebukás) vagy a szigorú ítélkezés veszteségessé teszi. A játékegyensúlyt így a rendőrök és a bírók RP-döntései szabják meg – ez a szándék.

## 6. Mellékmegállapítás
A bányászat 30 napos futásban 437 NFt/h-ra esik (10 naposban ~1000), mert a lelőhelyek kimerülnek (`regenFactor 3` mellett is). Javaslat: nagyobb regeneráció vagy új lelőhelyek – tulajdonosi döntés, a 10.0-ban nem változott.

## 7. Tulajdonosi döntést igényel
`demand_taxi_live` élesítése (a nyitott ellenőrzések után) · a `javasolt-9.6` profil alkalmazása (`node scripts/economy/apply-profile.js javasolt-9.6`) · Csepel/Rába nevek · bányaregeneráció.
