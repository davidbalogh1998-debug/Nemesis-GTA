# Valódi FiveM-klienses tesztlista – CORE 12.0 (Hungarian World 1.0)

> Ezt a listát **valódi GTA V + FiveM-klienssel** kell végigjátszani, a tulajdonos saját FiveM-licenckulcsával. Ebben a fejlesztői környezetben valódi kliens **nem futott**: a 48 Lua-ellenőrzés egy Mock-környezetben (lupa + kiszolgált API) futó harness, **nem valódi FiveM-teszt**.
> Amíg ez a lista nincs végigjátszva, a FiveM-demó nem nevezhető működő, játszható magyar városnak. Minden pontnál: képernyőkép + `/nmpos` kimenet + szerverkonzol-részlet a jegyzőkönyvbe.

## A. Előkészítés
| # | Lépés | Elvárt eredmény | OK / hiba |
|---|---|---|---|
| A1 | FXServer indul `ensure nemesis-world`, `nemesis-world-signs`, (dev) `nemesis-hu-demo` mellett | nincs Lua-hiba a konzolon | |
| A2 | `nemesis_env=development`, `nemesis_hu_demo=true` nélkül a demó NEM indul | konzol: „csak fejlesztői környezetben” | |
| A3 | Bejelentkezés teszt-karakterrel (`is_test`) | a karakter megjelenik, a pénz a webes egyenleggel egyezik | |

## B. Demóterület (`/magyarvaros`)
| # | Elem | Ellenőrzés | OK / hiba |
|---|---|---|---|
| B1 | Rendőrkapitányság (RENDORSEG) | a blip a helyén; a homlokzati felirat (DrawMarker textúra) olvasható, nem torz, nem lebeg/süllyed | |
| B2 | Bank (BANK_LEGIO) | G gomb → bankmenü a meglévő bankmodulból; egyenleg = web | |
| B3 | Benzinkút – Pannon Petrol (KUT_GROVE) | G → CORE 10.0 tankolás; az ár a webes árral egyezik; a tankolás főkönyvi tétele megjelenik a weben | |
| B4 | Élelmiszerbolt – Sarki Kamra (ABC_INNOCENCE) | G → vásárlás valódi virtuális készletből; a készlet csökken; zárva tartáskor `BUILDING_CLOSED` | |
| B5 | Taxitelep | a meglévő taxi-munka indítható; NPC-taxi élesben KI | |
| B6 | Magyar rendőrautó (11.0 `[nemesis-assets]`) | a jármű lehívható; **a festés csak YTD után látszik** (BLOCKED_BY_TOOLS) – jegyezd fel, mi látszik | |
| B7 | Egyenruha-elemek | szolgálatban felvehető; szolgálaton kívül a szerver elutasítja | |
| B8 | 5 utcanév-tábla, 6 közlekedési tábla | olvasható, jó irányba néz, a talajhoz illeszkedik | |
| B9 | 3 reklámfelület | jóváhagyott, futó kampány grafikája látszik; lejárt kampányé nem; letiltott eszköz nem | |

## C. Interakció és jogosultság
| # | Eset | Elvárt eredmény | OK / hiba |
|---|---|---|---|
| C1 | Rendőrségi MDT-pont szolgálaton kívül | elutasítás (`NOT_ON_DUTY` / jogosultság) | |
| C2 | Személyzeti bejárat / pont civil karakterrel | elutasítás (`BUILDING_ACCESS_DENIED`) | |
| C3 | G gomb 8 m-nél távolabbról (teleport után azonnal) | a szerver elutasítja (`TOO_FAR`) | |
| C4 | Gyors ismételt G (10×) | egy művelet, nincs dupla főkönyvi tétel | |
| C5 | API leállítása közben interakció | érthető hibaüzenet, a kliens nem fagy le | |

## D. Koordináta-kalibráció
| # | Lépés | OK / hiba |
|---|---|---|
| D1 | Minden demópontnál `/nmpos` → a mért X/Y/Z beírása a Világszerkesztő „FiveM-leképezés” ablakába, „ellenőrzött” jelöléssel és a mérés leírásával | |
| D2 | Új publikálás után a szerver újraindítása nélkül a blip/tábla a javított helyre kerül (`hu.world` frissítés) | |
| D3 | Visszaállítás az előző verzióra → a régi hely tér vissza | |

## E. Teljesítmény és stabilitás
| # | Mérés | Cél | Eredmény |
|---|---|---|---|
| E1 | Kliens FPS a demóterületen a táblákkal vs. nélkülük (`resmon`) | ≤ 5% különbség | |
| E2 | `nemesis-world-signs` CPU-ideje (`resmon`) | < 0.3 ms | |
| E3 | 30 perc a demóterületen | nincs memóriaszivárgás, nincs hiba | |

A jegyzőkönyv alapján a manifestben az érintett eszközök `FIVEM_CLIENT_TESTED` jelölést kaphatnak – csak valódi klienses mérés után.
