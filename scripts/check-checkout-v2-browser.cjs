// Offline fixtures only: all requests are fulfilled locally; payment POSTs are mocked.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {assertReadable}=require('./color-contrast.cjs');
const root=path.resolve(__dirname,'..'),origin='http://127.0.0.1:43210',date='Oct 16-18, 2026',later='Oct 30-Nov 1, 2026';
const output=process.env.PAYMENT_REVIEW_DIR||path.join(root,'../payment-reviews');
const payment=()=>({checkoutVersion:2,mode:'direct',requestTripIds:[],profiles:[{id:'primary',label:'Primary',upiId:'first@upi',receiverName:'First receiver',qrImage:'images/test-qr.png'},{id:'backup',label:'Backup',upiId:'second@upi',receiverName:'Second receiver',qrImage:'images/backup-qr.png'}],activeProfileId:'primary',showQr:true});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
 fs.mkdirSync(output,{recursive:true});
 try{
  for(const width of [360,390,1440]){
   const page=await browser.newPage({viewport:{width,height:900},...(width<768?{userAgent:'Mozilla/5.0 (Linux; Android 14) Mobile'}:{})}),errors=[],posts=[],leads=[];
   await page.addInitScript(()=>{if(window===window.top)localStorage.setItem('twt-analytics-consent','no');});
   let p=payment(),closed=[],delayTripData=false,maxTravellers=50;
   page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{const OriginalDate=Date;globalThis.Date=class extends OriginalDate{constructor(...args){super(...(args.length?args:['2026-10-14T05:00:00Z']));}static now(){return new OriginalDate('2026-10-14T05:00:00Z').getTime();}};Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedUpi=text;}}});});
   await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(req.method()==='POST'){
     if(req.url()==='https://vdxunrhcahgkwtzvjjdj.supabase.co/functions/v1/checkout-started'){
      leads.push(JSON.parse(req.postData()));
      return route.fulfill({contentType:'application/json',body:JSON.stringify({accepted:true})});
     }
     assert.equal(req.url(),'https://vdxunrhcahgkwtzvjjdj.supabase.co/functions/v1/booking-request');posts.push(JSON.parse(req.postData()));
     return route.fulfill({contentType:'application/json',body:JSON.stringify({accepted:true,booking_reference:'TWT-TEST-'+posts.length})});
    }
    if(url.origin!==origin)return route.abort();
    const file=path.resolve(root,'.'+url.pathname);if(!file.startsWith(root+path.sep))return route.abort();
    if(url.pathname==='/js/commerce-config.json')return route.fulfill({contentType:'application/json',body:JSON.stringify({version:1,payment:p,showCoupons:true,coupons:[{code:'SAVE100',enabled:true,type:'fixed',value:100,tripIds:[]}]})});
    if(url.pathname.endsWith('-qr.png'))return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')});
    try{
     let body=fs.readFileSync(file);
     if(url.pathname==='/js/trips-data.js'){if(delayTripData)await new Promise(resolve=>setTimeout(resolve,350));body=body.toString()+`\ntripsData.demo={...tripsData['kannur-theyyam'],pageLayout:'classic',galleryPlayback:'manual',title:'Demo Trip',videoUrl:'https://youtu.be/abcdefghijk',cardSummary:'',boardingLocations:[{name:'Central pickup',landmark:'Station entrance',time:'9:30 PM',mapLink:'https://maps.google.com/?q=central'},{name:'Second pickup',landmark:'Metro entrance',time:'10:00 PM'}],maxTravellers:${maxTravellers},about:'Meet **local hosts** and *explore*.',cardImage:'images/card-only.jpg',galleryImages:['images/gallery-second.jpg','images/gallery-first.jpg'],price:'₹4,499',isActive:true,availableDates:${JSON.stringify([date,later])},closedDepartures:${JSON.stringify(closed)},departureTime:'22:00',itinerary:[{day:'🌞 Day 1',title:'🙏 Traditions & culture',activities:['🌞 **Arrive** in *Kannur*','👨‍👩‍👧‍👦 Explore together','✈️ Travel safely']}],highlights:['🔥 Theyyam experience','Meet local hosts','Heritage walk','Coastal views','Explore together'],contentSections:{custom_why_choose_us:{mode:'custom',heading:'Why choose us',expanded:true,items:[{title:'Local hosts',description:'Personal support throughout the journey.',icon:'group'}]},custom_hidden:{mode:'hidden',heading:'Hidden section',items:[]}}};`;}
     if(url.pathname==='/js/security.js'){
       const upi='first@upi';let checksum=0;for(const c of upi)checksum=((checksum<<5)-checksum+c.charCodeAt(0))|0;
       body=body.toString().replace(/_p1:\s*\[[^\]]+\]/,'_p1: [102,105,114,115,116]').replace(/_p3:\s*\[[^\]]+\]/,'_p3: [117,112,105]').replace(/_checksum:\s*-?\d+/,'_checksum: '+checksum);
     }
     return route.fulfill({contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'})[path.extname(file)]||'application/octet-stream',body});
    }catch{return route.fulfill({status:404,body:''});}
   });
   const open=async(label=date,count=1)=>{await page.goto(origin+'/checkout.html?trip=demo&date='+encodeURIComponent(label)+'&people='+count);await page.waitForFunction(()=>!document.getElementById('paymentModeNotice').textContent.includes('Loading'));
     if(width<768){
      assert.equal(await page.locator('.mobile-trip-summary').getAttribute('open'),null);
      assert.match(await page.locator('#mobileTripSummaryText').innerText(),/Demo Trip/);
      const facts=page.locator('.checkout-summary-facts');
      assert.equal(await facts.isVisible(),true,'Date, travellers and total remain visible while collapsed');
      assert.ok((await facts.innerText()).includes(label));
      assert.match(await facts.innerText(),new RegExp(count+' traveller'));
      await page.locator('.mobile-trip-summary>summary').click();
     }
     assert.equal(await page.locator('.page-header h1').evaluate(el=>el.getBoundingClientRect().top>=document.querySelector('.navbar').getBoundingClientRect().bottom),true,'Checkout heading clears navigation');
   };
   const fillTravellers=async()=>{
    const count=await page.locator('.traveller-card').count();
    for(let n=1;n<=count;n++){
     await page.fill('#traveller-'+n+'-name','Demo Traveller '+n);
     await page.fill('#traveller-'+n+'-age','30');
     await page.fill('#traveller-'+n+'-phone','9999999999');
     await page.fill('#traveller-'+n+'-email','demo@example.com');
     const pickup=page.locator('#traveller-'+n+'-pickup');
     if(await pickup.count())await pickup.selectOption({index:1});
    }
   };
   const fill=async()=>{await page.fill('#fullName','Demo Traveller');await page.fill('#email','demo@example.com');await page.fill('#phone','9999999999');await fillTravellers();};
   // Missing, unknown or duplicate trip IDs must never select a fallback trip.
   for(const query of ['', '?trip=unknown&date='+encodeURIComponent(date), '?trip=demo&trip=other&date='+encodeURIComponent(date), '?trip=__proto__&date='+encodeURIComponent(date)]) {
    await page.goto(origin+'/checkout.html'+query);
    await page.waitForFunction(()=>document.getElementById('summaryTripName').textContent==='Choose a trip to continue');
    assert.equal(await page.locator('#submitDetailsBtn').isDisabled(),true);
    assert.equal(await page.locator('#checkoutForm').isVisible(),false);
    assert.equal(await page.locator('#chooseTripLink').isVisible(),true);
    assert.equal(await page.evaluate(()=>window.bookingData),null);
    assert.equal(posts.length,0);
   }
   await page.addInitScript(()=>{
    window.summaryHistory=[];
    new MutationObserver(()=>{
     const name=document.getElementById('summaryTripName')?.textContent;
     if(name&&window.summaryHistory.at(-1)!==name)window.summaryHistory.push(name);
    }).observe(document,{subtree:true,childList:true,characterData:true});
   });
   delayTripData=true;await open();delayTripData=false;
   assert.equal(await page.locator('#summaryTripName').textContent(),'Demo Trip');
   assert.equal(await page.evaluate(()=>window.bookingData.trip),'Demo Trip');
   assert.equal(await page.locator('#hiddenTripName').inputValue(),'Demo Trip');
   assert.equal(Number((await page.locator('#hiddenTotal').inputValue()).replace(/[₹,]/g,'')),4499);
   assert.equal(await page.evaluate(()=>window.summaryHistory.some(name=>/Netravat/i.test(name))),false);
   await page.goto(origin+'/checkout.html?trip=demo');
   await page.waitForFunction(()=>document.getElementById('summaryTripName').textContent==='Demo Trip');
   assert.equal(await page.locator('#submitDetailsBtn').isDisabled(),true);
   assert.equal(await page.locator('#summaryDate').textContent(),'Choose a departure');
   await open();
   if(width<=390){
    assert.equal(await page.locator('.summary-row').first().evaluate(el=>getComputedStyle(el).marginBottom),'0px');
    const input=await page.locator('#fullName').boundingBox();assert.ok(input.height>=44&&input.height<=52,'Compact inputs retain comfortable touch height');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Phone checkout fits without sideways scrolling');
    await page.screenshot({path:path.join(output,`checkout-compact-${width}.png`),fullPage:true});
   }
   // Initialization enables the button with a CSS transition; measure its final interactive state.
   await page.fill('#fullName','First Contact');
   await page.fill('#traveller-1-name','Edited Guest');
   page.once('dialog',dialog=>dialog.accept());
   await page.click('#forgetDraft');
   assert.equal(await page.inputValue('#traveller-1-name'),'');
   await page.fill('#fullName','Solo Contact');
   await page.fill('#phone','9876543210');
   await page.fill('#email','solo@example.com');
   assert.equal(await page.inputValue('#traveller-1-name'),'Solo Contact');
   assert.equal(await page.inputValue('#traveller-1-phone'),'9876543210');
   assert.equal(await page.inputValue('#traveller-1-email'),'solo@example.com');
   await page.fill('#traveller-1-name','Edited Traveller');
   await page.fill('#fullName','Updated Contact');
   assert.equal(await page.inputValue('#traveller-1-name'),'Edited Traveller');
   assert.ok(await page.locator('#traveller-1-age').isVisible());
   assert.ok(await page.locator('#traveller-1-pickup').isVisible());
   assert.equal(await page.locator('.traveller-fields input,.traveller-fields select').first().getAttribute('id'),'traveller-1-pickup');
   await page.locator('#submitDetailsBtn').evaluate(async button=>{
    getComputedStyle(button).opacity;
    await Promise.all(button.getAnimations().map(animation=>animation.finished.catch(()=>{})));
   });
   await assertReadable(page.locator('#submitDetailsBtn'));
   await assertReadable(page.locator('#requestStatus'));
   await assertReadable(page.locator('.summary-total'));
   assert.equal(await page.locator('#requestStatus').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 241, 214)');
   assert.equal(await page.locator('[data-booking-step="1"]').getAttribute('aria-current'),'step');
   await fill();
   await page.fill('#email','invalid');await page.click('#submitDetailsBtn');
   await page.waitForFunction(()=>document.getElementById('email').getAttribute('aria-invalid')==='true');
   await page.waitForFunction(()=>document.activeElement===document.getElementById('email'));
   assert.equal(await page.locator('#email').getAttribute('aria-describedby'),'email-error');
   assert.match(await page.locator('#email-error').innerText(),/email/i);
   assert.equal(await page.inputValue('#fullName'),'Demo Traveller');assert.equal(posts.length,0);
   await page.fill('#email','demo@example.com');assert.equal(await page.locator('#email').getAttribute('aria-invalid'),null);
   assert.equal(await page.locator('input[name="bookingPaymentMode"][value="direct"]').isChecked(),true);
   assert.equal(await page.locator('input[name="bookingPaymentMode"][value="confirmation"]').isVisible(),false);
   assert.equal(await page.locator('#openPaymentUpi,#popupOpenUpi,#upiPayBtn').count(),0);
   assert.equal(await page.locator('.page-header h1').evaluate(n=>getComputedStyle(n).color),'rgb(255, 255, 255)');
   await page.click('#changeBooking');await page.selectOption('#changeDeparture',later);await page.selectOption('#changeTravellers','2');await page.click('.booking-change-dialog [type="submit"]');
   await page.waitForSelector('.booking-change-dialog:not([open])',{state:'attached'});
   assert.match(page.url(),/checkout.html/);assert.equal(await page.inputValue('#fullName'),'Demo Traveller');assert.equal(await page.inputValue('#email'),'demo@example.com');
   assert.equal(new URL(page.url()).searchParams.get('date'),later);assert.equal(new URL(page.url()).searchParams.get('people'),'2');
   assert.equal(await page.inputValue('#traveller-1-name'),'Demo Traveller 1');
   await fillTravellers();
   await page.fill('#traveller-2-phone','');
   await page.fill('#traveller-2-email','');
   assert.equal(await page.inputValue('#traveller-1-name'),'Demo Traveller 1');
   assert.equal(await page.locator('#traveller-2-email').evaluate(x=>x.required),false);
   assert.equal(await page.evaluate(()=>TravellerDetails.read()[1].email),'demo@example.com');
   assert.equal(await page.evaluate(()=>TravellerDetails.read()[1].phone),await page.inputValue('#phone'));
   await page.locator('#couponEntry summary').click();await page.fill('#couponCode','SAVE100');await page.click('#applyCoupon');await page.waitForFunction(()=>window.bookingData.total===8898);
   await page.click('#submitDetailsBtn');await page.waitForSelector('#paymentSection',{state:'visible'});
   assert.equal(await page.locator('[data-booking-step="2"]').getAttribute('aria-current'),'step');
   assert.equal(await page.locator('#openUpi').isVisible(),width<768);
   assert.ok((await page.textContent('#openUpi')).includes(await page.textContent('#paymentDue')));
   assert.match(await page.locator('#paymentTripContext').innerText(),/Demo Trip/);
   assert.match(await page.locator('#paymentTripContext').innerText(),/8,898/);
   if(width<768)assert.equal(await page.locator('.mobile-trip-summary').getAttribute('open'),null,'Trip summary collapses when payment starts');
   assert.equal(leads.length,1);assert.equal(leads[0].full_name,'Demo Traveller');assert.equal(leads[0].traveller_details.length,2);assert.equal(leads[0].traveller_details[0].pickup,'Central pickup');
   assert.equal(posts.length,0);assert.match(await page.textContent('#paymentDue'),/4,449\.00/);assert.equal(await page.locator('#paymentChecklist li').count(),3);assert.equal(await page.locator('#paymentNote').isVisible(),false);
   await page.waitForTimeout(2200); // The legacy masking timer must leave this explicitly visible ID readable.
   assert.equal(await page.textContent('#paymentUpiValue'),'first@upi');
   await page.screenshot({path:path.join(output,`checkout-v2-payment-${width}.png`),fullPage:true});
   await page.click('#copyPaymentUpi');assert.equal(await page.evaluate(()=>window.copiedUpi),'first@upi');
   assert.match(await page.textContent('#copyPaymentUpi'),/Copied/);
   await page.waitForFunction(()=>!document.querySelector('#copyPaymentUpi').disabled);
   await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw new Error('Denied')};});
   await page.click('#copyPaymentUpi');
   assert.match(await page.textContent('#paymentFeedback'),/Copy manually.*first@upi/);
   p.accountRoutes={demo:'backup'};await page.evaluate(()=>window.refreshCheckoutCommerce());
   assert.equal(await page.textContent('#paymentUpiValue'),'second@upi');assert.equal(await page.textContent('#receiverName'),'Second receiver');assert.match(await page.getAttribute('#paymentQrImage','src'),/backup-qr.png/);assert.match(await page.getAttribute('#downloadPaymentQr','href'),/backup-qr.png/);
   await page.check('input[name="paymentType"][value="full"]');assert.match(await page.textContent('#paymentDue'),/8,898/);assert.match(await page.textContent('#paymentBalance'),/₹0/);
   await page.fill('#transactionReference','UPI123456789');await page.check('#paymentSent');await page.click('#reportPaymentBtn');await page.waitForSelector('#requestReceived[open]');
   assert.equal(await page.locator('[data-booking-step="3"]').getAttribute('aria-current'),'step');
   assert.match(await page.locator('#bookingJourneyMessage').innerText(),/verif/i);
   assert.equal(posts.length,1);assert.match(posts[0].special_requests,/UPI123456789/);assert.match(await page.textContent('#requestStatus'),/verification pending/i);assert.equal(await page.locator('#changeBooking').isDisabled(),true);
   await page.screenshot({path:path.join(output,`checkout-v2-received-${width}.png`)});
   // An explicitly selected trip offers the secondary request path, with payment still selected first.
   p.requestTripIds=['demo'];await open();await fill();assert.equal(await page.locator('input[value="direct"][name="bookingPaymentMode"]').isChecked(),true);
   assert.ok((await page.locator('.payment-mode-selector label').first().boundingBox()).height>=44,'Payment choices keep accessible touch targets');
   await page.check('input[value="confirmation"][name="bookingPaymentMode"]');await page.click('#submitDetailsBtn');await page.waitForSelector('#requestReceived[open]');assert.equal(posts.length,2);assert.equal(posts[1].special_requests,'');
   // Expired and manually closed dates show a final state and can recover without leaving checkout.
   await open('Oct 1-3, 2026');assert.equal(await page.locator('#submitDetailsBtn').isDisabled(),true);assert.match(await page.textContent('#paymentModeNotice'),/unavailable/);
   await fill();await page.click('#changeBooking');await page.selectOption('#changeDeparture',later);await page.click('.booking-change-dialog [type="submit"]');await page.waitForFunction(()=>!document.getElementById('submitDetailsBtn').disabled);
   assert.equal(await page.inputValue('#fullName'),'Demo Traveller');await page.click('#submitDetailsBtn');await page.waitForSelector('#paymentSection',{state:'visible'});assert.equal(posts.length,2);
   closed=['2026-10-16/2026-10-18'];await open();assert.equal(await page.locator('#submitDetailsBtn').isDisabled(),true);assert.match(await page.textContent('#paymentModeNotice'),/unavailable/);
   await page.click('#changeBooking');assert.equal(await page.locator('#changeDeparture option').count(),1);await page.click('[data-cancel]');
   await page.screenshot({path:path.join(output,`checkout-v2-unavailable-${width}.png`)});
   // Gallery dialog owns keyboard focus and restores it on Escape.
   await page.goto(origin+'/trip-detail.html?trip=demo');await page.waitForSelector('#trip-custom_why_choose_us');
   const video=page.locator('.film-stage');
   assert.equal(await video.locator('iframe').count(),0,'Video waits for a click');
   await video.getByRole('button',{name:'Play trip video 1'}).click();
   assert.match(await video.locator('iframe').getAttribute('src'),/youtube-nocookie\.com\/embed\/abcdefghijk/);
   await video.getByRole('button',{name:'Next photo or video'}).click();
   const packing=page.locator('[data-trip-section="thingsToCarry"]');
   if(!(await packing.evaluate(el=>el.open)))await packing.locator('summary').click();
   await page.locator('.packing-checkbox').first().check();assert.match(await page.locator('.packing-count').innerText(),/^1 of /);
   await page.reload();await page.waitForSelector('.packing-checkbox',{state:'attached'});
   assert.equal(await page.locator('.packing-checkbox').first().isChecked(),true,'Packing choices survive reloading this trip');
   if(!(await packing.evaluate(el=>el.open)))await packing.locator('summary').click();
   await page.getByRole('button',{name:'Reset packing',exact:true}).click();assert.equal(await page.locator('.packing-checkbox:checked').count(),0);
   await page.getByRole('button',{name:'Browse departure calendar',exact:true}).click();
   await page.getByRole('button',{name:'30 October 2026: 1 departure',exact:true}).click();
   await page.getByRole('button',{name:'Choose this departure',exact:true}).click();
   await page.waitForFunction(()=>document.activeElement.id==='dateSelect');
   assert.equal(await page.locator('#dateSelect').inputValue(),later,'Floating calendar updates the original booking form');
   assert.equal(await page.locator('#bookingCard .departure-calendar').count(),0,'No inline calendar takes booking space');
   if(width<768){
    const geometry=await page.locator('.itinerary-accordion').evaluate(root=>{const h=root.querySelector('.accordion-header h3').getBoundingClientRect(),badge=root.querySelector('.day-badge').getBoundingClientRect(),text=root.querySelector('.accordion-content ul').getBoundingClientRect(),card=root.querySelector('.accordion-item').getBoundingClientRect();return {stacked:h.top>=badge.bottom-1,textInset:text.left-card.left,textWidth:text.width,cardWidth:card.width};});
    assert.ok(geometry.stacked,'Day label sits above the title');
    assert.ok(geometry.textInset<=16&&geometry.textWidth>=geometry.cardWidth-32,'Itinerary text uses the card width');
   }
   assert.equal(await page.locator('#tripHeadingSummary').innerText(),'Meet local hosts and explore.');
   assert.equal(await page.locator('#tripHighlightsPreview li').count(),4);
   assert.equal(await page.locator('#tripHighlightsOverview').isVisible(),true);
   await page.getByRole('button',{name:'See all 5 highlights',exact:true}).click();
   assert.equal(await page.locator('[data-trip-section="highlights"]').evaluate(el=>el.open),true);
   assert.equal(await page.locator('#pickupTable tbody tr').count(),2);
   if (width >= 768) assert.ok((await page.locator('#pickupTable tbody tr').first().boundingBox()).height < 65);
   const landmark=page.locator('#pickupTable .pickup-landmark').first();
   assert.equal(await landmark.locator('p').isVisible(),false);
   await landmark.locator('summary').click();
   assert.equal(await landmark.locator('p').isVisible(),true);
   await landmark.locator('summary').click();
   assert.equal(await page.locator('#pickupTable td[data-label="Time"]').first().innerText(),'9:30 PM');
   assert.equal(await page.locator('#pickupTable .map-link').getAttribute('href'),'https://maps.google.com/?q=central');
   if(width<768){
    assert.equal(await page.locator('#pickupTable tbody tr').first().evaluate(el=>getComputedStyle(el).display),'grid');
    assert.ok((await page.locator('#pickupTable .map-link').boundingBox()).height>=44);
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.emulateMedia({reducedMotion:'reduce'});
   assert.equal(await page.locator('#tripHighlightsOverview').evaluate(el=>getComputedStyle(el).animationName),'none');
   await page.emulateMedia({reducedMotion:'no-preference'});
   assert.deepEqual(await page.evaluate(()=>window.allGalleryImages),['images/gallery-second.jpg','images/gallery-first.jpg']);
   assert.equal(await page.locator('.itinerary-accordion li strong').first().innerText(),'Arrive');
   assert.equal(await page.locator('.itinerary-accordion li em').first().innerText(),'Kannur');
   assert.deepEqual((await page.locator('.itinerary-accordion li').allTextContents()).map(text=>text.trim()),['🌞 Arrive in Kannur','👨‍👩‍👧‍👦 Explore together','✈️ Travel safely']);
   assert.equal((await page.locator('.day-badge').first().textContent()).trim(),'🌞 Day 1');
   assert.equal((await page.locator('.itinerary-accordion h3').first().textContent()).trim(),'🙏 Traditions & culture');
   assert.match(await page.locator('.highlights-list').textContent(),/🔥 Theyyam experience/);
   assert.equal(await page.locator('#trip-custom_why_choose_us summary').textContent(),'Why choose us');assert.match(await page.locator('#trip-custom_why_choose_us').textContent(),/Personal support throughout the journey/);assert.equal(await page.locator('#trip-custom_hidden').count(),0);
   await page.locator('#trip-custom_why_choose_us').screenshot({path:path.join(output,`custom-trip-section-${width}.png`)});
   if(width<768) {
    await page.locator('#tripTitle').evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}));
    await page.locator('#mobileBookBtn a').first().click();
    await page.locator('.booking-dialog[open] .booking-pickup-link').click();
    assert.equal(await page.locator('.booking-dialog[open]').count(),0);
   } else await page.locator('.booking-pickup-link').click();
   await page.waitForFunction(()=>document.activeElement.id==='tripPickup');
   assert.equal(new URL(page.url()).pathname,'/trip-detail.html');
   await page.waitForSelector('.gallery-main');await page.locator('.gallery-main').focus();await page.keyboard.press('Enter');
   assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Close photo gallery');
   for(let i=0;i<7;i++){await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.getElementById('galleryLightbox').contains(document.activeElement)),true);}
   await page.keyboard.press('Shift+Tab');assert.equal(await page.evaluate(()=>document.getElementById('galleryLightbox').contains(document.activeElement)),true);
   await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>document.activeElement.matches('.gallery-main')),true);assert.equal(await page.locator('nav.navbar').evaluate(n=>n.inert),false);
   // Per-trip limits apply to both selectors and edited checkout URLs.
   closed=[];maxTravellers=6;
   await page.goto(origin+'/trip-detail.html?trip=demo');
   await page.waitForFunction(()=>document.getElementById('tripTitle').textContent==='Demo Trip');
   assert.equal(await page.locator('#peopleCount option').count(),6);
   if(width<768){
    const links=await page.locator('#bookingCard .booking-price-note').evaluate(note=>{const bounds=note.getBoundingClientRect();return [...note.querySelectorAll('a')].map(link=>{const r=link.getBoundingClientRect();return {height:r.height,inside:r.left>=bounds.left-1&&r.right<=bounds.right+1};});});
    assert.equal(links.length,3,'All booking information links remain available');
    assert.ok(links.every(link=>link.height>=44&&link.inside),'Booking links fit without sideways scrolling and retain touch targets');
    // The dock intentionally hides when the inline Continue button is visible.
    // The form follows the itinerary. Open the dock from the trip title.
    await page.locator('#tripTitle').evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}));
    await page.locator('#mobileBookBtn a').first().click();
   }
   assert.equal(await page.locator('#bookNowBtn').innerText(),'Choose a departure date');
   await page.locator('#bookNowBtn').click();
   assert.match(await page.locator('#departureFeedback').innerText(),/Choose a departure date/);
   assert.equal(new URL(page.url()).pathname,'/trip-detail.html','No navigation before choosing a date');
   await page.selectOption('#dateSelect',later);
   assert.equal(await page.locator('#bookNowBtn').innerText(),'Continue to traveller details');
   assert.equal(await page.locator('#departureFeedback').isVisible(),false);
   if(width<768)await page.locator('.booking-dialog-close').click();
   await open(later,7);
   assert.equal(await page.locator('#submitDetailsBtn').isDisabled(),true);
   assert.match(await page.textContent('#bookingIssue'),/up to 6 travellers/);
   await page.click('#changeBooking');
   assert.equal(await page.locator('#changeTravellers option').count(),6);
   assert.equal(await page.inputValue('#changeTravellers'),'6');
   await page.click('.booking-change-dialog [type="submit"]');
   await page.waitForFunction(()=>!document.getElementById('submitDetailsBtn').disabled);
   assert.match(await page.textContent('#summaryPeople'),/6/);
   assert.deepEqual(errors,[]);await page.close();
  }
  console.log('PASS: custom trip sections, compact checkout, v2 payment default, selected requests, profile switching, copy/download, date edits, totals/coupons, payment reports, expired/closed recovery, contrast and gallery focus at 360/390/1440px. All payment POSTs mocked.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
