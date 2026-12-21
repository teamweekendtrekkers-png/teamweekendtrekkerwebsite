// Offline functional checks. Enquiry POSTs are intercepted; no messages are sent.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..'),origin='https://planner.test';
const trips={culture:{title:'Culture weekend',duration:'2D/1N',experience:'heritage',featured:true,price:5999,originalPrice:6499,image:'images/logo.jpg',galleryImages:['images/logo.jpg'],availableDates:['Nov 8-10, 2030','Nov 15-17, 2030','Nov 22-24, 2030','Dec 6-8, 2030'],soldOutDepartures:['2030-11-08/2030-11-10'],confirmedDepartures:['2030-11-15/2030-11-17'],closedDepartures:['2030-11-22/2030-11-24']},long:{departureCity:'Bengaluru',title:'Long coastal trip',duration:'3D/2N',experience:'beach',featured:true,price:7999,image:'images/logo.jpg',availableDates:['Nov 15-18, 2030']}};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
 try{
  for(const width of [320,390,768,1024,1440]){
   const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});let writes=0,fail=false;const errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.addInitScript(()=>{const Original=Date;window.Date=class extends Original{constructor(...args){super(...(args.length?args:['2030-11-01T10:00:00Z']));}static now(){return new Original('2030-11-01T10:00:00Z').getTime();}};localStorage.setItem('twt-analytics-consent','no');});
   await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.href==='https://api.web3forms.com/submit'){
     assert.equal(request.method(),'POST');writes++;const data=request.postDataJSON();assert.equal(data.name,'Test Traveller');assert.equal(data.phone,'9999999999');assert.match(data.subject,/Callback request|Custom group trip/);
     return route.fulfill({status:fail?500:200,contentType:'application/json',body:JSON.stringify({success:!fail})});
    }
    if(url.hostname==='vdxunrhcahgkwtzvjjdj.supabase.co'&&url.pathname==='/functions/v1/booking-status'){
     assert.equal(request.method(),'POST');assert.equal(request.postDataJSON().token,'98765432-1234-4123-8123-123456789abc');
     return route.fulfill({json:{reference:'TWT-TEST',bookingStatus:'requested',paymentReview:'pending',paymentReported:true}});
    }
    if(request.method()!=='GET'||url.origin!==origin)return route.abort();
    if(url.pathname==='/js/trips-data.js')return route.fulfill({contentType:'text/javascript',body:'const tripsData='+JSON.stringify(trips)+';'});
    if(url.pathname==='/js/homepage-config.json')return route.fulfill({contentType:'application/json',body:JSON.stringify({version:1,storyHighlights:{enabled:true,items:[{name:'Trail moments',image:'images/logo.jpg',url:'https://www.instagram.com/stories/highlights/123/'}]},tripDisplayOrder:{all:['long'],explore:['long']},calendarHolidays:[{date:'2030-11-20',name:'Example holiday'}]})});
    if(url.pathname==='/js/featured-trips.js')return route.fulfill({contentType:'text/javascript',body:'function getFeaturedTrips(){return Object.entries(tripsData).map(([id,trip])=>({...trip,id}));}'});
    let file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));if(!file.startsWith(root+path.sep))return route.abort();
    try{return route.fulfill({contentType:({'.js':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html','.jpg':'image/jpeg'})[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});}catch{return route.fulfill({status:404});}
   });
   await page.goto(origin);
   await page.locator('.finder-preferences').waitFor();
   const sort = page.locator('#exploreSort');
   const firstTrip = page.locator('#featured-trips-grid article').first();
   assert.equal(await sort.inputValue(), 'next');
   assert.equal(await firstTrip.getAttribute('data-trip-id'), 'culture');
   await sort.selectOption('manager');
   assert.equal(await firstTrip.getAttribute('data-trip-id'), 'long');
   await sort.selectOption('next');
   const story = page.getByRole('link',{name:'Trail moments',exact:true});
   await story.waitFor();
   assert.equal(await story.getAttribute('href'),'https://www.instagram.com/stories/highlights/123/');
   assert.ok(await story.evaluate(node=>node.getBoundingClientRect().top >= document.querySelector('.navbar').getBoundingClientRect().bottom),'Stories clear the navigation header');
   assert.ok(await story.evaluate(node=>node.getBoundingClientRect().top < document.querySelector('.hero h1').getBoundingClientRect().top),'Story circles precede the homepage headline');
   await page.evaluate(async ()=>{const cfg=await HomepageSettings.load(fetch.bind(window)); HomepageSettings.apply({...cfg,storyHighlights:{...cfg.storyHighlights,enabled:false}},document);});
   assert.equal(await story.count(),0,'Switching off story highlights removes the rail');
   assert.equal(await page.locator('.floating-calendar').count(),1,'One calendar control across layouts');
   assert.equal(await page.getByRole('navigation',{name:'Mobile shortcuts',exact:true}).isVisible(),width<768);
   assert.equal(await page.locator('.finder-preferences').evaluate(node=>node.open),width>=768,'Phone preferences start compact');
   const layout=await page.evaluate(()=>{
    const box=selector=>document.querySelector(selector).getBoundingClientRect();
    return {card:box('#featured-trips-grid .trip-card').top, trips:box('.trips-section').top,
     stats:box('.stats').top, finder:box('.weekend-finder').top, heading:box('.explore-heading').height,
     sort:box('#exploreSort').height, search:box('.hero-search').height};
   });
   assert.ok(layout.trips<layout.stats&&layout.trips<layout.finder,'Trips appear before statistics and preferences at every width');
   assert.ok(layout.card<660&&layout.heading<115,'The first card and its compact heading are visible without scrolling');
   assert.ok(layout.sort>=44&&layout.search>=44,'Search and sort keep their touch target sizes');
   assert.equal(await page.locator('.hero .weekend-finder').count(),0,'Hero stays focused on search');
   if(width<768){
    const shortcuts=page.getByRole('navigation',{name:'Mobile shortcuts',exact:true});
    assert.equal(await shortcuts.getByRole('link',{name:'Home',exact:true}).getAttribute('aria-current'),'page');
    assert.equal(await shortcuts.getByRole('link',{name:'2 Days / 1 Night',exact:true}).getAttribute('href'),'trips.html?duration=2d-1n');
    assert.equal(await shortcuts.getByRole('link',{name:'3 Days / 2 Nights',exact:true}).getAttribute('href'),'trips.html?duration=3d-2n');
    assert.equal(await page.locator('.whatsapp-float').isVisible(),false,'Floating help does not obscure departure actions');
    assert.equal(await page.locator('.finder-help').isVisible(),true,'Inline WhatsApp help stays available');
    await page.setViewportSize({width:1440,height:844});
    await page.waitForFunction(()=>document.querySelector('.finder-preferences').open);
    await page.setViewportSize({width,height:844});
    await page.waitForFunction(()=>!document.querySelector('.finder-preferences').open);
   }
   await page.getByRole('button',{name:'Browse departure calendar',exact:true}).click();
   assert.equal(await page.locator('.mobile-shortcuts .floating-calendar').count(),width<768?1:0,'Calendar moves into the phone shortcut bar');
   await page.getByRole('heading',{name:'Holidays this month'}).waitFor();
   assert.match(await page.locator('.calendar-holidays').innerText(),/20 · Example holiday/);
   assert.equal(await page.locator('.calendar-holiday').count(),1);
   assert.equal(await page.locator('.calendar-holiday .calendar-empty-day').evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(104, 36, 67)');
   const weekColours=await page.locator('.calendar-day').evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).backgroundColor));
   assert.notEqual(weekColours[0],weekColours[1],'Different weeks have different departure colours');
   const chooseDate=(day,count)=>page.getByRole('button',{name:day+' November 2030: '+count+' departure'+(count===1?'':'s'),exact:true}).click();
   await chooseDate(8,1);assert.equal(await page.locator('.calendar-results .departure-status').innerText(),'Sold out');assert.ok(!(await page.locator('.calendar-results a').getAttribute('href')).includes('date='));
   await chooseDate(15,2);assert.equal(await page.locator('.calendar-results h4').innerText(),'15 November 2030 · 2 trips');assert.deepEqual(await page.locator('.calendar-results a').allTextContents(),['Long coastal trip','Culture weekend'],'The configured trip comes before unlisted trips for the selected day');assert.match(await page.locator('.calendar-results').innerText(),/Confirmed departure/);assert.ok((await page.locator('.calendar-results a').first().getAttribute('href')).includes('date='));
   const picked=page.locator('.calendar-day[aria-pressed="true"]');
   assert.equal(await picked.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(7, 94, 83)');
   assert.equal(await picked.evaluate(el=>getComputedStyle(el).animationName),'none');
   await page.emulateMedia({reducedMotion:'no-preference'});
   assert.equal(await picked.evaluate(el=>getComputedStyle(el).animationName),'twt-date-select');
   await page.emulateMedia({reducedMotion:'reduce'});
   await page.getByRole('button',{name:'Next month',exact:true}).click();assert.equal(await page.locator('.calendar-navigation h3').innerText(),'December 2030');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'Homepage fits phone width');
   await page.getByRole('button',{name:'Close departure calendar',exact:true}).click();
   assert.equal(await page.locator('.floating-calendar').evaluate(node=>node===document.activeElement),true,'Calendar restores launcher focus');
   await page.getByRole('button',{name:'Browse departure calendar',exact:true}).click();
   await page.keyboard.press('Escape');assert.equal(await page.locator('.calendar-dialog[open]').count(),0);
   await page.getByRole('button',{name:'Plan private group trip',exact:true}).click();
   const dialog=page.locator('.planner-dialog');await dialog.getByLabel('Your name',{exact:true}).fill('Test Traveller');await dialog.getByLabel('Phone / WhatsApp number',{exact:true}).fill('9999999999');
   await dialog.getByLabel('My dates are flexible').check();
   assert.equal(await dialog.getByLabel('Preferred dates (optional)').isDisabled(),true);
   await dialog.getByLabel('Budget per person', {exact:false}).fill('4500');
   assert.equal(await dialog.getByLabel('Number of travellers',{exact:true}).inputValue(),'6');await dialog.getByRole('button',{name:'Send enquiry',exact:true}).click();await dialog.getByText(/Enquiry sent\. Our team/).waitFor();assert.equal(writes,1);assert.equal(await dialog.locator('[type=submit]').isDisabled(),true);
   await dialog.getByRole('button',{name:'Close',exact:true}).first().click();assert.equal(await page.getByRole('button',{name:'Plan private group trip',exact:true}).evaluate(node=>node===document.activeElement),true);
   await page.getByRole('button',{name:'Request a callback about Culture weekend',exact:true}).click();assert.equal(await dialog.getByLabel('Trip or destination',{exact:true}).inputValue(),'Culture weekend');assert.ok(!(await dialog.locator('a').getAttribute('href')).includes('9999999999'),'Reopening clears previous personal details from fallback');
   fail=true;await dialog.getByLabel('Your name',{exact:true}).fill('Test Traveller');await dialog.getByLabel('Phone / WhatsApp number',{exact:true}).fill('9999999999');await dialog.getByRole('button',{name:'Send enquiry',exact:true}).click();await dialog.getByText(/We could not confirm delivery/).waitFor();assert.equal(await dialog.getByLabel('Your name',{exact:true}).inputValue(),'Test Traveller');assert.equal(await dialog.locator('[type=submit]').isEnabled(),true);assert.equal(writes,2);
   await dialog.getByRole('button',{name:'Close',exact:true}).first().click();await page.getByRole('link',{name:/Longer getaways Three days or more/}).click();await page.waitForURL('**/trips.html?collection=long');await page.locator('.catalogue-selected-filters').getByRole('button',{name:/Three days or more/}).waitFor();assert.equal(await page.locator('#tripsDynamicGrid .trip-card').count(),1);
   await page.goto(origin+'/trips.html?weekend-trips=1&collection=long');
   await page.getByRole('heading',{name:'Weekend trips from Bengaluru',exact:true}).waitFor();
   await page.getByRole('link',{name:'Long Weekends',exact:true}).waitFor();
   await page.locator('#tripsDynamicGrid .trip-card').first().waitFor();
   assert.equal(await page.locator('#tripsDynamicGrid .trip-card').count(),1);
   await page.goto(origin+'/my-booking.html#key=98765432-1234-4123-8123-123456789abc');
   await page.getByRole('heading',{name:'Payment awaiting verification',exact:true}).waitFor();
   assert.match(await page.locator('#bookingUpdate').innerText(),/TWT-TEST/);
   assert.deepEqual(errors,[]);await page.close();
  }
  console.log('Travel planner passed: mobile/desktop, real statuses and departure links, collections, enquiries, failure recovery, no repeated writes.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
