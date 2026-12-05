# Üzemanyag, töltés, kutak

- **Hajtás**: benzin, dízel, elektromos, hibrid. Típusonként tank (l), akku (kWh), fogyasztás.
- **Állomások**: `fuel_stations` – állami kutak (saját `fuel_station_stock` készlet, napi `fuel_state_daily_delivery_l` szállítás az `AUTO_DAILY` futással), EV-töltők (kW), játékos-üzemeltetésű kutak (a cég `FUEL` telephelyének valódi készletéből).
- **Ár**: állami kút = alapár × (1 + `fuel_dynamic_max_bps` × (1 − készlet-telítettség)) – fogyó készletnél drágul (alap: legfeljebb +30%). Játékos-kút = átlagos beszerzési költség × (1 + árrés), az alapár 80–160%-a közé szorítva. Áram: fix kWh-ár.
- **Tankolás** csak adapterből (`VEHICLE_REFUEL` vagy FiveM `fuel.buy`), kulccsal; a mennyiséget a szerver korlátozza (tank szabad helye, kút készlete); rossz üzemanyag elutasítva (`WRONG_FUEL`); idempotens (azonos eventRef = egy eladás). Játékos-kútnál a bevétel a cégé, az ÁFA az adóbevételé.
- **Termelés-logisztika**: KOOLAJ → BENZIN (meglévő), KOOLAJ → DIZEL (`FINOMITAS_DIZEL`); a kutak készlete a B2B-beszerzéssel és a fuvarozással tölthető. NPC-import: `IMP_BENZIN`, `IMP_DIZEL`.
