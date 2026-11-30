# Megvalósíthatósági terv – GTA V FiveM fejlesztői adapter (CSAK TERV)

> **A FiveM adapter fejlesztése nem kezdődött el.** Ez a dokumentum döntés-előkészítő terv. A NEMESIS architektúrája platformfüggetlen marad: a szerver nem ismer FiveM-specifikus fogalmat, csak a Game Bridge v1 általános eseményeit.
>
> A FiveM és a Cfx.re platform részleteit (natívok, OneSync, licencfeltételek) a fejlesztés indításakor a hivatalos dokumentációból ellenőrizni kell. Az alábbiak tervezési feltételezések, nem ellenőrzött API-leírások.

## 1. Cél és határok

**Cél:** egy *fejlesztői* adapter GTA V / FiveM alá, amely a GTA VI megjelenése előtt valós játékbeli eseményekkel teszteli a NEMESIS szerveroldali logikáját. Érintett események: jelenlét, rakodás, kiérkezés, megálló, kitermelés, rendőri intézkedés, bűnözési lépés.

**Nem cél:**
- Éles GTA V szerver üzemeltetése.
- Pénzügyi logika a játékszerveren. A főkönyv, a készlet, a bér és a jutalom kizárólag a NEMESIS API-ban marad.
- GTA VI kód. A GTA VI adapter külön, a megjelenés után, a tényleges platform alapján készül.

## 2. Architektúra

```
FiveM szerver (resource: nemesis-bridge, szerveroldali JS/TS)
  ├─ eseménygyűjtők: zónák, járművek, interakciók → normalizált NEMESIS események
  ├─ aláíró: HMAC (Game Bridge v1: X-Bridge-Key, X-Bridge-Timestamp, X-Bridge-Signature), egyedi eventId
  ├─ kimenő sor (újrapróbálás, idempotens eventId) → HTTPS → NEMESIS /api/bridge/v1/events
  └─ visszacsatolás: NEMESIS WebSocket / lekérdezés → játékbeli UI-értesítés (csak megjelenítés)
FiveM kliens (resource: nemesis-ui) – NUI: a NEMESIS webes felület beágyazva vagy saját minimal UI; döntést nem hoz
```

**Szabályok:**
- A kliensoldal semmilyen eseményt nem küld közvetlenül a NEMESIS-nek. Csak a szerveroldali resource, a saját állapota alapján.
- A bridge-kulcs csak a FiveM szerveren van.
- A NEMESIS-ben a FiveM kliens külön `mode=LIVE` bridge-kliens fejlesztői környezetben. A tesztfázisban `mode=MOCK` és teszt-fiókok.

## 3. Eseményleképezés (Game Bridge v1 → FiveM forrás)

| NEMESIS esemény | FiveM-oldali forrás (terv) |
|---|---|
| `CHARACTER_STATE`, `WORK_PRESENCE` | játékos belépése a munkahely zónájába (szerveroldali poligon / távolság), szolgálati státusz |
| `WORK_ACTIVITY` | percenkénti szerveroldali mintavétel: a játékos a zónában, nem AFK (mozgás / interakció) |
| `WORK_EVENT` (rakodás, kiérkezés, kitermelés …) | interakciós pontok, járműbe ülés / kiszállás, raktérfigyelés, távolság- és időmérés szerveroldalon |
| `BUS_STOP` | megállózónák sorrendje |
| `SHIPMENT_PICKUP` / `SHIPMENT_DELIVER` | raktárzónák + jármű |
| `UNIT_POSITION`, `SPEED_EVENT`, `PLATE_READ` | rendőrségi egység pozíciója; zónás sebességmérés; rendszámleolvasás szimulációja |
| `CRIME_STEP` | bűnözési akció fizikai lépései (helyszínre érkezés, menekülés) |

A NEMESIS rendszám, jármű és helyszín azonosítóinak FiveM-entitásokhoz rendelése egy **leképezési táblában** a FiveM resource-ban van, nem a NEMESIS-ben.

## 4. Fejlesztési szakaszok (javasolt)

| Szakasz | Tartalom | Kilépési feltétel |
|---|---|---|
| 0. Előfeltételek | licencfeltételek (Cfx.re / Rockstar platformszabályok) jogi átnézése; fejlesztői FiveM szerver; NEMESIS dev | jogi jóváhagyás |
| 1. Bridge-kliens | aláírás, sor, újrapróbálás, idempotencia, naplózás | Mock helyett FiveM-ről érkező `CHARACTER_STATE` elfogadva |
| 2. Munka | jelenlét, aktivitás, taxi, futár, kamion, busz zónákkal | a CORE 9.0 elfogadási folyamata FiveM-ből |
| 3. Rendőrség és bűnözés | egységpozíció, intézkedési lépések, bűnözési akciók | a CORE 8.0 / 7.0 adapterlépései |
| 4. Terhelés | 64+ játékos, eseménysűrűség, késleltetés | p95 < 300 ms a bridge-végponton |

## 5. Kockázatok

| Kockázat | Kezelés |
|---|---|
| Platform-licencfeltételek (pénzkezelés, monetizáció) | Az NFt virtuális, valódi pénzre nem váltható; jogi átnézés a 0. szakaszban |
| GTA V ↔ GTA VI eltérés (térkép, natívok, járművek) | az adapter vékony; a NEMESIS nem tárol FiveM-specifikus adatot; a leképezés cserélhető |
| Kompromittált játékszerver | kulcsrotáció, IP-korlát, bridge-esemény auditnapló, szerveroldali plafonok és minimumidők |
| Kliensoldali csalás (teleport, gyorsítás) | szerveroldali ellenőrzés a FiveM resource-ban; a NEMESIS minimumidői másodlagos védelem |
| Kétféle igazság (játék vs. NEMESIS) | a NEMESIS a pénz és az állapot egyetlen forrása; a játék csak eseményt küld és megjelenít |

## 6. Erőforrásbecslés (nagyságrend, nem kötelezettség)

1 fejlesztő, a 0–2. szakasz kb. 6–10 hét, a 3–4. szakasz további 6–8 hét. A becslés a FiveM-tapasztalattól és a jogi átnézés eredményétől függ.

## 7. Döntés

A fejlesztés indítása tulajdonosi döntést igényel, a jogi átnézés után. Addig a NEMESIS a Mock adapterrel és a Game Bridge v1 szerződéssel fejlődik tovább.
