# CORE ENGINE 4.0 – tesztjelentés (fejlesztői környezet)

**Dátum:** 2026-11-26 · **Ág:** `core-4.0-dev` · **Verzió:** 4.0.0-dev

> **Élesítési minősítés: NEM ÉLESÍTHETŐ.** A helyi Docker-teszt (képletöltés, build, indítás, füstteszt) ebben a környezetben továbbra sem futtatható, mert a registry elérését a környezet tiltja (HTTP 403). Ez kötelező élesítési feltétel, és **nyitva maradt**.
>
> Az alábbi eredmények a fejlesztői környezetre vonatkoznak: natív PostgreSQL 16, Redis 7, Node 22, Docker nélkül.

## 1. Összesítés

| Terület | Eredmény |
|---|---|
| TypeScript típusellenőrzés (`tsc --noEmit`) | hibátlan |
| Korábbi automatikus tesztek (3.1) | **69 / 69 zöld** – változtatás nélkül |
| Új CORE 4.0 e2e tesztek (`test/gov.e2e.spec.ts`) | **21 / 21 zöld** |
| Teljes készlet (`npx jest --runInBand`) | **90 / 90 zöld**, 7 tesztcsomag; a végső kóddal ismételten futtatva is |
| Migráció üres adatbázison (0001–0009) | sikeres |
| Migráció a 3.1-es dev adatbázis mentésén (5 424 karakter) | sikeres |
| Böngészős integrációs teszt (Chrome + valódi API + dev DB, `tests/e2e/gov_browser.js`) | **20 OK, 0 HIBA, 1 INFO**; JavaScript-hiba nincs |
| Valódi folyamat-újraindítás (dev API leállítva és újraindítva) | az előző futás okmányai, bírságai és szolgálati adatai megmaradtak |
| Docker | **nem futtatható ebben a környezetben – NYITOTT** |
| Terheléses teszt az új modulokra | **nem készült** (lásd ismert hibák) |

## 2. Az átvételi folyamat (18 lépés) – `gov.e2e.spec.ts`

| # | Lépés | Eredmény | Ellenőrzött részletek |
|---|---|---|---|
| 1 | A karakter okmányt igényel | ✅ | díj egyszer vonódik (idempotens újraküldés), `SUBMITTED` állapot |
| 2 | Jogosult ügyintéző elbírálja | ✅ | a kérelmező és a rendőr nem bírálhat (403); a Kormányablak ügyintézője igen |
| 3 | Az okmány megjelenik a profilban | ✅ | `NRP-` azonosító, `VALID`, előzmény, „FIKTÍV” figyelmeztetés |
| 4 | A rendőr szolgálatba lép | ✅ | szolgálat nélkül `NOT_ON_DUTY` |
| 5 | Jogosultsággal járművet kérdez le | ✅ | tulajdonos és adatok; a lekérdezés bekerül a naplóba |
| 6 | Esetet nyit | ✅ | `ESET-` azonosító |
| 7 | Bírságot szab ki | ✅ | az elkövetéskor hatályos `NKRESZ-1` v1 szerint |
| 8 | A játékos NFt-ben fizet | ✅ | a bankszámláról pontosan 20 000 NFt |
| 9 | Az államkassza helyesen változik | ✅ | Államkincstár +20 000, `FINE` tétel |
| 10 | Segélyhívás érkezik a diszpécserbe | ✅ | a civil a táblát nem látja (403) |
| 11 | Mentőegységhez rendelik | ✅ | egység létrehozása, szolgálat egységgel, kiosztás, helyszínre érkezés |
| 12 | Az orvos rögzíti a virtuális ellátást | ✅ | számla 30 000 NFt; a beteg látja az ellátást és a számlát; válaszidő-statisztika |
| 13 | Bírósági ügy indul | ✅ | ügyész vádat emel, bíró kijelölve, tárgyalás kitűzve |
| 14 | Ítélet születik | ✅ | a kereten kívüli bírság elutasítva (400); a kereten belüli ítélet jogerős (lemondás a fellebbezésről) |
| 15 | A végrehajtási állapot frissül | ✅ | FINE `IN_PROGRESS` → befizetés után `COMPLETED`; JAIL → BV befogadás 30 perccel; bűnügyi nyilvántartás |
| 16 | Minden adat megmarad újraindítás után | ✅ | az alkalmazás leállítva, majd új példányban az okmány, a bírság, a hívás, az ítélet és a szolgálat megvan |
| 17 | IC és OOC adatok elkülönülnek | ✅ | az MDT és a betegadatlap JSON-jában nincs e-mail, `user_id`, felhasználónév, szerepkör, `is_test`, OOC jóváírás; az IC ítélet után a fiók szerepköre `PLAYER` marad, és be tud lépni |
| 18 | A korábbi gazdasági és tulajdoni rendszer működik | ✅ | járműlista, főkönyv-ellenőrzés (`verify.ok = true`); a teljes 3.1-es készlet zöld |

## 3. Biztonsági és határeset-tesztek

| Követelmény | Teszt | Eredmény |
|---|---|---|
| Jogosulatlan rendőrségi lekérdezés | civil → 403 `IC_PERMISSION`; más karakter nevében → 403; szolgálaton kívüli járőr → `NOT_ON_DUTY`; jogos lekérdezésnél a napló +1; a napló adatbázisból sem törölhető | ✅ |
| IC/OOC szivárgás | lásd 17. lépés; böngészőben az MDT-adatlapon nincs `@`, és nem látszik a felhasználónév | ✅ |
| Jogosulatlan egészségügyi hozzáférés | rendőr, civil → 403; szolgálaton kívüli orvos → `NOT_ON_DUTY`; civil nem rögzíthet ellátást | ✅ |
| Hamisított okmány | módosított jogosult-név → `valid: false` („HAMIS”); hamis aláírás → `false`; nem létező azonosító → `false`; a tartalom adatbázisban sem írható át (trigger) | ✅ |
| Dupla bírságlevonás | 5 párhuzamos befizetés → mind 200, a levonás pontosan egyszer történt, egy főkönyvi tétel; más bírsága nem fizethető (404) | ✅ |
| Jogosulatlan letartóztatás | civil → 403; vádpont / parancs nélkül → 400; ugyanaz a személy kétszer → 409 | ✅ |
| Jogosulatlan ítélet-módosítás | nem kijelölt bíró → 403; második ítélet → 409; `UPDATE` / `DELETE verdicts` → adatbázis-hiba; civil nem emelhet vádat → 403 | ✅ |
| Fellebbezés | nem résztvevő → 403; az ítéletet hozó bíró nem bírálhatja el → 403; elfogadáskor `OVERTURNED`, és nincs jogerő / bírság | ✅ |
| Frakció-jogosultság | járőr nem vehet fel (403); a hadnagy (`faction.manage`) felvesz és elbocsát, auditálva; játékos nem hívhatja az Owner végpontot (403) | ✅ |
| Állami pénzügyi tranzakciók | indoklás nélkül 400; idempotens kétszeres hívás után egyszeri mozgás (Kincstár −30 M / intézmény +30 M); audit; szolgálati jármű az intézmény pénzéből, a meglévő `vehicles` táblában; főkönyv-ellenőrzés OK | ✅ |
| Párhuzamos műveletek | 4 egyidejű azonos okmánykérelem → 1 kérelem, 1 díj; eltérő kulccsal második nyitott kérelem → 409 | ✅ |
| Törvénykönyv-verziózás | indoklás nélküli kihirdetés → 400; v2 kihirdetése után a korábbi elkövetésre v1 vonatkozik, újra v2 (a régi összeg → 400); a v1 adatbázisban sem módosítható | ✅ |
| BV – nem megkerülhető büntetés | REAL módban 10 perc telik el → 10; ONLINE módban offline állapotban 30 perc → 0; újracsatlakozás nem ír jóvá; a fogvatartott nem írhat jóvá saját munkát (403); az őr 40 perc munkájából 20 percet ír jóvá → szabadul, a végrehajtás `COMPLETED` | ✅ |
| Közlekedés | a KRESZ-válaszkulcs nem kerül a kliensre; a beadott vizsgát nem lehet újra beadni (409); saját forgalmi vizsga → 403; vizsgabiztos → jogosítvány kiállítható | ✅ |
| Game Bridge (Mock) | `EMERGENCY_CALL` teszt-karakterrel elfogadva; éles (nem teszt) karakter `DUTY_START` → `MOCK_LIVE_ACCOUNT` elutasítás; `LICENSE_CHECK` és `VEHICLE_CHECK` (szolgálatban lévő teszt-rendőr) elfogadva, e-mail nélkül | ✅ |

## 4. Böngészős integrációs teszt (`tests/e2e/gov_browser.js`)

Chrome (headless), valódi API és dev adatbázis. Előkészítés: `tests/e2e/gov_seed_dev.js` – kinevezések és költségvetés az Owner API-n keresztül.

| Ellenőrzés | Eredmény |
|---|---|
| Civil navigáció: Ügyfélkapu, Intézmények, Bíróság látszik; MDT, Mentők, Diszpécser nem | OK |
| Ügyfélkapu betölt, fiktív-okmány figyelmeztetéssel | OK |
| Okmányigénylés űrlapon; a kérelem megjelenik a Hatósági kérelmeim fülön | OK |
| Civil közvetlen `#mdt` URL → „Nincs hozzáférésed” (a backend 403-at ad) | OK |
| Ügyintéző (Frakciókezelés → Kérelmek) látja és jóváhagyja | OK |
| Dokumentumaim: érvényes személyi, `NRP-` azonosító | OK |
| Rendőr: MDT és Diszpécser a menüben; szolgálatba lépés; személykeresés; adatlap e-mail és felhasználónév nélkül | OK |
| Diszpécserközpont a térképpel (jogosultsághoz kötött jelölők) | OK |
| Owner → Állam fül: intézmények, törvénykönyv, audit | OK |
| Régi oldalak (Főpult, Bank, Járművek, Ingatlanok, Térkép, Vállalkozások) működnek | OK (6) |
| JavaScript-hiba a böngészőben | nincs |
| INFO: hatósági bizonyítvány igénylése | a teszt-karakternek a 2. futáskor már volt személyije, ezért azonnal kiállította; az előfeltétel-hiányt az API-tesztek fedik |

A képernyőképeken ellenőrizve: a meglévő prémium dizájn egységes maradt (sötét téma, arany kiemelések, hero, kártyák, fülek). A térkép és a beágyazott 2D/3D térkép változatlan.

## 5. Ami NEM lett tesztelve

- **Docker** (képletöltés, build, Compose-indítás, Caddy, éles konfiguráció a konténerben).
- **Terhelés** az új modulokon: a 3.1 terheléses tesztje nem lett bővítve. A bírság, az óvadék és a díj főkönyvi tételt ír, tehát a globális hash-lánc zárját használja. Nagy egyidejű forgalomnál a 3.1 ismert korlátja itt is érvényes.
- Mobil nézet és képernyőolvasó.
- Valódi játékszerver (nincs ilyen; csak a Mock Adapter).
- Hosszú futású ütemezés valós időben: a `PRISON_TICK` és a `VERDICT_FINAL` logikája tesztelt, de napokig tartó folyamatos futás nem.

## 6. Futtatás

```bash
cd apps/api && npx jest --runInBand                 # 90 teszt (PostgreSQL + Redis kell)
node tests/e2e/gov_seed_dev.js                      # csak dev DB!
PLAYWRIGHT_PATH=… CHROME_PATH=… node tests/e2e/gov_browser.js
```
