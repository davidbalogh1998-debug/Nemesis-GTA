# Frissítés 3.1 → 4.0 (migrációs útmutató – fejlesztői kiadás)

> **A 4.0.0-dev nem élesíthető.** Ez az útmutató a fejlesztői és teszt-környezet frissítéséhez készült, illetve a későbbi éles frissítés előkészítéséhez. Élesítés előtt kötelező:
> 1. helyi Docker-teszt ([`DOCKER_HELYI_TESZT.md`](DOCKER_HELYI_TESZT.md)) – a 3.1-re **és** a 4.0-ra is;
> 2. a teljes tesztkészlet (90 teszt) zöld a Docker-környezetben is;
> 3. az [`ISMERT_HIBAK_4.0.md`](ISMERT_HIBAK_4.0.md) „élesítést blokkoló” pontjainak lezárása.

A 4.0 **nem töröl adatot és funkciót**. Egy új migrációt hoz (`0009_government.sql`), új táblákkal és néhány visszafelé kompatibilis oszlopbővítéssel.

## 1. Mentés

```bash
./nemesis.sh dev backup            # élesben: ./nemesis.sh prod backup
```

A fejlesztés során a dev adatbázisról `pg_dump -Fc` mentés készült, mielőtt a 0009 lefutott. A migráció a mentésből visszaállított adatbázison is hibátlanul futott (5 424 meglévő karakterrel).

## 2. Kód (git)

```bash
git fetch
git checkout core-4.0-dev          # a 3.1 a master ágon / v3.1.0 címkén változatlan marad
```

Visszalépés a 3.1-re: `git checkout v3.1.0`. Ehhez a **mentés visszaállítása** is kell, mert a 0009 már lefutott adatbázison a 3.1 kód nem ismeri az új oszlopokat (lásd 6. pont).

## 3. Új környezeti változó

`.env.prod` (lásd `.env.prod.example`):

```
DOCUMENT_SIGNING_SECRET=<legalább 32 karakteres, egyedi, a JWT_SECRET-től KÜLÖNBÖZŐ titok>   # openssl rand -base64 48
```

- A fiktív okmányok digitális aláírókulcsa ebből származik.
- **Soha ne cseréld:** csere után minden korábban kiállított okmány „hamisnak” látszana az ellenőrzéskor.
- Ha nincs megadva, a kulcs a `JWT_SECRET`-ből származik. Élesben ez nem ajánlott, ezért induláskor figyelmeztetés kerül a naplóba.
- A példa-érték (`CSERELD_LE…`) élesben indítási hibát okoz.

## 4. Migráció

```bash
./nemesis.sh dev build && ./nemesis.sh dev up      # az API induláskor futtatja a migrációkat
# vagy: ./nemesis.sh dev migrate
```

| Fájl | Tartalom |
|---|---|
| `0009_government.sql` | lásd alább |

A `0009_government.sql` tartalma:

- **Új főkönyvi számlatípus:** `INSTITUTION`.
- **Új tételtípusok:** `GOV_BUDGET`, `GOV_FEE`, `BAIL`, `BAIL_REFUND`, `DAMAGES`, `MEDICAL_BILL`, `HEALTH_INSURANCE`, `ENFORCEMENT`, `TAX_PAYMENT`.
- **`gov_counters` / `gov_next_id()`:** egyedi, folyamatos azonosítók.
- **Térkép:** új helyszíntípusok és 12 intézményi székhely.
- **Intézmények:** intézmény-, rang-, tag-, eszköz- és készlettáblák.
- **Ügyfélkapu:** okmánytípusok, kérelmek, okmányok (aláírás, megváltoztathatatlanság), okmányesemények, időpontok, panaszok, bírságok, adóbevallások, adótartozások.
- **Rendőrség:** esetek, érintettek, esetnapló, bizonyíték és őrzési lánc, tanúvallomás, feljelentés, elfogatóparancs, körözés, letartóztatás, lekérdezési napló.
- **Diszpécser:** egységek, hívások, hozzárendelések, eseménynapló.
- **Egészségügy:** adatlap, események, recept, biztosítás, számla.
- **Igazságszolgáltatás:** verziózott törvénykönyv, bírósági ügyek, tárgyalás, ítélet (megváltoztathatatlan), fellebbezés, óvadék, végrehajtás.
- **BV:** fogvatartottak, munka, látogatás, jelenlét.
- **Közlekedés:** KRESZ-kérdések (12), vizsgák, büntetőpontok, parkolási engedély, átírás.
- **Kiinduló adatok:** 12 intézmény (mindegyik saját 0 egyenlegű számlával), 28 rang, 10 okmánytípus, 19 tényállás – a törvények 2026-01-01-től hatályosak.

**Visszafelé kompatibilis oszlopbővítések** (meglévő adat nem változik):

| Tábla | Változás |
|---|---|
| `vehicles` | `owner_character_id` nullázható (intézményi jármű esetén); új `owner_institution_id` és `vehicles_one_owner` CHECK (pontosan egy tulajdonos); `registration_status` (alap `ACTIVE`), `inspection_valid_until` |
| `employment_contracts`, `payroll_runs` | `institution_id` (nullázható) |
| `criminal_records` | `law_id`, `verdict_id`, `kind` (nullázhatók / alapértékkel) |
| `ownership_history` | új fajták: `REGISTRY_TRANSFER`, `ENFORCEMENT` |
| `stock_movements` | új ok: `INSTITUTION_SALE` |
| `job_types` | új munkakörök: `TUZOLTO`, `KOZSZOLGALAT` |

A migráció ellenőrzése a fejlesztői környezetben:

- üres adatbázison a teljes lánc (0001 → 0009) lefutott;
- a 3.1-es dev adatbázis mentésén is lefutott;
- a tesztadatbázison minden tesztfutáskor újra lefut.

## 5. A migráció után

1. Owner → Adminisztráció → **Állam**:
   - nevezz ki intézményvezetőket („Tag kinevezése”, *Intézményvezető* jelöléssel);
   - utalj költségvetést az intézményeknek.
   
   Az intézményi számlák **0 egyenleggel** indulnak, ezért szolgálati jármű vagy beszerzés csak költségvetés után lehetséges.
2. Ellenőrizd a törvénykönyvet, és szükség szerint hirdess új verziót.
3. Az ütemező (`SCHEDULER=on`) 5 percenként `PRISON_TICK` eseményt tervez. A jogerőre emelkedés (`VERDICT_FINAL`) ítéletenként egyszer, a fellebbezési határidőkor fut le.
4. A `prison_time_mode` alapértéke `REAL`. **Az `ONLINE` módot csak működő játékszerver-jelenlét (Game Bridge `CHARACTER_STATE`) mellett kapcsold be**, különben a fogvatartottak ideje nem telik.

## 6. Visszaállítás (rollback)

```bash
./nemesis.sh dev down
# mentés visszaállítása (pg_restore / nemesis.sh restore), majd:
git checkout v3.1.0 && ./nemesis.sh dev up
```

A 0009 visszafordítására nincs „down” migráció (a migrációs rendszer csak előre halad). A biztonságos visszalépés a mentés visszaállítása.
