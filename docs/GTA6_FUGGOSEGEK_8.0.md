# GTA VI-függő funkciók – hiteles játékadaptert igénylő lista (CORE 8.0)

> Ezek a funkciók szerveroldalon elkészültek, de **a játékbeli részük hiteles GTA VI játékadapter nélkül nem működik**.
> - Jelenleg csak a Mock Game Adapter küldhet ilyen eseményt, és csak `is_test` fiókok karakterére vagy járművére. Éles fiókra az eredmény `MOCK_LIVE_ACCOUNT`; élesben a Mock tiltott.
> - **Egyik modul sincs „működő GTA VI scriptként” jelölve:** a `gameAdapter.status` értéke `MOCK_ONLY` vagy `NONE`, soha nem `VERIFIED`.
> - GTA VI API-t, natív függvényt vagy modellazonosítót a kód nem tartalmaz és nem talál ki.

## Új a CORE 8.0-ban

| Funkció | Modul | Bridge-esemény / interfész | Mi kell a játékszervertől |
|---|---|---|---|
| Járőregység élő pozíciója a diszpécsertérképen | nemesis-police-patrol | `UNIT_POSITION {characterId, x, y}` | megbízható pozíció a szolgálati járműből vagy karakterből; élesben csak ez jelenik meg |
| Sebességmérés (fix vagy mobil traffipax) | nemesis-police-traffic | `SPEED_EVENT {camera, plate, speed, at}` | jármű-sebesség, rendszám, kamerazóna |
| Rendszámfelismerés (kamera vagy járőrautó) | nemesis-police-traffic | `PLATE_READ {camera\|unit, plate, at}` | látótér, rendszám-entitás |
| Kamera-, testkamera- és autókamera-események | nemesis-police-cameras | `CAMERA_EVENT {camera\|unit, sourceKind, eventKind, at}` | eseménydetektálás; valódi kép vagy élő videó a szerveren nincs |
| Bilincselés fizikai része | nemesis-police-custody | (tervezett: `CUSTODY_PHYSICAL {action, state}`) | animáció, mozgáskorlátozás, ellenállás |
| Előállítás / szállítás (mozgatás) | nemesis-police-custody | (tervezett) | karakter mozgatása járműbe, a kapitányságra |
| Motozás, lefoglalás fizikai jelenléte | nemesis-police-custody | (tervezett: közelség-ellenőrzés) | a rendőr a gyanúsított mellett van |
| Szolgálati jármű tényleges használata | nemesis-police-equipment | (tervezett) | jármű-spawn, kulcs, rendszám, festés |
| Felszerelés és egyenruha megjelenése | nemesis-police-equipment | (tervezett) | licencelt modellek és textúrák – később, licenc után |
| Helyszínelés és fotó a játékból | nemesis-police-investigation | (tervezett) | képernyőkép vagy játékbeli fotó feltöltése, helyszíni jelenlét |
| Különleges művelet a terepen (körülzárás, behatolás) | nemesis-police-special | (tervezett) | zónák, NPC-k, valós taktikai tartalom nélkül |
| Hangalapú rádió | nemesis-police-radio | LiveKit (nem GTA-függő) | **valódi LiveKit-teszt** – addig nem jelölhető működőnek |

## Továbbra is érvényes (7.1-ből)

A 7.1-es lista változatlan: bűnözési akciók fizikai lépései (`CRIME_STEP`), járműlopás, utcai verseny, területi jelenlét, helyszínelés, fizikai fogvatartás, börtönmunka-jelenlét, `ONLINE` időszámítás, látogatás. Lásd [`GTA6_FUGGOSEGEK_7.1.md`](GTA6_FUGGOSEGEK_7.1.md).

## Ami adapter nélkül is működik (webes / szerveroldali rész)

- **Szervezet és karrier:** rendőrségi szervezet, beosztás, rangok, fizetés, képzés és vizsga, előléptetés, értékelés, fegyelmi.
- **Szolgálat:** szolgálat és szolgálathoz kötött jogok; szolgálati eszköz nyilvántartásbeli kivétele.
- **Járőrözés és rádió:** járőregység (pozíció nélkül), riasztások, erősítés, jelentések, szöveges rádió.
- **Közlekedés:** igazoltatás és ellenőrzések a nyilvántartásból, bírság és büntetőpont, lefoglalás, telephely, kiadás.
- **Intézkedések:** az intézkedési állapotgép a nyilvántartás szintjén.
- **Nyomozás:** nyomozás, laborösszevetés, bizonyítéklánc, ügyészség és bíróság, belső ellenőrzés.
- **Felületek:** MDT 2.0 és tulajdonosi konfiguráció.
