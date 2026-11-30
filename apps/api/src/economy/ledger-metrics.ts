/**
 * CORE 8.1 – főkönyvi zárolási metrikák (csak LEDGER_METRICS=1 mellett; alapból kikapcsolva, nulla többletköltség).
 * Külön méri:
 *  - chainWaitMs  : várakozás a globális lánczárra (advisory lock) a ledger_post-on belül
 *  - rowWaitMs    : várakozás a számla-sorzárakra (FOR UPDATE)
 *  - stockMs      : készletcsökkentés a zár alatt (ha van)
 *  - workMs       : a tényleges könyvelési munka (hash, tétel, sorok, egyenlegek)
 *  - statementMs  : a ledger_post hívás teljes ideje az alkalmazásból nézve (hálózat + DB)
 *  - holdAfterMs  : a könyvelés visszatérése és a TARTALMAZÓ tranzakció commitja közti idő – ennyivel tovább tartja a lánczárat
 *  - txMs         : a teljes tartalmazó tranzakció ideje (begin → commit)
 * Tételtípusonként (journal type) is. A workerek mintáit Redis-be aggregálja (2 mp-es kötegekben).
 */
const BUCKETS = [0.25, 0.5, 1, 2, 3, 5, 7.5, 10, 15, 20, 30, 50, 75, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500, 10000, 20000, 60000];
export const LEDGER_METRICS_ON = process.env.LEDGER_METRICS === '1';
const KEY = 'ledger-metrics:v1';
type H = { n: number; sum: number; max: number; b: number[] };
const pending = new Map<string, H>();
let redis: any = null; let timer: any = null;

export function attachRedis(r: any) {
  redis = r; if (!LEDGER_METRICS_ON || timer) return;
  timer = setInterval(() => { void flush(); }, 2000); timer.unref?.();
}
export function record(metric: string, ms: number, type?: string) {
  if (!LEDGER_METRICS_ON || !(ms >= 0)) return;
  for (const k of type ? [metric, `${metric}|${type}`] : [metric]) {
    let h = pending.get(k); if (!h) { h = { n: 0, sum: 0, max: 0, b: new Array(BUCKETS.length + 1).fill(0) }; pending.set(k, h); }
    h.n++; h.sum += ms; if (ms > h.max) h.max = ms;
    let i = BUCKETS.findIndex((x) => ms <= x); if (i < 0) i = BUCKETS.length; h.b[i]++;
  }
}
async function flush() {
  if (!redis || !pending.size) return;
  const items = [...pending.entries()]; pending.clear();
  const p = redis.pipeline();
  for (const [k, h] of items) {
    p.hincrby(KEY, `${k}#n`, h.n); p.hincrbyfloat(KEY, `${k}#sum`, h.sum.toFixed(3));
    h.b.forEach((c, i) => { if (c) p.hincrby(KEY, `${k}#b${i}`, c); });
    p.eval(`local c = tonumber(redis.call('HGET', KEYS[1], ARGV[1]) or '0'); if tonumber(ARGV[2]) > c then redis.call('HSET', KEYS[1], ARGV[1], ARGV[2]) end`, 1, KEY, `${k}#max`, String(h.max));
  }
  await p.exec().catch(() => null);
}
const pct = (b: number[], n: number, q: number) => { let acc = 0; const target = n * q; for (let i = 0; i < b.length; i++) { acc += b[i]; if (acc >= target) return i < BUCKETS.length ? BUCKETS[i] : Infinity; } return 0; };
export async function snapshot(reset = false) {
  await flush();
  if (!redis) return { enabled: LEDGER_METRICS_ON, metrics: {} };
  const raw: Record<string, string> = await redis.hgetall(KEY);
  if (reset) await redis.del(KEY);
  const out: Record<string, any> = {};
  for (const [f, v] of Object.entries(raw)) {
    const [k, part] = f.split('#'); const o = (out[k] ||= { n: 0, sum: 0, max: 0, b: new Array(BUCKETS.length + 1).fill(0) });
    if (part === 'n') o.n = +v; else if (part === 'sum') o.sum = +v; else if (part === 'max') o.max = +v; else o.b[+part.slice(1)] = +v;
  }
  const res: Record<string, any> = {};
  for (const [k, o] of Object.entries(out)) res[k] = { n: o.n, avg: o.n ? +(o.sum / o.n).toFixed(2) : 0, p50: pct(o.b, o.n, 0.5), p95: pct(o.b, o.n, 0.95), p99: pct(o.b, o.n, 0.99), max: +(+o.max).toFixed(1) };
  return { enabled: LEDGER_METRICS_ON, note: 'p50/p95/p99 a gyűjtő felső vödörhatára (ms)', metrics: res };
}
