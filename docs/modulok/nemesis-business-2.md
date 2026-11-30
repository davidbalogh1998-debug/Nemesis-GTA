# NEMESIS Business 2.0 – `wf.business` (`nemesis-business-2`)

**Verzió:** 9.0.0-dev · **Függőség:** `wf.core` · A meglévő vállalkozásokra épül (nincs párhuzamos cégrendszer). Részletek: [`../CORE9.md`](../CORE9.md), 5. fejezet.

## Funkciók
- **Vezetői szerepkörök:** CEO, MANAGER, HR, FINANCE, OPERATIONS, SALES, STAFF.
- **Eszközök:** flotta és eszköznyilvántartás.
- **CRM.**
- **Árajánlat és elfogadás.**
- **Számlázás:** ÁFA-s, virtuális, kintlévőség és tartozás.
- **Beszerzés:** NPC-forrásból és B2B; raktári bevételezés a raktáros szakma feladataként.
- **Keretszerződés.**
- **Eredménykimutatás.**
- **Hírnév:** az ügyfél-értékelésekből.
- **Cégeladás:** a meglévő funkció.
- **Csődeljárás:** rendezés vagy felszámolás arányos felosztással.
- **Szabad árazás** a szabályozott sávon belül.

## Végpontok
`/api/work/biz/:bid/{control,positions,assets,fleet,customers,quotes,receivables,pnl,purchase-orders,sales-contracts}`, `/api/work/purchase-orders/:id/{decide,receive}`, `/api/work/sales-contracts/:id/{decide,deliver}`, `/api/work/invoices[/:id/pay]`, `/api/work/offers[/:id/accept|reject]`, `/api/work/insolvency/:id/settle`. Tulajdonos: `/api/owner/work/insolvency[/sweep|/:id/liquidate]`.

## Jogosultság
- Pénzügyi és szerződéses műveletekhez szerepkör vagy tulajdonosi vezetői jog kell (`NOT_MANAGER`).
- Csődeljárás alatt új kötelezettség nem vállalható (`INSOLVENT`).

## Beállítások
`wf_price_min_pct`, `wf_price_max_pct`, `insolvency_grace_days`, `vat_bps` (a meglévő).

## Tesztek
`test/core90b.e2e.spec.ts` (árajánlat, számla, CRM, B2B, csőd).
