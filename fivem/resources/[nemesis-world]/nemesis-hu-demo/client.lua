-- GENERÁLT FÁJL (world-hu/tools/gen_fivem_world.py) – ne szerkeszd kézzel.
-- Fejlesztői bemutatóterület. CSAK fejlesztői szerveren (nemesis_env = development, nemesis_hu_demo = true).
-- Ez NEM játszható magyar város: a valódi klienses ellenőrzésig bemutató. Járművet és ruhát a meglévő
-- nemesis-dev-showroom / nemesis-uniforms erőforrás ad (szerveroldali jogosultsággal).
local function devOnly()
  return GetConvar('nemesis_env', 'production') == 'development' and GetConvar('nemesis_hu_demo', 'false') == 'true'
end
local function note(msg) TriggerEvent('chat:addMessage', { args = { 'NEMESIS', msg } }) end
RegisterCommand('magyarvaros', function()
  if not devOnly() then return note('A bemutatóterület csak fejlesztői szerveren érhető el.') end
  local s = NemesisDemo.spawn
  SetEntityCoords(PlayerPedId(), s.x, s.y, s.z, false, false, false, false); SetEntityHeading(PlayerPedId(), s.h)
  note(NemesisDemo.title)
  for i, st in ipairs(NemesisDemo.stops) do note(i .. '. ' .. st.label .. '  →  /mv ' .. i) end
  note('Járművek: /showroom (szolgálati), ruhák: /showroom_wear <kód>. Épülethasználat: G a sárga jelölőnél.')
end, false)
RegisterCommand('mv', function(_, args)
  if not devOnly() then return end
  local st = NemesisDemo.stops[tonumber(args[1] or '')]
  if st then SetEntityCoords(PlayerPedId(), st.x, st.y, st.z, false, false, false, false); note(st.label) end
end, false)
-- koordináta-kalibráció: a valódi kliensben ezzel rögzíthető a pontos hely (a szerver naplójába kerül, nem módosít semmit)
RegisterCommand('nmpos', function(_, args)
  if not devOnly() then return end
  local c = GetEntityCoords(PlayerPedId()); local h = GetEntityHeading(PlayerPedId())
  local line = string.format('%s x=%.2f y=%.2f z=%.2f h=%.1f', args[1] or 'pont', c.x, c.y, c.z, h)
  note(line); TriggerServerEvent('nemesis-hu-demo:pos', line)
end, false)
