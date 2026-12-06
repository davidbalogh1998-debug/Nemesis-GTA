-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- Ruhadarab-összeállítás az alapjáték freemode ruhatárából: { component = drawable/texture } párok (SetPedComponentVariation).
-- HIÁNYZÓ RÉSZ: a pontos drawable/texture azonosítók NINCSENEK megadva (male/female = nil, verified = false), mert ellenőrizetlen
-- azonosítót nem adunk meg. Felvétel: fejlesztői szerveren /nemesis_outfit_capture <item> (a nemesis-dev-showroom része),
-- majd a kimenetet ide kell másolni és verified = true-ra állítani VALÓDI KLIENSBEN végzett ellenőrzés után.
-- Magyar felirat a ruhán: saját YTD-textúrát igényel (BLOCKED_BY_TOOLS) – a tervlapok: assets-hu/uniforms/*/design.svg
NemesisWear = NemesisWear or {}
NemesisWear["EGYENRUHA_RENDOR"] = { item = "EGYENRUHA_RENDOR", label = "Rendőrségi járőr egyenruha", role = "Rendőrségi járőr", asset = "HU-UNIFORM-EGYENRUHA_RENDOR", male = nil, female = nil, verified = false }
NemesisWear["EGYENRUHA_KOZLEKEDES"] = { item = "EGYENRUHA_KOZLEKEDES", label = "Közlekedésrendészeti egyenruha", role = "Közlekedésrendészet", asset = "HU-UNIFORM-EGYENRUHA_KOZLEKEDES", male = nil, female = nil, verified = false }
NemesisWear["EGYENRUHA_NYOMOZO"] = { item = "EGYENRUHA_NYOMOZO", label = "Nyomozói mellény és igazolványtartó", role = "Nyomozó", asset = "HU-UNIFORM-EGYENRUHA_NYOMOZO", male = nil, female = nil, verified = false }
NemesisWear["EGYENRUHA_KULONLEGES"] = { item = "EGYENRUHA_KULONLEGES", label = "Különleges egység bevetési ruházat", role = "Különleges egység", asset = "HU-UNIFORM-EGYENRUHA_KULONLEGES", male = nil, female = nil, verified = false }
NemesisWear["EGYENRUHA_MENTOS"] = { item = "EGYENRUHA_MENTOS", label = "Mentős egyenruha", role = "Mentős", asset = "HU-UNIFORM-EGYENRUHA_MENTOS", male = nil, female = nil, verified = false }
NemesisWear["EGYENRUHA_ORVOS"] = { item = "EGYENRUHA_ORVOS", label = "Orvosi köpeny", role = "Orvos", asset = "HU-UNIFORM-EGYENRUHA_ORVOS", male = nil, female = nil, verified = false }
NemesisWear["EGYENRUHA_TUZOLTO"] = { item = "EGYENRUHA_TUZOLTO", label = "Tűzoltó védőruha", role = "Tűzoltó", asset = "HU-UNIFORM-EGYENRUHA_TUZOLTO", male = nil, female = nil, verified = false }
NemesisWear["EGYENRUHA_BORTONOR"] = { item = "EGYENRUHA_BORTONOR", label = "Börtönőri egyenruha", role = "Börtönőr", asset = "HU-UNIFORM-EGYENRUHA_BORTONOR", male = nil, female = nil, verified = false }
NemesisWear["RABRUHA"] = { item = "RABRUHA", label = "Fogvatartotti ruházat", role = "Fogvatartott", asset = "HU-UNIFORM-RABRUHA", male = nil, female = nil, verified = false }
