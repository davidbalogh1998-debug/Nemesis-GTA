-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- A csomag járműveinek magyar megnevezését a nemesis-vehicle-localization regisztrálja; itt csak az elérhetőség-ellenőrzés fut.
CreateThread(function()
  Wait(5000)
  for _, v in ipairs(NemesisVehiclePacks["nemesis-vehicles-industrial"] or {}) do
    if v.model and not IsModelInCdimage(GetHashKey(v.model)) then
      print(('[nemesis-vehicles-industrial] HIÁNYZÓ MODELL a játékbuildben: %s (%s)'):format(v.model, v.code))
    end
  end
end)
exports('List', function() return NemesisVehiclePacks["nemesis-vehicles-industrial"] end)
