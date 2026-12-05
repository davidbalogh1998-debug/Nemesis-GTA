# Parkolás, útdíj, biztosítás, hatóság

- **Parkolási zónák** (3 alap): óradíj, férőhely; a díj a befejezéskor, megkezdett óránként az önkormányzat számlájára. **Bérlet**: 30 napos zónabérlet (`parking_permits`). Saját garázs: a meglévő ingatlan-garázs.
- **Autópálya**: M0, M1, Lánchíd-díj (HID). Matrica: heti 3500 / havi 6500 / éves 52 000 NFt (nem nehézgépjárműre, a hídra nem érvényes). Kapuáthaladás csak adapterből (`TOLL_PASSAGE`, idempotens); matrica nélkül a díj automatikusan levonódik, fedezethiánynál pótdíjas tartozás (`toll_unpaid_surcharge`), rendezhető.
- **Kötelező biztosítás**: a meglévő `insure` végpont (kincstár). **Casco**: 30 naponként a becsült érték 1,2%-a, önrész a kárérték 10%-a.
- **Kárügy**: csak hiteles forrásból (adapter / rendőrség) rögzített balesetre, a baleset idején érvényes cascóval, 14 napon belül, balesetenként egyszer (egyedi index + soros zár – két párhuzamos bejelentésből egy fizet). Kárbecslés: a jelentett sérülés × a javító alkatrész ára; kifizetés a kincstárból.
- **Műszaki vizsga**: alkotóelem-küszöbök + összállapot; forgalomból kivont jármű nem vizsgáztatható.
- **Mentés, lefoglalás, körözés, kiadás, forgalomból kivonás**: a meglévő rendőrségi (`police/traffic`, BOLO) és közlekedési modulok ugyanazt a járműnyilvántartást használják.
