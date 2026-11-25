/** Egységtesztek (adatbázis nélkül): értékszámítás, jogosultsági invariánsok, főkönyvi hash, beállítás-definíciók. */
process.env.NODE_ENV = 'test';
import { AssetsCore } from '../src/assets/core.service';
import { ROLE_PERMISSIONS, PLAYER_PERMS, can } from '../src/common/roles';
import { LedgerService } from '../src/economy/ledger.service';
import { SETTINGS } from '../src/common/settings.service';
import { parseAmount } from '../src/common/util';

describe('egységtesztek', () => {
  const core = Object.create(AssetsCore.prototype) as AssetsCore;
  it('jármű piaci értéke: állapot és futásteljesítmény szerint csökken, min. 30%', () => {
    expect(core.vehicleValue(10_000_000n, 100, 0n)).toBe(10_000_000n);
    expect(core.vehicleValue(10_000_000n, 50, 0n)).toBe(5_000_000n);
    expect(core.vehicleValue(10_000_000n, 100, 30_000n)).toBe(9_000_000n);
    expect(core.vehicleValue(10_000_000n, 100, 10_000_000n)).toBe(3_000_000n);
  });
  it('játékos szerepkör nem kap személyzeti jogot; minden személyzeti jog szigorúan a játékosi felett', () => {
    expect(ROLE_PERMISSIONS.PLAYER).toEqual(expect.arrayContaining(['assets.own', 'economy.use']));
    for (const p of ['economy.mint', 'settings.edit', 'map.edit', 'players.dossier', 'economy.grant'] as const) { expect(can('PLAYER', p)).toBe(false); expect(can('APPLICANT', p)).toBe(false); }
    expect(can('ADMIN', 'settings.edit')).toBe(false); expect(can('ADMIN', 'economy.mint')).toBe(false);
    expect(can('OWNER', 'settings.edit')).toBe(true);
    expect(PLAYER_PERMS).not.toContain('economy.read_all');
  });
  it('főkönyvi hash determinisztikus és sorrendfüggetlen a sorokra', () => {
    const e = { id: 'x', key: 'k', type: 'TRANSFER', reason: 'r', createdAt: new Date(0), lines: [{ accountId: 'a', amount: -5n }, { accountId: 'b', amount: 5n }] };
    const h1 = LedgerService.canonical(e, 'p'); const h2 = LedgerService.canonical({ ...e, lines: [...e.lines].reverse() }, 'p');
    expect(h1).toBe(h2); expect(LedgerService.canonical({ ...e, reason: 'r2' }, 'p')).not.toBe(h1);
  });
  it('összegbeolvasás csak pozitív egészet fogad el', () => {
    expect(parseAmount('100')).toBe(100n); expect(parseAmount('-1')).toBeNull(); expect(parseAmount('1.5')).toBeNull(); expect(parseAmount(0)).toBeNull(); expect(parseAmount('0100')).toBeNull();
  });
  it('minden beállításnak van csoportja, címkéje és érvényes alapértéke', () => {
    for (const [k, d] of Object.entries(SETTINGS)) {
      expect(d.label.length).toBeGreaterThan(3); const v = d.def();
      if (d.kind === 'int') { expect(Number.isSafeInteger(v)).toBe(true); if (d.min !== undefined) expect(v).toBeGreaterThanOrEqual(d.min); if (d.max !== undefined) expect(v).toBeLessThanOrEqual(d.max); }
      else expect(typeof v).toBe('object');
      expect(k).toMatch(/^[a-z_]+$/);
    }
  });
});
