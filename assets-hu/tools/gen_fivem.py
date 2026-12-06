"""A FiveM-csomagok (fivem/resources/[nemesis-assets]) konfigurációinak generálása az egységes adatforrásból.
Csak dokumentált natívokat használ (AddTextEntry, GetDisplayNameFromVehicleModel, CreateRuntimeTxd, CreateRuntimeTextureFromImage,
AddReplaceTexture, SetVehicleNumberPlateTextIndex, SetPedComponentVariation). Új 3D modellt NEM streamel – minden jármű eredeti GTA V modell."""
import json, os, shutil, subprocess, sys
sys.path.insert(0, os.path.dirname(__file__))
from vehicle_data import build, INSTITUTIONS
from uniform_data import UNIFORMS

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
RES = os.path.abspath(os.path.join(ROOT, '..', 'fivem', 'resources', '[nemesis-assets]'))
VERSION = '1.0.0'

def lua_str(s): return '"' + str(s).replace('\\', '\\\\').replace('"', '\\"').replace('\n', ' ') + '"'
def lua(v, ind=''):
    if v is None: return 'nil'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return str(v)
    if isinstance(v, str): return lua_str(v)
    if isinstance(v, list): return '{ ' + ', '.join(lua(x, ind) for x in v) + ' }'
    if isinstance(v, dict): return '{ ' + ', '.join(f'{k} = {lua(x, ind)}' for k, x in v.items()) + ' }'
    raise TypeError(v)

def manifest(name, desc, client=(), server=(), shared=(), files=(), deps=('nemesis-assets-core',), extra=''):
    m = [f"fx_version 'cerulean'", "game 'gta5'", "lua54 'yes'", f"name '{name}'", f"description '{desc}'", f"version '{VERSION}'", "author 'NEMESIS RP – saját készítésű'"]
    for d in deps: m.append(f"dependency '{d}'")
    if shared: m.append('shared_scripts { ' + ', '.join(f"'{x}'" for x in shared) + ' }')
    if server: m.append('server_scripts { ' + ', '.join(f"'{x}'" for x in server) + ' }')
    if client: m.append('client_scripts { ' + ', '.join(f"'{x}'" for x in client) + ' }')
    if files: m.append('files { ' + ', '.join(f"'{x}'" for x in files) + ' }')
    return '\n'.join(m) + ('\n' + extra if extra else '') + '\n'

def write(res, rel, txt):
    p = os.path.join(RES, res, rel); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'w').write(txt)

def main():
    if os.path.isdir(RES): shutil.rmtree(RES)
    civil, svc = build(); inst = {i['code']: i for i in INSTITUTIONS}
    hdr = '-- GENERÁLT FÁJL (assets-hu/tools/gen_fivem.py) – ne szerkeszd kézzel; a forrás az assets-hu/tools/*_data.py.\n'

    # 1) nemesis-assets-core: közös segédfüggvények, letiltott eszközök lekérése az API-ból, eszközlista
    write('nemesis-assets-core', 'fxmanifest.lua', manifest('nemesis-assets-core', 'NEMESIS Hungarian Assets – közös mag: eszközállapot (engedélyezett/letiltott) a központi Asset Engine-ből', client=['client.lua'], shared=['shared.lua'], deps=('nemesis-bridge',)))
    write('nemesis-assets-core', 'shared.lua', hdr + f'NemesisAssets = NemesisAssets or {{}}\nNemesisAssets.version = "{VERSION}"\nNemesisAssets.disabled = {{}}\n')
    write('nemesis-assets-core', 'client.lua', hdr + '''-- Az eszközök engedélyezett állapota a szerveren (Asset Engine) dől el; a kliens csak lekérdez és tiszteletben tartja.
local disabled = {}
local function refresh()
  exports['nemesis-bridge']:Rpc('hu.assets', {}, function(r)
    if not r or r.status ~= 'OK' or not r.result then return end
    disabled = {}
    for _, a in ipairs(r.result.assets or {}) do if not a.enabled then disabled[a.id] = true end end
    TriggerEvent('nemesis-assets:updated')
  end)
end
AddEventHandler('nemesis:sessionReady', refresh)
RegisterNetEvent('nemesis-assets:refresh', refresh)
exports('IsAssetEnabled', function(id) return id ~= nil and not disabled[id] end)
exports('Refresh', refresh)
''')

    # 2) járműcsomagok
    groups = {
        'nemesis-vehicles-civil': ('Magyar civil járműcsomag (átnevezett eredeti GTA V járművek)', [v for v in civil]),
        'nemesis-vehicles-police': ('NRSZ rendőrségi járművek', [v for v in svc if v['institution'] == 'NRSZ']),
        'nemesis-vehicles-ems': ('NMSZ mentőszolgálati járművek', [v for v in svc if v['institution'] == 'NMSZ']),
        'nemesis-vehicles-fire': ('NKSZ tűzoltósági járművek', [v for v in svc if v['institution'] == 'NKSZ']),
        'nemesis-vehicles-public': ('Tömegközlekedés és taxi (NKV, Taxi)', [v for v in svc if v['institution'] in ('NKV', 'TAXI')]),
        'nemesis-vehicles-industrial': ('Közút, autómentés, hulladék, futár, építőipar, mezőgazdaság', [v for v in svc if v['institution'] in ('NKK', None)]),
    }
    for res, (desc, items) in groups.items():
        rows = []
        for v in items:
            rows.append({'code': v['code'], 'model': v['fivem'], 'label': v['hu_name'], 'brand': v['brand'], 'plate': v['plate_template'],
                         'unit': v.get('unit_prefix'), 'livery_asset': ('HU-LIVERY-' + v['code']) if v.get('livery') else None, 'institution': v.get('institution')})
        body = hdr + f'-- {desc}. ÚJ 3D MODELL NINCS: a "model" egy eredeti GTA V jármű (docs.fivem.net járműlista, 2026-12-06).\n-- model = nil: nincs megfelelő eredeti modell (pl. csuklós busz) – a jármű a FiveM-ben NEM érhető el.\n'
        body += f'NemesisVehiclePacks = NemesisVehiclePacks or {{}}\nNemesisVehiclePacks[{lua_str(res)}] = {{\n' + ''.join(f'  {lua(r)},\n' for r in rows) + '}\n'
        write(res, 'config.lua', body)
        write(res, 'client.lua', hdr + f'''-- A csomag járműveinek magyar megnevezését a nemesis-vehicle-localization regisztrálja; itt csak az elérhetőség-ellenőrzés fut.
CreateThread(function()
  Wait(5000)
  for _, v in ipairs(NemesisVehiclePacks[{lua_str(res)}] or {{}}) do
    if v.model and not IsModelInCdimage(GetHashKey(v.model)) then
      print(('[{res}] HIÁNYZÓ MODELL a játékbuildben: %s (%s)'):format(v.model, v.code))
    end
  end
end)
exports('List', function() return NemesisVehiclePacks[{lua_str(res)}] end)
''')
        write(res, 'fxmanifest.lua', manifest(res, f'NEMESIS – {desc}', client=['client.lua'], shared=['config.lua']))
        write(res, 'stream/README.md', '# stream/\n\nSzándékosan üres: ez a csomag **nem** streamel új járműmodellt vagy YTD-textúrát.\nA festésekhez YTD kell (CodeWalker/OpenIV, lásd `docs/HU_TELEPITES_11.0.md`) – addig a státusz: BLOCKED_BY_TOOLS.\n')

    # 3) lokalizáció: AddTextEntry a játék saját megjelenítési kulcsára (GetDisplayNameFromVehicleModel) – nem kell kitalálni a kulcsot
    labels = {}
    for v in civil + svc:
        if v['fivem'] and v['fivem'] not in labels: labels[v['fivem']] = v['hu_name']
    write('nemesis-vehicle-localization', 'config.lua', hdr + '-- eredeti GTA V modellnév → magyar megjelenített név (ha egy modellt több típus használ, az első nyer; a pontos típust a szerver tudja)\nNemesisVehicleLabels = {\n' + ''.join(f'  [{lua_str(k)}] = {lua_str(val)},\n' for k, val in sorted(labels.items())) + '}\n')
    write('nemesis-vehicle-localization', 'client.lua', hdr + '''-- Dokumentált natívok: GetDisplayNameFromVehicleModel, AddTextEntry. Az eredeti játékfájlokat NEM írja felül (futásidejű szövegbejegyzés).
CreateThread(function()
  local n = 0
  for model, label in pairs(NemesisVehicleLabels) do
    local hash = GetHashKey(model)
    if IsModelInCdimage(hash) then
      local key = GetDisplayNameFromVehicleModel(hash)
      if key and key ~= '' and key ~= 'CARNOTFOUND' then AddTextEntry(key, label); n = n + 1 end
    end
  end
  print(('[nemesis-vehicle-localization] %d magyar járműnév regisztrálva'):format(n))
end)
''')
    write('nemesis-vehicle-localization', 'fxmanifest.lua', manifest('nemesis-vehicle-localization', 'NEMESIS – magyar járműnevek (futásidejű szövegbejegyzés)', client=['client.lua'], shared=['config.lua'], deps=()))

    # 4) rendszámok: futásidejű textúra a saját PNG-ből, a GTA vehshare rendszámtextúrái helyére
    pdir = os.path.join(RES, 'nemesis-licenseplates', 'plates'); os.makedirs(pdir, exist_ok=True)
    SLOTS = [('SZEMELY', 'plate01', 0), ('TAXI', 'plate02', 1), ('RENDOR', 'plate03', 2), ('MENTO', 'plate04', 3), ('TUZOLTO', 'plate05', 4), ('ZOLD', 'yankton_plate', 5)]
    files = []
    for code, tex, idx in SLOTS:
        out = os.path.join(pdir, f'{code}.png')
        subprocess.run(['rsvg-convert', '-w', '512', '-h', '128', '--keep-aspect-ratio', '-b', 'white', '-o', out, os.path.join(ROOT, 'plates', code, 'plate_background.svg')], check=True)
        files.append(f'plates/{code}.png')
    write('nemesis-licenseplates', 'config.lua', hdr + '''-- NEMESIS-sablon → GTA rendszámtextúra (vehshare.ytd) és rendszámtípus-index (SetVehicleNumberPlateTextIndex).
-- A textúranevek és indexek a FiveM-közösségben dokumentált megfeleltetést követik; VALÓDI KLIENSBEN ELLENŐRIZENDŐ (STATICALLY_VALIDATED).
-- A GTA 6 rendszámtípust tud egyszerre megjeleníteni: a többi NEMESIS-sablon (REGI, IDEIGLENES, EGYEDI, CEGES, MOTOR, TEHER, BUSZ…) a SZEMELY hátteret kapja.
NemesisPlates = {
''' + ''.join(f'  {code} = {{ txd = "vehshare", tex = "{tex}", index = {idx}, file = "plates/{code}.png" }},\n' for code, tex, idx in SLOTS) + '''}
NemesisPlateFallback = "SZEMELY"
''')
    write('nemesis-licenseplates', 'client.lua', hdr + '''-- Dokumentált natívok: CreateRuntimeTxd, CreateRuntimeTextureFromImage, AddReplaceTexture, SetVehicleNumberPlateTextIndex.
-- Az eredeti játékfájlokat nem módosítja: futásidejű textúracsere, a resource leállításakor RemoveReplaceTexture.
local txd = CreateRuntimeTxd('nemesis_plates')
local applied = {}
CreateThread(function()
  for code, p in pairs(NemesisPlates) do
    if exports['nemesis-assets-core']:IsAssetEnabled('HU-PLATE-' .. code) then
      CreateRuntimeTextureFromImage(txd, code, p.file)
      AddReplaceTexture(p.txd, p.tex, 'nemesis_plates', code)
      applied[#applied + 1] = p
    end
  end
end)
AddEventHandler('onResourceStop', function(res)
  if res ~= GetCurrentResourceName() then return end
  for _, p in ipairs(applied) do RemoveReplaceTexture(p.txd, p.tex) end
end)
-- a szerver (nemesis-vehicles) a sablont küldi; a szöveget a játék rajzolja, a rendszám szövegét CSAK a szerver adja
exports('ApplyTemplate', function(veh, template)
  local p = NemesisPlates[template] or NemesisPlates[NemesisPlateFallback]
  if DoesEntityExist(veh) and p then SetVehicleNumberPlateTextIndex(veh, p.index) end
end)
''')
    write('nemesis-licenseplates', 'fxmanifest.lua', manifest('nemesis-licenseplates', 'NEMESIS – fiktív magyar jellegű rendszámháttér (futásidejű textúra)', client=['client.lua'], shared=['config.lua'], files=files))

    # 5–6) egyenruhák és munkaruhák: alapjátékos ruhadarabok; a drawable/texture azonosítókat VALÓDI KLIENSBEN kell felvenni
    for res, sel in (('nemesis-uniforms', lambda u: u['slot'] == 'EGYENRUHA'), ('nemesis-workwear', lambda u: u['slot'] == 'MUNKARUHA')):
        rows = [{'item': u['code'], 'label': u['name'], 'role': u['role'], 'asset': 'HU-UNIFORM-' + u['code'], 'male': None, 'female': None, 'verified': False} for u in UNIFORMS if sel(u)]
        write(res, 'config.lua', hdr + '''-- Ruhadarab-összeállítás az alapjáték freemode ruhatárából: { component = drawable/texture } párok (SetPedComponentVariation).
-- HIÁNYZÓ RÉSZ: a pontos drawable/texture azonosítók NINCSENEK megadva (male/female = nil, verified = false), mert ellenőrizetlen
-- azonosítót nem adunk meg. Felvétel: fejlesztői szerveren /nemesis_outfit_capture <item> (a nemesis-dev-showroom része),
-- majd a kimenetet ide kell másolni és verified = true-ra állítani VALÓDI KLIENSBEN végzett ellenőrzés után.
-- Magyar felirat a ruhán: saját YTD-textúrát igényel (BLOCKED_BY_TOOLS) – a tervlapok: assets-hu/uniforms/*/design.svg
NemesisWear = NemesisWear or {}
''' + ''.join(f'NemesisWear[{lua_str(r["item"])}] = {lua(r)}\n' for r in rows))
        write(res, 'client.lua', hdr + f'''-- A felöltés joga a SZERVEREN dől el ('hu.wear' művelet: intézményi tagság + rangszint / munkaszerződés / fogvatartás).
local function apply(ped, set)
  for comp, dt in pairs(set) do SetPedComponentVariation(ped, tonumber(comp), dt[1], dt[2] or 0, 0) end
end
RegisterNetEvent('{res}:wear', function(item)
  local def = NemesisWear[item]
  if not def then return exports['nemesis-hud']:Notify('error', 'Ismeretlen ruhadarab.') end
  exports['nemesis-bridge']:Rpc('hu.wear', {{ item = item }}, function(r)
    if not r or r.status ~= 'OK' then return exports['nemesis-hud']:Notify('error', (r and r.error or 'Nincs jogosultság'):gsub('^[A-Z_]+: ', '')) end
    local ped = PlayerPedId()
    local set = (GetEntityModel(ped) == GetHashKey('mp_f_freemode_01')) and def.female or def.male
    if not def.verified or not set then
      return exports['nemesis-hud']:Notify('info', ('%s: jogosult vagy, de a játékbeli ruhadarab-azonosító még nincs ellenőrizve (fejlesztői feladat).'):format(def.label))
    end
    apply(ped, set)
    exports['nemesis-hud']:Notify('success', def.label .. ' felvéve.')
  end)
end)
''')
        write(res, 'fxmanifest.lua', manifest(res, 'NEMESIS – ' + ('egyenruhák (szerveroldali jogosultsággal)' if res == 'nemesis-uniforms' else 'munkaruhák (szerveroldali jogosultsággal)'), client=['client.lua'], shared=['config.lua'], deps=('nemesis-assets-core', 'nemesis-bridge', 'nemesis-hud')))

    # 7) fejlesztői bemutatóhelyszín – csak dev convar + szerveroldali FIVEM_DEV_SHOWROOM + teszt-fiók
    write('nemesis-dev-showroom', 'config.lua', hdr + '''-- Fejlesztői bemutatóhely (LSIA reptér, nyílt beton – a koordinátát valódi kliensben ellenőrizni kell).
NemesisShowroom = { pos = vector3(-1336.0, -3044.0, 13.94), heading = 330.0, spacing = 7.0 }
''')
    write('nemesis-dev-showroom', 'server.lua', hdr + '''-- Csak akkor indul, ha a szerver konfigurációjában: setr nemesis_env "development" ÉS set nemesis_dev_showroom "true".
local function allowed() return GetConvar('nemesis_env', 'production') == 'development' and GetConvar('nemesis_dev_showroom', 'false') == 'true' end
AddEventHandler('onResourceStart', function(res)
  if res == GetCurrentResourceName() and not allowed() then
    print('[nemesis-dev-showroom] LETILTVA: nem fejlesztői környezet (nemesis_env / nemesis_dev_showroom). A resource leáll.')
    StopResource(GetCurrentResourceName())
  end
end)
-- ruhadarab-azonosító felvétele a config.lua-hoz (csak fejlesztői környezet)
RegisterNetEvent('nemesis-dev-showroom:capture', function(item, data)
  if not allowed() then return end
  print(('[nemesis-dev-showroom] OUTFIT %s = %s'):format(tostring(item), json.encode(data)))
end)
''')
    write('nemesis-dev-showroom', 'client.lua', hdr + '''-- /showroom: szolgálati járművek sorba állítása magyar névvel; /showroom_wear <item>: ruhadarab próbája; /nemesis_outfit_capture <item>
-- A lista a szerver 'hu.showroom' műveletéből jön (csak FIVEM_DEV_SHOWROOM=on és teszt-fiók). Ez NEM bizonyítja a megjelenést – kézi ellenőrzés kell.
if GetConvar('nemesis_env', 'production') ~= 'development' then return end
local spawned = {}
local function clear() for _, v in ipairs(spawned) do if DoesEntityExist(v) then DeleteEntity(v) end end spawned = {} end
RegisterCommand('showroom', function()
  exports['nemesis-bridge']:Rpc('hu.showroom', {}, function(r)
    if not r or r.status ~= 'OK' then return exports['nemesis-hud']:Notify('error', (r and r.error) or 'Nem elérhető') end
    clear()
    local base = NemesisShowroom.pos
    SetEntityCoords(PlayerPedId(), base.x - 6.0, base.y, base.z)
    for i, v in ipairs(r.result.vehicles) do
      local model = v.platform_map and v.platform_map.fivem
      if model then
        local hash = GetHashKey(model)
        if IsModelInCdimage(hash) then
          RequestModel(hash); local t = GetGameTimer() + 5000
          while not HasModelLoaded(hash) and GetGameTimer() < t do Wait(50) end
          local veh = CreateVehicle(hash, base.x + (i - 1) * NemesisShowroom.spacing, base.y, base.z, NemesisShowroom.heading, false, false)
          SetVehicleNumberPlateText(veh, (v.unit_prefix or 'DEV'):sub(1, 8))
          SetModelAsNoLongerNeeded(hash); spawned[#spawned + 1] = veh
          print(('[showroom] %02d %s – %s (%s)'):format(i, v.code, v.hu_name, model))
        else print(('[showroom] HIÁNYZÓ MODELL: %s (%s)'):format(model, v.code)) end
      else print(('[showroom] NINCS FIVEM-MODELL: %s – %s'):format(v.code, v.hu_name)) end
    end
    exports['nemesis-hud']:Notify('info', ('%d szolgálati jármű a bemutatóhelyen. Egyenként ellenőrizd és jegyezd fel!'):format(#spawned))
  end)
end, false)
RegisterCommand('showroom_clear', clear, false)
RegisterCommand('showroom_wear', function(_, args)
  local item = (args[1] or ''):upper()
  TriggerEvent(item:find('^MUNKARUHA') and 'nemesis-workwear:wear' or 'nemesis-uniforms:wear', item)
end, false)
RegisterCommand('nemesis_outfit_capture', function(_, args)
  local ped = PlayerPedId(); local data = {}
  for comp = 0, 11 do data[tostring(comp)] = { GetPedDrawableVariation(ped, comp), GetPedTextureVariation(ped, comp) } end
  TriggerServerEvent('nemesis-dev-showroom:capture', (args[1] or 'ISMERETLEN'):upper(), data)
  exports['nemesis-hud']:Notify('success', 'Ruhadarab-azonosítók elküldve a szerverkonzolra.')
end, false)
AddEventHandler('onResourceStop', function(res) if res == GetCurrentResourceName() then clear() end end)
''')
    write('nemesis-dev-showroom', 'fxmanifest.lua', manifest('nemesis-dev-showroom', 'NEMESIS – FEJLESZTŐI bemutatóhelyszín (éles szerveren tilos)', client=['client.lua'], server=['server.lua'], shared=['config.lua'], deps=('nemesis-assets-core', 'nemesis-bridge', 'nemesis-hud')))
    open(os.path.join(RES, 'README.md'), 'w').write('# [nemesis-assets] – NEMESIS Hungarian Assets 1.0 FiveM-csomagok\n\nGenerált: `python3 assets-hu/tools/gen_fivem.py`. Telepítés: `docs/HU_TELEPITES_11.0.md`.\n\n**Egyik csomag sem tartalmaz új 3D modellt vagy YTD-t.** A járművek eredeti GTA V modellek magyar névvel; a rendszámháttér futásidejű textúra; az egyenruhák/munkaruhák jogosultsága szerveroldali, a ruhadarab-azonosítók kliensben veendők fel. Valódi FiveM-kliensben NEM tesztelt.\n')
    print('ok', RES)

if __name__ == '__main__':
    main()
