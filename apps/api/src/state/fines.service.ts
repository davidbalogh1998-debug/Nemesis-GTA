import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { StateCore } from './core';
import { AuthUser } from '../common/auth.decorators';

/**
 * CORE 4.1 – lejárt bírságok konfigurálható kezelése.
 *  - fines_overdue_enabled (alap 0): a határidőn túli UNPAID bírság OVERDUE lesz, és egyszeri késedelmi pótlékot kap (fine_late_surcharge_bps).
 *  - fines_auto_collect_enabled (alap 0 = KI): a türelmi idő után a rendszer a karakter bankszámlájáról beszedi (csak teljes fedezet esetén).
 * Az előnézet semmit nem módosít. Minden futás a fine_overdue_runs táblába, minden pótlék / beszedés az audit-naplóba kerül.
 * Egy bírságra a pótlék csak egyszer, a beszedés idempotens kulccsal (fine-pay:<id>) történik – a kézi befizetéssel sem ütközhet.
 */
@Injectable()
export class FinesService {
  constructor(private k: StateCore) {}
  private get db() { return this.k.db; }

  private async cfg() {
    return { overdue: (await this.k.int('fines_overdue_enabled')) === 1, collect: (await this.k.int('fines_auto_collect_enabled')) === 1,
      bps: await this.k.int('fine_late_surcharge_bps'), grace: await this.k.int('fine_collect_grace_days') };
  }

  /** Mi történne most (semmit nem módosít). */
  async preview() {
    const c = await this.cfg();
    const rows = (await sql<any>`SELECT f.id, f.public_id, f.status, f.amount::text, f.late_fee::text, f.due_at, f.overdue_at, ch.public_id AS character, ch.last_name || ' ' || ch.first_name AS name,
        COALESCE((SELECT balance FROM ledger_accounts a WHERE a.owner_id = f.character_id AND a.kind = 'CHECKING'), 0)::text AS balance
      FROM fines f JOIN characters ch ON ch.id = f.character_id WHERE f.status IN ('UNPAID','OVERDUE') AND f.due_at < now() ORDER BY f.due_at LIMIT 500`.execute(this.db)).rows;
    const items = rows.map((f: any) => {
      const fee = f.status === 'UNPAID' ? (BigInt(f.amount) * BigInt(c.bps)) / 10000n : BigInt(f.late_fee);
      const total = BigInt(f.amount) + fee;
      const overdueSince = f.overdue_at ? new Date(f.overdue_at) : null;
      const graceOver = !!overdueSince && Date.now() - overdueSince.getTime() >= c.grace * 86400000;
      let action = 'NONE';
      if (f.status === 'UNPAID') action = c.overdue ? 'MARK_OVERDUE' : 'NONE (fines_overdue_enabled = 0)';
      else if (!c.collect) action = 'NONE (fines_auto_collect_enabled = 0)';
      else if (!graceOver) action = 'WAIT_GRACE';
      else action = BigInt(f.balance) >= total ? 'COLLECT' : 'INSUFFICIENT_FUNDS';
      return { publicId: f.public_id, character: f.character, name: f.name, status: f.status, amount: f.amount, lateFee: fee.toString(), total: total.toString(), dueAt: f.due_at, overdueAt: f.overdue_at, action };
    });
    return { config: c, items, summary: { total: items.length, markOverdue: items.filter((x) => x.action === 'MARK_OVERDUE').length, collect: items.filter((x) => x.action === 'COLLECT').length,
      insufficient: items.filter((x) => x.action === 'INSUFFICIENT_FUNDS').length } };
  }

  /** Végrehajtás (kézi: Owner indoklással; ütemezett: napi esemény). A kapcsolók szerint jár el. */
  async run(mode: 'RUN' | 'SCHEDULED', actor: AuthUser | null, reason: string | null) {
    const c = await this.cfg();
    const out = { marked: 0, collected: 0, collectedAmount: 0n, skipped: 0, details: [] as any[] };
    if (c.overdue) {
      const ids = (await this.db.selectFrom('fines').select('id').where('status', '=', 'UNPAID').where('due_at', '<', new Date()).limit(1000).execute()).map((x: any) => x.id);
      for (const id of ids) {
        await this.k.tx(async (t) => {
          const f = await t.selectFrom('fines').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
          if (!f || f.status !== 'UNPAID' || new Date(f.due_at) >= new Date()) return;
          const fee = (BigInt(f.amount) * BigInt(c.bps)) / 10000n;
          await t.updateTable('fines').set({ status: 'OVERDUE', late_fee: fee.toString(), overdue_at: new Date() }).where('id', '=', f.id).execute();
          await this.k.audit.log('gov.fine.overdue', { actor: actor?.id ?? null, targetType: 'fine', targetId: f.public_id, data: { lateFee: fee.toString(), bps: c.bps, mode } }, t);
          out.marked++; out.details.push({ fine: f.public_id, action: 'MARK_OVERDUE', lateFee: fee.toString() });
        });
      }
    }
    if (c.collect) {
      const ids = (await this.db.selectFrom('fines').select('id').where('status', '=', 'OVERDUE').where('overdue_at', '<=', new Date(Date.now() - c.grace * 86400000)).limit(1000).execute()).map((x: any) => x.id);
      for (const id of ids) {
        await this.k.tx(async (t) => {
          const f = await t.selectFrom('fines').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
          if (!f || f.status !== 'OVERDUE') return;
          const total = BigInt(f.amount) + BigInt(f.late_fee);
          const acc = await this.k.charAccount(t, f.character_id, 'CHECKING');
          const bal = BigInt((await sql<any>`SELECT balance FROM ledger_accounts WHERE id = ${acc.id} FOR UPDATE`.execute(t)).rows[0].balance);
          if (bal < total) { out.skipped++; out.details.push({ fine: f.public_id, action: 'INSUFFICIENT_FUNDS' }); return; }
          const tre = await this.k.sys('TREASURY', t);
          const e = await this.k.post({ idempotencyKey: `fine-pay:${f.id}`, type: 'FINE', reason: `Lejárt bírság automatikus behajtása – ${f.public_id}`, metadata: { fine: f.public_id, automatic: true, lateFee: String(f.late_fee) },
            lines: [{ accountId: acc.id, amount: -total }, { accountId: tre.id, amount: total }] }, t);
          await t.updateTable('fines').set({ status: 'PAID', paid_at: new Date(), paid_entry_id: e.id, collected_automatically: true }).where('id', '=', f.id).execute();
          await t.updateTable('enforcements').set({ status: 'COMPLETED', entry_id: e.id, updated_at: new Date() }).where('fine_id', '=', f.id).where('status', 'in', ['PENDING', 'IN_PROGRESS']).execute();
          await this.k.audit.log('gov.fine.auto_collect', { actor: actor?.id ?? null, targetType: 'fine', targetId: f.public_id, data: { total: total.toString(), entry: e.id, mode } }, t);
          out.collected++; out.collectedAmount += total; out.details.push({ fine: f.public_id, action: 'COLLECTED', total: total.toString() });
        });
      }
    }
    await this.db.insertInto('fine_overdue_runs').values({ mode, actor_user_id: actor?.id ?? null, reason, marked: out.marked, collected: out.collected, collected_amount: out.collectedAmount.toString(),
      skipped: out.skipped, details: JSON.stringify(out.details.slice(0, 500)) }).execute();
    if (mode === 'RUN') await this.k.audit.log('gov.fine.overdue_run', { actor: actor?.id ?? null, targetType: 'fines', targetId: 'overdue', data: { reason, marked: out.marked, collected: out.collected, skipped: out.skipped } });
    return { config: c, marked: out.marked, collected: out.collected, collectedAmount: out.collectedAmount.toString(), skipped: out.skipped, details: out.details };
  }
  async runs() { return { items: await this.db.selectFrom('fine_overdue_runs').selectAll().orderBy('id', 'desc').limit(50).execute() }; }
}
