"""Eszközönkénti manifest (manifest.json) és licencnyilvántartás (LICENCEK.md) generálása – az Asset Engine ezt tölti be.
Minden fájlhoz: méret + sha256; eszközszinten: a fájl-sha256-ok összefűzésének sha256-ja (ugyanígy számol az API)."""
import glob, hashlib, json, os, shutil, subprocess, sys
sys.path.insert(0, os.path.dirname(__file__))
from vehicle_data import build, INSTITUTIONS
from uniform_data import UNIFORMS

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
FIVEM = os.path.abspath(os.path.join(ROOT, '..', 'fivem', 'resources', '[nemesis-assets]'))
VERSION = '1.0.0'
SRC = 'Saját, programból generált vektorgrafika (assets-hu/tools/build_assets.py); PNG: rsvg-convert'
LIC_NOTE = 'Saját készítésű, a NEMESIS RP projekt tulajdona (CC0-kompatibilis felhasználás a projekten belül). Betűk: DejaVu Sans (Bitstream Vera/DejaVu licenc), Archivo Black és Anton (SIL OFL 1.1) – név szerint hivatkozva, a PNG-kben körvonalként renderelve.'

def fentry(path, root, prefix=''):
    full = os.path.join(root, path); b = open(full, 'rb').read()
    return {'path': prefix + path, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest(), 'role': os.path.splitext(path)[1][1:]}
def asset(id, cat, name, files, flags, platforms, integ, model=None, texture=None, deps=(), source=SRC):
    hs = ''.join(f['sha256'] for f in files)
    return {'id': id, 'category': cat, 'name_hu': name, 'version': VERSION, 'files': files, 'total_bytes': sum(f['bytes'] for f in files), 'checksum': hashlib.sha256(hs.encode()).hexdigest(),
            'source': source, 'license': 'SAJAT_CC0', 'license_note': LIC_NOTE, 'platforms': list(platforms), 'dependencies': list(deps), 'model_id': model, 'texture_id': texture,
            'min_engine_version': '11.0.0', 'status_flags': list(flags), 'integration_status': integ}
def files_in(rel):
    return [fentry(os.path.relpath(p, ROOT), ROOT) for p in sorted(glob.glob(os.path.join(ROOT, rel, '*'))) if os.path.isfile(p)]

def main():
    out = []
    for b in json.load(open(os.path.join(ROOT, 'data', 'brands.json'))):
        out.append(asset(f'HU-BRAND-{b["code"]}', 'BRAND_LOGO', f'{b["name"]} logó és arculati lap', files_in(f'brands/{b["code"]}'), ['SOURCE_READY'], ['WEB'], 'WEB_KESZ'))
    for i in INSTITUTIONS:
        out.append(asset(f'HU-EMBLEM-{i["code"]}', 'EMBLEM', f'{i["name"]} emblémája (fiktív)', files_in(f'emblems/{i["code"]}'), ['SOURCE_READY'], ['WEB'], 'WEB_KESZ'))
    civil, svc = build()
    for v in svc:
        deps = [f'HU-EMBLEM-{v["institution"]}'] if v['institution'] else []
        out.append(asset(f'HU-LIVERY-{v["code"]}', 'LIVERY', f'{v["hu_name"]} – festési terv', files_in(f'liveries/{v["code"]}'), ['CONCEPT_ONLY', 'BLOCKED_BY_TOOLS', 'BLOCKED_BY_GTA_VI'],
                         ['WEB', 'FIVEM', 'GTA6'] if v['fivem'] else ['WEB'], 'TERV_YTD_HIANYZIK' if v['fivem'] else 'NINCS_MODELL', model=v['fivem'], deps=deps))
    SLOTS = {'SZEMELY': 'vehshare/plate01', 'TAXI': 'vehshare/plate02', 'RENDOR': 'vehshare/plate03', 'MENTO': 'vehshare/plate04', 'TUZOLTO': 'vehshare/plate05', 'ZOLD': 'vehshare/yankton_plate'}
    for d in sorted(glob.glob(os.path.join(ROOT, 'plates', '*'))):
        code = os.path.basename(d)
        if code in SLOTS:   # a FiveM-be kerülő 512×128-as futásidejű textúra másolata is az eszköz része
            shutil.copy(os.path.join(FIVEM, 'nemesis-licenseplates', 'plates', f'{code}.png'), os.path.join(d, 'plate_texture_512x128.png'))
        fl = files_in(f'plates/{code}')
        if code in SLOTS:
            out.append(asset(f'HU-PLATE-{code}', 'PLATE', f'{code} rendszám (háttér + előnézet + futásidejű textúra)', fl, ['SOURCE_READY', 'GAME_ASSET_READY', 'STATICALLY_VALIDATED', 'BLOCKED_BY_GTA_VI'], ['WEB', 'FIVEM'], 'FIVEM_FUTASIDEJU_TEXTURA', texture=SLOTS[code]))
        else:
            out.append(asset(f'HU-PLATE-{code}', 'PLATE', f'{code} rendszám (háttér + előnézet)', fl, ['SOURCE_READY', 'BLOCKED_BY_GTA_VI'], ['WEB'], 'CSAK_WEB_A_GTA_6_SLOTJA_MIATT'))
    for u in UNIFORMS:
        out.append(asset(f'HU-UNIFORM-{u["code"]}', 'UNIFORM' if u['slot'] == 'EGYENRUHA' else 'WORKWEAR', f'{u["name"]} – tervlap', files_in(f'uniforms/{u["code"]}'), ['CONCEPT_ONLY', 'BLOCKED_BY_TOOLS', 'BLOCKED_BY_GTA_VI'], ['WEB'], 'TERV_YTD_ES_AZONOSITO_HIANYZIK'))
    RFLAGS = {'nemesis-vehicle-localization': ['GAME_ASSET_READY', 'STATICALLY_VALIDATED'], 'nemesis-licenseplates': ['GAME_ASSET_READY', 'STATICALLY_VALIDATED'],
              'nemesis-uniforms': ['STATICALLY_VALIDATED', 'BLOCKED_BY_TOOLS'], 'nemesis-workwear': ['STATICALLY_VALIDATED', 'BLOCKED_BY_TOOLS']}
    RDEPS = {'nemesis-licenseplates': [f'HU-PLATE-{c}' for c in SLOTS]}
    for d in sorted(glob.glob(os.path.join(glob.escape(FIVEM), '*'))):
        if not os.path.isdir(d): continue
        r = os.path.basename(d)
        fl = [fentry(os.path.relpath(p, FIVEM), FIVEM, '@fivem/') for p in sorted(glob.glob(os.path.join(glob.escape(d), '**', '*'), recursive=True)) if os.path.isfile(p)]
        deps = ([] if r == 'nemesis-assets-core' else ['HU-FIVEM-NEMESIS-ASSETS-CORE']) + RDEPS.get(r, [])
        if r == 'nemesis-vehicle-localization': deps = []
        out.append(asset(f'HU-FIVEM-{r.upper()}', 'FIVEM_RESOURCE', f'FiveM resource: {r}', fl, RFLAGS.get(r, ['STATICALLY_VALIDATED']), ['FIVEM'], 'FIVEM_ELONEZET_KLIENSBEN_NEM_TESZTELT', deps=deps,
                         source='Saját Lua/konfiguráció (assets-hu/tools/gen_fivem.py)'))
    m = {'package': 'NEMESIS-HungarianAssets', 'version': VERSION, 'engine': '11.0.0', 'assets': out,
         'legend': {'CONCEPT_ONLY': 'látványterv, nem játékfájl', 'SOURCE_READY': 'szerkeszthető forrás kész', 'GAME_ASSET_READY': 'a játékmotor által betölthető formátum (dokumentált módon)',
                    'STATICALLY_VALIDATED': 'statikusan ellenőrzött (szintaxis, hivatkozások, modellnevek)', 'FIVEM_CLIENT_TESTED': 'valódi FiveM-kliensben tesztelt – EGYIK ESZKÖZ SEM',
                    'BLOCKED_BY_TOOLS': 'külső eszköz (CodeWalker/OpenIV, valódi kliens) kell', 'BLOCKED_BY_GTA_VI': 'GTA VI-ra nincs hivatalos eszköz/API'}}
    json.dump(m, open(os.path.join(ROOT, 'manifest.json'), 'w'), ensure_ascii=False, indent=1)
    # licencnyilvántartás
    rows = ['# Eszközönkénti licencnyilvántartás – NEMESIS Hungarian Assets 1.0', '', f'Generált: `tools/manifest.py`. Licenc minden eszköznél: **SAJAT_CC0** – {LIC_NOTE}', '',
            'Valós márka, logó, szervezeti címer vagy más szerveres anyag NEM szerepel. Fizetős modell/script nincs. GTA V eredeti fájlt a csomag nem tartalmaz és nem módosít.', '',
            '| Azonosító | Kategória | Név | Verzió | Méret (B) | SHA-256 (eszköz) | Platform | Státusz |', '|---|---|---|---|---:|---|---|---|']
    for a in out: rows.append(f"| `{a['id']}` | {a['category']} | {a['name_hu']} | {a['version']} | {a['total_bytes']} | `{a['checksum'][:16]}…` | {', '.join(a['platforms'])} | {', '.join(a['status_flags'])} |")
    rows += ['', '## Márkanevek – névütközés-előkeresés (2026-12-06, nyilvános webes keresés, NEM jogi védjegykutatás)', '',
             '| Márka | Eredmény | Javaslat |', '|---|---|---|',
             '| ZENGŐ (a VOLTERA helyett, 12.0) | Járműipari márkát nem találtunk; a Zengő egy mecseki hegycsúcs neve is (földrajzi név) | munkanév – jogi ellenőrzés nyitott |',
             '| VÁRKONY (az IKARON helyett, 12.0) | Busz- vagy járműmárkát nem találtunk | munkanév – jogi ellenőrzés nyitott |',
             '| VOLTERA, IKARON | 12.0-ban visszavonva (ütközésgyanú) | – |',
             '| CSEPRA | A „Csep-” előtag valós magyar márkát idézhet | UTKOZES_GYANU – jogi ellenőrzés |',
             '| RÁDON | Valós magyar járműgyártóra emlékeztethet | UTKOZES_GYANU – jogi ellenőrzés |',
             '| PANNOR | Hasonló nevű „Panor Corp.” járműlámpa-védjegye (eltérő írásmód) | munkanév – jogi ellenőrzés |',
             '| DUNARA, TURVEX, BAKOR | Azonos nevű járműipari márkát nem találtunk | munkanév – védjegy-adatbázisban nem ellenőrzött |',
             '', 'Az adatbázisban: `vehicle_brands.trademark_status` / `trademark_note` (0042, 0043).']
    open(os.path.join(ROOT, 'LICENCEK.md'), 'w').write('\n'.join(rows) + '\n')
    print(len(out), 'eszköz,', sum(a['total_bytes'] for a in out), 'bájt; FiveM:', sum(a['total_bytes'] for a in out if 'FIVEM' in a['platforms']))

if __name__ == '__main__':
    main()
