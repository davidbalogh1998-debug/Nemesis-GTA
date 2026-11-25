import json, re, urllib.request, sys
import os; B=os.environ.get('NEMESIS_URL','http://localhost:8080')
def req(m,p,body=None,tok=None):
    r=urllib.request.Request(B+p,data=json.dumps(body).encode() if body is not None else None,method=m,headers={'content-type':'application/json','x-nemesis-client':'native',**({'authorization':'Bearer '+tok} if tok else {})})
    try: return json.loads(urllib.request.urlopen(r).read() or b'{}')
    except urllib.error.HTTPError as e: raise Exception(e.read().decode())
o=req('POST','/api/auth/login',{'login':'owner','password':'Tulajdonos2026'})['accessToken']
out=[]
for u,(ln,fn) in [('vevo1',('Kiss','Anna')),('vevo2',('Nagy','Péter'))]:
    try: req('POST','/api/auth/register',{'email':u+'@test.hu','username':u,'password':'Jelszo12345','birthYear':1995,'acceptRules':True})
    except Exception as e: print('reg',e)
    m=req('GET','/api/dev/mail?to='+u+'@test.hu'); tok=re.search(r'verify=([\w-]+)',m[0]['body_text']).group(1)
    try: req('POST','/api/auth/verify-email',{'token':tok})
    except Exception as e: pass
    t=req('POST','/api/auth/login',{'login':u,'password':'Jelszo12345'})['accessToken']
    me=req('GET','/api/auth/me',tok=t)
    if me['role']=='APPLICANT': req('POST',f"/api/admin/users/{me['id']}/role",{'role':'PLAYER','reason':'teszt'},o)
    t=req('POST','/api/auth/login',{'login':u,'password':'Jelszo12345'})['accessToken']
    cs=req('GET','/api/characters',tok=t)['items']
    c=cs[0] if cs else req('POST','/api/characters',{'lastName':ln,'firstName':fn,'birthDate':'1993-04-04','gender':'NO' if fn=='Anna' else 'FERFI','address':'XIII. kerület, Váci út 12.'},t)
    req('POST','/api/admin/economy/grant',{'characterId':c['id'],'amount':'120000000','reason':'Teszt tőke','idempotencyKey':'grant-e2e-'+u+str(__import__('time').time())},o)
    out.append(c['id'])
print(out)
