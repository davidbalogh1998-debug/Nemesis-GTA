-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- Csak akkor indul, ha a szerver konfigurációjában: setr nemesis_env "development" ÉS set nemesis_dev_showroom "true".
local function allowed() return GetConvar('nemesis_env', 'production') == 'development' and GetConvar('nemesis_dev_showroom', 'false') == 'true' end
AddEventHandler('onResourceStart', function(res)
  if res == GetCurrentResourceName() and not allowed() then
    print('[nemesis-dev-showroom] LETILTVA: nem fejlesztői környezet (nemesis_env / nemesis_dev_showroom). A resource leáll.')
    StopResource(GetCurrentResourceName())
  end
end)
-- ruhadarab-azonosító felvétele a config.lua-hoz (csak fejlesztői környezet)
RegisterNetEvent('nemesis-dev-showroom:capture', function(item, data)
  if not allowed() then return end
  print(('[nemesis-dev-showroom] OUTFIT %s = %s'):format(tostring(item), json.encode(data)))
end)
