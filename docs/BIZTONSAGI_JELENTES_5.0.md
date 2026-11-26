# Biztonsági jelentés – CORE ENGINE 5.0-dev (NEMESIS Connect)

Hatókör: a 4.1 javítások és a NEMESIS Connect (chat, WebSocket, fájlok, közösség, hang-tokenek, support, interjú, moderáció,
owner-központ, webes kliens). Módszer: kódáttekintés, automatikus tesztek (`connect.e2e`, `core41.e2e`, `security.e2e`), böngészős
elfogadási teszt, terheléses teszt. **Külső behatolásteszt nem készült** – élesítés előtt javasolt.

## 1. Hitelesítés és munkamenet

| Kontroll | Megvalósítás | Ellenőrzés |
|---|---|---|
| egységes fiókrendszer | a Connect a meglévő `users` / `sessions` / JWT rendszert használja; nincs külön Connect-fiók | kódáttekintés |
| WS-hitelesítés | az első üzenet `{t:'auth', token}` 5 s-on belül; a token a munkamenet-táblában is ellenőrizve (visszavont / lejárt / kitiltott → elutasítás); a token nem kerül URL-be (nem naplózódik a proxy hozzáférési naplójában) | 25. teszt |
| Origin-ellenőrzés | böngészőből csak a `WEB_ORIGIN` csatlakozhat (CSWSH ellen; fejlesztésben localhost is). Origin-fejléc nélküli (nem böngészős, pl. natív) kliens a tokennel hitelesít | 25. teszt |
| munkamenet-visszavonás | kijelentkezés, „minden eszköz kijelentkeztetése”, kitiltás → `cx:sess` esemény → a WS azonnal bezárul (4401) | 27. teszt |
| szívverés | 25 s-onként; a munkamenet érvényességét is újraellenőrzi | kódáttekintés |
| jogosultságok | új jogok: `connect.use`, `connect.moderate`, `connect.manage`, `connect.investigate` (csak OWNER), `support.handle`, `support.sensitive` – a meglévő `roles.ts` rendszerben | unit + e2e |

## 2. Hozzáférés-vezérlés

- Minden csatornaelérés szerveroldalon számolódik (`ConnectCore.access`): tagság, intézmény/cég/csoport-tagság, rangküszöb,
  szerepkör-küszöb, külön olvasási és írási jog, IC csatornához élő karakter. A WS **minden egyes kézbesítés előtt** újra ellenőriz
  (10 s-os gyorsítótár, amelyet a tagságváltozás azonnal érvénytelenít).
- Frakció: a tagság megszűnése után a következő REST-kérés elutasítódik, a nyitott WS-kapcsolat `access.revoked`-ot kap (11. teszt).
- Keresés csak az elérhető csatornákban; a rögzített üzenetek, előzmények, olvasottság ugyanazzal az ellenőrzéssel.
- Fájlletöltés csak a feltöltőnek, a csatolmányt tartalmazó csatorna / ticket olvasójának, illetve nyilvános profilképnél (2. teszt).
- Ticket: a bejelentő csak a sajátját látja; a belső jegyzet rejtett; érzékeny ticket csak `support.sensitive` jognak vagy a kiosztott
  ügyintézőnek; minden ügyintézői megtekintés naplózódik (18–19. teszt).

## 3. Privát üzenetek védelme

**Nincs korlátlan adminisztrátori hozzáférés.** Az üzenet-végpontok a privát beszélgetést csak a résztvevőknek adják ki – az
OWNER/ADMIN szerepkör nem kerüli meg (10. teszt: admin és owner is `403`-at kap).
Kivizsgálás kizárólag szabályozott folyamatban:

1. moderátor kérelmez: konkrét beszélgetés, legalább 20 karakteres indoklás, opcionálisan jelentéshez kötve;
2. **egy másik** `connect.investigate` jogú vezető hagyja jóvá vagy utasítja el, indoklással – a saját kérelem jóváhagyása tiltott
   az alkalmazásban **és** adatbázis-szinten is (`CHECK (approver_id <> requester_id)`);
3. jóváhagyás után 24 órás, csak olvasható hozzáférés a kérelmezőnek;
4. kérelem, döntés és minden olvasás bekerül a **csak hozzáfűzhető** moderációs naplóba (trigger tiltja a módosítást és a törlést).

## 4. Bemenetek, XSS és tartalom

- Szöveg: vezérlőkarakterek és bidi-felülírások (Trojan Source jellegű megtévesztés) elutasítva, hosszkorlát, üres üzenet tiltva.
- A szerver a szöveget nyersen tárolja; a kliens **minden** felhasználói szöveget `esc()`-pel jelenít meg (a `cxMsgHtml` első lépése).
  Automatikus teszt ellenőrzi, hogy HTML szövegként jön vissza, és hogy a kliens kódjában az escape megtörténik (8. teszt).
- Nincs automatikus linkesítés és HTML/Markdown-megjelenítés: a linkek egyszerű szövegként látszanak (így `javascript:` séma sem
  válhat kattintható linkké). Csatolmánynevek és attribútumok is escape-elve.

## 5. Fájlok

| Kontroll | Megvalósítás |
|---|---|
| típus | **tartalom alapján** (magic byte), nem kiterjesztés vagy MIME-fejléc alapján; engedélyezett: PNG, JPEG, GIF, WebP, MP4, WebM, PDF, egyszerű szöveg |
| tiltott | HTML (álcázva is), SVG, futtatható, archív, minden ismeretlen formátum; szöveg vezérlőkarakterrel vagy HTML/SVG tartalommal |
| méret | kép/fájl 10 MB, videó 50 MB, felhasználónkénti kvóta 500 MB, 60 feltöltés/óra (owner-beállítás) |
| tárolás | véletlen tárolási kulcs, a feltöltés neve csak metaadat; a könyvtár a webgyökéren kívül van (`UPLOAD_DIR`, Docker-kötet) |
| kiszolgálás | csak az API-n át, jogosultsággal; `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Cross-Origin-Resource-Policy: same-origin`, nem képi/videó fájl `attachment`-ként |
| vírusellenőrzés | **nincs** (lásd ismert hibák) |

## 6. Visszaélés elleni védelem

- Üzenetkorlát időablakonként, lassított mód, ismételt tartalom és linkszám korlátja (9. teszt).
- WS: 64 KB üzenetméret, 30 üzenet / 10 s kapcsolatonként (túllépéskor 4429), legfeljebb 10 kapcsolat felhasználónként workerenként.
- Ticket: 10 / óra, legfeljebb 5 nyitott. Feltöltés: 60 / óra. Barátkérelem: 30 / óra, jelentés: 20 / óra, bejegyzés: 20 / óra, hívás: 20 / 10 perc.
- Szankciók: figyelmeztetés, némítás, korlátozás (csak privát), közösségi kitiltás – hierarchiával (alacsonyabb szerepkör nem
  szankcionálhat magasabbat), lejárattal, visszavonással; mind naplózva (22–23. teszt).
- Tiltás: a tiltott fél nem írhat, nem jelölhet, nem látja a profilt (14. teszt).

## 7. Adatvédelem, IC/OOC

- OOC profil soha nem ad ki e-mailt, IP-címet, szerepkört, belső azonosítón kívüli fiókadatot.
- IC csatornában és IC hangszobában a karakter jelenik meg; a válasz és a valós idejű esemény nem tartalmazza a szerző felhasználói
  azonosítóját (12. teszt).
- Adatvédelmi beállítások: ki írhat privát üzenetet, online állapot elrejtése, láthatatlan mód; értesítési beállítások.
- Megőrzés: DM alapból 365 nap, csatornák beállítás szerint; napi törlő feladat.
- **Hanghívásokat a rendszer nem rögzít**: a LiveKit-tokenben nincs felvételi jog (`roomRecord: false`), egress nincs telepítve.

## 8. Titkok

- Az okmány-aláíró kulcsok (`DOCUMENT_SIGNING_KEYS`, `DOCUMENT_SIGNING_SECRET`), a LiveKit-titok és a JWT-titok kizárólag környezeti
  változóból jönnek; a forráskódban és a repóban nincs éles titok (a `.env.prod` gitignore-ban; a példafájl `CSERELD_LE` értékeit az
  éles indítás elutasítja).
- API-válasz, audit, adatbázis és napló nem tartalmaz titkot (4.1: automatikus teszt). A `signing-keys` végpont csak kulcsazonosítót és
  állapotot ad vissza.
- Éles indítási ellenőrzés: hiányos vagy példa értékű LiveKit-beállítás, nem `wss://` cím, rövid titok → a szerver nem indul.

## 9. Webes kliens és infrastruktúra

- Caddy: `Permissions-Policy` – kamera, mikrofon, képernyőmegosztás csak saját originre; földrajzi hely tiltva.
- Service worker csak a statikus felületet gyorsítótárazza; az `/api` választ soha (személyes adat nem kerül a gyorsítótárba).
- Böngészős Notification csak felhasználói engedéllyel, a tartalom a már látható értesítés szövege.

## 10. Nyitott biztonsági pontok

1. Nincs vírus-/kártevőellenőrzés a feltöltésekre (ClamAV vagy hasonló javasolt élesítés előtt).
2. Nincs külső behatolásteszt.
3. A LiveKit és a TURN biztonsági beállításai (TLS-es TURN, hálózati elkülönítés) csak konfigurációs szinten készültek el, élesben nem tesztelve.
4. A böngészős token memóriában van, WS-auth üzenetben megy – a CSP szigorítása (inline szkriptek kiváltása) a meglévő egyfájlos webes
   felület miatt továbbra sem megoldott (3.x óta ismert).
5. A Connect-végpontok az általános API rate limitet használják; Connect-specifikus, IP-alapú WS-kapcsolatkorlát nincs (felhasználónkénti van).
