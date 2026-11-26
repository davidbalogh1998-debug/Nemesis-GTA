import { NemesisModule, InteractionRunCtx } from './sdk/sdk';
import { LifeCore } from './life.core';
import { VitalsService } from './vitals.service';
import { FoodService } from './food.service';
import { Health2Service } from './health2.service';
import { HousingService } from './housing.service';
import { SkillsService } from './skills.service';
import { PhoneService } from './phone.service';
import { bad, conflict, forbidden, notFound } from '../common/errors';

const V = '6.0.0-dev';
const dep = (...ids: string[]) => Object.fromEntries(['core.sdk', ...ids].map((i) => [i, `^${V}`]));
/** munkakör → fejlődő képességek */
export const JOB_SKILLS: Record<string, string[]> = {
  FUTAR: ['VEZETES', 'LOGISZTIKA'], TAXIS: ['VEZETES', 'KOMMUNIKACIO'], KAMIONSOFOR: ['VEZETES', 'LOGISZTIKA'], BUSZSOFOR: ['VEZETES', 'KOMMUNIKACIO'], AUTOSZERELO: ['AUTOSZERELES'],
  EPITOIPARI: ['EPITOIPAR', 'ERONLET'], GYARI: ['ERONLET'], RAKTAROS: ['LOGISZTIKA', 'ERONLET'], ELADO: ['KERESKEDELEM', 'KOMMUNIKACIO'], MEZOGAZDASAGI: ['MEZOGAZDASAG', 'ALLOKEPESSEG'],
  BANKI: ['KERESKEDELEM', 'INFORMATIKA'], RENDOR: ['NYOMOZAS', 'ALLOKEPESSEG'], MENTOS: ['EGESZSEGUGY'], ORVOS: ['EGESZSEGUGY'], UGYVED: ['KOMMUNIKACIO'], TUZOLTO: ['ERONLET', 'ALLOKEPESSEG'], KOZSZOLGALAT: ['KOMMUNIKACIO'],
};
const user = (c: InteractionRunCtx) => ({ id: c.userId, role: 'PLAYER', sid: '' } as any);

/** A NEMESIS LIFE beépített moduljai – ugyanazon az SDK-n keresztül regisztrálnak, mint a későbbi külső modulok. */
export function builtinModules(s: { k: LifeCore; vitals: VitalsService; food: FoodService; health: Health2Service; housing: HousingService; skills: SkillsService; phone: PhoneService }): (NemesisModule & { allowedItems?: string[] })[] {
  const { k } = s;
  const deltaFromConfig = (cfg: any, scale = 1) => Object.fromEntries(Object.entries(cfg || {}).filter(([, v]) => typeof v === 'number').map(([kk, v]) => [kk, Math.round((v as number) * scale * 100) / 100]));
  return [
    { manifest: { id: 'core.sdk', name: 'NEMESIS Gameplay Module SDK', version: V, description: 'Modul-nyilvántartás, kontextus, eseménybusz.' }, register() {} },
    { manifest: { id: 'life.vitals', name: 'Életállapotok', version: V, dependencies: dep(), description: 'Életerő, éhség, szomjúság, energia, fáradtság, higiénia, stressz, állóképesség, testhő.' },
      register(ctx) {
        ctx.interactions.register('PIHENES', { complete: async (c) => (await k.tx((t) => s.vitals.apply(t, c.characterId, deltaFromConfig(c.def.config), 'INTERACTION', c.runId))).vitals });
        ctx.interactions.register('EDZES', { complete: async (c) => {
          const r = await k.tx(async (t) => { const v = await s.vitals.apply(t, c.characterId, deltaFromConfig(c.def.config), 'INTERACTION', c.runId);
            const a = await s.skills.grant(t, c.characterId, 'ERONLET', 25, 'TRAINING', c.runId, 'Edzés'); const b = await s.skills.grant(t, c.characterId, 'ALLOKEPESSEG', 25, 'TRAINING', c.runId, 'Edzés');
            return { vitals: v.vitals, xp: { ERONLET: a.granted, ALLOKEPESSEG: b.granted } }; });
          return r; } });
      } },
    { manifest: { id: 'life.food', name: 'Étel és ital', version: V, dependencies: dep('life.vitals') },
      register(ctx) {
        ctx.interactions.register('ETKEZES', { complete: (c) => k.tx((t) => s.food.consumeTx(t, { charId: c.characterId, userId: c.userId, instanceId: c.target.instanceId, key: `ix:${c.runId}`, force: !!c.target.force, expectKind: 'FOOD' })) });
        ctx.interactions.register('IVAS', { complete: (c) => k.tx((t) => s.food.consumeTx(t, { charId: c.characterId, userId: c.userId, instanceId: c.target.instanceId, key: `ix:${c.runId}`, force: !!c.target.force, expectKind: 'DRINK' })) });
        ctx.interactions.register('FOZES', { complete: (c) => k.tx((t) => s.food.cookTx(t, { charId: c.characterId, userId: c.userId, recipe: String(c.target.recipe || ''), propertyId: c.target.propertyId, key: `ix:${c.runId}` })) });
      } },
    { manifest: { id: 'life.health', name: 'Egészségügy 2.0', version: V, dependencies: dep('life.vitals') }, allowedItems: [],
      register(ctx) {
        ctx.interactions.register('ELSOSEGELY_NYUJTAS', { complete: async (c) => {
          const p = c.target.patient ? await k.activeChar(c.target.patient) : null;
          return k.tx((t) => s.health.firstAidTx(t, { providerId: c.characterId, patientId: p ? p.id : c.characterId, userId: c.userId, key: `ix:${c.runId}` })); } });
      } },
    { manifest: { id: 'life.skills', name: 'Képességek', version: V, dependencies: dep() }, register() {} },
    { manifest: { id: 'life.education', name: 'Oktatás és képzések', version: V, dependencies: dep('life.skills') }, register() {} },
    { manifest: { id: 'life.housing', name: 'Lakás 2.0', version: V, dependencies: dep('life.vitals') },
      register(ctx) {
        ctx.interactions.register('ALVAS', { complete: (c) => k.tx(async (t) => { const f = await s.housing.useFurniture(t, c.characterId, c.target.propertyId, 'BED');
          return { furniture: f.furniture, vitals: (await s.vitals.apply(t, c.characterId, deltaFromConfig(c.def.config, 0.6 + f.comfort * 0.05), 'INTERACTION', c.runId)).vitals }; }) });
        ctx.interactions.register('ZUHANYZAS', { complete: (c) => k.tx(async (t) => { const f = await s.housing.useFurniture(t, c.characterId, c.target.propertyId, 'SHOWER');
          return { furniture: f.furniture, vitals: (await s.vitals.apply(t, c.characterId, deltaFromConfig(c.def.config), 'INTERACTION', c.runId)).vitals }; }) });
        ctx.interactions.register('AJTO_NYITAS', { complete: (c) => k.tx(async (t) => { const a = await s.housing.access(t, c.characterId, c.target.propertyId); return { opened: true, property: a.publicId, role: a.role }; }) });
      } },
    { manifest: { id: 'life.clothing', name: 'Ruházat', version: V, dependencies: dep() }, register() {} },
    { manifest: { id: 'life.relationships', name: 'IC kapcsolatok', version: V, dependencies: dep() }, register() {} },
    { manifest: { id: 'life.reputation', name: 'Hírnév', version: V, dependencies: dep() }, register() {} },
    { manifest: { id: 'life.phone', name: 'IC telefon', version: V, dependencies: dep() },
      register(ctx) { ctx.interactions.register('TELEFON_TOLTES', { complete: (c) => s.phone.charge(user(c), { characterId: c.characterId, phoneId: c.target.phoneId, on: true }) }); } },
    { manifest: { id: 'life.interactions', name: 'Interakciós keretrendszer', version: V, dependencies: dep('life.vitals') },
      register(ctx) {
        ctx.interactions.register('TARGY_HASZNALAT', { complete: async (c) => {
          const cons = await k.db.selectFrom('item_instances as i').innerJoin('consumables as x', 'x.item_code', 'i.item_code').select(['x.kind']).where('i.id', '=', c.target.instanceId).executeTakeFirst();
          if (cons) return k.tx((t) => s.food.consumeTx(t, { charId: c.characterId, userId: c.userId, instanceId: c.target.instanceId, key: `ix:${c.runId}`, force: !!c.target.force }));
          throw bad('NO_USE_EFFECT', 'Ennek a tárgynak nincs önálló használati hatása (bútort helyezz el, ruhát vegyél fel, telefont a Telefon menüben használj).'); } });
        ctx.interactions.register('TARGY_ATADAS', { complete: (c) => s.k.inventory.transfer(user(c), { characterId: c.characterId, instanceId: c.target.instanceId, quantity: Number(c.target.quantity || 1), to: c.target.to, idempotencyKey: `ix-${c.runId}` }) });
        ctx.interactions.register('TARGY_FELVETEL', { complete: async (c) => {
          // felvétel egy olyan tárolóból (saját ingatlan / jármű), amelyhez a karakter hozzáfér – a meglévő inventory-szabályokkal
          const cont = await k.tx((t) => k.charContainer(t, c.characterId));
          return s.k.inventory.transfer(user(c), { characterId: c.characterId, instanceId: c.target.instanceId, quantity: Number(c.target.quantity || 1), toContainerId: cont.id, idempotencyKey: `ix-${c.runId}` }); } });
        ctx.interactions.register('VASARLAS', { complete: (c) => s.k.inventory.shopBuy(user(c), { characterId: c.characterId, itemCode: String(c.target.itemCode || ''), quantity: Number(c.target.quantity || 1), payFrom: c.target.payFrom === 'CHECKING' ? 'CHECKING' : 'CASH', idempotencyKey: `ix-${c.runId}` }) });
        ctx.interactions.register('JARMU_HASZNALAT', { complete: async (c) => {
          const v = await k.db.selectFrom('vehicles').select(['id', 'plate', 'owner_character_id', 'status', 'registration_status']).where((eb: any) => eb.or([eb('plate', '=', String(c.target.plate || '').toUpperCase()), eb('id', '=', /^[0-9a-f-]{36}$/i.test(String(c.target.vehicleId || '')) ? c.target.vehicleId : '00000000-0000-0000-0000-000000000000')])).executeTakeFirst();
          if (!v) throw notFound('VEHICLE_NOT_FOUND', 'Nincs ilyen jármű.');
          if (v.owner_character_id !== c.characterId) throw forbidden('NO_VEHICLE_ACCESS', 'Ez nem a te járműved (kulcsátadás a későbbi járműmodulban).');
          const st = await k.tx((t) => s.vitals.settle(t, c.characterId));
          const inj = await k.db.selectFrom('character_injuries').select(['kind', 'body_part', 'status', 'bleeding']).where('character_id', '=', c.characterId).where('status', '<>', 'HEALED').execute();
          const eff = s.vitals.effects(st, { injuries: inj, incapacitated: false });
          if (!eff.canDrive) throw conflict('UNFIT_TO_DRIVE', st.bac > 0 ? `Ittas vagy (${st.bac.toFixed(2)} ‰) – nem vezethetsz.` : 'Az állapotod miatt most nem vezethetsz.');
          return { allowed: true, plate: v.plate, registration: v.registration_status }; } });
        ctx.interactions.register('MUNKAVEGZES', { complete: async (c) => {
          const ct = await k.db.selectFrom('employment_contracts').select(['id', 'public_id', 'job_code']).where('character_id', '=', c.characterId).where('status', '=', 'ACTIVE')
            .where((eb: any) => c.target.contractId ? eb('public_id', '=', String(c.target.contractId).toUpperCase()) : eb.val(true)).executeTakeFirst();
          if (!ct) throw forbidden('NO_CONTRACT', 'Munkavégzéshez aktív munkaviszony kell.');
          return k.tx(async (t) => {
            const v = await s.vitals.apply(t, c.characterId, deltaFromConfig(c.def.config), 'INTERACTION', c.runId);
            const xp: Record<string, number> = {};
            for (const sk of JOB_SKILLS[ct.job_code] || []) xp[sk] = (await s.skills.grant(t, c.characterId, sk, 20, 'WORK_TASK', c.runId, ct.job_code)).granted;
            return { contract: ct.public_id, vitals: v.vitals, xp, note: 'A munkabért a lezárt műszakok alapján a bérszámfejtés fizeti.' }; }); } });
        ctx.interactions.register('KEZFOGAS', { complete: async (c) => { const o = await k.activeChar(c.target.other); if (o.id === c.characterId) throw bad('SELF', 'Magaddal nem foghatsz kezet.');
          return { met: { id: o.public_id, name: o.fullName }, note: 'IC bemutatkozás rögzítve. Kapcsolatot a Kapcsolatok menüben kezdeményezhetsz.' }; } });
      } },
    { manifest: { id: 'world.assets', name: 'Magyar világ – eszközkatalógus', version: V, dependencies: dep() }, register() {} },
  ];
}
