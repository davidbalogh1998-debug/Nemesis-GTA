#!/usr/bin/env python3
"""CORE 12.1 – dinamikus XSS-vizsgálat, 1. lépés: jelölt XSS-payload beírása egy MÁSOLAT adatbázis szöveges mezőibe.
   python3 scripts/security/xss_seed.py <db-név>     (SOHA ne futtasd valódi adatbázison!)
A payload minden mezőben egyedi jelölőt hordoz (tábla.oszlop), így a böngészőben lefutó payload pontosan visszakereshető.
Csak a megjelenített szöveges oszlopokat érinti (név, cím, tárgy, leírás, tartalom, megjegyzés, indoklás stb.), azonosítókat és kódokat nem.
"""
import re, subprocess, sys, json
db = sys.argv[1]
assert re.fullmatch(r'nemesis_xss[a-z0-9_]*', db), 'Csak nemesis_xss* nevű másolat-DB-n futtatható.'
def q(sql):
    r = subprocess.run(['psql', '-U', 'postgres', '-h', 'localhost', '-d', db, '-Atc', sql], capture_output=True, text=True)
    return r.returncode, r.stdout, r.stderr
COLS = re.compile(r'^(name|name_hu|first_name|last_name|title|subject|description|content|body|text|note|notes|reason|message|tagline|bio|topic|comment|label|display_name|summary|details|address|nickname|motto|headline)$')
SKIP_TABLES = re.compile(r'^(schema_migrations|journal_entries|postings|ledger_.*|session.*|users|user_tokens|recovery_codes|audit_log|mail_outbox|asset_registry|world_versions|dev_only_entries|.*_seq)$')
_, out, _ = q("""SELECT c.table_name, c.column_name, COALESCE(c.character_maximum_length, 0) FROM information_schema.columns c
  JOIN information_schema.tables t ON t.table_name=c.table_name AND t.table_schema=c.table_schema
  WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.data_type IN ('text','character varying') ORDER BY 1,2""")
done, failed = [], []
for line in out.splitlines():
    tbl, col, maxlen = line.split('|'); maxlen = int(maxlen)
    if not COLS.match(col) or SKIP_TABLES.match(tbl): continue
    mark = f'{tbl}.{col}'
    # attribútum- és szövegkörnyezetet is próbáló payload; a jelölő a lefutáskor egy globális tömbbe kerül
    p = f"\"'><img src=x onerror=\"(window.__xss=window.__xss||[]).push('{mark}')\">"
    if maxlen and maxlen < len(p): continue
    # minden táblában legfeljebb 40 sort módosítunk (a lista elejét), egy tranzakcióban; ha egy kényszer elutasítja, kihagyjuk
    rc, _, err = q(f"""UPDATE "{tbl}" SET "{col}" = $p${p}$p$ || COALESCE("{col}", '') WHERE ctid IN (SELECT ctid FROM "{tbl}" WHERE "{col}" IS NOT NULL LIMIT 40)""")
    (done if rc == 0 else failed).append(mark if rc == 0 else f'{mark}: {err.strip()[:120]}')
print(json.dumps({'seeded': len(done), 'skipped_by_constraint': len(failed), 'columns': done}, ensure_ascii=False, indent=1))
