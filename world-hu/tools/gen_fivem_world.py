"""CORE 12.0 – FiveM-erőforrások a Hungarian World réteghez: fivem/resources/[nemesis-world]/

  nemesis-world        – mag: a szerver PUBLIKÁLT világverziójának FiveM-leképezett elemei (hu.world), magyar nevű blipek,
                         épülethasználat (hu.world.use – a szerver ellenőrzi a pozíciót, a jogosultságot és a nyitvatartást)
  nemesis-world-signs  – magyar homlokzati feliratok, utca-, közlekedési táblák és reklámok megjelenítése
                         FUTÁSIDEJŰ textúrával (CreateRuntimeTxd / CreateRuntimeTextureFromImage) és textúrázott jelölővel (DrawMarker 9-es típus)
  nemesis-hu-demo      – az első magyar bemutatóterület (Los Santos belváros): útmutató, teleport, jármű- és ruhabemutató (fejlesztői)

Csak dokumentált natívok. Új 3D modell, YTD/YDR nincs; az eredeti játékfájlokat nem módosítja.
A koordináták közösségi referenciák – az első valódi kliensteszten kalibrálandók (/nmpos). NEM valódi klienses teszt.
"""
import json, os, shutil, subprocess
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
W = os.path.join(ROOT, 'world-hu')
OUT = os.path.join(ROOT, 'fivem', 'resources', '[nemesis-world]')
HDR = '-- GENERÁLT FÁJL (world-hu/tools/gen_fivem_world.py) – ne szerkeszd kézzel.\n'
D = lambda n: json.load(open(os.path.join(W, 'data', n), encoding='utf-8'))
places, buildings, points, surfaces, pmap = D('places.json'), D('buildings.json'), D('points.json'), D('ad_surfaces.json'), D('platform_map.json')
B = {b['code']: b for b in buildings}; P = {p['code']: p for p in places}; S = {s['code']: s for s in surfaces}

def lua(v, ind=0):
    pad = '  ' * ind
    if v is None: return 'nil'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return repr(round(v, 2)) if isinstance(v, float) else str(v)
    if isinstance(v, str): return json.dumps(v, ensure_ascii=False)
    if isinstance(v, list): return '{\n' + ''.join(f'{pad}  {lua(x, ind + 1)},\n' for x in v) + pad + '}'
    if isinstance(v, dict): return '{\n' + ''.join(f'{pad}  [{json.dumps(k, ensure_ascii=False)}] = {lua(x, ind + 1)},\n' for k, x in v.items()) + pad + '}'
    raise TypeError(v)

def write(res, files, manifest):
    d = os.path.join(OUT, res); os.makedirs(d, exist_ok=True)
    for name, txt in files.items(): open(os.path.join(d, name), 'w', encoding='utf-8').write(txt)
    open(os.path.join(d, 'fxmanifest.lua'), 'w', encoding='utf-8').write(manifest)

def fx(name, desc, client=(), server=(), shared=(), files=(), deps=()):
    q = lambda xs: '{ ' + ', '.join(f"'{x}'" for x in xs) + ' }'
    s = f"fx_version 'cerulean'\ngame 'gta5'\nlua54 'yes'\nname '{name}'\ndescription '{desc}'\nversion '1.0.0'\nauthor 'NEMESIS RP – saját készítésű'\n"
    for dpn in deps: s += f"dependency '{dpn}'\n"
    if shared: s += f'shared_scripts {q(shared)}\n'
    if client: s += f'client_scripts {q(client)}\n'
    if server: s += f'server_scripts {q(server)}\n'
    if files: s += f'files {q(files)}\n'
    return s

if os.path.exists(OUT): shutil.rmtree(OUT)

# ---------------- nemesis-world ----------------
BLIP = {'RENDORKAPITANYSAG': (60, 38), 'BANKFIOK': (108, 2), 'BENZINKUT': (361, 1), 'ELELMISZER': (52, 2), 'TAXIALLOMAS': (198, 5), 'KORHAZ': (61, 1), 'KORMANYABLAK': (419, 0)}
write('nemesis-world', {
 'shared.lua': HDR + f'NemesisWorldBlips = {lua({k: {"sprite": v[0], "color": v[1]} for k, v in BLIP.items()})}\nNemesisWorldUseRadius = 2.0\n',
 'client.lua': HDR + '''-- A világ a szerver PUBLIKÁLT verziójából jön (hu.world). A kliens nem dönt: csak megjelenít és kérést küld.
-- Dokumentált natívok: AddBlipForCoord, SetBlipSprite, SetBlipColour, AddTextEntry, BeginTextCommandSetBlipName, DrawMarker, IsControlJustReleased.
local World = { version = nil, items = {} }
local blips = {}
local function clearBlips() for _, b in ipairs(blips) do RemoveBlip(b) end; blips = {} end
local function addBlip(it)
  local def = NemesisWorldBlips[it.kind]; if not def then return end
  local b = AddBlipForCoord(it.x + 0.0, it.y + 0.0, it.z + 0.0)
  SetBlipSprite(b, def.sprite); SetBlipColour(b, def.color); SetBlipScale(b, 0.8); SetBlipAsShortRange(b, true)
  local key = 'NMW_' .. it.code:gsub('%-', '_')
  AddTextEntry(key, it.name)
  BeginTextCommandSetBlipName(key); EndTextCommandSetBlipName(b)
  blips[#blips + 1] = b
end
local function refresh()
  exports['nemesis-bridge']:Rpc('hu.world', {}, function(r)
    if not r or r.status ~= 'OK' or not r.result then return end
    World = r.result; clearBlips()
    for _, it in ipairs(World.items or {}) do if it.entity == 'BUILDING' or it.entity == 'PLACE' then addBlip(it) end end
    TriggerEvent('nemesis-world:updated', World)
  end)
end
AddEventHandler('nemesis:sessionReady', refresh)
RegisterNetEvent('nemesis-world:refresh', refresh)
exports('GetWorld', function() return World end)
-- épülethasználat: a szerver ellenőrzi a pozíciót (≤ 8 m), a jogosultságot (nyilvános / személyzeti / szolgálatban) és a nyitvatartást;
-- siker esetén a meglévő modul (bank, tankolás, bolt) saját interakciója nyílik meg – nincs párhuzamos gazdaság.
local KIND_TO_INTERACT = { BANK_UGYINTEZES = 'BANK', ATM = 'ATM', TANKOLAS = 'FUEL', BOLT_PENZTAR = 'SHOP', TAXIALLOMAS = 'TAXI' }
CreateThread(function()
  while true do
    local sleep = 750
    local c = GetEntityCoords(PlayerPedId())
    for _, it in ipairs(World.items or {}) do
      if it.entity == 'POINT' then
        local d = #(vector3(c.x, c.y, c.z) - vector3(it.x, it.y, it.z))
        if d < 25.0 then
          sleep = 0
          DrawMarker(2, it.x, it.y, it.z + 0.4, 0, 0, 0, 0, 0, 0, 0.25, 0.25, 0.25, 201, 162, 39, 160, true, true, 2, false, nil, nil, false)
          if d < NemesisWorldUseRadius and IsControlJustReleased(0, 47) then   -- G
            exports['nemesis-bridge']:Rpc('hu.world.use', { point = it.code }, function(r)
              if r and r.status == 'OK' then
                local k = KIND_TO_INTERACT[r.result.kind]
                if k then TriggerEvent('nemesis:interact', { kind = k, label = it.name, x = it.x, y = it.y, z = it.z, r = 3.0, code = it.catalogPoint }) end
                TriggerEvent('nemesis-world:used', r.result)
              else
                TriggerEvent('nemesis-hud:notify', 'error', (r and r.error and r.error.message) or 'Nem használható.')
              end
            end)
          end
        end
      end
    end
    Wait(sleep)
  end
end)
''',
}, fx('nemesis-world', 'NEMESIS Hungarian World – publikált világ, magyar blipek, épülethasználat (szerveroldali ellenőrzéssel)', client=['client.lua'], shared=['shared.lua'], deps=['nemesis-bridge']))

# ---------------- nemesis-world-signs ----------------
# a bemutatóterület feliratai: (azonosító, textúrafájl, x, y, z, heading, szélesség, magasság) – a koordináták KALIBRÁLANDÓK
sign_src = []
def tex(asset_rel, name, w, h):
    src = os.path.join(W, asset_rel)
    dst_dir = os.path.join(OUT, 'nemesis-world-signs', 'tex'); os.makedirs(dst_dir, exist_ok=True)
    dst = os.path.join(dst_dir, name + '.png')
    subprocess.run(['convert', src, '-resize', f'{w}x{h}!', dst], check=True)   # kettő hatványú méret (futásidejű textúra)
    return f'tex/{name}.png'
SIGNS = []
def by_code(code): return next(m for m in pmap if m['entity_code'] == code and m['entity'] in ('BUILDING', 'PLACE', 'AD_SURFACE'))
police = next(b for b in buildings if b['name_hu'] == 'Nemesis Rendőr-főkapitányság')
bank = next(b for b in buildings if b['name_hu'] == 'Nemesis Nemzeti Bank – V. kerületi fiók')
fuel = next(m for m in pmap if m['entity'] == 'BUILDING' and m['catalog_point'] == 'KUT_GROVE')['entity_code']
grocery = next(m for m in pmap if m['entity'] == 'BUILDING' and m['catalog_point'] == 'ABC_INNOCENCE')['entity_code']
for code, asset, tname, dz, w, h in [(police['code'], 'institutions/NRK/homlokzat.png', 'nrk_homlokzat', 4.5, 8.0, 2.0),
                                      (bank['code'], 'brands/NEMESIS_NEMZETI_BANK/felirat.png', 'nnb_felirat', 4.0, 7.0, 1.75),
                                      (fuel, 'brands/PANNON_PETROL/felirat.png', 'pannon_felirat', 5.0, 8.0, 2.0),
                                      (grocery, 'brands/SARKI_KAMRA/felirat.png', 'sarki_felirat', 3.5, 6.0, 1.5)]:
    m = by_code(code)
    SIGNS.append({'id': f'FELIRAT_{tname.upper()}', 'asset': (B[code]['assets'][1] if len(B[code]['assets']) > 1 else B[code]['assets'][0]), 'file': tex(asset, tname, 1024, 256),
                  'x': m['x'], 'y': m['y'], 'z': m['z'] + dz, 'heading': m['heading'] or 0, 'w': w, 'h': h})
STREET_TEX = {'Andrássy út': 'street/UTCA_ANDRASSY_UT/tabla.png', 'Kossuth Lajos utca': 'street/UTCA_KOSSUTH_LAJOS_UTCA/tabla.png', 'Teve utca': 'street/UTCA_TEVE_UTCA/tabla.png',
              'Szabadság tér': 'street/UTCA_SZABADSAG_TER/tabla.png', 'Rákóczi Ferenc utca': 'street/UTCA_RAKOCZI_FERENC_UTCA/tabla.png'}
for m in pmap:
    if m['entity'] == 'PLACE' and P[m['entity_code']]['kind'] in ('UTCA', 'TER', 'SUGARUT') and P[m['entity_code']]['name_hu'] in STREET_TEX:
        n = P[m['entity_code']]['name_hu']; code = os.path.basename(os.path.dirname(STREET_TEX[n]))
        SIGNS.append({'id': code, 'asset': f'HW-STREET-{code}', 'file': tex(STREET_TEX[n], code.lower(), 512, 128), 'x': m['x'], 'y': m['y'], 'z': m['z'] + 2.6, 'heading': m['heading'] or 0, 'w': 1.6, 'h': 0.4})
for code, (x, y, z, hd, w, h) in [('SEBESSEG_50', (180.0, -1010.0, 31.5, 340, 0.9, 0.9)), ('TELEPULES_BUDAPEST', (250.0, -1100.0, 31.5, 160, 2.4, 1.2)), ('TAXIALLOMAS', (905.0, -168.0, 76.0, 0, 0.9, 0.9))]:
    SIGNS.append({'id': code, 'asset': f'HW-TRAFFIC-{code}', 'file': tex(f'traffic/{code}/tabla.png', code.lower(), 512 if w == h else 512, 512 if w == h else 256), 'x': x, 'y': y, 'z': z, 'heading': hd, 'w': w, 'h': h})
ADS = {}
for bc in os.listdir(os.path.join(W, 'ads')):
    ADS[f'HW-AD-{bc}'] = tex(f'ads/{bc}/reklam.png', 'ad_' + bc.lower(), 512, 256)
AD_SURF = [{'code': m['entity_code'], 'x': m['x'], 'y': m['y'], 'z': m['z'], 'heading': m['heading'] or 0, 'w': 6.0 if S[m['entity_code']]['kind'] == 'OPLAKAT' else 2.0,
            'h': 3.0 if S[m['entity_code']]['kind'] == 'OPLAKAT' else 1.0} for m in pmap if m['entity'] == 'AD_SURFACE']
texfiles = sorted({s['file'] for s in SIGNS} | set(ADS.values()))
write('nemesis-world-signs', {
 'config.lua': HDR + f'NemesisSigns = {lua(SIGNS)}\nNemesisAdTextures = {lua(ADS)}\nNemesisAdSurfaces = {lua(AD_SURF)}\nNemesisSignDrawDistance = 60.0\n',
 'client.lua': HDR + '''-- Feliratok és reklámok FUTÁSIDEJŰ textúrával (CreateRuntimeTxd, CreateRuntimeTextureFromImage) és textúrázott jelölővel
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
''',
}, fx('nemesis-world-signs', 'NEMESIS Hungarian World – magyar feliratok, táblák és jóváhagyott reklámok futásidejű textúrával', client=['config.lua', 'client.lua'], files=texfiles,
      deps=['nemesis-bridge', 'nemesis-assets-core']))

# ---------------- nemesis-hu-demo ----------------
DEMO = {
  'title': 'NEMESIS – első magyar bemutatóterület (Los Santos belváros, GTA V – fejlesztői tesztplatform)',
  'spawn': {'x': 215.0, 'y': -930.0, 'z': 30.69, 'h': 144.0},
  'stops': [
    {'label': 'Nemesis Rendőr-főkapitányság (Teve utca)', 'x': 441.0, 'y': -981.9, 'z': 30.69},
    {'label': 'Nemesis Nemzeti Bank – V. kerületi fiók', 'x': 149.46, 'y': -1040.46, 'z': 29.37},
    {'label': 'Pannon Petrol töltőállomás', 'x': -70.21, 'y': -1761.79, 'z': 29.53},
    {'label': 'Sarki Kamra élelmiszerbolt', 'x': 25.74, 'y': -1347.3, 'z': 29.49},
    {'label': 'Taxiállomás – Belváros (Sárga Taxi)', 'x': 903.9, 'y': -170.9, 'z': 74.08},
  ],
  'vehicles': [{'code': 'TAXI_SARGA', 'model': 'taxi', 'label': 'Sárga taxi (magyar arculat – futásidejű festés nélkül)'}, {'code': 'RENDOR_JAROR', 'model': 'police', 'label': 'Rendőrségi járőrautó (magyar jellegű – YTD-festés BLOCKED_BY_TOOLS)'}],
  'wear': ['EGYENRUHA_RENDOR', 'EGYENRUHA_MENTOS', 'MUNKARUHA_TAXIS'],
}
write('nemesis-hu-demo', {
 'config.lua': HDR + f'NemesisDemo = {lua(DEMO)}\n',
 'client.lua': HDR + '''-- Fejlesztői bemutatóterület. CSAK fejlesztői szerveren (nemesis_env = development, nemesis_hu_demo = true).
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
''',
 'server.lua': HDR + '''RegisterNetEvent('nemesis-hu-demo:pos', function(line)
  if GetConvar('nemesis_env', 'production') ~= 'development' then return end
  print(('[nemesis-hu-demo] kalibráció (%s): %s'):format(GetPlayerName(source), tostring(line):sub(1, 120)))
end)
''',
}, fx('nemesis-hu-demo', 'NEMESIS – első magyar bemutatóterület (CSAK fejlesztői szerver; nem játszható város)', client=['config.lua', 'client.lua'], server=['server.lua'],
      deps=['nemesis-world', 'nemesis-world-signs']))
open(os.path.join(OUT, 'README.md'), 'w', encoding='utf-8').write('''# [nemesis-world] – CORE 12.0 Hungarian World (FiveM fejlesztői tesztplatform)

- **nemesis-world** – publikált világverzió (hu.world), magyar nevű blipek, épülethasználat szerveroldali ellenőrzéssel (hu.world.use).
- **nemesis-world-signs** – magyar feliratok, utca- és közlekedési táblák, jóváhagyott reklámok futásidejű textúrával + textúrázott jelölővel.
- **nemesis-hu-demo** – első bemutatóterület (csak fejlesztői szerveren). Nem játszható magyar város.

Állapot: STATICALLY_VALIDATED. **Valódi FiveM-kliensben nem tesztelt.** Ellenőrzőlista: docs/FIVEM_KLIENS_TESZTLISTA_12.0.md.
''')
print('FiveM világ-erőforrások:', ', '.join(sorted(os.listdir(OUT))), '| textúrák:', len(texfiles), '| feliratok:', len(SIGNS), '| reklámfelületek:', len(AD_SURF))
