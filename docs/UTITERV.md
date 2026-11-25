# Ütemterv

## 1. fázis – Core + Gazdaság (KÉSZ)
- Fiókok: regisztráció, e-mail-megerősítés, belépés, 2FA, elfelejtett jelszó, munkamenetek, eszközkezelés
- Whitelist: jelentkezés, 15 kérdéses szabályzatvizsga (80% kell, napi 3 próba), admin elbírálás, interjú
- Szerepkörök és jogosultságok (9 szint), figyelmeztetés, kitiltás, audit napló
- Karakterek: megváltoztathatatlan azonosítók, karakterkorlát, okmányok, induló támogatás
- NFt főkönyv: kettős könyvelés, idempotencia, hash-lánc, napi kamat, pillanatképek, admin műveletek
- Webes bekötés: belépés, karakterválasztás, Főpult, Karakterem, NFt Bank, Beállítások, Adminisztráció valódi API-ból
- Docker Compose dev/prod, automatikus mentés, visszaállítás, terhelésteszt


## 2. fázis – CORE ENGINE 2.0: tulajdonrendszer (KÉSZ)
Részletek és az elfogadási kritériumok teljesülése: [CORE2.md](CORE2.md).
- Járművek (katalógus, magyar rendszám, alvázszám, forgalmi, biztosítás, garázs, előzmények)
- Ingatlanok (állami vásárlás, eladás, bérbeadás, bérleti szerződés, rezsi, ingatlanadó, garázskapacitás)
- Inventory (egyedi példányok, készletek, súly, tárolók, átadás, előzmények)
- NEMESIS Marketplace (atomi adásvétel, ajánlatok, bérleti hirdetések, keresés, szűrés)
- Térkép adatbázisból + térképszerkesztő
- Owner Control Center (irányítóközpont, gazdasági szabályozás, adatlap, gyanús tranzakciók, adóbeszedés)

A weboldal még demó jelöléssel futó menüpontjai: Vállalkozásaim, Ügyintézés, Közösség, Támogatás.

## Következő fázisok
- **11. NEMESIS Game Bridge** – verziózott szerver-szerver API (játékoscsatlakozás, whitelist-ellenőrzés, karakterbetöltés/-mentés, pozíció-, jármű- és inventory-szinkron, pénzügyi és ingatlanesemények, idempotens eseményfeldolgozás) és egyértelműen jelölt **Mock Game Adapter**. Nem létező GTA VI API-t nem feltételez; a valódi illesztés csak akkor, ha a hivatalos RP-platform technikai és felhasználási feltételei ismertek.
- **12. NEMESIS Simulation Engine** – elkülönített adatbázison futó gazdasági szimuláció 100–1000 virtuális játékossal, 1 naptól 1 évig (infláció, egyenlőtlenség, ingatlan- és autóárak, állami bevételek, duplikációs kockázat).
- **Vállalkozási rendszer, munkaerőpiac, termelés és logisztika**
- **Hitelezés és biztosítás** (bankkártyák, hitelek, számlázás, kereslet-kínálat alapú árazás, árindex → valódi inflációmérés)
- **Állami intézmények** (ügyintézés, okmányok, bírságok valódi adatokkal)
- **Teljes közösségi rendszer** (üzenetek, posztok, ticketek, értesítések WebSocketen) és **hangkommunikáció**
- **Későbbi GTA VI integráció** a Game Bridge-en keresztül
