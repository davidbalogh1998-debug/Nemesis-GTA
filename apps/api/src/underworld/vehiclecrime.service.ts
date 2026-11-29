import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { UwCore } from './uw.core';
import { AuthUser } from '../common/auth.decorators';
import { conflict, forbidden, notFound } from '../common/errors';

/**
 * NEMESIS VEHICLE CRIME – a járműnyilvántartáshoz kapcsolt, FIKTÍV járműbűnözés.
 * A bűnügyi állapot (vehicle_crime_status) és a hivatalos tulajdonjog (vehicles.owner_character_id) KÜLÖN állapot: lopáskor a tulajdonos
 * nem változik, csak a tényleges birtokos (holder). A jármű egyetlen sor marad – duplikálni nem lehet.
 */
const ST_HU: Record<string, string> = { CLEAR: 'Rendben', STOLEN: 'Eltűnt (lopott)', WANTED: 'Körözött', RECOVERED: 'Visszaszerezve', CHOPPED: 'Szétszedve (megsemmisült)' };

@Injectable()
export class VehicleCrimeService {
  constructor(private c: UwCore) {}
  private get db() { return this.c.db; }

  /** Crime Engine horgok */
  hooks() {
    return {
      AUTOLOPAS: async (t: any, r: any) => {
        const v = await t.selectFrom('vehicles').select(['id', 'plate', 'owner_character_id']).where('id', '=', r.target_ref).forUpdate().executeTakeFirstOrThrow();
        await t.insertInto('vehicle_crime_status').values({ vehicle_id: v.id, status: 'STOLEN', stolen_run_id: r.id, updated_at: new Date() })
          .onConflict((oc: any) => oc.column('vehicle_id').doUpdateSet({ status: 'STOLEN', stolen_run_id: r.id, reported_stolen_at: null, reported_by_character_id: null, insurance_claim_entry_id: null, updated_at: new Date() })).execute();
        await t.updateTable('vehicles').set({ holder_character_id: r.leader_character_id, garage_property_id: null, updated_at: new Date() }).where('id', '=', v.id).execute();
        await t.insertInto('vehicle_crime_events').values({ vehicle_id: v.id, kind: 'STOLEN', data: JSON.stringify({ run: r.public_id }) }).execute();
        if (v.owner_character_id) await this.c.k.notifyChar(v.owner_character_id, { kind: 'VEHICLE_MISSING', title: 'Eltűnt a járműved', body: `A(z) ${v.plate} rendszámú jármű nincs a helyén. Tegyél bejelentést (Alvilág → Járművek / Ügyfélkapu).`, link: '#jarmuvek' });
        return { vehicle: v.plate, status: 'STOLEN' };
      },
      BONTOI_KULDETES: async (t: any, r: any) => {
        const v = await t.selectFrom('vehicles').select(['id', 'plate']).where('id', '=', r.target_ref).forUpdate().executeTakeFirstOrThrow();
        await t.updateTable('vehicle_crime_status').set({ status: 'CHOPPED', updated_at: new Date() }).where('vehicle_id', '=', v.id).execute();
        await t.updateTable('vehicles').set({ holder_character_id: null, updated_at: new Date() }).where('id', '=', v.id).execute();
        await t.insertInto('vehicle_crime_events').values({ vehicle_id: v.id, kind: 'CHOPPED', data: JSON.stringify({ run: r.public_id }) }).execute();
        return { vehicle: v.plate, status: 'CHOPPED' };
      },
    };
  }

  /** tulajdonos: saját járművek bűnügyi állapota */
  async mine(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    const r = await sql<any>`SELECT v.plate, v.model_code, v.color, v.insured_until, COALESCE(s.status, 'CLEAR') AS status, s.reported_stolen_at, s.insurance_claim_entry_id IS NOT NULL AS claimed,
        v.holder_character_id IS NOT NULL AND v.holder_character_id <> v.owner_character_id AS not_with_owner
      FROM vehicles v LEFT JOIN vehicle_crime_status s ON s.vehicle_id = v.id WHERE v.owner_character_id = ${ch.id} ORDER BY v.plate`.execute(this.db);
    return { items: r.rows.map((x: any) => ({ plate: x.plate, model: x.model_code, color: x.color, insuredUntil: x.insured_until, status: x.status, statusHu: ST_HU[x.status], reportedAt: x.reported_stolen_at, claimed: x.claimed })) };
  }
  /** tulajdonosi bejelentés → körözött */
  async report(u: AuthUser, d: { characterId: string; plate: string; note?: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const v = await t.selectFrom('vehicles').select(['id', 'plate', 'owner_character_id']).where('plate', '=', String(d.plate).toUpperCase()).forUpdate().executeTakeFirst();
      if (!v || v.owner_character_id !== ch.id) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen saját járműved.');
      const s = await t.selectFrom('vehicle_crime_status').selectAll().where('vehicle_id', '=', v.id).executeTakeFirst();
      this.c.assert(!s || ['CLEAR', 'STOLEN', 'RECOVERED'].includes(s.status), 'ALREADY_REPORTED', 'Ezt a járművet már bejelentetted, vagy megsemmisült.', 'conflict');
      await t.insertInto('vehicle_crime_status').values({ vehicle_id: v.id, status: 'WANTED', reported_stolen_at: new Date(), reported_by_character_id: ch.id, updated_at: new Date() })
        .onConflict((oc: any) => oc.column('vehicle_id').doUpdateSet({ status: 'WANTED', reported_stolen_at: new Date(), reported_by_character_id: ch.id, updated_at: new Date() })).execute();
      await t.insertInto('vehicle_crime_events').values({ vehicle_id: v.id, kind: 'REPORTED', actor_character_id: ch.id, data: JSON.stringify({ note: String(d.note || '').slice(0, 300) }) }).execute();
      return { ok: true, status: 'WANTED' };
    });
  }
  /** rendőrségi körözési lista (szolgálatban, MDT-joggal). Tettesre utaló adat NINCS benne. */
  async wanted(u: AuthUser, cid: string) {
    await this.c.k.state.ic(u, cid, 'police.mdt', { type: 'POLICE', duty: true });
    const r = await sql<any>`SELECT v.plate, v.model_code, v.color, s.status, s.reported_stolen_at FROM vehicle_crime_status s JOIN vehicles v ON v.id = s.vehicle_id
      WHERE s.status IN ('WANTED') ORDER BY s.reported_stolen_at DESC LIMIT 200`.execute(this.db);
    return { items: r.rows.map((x: any) => ({ plate: x.plate, model: x.model_code, color: x.color, status: x.status, statusHu: ST_HU[x.status], reportedAt: x.reported_stolen_at })) };
  }
  /** rendőr: jármű visszaszerzése (a tényleges birtoklás megszűnik, a tulajdonos értesítést kap) */
  async recover(u: AuthUser, d: { characterId: string; plate: string; note: string }) {
    const { c: officer } = await this.c.k.state.ic(u, d.characterId, 'police.mdt', { type: 'POLICE', duty: true });
    return this.c.tx(async (t) => {
      const v = await t.selectFrom('vehicles').select(['id', 'plate', 'owner_character_id']).where('plate', '=', String(d.plate).toUpperCase()).forUpdate().executeTakeFirst();
      if (!v) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen jármű.');
      const s = await t.selectFrom('vehicle_crime_status').selectAll().where('vehicle_id', '=', v.id).executeTakeFirst();
      this.c.assert(s && ['STOLEN', 'WANTED'].includes(s.status), 'NOT_MISSING', 'Ez a jármű nincs eltűntként nyilvántartva.', 'conflict');
      await t.updateTable('vehicle_crime_status').set({ status: 'RECOVERED', updated_at: new Date() }).where('vehicle_id', '=', v.id).execute();
      await t.updateTable('vehicles').set({ holder_character_id: null, updated_at: new Date() }).where('id', '=', v.id).execute();
      await t.insertInto('vehicle_crime_events').values({ vehicle_id: v.id, kind: 'RECOVERED', actor_character_id: officer.id, data: JSON.stringify({ note: String(d.note || '').slice(0, 300) }) }).execute();
      if (v.owner_character_id) await this.c.k.notifyChar(v.owner_character_id, { kind: 'VEHICLE_RECOVERED', title: 'Járműved előkerült', body: `A rendőrség visszaszerezte a(z) ${v.plate} rendszámú járművet.`, link: '#jarmuvek' });
      await this.c.log('crime.vehicle.recover', u.id, 'vehicle', v.plate, { note: d.note }, t);
      return { ok: true };
    });
  }
  /** biztosítási kárigény: érvényes biztosítás + eltűnt (≥ 24 óra óta bejelentve) vagy megsemmisült jármű; lopásonként egyszer */
  async claim(u: AuthUser, d: { characterId: string; plate: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const v = await t.selectFrom('vehicles').select(['id', 'plate', 'owner_character_id', 'insured_until', 'purchase_price']).where('plate', '=', String(d.plate).toUpperCase()).forUpdate().executeTakeFirst();
      if (!v || v.owner_character_id !== ch.id) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen saját járműved.');
      const s = await t.selectFrom('vehicle_crime_status').selectAll().where('vehicle_id', '=', v.id).forUpdate().executeTakeFirst();
      this.c.assert(s && (s.status === 'CHOPPED' || (['STOLEN', 'WANTED'].includes(s.status) && s.reported_stolen_at && Date.now() - new Date(s.reported_stolen_at).getTime() >= 24 * 3600e3)), 'NOT_CLAIMABLE', 'Kárigény csak megsemmisült, vagy legalább 24 órája bejelentett, eltűnt járműre nyújtható be.', 'conflict');
      this.c.assert(!s.insurance_claim_entry_id, 'ALREADY_CLAIMED', 'Erre az esetre már kifizették a biztosítást.', 'conflict');
      this.c.assert(v.insured_until && new Date(v.insured_until) >= new Date(new Date().toISOString().slice(0, 10)), 'NOT_INSURED', 'A járműnek nincs érvényes biztosítása.', 'forbidden');
      const amount = (BigInt(v.purchase_price || 0) * 60n) / 100n;
      this.c.assert(amount > 0n, 'NO_VALUE', 'A jármű biztosítási értéke 0.');
      const e = await this.c.post(t, { idempotencyKey: `veh-claim:${v.id}:${s.stolen_run_id || s.reported_stolen_at}`, type: 'INSURANCE_CLAIM', reason: `Biztosítási kártérítés – ${v.plate}`, actorUserId: u.id, actorCharacterId: ch.id, metadata: { plate: v.plate, status: s.status },
        lines: [{ accountId: (await this.c.treasury(t)).id, amount: -amount }, { accountId: (await this.c.k.account(t, ch.id, 'CHECKING')).id, amount }] });
      await t.updateTable('vehicle_crime_status').set({ insurance_claim_entry_id: e.id, updated_at: new Date() }).where('vehicle_id', '=', v.id).execute();
      await this.c.emit(t, { source: 'INSURANCE_CLAIM', module: 'crime.vehicle', charId: ch.id, amount, ref: `veh-claim:${v.id}`, entryId: e.id, counted: false });   // legális kártérítés: naplózott, de nem bűnözési keret
      await t.insertInto('vehicle_crime_events').values({ vehicle_id: v.id, kind: 'INSURANCE_PAID', actor_character_id: ch.id, data: JSON.stringify({ amount: amount.toString() }) }).execute();
      return { ok: true, paid: amount.toString() };
    });
  }
  /** a jármű bűnügyi előzményei (tulajdonos; rendőr szolgálatban) – tettes nélkül */
  async history(u: AuthUser, cid: string, plate: string) {
    const ch = await this.c.myChar(u, cid);
    const v = await this.db.selectFrom('vehicles').select(['id', 'owner_character_id']).where('plate', '=', String(plate).toUpperCase()).executeTakeFirst();
    if (!v) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen jármű.');
    if (v.owner_character_id !== ch.id) await this.c.k.state.ic(u, cid, 'police.mdt', { type: 'POLICE', duty: true }).catch(() => { throw forbidden('NO_ACCESS', 'Nincs hozzáférésed.'); });
    return { items: await this.db.selectFrom('vehicle_crime_events').select(['kind', 'created_at']).where('vehicle_id', '=', v.id).orderBy('id', 'desc').limit(50).execute() };
  }
}
void conflict;
