#!/usr/bin/env python3
"""CORE 12.1 – a független audit csomag fájljegyzéke: a biztonságkritikus forrásfájlok SHA-256-ja az auditált commitnál.
   python3 scripts/security/audit_manifest.py > docs/FUGGETLEN_AUDIT_CSOMAG_12.1/FAJLJEGYZEK.md"""
import hashlib, subprocess, os
R = os.path.join(os.path.dirname(__file__), '..', '..')
GROUPS = [
 ('Hitelesítés, munkamenet, jogosultság', ['apps/api/src/auth/auth.service.ts', 'apps/api/src/auth/auth.controller.ts', 'apps/api/src/auth/dto.ts', 'apps/api/src/auth/auth.module.ts', 'apps/api/src/common/auth.guard.ts', 'apps/api/src/common/auth.decorators.ts', 'apps/api/src/common/roles.ts', 'apps/api/src/admin/admin.controller.ts']),
 ('Konfiguráció, indulás, DB', ['apps/api/src/config/config.ts', 'apps/api/src/main.ts', 'apps/api/src/db/db.service.ts', 'apps/api/src/db/redis.service.ts', 'apps/api/src/db/migrate.ts', 'apps/api/src/economy/devmoney.guard.ts', 'infra/postgres/app-role.sql']),
 ('Főkönyv és pénzmozgás', ['apps/api/src/economy/ledger.service.ts', 'apps/api/src/economy/economy.service.ts', 'apps/api/src/economy/economy.controller.ts']),
 ('Külső adapterek (bridge, FiveM)', ['apps/api/src/biz/bridge.service.ts', 'apps/api/src/fivem/fivem.service.ts', 'apps/api/src/fivem/fivem.controller.ts', 'fivem/resources/[nemesis]/nemesis-bridge/server/main.lua']),
 ('Valós idejű kommunikáció és fájlok', ['apps/api/src/connect/ws.gateway.ts', 'apps/api/src/connect/files.service.ts', 'apps/api/src/connect/connect.controller.ts', 'apps/api/src/mail/mail.service.ts']),
 ('Web és kiszolgálás', ['apps/web/src/app.js', 'apps/web/src/world.js', 'apps/web/src/wf.js', 'apps/web/src/police.js', 'infra/caddy/Caddyfile', 'scripts/dev-proxy.js', 'docker-compose.yml', 'docker-compose.prod.yml', 'apps/api/Dockerfile', 'scripts/backup-loop.sh']),
 ('Párhuzamosság / DB-kapcsolatkészlet (3.9)', ['apps/api/src/life/life.core.ts', 'apps/api/src/life/vitals.service.ts', 'apps/api/src/life/phone.service.ts']),
 ('CORE 13.0 NUI (Player Experience)', ['apps/api/src/fivem/ui-ops.ts', 'apps/api/test/core130.nui.e2e.spec.ts', 'fivem/resources/[nemesis-ui]/nemesis-ui/server/main.lua', 'fivem/resources/[nemesis-ui]/nemesis-ui/client/main.lua', 'fivem/resources/[nemesis-ui]/nemesis-ui/html/js/core.js', 'fivem/resources/[nemesis-ui]/nemesis-ui/html/js/preview.js']),
 ('Biztonsági eszközök és tesztek', ['scripts/security/scan_secrets.py', 'scripts/security/xss_seed.py', 'scripts/security/xss_crawl.js', 'apps/api/test/core121.security.e2e.spec.ts', 'apps/api/test/security.e2e.spec.ts', 'apps/api/test/mail.smtp.spec.ts']),
]
head = subprocess.run(['git', '-C', R, 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip()
print('# Fájljegyzék – biztonságkritikus fájlok (SHA-256)\n')
print(f'Készült a `{head[:12]}` commit munkakönyvtárából. Az auditor a saját példányán ellenőrizheti: `sha256sum <fájl>`.\n')
for g, files in GROUPS:
    print(f'## {g}\n\n| Fájl | Sorok | SHA-256 |\n|---|---:|---|')
    for f in files:
        p = os.path.join(R, f)
        if not os.path.exists(p): print(f'| `{f}` | – | HIÁNYZIK |'); continue
        b = open(p, 'rb').read(); print(f'| `{f}` | {b.count(chr(10).encode())} | `{hashlib.sha256(b).hexdigest()}` |')
    print()
