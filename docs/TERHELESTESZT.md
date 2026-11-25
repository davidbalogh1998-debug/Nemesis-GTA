# Terhelésteszt – 300 egyidejű játékos

Futtatás (a `RATE_LIMIT=off`-fal indított API ellen, hogy a védelmi korlát ne torzítson):

```bash
cd apps/api && npm run build
API_URL=http://localhost:8080/api DATABASE_URL=postgres://… OWNER_LOGIN=owner OWNER_PASSWORD=… \
  node dist/loadtest/run.js 300 30    # játékosszám, másodperc / fázis
```

A teszt 300 fiókot regisztrál és ellenőriz, mindegyiknek karaktert hoz létre (induló támogatással), majd két fázist futtat:
- **Valósághű:** minden játékos 1 kérés/mp körül (egyenleg, tranzakciólista, átutalás, befizetés/kivét, profil) – ez már jóval több, mint egy valódi RP szerver weboldal-terhelése.
- **Stressz:** várakozás nélkül, amennyit a gép bír.
A végén a tulajdonos lefuttatja a teljes főkönyv-ellenőrzést.

## Eredmények

Mérési környezet: **2 magos** fejlesztői gép, amelyen az API (2 worker), a PostgreSQL, a Redis és maga a terhelésgenerátor is egyszerre futott.

| Fázis | Kérés/mp | Hiba | p50 | p95 | p99 |
|---|---|---|---|---|---|
| Valósághű, 300 játékos | ~299 | 0 | 5,6 ms | 22,4 ms | 51,5 ms |
| Stressz, 300 párhuzamos kapcsolat | ~459 | 0 | – | 1,49 s | – |

Átutalás p95 a valósághű fázisban: 51 ms.
Főkönyv-ellenőrzés a teszt végén: **HIBÁTLAN** – 9350 tétel, összeg 0, hash-lánc ép, minden egyenleg egyezik.

## Értékelés

- 300 játékos valósághű terhelését a gyenge, mindent egy gépen futtató környezet is hibátlanul, gyors válaszidővel szolgálta ki.
- A stresszfázisban a CPU volt a korlát (a terhelésgenerátor is ugyanazon a 2 magon futott). Egy 4–8 magos VPS-en `API_WORKERS=4` mellett többszörös tartalék várható.
- Éles indulás előtt ajánlott a tesztet a célszerveren is lefuttatni (külön `nemesis_loadtest` adatbázissal, **nem** az éles adatokon).

## CORE 3.0 – gazdasági terheléses teszt

`API_URL=… DATABASE_URL=… OWNER_LOGIN=… OWNER_PASSWORD=… node dist/loadtest/economy.js 300 30` – 300 egyidejű játékos, valós és stresszfázis, írási műveletekkel (bolti vásárlás, átutalás). Eredmények: `docs/TESZTJELENTES_3.0.md` 6. pont (valós terhelésnél 0% hiba, p95 ≈ 253 ms). Ez a webes API terhelése, nem GTA VI játékszerver-teszt.
