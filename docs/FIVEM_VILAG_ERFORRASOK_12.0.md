# FiveM-erőforráscsomagok – CORE 12.0 (Hungarian World 1.0)
> Generált dokumentum (`world-hu/tools/gen_docs.py`) a tényleges adatfájlokból. Minden név fiktív munkanév; a jogi ellenőrzés nyitott. A képek webes előnézetek, **nem játékbeli képernyőképek**.

**Állapot: STATICALLY_VALIDATED. Valódi FiveM-kliensben NEM futott.** A koordináták a GTA V térképre vonatkoznak (fejlesztői tesztplatform), `verified=false`. Ez nem játszható magyar város.

| Erőforrás | Feladat |
|---|---|
| `nemesis-world` | Blipek a publikált világverzióból (`hu.world`), interakció G gombbal → szerveroldali `hu.world.use` (≤ 8 m távolság-ellenőrzés, jogosultság, nyitvatartás) → a meglévő modul eseménye (`nemesis:interact`). |
| `nemesis-world-signs` | Futásidejű textúrák (runtime TXD) 33 power-of-two PNG-ből, `DrawMarker` 9-es típusú textúrázott lapok: 11 tábla, 3 reklámfelület; élő, jóváhagyott hirdetések `hu.world.ads`-ból; letiltott eszköz nem jelenik meg (`IsAssetEnabled`). |
| `nemesis-hu-demo` | Csak fejlesztői: `nemesis_env=development` és `nemesis_hu_demo=true` convar nélkül nem indul. Parancsok: `/magyarvaros`, `/mv N`, `/nmpos` (kalibráció). |

## Demóterület (Los Santos, Mission Row környéke)

Rendőrkapitányság (RENDORSEG), bank (BANK_LEGIO), benzinkút (KUT_GROVE), élelmiszerbolt – Sarki Kamra (ABC_INNOCENCE), taxitelep (TAXI_TELEP), 5 utcanév-tábla, 3 reklámfelület; magyar rendőrautó-festés és egyenruha-elemek a 11.0-s `[nemesis-assets]` csomagból (DDS-ig; YTD BLOCKED_BY_TOOLS).

## Statikus ellenőrzés

`python3 assets-hu/tools/validate_fivem.py` – 141/141 (a `[nemesis-assets]` 108 és a `[nemesis-world]` 33 ellenőrzése: Lua-szintaxis (lupa), fxmanifest-fájllista, textúra power-of-two, nincs GTA VI / valódi pénzes szöveg, a demó csak fejlesztői).
