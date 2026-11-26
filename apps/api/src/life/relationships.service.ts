import { Injectable } from '@nestjs/common';
import { LifeCore } from './life.core';
import { HousingService } from './housing.service';
import { AuthUser } from '../common/auth.decorators';
import { bad, conflict, forbidden, notFound } from '../common/errors';

const KIND_HU: Record<string, string> = { IC_BARAT: 'IC barát', CSALAD: 'Családtag', PARKAPCSOLAT: 'Párkapcsolat', HAZASTARS: 'Házastárs', LAKOTARS: 'Lakótárs', VESZHELYZETI: 'Vészhelyzeti kapcsolattartó' };

/**
 * RELATIONSHIP ENGINE – kizárólag IC, karakterek között.
 * Minden kapcsolat létrejöttéhez a másik fél kifejezett elfogadása kell (kétoldalú hozzájárulás).
 * A válaszok csak karakteradatot (név, NB-azonosító) tartalmaznak – soha nem felhasználónevet, e-mailt vagy OOC barátságot.
 * Az OOC (Connect) barátság és az IC kapcsolat két külön rendszer; egyik sem jön létre a másikból.
 */
@Injectable()
export class RelationshipsService {
  constructor(private k: LifeCore, private housing: HousingService) {}
  private get db() { return this.k.db; }

  async list(u: AuthUser, cid: string) {
    const c = await this.k.myChar(u, cid);
    await this.finalizeDivorces();
    const r = await this.db.selectFrom('ic_relationships as r').innerJoin('characters as a', 'a.id', 'r.a_character_id').innerJoin('characters as b', 'b.id', 'r.b_character_id')
      .select(['r.public_id', 'r.kind', 'r.subtype', 'r.status', 'r.requested_by', 'r.created_at', 'r.accepted_at', 'r.end_effective_at', 'r.end_requested_by', 'r.a_character_id', 'a.public_id as a_pid', 'a.last_name as a_ln', 'a.first_name as a_fn', 'b.public_id as b_pid', 'b.last_name as b_ln', 'b.first_name as b_fn'])
      .where((eb: any) => eb.or([eb('r.a_character_id', '=', c.id), eb('r.b_character_id', '=', c.id)])).where('r.status', 'in', ['PENDING', 'ACTIVE', 'ENDING']).orderBy('r.created_at', 'desc').execute();
    const will = await this.db.selectFrom('character_wills').select(['heirs', 'updated_at']).where('character_id', '=', c.id).executeTakeFirst();
    const offers = await this.db.selectFrom('co_ownership_offers as o').innerJoin('properties as p', 'p.id', 'o.property_id').innerJoin('characters as f', 'f.id', 'o.from_character_id')
      .select(['o.id', 'o.share_bps', 'p.public_id as property', 'f.public_id as from_id', 'f.last_name', 'f.first_name']).where('o.to_character_id', '=', c.id).where('o.status', '=', 'PENDING').execute();
    return {
      items: r.map((x: any) => { const meA = x.a_character_id === c.id;
        return { id: x.public_id, kind: x.kind, kindName: KIND_HU[x.kind], subtype: x.subtype, status: x.status, other: { id: meA ? x.b_pid : x.a_pid, name: meA ? `${x.b_ln} ${x.b_fn}` : `${x.a_ln} ${x.a_fn}` },
          incoming: x.status === 'PENDING' && x.requested_by !== c.id, since: x.accepted_at || x.created_at, endsAt: x.end_effective_at, endRequestedByMe: x.end_requested_by === c.id }; }),
      will: will ? { heirs: will.heirs, updatedAt: will.updated_at } : null,
      coOwnershipOffers: offers.map((o: any) => ({ id: o.id, property: o.property, sharePct: o.share_bps / 100, from: { id: o.from_id, name: `${o.last_name} ${o.first_name}` } })),
    };
  }

  async request(u: AuthUser, d: { characterId: string; target: string; kind: string; subtype?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    if (!KIND_HU[d.kind]) throw bad('BAD_KIND', `Kapcsolattípus: ${Object.keys(KIND_HU).join(', ')}.`);
    const tg = await this.k.activeChar(d.target);
    if (tg.id === c.id) throw bad('SELF', 'Saját magaddal nem hozhatsz létre kapcsolatot.');
    return this.k.tx(async (t) => {
      if (d.kind === 'HAZASTARS') {
        const p = await this.active(t, c.id, tg.id, 'PARKAPCSOLAT');
        if (!p) throw conflict('PARTNERSHIP_REQUIRED', 'Házasságkötéshez előbb párkapcsolat szükséges.');
        for (const id of [c.id, tg.id]) if (await t.selectFrom('ic_relationships').select('id').where('kind', '=', 'HAZASTARS').where('status', 'in', ['ACTIVE', 'ENDING', 'PENDING']).where((eb: any) => eb.or([eb('a_character_id', '=', id), eb('b_character_id', '=', id)])).executeTakeFirst())
          throw conflict('ALREADY_MARRIED', 'Valamelyik fél már házas (vagy folyamatban van egy házasságkötés).');
      }
      const pid = await this.k.nextId('KAP', t);
      try {
        await t.insertInto('ic_relationships').values({ public_id: pid, a_character_id: c.id, b_character_id: tg.id, kind: d.kind, subtype: d.subtype ? String(d.subtype).slice(0, 40) : null, requested_by: c.id }).execute();
      } catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_EXISTS', 'Ilyen kapcsolat már létezik vagy függőben van.'); throw e; }
      await this.k.notifyChar(tg.id, { kind: 'IC_RELATIONSHIP', title: `${c.fullName} kapcsolatot kezdeményezett: ${KIND_HU[d.kind]}`, link: '#kapcsolatok' });
      return { ok: true, id: pid, status: 'PENDING' };
    });
  }
  private active(t: any, a: string, b: string, kind: string) {
    return t.selectFrom('ic_relationships').selectAll().where('kind', '=', kind).where('status', '=', 'ACTIVE')
      .where((eb: any) => eb.or([eb.and([eb('a_character_id', '=', a), eb('b_character_id', '=', b)]), eb.and([eb('a_character_id', '=', b), eb('b_character_id', '=', a)])])).executeTakeFirst();
  }
  async respond(u: AuthUser, id: string, d: { characterId: string; accept: boolean }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const r = await t.selectFrom('ic_relationships').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
      if (!r || r.status !== 'PENDING' || ![r.a_character_id, r.b_character_id].includes(c.id)) throw notFound('NOT_FOUND', 'Nincs ilyen függő kapcsolatkérés.');
      if (r.requested_by === c.id) throw forbidden('NOT_RECIPIENT', 'A saját kérésedet nem fogadhatod el – a másik félnek kell hozzájárulnia.');
      if (!d.accept) { await t.updateTable('ic_relationships').set({ status: 'REJECTED', ended_at: new Date() }).where('id', '=', r.id).execute(); return { ok: true, status: 'REJECTED' }; }
      await t.updateTable('ic_relationships').set({ status: 'ACTIVE', accepted_at: new Date() }).where('id', '=', r.id).execute();
      let doc: string | null = null;
      if (r.kind === 'HAZASTARS') {
        await t.updateTable('ic_relationships').set({ status: 'ENDED', ended_at: new Date(), end_reason: 'Házasságkötés' }).where('kind', '=', 'PARKAPCSOLAT').where('status', '=', 'ACTIVE')
          .where((eb: any) => eb.or([eb.and([eb('a_character_id', '=', r.a_character_id), eb('b_character_id', '=', r.b_character_id)]), eb.and([eb('a_character_id', '=', r.b_character_id), eb('b_character_id', '=', r.a_character_id)])])).execute();
        doc = await this.marriageDoc(t, r);
      }
      await this.k.notifyChar(r.requested_by, { kind: 'IC_RELATIONSHIP', title: `${c.fullName} elfogadta: ${KIND_HU[r.kind]}`, link: '#kapcsolatok' });
      await this.k.log('life.relationship.accept', u.id, 'relationship', r.public_id, { kind: r.kind }, t);
      return { ok: true, status: 'ACTIVE', marriageCertificate: doc };
    });
  }
  /** Házassági anyakönyvi kivonat mindkét félnek – aláírt okmány a meglévő okmányrendszerben. */
  private async marriageDoc(t: any, r: any) {
    const inst = await t.selectFrom('institutions').selectAll().where('code', '=', 'KORMANYABLAK').executeTakeFirstOrThrow();
    const dt = await t.selectFrom('document_types').selectAll().where('code', '=', 'HAZASSAGI_ANYAKONYVI').executeTakeFirstOrThrow();
    const a = await this.k.char(r.a_character_id, t), b = await this.k.char(r.b_character_id, t);
    let first: string | null = null;
    for (const [me, other] of [[a, b], [b, a]] as const) {
      const publicId = await this.k.state.nextId(t, dt.prefix);
      const issuedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
      const data = { holder: me.fullName, holderId: me.public_id, spouse: other.fullName, spouseId: other.public_id, marriedAt: issuedAt.toISOString().slice(0, 10), title: dt.name, notice: 'Fiktív, kizárólag a NEMESIS RP játékvilágában érvényes okmány.' };
      const sg = this.k.state.sign({ public_id: publicId, type_code: dt.code, character_id: me.id, issued_at: issuedAt, expires_at: null, data });
      const doc = await t.insertInto('documents').values({ public_id: publicId, type_code: dt.code, character_id: me.id, issuer_institution_id: inst.id, data: JSON.stringify(data), issued_at: issuedAt, signature: sg.signature, sig_kid: sg.kid, sig_version: sg.version }).returning('id').executeTakeFirstOrThrow();
      await t.insertInto('document_events').values({ document_id: doc.id, status: 'VALID', note: 'Házasságkötés – anyakönyvezve' }).execute();
      if (!first) { first = publicId; await t.updateTable('ic_relationships').set({ document_id: doc.id }).where('id', '=', r.id).execute(); }
    }
    return first;
  }
  /** Kapcsolat megszüntetése. Házasság: közös megegyezéssel azonnal, egyoldalúan várakozási idő után (válás). */
  async end(u: AuthUser, id: string, d: { characterId: string; reason?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const r = await t.selectFrom('ic_relationships').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
      if (!r || !['ACTIVE', 'ENDING', 'PENDING'].includes(r.status) || ![r.a_character_id, r.b_character_id].includes(c.id)) throw notFound('NOT_FOUND', 'Nincs ilyen kapcsolatod.');
      if (r.kind !== 'HAZASTARS' || r.status === 'PENDING') {
        await t.updateTable('ic_relationships').set({ status: 'ENDED', ended_at: new Date(), end_reason: String(d.reason || '').slice(0, 300) || null }).where('id', '=', r.id).execute();
        return { ok: true, status: 'ENDED' };
      }
      if (r.status === 'ENDING' && r.end_requested_by !== c.id) { await this.divorce(t, r, 'Közös megegyezéses válás'); return { ok: true, status: 'ENDED', divorce: true }; }
      if (r.status === 'ENDING') throw conflict('ALREADY_REQUESTED', 'A válási kérelem már folyamatban van.');
      const days = await this.k.int('divorce_wait_days');
      await t.updateTable('ic_relationships').set({ status: 'ENDING', end_requested_by: c.id, end_effective_at: new Date(Date.now() + days * 86400000), end_reason: String(d.reason || '').slice(0, 300) || null }).where('id', '=', r.id).execute();
      const other = r.a_character_id === c.id ? r.b_character_id : r.a_character_id;
      await this.k.notifyChar(other, { kind: 'IC_RELATIONSHIP', title: `${c.fullName} válást kezdeményezett`, body: `Ha egyetértesz, a válás azonnal kimondható; egyébként ${days} nap múlva lép hatályba.`, link: '#kapcsolatok' });
      return { ok: true, status: 'ENDING', effectiveAt: new Date(Date.now() + days * 86400000) };
    });
  }
  private async divorce(t: any, r: any, why: string) {
    await t.updateTable('ic_relationships').set({ status: 'ENDED', ended_at: new Date(), end_reason: why }).where('id', '=', r.id).execute();
    await t.updateTable('documents').set({ status: 'REVOKED' }).where('type_code', '=', 'HAZASSAGI_ANYAKONYVI').where('status', '=', 'VALID').where('character_id', 'in', [r.a_character_id, r.b_character_id]).execute();
  }
  async finalizeDivorces() {
    const due = await this.db.selectFrom('ic_relationships').selectAll().where('status', '=', 'ENDING').where('end_effective_at', '<=', new Date()).execute();
    for (const r of due) await this.k.tx((t) => this.divorce(t, r, 'Egyoldalú válás – a várakozási idő letelt'));
    return due.length;
  }

  // ---------- közös tulajdon, öröklés ----------
  async offerCoOwnership(u: AuthUser, d: { characterId: string; propertyId: string; target: string; sharePct: number }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const p = await this.housing.property(t, d.propertyId);
      if (p.owner_character_id !== c.id) throw forbidden('NOT_OWNER', 'Csak a tulajdonos ajánlhat fel tulajdonrészt.');
      const tg = await this.k.activeChar(d.target, t);
      const rel = await t.selectFrom('ic_relationships').select('id').where('status', '=', 'ACTIVE').where('kind', 'in', ['HAZASTARS', 'PARKAPCSOLAT', 'CSALAD', 'LAKOTARS'])
        .where((eb: any) => eb.or([eb.and([eb('a_character_id', '=', c.id), eb('b_character_id', '=', tg.id)]), eb.and([eb('a_character_id', '=', tg.id), eb('b_character_id', '=', c.id)])])).executeTakeFirst();
      if (!rel) throw conflict('RELATIONSHIP_REQUIRED', 'Közös tulajdon házastárssal, párral, családtaggal vagy lakótárssal jöhet létre.');
      const bps = Math.round(Number(d.sharePct) * 100);
      if (!Number.isFinite(bps) || bps < 100 || bps > 5000) throw bad('BAD_SHARE', 'A tulajdonrész 1% és 50% között lehet.');
      const r = await t.insertInto('co_ownership_offers').values({ property_id: p.id, from_character_id: c.id, to_character_id: tg.id, share_bps: bps }).returning('id').executeTakeFirstOrThrow();
      await this.k.notifyChar(tg.id, { kind: 'IC_PROPERTY', title: `${c.fullName} tulajdonrészt ajánlott fel: ${p.public_id} (${bps / 100}%)`, link: '#kapcsolatok' });
      return { ok: true, offerId: r.id };
    });
  }
  async respondCoOwnership(u: AuthUser, id: string, d: { characterId: string; accept: boolean }) {
    const c = await this.k.myChar(u, d.characterId);
    return this.k.tx(async (t) => {
      const o = await t.selectFrom('co_ownership_offers').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
      if (!o || o.status !== 'PENDING' || o.to_character_id !== c.id) throw notFound('NOT_FOUND', 'Nincs ilyen ajánlat.');
      if (!d.accept) { await t.updateTable('co_ownership_offers').set({ status: 'REJECTED', decided_at: new Date() }).where('id', '=', o.id).execute(); return { ok: true }; }
      const p = await t.selectFrom('properties').select(['owner_character_id', 'public_id']).where('id', '=', o.property_id).forUpdate().executeTakeFirstOrThrow();
      if (p.owner_character_id !== o.from_character_id) throw conflict('OWNER_CHANGED', 'Az ingatlan tulajdonosa közben megváltozott.');
      const sum = await t.selectFrom('property_coowners').select(({ fn }: any) => fn.sum('share_bps').as('s')).where('property_id', '=', o.property_id).executeTakeFirst();
      if (Number(sum?.s || 0) + o.share_bps > 5000) throw conflict('SHARE_LIMIT', 'A társtulajdonosok összes része legfeljebb 50% lehet.');
      await t.insertInto('property_coowners').values({ property_id: o.property_id, character_id: c.id, share_bps: o.share_bps })
        .onConflict((oc: any) => oc.columns(['property_id', 'character_id']).doUpdateSet({ share_bps: o.share_bps })).execute();
      await t.updateTable('co_ownership_offers').set({ status: 'ACCEPTED', decided_at: new Date() }).where('id', '=', o.id).execute();
      await this.k.assets.ownership(t, { assetType: 'PROPERTY', assetId: o.property_id, from: o.from_character_id, to: c.id, kind: 'CO_OWNERSHIP', actor: u.id, note: `Társtulajdon ${o.share_bps / 100}%` });
      await this.k.log('life.property.coowner', u.id, 'property', p.public_id, { to: c.public_id, shareBps: o.share_bps }, t);
      return { ok: true };
    });
  }
  async setWill(u: AuthUser, d: { characterId: string; heirs: { character: string; sharePct: number }[]; note?: string }) {
    const c = await this.k.myChar(u, d.characterId);
    if (!Array.isArray(d.heirs) || !d.heirs.length || d.heirs.length > 10) throw bad('HEIRS', '1–10 örököst adhatsz meg.');
    const heirs: any[] = []; let sum = 0;
    for (const h of d.heirs) {
      const x = await this.k.activeChar(h.character); if (x.id === c.id) throw bad('SELF', 'Saját magad nem lehetsz örökös.');
      const bps = Math.round(Number(h.sharePct) * 100); if (!(bps > 0)) throw bad('BAD_SHARE', 'Érvénytelen arány.');
      sum += bps; heirs.push({ characterId: x.id, publicId: x.public_id, name: x.fullName, shareBps: bps });
    }
    if (sum !== 10000) throw bad('SHARE_SUM', 'Az örökrészek összege pontosan 100% legyen.');
    await this.db.insertInto('character_wills').values({ character_id: c.id, heirs: JSON.stringify(heirs), note: String(d.note || '').slice(0, 500) || null })
      .onConflict((oc: any) => oc.column('character_id').doUpdateSet({ heirs: JSON.stringify(heirs), note: String(d.note || '').slice(0, 500) || null, updated_at: new Date() })).execute();
    await this.k.log('life.will.set', u.id, 'character', c.public_id, { heirs: heirs.map((h) => ({ id: h.publicId, pct: h.shareBps / 100 })) });
    return { ok: true };
  }
}
