# Szerelő, kopás, tuning (a CORE 9.0 autószerelő szakma bővítése)

A munkalap folyamata változatlan (REQUESTED → DIAGNOSED → QUOTED → APPROVED → IN_REPAIR → DONE → PAID, garancia). Újdonság:

- **Munkafajták**: OLAJCSERE, GUMICSERE, FEKCSERE, AKKUCSERE, MOTORJAVITAS, VALTOJAVITAS, KAROSSZERIA, FESTES (szín), MOSAS, TUNING_MOTOR, TUNING_FUTOMU, TUNING_OPTIKA, FELNI, BELSO (+ a régi REPAIR / MAINTENANCE / TUNING).
- **Diagnosztika** (`AutoHooks.diagnose`): alkotóelemenkénti hibakódok és a javasolt alkatrészek; ha nincs alkotóelem-hiba és a munka nem alkatrészes, a CORE 9.0 diagnosztika marad.
- **Szerelési hatás** (`AutoHooks.done`): a munkalapon szereplő alkatrész nélkül a munka nem zárható (`PARTS_MISSING`). Az alkatrész a műhely készletéből fogy (IN_REPAIR). Tuning/felni/belső: helyenként egy aktív beépített elem (`vehicle_parts_installed`), a jármű értékét a beépített elem alapárának felével növeli. Minden munka szervizkönyv-bejegyzés (előtte/utána állapot, km, műhely, szerelő, alkatrész, költség, garancia).
- **Jogosultság**: csak a műhely aktív szerződéses autószerelője, műszakban, a játékadapter által igazolt jelenléttel (CORE 9.0 szabályok).
- **Alkatrész-kereskedelem**: 17 új cikk (motorolaj, olajszűrő, gumiszett, fékbetét, féktárcsa, akkumulátor, motor- és váltóalkatrész, karosszériaelem, festék, autósampon, tuning-elemek, felni, belső tér, bontott alkatrész). NPC-import vagy B2B. Bontók: bontott alkatrész.
- **A fizikai hatás** (teljesítmény, futómű, optika a játékban) a platformadapter feladata – a szerver csak a beépítés tényét és a jármű adatát tárolja.
