-- NEMESIS – nemesis-trucking (kliens). Csak kérést küld és megjelenít; pénzt, tárgyat, jutalmat, teljesítést nem közöl.
local H = exports['nemesis-hud']
local function nonce() return ('%d%d'):format(GetGameTimer(), math.random(100000, 999999)) end
local function err(r) return ((r and r.error or 'Hiba'):gsub('^[A-Z_]+: ', '')) end
local JOB = 'TRUCK'
local Cur = nil   -- { task, route, i }
local blip = nil

local function setTarget(p)
  if blip then RemoveBlip(blip); blip = nil end
  if not p then return end
  blip = AddBlipForCoord(p.x, p.y, p.z); SetBlipSprite(blip, 1); SetBlipColour(blip, 5); SetBlipRoute(blip, true)
  BeginTextCommandSetBlipName('STRING'); AddTextComponentSubstringPlayerName(p.label); EndTextCommandSetBlipName(blip)
end
RegisterNetEvent('nemesis-job:route', function(job, res)
  if job ~= JOB then return end
  Cur = { task = res.task, route = res.route, i = math.min((res.reached or 0) + 1, #res.route) }
  setTarget(Cur.route[Cur.i])
  H:Notify('info', ('Feladat: %s · cél: %s'):format(res.task, Cur.route[Cur.i].label))
end)
RegisterNetEvent('nemesis-job:progress', function(job, task, res)
  if job ~= JOB or not Cur or Cur.task ~= task then return end
  if res.done then Cur = nil; setTarget(nil); return end
  if res.next then
    for i, p in ipairs(Cur.route) do if p.code == res.next.code then Cur.i = i end end
    setTarget(Cur.route[Cur.i])
  end
end)
RegisterNetEvent('nemesis-job:clear', function(job) if job == JOB then Cur = nil; setTarget(nil) end end)

-- célpont: marker + [E] (a teljesítést a szerver dönti el a saját pozícióolvasása és ideje alapján)
CreateThread(function()
  while true do
    local sleep = 500
    if Cur and Cur.route[Cur.i] then
      local p = Cur.route[Cur.i]; local c = GetEntityCoords(PlayerPedId())
      local d = #(vector2(c.x, c.y) - vector2(p.x, p.y))
      if d < 80.0 then
        sleep = 0
        DrawMarker(1, p.x, p.y, p.z - 1.0, 0, 0, 0, 0, 0, 0, p.r * 0.5, p.r * 0.5, 1.2, 242, 209, 132, 110, false, false, 2, false, nil, nil, false)
        if d <= p.r then
          BeginTextCommandDisplayHelp('STRING'); AddTextComponentSubstringPlayerName('~INPUT_CONTEXT~ kamionfuvar: ' .. p.label); EndTextCommandDisplayHelp(0, false, true, -1)
          if IsControlJustReleased(0, 38) then TriggerServerEvent('nemesis-trucking:progress', Cur.task) end
        end
      end
    end
    Wait(sleep)
  end
end)

AddEventHandler('nemesis:interact', function(p)
  if p.kind ~= 'TRUCK_DEPOT' then return end
  H:Menu(p.label, { { label = 'Műszak kezdése', sub = 'Jelenlét a telephelyen + munkajármű (céges teherautó)' }, { label = 'Fuvarok', sub = 'Elérhető és saját feladatok' }, { label = 'Műszak vége' } }, function(i)
    if i == 1 then TriggerServerEvent('nemesis-trucking:duty', true)
    elseif i == 3 then TriggerServerEvent('nemesis-trucking:duty', false)
    elseif i == 2 then
      exports['nemesis-bridge']:Rpc('job.board', { job = JOB }, function(r)
        if r.status ~= 'OK' then return H:Notify('error', err(r)) end
        local list = r.result.items; local items = {}
        for _, t in ipairs(list) do table.insert(items, { label = t.task, sub = t.state .. (t.mine and ' · saját' or ''), right = t.value and (t.value .. ' NFt') or '' }) end
        H:Menu('Fuvarok', items, function(j)
          if not j then return end
          exports['nemesis-bridge']:Rpc('job.claim', { job = JOB, task = list[j].task }, function(r2) if r2.status ~= 'OK' then H:Notify('error', err(r2)) end end)
        end)
      end)
    end
  end)
end)
