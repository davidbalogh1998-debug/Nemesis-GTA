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

## CORE 3.0 – élő gazdaság

Minden módosító kérés `characterId`-t és – ahol pénz mozog – `idempotencyKey`-t vár. Árat a kliens nem küldhet (csak „várt árat”).

| Végpont | Leírás |
|---|---|
| `GET /api/businesses/meta` · `GET /api/businesses/for-sale` · `GET /api/businesses/free-locations` | cégformák, engedélyek, bolttípusok; eladó cégek; szabad telephelyek |
| `GET/POST /api/businesses` · `GET /api/businesses/:id` | saját cégek, alapítás, cégadatlap |
| `POST /api/businesses/:id/sites` · `/licenses` · `/capital` · `/dividend` · `/share-offers` · `/managers` · `/for-sale` · `/buy` · `/dissolve` | telephely, engedély, tőke, osztalék, üzletrész, ügyvezetők, eladás, vétel, megszüntetés |
| `GET /api/businesses/:id/transactions` · `/stock-movements` | céges számla tételei, készletnapló |
| `POST /api/businesses/:id/import` · `/production` · `GET /production` | nyersanyag-beszerzés, gyártás indítása, megbízások |
| `GET /api/production/recipes` · `/sources` | receptek, állami nyersanyagforrások |
| `POST/GET /api/businesses/:id/shipments` · `GET /api/shipments/board` · `POST /api/shipments/:id/accept|pickup|deliver|receive|cancel` · `GET /api/shipments/:id/history` | fuvarozás |
| `GET /api/shops` · `GET /api/shops/:id/products` · `POST /api/shops/open/:businessId` · `POST /api/shops/:id/prices|buy` · `GET /api/shops/:id/report` · `GET /api/shops/receipts` | kiskereskedelem |
| `GET /api/jobs/types|postings|mine|applications` · `POST /api/jobs/postings` · `/postings/:id/apply|close` · `/applications/:id/decide` · `/contracts/:id/end|promote` · `POST /api/businesses/:id/payroll` · `POST /api/jobs/mock-shift` | munka (a mock műszak csak teszt-fiókkal, `BRIDGE_MOCK=on` mellett) |
| `GET /api/bank/products|mine` · `POST /api/bank/preview|loans|card` · `POST /api/bank/loans/:id/pay` · `PATCH /api/bank/card` | bank |
| `GET /api/stats/overview|history|budget|time|taxes` | statisztikák, költségvetés, játékidő, saját adók |
| `GET/POST/PATCH /api/owner/economy/*` | Owner: rendellenességek, cégek, katalógusok, bank, költségvetés, beszerzés, támogatás, bírság, vállalkozási adó, állami bér, ütemező, bridge-kliensek (minden módosítás indoklással, auditálva) |
| `GET /api/bridge/v1/info` · `POST /api/bridge/v1/events` | Game Bridge v1 (HMAC-aláírt; lásd `docs/CORE3.md`) |

## CORE 5.0 – NEMESIS Connect (`/api/connect/…`, `/api/owner/connect/…`, WebSocket: `/api/ws`)

Részletes leírás és a WebSocket-protokoll: [CORE5.md](CORE5.md). Minden végpont a meglévő Bearer-tokennel és szerepkör-jogosultsággal működik.

| Terület | Végpontok |
|---|---|
| alap | `GET bootstrap` |
| chat | `GET channels`, `POST dm`, `POST channels/:id/leave`, `GET/POST channels/:id/messages`, `GET channels/:id/pins`, `POST channels/:id/read`, `PATCH messages/:id`, `POST messages/:id/delete`, `POST messages/:id/reactions`, `POST messages/:id/pin`, `GET search`, `GET directory` |
| fájl | `POST files` (multipart), `GET files/:id` |
| profil, barátok | `GET/PATCH me`, `GET users/search`, `GET users/:id`, `GET/POST friends`, `POST friends/:id/respond`, `POST friends/remove`, `GET/POST blocks` |
| közösség | `GET feed`, `POST posts`, `POST posts/:id/delete`, `POST posts/:id/comments`, `POST posts/:id/reactions`, `GET/POST groups`, `POST groups/:id/join`, `POST groups/:id/members/:uid`, `GET/POST events`, `POST events/:id/rsvp`, `POST events/:id/cancel`, `GET notifications`, `POST notifications/read` |
| hang | `GET voice/rooms`, `POST voice/rooms/:id/token`, `POST voice/rooms/:id/leave`, `POST calls`, `POST calls/:id/answer`, `POST calls/:id/hangup` |
| support | `POST tickets`, `GET tickets/mine`, `GET tickets/queue`, `GET tickets/stats`, `GET tickets/:id`, `POST tickets/:id/reply`, `PATCH tickets/:id` |
| interjú | `GET interview/status`, `POST interview/book`, `POST interview/cancel`, `POST interview/ready`, `GET interview/board`, `POST interview/slots`, `GET interview/applications/:id`, `POST interview/slots/:id/open`, `POST interview/:id/evaluate` |
| moderáció | `POST reports`, `GET mod/reports`, `POST mod/reports/:id`, `POST mod/sanctions`, `POST mod/sanctions/:id/revoke`, `GET mod/actions`, `GET mod/log`, `POST/GET mod/investigations`, `POST mod/investigations/:id/decide`, `GET mod/investigations/:id/messages` |
| owner (`/api/owner/connect`) | `GET stats`, `POST categories`, `POST channels`, `POST voice-rooms`, `POST ranks`, `POST ranks/assign`, `POST badges` |
| 4.1 (`/api/owner/state`) | `GET fines/overdue/preview`, `POST fines/overdue/run`, `GET fines/overdue/runs`, `GET signing-keys` |
