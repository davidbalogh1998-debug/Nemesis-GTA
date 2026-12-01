# FiveM-tesztszerver – követelmények (CORE 9.5 PREVIEW)

## Szoftver
| Elem | Követelmény |
|---|---|
| Operációs rendszer | Windows 10/11 x64 vagy Linux x64 (FXServer) |
| FXServer | aktuális ajánlott build (runtime.fivem.net) – **OneSync kötelező** (`set onesync on`) |
| cfx-server-data | spawnmanager, mapmanager, sessionmanager, hardcap, chat |
| FiveM-licenckulcs | a tulajdonos igényli (keymaster.fivem.net); a csomag nem tartalmaz és nem generál kulcsot |
| NEMESIS API | Node.js 20+ (fejlesztve: 22), a 9.5 build (`apps/api/dist`) |
| Adatbázis | PostgreSQL 16, **külön** megjelölt `nemesis_fivem` adatbázis (`init-dev-db.sh`) |
| Redis | 7.x, ajánlott külön adatbázis-index |
| Játékosoldal | eredeti GTA V + FiveM kliens |

## Hardver (2–8 tesztelő)
| | Minimum | Ajánlott |
|---|---|---|
| CPU | 4 mag | 6+ mag |
| RAM | 8 GB (FXServer ~1–2 GB, PostgreSQL + API ~1–2 GB) | 16 GB (ha ugyanazon a gépen fut a GTA V is: 32 GB) |
| Tárhely | 20 GB SSD | 50 GB SSD |
| Hálózat | helyi gép / LAN; nyilvános elérés NEM szükséges és alapból tiltott | – |

## Hálózat és biztonság
- Alapértelmezés: `endpoint_add_tcp/udp "127.0.0.1:30120"`, `sv_master1 ""` (nem jelenik meg a szerverlistán). Routeren ne nyiss portot.
- Az API-t a FiveM-szerver érje el (alap: ugyanazon a gépen `127.0.0.1:3000`). A kliensek az API-t nem érik el közvetlenül.
- `license.cfg` és `nemesis.cfg` titkot tartalmaz: ne oszd meg, ne töltsd fel (a `.gitignore` kizárja).
- A gépek órája legyen szinkronban (HMAC-időbélyeg ±300 mp).

## Ebben a környezetben NEM ellenőrzött
Az FXServer és a GTA V kliens itt nem futtatható (a letöltés 403), így a fenti követelmények a FiveM dokumentációján és a csomag felépítésén alapulnak; a valódi erőforrásigényt az első helyi teszt adja meg.
