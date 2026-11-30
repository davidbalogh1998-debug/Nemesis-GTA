#!/usr/bin/env node
/**
 * NEMESIS CORE 9.5 – FiveM-tesztadatok előkészítése a MEGJELÖLT FiveM-tesztadatbázisban.
 * Csak az API valódi végpontjait használja (tulajdonosi és játékosfiókkal), kivéve néhány tesztelőkészítő SQL-lépést
 * (jogosítvány, rendőrségi alapképzés, fiktív maszk), amelyek CSAK megjelölt FiveM-tesztadatbázisban futnak le.
 *
 * Használat (a FIVEM_PREVIEW=on API fut):
 *   API=http://127.0.0.1:3000/api DATABASE_URL=postgresql://postgres@localhost:5432/nemesis_fivem \
 *   OWNER_LOGIN=owner OWNER_PASSWORD=... \
 *   DRIVERS="jatekos1:jelszo1" TRUCKERS="jatekos1:jelszo1" COPS="jatekos2:jelszo2" ROBBERS="jatekos1:jelszo1" \
 *   node scripts/fivem/seed-dev.js            # első futás
 *   node scripts/fivem/seed-dev.js --refill   # új NPC-fuvarok (naponta)
 * A játékosfiókoknak már létezniük kell (a webes felületen regisztrálva, legalább egy karakterrel).
 */
const { randomUUID } = require('crypto');
const path = require('path');
const { Client } = require(require.resolve('pg', { paths: [path.join(__dirname, '../../apps/api')] }));
const API = process.env.API || 'http://127.0.0.1:3000/api';
const REFILL = process.argv.includes('--refill');
const key = () => `seed-fivem-${randomUUID()}`;
const pairs = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const i = x.indexOf(':'); return { login: x.slice(0, i), password: x.slice(i + 1) }; });

async function call(method, url, token, body) {
  const r = await fetch(API + url, { method, headers: { 'Content-Type': 'application/json', 'x-nemesis-client': 'native', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(`${method} ${url} → ${r.status} ${j.code || ''} ${j.message || ''}`); e.code = j.code; throw e; }
  return j;
}
const soft = (p) => p.catch((e) => { console.log('  (kihagyva)', e.message); return null; });
async function login(l, p) { return (await call('POST', '/auth/login', null, { login: l, password: p })).accessToken; }
async function firstChar(token) { const c = await call('GET', '/characters', token); const list = c.items || c; if (!list.length) throw new Error('A fióknak nincs karaktere – hozz létre egyet a weben.'); return list[0].publicId || list[0].public_id || list[0].id; }

(async () => {
  const pg = new Client({ connectionString: process.env.DATABASE_URL }); await pg.connect();
  const mark = (await pg.query(`SELECT marker FROM fivem_dev_db WHERE id=1`).catch(() => ({ rows: [] }))).rows[0];
  if (!mark) { console.error('[NEMESIS] Ez NEM megjelölt FiveM-tesztadatbázis. Futtasd előbb: scripts/fivem/init-dev-db.sh'); process.exit(1); }
  const owner = await login(process.env.OWNER_LOGIN || 'owner', process.env.OWNER_PASSWORD || '');
  const setS = (k, value) => soft(call('PATCH', `/admin/settings/${k}`, owner, { value, reason: 'FiveM-teszt előkészítés' }));

  // NPC-kereslet: fedezet a kincstárból (pénzt nem teremt), napi generálás
  if (!REFILL) {
    console.log('1) Beállítások (csak a FiveM-tesztadatbázisban)');
    for (const [k, v] of [['demand_test_only_profiles', 1], ['edu_requirements_enabled', 0], ['max_businesses_per_character', 10], ['crime_newbie_min_age_h', 0], ['crime_victim_protect_h', 0], ['crime_min_police_on_duty', 0]]) await setS(k, v);
    console.log('2) FIVEM_DEV bridge-kliens');
    const c = await call('POST', '/owner/economy/bridge/clients', owner, { name: 'FiveM fejlesztői szerver', mode: 'FIVEM_DEV', reason: 'CORE 9.5 FiveM-előnézet' });
    console.log(`   → írd a nemesis.cfg-be:\n     set nemesis_bridge_key "${c.keyId}"\n     set nemesis_bridge_secret "${c.secret}"\n   (a titkot csak most látod)`);
    console.log('3) Teszthelyszín a fiktív eseményhez (külön FiveM-teszthelyszín, a GTA VI-térképet nem érinti)');
    const ex = (await pg.query(`SELECT 1 FROM map_locations WHERE address='FiveM teszt – RABLAS_ABC'`)).rows[0];
    if (!ex) await call('POST', '/admin/map/locations', owner, { type: 'SHOP', name: 'Nagy ABC (FiveM teszt)', address: 'FiveM teszt – RABLAS_ABC', district: 'FiveM', x: 28, y: 339, reason: 'FiveM-tesztkatalógus' });
    console.log('4) Cégvezető tesztkarakter és két cég (Sárga Taxi, Alföld Fuvar)');
    let mgr = (await pg.query(`SELECT username FROM users WHERE username='fivem_cegvezeto'`)).rows[0];
    const mpw = process.env.MANAGER_PASSWORD || `Ceg-${randomUUID().slice(0, 12)}`;
    if (!mgr) {
      await call('POST', '/auth/register', null, { email: 'fivem_cegvezeto@nemesis.local', username: 'fivem_cegvezeto', password: mpw, birthYear: 1990, acceptRules: true });
      await pg.query(`UPDATE users SET email_verified_at = now(), role='PLAYER', is_test = true WHERE username='fivem_cegvezeto'`);
      console.log(`   cégvezető fiók: fivem_cegvezeto / ${mpw}  (a weben ezzel fizetheted a béreket)`);
    }
    const mt = await login('fivem_cegvezeto', process.env.MANAGER_PASSWORD || mpw).catch(() => { throw new Error('A fivem_cegvezeto jelszava kell: MANAGER_PASSWORD=...'); });
    let mc = await firstChar(mt).catch(async () => (await call('POST', '/characters', mt, { lastName: 'Vezető', firstName: 'Cég', birthDate: '1980-01-01', gender: 'FERFI', address: 'FiveM-teszt' })).id);
    await call('POST', '/admin/economy/grant', owner, { characterId: mc, amount: '100000000', reason: 'FiveM-teszt cégalapító tőke', idempotencyKey: `seed-fivem-mgr-grant-${mc}` });
    const biz = {};
    for (const [k, name] of [['TAXIS', 'Sárga Taxi Kft. (FiveM teszt)'], ['KAMIONSOFOR', 'Alföld Fuvar Kft. (FiveM teszt)']]) {
      const ex2 = (await pg.query(`SELECT public_id FROM businesses WHERE name=$1`, [name])).rows[0];
      if (ex2) { biz[k] = ex2.public_id; continue; }
      const loc = (await call('POST', '/admin/map/locations', owner, { type: 'WORKPLACE', name: `${name} – telephely`, address: `FiveM teszt – ${k}`, district: 'FiveM', x: 30, y: 340, reason: 'FiveM-teszt' })).publicId;
      biz[k] = (await call('POST', '/businesses', mt, { characterId: mc, name, legalForm: 'KFT', capital: '5000000', hqLocationId: loc, idempotencyKey: key() })).publicId;
    }
    console.log('5) Tesztelők felvétele (álláshirdetés → jelentkezés → elfogadás), jogosítvány, munkaeszköz');
    for (const [prof, list, tools] of [['TAXIS', pairs(process.env.DRIVERS), ['TAXIORA']], ['KAMIONSOFOR', pairs(process.env.TRUCKERS), ['TACHOGRAF', 'MUNKARUHA_OVERALL']]]) {
      for (const t of list) {
        const tok = await login(t.login, t.password); const cid = await firstChar(tok);
        const uuid = (await pg.query(`SELECT id FROM characters WHERE public_id=$1`, [cid])).rows[0].id;
        await pg.query(`INSERT INTO character_licenses(character_id, type, status) VALUES ($1, 'JOGOSITVANY_B', 'VALID'), ($1, 'JOGOSITVANY_C', 'VALID') ON CONFLICT DO NOTHING`, [uuid]);
        const p = await call('POST', '/jobs/postings', mt, { characterId: mc, businessId: biz[prof], jobCode: prof, profession: prof, slots: 5 });
        const a = await call('POST', `/jobs/postings/${p.publicId || p.posting || p.id}/apply`, tok, { characterId: cid });
        await call('POST', `/jobs/applications/${a.applicationId}/decide`, mt, { characterId: mc, accept: true });
        for (const it of tools) await soft(call('POST', '/inventory/shop', tok, { characterId: cid, itemCode: it, quantity: 1, payFrom: 'CHECKING', idempotencyKey: key() }));
        console.log(`   ${t.login} (${cid}) → ${prof}`);
      }
    }
    console.log('5b) Tesztkeret a tesztelőknek a kincstárból (fedezett; a 300 000 NFt-s induló támogatásból nem jön ki egy autó – lásd a gazdasági jelentést)');
    const grant = process.env.TESTER_GRANT || '5000000';
    const all = [...new Map([...pairs(process.env.DRIVERS), ...pairs(process.env.TRUCKERS), ...pairs(process.env.COPS), ...pairs(process.env.ROBBERS)].map((x) => [x.login, x])).values()];
    for (const t of all) { const tok = await login(t.login, t.password); const cid = await firstChar(tok);
      await soft(call('POST', '/admin/economy/grant', owner, { characterId: cid, amount: grant, reason: 'FiveM-teszt tesztkeret (kincstárból)', idempotencyKey: `seed-fivem-tester-grant-${cid}` })); console.log(`   ${t.login} (${cid}) +${grant} NFt`); }
    console.log('6) Rendőr tesztelők kinevezése + alapképzés');
    const rank = (await pg.query(`SELECT r.id FROM institution_ranks r JOIN institutions i ON i.id=r.institution_id WHERE i.code='RENDORSEG' AND r.code='JARORI'`)).rows[0]?.id;
    for (const t of pairs(process.env.COPS)) {
      const tok = await login(t.login, t.password); const cid = await firstChar(tok);
      const uuid = (await pg.query(`SELECT id FROM characters WHERE public_id=$1`, [cid])).rows[0].id;
      await soft(call('POST', '/owner/state/institutions/RENDORSEG/members', owner, { target: cid, rankId: String(rank), reason: 'FiveM-teszt kinevezés' }));
      await pg.query(`INSERT INTO police_training_records(public_id, character_id, training_code, status, score, passed_at) VALUES ($1,$2,'ALAPKEPZES','PASSED',100,now()) ON CONFLICT DO NOTHING`, [`RKP-F${randomUUID().slice(0, 8)}`, uuid]);
      console.log(`   ${t.login} (${cid}) → Rendőrség, járőr`);
    }
    for (const t of pairs(process.env.ROBBERS)) {
      const tok = await login(t.login, t.password); const cid = await firstChar(tok);
      const uuid = (await pg.query(`SELECT id FROM characters WHERE public_id=$1`, [cid])).rows[0].id;
      const cont = (await pg.query(`SELECT id FROM containers WHERE kind='CHARACTER' AND ref_id=$1`, [uuid])).rows[0];
      const has = (await pg.query(`SELECT 1 FROM item_instances i JOIN containers c ON c.id=i.container_id WHERE c.kind='CHARACTER' AND c.ref_id=$1 AND i.item_code='MASZK'`, [uuid])).rows[0];
      if (cont && !has) await pg.query(`INSERT INTO item_instances(serial, item_code, container_id, quantity) VALUES ($2, 'MASZK', $1, 1)`, [cont.id, 'TRG-F' + randomUUID().replace(/-/g, '').slice(0, 9).toUpperCase()]).catch((e) => console.log('  maszk kihagyva:', e.message));
      console.log(`   ${t.login} (${cid}) → fiktív maszk a táskában`);
    }
    await call('POST', '/owner/work/demand/fund', owner, { amount: '20000000', idempotencyKey: key() });
  }
  console.log(`${REFILL ? '1' : '7'}) NPC-fuvarok generálása és elfogadása (a sofőrök a telefon Munka appjában veszik fel)`);
  const g = await soft(call('POST', '/owner/work/demand/generate', owner, {}));
  console.log('   generálva:', g && (g.generated ?? g.replayed));
  const mt = await login('fivem_cegvezeto', process.env.MANAGER_PASSWORD || '').catch(() => null);
  if (!mt) { console.log('   (MANAGER_PASSWORD nélkül az elfogadás kimarad – a cégvezető a weben fogadhatja el: Munka → NPC-megrendelések)'); await pg.end(); return; }
  const mc = await firstChar(mt);
  const bz = (await pg.query(`SELECT public_id, name FROM businesses WHERE name LIKE '%(FiveM teszt)'`)).rows;
  const orders = (await pg.query(`SELECT o.public_id, p.kind FROM npc_orders o JOIN demand_profiles p ON p.code=o.profile_code WHERE o.status='OPEN' AND p.kind IN ('TAXI','FREIGHT')`)).rows;
  for (const o of orders) {
    const b = bz.find((x) => (o.kind === 'TAXI') === x.name.startsWith('Sárga'));
    if (b) { await soft(call('POST', `/work/demand/${o.public_id}/accept`, mt, { characterId: mc, business: b.public_id })); console.log(`   ${o.public_id} (${o.kind}) → ${b.name}`); }
  }
  await pg.end();
  console.log('\n[NEMESIS] Kész. Indítsd a FiveM-szervert (start-windows.bat / start-linux.sh).');
})().catch((e) => { console.error('[NEMESIS] HIBA:', e.message); process.exit(1); });
