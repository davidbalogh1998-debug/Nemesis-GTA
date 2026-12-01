# Biztonsági jelentés – CORE 9.5 FiveM PREVIEW

## Fenyegetésmodell
A játékos kliense megbízhatatlan (módosítható, eseményt hamisíthat). Az FXServer a tulajdonos gépe (megbízható, de csak a saját kulcsával). Az API az egyetlen döntéshozó.

| Kockázat | Védelem | Ellenőrzés |
|---|---|---|
| A kliens titkot / DB-hozzáférést kap | a titok szerveroldali convar (`set`), a kliens csak eseményt küld; DB-kapcsolat csak az API-nak | kódáttekintés; az `info` válasza nem tartalmaz titkot (API-teszt) |
| Hamis pozíció | a pozíciót az FXServer olvassa (OneSync), az API sebesség-hihetőséget és helyszín-közelséget mér | API-teszt (teleport → elutasítva + jelzés), harness |
| Hamis jutalom / teljesítés | jutalmat a kliens nem küldhet; a teljesítés útvonalpont + minimális idő + Job Engine szabály; kifizetés NPC-letétből egyszer | API-teszt, harness (TOO_FAST, ismétlés → nincs második kifizetés) |
| Hamis tárgy / pénz | minden változás a meglévő főkönyvön / tárgyrendszerben; a bolt csak Étel/Ital/Egészség, a katalógusár a szerveré (a kliens által küldött ár figyelmen kívül) | API-teszt (`price:'1'` figyelmen kívül) |
| Ingyen tankolás | a szintet a kliens nem adhatja meg; fogyasztást a szerver számol; tankolni csak fizetve | API-teszt, harness |
| Ismételt / dupla esemény | `(kliens, actionId)` egyedi; nonce-os ismétlés = visszajátszás; ráta-korlát 12/3 mp | API-teszt, harness |
| Fiókátvétel párosítással | rövid élettartamú (5 perc), egyszer használatos kód, hash-ként tárolva; 5 hibás kód / 15 perc zár; 5 kód / 10 perc; azonosító csak SHA-256 hash | API-teszt, harness |
| Párhuzamos munkamenet | adatbázis-szintű egyedi index, csatlakozáskori előellenőrzés | API-teszt, harness |
| Idegen FXServer munkamenete | `SESSION_FOREIGN` + jelzés; letiltott kliens 401 | API-teszt |
| FiveM-adapter éles adatokon | csak `FIVEM_PREVIEW=on`, nem éles környezet, **megjelölt** külön adatbázis; a FiveM-kliens az általános bridge-et nem használhatja | API-teszt |
| Rendőri visszaélés | rendőri jogosultság a meglévő modulban; mindkét pozíciót a szerver olvassa; bírság a jogszabályi sávban | API-teszt, harness |
| Nyilvános szerver | alapból `127.0.0.1`, `sv_master1 ""` | konfiguráció |

## Ismert biztonsági korlátok
- A kliens saját gépén (GTA-ban) bármit megjeleníthet és a karakterét mozgathatja (pl. „elfogott” állapotból kiléphet) – a NEMESIS jogi/gazdasági állapotát ez nem változtatja meg.
- A szerveroldali pozíció a OneSync-re támaszkodik; ha a FiveM-szerver maga kompromittált, hamis pozíciót küldhet (a bridge-titok birtokában). Ezért csak saját, privát szerverre és külön adatbázisra engedélyezett.
- Külső biztonsági audit / behatolásteszt nem készült (A7 változatlan).
- A pure-Lua SHA-256 nem konstans idejű – a szerveroldalon fut, a titok nem kerül összehasonlításra a kliensnél; kockázat alacsony.
