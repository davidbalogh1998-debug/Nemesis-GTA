-- NEMESIS – nemesis-bank (kliens). Csak kérést küld és megjelenít; pénzt, tárgyat, jutalmat nem közöl.
local H = exports['nemesis-hud']
local function nonce() return ('%d%d'):format(GetGameTimer(), math.random(100000, 999999)) end
local function err(r) return (r and r.error or 'Hiba'):gsub('^[A-Z_]+: ', '') end
local function amountDialog(title, rpcName)
  H:Dialog(title, { { name = 'amount', label = 'Összeg (NFt)', type = 'number', min = 1 } }, 'Rendben', function(v)
    if not v then return end
    local amt = tostring(math.floor(tonumber(v.amount) or 0))
    exports['nemesis-bridge']:Rpc(rpcName, { amount = amt, nonce = nonce() }, function(r)
      if r.status == 'OK' then H:Notify('success', 'Kész.') else H:Notify('error', err(r)) end
    end)
  end)
end
AddEventHandler('nemesis:interact', function(p)
  if p.kind ~= 'BANK' and p.kind ~= 'ATM' then return end
  local items = { { label = 'Készpénzfelvétel', sub = 'Folyószámláról készpénzbe' }, { label = 'Egyenleg és tételek', sub = 'Mobilbank-nézet' } }
  if p.kind == 'BANK' then table.insert(items, 1, { label = 'Készpénzbefizetés', sub = 'Készpénzből folyószámlára' }) end
  H:Menu(p.label, items, function(i)
    if not i then return end
    local l = items[i].label
    if l == 'Készpénzbefizetés' then amountDialog('Befizetés', 'bank.deposit')
    elseif l == 'Készpénzfelvétel' then amountDialog('Felvétel', 'bank.withdraw')
    else ExecuteCommand('nemesis_telefon') end
  end)
end)
