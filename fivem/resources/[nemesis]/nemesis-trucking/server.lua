-- NEMESIS – nemesis-trucking (szerver). A döntést az API hozza; ez csak továbbít és a szerveroldali pozíciót csatolja.
local B = exports['nemesis-bridge']
local JOB = 'TRUCK'
local Work = {}   -- [src] = netId (munkajármű: nem kerül tulajdonba, a műszak végén / kilépéskor törlődik)

local function delWork(src)
  local net = Work[src]; Work[src] = nil
  if net then local e = NetworkGetEntityFromNetworkId(net); if e ~= 0 and DoesEntityExist(e) then DeleteEntity(e) end end
end
local function workModel(src)
  local ped = GetPlayerPed(src); local v = GetVehiclePedIsIn(ped, false)
  if v == 0 or not Work[src] or NetworkGetNetworkIdFromEntity(v) ~= Work[src] then return nil end
  return v
end

RegisterNetEvent('nemesis-trucking:duty', function(on)
  local src = source
  B:Action(src, on and 'duty.start' or 'duty.end', { job = JOB }, function(r)
    if r.status ~= 'OK' then return B:Notify(src, 'error', (r.error or ''):gsub('^[A-Z_]+: ', '')) end
    if not on then delWork(src); TriggerClientEvent('nemesis-job:clear', src, JOB); return B:Notify(src, 'info', 'Műszak lezárva.') end
    local wv = r.result.workVehicle
    delWork(src)
    local veh = CreateVehicleServerSetter(GetHashKey(wv.model), 'automobile', wv.spawn.x, wv.spawn.y, wv.spawn.z, wv.spawn.h)
    local t = 0; while not DoesEntityExist(veh) and t < 50 do Wait(50); t = t + 1 end
    if DoesEntityExist(veh) then
      SetVehicleNumberPlateText(veh, wv.plate)
      SetVehicleColours(veh, wv.colors[1], wv.colors[2])
      Work[src] = NetworkGetNetworkIdFromEntity(veh)
      SetPedIntoVehicle(GetPlayerPed(src), veh, -1)
    end
    B:Notify(src, 'success', ('Műszak elkezdve (kamionfuvar). A munkajármű: %s. Fuvarok: telefon → Munka.'):format(wv.label))
  end)
end)

-- a fuvar felvétele (telefonból is): az útvonalat a szerver adja, a kliens csak megjeleníti
local function claim(src, d, reply)
  if d.job ~= 'TAXI' and d.job ~= 'TRUCK' then return reply({ status = 'REJECTED', error = 'BAD_JOB' }) end
  B:Action(src, 'job.claim', { job = d.job, task = tostring(d.task or '') }, function(r)
    if r.status == 'OK' then TriggerClientEvent('nemesis-job:route', src, d.job, r.result) end
    reply(r)
  end)
end
B:RegisterRpc('job.claim', claim)
B:RegisterRpc('job.board', function(src, d, reply)
  if d.job ~= 'TAXI' and d.job ~= 'TRUCK' then return reply({ status = 'REJECTED', error = 'BAD_JOB' }) end
  B:Action(src, 'job.board', { job = d.job }, reply, { noPos = true })
end)

RegisterNetEvent('nemesis-trucking:progress', function(task)
  local src = source
  if type(task) ~= 'string' or #task > 30 then return end
  local data = { task = task }
  local v = workModel(src)
  if v then data.vehicleModel = 'mule' end   -- a modellt a szerver ellenőrzi (a kiadott munkajármű hálózati azonosítója alapján)
  B:Action(src, 'job.progress', data, function(r)
    if r.status ~= 'OK' then return B:Notify(src, 'error', (r.error or ''):gsub('^[A-Z_]+: ', '')) end
    TriggerClientEvent('nemesis-job:progress', src, JOB, task, r.result)
    if r.result.message then B:Notify(src, r.result.done and 'success' or 'info', r.result.message) end
  end)
end)
AddEventHandler('nemesis:playerLeft', function(src) delWork(src) end)
