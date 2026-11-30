#!/usr/bin/env bash
# NEMESIS RP – FiveM fejlesztői tesztszerver indítása (Linux)
# Előfeltétel: FXServer kicsomagolva ide: ./server/ (run.sh), a server.cfg, license.cfg, nemesis.cfg kitöltve.
set -euo pipefail
cd "$(dirname "$0")"
[ -x server/run.sh ] || { echo "[NEMESIS] Hiányzik a server/run.sh. Letöltés: https://runtime.fivem.net/artifacts/fivem/build_proot_linux/master/ (fx.tar.xz → server/)"; exit 1; }
for f in server.cfg license.cfg nemesis.cfg; do [ -f "$f" ] || { echo "[NEMESIS] Hiányzik: $f (lásd a *.example fájlokat)"; exit 1; }; done
chmod 600 license.cfg nemesis.cfg || true
mkdir -p logs
echo "[NEMESIS] Indítás… napló: logs/fxserver.log"
exec ./server/run.sh +exec server.cfg 2>&1 | tee -a logs/fxserver.log
