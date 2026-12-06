"""CORE 12.0 – HUNGARIAN WORLD grafikai eszközök (saját, programból generált vektorgrafika).

Kimenet (world-hu/):
  institutions/<KÓD>/   logo.svg|png, homlokzat.svg|png (1024×256 textúraforrás), bejarat / nyitvatartas / utbaigazito / informacio táblák
  brands/<KÓD>/         logo.svg|png, felirat.svg|png (1024×256 homlokzati felirat, textúraforrás)
  ads/<KÓD>/            reklam.svg|png (1024×512 textúraforrás)
  traffic/<KÓD>/        tabla.svg|png (512×512 vagy 1024×512)
  street/<KÓD>/         tabla.svg|png (utcanév- és házszámtáblák)
  icons/<FUNKCIÓ>/      ikon.svg|png (128×128 térképi ikon)
  conversion/           a konverziós munkafolyamat ténylegesen előállított köztes fájljai (DDS)
Minden szöveg fiktív (NEMESIS RP). Valós intézményi címer, logó, védjegy NINCS. Betűk: DejaVu Sans (Bitstream Vera/DejaVu licenc), Inter (SIL OFL 1.1).
"""
import json, os, subprocess, sys, math
from concurrent.futures import ThreadPoolExecutor
from xml.sax.saxutils import escape as X
sys.path.insert(0, os.path.dirname(__file__))
from world_data import INSTITUTIONS, RETAIL, CATEGORY_HU

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
F = "Inter, 'DejaVu Sans', sans-serif"
FB = "'Inter', 'DejaVu Sans', sans-serif"
jobs = []

def fit(text, size, avail, bold=True):
    """ha a becsült szélesség nagyobb a rendelkezésre állónál, kisebb betűméret (CSS style – felülírja az attribútumot; az rsvg a textLength-et nem kezeli)"""
    est = len(text) * size * (0.70 if bold else 0.56) + len(text) * 3
    return f' style="font-size:{size * avail / est:.1f}px"' if est > avail else ''

def save(rel, svg, w, h, dds=False):
    d = os.path.join(ROOT, os.path.dirname(rel)); os.makedirs(d, exist_ok=True)
    p = os.path.join(ROOT, rel); open(p, 'w', encoding='utf-8').write(svg)
    jobs.append((p, p[:-4] + '.png', w, h, dds))

def render(j):
    src, png, w, h, dds = j
    subprocess.run(['rsvg-convert', '-w', str(w), '-h', str(h), '-o', png, src], check=True)
    if dds:   # valódi DDS (DXT5, mipmapekkel) – a YTD-be csomagolás előtti utolsó lépés (CodeWalker importálja)
        subprocess.run(['convert', png, '-define', 'dds:compression=dxt5', '-define', 'dds:mipmaps=6', png[:-4] + '.dds'], check=True)

def svg(w, h, body, bg=None):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
            + (f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else '') + body + '</svg>')

# ---------------- ikonglifák (saját, egyszerű geometriai rajzok, 100×100-as rácsban) ----------------
def glyph(shape, c):
    s = f'fill="none" stroke="{c}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"'
    f = f'fill="{c}"'
    G = {
        'shield': f'<path d="M50 10 L84 22 V50 C84 70 68 84 50 90 C32 84 16 70 16 50 V22 Z" {s}/><path d="M50 30 L56 44 L71 44 L59 53 L63 68 L50 59 L37 68 L41 53 L29 44 L44 44 Z" {f}/>',
        'star': f'<path d="M50 12 L60 38 L88 38 L65 55 L74 83 L50 66 L26 83 L35 55 L12 38 L40 38 Z" {f}/>',
        'cross': f'<path d="M38 14 H62 V38 H86 V62 H62 V86 H38 V62 H14 V38 H38 Z" {f}/>',
        'flame': f'<path d="M50 10 C62 30 78 40 74 62 C71 80 58 90 50 90 C36 90 24 79 26 62 C28 50 38 44 40 30 C46 40 48 46 54 48 C56 36 54 24 50 10 Z" {f}/>',
        'scales': f'<path d="M50 14 V84 M30 84 H70 M18 30 H82" {s}/><path d="M18 30 L8 56 H28 Z M82 30 L72 56 H92 Z" {f}/>',
        'bars': f'<rect x="16" y="16" width="68" height="68" rx="6" {s}/><path d="M34 16 V84 M50 16 V84 M66 16 V84" {s}/>',
        'door': f'<rect x="26" y="12" width="48" height="78" rx="4" {s}/><circle cx="62" cy="52" r="5" {f}/>',
        'tower': f'<path d="M20 86 H80 M28 86 V44 H72 V86 M40 44 V28 H60 V44 M50 28 V12" {s}/><rect x="44" y="58" width="12" height="28" {f}/>',
        'coin': f'<circle cx="50" cy="50" r="36" {s}/><path d="M50 26 V74 M38 36 H58 C66 36 66 50 58 50 H42 C34 50 34 64 42 64 H62" {s}/>',
        'wheel': f'<circle cx="50" cy="50" r="36" {s}/><circle cx="50" cy="50" r="8" {f}/><path d="M50 14 V42 M18 64 L43 54 M82 64 L57 54" {s}/>',
        'book': f'<path d="M14 22 C30 16 42 18 50 26 C58 18 70 16 86 22 V82 C70 76 58 78 50 86 C42 78 30 76 14 82 Z M50 26 V86" {s}/>',
        'cone': f'<path d="M50 12 L74 82 H26 Z" {f}/><path d="M18 86 H82" {s}/><path d="M38 50 H62 M33 66 H67" stroke="#FFFFFF" stroke-width="7"/>',
        'basket': f'<path d="M14 40 H86 L76 84 H24 Z" {s}/><path d="M30 40 L44 16 M70 40 L56 16" {s}/>',
        'cart': f'<path d="M10 18 H24 L34 66 H78 L86 32 H28" {s}/><circle cx="38" cy="80" r="6" {f}/><circle cx="74" cy="80" r="6" {f}/>',
        'paper': f'<rect x="22" y="12" width="56" height="76" rx="4" {s}/><path d="M34 32 H66 M34 48 H66 M34 64 H56" {s}/>',
        'fuel': f'<rect x="20" y="18" width="40" height="68" rx="4" {s}/><rect x="28" y="28" width="24" height="18" {f}/><path d="M60 40 H70 V72 C70 80 82 80 82 72 V36 L72 26" {s}/>',
        'plug': f'<path d="M38 12 V30 M62 12 V30 M28 30 H72 V48 C72 62 62 70 50 70 C38 70 28 62 28 48 Z M50 70 V90" {s}/>',
        'shirt': f'<path d="M34 14 L14 28 L24 44 L32 40 V86 H68 V40 L76 44 L86 28 L66 14 C62 22 38 22 34 14 Z" {s}/>',
        'plate': f'<circle cx="50" cy="52" r="30" {s}/><path d="M12 14 V42 M12 30 H6 M88 14 V88" {s}/>',
        'bread': f'<path d="M14 58 C14 30 86 30 86 58 V78 H14 Z" {s}/><path d="M34 46 L40 62 M50 44 L54 62 M66 46 L64 62" {s}/>',
        'cup': f'<path d="M18 34 H70 V60 C70 76 58 84 44 84 C30 84 18 76 18 60 Z M70 42 H80 C88 42 88 60 80 60 H70" {s}/><path d="M34 12 C30 18 38 22 34 28 M50 12 C46 18 54 22 50 28" {s}/>',
        'burger': f'<path d="M16 44 C16 18 84 18 84 44 Z" {f}/><path d="M14 56 H86 M18 70 H82 V78 C82 84 18 84 18 78 Z" {s}/>',
        'car': f'<path d="M12 62 L20 40 C22 34 28 30 34 30 H66 C72 30 78 34 80 40 L88 62 V76 H12 Z M12 56 H88" {s}/><circle cx="30" cy="76" r="8" {f}/><circle cx="70" cy="76" r="8" {f}/>',
        'wrench': f'<path d="M64 14 C54 14 46 22 46 32 C46 35 47 38 48 40 L16 72 C12 76 12 82 16 86 C20 90 26 90 30 86 L62 54 C64 55 67 56 70 56 C80 56 88 48 88 38 L76 48 L64 44 L60 32 L70 20 C68 16 66 14 64 14 Z" {f}/>',
        'drop': f'<path d="M50 10 C64 34 80 48 80 62 C80 78 66 90 50 90 C34 90 20 78 20 62 C20 48 36 34 50 10 Z" {f}/>',
        'brick': f'<rect x="10" y="22" width="80" height="56" rx="4" {s}/><path d="M10 50 H90 M36 22 V50 M64 22 V50 M24 50 V78 M50 50 V78 M76 50 V78" {s}/>',
        'hammer': f'<path d="M20 34 L48 14 L66 30 L56 40 L46 32 L84 82 L76 88 L38 40 L30 46 Z" {f}/>',
        'umbrella': f'<path d="M10 50 C14 24 86 24 90 50 Z" {f}/><path d="M50 20 V78 C50 88 36 88 36 78" {s}/>',
        'key': f'<circle cx="30" cy="40" r="18" {s}/><path d="M44 52 L84 86 M64 70 L72 62 M74 78 L82 70" {s}/>',
        'box': f'<path d="M50 12 L86 28 V70 L50 88 L14 70 V28 Z M14 28 L50 44 L86 28 M50 44 V88" {s}/>',
        'truck': f'<path d="M8 26 H58 V70 H8 Z M58 40 H76 L90 56 V70 H58" {s}/><circle cx="26" cy="74" r="8" {f}/><circle cx="74" cy="74" r="8" {f}/>',
        'bed': f'<path d="M10 30 V82 M10 64 H90 V82 M10 52 H90 V64" {s}/><circle cx="26" cy="44" r="8" {f}/>',
        'music': f'<path d="M36 72 V20 L80 12 V64" {s}/><circle cx="28" cy="74" r="10" {f}/><circle cx="72" cy="66" r="10" {f}/>',
        'dumbbell': f'<path d="M30 50 H70" {s}/><rect x="10" y="32" width="12" height="36" rx="3" {f}/><rect x="22" y="38" width="10" height="24" rx="3" {f}/><rect x="78" y="32" width="12" height="36" rx="3" {f}/><rect x="68" y="38" width="10" height="24" rx="3" {f}/>',
    }
    return G[shape]

def icon_svg(shape, bg, fg, ring='#FFFFFF'):
    return svg(128, 128, f'<circle cx="64" cy="64" r="58" fill="{bg}" stroke="{ring}" stroke-width="6"/><g transform="translate(24 24) scale(0.8)">{glyph(shape, fg)}</g>')

# ---------------- intézmények ----------------
def inst_logo(code, name, short, colors, shape):
    c0, c1, c2 = colors
    body = (f'<circle cx="256" cy="230" r="190" fill="{c0}"/><circle cx="256" cy="230" r="170" fill="none" stroke="{c2}" stroke-width="10"/>'
            f'<g transform="translate(156 120) scale(2)">{glyph(shape, c1)}</g>'
            f'<text x="256" y="470" font-family="{FB}" font-weight="800" font-size="56" fill="{c0}" text-anchor="middle" letter-spacing="6">{X(short)}</text>')
    return svg(512, 512, body, '#FFFFFF00')

def inst_facade(name, text, colors, shape):
    c0, c1, c2 = colors
    body = (f'<rect width="1024" height="256" fill="{c0}"/><rect x="0" y="216" width="1024" height="40" fill="{c2}"/>'
            f'<circle cx="128" cy="118" r="84" fill="{c1}"/><g transform="translate(78 68) scale(1)">{glyph(shape, c0)}</g>'
            f'<text x="244" y="132" font-family="{FB}" font-weight="800" font-size="{64 if len(text) < 22 else 48 if len(text) < 30 else 38}" fill="{c1}" letter-spacing="3"{fit(text, 64 if len(text) < 22 else 48 if len(text) < 30 else 38, 750)}>{X(text)}</text>'
            f'<text x="246" y="186" font-family="{F}" font-size="30" fill="{c1}" opacity="0.85">{X(name)}</text>'
            f'<text x="1004" y="244" font-family="{F}" font-size="18" fill="{c0}" text-anchor="end">NEMESIS RP – fiktív intézmény</text>')
    return svg(1024, 256, body)

def inst_entrance(name, short, colors, shape):
    c0, c1, c2 = colors
    body = (f'<rect x="16" y="16" width="480" height="480" rx="18" fill="#F7F5F0" stroke="{c0}" stroke-width="12"/>'
            f'<circle cx="256" cy="150" r="80" fill="{c0}"/><g transform="translate(206 100) scale(1)">{glyph(shape, c1)}</g>'
            f'<text x="256" y="292" font-family="{FB}" font-weight="800" font-size="{40 if len(name) < 24 else 30}" fill="#1C1C1C" text-anchor="middle"{fit(name, 40 if len(name) < 24 else 30, 440)}>{X(name)}</text>'
            f'<rect x="96" y="330" width="320" height="76" rx="10" fill="{c0}"/><text x="256" y="382" font-family="{FB}" font-weight="700" font-size="40" fill="{c1}" text-anchor="middle">BEJÁRAT</text>'
            f'<text x="256" y="452" font-family="{F}" font-size="22" fill="#555" text-anchor="middle">Ügyfelek részére</text>')
    return svg(512, 512, body)

def inst_hours(name, colors, nonstop):
    c0, c1, _ = colors
    rows = [('Hétfő', '08:00 – 18:00'), ('Kedd', '08:00 – 18:00'), ('Szerda', '08:00 – 18:00'), ('Csütörtök', '08:00 – 20:00'), ('Péntek', '08:00 – 16:00'), ('Szombat', 'Zárva'), ('Vasárnap', 'Zárva')]
    if nonstop: rows = [('Minden nap', '0–24 óra')] + [('', '')] * 6
    t = ''.join(f'<text x="70" y="{200 + k * 44}" font-family="{F}" font-size="28" fill="#222">{X(d)}</text><text x="442" y="{200 + k * 44}" font-family="{FB}" font-weight="700" font-size="28" fill="#222" text-anchor="end">{X(h)}</text>' for k, (d, h) in enumerate(rows))
    body = (f'<rect x="16" y="16" width="480" height="480" rx="18" fill="#FFFFFF" stroke="{c0}" stroke-width="10"/><rect x="16" y="16" width="480" height="110" rx="18" fill="{c0}"/>'
            f'<text x="256" y="70" font-family="{FB}" font-weight="800" font-size="36" fill="{c1}" text-anchor="middle">NYITVATARTÁS</text>'
            f'<text x="256" y="108" font-family="{F}" font-size="20" fill="{c1}" text-anchor="middle">{X(name)}</text>' + t)
    return svg(512, 512, body)

def inst_wayfinding(colors, fn):
    c0, c1, _ = colors
    items = {'RENDORKAPITANYSAG': ['Ügyfélfogadás', 'Feljelentés', 'Személyzet – MDT'], 'KORHAZ': ['Sürgősségi osztály', 'Járóbeteg-rendelés', 'Felvétel'],
             'SURGOSSEGI': ['Triázs', 'Mentőbeálló', 'Várakozó'], 'BIROSAG': ['Tárgyalótermek', 'Kezelőiroda', 'Biztonsági ellenőrzés'],
             'KORMANYABLAK': ['Okmányügyek', 'Rendszámügyek', 'Sorszámhúzó']}.get(fn, ['Ügyfélszolgálat', 'Információ', 'Lift / lépcső'])
    arrows = ['→', '←', '↑']
    t = ''.join(f'<rect x="20" y="{40 + k * 150}" width="984" height="128" rx="12" fill="{c0 if k == 0 else "#2B2B2B"}"/>'
                f'<text x="60" y="{122 + k * 150}" font-family="{FB}" font-weight="700" font-size="56" fill="{c1 if k == 0 else "#FFFFFF"}">{X(it)}</text>'
                f'<text x="960" y="{126 + k * 150}" font-family="{FB}" font-weight="800" font-size="72" fill="{c1 if k == 0 else "#FFFFFF"}" text-anchor="end">{arrows[k]}</text>' for k, it in enumerate(items))
    return svg(1024, 512, t, '#111111')

def inst_info(name, desc, colors, shape):
    c0, c1, c2 = colors
    words = desc.split(); lines = []; cur = ''
    for w in words:
        if len(cur) + len(w) > 30: lines.append(cur); cur = w
        else: cur = (cur + ' ' + w).strip()
    lines.append(cur)
    t = ''.join(f'<text x="48" y="{330 + k * 40}" font-family="{F}" font-size="28" fill="#222">{X(l)}</text>' for k, l in enumerate(lines[:12]))
    body = (f'<rect width="512" height="1024" fill="#FFFFFF"/><rect width="512" height="250" fill="{c0}"/><circle cx="256" cy="120" r="76" fill="{c1}"/>'
            f'<g transform="translate(206 70)">{glyph(shape, c0)}</g><text x="48" y="292" font-family="{FB}" font-weight="800" font-size="30" fill="{c0}">{X(name)}</text>' + t +
            f'<rect x="0" y="940" width="512" height="84" fill="{c2}"/><text x="256" y="992" font-family="{FB}" font-weight="700" font-size="26" fill="{c0}" text-anchor="middle">INFORMÁCIÓ · NEMESIS RP</text>')
    return svg(512, 1024, body)

# ---------------- kereskedelmi márkák ----------------
def brand_logo(name, colors, shape):
    c0, c1, c2 = colors
    body = (f'<rect x="16" y="16" width="480" height="480" rx="96" fill="{c0}"/><circle cx="256" cy="200" r="110" fill="{c1}"/>'
            f'<g transform="translate(176 120) scale(1.6)">{glyph(shape, c0)}</g>'
            f'<text x="256" y="420" font-family="{FB}" font-weight="800" font-size="{60 if len(name) < 12 else 44 if len(name) < 18 else 34}" fill="{c1}" text-anchor="middle">{X(name)}</text>'
            f'<rect x="156" y="446" width="200" height="8" rx="4" fill="{c2}"/>')
    return svg(512, 512, body)

def brand_sign(name, tagline, colors, shape, cat_hu):
    c0, c1, c2 = colors
    body = (f'<rect width="1024" height="256" rx="20" fill="{c0}"/><rect x="0" y="228" width="1024" height="28" fill="{c2}"/>'
            f'<rect x="24" y="24" width="208" height="180" rx="24" fill="{c1}"/><g transform="translate(78 64) scale(1)">{glyph(shape, c0)}</g>'
            f'<text x="262" y="132" font-family="{FB}" font-weight="800" font-size="{86 if len(name) < 14 else 64 if len(name) < 20 else 50}" fill="{c1}"{fit(name, 86 if len(name) < 14 else 64 if len(name) < 20 else 50, 730)}>{X(name)}</text>'
            f'<text x="264" y="190" font-family="{F}" font-size="32" fill="{c1}" opacity="0.9">{X(tagline)} · {X(cat_hu)}</text>')
    return svg(1024, 256, body)

def ad_poster(name, tagline, desc, colors, shape, cat_hu):
    c0, c1, c2 = colors
    body = (f'<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{c0}"/><stop offset="1" stop-color="{c0}"/></linearGradient></defs>'
            f'<rect width="1024" height="512" fill="#000000" opacity="0"/><rect x="0" y="0" width="1024" height="512" fill="{c2}" opacity="0.12"/>'
            f'<rect width="1024" height="512" fill="url(#g)"/><circle cx="820" cy="250" r="210" fill="{c1}" opacity="0.18"/><circle cx="820" cy="250" r="150" fill="{c1}"/>'
            f'<g transform="translate(720 150) scale(2)">{glyph(shape, c0)}</g>'
            f'<text x="56" y="150" font-family="{FB}" font-weight="800" font-size="{84 if len(name) < 14 else 62 if len(name) < 20 else 48}" fill="{c1}"{fit(name, 84 if len(name) < 14 else 62 if len(name) < 20 else 48, 600)}>{X(name)}</text>'
            f'<text x="58" y="230" font-family="{FB}" font-weight="700" font-size="46" fill="{c1}">{X(tagline)}</text>'
            f'<text x="58" y="296" font-family="{F}" font-size="28" fill="{c1}" opacity="0.9">{X(desc[:52])}</text>'
            f'<rect x="58" y="350" width="300" height="72" rx="36" fill="{c1}"/><text x="208" y="397" font-family="{FB}" font-weight="800" font-size="30" fill="{c0}" text-anchor="middle"{fit(cat_hu.upper(), 30, 260)}>{X(cat_hu.upper())}</text>'
            f'<text x="58" y="486" font-family="{F}" font-size="18" fill="{c1}" opacity="0.8">Fiktív hirdetés – NEMESIS RP. Kizárólag virtuális NFt-ben fizetett hirdetési felület.</text>')
    return svg(1024, 512, body)

# ---------------- közlekedési és utcai táblák (saját rajz, a magyar közlekedési környezet hangulatában) ----------------
def t_speed(n): return svg(512, 512, f'<circle cx="256" cy="256" r="236" fill="#FFFFFF" stroke="#D0021B" stroke-width="44"/><text x="256" y="{316 if n < 100 else 306}" font-family="{FB}" font-weight="800" font-size="{190 if n < 100 else 150}" fill="#111" text-anchor="middle">{n}</text>')
def t_parking(sub=None):
    s = f'<rect x="16" y="16" width="480" height="480" rx="40" fill="#1F5AA6"/><text x="256" y="{350 if not sub else 300}" font-family="{FB}" font-weight="800" font-size="{300 if not sub else 240}" fill="#FFF" text-anchor="middle">P</text>'
    if sub: s += f'<rect x="76" y="360" width="360" height="90" rx="12" fill="#FFF"/><text x="256" y="424" font-family="{FB}" font-weight="800" font-size="52" fill="#1F5AA6" text-anchor="middle">{X(sub)}</text>'
    return svg(512, 512, s)
def t_noparking(): return svg(512, 512, '<circle cx="256" cy="256" r="236" fill="#1F5AA6" stroke="#D0021B" stroke-width="44"/><path d="M110 110 L402 402" stroke="#D0021B" stroke-width="44"/>')
def t_settlement(name, end=False):
    s = f'<rect x="12" y="12" width="1000" height="488" rx="24" fill="#FFFFFF" stroke="#111" stroke-width="14"/><text x="512" y="300" font-family="{FB}" font-weight="800" font-size="{150 if len(name) < 9 else 110}" fill="#111" text-anchor="middle">{X(name)}</text>'
    if end: s += '<path d="M60 460 L964 52" stroke="#D0021B" stroke-width="40"/>'
    return svg(1024, 512, s)
def t_district(roman, name): return svg(1024, 512, f'<rect x="12" y="12" width="1000" height="488" rx="24" fill="#2B2B2B"/><text x="512" y="220" font-family="{FB}" font-weight="800" font-size="140" fill="#F2C14E" text-anchor="middle">{X(roman)} KERÜLET</text><text x="512" y="360" font-family="{F}" font-size="80" fill="#FFF" text-anchor="middle">{X(name)}</text>')
def t_highway(code_, dest=None):
    s = f'<rect width="1024" height="512" rx="24" fill="#0B6E4F"/><rect x="40" y="56" width="220" height="140" rx="18" fill="#FFFFFF"/><text x="150" y="160" font-family="{FB}" font-weight="800" font-size="100" fill="#0B6E4F" text-anchor="middle">{X(code_)}</text>'
    for k, (d, km) in enumerate(dest or []):
        s += f'<text x="300" y="{150 + k * 120}" font-family="{FB}" font-weight="700" font-size="84" fill="#FFF">{X(d)}</text><text x="980" y="{150 + k * 120}" font-family="{FB}" font-weight="700" font-size="84" fill="#FFF" text-anchor="end">{km}</text>'
    return svg(1024, 512, s)
def t_direction(items, bg='#1F5AA6'):
    s = ''.join(f'<rect x="20" y="{24 + k * 160}" width="984" height="140" rx="14" fill="{bg}"/><text x="60" y="{118 + k * 160}" font-family="{FB}" font-weight="700" font-size="72" fill="#FFF">{X(n)}</text><text x="964" y="{122 + k * 160}" font-family="{FB}" font-weight="800" font-size="90" fill="#FFF" text-anchor="end">{a}</text>' for k, (n, a) in enumerate(items))
    return svg(1024, 512, s, '#0E0E0E')
def t_bus(name): return svg(512, 1024, f'<rect width="512" height="1024" fill="#EAEAEA"/><rect x="56" y="40" width="400" height="400" rx="40" fill="#1F5AA6"/><text x="256" y="300" font-family="{FB}" font-weight="800" font-size="240" fill="#FFF" text-anchor="middle">B</text><rect x="56" y="480" width="400" height="140" rx="16" fill="#FFF" stroke="#1F5AA6" stroke-width="8"/><text x="256" y="570" font-family="{FB}" font-weight="700" font-size="{44 if len(name) < 14 else 32}" fill="#1F5AA6" text-anchor="middle">{X(name)}</text>')
def t_timetable(stop, lines):
    rows = ''.join(f'<rect x="40" y="{200 + k * 150}" width="120" height="110" rx="14" fill="#1F5AA6"/><text x="100" y="{275 + k * 150}" font-family="{FB}" font-weight="800" font-size="64" fill="#FFF" text-anchor="middle">{n}</text><text x="190" y="{250 + k * 150}" font-family="{FB}" font-weight="700" font-size="40" fill="#111">{X(to)}</text><text x="190" y="{295 + k * 150}" font-family="{F}" font-size="30" fill="#444">{X(times)}</text>' for k, (n, to, times) in enumerate(lines))
    return svg(1024, 1024, f'<rect width="1024" height="1024" fill="#FFFFFF"/><rect width="1024" height="150" fill="#1F5AA6"/><text x="40" y="100" font-family="{FB}" font-weight="800" font-size="64" fill="#FFF">{X(stop)}</text>' + rows + '<text x="40" y="990" font-family="' + F + '" font-size="26" fill="#666">MENETREND – NEMESIS RP (fiktív közösségi közlekedés)</text>')
def t_taxi(): return svg(512, 512, f'<rect x="16" y="16" width="480" height="480" rx="40" fill="#1F5AA6"/><rect x="66" y="120" width="380" height="200" rx="24" fill="#FFD400"/><text x="256" y="258" font-family="{FB}" font-weight="800" font-size="120" fill="#111" text-anchor="middle">TAXI</text><text x="256" y="420" font-family="{FB}" font-weight="700" font-size="48" fill="#FFF" text-anchor="middle">ÁLLOMÁS</text>')
def t_fuelprice(brand, colors):
    c0, c1, c2 = colors
    rows = [('Benzin 95', '612'), ('Benzin 100', '664'), ('Gázolaj', '628'), ('Villamos (kWh)', '149')]
    t = ''.join(f'<text x="48" y="{300 + k * 160}" font-family="{FB}" font-weight="700" font-size="52" fill="#FFF">{X(n)}</text><rect x="300" y="{236 + k * 160}" width="170" height="90" rx="10" fill="#111"/><text x="455" y="{304 + k * 160}" font-family="DejaVu Sans Mono, monospace" font-weight="700" font-size="64" fill="#FF3B30" text-anchor="end">{p}</text>' for k, (n, p) in enumerate(rows))
    return svg(512, 1024, f'<rect width="512" height="1024" fill="{c0}"/><rect width="512" height="180" fill="{c1}"/><text x="256" y="112" font-family="{FB}" font-weight="800" font-size="56" fill="{c0}" text-anchor="middle">{X(brand)}</text>' + t + '<text x="256" y="990" font-family="' + F + '" font-size="22" fill="#FFF" text-anchor="middle">NFt / liter – virtuális árak (RP)</text>')
def t_airport(items): return t_direction(items, '#2E3A59')
def t_harbor(): return svg(512, 512, f'<rect x="16" y="16" width="480" height="480" rx="40" fill="#1F5AA6"/><path d="M256 90 V400 M180 160 H332 M120 300 C140 400 372 400 392 300" fill="none" stroke="#FFF" stroke-width="30" stroke-linecap="round"/><circle cx="256" cy="90" r="30" fill="none" stroke="#FFF" stroke-width="24"/><text x="256" y="470" font-family="{FB}" font-weight="700" font-size="44" fill="#FFF" text-anchor="middle">KIKÖTŐ</text>')
def t_pedestrian(items): return t_direction(items, '#3C6E71')
def street_plate(roman, name): return svg(1024, 256, f'<rect x="8" y="8" width="1008" height="240" rx="18" fill="#FFFFFF" stroke="#16365C" stroke-width="12"/><rect x="8" y="8" width="200" height="240" rx="18" fill="#16365C"/><text x="108" y="152" font-family="{FB}" font-weight="800" font-size="84" fill="#FFF" text-anchor="middle">{X(roman)}</text><text x="240" y="160" font-family="{FB}" font-weight="800" font-size="{92 if len(name) < 16 else 70}" fill="#16365C">{X(name)}</text>')
def house_no(n): return svg(512, 512, f'<rect x="16" y="56" width="480" height="400" rx="200" fill="#16365C" stroke="#FFFFFF" stroke-width="16"/><text x="256" y="{318 if len(n) < 3 else 300}" font-family="{FB}" font-weight="800" font-size="{200 if len(n) < 3 else 150}" fill="#FFF" text-anchor="middle">{X(n)}</text>')

def main():
    meta = {'institutions': [], 'brands': [], 'ads': [], 'traffic': [], 'street': [], 'icons': []}
    for (fn, code, name, short, text, colors, tag, desc, icode, svc, shape) in INSTITUTIONS:
        base = f'institutions/{code}'
        save(f'{base}/logo.svg', inst_logo(code, name, short, colors, shape), 512, 512)
        save(f'{base}/homlokzat.svg', inst_facade(name, text, colors, shape), 1024, 256, dds=True)
        save(f'{base}/tablak/bejarat.svg', inst_entrance(name, short, colors, shape), 512, 512)
        save(f'{base}/tablak/nyitvatartas.svg', inst_hours(name, colors, fn in ('RENDORKAPITANYSAG', 'KULONLEGES_EGYSEG', 'MENTOALLOMAS', 'KORHAZ', 'SURGOSSEGI', 'TUZOLTOSAG', 'BV_INTEZET')), 512, 512)
        save(f'{base}/tablak/utbaigazito.svg', inst_wayfinding(colors, fn), 1024, 512)
        save(f'{base}/tablak/informacio.svg', inst_info(name, desc, colors, shape), 512, 1024)
        save(f'icons/{fn}/ikon.svg', icon_svg(shape, colors[0], colors[1]), 128, 128)
        meta['institutions'].append(code); meta['icons'].append(fn)
    seen_cat = set()
    for k, (bc, name, cat, colors, tag, desc, act, shape) in enumerate(RETAIL):
        save(f'brands/{bc}/logo.svg', brand_logo(name, colors, shape), 512, 512)
        save(f'brands/{bc}/felirat.svg', brand_sign(name, tag, colors, shape, CATEGORY_HU[cat]), 1024, 256, dds=bc in ('SARKI_KAMRA', 'PANNON_PETROL', 'NEMESIS_NEMZETI_BANK'))
        meta['brands'].append(bc)
        if k < 22 or bc in ('NAGYKOSAR',):   # 20+ reklámgrafika
            save(f'ads/{bc}/reklam.svg', ad_poster(name, tag, desc, colors, shape, CATEGORY_HU[cat]), 1024, 512, dds=bc in ('SARKI_KAMRA', 'PANNON_PETROL', 'KIFLI_KALACS'))
            meta['ads'].append(bc)
        if cat not in seen_cat:
            seen_cat.add(cat); save(f'icons/{cat}/ikon.svg', icon_svg(shape, colors[0], colors[1]), 128, 128); meta['icons'].append(cat)
    T = {
        'SEBESSEG_30': t_speed(30), 'SEBESSEG_50': t_speed(50), 'SEBESSEG_70': t_speed(70), 'SEBESSEG_90': t_speed(90), 'SEBESSEG_110': t_speed(110), 'SEBESSEG_130': t_speed(130),
        'PARKOLO': t_parking(), 'PARKOLO_ZONA_A': t_parking('A zóna'), 'PARKOLO_TAXI': t_parking('Taxi'), 'VARAKOZNI_TILOS': t_noparking(),
        'TELEPULES_BUDAPEST': t_settlement('Budapest'), 'TELEPULES_BUDAPEST_VEGE': t_settlement('Budapest', True), 'TELEPULES_GYOR': t_settlement('Győr'), 'TELEPULES_SIOFOK': t_settlement('Siófok'),
        'KERULET_V': t_district('V.', 'Belváros-Lipótváros'), 'KERULET_XIII': t_district('XIII.', 'Angyalföld'),
        'AUTOPALYA_M1': t_highway('M1', [('Győr', '112'), ('Tata', '57')]), 'AUTOPALYA_M7': t_highway('M7', [('Siófok', '104'), ('Székesfehérvár', '60')]), 'AUTOPALYA_M0': t_highway('M0', [('Csepel', '14'), ('Repülőtér', '22')]),
        'IRANY_BELVAROS': t_direction([('Belváros', '↑'), ('Kelenföld', '←'), ('Repülőtér', '→')]), 'IRANY_KORHAZ': t_direction([('Kórház', '→'), ('Rendőrség', '↑'), ('Városháza', '←')], '#2B2B2B'),
        'IRANY_PECS': t_direction([('Pécs', '↑'), ('Siófok', '→'), ('Szekszárd', '←')], '#0B6E4F'),
        'BUSZMEGALLO_ANDRASSY': t_bus('Andrássy út'), 'MENETREND_ANDRASSY': t_timetable('Andrássy út', [('105', 'Kelenföld', '6:05 · 6:25 · 6:45 · majd 20 percenként'), ('7', 'Kőbánya', '5:50 · 6:10 · 6:30 · majd 15 percenként'), ('16', 'Várnegyed', '7:00 · 7:30 · 8:00 · majd 30 percenként')]),
        'TAXIALLOMAS': t_taxi(), 'BENZINAR_PANNON': t_fuelprice('Pannon Petrol', ['#1B4332', '#FFD60A', '#FFFFFF']),
        'REPTER_TERMINAL': t_airport([('Terminál 1 – Indulás', '↑'), ('Érkezés', '→'), ('Parkolóház', '←')]), 'REPTER_KIJARAT': t_airport([('Budapest', '→'), ('M0 körgyűrű', '↑'), ('Taxiállomás', '←')]),
        'KIKOTO': t_harbor(), 'GYALOGOS_BELVAROS': t_pedestrian([('Szabadság tér · 5 perc', '↑'), ('Duna-part · 3 perc', '→'), ('Metró · 2 perc', '←')]),
        'GYALOGOS_VAR': t_pedestrian([('Várnegyed · 10 perc', '↑'), ('Sikló', '→'), ('Lánchíd felé', '←')]),
    }
    sizes = lambda s: (int(s.split('width="')[1].split('"')[0]), int(s.split('height="')[1].split('"')[0]))
    for code, s in T.items():
        w, h = sizes(s); save(f'traffic/{code}/tabla.svg', s, w, h, dds=code in ('SEBESSEG_50', 'TELEPULES_BUDAPEST', 'TAXIALLOMAS')); meta['traffic'].append(code)
    STREETS = [('VI.', 'Andrássy út'), ('V.', 'Kossuth Lajos utca'), ('XIII.', 'Teve utca'), ('V.', 'Szabadság tér'), ('VII.', 'Rákóczi Ferenc utca'), ('V.', 'Váci utca'), ('XI.', 'Bartók Béla út'), ('XIV.', 'Hungária körút')]
    for roman, n in STREETS:
        code = 'UTCA_' + n.upper().replace(' ', '_').translate(str.maketrans('ÁÉÍÓÖŐÚÜŰ', 'AEIOOOUUU'))
        save(f'street/{code}/tabla.svg', street_plate(roman, n), 1024, 256, dds=n in ('Andrássy út', 'Teve utca')); meta['street'].append(code)
    for n in ['1', '4', '12', '24', '62', '101', '7/A']:
        code = 'HAZSZAM_' + n.replace('/', '_'); save(f'street/{code}/tabla.svg', house_no(n), 512, 512); meta['street'].append(code)
    with ThreadPoolExecutor(max_workers=4) as ex: list(ex.map(render, jobs))
    json.dump(meta, open(os.path.join(ROOT, 'data', 'assets_meta.json'), 'w'), ensure_ascii=False, indent=1)
    print({k: len(v) for k, v in meta.items()}, 'fájl (svg):', len(jobs))

if __name__ == '__main__':
    main()
