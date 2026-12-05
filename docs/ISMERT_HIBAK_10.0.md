# Ismert hibák és korlátok – CORE 10.0

> A 9.5-ös lista (`ISMERT_HIBAK_9.5.md`) nyitott pontjai továbbra is érvényesek, ha itt nincs másként jelölve.

## Nyitott ellenőrzési feltételek (nem hibák, hanem el nem végzett ellenőrzések)
Valódi FiveM-kliens · Docker-telepítés · LiveKit · ClamAV · push-szolgáltatások · böngészőkompatibilitás (csak Chromium/Playwright) · célgépes terhelés · külső biztonsági audit. **A rendszer nem élesíthető.**

## Hibák / korlátok
| # | Terület | Leírás | Súlyosság | Javaslat |
|---|---|---|---|---|
| 1 | FiveM-adapter | A heartbeatek közti tört km memóriában gyűlik; API-újraindításkor járművenként < 1 km elveszhet. | alacsony | tárolás `fivem_vehicle_state`-ben (új migráció) |
| 2 | FiveM-adapter | Sérülés, baleset, útdíjkapu, EV-töltés, parkolózóna nincs a 9.5-ös erőforrásokban leképezve. | közepes (funkcióhiány) | Lua-erőforrás bővítése valódi klienses teszttel |
| 3 | Kulcsok | A 10.0 előtti járműveknek nincs kulcssora; a tulajdonos kulcs nélkül használja. | alacsony | egyszeri adatmigráció mesterkulcsokkal |
| 4 | Katalógus | A 11 régi típus ára a sávokon kívül esik (pl. Hunnia V12 98 M > 50 M); visszamenőleg nem módosítottuk. | alacsony | `javasolt-9.6` profil alkalmazása tulajdonosi döntéssel |
| 5 | Katalógus | Csepel, Rába: valódi magyar gyártókra emlékeztető nevek (`FELULVIZSGALANDO`). | jogi felülvizsgálat | átnevezés vagy licenc |
| 6 | Biztosítás | A kárbecslés az adapter jelentette sérülésen alapul – kompromittált adapterkulccsal felfújható. | közepes | adapterkulcs-rotáció, rendőrségi megerősítés nagy káraknál |
| 7 | Gazdaság | Kötelező gépjármű-biztosítás napidíja fix (1500 NFt/nap) – olcsó autónál aránytalan. | közepes | értékarányos díj (javaslat: `CORE96_GAZDASAGI_JAVITAS.md`) |
| 8 | Gazdaság | A beállítások korlátai között beállítható nullszaldós beszámítás/használt-árrés kör. | alacsony | kereszt-validáció a beállításoknál |
| 9 | Részletfizetés | Elmaradt részletnél a futamidő egy héttel tolódik (a hátralék nem esedékes egyben). Szándékos, de dokumentálandó a játékosoknak. | – | – |
| 10 | Bérlés | A visszaadáskor csak motor- és karosszériasérülést számolunk el, a futott km-t nem. | alacsony | km-díj beállítás |
| 11 | Web | A régi „Járműveim” oldal és az új „Autóközpont” párhuzamosan él (a dizájn változatlanságáért). | alacsony | összevonás a CORE 11.0 UI-munkában |
| 12 | NPC-taxi | Az élő játékos elsőbbsége a *tegnapi* élő fuvarszámmal csökkenti az NPC-keretet (napi felbontás, nem valós idejű). | alacsony | óránkénti kapu |
| 13 | Terhelés | Nem pénzügyi p95 619 ms (cél < 300 ms) a fejlesztői gépen; részletek: `TELJESITMENY_10.0.md`. | közepes | célgépes mérés |
| 14 | Teljesítmény | `GET /api/auto/stations` kutanként külön készlet-lekérdezés (N+1): p95 669 ms. | alacsony | összevont lekérdezés |
| 15 | Gazdaság | 30 napos futásban a bányászat 437 NFt/h-ra esik a lelőhelyek kimerülése miatt. | közepes | regeneráció / új lelőhelyek |
| 16 | Gazdaság | Lebukáskor nincs automatikus elkobzás (a bűnözői bontásban 0). | – | tervezési döntés a 11.0 előtt |
