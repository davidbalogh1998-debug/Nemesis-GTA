#!/usr/bin/env node
/**
 * NEMESIS – gazdasági profil alkalmazása a TULAJDONOSI végpontokon át (minden módosítás indoklással naplózva).
 *   API=http://127.0.0.1:3000/api OWNER_LOGIN=owner OWNER_PASSWORD=... node scripts/economy/apply-profile.js javasolt-9.5 [--dry]
 * A profil javaslat, NEM végleges ár. A bérek a cégek döntései: a profil "simulation.rates" értékei csak ajánlások.
 */
const fs = require('fs'), path = require('path');
const name = process.argv[2]; const DRY = process.argv.includes('--dry');
if (!name) { console.log('Profilok:', fs.readdirSync(path.join(__dirname, 'profiles')).map((f) => f.replace('.json', '')).join(', ')); process.exit(1); }
const P = JSON.parse(fs.readFileSync(path.join(__dirname, 'profiles', `${name}.json`), 'utf8'));
const API = process.env.API || 'http://127.0.0.1:3000/api';
const reason = `Gazdasági profil: ${P.name} – ${P.title}`.slice(0, 200);
async function call(m, u, t, b) { const r = await fetch(API + u, { method: m, headers: { 'Content-Type': 'application/json', 'x-nemesis-client': 'native', ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: b ? JSON.stringify(b) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${u} → ${r.status} ${j.code || ''} ${j.message || ''}`); return j; }
(async () => {
  console.log(`Profil: ${P.title}\n${P.note}\n`);
  const t = DRY ? null : (await call('POST', '/auth/login', null, { login: process.env.OWNER_LOGIN || 'owner', password: process.env.OWNER_PASSWORD || '' })).accessToken;
  for (const [k, v] of Object.entries(P.settings || {})) { console.log(`beállítás ${k} = ${v}`); if (!DRY) await call('PATCH', `/admin/settings/${k}`, t, { value: v, reason }); }
  for (const [code, d] of Object.entries(P.demandProfiles || {})) { console.log(`NPC-profil ${code}`, d); if (!DRY) await call('PATCH', `/owner/work/demand/profiles/${code}`, t, { ...d, reason }); }
  if (P.resourceNodes && Object.keys(P.resourceNodes).length) {
    const nodes = DRY ? [] : (await call('GET', '/owner/work/overview', t)).capacity || [];
    for (const n of nodes) { const f = (P.resourceNodes[n.code] || P.resourceNodes['*'] || {}).regenFactor; if (!f) continue;
      const regen = Math.round(n.regen_per_day * f); console.log(`lelőhely ${n.code}: napi újratermelődés ${n.regen_per_day} → ${regen}`); await call('PATCH', `/owner/work/resources/${n.code}`, t, { regenPerDay: regen, reason }); }
  }
  for (const law of P.laws || []) { console.log(`jogszabály ${law.code}: ${law.title}`); if (!DRY) await call('POST', '/owner/state/laws', t, { ...law, reason }); }
  for (const [code, d] of Object.entries(P.vehiclePrices || {})) { console.log(`járműtípus ${code}`, d); if (!DRY) await call('PATCH', `/owner/auto/models/${code}`, t, { ...d, reason }); }
  console.log('\nAjánlott bérek (a cégek döntése):', P.simulation && P.simulation.rates);
  for (const d of P.ownerDecisions || []) console.log('Tulajdonosi döntés kell:', d);
})().catch((e) => { console.error('HIBA:', e.message); process.exit(1); });
