-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- Dokumentált natívok: GetDisplayNameFromVehicleModel, AddTextEntry. Az eredeti játékfájlokat NEM írja felül (futásidejű szövegbejegyzés).
CreateThread(function()
  local n = 0
  for model, label in pairs(NemesisVehicleLabels) do
    local hash = GetHashKey(model)
    if IsModelInCdimage(hash) then
      local key = GetDisplayNameFromVehicleModel(hash)
      if key and key ~= '' and key ~= 'CARNOTFOUND' then AddTextEntry(key, label); n = n + 1 end
    end
  end
  print(('[nemesis-vehicle-localization] %d magyar járműnév regisztrálva'):format(n))
end)
