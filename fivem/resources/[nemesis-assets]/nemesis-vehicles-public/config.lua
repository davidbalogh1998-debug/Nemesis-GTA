-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- Tömegközlekedés és taxi (NKV, Taxi). ÚJ 3D MODELL NINCS: a "model" egy eredeti GTA V jármű (docs.fivem.net járműlista, 2026-12-06).
-- model = nil: nincs megfelelő eredeti modell (pl. csuklós busz) – a jármű a FiveM-ben NEM érhető el.
NemesisVehiclePacks = NemesisVehiclePacks or {}
NemesisVehiclePacks["nemesis-vehicles-public"] = {
  { code = "VAROSI_BUSZ_12", model = "bus", label = "Kék városi busz (12 m, szóló)", brand = "VARKONY", plate = "BUSZ", unit = "NKV", livery_asset = "HU-LIVERY-VAROSI_BUSZ_12", institution = "NKV" },
  { code = "IKARON_CSUKLOS", model = nil, label = "Csuklós városi busz (18 m)", brand = "VARKONY", plate = "BUSZ", unit = "NKV", livery_asset = "HU-LIVERY-IKARON_CSUKLOS", institution = "NKV" },
  { code = "PANNON_TAXI", model = "taxi", label = "Sárga taxi (Dunara Hibrid)", brand = "DUNARA", plate = "TAXI", unit = "TX", livery_asset = "HU-LIVERY-PANNON_TAXI", institution = "TAXI" },
  { code = "NKV_SZOLGALATI", model = "utillitruck3", label = "Közlekedési szolgálati jármű", brand = "CSEPRA", plate = "KOZUT", unit = "NKV-SZ", livery_asset = "HU-LIVERY-NKV_SZOLGALATI", institution = "NKV" },
}
