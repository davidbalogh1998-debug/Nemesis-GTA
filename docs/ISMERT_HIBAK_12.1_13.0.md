# NEMESIS CORE 12.1 / 13.0 – Ismert hibák és korlátok

Súlyosság: **akadály** = élesítés előtt kötelező; **magas / közepes / alacsony**. Ez saját összesítés, nem független audit.

## A) Telepítési akadályok (változatlanul nyitott)
| # | Tétel | Súlyosság |
|---|---|---|
| A1 | Független, külső biztonsági audit még nem történt (`FUGGETLEN_AUDIT_CSOMAG_12.1/`) | akadály |
| A2 | Valódi GTA V FiveM-kliensben semmi nincs kipróbálva (13.0 NUI, 9.5–12.0 erőforrások) – `FIVEM_ELFOGADASI_UTMUTATO_13.0.md` | akadály |
| A3 | Teljes Docker-telepítés a célgépen nincs kipróbálva; a compose még a tulajdonosi DB-felhasználót használja, Redis jelszó nélkül | akadály |
| A4 | Mentések titkosítatlanok, helyben tárolva | akadály |
| A5 | Terheléses mérés a célgépen; a 12.1-es mérés 2 magos fejlesztői gépen készült (`TELJESITMENY_12.1.md`) | akadály |
| A6 | LiveKit (hang), ClamAV (élő vírusadatbázis), push-értesítések (VAPID), böngésző-kompatibilitás – nincs éles környezetben ellenőrizve | akadály |
| A7 | Bridge-titok: a DB-ben tárolt hash maga a HMAC-kulcs – élő FiveM-adapter előtt | akadály (élő adapterhez) |

## B) Biztonsági kockázatok (nem akadály, javasolt)
| # | Tétel | Súlyosság |
|---|---|---|
| B1 | A CSP engedi az inline szkriptet (`'unsafe-inline'`) – a webes kliens és a NUI is inline eseménykezelőket használ | közepes |
| B2 | Nincs globális (proxyszintű) kéréskorlát; a végpontonkénti korlátok működnek | közepes |
| B3 | 105 MB-os memóriabeli feltöltési puffer | alacsony |
| B4 | Pénzkibocsátás egyetlen tulajdonosi jóváhagyással (nincs négy-szem elv) | közepes |
| B5 | 24 közepes súlyosságú fejlesztői függőség-sebezhetőség (éles függőségben 0 ismert) | alacsony |
| B6 | Más modulokban is előfordulhat tranzakción belüli, tranzakción kívüli lekérdezés (a LIFE-ben talált esetet javítottuk – ld. C1). Teljes kódátnézés nincs kész. | közepes |

## C) A 12.1/13.0 alatt talált és javított hibák
| # | Hiba | Javítás |
|---|---|---|
| C1 | Ugyanarra a karakterre érkező sok párhuzamos életállapot-/telefonlekérdezés kimeríthette a DB-kapcsolatkészletet (a tranzakción belül tranzakción kívüli kapcsolatot kért) – egy játékos ~40 párhuzamos kéréssel az egész API-t megakaszthatta | `life.core.online(…, t)`; regressziós teszt `core130.nui.e2e` (12.1-re is visszavezetve) |
| C2 | A HUD kommunikációs állapota „nincs SIM”-et mutatott SIM-mel is | egységes `Phone.state()` |
| C3 | Előnézet: megszakadt kapcsolat alatt az újracsatlakozás gomb sem működött | `reconnect` engedélyezve |
| C5 | Csomagolási hiba (11.0 óta): a gyökér `.gitignore` `data/` mintája az `assets-hu/data` és a `world-hu/data` mappát is kizárta, így ezek a magyar járműkatalógus- és világadatok **nem kerültek be a tárolóba és a korábbi ZIP-ekbe** (11.0, 12.0, HungarianAssets, HungarianWorld). Tiszta telepítésen a katalógus-ellenőrzés és az Asset Engine hibát jelzett volna (a `core110` teszt két esete és a `core51` dist-függő esete a git-munkafában elbukott, a fejlesztői munkakönyvtárban nem). | minta: `/data/`; az adatfájlok verziókezelve (12.1 és 13.0); a 12.1/13.0 ZIP-ek tartalmazzák |
| C4 | FiveM-specifikus `` `hash` `` szintaxis a Lua-kódban (szabványos Lua 5.4-ben hibás) | `GetHashKey("…")`, `mp_m/f_freemode_01` modell |

## D) CORE 13.0 NUI – korlátok
| # | Tétel | Súlyosság |
|---|---|---|
| D1 | Csomagtartó- és ingatlantároló-közelséget a szerver nem kényszeríti ki (a felület csak közelben kínálja); a tulajdonjogot/kulcsot a meglévő végpont ellenőrzi | közepes |
| D2 | A `ui.call` loopback HTTP-n hívja a meglévő végpontot: IP-alapú korlátoknál minden NUI-kérés 127.0.0.1-ről látszik; a NUI-ra munkamenetenkénti korlát van (40 / 5 mp). Többpéldányos telepítésnél a loopback az adott példányra mutat (helyes), de a terheléselosztó mögött a kérések száma megduplázódik (külső + belső) | alacsony |
| D3 | A jármű-műszerfal sebesség/fordulatszám/sérülés értékei a kliens natívjaiból jönnek, csak megjelenítésre; FiveM-ben nem kipróbált | alacsony |
| D4 | A telefon és egyes panelek több lehetséges API-mezőnevet is elfogadnak; ismeretlen szerkezetnél üres listát mutatnak (hibát nem) – böngészőben 17/17 alkalmazás és 15/15 panel valódi adattal ellenőrizve | alacsony |
| D5 | A NUI-előnézet a dev-proxy `/nui/` útvonalán fut; az éles Caddy nem szolgálja ki (szándékos) | – |
| D6 | A `nemesis-ui` a cfx-server-data `spawnmanager` erőforrását használja (nincs a manifest függőségei között, mert nem a NEMESIS része) | alacsony |
| D7 | Hanghívás a telefonban csak beállított, ellenőrzött hangszolgáltatással; alapból „nem elérhető” | – |
| D8 | A HUD-beállítás a NUI helyi tárolójában (`localStorage`) van; FiveM-kliens törlésekor elveszik (játékadatot nem tartalmaz) | alacsony |

## E) Teljesítmény
| # | Tétel |
|---|---|
| E1 | 2 magos gépen 300 VU fölött a CPU telített; 500 VU-nál 0,1 % `503 DB_BUSY` és 15 s-os p99 (hamis siker nincs) |
| E2 | Az FXServer erőforrásigényét nem mértük |
