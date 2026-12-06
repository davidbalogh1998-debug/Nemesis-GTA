-- GENERÁLT FÁJL (world-hu/tools/gen_fivem_world.py) – ne szerkeszd kézzel.
-- Feliratok és reklámok FUTÁSIDEJŰ textúrával (CreateRuntimeTxd, CreateRuntimeTextureFromImage) és textúrázott jelölővel
-- (DrawMarker 9-es típus: textúra-szótár + textúranév paraméter). Új modell, YTD nincs; a játékfájlokat nem módosítja.
-- Letiltott eszköz (Asset Engine) nem jelenik meg. A reklám csak akkor látszik, ha a szerver szerint jóváhagyott és éppen fut (hu.world.ads).
local TXD = 'nemesis_world_signs'
local txd = CreateRuntimeTxd(TXD)
local loaded = {}
local function load(file)
  local name = file:gsub('^tex/', ''):gsub('%.png$', '')
  if not loaded[name] then CreateRuntimeTextureFromImage(txd, name, file); loaded[name] = true end
  return name
end
local liveAds = {}
local function refreshAds()
  exports['nemesis-bridge']:Rpc('hu.world.ads', {}, function(r)
    if not r or r.status ~= 'OK' or not r.result then return end
    liveAds = {}
    for _, a in ipairs(r.result.items or {}) do
      local f = NemesisAdTextures[a.asset_id]
      if f then liveAds[a.surface_code] = load(f) end   -- csak a csomagban lévő, engedélyezett reklámgrafika
    end
  end)
end
AddEventHandler('nemesis:sessionReady', refreshAds)
RegisterNetEvent('nemesis-world:adsChanged', refreshAds)
CreateThread(function() while true do Wait(300000); refreshAds() end end)
local function enabled(id) return exports['nemesis-assets-core']:IsAssetEnabled(id) end
local function quad(tex, x, y, z, heading, w, h)
  -- 9-es jelölő: függőleges, a heading szerint forgatott textúrázott négyszög
  DrawMarker(9, x, y, z, 0.0, 0.0, 0.0, 90.0, heading + 0.0, 0.0, w, h, 1.0, 255, 255, 255, 255, false, false, 2, false, TXD, tex, false)
end
CreateThread(function()
  for _, s in ipairs(NemesisSigns) do s.tex = load(s.file) end
  while true do
    local sleep = 500
    local c = GetEntityCoords(PlayerPedId())
    for _, s in ipairs(NemesisSigns) do
      if #(vector2(c.x, c.y) - vector2(s.x, s.y)) < NemesisSignDrawDistance and enabled(s.asset) then sleep = 0; quad(s.tex, s.x, s.y, s.z, s.heading, s.w, s.h) end
    end
    for _, a in ipairs(NemesisAdSurfaces) do
      local tex = liveAds[a.code]
      if tex and #(vector2(c.x, c.y) - vector2(a.x, a.y)) < NemesisSignDrawDistance then sleep = 0; quad(tex, a.x, a.y, a.z, a.heading, a.w, a.h) end
    end
    Wait(sleep)
  end
end)
