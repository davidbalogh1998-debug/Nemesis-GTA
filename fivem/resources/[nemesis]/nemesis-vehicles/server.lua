-- NEMESIS – nemesis-vehicles (szerver). A döntést az API hozza; ez csak továbbít és a szerveroldali pozíciót csatolja.
local B = exports['nemesis-bridge']
--- RPC regisztrálása: a kliensből csak a felsorolt mezők jutnak tovább; a pozíciót a szerver olvassa ki
local function rpc(name, action, fields, noPos)
  B:RegisterRpc(name, function(src, d, reply)
    local data = {}
    for _, k in ipairs(fields) do if d[k] ~= nil and (type(d[k]) == 'string' or type(d[k]) == 'number' or type(d[k]) == 'boolean' or type(d[k]) == 'table') then data[k] = d[k] end end
    B:Action(src, action, data, reply, { nonce = type(d.nonce) == 'string' and d.nonce or nil, noPos = noPos })
  end)
end
rpc('vehicle.list', 'vehicle.list', {}, true)
rpc('vehicle.models', 'vehicle.models', {})
rpc('vehicle.buy', 'vehicle.buy', { 'modelCode', 'color' })
local Out = {}   -- [src] = { [netId] = vehicleId }
local BIKES = { faggio2 = true }

RegisterNetEvent('nemesis-vehicles:spawn', function(vehicleId)
  local src = source
  if type(vehicleId) ~= 'string' or #vehicleId > 40 then return end
  B:Action(src, 'vehicle.spawn', { vehicleId = vehicleId }, function(r)
    if r.status ~= 'OK' then return B:Notify(src, 'error', (r.error or ''):gsub('^[A-Z_]+: ', '')) end
    local v = r.result
    local veh = CreateVehicleServerSetter(GetHashKey(v.model), BIKES[v.model] and 'bike' or 'automobile', v.spawn.x, v.spawn.y, v.spawn.z, v.spawn.h)
    local t = 0; while not DoesEntityExist(veh) and t < 50 do Wait(50); t = t + 1 end
    if not DoesEntityExist(veh) then return B:Notify(src, 'error', 'A jármű nem jött létre (modell: ' .. v.model .. ').') end
    SetVehicleNumberPlateText(veh, v.gtaPlate)
    local net = NetworkGetNetworkIdFromEntity(veh)
    B:RegisterVehicle(net, v.vehicleId, src)
    Out[src] = Out[src] or {}; Out[src][net] = v.vehicleId
    SetPedIntoVehicle(GetPlayerPed(src), veh, -1)
    TriggerClientEvent('nemesis-vehicles:out', src, net, v)
    B:Notify(src, 'success', ('Kiadva: %s (%s) · üzemanyag %d%%'):format(v.model, v.plate, math.floor(v.fuelPct)))
  end)
end)

RegisterNetEvent('nemesis-vehicles:store', function()
  local src = source
  local ped = GetPlayerPed(src)
  local veh = GetVehiclePedIsIn(ped, true)
  if veh == 0 then return B:Notify(src, 'error', 'Nem ülsz (és nem ültél) a saját járművedben.') end
  local net = NetworkGetNetworkIdFromEntity(veh)
  local id = B:VehicleId(net)
  if not id then return B:Notify(src, 'error', 'Ez nem a te NEMESIS-járműved.') end
  local c = GetEntityCoords(veh)
  B:Action(src, 'vehicle.store', { vehicleId = id, vpos = { x = c.x, y = c.y, z = c.z } }, function(r)
    if r.status ~= 'OK' then return B:Notify(src, 'error', (r.error or ''):gsub('^[A-Z_]+: ', '')) end
    B:UnregisterVehicle(net); if Out[src] then Out[src][net] = nil end
    DeleteEntity(veh)
    B:Notify(src, 'success', 'A jármű leadva a garázsban.')
  end)
end)
AddEventHandler('nemesis:playerLeft', function(src) Out[src] = nil end)
