-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- NRSZ rendőrségi járművek. ÚJ 3D MODELL NINCS: a "model" egy eredeti GTA V jármű (docs.fivem.net járműlista, 2026-12-06).
-- model = nil: nincs megfelelő eredeti modell (pl. csuklós busz) – a jármű a FiveM-ben NEM érhető el.
NemesisVehiclePacks = NemesisVehiclePacks or {}
NemesisVehiclePacks["nemesis-vehicles-police"] = {
  { code = "RENDOR_JAROR", model = "police", label = "Járőrautó (Dunara Hargita alap)", brand = "DUNARA", plate = "RENDOR", unit = "NRSZ-J", livery_asset = "HU-LIVERY-RENDOR_JAROR", institution = "NRSZ" },
  { code = "RENDOR_KOZLEKEDES", model = "police2", label = "Közlekedésrendészeti autó", brand = "PANNOR", plate = "RENDOR", unit = "NRSZ-K", livery_asset = "HU-LIVERY-RENDOR_KOZLEKEDES", institution = "NRSZ" },
  { code = "RENDOR_JELOLETLEN", model = "police4", label = "Jelöletlen szolgálati autó", brand = "PANNOR", plate = "SZEMELY", unit = "NRSZ-X", livery_asset = "HU-LIVERY-RENDOR_JELOLETLEN", institution = "NRSZ" },
  { code = "RENDOR_TISZA", model = "sheriff2", label = "Rendőrségi terepjáró (Bakor Terra)", brand = "BAKOR", plate = "RENDOR", unit = "NRSZ-T", livery_asset = "HU-LIVERY-RENDOR_TISZA", institution = "NRSZ" },
  { code = "RENDOR_MOTOR", model = "policeb", label = "Rendőrségi motor", brand = "TURVEX", plate = "RENDOR", unit = "NRSZ-M", livery_asset = "HU-LIVERY-RENDOR_MOTOR", institution = "NRSZ" },
  { code = "RENDOR_KULONLEGES", model = "riot", label = "Különleges egység szállítójárműve", brand = "RADON", plate = "RENDOR", unit = "NRSZ-KE", livery_asset = "HU-LIVERY-RENDOR_KULONLEGES", institution = "NRSZ" },
}
