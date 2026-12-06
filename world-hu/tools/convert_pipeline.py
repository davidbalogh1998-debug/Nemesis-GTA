"""CORE 12.0 – reprodukálható konverziós munkafolyamat a játékformátumig (1 járműfestés + 1 egyenruha).

Ami ezen a gépen TÉNYLEGESEN lefut (és ellenőrzött):
  1. forrás (assets-hu) → 2. matrica-lap (SVG, a játékbeli UV-ra helyezendő elemek külön, átlátszó háttéren)
  3. PNG textúraforrás (kettő hatványú méret, alfa) → 4. DDS (DXT5/BC3, teljes mipmap-lánc, ImageMagick) → 5. DDS-fejléc ellenőrzése
Ami NEM futhat itt (BLOCKED_BY_TOOLS): 6. az UV-sablonra illesztés a játékmodell saját textúrája alapján, 7. YTD-csomagolás (CodeWalker,
Windows/.NET), 8. valódi FiveM-kliens. Ezeket a CONVERSION.md lépésről lépésre leírja. HAMIS YTD/YDR NEM KÉSZÜL.
"""
import json, os, struct, subprocess, hashlib
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ASSETS = os.path.abspath(os.path.join(ROOT, '..', 'assets-hu'))
F = "Inter, 'DejaVu Sans', sans-serif"

def dds_info(p):
    b = open(p, 'rb').read(128)
    assert b[:4] == b'DDS ', 'nem DDS'
    h, w = struct.unpack('<II', b[12:20]); mips = struct.unpack('<I', b[28:32])[0]; fourcc = b[84:88].decode()
    return {'width': w, 'height': h, 'mipmaps': mips, 'fourcc': fourcc, 'bytes': os.path.getsize(p), 'sha256': hashlib.sha256(open(p, 'rb').read()).hexdigest()}

def run(name, decal_svg, size, meta):
    d = os.path.join(ROOT, 'conversion', name); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'matricalap.svg'), 'w', encoding='utf-8').write(decal_svg)
    png, dds = os.path.join(d, f'matricalap_{size}.png'), os.path.join(d, f'matricalap_{size}_dxt5.dds')
    subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size), '-o', png, os.path.join(d, 'matricalap.svg')], check=True)
    subprocess.run(['convert', png, '-define', 'dds:compression=dxt5', '-define', 'dds:mipmaps=11', dds], check=True)
    info = dds_info(dds)
    assert info['fourcc'] == 'DXT5' and info['width'] == size and info['mipmaps'] >= 8, info
    rep = {'asset': name, **meta, 'steps': [
        {'n': 1, 'step': 'Forrás (koncepció)', 'status': 'KESZ', 'file': meta['source']},
        {'n': 2, 'step': 'Matrica-lap SVG (szerkeszthető, elemenként)', 'status': 'KESZ', 'file': f'conversion/{name}/matricalap.svg'},
        {'n': 3, 'step': f'PNG textúraforrás {size}×{size}, alfa', 'status': 'KESZ', 'file': f'conversion/{name}/matricalap_{size}.png'},
        {'n': 4, 'step': 'DDS DXT5 (BC3) + mipmap-lánc (ImageMagick)', 'status': 'KESZ', 'file': f'conversion/{name}/matricalap_{size}_dxt5.dds', 'dds': info},
        {'n': 5, 'step': 'Illesztés a játékmodell UV-sablonjára (az eredeti textúra exportja alapján)', 'status': 'BLOCKED_BY_TOOLS', 'tool': 'CodeWalker (Windows) + GIMP/Krita'},
        {'n': 6, 'step': 'YTD-csomagolás', 'status': 'BLOCKED_BY_TOOLS', 'tool': 'CodeWalker – Tools › YTD editor (nincs Linuxos, nyílt parancssori YTD-író a gépen)'},
        {'n': 7, 'step': 'Streamelés FiveM-resource-ból + valódi klienses ellenőrzés', 'status': 'BLOCKED_BY_TOOLS', 'tool': 'valódi FiveM-kliens'},
    ]}
    json.dump(rep, open(os.path.join(d, 'pipeline.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return rep

def livery_decals():
    # a RENDOR_JAROR festés elemei (11.0 terv) külön: oldalcsík, felirat, embléma, egységazonosító-mező, tetőszám, hátsó felirat
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048">
<!-- MATRICA-LAP: a CodeWalkerből exportált eredeti textúra UV-elrendezésére kell illeszteni (5. lépés). Átlátszó háttér. -->
<g id="oldalcsik"><rect x="64" y="96" width="1920" height="180" fill="#1F4E9C"/><rect x="64" y="276" width="1920" height="40" fill="#FFFFFF"/><rect x="64" y="316" width="1920" height="60" fill="#E5B400"/></g>
<g id="felirat_oldal"><text x="1024" y="610" font-family="{F}" font-weight="800" font-size="260" fill="#1F4E9C" text-anchor="middle" letter-spacing="18">RENDŐRSÉG</text></g>
<g id="felirat_hatul"><text x="1024" y="900" font-family="{F}" font-weight="800" font-size="200" fill="#1F4E9C" text-anchor="middle" letter-spacing="14">RENDŐRSÉG</text></g>
<g id="embléma" transform="translate(224 1060)"><circle cx="240" cy="240" r="230" fill="#1F4E9C"/><circle cx="240" cy="240" r="200" fill="none" stroke="#E5B400" stroke-width="16"/>
<path d="M240 90 L370 140 V250 C370 330 310 390 240 420 C170 390 110 330 110 250 V140 Z" fill="#FFFFFF"/><text x="240" y="300" font-family="{F}" font-weight="800" font-size="90" fill="#1F4E9C" text-anchor="middle">NRSZ</text></g>
<g id="egysegazonosito" transform="translate(900 1120)"><rect width="900" height="300" rx="24" fill="#FFFFFF" stroke="#1F4E9C" stroke-width="14"/><text x="450" y="210" font-family="DejaVu Sans Mono, monospace" font-weight="700" font-size="170" fill="#1F4E9C" text-anchor="middle">NR-101</text></g>
<g id="tetoszam" transform="translate(624 1560)"><rect width="800" height="400" fill="#FFFFFF"/><text x="400" y="300" font-family="{F}" font-weight="800" font-size="280" fill="#111111" text-anchor="middle">101</text></g>
<text x="1024" y="2030" font-family="{F}" font-size="28" fill="#888" text-anchor="middle">NEMESIS RP – fiktív Nemesis Rendőrség (NRSZ). Saját grafika; valós rendőrségi jelzés nem.</text>
</svg>'''

def uniform_decals():
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<!-- MATRICA-LAP: a freemode ruhadarab (jbib/felső) eredeti textúrájának UV-elrendezésére illesztendő (5. lépés). Átlátszó háttér. -->
<g id="hat_felirat"><rect x="112" y="80" width="800" height="200" rx="12" fill="#0B3D91"/><text x="512" y="220" font-family="{F}" font-weight="800" font-size="104" fill="#FFFFFF" text-anchor="middle" letter-spacing="4">RENDŐRSÉG</text></g>
<g id="mell_embléma" transform="translate(112 380)"><circle cx="150" cy="150" r="140" fill="#0B3D91"/><path d="M150 50 L230 82 V150 C230 200 194 236 150 254 C106 236 70 200 70 150 V82 Z" fill="#FFFFFF"/><text x="150" y="182" font-family="{F}" font-weight="800" font-size="60" fill="#0B3D91" text-anchor="middle">NRK</text></g>
<g id="valltapasz" transform="translate(512 380)"><rect width="400" height="300" rx="40" fill="#0B3D91" stroke="#C9A227" stroke-width="14"/><text x="200" y="140" font-family="{F}" font-weight="800" font-size="70" fill="#FFFFFF" text-anchor="middle">NEMESIS</text><text x="200" y="225" font-family="{F}" font-weight="700" font-size="56" fill="#C9A227" text-anchor="middle">RENDŐRSÉG</text></g>
<g id="nevtabla" transform="translate(112 760)"><rect width="520" height="120" rx="10" fill="#1C1C1C"/><text x="260" y="82" font-family="{F}" font-weight="700" font-size="58" fill="#FFFFFF" text-anchor="middle">R. 1042</text></g>
<text x="512" y="1010" font-family="{F}" font-size="20" fill="#888" text-anchor="middle">NEMESIS RP – fiktív arculat. Saját grafika.</text>
</svg>'''

if __name__ == '__main__':
    r1 = run('LIVERY_RENDOR_JAROR', livery_decals(), 2048, {'kind': 'Járműfestés', 'source': 'assets-hu/liveries/RENDOR_JAROR/livery.svg', 'gtaV_base_model': 'police',
             'target_texture': 'az alapmodell festhető (sign/livery) textúrája – a pontos név a CodeWalkerben exportált .ytd-ből olvasandó ki (nem találgatunk)'})
    r2 = run('UNIFORM_EGYENRUHA_RENDOR', uniform_decals(), 1024, {'kind': 'Egyenruha', 'source': 'assets-hu/uniforms/EGYENRUHA_RENDOR/design.svg', 'gtaV_base_model': 'mp_m_freemode_01 / mp_f_freemode_01 – felső (jbib)',
             'target_texture': 'a /nemesis_outfit_capture paranccsal rögzített drawable textúrája (CORE 11.0) – a név a kliensben rögzítendő'})
    for r in (r1, r2): print(r['asset'], r['steps'][3]['dds'])
