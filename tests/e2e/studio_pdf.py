import asyncio
from playwright.async_api import async_playwright
BASE='http://localhost:4173/'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':1400,'height':1000}, accept_downloads=True)
        pg = await ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE); await pg.wait_for_selector('text=Welcome')
        for _ in range(3): await pg.click('text=Next →')
        await pg.check('text=Add starter drafts'); await pg.click('button:has-text("Finish")'); await pg.wait_for_selector('.side')
        await pg.evaluate("""async()=>{const r=window.__repo; await r.setStatus('ref-nih-ods-magnesium','published'); await r.update('mineral-magnesium',{data:{name:{en:'Magnesium',sw:'Magnesiamu'}},review:'reviewed'}); await r.setStatus('mineral-magnesium','published');}""")
        await pg.goto(BASE+'#/admin/studio'); await pg.wait_for_selector('text=Template')
        await pg.fill('input[placeholder="Search…"]','magnesium'); await pg.select_option('select[size="5"]', index=0)
        await pg.click('button:has-text("Generate slides")'); await pg.wait_for_selector('canvas')
        await pg.wait_for_timeout(300)
        await pg.locator('canvas').screenshot(path='/tmp/shots/s1.png')
        await pg.click('button:has-text("3")', timeout=3000); await pg.wait_for_timeout(200)
        await pg.locator('canvas').screenshot(path='/tmp/shots/s3.png')
        await pg.goto(BASE+'#/r/mineral-magnesium'); await pg.wait_for_selector('article'); await pg.screenshot(path='/tmp/shots/mg.png', full_page=True)
        await pg.goto(BASE+'#/admin/export'); await pg.wait_for_selector('text=What to export')
        await pg.click('label:has-text("Minerals")'); 
        async with pg.expect_download() as d: await pg.click('button:has-text("Export PDF")')
        await (await d.value).save_as('/tmp/shots/mg.pdf')
        print('errs',errs); await b.close()
asyncio.run(main())
