"""
CORE 9.0 – WORKFORCE: a szakmák egyetlen forrása.
Ebből készül a 0033_core90_seed.sql (python3 scripts/workforce/gen_seed.py) és a docs/modulok/nemesis-wf-*.md dokumentáció
(python3 scripts/workforce/gen_docs.py). Minden szakma önálló NEMESIS modul (wf.*), saját feladat-állapotgéppel,
igazolási móddal, jogosultsággal, konfigurációval és adapter-eseményekkel.

Feladattípus (task kind) mezői:
  states      – a feladat állapotgépe (sorrendben; az első a kiosztás utáni állapot, az utolsó a teljesítés)
  adapter     – {ADAPTER_ESEMÉNY: CÉLÁLLAPOT}: ezekbe az állapotokba CSAK hiteles játékadapter (teszten Mock) léptethet
  minSeconds  – {ÁLLAPOT: mp}: legalább ennyi szerveridő az előző állapot óta (hamis / sietett teljesítés ellen)
  verify      – ADAPTER | SERVER | CUSTOMER | SUPERVISOR: ki igazolja a teljesítést
  reward      – PIECE (darabbér a szerződés szerint) | COMMISSION (jutalék a feladat értékéből) | CONTRACT (a műszak ideje fizet)
"""

T = 'TRANSPORT'; TE = 'TECHNICAL'; C = 'CONSTRUCTION'; R = 'RESOURCE'; CO = 'COMMERCIAL'; P = 'PUBLIC'

def kind(name, states, adapter=None, minSeconds=None, verify='ADAPTER', reward='PIECE'):
    return {'name': name, 'states': states, 'adapter': adapter or {}, 'minSeconds': minSeconds or {}, 'verify': verify, 'reward': reward}

# (kód, modul, név, kategória, munkakör, engedélyek, munkaruha, eszközök, járműosztály, napi feladatkorlát, feladattípusok, leírás)
PROFESSIONS = [
  # ---------- SZÁLLÍTÁS ÉS LOGISZTIKA ----------
  ('KAMIONSOFOR', 'wf.trucking', 'Kamionsofőr', T, 'KAMIONSOFOR', ['JOGOSITVANY_C'], 'MUNKARUHA_OVERALL', ['TACHOGRAF'], 'KAMION', 12,
   {'FUVAR': kind('Fuvar (szállítólevél szerint)', ['ACCEPTED', 'LOADING', 'LOADED', 'IN_TRANSIT', 'UNLOADING', 'DELIVERED'],
     {'CARGO_LOADED': 'LOADED', 'CARGO_ARRIVED': 'UNLOADING', 'CARGO_UNLOADED': 'DELIVERED'}, {'LOADED': 60, 'DELIVERED': 60}, 'ADAPTER', 'PIECE')},
   'Fuvarbörze, megrendelések, rakományok, raktárak, fel- és lerakodás, határidő, rakománysérülés, szállítólevél, fuvarozócég, saját vagy céges teherautó (a meglévő CORE 3.1 logisztikára épül).'),
  ('TAXIS', 'wf.taxi', 'Taxis', T, 'TAXIS', ['JOGOSITVANY_B'], None, ['TAXIORA'], 'SZEMELYAUTO', 40,
   {'FUVAR': kind('Taxifuvar', ['ASSIGNED', 'PICKED_UP', 'COMPLETED'], {'TAXI_PICKUP': 'PICKED_UP', 'TAXI_DROPOFF': 'COMPLETED'}, {'COMPLETED': 60}, 'ADAPTER', 'PIECE')},
   'IC telefonos rendelés, elérhetőség, utas–sofőr összerendelés, virtuális taxióra, távolság- és időalapú viteldíj, értékelés, taxitársaságok; NPC-utas csak tesztkörnyezetben.'),
  ('BUSZSOFOR', 'wf.bus', 'Buszsofőr', T, 'BUSZSOFOR', ['JOGOSITVANY_C'], 'MUNKARUHA_OVERALL', [], 'BUSZ', 16,
   {'JARAT': kind('Menetrend szerinti járat', ['VEHICLE_ISSUED', 'IN_SERVICE', 'COMPLETED'], {'BUS_DEPARTED': 'IN_SERVICE', 'BUS_TRIP_END': 'COMPLETED'}, {'COMPLETED': 120}, 'ADAPTER', 'CONTRACT')},
   'Buszjáratok, menetrend, megállók, járműkiadás, jegyrendszer (főkönyvön), utasforgalom, tömegközlekedési vállalatok.'),
  ('FUTAR', 'wf.courier', 'Futár', T, 'FUTAR', ['JOGOSITVANY_B'], None, ['CSOMAGSZKENNER'], 'SZEMELYAUTO', 40,
   {'KEZBESITES': kind('Csomagkézbesítés', ['PICKED_UP', 'IN_TRANSIT', 'DELIVERED'], {'PARCEL_ARRIVED': 'IN_TRANSIT'}, {'DELIVERED': 60}, 'CUSTOMER', 'PIECE')},
   'Csomagok (valódi tárgy, másolat nélkül), kézbesítési cím, átvételi igazolás (a címzett megerősíti), sikertelen kézbesítés és visszaküldés, céges és magánmegrendelés.'),
  ('AUTOMENTO', 'wf.tow', 'Autómentő', T, 'AUTOMENTO', ['JOGOSITVANY_C'], 'MUNKARUHA_OVERALL', [], 'AUTOMENTO', 20,
   {'VONTATAS': kind('Járműmentés / elszállítás', ['ASSIGNED', 'HOOKED', 'DELIVERED'], {'TOW_HOOKED': 'HOOKED', 'TOW_DROPPED': 'DELIVERED'}, {'DELIVERED': 60}, 'ADAPTER', 'PIECE')},
   'Telefonos megrendelés, rendőrségi elszállítás (a CORE 8.0 lefoglaláshoz kötve), szervizbe szállítás, lefoglalt járművek telephelye, szolgáltatási díj.'),
  # ---------- MŰSZAKI ----------
  ('AUTOSZERELO', 'wf.mechanic', 'Autószerelő', TE, 'AUTOSZERELO', ['AUTOSZERELO_KEPESITES'], 'MUNKARUHA_OVERALL', ['DIAGNOSZTIKAI_MUSZER', 'SZERSZAM'], None, 12,
   {'SZERVIZ': kind('Szervizmunka', ['DIAGNOSED', 'QUOTED', 'APPROVED', 'IN_REPAIR', 'DONE'], {}, {'DONE': 0}, 'CUSTOMER', 'CONTRACT')},
   'Szervizmegrendelés, virtuális diagnosztika, alkatrész-nyilvántartás (a műhely készletéből), munkalap, karbantartási előzmény, árajánlat, ügyféljóváhagyás, munkadíj, garancia, tuning. A részletes járműfizika a CORE 10.0-ban bővül.'),
  ('EPITOIPARI', 'wf.construction', 'Építőipari vállalkozás', C, 'EPITOIPARI', [], 'MUNKARUHA_OVERALL', ['VEDOSISAK'], None, 20,
   {'FAZIS': kind('Építési munkafázis', ['MATERIALS_RESERVED', 'IN_PROGRESS', 'COMPLETED', 'CERTIFIED'], {'CONSTRUCTION_WORK_DONE': 'COMPLETED'}, {'COMPLETED': 120}, 'SUPERVISOR', 'CONTRACT')},
   'Építőipari vállalkozás, megrendelő, munkaterület, árajánlat, munkafolyamat, anyaglista, anyagbeszerzés, dolgozók, alvállalkozók, részfeladatok, teljesítésigazolás, részszámlázás, átadás-átvétel. Absztrakt feladatok – a GTA VI térkép nem módosul.'),
  ('KOMUVES', 'wf.mason', 'Kőműves', C, 'KOMUVES', ['EPITOIPARI_KEPESITES'], 'MUNKARUHA_OVERALL', ['SZERSZAM'], None, 20,
   {'FAZIS': kind('Kőműves-munkafázis', ['MATERIALS_RESERVED', 'IN_PROGRESS', 'COMPLETED', 'CERTIFIED'], {'CONSTRUCTION_WORK_DONE': 'COMPLETED'}, {'COMPLETED': 120}, 'SUPERVISOR', 'CONTRACT')}, 'Falazás, vakolás – absztrakt építési feladat.'),
  ('FESTO', 'wf.painter', 'Festő', C, 'FESTO', ['EPITOIPARI_KEPESITES'], 'MUNKARUHA_OVERALL', ['SZERSZAM'], None, 20,
   {'FAZIS': kind('Festési munkafázis', ['MATERIALS_RESERVED', 'IN_PROGRESS', 'COMPLETED', 'CERTIFIED'], {'CONSTRUCTION_WORK_DONE': 'COMPLETED'}, {'COMPLETED': 120}, 'SUPERVISOR', 'CONTRACT')}, 'Festés, mázolás – absztrakt építési feladat.'),
  ('BURKOLO', 'wf.tiler', 'Burkoló', C, 'BURKOLO', ['EPITOIPARI_KEPESITES'], 'MUNKARUHA_OVERALL', ['SZERSZAM'], None, 20,
   {'FAZIS': kind('Burkolási munkafázis', ['MATERIALS_RESERVED', 'IN_PROGRESS', 'COMPLETED', 'CERTIFIED'], {'CONSTRUCTION_WORK_DONE': 'COMPLETED'}, {'COMPLETED': 120}, 'SUPERVISOR', 'CONTRACT')}, 'Csempézés, burkolás – absztrakt építési feladat.'),
  ('VILLANYSZERELO', 'wf.electrician', 'Villanyszerelő', C, 'VILLANYSZERELO', ['VILLANYSZERELO_KEPESITES'], 'MUNKARUHA_OVERALL', ['SZERSZAM'], None, 20,
   {'FAZIS': kind('Villanyszerelési munkafázis', ['MATERIALS_RESERVED', 'IN_PROGRESS', 'COMPLETED', 'CERTIFIED'], {'CONSTRUCTION_WORK_DONE': 'COMPLETED'}, {'COMPLETED': 120}, 'SUPERVISOR', 'CONTRACT')}, 'Elektromos hálózat – absztrakt építési feladat (valós villanyszerelési útmutató nélkül).'),
  ('VIZSZERELO', 'wf.plumber', 'Vízszerelő', C, 'VIZSZERELO', ['EPITOIPARI_KEPESITES'], 'MUNKARUHA_OVERALL', ['SZERSZAM'], None, 20,
   {'FAZIS': kind('Vízszerelési munkafázis', ['MATERIALS_RESERVED', 'IN_PROGRESS', 'COMPLETED', 'CERTIFIED'], {'CONSTRUCTION_WORK_DONE': 'COMPLETED'}, {'COMPLETED': 120}, 'SUPERVISOR', 'CONTRACT')}, 'Víz- és csatornahálózat – absztrakt építési feladat.'),
  ('ASZTALOS', 'wf.carpenter', 'Asztalos', C, 'ASZTALOS', ['EPITOIPARI_KEPESITES'], 'MUNKARUHA_OVERALL', ['SZERSZAM'], None, 20,
   {'FAZIS': kind('Asztalosmunka', ['MATERIALS_RESERVED', 'IN_PROGRESS', 'COMPLETED', 'CERTIFIED'], {'CONSTRUCTION_WORK_DONE': 'COMPLETED'}, {'COMPLETED': 120}, 'SUPERVISOR', 'CONTRACT')}, 'Nyílászáró, beépített bútor – absztrakt építési feladat.'),
  ('KARBANTARTO', 'wf.maintenance', 'Általános karbantartó', C, 'KARBANTARTO', [], 'MUNKARUHA_OVERALL', ['SZERSZAM'], None, 20,
   {'FAZIS': kind('Karbantartási munka', ['MATERIALS_RESERVED', 'IN_PROGRESS', 'COMPLETED', 'CERTIFIED'], {'CONSTRUCTION_WORK_DONE': 'COMPLETED'}, {'COMPLETED': 120}, 'SUPERVISOR', 'CONTRACT')}, 'Általános javítás – absztrakt feladat.'),
  # ---------- TERMELÉS ÉS NYERSANYAG ----------
  ('MEZOGAZDASAGI', 'wf.agriculture', 'Mezőgazdasági dolgozó', R, 'MEZOGAZDASAGI', [], 'MUNKARUHA_OVERALL', [], 'TRAKTOR', 20,
   {'VETES': kind('Vetés', ['STARTED', 'SOWN'], {'FIELD_WORK_DONE': 'SOWN'}, {'SOWN': 60}, 'ADAPTER', 'CONTRACT'),
    'ARATAS': kind('Betakarítás', ['STARTED', 'HARVESTED'], {'FIELD_WORK_DONE': 'HARVESTED'}, {'HARVESTED': 60}, 'ADAPTER', 'CONTRACT')},
   'Földterület tulajdona és bérlete, virtuális vetési és betakarítási ciklus, termények, mezőgazdasági gépek (céges eszköznyilvántartás), raktározás (cégkészlet), feldolgozás (gyártási receptek), értékesítési szerződések.'),
  ('HALASZ', 'wf.fishing', 'Halász', R, 'HALASZ', ['HALASZJEGY'], None, ['HORGASZBOT'], None, 20,
   {'KITERMELES': kind('Halászat', ['STARTED', 'EXTRACTED', 'STORED'], {'RESOURCE_GATHERED': 'EXTRACTED'}, {'EXTRACTED': 60}, 'ADAPTER', 'PIECE')}, 'Véges, naponta regenerálódó halállomány; a fogás a cég raktárába kerül.'),
  ('BANYASZ', 'wf.mining', 'Bányász', R, 'BANYASZ', ['GEPKEZELO'], 'MUNKARUHA_OVERALL', ['CSAKANY'], None, 20,
   {'KITERMELES': kind('Bányászat', ['STARTED', 'EXTRACTED', 'STORED'], {'RESOURCE_GATHERED': 'EXTRACTED'}, {'EXTRACTED': 60}, 'ADAPTER', 'PIECE')}, 'Véges, lassan regenerálódó lelőhelyek (érc, mészkő, homok); üzemeltetési költség.'),
  ('ERDESZ', 'wf.forestry', 'Erdészeti dolgozó', R, 'ERDESZ', [], 'MUNKARUHA_OVERALL', ['LANCFURESZ'], None, 20,
   {'KITERMELES': kind('Fakitermelés', ['STARTED', 'EXTRACTED', 'STORED'], {'RESOURCE_GATHERED': 'EXTRACTED'}, {'EXTRACTED': 60}, 'ADAPTER', 'PIECE')}, 'Erdőgazdálkodás: véges, regenerálódó faállomány.'),
  ('HULLADEKGYUJTO', 'wf.waste', 'Hulladékgyűjtő', R, 'HULLADEKGYUJTO', [], 'MUNKARUHA_OVERALL', [], 'KUKASAUTO', 20,
   {'KITERMELES': kind('Hulladékgyűjtési kör', ['STARTED', 'EXTRACTED', 'STORED'], {'RESOURCE_GATHERED': 'EXTRACTED'}, {'EXTRACTED': 60}, 'ADAPTER', 'PIECE')}, 'Gyűjtőpontok véges hulladékkal; a hulladék az újrahasznosítás nyersanyaga.'),
  ('UJRAHASZNOSITO', 'wf.recycling', 'Újrahasznosító', R, 'UJRAHASZNOSITO', [], 'MUNKARUHA_OVERALL', [], None, 20,
   {'FELDOLGOZAS': kind('Újrahasznosítás', ['STARTED', 'PROCESSED'], {}, {'PROCESSED': 60}, 'SERVER', 'PIECE')}, 'Hulladékból műanyag alapanyag (gyártási recept, kapacitással és költséggel).'),
  ('GYARI', 'wf.factory', 'Gyári munkás', R, 'GYARI', [], 'MUNKARUHA_OVERALL', [], None, 20,
   {'GYARTAS': kind('Gyártási műszakfeladat', ['STARTED', 'COMPLETED'], {}, {'COMPLETED': 60}, 'SERVER', 'CONTRACT')}, 'Gyártási megrendelések (CORE 3.1 receptek) teljesítése; a termék a cég készletébe kerül.'),
  # ---------- KERESKEDELEM ÉS SZOLGÁLTATÁS ----------
  ('ELADO', 'wf.retail', 'Bolti eladó', CO, 'ELADO', [], None, ['PENZTARGEP'], None, 200,
   {'ELADAS': kind('Kiszolgálás (valódi bolti eladás)', ['SERVED'], {}, {}, 'SERVER', 'COMMISSION')}, 'Kiszolgálás a meglévő bolti rendszerben; jutalék a valódi eladás értékéből.'),
  ('SZAKACS', 'wf.cook', 'Szakács', CO, 'SZAKACS', ['SZAKACS'], 'SZAKACSKABAT', [], None, 60,
   {'FOZES': kind('Főzés (valódi alapanyagból)', ['COOKING', 'COOKED'], {}, {'COOKED': 20}, 'SERVER', 'PIECE')}, 'Valódi alapanyagokból (a cég készletéből) valódi, a LIFE rendszerben elfogyasztható ételek.'),
  ('PINCER', 'wf.restaurant', 'Éttermi dolgozó', CO, 'PINCER', [], None, [], None, 200,
   {'KISZOLGALAS': kind('Kiszolgálás (étterem)', ['SERVED'], {}, {}, 'SERVER', 'COMMISSION')}, 'Éttermi értékesítés; a vendég valódi ételt kap az inventoryjába.'),
  ('RAKTAROS', 'wf.warehouse', 'Raktáros', CO, 'RAKTAROS', ['TARGONCA'], 'MUNKARUHA_OVERALL', [], None, 60,
   {'BEVETELEZES': kind('Bevételezés / komissiózás', ['STARTED', 'CHECKED'], {}, {'CHECKED': 30}, 'SERVER', 'PIECE')}, 'Beérkező szállítmányok és beszerzések átvétele a céges raktárba (a meglévő készletmozgásokkal).'),
  ('INGATLANKOZVETITO', 'wf.realestate', 'Ingatlanközvetítő', CO, 'INGATLANKOZVETITO', ['INGATLAN_KEPESITES'], None, [], None, 20,
   {'KOZVETITES': kind('Ingatlanközvetítés', ['LISTED', 'SOLD'], {}, {}, 'SERVER', 'COMMISSION')}, 'Megbízás a meglévő ingatlanpiacon; dokumentált közvetítői díj (alap: 3%) a közvetítő iroda számlájára.'),
  ('JARMUKERESKEDO', 'wf.cardealer', 'Járműkereskedő', CO, 'JARMUKERESKEDO', [], None, [], None, 20,
   {'ELADAS': kind('Járműeladás', ['SOLD'], {}, {}, 'SERVER', 'COMMISSION')}, 'A kereskedés flottájából (céges jármű) eladás játékosnak; jutalék a vételárból.'),
  ('BIZTOSITASI', 'wf.insurance', 'Biztosítási ügyintéző', CO, 'BIZTOSITASI', ['BIZTOSITASI_KEPESITES'], None, [], None, 60,
   {'KOTVENY': kind('Kötvénykötés', ['ISSUED'], {}, {}, 'SERVER', 'COMMISSION')}, 'Gépjármű-biztosítás kötése; a díj a biztosító cég számlájára, a jármű biztosítása a meglévő nyilvántartásban hosszabbodik.'),
  ('BANKI', 'wf.bank', 'Banki ügyintéző', CO, 'BANKI', [], None, [], None, 40,
   {'UGYINTEZES': kind('Ügyfélügyintézés', ['OPENED', 'SERVED'], {}, {'SERVED': 30}, 'CUSTOMER', 'CONTRACT')}, 'Ügyfélszolgálati ügyek; a teljesítést az ügyfél igazolja. Pénzt nem teremt – a bér a munkáltató számlájáról.'),
  ('BIZTONSAGI_OR', 'wf.security', 'Biztonsági őr', CO, 'BIZTONSAGI_OR', ['VAGYONOR_IGAZOLVANY'], 'BIZTONSAGI_EGYENRUHA', [], None, 20,
   {'ORJARAT': kind('Őrjárat', ['PATROLLING', 'COMPLETED'], {'SECURITY_ROUND_DONE': 'COMPLETED'}, {'COMPLETED': 120}, 'ADAPTER', 'CONTRACT')}, 'Őrzési szerződés, őrjárat, eseményjelentés. NINCS rendőrségi hatáskör: nem intézkedhet, nem fér hozzá rendőrségi adatbázishoz – csak bejelentést tehet.'),
  ('UJSAGIRO', 'wf.journalism', 'Újságíró', CO, 'UJSAGIRO', [], None, [], None, 20,
   {'CIKK': kind('Hírcikk', ['DRAFT', 'REVIEW', 'PUBLISHED'], {}, {}, 'SUPERVISOR', 'PIECE')}, 'Saját magyar IC hírportál a NEMESIS platformon, szerkesztőségi szerepkörökkel (riporter, szerkesztő, főszerkesztő).'),
  ('KONYVELO', 'wf.accounting', 'Könyvelő', CO, 'KONYVELO', ['KONYVELOI_KEPESITES'], None, [], None, 20,
   {'BESZAMOLO': kind('Könyvelési beszámoló', ['PREPARED', 'DELIVERED'], {}, {'DELIVERED': 30}, 'CUSTOMER', 'PIECE')}, 'Ügyfél cégének eredménykimutatása a főkönyvből; a cég vezetője fogadja el. A könyvelő csak a megbízó cég adatait látja.'),
  ('UGYVED', 'wf.legal', 'Ügyvéd', CO, 'UGYVED', [], None, [], None, 20,
   {'MEGBIZAS': kind('Ügyvédi megbízás', ['ACCEPTED', 'REPRESENTED', 'CLOSED'], {}, {}, 'CUSTOMER', 'PIECE')}, 'Megbízás, képviselet (a 4.0 bírósági és 8.0 rendőrségi ügyekhez kötve), lezárás az ügyfél igazolásával.'),
  ('KOZUTKEZELO', 'wf.roads', 'Közútkezelő', CO, 'KOZUTKEZELO', [], 'MUNKARUHA_OVERALL', [], 'MUNKAGEP', 20,
   {'UTJAVITAS': kind('Útjavítás / karbantartás', ['IN_PROGRESS', 'COMPLETED'], {'ROADWORK_DONE': 'COMPLETED'}, {'COMPLETED': 120}, 'ADAPTER', 'CONTRACT')}, 'Önkormányzati útkarbantartási megrendelések (a keresleti alapból, fedezettel).'),
  # ---------- KÖZSZOLGÁLAT ----------
  ('MENTOS', 'wf.ems', 'Mentőszolgálat', P, 'MENTOS', ['MENTOS_KEPESITES'], 'EGYENRUHA_MENTOS', ['ELSOSEGELY'], 'MENTOAUTO', 30,
   {'BETEGSZALLITAS': kind('Betegellátás és -szállítás', ['DISPATCHED', 'ON_SCENE', 'TREATING', 'TRANSPORTING', 'HANDED_OVER'], {'EMS_ON_SCENE': 'ON_SCENE', 'EMS_HANDOVER': 'HANDED_OVER'}, {'HANDED_OVER': 60}, 'ADAPTER', 'CONTRACT')},
   'Szolgálati műszak, mentőegységek, diszpécseresemények (4.0), virtuális betegszállítás, kórházi átadás, játékbeli kezelési események, szolgálati jelentés.'),
  ('TUZOLTO', 'wf.fire', 'Tűzoltóság', P, 'TUZOLTO', [], 'EGYENRUHA_TUZOLTO', ['VEDORUHA'], 'TUZOLTOAUTO', 30,
   {'TUZOLTAS': kind('Tűzoltás / műszaki mentés', ['EN_ROUTE', 'ON_SCENE', 'CONTAINED', 'EXTINGUISHED'], {'FIRE_ON_SCENE': 'ON_SCENE', 'FIRE_CONTAINED': 'CONTAINED', 'FIRE_OUT': 'EXTINGUISHED'}, {'EXTINGUISHED': 60}, 'ADAPTER', 'CONTRACT')},
   'Tűzoltóegységek, fiktív tűzesetek, mentési események, járművek, felszerelés, diszpécserkapcsolat, szolgálati jelentés.'),
]

# új munkakörök (a meglévők: FUTAR, ELADO, MEZOGAZDASAGI, RAKTAROS, GYARI, EPITOIPARI, TAXIS, KOZSZOLGALAT, AUTOSZERELO, BUSZSOFOR, TUZOLTO, BANKI, MENTOS, RENDOR, KAMIONSOFOR, UGYVED, ORVOS)
NEW_JOBS = [
  # kód, név, kategória, munkáltató, bérforma, alapdíj, egység, munkaidő, engedélyek, eszközök, szintek
  ('KOMUVES', 'Kőműves', 'Építőipar', 'BUSINESS', 'HOURLY', 2600, '', '7:00–15:00', ['EPITOIPARI_KEPESITES'], ['Szerszám'], [('Kőműves', 100), ('Kőművesmester', 125)]),
  ('FESTO', 'Festő', 'Építőipar', 'BUSINESS', 'HOURLY', 2500, '', '7:00–15:00', ['EPITOIPARI_KEPESITES'], ['Szerszám'], [('Festő', 100), ('Festőmester', 125)]),
  ('BURKOLO', 'Burkoló', 'Építőipar', 'BUSINESS', 'HOURLY', 2700, '', '7:00–15:00', ['EPITOIPARI_KEPESITES'], ['Szerszám'], [('Burkoló', 100), ('Burkolómester', 125)]),
  ('VILLANYSZERELO', 'Villanyszerelő', 'Építőipar', 'BUSINESS', 'HOURLY', 3100, '', '7:00–15:00', ['VILLANYSZERELO_KEPESITES'], ['Szerszám'], [('Villanyszerelő', 100), ('Villanyszerelő-mester', 125)]),
  ('VIZSZERELO', 'Vízszerelő', 'Építőipar', 'BUSINESS', 'HOURLY', 2900, '', '7:00–15:00', ['EPITOIPARI_KEPESITES'], ['Szerszám'], [('Vízszerelő', 100), ('Vízszerelőmester', 125)]),
  ('ASZTALOS', 'Asztalos', 'Építőipar', 'BUSINESS', 'HOURLY', 2700, '', '7:00–15:00', ['EPITOIPARI_KEPESITES'], ['Szerszám'], [('Asztalos', 100), ('Asztalosmester', 125)]),
  ('KARBANTARTO', 'Általános karbantartó', 'Építőipar', 'ANY', 'HOURLY', 2300, '', '8:00–16:00', [], ['Szerszám'], [('Karbantartó', 100)]),
  ('AUTOMENTO', 'Autómentő-sofőr', 'Szállítás', 'BUSINESS', 'PIECE', 3500, 'mentés', 'ügyelet', ['JOGOSITVANY_C'], [], [('Autómentő', 100), ('Rangidős autómentő', 115)]),
  ('HALASZ', 'Halász', 'Termelés', 'BUSINESS', 'PIECE', 180, 'kg', 'rugalmas', ['HALASZJEGY'], ['Horgászbot'], [('Halász', 100)]),
  ('BANYASZ', 'Bányász', 'Termelés', 'BUSINESS', 'PIECE', 30, 'kg', '6:00–14:00', ['GEPKEZELO'], ['Csákány'], [('Bányász', 100), ('Vájár', 120)]),
  ('ERDESZ', 'Erdészeti dolgozó', 'Termelés', 'BUSINESS', 'PIECE', 600, 'rönk', '7:00–15:00', [], ['Láncfűrész'], [('Erdészeti dolgozó', 100)]),
  ('HULLADEKGYUJTO', 'Hulladékgyűjtő', 'Termelés', 'ANY', 'PIECE', 25, 'kg', '6:00–14:00', [], [], [('Hulladékgyűjtő', 100)]),
  ('UJRAHASZNOSITO', 'Újrahasznosítási dolgozó', 'Termelés', 'BUSINESS', 'PIECE', 60, 'kg', '8:00–16:00', [], [], [('Válogató', 100)]),
  ('PINCER', 'Éttermi dolgozó', 'Vendéglátás', 'BUSINESS', 'HOURLY', 1900, '', 'váltott műszak', [], [], [('Felszolgáló', 100), ('Üzletvezető-helyettes', 125)]),
  ('INGATLANKOZVETITO', 'Ingatlanközvetítő', 'Kereskedelem', 'BUSINESS', 'HOURLY', 1900, '', 'rugalmas', ['INGATLAN_KEPESITES'], [], [('Ingatlanközvetítő', 100), ('Irodavezető', 125)]),
  ('JARMUKERESKEDO', 'Járműkereskedő', 'Kereskedelem', 'BUSINESS', 'HOURLY', 1900, '', '9:00–17:00', [], [], [('Értékesítő', 100), ('Szalonvezető', 125)]),
  ('BIZTOSITASI', 'Biztosítási ügyintéző', 'Pénzügy', 'BUSINESS', 'HOURLY', 2400, '', '8:00–16:00', ['BIZTOSITASI_KEPESITES'], [], [('Ügyintéző', 100), ('Szakértő', 120)]),
  ('BIZTONSAGI_OR', 'Biztonsági őr', 'Szolgáltatás', 'BUSINESS', 'HOURLY', 2100, '', 'váltott műszak', ['VAGYONOR_IGAZOLVANY'], [], [('Biztonsági őr', 100), ('Objektumvezető', 120)]),
  ('UJSAGIRO', 'Újságíró', 'Média', 'BUSINESS', 'PIECE', 6000, 'cikk', 'rugalmas', [], [], [('Riporter', 100), ('Szerkesztő', 130)]),
  ('KONYVELO', 'Könyvelő', 'Pénzügy', 'BUSINESS', 'PIECE', 12000, 'beszámoló', '8:00–16:00', ['KONYVELOI_KEPESITES'], [], [('Könyvelő', 100), ('Mérlegképes könyvelő', 130)]),
  ('KOZUTKEZELO', 'Közútkezelő', 'Közszolgálat', 'ANY', 'HOURLY', 2400, '', '7:00–15:00', [], [], [('Útkarbantartó', 100)]),
  ('SZAKACS', 'Szakács', 'Vendéglátás', 'BUSINESS', 'PIECE', 450, 'adag', 'váltott műszak', ['SZAKACS'], [], [('Szakács', 100), ('Séf', 130)]),
]

NEW_ITEMS = [
  # kód, név, kategória, tömeg g, alapár, nyers
  ('VETOMAG_BUZA', 'Búza vetőmag', 'Nyersanyag', 1000, 220, True),
  ('VETOMAG_BURGONYA', 'Vetőburgonya', 'Nyersanyag', 1000, 260, True),
  ('VETOMAG_PAPRIKA', 'Paprika palánta (csomag)', 'Nyersanyag', 500, 400, True),
  ('VETOMAG_PAMUT', 'Pamut vetőmag', 'Nyersanyag', 1000, 300, True),
  ('HULLADEK', 'Vegyes hulladék', 'Nyersanyag', 1000, 5, True),
  ('FESTEK', 'Falfesték (5 l)', 'Építőanyag', 5000, 6500, False),
  ('CSEMPE', 'Csempe (m²)', 'Építőanyag', 18000, 4800, False),
  ('VILLANYKABEL', 'Villanykábel (10 m)', 'Építőanyag', 1500, 3900, False),
  ('VIZCSO', 'Vízcső (3 m)', 'Építőanyag', 2500, 3200, False),
  ('SZAKACSKABAT', 'Szakácskabát', 'Ruházat', 600, 9000, False),
  ('BIZTONSAGI_EGYENRUHA', 'Biztonsági őr egyenruha', 'Ruházat', 900, 14000, False),
  ('DIAGNOSZTIKAI_MUSZER', 'Virtuális diagnosztikai műszer', 'Eszköz', 1200, 85000, False),
  ('CSOMAGSZKENNER', 'Csomagszkenner', 'Eszköz', 400, 25000, False),
  ('TAXIORA', 'Taxióra', 'Eszköz', 700, 60000, False),
  ('TACHOGRAF', 'Digitális tachográf', 'Eszköz', 900, 70000, False),
  ('LANCFURESZ', 'Láncfűrész', 'Eszköz', 6000, 95000, False),
  ('CSAKANY', 'Csákány', 'Eszköz', 3000, 12000, False),
  ('VEDOSISAK', 'Védősisak', 'Eszköz', 450, 7000, False),
  ('VEDORUHA', 'Tűzoltó védőruha', 'Eszköz', 4000, 120000, False),
  ('PENZTARGEP', 'Pénztárgép', 'Eszköz', 5000, 90000, False),
]

NEW_COURSES = [
  # kód, név, szolgáltató, díj, vizsgadíj, órák, engedély, képesség-xp, kérdések [(kérdés, opciók, helyes)]
  ('AUTOSISKOLA_C', 'Tehergépjármű-vezetői képzés (C)', 'Budai Autósiskola', 160000, 9000, 4, 'JOGOSITVANY_C', {'VEZETES': 200}, [
    ('Mit kell ellenőrizni indulás előtt a rakománynál?', ['A rögzítést és a súlyelosztást', 'Csak a színét', 'Semmit', 'A rádiót'], 0),
    ('Mi a szállítólevél szerepe?', ['A rakomány és a felelősség dokumentálása', 'Dísz', 'Reklám', 'Nincs szerepe'], 0),
    ('Mi a teendő sérült rakomány esetén?', ['Rögzíteni és jelenteni a megbízónak', 'Eltitkolni', 'Eldobni', 'Eladni'], 0),
    ('Mire figyelj tolatáskor nagy járművel?', ['Holttér, segítő irányítás', 'Gyorsaságra', 'Zenére', 'Semmire'], 0),
    ('Mit jelent a határidő a fuvarnál?', ['A megbízóval vállalt kézbesítési időpontot', 'Ajánlást', 'Semmit', 'Pihenőt'], 0)]),
  ('EPITOIPARI_SZAKMUNKAS', 'Építőipari szakmunkásképzés', 'Építőipari Szakképző Centrum', 85000, 6000, 3, 'EPITOIPARI_KEPESITES', {'EPITOIPAR': 200}, [
    ('Mi a teljesítésigazolás?', ['A megrendelő vagy kivitelező igazolása a kész munkáról', 'Számla', 'Bírság', 'Reklám'], 0),
    ('Mi az anyaglista célja?', ['A szükséges anyagok előre tervezése', 'Díszítés', 'Nincs célja', 'Adó'], 0),
    ('Mit kell viselni a munkaterületen?', ['Előírt védőfelszerelést', 'Bármit', 'Öltönyt', 'Semmit'], 0),
    ('Mi az átadás-átvétel?', ['A kész munka hivatalos átadása a megrendelőnek', 'Ebédszünet', 'Kölcsön', 'Bérlet'], 0),
    ('Ki dönt az alvállalkozó bevonásáról?', ['A kivitelező cég vezetése', 'A járókelő', 'A rendőrség', 'Senki'], 0)]),
  ('VILLANYSZERELO_VIZSGA', 'Villanyszerelő-képzés (fiktív, absztrakt)', 'Építőipari Szakképző Centrum', 110000, 8000, 4, 'VILLANYSZERELO_KEPESITES', {'EPITOIPAR': 250}, [
    ('A játékban mi szükséges egy villanyszerelési fázis elkezdéséhez?', ['Lefoglalt anyag és képesítés', 'Semmi', 'Rendőri engedély', 'Bankkártya'], 0),
    ('Ki igazolja a fázis teljesítését?', ['A kivitelező vezetője / megrendelő', 'Bárki', 'A dolgozó egyedül', 'A bank'], 0),
    ('Mi történik hiányzó anyag esetén?', ['A fázis nem kezdhető el', 'Magától lesz anyag', 'Ingyen jár', 'Semmi'], 0),
    ('Hol tárolódik az anyag?', ['A cég raktárában', 'A zsebben', 'Sehol', 'A rendőrségen'], 0),
    ('Valós villanyszerelési útmutatót ad-e a játék?', ['Nem, csak absztrakt feladat', 'Igen', 'Néha', 'Csak éjjel'], 0)]),
  ('HALASZJEGY', 'Halászjegy-vizsga', 'Nemesis Halászati Felügyelet', 25000, 3000, 2, 'HALASZJEGY', {'MEZOGAZDASAG': 80}, [
    ('Végtelen-e a halállomány a játékban?', ['Nem, naponta regenerálódik', 'Igen', 'Csak hétvégén', 'Nem tudni'], 0),
    ('Hová kerül a fogás?', ['A cég raktárába', 'Eltűnik', 'A rendőrségre', 'Sehová'], 0),
    ('Mi kell a halászathoz?', ['Halászjegy és felszerelés', 'Semmi', 'Fegyver', 'Útlevél'], 0),
    ('Mi a napi kvóta szerepe?', ['A túlhalászás megelőzése', 'Dísz', 'Adó', 'Semmi'], 0),
    ('Ki fizeti a halászat költségét?', ['A munkáltató cég', 'Az állam', 'Senki', 'A rendőrség'], 0)]),
  ('VAGYONOR', 'Személy- és vagyonőr képzés', 'Biztonsági Szakképző', 60000, 5000, 3, 'VAGYONOR_IGAZOLVANY', {'KOMMUNIKACIO': 100}, [
    ('Van-e rendőrségi hatásköre a biztonsági őrnek?', ['Nincs – csak bejelentést tehet', 'Igen, teljes', 'Csak éjjel', 'Ha akar'], 0),
    ('Mit tesz bűncselekmény észlelésekor?', ['Bejelenti a 112-n', 'Letartóztat', 'Bírságol', 'Elmegy'], 0),
    ('Hozzáfér-e a rendőrségi adatbázishoz?', ['Nem', 'Igen', 'Részben', 'Hétvégén'], 0),
    ('Mi az őrjárat igazolása?', ['A játékadapter által rögzített ellenőrzőpontok', 'A saját szava', 'Fénykép a netről', 'Semmi'], 0),
    ('Ki köti az őrzési szerződést?', ['A biztonsági cég és a megbízó', 'A rendőrség', 'Az őr magánszemélyként', 'Senki'], 0)]),
  ('INGATLANKOZVETITOI', 'Ingatlanközvetítői képzés', 'Nemesis Ingatlanpiaci Akadémia', 70000, 6000, 3, 'INGATLAN_KEPESITES', {'KERESKEDELEM': 150}, [
    ('Mi a közvetítői díj?', ['Az eladási ár dokumentált százaléka az irodának', 'Ajándék', 'Adó', 'Bírság'], 0),
    ('Ki fizeti az ingatlan vételárát?', ['A vevő az eladónak (a díj levonásával)', 'Az iroda', 'Az állam', 'Senki'], 0),
    ('Lehet-e egy ingatlanra két aktív megbízás?', ['Nem', 'Igen', 'Korlátlan', 'Csak péntek'], 0),
    ('Mi kell a megbízáshoz?', ['Az eladó tulajdonjoga és hozzájárulása', 'Semmi', 'Rendőri engedély', 'Szerencse'], 0),
    ('Hol jelenik meg az eladás?', ['A meglévő ingatlannyilvántartásban és a főkönyvben', 'Sehol', 'Csak papíron', 'A rádióban'], 0)]),
  ('BIZTOSITASI_UGYINTEZO', 'Biztosítási ügyintézői képzés', 'Pénzügyi Szakképző', 65000, 5000, 3, 'BIZTOSITASI_KEPESITES', {'KERESKEDELEM': 120}, [
    ('Mit hosszabbít meg a gépjármű-kötvény?', ['A jármű biztosítási érvényességét', 'A jogosítványt', 'A lakcímet', 'Semmit'], 0),
    ('Hová kerül a biztosítási díj?', ['A biztosító cég számlájára', 'Az ügyintézőhöz', 'Az államhoz', 'Sehova'], 0),
    ('Köthet-e kötvényt idegen járműre a tulajdonos tudta nélkül?', ['Nem', 'Igen', 'Néha', 'Ha drága'], 0),
    ('Ki igazolja a kötvénykötést?', ['A szerver a sikeres díjfizetés után', 'Bárki', 'A rendőr', 'Senki'], 0),
    ('Valós biztosítási tanácsot ad-e a játék?', ['Nem, csak fiktív mechanika', 'Igen', 'Csak tavasszal', 'Néha'], 0)]),
  ('KONYVELOI', 'Mérlegképes könyvelői képzés (fiktív)', 'Pénzügyi Szakképző', 90000, 7000, 4, 'KONYVELOI_KEPESITES', {'VALLALKOZAS': 200}, [
    ('Honnan készül az eredménykimutatás?', ['A cég főkönyvi tételeiből', 'Kitalálva', 'A rádióból', 'Semmiből'], 0),
    ('Kinek az adatait láthatja a könyvelő?', ['Csak a megbízó cégét', 'Mindenkiét', 'A rendőrségét', 'A bankét'], 0),
    ('Mi az adó a játékban?', ['A meglévő adórendszer szerinti NFt-levonás', 'Valódi pénz', 'Kripto', 'Semmi'], 0),
    ('Ki fogadja el a beszámolót?', ['A megbízó cég vezetője', 'Bárki', 'A könyvelő maga', 'Senki'], 0),
    ('Lehet-e a beszámolóban módosítani a főkönyvet?', ['Nem, csak olvasható', 'Igen', 'Néha', 'Ha fizetnek'], 0)]),
]

CROPS = [  # kód, név, vetőmag, vetőmag/ha, termény, hozam/ha, növekedési óra, gépigény
  ('BUZA', 'Búza', 'VETOMAG_BUZA', 20, 'BUZA', 400, 72, 'TRAKTOR'),
  ('BURGONYA', 'Burgonya', 'VETOMAG_BURGONYA', 25, 'BURGONYA', 300, 96, 'TRAKTOR'),
  ('PAPRIKA', 'Paprika', 'VETOMAG_PAPRIKA', 10, 'PAPRIKA', 150, 120, None),
  ('PAMUT', 'Pamut', 'VETOMAG_PAMUT', 15, 'PAMUT', 120, 96, 'TRAKTOR'),
]
PARCELS = [  # név, ha, talaj, ár, bérleti díj (heti)
  ('Alföldi tábla 1', 5, 80, 4500000, 60000), ('Alföldi tábla 2', 8, 70, 6200000, 85000), ('Dunamenti tábla', 3, 90, 3400000, 45000),
  ('Pesti peremkert', 1.5, 75, 1900000, 25000), ('Tiszaháti tábla', 10, 65, 7000000, 95000), ('Mátraalji kert', 2, 85, 2600000, 35000),
]
NODES = [  # kód, fajta, név, tárgy, kapacitás, regen/nap, max/feladat, költség/feladat, eszköz
  ('TO_BALATONI', 'FISHING', 'Balatoni halászterület', 'HAL', 400, 60, 15, 800, 'HORGASZBOT'),
  ('TO_DUNAI', 'FISHING', 'Dunai halászterület', 'HAL', 300, 45, 12, 700, 'HORGASZBOT'),
  ('BANYA_ERC', 'MINING', 'Rudabányai érclelőhely', 'VASERC', 3000, 150, 200, 6000, 'CSAKANY'),
  ('BANYA_MESZKO', 'MINING', 'Gerecsei kőfejtő', 'MESZKO', 5000, 300, 300, 4000, 'CSAKANY'),
  ('BANYA_HOMOK', 'MINING', 'Szentendrei homokbánya', 'HOMOK', 8000, 600, 500, 2500, None),
  ('ERDO_BUKK', 'FORESTRY', 'Bükki erdőrészlet', 'FA_RONK', 200, 10, 6, 3000, 'LANCFURESZ'),
  ('ERDO_ORSEG', 'FORESTRY', 'Őrségi erdőrészlet', 'FA_RONK', 150, 8, 5, 3000, 'LANCFURESZ'),
  ('HULL_VIII', 'WASTE', 'VIII. kerületi gyűjtőpont', 'HULLADEK', 2000, 800, 300, 1500, None),
  ('HULL_XIII', 'WASTE', 'XIII. kerületi gyűjtőpont', 'HULLADEK', 2000, 800, 300, 1500, None),
]
BUS_LINES = [  # kód, név, jegyár, megállók, indulások
  ('7', '7-es busz – Bosnyák tér ↔ Kelenföld', 450, [('BOSNYAK', 'Bosnyák tér'), ('KELETI', 'Keleti pályaudvar'), ('ASTORIA', 'Astoria'), ('FERENCIEK', 'Ferenciek tere'), ('KELENFOLD', 'Kelenföld vasútállomás')], ['06:00', '07:00', '08:00', '12:00', '16:00', '18:00']),
  ('105', '105-ös busz – Apor Vilmos tér ↔ Gyöngyösi utca', 450, [('APOR', 'Apor Vilmos tér'), ('DEAK', 'Deák Ferenc tér'), ('NYUGATI', 'Nyugati pályaudvar'), ('GYONGYOSI', 'Gyöngyösi utca')], ['06:30', '09:30', '13:30', '17:30']),
]
DEMAND = [  # kód, fajta, név, napi alap, ár min, ár max, rugalmasság, paraméterek, csak teszt
  ('NPC_TAXI', 'TAXI', 'NPC taxiutas (tesztkörnyezet)', 20, 1500, 6000, 60, {}, True),
  ('NPC_CSOMAG', 'COURIER', 'Céges csomagküldés', 40, 1200, 3500, 50, {}, False),
  ('NPC_FUVAR', 'FREIGHT', 'Nagykereskedelmi fuvar', 10, 30000, 120000, 40, {'item': 'BUZA', 'qty': 200}, False),
  ('NPC_SZERVIZ', 'SERVICE', 'Flotta-karbantartás (NPC cég)', 6, 20000, 90000, 40, {}, False),
  ('NPC_EPITES', 'CONSTRUCTION', 'Lakásfelújítás (NPC megrendelő)', 2, 300000, 1200000, 30, {}, False),
  ('NPC_BOLT', 'RETAIL', 'Lakossági vásárlás (NPC kereslet)', 200, 300, 3000, 80, {}, False),
  ('NPC_VONTATAS', 'TOW', 'Lerobbant jármű (NPC)', 6, 12000, 30000, 30, {}, True),
  ('NPC_UTJAVITAS', 'ROADWORK', 'Önkormányzati útjavítás', 4, 40000, 90000, 20, {}, False),
  ('NPC_ORZES', 'SECURITY', 'Rendezvénybiztosítás (NPC)', 2, 30000, 80000, 30, {}, False),
]
