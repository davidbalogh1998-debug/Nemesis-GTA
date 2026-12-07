# Független kódaudit – ellenőrzőcsomag (NEMESIS CORE 12.1)

> Ez a csomag egy **későbbi, másik fejlesztő vagy AI** által végzett független auditot készít elő. A NEMESIS fejlesztőjének saját ellenőrzése (`docs/BIZTONSAGI_JELENTES_12.1.md`) **nem független audit**, és nem helyettesíti azt. Az auditor ne fogadja el bizonyítékként a fejlesztő állításait – ellenőrizze azokat.

## 1. Mit kell auditálni

| Prioritás | Terület | Miért | Kiindulópont |
|---|---|---|---|
| 1 | Főkönyv integritása (kettős könyvvitel, hash-lánc, változtathatatlanság, idempotencia) | pénz- és tárgyduplikáció, fedezetlen pénz | `apps/api/src/economy/ledger.service.ts`, `migrations/*ledger*`, `journal_entries`/`postings` triggerek |
| 1 | Hitelesítés, munkamenet, 2FA, jelszó-visszaállítás | fiókátvétel | `apps/api/src/auth/*`, `common/auth.guard.ts` |
| 1 | Jogosultságkezelés (920 HTTP-végpont) | jogosulatlan admin-/tulajdonosi művelet, idegen karakter/cég adatai | `common/roles.ts`, `@RequirePerms`, minden `*.controller.ts`; különösen a `characterId`/`businessId`-t paraméterként fogadó végpontok (tulajdonjog-ellenőrzés) |
| 1 | Fejlesztői pénz és jelszavak kizárása élesből | 5 Mrd NFt teszt-kibocsátás | `economy/devmoney.guard.ts`, `config.ts assertProductionConfig`, `migrations/0044` |
| 2 | Webes XSS (≈20 000 sor sablon-literál alapú renderelés) | tárolt XSS | `apps/web/src/*.js` – minden `${…}` beillesztés, különösen a `stat()`, `tg()`, `tbl3()` segédfüggvények hívói |
| 2 | WebSocket és csatorna-jogosultságok | IC/OOC szivárgás, idegen csatorna olvasása | `connect/ws.gateway.ts`, `connect/core.ts access()` |
| 2 | Fájlfeltöltés és -kiszolgálás | kártevő, XSS fájlon át, DoS | `connect/files.service.ts`, `world/world.controller.ts files/:id/:file` |
| 2 | Bridge / FiveM-adapter | hamis játékesemények, visszajátszás | `biz/bridge.service.ts`, `fivem/fivem.service.ts`, `nemesis-bridge/server/main.lua` |
| 3 | Konfiguráció, Docker, Caddy, mentés | rossz alapértékek | `docker-compose*.yml`, `infra/`, `scripts/backup-loop.sh` |

## 2. Fenyegetési modell (rövid)
- **Támadók:** névtelen internetes felhasználó; bejelentkezett játékos (saját karakterrel, céggel); rosszindulatú moderátor/adminisztrátor (rangján belül); kompromittált FiveM-szerver (bridge-kulccsal); hálózati megfigyelő (TLS-en kívül).
- **Védendő:** NFt-főkönyv és tárgyak (nincs valódi pénz, de a játékgazdaság integritása a fő érték); fiókok; OOC-személyes adatok (e-mail, IP); IC/OOC elkülönítés; moderációs és audit-naplók.
- **Feltételezések:** élesben HTTPS (Caddy), a DB és a Redis nem kitett, a FiveM-adapter élesben kódszinten tiltott, `RATE_LIMIT` és admin-2FA élesben kötelező.

## 3. Ellenőrzőlista
Lásd `ELLENORZOLISTA.md` – minden ponthoz: mit, hol, hogyan, és a fejlesztő állítása (amit az auditor cáfolhat).

## 4. Futtatható eszközök
Lásd `FUTTATAS.md`. Az auditor ajánlottan **saját** eszközeit is futtassa (pl. `gitleaks`, `trufflehog`, `semgrep`, `osv-scanner`, ZAP) – a fejlesztői környezetben ezeket nem lehetett telepíteni.

## 5. Fájljegyzék
`FAJLJEGYZEK.md` – a biztonságkritikus fájlok SHA-256-ja az auditált commitnál.

## 6. Ismert, a fejlesztő által már dokumentált hiányosságok
`docs/BIZTONSAGI_JELENTES_12.1.md` 5. fejezet és `docs/ISMERT_HIBAK_12.1_13.0.md`. Ezeket az auditor ne „új” leletként, hanem ellenőrzendő kockázatként kezelje (súlyosság-besorolását felülbírálhatja).
