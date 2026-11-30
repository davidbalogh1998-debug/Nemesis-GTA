-- NEMESIS – nemesis-bridge (kliens): csak jelez a szervernek, hogy betöltött. Adatot, titkot nem tárol.
local rpcSeq, rpcCb = 0, {}

CreateThread(function()
  while not NetworkIsPlayerActive(PlayerId()) do Wait(200) end
  Wait(500)
  TriggerServerEvent('nemesis-bridge:ready')
end)

--- kliensoldali RPC-hívás a szerver felé (a szerver dönt; a kliens csak kérést küld)
function NemesisRpc(name, data, cb)
  rpcSeq = rpcSeq + 1
  rpcCb[rpcSeq] = cb
  TriggerServerEvent('nemesis:rpc', rpcSeq, name, data or {})
end
RegisterNetEvent('nemesis:rpc:res', function(id, res)
  local cb = rpcCb[id]; rpcCb[id] = nil
  if cb then cb(res) end
end)
exports('Rpc', NemesisRpc)
