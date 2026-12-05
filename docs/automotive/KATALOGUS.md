# Katalógus-kezelés

- Lista és szűrés: `GET /api/auto/catalog?category=&tier=&all=1`; rendszámsablonok: `GET /api/auto/plates`.
- Tulajdonosi szerkesztés: `PATCH /api/owner/auto/models/:code` – minden mező (ár, név, sáv, kategória, hajtás, adatlap, licencstátusz, platformleképezés, integrációs állapot, rendszámsablon, kereskedésben kapható, aktív), **kötelező indoklással**, előtte/utána értékkel az auditnaplóba. A meglévő járművek vételára és a futó szerződések nem változnak.
- Új típus: `POST /api/owner/auto/models`; `LICENCELT` státusz csak `licenseProof` megadásával.
- GTA VI azonosító csak „HIVATALOS:” előtaggal (a hivatalos dokumentáció megjelenése után); kitalált azonosító: `NO_FAKE_GTA6_ID`.
- A teljes katalógus: [`../MAGYAR_JARMUKATALOGUS_10.0.md`](../MAGYAR_JARMUKATALOGUS_10.0.md).
