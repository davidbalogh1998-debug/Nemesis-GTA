-- GENERÁLT FÁJL (world-hu/tools/gen_fivem_world.py) – ne szerkeszd kézzel.
-- A világ a szerver PUBLIKÁLT verziójából jön (hu.world). A kliens nem dönt: csak megjelenít és kérést küld.
-- Dokumentált natívok: AddBlipForCoord, SetBlipSprite, SetBlipColour, AddTextEntry, BeginTextCommandSetBlipName, DrawMarker, IsControlJustReleased.
local World = { version = nil, items = {} }
local blips = {}
local function clearBlips() for _, b in ipairs(blips) do RemoveBlip(b) end; blips = {} end
local function addBlip(it)
  local def = NemesisWorldBlips[it.kind]; if not def then return end
  local b = AddBlipForCoord(it.x + 0.0, it.y + 0.0, it.z + 0.0)
  SetBlipSprite(b, def.sprite); SetBlipColour(b, def.color); SetBlipScale(b, 0.8); SetBlipAsShortRange(b, true)
  local key = 'NMW_' .. it.code:gsub('%-', '_')
  AddTextEntry(key, it.name)
  BeginTextCommandSetBlipName(key); EndTextCommandSetBlipName(b)
  blips[#blips + 1] = b
end
local function refresh()
  exports['nemesis-bridge']:Rpc('hu.world', {}, function(r)
    if not r or r.status ~= 'OK' or not r.result then return end
    World = r.result; clearBlips()
    for _, it in ipairs(World.items or {}) do if it.entity == 'BUILDING' or it.entity == 'PLACE' then addBlip(it) end end
    TriggerEvent('nemesis-world:updated', World)
  end)
end
AddEventHandler('nemesis:sessionReady', refresh)
RegisterNetEvent('nemesis-world:refresh', refresh)
exports('GetWorld', function() return World end)
-- épülethasználat: a szerver ellenőrzi a pozíciót (≤ 8 m), a jogosultságot (nyilvános / személyzeti / szolgálatban) és a nyitvatartást;
-- siker esetén a meglévő modul (bank, tankolás, bolt) saját interakciója nyílik meg – nincs párhuzamos gazdaság.
local KIND_TO_INTERACT = { BANK_UGYINTEZES = 'BANK', ATM = 'ATM', TANKOLAS = 'FUEL', BOLT_PENZTAR = 'SHOP', TAXIALLOMAS = 'TAXI' }
CreateThread(function()
  while true do
    local sleep = 750
    local c = GetEntityCoords(PlayerPedId())
    for _, it in ipairs(World.items or {}) do
      if it.entity == 'POINT' then
        local d = #(vector3(c.x, c.y, c.z) - vector3(it.x, it.y, it.z))
        if d < 25.0 then
          sleep = 0
          DrawMarker(2, it.x, it.y, it.z + 0.4, 0, 0, 0, 0, 0, 0, 0.25, 0.25, 0.25, 201, 162, 39, 160, true, true, 2, false, nil, nil, false)
          if d < NemesisWorldUseRadius and IsControlJustReleased(0, 47) then   -- G
            exports['nemesis-bridge']:Rpc('hu.world.use', { point = it.code }, function(r)
              if r and r.status == 'OK' then
                local k = KIND_TO_INTERACT[r.result.kind]
                if k then TriggerEvent('nemesis:interact', { kind = k, label = it.name, x = it.x, y = it.y, z = it.z, r = 3.0, code = it.catalogPoint }) end
                TriggerEvent('nemesis-world:used', r.result)
              else
                TriggerEvent('nemesis-hud:notify', 'error', (r and r.error and r.error.message) or 'Nem használható.')
              end
            end)
          end
        end
      end
    end
    Wait(sleep)
  end
end)
