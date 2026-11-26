# Ismert hibák és korlátok – CORE ENGINE 5.0-dev

## A. Élesítést blokkoló pontok

| # | Pont | Állapot / teendő |
|---|---|---|
| A1 | **Helyi Docker-teszt** (3.1-től öröklött kötelező feltétel) | Ebben a környezetben nem futtatható. A 3.1-re, 4.0-ra és 5.0-ra is el kell végezni ([`DOCKER_HELYI_TESZT.md`](DOCKER_HELYI_TESZT.md)), a `voice` profillal együtt. |
| A2 | **Hang, videó, képernyőmegosztás – ellenőrizetlen** | A LiveKit SFU itt nem indítható (Docker és a bináris letöltése nem elérhető). Valódi SFU-val kell tesztelni: két felhasználó hangszobában beszél, kamera, képernyőmegosztás, TURN mögötti (mobilnet) kapcsolat, újracsatlakozás, 50 résztvevős szoba. |
| A3 | **Gazdasági késleltetés csúcs chatterhelésnél** | 4× csúcsnál (132 üzenet/s) a gazdasági p95 17 → 383 ms (2 magon, a terhelésgenerátorral közös gépen). Javasolt: a Connect WS-forgalom külön workerekre / külön gépre (lásd INFRASTRUKTURA 5. pont), majd újramérés. Valós terhelésnél (38 üzenet/s) a hatás kicsi (p95 37 ms). |
| A4 | **Nincs kártevőellenőrzés a feltöltésekre** | Tartalom alapú típusszűrés van, vírusellenőrzés nincs. ClamAV (vagy hasonló) integráció javasolt. |
| A5 | **Külső biztonsági áttekintés / behatolásteszt** | Nem készült. |

## B. Funkcionális hiányok (nem blokkolók, de a specifikációból hiányoznak vagy részlegesek)

1. **Web push (háttérértesítés)** nincs: az értesítés alkalmazáson belüli (WS + csengő) és böngészős Notification API, ami csak nyitott
   lap / telepített PWA futása mellett jelenik meg. Szerveroldali VAPID push nincs megvalósítva.
2. **4.1 owner-felület**: a lejárt bírságok előnézete / futtatása / naplója és az aláírókulcs-állapot csak API-n érhető el
   (`owner/state/fines/overdue/*`, `owner/state/signing-keys`), az Owner „Állam” fülön még nincs hozzá gomb.
3. **Hangaktivitás-érzékelés (VAD)**: a LiveKit aktív beszélő jelzését és a böngésző zajszűrését / visszhangszűrését használjuk; külön
   VAD-küszöb nem állítható. A push-to-talk működik.
4. **Videók**: a feltöltött videót a böngésző natív lejátszója játssza le; átkódolás és előnézeti kép nincs (csak MP4/WebM fogadható).
5. **Bűnszervezetek** frakciókommunikációja: az adatmodell és a hozzáférési logika felkészített (új `owner_type`), de bűnszervezet-entitás
   még nincs a rendszerben.
6. **Üzenetkeresés**: PostgreSQL teljes szöveges keresés `simple` konfigurációval (magyar szótövezés nincs; a toldalékos alakokat nem
   találja meg mindig).
7. **Automatikus linkesítés** nincs (biztonsági okból egyelőre szándékosan); a linkek szövegként jelennek meg.
8. A tulajdonosi statisztika WebSocket-kapcsolatszáma a workerek 25 másodpercenkénti jelentéséből jön, ezért legfeljebb ennyit késik.
9. Böngészős tesztelés csak Chrome-mal történt (Safari / Firefox / valódi mobilkészülék: nem tesztelve).

## C. Fejlesztés közben talált és javított hibák

| Hiba | Javítás |
|---|---|
| párhuzamosan újraküldött azonos `clientMsgId`-t a spamszűrő ismételt tartalomnak vette | Redis-alapú foglalás a spamellenőrzés előtt; a párhuzamos kérések a létező üzenetre várnak |
| ZIP-fejléc „szövegként” átment a típusszűrőn | a szöveges fájl vezérlőkaraktert nem tartalmazhat |
| a Caddy `Permissions-Policy` tiltotta a mikrofont és a kamerát | `camera=(self), microphone=(self), display-capture=(self)` |
| a nyitott Barátok fül nem frissült élő barátkérelemre | értesítéstípus szerinti lista-érvénytelenítés (barát, ticket, interjú, csoport/esemény) |
| mobilon minden üzenetnél állandóan látszott az eszköztár | érintőképernyőn csak a megérintett üzenetnél |
| 4.1 terheléses teszt a várt `ALREADY_PENDING` / `ALREADY_DECIDED` válaszokat hibának számolta | a várt üzleti válaszok közé kerültek |

## D. Környezeti korlátok (ebben a fejlesztői környezetben)

- Docker nem érhető el → Docker Compose és LiveKit nem indítható.
- A GitHub release-letöltés és a Go modulproxy tiltott → a LiveKit forrásból sem fordítható.
- 2 CPU-mag: a terheléses mérések abszolút értékei ehhez a géphez tartoznak; a terhelésgenerátor ugyanazon a gépen fut.
