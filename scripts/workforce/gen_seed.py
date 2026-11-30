"""0033_core90_seed.sql előállítása a professions.py egyetlen forrásából (python3 scripts/workforce/gen_seed.py)."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from professions import PROFESSIONS, NEW_JOBS, NEW_ITEMS, NEW_COURSES, CROPS, PARCELS, NODES, BUS_LINES, DEMAND

def q(s): return 'NULL' if s is None else "'" + str(s).replace("'", "''") + "'"
def arr(a): return "'{" + ','.join('"' + x.replace('"', '\\"') + '"' for x in a) + "}'"
def js(o): return q(json.dumps(o, ensure_ascii=False)) + '::jsonb'
out = ['-- CORE 9.0 – WORKFORCE kezdőadatok. GENERÁLT FÁJL: scripts/workforce/gen_seed.py (forrás: professions.py). Kézzel ne módosítsd.', '']
out.append('INSERT INTO item_catalog(code, name, category, weight_g, base_price, is_raw, sold_in_shops) VALUES')
out.append(',\n'.join(f"  ({q(c)}, {q(n)}, {q(cat)}, {w}, {p}, {'true' if raw else 'false'}, {'false' if raw else 'true'})" for c, n, cat, w, p, raw in NEW_ITEMS) + '\nON CONFLICT (code) DO NOTHING;\n')
out.append('INSERT INTO job_types(code, name, category, employer_kind, pay_type, default_rate, unit_name, work_hours, requirements, tools, permissions, levels) VALUES')
rows = []
for code, name, cat, emp, pay, rate, unit, hours, lic, tools, levels in NEW_JOBS:
    lv = [{'level': i + 1, 'title': t, 'mult': m} for i, (t, m) in enumerate(levels)]
    rows.append(f"  ({q(code)}, {q(name)}, {q(cat)}, {q(emp)}, {q(pay)}, {rate}, {q(unit)}, {q(hours)}, {js({'licenses': lic} if lic else {})}, {arr(tools)}, '{{}}', {js(lv)})")
out.append(',\n'.join(rows) + '\nON CONFLICT (code) DO NOTHING;\n')
out.append('INSERT INTO courses(code, name, category, provider, institution_code, fee, exam_fee, lessons, lesson_gap_min, required_skills, required_courses, required_licenses, required_education, exam_questions, exam_pass_pct, retry_wait_min, grants_license, grants_skill_xp, validity_days) VALUES')
out.append(',\n'.join(f"  ({q(c)}, {q(n)}, 'SZAKMAI', {q(pv)}, NULL, {fee}, {ef}, {les}, 10, '{{}}', '{{}}', '{{}}', NULL, 5, 80, 60, {q(lic)}, {js(xp)}, 1825)" for c, n, pv, fee, ef, les, lic, xp, _ in NEW_COURSES) + '\nON CONFLICT (code) DO NOTHING;\n')
qs = []
for c, *_, questions in NEW_COURSES:
    for (qq, opts, ok) in questions: qs.append(f"  ({q(c)}, {q(qq)}, {js(opts)}, {ok})")
out.append('INSERT INTO course_questions(course_code, question, options, correct) SELECT * FROM (VALUES\n' + ',\n'.join(qs) + "\n) v(c, qq, o, k) WHERE NOT EXISTS (SELECT 1 FROM course_questions x WHERE x.course_code = v.c AND x.question = v.qq);\n")
out.append('INSERT INTO wf_professions(code, module_id, name, category, job_code, required_licenses, uniform_item, tools, vehicle_class, task_kinds, adapter_events, daily_task_cap) VALUES')
rows = []
for code, mod, name, cat, job, lic, uni, tools, veh, cap, kinds, _desc in PROFESSIONS:
    evs = sorted({e for k in kinds.values() for e in k['adapter']})
    rows.append(f"  ({q(code)}, {q(mod)}, {q(name)}, {q(cat)}, {q(job)}, {arr(lic)}, {q(uni)}, {arr(tools)}, {q(veh)}, {js(kinds)}, {arr(evs)}, {cap})")
out.append(',\n'.join(rows) + ';\n')
out.append('-- a munkakörök a szakmamodulhoz kötve (állásportál-szűrés, követelmények)')
out.append("INSERT INTO sdk_modules(id, name, version, dependencies, config_schema, config, status, builtin) VALUES")
mods = [f"  ('wf.core', 'NEMESIS Job Engine (munkavégzési keretrendszer)', '9.0.0-dev', {js({'core.sdk': '^6.0.0-dev'})}, '{{}}', '{{}}', 'ACTIVE', true)",
        f"  ('wf.business', 'NEMESIS Business 2.0', '9.0.0-dev', {js({'wf.core': '^9.0.0-dev'})}, '{{}}', '{{}}', 'ACTIVE', true)",
        f"  ('wf.demand', 'Keresletvezérelt NPC-megrendelések', '9.0.0-dev', {js({'wf.core': '^9.0.0-dev', 'wf.business': '^9.0.0-dev'})}, '{{}}', '{{}}', 'ACTIVE', true)"]
for code, mod, name, *_ in PROFESSIONS:
    mods.append(f"  ({q(mod)}, {q('Szakma: ' + name)}, '9.0.0-dev', {js({'wf.core': '^9.0.0-dev'})}, '{{}}', '{{}}', 'ACTIVE', true)")
out.append(',\n'.join(mods) + '\nON CONFLICT (id) DO NOTHING;\n')
out.append('INSERT INTO crop_types(code, name, seed_item, seed_per_ha, output_item, yield_per_ha, grow_hours, machine_class) VALUES')
out.append(',\n'.join(f"  ({q(c)}, {q(n)}, {q(s)}, {sp}, {q(o)}, {y}, {g}, {q(m)})" for c, n, s, sp, o, y, g, m in CROPS) + ';\n')
out.append('INSERT INTO land_parcels(public_id, name, area_ha, soil_quality, list_price, lease_price, status) VALUES')
out.append(',\n'.join(f"  ('FOLD-{i+1:04d}', {q(n)}, {ha}, {soil}, {price}, {lease}, 'STATE')" for i, (n, ha, soil, price, lease) in enumerate(PARCELS)) + ';\n')
out.append('INSERT INTO resource_nodes(code, kind, name, item_code, capacity, available, regen_per_day, per_task_max, operating_cost, required_tool) VALUES')
out.append(',\n'.join(f"  ({q(c)}, {q(k)}, {q(n)}, {q(it)}, {cap}, {cap}, {rg}, {mx}, {cost}, {q(tool)})" for c, k, n, it, cap, rg, mx, cost, tool in NODES) + ';\n')
out.append('INSERT INTO bus_lines(code, name, institution_id, stops, ticket_price, departures) VALUES')
out.append(',\n'.join(f"  ({q(c)}, {q(n)}, (SELECT id FROM institutions WHERE code = 'KOZLEKEDES'), {js([{'code': sc, 'name': sn} for sc, sn in stops])}, {price}, {arr(deps)})" for c, n, price, stops, deps in BUS_LINES) + ';\n')
out.append('INSERT INTO demand_profiles(code, kind, name, base_per_day, price_min, price_max, price_elasticity_pct, params, test_only) VALUES')
out.append(',\n'.join(f"  ({q(c)}, {q(k)}, {q(n)}, {b}, {mn}, {mx}, {el}, {js(pr)}, {'true' if t else 'false'})" for c, k, n, b, mn, mx, el, pr, t in DEMAND) + ';\n')
out.append("-- újrahasznosítás: hulladékból műanyag (a meglévő gyártási receptrendszerben, kapacitással és költséggel)")
out.append("INSERT INTO recipes(code, name, category, output_item, output_qty, inputs, duration_min, labor_hours, energy_kwh, extra_cost, site_kind, quality) VALUES")
out.append("  ('UJRAHASZNOSITAS', 'Műanyag-újrahasznosítás', 'Feldolgozás', 'MUANYAG', 10, '[{\"item\": \"HULLADEK\", \"qty\": 40}]', 60, 1.0, 30, 500, 'FACTORY', 60)\nON CONFLICT (code) DO NOTHING;\n")
out.append("-- NPC flotta (Közlekedési Hatóság): a keresletvezérelt flottakarbantartási megrendelések járművei")
out.append("INSERT INTO vehicles(plate, vin, registration_no, model_code, owner_institution_id, insured_until, purchase_price) SELECT v.plate, v.vin, 'FORG-' || v.plate, 'PANNON_CITY', i.id, now() + interval '1 year', 4500000 FROM institutions i, (VALUES ('NPC-001','NPCFLOTTA00000001'),('NPC-002','NPCFLOTTA00000002'),('NPC-003','NPCFLOTTA00000003')) v(plate, vin) WHERE i.code = 'KOZLEKEDES' ON CONFLICT DO NOTHING;\n")
out.append("-- nincs végtelen nyersanyag: a bemenet nélküli mezőgazdasági receptek kikapcsolva – termény csak földterületen, vetőmagból, ciklussal")
out.append("UPDATE recipes SET active = false, updated_at = now() WHERE site_kind = 'FARM' AND inputs = '[]'::jsonb;\n")
out.append("-- vetőmag NPC-beszerzési forrásból (napi korláttal, árazással – a meglévő npc_sources rendszerben)")
out.append("INSERT INTO npc_sources(code, name, item_code, unit_price, base_price, min_price, max_price, daily_limit, available, sold_today, last_reset, active) VALUES")
out.append(",\n".join(f"  ('IMP_{c}', {q(n + ' (vetőmag-nagykereskedés)')}, {q(c)}, {p}, {p}, {p // 2}, {p * 3}, 2000, 2000, 0, CURRENT_DATE, true)" for c, n, cat, w, p, raw in NEW_ITEMS if c.startswith('VETOMAG_')) + "\nON CONFLICT (code) DO NOTHING;\n")
p = os.path.join(os.path.dirname(__file__), '..', '..', 'apps', 'api', 'migrations', '0033_core90_seed.sql')
open(p, 'w').write('\n'.join(out))
print(p, len(PROFESSIONS), 'szakma')
