import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { UwCore } from './uw.core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, notFound } from '../common/errors';

/**
 * NEMESIS STREET RACING – legális és illegális RP-versenyek.
 * Nevezési díj → verseny letétszámlája (RACE_ENTRY); díjazás a letétből (RACE_PRIZE), szervezői jutalék; visszalépés / elmaradás → visszatérítés.
 * Az időmérés és az ellenőrzőpontok elérése KIZÁRÓLAG a Game Bridge-ről jöhet (RACE_CHECKPOINT / RACE_FINISH) – a webről nem állítható.
 * Jelenleg csak a Mock Game Adapter küldhet ilyet, és csak teszt-fiók karakterére: a valós járműmozgás igazolása későbbi, hiteles
 * játékadapterre vár (verification = MOCK_ONLY).
 */
@Injectable()
export class RacingService {
  constructor(private c: UwCore) {}
  private get db() { return this.c.db; }

  async list(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    const rows = (await sql<any>`SELECT r.public_id, r.name, r.legal, r.category, r.laps, r.entry_fee::text, r.max_entrants, r.starts_at, r.status, r.checkpoints, r.verification, r.house_cut_bps, r.prize_split,
        o.public_id AS organizer, (SELECT count(*)::int FROM race_entries e WHERE e.race_id = r.id AND e.status IN ('ENTERED','FINISHED','DNF')) AS entrants,
        (SELECT e.status FROM race_entries e WHERE e.race_id = r.id AND e.character_id = ${ch.id}) AS my_status, (SELECT e.position FROM race_entries e WHERE e.race_id = r.id AND e.character_id = ${ch.id}) AS my_position
      FROM races r JOIN characters o ON o.id = r.organizer_character_id
      WHERE r.status IN ('OPEN','RUNNING') OR r.organizer_character_id = ${ch.id} OR EXISTS (SELECT 1 FROM race_entries e WHERE e.race_id = r.id AND e.character_id = ${ch.id})
      ORDER BY r.starts_at DESC LIMIT 100`.execute(this.db)).rows;
    // az illegális versenyek csak alvilági kapcsolattal / ismertséggel láthatók
    const underworld = (await this.c.membership(this.db, ch.id)).length > 0 || (await this.c.repOf(this.db, ch.id)) > 0;
    const stats = await this.db.selectFrom('racer_stats').selectAll().where('character_id', '=', ch.id).executeTakeFirst();
    return { items: rows.filter((r: any) => r.legal || underworld || r.organizer === ch.public_id).map((r: any) => ({ id: r.public_id, name: r.name, legal: r.legal, category: r.category, laps: r.laps, entryFee: r.entry_fee,
      maxEntrants: r.max_entrants, entrants: r.entrants, startsAt: r.starts_at, status: r.status, checkpoints: r.checkpoints.length, route: r.checkpoints, verification: r.verification, organizer: r.organizer, houseCutBps: r.house_cut_bps, prizeSplit: r.prize_split,
      mine: r.organizer === ch.public_id, myStatus: r.my_status, myPosition: r.my_position })), stats: stats ? { races: stats.races, wins: stats.wins, podiums: stats.podiums, rating: stats.rating } : null };
  }
  async create(u: AuthUser, d: { characterId: string; name: string; legal: boolean; category: string; checkpoints: [number, number][]; laps?: number; entryFee: string; houseCutBps?: number; prizeSplit?: number[]; maxEntrants?: number; startsAt: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    await this.c.k.requireModule('crime.racing', 'versenyszervezés');
    this.c.assert(Array.isArray(d.checkpoints) && d.checkpoints.length >= 2 && d.checkpoints.length <= 50 && d.checkpoints.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && v >= 0 && v <= 1100)), 'BAD_ROUTE', 'Az útvonal 2–50 ellenőrzőpont a térkép koordinátarendszerében (0–1100).');
    this.c.assert(/^\d{1,10}$/.test(String(d.entryFee)), 'BAD_FEE', 'A nevezési díj nemnegatív egész NFt.');
    const split = d.prizeSplit || [6000, 3000, 1000];
    this.c.assert(split.length >= 1 && split.length <= 10 && split.every((x) => Number.isInteger(x) && x >= 0) && split.reduce((a, b) => a + b, 0) === 10000, 'BAD_SPLIT', 'A díjfelosztás bázispontjainak összege 10000.');
    const cut = d.houseCutBps ?? 1000; this.c.assert(Number.isInteger(cut) && cut >= 0 && cut <= (await this.c.int('race_house_cut_max_bps')), 'BAD_CUT', 'Túl nagy szervezői jutalék.');
    const starts = new Date(d.startsAt); this.c.assert(!isNaN(starts.getTime()) && starts.getTime() > Date.now() - 60000, 'BAD_TIME', 'A kezdés ideje nem lehet a múltban.');
    this.c.assert(['UTCAI', 'SPORT', 'SZUPERSPORT', 'TEREPJARO', 'MOTOR', 'BARMI'].includes(d.category), 'BAD_CATEGORY', 'Ismeretlen járműkategória.');
    for (const [x, y] of d.checkpoints) this.c.assert(!(await this.c.inProtectedZone(this.db, x, y)) || d.legal, 'PROTECTED_ZONE', 'Illegális verseny útvonala nem vezethet védett RP-zónán át.', 'forbidden');
    return this.c.tx(async (t) => {
      const pid = await this.c.nextId('VRS', t);
      const r = await t.insertInto('races').values({ public_id: pid, name: this.c.k.cx.validText(d.name, 60, 'A név').trim(), legal: !!d.legal, category: d.category, checkpoints: JSON.stringify(d.checkpoints), laps: Math.max(1, Math.min(20, d.laps || 1)),
        entry_fee: String(d.entryFee), house_cut_bps: cut, prize_split: JSON.stringify(split), max_entrants: Math.max(2, Math.min(32, d.maxEntrants || 8)), organizer_character_id: ch.id, starts_at: starts }).returning(['id']).executeTakeFirstOrThrow();
      const seq = (await sql<{ n: string }>`SELECT nextval('ledger_account_seq')::text AS n`.execute(t)).rows[0].n;
      const acc = await t.insertInto('ledger_accounts').values({ number: `NFT-${seq.padStart(4, '0')}-${String(Math.floor(Math.random() * 1e4)).padStart(4, '0')}-${String(Math.floor(Math.random() * 1e4)).padStart(4, '0')}`, owner_type: 'RACE', owner_id: r.id, kind: 'ESCROW', name: `Verseny letét – ${pid}` }).returning('id').executeTakeFirstOrThrow();
      await t.updateTable('races').set({ escrow_account_id: acc.id }).where('id', '=', r.id).execute();
      if (!d.legal) await this.c.repAdjust(t, ch.id, 1, `race-org:${r.id}`, 'crime.racing');
      return { ok: true, id: pid };
    });
  }
  private async race(t: any, ref: string) { const r = await t.selectFrom('races').selectAll().where('public_id', '=', String(ref).toUpperCase()).forUpdate().executeTakeFirst(); if (!r) throw notFound('RACE_NOT_FOUND', 'Nincs ilyen verseny.'); return r; }
  async enter(u: AuthUser, d: { characterId: string; race: string; plate: string; idempotencyKey: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    await this.c.k.requireModule('crime.racing', 'nevezés');
    return this.c.tx(async (t) => {
      const r = await this.race(t, d.race);
      this.c.assert(r.status === 'OPEN', 'NOT_OPEN', 'Erre a versenyre már nem lehet nevezni.', 'conflict');
      const v = await t.selectFrom('vehicles').select(['id', 'owner_character_id', 'status']).where('plate', '=', String(d.plate).toUpperCase()).executeTakeFirst();
      this.c.assert(v && v.owner_character_id === ch.id && v.status === 'ACTIVE', 'NOT_YOUR_VEHICLE', 'Csak saját, forgalomban lévő járművel lehet nevezni.', 'forbidden');
      const vs = await t.selectFrom('vehicle_crime_status').select('status').where('vehicle_id', '=', v.id).executeTakeFirst();
      this.c.assert(!vs || !['STOLEN', 'WANTED', 'CHOPPED'].includes(vs.status), 'VEHICLE_MISSING', 'Ez a jármű nincs nálad.', 'conflict');
      const n = Number((await t.selectFrom('race_entries').select(sql<number>`count(*)::int`.as('n')).where('race_id', '=', r.id).where('status', '=', 'ENTERED').executeTakeFirst()).n);
      this.c.assert(n < r.max_entrants, 'RACE_FULL', 'A mezőny betelt.', 'conflict');
      let fee: any = null;
      if (BigInt(r.entry_fee) > 0n) fee = await this.c.post(t, { idempotencyKey: `race-entry:${r.id}:${ch.id}`, type: 'RACE_ENTRY', reason: `Nevezési díj – ${r.name}`, actorUserId: u.id, actorCharacterId: ch.id, metadata: { race: r.public_id },
        lines: [{ accountId: (await this.c.k.account(t, ch.id, 'CHECKING')).id, amount: -BigInt(r.entry_fee) }, { accountId: r.escrow_account_id, amount: BigInt(r.entry_fee) }] });
      try { await t.insertInto('race_entries').values({ race_id: r.id, character_id: ch.id, vehicle_id: v.id, fee_entry_id: fee?.id || null }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_ENTERED', 'Már neveztél (vagy ez a jármű már nevezett).'); throw e; }
      return { ok: true };
    });
  }
  async withdraw(u: AuthUser, d: { characterId: string; race: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const r = await this.race(t, d.race);
      this.c.assert(r.status === 'OPEN', 'NOT_OPEN', 'Csak a rajt előtt lehet visszalépni.', 'conflict');
      const e = await t.selectFrom('race_entries').selectAll().where('race_id', '=', r.id).where('character_id', '=', ch.id).where('status', '=', 'ENTERED').forUpdate().executeTakeFirst();
      if (!e) throw notFound('ENTRY_NOT_FOUND', 'Nem neveztél erre a versenyre.');
      await this.refund(t, r, e, u.id);
      await t.updateTable('race_entries').set({ status: 'WITHDRAWN' }).where('id', '=', e.id).execute();
      return { ok: true };
    });
  }
  private async refund(t: any, r: any, e: any, actor: string | null) {
    if (BigInt(r.entry_fee) <= 0n) return;
    await this.c.post(t, { idempotencyKey: `race-refund:${r.id}:${e.character_id}:${e.id}`, type: 'RACE_REFUND', reason: `Nevezési díj visszatérítése – ${r.name}`, actorUserId: actor, actorCharacterId: e.character_id, metadata: { race: r.public_id },
      lines: [{ accountId: r.escrow_account_id, amount: -BigInt(r.entry_fee) }, { accountId: (await this.c.k.account(t, e.character_id, 'CHECKING')).id, amount: BigInt(r.entry_fee) }] });
  }
  async start(u: AuthUser, d: { characterId: string; race: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    await this.c.k.requireModule('crime.racing', 'rajt');   // visszalépés, lezárás, lefújás kikapcsolt modulnál is (visszatérítés)
    return this.c.tx(async (t) => {
      const r = await this.race(t, d.race);
      this.c.assert(r.organizer_character_id === ch.id, 'ORGANIZER_ONLY', 'Csak a szervező indíthatja.', 'forbidden');
      this.c.assert(r.status === 'OPEN', 'NOT_OPEN', 'A verseny már elindult vagy lezárult.', 'conflict');
      const n = Number((await t.selectFrom('race_entries').select(sql<number>`count(*)::int`.as('n')).where('race_id', '=', r.id).where('status', '=', 'ENTERED').executeTakeFirst()).n);
      this.c.assert(n >= 2, 'NOT_ENOUGH', 'Legalább 2 nevező kell.', 'conflict');
      await t.updateTable('races').set({ status: 'RUNNING' }).where('id', '=', r.id).execute();
      if (!r.legal && this.c.chance(this.c.newSeed(), 'race', 50)) {
        const [x, y] = r.checkpoints[0];
        await this.c.dispatch.create(t, { service: 'POLICE', description: 'Bejelentés: illegális gyorsulási verseny a környéken', x, y, source: 'CRIME_ENGINE', priority: 3 });
      }
      return { ok: true, verification: r.verification, note: 'Az időmérés a játékszerverről (Game Bridge) érkezik; a webről nem állítható.' };
    });
  }
  /** Game Bridge: ellenőrzőpont / cél (a sorrendet és a monoton időt a szerver ellenőrzi) */
  async bridge(charId: string, type: 'RACE_CHECKPOINT' | 'RACE_FINISH', p: { raceId: string; checkpoint?: number; atMs: number }, eventId: string, source: string) {
    return this.c.tx(async (t) => {
      const r = await this.race(t, p.raceId);
      this.c.assert(r.status === 'RUNNING', 'NOT_RUNNING', 'A verseny nem fut.', 'conflict');
      const e = await t.selectFrom('race_entries').selectAll().where('race_id', '=', r.id).where('character_id', '=', charId).where('status', '=', 'ENTERED').forUpdate().executeTakeFirst();
      if (!e) throw notFound('ENTRY_NOT_FOUND', 'A karakter nem versenyző.');
      const total = r.checkpoints.length * r.laps;
      const at = Math.round(Number(p.atMs)); this.c.assert(Number.isFinite(at) && at > 0 && at < 6 * 3600e3, 'BAD_TIME', 'Érvénytelen időadat.');
      const last = await t.selectFrom('race_checkpoint_events').select(['checkpoint', 'at_ms']).where('entry_id', '=', e.id).orderBy('checkpoint', 'desc').executeTakeFirst();
      if (type === 'RACE_CHECKPOINT') {
        const cp = Number(p.checkpoint); this.c.assert(cp === (last ? last.checkpoint + 1 : 1) && cp <= total, 'CHECKPOINT_ORDER', 'Az ellenőrzőpontokat sorrendben kell elérni.', 'conflict');
        this.c.assert(!last || at > Number(last.at_ms), 'TIME_ORDER', 'Az időnek növekednie kell.', 'conflict');
        await t.insertInto('race_checkpoint_events').values({ race_id: r.id, entry_id: e.id, checkpoint: cp, at_ms: at, source, bridge_event_id: eventId }).execute();
        await t.updateTable('race_entries').set({ checkpoints_passed: cp }).where('id', '=', e.id).execute();
        return { ok: true, checkpoint: cp, of: total };
      }
      this.c.assert(e.checkpoints_passed >= total, 'INCOMPLETE', `A célhoz előbb mind a(z) ${total} ellenőrzőpontot el kell érni.`, 'conflict');
      this.c.assert(!last || at >= Number(last.at_ms), 'TIME_ORDER', 'Az időnek növekednie kell.', 'conflict');
      await t.updateTable('race_entries').set({ status: 'FINISHED', finish_ms: at }).where('id', '=', e.id).execute();
      return { ok: true, finishMs: at };
    });
  }
  /** a szervező lezárja: helyezés a mért idők alapján; a letétből díjazás és jutalék; senki sem ért célba → visszatérítés */
  async finish(u: AuthUser, d: { characterId: string; race: string; cancel?: boolean }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const r = await this.race(t, d.race);
      this.c.assert(r.organizer_character_id === ch.id, 'ORGANIZER_ONLY', 'Csak a szervező zárhatja le.', 'forbidden');
      this.c.assert(['OPEN', 'RUNNING'].includes(r.status), 'CLOSED', 'A verseny már lezárult.', 'conflict');
      const entries = await t.selectFrom('race_entries').selectAll().where('race_id', '=', r.id).where('status', 'in', ['ENTERED', 'FINISHED']).orderBy('finish_ms').execute();
      const finished = entries.filter((e: any) => e.status === 'FINISHED').sort((a: any, b: any) => Number(a.finish_ms) - Number(b.finish_ms));
      if (d.cancel || !finished.length) {
        for (const e of entries) { await this.refund(t, r, e, u.id); await t.updateTable('race_entries').set({ status: e.status === 'FINISHED' ? 'FINISHED' : 'DNF' }).where('id', '=', e.id).execute(); }
        await t.updateTable('races').set({ status: 'CANCELLED', finished_at: new Date() }).where('id', '=', r.id).execute();
        return { ok: true, status: 'CANCELLED', refunded: entries.length };
      }
      const pot = BigInt((await t.selectFrom('ledger_accounts').select('balance').where('id', '=', r.escrow_account_id).executeTakeFirstOrThrow()).balance);
      const cut = (pot * BigInt(r.house_cut_bps)) / 10000n, pool = pot - cut;
      const lines: any[] = [{ accountId: r.escrow_account_id, amount: -pot }];
      if (cut > 0n) lines.push({ accountId: (await this.c.k.account(t, r.organizer_character_id, 'CHECKING')).id, amount: cut });
      const split: number[] = r.prize_split; let paid = 0n; const res: any[] = [];
      for (const [i, e] of finished.entries()) {
        await t.updateTable('race_entries').set({ position: i + 1 }).where('id', '=', e.id).execute();
        const share = i < split.length ? (pool * BigInt(split[i])) / 10000n : 0n;
        if (share > 0n) { const acc = r.legal ? await this.c.k.account(t, e.character_id, 'CHECKING') : await this.c.dirtyAccount(t, e.character_id); lines.push({ accountId: acc.id, amount: share }); paid += share; }
        res.push({ position: i + 1, character: e.character_id, timeMs: Number(e.finish_ms), prize: share.toString() });
        await t.insertInto('racer_stats').values({ character_id: e.character_id, races: 1, wins: i === 0 ? 1 : 0, podiums: i < 3 ? 1 : 0, rating: 1000 + (finished.length - i) * 8 })
          .onConflict((oc: any) => oc.column('character_id').doUpdateSet({ races: sql`racer_stats.races + 1`, wins: sql`racer_stats.wins + ${i === 0 ? 1 : 0}`, podiums: sql`racer_stats.podiums + ${i < 3 ? 1 : 0}`, rating: sql`racer_stats.rating + ${Math.round((finished.length / 2 - i) * 8)}` })).execute();
        if (!r.legal) await this.c.repAdjust(t, e.character_id, i === 0 ? 3 : 1, `race:${r.id}`, 'crime.racing');
      }
      const remainder = pool - paid; // a fel nem osztott maradék (pl. kevesebb célba érő, mint díjazott hely) a szervezőhöz
      if (remainder > 0n) { const org = lines.find((l) => l.accountId === undefined); void org; lines.push({ accountId: (await this.c.k.account(t, r.organizer_character_id, 'CHECKING')).id, amount: remainder }); }
      if (pot > 0n) await this.c.post(t, { idempotencyKey: `race-prize:${r.id}`, type: 'RACE_PRIZE', reason: `Versenydíjazás – ${r.name}`, actorUserId: u.id, actorCharacterId: ch.id, metadata: { race: r.public_id }, lines });
      for (const e of entries.filter((x: any) => x.status === 'ENTERED')) await t.updateTable('race_entries').set({ status: 'DNF' }).where('id', '=', e.id).execute();
      await t.updateTable('races').set({ status: 'FINISHED', finished_at: new Date() }).where('id', '=', r.id).execute();
      return { ok: true, status: 'FINISHED', pot: pot.toString(), houseCut: cut.toString(), results: res };
    });
  }
}
void bad;
