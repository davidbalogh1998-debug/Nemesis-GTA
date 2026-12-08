-- NEMESIS UI – tulajdonos által szerkeszthető beállítások (CORE 13.0). Titkot NE írj ide (a kliens is megkapja).
NemesisUI = NemesisUI or {}

NemesisUI.Server = {
  name = 'NEMESIS RP',
  tagline = 'Magyar szerepjáték – fejlesztői előnézet',
  website = '',                              -- a tulajdonos saját domainje (pl. https://…) – üresen nem jelenik meg
  rulesUrl = '',                             -- a teljes szabályzat webcíme – a tulajdonos adja meg
}

-- A betöltőképernyő szabályzat-összefoglalója (a teljes szabályzat a weben). Rövid, IC/OOC-szabályokat is tartalmaz.
NemesisUI.Rules = {
  'Az IC (karakteren belüli) és OOC (karakteren kívüli) kommunikációt tartsd külön. Valós személyes adatot IC ne ossz meg.',
  'Tilos a hibák, csalások és harmadik féltől származó módosítások használata. A gazdaság virtuális NFt-ben működik – valódi pénz nincs.',
  'A karaktered tetteiért felelsz: a rendőrségi, bírósági és börtön-következmények a játékban érvényesek.',
  'Tiszteld a többi játékost és a stábot. A vitás helyzeteket a weben (NEMESIS Connect → Támogatás) jelezd.',
}

-- Frissítések (változásnapló) – a tulajdonos szerkeszti kiadásonként
NemesisUI.Updates = {
  { version = '13.0.0-dev', text = 'Új betöltőképernyő, karakterválasztó, HUD 2.0, NEMESIS Phone 2.0, tárgylista és interakciós menü, szakmai felületek (fejlesztői előnézet).' },
  { version = '12.1.0-dev', text = 'Biztonsági frissítés: függőségek, kétlépcsős azonosítás, visszajátszás elleni védelem.' },
  { version = '12.0.0-dev', text = 'Magyar világ: intézmények, üzletek, táblák, reklámok (fejlesztői előnézet).' },
}

-- gyorsbillentyűk (a játékos a GTA beállításaiban átállíthatja)
NemesisUI.Keys = { phone = 'F1', inventory = 'I', interact = 'E', menu = 'M', panel = 'F6', hudEdit = 'F7' }

-- polling (mp): HUD-adatok (pénz, élettani értékek, munka) – a szerver dönt, a kliens csak megjelenít
NemesisUI.Refresh = { hud = 15, phone = 20 }
