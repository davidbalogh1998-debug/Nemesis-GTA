# Megfelelőségi táblázat – CORE 9.0 specifikáció (12 pont)

**Jelmagyarázat:**
- **Teljesítve** – megvalósítva és automatikus teszttel vagy méréssel ellenőrizve.
- **Részben** – megvalósítva, de korláttal; a korlát a megjegyzésben.
- **Nem teljesült** – a mérés a célt nem érte el; pontosan dokumentálva.
- **Nyitott feltétel** – élesítési feltétel, ebben a környezetben nem teljesíthető.

| # | Követelmény | Állapot | Bizonyíték / megjegyzés |
|---|---|---|---|
| 1 | Külön `core-9.0-dev` ág; korábbi verziók megőrizve; a 249 teszt követelményei megmaradnak | Teljesítve | Ág és commitok. A 249 korábbi teszt mind sikeres. Egyetlen tesztmódosítás: a core72 csomag a 7.2-es 1,5×-es keret mechanizmusát a szorzó kifejezett beállításával ellenőrzi, mert a platform alapértéke 80% lett (CORE 8.1 döntés). |
| 1 | PostgreSQL, Kysely, NFt főkönyv, Gameplay SDK; dizájn és magyar térkép változatlan | Teljesítve | 39 új `wf.*` SDK-modul; a meglévő felületi elemek; a térképhez nincs módosítás |
| 1 | Központi gazdasághoz kötve; nincs párhuzamos üzleti / karakter- / inventoryrendszer | Teljesítve | `CORE9.md` 1–2. fejezet |
| 1 | Nem egyszerű kattintás, nem automatikus pénzosztás | Teljesítve | állapotgépek, adapterlépések, minimumidők, igazolás |
| 1 | Nincs kitalált GTA VI API; külön adapterinterfész; Mock csak teszten; nem production-ready | Teljesítve | `GTA6_FUGGOSEGEK_9.0.md`; `MOCK_LIVE_ACCOUNT`; `TEST_ONLY` |
| 2 | Rendőrségi modulok ki- és bekapcsolása: nincs adatvesztés, jogosultsági hiba, beragadt intézkedés | Teljesítve | core81 (6 teszt); talált és javított hiba: hiányzó modulkapuk |
| 2 | Migrációk felülvizsgálata, üres és 8.0 előtti mentésen; javító migráció; kompatibilitási eljárás | Teljesítve | `0029` + `SUPERSEDED`; üres, 8.0-s és 7.1-es mentés ellenőrizve (`MIGRACIO_9.0.md`); a 9.0-ban a `0034` is javító migráció |
| 2 | Pénzügyi zárolás és lassulás vizsgálata; várakozás, lekérdezés és tranzakció külön mérve; integritás nem gyengül | Teljesítve | `0030` + ledger-metrics; `CORE81_JAVITASI_JELENTES.md` 3. fejezet |
| 2 | A 2,2× bűnözői előny ne legyen végleges; több beállítás szimulálva | Teljesítve | 6 forgatókönyv; alapérték 80% → gyenge rendőrségnél 1,05× a szakképzett nettó bérhez képest; kétszintű (rutin / magas kockázatú) keret |
| 3 | Job Engine: hirdetés, jelentkezés, szerződés, próbaidő, teljes, rész- és alkalmi munka, műszak, jelenlét, feladat, állapotok, teljesítmény, óra- és darabbér, jutalék, prémium, előléptetés, felmondás, elbocsátás, szabadság, követelmény, munkaruha, eszköz, szolgálati jármű | Teljesítve | `engine.service.ts`; az előléptetés a meglévő `/api/jobs/contracts/:id/promote`; tesztek: core90, core90b |
| 3 | Szakmánként saját állapotgép; fizetés csak igazolt munkából vagy érvényes szerződésből; nincs AFK-farmolás, hamis kliensesemény, ismételt kérés | Teljesítve | core90: AFK, dupla bér, `ADAPTER_REQUIRED`, `replayed` |
| 4 | Kamion, taxi, busz, futár, autómentő a megadott funkciókkal | Teljesítve | `transport.service.ts`; core90: taxi, futár, kamion; core90b: busz. A rendőrségi elszállítás horog a 8.0 lefoglaláshoz kötött. |
| 4 | Fizikai útvonal és érkezés később a hiteles adapterrel | Nyitott feltétel | Mock-only |
| 5 | Autószerelő: munkalap, diagnosztika, alkatrész, előzmény, ajánlat, jóváhagyás, munkadíj, garancia, tuning | Teljesítve | core90b: szerelő, garanciális 0 NFt |
| 5 | Építőipar + 7 szakma: absztrakt; a térkép nem módosul | Teljesítve | core90b: építés, NPC-építés |
| 6 | Mezőgazdaság, halászat, bányászat, erdészet, hulladék, újrahasznosítás, gyári munka | Részben | A gyári munka a futó gyártási megrendeléshez csatlakozik; teljes e2e gyártás + gyári munka teszt nincs, csak az elutasító ág. A többi tesztelt. |
| 6 | Valódi készlet; nincs végtelen nyersanyag vagy pénz; kapacitás, költség, idő, korlát | Teljesítve | bemenet nélküli receptek kikapcsolva; szimuláció: a lelőhelyek kimerülnek, napi kitermelés 38 → ~10 |
| 7 | 13 kereskedelmi szakma | Teljesítve | `commercial.service.ts`; tesztek: eladó, szakács, pincér, raktáros, ingatlan, jármű, biztosítás, bank, vagyonőr, újságíró, könyvelő, ügyvéd, közútkezelő |
| 7 | Étterem valódi alapanyagból, a LIFE-ban fogyasztható étel; ingatlan a meglévő piacon dokumentált díjjal; hírportál szerkesztőségi szerepekkel; vagyonőr rendőri jog nélkül; szakmánként elkülönített jogosultság és adatvédelem | Teljesítve | core90 / core90b |
| 8 | Mentő és tűzoltó (fiktív, fizikai rész adapterrel) | Teljesítve | core90b: mentő, tűzoltó |
| 9 | Business 2.0 (telephely … csőd) | Részben | A telephely, a bérszámfejtés, az adó és a cégeladás a meglévő funkció. Az új funkciók teszteltek. Korlát: a keretszerződés kiszállítása vezetői művelet, nem kamionos fuvar. |
| 9 | Konfigurálható, keresletvezérelt NPC-generátor, ellenőrizhető forrással, pénzteremtés nélkül; szabad árazás a szabályokon belül | Teljesítve | core90: a pénzmennyiség változatlan; szimuláció: fedezetlen kibocsátás 0 |
| 10 | Játékos, cégvezető, telefon és tulajdonos felület; érzékeny módosítás naplózva; szakmánként modulazonosító, dokumentáció, konfiguráció, jogosultság, adapterinterfész | Teljesítve | `wf.js`; böngészős elfogadás 18/18; WebKit 23/23; `docs/modulok/nemesis-wf-*.md` (36 + 3) |
| 10 | A munkahelyek a térképen (tulajdonosi felület) | Részben | A munkahely a meglévő térképi helyszín és telephely (térképszerkesztő); külön munkahelytérkép-nézet nincs |
| 11 | A 249 teszt + szakmánkénti funkcionális, biztonsági, jogosultsági tesztek; a felsorolt visszaélések | Teljesítve | `TESZTJELENTES_9.0.md` |
| 11 | 14 lépéses elfogadási folyamat | Teljesítve | core90 utolsó teszt, újraindítással |
| 11 | 30 napos szimuláció ≥300 karakterrel (civil, üzleti, állami, bűnözői; kibocsátás, infláció, készletek) | Teljesítve | `GAZDASAGI_SZIMULACIO_9.0.md` (315 karakter); fedezetlen kibocsátás 0; egyensúlyi jelzés: darabbéres szakmák alulfizetettek |
| 11 | 10 perces, 300 felhasználós terhelés: nem pénzügyi p95 < 300 ms, pénzügyi p95 < 1000 ms | **Nem teljesült** | nem pénzügyi p95 478 ms, pénzügyi p95 1166 ms (2 vCPU, minden komponens egy gépen) – `TELJESITMENY_9.0.md` |
| 11 | 0 elveszett tranzakció, 0 duplikáció, hibátlan főkönyv | Teljesítve | 0 / 23 353; 716 / 716 kettős kérés ugyanarra a tételre; 548 614 tétel ellenőrizve. Az első futás egy jegyduplikációt talált, ezt javítottuk. |
| 12 | ZIP, 8.1 jelentés, dokumentáció, modul-dokumentáció, migráció, tesztjelentés, szimuláció, teljesítmény, biztonság, megfelelőség, ismert hibák, adapterlista, FiveM terv | Teljesítve | `docs/` |
| 12 | Docker, LiveKit, ClamAV, push, böngészőkompatibilitás, célgépes terhelés, külső audit | Nyitott feltétel | `ISMERT_HIBAK_9.0.md` A-pontok |
| 12 | A CORE 10.0 és a FiveM adapter fejlesztése nem kezdődött el | Teljesítve | csak terv: `FIVEM_MEGVALOSITHATOSAG.md` |
