# Független audit – futtatási útmutató

Előfeltétel: PostgreSQL 16, Redis 7, Node 22, Python 3, Chromium + Playwright (a böngészős lépésekhez). **Csak fejlesztői / másolat-adatbázison!**

```bash
git checkout core-12.1-security          # vagy core-13.0-dev
cd apps/api && npm ci && npm run build

# 1) függőségek
npm audit --omit=dev                     # elvárt (2026-12-07): 0
npm audit                                # fejlesztői: 24 közepes (jest/ts-node-dev/autocannon lánc)

# 2) teljes regresszió (nemesis_test adatbázist hoz létre/töröl)
npx jest --runInBand --forceExit --testPathIgnorePatterns test/sim
npx jest --runInBand --forceExit test/core121.security.e2e.spec.ts    # a 12.1-es javítások tesztjei

# 3) titokkeresés (saját, minta+entrópia alapú eszköz; ajánlott mellé: gitleaks detect, trufflehog git file://.)
python3 scripts/security/scan_secrets.py --git
python3 scripts/security/scan_secrets.py --zip <átadott zip-ek>

# 4) dinamikus XSS-vizsgálat (másolat-DB: nemesis_xss* néven kötelező)
createdb -T nemesis_dev nemesis_xss
python3 scripts/security/xss_seed.py nemesis_xss
DATABASE_URL=postgresql://…/nemesis_xss PORT=3200 node dist/main.js &        # API a másolaton
API_TARGET=http://127.0.0.1:3200 node scripts/dev-proxy.js 8090 &
BASE=http://localhost:8090/ PLAYWRIGHT=… CHROME=… OUT=/tmp/xss node scripts/security/xss_crawl.js owner:<jelszó> <játékos>:<jelszó>

# 5) legkisebb jogosultság
createdb -T nemesis_dev nemesis_lp
psql postgresql://postgres@localhost/nemesis_lp -v app_role=nemesis_app_test -v app_password='…' -f infra/postgres/app-role.sql
psql postgresql://nemesis_app_test:…@localhost/nemesis_lp -c "ALTER TABLE journal_entries DISABLE TRIGGER ALL"   # elvárt: must be owner
DATABASE_URL=postgresql://nemesis_app_test:…@localhost/nemesis_lp MIGRATION_DATABASE_URL=postgresql://postgres@localhost/nemesis_lp node dist/main.js

# 6) mentés / visszaállítás + éles indulási őr
pg_dump -Fc -f x.dump nemesis_fivem && createdb nemesis_restore && pg_restore -d nemesis_restore --no-owner x.dump
NODE_ENV=production DATABASE_URL=…/nemesis_restore JWT_SECRET=$(openssl rand -base64 48) COOKIE_SECURE=true MAIL_MODE=smtp SMTP_HOST=smtp.pelda.hu \
  WEB_ORIGIN=https://pelda.hu PUBLIC_URL=https://pelda.hu SCHEDULER=off AV_MODE=clamav BRIDGE_MOCK=off node dist/main.js   # elvárt: DEV_MONEY_IN_PRODUCTION, kilépés

# 7) terhelés (főkönyv-integritás terhelés alatt)
OWNER_LOGIN=owner OWNER_PASSWORD=… bash scripts/bench/perf-12.1.sh
```

Javasolt további, a fejlesztői környezetben nem futtatott eszközök: `semgrep --config p/nodejs --config p/typescript`, `osv-scanner --lockfile apps/api/package-lock.json`, OWASP ZAP baseline a webre, `sqlmap` a nyilvános végpontokra (csak tesztkörnyezetben), `testssl.sh` az éles domainre.
