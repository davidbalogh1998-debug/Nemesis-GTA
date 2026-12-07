#!/usr/bin/env bash
# NEMESIS CORE 12.1 – teljesítménymérés 50 / 100 / 200 / 300 / 500 egyidejű felhasználóval, friss és nagy adatbázison (CSAK fejlesztői gépen!)
# Mért: API-válaszidő (pénzügyi / nem pénzügyi / végpontonként), DB-terhelés (pg_stat_database különbség, aktív kapcsolatok), CPU, RAM (PSS),
#       WebSocket-kapcsolatok, főkönyvi várakozás (LEDGER_METRICS=1: lánczár, sorzár, munka, tartás), háttérfolyamatok (ütemező BE: scheduled_events),
#       hibaarány, elveszett / duplikált tranzakció, főkönyv-ellenőrzés.
#   bash scripts/bench/perf-12.1.sh      (VUS="50 100 200 300 500" DBS="friss nagy" LT_DURATION_S=120)
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; OUT="$ROOT/docs/meresek/perf-12.1"; mkdir -p "$OUT"
PG="postgresql://postgres@localhost:5432"; DUR=${LT_DURATION_S:-120}; VUS=${VUS:-"50 100 200 300 500"}; DBS=${DBS:-"friss nagy"}
psqlc(){ psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -qAtc "$1"; }
stop(){ pkill -f "dist/main.js" 2>/dev/null; sleep 2; }
start(){ # $1 db  $2 címke
  stop; redis-cli -n 7 flushdb >/dev/null
  (cd "$ROOT/apps/api" && DATABASE_URL="$PG/$1" REDIS_URL="redis://localhost:6379/7" RATE_LIMIT=off API_WORKERS=1 SCHEDULER=on LEDGER_METRICS=1 OWNER_EMAIL=owner@nemesis.local OWNER_PASSWORD=Tulajdonos2026 setsid nohup node dist/main.js > "$OUT/api-$2.log" 2>&1 &)
  for i in $(seq 1 120); do curl -sf localhost:3000/api/health >/dev/null && return 0; sleep 0.5; done; echo "API nem indult ($2)"; tail -5 "$OUT/api-$2.log"; return 1; }
tok(){ curl -s -X POST localhost:3000/api/auth/login -H 'content-type: application/json' -d '{"login":"owner","password":"Tulajdonos2026"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['accessToken'])"; }
dbstat(){ psql -U postgres -h localhost -d "$1" -Atc "SELECT xact_commit||' '||xact_rollback||' '||blks_read||' '||blks_hit||' '||deadlocks||' '||temp_bytes||' '||tup_inserted||' '||tup_updated FROM pg_stat_database WHERE datname='$1'"; }
devmint(){ curl -s -X POST localhost:3000/api/admin/economy/mint -H "authorization: Bearer $(tok)" -H 'content-type: application/json' -d "{\"amount\":\"5000000000\",\"reason\":\"Terheléses teszt kezdőtőke – csak fejlesztői DB\",\"idempotencyKey\":\"perf121-$1\"}" >/dev/null; }
size(){ psql -U postgres -h localhost -d "$1" -Atc "select pg_size_pretty(pg_database_size('$1'))||' · journal_entries='||(select count(*) from journal_entries)||' · users='||(select count(*) from users)"; }
prep(){ # $1 friss|nagy → a futás DB-je
  stop
  psqlc "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname LIKE 'nemesis_perf121%' AND pid<>pg_backend_pid()" >/dev/null
  psqlc "DROP DATABASE IF EXISTS nemesis_perf121_run"
  if [ "$1" = friss ]; then psqlc "CREATE DATABASE nemesis_perf121_run"; (cd "$ROOT/apps/api" && DATABASE_URL="$PG/nemesis_perf121_run" node dist/db/migrate-cli.js >/dev/null && DATABASE_URL="$PG/nemesis_perf121_run" OWNER_EMAIL=owner@nemesis.local OWNER_PASSWORD=Tulajdonos2026 node dist/db/seed.js >/dev/null)
  else psqlc "CREATE DATABASE nemesis_perf121_run TEMPLATE nemesis_perf121_tpl"; fi; }
{
echo "Gép: $(nproc) CPU, $(awk '/MemTotal/{printf "%.1f GB", $2/1048576}' /proc/meminfo) RAM · PostgreSQL $(psqlc 'SHOW server_version') · Node $(node -v) · $(date -Iseconds)"
echo "Profil: $DUR mp / futás, vegyes forgalom (közösség, gazdaság, állam, LIFE, alvilág, rendőrség, munka, autó) + WebSocket; ütemező BE; LEDGER_METRICS=1; API_WORKERS=1"
if [[ " $DBS " == *" nagy "* ]]; then stop; psqlc "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('nemesis_dev','nemesis_perf121_tpl') AND pid<>pg_backend_pid()" >/dev/null
  psqlc "DROP DATABASE IF EXISTS nemesis_perf121_tpl"; psqlc "CREATE DATABASE nemesis_perf121_tpl TEMPLATE nemesis_dev"; psql -U postgres -h localhost -d nemesis_perf121_tpl -qc "VACUUM ANALYZE"
  echo "NAGY DB (pillanatkép): $(size nemesis_perf121_tpl)"; fi
for db in $DBS; do for vu in $VUS; do L="$db-${vu}vu"
  prep "$db"; start nemesis_perf121_run "$L" || continue
  [ "$db" = friss ] && devmint "$L"
  [ "$vu" = "$(echo $VUS | cut -d' ' -f1)" ] && echo "DB ($db) futás előtt: $(size nemesis_perf121_run)"
  T=$(tok); curl -s "localhost:3000/api/admin/economy/ledger-metrics?reset=1" -H "authorization: Bearer $T" >/dev/null
  S0=$(dbstat nemesis_perf121_run); T0=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  ( while sleep 2; do psql -U postgres -h localhost -d postgres -Atc "SELECT count(*) FILTER (WHERE state='active'), count(*) FROM pg_stat_activity WHERE datname='nemesis_perf121_run'"; done ) > "$OUT/pgact-$L.txt" 2>/dev/null & SAMP=$!
  (cd "$ROOT/apps/api" && DATABASE_URL="$PG/nemesis_perf121_run" OWNER_LOGIN=owner OWNER_PASSWORD=Tulajdonos2026 API_URL=http://localhost:3000 LT_POLICE=1 LT_WF=1 LT_AUTO=1 node dist/loadtest/life.js "$vu" "$DUR" > "$OUT/terheles-$L.txt" 2>&1)
  kill $SAMP 2>/dev/null
  S1=$(dbstat nemesis_perf121_run)
  curl -s "localhost:3000/api/admin/economy/ledger-metrics" -H "authorization: Bearer $(tok)" > "$OUT/fokonyv-$L.json"
  psql -U postgres -h localhost -d nemesis_perf121_run -Atc "SELECT json_build_object('done',count(*) FILTER (WHERE status='DONE' AND done_at>='$T0'),'failed',count(*) FILTER (WHERE status='FAILED' AND updated_at>='$T0'),
     'pending_due',count(*) FILTER (WHERE status='PENDING' AND run_at<=now()),'lag_avg_ms',round(avg(extract(epoch FROM done_at-run_at)*1000) FILTER (WHERE status='DONE' AND done_at>='$T0')),
     'lag_max_ms',round(max(extract(epoch FROM done_at-run_at)*1000) FILTER (WHERE status='DONE' AND done_at>='$T0'))) FROM scheduled_events" > "$OUT/hatter-$L.json" 2>/dev/null \
   || psql -U postgres -h localhost -d nemesis_perf121_run -Atc "SELECT json_build_object('done',count(*) FILTER (WHERE status='DONE' AND done_at>='$T0'),'pending_due',count(*) FILTER (WHERE status='PENDING' AND run_at<=now()),'lag_avg_ms',round(avg(extract(epoch FROM done_at-run_at)*1000) FILTER (WHERE status='DONE' AND done_at>='$T0'))) FROM scheduled_events" > "$OUT/hatter-$L.json"
  echo "$S0" > "$OUT/pgstat-$L.txt"; echo "$S1" >> "$OUT/pgstat-$L.txt"
  echo "[$L] $(grep -E 'Kérések|NEM PÉNZ|PÉNZÜGYI|WebSocket:' "$OUT/terheles-$L.txt" | tr -s ' ' | tr '\n' ' ' | cut -c1-420)"
done; done
stop; psqlc "DROP DATABASE IF EXISTS nemesis_perf121_run"; echo "KÉSZ $(date -Iseconds)"
} 2>&1 | tee -a "$OUT/osszefoglalo.txt"
