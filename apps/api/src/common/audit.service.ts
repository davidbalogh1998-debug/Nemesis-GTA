import { Injectable } from '@nestjs/common';
import { DbService, Tx } from '../db/db.service';
@Injectable()
export class AuditService {
  constructor(private dbs: DbService) {}
  log(action: string, o: { actor?: string | null; targetType?: string; targetId?: string; data?: unknown; ip?: string }, trx?: Tx) {
    return (trx || this.dbs.db).insertInto('audit_log').values({
      actor_user_id: o.actor || null, action, target_type: o.targetType || null, target_id: o.targetId || null,
      data: JSON.stringify(o.data ?? {}, (_, v) => (typeof v === 'bigint' ? v.toString() : v)), ip: o.ip || null,
    }).execute();
  }
}
