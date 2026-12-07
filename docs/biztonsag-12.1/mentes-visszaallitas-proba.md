# Mentés–visszaállítás próba (2026-12-07, fejlesztői gép)

Módszer: pg_dump -Fc -Z 6 (mint scripts/backup-loop.sh) → pg_restore --list → sha256 → pg_restore új DB-be (--no-owner)

- mentés: nemesis_fivem → 1,7 MB, 1 mp; visszaállítás: 4 mp
- egyezés: 130 főkönyvi tétel, 278 könyvelési sor, egyenleg 0, lánc vége 9ee3690e5030, migráció 0048 – forrás és visszaállított azonos
- teljes hash-lánc-ellenőrzés a visszaállított példányon (GET /api/admin/economy/verify): ok:true, entriesChecked 130, brokenHashChain []
- éles indítás (NODE_ENV=production, érvényes éles konfiguráció) a fejlesztői mentésből visszaállított DB-vel: kilépési kód 1 – DEV_MONEY_IN_PRODUCTION (2 jelölt tétel, 10 000 000 000 NFt)

Korlát: kis (fejlesztői) adatbázison mérve; a nagy DB mentési/visszaállítási ideje és a mentések titkosítása/külső tárolása célgépen igazolandó.
