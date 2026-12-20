import asyncio, json, sys
from playwright.async_api import async_playwright
BASE='http://localhost:4173/'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':1280,'height':850}, accept_downloads=True)
        pg = await ctx.new_page()
        errs=[]
        pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
        pg.on('console', lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' else None)
        await pg.goto(BASE); await pg.wait_for_selector('text=Welcome')
        await pg.screenshot(path='/tmp/shots/01-setup.png')
        for _ in range(3): await pg.click('text=Next →')
        await pg.check('text=Add starter drafts')
        await pg.click('button:has-text("Finish")')
        await pg.wait_for_selector('.side')
        await pg.screenshot(path='/tmp/shots/02-home.png')
        # admin: publish starter heart organ
        await pg.goto(BASE+'#/admin/content'); await pg.wait_for_selector('text=Administrator')
        await pg.select_option('select >> nth=0', 'organ')
        await pg.wait_for_selector('text=Heart')
        await pg.screenshot(path='/tmp/shots/03-admin.png')
        n_pub = 0
        for row in await pg.query_selector_all('tbody tr'):
            btn = await row.query_selector('text=Publish')
            if btn: await btn.click(); n_pub+=1
        print('published organs', n_pub)
        # anatomy
        await pg.goto(BASE+'#/anatomy'); await pg.wait_for_selector('svg')
        await pg.click('[data-id=heart]', force=True)
        await pg.wait_for_selector('h3:has-text("Heart")')
        await pg.screenshot(path='/tmp/shots/04-anatomy.png')
        # enable all layers
        for name in ['Skeleton','Muscles','Blood vessels','Nerves']:
            await pg.click(f'label:has-text("{name}")')
        await pg.screenshot(path='/tmp/shots/05-anatomy-layers.png')
        # create disease via editor
        await pg.goto(BASE+'#/admin/new/disease'); await pg.wait_for_selector('text=New disease')
        inputs = await pg.query_selector_all('details[open] input[type=text]')
        await inputs[0].fill('Hypertension'); await inputs[1].fill('Shinikizo la damu')
        await pg.click('button:has-text("Save & publish")')
        await pg.wait_for_selector('.toast')
        print('toast after publish w/o refs:', await pg.inner_text('.toast'))
        await pg.screenshot(path='/tmp/shots/06-editor.png')
        await pg.click('button:has-text("Save"):not(:has-text("publish"))')
        await pg.wait_for_timeout(400)
        # persistence across reload
        await pg.reload(); await pg.goto(BASE+'#/admin/content'); await pg.wait_for_selector('text=Administrator')
        await pg.select_option('select >> nth=0', 'disease'); 
        print('disease persisted:', await pg.locator('text=Shinikizo la damu').count())
        # swahili search
        await pg.goto(BASE+'#/search'); await pg.fill('main input[type=text]','moyo'); await pg.wait_for_timeout(300)
        print('search moyo ->', (await pg.inner_text('main .grid')).replace('\n',' | ')[:100])
        await pg.click('button:has-text("Kiswahili")'); await pg.wait_for_timeout(200)
        await pg.goto(BASE+'#/'); await pg.screenshot(path='/tmp/shots/07-home-sw.png')
        # export center PDF
        await pg.goto(BASE+'#/admin/export'); await pg.wait_for_selector('text=What to export')
        async with pg.expect_download() as d:
            await pg.click('button:has-text("Export PDF")')
        dl = await d.value; await dl.save_as('/tmp/shots/out.pdf'); print('pdf', dl.suggested_filename)
        # studio
        await pg.goto(BASE+'#/admin/studio'); await pg.wait_for_selector('text=Template')
        await pg.select_option('select >> nth=0', 'fact'); await pg.click('button:has-text("Generate slides")')
        await pg.wait_for_selector('canvas'); await pg.screenshot(path='/tmp/shots/08-studio.png')
        # packages export
        await pg.goto(BASE+'#/admin/packages'); await pg.wait_for_selector('text=Create database package')
        async with pg.expect_download() as d2:
            await pg.click('button:has-text("Create package")')
        dl2 = await d2.value; await dl2.save_as('/tmp/shots/pkg.zip'); print('pkg', dl2.suggested_filename)
        await pg.goto(BASE+'#/admin/google'); await pg.wait_for_selector('text=Connect your own Sheet'); await pg.screenshot(path='/tmp/shots/09-google.png')
        await pg.goto(BASE+'#/learn'); await pg.wait_for_selector('h1'); await pg.goto(BASE+'#/library'); await pg.wait_for_selector('.toc')
        print('ERRORS:', errs[:10])
        await b.close()
asyncio.run(main())
