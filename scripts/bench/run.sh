#!/usr/bin/env bash
# NEMESIS – egységes teljesítménymérő parancs (CORE 9.1). Ugyanazt méri minden gépen, és a gép adataival együtt menti.
#   bash scripts/bench/run.sh [quick|full] [címke]
#   quick: főkönyvi mikrobenchmark (1/4/16/50 párhuzamos kliens, 10 mp, 0% és 20% ismételt kérés)
#   full : + a 10 perces vegyes terhelési teszt (300 virtuális felhasználó) a futó API ellen (scripts/bench/../../apps/api/dist/loadtest)
# Csak fejlesztői/teszt adatbázison! DATABASE_URL alapértelmezés: nemesis_dev.
set -euo pipefail
MODE="${1:-quick}"; LABEL="${2:-$(hostname)-$(date +%Y%m%d-%H%M)}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; OUT="$ROOT/docs/meresek/bench-$LABEL.txt"
export DATABASE_URL="${DATABASE_URL:-postgresql://postgres@localhost:5432/nemesis_dev}"
case "$DATABASE_URL" in *nemesis_prod*|*production*) echo "Éles adatbázison nem futtatható."; exit 1;; esac
mkdir -p "$ROOT/docs/meresek"
{
  echo "NEMESIS egységes mérés – $LABEL – $(date -Iseconds)"
  echo "Gép: $(nproc) CPU, $(awk '/MemTotal/{printf "%.1f GB", $2/1048576}' /proc/meminfo) RAM, $(uname -sr)"
  echo "PostgreSQL: $(psql "$DATABASE_URL" -Atc 'SHOW server_version') · journal_entries: $(psql "$DATABASE_URL" -Atc 'SELECT count(*) FROM journal_entries') sor"
  echo "Node: $(node -v) · mód: $MODE"
  echo; echo "== Főkönyv (ledger_post), új kérések =="; SEC=${SEC:-10} CONC=${CONC:-1,4,16,50} node "$ROOT/scripts/bench/ledger-bench.js"
  echo; echo "== Főkönyv, 20% ismételt (azonos kulcsú) kérés =="; SEC=${SEC:-10} CONC=${CONC:-1,4,16,50} REPLAY_PCT=20 node "$ROOT/scripts/bench/ledger-bench.js"
  if [ "$MODE" = full ]; then
    echo; echo "== Vegyes terhelés (10 perc, 300 VU) =="
    # a futó API ellen (API_URL), tulajdonosi fiókkal (OWNER_LOGIN / OWNER_PASSWORD)
    (cd "$ROOT/apps/api" && API_URL=${API_URL:-http://localhost:3000} LT_POLICE=1 LT_WF=1 LT_AUTO=${LT_AUTO:-1} node dist/loadtest/life.js ${LT_USERS:-300} ${LT_DURATION_S:-600}) || echo "(a terhelési teszt hibával zárult – lásd fent)"
  fi
} 2>&1 | tee "$OUT"
echo "Mentve: $OUT"
