-- NEMESIS – nemesis-police-preview (kliens). Csak kérést küld és megjelenít; pénzt, tárgyat, jutalmat, teljesítést nem közöl.
local H = exports['nemesis-hud']
local function nonce() return ('%d%d'):format(GetGameTimer(), math.random(100000, 999999)) end
local function err(r) return ((r and r.error or 'Hiba'):gsub('^[A-Z_]+: ', '')) end
local function nearestPlayer(maxD)
  local me = PlayerPedId(); local c = GetEntityCoords(me); local best, bd = nil, maxD
  for _, pid in ipairs(GetActivePlayers()) do
    if pid ~= PlayerId() then
      local d = #(GetEntityCoords(GetPlayerPed(pid)) - c)
      if d < bd then best, bd = GetPlayerServerId(pid), d end
    end
  end
  return best   -- csak javaslat: a távolságot a szerver a saját pozícióolvasásával ellenőrzi
end
AddEventHandler('nemesis:interact', function(p)
  if p.kind ~= 'POLICE' then return end
  H:Menu(p.label, { { label = 'Szolgálat kezdése', sub = 'Csak a Rendőrség tagjainak (a weben kinevezve)' }, { label = 'Szolgálat vége' } }, function(i)
    if i == 1 then TriggerServerEvent('nemesis-police:duty', true) elseif i == 2 then TriggerServerEvent('nemesis-police:duty', false) end
  end)
end)
RegisterCommand('igazoltat', function() local t = nearestPlayer(6.0); if not t then return H:Notify('error', 'Nincs senki 6 m-en belül.') end; TriggerServerEvent('nemesis-police:idcheck', t) end, false)
RegisterCommand('elfog', function() TriggerServerEvent('nemesis-police:arrest') end, false)
RegisterCommand('elenged', function() TriggerServerEvent('nemesis-police:release') end, false)
RegisterCommand('birsag', function()
  local t = nearestPlayer(8.0); if not t then return H:Notify('error', 'Nincs senki 8 m-en belül.') end
  H:Dialog('Virtuális bírság', { { name = 'law', label = 'Tényállás kódja', value = 'NKRESZ-1' }, { name = 'amount', label = 'Összeg (NFt)', type = 'number', min = 1 }, { name = 'reason', label = 'Indoklás' } }, 'Kiállítás', function(v)
    if v then TriggerServerEvent('nemesis-police:fine', t, v.law, tostring(math.floor(tonumber(v.amount) or 0)), v.reason, nonce()) end
  end)
end, false)
RegisterNetEvent('nemesis-police:alert', function(a)
  H:Notify('warn', 'RIASZTÁS: ' .. (a.label or 'esemény'))
  if a.pos then
    local b = AddBlipForCoord(a.pos.x, a.pos.y, a.pos.z); SetBlipSprite(b, 161); SetBlipColour(b, 1); SetBlipScale(b, 1.2)
    SetTimeout(90000, function() RemoveBlip(b) end)
  end
end)
-- elfogott állapot: csak játékbeli megjelenítés (a jogi állapot a NEMESIS rendőrségi modulban él)
local cuffed = false
RegisterNetEvent('nemesis-police:cuffed', function(on) cuffed = on; if not on then ClearPedTasks(PlayerPedId()) end end)
CreateThread(function()
  while true do
    if cuffed then
      DisableControlAction(0, 21, true); DisableControlAction(0, 22, true); DisableControlAction(0, 24, true); DisableControlAction(0, 25, true); DisableControlAction(0, 75, true)
      Wait(0)
    else Wait(500) end
  end
end)
