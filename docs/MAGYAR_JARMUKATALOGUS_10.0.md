# Magyar járműkatalógus – CORE 10.0

> Forrás: `vehicle_models` (migráció `0038_core100_automotive.sql`), a tulajdonosi felületen (Admin → Autók) indoklással és auditnaplóval szerkeszthető.
> **Minden márka saját, fiktív NEMESIS-márka** (`SAJAT_FIKTIV`). Valódi márkanév csak igazolt felhasználási joggal (`LICENCELT` + `licenseProof`) kerülhet be; a Csepel és a Rába nevű régi tételek `FELULVIZSGALANDO` jelölést kaptak, mert valódi magyar gyártói nevekre emlékeztetnek – a tulajdonos döntse el, átnevezi-e őket.
> **GTA VI modellazonosító egyik típusnál sincs** – az API a nem „HIVATALOS:” előtagú GTA VI azonosítót elutasítja (`NO_FAKE_GTA6_ID`). A FiveM-oszlop csak a GTA V alapjáték dokumentált modellneveit tartalmazza. Textúrák és saját modellek: CORE 11.0.

## Árazási sávok (tesztprofil, NEM végleges ár)

| Sáv | Ártartomány (NFt) |
|---|---|
| Régi használt | 100 000 – 250 000 |
| Átlagos használt | 250 000 – 500 000 |
| Új belépő | 500 000 – 900 000 |
| Középkategória | 900 000 – 2 000 000 |
| Prémium | 2 – 5 millió |
| Sport | 5 – 15 millió |
| Szuperautó | 15 – 50 millió |
| Szolgálati / ipari | kategóriánként |

Az induló támogatás továbbra is 300 000 NFt – ebből egy régi használt autó azonnal, egy új belépő autó részletre (20% önrész) megvehető.

A CORE 9.0 előtti 11 régi típus ára **nem változott** (a meglévő járművek és szerződések védelme); a `javasolt-9.6` profil a sávokba illesztésüket javasolja (pl. Pannon City 3,2 M → 780 e). Lásd: [`CORE96_GAZDASAGI_JAVITAS.md`](CORE96_GAZDASAGI_JAVITAS.md).

## Civil személyautó

| Kód | Magyar név | Ár (NFt) | Sáv | Hajtás | Tank / akku | Fogyasztás | kW | km/h | Jogosítvány | Licenc | FiveM-modell | GTA VI | Integráció | Kereskedésben |
|---|---|---:|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `TATRAI_ROZSDA` | Tátrai 1.1 (öreg, használt) | 160 000 | REGI_HASZNALT | benzin | 35.0 l | 7.5 l/100 | 40 | 140 | B | SAJAT_FIKTIV | emperor2 | — | FIVEM_ELONEZET | csak használtan |
| `PANNON_ALFA_H` | Pannon Alfa 1.4 (használt) | 380 000 | HASZNALT | benzin | 45.0 l | 6.5 l/100 | 60 | 165 | B | SAJAT_FIKTIV | blista | — | FIVEM_ELONEZET | csak használtan |
| `DUNA_D_H` | Duna D 1.9 kombi (használt) | 460 000 | HASZNALT | dízel | 55.0 l | 5.8 l/100 | 77 | 180 | B | SAJAT_FIKTIV | regina | — | FIVEM_ELONEZET | csak használtan |
| `PANNON_START` | Pannon Start 1.0 (új) | 690 000 | BELEPO | benzin | 38.0 l | 5.4 l/100 | 55 | 160 | B | SAJAT_FIKTIV | panto | — | FIVEM_ELONEZET | igen |
| `VOLTA_E1` | Volta E1 elektromos kisautó | 850 000 | BELEPO | elektromos | 38.0 kWh | 15.0 kWh/100 | 60 | 140 | B | SAJAT_FIKTIV | dilettante | — | FIVEM_ELONEZET | igen |
| `DUNA_HIBRID` | Duna Hibrid 1.8 szedán | 1 450 000 | KOZEP | hibrid | 43.0 l + 1.3 kWh | 4.2 l/100 | 100 | 180 | B | SAJAT_FIKTIV | asea | — | FIVEM_ELONEZET | igen |
| `TISZA_KOMBI` | Tisza Kombi 2.0 dízel | 1 750 000 | KOZEP | dízel | 55.0 l | 5.2 l/100 | 110 | 200 | B | SAJAT_FIKTIV | regina | — | FIVEM_ELONEZET | igen |
| `PANNON_CITY` | Pannon City kisautó | 3 200 000 | PREMIUM | benzin | 40.0 l | 6.0 l/100 | 80 | 170 | B | SAJAT_FIKTIV | blista | — | FIVEM_ELONEZET | igen |
| `HEGYVIDEK_LUX` | Hegyvidék Lux V6 prémium szedán | 3 900 000 | PREMIUM | benzin | 70.0 l | 9.5 l/100 | 220 | 250 | B | SAJAT_FIKTIV | schafter2 | — | FIVEM_ELONEZET | igen |
| `VOLTA_E5` | Volta E5 elektromos prémium | 4 700 000 | PREMIUM | elektromos | 90.0 kWh | 18.0 kWh/100 | 250 | 220 | B | SAJAT_FIKTIV | neon | — | FIVEM_ELONEZET | igen |
| `PANNON_SEDAN` | Pannon Sedan 1.6 | 6 500 000 | SPORT | benzin | 50.0 l | 7.0 l/100 | 80 | 170 | B | SAJAT_FIKTIV | asea | — | FIVEM_ELONEZET | igen |
| `BALATON_GTS` | Balaton GTS sportkupé | 8 900 000 | SPORT | benzin | 65.0 l | 12.0 l/100 | 330 | 290 | B | SAJAT_FIKTIV | sultan | — | FIVEM_ELONEZET | igen |
| `DUNA_KOMBI` | Duna Kombi TDI | 8 900 000 | SPORT | dízel | 55.0 l | 6.0 l/100 | 80 | 170 | B | SAJAT_FIKTIV | regina | — | FIVEM_ELONEZET | igen |
| `ZEMPLEN_CLASSIC` | Zemplén 1972 klasszikus | 12 500 000 | SPORT | benzin | 55.0 l | 12.0 l/100 | 80 | 170 | B | SAJAT_FIKTIV | peyote | — | FIVEM_ELONEZET | igen |
| `TISZA_SUV` | Tisza Terra 4x4 | 14 500 000 | SPORT | dízel | 70.0 l | 10.0 l/100 | 80 | 170 | B | SAJAT_FIKTIV | baller | — | FIVEM_ELONEZET | igen |
| `MATRA_GT` | Mátra GT Coupé | 28 500 000 | SZUPER | benzin | 60.0 l | 12.0 l/100 | 80 | 170 | B | SAJAT_FIKTIV | comet2 | — | FIVEM_ELONEZET | igen |
| `HUNNIA_V12_S` | Hunnia V12 Stradale szuperautó | 32 000 000 | SZUPER | benzin | 90.0 l | 19.0 l/100 | 560 | 340 | B | SAJAT_FIKTIV | adder | — | FIVEM_ELONEZET | igen |
| `BALATON_RS` | Balaton RS Turbo | 41 000 000 | SZUPER | benzin | 60.0 l | 11.0 l/100 | 80 | 170 | B | SAJAT_FIKTIV | sultan | — | FIVEM_ELONEZET | igen |
| `HUNNIA_V12` | Hunnia V12 Corsa | 98 000 000 | SZUPER | benzin | 90.0 l | 20.0 l/100 | 80 | 170 | B | SAJAT_FIKTIV | adder | — | FIVEM_ELONEZET | igen |

## Haszonjármű

| Kód | Magyar név | Ár (NFt) | Sáv | Hajtás | Tank / akku | Fogyasztás | kW | km/h | Jogosítvány | Licenc | FiveM-modell | GTA VI | Integráció | Kereskedésben |
|---|---|---:|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `ALFOLD_PLATO` | Alföld Plató 3,5 t haszonjármű | 2 200 000 | KOZEP | dízel | 75.0 l | 9.5 l/100 | 105 | 160 | B | SAJAT_FIKTIV | bison | — | FIVEM_ELONEZET | igen |

## Furgon

| Kód | Magyar név | Ár (NFt) | Sáv | Hajtás | Tank / akku | Fogyasztás | kW | km/h | Jogosítvány | Licenc | FiveM-modell | GTA VI | Integráció | Kereskedésben |
|---|---|---:|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `ALFOLD_FURGON` | Alföld Furgon L2H2 | 2 600 000 | KOZEP | dízel | 80.0 l | 9.8 l/100 | 100 | 155 | B | SAJAT_FIKTIV | speedo | — | FIVEM_ELONEZET | igen |
| `RABA_VAN` | Rába Cargo furgon | 9 800 000 | SPORT | dízel | 70.0 l | 10.0 l/100 | 80 | 170 | B | FELULVIZSGALANDO | speedo | — | FIVEM_ELONEZET | igen |

## Kamion

| Kód | Magyar név | Ár (NFt) | Sáv | Hajtás | Tank / akku | Fogyasztás | kW | km/h | Jogosítvány | Licenc | FiveM-modell | GTA VI | Integráció | Kereskedésben |
|---|---|---:|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `MAGYAR_TEHER_18` | Mátyás T18 nyerges vontató | 22 000 000 | SZOLGALATI | dízel | 400.0 l | 31.0 l/100 | 330 | 90 | C | SAJAT_FIKTIV | phantom | — | FIVEM_ELONEZET | igen |
| `RABA_TRUCK` | Rába H18 pótkocsis teherautó | 36 000 000 | SZUPER | dízel | 300.0 l | 30.0 l/100 | 80 | 170 | C | FELULVIZSGALANDO | mule | — | FIVEM_ELONEZET | igen |

## Busz

| Kód | Magyar név | Ár (NFt) | Sáv | Hajtás | Tank / akku | Fogyasztás | kW | km/h | Jogosítvány | Licenc | FiveM-modell | GTA VI | Integráció | Kereskedésben |
|---|---|---:|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `VAROSI_BUSZ_12` | Városi 12 m-es csuklós busz | 45 000 000 | SZOLGALATI | dízel | 300.0 l | 38.0 l/100 | 240 | 90 | D | SAJAT_FIKTIV | bus | — | FIVEM_ELONEZET | csak intézmény |

## Motor

| Kód | Magyar név | Ár (NFt) | Sáv | Hajtás | Tank / akku | Fogyasztás | kW | km/h | Jogosítvány | Licenc | FiveM-modell | GTA VI | Integráció | Kereskedésben |
|---|---|---:|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `KORONA_250` | Korona 250 túramotor | 450 000 | BELEPO | benzin | 14.0 l | 3.4 l/100 | 18 | 135 | A | SAJAT_FIKTIV | bati | — | FIVEM_ELONEZET | igen |
| `CSEPEL_250` | Csepel 250 Street motorkerékpár | 2 400 000 | KOZEP | benzin | 12.0 l | 3.0 l/100 | 80 | 170 | A | FELULVIZSGALANDO | faggio2 | — | FIVEM_ELONEZET | igen |

## Taxi

| Kód | Magyar név | Ár (NFt) | Sáv | Hajtás | Tank / akku | Fogyasztás | kW | km/h | Jogosítvány | Licenc | FiveM-modell | GTA VI | Integráció | Kereskedésben |
|---|---|---:|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `PANNON_TAXI` | Pannon Hibrid taxi (sárga) | 1 900 000 | KOZEP | hibrid | 43.0 l + 1.3 kWh | 4.4 l/100 | 100 | 180 | B | SAJAT_FIKTIV | taxi | — | FIVEM_ELONEZET | igen |

## Rendőrautó

| Kód | Magyar név | Ár (NFt) | Sáv | Hajtás | Tank / akku | Fogyasztás | kW | km/h | Jogosítvány | Licenc | FiveM-modell | GTA VI | Integráció | Kereskedésben |
|---|---|---:|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `RENDOR_TISZA` | Rendőrségi Tisza 4x4 (szolgálati) | 9 000 000 | SZOLGALATI | dízel | 70.0 l | 10.0 l/100 | 160 | 220 | B | SAJAT_FIKTIV | police3 | — | FIVEM_ELONEZET | csak intézmény |

## Mentőautó

| Kód | Magyar név | Ár (NFt) | Sáv | Hajtás | Tank / akku | Fogyasztás | kW | km/h | Jogosítvány | Licenc | FiveM-modell | GTA VI | Integráció | Kereskedésben |
|---|---|---:|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `MENTO_ALFOLD` | Mentőautó (Alföld furgon alap) | 18 000 000 | SZOLGALATI | dízel | 80.0 l | 11.0 l/100 | 120 | 160 | B | SAJAT_FIKTIV | ambulance | — | FIVEM_ELONEZET | csak intézmény |

## Tűzoltóautó

| Kód | Magyar név | Ár (NFt) | Sáv | Hajtás | Tank / akku | Fogyasztás | kW | km/h | Jogosítvány | Licenc | FiveM-modell | GTA VI | Integráció | Kereskedésben |
|---|---|---:|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `TUZOLTO_MATYAS` | Tűzoltó gyorsbeavatkozó jármű | 60 000 000 | SZOLGALATI | dízel | 250.0 l | 35.0 l/100 | 250 | 110 | C | SAJAT_FIKTIV | firetruk | — | FIVEM_ELONEZET | csak intézmény |

## Mezőgazdasági jármű

| Kód | Magyar név | Ár (NFt) | Sáv | Hajtás | Tank / akku | Fogyasztás | kW | km/h | Jogosítvány | Licenc | FiveM-modell | GTA VI | Integráció | Kereskedésben |
|---|---|---:|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `MEZO_TRAKTOR` | Puszta 120 LE traktor | 14 000 000 | SZOLGALATI | dízel | 180.0 l | 20.0 l/100 | 90 | 40 | T | SAJAT_FIKTIV | tractor2 | — | FIVEM_ELONEZET | igen |

## Építőipari gép

| Kód | Magyar név | Ár (NFt) | Sáv | Hajtás | Tank / akku | Fogyasztás | kW | km/h | Jogosítvány | Licenc | FiveM-modell | GTA VI | Integráció | Kereskedésben |
|---|---|---:|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `EPITO_KOTRO` | Gumikerekes kotrógép | 26 000 000 | SZOLGALATI | dízel | 150.0 l | 15.0 l/100 | 110 | 30 | C | SAJAT_FIKTIV | bulldozer | — | FIVEM_ELONEZET | igen |

## Közútkezelő jármű

| Kód | Magyar név | Ár (NFt) | Sáv | Hajtás | Tank / akku | Fogyasztás | kW | km/h | Jogosítvány | Licenc | FiveM-modell | GTA VI | Integráció | Kereskedésben |
|---|---|---:|---|---|---|---|---:|---:|---|---|---|---|---|---|
| `KOZUT_SEPRO` | Közútkezelő útseprő | 12 000 000 | SZOLGALATI | dízel | 100.0 l | 14.0 l/100 | 90 | 60 | C | SAJAT_FIKTIV | utillitruck | — | FIVEM_ELONEZET | csak intézmény |

## Rendszámsablonok

| Kód | Megnevezés | Minta (L = betű, D = szám) | GTA-tábla (max. 8 karakter) | Megjegyzés |
|---|---|---|---|---|
| `BUSZ` | Autóbusz | `LL LL-DDD` | `LLLL-DDD` |  |
| `EPITOIPARI` | Munkagép | `LL-DDD` | `LL-DDD` |  |
| `IDEIGLENES` | Ideiglenes (P-s) rendszám | `P-DDDDD` | `P-DDDDD` | Próbarendszám / vásárlás utáni ideiglenes |
| `KOZUT` | Közútkezelő | `KK DD-DD` | `KKDD-DD` |  |
| `MENTO` | Mentőszolgálat | `MA DD-DD` | `MADD-DD` |  |
| `MEZOGAZDASAGI` | Lassú jármű / mezőgazdasági | `LL-DDD` | `LL-DDD` |  |
| `MOTOR` | Motorkerékpár | `LL LL-DD` | `LLLL-DD` | Kisebb tábla |
| `RENDOR` | Rendőrség | `RR DD-DD` | `RRDD-DD` | Hatósági jelzés |
| `SZEMELY` | Személygépkocsi (új, 2022-es formátum) | `LL LL-DDD` | `LLLL-DDD` | Fehér alap, EU-sáv, kék szegély |
| `TAXI` | Taxi (sárga tábla) | `TX DD-DD` | `TXDD-DD` | Sárga alapú tábla |
| `TEHER` | Tehergépkocsi | `LL LL-DDD` | `LLLL-DDD` |  |
| `TUZOLTO` | Tűzoltóság | `TU DD-DD` | `TUDD-DD` |  |
| `ZOLD` | Elektromos (zöld rendszám) | `LL LL-DDD` | `LLLL-DDD` | Zöld alapú tábla |

A rendszámot a szerver generálja (egyediség-ellenőrzéssel); a játékadapter a `gta_text` formát kapja, mert a GTA-tábla legfeljebb 8 karakteres.
