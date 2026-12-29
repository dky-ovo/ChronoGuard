'use strict';
// Optional development check only. The distributed HTML has no dependencies.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright-core');
async function main(){
  fs.mkdirSync('previews',{recursive:true});
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage({locale:'zh-CN',viewport:{width:1360,height:920}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const html=pathToFileURL(path.resolve('ChronoGuard.html')).href;
    await page.goto(html);
    assert.equal(await page.locator('html').getAttribute('lang'),'en');
    assert.equal(await page.locator('#headline').innerText(),'1h early');
    assert.equal(await page.locator('.topbar').evaluate(e=>getComputedStyle(e).display),'flex');
    const checkWidth=async()=>{
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      assert.ok(overflow<=1,'Overflow by '+overflow+'px at '+page.viewportSize().width+'px');
    };
    for(const w of [1360,820,390,320]){
      await page.setViewportSize({width:w,height:900});
      await page.screenshot({path:'previews/audit-'+w+'.png',fullPage:true});
      await checkWidth();
      assert.ok(await page.locator('.scroll').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Table clipped at '+w);
    }
    await page.setViewportSize({width:390,height:900});
    await page.locator('#lang').click();
    assert.equal(await page.locator('#headline').innerText(),'提前 1 小时');
    await checkWidth();
    await page.screenshot({path:'previews/zh-390.png',fullPage:true});
    await page.setViewportSize({width:1360,height:920});
    await page.screenshot({path:'previews/zh-1360.png',fullPage:true});
    await page.locator('#lang').click();
    await page.setViewportSize({width:1360,height:920});
    await page.locator('#tbody tr').nth(2).click();
    assert.equal(await page.locator('#headline').innerText(),'Exact match');
    await page.locator('#preset').selectOption('3');
    assert.equal(await page.locator('#status').textContent(),'Recorded run');
    await page.locator('#preset').selectOption('0');
    await page.locator('#importBtn').click();
    await page.locator('#file').setInputFiles({name:'invalid.csv',mimeType:'text/csv',buffer:Buffer.from([255,255])});
    await page.waitForFunction(()=>document.querySelector('#fileError').textContent.includes('UTF-8'));
    assert.ok(await page.locator('#auditNow').isDisabled());
    await page.locator('#file').setInputFiles('examples/observed.csv');
    await page.waitForFunction(()=>document.querySelector('#data').value.includes('SQLite'));
    await page.locator('#auditNow').click();
    assert.equal(await page.locator('#status').textContent(),'Imported');
    assert.equal(await page.locator('#headline').textContent(),'Exact match');
    await page.locator('#tbody tr').nth(1).click();
    assert.equal(await page.locator('#headline').textContent(),'Fixed');
    assert.ok((await page.locator('#scope').innerText()).includes('SQLite'));
    assert.equal(await page.locator('#tbody tr').count(),4);
    await page.locator('#exportBtn').click();
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#test').click()]);
    assert.equal(download.suggestedFilename(),'regression.test.cjs');
    assert.ok(fs.readFileSync(await download.path(),'utf8').includes('SQLite'));
    for(const item of ['compare','elapsed','scan']){
      await page.locator('[data-mode="'+item+'"]').click();
      await checkWidth();
      assert.ok(await page.locator('#editor').isVisible());
      await page.screenshot({path:'previews/'+item+'.png',fullPage:true});
    }
    assert.deepEqual(errors,[]);
    console.log('English default, language switch, responsive widths, row selection, file import, test download and all four tools passed.');
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
