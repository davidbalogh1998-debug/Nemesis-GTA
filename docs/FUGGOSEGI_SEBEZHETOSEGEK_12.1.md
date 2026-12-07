# Függőségi sebezhetőségi jelentés – CORE 12.1 (javítás előtt és után)

> Forrás: `npm audit` (registry.npmjs.org), 2026-12-07. Nyers adatok: `docs/biztonsag-12.1/npm-audit-ELOTTE*.json`, `npm-audit-UTANA*.json`. Saját vizsgálat – nem független audit.

## Összesítés

| Állapot | Éles függőségek (`--omit=dev`) | Összes (fejlesztőivel) |
|---|---|---|
| Előtte (b355d16) | 14 (magas 8, közepes 6, kritikus 0) | 39 (kritikus 1, magas 8, közepes 30) |
| Utána (core-12.1-security) | **0** | 24 (kritikus 0, magas 0, közepes 24) – mind csak fejlesztői |

**Cél teljesült: az éles függőségekben nincs ismert kritikus vagy magas (sőt semmilyen) sebezhetőség.** A megmaradt 24 közepes a fejlesztői eszközláncban (jest 29, ts-jest, ts-node-dev, autocannon) van; az éles Docker-képbe nem kerül (`npm prune --omit=dev`).

## Frissítési lépések (mindegyik után teljes regresszió)

| # | Lépés | Commit | Regresszió |
|---|---|---|---|
| 1 | kysely 0.27.6 → 0.28.20; `DbService.tx` a 0.28 `AbortedTransactionError`-ja mellett a korábbi viselkedést tartja | 5a14e81 | első futás: 5 bukás (valódi regresszió, javítva) → 337/337 |
| 2 | nodemailer 6.9.16 → 10.6.4; `@types/nodemailer` eltávolítva (saját típusok); új SMTP-teszt | f110929 | 340/340 |
| 3 | NestJS 10.4.22 → 11.2.12 (Express 5, body-parser 2, multer 2.5), swagger 11.4.8, schedule 6.1.3, jwt 11.0.2; nem használt @nestjs/throttler törölve | 4196f01 | 340/340, Lua 48/48, statikus 141/141, böngészős 12.0/11.0/10.0/9.0 zöld |
| 4 | `npm audit fix` (**--force nélkül**): cross-spawn 7.0.6 → 7.1.2 (fejlesztői, kritikus) | 4733891 | célzott tesztek |

## Éles függőségek – csomagonként (előtte-állapot)

| Csomag | Verzió előtte → utána | Közvetlen? | Súlyosság | Közlemények (GHSA) | Érintett NEMESIS-funkció | Intézkedés |
|---|---|---|---|---|---|---|
| `@nestjs/common` | 10.4.22 → 11.2.12 | igen | moderate | közvetett: file-type | a teljes API (keretrendszer); a file-type a FileTypeValidator-on keresztül – a NEMESIS ezt NEM használja (saját bájtminta-alapú típusfelismerés: connect/files.service.ts sniff()) | frissítve (Nest 11) |
| `@nestjs/core` | 10.4.22 → 11.2.12 | igen | moderate | [GHSA-36xv-jgw5-4q75](https://github.com/advisories/GHSA-36xv-jgw5-4q75) (moderate) | a teljes API; a közlemény a kimenet speciális elemeinek kezelésére vonatkozik | frissítve (Nest 11) |
| `@nestjs/platform-express` | 10.4.22 → 11.2.12 | igen | high | közvetett: @nestjs/core, body-parser, multer | minden HTTP-kérés (JSON-törzs), fájlfeltöltés: POST /api/connect/files (multer, bejelentkezett felhasználó) | frissítve (Nest 11, Express 5) |
| `@nestjs/schedule` | 4.1.2 → 6.1.3 | igen | moderate | közvetett: @nestjs/core, uuid | ütemezett feladatok (kamat, pillanatkép, lejáratok); a uuid sebezhető ága (v3/v5/v6 + buffer) nincs használatban | frissítve (6.1.3) |
| `@nestjs/swagger` | 7.4.2 → 11.4.8 | igen | high | közvetett: @nestjs/core, js-yaml, lodash | API-dokumentáció (/api/docs) – élesben alapból kikapcsolt (SWAGGER), felhasználói YAML/sablon bemenet nincs | frissítve (11.4.8) |
| `body-parser` | 1.20.4 → 2.4.0 (express 5.2.1) | nem | high | [GHSA-v422-hmwv-36x6](https://github.com/advisories/GHSA-v422-hmwv-36x6) (low), [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828) (high) | minden JSON-törzsű kérés – DoS tömörített kérés végén lévő bájtokkal (nyilvános végpontokon is: regisztráció, belépés) | frissítve (2.4.0) |
| `file-type` | 20.4.1 → 21.3.4 | nem | moderate | [GHSA-5v7r-6r5c-r473](https://github.com/advisories/GHSA-5v7r-6r5c-r473) (moderate), [GHSA-j47w-4g3g-c36v](https://github.com/advisories/GHSA-j47w-4g3g-c36v) (moderate) | lásd @nestjs/common – a NEMESIS nem hívja | frissítve |
| `js-yaml` | 4.1.0 → 5.5.0 | nem | high | [GHSA-mh29-5h37-fv8m](https://github.com/advisories/GHSA-mh29-5h37-fv8m) (moderate), [GHSA-h67p-54hq-rp68](https://github.com/advisories/GHSA-h67p-54hq-rp68) (moderate), [GHSA-52cp-r559-cp3m](https://github.com/advisories/GHSA-52cp-r559-cp3m) (high), [GHSA-5p4m-2wfm-xmqj](https://github.com/advisories/GHSA-5p4m-2wfm-xmqj) (high), [GHSA-2883-xcg3-v3hh](https://github.com/advisories/GHSA-2883-xcg3-v3hh) (high) | csak a Swagger-dokumentáció generálása (kimenet, nem bemenet) | frissítve |
| `kysely` | 0.27.6 → 0.28.20 | igen | high | [GHSA-wmrf-hv6w-mr66](https://github.com/advisories/GHSA-wmrf-hv6w-mr66) (high), [GHSA-8cpq-38p9-67gx](https://github.com/advisories/GHSA-8cpq-38p9-67gx) (high), [GHSA-pv5w-4p9q-p3v2](https://github.com/advisories/GHSA-pv5w-4p9q-p3v2) (high) | a teljes adatbázis-réteg. A JSONPath- (.key()/jsonPath) és sql.lit()-ágak nincsenek használatban; MySQL-ág nem releváns (PostgreSQL). Kódvizsgálat: 2 sql.raw/sql.ref, mindkettő rögzített értékkel | frissítve (0.28.20) + tranzakció-viselkedés megőrzése (db.service.ts) |
| `lodash` | 4.17.21 → 4.18.1 | nem | high | [GHSA-r5fr-rjxr-66jc](https://github.com/advisories/GHSA-r5fr-rjxr-66jc) (high), [GHSA-xxjr-mmjv-4gpg](https://github.com/advisories/GHSA-xxjr-mmjv-4gpg) (moderate) | csak a Swagger belsejében (_.template felhasználói bemenet nélkül) | frissítve |
| `multer` | 2.0.2 → 2.5.0 | nem | high | [GHSA-xf7r-hgr6-v32p](https://github.com/advisories/GHSA-xf7r-hgr6-v32p) (high), [GHSA-v52c-386h-88mc](https://github.com/advisories/GHSA-v52c-386h-88mc) (high), [GHSA-5528-5vmv-3xc2](https://github.com/advisories/GHSA-5528-5vmv-3xc2) (high), [GHSA-72gw-mp4g-v24j](https://github.com/advisories/GHSA-72gw-mp4g-v24j) (high), [GHSA-3p4h-7m6x-2hcm](https://github.com/advisories/GHSA-3p4h-7m6x-2hcm) (moderate), [GHSA-wc9g-mqfw-jrwm](https://github.com/advisories/GHSA-wc9g-mqfw-jrwm) (high), [GHSA-qvfw-j98x-7q72](https://github.com/advisories/GHSA-qvfw-j98x-7q72) (low), [GHSA-535w-7cp7-47q4](https://github.com/advisories/GHSA-535w-7cp7-47q4) (high), [GHSA-q7qp-rjg7-q26m](https://github.com/advisories/GHSA-q7qp-rjg7-q26m) (high) | fájlfeltöltés (POST /api/connect/files, 105 MB-os keret, csak bejelentkezve) – több DoS-közlemény | frissítve (2.5.0) |
| `nodemailer` | 6.9.16 → 10.6.4 | igen | high | [GHSA-mm7p-fcc7-pg87](https://github.com/advisories/GHSA-mm7p-fcc7-pg87) (moderate), [GHSA-c7w3-x93f-qmm8](https://github.com/advisories/GHSA-c7w3-x93f-qmm8) (low), [GHSA-vvjj-xcjg-gr5g](https://github.com/advisories/GHSA-vvjj-xcjg-gr5g) (moderate), [GHSA-268h-hp4c-crq3](https://github.com/advisories/GHSA-268h-hp4c-crq3) (moderate), [GHSA-wqvq-jvpq-h66f](https://github.com/advisories/GHSA-wqvq-jvpq-h66f) (moderate), [GHSA-rcmh-qjqh-p98v](https://github.com/advisories/GHSA-rcmh-qjqh-p98v) (high), [GHSA-p6gq-j5cr-w38f](https://github.com/advisories/GHSA-p6gq-j5cr-w38f) (high), [GHSA-8m3c-c648-2xjj](https://github.com/advisories/GHSA-8m3c-c648-2xjj) (moderate), [GHSA-wmmp-3585-3rmp](https://github.com/advisories/GHSA-wmmp-3585-3rmp) (moderate), [GHSA-2x7j-588g-ccc2](https://github.com/advisories/GHSA-2x7j-588g-ccc2) (high), [GHSA-cc9r-2j5m-2m83](https://github.com/advisories/GHSA-cc9r-2j5m-2m83) (moderate), [GHSA-6vj9-mwq6-2f5v](https://github.com/advisories/GHSA-6vj9-mwq6-2f5v) (moderate), [GHSA-8vvx-rff5-p5rq](https://github.com/advisories/GHSA-8vvx-rff5-p5rq) (moderate), [GHSA-v53p-9fqp-m79j](https://github.com/advisories/GHSA-v53p-9fqp-m79j) (high), [GHSA-r7g4-qg5f-qqm2](https://github.com/advisories/GHSA-r7g4-qg5f-qqm2) (high), [GHSA-39m8-27wv-hr27](https://github.com/advisories/GHSA-39m8-27wv-hr27) (moderate), [GHSA-8c8m-p3m8-cjg8](https://github.com/advisories/GHSA-8c8m-p3m8-cjg8) (moderate), [GHSA-m943-m63m-w62w](https://github.com/advisories/GHSA-m943-m63m-w62w) (moderate), [GHSA-85x2-q946-cp5h](https://github.com/advisories/GHSA-85x2-q946-cp5h) (moderate), [GHSA-4ffr-jq9g-5ffx](https://github.com/advisories/GHSA-4ffr-jq9g-5ffx) (moderate), [GHSA-g73g-hqqh-jr95](https://github.com/advisories/GHSA-g73g-hqqh-jr95) (moderate), [GHSA-4g23-2xm8-66gc](https://github.com/advisories/GHSA-4g23-2xm8-66gc) (moderate) | e-mail küldés (regisztráció-megerősítés, jelszó-visszaállítás); a felhasználó által megadott e-mail-cím az addressparseren megy át (DoS-közlemények relevánsak) | frissítve (10.6.4) + új SMTP-teszt |
| `qs` | 6.14.3 → 6.17.1 | nem | moderate | [GHSA-q8mj-m7cp-5q26](https://github.com/advisories/GHSA-q8mj-m7cp-5q26) (moderate), [GHSA-x5fp-wj9c-mxmx](https://github.com/advisories/GHSA-x5fp-wj9c-mxmx) (moderate), [GHSA-4mjr-xmp4-gh2g](https://github.com/advisories/GHSA-4mjr-xmp4-gh2g) (moderate), [GHSA-6pq8-jhm2-2vcw](https://github.com/advisories/GHSA-6pq8-jhm2-2vcw) (moderate) | Express query- és urlencoded-feldolgozás (Express 5 alapból „simple” query parser) | frissítve (Express 5) |
| `uuid` | 11.0.3 → – (a @nestjs/schedule 6 már nem használja) | nem | moderate | [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq) (moderate) | @nestjs/schedule belső használat | frissítve (a függőség megszűnt) |

## Fejlesztői függőségek

### Előtte

| Csomag | Súlyosság | Közvetlen? | Közlemények |
|---|---|---|---|
| `@jest/core` | moderate | nem | közvetett: @jest/reporters, @jest/transform, jest-config, jest-resolve-dependencies, jest-runner, jest-runtime, jest-snapshot |
| `@jest/expect` | moderate | nem | közvetett: jest-snapshot |
| `@jest/globals` | moderate | nem | közvetett: @jest/expect |
| `@jest/reporters` | moderate | nem | közvetett: @jest/transform, glob |
| `@jest/transform` | moderate | nem | közvetett: babel-plugin-istanbul |
| `@nestjs/testing` | moderate | igen | közvetett: @nestjs/core, @nestjs/platform-express |
| `autocannon` | moderate | igen | közvetett: hyperid |
| `babel-jest` | moderate | nem | közvetett: @jest/transform, babel-plugin-istanbul |
| `babel-plugin-istanbul` | moderate | nem | közvetett: test-exclude |
| `create-jest` | moderate | nem | közvetett: jest-config |
| `cross-spawn` | critical | nem | GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f |
| `glob` | moderate | nem | GHSA-c6wh-w8c3-cv3g |
| `hyperid` | moderate | nem | közvetett: uuid |
| `jest` | moderate | igen | közvetett: @jest/core, jest-cli |
| `jest-circus` | moderate | nem | közvetett: @jest/expect, jest-runtime, jest-snapshot |
| `jest-cli` | moderate | nem | közvetett: @jest/core, create-jest, jest-config |
| `jest-config` | moderate | nem | közvetett: babel-jest, glob, jest-circus, jest-runner |
| `jest-resolve-dependencies` | moderate | nem | közvetett: jest-snapshot |
| `jest-runner` | moderate | nem | közvetett: @jest/transform, jest-runtime |
| `jest-runtime` | moderate | nem | közvetett: @jest/globals, @jest/transform, glob, jest-snapshot |
| `jest-snapshot` | moderate | nem | közvetett: @jest/transform |
| `rimraf` | moderate | nem | közvetett: glob |
| `test-exclude` | moderate | nem | közvetett: glob |
| `ts-jest` | moderate | igen | közvetett: @jest/transform, babel-jest, jest |
| `ts-node-dev` | moderate | igen | közvetett: rimraf |

### Utána (megmaradt, csak fejlesztői)

| Csomag | Súlyosság | Ok | Javasolt intézkedés |
|---|---|---|---|
| `@jest/core` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `@jest/expect` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `@jest/globals` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `@jest/reporters` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `@jest/transform` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `autocannon` | moderate | az npm a autocannon 9.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `babel-jest` | moderate | az npm a ts-jest 29.1.2-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `babel-plugin-istanbul` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `create-jest` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `glob` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `hyperid` | moderate | az npm a autocannon 9.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `jest` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `jest-circus` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `jest-cli` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `jest-config` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `jest-resolve-dependencies` | moderate | nem törő javítás elérhető | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `jest-runner` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `jest-runtime` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `jest-snapshot` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `rimraf` | moderate | nincs javítás | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `test-exclude` | moderate | az npm a jest 25.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `ts-jest` | moderate | az npm a ts-jest 29.1.2-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `ts-node-dev` | moderate | nincs javítás | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |
| `uuid` | moderate | az npm a autocannon 9.0.0-re (visszalépés) javasolná – nem alkalmazható | jest 30 / ts-jest 29.4+ / ts-node-dev kiváltása (tsx) – külön karbantartási feladat; élesítést nem akadályoz (nem kerül az éles képbe) |

## Élesítési akadályok a függőségek miatt

Nincs. (Az élesítés többi feltétele – Docker, LiveKit, ClamAV, push, böngészők, célgépes terhelés, valódi FiveM-kliens, külső biztonsági audit – változatlanul nyitott.)
