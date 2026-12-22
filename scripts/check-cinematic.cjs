'use strict';
// Read-only, offline regression of the audited pricing and navigation changes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {readTripsData,renderTripPage,readSiteOrigin}=require('./generate-trip-pages');
const root=path.resolve(__dirname,'..'),origin='https://audit.test';
const trips=readTripsData(root),trip=trips['kannur-theyyam'];
const output=process.env.AUDIT_REVIEW_DIR||path.join(root,'build','audit-review');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
 fs.mkdirSync(output,{recursive:true});
 try{for(const [width,mode] of [[320,'cinematic'],[390,'cinematic'],[768,'cinematic'],[1280,'cinematic'],[390,'classic'],[1280,'classic'],[375,'inherit'],[1280,'photos']]){
  const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-19T06:00:00Z')});
  await page.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   if(req.method()!=='GET'||url.origin!==origin)return route.abort();
   if(url.pathname==='/tour.html')return route.fulfill({contentType:'text/html',body:renderTripPage({template:fs.readFileSync(path.join(root,'trip-detail.html'),'utf8'),tripId:'kannur-theyyam',trip,projectRoot:root,siteOrigin:readSiteOrigin(root)})});
   if(url.pathname==='/js/trips-data.js')return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(root,'js/trips-data.js'),'utf8')+"\ntripsData['kannur-theyyam'].pageLayout="+JSON.stringify(mode==='inherit'||mode==='photos'?null:mode)+";"+(mode==='photos'?"tripsData['kannur-theyyam'].videoUrl='';tripsData['kannur-theyyam'].moreVideos='';":"")});
   if((mode==='inherit'||mode==='photos') && url.pathname==='/js/homepage-config.json')return route.fulfill({json:{version:1,tripPageLayout:'cinematic'}});
   let file=path.resolve(root,'.'+url.pathname);if(!file.startsWith(root+path.sep))return route.abort();
   try{return route.fulfill({contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.avif':'image/avif','.webp':'image/webp'})[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});}catch{return route.fulfill({status:404,body:''});}
  });
  await page.goto(origin+'/tour.html');


  const cinematic=mode!=='classic';
  await page.waitForSelector('.film-stage');
  const state=await page.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect();
    return {
      cinematic:document.body.classList.contains('cinematic'),
      titleFirst:rect('#tripTitle').bottom<=rect('.gallery-wrapper').top+1,
      bookingBelow:rect('#bookingCard').top>rect('#tripItinerary').bottom,
      overflow:document.documentElement.scrollWidth>innerWidth
    };
  });
  assert.equal(state.cinematic,cinematic);
  assert.ok(state.titleFirst,mode+' '+width);
  if(width<1000)assert.ok(state.bookingBelow);
  assert.equal(state.overflow,false);
  assert.equal(await page.locator('#heroDepartureChoices,.trip-dates-shortcut').count(),0);
  if(mode==='photos'){
    await page.locator('.film-tiles button').first().click({timeout:4000});
    assert.ok(await page.locator('#galleryLightbox').isVisible());
    await page.keyboard.press('Escape');
  }else{
    assert.match(await page.locator('.film-player').getAttribute('src'),/youtube-nocookie.*mute=1/);
    assert.ok(await page.locator('.media-count').isVisible());
    if(width!==320)await page.getByRole('button',{name:'Next photo or video'}).click();
    await page.locator('.film-player').waitFor({state:'detached',timeout:12000});
    assert.ok(await page.locator('#galleryMainImg').isVisible());
    await page.getByRole('button',{name:'Previous photo or video'}).click();
    assert.match(await page.locator('.film-player').getAttribute('src'),/mute=0/);
  }
  if(width<768){
    await page.locator('#mobileBookBtn a').first().click();
    assert.ok(await page.locator('.booking-dialog #dateSelect').isVisible());
    await page.locator('.booking-dialog-close').click();
  }
  assert.deepEqual(errors,[]);
  console.log('Passed',mode,width);
  await page.close();
 }}finally{await browser.close()}
})()
