import { Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { AccessToken, TrackSource } from 'livekit-server-sdk';
import { ConnectCore } from './core';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/**
 * NEMESIS Voice Engine – WebRTC SFU: önállóan üzemeltetett LiveKit (saját médiaprotokoll NINCS).
 * Az API csak hozzáférési tokent ad ki (rövid élettartam, szobához és jogosultsághoz kötve). A hang / kép / képernyő NEM megy át az API-n,
 * és a rendszer NEM rögzít: a token nem ad felvételi (egress / recorder) jogot, és felvételi szolgáltatás nincs konfigurálva.
 * STUN/TURN: a LiveKit beépített TURN-je és / vagy külső coturn (lásd infra/livekit). Ha a LiveKit nincs beállítva: 503 VOICE_UNAVAILABLE.
 */
@Injectable()
export class VoiceService {
  private log = new Logger('Connect-Voice');
  constructor(private k: ConnectCore) {}
  private get db() { return this.k.db; }
  cfg() { return { url: process.env.LIVEKIT_URL || '', key: process.env.LIVEKIT_API_KEY || '', secret: process.env.LIVEKIT_API_SECRET || '', internalUrl: process.env.LIVEKIT_INTERNAL_URL || process.env.LIVEKIT_URL || '' }; }
  configured() { const c = this.cfg(); return !!(c.url && c.key && c.secret && c.secret.length >= 32); }
  /** A LiveKit-szerver elérhetősége (állapotjelzéshez) – a HTTP gyökér „OK”-t ad. */
  async health() {
    if (!this.configured()) return { configured: false, reachable: false };
    const u = this.cfg().internalUrl.replace(/^ws/, 'http');
    try { const r = await fetch(u, { signal: AbortSignal.timeout(2000) }); return { configured: true, reachable: r.ok }; } catch { return { configured: true, reachable: false }; }
  }

  private async room(ref: string) {
    const r = await this.db.selectFrom('voice_rooms').selectAll().where((eb: any) => eb.or([eb('public_id', '=', String(ref).toUpperCase()), eb(sql`id::text`, '=', String(ref))])).executeTakeFirst();
    if (!r || r.archived) throw notFound('ROOM_NOT_FOUND', 'Nincs ilyen hangszoba.');
    return r;
  }
  /** Hangszoba-hozzáférés – ugyanazok a szabályok, mint a szöveges csatornáknál (frakció, vállalkozás, csoport, privát tagság). */
  async roomAccess(u: AuthUser, r: any): Promise<{ join: boolean; speak: boolean; video: boolean; screen: boolean; characterId: string | null; manage: boolean; reason?: string }> {
    const no = (reason: string) => ({ join: false, speak: false, video: false, screen: false, characterId: null, manage: false, reason });
    if (!this.k.can(u, 'connect.use')) return no('NO_PERMISSION');
    if (r.required_perm && !this.k.can(u, r.required_perm)) return no('NO_PERMISSION');
    const s = await this.k.sanctions(u.id);
    if (s.banned) return no('CHAT_BANNED');
    let characterId: string | null = null, manage = this.k.can(u, 'connect.manage');
    if (['PRIVATE', 'CALL', 'INTERVIEW'].includes(r.kind)) {
      const m = await this.db.selectFrom('voice_room_members').select('user_id').where('room_id', '=', r.id).where('user_id', '=', u.id).executeTakeFirst();
      if (!m) return no('NOT_MEMBER');
    } else if (['INSTITUTION', 'BUSINESS', 'GROUP'].includes(r.owner_type)) {
      // a frakció / vállalkozás / csoport szöveges csatornájával azonos tagsági szabály
      const ch = await this.db.selectFrom('chat_channels').selectAll().where('owner_type', '=', r.owner_type).where('owner_ref', '=', r.owner_ref).where('kind', '=', 'TEXT').executeTakeFirst();
      if (!ch) return no('NOT_MEMBER');
      const a = await this.k.access(u, ch, { fresh: true });
      if (!a.read) return no('NOT_MEMBER');
      characterId = a.characterId || null; manage = manage || !!a.manage;
    }
    if (r.min_rank_level > 0 && !manage) {
      const lv = (await sql<any>`SELECT COALESCE(cr.level, 0) l FROM user_profiles p LEFT JOIN community_ranks cr ON cr.id = p.community_rank_id WHERE p.user_id = ${u.id}`.execute(this.db)).rows[0]?.l ?? 0;
      if (lv < r.min_rank_level) return no('RANK_TOO_LOW');
    }
    if (r.scope === 'IC' && !characterId) {
      const c = await this.db.selectFrom('characters').select('id').where('user_id', '=', u.id).where('status', '=', 'ACTIVE').orderBy('created_at').executeTakeFirst();
      if (!c) return no('NO_CHARACTER');
      characterId = c.id;
    }
    const speak = !s.muted && (!r.speak_perm || this.k.can(u, r.speak_perm) || manage);
    return { join: true, speak, video: speak && r.allow_video, screen: speak && r.allow_screen, characterId, manage };
  }
  async list(u: AuthUser) {
    const rooms = await this.db.selectFrom('voice_rooms').selectAll().where('archived', '=', false).where('kind', 'in', ['PUBLIC', 'FACTION', 'PRIVATE']).orderBy('created_at').execute();
    const out: any[] = [];
    for (const r of rooms) { const a = await this.roomAccess(u, r); if (a.join) out.push(await this.view(r, a)); }
    return { items: out, available: this.configured() };
  }
  private async view(r: any, a?: any) {
    const active = (await sql<any>`SELECT count(DISTINCT user_id)::int n FROM voice_sessions WHERE room_id = ${r.id} AND left_at IS NULL AND issued_at > now() - interval '15 minutes'`.execute(this.db)).rows[0].n;
    return { id: r.public_id, name: r.name, kind: r.kind, scope: r.scope, ownerType: r.owner_type, ownerRef: r.owner_ref, maxParticipants: r.max_participants, allowVideo: r.allow_video, allowScreen: r.allow_screen,
      activeEstimate: active, canSpeak: a?.speak, canVideo: a?.video, canScreen: a?.screen };
  }
  /**
   * Csatlakozási token. Identitás: OOC szobában „u:<felhasználó>”, IC szobában „c:<karakterazonosító>” – IC-ben a fiók nem azonosítható.
   * A jogosultságok a tokenbe kerülnek (mikrofon / kamera / képernyő), így a LiveKit-szerver is kikényszeríti őket.
   */
  async token(u: AuthUser, ref: string) {
    if (!this.configured()) throw Object.assign(new (require('@nestjs/common').ServiceUnavailableException)({ code: 'VOICE_UNAVAILABLE', message: 'A hangszolgáltatás (LiveKit) nincs beállítva ezen a szerveren.' }));
    const r = await this.room(ref);
    const a = await this.roomAccess(u, r);
    if (!a.join) throw forbidden(a.reason === 'NOT_MEMBER' ? 'ROOM_FORBIDDEN' : a.reason || 'ROOM_FORBIDDEN', 'Ehhez a hangszobához nincs hozzáférésed.');
    const active = (await sql<any>`SELECT count(DISTINCT user_id)::int n FROM voice_sessions WHERE room_id = ${r.id} AND left_at IS NULL AND issued_at > now() - interval '15 minutes' AND user_id <> ${u.id}`.execute(this.db)).rows[0].n;
    if (active >= r.max_participants) throw conflict('ROOM_FULL', 'A hangszoba megtelt.');
    let identity: string, name: string;
    if (r.scope === 'IC') { const ch = (await this.k.chars([a.characterId!])).get(a.characterId!); identity = `c:${ch.id}`; name = ch.name; }
    else { const p = (await this.k.profiles([u.id])).get(u.id); identity = `u:${u.id}`; name = p.name; }
    const sources = [TrackSource.MICROPHONE, ...(a.video ? [TrackSource.CAMERA] : []), ...(a.screen ? [TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO] : [])];
    const at = new AccessToken(this.cfg().key, this.cfg().secret, { identity, name, ttl: '10m', metadata: JSON.stringify({ scope: r.scope }) });
    at.addGrant({ room: r.public_id, roomJoin: true, canSubscribe: true, canPublish: a.speak, canPublishData: true, canPublishSources: a.speak ? sources : [], roomRecord: false, roomAdmin: false, hidden: false });
    const jwt = await at.toJwt();
    await this.db.updateTable('voice_sessions').set({ left_at: new Date() }).where('room_id', '=', r.id).where('user_id', '=', u.id).where('left_at', 'is', null).execute();
    await this.db.insertInto('voice_sessions').values({ room_id: r.id, user_id: u.id, identity }).execute();
    return { url: this.cfg().url, token: jwt, room: await this.view(r, a), identity, expiresInSec: 600, permissions: { speak: a.speak, video: a.video, screen: a.screen }, recording: false };
  }
  async leave(u: AuthUser, ref: string) {
    const r = await this.room(ref);
    await this.db.updateTable('voice_sessions').set({ left_at: new Date() }).where('room_id', '=', r.id).where('user_id', '=', u.id).where('left_at', 'is', null).execute();
    return { ok: true };
  }

  // ---------- személyes / csoportos hívás ----------
  async call(u: AuthUser, d: { userIds: string[]; video?: boolean }) {
    const ids = [...new Set(d.userIds || [])].filter((x) => x !== u.id);
    if (!ids.length || ids.length > 9) throw bad('BAD_MEMBERS', '1–9 hívott fél adható meg.');
    for (const id of ids) {
      const blocked = await this.db.selectFrom('user_blocks').select('blocker_id').where((eb: any) => eb.or([eb.and([eb('blocker_id', '=', id), eb('blocked_id', '=', u.id)]), eb.and([eb('blocker_id', '=', u.id), eb('blocked_id', '=', id)])])).executeTakeFirst();
      if (blocked) throw forbidden('BLOCKED', 'Ezt a felhasználót nem hívhatod.');
      const p = await this.db.selectFrom('user_profiles').select('privacy').where('user_id', '=', id).executeTakeFirst();
      if (p?.privacy?.dm === 'NOBODY') throw forbidden('DM_DISABLED', 'A felhasználó nem fogad hívást.');
    }
    if (!(await this.k.redis.hit(`call:${u.id}`, 20, 600))) throw bad('RATE_LIMIT', 'Túl sok hívás rövid idő alatt.');
    const res = await this.k.tx(async (t) => {
      const room = await t.insertInto('voice_rooms').values({ public_id: await this.k.nextId('VR', t), name: ids.length > 1 ? 'Csoportos hívás' : 'Személyes hívás', kind: 'CALL', scope: 'OOC', owner_type: 'DIRECT',
        max_participants: ids.length + 1, allow_video: true, allow_screen: true, created_by: u.id }).returningAll().executeTakeFirstOrThrow();
      for (const id of [u.id, ...ids]) await t.insertInto('voice_room_members').values({ room_id: room.id, user_id: id }).execute();
      const call = await t.insertInto('voice_calls').values({ public_id: await this.k.nextId('CALL', t), room_id: room.id, caller_id: u.id, video: !!d.video }).returningAll().executeTakeFirstOrThrow();
      for (const id of [u.id, ...ids]) await t.insertInto('voice_call_participants').values({ call_id: call.id, user_id: id, status: id === u.id ? 'ACCEPTED' : 'INVITED' }).execute();
      return { call, room };
    });
    const me = (await this.k.profiles([u.id])).get(u.id);
    for (const id of ids) await this.k.pub(`u:${id}`, { type: 'call.invite', callId: res.call.public_id, roomId: res.room.public_id, from: me, video: !!d.video });
    return { callId: res.call.public_id, roomId: res.room.public_id };
  }
  async answer(u: AuthUser, callId: string, accept: boolean) {
    const c = (await sql<any>`SELECT c.*, r.public_id AS room FROM voice_calls c JOIN voice_rooms r ON r.id = c.room_id JOIN voice_call_participants p ON p.call_id = c.id AND p.user_id = ${u.id} WHERE c.public_id = ${callId}`.execute(this.db)).rows[0];
    if (!c) throw notFound('CALL_NOT_FOUND', 'Nincs ilyen hívás.');
    if (['ENDED', 'DECLINED', 'MISSED'].includes(c.status)) throw conflict('CALL_ENDED', 'A hívás már véget ért.');
    await this.db.updateTable('voice_call_participants').set({ status: accept ? 'ACCEPTED' : 'DECLINED' }).where('call_id', '=', c.id).where('user_id', '=', u.id).execute();
    if (accept) await this.db.updateTable('voice_calls').set({ status: 'ACTIVE' }).where('id', '=', c.id).execute();
    const others = await this.db.selectFrom('voice_call_participants').select('user_id').where('call_id', '=', c.id).where('user_id', '<>', u.id).execute();
    for (const o of others) await this.k.pub(`u:${o.user_id}`, { type: accept ? 'call.accepted' : 'call.declined', callId, by: u.id });
    return accept ? this.token(u, c.room) : { ok: true };
  }
  async hangup(u: AuthUser, callId: string) {
    const c = (await sql<any>`SELECT c.* FROM voice_calls c JOIN voice_call_participants p ON p.call_id = c.id AND p.user_id = ${u.id} WHERE c.public_id = ${callId}`.execute(this.db)).rows[0];
    if (!c) throw notFound('CALL_NOT_FOUND', 'Nincs ilyen hívás.');
    await this.db.updateTable('voice_call_participants').set({ status: 'LEFT' }).where('call_id', '=', c.id).where('user_id', '=', u.id).execute();
    const left = (await sql<any>`SELECT count(*)::int n FROM voice_call_participants WHERE call_id = ${c.id} AND status = 'ACCEPTED'`.execute(this.db)).rows[0].n;
    if (left <= 1) { await this.db.updateTable('voice_calls').set({ status: c.status === 'RINGING' ? 'MISSED' : 'ENDED', ended_at: new Date() }).where('id', '=', c.id).execute(); await this.db.updateTable('voice_rooms').set({ archived: true }).where('id', '=', c.room_id).execute(); }
    const others = await this.db.selectFrom('voice_call_participants').select('user_id').where('call_id', '=', c.id).where('user_id', '<>', u.id).execute();
    for (const o of others) await this.k.pub(`u:${o.user_id}`, { type: 'call.ended', callId, by: u.id });
    return { ok: true };
  }
  /** Interjúszoba: privát, csak a jelentkező és a kijelölt interjúztató; felvétel nincs. */
  async interviewRoom(t: any, name: string, members: string[]) {
    const room = await t.insertInto('voice_rooms').values({ public_id: await this.k.nextId('VR', t), name, kind: 'INTERVIEW', scope: 'OOC', owner_type: 'INTERVIEW', max_participants: 4, allow_video: true, allow_screen: false }).returningAll().executeTakeFirstOrThrow();
    for (const m of [...new Set(members)]) await t.insertInto('voice_room_members').values({ room_id: room.id, user_id: m }).onConflict((oc: any) => oc.doNothing()).execute();
    return room;
  }
}
