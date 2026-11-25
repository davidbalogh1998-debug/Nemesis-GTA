import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { config } from '../config/config';
import { bad, notFound } from './errors';
import { AuditService } from './audit.service';

/**
 * Tulajdonos által szabályozható gazdasági beállítások.
 * Az érték az adatbázisban él (economy_settings); ha még nincs sor, a környezeti/alapértelmezett érték érvényes.
 * Minden módosítás indoklással és időbélyeggel az economy_settings_history (csak bővíthető) táblába kerül.
 */
type Def = { label: string; group: string; kind: 'int' | 'json'; min?: number; max?: number; unit?: string; def: () => any; help?: string };
const n = (v: bigint | number) => Number(v);
export const SETTINGS: Record<string, Def> = {
  starting_cash:          { group: 'Induló támogatás', label: 'Induló készpénz', kind: 'int', min: 0, max: 100_000_000, unit: 'NFt', def: () => n(config.economy.startingCash) },
  starting_bank:          { group: 'Induló támogatás', label: 'Induló bankszámla-egyenleg', kind: 'int', min: 0, max: 1_000_000_000, unit: 'NFt', def: () => n(config.economy.startingBank) },
  mint_limit_per_op:      { group: 'Pénzkibocsátás', label: 'Egy kibocsátás felső határa', kind: 'int', min: 1, max: 1e15, unit: 'NFt', def: () => 100_000_000_000 },
  mint_limit_daily:       { group: 'Pénzkibocsátás', label: 'Napi kibocsátási keret', kind: 'int', min: 1, max: 1e15, unit: 'NFt', def: () => 500_000_000_000 },
  base_rate_bps:          { group: 'Kamatok', label: 'Jegybanki alapkamat', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 650, help: '100 bp = 1%' },
  savings_rate_bps:       { group: 'Kamatok', label: 'Megtakarítási kamat (éves)', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => config.economy.savingsRateBps },
  transfer_tax_bps:       { group: 'Adók és díjak', label: 'Átutalási illeték', kind: 'int', min: 0, max: 2000, unit: 'bp', def: () => config.economy.transferTaxBps },
  marketplace_fee_bps:    { group: 'Adók és díjak', label: 'Piactéri tranzakciós díj (eladót terheli)', kind: 'int', min: 0, max: 3000, unit: 'bp', def: () => 200 },
  property_tax_bps:       { group: 'Adók és díjak', label: 'Ingatlanadó (éves, értékarányos)', kind: 'int', min: 0, max: 2000, unit: 'bp', def: () => 50 },
  vehicle_tax_bps:        { group: 'Adók és díjak', label: 'Gépjárműadó (éves, értékarányos)', kind: 'int', min: 0, max: 2000, unit: 'bp', def: () => 100 },
  business_tax_bps:       { group: 'Adók és díjak', label: 'Társasági adó', kind: 'int', min: 0, max: 5000, unit: 'bp', def: () => 900 },
  vehicle_insurance_daily:{ group: 'Adók és díjak', label: 'Kötelező biztosítás napidíja', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 1500 },
  min_wage_hourly:        { group: 'Munka', label: 'Minimálbér (óradíj)', kind: 'int', min: 0, max: 1_000_000, unit: 'NFt', def: () => 1800 },
  job_salaries:           { group: 'Munka', label: 'Munkakörök órabére', kind: 'json', def: () => ({ 'Rendőr': 3200, 'Mentőtiszt': 3100, 'Taxisofőr': 2200, 'Szerelő': 2600, 'Futár': 2000, 'Bolti eladó': 1900 }) },
  state_aid_monthly:      { group: 'Állami támogatások', label: 'Havi szociális támogatás munkanélkülieknek', kind: 'int', min: 0, max: 10_000_000, unit: 'NFt', def: () => 0 },
  max_single_transfer:    { group: 'Kereskedelmi szabályok', label: 'Egy átutalás felső határa', kind: 'int', min: 1, max: 1e15, unit: 'NFt', def: () => n(config.economy.maxSingleTransfer) },
  market_max_active_listings: { group: 'Kereskedelmi szabályok', label: 'Aktív hirdetések száma karakterenként', kind: 'int', min: 1, max: 500, def: () => 20 },
  market_max_price_multiplier:{ group: 'Kereskedelmi szabályok', label: 'Hirdetési ár felső határa (katalógusár ×)', kind: 'int', min: 1, max: 1000, def: () => 20 },
  market_min_price_percent:   { group: 'Kereskedelmi szabályok', label: 'Hirdetési ár alsó határa (katalógusár %)', kind: 'int', min: 0, max: 100, def: () => 0, help: 'Pénzmosás elleni küszöb; 0 = nincs' },
  suspicious_transfer_threshold: { group: 'Kereskedelmi szabályok', label: 'Gyanús tranzakció küszöb', kind: 'int', min: 1, max: 1e15, unit: 'NFt', def: () => 50_000_000 },
};

@Injectable()
export class SettingsService {
  private cache: { at: number; map: Map<string, any> } | null = null;
  constructor(private dbs: DbService, private audit: AuditService) {}

  private async load() {
    if (this.cache && Date.now() - this.cache.at < 5000) return this.cache.map;
    const rows = await this.dbs.db.selectFrom('economy_settings').select(['key', 'value']).execute();
    const map = new Map(rows.map((r) => [r.key, r.value]));
    this.cache = { at: Date.now(), map };
    return map;
  }
  invalidate() { this.cache = null; }

  async get<T = any>(key: keyof typeof SETTINGS | string): Promise<T> {
    const d = SETTINGS[key]; if (!d) throw new Error(`Ismeretlen beállítás: ${key}`);
    const m = await this.load();
    return (m.has(key) ? m.get(key) : d.def()) as T;
  }
  async int(key: string): Promise<number> { return Number(await this.get(key)); }
  async big(key: string): Promise<bigint> { return BigInt(Math.trunc(Number(await this.get(key)))); }

  async all() {
    const m = await this.load();
    const rows = await this.dbs.db.selectFrom('economy_settings').select(['key', 'updated_at', 'updated_by']).execute();
    const meta = new Map(rows.map((r) => [r.key, r]));
    return Object.entries(SETTINGS).map(([key, d]) => ({ key, group: d.group, label: d.label, kind: d.kind, unit: d.unit || null, min: d.min ?? null, max: d.max ?? null, help: d.help || null,
      value: m.has(key) ? m.get(key) : d.def(), isDefault: !m.has(key), updatedAt: meta.get(key)?.updated_at || null }));
  }

  async set(actorId: string, key: string, value: any, reason: string) {
    const d = SETTINGS[key]; if (!d) throw notFound('SETTING_NOT_FOUND', 'Nincs ilyen beállítás.');
    if (!reason || reason.trim().length < 3) throw bad('REASON_REQUIRED', 'A módosítás indoklása kötelező.');
    if (d.kind === 'int') {
      if (typeof value === 'string' && /^-?\d+$/.test(value)) value = Number(value);
      if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw bad('BAD_VALUE', 'Egész számot adj meg.');
      if ((d.min !== undefined && value < d.min) || (d.max !== undefined && value > d.max)) throw bad('OUT_OF_RANGE', `Az érték ${d.min} és ${d.max} között lehet.`);
    } else {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) throw bad('BAD_VALUE', 'Objektumot adj meg.');
      for (const [k, v] of Object.entries(value)) if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || k.length > 60) throw bad('BAD_VALUE', 'Minden munkakörhöz nemnegatív egész órabért adj meg.');
    }
    const old = await this.get(key);
    await this.dbs.tx(async (t) => {
      await t.insertInto('economy_settings').values({ key, value: JSON.stringify(value), updated_by: actorId })
        .onConflict((oc) => oc.column('key').doUpdateSet({ value: JSON.stringify(value), updated_by: actorId, updated_at: new Date() })).execute();
      await t.insertInto('economy_settings_history').values({ key, old_value: JSON.stringify(old), new_value: JSON.stringify(value), reason: reason.trim(), actor_user_id: actorId }).execute();
      await this.audit.log('settings.update', { actor: actorId, targetType: 'setting', targetId: key, data: { old, new: value, reason } }, t);
    });
    this.invalidate();
    return { key, value };
  }

  history(key?: string, limit = 100) {
    let q = this.dbs.db.selectFrom('economy_settings_history as h').innerJoin('users as u', 'u.id', 'h.actor_user_id')
      .select(['h.id', 'h.key', 'h.old_value', 'h.new_value', 'h.reason', 'h.created_at', 'u.username']).orderBy('h.id', 'desc').limit(Math.min(limit, 500));
    if (key) q = q.where('h.key', '=', key);
    return q.execute();
  }
}
