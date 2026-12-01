# CORE 9.1 – stabilizációs javítási jelentés (a CORE 9.5 részeként)

## 1. Gyári munka teljes elfogadási tesztje
`test/core91.e2e.spec.ts` – cég, GYÁRTÁS engedély, gyári munkás felvétele, nyersanyag-beszerzés, gyártás, műszak (Mock adapter, teszt-fiók), csatlakozás, a futó gyártás alatt a feladat nem zárható (`ORDER_RUNNING`), a befejezés kétszer hívva is egyszer, termék a készletben, szerveri igazolás (`VERIFIED / SERVER`), ismételt lezárás tiltva, párhuzamos és ismételt bérfizetés egyszer, pénzkínálat változatlan. **Átment.**

## 2. Buszjegy-duplikáció
A 9.0-ban javított hibát a `core90b` párhuzamos regressziós tesztje védi (változatlanul átmegy).

## 3. Idempotencia-audit (fizetés, tárgykiadás)
Módszer: minden szolgáltatásfüggvény, amely `idempotency_key`-t ellenőriz, megvizsgálva, hogy az ellenőrzés zár (tranzakciós advisory lock / `FOR UPDATE`) után történik-e.

| Függvény | Eredmény | Javítás |
|---|---|---|
| `JobEngine.bonus` (munkáltatói prémium) | zár nélkül ellenőrzött → párhuzamos azonos kérésnél unique-hiba (500), pénz nem duplikálódott | zár az ellenőrzés előtt |
| `JobEngine.create` (feladat idempotenciakulccsal) | zár nélkül | zár az ellenőrzés előtt |
| `ProductionService.importRaw` (`done`) | rendben (zár előtte) | – |
| többi (bolt, autó, átutalás, csomag, buszjegy, bírság, gyártás, NPC-kereslet …) | rendben | – |

Párhuzamos regressziós teszt (azonos kulcs, 6–8 egyidejű kérés): bolti vásárlás, autóvásárlás, átutalás, prémium – pontosan egy hatás, 5xx nélkül, pénzkínálat változatlan.

## 4. Főkönyvi zárolás
`0037_core91_ledger_fast_replay.sql`: a már könyvelt (visszajátszott) kérés a globális lánczár **nélkül** tér vissza. A könyvelési logika, a hash-lánc, a sorzárak sorrendje és a zár alatti ellenőrzés változatlan (párhuzamos azonos kulcsnál továbbra is pontosan egy könyvelés).
Elvetett ötlet: a sorzárak megszerzése a lánczár előtt – több könyvelést végző tranzakciókban holtpontot okozhatna.

Mérés (`scripts/bench/run.sh quick`, 2 CPU, 568 ezer naplósor, 6 mp / szint):

| Párhuzamosság | 20% ismételt kérés – előtte | utána |
|---:|---:|---:|
| 4 | 635/s, p95 9,2 ms | 875/s, p95 7,8 ms |
| 16 | 615/s, p95 36,3 ms | 728/s, p95 35,5 ms |
| 50 | 611/s, p95 108 ms | 650/s, p95 124 ms |

Az új (nem ismételt) könyveléseket a módosítás nem érinti; a mérés zajos (osztott gép), a különbségek egy része zaj. A 9.0 terhelési céljai (pénzügyi p95 < 1000 ms) ettől **nem tekinthetők teljesültnek** – a 300 VU-s terhelési tesztet célgépen kell megismételni.

## 5. Egységes mérőparancs
`bash scripts/bench/run.sh [quick|full] [címke]` – gépadatokkal, ugyanazzal a beállítással, eredmény: `docs/meresek/bench-<címke>.txt`. `full`: + 10 perces, 300 felhasználós vegyes terhelés a futó API ellen.

## 6. Nyitott
Docker / infrastruktúra-ellenőrzés: ebben a környezetben továbbra sem futtatható (A1).
