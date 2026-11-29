# NEMESIS Gameplay Module SDK (6.0.0-dev → 7.0.0-dev) – fejlesztői dokumentáció

A CORE 6.0 minden életviteli funkciója modulként fut, és ugyanígy épülnek majd a CORE 7.0+ játékmodulok (bűnözés, rendőrség, járművek,
üzemanyag, HUD, NPC, világesemények…). A modul **nem fér hozzá közvetlenül az adatbázishoz és a főkönyvhöz**: egy korlátozott,
fagyasztott (`Object.freeze`) kontextust kap, amelynek minden művelete a CORE szabályai szerint, idempotensen és naplózva fut.

Forrás: `apps/api/src/life/sdk/sdk.ts` (típusok, semver), `apps/api/src/life/sdk/registry.service.ts` (regisztráció, kontextus).

## 1. Modul felépítése

```ts
import { NemesisModule } from '../life/sdk/sdk';

export const fuelModule: NemesisModule & { allowedItems?: string[] } = {
  manifest: {
    id: 'game.fuel',                       // pont-tagolt, kisbetűs, egyedi
    name: 'Üzemanyag',
    version: '1.0.0',                      // szemantikus verzió
    dependencies: { 'core.sdk': '^6.0.0-dev', 'life.interactions': '^6.0.0-dev' },
    configSchema: {
      literPrice: { type: 'int', label: 'Benzin ára (NFt / liter)', min: 100, max: 5000, default: 690 },
      enabled:    { type: 'bool', label: 'Tankolás engedélyezve', default: true },
      mode:       { type: 'enum', label: 'Mód', values: ['EGYSZERU', 'REALISZTIKUS'], default: 'EGYSZERU' },
    },
    description: 'Tankolás benzinkutakon.',
  },
  allowedItems: ['BENZINES_KANNA'],        // csak ezeket a tárgyakat adhatja ki
  register(ctx) {
    ctx.interactions.register('TANKOLAS', {
      validate: async (run) => { if (!ctx.config('enabled')) throw new Error('A tankolás ki van kapcsolva.'); },
      complete: async (run) => {
        const liter = Math.min(60, Number(run.target.liter) || 0);
        const cost = BigInt(liter * ctx.config<number>('literPrice'));
        const r = await ctx.economy.charge(run.characterId, cost, `Tankolás ${liter} l`, `fuel:${run.runId}`);
        await ctx.events.emit('FUEL_REFILLED', { liter, entry: r.entryId }, run.characterId);
        return { liter, paid: cost.toString() };
      },
    });
  },
};
```

## 2. Manifest szabályai

| Mező | Szabály |
|---|---|
| `id` | egyedi, pont-tagolt kisbetűs azonosító, pl. `game.fuel` (a `core.*` és `life.*` előtagot a beépített modulok használják – új modul ne használja) |
| `version` | `MAJOR.MINOR.PATCH[-előzetes]` |
| `dependencies` | `"^6.0.0"`, `"~6.0.0"`, `">=1.2.0"`, pontos verzió. Betöltéskor a függőségnek léteznie kell, **meg kell felelnie** a tartománynak, és **aktívnak** kell lennie, különben `SDK_DEPENDENCY` hiba. Körkörös függőség: hiba. |
| `configSchema` | `int` (min/max/alap), `bool`, `enum`. A tulajdonos csak sémának megfelelő értéket menthet (indoklással, naplózva); a modul `ctx.config(kulcs)`-csal olvassa – írni nem tudja. |
| `allowedItems` | a modul által kiadható tárgykódok listája; más tárgyra `SDK_ITEM_NOT_ALLOWED` |

## 3. A modulkontextus (`ModuleContext`)

| Terület | Művelet | Garancia |
|---|---|---|
| `config(key)` | konfiguráció olvasása | csak olvasható |
| `characters.get / isOnline` | karakter alapadatai (azonosító, név, állapot), online-e | nincs OOC adat |
| `economy.charge(cid, összeg, ok, kulcs, honnan?)` | karakter → állami kincstár | kiegyensúlyozott főkönyvi tétel, a kulcsra idempotens (`replayed`), az ok elején `[modulazonosító]`, csak pozitív összeg |
| `economy.pay(feladó, címzett, összeg, ok, kulcs)` | karakter → karakter | fedezetellenőrzés, idempotens, saját magának nem |
| `economy.balance` | egyenleg | csak olvasás |
| `inventory.has / give / take` | tárgy ellenőrzése, kiadása, elvétele | `MODULE_GIVE` / `MODULE_TAKE` inventory-esemény, kapacitásellenőrzés, idempotens |
| `permissions.can / icCan` | OOC szerepkör-jog, IC (intézményi) jog | – |
| `vitals.get / apply(cid, delta, hiv)` | életállapot olvasása / módosítása | korlátozott tartomány (nagy változás elutasítva), napló, a hivatkozásra idempotens |
| `skills.grant / level` | tapasztalat adása | az XP-szabályok (napi plafon, ismétlés, egyediség) a modulra is vonatkoznak |
| `time.now / gameTime` | szerveridő, játékidő | – |
| `map.locations(type?)` | térkép-helyszínek | csak olvasás |
| `notify.character` | értesítés a karakter tulajdonosának | – |
| `interactions.register(kód, kezelő)` | interakció-kezelő | a futtatás, időtartam, várakozás, egyszerre-egy szabály a keretrendszeré |
| `events.on / emit` | modulok közötti események | `sdk_events` napló |
| `audit.log` | audit-bejegyzés | modulazonosítóval |

Az idempotencia-kulcs 6–120 karakter (`[\w:.-]`); a rendszer modulonként névtérbe teszi (`mod:<id>:<kulcs>`), így két modul
kulcsai nem ütközhetnek.

**Amit a modul NEM kap meg:** adatbázis-kapcsolat (`ctx.db` nincs), főkönyv-írás (`ctx.ledger` nincs), más modul konfigurációjának
írása, felhasználói fiókadatok, nyers HTTP-kérés objektum. Ezt automatikus teszt ellenőrzi.

## 4. Életciklus

1. **Betöltés** indításkor: függőségi sorrend (`resolveOrder`), verzió- és állapotellenőrzés, konfiguráció validálása, `register(ctx)`.
2. **Bekapcsolás / kikapcsolás** (Owner → Életvitel → Modulok, indoklással): kikapcsolni csak akkor lehet, ha nincs aktív függő modul
   (`HAS_DEPENDENTS`); tervezett, implementáció nélküli modul nem kapcsolható be (`NOT_IMPLEMENTED`); kikapcsolt modul interakciói
   `MODULE_DISABLED`-et adnak.
3. **Konfiguráció** módosítása: séma-validálás, előzmény (`sdk_module_history`), audit.

## 5. Interakciók írása

- A `validate` indításkor és befejezéskor is lefut; dobjon `Error`-t, ha a feltétel nem teljesül.
- A `complete` eredménye a `interaction_runs.result`-ba kerül; a kezelő a CORE szolgáltatásait használja (egy tranzakcióban, ha többet ír).
- Az időtartam, a várakozási idő, a szükséges tárgy / jog / állapot az `interaction_defs` táblában van (tulajdonosi katalógusban szerkeszthető).
- **Fizikai ellenőrzés nincs**: ne feltételezze a modul, hogy a karakter ténylegesen a helyszínen van. Ha a játékszerver majd jelenti,
  az a Game Bridge `INTERACTION_START/COMPLETE` eseményein érkezik.

## 6. Tesztelés

`test/life.e2e.spec.ts` „SDK” tesztje mintának használható: hibás függőségű modul betöltése elutasítva; a kontextus fagyasztott, nincs
`db` / `ledger`; az ismételt `charge` ugyanazt a főkönyvi tételt adja; nem engedélyezett tárgy kiadása hiba; túl nagy életállapot-változás
hiba; a konfiguráció csak sémának megfelelően menthető; a főkönyv-ellenőrzés (`verify`) a modulműveletek után is hibátlan.

## 7. Korlátok (6.0-dev)

- A modulok ugyanabban a Node-folyamatban futnak (nincs folyamatszintű homokozó): a korlátozás API-szintű. Harmadik féltől származó,
  nem ellenőrzött modul betöltése **nem támogatott** – csak a NEMESIS-csapat által átnézett modul kerülhet a kódbázisba.
- Futásidejű (újraindítás nélküli) modulbetöltés nincs; új modul kódváltozás + újraindítás.

## 8. CORE 7.0 kiegészítések

**Visszafelé kompatibilis bővítés:** az `InteractionHandler` új, opcionális mezője:

```ts
duration?: (run: InteractionRunCtx) => Promise<number | null | undefined>;   // ms; 1 mp – 10 perc közé szorítva
```
Ha a kezelő megadja, a futás időtartama ebből jön (pl. bűnözési lépésenként eltérő); ha `null`/hiányzik, marad az `interaction_defs`
időtartama. Meglévő 6.0-modulokon semmi nem változik.

**A 7.0 modulok mint példák** (`apps/api/src/underworld/uw.module.ts`): a 12 `crime.*` modul ugyanígy, `reg.load([...])`-dal
regisztrál, függőségekkel (`crime.core` → `core.sdk`, `life.interactions`; a többi → `crime.core` / `crime.groups`). Interakciókezelők:
`BUNOZES_LEPES` (validate + duration + complete), `HELYSZINELES`, `LABORVIZSGALAT`.

**Fontos különbség:** a `crime.*` modulok a CORE belső szolgáltatásai (a NEMESIS-csapat kódja), ezért közvetlenül a CORE-szolgáltatásokat
használják (főkönyv, inventory, diszpécser) – a `ModuleContext` korlátai a **külső / harmadik féltől származó** modulokra vonatkoznak.
Ettől függetlenül a 7.0 is betartja a CORE szabályait: minden pénzmozgás kiegyensúlyozott, idempotens főkönyvi tétel; minden tárgymozgás
inventory-esemény; nincs párhuzamos gazdaság.

**Kikapcsolás:** egy `crime.*` modul kikapcsolása (tulajdonos, indoklással) a hozzá tartozó bűncselekmény-típusokat zárolja
(`MODULE_DISABLED`); függő modul nem maradhat aktív kikapcsolt függőséggel.
