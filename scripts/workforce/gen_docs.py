"""CORE 9.0 – szakmánkénti modul-dokumentáció generálása a professions.py-ból (docs/modulok/nemesis-wf-*.md)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import professions as P

CAT = {'TRANSPORT': 'Szállítás és logisztika', 'TECHNICAL': 'Műszaki', 'CONSTRUCTION': 'Építőipar', 'RESOURCE': 'Nyersanyag és termelés', 'COMMERCIAL': 'Kereskedelem és szolgáltatás', 'PUBLIC': 'Közszolgálat'}
VER = {'ADAPTER': 'hiteles játékadapter (teszten: Mock, csak teszt-fiók)', 'SERVER': 'szerver (a valódi készlet- / főkönyvi művelet maga az igazolás)', 'CUSTOMER': 'a megrendelő ügyfél', 'SUPERVISOR': 'a munkáltató vezetője – négy szem elve (a végző nem igazolhatja magát)'}
REW = {'PIECE': 'darabbér (a szerződés egységára × egység) + szerződés szerinti jutalék', 'COMMISSION': 'jutalék a valódi ügylet nettó értékéből (szerződés: jutalék bázispont)', 'CONTRACT': 'a műszak igazolt aktív ideje fizet (órabér); a feladat a teljesítmény-nyilvántartásba kerül'}
EXTRA = {
  'TAXIS': ['Végpontok: `POST /api/work/taxi/availability`, `POST /api/work/taxi/request` (telefon), `POST /api/work/taxi/:id/cancel`, `GET /api/work/taxi/rides`.',
            'Viteldíj = alapdíj + km-díj × adapter által mért távolság + percdíj × mért idő (felső korláttal; `wf_taxi_*`). A kliens nem adhat meg árat.',
            'NPC-utas (`NPC_TAXI` profil) kizárólag tesztkörnyezetben (`demand_test_only_profiles`, éles környezetben tiltva).'],
  'KAMIONSOFOR': ['A CORE 3.1 szállítmányokra épül: `POST /api/work/freight/:shipment/dispatch` kiírja a fuvart; a felrakodás (`CARGO_LOADED`) a valódi `pickupTx`-et, a lerakodás (`CARGO_UNLOADED`, rakománysérüléssel) a `deliverTx`-et hívja.',
                  'Dupla rakomány ellen: ismételt / késve érkező adaptereseménynél nincs második felrakodás vagy kifizetés.'],
  'BUSZSOFOR': ['Járat indítása a menetrend egy indulására (`POST /api/work/bus/start`), naponta egyszer. A megállókat `BUS_STOP` bridge-esemény igazolja, sorrendben; a járat csak minden megálló után zárható.',
                'Jegy: `POST /api/work/bus/ticket` (TICKET főkönyvi tétel az üzemeltetőnek), érvényesítés egyszer: `POST /api/work/bus/validate`.'],
  'FUTAR': ['A csomag valódi tárgy: feladáskor a feladó inventoryjából PARCEL tárolóba kerül (másolat nincs), a díj letétbe; a címzett igazolásakor a címzetthez, a díj a futárcéghez.',
            'Sikertelen kézbesítés (`POST /api/work/parcels/:id/fail`) a beállított kísérletszám után visszaküldés és díj-visszatérítés.'],
  'AUTOMENTO': ['Telefonos rendelés (`POST /api/work/tow`), a CORE 8.0 lefoglalásnál automatikus rendőrségi elszállítás (a díjat a RENDORSEG költségvetése fizeti), NPC-vontatás csak tesztkörnyezetben.'],
  'AUTOSZERELO': ['Munkalap: diagnosztika felvételkor (virtuális hibakód a jármű állapotából), árajánlat (`POST /api/work/service/tasks/:id/quote` – alkatrészár a szabályozott sávban, minimális munkadíj), ügyféljóváhagyás, alkatrész a műhely készletéből, javítás minimális szerverideje = munkaperc (felső korláttal), garancia (`wf_warranty_days`) – garanciális javítás 0 NFt.',
                  'A részletes járműfizika a CORE 10.0 része.'],
  'EPITOIPARI': ['Árajánlat fázisokkal (`POST /api/work/construction/quote`), elfogadás, fázisindítás anyagfoglalással a kivitelező raktárából, a fázis feladatát a szakma (kőműves, festő …) dolgozója vállalja, alvállalkozó lehetséges; teljesítésigazolás (négy szem) → részszámla; átadás-átvétel.',
                 'Absztrakt feladatok – a GTA VI térkép nem módosul.'],
  'MEZOGAZDASAGI': ['Földterület vétele / bérlete (`/api/work/land/:id/buy|lease`), vetés a cég raktárában lévő vetőmagból, növekedési idő, betakarítás a cég raktárába (hozam × terület × talajminőség; gép nélkül 70%).',
                    'A korábbi bemenet nélküli FARM-receptek (BUZA_TERMESZTES, PAMUT_TERMESZTES) kikapcsolva – nincs végtelen nyersanyag.'],
  'BANYASZ': ['Véges, naponta regenerálódó lelőhely (`resource_nodes`): kapacitás, elérhető mennyiség, regeneráció, feladatonkénti maximum, üzemeltetési költség – mindegyik tulajdonosi felületen állítható.'],
  'SZAKACS': ['Étlap (`POST /api/work/restaurant/:bid/menu`, ár szabályozott sávban), főzés valódi alapanyagból a cég készletéből, a kész étel a cég készletébe; a vendég rendelése (`POST /api/work/restaurant/:bid/order`) a LIFE-ban elfogyasztható tárgyat ad.'],
  'INGATLANKOZVETITO': ['Megbízás az eladótól (`POST /api/work/realestate/mandate`), a közvetítő vállalja, vásárlás (`POST /api/work/realestate/:id/buy`): vevő → eladó (vételár − díj) + iroda (dokumentált díj, `wf_broker_fee_bps`, alap 3%); a tulajdon a meglévő ingatlan-nyilvántartásban és az `ownership_history`-ben száll át.'],
  'JARMUKERESKEDO': ['Ajánlat a kereskedés flottájából (`POST /api/work/dealer/offer`, ár a katalógusár szabályozott sávjában), a vevő elfogadja: ÁFA-s eladás, a jármű tulajdonjoga átszáll.'],
  'BIZTOSITASI': ['Kötvényajánlat 30 napos periódusokra (`wf_insurance_premium_month`), elfogadáskor a meglévő `vehicles.insured_until` hosszabbodik.'],
  'BIZTONSAGI_OR': ['NINCS rendőrségi jogkör: rendőrségi végpontokhoz nem fér hozzá, nem intézkedhet. Eseményjelentés, és kérésre állampolgári 112-bejelentés (`source=CITIZEN`).', 'Őrzési szerződés ajánlattal; napi díj számlázása ütemezetten.'],
  'UJSAGIRO': ['Saját magyar IC hírportál (`GET /api/work/news`), szerkesztőségi szerepkörök: riporter, szerkesztő, főszerkesztő. Megjelenés csak szerkesztői jóváhagyással (saját cikk nem hagyható jóvá), visszavonás főszerkesztővel.'],
  'KONYVELO': ['Megbízás a cégtől (letétes díj), beszámoló a megbízó cég főkönyvéből (`POST /api/work/accounting/tasks/:id/prepare`); a beszámolót csak a hozzárendelt könyvelő és a megbízó látja.'],
  'UGYVED': ['Megbízás ajánlattal, a díj letétbe; képviselet és lezárás, az ügyfél igazolásakor a díj az irodáé; vitatáskor (`POST /api/work/services/:id/dispute`) visszajár.'],
  'MENTOS': ['A 4.0 diszpécser EMS-eseményei: vállalás, helyszín (adapter), ellátás (kezelési események), szállítás, kórházi átadás (adapter) → a hívás lezárul; szolgálati jelentés.'],
  'TUZOLTO': ['Riasztás: az első egység a műveletirányító, a többi csatlakozik; helyszín / megfékezve / eloltva (adapter), mentés a súlyosságtól függő plafonnal, felhasznált felszerelés csak a karakternél lévő tárgyból, lezárás jelentéssel csak eloltott eseménynél.'],
}

def main():
  out = os.path.join(os.path.dirname(__file__), '..', '..', 'docs', 'modulok'); os.makedirs(out, exist_ok=True)
  idx = []
  for (code, mod, name, cat, job, lic, uni, tools, veh, cap, kinds, desc) in P.PROFESSIONS:
    pub = 'nemesis-' + mod.replace('wf.', 'wf-')
    L = [f'# {name} – `{mod}` (`{pub}`)', '', f'**Kategória:** {CAT.get(cat, cat)} · **Munkakör:** `{job}` · **Verzió:** 9.0.0-dev · **Függőség:** `wf.core`', '', desc, '',
         '## Követelmények és felszerelés', '',
         f'- Szakmai bizonyítvány / engedély: {", ".join(f"`{x}`" for x in lic) or "nincs"} (a képzéshez kötöttek a tulajdonos által kikapcsolhatók: `edu_requirements_enabled`)',
         f'- Munkaruha: {f"`{uni}`" if uni else "—"} · Eszközök: {", ".join(f"`{t}`" for t in tools) or "—"} · Szolgálati jármű osztálya: {veh or "—"}',
         f'- Napi feladatkorlát dolgozónként: {cap} (tulajdonosi felületen állítható, naplózva)', '', '## Feladattípusok és állapotgépek', '']
    for k, t in kinds.items():
      L += [f'### `{k}` – {t["name"]}', '', f'- Állapotok: `OPEN` → ' + ' → '.join(f'`{s}`' for s in t['states']) + ' → `VERIFIED` (megszakítva: `CANCELLED`, sikertelen: `FAILED`)',
            f'- Csak adapterrel elérhető állapotok: ' + (', '.join(f'`{s}` ← `{e}`' for e, s in t['adapter'].items()) or 'nincs (webes / szerveroldali lépések)'),
            f'- Minimális szerveridő: ' + (', '.join(f'`{s}`: {v} mp' for s, v in t['minSeconds'].items()) or '—'),
            f'- Teljesítés igazolója: {VER[t["verify"]]}', f'- Díjazás: {REW[t["reward"]]}', '']
    L += ['## Kiegészítő szabályok', ''] + [f'- {x}' for x in EXTRA.get(code, ['A közös Job Engine szabályai érvényesek.'])] + ['',
      '## Közös biztonsági szabályok (Job Engine)', '',
      '- Feladat csak aktív szerződéssel, szakmai bizonyítvánnyal és jelenléttel igazolt (Game Bridge `WORK_PRESENCE`) műszakban vehető fel; a bér az igazolt aktív percekből (`WORK_ACTIVITY`, percvödrönként egyszer, az eltelt időnél nem több) jár – AFK-farmolás ellen.',
      '- Az állapotgép sorrendje kötött; a fizikai lépéseket webről nem lehet léptetni (`ADAPTER_REQUIRED`); az ismételt adapteresemény nem okoz második lépést vagy kifizetést.',
      '- Saját (vagy saját fiók másik karakterének) megrendelése nem vállalható (`SELF_DEAL`).',
      '- A modul kikapcsolásakor új művelet `MODULE_DISABLED`; a meglévő adatok és pénzügyi tételek megmaradnak.',
      '- A Mock adapter csak teszt-fiók (`users.is_test`) karakterére hathat; éles környezetben tilos.', '',
      '## Konfiguráció', '', '- A Gazdasági szabályozás „Munkaerő (WORKFORCE)” csoportjai (`wf_*`), a szakma aktív állapota, napi korlátja és bizonyítványai (`PATCH /api/owner/work/professions/:code`), a munkakör alapbére (`PATCH /api/owner/work/jobs/:code`).', '',
      '## Jogosultság', '', f'- Játékos: `life.use` + aktív munkaszerződés a szakmában; vezetői lépések: Business 2.0 szerepkör (CEO / MANAGER / OPERATIONS …); tulajdonos: `economy.manage`. IC-jogosultság azonosító: `ic:work.{code.lower()}`.', '',
      '## Játékadapter', '', ('- Események: ' + ', '.join(sorted({f'`WORK_EVENT {e}`' for t in kinds.values() for e in t['adapter']}))) if any(t['adapter'] for t in kinds.values()) else '- Nincs fizikai lépés.',
      '- Állapot: **MOCK_ONLY** – nem működő GTA VI script; kizárólag a Mock adapterrel, elkülönített tesztkörnyezetben tesztelve. A valódi kiérkezés, útvonal, rakodás a jövőbeli hiteles adapter feladata.', '',
      '## Tesztek', '', '- `apps/api/test/core90.e2e.spec.ts`, `apps/api/test/core90b.e2e.spec.ts`', '']
    open(os.path.join(out, pub + '.md'), 'w').write('\n'.join(L)); idx.append((pub, name, mod))
  for pub, name, desc in [('nemesis-job-engine', 'NEMESIS Job Engine', 'wf.core'), ('nemesis-business-2', 'Business 2.0', 'wf.business'), ('nemesis-npc-demand', 'NPC-kereslet', 'wf.demand')]:
    idx.append((pub, name, desc))
  print(len(idx), 'modul')

if __name__ == '__main__': main()
