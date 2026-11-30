fx_version 'cerulean'
game 'gta5'
lua54 'yes'
name 'nemesis-bridge'
description 'NEMESIS RP – FiveM fejlesztői adapter: aláírt kapcsolat a NEMESIS Core Engine API-val (CORE 9.5 PREVIEW)'
version '9.5.0-dev'
author 'NEMESIS'

-- A titok (nemesis_bridge_secret) KIZÁRÓLAG szerveroldali convar (set, nem setr): a kliens soha nem kapja meg.
server_scripts { 'server/sha256.lua', 'server/main.lua' }
client_scripts { 'client/main.lua' }
