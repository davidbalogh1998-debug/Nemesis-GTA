-- NEMESIS – nemesis-inventory (kliens). Csak kérést küld és megjelenít; pénzt, tárgyat, jutalmat nem közöl.
local H = exports['nemesis-hud']
local function nonce() return ('%d%d'):format(GetGameTimer(), math.random(100000, 999999)) end
local function err(r) return (r and r.error or 'Hiba'):gsub('^[A-Z_]+: ', '') end
AddEventHandler('nemesis:interact', function(p)
  if p.kind ~= 'GROCERY' then return end
  exports['nemesis-bridge']:Rpc('shop.list', {}, function(r)
    if r.status ~= 'OK' then return H:Notify('error', err(r)) end
    local list = r.result.items
    local items = {}
    for _, it in ipairs(list) do table.insert(items, { label = it.name, sub = it.category, right = ('%s NFt'):format(it.base_price) }) end
    H:Menu(p.label, items, function(i)
      if not i then return end
      local it = list[i]
      H:Dialog(it.name, { { name = 'quantity', label = 'Darab (1–10)', type = 'number', min = 1, max = 10, value = 1 }, { name = 'pay', label = 'Fizetés: K = készpénz, B = bankkártya', value = 'K' } }, 'Megveszem', function(v)
        if not v then return end
        local pay = (tostring(v.pay or 'K'):upper():sub(1, 1) == 'B') and 'CHECKING' or 'CASH'
        exports['nemesis-bridge']:Rpc('shop.buy', { itemCode = it.code, quantity = tonumber(v.quantity) or 1, payFrom = pay, nonce = nonce() }, function(r2)
          if r2.status == 'OK' then H:Notify('success', ('Megvetted: %s'):format(it.name)) else H:Notify('error', err(r2)) end
        end)
      end)
    end)
  end)
end)
