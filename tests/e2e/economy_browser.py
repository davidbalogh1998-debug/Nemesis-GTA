"""CORE 3.0 webes oldalak böngészős ellenőrzése (Playwright, valódi API): minden új oldal betölt, JS-hiba nélkül; néhány űrlap végigkattintva."""
import os, asyncio
from playwright.async_api import async_playwright
URL=os.environ.get('NEMESIS_URL','http://localhost:8080'); OUT=os.environ.get('SHOTS','/tmp/e3')
os.makedirs(OUT,exist_ok=True)
async def login(pg,u,p):
    await pg.goto(URL+'/'); await pg.wait_for_timeout(1500)
    await pg.fill('#lu',u); await pg.fill('#lp',p); await pg.click('[data-a=liveLogin]'); await pg.wait_for_timeout(2500)
async def shot(pg,name,wait=1800):
    await pg.wait_for_timeout(wait); await pg.screenshot(path=f'{OUT}/{name}.png',full_page=True)
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    errs=[]; res={}
    pg=await b.new_page(viewport={'width':1500,'height':980}); pg.on('pageerror',lambda e:errs.append('vevo1: '+str(e)))
    await login(pg,'vevo1','Jelszo12345')
    await shot(pg,'01_fopult',4500)
    res['fopult_mapslot']=await pg.locator('#mapslot').count()
    res['fopult_demo_markers']=await pg.locator('#dmapin .mk').count()
    for h in ['vallalkozasok','munka','allasok','fuvar','boltok','hitelek','adozas','statisztika','ugyintezes']:
        await pg.goto(URL+'/#'+h); await shot(pg,'02_'+h)
        res[h]=await pg.locator('#view .hero h1').inner_text()
    await pg.goto(URL+'/#vallalkozasok'); await pg.wait_for_timeout(1500)
    for k in ['fin','raktar','fuvar','munka','bolt']:
        await pg.click(f'[data-a=e3Tab][data-k={k}]'); await shot(pg,'03_biz_'+k,1500)
    # UI-űrlap: bolti vásárlás modállal
    await pg.goto(URL+'/#boltok'); await pg.wait_for_timeout(1500)
    await pg.click('[data-a=e3Shop] >> nth=0'); await pg.wait_for_timeout(1500)
    await pg.click('[data-a=e3Buy] >> nth=0'); await pg.wait_for_timeout(500)
    await pg.fill('#ov [name=qty]','2'); await pg.click('#ov [data-mb="1"]'); await pg.wait_for_timeout(2000)
    res['vasarlas_toast']=await pg.locator('.toast').last.inner_text() if await pg.locator('.toast').count() else ''
    await shot(pg,'04_bolt_vasarlas',500)
    # hitelkalkulátor
    await pg.goto(URL+'/#hitelek'); await pg.wait_for_timeout(1500); await pg.click('[data-a=e3Loan]'); await pg.wait_for_timeout(400)
    await pg.click('#ov [data-a=e3Calc]'); await pg.wait_for_timeout(1200); res['kalkulacio']=await pg.locator('#e3calc').inner_text()
    await shot(pg,'05_hitel_kalk',300)
    await pg.close()
    # dolgozó: Munkahelyem (Mock Adapter gombok teszt-fiókon)
    pg=await b.new_page(viewport={'width':1500,'height':980}); pg.on('pageerror',lambda e:errs.append('dolgozo1: '+str(e)))
    await login(pg,'dolgozo1','Jelszo12345'); await pg.goto(URL+'/#munka'); await shot(pg,'06_munkahelyem',2500)
    res['mock_gomb']=await pg.locator('[data-a=e3Shift]').count()
    await pg.close()
    # tulajdonos: Élő gazdaság fül
    pg=await b.new_page(viewport={'width':1500,'height':980}); pg.on('pageerror',lambda e:errs.append('owner: '+str(e)))
    await login(pg,'owner','Tulajdonos2026')
    if await pg.locator('[data-a=liveAdminOnly]').count(): await pg.click('[data-a=liveAdminOnly]'); await pg.wait_for_timeout(1500)
    await pg.goto(URL+'/#admin'); await pg.wait_for_timeout(1500)
    await pg.click('[data-a=admTab][data-k=eco3]'); await shot(pg,'07_owner_eco3',3500)
    await pg.click('[data-a=e3Kind][data-k=jobs]'); await shot(pg,'08_owner_jobs',2500)
    res['owner_tabla_sorok']=await pg.locator('#view table.tbl tbody tr').count()
    print(res); print('JS-hibák:',errs); await b.close()
asyncio.run(main())
