const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
 try {
 const page=await browser.newPage({viewport:{width:360,height:760}});
 await page.route('**/api.js',route=>route.fulfill({contentType:'application/javascript',body:`window.pickupApi={configure:async()=>{},request:async()=>({title:'Sample',date:'2030-01-01',stops:[{name:'Stop',parties:[{name:'Sample traveller',passengers:['Ana Rao'],people:4,genders:['woman','man','non-binary'],phone:'0000000000',balancePaise:50000,boardingId:'sample',boarded:0}]}]})}`}));
 await page.goto(require('node:url').pathToFileURL(require('node:path').resolve('pickup/list.html')).href);
 await page.fill('#username','sampleuser');await page.fill('#listPassword','example');
 await page.click('#access button[type=submit],#access button:not([type])');
 await page.waitForSelector('#captainDetails',{timeout:3000});
 assert.match(await page.innerText('#total'),/Men 1 · Women 1 · Non-binary 1 · Not provided 1/);
 await page.fill('#findTraveller','ANA r');
 assert.equal(await page.locator('#groups li:visible').count(),1);
 await page.fill('#findTraveller','absent');
 assert.equal(await page.locator('#groups li:visible').count(),0);
 assert(await page.locator('#captainDetails').isHidden());
 assert.match(await page.innerText('#matches'),/No matching/);
 await page.fill('#findTraveller','000-000');
 assert.equal(await page.locator('#groups li:visible').count(),1);
 await page.selectOption('#pickupStop',{index:1});
 await page.check('#waitingOnly');
 await page.click('#clearRoster');
 assert.equal(await page.inputValue('#pickupStop'),'');
 assert.equal(await page.inputValue('#findTraveller'),'');
 for (const width of [320,390,768]) {
   await page.setViewportSize({width,height:760});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
 await page.context().setOffline(true);
 await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Offline'),null,{timeout:3000});
 assert(await page.locator('#groups button').first().isDisabled());
 await page.emulateMedia({media:'print'});
 assert(await page.locator('#captainDetails').isHidden());
 assert(await page.locator('.print-count').isVisible());
 await page.click('#lock',{timeout:1000}).catch(()=>page.evaluate(()=>document.querySelector('#lock').click()));
 assert.equal(await page.locator('#groups').textContent(),'');
 console.log('Offline, print privacy and close checks passed');
 }finally{await browser.close();}
})()
