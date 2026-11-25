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
