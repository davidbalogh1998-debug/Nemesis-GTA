# NFt gazdaság – főkönyv

Az egyetlen pénznem az **NFt** (NEMESIS Forint). Az összegek egész számok (BigInt / `bigint`), nincs lebegőpontos számítás.

> Biztonsági korlát: valódi pénzes átváltás, blokklánc-kibocsátás és kriptokereskedelem **nincs és nem is aktiválható** ebben a verzióban. Az NFt kizárólag játékon belüli elszámolási egység.

## Kettős könyvelés

- `ledger_accounts` – számlák (karakterenként: KÉSZPÉNZ, BANKSZÁMLA, MEGTAKARÍTÁS; számlaszám `NFT-####-####-####`).
- `journal_entries` – könyvelési tételek (típus, leírás, idempotencia-kulcs, hash-lánc).
- `postings` – tételsorok; minden tétel sorainak összege **pontosan 0**.

Rendszerszámlák:
| Számla | Szerep |
|---|---|
| `NFT-0000-0000-0001` KIBOCSÁTÁS | pénzteremtés forrása, egyedül ez lehet negatív |
| `NFT-0000-0000-0002` ÁLLAMKINCSTÁR | induló támogatás, kamat, juttatás forrása; bírság/terhelés célja |
| `NFT-0000-0000-0003` ADÓBEVÉTEL | átutalási adó (ha `TRANSFER_TAX_BPS` > 0) |

Pénzkínálat = −(kibocsátási számla egyenlege). Forgalomban lévő pénz = játékosszámlák összege.

## Garanciák (adatbázis-szinten kikényszerítve)

1. **Kiegyensúlyozottság** – halasztott constraint-trigger: kiegyensúlyozatlan tétel nem kerülhet be.
2. **Nincs negatív egyenleg** – CHECK, kivéve a kibocsátási számlát.
3. **Megváltoztathatatlanság** – a tételek és sorok nem módosíthatók, nem törölhetők (trigger). Hibát csak ellentételezéssel lehet javítani.
4. **Atomikusság** – egy tétel egy tranzakció; vagy minden sor bekerül, vagy egy sem.
5. **Idempotencia** – minden pénzmozgató kérés idempotencia-kulcsot kér. Ugyanazzal a kulccsal megismételt kérés ugyanazt az eredményt adja, pénz nem mozdul kétszer. Ugyanaz a kulcs eltérő tartalommal 409-es hibát ad.
6. **Párhuzamosság** – a számlák zárolása rögzített sorrendben (holtpontmentes), a tételek sorszámozása és hash-lánca advisory lockkal soros.
7. **Auditálhatóság** – minden tétel tartalmazza az előző tétel hash-ét (SHA-256). A `GET /api/admin/economy/verify` vagy a `./nemesis.sh <env> verify` újraszámolja a teljes láncot és minden egyenleget.

## Műveletek (1. fázis)

| Művelet | Ki | Leírás |
|---|---|---|
| Induló támogatás | rendszer | karakterkészítéskor `STARTING_CASH` + `STARTING_BANK` a kincstárból (egyszer, idempotensen) |
| Átutalás | játékos | NB-azonosítóra vagy számlaszámra, opcionális adó, `maxSingleTransfer` korlát |
| Befizetés / kivét / lekötés / feloldás | játékos | saját számlák között |
| Napi kamat | rendszer | 00:05-kor (Europe/Budapest) a megtakarításra, `SAVINGS_RATE_BPS` éves kamat, naponta egyszer |
| Napi pillanatkép | rendszer | 23:55-kor pénzkínálat/forgalom statisztika |
| Juttatás / terhelés | admin (`economy.grant` / `economy.charge`) | indoklással, auditálva |
| Számlazárolás | admin (`economy.freeze`) | zárolt számláról nem lehet utalni |
| Pénzkibocsátás | csak Tulajdonos | a kincstárba, indoklással |
