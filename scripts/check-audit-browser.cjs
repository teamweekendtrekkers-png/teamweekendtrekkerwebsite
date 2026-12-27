'use strict';
// Read-only, offline regression of the audited pricing and navigation changes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {readTripsData,renderTripPage,readSiteOrigin}=require('./generate-trip-pages');
const root=path.resolve(__dirname,'..'),origin='https://audit.test';
const trips=readTripsData(root),trip=trips['kannur-theyyam'];
// Keep the holiday fare comparison reproducible after production dates close.
const fixture={
 availableDates:['Dec 24-26, 2026','Dec 25-27, 2026','Jan 8-10, 2027'],
 departurePricing:{'2026-12-24/2026-12-26':{price:6499},'2026-12-25/2026-12-27':{price:6499}},
 price:'₹5,999',originalPrice:6499,closedDepartures:[],soldOutDepartures:[],isActive:true
};
Object.assign(trip,fixture);
const output=process.env.AUDIT_REVIEW_DIR||path.join(root,'build','audit-review');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
 fs.mkdirSync(output,{recursive:true});
 try{for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-19T06:00:00Z')});
  await page.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   if(req.method()!=='GET'||url.origin!==origin)return route.abort();
   if(url.pathname==='/js/trips-data.js')return route.fulfill({contentType:'text/javascript',
    body:fs.readFileSync(path.join(root,'js/trips-data.js'),'utf8')+"\nObject.assign(tripsData['kannur-theyyam'],"+JSON.stringify(fixture)+");"});
   if(url.pathname==='/tour.html')return route.fulfill({contentType:'text/html',body:renderTripPage({template:fs.readFileSync(path.join(root,'trip-detail.html'),'utf8'),tripId:'kannur-theyyam',trip,projectRoot:root,siteOrigin:readSiteOrigin(root)})});
   let file=path.resolve(root,'.'+url.pathname);if(!file.startsWith(root+path.sep))return route.abort();
   try{return route.fulfill({contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.avif':'image/avif','.webp':'image/webp'})[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});}catch{return route.fulfill({status:404,body:''});}
  });
  await page.goto(origin+'/tour.html');
  await page.waitForFunction(()=>document.querySelector('#dateSelect option[value="Dec 25-27, 2026"]')?.textContent.includes('6,499'));
  assert.match(await page.locator('#currentPrice').innerText(),/^₹6,499$/);
  if(width < 768) {
    await page.locator('#mobileBookBtn a').first().click();
    assert.ok(await page.locator('.booking-dialog').isVisible());
  }
  if(!await page.locator('.fare-compare').evaluate(el=>el.open)) await page.locator('.fare-compare summary').click();
  await page.locator('.fare-compare button').filter({hasText:'Dec 25'}).click();
  assert.equal(await page.inputValue('#dateSelect'),'Dec 25-27, 2026');
  await page.getByRole('button',{name:'Add traveller',exact:true}).click();
  assert.equal(await page.inputValue('#peopleCount'),'2');
  await page.getByRole('button',{name:'Remove traveller',exact:true}).click();
  assert.equal(await page.inputValue('#peopleCount'),'1');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('#peopleCount').selectOption('2');
  assert.match(await page.locator('#currentPrice').innerText(),/6,499/);
  assert.match(await page.locator('.trip-essentials').innerText(),/6,499/);
  assert.doesNotMatch(await page.locator('.trip-mobile-facts').innerText(),/₹/);
  assert.match(await page.locator('#totalAmount').innerText(),/12,998/);
  const checkout=new URL(await page.locator('#bookNowBtn').getAttribute('href'),origin);
  assert.equal(checkout.searchParams.get('date'),'Dec 25-27, 2026');
  assert.equal(checkout.searchParams.get('people'),'2');
  await page.screenshot({path:path.join(output,`trip-${width}.png`),fullPage:false});
  assert.equal(await page.locator('.glance-label').first().evaluate(e=>getComputedStyle(e).fontSize),'13px');
  await page.goto(origin+'/index.html');
  await page.waitForFunction(()=>window.HomepageSettings);
  await page.waitForTimeout(400);
  assert.match(await page.locator('.hero .btn-primary').getAttribute('href'),/^trips\.html\?weekend-trips=1$/);
  await page.goto(origin+'/trips.html');
  await page.waitForFunction(()=>document.querySelectorAll('.trip-card').length>0);
  const theyyam=page.locator('[data-trip-id="kannur-theyyam"]');
  assert.equal(await theyyam.locator('.trip-price').innerText(),'₹6,499');
  assert.equal(await theyyam.locator('.trip-savings').count(),0);
  assert.match(await theyyam.innerText(),/6,499/,'Departure tags show holiday price before selection');
  const cruise=page.locator('[data-trip-id="new-year-cruise-party"]');
  assert.doesNotMatch(await cruise.locator('.trip-card-types').innerText(),/Day Trip/);
  assert.equal(errors.length,0,errors.join('\n'));
  await page.close();console.log(`Audit browser checks passed: ${width}px`);
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
