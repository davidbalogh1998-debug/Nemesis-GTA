-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- Dokumentált natívok: CreateRuntimeTxd, CreateRuntimeTextureFromImage, AddReplaceTexture, SetVehicleNumberPlateTextIndex.
-- Az eredeti játékfájlokat nem módosítja: futásidejű textúracsere, a resource leállításakor RemoveReplaceTexture.
local txd = CreateRuntimeTxd('nemesis_plates')
local applied = {}
CreateThread(function()
  for code, p in pairs(NemesisPlates) do
    if exports['nemesis-assets-core']:IsAssetEnabled('HU-PLATE-' .. code) then
      CreateRuntimeTextureFromImage(txd, code, p.file)
      AddReplaceTexture(p.txd, p.tex, 'nemesis_plates', code)
      applied[#applied + 1] = p
    end
  end
end)
AddEventHandler('onResourceStop', function(res)
  if res ~= GetCurrentResourceName() then return end
  for _, p in ipairs(applied) do RemoveReplaceTexture(p.txd, p.tex) end
end)
-- a szerver (nemesis-vehicles) a sablont küldi; a szöveget a játék rajzolja, a rendszám szövegét CSAK a szerver adja
exports('ApplyTemplate', function(veh, template)
  local p = NemesisPlates[template] or NemesisPlates[NemesisPlateFallback]
  if DoesEntityExist(veh) and p then SetVehicleNumberPlateTextIndex(veh, p.index) end
end)
