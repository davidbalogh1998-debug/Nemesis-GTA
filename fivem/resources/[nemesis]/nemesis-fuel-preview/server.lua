-- NEMESIS – nemesis-fuel-preview (szerver). A döntést az API hozza; ez csak továbbít és a szerveroldali pozíciót csatolja.
local B = exports['nemesis-bridge']
--- RPC regisztrálása: a kliensből csak a felsorolt mezők jutnak tovább; a pozíciót a szerver olvassa ki
local function rpc(name, action, fields, noPos)
  B:RegisterRpc(name, function(src, d, reply)
    local data = {}
    for _, k in ipairs(fields) do if d[k] ~= nil and (type(d[k]) == 'string' or type(d[k]) == 'number' or type(d[k]) == 'boolean' or type(d[k]) == 'table') then data[k] = d[k] end end
    B:Action(src, action, data, reply, { nonce = type(d.nonce) == 'string' and d.nonce or nil, noPos = noPos })
  end)
end
RegisterNetEvent('nemesis-fuel:buy', function(liters, payFrom, nonce)
  local src = source
  local ped = GetPlayerPed(src)
  local veh = GetVehiclePedIsIn(ped, true)
  if veh == 0 then return B:Notify(src, 'error', 'Nincs járműved a közelben.') end
  local id = B:VehicleId(NetworkGetNetworkIdFromEntity(veh))
  if not id then return B:Notify(src, 'error', 'Csak saját NEMESIS-járművet tankolhatsz (a munkajárművet a cég tankolja).') end
  local c = GetEntityCoords(veh)   -- a jármű pozícióját is a szerver olvassa ki
  B:Action(src, 'fuel.buy', { vehicleId = id, liters = tonumber(liters), payFrom = payFrom == 'CASH' and 'CASH' or 'CHECKING', vpos = { x = c.x, y = c.y, z = c.z } }, function(r)
    if r.status ~= 'OK' then return B:Notify(src, 'error', (r.error or ''):gsub('^[A-Z_]+: ', '')) end
    TriggerClientEvent('nemesis:fuel', src, r.result.fuelPct)
    B:Notify(src, 'success', ('Tankolás: %.1f l · %s NFt · szint %d%%'):format(r.result.liters, r.result.paid, math.floor(r.result.fuelPct)))
  end, { nonce = type(nonce) == 'string' and nonce or nil })
end)
