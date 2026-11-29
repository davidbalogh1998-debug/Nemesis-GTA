# Biztonsági jelentés – CORE ENGINE 8.0-dev

> Belső áttekintés, nem külső audit. Külső biztonsági áttekintés vagy behatolásteszt továbbra sem készült (élesítési feltétel).
> A 7.0 és 7.1 jelentése változatlanul érvényes; ez a dokumentum a 7.2 és 8.0 változásait tárgyalja.
> A „Teszt” oszlop a `apps/api/test/core80.e2e.spec.ts` (C80) és a `core72.e2e.spec.ts` (C72) leírásaira hivatkozik.

## 1. Tartalmi biztonság

- **Csak fiktív elemek:** a rendőrségi modul minden eleme fiktív videojáték-mechanika (szervezet, képzés, intézkedés, nyomozás, különleges egység).
- **Tiltott tartalom nincs:** valós taktikai, fegyverhasználati vagy biometrikus eljárás, valós kamerakép, a játékos számítógépének megfigyelése, illetve kitalált GTA VI API vagy modellazonosító nincs a kódban.
- **Ujjlenyomat és DNS:** véletlen, játékbeli azonosítók (`UJJ-XXXX-XXXX`, `DNS-…`), valódi adatból nem származnak.
- **Képzési vizsgák:** absztrakt szabálykérdések (jogalap, ügyvéd, lefoglalás menete stb.), valós rendőrségi tananyag nélkül.

## 2. Jogosultság, szolgálat, OOC és IC

| Támadás / kockázat | Védelem | Teszt |
|---|---|---|
| Szolgálaton kívüli adatbázis-lekérdezés | `StateCore.ic()`: rendőrségi `police.*` / `dispatch.*` jog szolgálat nélkül `NOT_ON_DUTY`; egységjog csak szolgálatban | C80 „szolgálaton kívül…” |
| OOC admin (OWNER) IC rendőri adatot néz | Az IC végpontok rendőrségi tagságot kérnek; a tulajdonosi végpontok csak konfigurációt adnak | C80 „OOC adminjog…”, böngészős 13. lépés |
| Felfüggesztett rendőr dolgozik tovább | A fegyelmi azonnal lezárja a szolgálatot; szolgálatba lépés és `ic()` `SUSPENDED` | C80 „fegyelmi felfüggesztés” |
| Önmaga előléptetése / értékelése / fegyelmijének megsemmisítése | Négy szem elve (`FOUR_EYES`), `SELF`; megsemmisítés csak más fegyelmi jogkörű személy által | C80 „előléptetés”, „fegyelmi” |
| Szolgálati jármű vagy eszköz jogosulatlan használata | Jog + egység + képzés + készlet; jármű csak intézményi tulajdonú, egyszerre egy rendőrnél (egyedi index); szolgálat végén automatikus visszavétel | C80 „szolgálati felszerelés”, 20 lépéses folyamat |
| Szolgálat utáni rádióhasználat | Szolgálathoz és egységtípushoz kötött csatorna, gyorsítótár nélkül | C80 „szolgálati rádió”, 20. lépés |
| Leszerelt rendőr hozzáférése (jogvisszavonás) | A tagság és a szolgálat minden kérésnél újraellenőrződik | C80 20. lépés (`NOT_ON_DUTY`) |

## 3. Intézkedés, fogvatartás, admin-visszaélés

| Kockázat | Védelem | Teszt |
|---|---|---|
| Jogalap nélküli intézkedés | Kötelező jogalap-típus; törvényi kód csak hatályos tényállással (`BAD_LAW`) | C80 „jogalap nélkül nem” |
| Intézkedés saját maga / saját alt ellen | `SELF`, `SAME_USER` | uo. |
| Rendőr kolléga elleni visszaélés | Csak elfogatóparanccsal vagy tettenéréssel, automatikus IA-ügy | uo. (`OFFICER_SUBJECT`) |
| Párhuzamos többszörös intézkedés | Részleges egyedi index (egy nyitott intézkedés személyenként) → `ACTION_OPEN` | C80: 5 párhuzamos nyitásból 1; terhelési teszt |
| Állapotugrás (pl. azonnali bíróság) | Átmenettábla (`BAD_TRANSITION`) | C80 „átmenetek” |
| Jogellenesen hosszú fogvatartás | Maximum a beállításban; 5 percenkénti tick: lejáratkor szabadon engedés + IA-ügy | C80 „jogosulatlan fogvatartás ellen” |
| Ügyvéd megkerülése | `LAWYER_REQUIRED` a várakozási időig, kivéve jelenlét vagy lemondás | C80 „előállítás… ügyvéd” |
| OOC vészkioldás visszaélése | Csak `state.manage` jog, legalább 15 karakteres indoklás, audit, automatikus IA-ügy | C80 „OOC vészkioldás” |
| A napló utólagos módosítása | `police_action_events`, `case_timeline`, `special_incident_log`, `ia_case_log` append-only triggerrel | C80 („módosítható!” elvárás) |

## 4. Tárgy- és pénzbiztonság

| Kockázat | Védelem | Teszt |
|---|---|---|
| Motozás tárgyat másol vagy mozgat | A motozás csak olvas | C80 „motozás… csak listázza” |
| Lefoglalás duplikál | Konténercsere (nem másolat) + egyedi index aktív lefoglalásra + sorzár | C80: 5 párhuzamos lefoglalásból 1; az összmennyiség változatlan |
| Dupla bírság | Advisory lock + `fines.idempotency_key` egyedi index | C80: 5 párhuzamos kérés → 1 bírság, 1 pontbejegyzés; terhelési teszt kettős kérései |
| Kettős traffipax-feldolgozás | Sorzár + egyszeri állapotváltás | C80: 3 párhuzamos → 1 bírság |
| Lefoglalt jármű többszöri kiadása / díjfizetés | Sorzár + főkönyvi idempotenciakulcs (`impound-release:<id>`) | C80: 3 párhuzamos → 1 díj |
| Nem tulajdonos kiváltja a járművet | `NOT_OWNER`; forgalmi és biztosítás ellenőrzése | C80 „lefoglalás… kiadás” |
| Párhuzamos jutalom / pénzduplikáció (7.2) | Idempotenciakulcs, karakterzár | C72 párhuzamossági tesztek |
| Főkönyv | A hash-lánc és a nullösszeg minden tesztcsomag végén ellenőrizve; integritásvédelmet sebességért nem távolítottunk el | C80 20 lépéses folyamat, böngészős 16. lépés |

## 5. Bizonyíték-integritás

- **Törlés:** a 4.0 `evidence` és a 7.1 `crime_evidence` sora nem törölhető (`EVIDENCE_IMMUTABLE` trigger).
- **Módosítás:** minden `INSERT` és `UPDATE` az `evidence_audit` hash-láncba kerül; a láncot advisory lock sorosítja.
- **Az audittábla védelme:** maga is append-only.
- **Ellenőrzés:** a `GET /api/owner/police/evidence/verify` kimutatja a hamisított bejegyzést; a teszt egy kézzel beszúrt hamis sort talál meg.
- **Korlát:** adatbázis-szuperfelhasználó a triggereket kikapcsolhatja. Ez ellen csak üzemeltetési kontroll véd: külön DB-szerepkörök, WAL-archív, külső naplóexport. Lásd ISMERT_HIBAK_8.0.

## 6. Metagaming elleni védelem

| Kockázat | Védelem | Teszt |
|---|---|---|
| A nyom közvetlenül megnevezi az elkövetőt | A nyom ténye fiktív bio-azonosító; egyezés csak a szabályosan rögzített mintával | C80 „ujjlenyomat-nyom…”; underworld adaptáció |
| A riasztás elárulja az elkövetőt | A riasztás szövege csak helyszín, illetve helyszín és típus | C80 „riasztás… személyazonosság nélkül” |
| A rendőr látja a titkos bandatagságot vagy hírnevet | A 4.0 személy-adatlap nem tartalmaz alvilági adatot | C80; böngészős 8. lépés |
| A be nem jelentett lopás ANPR-találatot ad | Csak az aktív körözés vagy a bejelentett (`WANTED`) jármű ad találatot | C80 „rendszámfelismerés” |
| A kameraesemény személyt azonosít | A metaadatból a név és az azonosító szűrve | C80 „térfigyelő kamera” |

## 7. Mock adapter elkülönítése

A 4 új bridge-esemény (`UNIT_POSITION`, `SPEED_EVENT`, `PLATE_READ`, `CAMERA_EVENT`) a közös `bridge.target()` / `adapterGuard` útvonalon halad:
- Éles fiók vagy jármű esetén `MOCK_LIVE_ACCOUNT` az eredmény, és az adatbázis változatlan marad (C80 „Mock adapter elkülönítése”).
- Éles környezetben a Mock kliens nem hozható létre, és a pozíciót a diszpécsertábla (8.0 és 4.0) csak `GAME_BRIDGE` forrásból mutatja.

## 8. Nyitott pontok

- Nincs külső audit.
- A rendőrségi modulok kikapcsolását külön e2e teszt nem ellenőrzi (a közös `requireModule` kapu tesztelt).
- A hangrádió (LiveKit) teszteletlen.
- A bizonyíték-integritás DB-szuperfelhasználóval szemben nem védett.
