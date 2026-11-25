import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DbService } from '../db/db.service';
import { EconomyService } from '../economy/economy.service';
import { AuditService } from '../common/audit.service';
import { bad, forbidden, notFound } from '../common/errors';
import { digits, letters } from '../common/util';
import { config } from '../config/config';
import { AuthUser } from '../common/auth.decorators';
import { can } from '../common/roles';

@Injectable()
export class CharactersService {
  constructor(private dbs: DbService, private eco: EconomyService, private audit: AuditService) {}
  private get db() { return this.dbs.db; }

  private shape(c: any) {
    return { id: c.public_id, uuid: c.id, personalId: c.personal_id, firstName: c.first_name, lastName: c.last_name, fullName: `${c.last_name} ${c.first_name}`,
      birthDate: c.birth_date, gender: c.gender, nationality: c.nationality, address: c.address, phone: c.phone, photoUrl: c.photo_url, backstory: c.backstory,
      job: c.job, education: c.education, health: c.health, status: c.status, playtimeMinutes: c.playtime_minutes, createdAt: c.created_at };
  }

  async list(u: AuthUser) {
    const rows = await this.db.selectFrom('characters').selectAll().where('user_id', '=', u.id).where('status', '!=', 'ARCHIVED').orderBy('created_at').execute();
    return { items: rows.map((c) => this.shape(c)), limit: config.maxCharactersPerUser };
  }

  async get(u: AuthUser, id: string) {
    const c = await this.db.selectFrom('characters').selectAll().where((eb) => eb.or([eb('public_id', '=', id.toUpperCase()), eb(sql`id::text`, '=', id)])).executeTakeFirst();
    if (!c) throw notFound('CHARACTER_NOT_FOUND', 'Nincs ilyen karakter.');
    if (c.user_id !== u.id && !can(u.role, 'characters.read_all')) throw forbidden('NOT_OWNER', 'Ez nem a te karaktered.');
    const licenses = await this.db.selectFrom('character_licenses').select(['type', 'issued_at', 'expires_at', 'status']).where('character_id', '=', c.id).execute();
    const records = await this.db.selectFrom('criminal_records').select(['offense', 'sentence', 'fine_nft', 'created_at']).where('character_id', '=', c.id).orderBy('created_at', 'desc').execute();
    return { ...this.shape(c), licenses, criminalRecord: records };
  }

  /** Címzett-ellenőrzés utaláshoz: csak a nyilvános IC név és azonosító. */
  async lookup(publicId: string) {
    const c = await this.db.selectFrom('characters').select(['public_id', 'first_name', 'last_name', 'status']).where('public_id', '=', publicId.toUpperCase()).executeTakeFirst();
    if (!c || c.status === 'ARCHIVED' || c.status === 'DECEASED') throw notFound('CHARACTER_NOT_FOUND', 'Nincs ilyen aktív állampolgár.');
    return { id: c.public_id, fullName: `${c.last_name} ${c.first_name}` };
  }

  async create(u: AuthUser, d: any, ip: string) {
    const age = (Date.now() - new Date(d.birthDate).getTime()) / (365.25 * 86400000);
    if (!(age >= 18 && age <= 90)) throw bad('BAD_AGE', 'A karakter 18 és 90 év közötti lehet.');
    return this.dbs.tx(async (t) => {
      // a felhasználó sorát zároljuk, hogy párhuzamos kérésekkel se lehessen túllépni a karakterkorlátot
      await sql`SELECT id FROM users WHERE id = ${u.id} FOR UPDATE`.execute(t);
      const n = await t.selectFrom('characters').select((eb) => eb.fn.countAll<string>().as('n')).where('user_id', '=', u.id).where('status', 'in', ['ACTIVE', 'LOCKED']).executeTakeFirstOrThrow();
      if (+n.n >= config.maxCharactersPerUser) throw bad('CHARACTER_LIMIT', `Legfeljebb ${config.maxCharactersPerUser} aktív karaktered lehet.`);
      const seq = (await sql<{ n: string }>`SELECT nextval('character_public_seq')::text AS n`.execute(t)).rows[0].n;
      let personal = '', phone = '';
      for (let i = 0; i < 20; i++) {
        personal = digits(6) + letters(2); phone = `+36 ${['20', '30', '70'][i % 3]} ${digits(3)} ${digits(4)}`;
        const clash = await t.selectFrom('characters').select('id').where((eb) => eb.or([eb('personal_id', '=', personal), eb('phone', '=', phone)])).executeTakeFirst();
        if (!clash) break;
      }
      const c = await t.insertInto('characters').values({
        public_id: `NB-${seq}`, personal_id: personal, user_id: u.id, first_name: d.firstName, last_name: d.lastName, birth_date: d.birthDate,
        gender: d.gender, nationality: d.nationality || 'magyar', address: d.address, phone, backstory: d.backstory || '', education: d.education || 'Érettségi',
      }).returningAll().executeTakeFirstOrThrow();
      await t.insertInto('character_licenses').values({ character_id: c.id, type: 'SZEMELYI', expires_at: new Date(Date.now() + 10 * 365 * 86400000) }).execute();
      await this.eco.createCharacterAccounts(t, c.id, `${d.lastName} ${d.firstName}`);
      const grant = await this.eco.starterGrant(t, c.id, u.id);
      await this.audit.log('character.create', { actor: u.id, targetType: 'character', targetId: c.public_id, ip }, t);
      return { ...this.shape(c), starterGrant: grant ? true : false };
    });
  }

  async update(u: AuthUser, id: string, d: { address?: string; photoUrl?: string; backstory?: string }) {
    const c = await this.db.selectFrom('characters').select(['id', 'user_id', 'status']).where('public_id', '=', id.toUpperCase()).executeTakeFirst();
    if (!c || c.user_id !== u.id) throw notFound('CHARACTER_NOT_FOUND', 'Nincs ilyen karakter.');
    if (c.status !== 'ACTIVE') throw forbidden('CHARACTER_INACTIVE', 'A karakter nem aktív.');
    const set: any = {};
    if (d.address !== undefined) set.address = d.address;
    if (d.photoUrl !== undefined) set.photo_url = d.photoUrl;
    if (d.backstory !== undefined) set.backstory = d.backstory;
    if (!Object.keys(set).length) throw bad('NOTHING_TO_UPDATE', 'Nincs módosítandó adat.');
    const r = await this.db.updateTable('characters').set(set).where('id', '=', c.id).returningAll().executeTakeFirstOrThrow();
    return this.shape(r);
  }

  async adminUpdate(u: AuthUser, id: string, d: any) {
    const set: any = {};
    if (d.firstName) set.first_name = d.firstName; if (d.lastName) set.last_name = d.lastName; if (d.status) set.status = d.status; if (d.job) set.job = d.job;
    const r = await this.db.updateTable('characters').set(set).where('public_id', '=', id.toUpperCase()).returningAll().executeTakeFirst();
    if (!r) throw notFound('CHARACTER_NOT_FOUND', 'Nincs ilyen karakter.');
    await this.audit.log('character.admin_update', { actor: u.id, targetType: 'character', targetId: r.public_id, data: d });
    return this.shape(r);
  }
}
