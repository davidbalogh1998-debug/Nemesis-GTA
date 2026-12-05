# Tesztjelentés – CORE 10.0 AUTOMOTIVE

> Fejlesztői konténerben, valódi PostgreSQL 16 + Redis + HTTP. **A Mock adapteres és a harness-tesztek nem valódi FiveM-tesztek**; a valódi játékbeli működés nincs igazolva.

## 1. Összesítés
| Csomag | Eredmény | Megjegyzés |
|---|---|---|
| Teljes jest-csomag (21 tesztfájl) | **314 / 314 sikeres** | a korábbi 302 teszt + 12 új CORE 10.0 teszt; napló: `meresek/jest-10.0-full.log` |
| Lua-erőforrás harness (FiveM-futtatókörnyezet szimulálva, valódi API) | **48 / 48** | a FiveM-előnézetes API a 0039-ig migrált `nemesis_fivem` adatbázison; a tankolás már az Energy-motoron fut |
| Böngészős elfogadás (Chromium/Playwright) | **15 / 15** | `scripts/acceptance-10.0/accept.js`; képernyőképek: `docs/screens100/` – webes képernyőképek, **nem játékbeli képek** |
| Gazdasági szimuláció | 4 × 30 nap, fedezetlen kibocsátás 0, főkönyv ok | `GAZDASAGI_SZIMULACIO_10.0.md` |
| 300 VU / 10 perc terhelés | 0 hiba, 0 elveszett tranzakció; nem pénzügyi p95 cél **nem teljesült** | `TELJESITMENY_10.0.md` |

## 2. A 302 korábbi teszt – változások miatt módosított elvárások
| Teszt | Változás | Indok |
|---|---|---|
| `core95` FiveM-tankolás | a fizetett összeg = 28 l × a kút aktuális (dinamikus) egységára (620–806 NFt/l), a `fuel_sales`-ből olvasva – korábban fix 28 × 620 | a FiveM-kút a 10.0-ban az Energy-motor állami kútja (szándékos viselkedésváltozás, `MIGRACIO_10.0.md`) |
| beállítás-kulcs ellenőrzés (`unit`) | két új kulcs átnevezve (`auto_wear_per_thousand_km`, `auto_casco_bps_month`) | a kulcsnév-konvenció (`^[a-z_]+$`) |

## 3. Új tesztek – `test/core100.e2e.spec.ts` (12)
| # | Teszt | Ellenőrzött követelmény |
|---|---|---|
| 1 | Katalógus és rendszám | 13 kategória, 13 sablon, nincs GTA VI azonosító, nincs licencelt márka; tulajdonosi módosítás csak indoklással, auditálva; `NO_FAKE_GTA6_ID`; játékos 403; a meglévő jármű vételára nem változik |
| 2 | Duplikáció és párhuzamos vásárlás | 5 azonos kérés = 1 jármű; két vevő egy használt autóra = 1 nyer; pénzmennyiség változatlan |
| 3 | **Teljes elfogadási folyamat** | használt autó vásárlás → tankolás (adapter) + dupla tankolás → rossz üzemanyag → vezetés, kopás, baleset → km-visszatekerés és -ugrás elutasítva, trigger → műszaki vizsga bukik (fék) → fékcsere a műhelyben, alkatrész-duplikáció próba → vizsga sikeres → eladás a piactéren → a régi tulajdonos kulcsa érvénytelen, az új vezethet → pénzmennyiség változatlan |
| 4 | Alkatrész nélkül nincs szerelés | `PARTS_MISSING`, az állapot nem változik |
| 5 | Jogosulatlan használat, hamis események, izoláció | kulcs nélkül; pótkulcs és visszavonás; Mock élő fiókon; hiányos payload; aláíratlan esemény; az automotive modul nem importál FiveM-kódot |
| 6 | Részletfizetés | terhelt autó nem hirdethető / ajándékozható; 1 befizetés, majd 3 elmaradás → visszavétel; pénzmegmaradás |
| 7 | Előtörlesztés | szerződés lezárva, terhelés feloldva |
| 8 | Állami kezdőautó-lízing | KI → elutasít; keret nélkül → elutasít; kerettel egyszer |
| 9 | Biztosítási visszaélés | casco nélkül, tulajdonosi forrású, dupla, lejárt bejelentés elutasítva; egyszeri kifizetés |
| 10 | Útdíj és parkolás | kapuáthaladás idempotens; matricával fedezett; parkolási díj |
| 11 | Szerver-újraindítás | állapot és idempotens visszajátszás megmarad |
| 12 | NPC-taxi kapu | alapból kikapcsolt; sofőr nélkül 0 megrendelés; keret |

## 4. Nem tesztelt (nyitott)
Valódi FiveM-kliens és FXServer (letöltés tiltott a környezetben) · Docker · LiveKit · ClamAV · push · más böngészők · célgépes terhelés · külső biztonsági audit · GTA VI (nincs API).
