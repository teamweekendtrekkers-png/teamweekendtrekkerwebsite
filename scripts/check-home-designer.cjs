const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const live=process.env.LIVE_HOME==='1',origin='https://www.teamweekendtrekkers.com';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
 try{
 for(const width of [390,768,1440,320]){
 for(const layout of ['explorer','classic']){
 const page=await browser.newPage({viewport:{width,height:860},isMobile:width<=768,hasTouch:width<=768});
 if(width===320)await page.addInitScript(()=>Object.defineProperty(navigator,'connection',{value:{saveData:true,effectiveType:'2g'}}));
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 if(!live)await page.clock.install({time:new Date('2026-12-19T05:00:00Z')});
 await page.route('**/*',r=>{
 const url=new URL(r.request().url());
 if(r.request().method()!=='GET'||url.hostname.endsWith('supabase.co'))return r.abort();
 if(!live&&url.origin===origin){
 const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
 if(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return r.fulfill({path:file});
 }
 if(!live&&!process.env.PHOTOS)return r.abort();
 return r.continue();
 });
 const config={featured:['kannur-theyyam'],hidden:['why'],titles:{trips:'Next adventures'},order:['trust','stories','trips']};
 const query=layout==='explorer'?'?homePreview=explorer#'+Buffer.from(JSON.stringify(config)).toString('base64url'):'?homePreview=classic';
 await page.goto(origin+'/'+query,{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(process.env.PHOTOS?1800:550);
 const state=await page.evaluate(()=>({width:document.documentElement.scrollWidth,classes:document.body.className,
 zones:[...document.querySelectorAll('body > [data-home-zone]')].filter(el=>el.offsetHeight).map(el=>el.dataset.homeZone),
 top:document.querySelector('#featured-trips-grid').getBoundingClientRect().top}));
 console.log(width,layout,state,errors);
 if(process.env.PHOTOS)await page.screenshot({path:'build/'+layout+width+'.png'});
 assert.deepEqual(errors,[]);
 assert.equal(state.classes.split(' ').includes('explorer'),layout==='explorer');
 assert.ok(state.width<=width+1);
 if(layout==='classic')assert.equal(await page.locator('script[src*="js/explorer.js"]').count(),0);
 if(layout==='explorer'){
 assert.ok(!state.zones.includes('why'));
 assert.ok(await page.evaluate(()=>document.querySelector('.hero h1').getBoundingClientRect().top>=document.querySelector('.navbar').getBoundingClientRect().bottom));
 if(state.zones.includes('reviews')&&state.zones.includes('categories'))assert.ok(state.zones.indexOf('reviews')>state.zones.indexOf('categories'));
 assert.equal(await page.locator('.explore-destinations h2').first().innerText(),'Next adventures');
 assert.equal(await page.locator('.ex-quick a').count(),3);
 if(width===320){
  assert.equal(await page.locator('.ex-pause').isVisible(),false);
  assert.equal(await page.locator('.rail-playback').first().isVisible(),false);
 }
 if(width===1440){
  await page.locator('.ex-calendar').click({timeout:4000});
  assert.ok(await page.isVisible('#departure-calendar'));
  await page.keyboard.press('Escape');
 }
 if(!live){
 assert.ok(state.zones.includes('special'));
 const collection=page.locator('[data-home-zone=special] .ex-row');
 assert.equal(await collection.locator('.trip-card').count(),0);
 await collection.scrollIntoViewIfNeeded();
 await collection.locator('.trip-card').first().waitFor({timeout:4000});
 await page.evaluate(()=>window.scrollTo(0,0));
 const save=page.locator('#featured-trips-grid .ex-save').first();
 await save.click({timeout:3000});assert.equal(await save.getAttribute('aria-pressed'),'true');
 const notice=page.locator('.trip-save-status[role=status]');
 assert.match(await notice.textContent(),/saved on this device/);
 await page.emulateMedia({reducedMotion:'reduce'});
 await save.click();assert.equal(await save.getAttribute('aria-pressed'),'false');
 assert.match(await notice.textContent(),/removed/);
 assert.equal(await notice.evaluate(el=>el.getAnimations().length),0);
 await page.selectOption('#exploreSort','manager');
 await page.waitForTimeout(100);
 assert.ok(await page.locator('#featured-trips-grid .ex-save').count());
 }
 }
 await page.fill('#heroTripSearch','Kannur',{timeout:3000});
 await page.waitForTimeout(250);
 if(!live)assert.ok(await page.isVisible('#heroSearchResults'));
 await page.close();
 }
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
