import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { WfCore, Src, TERMINAL, bad, conflict, forbidden, notFound } from './wf.core';
import { AuthUser } from '../common/auth.decorators';

const STATE_HU: Record<string, string> = { OPEN: 'Kiírva', VERIFIED: 'Igazolva', FAILED: 'Sikertelen', CANCELLED: 'Törölve', EXPIRED: 'Lejárt' };
type Hook = (t: any, task: any, to: string, src: Src, data: any) => Promise<any>;

/**
 * NEMESIS JOB ENGINE – minden szakma közös munkavégzési keretrendszere.
 * Feladat: OPEN → (felvétel) a szakma saját állapotgépe → … → utolsó állapot → VERIFIED (igazolás) → bérszámfejtés.
 *  - a játékadapterhez kötött állapotokba webről nem lehet lépni (csak hiteles adapter, teszten Mock);
 *  - minden állapotváltás feltételes (WHERE state = előző) → ismételt / párhuzamos kérés nem léptet kétszer;
 *  - minimális szerveridő az állapotok között → sietett / hamis teljesítés ellen;
 *  - feladatot csak aktív, jelenléttel igazolt műszakban (wf_require_shift) – AFK-farmolás ellen;
 *  - napi feladatkorlát szakmánként; a bér a meglévő bérszámfejtésben, a munkáltató számlájáról (pénzt nem teremt).
 */
@Injectable()
export class JobEngine {
  readonly hooks: Record<string, Hook> = {};
  constructor(public c: WfCore) {}
  get db() { return this.c.db; }

  // =================== FELADATOK ===================
  async create(t: any, o: { prof: string; kind: string; businessId?: string | null; institutionId?: string | null; contractId?: string | null; assignee?: string | null; customer?: string | null;
    orderRef?: string | null; payload?: any; units?: number; value?: bigint; deadlineAt?: Date | null; key?: string | null; open?: boolean }) {
    const p = await this.c.prof(o.prof, t); const k = this.c.kindOf(p, o.kind);
    if (o.key) { await this.c.lock(t, `wf-task:${o.key}`); const ex = await t.selectFrom('wf_tasks').selectAll().where('idempotency_key', '=', o.key).executeTakeFirst(); if (ex) return ex; }   // CORE 9.1: zár az ellenőrzés előtt
    const state = o.open || !o.assignee ? 'OPEN' : k.states[0];
    const row = await t.insertInto('wf_tasks').values({ public_id: await this.c.nextId('FEL', t), profession_code: p.code, kind: o.kind, state, business_id: o.businessId || null, institution_id: o.institutionId || null,
      contract_id: o.contractId || null, assignee_character_id: state === 'OPEN' ? null : o.assignee || null, customer_character_id: o.customer || null, order_ref: o.orderRef || null,
      payload: JSON.stringify({ ...(o.payload || {}), reward: k.reward }), units: o.units ?? 1, value: (o.value ?? 0n).toString(), deadline_at: o.deadlineAt || null,
      idempotency_key: o.key || null, started_at: state === 'OPEN' ? null : new Date() }).returningAll().executeTakeFirstOrThrow();
    await t.insertInto('wf_task_events').values({ task_id: row.id, from_state: null, to_state: state, actor_character_id: o.assignee || null, source: 'SYSTEM', data: JSON.stringify({ kind: o.kind }) }).execute();
    return row;
  }
  async load(t: any, ref: string, lock = true) {
    let q = t.selectFrom('wf_tasks').selectAll().where((eb: any) => eb.or([eb(sql`id::text`, '=', String(ref)), eb('public_id', '=', String(ref).toUpperCase())]));
    if (lock) q = q.forUpdate();
    const x = await q.executeTakeFirst(); if (!x) throw notFound('TASK_NOT_FOUND', 'Nincs ilyen feladat.'); return x;
  }
  /** napi korlát + szerződés + bizonyítvány + műszak: a feladat felvételének közös feltételei */
  async eligible(t: any, charId: string, p: any, task: any) {
    await this.c.requireLicenses(charId, p, t);
    const ct = await this.c.requireContract(charId, p, { businessId: task.business_id, institutionId: task.institution_id }, t);
    await this.c.requireShift(ct, t);
    const n = Number((await sql<any>`SELECT count(*)::int n FROM wf_tasks WHERE assignee_character_id = ${charId} AND profession_code = ${p.code} AND started_at >= date_trunc('day', now())`.execute(t)).rows[0].n);
    if (n >= p.daily_task_cap) throw conflict('DAILY_CAP', `Elérted a napi feladatkorlátot (${p.daily_task_cap}) ebben a szakmában.`);
    return ct;
  }
  /** OPEN feladat felvétele (fuvarbörze, kiírt munka) – egyszerre csak egy dolgozó kaphatja meg */
  async claim(u: AuthUser, ref: string, d: { characterId: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const task = await this.load(t, ref); const p = await this.c.prof(task.profession_code, t); await this.c.gate(p, 'a feladat felvétele');
      if (task.state !== 'OPEN') throw conflict('TASK_TAKEN', 'A feladatot már más vállalta, vagy lezárult.');
      if (task.customer_character_id && (task.customer_character_id === ch.id || await this.c.sameUser(task.customer_character_id, ch.id, t))) throw forbidden('SELF_DEAL', 'Saját (vagy saját fiókod másik karakterének) megrendelését nem vállalhatod.');
      const ct = await this.eligible(t, ch.id, p, task);
      const first = this.c.kindOf(p, task.kind).states[0];
      await t.updateTable('wf_tasks').set({ state: first, assignee_character_id: ch.id, contract_id: ct.id, business_id: task.business_id || ct.business_id, institution_id: task.institution_id || ct.institution_id, started_at: new Date(), state_at: new Date() })
        .where('id', '=', task.id).where('state', '=', 'OPEN').execute();
      await this.event(t, task.id, 'OPEN', first, ch.id, 'WEB', {});
      const nt = await this.load(t, task.id, false);
      if (this.hooks[p.code]) await this.hooks[p.code](t, nt, first, 'WEB', { claimed: true });
      return { ok: true, task: task.public_id, state: first };
    });
  }
  async event(t: any, taskId: string, from: string | null, to: string, actor: string | null, src: Src, data: any) {
    await t.insertInto('wf_task_events').values({ task_id: taskId, from_state: from, to_state: to, actor_character_id: actor, source: src, data: JSON.stringify(data || {}) }).execute();
  }
  /** az állapotgép magja – minden állapotváltás ezen megy át */
  async advance(t: any, task: any, to: string, src: Src, actor: string | null, data: any = {}) {
    const p = await this.c.prof(task.profession_code, t); const k = this.c.kindOf(p, task.kind);
    if (TERMINAL.includes(task.state)) throw conflict('TASK_CLOSED', 'A feladat már lezárult.');
    const i = k.states.indexOf(task.state), j = k.states.indexOf(to);
    if (j < 0) throw bad('BAD_STATE', `Ismeretlen állapot: ${to}.`);
    if (j !== i + 1) throw conflict('BAD_TRANSITION', `${task.state} → ${to} átmenet nem megengedett (sorrend: ${k.states.join(' → ')}).`);
    const adapterOnly = Object.values(k.adapter).includes(to);
    if (adapterOnly && !['GAME_BRIDGE', 'MOCK_ADAPTER'].includes(src)) throw forbidden('ADAPTER_REQUIRED', `A(z) ${to} állapotot csak a hiteles játékadapter igazolhatja (fizikai játékművelet).`);
    if (k.verify === 'SUPERVISOR' && j === k.states.length - 1 && !data?.__supervisor) throw forbidden('SUPERVISOR_REQUIRED', 'Ezt a lépést csak a munkáltató vezetője igazolhatja (négy szem elve).');
    const min = Math.max(Number(k.minSeconds[to] || 0), Number((task.payload || {}).minSeconds?.[to] || 0));   // feladatonkénti minimum (pl. szerviz munkaideje)
    if (min && Date.now() - new Date(task.state_at).getTime() < min * 1000) throw conflict('TOO_EARLY', `Ez a lépés legalább ${min} másodpercet igényel – a teljesítés túl gyors.`);
    const r = await t.updateTable('wf_tasks').set({ state: to, state_at: new Date(), ...(j === k.states.length - 1 ? { completed_at: new Date() } : {}) })
      .where('id', '=', task.id).where('state', '=', task.state).executeTakeFirst();
    if (!Number(r.numUpdatedRows)) throw conflict('CONCURRENT', 'A feladat állapota közben megváltozott.');
    await this.event(t, task.id, task.state, to, actor, src, data);
    const nt = { ...task, state: to, state_at: new Date() };
    if (this.hooks[p.code]) await this.hooks[p.code](t, nt, to, src, data);
    if (j === k.states.length - 1 && k.verify === 'ADAPTER' && ['GAME_BRIDGE', 'MOCK_ADAPTER'].includes(src)) {
      const cur = await t.selectFrom('wf_tasks').select('verified_at').where('id', '=', task.id).executeTakeFirst();   // a horog már igazolhatta
      if (!cur?.verified_at) await this.verify(t, nt, src === 'GAME_BRIDGE' ? 'ADAPTER' : 'MOCK_ADAPTER');
    }
    return nt;
  }
  async webAdvance(u: AuthUser, ref: string, d: { characterId: string; to: string; data?: any }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const task = await this.load(t, ref); const p = await this.c.prof(task.profession_code, t); await this.c.gate(p, 'a munkavégzés');
      if (task.assignee_character_id !== ch.id) throw forbidden('NOT_ASSIGNEE', 'Ez nem a te feladatod.');
      const ct = task.contract_id ? await t.selectFrom('employment_contracts').selectAll().where('id', '=', task.contract_id).executeTakeFirst() : null;
      if (ct) { if (ct.status !== 'ACTIVE') throw conflict('CONTRACT_ENDED', 'A munkaszerződés megszűnt.'); await this.c.requireShift(ct, t); }
      const nt = await this.advance(t, task, String(d.to).toUpperCase(), 'WEB', ch.id, d.data || {});
      return { ok: true, task: task.public_id, state: nt.state };
    });
  }
  /** Game Bridge / Mock: WORK_EVENT {characterId, task, event, data} */
  async adapterEvent(charId: string, pl: { task: string; event: string; data?: any }, src: 'GAME_BRIDGE' | 'MOCK_ADAPTER') {
    return this.c.tx(async (t) => {
      const task = await this.load(t, pl.task); const p = await this.c.prof(task.profession_code, t); await this.c.gate(p, 'a játékbeli munkaesemény');
      if (task.assignee_character_id !== charId) throw forbidden('NOT_ASSIGNEE', 'Az esemény karaktere nem a feladat végzője.');
      const k = this.c.kindOf(p, task.kind); const to = k.adapter[String(pl.event)];
      if (!to) throw bad('BAD_EVENT', `A(z) ${pl.event} esemény ennél a feladattípusnál nem értelmezett.`);
      if (task.state === to || (task.state === 'VERIFIED' && k.states.includes(to)) || (k.states.indexOf(task.state) > k.states.indexOf(to) && k.states.indexOf(to) >= 0))
        return { ok: true, replayed: true, state: task.state };   // ismételt / késve érkező esemény: nincs második lépés, nincs második kifizetés
      const nt = await this.advance(t, task, to, src, charId, pl.data || {});
      return { ok: true, task: task.public_id, state: nt.state, verified: !!nt.verified_at };
    });
  }
  async verify(t: any, task: any, by: 'ADAPTER' | 'MOCK_ADAPTER' | 'SERVER' | 'CUSTOMER' | 'SUPERVISOR') {
    const p = await this.c.prof(task.profession_code, t); const k = this.c.kindOf(p, task.kind);
    if (task.state !== k.states[k.states.length - 1]) throw conflict('NOT_FINISHED', 'A feladat még nincs a teljesítési állapotban.');
    const r = await t.updateTable('wf_tasks').set({ state: 'VERIFIED', verified_at: new Date(), verified_by: by, state_at: new Date() }).where('id', '=', task.id).where('state', '=', task.state).where('verified_at', 'is', null).executeTakeFirst();
    if (!Number(r.numUpdatedRows)) throw conflict('ALREADY_VERIFIED', 'A feladat már igazolva van.');
    await this.event(t, task.id, task.state, 'VERIFIED', null, by === 'CUSTOMER' || by === 'SUPERVISOR' ? 'WEB' : by === 'SERVER' ? 'SYSTEM' : (by === 'ADAPTER' ? 'GAME_BRIDGE' : 'MOCK_ADAPTER'), { by });
    if (this.hooks[p.code]) await this.hooks[p.code](t, { ...task, state: 'VERIFIED' }, 'VERIFIED', 'SYSTEM', { by });
    if (task.assignee_character_id) await this.c.notify(task.assignee_character_id, `Feladat igazolva: ${task.public_id}`, 'A teljesítés a következő bérfizetésben jelenik meg.');
    return { ok: true };
  }
  /** ügyfél-igazolás (futár átvétel, szerviz, bank, könyvelés, ügyvéd) + értékelés */
  async confirm(u: AuthUser, ref: string, d: { characterId: string; score?: number; text?: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const task = await this.load(t, ref); const p = await this.c.prof(task.profession_code, t); const k = this.c.kindOf(p, task.kind);
      if (task.customer_character_id !== ch.id) throw forbidden('NOT_CUSTOMER', 'Csak a megrendelő igazolhatja a teljesítést.');
      if (k.verify !== 'CUSTOMER') throw bad('NOT_CUSTOMER_VERIFIED', 'Ezt a feladattípust nem az ügyfél igazolja.');
      if (task.state === 'VERIFIED') return { ok: true, replayed: true };
      await this.verify(t, task, 'CUSTOMER');
      if (d.score) await this.rateTx(t, task, ch.id, d.score, d.text);
      return { ok: true };
    });
  }
  async rateTx(t: any, task: any, raterId: string, score: number, text?: string) {
    if (!(Number.isInteger(score) && score >= 1 && score <= 5)) throw bad('BAD_SCORE', 'Értékelés: 1–5.');
    try { await t.insertInto('wf_ratings').values({ task_id: task.id, rater_character_id: raterId, score, text: text ? String(text).slice(0, 500) : null }).execute(); }
    catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_RATED', 'Ezt a feladatot már értékelted.'); throw e; }
    if (task.business_id) await sql`UPDATE businesses SET reputation = LEAST(5, GREATEST(1, (SELECT round(avg(r.score)::numeric, 2) FROM wf_ratings r JOIN wf_tasks x ON x.id = r.task_id WHERE x.business_id = ${task.business_id}))) WHERE id = ${task.business_id}`.execute(t);
  }
  async rate(u: AuthUser, ref: string, d: { characterId: string; score: number; text?: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const task = await this.load(t, ref);
      if (task.customer_character_id !== ch.id) throw forbidden('NOT_CUSTOMER', 'Csak a megrendelő értékelhet.');
      if (!['VERIFIED'].includes(task.state) && !task.completed_at) throw conflict('NOT_FINISHED', 'Csak teljesített feladat értékelhető.');
      await this.rateTx(t, task, ch.id, d.score, d.text); return { ok: true };
    });
  }
  /** vezetői teljesítésigazolás (építési fázis, újságcikk) – négy szem: a végző nem igazolhatja magát */
  async supervise(u: AuthUser, ref: string, d: { characterId: string; approve: boolean; note?: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const task = await this.load(t, ref); const p = await this.c.prof(task.profession_code, t); const k = this.c.kindOf(p, task.kind);
      if (k.verify !== 'SUPERVISOR') throw bad('NOT_SUPERVISED', 'Ezt a feladattípust nem vezető igazolja.');
      if (task.assignee_character_id === ch.id) throw forbidden('SELF_APPROVE', 'A saját munkádat nem igazolhatod (négy szem elve).');
      if (!task.business_id) throw forbidden('NOT_MANAGER', 'Nincs munkáltató cég.');
      await this.c.manager(u, d.characterId, task.business_id, ['CEO', 'MANAGER', 'OPERATIONS'], t);
      if (!d.approve) return this.fail(t, task, d.note || 'A vezető nem igazolta a teljesítést.', 'WEB', ch.id);
      const last = k.states[k.states.length - 1];
      let cur = task;
      if (task.state !== last) cur = await this.advance(t, task, last, 'WEB', ch.id, { __supervisor: true, note: d.note || null });
      await this.verify(t, cur, 'SUPERVISOR'); return { ok: true };
    });
  }
  async fail(t: any, task: any, reason: string, src: Src, actor: string | null, state: 'FAILED' | 'CANCELLED' = 'FAILED') {
    if (TERMINAL.includes(task.state)) throw conflict('TASK_CLOSED', 'A feladat már lezárult.');
    await t.updateTable('wf_tasks').set({ state, state_at: new Date() }).where('id', '=', task.id).where('state', '=', task.state).execute();
    await this.event(t, task.id, task.state, state, actor, src, { reason });
    const p = await this.c.prof(task.profession_code, t);
    if (this.hooks[p.code]) await this.hooks[p.code](t, { ...task, state }, state, src, { reason });
    return { ok: true, state };
  }
  async cancelMine(u: AuthUser, ref: string, d: { characterId: string; reason?: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    return this.c.tx(async (t) => {
      const task = await this.load(t, ref);
      if (task.assignee_character_id !== ch.id) throw forbidden('NOT_ASSIGNEE', 'Ez nem a te feladatod.');
      if (task.completed_at) throw conflict('ALREADY_DONE', 'Teljesített feladat nem mondható le.');
      return this.fail(t, task, d.reason || 'A dolgozó megszakította a munkafolyamatot.', 'WEB', ch.id, 'CANCELLED');
    });
  }
  async detail(u: AuthUser, ref: string, cid: string) {
    const ch = await this.c.myChar(u, cid);
    const x = await this.load(this.db, ref, false);
    const allowed = x.assignee_character_id === ch.id || x.customer_character_id === ch.id || (x.business_id && await this.c.staffOf(ch.id, x.business_id));
    if (!allowed) throw notFound('TASK_NOT_FOUND', 'Nincs ilyen feladat.');
    const p = await this.c.prof(x.profession_code); const k = this.c.kindOf(p, x.kind);
    return { task: { ...x, id: undefined, profession: p.name, kindName: k.name, states: k.states, adapterStates: Object.values(k.adapter), verify: k.verify, stateHu: STATE_HU[x.state] || x.state },
      events: await this.db.selectFrom('wf_task_events').select(['from_state', 'to_state', 'source', 'data', 'created_at']).where('task_id', '=', x.id).orderBy('id').execute() };
  }
  async board(u: AuthUser, cid: string, prof?: string) {
    const ch = await this.c.myChar(u, cid);
    const cts = await this.db.selectFrom('employment_contracts').select(['business_id', 'institution_id', 'profession_code', 'job_code']).where('character_id', '=', ch.id).where('status', '=', 'ACTIVE').execute();
    const items = await sql<any>`SELECT x.public_id, x.profession_code, p.name AS profession, x.kind, x.state, x.units, x.value::text, x.payload, x.deadline_at, x.created_at, b.name AS employer, x.order_ref
      FROM wf_tasks x JOIN wf_professions p ON p.code = x.profession_code LEFT JOIN businesses b ON b.id = x.business_id
      WHERE x.state = 'OPEN' ${prof ? sql`AND x.profession_code = ${String(prof).toUpperCase()}` : sql``} ORDER BY x.created_at DESC LIMIT 100`.execute(this.db);
    return { items: items.rows.map((r: any) => ({ ...r, eligible: cts.some((c: any) => (c.profession_code === r.profession_code || true) && true) })) };
  }
  async mine(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    return { items: (await sql<any>`SELECT x.public_id, x.profession_code, p.name AS profession, x.kind, x.state, x.units, x.value::text, x.order_ref, x.created_at, x.completed_at, x.verified_at, x.payslip_id IS NOT NULL AS paid,
        (SELECT score FROM wf_ratings r WHERE r.task_id = x.id) AS rating
      FROM wf_tasks x JOIN wf_professions p ON p.code = x.profession_code WHERE x.assignee_character_id = ${ch.id} OR x.customer_character_id = ${ch.id} ORDER BY x.created_at DESC LIMIT 100`.execute(this.db)).rows };
  }

  // =================== MŰSZAK ÉS JELENLÉT ===================
  async contractOf(u: AuthUser, cid: string, ref: string, t?: any) {
    const ch = await this.c.myChar(u, cid, t);
    const ct = await (t || this.db).selectFrom('employment_contracts').selectAll().where((eb: any) => eb.or([eb(sql`id::text`, '=', String(ref)), eb('public_id', '=', String(ref).toUpperCase())])).executeTakeFirst();
    if (!ct || ct.character_id !== ch.id) throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen munkaszerződésed.');
    return { ch, ct };
  }
  /** webes műszakkezdés: PENDING_PRESENCE – bér csak az adapter-igazolt jelenlét és aktivitás után */
  async shiftStart(u: AuthUser, d: { characterId: string; contract: string }) {
    return this.c.tx(async (t) => {
      const { ch, ct } = await this.contractOf(u, d.characterId, d.contract, t);
      if (ct.status !== 'ACTIVE') throw conflict('CONTRACT_ENDED', 'A munkaszerződés nem aktív.');
      await this.c.k.requireModule('wf.core', 'a műszakkezdés');
      const onLeave = await t.selectFrom('wf_leave').select('id').where('contract_id', '=', ct.id).where('status', '=', 'APPROVED').where('from_date', '<=', sql`CURRENT_DATE`).where('to_date', '>=', sql`CURRENT_DATE`).executeTakeFirst();
      if (onLeave) throw conflict('ON_LEAVE', 'Szabadságon vagy – most nem kezdhetsz műszakot.');
      try {
        const s = await t.insertInto('work_shifts').values({ contract_id: ct.id, started_at: new Date(), source: 'WEB', status: 'PENDING_PRESENCE', requested_via: 'WEB' }).returning('id').executeTakeFirstOrThrow();
        return { ok: true, shift: s.id, status: 'PENDING_PRESENCE', note: 'A műszak a játékbeli jelenlét igazolásával (Game Bridge) indul.' };
      } catch (e: any) { if (e?.code === '23505') throw conflict('SHIFT_OPEN', 'Már van nyitott műszakod ennél a munkahelynél.'); throw e; }
    });
  }
  /** WORK_PRESENCE: a karakter a munkahelyen van (adapter) → a műszak aktív */
  async presence(charId: string, pl: { contract?: string }, src: 'GAME_BRIDGE' | 'MOCK_ADAPTER') {
    return this.c.tx(async (t) => {
      let q = t.selectFrom('work_shifts as s').innerJoin('employment_contracts as e', 'e.id', 's.contract_id').select(['s.id', 's.status', 's.contract_id', 'e.public_id'])
        .where('e.character_id', '=', charId).where('s.ended_at', 'is', null).where('s.status', 'in', ['PENDING_PRESENCE', 'ACTIVE']);
      if (pl.contract) q = q.where('e.public_id', '=', String(pl.contract).toUpperCase());
      const s = await q.forUpdate().executeTakeFirst();
      if (!s) throw notFound('NO_PENDING_SHIFT', 'Nincs jelenlétre váró műszak.');
      if (s.status === 'ACTIVE') return { ok: true, replayed: true, shift: s.id };
      await t.updateTable('work_shifts').set({ status: 'ACTIVE', presence_verified_at: new Date(), last_activity_at: new Date() }).where('id', '=', s.id).where('status', '=', 'PENDING_PRESENCE').execute();
      return { ok: true, shift: s.id, status: 'ACTIVE', source: src };
    });
  }
  /** WORK_ACTIVITY: percvödrös aktivitás – ugyanarra a percre ismételt esemény nem számol; nem lehet több, mint az eltelt valós idő */
  async activity(charId: string, pl: { minutes?: number; activity?: string; at?: string }, src: 'GAME_BRIDGE' | 'MOCK_ADAPTER') {
    const maxM = await this.c.int('wf_activity_max_min');
    const m = Math.max(1, Math.min(maxM, Math.floor(Number(pl.minutes || 1))));
    return this.c.tx(async (t) => {
      const s = await t.selectFrom('work_shifts as s').innerJoin('employment_contracts as e', 'e.id', 's.contract_id').select(['s.id', 's.started_at', 's.active_minutes', 's.presence_verified_at'])
        .where('e.character_id', '=', charId).where('s.status', '=', 'ACTIVE').where('s.ended_at', 'is', null).forUpdate().executeTakeFirst();
      if (!s) throw conflict('NO_ACTIVE_SHIFT', 'Nincs aktív műszak.');
      const bucket = new Date(Math.floor(Date.now() / 60000) * 60000);
      const ins = await sql`INSERT INTO wf_shift_activity(shift_id, minute_bucket, minutes, source, activity) VALUES (${s.id}, ${bucket}, ${m}, ${src}, ${pl.activity ? String(pl.activity).slice(0, 40) : null}) ON CONFLICT DO NOTHING`.execute(t);
      if (!Number(ins.numAffectedRows)) return { ok: true, replayed: true, activeMinutes: s.active_minutes };
      const elapsed = Math.floor((Date.now() - new Date(s.presence_verified_at || s.started_at).getTime()) / 60000) + 1;
      const next = Math.min(elapsed, Number(s.active_minutes) + m, 960);
      await t.updateTable('work_shifts').set({ active_minutes: next, last_activity_at: new Date() }).where('id', '=', s.id).execute();
      return { ok: true, activeMinutes: next };
    });
  }
  async shiftEnd(u: AuthUser, d: { characterId: string; contract: string }) {
    return this.c.tx(async (t) => {
      const { ct } = await this.contractOf(u, d.characterId, d.contract, t);
      return this.endShiftTx(t, ct.id, 'Műszak vége (dolgozó)');
    });
  }
  async endShiftTx(t: any, contractId: string, why: string) {
    const s = await t.selectFrom('work_shifts').selectAll().where('contract_id', '=', contractId).where('ended_at', 'is', null).forUpdate().executeTakeFirst();
    if (!s) throw conflict('NO_OPEN_SHIFT', 'Nincs nyitott műszak.');
    const status = s.status === 'PENDING_PRESENCE' ? 'VOID' : 'ENDED';
    const minutes = s.requested_via ? Number(s.active_minutes) : Math.max(0, Math.min(960, Math.round((Date.now() - new Date(s.started_at).getTime()) / 60000)));
    await t.updateTable('work_shifts').set({ ended_at: new Date(), status, minutes }).where('id', '=', s.id).execute();
    await t.updateTable('wf_availability').set({ status: 'OFFLINE', updated_at: new Date() }).where('shift_id', '=', s.id).execute();
    return { ok: true, shift: s.id, status, paidMinutes: minutes, note: why };
  }
  /** ütemezett: jelenlét nélküli webes műszak érvénytelen, aktivitás nélküli műszak lezárul (AFK) */
  async sweep() {
    const pres = await this.c.int('wf_presence_timeout_min'), idle = await this.c.int('wf_idle_end_min');
    const voided = await sql`UPDATE work_shifts SET status = 'VOID', ended_at = now(), minutes = 0 WHERE status = 'PENDING_PRESENCE' AND ended_at IS NULL AND started_at < now() - make_interval(mins => ${pres})`.execute(this.db);
    const idleRows = (await sql<any>`SELECT contract_id FROM work_shifts WHERE status = 'ACTIVE' AND ended_at IS NULL AND requested_via IS NOT NULL AND COALESCE(last_activity_at, started_at) < now() - make_interval(mins => ${idle})`.execute(this.db)).rows;
    for (const r of idleRows) await this.c.tx((t) => this.endShiftTx(t, r.contract_id, 'AFK: aktivitás nélkül lezárva')).catch(() => null);
    return { voided: Number(voided.numAffectedRows || 0), idleEnded: idleRows.length };
  }

  // =================== MUNKAVISZONY ===================
  async contractForManager(u: AuthUser, cid: string, ref: string, t: any, roles = ['CEO', 'MANAGER', 'HR']) {
    const ct = await t.selectFrom('employment_contracts').selectAll().where((eb: any) => eb.or([eb(sql`id::text`, '=', String(ref)), eb('public_id', '=', String(ref).toUpperCase())])).forUpdate().executeTakeFirst();
    if (!ct || !ct.business_id) throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen céges munkaszerződés.');
    const m = await this.c.manager(u, cid, ct.business_id, roles, t);
    if (m.c.id === ct.character_id) throw forbidden('SELF', 'A saját munkaszerződésedről nem dönthetsz.');
    return { ct, m };
  }
  async setTerms(u: AuthUser, ref: string, d: { characterId: string; employmentType?: string; weeklyHours?: number; trialDays?: number; commissionBps?: number; position?: string; noticeDays?: number; profession?: string }) {
    return this.c.tx(async (t) => {
      const { ct } = await this.contractForManager(u, d.characterId, ref, t);
      const set: any = {};
      if (d.employmentType) { this.c.assert(['FULL', 'PART', 'CASUAL'].includes(d.employmentType), 'BAD_TYPE', 'Munkaviszony: FULL / PART / CASUAL.'); set.employment_type = d.employmentType; }
      const typ = set.employment_type || ct.employment_type;
      if (d.weeklyHours !== undefined) {
        const lim = typ === 'CASUAL' ? await this.c.int('wf_casual_max_hours') : typ === 'PART' ? await this.c.int('wf_part_time_max_hours') : 60;
        this.c.assert(Number.isInteger(d.weeklyHours) && d.weeklyHours >= 1 && d.weeklyHours <= lim, 'BAD_HOURS', `Heti óraszám 1–${lim}.`); set.weekly_hours = d.weeklyHours;
      }
      if (d.trialDays !== undefined) { this.c.assert(d.trialDays >= 0 && d.trialDays <= 90, 'BAD_TRIAL', 'Próbaidő 0–90 nap.'); set.trial_until = d.trialDays ? new Date(new Date(ct.started_at).getTime() + d.trialDays * 86400000) : null; }
      if (d.commissionBps !== undefined) { this.c.assert(d.commissionBps >= 0 && d.commissionBps <= 5000, 'BAD_COMMISSION', 'Jutalék 0–5000 bp.'); set.commission_bps = d.commissionBps; }
      if (d.position !== undefined) set.position = String(d.position).slice(0, 60);
      if (d.noticeDays !== undefined) { this.c.assert(d.noticeDays >= 0 && d.noticeDays <= 60, 'BAD_NOTICE', 'Felmondási idő 0–60 nap.'); set.notice_days = d.noticeDays; }
      if (d.profession !== undefined) { const p = await this.c.prof(d.profession, t); this.c.assert(p.job_code === ct.job_code, 'PROFESSION_MISMATCH', 'A szakma nem egyezik a munkakörrel.'); set.profession_code = p.code; }
      await t.updateTable('employment_contracts').set(set).where('id', '=', ct.id).execute();
      await this.c.log('wf.contract.terms', u.id, 'contract', ct.public_id, set, t);
      return { ok: true };
    });
  }
  /** felmondás / elbocsátás / próbaidő alatti megszüntetés; eszközök visszavétele; nyitott feladatok megszakítása */
  async terminate(u: AuthUser, ref: string, d: { characterId: string; kind: 'RESIGNATION' | 'DISMISSAL' | 'TRIAL_END' | 'MUTUAL'; reason: string }) {
    const ch = await this.c.myChar(u, d.characterId);
    this.c.assert(d.reason && String(d.reason).trim().length >= 5, 'REASON_REQUIRED', 'Indoklás kötelező (min. 5 karakter).');
    return this.c.tx(async (t) => {
      const ct = await t.selectFrom('employment_contracts').selectAll().where((eb: any) => eb.or([eb(sql`id::text`, '=', String(ref)), eb('public_id', '=', String(ref).toUpperCase())])).forUpdate().executeTakeFirst();
      if (!ct || ct.status !== 'ACTIVE') throw notFound('CONTRACT_NOT_FOUND', 'Nincs ilyen aktív munkaszerződés.');
      if (d.kind === 'RESIGNATION') { if (ct.character_id !== ch.id) throw forbidden('NOT_EMPLOYEE', 'Felmondani csak a munkavállaló tud.'); }
      else { if (!ct.business_id) throw forbidden('NO_PERMISSION', 'Állami munkaviszonyt az intézmény kezel.'); await this.c.manager(u, d.characterId, ct.business_id, ['CEO', 'MANAGER', 'HR'], t); if (ch.id === ct.character_id) throw forbidden('SELF', 'Saját magadat nem bocsáthatod el.'); }
      if (d.kind === 'TRIAL_END' && !(ct.trial_until && new Date(ct.trial_until) > new Date())) throw conflict('TRIAL_OVER', 'A próbaidő már lejárt – rendes megszüntetés szükséges.');
      const immediate = d.kind === 'TRIAL_END' || d.kind === 'MUTUAL' || !ct.notice_days;
      if (!immediate) {
        const until = new Date(Date.now() + ct.notice_days * 86400000);
        await t.updateTable('employment_contracts').set({ notice_until: until, end_kind: d.kind, end_reason: String(d.reason).slice(0, 200) }).where('id', '=', ct.id).execute();
        await this.c.notify(ct.character_id, 'Munkaviszony: felmondási idő indult', `Vége: ${until.toISOString().slice(0, 10)}`);
        return { ok: true, noticeUntil: until };
      }
      return this.endContractTx(t, ct, d.kind, d.reason);
    });
  }
  async endContractTx(t: any, ct: any, kind: string, reason: string) {
    const open = await t.selectFrom('work_shifts').select('id').where('contract_id', '=', ct.id).where('ended_at', 'is', null).executeTakeFirst();
    if (open) await this.endShiftTx(t, ct.id, 'Munkaviszony megszűnése');
    const tasks = await t.selectFrom('wf_tasks').selectAll().where('contract_id', '=', ct.id).where('completed_at', 'is', null).where('state', 'not in', TERMINAL).execute();
    for (const x of tasks) await this.fail(t, x, 'A munkaviszony megszűnt.', 'SYSTEM', null, 'CANCELLED').catch(() => null);
    await this.returnEquipmentTx(t, ct.id);
    await t.updateTable('employment_contracts').set({ status: 'ENDED', ended_at: new Date(), end_kind: kind, end_reason: String(reason).slice(0, 200) }).where('id', '=', ct.id).execute();
    await t.updateTable('wf_availability').set({ status: 'OFFLINE' }).where('character_id', '=', ct.character_id).execute();
    const other = await t.selectFrom('employment_contracts').select('id').where('character_id', '=', ct.character_id).where('status', '=', 'ACTIVE').executeTakeFirst();
    if (!other) await t.updateTable('characters').set({ job: 'Munkanélküli' }).where('id', '=', ct.character_id).execute();
    await this.c.log('wf.contract.end', null, 'contract', ct.public_id, { kind, reason }, t);
    return { ok: true, ended: true, cancelledTasks: tasks.length };
  }
  /** ütemezett: lejárt felmondási idők */
  async noticeSweep() {
    const due = await this.db.selectFrom('employment_contracts').selectAll().where('status', '=', 'ACTIVE').where('notice_until', '<=', new Date()).execute();
    for (const ct of due) await this.c.tx((t) => this.endContractTx(t, ct, ct.end_kind || 'RESIGNATION', ct.end_reason || 'Felmondási idő lejárt')).catch(() => null);
    return { ended: due.length };
  }
  async bonus(u: AuthUser, ref: string, d: { characterId: string; amount: string; reason: string; idempotencyKey: string }) {
    const amt = BigInt(d.amount || '0'); this.c.assert(amt > 0n, 'BAD_AMOUNT', 'Pozitív összeg kell.');
    this.c.assert(d.reason && d.reason.trim().length >= 5, 'REASON_REQUIRED', 'Indoklás kötelező.'); this.c.assert(d.idempotencyKey, 'KEY_REQUIRED', 'idempotencyKey kötelező.');
    return this.c.tx(async (t) => {
      const { ct, m } = await this.contractForManager(u, d.characterId, ref, t, ['CEO', 'MANAGER', 'HR', 'FINANCE']);
      const monthly = ct.pay_type === 'HOURLY' ? BigInt(ct.rate) * BigInt((ct.weekly_hours || 40) * 4) : BigInt(ct.rate) * 100n;
      const cap = (monthly * BigInt(await this.c.int('wf_bonus_max_pct'))) / 100n;
      if (amt > cap) throw bad('BONUS_TOO_HIGH', `A prémium legfeljebb ${cap} NFt lehet (a havi alapbér ${await this.c.int('wf_bonus_max_pct')}%-a).`);
      const key = `wf-bonus:${ct.id}:${d.idempotencyKey}`;
      await this.c.lock(t, key);   // CORE 9.1: párhuzamos azonos kérés ne fusson unique-hibára
      const ex = await t.selectFrom('wf_bonuses').select('public_id').where('idempotency_key', '=', key).executeTakeFirst(); if (ex) return { ok: true, replayed: true, id: ex.public_id };
      const id = await this.c.nextId('PRE', t);
      await t.insertInto('wf_bonuses').values({ public_id: id, contract_id: ct.id, amount: amt.toString(), reason: d.reason.trim().slice(0, 300), created_by_character_id: m.c.id, idempotency_key: key }).execute();
      await this.c.log('wf.bonus', u.id, 'contract', ct.public_id, { amount: amt.toString(), reason: d.reason }, t);
      return { ok: true, id };
    });
  }
  async leaveRequest(u: AuthUser, ref: string, d: { characterId: string; from: string; to: string }) {
    return this.c.tx(async (t) => {
      const { ct } = await this.contractOf(u, d.characterId, ref, t);
      const f = new Date(d.from + 'T00:00:00Z'), to = new Date(d.to + 'T00:00:00Z');
      this.c.assert(!isNaN(+f) && !isNaN(+to) && to >= f, 'BAD_DATES', 'Érvénytelen dátum.');
      const days = Math.round((+to - +f) / 86400000) + 1; this.c.assert(days <= 30, 'TOO_LONG', 'Egyszerre legfeljebb 30 nap.');
      const used = Number((await sql<any>`SELECT COALESCE(sum(days),0)::int n FROM wf_leave WHERE contract_id = ${ct.id} AND status IN ('REQUESTED','APPROVED') AND date_part('year', from_date) = date_part('year', ${f}::date)`.execute(t)).rows[0].n);
      if (used + days > ct.leave_days_year) throw conflict('NO_LEAVE_LEFT', `Nincs elég szabadság (${ct.leave_days_year - used} nap maradt).`);
      const id = await this.c.nextId('SZAB', t);
      await t.insertInto('wf_leave').values({ public_id: id, contract_id: ct.id, from_date: d.from, to_date: d.to, days }).execute();
      return { ok: true, id, days };
    });
  }
  async leaveDecide(u: AuthUser, id: string, d: { characterId: string; approve: boolean }) {
    return this.c.tx(async (t) => {
      const l = await t.selectFrom('wf_leave').selectAll().where('public_id', '=', String(id).toUpperCase()).forUpdate().executeTakeFirst();
      if (!l || l.status !== 'REQUESTED') throw notFound('LEAVE_NOT_FOUND', 'Nincs ilyen függő szabadságkérelem.');
      const { m } = await this.contractForManager(u, d.characterId, l.contract_id, t, ['CEO', 'MANAGER', 'HR']);
      await t.updateTable('wf_leave').set({ status: d.approve ? 'APPROVED' : 'REJECTED', decided_by_character_id: m.c.id }).where('id', '=', l.id).execute();
      return { ok: true };
    });
  }
  async review(u: AuthUser, ref: string, d: { characterId: string; period: string; score: number; text: string }) {
    this.c.assert(Number.isInteger(d.score) && d.score >= 1 && d.score <= 5, 'BAD_SCORE', 'Értékelés 1–5.');
    this.c.assert(/^\d{4}-\d{2}$/.test(String(d.period || '')), 'BAD_PERIOD', 'Időszak formátuma: ÉÉÉÉ-HH.');
    this.c.assert(d.text && d.text.trim().length >= 10, 'TEXT_REQUIRED', 'Szöveges értékelés (min. 10 karakter).');
    return this.c.tx(async (t) => {
      const { ct, m } = await this.contractForManager(u, d.characterId, ref, t, ['CEO', 'MANAGER', 'HR', 'OPERATIONS']);
      try { await t.insertInto('wf_reviews').values({ contract_id: ct.id, reviewer_character_id: m.c.id, period: d.period, score: d.score, text: d.text.trim().slice(0, 1000) }).execute(); }
      catch (e: any) { if (e?.code === '23505') throw conflict('ALREADY_REVIEWED', 'Erre az időszakra már van értékelés.'); throw e; }
      await this.c.notify(ct.character_id, 'Munkahelyi értékelés érkezett', `${d.period}: ${d.score}/5`);
      return { ok: true };
    });
  }
  /** munkaruha / munkaeszköz (a cég készletéből valódi tárgy) vagy szolgálati jármű (céges flotta) kiadása */
  async issue(u: AuthUser, ref: string, d: { characterId: string; kind: 'UNIFORM' | 'TOOL' | 'VEHICLE'; item?: string; siteId?: string; plate?: string }) {
    return this.c.tx(async (t) => {
      const { ct } = await this.contractForManager(u, d.characterId, ref, t, ['CEO', 'MANAGER', 'HR', 'OPERATIONS']);
      if (ct.status !== 'ACTIVE') throw conflict('CONTRACT_ENDED', 'A szerződés nem aktív.');
      if (d.kind === 'VEHICLE') {
        const v = await t.selectFrom('vehicles').selectAll().where('plate', '=', String(d.plate || '').toUpperCase()).forUpdate().executeTakeFirst();
        if (!v || v.owner_business_id !== ct.business_id) throw bad('NOT_FLEET', 'Ez a jármű nem a cég flottájának tagja.');
        try { await t.insertInto('wf_equipment').values({ contract_id: ct.id, kind: 'VEHICLE', vehicle_id: v.id }).execute(); }
        catch (e: any) { if (e?.code === '23505') throw conflict('VEHICLE_IN_USE', 'A jármű már ki van adva.'); throw e; }
        await t.updateTable('vehicles').set({ holder_character_id: ct.character_id }).where('id', '=', v.id).execute();
        return { ok: true, vehicle: v.plate };
      }
      const site = await this.c.b.site(String(d.siteId || ''), t); if (site.business_id !== ct.business_id) throw bad('NOT_OWN_SITE', 'Nem a cég telephelye.');
      const item = String(d.item || '').toUpperCase();
      await this.c.b.takeStock(t, site.id, item, 1n, { reason: 'WORK_ISSUE', ref: ['contract', ct.public_id], actor: u.id });
      const g = await this.c.k.give(t, ct.character_id, item, 1);
      await t.insertInto('wf_equipment').values({ contract_id: ct.id, kind: d.kind, item_instance_id: g.ids[0] }).execute();
      await this.c.k.itemEvent(t, { key: `wf-issue:${ct.id}:${g.ids[0]}`, kind: 'WORK_ISSUE', code: item, toInstanceId: g.ids[0], to: g.container, qty: 1, userId: u.id });
      return { ok: true, item, instance: g.ids[0] };
    });
  }
  /** visszavétel: a kiadott tárgy visszakerül a cég első telephelyére (ha a dolgozónál van), a jármű leadva */
  async returnEquipmentTx(t: any, contractId: string) {
    const rows = await t.selectFrom('wf_equipment').selectAll().where('contract_id', '=', contractId).where('returned_at', 'is', null).execute();
    const ct = await t.selectFrom('employment_contracts').select(['business_id', 'character_id']).where('id', '=', contractId).executeTakeFirst();
    for (const r of rows) {
      if (r.vehicle_id) await t.updateTable('vehicles').set({ holder_character_id: null }).where('id', '=', r.vehicle_id).execute();
      if (r.item_instance_id) {
        const inst = await t.selectFrom('item_instances').selectAll().where('id', '=', r.item_instance_id).forUpdate().executeTakeFirst();
        const site = ct?.business_id ? await t.selectFrom('business_sites').select('id').where('business_id', '=', ct.business_id).where('active', '=', true).orderBy('created_at').executeTakeFirst() : null;
        if (inst && site) {
          await t.deleteFrom('item_instances').where('id', '=', inst.id).execute();
          await this.c.b.addStock(t, site.id, inst.item_code, BigInt(inst.quantity), { reason: 'WORK_RETURN', ref: ['contract', contractId], skipCapacity: true });
          await this.c.k.itemEvent(t, { key: `wf-return:${r.id}`, kind: 'WORK_RETURN', code: inst.item_code, instanceId: inst.id, from: inst.container_id, qty: inst.quantity });
        }
      }
      await t.updateTable('wf_equipment').set({ returned_at: new Date() }).where('id', '=', r.id).execute();
    }
    return rows.length;
  }

  /** CORE 9.0 bérszámfejtési kiegészítés: igazolt feladatok (darabbér / jutalék), prémium, fizetett szabadság (JobsService.runPayroll hívja) */
  async payrollExtras(t: any, contractIds: string[]) {
    if (!contractIds.length) return [] as any[];
    const out: any[] = [];
    const cts = new Map<string, any>((await t.selectFrom('employment_contracts').selectAll().where('id', 'in', contractIds).execute()).map((c: any) => [c.id, c]));
    const tasks = await t.selectFrom('wf_tasks').select(['id', 'contract_id', 'units', 'value', 'payload']).where('contract_id', 'in', contractIds).where('state', '=', 'VERIFIED').where('payslip_id', 'is', null).forUpdate().execute();
    for (const x of tasks) {
      const ct = cts.get(x.contract_id); const reward = (x.payload || {}).reward;
      let g = 0n;
      if (reward === 'PIECE' && ct.pay_type === 'PIECE') g = BigInt(ct.rate) * BigInt(x.units || 0);
      if (ct.commission_bps > 0 && BigInt(x.value) > 0n) g += (BigInt(x.value) * BigInt(ct.commission_bps)) / 10000n;
      out.push({ contract: x.contract_id, kind: 'TASK', id: x.id, gross: g, units: reward === 'PIECE' ? x.units : 0 });
    }
    for (const b of await t.selectFrom('wf_bonuses').select(['id', 'contract_id', 'amount']).where('contract_id', 'in', contractIds).where('payslip_id', 'is', null).forUpdate().execute())
      out.push({ contract: b.contract_id, kind: 'BONUS', id: b.id, gross: BigInt(b.amount), units: 0 });
    for (const l of await t.selectFrom('wf_leave').select(['id', 'contract_id', 'days']).where('contract_id', 'in', contractIds).where('status', '=', 'APPROVED').where('paid', '=', false).where('from_date', '<=', sql`CURRENT_DATE`).forUpdate().execute()) {
      const ct = cts.get(l.contract_id);
      const hoursPerDay = ct.employment_type === 'CASUAL' ? 0 : (ct.weekly_hours || 40) / 5;
      const g = ct.pay_type === 'HOURLY' ? (BigInt(ct.rate) * BigInt(Math.round(hoursPerDay * 60)) * BigInt(l.days)) / 60n : 0n;   // darabbéres / alkalmi: fizetetlen
      out.push({ contract: l.contract_id, kind: 'LEAVE', id: l.id, gross: g, units: 0 });
    }
    return out;
  }
  async markPaid(t: any, items: any[], contractId: string, payslipId: string) {
    const ids = (k: string) => items.filter((x) => x.contract === contractId && x.kind === k).map((x) => x.id);
    if (ids('TASK').length) await t.updateTable('wf_tasks').set({ payslip_id: payslipId }).where('id', 'in', ids('TASK')).execute();
    if (ids('BONUS').length) await t.updateTable('wf_bonuses').set({ payslip_id: payslipId }).where('id', 'in', ids('BONUS')).execute();
    if (ids('LEAVE').length) await t.updateTable('wf_leave').set({ paid: true, payslip_id: payslipId }).where('id', 'in', ids('LEAVE')).execute();
  }

  /** Munkahelyem 2.0: szerződések, műszakok, feladatok, kereset, értékelések, bizonyítványok, szabadság, eszközök */
  async my(u: AuthUser, cid: string) {
    const ch = await this.c.myChar(u, cid);
    const contracts = (await sql<any>`SELECT e.public_id, e.job_code, j.name AS job_name, e.profession_code, p.name AS profession, p.module_id, e.employment_type, e.weekly_hours, e.trial_until, e.commission_bps, e.notice_until, e.position,
        e.pay_type, e.rate::text, e.level, e.status, e.started_at, e.ended_at, e.end_kind, e.leave_days_year, COALESCE(b.name, i.name, 'Magyar Állam') AS employer, b.public_id AS business_id,
        (SELECT row_to_json(s) FROM (SELECT id, status, started_at, active_minutes, presence_verified_at FROM work_shifts WHERE contract_id = e.id AND ended_at IS NULL) s) AS open_shift,
        (SELECT round(avg(score)::numeric, 2) FROM wf_reviews WHERE contract_id = e.id) AS review_avg
      FROM employment_contracts e JOIN job_types j ON j.code = e.job_code LEFT JOIN wf_professions p ON p.code = e.profession_code LEFT JOIN businesses b ON b.id = e.business_id LEFT JOIN institutions i ON i.id = e.institution_id
      WHERE e.character_id = ${ch.id} ORDER BY e.status, e.started_at DESC LIMIT 20`.execute(this.db)).rows;
    const earnings = (await sql<any>`SELECT date_trunc('day', s.created_at)::date::text AS day, sum(s.gross)::text gross, sum(s.net)::text net FROM payslips s WHERE s.character_id = ${ch.id} GROUP BY 1 ORDER BY 1 DESC LIMIT 30`.execute(this.db)).rows;
    const reviews = (await sql<any>`SELECT r.period, r.score, r.text, r.created_at, e.public_id AS contract FROM wf_reviews r JOIN employment_contracts e ON e.id = r.contract_id WHERE e.character_id = ${ch.id} ORDER BY r.created_at DESC LIMIT 20`.execute(this.db)).rows;
    const certs = (await sql<any>`SELECT c.public_id, c.course_code, co.name, c.status, c.issued_at, c.expires_at, co.grants_license FROM certificates c JOIN courses co ON co.code = c.course_code WHERE c.character_id = ${ch.id} ORDER BY c.issued_at DESC`.execute(this.db)).rows;
    const licenses = (await this.db.selectFrom('character_licenses').select(['type', 'status']).where('character_id', '=', ch.id).execute());
    const leave = (await sql<any>`SELECT l.public_id, l.from_date::text, l.to_date::text, l.days, l.status, e.public_id AS contract FROM wf_leave l JOIN employment_contracts e ON e.id = l.contract_id WHERE e.character_id = ${ch.id} ORDER BY l.created_at DESC LIMIT 20`.execute(this.db)).rows;
    const equipment = (await sql<any>`SELECT q.kind, q.issued_at, q.returned_at, i.item_code, v.plate FROM wf_equipment q JOIN employment_contracts e ON e.id = q.contract_id LEFT JOIN item_instances i ON i.id = q.item_instance_id LEFT JOIN vehicles v ON v.id = q.vehicle_id WHERE e.character_id = ${ch.id} AND q.returned_at IS NULL`.execute(this.db)).rows;
    const ratings = (await sql<any>`SELECT round(avg(r.score)::numeric, 2) avg, count(*)::int n FROM wf_ratings r JOIN wf_tasks x ON x.id = r.task_id WHERE x.assignee_character_id = ${ch.id}`.execute(this.db)).rows[0];
    return { contracts, earnings, reviews, certificates: certs, licenses, leave, equipment, ratings, tasks: (await this.mine(u, cid)).items };
  }
}
