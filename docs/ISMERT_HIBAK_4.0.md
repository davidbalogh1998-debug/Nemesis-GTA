# CORE ENGINE 4.0 – ismert hibák és korlátok (4.0.0-dev)

Súlyosság: **K** = kritikus / élesítést blokkoló · **J** = jelentős · **A** = alacsony · **Ko** = tudatos korlát.

## Élesítést blokkoló pontok

| # | Súly | Terület | Leírás | Teendő |
|---|---|---|---|---|
| 1 | **K** | Infrastruktúra | **A helyi Docker-teszt nincs lefuttatva.** A 3.1-ben is nyitott volt. A fejlesztést a tulajdonos fejlesztői környezetben feloldotta, de **élesítési feltételként érvényben marad**. A Docker-képek letöltését ez a környezet tiltja (HTTP 403). | `DOCKER_HELYI_TESZT.md` szerint a saját gépen, előbb a `v3.1.0`, majd a `core-4.0-dev` ággal. A 90 tesztet a konténerben is futtatni kell. |
| 2 | **K** | Teljesítmény | Az új modulokon (bírság, díj, óvadék, számla) **nem készült terheléses teszt.** Minden pénzmozgás a globális hash-lánc zárján megy át (ez a 3.1 ismert korlátja). | A `loadtest` bővítése állami műveletekkel, majd mérés célhardveren. |
| 3 | J | Konfiguráció | A `DOCUMENT_SIGNING_SECRET` élesben nem kötelező (hiánya csak figyelmeztetés), hogy a 3.1-es konfigurációs teszt változatlanul zöld maradjon. Ha nincs beállítva, a JWT-titok cseréje minden okmányt „hamissá” tenne. | Élesítés előtt kötelező beállítani (`MIGRACIO_4.0.md`, 3. pont); később kötelezővé tenni a 3.1-es teszt egyeztetett frissítésével. |

## Funkcionális hiányok

| # | Súly | Terület | Leírás |
|---|---|---|---|
| 4 | J | Bírság | A `fine_late_surcharge_bps` beállítás létezik, de a **késedelmi pótlék és a lejárt bírság automatikus végrehajtása (`ENFORCED`) nincs bekötve**. A lejárt bírság `UNPAID` marad. |
| 5 | J | Kártérítés | Fedezethiánynál a kártérítés végrehajtása `IN_PROGRESS` marad, az újrapróbálás kézi (írnok). Részletfizetés és vagyonra vezetett végrehajtás (ingatlan / jármű lefoglalása) nincs. |
| 6 | A | Egészségügy | A kórházi készlet csak beszerzésből töltődik, automatikus utánrendelés nincs. Üres készletnél az anyagfelhasználással járó ellátás hibát ad. |
| 7 | A | Fegyverengedély | Az engedély kiállítható, de a fegyver mint tárgy (inventory) még nincs hozzákötve. |
| 8 | A | Időpontfoglalás | Csak ütközésvédelem van (azonos időpont nem foglalható kétszer), kapacitás- vagy nyitvatartás-naptár nincs. |
| 9 | A | Diszpécser | A tábla 20 másodpercenként frissül (lekérdezéssel); valós idejű értesítés (WebSocket) nincs. A 112-es hívás helyszínét a webes felületen koordinátával kell megadni (térképre kattintás még nincs). |
| 10 | A | BV | A `REAL` módú időszámítás 5 perces ütemezett lépéssel fut (a fogvatartott lekérdezésekor azonnal frissül). A szabadulás így legfeljebb ~5 perccel késhet; a büntetés soha nem rövidül. |
| 11 | A | BV | Az `ONLINE` mód működő Game Bridge-jelenlétet igényel. Játékszerver nélkül ebben a módban az idő nem telik, ezért az alapérték `REAL`. |
| 12 | A | Web | Az intézménylistát adó nyilvános végpont az intézmény belső UUID-ját is visszaadja (nem OOC adat, de felesleges). |
| 13 | A | Web | Az MDT keresőmezői nem ellenőrzik a formátumot a kliensen; a szerver ellenőriz (min. 3 karakter, 10 találat). |
| 14 | A | Dokumentumok | Lecserélt okmány (pl. újraigénylés vagy átírás) `REPLACED` állapotban látható marad az előzmények miatt, a lista így hosszabb lehet. |
| 15 | A | Teszt | A tesztkészletben az „újraindítás” egy új alkalmazáspéldány indítása ugyanazon az adatbázison. A valódi folyamat-újraindítást a dev környezetben kézzel ellenőriztük, automatizált Docker-újraindítási teszt nincs. |

## Tudatos korlátok

| # | Leírás |
|---|---|
| 16 | **Valódi GTA VI integráció nincs.** A Game Bridge csak Mock Adapterrel fut (teszt-fiókokon, élesben tiltva). Nem létező GTA VI API-ra a kód nem hivatkozik. |
| 17 | A szolgálati egységek pozíciója a GTA VI integrációig csak kézi rögzítésből vagy fejlesztői szimulációból („SZIMULÁCIÓ” jelölés) származhat. |
| 18 | Minden okmány, törvény és intézmény fiktív NEMESIS RP elem. Valódi hatósági célra nem használható, és a rendszer valódi egészségügyi vagy személyes adatot nem gyűjt. |
| 19 | Az NFt kizárólag virtuális játékpénz – nincs valós pénzre váltás, kriptovaluta vagy blokklánc. |

## A 3.1 nyitott pontjai

Változatlanul érvényesek (lásd [`ISMERT_HIBAK_3.1.md`](ISMERT_HIBAK_3.1.md)): a koncentrált bolti vásárlás p95-e, a stressz-teljesítmény, a dev-porthasználat, a hiteltörlesztés adóalap-kérdése és a JSON-alapú katalógusszerkesztő.
