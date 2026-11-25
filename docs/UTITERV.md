# Ütemterv

## 1. fázis – Core + Gazdaság (KÉSZ, ez a csomag)
- Fiókok: regisztráció, e-mail-megerősítés, belépés, 2FA, elfelejtett jelszó, munkamenetek, eszközkezelés
- Whitelist: jelentkezés, 15 kérdéses szabályzatvizsga (80% kell, napi 3 próba), admin elbírálás, interjú
- Szerepkörök és jogosultságok (9 szint), figyelmeztetés, kitiltás, audit napló
- Karakterek: megváltoztathatatlan azonosítók, karakterkorlát, okmányok, induló támogatás
- NFt főkönyv: kettős könyvelés, idempotencia, hash-lánc, napi kamat, pillanatképek, admin műveletek
- Webes bekötés: belépés, karakterválasztás, Főpult, Karakterem, NFt Bank, Beállítások, Adminisztráció valódi API-ból
- Docker Compose dev/prod, automatikus mentés, visszaállítás, terhelésteszt

A weboldal többi menüpontja (Járművek, Ingatlanok, Tárgyak, Vállalkozások, Ügyintézés, Piactér, Közösség, Támogatás) **élő módban „DEMÓ – következő fázis” jelölést kap**: a dizájn és a működés megmaradt, de ezek még helyi demóadatokkal futnak, és a pénzmozgató gombjaik élő módban nem módosítják a valódi egyenleget.

## Következő fázisok (javaslat)
2. **Gazdaság bővítés:** bankkártyák, hitelek, számlázás/csekk, biztosítás, kereslet-kínálat alapú árazás, adórendszer finomhangolás
3. **Járművek és ingatlanok:** forgalmi engedély, garázs, adásvétel főkönyvön keresztül, bérlés, közös tulajdon
4. **Vállalkozások:** cégalapítás, céges számla, alkalmazottak, bérfizetés, könyvelés
5. **Közösség:** üzenetek, posztok, ticketrendszer, értesítések WebSocketen, hang (WebRTC)
6. **Világ / térképszerkesztő:** helyszínek, telkek, zónák szerkesztése a budapesti térképen
7. **Owner Control Center** és FiveM szerveroldali integráció (játékbeli pénz = ugyanaz a főkönyv)

## Hiányzó specifikáció
A „CORE ENGINE 1.0 MASTER DEVELOPMENT PROMPT” fájl a **10. pontnál (Owner Control Center) megszakadt**. A 10. ponttól kezdődő részt kérlek küldd el újra, hogy a későbbi fázisok pontosan a szerint készüljenek.
