-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- Az eszközök engedélyezett állapota a szerveren (Asset Engine) dől el; a kliens csak lekérdez és tiszteletben tartja.
local disabled = {}
local function refresh()
  exports['nemesis-bridge']:Rpc('hu.assets', {}, function(r)
    if not r or r.status ~= 'OK' or not r.result then return end
    disabled = {}
    for _, a in ipairs(r.result.assets or {}) do if not a.enabled then disabled[a.id] = true end end
    TriggerEvent('nemesis-assets:updated')
  end)
end
AddEventHandler('nemesis:sessionReady', refresh)
RegisterNetEvent('nemesis-assets:refresh', refresh)
exports('IsAssetEnabled', function(id) return id ~= nil and not disabled[id] end)
exports('Refresh', refresh)
