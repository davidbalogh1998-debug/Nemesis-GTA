-- NEMESIS – nemesis-robbery-preview (szerver). A döntést az API hozza; ez csak továbbít és a szerveroldali pozíciót csatolja.
local B = exports['nemesis-bridge']
local Run = {}   -- [src] = runId

local function view(src, r)
  local v = r.result
  if v.state and v.state ~= 'ACTIVE' then Run[src] = nil; TriggerClientEvent('nemesis-rob:end', src, v.state, v.outcome); return end
  TriggerClientEvent('nemesis-rob:stage', src, Run[src], v)
end
RegisterNetEvent('nemesis-rob:start', function()
  local src = source
  if Run[src] then return B:Notify(src, 'warn', 'Már folyamatban van egy eseményed.') end
  B:Action(src, 'crime.start', {}, function(r)
    if r.status ~= 'OK' then return B:Notify(src, 'error', (r.error or ''):gsub('^[A-Z_]+: ', '')) end
    Run[src] = r.result.run
    TriggerEvent('nemesis-police:alert', { kind = 'ROBBERY', label = 'Fiktív riasztás – Nagy ABC', pos = B:Pos(src) })
    view(src, r)
  end)
end)
RegisterNetEvent('nemesis-rob:step', function(silent)
  local src = source
  if not Run[src] then return end
  B:Action(src, 'crime.step', { run = Run[src] }, function(r)
    if r.status ~= 'OK' then if not silent then B:Notify(src, 'error', (r.error or ''):gsub('^[A-Z_]+: ', '')) end; return end
    if r.result.puzzle then return TriggerClientEvent('nemesis-rob:puzzle', src, Run[src], r.result) end
    view(src, r)
  end)
end)
RegisterNetEvent('nemesis-rob:guess', function(guess)
  local src = source
  if not Run[src] or type(guess) ~= 'table' or #guess > 8 then return end
  B:Action(src, 'crime.guess', { run = Run[src], guess = guess }, function(r)
    if r.status ~= 'OK' then return B:Notify(src, 'error', (r.error or ''):gsub('^[A-Z_]+: ', '')) end
    local f = r.result; f.guess = guess
    TriggerClientEvent('nemesis-rob:feedback', src, f)
  end, { noPos = false })
end)
RegisterNetEvent('nemesis-rob:submit', function(interactionId, answer)
  local src = source
  if not Run[src] or type(interactionId) ~= 'string' or type(answer) ~= 'table' then return end
  B:Action(src, 'crime.submit', { run = Run[src], interactionId = interactionId, answer = answer }, function(r)
    if r.status ~= 'OK' then return B:Notify(src, 'error', (r.error or ''):gsub('^[A-Z_]+: ', '')) end
    B:Action(src, 'crime.view', { run = Run[src] }, function(r2) if r2.status == 'OK' then view(src, r2) end end, { noPos = true })
  end)
end)
AddEventHandler('nemesis:playerLeft', function(src) Run[src] = nil end)
