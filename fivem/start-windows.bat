@echo off
REM NEMESIS RP – FiveM fejlesztoi tesztszerver inditasa (Windows)
REM Elofeltetel: az FXServer letoltve ide: .\server\  (FXServer.exe), a server.cfg, license.cfg, nemesis.cfg kitoltve.
setlocal
cd /d "%~dp0"
if not exist "server\FXServer.exe" (
  echo [NEMESIS] Hianyzik a server\FXServer.exe. Toltsd le: https://runtime.fivem.net/artifacts/fivem/build_server_windows/master/
  echo           es csomagold ki a "server" mappaba. Reszletek: docs\FIVEM_TELEPITES_HU.md
  pause & exit /b 1
)
if not exist "server.cfg" ( echo [NEMESIS] Hianyzik a server.cfg ^(masold: server.cfg.example^) & pause & exit /b 1 )
if not exist "license.cfg" ( echo [NEMESIS] Hianyzik a license.cfg ^(a SAJAT kulcsoddal^) & pause & exit /b 1 )
if not exist "nemesis.cfg" ( echo [NEMESIS] Hianyzik a nemesis.cfg ^(bridge-kulcs es titok^) & pause & exit /b 1 )
echo [NEMESIS] Inditas... (a fejlesztoi naplo a konzolon jelenik meg; nemesis_debug 1)
server\FXServer.exe +exec server.cfg
pause
