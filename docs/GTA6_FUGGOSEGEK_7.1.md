# GTA VI-függő funkciók – külön lista (CORE 7.1)

> Ezek a funkciók szerveroldalon elkészültek, de **a játékbeli részük hiteles GTA VI játékadapter nélkül nem működik**.
> Jelenleg kizárólag a Mock Game Adapter küldhet ilyen eseményt, és csak `is_test` fiókok karakterére (éles fiókra `MOCK_LIVE_ACCOUNT`).
> **Egyik modul sincs „működő GTA VI scriptként” jelölve** (`sdk_modules.meta.gameAdapter.status` soha nem `VERIFIED`).

| Funkció | Modul | Bridge-esemény / interfész | Mi kell a játékszervertől |
|---|---|---|---|
| Akciók fizikai lépései (megérkezés a helyszínre, menekülés, átadás) | nemesis-crime, -robbery, -burglary, -heists, -organizations | `CRIME_STEP {characterId, runId, stage}` | pozíció- és zónaellenőrzés, a lépés teljesítésének igazolása |
| Jármű ellopása, bontóba vitele (fizikai birtoklás) | nemesis-vehicle-crime | (tervezett: jármű-birtoklási esemény) | jármű-entitás, birtokos, zár |
| Utcai verseny ellenőrzőpontjai és célideje | nemesis-street-racing | `RACE_CHECKPOINT`, `RACE_FINISH` | időmérés, útvonal, csalásvédelem |
| Területi jelenlét | nemesis-territories | (tervezett) | jelenlét a területen |
| Helyszínelés fizikai jelenléte | nemesis-evidence | (tervezett) | a rendőr a helyszínen van |
| Fizikai fogvatartás, cella, mozgáskorlátozás | nemesis-prison-life | (tervezett: `CUSTODY_STATE`) | teleport / zárt terület, szökés detektálása |
| Börtönmunka jelenléthez kötése | nemesis-prison-life | `CHARACTER_STATE {online}` (meglévő) + `prison_work_requires_presence = 1` | jelenlét-esemény |
| `ONLINE` időszámítás (csak játékban töltött idő) | nemesis-prison-life (4.0 alap) | `CHARACTER_STATE {online}` | megbízható be/kilépés esemény |
| Látogatás fizikai megtartása | nemesis-prison-life | (tervezett) | látogatóterem, jelenlét |

## A webes / szerveroldali rész, ami adapter nélkül is működik

Szervezetek és bandák, tervezés, fejtörők, jutalmak, feketepiac, tisztázás, bizonyíték-kezelés a felületen, rendőrségi ügy, bíróság, bírság,
elkobzás, börtönidő, börtönmunka (jelenlét-követelmény nélkül), napirend, bolt, programok, fegyelmi, feltételes szabadság, szabadulás,
visszailleszkedés, mentesítés, tulajdonosi irányítás, gazdasági jelentések.
