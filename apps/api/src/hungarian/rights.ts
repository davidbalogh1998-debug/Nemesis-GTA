/** CORE 11.0 – szerveroldali jogosultságok (függőség nélkül, hogy a mag modulok körkörös import nélkül használhassák) */
/** intézményi tagság + aktív szolgálat ellenőrzése (CORE 8.0 duty_sessions) */
export async function serviceDutyOk(t: any, institutionId: string, institutionCode: string, charId: string) {
  const m = await t.selectFrom('institution_members as m').innerJoin('institutions as i', 'i.id', 'm.institution_id').select(['m.id']).where('m.character_id', '=', charId).where('m.status', '=', 'ACTIVE')
    .where('i.code', '=', institutionCode).where('i.id', '=', institutionId).executeTakeFirst();
  if (!m) return { member: false, onDuty: false };
  const d = await t.selectFrom('duty_sessions').select('id').where('member_id', '=', m.id).where('ended_at', 'is', null).executeTakeFirst();
  return { member: true, onDuty: !!d };
}
/** viselési jog: intézményi egyenruha (tagság + min. rangszint), munkaruha (aktív munkaszerződés a szakmában), rabruha (aktív fogvatartás) */
export async function wearRight(t: any, charId: string, itemCode: string) {
  const def = await t.selectFrom('clothing_defs').selectAll().where('item_code', '=', itemCode).executeTakeFirst();
  if (!def) return { ok: false, code: 'NOT_CLOTHING' };
  if (def.uniform_institution_code) {
    const m = await t.selectFrom('institution_members as m').innerJoin('institutions as i', 'i.id', 'm.institution_id').innerJoin('institution_ranks as r', 'r.id', 'm.rank_id').select(['r.level'])
      .where('m.character_id', '=', charId).where('m.status', '=', 'ACTIVE').where('i.code', '=', def.uniform_institution_code).executeTakeFirst();
    if (!m) return { ok: false, code: 'UNIFORM_NOT_ALLOWED', reason: 'Csak az intézmény aktív tagja viselheti.' };
    if (def.uniform_min_rank && m.level < def.uniform_min_rank) return { ok: false, code: 'RANK_TOO_LOW', reason: `Legalább ${def.uniform_min_rank}. rangszint kell.` };
  }
  if (def.workwear_professions?.length) {
    const ct = await t.selectFrom('employment_contracts').select('id').where('character_id', '=', charId).where('status', '=', 'ACTIVE')
      .where((eb: any) => eb.or([eb('profession_code', 'in', def.workwear_professions), eb('job_code', 'in', def.workwear_professions)])).executeTakeFirst();
    if (!ct) return { ok: false, code: 'WORKWEAR_NOT_ALLOWED', reason: `Aktív munkaszerződés kell: ${def.workwear_professions.join(', ')}.` };
  }
  if (def.inmate_only) {
    const i = await t.selectFrom('inmates').select('id').where('character_id', '=', charId).where('status', '=', 'IN_CUSTODY').executeTakeFirst();
    if (!i) return { ok: false, code: 'INMATE_ONLY', reason: 'Fogvatartotti ruhát csak aktív fogvatartott visel.' };
  }
  return { ok: true, item: itemCode, gameModel: def.game_model_ref || null, verified: !!def.game_model_verified };
}
