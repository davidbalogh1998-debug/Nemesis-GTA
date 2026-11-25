# CORE ENGINE 3.0 – ismert hibák és korlátok (pontos lista)

Súlyosság: **K** = kritikus (élesítés előtt javítandó) · **J** = jelentős · **A** = alacsony / szépséghiba · **Ko** = tudatos korlát.

| # | Súly | Terület | Leírás | Javaslat |
|---|---|---|---|---|
| 1 | J | Infrastruktúra | **A Docker Compose indítás nincs ténylegesen lefuttatva**: a fejlesztői gépen a konténerképek letöltése tiltott (403). A Dockerfile, a compose-fájlok és a smoke-szkript a 3.0-s kóddal frissítve vannak, de futás közben nem ellenőriztem őket. | Saját gépen: `./scripts/docker-smoke.sh`; hiba esetén a kimenetet küldd el. |
| 2 | J | Tesztek | Egy alkalommal (5 teljes futásból 1) a `core.e2e.spec.ts` egy tesztje elbukott, közvetlenül a terheléses teszt után. Utána 3 teljes és 6 külön futtatásban nem jött elő; a bukott teszt neve nincs meg. Feltételezett, **nem igazolt** ok: időzítésérzékeny teszt erősen terhelt gépen. | A CI-ben a teszteket `--verbose` kimenettel futtatni és a hibás futást menteni; ha visszatér, a tesztet determinisztikussá tenni. |
| 3 | J | Teljesítmény | Ugyanabba a boltba érkező sok egyidejű vásárlás sorban hajtódik végre (a készletsor és a céges számla zárolása miatt). 300 vevő egyetlen boltban stresszterhelésnél: vásárlás p99 ≈ 13 s. Helyes (nincs negatív készlet, nincs dupla eladás), de lassú. | Ha egy bolt valóban ekkora forgalmat kap: a bevétel könyvelése gyűjtő (al)számlára, vagy kötegelt könyvelés; termékenkénti készletsor-zárolás. |
| 4 | J | Teljesítmény | A `GET /api/stats/overview` nehéz (sok aggregáló lekérdezés); stresszben p95 ≈ 2,7 s. | Eredmény gyorsítótárazása 30–60 mp-re (Redis), vagy a napi pillanatképből szolgálni. |
| 5 | A | Gazdaság | A dinamikus árazás üres szerveren (nincs kereslet) naponta 5%-kal csökkenti az állami nyersanyagárakat a minimumig. Ez a beállított viselkedés, de induláskor nem kívánatos lehet. | Indulásig `dynamic_pricing_enabled = 0`, vagy a min. árak emelése. |
| 6 | A | Gazdaság | A vállalkozási adó alapja egyszerűsített: (árbevétel + állami beszerzés / támogatás) − (bér, import, gyártás, fuvar, áruvásárlás, bérleti díj, díjak, hiteltörlesztés). Értékcsökkenés, készletváltozás és veszteségelhatárolás nincs. | Ha kell, könyvviteli modul a következő fázisban. |
| 7 | A | Gazdaság | A hiteltörlesztés teljes összege (tőke is) kiadásként csökkenti a vállalkozási adóalapot. | A tőkerészt kivenni az adóalapból. |
| 8 | A | Web | A szállítmány-előzmény gomb a fuvarbörzén nem jelenik meg (a nem érintett cég nem láthatja az előzményt – szándékos), de a cégen belüli fuvarlistában csak a feladó / címzett / fuvarozó tagjai nyithatják meg. | – |
| 9 | A | Web | Az Owner katalógusszerkesztő JSON-szövegmezőt használ (mezőnként validál a szerver, de a felület nem űrlap). | Mezőnkénti űrlap a következő körben. |
| 10 | A | Web | Más cég telephelyére küldött fuvarnál a célállomást helyszín-azonosítóval (HLY-…) kell megadni; nincs cégkereső. | Céges „partnerkereső” a fuvarmegbízás modálban. |
| 11 | A | Mérés | A terheléses teszt PostgreSQL-memória értéke `ps` RSS-összeg (a közös memóriát többszörösen számolja), ezért a jelentés nem közli valós memóriaigényként. | Éles monitorozásnál `pg_stat` + cgroup-memória. |
| 12 | Ko | Game Bridge | Csak a Mock Game Adapter működik; **nincs és nem is lehet még valódi GTA VI integráció** (nincs hivatalos RP-szerver API). A `CHARACTER_STATE` esemény csak rögzítődik. | A hivatalos platform megjelenésekor szerveroldali adapter a v1 protokollra. |
| 13 | Ko | Munka | A munkaidő csak a Game Bridge-ből vagy (teszt-fiókon) a Mock Adapterből jöhet; élesben a játékosok a játék nélkül nem tudnak bért keresni. Ez szándékos (pénzgyár ellen). | – |
| 14 | Ko | Web | A Közösség, Támogatás (ticket), játékosok közötti üzenetek és a hatósági ügyintézés (okmányok, rendőrség) még nincs bekötve – „DEMÓ – következő fázis” jelöléssel, élő módban demóadat nélkül. | Következő fázis. |
| 15 | Ko | Ütemező | Az első indításkor az ütemező a folyó hónapra azonnal beszedi az ingatlan- és gépjárműadót és a telephely-bérleti díjat (időszakonként egyszer). | Ha nem kívánatos: első indítás `SCHEDULER=off`-fal (lásd MIGRACIO_3.0.md). |
| 16 | Ko | Bank | A bank tartaléka 0-ról indul; tőkeemelés nélkül nem hitelez (`BANK_LIQUIDITY`). | Owner → Élő gazdaság → Tőkeemelés. |

Kritikus (K) besorolású hibát a tesztek és az ellenőrzések nem tártak fel; ez nem jelenti azt, hogy nincs – az 1. és 2. pont lezárása élesítés előtt kötelező.
