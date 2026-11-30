# NEMESIS Job Engine – `wf.core` (`nemesis-job-engine`)

**Verzió:** 9.0.0-dev · **Függőség:** `core.sdk` · **Függő modulok:** minden `wf.*` szakma, `wf.business`, `wf.demand` (ezért nem kapcsolható ki, amíg ezek aktívak – `HAS_DEPENDENTS`)

A munkavégzés közös keretrendszere. Részletes leírás: [`../CORE9.md`](../CORE9.md), 3. fejezet.

## Felelősség
- **Munkaviszony:** foglalkoztatási forma, heti óraszám, próbaidő, jutalék, pozíció, felmondási idő, megszűnés (felmondás, elbocsátás, próbaidő, közös megegyezés).
- **Műszak:** webes kezdés → adapter-igazolt jelenlét → percvödrös aktivitás → zárás; AFK- és jelenlét-időtúllépés.
- **Feladat-állapotgép:** kiírás, vállalás, léptetés, adapter-only lépések, minimumidők, igazolás (adapter, szerver, ügyfél, vezető), megszakítás, értékelés.
- **Bérkiegészítők** a meglévő bérszámfejtésben: darabbér, jutalék, prémium, fizetett szabadság, egyszeri kifizetés (`payslip_id`).
- **Eszközkiadás:** munkaruha, szerszám, szolgálati jármű; visszavétel a szerződés megszűnésekor.

## Végpontok
`/api/work/me`, `/api/work/tasks/*`, `/api/work/shifts/*`, `/api/work/contracts/:id/*`, `/api/work/leave/:id/decide`. Tulajdonos: `/api/owner/work/overview`, `/api/owner/work/professions/:code`, `/api/owner/work/jobs/:code`, `/api/owner/work/sweep`.

## Beállítások
`wf_require_shift`, `wf_activity_max_min`, `wf_presence_timeout_min`, `wf_idle_end_min`, `wf_casual_max_hours`, `wf_part_time_max_hours`, `wf_bonus_max_pct`.

## Game Bridge
`WORK_PRESENCE`, `WORK_ACTIVITY`, `WORK_EVENT`. Állapot: MOCK_ONLY.

## Tesztek
`test/core90.e2e.spec.ts` (Job Engine, visszaélések, 14 lépéses elfogadás), `test/core90b.e2e.spec.ts`.
