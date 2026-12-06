#!/usr/bin/env python3
"""CORE 12.0 – katalógus-dokumentumok generálása a tényleges adatfájlokból (world-hu/data, world-hu/manifest.json).
   python3 world-hu/tools/gen_docs.py  →  docs/MAGYAR_EPULETKATALOGUS_12.0.md, docs/UZLET_MARKAKATALOGUS_12.0.md,
   docs/GRAFIKAI_FORRASOK_12.0.md, docs/REKLAMGRAFIKAK_12.0.md, docs/KOZLEKEDESI_TABLAK_12.0.md, docs/FIVEM_VILAG_ERFORRASOK_12.0.md
"""
import json, os, collections
W = os.path.join(os.path.dirname(__file__), '..'); D = os.path.join(W, '..', 'docs')
L = lambda f: json.load(open(os.path.join(W, 'data', f + '.json')))
B, P, E, PT, S, PM, I, R = L('buildings'), L('places'), L('entrances'), L('points'), L('ad_surfaces'), L('platform_map'), L('institutions'), L('retail_brands')
M = json.load(open(os.path.join(W, 'manifest.json'))); A = M['assets'] if isinstance(M, dict) else M
place = {p['code']: p for p in P}
ent = collections.defaultdict(list); [ent[e['building_code']].append(e) for e in E]
pts = collections.defaultdict(list); [pts[p['building_code']].append(p) for p in PT if p.get('building_code')]
pmap = {(m['entity'], m['entity_code']): m for m in PM}
HEAD = '> Generált dokumentum (`world-hu/tools/gen_docs.py`) a tényleges adatfájlokból. Minden név fiktív munkanév; a jogi ellenőrzés nyitott. A képek webes előnézetek, **nem játékbeli képernyőképek**.\n\n'
def hours(h):
    if not h: return '—'
    if '*' in h: return 'Nonstop' if h['*'] == ['00:00', '24:00'] else f"Minden nap {h['*'][0]}–{h['*'][1]}"
    return ', '.join(f"{k} {v[0]}–{v[1]}" for k, v in h.items())
def w(name, txt): open(os.path.join(D, name), 'w').write(txt); print(name, len(txt))

# 1) Épületkatalógus
o = ['# Magyar épületkatalógus – CORE 12.0\n', HEAD,
     f'Épületek: **{len(B)}** · bejáratok: **{len(E)}** · interakciós pontok: **{len(PT)}** · helyszínek: **{len(P)}** · FiveM-leképezés: **{len(PM)}** (mind `verified=false`).\n\n',
     'Az épületek a **meglévő játékbeli épületeket** használják (saját belső tér nincs). A szolgáltatások a meglévő NEMESIS-modulokra mutatnak (bankszámla, CORE 10.0 tankolás, autószerviz, LIFE egészség, rendőrségi MDT, valós virtuális készletből árusító üzlet) – párhuzamos gazdaság nincs.\n\n',
     '| Azonosító | Magyar név | Funkció | Irsz. | Virtuális cím | Üzemeltető | Nyitvatartás | Bejárat | Pont | Szolgáltatás | FiveM |\n|---|---|---|---|---|---|---|---:|---:|---|---|\n']
for b in B:
    op = b.get('institution_brand') or b.get('retail_brand') or b.get('operator_type')
    fm = pmap.get(('BUILDING', b['code']))
    o.append(f"| `{b['code']}` | {b['name_hu']} | {b['function']} | {b['postcode']} | {b['address']} | {op} | {hours(b.get('opening_hours'))} | {len(ent[b['code']])} | {len(pts[b['code']])} | {', '.join('`'+s+'`' for s in b.get('services', []))} | {'leképezve, NEM ellenőrzött' if fm else '—'} |\n")
o.append('\n## Interakciós pontok\n\n| Azonosító | Épület | Típus | Név | Hozzáférés | Szolgáltatás-útvonal |\n|---|---|---|---|---|---|\n')
for p in PT: o.append(f"| `{p['code']}` | `{p.get('building_code') or p.get('place_code')}` | {p['kind']} | {p['name_hu']} | {p['access']} | `{p['service_route']}` |\n")
o.append('\n## FiveM-leképezés (GTA V, csak fejlesztői tesztplatform)\n\n| Elem | Azonosító | X | Y | Z | Katalóguspont | Ellenőrzött |\n|---|---|---:|---:|---:|---|---|\n')
for m in PM: o.append(f"| {m['entity']} | `{m['entity_code']}` | {m['x']} | {m['y']} | {m['z']} | {m.get('catalog_point') or '—'} | nem (valódi kliensben mérendő) |\n")
kinds = collections.Counter(p['kind'] for p in P)
o.append('\n## Helyszínek típus szerint\n\n| Típus | Darab |\n|---|---:|\n' + ''.join(f'| {k} | {v} |\n' for k, v in sorted(kinds.items())))
orig = [p for p in P if p.get('original_name')]
o.append(f'\n## Ellenőrzött eredeti nevek ({len(orig)})\n\nAz eredeti (GTA V) név csak ott szerepel, ahol a meglévő magyar térkép forrásadata tartalmazza (`original_source`).\n\n| Azonosító | Magyar név | Eredeti név | Forrás |\n|---|---|---|---|\n' + ''.join(f"| `{p['code']}` | {p['name_hu']} | {p['original_name']} | {p['original_source']} |\n" for p in orig))
w('MAGYAR_EPULETKATALOGUS_12.0.md', ''.join(o))

# 2) Üzlet- és márkakatalógus
cats = collections.defaultdict(list); [cats[r['category']].append(r) for r in R]
o = ['# Üzlet- és márkakatalógus – CORE 12.0\n', HEAD, f'Márkák: **{len(R)}**, kategóriák: **{len(cats)}**. Minden márkánál: név, logó (SVG+PNG), színek, épületfelirat, térképikon (kategóriánként), és 22 márkánál reklámgrafika.\n',
     'Kapcsolat: CORE 3.0 gazdaság (főkönyv, NFt) és CORE 9.0 Business 2.0 (a cég saját arculatot kérhet: `POST /api/world/brandings` → moderáció a Világszerkesztőben).\n\n']
for c, rs in sorted(cats.items()):
    o.append(f"## {rs[0]['categoryHu']} (`{c}`)\n\n| Kód | Név | Szlogen | Színek | Logó | Felirat | Reklám |\n|---|---|---|---|---|---|---|\n")
    for r in rs:
        ad = any(a['id'] == f"HW-AD-{r['code']}" for a in A)
        o.append(f"| `{r['code']}` | {r['name']} | {r['tagline']} | {' '.join('`'+x+'`' for x in r['colors'])} | `HW-BRAND-{r['code']}-LOGO` | `HW-BRAND-{r['code']}-FELIRAT` | {'`HW-AD-'+r['code']+'`' if ad else '—'} |\n")
    o.append('\n')
o.append('## Intézményi arculatok (19)\n\n| Kód | Név | Funkció | Szlogen | Kapcsolódó NEMESIS-szolgáltatás |\n|---|---|---|---|---|\n' + ''.join(f"| `{i['code']}` | {i['name']} | {i['function']} | {i['tagline']} | `{i['service']}` |\n" for i in I))
o.append('\nValódi intézményi logó, címer vagy védjegy nincs felhasználva. Minden intézményhez: logó/embléma, épületfelirat, bejárati tábla, nyitvatartási tábla, belső útbaigazító, információs tábla, térképikon.\n')
w('UZLET_MARKAKATALOGUS_12.0.md', ''.join(o))

# 3) Grafikai források + reklám + közlekedés
cat = collections.defaultdict(list); [cat[a['category']].append(a) for a in A]
def table(items):
    t = '| Azonosító | Megnevezés | Fájlok | Állapot |\n|---|---|---|---|\n'
    for a in items: t += f"| `{a['id']}` | {a['name_hu']} | {', '.join(os.path.basename(f['path']) for f in a['files'])} | {', '.join(a.get('status_flags', []))} |\n"
    return t
req = [('Intézményi grafika (logó + felirat + táblakészlet)', ['INSTITUTION_LOGO', 'INSTITUTION_SIGN', 'INSTITUTION_SIGNSET'], 25), ('Üzleti felirat', ['BUSINESS_SIGN'], 40), ('Közlekedési grafika', ['TRAFFIC_SIGN'], 30), ('Reklámgrafika', ['AD_GRAPHIC'], 20), ('Utcanév- és házszámtábla', ['STREET_SIGN'], 15), ('Térképikon', ['MAP_ICON'], 20)]
o = ['# Grafikai források – CORE 12.0\n', HEAD, f'Összesen **{len(A)}** nyilvántartott eszköz ({sum(a["total_bytes"] for a in A)/1048576:.2f} MB). Minden eszköz szerkeszthető SVG-forrással, PNG-előnézettel, és ahol a játékban kell, power-of-two textúraforrással (PNG; egyes eszközöknél DDS).\n\n',
     '## Követelmény szerinti darabszám\n\n| Csoport | Követelmény | Leszállítva |\n|---|---:|---:|\n']
for n, cs, mn in req: o.append(f"| {n} | ≥ {mn} | {sum(len(cat[c]) for c in cs)} |\n")
o.append('\nAz intézményi táblakészletek eszközönként 4 táblát tartalmaznak (bejárat, nyitvatartás, útbaigazító, információ): 19 × 4 = 76 tábla + 19 logó + 19 épületfelirat.\n\n'
         '## Állapotjelölések\n\n- `SOURCE_READY` – szerkeszthető forrás + előnézet kész.\n- `GAME_ASSET_READY` + `STATICALLY_VALIDATED` – a FiveM-erőforrásban futásidejű textúraként szerepel, és a statikus ellenőrzés átment (fájl létezik, power-of-two, fxmanifestben listázva).\n- `BLOCKED_BY_TOOLS` – YTD/YDR csomagoláshoz CodeWalker/OpenIV kell, ami itt nem futtatható (nincs Windows/.NET/Wine); hamis YTD nem készült.\n- `BLOCKED_BY_GTA_VI` – nincs hivatalos GTA VI eszköz vagy azonosító.\n- `FIVEM_CLIENT_TESTED` – **egyetlen eszköznél sem** (valódi kliens nem futott).\n\n')
for c in sorted(cat): o.append(f'## {c} ({len(cat[c])})\n\n' + table(cat[c]) + '\n')
o.append('## Konverziós munkafolyamat (1 festés + 1 egyenruha)\n\nLásd `world-hu/conversion/*/pipeline.json` és `docs/HU_TELEPITES_12.0.md` 7. fejezet. A lépések: SVG → PNG (2048/1024) → DDS DXT5 mipmapekkel (ImageMagick, fejléc ellenőrizve) – **kész**; UV-illesztés a modellre, YTD-csomagolás (CodeWalker), kliensbeli ellenőrzés – **BLOCKED_BY_TOOLS**.\n')
w('GRAFIKAI_FORRASOK_12.0.md', ''.join(o))
o = ['# Reklámgrafikák és reklámfelületek – CORE 12.0\n', HEAD, f'Reklámgrafikák: **{len(cat["AD_GRAPHIC"])}** · reklámfelületek: **{len(S)}** (ebből FiveM-előnézettel: {sum(1 for s in S if s["game_display"]!="NONE")}).\n\n',
     'A hirdetés díja kizárólag virtuális NFt, a cég számlájáról az Államkincstárba (`AD_FEE`), idempotens kulccsal; elutasítás vagy visszavonás esetén `AD_REFUND`. Egy felületen egy időszakban csak egy jóváhagyott kampány lehet (adatbázis-kizárási kényszer). A lejárt kampány nem jelenik meg. Valódi pénzes reklám nincs.\n\n',
     '## Felületek\n\n| Azonosító | Típus | Név | Méret | Napidíj (NFt) | Játékbeli megjelenés |\n|---|---|---|---|---:|---|\n']
for s in S: o.append(f"| `{s['code']}` | {s['kind']} | {s['name_hu']} | {s['size_px']} | {s['daily_fee']:,} | {'FiveM textúrázott jelölő (előnézet, nem ellenőrzött)' if s['game_display']!='NONE' else 'csak web'} |\n".replace(',', ' '))
o.append('\n## Grafikák\n\n' + table(cat['AD_GRAPHIC']))
w('REKLAMGRAFIKAK_12.0.md', ''.join(o))
o = ['# Közlekedési, utcanév- és házszámtáblák – CORE 12.0\n', HEAD,
     'Saját rajzok a magyar közlekedési környezet hangulatában (nem a KRESZ-ábrák másolatai). A közlekedési szabályokat a meglévő rendőrségi és járműrendszer kezeli; a táblák a vizuális réteget adják. A FiveM-demóban 11 tábla futásidejű textúrával jelenik meg (koordináták NEM ellenőrzöttek).\n\n',
     f'## Közlekedési grafikák ({len(cat["TRAFFIC_SIGN"])})\n\n' + table(cat['TRAFFIC_SIGN']) + f'\n## Utcanév- és házszámtáblák ({len(cat["STREET_SIGN"])})\n\n' + table(cat['STREET_SIGN']) + f'\n## Térképikonok ({len(cat["MAP_ICON"])})\n\n' + table(cat['MAP_ICON'])]
w('KOZLEKEDESI_TABLAK_12.0.md', ''.join(o))
fr = cat.get('FIVEM_RESOURCE', [])
o = ['# FiveM-erőforráscsomagok – CORE 12.0 (Hungarian World 1.0)\n', HEAD,
     '**Állapot: STATICALLY_VALIDATED. Valódi FiveM-kliensben NEM futott.** A koordináták a GTA V térképre vonatkoznak (fejlesztői tesztplatform), `verified=false`. Ez nem játszható magyar város.\n\n',
     '| Erőforrás | Feladat |\n|---|---|\n| `nemesis-world` | Blipek a publikált világverzióból (`hu.world`), interakció G gombbal → szerveroldali `hu.world.use` (≤ 8 m távolság-ellenőrzés, jogosultság, nyitvatartás) → a meglévő modul eseménye (`nemesis:interact`). |\n'
     '| `nemesis-world-signs` | Futásidejű textúrák (runtime TXD) 33 power-of-two PNG-ből, `DrawMarker` 9-es típusú textúrázott lapok: 11 tábla, 3 reklámfelület; élő, jóváhagyott hirdetések `hu.world.ads`-ból; letiltott eszköz nem jelenik meg (`IsAssetEnabled`). |\n'
     '| `nemesis-hu-demo` | Csak fejlesztői: `nemesis_env=development` és `nemesis_hu_demo=true` convar nélkül nem indul. Parancsok: `/magyarvaros`, `/mv N`, `/nmpos` (kalibráció). |\n\n'
     '## Demóterület (Los Santos, Mission Row környéke)\n\nRendőrkapitányság (RENDORSEG), bank (BANK_LEGIO), benzinkút (KUT_GROVE), élelmiszerbolt – Sarki Kamra (ABC_INNOCENCE), taxitelep (TAXI_TELEP), 5 utcanév-tábla, 3 reklámfelület; magyar rendőrautó-festés és egyenruha-elemek a 11.0-s `[nemesis-assets]` csomagból (DDS-ig; YTD BLOCKED_BY_TOOLS).\n\n'
     '## Statikus ellenőrzés\n\n`python3 assets-hu/tools/validate_fivem.py` – 141/141 (a `[nemesis-assets]` 108 és a `[nemesis-world]` 33 ellenőrzése: Lua-szintaxis (lupa), fxmanifest-fájllista, textúra power-of-two, nincs GTA VI / valódi pénzes szöveg, a demó csak fejlesztői).\n']
w('FIVEM_VILAG_ERFORRASOK_12.0.md', ''.join(o))
