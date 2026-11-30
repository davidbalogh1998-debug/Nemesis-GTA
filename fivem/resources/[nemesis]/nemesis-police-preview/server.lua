-- NEMESIS – nemesis-police-preview (szerver). A döntést az API hozza; ez csak továbbít és a szerveroldali pozíciót csatolja.
local B = exports['nemesis-bridge']
local OnDuty = {}     -- [src] = true
local LastAction = {} -- [officerSrc] = { target = src, action = 'INT-…' }
local Car = {}

local function target(src, tsrc)
  tsrc = tonumber(tsrc)
  if not tsrc or not GetPlayerName(tsrc) or tsrc == src then return nil end
  local s = B:Session(tsrc); if not s or not s.cid then return nil end
  return tsrc, s.sid, B:Pos(tsrc)   -- a célszemély pozícióját is a szerver olvassa ki
end
local function e(r) return ((r.error or ''):gsub('^[A-Z_]+: ', '')) end

RegisterNetEvent('nemesis-police:duty', function(on)
  local src = source
  B:Action(src, 'police.duty', { on = on }, function(r)
    -- újracsatlakozás szolgálat közben: a NEMESIS szerint már szolgálatban van → itt is annak tekintjük
    if r.status ~= 'OK' and not (on and tostring(r.error):find('ALREADY_ON_DUTY')) then return B:Notify(src, 'error', e(r)) end
    OnDuty[src] = on or nil
    if on then
      local s = { x = 407.9, y = -984.3, z = 29.27, h = 50.0 }
      local cat = B:Catalog(); if cat then for _, p in ipairs(cat.points) do if p.code == 'RENDORSEG_GARAZS' then s = p end end end
      local veh = CreateVehicleServerSetter(GetHashKey('police'), 'automobile', s.x, s.y, s.z, s.h or 0.0)
      local t = 0; while not DoesEntityExist(veh) and t < 50 do Wait(50); t = t + 1 end
      if DoesEntityExist(veh) then SetVehicleNumberPlateText(veh, 'RENDOR'); Car[src] = NetworkGetNetworkIdFromEntity(veh) end
    elseif Car[src] then local ent = NetworkGetEntityFromNetworkId(Car[src]); if ent ~= 0 and DoesEntityExist(ent) then DeleteEntity(ent) end; Car[src] = nil end
    B:Notify(src, 'success', on and 'Szolgálatban vagy. Parancsok: /igazoltat, /elfog, /birsag, /elenged' or 'Szolgálat vége.')
  end)
end)
RegisterNetEvent('nemesis-police:idcheck', function(tsrc)
  local src = source
  local t, sid, tpos = target(src, tsrc); if not t then return B:Notify(src, 'error', 'Nincs a közelben játékos.') end
  B:Action(src, 'police.idcheck', { targetSession = sid, targetPos = tpos }, function(r)
    if r.status ~= 'OK' then return B:Notify(src, 'error', e(r)) end
    LastAction[src] = { target = t, action = r.result.action }
    local w = r.result.warrants or {}
    B:Notify(src, 'info', ('Igazoltatás: %s (%s) · okmány: %s · körözés: %d'):format(r.result.person.name, r.result.person.id, r.result.document and r.result.document.status or 'nincs', #w))
    B:Notify(t, 'warn', 'A rendőr igazoltat. (Fiktív intézkedés)')
  end)
end)
RegisterNetEvent('nemesis-police:arrest', function()
  local src = source
  local la = LastAction[src]; if not la then return B:Notify(src, 'error', 'Előbb igazoltass (/igazoltat).') end
  local t, sid, tpos = target(src, la.target); if not t then return B:Notify(src, 'error', 'A személy már nincs itt.') end
  B:Action(src, 'police.arrest', { targetSession = sid, targetPos = tpos, policeAction = la.action }, function(r)
    if r.status ~= 'OK' then return B:Notify(src, 'error', e(r)) end
    B:Notify(src, 'success', 'Elfogva (intézkedés: ' .. la.action .. ').'); B:Notify(t, 'warn', 'Elfogtak. (Fiktív intézkedés)')
    TriggerClientEvent('nemesis-police:cuffed', t, true)
  end)
end)
RegisterNetEvent('nemesis-police:release', function()
  local src = source
  local la = LastAction[src]; if not la then return end
  B:Action(src, 'police.release', { policeAction = la.action }, function(r)
    if r.status ~= 'OK' then return B:Notify(src, 'error', e(r)) end
    TriggerClientEvent('nemesis-police:cuffed', la.target, false); LastAction[src] = nil
    B:Notify(src, 'success', 'Szabadon engedve.')
  end)
end)
RegisterNetEvent('nemesis-police:fine', function(tsrc, lawCode, amount, reason, nonce)
  local src = source
  local t, sid, tpos = target(src, tsrc); if not t then return B:Notify(src, 'error', 'Nincs a közelben játékos.') end
  B:Action(src, 'police.fine', { targetSession = sid, targetPos = tpos, lawCode = tostring(lawCode or 'NKRESZ-1'), amount = tostring(amount or ''), reason = tostring(reason or '') }, function(r)
    if r.status ~= 'OK' then return B:Notify(src, 'error', e(r)) end
    B:Notify(src, 'success', 'Virtuális bírság kiállítva: ' .. tostring(r.result.publicId))
    B:Notify(t, 'warn', ('Virtuális bírságot kaptál (%s NFt) – a NEMESIS weboldalán fizetheted.'):format(tostring(amount)))
  end, { nonce = type(nonce) == 'string' and nonce or nil })
end)
-- fiktív riasztás a szolgálatban lévő (FiveM-en játszó) rendőröknek
AddEventHandler('nemesis-police:alert', function(a)
  for src, _ in pairs(OnDuty) do TriggerClientEvent('nemesis-police:alert', src, a) end
end)
AddEventHandler('nemesis:playerLeft', function(src)
  OnDuty[src] = nil; LastAction[src] = nil
  if Car[src] then local ent = NetworkGetEntityFromNetworkId(Car[src]); if ent ~= 0 and DoesEntityExist(ent) then DeleteEntity(ent) end; Car[src] = nil end
end)
