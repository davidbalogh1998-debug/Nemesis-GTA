import { Injectable } from '@nestjs/common';
import { randomInt } from 'crypto';
import { sql } from 'kysely';
import { LifeCore, clamp, r2 } from './life.core';
import { HousingService } from './housing.service';
import { EconomyService } from '../economy/economy.service';
import { DispatchService } from '../state/dispatch.service';
import { CitizenService } from '../state/citizen.service';
import { JobsService } from '../biz/jobs.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/** CORE 6.1: belső, NEM tárcsázható NEMESIS-hívószám (NMS-ddd-dddd) – valódi telefonszámmal nem ütközhet. */
export const NUM_RE = /^NMS-\d{3}-\d{4}$/;
/** Beírt hívószám egységesítése: „nms 482 1977”, „NMS4821977”, „482-1977” → „NMS-482-1977”. Valódi (+36 …) számot NEM alakít át. */
export const normNumber = (s: string) => { const raw = String(s || '').trim(); const u = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const d = u.startsWith('NMS') ? u.slice(3) : /^\d{7}$/.test(u) ? u : null;
  return d && /^\d{7}$/.test(d) ? `NMS-${d.slice(0, 3)}-${d.slice(3)}` : raw; };

/**
 * PHONE ENGINE – prémium magyar IC telefon.
 *  - A telefon a karakter inventoryjában lévő tárgy; használni csak az tudja, akinél a készülék van.
 *  - A telefonszám a SIM-hez (előfizetés) kötődik; a SIM is tárgy. Elvesztéskor az előfizető letilthatja, és megtartott számmal
 *    új SIM-et kérhet.
 *  - Szigorú IC/OOC elkülönítés: a telefon csak telefonszámot és (a készüléken tárolt) névjegynevet lát; soha nem lát
 *    felhasználónevet, e-mailt, Connect-profilt. A valós idejű kézbesítés a Connect WebSocket-infrastruktúráját használja,
 *    de az esemény kizárólag IC adatot tartalmaz.
 *  - Hanghívás: csak akkor „elérhető”, ha a tulajdonos bekapcsolta (phone_voice_enabled) ÉS van beállított hangszolgáltatás.
 *    Alapból nem elérhető – a hívás a híváslistában „nem elérhető” állapottal rögzül (lásd ismert hibák).
 */
@Injectable()
export class PhoneService {
  constructor(private k: LifeCore, private housing: HousingService, private eco: EconomyService, private dispatch: DispatchService, private citizen: CitizenService, private jobs: JobsService) {}
  private get db() { return this.k.db; }

  /** A karakternél lévő telefonok (szükség esetén létrehozza a telefon-nyilvántartást az új készülékhez). */
  private async phonesOf(t: any, charId: string) {
    const cont = await this.k.charContainer(t, charId);
    const inst = await t.selectFrom('item_instances as i').innerJoin('phone_models as m', 'm.item_code', 'i.item_code').select(['i.id', 'i.item_code', 'i.serial', 'm.name'])
      .where('i.container_id', '=', cont.id).orderBy('i.created_at').execute();
    for (const i of inst) {
      if (!(await t.selectFrom('phones').select('id').where('item_instance_id', '=', i.id).executeTakeFirst())) {
        const imei = `35${String(randomInt(0, 1e9)).padStart(9, '0')}${String(randomInt(0, 1e4)).padStart(4, '0')}`;
        await t.insertInto('phones').values({ item_instance_id: i.id, imei }).onConflict((oc: any) => oc.doNothing()).execute();
      }
    }
    return t.selectFrom('phones as p').innerJoin('item_instances as i', 'i.id', 'p.item_instance_id').innerJoin('phone_models as m', 'm.item_code', 'i.item_code')
      .leftJoin('sim_cards as s', 's.id', 'p.sim_id').leftJoin('phone_numbers as n', 'n.number', 's.number')
      .select(['p.id', 'p.imei', 'p.battery_pct', 'p.battery_at', 'p.charging_since', 'p.wallpaper', 'p.settings', 'p.status', 'p.sim_id', 'i.id as instance_id', 'i.item_code', 'm.name as model', 'm.battery_hours', 'm.charge_pct_per_min', 'm.features',
        's.status as sim_status', 's.number', 'n.status as number_status', 'n.sim_id as number_sim'])
      .where('i.container_id', '=', cont.id).orderBy('i.created_at').forUpdate('p').execute();
  }
  /** Akkumulátor: töltés közben percenként nő; használat nélkül csak játékban töltött (online) idő alatt merül. */
  private async battery(t: any, charId: string, p: any, drain = 0) {
    const now = Date.now(); const mins = Math.max(0, (now - new Date(p.battery_at).getTime()) / 60000);
    let b = Number(p.battery_pct);
    if (p.charging_since) b = Math.min(100, b + mins * Number(p.charge_pct_per_min));
    else if (await this.k.online(charId, t)) b = Math.max(0, b - (mins / 60) * (100 / Number(p.battery_hours)));
    b = clamp(b - drain);
    await t.updateTable('phones').set({ battery_pct: r2(b), battery_at: new Date(now) }).where('id', '=', p.id).execute();
    p.battery_pct = r2(b);
    return b;
  }
  /** Használható telefon: nála van, nem elveszett, van akkuja; hálózati funkcióhoz aktív SIM és szám is kell. */
  private async use(t: any, charId: string, phoneId: string | undefined, o: { network: boolean; drain?: number }) {
    const phones = await this.phonesOf(t, charId);
    if (!phones.length) throw notFound('NO_PHONE', 'Nincs nálad telefon.');
    const p = phoneId ? phones.find((x: any) => x.id === phoneId || x.imei === phoneId) : phones[0];
    if (!p) throw notFound('NO_PHONE', 'Ez a telefon nincs nálad.');
    const b = await this.battery(t, charId, p, o.drain ?? 0.2);
    if (b <= 0) throw conflict('BATTERY_EMPTY', 'A telefon lemerült – töltsd fel.');
    if (o.network) {
      if (p.status !== 'ACTIVE') throw conflict('PHONE_BLOCKED', 'Ez a készülék le van tiltva a hálózatról.');
      if (!p.sim_id || p.sim_status !== 'ACTIVE' || p.number_status !== 'ACTIVE' || p.number_sim !== p.sim_id) throw conflict('NO_SERVICE', 'Nincs hálózat: nincs aktív SIM-kártya a telefonban.');
    }
    return p;
  }

  async state(u: AuthUser, cid: string, phoneId?: string) {
    const c = await this.k.myChar(u, cid);
    return this.k.tx(async (t) => {
      const phones = await this.phonesOf(t, c.id);
      for (const p of phones) await this.battery(t, c.id, p, 0);
      const cont = await this.k.charContainer(t, c.id);
      const sims = await t.selectFrom('sim_cards as s').innerJoin('item_instances as i', 'i.id', 's.item_instance_id').leftJoin('phones as p', 'p.sim_id', 's.id')
        .select(['s.id', 's.number', 's.status', 'i.id as instance_id', 'p.id as in_phone']).where('i.container_id', '=', cont.id).execute();
      const subs = await t.selectFrom('phone_numbers').select(['number', 'status', 'sim_id']).where('subscriber_character_id', '=', c.id).execute();
      const p = phoneId ? phones.find((x: any) => x.id === phoneId) : phones[0];
      let unread = 0, notifs: any[] = [];
      if (p?.number) {
        unread = Number((await sql<any>`SELECT count(*)::int n FROM phone_messages m JOIN phone_thread_members tm ON tm.thread_id = m.thread_id AND tm.number = ${p.number} WHERE m.id > tm.last_read_id AND m.from_number <> ${p.number} AND tm.left_at IS NULL`.execute(t)).rows[0].n);
        notifs = await t.selectFrom('phone_notifications').select(['id', 'kind', 'title', 'body', 'created_at', 'read_at']).where('number', '=', p.number).orderBy('id', 'desc').limit(30).execute();
      }
      const voiceOn = (await this.k.int('phone_voice_enabled')) === 1 && !!process.env.LIVEKIT_URL;
      return {
        phones: phones.map((x: any) => ({ id: x.id, imei: x.imei, model: x.model, battery: Number(x.battery_pct), charging: !!x.charging_since, number: x.number || null, simStatus: x.sim_status || null, status: x.status, wallpaper: x.wallpaper, settings: x.settings, instanceId: x.instance_id })),
        active: p ? p.id : null, sims: sims.map((s: any) => ({ id: s.id, number: s.number, status: s.status, instanceId: s.instance_id, inPhone: s.in_phone })),
        subscriptions: subs.map((s: any) => ({ number: s.number, status: s.status })), unreadSms: unread,
        notifications: notifs.map((n: any) => ({ id: String(n.id), kind: n.kind, title: n.title, body: n.body, at: n.created_at, read: !!n.read_at })),
        features: { sms: true, calls: true, voice: voiceOn, voiceNote: voiceOn ? null : 'Hanghívás jelenleg nem elérhető (a hangszolgáltatás nincs bekapcsolva / tesztelve). A hívás a híváslistában rögzül.', bank: true, map: true, taxi: true, emergency: true, jobs: true, market: true, business: true, gov: true },
      };
    });
  }

  // ---------- SIM és előfizetés ----------
  private async newNumber(t: any) {
    for (let i = 0; i < 20; i++) {
      const n = `NMS-${String(randomInt(100, 1000))}-${String(randomInt(0, 10000)).padStart(4, '0')}`;
      if (!(await t.selectFrom('phone_numbers').select('number').where('number', '=', n).executeTakeFirst())) return n;
    }
    throw conflict('NUMBER_POOL', 'Nem sikerült szabad számot kiosztani – próbáld újra.');
  }
  async buySim(u: AuthUser, d: { characterId: string; payFrom?: 'CASH' | 'CHECKING'; idempotencyKey: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const key = `sim-buy:${c.id}:${d.idempotencyKey}`;
    return this.k.tx(async (t) => {
      await this.k.lock(t, key);
      if (await this.k.seenKey(t, key)) { const s = await t.selectFrom('phone_numbers').select('number').where('subscriber_character_id', '=', c.id).orderBy('created_at', 'desc').executeTakeFirst(); return { ok: true, replayed: true, number: s?.number }; }
      const fee = BigInt(await this.k.int('phone_sim_fee'));
      const e = await this.k.charge(t, { charId: c.id, amount: fee, type: 'FEE', reason: 'Mobil-előfizetés és SIM-kártya (NEMESIS Mobil)', key, actorUserId: u.id, from: d.payFrom });
      const number = await this.newNumber(t);
      const g = await this.k.give(t, c.id, 'SIM_KARTYA', 1, 100, { number });
      await t.insertInto('phone_numbers').values({ number, subscriber_character_id: c.id }).execute();
      const s = await t.insertInto('sim_cards').values({ item_instance_id: g.ids[0], number }).returning('id').executeTakeFirstOrThrow();
      await t.updateTable('phone_numbers').set({ sim_id: s.id }).where('number', '=', number).execute();
      await this.k.itemEvent(t, { key, kind: 'SIM_ISSUE', code: 'SIM_KARTYA', toInstanceId: g.ids[0], to: g.container, qty: 1, userId: u.id, charId: c.id, entryId: e?.id || null });
      return { ok: true, replayed: false, number, simInstanceId: g.ids[0], fee: fee.toString() };
    });
  }
  async insertSim(u: AuthUser, d: { characterId: string; phoneId: string; simInstanceId: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const p = await this.use(t, c.id, d.phoneId, { network: false, drain: 0 });
      const inst = await this.k.ownInstance(t, c.id, d.simInstanceId);
      const s = await t.selectFrom('sim_cards').selectAll().where('item_instance_id', '=', inst.id).executeTakeFirst();
      if (!s) throw bad('NOT_SIM', 'Ez nem SIM-kártya.');
      await t.updateTable('phones').set({ sim_id: null }).where('sim_id', '=', s.id).execute();
      await t.updateTable('phones').set({ sim_id: s.id }).where('id', '=', p.id).execute();
      return { ok: true, number: s.number, status: s.status };
    });
  }
  async ejectSim(u: AuthUser, d: { characterId: string; phoneId: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => { const p = await this.use(t, c.id, d.phoneId, { network: false, drain: 0 }); await t.updateTable('phones').set({ sim_id: null }).where('id', '=', p.id).execute(); return { ok: true }; });
  }
  /** Elveszett / ellopott telefon: az előfizető letiltja a SIM-et (bármely eszközről, akár a webes felületről). */
  async blockSim(u: AuthUser, d: { characterId: string; number: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const number = normNumber(d.number);
    return this.k.tx(async (t) => {
      const n = await t.selectFrom('phone_numbers').selectAll().where('number', '=', number).forUpdate().executeTakeFirst();
      if (!n || n.subscriber_character_id !== c.id) throw notFound('NUMBER_NOT_FOUND', 'Nincs ilyen előfizetésed.');
      if (n.sim_id) await t.updateTable('sim_cards').set({ status: 'BLOCKED', blocked_at: new Date() }).where('id', '=', n.sim_id).where('status', '=', 'ACTIVE').execute();
      await this.k.log('life.phone.sim_block', u.id, 'phone_number', number, {}, t);
      return { ok: true };
    });
  }
  async replaceSim(u: AuthUser, d: { characterId: string; number: string; payFrom?: 'CASH' | 'CHECKING'; idempotencyKey: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const number = normNumber(d.number);
    const key = `sim-replace:${c.id}:${d.idempotencyKey}`;
    return this.k.tx(async (t) => {
      await this.k.lock(t, key);
      if (await this.k.seenKey(t, key)) return { ok: true, replayed: true, number };
      const n = await t.selectFrom('phone_numbers').selectAll().where('number', '=', number).forUpdate().executeTakeFirst();
      if (!n || n.subscriber_character_id !== c.id) throw notFound('NUMBER_NOT_FOUND', 'Nincs ilyen előfizetésed.');
      const fee = BigInt(await this.k.int('phone_sim_replace_fee'));
      const e = await this.k.charge(t, { charId: c.id, amount: fee, type: 'FEE', reason: `SIM-csere – ${number}`, key, actorUserId: u.id, from: d.payFrom });
      if (n.sim_id) await t.updateTable('sim_cards').set({ status: 'REPLACED', blocked_at: new Date() }).where('id', '=', n.sim_id).execute();
      const g = await this.k.give(t, c.id, 'SIM_KARTYA', 1, 100, { number });
      const s = await t.insertInto('sim_cards').values({ item_instance_id: g.ids[0], number }).returning('id').executeTakeFirstOrThrow();
      await t.updateTable('phone_numbers').set({ sim_id: s.id, status: 'ACTIVE' }).where('number', '=', number).execute();
      await this.k.itemEvent(t, { key, kind: 'SIM_ISSUE', code: 'SIM_KARTYA', toInstanceId: g.ids[0], to: g.container, qty: 1, userId: u.id, charId: c.id, entryId: e?.id || null });
      return { ok: true, replayed: false, number, simInstanceId: g.ids[0] };
    });
  }
  async charge(u: AuthUser, d: { characterId: string; phoneId: string; on: boolean; propertyId?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const phones = await this.phonesOf(t, c.id); const p = phones.find((x: any) => x.id === d.phoneId) || phones[0];
      if (!p) throw notFound('NO_PHONE', 'Nincs nálad telefon.');
      await this.battery(t, c.id, p, 0);
      if (d.on) {
        const charger = await t.selectFrom('item_instances').select('id').where('container_id', '=', (await this.k.charContainer(t, c.id)).id).where('item_code', '=', 'TOLTO').executeTakeFirst();
        if (!charger) { if (!d.propertyId) throw bad('NO_CHARGER', 'Töltő kell (vagy egy ingatlan, ahová kulcsod van).'); await this.housing.access(t, c.id, d.propertyId); }
      }
      await t.updateTable('phones').set({ charging_since: d.on ? new Date() : null }).where('id', '=', p.id).execute();
      return { ok: true, battery: Number(p.battery_pct), charging: !!d.on };
    });
  }
  async settings(u: AuthUser, d: { characterId: string; phoneId: string; wallpaper?: string; settings?: any }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const p = await this.use(t, c.id, d.phoneId, { network: false, drain: 0 });
      const WALLS = ['budapest-ej', 'lanchid', 'parlament', 'balaton', 'grafit-arany', 'minimal'];
      const s: any = {}; const inp = d.settings || {};
      for (const [k, v] of Object.entries({ dnd: 'bool', silent: 'bool', vibration: 'bool', ringtone: 'str', darkMode: 'bool' })) if (inp[k] !== undefined) s[k] = v === 'bool' ? !!inp[k] : String(inp[k]).slice(0, 30);
      await t.updateTable('phones').set({ wallpaper: d.wallpaper && WALLS.includes(d.wallpaper) ? d.wallpaper : p.wallpaper, settings: JSON.stringify({ ...(p.settings || {}), ...s }) }).where('id', '=', p.id).execute();
      return { ok: true };
    });
  }

  // ---------- névjegyzék ----------
  async contacts(u: AuthUser, cid: string, phoneId?: string) {
    const c = await this.k.myChar(u, cid);
    return this.k.tx(async (t) => { const p = await this.use(t, c.id, phoneId, { network: false, drain: 0 });
      return { items: await t.selectFrom('phone_contacts').select(['id', 'name', 'number', 'favorite']).where('phone_id', '=', p.id).orderBy('favorite', 'desc').orderBy('name').execute() }; });
  }
  async addContact(u: AuthUser, d: { characterId: string; phoneId?: string; name: string; number: string; favorite?: boolean }) {
    const c = await this.k.myChar(u, d.characterId);
    const number = normNumber(d.number); if (!NUM_RE.test(number)) throw bad('BAD_NUMBER', 'Érvénytelen hívószám – a NEMESIS-telefon belső azonosítót használ (formátum: NMS-123-4567).');
    const name = this.k.cx.validText(d.name, 60, 'A név').trim(); if (!name) throw bad('NAME', 'Adj meg nevet.');
    return this.k.tx(async (t) => { const p = await this.use(t, c.id, d.phoneId, { network: false });
      await t.insertInto('phone_contacts').values({ phone_id: p.id, name, number, favorite: !!d.favorite }).onConflict((oc: any) => oc.columns(['phone_id', 'number']).doUpdateSet({ name, favorite: !!d.favorite })).execute();
      return { ok: true }; });
  }
  async removeContact(u: AuthUser, id: string, d: { characterId: string; phoneId?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => { const p = await this.use(t, c.id, d.phoneId, { network: false, drain: 0 }); await t.deleteFrom('phone_contacts').where('id', '=', id).where('phone_id', '=', p.id).execute(); return { ok: true }; });
  }

  // ---------- SMS, csoportos beszélgetés ----------
  /** A számot éppen használó karakter (akinél a számhoz tartozó aktív SIM egy telefonban van). */
  private async holderOf(t: any, number: string) {
    return (await sql<any>`SELECT k.ref_id AS character_id, p.id AS phone_id FROM phone_numbers n JOIN sim_cards s ON s.id = n.sim_id AND s.status = 'ACTIVE' JOIN phones p ON p.sim_id = s.id AND p.status = 'ACTIVE'
      JOIN item_instances i ON i.id = p.item_instance_id JOIN containers k ON k.id = i.container_id AND k.kind = 'CHARACTER' WHERE n.number = ${number} AND n.status = 'ACTIVE'`.execute(t)).rows[0] || null;
  }
  async send(u: AuthUser, d: { characterId: string; phoneId?: string; to?: string[]; threadId?: string; name?: string; body: string; clientId: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const body = this.k.cx.validText(d.body, 1000, 'Az üzenet').trim(); if (!body) throw bad('EMPTY', 'Üres üzenet.');
    if (!/^[\w-]{6,64}$/.test(String(d.clientId || ''))) throw bad('CLIENT_ID', 'Hiányzó üzenetazonosító.');
    if (!(await this.k.cx.redis.hit(`sms:${c.id}`, await this.k.int('phone_sms_per_minute'), 60))) throw conflict('RATE_LIMIT', 'Túl sok SMS – várj egy kicsit.');
    const out = await this.k.tx(async (t) => {
      const p = await this.use(t, c.id, d.phoneId, { network: true, drain: 0.3 });
      const me = p.number;
      const prev = await t.selectFrom('phone_messages as m').innerJoin('phone_threads as th', 'th.id', 'm.thread_id').select(['m.id', 'th.public_id']).where('m.from_number', '=', me).where('m.client_id', '=', d.clientId).executeTakeFirst();
      if (prev) return { replayed: true, threadId: prev.public_id, id: String(prev.id), members: [] as string[] };
      let th: any;
      if (d.threadId) {
        th = await t.selectFrom('phone_threads as th').innerJoin('phone_thread_members as m', 'm.thread_id', 'th.id').selectAll('th').where('th.public_id', '=', String(d.threadId).toUpperCase()).where('m.number', '=', me).where('m.left_at', 'is', null).executeTakeFirst();
        if (!th) throw notFound('THREAD_NOT_FOUND', 'Nincs ilyen beszélgetés ezen a számon.');
      } else {
        const to = [...new Set((d.to || []).map(normNumber))].filter((n) => n !== me);
        if (!to.length || to.length > 20) throw bad('RECIPIENTS', '1–20 címzett adható meg.');
        for (const n of to) { if (!NUM_RE.test(n)) throw bad('BAD_NUMBER', `Érvénytelen szám: ${n}`); if (!(await t.selectFrom('phone_numbers').select('number').where('number', '=', n).where('status', '=', 'ACTIVE').executeTakeFirst())) throw notFound('NUMBER_NOT_FOUND', `A hívott szám nem létezik: ${n}`); }
        const all = [me, ...to].sort();
        const direct = to.length === 1 ? all.join('|') : null;
        th = direct ? await t.selectFrom('phone_threads').selectAll().where('direct_key', '=', direct).executeTakeFirst() : null;
        if (!th) {
          th = await t.insertInto('phone_threads').values({ public_id: await this.k.nextId('SMS', t), kind: direct ? 'DIRECT' : 'GROUP', name: direct ? null : String(d.name || 'Csoport').slice(0, 40), direct_key: direct, created_by_number: me }).returningAll().executeTakeFirstOrThrow();
          for (const n of all) await t.insertInto('phone_thread_members').values({ thread_id: th.id, number: n }).onConflict((oc: any) => oc.doNothing()).execute();
        }
      }
      const m = await t.insertInto('phone_messages').values({ thread_id: th.id, from_number: me, body, client_id: d.clientId }).returning(['id', 'created_at']).executeTakeFirstOrThrow();
      await t.updateTable('phone_thread_members').set({ last_read_id: m.id }).where('thread_id', '=', th.id).where('number', '=', me).execute();
      const members = (await t.selectFrom('phone_thread_members').select('number').where('thread_id', '=', th.id).where('left_at', 'is', null).execute()).map((x: any) => x.number);
      for (const n of members) if (n !== me) await t.insertInto('phone_notifications').values({ number: n, kind: 'SMS', title: `Új SMS: ${me}`, body: body.slice(0, 120) }).execute();
      return { replayed: false, threadId: th.public_id, id: String(m.id), at: m.created_at, from: me, members };
    });
    if (!out.replayed) {
      // valós idejű IC kézbesítés: a számot éppen használó karakter játékosának – csak szám és a SAJÁT készülékén tárolt névjegynév
      for (const n of out.members) {
        if (n === out.from) continue;
        const h = await this.holderOf(this.db, n); if (!h) continue;
        const ct = await this.db.selectFrom('phone_contacts').select('name').where('phone_id', '=', h.phone_id).where('number', '=', out.from).executeTakeFirst();
        await this.k.pushChar(h.character_id, { type: 'phone.sms', thread: out.threadId, from: out.from, fromName: ct?.name || null, body, at: out.at });
      }
    }
    return { ok: true, replayed: out.replayed, threadId: out.threadId, id: out.id };
  }
  async threads(u: AuthUser, cid: string, phoneId?: string) {
    const c = await this.k.myChar(u, cid);
    return this.k.tx(async (t) => {
      const p = await this.use(t, c.id, phoneId, { network: false, drain: 0 });
      if (!p.number) return { number: null, items: [] };
      const r = (await sql<any>`SELECT th.public_id, th.kind, th.name, tm.last_read_id,
          (SELECT json_agg(number) FROM phone_thread_members x WHERE x.thread_id = th.id AND x.left_at IS NULL) AS members,
          (SELECT row_to_json(m) FROM (SELECT id, from_number, body, created_at FROM phone_messages WHERE thread_id = th.id ORDER BY id DESC LIMIT 1) m) AS last,
          (SELECT count(*)::int FROM phone_messages WHERE thread_id = th.id AND id > tm.last_read_id AND from_number <> ${p.number}) AS unread
        FROM phone_threads th JOIN phone_thread_members tm ON tm.thread_id = th.id AND tm.number = ${p.number} AND tm.left_at IS NULL ORDER BY (SELECT max(id) FROM phone_messages WHERE thread_id = th.id) DESC NULLS LAST LIMIT 100`.execute(t)).rows;
      const book = new Map((await t.selectFrom('phone_contacts').select(['number', 'name']).where('phone_id', '=', p.id).execute()).map((x: any) => [x.number, x.name]));
      return { number: p.number, items: r.map((x: any) => ({ id: x.public_id, kind: x.kind, name: x.name || (x.members || []).filter((n: string) => n !== p.number).map((n: string) => book.get(n) || n).join(', '),
        members: (x.members || []).map((n: string) => ({ number: n, name: book.get(n) || null })), last: x.last ? { from: x.last.from_number, body: x.last.body, at: x.last.created_at } : null, unread: x.unread })) };
    });
  }
  async messages(u: AuthUser, threadId: string, cid: string, phoneId?: string) {
    const c = await this.k.myChar(u, cid);
    return this.k.tx(async (t) => {
      const p = await this.use(t, c.id, phoneId, { network: false, drain: 0 });
      const th = await t.selectFrom('phone_threads as th').innerJoin('phone_thread_members as m', 'm.thread_id', 'th.id').select(['th.id', 'th.public_id']).where('th.public_id', '=', String(threadId).toUpperCase()).where('m.number', '=', p.number || '-').executeTakeFirst();
      if (!th) throw notFound('THREAD_NOT_FOUND', 'Nincs ilyen beszélgetés ezen a számon.');
      const msgs = await t.selectFrom('phone_messages').select(['id', 'from_number', 'body', 'created_at']).where('thread_id', '=', th.id).orderBy('id', 'desc').limit(100).execute();
      if (msgs.length) await t.updateTable('phone_thread_members').set({ last_read_id: msgs[0].id }).where('thread_id', '=', th.id).where('number', '=', p.number).execute();
      const book = new Map((await t.selectFrom('phone_contacts').select(['number', 'name']).where('phone_id', '=', p.id).execute()).map((x: any) => [x.number, x.name]));
      return { id: th.public_id, me: p.number, items: msgs.reverse().map((m: any) => ({ id: String(m.id), from: m.from_number, fromName: book.get(m.from_number) || null, mine: m.from_number === p.number, body: m.body, at: m.created_at })) };
    });
  }

  // ---------- hívások ----------
  async call(u: AuthUser, d: { characterId: string; phoneId?: string; to: string }) {
    const c = await this.k.myChar(u, d.characterId);
    const to = normNumber(d.to); if (!NUM_RE.test(to)) throw bad('BAD_NUMBER', 'Érvénytelen telefonszám.');
    return this.k.tx(async (t) => {
      const p = await this.use(t, c.id, d.phoneId, { network: true, drain: 0.5 });
      if (to === p.number) throw bad('SELF', 'Saját magadat nem hívhatod.');
      if (!(await t.selectFrom('phone_numbers').select('number').where('number', '=', to).where('status', '=', 'ACTIVE').executeTakeFirst())) throw notFound('NUMBER_NOT_FOUND', 'A hívott szám nem létezik.');
      const voiceOn = (await this.k.int('phone_voice_enabled')) === 1 && !!process.env.LIVEKIT_URL;
      const reach = await this.holderOf(t, to);
      const status = !voiceOn ? 'UNAVAILABLE' : reach ? 'RINGING' : 'MISSED';
      const r = await t.insertInto('phone_calls').values({ from_number: p.number, to_number: to, status, ended_at: status === 'RINGING' ? null : new Date() }).returning(['id']).executeTakeFirstOrThrow();
      await t.insertInto('phone_notifications').values({ number: to, kind: 'CALL', title: status === 'RINGING' ? `Bejövő hívás: ${p.number}` : `Nem fogadott hívás: ${p.number}`, body: status === 'UNAVAILABLE' ? 'Hanghívás jelenleg nem elérhető – hívd vissza vagy írj SMS-t.' : null }).execute();
      if (reach) await this.k.pushChar(reach.character_id, { type: 'phone.call', callId: r.id, from: p.number, status });
      return { ok: true, callId: r.id, status, note: status === 'UNAVAILABLE' ? 'Hanghívás jelenleg nem elérhető (nincs bekapcsolt, tesztelt hangszolgáltatás). A hívás rögzült a híváslistában.' : null };
    });
  }
  async callEnd(u: AuthUser, id: string, d: { characterId: string; phoneId?: string; answer?: boolean }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const p = await this.use(t, c.id, d.phoneId, { network: true, drain: 0 });
      const call = await t.selectFrom('phone_calls').selectAll().where('id', '=', id).where((eb: any) => eb.or([eb('from_number', '=', p.number), eb('to_number', '=', p.number)])).forUpdate().executeTakeFirst();
      if (!call) throw notFound('CALL_NOT_FOUND', 'Nincs ilyen hívás.');
      if (d.answer && call.status === 'RINGING' && call.to_number === p.number) { await t.updateTable('phone_calls').set({ status: 'ANSWERED', answered_at: new Date() }).where('id', '=', id).execute(); return { ok: true, status: 'ANSWERED' }; }
      const st = call.status === 'RINGING' ? (call.to_number === p.number ? 'REJECTED' : 'MISSED') : call.status === 'ANSWERED' ? 'ENDED' : call.status;
      await t.updateTable('phone_calls').set({ status: st, ended_at: new Date() }).where('id', '=', id).execute();
      return { ok: true, status: st };
    });
  }
  async callLog(u: AuthUser, cid: string, phoneId?: string) {
    const c = await this.k.myChar(u, cid);
    return this.k.tx(async (t) => {
      const p = await this.use(t, c.id, phoneId, { network: false, drain: 0 });
      if (!p.number) return { items: [] };
      const r = await t.selectFrom('phone_calls').selectAll().where((eb: any) => eb.or([eb('from_number', '=', p.number), eb('to_number', '=', p.number)])).orderBy('started_at', 'desc').limit(100).execute();
      const book = new Map((await t.selectFrom('phone_contacts').select(['number', 'name']).where('phone_id', '=', p.id).execute()).map((x: any) => [x.number, x.name]));
      return { items: r.map((x: any) => { const out = x.from_number === p.number; const other = out ? x.to_number : x.from_number;
        return { id: x.id, direction: out ? 'OUT' : 'IN', number: other, name: book.get(other) || null, status: x.status, at: x.started_at, durationS: x.answered_at && x.ended_at ? Math.round((new Date(x.ended_at).getTime() - new Date(x.answered_at).getTime()) / 1000) : 0 }; }) };
    });
  }

  // ---------- alkalmazások ----------
  async bank(u: AuthUser, cid: string, phoneId?: string) {
    const c = await this.k.myChar(u, cid);
    await this.k.tx((t) => this.use(t, c.id, phoneId, { network: true, drain: 0.2 }));
    return this.eco.summary(u, cid);
  }
  /** NFt átutalás a telefonról: címzett NB-azonosítóval vagy telefonszámmal (a szám előfizetőjéhez). A meglévő átutalási szabályok érvényesek. */
  async transfer(u: AuthUser, d: { characterId: string; phoneId?: string; to: string; amount: string; reference?: string; idempotencyKey: string }) {
    const c = await this.k.myChar(u, d.characterId);
    await this.k.tx((t) => this.use(t, c.id, d.phoneId, { network: true, drain: 0.3 }));
    let to = String(d.to || '').trim();
    if (!/^NB-/i.test(to)) {
      const n = await this.db.selectFrom('phone_numbers as n').innerJoin('characters as c', 'c.id', 'n.subscriber_character_id').select(['c.public_id']).where('n.number', '=', normNumber(to)).where('n.status', '=', 'ACTIVE').executeTakeFirst();
      if (!n) throw notFound('NUMBER_NOT_FOUND', 'Ehhez a telefonszámhoz nem tartozik mobilbank-előfizető.');
      to = n.public_id;
    }
    if (!/^\d+$/.test(String(d.amount || ''))) throw bad('BAD_AMOUNT', 'Érvénytelen összeg.');
    const r = await this.eco.transfer(u, d.characterId, { to, amount: BigInt(d.amount), reference: (d.reference || 'Mobilbank – NEMESIS telefon').slice(0, 140), idempotencyKey: `phone:${d.idempotencyKey}` });
    return r;
  }
  async apps(u: AuthUser, app: string, cid: string, q: any) {
    const c = await this.k.myChar(u, cid);
    await this.k.tx((t) => this.use(t, c.id, q.phoneId, { network: !['map'].includes(app), drain: 0.2 }));
    switch (app) {
      case 'map': {
        const locs = await this.db.selectFrom('map_locations').select(['public_id', 'name', 'type', 'address', 'district', 'x', 'y']).where('deleted_at', 'is', null).where('visibility', '=', 'PUBLIC').orderBy('name').limit(500).execute();
        const p = (await this.k.tx((t) => this.phonesOf(t, c.id)))[0];
        return { items: locs.map((l: any) => ({ id: l.public_id, name: l.name, type: l.type, address: l.address, district: l.district, x: Number(l.x), y: Number(l.y) })), waypoint: p?.settings?.waypoint || null };
      }
      case 'jobs': return this.jobs.postings({ q: q.q });
      case 'market': {
        const r = await this.db.selectFrom('market_listings').select(['public_id', 'asset_type', 'title', 'price', 'quantity', 'created_at']).where('status', '=', 'ACTIVE').orderBy('created_at', 'desc').limit(50).execute();
        return { items: r.map((x: any) => ({ id: x.public_id, type: x.asset_type, title: x.title, price: x.price, quantity: x.quantity, at: x.created_at })) };
      }
      case 'business': {
        const r = await this.db.selectFrom('business_members as m').innerJoin('businesses as b', 'b.id', 'm.business_id').leftJoin('ledger_accounts as a', 'a.id', 'b.account_id')
          .select(['b.public_id', 'b.name', 'b.legal_form', 'b.status', 'm.is_manager', 'm.share_bps', 'a.balance']).where('m.character_id', '=', c.id).execute();
        return { items: r.map((x: any) => ({ id: x.public_id, name: x.name, form: x.legal_form, status: x.status, manager: x.is_manager, sharePct: x.share_bps / 100, balance: x.is_manager ? x.balance : null })) };
      }
      case 'gov': return { documents: (await this.citizen.myDocuments(u, cid)), fines: (await this.citizen.myFines(u, cid)) };
      default: throw notFound('APP_NOT_FOUND', 'Nincs ilyen alkalmazás.');
    }
  }
  async waypoint(u: AuthUser, d: { characterId: string; phoneId?: string; locationId: string | null }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const p = await this.use(t, c.id, d.phoneId, { network: false });
      let wp: any = null;
      if (d.locationId) { const l = await t.selectFrom('map_locations').select(['public_id', 'name', 'x', 'y']).where('public_id', '=', String(d.locationId).toUpperCase()).where('deleted_at', 'is', null).where('visibility', '=', 'PUBLIC').executeTakeFirst();
        if (!l) throw notFound('LOCATION_NOT_FOUND', 'Nincs ilyen nyilvános helyszín.'); wp = { id: l.public_id, name: l.name, x: Number(l.x), y: Number(l.y), setAt: new Date() }; }
      await t.updateTable('phones').set({ settings: JSON.stringify({ ...(p.settings || {}), waypoint: wp }) }).where('id', '=', p.id).execute();
      return { ok: true, waypoint: wp };
    });
  }
  async emergency(u: AuthUser, d: { characterId: string; phoneId?: string; service: 'POLICE' | 'EMS' | 'FIRE'; description: string; x: number; y: number; address?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    await this.k.tx((t) => this.use(t, c.id, d.phoneId, { network: false, drain: 0.2 })); // a 112 SIM nélkül is hívható
    return this.dispatch.call112(u, { characterId: d.characterId, service: d.service, description: d.description, x: d.x, y: d.y, address: d.address });
  }
  // ---------- taxi ----------
  async taxiOrder(u: AuthUser, d: { characterId: string; phoneId?: string; from: string; to: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const p = await this.use(t, c.id, d.phoneId, { network: true });
      if (await t.selectFrom('taxi_requests').select('id').where('character_id', '=', c.id).where('status', 'in', ['OPEN', 'ACCEPTED']).executeTakeFirst()) throw conflict('TAXI_ACTIVE', 'Már van folyamatban lévő taxirendelésed.');
      const pid = await this.k.nextId('TAXI', t);
      await t.insertInto('taxi_requests').values({ public_id: pid, character_id: c.id, from_text: this.k.cx.validText(d.from, 120, 'Az indulási hely'), to_text: this.k.cx.validText(d.to, 120, 'Az úti cél'), from_number: p.number }).execute();
      const drivers = await t.selectFrom('employment_contracts').select('character_id').where('job_code', '=', 'TAXIS').where('status', '=', 'ACTIVE').execute();
      for (const x of drivers) await this.k.notifyChar(x.character_id, { kind: 'IC_TAXI', title: `Új fuvar: ${d.from} → ${d.to}`, link: '#telefon' });
      return { ok: true, id: pid, drivers: drivers.length };
    });
  }
  async taxiBoard(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    const isDriver = !!(await this.db.selectFrom('employment_contracts').select('id').where('character_id', '=', c.id).where('job_code', '=', 'TAXIS').where('status', '=', 'ACTIVE').executeTakeFirst());
    const mine = await this.db.selectFrom('taxi_requests').selectAll().where('character_id', '=', c.id).orderBy('created_at', 'desc').limit(10).execute();
    const open = isDriver ? await this.db.selectFrom('taxi_requests').select(['public_id', 'from_text', 'to_text', 'from_number', 'status', 'created_at', 'driver_character_id']).where((eb: any) => eb.or([eb('status', '=', 'OPEN'), eb('driver_character_id', '=', c.id)])).where('status', 'in', ['OPEN', 'ACCEPTED']).orderBy('created_at').execute() : [];
    return { isDriver, mine: mine.map((x: any) => ({ id: x.public_id, from: x.from_text, to: x.to_text, status: x.status, at: x.created_at })), open: open.map((x: any) => ({ id: x.public_id, from: x.from_text, to: x.to_text, callback: x.from_number, status: x.status, mine: x.driver_character_id === c.id, at: x.created_at })) };
  }
  async taxiAct(u: AuthUser, id: string, d: { characterId: string; action: 'ACCEPT' | 'DONE' | 'CANCEL' }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const r = await t.selectFrom('taxi_requests').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
      if (!r) throw notFound('NOT_FOUND', 'Nincs ilyen taxirendelés.');
      if (d.action === 'CANCEL') { if (r.character_id !== c.id || r.status === 'DONE') throw forbidden('NOT_ALLOWED', 'Ezt nem mondhatod le.'); await t.updateTable('taxi_requests').set({ status: 'CANCELLED', closed_at: new Date() }).where('id', '=', r.id).execute(); return { ok: true }; }
      const driver = await t.selectFrom('employment_contracts').select('id').where('character_id', '=', c.id).where('job_code', '=', 'TAXIS').where('status', '=', 'ACTIVE').executeTakeFirst();
      if (!driver) throw forbidden('NOT_TAXI_DRIVER', 'Csak aktív munkaviszonyban lévő taxis fogadhat el fuvart.');
      if (d.action === 'ACCEPT') { if (r.status !== 'OPEN') throw conflict('TAKEN', 'Ezt a fuvart már elvállalták.'); await t.updateTable('taxi_requests').set({ status: 'ACCEPTED', driver_character_id: c.id, accepted_at: new Date() }).where('id', '=', r.id).execute();
        await this.k.notifyChar(r.character_id, { kind: 'IC_TAXI', title: 'A taxi úton van', body: `Sofőr: ${c.fullName}`, link: '#telefon' }); return { ok: true }; }
      if (r.driver_character_id !== c.id || r.status !== 'ACCEPTED') throw conflict('NOT_YOURS', 'Ez nem a te folyamatban lévő fuvarod.');
      await t.updateTable('taxi_requests').set({ status: 'DONE', closed_at: new Date() }).where('id', '=', r.id).execute();
      return { ok: true };
    });
  }
  async markRead(u: AuthUser, d: { characterId: string; phoneId?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => { const p = await this.use(t, c.id, d.phoneId, { network: false, drain: 0 }); if (p.number) await t.updateTable('phone_notifications').set({ read_at: new Date() }).where('number', '=', p.number).where('read_at', 'is', null).execute(); return { ok: true }; });
  }
}
