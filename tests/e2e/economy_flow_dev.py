"""CORE 3.0 – a 15. pont elfogadási folyamata a futó fejlesztői szerveren, HTTP API-n keresztül (nem jest).
Létrehoz: termelő céget (vevo1), boltot (vevo2), fuvarozót és dolgozót (teszt-fiókok), és végigviszi a folyamatot."""
import json, re, time, urllib.request, os, subprocess, hashlib, hmac
B=os.environ.get('NEMESIS_URL','http://localhost:8080'); K=str(int(time.time()))
def req(m,p,body=None,tok=None,raw=None,hdr=None):
    data=raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    r=urllib.request.Request(B+p,data=data,method=m,headers={'content-type':'application/json','x-nemesis-client':'native',**({'authorization':'Bearer '+tok} if tok else {}),**(hdr or {})})
    try: return json.loads(urllib.request.urlopen(r).read() or b'{}')
    except urllib.error.HTTPError as e: raise Exception(f'{m} {p} → {e.code} {e.read().decode()}')
def psql(q): return subprocess.run(['psql','-U','postgres','-h','localhost','-tA','nemesis_dev','-c',q],capture_output=True,text=True).stdout.strip()
o=req('POST','/api/auth/login',{'login':'owner','password':'Tulajdonos2026'})['accessToken']
def player(u,ln,fn,test=False):
    try: req('POST','/api/auth/register',{'email':u+'@test.hu','username':u,'password':'Jelszo12345','birthYear':1995,'acceptRules':True})
    except Exception: pass
    m=req('GET','/api/dev/mail?to='+u+'@test.hu')
    try: req('POST','/api/auth/verify-email',{'token':re.search(r'verify=([\w-]+)',m[0]['body_text']).group(1)})
    except Exception: pass
    t=req('POST','/api/auth/login',{'login':u,'password':'Jelszo12345'})['accessToken']; me=req('GET','/api/auth/me',tok=t)
    if me['role']=='APPLICANT': req('POST',f"/api/admin/users/{me['id']}/role",{'role':'PLAYER','reason':'gazdasági teszt'},o)
    if test: psql(f"UPDATE users SET is_test=true WHERE id='{me['id']}'")
    t=req('POST','/api/auth/login',{'login':u,'password':'Jelszo12345'})['accessToken']
    cs=req('GET','/api/characters',tok=t)['items']
    c=cs[0] if cs else req('POST','/api/characters',{'lastName':ln,'firstName':fn,'birthDate':'1992-02-02','gender':'FERFI','address':'XI. kerület, Bartók Béla út 5.'},t)
    return {'t':t,'c':c['id']}
A=player('vevo1','Kiss','Anna'); R=player('vevo2','Nagy','Péter'); C=player('fuvar1','Fuvaros','Gábor',True); W=player('dolgozo1','Munkás','Bence',True)
for p in (C,W): req('POST','/api/admin/economy/grant',{'characterId':p['c'],'amount':'2000000','reason':'Teszt tőke','idempotencyKey':'g3-'+p['c']+K},o)
free=req('GET','/api/businesses/free-locations',tok=A['t'])['items']
pick=lambda ty:[l for l in free if l['type']==ty]
def found(p,name,form,cap,hq):
    mine=req('GET',f"/api/businesses?characterId={p['c']}",tok=p['t'])['items']
    ex=[b for b in mine if b['name']==name]
    if ex: return ex[0]['publicId']
    return req('POST','/api/businesses',{'characterId':p['c'],'name':name,'legalForm':form,'capital':cap,'hqLocationId':hq,'idempotencyKey':'f-'+name+K},A['t'] if p is A else p['t'])['publicId']
fac=pick('FACTORY')[0]['public_id'] if pick('FACTORY') else None
wh=pick('WAREHOUSE'); shops=pick('SHOP'); wp=pick('WORKPLACE')
alfa=found(A,'Kiss Malom Kft.','KFT','3000000',wp[0]['public_id'])
beta=found(R,'Nagy ABC','EV','800000',shops[0]['public_id'] if False else wp[1]['public_id'])
gamma=found(C,'Gábor Fuvar','EV','300000',wh[0]['public_id'])
def detail(p,b): return req('GET',f"/api/businesses/{b}?characterId={p['c']}",tok=p['t'])
d=detail(A,alfa)
if not [s for s in d['sites'] if s['kind']=='FACTORY']: req('POST',f'/api/businesses/{alfa}/sites',{'characterId':A['c'],'locationId':fac,'kind':'FACTORY','name':'Csepeli malom'},A['t'])
d=detail(R,beta)
if not [s for s in d['sites'] if s['kind']=='SHOP']: req('POST',f'/api/businesses/{beta}/sites',{'characterId':R['c'],'locationId':shops[0]['public_id'],'kind':'SHOP','name':'Nagy ABC – Bartók'},R['t'])
for p,b,ty in [(A,alfa,'GYARTAS'),(R,beta,'KERESKEDELMI'),(R,beta,'ELELMISZER'),(C,gamma,'SZALLITMANYOZAS')]: req('POST',f'/api/businesses/{b}/licenses',{'characterId':p['c'],'type':ty,'idempotencyKey':'lic-'+b+ty},p['t'])
da=detail(A,alfa); factory=[s for s in da['sites'] if s['kind']=='FACTORY'][0]
db_=detail(R,beta); shop=[s for s in db_['sites'] if s['kind']=='SHOP'][0]
# felvétel
if not da['employees']:
    post=req('POST','/api/jobs/postings',{'characterId':A['c'],'businessId':alfa,'jobCode':'GYARI','rate':'2600','slots':2,'locationId':factory['locationId'],'title':'Malomipari gépkezelő'},A['t'])['publicId']
    app=req('POST',f'/api/jobs/postings/{post}/apply',{'characterId':W['c'],'message':'Két év üzemi tapasztalat.'},W['t'])['applicationId']
    req('POST',f'/api/jobs/applications/{app}/decide',{'characterId':A['c'],'accept':True},A['t'])
    req('POST','/api/jobs/postings',{'characterId':A['c'],'businessId':alfa,'jobCode':'RAKTAROS','slots':1,'locationId':factory['locationId']},A['t'])
ct=detail(A,alfa)['employees'][0]['contract']
src=[s for s in req('GET','/api/production/sources')['items'] if s['item_code']=='BUZA'][0]
print('import',req('POST',f'/api/businesses/{alfa}/import',{'characterId':A['c'],'sourceCode':src['code'],'quantity':400,'siteId':factory['id'],'idempotencyKey':'imp'+K},A['t']))
o1=req('POST',f'/api/businesses/{alfa}/production',{'characterId':A['c'],'recipeCode':'ORLES','batches':4,'siteId':factory['id'],'idempotencyKey':'prod'+K},A['t']); print('gyártás',o1)
psql("UPDATE scheduled_events SET run_at=now() - interval '1 second' WHERE kind='PRODUCTION_COMPLETE' AND status='PENDING'")
print('tick',req('POST','/api/owner/economy/scheduler/tick',{},o))
stock=[s for s in detail(A,alfa)['stock'] if s['item']=='LISZT']; print('liszt készlet',stock)
sh=req('POST',f'/api/businesses/{alfa}/shipments',{'characterId':A['c'],'fromSiteId':factory['id'],'toSiteId':shop['locationId'],'items':[{'item':'LISZT','qty':300}],'fee':'45000','goodsValue':'96000','deadlineHours':48,'idempotencyKey':'ship'+K},A['t']); print('fuvar',sh)
req('POST',f"/api/shipments/{sh['publicId']}/accept",{'characterId':C['c'],'carrierBusinessId':gamma},C['t'])
req('POST',f"/api/shipments/{sh['publicId']}/pickup",{'characterId':C['c']},C['t'])
# lerakodás a Mock Game Adapteren (HMAC-aláírt bridge-esemény)
cl=req('POST','/api/owner/economy/bridge/clients',{'name':'Dev mock adapter '+K,'mode':'MOCK','reason':'fejlesztői folyamatteszt'},o)
ev=json.dumps({'eventId':'dlv-'+K,'apiVersion':'1','type':'SHIPMENT_DELIVER','occurredAt':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'payload':{'characterId':C['c'],'shipmentId':sh['publicId'],'damagePct':2}})
ts=str(int(time.time())); sig=hmac.new(hashlib.sha256(cl['secret'].encode()).hexdigest().encode(),f'{ts}.{ev}'.encode(),hashlib.sha256).hexdigest()
print('bridge',req('POST','/api/bridge/v1/events',raw=ev.encode(),hdr={'X-Bridge-Key':cl['keyId'],'X-Bridge-Timestamp':ts,'X-Bridge-Signature':sig}))
print('átvétel',req('POST',f"/api/shipments/{sh['publicId']}/receive",{'characterId':R['c']},R['t']))
shops_=req('GET','/api/shops')['items']; myshop=[s for s in shops_ if s['business_id']==beta]
bol=myshop[0]['public_id'] if myshop else req('POST',f'/api/shops/open/{beta}',{'characterId':R['c'],'siteId':shop['id'],'shopType':'ELELMISZER','name':'Nagy ABC'},R['t'])['publicId']
req('POST',f'/api/shops/{bol}/prices',{'characterId':R['c'],'itemCode':'LISZT','price':'520'},R['t'])
print('vásárlás',req('POST',f'/api/shops/{bol}/buy',{'characterId':A['c'],'itemCode':'LISZT','quantity':5,'payMethod':'CASH','idempotencyKey':'buy'+K},A['t']))
print('műszak',req('POST','/api/jobs/mock-shift',{'characterId':W['c'],'contractId':ct,'action':'START'},W['t']))
print('műszak vége',req('POST','/api/jobs/mock-shift',{'characterId':W['c'],'contractId':ct,'action':'END','minutes':240},W['t']))
print('bér',req('POST',f'/api/businesses/{alfa}/payroll',{'characterId':A['c'],'idempotencyKey':'pay'+K},A['t']))
print('ellenőrzés',req('GET','/api/admin/economy/verify',tok=o))
print('főkönyv összeg',psql('SELECT SUM(balance) FROM ledger_accounts'))
print('készlet-audit eltérés',psql("SELECT count(*) FROM stock s WHERE quantity <> (SELECT COALESCE(SUM(delta),0) FROM stock_movements m WHERE m.site_id=s.site_id AND m.item_code=s.item_code AND reason<>'SHIPMENT_LOSS')"))
print(json.dumps({'alfa':alfa,'beta':beta,'gamma':gamma,'shop':bol},ensure_ascii=False))
