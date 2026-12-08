-- NEMESIS UI (szerver) – CORE 13.0. A NUI kéréseit a nemesis-bridge aláírt API-hívásaivá alakítja.
-- A kliens CSAK műveletnevet és paramétert küld; karaktert, pozíciót, összeget nem dönthet el. Minden szabályt az API ellenőriz
-- (engedélylista: apps/api/src/fivem/ui-ops.ts; helyhez kötött műveletek: a bridge szerveroldali pozíciójával).
local B = exports['nemesis-bridge']
local Info, InfoAt, ApiOk, ApiErr = nil, 0, false, nil

local function log(...) print('[NEMESIS-UI]', ...) end

-- ---------- szerverinformáció (betöltőképernyő, állapotsor) ----------
local function refreshInfo()
  B:Api('info', {}, function(ok, data, code)
    if ok and data then Info = data.server; InfoAt = os.time(); ApiOk = true; ApiErr = nil
    else ApiOk = false; ApiErr = tostring(code) end
  end)
end
CreateThread(function() Wait(1500); while true do refreshInfo(); Wait(60000) end end)

-- a betöltőképernyő valós adatai (FiveM handover) – a bridge saját csatlakozási ellenőrzése mellett fut
AddEventHandler('playerConnecting', function(_name, _setKick, deferrals)
  deferrals.handover({ nemesis = {
    server = NemesisUI.Server, rules = NemesisUI.Rules, updates = NemesisUI.Updates,
    api = { ok = ApiOk, error = ApiErr, engine = Info and Info.engine or nil, online = Info and Info.onlinePlayers or nil, checkedAt = InfoAt },
  } })
end)

-- ---------- NUI → API ----------
local OP_RX = '^[a-z0-9_.]+$'
local ADAPTER = {   -- a NUI által közvetlenül kérhető dedikált (pozíciót ellenőrző) adapterműveletek
  ['bank.summary'] = true, ['bank.deposit'] = true, ['bank.withdraw'] = true, ['bank.transfer'] = true, ['inventory'] = true,
  ['shop.list'] = true, ['shop.buy'] = true, ['item.use'] = true, ['vehicle.list'] = true, ['fuel.buy'] = true, ['hu.world'] = true, ['hu.world.use'] = true,
  ['duty.start'] = true, ['duty.end'] = true, ['job.board'] = true, ['job.claim'] = true, ['job.mine'] = true, ['job.progress'] = true,
  ['crime.mine'] = true, ['crime.view'] = true, ['crime.guess'] = true, ['crime.submit'] = true,
}
local function str(v, max) if type(v) ~= 'string' then return nil end; if #v > (max or 64) then return nil end; return v end
local function cleanTable(t, depth)
  if type(t) ~= 'table' then return {} end
  depth = depth or 0; local out, n = {}, 0
  for k, v in pairs(t) do
    n = n + 1; if n > 40 then break end
    if type(k) == 'string' and #k <= 40 then
      local tv = type(v)
      if tv == 'string' then out[k] = v:sub(1, 2000) elseif tv == 'number' or tv == 'boolean' then out[k] = v
      elseif tv == 'table' and depth < 2 then out[k] = cleanTable(v, depth + 1) end
    end
  end
  return out
end
local function dist(a, b) return #(vector3(a.x, a.y, a.z) - vector3(b.x, b.y, b.z)) end

-- közeli játékosok (szerveroldali pozícióból) – IC-megjelenítés: név nélkül, távolsággal
B:RegisterRpc('ui.nearby', function(src, _data, reply)
  local me = B:Pos(src); if not me then return reply({ status = 'OK', result = { items = {} } }) end
  local items = {}
  for _, id in ipairs(GetPlayers()) do
    local t = tonumber(id)
    if t ~= src then
      local p = B:Pos(t); local s = B:Session(t)
      if p and s and s.cid then local d = dist(me, p); if d <= 5.0 then items[#items + 1] = { src = t, distance = math.floor(d * 10) / 10 } end end
    end
  end
  reply({ status = 'OK', result = { items = items } })
end)

-- engedélylistás felületi művelet
B:RegisterRpc('ui', function(src, data, reply)
  local op = str(data.op, 40)
  if not op or not op:match(OP_RX) then return reply({ status = 'REJECTED', error = 'UI_OP_UNKNOWN: érvénytelen művelet' }) end
  local payload = { op = op, x = str(data.x, 64), query = cleanTable(data.query), body = cleanTable(data.body) }
  if op == 'inv.give' then
    -- a címzettet a SZERVER oldja fel a kiválasztott (közeli) játékosból; az API ezen felül a hitelesített pozíciókat is összeveti (≤ 5 m)
    local t = tonumber(data.targetSrc); local me = B:Pos(src)
    local s = t and B:Session(t); local p = t and B:Pos(t)
    if not (t and s and s.cid and me and p) or dist(me, p) > 5.0 then return reply({ status = 'REJECTED', error = 'TARGET_NOT_NEAR: a címzett nincs a közeledben' }) end
    payload.body.to = s.cid
  end
  B:Action(src, 'ui.call', payload, reply, { nonce = str(data.nonce, 40) })
end)

-- karakterválasztás előtti felületi műveletek (karakterlista, létrehozás, jogosultság) – a munkamenetnek még nincs karaktere
local PRE = { ['char.list'] = true, ['char.create'] = true, ['me'] = true }
local preSeq, preRate = 0, {}
B:RegisterRpc('ui.pre', function(src, data, reply)
  local op = str(data.op, 40); local s = B:Session(src)
  if not op or not PRE[op] then return reply({ status = 'REJECTED', error = 'UI_OP_UNKNOWN: karakterválasztás előtt nem kérhető' }) end
  if not s or not s.sid then return reply({ status = 'REJECTED', error = 'NO_SESSION: nincs NEMESIS-munkamenet' }) end
  local now = GetGameTimer(); local r = preRate[src]
  if r and now - r.t < 3000 then r.n = r.n + 1; if r.n > 6 then return reply({ status = 'REJECTED', error = 'RATE_LIMIT: túl sok kérés' }) end else preRate[src] = { t = now, n = 1 } end
  preSeq = preSeq + 1
  local nonce = str(data.nonce, 40)
  local actionId = (nonce and nonce:match('^[%w_-]+$')) and ('p:%s:%s'):format(s.sid:sub(1, 8), nonce) or ('p:%s:%d:%d'):format(s.sid:sub(1, 8), os.time(), preSeq)
  B:Api('action', { sessionId = s.sid, actionId = actionId, action = 'ui.call', data = { op = op, body = cleanTable(data.body) } }, function(ok, res, code)
    if not ok then return reply({ status = 'REJECTED', error = tostring((res and res.message) or code) }) end
    reply(res)
  end)
end)
AddEventHandler('playerDropped', function() preRate[source] = nil end)

-- dedikált adapterművelet a NUI-ból (a bridge a szerveroldali pozíciót csatolja)
B:RegisterRpc('ui.adapter', function(src, data, reply)
  local a = str(data.action, 40)
  if not a or not ADAPTER[a] then return reply({ status = 'REJECTED', error = 'ADAPTER_NOT_ALLOWED: ez a művelet a felületről nem kérhető' }) end
  B:Action(src, a, cleanTable(data.data), reply, { nonce = str(data.nonce, 40) })
end)

-- rendőri intézkedés közeli személlyel: a célszemély munkamenetét és pozícióját a SZERVER adja (az API a távolságot és a hihetőséget is ellenőrzi)
local POLICE = { ['police.idcheck'] = true, ['police.fine'] = true, ['police.arrest'] = true, ['police.release'] = true }
B:RegisterRpc('ui.police', function(src, data, reply)
  local a = str(data.action, 40); local t = tonumber(data.targetSrc)
  if not a or not POLICE[a] then return reply({ status = 'REJECTED', error = 'ADAPTER_NOT_ALLOWED' }) end
  local ts = t and B:Session(t); local tp = t and B:Pos(t)
  if not (ts and ts.sid and tp) then return reply({ status = 'REJECTED', error = 'TARGET_NOT_FOUND: a célszemély nincs játékban' }) end
  local d = cleanTable(data.data); d.targetSession = ts.sid; d.targetPos = tp
  B:Action(src, a, d, reply, { nonce = str(data.nonce, 40) })
end)

-- tankolás: a járművet és annak pozícióját a SZERVER határozza meg (a játékos utolsó járműve)
B:RegisterRpc('ui.fuel', function(src, data, reply)
  local ped = GetPlayerPed(src); local veh = ped ~= 0 and GetVehiclePedIsIn(ped, true) or 0
  if veh == 0 then return reply({ status = 'REJECTED', error = 'NO_VEHICLE: nincs jármű a közelben' }) end
  local vid = B:VehicleId(NetworkGetNetworkIdFromEntity(veh))
  if not vid then return reply({ status = 'REJECTED', error = 'NOT_OWN_VEHICLE: csak a saját (NEMESIS-) járművedet tankolhatod' }) end
  local c = GetEntityCoords(veh)
  local d = cleanTable(data.data); d.vehicleId = vid; d.vpos = { x = c.x, y = c.y, z = c.z }
  B:Action(src, 'fuel.buy', d, reply, { nonce = str(data.nonce, 40) })
end)

-- kapcsolati állapot (a kliens NUI ezzel jelzi a megszakadást / helyreállást)
B:RegisterRpc('ui.status', function(_src, _data, reply)
  reply({ status = 'OK', result = { api = ApiOk, error = ApiErr, engine = Info and Info.engine, online = Info and Info.onlinePlayers, checkedAt = InfoAt, serverTime = os.time() } })
end)

-- jogosultság a szakmai felületekhez: a NUI a /auth/me jogosultságait kapja (ui-op 'me'), a végpontok maguk is ellenőriznek
log('betöltve – engedélylistás NUI-adapter aktív')
