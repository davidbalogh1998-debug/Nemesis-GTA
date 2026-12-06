#!/usr/bin/env python3
"""
NEMESIS CORE 9.5 – FiveM-szerverkód HARNESS (NEM valódi FiveM-teszt).

A valódi nemesis-* erőforrások SZERVEROLDALI Lua-kódját futtatja (Lua 5.4, lupa) csonkolt FiveM-natívokkal, a VALÓDI NEMESIS API
ellen (FIVEM_PREVIEW=on, megjelölt FiveM-tesztadatbázis), valódi HMAC-aláírással és HTTP-vel. Két szimulált játékos.
A pozíciókat, járműveket és a játékbeli időt a szkript állítja; az utazási időt SQL-lel „tekeri”, mint az e2e tesztek.
Ami NEM ellenőrizhető így: a kliensoldali Lua (NUI, blipek, markerek, spawn), a OneSync, a valódi FXServer, a GTA V kliens.

Használat:  API=http://127.0.0.1:3100/api DATABASE_URL=postgresql://postgres@localhost:5432/nemesis_fivem \
            BRIDGE_KEY=nbk_... BRIDGE_SECRET=nbs_... python3 run_harness.py
"""
import json, os, sys, time, glob, subprocess, urllib.request, urllib.error
from lupa import lua54

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../..'))
RES = os.path.join(ROOT, 'fivem/resources/[nemesis]')
API = os.environ.get('API', 'http://127.0.0.1:3100/api')
DB = os.environ.get('DATABASE_URL', 'postgresql://postgres@localhost:5432/nemesis_fivem')
L = lua54.LuaRuntime(unpack_returned_tuples=True)
G = L.globals()
RESULTS, INBOX, DROPS = [], {}, {}
ENT = {}   # id -> {coords, model, plate, driver, state}
PLAYERS = {}  # src -> {name, ident, pos, veh}
nextEnt = [5000]

def check(name, cond, info=''):
    RESULTS.append((name, bool(cond), info)); print(('  ✓ ' if cond else '  ✗ ') + name + (f'  [{info}]' if info and not cond else ''))
def sql(q):
    return subprocess.run(['psql', DB, '-Atc', q], capture_output=True, text=True).stdout.strip()

def to_py(v):
    if lua54.lua_type(v) == 'table':
        keys = list(v.keys())
        if keys and all(isinstance(k, int) for k in keys) and sorted(keys) == list(range(1, len(keys) + 1)):
            return [to_py(v[k]) for k in sorted(keys)]
        return {str(k): to_py(v[k]) for k in keys if k != 'n'} if keys else {}
    return v
def to_lua(v):
    if isinstance(v, dict): return L.table_from({k: to_lua(x) for k, x in v.items()})
    if isinstance(v, list): return L.table_from([to_lua(x) for x in v])
    return v
def j_encode(t): return json.dumps(to_py(t), ensure_ascii=False)
def j_decode(s): return to_lua(json.loads(s))
G.json = L.table_from({'encode': j_encode, 'decode': j_decode})

CONV = {'nemesis_api_url': API, 'nemesis_bridge_key': os.environ.get('BRIDGE_KEY', ''), 'nemesis_bridge_secret': os.environ.get('BRIDGE_SECRET', ''), 'nemesis_debug': '0', 'onesync': 'on'}
G.__convar = lambda k: CONV.get(k)
G.__err = lambda m: print('LUA HIBA:', m)
G.__ident = lambda src, kind: PLAYERS.get(src, {}).get('ident') if kind == 'license' else None
G.__pname = lambda src: PLAYERS.get(src, {}).get('name')
G.__drop = lambda src, r: DROPS.__setitem__(src, r)
def client(target, name, packed):
    args = [to_py(packed[i]) for i in range(1, (packed['n'] or 0) + 1)]
    targets = list(PLAYERS) if target == -1 else [target]
    for t in targets: INBOX.setdefault(t, []).append((name, args))
G.__client = client
def exists(e):
    if e >= 1000 and e < 2000: return (e - 1000) in PLAYERS
    return e in ENT
def coords(e):
    if e >= 1000 and e < 2000:
        p = PLAYERS[e - 1000]; v = p.get('veh')
        return L.table_from(ENT[v]['coords'] if v and v in ENT else p['pos'])
    return L.table_from(ENT[e]['coords'])
G.__exists = exists; G.__coords = coords
G.__vehOf = lambda ped: PLAYERS.get(ped - 1000, {}).get('veh') or PLAYERS.get(ped - 1000, {}).get('lastveh') or 0
G.__driverOf = lambda v: (1000 + ENT[v]['driver']) if v in ENT and ENT[v].get('driver') else 0
def create_veh(model, x, y, z):
    nextEnt[0] += 1; e = nextEnt[0]; ENT[e] = {'model': model, 'coords': [x, y, z], 'plate': None, 'driver': None, 'state': {}}; return e
G.__createVeh = create_veh
G.__plate = lambda v, p: ENT[v].__setitem__('plate', p)
def enter(ped, v):
    src = ped - 1000; PLAYERS[src]['veh'] = v; PLAYERS[src]['lastveh'] = v; ENT[v]['driver'] = src; ENT[v]['coords'] = list(PLAYERS[src]['pos'])
G.__enter = enter
G.__delete = lambda e: ENT.pop(e, None)
G.__estate = lambda e, k, v: ENT.get(e, {}).get('state', {}).__setitem__(k, v)
G.__estateGet = lambda e, k: ENT.get(e, {}).get('state', {}).get(k)
def http(url, method, data, headers):
    req = urllib.request.Request(url, data=(data or '').encode('utf-8'), method=method, headers={k: v for k, v in to_py(headers).items()})
    try:
        with urllib.request.urlopen(req, timeout=20) as r: return r.status, r.read().decode('utf-8')
    except urllib.error.HTTPError as e: return e.code, e.read().decode('utf-8')
    except Exception as e: return 0, ''
G.__http = http

L.execute(open(os.path.join(os.path.dirname(__file__), 'fivem_stub.lua'), encoding='utf-8').read())
L.execute('''function PerformHttpRequest(url, cb, method, data, headers)
  local code, body = __http(url, method or 'GET', data or '', headers or {})
  SetTimeout(0, function() cb(code, body, {}, nil) end)
end''')
def load(res, files):
    G.CURRENT = res
    for f in files: L.execute(open(os.path.join(RES, res, f), encoding='utf-8').read())
load('nemesis-bridge', ['server/sha256.lua', 'server/main.lua'])
for r in ['nemesis-bank', 'nemesis-inventory', 'nemesis-phone', 'nemesis-vehicles', 'nemesis-fuel-preview', 'nemesis-taxi', 'nemesis-trucking', 'nemesis-robbery-preview', 'nemesis-police-preview']:
    load(r, ['server.lua'])

tick = lambda ms=0: L.eval('__tick')(ms)
def settle(ms=100, n=30):
    for _ in range(n): tick(ms)
def ev(src, name, *args): L.eval('__serverEvent')(src, name, *[to_lua(a) for a in args]); settle()
def take(src, name):
    out = [a for (n, a) in INBOX.get(src, []) if n == name]; INBOX[src] = [x for x in INBOX.get(src, []) if x[0] != name]; return out
def notes(src): return [a[1] for a in take(src, 'nemesis:notify')]
seq = [0]
def rpc(src, name, data):
    seq[0] += 1; ev(src, 'nemesis:rpc', seq[0], name, data)
    r = [a[1] for a in take(src, 'nemesis:rpc:res') if a and a[0] == seq[0]]
    return r[0] if r else None
CAT = None
def pt(code):
    p = next(x for x in CAT['points'] if x['code'] == code); return [p['x'], p['y'], p['z']]
def move(src, xyz):
    PLAYERS[src]['pos'] = list(xyz)
    v = PLAYERS[src].get('veh')
    if v in ENT: ENT[v]['coords'] = list(xyz)
def travel(src):   # az utazási idő „tekerése”: a munkamenet előző pozíciója a múltba kerül
    sql(f"UPDATE fivem_sessions SET pos_at = now() - interval '30 minutes', spawned_at = now() - interval '1 hour' WHERE user_id=(SELECT id FROM users WHERE username='{PLAYERS[src]['name']}') AND status<>'ENDED'")
def web_login(u, p):
    r = urllib.request.Request(API + '/auth/login', data=json.dumps({'login': u, 'password': p}).encode(), method='POST', headers={'Content-Type': 'application/json', 'x-nemesis-client': 'native'})
    return json.loads(urllib.request.urlopen(r).read())['accessToken']
def pair_code(u, p):
    t = web_login(u, p); r = urllib.request.Request(API + '/fivem/pair-code', data=b'{}', method='POST', headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + t})
    return json.loads(urllib.request.urlopen(r).read())['code']
def connect(src, code=None):
    out = {}
    def defer(*a): out['deferred'] = True
    def update(*a): pass
    def present(card, cb):
        out['card'] = True
        cb(L.table_from({'action': 'pair', 'code': code or 'ROSSZ-KOD1'}), '{}')
    def done(reason=None): out['done'] = reason or 'OK'
    d = L.table_from({'defer': lambda *a: defer(), 'update': lambda *a: update(), 'presentCard': present, 'done': done})
    L.eval('__serverEvent')(src, 'playerConnecting', PLAYERS[src]['name'], None, d); settle()
    return out

FUELN = 'hfuel' + str(int(time.time())); ATMN = 'hatm' + str(int(time.time())); FINEN = 'hfine' + str(int(time.time()))
def reset_test_fixtures():
    """Ismételt futtatás: a korábbi futások rendőrségi próbái büntetőpontot adnak a TESZT-karaktereknek, ami eléri a bevonási
    határt. Csak a harness teszt-fiókjain (is_test vagy teszt1/teszt2): a pontok lejárnak, a bevont jogosítvány visszaáll (teszt-fixture, nem játékszabály)."""
    t = "SELECT c.id FROM characters c JOIN users u ON u.id = c.user_id WHERE u.is_test OR u.username IN ('teszt1', 'teszt2')"
    sql(f"UPDATE license_points SET expires_at = now() - interval '1 second' WHERE expires_at > now() AND character_id IN ({t})")
    sql(f"UPDATE character_licenses SET status = 'VALID' WHERE type LIKE 'JOGOSITVANY_%' AND status = 'REVOKED' AND character_id IN ({t})")

def main():
    reset_test_fixtures()
    global CAT
    print('NEMESIS FiveM-szerverkód harness – NEM valódi FiveM-teszt (csonkolt natívok, valódi API + HMAC + HTTP)\n')
    settle(500, 6)
    CAT = to_py(L.eval('Catalog'))
    check('A bridge betöltötte a katalógust az API-ból (aláírt info-kérés)', CAT and len(CAT['points']) > 10)
    for src, name in [(1, 'teszt1'), (2, 'teszt2')]:
        PLAYERS[src] = {'name': name, 'ident': 'license:' + ('%040x' % (0xabc000 + src)), 'pos': [195.17, -933.77, 30.69]}
    # ---- 1. csatlakozás + párosítás (Adaptive Card), whitelist ----
    print('\n1) Csatlakozás, fiókpárosítás')
    for src in (1, 2):
        sql(f"UPDATE fivem_links SET revoked_at=now() WHERE user_id=(SELECT id FROM users WHERE username='{PLAYERS[src]['name']}') AND revoked_at IS NULL")
        sql(f"UPDATE fivem_sessions SET status='ENDED' WHERE user_id=(SELECT id FROM users WHERE username='{PLAYERS[src]['name']}')")
    sql("DELETE FROM crime_cooldowns")
    sql("DELETE FROM fivem_pair_codes"); sql("DELETE FROM fivem_pair_attempts")   # ismételt futtatás: a kódkérési korlát (5 / 10 perc) ne akadályozzon
    bad = connect(1, 'ROSSZ-KOD1')
    check('Hibás párosítókód → a csatlakozás elutasítva (3 próbálkozás után)', bad.get('card') and bad.get('done') != 'OK', str(bad))
    sql("DELETE FROM fivem_pair_attempts")
    r = connect(1, pair_code('teszt1', 'Jelszo12345'))
    check('Helyes, egyszer használatos kód → csatlakozás engedélyezve', r.get('done') == 'OK', str(r))
    r2 = connect(2, pair_code('teszt2', 'Jelszo12345')); check('Második játékos párosítva', r2.get('done') == 'OK', str(r2))
    # ---- 2. karakterválasztás, spawn ----
    print('\n2) Karakterválasztás, spawn, HUD')
    for src, cid in [(1, 'NB-10000'), (2, 'NB-10001')]:
        ev(src, 'nemesis-bridge:ready')
        ch = take(src, 'nemesis:characters'); check(f'Karakterlista érkezett (játékos {src})', ch and any(c['id'] == cid for c in to_py(ch[0][0]) or []), str(ch)[:200])
        ev(src, 'nemesis-bridge:select', cid)
        sp = take(src, 'nemesis:spawn'); check(f'Spawn a szerver által megadott ponton (játékos {src})', bool(sp), str(INBOX.get(src))[:200])
        if sp: move(src, [sp[0][0]['spawn']['x'], sp[0][0]['spawn']['y'], sp[0][0]['spawn']['z']])
    hud0 = to_py(take(1, 'nemesis:hud')) or []
    cash0 = int(sql("SELECT balance FROM ledger_accounts WHERE owner_id=(SELECT id FROM characters WHERE public_id='NB-10000') AND kind='CASH'"))
    settle(1000, 16)   # szívverés (15 mp)
    h = take(1, 'nemesis:hud'); check('Szívverés: a HUD valódi egyenleget kap (= főkönyv)', h and int(h[-1][0]['money']['cash']) == cash0, str(h)[:200])
    # ---- 3. párhuzamos munkamenet ----
    PLAYERS[3] = dict(PLAYERS[1]); PLAYERS[3]['pos'] = [0, 0, 0]
    r3 = connect(3); check('Ugyanazzal a fiókkal második csatlakozás → elutasítva (SESSION_ACTIVE)', r3.get('done') not in (None, 'OK') and 'már van aktív' in str(r3.get('done')), str(r3)); PLAYERS.pop(3)
    # ---- 4. bank ----
    print('\n4) Bank (ATM), RPC, ráta-korlát')
    res = rpc(1, 'bank.withdraw', {'amount': '5000'}); check('ATM nélkül nincs pénzfelvétel (NOT_AT_LOCATION)', res and 'NOT_AT_LOCATION' in str(res.get('error')), str(res))
    travel(1); move(1, pt('ATM_LEGIO'))
    res = rpc(1, 'bank.withdraw', {'amount': '5000', 'nonce': ATMN})
    cash1 = int(sql("SELECT balance FROM ledger_accounts WHERE owner_id=(SELECT id FROM characters WHERE public_id='NB-10000') AND kind='CASH'"))
    check('ATM-nél felvétel a főkönyvön (+5000 NFt készpénz)', res and res.get('status') == 'OK' and cash1 == cash0 + 5000, f'{res} {cash0}->{cash1}')
    res = rpc(1, 'bank.withdraw', {'amount': '5000', 'nonce': ATMN})
    cash2 = int(sql("SELECT balance FROM ledger_accounts WHERE owner_id=(SELECT id FROM characters WHERE public_id='NB-10000') AND kind='CASH'"))
    check('Ugyanaz a kérés újraküldve (azonos nonce) → visszajátszás, nincs második felvétel', res and res.get('replayed') and cash2 == cash1, str(res))
    res = rpc(1, 'nincs.ilyen', {}); check('Ismeretlen RPC elutasítva', res and 'UNKNOWN_RPC' in str(res.get('error')))
    for i in range(14): L.eval('__serverEvent')(1, 'nemesis:rpc', 900 + i, 'bank.summary', to_lua({}))
    settle(); rl = [a[1] for a in take(1, 'nemesis:rpc:res')]
    check('Ráta-korlát: 3 mp-en belül 12 kérés felett RATE_LIMIT', any('RATE_LIMIT' in str((x or {}).get('error')) for x in rl), str(rl)[:200])
    settle(1000, 4)
    # ---- 5. autó, kiadás, tankolás ----
    print('\n5) Autóvásárlás, kiadás, tankolás')
    ot = web_login(os.environ.get('OWNER_LOGIN', 'owner'), os.environ.get('OWNER_PASSWORD', 'Tulajdonos2026'))
    urllib.request.urlopen(urllib.request.Request(API + '/admin/economy/grant', data=json.dumps({'characterId': 'NB-10000', 'amount': '5000000', 'reason': 'Harness tesztkeret (kincstárból)', 'idempotencyKey': 'harness-grant-' + str(time.time())}).encode(), method='POST', headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + ot}))
    travel(1); move(1, pt('AUTOHAZ'))
    res = rpc(1, 'vehicle.buy', {'modelCode': 'PANNON_CITY', 'nonce': 'harness-buy-' + str(int(time.time()))})
    check('Autóvásárlás az autóháznál (katalógusár, bankszámláról)', res and res.get('status') == 'OK', str(res))
    vid = res['result']['vehicleId'] if res and res.get('result') else None
    ev(1, 'nemesis-vehicles:spawn', vid)
    out = take(1, 'nemesis-vehicles:out')
    veh = PLAYERS[1].get('veh')
    check('Kiadás: szerveroldali jármű a NEMESIS-rendszámmal (GTA-tábla ≤ 8 karakter)', out and veh and ENT[veh]['plate'] and len(ENT[veh]['plate']) <= 8, f'{out} {ENT.get(veh)}')
    travel(1); move(1, pt('KUT_GROVE'))
    settle(1000, 16)
    fuel_hb = sql(f"SELECT fuel_pct FROM fivem_vehicle_state WHERE vehicle_id='{vid}'")
    check('Fogyasztás a szerver által mért távolságból (a kliens nem adja meg)', fuel_hb and float(fuel_hb) < 35, fuel_hb)
    b0 = int(sql("SELECT balance FROM ledger_accounts WHERE owner_id=(SELECT id FROM characters WHERE public_id='NB-10000') AND kind='CHECKING'"))
    ev(1, 'nemesis-fuel:buy', None, 'CHECKING', FUELN)
    f = take(1, 'nemesis:fuel'); b1 = int(sql("SELECT balance FROM ledger_accounts WHERE owner_id=(SELECT id FROM characters WHERE public_id='NB-10000') AND kind='CHECKING'"))
    check('Tankolás a kútnál: fizetve, tele tank', f and abs(f[0][0] - 100) < 0.01 and b1 < b0, f'{f} {b0}->{b1} {notes(1)}')
    ev(1, 'nemesis-fuel:buy', None, 'CHECKING', FUELN)
    b2 = int(sql("SELECT balance FROM ledger_accounts WHERE owner_id=(SELECT id FROM characters WHERE public_id='NB-10000') AND kind='CHECKING'"))
    check('Ismételt tankolási esemény (azonos nonce) → nincs második terhelés', b2 == b1)
    # leadás
    travel(1); move(1, pt('PARKOLO_ALTA')); ev(1, 'nemesis-vehicles:store')
    check('Jármű leadása a garázsban (entitás törölve, állapot mentve)', veh not in ENT, str(notes(1)))
    PLAYERS[1]['veh'] = None; PLAYERS[1]['lastveh'] = None
    # ---- 6. taxi ----
    print('\n6) Taxi: műszak, fuvar, útvonal, kifizetés')
    travel(1); move(1, pt('TAXI_TELEP')); ev(1, 'nemesis-taxi:duty', True)
    check('Taxis műszak a telephelyen + sárga munkataxi', PLAYERS[1].get('veh') in ENT and ENT[PLAYERS[1]['veh']]['model'] == 'taxi', str(notes(1)))
    board = rpc(1, 'job.board', {'job': 'TAXI'})
    items = (board or {}).get('result', {}).get('items', [])
    tk = next((x for x in items if x['state'] == 'OPEN'), None) or (items[0] if items else None)
    check('Fuvarbörze: elérhető NPC-taxifuvar', tk is not None, str(board)[:300])
    if tk:
        cl = rpc(1, 'job.claim', {'job': 'TAXI', 'task': tk['task']})
        route = take(1, 'nemesis-job:route')
        check('Fuvar felvéve, az útvonalat a szerver adta', cl and cl.get('status') == 'OK' and route, str(cl)[:300])
        p0, p1 = cl['result']['route'][0], cl['result']['route'][1]
        travel(1); move(1, [p0['x'], p0['y'], p0['z']]); ev(1, 'nemesis-taxi:progress', tk['task'])
        pr = take(1, 'nemesis-job:progress'); check('Utasfelvétel a felvételi ponton (szerveroldali pozíció)', pr and pr[0][2].get('state') == 'PICKED_UP', str(pr) + str(notes(1)))
        travel(1); move(1, [p1['x'], p1['y'], p1['z']]); ev(1, 'nemesis-taxi:progress', tk['task'])
        n = notes(1); check('Túl gyors leadás elutasítva (TOO_EARLY / TOO_FAST)', any('gyors' in x or 'legalább' in x for x in n), str(n))
        sql(f"UPDATE wf_tasks SET state_at = now() - interval '10 minutes' WHERE public_id='{tk['task']}'")
        sql(f"UPDATE fivem_job_routes SET reached = jsonb_set(reached, '{{0,at}}', to_jsonb((now() - interval '10 minutes')::text)) WHERE task_id=(SELECT id FROM wf_tasks WHERE public_id='{tk['task']}')")
        biz0 = int(sql("SELECT a.balance FROM businesses b JOIN ledger_accounts a ON a.id=b.account_id WHERE b.name LIKE 'Sárga Taxi%'"))
        travel(1); ev(1, 'nemesis-taxi:progress', tk['task'])
        pr = take(1, 'nemesis-job:progress')
        biz1 = int(sql("SELECT a.balance FROM businesses b JOIN ledger_accounts a ON a.id=b.account_id WHERE b.name LIKE 'Sárga Taxi%'"))
        st = sql(f"SELECT state || '/' || coalesce(verified_by,'') FROM wf_tasks WHERE public_id='{tk['task']}'")
        check('Leadás: a szerver igazolta (VERIFIED/ADAPTER), a cég megkapta a fedezett NPC-díjat', st == 'VERIFIED/ADAPTER' and biz1 > biz0, f'{st} {biz0}->{biz1} {notes(1)}')
        travel(1); ev(1, 'nemesis-taxi:progress', tk['task'])
        biz2 = int(sql("SELECT a.balance FROM businesses b JOIN ledger_accounts a ON a.id=b.account_id WHERE b.name LIKE 'Sárga Taxi%'"))
        check('Ismételt teljesítés → nincs második kifizetés', biz2 == biz1)
    ev(1, 'nemesis-taxi:duty', False)
    check('Műszak vége: a munkataxi törölve', not any(e.get('model') == 'taxi' for e in ENT.values()), str(notes(1)))
    PLAYERS[1]['veh'] = None; PLAYERS[1]['lastveh'] = None
    # ---- 7. fiktív esemény + rendőr (két játékos) ----
    print('\n7) Fiktív esemény és rendőrségi intézkedés két játékossal')
    travel(2); move(2, pt('RENDORSEG')); ev(2, 'nemesis-police:duty', True)
    n2 = notes(2); check('Rendőr szolgálatba lép a kapitányságon', any('Szolgálatban' in x for x in n2), str(n2))
    # ismételt futtatáskor a helyszín napi korlátja (farmolás elleni védelem) jogosan tiltana: a korábbi futásokat egy nappal visszadátumozzuk
    sql("UPDATE crime_runs SET created_at = created_at - interval '2 days', started_at = started_at - interval '2 days' WHERE created_at > now() - interval '1 day'")
    sql("DELETE FROM crime_cooldowns")
    travel(1); move(1, pt('RABLAS_ABC')); ev(1, 'nemesis-rob:start')
    al = take(2, 'nemesis-police:alert'); check('A szolgálatban lévő rendőr riasztást kap', bool(al), str(INBOX.get(2))[:200])
    stg = take(1, 'nemesis-rob:stage'); check('Fiktív esemény elindult (ERKEZES)', stg and stg[0][1]['stage']['code'] == 'ERKEZES', str(stg) + str(notes(1)))
    ev(1, 'nemesis-rob:step')
    stg = take(1, 'nemesis-rob:stage'); check('Helyszínre érkezés igazolva → KASSZA', stg and stg[0][1]['stage']['code'] == 'KASSZA', str(stg) + str(notes(1)))
    ev(1, 'nemesis-rob:step'); pz = take(1, 'nemesis-rob:puzzle')
    check('Kódfejtő fejtörő a szervertől (megoldás nélkül)', pz and 'solution' not in json.dumps(pz), str(pz)[:200])
    if pz:
        ixid = pz[0][1]['interaction']['id']; run = pz[0][0]
        sol = json.loads(subprocess.run(['node', '-e', f"const {{UwCore}}=require('{ROOT}/apps/api/dist/underworld/uw.core');const c=Object.create(UwCore.prototype);const s=process.argv[1].split('|');console.log(JSON.stringify(c.puzzle(s[0],'stage'+s[1],'KODFEJTES',2).solution))", sql(f"SELECT seed||'|'||stage_index FROM crime_runs WHERE public_id='{run}'")], capture_output=True, text=True).stdout or 'null')
        ev(1, 'nemesis-rob:guess', [0] * len(sol or [0, 0, 0, 0])); fb = take(1, 'nemesis-rob:feedback')
        check('Tipp → szerveroldali találat-visszajelzés', fb and 'exact' in fb[0][0], str(fb))
        sql(f"UPDATE interaction_runs SET completes_at = now() - interval '1 second' WHERE public_id='{ixid}'")
        ev(1, 'nemesis-rob:guess', sol); ev(1, 'nemesis-rob:submit', ixid, sol)
        stg = take(1, 'nemesis-rob:stage'); check('Kassza nyitva → MENEKULES', stg and stg[-1][1]['stage']['code'] == 'MENEKULES', str(stg) + str(notes(1)))
        ev(1, 'nemesis-rob:step', True); check('A helyszín közelében a menekülés nem fogadható el', not take(1, 'nemesis-rob:end'))
        travel(1); move(1, [400.0, -1339.0, 29.5]); ev(1, 'nemesis-rob:step', True)
        end = take(1, 'nemesis-rob:end'); check('Menekülés a szerver által mért távolságból → az esemény lezárul', bool(end), str(notes(1)))
    travel(1); move(1, [400.0, -1339.0, 29.5]); travel(2); move(2, [397.0, -1339.0, 29.5])
    ev(2, 'nemesis-police:idcheck', 1); n2 = notes(2)
    check('Igazoltatás közelről (szerveroldali pozíciók)', any('Igazoltatás:' in x and 'NB-10000' in x for x in n2), str(n2))
    ev(2, 'nemesis-police:arrest'); cf = take(1, 'nemesis-police:cuffed')
    check('Elfogás → a gyanúsított kliense megkapja az állapotot', cf and cf[0][0] is True, str(notes(2)))
    ev(2, 'nemesis-police:fine', 1, 'NKRESZ-1', '1000', 'Tartományon kívül', 'harness-fine-0000')
    check('Jogszabályi sávon kívüli bírság elutasítva (FINE_RANGE)', any('15000' in x for x in notes(2)))
    nb = sql("SELECT count(*) FROM fines f JOIN characters c ON c.id=f.character_id WHERE c.public_id='NB-10000'")
    ev(2, 'nemesis-police:fine', 1, 'NKRESZ-1', '15000', 'Gyorshajtás (fiktív)', FINEN); ev(2, 'nemesis-police:fine', 1, 'NKRESZ-1', '15000', 'x', FINEN)
    nf = sql("SELECT count(*) FROM fines f JOIN characters c ON c.id=f.character_id WHERE c.public_id='NB-10000'")
    nf = str(int(nf) - int(nb))
    check('Virtuális bírság egyszer (azonos nonce kétszer küldve)', nf == '1', nf)
    ev(2, 'nemesis-police:release'); ev(1, 'nemesis-police:idcheck', 2)
    check('Nem rendőr nem igazoltathat', any('jogosultság' in x or 'IC' in x for x in notes(1)))
    move(2, [800.0, -1339.0, 29.5]); travel(2); ev(2, 'nemesis-police:idcheck', 1)
    check('Távoli célszemély nem igazoltatható (TOO_FAR)', any('messze' in x for x in notes(2)))
    # ---- 8. kilépés, újracsatlakozás, perzisztencia ----
    print('\n8) Kilépés, újracsatlakozás, perzisztencia')
    travel(1); move(1, [215.5, -905.5, 30.7]); settle(1000, 16)
    L.eval('__serverEvent')(1, 'playerDropped', 'Kilépett'); settle()
    st = sql("SELECT status FROM fivem_sessions WHERE user_id=(SELECT id FROM users WHERE username='teszt1') ORDER BY started_at DESC LIMIT 1")
    check('Kilépés: a munkamenet lezárva', st == 'ENDED', st)
    r = connect(1); check('Újracsatlakozás kód nélkül (párosított fiók)', r.get('done') == 'OK' and not r.get('card'), str(r))
    ev(1, 'nemesis-bridge:ready'); take(1, 'nemesis:characters'); ev(1, 'nemesis-bridge:select', 'NB-10000'); sp = take(1, 'nemesis:spawn')
    check('Az utolsó (szerver által mentett) pozícióban spawnol', sp and abs(sp[0][0]['spawn']['x'] - 215.5) < 0.01, str(sp)[:200])
    cash_web = sql("SELECT balance FROM ledger_accounts WHERE owner_id=(SELECT id FROM characters WHERE public_id='NB-10000') AND kind='CASH'")
    check('Az egyenleg a weben (főkönyv) ugyanaz, mint a játékbeli HUD-adat', sp and str(sp[0][0]['state']['money']['cash']) == cash_web, f"{sp and sp[0][0]['state']['money']} {cash_web}")
    ok = sum(1 for r in RESULTS if r[1]); print(f'\nÖsszesen: {ok}/{len(RESULTS)} ellenőrzés sikeres (NEM valódi FiveM-teszt).')
    json.dump([{'name': n, 'ok': o, 'info': i} for n, o, i in RESULTS], open(os.environ.get('OUT', '/tmp/fivem-harness.json'), 'w'), ensure_ascii=False, indent=1)
    sys.exit(0 if ok == len(RESULTS) else 1)

main()
