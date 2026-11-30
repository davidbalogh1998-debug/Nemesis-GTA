-- NEMESIS – FiveM-natív CSONKOK a szerveroldali Lua-kód futtatásához a fejlesztői gépen.
-- EZ NEM FIVEM: nincs játékkliens, nincs OneSync, nincs valódi entitás. A pozíciókat és járműveket a tesztszkript állítja.
local Sched, NOW = {}, 0
function __now() return NOW end
function GetGameTimer() return NOW end
function Wait(ms) coroutine.yield(ms or 0) end
local function spawnCo(fn, ...)
  local co = coroutine.create(fn)
  local ok, ms = coroutine.resume(co, ...)
  if not ok then __err(debug.traceback(co, ms)) end
  if coroutine.status(co) ~= 'dead' then table.insert(Sched, { co = co, at = NOW + (ms or 0) }) end
end
function CreateThread(fn) spawnCo(fn) end
Citizen = { CreateThread = CreateThread, Wait = Wait }
function SetTimeout(ms, fn) table.insert(Sched, { co = coroutine.create(function() fn() end), at = NOW + ms }) end
function __tick(adv)
  NOW = NOW + (adv or 0)
  local guard = 0
  repeat
    guard = guard + 1
    local ran = false
    table.sort(Sched, function(a, b) return a.at < b.at end)
    local due = {}
    for i = #Sched, 1, -1 do if Sched[i].at <= NOW then table.insert(due, table.remove(Sched, i)) end end
    for _, t in ipairs(due) do
      ran = true
      local ok, ms = coroutine.resume(t.co)
      if not ok then __err(debug.traceback(t.co, ms)) end
      if coroutine.status(t.co) ~= 'dead' then table.insert(Sched, { co = t.co, at = NOW + (ms or 0) }) end
    end
  until not ran or guard > 200
end

-- erőforrás-kontextus, exportok
CURRENT = 'nemesis-bridge'
local Exports = {}
exports = setmetatable({}, {
  __call = function(_, name, fn) Exports[CURRENT] = Exports[CURRENT] or {}; Exports[CURRENT][name] = fn end,
  __index = function(_, res) return setmetatable({}, { __index = function(_, fname) return function(_self, ...) local r = Exports[res] and Exports[res][fname]; if not r then error('nincs export: ' .. res .. '.' .. fname) end; return r(...) end end }) end,
})
-- események
local Handlers = {}
function RegisterNetEvent(name, fn) if fn then AddEventHandler(name, fn) end end
function AddEventHandler(name, fn) Handlers[name] = Handlers[name] or {}; table.insert(Handlers[name], fn) end
function TriggerEvent(name, ...) local args = table.pack(...); for _, h in ipairs(Handlers[name] or {}) do spawnCo(function() h(table.unpack(args, 1, args.n)) end) end end
function __serverEvent(src, name, ...) local args = table.pack(...); for _, h in ipairs(Handlers[name] or {}) do spawnCo(function() source = src; h(table.unpack(args, 1, args.n)) end) end end
function TriggerClientEvent(name, target, ...) __client(target, name, table.pack(...)) end
function RegisterCommand() end

-- konvarok, játékosok
function GetConvar(k, d) local v = __convar(k); if v == nil then return d end; return v end
function GetPlayerIdentifierByType(src, kind) return __ident(src, kind) end
function GetPlayerName(src) return __pname(src) end
function GetPlayerPed(src) return 1000 + src end
function DropPlayer(src, reason) __drop(src, reason) end
function Player(src) return { state = { set = function(_, k, v) end } } end
function Entity(e) return { state = { set = function(_, k, v) __estate(e, k, v) end, nemesisOwnerSrc = __estateGet(e, 'nemesisOwnerSrc') } } end

-- entitások (a tesztszkript kezeli)
function DoesEntityExist(e) return __exists(e) end
function GetEntityCoords(e) local p = __coords(e); return { x = p[1], y = p[2], z = p[3] } end
function GetEntityHeading(e) return 0.0 end
function GetVehiclePedIsIn(ped, last) return __vehOf(ped) end
function GetPedInVehicleSeat(v, seat) return __driverOf(v) end
function NetworkGetNetworkIdFromEntity(e) return e end
function NetworkGetEntityFromNetworkId(n) return n end
function CreateVehicleServerSetter(model, kind, x, y, z, h) return __createVeh(model, x, y, z) end
function SetVehicleNumberPlateText(v, p) __plate(v, p) end
function SetVehicleColours() end
function SetPedIntoVehicle(ped, v, seat) __enter(ped, v) end
function DeleteEntity(e) __delete(e) end
function GetHashKey(s) return s end
