-- NEMESIS – nemesis-phone (kliens). Csak kérést küld és megjelenít; pénzt, tárgyat, jutalmat nem közöl.
local H = exports['nemesis-hud']
local function nonce() return ('%d%d'):format(GetGameTimer(), math.random(100000, 999999)) end
local function err(r) return (r and r.error or 'Hiba'):gsub('^[A-Z_]+: ', '') end
RegisterCommand('telefon', function() ExecuteCommand('nemesis_telefon') end, false)
