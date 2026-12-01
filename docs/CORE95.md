# CORE 9.5 FIVEM PREVIEW – első játszható prototípus (fejlesztői)

> Ág: `core-9.5-fivem-preview` · verzió: 9.5.0-dev · tesztplatform: GTA V / FiveM · végcél: GTA VI · pénznem: virtuális NFt.
> **Nem éles rendszer. Valódi FiveM-kliensben még nem tesztelt.** A CORE 10.0 nem kezdődött el.

## Tartalom
1. **FiveM-adapter az API-ban** (`apps/api/src/fivem`) – aláírt szerver–szerver felület, fiókpárosítás, munkamenet, szerveroldali pozíció- és időellenőrzés; minden változás a meglévő szolgáltatásokon (főkönyv, Job Engine, Interaction Engine, rendőrség). Nincs ESX/QBCore. → [`FIVEM_ADAPTER.md`](FIVEM_ADAPTER.md)
2. **FXServer-csomag** (`fivem/`) – 12 NEMESIS-erőforrás, prémium magyar NUI, `server.cfg` (alapból privát), Windows/Linux indítószkript, konfigurációs minták; licenckulcs nélkül. → [`FIVEM_TELEPITES_HU.md`](FIVEM_TELEPITES_HU.md), [`FIVEM_SZERVERKOVETELMENYEK.md`](FIVEM_SZERVERKOVETELMENYEK.md)
3. **Külön FiveM-tesztadatbázis** – `scripts/fivem/init-dev-db.sh` (megjelölt DB), `seed-dev.js` (cégek, szerződések, rendőr, NPC-fuvarok, fedezett tesztkeret).
4. **CORE 9.1 stabilizálás** – gyári munka e2e, idempotencia-audit + 2 javítás, főkönyvi gyors visszajátszás, egységes mérőparancs. → [`CORE91_JAVITASI_JELENTES.md`](CORE91_JAVITASI_JELENTES.md)
5. **Gazdasági újrahangolás** – 3 profil, 4 szimuláció, induló támogatás, taxi, lelőhely, NPC-fedezet. → [`GAZDASAGI_SZIMULACIO_9.5.md`](GAZDASAGI_SZIMULACIO_9.5.md)
6. **Magyar tesztvilág** – külön GTA V-tesztkatalógus (bank, ABC, benzinkút, autóház, kapitányság, taxi- és fuvartelephely, magyar utcanevek és feliratok), sárga taxi, fehér–kék rendőrautó, „ABCD-123” rendszám. A GTA VI-térkép nem változott.

## Jelentések
[`TESZTJELENTES_9.5.md`](TESZTJELENTES_9.5.md) · [`BIZTONSAGI_JELENTES_9.5.md`](BIZTONSAGI_JELENTES_9.5.md) · [`ISMERT_HIBAK_9.5.md`](ISMERT_HIBAK_9.5.md) · [`FIVEM_FUNKCIOLISTA_9.5.md`](FIVEM_FUNKCIOLISTA_9.5.md) (játszható vs. ellenőrizetlen + a helyi tesztlista) · [`MIGRACIO_9.5.md`](MIGRACIO_9.5.md)
