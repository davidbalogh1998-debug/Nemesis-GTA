import { Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { mkdirSync, writeFileSync, createReadStream, existsSync, statSync } from 'fs';
import { join, resolve } from 'path';
import { sql } from 'kysely';
import { ConnectCore } from './core';
import { AuthUser } from '../common/auth.decorators';
import { bad, forbidden, notFound } from '../common/errors';

/** Feltöltések helye – a webes gyökéren KÍVÜL; a fájlok véletlen kulccsal, kiterjesztés nélkül tárolódnak. */
export const UPLOAD_DIR = resolve(process.env.UPLOAD_DIR || join(process.cwd(), 'data', 'uploads'));

/**
 * Tartalom alapú típusfelismerés (magic bytes). A kliens által küldött MIME-típus és a fájlnév kiterjesztése NEM számít.
 * Engedélyezett: PNG, JPEG, GIF, WebP, MP4, WebM, PDF, egyszerű szöveg. Minden más (futtatható, HTML, SVG, szkript, archívum) tiltott.
 */
export function sniff(b: Buffer): { mime: string; kind: 'IMAGE' | 'VIDEO' | 'FILE'; ext: string } | null {
  const h = (n: number) => b.subarray(0, n);
  if (b.length >= 8 && h(8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: 'image/png', kind: 'IMAGE', ext: 'png' };
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', kind: 'IMAGE', ext: 'jpg' };
  if (b.length >= 6 && (h(6).toString('latin1') === 'GIF87a' || h(6).toString('latin1') === 'GIF89a')) return { mime: 'image/gif', kind: 'IMAGE', ext: 'gif' };
  if (b.length >= 12 && h(4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', kind: 'IMAGE', ext: 'webp' };
  if (b.length >= 12 && b.subarray(4, 8).toString('latin1') === 'ftyp') return { mime: 'video/mp4', kind: 'VIDEO', ext: 'mp4' };
  if (b.length >= 4 && h(4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return { mime: 'video/webm', kind: 'VIDEO', ext: 'webm' };
  if (b.length >= 5 && h(5).toString('latin1') === '%PDF-') return { mime: 'application/pdf', kind: 'FILE', ext: 'pdf' };
  // szöveg: érvényes UTF-8, NUL nélkül, és nem HTML / SVG / szkript (böngészőben futtatható tartalom tiltva)
  const head = b.subarray(0, 4096).toString('utf8');
  if (!/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(b.toString('latin1')) && Buffer.from(b.toString('utf8'), 'utf8').equals(b) && !/<\s*(html|script|svg|iframe|object|embed|\?xml|!doctype)/i.test(head)) return { mime: 'text/plain; charset=utf-8', kind: 'FILE', ext: 'txt' };
  return null;
}

@Injectable()
export class FilesService {
  constructor(private k: ConnectCore) { mkdirSync(UPLOAD_DIR, { recursive: true }); }
  private get db() { return this.k.db; }

  async upload(u: AuthUser, f: { originalname: string; buffer: Buffer; size: number } | undefined, purpose: string) {
    if (!f || !f.buffer?.length) throw bad('NO_FILE', 'Nincs feltöltött fájl.');
    if (!['CHAT', 'AVATAR', 'COVER', 'TICKET', 'POST'].includes(purpose)) throw bad('BAD_PURPOSE', 'Ismeretlen feltöltési cél.');
    const s = await this.k.sanctions(u.id);
    if (s.banned) throw forbidden('CHAT_BANNED', 'A közösségi funkcióktól el vagy tiltva.');
    if (!(await this.k.redis.hit(`up:${u.id}`, await this.k.int('upload_per_hour'), 3600))) throw bad('RATE_LIMIT', 'Túl sok feltöltés – próbáld később.');
    const t = sniff(f.buffer);
    if (!t) throw bad('FILE_TYPE_FORBIDDEN', 'Ez a fájltípus nem tölthető fel (engedélyezett: kép, videó, PDF, szöveg).');
    if (['AVATAR', 'COVER'].includes(purpose) && t.kind !== 'IMAGE') throw bad('FILE_TYPE_FORBIDDEN', 'Profilképnek csak kép tölthető fel.');
    const maxMb = t.kind === 'VIDEO' ? await this.k.int('upload_max_video_mb') : await this.k.int('upload_max_mb');
    if (f.buffer.length > maxMb * 1024 * 1024) throw bad('FILE_TOO_LARGE', `A fájl legfeljebb ${maxMb} MB lehet.`);
    const used = BigInt((await sql<any>`SELECT COALESCE(SUM(size),0)::text AS s FROM files WHERE owner_user_id = ${u.id} AND deleted_at IS NULL`.execute(this.db)).rows[0].s);
    if (used + BigInt(f.buffer.length) > BigInt(await this.k.int('upload_quota_mb')) * 1048576n) throw bad('QUOTA_EXCEEDED', 'Elérted a tárhelykeretedet.');
    const key = randomUUID();
    const dir = join(UPLOAD_DIR, key.slice(0, 2));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, key), f.buffer, { mode: 0o600 });
    const name = String(f.originalname || 'fajl').replace(/[\\/\u0000-\u001f<>:"|?*]/g, '_').slice(0, 120) || 'fajl';
    const r = await this.db.insertInto('files').values({ owner_user_id: u.id, purpose, original_name: name, mime: t.mime, kind: t.kind, size: f.buffer.length,
      sha256: createHash('sha256').update(f.buffer).digest('hex'), storage_key: key }).returning(['id']).executeTakeFirstOrThrow();
    await this.k.redis.client.incrby('cx:bw:up', f.buffer.length);
    return { id: r.id, name, mime: t.mime, kind: t.kind, size: f.buffer.length, url: `/api/connect/files/${r.id}` };
  }

  /** Csatolmány-hivatkozások ellenőrzése: csak a saját, nem törölt fájl csatolható. */
  async attachable(u: AuthUser, ids: string[]) {
    if (!ids?.length) return [];
    if (ids.length > 10) throw bad('TOO_MANY_FILES', 'Egy üzenethez legfeljebb 10 fájl csatolható.');
    const r = await this.db.selectFrom('files').select(['id', 'original_name', 'mime', 'kind', 'size']).where('id', 'in', ids).where('owner_user_id', '=', u.id).where('deleted_at', 'is', null).execute();
    if (r.length !== new Set(ids).size) throw forbidden('FILE_FORBIDDEN', 'Csak saját feltöltött fájl csatolható.');
    return r.map((f: any) => ({ id: f.id, name: f.original_name, mime: f.mime, kind: f.kind, size: Number(f.size), url: `/api/connect/files/${f.id}` }));
  }

  /** Letöltés: csak ha a fájl a kérő sajátja, profilkép, vagy olyan üzenet / ticket / bejegyzés csatolmánya, amelyhez hozzáfér. */
  async open(u: AuthUser, id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound('FILE_NOT_FOUND', 'Nincs ilyen fájl.');
    const f = await this.db.selectFrom('files').selectAll().where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!f) throw notFound('FILE_NOT_FOUND', 'Nincs ilyen fájl.');
    let ok = f.owner_user_id === u.id || ['AVATAR', 'COVER', 'POST'].includes(f.purpose);
    if (!ok) {
      const msgs = (await sql<any>`SELECT DISTINCT channel_id FROM messages WHERE deleted_at IS NULL AND attachments @> ${JSON.stringify([{ id }])}::jsonb LIMIT 20`.execute(this.db)).rows;
      for (const m of msgs) { const ch = await this.k.channel(m.channel_id); if ((await this.k.access(u, ch)).read) { ok = true; break; } }
    }
    if (!ok) {
      const t = (await sql<any>`SELECT t.user_id, t.sensitive, t.assignee_id, t.category FROM ticket_messages tm JOIN tickets t ON t.id = tm.ticket_id WHERE tm.attachments @> ${JSON.stringify([{ id }])}::jsonb AND (tm.internal = false OR ${this.k.can(u, 'support.handle')}) LIMIT 1`.execute(this.db)).rows[0];
      if (t && (t.user_id === u.id || (this.k.can(u, 'support.handle') && (!t.sensitive || this.k.can(u, 'support.sensitive') || t.assignee_id === u.id)))) ok = true;
    }
    if (!ok) throw notFound('FILE_NOT_FOUND', 'Nincs ilyen fájl.'); // nem áruljuk el, hogy létezik
    const path = join(UPLOAD_DIR, f.storage_key.slice(0, 2), f.storage_key);
    if (!existsSync(path)) throw notFound('FILE_NOT_FOUND', 'A fájl nem érhető el.');
    await this.k.redis.client.incrby('cx:bw:down', statSync(path).size);
    return { stream: createReadStream(path), mime: f.mime, kind: f.kind, name: f.original_name, size: Number(f.size) };
  }
}
