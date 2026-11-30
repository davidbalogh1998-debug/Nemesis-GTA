# Biztonsági őr – `wf.security` (`nemesis-wf-security`)

**Kategória:** Kereskedelem és szolgáltatás · **Munkakör:** `BIZTONSAGI_OR` · **Verzió:** 9.0.0-dev · **Függőség:** `wf.core`

Őrzési szerződés, őrjárat, eseményjelentés. NINCS rendőrségi hatáskör: nem intézkedhet, nem fér hozzá rendőrségi adatbázishoz – csak bejelentést tehet.

## Követelmények és felszerelés

- Szakmai bizonyítvány / engedély: `VAGYONOR_IGAZOLVANY` (a képzéshez kötöttek a tulajdonos által kikapcsolhatók: `edu_requirements_enabled`)
- Munkaruha: `BIZTONSAGI_EGYENRUHA` · Eszközök: — · Szolgálati jármű osztálya: —
- Napi feladatkorlát dolgozónként: 20 (tulajdonosi felületen állítható, naplózva)

## Feladattípusok és állapotgépek

### `ORJARAT` – Őrjárat

- Állapotok: `OPEN` → `PATROLLING` → `COMPLETED` → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)
- Csak adapterrel elérhető állapotok: `COMPLETED` ← `SECURITY_ROUND_DONE`
- Minimális szerveridő: `COMPLETED`: 120 mp
- Teljesítés igazolója: hiteles játékadapter (teszten: Mock, csak teszt-fiók)
- Díjazás: a műszak igazolt aktív ideje fizet (órabér); a feladat a teljesítmény-nyilvántartásba kerül

## Kiegészítő szabályok

- NINCS rendőrségi jogkör: rendőrségi végpontokhoz nem fér hozzá, nem intézkedhet. Eseményjelentés, és kérésre állampolgári 112-bejelentés (`source=CITIZEN`).
- Őrzési szerződés ajánlattal; napi díj számlázása ütemezetten.

## Közös biztonsági szabályok (Job Engine)

- Feladat csak aktív szerződéssel, szakmai bizonyítvánnyal és jelenléttel igazolt (Game Bridge `WORK_PRESENCE`) műszakban vehető fel; a bér az igazolt aktív percekből (`WORK_ACTIVITY`, percvödrönként egyszer, az eltelt időnél nem több) jár – AFK-farmolás ellen.
- Az állapotgép sorrendje kötött; a fizikai lépéseket webről nem lehet léptetni (`ADAPTER_REQUIRED`); az ismételt adapteresemény nem okoz második lépést vagy kifizetést.
- Saját (vagy saját fiók másik karakterének) megrendelése nem vállalható (`SELF_DEAL`).
- A modul kikapcsolásakor új művelet `MODULE_DISABLED`; a meglévő adatok és pénzügyi tételek megmaradnak.
- A Mock adapter csak teszt-fiók (`users.is_test`) karakterére hathat; éles környezetben tilos.

## Konfiguráció

- A Gazdasági szabályozás „Munkaerő (WORKFORCE)” csoportjai (`wf_*`), a szakma aktív állapota, napi korlátja és bizonyítványai (`PATCH /api/owner/work/professions/:code`), a munkakör alapbére (`PATCH /api/owner/work/jobs/:code`).

## Jogosultság

- Játékos: `life.use` + aktív munkaszerződés a szakmában; vezetői lépések: Business 2.0 szerepkör (CEO / MANAGER / OPERATIONS …); tulajdonos: `economy.manage`. IC-jogosultság azonosító: `ic:work.biztonsagi_or`.

## Játékadapter

- Események: `WORK_EVENT SECURITY_ROUND_DONE`
- Állapot: **MOCK_ONLY** – nem működő GTA VI script; kizárólag a Mock adapterrel, elkülönített tesztkörnyezetben tesztelve. A valódi kiérkezés, útvonal, rakodás a jövőbeli hiteles adapter feladata.

## Tesztek

- `apps/api/test/core90.e2e.spec.ts`, `apps/api/test/core90b.e2e.spec.ts`
