#!/usr/bin/env bash
# Dockeres füstteszt a saját gépen: felépíti és elindítja a fejlesztői környezetet, majd ellenőrzi,
# hogy az API, az adatbázis, a Redis, a webes felület és a főkönyv rendben van-e.
# Használat: ./scripts/docker-smoke.sh
set -euo pipefail
cd "$(dirname "$0")/.."
echo "== 0/5 Előfeltételek"; docker version --format "Docker {{.Server.Version}}" ; docker compose version
echo "== 1/5 Compose konfiguráció ellenőrzése"; docker compose --env-file .env.dev -f docker-compose.yml -f docker-compose.dev.yml config -q && echo OK
echo "== 2/5 Építés és indítás"; ./nemesis.sh dev up
echo "== 3/5 Egészség-ellenőrzés"; for i in $(seq 1 30); do if curl -fsS http://localhost:8080/api/health; then echo; break; fi; sleep 2; done
curl -fsS http://localhost:8080/api/health | grep -q '"status":"ok"' || { echo "HIBA: az API nem egészséges"; ./nemesis.sh dev logs api | tail -50; exit 1; }
curl -fsS http://localhost:8080/api/health | grep -q '"version":"3.1.0"' || { echo "HIBA: nem a 3.1.0 verzió fut"; exit 1; }
echo "-- migrációk:"; ./nemesis.sh dev psql -c "SELECT name FROM schema_migrations ORDER BY name" | tail -12
echo "-- DB-kapcsolatkeret és ütemező (API-napló):"; ./nemesis.sh dev logs api 2>/dev/null | grep -a -m3 "kapcsolatkeret\|Core Engine fut" || true
echo "== 4/5 Webes felület"; curl -fsS -o /dev/null -w "index.html: HTTP %{http_code}, %{size_download} bájt\n" http://localhost:8080/
echo "== 5/5 Főkönyv-ellenőrzés és mentés"; ./nemesis.sh dev verify; ./nemesis.sh dev backup
echo "KÉSZ – a Dockeres indítás sikeres. Nyisd meg: http://localhost:8080"
