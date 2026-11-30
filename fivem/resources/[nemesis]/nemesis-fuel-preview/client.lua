-- NEMESIS – nemesis-fuel-preview (kliens). Csak kérést küld és megjelenít; pénzt, tárgyat, jutalmat nem közöl.
local H = exports['nemesis-hud']
local function nonce() return ('%d%d'):format(GetGameTimer(), math.random(100000, 999999)) end
local function err(r) return (r and r.error or 'Hiba'):gsub('^[A-Z_]+: ', '') end
AddEventHandler('nemesis:interact', function(p)
  if p.kind ~= 'FUEL' then return end
  H:Dialog(p.label .. ' – tankolás', { { name = 'liters', label = 'Liter (üresen hagyva: tele tank)', type = 'number', min = 1 }, { name = 'pay', label = 'Fizetés: B = bankkártya, K = készpénz', value = 'B' } }, 'Tankolás', function(v)
    if not v then return end
    local pay = (tostring(v.pay or 'B'):upper():sub(1, 1) == 'K') and 'CASH' or 'CHECKING'
    TriggerServerEvent('nemesis-fuel:buy', tonumber(v.liters), pay, nonce())
  end)
end)
RegisterNetEvent('nemesis:fuel', function(pct)
  local veh = GetVehiclePedIsIn(PlayerPedId(), true)
  if veh ~= 0 and pct and pct > 0 then SetVehicleUndriveable(veh, false) end
end)
