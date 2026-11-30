fx_version 'cerulean'
game 'gta5'
lua54 'yes'
name 'nemesis-hud'
description 'NEMESIS RP – prémium magyar NUI: betöltőképernyő, HUD, sebességmérő, értesítések, karakterválasztó, menük, telefon, tárgylista'
version '9.5.0-dev'
dependency 'nemesis-bridge'

ui_page 'html/index.html'
loadscreen 'html/loading.html'
loadscreen_manual_shutdown 'yes'
files { 'html/index.html', 'html/style.css', 'html/app.js', 'html/loading.html' }
client_scripts { 'client/main.lua' }
