-- NEMESIS – nemesis-hud (kliens): a NUI kezelése, blipek, interakciós pontok, sebességmérő, gyorsbillentyűk.
-- A NUI csak megjelenít: minden adat a szervertől (NEMESIS API) jön, minden döntés a szerveren születik.

local Catalog, Points = nil, {}
local cbs, cbSeq = {}, 0
local inVehFuel, currentPlate = nil, nil
local focusCount = 0
local LABEL = {
  BANK = 'Bank – befizetés, felvétel', ATM = 'Bankautomata', GROCERY = 'Bolt – vásárlás', FUEL = 'Tankolás', DEALER = 'Pannon Autóház',
  VEH_SPAWN = 'Garázs – jármű kihozatala / leadása', GARAGE = 'Garázs – jármű kihozatala / leadása', POLICE = 'Rendőrség – szolgálat',
  TAXI_DEPOT = 'Sárga Taxi – műszak', TRUCK_DEPOT = 'Alföld Fuvar – műszak', ROBBERY = 'Kassza (fiktív esemény)',
}

local function focus(on) SetNuiFocus(on, on) end
local function newCb(fn) cbSeq = cbSeq + 1; cbs[cbSeq] = fn; return cbSeq end

-- ---------- exportok más NEMESIS-erőforrásoknak ----------
local function Notify(kind, text) SendNUIMessage({ type = 'notify', kind = kind, text = text }) end
local function Menu(title, items, cb) focus(true); SendNUIMessage({ type = 'menu', id = newCb(cb), title = title, items = items }) end
local function Dialog(title, fields, submit, cb) focus(true); SendNUIMessage({ type = 'dialog', id = newCb(cb), title = title, fields = fields, submit = submit }) end
local function Puzzle(length, minWaitMs, cb) focus(true); SendNUIMessage({ type = 'puzzle', id = newCb(cb), length = length, minWaitMs = minWaitMs }) end
local function PuzzleFeedback(d) d.type = 'puzzle:feedback'; SendNUIMessage(d) end
local function Rpc(name, data, cb) exports['nemesis-bridge']:Rpc(name, data, cb) end
exports('Notify', Notify); exports('Menu', Menu); exports('Dialog', Dialog); exports('Puzzle', Puzzle); exports('PuzzleFeedback', PuzzleFeedback)
exports('ShowChars', function(list, account) focus(true); SendNUIMessage({ type = 'chars', list = list, account = account }) end)
exports('HideChars', function() focus(false); SendNUIMessage({ type = 'chars:hide' }) end)
exports('SetWho', function(text) SendNUIMessage({ type = 'who', text = text }) end)
exports('SetVehicleInfo', function(plate) currentPlate = plate end)
exports('Fuel', function() return inVehFuel end)

RegisterNetEvent('nemesis:notify', function(kind, text) Notify(kind, text) end)
RegisterNetEvent('nemesis:hud', function(state, fuel)
  SendNUIMessage({ type = 'hud', state = state })
  inVehFuel = fuel
  if fuel ~= nil and fuel <= 0.01 then
    local veh = GetVehiclePedIsIn(PlayerPedId(), false)
    if veh ~= 0 then SetVehicleEngineOn(veh, false, true, true); SetVehicleUndriveable(veh, true); Notify('warn', 'Kifogyott az üzemanyag – tankolj egy benzinkútnál (kannával vagy vontatással).') end
  end
end)
RegisterNetEvent('nemesis:hudState', function(state) SendNUIMessage({ type = 'hud', state = state }) end)

-- ---------- NUI-visszahívások ----------
RegisterNUICallback('select', function(d, cb) TriggerServerEvent('nemesis-bridge:select', tostring(d.id or '')); cb({}) end)
RegisterNUICallback('menu', function(d, cb) focus(false); local f = cbs[d.id]; cbs[d.id] = nil; if f then f(d.index) end; cb({}) end)
RegisterNUICallback('dialog', function(d, cb) focus(false); local f = cbs[d.id]; cbs[d.id] = nil; if f then f(d.values) end; cb({}) end)
RegisterNUICallback('puzzle', function(d, cb)
  if d.op ~= 'guess' then focus(false) end
  local f = cbs[d.id]; if d.op ~= 'guess' then cbs[d.id] = nil end
  if f then f(d.op, d.guess) end; cb({})
end)
RegisterNUICallback('rpc', function(d, cb) Rpc(tostring(d.name or ''), d.data or {}, function(res) SendNUIMessage({ type = 'rpc:res', reqId = d.reqId, res = res }) end); cb({}) end)
RegisterNUICallback('inv:use', function(d, cb)
  focus(false)
  Rpc('item.use', { instanceId = d.instanceId }, function(r) if r.status == 'OK' then Notify('success', 'Elfogyasztva.') else Notify('error', r.error or 'Hiba') end end)
  cb({})
end)
RegisterNUICallback('vehicle:spawn', function(d, cb) TriggerEvent('nemesis-vehicles:spawn', d.vehicleId); cb({}) end)
RegisterNUICallback('phone:transfer', function(_, cb)
  cb({})
  Dialog('Átutalás', { { name = 'to', label = 'Címzett (NB-azonosító vagy számlaszám)' }, { name = 'amount', label = 'Összeg (NFt)', type = 'number', min = 1 }, { name = 'reference', label = 'Közlemény' } }, 'Átutalás', function(v)
    if not v then return end
    Rpc('bank.transfer', { to = v.to, amount = tostring(math.floor(tonumber(v.amount) or 0)), reference = v.reference }, function(r)
      if r.status == 'OK' then Notify('success', 'Átutalás teljesítve.') else Notify('error', r.error or 'Hiba') end
    end)
  end)
end)
RegisterNUICallback('phone:compose', function(d, cb)
  cb({})
  local fields = { { name = 'body', label = 'Üzenet' } }
  if not d.threadId then table.insert(fields, 1, { name = 'to', label = 'Telefonszám' }) end
  Dialog(d.threadId and 'Válasz' or 'Új üzenet', fields, 'Küldés', function(v)
    if not v then return end
    Rpc('phone.send', { to = v.to, threadId = d.threadId, body = v.body }, function(r) if r.status == 'OK' then Notify('success', 'Üzenet elküldve.') else Notify('error', r.error or 'Hiba') end end)
  end)
end)
RegisterNUICallback('close', function(_, cb) focus(false); cb({}) end)

-- ---------- blipek és interakciós pontok (a katalógusból) ----------
RegisterNetEvent('nemesis:catalog', function(cat)
  if Catalog then return end
  Catalog = cat; Points = {}
  for _, p in ipairs(cat.points or {}) do
    if LABEL[p.kind] then table.insert(Points, p) end
    if p.blip then
      local b = AddBlipForCoord(p.x, p.y, p.z)
      SetBlipSprite(b, p.blip); SetBlipColour(b, p.color or 0); SetBlipScale(b, 0.8); SetBlipAsShortRange(b, true)
      BeginTextCommandSetBlipName('STRING'); AddTextComponentSubstringPlayerName(p.label); EndTextCommandSetBlipName(b)
    end
  end
end)

CreateThread(function()
  local shown = nil
  while true do
    local sleep = 500
    local ped = PlayerPedId(); local c = GetEntityCoords(ped)
    local near = nil
    for _, p in ipairs(Points) do
      local d = #(vector2(c.x, c.y) - vector2(p.x, p.y))
      if d < 40.0 then
        sleep = 0
        DrawMarker(1, p.x, p.y, p.z - 1.0, 0, 0, 0, 0, 0, 0, math.min(p.r, 6.0) * 0.6, math.min(p.r, 6.0) * 0.6, 0.6, 216, 173, 86, 90, false, false, 2, false, nil, nil, false)
        if d <= math.min(p.r, 8.0) and math.abs(c.z - p.z) < 6.0 then near = p end
      end
    end
    local txt = near and LABEL[near.kind] .. ' – ' .. near.label or nil
    if txt ~= shown then SendNUIMessage({ type = 'prompt', text = txt }); shown = txt end
    if near and IsControlJustReleased(0, 38) then TriggerEvent('nemesis:interact', near) end
    Wait(sleep)
  end
end)

-- ---------- sebességmérő ----------
CreateThread(function()
  local was = false
  while true do
    local ped = PlayerPedId()
    local veh = GetVehiclePedIsIn(ped, false)
    if veh ~= 0 then
      was = true
      SendNUIMessage({ type = 'speedo', show = true, kmh = GetEntitySpeed(veh) * 3.6, fuel = inVehFuel, plate = GetVehicleNumberPlateText(veh) })
      Wait(150)
    else
      if was then SendNUIMessage({ type = 'speedo', show = false }); was = false; inVehFuel = nil end
      Wait(500)
    end
  end
end)

-- ---------- gyorsbillentyűk (a játékos a GTA beállításaiban átállíthatja) ----------
RegisterCommand('nemesis_telefon', function() focus(true); SendNUIMessage({ type = 'phone', open = true }) end, false)
RegisterKeyMapping('nemesis_telefon', 'NEMESIS – telefon', 'keyboard', 'F1')
RegisterCommand('nemesis_taska', function()
  Rpc('inventory', {}, function(r)
    if r.status ~= 'OK' then return Notify('error', r.error or 'Hiba') end
    focus(true); SendNUIMessage({ type = 'inv', items = r.result.items })
  end)
end, false)
RegisterKeyMapping('nemesis_taska', 'NEMESIS – táska', 'keyboard', 'I')
