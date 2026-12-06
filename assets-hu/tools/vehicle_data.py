"""
NEMESIS Hungarian Assets – a járműkatalógus egyetlen forrása (CORE 11.0).
Ebből készül: data/vehicles.json, az API-migráció (0042), a FiveM-lokalizáció és a dokumentáció.

FiveM-modell: csak a FiveM hivatalos járműlistáján (docs.fivem.net/docs/game-references/vehicle-models, letöltve 2026-12-06)
szereplő eredeti GTA V modellnév. EZEK ÁTNEVEZETT EREDETI JÁRMŰVEK, NEM ÚJ 3D MODELLEK.
"""
import json, os

# (kód, meglévő?, márka, szegmens, kategória, osztály, magyar név, modellnév, ár (új tételnél), sáv, hajtás, tank l, akku kWh, l/100, kWh/100, kW, km/h, kg, ülés, évjárat, jogosítvány, fivem, rendszámsablon, leírás)
CIVIL = [
 # --- olcsó használt ---
 ("TATRAI_ROZSDA", 1, "DUNARA", "OLCSO_HASZNALT", "CIVIL", "SZEDAN", "Dunara Rozsda 1.1", "Rozsda 1.1", None, "REGI_HASZNALT", "BENZIN", 45, 0, 8.5, 0, 44, 145, 1050, 5, 1998, "B", "emperor2", "SZEMELY", "Sokat látott, rozsdás, de még elindul. Az első autónak tökéletes – ha van pénz alkatrészre."),
 ("DUNARA_ORS_H", 0, "DUNARA", "OLCSO_HASZNALT", "CIVIL", "KOMBI", "Dunara Örs 1.6 kombi (használt)", "Örs 1.6", 240000, "REGI_HASZNALT", "BENZIN", 50, 0, 8, 0, 66, 165, 1200, 5, 2004, "B", "stratum", "SZEMELY", "Tágas, régi kombi. A klíma már nem hűt, de a csomagtartóba egy egész költözés belefér."),
 ("PANNON_ALFA_H", 1, "DUNARA", "OLCSO_HASZNALT", "CIVIL", "KOMPAKT", "Dunara Alfa 1.4 (használt)", "Alfa 1.4", None, "HASZNALT", "BENZIN", 42, 0, 6.5, 0, 55, 170, 1050, 5, 2009, "B", "blista", "SZEMELY", "Megkímélt használt kisautó, átlagos futással. Egyszerű szerelni, olcsó fenntartani."),
 ("DUNA_D_H", 1, "DUNARA", "OLCSO_HASZNALT", "CIVIL", "KOMBI", "Dunara Kombi D 1.9 (használt)", "Kombi D 1.9", None, "HASZNALT", "DIZEL", 55, 0, 5.5, 0, 77, 185, 1350, 5, 2011, "B", "regina", "SZEMELY", "Takarékos dízel kombi, sok kilométerrel. Kisvállalkozóknak és családoknak."),
 # --- kisautók ---
 ("PANNON_START", 1, "DUNARA", "KISAUTO", "CIVIL", "KOMPAKT", "Dunara Start 1.0", "Start 1.0", None, "BELEPO", "BENZIN", 35, 0, 5.2, 0, 50, 160, 920, 4, 2024, "B", "panto", "SZEMELY", "Új, kompakt városi autó. Könnyen parkol, keveset fogyaszt – a kezdőautó-program alapmodellje."),
 ("DUNARA_PIKO", 0, "DUNARA", "KISAUTO", "CIVIL", "KOMPAKT", "Dunara Pikó 1.0", "Pikó 1.0", 620000, "BELEPO", "BENZIN", 35, 0, 5.0, 0, 52, 158, 900, 4, 2023, "B", "issi2", "SZEMELY", "Vidám színekben kapható városi kisautó. Belvárosi szűk utcákra tervezve."),
 ("DUNARA_PRERI", 0, "DUNARA", "KISAUTO", "CIVIL", "KOMPAKT", "Dunara Préri 1.4", "Préri 1.4", 820000, "BELEPO", "BENZIN", 40, 0, 6.0, 0, 70, 175, 1080, 4, 2022, "B", "prairie", "SZEMELY", "Sportos ferdehátú kisautó fiataloknak, élénk kormányzással."),
 ("PANNON_CITY", 1, "DUNARA", "KISAUTO", "CIVIL", "KOMPAKT", "Dunara City 1.2", "City 1.2", None, "BELEPO", "BENZIN", 40, 0, 6.0, 0, 60, 168, 980, 5, 2021, "B", "blista", "SZEMELY", "Felszereltebb városi kisautó. (A régi ára változatlan; a 10.1-es profil 780 ezret javasol.)"),
 # --- családi ---
 ("DUNARA_TAVASZ", 0, "DUNARA", "CSALADI", "CIVIL", "SZEDAN", "Dunara Tavasz 2.0", "Tavasz 2.0", 1200000, "KOZEP", "BENZIN", 55, 0, 7.5, 0, 96, 190, 1400, 5, 2021, "B", "premier", "SZEMELY", "Klasszikus családi szedán, kényelmes futóművel és nagy csomagtérrel."),
 ("DUNARA_HARGITA", 0, "DUNARA", "CSALADI", "CIVIL", "SZEDAN", "Dunara Hargita 2.4", "Hargita 2.4", 1600000, "KOZEP", "BENZIN", 60, 0, 8.5, 0, 110, 195, 1550, 5, 2020, "B", "stanier", "SZEMELY", "Nagy, tekintélyes szedán – taxisok és flották kedvence."),
 ("DUNA_HIBRID", 1, "VOLTERA", "CSALADI", "CIVIL", "SZEDAN", "Voltera Hibrid 1.8 szedán", "Hibrid 1.8", None, "KOZEP", "HIBRID", 43, 1.3, 4.5, 0, 90, 180, 1400, 5, 2023, "B", "asea", "SZEMELY", "Benzin–elektromos hibrid családi szedán. Városban szinte csak villannyal megy."),
 ("PANNON_SEDAN", 1, "DUNARA", "CSALADI", "CIVIL", "SZEDAN", "Dunara Szedán 1.6", "Szedán 1.6", None, "KOZEP", "BENZIN", 50, 0, 7.0, 0, 85, 185, 1250, 5, 2019, "B", "asea", "SZEMELY", "Egyszerű, tartós szedán. (A régi ára változatlan; a 10.1-es profil 1,6 milliót javasol.)"),
 # --- kombik ---
 ("TISZA_KOMBI", 1, "DUNARA", "KOMBI", "CIVIL", "KOMBI", "Dunara Tisza Kombi 2.0 TDI", "Tisza Kombi 2.0 TDI", None, "KOZEP", "DIZEL", 55, 0, 5.8, 0, 110, 205, 1500, 5, 2022, "B", "regina", "SZEMELY", "Modern dízel kombi hosszú utakra, nagy csomagtérrel."),
 ("DUNA_KOMBI", 1, "DUNARA", "KOMBI", "CIVIL", "KOMBI", "Dunara Duna Kombi TDI", "Duna Kombi TDI", None, "KOZEP", "DIZEL", 55, 0, 6.0, 0, 100, 195, 1480, 5, 2020, "B", "regina", "SZEMELY", "Családi dízel kombi. (A régi ára változatlan; a 10.1-es profil 1,9 milliót javasol.)"),
 ("DUNARA_INGO", 0, "DUNARA", "KOMBI", "CIVIL", "KOMBI", "Dunara Ingó Kombi 1.9", "Ingó Kombi 1.9", 980000, "KOZEP", "DIZEL", 55, 0, 6.2, 0, 81, 180, 1420, 5, 2016, "B", "ingot", "SZEMELY", "Szögletes, praktikus kombi. Kertészek és kisiparosok bevált társa."),
 # --- SUV-k ---
 ("BAKOR_SERRA", 0, "BAKOR", "SUV", "CIVIL", "SUV", "Bakor Serra 2.0", "Serra 2.0", 1600000, "KOZEP", "BENZIN", 60, 0, 8.8, 0, 110, 185, 1650, 5, 2021, "B", "serrano", "SZEMELY", "Kompakt városi SUV magas üléspozícióval."),
 ("BAKOR_MECSEK", 0, "BAKOR", "SUV", "CIVIL", "SUV", "Bakor Mecsek 2.5 4x4", "Mecsek 2.5 4x4", 1900000, "KOZEP", "DIZEL", 70, 0, 9.0, 0, 120, 175, 1900, 5, 2018, "B", "seminole", "SZEMELY", "Klasszikus összkerekes SUV földutakra és hétvégi kirándulásokhoz."),
 ("BAKOR_VERTES", 0, "BAKOR", "SUV", "CIVIL", "SUV", "Bakor Vértes 3.0 4x4", "Vértes 3.0 4x4", 3400000, "PREMIUM", "DIZEL", 80, 0, 10.5, 0, 170, 190, 2300, 7, 2023, "B", "granger", "SZEMELY", "Hétüléses, nagy terepjáró. Vontatásra és nagycsaládnak."),
 ("TISZA_SUV", 1, "BAKOR", "SUV", "CIVIL", "SUV", "Bakor Terra 4x4", "Terra 4x4", None, "PREMIUM", "DIZEL", 75, 0, 9.5, 0, 180, 210, 2200, 5, 2024, "B", "baller", "SZEMELY", "Prémium terepjáró luxus-belsővel. (A régi ár változatlan.)"),
 # --- prémium ---
 ("HEGYVIDEK_LUX", 1, "PANNOR", "PREMIUM", "CIVIL", "PREMIUM", "Pannor Lux V6", "Lux V6", None, "PREMIUM", "BENZIN", 70, 0, 10.0, 0, 250, 250, 1850, 5, 2024, "B", "schafter2", "SZEMELY", "Pannor csúcsszedán V6 motorral, bőrbelsővel, csendes utastérrel."),
 ("PANNOR_ORACIO", 0, "PANNOR", "PREMIUM", "CIVIL", "PREMIUM", "Pannor Oráció Kupé", "Oráció Kupé", 4600000, "PREMIUM", "BENZIN", 65, 0, 10.5, 0, 240, 250, 1750, 4, 2023, "B", "oracle", "SZEMELY", "Kétajtós luxuskupé hosszú túrákra."),
 ("PANNOR_KONZUL", 0, "PANNOR", "PREMIUM", "CIVIL", "PREMIUM", "Pannor Konzul 4.0", "Konzul 4.0", 4950000, "PREMIUM", "BENZIN", 80, 0, 11.5, 0, 300, 250, 2050, 5, 2024, "B", "cognoscenti", "SZEMELY", "Reprezentatív limuzin üzletembereknek és diplomatáknak."),
 ("ZEMPLEN_CLASSIC", 1, "PANNOR", "PREMIUM", "CIVIL", "KLASSZIKUS", "Pannor Zemplén 1972 Klasszik", "Zemplén 1972", None, "SPORT", "BENZIN", 55, 0, 12.0, 0, 120, 180, 1450, 2, 1972, "B", "peyote", "SZEMELY", "Restaurált veterán kabrió – gyűjtői darab."),
 # --- sport ---
 ("TURVEX_KEKES", 0, "TURVEX", "SPORT", "CIVIL", "SPORT", "Turvex Kékes RS", "Kékes RS", 5600000, "SPORT", "BENZIN", 60, 0, 10.5, 0, 260, 255, 1450, 4, 2024, "B", "elegy2", "SZEMELY", "Versenyhangolású sportkupé turbómotorral."),
 ("TURVEX_BUKK", 0, "TURVEX", "SPORT", "CIVIL", "SPORT", "Turvex Bükk Roadster", "Bükk Roadster", 6800000, "SPORT", "BENZIN", 65, 0, 12.5, 0, 320, 270, 1400, 2, 2023, "B", "banshee", "SZEMELY", "Hosszú orrú, kétüléses roadster V8 hanggal."),
 ("BALATON_GTS", 1, "TURVEX", "SPORT", "CIVIL", "SPORT", "Turvex Balaton GTS", "Balaton GTS", None, "SPORT", "BENZIN", 60, 0, 11.0, 0, 280, 260, 1500, 4, 2024, "B", "sultan", "SZEMELY", "Négyajtós sportszedán összkerékhajtással."),
 ("MATRA_GT", 1, "TURVEX", "SPORT", "CIVIL", "SZUPER", "Turvex Mátra GT Coupé", "Mátra GT", None, "SZUPER", "BENZIN", 64, 0, 13.0, 0, 380, 300, 1450, 2, 2024, "B", "comet2", "SZEMELY", "Farmotoros sportkupé, a márka zászlóshajója a pályán."),
 ("HUNNIA_V12_S", 1, "TURVEX", "SPORT", "CIVIL", "SZUPER", "Turvex Hunnia V12 Stradale", "Hunnia V12 Stradale", None, "SZUPER", "BENZIN", 90, 0, 18.0, 0, 735, 350, 1550, 2, 2025, "B", "adder", "SZEMELY", "Közúti szuperautó V12 motorral."),
 ("BALATON_RS", 1, "TURVEX", "SPORT", "CIVIL", "SZUPER", "Turvex Balaton RS Turbo", "Balaton RS Turbo", None, "SZUPER", "BENZIN", 60, 0, 13.5, 0, 450, 300, 1480, 4, 2025, "B", "sultan", "SZEMELY", "A Balaton GTS versenyváltozata – utcai rendszámmal."),
 ("HUNNIA_V12", 1, "TURVEX", "SPORT", "CIVIL", "SZUPER", "Turvex Hunnia V12 Corsa", "Hunnia V12 Corsa", None, "SZUPER", "BENZIN", 90, 0, 19.0, 0, 800, 360, 1500, 2, 2025, "B", "adder", "SZEMELY", "Limitált szériás pályaautó. (A régi ár változatlan; a 10.1-es profil 48 milliót javasol.)"),
 # --- furgonok és haszonjárművek ---
 ("ALFOLD_FURGON", 1, "CSEPRA", "FURGON", "FURGON", "FURGON", "Csepra Alföld Furgon L2H2", "Alföld L2H2", None, "KOZEP", "DIZEL", 75, 0, 9.0, 0, 100, 160, 2100, 3, 2023, "B", "speedo", "TEHER", "Közepes méretű áruszállító furgon vállalkozásoknak."),
 ("RABA_VAN", 1, "CSEPRA", "FURGON", "FURGON", "FURGON", "Csepra Cargo Van", "Cargo Van", None, "KOZEP", "DIZEL", 70, 0, 10.0, 0, 120, 165, 2200, 3, 2022, "B", "speedo", "TEHER", "Hosszított dobozos furgon (korábbi munkanév: „Rába Cargo”). A régi ár változatlan; a 10.1-es profil 3,4 milliót javasol."),
 ("CSEPRA_KISBUSZ", 0, "CSEPRA", "FURGON", "FURGON", "FURGON", "Csepra Kisbusz 9 fős", "Kisbusz 9", 2100000, "KOZEP", "DIZEL", 75, 0, 9.5, 0, 110, 165, 2150, 9, 2022, "B", "rumpo", "SZEMELY", "Kilencüléses kisbusz sportegyesületeknek, iskolabuszként, transzfernek."),
 ("CSEPRA_TEHER", 0, "CSEPRA", "FURGON", "FURGON", "FURGON", "Csepra Teherfurgon", "Teherfurgon", 1950000, "KOZEP", "DIZEL", 70, 0, 9.2, 0, 96, 160, 2050, 3, 2020, "B", "burrito3", "TEHER", "Ablak nélküli áruszállító furgon – futárcégek alapjárműve."),
 ("ALFOLD_PLATO", 1, "CSEPRA", "FURGON", "HASZON", "KISTEHER", "Csepra Plató 3,5 t", "Plató 3,5 t", None, "KOZEP", "DIZEL", 80, 0, 11.0, 0, 120, 150, 2400, 3, 2021, "B", "bison", "TEHER", "Platós kisteherautó építkezésre és kertészetbe."),
 # --- tehergépjárművek ---
 ("RABA_TRUCK", 1, "RADON", "TEHER", "KAMION", "TEHER", "Rádon H18 pótkocsis teherautó", "H18", None, "SZOLGALATI", "DIZEL", 300, 0, 28, 0, 260, 110, 9000, 2, 2021, "C", "mule", "TEHER", "Közepes tehergépjármű dobozos felépítménnyel (korábbi munkanév: „Rába H18”)."),
 ("MAGYAR_TEHER_18", 1, "RADON", "TEHER", "KAMION", "TEHER", "Rádon T18 nyerges vontató", "T18", None, "SZOLGALATI", "DIZEL", 600, 0, 32, 0, 330, 105, 8000, 2, 2022, "CE", "phantom", "TEHER", "Nyerges vontató nemzetközi és belföldi fuvarozáshoz."),
 # --- motorok ---
 ("TURVEX_ROBOGO", 0, "TURVEX", "MOTOR", "MOTOR", "MOTOR", "Turvex Robogó 50", "Robogó 50", 280000, "REGI_HASZNALT", "BENZIN", 6, 0, 2.5, 0, 3, 45, 90, 2, 2015, "AM", "faggio", "MOTOR", "Olcsó, kis robogó – pizzafutároknak és diákoknak."),
 ("KORONA_250", 1, "TURVEX", "MOTOR", "MOTOR", "MOTOR", "Turvex Korona 250 Túra", "Korona 250", None, "BELEPO", "BENZIN", 15, 0, 3.5, 0, 20, 140, 160, 2, 2022, "A2", "bati", "MOTOR", "Kezdő túramotor A2 jogosítványhoz."),
 ("CSEPEL_250", 1, "TURVEX", "MOTOR", "MOTOR", "MOTOR", "Turvex Sárkány 250 Street", "Sárkány 250", None, "KOZEP", "BENZIN", 12, 0, 3.0, 0, 18, 130, 150, 2, 2023, "A2", "faggio2", "MOTOR", "Retró utcai motor (korábbi munkanév: „Csepel 250”)."),
 ("TURVEX_PCJ", 0, "TURVEX", "MOTOR", "MOTOR", "MOTOR", "Turvex PCJ 600", "PCJ 600", 1100000, "KOZEP", "BENZIN", 17, 0, 5.0, 0, 75, 230, 190, 2, 2021, "A", "pcj", "MOTOR", "Középkategóriás sportmotor."),
 ("BAKOR_ENDURO", 0, "BAKOR", "MOTOR", "MOTOR", "MOTOR", "Bakor Enduro 450", "Enduro 450", 980000, "KOZEP", "BENZIN", 9, 0, 4.0, 0, 38, 140, 115, 1, 2022, "A", "sanchez", "MOTOR", "Könnyű terepmotor erdei ösvényekre."),
 # --- elektromos ---
 ("VOLTA_E1", 1, "VOLTERA", "ELEKTROMOS", "CIVIL", "KOMPAKT", "Voltera E1 városi", "E1", None, "BELEPO", "ELEKTROMOS", 0, 32, 0, 14.0, 60, 140, 1100, 4, 2024, "B", "dilettante", "ZOLD", "Kis hatótávú, olcsó elektromos városi autó."),
 ("VOLTERA_SZEDAN", 0, "VOLTERA", "ELEKTROMOS", "CIVIL", "SZEDAN", "Voltera Áram Szedán", "Áram Szedán", 1850000, "KOZEP", "ELEKTROMOS", 0, 58, 0, 16.5, 150, 175, 1750, 5, 2024, "B", "surge", "ZOLD", "Csendes elektromos családi szedán, 350 km hatótáv."),
 ("VOLTA_E5", 1, "VOLTERA", "ELEKTROMOS", "CIVIL", "PREMIUM", "Voltera E5 Grand", "E5 Grand", None, "PREMIUM", "ELEKTROMOS", 0, 90, 0, 18.0, 300, 220, 2200, 5, 2025, "B", "neon", "ZOLD", "Prémium elektromos gran turismo."),
 ("VOLTERA_VILLAM", 0, "VOLTERA", "ELEKTROMOS", "CIVIL", "SPORT", "Voltera Villám Roadster", "Villám Roadster", 7500000, "SPORT", "ELEKTROMOS", 0, 70, 0, 17.0, 220, 240, 1300, 2, 2024, "B", "voltic", "ZOLD", "Elektromos sportroadster – azonnali nyomaték."),
 ("VOLTERA_RAJ", 0, "VOLTERA", "ELEKTROMOS", "CIVIL", "SPORT", "Voltera Raj GT", "Raj GT", 12000000, "SPORT", "ELEKTROMOS", 0, 95, 0, 19.0, 420, 260, 2000, 4, 2025, "B", "raiden", "ZOLD", "Négyajtós elektromos sportszedán, 0–100 km/h 3 mp alatt."),
]

# szolgálati járművek: (kód, meglévő?, márka, intézmény, kategória, osztály, magyar név, modellnév, ár, hajtás, fivem, rendszámsablon, festés-sablon, egységazonosító-előtag, leírás)
SERVICE = [
 ("RENDOR_JAROR", 0, "DUNARA", "NRSZ", "RENDOR", "RENDOR", "Járőrautó (Dunara Hargita alap)", "Járőr", 8000000, "BENZIN", "police", "RENDOR", "sedan", "NRSZ-J", "Általános járőrszolgálati autó, fényhíddal, NRSZ-festéssel."),
 ("RENDOR_KOZLEKEDES", 0, "PANNOR", "NRSZ", "RENDOR", "RENDOR", "Közlekedésrendészeti autó", "Közlekedési", 9500000, "BENZIN", "police2", "RENDOR", "sedan", "NRSZ-K", "Gyors szedán sebességméréshez és üldözéshez, sárga-kék kockás csíkkal."),
 ("RENDOR_JELOLETLEN", 0, "PANNOR", "NRSZ", "RENDOR", "RENDOR", "Jelöletlen szolgálati autó", "Jelöletlen", 9000000, "BENZIN", "police4", "SZEMELY", "unmarked", "NRSZ-X", "Civil megjelenésű nyomozói autó, rejtett megkülönböztető jelzéssel."),
 ("RENDOR_TISZA", 1, "BAKOR", "NRSZ", "RENDOR", "RENDOR", "Rendőrségi terepjáró (Bakor Terra)", "Terra Rendőr", None, "DIZEL", "sheriff2", "RENDOR", "suv", "NRSZ-T", "Összkerekes járőr-terepjáró külterületre."),
 ("RENDOR_MOTOR", 0, "TURVEX", "NRSZ", "RENDOR", "MOTOR", "Rendőrségi motor", "Rendőr motor", 4200000, "BENZIN", "policeb", "RENDOR", "moto", "NRSZ-M", "Közlekedésrendészeti motorkerékpár."),
 ("RENDOR_KULONLEGES", 0, "RADON", "NRSZ", "RENDOR", "RENDOR", "Különleges egység szállítójárműve", "Különleges", 28000000, "DIZEL", "riot", "RENDOR", "truck", "NRSZ-KE", "Páncélozott csapatszállító a Különleges Beavatkozó Egységnek."),
 ("MENTO_ALFOLD", 1, "CSEPRA", "NMSZ", "MENTO", "MENTO", "Mentőautó", "Mentő", None, "DIZEL", "ambulance", "MENTO", "van", "NMSZ-M", "Felszerelt mentőautó betegellátó térrel."),
 ("MENTO_ESETKOCSI", 0, "BAKOR", "NMSZ", "MENTO", "MENTO", "Esetkocsi", "Esetkocsi", 11000000, "DIZEL", "lguard", "MENTO", "suv", "NMSZ-E", "Gyors reagálású terepjáró mentőtiszttel."),
 ("MENTO_BETEGSZALLITO", 0, "CSEPRA", "NMSZ", "MENTO", "MENTO", "Betegszállító", "Betegszállító", 7000000, "DIZEL", "minivan", "MENTO", "van", "NMSZ-B", "Nem sürgős betegszállítás kerekesszékes rámpával."),
 ("MENTO_ORVOSI", 0, "BAKOR", "NMSZ", "MENTO", "MENTO", "Mentőorvosi jármű", "Mentőorvosi", 12500000, "DIZEL", "granger", "MENTO", "suv", "NMSZ-O", "Rohamkocsi-orvos gyors kiérkezéséhez."),
 ("TUZOLTO_MATYAS", 1, "RADON", "NKSZ", "TUZOLTO", "TUZOLTO", "Tűzoltóautó", "Tűzoltó", None, "DIZEL", "firetruk", "TUZOLTO", "truck", "NKSZ-T", "Vízszállító gyorsbeavatkozó gépjárműfecskendő."),
 ("TUZOLTO_MUSZAKI", 0, "RADON", "NKSZ", "TUZOLTO", "TUZOLTO", "Műszaki mentőjármű", "Műszaki mentő", 42000000, "DIZEL", "mule", "TUZOLTO", "truck", "NKSZ-MM", "Darus műszaki mentő balesetekhez és feszítővágóval."),
 ("TUZOLTO_PARANCSNOKI", 0, "BAKOR", "NKSZ", "TUZOLTO", "TUZOLTO", "Parancsnoki jármű", "Parancsnoki", 13000000, "DIZEL", "fbi2", "TUZOLTO", "suv", "NKSZ-P", "Kárhelyparancsnoki terepjáró."),
 ("VAROSI_BUSZ_12", 1, "IKARON", "NKV", "BUSZ", "BUSZ", "Kék városi busz (12 m, szóló)", "Városi 12", None, "DIZEL", "bus", "BUSZ", "bus", "NKV", "Alacsony padlós szóló városi autóbusz. (A korábbi „csuklós” megnevezés téves volt.)"),
 ("IKARON_CSUKLOS", 0, "IKARON", "NKV", "BUSZ", "BUSZ", "Csuklós városi busz (18 m)", "Városi 18", 68000000, "DIZEL", None, "BUSZ", "bus", "NKV", "NEM ELÉRHETŐ A FIVEM-BEN: a GTA V-ben nincs csuklós buszmodell. Csak webes katalógustétel; saját modellt igényel."),
 ("PANNON_TAXI", 1, "DUNARA", "TAXI", "TAXI", "TAXI", "Sárga taxi (Dunara Hibrid)", "Taxi", None, "HIBRID", "taxi", "TAXI", "taxi", "TX", "Sárga, tetőjeles városi taxi."),
 ("NKV_SZOLGALATI", 0, "CSEPRA", "NKV", "KOZUT", "KOZUT", "Közlekedési szolgálati jármű", "NKV szolgálati", 5200000, "DIZEL", "utillitruck3", "KOZUT", "pickup", "NKV-SZ", "Forgalomirányítók és jegyellenőrök szolgálati pickupja."),
 ("KOZUT_SEPRO", 1, "CSEPRA", "NKK", "KOZUT", "KOZUT", "Közútkezelő szolgálati teherautó", "Közútkezelő", None, "DIZEL", "utillitruck", "KOZUT", "truck", "NKK", "Narancssárga közútkezelő jármű villogóval."),
 ("AUTOMENTO", 0, "RADON", None, "HASZON", "TEHER", "Autómentő", "Autómentő", 9500000, "DIZEL", "towtruck", "TEHER", "truck", "MENTO-A", "Darus autómentő a CORE 9.0 vontatási munkákhoz."),
 ("HULLADEK", 0, "RADON", "NKK", "KOZUT", "KOZUT", "Hulladékgyűjtő", "Kukásautó", 32000000, "DIZEL", "trash", "KOZUT", "truck", "HULL", "Tömörítős hulladékgyűjtő a köztisztasági munkákhoz."),
 ("FUTAR", 0, "CSEPRA", None, "FURGON", "FURGON", "Futárszolgálati furgon", "Futár", 2300000, "DIZEL", "boxville2", "TEHER", "van", "FUT", "Dobozos csomagszállító futárcégeknek."),
 ("EPITO_MIXER", 0, "RADON", None, "EPITOIPARI", "EPITOIPARI", "Betonmixer", "Mixer", 30000000, "DIZEL", "mixer", "EPITOIPARI", "truck", "EPI", "Mixerkocsi az építőipari projektekhez."),
 ("EPITO_KOTRO", 1, "CSEPRA", None, "EPITOIPARI", "EPITOIPARI", "Lánctalpas tológép", "Tológép", None, "DIZEL", "bulldozer", "EPITOIPARI", "machine", "EPI", "Földmunkagép. (A korábbi „gumikerekes kotró” név nem illett a modellhez.)"),
 ("MEZO_TRAKTOR", 1, "CSEPRA", None, "MEZOGAZDASAGI", "MEZOGAZDASAGI", "Mezőgazdasági traktor", "Traktor 120", None, "DIZEL", "tractor2", "MEZOGAZDASAGI", "machine", "MEZO", "120 LE-s traktor a CORE 9.0 földművelési munkákhoz."),
]

INSTITUTIONS = [
 {"code":"NRSZ","name":"Nemesis Rendészeti Szolgálat","short":"NRSZ","text":"RENDŐRSÉG","colors":["#0B3D91","#FFFFFF","#F2C200"],"desc":"Fiktív rendőri szervezet. A valós magyar rendőrség kék-fehér színvilága csak hangulati referencia; az embléma, a betűtípus-elrendezés és a felirat saját.","emblem":"star"},
 {"code":"NMSZ","name":"Nemesis Mentőszolgálat","short":"NMSZ","text":"MENTŐK","colors":["#FFFFFF","#D7263D","#FFD23F"],"desc":"Fiktív mentőszolgálat. Fehér alap, piros-sárga fényvisszaverő sávok; saját életcsillag-jellegű, de eltérő embléma.","emblem":"cross"},
 {"code":"NKSZ","name":"Nemesis Katasztrófavédelmi és Tűzoltó Szolgálat","short":"NKSZ","text":"TŰZOLTÓSÁG","colors":["#B3001B","#FFFFFF","#FFC72C"],"desc":"Fiktív tűzoltóság, piros alap fehér-sárga csíkozással.","emblem":"flame"},
 {"code":"NKV","name":"Nemesis Közlekedési Vállalat","short":"NKV","text":"NKV","colors":["#0057B8","#FFFFFF","#8CC8FF"],"desc":"Fiktív közösségi közlekedési társaság – kék buszok, fehér felirat.","emblem":"wheel"},
 {"code":"NKK","name":"Nemesis Közútkezelő","short":"NKK","text":"KÖZÚTKEZELŐ","colors":["#F57C00","#FFFFFF","#333333"],"desc":"Fiktív közútkezelő és köztisztasági szolgálat – narancs alap.","emblem":"cone"},
 {"code":"TAXI","name":"Nemesis Taxi","short":"TAXI","text":"TAXI","colors":["#FFD400","#111111","#FFFFFF"],"desc":"Egységes sárga taxiarculat a városi taxisoknak.","emblem":"taxi"},
 {"code":"NBV","name":"Nemesis Büntetés-végrehajtás","short":"NBV","text":"BÜNTETÉS-VÉGREHAJTÁS","colors":["#3B3F46","#FFFFFF","#9AA3AD"],"desc":"Fiktív büntetés-végrehajtási szervezet (börtönőrök, fogvatartottak).","emblem":"key"}
]

def build():
    root = os.path.join(os.path.dirname(__file__), '..', 'data')
    cols = ["code","existing","brand","segment","category","class","hu_name","model","price","tier","fuel","tank_l","battery_kwh","cons_l100","cons_kwh100","power_kw","top_speed","weight_kg","seats","year","license","fivem","plate_template","desc"]
    civil = [dict(zip(cols, r)) for r in CIVIL]
    scols = ["code","existing","brand","institution","category","class","hu_name","model","price","fuel","fivem","plate_template","livery","unit_prefix","desc"]
    svc = [dict(zip(scols, r)) for r in SERVICE]
    json.dump({"civil": civil, "service": svc}, open(os.path.join(root, 'vehicles.json'), 'w'), ensure_ascii=False, indent=1)
    json.dump(INSTITUTIONS, open(os.path.join(root, 'institutions.json'), 'w'), ensure_ascii=False, indent=1)
    return civil, svc

if __name__ == '__main__':
    c, s = build(); print(len(c), 'civil,', len(s), 'szolgálati')
