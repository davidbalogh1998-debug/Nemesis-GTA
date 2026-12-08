# NEMESIS CORE 13.0 – Első teljes próba valódi GTA V FiveM-kliensben (helyi elfogadási ellenőrzőlista)

> Ez az útmutató a **tulajdonos saját gépén** végzett első játékbeli próbához készült. Eddig a felület csak **böngészős előnézetben** (valódi API, szimulált játékállapot) és a FiveM-szervert helyettesítő **aláírt tesztkérésekkel** (jest) lett ellenőrizve – **valódi FiveM-kliensben semmi sincs kipróbálva**. Minden pontnál a ténylegesen tapasztaltat jegyezd fel (✅ / ❌ / megjegyzés); a hibát képernyőképpel és az F8-konzol + a szerverkonzol kimenetével rögzítsd.

## 0. Előfeltételek
* Windows-gép GTA V-vel (jogtiszta), FiveM-kliens, FXServer (artifacts) + cfx-server-data.
* **FiveM-licenckulcs: a tulajdonosnak kell megadnia** (keymaster.fivem.net) – a csomag nem tartalmaz kulcsot.
* NEMESIS API fejlesztői módban, **külön** FiveM-tesztadatbázissal (`nemesis_fivem`, megjelölve `fivem_dev_db`), `FIVEM_PREVIEW=on`. Soha ne éles adatbázissal.
* `BRIDGE_REQUIRE_NONCE=true` ajánlott (a 13.0-s bridge minden kéréshez nonce-ot küld).
* `server.cfg`: `fivem/server.cfg.13.0.example` alapján. A `nemesis-hud` és a `nemesis-character` **ne** fusson (a `nemesis-ui` helyettesíti).
* `nemesis.cfg`: a bridge-kliens kulcsa és titka (az Owner-panelen létrehozott FIVEM_DEV kliens). Titkot ne tegyél a `config.lua`-ba.
* Statikus ellenőrzés előtte: `python3 assets-hu/tools/validate_fivem.py` → 163/163.

## 1. Szerverindítás
| # | Lépés | Elvárt | Eredmény |
|---|---|---|---|
| 1.1 | FXServer indítása | `nemesis-bridge`, `nemesis-ui` „Started resource”, Lua-hiba nélkül | |
| 1.2 | A `nemesis-ui` szerveroldala lekéri az `info`-t | konzolban nincs `BRIDGE_*` / `FIVEM_*` hiba | |

## 2. Csatlakozás és betöltőképernyő
| # | Lépés | Elvárt | Eredmény |
|---|---|---|---|
| 2.1 | Csatlakozás `localhost:30120` | a NEMESIS betöltőképernyő jelenik meg (logó, háttér) | |
| 2.2 | Folyamatjelző | a valódi betöltéssel halad, 100 %-ig | |
| 2.3 | Kapcsolatállapot | „Kapcsolat a NEMESIS szerverrel: rendben”, motorverzió, online játékosszám | |
| 2.4 | Szabályok, frissítések | a `config.lua` 4 szabálya és a frissítési lista látszik | |
| 2.5 | API leállítva csatlakozás | érthető magyar hibaüzenet, a csatlakozás megtagadva vagy figyelmeztetés | |
| 2.6 | Párosítatlan FiveM-fiók | párosítókód-kérés (weben: Fiók → FiveM-párosítás) | |
| 2.7 | Whitelist nélküli fiók | elutasítás „nincs elfogadva” üzenettel | |

## 3. Karakterválasztó és spawn
| # | Lépés | Elvárt | Eredmény |
|---|---|---|---|
| 3.1 | Karakterlista | a webes fiók aktív karakterei (név, azonosító, nem) | |
| 3.2 | Előnézet gomb | a játékos modellje a karakter neméhez vált | |
| 3.3 | Új karakter (ha van keret) | létrejön; a weben is megjelenik; üres űrlapot a szerver elutasítja | |
| 3.4 | Játék indítása | spawn az utolsó mentett helyen (új karakternél az érkezési ponton), a kurzor eltűnik, irányítható a karakter | |
| 3.5 | Ugyanazzal a fiókkal második kliens | `SESSION_ACTIVE` – nem enged párhuzamos játékot | |
| 3.6 | Kilépés, újracsatlakozás | az utolsó pozícióban folytatódik | |

## 4. HUD 2.0
| # | Lépés | Elvárt | Eredmény |
|---|---|---|---|
| 4.1 | Pénz | készpénz és bank egyezik a webes egyenleggel (NFt) | |
| 4.2 | Élettani értékek | csak 70 % alatt jelennek meg (zsúfoltság ellen); F7-ben „mindig” kapcsoló | |
| 4.3 | Helynév | magyar helynév a `hu.world` helyekből, ha a közelben van leképezett hely | |
| 4.4 | Idő, kommunikáció | játékidő; NMS-szám, akkumulátor; beszéd jelzése | |
| 4.5 | F7 HUD-szerkesztő | méret, átlátszóság, elemek, húzás; Escape után megmarad és a fókusz visszaáll | |
| 4.6 | Járműben | sebesség km/h, fokozat, fordulatszám, üzemanyag (EV-nél töltöttség), öv (B), motor- és karosszériaállapot, km | |
| 4.7 | Tankolás után | az üzemanyag-kijelző a szerver értékét mutatja | |

## 5. Telefon 2.0 (F1)
| # | Lépés | Elvárt | Eredmény |
|---|---|---|---|
| 5.1 | Megnyitás/bezárás F1 és Escape | a kurzor megjelenik/eltűnik, mozgás közben a karakter nem lő/üt | |
| 5.2 | Mind a 17 alkalmazás | megnyílik; valódi adat vagy üres állapot; JS-hiba nincs (F8) | |
| 5.3 | SMS két játékos között | kézbesítés, csak NMS-szám és névjegynév látszik (felhasználónév/e-mail soha) | |
| 5.4 | Hívás | hang csak beállított hangszolgáltatással, egyébként „nem elérhető” | |
| 5.5 | Mobilbank átutalás | egyszer könyvel; dupla kattintásra sem kétszer; a weben is látszik | |
| 5.6 | 112 | a hívás helye a szerver által megállapított magyar hely; a diszpécserpanelen megjelenik | |
| 5.7 | Térkép útpont | GPS-útpont a játéktérképen | |

## 6. Tárgylista (I) és interakció (E)
| # | Lépés | Elvárt | Eredmény |
|---|---|---|---|
| 6.1 | Tárgylista | súly / súlykorlát, tárolók, gyorssáv | |
| 6.2 | Húzd és ejtsd tárolók között | a szerver dönt; hibánál a tárgy visszaugrik | |
| 6.3 | Tárgyhasználat (étel) | az élettani érték változik, a tárgy fogy | |
| 6.4 | Átadás közeli játékosnak (≤ 5 m) | sikerül; 5 m-en túl `TARGET_NOT_NEAR` | |
| 6.5 | Csomagtartó, ingatlantároló | megnyílik a saját járműnél/ingatlannál (közelséget a szerver nem kényszerít – ismert korlát) | |
| 6.6 | E: ATM / bankfiók | felvétel/befizetés csak a helyszínen; máshol `NOT_AT_LOCATION` | |
| 6.7 | E: bolt | vásárlás, ár a szerverről, mennyiség-ellenőrzés | |
| 6.8 | E: benzinkút | tankolás járművel a kútnál; fizetés főkönyvi tétellel | |
| 6.9 | E: jármű | zárás/nyitás csak kulccsal | |
| 6.10 | E: játékos (rendőr szolgálatban) | igazoltatás, bírság – szolgálat nélkül elutasítva | |

## 7. Szakmai felületek (F6)
Mindegyiknél: megnyílik, valódi adat, jogosultság nélkül „nincs jogosultság”, bezárás után a fókusz visszaáll.

| # | Felület | Ellenőrizendő | Eredmény |
|---|---|---|---|
| 7.1 | MDT | szolgálati állapot, járőrtábla, körözések | |
| 7.2 | Mentő | eset elfogadása, kórházi sor | |
| 7.3 | Diszpécser | hívás nyugtázása/lezárása | |
| 7.4 | Munka | műszak kezdése (jelenlét a játékban igazolódik), feladat elvállalása | |
| 7.5 | Taxi, 7.6 Fuvar, 7.7 Szerviz, 7.8 Autóház, 7.9 Tankolás, 7.10 ATM, 7.11 Bolt | listák betöltése | |
| 7.12 | Ingatlan | bérleti díj fizetése egyszer könyvel | |
| 7.13 | Ruha | felvétel/levétel – a ped ruházata változik | |
| 7.14 | Börtön, 7.15 Bűnözés | állapot; fiktív események | |
| 7.16 | Admin (Owner fiókkal) | megjelenik; játékos fiókkal nem | |

## 8. Hibatűrés és biztonság
| # | Lépés | Elvárt | Eredmény |
|---|---|---|---|
| 8.1 | API leállítása játék közben | „Megszakadt a kapcsolat” ablak; nincs pénz-/tárgymozgás; újraindítás után „helyreállt” | |
| 8.2 | Hálózat megszakítása (kliens) | kidobás után újracsatlakozás, ugyanaz az állapot | |
| 8.3 | Bármely felület nyitva + Alt-Tab, F8 | a fókusz nem ragad be; Escape mindig visszaadja az irányítást | |
| 8.4 | NUI DevTools (`nui_devtools`) → kézi `fetch` hamis összeggel / idegen karakterrel | a szerver elutasítja; a főkönyv nem változik | |
| 8.5 | Szerverkonzol / `fivem_flags` | gyanús kérések megjelölve (`UI_OP_UNKNOWN`, `GIVE_NOT_NEAR`, `IMPLAUSIBLE_MOVE`) | |
| 8.6 | Felbontások: 1280×720, 1920×1080, 2560×1440, 3840×2160 | a HUD és a telefon a képernyőn belül, olvasható | |
| 8.7 | FPS a felületek nyitva/zárva | érezhető FPS-esés nincs (rögzítsd a számokat) | |

## 9. Lezárás
* A kitöltött táblázatot és a hibalistát a `docs/meresek/fivem-13.0/` mappába mentsd (képernyőképekkel). A böngészős előnézet képei **nem** helyettesítik a játékbeli képeket.
* Ha bármely 2–8. pont ❌, a 13.0 nem tekinthető FiveM-ben elfogadottnak.
