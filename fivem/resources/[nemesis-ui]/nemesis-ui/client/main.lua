-- NEMESIS UI (kliens) – CORE 13.0. A NUI csak megjelenít és szándékot küld; pénzt, tárgyat, tulajdont NEM módosít.
-- Minden művelet: NUI → (ez a fájl) → nemesis-bridge RPC → szerver → aláírt API-hívás → szerveroldali ellenőrzés.
-- FIGYELEM: valódi FiveM-kliensben NEM ellenőrzött (lásd docs/FIVEM_ELFOGADASI_UTMUTATO_13.0.md).
local Rpc = function(name, data, cb) exports['nemesis-bridge']:Rpc(name, data, cb) end
local Catalog, Points, WorldPlaces = nil, {}, {}
local cbs, cbSeq = {}, 0
local Focus = { on = false, cursor = false, owner = nil }
local inVehFuel, currentPlate, belt, Char, Account = nil, nil, false, nil, nil
local LastStatusOk, StatusFails = GetGameTimer(), 0

-- ---------- fókusz: mindig egyetlen tulajdonos; bezáráskor visszaáll a játék vezérlése ----------
local function setFocus(on, cursor, owner)
  Focus.on, Focus.cursor, Focus.owner = on, cursor ~= false and on, on and owner or nil
  SetNuiFocus(on, Focus.cursor)
  SetNuiFocusKeepInput(false)
  SendNUIMessage({ type = 'focus', on = on, owner = owner })
end
local function newCb(fn) cbSeq = cbSeq + 1; cbs[cbSeq] = fn; return cbSeq end
local function send(m) SendNUIMessage(m) end

-- ---------- kompatibilis exportok (a 9.5-ös nemesis-hud helyett; provide 'nemesis-hud') ----------
local function Notify(kind, text) send({ type = 'notify', kind = kind, text = text }) end
exports('Notify', Notify)
exports('Menu', function(title, items, cb) setFocus(true, true, 'menu'); send({ type = 'menu', id = newCb(cb), title = title, items = items }) end)
exports('Dialog', function(title, fields, submit, cb) setFocus(true, true, 'dialog'); send({ type = 'dialog', id = newCb(cb), title = title, fields = fields, submit = submit }) end)
exports('Puzzle', function(length, minWaitMs, cb) setFocus(true, true, 'puzzle'); send({ type = 'puzzle', id = newCb(cb), length = length, minWaitMs = minWaitMs }) end)
exports('PuzzleFeedback', function(d) d.type = 'puzzle:feedback'; send(d) end)
exports('ShowChars', function(list, account) Account = account; setFocus(true, true, 'chars'); send({ type = 'chars', list = list, account = account }) end)
exports('HideChars', function() setFocus(false); send({ type = 'chars:hide' }) end)
exports('SetWho', function(text) send({ type = 'who', text = text }) end)
exports('SetVehicleInfo', function(plate) currentPlate = plate end)
exports('Fuel', function() return inVehFuel end)

-- ---------- NUI-visszahívások ----------
local function forward(rpcName) return function(d, cb) Rpc(rpcName, d or {}, function(res) cb(res or { status = 'REJECTED', error = 'NO_RESPONSE' }) end) end end
RegisterNUICallback('ui', forward('ui'))                 -- engedélylistás felületi művelet
RegisterNUICallback('ui.pre', forward('ui.pre'))         -- karakterválasztás előtti művelet
RegisterNUICallback('ui.adapter', forward('ui.adapter')) -- pozícióhoz kötött adapterművelet
RegisterNUICallback('ui.nearby', forward('ui.nearby'))
RegisterNUICallback('ui.status', forward('ui.status'))
RegisterNUICallback('ui.police', forward('ui.police'))   -- rendőri intézkedés közeli személlyel (szerver oldja fel)
RegisterNUICallback('ui.fuel', forward('ui.fuel'))       -- tankolás (szerver határozza meg a járművet)
RegisterNUICallback('focus', function(d, cb) setFocus(d.on == true, d.cursor ~= false, d.owner); cb({ ok = true }) end)
RegisterNUICallback('close', function(_, cb) setFocus(false); cb({ ok = true }) end)
RegisterNUICallback('select', function(d, cb) TriggerServerEvent('nemesis-bridge:select', tostring(d.id or '')); cb({ ok = true }) end)
RegisterNUICallback('reconnect', function(_, cb) TriggerServerEvent('nemesis-bridge:ready'); cb({ ok = true }) end)
RegisterNUICallback('belt', function(d, cb) belt = d.on == true; cb({ ok = true, belt = belt }) end)
RegisterNUICallback('waypoint', function(d, cb) if tonumber(d.x) and tonumber(d.y) then SetNewWaypoint(tonumber(d.x) + 0.0, tonumber(d.y) + 0.0) end; cb({ ok = true }) end)
RegisterNUICallback('preview', function(d, cb)
  -- karakterelőnézet: csak modell (nem tárol semmit, nem módosít adatot)
  local model = (d.gender == 'NO') and GetHashKey("mp_f_freemode_01") or GetHashKey("mp_m_freemode_01")
  RequestModel(model); local t = GetGameTimer(); while not HasModelLoaded(model) and GetGameTimer() - t < 3000 do Wait(10) end
  if HasModelLoaded(model) then SetPlayerModel(PlayerId(), model); SetPedDefaultComponentVariation(PlayerPedId()); SetModelAsNoLongerNeeded(model) end
  cb({ ok = true })
end)
RegisterNUICallback('menu', function(d, cb) setFocus(false); local f = cbs[d.id]; cbs[d.id] = nil; if f then f(d.index) end; cb({}) end)
RegisterNUICallback('dialog', function(d, cb) setFocus(false); local f = cbs[d.id]; cbs[d.id] = nil; if f then f(d.values) end; cb({}) end)
RegisterNUICallback('puzzle', function(d, cb)
  if d.op ~= 'guess' then setFocus(false) end
  local f = cbs[d.id]; if d.op ~= 'guess' then cbs[d.id] = nil end
  if f then f(d.op, d.guess) end; cb({})
end)
RegisterNUICallback('interact', function(d, cb)  -- a menüből választott, kliensoldali végrehajtású lépések (pl. a klasszikus interakció átadása)
  if d.kind == 'legacy' and d.point then TriggerEvent('nemesis:interact', d.point) end
  cb({ ok = true })
end)

-- ---------- karakter, spawn (a nemesis-character helyett) ----------
AddEventHandler('onClientMapStart', function() exports.spawnmanager:setAutoSpawn(false) end)
CreateThread(function() exports.spawnmanager:setAutoSpawn(false) end)
RegisterNetEvent('nemesis:characters', function(list, account)
  ShutdownLoadingScreen(); ShutdownLoadingScreenNui()
  DoScreenFadeIn(500)
  Account = account; setFocus(true, true, 'chars')
  send({ type = 'chars', list = list, account = account })
end)
RegisterNetEvent('nemesis:spawn', function(d)
  Char = d.character
  local model = (d.character.gender == 'NO') and GetHashKey("mp_f_freemode_01") or GetHashKey("mp_m_freemode_01")
  local s = d.spawn
  exports.spawnmanager:spawnPlayer({ x = s.x, y = s.y, z = s.z, heading = s.h or 0.0, model = model, skipFade = false }, function()
    SetPedDefaultComponentVariation(PlayerPedId()); setFocus(false); send({ type = 'chars:hide' })
    send({ type = 'spawned', character = d.character, state = d.state })
    TriggerEvent('nemesis:spawned', d)
    Notify('success', ('Üdv újra, %s! (F1 telefon · I táska · E interakció · F6 szakmai panel · F7 HUD-szerkesztés)'):format(d.character.name))
  end)
end)
RegisterNetEvent('nemesis:notify', function(kind, text) Notify(kind, text) end)
RegisterNetEvent('nemesis:hud', function(state, fuel) send({ type = 'hud:server', state = state }); inVehFuel = fuel end)
RegisterNetEvent('nemesis:hudState', function(state) send({ type = 'hud:server', state = state }) end)

-- ---------- katalógus: blipek, pontok, leképezett magyar helyszínek (helyszínnévhez) ----------
RegisterNetEvent('nemesis:catalog', function(cat)
  if Catalog then return end
  Catalog = cat; Points = {}
  for _, p in ipairs(cat.points or {}) do
    Points[#Points + 1] = p
    if p.blip then
      local b = AddBlipForCoord(p.x, p.y, p.z)
      SetBlipSprite(b, p.blip); SetBlipColour(b, p.color or 0); SetBlipScale(b, 0.8); SetBlipAsShortRange(b, true)
      BeginTextCommandSetBlipName('STRING'); AddTextComponentSubstringPlayerName(p.label); EndTextCommandSetBlipName(b)
    end
  end
  Rpc('ui.adapter', { action = 'hu.world', data = {} }, function(r) if r and r.status == 'OK' and r.result then WorldPlaces = r.result.items or {} end end)
end)

local function nearestPoint(c, maxD)
  local best, bd = nil, maxD
  for _, p in ipairs(Points) do local d = #(vector2(c.x, c.y) - vector2(p.x, p.y)); if d < bd and d <= (p.r or 3.0) + 1.0 and math.abs(c.z - p.z) < 6.0 then best, bd = p, d end end
  return best
end
local function placeName(c)
  local best, bd = nil, 250.0
  for _, w in ipairs(WorldPlaces) do if w.x and w.y then local d = #(vector2(c.x, c.y) - vector2(w.x, w.y)); if d < bd then best, bd = w, d end end end
  local s1, s2 = GetStreetNameAtCoord(c.x, c.y, c.z)
  local street = GetStreetNameFromHashKey(s1)
  if best then return best.name or best.name_hu or street, street end
  return street, (s2 ~= 0) and GetStreetNameFromHashKey(s2) or nil
end

-- ---------- HUD: játékból olvasott értékek (megjelenítés; a pénz és a vitális értékek az API-ból jönnek) ----------
CreateThread(function()
  while true do
    local ped = PlayerPedId(); local c = GetEntityCoords(ped)
    local loc, sub = placeName(c)
    send({ type = 'hud:game', health = math.max(0, GetEntityHealth(ped) - 100), armor = GetPedArmour(ped),
      stamina = math.floor(100 - GetPlayerSprintStaminaRemaining(PlayerId())), location = loc, street = sub,
      time = ('%02d:%02d'):format(GetClockHours(), GetClockMinutes()), talking = NetworkIsPlayerTalking(PlayerId()) })
    Wait(1000)
  end
end)
-- jármű-HUD
CreateThread(function()
  local was = false
  while true do
    local ped = PlayerPedId(); local veh = GetVehiclePedIsIn(ped, false)
    if veh ~= 0 then
      was = true
      if belt and GetPedInVehicleSeat(veh, -1) == ped then SetPedConfigFlag(ped, 32, false) else SetPedConfigFlag(ped, 32, true) end
      send({ type = 'hud:veh', show = true, kmh = math.floor(GetEntitySpeed(veh) * 3.6), gear = GetVehicleCurrentGear(veh), rpm = GetVehicleCurrentRpm(veh),
        fuel = inVehFuel, engine = math.floor(GetVehicleEngineHealth(veh) / 10), body = math.floor(GetVehicleBodyHealth(veh) / 10), belt = belt,
        plate = GetVehicleNumberPlateText(veh), engineOn = GetIsVehicleEngineRunning(veh) })
      Wait(120)
    else
      if was then send({ type = 'hud:veh', show = false }); was = false; inVehFuel = nil; belt = false end
      Wait(500)
    end
  end
end)

-- kapcsolat: 15 mp-enként állapotlekérés; 2 egymás utáni elmaradó válasz → „kapcsolat megszakadt” réteg (helyreálláskor eltűnik)
CreateThread(function()
  while true do
    Wait(15000)
    local answered = false
    Rpc('ui.status', {}, function(r) answered = true; StatusFails = 0; LastStatusOk = GetGameTimer(); send({ type = 'conn', ok = r and r.status == 'OK' and r.result and r.result.api, info = r and r.result }) end)
    SetTimeout(10000, function() if not answered then StatusFails = StatusFails + 1; if StatusFails >= 2 then send({ type = 'conn', ok = false, info = { error = 'NO_RESPONSE' } }) end end end)
  end
end)

-- ---------- interakció (E): a legközelebbi pont + közeli jármű + közeli játékosok → egységes NUI-menü ----------
local function nearbyVehicle(c)
  local v = GetClosestVehicle(c.x, c.y, c.z, 4.0, 0, 71)
  if v ~= 0 then return { net = NetworkGetNetworkIdFromEntity(v), plate = GetVehicleNumberPlateText(v), locked = GetVehicleDoorLockStatus(v) >= 2, id = exports['nemesis-bridge'] and nil } end
end
CreateThread(function()
  local shown = nil
  while true do
    local sleep = 400
    local ped = PlayerPedId(); local c = GetEntityCoords(ped)
    local p = nearestPoint(c, 12.0)
    local prompt = p and (p.label or p.kind) or nil
    if p then sleep = 0; DrawMarker(1, p.x, p.y, p.z - 1.0, 0, 0, 0, 0, 0, 0, 1.2, 1.2, 0.5, 216, 173, 86, 90, false, false, 2, false, nil, nil, false) end
    if prompt ~= shown then send({ type = 'prompt', text = prompt and ('[E] ' .. prompt) or nil }); shown = prompt end
    Wait(sleep)
  end
end)
RegisterCommand('nemesis_interakcio', function()
  if Focus.on then return end
  local ped = PlayerPedId(); local c = GetEntityCoords(ped)
  local p = nearestPoint(c, 12.0)
  local veh = nearbyVehicle(c)
  setFocus(true, true, 'interact')
  send({ type = 'interact', point = p, vehicle = veh, inVehicle = GetVehiclePedIsIn(ped, false) ~= 0 })
end, false)
RegisterKeyMapping('nemesis_interakcio', 'NEMESIS – interakció', 'keyboard', NemesisUI.Keys.interact)

-- ---------- gyorsbillentyűk ----------
local function opener(what, key, label)
  RegisterCommand('nemesis_' .. what, function() if Focus.on and Focus.owner == what then setFocus(false); send({ type = 'close', what = what }) return end
    setFocus(true, true, what); send({ type = 'open', what = what }) end, false)
  RegisterKeyMapping('nemesis_' .. what, 'NEMESIS – ' .. label, 'keyboard', key)
end
opener('phone', NemesisUI.Keys.phone, 'telefon')
opener('inventory', NemesisUI.Keys.inventory, 'tárgylista')
opener('panel', NemesisUI.Keys.panel, 'szakmai panel')
opener('hudedit', NemesisUI.Keys.hudEdit, 'HUD testreszabása')
-- kompatibilitás a 9.5-ös erőforrásokkal (nemesis-phone /telefon parancsa a régi nemesis-hud parancsnevét hívja) – billentyű nélkül
RegisterCommand('nemesis_telefon', function() ExecuteCommand('nemesis_phone') end, false)
RegisterCommand('nemesis_taska', function() ExecuteCommand('nemesis_inventory') end, false)
RegisterCommand('nemesis_ov', function() belt = not belt; send({ type = 'hud:belt', on = belt }); Notify('info', belt and 'Biztonsági öv bekapcsolva.' or 'Biztonsági öv kikapcsolva.') end, false)
RegisterKeyMapping('nemesis_ov', 'NEMESIS – biztonsági öv', 'keyboard', 'B')

-- erőforrás leállításakor a fókusz mindig visszaadva
AddEventHandler('onResourceStop', function(res) if res == GetCurrentResourceName() then SetNuiFocus(false, false) end end)
