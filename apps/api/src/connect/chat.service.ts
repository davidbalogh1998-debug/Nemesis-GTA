import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { ConnectCore } from './core';
import { FilesService } from './files.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

/**
 * NEMESIS Chat Engine. Az üzenetek az adatbázisban tárolódnak (sorrend: csatornán belüli monoton bigserial azonosító),
 * a valós idejű kézbesítés Redis pub/sub → WebSocket. Küldés idempotens a kliens üzenetazonosítója alapján (nincs duplikáció újraküldéskor).
 * IC csatornában a szerző a KARAKTER: a válaszban soha nincs felhasználói azonosító.
 */
@Injectable()
export class ChatService {
  constructor(private k: ConnectCore, private files: FilesService) {}
  private get db() { return this.k.db; }

  // ---------- nézetek ----------
  private chView(c: any, extra: any = {}) {
    return { id: c.public_id, kind: c.kind, scope: c.scope, visibility: c.visibility, name: c.name, topic: c.topic, ownerType: c.owner_type, ownerRef: c.owner_ref, categoryId: c.category_id,
      slowModeSec: c.slow_mode_sec, archived: c.archived, position: c.position, ...extra };
  }
  async views(ch: any, rows: any[], viewer?: AuthUser) {
    const ic = ch.scope === 'IC';
    const authors = ic ? await this.k.chars(rows.map((m) => m.author_character_id)) : await this.k.profiles(rows.map((m) => m.author_user_id));
    const ids = rows.map((m) => m.id);
    const reacts = ids.length ? (await sql<any>`SELECT message_id::text AS id, emoji, count(*)::int AS n, bool_or(user_id = ${viewer?.id || null}::uuid) AS mine FROM message_reactions WHERE message_id = ANY(${ids}::bigint[]) GROUP BY 1, 2`.execute(this.db)).rows : [];
    return rows.map((m) => {
      const del = !!m.deleted_at;
      return { id: String(m.id), channelId: ch.public_id, clientMsgId: viewer && m.author_user_id === viewer.id ? m.client_msg_id : undefined,
        author: ic ? { kind: 'CHARACTER', ...(authors.get(m.author_character_id) || { id: '?', name: 'Ismeretlen' }) } : { kind: 'USER', ...(authors.get(m.author_user_id) || { id: m.author_user_id, name: 'Ismeretlen' }) },
        mine: viewer ? m.author_user_id === viewer.id : undefined,
        kind: m.kind, content: del ? '' : m.content, attachments: del ? [] : m.attachments, replyTo: m.reply_to ? String(m.reply_to) : null, deleted: del,
        editedAt: m.edited_at, pinned: !!m.pinned_at, createdAt: m.created_at,
        reactions: reacts.filter((r: any) => r.id === String(m.id)).map((r: any) => ({ emoji: r.emoji, count: r.n, mine: r.mine })) };
    });
  }

  // ---------- frakció- és vállalkozási terek automatikus létrehozása ----------
  /** Intézményi / céges belső csatornák pótlása. CORE 6.1: egyetlen lekérdezés keresi a HIÁNYZÓKAT (korábban szervezetenként egy
   *  külön lekérdezés futott minden csatornalistánál – sok cégnél ez tette lassúvá a bootstrapot). */
  async ensureOrgSpaces() {
    const missing = (await sql<any>`
      SELECT 'INSTITUTION' AS type, i.code AS ref, COALESCE(i.short_name, i.name) AS name FROM institutions i
        WHERE i.status = 'ACTIVE' AND NOT EXISTS (SELECT 1 FROM chat_channels c WHERE c.owner_type = 'INSTITUTION' AND c.owner_ref = i.code)
      UNION ALL
      SELECT 'BUSINESS', b.public_id, b.name FROM businesses b
        WHERE b.status = 'ACTIVE' AND NOT EXISTS (SELECT 1 FROM chat_channels c WHERE c.owner_type = 'BUSINESS' AND c.owner_ref = b.public_id)`.execute(this.db)).rows;
    for (const { type, ref, name } of missing as { type: string; ref: string; name: string }[]) {
      await this.k.tx(async (t) => {
        await sql`SELECT pg_advisory_xact_lock(hashtext(${'cx-org:' + ref}))`.execute(t);
        if (await t.selectFrom('chat_channels').select('id').where('owner_type', '=', type).where('owner_ref', '=', ref).executeTakeFirst()) return;
        const cat = await t.insertInto('chat_categories').values({ name: String(name).slice(0, 80), scope: 'IC', owner_type: type, owner_ref: ref, position: 100 }).onConflict((oc: any) => oc.doNothing()).returning('id').executeTakeFirst()
          || await t.selectFrom('chat_categories').select('id').where('owner_type', '=', type).where('owner_ref', '=', ref).executeTakeFirst();
        const mk = async (kind: string, nm: string, topic: string, pos: number, wp: string | null) => t.insertInto('chat_channels').values({ public_id: await this.k.nextId('CH', t), kind, scope: 'IC', visibility: 'PRIVATE', category_id: cat.id,
          name: nm, topic, owner_type: type, owner_ref: ref, position: pos, write_perm: wp }).execute();
        await mk('ANNOUNCEMENT', 'közlemények', 'Belső közlemények (vezetőség)', 0, type === 'INSTITUTION' ? 'faction.manage' : 'manager');
        await mk('TEXT', type === 'INSTITUTION' ? 'állomány' : 'munkatársak', 'Belső szöveges csatorna', 1, null);
        if (type === 'INSTITUTION' && ['RENDORSEG', 'MENTOK', 'TUZOLTOSAG'].includes(ref)) await mk('TEXT', 'eligazítás', 'Szolgálati eligazítás és beosztás', 2, null);
        await t.insertInto('voice_rooms').values({ public_id: await this.k.nextId('VR', t), name: `${String(name).slice(0, 60)} – belső hangszoba`, kind: 'FACTION', scope: 'IC', owner_type: type, owner_ref: ref, category_id: cat.id, max_participants: 50 }).execute();
      });
    }
    // CORE 8.0: szolgálati rádiócsatornák (csak szolgálatban; egyes csatornák csak adott egységtípusnak) – a hangforgalom (LiveKit) ellenőrizetlen
    if (!(await this.db.selectFrom('chat_channels').select('id').where('owner_type', '=', 'INSTITUTION').where('owner_ref', '=', 'RENDORSEG').where('required_duty', '=', true).executeTakeFirst())
      && await this.db.selectFrom('institutions').select('id').where('code', '=', 'RENDORSEG').executeTakeFirst()) {
      await this.k.tx(async (t) => {
        await sql`SELECT pg_advisory_xact_lock(hashtext('cx-radio:RENDORSEG'))`.execute(t);
        if (await t.selectFrom('chat_channels').select('id').where('owner_type', '=', 'INSTITUTION').where('owner_ref', '=', 'RENDORSEG').where('required_duty', '=', true).executeTakeFirst()) return;
        const cat = await t.insertInto('chat_categories').values({ name: 'Rendőrség – szolgálati rádió', scope: 'IC', owner_type: 'INSTITUTION', owner_ref: 'RENDORSEG-RADIO', position: 101 }).onConflict((oc: any) => oc.doNothing()).returning('id').executeTakeFirst()
          || await t.selectFrom('chat_categories').select('id').where('owner_type', '=', 'INSTITUTION').where('owner_ref', '=', 'RENDORSEG-RADIO').executeTakeFirst();
        const R: [string, string, string[] | null][] = [['rádió-központi', 'Központi forgalmazás (diszpécser)', null], ['rádió-járőr', 'Járőrszolgálat', null], ['rádió-közlekedés', 'Közlekedésrendészet', ['KOZLEKEDES']],
          ['rádió-bűnügy', 'Bűnügyi és nyomozói forgalmazás', ['BUNUGYI', 'NYOMOZO']], ['rádió-különleges', 'Különleges műveleti egység', ['KULONLEGES']]];
        let pos = 10;
        for (const [nm, topic, kinds] of R) await t.insertInto('chat_channels').values({ public_id: await this.k.nextId('CH', t), kind: 'TEXT', scope: 'IC', visibility: 'PRIVATE', category_id: cat.id,
          name: nm, topic: `Szolgálati rádió – ${topic} (csak szolgálatban)`, owner_type: 'INSTITUTION', owner_ref: 'RENDORSEG', position: pos++, write_perm: 'dispatch.radio', required_duty: true, required_unit_kinds: kinds } as any).execute();
      });
    }
  }

  // ---------- csatornalista (csak amihez hozzáfér) + olvasatlanok ----------
  async list(u: AuthUser) {
    await this.ensureOrgSpaces();
    const cats = await this.db.selectFrom('chat_categories').selectAll().orderBy('position').orderBy('id').execute();
    // CORE 7.2: intézményi / céges / banda-csatornához kivétel nélkül tagság kell (core.access: NOT_MEMBER, adminisztrátori megkerülés nincs),
    // ezért a nem-tag szervezetek csatornái már SQL-ben kiszűrhetők – a jogosultság-kiértékelés eredménye változatlan, de a lista nem nő
    // a szerveren lévő összes szervezet csatornáival (7.1-es terhelési kivizsgálás: TELJESITMENY_8.0 / CORE72_JAVITASI_JELENTES).
    const pre = await this.k.orgMemberships(u);
    const inst = [...pre.inst.keys()], biz = [...pre.biz.keys()], crime = [...(pre.crime?.keys() || [])];
    const chans = (await sql<any>`SELECT c.* FROM chat_channels c LEFT JOIN channel_members m ON m.channel_id = c.id AND m.user_id = ${u.id} AND m.left_at IS NULL
      WHERE (c.owner_type <> 'DIRECT' OR m.user_id IS NOT NULL)
        AND (c.owner_type <> 'INSTITUTION' OR c.owner_ref = ANY(${inst}::text[]))
        AND (c.owner_type <> 'BUSINESS' OR c.owner_ref = ANY(${biz}::text[]))
        AND (c.owner_type <> 'CRIME_GROUP' OR c.owner_ref = ANY(${crime}::text[]))
      ORDER BY c.position, c.created_at`.execute(this.db)).rows;
    const visible: any[] = [];
    // CORE 6.1: a csatornánkénti jogosultság-kiértékelés korlátozott párhuzamossággal (6) – sorrendtartóan, a kapcsolatkészletet kímélve
    for (let i = 0; i < chans.length; i += 6) {
      const part = chans.slice(i, i + 6); const acc = await Promise.all(part.map((c: any) => this.k.access(u, c, { pre })));
      part.forEach((c: any, j: number) => { if (acc[j].read) visible.push({ c, a: acc[j] }); });
    }
    const ids = visible.map((x) => x.c.id);
    // CORE 6.1: csatornánként legfeljebb 100 olvasatlant számolunk (a felület 99 fölött „99+”-t mutat) – a (channel_id, id) indexen
    // visszafelé olvasva, így a régóta nem olvasott, nagy forgalmú csatornák nem lassítják a belépést. Az említések is ebben az ablakban.
    const unread = ids.length ? (await sql<any>`SELECT ch.id AS channel_id, count(x.id)::int AS n, count(x.id) FILTER (WHERE ${u.id}::uuid = ANY(x.mentions))::int AS mentions
      FROM unnest(${ids}::uuid[]) AS ch(id) LEFT JOIN read_states r ON r.channel_id = ch.id AND r.user_id = ${u.id}
      CROSS JOIN LATERAL (SELECT m.id, m.mentions FROM messages m WHERE m.channel_id = ch.id AND m.id > COALESCE(r.last_read_id, 0) AND m.deleted_at IS NULL AND m.author_user_id <> ${u.id}
        ORDER BY m.id DESC LIMIT 100) x
      GROUP BY ch.id`.execute(this.db)).rows : [];
    const un = new Map(unread.map((x: any) => [x.channel_id, x]));
    // privát beszélgetések: a másik fél (OOC: profil; IC: karakter) – a saját nevünk helyett
    const dmIds = visible.filter((x) => x.c.owner_type === 'DIRECT').map((x) => x.c.id);
    const peers = dmIds.length ? (await sql<any>`SELECT m.channel_id, m.user_id, m.character_id FROM channel_members m WHERE m.channel_id = ANY(${dmIds}::uuid[]) AND m.user_id <> ${u.id} AND m.left_at IS NULL`.execute(this.db)).rows : [];
    const prof = await this.k.profiles(peers.map((p: any) => p.user_id)), chs = await this.k.chars(peers.map((p: any) => p.character_id));
    const out = visible.map(({ c, a }) => {
      const ps = peers.filter((p: any) => p.channel_id === c.id).map((p: any) => (c.scope === 'IC' ? chs.get(p.character_id) : prof.get(p.user_id))).filter(Boolean);
      return this.chView(c, { canWrite: a.write, canManage: !!a.manage, unread: un.get(c.id)?.n || 0, mentions: un.get(c.id)?.mentions || 0, peers: c.owner_type === 'DIRECT' ? ps : undefined });
    });
    const usedCats = new Set(out.map((c) => c.categoryId));
    return { categories: cats.filter((c: any) => usedCats.has(c.id)).map((c: any) => ({ id: c.id, name: c.name, scope: c.scope, ownerType: c.owner_type, ownerRef: c.owner_ref })), channels: out };
  }

  // ---------- privát / csoportos beszélgetés ----------
  async openDm(u: AuthUser, d: { userIds?: string[]; characterIds?: string[]; scope: 'OOC' | 'IC'; asCharacter?: string; name?: string }) {
    const ic = d.scope === 'IC';
    let members: { user_id: string; character_id: string | null }[] = [];
    let me: { user_id: string; character_id: string | null };
    if (ic) {
      const c = await this.k.myCharacter(u, d.asCharacter);
      me = { user_id: u.id, character_id: c.id };
      const refs = [...new Set((d.characterIds || []).map((x) => String(x).toUpperCase()))];
      if (!refs.length || refs.length > 9) throw bad('BAD_MEMBERS', '1–9 címzett karakter adható meg.');
      const r = (await sql<any>`SELECT id, user_id FROM characters WHERE public_id = ANY(${refs}::text[]) AND status = 'ACTIVE'`.execute(this.db)).rows;
      if (r.length !== refs.length) throw notFound('CHARACTER_NOT_FOUND', 'Nincs ilyen karakter a névjegyzékben.');
      members = r.map((x: any) => ({ user_id: x.user_id, character_id: x.id }));
      if (members.some((m) => m.character_id === c.id)) throw bad('SELF', 'Saját magaddal nem nyithatsz beszélgetést.');
    } else {
      me = { user_id: u.id, character_id: null };
      const ids = [...new Set(d.userIds || [])];
      if (!ids.length || ids.length > 9) throw bad('BAD_MEMBERS', '1–9 címzett adható meg.');
      if (ids.includes(u.id)) throw bad('SELF', 'Saját magaddal nem nyithatsz beszélgetést.');
      const r = (await sql<any>`SELECT u.id, COALESCE(p.privacy->>'dm', 'EVERYONE') AS dm FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ANY(${ids}::uuid[])`.execute(this.db)).rows;
      if (r.length !== ids.length) throw notFound('USER_NOT_FOUND', 'Nincs ilyen felhasználó.');
      for (const x of r) {
        const blocked = await this.db.selectFrom('user_blocks').select('blocker_id').where((eb: any) => eb.or([eb.and([eb('blocker_id', '=', x.id), eb('blocked_id', '=', u.id)]), eb.and([eb('blocker_id', '=', u.id), eb('blocked_id', '=', x.id)])])).executeTakeFirst();
        if (blocked) throw forbidden('BLOCKED', 'Ezzel a felhasználóval nem tudsz beszélgetést kezdeni.');
        if (x.dm === 'NOBODY') throw forbidden('DM_DISABLED', 'A felhasználó nem fogad privát üzenetet.');
        if (x.dm === 'FRIENDS' && !(await this.areFriends(u.id, x.id))) throw forbidden('DM_FRIENDS_ONLY', 'A felhasználó csak a barátaitól fogad privát üzenetet.');
      }
      members = r.map((x: any) => ({ user_id: x.id, character_id: null }));
    }
    const all = [me, ...members];
    const group = all.length > 2;
    const key = group ? null : `${ic ? 'ic' : 'ooc'}:${all.map((m) => m.character_id || m.user_id).sort().join(':')}`;
    return this.k.tx(async (t) => {
      if (key) {
        await sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`.execute(t);
        const ex = await t.selectFrom('chat_channels').selectAll().where('dm_key', '=', key).executeTakeFirst();
        if (ex) { await t.updateTable('channel_members').set({ left_at: null }).where('channel_id', '=', ex.id).where('user_id', '=', u.id).execute(); return this.chView(ex, { existing: true }); }
      }
      const ch = await t.insertInto('chat_channels').values({ public_id: await this.k.nextId('CH', t), kind: group ? 'GROUP_DM' : 'DM', scope: d.scope, visibility: 'PRIVATE', owner_type: 'DIRECT',
        name: group ? (this.k.validText(d.name || 'Csoportos beszélgetés', 60, 'A név')) : 'Privát üzenet', dm_key: key, created_by: u.id }).returningAll().executeTakeFirstOrThrow();
      for (const m of all) await t.insertInto('channel_members').values({ channel_id: ch.id, user_id: m.user_id, character_id: m.character_id, role: m.user_id === u.id && group ? 'OWNER' : 'MEMBER' }).execute();
      for (const m of members) this.k.invalidate(m.user_id);
      return this.chView(ch, { existing: false });
    }).then(async (v: any) => { for (const m of members) { await this.k.pub('acl', { userId: m.user_id }); await this.k.pub(`u:${m.user_id}`, { type: 'channel.new', channelId: v.id }); } return v; });
  }
  async areFriends(a: string, b: string) {
    return !!(await sql<any>`SELECT 1 FROM friendships WHERE status = 'ACCEPTED' AND LEAST(requester_id, addressee_id) = LEAST(${a}::uuid, ${b}::uuid) AND GREATEST(requester_id, addressee_id) = GREATEST(${a}::uuid, ${b}::uuid)`.execute(this.db)).rows.length;
  }
  async leave(u: AuthUser, id: string) {
    const ch = await this.k.channel(id);
    if (ch.owner_type !== 'DIRECT' || ch.kind !== 'GROUP_DM') throw bad('NOT_GROUP', 'Csak csoportos beszélgetésből lehet kilépni.');
    await this.db.updateTable('channel_members').set({ left_at: new Date() }).where('channel_id', '=', ch.id).where('user_id', '=', u.id).execute();
    this.k.invalidate(u.id); await this.k.pub('acl', { userId: u.id });
    return { ok: true };
  }

  // ---------- üzenetek ----------
  async history(u: AuthUser, id: string, q: { before?: string; after?: string; limit?: number; around?: string }) {
    const ch = await this.k.channel(id);
    await this.k.requireAccess(u, ch, 'read');
    const lim = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
    let rows: any[];
    if (q.after) rows = (await sql<any>`SELECT * FROM messages WHERE channel_id = ${ch.id} AND id > ${q.after}::bigint ORDER BY id ASC LIMIT ${lim}`.execute(this.db)).rows;
    else rows = (await sql<any>`SELECT * FROM messages WHERE channel_id = ${ch.id} ${q.before ? sql`AND id < ${q.before}::bigint` : sql``} ORDER BY id DESC LIMIT ${lim}`.execute(this.db)).rows.reverse();
    const read = await this.db.selectFrom('read_states').select('last_read_id').where('channel_id', '=', ch.id).where('user_id', '=', u.id).executeTakeFirst();
    return { channel: this.chView(ch), lastReadId: read ? String(read.last_read_id) : '0', items: await this.views(ch, rows, u), hasMore: rows.length === lim };
  }
  private async spamCheck(u: AuthUser, ch: any, content: string) {
    const per10 = await this.k.int('chat_msgs_per_window');
    const n = await this.k.redis.client.incr(`cx:rl:${u.id}`); if (n === 1) await this.k.redis.client.expire(`cx:rl:${u.id}`, 10);
    if (n > per10) throw bad('RATE_LIMIT', 'Túl gyorsan küldesz üzeneteket – lassíts egy kicsit.');
    if (ch.slow_mode_sec > 0) {
      const ok = await this.k.redis.client.set(`cx:slow:${ch.id}:${u.id}`, '1', 'EX', ch.slow_mode_sec, 'NX');
      if (!ok) throw bad('SLOW_MODE', `Lassított mód: ${ch.slow_mode_sec} másodpercenként egy üzenet.`);
    }
    if (content.length >= 4) {
      const h = require('crypto').createHash('sha1').update(content.trim().toLowerCase()).digest('hex').slice(0, 16);
      const dk = `cx:dup:${u.id}:${h}`; const d = await this.k.redis.client.incr(dk); if (d === 1) await this.k.redis.client.expire(dk, 30);
      if (d > 3) throw bad('SPAM', 'Ugyanazt az üzenetet túl sokszor küldted el.');
    }
    if ((content.match(/https?:\/\//gi) || []).length > (await this.k.int('chat_max_links'))) throw bad('SPAM', 'Túl sok hivatkozás egy üzenetben.');
  }
  /** Küldés – idempotens: ugyanazzal a clientMsgId-vel ismételt küldés a már létező üzenetet adja vissza (újracsatlakozás, hálózati hiba). */
  async send(u: AuthUser, id: string, d: { clientMsgId: string; content?: string; replyTo?: string; attachments?: string[] }) {
    const ch = await this.k.channel(id);
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(d.clientMsgId || '')) throw bad('BAD_CLIENT_ID', 'Érvénytelen kliens-üzenetazonosító.');
    const findPrev = () => this.db.selectFrom('messages').selectAll().where('author_user_id', '=', u.id).where('client_msg_id', '=', d.clientMsgId).executeTakeFirst();
    const replay = async (prev: any) => { if (prev.channel_id !== ch.id) throw conflict('CLIENT_ID_REUSED', 'A kliens-üzenetazonosító már másik csatornában szerepel.'); return { replayed: true, message: (await this.views(ch, [prev], u))[0] }; };
    let prev = await findPrev();
    if (prev) return replay(prev);
    // párhuzamos újraküldés (pl. újracsatlakozáskor): az első kérés „foglalja” az azonosítót, a többi megvárja az eredményét – így nem számít spamnek és nem duplikál
    const claimKey = `cx:cmid:${u.id}:${d.clientMsgId}`;
    if (!(await this.k.redis.client.set(claimKey, '1', 'EX', 30, 'NX'))) {
      for (let i = 0; i < 40 && !prev; i++) { await new Promise((r) => setTimeout(r, 50)); prev = await findPrev(); }
      if (prev) return replay(prev);
    }
    const a = await this.k.requireAccess(u, ch, 'write');
    const content = this.k.validText(d.content || '', await this.k.int('chat_max_length')).trim();
    const att = await this.files.attachable(u, d.attachments || []);
    if (!content && !att.length) throw bad('EMPTY', 'Üres üzenet nem küldhető.');
    await this.spamCheck(u, ch, content);
    let replyTo: string | null = null;
    if (d.replyTo) { const r = await this.db.selectFrom('messages').select(['id', 'channel_id']).where('id', '=', d.replyTo).executeTakeFirst(); if (!r || r.channel_id !== ch.id) throw bad('BAD_REPLY', 'A megválaszolt üzenet nem ebben a csatornában van.'); replyTo = String(r.id); }
    const mentions = await this.mentions(ch, content);
    let row: any;
    try {
      row = await this.db.insertInto('messages').values({ channel_id: ch.id, author_user_id: u.id, author_character_id: ch.scope === 'IC' ? a.characterId : null, client_msg_id: d.clientMsgId, reply_to: replyTo,
        content, attachments: JSON.stringify(att), mentions }).returningAll().executeTakeFirstOrThrow();
    } catch (e: any) {
      if (e?.code === '23505') { const ex = await this.db.selectFrom('messages').selectAll().where('author_user_id', '=', u.id).where('client_msg_id', '=', d.clientMsgId).executeTakeFirstOrThrow(); return { replayed: true, message: (await this.views(ch, [ex], u))[0] }; }
      throw e;
    }
    await this.markRead(u, ch.public_id, String(row.id), ch);
    const [view] = await this.views(ch, [row]);
    await this.k.pub(`ch:${ch.id}`, { type: 'message.new', channelId: ch.public_id, message: { ...view, clientMsgId: undefined, mine: undefined }, authorUserId: ch.scope === 'IC' ? undefined : u.id });
    await this.k.redis.client.incr(`cx:stat:msg:${new Date().toISOString().slice(0, 10)}`);
    for (const uid of mentions) if (uid !== u.id) await this.k.notify(uid, { kind: 'MENTION', title: ch.scope === 'IC' ? `Megemlítettek: #${ch.name}` : `${view.author.name} megemlített: #${ch.name}`, body: content.slice(0, 140), link: `#connect?c=${ch.public_id}`, data: { channelId: ch.public_id, messageId: String(row.id) } });
    if (ch.owner_type === 'DIRECT') {
      const others = await this.db.selectFrom('channel_members').select('user_id').where('channel_id', '=', ch.id).where('user_id', '<>', u.id).where('left_at', 'is', null).execute();
      for (const o of others) await this.k.pub(`u:${o.user_id}`, { type: 'dm', channelId: ch.public_id, preview: content.slice(0, 80), from: view.author.name });
      for (const o of others) for (const h of this.k.pushOnly) { try { h(o.user_id, { kind: 'DM', title: `Új privát üzenet – ${view.author.name}`, body: 'Nyisd meg a NEMESIS Connectet az olvasáshoz.', link: '#connect' }); } catch { /* */ } }
    }
    return { replayed: false, message: { ...view, clientMsgId: d.clientMsgId, mine: true } };
  }
  /** Említések: OOC – @felhasználónév; IC – @NB-12345 (karakterazonosító). Csak olyanok, akik a csatornát olvashatják. */
  private async mentions(ch: any, content: string): Promise<string[]> {
    const tags = [...new Set((content.match(/@([A-Za-z0-9_.-]{3,32})/g) || []).map((x) => x.slice(1)))].slice(0, 20);
    if (!tags.length) return [];
    const r = ch.scope === 'IC'
      ? (await sql<any>`SELECT user_id AS id, role FROM characters c JOIN users u ON u.id = c.user_id WHERE c.public_id = ANY(${tags.map((x) => x.toUpperCase())}::text[])`.execute(this.db)).rows
      : (await sql<any>`SELECT id, role FROM users WHERE username_lower = ANY(${tags.map((x) => x.toLowerCase())}::text[])`.execute(this.db)).rows;
    const out: string[] = [];
    for (const x of r) if ((await this.k.access({ id: x.id, role: x.role, sid: '' } as any, ch)).read) out.push(x.id);
    return out;
  }
  async edit(u: AuthUser, mid: string, d: { content: string }) {
    const m = await this.db.selectFrom('messages').selectAll().where('id', '=', mid).executeTakeFirst();
    if (!m || m.deleted_at) throw notFound('MESSAGE_NOT_FOUND', 'Nincs ilyen üzenet.');
    if (m.author_user_id !== u.id) throw forbidden('NOT_AUTHOR', 'Csak a saját üzenetedet szerkesztheted.');
    const ch = await this.k.channel(m.channel_id);
    await this.k.requireAccess(u, ch, 'write');
    const content = this.k.validText(d.content, await this.k.int('chat_max_length')).trim();
    if (!content) throw bad('EMPTY', 'Üres üzenet nem menthető.');
    const r = await this.db.updateTable('messages').set({ content, edited_at: new Date(), mentions: await this.mentions(ch, content) }).where('id', '=', mid).returningAll().executeTakeFirst();
    const [view] = await this.views(ch, [r]);
    await this.k.pub(`ch:${ch.id}`, { type: 'message.edit', channelId: ch.public_id, message: { ...view, clientMsgId: undefined, mine: undefined } });
    return { ok: true, message: view };
  }
  /** Törlés: szerző, csatornakezelő, vagy moderátor (nyilvános csatornában; naplózva). A tartalom ténylegesen törlődik. */
  async remove(u: AuthUser, mid: string, reason?: string) {
    const m = await this.db.selectFrom('messages').selectAll().where('id', '=', mid).executeTakeFirst();
    if (!m || m.deleted_at) throw notFound('MESSAGE_NOT_FOUND', 'Nincs ilyen üzenet.');
    const ch = await this.k.channel(m.channel_id);
    const own = m.author_user_id === u.id;
    if (!own) {
      const a = await this.k.access(u, ch);
      const modOk = ch.owner_type !== 'DIRECT' && this.k.can(u, 'connect.moderate');
      if (!(a.read && a.manage) && !modOk) throw forbidden('NO_PERMISSION', 'Ezt az üzenetet nem törölheted.');
      if (!reason || reason.trim().length < 3) throw bad('REASON_REQUIRED', 'Más üzenetének törléséhez indoklás kell.');
    }
    await this.db.updateTable('messages').set({ content: '', attachments: '[]', deleted_at: new Date(), deleted_by: u.id, pinned_at: null }).where('id', '=', mid).execute();
    if (!own) {
      await this.db.insertInto('moderation_actions').values({ public_id: await this.k.nextId('MOD'), target_user_id: m.author_user_id, kind: 'MESSAGE_DELETE', channel_id: ch.id, reason: reason!.slice(0, 300), actor_id: u.id }).execute();
      await this.k.modLog(u.id, 'message.delete', 'message', String(m.id), { channel: ch.public_id, reason });
    }
    await this.k.pub(`ch:${ch.id}`, { type: 'message.delete', channelId: ch.public_id, messageId: String(m.id) });
    return { ok: true };
  }
  async react(u: AuthUser, mid: string, emoji: string, on: boolean) {
    const m = await this.db.selectFrom('messages').select(['id', 'channel_id', 'deleted_at']).where('id', '=', mid).executeTakeFirst();
    if (!m || m.deleted_at) throw notFound('MESSAGE_NOT_FOUND', 'Nincs ilyen üzenet.');
    const ch = await this.k.channel(m.channel_id);
    await this.k.requireAccess(u, ch, 'write');
    const e = String(emoji || '').trim();
    if (!e || [...e].length > 4 || /[<>&"'\\]/.test(e)) throw bad('BAD_EMOJI', 'Érvénytelen reakció.');
    if (on) await this.db.insertInto('message_reactions').values({ message_id: m.id, user_id: u.id, emoji: e }).onConflict((oc: any) => oc.doNothing()).execute();
    else await this.db.deleteFrom('message_reactions').where('message_id', '=', m.id).where('user_id', '=', u.id).where('emoji', '=', e).execute();
    const n = (await sql<any>`SELECT count(*)::int n FROM message_reactions WHERE message_id = ${m.id} AND emoji = ${e}`.execute(this.db)).rows[0].n;
    await this.k.pub(`ch:${ch.id}`, { type: 'reaction', channelId: ch.public_id, messageId: String(m.id), emoji: e, count: n });
    return { ok: true, count: n };
  }
  async pin(u: AuthUser, mid: string, on: boolean) {
    const m = await this.db.selectFrom('messages').select(['id', 'channel_id', 'deleted_at']).where('id', '=', mid).executeTakeFirst();
    if (!m || m.deleted_at) throw notFound('MESSAGE_NOT_FOUND', 'Nincs ilyen üzenet.');
    const ch = await this.k.channel(m.channel_id);
    const a = await this.k.access(u, ch);
    if (!a.read || !(a.manage || ch.owner_type === 'DIRECT')) throw forbidden('NO_PERMISSION', 'Üzenetet csak a csatorna kezelője rögzíthet.');
    if (on && (await sql<any>`SELECT count(*)::int n FROM messages WHERE channel_id = ${ch.id} AND pinned_at IS NOT NULL`.execute(this.db)).rows[0].n >= 50) throw conflict('PIN_LIMIT', 'Legfeljebb 50 rögzített üzenet lehet.');
    await this.db.updateTable('messages').set({ pinned_at: on ? new Date() : null, pinned_by: on ? u.id : null }).where('id', '=', m.id).execute();
    await this.k.pub(`ch:${ch.id}`, { type: 'message.pin', channelId: ch.public_id, messageId: String(m.id), pinned: on });
    return { ok: true };
  }
  async pins(u: AuthUser, id: string) {
    const ch = await this.k.channel(id); await this.k.requireAccess(u, ch, 'read');
    const rows = (await sql<any>`SELECT * FROM messages WHERE channel_id = ${ch.id} AND pinned_at IS NOT NULL AND deleted_at IS NULL ORDER BY pinned_at DESC`.execute(this.db)).rows;
    return { items: await this.views(ch, rows, u) };
  }
  async markRead(u: AuthUser, id: string, lastId: string, chx?: any) {
    const ch = chx || await this.k.channel(id);
    if (!chx) await this.k.requireAccess(u, ch, 'read');
    await sql`INSERT INTO read_states(channel_id, user_id, last_read_id) VALUES (${ch.id}, ${u.id}, ${lastId}::bigint)
      ON CONFLICT (channel_id, user_id) DO UPDATE SET last_read_id = GREATEST(read_states.last_read_id, EXCLUDED.last_read_id), updated_at = now()`.execute(this.db);
    return { ok: true };
  }
  /** Keresés – kizárólag olyan csatornákban, amelyekhez a kereső hozzáfér. */
  async search(u: AuthUser, q: string, channel?: string) {
    const term = this.k.validText(q, 100, 'A keresőkifejezés').trim();
    if (term.length < 2) throw bad('QUERY_TOO_SHORT', 'Legalább 2 karakter kell.');
    const chans = channel ? [await this.k.channel(channel)] : (await sql<any>`SELECT c.* FROM chat_channels c LEFT JOIN channel_members m ON m.channel_id = c.id AND m.user_id = ${u.id} AND m.left_at IS NULL WHERE c.owner_type <> 'DIRECT' OR m.user_id IS NOT NULL`.execute(this.db)).rows;
    const ok: any[] = [];
    for (const c of chans) if ((await this.k.access(u, c)).read) ok.push(c);
    if (!ok.length) return { items: [] };
    const tsq = term.split(/\s+/).filter(Boolean).slice(0, 6).map((w) => w.replace(/[^\p{L}\p{N}_-]/gu, '')).filter(Boolean).map((w) => `${w}:*`).join(' & ');
    if (!tsq) return { items: [] };
    const rows = (await sql<any>`SELECT * FROM messages WHERE channel_id = ANY(${ok.map((c) => c.id)}::uuid[]) AND deleted_at IS NULL AND search @@ to_tsquery('simple', ${tsq}) ORDER BY id DESC LIMIT 50`.execute(this.db)).rows;
    const out: any[] = [];
    for (const c of ok) { const rs = rows.filter((r: any) => r.channel_id === c.id); if (rs.length) out.push(...(await this.views(c, rs, u)).map((v: any) => ({ ...v, channelName: c.name }))); }
    return { items: out.sort((a, b) => Number(b.id) - Number(a.id)) };
  }
  async typing(u: AuthUser, id: string) {
    const ch = await this.k.channel(id);
    const a = await this.k.access(u, ch);
    if (!a.read || !a.write) return;
    const who = ch.scope === 'IC' ? (await this.k.chars([a.characterId!])).get(a.characterId!) : (await this.k.profiles([u.id])).get(u.id);
    await this.k.pub(`ch:${ch.id}`, { type: 'typing', channelId: ch.public_id, who: { id: who?.id, name: who?.name }, exceptUser: u.id });
  }
  /** Adatmegőrzés: a beállított napnál régebbi üzenetek tartalma törlődik (0 = nincs automatikus törlés). */
  async retention() {
    const pub = await this.k.int('chat_retention_days'), dm = await this.k.int('dm_retention_days');
    let n = 0;
    if (pub > 0) n += Number((await sql`UPDATE messages m SET content = '', attachments = '[]', deleted_at = now() FROM chat_channels c WHERE c.id = m.channel_id AND c.owner_type <> 'DIRECT' AND c.retention_days IS NULL AND m.deleted_at IS NULL AND m.pinned_at IS NULL AND m.created_at < now() - make_interval(days => ${pub})`.execute(this.db)).numAffectedRows || 0);
    if (dm > 0) n += Number((await sql`UPDATE messages m SET content = '', attachments = '[]', deleted_at = now() FROM chat_channels c WHERE c.id = m.channel_id AND c.owner_type = 'DIRECT' AND m.deleted_at IS NULL AND m.created_at < now() - make_interval(days => ${dm})`.execute(this.db)).numAffectedRows || 0);
    n += Number((await sql`UPDATE messages m SET content = '', attachments = '[]', deleted_at = now() FROM chat_channels c WHERE c.id = m.channel_id AND c.retention_days IS NOT NULL AND m.deleted_at IS NULL AND m.created_at < now() - make_interval(days => c.retention_days)`.execute(this.db)).numAffectedRows || 0);
    return { purged: n };
  }
  /** IC névjegyzék: csak karakteradat (név, azonosító) – keresés min. 3 karakterrel, legfeljebb 20 találat. */
  async directory(q: string) {
    const t = String(q || '').trim();
    if (t.length < 3) throw bad('QUERY_TOO_SHORT', 'Legalább 3 karakter kell.');
    const r = await sql<any>`SELECT public_id, last_name || ' ' || first_name AS name FROM characters WHERE status = 'ACTIVE' AND (public_id ILIKE ${t + '%'} OR (last_name || ' ' || first_name) ILIKE ${'%' + t + '%'}) ORDER BY last_name LIMIT 20`.execute(this.db);
    return { items: r.rows.map((x: any) => ({ id: x.public_id, name: x.name })) };
  }
}
