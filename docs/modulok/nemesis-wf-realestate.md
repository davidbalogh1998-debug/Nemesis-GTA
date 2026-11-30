# Ingatlanközvetítő – `wf.realestate` (`nemesis-wf-realestate`)

**Kategória:** Kereskedelem és szolgáltatás · **Munkakör:** `INGATLANKOZVETITO` · **Verzió:** 9.0.0-dev · **Függőség:** `wf.core`

Megbízás a meglévő ingatlanpiacon; dokumentált közvetítői díj (alap: 3%) a közvetítő iroda számlájára.

## Követelmények és felszerelés

- Szakmai bizonyítvány / engedély: `INGATLAN_KEPESITES` (a képzéshez kötöttek a tulajdonos által kikapcsolhatók: `edu_requirements_enabled`)
- Munkaruha: — · Eszközök: — · Szolgálati jármű osztálya: —
- Napi feladatkorlát dolgozónként: 20 (tulajdonosi felületen állítható, naplózva)

## Feladattípusok és állapotgépek

### `KOZVETITES` – Ingatlanközvetítés

- Állapotok: `OPEN` → `LISTED` → `SOLD` → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)
- Csak adapterrel elérhető állapotok: nincs (webes / szerveroldali lépések)
- Minimális szerveridő: —
- Teljesítés igazolója: szerver (a valódi készlet- / főkönyvi művelet maga az igazolás)
- Díjazás: jutalék a valódi ügylet nettó értékéből (szerződés: jutalék bázispont)

## Kiegészítő szabályok

- Megbízás az eladótól (`POST /api/work/realestate/mandate`), a közvetítő vállalja, vásárlás (`POST /api/work/realestate/:id/buy`): vevő → eladó (vételár − díj) + iroda (dokumentált díj, `wf_broker_fee_bps`, alap 3%); a tulajdon a meglévő ingatlan-nyilvántartásban és az `ownership_history`-ben száll át.

## Közös biztonsági szabályok (Job Engine)

- Feladat csak aktív szerződéssel, szakmai bizonyítvánnyal és jelenléttel igazolt (Game Bridge `WORK_PRESENCE`) műszakban vehető fel; a bér az igazolt aktív percekből (`WORK_ACTIVITY`, percvödrönként egyszer, az eltelt időnél nem több) jár – AFK-farmolás ellen.
- Az állapotgép sorrendje kötött; a fizikai lépéseket webről nem lehet léptetni (`ADAPTER_REQUIRED`); az ismételt adapteresemény nem okoz második lépést vagy kifizetést.
- Saját (vagy saját fiók másik karakterének) megrendelése nem vállalható (`SELF_DEAL`).
- A modul kikapcsolásakor új művelet `MODULE_DISABLED`; a meglévő adatok és pénzügyi tételek megmaradnak.
- A Mock adapter csak teszt-fiók (`users.is_test`) karakterére hathat; éles környezetben tilos.

## Konfiguráció

- A Gazdasági szabályozás „Munkaerő (WORKFORCE)” csoportjai (`wf_*`), a szakma aktív állapota, napi korlátja és bizonyítványai (`PATCH /api/owner/work/professions/:code`), a munkakör alapbére (`PATCH /api/owner/work/jobs/:code`).

## Jogosultság

- Játékos: `life.use` + aktív munkaszerződés a szakmában; vezetői lépések: Business 2.0 szerepkör (CEO / MANAGER / OPERATIONS …); tulajdonos: `economy.manage`. IC-jogosultság azonosító: `ic:work.ingatlankozvetito`.

## Játékadapter

- Nincs fizikai lépés.
- Állapot: **MOCK_ONLY** – nem működő GTA VI script; kizárólag a Mock adapterrel, elkülönített tesztkörnyezetben tesztelve. A valódi kiérkezés, útvonal, rakodás a jövőbeli hiteles adapter feladata.

## Tesztek

- `apps/api/test/core90.e2e.spec.ts`, `apps/api/test/core90b.e2e.spec.ts`
