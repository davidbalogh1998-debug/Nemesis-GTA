/**
 * CORE 13.0 – NEMESIS Player Experience: a játékbeli NUI engedélylistája (dokumentált FiveM-adapter: `ui.call`).
 *
 * A NUI SOHA nem módosít közvetlenül pénzt, tárgyat vagy tulajdont: csak egy műveletnevet és paramétereket küld.
 * A szerver ebből a listából oldja fel a MEGLÉVŐ API-végpontot, és a játékos saját (FiveM-munkamenethez kötött) jogosultságával hívja meg –
 * így minden jogosultság-, érvényesítési, tulajdonjog-, idempotencia- és főkönyvi szabály változatlanul érvényes. Második üzleti logika nincs.
 *
 *  m  – HTTP-metódus;  p – útvonal (/api nélkül), `:cid` = a munkamenet AKTÍV karaktere (a kliens nem választhatja meg), `:x` = ellenőrzött paraméter
 *  ch – hova kerül a munkamenet karakterazonosítója: 'q' query, 'b' törzs, 'qb' mindkettő, '-' sehova (a kliens által küldött characterId MINDIG felülíródik)
 *  app – melyik felület használja (dokumentáció);  pos – a szerver tölti ki a pozícióalapú mezőket (a kliens nem)
 *  A helyhez kötött műveletek (bankfiók/ATM, bolti vásárlás, tankolás, épülethasználat) NEM itt vannak: ezek a pozíciót ellenőrző dedikált adapterműveletek
 *  (bank.*, shop.*, fuel.buy, hu.world.use) – ld. ADAPTER_OPS.
 */
export type UiOp = { m: 'GET' | 'POST' | 'PATCH' | 'DELETE'; p: string; ch: 'q' | 'b' | 'qb' | '-'; app: string; pos?: 'map112'; near?: 'to'; strip?: string[] };

export const UI_OPS: Record<string, UiOp> = {
  // ---- karakter, HUD ----
  'char.list': { m: 'GET', p: '/characters', ch: '-', app: 'karakterválasztó' },
  'char.create': { m: 'POST', p: '/characters', ch: '-', app: 'karakterválasztó: karakter létrehozása' },
  'me': { m: 'GET', p: '/auth/me', ch: '-', app: 'jogosultság' },
  'hud.vitals': { m: 'GET', p: '/life/vitals', ch: 'q', app: 'HUD' },
  'hud.money': { m: 'GET', p: '/economy/:cid/summary', ch: '-', app: 'HUD' },
  'hud.work': { m: 'GET', p: '/work/me', ch: 'q', app: 'HUD' },
  // ---- telefon ----
  'phone.home': { m: 'GET', p: '/life/phone', ch: 'q', app: 'telefon' },
  'phone.settings': { m: 'POST', p: '/life/phone/settings', ch: 'b', app: 'telefon: beállítások' },
  'phone.notif.read': { m: 'POST', p: '/life/phone/notifications/read', ch: 'b', app: 'telefon' },
  'phone.contacts': { m: 'GET', p: '/life/phone/contacts', ch: 'q', app: 'telefon: névjegyek' },
  'phone.contact.add': { m: 'POST', p: '/life/phone/contacts', ch: 'b', app: 'telefon: névjegyek' },
  'phone.contact.remove': { m: 'POST', p: '/life/phone/contacts/:x/remove', ch: 'b', app: 'telefon: névjegyek' },
  'phone.threads': { m: 'GET', p: '/life/phone/threads', ch: 'q', app: 'telefon: üzenetek' },
  'phone.thread': { m: 'GET', p: '/life/phone/threads/:x', ch: 'q', app: 'telefon: üzenetek' },
  'phone.sms': { m: 'POST', p: '/life/phone/sms', ch: 'b', app: 'telefon: üzenetek' },
  'phone.calls': { m: 'GET', p: '/life/phone/calls', ch: 'q', app: 'telefon: hívások' },
  'phone.call': { m: 'POST', p: '/life/phone/call', ch: 'b', app: 'telefon: hívás (hang csak ellenőrzött hangszolgáltatással)' },
  'phone.call.end': { m: 'POST', p: '/life/phone/call/:x/end', ch: 'b', app: 'telefon: hívás' },
  'phone.bank': { m: 'GET', p: '/life/phone/bank', ch: 'q', app: 'telefon: mobilbank' },
  'phone.bank.transfer': { m: 'POST', p: '/life/phone/bank/transfer', ch: 'b', app: 'telefon: mobilbank' },
  'phone.app': { m: 'GET', p: '/life/phone/apps/:x', ch: 'q', app: 'telefon: térkép, álláskereső, piactér, vállalkozások, ügyfélkapu' },
  'phone.waypoint': { m: 'POST', p: '/life/phone/waypoint', ch: 'b', app: 'telefon: térkép' },
  'phone.112': { m: 'POST', p: '/life/phone/112', ch: 'b', app: 'telefon: segélyhívó', pos: 'map112' },
  'phone.taxi': { m: 'GET', p: '/life/phone/taxi', ch: 'q', app: 'telefon: taxi' },
  'phone.taxi.order': { m: 'POST', p: '/life/phone/taxi', ch: 'b', app: 'telefon: taxi' },
  'phone.taxi.cancel': { m: 'POST', p: '/life/phone/taxi/:x', ch: 'b', app: 'telefon: taxi' },
  'tow.list': { m: 'GET', p: '/work/tow', ch: 'q', app: 'telefon: autómentő' },
  'tow.order': { m: 'POST', p: '/work/tow', ch: 'b', app: 'telefon: autómentő' },
  'jobs.postings': { m: 'GET', p: '/jobs/postings', ch: '-', app: 'telefon: álláskereső' },
  'jobs.apply': { m: 'POST', p: '/jobs/postings/:x/apply', ch: 'b', app: 'telefon: álláskereső' },
  'jobs.mine': { m: 'GET', p: '/jobs/mine', ch: 'q', app: 'telefon: álláskereső' },
  'freight.list': { m: 'GET', p: '/work/freight', ch: 'q', app: 'telefon: fuvarbörze; kamionos fuvarlista' },
  'freight.dispatch': { m: 'POST', p: '/work/freight/:x/dispatch', ch: 'b', app: 'fuvarbörze' },
  'market.listings': { m: 'GET', p: '/market/listings', ch: 'q', app: 'telefon: piactér' },
  'market.mine': { m: 'GET', p: '/market/my', ch: 'q', app: 'telefon: piactér' },
  'market.buy': { m: 'POST', p: '/market/listings/:x/buy', ch: 'b', app: 'telefon: piactér' },
  'market.offer': { m: 'POST', p: '/market/listings/:x/offers', ch: 'b', app: 'telefon: piactér' },
  'gov.documents': { m: 'GET', p: '/gov/citizen/documents', ch: 'q', app: 'telefon: ügyfélkapu' },
  'gov.doctypes': { m: 'GET', p: '/gov/citizen/document-types', ch: '-', app: 'telefon: ügyfélkapu' },
  'gov.apply': { m: 'POST', p: '/gov/citizen/applications', ch: 'b', app: 'telefon: ügyfélkapu' },
  'gov.health': { m: 'GET', p: '/gov/health/mine', ch: 'q', app: 'telefon: ügyfélkapu' },
  'news.list': { m: 'GET', p: '/work/news', ch: 'q', app: 'telefon: hírek' },
  'news.article': { m: 'GET', p: '/work/news/articles/:x', ch: 'q', app: 'telefon: hírek' },
  'biz.mine': { m: 'GET', p: '/businesses', ch: 'q', app: 'telefon: vállalkozások' },
  'biz.view': { m: 'GET', p: '/businesses/:x', ch: 'q', app: 'telefon: vállalkozások; céges raktár' },
  'veh.mine': { m: 'GET', p: '/auto/vehicles', ch: 'q', app: 'telefon: járműveim' },
  'veh.view': { m: 'GET', p: '/auto/vehicles/:x', ch: 'q', app: 'telefon: járműveim' },
  'veh.lock': { m: 'POST', p: '/auto/vehicles/:x/lock', ch: 'b', app: 'interakció: jármű' },
  'veh.keys': { m: 'GET', p: '/auto/keys', ch: 'q', app: 'telefon: járműveim' },
  'prop.mine': { m: 'GET', p: '/properties', ch: 'q', app: 'telefon: ingatlanjaim' },
  'prop.leases': { m: 'GET', p: '/properties/leases', ch: 'q', app: 'ingatlankezelés' },
  'prop.lease.pay': { m: 'POST', p: '/properties/leases/:x/pay', ch: 'b', app: 'ingatlankezelés' },
  'housing': { m: 'GET', p: '/life/housing', ch: 'q', app: 'ingatlankezelés; ingatlantároló' },
  'housing.storage': { m: 'GET', p: '/life/housing/furniture/:x/storage', ch: 'q', app: 'ingatlantároló' },
  'housing.storage.move': { m: 'POST', p: '/life/housing/furniture/:x/storage', ch: 'b', app: 'ingatlantároló' },
  // ---- tárgyak ----
  'inv.view': { m: 'GET', p: '/inventory', ch: 'q', app: 'tárgylista' },
  // tárolók közti mozgatás (húzd és ejtsd): címzett nélkül – a „to” mezőt a szerver eltávolítja
  'inv.transfer': { m: 'POST', p: '/inventory/transfer', ch: 'b', app: 'tárgylista: mozgatás tárolók között', strip: ['to'] },
  // átadás másik játékosnak: CSAK ha a címzett aktív FiveM-munkamenetének hitelesített pozíciója 5 m-en belül van (szerveroldali ellenőrzés)
  'inv.give': { m: 'POST', p: '/inventory/transfer', ch: 'b', app: 'tárgylista: átadás közeli játékosnak', near: 'to', strip: ['toContainerId'] },
  'inv.history': { m: 'GET', p: '/inventory/history', ch: 'q', app: 'tárgylista' },
  'food.list': { m: 'GET', p: '/life/food', ch: 'q', app: 'tárgylista: étel' },
  'food.consume': { m: 'POST', p: '/life/food/consume', ch: 'b', app: 'tárgylista: tárgyhasználat' },
  // ---- szakmai felületek ----
  'police.me': { m: 'GET', p: '/police/me', ch: 'q', app: 'MDT' },
  'police.dashboard': { m: 'GET', p: '/police/dashboard', ch: 'q', app: 'MDT' },
  'police.list': { m: 'GET', p: '/police/lists/:x', ch: 'q', app: 'MDT' },
  'police.actions': { m: 'GET', p: '/police/actions/mine', ch: 'q', app: 'MDT' },
  'police.wanted': { m: 'GET', p: '/police/traffic/wanted', ch: 'q', app: 'MDT' },
  'police.patrol': { m: 'GET', p: '/police/patrol/board', ch: 'q', app: 'MDT' },
  'police.patrol.status': { m: 'POST', p: '/police/patrol/status', ch: 'b', app: 'MDT' },
  'police.assets': { m: 'GET', p: '/police/assets', ch: 'q', app: 'szolgálati felszerelés' },
  'police.equip.out': { m: 'POST', p: '/police/equipment/checkout', ch: 'b', app: 'szolgálati felszerelés' },
  'police.equip.return': { m: 'POST', p: '/police/equipment/:x/return', ch: 'b', app: 'szolgálati felszerelés' },
  'ems.board': { m: 'GET', p: '/work/ems', ch: 'q', app: 'mentőszolgálat' },
  'ems.accept': { m: 'POST', p: '/work/ems/accept', ch: 'b', app: 'mentőszolgálat' },
  'ems.treat': { m: 'POST', p: '/work/ems/:x/treat', ch: 'b', app: 'mentőszolgálat' },
  'ems.transport': { m: 'POST', p: '/work/ems/:x/transport', ch: 'b', app: 'mentőszolgálat' },
  'ems.queue': { m: 'GET', p: '/gov/health/queue', ch: 'q', app: 'mentőszolgálat' },
  'dispatch.board': { m: 'GET', p: '/gov/dispatch/board', ch: 'q', app: 'diszpécser' },
  'dispatch.call': { m: 'GET', p: '/gov/dispatch/calls/:x', ch: 'q', app: 'diszpécser' },
  'dispatch.assign': { m: 'POST', p: '/gov/dispatch/calls/:x/assign', ch: 'b', app: 'diszpécser' },
  'dispatch.status': { m: 'POST', p: '/gov/dispatch/calls/:x/status', ch: 'b', app: 'diszpécser' },
  'dispatch.mine': { m: 'GET', p: '/gov/dispatch/my-calls', ch: 'q', app: 'diszpécser' },
  'work.me': { m: 'GET', p: '/work/me', ch: 'q', app: 'munkavégzési panel' },
  'work.board': { m: 'GET', p: '/work/tasks/board', ch: 'q', app: 'munkavégzési panel' },
  'work.tasks': { m: 'GET', p: '/work/tasks/mine', ch: 'q', app: 'munkavégzési panel' },
  'work.task': { m: 'GET', p: '/work/tasks/:x', ch: 'q', app: 'munkavégzési panel' },
  'work.claim': { m: 'POST', p: '/work/tasks/:x/claim', ch: 'b', app: 'munkavégzési panel' },
  'work.shift.start': { m: 'POST', p: '/work/shifts/start', ch: 'b', app: 'munkavégzési panel' },
  'work.shift.end': { m: 'POST', p: '/work/shifts/end', ch: 'b', app: 'munkavégzési panel' },
  'taxi.rides': { m: 'GET', p: '/work/taxi/rides', ch: 'q', app: 'taxis kezelőfelület' },
  'taxi.availability': { m: 'POST', p: '/work/taxi/availability', ch: 'b', app: 'taxis kezelőfelület' },
  'parcels': { m: 'GET', p: '/work/parcels', ch: 'q', app: 'kamionos fuvarlista' },
  'service.history': { m: 'GET', p: '/work/service/history/:x', ch: 'q', app: 'autószerelői diagnosztika' },
  'service.workshop': { m: 'GET', p: '/work/service/workshop/:x', ch: 'q', app: 'autószerelői diagnosztika' },
  'auto.catalog': { m: 'GET', p: '/auto/catalog', ch: '-', app: 'autókereskedés' },
  'auto.used': { m: 'GET', p: '/auto/used', ch: '-', app: 'autókereskedés' },
  'auto.stations': { m: 'GET', p: '/auto/stations', ch: '-', app: 'tankolás' },
  'auto.testdrive': { m: 'POST', p: '/auto/test-drive', ch: 'b', app: 'autókereskedés' },
  'clothing': { m: 'GET', p: '/life/clothing', ch: 'q', app: 'ruházati menü' },
  'clothing.equip': { m: 'POST', p: '/life/clothing/equip', ch: 'b', app: 'ruházati menü' },
  'clothing.unequip': { m: 'POST', p: '/life/clothing/unequip', ch: 'b', app: 'ruházati menü' },
  'clothing.outfit': { m: 'POST', p: '/life/clothing/outfits/:x/apply', ch: 'b', app: 'ruházati menü' },
  'prison.me': { m: 'GET', p: '/prison-life/me', ch: 'q', app: 'börtönélet' },
  'prison.job': { m: 'POST', p: '/prison-life/job', ch: 'b', app: 'börtönélet' },
  'prison.program': { m: 'POST', p: '/prison-life/programs/enroll', ch: 'b', app: 'börtönélet' },
  'prison.shop': { m: 'POST', p: '/prison-life/shop/buy', ch: 'b', app: 'börtönélet' },
  'crime.runs': { m: 'GET', p: '/uw/runs', ch: 'q', app: 'virtuális bűnözési minijátékok' },
  'crime.defs': { m: 'GET', p: '/uw/crimes', ch: 'q', app: 'virtuális bűnözési minijátékok' },
  'admin.dashboard': { m: 'GET', p: '/admin/owner/dashboard', ch: '-', app: 'adminisztrátori felület' },
  'admin.users': { m: 'GET', p: '/admin/users', ch: '-', app: 'adminisztrátori felület' },
  'admin.fivem': { m: 'GET', p: '/owner/fivem/overview', ch: '-', app: 'adminisztrátori felület' },
};

/** A helyhez kötött műveletek dedikált, pozíció-ellenőrző adapterműveletek (fivem.service.ts) – a NUI ezeket közvetlenül kéri. */
export const ADAPTER_OPS = ['state', 'bank.summary', 'bank.deposit', 'bank.withdraw', 'bank.transfer', 'inventory', 'shop.list', 'shop.buy', 'item.use', 'vehicle.list',
  'vehicle.spawn', 'vehicle.store', 'fuel.buy', 'hu.world', 'hu.world.use', 'duty.start', 'duty.end', 'job.board', 'job.claim', 'job.progress', 'job.mine',
  'crime.start', 'crime.step', 'crime.guess', 'crime.submit', 'crime.mine', 'crime.view', 'police.duty', 'police.idcheck', 'police.arrest', 'police.release', 'police.fine'];

export const UI_PARAM = /^[A-Za-z0-9_-]{1,64}$/;
/** Karakterválasztás előtt (a munkamenetnek még nincs aktív karaktere) csak ezek kérhetők. */
export const PRE_CHAR_OPS = new Set(['char.list', 'char.create', 'me']);

/** A NUI-előnézet és a dokumentáció számára (útvonal nélkül is használható). */
export function uiOpsPublic() {
  return Object.entries(UI_OPS).map(([op, o]) => ({ op, method: o.m, path: o.p, character: o.ch, app: o.app, serverPosition: !!o.pos }));
}
