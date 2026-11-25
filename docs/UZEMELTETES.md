# Üzemeltetés

## Fejlesztői és éles környezet szétválasztása

| | Fejlesztői (`dev`) | Éles (`prod`) |
|---|---|---|
| Beállítások | `.env.dev` (a csomag része) | `.env.prod` (te hozod létre, **soha ne kerüljön gitbe**) |
| Compose projekt | `nemesis-dev` | `nemesis-prod` – külön konténerek, hálózat, kötetek |
| Adatbázis | `nemesis_dev` | `nemesis` |
| Mentések | `backups/dev`, 12 óránként, 7 napig | `backups/prod`, 6 óránként, 30 napig |
| E-mail | csak naplóba + `/api/dev/mail` | valódi SMTP |
| Swagger | be | ki |
| Fejlesztői pénzkészlet | 10 milliárd NFt a kincstárba | nincs (a seed éles módban megtagadja) |
| Portok | 8080 | 80/443, automatikus HTTPS |

A két környezet ugyanazon a gépen is futhat egyszerre, nem látják egymás adatait.

## Első éles indítás

```bash
cp .env.prod.example .env.prod
# szerkeszd: SITE_ADDRESS (domain), minden jelszó/titok (openssl rand -base64 48), SMTP, OWNER_*
./nemesis.sh prod up
```
Az első indulás után a tulajdonosi jelszót változtasd meg a felületen, és kapcsold be a 2FA-t.
A domain DNS A-rekordja a szerver IP-jére mutasson – a Caddy magától kér Let's Encrypt tanúsítványt.

## Mentés

- **Automatikus:** a `backup` konténer `BACKUP_INTERVAL_HOURS` óránként `pg_dump -Fc` mentést készít, mellé SHA-256 ellenőrzőösszeget ír, és törli a `BACKUP_KEEP_DAYS`-nál régebbieket.
- **Kézi:** `./nemesis.sh prod backup`
- Ajánlott: a `backups/prod` mappát naponta másold gépen kívülre is (pl. `rclone` felhőtárhelyre, vagy `rsync` egy másik gépre).

## Visszaállítás

```bash
./nemesis.sh prod restore backups/prod/nemesis_20261125_060000.dump
```
Megerősítést kér, a felülírás előtt automatikusan menti a jelenlegi állapotot, majd a visszaállítás után lefuttatja a teljes főkönyv-ellenőrzést. (Kipróbálva: 9350 tételes adatbázis mentése és visszaállítása után a hash-lánc és minden egyenleg hibátlan, a védelmi triggerek aktívak.)

## Költöztetés saját gépről Linux VPS-re (adatvesztés nélkül)

1. VPS: Ubuntu 24.04, min. 4 vCPU / 8 GB RAM a 300 játékoshoz. Telepítsd a Dockert: `curl -fsSL https://get.docker.com | sh`
2. Másold fel a projektet (`scp -r` vagy git).
3. A régi helyen: `./nemesis.sh prod backup`, majd másold át a `.dump` fájlt és a `.env.prod`-ot.
4. Az új helyen: `./nemesis.sh prod up`, majd `./nemesis.sh prod restore <a .dump fájl>`.
5. Állítsd át a DNS-t az új IP-re. A régi szervert csak az ellenőrzés után állítsd le.

Ha élesben már a saját gépeden futott, a 3. lépés előtt állítsd le az API-t (`docker compose … stop api`), hogy a mentés után ne keletkezzen új tétel.

## Frissítés új verzióra

```bash
./nemesis.sh prod backup
git pull            # vagy az új csomag kicsomagolása
./nemesis.sh prod up   # újraépít, a migrációk induláskor automatikusan lefutnak
./nemesis.sh prod verify
```

## Megjegyzés

A konténerképeket a fejlesztői környezetben nem lehetett lefordítani (a Docker Hub nem volt elérhető), a Compose-fájlok szintaxisa ellenőrizve van (`docker compose config`). Minden komponenst (API, PostgreSQL 16, Redis 7, mentés, visszaállítás, terhelésteszt) natívan futtatva teszteltünk. Az első `./nemesis.sh dev up` a saját gépeden lesz az első teljes konténeres futtatás – ha hibát ír, küldd el a kimenetet.
