"""
NEMESIS Hungarian Assets – grafikai forrásfájlok generálása (CORE 11.0).

Minden kép SAJÁT, programból generált vektorgrafika (SVG). A PNG-k az SVG-kből rsvg-convert-tel készülnek.
Betűtípusok (nem beágyazva, név szerint hivatkozva): DejaVu Sans (Bitstream Vera/DejaVu licenc), Anton és Archivo Black (SIL OFL 1.1).
Valós szervezet logója, címere, valós márka vagy védett minta NEM szerepel; a valós magyar szolgálati színvilág csak hangulati referencia.

FONTOS: ezek LÁTVÁNYTERVEK / TEXTÚRAFORRÁSOK. Egy PNG/SVG nem kész játéktextúra, nem YTD, és nem bizonyítja a játékbeli megjelenést.
Futtatás: python3 tools/build_assets.py   (majd: python3 tools/manifest.py)
"""
import json, os, subprocess, sys, math
sys.path.insert(0, os.path.dirname(__file__))
from vehicle_data import build, INSTITUTIONS
from uniform_data import UNIFORMS

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
FONT = "DejaVu Sans, Arial, sans-serif"
HEAD = "Archivo Black, DejaVu Sans, sans-serif"

def save(rel, svg, png_w=None):
    p = os.path.join(ROOT, rel); os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, 'w').write(svg)
    if png_w:
        subprocess.run(['rsvg-convert', '-w', str(png_w), '-o', p[:-4] + '.png', p], check=True)

def svg(w, h, body, title):
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">\n<title>{title}</title>\n<!-- NEMESIS Hungarian Assets – saját készítésű forrás (CC0 a projekt részére). Szerkeszthető: a szövegek <text> elemek. -->\n{body}\n</svg>\n'

# ---------------------------------------------------------------- márkalogók
def shape(kind, c1, c2, c3):
    if kind == 'wave':
        return f'<circle cx="256" cy="200" r="150" fill="{c1}"/><path d="M116 215 C170 160 220 270 276 215 S380 160 396 205 L396 240 C350 200 320 290 256 250 S160 210 116 260 Z" fill="{c2}"/><path d="M130 280 C190 235 230 320 290 280 S370 245 385 270" stroke="{c3}" stroke-width="14" fill="none" stroke-linecap="round"/>'
    if kind == 'shield':
        return f'<path d="M256 52 L392 98 L392 210 C392 300 330 350 256 382 C182 350 120 300 120 210 L120 98 Z" fill="{c1}" stroke="{c2}" stroke-width="12"/><path d="M256 110 L300 200 L256 290 L212 200 Z" fill="{c2}"/><text x="256" y="228" font-family="{HEAD}" font-size="64" text-anchor="middle" fill="{c1}">P</text>'
    if kind == 'mountain':
        return f'<circle cx="256" cy="210" r="160" fill="{c2}"/><path d="M96 320 L200 150 L250 230 L300 120 L416 320 Z" fill="{c1}"/><path d="M300 120 L330 168 L312 160 L300 178 L285 160 L272 170 Z" fill="{c2}"/><rect x="96" y="318" width="320" height="16" fill="{c3}"/>'
    if kind == 'arrow':
        return f'<path d="M80 300 L300 80 L430 80 L250 260 L380 260 L330 330 L80 330 Z" fill="{c1}"/><path d="M110 315 L300 125" stroke="{c3}" stroke-width="16"/><path d="M260 300 L420 140" stroke="{c2}" stroke-width="22"/>'
    if kind == 'gear':
        teeth = ''.join(f'<rect x="242" y="44" width="28" height="56" rx="4" fill="{c1}" transform="rotate({a} 256 210)"/>' for a in range(0, 360, 30))
        return teeth + f'<circle cx="256" cy="210" r="135" fill="{c1}"/><circle cx="256" cy="210" r="70" fill="{c2}"/><path d="M226 210 L256 160 L286 210 L256 260 Z" fill="{c1}"/>'
    if kind == 'wing':
        return f'<circle cx="256" cy="210" r="110" fill="{c1}"/><path d="M146 200 C60 170 40 120 60 90 C110 150 170 160 200 160 Z" fill="{c3}"/><path d="M366 200 C452 170 472 120 452 90 C402 150 342 160 312 160 Z" fill="{c3}"/><circle cx="256" cy="210" r="60" fill="none" stroke="{c2}" stroke-width="16"/><rect x="196" y="202" width="120" height="16" fill="{c2}"/>'
    if kind == 'box':
        return f'<path d="M256 60 L410 140 L410 300 L256 380 L102 300 L102 140 Z" fill="{c1}"/><path d="M256 60 L410 140 L256 220 L102 140 Z" fill="{c3}"/><path d="M256 220 L256 380" stroke="{c2}" stroke-width="12"/>'
    if kind == 'bolt':
        return f'<circle cx="256" cy="210" r="160" fill="{c2}"/><path d="M180 260 C150 170 220 90 340 80 C350 190 300 270 200 280 Z" fill="{c1}"/><path d="M285 110 L230 215 L270 215 L235 310 L320 185 L278 185 L305 110 Z" fill="{c3}" stroke="{c2}" stroke-width="6"/>'
    return ''

def brands():
    out = []
    for b in json.load(open(os.path.join(ROOT, 'data', 'brands.json'))):
        c1, c2, c3 = b['colors']
        body = f'<rect width="512" height="512" fill="none"/>{shape(b["shape"], c1, c2, c3)}<text x="256" y="452" font-family="{HEAD}" font-size="64" letter-spacing="6" text-anchor="middle" fill="{c1 if b["code"] not in ("PANNOR",) else c2}">{b["name"].upper()}</text>'
        save(f'brands/{b["code"]}/logo.svg', svg(512, 512, body, f'{b["name"]} logó'), 512)
        # márkaarculati lap: szín, felirat, kereskedői megjelenés
        sw = ''.join(f'<rect x="{60 + i * 170}" y="420" width="150" height="90" fill="{c}" stroke="#999"/><text x="{135 + i * 170}" y="535" font-family="{FONT}" font-size="20" text-anchor="middle" fill="#333">{c}</text>' for i, c in enumerate(b['colors']))
        sheet = f'<rect width="1200" height="700" fill="#FAFAF7"/><g transform="translate(40 40) scale(0.62)">{shape(b["shape"], c1, c2, c3)}</g>' \
                f'<text x="400" y="120" font-family="{HEAD}" font-size="72" fill="{c1 if b["code"] != "PANNOR" else "#1B1B1F"}">{b["name"].upper()}</text>' \
                f'<text x="400" y="175" font-family="{FONT}" font-size="30" fill="#333">{b["segment"]} · {b["tagline"]}</text>' \
                f'<foreignObject x="400" y="200" width="760" height="200"><div xmlns="http://www.w3.org/1999/xhtml" style="font:22px DejaVu Sans;color:#444">{b["desc"]}<br/><br/><b>Kereskedői megjelenés:</b> {b["dealer"]}</div></foreignObject>' \
                f'<text x="60" y="400" font-family="{FONT}" font-size="22" fill="#333">Arculati színek</text>{sw}' \
                f'<text x="60" y="660" font-family="{FONT}" font-size="18" fill="#888">NEMESIS RP – fiktív márka, munkanév (védjegy nem ellenőrzött). Saját készítésű arculati lap.</text>'
        save(f'brands/{b["code"]}/arculat.svg', svg(1200, 700, sheet, f'{b["name"]} arculati lap'), 1200)
        out.append(b['code'])
    return out

# ---------------------------------------------------------------- intézményi emblémák
def emblem_shape(kind, c1, c2, c3):
    base = f'<circle cx="200" cy="200" r="180" fill="{c1}" stroke="{c3}" stroke-width="10"/><circle cx="200" cy="200" r="150" fill="none" stroke="{c2}" stroke-width="4"/>'
    if kind == 'star':
        pts = ' '.join(f'{200 + (90 if i % 2 == 0 else 38) * math.sin(math.pi * i / 6):.1f},{200 - (90 if i % 2 == 0 else 38) * math.cos(math.pi * i / 6):.1f}' for i in range(12))
        return base + f'<polygon points="{pts}" fill="{c3}" stroke="{c2}" stroke-width="4"/>'
    if kind == 'cross':
        return f'<circle cx="200" cy="200" r="180" fill="{c2}"/><circle cx="200" cy="200" r="150" fill="{c1}"/><path d="M170 100 h60 v70 h70 v60 h-70 v70 h-60 v-70 h-70 v-60 h70 z" fill="{c2}"/><circle cx="200" cy="200" r="22" fill="{c3}"/>'
    if kind == 'flame':
        return base + f'<path d="M200 90 C250 150 270 190 250 250 C240 280 215 300 200 300 C170 300 140 275 140 235 C140 195 170 175 175 140 C190 170 195 180 205 190 C215 160 210 120 200 90 Z" fill="{c3}"/><path d="M200 190 C225 220 230 250 200 280 C175 260 180 230 200 190 Z" fill="{c2}"/>'
    if kind == 'wheel':
        spokes = ''.join(f'<rect x="196" y="110" width="8" height="90" fill="{c2}" transform="rotate({a} 200 200)"/>' for a in range(0, 360, 45))
        return base + f'<circle cx="200" cy="200" r="95" fill="none" stroke="{c2}" stroke-width="16"/>{spokes}<circle cx="200" cy="200" r="26" fill="{c3}"/>'
    if kind == 'cone':
        return base + f'<path d="M200 90 L270 290 L130 290 Z" fill="{c2}"/><rect x="155" y="170" width="90" height="22" fill="{c1}"/><rect x="140" y="230" width="120" height="22" fill="{c1}"/><rect x="110" y="290" width="180" height="20" fill="{c3}"/>'
    if kind == 'taxi':
        return f'<rect x="20" y="80" width="360" height="240" rx="40" fill="{c1}" stroke="{c2}" stroke-width="12"/>' + ''.join(f'<rect x="{40 + i * 40}" y="{250 + (i % 2) * 20}" width="40" height="20" fill="{c2}"/>' for i in range(8)) + f'<text x="200" y="220" font-family="{HEAD}" font-size="96" text-anchor="middle" fill="{c2}">TAXI</text>'
    if kind == 'key':
        return base + f'<circle cx="160" cy="200" r="45" fill="none" stroke="{c2}" stroke-width="18"/><rect x="200" y="191" width="110" height="18" fill="{c2}"/><rect x="270" y="209" width="16" height="30" fill="{c2}"/><rect x="295" y="209" width="16" height="22" fill="{c2}"/>'
    return base

def emblems():
    for i in INSTITUTIONS:
        c1, c2, c3 = i['colors']
        body = emblem_shape(i['emblem'], c1, c2, c3) + (f'<text x="200" y="392" font-family="{HEAD}" font-size="34" text-anchor="middle" fill="#222">{i["short"]}</text>' if i['emblem'] != 'taxi' else '')
        save(f'emblems/{i["code"]}/emblem.svg', svg(400, 400, body, f'{i["name"]} – embléma (fiktív)'), 400)

# ---------------------------------------------------------------- járműfestések (oldalnézeti festési terv)
SIL = {
 'sedan':  'M60 330 L120 330 C130 280 200 280 215 330 L560 330 C570 280 640 280 655 330 L740 330 L740 270 L690 250 L560 190 L330 185 L240 240 L80 260 Z',
 'unmarked': 'M60 330 L120 330 C130 280 200 280 215 330 L560 330 C570 280 640 280 655 330 L740 330 L740 270 L690 250 L560 190 L330 185 L240 240 L80 260 Z',
 'taxi':   'M60 330 L120 330 C130 280 200 280 215 330 L560 330 C570 280 640 280 655 330 L740 330 L740 270 L690 250 L560 190 L330 185 L240 240 L80 260 Z',
 'suv':    'M60 335 L120 335 C130 275 210 275 225 335 L560 335 C570 275 650 275 665 335 L745 335 L745 250 L700 235 L620 160 L260 160 L200 230 L70 245 Z',
 'van':    'M50 340 L110 340 C120 280 200 280 215 340 L570 340 C580 280 660 280 675 340 L750 340 L750 140 L230 140 L150 230 L55 250 Z',
 'pickup': 'M60 335 L120 335 C130 275 210 275 225 335 L560 335 C570 275 650 275 665 335 L745 335 L745 255 L470 255 L470 170 L300 165 L230 235 L70 248 Z',
 'truck':  'M40 345 L100 345 C110 285 190 285 205 345 L520 345 C530 285 610 285 625 345 L760 345 L760 120 L250 120 L250 345 M40 345 L40 200 L120 160 L240 160 L240 345',
 'bus':    'M30 345 L90 345 C100 290 170 290 185 345 L600 345 C610 290 680 290 695 345 L770 345 L770 110 L60 110 L30 160 Z',
 'moto':   'M200 330 C200 280 280 280 280 330 C280 380 200 380 200 330 M520 330 C520 280 600 280 600 330 C600 380 520 380 520 330 M240 330 L330 240 L470 240 L560 330 M330 240 L360 190 L430 190 L470 240',
 'machine':'M80 340 L720 340 L720 300 L640 300 L640 180 L420 180 L420 240 L120 240 L80 280 Z',
}
WHEELS = {'sedan': [(167, 330), (607, 330)], 'unmarked': [(167, 330), (607, 330)], 'taxi': [(167, 330), (607, 330)], 'suv': [(175, 335), (615, 335)],
  'van': [(162, 340), (622, 340)], 'pickup': [(175, 335), (615, 335)], 'truck': [(152, 345), (572, 345)], 'bus': [(137, 345), (647, 345)], 'machine': [(160, 345), (640, 345)]}
def livery(v, inst):
    kind = v['livery']; base, c2, c3 = (inst['colors'] if inst else ['#FFFFFF', '#333333', '#F57C00'])
    if v['code'] in ('AUTOMENTO', 'FUTAR', 'EPITO_MIXER', 'EPITO_KOTRO', 'MEZO_TRAKTOR'):
        base, c2, c3 = {'AUTOMENTO': ('#F2A900', '#222222', '#FFFFFF'), 'FUTAR': ('#2E7D32', '#FFFFFF', '#FFD400'), 'EPITO_MIXER': ('#F2A900', '#333333', '#FFFFFF'), 'EPITO_KOTRO': ('#F2A900', '#222222', '#FFFFFF'), 'MEZO_TRAKTOR': ('#4E6B2F', '#E0C068', '#FFFFFF')}[v['code']]
    text = inst['text'] if inst else {'AUTOMENTO': 'AUTÓMENTÉS', 'FUTAR': 'FUTÁRSZOLGÁLAT', 'EPITO_MIXER': 'ÉPÍTŐIPAR', 'EPITO_KOTRO': 'ÉPÍTŐIPAR', 'MEZO_TRAKTOR': 'GAZDASÁG'}.get(v['code'], '')
    path = SIL[kind]
    fill = '#C8CCD2' if kind == 'unmarked' else base
    clip = f'<clipPath id="b"><path d="{path}"/></clipPath>'
    stripes = ''
    if kind == 'unmarked':
        stripes = f'<text x="400" y="300" font-family="{FONT}" font-size="18" text-anchor="middle" fill="#666">jelöletlen – csak rejtett fényjelző a hűtőrácsban és a hátsó szélvédőn</text>'
    elif kind == 'moto':
        stripes = ''
    else:
        if inst and inst['code'] == 'NRSZ':   # kék alap, sárga-fehér kockasor (saját minta)
            stripes = ''.join(f'<rect x="{x}" y="262" width="24" height="12" fill="{c3 if (x // 24) % 2 == 0 else c2}"/><rect x="{x}" y="274" width="24" height="12" fill="{c2 if (x // 24) % 2 == 0 else c3}"/>' for x in range(40, 780, 24))
        elif inst and inst['code'] in ('NMSZ', 'NKSZ', 'NKK'):
            stripes = ''.join(f'<rect x="{x}" y="250" width="30" height="34" fill="{c2 if (x // 30) % 2 == 0 else c3}"/>' for x in range(40, 780, 30))
        elif inst and inst['code'] == 'TAXI':
            stripes = ''.join(f'<rect x="{x}" y="{262 + ((x // 20) % 2) * 10}" width="20" height="10" fill="{c2}"/>' for x in range(40, 780, 20))
        else:
            stripes = f'<rect x="30" y="255" width="760" height="26" fill="{c2}"/><rect x="30" y="285" width="760" height="8" fill="{c3}"/>'
    unit = f'{v["unit_prefix"]}-01'
    body = (f'<rect width="820" height="460" fill="#F4F5F7"/><defs>{clip}</defs>'
            f'<path d="{path}" fill="{fill}" stroke="#222" stroke-width="5"/>'
            f'<g clip-path="url(#b)">{stripes}</g>'
            + (f'<text x="420" y="235" font-family="{HEAD}" font-size="{40 if len(text) < 12 else 28}" text-anchor="middle" fill="{c2 if base not in ("#FFFFFF",) else c3}" stroke="#FFF" stroke-width="0.8">{text}</text>' if kind not in ('unmarked', 'moto') else '')
            + ''.join(f'<circle cx="{x}" cy="{y}" r="40" fill="#1C1C1C"/><circle cx="{x}" cy="{y}" r="18" fill="#9AA0A6"/>' for x, y in WHEELS.get(kind, []))
            + (f'<rect x="590" y="388" width="200" height="40" rx="6" fill="#FFF" stroke="#222"/><text x="690" y="416" font-family="{FONT}" font-weight="bold" font-size="22" text-anchor="middle" fill="#111">{unit}</text>' if kind not in ('moto',) else f'<text x="400" y="420" font-family="{HEAD}" font-size="30" text-anchor="middle" fill="{base}">{text} · {unit}</text>')
            + f'<text x="20" y="40" font-family="{HEAD}" font-size="26" fill="#111">{v["hu_name"]}</text>'
            + f'<text x="20" y="70" font-family="{FONT}" font-size="16" fill="#555">Festési terv (oldalnézet, sematikus) · FiveM alapjármű: {v["fivem"] or "NINCS (nem elérhető modell)"} · egységazonosító: {unit}</text>'
            + f'<text x="20" y="450" font-family="{FONT}" font-size="13" fill="#888">LÁTVÁNYTERV – nem játéktextúra (YTD-hez CodeWalker/OpenIV kell).</text>')
    save(f'liveries/{v["code"]}/livery.svg', svg(820, 460, body, f'{v["hu_name"]} festési terve'), 820)

def liveries():
    civil, svc = build(); I = {i['code']: i for i in INSTITUTIONS}
    for v in svc: livery(v, I.get(v['institution']))

# ---------------------------------------------------------------- rendszámok
PLATES = [
 ('SZEMELY', 'Civil', '#FFFFFF', '#0E1A2B', 'AB CD-123', '#0B3D91'),
 ('REGI', 'Régi formátumú', '#FFFFFF', '#111111', 'NBR-417', '#0B3D91'),
 ('ZOLD', 'Elektromos', '#DFF3E4', '#0E1A2B', 'VE LT-208', '#1E8E3E'),
 ('RENDOR', 'Rendőrségi', '#FFFFFF', '#0B3D91', 'RR 12-34', '#0B3D91'),
 ('MENTO', 'Mentőszolgálat', '#FFFFFF', '#D7263D', 'MM 05-17', '#D7263D'),
 ('TUZOLTO', 'Tűzoltóság', '#FFFFFF', '#B3001B', 'TT 03-08', '#B3001B'),
 ('TAXI', 'Taxi', '#FFD400', '#111111', 'TX 44-21', '#111111'),
 ('IDEIGLENES', 'Ideiglenes', '#FFFFFF', '#C1121F', 'E-12345', '#C1121F'),
 ('EGYEDI', 'Egyedi', '#FFFFFF', '#0E1A2B', 'BALATON', '#0B3D91'),
 ('CEGES', 'Céges', '#F1F3F6', '#0E1A2B', 'C KF-552', '#4A5A6A'),
 ('MOTOR', 'Motorkerékpár', '#FFFFFF', '#0E1A2B', 'MT OR-12', '#0B3D91'),
 ('TEHER', 'Tehergépjármű', '#FFFFFF', '#0E1A2B', 'TG ZZ-881', '#0B3D91'),
 ('BUSZ', 'Autóbusz', '#FFFFFF', '#0E1A2B', 'BU SZ-104', '#0B3D91'),
]
def plate_svg(code, label, bg, fg, sample, accent, with_text):
    # 520×110 arány (EU-szerű), fiktív „NB” országjel, saját csillagkör helyett NEMESIS-hullám
    strip = f'<rect x="6" y="6" width="58" height="98" rx="6" fill="{accent}"/><path d="M14 40 C24 28 34 50 44 38 S58 30 58 40" stroke="#F2C200" stroke-width="5" fill="none"/><text x="35" y="90" font-family="{HEAD}" font-size="26" text-anchor="middle" fill="#FFF">NB</text>'
    frame = f'<rect x="2" y="2" width="516" height="106" rx="10" fill="{bg}" stroke="{fg}" stroke-width="4"/>'
    extra = ''
    if code == 'IDEIGLENES': extra = f'<text x="500" y="98" font-family="{FONT}" font-size="12" text-anchor="end" fill="{fg}">ÉRV.: 2027.01.31</text>'
    if code == 'TAXI': extra = f'<text x="510" y="24" font-family="{FONT}" font-size="12" text-anchor="end" fill="{fg}">SZEMÉLYTAXI</text>'
    if code in ('RENDOR', 'MENTO', 'TUZOLTO'): extra = f'<rect x="70" y="92" width="440" height="10" fill="{fg}"/>'
    if code == 'CEGES': extra = f'<text x="510" y="24" font-family="{FONT}" font-size="12" text-anchor="end" fill="{fg}">CÉGES</text>'
    txt = f'<text x="292" y="80" font-family="DejaVu Sans Mono, monospace" font-weight="bold" font-size="62" letter-spacing="3" text-anchor="middle" fill="{fg}">{sample}</text>' if with_text else \
          f'<text x="292" y="64" font-family="{FONT}" font-size="14" text-anchor="middle" fill="#BBB">(a karaktereket a játék rajzolja)</text>'
    return svg(520, 110, frame + strip + extra + txt, f'{label} rendszám – {"előnézet" if with_text else "háttértextúra-forrás"}')
def plates():
    for code, label, bg, fg, sample, accent in PLATES:
        save(f'plates/{code}/plate_preview.svg', plate_svg(code, label, bg, fg, sample, accent, True), 1040)
        # háttér textúraforrás a GTA vehshare rendszámtextúráihoz (2:1 vászon; a tényleges felbontást kliensben kell egyeztetni)
        save(f'plates/{code}/plate_background.svg', plate_svg(code, label, bg, fg, sample, accent, False), 1024)

# ---------------------------------------------------------------- egyenruhák / munkaruhák
def garment(kind, c1, c2, c3, text, back=False):
    torso = 'M300 120 L380 90 L420 90 L500 120 L590 200 L550 250 L520 225 L520 520 L280 520 L280 225 L250 250 L210 200 Z'
    g = f'<path d="{torso}" fill="{c1}" stroke="#222" stroke-width="4"/>'
    if kind in ('police_hiviz', 'hiviz'):
        g += f'<path d="{torso}" fill="{c2}" opacity="0.92" stroke="#222" stroke-width="4"/><rect x="280" y="380" width="240" height="18" fill="#DDD"/><rect x="280" y="420" width="240" height="18" fill="#DDD"/>'
    if kind in ('police', 'police_hiviz', 'guard', 'shirt'):
        g += f'<rect x="300" y="150" width="200" height="8" fill="{c3}"/>' + ('' if back else f'<rect x="330" y="200" width="44" height="34" fill="{c2}" stroke="#222"/><rect x="430" y="200" width="44" height="34" fill="{c2}" stroke="#222"/>')
    if kind == 'vest':
        g += f'<path d="M320 140 L480 140 L500 500 L300 500 Z" fill="{c2}" stroke="#222" stroke-width="3"/>'
    if kind == 'tactical':
        g += f'<rect x="300" y="200" width="200" height="220" rx="12" fill="{c2}"/>' + ''.join(f'<rect x="{310 + i * 48}" y="330" width="40" height="70" fill="#222"/>' for i in range(4))
    if kind == 'ems':
        g += f'<rect x="280" y="360" width="240" height="30" fill="{c2}"/><rect x="280" y="395" width="240" height="12" fill="#DDD"/>'
    if kind == 'coat':
        g = f'<path d="M300 120 L380 90 L420 90 L500 120 L590 200 L550 250 L520 225 L540 620 L260 620 L280 225 L250 250 L210 200 Z" fill="{c1}" stroke="#222" stroke-width="4"/><path d="M400 100 L400 620" stroke="#BBB" stroke-width="3"/>'
    if kind == 'fire':
        g += f'<rect x="280" y="330" width="240" height="26" fill="{c2}"/><rect x="280" y="430" width="240" height="26" fill="{c2}"/><rect x="250" y="230" width="40" height="18" fill="{c2}"/>'
    if kind == 'inmate':
        g += f'<rect x="280" y="470" width="240" height="20" fill="{c2}"/>'
    if kind == 'overall':
        g += f'<path d="M290 230 L510 230 L520 620 L420 620 L400 470 L380 620 L280 620 Z" fill="{c1}" stroke="#222" stroke-width="4"/><rect x="290" y="250" width="220" height="10" fill="{c2}"/>'
    if kind == 'jacket':
        g += f'<path d="M400 95 L400 520" stroke="{c2}" stroke-width="6"/><rect x="280" y="300" width="240" height="14" fill="{c3}"/>'
    if kind == 'apron':
        g += f'<path d="M320 200 L480 200 L500 560 L300 560 Z" fill="{c3}" stroke="#222" stroke-width="3"/><path d="M320 200 C330 150 470 150 480 200" stroke="{c3}" stroke-width="8" fill="none"/>'
    fs = int(min(34, 205 / (0.78 * max(1, len(text)))))
    if back: g += f'<rect x="290" y="250" width="220" height="70" fill="#FFFFFF" opacity="0.9"/><text x="400" y="298" font-family="{HEAD}" font-size="{fs}" text-anchor="middle" fill="#111">{text}</text>'
    else: g += f'<text x="{352 if kind not in ("coat", "vest", "apron") else 400}" y="{226 if kind not in ("coat", "vest", "apron") else 260}" font-family="{FONT}" font-weight="bold" font-size="13" text-anchor="middle" fill="#111">{text}</text>'
    return g
def uniforms():
    for u in UNIFORMS:
        c1, c2, c3 = u['colors']
        body = (f'<rect width="1600" height="760" fill="#F4F5F7"/>'
                f'<g transform="translate(0 40)">{garment(u["kind"], c1, c2, c3, u["text"])}</g><text x="400" y="720" font-family="{FONT}" font-size="22" text-anchor="middle" fill="#333">ELÖL</text>'
                f'<g transform="translate(800 40)">{garment(u["kind"], c1, c2, c3, u["text"], True)}</g><text x="1200" y="720" font-family="{FONT}" font-size="22" text-anchor="middle" fill="#333">HÁTUL</text>'
                f'<text x="30" y="40" font-family="{HEAD}" font-size="30" fill="#111">{u["name"]}</text>'
                f'<text x="30" y="70" font-family="{FONT}" font-size="16" fill="#555">Szerep: {u["role"]} · Jogosultság: ' + (f'{u["institution"]} intézmény, min. {u["min_rank"]}. rangszint' if u.get('institution') else ('fogvatartott (aktív)' if u.get('inmate') else 'aktív munkaszerződés: ' + ', '.join(u['professions']))) + '</text>'
                f'<text x="30" y="750" font-family="{FONT}" font-size="14" fill="#888">LÁTVÁNYTERV – nem játéktextúra. Saját textúrához YTD (CodeWalker/OpenIV) kell: BLOCKED_BY_TOOLS. A FiveM-előnézet az alapjáték ruhadarabjait használja.</text>')
        save(f'uniforms/{u["code"]}/design.svg', svg(1600, 760, body, f'{u["name"]} – tervlap'), 1200)

if __name__ == '__main__':
    brands(); emblems(); liveries(); plates(); uniforms()
    print('kész')
