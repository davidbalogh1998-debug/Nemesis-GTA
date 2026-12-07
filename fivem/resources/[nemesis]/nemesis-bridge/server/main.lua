-- NEMESIS – nemesis-bridge (szerver)
-- Minden NEMESIS-adat a Core Engine API-ból jön, HMAC-aláírt szerver–szerver kéréssel. A játékos kliense SOHA nem kap
-- adatbázis-hozzáférést, API-kulcsot vagy titkot. A pozíciót mindig a szerver olvassa ki (OneSync), nem a kliens közli.

local API = GetConvar('nemesis_api_url', 'http://127.0.0.1:3000/api')
local KEY = GetConvar('nemesis_bridge_key', '')
local SECRET = GetConvar('nemesis_bridge_secret', '')
local DEBUG = GetConvar('nemesis_debug', '0') == '1'
local SIGNKEY = SECRET ~= '' and NemesisCrypto.sha256hex(SECRET) or nil

Sessions = {}      -- [src] = { sid, cid, name, charName }
local LastPos = {}  -- [src] = { x, y, z, h }
local OwnVeh = {}   -- [netId] = vehicleId (a NEMESIS-járműazonosító; a kiadást az API engedélyezte)
local Rpc = {}      -- [név] = function(src, data, reply)
local Rate = {}     -- [src] = { t, n }
Catalog = nil

local function log(...) if DEBUG then print(('^5[NEMESIS]^7 %s'):format(table.concat({ ... }, ' '))) end end
local function warn(...) print(('^3[NEMESIS] %s^7'):format(table.concat({ ... }, ' '))) end

if KEY == '' or SECRET == '' then
  warn('HIÁNYZIK a nemesis_bridge_key / nemesis_bridge_secret convar (nemesis.cfg). A NEMESIS-adapter nem tud csatlakozni.')
end
if not GetConvar('onesync', 'off'):find('on') and GetConvar('onesync', 'off') ~= 'legacy' then
  warn('A OneSync nincs bekapcsolva (set onesync on). Szerveroldali pozícióellenőrzés nélkül a NEMESIS nem fogadja el a műveleteket.')
end

--- aláírt kérés az API felé: cb(ok, data, errCode)
-- CORE 12.1: egyedi, egyszer használatos _nonce minden kérésben (az aláírás része – visszajátszás ellen; a szerver 330 mp-ig megjegyzi)
local NONCE_ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
local nonceSeq = 0
math.randomseed(os.time() + (GetGameTimer and GetGameTimer() or 0))
local function newNonce()
  nonceSeq = nonceSeq + 1
  local t = { tostring(os.time()), '-', tostring(nonceSeq), '-' }
  for _ = 1, 16 do local i = math.random(1, #NONCE_ABC); t[#t + 1] = NONCE_ABC:sub(i, i) end
  return table.concat(t)
end

function NemesisApi(path, body, cb)
  if not SIGNKEY then return cb(false, nil, 'NO_SECRET') end
  body = body or {}
  if type(body) == 'table' and body._nonce == nil then body._nonce = newNonce() end
  local raw = json.encode(body)
  local ts = tostring(os.time())
  local sig = NemesisCrypto.hmacHex(SIGNKEY, ts .. '.' .. raw)
  local t0 = GetGameTimer()
  PerformHttpRequest(API .. '/fivem/v1/' .. path, function(code, text, _headers, err)
    local data = nil
    if text and text ~= '' then local okj, d = pcall(json.decode, text); if okj then data = d end end
    log(('%s %s → %s (%d ms)'):format('POST', path, tostring(code), GetGameTimer() - t0))
    if code == 200 then return cb(true, data) end
    local c = (data and (data.code or (data.error and data.error.code))) or ('HTTP_' .. tostring(code))
    if code == 0 or code == nil then c = 'API_UNREACHABLE'; warn('Az API nem érhető el: ' .. API .. ' (' .. tostring(err) .. ')') end
    cb(false, data, c)
  end, 'POST', raw, { ['Content-Type'] = 'application/json', ['X-Bridge-Key'] = KEY, ['X-Bridge-Timestamp'] = ts, ['X-Bridge-Signature'] = sig })
end

local function license(src)
  local id = GetPlayerIdentifierByType(src, 'license') or GetPlayerIdentifierByType(src, 'license2')
  return id
end

--- szerveroldali pozíció (OneSync): GetEntityCoords a játékos pedjén – a kliens nem adhatja meg
function NemesisPos(src)
  local ped = GetPlayerPed(src)
  if not ped or ped == 0 or not DoesEntityExist(ped) then return LastPos[src] end
  local c = GetEntityCoords(ped)
  local p = { x = c.x + 0.0, y = c.y + 0.0, z = c.z + 0.0, h = GetEntityHeading(ped) + 0.0 }
  LastPos[src] = p
  return p
end

function NemesisNotify(src, kind, text) TriggerClientEvent('nemesis:notify', src, kind or 'info', text) end

-- ===================== csatlakozás: whitelist + fiókpárosítás (Adaptive Card) =====================
local function pairCard(err)
  return json.encode({
    type = 'AdaptiveCard', version = '1.3', ['$schema'] = 'http://adaptivecards.io/schemas/adaptive-card.json',
    body = {
      { type = 'TextBlock', text = 'NEMESIS RP – fiókpárosítás', weight = 'Bolder', size = 'Large', color = 'Warning' },
      { type = 'TextBlock', wrap = true, text = 'A FiveM-fiókod még nincs NEMESIS-fiókhoz kötve. Jelentkezz be a NEMESIS weboldalán, nyisd meg: Fiók → FiveM-párosítás, és kérj egy kódot (5 percig érvényes, egyszer használható).' },
      { type = 'Input.Text', id = 'code', placeholder = 'Párosítókód, pl. AB3D-7KQ2', maxLength = 12 },
      { type = 'TextBlock', text = err or '', color = 'Attention', wrap = true },
    },
    actions = {
      { type = 'Action.Submit', title = 'Párosítás', data = { action = 'pair' } },
      { type = 'Action.Submit', title = 'Kilépés', data = { action = 'quit' } },
    },
  })
end

AddEventHandler('playerConnecting', function(name, _setKick, deferrals)
  local src = source
  deferrals.defer()
  Wait(0)
  deferrals.update('NEMESIS: fiók ellenőrzése…')
  local ident = license(src)
  if not ident then return deferrals.done('NEMESIS: nem található Rockstar/FiveM license-azonosító. Indítsd újra a FiveM-et bejelentkezve.') end
  NemesisApi('connect', { identifier = ident, probe = true }, function(ok, data, code)
    if not ok then
      local msg = (data and data.message) or code
      return deferrals.done('NEMESIS: ' .. tostring(msg))
    end
    if data.status == 'LINKED' then log('csatlakozik:', name, data.account); return deferrals.done() end
    -- párosítás kártyával (legfeljebb 3 próbálkozás itt; az API 15 percre zárol 5 hibás kód után)
    local tries = 0
    local function ask(err)
      deferrals.presentCard(pairCard(err), function(d, _raw)
        if not d or d.action ~= 'pair' then return deferrals.done('NEMESIS: párosítás megszakítva.') end
        tries = tries + 1
        NemesisApi('pair', { identifier = ident, code = tostring(d.code or ''), src = 0, open = false }, function(ok2, r2, code2)
          if ok2 then log('párosítva:', name, r2.account); return deferrals.done() end
          local m = (r2 and r2.message) or code2
          if code2 == 'PAIR_LOCKED' or code2 == 'IDENTIFIER_LINKED' or code2 == 'NOT_WHITELISTED' or code2 == 'BANNED' or tries >= 3 then return deferrals.done('NEMESIS: ' .. tostring(m)) end
          ask(tostring(m))
        end)
      end)
    end
    ask('')
  end)
end)

-- ===================== munkamenet =====================
local function openSession(src, cb)
  local ident = license(src)
  if not ident then return DropPlayer(src, 'NEMESIS: hiányzó license-azonosító') end
  NemesisApi('connect', { identifier = ident, src = src, name = GetPlayerName(src) }, function(ok, data, code)
    if not ok or data.status ~= 'OK' then
      DropPlayer(src, 'NEMESIS: ' .. tostring((data and data.message) or code))
      return
    end
    Sessions[src] = { sid = data.sessionId, account = data.account }
    cb(data)
  end)
end

RegisterNetEvent('nemesis-bridge:ready', function()
  local src = source
  if Catalog then TriggerClientEvent('nemesis:catalog', src, Catalog) end
  local s = Sessions[src]
  if s and s.cid then return end   -- már játékban: nem nyitunk újat
  openSession(src, function(data) TriggerClientEvent('nemesis:characters', src, data.characters, data.account) end)
end)

RegisterNetEvent('nemesis-bridge:select', function(characterId)
  local src = source
  local s = Sessions[src]
  if not s or s.cid then return end
  if type(characterId) ~= 'string' or #characterId > 40 then return end
  NemesisApi('select', { sessionId = s.sid, characterId = characterId }, function(ok, data, code)
    if not ok then return NemesisNotify(src, 'error', (data and data.message) or code) end
    s.cid = data.character.id; s.charName = data.character.name
    Player(src).state:set('nemesisChar', data.character.id, true)
    TriggerClientEvent('nemesis:spawn', src, data)
    log('spawn:', GetPlayerName(src), data.character.name)
  end)
end)

AddEventHandler('playerDropped', function(reason)
  local src = source
  local s = Sessions[src]
  if not s then return end
  local pos = LastPos[src]
  NemesisApi('end', { sessionId = s.sid, pos = pos, reason = 'DROPPED: ' .. tostring(reason):sub(1, 40) }, function() end)
  for net, _ in pairs(OwnVeh) do
    local e = NetworkGetEntityFromNetworkId(net)
    if e ~= 0 and DoesEntityExist(e) and Entity(e).state.nemesisOwnerSrc == src then DeleteEntity(e); OwnVeh[net] = nil end
  end
  TriggerEvent('nemesis:playerLeft', src)
  Sessions[src] = nil; LastPos[src] = nil; Rate[src] = nil
end)

-- szívverés 15 mp-enként: szerveroldali pozíció + a kiadott saját jármű (üzemanyag-fogyasztást a szerver számol)
CreateThread(function()
  while true do
    Wait(15000)
    for src, s in pairs(Sessions) do
      if s.cid then
        local pos = NemesisPos(src)
        local veh = nil
        local ped = GetPlayerPed(src)
        if ped and ped ~= 0 then
          local v = GetVehiclePedIsIn(ped, false)
          if v ~= 0 and GetPedInVehicleSeat(v, -1) == ped then
            local net = NetworkGetNetworkIdFromEntity(v)
            if OwnVeh[net] then veh = { id = OwnVeh[net] } end
          end
        end
        NemesisApi('heartbeat', { sessionId = s.sid, pos = pos, vehicle = veh }, function(ok, data, code)
          if not ok then
            if code == 'SESSION_ENDED' or code == 'SESSION_FOREIGN' then DropPlayer(src, 'NEMESIS: a munkamenet lezárult – csatlakozz újra.') end
            return
          end
          TriggerClientEvent('nemesis:hud', src, data.state, data.vehicleFuelPct)
        end)
      end
    end
  end
end)

-- ===================== műveletek (más NEMESIS-erőforrások ezen át hívnak) =====================
local function rateOk(src)
  local now = GetGameTimer(); local r = Rate[src]
  if not r or now - r.t > 3000 then Rate[src] = { t = now, n = 1 }; return true end
  r.n = r.n + 1
  return r.n <= 12
end

--- exports['nemesis-bridge']:Action(src, action, data, cb, opts)
--- opts.nonce: kliens által adott ismétlésazonosító (azonos nonce = azonos művelet, nincs dupla teljesítés)
local seq = 0
function NemesisAction(src, action, data, cb, opts)
  cb = cb or function() end
  local s = Sessions[src]
  if not s or not s.cid then return cb({ status = 'REJECTED', error = 'NO_SESSION: nincs aktív karakter' }) end
  if not rateOk(src) then return cb({ status = 'REJECTED', error = 'RATE_LIMIT: túl sok kérés' }) end
  seq = seq + 1
  local nonce = opts and opts.nonce
  local actionId
  if type(nonce) == 'string' and nonce:match('^[%w_-]+$') and #nonce >= 6 and #nonce <= 40 then actionId = ('n:%s:%s'):format(s.sid:sub(1, 8), nonce)
  else actionId = ('a:%s:%d:%d:%d'):format(s.sid:sub(1, 8), os.time(), GetGameTimer(), seq) end
  local body = { sessionId = s.sid, actionId = actionId, action = action, data = data or {} }
  if not (opts and opts.noPos) then body.pos = NemesisPos(src) end
  NemesisApi('action', body, function(ok, res, code)
    if not ok then return cb({ status = 'REJECTED', error = tostring((res and res.message) or code) }) end
    if res.status ~= 'OK' then log('elutasítva:', action, tostring(res.error)) end
    cb(res)
  end)
end

function NemesisRegisterRpc(name, fn) Rpc[name] = fn end
function NemesisSession(src) return Sessions[src] end
function NemesisRegisterVehicle(netId, vehicleId, ownerSrc)
  OwnVeh[netId] = vehicleId
  local e = NetworkGetEntityFromNetworkId(netId)
  if e ~= 0 then Entity(e).state:set('nemesisOwnerSrc', ownerSrc, false) end
end
function NemesisUnregisterVehicle(netId) OwnVeh[netId] = nil end
function NemesisVehicleId(netId) return OwnVeh[netId] end
function NemesisSrcBySession(sid) for src, s in pairs(Sessions) do if s.sid == sid then return src end end end

exports('Api', NemesisApi)
exports('Action', NemesisAction)
exports('Pos', NemesisPos)
exports('Notify', NemesisNotify)
exports('Session', NemesisSession)
exports('RegisterRpc', NemesisRegisterRpc)
exports('RegisterVehicle', NemesisRegisterVehicle)
exports('UnregisterVehicle', NemesisUnregisterVehicle)
exports('VehicleId', NemesisVehicleId)
exports('Catalog', function() return Catalog end)

-- általános RPC a NUI felől: a kliens csak a regisztrált nevet és adatot küldi; a döntés a szerveren/API-n születik
RegisterNetEvent('nemesis:rpc', function(reqId, name, data)
  local src = source
  if type(reqId) ~= 'number' or type(name) ~= 'string' then return end
  local fn = Rpc[name]
  local function reply(res) TriggerClientEvent('nemesis:rpc:res', src, reqId, res) end
  if not fn then return reply({ status = 'REJECTED', error = 'UNKNOWN_RPC' }) end
  if type(data) ~= 'table' then data = {} end
  local okc, err = pcall(fn, src, data, reply)
  if not okc then warn('RPC hiba (' .. name .. '): ' .. tostring(err)); reply({ status = 'REJECTED', error = 'SERVER_ERROR' }) end
end)

-- kalibrációs segéd: a SZERVER által látott pozíció (a katalógus javításához)
RegisterCommand('nmpos', function(src)
  if src == 0 then return end
  local p = NemesisPos(src)
  if not p then return end
  local line = ('{ x = %.2f, y = %.2f, z = %.2f, h = %.1f }'):format(p.x, p.y, p.z, p.h)
  print(('[NEMESIS] /nmpos %s: %s'):format(GetPlayerName(src), line))
  NemesisNotify(src, 'info', 'Szerveroldali pozíció: ' .. line)
end, false)

-- katalógus betöltése indításkor (blipek, pontok) – a döntést mindig az API hozza
CreateThread(function()
  Wait(1000)
  local function load()
    NemesisApi('info', {}, function(ok, data, code)
      if ok then Catalog = data; TriggerClientEvent('nemesis:catalog', -1, Catalog); print('^2[NEMESIS] Kapcsolat az API-val rendben – katalógus betöltve.^7')
      else warn('Az API-kapcsolat nem sikerült: ' .. tostring(code) .. ' – újrapróbálás 15 mp múlva.'); SetTimeout(15000, load) end
    end)
  end
  load()
end)
