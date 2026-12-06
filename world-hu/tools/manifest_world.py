"""CORE 12.0 – Hungarian World eszközönkénti manifest (world-hu/manifest.json) és licencnyilvántartás (world-hu/LICENCEK.md).
Fájlonként méret + sha256; eszközszinten a fájl-sha256-ok összefűzésének sha256-ja (ugyanígy számol az API Asset Engine).
A fájlútvonalak „@world/” (world-hu) vagy „@fivemworld/” (fivem/resources/[nemesis-world]) előtaggal szerepelnek."""
import glob, hashlib, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from world_data import INSTITUTIONS, RETAIL, CATEGORY_HU

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
FIVEM = os.path.abspath(os.path.join(ROOT, '..', 'fivem', 'resources', '[nemesis-world]'))
VERSION = '1.0.0'
SRC = 'Saját, programból generált vektorgrafika (world-hu/tools/build_world_assets.py); PNG: rsvg-convert; DDS: ImageMagick (DXT5)'
LIC = ('Saját készítésű, a NEMESIS RP projekt tulajdona (CC0-kompatibilis felhasználás a projekten belül). Betűk: Inter (SIL OFL 1.1), DejaVu Sans (Bitstream Vera/DejaVu licenc) – '
       'a PNG/DDS fájlokba renderelve. Valós intézményi címer, logó, védjegy nincs; a márkanevek fiktív munkanevek (jogi ellenőrzés nyitott).')
meta = json.load(open(os.path.join(ROOT, 'data', 'assets_meta.json')))
signs = open(os.path.join(FIVEM, 'nemesis-world-signs', 'config.lua'), encoding='utf-8').read()

def fentry(full, base, prefix):
    b = open(full, 'rb').read()
    return {'path': prefix + os.path.relpath(full, base).replace(os.sep, '/'), 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest(), 'role': os.path.splitext(full)[1][1:]}
def files_in(rel, recursive=True):
    pat = os.path.join(ROOT, rel, '**', '*') if recursive else os.path.join(ROOT, rel, '*')
    return [fentry(p, ROOT, '@world/') for p in sorted(glob.glob(pat, recursive=recursive)) if os.path.isfile(p)]
def pick(rel, names):
    return [fentry(os.path.join(ROOT, rel, n), ROOT, '@world/') for n in names if os.path.exists(os.path.join(ROOT, rel, n))]
def asset(id, cat, name, files, flags, platforms, integ, deps=(), texture=None, source=SRC):
    assert files, id
    hs = ''.join(f['sha256'] for f in files)
    return {'id': id, 'category': cat, 'name_hu': name, 'version': VERSION, 'files': files, 'total_bytes': sum(f['bytes'] for f in files),
            'checksum': hashlib.sha256(hs.encode()).hexdigest(), 'source': source, 'license': 'SAJAT_CC0', 'license_note': LIC, 'platforms': list(platforms),
            'dependencies': list(deps), 'model_id': None, 'texture_id': texture, 'min_engine_version': '12.0.0', 'status_flags': list(flags), 'integration_status': integ}
IN_GAME = lambda key: key in signs   # a nemesis-world-signs futásidejű textúraként használja
WEB = ['SOURCE_READY', 'BLOCKED_BY_GTA_VI']
TEX_GAME = ['SOURCE_READY', 'GAME_ASSET_READY', 'STATICALLY_VALIDATED', 'BLOCKED_BY_GTA_VI']
TEX_TOOLS = ['SOURCE_READY', 'BLOCKED_BY_TOOLS', 'BLOCKED_BY_GTA_VI']
out = []
for (fn, code, name, *_r) in INSTITUTIONS:
    base = f'institutions/{code}'
    out.append(asset(f'HW-INST-{code}-LOGO', 'INSTITUTION_LOGO', f'{name} – logó (fiktív)', pick(base, ['logo.svg', 'logo.png']), WEB, ['WEB'], 'WEB_KESZ'))
    used = code == 'NRK'
    out.append(asset(f'HW-INST-{code}-HOMLOKZAT', 'INSTITUTION_SIGN', f'{name} – épületfelirat (1024×256 textúraforrás)', pick(base, ['homlokzat.svg', 'homlokzat.png', 'homlokzat.dds']),
                     TEX_GAME if used else TEX_TOOLS, ['WEB', 'FIVEM'] if used else ['WEB'], 'FIVEM_FUTASIDEJU_TEXTURA_KLIENSBEN_NEM_TESZTELT' if used else 'WEB_KESZ_JATEKBA_PROP_ES_YTD_KELL',
                     texture='nemesis_world_signs/nrk_homlokzat' if used else None))
    out.append(asset(f'HW-INST-{code}-TABLAK', 'INSTITUTION_SIGNSET', f'{name} – bejárati, nyitvatartási, útbaigazító és információs tábla', files_in(f'{base}/tablak'), TEX_TOOLS, ['WEB'], 'WEB_KESZ_JATEKBA_PROP_ES_YTD_KELL'))
for (bc, name, cat, *_r) in RETAIL:
    out.append(asset(f'HW-BRAND-{bc}-LOGO', 'BRAND_LOGO', f'{name} – logó', pick(f'brands/{bc}', ['logo.svg', 'logo.png']), WEB, ['WEB'], 'WEB_KESZ'))
    used = bc in ('SARKI_KAMRA', 'PANNON_PETROL', 'NEMESIS_NEMZETI_BANK')
    out.append(asset(f'HW-BRAND-{bc}-FELIRAT', 'BUSINESS_SIGN', f'{name} – homlokzati felirat ({CATEGORY_HU[cat]})', pick(f'brands/{bc}', ['felirat.svg', 'felirat.png', 'felirat.dds']),
                     TEX_GAME if used else TEX_TOOLS, ['WEB', 'FIVEM'] if used else ['WEB'], 'FIVEM_FUTASIDEJU_TEXTURA_KLIENSBEN_NEM_TESZTELT' if used else 'WEB_KESZ_JATEKBA_PROP_ES_YTD_KELL'))
for bc in meta['ads']:
    name = next(r[1] for r in RETAIL if r[0] == bc)
    out.append(asset(f'HW-AD-{bc}', 'AD_GRAPHIC', f'{name} – reklámgrafika (1024×512)', pick(f'ads/{bc}', ['reklam.svg', 'reklam.png', 'reklam.dds']), TEX_GAME, ['WEB', 'FIVEM'],
                     'FIVEM_FUTASIDEJU_TEXTURA_KLIENSBEN_NEM_TESZTELT', texture=f'nemesis_world_signs/ad_{bc.lower()}'))
for code in meta['traffic']:
    used = IN_GAME(f'"{code}"')
    out.append(asset(f'HW-TRAFFIC-{code}', 'TRAFFIC_SIGN', f'Közlekedési grafika: {code.replace("_", " ").lower()}', pick(f'traffic/{code}', ['tabla.svg', 'tabla.png', 'tabla.dds']),
                     TEX_GAME if used else TEX_TOOLS, ['WEB', 'FIVEM'] if used else ['WEB'], 'FIVEM_FUTASIDEJU_TEXTURA_KLIENSBEN_NEM_TESZTELT' if used else 'WEB_KESZ_JATEKBA_PROP_ES_YTD_KELL'))
for code in meta['street']:
    used = IN_GAME(f'"{code}"')
    out.append(asset(f'HW-STREET-{code}', 'STREET_SIGN', f'{"Utcanévtábla" if code.startswith("UTCA") else "Házszámtábla"}: {code.split("_", 1)[1].replace("_", " ").lower()}', pick(f'street/{code}', ['tabla.svg', 'tabla.png', 'tabla.dds']),
                     TEX_GAME if used else TEX_TOOLS, ['WEB', 'FIVEM'] if used else ['WEB'], 'FIVEM_FUTASIDEJU_TEXTURA_KLIENSBEN_NEM_TESZTELT' if used else 'WEB_KESZ_JATEKBA_PROP_ES_YTD_KELL'))
for code in meta['icons']:
    out.append(asset(f'HW-IKON-{code}', 'MAP_ICON', f'Térképi ikon: {CATEGORY_HU.get(code, code.replace("_", " ").lower())}', pick(f'icons/{code}', ['ikon.svg', 'ikon.png']), WEB, ['WEB'], 'WEB_KESZ'))
for d in sorted(glob.glob(os.path.join(ROOT, 'conversion', '*'))):
    n = os.path.basename(d)
    out.append(asset(f'HW-CONV-{n}', 'CONVERSION', f'Konverziós munkafolyamat: {n} (matrica-lap → PNG → DDS DXT5; YTD: külső eszköz)', files_in(f'conversion/{n}'),
                     ['SOURCE_READY', 'BLOCKED_BY_TOOLS', 'BLOCKED_BY_GTA_VI'], ['WEB'], 'DDS_KESZ_YTD_CODEWALKER_KELL'))
RFLAGS = {'nemesis-world-signs': ['GAME_ASSET_READY', 'STATICALLY_VALIDATED']}
for d in sorted(glob.glob(os.path.join(glob.escape(FIVEM), '*'))):
    if not os.path.isdir(d): continue
    r = os.path.basename(d)
    fl = [fentry(p, FIVEM, '@fivemworld/') for p in sorted(glob.glob(os.path.join(glob.escape(d), '**', '*'), recursive=True)) if os.path.isfile(p)]
    deps = {'nemesis-world': [], 'nemesis-world-signs': ['HW-FIVEM-NEMESIS-WORLD'], 'nemesis-hu-demo': ['HW-FIVEM-NEMESIS-WORLD', 'HW-FIVEM-NEMESIS-WORLD-SIGNS']}[r]
    out.append(asset(f'HW-FIVEM-{r.upper()}', 'FIVEM_RESOURCE', f'FiveM resource: {r}', fl, RFLAGS.get(r, ['STATICALLY_VALIDATED']), ['FIVEM'], 'FIVEM_ELONEZET_KLIENSBEN_NEM_TESZTELT',
                     deps=deps, source='Saját Lua/konfiguráció (world-hu/tools/gen_fivem_world.py)'))
ids = [a['id'] for a in out]; assert len(ids) == len(set(ids)), 'duplikált azonosító'
m = {'package': 'NEMESIS-HungarianWorld', 'version': VERSION, 'engine': '12.0.0', 'assets': out,
     'legend': {'CONCEPT_ONLY': 'látványterv, nem játékfájl', 'SOURCE_READY': 'szerkeszthető forrás kész', 'GAME_ASSET_READY': 'a játékmotor dokumentált módon betölti (itt: futásidejű PNG-textúra)',
                'STATICALLY_VALIDATED': 'statikusan ellenőrzött', 'FIVEM_CLIENT_TESTED': 'valódi FiveM-kliensben tesztelt – EGYIK ESZKÖZ SEM', 'BLOCKED_BY_TOOLS': 'külső eszköz (CodeWalker, valódi kliens) kell',
                'BLOCKED_BY_GTA_VI': 'GTA VI-ra nincs hivatalos eszköz/API'}}
json.dump(m, open(os.path.join(ROOT, 'manifest.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
from collections import Counter
rows = ['# Eszközönkénti licencnyilvántartás – NEMESIS Hungarian World 1.0 (CORE 12.0)', '', f'Generált: `world-hu/tools/manifest_world.py`. Eszközök: **{len(out)}**, összméret: {sum(a["total_bytes"] for a in out) / 1e6:.2f} MB.', '',
        '**Licenc minden eszköznél:** `SAJAT_CC0` – ' + LIC, '', '**Valódi FiveM-kliensben tesztelt (FIVEM_CLIENT_TESTED): 0 eszköz.**', '',
        '| Kategória | Darab |', '|---|---:|'] + [f'| {k} | {v} |' for k, v in sorted(Counter(a['category'] for a in out).items())] + ['',
        '| Azonosító | Kategória | Megnevezés | Licenc | Forrás | Platform | Állapot | Méret (B) | Ellenőrzőösszeg (sha256, eleje) |', '|---|---|---|---|---|---|---|---:|---|']
for a in out:
    rows.append(f"| `{a['id']}` | {a['category']} | {a['name_hu']} | {a['license']} | saját | {', '.join(a['platforms'])} | {', '.join(a['status_flags'])} | {a['total_bytes']} | `{a['checksum'][:16]}` |")
open(os.path.join(ROOT, 'LICENCEK.md'), 'w', encoding='utf-8').write('\n'.join(rows) + '\n')
print(len(out), 'eszköz,', f'{sum(a["total_bytes"] for a in out) / 1e6:.2f} MB', dict(Counter(a['category'] for a in out)))
