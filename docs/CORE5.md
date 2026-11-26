# NEMESIS CORE ENGINE 5.0-dev – NEMESIS Connect (önálló közösségi platform)

> **Fejlesztői kiadás, NEM élesíthető.** Ág: `core-5.0-dev`. A 3.1 (`master` / `v3.1.0`) és a 4.0 (`core-4.0-dev`) változatlan.
> Élesítés előtt kötelező: helyi Docker-teszt, valódi LiveKit SFU-val végzett hang/videó/képernyőmegosztás teszt, valamint az
> [`ISMERT_HIBAK_5.0.md`](ISMERT_HIBAK_5.0.md) élesítést blokkoló pontjainak lezárása.

A NEMESIS Connect a platform saját közösségi rétege: szöveges csatornák, privát és csoportos beszélgetések, hangszobák és hívások,
közösségi profil, barátok, hírfolyam, csoportok, események, frakciókommunikáció, support-központ, whitelist-interjúközpont,
moderáció és tulajdonosi irányítás. **Egyik funkcióhoz sem kell Discord.** A Discord-név a whitelist-jelentkezésben továbbra is
csak opcionális, tájékoztató mező.

Alapelvek:

- **Nincs új, párhuzamos felhasználói rendszer.** Minden a meglévő `users` / `sessions` / szerepkör-jogosultság (`roles.ts`),
  karakter (`characters`), intézményi tagság (`institution_members`) és cégtagság rendszerre épül.
- **Szerveroldali jogosultság mindenhol.** Az elérés minden REST-kérésnél és minden WebSocket-kézbesítésnél újra ellenőrződik.
- **A meglévő dizájn változatlan.** Az új oldalak ugyanazt a sötét grafit + prémium arany arculatot, tipográfiát és komponenseket
  használják; a térkép földrajza és magyar elnevezései érintetlenek.

## 1. CORE 4.1 javítások (a 5.0 előfeltételei)

| Terület | Megoldás | Bizonyíték |
|---|---|---|
| Állami modulok terhelése | `src/loadtest/gov.ts` – 200 állampolgár + állami szereplők, valós és csúcs fázis | [`meresek/allam_terheles_4.1.txt`](meresek/allam_terheles_4.1.txt) |
| Lejárt bírságok | `FinesService`: előnézet, futtatás indoklással, `fine_overdue_runs` napló; két kapcsoló (`fines_overdue_enabled`, `fines_auto_collect_enabled`) **alapból 0**; türelmi idő és egyszeri pótlék beállítható; behajtás idempotens (`fine-pay:<id>`) | `core41.e2e` 6–10. teszt |
| Okmányaláírás | kulcsgyűrű: minden aláírás `sig_kid` + `sig_version`; v2 MAC = HMAC(kulcs, `v2|kid|kanonikus adat`); a 4.0-s okmányok `legacy-v1` kulccsal ellenőrizhetők; hiányzó kulcs → `KEY_UNAVAILABLE`, nem „hamis” | `core41.e2e` 1–5. teszt, migrációs teszt (0009 → 4.0-s okmány → 0010+) |
| Titkok | kulcs csak környezeti változóból; API, audit és adatbázis nem tartalmazza (teszttel ellenőrizve); `GET owner/state/signing-keys` csak kid-et és állapotot ad | `core41.e2e` 5. teszt |

Owner-végpontok: `GET owner/state/fines/overdue/preview`, `POST owner/state/fines/overdue/run {reason}`,
`GET owner/state/fines/overdue/runs`, `GET owner/state/signing-keys`. (Ezekhez jelenleg nincs külön felület – lásd ismert hibák.)

## 2. Architektúra

```
böngésző (index.html, PWA) ──HTTPS──► Caddy ──/api/*──► NestJS workerek (cluster) ──► PostgreSQL 16
        │                                │                      │   ▲
        │ wss /api/ws (Connect)          │                      ▼   │ pub/sub „cx:*”
        │                                │                    Redis 7 (jelenlét, ACL-érvénytelenítés, várószoba, számlálók)
        │ wss /rtc (LiveKit jelzés)      └──/rtc*──► LiveKit SFU (opcionális, önállóan üzemeltetett)
        └──────────── UDP 50000–50200 / TURN 3478 ──────────────►┘   (média közvetlenül az SFU-hoz)
```

- **WebSocket-átjáró** (`src/connect/ws.gateway.ts`): a `ws` könyvtár a Nest HTTP-szerverre kapcsolódik (`/api/ws`).
  Minden worker saját kapcsolatokat kezel; az eseményeket Redis pub/sub (`cx:` előtag) osztja szét a workerek között.
- **Hang/videó**: önállóan üzemeltetett **LiveKit** (WebRTC SFU). Az API csak rövid élettartamú (10 perc), jogosultság alapján
  korlátozott belépési tokent ad (`livekit-server-sdk`). **Saját médiaprotokoll nincs.** A böngészőben a hivatalos
  `livekit-client` (v2.25.0, Apache-2.0, `apps/web/vendor/`) fut.
- **Fájlok**: lemezen (`UPLOAD_DIR`, Dockerben az `uploads` kötet), véletlen kulccsal. A webszerver nem szolgálja ki őket
  közvetlenül, csak az API, jogosultság-ellenőrzés után.

### Modulok (`apps/api/src/connect/`)

| Fájl | Feladat |
|---|---|
| `core.ts` | `ConnectCore`: csatorna-hozzáférés (10 s-os gyorsítótár, `cx:acl` érvénytelenítés), szankciók, szövegellenőrzés, OOC profilnézet, értesítés, moderációs napló |
| `chat.service.ts` | csatornák, DM / csoport, üzenetek, válasz, szerkesztés, törlés, reakció, rögzítés, olvasottság, keresés, gépelésjelző, spamvédelem, megőrzés, frakcióterek automatikus létrehozása |
| `ws.gateway.ts` | hitelesítés, feliratkozás, resume, küldés ack/nack-kal, kézbesítés előtti jogosultság-ellenőrzés, szívverés, munkamenet-visszavonás |
| `files.service.ts` | feltöltés tartalom alapú típusfelismeréssel, kvóta, letöltés jogosultsággal |
| `social.service.ts` | profil, barátok, tiltás, jelenlét, hírfolyam, bejegyzés, hozzászólás, csoportok, események, értesítések |
| `voice.service.ts` | hangszobák, LiveKit token, hívások, interjúszoba |
| `support.service.ts` | ticketek, ügyintézői sor, belső jegyzet, érzékeny ticketek, statisztika |
| `interview.service.ts` | interjúidőpontok, foglalás, váróterem, privát interjúszoba, értékelés (a meglévő `WhitelistService`-re építve) |
| `moderation.service.ts` | jelentések, szankciók, moderációs napló, privát beszélgetés vizsgálata (négy szem elve) |
| `owner.service.ts` | kategória, csatorna, hangszoba, rang, jelvény kezelése; statisztika és szolgáltatás-állapot |
| `game-voice.interface.ts` | platformfüggetlen interfész a későbbi játékbeli közelségi hanghoz és rádióhoz (csak szerződés, implementáció nincs) |

### Adatmodell (`migrations/0011_connect.sql`)

Közösségi réteg: `community_ranks`, `user_profiles`, `badges`, `user_badges`, `files`, `friendships`, `user_blocks`.
Chat: `chat_categories`, `chat_channels`, `channel_members`, `messages` (bigserial azonosító, `client_msg_id` szerzőnként egyedi,
`tsvector` keresés), `message_reactions`, `read_states`, `notifications`.
Közösség: `community_groups`, `group_members`, `posts`, `post_comments`, `post_reactions`, `community_events`, `event_rsvps`.
Hang: `voice_rooms`, `voice_room_members`, `voice_sessions`, `voice_calls`, `voice_call_participants`.
Support: `tickets`, `ticket_messages`, `ticket_events`. Interjú: `interview_slots` + új oszlopok az `interviews` táblán.
Moderáció: `moderation_actions`, `reports`, `dm_investigations` (jóváhagyó ≠ kérelmező, adatbázis-szinten is),
`moderation_log` (csak hozzáfűzhető – trigger tiltja a módosítást és a törlést).

## 3. Chat

- **Csatornatípusok:** `TEXT`, `ANNOUNCEMENT` (írás csak `write_perm` joggal), nyilvános/privát, OOC vagy IC hatókör.
  Kategóriák pozícióval. Alapcsatornák: szerverhírek, általános, segítségkérés, szabályzat, hibajelentés, városi-hírek (IC).
- **Privát és csoportos beszélgetés** (`owner_type = DIRECT`): OOC (felhasználók között) vagy IC (karakterek között).
  Az adatvédelmi beállítás (mindenki / csak barátok / senki) és a tiltás szerveroldalon érvényesül.
- **Üzenet:** válasz, szerkesztés (csak saját), törlés (saját; moderátor csak indoklással, naplózva), reakció, említés
  (`@felhasználónév` → értesítés), rögzítés (csatornakezelő), olvasatlan és említésszámláló, keresés (csak elérhető csatornákban),
  gépelésjelző, csatolmányok (kép, videó, fájl).
- **Valós idő:** WebSocket. Küldés WS-en `ack`-kal; ugyanaz a `clientMsgId` ismételt küldése nem hoz létre új üzenetet
  (`replayed: true`). Újracsatlakozáskor a kliens `resume` üzenetben megadja csatornánként az utolsó ismert azonosítót, és a
  kimaradt üzeneteket sorrendben megkapja; a kliens azonosító alapján szűri az átfedést.
- **Spamvédelem:** üzenetkorlát időablakonként (`chat_msgs_per_window`), lassított mód csatornánként, ismételt tartalom
  (>3 azonos 30 s alatt), linkkorlát (`chat_max_links`), hosszkorlát (`chat_max_length`), WS-kapcsolatonként 30 üzenet / 10 s.
- **Megőrzés:** `chat_retention_days` (0 = nincs automatikus törlés), `dm_retention_days` (alap 365), csatornánkénti felülírás;
  napi ütemezett esemény (`CONNECT_RETENTION`).

### WebSocket-protokoll (`/api/ws`)

| Kliens → szerver | Szerver → kliens |
|---|---|
| `{t:'auth', token}` – 5 s-on belül kötelező | `{t:'ready', userId}` / `{t:'auth.fail'}` + bontás (4401) |
| `{t:'sub', channels:[…]}` | `{t:'subscribed', channels, denied}` |
| `{t:'resume', since:{csatorna: utolsóId}}` | `{t:'resume', channelId, messages, more}` |
| `{t:'send', channel, clientMsgId, content, replyTo?, attachments?}` | `{t:'ack', clientMsgId, replayed, message}` / `{t:'nack', code}` |
| `{t:'typing', channel}`, `{t:'ping'}` | `{t:'event', type:…}` – `message.new`, `message.edit`, `message.delete`, `message.pin`, `reaction`, `typing`, `presence`, `notification`, `dm`, `channel.new`, `call.invite`, `call.ended`, `ticket.new`, `report.new` |
| | `{t:'access.revoked', channelId}`, `{t:'session.revoked'}` + bontás |

Védelem: Origin-ellenőrzés, 64 KB üzenetméret, kapcsolatonkénti üzenetkorlát (4429), felhasználónként legfeljebb 10 kapcsolat
workerenként, szívverés 25 s-onként, a munkamenet visszavonása / kitiltás azonnal bontja a kapcsolatot.

## 4. Hang és videó

- Nyilvános és privát hangszobák, csoportos és személyes hívás (`voice_calls`), interjúszoba.
- Kliens: mikrofon némítása, hangszóró némítása, résztvevőnkénti hangerő, push-to-talk (Szóköz vagy gomb), hangaktivitás-jelzés
  (LiveKit aktív beszélő), mikrofon/hangszóró/kamera kiválasztása, kamera, képernyőmegosztás, automatikus újracsatlakozás,
  lebegő hangpanel, bejövő hívás ablak.
- Jogosultság: a token `canPublishSources` mezője a szoba beállításaiból és a felhasználó jogaiból számolódik (pl. ha a szobában
  nincs képernyőmegosztás, a token nem is engedi). `roomRecord: false` – **felvételi jog soha nincs**, és egress (felvevő
  szolgáltatás) nincs telepítve.
- IC hangszobában a LiveKit-identitás `c:<NB-azonosító>` és a megjelenített név a karakter neve – a fiók nem derül ki.
- Ha `LIVEKIT_URL` / `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` nincs beállítva, a végpontok `503 VOICE_UNAVAILABLE`-t adnak,
  a felület letiltja a csatlakozást és jelzi, hogy a hangszolgáltatás nincs beállítva. Minden más működik.

> **A tényleges hang-, videó- és képernyőmegosztás-átvitel ebben a fejlesztői környezetben NEM volt tesztelhető**
> (a LiveKit-szerver nem telepíthető: Docker és a bináris letöltése nem elérhető). Ellenőrzött: tokenkiadás, jogosultságok,
> felvételi jog hiánya, a kliens hibakezelése. Részletek: [`TESZTJELENTES_5.0.md`](TESZTJELENTES_5.0.md).

## 5. Közösség

A meglévő felhasználói fiók a kiindulópont; a `user_profiles` csak kiegészíti (megjelenített név, avatar, borítókép, bemutatkozás,
állapotüzenet, jelenlét: online / elfoglalt / láthatatlan, adatvédelmi és értesítési beállítások). Barátok, barátkérelmek,
tiltás; jelvények és közösségi rangok (tulajdonos kezeli); bejegyzések (nyilvános / csak barátoknak), hozzászólások, reakciók,
hírfolyam; csoportok (nyilvános / jóváhagyásos, saját csatornával); események jelentkezéssel és létszámkorláttal.
A profil soha nem mutat e-mailt, IP-címet vagy szerepkört.

## 6. IC és OOC elkülönítés

- Minden csatorna és hangszoba `OOC` vagy `IC` hatókörű.
- IC csatornában a szerző a **karakter** (név, NB-azonosító); a válaszban nincs felhasználói azonosító, és a valós idejű
  esemény sem tartalmazza a szerző fiókját. IC privát beszélgetés karakterek között jön létre.
- Az IC csatornák eléréséhez élő karakter kell. A játékbeli közelségi hang és rádió csak interfészként létezik
  (`game-voice.interface.ts`, foglalt eseménynevek) – nincs kitalált játékbeli API.

## 7. Frakciókommunikáció

Intézményenként (rendőrség, mentők, tűzoltóság, bíróság, kormányzat stb.) és vállalkozásonként automatikusan létrejön egy
kategória: közlemények, belső csatorna, eligazítás (rangküszöbbel), és egy hangszoba. Az elérés az intézményi / cégtagságból
számolódik (`min_rank_level` is). A tagság megszűnésekor (`removeMember`, rangváltás, owner-módosítás) az API `cx:acl`
eseményt küld: a WebSocket-kapcsolat azonnal `access.revoked`-ot kap, és a REST-hívások is elutasítódnak. Később bűnszervezetek
ugyanígy köthetők be (új `owner_type`).

## 8. Support-központ

Kategóriák: hiba, panasz, játékosjelentés, kitiltás-fellebbezés, technikai, whitelist, adminisztrátori segítség. Privát ticket-beszélgetés,
csatolmány, prioritás, felelős, állapot (OPEN / IN_PROGRESS / WAITING_USER / RESOLVED / CLOSED), teljes előzmény (`ticket_events`),
belső jegyzet (a bejelentő nem látja), statisztika. **Érzékeny** (panasz, játékosjelentés, kitiltás-fellebbezés) ticketet csak
`support.sensitive` jogú vagy kiosztott ügyintéző lát; minden ügyintézői megtekintés naplózódik. Korlát: 10 ticket / óra, 5 nyitott.

## 9. Whitelist-interjúközpont

A meglévő whitelist-folyamatra épül (jelentkezés → vizsga → elbírálás → interjú → döntés):
időpontok létrehozása (stáb) → foglalás (jelentkező) → váróterem (15 perccel az időpont előtt nyílik, a stáb értesítést kap) →
privát interjú-hangszoba (csak a jelentkező és a kiosztott interjúztató) → jelentkezői adatlap (válaszok, vizsgaeredmény) →
értékelés pontszámokkal → elfogadás / elutasítás a meglévő `WhitelistService.completeInterview` útján (elfogadáskor a szerepkör
PLAYER lesz) → újrapróbálkozás a meglévő türelmi idővel → automatikus értesítés minden lépésnél.
**A hanghívásokat a rendszer nem rögzíti.**

## 10. Moderáció és biztonság

Jelentés (üzenet, felhasználó, bejegyzés – pillanatképpel), szankciók: figyelmeztetés, némítás, ideiglenes korlátozás (csak privát),
közösségi kitiltás; hierarchia (alacsonyabb szerepkör nem szankcionálhat magasabbat), visszavonás, lejárat.
**Privát üzenetekhez nincs adminisztrátori hozzáférés** – még a tulajdonos sem olvashatja őket közvetlenül. Vizsgálat:
moderátor indokolt kérelme (min. 20 karakter, opcionálisan jelentéshez kötve) → **másik** `connect.investigate` jogú vezető
jóváhagyása (négy szem elve, adatbázis-szintű CHECK is) → 24 órás, csak olvasható hozzáférés a kérelmezőnek → minden lépés a
csak hozzáfűzhető moderációs naplóba kerül. Részletek: [`BIZTONSAGI_JELENTES_5.0.md`](BIZTONSAGI_JELENTES_5.0.md).

## 11. Tulajdonosi központ (Admin → „Connect” és „Moderáció” fül)

Kategóriák, csatornák, hangszobák, jogosultságok (olvasási/írási jog, szerepkör-küszöb, rangküszöb, lassított mód, megőrzés),
közösségi rangok és kiosztásuk, jelvények; moderációs események és napló; ticketstatisztika; aktív felhasználók, WebSocket-kapcsolatok
workerenként, napi üzenetszám, tárhely, sávszélesség-számlálók (feltöltés/letöltés), hangterhelés (aktív szobák, résztvevők),
szolgáltatás-állapot (adatbázis, Redis, feltöltési könyvtár, LiveKit). Minden érzékeny módosítás indoklással, auditálva.

## 12. Webes felület és PWA

Új menüpontok: **NEMESIS Connect**, **Hangszobák**, **Közösség**, **Támogatás**, **Interjúközpont** (stáb), valamint az admin fülek.
Asztalon háromhasábos elrendezés, mobilon lista ↔ beszélgetés nézet vissza gombbal; érintőképernyőn az üzenet-eszköztár koppintásra
jelenik meg. Telepíthető PWA (`manifest.webmanifest`, `sw.js` – csak a felületet gyorsítótárazza, az `/api`-t soha).
Értesítések: alkalmazáson belüli (csengő, felugró üzenet) és böngészős Notification API (engedély a Közösség → Profil fülön).
Szerveroldali web push (VAPID) nincs – lásd ismert hibák.

## 13. Teljesítmény (összefoglaló)

Részletes eredmények: [`TESZTJELENTES_5.0.md`](TESZTJELENTES_5.0.md) és [`meresek/`](meresek/). Valós terhelésnél
(300 felhasználó, 1000 WS-kapcsolat, ~38 üzenet/s, 2 CPU-mag) **nincs üzenetvesztés és duplikáció**, az újracsatlakozó kapcsolatok
mindent pótolnak, a gazdasági kérések p95-ös késleltetése 17 → 37 ms. Négyszeres csúcsforgalomnál (132 üzenet/s, 31 000
kézbesítés/s) sincs vesztés, de a gazdasági p95 383 ms-re nő – ez a közös CPU-n futó terhelésgenerátorral együtt mért érték;
éles méretezési javaslat: [`INFRASTRUKTURA_5.0.md`](INFRASTRUKTURA_5.0.md). Hang- és videóterhelés: **nem mérve** (nincs SFU).
