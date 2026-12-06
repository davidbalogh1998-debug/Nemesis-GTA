-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- /showroom: szolgálati járművek sorba állítása magyar névvel; /showroom_wear <item>: ruhadarab próbája; /nemesis_outfit_capture <item>
-- A lista a szerver 'hu.showroom' műveletéből jön (csak FIVEM_DEV_SHOWROOM=on és teszt-fiók). Ez NEM bizonyítja a megjelenést – kézi ellenőrzés kell.
if GetConvar('nemesis_env', 'production') ~= 'development' then return end
local spawned = {}
local function clear() for _, v in ipairs(spawned) do if DoesEntityExist(v) then DeleteEntity(v) end end spawned = {} end
RegisterCommand('showroom', function()
  exports['nemesis-bridge']:Rpc('hu.showroom', {}, function(r)
    if not r or r.status ~= 'OK' then return exports['nemesis-hud']:Notify('error', (r and r.error) or 'Nem elérhető') end
    clear()
    local base = NemesisShowroom.pos
    SetEntityCoords(PlayerPedId(), base.x - 6.0, base.y, base.z)
    for i, v in ipairs(r.result.vehicles) do
      local model = v.platform_map and v.platform_map.fivem
      if model then
        local hash = GetHashKey(model)
        if IsModelInCdimage(hash) then
          RequestModel(hash); local t = GetGameTimer() + 5000
          while not HasModelLoaded(hash) and GetGameTimer() < t do Wait(50) end
          local veh = CreateVehicle(hash, base.x + (i - 1) * NemesisShowroom.spacing, base.y, base.z, NemesisShowroom.heading, false, false)
          SetVehicleNumberPlateText(veh, (v.unit_prefix or 'DEV'):sub(1, 8))
          SetModelAsNoLongerNeeded(hash); spawned[#spawned + 1] = veh
          print(('[showroom] %02d %s – %s (%s)'):format(i, v.code, v.hu_name, model))
        else print(('[showroom] HIÁNYZÓ MODELL: %s (%s)'):format(model, v.code)) end
      else print(('[showroom] NINCS FIVEM-MODELL: %s – %s'):format(v.code, v.hu_name)) end
    end
    exports['nemesis-hud']:Notify('info', ('%d szolgálati jármű a bemutatóhelyen. Egyenként ellenőrizd és jegyezd fel!'):format(#spawned))
  end)
end, false)
RegisterCommand('showroom_clear', clear, false)
RegisterCommand('showroom_wear', function(_, args)
  local item = (args[1] or ''):upper()
  TriggerEvent(item:find('^MUNKARUHA') and 'nemesis-workwear:wear' or 'nemesis-uniforms:wear', item)
end, false)
RegisterCommand('nemesis_outfit_capture', function(_, args)
  local ped = PlayerPedId(); local data = {}
  for comp = 0, 11 do data[tostring(comp)] = { GetPedDrawableVariation(ped, comp), GetPedTextureVariation(ped, comp) } end
  TriggerServerEvent('nemesis-dev-showroom:capture', (args[1] or 'ISMERETLEN'):upper(), data)
  exports['nemesis-hud']:Notify('success', 'Ruhadarab-azonosítók elküldve a szerverkonzolra.')
end, false)
AddEventHandler('onResourceStop', function(res) if res == GetCurrentResourceName() then clear() end end)
