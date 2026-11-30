# Keresletvezérelt NPC-megrendelések – `wf.demand` (`nemesis-npc-demand`)

**Verzió:** 9.0.0-dev · **Függőség:** `wf.core`, `wf.business`. Részletek: [`../CORE9.md`](../CORE9.md), 6. fejezet.

## Pénzügyi modell (nem teremt pénzt)
`TREASURY → NPC_DEMAND` (tulajdonosi feltöltés) + `TAX_REVENUE → NPC_DEMAND` (adó-újrahasznosítás, `demand_tax_recycle_bps`) → generáláskor `NPC_DEMAND → NPC_DEMAND_ESCROW` → igazolt teljesítéskor `ESCROW → cég (nettó) + TAX_REVENUE (ÁFA)`, a minőséggel arányosan; maradék, lejárat és meghiúsulás esetén `ESCROW → NPC_DEMAND`. Minden mozgás főkönyvi átvezetés, ellenőrizhető forrással.

## Profilok (9)
| Profil | Megjegyzés |
|---|---|
| taxi | csak teszt |
| céges csomag | |
| nagykereskedelmi fuvar | |
| flotta-karbantartás | |
| lakásfelújítás | |
| lakossági vásárlás | valódi készletből |
| vontatás | csak teszt |
| útjavítás | |
| rendezvénybiztosítás | |

## Szabályok
- Generálás naponta egyszer, csak kínálat mellett (aktív szolgáltató cég a szakmában).
- A darabszám a kínálattal skálázódik, az ár a sávon belül, a tegnapi teljesítési arány szerint rugalmasan.
- Napi plafon: `demand_daily_budget_cap`.
- Lejárat: `demand_order_ttl_h`.
- A csak-teszt profilok éles környezetben nem generálódnak és nem vállalhatók.

## Végpontok
`GET /api/work/demand`, `POST /api/work/demand/:id/accept`. Tulajdonos: `POST /api/owner/work/demand/fund`, `POST /api/owner/work/demand/generate`, `PATCH /api/owner/work/demand/profiles/:code`.

## Tesztek
`test/core90.e2e.spec.ts` (pénzmennyiség változatlan), `test/core90b.e2e.spec.ts` (csak-teszt profil, NPC-építés letétből), `test/sim/wf.sim.ts`.
