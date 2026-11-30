-- NEMESIS – nemesis-vehicles (kliens). Csak kérést küld és megjelenít; pénzt, tárgyat, jutalmat nem közöl.
local H = exports['nemesis-hud']
local function nonce() return ('%d%d'):format(GetGameTimer(), math.random(100000, 999999)) end
local function err(r) return (r and r.error or 'Hiba'):gsub('^[A-Z_]+: ', '') end
AddEventHandler('nemesis:interact', function(p)
  if p.kind == 'DEALER' then
    exports['nemesis-bridge']:Rpc('vehicle.models', {}, function(r)
      if r.status ~= 'OK' then return H:Notify('error', err(r)) end
      local list = r.result.items; local items = {}
      for _, m in ipairs(list) do table.insert(items, { label = m.make .. ' ' .. m.model, sub = m.class, right = ('%s NFt'):format(m.price) }) end
      H:Menu('Pannon Autóház – új járművek', items, function(i)
        if not i then return end
        local m = list[i]
        H:Menu(('%s %s – %s NFt (bankszámláról)'):format(m.make, m.model, m.price), { { label = 'Megveszem', sub = 'Az árat a szerver a katalógusból veszi' }, { label = 'Mégse' } }, function(j)
          if j ~= 1 then return end
          exports['nemesis-bridge']:Rpc('vehicle.buy', { modelCode = m.code, nonce = nonce() }, function(r2)
            if r2.status ~= 'OK' then return H:Notify('error', err(r2)) end
            H:Notify('success', ('Gratulálunk! Rendszám: %s – a telefon Járművek appjában vagy itt veheted ki.'):format(r2.result.plate or ''))
            TriggerEvent('nemesis-vehicles:spawn', r2.result.vehicleId)
          end)
        end)
      end)
    end)
  elseif p.kind == 'GARAGE' or p.kind == 'VEH_SPAWN' then
    H:Menu(p.label, { { label = 'Jármű kihozatala' }, { label = 'Jármű leadása', sub = 'Az utoljára vezetett saját járműved' } }, function(i)
      if i == 2 then return TriggerServerEvent('nemesis-vehicles:store') end
      if i ~= 1 then return end
      exports['nemesis-bridge']:Rpc('vehicle.list', {}, function(r)
        if r.status ~= 'OK' then return H:Notify('error', err(r)) end
        local list = r.result.items; local items = {}
        for _, v in ipairs(list) do table.insert(items, { label = (v.model and v.model.name or '') .. ' · ' .. v.plate, sub = ('üzemanyag %d%%%s'):format(math.floor(v.fuelPct or 0), v.out and ' · kint van' or ''), right = v.gtaModel or '' }) end
        H:Menu('Járműveim', items, function(j) if j then TriggerEvent('nemesis-vehicles:spawn', list[j].id) end end)
      end)
    end)
  end
end)
AddEventHandler('nemesis-vehicles:spawn', function(id) TriggerServerEvent('nemesis-vehicles:spawn', id) end)
RegisterNetEvent('nemesis-vehicles:out', function(_net, v) TriggerEvent('nemesis:fuel', v.fuelPct) end)
