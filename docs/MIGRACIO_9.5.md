# Migráció – CORE 9.5 (9.0 → 9.5.0-dev)

| Migráció | Tartalom | Visszafordítható |
|---|---|---|
| `0036_core95_fivem.sql` | `bridge_clients.mode` + `FIVEM_DEV`; `fivem_*` táblák (jelölő, párosítókód, kísérlet, kötés, munkamenet, karakterpozíció, jármű-üzemanyag, útvonal, műveletnapló, jelzések) | igen (új táblák; a CHECK visszaállítható) |
| `0037_core91_ledger_fast_replay.sql` | `ledger_post` új változata: visszajátszás a lánczár nélkül; minden más bitre azonos a 0030-cal | igen (a 0030 függvénytörzse újra futtatható) |

Az alkalmazott migrációk (0001–0035) nem változtak. Éles adatbázison a 0036 üres táblákat hoz létre; a `fivem_dev_db` jelölő **ott üres marad**, így a FiveM-adapter éles adatbázison nem működik.
Ellenőrizve: üres adatbázison teljes migráció (e2e-tesztek) és meglévő fejlesztői adatbázison (`nemesis_dev`, 0036–0037).
