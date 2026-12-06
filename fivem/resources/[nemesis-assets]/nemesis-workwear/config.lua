-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.
-- Ruhadarab-összeállítás az alapjáték freemode ruhatárából: { component = drawable/texture } párok (SetPedComponentVariation).
-- HIÁNYZÓ RÉSZ: a pontos drawable/texture azonosítók NINCSENEK megadva (male/female = nil, verified = false), mert ellenőrizetlen
-- azonosítót nem adunk meg. Felvétel: fejlesztői szerveren /nemesis_outfit_capture <item> (a nemesis-dev-showroom része),
-- majd a kimenetet ide kell másolni és verified = true-ra állítani VALÓDI KLIENSBEN végzett ellenőrzés után.
-- Magyar felirat a ruhán: saját YTD-textúrát igényel (BLOCKED_BY_TOOLS) – a tervlapok: assets-hu/uniforms/*/design.svg
NemesisWear = NemesisWear or {}
NemesisWear["MUNKARUHA_AUTOSZERELO"] = { item = "MUNKARUHA_AUTOSZERELO", label = "Autószerelő overall", role = "Autószerelő", asset = "HU-UNIFORM-MUNKARUHA_AUTOSZERELO", male = nil, female = nil, verified = false }
NemesisWear["MUNKARUHA_EPITO"] = { item = "MUNKARUHA_EPITO", label = "Építőipari láthatósági munkaruha", role = "Építőipari munkás", asset = "HU-UNIFORM-MUNKARUHA_EPITO", male = nil, female = nil, verified = false }
NemesisWear["MUNKARUHA_FUTAR"] = { item = "MUNKARUHA_FUTAR", label = "Futár dzseki", role = "Futár", asset = "HU-UNIFORM-MUNKARUHA_FUTAR", male = nil, female = nil, verified = false }
NemesisWear["MUNKARUHA_BUSZSOFOR"] = { item = "MUNKARUHA_BUSZSOFOR", label = "Buszsofőri formaruha", role = "Buszsofőr", asset = "HU-UNIFORM-MUNKARUHA_BUSZSOFOR", male = nil, female = nil, verified = false }
NemesisWear["MUNKARUHA_BIZTONSAGI"] = { item = "MUNKARUHA_BIZTONSAGI", label = "Biztonsági őr formaruha", role = "Biztonsági őr", asset = "HU-UNIFORM-MUNKARUHA_BIZTONSAGI", male = nil, female = nil, verified = false }
NemesisWear["MUNKARUHA_KOZUT"] = { item = "MUNKARUHA_KOZUT", label = "Közútkezelői láthatósági mellény", role = "Közútkezelő", asset = "HU-UNIFORM-MUNKARUHA_KOZUT", male = nil, female = nil, verified = false }
NemesisWear["MUNKARUHA_BOLTI"] = { item = "MUNKARUHA_BOLTI", label = "Bolti dolgozó póló és kötény", role = "Bolti dolgozó", asset = "HU-UNIFORM-MUNKARUHA_BOLTI", male = nil, female = nil, verified = false }
NemesisWear["MUNKARUHA_MEZO"] = { item = "MUNKARUHA_MEZO", label = "Mezőgazdasági munkaruha", role = "Mezőgazdasági dolgozó", asset = "HU-UNIFORM-MUNKARUHA_MEZO", male = nil, female = nil, verified = false }
