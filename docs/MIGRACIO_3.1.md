# Frissítés 3.0 → 3.1 (migrációs útmutató)

A 3.1 stabilizációs kiadás. Nem töröl adatot, de két **adatbázis-szintű védelmet** vezet be, és megváltoztatja az ütemező alapértelmezését.

## 1. Mentés

```bash
./nemesis.sh prod backup
```

## 2. Kód és környezeti változók

A `.env.prod`-ba (lásd `.env.prod.example`):

```
SCHEDULER=on                  # KÖTELEZŐ kifejezetten megadni (on vagy off) – nélküle az éles szerver nem indul el
DB_POOL_MAX=40                # workerenkénti felső határ; a tényleges értéket az API a max_connections alapján csökkenti
DB_RESERVED_CONNECTIONS=15    # ennyi PostgreSQL-kapcsolat marad szabadon (mentés, psql, migráció)
DB_ACQUIRE_TIMEOUT_MS=15000   # ennyit vár egy kérés legfeljebb szabad kapcsolatra
```

`BRIDGE_MOCK`: élesben a mock adapter a beállítástól függetlenül tiltott; ha `on` értéket kap, a szerver el sem indul.

## 3. Migrációk

```bash
./nemesis.sh prod build && ./nemesis.sh prod up      # az API induláskor lefuttatja a migrációkat
# vagy kézzel: ./nemesis.sh prod migrate
```

| Fájl | Tartalom |
|---|---|
| `0007_core31_stability.sql` | halasztott (commitkor ellenőrzött) idegen kulcsok a főkönyvi tételre; **egyenlegvédő trigger** (számlaegyenleg csak főkönyvi tétellel változhat, új számla csak 0 egyenleggel nyitható); `scheduler_state` tábla |
| `0008_ledger_post_fn.sql` | `ledger_post()` adatbázis-függvény: a könyvelés egy hívásban; a hash-számítás bitre azonos a korábbival, a meglévő hash-lánc érvényes marad |

**Figyelem – közvetlen SQL-korrekció:** a 0007 után a `ledger_accounts.balance` közvetlen `UPDATE`-tel nem módosítható. Korrekció csak főkönyvi tétellel történhet: Owner → Gazdaság → Juttatás / Terhelés, vagy `ADJUSTMENT` tétel. Ez szándékos.

## 4. Az ütemező változásai

| Beállítás (Gazdasági szabályozás → Ütemező) | Alap | Jelentés |
|---|---|---|
| `auto_charges_enabled` | **0** | Ingatlan- és gépjárműadó, vállalkozási adó, telephelydíj automatikus beszedése. Bekapcsolás után **a következő teljes időszaktól** szed, visszamenőleg és a folyó hónapra nem. |
| `auto_payroll_enabled` | 1 | A lezárt műszakok automatikus bérfizetése |
| `dynamic_pricing_enabled` | 1 | Nyersanyagárak napi igazítása – **forgalom nélkül az ár nem változik** |

Ha a 3.0 alatt az automatikus beszedés már futott, a 3.1 után kikapcsolt állapotban indul. Kapcsold vissza, ha szeretnéd.

## 5. Ellenőrzés

```bash
curl -s https://<domain>/api/health          # "version":"3.1.0"
./nemesis.sh prod verify                      # főkönyv: ok
./nemesis.sh prod logs api | grep kapcsolatkeret
```

## Visszaállítás

Az API leállítása után: `./nemesis.sh prod restore backups/prod/<a frissítés előtti mentés>.dump`, majd a 3.0-s kód visszatelepítése.
