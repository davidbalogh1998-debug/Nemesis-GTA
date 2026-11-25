import os
import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']); pg=await b.new_page(viewport={'width':1500,'height':980}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    await pg.goto(os.environ.get('NEMESIS_URL','http://localhost:8080')+'/'); await pg.wait_for_timeout(1500)
    await pg.fill('#lu','owner'); await pg.fill('#lp','Tulajdonos2026'); await pg.click('[data-a=liveLogin]'); await pg.wait_for_timeout(1800)
    await pg.click('[data-a=liveAdminOnly]'); await pg.wait_for_timeout(2500); await pg.screenshot(path='/tmp/o1.png', full_page=True)
    await pg.click('[data-a=admTab][data-k=settings]'); await pg.wait_for_timeout(1800); await pg.screenshot(path='/tmp/o2.png')
    await pg.click('[data-a=admSet][data-k=marketplace_fee_bps]'); await pg.wait_for_timeout(400); await pg.fill('#ov [name=val]','250'); await pg.fill('#ov [name=reason]','Díjemelés a pénzmennyiség szűkítésére'); await pg.click('#ov .mf button >> nth=1'); await pg.wait_for_timeout(1500)
    await pg.screenshot(path='/tmp/o3.png', full_page=True)
    await pg.click('[data-a=admTab][data-k=mapedit]'); await pg.wait_for_timeout(5000)
    await pg.click('[data-a=edNew]'); await pg.wait_for_timeout(800)
    box=await pg.locator('#mapslot').bounding_box()
    await pg.mouse.click(box['x']+box['width']*0.55, box['y']+box['height']*0.5); await pg.wait_for_timeout(1500)
    await pg.fill('#edName','Duna-parti penthouse'); await pg.select_option('#edType','APARTMENT')
    await pg.click('[data-a=edDraw][data-k=start]'); await pg.wait_for_timeout(300)
    for dx,dy in [(0.53,0.47),(0.58,0.47),(0.58,0.53),(0.53,0.53)]:
      await pg.mouse.click(box['x']+box['width']*dx, box['y']+box['height']*dy); await pg.wait_for_timeout(500)
    await pg.click('[data-a=edDraw][data-k=done]'); await pg.wait_for_timeout(500)
    await pg.fill('#edPPrice','185000000'); await pg.fill('#edReason','Új prémium lakás')
    await pg.screenshot(path='/tmp/o4.png')
    await pg.click('[data-a=edSave]'); await pg.wait_for_timeout(2500); await pg.screenshot(path='/tmp/o5.png')
    await pg.click('[data-a=admTab][data-k=users]'); await pg.wait_for_timeout(1500)
    await pg.click('[data-a=admDossier] >> nth=0'); await pg.wait_for_timeout(1500); await pg.screenshot(path='/tmp/o6.png')
    print(errs); await b.close()
asyncio.run(main())
