# Infrastruktúra és szerverkövetelmények – CORE ENGINE 7.0-dev (frissítés)

> Az [`INFRASTRUKTURA_6.0.md`](INFRASTRUKTURA_6.0.md) és az [`INFRASTRUKTURA_5.0.md`](INFRASTRUKTURA_5.0.md) tartalma érvényes; itt a 6.1 és 7.0
> változásai. A konfiguráció **Dockerrel nem futott** ebben a környezetben – élesítés előtt a helyi Docker-teszt kötelező.

## 1. Szolgáltatások

Új szolgáltatás, új konténer, új kimenő kapcsolat **nincs**. Új környezeti változó **nincs**. A fejtörők titka a meglévő `JWT_SECRET`-ből
származik (élesben erős, egyedi érték kötelező – a konfiguráció a gyengét indításkor elutasítja).

## 2. Adatbázis

* Új táblák: ~45 (`0018`), új indexek (`0016`, `0018`, `0020`), új szekvenciák (azonosítók).
* A 6.1 kifejezés-indexei (`id::text`) kis tárhelyet igényelnek; a migráció nagy táblán néhány másodpercig zárolhat – karbantartási ablakban futtasd.
* **`0017` adatmódosító** (telefonszámok cseréje) – egyszeri, a telefonszámos táblák méretével arányos.
* `pg_stat_statements` bekapcsolása ajánlott (a 6.1 vizsgálata ezzel készült): `shared_preload_libraries = 'pg_stat_statements'`.

## 3. Méretezés (javaslat – a 7.0 mérésből, nem garancia)

A 7.0 vegyes mérés (300 felhasználó, 10 perc, 423 kérés/s, ebből 15% Alvilág-felhasználó, 2 vCPU, a terhelő ugyanazon a gépen):
0 hiba; az API 0,67 magot, a PostgreSQL átlagosan 0,34 magot (csúcs 1,04) használt; a gép ~92%-on; memória (PSS) API 680 MB, PostgreSQL 728 MB.
A főkönyv plafonja ezen a gépen ~700–860 könyvelés/s, a mért igény ~55/s (CORE61_TELJESITMENY 5.).

| Profil | Közösség | Ajánlott gép |
|---|---|---|
| Fejlesztés / zárt teszt | ≤ 50 felhasználó | 2 vCPU, 6 GB RAM (ClamAV-val) |
| Indulás | 300 egyidejű felhasználó, LIFE + Alvilág aktív, kevés hang | API + Redis + ClamAV: 4 vCPU, 8 GB; PostgreSQL 2–4 vCPU, 4–8 GB, gyors SSD; LiveKit külön (5.0) |
| Bővített | 300+ felhasználó, sok párhuzamos akció, nagy hangszobák | API: 4–8 vCPU (több `API_WORKERS`, külön `WS_WORKERS` – több maggal mérendő); PostgreSQL: 4–8 vCPU, 16 GB, NVMe |

Ezek a 2 vCPU-s mérés arányosításai, nem célgépen mért értékek. A célgépen, külön terhelő géppel újra kell mérni:
`node dist/loadtest/life.js 300 600` (a 7.0 terhelés az Alvilág-forgalmat is tartalmazza).

## 4. Tárhely (Alvilág)

* Akcióesemények (`crime_events`), nyomnapló (`crime_evidence_log`), feketepiaci tranzakciók, csoporttörténet, ellenőrzőpont-események:
  ~0,3–1 KB / esemény. Automatikus ritkítás / archiválás **nincs** (a LIFE-naplókhoz hasonlóan kidolgozandó).
* A lejárt, be nem gyűjtött nyomok EXPIRED állapotba kerülnek, de nem törlődnek (audit).

## 5. Ütemezett feladatok (`SCHEDULER=on`, egyetlen folyamatban, Redis-zárral)

| Feladat | Gyakoriság | Tartalom |
|---|---|---|
| `CRIME_TICK` | percenként (idempotens kulcs) | esedékes rendőrségi riasztások, lejárt akciók, lejárt nyomok, esedékes tisztázások, razzia-esély, feketepiaci készletpótlás |
| `TERRITORY_CYCLE` | `territory_reward_cycle_h` óránként | területi jutalom (területenként és ciklusonként egyszer) + befolyáscsökkenés |

Kézi indítás: Adminisztráció → Alvilág → „Alvilági ütem most” (`POST /api/uw/owner/tick`).

## 6. Élesítés előtti teendők (7.0, a 6.0-s lista mellett)

1. Helyi Docker-teszt a teljes stackkel; migrációk 0016–0020 egy éles adatbázis **másolatán** (különösen a `0017` telefonszám-csere).
2. Hiteles Game Bridge-adapter a játékszerveren (`CRIME_STEP`, `RACE_CHECKPOINT`, `RACE_FINISH`) – addig a fizikai lépések és a versenyidő nem igazoltak.
3. A bűnözési beállítások (napi kifizetési keret, díjak, várakozások, minimális rendőri létszám) gazdasági szimulációja a szerver méretéhez.
4. Terheléses teszt a célgépen külön terhelő géppel; a WS-szétválasztás mérése több maggal.
5. Erős, egyedi `JWT_SECRET` (a fejtörők titka is ebből származik).
