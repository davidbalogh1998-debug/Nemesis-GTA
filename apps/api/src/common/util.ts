import { createHash, randomBytes, randomInt } from 'crypto';
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const token = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const digits = (n: number) => Array.from({ length: n }, () => randomInt(0, 10)).join('');
export const letters = (n: number) => Array.from({ length: n }, () => 'ABCDEFGHJKLMNPRSTUVZ'[randomInt(0, 20)]).join('');
/** NFt összeg biztonságos beolvasása: csak pozitív egész, BigInt-ként. */
export function parseAmount(v: unknown): bigint | null {
  if (typeof v === 'number') { if (!Number.isSafeInteger(v) || v <= 0) return null; return BigInt(v); }
  if (typeof v === 'string' && /^[1-9][0-9]{0,15}$/.test(v)) return BigInt(v);
  return null;
}
export const fmtNft = (v: bigint | string | number) => BigInt(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' NFt';
