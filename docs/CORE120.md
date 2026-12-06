# NEMESIS CORE 12.0 – Hungarian World (áttekintés)

Ág: `core-12.0-dev` (a 11.0-ból indul; a 11.0 és a korábbi ágak érintetlenek). **Nem éles üzemre kész.**

## Mi készült el

| Terület | Tartalom | Hol |
|---|---|---|
| CORE 11.1 | márkacsere (ZENGO, VARKONY), `javasolt-12.0` tesztprofil, fejlesztői pénz éles DB-ből kizárva, teljesítményvizsgálat | `CORE111_JAVITASI_JELENTES.md`, `TELJESITMENY_12.0.md` |
| Helyszínrendszer | 25 helyszíntípus, 1547 helyszín a **meglévő** magyar térképből (átnevezés nélkül), egyedi `HW-…` azonosító, ellenőrzött eredeti név csak forrással (52), virtuális irányítószám és cím, koordináta, platformállapot; a FiveM (Los Santos) leképezés külön táblában | `migrations/0045`, `0046`, `world_places`, `world_platform_map` |
| Intézmények | 19 fiktív intézményi arculat: logó, épületfelirat, bejárati/nyitvatartási/útbaigazító/információs tábla, térképikon, kapcsolódó NEMESIS-szolgáltatás | `world-hu/institutions`, `UZLET_MARKAKATALOGUS_12.0.md` |
| Üzletek, márkák | 40 márka 25 kategóriában: név, logó, színek, felirat, térképikon, 22 reklámgrafika; cégek saját arculata moderációval | `world-hu/brands`, `world-hu/ads` |
| Közlekedési grafika | 31 közlekedési tábla, 8 utcanév- és 7 házszámtábla, 44 térképikon | `world-hu/traffic`, `street`, `icons` |
| Reklámmotor | 9 felülettípus, 33 felület; kampány: hirdető, grafika, hely, időszak, NFt-díj a főkönyvön, jóváhagyás, moderáció, napló; átfedés-tilalom; lejárat | `world.service.ts`, `REKLAMGRAFIKAK_12.0.md` |
| Épületkatalógus | 72 épület, 103 bejárat, 90 interakciós pont; nyitvatartás, hozzáférés, szolgáltatások a **meglévő** modulokra (bank, tankolás, szerviz, LIFE, MDT, valós készletű üzlet) | `MAGYAR_EPULETKATALOGUS_12.0.md` |
| Világszerkesztő | Owner: rétegek a meglévő térképen, kereső, szűrő, koordinátaszerkesztés, előnézet, verziók, visszaállítás, import/export, publikálás előtti ellenőrzés, jogosultságok, napló, reklám- és arculat-moderálás | web `world.js`, `/api/owner/world/*` |
| Grafika | 254 nyilvántartott eszköz, szerkeszthető SVG + PNG; 33 futásidejű FiveM-textúra; konverziós munkafolyamat 1 festésre + 1 egyenruhára DDS-ig | `GRAFIKAI_FORRASOK_12.0.md`, `HU_TELEPITES_12.0.md` 7. |
| FiveM-demó | `[nemesis-world]`: blipek, interakció (szerveroldali ellenőrzéssel), táblák és reklámok textúrázott jelölőkkel, csak-fejlesztői demó | `FIVEM_VILAG_ERFORRASOK_12.0.md` |

## Ami NEM készült el / nem állítható

- Valódi FiveM-kliens nem futott: a demó **nem** működő, játszható magyar város. A FiveM-koordináták nem ellenőrzöttek.
- YTD/YDR nem készült (BLOCKED_BY_TOOLS); GTA VI integráció nincs (BLOCKED_BY_GTA_VI).
- A márkanevek jogi ellenőrzése nyitott.
- Docker, LiveKit, ClamAV, push, böngésző-kompatibilitás, célgépes terhelés, külső audit – nyitott.

## Dokumentumok

`CORE111_JAVITASI_JELENTES.md` · `MAGYAR_EPULETKATALOGUS_12.0.md` · `UZLET_MARKAKATALOGUS_12.0.md` · `GRAFIKAI_FORRASOK_12.0.md` · `REKLAMGRAFIKAK_12.0.md` · `KOZLEKEDESI_TABLAK_12.0.md` · `FIVEM_VILAG_ERFORRASOK_12.0.md` · `world-hu/LICENCEK.md` · `HU_TELEPITES_12.0.md` · `TESZTJELENTES_12.0.md` · `TELJESITMENY_12.0.md` · `BIZTONSAGI_JELENTES_12.0.md` · `ISMERT_HIBAK_12.0.md` · `MEGFELELESI_TABLA_12.0.md` · `FIVEM_KLIENS_TESZTLISTA_12.0.md` · `GTA6_TOVABBI_FELADATOK_12.0.md`

A CORE 13.0 fejlesztése nem kezdődött el.
