/**
 * Folyamaton belüli, kulcsonkénti párhuzamossági korlát.
 * Célja: ugyanarra a versengő adatbázis-sorra (pl. egy bolt egy termékének készletére) váró kérések NE foglaljanak
 * adatbázis-kapcsolatot várakozás közben – a sorban állás a memóriában történik, a kapcsolatkészlet szabad marad
 * minden más kérésnek. A helyességet továbbra is az adatbázis zárolása garantálja; ez csak torlódáskezelés.
 */
const queues = new Map<string, { active: number; waiting: (() => void)[] }>();
export async function gate<T>(key: string, limit: number, fn: () => Promise<T>): Promise<T> {
  let q = queues.get(key);
  if (!q) { q = { active: 0, waiting: [] }; queues.set(key, q); }
  if (q.active >= limit) await new Promise<void>((res) => q!.waiting.push(res));
  q.active++;
  try { return await fn(); }
  finally {
    q.active--;
    const next = q.waiting.shift();
    if (next) next(); else if (q.active === 0) queues.delete(key);
  }
}
