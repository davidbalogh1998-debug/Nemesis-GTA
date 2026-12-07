#!/usr/bin/env python3
"""CORE 12.1 – függőségi sebezhetőségi jelentés a rögzített npm audit kimenetekből (előtte / utána).
   python3 scripts/security/gen_vuln_report.py → docs/FUGGOSEGI_SEBEZHETOSEGEK_12.1.md"""
import json, os
D = os.path.join(os.path.dirname(__file__), '..', '..', 'docs')
B = os.path.join(D, 'biztonsag-12.1')
pre, pre_prod = json.load(open(f'{B}/npm-audit-ELOTTE.json')), json.load(open(f'{B}/npm-audit-ELOTTE-prod.json'))
post, post_prod = json.load(open(f'{B}/npm-audit-UTANA.json')), json.load(open(f'{B}/npm-audit-UTANA-prod.json'))
lock_before_ver = {  # a frissítés előtti telepített verziók (package-lock, b355d16)
    '@nestjs/common': '10.4.22', '@nestjs/core': '10.4.22', '@nestjs/platform-express': '10.4.22', '@nestjs/schedule': '4.1.2', '@nestjs/swagger': '7.4.2',
    'body-parser': '1.20.4', 'file-type': '20.4.1', 'js-yaml': '4.1.0', 'kysely': '0.27.6', 'lodash': '4.17.21', 'multer': '2.0.2', 'nodemailer': '6.9.16', 'qs': '6.14.3', 'uuid': '11.0.3'}
after_ver = {'@nestjs/common': '11.2.12', '@nestjs/core': '11.2.12', '@nestjs/platform-express': '11.2.12', '@nestjs/schedule': '6.1.3', '@nestjs/swagger': '11.4.8',
    'body-parser': '2.4.0 (express 5.2.1)', 'file-type': '21.3.4', 'js-yaml': '5.5.0', 'kysely': '0.28.20', 'lodash': '4.18.1', 'multer': '2.5.0', 'nodemailer': '10.6.4', 'qs': '6.17.1', 'uuid': '– (a @nestjs/schedule 6 már nem használja)'}
IMPACT = {
 '@nestjs/common': ('a teljes API (keretrendszer); a file-type a FileTypeValidator-on keresztül – a NEMESIS ezt NEM használja (saját bájtminta-alapú típusfelismerés: connect/files.service.ts sniff())', 'frissítve (Nest 11)'),
 '@nestjs/core': ('a teljes API; a közlemény a kimenet speciális elemeinek kezelésére vonatkozik', 'frissítve (Nest 11)'),
 '@nestjs/platform-express': ('minden HTTP-kérés (JSON-törzs), fájlfeltöltés: POST /api/connect/files (multer, bejelentkezett felhasználó)', 'frissítve (Nest 11, Express 5)'),
 '@nestjs/schedule': ('ütemezett feladatok (kamat, pillanatkép, lejáratok); a uuid sebezhető ága (v3/v5/v6 + buffer) nincs használatban', 'frissítve (6.1.3)'),
 '@nestjs/swagger': ('API-dokumentáció (/api/docs) – élesben alapból kikapcsolt (SWAGGER), felhasználói YAML/sablon bemenet nincs', 'frissítve (11.4.8)'),
 'body-parser': ('minden JSON-törzsű kérés – DoS tömörített kérés végén lévő bájtokkal (nyilvános végpontokon is: regisztráció, belépés)', 'frissítve (2.4.0)'),
 'file-type': ('lásd @nestjs/common – a NEMESIS nem hívja', 'frissítve'),
 'js-yaml': ('csak a Swagger-dokumentáció generálása (kimenet, nem bemenet)', 'frissítve'),
 'kysely': ('a teljes adatbázis-réteg. A JSONPath- (.key()/jsonPath) és sql.lit()-ágak nincsenek használatban; MySQL-ág nem releváns (PostgreSQL). Kódvizsgálat: 2 sql.raw/sql.ref, mindkettő rögzített értékkel', 'frissítve (0.28.20) + tranzakció-viselkedés megőrzése (db.service.ts)'),
 'lodash': ('csak a Swagger belsejében (_.template felhasználói bemenet nélkül)', 'frissítve'),
 'multer': ('fájlfeltöltés (POST /api/connect/files, 105 MB-os keret, csak bejelentkezve) – több DoS-közlemény', 'frissítve (2.5.0)'),
 'nodemailer': ('e-mail küldés (regisztráció-megerősítés, jelszó-visszaállítás); a felhasználó által megadott e-mail-cím az addressparseren megy át (DoS-közlemények relevánsak)', 'frissítve (10.6.4) + új SMTP-teszt'),
 'qs': ('Express query- és urlencoded-feldolgozás (Express 5 alapból „simple” query parser)', 'frissítve (Express 5)'),
 'uuid': ('@nestjs/schedule belső használat', 'frissítve (a függőség megszűnt)'),
}
def advs(v): return [x for x in v['via'] if isinstance(x, dict)]
o = ['# Függőségi sebezhetőségi jelentés – CORE 12.1 (javítás előtt és után)\n\n',
     '> Forrás: `npm audit` (registry.npmjs.org), 2026-12-07. Nyers adatok: `docs/biztonsag-12.1/npm-audit-ELOTTE*.json`, `npm-audit-UTANA*.json`. Saját vizsgálat – nem független audit.\n\n',
     '## Összesítés\n\n| Állapot | Éles függőségek (`--omit=dev`) | Összes (fejlesztőivel) |\n|---|---|---|\n',
     f"| Előtte (b355d16) | {pre_prod['metadata']['vulnerabilities']['total']} (magas {pre_prod['metadata']['vulnerabilities']['high']}, közepes {pre_prod['metadata']['vulnerabilities']['moderate']}, kritikus {pre_prod['metadata']['vulnerabilities']['critical']}) | {pre['metadata']['vulnerabilities']['total']} (kritikus {pre['metadata']['vulnerabilities']['critical']}, magas {pre['metadata']['vulnerabilities']['high']}, közepes {pre['metadata']['vulnerabilities']['moderate']}) |\n",
     f"| Utána (core-12.1-security) | **{post_prod['metadata']['vulnerabilities']['total']}** | {post['metadata']['vulnerabilities']['total']} (kritikus {post['metadata']['vulnerabilities']['critical']}, magas {post['metadata']['vulnerabilities']['high']}, közepes {post['metadata']['vulnerabilities']['moderate']}) – mind csak fejlesztői |\n\n",
     '**Cél teljesült: az éles függőségekben nincs ismert kritikus vagy magas (sőt semmilyen) sebezhetőség.** A megmaradt 24 közepes a fejlesztői eszközláncban (jest 29, ts-jest, ts-node-dev, autocannon) van; az éles Docker-képbe nem kerül (`npm prune --omit=dev`).\n\n',
     '## Frissítési lépések (mindegyik után teljes regresszió)\n\n| # | Lépés | Commit | Regresszió |\n|---|---|---|---|\n',
     '| 1 | kysely 0.27.6 → 0.28.20; `DbService.tx` a 0.28 `AbortedTransactionError`-ja mellett a korábbi viselkedést tartja | 5a14e81 | első futás: 5 bukás (valódi regresszió, javítva) → 337/337 |\n',
     '| 2 | nodemailer 6.9.16 → 10.6.4; `@types/nodemailer` eltávolítva (saját típusok); új SMTP-teszt | f110929 | 340/340 |\n',
     '| 3 | NestJS 10.4.22 → 11.2.12 (Express 5, body-parser 2, multer 2.5), swagger 11.4.8, schedule 6.1.3, jwt 11.0.2; nem használt @nestjs/throttler törölve | 4196f01 | 340/340, Lua 48/48, statikus 141/141, böngészős 12.0/11.0/10.0/9.0 zöld |\n',
     '| 4 | `npm audit fix` (**--force nélkül**): cross-spawn 7.0.6 → 7.1.2 (fejlesztői, kritikus) | 4733891 | célzott tesztek |\n\n',
     '## Éles függőségek – csomagonként (előtte-állapot)\n\n| Csomag | Verzió előtte → utána | Közvetlen? | Súlyosság | Közlemények (GHSA) | Érintett NEMESIS-funkció | Intézkedés |\n|---|---|---|---|---|---|---|\n']
for k, v in sorted(pre_prod['vulnerabilities'].items()):
    ids = ', '.join(f"[{a['url'].split('/')[-1]}]({a['url']}) ({a['severity']})" for a in advs(v)) or ('közvetett: ' + ', '.join(x for x in v['via'] if isinstance(x, str)))
    imp, act = IMPACT.get(k, ('–', '–'))
    o.append(f"| `{k}` | {lock_before_ver.get(k,'?')} → {after_ver.get(k,'?')} | {'igen' if v['isDirect'] else 'nem'} | {v['severity']} | {ids} | {imp} | {act} |\n")
o.append('\n## Fejlesztői függőségek\n\n### Előtte\n\n| Csomag | Súlyosság | Közvetlen? | Közlemények |\n|---|---|---|---|\n')
prodk = set(pre_prod['vulnerabilities'])
for k, v in sorted(pre['vulnerabilities'].items()):
    if k in prodk: continue
    o.append(f"| `{k}` | {v['severity']} | {'igen' if v['isDirect'] else 'nem'} | {', '.join(a['url'].split('/')[-1] for a in advs(v)) or 'közvetett: ' + ', '.join(x for x in v['via'] if isinstance(x, str))[:120]} |\n")
o.append('\n### Utána (megmaradt, csak fejlesztői)\n\n| Csomag | Súlyosság | Ok | Javasolt intézkedés |\n|---|---|---|---|\n')
for k, v in sorted(post['vulnerabilities'].items()):
    fx = v['fixAvailable']; why = 'nincs javítás' if fx is False else (f"az npm a {fx['name']} {fx['version']}-re (visszalépés) javasolná – nem alkalmazható" if isinstance(fx, dict) else 'nem törő javítás elérhető')
    o.append(f"| `{k}` | {v['severity']} | {why} | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |\n")
o.append('\n## Élesítési akadályok a függőségek miatt\n\nNincs. (Az élesítés többi feltétele – Docker, LiveKit, ClamAV, push, böngészők, célgépes terhelés, valódi FiveM-kliens, külső biztonsági audit – változatlanul nyitott.)\n')
open(os.path.join(D, 'FUGGOSEGI_SEBEZHETOSEGEK_12.1.md'), 'w').write(''.join(o)); print('ok', len(''.join(o)))
