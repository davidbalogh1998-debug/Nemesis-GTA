# API áttekintés

Alap útvonal: `/api`. Teljes, kipróbálható leírás: `/api/docs` (Swagger; élesben a `SWAGGER=false` kikapcsolja).
Hitelesítés: `Authorization: Bearer <accessToken>`. Hibaformátum: `{ "error": "KOD", "message": "magyar üzenet" }`.
Natív kliens (pl. FiveM szerveroldal) a frissítő tokent a törzsben kapja, ha `x-nemesis-client: native` fejlécet küld.

## Hitelesítés – `/api/auth`
| | Végpont | |
|---|---|---|
| POST | `/register` | fiók létrehozása, megerősítő levél |
| POST | `/verify-email`, `/resend-verification` | e-mail megerősítés |
| POST | `/login` | belépés (2FA esetén `mfaRequired` + `mfaToken`) |
| POST | `/login/mfa` | 2FA kód vagy helyreállító kód |
| POST | `/refresh`, `/logout`, `/logout-all` | munkamenet |
| GET | `/me`, `/sessions` · DELETE `/sessions/:id` | saját adatok, eszközök |
| POST | `/forgot-password`, `/reset-password`, `/password` | jelszó |
| POST | `/2fa/setup`, `/2fa/enable`, `/2fa/disable` | kétlépcsős azonosítás |

## Whitelist – `/api/whitelist`
| | Végpont | Jog |
|---|---|---|
| GET | `/me` | saját jelentkezés állapota |
| POST | `/apply`, `/exam/start`, `/exam/submit` | jelentkező |
| GET | `/applications?status=` | `whitelist.review` |
| POST | `/applications/:id/decide` (INTERVIEW / REJECTED) | `whitelist.review` |
| POST | `/applications/:id/interview`, `/interviews/:id/result` | `whitelist.interview` |
| GET/POST/PATCH | `/questions` | `whitelist.questions` |

## Karakterek – `/api/characters`
GET `/` · POST `/` · GET `/:id` · PATCH `/:id` (lakcím, fotó, háttértörténet) · PATCH `/:id/admin` · GET `/lookup/:NB-azonosító`

## Gazdaság – `/api/economy/:characterId`
GET `/summary` · GET `/transactions?limit=&before=` · POST `/transfer` · POST `/move` (`CASH_DEPOSIT` / `CASH_WITHDRAW` / `SAVINGS_DEPOSIT` / `SAVINGS_WITHDRAW`)

## Admin – `/api/admin`
- Felhasználók: GET `/users`, `/users/:id`, POST `/users/:id/role`, `/users/:id/warn`, `/users/:id/ban`, `/bans/:id/lift`
- GET `/audit`, `/overview`
- Gazdaság: GET `/economy/stats`, `/economy/verify`; POST `/economy/mint`, `/grant`, `/charge`, `/freeze`, `/snapshot`, `/interest/run`

## Egyéb
GET `/api/health` (adatbázis + Redis állapot) · GET `/api/dev/mail?to=` (csak fejlesztői környezetben)

## CORE 2.0 – tulajdonrendszer
Minden játékos-végpont `characterId` paramétert kér (a saját karakter NB-azonosítója); más karakter nevében semmilyen jogosultsággal nem lehet vásárolni vagy eladni. A pénzmozgató kérések `idempotencyKey`-t kérnek.

| | Végpont | |
|---|---|---|
| GET | `/vehicles/catalog` | típusok, színek, biztosítási napidíj |
| GET | `/vehicles?characterId=` · `/vehicles/:id?characterId=` | saját járművek, előzmények |
| POST | `/vehicles/buy` · `/vehicles/:id/gift` · `/vehicles/:id/park` · `/vehicles/:id/insure` | vásárlás, átírás, garázs, biztosítás |
| GET | `/properties/for-sale` · `/properties?characterId=` · `/properties/leases?characterId=` | állami kínálat, saját/bérelt, szerződések |
| POST | `/properties/:id/buy` · `/properties/:id/utilities` · `/properties/leases/:id/pay` · `/properties/leases/:id/end` | vásárlás, rezsi, bérleti díj, felmondás |
| GET | `/inventory/catalog` · `/inventory?characterId=` · `/inventory/history?characterId=` | katalógus, tárolók és tárgyak, mozgások |
| POST | `/inventory/shop` · `/inventory/transfer` | bolti vásárlás, áthelyezés / átadás |
| GET | `/market/listings?type=&q=&minPrice=&maxPrice=&district=&sort=` · `/market/listings/:id` · `/market/my?characterId=` | keresés, részletek, saját |
| POST/DELETE | `/market/listings` · `/market/listings/:id` | hirdetés feladása / visszavonása |
| POST | `/market/listings/:id/buy` · `/market/listings/:id/offers` · `/market/offers/:id` | vásárlás (atomi), ajánlat, döntés |
| GET | `/map/types` · `/map/locations?characterId=` | térképi helyszínek jogosultság szerint |

## Owner Control Center (`/api/admin`)
GET `/owner/dashboard` · GET `/settings` · GET `/settings/history` · PATCH `/settings/:key` (indoklás kötelező) · GET `/players/:userId/dossier` (naplózott) · POST `/users/:userId/whitelist-revoke` · GET `/economy/suspicious` · POST `/taxes/run` · POST/PATCH/DELETE `/map/locations[/:id]` · GET `/map/locations/:id/history`
