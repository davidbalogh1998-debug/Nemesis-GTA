# Docker-indítás helyi igazolása (a 4.0 előfeltétele)

A fejlesztői környezetből a Docker-képek nem tölthetők le, ezért a Dockeres indítást **a saját gépeden** kell igazolni. Kb. 10–15 perc, az első build letöltéssel együtt.

## Előfeltételek

| | Windows | Linux / macOS |
|---|---|---|
| Docker | Docker Desktop (WSL2 háttérrel), legalább 4.30 | Docker Engine 24+ és Compose v2 |
| Shell | **Git Bash** vagy WSL-terminál (a PowerShell nem jó a `.sh` szkriptekhez) | bármilyen |
| Szabad portok (csak 127.0.0.1-en) | 8080 (web), 3000 (API), 5432 (PostgreSQL), 6379 (Redis) – ha helyben már fut PostgreSQL vagy Redis, állítsd le, vagy írd át a portot a `docker-compose.dev.yml`-ben | ugyanez |
| Szabad tárhely | ~3 GB | ~3 GB |

Ellenőrzés:

```bash
docker version
docker compose version
```

## Lépések

```bash
# 1. kicsomagolás (Git Bash-ben például)
cd ~/Desktop
unzip NEMESIS-CoreEngine-3.1.zip
cd nemesis

# 2. futtathatóvá tétel (Windows-on Git Bash alatt is kell)
chmod +x nemesis.sh scripts/*.sh

# 3. a füstteszt: konfiguráció → build → indítás → egészség → web → főkönyv-ellenőrzés → mentés
./scripts/docker-smoke.sh 2>&1 | tee docker-smoke.log
```

## A sikeres futás jelei

A szkript végén ez a sor jelenik meg:

```
KÉSZ – a Dockeres indítás sikeres. Nyisd meg: http://localhost:8080
```

Közben a következők is látszanak:
- `"status":"ok"` és `"version":"3.1.0"` a health-válaszban;
- a migrációk listája `0008_ledger_post_fn.sql`-ig;
- egy `DB-kapcsolatkeret: … worker × … kapcsolat (PostgreSQL max_connections: 100 …)` sor;
- `index.html: HTTP 200`;
- a főkönyv-ellenőrzés `ok: true` eredménnyel;
- a mentés fájlneve.

Böngészőben: http://localhost:8080 → belépés `owner` / `Tulajdonos2026` (fejlesztői jelszó, élesben le van tiltva).

## Amit vissza kell küldeni

A `docker-smoke.log` fájlt, vagy a kimenet utolsó ~60 sorát. Hiba esetén ezt is:

```bash
./nemesis.sh dev logs api | tail -100
./nemesis.sh dev ps
```

## Gyakori hibák

| Hiba | Teendő |
|---|---|
| `bind: address already in use` (8080 / 3000 / 5432 / 6379) | Egy másik program foglalja a portot (gyakran egy helyi PostgreSQL) – állítsd le, vagy írd át a portot a `docker-compose.dev.yml`-ben. |
| `permission denied` a `.sh`-ra | `chmod +x nemesis.sh scripts/*.sh` |
| `\r: command not found` | A szkript Windows-sorvéget kapott: `git config --global core.autocrlf input`, majd csomagold ki újra; vagy `sed -i 's/\r$//' nemesis.sh scripts/*.sh`. |
| `npm ci` hiba a buildben | Ellenőrizd az internetkapcsolatot (a build az npm-registryből tölt); próbáld újra: `./nemesis.sh dev build`. |
| Az API nem lesz egészséges | `./nemesis.sh dev logs api` – küldd el a kimenetet. |

## Leállítás és takarítás

```bash
./nemesis.sh dev down          # leállítás (az adatok megmaradnak a Docker-kötetben)
docker compose --env-file .env.dev -f docker-compose.yml -f docker-compose.dev.yml down -v   # minden fejlesztői adat törlése
```
