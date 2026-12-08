#!/usr/bin/env python3
"""NEMESIS – titokkereső (CORE 12.1). A teljes git-előzmény minden egyedi blobját és/vagy ZIP-csomagokat vizsgálja.
   python3 scripts/security/scan_secrets.py --git [--repo .]           # minden ág, minden commit minden blobja
   python3 scripts/security/scan_secrets.py --zip a.zip b.zip           # átadandó csomagok
Kimenet: találatonként forrás, fájl, sor, szabály, maszkolt részlet. Kilépési kód: 1, ha van NEM engedélyezett találat.
Ez saját eszköz (minta- és entrópia-alapú); nem helyettesíti a független auditot (pl. gitleaks/trufflehog futtatását).
"""
import argparse, math, re, subprocess, sys, zipfile, json, os

RULES = [
    ('PRIVATE_KEY', re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----')),
    ('AWS_ACCESS_KEY', re.compile(r'\b(?:AKIA|ASIA)[0-9A-Z]{16}\b')),
    ('GITHUB_TOKEN', re.compile(r'\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{60,}\b')),
    ('SLACK_TOKEN', re.compile(r'\bxox[abprs]-[A-Za-z0-9-]{10,}\b')),
    ('STRIPE_KEY', re.compile(r'\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20,}\b')),
    ('GOOGLE_API_KEY', re.compile(r'\bAIza[0-9A-Za-z_-]{35}\b')),
    ('DISCORD_TOKEN', re.compile(r'\b[MN][A-Za-z\d]{23,25}\.[\w-]{6}\.[\w-]{27,}\b')),
    ('FIVEM_LICENSE', re.compile(r'\bcfxk_[A-Za-z0-9_]{10,}\b')),
    ('JWT', re.compile(r'\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b')),
    ('DB_URL_WITH_PASSWORD', re.compile(r'\b(?:postgres(?:ql)?|redis|mysql|mongodb(?:\+srv)?)://[^\s:@/]+:([^\s@/]{3,})@')),
    ('ASSIGNED_SECRET', re.compile(r'''(?i)\b([A-Z0-9_]*(?:SECRET|PASSWORD|PASSWD|TOKEN|API_KEY|APIKEY|PRIVATE_KEY|LICENSE_KEY|SV_LICENSEKEY))\b\s*[:=]\s*["']?([^\s"'#,;)}]{8,})''')),
    ('VAPID_PRIVATE', re.compile(r'\bVAPID_PRIVATE_KEY\s*=\s*[A-Za-z0-9_-]{30,}')),
]
# szándékos, dokumentált fejlesztői/példaértékek (nem titkok) – minden bejegyzés indokolt
ALLOW = [
    (re.compile(r'CSERELD_LE|change-me|dev-only|example|placeholder|<[^>]+>|\$\{|\$\(|\$[A-Z_]{3,}|process\.env|env\.|config\.|\{\$|xxxx|\.\.\.|\*\*\*'), 'példa / sablon / környezeti hivatkozás'),
    (re.compile(r'(?:Token|token|secret|Secret)\s*:\s*[a-z]\w*\.body\.\w+'), 'futásidejű változóhivatkozás (HTTP-válasz mezője), nem literál'),
    (re.compile(r'Tulajdonos2026'), 'dokumentált fejlesztői tulajdonosjelszó – éles módban a kód tiltja (DEFAULT_PASSWORD_BLOCKED)'),
    (re.compile(r'nemesis_dev_jelszo'), 'dokumentált fejlesztői DB-jelszó – éles indításkor assertProductionConfig elutasítja'),
    (re.compile(r'Jelszo12345|Teszt1234|Teszt12345|Password123|Cegvezeto|Jelszo-|Ceg-|LoadTest12345|UjJelszo98765'), 'teszt-/terheléses fiókok jelszava (csak teszt-DB)'),
    (re.compile(r"ErősJelszó123|CégvezetőJelszó1|dev_only_"), 'dokumentációs példaérték (a tulajdonos a sajátját adja meg)'),
    (re.compile(r'refreshToken: r1\.body|mfaToken: l2\.body|secret = part\.slice|feedback\(secret|authSecret = randomBytes'), 'kódbeli változó (nem érték) – téves találat'),
    (re.compile(r'postgres(?:ql)?://postgres@|postgres://postgres:postgres@|//nemesis:nemesis@'), 'helyi fejlesztői kapcsolat jelszó nélkül / teszt'),
]
SKIP_EXT = ('.png', '.jpg', '.jpeg', '.dds', '.ytd', '.ydr', '.woff', '.woff2', '.ttf', '.otf', '.ico', '.gif', '.webp', '.zip', '.gz', '.pdf', '.mp3', '.ogg', '.wav')
SKIP_PATH = re.compile(r'(^|/)(node_modules|package-lock\.json|dist/)|\.min\.js$|/map\.html$|apps/web/index\.html$')

def entropy(s):
    if not s: return 0.0
    from collections import Counter
    n = len(s); return -sum(c / n * math.log2(c / n) for c in Counter(s).values())

def mask(s): return s if len(s) <= 8 else s[:3] + '…' + s[-2:] + f'({len(s)})'

def scan_text(src, path, text, out):
    if path.endswith(SKIP_EXT) or SKIP_PATH.search(path): return
    for i, line in enumerate(text.splitlines(), 1):
        if len(line) > 4000: continue
        for name, rx in RULES:
            for m in rx.finditer(line):
                val = m.group(m.lastindex or 0)
                if name == 'ASSIGNED_SECRET':
                    if entropy(val) < 3.0 or re.fullmatch(r'[a-z_.]+\(?|true|false|null|undefined|required|string|number', val, re.I): continue
                allowed = next((why for rx2, why in ALLOW if rx2.search(line)), None)
                out.append({'source': src, 'path': path, 'line': i, 'rule': name, 'match': mask(val), 'allowed': allowed})

def git_blobs(repo):
    objs = subprocess.run(['git', '-C', repo, 'rev-list', '--all', '--objects'], capture_output=True, text=True, check=True).stdout.splitlines()
    seen = {}
    for l in objs:
        parts = l.split(' ', 1)
        if len(parts) == 2 and parts[0] not in seen: seen[parts[0]] = parts[1]
    types = subprocess.run(['git', '-C', repo, 'cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], input='\n'.join(seen), capture_output=True, text=True).stdout.splitlines()
    for t in types:
        sha, typ, size = t.split()
        if typ == 'blob' and int(size) < 3_000_000: yield sha, seen[sha]

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--git', action='store_true'); ap.add_argument('--repo', default='.'); ap.add_argument('--zip', nargs='*', default=[]); ap.add_argument('--json')
    a = ap.parse_args(); out = []; nblob = 0
    if a.git:
        for sha, path in git_blobs(a.repo):
            if path.endswith(SKIP_EXT) or SKIP_PATH.search(path): continue
            data = subprocess.run(['git', '-C', a.repo, 'cat-file', 'blob', sha], capture_output=True).stdout
            if b'\0' in data[:4096]: continue
            nblob += 1; scan_text(f'git:{sha[:10]}', path, data.decode('utf-8', 'replace'), out)
    for z in a.zip:
        with zipfile.ZipFile(z) as zf:
            for n in zf.namelist():
                bn = n.lower()
                if re.search(r'(^|/)\.env(\.(?!(?:prod\.)?example$|dev$)[a-z.]+)?$|id_rsa|\.pem$|\.key$|license\.cfg$|fxclient\.json$', bn): out.append({'source': os.path.basename(z), 'path': n, 'line': 0, 'rule': 'SENSITIVE_FILENAME', 'match': n, 'allowed': None})
                if n.endswith('/') or bn.endswith(SKIP_EXT): continue
                data = zf.read(n)
                if b'\0' in data[:4096]: continue
                nblob += 1; scan_text(os.path.basename(z), n, data.decode('utf-8', 'replace'), out)
    bad = [x for x in out if not x['allowed']]
    print(f'Vizsgált szöveges objektum: {nblob} · találat: {len(out)} · engedélyezett (dokumentált dev/példa): {len(out) - len(bad)} · NYITOTT: {len(bad)}')
    for x in bad[:200]: print(f"  NYITOTT {x['rule']:<20} {x['source']}:{x['path']}:{x['line']}  {x['match']}")
    if a.json: json.dump(out, open(a.json, 'w'), ensure_ascii=False, indent=1)
    sys.exit(1 if bad else 0)

if __name__ == '__main__': main()
