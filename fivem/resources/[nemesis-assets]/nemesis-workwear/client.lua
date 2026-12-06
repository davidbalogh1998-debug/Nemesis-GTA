-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- A felöltés joga a SZERVEREN dől el ('hu.wear' művelet: intézményi tagság + rangszint / munkaszerződés / fogvatartás).
local function apply(ped, set)
  for comp, dt in pairs(set) do SetPedComponentVariation(ped, tonumber(comp), dt[1], dt[2] or 0, 0) end
end
RegisterNetEvent('nemesis-workwear:wear', function(item)
  local def = NemesisWear[item]
  if not def then return exports['nemesis-hud']:Notify('error', 'Ismeretlen ruhadarab.') end
  exports['nemesis-bridge']:Rpc('hu.wear', { item = item }, function(r)
    if not r or r.status ~= 'OK' then return exports['nemesis-hud']:Notify('error', (r and r.error or 'Nincs jogosultság'):gsub('^[A-Z_]+: ', '')) end
    local ped = PlayerPedId()
    local set = (GetEntityModel(ped) == GetHashKey('mp_f_freemode_01')) and def.female or def.male
    if not def.verified or not set then
      return exports['nemesis-hud']:Notify('info', ('%s: jogosult vagy, de a játékbeli ruhadarab-azonosító még nincs ellenőrizve (fejlesztői feladat).'):format(def.label))
    end
    apply(ped, set)
    exports['nemesis-hud']:Notify('success', def.label .. ' felvéve.')
  end)
end)
