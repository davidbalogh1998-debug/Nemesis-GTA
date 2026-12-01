# Ismert hibák és korlátok – CORE 9.5 FiveM PREVIEW

> Nem éles rendszer. A 9.0 A-pontjai (Docker, LiveKit, GTA VI adapter, ClamAV, push, böngészők, audit, terhelési célok, gazdasági alapértékek) változatlanul nyitottak.

## A. A 9.5 legfontosabb korlátja
1. **Valódi FiveM-teszt nem futott.** Az FXServer itt nem tölthető le (403), GTA V kliens nincs. Minden FiveM-funkció csak API-teszttel, Lua-harnesszel és böngészős NUI-előnézettel ellenőrzött. Lásd [`FIVEM_FUNKCIOLISTA_9.5.md`](FIVEM_FUNKCIOLISTA_9.5.md) – a helyi tesztet a tulajdonos végzi.
2. **Kliensoldali Lua nem futott** sehol (natívok: spawn, marker, blip, NUI-fókusz, járműbe ültetés). Lefordul, de viselkedése ellenőrizetlen.
3. **GTA V-koordináták kalibrálandók** (közösségi referenciapontok). Ha egy pont épületben van, a művelet nem teljesíthető → `/nmpos` + `FIVEM_CATALOG_FILE`.

## B. Funkcionális korlátok
1. Megjelenés: a karaktermodell fix GTA-alapmodell (nem / férfi); nincs ruházat- és arcszerkesztő.
2. Magyar rendőrségi fényezés, logó, textúra nincs (licencelt / saját eszköz nélkül): fehér–kék alapszín, „RENDOR” rendszám, magyar blipnév.
3. A munkajármű (taxi, teherautó, rendőrautó) nem kerül tulajdonba, a NEMESIS-járműnyilvántartásban nem szerepel.
4. Teszt-üzemanyag: csak szint + fizetés; a kanna és a vontatás nincs bekötve; a munkajárművek üzemanyaga nincs mérve. Nem végleges járműrendszer.
5. A taxi NPC-utas tesztprofil (`test_only`), a seed csak a tesztadatbázisban kapcsolja be. Játékos–játékos taxirendelés a weben van, a FiveM-ben nincs külön felülete.
6. Kamion: pótkocsi nincs; a rakomány virtuális.
7. Fiktív esemény: csak a BOLTRABLAS (kódfejtő); a többi esemény FiveM-felülete hiányzik.
8. Rendőrség: igazoltatás, elfogás, elengedés, bírság. Motozás, előállítás, őrizet, bilincs-eszköz és MDT a weben.
9. Bérfizetés a FiveM-ben nincs: a cégvezető a weben indítja (a meglévő bérszámfejtés).
10. Telefon: hívás, hangüzenet nincs; csak üzenetek, mobilbank, munka, járművek.
11. Az elfogott állapot csak irányítás-korlátozás a kliensen; nem kikényszerített (lásd biztonsági jelentés).
12. A harness a játékbeli időt és az utazási időt SQL-lel „tekeri” – ez a valódi időzítést nem méri.

## C. Gazdaság
- A javasolt profil nem végleges; a szakmunka (közút) 1397/óra a sáv alatt; a bűnözés még minden mért esetben veszteséges; az induló támogatásból autó nem vehető. Lásd [`GAZDASAGI_SZIMULACIO_9.5.md`](GAZDASAGI_SZIMULACIO_9.5.md).

## D. A 9.5 közben talált és javított hibák
| Hiba | Javítás |
|---|---|
| Párhuzamos munkamenet jelzése a tranzakción belül holtpontra futott | a jelzés a tranzakció után |
| Teli tank kerekítés miatt 99,9% | a teljes tank pontosan 100% |
| Rendőr újracsatlakozás szolgálatban: „Már szolgálatban vagy” → nem kapott riasztást | az ALREADY_ON_DUTY szolgálatnak számít |
| Fiktív esemény: a kassza után a menekülési lépés nem jelent meg | `crime.view` művelet |
| NUI: a menü és a telefon fedte egymást | a menü bal oldalra került |
| `.gitignore` kizárta a bridge szerverszkriptjeit | csak a gyökér `server/` |
| `JobEngine.bonus`, `JobEngine.create`: idempotencia-ellenőrzés zár nélkül | zár előtte (9.1-audit) |
