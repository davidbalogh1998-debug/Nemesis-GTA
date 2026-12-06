#!/usr/bin/env bash
# NEMESIS CORE 12.0 / 11.1 teljesítményvizsgálat (csak fejlesztői gépen!)
# • friss / közepes / nagy teszt-DB a 12.0-val; • 10.0 – 11.0 – 12.0 összevetés UGYANARRÓL a nagy DB-pillanatképről (template-másolat minden futás előtt),
#   ugyanazon a gépen, ugyanazzal a terhelési profillal (300 VU, LT_DURATION_S mp, rendőrség+munka+autó profil).
#   bash scripts/bench/perf-12.0.sh   (WT100=/tmp/wt100 WT110=/tmp/wt110 – a régi verziók lefordított worktree-i)
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; OUT="$ROOT/docs/meresek/perf-12.0"; mkdir -p "$OUT"
PG="postgresql://postgres@localhost:5432"; DUR=${LT_DURATION_S:-180}; VU=${LT_USERS:-300}
WT100=${WT100:-/tmp/wt100}; WT110=${WT110:-/tmp/wt110}
psqlc(){ psql -U postgres -h localhost -d postgres -v ON_ERROR_STOP=1 -qAtc "$1"; }
stop(){ pkill -f "node dist/main.js" 2>/dev/null; sleep 2; }
start(){ # $1 api dir, $2 db, $3 redis db
  stop; redis-cli -n "$3" flushdb >/dev/null
  (cd "$1" && DATABASE_URL="$PG/$2" REDIS_URL="redis://localhost:6379/$3" RATE_LIMIT=off API_WORKERS=1 SCHEDULER=off OWNER_EMAIL=owner@nemesis.local OWNER_PASSWORD=Tulajdonos2026 setsid nohup node dist/main.js > "$OUT/api-$4.log" 2>&1 &)
  for i in $(seq 1 120); do curl -sf localhost:3000/api/health >/dev/null && return 0; sleep 0.5; done; echo "API nem indult ($4)"; tail -5 "$OUT/api-$4.log"; return 1; }
load(){ # $1 db, $2 címke
  (cd "$ROOT/apps/api" && DATABASE_URL="$PG/$1" OWNER_LOGIN=owner OWNER_PASSWORD=Tulajdonos2026 API_URL=http://localhost:3000 LT_POLICE=1 LT_WF=1 LT_AUTO=1 node dist/loadtest/life.js "$VU" "$DUR" > "$OUT/terheles-$2.txt" 2>&1)
  echo "[$2] $(grep -E 'NEM PÉNZ|PÉNZÜGYI' "$OUT/terheles-$2.txt" | tr -s ' ' | tr '\n' ' ')"; }
devmint(){ # üres kincstár (friss DB) → megjelölt fejlesztői kibocsátás (dev_only_entries); éles DB-n a 11.1-es őr ezt tiltja
  local t; t=$(curl -s -X POST localhost:3000/api/auth/login -H 'content-type: application/json' -d '{"login":"owner","password":"Tulajdonos2026"}' | python3 -c "import sys,json;print(json.load(sys.stdin)['accessToken'])")
  curl -s -X POST localhost:3000/api/admin/economy/mint -H "authorization: Bearer $t" -H 'content-type: application/json' -d "{\"amount\":\"5000000000\",\"reason\":\"Terheléses teszt kezdőtőke – csak fejlesztői DB\",\"idempotencyKey\":\"perf120-$1\"}" | head -c 120; echo; }
size(){ psql -U postgres -h localhost -d "$1" -Atc "select pg_size_pretty(pg_database_size('$1'))||' · journal_entries='||(select count(*) from journal_entries)||' · users='||(select count(*) from users)||' · notifications='||(select count(*) from notifications)"; }
fresh_db(){ stop; psqlc "DROP DATABASE IF EXISTS $1"; psqlc "CREATE DATABASE $1"; (cd "$ROOT/apps/api" && DATABASE_URL="$PG/$1" node dist/db/migrate-cli.js >/dev/null && DATABASE_URL="$PG/$1" OWNER_EMAIL=owner@nemesis.local OWNER_PASSWORD=Tulajdonos2026 node dist/db/seed.js >/dev/null); }
clone(){ stop; psqlc "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('$1','$2') AND pid<>pg_backend_pid()" >/dev/null; psqlc "DROP DATABASE IF EXISTS $2"; psqlc "CREATE DATABASE $2 TEMPLATE $1"; }
{
echo "Gép: $(nproc) CPU, $(awk '/MemTotal/{printf "%.1f GB", $2/1048576}' /proc/meminfo) RAM · PostgreSQL $(psqlc 'SHOW server_version') · Node $(node -v) · terhelés: $VU VU, $DUR mp · $(date -Iseconds)"
if [ "${ONLY:-}" != nagy120 ]; then
# 1) FRISS
fresh_db nemesis_perf_fresh; echo "FRISS DB: $(size nemesis_perf_fresh)"
start "$ROOT/apps/api" nemesis_perf_fresh 7 v120-friss && devmint friss && load nemesis_perf_fresh v120-friss
# 2) KÖZEPES: a friss futás utáni állapot + főkönyvi növelés (~250 ezer tétel, valódi ledger_post-tal, egyensúlyban)
clone nemesis_perf_fresh nemesis_perf_medium
prev=-1; while true; do cnt=$(psql -U postgres -h localhost -d nemesis_perf_medium -Atc 'select count(*) from journal_entries'); [ "$cnt" -ge 250000 ] && break; [ "$cnt" -le "$prev" ] && { echo "a növelés elakadt ($cnt)"; break; }; prev=$cnt
  DATABASE_URL="$PG/nemesis_perf_medium" SEC=60 CONC=16 node "$ROOT/scripts/bench/ledger-bench.js" >/dev/null 2>&1 || break; done
psql -U postgres -h localhost -d nemesis_perf_medium -qc "VACUUM ANALYZE" ; echo "KÖZEPES DB: $(size nemesis_perf_medium)"
start "$ROOT/apps/api" nemesis_perf_medium 7 v120-kozepes && load nemesis_perf_medium v120-kozepes
# 3) NAGY: a fejlesztői DB pillanatképe (template), minden verzió ugyanerről indul
fi
if [ "${ONLY:-}" != nagy120 ]; then stop; clone nemesis_dev nemesis_perf_large_tpl; psql -U postgres -h localhost -d nemesis_perf_large_tpl -qc "VACUUM ANALYZE"; echo "NAGY DB (pillanatkép): $(size nemesis_perf_large_tpl)"; fi
VERS=("100:$WT100/apps/api" "110:$WT110/apps/api" "120:$ROOT/apps/api"); [ "${ONLY:-}" = nagy120 ] && VERS=("120:$ROOT/apps/api")
for v in "${VERS[@]}"; do n=${v%%:*}; d=${v#*:}
  clone nemesis_perf_large_tpl nemesis_perf_large
  start "$d" nemesis_perf_large 7 "v$n-nagy" || continue
  [ "$n" = 120 ] && psql -U postgres -h localhost -d nemesis_perf_large -qc "SELECT pg_stat_statements_reset()" >/dev/null
  load nemesis_perf_large "v$n-nagy${SUFFIX:-}"
  if [ "$n" = 120 ]; then psql -U postgres -h localhost -d nemesis_perf_large -c "SELECT calls, round(mean_exec_time::numeric,2) AS mean_ms, round(total_exec_time::numeric) AS total_ms, left(regexp_replace(query,'\s+',' ','g'),220) AS query FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname='nemesis_perf_large') ORDER BY total_exec_time DESC LIMIT 25" > "$OUT/pg_stat_statements-v120-nagy${SUFFIX:-}.txt"; fi
done
stop; echo "KÉSZ $(date -Iseconds)"
} 2>&1 | tee -a "$OUT/osszefoglalo.txt"
