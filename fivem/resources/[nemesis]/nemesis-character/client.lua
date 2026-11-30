-- NEMESIS – nemesis-character (kliens). Csak kérést küld és megjelenít; pénzt, tárgyat, jutalmat nem közöl.
local H = exports['nemesis-hud']
-- a FiveM alap spawnmanagerének automatikus spawnja kikapcsolva: a NEMESIS dönti el, hol és milyen karakterrel jelensz meg
AddEventHandler('onClientMapStart', function() exports.spawnmanager:setAutoSpawn(false) end)
CreateThread(function() exports.spawnmanager:setAutoSpawn(false) end)

RegisterNetEvent('nemesis:characters', function(list, account)
  ShutdownLoadingScreen(); ShutdownLoadingScreenNui()
  DoScreenFadeIn(500)
  H:ShowChars(list, account)
end)

RegisterNetEvent('nemesis:spawn', function(d)
  local model = (d.character.gender == 'NO') and GetHashKey('a_f_y_business_02') or GetHashKey('a_m_y_business_03')
  local s = d.spawn
  exports.spawnmanager:spawnPlayer({ x = s.x, y = s.y, z = s.z, heading = s.h or 0.0, model = model, skipFade = false }, function()
    H:HideChars()
    H:SetWho(('%s · %s'):format(d.character.name, d.character.id))
    TriggerEvent('nemesis:hudState', d.state)
    TriggerEvent('nemesis:spawned', d)
    H:Notify('success', ('Üdv újra, %s! (F1: telefon · I: táska · E: interakció)'):format(d.character.name))
  end)
end)
