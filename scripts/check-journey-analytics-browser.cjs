'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
async function assertEventually(check){
 for(let i=0;i<60;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,50));}
 assert(check(),'Payment visibility event missing after flush');
}
const root=path.resolve(__dirname,'..'),url='https://analytics.test';
const fixture='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main><h1>Test checkout</h1><form id="checkoutForm"><input id="traveller-2-name"></form><div id="paymentSection" style="display:none">Scan to pay</div><p id="bookingIssue" hidden></p><button id="copyPaymentUpi">Copy UPI ID</button><input id="fullName" value="PRIVATE NAME"><input id="transactionReference" value="PRIVATE UTR"></main><footer></footer><script>window.getTripFromURL=()=>"trip_1792519339566";</script><script defer src="/js/journey-analytics.js"></script></body></html>';
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,headless:true});try{
 async function setup(page,posts){await page.route(url+'/**',r=>{const file=path.join(root,new URL(r.request().url()).pathname);return r.fulfill(new URL(r.request().url()).pathname==='/checkout'?{contentType:'text/html',body:fixture}:{contentType:'text/javascript',body:fs.existsSync(file)?fs.readFileSync(file):''});});await page.route('**/js/booking-config.json',r=>r.fulfill({json:{enabled:true,endpoint:'https://vdxunrhcahgkwtzvjjdj.supabase.co/functions/v1/booking-request',anonKey:'public-test'}}));await page.route('**/rest/v1/rpc/twt_track_journey_v2',async r=>{posts.push(r.request().postDataJSON());await r.fulfill({status:204});});}
 for(const width of [390,1440]){const page=await browser.newPage({viewport:{width,height:950}}),posts=[];await setup(page,posts);await page.goto(url+'/checkout');await page.evaluate(()=>window.TwtJourney.flush());
 assert.equal(await page.locator('.journey-consent,.journey-preferences').count(),0);assert.equal(await page.getByRole('button',{name:/analytics/i}).count(),0);
 const collected=()=>posts.flatMap(x=>x.p_events);assert(collected().some(e=>e.name==='checkout_open'&&e.trip==='trip_1792519339566'));assert(!JSON.stringify(posts).includes('PRIVATE'));assert.equal(posts[0].p_width_band,width===390?'390-429':'960plus');
 await page.fill('#traveller-2-name','PRIVATE');
 await page.evaluate(()=>{document.dispatchEvent(new Event('traveller-form-valid'));return window.TwtJourney.flush();});
 await assertEventually(()=>collected().some(e=>e.name==='companion_started'));
 assert.ok(collected().some(e=>e.name==='form_under_1m'));
 assert(!JSON.stringify(posts).includes('PRIVATE'));
 await page.evaluate(()=>{document.getElementById('paymentSection').style.display='block';});await page.getByText('Scan to pay',{exact:true}).waitFor();await page.evaluate(()=>window.TwtJourney.flush());await assertEventually(()=>collected().some(e=>e.name==='payment_shown'));assert(!collected().some(e=>e.name==='payment_submitted'));
 await page.evaluate(()=>document.dispatchEvent(new CustomEvent('twt:booking-accepted',{detail:{payment:true}})));await page.evaluate(()=>window.TwtJourney.flush());assert.equal(collected().filter(e=>e.name==='payment_submitted').length,1);
 await page.getByRole('button',{name:'Copy UPI ID',exact:true}).click();await page.evaluate(()=>window.TwtJourney.flush());assert(!collected().some(e=>e.name==='upi_copied'));
 await page.evaluate(()=>{document.dispatchEvent(new Event('twt:upi-copied'));window.TwtJourney.flush();});
 await assertEventually(()=>collected().filter(e=>e.name==='upi_copied').length===1);
 await fs.promises.mkdir(path.join(root,'build/analytics-review'),{recursive:true});await page.screenshot({path:path.join(root,'build/analytics-review/no-notice-'+width+'.png')});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));await page.close();}
 for(const available of [true,false]){
  const page=await browser.newPage(),posts=[];await setup(page,posts);
  await page.route(url+'/trip',r=>r.fulfill({contentType:'text/html',body:`<h1 id="tripTitle">Trip</h1>
   <select id="dateSelect"><option value="">Choose date</option></select>
   <script>window.getTripFromURL=()=>'test-trip';
   document.addEventListener('DOMContentLoaded',()=>{if(${available})document.querySelector('select').add(new Option('Date','2027-01-01'));});</script>
   <script defer src="/js/journey-analytics.js"></script>`}));
  await page.goto(url+'/trip');await page.evaluate(()=>window.TwtJourney.flush());
  const events=posts.flatMap(p=>p.p_events);
  assert.deepEqual(events.filter(e=>e.name==='trip_view').map(e=>e.availability),[available?'bookable':'unavailable']);
  assert.equal(events.some(e=>e.name==='trip_no_departure'),!available);
  await page.close();
 }
 for(const preference of ['gpc','dnt','previous-opt-out']){const page=await browser.newPage(),posts=[];await setup(page,posts);await page.addInitScript(value=>{if(value==='gpc')Object.defineProperty(navigator,'globalPrivacyControl',{value:true});else if(value==='dnt')Object.defineProperty(navigator,'doNotTrack',{value:'1'});else localStorage.setItem('twt-analytics-consent','no');},preference);await page.goto(url+'/checkout');await page.evaluate(()=>window.TwtJourney.flush());assert.equal(posts.length,0);assert.equal(await page.locator('.journey-consent,.journey-preferences').count(),0);await page.close();}
 console.log('Analytics browser checks passed: no visitor notice/control, generated trip IDs, background events, accepted payment stages, minimised payloads, GPC, DNT and previous privacy choices.');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
