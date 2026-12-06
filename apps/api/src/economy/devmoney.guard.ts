/**
 * CORE 11.1 – a fejlesztői/teszt pénzkibocsátás (pl. a CORE 11.0 terheléses mérés 5 milliárd NFt kerete) semmilyen formában
 * nem kerülhet éles adatbázisba.
 *  1. Nem éles környezetben minden MINT tétel bekerül a `dev_only_entries` táblába (nem törölhető, nem módosítható – trigger).
 *  2. Éles módban (NODE_ENV=production) az API induláskor ellenőrzi: ha van jelölt tétel, vagy fejlesztői megnevezésű kibocsátás,
 *     NEM indul el. Így egy fejlesztői mentés éles visszatöltése, vagy a tételek átmásolása is lebukik.
 *  3. Éles módban a kibocsátás indoklása nem tartalmazhat fejlesztői/teszt jelölést.
 */
import { Client } from 'pg';

export const DEV_MINT_PATTERN = /(fejleszt[őo]i|terhel[ée]ses teszt|szimul[áa]ci[óo]|\btest\b|\bteszt\b|dev only|csak fejleszt)/i;

export async function devMoneyFindings(q: (sql: string) => Promise<any[]>) {
  const marked = await q(`SELECT count(*)::int AS n, COALESCE(sum(p.amount) FILTER (WHERE p.amount > 0), 0)::text AS amount
    FROM dev_only_entries d JOIN postings p ON p.entry_id = d.entry_id`);
  const named = await q(`SELECT e.id FROM journal_entries e WHERE e.type = 'MINT' AND e.reason ~* '(fejleszt[őo]i|terhel[ée]ses teszt|csak fejleszt|szimul[áa]ci[óo])' LIMIT 5`);
  return { markedEntries: Number(marked[0].n), markedAmount: String(marked[0].amount), devNamedMints: named.map((r) => r.id) };
}

/** éles induláskor hívandó – hibát dob, ha fejlesztői pénz van az adatbázisban */
export async function assertNoDevMoney(databaseUrl: string) {
  const c = new Client({ connectionString: databaseUrl });
  await c.connect();
  try {
    const f = await devMoneyFindings(async (s) => (await c.query(s)).rows);
    if (f.markedEntries > 0 || f.devNamedMints.length) {
      throw new Error(`DEV_MONEY_IN_PRODUCTION: az adatbázisban fejlesztői/teszt pénzkibocsátás van (${f.markedEntries} jelölt tétel, ${f.markedAmount} NFt; fejlesztői megnevezésű kibocsátás: ${f.devNamedMints.length}). `
        + 'Éles környezetben ez az adatbázis nem használható – új, tiszta éles adatbázis kell (ld. docs/BIZTONSAGI_JELENTES_12.0.md).');
    }
    return f;
  } finally { await c.end().catch(() => null); }
}
