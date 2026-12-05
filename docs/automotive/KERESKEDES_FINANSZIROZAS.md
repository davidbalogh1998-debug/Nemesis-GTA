# Kereskedelem és finanszírozás

| Művelet | Szabály |
|---|---|
| Új autó | Csak `dealer_sold` és nem `csak_intezmeny` típus. Fizetés: a vevő számlájáról a kincstárba (állami kereskedés). Idempotens (`auto_ops`), 5 párhuzamos azonos kérés = 1 jármű (teszt). |
| Flotta | `businessId` megadásával a cég számlájáról, a cég tulajdonába (vezetői jog kell). |
| Beszámítás | A régi jármű a KOZLEKEDES intézmény (lízingbeadó) tulajdonába kerül a használt készletbe (`auto_tradein_bps` a becsült értékből); terhelt jármű nem számítható be. |
| Használtpiac | Állami készlet (beszámított, visszavett, tulajdonosi feltöltés); járművenkénti zár: két vevő közül egy nyer (`ALREADY_SOLD`); `expectedPrice` árváltozás-védelem. Magánszemélyek közötti eladás: a meglévő Piactér. |
| Tesztvezetés | 15 perces TESZTVEZETES kulcs, díjmentes, automatikusan lezárul. |
| Bérlés | Napi díj (`auto_rental_bps_day` a listaárból) és kaució előre; visszaadáskor (vagy lejáratkor automatikusan) a motor- és karosszériasérülés százalékpontonként 3000 NFt-tel csökkenti a visszajáró kauciót; a BERLES kulcs megszűnik. |
| Részletfizetés (RESZLET) | Min. önrész 20% (beszámítás beleszámít), max. 52 hét, heti annuitás 12,9%/év alapkamattal; a jármű a vevőé, de `finance_lock` terheli: nem hirdethető, nem ajándékozható, nem számítható be. |
| Lízing | A jármű a lízingbeadóé (BERLES kulcs); 30% maradványérték, 9,9% kamat; kivásárlás bármikor. |
| Beszedés | Hetente automatikusan (`AUTO_TICK`). Fedezethiány: 48 óra türelmi idő, majd 5% késedelmi díj és az esedékesség egy héttel tolódik; 3 elmaradás után szerződés szerinti visszavétel (a jármű a használt készletbe kerül, a kulcsok érvénytelenek). |
| Előtörlesztés | A teljes hátralék egy összegben; a terhelés megszűnik. |
| Bontás | Állami roncsátvétel (a becsült érték `auto_scrap_bps` hányada a kincstárból) vagy bontó cég (ő fizet, és BONTOTT_ALKATRESZ készletet kap). Körözött vagy terhelt jármű nem bontható. |
| Állami kezdőautó-lízing | Alapból KI. Bekapcsolva: csak új karakter (≤ 30 nap), fiókonként egyszer, és csak a havi keretből, amelyet a tulajdonos a kincstárból valós átvezetéssel különít el (`starter_lease_budget`). Keret nélkül `BUDGET_EXHAUSTED`. |
| Banki autóhitel | A Bank 2.0 `AUTOHITEL` terméke változatlan (jármű-fedezet). |
