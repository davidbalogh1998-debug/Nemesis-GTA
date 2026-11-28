#!/bin/sh
# Az API-folyamat leállítása és újraindítása (dev) – a 15. elfogadási lépéshez
pkill -f "node dist/main.js"; sleep 2
cd "$(dirname "$0")/../../apps/api" && (DATABASE_URL=${DATABASE_URL:-postgresql://postgres@localhost:5432/nemesis_dev} REDIS_URL=${REDIS_URL:-redis://localhost:6379/2} RATE_LIMIT=off API_WORKERS=1 SCHEDULER=off AV_MODE=${AV_MODE:-clamav} CLAMAV_HOST=127.0.0.1 CLAMAV_PORT=3310 setsid nohup node dist/main.js > /tmp/api.log 2>&1 &)
for i in $(seq 1 60); do curl -sf localhost:3000/api/health >/dev/null && echo "API újraindítva" && exit 0; sleep 0.5; done; echo "API nem indult"; exit 1
