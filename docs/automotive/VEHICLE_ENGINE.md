# Vehicle Engine 2.0 – állapot, telemetria, kopás, kulcsok

## Járműadatok
Egyedi azonosító (UUID), VIN (17 karakter), magyar rendszám (sablon szerint, egyedi), forgalmi engedély, tulajdonostörténet (`ownership_history`), márka/típus, évjárat, km-óra, hat alkotóelem állapota (motor, váltó, fék, gumi, akkumulátor, karosszéria), olaj-km, üzemanyag (l) / töltöttség (kWh), szervizkönyv, balesettörténet, kötelező biztosítás, casco, műszaki vizsga, beépített tuning-elemek, becsült piaci érték.

**Összállapot** = motor 30% + váltó 15% + fék 15% + gumi 10% + akku 5% + karosszéria 25% (súlyozott, egészre kerekítve; a régi `condition_pct` mezőt ez tölti, így a CORE 9.0 kódok változatlanul működnek).

**Becsült érték** = listaár × kor-tényező (0,88^év, min. 0,15) × km-tényező (1 − km/400 000, min. 0,3) × állapot-tényező (0,35 + 0,65 × súlyozott állapot) + a beépített tuning-elemek alapárának fele.

## Telemetria (`VEHICLE_TELEMETRY`, csak adapterből)
1. `eventRef` idempotens (azonos jármű + azonos eventRef = egyszeri feldolgozás, visszajátszás).
2. Jogosultság: tulajdonos vagy érvényes, vissza nem vont kulcs birtokosa (`NOT_AUTHORIZED_DRIVER`). Lefoglalt / visszavett / bontott jármű: `VEHICLE_INACTIVE`.
3. Km-óra: visszafelé → `ODOMETER_ROLLBACK` (naplózva, elutasítva); az előző elfogadott méréshez képest `auto_max_speed_kmh` × eltelt óra + 5 km-nél nagyobb ugrás → `ODOMETER_IMPLAUSIBLE`. Az adatbázis-trigger a közvetlen SQL-módosítást is tiltja.
4. Fogyasztás a **szerver** számolja a típus adatlapjából (l/100 km, kWh/100 km; hibrid: először akku, majd benzin). A kliens nem küldhet üzemanyagszintet.
5. Kopás km-arányosan (`auto_wear_per_thousand_km`, alap: motor 0,35, váltó 0,2, fék 1,2, gumi 1,0, akku 0,15 százalékpont / 1000 km); lejárt olajcsere után a motor háromszoros ütemben kopik.
6. Sérülés: eseményenként alkotóelemenként legfeljebb 60 százalékpont. `accident.severity ≥ 1` esetén balesetrekord (`BAL-…`) a forrás megjelölésével.

## Kulcsok és zár
Fajták: MESTER, POT (pótkulcs, max. 2 érvényes, díjas), BERLES, TESZTVEZETES (15 perc), FLOTTA, HATOSAGI. Visszavonható; tulajdonosváltáskor minden kulcs érvénytelen, az új tulajdonos mesterkulcsot kap. Központi zár: csak a tulajdonos.

## Km-óra korrekció
Csak tulajdonosi jogkörrel (`POST /owner/auto/vehicles/:id/odometer`), kötelező indoklással, auditnaplóval (pl. műszercsere).
