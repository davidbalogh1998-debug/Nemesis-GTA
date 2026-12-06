-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- NEMESIS-sablon → GTA rendszámtextúra (vehshare.ytd) és rendszámtípus-index (SetVehicleNumberPlateTextIndex).
-- A textúranevek és indexek a FiveM-közösségben dokumentált megfeleltetést követik; VALÓDI KLIENSBEN ELLENŐRIZENDŐ (STATICALLY_VALIDATED).
-- A GTA 6 rendszámtípust tud egyszerre megjeleníteni: a többi NEMESIS-sablon (REGI, IDEIGLENES, EGYEDI, CEGES, MOTOR, TEHER, BUSZ…) a SZEMELY hátteret kapja.
NemesisPlates = {
  SZEMELY = { txd = "vehshare", tex = "plate01", index = 0, file = "plates/SZEMELY.png" },
  TAXI = { txd = "vehshare", tex = "plate02", index = 1, file = "plates/TAXI.png" },
  RENDOR = { txd = "vehshare", tex = "plate03", index = 2, file = "plates/RENDOR.png" },
  MENTO = { txd = "vehshare", tex = "plate04", index = 3, file = "plates/MENTO.png" },
  TUZOLTO = { txd = "vehshare", tex = "plate05", index = 4, file = "plates/TUZOLTO.png" },
  ZOLD = { txd = "vehshare", tex = "yankton_plate", index = 5, file = "plates/ZOLD.png" },
}
NemesisPlateFallback = "SZEMELY"
