fx_version 'cerulean'
game 'gta5'
lua54 'yes'
name 'nemesis-ui'
description 'NEMESIS RP – Player Experience 1.0 (CORE 13.0): betöltőképernyő, karakterválasztó, HUD 2.0, Phone 2.0, tárgylista és interakció 2.0, szakmai felületek'
version '13.0.0-dev'
author 'NEMESIS dev'
dependency 'nemesis-bridge'
-- a 9.5-ös nemesis-hud helyére lép: ugyanazokat az exportokat adja (Notify, Menu, Dialog, Puzzle, ShowChars…), a két erőforrás NEM futhat együtt
provide 'nemesis-hud'

ui_page 'html/index.html'
loadscreen 'html/loading.html'
loadscreen_manual_shutdown 'yes'

files {
  'html/index.html', 'html/loading.html',
  'html/css/ui.css', 'html/css/*.woff2', 'html/css/INTER-OFL-LICENSE.txt',
  'html/img/logo.png', 'html/img/herobg.jpg',
  'html/js/core.js', 'html/js/hud.js', 'html/js/phone.js', 'html/js/inv.js', 'html/js/interact.js', 'html/js/panels.js', 'html/js/chars.js', 'html/js/main.js',
}
shared_scripts { 'config.lua' }
client_scripts { 'client/main.lua' }
server_scripts { 'server/main.lua' }
