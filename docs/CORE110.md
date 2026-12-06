# NEMESIS CORE 11.0 – Hungarian Assets (fejlesztői kiadás, `core-11.0-dev`)

> **Nem éles kiadás.** Valódi FiveM-kliensben semmi nincs kipróbálva; a látványtervek nem játékbeli képernyőképek. A CORE 12.0 (épületmagyarosítás) nem kezdődött el.

## Mi készült el
| Terület | Tartalom | Dokumentum |
|---|---|---|
| CORE 10.1 javítás | értékarányos KGFB + 3 casco-csomag + bonus-malus; bányászat: regenerációs szorzó, változó hozam, 3 új lelőhely, keresletalapú felvásárlás, arányos üzemköltség; teljesítmény (tranzakciótörténet, kutak, trigram-indexek); javasolt-10.1 profil elkülönített környezetben alkalmazva | `CORE101_JAVITASI_JELENTES.md` |
| Márkák | 8 fiktív márka logóval, arculattal, kereskedési megjelenéssel; Csepel/Rába nevek lecserélve, kódok/tulajdon/szerződések változatlanok; webes névütközés-előkeresés | `MAGYAR_JARMUKATALOGUS_11.0.md` |
| Civil csomag | 47 típus (45 civil, 10 szegmens + 2 teher), mind ellenőrzött GTA V alapmodellre leképezve, magyar adatlappal | ugyanott |
| Szolgálati járművek | 24 (rendőrség 6, mentő 4, tűzoltó 3, közösségi közlekedés 4, civil szolgáltatók 7); 7 fiktív intézményi arculat; egységazonosítók; használat csak szolgálatban lévő tagnak | ugyanott |
| Rendszám 2.0 | 16 sablon (+REGI, EGYEDI, CEGES); központi nyilvántartás adatbázis-őrrel; csere / elveszett / egyedi rendszám digitális kérelemmel; FiveM futásidejű textúracsere | `HU_TELEPITES_11.0.md` |
| Egyenruha és munkaruha | 17 tétel; rang-, szerződés- és fogvatartotti jogosultság szerveroldalon; tervlapok; hiányzó ruhadarab-azonosítók pontosan jelölve | `HU_TELEPITES_11.0.md` 6. |
| Asset Engine | `asset_registry`, manifest (81 eszköz, 3,24 MB), SHA-256, verzió, licenc, függőség, automatikus letiltás, tulajdonosi engedélyezés indoklással | `assets-hu/LICENCEK.md` |
| FiveM | 12 erőforrás `[nemesis-assets]` alatt (11 kért + fejlesztői showroom), 71/71 statikus ellenőrzés | `HU_TELEPITES_11.0.md` |
| Web | „Magyar katalógus” oldal valódi grafikákkal; tulajdonosi „Magyarosítás” fül; Rendszámügy | `TESZTJELENTES_11.0.md` |

## Állapotjelölések (minden eszköznél a manifestben)
| Csoport | Jelölés |
|---|---|
| Márkalogók, emblémák | SOURCE_READY |
| Rendszámok (6 FiveM-slot) | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| Járműfestések, egyenruhák | CONCEPT_ONLY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| FiveM-erőforrások | STATICALLY_VALIDATED (+ GAME_ASSET_READY a lokalizációnál és rendszámnál; + BLOCKED_BY_TOOLS a ruházatnál) |
| **FIVEM_CLIENT_TESTED** | **egyik sem** |

## Migrációk
`0040` gazdaság (casco, lelőhelyek, nyersanyagok, RAW_SUPPLY) · `0041` teljesítményindexek (pg_trgm) · `0042` magyar eszközök (márkák, intézmények, rendszám-nyilvántartás, eszköznyilvántartás, ruházati jogosultságok) · `0043` névütközés-jegyzetek. Korábbi migráció nem módosult.

## Dokumentumok
`CORE101_JAVITASI_JELENTES.md` · `MAGYAR_JARMUKATALOGUS_11.0.md` · `HU_TELEPITES_11.0.md` · `TESZTJELENTES_11.0.md` · `TELJESITMENY_11.0.md` · `ISMERT_HIBAK_11.0.md` · `GTA6_TOVABBI_FELADATOK_11.0.md` · `assets-hu/LICENCEK.md` · `assets-hu/manifest.json`

## Továbbra is nyitott
Docker, LiveKit, ClamAV, push, böngészőkompatibilitás, célgépes terhelés, külső audit, valódi FiveM-kliens.
