-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- Közút, autómentés, hulladék, futár, építőipar, mezőgazdaság. ÚJ 3D MODELL NINCS: a "model" egy eredeti GTA V jármű (docs.fivem.net járműlista, 2026-12-06).
-- model = nil: nincs megfelelő eredeti modell (pl. csuklós busz) – a jármű a FiveM-ben NEM érhető el.
NemesisVehiclePacks = NemesisVehiclePacks or {}
NemesisVehiclePacks["nemesis-vehicles-industrial"] = {
  { code = "KOZUT_SEPRO", model = "utillitruck", label = "Közútkezelő szolgálati teherautó", brand = "CSEPRA", plate = "KOZUT", unit = "NKK", livery_asset = "HU-LIVERY-KOZUT_SEPRO", institution = "NKK" },
  { code = "AUTOMENTO", model = "towtruck", label = "Autómentő", brand = "RADON", plate = "TEHER", unit = "MENTO-A", livery_asset = "HU-LIVERY-AUTOMENTO", institution = nil },
  { code = "HULLADEK", model = "trash", label = "Hulladékgyűjtő", brand = "RADON", plate = "KOZUT", unit = "HULL", livery_asset = "HU-LIVERY-HULLADEK", institution = "NKK" },
  { code = "FUTAR", model = "boxville2", label = "Futárszolgálati furgon", brand = "CSEPRA", plate = "TEHER", unit = "FUT", livery_asset = "HU-LIVERY-FUTAR", institution = nil },
  { code = "EPITO_MIXER", model = "mixer", label = "Betonmixer", brand = "RADON", plate = "EPITOIPARI", unit = "EPI", livery_asset = "HU-LIVERY-EPITO_MIXER", institution = nil },
  { code = "EPITO_KOTRO", model = "bulldozer", label = "Lánctalpas tológép", brand = "CSEPRA", plate = "EPITOIPARI", unit = "EPI", livery_asset = "HU-LIVERY-EPITO_KOTRO", institution = nil },
  { code = "MEZO_TRAKTOR", model = "tractor2", label = "Mezőgazdasági traktor", brand = "CSEPRA", plate = "MEZOGAZDASAGI", unit = "MEZO", livery_asset = "HU-LIVERY-MEZO_TRAKTOR", institution = nil },
}
