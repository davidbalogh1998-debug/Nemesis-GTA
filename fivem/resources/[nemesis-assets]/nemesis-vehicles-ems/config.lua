-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- NMSZ mentőszolgálati járművek. ÚJ 3D MODELL NINCS: a "model" egy eredeti GTA V jármű (docs.fivem.net járműlista, 2026-12-06).
-- model = nil: nincs megfelelő eredeti modell (pl. csuklós busz) – a jármű a FiveM-ben NEM érhető el.
NemesisVehiclePacks = NemesisVehiclePacks or {}
NemesisVehiclePacks["nemesis-vehicles-ems"] = {
  { code = "MENTO_ALFOLD", model = "ambulance", label = "Mentőautó", brand = "CSEPRA", plate = "MENTO", unit = "NMSZ-M", livery_asset = "HU-LIVERY-MENTO_ALFOLD", institution = "NMSZ" },
  { code = "MENTO_ESETKOCSI", model = "lguard", label = "Esetkocsi", brand = "BAKOR", plate = "MENTO", unit = "NMSZ-E", livery_asset = "HU-LIVERY-MENTO_ESETKOCSI", institution = "NMSZ" },
  { code = "MENTO_BETEGSZALLITO", model = "minivan", label = "Betegszállító", brand = "CSEPRA", plate = "MENTO", unit = "NMSZ-B", livery_asset = "HU-LIVERY-MENTO_BETEGSZALLITO", institution = "NMSZ" },
  { code = "MENTO_ORVOSI", model = "granger", label = "Mentőorvosi jármű", brand = "BAKOR", plate = "MENTO", unit = "NMSZ-O", livery_asset = "HU-LIVERY-MENTO_ORVOSI", institution = "NMSZ" },
}
