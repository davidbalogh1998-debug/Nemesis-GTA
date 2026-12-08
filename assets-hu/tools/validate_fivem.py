"""Statikus ellenőrzés a [nemesis-assets] FiveM-csomagokra (NEM valódi klienses teszt).
Ellenőriz: fxmanifest megléte és kötelező mezői, hivatkozott fájlok megléte, Lua 5.4 szintaxis, függőségek feloldhatósága,
a configban szereplő járműmodellek a FiveM ellenőrzött modellistájában vannak, nincs bináris játékfájl (yft/ydr/ytd/ymt) a csomagban."""
import glob, json, os, re, sys
from lupa import lua54
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
RES = os.path.join(ROOT, '..', 'fivem', 'resources')
L = lua54.LuaRuntime(); chk = L.eval('function(s, n) local f, e = load(s, n) if f then return true end return e end')
models = set(json.load(open(os.path.join(ROOT, 'data', 'fivem_models.json')))['all'])
known = {os.path.basename(p) for p in glob.glob(os.path.join(RES, '*', '*')) if os.path.isdir(p)}
results = []
def ok(name, cond, info=''): results.append({'check': name, 'ok': bool(cond), 'info': info})
for d in sorted(glob.glob(os.path.join(RES, '[[]nemesis-assets]', '*')) + glob.glob(os.path.join(RES, '[[]nemesis-world]', '*'))):   # CORE 12.0: + [nemesis-world]
    if not os.path.isdir(d): continue
    r = os.path.basename(d); mf = os.path.join(d, 'fxmanifest.lua')
    ok(f'{r}: fxmanifest.lua', os.path.exists(mf)); src = open(mf).read()
    ok(f'{r}: fx_version + game gta5 + lua54', "fx_version 'cerulean'" in src and "game 'gta5'" in src and "lua54 'yes'" in src)
    refs = re.findall(r"'([^']+\.(?:lua|png|json))'", src)
    ok(f'{r}: hivatkozott fájlok léteznek', all(os.path.exists(os.path.join(d, x)) for x in refs), ', '.join(x for x in refs if not os.path.exists(os.path.join(d, x))))
    deps = re.findall(r"dependency '([^']+)'", src)
    ok(f'{r}: függőségek feloldhatók', all(x in known for x in deps), ', '.join(x for x in deps if x not in known))
    if 'nemesis-world' in d or 'nemesis-hu-demo' in d:
        txt = ''.join(open(f, encoding='utf-8').read() for f in glob.glob(os.path.join(glob.escape(d), '*.lua')))
        ok(f'{r}: nincs kitalált GTA VI azonosító / nincs valódi pénzes hívás', not re.search(r'gta6|GTA6_|real_?money|stripe|paypal', txt, re.I))
        if r == 'nemesis-world-signs':
            pngs = re.findall(r'"(tex/[a-z0-9_]+\.png)"', txt)
            ok(f'{r}: a configban hivatkozott textúrák a files listában', all(x in src for x in pngs), ', '.join(x for x in pngs if x not in src))
            from PIL import Image
            bad = [x for x in set(pngs) if any(v & (v - 1) for v in Image.open(os.path.join(d, x)).size)]
            ok(f'{r}: futásidejű textúrák kettő hatványú méretűek', not bad, ', '.join(bad))
        if r == 'nemesis-hu-demo':
            ok(f'{r}: csak fejlesztői konvarral fut', "nemesis_env', 'production') == 'development'" in txt)
    for f in glob.glob(os.path.join(glob.escape(d), '*.lua')):
        res = chk(open(f).read(), f); ok(f'{r}/{os.path.basename(f)}: Lua 5.4 szintaxis', res is True, '' if res is True else str(res))
    cfg = os.path.join(d, 'config.lua')
    if os.path.exists(cfg):
        c = open(cfg, encoding='utf-8').read()
        ms = re.findall(r'model = "([a-z0-9_]+)"', c) + re.findall(r'\["model"\] = "([a-z0-9_]+)"', c)
        if '[nemesis-assets]' in d: ms += re.findall(r'\["([a-z0-9_]+)"\] = "', c)   # 11.0 lokalizáció: modellnév-kulcsok
        bad = [m for m in ms if m not in models]
        ok(f'{r}: modellnevek az ellenőrzött GTA V listában', not bad, ', '.join(bad))
    bins = [p for p in glob.glob(os.path.join(glob.escape(d), '**', '*'), recursive=True) if re.search(r'\.(yft|ydr|ytd|ymt|ydd|ybn)$', p)]
    ok(f'{r}: nincs bináris játékfájl', not bins, ', '.join(bins))
# CORE 13.0: [nemesis-ui] – Player Experience NUI (manifest, hivatkozott fájlok, Lua-szintaxis, JS-szintaxis, kliensoldali tiltások)
import subprocess
for d in sorted(glob.glob(os.path.join(RES, '[[]nemesis-ui]', '*'))):
    if not os.path.isdir(d): continue
    r = os.path.basename(d); mf = os.path.join(d, 'fxmanifest.lua'); src = open(mf).read()
    ok(f'{r}: fx_version + game gta5 + lua54', "fx_version 'cerulean'" in src and "game 'gta5'" in src and "lua54 'yes'" in src)
    refs = re.findall(r"'([^'*]+\.(?:lua|html|js|css|png|jpg|woff2|txt))'", src)
    ok(f'{r}: hivatkozott fájlok léteznek', refs and all(os.path.exists(os.path.join(d, x)) for x in refs), ', '.join(x for x in refs if not os.path.exists(os.path.join(d, x))))
    deps = re.findall(r"dependency '([^']+)'", src)
    ok(f'{r}: függőségek feloldhatók', all(x in known for x in deps), ', '.join(x for x in deps if x not in known))
    html = os.path.join(d, 'html')
    loaded = re.findall(r'src="(js/[a-z]+\.js)"', open(os.path.join(html, 'index.html'), encoding='utf-8').read())
    ok(f'{r}: az index.html által betöltött szkriptek a files listában', all(f'html/{x}' in src or 'html/js/*.js' in src for x in loaded), ', '.join(loaded))
    ok(f'{r}: az előnézeti átvitel (preview.js) nincs a FiveM files listában', 'preview.js' not in src)
    for f in sorted(glob.glob(os.path.join(glob.escape(d), '**', '*.lua'), recursive=True)):
        res = chk(open(f).read(), f); ok(f'{r}/{os.path.relpath(f, d)}: Lua 5.4 szintaxis', res is True, '' if res is True else str(res))
    for f in sorted(glob.glob(os.path.join(glob.escape(html), 'js', '*.js'))):
        p = subprocess.run(['node', '--check', f], capture_output=True, text=True)
        ok(f'{r}/html/js/{os.path.basename(f)}: JavaScript-szintaxis', p.returncode == 0, p.stderr[-300:])
    cl = ''.join(open(f, encoding='utf-8').read() for f in glob.glob(os.path.join(glob.escape(d), 'client', '*.lua')))
    # a kliens nem hívhat közvetlenül pénz-/tárgymozgató adapterműveletet és HTTP-t: csak a szerveroldali RPC-n át (amit a szerver ellenőriz)
    ok(f'{r}: a kliens nem küld HTTP-kérést és nem hívja közvetlenül a NEMESIS API-t', not re.search(r'PerformHttpRequest|/api/fivem/v1|X-Bridge', cl))
    ok(f'{r}: a kliens nem állít pénzt / tárgyat (nincs balance/cash/addItem írás)', not re.search(r'(balance|cash|bank)\s*=\s*[^=]|AddItem|addMoney|setMoney', cl, re.I))
    sv = ''.join(open(f, encoding='utf-8').read() for f in glob.glob(os.path.join(glob.escape(d), 'server', '*.lua')))
    ok(f'{r}: a szerver csak engedélylistás adapterműveletet továbbít (ADAPTER-lista)', 'ADAPTER' in sv)
    txt = cl + sv + ''.join(open(f, encoding='utf-8').read() for f in glob.glob(os.path.join(glob.escape(html), 'js', '*.js')))
    ok(f'{r}: nincs kitalált GTA VI azonosító / valódi pénzes fizetés / valódi telefonszám', not re.search(r'gta6|GTA6_|stripe|paypal|\+36[ -]?\d', txt, re.I))
passed = sum(1 for x in results if x['ok'])
json.dump({'passed': passed, 'total': len(results), 'results': results, 'note': 'Statikus ellenőrzés – nem valódi FiveM-kliens.'}, open(os.path.join(ROOT, 'reports', 'fivem_static_check.json'), 'w'), ensure_ascii=False, indent=1) if os.makedirs(os.path.join(ROOT, 'reports'), exist_ok=True) is None else None
for x in results:
    if not x['ok']: print('HIBA', x)
print(f'{passed}/{len(results)} statikus ellenőrzés sikeres')
sys.exit(0 if passed == len(results) else 1)
