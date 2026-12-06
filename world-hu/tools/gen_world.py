"""CORE 12.0 – HUNGARIAN WORLD adatgenerátor.

Forrás: a meglévő magyar térkép adatai (apps/web/src/map.html → window.MAPDATA). A helyszínek NEVEIT NEM írjuk át:
a magyar térkép elnevezései változatlanul kerülnek a helyszínkezelőbe; az eredeti (GTA VI) név csak ott szerepel,
ahol a térképforrás igazoltan tartalmazza („src” mező, a „proj” – projektben létrehozott – kivételével).

Kimenet:
  apps/api/migrations/0046_core120_world_data.sql   – helyszínek, intézményi/kereskedelmi arculat, épületek, bejáratok,
                                                      interakciós pontok, reklámfelületek, FiveM-leképezés, 1. publikált verzió
  world-hu/data/*.json                              – ugyanez a webes katalógusnak és az eszközgenerátornak
Az irányítószámok és a házszámok VIRTUÁLISAK (RP), nem valós postai adatok.
"""
import json, os, re, math, hashlib, sys
sys.path.insert(0, os.path.dirname(__file__))
from world_data import INSTITUTIONS, RETAIL, CATEGORY_HU, CATEGORY_SERVICE, INST_POINT

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DATA = os.path.join(ROOT, 'world-hu', 'data'); os.makedirs(DATA, exist_ok=True)
html = open(os.path.join(ROOT, 'apps', 'web', 'src', 'map.html'), encoding='utf-8').read()
i = html.find('window.MAPDATA'); j = html.find('{', i)
M, _ = json.JSONDecoder().raw_decode(html[j:])

def h(s, n):  # determinisztikus „véletlen”
    return int(hashlib.sha1(s.encode()).hexdigest(), 16) % n

def rings(g):  # a poligonok tized-egységben, lapos [x,y,x,y...] gyűrűkkel
    out = []
    for poly in g:
        for ring in poly:
            out.append([(ring[k] / 10, ring[k + 1] / 10) for k in range(0, len(ring) - 1, 2)])
    return out

def pip(x, y, rs):
    inside = False
    for r in rs:
        n = len(r)
        for a in range(n):
            x1, y1 = r[a]; x2, y2 = r[(a + 1) % n]
            if ((y1 > y) != (y2 > y)) and (x < (x2 - x1) * (y - y1) / ((y2 - y1) or 1e-9) + x1):
                inside = not inside
    return inside

DIST = [(d['n'], d.get('name') or '', rings(d['g'])) for d in M['districts']]
MEGYE = [(m['n'], rings(m['g'])) for m in M['megyek']]
SETTLE = M['settle']
ROMAN = {r: k for k, r in enumerate(['I.', 'II.', 'III.', 'IV.', 'V.', 'VI.', 'VII.', 'VIII.', 'IX.', 'X.', 'XI.', 'XII.', 'XIII.', 'XIV.', 'XV.', 'XVI.', 'XVII.', 'XVIII.', 'XIX.', 'XX.', 'XXI.', 'XXII.', 'XXIII.'], 1)}
COUNTY_BASE = {'Győr-Moson-Sopron vármegye': 9000, 'Vas vármegye': 9700, 'Zala vármegye': 8900, 'Veszprém vármegye': 8200, 'Komárom-Esztergom vármegye': 2800,
               'Fejér vármegye': 8000, 'Pest vármegye': 2000, 'Nógrád vármegye': 2600, 'Heves vármegye': 3300, 'Somogy vármegye': 8600, 'Baranya vármegye': 7600,
               'Tolna vármegye': 7100, 'Bács-Kiskun vármegye': 6000}

def where(x, y):
    dist = next((d for d in DIST if pip(x, y, d[2])), None)
    county = next((m[0] for m in MEGYE if pip(x, y, m[1])), None)
    near = min(SETTLE, key=lambda s: (s['x'] - x) ** 2 + (s['y'] - y) ** 2)
    if dist: county = county or 'Pest vármegye'
    return dist, county, near

# ---------------- helyszínek ----------------
places = []; seen_codes = {}
def code(prefix):
    seen_codes[prefix] = seen_codes.get(prefix, 0) + 1
    return f'HW-{prefix}-{seen_codes[prefix]:04d}'
settle_pc = {}

def add(prefix, kind, name, x, y, address, source='MAGYAR_TERKEP', original=None, parent=None, county=None, settlement=None, district=None, postcode=None, tags=None, geom=None):
    p = dict(code=code(prefix), kind=kind, name_hu=name, original_name=original, original_source='MAGYAR_TERKEP_FORRAS' if original else None, parent_code=parent,
             county=county, settlement=settlement, district=district, postcode=postcode, address=address, x=round(x, 2), y=round(y, 2), geom=geom, tags=tags or {}, source=source)
    places.append(p); return p

county_code = {}
for m in M['megyek']:
    county_code[m['n']] = add('VM', 'VARMEGYE', m['n'], m['x'], m['y'], m['n'], county=m['n'])['code']

bp = None
SPECIAL = {'Csepeli Szabadkikötő': 'KIKOTO', 'Budaörsi Nemzetközi Repülőtér': 'REPULOTER', 'Pannónia-Ring': 'SZABADIDO', 'Székesfehérvári Fegyház': 'INTEZMENYI',
           'Dorogi ipartelep': 'IPARI', 'Gemenc': 'TERMVED', 'Kis-Balaton': 'TERMVED', 'Szigetköz': 'SZIGET'}
PFX = {'VAROS': 'TEL', 'FALU': 'TEL', 'VAROSRESZ': 'VR', 'KIKOTO': 'KIK', 'REPULOTER': 'REP', 'SZABADIDO': 'SZI', 'INTEZMENYI': 'INT', 'IPARI': 'IPR', 'TERMVED': 'TV', 'SZIGET': 'SZG'}
settle_code = {}
for k, s in enumerate(SETTLE):
    dist, county, _ = where(s['x'], s['y'])
    kind = SPECIAL.get(s['n']) or ('SZIGET' if 'sziget' in s['n'] else 'VAROSRESZ' if s['r'] >= 5 else 'VAROS' if s['r'] <= 3 else 'FALU')
    orig = s.get('src') if s.get('src') and s['src'] != 'proj' else None
    if kind == 'VAROSRESZ':
        dn = dist[0] if dist else None
        pc = f"1{ROMAN[dn]:02d}{h(s['n'], 9) + 1}" if dn else None
        p = add(PFX[kind], kind, s['n'], s['x'], s['y'], f"Budapest{' ' + dn + ' kerület' if dn else ''}, {s['n']}", original=orig, county='Pest vármegye',
                settlement='Budapest', district=dn, postcode=pc)
    else:
        base = COUNTY_BASE.get(county or '', 2000); pc = base + 10 * (len([v for v in settle_pc.values() if v // 100 == base // 100]) + 1)
        settle_pc[s['n']] = pc
        p = add(PFX[kind], kind, s['n'], s['x'], s['y'], f"{s['n']}, {county or 'Magyarország'}", original=orig, parent=county_code.get(county), county=county,
                settlement=s['n'], postcode=str(pc))
    settle_code[s['n']] = p['code']

# Budapest (a kerületek szülője) – a térképen kerületekként él, településként NEMESIS-bejegyzés
bp = add('TEL', 'VAROS', 'Budapest', 492, 505, 'Budapest, Pest vármegye', source='NEMESIS', parent=county_code.get('Pest vármegye'), county='Pest vármegye', settlement='Budapest', postcode='1000')
dist_code = {}
for d in M['districts']:
    num = ROMAN[d['n']]
    p = add('KER', 'KERULET', f"Budapest {d['n']} kerület" + (f" – {d['name']}" if d.get('name') else ''), d['x'], d['y'], f"Budapest {d['n']} kerület",
            parent=bp['code'], county='Pest vármegye', settlement='Budapest', district=d['n'], postcode=f'1{num:02d}0')
    dist_code[d['n']] = p['code']
for p in places:   # városrészek a kerületük alá
    if p['kind'] == 'VAROSRESZ' and p['district']: p['parent_code'] = dist_code[p['district']]

for w in M['water']:
    kind = {'mount': 'TERMVED', 'isl': 'SZIGET'}.get(w['t'], 'VIZ')
    _, county, near = where(w['x'], w['y'])
    add({'TERMVED': 'TV', 'SZIGET': 'SZG', 'VIZ': 'VIZ'}[kind], kind, w['n'], w['x'], w['y'], f"{w['n']}, {county or near['n']}", county=county, settlement=None,
        tags={'terkep_tipus': w['t']}, parent=county_code.get(county))

# utak: a térképi utcanév változatlan; településenként / kerületenként egy bejegyzés (a felezőpont koordinátájával)
road_seen = set()
for k in ['highway', 'main', 'street', 'minor']:
    for r in M['roads'][k]:
        n = r.get('n')
        if not n: continue
        a = r['p']; mid = (len(a) // 4) * 2; x, y = a[mid] / 10, a[mid + 1] / 10
        if not (0 <= x <= 1100 and 0 <= y <= 1100): continue
        dist, county, near = where(x, y)
        if re.search(r'(autópálya|körgyűrű|gyorsforgalmi út)$', n): kind, pfx = 'AUTOPALYA', 'AP'
        elif re.search(r'főút$', n): kind, pfx = 'FOUT', 'FO'
        elif re.search(r'(tér|tere)$', n): kind, pfx = 'TER', 'TER'
        elif re.search(r'(sugárút|körút)$', n): kind, pfx = 'SUGARUT', 'SUG'
        else: kind, pfx = 'UTCA', 'UT'
        key = (n,) if kind in ('AUTOPALYA', 'FOUT') else (n, dist[0] if dist else near['n'])
        if key in road_seen: continue
        road_seen.add(key)
        if kind in ('AUTOPALYA', 'FOUT'):
            add(pfx, kind, n, x, y, f"{n} (országos közút)", county=county, tags={'terkep_osztaly': k})
        elif dist:
            num = ROMAN[dist[0]]
            add(pfx, kind, n, x, y, f"Budapest {dist[0]} kerület, {n}", parent=dist_code[dist[0]], county='Pest vármegye', settlement='Budapest', district=dist[0],
                postcode=f"1{num:02d}{h(n, 9) + 1}", tags={'terkep_osztaly': k})
        else:
            pc = settle_pc.get(near['n'])
            add(pfx, kind, n, x, y, f"{near['n']}, {n}", parent=settle_code.get(near['n']), county=county, settlement=near['n'],
                postcode=str(pc + 1 + h(n, 8)) if pc else None, tags={'terkep_osztaly': k})

# hidak, kikötők, repülőterek, ipari létesítmények, parkolók a térkép helyeiből (a név változatlan)
poi_seen = set()
for p in M['pois']:
    n = p['n']; kind = None
    if p['k'] == 'transport' and 'Híd' in n and not n.startswith('Under the'): kind, pfx = 'HID', 'HID'
    elif p['k'] == 'transport' and 'Kikötő' in n: kind, pfx = 'KIKOTO', 'KIK'
    elif p['k'] == 'transport' and n.startswith('Repülőtér'): kind, pfx = 'REPULOTER', 'REP'
    elif 'Erőmű' in n: kind, pfx = 'IPARI', 'IPR'
    elif p['k'] == 'transport' and n in ('Parkoló', 'Bus Parkoló'): kind, pfx = 'PARKOLO', 'PRK'
    elif p['k'] == 'building' and n.endswith(' farm'): kind, pfx = 'MEZOGAZD', 'MG'
    if not kind: continue
    x, y = p['x'], p['y']
    if not (0 <= x <= 1100 and 0 <= y <= 1100): continue
    key = (kind, n, round(x), round(y))
    if key in poi_seen: continue
    poi_seen.add(key)
    dist, county, near = where(x, y)
    area = p.get('a') or p.get('l') or near['n']
    add(pfx, kind, n, x, y, f"{n}, {area}"[:200], county=county, settlement='Budapest' if dist else near['n'], district=dist[0] if dist else None,
        parent=dist_code.get(dist[0]) if dist else settle_code.get(near['n']), tags={'terkep_kategoria': p['k']})

# NEMESIS-bejegyzések (a térképen nincs külön elemük): lakóparkok, mezőgazdasági területek, taxiállomások, szolgáltatási területek
def near_settle(n): return next(s for s in SETTLE if s['n'] == n)
for name, dn, dx, dy in [('Dagály lakópark', 'XIII.', 6, -4), ('Kelenföldi lakótelep', 'XI.', -6, 2), ('Angyalföldi lakópark', 'XIII.', -3, -6), ('Csepeli lakópark', 'XXI.', 4, 4)]:
    d = next(x for x in M['districts'] if x['n'] == dn); num = ROMAN[dn]
    add('LP', 'LAKOPARK', name, d['x'] + dx, d['y'] + dy, f"Budapest {dn} kerület, {name}", source='NEMESIS', parent=dist_code[dn], county='Pest vármegye', settlement='Budapest', district=dn, postcode=f'1{num:02d}{h(name, 9) + 1}')
for name, sn, dx, dy in [('Martonvásári szántóföldek', 'Martonvásár', 4, 3), ('Kisbéri gazdaság', 'Kisbér', -3, 4), ('Rétsági major', 'Rétság', 3, -3)]:
    s = near_settle(sn)
    add('MG', 'MEZOGAZD', name, s['x'] + dx, s['y'] + dy, f"{sn}, {name}", source='NEMESIS', parent=settle_code[sn], settlement=sn, postcode=str(settle_pc.get(sn, 2000) + 5))
for name, dn, dx, dy in [('Taxiállomás – Belváros', 'V.', 1, 1), ('Taxiállomás – Nyugati tér', 'VI.', -1, 2), ('Taxiállomás – Kelenföld', 'XI.', 2, -1), ('Taxiállomás – Repülőtér', None, 0, 0)]:
    if dn:
        d = next(x for x in M['districts'] if x['n'] == dn); num = ROMAN[dn]
        add('TAX', 'TAXIALLOMAS', name, d['x'] + dx, d['y'] + dy, f"Budapest {dn} kerület, {name}", source='NEMESIS', parent=dist_code[dn], county='Pest vármegye', settlement='Budapest', district=dn, postcode=f'1{num:02d}1')
    else:
        s = near_settle('Budaörsi Nemzetközi Repülőtér')
        add('TAX', 'TAXIALLOMAS', name, s['x'] + 1, s['y'] + 1, f"{s['n']}, Terminál előtti taxiállomás", source='NEMESIS', parent=settle_code[s['n']], settlement=s['n'])
add('SZT', 'SZOLGALTATASI_TERULET', 'Belvárosi parkolási zóna (A)', 494, 510, 'Budapest V. kerület, belvárosi parkolási zóna', source='NEMESIS', parent=dist_code['V.'], county='Pest vármegye',
    settlement='Budapest', district='V.', postcode='1050', geom={'type': 'Polygon', 'coordinates': [[[489, 500], [500, 500], [500, 518], [489, 518], [489, 500]]]}, tags={'parkolasi_zona': 'A'})
add('SZT', 'SZOLGALTATASI_TERULET', 'Mentőszolgálati körzet – Pest-Belső', 500, 515, 'Budapest, pesti belső kerületek', source='NEMESIS', parent=bp['code'], county='Pest vármegye',
    settlement='Budapest', geom={'type': 'Polygon', 'coordinates': [[[488, 485], [525, 485], [525, 550], [488, 550], [488, 485]]]}, tags={'szolgalat': 'MENTOK'})

# buszmegállók: a fővárosi főutakon (felezőpont) – NEMESIS-bejegyzés a térkép utcáján
bus_streets = ['Andrássy út', 'Rákóczi Ferenc utca', 'Bartók Béla út', 'Váci utca', 'Hungária körút', 'Szent István körút', 'Margit körút', 'Árpád út', 'Fehérvári út', 'Könyves Kálmán körút', 'Kőbányai út', 'Üllői út']
bus = []
for n in bus_streets:
    st = next((p for p in places if p['name_hu'] == n and p['settlement'] == 'Budapest'), None)
    if not st: continue
    bus.append(add('BUS', 'BUSZMEGALLO', f"{n} (buszmegálló)", float(st['x']) + 0.4, float(st['y']) + 0.4, f"{st['address']}, buszmegálló", source='NEMESIS', parent=st['code'],
                   county='Pest vármegye', settlement='Budapest', district=st['district'], postcode=st['postcode']))

# ---------------- épületek ----------------
streets_by = {}
for p in places:
    if p['kind'] in ('UTCA', 'TER', 'SUGARUT') and p['settlement']:
        streets_by.setdefault(p['district'] or p['settlement'], []).append(p)
buildings, entrances, points, surfaces, pmap = [], [], [], [], []
used_addr = set()
def bcode(): return f'HW-EP-{len(buildings) + 1:05d}'
def street_in(area, salt):
    lst = sorted(streets_by.get(area, []), key=lambda p: p['code'])
    return lst[h(salt, len(lst))] if lst else None
def addr_for(st, salt):
    for k in range(50):
        no = 1 + h(salt + str(k), 140)
        a = (st['postcode'], f"{'Budapest' if st['settlement'] == 'Budapest' else st['settlement']}, {st['name_hu']} {no}.")
        if a not in used_addr: used_addr.add(a); return a
    raise SystemExit('nincs szabad házszám')
def parse_existing(addr):   # 'V. kerület, Szabadság tér 9.' → ('1050', 'Budapest, Szabadság tér 9.')
    m = re.match(r'^([IVX]+\.) kerület, (.+)$', addr)
    num = ROMAN[m.group(1)]; a = (f'1{num:02d}0', f'Budapest, {m.group(2)}'); used_addr.add(a); return m.group(1), a

def add_building(name, function, district_or_settle, salt, x=None, y=None, existing_addr=None, inst=None, inst_code=None, brand=None, hours=None, access=None, link_name=None, services=None, assets=None):
    if existing_addr:
        dn, (pc, address) = parse_existing(existing_addr)
        st = next((p for p in places if p['district'] == dn and address.split(', ', 1)[1].startswith(p['name_hu'] + ' ')), None)
        place = st['code'] if st else dist_code[dn]
    else:
        st = street_in(district_or_settle, salt)
        if not st: raise SystemExit(f'nincs utca: {district_or_settle}')
        pc, address = addr_for(st, salt); place = st['code']
        if x is None: x, y = float(st['x']) + (h(salt, 9) - 4) / 10, float(st['y']) + (h(salt + 'y', 9) - 4) / 10
    b = dict(code=bcode(), name_hu=name, function=function, place_code=place, postcode=pc, address=address, link_name=link_name,
             operator_type='INTEZMENY' if inst else 'VALLALKOZAS' if brand else 'ALLAM' if function in ('RAKTAR', 'GYAR') else 'NINCS',
             institution_brand=inst, institution_code=inst_code, retail_brand=brand, opening_hours=hours or {'*': ['00:00', '24:00']}, services=services or [],
             access=access or {'public': True}, assets=assets or [], x=round(x, 2), y=round(y, 2))
    buildings.append(b)
    bx, by = b['x'], b['y']
    entrances.append(dict(code=f'HW-BJ-{len(entrances) + 1:05d}', building_code=b['code'], name_hu='Főbejárat', kind='FO', access='PUBLIC', x=bx, y=round(by + 0.2, 2)))
    if inst:
        entrances.append(dict(code=f'HW-BJ-{len(entrances) + 1:05d}', building_code=b['code'], name_hu='Személyzeti bejárat', kind='SZEMELYZETI', access='STAFF', x=round(bx + 0.3, 2), y=by))
    if function in ('RENDORKAPITANYSAG', 'TUZOLTOSAG', 'MENTOALLOMAS', 'KULONLEGES_EGYSEG'):
        entrances.append(dict(code=f'HW-BJ-{len(entrances) + 1:05d}', building_code=b['code'], name_hu='Gépjármű-beálló', kind='GARAZS', access='STAFF', x=round(bx - 0.3, 2), y=by))
    return b

def add_point(b, kind, name, route, access='PUBLIC', dx=0.1, dy=0.1):
    p = dict(code=f'HW-IP-{len(points) + 1:05d}', building_code=b['code'] if b else None, place_code=None if b else None, kind=kind, name_hu=name, service_route=route, access=access,
             x=round(b['x'] + dx, 2), y=round(b['y'] + dy, 2))
    points.append(p); return p

OFFICE = {'mon': ['08:00', '18:00'], 'tue': ['08:00', '18:00'], 'wed': ['08:00', '18:00'], 'thu': ['08:00', '20:00'], 'fri': ['08:00', '16:00']}
SHOP = {'*': ['06:00', '22:00']}
NONSTOP = {'*': ['00:00', '24:00']}
# intézmények: a meglévő játékbeli helyszínekhez kötve (név szerint), a többi a fővárosban
INST_SITE = {
    'RENDORKAPITANYSAG': ('Nemesis Rendőr-főkapitányság', 'XIII. kerület, Teve utca 4.', 503.0, 478.0), 'BIROSAG': ('Nemesis Törvényszék', 'I. kerület, Fő utca 2.', 487.0, 509.0),
    'UGYESZSEG': ('Nemesis Főügyészség', 'V. kerület, Markó utca 16.', 493.0, 500.0), 'BV_INTEZET': ('Nemesis Büntetés-végrehajtási Intézet', 'X. kerület, Kozma utca 13.', 575.0, 512.0),
    'KORMANYABLAK': ('Nemesis Kormányablak', 'XIII. kerület, Váci út 62.', 500.0, 470.5), 'VAROSHAZA': ('Fővárosi Városháza', 'V. kerület, Móricz Zsigmond utca 76.', 495.569, 513.801),
    'ONKORMANYZAT': ('Fővárosi Önkormányzat (Nemesis)', 'V. kerület, Városház utca 9.', 499.0, 512.0), 'ADOHATOSAG': ('Nemesis Adó- és Pénzügyi Hivatal', 'V. kerület, Széchenyi utca 2.', 496.0, 508.5),
    'KOZPONTI_BANK': ('Nemesis Központi Bank', 'V. kerület, Szabadság tér 9.', 495.5, 503.0), 'KOZLEKEDESI_HATOSAG': ('Nemesis Közlekedési Hatóság', 'XIII. kerület, Lomb utca 1.', 507.0, 470.0),
    'TUZOLTOSAG': ('Nemesis Tűzoltó-parancsnokság', 'VIII. kerület, Dologház utca 1.', 505.0, 521.0), 'MENTOALLOMAS': ('Nemesis Mentőszolgálat', 'V. kerület, Markó utca 22.', 492.0, 498.5),
    'KORHAZ': ('Szent Rókus Kórház', 'VIII. kerület, Futó utca 5.', 498.995, 522.685),
}
INST_NEW = {'KULONLEGES_EGYSEG': 'XIV.', 'SURGOSSEGI': 'VIII.', 'AUTOSISKOLA': 'XI.', 'RENDORAKADEMIA': 'XII.', 'SZAKKEPZO': 'IX.', 'KOZUTKEZELO': 'X.'}
inst_buildings = {}
for (fn, code_, name, short, text, colors, tag, desc, icode, svc, shape) in INSTITUTIONS:
    hours = NONSTOP if fn in ('RENDORKAPITANYSAG', 'KULONLEGES_EGYSEG', 'MENTOALLOMAS', 'KORHAZ', 'SURGOSSEGI', 'TUZOLTOSAG', 'BV_INTEZET') else OFFICE
    access = {'public': fn not in ('KULONLEGES_EGYSEG',), 'staffArea': {'institution': icode, 'minRank': 3 if fn == 'KULONLEGES_EGYSEG' else 1}} if icode else {'public': True}
    assets = [f'HW-INST-{code_}-LOGO', f'HW-INST-{code_}-HOMLOKZAT', f'HW-INST-{code_}-TABLAK', f'HW-IKON-{fn}']
    if fn in INST_SITE:
        nm, ad, x, y = INST_SITE[fn]
        b = add_building(nm, fn, None, fn, x, y, existing_addr=ad, inst=code_, inst_code=icode, hours=hours, access=access, link_name=nm, services=[svc], assets=assets)
    else:
        b = add_building(f"{name} – központ" if fn == 'KULONLEGES_EGYSEG' else name, fn, INST_NEW[fn], fn, inst=code_, inst_code=icode, hours=hours, access=access, services=[svc], assets=assets)
    inst_buildings[fn] = b
    pk, route, acc = INST_POINT[fn]
    add_point(b, pk, {'MDT_TERMINAL': 'MDT-terminál (csak szolgálatban)', 'JARMU_KIADO': 'Szolgálati járműkiadó'}.get(pk, 'Ügyfélszolgálat'), route, acc)
    if fn == 'RENDORKAPITANYSAG': add_point(b, 'INFORMACIO', 'Feljelentés, ügyfélfogadás', '/api/gov/police', 'PUBLIC', -0.1, 0.1)
# kerületi rendőrkapitányságok és bankfiókok a meglévő helyszíneken
for nm, ad, x, y in [('V. kerületi Rendőrkapitányság', 'V. kerület, Hold utca 20.', 499.939, 512.893), ('VIII. kerületi Rendőrkapitányság', 'VIII. kerület, Práter utca 72.', 489.593, 528.974),
                     ('XI. kerületi Rendőrkapitányság', 'XI. kerület, Minerva utca 117.', 464.738, 529.84), ('X. kerületi Rendőrkapitányság', 'X. kerület, Vas utca 71.', 559.291, 496.97)]:
    b = add_building(nm, 'RENDORKAPITANYSAG', None, nm, x, y, existing_addr=ad, inst='NRK', inst_code='RENDORSEG', hours=NONSTOP,
                     access={'public': True, 'staffArea': {'institution': 'RENDORSEG', 'minRank': 1}}, link_name=nm, services=['/api/gov/police'], assets=['HW-INST-NRK-LOGO', 'HW-INST-NRK-HOMLOKZAT'])
    add_point(b, 'MDT_TERMINAL', 'MDT-terminál (csak szolgálatban)', 'GET /api/gov/police (MDT)', 'DUTY')
brand_buildings = {}
EXISTING_BRANCH = {
    'NEMESIS_NEMZETI_BANK': [('Nemesis Nemzeti Bank – V. kerületi fiók', 'V. kerület, Nap utca 2.', 497.084, 511.774), ('Nemesis Nemzeti Bank – XIII. kerületi fiók', 'XIII. kerület, Széchenyi István utca 56.', 492.964, 474.904),
                             ('Nemesis Nemzeti Bank – XI. kerületi fiók', 'XI. kerület, Áldás utca 106.', 452.637, 529.782)],
    'PANNON_PETROL': [('Pannon Petrol töltőállomás', 'XIII. kerület, Bajcsy-Zsilinszky utca 89.', 490.394, 477.712), ('Pannon Petrol töltőállomás', 'XI. kerület, Hattyú utca 11.', 455.6, 523.297),
                      ('Pannon Petrol töltőállomás', 'X. kerület, Erkel utca 30.', 567.552, 516.063)],
}
AREAS = ['V.', 'VI.', 'VII.', 'VIII.', 'IX.', 'XI.', 'XIII.', 'III.', 'XIV.', 'X.', 'XXI.', 'II.', 'XII.', 'IV.', 'XVIII.', 'XIX.']
OUTSIDE = {'ALFOLD_ENERGIA': 'Győr', 'DUNAKAVICS_HOTEL': 'Siófok', 'NEONBARKA': 'Siófok', 'SZEKER_LOGISZTIKA': 'Székesfehérvár', 'PAJTA_ABC': 'Pécs', 'GARAS_TAKAREK': 'Vác'}
for k, (bc, name, cat, colors, tag, desc, act, shape) in enumerate(RETAIL):
    hours = NONSTOP if cat in ('BENZINKUT', 'EV_TOLTO', 'SZALLODA') else {'*': ['18:00', '04:00']} if cat == 'SZORAKOZOHELY' else OFFICE if cat in ('BANKFIOK', 'BIZTOSITO', 'INGATLANIRODA', 'FUTARSZOLGALAT', 'FUVAROZO') else SHOP
    assets = [f'HW-BRAND-{bc}-LOGO', f'HW-BRAND-{bc}-FELIRAT', f'HW-IKON-{cat}']
    pk, route = CATEGORY_SERVICE[cat]
    sites = EXISTING_BRANCH.get(bc)
    if sites:
        for nm, ad, x, y in sites:
            b = add_building(nm, cat, None, nm + ad, x, y, existing_addr=ad, brand=bc, hours=hours, link_name=nm, services=[route], assets=assets)
            add_point(b, pk, CATEGORY_HU[cat], route)
            if cat == 'BANKFIOK': add_point(b, 'ATM', 'Bankautomata', '/api/economy (ATM)', 'PUBLIC', 0.15, -0.1)
            brand_buildings.setdefault(bc, b)
        continue
    area = OUTSIDE.get(bc) or AREAS[k % len(AREAS)]
    b = add_building(f"{name}", cat, area, bc, brand=bc, hours=hours, services=[route], assets=assets)
    add_point(b, pk, CATEGORY_HU[cat], route)
    brand_buildings[bc] = b
# egyéb meglévő helyszínek (raktár, gyár, autóházak) épületként – a meglévő helyszínhez kötve
for nm, ad, fn, x, y in [('Csepeli Kikötői Raktár', 'XXI. kerület, Dembinszky utca 6.', 'RAKTAR', 553.667, 527.938), ('Kőbányai Logisztikai Raktár', 'X. kerület, Harmat utca 25.', 'RAKTAR', 565.578, 501.311),
                         ('Csepeli Acélmű', 'XXI. kerület, Királyerdő utca 106.', 'GYAR', 545.543, 529.482), ('Budaörsi Autóház', 'XI. kerület, Dózsa György út 52.', 'AUTOKERESKEDES', 462.398, 526.281),
                         ('Kőbányai Használtautó Telep', 'X. kerület, Róbert Károly körút 66.', 'HASZNALTAUTO', 560.435, 506.152)]:
    b = add_building(nm, fn, None, nm, x, y, existing_addr=ad, link_name=nm, hours=OFFICE if fn in ('RAKTAR', 'GYAR') else SHOP,
                     access={'public': fn not in ('RAKTAR', 'GYAR'), 'staffArea': {'business': True}})
    if fn in ('AUTOKERESKEDES', 'HASZNALTAUTO'): add_point(b, 'BOLT_PENZTAR', CATEGORY_HU[fn], CATEGORY_SERVICE[fn][1])
    else: add_point(b, 'MUNKAHELY', 'Munkahelyi belépés', '/api/work', 'STAFF')

# helyszíni (épülethez nem kötött) pontok: buszmegálló, taxiállomás, parkoló
for p in places:
    if p['kind'] in ('BUSZMEGALLO', 'TAXIALLOMAS', 'PARKOLO') and p['settlement'] in ('Budapest', 'Budaörsi Nemzetközi Repülőtér'):
        kind = {'BUSZMEGALLO': 'BUSZMEGALLO', 'TAXIALLOMAS': 'TAXIALLOMAS', 'PARKOLO': 'PARKOLO'}[p['kind']]
        route = {'BUSZMEGALLO': '/api/work (BUSZSOFOR) – menetrend', 'TAXIALLOMAS': 'POST /api/work/taxi/request', 'PARKOLO': 'POST /api/auto/parking/start'}[kind]
        points.append(dict(code=f'HW-IP-{len(points) + 1:05d}', building_code=None, place_code=p['code'], kind=kind, name_hu=p['name_hu'], service_route=route, access='PUBLIC', x=p['x'], y=p['y']))

# ---------------- reklámfelületek ----------------
def surf(kind, name, fee, size, x, y, place=None, building=None, game='NONE'):
    surfaces.append(dict(code=f'HW-RF-{len(surfaces) + 1:04d}', kind=kind, name_hu=name, place_code=place, building_code=building, x=round(x, 2) if x is not None else None,
                         y=round(y, 2) if y is not None else None, daily_fee=fee, size_px=size, game_display=game))
for n in ['M1 autópálya', 'M7 autópálya', 'M0 körgyűrű', 'M5 autópálya']:
    p = next((q for q in places if q['name_hu'] == n), None)
    if p: surf('OPLAKAT', f'Óriásplakát – {n}', 6000, '1024x512', float(p['x']) + 0.5, float(p['y']), place=p['code'])
for n in ['Andrássy út', 'Hungária körút', 'Bartók Béla út', 'Szent István körút']:
    p = next((q for q in places if q['name_hu'] == n and q['settlement'] == 'Budapest'), None)
    if p: surf('OPLAKAT', f'Óriásplakát – {n}', 4500, '1024x512', float(p['x']) + 0.3, float(p['y']) - 0.3, place=p['code'])
for b in bus[:6]: surf('BUSZMEGALLO', f"Utasváró-reklám – {b['name_hu']}", 1500, '512x1024', float(b['x']), float(b['y']) + 0.1, place=b['code'])
for bc in ['SZOTTES_DIVAT', 'KIFLI_KALACS', 'ZACC_KAVEZO', 'NAGYKOSAR']:
    b = brand_buildings[bc]; surf('KIRAKAT', f"Kirakat – {b['name_hu']}", 800, '1024x512', b['x'], b['y'], building=b['code'])
for n, dn in [('Digitális tábla – Belváros', 'V.'), ('Digitális tábla – Terézváros', 'VI.'), ('Digitális tábla – Újbuda', 'XI.')]:
    d = next(x for x in M['districts'] if x['n'] == dn); surf('DIGITALIS', n, 3500, '1024x512', d['x'] + 0.6, d['y'] - 0.6, place=dist_code[dn])
for b in [x for x in buildings if x['retail_brand'] == 'PANNON_PETROL'][:3]: surf('BENZINKUT', f"Kútoszlop-reklám – {b['address']}", 1200, '512x512', b['x'], b['y'], building=b['code'])
for n, dn in [('Városi információs tábla – Kossuth tér', 'V.'), ('Városi információs tábla – Széll Kálmán tér', 'II.')]:
    d = next(x for x in M['districts'] if x['n'] == dn); surf('VAROSI_INFO', n, 900, '512x1024', d['x'] - 0.5, d['y'] + 0.5, place=dist_code[dn])
surf('WEB', 'Webes hirdetési sáv – NEMESIS főoldal', 2500, '1024x256', None, None)
surf('TELEFON', 'IC telefonos hirdetés – NemesisNet', 2000, '512x1024', None, None)
for bc in ['ROMKERT', 'VASAKARAT']:
    b = brand_buildings[bc]; surf('VALLALKOZAS', f"Saját homlokzati reklám – {b['name_hu']}", 600, '1024x512', b['x'], b['y'], building=b['code'])

# ---------------- FiveM (GTA V) leképezés: a fejlesztői bemutatóterület (közösségi referencia-koordináták, KALIBRÁLANDÓ) ----------------
def bfind(pred): return next(b for b in buildings if pred(b))
police = bfind(lambda b: b['name_hu'] == 'Nemesis Rendőr-főkapitányság')
bank = bfind(lambda b: b['name_hu'] == 'Nemesis Nemzeti Bank – V. kerületi fiók')
fuel = bfind(lambda b: b['retail_brand'] == 'PANNON_PETROL')
grocery = brand_buildings['SARKI_KAMRA']
for ent, code_, (x, y, z, hd, cp) in [
    ('BUILDING', police['code'], (441.00, -981.90, 30.69, 90, 'RENDORSEG')), ('BUILDING', bank['code'], (149.46, -1040.46, 29.37, 340, 'BANK_LEGIO')),
    ('BUILDING', fuel['code'], (-70.21, -1761.79, 29.53, 0, 'KUT_GROVE')), ('BUILDING', grocery['code'], (25.74, -1347.30, 29.49, 270, 'ABC_INNOCENCE')),
]:
    pmap.append(dict(entity=ent, entity_code=code_, platform='FIVEM', x=x, y=y, z=z, heading=hd, catalog_point=cp))
    for p in points:
        if p['building_code'] == code_:
            pmap.append(dict(entity='POINT', entity_code=p['code'], platform='FIVEM', x=x, y=y, z=z, heading=hd, catalog_point=cp))
taxi_place = next(p for p in places if p['name_hu'] == 'Taxiállomás – Belváros')
pmap.append(dict(entity='PLACE', entity_code=taxi_place['code'], platform='FIVEM', x=903.90, y=-170.90, z=74.08, heading=0, catalog_point='TAXI_TELEP'))
for p in points:
    if p['place_code'] == taxi_place['code']: pmap.append(dict(entity='POINT', entity_code=p['code'], platform='FIVEM', x=903.9, y=-170.9, z=74.08, heading=0, catalog_point='TAXI_TELEP'))
# utcatáblák helyei a bemutatóterületen: a FiveM-katalógus utcanevei (catalog 'street') – a magyar térkép utcáihoz kötve
for n, (x, y, z, hd) in [('Andrássy út', (160.0, -1030.0, 29.3, 340)), ('Kossuth Lajos utca', (35.0, -1340.0, 29.3, 270)), ('Teve utca', (430.0, -975.0, 30.7, 90)),
                         ('Szabadság tér', (200.0, -925.0, 30.7, 144)), ('Rákóczi Ferenc utca', (-60.0, -1750.0, 29.4, 50))]:
    p = next((q for q in places if q['name_hu'] == n and q['settlement'] == 'Budapest'), None)
    if p: pmap.append(dict(entity='PLACE', entity_code=p['code'], platform='FIVEM', x=x, y=y, z=z, heading=hd, catalog_point=None))
# reklámfelületek a bemutatóterületen (textúrázott jelölő – DrawMarker 9-es típus futásidejű textúrával)
demo_surfaces = []
for name, (x, y, z, hd) in [('Bemutató óriásplakát – Légió tér', (225.0, -905.0, 33.5, 160)), ('Bemutató utasváró-reklám – Andrássy út', (170.0, -1020.0, 30.5, 340)),
                            ('Bemutató kútoszlop – Rákóczi út', (-60.0, -1770.0, 31.5, 50))]:
    surfaces.append(dict(code=f'HW-RF-{len(surfaces) + 1:04d}', kind='OPLAKAT' if 'plakát' in name else 'BUSZMEGALLO' if 'utasváró' in name else 'BENZINKUT', name_hu=name,
                         place_code=None, building_code=fuel['code'] if 'kút' in name else None, x=None, y=None, daily_fee=1000, size_px='1024x512', game_display='FIVEM_TEXTURED_MARKER'))
    pmap.append(dict(entity='AD_SURFACE', entity_code=surfaces[-1]['code'], platform='FIVEM', x=x, y=y, z=z, heading=hd, catalog_point=None))
    demo_surfaces.append(surfaces[-1]['code'])

# ---------------- kimenet ----------------
assert len({p['code'] for p in places}) == len(places)
def q(v):
    if v is None: return 'NULL'
    if isinstance(v, bool): return 'true' if v else 'false'
    if isinstance(v, (int, float)): return str(v)
    if isinstance(v, (dict, list)): return "'" + json.dumps(v, ensure_ascii=False).replace("'", "''") + "'::jsonb"
    return "'" + str(v).replace("'", "''") + "'"
out = ['-- NEMESIS CORE 12.0 – HUNGARIAN WORLD kezdőadatok. GENERÁLT: world-hu/tools/gen_world.py (forrás: a magyar térkép adatai, map.html).',
       '-- A helyszínnevek a meglévő magyar térkép nevei (változatlanul). Az eredeti név csak ott, ahol a térképforrás igazoltan tartalmazza.',
       '-- Az irányítószámok és házszámok VIRTUÁLISAK. A FiveM-koordináták közösségi referenciák – KALIBRÁLANDÓK (verified = false).', 'SET CONSTRAINTS ALL DEFERRED;']
cols = ['code', 'kind', 'name_hu', 'original_name', 'original_source', 'parent_code', 'county', 'settlement', 'district', 'postcode', 'address', 'x', 'y', 'geom', 'tags', 'source']
for k in range(0, len(places), 200):
    out.append(f"INSERT INTO world_places ({', '.join(cols)}) VALUES\n" + ',\n'.join('(' + ', '.join(q(p[c]) for c in cols) + ')' for p in places[k:k + 200]) + ';')
for (fn, code_, name, short, text, colors, tag, desc, icode, svc, shape) in INSTITUTIONS:
    assets = {'logo': f'HW-INST-{code_}-LOGO', 'homlokzat': f'HW-INST-{code_}-HOMLOKZAT', 'tablak': f'HW-INST-{code_}-TABLAK', 'ikon': f'HW-IKON-{fn}'}
    out.append(f"INSERT INTO world_institution_brands (code, function, name_hu, short_name, building_text, colors, tagline, description, institution_code, nemesis_service, assets) VALUES "
               f"({q(code_)}, {q(fn)}, {q(name)}, {q(short)}, {q(text)}, {q(colors)}, {q(tag)}, {q(desc)}, {q(icode)}, {q(svc)}, {q(assets)});")
for (bc, name, cat, colors, tag, desc, act, shape) in RETAIL:
    assets = {'logo': f'HW-BRAND-{bc}-LOGO', 'felirat': f'HW-BRAND-{bc}-FELIRAT', 'ikon': f'HW-IKON-{cat}', 'reklam': f'HW-AD-{bc}'}
    out.append(f"INSERT INTO retail_brands (code, name_hu, category, colors, tagline, description, business_activity, assets, trademark_note) VALUES "
               f"({q(bc)}, {q(name)}, {q(cat)}, {q(colors)}, {q(tag)}, {q(desc)}, {q(act)}, {q(assets)}, {q('Fiktív munkanév (köznévi összetétel); védjegy-adatbázisban nem ellenőrzött – végleges használat előtt jogi ellenőrzés.')});")
bcols = ['code', 'name_hu', 'function', 'place_code', 'postcode', 'address', 'operator_type', 'institution_brand', 'institution_code', 'retail_brand', 'opening_hours', 'services', 'access', 'x', 'y']
out.append(f"INSERT INTO world_buildings ({', '.join(bcols)}, assets) VALUES\n" + ',\n'.join('(' + ', '.join(q(b[c]) for c in bcols) + ', ' + ("ARRAY[" + ','.join(q(a) for a in b['assets']) + "]::text[]" if b['assets'] else "'{}'::text[]") + ')' for b in buildings) + ';')
out.append('-- a meglévő térképi helyszínek összekötése (név szerint; ha az adatbázisban megvannak)')
for b in buildings:
    if b['link_name']: out.append(f"UPDATE world_buildings SET map_location_id = (SELECT id FROM map_locations WHERE name = {q(b['link_name'])} AND deleted_at IS NULL ORDER BY public_id LIMIT 1) WHERE code = {q(b['code'])};")
ecols = ['code', 'building_code', 'name_hu', 'kind', 'access', 'x', 'y']
out.append(f"INSERT INTO world_entrances ({', '.join(ecols)}) VALUES\n" + ',\n'.join('(' + ', '.join(q(e[c]) for c in ecols) + ')' for e in entrances) + ';')
pcols = ['code', 'building_code', 'place_code', 'kind', 'name_hu', 'service_route', 'access', 'x', 'y']
out.append(f"INSERT INTO world_points ({', '.join(pcols)}) VALUES\n" + ',\n'.join('(' + ', '.join(q(p[c]) for c in pcols) + ')' for p in points) + ';')
scols = ['code', 'kind', 'name_hu', 'place_code', 'building_code', 'x', 'y', 'daily_fee', 'size_px', 'game_display']
out.append(f"INSERT INTO ad_surfaces ({', '.join(scols)}) VALUES\n" + ',\n'.join('(' + ', '.join(q(s[c]) for c in scols) + ')' for s in surfaces) + ';')
mcols = ['entity', 'entity_code', 'platform', 'x', 'y', 'z', 'heading', 'catalog_point']
out.append(f"INSERT INTO world_platform_map ({', '.join(mcols)}, verified_note) VALUES\n" + ',\n'.join('(' + ', '.join(q(m[c]) for c in mcols) + ", 'Közösségi referencia-koordináta – az első valódi kliensteszten kalibrálandó (/nmpos).')" for m in pmap) + ';')
out.append("""-- 1. publikált verzió (a játékadapter csak publikált pillanatképet olvas)
INSERT INTO world_versions (version, note, snapshot, checks, published) SELECT 1, 'CORE 12.0 kezdő magyar világ (generált)', jsonb_build_object(
  'places', (SELECT jsonb_agg(to_jsonb(p) - 'created_at' - 'updated_at' - 'updated_by' ORDER BY code) FROM world_places p),
  'buildings', (SELECT jsonb_agg(to_jsonb(b) - 'created_at' - 'updated_at' - 'updated_by' - 'map_location_id' ORDER BY code) FROM world_buildings b),
  'entrances', (SELECT jsonb_agg(to_jsonb(e) ORDER BY code) FROM world_entrances e),
  'points', (SELECT jsonb_agg(to_jsonb(p) ORDER BY code) FROM world_points p),
  'adSurfaces', (SELECT jsonb_agg(to_jsonb(s) ORDER BY code) FROM ad_surfaces s),
  'platformMap', (SELECT jsonb_agg(to_jsonb(m) - 'updated_at' ORDER BY entity, entity_code) FROM world_platform_map m)),
  '{"ok": true, "generated": true}'::jsonb, true;""")
open(os.path.join(ROOT, 'apps', 'api', 'migrations', '0046_core120_world_data.sql'), 'w').write('\n'.join(out) + '\n')
for name, obj in [('places', places), ('buildings', buildings), ('entrances', entrances), ('points', points), ('ad_surfaces', surfaces), ('platform_map', pmap)]:
    json.dump(obj, open(os.path.join(DATA, f'{name}.json'), 'w'), ensure_ascii=False, indent=0)
json.dump([dict(function=i[0], code=i[1], name=i[2], short=i[3], text=i[4], colors=i[5], tagline=i[6], desc=i[7], institution=i[8], service=i[9], shape=i[10]) for i in INSTITUTIONS],
          open(os.path.join(DATA, 'institutions.json'), 'w'), ensure_ascii=False, indent=1)
json.dump([dict(code=r[0], name=r[1], category=r[2], categoryHu=CATEGORY_HU[r[2]], colors=r[3], tagline=r[4], desc=r[5], activity=r[6], shape=r[7]) for r in RETAIL],
          open(os.path.join(DATA, 'retail_brands.json'), 'w'), ensure_ascii=False, indent=1)
from collections import Counter
print('helyszín', len(places), dict(Counter(p['kind'] for p in places)))
print('eredeti névvel', sum(1 for p in places if p['original_name']))
print('épület', len(buildings), 'bejárat', len(entrances), 'pont', len(points), 'reklámfelület', len(surfaces), 'FiveM-leképezés', len(pmap))
