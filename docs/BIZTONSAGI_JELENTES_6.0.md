# Biztonsági jelentés – CORE ENGINE 6.0-dev (NEMESIS LIFE + CORE 5.1)

> Belső, fejlesztői áttekintés és automatikus tesztek alapján. **Külső biztonsági áttekintés / behatolásteszt nem készült.**
> Az 5.0-s kontrollok ([`BIZTONSAGI_JELENTES_5.0.md`](BIZTONSAGI_JELENTES_5.0.md)) változatlanul érvényesek; itt csak az új és módosult pontok.

## 1. Fájlok és kártevők (CORE 5.1)

| Kontroll | Megvalósítás | Ellenőrzés |
|---|---|---|
| karantén | minden feltöltés karanténkönyvtárba kerül, `PENDING`; csak `CLEAN` (dev: `SKIPPED`) szolgálható ki vagy csatolható | core51 teszt |
| víruskereső hiba / elérhetetlen | a fájl karanténban marad, **soha nem lesz nyilvános**; korlátozott újrapróba, utána `FAILED` | core51 teszt (leállított `clamd`) |
| fertőzött fájl | tartalom azonnal törölve, `400 FILE_INFECTED`, moderációs napló | core51 teszt (EICAR) |
| éles kényszer | `AV_MODE=clamav` nélkül a szerver nem indul | core51 teszt |
| információszivárgás | nem ellenőrzött fájlra idegen felhasználó `404`-et kap (a létezés sem derül ki) | core51 teszt |
| **korlát** | a hivatalos vírusadatbázis itt nem volt letölthető – a detektálást csak EICAR-ral ellenőriztük | – |

## 2. Web push (CORE 5.1)

| Kontroll | Megvalósítás |
|---|---|
| hozzájárulás | kifejezett `consent:true` + a pontos, verziózott hozzájárulási szöveg; időpont és szöveg tárolva; bármikor visszavonható |
| SSRF | csak `https://` végpont és ismert push-szolgáltatói hosztok; belső címre (pl. `127.0.0.1`) nem küld – kivéve fejlesztői tesztmódban, kifejezett kapcsolóval, élesben tiltva |
| tartalom | a privát üzenet szövege soha nem kerül push-ba; titkosítás aes128gcm, VAPID-aláírás |
| elhalt feliratkozás | 404/410 → visszavonva |
| kulcsok | VAPID privát kulcs csak környezeti változóban; a böngésző csak a nyilvános kulcsot kapja |

## 3. Okmány-aláírókulcsok (CORE 5.1)

A kulcsállapot-végpont és a felület csak kulcsazonosítót, verziót, **HMAC-ujjlenyomatot** és okmányszámot ad vissza; a titok nem kerül
a válaszba, a naplóba és a böngészőbe (teszt ellenőrzi a válasz teljes szövegét). Kulcs a böngészőből nem módosítható. Az önellenőrzés
indoklást igényel és auditált. **Figyelem:** fejlesztői alapkulcs aktív, ha `DOCUMENT_SIGNING_KEYS` nincs megadva – éles indítás előtt kötelező saját kulcs.

## 4. NEMESIS LIFE – jogosultságok

| Jogosultság | Kinek | Mire |
|---|---|---|
| `life.use` | játékos | saját karakter életviteli funkciói |
| `life.manage` | SUPER_ADMIN (+ OWNER) | LIFE tulajdonosi fül, modulok, katalógusok |
| `life.permadeath` | ADMIN, SUPER_ADMIN (+ OWNER) | végleges halál kérelme / döntése |
| `life.criminal_audit` | **csak OWNER** | bizalmas bűnözői megítélés megtekintése |
| `assets.catalog` | SUPER_ADMIN, DEVELOPER (+ OWNER) | magyarosítási eszközkatalógus |

Minden karakterhez kötött végpont a meglévő „saját karakter” ellenőrzést használja (`myChar`): más felhasználó karakterével nem lehet
cselekedni. IC jogosultság (pl. `ems.treat`) intézményi tagsághoz **és szolgálathoz** kötött.

## 5. Visszaélés és csalás elleni kontrollok

| Kockázat | Kontroll | Teszt |
|---|---|---|
| dupla fogyasztás / tárgy-duplikálás | sorzárolás, egyedi fogyasztási kulcs, darabszám-ellenőrzés egy tranzakcióban | párhuzamos tesztek |
| szavatosság „frissítése” áthelyezéssel | egyesítéskor a régebbi gyártási idő marad | teszt |
| XP-farmolás / AFK | csak szerveroldali forrás; egyedi (karakter, képesség, forrás, hivatkozás); napi plafon; ismétlési csökkentés; szerveroldali időtartam (`TOO_EARLY`), várakozás (`COOLDOWN`), egyszerre egy tevékenység (adatbázis-egyediség) | teszt |
| kliensoldali XP / állapot beállítása | nincs ilyen végpont; az életállapotot csak szerver, a Game Bridge és a modulok (korlátozott tartományban) módosíthatják | teszt (404) |
| hírnév-manipuláció | értékelés csak valós, ellenőrzött ügylet résztvevőjétől, ügyletenként egyszer, napi korlát, önértékelés és **ugyanazon felhasználó másik karaktere** tiltva, kölcsönös értékelés 0 súllyal és moderációra, új fiók fél súllyal, Bayes-átlag | teszt |
| Mock Adapter visszaélés | sérülést / állapotot csak `is_test` fiók karakterére fogad; élesben a mock mód technikailag tiltott (3.1 óta) | teszt |
| hamis sérülés a webről | nincs ilyen végpont; csak HMAC-aláírt, időbélyeges, idempotens Game Bridge esemény | teszt |
| végleges halál visszaélés | játékosi hozzájárulás kötelező; négy szem elve (adatbázis-kényszer: döntő ≠ kérelmező); vagyon nem semmisül meg; auditált | teszt |
| modul visszaélés | fagyasztott kontextus, nincs `db` / `ledger`; csak kiegyensúlyozott, idempotens főkönyvi tétel; tárgykiadás engedélylistával; életállapot-változás tartománykorláttal; konfiguráció csak séma szerint | teszt |
| kitalált játékazonosítók | eredeti GTA VI hivatkozás csak igazolt forrással (szerver + adatbázis-kényszer); „Integrálva” csak igazolt hivatkozással | teszt |
| SMS-spam | percenkénti korlát (Redis), kliensazonosítós idempotencia | teszt / terhelés |
| ellopott telefon | a SIM-et az előfizető letilthatja, a szám megtartható; letiltott SIM-mel nincs szolgáltatás | teszt |

## 6. Adatvédelem, IC/OOC elkülönítés

- IC telefon: a címzett **csak hívószámot és a saját névjegyében mentett nevet** kap; OOC felhasználónév, e-mail, felhasználói azonosító
  nem kerül az SMS-eseménybe, a szálakba, a kapcsolatlistába (automatikus teszt + elfogadási teszt a teljes válaszszövegen).
- IC kapcsolat nem hoz létre OOC barátságot és nem ad OOC adatot.
- Bűnözői megítélés: nincs játékos-végpont, nem jelenik meg profilban vagy nyilvános hírnévben; tulajdonosi betekintés indoklással, auditálva.
- Egészségügyi adatok: kizárólag fiktív, IC adatok (sérülés, ellátás); valós egészségügyi adat nem kezelt.
- A játékbeli telefonszámok formátuma `+36 99 xxx xxxx`. **Figyelem:** a `99` valós magyar vezetékes körzetszám (Sopron környéke); a 7 jegyű
  előfizetői rész eltér a valós vezetékes formátumtól, de a számok így is hasonlíthatnak valódiakra. Élesítés előtt javasolt egy
  egyértelműen fiktív, valós számmal nem ütköző formátumra váltani (pl. játékon belüli saját előtag), vagy jogi ellenőrzés.

## 7. Pénzügyi integritás

Minden LIFE-pénzmozgás (bolt, tandíj, vizsgadíj, SIM, javítás, kórházi díj, mobilbank, hagyaték, modulterhelés) a meglévő főkönyvön,
kettős könyveléssel, idempotencia-kulccsal. A terheléses teszt után a főkönyv-ellenőrzés hibátlan (144 777 tétel, hash-lánc ép).
Új pénzteremtési út **nincs** (az NFt továbbra is csak virtuális játékpénz; nincs valódi pénzre váltás, kriptovaluta, blokklánc).

## 8. Webes kliens

- A LIFE-oldalak a meglévő `esc()` kimeneti escape-elést használják minden felhasználói / IC szövegre (név, SMS, megjegyzés, kapcsolat).
- Új külső szkript, CDN vagy `eval` nincs; a push-feliratkozás csak a böngésző engedélye **és** a hozzájárulási gomb után történik.

## 9. Nyitott biztonsági pontok

1. Külső biztonsági áttekintés / behatolásteszt – **nem készült**.
2. Valódi ClamAV-adatbázissal végzett detektálási teszt.
3. Valódi push-szolgáltatókkal végzett teszt (FCM / Mozilla / Apple).
4. A modulok azonos folyamatban futnak (nincs folyamatszintű homokozó) → csak átnézett, saját modul tölthető be (SDK.md 7.).
5. A végleges halál jogi / közösségi szabályzati háttere (játékosi hozzájárulás formája) a szerver szabályzatában rögzítendő.
6. A `+36 99` játékbeli számformátum valós körzetszámot használ – cserélendő vagy jogilag ellenőrizendő (6. pont).
