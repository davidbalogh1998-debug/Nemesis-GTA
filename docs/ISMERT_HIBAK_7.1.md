# Ismert hibák és korlátok – CORE ENGINE 7.1-dev

> **A rendszer továbbra sem tekinthető élesítésre késznek.** Az A-pontok mindegyike élesítési feltétel.

## A. Élesítést blokkoló pontok (nyitott élesítési feltételek)

| # | Pont | Állapot |
|---|---|---|
| A1 | Helyi Docker-teszt | ebben a környezetben nem futtatható; a 0021–0022 migrációval egy éles adatbázis másolatán is el kell végezni |
| A2 | LiveKit (hang, videó, képernyőmegosztás, telefonos hanghívás) | ellenőrizetlen |
| A3 | Hiteles GTA VI játékadapter | hiányzik – lásd [`GTA6_FUGGOSEGEK_7.1.md`](GTA6_FUGGOSEGEK_7.1.md) |
| A4 | Hivatalos ClamAV-adatbázis | csak EICAR-teszt |
| A5 | Valódi push-szolgáltatók | csak saját push-mock |
| A6 | Böngészőkompatibilitás | Firefox, Edge, valódi Safari (macOS / iOS), valódi mobilkészülékek nem tesztelve (Chrome + WebKitGTK igen) |
| A7 | Külső biztonsági audit / behatolásteszt | nem készült |
| A8 | Terhelés / teljesítménycélok | a 7.1-es 10 perces mérésen a késleltetési célok **nem teljesültek** (nem pénzügyi p95 520 ms, pénzügyi p95 1 101 ms); A/B szerint nem a 7.1 kódja okozza (a 7.0 ugyanott ugyanígy teljesít), hanem a globális főkönyvi zár telítettsége ezen a 2 vCPU-s gépen és adatállapoton – célgépen, friss adatbázison újramérendő ([`TELJESITMENY_7.1.md`](TELJESITMENY_7.1.md)) |
| A9 | **Gazdasági alapértékek** | a szimuláció szerint gyenge bűnüldözésnél az alapbeállításokkal a bűnözés ~6,8× jövedelmezőbb óránként a legális munkánál; a karakterenkénti keretek tulajdonosi beállítása indulás előtt szükséges (GAZDASAGI_SZIMULACIO_7.1) |

## B. Funkcionális hiányok / korlátok

1. **Fiktív pénzügyi minijátékok** (7.0 illegális gazdaság): nincs megvalósítva (NOT_IMPLEMENTED).
2. **Crime Engine fizikai lépései** a Game Bridge-en futnak, nem az Interakciós keretrendszeren (PARTIAL) – az adapter elkészültekor egységesítendő.
3. **Börtönmunka időtartama** az interakció-definíció fix időtartama (30 perc); a munkakörönkénti eltérő hosszt a beszámítási bónusz modellezi.
4. **Jelenlét-követelmény** a börtönmunkánál opcionális (`prison_work_requires_presence`, alapból 0), mert hiteles adapter nélkül minden munkát blokkolna.
5. **Látogatás megtartása**: végpont és felület kész, célzott automatikus teszt nincs (IMPLEMENTED).
6. **Visszailleszkedés**: a „munka” és „lakhatás” feltétel a meglévő rendszerek adataiból (munkaszerződés / cégtagság, saját ingatlan / kulcs) – bérlés külön nem számít, ha nincs hozzá kulcs.
7. **Egészség**: a börtönélet a szükségletekre, fáradtságra, stresszre és képességekre hat; sérülés / betegség börtönbeli ellátása külön nincs (a meglévő egészségügyi rendszer érvényes).
8. **7.0 előtt befogadott fogvatartottak**: nincs megőrzési tárolójuk (a tárgyaik náluk maradtak) – szabaduláskor nincs visszaadandó tárgy.
9. **Napirend**: egyetlen, szerverszintű napirend Budapest szerinti órával; fogvatartottanként eltérő napirend nincs.
10. **Inflációs elemzés**: a bolti árindex a szimulációban nem mozdul, mert a modell nem tartalmaz legális fogyasztást.
11. **Kezdővédelem** karakterkorra épül, a fiók korára nem.
12. A 7.0 B-listájának pontjai (fejtörőtípusok bővítése kódváltozással, logó kézi azonosítóval, naplók ritkítása stb.) változatlanul érvényesek;
    a 7.0 B1 (csonka specifikáció) a 7.1-gyel megoldva, a 7.0 B3 (új bűncselekmény-típus csak SQL-lel) részben megoldva (másolás a felületen).

## C. Fejlesztés közben talált és javított hibák (7.1)

| Hiba | Javítás |
|---|---|
| **7.0:** a napi kibocsátási keret csak a bűnügyi kifizetést számolta; a feketepiaci felvásárlás és a területi jutalom korlátlan pénzt teremthetett | minden NPC-forrású kibocsátás a keretben, naplózva (`uw_emissions`) |
| Nest DI: a Prison Life nem érte el a `PrisonService`-t | a StateModule exportálja |
| Tranzakción belüli `.catch` (ruházat-lekérdezés) – hiba esetén a PG tranzakció megszakadt volna | eltávolítva |
| Csoport-feloszlatás indoklás-ellenőrzése: egy szövegcsere a vezetőváltásba is bekerült | javítva, kötelező `tsc --noEmit` a build előtt |
| Program napi korlátja: a `date` típusú mező szöveges összehasonlítása időzóna miatt hibás volt (a második foglalkozás is átment) | összehasonlítás az adatbázisban (`last_session_day = nap::date`) |
| A 7.1 tesztje a visszailleszkedés teljesítését és a mentesítést feltételesen ellenőrizte (a tesztadatbázisban nincs ingatlan) – így az ág valójában nem futott | a teszt létrehozza a munkaszerződést és az ingatlant, és feltétel nélkül ellenőriz |
| Felület: néhány ikon nem létezett a meglévő ikonkészletben (üres ikon) | meglévő ikonokra cserélve |
| Felület: az oldalsáv „v7.0.0-dev” verziót mutatott | 7.1.0-dev |

## D. Környezeti korlátok

- Docker nem érhető el → Docker Compose, LiveKit és a `clamav` konténer nem indítható.
- A ClamAV hivatalos adatbázisa, a Firefox, a Playwright Firefox/WebKit böngészői letöltése tiltott.
- 2 vCPU, a terhelésgenerátor ugyanazon a gépen fut.
