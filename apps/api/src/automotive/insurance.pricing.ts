/**
 * CORE 10.1 – értékarányos gépjármű-biztosítás.
 *
 * KGFB (kötelező felelősségbiztosítás): kategóriánkénti alapdíj + a jármű értékének kis éves hányada, bonus-malus szorzóval.
 * Casco: a jármű értékének kategóriánkénti éves díjtétele, csomagszorzóval és bonus-malus szorzóval; önrész csomagonként.
 *
 * Elszámolási idő: a biztosítás VALÓS naptári napra szól (a `insured_until` / `casco_until` dátum). A NEMESIS játékideje (TimeService)
 * a valós időt követi – nincs gyorsított játékóra –, így 1 biztosítási nap = 1 valós nap. A gazdasági szimulátor gyorsított,
 * de a díjat ott is naptári napra számolja (a szimulált napok a `days` paraméterrel kerülnek levonásra).
 */
export type InsKind = 'KGFB' | 'CASCO';
export interface InsParams {
  kgfbBaseDaily: Record<string, number>;     // NFt/nap kategóriánként
  kgfbValueBpsYear: number;                   // a jármű értékének éves hányada (bps)
  cascoRateBpsYear: Record<string, number>;   // casco: értékarányos éves díjtétel kategóriánként (bps)
  cascoPackages: Record<string, { rateMul: number; deductibleBps: number; hu: string }>;
  bonusMalus: number[];                       // index = kárszám az elmúlt 365 napban (az utolsó elem a plafon)
  minDaily: number; maxDailyKgfb: number;
}
export const DEFAULT_INS: InsParams = {
  kgfbBaseDaily: { CIVIL: 160, MOTOR: 110, TAXI: 320, HASZON: 240, FURGON: 240, KAMION: 480, BUSZ: 560, MEZOGAZDASAGI: 140, EPITOIPARI: 300, KOZUT: 260, RENDOR: 0, MENTO: 0, TUZOLTO: 0 },
  kgfbValueBpsYear: 150,
  cascoRateBpsYear: { CIVIL: 1200, MOTOR: 1800, TAXI: 1600, HASZON: 1300, FURGON: 1300, KAMION: 1100, BUSZ: 1000, MEZOGAZDASAGI: 900, EPITOIPARI: 1000, KOZUT: 1000, RENDOR: 0, MENTO: 0, TUZOLTO: 0 },
  cascoPackages: { ALAP: { rateMul: 1, deductibleBps: 1000, hu: 'Alap (10% önrész)' }, KEDVEZMENYES: { rateMul: 0.7, deductibleBps: 2500, hu: 'Kedvezményes (25% önrész)' }, TELJES: { rateMul: 1.3, deductibleBps: 300, hu: 'Teljes (3% önrész)' } },
  bonusMalus: [0.85, 1.0, 1.3, 1.7, 2.2],
  minDaily: 50, maxDailyKgfb: 5000,
};
/** intézményi (rendőr/mentő/tűzoltó) járművek: önbiztosítás – 0 díj */
export function bmFactor(p: InsParams, claims: number) { return p.bonusMalus[Math.min(Math.max(0, claims), p.bonusMalus.length - 1)]; }
export function dailyPremium(p: InsParams, kind: InsKind, x: { value: bigint; category: string; claims: number; pkg?: string }) {
  const cat = x.category in p.kgfbBaseDaily ? x.category : 'CIVIL';
  const bm = bmFactor(p, x.claims);
  if (kind === 'KGFB') {
    const base = p.kgfbBaseDaily[cat] ?? 160;
    if (base === 0) return { daily: 0n, bm, parts: { base: 0, value: 0 } };
    const valuePart = (Number(x.value) * p.kgfbValueBpsYear) / 10000 / 365;
    const d = Math.min(p.maxDailyKgfb, Math.max(p.minDaily, Math.round((base + valuePart) * bm)));
    return { daily: BigInt(d), bm, parts: { base, value: Math.round(valuePart) } };
  }
  const pk = p.cascoPackages[x.pkg || 'ALAP'] || p.cascoPackages.ALAP;
  const rate = p.cascoRateBpsYear[cat] ?? 1200;
  if (rate === 0) return { daily: 0n, bm, deductibleBps: pk.deductibleBps, parts: { rate: 0 } };
  const d = Math.max(p.minDaily, Math.round(((Number(x.value) * rate) / 10000 / 365) * pk.rateMul * bm));
  return { daily: BigInt(d), bm, deductibleBps: pk.deductibleBps, parts: { rate, pkgMul: pk.rateMul } };
}
