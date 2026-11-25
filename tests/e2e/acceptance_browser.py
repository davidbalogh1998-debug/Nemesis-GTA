import asyncio
from playwright.async_api import async_playwright
import os; B=os.environ.get('NEMESIS_URL','http://localhost:8080')
errs=[]
async def login(b,u):
    ctx=await b.new_context(viewport={'width':1500,'height':920}); pg=await ctx.new_page()
    pg.on('pageerror',lambda e:errs.append(u+': '+str(e)))
    await pg.goto(B+'/'); await pg.wait_for_timeout(1500)
    await pg.fill('#lu',u); await pg.fill('#lp','Jelszo12345'); await pg.click('[data-a=liveLogin]'); await pg.wait_for_timeout(2500)
    return pg
async def nav(pg,h): await pg.click(f'#nav a[href="#{h}"]'); await pg.wait_for_timeout(1800)
async def ok(pg):  # confirmBox második gombja
    await pg.click('#ov .mf button >> nth=1'); await pg.wait_for_timeout(1800)
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    a=await login(b,'vevo1')
    await pg_shot(a,'/tmp/e0.png')
    # 1) autóvásárlás
    await nav(a,'jarmuvek'); await a.click('main [data-a=lDealer] >> nth=0'); await a.wait_for_timeout(1200)
    await a.select_option('#ov [name=color]','Piros'); await a.screenshot(path='/tmp/e1.png')
    await a.click('#ov [data-a=lBuyCar][data-k=MATRA_GT]'); await a.wait_for_timeout(600); await ok(a)
    await a.wait_for_timeout(1500); await a.screenshot(path='/tmp/e2.png')
    # 2) meghirdetés
    await a.click('main [data-a=lSell] >> nth=0'); await a.wait_for_timeout(500)
    await a.fill('#ov [name=price]','27500000'); await a.fill('#ov [name=desc]','Első tulajdonostól, garázsban tartott.')
    await a.click('#ov .mf button >> nth=1'); await a.wait_for_timeout(2000); await a.screenshot(path='/tmp/e3.png')
    # 3) ingatlanvásárlás a térképről
    await nav(a,'terkep'); await a.wait_for_timeout(4000)
    await a.click('[data-a=lMapF][data-k=bank]'); await a.wait_for_timeout(300)
    btn=a.locator('.mplist [data-a=lMapSel]').filter(has_text=' NFt').first; await btn.click(); await a.wait_for_timeout(2500)
    await a.screenshot(path='/tmp/e4.png')
    await a.click('main [data-a=lBuyProp]'); await a.wait_for_timeout(500); await ok(a); await a.wait_for_timeout(2500)
    await a.screenshot(path='/tmp/e5.png')
    await nav(a,'ingatlanok'); await a.screenshot(path='/tmp/e6.png')
    # 4) tárgyak: bolt + átadás
    await nav(a,'targyak'); await a.click('main [data-a=lShop] >> nth=0'); await a.wait_for_timeout(1200)
    await a.select_option('#ov [name=pay]','CHECKING'); await a.fill('#q_TELEFON','1'); await a.click('#ov [data-a=lShopBuy][data-k=TELEFON]'); await a.wait_for_timeout(1200)
    await a.fill('#q_VIZ','6'); await a.click('#ov [data-a=lShopBuy][data-k=VIZ]'); await a.wait_for_timeout(1200)
    await a.click('#ov .mf button >> nth=0'); await a.wait_for_timeout(1800)
    await a.click('.slot[data-a=lInvSel] >> nth=0'); await a.wait_for_timeout(600)
    await a.screenshot(path='/tmp/e7.png')
    vz=a.locator('.slot[data-a=lInvSel]').filter(has_text='Ásványvíz').first; await vz.click(); await a.wait_for_timeout(500)
    await a.click('main [data-a=lInvGive]'); await a.wait_for_timeout(400)
    await a.fill('#giveTo','NB-10605'); await a.wait_for_timeout(700); await a.fill('#ov [name=qty]','2'); await a.screenshot(path='/tmp/e8.png')
    await a.click('#ov .mf button >> nth=1'); await a.wait_for_timeout(2000)
    # 5) B: piactér vásárlás
    bb=await login(b,'vevo2')
    await nav(bb,'piacter'); await bb.wait_for_timeout(1500); await bb.screenshot(path='/tmp/e9.png')
    await bb.click('main [data-a=lBuyL] >> nth=0'); await bb.wait_for_timeout(500); await bb.screenshot(path='/tmp/e10.png'); await ok(bb); await bb.wait_for_timeout(2500)
    await nav(bb,'jarmuvek'); await bb.screenshot(path='/tmp/e11.png')
    await nav(bb,'targyak'); await bb.screenshot(path='/tmp/e12.png')
    await nav(bb,'fooldal'); await bb.wait_for_timeout(1000); await bb.screenshot(path='/tmp/e13.png')
    await nav(a,'piacter'); await a.click('[data-a=lMkTab][data-k=HIST]'); await a.wait_for_timeout(1800); await a.screenshot(path='/tmp/e14.png')
    await b.close(); print('ERRORS',errs)
async def pg_shot(pg,p): await pg.screenshot(path=p)
asyncio.run(main())
