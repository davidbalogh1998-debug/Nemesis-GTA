# Grafikai források – CORE 12.0
> Generált dokumentum (`world-hu/tools/gen_docs.py`) a tényleges adatfájlokból. Minden név fiktív munkanév; a jogi ellenőrzés nyitott. A képek webes előnézetek, **nem játékbeli képernyőképek**.

Összesen **254** nyilvántartott eszköz (23.88 MB). Minden eszköz szerkeszthető SVG-forrással, PNG-előnézettel, és ahol a játékban kell, power-of-two textúraforrással (PNG; egyes eszközöknél DDS).

## Követelmény szerinti darabszám

| Csoport | Követelmény | Leszállítva |
|---|---:|---:|
| Intézményi grafika (logó + felirat + táblakészlet) | ≥ 25 | 57 |
| Üzleti felirat | ≥ 40 | 40 |
| Közlekedési grafika | ≥ 30 | 31 |
| Reklámgrafika | ≥ 20 | 22 |
| Utcanév- és házszámtábla | ≥ 15 | 15 |
| Térképikon | ≥ 20 | 44 |

Az intézményi táblakészletek eszközönként 4 táblát tartalmaznak (bejárat, nyitvatartás, útbaigazító, információ): 19 × 4 = 76 tábla + 19 logó + 19 épületfelirat.

## Állapotjelölések

- `SOURCE_READY` – szerkeszthető forrás + előnézet kész.
- `GAME_ASSET_READY` + `STATICALLY_VALIDATED` – a FiveM-erőforrásban futásidejű textúraként szerepel, és a statikus ellenőrzés átment (fájl létezik, power-of-two, fxmanifestben listázva).
- `BLOCKED_BY_TOOLS` – YTD/YDR csomagoláshoz CodeWalker/OpenIV kell, ami itt nem futtatható (nincs Windows/.NET/Wine); hamis YTD nem készült.
- `BLOCKED_BY_GTA_VI` – nincs hivatalos GTA VI eszköz vagy azonosító.
- `FIVEM_CLIENT_TESTED` – **egyetlen eszköznél sem** (valódi kliens nem futott).

## AD_GRAPHIC (22)

| Azonosító | Megnevezés | Fájlok | Állapot |
|---|---|---|---|
| `HW-AD-SARKI_KAMRA` | Sarki Kamra – reklámgrafika (1024×512) | reklam.svg, reklam.png, reklam.dds | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-PAJTA_ABC` | Pajta ABC – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-NAGYKOSAR` | Nagykosár – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-TARHAZ_PIAC` | Tárház Piac – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-PIPACS_TRAFIK` | Pipacs Trafik – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-PANNON_PETROL` | Pannon Petrol – reklámgrafika (1024×512) | reklam.svg, reklam.png, reklam.dds | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-ALFOLD_ENERGIA` | Alföld Energia – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-ARAMKOR_TOLTO` | Áramkör Töltő – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-KAMILLA_PATIKA` | Kamilla Patika – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-ZSALYA_GYOGYSZERTAR` | Zsálya Gyógyszertár – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-SZOTTES_DIVAT` | Szőttes Divat – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-BARSONY_DIVATHAZ` | Bársony Divatház – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-KOCKAS_ABROSZ` | Kockás Abrosz Vendéglő – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-DUNA_TERASZ` | Duna Terasz Étterem – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-KIFLI_KALACS` | Kifli & Kalács – reklámgrafika (1024×512) | reklam.svg, reklam.png, reklam.dds | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-MORZSA_PEKSEG` | Morzsa Pékség – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-PRESSZO_HOLD` | Presszó Hold – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-ZACC_KAVEZO` | Zacc Kávézó – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-LANGOS_EXPRESSZ` | Lángos Expressz – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-GYORS_GULYAS` | Gyors Gulyás – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-PANNON_AUTOHAZ` | Pannon Autóház – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-AD-KILOMETER_HASZNALT` | Kilométer Használtautó – reklámgrafika (1024×512) | reklam.svg, reklam.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |

## BRAND_LOGO (40)

| Azonosító | Megnevezés | Fájlok | Állapot |
|---|---|---|---|
| `HW-BRAND-SARKI_KAMRA-LOGO` | Sarki Kamra – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-PAJTA_ABC-LOGO` | Pajta ABC – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-NAGYKOSAR-LOGO` | Nagykosár – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-TARHAZ_PIAC-LOGO` | Tárház Piac – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-PIPACS_TRAFIK-LOGO` | Pipacs Trafik – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-PANNON_PETROL-LOGO` | Pannon Petrol – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-ALFOLD_ENERGIA-LOGO` | Alföld Energia – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-ARAMKOR_TOLTO-LOGO` | Áramkör Töltő – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-KAMILLA_PATIKA-LOGO` | Kamilla Patika – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-ZSALYA_GYOGYSZERTAR-LOGO` | Zsálya Gyógyszertár – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-SZOTTES_DIVAT-LOGO` | Szőttes Divat – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-BARSONY_DIVATHAZ-LOGO` | Bársony Divatház – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-KOCKAS_ABROSZ-LOGO` | Kockás Abrosz Vendéglő – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-DUNA_TERASZ-LOGO` | Duna Terasz Étterem – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-KIFLI_KALACS-LOGO` | Kifli & Kalács – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-MORZSA_PEKSEG-LOGO` | Morzsa Pékség – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-PRESSZO_HOLD-LOGO` | Presszó Hold – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-ZACC_KAVEZO-LOGO` | Zacc Kávézó – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-LANGOS_EXPRESSZ-LOGO` | Lángos Expressz – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-GYORS_GULYAS-LOGO` | Gyors Gulyás – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-PANNON_AUTOHAZ-LOGO` | Pannon Autóház – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-KILOMETER_HASZNALT-LOGO` | Kilométer Használtautó – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-CSAVARKULCS_SZERVIZ-LOGO` | Csavarkulcs Szerviz – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-FEKPOFA_MUHELY-LOGO` | Fékpofa Műhely – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-HABZO_AUTOMOSO-LOGO` | Habzó Autómosó – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-TEGLATAR-LOGO` | Tégla-Tár Építőanyag – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-EZERMESTER-LOGO` | Ezermester Áruház – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-NEMESIS_NEMZETI_BANK-LOGO` | Nemesis Nemzeti Bank – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-GARAS_TAKAREK-LOGO` | Garas Takarék – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-VEDOHALO-LOGO` | Védőháló Biztosító – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-KULCSLYUK-LOGO` | Kulcslyuk Ingatlan – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-POSTAGALAMB-LOGO` | Postagalamb Futár – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-ALFOLD_FUVAR-LOGO` | Alföld Fuvar – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-SZEKER_LOGISZTIKA-LOGO` | Szekér Logisztika – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-HIDFO_SZALLO-LOGO` | Hídfő Szálló – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-DUNAKAVICS_HOTEL-LOGO` | Dunakavics Hotel – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-ROMKERT-LOGO` | Romkert Klub – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-NEONBARKA-LOGO` | Neonbárka – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-VASAKARAT-LOGO` | Vasakarat Edzőterem – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-BRAND-LENDULET_FITNESS-LOGO` | Lendület Fitness – logó | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |

## BUSINESS_SIGN (40)

| Azonosító | Megnevezés | Fájlok | Állapot |
|---|---|---|---|
| `HW-BRAND-SARKI_KAMRA-FELIRAT` | Sarki Kamra – homlokzati felirat (Élelmiszerbolt) | felirat.svg, felirat.png, felirat.dds | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-BRAND-PAJTA_ABC-FELIRAT` | Pajta ABC – homlokzati felirat (Élelmiszerbolt) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-NAGYKOSAR-FELIRAT` | Nagykosár – homlokzati felirat (Szupermarket) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-TARHAZ_PIAC-FELIRAT` | Tárház Piac – homlokzati felirat (Szupermarket) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-PIPACS_TRAFIK-FELIRAT` | Pipacs Trafik – homlokzati felirat (Dohánybolt) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-PANNON_PETROL-FELIRAT` | Pannon Petrol – homlokzati felirat (Benzinkút) | felirat.svg, felirat.png, felirat.dds | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-BRAND-ALFOLD_ENERGIA-FELIRAT` | Alföld Energia – homlokzati felirat (Benzinkút) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-ARAMKOR_TOLTO-FELIRAT` | Áramkör Töltő – homlokzati felirat (Elektromos töltőállomás) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-KAMILLA_PATIKA-FELIRAT` | Kamilla Patika – homlokzati felirat (Gyógyszertár) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-ZSALYA_GYOGYSZERTAR-FELIRAT` | Zsálya Gyógyszertár – homlokzati felirat (Gyógyszertár) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-SZOTTES_DIVAT-FELIRAT` | Szőttes Divat – homlokzati felirat (Ruhabolt) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-BARSONY_DIVATHAZ-FELIRAT` | Bársony Divatház – homlokzati felirat (Ruhabolt) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-KOCKAS_ABROSZ-FELIRAT` | Kockás Abrosz Vendéglő – homlokzati felirat (Étterem) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-DUNA_TERASZ-FELIRAT` | Duna Terasz Étterem – homlokzati felirat (Étterem) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-KIFLI_KALACS-FELIRAT` | Kifli & Kalács – homlokzati felirat (Pékség) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-MORZSA_PEKSEG-FELIRAT` | Morzsa Pékség – homlokzati felirat (Pékség) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-PRESSZO_HOLD-FELIRAT` | Presszó Hold – homlokzati felirat (Kávézó) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-ZACC_KAVEZO-FELIRAT` | Zacc Kávézó – homlokzati felirat (Kávézó) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-LANGOS_EXPRESSZ-FELIRAT` | Lángos Expressz – homlokzati felirat (Gyorsétterem) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-GYORS_GULYAS-FELIRAT` | Gyors Gulyás – homlokzati felirat (Gyorsétterem) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-PANNON_AUTOHAZ-FELIRAT` | Pannon Autóház – homlokzati felirat (Autókereskedés) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-KILOMETER_HASZNALT-FELIRAT` | Kilométer Használtautó – homlokzati felirat (Használtautó-kereskedés) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-CSAVARKULCS_SZERVIZ-FELIRAT` | Csavarkulcs Szerviz – homlokzati felirat (Autószerviz) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-FEKPOFA_MUHELY-FELIRAT` | Fékpofa Műhely – homlokzati felirat (Autószerviz) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-HABZO_AUTOMOSO-FELIRAT` | Habzó Autómosó – homlokzati felirat (Autómosó) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-TEGLATAR-FELIRAT` | Tégla-Tár Építőanyag – homlokzati felirat (Építőanyag-kereskedés) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-EZERMESTER-FELIRAT` | Ezermester Áruház – homlokzati felirat (Barkácsbolt) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-NEMESIS_NEMZETI_BANK-FELIRAT` | Nemesis Nemzeti Bank – homlokzati felirat (Bankfiók) | felirat.svg, felirat.png, felirat.dds | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-BRAND-GARAS_TAKAREK-FELIRAT` | Garas Takarék – homlokzati felirat (Bankfiók) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-VEDOHALO-FELIRAT` | Védőháló Biztosító – homlokzati felirat (Biztosító) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-KULCSLYUK-FELIRAT` | Kulcslyuk Ingatlan – homlokzati felirat (Ingatlaniroda) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-POSTAGALAMB-FELIRAT` | Postagalamb Futár – homlokzati felirat (Futárszolgálat) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-ALFOLD_FUVAR-FELIRAT` | Alföld Fuvar – homlokzati felirat (Fuvarozócég) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-SZEKER_LOGISZTIKA-FELIRAT` | Szekér Logisztika – homlokzati felirat (Fuvarozócég) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-HIDFO_SZALLO-FELIRAT` | Hídfő Szálló – homlokzati felirat (Szálloda) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-DUNAKAVICS_HOTEL-FELIRAT` | Dunakavics Hotel – homlokzati felirat (Szálloda) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-ROMKERT-FELIRAT` | Romkert Klub – homlokzati felirat (Szórakozóhely) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-NEONBARKA-FELIRAT` | Neonbárka – homlokzati felirat (Szórakozóhely) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-VASAKARAT-FELIRAT` | Vasakarat Edzőterem – homlokzati felirat (Edzőterem) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-BRAND-LENDULET_FITNESS-FELIRAT` | Lendület Fitness – homlokzati felirat (Edzőterem) | felirat.svg, felirat.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |

## CONVERSION (2)

| Azonosító | Megnevezés | Fájlok | Állapot |
|---|---|---|---|
| `HW-CONV-LIVERY_RENDOR_JAROR` | Konverziós munkafolyamat: LIVERY_RENDOR_JAROR (matrica-lap → PNG → DDS DXT5; YTD: külső eszköz) | matricalap.svg, matricalap_2048.png, matricalap_2048_dxt5.dds, pipeline.json | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-CONV-UNIFORM_EGYENRUHA_RENDOR` | Konverziós munkafolyamat: UNIFORM_EGYENRUHA_RENDOR (matrica-lap → PNG → DDS DXT5; YTD: külső eszköz) | matricalap.svg, matricalap_1024.png, matricalap_1024_dxt5.dds, pipeline.json | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |

## FIVEM_RESOURCE (3)

| Azonosító | Megnevezés | Fájlok | Állapot |
|---|---|---|---|
| `HW-FIVEM-NEMESIS-HU-DEMO` | FiveM resource: nemesis-hu-demo | client.lua, config.lua, fxmanifest.lua, server.lua | STATICALLY_VALIDATED |
| `HW-FIVEM-NEMESIS-WORLD` | FiveM resource: nemesis-world | client.lua, fxmanifest.lua, shared.lua | STATICALLY_VALIDATED |
| `HW-FIVEM-NEMESIS-WORLD-SIGNS` | FiveM resource: nemesis-world-signs | client.lua, config.lua, fxmanifest.lua, ad_alfold_energia.png, ad_aramkor_tolto.png, ad_barsony_divathaz.png, ad_duna_terasz.png, ad_gyors_gulyas.png, ad_kamilla_patika.png, ad_kifli_kalacs.png, ad_kilometer_hasznalt.png, ad_kockas_abrosz.png, ad_langos_expressz.png, ad_morzsa_pekseg.png, ad_nagykosar.png, ad_pajta_abc.png, ad_pannon_autohaz.png, ad_pannon_petrol.png, ad_pipacs_trafik.png, ad_presszo_hold.png, ad_sarki_kamra.png, ad_szottes_divat.png, ad_tarhaz_piac.png, ad_zacc_kavezo.png, ad_zsalya_gyogyszertar.png, nnb_felirat.png, nrk_homlokzat.png, pannon_felirat.png, sarki_felirat.png, sebesseg_50.png, taxiallomas.png, telepules_budapest.png, utca_andrassy_ut.png, utca_kossuth_lajos_utca.png, utca_rakoczi_ferenc_utca.png, utca_szabadsag_ter.png | GAME_ASSET_READY, STATICALLY_VALIDATED |

## INSTITUTION_LOGO (19)

| Azonosító | Megnevezés | Fájlok | Állapot |
|---|---|---|---|
| `HW-INST-NRK-LOGO` | Nemesis Rendőrkapitányság – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NBE-LOGO` | Nemesis Bevetési Egység – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NMA-LOGO` | Nemesis Mentőállomás – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NVK-LOGO` | Nemesis Városi Kórház – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-SBO-LOGO` | Sürgősségi Betegellátó Osztály – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NTP-LOGO` | Nemesis Tűzoltóság – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NTSZ-LOGO` | Nemesis Törvényszék – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NFU-LOGO` | Nemesis Főügyészség – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NBVI-LOGO` | Nemesis Büntetés-végrehajtási Intézet – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NKA-LOGO` | Nemesis Kormányablak – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NVH-LOGO` | Nemesis Városháza – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NKO-LOGO` | Kerületi Önkormányzat – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NAH-LOGO` | Nemesis Adóhatóság – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NKB-LOGO` | Nemesis Központi Bank – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NAS-LOGO` | Nemesis Autósiskola – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NRA-LOGO` | Nemesis Rendőrakadémia – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NSZK-LOGO` | Nemesis Szakképző Központ – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NKH-LOGO` | Nemesis Közlekedési Hatóság – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-INST-NKK-LOGO` | Nemesis Közútkezelő – logó (fiktív) | logo.svg, logo.png | SOURCE_READY, BLOCKED_BY_GTA_VI |

## INSTITUTION_SIGN (19)

| Azonosító | Megnevezés | Fájlok | Állapot |
|---|---|---|---|
| `HW-INST-NRK-HOMLOKZAT` | Nemesis Rendőrkapitányság – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-INST-NBE-HOMLOKZAT` | Nemesis Bevetési Egység – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NMA-HOMLOKZAT` | Nemesis Mentőállomás – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NVK-HOMLOKZAT` | Nemesis Városi Kórház – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-SBO-HOMLOKZAT` | Sürgősségi Betegellátó Osztály – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NTP-HOMLOKZAT` | Nemesis Tűzoltóság – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NTSZ-HOMLOKZAT` | Nemesis Törvényszék – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NFU-HOMLOKZAT` | Nemesis Főügyészség – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NBVI-HOMLOKZAT` | Nemesis Büntetés-végrehajtási Intézet – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NKA-HOMLOKZAT` | Nemesis Kormányablak – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NVH-HOMLOKZAT` | Nemesis Városháza – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NKO-HOMLOKZAT` | Kerületi Önkormányzat – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NAH-HOMLOKZAT` | Nemesis Adóhatóság – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NKB-HOMLOKZAT` | Nemesis Központi Bank – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NAS-HOMLOKZAT` | Nemesis Autósiskola – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NRA-HOMLOKZAT` | Nemesis Rendőrakadémia – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NSZK-HOMLOKZAT` | Nemesis Szakképző Központ – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NKH-HOMLOKZAT` | Nemesis Közlekedési Hatóság – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NKK-HOMLOKZAT` | Nemesis Közútkezelő – épületfelirat (1024×256 textúraforrás) | homlokzat.svg, homlokzat.png, homlokzat.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |

## INSTITUTION_SIGNSET (19)

| Azonosító | Megnevezés | Fájlok | Állapot |
|---|---|---|---|
| `HW-INST-NRK-TABLAK` | Nemesis Rendőrkapitányság – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NBE-TABLAK` | Nemesis Bevetési Egység – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NMA-TABLAK` | Nemesis Mentőállomás – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NVK-TABLAK` | Nemesis Városi Kórház – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-SBO-TABLAK` | Sürgősségi Betegellátó Osztály – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NTP-TABLAK` | Nemesis Tűzoltóság – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NTSZ-TABLAK` | Nemesis Törvényszék – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NFU-TABLAK` | Nemesis Főügyészség – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NBVI-TABLAK` | Nemesis Büntetés-végrehajtási Intézet – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NKA-TABLAK` | Nemesis Kormányablak – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NVH-TABLAK` | Nemesis Városháza – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NKO-TABLAK` | Kerületi Önkormányzat – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NAH-TABLAK` | Nemesis Adóhatóság – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NKB-TABLAK` | Nemesis Központi Bank – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NAS-TABLAK` | Nemesis Autósiskola – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NRA-TABLAK` | Nemesis Rendőrakadémia – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NSZK-TABLAK` | Nemesis Szakképző Központ – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NKH-TABLAK` | Nemesis Közlekedési Hatóság – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-INST-NKK-TABLAK` | Nemesis Közútkezelő – bejárati, nyitvatartási, útbaigazító és információs tábla | bejarat.png, bejarat.svg, informacio.png, informacio.svg, nyitvatartas.png, nyitvatartas.svg, utbaigazito.png, utbaigazito.svg | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |

## MAP_ICON (44)

| Azonosító | Megnevezés | Fájlok | Állapot |
|---|---|---|---|
| `HW-IKON-RENDORKAPITANYSAG` | Térképi ikon: rendorkapitanysag | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-KULONLEGES_EGYSEG` | Térképi ikon: kulonleges egyseg | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-MENTOALLOMAS` | Térképi ikon: mentoallomas | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-KORHAZ` | Térképi ikon: korhaz | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-SURGOSSEGI` | Térképi ikon: surgossegi | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-TUZOLTOSAG` | Térképi ikon: tuzoltosag | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-BIROSAG` | Térképi ikon: birosag | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-UGYESZSEG` | Térképi ikon: ugyeszseg | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-BV_INTEZET` | Térképi ikon: bv intezet | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-KORMANYABLAK` | Térképi ikon: kormanyablak | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-VAROSHAZA` | Térképi ikon: varoshaza | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-ONKORMANYZAT` | Térképi ikon: onkormanyzat | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-ADOHATOSAG` | Térképi ikon: adohatosag | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-KOZPONTI_BANK` | Térképi ikon: kozponti bank | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-AUTOSISKOLA` | Térképi ikon: autosiskola | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-RENDORAKADEMIA` | Térképi ikon: rendorakademia | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-SZAKKEPZO` | Térképi ikon: szakkepzo | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-KOZLEKEDESI_HATOSAG` | Térképi ikon: kozlekedesi hatosag | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-KOZUTKEZELO` | Térképi ikon: kozutkezelo | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-ELELMISZER` | Térképi ikon: Élelmiszerbolt | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-SZUPERMARKET` | Térképi ikon: Szupermarket | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-DOHANYBOLT` | Térképi ikon: Dohánybolt | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-BENZINKUT` | Térképi ikon: Benzinkút | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-EV_TOLTO` | Térképi ikon: Elektromos töltőállomás | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-GYOGYSZERTAR` | Térképi ikon: Gyógyszertár | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-RUHABOLT` | Térképi ikon: Ruhabolt | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-ETTEREM` | Térképi ikon: Étterem | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-PEKSEG` | Térképi ikon: Pékség | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-KAVEZO` | Térképi ikon: Kávézó | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-GYORSETTEREM` | Térképi ikon: Gyorsétterem | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-AUTOKERESKEDES` | Térképi ikon: Autókereskedés | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-HASZNALTAUTO` | Térképi ikon: Használtautó-kereskedés | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-AUTOSZERVIZ` | Térképi ikon: Autószerviz | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-AUTOMOSO` | Térképi ikon: Autómosó | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-EPITOANYAG` | Térképi ikon: Építőanyag-kereskedés | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-BARKACS` | Térképi ikon: Barkácsbolt | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-BANKFIOK` | Térképi ikon: Bankfiók | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-BIZTOSITO` | Térképi ikon: Biztosító | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-INGATLANIRODA` | Térképi ikon: Ingatlaniroda | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-FUTARSZOLGALAT` | Térképi ikon: Futárszolgálat | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-FUVAROZO` | Térképi ikon: Fuvarozócég | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-SZALLODA` | Térképi ikon: Szálloda | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-SZORAKOZOHELY` | Térképi ikon: Szórakozóhely | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |
| `HW-IKON-EDZOTEREM` | Térképi ikon: Edzőterem | ikon.svg, ikon.png | SOURCE_READY, BLOCKED_BY_GTA_VI |

## STREET_SIGN (15)

| Azonosító | Megnevezés | Fájlok | Állapot |
|---|---|---|---|
| `HW-STREET-UTCA_ANDRASSY_UT` | Utcanévtábla: andrassy ut | tabla.svg, tabla.png, tabla.dds | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-STREET-UTCA_KOSSUTH_LAJOS_UTCA` | Utcanévtábla: kossuth lajos utca | tabla.svg, tabla.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-STREET-UTCA_TEVE_UTCA` | Utcanévtábla: teve utca | tabla.svg, tabla.png, tabla.dds | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-STREET-UTCA_SZABADSAG_TER` | Utcanévtábla: szabadsag ter | tabla.svg, tabla.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-STREET-UTCA_RAKOCZI_FERENC_UTCA` | Utcanévtábla: rakoczi ferenc utca | tabla.svg, tabla.png | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-STREET-UTCA_VACI_UTCA` | Utcanévtábla: vaci utca | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-STREET-UTCA_BARTOK_BELA_UT` | Utcanévtábla: bartok bela ut | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-STREET-UTCA_HUNGARIA_KORUT` | Utcanévtábla: hungaria korut | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-STREET-HAZSZAM_1` | Házszámtábla: 1 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-STREET-HAZSZAM_4` | Házszámtábla: 4 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-STREET-HAZSZAM_12` | Házszámtábla: 12 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-STREET-HAZSZAM_24` | Házszámtábla: 24 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-STREET-HAZSZAM_62` | Házszámtábla: 62 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-STREET-HAZSZAM_101` | Házszámtábla: 101 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-STREET-HAZSZAM_7_A` | Házszámtábla: 7 a | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |

## TRAFFIC_SIGN (31)

| Azonosító | Megnevezés | Fájlok | Állapot |
|---|---|---|---|
| `HW-TRAFFIC-SEBESSEG_30` | Közlekedési grafika: sebesseg 30 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-SEBESSEG_50` | Közlekedési grafika: sebesseg 50 | tabla.svg, tabla.png, tabla.dds | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-SEBESSEG_70` | Közlekedési grafika: sebesseg 70 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-SEBESSEG_90` | Közlekedési grafika: sebesseg 90 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-SEBESSEG_110` | Közlekedési grafika: sebesseg 110 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-SEBESSEG_130` | Közlekedési grafika: sebesseg 130 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-PARKOLO` | Közlekedési grafika: parkolo | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-PARKOLO_ZONA_A` | Közlekedési grafika: parkolo zona a | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-PARKOLO_TAXI` | Közlekedési grafika: parkolo taxi | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-VARAKOZNI_TILOS` | Közlekedési grafika: varakozni tilos | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-TELEPULES_BUDAPEST` | Közlekedési grafika: telepules budapest | tabla.svg, tabla.png, tabla.dds | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-TELEPULES_BUDAPEST_VEGE` | Közlekedési grafika: telepules budapest vege | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-TELEPULES_GYOR` | Közlekedési grafika: telepules gyor | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-TELEPULES_SIOFOK` | Közlekedési grafika: telepules siofok | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-KERULET_V` | Közlekedési grafika: kerulet v | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-KERULET_XIII` | Közlekedési grafika: kerulet xiii | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-AUTOPALYA_M1` | Közlekedési grafika: autopalya m1 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-AUTOPALYA_M7` | Közlekedési grafika: autopalya m7 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-AUTOPALYA_M0` | Közlekedési grafika: autopalya m0 | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-IRANY_BELVAROS` | Közlekedési grafika: irany belvaros | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-IRANY_KORHAZ` | Közlekedési grafika: irany korhaz | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-IRANY_PECS` | Közlekedési grafika: irany pecs | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-BUSZMEGALLO_ANDRASSY` | Közlekedési grafika: buszmegallo andrassy | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-MENETREND_ANDRASSY` | Közlekedési grafika: menetrend andrassy | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-TAXIALLOMAS` | Közlekedési grafika: taxiallomas | tabla.svg, tabla.png, tabla.dds | SOURCE_READY, GAME_ASSET_READY, STATICALLY_VALIDATED, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-BENZINAR_PANNON` | Közlekedési grafika: benzinar pannon | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-REPTER_TERMINAL` | Közlekedési grafika: repter terminal | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-REPTER_KIJARAT` | Közlekedési grafika: repter kijarat | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-KIKOTO` | Közlekedési grafika: kikoto | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-GYALOGOS_BELVAROS` | Közlekedési grafika: gyalogos belvaros | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |
| `HW-TRAFFIC-GYALOGOS_VAR` | Közlekedési grafika: gyalogos var | tabla.svg, tabla.png | SOURCE_READY, BLOCKED_BY_TOOLS, BLOCKED_BY_GTA_VI |

## Konverziós munkafolyamat (1 festés + 1 egyenruha)

Lásd `world-hu/conversion/*/pipeline.json` és `docs/HU_TELEPITES_12.0.md` 7. fejezet. A lépések: SVG → PNG (2048/1024) → DDS DXT5 mipmapekkel (ImageMagick, fejléc ellenőrizve) – **kész**; UV-illesztés a modellre, YTD-csomagolás (CodeWalker), kliensbeli ellenőrzés – **BLOCKED_BY_TOOLS**.
