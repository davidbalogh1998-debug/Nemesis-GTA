# Biztonsági jelentés – CORE ENGINE 7.0-dev (CORE 6.1 + NEMESIS UNDERWORLD)

> Belső áttekintés, nem külső audit. Külső biztonsági áttekintés / behatolásteszt továbbra sem készült (élesítési feltétel).

## 1. Tartalmi biztonság – csak fiktív, absztrakt játékmenet

| Terület | Mit NEM tartalmaz a rendszer |
|---|---|
| Rablás, betörés, heist | Valós behatolási, zárnyitási, riasztó- vagy biztonságirendszer-kijátszási módszer. A „lépések” nevek (megérkezés, bejutás, menekülés), a fejtörők általános logikai feladványok (számsor kitalálása, sorba rendezés egy számtani kulcs szerint, időzítés). |
| Csempészáru | Valós anyag, összetevő, recept, előállítási vagy elrejtési módszer. Fiktív „szürke / kék komponens” → fiktív áru, időzített ciklus. |
| Tisztázás („pénzmosás”) | Valós pénzügyi technika. Csak állapotváltás: tisztázatlan → (díj, napi keret, átfutás) → tiszta. |
| Járműlopás | Valós járműfeltörési módszer. A lopás egy állapotgép-futás; a jármű bűnügyi állapota változik. |
| Tárgyak | Valós fegyver, kábítószer, márka. A 14 új tárgy fiktív (maszk, „alvilági szerszámkészlet”, „technikusi készlet”, titkosított telefon, lopott ékszer stb.). |
| Pénz | Valódi pénz, kriptovaluta, blokklánc. Az NFt kizárólag virtuális, a főkönyvön kívül nem létezik. |

## 2. Kliensoldali manipuláció ellen

| Támadás | Védelem | Teszt |
|---|---|---|
| A kliens „sikert” vagy jutalmat küld | Nincs ilyen paraméter. A siker a szerveroldali állapotgépből, a pénz / zsákmány / nyom / riasztás a futás titkos magjából (HMAC, `JWT_SECRET`-ből származtatott kulccsal) számolódik. | `underworld.e2e` – siker |
| A fejtörő megoldásának kiolvasása | A kliens csak a megoldás nélküli feladványt kapja; a megoldás nem tárolódik nyíltan (csak HMAC-lenyomat). | „fejtörő…” – a válaszban nincs `solution` |
| Tippelés végtelenítése | Lépésenként kísérletszám-korlát (`crime_stage_attempts`), tippkorlát. | „fejtörő” |
| Időzítéses fejtörő csalása | Az időt a szerver méri (indulás → beküldés), a kliens időbélyege nem számít; a beküldés legkorábban a szerver által engedett időpontban fogadható. | „siker”, elfogadás 8. |
| Fizikai lépés hamisítása a webről | Fizikai lépés csak Game Bridge-eseményből (aláírt HMAC, időbélyeg, egyedi eventId). A Mock Adapter csak teszt-fiók karakterére hat, élesben letiltható. | „előfeltételek”, elfogadás 7. |
| Visszajátszás | Bridge: (kliens, eventId) egyedi; akció-lezárás: sorzár + állapotellenőrzés → második lezárás nem fizet; minden pénzmozgás idempotencia-kulccsal. | „siker”: új eventId-vel sem fizet újra |
| Párhuzamos beküldés | Interaction Engine futásonként egyszer zár; a lépés-sor zárolva; 5 párhuzamos helyes beküldés → 1 lépésváltás. | „fejtörő” |
| Farmolás | Karakter / helyszín / célpont várakozás, napi helyszíni keret, egy helyszínen egy aktív esemény, napi NPC-kifizetési keret, védett zónák. | „siker”, „riasztás”, „betörés” |
| Készlet- / pénzduplikáció | Feketepiaci készlet atomi `UPDATE … WHERE stock >= q`; csoportkassza kivét sorzárral; biztosítás esetenként egyszer; verseny díjazása egyszer (lezárás sorzárral). | 6 párhuzamos kivét → 3 siker; 6 párhuzamos vétel 3 készletből → 3; 3 párhuzamos kárigény → 1; 2 párhuzamos lezárás → 1 |
| Jármű-duplikáció | A lopás nem hoz létre új járművet és nem változtat tulajdonost; lopott jármű újra nem lopható, nem nevezhető. | „járműbűnözés” |

## 3. Bizalmasság és adatvédelem

* **Tagság:** csoport adatai csak tagnak; kívülállónak minden csoportvégpont `404` (a csoport létezése sem derül ki). A nyilvános
  karakterlap, térkép és kereső semmit nem mutat. Connect: a CRIME_GROUP csatornák csak aktív tagnak láthatók (a tagság megszűnésével azonnal).
* **Hírnév és illegális vagyon:** csak a saját karakter látja; a tulajdonos csak indoklással (audit).
* **Feketepiac:** kapcsolat / ismertség / titkosított telefon nélkül `404`; illegális verseny kívülállónak nem listázódik.
* **Területek:** TERRITORY típusú helyszín mindig STAFF láthatóság (CHECK-megkötés az adatbázisban is); a rivális csoportok pontjai rejtettek.
* **Nyomok:** a tettesre utaló tények csak vizsgálattal, csak az adott esetben fedődnek fel; a rendőrség nem lát automatikusan
  minden nyomot (begyűjtő / eset-résztvevő / vezető / kifejezett hozzáférés). A diszpécserhívás, a körözési lista, a tulajdonosi
  értesítés és a CORE 4.0 esetbizonyíték leírása **semmilyen** tettesre utaló adatot nem tartalmaz.
* **Kezelési lánc:** nyomonként hash-láncolt napló; a tulajdonos ellenőrizheti (`/uw/owner/evidence/:id/verify`).

## 4. Jogosultságok

| Jog | Kinek | Mire |
|---|---|---|
| `crime.use` | minden játékos | saját alvilági műveletek; rendőri végpontok ezen felül IC rangjogot + szolgálatot kérnek |
| `police.evidence` (IC) + szolgálat | rendőr | helyszínelés, laborvizsgálat, hozzáférés-adás, elkobzás |
| `police.mdt` (IC) + szolgálat | rendőr | körözött járművek, visszaszerzés, jármű-előzmény |
| `crime.manage` | SUPER_ADMIN, OWNER | katalógusok, csoport-felfüggesztés, területek, ütem – mind indoklással, auditban |
| `crime.audit` | OWNER | illegális pénzforgalom, nyom- és akció-audit, kezelési lánc ellenőrzése |
| csoporton belüli jogok | rang szerint | MANAGE, INVITE, KICK, PROMOTE, TREASURY, INVENTORY, MISSIONS, TERRITORY, DIPLOMACY, LAB, LAUNDER |

## 5. Pénzügyi integritás

Minden alvilági NFt-mozgás a meglévő, kettős könyvelésű, hash-láncolt főkönyvön, kiegyensúlyozott tételként, idempotencia-kulccsal.
Párhuzamos gazdasági rendszer nincs. Tesztelve: hash-lánc ép, egyenleg-összeg 0, nincs negatív játékos-, csoport- vagy versenyszámla,
minden új jogcím ténylegesen előfordul. Terhelés alatt: 0 elveszett tranzakció, 0 duplikáció (TESZTJELENTES_7.0 4.).
A 6.1 főkönyvi optimalizálás a hash-láncot és a sorrendi zárat **nem** távolította el (csak a zár tartási idejét rövidítette).

## 6. Telefonszámok (6.1)

A 6.0 `+36 99 …` formátuma egy valós magyar földrajzi körzetszámmal (99 – Győr-Moson-Sopron vármegye térsége) ütközött. A 6.1 minden
számot belső, nem tárcsázható `NMS-ddd-dddd` azonosítóra cserélt (CHECK-megkötéssel); `+36…` bevitel elutasítva.

## 7. Nyitott biztonsági pontok

1. Külső biztonsági áttekintés / behatolásteszt nem készült.
2. A fejtörők megoldásának titka a `JWT_SECRET`-ből származik: a titok kiszivárgása a fejtörőket is kiszámíthatóvá teszi. Élesben
   erős, egyedi `JWT_SECRET` kötelező (a konfiguráció a gyenge / alapértelmezett titkot már most elutasítja élesben).
3. A Mock Game Adapter éles környezetben technikailag mindig ki van kapcsolva (`BRIDGE_MOCK=on` élesben indítási hiba – a 6.0 óta); hiteles játékadapter nélkül a fizikai lépések
   valódisága nem igazolt.
4. A rendőrségi riasztás szöveges kerületnévvel jelzi a helyszínt – ha egy szerver ennél kevesebb információt szeretne, a sablon a kódban módosítandó.
