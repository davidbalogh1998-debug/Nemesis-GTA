# CORE ENGINE 3.1 – tesztjelentés

Az utolsó, végleges ellenőrzés dátuma: 2026. 11. 26.

Környezet: fejlesztői gép, 2 CPU-mag, 8 GB RAM. PostgreSQL 16 (`max_connections=100`, `synchronous_commit=on`), Redis 7, Node 22. Az API 2 workerrel futott, és **a terhelést generáló program ugyanezen a gépen futott**.

Minden szám ezen a napon, a végleges kóddal ténylegesen lefuttatott mérésből származik. A fejlesztés közbeni (2026. 11. 25-i) mérések nem szerepelnek, mert a terheléses teszt módszertana azóta pontosabb lett (lásd 3. pont).

## 1. Mentések

- Fejlesztés előtt: `backups/dev/pre_core31_20261125_191917.dump`.
- A végleges ellenőrzés előtt: `backups/dev/pre_core31_20261126_063026.dump` + `.sha256`; `pg_restore --list` 631 bejegyzést olvas ki.
- A 3.1 lezárásakor: `backups/dev/post_core31_20261126_065301.dump` + `.sha256`.

## 2. Automatikus tesztek – az időszakos hiba

**69/69 sikeres**: a korábbi 62 teszt + 7 új (`test/core31.e2e.spec.ts`). Minden futás `--verbose` kimenettel, naplófájlba (`/tmp/runs/*.log` a fejlesztői gépen).

| Futtatási mód | Eredmény |
|---|---|
| Teljes csomag, terhelés nélkül | **12/12 futás 69/69**, a statisztika-gyorsítótár utolsó módosítása után további **3/3** |
| Teljes csomag **300 fős terheléses teszt közben** (a 3.0-ban ilyenkor bukott el a teszt) | **3/3 futás 69/69** – mindhárom terheléses fázis alatt futott egy (valós, koncentrált, stressz) |

Az időszakos hiba oka és javítása (részletesen: `CORE31.md`):
- **Az időszakosan bukó teszt:** `core.e2e.spec.ts` → „párhuzamos átutalások”.
- **A hiba oka:** a PostgreSQL-kapcsolatok elfogytak (`53300 too many clients`), és ilyenkor a kérések `500`-as hibát kaptak.
- **A javítás:**
  - az induló API a `max_connections` értékhez igazítja a workerenkénti kapcsolatkészletet;
  - egy kérés legfeljebb adott ideig vár szabad kapcsolatra;
  - adatbázis-hibánál a válasz `503` / `409` értelmes hibakóddal;
  - a tesztalkalmazás saját, kisebb kapcsolatkészletet kap.

## 3. Terheléses teszt – 300 egyidejű játékos

Parancs: `node dist/loadtest/economy.js 300 30`. Három fázis, egyenként 30 mp:
- **Valós:** vegyes kérések, kb. 1 kérés/mp/játékos.
- **Koncentrált vásárlás:** mind a 300 játékos **ugyanabban az egy boltban** vásárol, kb. 1 vásárlás/mp/játékos.
- **Stressz:** vegyes kérések gondolkodási idő nélkül.

**Ez a webes API terhelése, nem GTA VI játékszerver-teszt.**

**Módszertani javítás:** az első mai futásban a koncentrált fázis p95-értéke 683 ms lett, de 1 734 kérést elutasított a rendszer: a vevők elérték a 30 kg-os hordozókapacitást. Az olcsó elutasítások szépítették az eredményt. Ezért a terhelő programban:
- a vevők kapacitása megemelve, így minden kérés a teljes vásárlási utat járja végig;
- az elutasítások hibakód szerint is kiíródnak.

Az alábbi számok már így készültek.

### Végleges mérés (tiszta futás, más terhelés nélkül, a végleges kóddal)

| Fázis | Kérés/mp | Hiba | Elutasítás | p50 | p95 | p99 | max |
|---|---|---|---|---|---|---|---|
| Valós – összes | 287 | **0%** | 0 | 6,2 ms | **43,9 ms** | 1 252 ms | 1 754 ms |
| Valós – bolti vásárlás | – | 0% | 0 | 17,9 ms | 74,2 ms | 1 350 ms | 1 645 ms |
| Valós – statisztika | – | 0% | 0 | 1,5 ms | 26,4 ms | 1 644 ms | 1 754 ms |
| Koncentrált vásárlás | 210 | **0%** | 0 | 417 ms | **859 ms** | 988 ms | 1 203 ms |
| Stressz – összes | 574 | 0% | 0 | 29,3 ms | 4 680 ms | 5 666 ms | 8 850 ms |
| Stressz – bolti vásárlás | – | 0% | 0 | 4 709 ms | 5 981 ms | 6 669 ms | 8 850 ms |

| Fázis | Gép CPU | PostgreSQL CPU (átl.) | DB-kapcsolatok (max) | Rollback |
|---|---|---|---|---|
| Valós | 64% | 51% | 49 | 0 |
| Koncentrált | 85% | 68% | 32 | 0 |
| Stressz | 98% | 139% | 83 | 0 |

Végellenőrzés: főkönyv hibátlan (129 547 tétel, összegzett egyenleg 0), **készlet-eltérés 0, negatív készlet 0**, nyugták (8 851) = sikeres vásárlások.

### Előző tiszta mérés (a statisztika-gyorsítótár javítása előtt, egyébként azonos kóddal)

Valós: p95 69,3 ms, p99 1 001 ms. Statisztika p95 543 ms. **Koncentrált vásárlás: p50 481 ms, p95 1 000,6 ms, p99 1 157 ms, max 1 267 ms**, 202 vásárlás/mp. Hiba 0%, a főkönyv és a készlet hibátlan.

### Mérés tesztcsomaggal párhuzamosan (zavart futás, csak tájékoztató)

Valós p95: 101 ms. Koncentrált p95: 1 741 ms. Hiba: 0%. A főkönyv és a készlet ekkor is hibátlan volt.

### Célértékek

| Cél | Eredmény |
|---|---|
| Normál terhelés: p95 < 300 ms | **TELJESÜL** – 43,9 ms (előző mérés: 69,3 ms) |
| Koncentrált vásárlás: p95 < 1 s | **NEM STABIL** – két tiszta mérés: 859 ms, illetve 1 000,6 ms |

A koncentrált mérések szórása a határ körül mozog. Okai:
- **A terhelés zárt hurkú.** A gép egyetlen boltban 202–210 vásárlás/mp-et bír; a 300 játékos ennél több kérést indítana, így a többlet sorban áll.
- **A CPU telítődik.** A gép 85%-on fut, és a terhelést generáló program is ezen a 2 magon osztozik.
- **A könyvelés sorosított.** A hash-lánc miatt egyszerre csak egy tétel könyvelődhet (lásd `ISMERT_HIBAK_3.1.md` 2. pont).

Reális szerveren (külön terhelőgép, több mag) jobb értéket várunk, de **ez nincs lemérve**.

### Összehasonlítás a 3.0-val

| | 3.0 (kis adatbázis, 12 977 tétel) | 3.1 végleges (118 000+ tétel) |
|---|---|---|
| Valós p95 | 253 ms | **44 ms** |
| Valós – bolti vásárlás p95 | 1 228 ms | **74 ms** |
| Stressz – bolti vásárlás p99 | 13 315 ms | 6 669 ms |
| Koncentrált vásárlás p95 | ilyen fázis nem volt | 859 – 1 001 ms |

## 4. Böngészős és API-integrációs ellenőrzés (ma, a futó szerveren)

- **`tests/e2e/economy_browser.py`:**
  - minden gazdasági oldal betölt, **0 JavaScript-hiba**;
  - a Főpult térképe valódi helyszínekkel jelenik meg, 0 demó-jelölővel;
  - a bolti vásárlás a modálból működik (nyugta érkezett), a hitelkalkulátor is.
- **`tests/e2e/economy_flow_dev.py`:**
  - a teljes gazdasági lánc lefut (cégalapítás → gyártás → fuvar → Mock Adapteres lerakodás → átvétel → vásárlás → bérfizetés);
  - a főkönyv-ellenőrzés hibátlan (118 337 tétel, ép hash-lánc), készlet-eltérés 0.

## 5. Valódi újraindítás (API + PostgreSQL)

Az API leállítva, a PostgreSQL újraindítva (`pg_ctl restart -m fast`), majd az API újra elindítva; utána az ütemező 30 mp-ig futott.

| | Előtte | Utána |
|---|---|---|
| CEG-000001 egyenlege | 2 834 220 | 2 834 220 |
| Összes készlet | 161 081 | 161 081 |
| Főkönyvi tételek | 118 338 | 118 338 |
| Ütemezett események | 18 | 18 |
| Nyugták | 79 145 | 79 145 |
| Duplikált ütemezett esemény | – | 0 |

## 6. Docker Compose

| Ellenőrzés | Eredmény |
|---|---|
| `docker compose … config -q` – fejlesztői rátét | **sikeres** |
| `docker compose … config -q` – éles rátét (`.env.prod.example` másolatával) | **sikeres** |
| Képletöltés, build és indítás (`scripts/docker-smoke.sh`) | **NEM FUTOTT LE – NEM ELLENŐRZÖTT** |

Az indítás azért nem futott le, mert ma is a 403-as proxyhiba jött: `docker pull postgres:16-alpine` → `registry-1.docker.io … Forbidden (agent proxy)`. Ez a fejlesztői környezet korlátja.

A helyi teszt pontos lépései: `docs/DOCKER_HELYI_TESZT.md`. **A 4.0 fejlesztése ennek az igazolására vár.**
