-- GENERÁLT FÁJL (world-hu/tools/gen_fivem_world.py) – ne szerkeszd kézzel.
RegisterNetEvent('nemesis-hu-demo:pos', function(line)
  if GetConvar('nemesis_env', 'production') ~= 'development' then return end
  print(('[nemesis-hu-demo] kalibráció (%s): %s'):format(GetPlayerName(source), tostring(line):sub(1, 120)))
end)
