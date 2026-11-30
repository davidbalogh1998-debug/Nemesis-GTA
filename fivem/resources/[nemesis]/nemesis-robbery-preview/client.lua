-- NEMESIS – nemesis-robbery-preview (kliens). Csak kérést küld és megjelenít; pénzt, tárgyat, jutalmat, teljesítést nem közöl.
local H = exports['nemesis-hud']
local function nonce() return ('%d%d'):format(GetGameTimer(), math.random(100000, 999999)) end
local function err(r) return ((r and r.error or 'Hiba'):gsub('^[A-Z_]+: ', '')) end
local State = nil
AddEventHandler('nemesis:interact', function(p)
  if p.kind ~= 'ROBBERY' then return end
  H:Menu('Fiktív esemény – kassza', { { label = 'Esemény indítása', sub = 'Videojátékos kódfejtő fejtörő. A rendőrség riasztást kaphat.' }, { label = 'Mégse' } }, function(i)
    if i == 1 then TriggerServerEvent('nemesis-rob:start') end
  end)
end)
RegisterNetEvent('nemesis-rob:stage', function(run, v)
  State = v.stage and v.stage.code
  if State == 'ERKEZES' then TriggerServerEvent('nemesis-rob:step')
  elseif State == 'KASSZA' then H:Notify('info', 'Kassza: a kódfejtő fejtörő indul.'); TriggerServerEvent('nemesis-rob:step')
  elseif State == 'MENEKULES' then H:Notify('warn', 'Menekülj el legalább 150 m-re a helyszíntől!') end
end)
RegisterNetEvent('nemesis-rob:puzzle', function(run, res)
  local len = (res.puzzle and (res.puzzle.length or res.puzzle.len)) or 4
  H:Puzzle(len, 20000, function(op, guess)
    if op == 'guess' then TriggerServerEvent('nemesis-rob:guess', guess)
    elseif op == 'submit' then TriggerServerEvent('nemesis-rob:submit', res.interaction.id, guess) end
  end)
end)
RegisterNetEvent('nemesis-rob:feedback', function(f) H:PuzzleFeedback(f) end)
RegisterNetEvent('nemesis-rob:end', function(state, outcome)
  State = nil
  H:Notify(state == 'SUCCEEDED' and 'success' or 'warn', ('Az esemény lezárult: %s'):format(tostring(state)))
end)
-- menekülés: 5 mp-enként a SZERVER méri a távolságot (a kliens nem jelenti)
CreateThread(function()
  while true do
    Wait(5000)
    if State == 'MENEKULES' then TriggerServerEvent('nemesis-rob:step', true) end
  end
end)
